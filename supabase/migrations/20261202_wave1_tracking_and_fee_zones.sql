-- Wave 1: Public order tracking token/RPC + Delivery fee zones RLS policies

ALTER TABLE public.pedidos
  ADD COLUMN IF NOT EXISTS codigo_rastreio TEXT;

UPDATE public.pedidos
SET codigo_rastreio = substring(replace(gen_random_uuid()::text, '-', ''), 1, 24)
WHERE codigo_rastreio IS NULL OR btrim(codigo_rastreio) = '';

ALTER TABLE public.pedidos
  ALTER COLUMN codigo_rastreio SET DEFAULT substring(replace(gen_random_uuid()::text, '-', ''), 1, 24);

CREATE UNIQUE INDEX IF NOT EXISTS idx_pedidos_codigo_rastreio_unique
  ON public.pedidos (codigo_rastreio)
  WHERE codigo_rastreio IS NOT NULL;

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
  p_itens jsonb DEFAULT '[]'::jsonb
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
    troco_para, observacoes, origem_canal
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
    'MANUAL'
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
        updated_at = NOW()
    WHERE id = v_existing_cust_id;
  ELSE
    INSERT INTO public.clientes (nome, telefone, cep, endereco, detalhe_entrega)
    VALUES (
      left(btrim(p_cliente_nome), 100),
      left(btrim(p_cliente_telefone), 25),
      NULLIF(btrim(COALESCE(p_cliente_cep, '')), ''),
      NULLIF(left(btrim(COALESCE(p_endereco_entrega, '')), 500), ''),
      NULLIF(left(btrim(COALESCE(p_detalhe_entrega, '')), 300), '')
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

CREATE OR REPLACE FUNCTION public.get_public_order_tracking(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_token TEXT := btrim(COALESCE(p_token, ''));
  v_ord RECORD;
  v_pay_match TEXT[];
  v_pay_status TEXT := 'PENDENTE';
  v_valor_pago NUMERIC := NULL;
  v_itens JSONB := '[]'::jsonb;
BEGIN
  IF length(v_token) < 12 THEN
    RETURN NULL;
  END IF;

  SELECT
    p.id,
    p.numero_pedido,
    p.status,
    p.data_pedido,
    p.data_hora_entrega,
    p.data_hora_entrega_fim,
    p.turno_entrega,
    p.tipo_entrega,
    split_part(btrim(COALESCE(p.cliente_nome, 'Cliente')), ' ', 1) AS cliente_primeiro_nome,
    p.valor_subtotal,
    p.taxa_entrega,
    p.desconto,
    p.valor_total,
    p.forma_pagamento,
    p.instrucoes_pagamento,
    p.unidade_origem_id,
    uo.nome AS unidade_nome,
    uo.endereco AS unidade_endereco,
    uo.cidade AS unidade_cidade,
    uo.telefone_whatsapp AS unidade_telefone,
    uo.chave_pix AS unidade_chave_pix,
    ur.nome AS unidade_retirada_nome,
    ur.endereco AS unidade_retirada_endereco,
    ur.cidade AS unidade_retirada_cidade
  INTO v_ord
  FROM public.pedidos p
  LEFT JOIN public.empresas_unidades uo ON uo.id = p.unidade_origem_id
  LEFT JOIN public.empresas_unidades ur ON ur.id = p.unidade_retirada_id
  WHERE p.codigo_rastreio = v_token
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  v_pay_match := regexp_match(
    COALESCE(v_ord.instrucoes_pagamento, ''),
    '\[\[PAGTO:(PENDENTE|SINAL|PAGO)(?::(\d+(?:\.\d+)?))?\]\]'
  );
  IF v_pay_match IS NOT NULL THEN
    v_pay_status := v_pay_match[1];
    IF v_pay_match[2] IS NOT NULL THEN
      v_valor_pago := (v_pay_match[2])::numeric;
    END IF;
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'descricao', COALESCE(pr.descricao, 'Produto'),
        'quantidade', i.quantidade,
        'preco_unitario', i.preco_unitario,
        'subtotal', i.subtotal
      )
      ORDER BY pr.descricao NULLS LAST
    ),
    '[]'::jsonb
  )
  INTO v_itens
  FROM public.itens_pedido i
  LEFT JOIN public.produtos pr ON pr.id = i.produto_id
  WHERE i.pedido_id = v_ord.id;

  RETURN jsonb_build_object(
    'numero_pedido', v_ord.numero_pedido,
    'status', v_ord.status,
    'data_pedido', v_ord.data_pedido,
    'data_hora_entrega', v_ord.data_hora_entrega,
    'data_hora_entrega_fim', v_ord.data_hora_entrega_fim,
    'turno_entrega', v_ord.turno_entrega,
    'tipo_entrega', v_ord.tipo_entrega,
    'cliente_primeiro_nome', v_ord.cliente_primeiro_nome,
    'valor_subtotal', v_ord.valor_subtotal,
    'taxa_entrega', v_ord.taxa_entrega,
    'desconto', v_ord.desconto,
    'valor_total', v_ord.valor_total,
    'forma_pagamento', v_ord.forma_pagamento,
    'status_pagamento', v_pay_status,
    'valor_pago', v_valor_pago,
    'unidade_origem_id', v_ord.unidade_origem_id,
    'unidade_nome', COALESCE(v_ord.unidade_nome, 'Beju Caramelos'),
    'unidade_endereco', v_ord.unidade_endereco,
    'unidade_cidade', v_ord.unidade_cidade,
    'unidade_telefone', v_ord.unidade_telefone,
    'unidade_chave_pix', v_ord.unidade_chave_pix,
    'unidade_retirada_nome', v_ord.unidade_retirada_nome,
    'unidade_retirada_endereco', v_ord.unidade_retirada_endereco,
    'unidade_retirada_cidade', v_ord.unidade_retirada_cidade,
    'itens', v_itens
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.get_public_order_tracking(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_order_tracking(text) TO anon, authenticated;

CREATE TABLE IF NOT EXISTS public.taxas_entrega_bairros (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bairro TEXT NOT NULL,
  bairro_normalizado TEXT,
  cep_prefixo TEXT,
  unidade_atendimento_id UUID NOT NULL REFERENCES public.empresas_unidades(id) ON DELETE CASCADE,
  taxa_entrega NUMERIC(10,2) NOT NULL DEFAULT 0,
  tempo_estimado_minutos INTEGER NOT NULL DEFAULT 45,
  ativo BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.taxas_entrega_bairros ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'taxas_entrega_bairros' AND policyname = 'anon_select_active_taxas_entrega_bairros'
  ) THEN
    CREATE POLICY anon_select_active_taxas_entrega_bairros
      ON public.taxas_entrega_bairros
      FOR SELECT TO anon
      USING (ativo = true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'taxas_entrega_bairros' AND policyname = 'auth_select_taxas_entrega_bairros'
  ) THEN
    CREATE POLICY auth_select_taxas_entrega_bairros
      ON public.taxas_entrega_bairros
      FOR SELECT TO authenticated
      USING (private.is_active_operator());
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'taxas_entrega_bairros' AND policyname = 'admin_insert_taxas_entrega_bairros'
  ) THEN
    CREATE POLICY admin_insert_taxas_entrega_bairros
      ON public.taxas_entrega_bairros
      FOR INSERT TO authenticated
      WITH CHECK (private.is_admin());
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'taxas_entrega_bairros' AND policyname = 'admin_update_taxas_entrega_bairros'
  ) THEN
    CREATE POLICY admin_update_taxas_entrega_bairros
      ON public.taxas_entrega_bairros
      FOR UPDATE TO authenticated
      USING (private.is_admin())
      WITH CHECK (private.is_admin());
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'taxas_entrega_bairros' AND policyname = 'admin_delete_taxas_entrega_bairros'
  ) THEN
    CREATE POLICY admin_delete_taxas_entrega_bairros
      ON public.taxas_entrega_bairros
      FOR DELETE TO authenticated
      USING (private.is_admin());
  END IF;
END $$;
