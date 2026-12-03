import {
  BonificadoMotivo,
  FinancialPaymentChannel,
  Order,
  OrderFinancialPaymentEntry,
  OrderFinancialRecord,
  UserProfile,
} from '../types';
import {
  DEFAULT_FINANCIAL_PAYMENT_CHANNELS,
  isEntryBonificado,
} from './financialReconciliation';

export const BONIFICADO_MOTIVO_LABELS: Record<BonificadoMotivo, string> = {
  INFLUENCIADOR: 'Influenciador / Parceria',
  CORTESIA_VIP: 'Cortesia VIP',
  DEGUSTACAO: 'Degustação / Amostra',
  REPOSICAO_AVARIA: 'Reposição / Avaria',
  EVENTO: 'Evento / Ação',
  USO_INTERNO: 'Uso Interno / Equipe',
};

export const BONIFICADO_MOTIVO_OPTIONS: Array<{
  value: BonificadoMotivo;
  label: string;
}> = [
  { value: 'INFLUENCIADOR', label: BONIFICADO_MOTIVO_LABELS.INFLUENCIADOR },
  { value: 'CORTESIA_VIP', label: BONIFICADO_MOTIVO_LABELS.CORTESIA_VIP },
  { value: 'DEGUSTACAO', label: BONIFICADO_MOTIVO_LABELS.DEGUSTACAO },
  { value: 'REPOSICAO_AVARIA', label: BONIFICADO_MOTIVO_LABELS.REPOSICAO_AVARIA },
  { value: 'EVENTO', label: BONIFICADO_MOTIVO_LABELS.EVENTO },
  { value: 'USO_INTERNO', label: BONIFICADO_MOTIVO_LABELS.USO_INTERNO },
];

export function getBonificadoMotivoLabel(
  motivo?: BonificadoMotivo | string | null,
  fallback = 'Cortesia / Bonificação'
): string {
  if (!motivo) return fallback;
  return BONIFICADO_MOTIVO_LABELS[motivo as BonificadoMotivo] || fallback;
}

export function canManageBonificado(role?: UserProfile['role']): boolean {
  return role === 'ADMIN' || role === 'GERENTE';
}

function getEffectiveRecordEntries(
  record?: OrderFinancialRecord
): OrderFinancialPaymentEntry[] {
  if (!record) return [];
  if (record.lancamentos && record.lancamentos.length > 0) {
    return record.lancamentos;
  }
  if (
    record.meioPagamentoId ||
    record.meioPagamentoNome ||
    record.dataPagamento ||
    record.dataExtrato ||
    record.valorConciliado > 0
  ) {
    return [
      {
        id: `legacy-${record.pedidoId}`,
        dataPagamento: record.dataPagamento || '',
        dataExtrato: record.dataExtrato || '',
        meioPagamentoId: record.meioPagamentoId,
        meioPagamentoNome: record.meioPagamentoNome || '',
        valor: record.valorConciliado || 0,
        referenciaExtrato: record.referenciaExtrato || '',
      },
    ];
  }
  return [];
}

export function hasFinancialBonificadoEntry(
  record?: OrderFinancialRecord,
  channels: FinancialPaymentChannel[] = DEFAULT_FINANCIAL_PAYMENT_CHANNELS
): boolean {
  const effectiveChannels =
    channels.length > 0 ? channels : DEFAULT_FINANCIAL_PAYMENT_CHANNELS;
  const entries = getEffectiveRecordEntries(record);
  return entries.some(entry => isEntryBonificado(entry, effectiveChannels));
}

export function isOrderBonified(
  order: Partial<Order>,
  record?: OrderFinancialRecord,
  channels: FinancialPaymentChannel[] = DEFAULT_FINANCIAL_PAYMENT_CHANNELS
): boolean {
  return Boolean(order.bonificado) || hasFinancialBonificadoEntry(record, channels);
}

/**
 * Pedido puramente bonificado (R$ 0,00 a receber do cliente):
 * - Pedido com `bonificado = true` e `valorTotal <= 0`, OU
 * - Pedido legado marcado como `Bonificado` no Financeiro sem recebimento em caixa (> 0).
 */
export function isOrderPureBonified(
  order: Partial<Order>,
  record?: OrderFinancialRecord,
  channels: FinancialPaymentChannel[] = DEFAULT_FINANCIAL_PAYMENT_CHANNELS
): boolean {
  const effectiveChannels =
    channels.length > 0 ? channels : DEFAULT_FINANCIAL_PAYMENT_CHANNELS;
  const total = Math.max(0, Number(order.valorTotal) || 0);
  if (order.bonificado) {
    return total <= 0.009;
  }
  if (!hasFinancialBonificadoEntry(record, effectiveChannels)) {
    return false;
  }
  const nonBonificadoCash = getEffectiveRecordEntries(record)
    .filter(e => !isEntryBonificado(e, effectiveChannels))
    .reduce((sum, e) => sum + Math.max(0, Number(e.valor) || 0), 0);
  return nonBonificadoCash <= 0.009;
}

export function getOrderBonifiedCommercialValue(order: Partial<Order>): number {
  const subtotal = Math.max(0, Number(order.valorSubtotal) || 0);
  if (subtotal > 0) return Number(subtotal.toFixed(2));
  return Number(Math.max(0, Number(order.valorTotal) || 0).toFixed(2));
}

export function getOrderRevenueContribution(
  order: Partial<Order>,
  record?: OrderFinancialRecord,
  channels: FinancialPaymentChannel[] = DEFAULT_FINANCIAL_PAYMENT_CHANNELS
): number {
  if (isOrderPureBonified(order, record, channels)) return 0;
  return Math.max(0, Number(order.valorTotal) || 0);
}
