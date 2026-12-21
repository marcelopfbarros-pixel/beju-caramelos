-- ============================================================================
-- WhatsApp Queue Worker Cron Verifier (Vault-backed secret)
-- ============================================================================

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM vault.secrets
    WHERE name = 'whatsapp_queue_cron_secret'
  ) THEN
    PERFORM vault.create_secret(
      encode(extensions.gen_random_bytes(32), 'hex'),
      'whatsapp_queue_cron_secret',
      'Shared secret used by pg_cron to authenticate whatsapp-queue-worker calls'
    );
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.verify_whatsapp_queue_cron_secret(p_secret text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_expected text;
BEGIN
  IF p_secret IS NULL OR length(trim(p_secret)) = 0 THEN
    RETURN false;
  END IF;

  SELECT decrypted_secret
  INTO v_expected
  FROM vault.decrypted_secrets
  WHERE name = 'whatsapp_queue_cron_secret'
  LIMIT 1;

  IF v_expected IS NULL OR length(v_expected) = 0 THEN
    RETURN false;
  END IF;

  RETURN extensions.digest(p_secret, 'sha256') = extensions.digest(v_expected, 'sha256');
END;
$$;

REVOKE ALL ON FUNCTION public.verify_whatsapp_queue_cron_secret(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_whatsapp_queue_cron_secret(text) TO service_role;
