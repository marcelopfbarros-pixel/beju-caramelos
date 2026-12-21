import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const GRAPH_VERSION = Deno.env.get("META_GRAPH_VERSION") || "v22.0";

const EXACT_ORIGINS = new Set([
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:5174",
  "http://127.0.0.1:5174",
  "https://juju-delivery-app.netlify.app",
  "http://juju-delivery-app.netlify.app",
]);
const PREVIEW_RE = /^https:\/\/[a-z0-9-]+--juju-delivery-app\.netlify\.app$/i;

function cors(req: Request): Record<string, string> {
  const o = req.headers.get("Origin") || "";
  const allow =
    EXACT_ORIGINS.has(o) || PREVIEW_RE.test(o)
      ? o
      : "https://juju-delivery-app.netlify.app";
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

const json = (body: unknown, status = 200, h: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...h, "Content-Type": "application/json" },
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
  const h = cors(req);
  if (req.method === "OPTIONS") return new Response("ok", { headers: h });
  if (req.method !== "POST") return json({ ok: false, message: "Method not allowed" }, 405, h);

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
    const accessToken = Deno.env.get("META_WHATSAPP_ACCESS_TOKEN") || "";
    if (!supabaseUrl || !serviceKey || !accessToken) {
      return json({ ok: false, skipped: true, reason: "Missing Supabase/Meta secrets" }, 200, h);
    }

    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const expectedSecret = Deno.env.get("WHATSAPP_QUEUE_CRON_SECRET") || "";
    const providedSecret = (req.headers.get("x-cron-secret") || "").trim();
    const authHeader = req.headers.get("Authorization") || "";
    const jwt = authHeader.replace(/^Bearer\s+/i, "").trim();

    let isManualOperator = false;
    let isAuthorized = false;

    if (providedSecret) {
      if (expectedSecret && constantTimeEqual(providedSecret, expectedSecret)) {
        isAuthorized = true;
      } else {
        const { data: vaultValid } = await admin.rpc("verify_whatsapp_queue_cron_secret", {
          p_secret: providedSecret,
        });
        if (vaultValid === true) {
          isAuthorized = true;
        }
      }
    }

    if (!isAuthorized && jwt) {
      const { data: authData, error: authErr } = await admin.auth.getUser(jwt);
      const callerEmail = (authData?.user?.email || "").trim().toLowerCase();
      if (!authErr && callerEmail) {
        const { data: profile } = await admin
          .from("usuarios_perfis")
          .select("id, email, role, ativo, crm_habilitado")
          .ilike("email", callerEmail)
          .maybeSingle();

        if (!profile || !profile.ativo || profile.role === "CONFEITEIRO" || !profile.crm_habilitado) {
          return json({ ok: false, message: "Operador sem permissão para o CRM." }, 403, h);
        }
        isAuthorized = true;
        isManualOperator = true;
      }
    }

    if (!isAuthorized) {
      return json({ ok: false, message: "Unauthorized" }, 401, h);
    }

    const body = await req.json().catch(() => ({}));
    const isManualRun = isManualOperator && Boolean(body?.manualTrigger);
    const ignoreSchedule = isManualRun && Boolean(body?.ignoreSchedule);

    const { data: cfgRow } = await admin
      .from("app_configuracoes")
      .select("valor")
      .eq("chave", "crm_whatsapp_config")
      .maybeSingle();
    const cfg = (cfgRow?.valor || {}) as Record<string, any>;

    if (cfg?.transportMode !== "CLOUD_API" || !cfg?.enableApiProspectingQueue) {
      return json({ ok: true, skipped: true, reason: "API prospecting queue disabled" }, 200, h);
    }

    const unitMap = (cfg?.unitPhoneNumberIds || {}) as Record<string, string>;
    const prospectSenderUnitId = cfg?.defaultProspectSenderUnitId
      ? String(cfg.defaultProspectSenderUnitId).trim()
      : null;
    const defaultUnitId = cfg?.defaultUnitId ? String(cfg.defaultUnitId).trim() : null;
    const prospectSenderPhoneId =
      prospectSenderUnitId && unitMap[prospectSenderUnitId]
        ? String(unitMap[prospectSenderUnitId]).trim()
        : "";
    const defaultUnitPhoneId =
      defaultUnitId && unitMap[defaultUnitId]
        ? String(unitMap[defaultUnitId]).trim()
        : "";
    const resolvedSenderUnitId = prospectSenderPhoneId ? prospectSenderUnitId : defaultUnitId;
    const phoneNumberId =
      prospectSenderPhoneId ||
      defaultUnitPhoneId ||
      String(cfg?.defaultPhoneNumberId || "").trim() ||
      (Deno.env.get("META_WHATSAPP_PHONE_NUMBER_ID") || "").trim();

    if (!phoneNumberId) {
      return json({ ok: true, skipped: true, reason: "No default Phone Number ID configured" }, 200, h);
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
      return json({ ok: true, skipped: true, reason: "Monthly MARKETING limit reached" }, 200, h);
    }

    const nowIso = new Date().toISOString();
    let queueQuery = admin
      .from("crm_prospeccao_fila")
      .select("id, prospect_id, template_id, campanha_codigo, mensagem_renderizada, tentativas, anexo_url, anexo_mime, crm_prospects(id, nome, telefone, status)")
      .eq("modo_envio", "API")
      .in("status", ["PENDENTE", "PRONTO"])
      .lt("tentativas", 3);

    if (!ignoreSchedule) {
      queueQuery = queueQuery.lte("agendado_para", nowIso);
    }

    const { data: queueItems } = await queueQuery
      .order("agendado_para", { ascending: true })
      .limit(Math.min(10, remaining));

    const tplCfg = cfg?.metaTemplates?.prospeccao_inicial || {
      name: "juju_prospeccao_v1",
      language: "pt_BR",
      category: "MARKETING",
      params: ["primeiro_nome", "link_cardapio"],
    };
    const tplName = String(tplCfg.name || "juju_prospeccao_v1").trim() || "juju_prospeccao_v1";
    const isHelloWorld = tplName === "hello_world";
    const tplLanguage =
      isHelloWorld && (!tplCfg.language || tplCfg.language === "pt_BR")
        ? "en_US"
        : String(tplCfg.language || "pt_BR").trim() || "pt_BR";
    const tplCategory =
      String(tplCfg.category || (isHelloWorld ? "UTILITY" : "MARKETING")).toUpperCase() === "UTILITY"
        ? "UTILITY"
        : "MARKETING";
    const tplParams: string[] = isHelloWorld
      ? []
      : Array.isArray(tplCfg.params)
      ? tplCfg.params.map((p: unknown) => String(p || ""))
      : ["primeiro_nome", "link_cardapio"];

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

      let itemTplName = tplName;
      let itemTplLanguage = tplLanguage;
      let itemTplCategory = tplCategory;
      let itemTplParams = tplParams;
      let itemIsHelloWorld = isHelloWorld;

      const rawItemTplId = String((item as any).template_id || "").trim();
      if (rawItemTplId.startsWith("meta::")) {
        const parts = rawItemTplId.split("::");
        if (parts[1]) itemTplName = parts[1].trim();
        itemIsHelloWorld = itemTplName === "hello_world";
        if (parts[2]) itemTplLanguage = parts[2].trim();
        if (parts[3]) {
          itemTplCategory = parts[3].trim().toUpperCase() === "UTILITY" ? "UTILITY" : "MARKETING";
        }
        const parsedCount = Number(parts[4]);
        if (Number.isFinite(parsedCount) && parsedCount >= 0) {
          const orderedTokens = ["primeiro_nome", "link_cardapio", "cliente"];
          itemTplParams =
            parsedCount === 0
              ? []
              : Array.from({ length: parsedCount }, (_, idx) => orderedTokens[idx] || "primeiro_nome");
        }
      }

      const components: unknown[] = [];
      if (item.anexo_url && !itemIsHelloWorld) {
        const headerType = String(item.anexo_mime || "").includes("pdf") ? "document" : "image";
        components.push({
          type: "header",
          parameters: [{ type: headerType, [headerType]: { link: item.anexo_url } }],
        });
      }
      if (itemTplParams.length > 0) {
        const bodyParameters = itemTplParams.map((token) => {
          if (token === "link_cardapio") return { type: "text", text: linkCardapio };
          if (token === "cliente") {
            return { type: "text", text: String(prospect.nome || firstName).trim() || firstName };
          }
          return { type: "text", text: firstName };
        });
        components.push({
          type: "body",
          parameters: bodyParameters,
        });
      }

      const metaOut = await postMetaMessageWithBrFallback({
        phoneNumberId,
        accessToken,
        toDigits,
        payload: {
          type: "template",
          template: {
            name: itemTplName,
            language: { code: itemTplLanguage },
            ...(components.length > 0 ? { components } : {}),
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
      const sentAtIso = new Date().toISOString();
      await admin
        .from("crm_prospeccao_fila")
        .update({ status: "ENVIADO", enviado_em: sentAtIso, erro_ultimo: null })
        .eq("id", item.id);

      const nextProspectStatus =
        prospect.status === "NAO_CONTATADO" || prospect.status === "AGENDADO"
          ? "CONTATADO"
          : prospect.status;
      await admin
        .from("crm_prospects")
        .update({
          status: nextProspectStatus,
          template_id: item.template_id || null,
          ultimo_contato_em: sentAtIso,
          updated_at: sentAtIso,
        })
        .eq("id", prospect.id);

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
              unidade_id: resolvedSenderUnitId,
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
            template_name: itemTplName,
            template_categoria: itemTplCategory,
            campanha_codigo: item.campanha_codigo,
            status_entrega: "sent",
            operador_nome: "Fila Automática",
          });
        }
      }

      sent++;
    }

    return json({ ok: true, processed: (queueItems || []).length, sent, failed, canceled }, 200, h);
  } catch (err) {
    console.error("whatsapp-queue-worker error:", err);
    return json({ ok: false, message: "Internal worker error" }, 500, h);
  }
});
