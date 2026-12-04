-- ============================================================================
-- CRM Phase A (Option 2: wa.me + UTM + Manual Log)
-- Additive migration: columns on usuarios_perfis/clientes/pedidos, crm_leads,
-- crm_interacoes, private.can_access_crm(), RLS policies & criar_pedido_cardapio
-- ============================================================================

-- 1. Operator per-user CRM visibility flag
ALTER TABLE public.usuarios_perfis
  ADD COLUMN IF NOT EXISTS crm_habilitado BOOLEAN NOT NULL DEFAULT true;

-- 2. Relationship & LGPD consent columns on public.clientes
ALTER TABLE public.clientes
  ADD COLUMN IF NOT EXISTS data_nascimento DATE,
  ADD COLUMN IF NOT EXISTS datas_especiais JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS tags TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS preferencias TEXT,
  ADD COLUMN IF NOT EXISTS aceita_campanhas_whatsapp BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS optin_marketing_em TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS optin_marketing_origem TEXT,
  ADD COLUMN IF NOT EXISTS optout_marketing_em TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS ultimo_contato_crm_em TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_clientes_data_nascimento
  ON public.clientes (data_nascimento)
  WHERE data_nascimento IS NOT NULL;

-- 3. Campaign attribution code on public.pedidos
ALTER TABLE public.pedidos
  ADD COLUMN IF NOT EXISTS campanha_codigo TEXT;

CREATE INDEX IF NOT EXISTS idx_pedidos_campanha_codigo
  ON public.pedidos (campanha_codigo)
  WHERE campanha_codigo IS NOT NULL;

-- 4. CRM Opportunities (Funil de Vendas)
CREATE TABLE IF NOT EXISTS public.crm_leads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cliente_id UUID REFERENCES public.clientes(id) ON DELETE SET NULL,
  unidade_id UUID NOT NULL REFERENCES public.empresas_unidades(id) ON DELETE RESTRICT,
  titulo TEXT NOT NULL,
  cliente_nome TEXT NOT NULL,
  cliente_telefone TEXT NOT NULL,
  origem TEXT NOT NULL DEFAULT 'WHATSAPP',
  etapa TEXT NOT NULL DEFAULT 'NOVO_CONTATO',
  valor_estimado NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (valor_estimado >= 0),
  data_evento DATE,
  temperatura TEXT NOT NULL DEFAULT 'MORNO' CHECK (temperatura IN ('QUENTE', 'MORNO', 'FRIO')),
  motivo_perda TEXT,
  pedido_convertido_id UUID REFERENCES public.pedidos(id) ON DELETE SET NULL,
  ultimo_contato_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  responsavel_nome TEXT,
  observacoes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_crm_leads_cliente_id ON public.crm_leads (cliente_id);
CREATE INDEX IF NOT EXISTS idx_crm_leads_unidade_id ON public.crm_leads (unidade_id);
CREATE INDEX IF NOT EXISTS idx_crm_leads_pedido_id ON public.crm_leads (pedido_convertido_id);

-- 5. CRM Interactions Log (Réguas, Follow-ups, Avaliação CSAT)
CREATE TABLE IF NOT EXISTS public.crm_interacoes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cliente_id UUID NOT NULL REFERENCES public.clientes(id) ON DELETE CASCADE,
  lead_id UUID REFERENCES public.crm_leads(id) ON DELETE SET NULL,
  tipo TEXT NOT NULL,
  canal TEXT NOT NULL DEFAULT 'WHATSAPP',
  campanha_codigo TEXT,
  mensagem_resumo TEXT,
  csat_nota SMALLINT CHECK (csat_nota IS NULL OR (csat_nota >= 1 AND csat_nota <= 5)),
  operador_nome TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_crm_interacoes_cliente_id ON public.crm_interacoes (cliente_id);
CREATE INDEX IF NOT EXISTS idx_crm_interacoes_lead_id ON public.crm_interacoes (lead_id);

-- 6. Real DB-level CRM access helper & RLS policies
ALTER TABLE public.crm_leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_interacoes ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION private.can_access_crm()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.usuarios_perfis up
    WHERE lower(up.email) = lower(COALESCE((SELECT auth.jwt() ->> 'email'), ''))
      AND up.ativo = true
      AND up.role <> 'CONFEITEIRO'
      AND (up.role = 'ADMIN' OR up.crm_habilitado = true)
  );
$function$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'crm_leads' AND policyname = 'crm_select_leads'
  ) THEN
    CREATE POLICY crm_select_leads ON public.crm_leads
      FOR SELECT TO authenticated USING (private.can_access_crm());
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'crm_leads' AND policyname = 'crm_insert_leads'
  ) THEN
    CREATE POLICY crm_insert_leads ON public.crm_leads
      FOR INSERT TO authenticated WITH CHECK (private.can_access_crm());
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'crm_leads' AND policyname = 'crm_update_leads'
  ) THEN
    CREATE POLICY crm_update_leads ON public.crm_leads
      FOR UPDATE TO authenticated USING (private.can_access_crm()) WITH CHECK (private.can_access_crm());
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'crm_leads' AND policyname = 'admin_delete_leads'
  ) THEN
    CREATE POLICY admin_delete_leads ON public.crm_leads
      FOR DELETE TO authenticated USING (private.is_admin());
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'crm_interacoes' AND policyname = 'crm_select_interacoes'
  ) THEN
    CREATE POLICY crm_select_interacoes ON public.crm_interacoes
      FOR SELECT TO authenticated USING (private.can_access_crm());
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'crm_interacoes' AND policyname = 'crm_insert_interacoes'
  ) THEN
    CREATE POLICY crm_insert_interacoes ON public.crm_interacoes
      FOR INSERT TO authenticated WITH CHECK (private.can_access_crm());
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'crm_interacoes' AND policyname = 'crm_update_interacoes'
  ) THEN
    CREATE POLICY crm_update_interacoes ON public.crm_interacoes
      FOR UPDATE TO authenticated USING (private.can_access_crm()) WITH CHECK (private.can_access_crm());
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'crm_interacoes' AND policyname = 'admin_delete_interacoes'
  ) THEN
    CREATE POLICY admin_delete_interacoes ON public.crm_interacoes
      FOR DELETE TO authenticated USING (private.is_admin());
  END IF;
END $$;

-- 7. Extend public.criar_pedido_cardapio with optional CRM campaign, birthday & LGPD opt-in
CREATE OR REPLACE FUNCTION public.criar_pedido_cardapio(
  p_unidade_origem_id uuid,
  p_tipo_entrega text,
  p_data_hora_entrega timestamp with time zone,
  p_data_hora_entrega_fim timestamp with time zone,
  p_turno_entrega text,
  p_cliente_nome text,
  p_cliente_telefone text,
  p_cliente_cep text DEFAULT NULL::text,
  p_endereco_entrega text DEFAULT NULL::text,
  p_detalhe_entrega text DEFAULT NULL::text,
  p_unidade_retirada_id uuid DEFAULT NULL::uuid,
  p_taxa_entrega numeric DEFAULT 0,
  p_forma_pagamento text DEFAULT 'pix'::text,
  p_troco_para numeric DEFAULT NULL::numeric,
  p_observacoes text DEFAULT NULL::text,
  p_itens jsonb DEFAULT '[]'::jsonb,
  p_campanha_codigo text DEFAULT NULL::text,
  p_data_nascimento date DEFAULT NULL::date,
  p_aceita_campanhas boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_pedido_id UUID;
  v_numero_pedido TEXT;
  v_codigo_rastreio TEXT;
  v_subtotal NUMERIC(10,2) := 0;
  v_taxa NUMERIC(10,2) := GREATEST(0, COALESCE(p_taxa_entrega, 0));
  v_total NUMERIC(10,2) := 0;
  v_item JSONB;
  v_prod RECORD;
  v_qty NUMERIC(10,3);
  v_norm_phone TEXT;
  v_existing_cust_id UUID;
  v_clean_campanha TEXT := NULLIF(left(btrim(COALESCE(p_campanha_codigo, '')), 60), '');
BEGIN
  IF p_unidade_origem_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.empresas_unidades WHERE id = p_unidade_origem_id AND ativo = true
  ) THEN
    RAISE EXCEPTION 'Unidade inválida ou inativa.';
  END IF;

  IF p_tipo_entrega NOT IN ('DELIVERY', 'RETIRADA') THEN
    RAISE EXCEPTION 'Tipo de entrega inválido.';
  END IF;

  IF p_forma_pagamento NOT IN ('pix', 'debito', 'credito', 'dinheiro') THEN
    RAISE EXCEPTION 'Forma de pagamento inválida.';
  END IF;

  IF p_turno_entrega IS NOT NULL AND p_turno_entrega NOT IN ('MANHA', 'TARDE', 'NOITE') THEN
    RAISE EXCEPTION 'Turno inválido.';
  END IF;

  IF btrim(COALESCE(p_cliente_nome, '')) = '' OR btrim(COALESCE(p_cliente_telefone, '')) = '' THEN
    RAISE EXCEPTION 'Nome e telefone do cliente são obrigatórios.';
  END IF;

  IF jsonb_typeof(p_itens) <> 'array' OR jsonb_array_length(p_itens) = 0 OR jsonb_array_length(p_itens) > 100 THEN
    RAISE EXCEPTION 'Lista de itens inválida.';
  END IF;

  IF p_tipo_entrega = 'RETIRADA' THEN
    v_taxa := 0;
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_itens)
  LOOP
    v_qty := COALESCE((v_item ->> 'quantidade')::numeric, 0);
    IF v_qty <= 0 OR v_qty > 1000 THEN
      RAISE EXCEPTION 'Quantidade inválida para item do pedido.';
    END IF;
    SELECT id, preco_unitario INTO v_prod
    FROM public.produtos
    WHERE id = (v_item ->> 'produtoId')::uuid AND ativo = true;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Produto inválido ou inativo.';
    END IF;
    v_subtotal := v_subtotal + round((v_prod.preco_unitario * v_qty)::numeric, 2);
  END LOOP;

  v_total := GREATEST(0, round((v_subtotal + v_taxa)::numeric, 2));

  INSERT INTO public.pedidos (
    numero_pedido, status, data_pedido, data_hora_entrega, data_hora_entrega_fim,
    turno_entrega, tipo_entrega, unidade_origem_id, unidade_retirada_id,
    cliente_nome, cliente_telefone, cliente_endereco, endereco_entrega, detalhe_entrega,
    valor_subtotal, taxa_entrega, desconto, valor_total, forma_pagamento,
    troco_para, observacoes, origem_canal, campanha_codigo
  ) VALUES (
    '', 'PENDENTE', NOW(),
    COALESCE(p_data_hora_entrega, NOW() + INTERVAL '3 hours'),
    COALESCE(p_data_hora_entrega_fim, COALESCE(p_data_hora_entrega, NOW() + INTERVAL '3 hours') + INTERVAL '1 hour'),
    CASE WHEN p_tipo_entrega = 'DELIVERY' THEN p_turno_entrega ELSE NULL END,
    p_tipo_entrega,
    p_unidade_origem_id,
    CASE WHEN p_tipo_entrega = 'RETIRADA' THEN COALESCE(p_unidade_retirada_id, p_unidade_origem_id) ELSE NULL END,
    left(btrim(p_cliente_nome), 100),
    left(btrim(p_cliente_telefone), 25),
    NULLIF(left(btrim(COALESCE(p_endereco_entrega, '')), 500), ''),
    CASE WHEN p_tipo_entrega = 'DELIVERY' THEN NULLIF(left(btrim(COALESCE(p_endereco_entrega, '')), 500), '') ELSE NULL END,
    NULLIF(left(btrim(COALESCE(p_detalhe_entrega, '')), 300), ''),
    v_subtotal, v_taxa, 0, v_total, p_forma_pagamento,
    CASE WHEN p_forma_pagamento = 'dinheiro' AND p_troco_para IS NOT NULL AND p_troco_para > 0 THEN p_troco_para ELSE NULL END,
    NULLIF(left(btrim(COALESCE(p_observacoes, 'Pedido realizado pelo Cardápio Digital')), 1000), ''),
    'MANUAL',
    v_clean_campanha
  )
  RETURNING id, numero_pedido, codigo_rastreio INTO v_pedido_id, v_numero_pedido, v_codigo_rastreio;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_itens)
  LOOP
    v_qty := (v_item ->> 'quantidade')::numeric;
    SELECT id, preco_unitario INTO v_prod
    FROM public.produtos
    WHERE id = (v_item ->> 'produtoId')::uuid AND ativo = true;
    INSERT INTO public.itens_pedido (
      pedido_id, produto_id, quantidade, preco_unitario, subtotal, observacoes_item
    ) VALUES (
      v_pedido_id, v_prod.id, v_qty, v_prod.preco_unitario,
      round((v_prod.preco_unitario * v_qty)::numeric, 2),
      NULLIF(left(btrim(COALESCE(v_item ->> 'observacoes', '')), 300), '')
    );
  END LOOP;

  v_norm_phone := regexp_replace(p_cliente_telefone, '\D', '', 'g');
  SELECT id INTO v_existing_cust_id
  FROM public.clientes
  WHERE regexp_replace(telefone, '\D', '', 'g') = v_norm_phone
  LIMIT 1;

  IF v_existing_cust_id IS NOT NULL THEN
    UPDATE public.clientes
    SET nome = left(btrim(p_cliente_nome), 100),
        cep = COALESCE(NULLIF(btrim(COALESCE(p_cliente_cep, '')), ''), cep),
        endereco = COALESCE(NULLIF(left(btrim(COALESCE(p_endereco_entrega, '')), 500), ''), endereco),
        detalhe_entrega = COALESCE(NULLIF(left(btrim(COALESCE(p_detalhe_entrega, '')), 300), ''), detalhe_entrega),
        data_nascimento = COALESCE(p_data_nascimento, data_nascimento),
        aceita_campanhas_whatsapp = clientes.aceita_campanhas_whatsapp OR COALESCE(p_aceita_campanhas, false),
        optin_marketing_em = CASE
          WHEN COALESCE(p_aceita_campanhas, false) AND NOT clientes.aceita_campanhas_whatsapp THEN NOW()
          ELSE optin_marketing_em
        END,
        optin_marketing_origem = CASE
          WHEN COALESCE(p_aceita_campanhas, false) AND NOT clientes.aceita_campanhas_whatsapp THEN 'CARDAPIO_DIGITAL'
          ELSE optin_marketing_origem
        END,
        optout_marketing_em = CASE
          WHEN COALESCE(p_aceita_campanhas, false) THEN NULL
          ELSE optout_marketing_em
        END,
        updated_at = NOW()
    WHERE id = v_existing_cust_id;
  ELSE
    INSERT INTO public.clientes (
      nome, telefone, cep, endereco, detalhe_entrega,
      data_nascimento, aceita_campanhas_whatsapp, optin_marketing_em, optin_marketing_origem
    )
    VALUES (
      left(btrim(p_cliente_nome), 100),
      left(btrim(p_cliente_telefone), 25),
      NULLIF(btrim(COALESCE(p_cliente_cep, '')), ''),
      NULLIF(left(btrim(COALESCE(p_endereco_entrega, '')), 500), ''),
      NULLIF(left(btrim(COALESCE(p_detalhe_entrega, '')), 300), ''),
      p_data_nascimento,
      COALESCE(p_aceita_campanhas, false),
      CASE WHEN COALESCE(p_aceita_campanhas, false) THEN NOW() ELSE NULL END,
      CASE WHEN COALESCE(p_aceita_campanhas, false) THEN 'CARDAPIO_DIGITAL' ELSE NULL END
    );
  END IF;

  RETURN jsonb_build_object(
    'id', v_pedido_id,
    'numero_pedido', v_numero_pedido,
    'codigo_rastreio', v_codigo_rastreio,
    'status', 'PENDENTE',
    'valor_subtotal', v_subtotal,
    'taxa_entrega', v_taxa,
    'valor_total', v_total
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.criar_pedido_cardapio(
  uuid, text, timestamptz, timestamptz, text, text, text, text, text, text, uuid, numeric, text, numeric, text, jsonb, text, date, boolean
) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.criar_pedido_cardapio(
  uuid, text, timestamptz, timestamptz, text, text, text, text, text, text, uuid, numeric, text, numeric, text, jsonb, text, date, boolean
) TO anon, authenticated;
