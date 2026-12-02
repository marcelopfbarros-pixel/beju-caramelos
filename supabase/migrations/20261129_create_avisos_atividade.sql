CREATE TABLE IF NOT EXISTS public.avisos_atividade (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo text NOT NULL,
  severidade text NOT NULL DEFAULT 'INFO' CHECK (severidade IN ('ALERTA', 'DESTAQUE', 'INFO')),
  titulo text NOT NULL,
  mensagem text NOT NULL,
  ator_nome text NOT NULL DEFAULT 'Equipe',
  unidade_id uuid NULL REFERENCES public.empresas_unidades(id) ON DELETE SET NULL,
  referencia_id text NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS avisos_atividade_created_at_idx
  ON public.avisos_atividade (created_at DESC);

ALTER TABLE public.avisos_atividade ENABLE ROW LEVEL SECURITY;

CREATE POLICY "auth_select_avisos_atividade"
  ON public.avisos_atividade
  FOR SELECT
  TO authenticated
  USING (private.is_active_operator());

CREATE POLICY "auth_insert_avisos_atividade"
  ON public.avisos_atividade
  FOR INSERT
  TO authenticated
  WITH CHECK (private.is_active_operator());

CREATE POLICY "admin_delete_avisos_atividade"
  ON public.avisos_atividade
  FOR DELETE
  TO authenticated
  USING (private.is_admin());
