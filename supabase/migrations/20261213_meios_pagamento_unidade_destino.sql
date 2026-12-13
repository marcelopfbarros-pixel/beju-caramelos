-- Associar Meios de Pagamento (Financeiro) a uma Unidade de Destino específica
ALTER TABLE public.meios_pagamento_financeiro
  ADD COLUMN IF NOT EXISTS unidade_destino_id UUID
  REFERENCES public.empresas_unidades(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_meios_pagamento_financeiro_unidade_destino_id
  ON public.meios_pagamento_financeiro (unidade_destino_id);
