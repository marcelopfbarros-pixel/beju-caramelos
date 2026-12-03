-- Suporte de primeira classe a Pedidos Bonificados (Cortesias)
ALTER TABLE public.pedidos
  ADD COLUMN IF NOT EXISTS bonificado BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS bonificado_motivo TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.pedidos'::regclass
      AND conname = 'pedidos_bonificado_motivo_check'
  ) THEN
    ALTER TABLE public.pedidos
      ADD CONSTRAINT pedidos_bonificado_motivo_check
      CHECK (
        bonificado_motivo IS NULL
        OR bonificado_motivo IN (
          'INFLUENCIADOR',
          'CORTESIA_VIP',
          'DEGUSTACAO',
          'REPOSICAO_AVARIA',
          'EVENTO',
          'USO_INTERNO'
        )
      );
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_pedidos_bonificado_true
  ON public.pedidos (unidade_origem_id, data_pedido)
  WHERE bonificado = TRUE;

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
    p.bonificado,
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
    'bonificado', COALESCE(v_ord.bonificado, FALSE),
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
