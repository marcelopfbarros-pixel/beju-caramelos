-- ============================================================================
-- Allow any CRM-authorized operator to delete items from crm_prospeccao_fila
-- (used by "Retirar da fila agendada" instead of marking CANCELADO)
-- ============================================================================

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'crm_prospeccao_fila'
      AND policyname = 'crm_delete_prospeccao_fila'
  ) THEN
    CREATE POLICY crm_delete_prospeccao_fila ON public.crm_prospeccao_fila
      FOR DELETE TO authenticated USING (private.can_access_crm());
  END IF;
END $$;
