-- ============================================================================
-- CRM Phase B: Meta WhatsApp Cloud API + Coexistence (Strictly Additive)
-- ============================================================================
-- 1. Extends public.whatsapp_conversas & public.whatsapp_mensagens
-- 2. Adds per-unit CRM RLS helper private.can_access_whatsapp_unit(uuid)
-- 3. Creates private Storage bucket 'whatsapp-midias' gated by CRM RLS
-- 4. Publishes whatsapp_conversas & whatsapp_mensagens to supabase_realtime
-- 5. Seeds non-secret default 'crm_whatsapp_config' in public.app_configuracoes
-- 6. Enables pg_cron & pg_net extensions for optional API queue scheduling
-- ============================================================================

-- 1. Extend public.whatsapp_conversas
ALTER TABLE public.whatsapp_conversas
  ADD COLUMN IF NOT EXISTS contato_nome TEXT,
  ADD COLUMN IF NOT EXISTS nao_lidas_count INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS ultima_leitura_operador_em TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS atribuido_para_email TEXT,
  ADD COLUMN IF NOT EXISTS atribuido_para_nome TEXT,
  ADD COLUMN IF NOT EXISTS atribuido_em TIMESTAMPTZ;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.whatsapp_conversas'::regclass
      AND conname = 'whatsapp_conversas_nao_lidas_count_check'
  ) THEN
    ALTER TABLE public.whatsapp_conversas
      ADD CONSTRAINT whatsapp_conversas_nao_lidas_count_check
      CHECK (nao_lidas_count >= 0);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_whatsapp_conversas_ultima_msg
  ON public.whatsapp_conversas (ultima_mensagem_em DESC);

-- 2. Extend public.whatsapp_mensagens
ALTER TABLE public.whatsapp_mensagens
  ADD COLUMN IF NOT EXISTS status_entrega TEXT,
  ADD COLUMN IF NOT EXISTS erro_detalhe TEXT,
  ADD COLUMN IF NOT EXISTS template_name TEXT,
  ADD COLUMN IF NOT EXISTS template_categoria TEXT,
  ADD COLUMN IF NOT EXISTS campanha_codigo TEXT,
  ADD COLUMN IF NOT EXISTS operador_nome TEXT,
  ADD COLUMN IF NOT EXISTS operador_email TEXT,
  ADD COLUMN IF NOT EXISTS midia_mime TEXT,
  ADD COLUMN IF NOT EXISTS midia_nome TEXT,
  ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.whatsapp_mensagens'::regclass
      AND conname = 'whatsapp_mensagens_status_entrega_check'
  ) THEN
    ALTER TABLE public.whatsapp_mensagens
      ADD CONSTRAINT whatsapp_mensagens_status_entrega_check
      CHECK (status_entrega IS NULL OR status_entrega IN ('queued', 'sent', 'delivered', 'read', 'failed'));
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.whatsapp_mensagens'::regclass
      AND conname = 'whatsapp_mensagens_template_categoria_check'
  ) THEN
    ALTER TABLE public.whatsapp_mensagens
      ADD CONSTRAINT whatsapp_mensagens_template_categoria_check
      CHECK (template_categoria IS NULL OR template_categoria IN ('UTILITY', 'MARKETING', 'AUTHENTICATION'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_whatsapp_mensagens_marketing_monthly
  ON public.whatsapp_mensagens (created_at)
  WHERE direcao = 'OUTBOUND' AND template_categoria = 'MARKETING';

-- 3. Per-Unit CRM RLS Helper & Policies
CREATE OR REPLACE FUNCTION private.can_access_whatsapp_unit(p_unidade_id uuid)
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
      AND (
        up.role = 'ADMIN'
        OR p_unidade_id IS NULL
        OR (
          jsonb_typeof(up.unidades_permitidas) = 'array'
          AND up.unidades_permitidas ? p_unidade_id::text
        )
      )
  );
$function$;

REVOKE ALL ON FUNCTION private.can_access_whatsapp_unit(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.can_access_whatsapp_unit(uuid) TO authenticated, service_role;

GRANT SELECT, UPDATE ON TABLE public.whatsapp_conversas TO authenticated;
GRANT SELECT ON TABLE public.whatsapp_mensagens TO authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'whatsapp_conversas' AND policyname = 'crm_select_whatsapp_conversas'
  ) THEN
    CREATE POLICY crm_select_whatsapp_conversas
      ON public.whatsapp_conversas
      FOR SELECT TO authenticated
      USING ((SELECT private.can_access_whatsapp_unit(unidade_id)));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'whatsapp_conversas' AND policyname = 'crm_update_whatsapp_conversas'
  ) THEN
    CREATE POLICY crm_update_whatsapp_conversas
      ON public.whatsapp_conversas
      FOR UPDATE TO authenticated
      USING ((SELECT private.can_access_whatsapp_unit(unidade_id)))
      WITH CHECK ((SELECT private.can_access_whatsapp_unit(unidade_id)));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'whatsapp_mensagens' AND policyname = 'crm_select_whatsapp_mensagens'
  ) THEN
    CREATE POLICY crm_select_whatsapp_mensagens
      ON public.whatsapp_mensagens
      FOR SELECT TO authenticated
      USING (
        EXISTS (
          SELECT 1
          FROM public.whatsapp_conversas c
          WHERE c.id = conversa_id
            AND (SELECT private.can_access_whatsapp_unit(c.unidade_id))
        )
      );
  END IF;
END $$;

-- 4. Private Storage Bucket 'whatsapp-midias'
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'whatsapp-midias',
  'whatsapp-midias',
  false,
  16777216,
  ARRAY[
    'audio/ogg',
    'audio/mpeg',
    'audio/mp4',
    'audio/aac',
    'audio/webm',
    'image/jpeg',
    'image/png',
    'image/webp',
    'application/pdf'
  ]
)
ON CONFLICT (id) DO UPDATE
  SET public = EXCLUDED.public,
      file_size_limit = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'crm_whatsapp_midias_select'
  ) THEN
    CREATE POLICY crm_whatsapp_midias_select
      ON storage.objects
      FOR SELECT TO authenticated
      USING (bucket_id = 'whatsapp-midias' AND (SELECT private.can_access_crm()));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'crm_whatsapp_midias_insert'
  ) THEN
    CREATE POLICY crm_whatsapp_midias_insert
      ON storage.objects
      FOR INSERT TO authenticated
      WITH CHECK (bucket_id = 'whatsapp-midias' AND (SELECT private.can_access_crm()));
  END IF;
END $$;

-- 5. Enable Supabase Realtime on whatsapp_conversas & whatsapp_mensagens
ALTER TABLE public.whatsapp_conversas REPLICA IDENTITY FULL;
ALTER TABLE public.whatsapp_mensagens REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'whatsapp_conversas'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.whatsapp_conversas;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'whatsapp_mensagens'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.whatsapp_mensagens;
  END IF;
END $$;

-- 6. Non-Secret Default Config in public.app_configuracoes
INSERT INTO public.app_configuracoes (chave, valor)
VALUES (
  'crm_whatsapp_config',
  '{
    "transportMode": "MANUAL_WA_ME",
    "coexistenceEnabled": true,
    "autoCreateLeadOnInbound": false,
    "defaultUnitId": null,
    "defaultPhoneNumberId": null,
    "unitPhoneNumberIds": {},
    "enableApiProspectingQueue": false,
    "monthlyMarketingLimit": 200,
    "metaTemplates": {
      "pre_entrega": {
        "name": "juju_pre_entrega_v1",
        "language": "pt_BR",
        "category": "UTILITY",
        "params": ["primeiro_nome", "data_entrega", "unidade"]
      },
      "pos_entrega": {
        "name": "juju_pos_entrega_v1",
        "language": "pt_BR",
        "category": "UTILITY",
        "params": ["primeiro_nome", "ultimo_produto"]
      },
      "aniversario": {
        "name": "juju_aniversario_v1",
        "language": "pt_BR",
        "category": "MARKETING",
        "params": ["primeiro_nome", "link_cardapio"]
      },
      "reativacao": {
        "name": "juju_reativacao_v1",
        "language": "pt_BR",
        "category": "MARKETING",
        "params": ["primeiro_nome", "ultimo_produto", "link_cardapio"]
      },
      "prospeccao_inicial": {
        "name": "juju_prospeccao_v1",
        "language": "pt_BR",
        "category": "MARKETING",
        "params": ["primeiro_nome", "link_cardapio"]
      }
    }
  }'::jsonb
)
ON CONFLICT (chave) DO NOTHING;

-- 7. Enable pg_cron & pg_net for optional automated API prospecting worker
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;
