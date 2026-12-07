-- ============================================================================
-- CRM Prospecting File Attachments (Storage Bucket + Queue Columns)
-- Strictly additive migration: public bucket crm-prospeccao-anexos (15 MB),
-- storage.objects policies, and nullable anexo_* columns on crm_prospeccao_fila
-- ============================================================================

-- 1. Public bucket for prospecting attachments (PDF, PNG/JPG/WebP, MP4 up to 15 MB)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'crm-prospeccao-anexos',
  'crm-prospeccao-anexos',
  true,
  15728640,
  ARRAY['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'video/mp4']
)
ON CONFLICT (id) DO NOTHING;

-- 2. Storage RLS policies on storage.objects for crm-prospeccao-anexos
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'crm_prosp_anexos_public_read'
  ) THEN
    CREATE POLICY crm_prosp_anexos_public_read ON storage.objects
      FOR SELECT TO public
      USING (bucket_id = 'crm-prospeccao-anexos');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'crm_prosp_anexos_auth_insert'
  ) THEN
    CREATE POLICY crm_prosp_anexos_auth_insert ON storage.objects
      FOR INSERT TO authenticated
      WITH CHECK (bucket_id = 'crm-prospeccao-anexos' AND private.can_access_crm());
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'crm_prosp_anexos_auth_update'
  ) THEN
    CREATE POLICY crm_prosp_anexos_auth_update ON storage.objects
      FOR UPDATE TO authenticated
      USING (bucket_id = 'crm-prospeccao-anexos' AND private.can_access_crm())
      WITH CHECK (bucket_id = 'crm-prospeccao-anexos' AND private.can_access_crm());
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'crm_prosp_anexos_auth_delete'
  ) THEN
    CREATE POLICY crm_prosp_anexos_auth_delete ON storage.objects
      FOR DELETE TO authenticated
      USING (bucket_id = 'crm-prospeccao-anexos' AND private.can_access_crm());
  END IF;
END $$;

-- 3. Nullable attachment metadata columns on public.crm_prospeccao_fila
ALTER TABLE public.crm_prospeccao_fila
  ADD COLUMN IF NOT EXISTS anexo_url TEXT,
  ADD COLUMN IF NOT EXISTS anexo_nome TEXT,
  ADD COLUMN IF NOT EXISTS anexo_mime TEXT;
