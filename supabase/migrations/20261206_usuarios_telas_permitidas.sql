-- Add explicit per-user Sidebar screen permissions (NULL = inherit role defaults)
ALTER TABLE public.usuarios_perfis
ADD COLUMN IF NOT EXISTS telas_permitidas JSONB;

COMMENT ON COLUMN public.usuarios_perfis.telas_permitidas IS
  'Lista explícita de ScreenIds permitidos no menu lateral para o usuário. NULL indica uso do padrão do cargo (role).';
