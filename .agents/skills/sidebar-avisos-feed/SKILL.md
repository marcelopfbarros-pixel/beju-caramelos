---
name: sidebar-avisos-feed
description: >-
  Guides the maintenance, extension, and verification of the playful "Avisos" section below "Configurações" in the left Sidebar (24h / 7-day operational radar and user activity log). Use whenever adding new activity alert triggers, adjusting thresholds (large orders, overdue deliveries, out-of-stock alerts), modifying public.avisos_atividade RLS/persistence, or updating the Mural de Avisos UI and Sidebar card.
---

# Sidebar "Avisos" & Mural de Avisos — JuJu Delivery (Beju Caramelos)

Use this skill whenever extending, styling, or debugging the **Avisos** feed located below `"Configurações"` in the left `Sidebar`.

---

## 1. Architecture Overview (Dual-Source Feed)

The **Avisos** feature combines two sources inside [`buildAvisosFeed()`](file:///c:/Users/marce/antigravity/JuJu%20-%20Delivery/src/utils/avisosFeed.ts):

1. **Persisted User Activity Log (`public.avisos_atividade` + `localStorage` fallback)**:
   - Captures discrete events at action time in [`src/App.tsx`](file:///c:/Users/marce/antigravity/JuJu%20-%20Delivery/src/App.tsx) via `recordActivityNotice(...)`:
     - `PEDIDO_CANCELADO` (includes `motivoCancelamento`)
     - `PEDIDO_EXCLUIDO`
     - `NOVO_USUARIO` / `USUARIO_STATUS`
     - `PEDIDO_GRANDE` (new order with `>= 10` units or `>= R$ 300,00`)
     - `PEDIDO_REPOSICAO` (`#REP-...`)
     - `PRODUCAO_CANCELADA`
     - `ESTOQUE_FALTA` (when stock drops to `0`)
2. **Live Operational Radar (Computed from In-Memory State)**:
   - Deduplicated against persisted events via `tipo + referenciaId` so the same order never appears twice.
   - Surfaces real-time issues even if triggered outside the current session:
     - Canceled orders within `24h` / `7d` (displaying `motivoCancelamento`)
     - Undelivered / overdue orders (`status` not `ENTREGUE`/`CANCELADO`, `dataHoraEntregaFim || dataHoraEntrega < now`) within `24h` / `7d`
     - Out-of-stock items (`quantidadeAtual <= 0`) & consolidated low-stock summary (`<= quantidadeMinima`)
     - Large orders (`>= LARGE_ORDER_MIN_QTY` or `>= LARGE_ORDER_MIN_VALUE`) & open `#REP-...` orders within `24h` / `7d`
     - Canceled production batches (`CANCELADA`) within `24h` / `7d`
     - Consolidated `NF_PENDENTE` reminder when reconciled orders await invoice issuance.

---

## 2. Database Table & RLS (`public.avisos_atividade`)

- **Migration**: [`supabase/migrations/20261129_create_avisos_atividade.sql`](file:///c:/Users/marce/antigravity/JuJu%20-%20Delivery/supabase/migrations/20261129_create_avisos_atividade.sql)
- **RLS Rules**:
  - `SELECT` (`auth_select_avisos_atividade`): `TO authenticated USING (private.is_active_operator())`
  - `INSERT` (`auth_insert_avisos_atividade`): `TO authenticated WITH CHECK (private.is_active_operator())`
  - `DELETE` (`admin_delete_avisos_atividade`): `TO authenticated USING (private.is_admin())`
  - **Zero `anon` policies** — never expose operational alerts before operator sign-in.
- **Service Helpers** ([`src/services/supabaseService.ts`](file:///c:/Users/marce/antigravity/JuJu%20-%20Delivery/src/services/supabaseService.ts)):
  - `SupabaseService.getActivityNotices(days = 7)`
  - `SupabaseService.logActivityNotice(event)` (never throws UI-blocking errors if offline).

---

## 3. UI & Playful Design Rules (Beju Caramelos Tone)

- **Placement Rule ([`src/components/Sidebar.tsx`](file:///c:/Users/marce/antigravity/JuJu%20-%20Delivery/src/components/Sidebar.tsx))**:
  - Keep existing Sidebar rules untouched (collapse button left of `MENU`, mobile `Painel` right before `Configurações`, `Pedidos` badge strictly `confirmedOrdersCount`).
  - Render **Avisos** strictly **below `"Configurações"`** inside a playful dashed-border container (`border-t border-dashed border-pink-200`):
    - **Expanded**: Candy pastel card (`bg-gradient-to-br from-amber-50 via-pink-50 to-violet-50 border-pink-200`) showing `<Bell />`, **"Avisos"**, pulsing pink unread badge (or 24h badge), 2-line preview of the latest alert, and `"24h · até 7d →"`.
    - **Collapsed**: Compact gradient bell button with unread dot/indicator and descriptive tooltip.
- **Mural de Avisos Drawer ([`src/components/AvisosPanel.tsx`](file:///c:/Users/marce/antigravity/JuJu%20-%20Delivery/src/components/AvisosPanel.tsx))**:
  - Default window: **`Últimas 24h`**, with 1-click toggle to **`Últimos 7 dias`**.
  - Category chips: `Todos`, `Cancelados`, `Atrasados`, `Estoque`, `Encomendões`, `Equipe`.
  - Playful, warm confectionery copy (e.g., *"Ih, melou o caramelo!"*, *"Zerou o pote!"*, *"Encomendão no radar!"*, *"Tudo docinho e tranquilo por aqui!"*) paired with clear factual details (order code, reason for cancellation, actor, relative time BR, formatted BRL currency via `formatCurrencyBR`).
  - Clicking **"Abrir →"** on a notice closes the drawer and navigates straight to the relevant screen (and pre-filters/opens the order when applicable).

---

## 4. How to Add a New Alert Type

1. Add the new union member to `ActivityNoticeType` in [`src/types.ts`](file:///c:/Users/marce/antigravity/JuJu%20-%20Delivery/src/types.ts).
2. Add its emoji, category (`AvisoCategory`), tone, and default target screen mapping inside [`src/utils/avisosFeed.ts`](file:///c:/Users/marce/antigravity/JuJu%20-%20Delivery/src/utils/avisosFeed.ts).
3. Emit the event via `recordActivityNotice(...)` at the mutation handler in [`src/App.tsx`](file:///c:/Users/marce/antigravity/JuJu%20-%20Delivery/src/App.tsx) (or derive it inside `buildAvisosFeed()` using `dedupKey(tipo, referenciaId)`).
4. Always use `formatCurrencyBR(...)` for any monetary figure (never raw `.toFixed(2)`).

---

## 5. Verification Checklist

After modifying the Avisos feed or triggers:
1. Run `npx tsc --noEmit` (must exit `0`).
2. Run `npm run build` (must exit `0`).
3. Verify `buildAvisosFeed` with Node (`esbuild`) asserting `24h` vs `7d` filtering, cancellation reason visibility, large order thresholds, out-of-stock alerts, and deduplication.
4. Check `get_advisors(type: "security")` if any SQL change touched `public.avisos_atividade`.
