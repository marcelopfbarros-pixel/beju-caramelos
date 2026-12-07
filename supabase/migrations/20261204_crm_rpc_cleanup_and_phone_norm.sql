-- ============================================================================
-- CRM Phase A Cleanup:
-- 1. Drop legacy 16-arg criar_pedido_cardapio overload (prevents PGRST203)
-- 2. Update 19-arg criar_pedido_cardapio to use normalizar_telefone_br()
--    and preserve full birthdays when incoming date uses 1904-MM-DD sentinel
-- ============================================================================

DROP FUNCTION IF EXISTS public.criar_pedido_cardapio(
  uuid, text, timestamptz, timestamptz, text, text, text, text, text, text, uuid, numeric, text, numeric, text, jsonb
);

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

  v_norm_phone := public.normalizar_telefone_br(p_cliente_telefone);
  SELECT id INTO v_existing_cust_id
  FROM public.clientes
  WHERE public.normalizar_telefone_br(telefone) = v_norm_phone
  LIMIT 1;

  IF v_existing_cust_id IS NOT NULL THEN
    UPDATE public.clientes
    SET nome = left(btrim(p_cliente_nome), 100),
        cep = COALESCE(NULLIF(btrim(COALESCE(p_cliente_cep, '')), ''), cep),
        endereco = COALESCE(NULLIF(left(btrim(COALESCE(p_endereco_entrega, '')), 500), ''), endereco),
        detalhe_entrega = COALESCE(NULLIF(left(btrim(COALESCE(p_detalhe_entrega, '')), 300), ''), detalhe_entrega),
        data_nascimento = CASE
          WHEN p_data_nascimento IS NULL THEN clientes.data_nascimento
          WHEN clientes.data_nascimento IS NOT NULL
               AND EXTRACT(YEAR FROM clientes.data_nascimento) <> 1904
               AND EXTRACT(YEAR FROM p_data_nascimento) = 1904
            THEN clientes.data_nascimento
          ELSE p_data_nascimento
        END,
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
