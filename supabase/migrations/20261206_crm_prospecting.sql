-- ============================================================================
-- CRM Cold Prospecting Pool & Assisted Timed Cadence Queue
-- Strictly additive migration: public.crm_prospects, public.crm_prospeccao_fila,
-- indexes, and RLS policies gated by private.can_access_crm() / private.is_admin()
-- ============================================================================

-- 1. Cold Prospecting Contacts Pool (isolated from paying public.clientes)
CREATE TABLE IF NOT EXISTS public.crm_prospects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nome TEXT NOT NULL,
  telefone TEXT NOT NULL,
  telefone_normalizado TEXT NOT NULL UNIQUE,
  lote_origem TEXT NOT NULL DEFAULT 'Manual',
  status TEXT NOT NULL DEFAULT 'NAO_CONTATADO' CHECK (
    status IN ('NAO_CONTATADO', 'AGENDADO', 'CONTATADO', 'RESPONDEU', 'PROMOVIDO', 'NAO_CONTATAR')
  ),
  template_id TEXT,
  ultimo_contato_em TIMESTAMPTZ,
  lead_convertido_id UUID REFERENCES public.crm_leads(id) ON DELETE SET NULL,
  cliente_existente_id UUID REFERENCES public.clientes(id) ON DELETE SET NULL,
  observacoes TEXT,
  criado_por TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_crm_prospects_status_created
  ON public.crm_prospects (status, created_at);

CREATE INDEX IF NOT EXISTS idx_crm_prospects_lote_origem
  ON public.crm_prospects (lote_origem);

-- 2. Scheduled Prospecting Queue (supports Mode A Assisted & Mode B API)
CREATE TABLE IF NOT EXISTS public.crm_prospeccao_fila (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  prospect_id UUID NOT NULL REFERENCES public.crm_prospects(id) ON DELETE CASCADE,
  lote_envio_id TEXT NOT NULL,
  template_id TEXT NOT NULL,
  campanha_codigo TEXT NOT NULL,
  mensagem_renderizada TEXT NOT NULL,
  modo_envio TEXT NOT NULL DEFAULT 'ASSISTIDO' CHECK (modo_envio IN ('ASSISTIDO', 'API')),
  status TEXT NOT NULL DEFAULT 'PENDENTE' CHECK (
    status IN ('PENDENTE', 'PRONTO', 'ENVIADO', 'FALHOU', 'CANCELADO', 'PAUSADO')
  ),
  agendado_para TIMESTAMPTZ NOT NULL,
  enviado_em TIMESTAMPTZ,
  tentativas SMALLINT NOT NULL DEFAULT 0,
  erro_ultimo TEXT,
  operador_nome TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_crm_prospeccao_fila_prospect_id
  ON public.crm_prospeccao_fila (prospect_id);

CREATE INDEX IF NOT EXISTS idx_crm_prospeccao_fila_status_agendado
  ON public.crm_prospeccao_fila (status, agendado_para);

CREATE INDEX IF NOT EXISTS idx_crm_prospeccao_fila_lote_envio
  ON public.crm_prospeccao_fila (lote_envio_id);

-- 3. Enable RLS & Apply Policies
ALTER TABLE public.crm_prospects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_prospeccao_fila ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'crm_prospects' AND policyname = 'crm_select_prospects'
  ) THEN
    CREATE POLICY crm_select_prospects ON public.crm_prospects
      FOR SELECT TO authenticated USING (private.can_access_crm());
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'crm_prospects' AND policyname = 'crm_insert_prospects'
  ) THEN
    CREATE POLICY crm_insert_prospects ON public.crm_prospects
      FOR INSERT TO authenticated WITH CHECK (private.can_access_crm());
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'crm_prospects' AND policyname = 'crm_update_prospects'
  ) THEN
    CREATE POLICY crm_update_prospects ON public.crm_prospects
      FOR UPDATE TO authenticated USING (private.can_access_crm()) WITH CHECK (private.can_access_crm());
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'crm_prospects' AND policyname = 'admin_delete_prospects'
  ) THEN
    CREATE POLICY admin_delete_prospects ON public.crm_prospects
      FOR DELETE TO authenticated USING (private.is_admin());
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'crm_prospeccao_fila' AND policyname = 'crm_select_prospeccao_fila'
  ) THEN
    CREATE POLICY crm_select_prospeccao_fila ON public.crm_prospeccao_fila
      FOR SELECT TO authenticated USING (private.can_access_crm());
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'crm_prospeccao_fila' AND policyname = 'crm_insert_prospeccao_fila'
  ) THEN
    CREATE POLICY crm_insert_prospeccao_fila ON public.crm_prospeccao_fila
      FOR INSERT TO authenticated WITH CHECK (private.can_access_crm());
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'crm_prospeccao_fila' AND policyname = 'crm_update_prospeccao_fila'
  ) THEN
    CREATE POLICY crm_update_prospeccao_fila ON public.crm_prospeccao_fila
      FOR UPDATE TO authenticated USING (private.can_access_crm()) WITH CHECK (private.can_access_crm());
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'crm_prospeccao_fila' AND policyname = 'admin_delete_prospeccao_fila'
  ) THEN
    CREATE POLICY admin_delete_prospeccao_fila ON public.crm_prospeccao_fila
      FOR DELETE TO authenticated USING (private.is_admin());
  END IF;
END $$;
