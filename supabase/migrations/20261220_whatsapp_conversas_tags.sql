ALTER TABLE public.whatsapp_conversas
  ADD COLUMN IF NOT EXISTS tags text[] NOT NULL DEFAULT '{}';

CREATE INDEX IF NOT EXISTS idx_whatsapp_conversas_tags
  ON public.whatsapp_conversas USING GIN (tags);
