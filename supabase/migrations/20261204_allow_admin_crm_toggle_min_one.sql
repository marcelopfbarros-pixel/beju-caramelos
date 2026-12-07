-- ============================================================================
-- Allow disabling CRM for individual ADMIN users while enforcing that at least
-- one active ADMIN keeps crm_habilitado = true.
-- ============================================================================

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
      AND up.crm_habilitado = true
  );
$function$;

CREATE OR REPLACE FUNCTION private.enforce_min_one_admin_crm()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  IF OLD.role = 'ADMIN'
     AND OLD.ativo = true
     AND OLD.crm_habilitado = true
     AND (NEW.role <> 'ADMIN' OR NEW.ativo = false OR NEW.crm_habilitado = false) THEN
    IF NOT EXISTS (
      SELECT 1
      FROM public.usuarios_perfis up
      WHERE up.id <> OLD.id
        AND up.role = 'ADMIN'
        AND up.ativo = true
        AND up.crm_habilitado = true
    ) THEN
      RAISE EXCEPTION 'Pelo menos um administrador ativo deve manter acesso ao CRM.';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_trigger
    WHERE tgname = 'trg_enforce_min_one_admin_crm'
      AND tgrelid = 'public.usuarios_perfis'::regclass
  ) THEN
    CREATE TRIGGER trg_enforce_min_one_admin_crm
      BEFORE UPDATE ON public.usuarios_perfis
      FOR EACH ROW
      EXECUTE FUNCTION private.enforce_min_one_admin_crm();
  END IF;
END $$;
