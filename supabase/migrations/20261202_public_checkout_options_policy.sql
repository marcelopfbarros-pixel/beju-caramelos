DROP POLICY IF EXISTS anon_select_public_app_config ON public.app_configuracoes;

CREATE POLICY anon_select_public_app_config
  ON public.app_configuracoes
  FOR SELECT
  TO anon
  USING (
    chave = ANY (
      ARRAY[
        'cardapio_intro_config'::text,
        'cardapio_thankyou_config'::text,
        'public_checkout_options'::text
      ]
    )
  );
