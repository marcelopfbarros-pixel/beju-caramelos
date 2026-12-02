ALTER POLICY "auth_delete_pedidos"
  ON public.pedidos
  USING (
    private.is_active_operator()
    AND (
      status IN ('PENDENTE', 'CANCELADO')
      OR numero_pedido ILIKE '%MOCK%'
    )
  );
