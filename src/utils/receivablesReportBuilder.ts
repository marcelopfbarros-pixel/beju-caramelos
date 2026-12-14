import { formatCurrencyBR } from '../components/CurrencyInput';
import type {
  ReportKpiItem,
  ReportOrientation,
  ReportSelectOption,
  ReportSortDirection,
} from '../components/ReportModalShell';
import { OrderStatus, StoreUnit } from '../types';
import { formatDeliveryTimeRange } from './deliveryTimeRange';
import {
  INVOICE_STATUS_LABELS,
  RECONCILIATION_STATUS_LABELS,
  formatDateBR,
  toLocalDateInput,
} from './financialReconciliation';
import { PAYMENT_STATUS_LABELS } from './paymentStatus';
import {
  OpenReceivableItem,
  RECEIVABLE_AGING_GROUP_LABELS,
  RECEIVABLE_AGING_ORDER,
  ReceivableFilterCriterion,
  ReceivableSubFilter,
} from './receivables';
import {
  TabularReportColumnDef,
  TabularReportData,
  TabularReportGroup,
  TabularReportRow,
} from './tabularReportTypes';
import { normalizeSearchText } from './textSearch';

export type ReceivablesReportColumnKey =
  | 'numeroPedido'
  | 'clienteNome'
  | 'clienteTelefone'
  | 'unidadeDestinoNome'
  | 'unidadeOrigemNome'
  | 'nfUnidadeNome'
  | 'dataEntrega'
  | 'atraso'
  | 'situacao'
  | 'formaPagamento'
  | 'valorTotal'
  | 'valorRecebido'
  | 'saldoReceber'
  | 'statusPedido'
  | 'dataPedido'
  | 'conciliacao'
  | 'nfStatus'
  | 'observacoes';

export type ReceivablesReportGroupBy =
  | 'unidadeOrigem'
  | 'unidadeDestino'
  | 'aging'
  | 'cliente'
  | 'situacao'
  | 'formaPagamento'
  | 'nenhum';

export type ReceivablesReportSortBy =
  | 'atraso'
  | 'saldoReceber'
  | 'valorTotal'
  | 'cliente'
  | 'numeroPedido';

export type AgingFilter = 'TODOS' | 'VENCIDOS' | 'HOJE' | 'A_VENCER';
export type OrderDeliveryFilter = 'TODOS' | 'ENTREGUES' | 'NAO_ENTREGUES';
export type PeriodPreset = 'TODOS' | 'MES_ATUAL' | 'ULTIMOS_30_DIAS' | 'PERSONALIZADO';

const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  PENDENTE: 'Pendente',
  CONFIRMADO: 'Confirmado',
  EM_PRODUCAO: 'Em Produção',
  PRONTO: 'Pronto',
  EM_ROTA: 'Em Rota',
  ENTREGUE: 'Entregue',
  CANCELADO: 'Cancelado',
};

export const RECEIVABLES_REPORT_COLUMNS: Array<
  TabularReportColumnDef<ReceivablesReportColumnKey>
> = [
  {
    key: 'numeroPedido',
    label: 'Nº Pedido',
    shortLabel: 'Pedido',
    isDefault: true,
    kind: 'text',
    align: 'center',
    pdfWeight: 11,
    pdfMinWidthMm: 17,
    pdfMaxWidthMm: 24,
    excelWch: 15,
    excelMinWch: 12,
    excelMaxWch: 20,
  },
  {
    key: 'clienteNome',
    label: 'Cliente',
    shortLabel: 'Cliente',
    isDefault: true,
    kind: 'text',
    align: 'left',
    pdfWeight: 20,
    pdfMinWidthMm: 24,
    pdfMaxWidthMm: 52,
    excelWch: 26,
    excelMinWch: 16,
    excelMaxWch: 36,
    isFlexible: true,
  },
  {
    key: 'clienteTelefone',
    label: 'Telefone / WhatsApp',
    shortLabel: 'Telefone',
    isDefault: true,
    kind: 'text',
    align: 'center',
    pdfWeight: 13,
    pdfMinWidthMm: 19,
    pdfMaxWidthMm: 26,
    excelWch: 16,
    excelMinWch: 13,
    excelMaxWch: 20,
  },
  {
    key: 'unidadeDestinoNome',
    label: 'Destino',
    shortLabel: 'Destino',
    isDefault: true,
    kind: 'text',
    align: 'left',
    pdfWeight: 14,
    pdfMinWidthMm: 18,
    pdfMaxWidthMm: 30,
    excelWch: 19,
    excelMinWch: 14,
    excelMaxWch: 26,
  },
  {
    key: 'dataEntrega',
    label: 'Data Combinada',
    shortLabel: 'Entrega',
    isDefault: true,
    kind: 'text',
    align: 'center',
    pdfWeight: 14,
    pdfMinWidthMm: 19,
    pdfMaxWidthMm: 28,
    excelWch: 18,
    excelMinWch: 14,
    excelMaxWch: 24,
  },
  {
    key: 'atraso',
    label: 'Vencimento / Atraso',
    shortLabel: 'Vencimento',
    isDefault: true,
    kind: 'badge',
    align: 'center',
    pdfWeight: 13,
    pdfMinWidthMm: 18,
    pdfMaxWidthMm: 26,
    excelWch: 16,
    excelMinWch: 13,
    excelMaxWch: 22,
  },
  {
    key: 'situacao',
    label: 'Situação Aberta',
    shortLabel: 'Situação',
    isDefault: true,
    kind: 'badge',
    align: 'center',
    pdfWeight: 11,
    pdfMinWidthMm: 16,
    pdfMaxWidthMm: 22,
    excelWch: 14,
    excelMinWch: 12,
    excelMaxWch: 18,
  },
  {
    key: 'formaPagamento',
    label: 'Forma Pagamento',
    shortLabel: 'Forma',
    isDefault: true,
    kind: 'text',
    align: 'center',
    pdfWeight: 10,
    pdfMinWidthMm: 14,
    pdfMaxWidthMm: 20,
    excelWch: 13,
    excelMinWch: 11,
    excelMaxWch: 18,
  },
  {
    key: 'valorTotal',
    label: 'Valor Pedido (R$)',
    shortLabel: 'Vlr. Pedido',
    isDefault: true,
    kind: 'currency',
    align: 'right',
    pdfWeight: 12,
    pdfMinWidthMm: 17,
    pdfMaxWidthMm: 25,
    excelWch: 15,
    excelMinWch: 13,
    excelMaxWch: 20,
    summable: true,
  },
  {
    key: 'valorRecebido',
    label: 'Pago / Recebido (R$)',
    shortLabel: 'Recebido',
    isDefault: true,
    kind: 'currency',
    align: 'right',
    pdfWeight: 12,
    pdfMinWidthMm: 17,
    pdfMaxWidthMm: 25,
    excelWch: 15,
    excelMinWch: 13,
    excelMaxWch: 20,
    summable: true,
  },
  {
    key: 'saldoReceber',
    label: 'Saldo a Receber (R$)',
    shortLabel: 'A Receber',
    isDefault: true,
    kind: 'currency',
    align: 'right',
    pdfWeight: 13,
    pdfMinWidthMm: 18,
    pdfMaxWidthMm: 26,
    excelWch: 16,
    excelMinWch: 14,
    excelMaxWch: 22,
    summable: true,
  },
  {
    key: 'unidadeOrigemNome',
    label: 'Unidade de Origem',
    shortLabel: 'Origem',
    isDefault: false,
    kind: 'text',
    align: 'left',
    pdfWeight: 14,
    pdfMinWidthMm: 18,
    pdfMaxWidthMm: 30,
    excelWch: 19,
    excelMinWch: 14,
    excelMaxWch: 26,
  },
  {
    key: 'nfUnidadeNome',
    label: 'Unidade NF (Meio)',
    shortLabel: 'NF-Unidade',
    isDefault: false,
    kind: 'text',
    align: 'left',
    pdfWeight: 14,
    pdfMinWidthMm: 18,
    pdfMaxWidthMm: 28,
    excelWch: 18,
    excelMinWch: 14,
    excelMaxWch: 26,
  },
  {
    key: 'statusPedido',
    label: 'Status do Pedido',
    shortLabel: 'Status Ped.',
    isDefault: false,
    kind: 'text',
    align: 'center',
    pdfWeight: 12,
    pdfMinWidthMm: 16,
    pdfMaxWidthMm: 24,
    excelWch: 15,
    excelMinWch: 12,
    excelMaxWch: 20,
  },
  {
    key: 'dataPedido',
    label: 'Data do Pedido',
    shortLabel: 'Data Ped.',
    isDefault: false,
    kind: 'text',
    align: 'center',
    pdfWeight: 11,
    pdfMinWidthMm: 16,
    pdfMaxWidthMm: 22,
    excelWch: 13,
    excelMinWch: 11,
    excelMaxWch: 16,
  },
  {
    key: 'conciliacao',
    label: 'Conciliação Financeiro',
    shortLabel: 'Conciliação',
    isDefault: false,
    kind: 'badge',
    align: 'center',
    pdfWeight: 12,
    pdfMinWidthMm: 17,
    pdfMaxWidthMm: 24,
    excelWch: 15,
    excelMinWch: 12,
    excelMaxWch: 20,
  },
  {
    key: 'nfStatus',
    label: 'Nota Fiscal',
    shortLabel: 'NF',
    isDefault: false,
    kind: 'badge',
    align: 'center',
    pdfWeight: 11,
    pdfMinWidthMm: 16,
    pdfMaxWidthMm: 22,
    excelWch: 15,
    excelMinWch: 12,
    excelMaxWch: 20,
  },
  {
    key: 'observacoes',
    label: 'Observações',
    shortLabel: 'Obs.',
    isDefault: false,
    kind: 'text',
    align: 'left',
    pdfWeight: 18,
    pdfMinWidthMm: 22,
    pdfMaxWidthMm: 46,
    excelWch: 26,
    excelMinWch: 14,
    excelMaxWch: 40,
  },
];

export const DEFAULT_RECEIVABLES_COLUMNS: ReceivablesReportColumnKey[] =
  RECEIVABLES_REPORT_COLUMNS.filter(c => c.isDefault).map(c => c.key);

export const RECEIVABLES_GROUP_OPTIONS: Array<ReportSelectOption<ReceivablesReportGroupBy>> = [
  { value: 'unidadeOrigem', label: 'Unidade de Origem (A–Z)' },
  { value: 'unidadeDestino', label: 'Destino / Entrega (A–Z)' },
  { value: 'aging', label: 'Faixa de Vencimento / Atraso' },
  { value: 'cliente', label: 'Cliente (A–Z)' },
  { value: 'situacao', label: 'Situação (Pendente / Sinal)' },
  { value: 'formaPagamento', label: 'Forma de Pagamento' },
  { value: 'nenhum', label: 'Sem Agrupamento' },
];

export const RECEIVABLES_SORT_OPTIONS: Array<ReportSelectOption<ReceivablesReportSortBy>> = [
  { value: 'atraso', label: 'Vencimento / Atraso' },
  { value: 'saldoReceber', label: 'Saldo a Receber' },
  { value: 'valorTotal', label: 'Valor do Pedido' },
  { value: 'cliente', label: 'Cliente (A–Z)' },
  { value: 'numeroPedido', label: 'Nº Pedido' },
];

export function filterAndSortReceivables(params: {
  baseReceivables: OpenReceivableItem[];
  unitFilter: string;
  subFilter: ReceivableSubFilter;
  agingFilter: AgingFilter;
  orderDeliveryFilter: OrderDeliveryFilter;
  startDate: string;
  endDate: string;
  isInvalidDateRange: boolean;
  searchTerm: string;
  sortBy: ReceivablesReportSortBy;
  sortDirection: ReportSortDirection;
}): OpenReceivableItem[] {
  const {
    baseReceivables,
    unitFilter,
    subFilter,
    agingFilter,
    orderDeliveryFilter,
    startDate,
    endDate,
    isInvalidDateRange,
    searchTerm,
    sortBy,
    sortDirection,
  } = params;

  const q = normalizeSearchText(searchTerm);
  const filtered = baseReceivables.filter(item => {
    if (
      unitFilter !== 'TODAS' &&
      item.unidadeOrigemId !== unitFilter &&
      item.unidadeDestinoId !== unitFilter
    ) {
      return false;
    }
    if (subFilter !== 'TODOS' && item.subStatus !== subFilter) return false;
    if (agingFilter === 'VENCIDOS' && !(item.daysOverdue !== null && item.daysOverdue > 0)) {
      return false;
    }
    if (agingFilter === 'HOJE' && item.daysOverdue !== 0) return false;
    if (agingFilter === 'A_VENCER' && !(item.daysOverdue !== null && item.daysOverdue < 0)) {
      return false;
    }
    if (orderDeliveryFilter === 'ENTREGUES' && item.order.status !== 'ENTREGUE') return false;
    if (orderDeliveryFilter === 'NAO_ENTREGUES' && item.order.status === 'ENTREGUE') return false;

    if (!isInvalidDateRange && (startDate || endDate)) {
      const ymd = toLocalDateInput(item.order.dataHoraEntrega || item.order.dataPedido);
      if (!ymd) return false;
      if (startDate && ymd < startDate) return false;
      if (endDate && ymd > endDate) return false;
    }

    if (q) {
      const haystack = normalizeSearchText(
        `${item.order.numeroPedido} ${item.order.clienteNome} ${item.order.clienteTelefone} ${item.unidadeOrigemNome} ${item.unidadeDestinoNome}`
      );
      if (!haystack.includes(q)) return false;
    }
    return true;
  });

  const dir = sortDirection === 'asc' ? 1 : -1;
  return [...filtered].sort((a, b) => {
    if (sortBy === 'atraso') {
      const da = a.daysOverdue ?? -99999;
      const db = b.daysOverdue ?? -99999;
      if (da !== db) return (da - db) * dir;
      return b.saldoReceber - a.saldoReceber;
    }
    if (sortBy === 'saldoReceber') {
      const cmp = (a.saldoReceber - b.saldoReceber) * dir;
      if (cmp !== 0) return cmp;
    } else if (sortBy === 'valorTotal') {
      const cmp = (a.valorTotal - b.valorTotal) * dir;
      if (cmp !== 0) return cmp;
    } else if (sortBy === 'numeroPedido') {
      return a.order.numeroPedido.localeCompare(b.order.numeroPedido, 'pt-BR') * dir;
    }
    const cCmp = a.order.clienteNome.localeCompare(b.order.clienteNome, 'pt-BR') * dir;
    if (cCmp !== 0) return cCmp;
    return a.order.numeroPedido.localeCompare(b.order.numeroPedido, 'pt-BR');
  });
}

export function computeReceivablesKpis(
  sortedItems: OpenReceivableItem[],
  criterion: ReceivableFilterCriterion
): ReportKpiItem[] {
  let totalOrders = 0;
  let totalReceived = 0;
  let totalReceivable = 0;
  let overdueSum = 0;
  let overdueCount = 0;
  let upcomingSum = 0;
  let upcomingCount = 0;

  for (const item of sortedItems) {
    totalOrders += item.valorTotal;
    totalReceived += item.valorRecebido;
    totalReceivable += item.saldoReceber;
    if (item.daysOverdue !== null && item.daysOverdue > 0) {
      overdueSum += item.saldoReceber;
      overdueCount += 1;
    } else {
      upcomingSum += item.saldoReceber;
      upcomingCount += 1;
    }
  }
  const receivedPct =
    totalOrders > 0 ? ((totalReceived / totalOrders) * 100).toFixed(1).replace('.', ',') : '0,0';

  return [
    {
      label: 'Total a Receber',
      value: `R$ ${formatCurrencyBR(totalReceivable)}`,
      subtext: `${sortedItems.length} pedido(s) em aberto`,
      tone: 'emerald',
    },
    {
      label: 'Vencidos (Em Atraso)',
      value: `R$ ${formatCurrencyBR(overdueSum)}`,
      subtext: `${overdueCount} pedido(s) vencido(s)`,
      subtextTone: overdueCount > 0 ? 'rose' : 'default',
    },
    {
      label: 'Hoje / A Vencer',
      value: `R$ ${formatCurrencyBR(upcomingSum)}`,
      subtext: `${upcomingCount} pedido(s)`,
      tone: 'neutral',
    },
    {
      label: criterion === 'FINANCEIRO_SALDO' ? 'Lançado / Extrato' : 'Já Recebido / Sinal',
      value: `R$ ${formatCurrencyBR(totalReceived)}`,
      subtext: `${receivedPct}% do total`,
      tone: 'neutral',
    },
  ];
}

export function buildReceivablesTabularReportData(params: {
  sortedItems: OpenReceivableItem[];
  selectedColumns: ReceivablesReportColumnKey[];
  groupBy: ReceivablesReportGroupBy;
  sortBy: ReceivablesReportSortBy;
  sortDirection: ReportSortDirection;
  criterion: ReceivableFilterCriterion;
  unitFilter: string;
  units: StoreUnit[];
  subFilter: ReceivableSubFilter;
  agingFilter: AgingFilter;
  orderDeliveryFilter?: OrderDeliveryFilter;
  startDate?: string;
  endDate?: string;
  searchTerm: string;
  orientation: ReportOrientation;
  includeSummaryInPdf: boolean;
}): TabularReportData<ReceivablesReportColumnKey> {
  const {
    sortedItems,
    selectedColumns,
    groupBy,
    sortBy,
    sortDirection,
    criterion,
    unitFilter,
    units,
    subFilter,
    agingFilter,
    orderDeliveryFilter = 'TODOS',
    startDate = '',
    endDate = '',
    searchTerm,
    orientation,
    includeSummaryInPdf,
  } = params;

  const selectedColDefs = selectedColumns
    .map(key => RECEIVABLES_REPORT_COLUMNS.find(c => c.key === key))
    .filter((c): c is TabularReportColumnDef<ReceivablesReportColumnKey> => Boolean(c));

  const getSituationLabel = (item: OpenReceivableItem) => {
    if (criterion === 'FINANCEIRO_SALDO') {
      return item.subStatus === 'SINAL' ? 'Parcial (Ext.)' : 'Sem Extrato';
    }
    return PAYMENT_STATUS_LABELS[item.subStatus];
  };

  const toRow = (item: OpenReceivableItem): TabularReportRow<ReceivablesReportColumnKey> => ({
    key: item.order.id,
    rowTone:
      item.agingTone === 'rose'
        ? 'rose'
        : item.agingTone === 'amber'
        ? 'amber'
        : 'default',
    cells: {
      numeroPedido: { text: item.order.numeroPedido, tone: 'bold' },
      clienteNome: { text: item.order.clienteNome, tone: 'bold' },
      clienteTelefone: { text: item.order.clienteTelefone || '—', tone: 'slate' },
      unidadeDestinoNome: { text: item.unidadeDestinoNome, tone: 'default' },
      unidadeOrigemNome: { text: item.unidadeOrigemNome, tone: 'default' },
      nfUnidadeNome: { text: item.nfUnidadeNome, tone: 'slate' },
      dataEntrega: {
        text: formatDeliveryTimeRange(item.order.dataHoraEntrega, item.order.dataHoraEntregaFim, {
          tipoEntrega: item.order.tipoEntrega,
          turnoEntrega: item.order.tipoEntrega === 'DELIVERY' ? item.order.turnoEntrega : undefined,
        }),
        tone: 'slate',
      },
      atraso: {
        text: item.agingLabel,
        tone: item.agingTone,
        badge: true,
      },
      situacao: {
        text: getSituationLabel(item),
        tone: item.subStatus === 'SINAL' ? 'sky' : 'amber',
        badge: true,
      },
      formaPagamento: {
        text: (item.order.formaPagamento || '—').toUpperCase(),
        tone: 'slate',
      },
      valorTotal: {
        text: `R$ ${formatCurrencyBR(item.valorTotal)}`,
        numValue: item.valorTotal,
        tone: 'bold',
      },
      valorRecebido: {
        text: `R$ ${formatCurrencyBR(item.valorRecebido)}`,
        numValue: item.valorRecebido,
        tone: item.valorRecebido > 0 ? 'emerald' : 'slate',
      },
      saldoReceber: {
        text: `R$ ${formatCurrencyBR(item.saldoReceber)}`,
        numValue: item.saldoReceber,
        tone: 'rose',
      },
      statusPedido: {
        text: ORDER_STATUS_LABELS[item.order.status] || item.order.status,
        tone: 'slate',
      },
      dataPedido: {
        text: formatDateBR(item.order.dataPedido),
        tone: 'slate',
      },
      conciliacao: {
        text: RECONCILIATION_STATUS_LABELS[item.reconciliationStatus],
        tone:
          item.reconciliationStatus === 'CONCILIADO'
            ? 'emerald'
            : item.reconciliationStatus === 'PARCIAL'
            ? 'sky'
            : 'amber',
        badge: true,
      },
      nfStatus: {
        text: INVOICE_STATUS_LABELS[item.invoiceStatus],
        tone:
          item.invoiceStatus === 'EMITIDA'
            ? 'emerald'
            : item.invoiceStatus === 'DISPENSADA'
            ? 'slate'
            : 'rose',
        badge: true,
      },
      observacoes: {
        text: item.order.observacoes || item.record?.observacoes || '—',
        tone: 'slate',
      },
    },
  });

  const rows = sortedItems.map(toRow);
  const groupsMap = new Map<string, { label: string; items: OpenReceivableItem[] }>();

  if (groupBy !== 'nenhum') {
    for (const item of sortedItems) {
      let key = 'geral';
      let label = 'Todos';
      if (groupBy === 'unidadeOrigem') {
        key = item.unidadeOrigemId;
        label = item.unidadeOrigemNome;
      } else if (groupBy === 'unidadeDestino') {
        key = item.unidadeDestinoId;
        label = item.unidadeDestinoNome;
      } else if (groupBy === 'aging') {
        key = item.agingBucket;
        label = RECEIVABLE_AGING_GROUP_LABELS[item.agingBucket];
      } else if (groupBy === 'cliente') {
        const clientKey = normalizeSearchText(item.order.clienteNome) || 'sem-cliente';
        key = clientKey;
        label = item.order.clienteNome || 'Cliente não informado';
      } else if (groupBy === 'situacao') {
        key = item.subStatus;
        label = getSituationLabel(item);
      } else if (groupBy === 'formaPagamento') {
        key = (item.order.formaPagamento || 'outros').toLowerCase();
        label = (item.order.formaPagamento || 'OUTROS').toUpperCase();
      }
      const existing = groupsMap.get(key) || { label, items: [] };
      existing.items.push(item);
      groupsMap.set(key, existing);
    }
  }

  const sortedGroupEntries = Array.from(groupsMap.entries()).sort(([kA, a], [kB, b]) => {
    if (groupBy === 'aging') {
      return RECEIVABLE_AGING_ORDER.indexOf(kA as any) - RECEIVABLE_AGING_ORDER.indexOf(kB as any);
    }
    return a.label.localeCompare(b.label, 'pt-BR');
  });

  const groups: Array<TabularReportGroup<ReceivablesReportColumnKey>> = sortedGroupEntries.map(
    ([key, g]) => {
      const subValorTotal = Number(g.items.reduce((s, i) => s + i.valorTotal, 0).toFixed(2));
      const subValorRecebido = Number(
        g.items.reduce((s, i) => s + i.valorRecebido, 0).toFixed(2)
      );
      const subSaldoReceber = Number(g.items.reduce((s, i) => s + i.saldoReceber, 0).toFixed(2));
      return {
        key,
        label: g.label,
        headerSummary: `${g.items.length} pedido(s) • A Receber: R$ ${formatCurrencyBR(
          subSaldoReceber
        )}`,
        subtotalLabel: `SUBTOTAL — ${g.label} (${g.items.length})`,
        rows: g.items.map(toRow),
        subtotals: {
          valorTotal: subValorTotal,
          valorRecebido: subValorRecebido,
          saldoReceber: subSaldoReceber,
        },
      };
    }
  );

  const grandTotals = {
    valorTotal: Number(sortedItems.reduce((s, i) => s + i.valorTotal, 0).toFixed(2)),
    valorRecebido: Number(sortedItems.reduce((s, i) => s + i.valorRecebido, 0).toFixed(2)),
    saldoReceber: Number(sortedItems.reduce((s, i) => s + i.saldoReceber, 0).toFixed(2)),
  };

  // Summary consolidated by Unidade de Origem (matching default grouping)
  const unitSummaryMap = new Map<
    string,
    { nome: string; count: number; vencido: number; aVencer: number; total: number }
  >();
  for (const item of sortedItems) {
    const prev = unitSummaryMap.get(item.unidadeOrigemId) || {
      nome: item.unidadeOrigemNome,
      count: 0,
      vencido: 0,
      aVencer: 0,
      total: 0,
    };
    prev.count += 1;
    if (item.daysOverdue !== null && item.daysOverdue > 0) {
      prev.vencido = Number((prev.vencido + item.saldoReceber).toFixed(2));
    } else {
      prev.aVencer = Number((prev.aVencer + item.saldoReceber).toFixed(2));
    }
    prev.total = Number((prev.total + item.saldoReceber).toFixed(2));
    unitSummaryMap.set(item.unidadeOrigemId, prev);
  }

  const totalReceivableSum = grandTotals.saldoReceber || 0;
  const summaryRows: Array<
    TabularReportRow<'unidade' | 'pedidos' | 'vencido' | 'aVencer' | 'total' | 'participacao'>
  > = Array.from(unitSummaryMap.entries())
    .sort(([, a], [, b]) => a.nome.localeCompare(b.nome, 'pt-BR'))
    .map(([uId, u]) => {
      const pct =
        totalReceivableSum > 0
          ? `${((u.total / totalReceivableSum) * 100).toFixed(1).replace('.', ',')}%`
          : '0,0%';
      return {
        key: uId,
        cells: {
          unidade: { text: u.nome, tone: 'bold' },
          pedidos: { text: String(u.count), numValue: u.count, tone: 'slate' },
          vencido: {
            text: `R$ ${formatCurrencyBR(u.vencido)}`,
            numValue: u.vencido,
            tone: u.vencido > 0 ? 'rose' : 'slate',
          },
          aVencer: {
            text: `R$ ${formatCurrencyBR(u.aVencer)}`,
            numValue: u.aVencer,
            tone: 'sky',
          },
          total: {
            text: `R$ ${formatCurrencyBR(u.total)}`,
            numValue: u.total,
            tone: 'bold',
          },
          participacao: { text: pct, tone: 'slate' },
        },
      };
    });

  const summaryVencidoTotal = Number(
    Array.from(unitSummaryMap.values())
      .reduce((s, u) => s + u.vencido, 0)
      .toFixed(2)
  );
  const summaryAVencerTotal = Number(
    Array.from(unitSummaryMap.values())
      .reduce((s, u) => s + u.aVencer, 0)
      .toFixed(2)
  );

  const now = new Date();
  const generatedAtLabel = `${String(now.getDate()).padStart(2, '0')}/${String(
    now.getMonth() + 1
  ).padStart(2, '0')}/${now.getFullYear()} ${String(now.getHours()).padStart(2, '0')}:${String(
    now.getMinutes()
  ).padStart(2, '0')}`;

  const criterionLabel =
    criterion === 'PEDIDO_STATUS'
      ? 'Situação do Pagamento (Editar Pedido)'
      : 'Saldo a Pagar (Financeiro)';
  const unitLabel =
    unitFilter === 'TODAS'
      ? 'Todas as Unidades'
      : units.find(u => u.id === unitFilter)?.nome || 'Unidade';
  const subFilterLabel =
    subFilter === 'TODOS'
      ? 'Todos em aberto'
      : criterion === 'FINANCEIRO_SALDO'
      ? subFilter === 'SINAL'
        ? 'Parcial (com lançamento)'
        : 'Sem extrato'
      : PAYMENT_STATUS_LABELS[subFilter];
  const agingFilterLabel =
    agingFilter === 'TODOS'
      ? 'Todos'
      : agingFilter === 'VENCIDOS'
      ? 'Somente Vencidos'
      : agingFilter === 'HOJE'
      ? 'Vence Hoje'
      : 'A Vencer';
  const deliveryFilterLabel =
    orderDeliveryFilter === 'ENTREGUES'
      ? 'Entregues'
      : orderDeliveryFilter === 'NAO_ENTREGUES'
      ? 'Não entregues'
      : '';
  const periodLabel =
    !startDate && !endDate
      ? ''
      : startDate && endDate
      ? startDate === endDate
        ? formatDateBR(startDate)
        : `${formatDateBR(startDate)} a ${formatDateBR(endDate)}`
      : startDate
      ? `A partir de ${formatDateBR(startDate)}`
      : `Até ${formatDateBR(endDate)}`;

  const groupOpt = RECEIVABLES_GROUP_OPTIONS.find(o => o.value === groupBy);
  const sortOpt = RECEIVABLES_SORT_OPTIONS.find(o => o.value === sortBy);
  const groupPrefixMap: Record<ReceivablesReportGroupBy, string> = {
    unidadeOrigem: 'ORIGEM',
    unidadeDestino: 'DESTINO',
    aging: 'VENCIMENTO',
    cliente: 'CLIENTE',
    situacao: 'SITUAÇÃO',
    formaPagamento: 'FORMA',
    nenhum: '',
  };

  return {
    title: 'Relatório de Contas a Receber Abertas',
    filePrefix: 'Beju_Caramelos_Contas_a_Receber',
    sheetName: 'Contas_a_Receber',
    mainTabLabel: 'Aba 1: Contas_a_Receber',
    orientation,
    isGrouped: groupBy !== 'nenhum',
    groupLabel: groupOpt?.label || 'Unidade de Origem',
    groupHeaderPrefix: groupPrefixMap[groupBy],
    itemNounSingular: 'conta aberta',
    itemNounPlural: 'contas abertas',
    generatedAtLabel,
    rightMeta: `${sortedItems.length} pedido(s) • A Receber: R$ ${formatCurrencyBR(
      grandTotals.saldoReceber
    )} • ${criterion === 'PEDIDO_STATUS' ? 'Critério: Pedido' : 'Critério: Financeiro'}`,
    filterParts: [
      { label: 'Critério', value: criterionLabel },
      { label: 'Situação', value: subFilterLabel },
      { label: 'Vencimento', value: agingFilterLabel },
      ...(deliveryFilterLabel ? [{ label: 'Entrega', value: deliveryFilterLabel }] : []),
      ...(periodLabel ? [{ label: 'Período', value: periodLabel }] : []),
      { label: 'Unidade', value: unitLabel },
      {
        label: 'Ordem',
        value: `${sortOpt?.label || 'Vencimento'} (${
          sortDirection === 'asc' ? 'Crescente' : 'Decrescente'
        })`,
      },
      ...(searchTerm.trim() ? [{ label: 'Busca', value: `"${searchTerm.trim()}"` }] : []),
    ],
    selectedColumns: selectedColDefs,
    rows,
    groups,
    grandTotals,
    grandTotalSummaryText: `Total Pedidos: R$ ${formatCurrencyBR(
      grandTotals.valorTotal
    )} • Recebido: R$ ${formatCurrencyBR(grandTotals.valorRecebido)}`,
    emptyMessage: 'Nenhuma conta a receber aberta encontrada para os filtros selecionados.',
    includeSummaryInPdf,
    summarySheet: {
      sheetName: 'Resumo_Unidades',
      tabLabel: 'Aba 2: Resumo_Unidades',
      title: 'Resumo de Contas a Receber por Unidade de Origem',
      columns: [
        { key: 'unidade', label: 'Unidade de Origem', align: 'left', kind: 'text', wch: 24 },
        {
          key: 'pedidos',
          label: 'Pedidos',
          align: 'center',
          kind: 'number',
          wch: 12,
          summable: true,
        },
        {
          key: 'vencido',
          label: 'Vencido (R$)',
          align: 'right',
          kind: 'currency',
          wch: 18,
          summable: true,
        },
        {
          key: 'aVencer',
          label: 'Hoje / A Vencer (R$)',
          align: 'right',
          kind: 'currency',
          wch: 20,
          summable: true,
        },
        {
          key: 'total',
          label: 'Total a Receber (R$)',
          align: 'right',
          kind: 'currency',
          wch: 20,
          summable: true,
        },
        { key: 'participacao', label: '% Participação', align: 'right', kind: 'text', wch: 16 },
      ],
      rows: summaryRows,
      totalLabel: 'TOTAL GERAL A RECEBER',
      totals: {
        pedidos: sortedItems.length,
        vencido: summaryVencidoTotal,
        aVencer: summaryAVencerTotal,
        total: totalReceivableSum,
      },
      emptyMessage: 'Sem dados por unidade para resumir.',
    },
  };
}
