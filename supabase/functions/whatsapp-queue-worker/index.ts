import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const GRAPH_VERSION = Deno.env.get("META_GRAPH_VERSION") || "v22.0";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

function constantTimeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  if (ab.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ab.length; i++) {
    diff |= ab[i] ^ bb[i];
  }
  return diff === 0;
}

function isBusinessHoursSaoPaulo(): boolean {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Sao_Paulo",
    weekday: "short",
    hour: "2-digit",
    hour12: false,
  }).formatToParts(new Date());
  const weekday = parts.find((p) => p.type === "weekday")?.value || "";
  const hour = Number(parts.find((p) => p.type === "hour")?.value || "0");
  if (weekday === "Sun") return false;
  return hour >= 8 && hour < 20;
}

function toMetaE164Digits(raw: string): string {
  const d = String(raw || "").replace(/\D/g, "");
  if (d.length === 10 || d.length === 11) return "55" + d;
  return d;
}

function normalizeBrPhone(raw: string): string {
  const d = String(raw || "").replace(/\D/g, "");
  if ((d.length === 12 || d.length === 13) && d.startsWith("55")) {
    return d.slice(2);
  }
  return d;
}

function buildMetaRecipientCandidates(toDigits: string): string[] {
  const candidates = [toDigits];
  if (/^55\d{2}[6-9]\d{7}$/.test(toDigits)) {
    candidates.push(`${toDigits.slice(0, 4)}9${toDigits.slice(4)}`);
  } else if (/^55\d{2}9[6-9]\d{7}$/.test(toDigits)) {
    candidates.push(`${toDigits.slice(0, 4)}${toDigits.slice(5)}`);
  }
  return candidates;
}

async function postMetaMessageWithBrFallback(params: {
  phoneNumberId: string;
  accessToken: string;
  toDigits: string;
  payload: Record<string, unknown>;
}): Promise<{ ok: boolean; status: number; json: any; usedTo: string }> {
  const candidates = buildMetaRecipientCandidates(params.toDigits);
  let lastStatus = 400;
  let lastJson: any = {};
  let lastTo = params.toDigits;

  for (let i = 0; i < candidates.length; i++) {
    const candidate = candidates[i];
    lastTo = candidate;
    const metaRes = await fetch(
      `https://graph.facebook.com/${GRAPH_VERSION}/${params.phoneNumberId}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${params.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          recipient_type: "individual",
          ...params.payload,
          to: candidate,
        }),
      }
    );
    const metaJson = await metaRes.json().catch(() => ({}));
    lastStatus = metaRes.status;
    lastJson = metaJson;
    if (metaRes.ok) {
      return { ok: true, status: metaRes.status, json: metaJson, usedTo: candidate };
    }
    const errCode = Number(metaJson?.error?.code || 0);
    const errMsg = String(metaJson?.error?.message || `HTTP ${metaRes.status}`);
    console.warn(
      `Meta Graph queue send failed (attempt ${i + 1}/${candidates.length}, to=${candidate}, code=${errCode}, status=${metaRes.status}): ${errMsg}`
    );
    const shouldRetryBr =
      i + 1 < candidates.length && [131030, 131026, 131009, 100].includes(errCode);
    if (!shouldRetryBr) {
      break;
    }
  }
  return { ok: false, status: lastStatus, json: lastJson, usedTo: lastTo };
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ ok: false, message: "Method not allowed" }, 405);

  try {
    const expectedSecret = Deno.env.get("WHATSAPP_QUEUE_CRON_SECRET") || "";
    const providedSecret = req.headers.get("x-cron-secret") || "";
    if (!expectedSecret || !constantTimeEqual(providedSecret, expectedSecret)) {
      return json({ ok: false, message: "Unauthorized" }, 401);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
    const accessToken = Deno.env.get("META_WHATSAPP_ACCESS_TOKEN") || "";
    if (!supabaseUrl || !serviceKey || !accessToken) {
      return json({ ok: false, skipped: true, reason: "Missing Supabase/Meta secrets" }, 200);
    }

    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: cfgRow } = await admin
      .from("app_configuracoes")
      .select("valor")
      .eq("chave", "crm_whatsapp_config")
      .maybeSingle();
    const cfg = (cfgRow?.valor || {}) as Record<string, any>;

    if (cfg?.transportMode !== "CLOUD_API" || !cfg?.enableApiProspectingQueue) {
      return json({ ok: true, skipped: true, reason: "API prospecting queue disabled" }, 200);
    }

    if (!isBusinessHoursSaoPaulo()) {
      return json({ ok: true, skipped: true, reason: "Outside Sao Paulo business hours" }, 200);
    }

    const unitMap = (cfg?.unitPhoneNumberIds || {}) as Record<string, string>;
    const defaultUnitId = cfg?.defaultUnitId ? String(cfg.defaultUnitId) : null;
    const phoneNumberId =
      (defaultUnitId && unitMap[defaultUnitId] ? String(unitMap[defaultUnitId]).trim() : "") ||
      String(cfg?.defaultPhoneNumberId || "").trim() ||
      (Deno.env.get("META_WHATSAPP_PHONE_NUMBER_ID") || "").trim();

    if (!phoneNumberId) {
      return json({ ok: true, skipped: true, reason: "No default Phone Number ID configured" }, 200);
    }

    const limit = Number(cfg?.monthlyMarketingLimit ?? 200);
    const monthStart = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1, 0, 0, 0));
    const { count: usedCount } = await admin
      .from("whatsapp_mensagens")
      .select("id", { count: "exact", head: true })
      .eq("direcao", "OUTBOUND")
      .eq("template_categoria", "MARKETING")
      .gte("created_at", monthStart.toISOString());

    let remaining = limit > 0 ? Math.max(0, limit - Number(usedCount || 0)) : 10;
    if (limit > 0 && remaining === 0) {
      return json({ ok: true, skipped: true, reason: "Monthly MARKETING limit reached" }, 200);
    }

    const nowIso = new Date().toISOString();
    const { data: queueItems } = await admin
      .from("crm_prospeccao_fila")
      .select("id, prospect_id, campanha_codigo, mensagem_renderizada, tentativas, anexo_url, anexo_mime, crm_prospects(id, nome, telefone, status)")
      .eq("modo_envio", "API")
      .in("status", ["PENDENTE", "PRONTO"])
      .lte("agendado_para", nowIso)
      .lt("tentativas", 3)
      .order("agendado_para", { ascending: true })
      .limit(Math.min(10, remaining));

    const tplCfg = cfg?.metaTemplates?.prospeccao_inicial || {
      name: "juju_prospeccao_v1",
      language: "pt_BR",
      category: "MARKETING",
    };

    let sent = 0;
    let failed = 0;
    let canceled = 0;

    for (const item of queueItems || []) {
      const prospect = Array.isArray((item as any).crm_prospects)
        ? (item as any).crm_prospects[0]
        : (item as any).crm_prospects;

      if (!prospect || prospect.status === "NAO_CONTATAR") {
        await admin
          .from("crm_prospeccao_fila")
          .update({ status: "CANCELADO", erro_ultimo: "Contato bloqueado / NAO_CONTATAR" })
          .eq("id", item.id);
        canceled++;
        continue;
      }

      const toDigits = toMetaE164Digits(prospect.telefone || "");
      const firstName = String(prospect.nome || "Cliente").trim().split(/\s+/)[0] || "Cliente";
      const linkCardapio = `https://juju-delivery-app.netlify.app/?cardapio=1&campanha=${encodeURIComponent(
        String(item.campanha_codigo || "PROSPECCAO")
      )}`;

      const components: unknown[] = [];
      if (item.anexo_url) {
        const headerType = String(item.anexo_mime || "").includes("pdf") ? "document" : "image";
        components.push({
          type: "header",
          parameters: [{ type: headerType, [headerType]: { link: item.anexo_url } }],
        });
      }
      components.push({
        type: "body",
        parameters: [
          { type: "text", text: firstName },
          { type: "text", text: linkCardapio },
        ],
      });

      const metaOut = await postMetaMessageWithBrFallback({
        phoneNumberId,
        accessToken,
        toDigits,
        payload: {
          type: "template",
          template: {
            name: tplCfg.name || "juju_prospeccao_v1",
            language: { code: tplCfg.language || "pt_BR" },
            components,
          },
        },
      });
      const metaJson = metaOut.json;

      if (!metaOut.ok) {
        const nextTry = Number(item.tentativas || 0) + 1;
        await admin
          .from("crm_prospeccao_fila")
          .update({
            tentativas: nextTry,
            status: nextTry >= 3 ? "FALHOU" : "PENDENTE",
            erro_ultimo: metaJson?.error?.message || `HTTP ${metaOut.status}`,
          })
          .eq("id", item.id);
        failed++;
        continue;
      }

      const wamid = metaJson?.messages?.[0]?.id || null;
      await admin
        .from("crm_prospeccao_fila")
        .update({ status: "ENVIADO", enviado_em: new Date().toISOString(), erro_ultimo: null })
        .eq("id", item.id);

      await admin
        .from("crm_prospects")
        .update({ status: "CONTATADO", ultimo_contato_em: new Date().toISOString() })
        .eq("id", prospect.id)
        .in("status", ["NAO_CONTATADO", "AGENDADO"]);

      // Log into whatsapp_conversas / whatsapp_mensagens
      const norm = normalizeBrPhone(prospect.telefone || "");
      if (norm) {
        const { data: existingConv } = await admin
          .from("whatsapp_conversas")
          .select("id")
          .eq("telefone_normalizado", norm)
          .eq("whatsapp_phone_number_id", phoneNumberId)
          .maybeSingle();

        let convId = existingConv?.id || null;
        if (!convId) {
          const { data: createdConv } = await admin
            .from("whatsapp_conversas")
            .insert({
              cliente_telefone: prospect.telefone,
              unidade_id: defaultUnitId,
              whatsapp_phone_number_id: phoneNumberId,
              contato_nome: prospect.nome,
              modo: "HUMANO",
              ultima_mensagem_em: new Date().toISOString(),
            })
            .select("id")
            .single();
          convId = createdConv?.id || null;
        }
        if (convId) {
          await admin.from("whatsapp_mensagens").insert({
            conversa_id: convId,
            whatsapp_message_id: wamid,
            direcao: "OUTBOUND",
            remetente: "SISTEMA",
            tipo: "template",
            conteudo: item.mensagem_renderizada,
            template_name: tplCfg.name || "juju_prospeccao_v1",
            template_categoria: "MARKETING",
            campanha_codigo: item.campanha_codigo,
            status_entrega: "sent",
            operador_nome: "Fila Automática",
          });
        }
      }

      sent++;
    }

    return json({ ok: true, processed: (queueItems || []).length, sent, failed, canceled }, 200);
  } catch (err) {
    console.error("whatsapp-queue-worker error:", err);
    return json({ ok: false, message: "Internal worker error" }, 500);
  }
});
