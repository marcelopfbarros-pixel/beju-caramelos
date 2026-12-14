import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const GRAPH_VERSION = Deno.env.get("META_GRAPH_VERSION") || "v22.0";
const MAX_MEDIA_BYTES = 16 * 1024 * 1024;
const OPT_OUT_RE = /^(sair|parar|stop|cancelar|descadastrar|nao quero|não quero)$/i;

interface CrmWhatsAppConfig {
  transportMode?: string;
  autoCreateLeadOnInbound?: boolean;
  defaultUnitId?: string | null;
  defaultPhoneNumberId?: string | null;
  unitPhoneNumberIds?: Record<string, string>;
}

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

async function verifyMetaSignature(
  rawBody: string,
  headerSig: string | null,
  appSecret: string
): Promise<boolean> {
  if (!headerSig || !headerSig.startsWith("sha256=") || !appSecret) return false;
  const expectedHex = headerSig.slice(7).trim().toLowerCase();
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(appSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sigBuf = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(rawBody)
  );
  const actualHex = Array.from(new Uint8Array(sigBuf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return constantTimeEqual(actualHex, expectedHex);
}

function normalizeBrPhone(raw: string): string {
  const digits = String(raw || "").replace(/\D/g, "");
  if ((digits.length === 12 || digits.length === 13) && digits.startsWith("55")) {
    return digits.slice(2);
  }
  return digits;
}

function buildPhoneCandidates(raw: string): string[] {
  const norm = normalizeBrPhone(raw);
  const set = new Set<string>();
  if (!norm) return [];
  set.add(norm);
  set.add("55" + norm);
  if (norm.length === 11 && norm[2] === "9") {
    const withoutNine = norm.slice(0, 2) + norm.slice(3);
    set.add(withoutNine);
    set.add("55" + withoutNine);
  } else if (norm.length === 10) {
    const withNine = norm.slice(0, 2) + "9" + norm.slice(2);
    set.add(withNine);
    set.add("55" + withNine);
  }
  return Array.from(set);
}

function resolveUnitFromPhoneNumberId(
  phoneNumberId: string | undefined,
  cfg: CrmWhatsAppConfig
): string | null {
  const map = cfg.unitPhoneNumberIds || {};
  if (phoneNumberId) {
    for (const [unitId, mappedPhoneId] of Object.entries(map)) {
      if (String(mappedPhoneId || "").trim() === phoneNumberId) {
        return unitId;
      }
    }
  }
  return cfg.defaultUnitId || null;
}

function extFromMime(mime: string | undefined, fallbackType: string): string {
  const clean = String(mime || "").split(";")[0].trim().toLowerCase();
  const map: Record<string, string> = {
    "audio/ogg": "ogg",
    "audio/mpeg": "mp3",
    "audio/mp4": "m4a",
    "audio/aac": "aac",
    "audio/webm": "webm",
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "application/pdf": "pdf",
  };
  if (map[clean]) return map[clean];
  if (fallbackType === "audio") return "ogg";
  if (fallbackType === "image") return "jpg";
  if (fallbackType === "document") return "pdf";
  return "bin";
}

function extractMessageContent(msg: any): {
  tipo: "text" | "audio" | "image" | "document" | "interactive" | "template";
  conteudo: string | null;
  mediaId: string | null;
  midiaMime: string | null;
  midiaNome: string | null;
  quickReplyPayload: string | null;
} {
  const rawType = String(msg?.type || "text");
  if (rawType === "text") {
    return {
      tipo: "text",
      conteudo: msg?.text?.body ?? null,
      mediaId: null,
      midiaMime: null,
      midiaNome: null,
      quickReplyPayload: null,
    };
  }
  if (rawType === "audio") {
    return {
      tipo: "audio",
      conteudo: "Áudio recebido",
      mediaId: msg?.audio?.id || null,
      midiaMime: msg?.audio?.mime_type || "audio/ogg",
      midiaNome: null,
      quickReplyPayload: null,
    };
  }
  if (rawType === "image") {
    return {
      tipo: "image",
      conteudo: msg?.image?.caption || "Imagem recebida",
      mediaId: msg?.image?.id || null,
      midiaMime: msg?.image?.mime_type || "image/jpeg",
      midiaNome: null,
      quickReplyPayload: null,
    };
  }
  if (rawType === "document") {
    return {
      tipo: "document",
      conteudo: msg?.document?.caption || msg?.document?.filename || "Documento recebido",
      mediaId: msg?.document?.id || null,
      midiaMime: msg?.document?.mime_type || "application/pdf",
      midiaNome: msg?.document?.filename || null,
      quickReplyPayload: null,
    };
  }
  if (rawType === "button") {
    return {
      tipo: "interactive",
      conteudo: msg?.button?.text || msg?.button?.payload || null,
      mediaId: null,
      midiaMime: null,
      midiaNome: null,
      quickReplyPayload: msg?.button?.payload || null,
    };
  }
  if (rawType === "interactive") {
    const reply = msg?.interactive?.button_reply || msg?.interactive?.list_reply;
    return {
      tipo: "interactive",
      conteudo: reply?.title || reply?.id || "[Interação]",
      mediaId: null,
      midiaMime: null,
      midiaNome: null,
      quickReplyPayload: reply?.id || null,
    };
  }
  return {
    tipo: "text",
    conteudo: `[Mensagem ${rawType}]`,
    mediaId: null,
    midiaMime: null,
    midiaNome: null,
    quickReplyPayload: null,
  };
}

async function downloadAndStoreMedia(
  admin: ReturnType<typeof createClient>,
  conversaId: string,
  wamid: string,
  mediaId: string,
  mimeType: string | null,
  msgType: string,
  accessToken: string
): Promise<{ path: string | null; error?: string }> {
  if (!accessToken) return { path: null, error: "META_WHATSAPP_ACCESS_TOKEN absent" };
  try {
    const metaRes = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${mediaId}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!metaRes.ok) {
      return { path: null, error: `Meta media lookup ${metaRes.status}` };
    }
    const metaJson = await metaRes.json();
    const mediaUrl = metaJson?.url;
    if (!mediaUrl) return { path: null, error: "Meta media URL missing" };

    const binRes = await fetch(mediaUrl, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!binRes.ok) {
      return { path: null, error: `Meta media download ${binRes.status}` };
    }
    const buf = new Uint8Array(await binRes.arrayBuffer());
    if (buf.byteLength > MAX_MEDIA_BYTES) {
      return { path: null, error: "Media exceeds 16 MB limit" };
    }

    const resolvedMime = (metaJson?.mime_type || mimeType || "application/octet-stream").split(";")[0].trim();
    const ext = extFromMime(resolvedMime, msgType);
    const safeWamid = wamid.replace(/[^a-zA-Z0-9._-]/g, "_");
    const storagePath = `${conversaId}/${safeWamid}.${ext}`;

    const { error: upErr } = await admin.storage
      .from("whatsapp-midias")
      .upload(storagePath, buf, { contentType: resolvedMime, upsert: true });

    if (upErr) return { path: null, error: upErr.message };
    return { path: storagePath };
  } catch (err) {
    return { path: null, error: err instanceof Error ? err.message : String(err) };
  }
}

async function findCustomerByPhone(
  admin: ReturnType<typeof createClient>,
  rawPhone: string
): Promise<{ id: string; nome: string; aceita_campanhas_whatsapp: boolean } | null> {
  const candidates = new Set(buildPhoneCandidates(rawPhone));
  if (candidates.size === 0) return null;
  const { data } = await admin
    .from("clientes")
    .select("id, nome, telefone, aceita_campanhas_whatsapp")
    .limit(500);
  if (!Array.isArray(data)) return null;
  for (const c of data) {
    const cNorm = normalizeBrPhone(c.telefone || "");
    if (cNorm && candidates.has(cNorm)) {
      return {
        id: c.id,
        nome: c.nome,
        aceita_campanhas_whatsapp: Boolean(c.aceita_campanhas_whatsapp),
      };
    }
  }
  return null;
}

async function upsertConversation(
  admin: ReturnType<typeof createClient>,
  params: {
    rawPhone: string;
    phoneNumberId: string;
    unidadeId: string | null;
    clienteId: string | null;
    contatoNome: string | null;
    isInbound: boolean;
  }
): Promise<string | null> {
  const norm = normalizeBrPhone(params.rawPhone);
  if (!norm) return null;

  let q = admin
    .from("whatsapp_conversas")
    .select("id, nao_lidas_count, cliente_id, unidade_id, contato_nome")
    .eq("telefone_normalizado", norm);

  if (params.phoneNumberId) {
    q = q.eq("whatsapp_phone_number_id", params.phoneNumberId);
  } else {
    q = q.is("whatsapp_phone_number_id", null);
  }

  const { data: existing } = await q.maybeSingle();
  const nowIso = new Date().toISOString();
  const win24hIso = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

  if (existing?.id) {
    const patch: Record<string, unknown> = {
      ultima_mensagem_em: nowIso,
      cliente_id: existing.cliente_id || params.clienteId,
      unidade_id: existing.unidade_id || params.unidadeId,
      contato_nome: params.contatoNome || existing.contato_nome,
    };
    if (params.isInbound) {
      patch.janela_24h_expira_em = win24hIso;
      patch.nao_lidas_count = Number(existing.nao_lidas_count || 0) + 1;
    }
    await admin.from("whatsapp_conversas").update(patch).eq("id", existing.id);
    return existing.id;
  }

  const { data: inserted, error } = await admin
    .from("whatsapp_conversas")
    .insert({
      cliente_telefone: params.rawPhone,
      cliente_id: params.clienteId,
      unidade_id: params.unidadeId,
      whatsapp_phone_number_id: params.phoneNumberId || null,
      contato_nome: params.contatoNome,
      modo: "HUMANO",
      janela_24h_expira_em: params.isInbound ? win24hIso : null,
      ultima_mensagem_em: nowIso,
      nao_lidas_count: params.isInbound ? 1 : 0,
    })
    .select("id")
    .single();

  if (error) {
    console.error("upsertConversation insert error:", error.message);
    return null;
  }
  return inserted?.id || null;
}

async function handleLgpdOptOut(
  admin: ReturnType<typeof createClient>,
  params: { rawPhone: string; clienteId: string | null }
) {
  const nowIso = new Date().toISOString();
  const candidates = buildPhoneCandidates(params.rawPhone);

  if (params.clienteId) {
    await admin
      .from("clientes")
      .update({ aceita_campanhas_whatsapp: false, optout_marketing_em: nowIso })
      .eq("id", params.clienteId);

    await admin.from("crm_interacoes").insert({
      cliente_id: params.clienteId,
      tipo: "OPTOUT",
      canal: "WHATSAPP",
      mensagem_resumo: "Opt-out automático via WhatsApp (resposta do cliente).",
      operador_nome: "Sistema (Webhook Meta)",
    });
  }

  if (candidates.length > 0) {
    const { data: prospects } = await admin
      .from("crm_prospects")
      .select("id")
      .in("telefone_normalizado", candidates);

    const prospectIds = (prospects || []).map((p: any) => p.id);
    if (prospectIds.length > 0) {
      await admin
        .from("crm_prospects")
        .update({ status: "NAO_CONTATAR", updated_at: nowIso })
        .in("id", prospectIds);

      await admin
        .from("crm_prospeccao_fila")
        .update({ status: "CANCELADO", erro_ultimo: "Opt-out LGPD do contato" })
        .in("prospect_id", prospectIds)
        .in("status", ["PENDENTE", "PRONTO", "PAUSADO"]);
    }
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === "GET") {
    const url = new URL(req.url);
    const mode = url.searchParams.get("hub.mode") || "";
    const token = url.searchParams.get("hub.verify_token") || "";
    const challenge = url.searchParams.get("hub.challenge") || "";
    const expected = Deno.env.get("META_WEBHOOK_VERIFY_TOKEN") || "";

    if (mode === "subscribe" && expected && constantTimeEqual(token, expected)) {
      return new Response(challenge, {
        status: 200,
        headers: { "Content-Type": "text/plain" },
      });
    }
    return new Response("Forbidden", { status: 403 });
  }

  if (req.method !== "POST") {
    return json({ ok: false, message: "Method not allowed" }, 405);
  }

  try {
    const appSecret = Deno.env.get("META_APP_SECRET") || "";
    const rawBody = await req.text();
    const sig = req.headers.get("x-hub-signature-256");

    const validSig = await verifyMetaSignature(rawBody, sig, appSecret);
    if (!validSig) {
      return json({ ok: false, message: "Invalid webhook signature" }, 401);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
    const accessToken = Deno.env.get("META_WHATSAPP_ACCESS_TOKEN") || "";
    if (!supabaseUrl || !serviceKey) {
      return json({ ok: false, message: "Supabase service credentials missing" }, 500);
    }

    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: cfgRow } = await admin
      .from("app_configuracoes")
      .select("valor")
      .eq("chave", "crm_whatsapp_config")
      .maybeSingle();
    const cfg = (cfgRow?.valor || {}) as CrmWhatsAppConfig;

    const payload = JSON.parse(rawBody || "{}");
    const entries = Array.isArray(payload?.entry) ? payload.entry : [];

    for (const entry of entries) {
      const changes = Array.isArray(entry?.changes) ? entry.changes : [];
      for (const change of changes) {
        const field = String(change?.field || "");
        const value = change?.value || {};
        const phoneNumberId = String(value?.metadata?.phone_number_id || "");
        const unidadeId = resolveUnitFromPhoneNumberId(phoneNumberId, cfg);

        // 1. Delivery Status Updates
        const statuses = Array.isArray(value?.statuses) ? value.statuses : [];
        for (const st of statuses) {
          const wamid = st?.id;
          const statusVal = String(st?.status || "");
          if (!wamid || !["sent", "delivered", "read", "failed"].includes(statusVal)) continue;

          const errDetail =
            statusVal === "failed" && Array.isArray(st?.errors) && st.errors[0]
              ? `${st.errors[0].code || ""} ${st.errors[0].title || st.errors[0].message || ""}`.trim()
              : null;

          let q = admin
            .from("whatsapp_mensagens")
            .update({
              status_entrega: statusVal,
              ...(errDetail ? { erro_detalhe: errDetail } : {}),
            })
            .eq("whatsapp_message_id", wamid);

          if (statusVal === "sent") {
            q = q.not("status_entrega", "in", '("delivered","read")');
          } else if (statusVal === "delivered") {
            q = q.neq("status_entrega", "read");
          }

          await q;
        }

        // 2. Inbound Customer Messages
        if (field === "messages") {
          const contacts = Array.isArray(value?.contacts) ? value.contacts : [];
          const messages = Array.isArray(value?.messages) ? value.messages : [];

          for (const msg of messages) {
            const wamid = String(msg?.id || "");
            const fromPhone = String(msg?.from || "");
            if (!wamid || !fromPhone) continue;

            const contactProfile = contacts.find((c: any) => c?.wa_id === fromPhone) || contacts[0];
            const contatoNome = contactProfile?.profile?.name || null;
            const customer = await findCustomerByPhone(admin, fromPhone);

            const conversaId = await upsertConversation(admin, {
              rawPhone: fromPhone,
              phoneNumberId,
              unidadeId,
              clienteId: customer?.id || null,
              contatoNome: customer?.nome || contatoNome,
              isInbound: true,
            });
            if (!conversaId) continue;

            const extracted = extractMessageContent(msg);
            let storedMediaPath: string | null = null;
            let mediaError: string | undefined;

            if (extracted.mediaId) {
              const res = await downloadAndStoreMedia(
                admin,
                conversaId,
                wamid,
                extracted.mediaId,
                extracted.midiaMime,
                extracted.tipo,
                accessToken
              );
              storedMediaPath = res.path;
              mediaError = res.error;
            }

            const { error: msgErr } = await admin.from("whatsapp_mensagens").insert({
              conversa_id: conversaId,
              whatsapp_message_id: wamid,
              direcao: "INBOUND",
              remetente: "CLIENTE",
              tipo: extracted.tipo,
              conteudo: extracted.conteudo,
              midia_url: storedMediaPath,
              midia_mime: extracted.midiaMime,
              midia_nome: extracted.midiaNome,
              metadata: mediaError ? { media_error: mediaError } : {},
            });

            // Ignore duplicate webhook retries (23505)
            if (msgErr && msgErr.code === "23505") continue;

            const cleanBody = String(extracted.conteudo || "")
              .trim()
              .replace(/[.!?,;]+$/g, "");
            const isOptOut =
              extracted.quickReplyPayload === "OPT_OUT" || OPT_OUT_RE.test(cleanBody);

            if (isOptOut) {
              await handleLgpdOptOut(admin, {
                rawPhone: fromPhone,
                clienteId: customer?.id || null,
              });
            }

            // Promote CONTATADO prospects to RESPONDEU
            const candidates = buildPhoneCandidates(fromPhone);
            if (!isOptOut && candidates.length > 0) {
              await admin
                .from("crm_prospects")
                .update({
                  status: "RESPONDEU",
                  ultimo_contato_em: new Date().toISOString(),
                })
                .in("telefone_normalizado", candidates)
                .eq("status", "CONTATADO");
            }

            // Log interaction on open CRM lead or optionally auto-create
            if (customer?.id) {
              const { data: openLead } = await admin
                .from("crm_leads")
                .select("id")
                .eq("cliente_id", customer.id)
                .not("etapa", "in", '("GANHO","PERDIDO")')
                .order("updated_at", { ascending: false })
                .limit(1)
                .maybeSingle();

              if (openLead?.id) {
                await admin.from("crm_leads").update({ ultimo_contato_em: new Date().toISOString() }).eq("id", openLead.id);
                await admin.from("crm_interacoes").insert({
                  cliente_id: customer.id,
                  lead_id: openLead.id,
                  tipo: "WHATSAPP_IN",
                  canal: "WHATSAPP",
                  mensagem_resumo: (extracted.conteudo || "").slice(0, 240),
                  operador_nome: customer.nome,
                });
              }
            } else if (!isOptOut && cfg.autoCreateLeadOnInbound && unidadeId) {
              await admin.from("crm_leads").insert({
                unidade_id: unidadeId,
                titulo: `Contato WhatsApp (${contatoNome || fromPhone})`,
                cliente_nome: contatoNome || fromPhone,
                cliente_telefone: fromPhone,
                origem: "WHATSAPP",
                etapa: "NOVO_CONTATO",
                temperatura: "MORNO",
              });
            }

            await admin.from("avisos_atividade").insert({
              tipo: "WHATSAPP_INBOUND",
              severidade: "INFO",
              titulo: `Nova mensagem de ${customer?.nome || contatoNome || fromPhone}`,
              mensagem: (extracted.conteudo || "Nova mídia recebida").slice(0, 180),
              ator_nome: customer?.nome || contatoNome || "Cliente",
              unidade_id: unidadeId,
              referencia_id: conversaId,
            });
          }
        }

        // 3. Coexistence Mobile App Echoes (messages sent from store physical phones)
        if (field === "smb_message_echoes") {
          const echoes = Array.isArray(value?.message_echoes)
            ? value.message_echoes
            : Array.isArray(value?.messages)
            ? value.messages
            : [];

          for (const echo of echoes) {
            const wamid = String(echo?.id || "");
            const toPhone = String(echo?.to || "");
            if (!wamid || !toPhone) continue;

            const customer = await findCustomerByPhone(admin, toPhone);
            const conversaId = await upsertConversation(admin, {
              rawPhone: toPhone,
              phoneNumberId,
              unidadeId,
              clienteId: customer?.id || null,
              contatoNome: customer?.nome || null,
              isInbound: false,
            });
            if (!conversaId) continue;

            const extracted = extractMessageContent(echo);
            await admin
              .from("whatsapp_mensagens")
              .insert({
                conversa_id: conversaId,
                whatsapp_message_id: wamid,
                direcao: "OUTBOUND",
                remetente: "HUMANO",
                tipo: extracted.tipo,
                conteudo: extracted.conteudo,
                status_entrega: "sent",
                operador_nome: "Celular da Loja",
                metadata: { via_coexistence: true },
              });
          }
        }
      }
    }

    return json({ ok: true }, 200);
  } catch (err) {
    console.error("whatsapp-webhook error:", err);
    return json({ ok: false, message: "Internal webhook error" }, 500);
  }
});
