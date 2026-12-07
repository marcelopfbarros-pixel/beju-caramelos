CREATE INDEX IF NOT EXISTS idx_crm_prospects_cliente_existente_id
  ON public.crm_prospects (cliente_existente_id);

CREATE INDEX IF NOT EXISTS idx_crm_prospects_lead_convertido_id
  ON public.crm_prospects (lead_convertido_id);
