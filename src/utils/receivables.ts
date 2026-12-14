import {
  FinancialPaymentChannel,
  InvoiceStatus,
  Order,
  OrderFinancialPaymentEntry,
  OrderFinancialRecord,
  PaymentStatus,
  ReconciliationStatus,
  StoreUnit,
} from '../types';
import { isOrderPureBonified } from './bonificacao';
import { resolveOrderBillingUnitId } from './faturamentoReportData';
import {
  computeConciliatedTotals,
  getEffectiveInvoiceStatus,
  getEffectiveReconciliationStatus,
  toLocalDateInput,
} from './financialReconciliation';
import { isReplenishmentOrder } from './orderStatusStyles';
import {
  getEffectivePaymentStatus,
  getOrderPaidAmount,
  getOrderRemainingAmount,
} from './paymentStatus';

export type ReceivableFilterCriterion = 'PEDIDO_STATUS' | 'FINANCEIRO_SALDO';
export type ReceivableSubFilter = 'TODOS' | 'PENDENTE' | 'SINAL';
export type ReceivableAgingBucket =
  | 'VENCIDO_30_MAIS'
  | 'VENCIDO_8_30'
  | 'VENCIDO_1_7'
  | 'HOJE'
  | 'A_VENCER'
  | 'SEM_DATA';

export const RECEIVABLE_AGING_ORDER: readonly ReceivableAgingBucket[] = [
  'VENCIDO_30_MAIS',
  'VENCIDO_8_30',
  'VENCIDO_1_7',
  'HOJE',
  'A_VENCER',
  'SEM_DATA',
] as const;

export const RECEIVABLE_AGING_GROUP_LABELS: Record<ReceivableAgingBucket, string> = {
  VENCIDO_30_MAIS: 'Vencidos há +30 dias',
  VENCIDO_8_30: 'Vencidos há 8 a 30 dias',
  VENCIDO_1_7: 'Vencidos há 1 a 7 dias',
  HOJE: 'Vence hoje',
  A_VENCER: 'A vencer',
  SEM_DATA: 'Sem data definida',
};

export interface OpenReceivableItem {
  order: Order;
  record?: OrderFinancialRecord;
  criterion: ReceivableFilterCriterion;
  unidadeId: string;
  unidadeNome: string;
  unidadeOrigemId: string;
  unidadeOrigemNome: string;
  unidadeDestinoId: string;
  unidadeDestinoNome: string;
  nfUnidadeNome: string;
  valorTotal: number;
  valorRecebido: number;
  saldoReceber: number;
  subStatus: 'PENDENTE' | 'SINAL';
  pedidoPayStatus: PaymentStatus;
  reconciliationStatus: ReconciliationStatus;
  invoiceStatus: InvoiceStatus;
  hasDiscrepancy: boolean;
  daysOverdue: number | null;
  agingBucket: ReceivableAgingBucket;
  agingLabel: string;
  agingTone: 'rose' | 'amber' | 'sky' | 'slate';
}

export function computeOrderFinancialBalance(
  order: Order,
  record: OrderFinancialRecord | undefined,
  channels: FinancialPaymentChannel[]
): { entriesTotal: number; saldoAPagar: number; hasBonificado: boolean } {
  let entries: OrderFinancialPaymentEntry[] = [];
  if (record && Array.isArray(record.lancamentos) && record.lancamentos.length > 0) {
    entries = record.lancamentos;
  } else if (
    record &&
    (record.meioPagamentoNome ||
      record.dataPagamento ||
      record.dataExtrato ||
      record.valorConciliado > 0)
  ) {
    entries = [
      {
        id: `ent-${order.id}-legacy`,
        dataPagamento: record.dataPagamento || '',
        dataExtrato: record.dataExtrato || '',
        meioPagamentoId: record.meioPagamentoId,
        meioPagamentoNome: record.meioPagamentoNome || '',
        valor: record.valorConciliado || 0,
        referenciaExtrato: record.referenciaExtrato || '',
      },
    ];
  }

  const draftTotals = computeConciliatedTotals(order, entries, channels);
  const conciliatedTotal = draftTotals.valorValidadoExtrato;
  const totalPedido = Math.max(0, Number(order.valorTotal) || 0);
  const saldoAPagar = draftTotals.hasBonificado
    ? 0
    : Math.max(0, Number((totalPedido - conciliatedTotal).toFixed(2)));

  return {
    entriesTotal: conciliatedTotal,
    saldoAPagar,
    hasBonificado: draftTotals.hasBonificado,
  };
}

function parseLocalYmdUtcMs(ymd: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return null;
  const [y, m, d] = ymd.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

export function computeReceivableAging(order: Order): {
  daysOverdue: number | null;
  agingBucket: ReceivableAgingBucket;
  agingLabel: string;
  agingTone: 'rose' | 'amber' | 'sky' | 'slate';
} {
  const refYmd = toLocalDateInput(order.dataHoraEntrega || order.dataPedido);
  const todayYmd = toLocalDateInput();
  const refMs = parseLocalYmdUtcMs(refYmd);
  const todayMs = parseLocalYmdUtcMs(todayYmd);

  if (refMs === null || todayMs === null) {
    return {
      daysOverdue: null,
      agingBucket: 'SEM_DATA',
      agingLabel: 'Sem data',
      agingTone: 'slate',
    };
  }

  const daysOverdue = Math.round((todayMs - refMs) / 86400000);
  if (daysOverdue > 30) {
    return {
      daysOverdue,
      agingBucket: 'VENCIDO_30_MAIS',
      agingLabel: `Vencido há ${daysOverdue}d`,
      agingTone: 'rose',
    };
  }
  if (daysOverdue >= 8) {
    return {
      daysOverdue,
      agingBucket: 'VENCIDO_8_30',
      agingLabel: `Vencido há ${daysOverdue}d`,
      agingTone: 'rose',
    };
  }
  if (daysOverdue >= 1) {
    return {
      daysOverdue,
      agingBucket: 'VENCIDO_1_7',
      agingLabel: `Vencido há ${daysOverdue}d`,
      agingTone: 'rose',
    };
  }
  if (daysOverdue === 0) {
    return {
      daysOverdue: 0,
      agingBucket: 'HOJE',
      agingLabel: 'Vence hoje',
      agingTone: 'amber',
    };
  }
  const ahead = Math.abs(daysOverdue);
  return {
    daysOverdue,
    agingBucket: 'A_VENCER',
    agingLabel: `Em ${ahead}d`,
    agingTone: 'sky',
  };
}

export function buildOpenReceivables(params: {
  orders: Order[];
  units: StoreUnit[];
  financialRecords: OrderFinancialRecord[];
  financialChannels: FinancialPaymentChannel[];
  criterion: ReceivableFilterCriterion;
}): OpenReceivableItem[] {
  const { orders, units, financialRecords, financialChannels, criterion } = params;
  const unitMap = new Map(units.map(u => [u.id, u]));
  const recordByOrderId = new Map(financialRecords.map(r => [r.pedidoId, r]));
  const channelById = new Map(financialChannels.map(c => [c.id, c]));
  const channelByName = new Map(financialChannels.map(c => [c.nome.toLowerCase(), c]));

  const resolveNfUnitName = (record: OrderFinancialRecord | undefined): string => {
    if (!record) return '—';
    const entries: OrderFinancialPaymentEntry[] =
      Array.isArray(record.lancamentos) && record.lancamentos.length > 0
        ? record.lancamentos
        : record.meioPagamentoId || record.meioPagamentoNome
        ? [
            {
              id: `nf-${record.pedidoId}`,
              dataPagamento: record.dataPagamento || '',
              dataExtrato: record.dataExtrato || '',
              meioPagamentoId: record.meioPagamentoId,
              meioPagamentoNome: record.meioPagamentoNome || '',
              valor: record.valorConciliado || 0,
            },
          ]
        : [];
    const seen = new Set<string>();
    const names: string[] = [];
    for (const ent of entries) {
      const ch =
        (ent.meioPagamentoId ? channelById.get(ent.meioPagamentoId) : undefined) ||
        (ent.meioPagamentoNome ? channelByName.get(ent.meioPagamentoNome.toLowerCase()) : undefined);
      const destId = ch?.unidadeDestinoId;
      if (!destId || seen.has(destId)) continue;
      seen.add(destId);
      names.push(unitMap.get(destId)?.nome || 'Unidade');
    }
    return names.length > 0 ? names.join(' + ') : '—';
  };

  const items: OpenReceivableItem[] = [];

  for (const order of orders) {
    if (order.status === 'CANCELADO' || isReplenishmentOrder(order)) continue;
    const record = recordByOrderId.get(order.id);
    if (isOrderPureBonified(order, record, financialChannels)) continue;

    const pedidoPayStatus = getEffectivePaymentStatus(order);
    const reconciliationStatus = getEffectiveReconciliationStatus(order, record);
    const invoiceStatus = getEffectiveInvoiceStatus(record);
    const valorTotal = Math.max(0, Number(order.valorTotal) || 0);

    let valorRecebido = 0;
    let saldoReceber = 0;
    let subStatus: 'PENDENTE' | 'SINAL' = 'PENDENTE';
    let hasDiscrepancy = false;

    if (criterion === 'PEDIDO_STATUS') {
      if (pedidoPayStatus === 'PAGO') continue;
      valorRecebido = getOrderPaidAmount(order);
      saldoReceber = getOrderRemainingAmount(order);
      subStatus = pedidoPayStatus === 'SINAL' ? 'SINAL' : 'PENDENTE';
      hasDiscrepancy = reconciliationStatus === 'CONCILIADO';
    } else {
      const { entriesTotal, saldoAPagar } = computeOrderFinancialBalance(
        order,
        record,
        financialChannels
      );
      if (saldoAPagar <= 0.009) continue;
      valorRecebido = entriesTotal;
      saldoReceber = saldoAPagar;
      subStatus = entriesTotal > 0.009 ? 'SINAL' : 'PENDENTE';
      hasDiscrepancy = pedidoPayStatus === 'PAGO';
    }

    const rawOrigemId = order.unidadeOrigemId || 'sem-unidade';
    const origemUnitObj = unitMap.get(rawOrigemId);
    const unidadeOrigemId = origemUnitObj?.id || rawOrigemId;
    const unidadeOrigemNome = origemUnitObj?.nome || 'Unidade não informada';

    const rawDestinoId = resolveOrderBillingUnitId(order) || rawOrigemId;
    const destinoUnitObj = unitMap.get(rawDestinoId) || origemUnitObj;
    const unidadeDestinoId = destinoUnitObj?.id || rawDestinoId;
    const unidadeDestinoNome = destinoUnitObj?.nome || unidadeOrigemNome;
    const nfUnidadeNome = resolveNfUnitName(record);
    const aging = computeReceivableAging(order);

    items.push({
      order,
      record,
      criterion,
      unidadeId: unidadeDestinoId,
      unidadeNome: unidadeDestinoNome,
      unidadeOrigemId,
      unidadeOrigemNome,
      unidadeDestinoId,
      unidadeDestinoNome,
      nfUnidadeNome,
      valorTotal,
      valorRecebido,
      saldoReceber,
      subStatus,
      pedidoPayStatus,
      reconciliationStatus,
      invoiceStatus,
      hasDiscrepancy,
      daysOverdue: aging.daysOverdue,
      agingBucket: aging.agingBucket,
      agingLabel: aging.agingLabel,
      agingTone: aging.agingTone,
    });
  }

  return items.sort((a, b) =>
    (a.order.dataHoraEntrega || a.order.dataPedido).localeCompare(
      b.order.dataHoraEntrega || b.order.dataPedido
    )
  );
}
