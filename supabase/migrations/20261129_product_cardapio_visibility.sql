-- Per-menu product visibility: custom thematic menus (`public.cardapios`)
-- plus opt-in visibility arrays (`cardapio_unidades`, `cardapio_ids`) on `public.produtos`.

CREATE TABLE IF NOT EXISTS public.cardapios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  nome text NOT NULL,
  descricao text,
  ativo boolean NOT NULL DEFAULT true,
  ordem integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cardapios_ordem_nome
  ON public.cardapios (ordem, nome);

ALTER TABLE public.cardapios ENABLE ROW LEVEL SECURITY;

CREATE POLICY anon_select_active_cardapios
  ON public.cardapios
  FOR SELECT
  TO anon
  USING (ativo = true);

CREATE POLICY auth_select_cardapios
  ON public.cardapios
  FOR SELECT
  TO authenticated
  USING (private.is_active_operator());

CREATE POLICY admin_insert_cardapios
  ON public.cardapios
  FOR INSERT
  TO authenticated
  WITH CHECK (private.is_admin());

CREATE POLICY admin_update_cardapios
  ON public.cardapios
  FOR UPDATE
  TO authenticated
  USING (private.is_admin())
  WITH CHECK (private.is_admin());

CREATE POLICY admin_delete_cardapios
  ON public.cardapios
  FOR DELETE
  TO authenticated
  USING (private.is_admin());

ALTER TABLE public.produtos
  ADD COLUMN IF NOT EXISTS cardapio_unidades text[] NOT NULL DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS cardapio_ids text[] NOT NULL DEFAULT '{}'::text[];

CREATE INDEX IF NOT EXISTS idx_produtos_cardapio_unidades
  ON public.produtos USING gin (cardapio_unidades);

CREATE INDEX IF NOT EXISTS idx_produtos_cardapio_ids
  ON public.produtos USING gin (cardapio_ids);

CREATE OR REPLACE FUNCTION public.cleanup_deleted_cardapio_from_produtos()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  UPDATE public.produtos
  SET cardapio_ids = array_remove(cardapio_ids, OLD.id::text)
  WHERE OLD.id::text = ANY(cardapio_ids);
  RETURN OLD;
END;
$$;

REVOKE ALL ON FUNCTION public.cleanup_deleted_cardapio_from_produtos() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_cleanup_deleted_cardapio_from_produtos
  AFTER DELETE ON public.cardapios
  FOR EACH ROW
  EXECUTE FUNCTION public.cleanup_deleted_cardapio_from_produtos();
