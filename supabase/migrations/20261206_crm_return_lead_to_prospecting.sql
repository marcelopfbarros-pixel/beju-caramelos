-- ============================================================================
-- Return a Funil lead back to Prospecção (requires active ADMIN credentials)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.devolver_lead_para_prospeccao(
  p_lead_id uuid,
  p_admin_email text,
  p_admin_pin text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_admin_email TEXT;
  v_admin_nome TEXT;
  v_lead public.crm_leads%ROWTYPE;
  v_digits TEXT;
  v_norm_phone TEXT;
  v_prospect_id UUID;
BEGIN
  IF NOT private.can_access_crm() THEN
    RAISE EXCEPTION 'Acesso ao CRM não autorizado.';
  END IF;

  v_admin_email := lower(btrim(COALESCE(p_admin_email, '')));
  IF v_admin_email = '' OR COALESCE(btrim(p_admin_pin), '') !~ '^\d{8}$' THEN
    RAISE EXCEPTION 'Aceite de administrador inválido. Informe o e-mail e a senha de 8 dígitos.';
  END IF;

  SELECT up.nome
  INTO v_admin_nome
  FROM public.usuarios_perfis up
  JOIN private.operador_credenciais oc ON oc.usuario_id = up.id
  WHERE lower(up.email) = v_admin_email
    AND up.ativo = true
    AND up.role = 'ADMIN'
    AND oc.senha_hash = extensions.crypt(btrim(p_admin_pin), oc.senha_hash)
  LIMIT 1;

  IF v_admin_nome IS NULL THEN
    RAISE EXCEPTION 'Aceite de administrador inválido. Verifique o e-mail e a senha de 8 dígitos.';
  END IF;

  SELECT *
  INTO v_lead
  FROM public.crm_leads
  WHERE id = p_lead_id
  LIMIT 1;

  IF v_lead.id IS NULL THEN
    RAISE EXCEPTION 'Oportunidade não encontrada no Funil.';
  END IF;

  v_digits := regexp_replace(COALESCE(v_lead.cliente_telefone, ''), '\D', '', 'g');
  IF length(v_digits) IN (10, 11) THEN
    v_norm_phone := '55' || v_digits;
  ELSIF length(v_digits) > 0 THEN
    v_norm_phone := v_digits;
  ELSE
    v_norm_phone := 'lead-' || p_lead_id::text;
  END IF;

  SELECT id
  INTO v_prospect_id
  FROM public.crm_prospects
  WHERE lead_convertido_id = p_lead_id
     OR telefone_normalizado = v_norm_phone
  LIMIT 1;

  IF v_prospect_id IS NOT NULL THEN
    UPDATE public.crm_prospects
    SET status = 'NAO_CONTATADO',
        lead_convertido_id = NULL,
        updated_at = NOW()
    WHERE id = v_prospect_id;
  ELSE
    INSERT INTO public.crm_prospects (
      nome,
      telefone,
      telefone_normalizado,
      lote_origem,
      status,
      cliente_existente_id,
      observacoes,
      criado_por
    )
    VALUES (
      v_lead.cliente_nome,
      v_lead.cliente_telefone,
      v_norm_phone,
      'Devolvido do Funil',
      'NAO_CONTATADO',
      v_lead.cliente_id,
      v_lead.observacoes,
      v_admin_nome
    )
    RETURNING id INTO v_prospect_id;
  END IF;

  DELETE FROM public.crm_leads WHERE id = p_lead_id;

  RETURN v_prospect_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.devolver_lead_para_prospeccao(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.devolver_lead_para_prospeccao(uuid, text, text) TO authenticated, service_role;
