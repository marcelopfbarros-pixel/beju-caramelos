export interface RetroactiveDateState {
  isOrderDateRetroactive: boolean;
  isDeliveryDateRetroactive: boolean;
  hasRetroactiveDate: boolean;
}

/**
 * Evaluates whether an order's dates should trigger retroactive date warnings
 * and business-rule overrides (`skipStockMovement` / `skipWhatsAppNotification`).
 *
 * - On new orders (`isNewOrder = true`): triggers whenever either date key is `< todayDateKey`.
 * - On existing orders (`isNewOrder = false`): triggers only when the user actually changed
 *   the date field to a `< todayDateKey` date different from the saved order's original date.
 *   Reopening historical orders without altering their dates keeps retroactive mode inactive.
 */
export function evaluateRetroactiveOrderDates(params: {
  isNewOrder: boolean;
  todayDateKey: string;
  orderDateKey: string;
  deliveryDateKey: string;
  savedOrderDateKey?: string | null;
  savedDeliveryDateKey?: string | null;
}): RetroactiveDateState {
  const {
    isNewOrder,
    todayDateKey,
    orderDateKey,
    deliveryDateKey,
    savedOrderDateKey,
    savedDeliveryDateKey,
  } = params;

  const isOrderDatePast = Boolean(orderDateKey && orderDateKey < todayDateKey);
  const isDeliveryDatePast = Boolean(deliveryDateKey && deliveryDateKey < todayDateKey);

  const isOrderDateRetroactive =
    isOrderDatePast && (isNewOrder || orderDateKey !== (savedOrderDateKey ?? null));
  const isDeliveryDateRetroactive =
    isDeliveryDatePast && (isNewOrder || deliveryDateKey !== (savedDeliveryDateKey ?? null));

  return {
    isOrderDateRetroactive,
    isDeliveryDateRetroactive,
    hasRetroactiveDate: isOrderDateRetroactive || isDeliveryDateRetroactive,
  };
}
