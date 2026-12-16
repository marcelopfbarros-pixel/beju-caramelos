---
name: crm-whatsapp-cloud-api
description: >-
  Guides maintenance and troubleshooting of the JuJu Delivery WhatsApp Cloud API
  chat (`CrmWhatsAppChatDrawer`), Meta templates, automatic read receipts,
  webhook status ordering, and the Portuguese WhatsApp order parser. Use when
  modifying WhatsApp template syncing/sending, read-state sync, webhook handlers,
  or `whatsappParserService` / `parse-whatsapp-order`.
---

# CRM WhatsApp Cloud API & Order Parser

## 1. Modelos Meta Aprovados (evitando erro `#132001`)
- Nunca enviar nomes de modelos hardcoded/placeholder (`juju_pos_entrega_v1`, etc.) quando a WABA não os possui aprovados (`#132001: Template name does not exist in the translation`).
- Sempre sincronizar os modelos reais com `status === 'APPROVED'` via `whatsapp-send` (`action: "sync_templates"`), retornando `bodyText`, `headerFormat`, `headerText`, `footerText`, `paramCount` e `exampleParams`.
- No envio (`action: "send_template"`), usar exatamente `name`, `language` e `category` do modelo aprovado e sanitizar parâmetros vazios (`val || "-"`).

## 2. Leitura Automática e Recibos Bidirecionais
- **Frontend (`CrmWhatsAppChatDrawer.tsx`)**:
  - Considerar a conversa realmente visualizada apenas quando `isViewingSelectedThread` for verdadeiro (`isOpen && selectedConv?.id && (isDesktopViewport || mobileShowDetail) && isPageVisible`) — nunca zerar `naoLidasCount` no mobile enquanto `mobileShowDetail === false`.
  - Ao visualizar ou responder: zerar `naoLidasCount` otimisticamente, chamar `markWhatsAppConversationRead(conversaId)` e, em `CLOUD_API`, enviar recibo para a última mensagem `INBOUND` com `wamid.*` via `markWhatsAppMessageReadOnMeta` (`action: "mark_read"` em `whatsapp-send`).
  - Separar o `useEffect` de troca de conversa do `useEffect` de `messageRefreshNonce` (refresh silencioso, sem piscar loading nem resetar seleção de pedido/compositor), mantendo polling silencioso de fallback a cada 10s enquanto a aba estiver visível.
- **Webhook (`whatsapp-webhook/index.ts`)**:
  - Proteger atualizações de `status_entrega` contra eventos fora de ordem: `sent` não sobrescreve `delivered`/`read`; `delivered` não sobrescreve `read`.

## 3. Extração de Pedidos (`whatsappParserService.ts` + `parse-whatsapp-order`)
- Se `GEMINI_API_KEY` não estiver configurada nos Secrets do Supabase, a Edge Function retorna `GEMINI_API_KEY_NOT_SET` e o frontend executa `localFallbackParse`.
- O fallback local deve manter:
  - Normalização/stemming de plurais e gênero em português (`stemPtWord`, `tokensEquivalent`).
  - Separação de tokens de peso/tamanho (`200g`, `500ml`) para não penalizar cobertura e usá-los apenas como bônus de desempate.
  - Quantidades numéricas e por extenso (`extractClauseQuantity`: `dois`, `duas`, `meia dúzia`, etc.) sem colidir com peso, horário, data, CEP ou telefone.
  - Quebra de cláusulas por ponto final não-decimal e detecção de itens não encontrados em `unmatchedItems`.

## 4. UI do Chat & Ambiente de Worktree
- Cadastro em 1 clique no card de contato usa container `<div role="button">` + botão dedicado (sem `<button>` aninhado).
- Seleção de anexo apenas faz upload/stage e aguarda o clique no botão de envio.
- Em worktrees Windows, comandos `git` exigem `BypassSandbox: true` porque `.git` aponta para o repositório pai fora do sandbox.
