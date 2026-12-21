import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const EXACT_ORIGINS = new Set([
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:5174",
  "http://127.0.0.1:5174",
  "https://juju-delivery-app.netlify.app",
  "http://juju-delivery-app.netlify.app",
]);
const PREVIEW_RE = /^https:\/\/[a-z0-9-]+--juju-delivery-app\.netlify\.app$/i;
const GRAPH_VERSION = Deno.env.get("META_GRAPH_VERSION") || "v22.0";

function cors(req: Request): Record<string, string> {
  const o = req.headers.get("Origin") || "";
  const allow =
    EXACT_ORIGINS.has(o) || PREVIEW_RE.test(o)
      ? o
      : "https://juju-delivery-app.netlify.app";
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

const json = (body: unknown, status: number, h: Record<string, string>) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...h, "Content-Type": "application/json" },
  });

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
      `Meta Graph send failed (attempt ${i + 1}/${candidates.length}, to=${candidate}, code=${errCode}, status=${metaRes.status}): ${errMsg}`
    );
    const shouldRetryBr =
      i + 1 < candidates.length && [131030, 131026, 131009, 100].includes(errCode);
    if (!shouldRetryBr) {
      break;
    }
  }
  return { ok: false, status: lastStatus, json: lastJson, usedTo: lastTo };
}

function resolvePhoneNumberId(
  unidadeId: string | null | undefined,
  cfg: Record<string, any>
): string {
  const map = (cfg?.unitPhoneNumberIds || {}) as Record<string, string>;
  if (unidadeId && map[unidadeId] && String(map[unidadeId]).trim()) {
    return String(map[unidadeId]).trim();
  }
  if (cfg?.defaultPhoneNumberId && String(cfg.defaultPhoneNumberId).trim()) {
    return String(cfg.defaultPhoneNumberId).trim();
  }
  return (Deno.env.get("META_WHATSAPP_PHONE_NUMBER_ID") || "").trim();
}

async function getMonthlyMarketingUsage(
  admin: ReturnType<typeof createClient>
): Promise<number> {
  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0));
  const { count } = await admin
    .from("whatsapp_mensagens")
    .select("id", { count: "exact", head: true })
    .eq("direcao", "OUTBOUND")
    .eq("template_categoria", "MARKETING")
    .gte("created_at", monthStart.toISOString());
  return Number(count || 0);
}

async function ensureConversation(
  admin: ReturnType<typeof createClient>,
  params: {
    conversaId?: string | null;
    rawPhone: string;
    phoneNumberId: string;
    unidadeId?: string | null;
    clienteId?: string | null;
  }
): Promise<{ id: string; janela_24h_expira_em: string | null } | null> {
  if (params.conversaId) {
    const { data } = await admin
      .from("whatsapp_conversas")
      .select("id, janela_24h_expira_em")
      .eq("id", params.conversaId)
      .maybeSingle();
    if (data?.id) return data;
  }

  const norm = normalizeBrPhone(params.rawPhone);
  if (!norm) return null;

  let q = admin
    .from("whatsapp_conversas")
    .select("id, janela_24h_expira_em")
    .eq("telefone_normalizado", norm);
  q = params.phoneNumberId
    ? q.eq("whatsapp_phone_number_id", params.phoneNumberId)
    : q.is("whatsapp_phone_number_id", null);

  const { data: existing } = await q.maybeSingle();
  if (existing?.id) return existing;

  const { data: created } = await admin
    .from("whatsapp_conversas")
    .insert({
      cliente_telefone: params.rawPhone,
      cliente_id: params.clienteId || null,
      unidade_id: params.unidadeId || null,
      whatsapp_phone_number_id: params.phoneNumberId || null,
      modo: "HUMANO",
      ultima_mensagem_em: new Date().toISOString(),
    })
    .select("id, janela_24h_expira_em")
    .single();
  return created || null;
}

Deno.serve(async (req: Request) => {
  const h = cors(req);
  if (req.method === "OPTIONS") return new Response("ok", { headers: h });
  if (req.method !== "POST") return json({ ok: false, message: "Method not allowed" }, 405, h);

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
    const accessToken = Deno.env.get("META_WHATSAPP_ACCESS_TOKEN") || "";
    const wabaId = Deno.env.get("META_WABA_ID") || "";

    if (!supabaseUrl || !serviceKey) {
      return json({ ok: false, message: "Configuração do servidor indisponível." }, 500, h);
    }

    const authHeader = req.headers.get("Authorization") || "";
    const jwt = authHeader.replace(/^Bearer\s+/i, "").trim();
    if (!jwt) return json({ ok: false, message: "Sessão expirada ou não autenticada." }, 401, h);

    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: authData, error: authErr } = await admin.auth.getUser(jwt);
    const callerEmail = (authData?.user?.email || "").trim().toLowerCase();
    if (authErr || !callerEmail) {
      return json({ ok: false, message: "Token de usuário inválido." }, 401, h);
    }

    const { data: profile } = await admin
      .from("usuarios_perfis")
      .select("id, email, nome, role, ativo, crm_habilitado, unidades_permitidas")
      .ilike("email", callerEmail)
      .maybeSingle();

    if (
      !profile ||
      !profile.ativo ||
      profile.role === "CONFEITEIRO" ||
      !profile.crm_habilitado
    ) {
      return json({ ok: false, message: "Operador sem permissão para o CRM." }, 403, h);
    }

    const body = await req.json();
    const action = String(body?.action || "");
    const unidadeId = body?.unidadeId ? String(body.unidadeId) : null;

    if (
      unidadeId &&
      profile.role !== "ADMIN" &&
      (!Array.isArray(profile.unidades_permitidas) ||
        !profile.unidades_permitidas.includes(unidadeId))
    ) {
      return json({ ok: false, message: "Operador sem acesso a esta unidade." }, 403, h);
    }

    const { data: cfgRow } = await admin
      .from("app_configuracoes")
      .select("valor")
      .eq("chave", "crm_whatsapp_config")
      .maybeSingle();
    const cfg = (cfgRow?.valor || {}) as Record<string, any>;

    // Action 1: healthcheck
    if (action === "healthcheck") {
      if (!accessToken) {
        return json({ ok: false, code: "META_SECRETS_MISSING", message: "META_WHATSAPP_ACCESS_TOKEN não configurado." }, 200, h);
      }
      const unitMap = (cfg?.unitPhoneNumberIds || {}) as Record<string, string>;
      const entries = Object.entries(unitMap).filter(([, pid]) => Boolean(String(pid || "").trim()));
      const fallbackPid = resolvePhoneNumberId(null, cfg);
      if (fallbackPid && !entries.some(([, pid]) => pid === fallbackPid)) {
        entries.unshift(["default", fallbackPid]);
      }
      const results = [];
      for (const [uId, pid] of entries) {
        const res = await fetch(
          `https://graph.facebook.com/${GRAPH_VERSION}/${pid}?fields=display_phone_number,verified_name,quality_rating`,
          { headers: { Authorization: `Bearer ${accessToken}` } }
        );
        const data = await res.json();
        results.push({
          unidadeId: uId,
          phoneNumberId: pid,
          ok: res.ok,
          displayPhoneNumber: data?.display_phone_number || null,
          verifiedName: data?.verified_name || null,
          qualityRating: data?.quality_rating || null,
          error: res.ok ? null : data?.error?.message || `HTTP ${res.status}`,
        });
      }
      let wabaSubscription: { ok: boolean; wabaId: string | null; error: string | null } | null = null;
      if (wabaId) {
        try {
          const subRes = await fetch(
            `https://graph.facebook.com/${GRAPH_VERSION}/${wabaId}/subscribed_apps`,
            {
              method: "POST",
              headers: { Authorization: `Bearer ${accessToken}` },
            }
          );
          const subData = await subRes.json().catch(() => ({}));
          const ok = subRes.ok && Boolean(subData?.success);
          wabaSubscription = {
            ok,
            wabaId,
            error: ok ? null : subData?.error?.message || `HTTP ${subRes.status}`,
          };
        } catch (subErr: any) {
          wabaSubscription = {
            ok: false,
            wabaId,
            error: subErr?.message || "Erro ao inscrever WABA no webhook.",
          };
        }
      }
      return json({ ok: results.every((r) => r.ok), results, wabaSubscription }, 200, h);
    }

    // Action 2: sync_templates
    if (action === "sync_templates") {
      if (!accessToken || !wabaId) {
        return json({ ok: false, code: "META_SECRETS_MISSING", message: "META_WHATSAPP_ACCESS_TOKEN ou META_WABA_ID não configurado." }, 200, h);
      }
      const res = await fetch(
        `https://graph.facebook.com/${GRAPH_VERSION}/${wabaId}/message_templates?fields=id,name,status,category,language,components,rejected_reason&limit=100`,
        { headers: { Authorization: `Bearer ${accessToken}` } }
      );
      const data = await res.json();
      if (!res.ok) {
        return json({ ok: false, message: data?.error?.message || "Erro ao consultar modelos da Meta." }, 400, h);
      }
      const templates = (Array.isArray(data?.data) ? data.data : []).map((t: any) => {
        const comps = Array.isArray(t.components) ? t.components : [];
        const bodyComp = comps.find((c: any) => String(c?.type || "").toUpperCase() === "BODY");
        const headerComp = comps.find((c: any) => String(c?.type || "").toUpperCase() === "HEADER");
        const footerComp = comps.find((c: any) => String(c?.type || "").toUpperCase() === "FOOTER");

        const bodyText = String(bodyComp?.text || "");
        const headerFormatRaw = String(headerComp?.format || "").toUpperCase();
        const headerFormat = ["TEXT", "IMAGE", "DOCUMENT", "VIDEO"].includes(headerFormatRaw)
          ? headerFormatRaw
          : null;
        const headerText = headerFormat === "TEXT" ? String(headerComp?.text || "") : null;
        const footerText = footerComp?.text ? String(footerComp.text) : null;

        let paramCount = 0;
        const paramRe = /\{\{(\d+)\}\}/g;
        let match: RegExpExecArray | null;
        while ((match = paramRe.exec(bodyText)) !== null) {
          const idx = Number(match[1]);
          if (Number.isFinite(idx) && idx > paramCount) {
            paramCount = idx;
          }
        }

        const exampleRaw = bodyComp?.example?.body_text?.[0];
        const exampleParams = Array.isArray(exampleRaw)
          ? exampleRaw.map((v: unknown) => String(v ?? ""))
          : [];

        return {
          id: t.id ? String(t.id) : undefined,
          name: t.name,
          status: t.status,
          category: t.category,
          language: t.language,
          bodyText,
          headerFormat,
          headerText,
          footerText,
          paramCount,
          exampleParams,
          rejectedReason: t.rejected_reason ? String(t.rejected_reason) : null,
        };
      });
      const marketingUsed = await getMonthlyMarketingUsage(admin);
      return json({ ok: true, templates, marketingUsed }, 200, h);
    }

    // Action 2b: upsert_template (create or edit a Meta template and submit for review)
    if (action === "upsert_template") {
      if (!accessToken || !wabaId) {
        return json(
          {
            ok: false,
            code: "META_SECRETS_MISSING",
            message: "META_WHATSAPP_ACCESS_TOKEN ou META_WABA_ID não configurado.",
          },
          200,
          h
        );
      }

      const templateId = body?.templateId ? String(body.templateId).trim() : "";
      const rawName = String(body?.name || "")
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_]/g, "_")
        .replace(/_+/g, "_")
        .replace(/^_+|_+$/g, "");
      const language = String(body?.language || "pt_BR").trim() || "pt_BR";
      const categoryRaw = String(body?.category || "MARKETING").trim().toUpperCase();
      const category = categoryRaw === "UTILITY" ? "UTILITY" : "MARKETING";
      const headerText = body?.headerText ? String(body.headerText).trim() : "";
      const bodyText = String(body?.bodyText || "").trim();
      const footerText = body?.footerText ? String(body.footerText).trim() : "";
      const rawSamples = Array.isArray(body?.exampleParams)
        ? body.exampleParams.map((v: unknown) => String(v ?? "").trim())
        : [];
      const allowCategoryEdit = Boolean(body?.allowCategoryEdit);

      if (!templateId && !/^[a-z0-9_]{1,512}$/.test(rawName)) {
        return json(
          {
            ok: false,
            message: "Nome do modelo inválido. Use apenas letras minúsculas, números e underline (_).",
          },
          400,
          h
        );
      }
      if (!bodyText) {
        return json({ ok: false, message: "O texto da mensagem é obrigatório." }, 400, h);
      }
      if (/^\{\{\d+\}\}/.test(bodyText) || /\{\{\d+\}\}$/.test(bodyText)) {
        return json(
          {
            ok: false,
            message: "O texto do modelo não pode começar nem terminar com uma variável ({{1}}, {{2}}).",
          },
          400,
          h
        );
      }
      if (headerText.length > 60) {
        return json({ ok: false, message: "O cabeçalho deve ter no máximo 60 caracteres." }, 400, h);
      }
      if (footerText.length > 60) {
        return json({ ok: false, message: "O rodapé deve ter no máximo 60 caracteres." }, 400, h);
      }

      const foundIndices = new Set<number>();
      let maxParam = 0;
      const paramRe = /\{\{(\d+)\}\}/g;
      let match: RegExpExecArray | null;
      while ((match = paramRe.exec(bodyText)) !== null) {
        const idx = Number(match[1]);
        if (!Number.isFinite(idx) || idx < 1) {
          return json(
            { ok: false, message: "Variáveis devem iniciar em {{1}} e usar apenas números positivos." },
            400,
            h
          );
        }
        foundIndices.add(idx);
        if (idx > maxParam) maxParam = idx;
      }
      for (let i = 1; i <= maxParam; i++) {
        if (!foundIndices.has(i)) {
          return json(
            {
              ok: false,
              message: `Sequência de variáveis inválida: falta {{${i}}} antes de {{${maxParam}}}.`,
            },
            400,
            h
          );
        }
      }

      const components: Array<Record<string, unknown>> = [];
      if (headerText) {
        components.push({
          type: "HEADER",
          format: "TEXT",
          text: headerText,
        });
      }

      const bodyComponent: Record<string, unknown> = {
        type: "BODY",
        text: bodyText,
      };
      if (maxParam > 0) {
        const samples = Array.from({ length: maxParam }, (_, i) => rawSamples[i] || `Exemplo ${i + 1}`);
        bodyComponent.example = { body_text: [samples] };
      }
      components.push(bodyComponent);

      if (footerText) {
        components.push({
          type: "FOOTER",
          text: footerText,
        });
      }

      const endpoint = templateId
        ? `https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(templateId)}`
        : `https://graph.facebook.com/${GRAPH_VERSION}/${wabaId}/message_templates`;

      const metaPayload: Record<string, unknown> = templateId
        ? {
            components,
            ...(allowCategoryEdit ? { category } : {}),
          }
        : {
            name: rawName,
            language,
            category,
            components,
          };

      const metaRes = await fetch(endpoint, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(metaPayload),
      });
      const metaJson = await metaRes.json().catch(() => ({}));
      if (!metaRes.ok) {
        return json(
          {
            ok: false,
            message:
              metaJson?.error?.error_user_msg ||
              metaJson?.error?.message ||
              "Erro ao enviar modelo para análise da Meta.",
          },
          400,
          h
        );
      }

      return json(
        {
          ok: true,
          id: metaJson?.id ? String(metaJson.id) : templateId || null,
          status: metaJson?.status ? String(metaJson.status) : "PENDING",
          category: metaJson?.category ? String(metaJson.category) : category,
          name: rawName,
          language,
        },
        200,
        h
      );
    }

    // Action 2c: delete_template
    if (action === "delete_template") {
      if (!accessToken || !wabaId) {
        return json(
          {
            ok: false,
            code: "META_SECRETS_MISSING",
            message: "META_WHATSAPP_ACCESS_TOKEN ou META_WABA_ID não configurado.",
          },
          200,
          h
        );
      }
      const name = String(body?.name || "").trim();
      const templateId = body?.templateId ? String(body.templateId).trim() : "";
      if (!name) {
        return json({ ok: false, message: "Nome do modelo obrigatório para exclusão." }, 400, h);
      }
      const url = `https://graph.facebook.com/${GRAPH_VERSION}/${wabaId}/message_templates?name=${encodeURIComponent(
        name
      )}${templateId ? `&hsm_id=${encodeURIComponent(templateId)}` : ""}`;
      const metaRes = await fetch(url, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const metaJson = await metaRes.json().catch(() => ({}));
      if (!metaRes.ok) {
        return json(
          {
            ok: false,
            message:
              metaJson?.error?.error_user_msg ||
              metaJson?.error?.message ||
              "Erro ao excluir modelo na Meta.",
          },
          400,
          h
        );
      }
      return json({ ok: true }, 200, h);
    }

    // Action 6: mark_read (does not require 24h window or outbound phone validation)
    if (action === "mark_read") {
      const messageId = String(body?.messageId || "").trim();
      const conversaId = body?.conversaId ? String(body.conversaId).trim() : "";
      if (!messageId) {
        return json({ ok: false, message: "messageId obrigatório." }, 400, h);
      }

      let resolvedPhoneNumberId = resolvePhoneNumberId(unidadeId, cfg);
      if (conversaId) {
        const { data: convRow } = await admin
          .from("whatsapp_conversas")
          .select("whatsapp_phone_number_id, unidade_id")
          .eq("id", conversaId)
          .maybeSingle();
        if (convRow?.whatsapp_phone_number_id) {
          resolvedPhoneNumberId = String(convRow.whatsapp_phone_number_id);
        } else if (convRow?.unidade_id && !resolvedPhoneNumberId) {
          resolvedPhoneNumberId = resolvePhoneNumberId(String(convRow.unidade_id), cfg);
        }

        await admin
          .from("whatsapp_conversas")
          .update({
            nao_lidas_count: 0,
            ultima_leitura_operador_em: new Date().toISOString(),
          })
          .eq("id", conversaId);
      }

      if (!accessToken || !resolvedPhoneNumberId || !messageId.startsWith("wamid.")) {
        return json({ ok: true, skipped: true }, 200, h);
      }

      try {
        const metaRes = await fetch(
          `https://graph.facebook.com/${GRAPH_VERSION}/${resolvedPhoneNumberId}/messages`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${accessToken}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              messaging_product: "whatsapp",
              status: "read",
              message_id: messageId,
            }),
          }
        );
        if (!metaRes.ok) {
          return json({ ok: false, skipped: true, status: metaRes.status }, 200, h);
        }
        return json({ ok: true }, 200, h);
      } catch {
        return json({ ok: false, skipped: true }, 200, h);
      }
    }

    if (!accessToken) {
      return json({ ok: false, code: "META_SECRETS_MISSING", message: "Secrets da Meta não configurados no Supabase." }, 500, h);
    }

    const phoneNumberId = resolvePhoneNumberId(unidadeId, cfg);
    if (!phoneNumberId) {
      return json({ ok: false, code: "PHONE_NUMBER_ID_MISSING", message: "Nenhum Phone Number ID configurado para esta loja ou padrão." }, 400, h);
    }

    const rawPhone = String(body?.phone || "");
    const toDigits = toMetaE164Digits(rawPhone);
    if (!toDigits || toDigits.length < 12) {
      return json({ ok: false, message: "Número de telefone inválido para envio." }, 400, h);
    }

    const conv = await ensureConversation(admin, {
      conversaId: body?.conversaId,
      rawPhone,
      phoneNumberId,
      unidadeId,
      clienteId: body?.clienteId,
    });
    if (!conv) {
      return json({ ok: false, message: "Não foi possível abrir a conversa." }, 500, h);
    }

    const isWindowOpen =
      Boolean(conv.janela_24h_expira_em) &&
      new Date(conv.janela_24h_expira_em as string).getTime() > Date.now();

    // Action 3: send_text (24h window required)
    if (action === "send_text") {
      const text = String(body?.message || "").trim();
      if (!text) return json({ ok: false, message: "Mensagem vazia." }, 400, h);
      if (!isWindowOpen) {
        return json({ ok: false, code: "WINDOW_EXPIRED", message: "Janela de 24h encerrada. Envie um Modelo aprovado pela Meta." }, 409, h);
      }

      const metaOut = await postMetaMessageWithBrFallback({
        phoneNumberId,
        accessToken,
        toDigits,
        payload: {
          type: "text",
          text: { preview_url: true, body: text },
        },
      });
      const metaJson = metaOut.json;
      if (!metaOut.ok) {
        return json({ ok: false, message: metaJson?.error?.message || "Falha no envio via Meta." }, 400, h);
      }

      const wamid = metaJson?.messages?.[0]?.id || null;
      await admin.from("whatsapp_mensagens").insert({
        conversa_id: conv.id,
        whatsapp_message_id: wamid,
        direcao: "OUTBOUND",
        remetente: "HUMANO",
        tipo: "text",
        conteudo: text,
        status_entrega: "sent",
        operador_nome: profile.nome,
        operador_email: profile.email,
      });

      await admin
        .from("whatsapp_conversas")
        .update({ ultima_mensagem_em: new Date().toISOString(), nao_lidas_count: 0 })
        .eq("id", conv.id);

      if (body?.clienteId) {
        await admin.from("crm_interacoes").insert({
          cliente_id: body.clienteId,
          lead_id: body?.leadId || null,
          tipo: "WHATSAPP_OUT",
          canal: "WHATSAPP",
          campanha_codigo: body?.campanhaCodigo || null,
          mensagem_resumo: text.slice(0, 240),
          operador_nome: profile.nome,
        });
      }

      return json({ ok: true, conversaId: conv.id, wamid }, 200, h);
    }

    // Action 4: send_media (24h window required)
    if (action === "send_media") {
      if (!isWindowOpen) {
        return json({ ok: false, code: "WINDOW_EXPIRED", message: "Janela de 24h encerrada para envio de mídia avulsa." }, 409, h);
      }
      const storagePath = String(body?.storagePath || "").trim();
      const mediaType = body?.mediaType === "document" ? "document" : "image";
      const fileName = body?.fileName ? String(body.fileName) : undefined;
      const mimeType = body?.mimeType ? String(body.mimeType) : null;
      const caption = body?.caption ? String(body.caption).trim() : "";
      if (!storagePath) return json({ ok: false, message: "storagePath obrigatório." }, 400, h);

      const { data: signed, error: signErr } = await admin.storage
        .from("whatsapp-midias")
        .createSignedUrl(storagePath, 300);
      if (signErr || !signed?.signedUrl) {
        return json({ ok: false, message: "Erro ao gerar URL assinada da mídia." }, 500, h);
      }

      const mediaPayload: Record<string, unknown> = { link: signed.signedUrl };
      if (caption) mediaPayload.caption = caption;
      if (mediaType === "document" && fileName) mediaPayload.filename = fileName;

      const metaOut = await postMetaMessageWithBrFallback({
        phoneNumberId,
        accessToken,
        toDigits,
        payload: {
          type: mediaType,
          [mediaType]: mediaPayload,
        },
      });
      const metaJson = metaOut.json;
      if (!metaOut.ok) {
        return json({ ok: false, message: metaJson?.error?.message || "Falha ao enviar mídia." }, 400, h);
      }

      const wamid = metaJson?.messages?.[0]?.id || null;
      await admin.from("whatsapp_mensagens").insert({
        conversa_id: conv.id,
        whatsapp_message_id: wamid,
        direcao: "OUTBOUND",
        remetente: "HUMANO",
        tipo: mediaType,
        conteudo: caption || fileName || (mediaType === "image" ? "Imagem enviada" : "Documento enviado"),
        midia_url: storagePath,
        midia_mime: mimeType,
        midia_nome: fileName || null,
        status_entrega: "sent",
        operador_nome: profile.nome,
        operador_email: profile.email,
      });

      await admin
        .from("whatsapp_conversas")
        .update({ ultima_mensagem_em: new Date().toISOString(), nao_lidas_count: 0 })
        .eq("id", conv.id);

      return json({ ok: true, conversaId: conv.id, wamid }, 200, h);
    }

    // Action 5: send_template (LGPD + Monthly MARKETING Cap enforced)
    if (action === "send_template") {
      const templateName = String(body?.templateName || "").trim();
      const languageCode = String(body?.languageCode || "pt_BR").trim();
      const category = String(body?.category || "UTILITY").toUpperCase();
      const bodyParams = Array.isArray(body?.bodyParams) ? body.bodyParams : [];
      const renderedPreview = String(body?.renderedPreview || `[Modelo ${templateName}]`);

      if (!templateName) {
        return json({ ok: false, message: "templateName obrigatório." }, 400, h);
      }

      if (category === "MARKETING") {
        if (body?.clienteId) {
          const { data: cust } = await admin
            .from("clientes")
            .select("aceita_campanhas_whatsapp")
            .eq("id", body.clienteId)
            .maybeSingle();
          if (cust && !cust.aceita_campanhas_whatsapp) {
            return json({ ok: false, code: "LGPD_OPTOUT", message: "Cliente não aceita mensagens de marketing (LGPD)." }, 403, h);
          }
        }

        const limit = Number(cfg?.monthlyMarketingLimit ?? 200);
        if (limit > 0) {
          const used = await getMonthlyMarketingUsage(admin);
          if (used >= limit) {
            return json({ ok: false, code: "MARKETING_LIMIT_REACHED", message: `Teto mensal de ${limit} mensagens MARKETING atingido (${used}/${limit}).`, used, limit }, 429, h);
          }
        }
      }

      const components: unknown[] = [];
      if (body?.headerMediaUrl) {
        const headerType = body?.headerMediaType === "document" ? "document" : "image";
        components.push({
          type: "header",
          parameters: [{ type: headerType, [headerType]: { link: String(body.headerMediaUrl) } }],
        });
      }
      if (bodyParams.length > 0) {
        components.push({
          type: "body",
          parameters: bodyParams.map((p: unknown) => {
            const val = String(p ?? "").trim();
            return { type: "text", text: val || "-" };
          }),
        });
      }

      const metaOut = await postMetaMessageWithBrFallback({
        phoneNumberId,
        accessToken,
        toDigits,
        payload: {
          type: "template",
          template: {
            name: templateName,
            language: { code: languageCode },
            ...(components.length > 0 ? { components } : {}),
          },
        },
      });
      const metaJson = metaOut.json;
      if (!metaOut.ok) {
        const metaCode = Number(metaJson?.error?.code || 0);
        const friendlyMsg =
          metaCode === 132001
            ? `Modelo "${templateName}" (idioma ${languageCode}) não encontrado ou não aprovado na sua conta Meta WABA. Sincronize os modelos aprovados e tente novamente.`
            : metaJson?.error?.message || "Erro ao enviar modelo Meta.";
        return json({ ok: false, message: friendlyMsg }, 400, h);
      }

      const wamid = metaJson?.messages?.[0]?.id || null;
      await admin.from("whatsapp_mensagens").insert({
        conversa_id: conv.id,
        whatsapp_message_id: wamid,
        direcao: "OUTBOUND",
        remetente: "HUMANO",
        tipo: "template",
        conteudo: renderedPreview,
        template_name: templateName,
        template_categoria: ["UTILITY", "MARKETING", "AUTHENTICATION"].includes(category) ? category : "UTILITY",
        campanha_codigo: body?.campanhaCodigo || null,
        status_entrega: "sent",
        operador_nome: profile.nome,
        operador_email: profile.email,
      });

      await admin
        .from("whatsapp_conversas")
        .update({ ultima_mensagem_em: new Date().toISOString() })
        .eq("id", conv.id);

      if (body?.clienteId) {
        await admin.from("crm_interacoes").insert({
          cliente_id: body.clienteId,
          lead_id: body?.leadId || null,
          tipo: "WHATSAPP_OUT",
          canal: "WHATSAPP",
          campanha_codigo: body?.campanhaCodigo || null,
          mensagem_resumo: renderedPreview.slice(0, 240),
          operador_nome: profile.nome,
        });
      }

      return json({ ok: true, conversaId: conv.id, wamid }, 200, h);
    }

    return json({ ok: false, message: "Ação desconhecida." }, 400, h);
  } catch (err) {
    console.error("whatsapp-send error:", err);
    return json({ ok: false, message: "Erro interno no envio WhatsApp." }, 500, h);
  }
});
