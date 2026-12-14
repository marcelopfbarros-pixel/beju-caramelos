import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  ChevronDown,
  FileSpreadsheet,
  FileText,
  Gift,
  Landmark,
  Receipt,
  Wallet,
} from 'lucide-react';
import { formatCurrencyBR } from './CurrencyInput';
import {
  ReportFiltersCard,
  ReportFormat,
  ReportKpiItem,
  ReportModalShell,
  ReportOrganizationCard,
  ReportOrientation,
  ReportOutputStrip,
  ReportPdfPreviewFrame,
  ReportSelectOption,
  ReportSortDirection,
} from './ReportModalShell';
import { SearchInput } from './SearchInput';
import { TabularReportPreviewTable } from './TabularReportPreviewTable';
import {
  FinancialPaymentChannel,
  InvoiceStatus,
  Order,
  OrderFinancialPaymentEntry,
  OrderFinancialRecord,
  OrderStatus,
  PaymentMethod,
  ReconciliationStatus,
  StoreUnit,
} from '../types';
import {
  getBonificadoMotivoLabel,
  getOrderBonifiedCommercialValue,
  isOrderPureBonified,
} from '../utils/bonificacao';
import { formatDeliveryTimeRange } from '../utils/deliveryTimeRange';
import {
  FaturamentoBonificadoRow,
  FaturamentoReportData,
  FaturamentoReportRow,
  formatPedidoWithPaymentMethod,
  groupAndSortFaturamentoRows,
  resolveOrderBillingUnitId,
} from '../utils/faturamentoReportData';
import {
  FINANCIAL_PENDING_GROUP_ORDER,
  INVOICE_STATUS_BADGES,
  INVOICE_STATUS_LABELS,
  RECONCILIATION_STATUS_LABELS,
  formatDateBR,
  getEffectiveInvoiceStatus,
  getEffectiveReconciliationStatus,
  getFinancialPendingGroupLabel,
  isEntryBonificado,
  isEntryCash,
  isOrderEligibleForFinancial,
  isOrderReadyForInvoice,
  toLocalDateInput,
} from '../utils/financialReconciliation';
import {
  ReceivableFilterCriterion,
  ReceivableSubFilter,
  buildOpenReceivables,
  computeOrderFinancialBalance,
} from '../utils/receivables';
import {
  AgingFilter,
  DEFAULT_RECEIVABLES_COLUMNS,
  OrderDeliveryFilter,
  PeriodPreset,
  RECEIVABLES_GROUP_OPTIONS,
  RECEIVABLES_REPORT_COLUMNS,
  RECEIVABLES_SORT_OPTIONS,
  ReceivablesReportColumnKey,
  ReceivablesReportGroupBy,
  ReceivablesReportSortBy,
  buildReceivablesTabularReportData,
  computeReceivablesKpis,
  filterAndSortReceivables,
} from '../utils/receivablesReportBuilder';
import {
  TabularReportColumnDef,
  TabularReportData,
  TabularReportGroup,
  TabularReportRow,
} from '../utils/tabularReportTypes';

export type FinanceiroReportMode = 'FINANCEIRO' | 'FATURAMENTO' | 'CONTAS_RECEBER';

export type FinanceiroReportColumnKey =
  | 'numeroPedido'
  | 'clienteNome'
  | 'unidadeOrigemNome'
  | 'unidadeDestinoNome'
  | 'nfUnidadeNome'
  | 'dataPedido'
  | 'valorTotal'
  | 'valorConciliado'
  | 'saldoPendente'
  | 'conciliacao'
  | 'nfStatus'
  | 'formaPagamentoPedido'
  | 'dataEntrega'
  | 'statusPedido'
  | 'meioPagamento'
  | 'dataPagamento'
  | 'dataExtrato'
  | 'nfDataEmissao'
  | 'observacoes';

export type FinanceiroReportGroupBy =
  | 'pendencia'
  | 'unidadeOrigem'
  | 'unidadeDestino'
  | 'nfUnidade'
  | 'meioPagamento'
  | 'situacaoNf'
  | 'dataExtrato'
  | 'dataPedido'
  | 'nenhum';

export type FinanceiroReportSortBy =
  | 'dataPedido'
  | 'dataExtrato'
  | 'cliente'
  | 'valorPedido'
  | 'saldoPendente'
  | 'numeroPedido';

type BillingReportStatusFilter =
  | 'TODOS'
  | 'CONCILIADO'
  | 'NAO_CONCILIADO'
  | 'NF_EMITIDA'
  | 'NF_PENDENTE';

const BILLING_REPORT_STATUS_LABELS: Record<BillingReportStatusFilter, string> = {
  TODOS: 'Todos os Pedidos',
  CONCILIADO: 'Somente Conciliados',
  NAO_CONCILIADO: 'Não Conciliados',
  NF_EMITIDA: 'NF Emitida',
  NF_PENDENTE: 'NF a Emitir',
};

const ORDER_PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  pix: 'PIX',
  credito: 'Crédito',
  debito: 'Débito',
  dinheiro: 'Dinheiro',
};

interface FinanceiroReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  allRows: Array<{ order: Order; record?: OrderFinancialRecord }>;
  filteredRows: Array<{ order: Order; record?: OrderFinancialRecord }>;
  orders?: Order[];
  financialRecords?: OrderFinancialRecord[];
  units: StoreUnit[];
  channels: FinancialPaymentChannel[];
  activeUnitId: string;
  initialGroupBy:
    | 'PENDENCIA'
    | 'LOJA_ORIGEM'
    | 'MEIO_PAGAMENTO'
    | 'SITUACAO_NF'
    | 'DATA_EXTRATO'
    | 'DATA_PEDIDO'
    | 'NENHUM';
  searchTerm: string;
}

const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  PENDENTE: 'Pendente',
  CONFIRMADO: 'Confirmado',
  EM_PRODUCAO: 'Em Produção',
  PRONTO: 'Pronto',
  EM_ROTA: 'Em Rota',
  ENTREGUE: 'Entregue',
  CANCELADO: 'Cancelado',
};

const FINANCEIRO_REPORT_COLUMNS: Array<TabularReportColumnDef<FinanceiroReportColumnKey>> = [
  {
    key: 'numeroPedido',
    label: 'Nº Pedido',
    shortLabel: 'Pedido',
    isDefault: true,
    kind: 'text',
    align: 'center',
    pdfWeight: 11,
    pdfMinWidthMm: 16,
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
    pdfMaxWidthMm: 50,
    excelWch: 26,
    excelMinWch: 16,
    excelMaxWch: 36,
    isFlexible: true,
  },
  {
    key: 'unidadeOrigemNome',
    label: 'Origem',
    shortLabel: 'Origem',
    isDefault: true,
    kind: 'text',
    align: 'left',
    pdfWeight: 13,
    pdfMinWidthMm: 16,
    pdfMaxWidthMm: 28,
    excelWch: 18,
    excelMinWch: 13,
    excelMaxWch: 24,
  },
  {
    key: 'unidadeDestinoNome',
    label: 'Destino',
    shortLabel: 'Destino',
    isDefault: true,
    kind: 'text',
    align: 'left',
    pdfWeight: 13,
    pdfMinWidthMm: 16,
    pdfMaxWidthMm: 28,
    excelWch: 18,
    excelMinWch: 13,
    excelMaxWch: 24,
  },
  {
    key: 'nfUnidadeNome',
    label: 'NF / Unidade',
    shortLabel: 'NF-Unidade',
    isDefault: true,
    kind: 'text',
    align: 'left',
    pdfWeight: 13,
    pdfMinWidthMm: 16,
    pdfMaxWidthMm: 28,
    excelWch: 18,
    excelMinWch: 13,
    excelMaxWch: 24,
  },
  {
    key: 'dataPedido',
    label: 'Data do Pedido',
    shortLabel: 'Data Ped.',
    isDefault: true,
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
    key: 'valorTotal',
    label: 'Valor Pedido (R$)',
    shortLabel: 'Vlr. Pedido',
    isDefault: true,
    kind: 'currency',
    align: 'right',
    pdfWeight: 12,
    pdfMinWidthMm: 17,
    pdfMaxWidthMm: 24,
    excelWch: 15,
    excelMinWch: 13,
    excelMaxWch: 20,
    summable: true,
  },
  {
    key: 'valorConciliado',
    label: 'Valor Extrato (R$)',
    shortLabel: 'Vlr. Extrato',
    isDefault: true,
    kind: 'currency',
    align: 'right',
    pdfWeight: 12,
    pdfMinWidthMm: 17,
    pdfMaxWidthMm: 24,
    excelWch: 15,
    excelMinWch: 13,
    excelMaxWch: 20,
    summable: true,
  },
  {
    key: 'saldoPendente',
    label: 'Saldo Pendente (R$)',
    shortLabel: 'Saldo Pend.',
    isDefault: true,
    kind: 'currency',
    align: 'right',
    pdfWeight: 12,
    pdfMinWidthMm: 17,
    pdfMaxWidthMm: 24,
    excelWch: 15,
    excelMinWch: 13,
    excelMaxWch: 20,
    summable: true,
  },
  {
    key: 'conciliacao',
    label: 'Conciliação',
    shortLabel: 'Conciliação',
    isDefault: true,
    kind: 'badge',
    align: 'center',
    pdfWeight: 11,
    pdfMinWidthMm: 16,
    pdfMaxWidthMm: 24,
    excelWch: 14,
    excelMinWch: 12,
    excelMaxWch: 18,
  },
  {
    key: 'nfStatus',
    label: 'Nota Fiscal',
    shortLabel: 'Nota Fiscal',
    isDefault: true,
    kind: 'badge',
    align: 'center',
    pdfWeight: 11,
    pdfMinWidthMm: 16,
    pdfMaxWidthMm: 24,
    excelWch: 15,
    excelMinWch: 12,
    excelMaxWch: 20,
  },
  {
    key: 'formaPagamentoPedido',
    label: 'Pagto Pedido',
    shortLabel: 'Pagto Ped.',
    isDefault: false,
    kind: 'text',
    align: 'center',
    pdfWeight: 11,
    pdfMinWidthMm: 15,
    pdfMaxWidthMm: 22,
    excelWch: 14,
    excelMinWch: 11,
    excelMaxWch: 18,
  },
  {
    key: 'dataEntrega',
    label: 'Data Combinada',
    shortLabel: 'Data Comb.',
    isDefault: false,
    kind: 'text',
    align: 'center',
    pdfWeight: 16,
    pdfMinWidthMm: 20,
    pdfMaxWidthMm: 34,
    excelWch: 22,
    excelMinWch: 16,
    excelMaxWch: 28,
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
    pdfMaxWidthMm: 26,
    excelWch: 15,
    excelMinWch: 12,
    excelMaxWch: 20,
  },
  {
    key: 'meioPagamento',
    label: 'Meio de Pagamento',
    shortLabel: 'Meio Pagto',
    isDefault: false,
    kind: 'text',
    align: 'left',
    pdfWeight: 15,
    pdfMinWidthMm: 18,
    pdfMaxWidthMm: 32,
    excelWch: 18,
    excelMinWch: 14,
    excelMaxWch: 26,
  },
  {
    key: 'dataPagamento',
    label: 'Data do Pagamento',
    shortLabel: 'Dt. Pagto',
    isDefault: false,
    kind: 'text',
    align: 'center',
    pdfWeight: 11,
    pdfMinWidthMm: 16,
    pdfMaxWidthMm: 22,
    excelWch: 14,
    excelMinWch: 11,
    excelMaxWch: 16,
  },
  {
    key: 'dataExtrato',
    label: 'Data do Extrato',
    shortLabel: 'Dt. Extrato',
    isDefault: false,
    kind: 'text',
    align: 'center',
    pdfWeight: 11,
    pdfMinWidthMm: 16,
    pdfMaxWidthMm: 22,
    excelWch: 14,
    excelMinWch: 11,
    excelMaxWch: 16,
  },
  {
    key: 'nfDataEmissao',
    label: 'Data Emissão NF',
    shortLabel: 'Emissão NF',
    isDefault: false,
    kind: 'text',
    align: 'center',
    pdfWeight: 11,
    pdfMinWidthMm: 16,
    pdfMaxWidthMm: 22,
    excelWch: 14,
    excelMinWch: 11,
    excelMaxWch: 16,
  },
  {
    key: 'observacoes',
    label: 'Observações',
    shortLabel: 'Observações',
    isDefault: false,
    kind: 'text',
    align: 'left',
    pdfWeight: 20,
    pdfMinWidthMm: 22,
    pdfMaxWidthMm: 50,
    excelWch: 24,
    excelMinWch: 16,
    excelMaxWch: 40,
    isFlexible: true,
  },
];

const DEFAULT_COLUMNS: FinanceiroReportColumnKey[] = FINANCEIRO_REPORT_COLUMNS.filter(
  c => c.isDefault
).map(c => c.key);

const GROUP_OPTIONS: Array<ReportSelectOption<FinanceiroReportGroupBy>> = [
  { value: 'pendencia', label: 'Pendência Financeira' },
  { value: 'unidadeOrigem', label: 'Unidade de Origem' },
  { value: 'unidadeDestino', label: 'Destino / Entrega' },
  { value: 'nfUnidade', label: 'Unidade NF (Meio Pagto)' },
  { value: 'meioPagamento', label: 'Meio de Pagamento' },
  { value: 'situacaoNf', label: 'Situação da NF' },
  { value: 'dataExtrato', label: 'Data do Extrato' },
  { value: 'dataPedido', label: 'Data do Pedido' },
  { value: 'nenhum', label: 'Sem Agrupamento' },
];

const SORT_OPTIONS: Array<ReportSelectOption<FinanceiroReportSortBy>> = [
  { value: 'dataPedido', label: 'Data do Pedido' },
  { value: 'dataExtrato', label: 'Data do Extrato' },
  { value: 'cliente', label: 'Cliente (A-Z)' },
  { value: 'valorPedido', label: 'Valor do Pedido' },
  { value: 'saldoPendente', label: 'Saldo Pendente' },
  { value: 'numeroPedido', label: 'Nº Pedido' },
];

function getDatePresets(): Array<{ label: string; start: string; end: string }> {
  const now = new Date();
  const today = toLocalDateInput(now);
  const last7Start = toLocalDateInput(
    new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6)
  );
  const last30Start = toLocalDateInput(
    new Date(now.getFullYear(), now.getMonth(), now.getDate() - 30)
  );
  const monthStart = toLocalDateInput(new Date(now.getFullYear(), now.getMonth(), 1));
  const monthEnd = toLocalDateInput(new Date(now.getFullYear(), now.getMonth() + 1, 0));
  const prevMonthStart = toLocalDateInput(
    new Date(now.getFullYear(), now.getMonth() - 1, 1)
  );
  const prevMonthEnd = toLocalDateInput(new Date(now.getFullYear(), now.getMonth(), 0));

  return [
    { label: 'Todo o período', start: '', end: '' },
    { label: 'Hoje', start: today, end: today },
    { label: 'Últimos 7 dias', start: last7Start, end: today },
    { label: 'Últimos 30 dias', start: last30Start, end: today },
    { label: 'Este mês', start: monthStart, end: monthEnd },
    { label: 'Mês anterior', start: prevMonthStart, end: prevMonthEnd },
  ];
}

function mapScreenGroup(
  g: FinanceiroReportModalProps['initialGroupBy']
): FinanceiroReportGroupBy {
  switch (g) {
    case 'PENDENCIA':
      return 'pendencia';
    case 'LOJA_ORIGEM':
      return 'unidadeOrigem';
    case 'MEIO_PAGAMENTO':
      return 'meioPagamento';
    case 'SITUACAO_NF':
      return 'situacaoNf';
    case 'DATA_EXTRATO':
      return 'dataExtrato';
    case 'DATA_PEDIDO':
      return 'dataPedido';
    default:
      return 'nenhum';
  }
}

function resolveEntriesForRecord(
  orderId: string,
  record: OrderFinancialRecord | undefined
): OrderFinancialPaymentEntry[] {
  if (record && Array.isArray(record.lancamentos) && record.lancamentos.length > 0) {
    return record.lancamentos;
  }
  if (
    record &&
    (record.meioPagamentoNome ||
      record.dataPagamento ||
      record.dataExtrato ||
      record.valorConciliado > 0)
  ) {
    return [
      {
        id: `ent-${orderId}-legacy`,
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

export const FinanceiroReportModal: React.FC<FinanceiroReportModalProps> = ({
  isOpen,
  onClose,
  allRows,
  filteredRows,
  orders: ordersProp,
  financialRecords: financialRecordsProp,
  units,
  channels,
  activeUnitId,
  initialGroupBy,
  searchTerm,
}) => {
  const [reportMode, setReportMode] = useState<FinanceiroReportMode>('FINANCEIRO');

  // Shared modal & output state
  const [format, setFormat] = useState<ReportFormat>('PDF');
  const [orientation, setOrientation] = useState<ReportOrientation>('landscape');
  const [exporting, setExporting] = useState(false);
  const [step, setStep] = useState<'config' | 'preview'>('config');
  const [previewTab, setPreviewTab] = useState<'main' | 'summary'>('main');
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null);
  const pdfBlobRef = useRef<Blob | null>(null);
  const xlsxBufferRef = useRef<Uint8Array | null>(null);

  // Mode 1: Financeiro (Lançamentos & Conciliação)
  const [scope, setScope] = useState<'filtered' | 'all'>('filtered');
  const [dateField, setDateField] = useState<'pedido' | 'extrato'>('pedido');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [unitFilter, setUnitFilter] = useState<string>('TODAS');
  const [reconciliationFilter, setReconciliationFilter] = useState<
    'TODAS' | ReconciliationStatus
  >('TODAS');
  const [nfFilter, setNfFilter] = useState<'TODAS' | InvoiceStatus>('TODAS');
  const [channelFilter, setChannelFilter] = useState<string>('TODOS');
  const [groupBy, setGroupBy] = useState<FinanceiroReportGroupBy>('pendencia');
  const [sortBy, setSortBy] = useState<FinanceiroReportSortBy>('dataPedido');
  const [sortDirection, setSortDirection] = useState<ReportSortDirection>('desc');
  const [selectedColumns, setSelectedColumns] =
    useState<FinanceiroReportColumnKey[]>(DEFAULT_COLUMNS);
  const [includeSummaryInPdf, setIncludeSummaryInPdf] = useState(true);

  // Mode 2: Faturamento por Período
  const [billingUnitId, setBillingUnitId] = useState<string>(activeUnitId);
  const [billingStatus, setBillingStatus] = useState<BillingReportStatusFilter>('TODOS');
  const [billingStartDate, setBillingStartDate] = useState<string>('');
  const [billingEndDate, setBillingEndDate] = useState<string>('');
  const [billingPreviewTab, setBillingPreviewTab] = useState<'pdf' | 'faturamento' | 'resumo'>(
    'pdf'
  );

  // Mode 3: Contas a Receber Abertas
  const [recCriterion, setRecCriterion] = useState<ReceivableFilterCriterion>('FINANCEIRO_SALDO');
  const [recSubFilter, setRecSubFilter] = useState<ReceivableSubFilter>('TODOS');
  const [recAgingFilter, setRecAgingFilter] = useState<AgingFilter>('TODOS');
  const [recDeliveryFilter, setRecDeliveryFilter] = useState<OrderDeliveryFilter>('TODOS');
  const [recUnitFilter, setRecUnitFilter] = useState<string>(
    activeUnitId !== 'all' ? activeUnitId : 'TODAS'
  );
  const [recPeriodPreset, setRecPeriodPreset] = useState<PeriodPreset>('TODOS');
  const [recStartDate, setRecStartDate] = useState<string>('');
  const [recEndDate, setRecEndDate] = useState<string>('');
  const [recSearchTerm, setRecSearchTerm] = useState<string>('');
  const [recGroupBy, setRecGroupBy] = useState<ReceivablesReportGroupBy>('unidadeOrigem');
  const [recSortBy, setRecSortBy] = useState<ReceivablesReportSortBy>('atraso');
  const [recSortDirection, setRecSortDirection] = useState<ReportSortDirection>('desc');
  const [recSelectedColumns, setRecSelectedColumns] = useState<ReceivablesReportColumnKey[]>(
    DEFAULT_RECEIVABLES_COLUMNS
  );
  const [recIncludeSummaryInPdf, setRecIncludeSummaryInPdf] = useState(true);

  const clearPreviewArtifacts = useCallback(() => {
    setPdfPreviewUrl(prev => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    pdfBlobRef.current = null;
    xlsxBufferRef.current = null;
  }, []);

  const datePresets = useMemo(() => getDatePresets(), [isOpen]);
  const todayLocalDate = toLocalDateInput();
  const hasActiveFilterDiff = filteredRows.length !== allRows.length;

  useEffect(() => {
    if (!isOpen) {
      clearPreviewArtifacts();
      setStep('config');
      return;
    }
    setReportMode('FINANCEIRO');
    setScope(hasActiveFilterDiff ? 'filtered' : 'all');
    setDateField('pedido');
    setStartDate('');
    setEndDate('');
    setUnitFilter(activeUnitId !== 'all' ? activeUnitId : 'TODAS');
    setReconciliationFilter('TODAS');
    setNfFilter('TODAS');
    setChannelFilter('TODOS');
    setGroupBy(mapScreenGroup(initialGroupBy));
    setBillingUnitId(activeUnitId);
    setBillingStatus('TODOS');
    setBillingStartDate('');
    setBillingEndDate('');
    setRecCriterion('FINANCEIRO_SALDO');
    setRecSubFilter('TODOS');
    setRecAgingFilter('TODOS');
    setRecDeliveryFilter('TODOS');
    setRecUnitFilter(activeUnitId !== 'all' ? activeUnitId : 'TODAS');
    setRecPeriodPreset('TODOS');
    setRecStartDate('');
    setRecEndDate('');
    setRecSearchTerm('');
    setRecGroupBy('unidadeOrigem');
    setStep('config');
    setPreviewTab('main');
    setBillingPreviewTab('pdf');
  }, [isOpen, hasActiveFilterDiff, activeUnitId, initialGroupBy, clearPreviewArtifacts]);

  useEffect(() => {
    return () => {
      if (pdfPreviewUrl) URL.revokeObjectURL(pdfPreviewUrl);
    };
  }, [pdfPreviewUrl]);

  const handleModeChange = (nextMode: FinanceiroReportMode) => {
    if (nextMode === reportMode) return;
    clearPreviewArtifacts();
    setStep('config');
    setReportMode(nextMode);
  };

  const unitMap = useMemo(() => new Map(units.map(u => [u.id, u])), [units]);
  const channelById = useMemo(() => new Map(channels.map(c => [c.id, c])), [channels]);
  const channelByName = useMemo(
    () => new Map(channels.map(c => [c.nome.toLowerCase(), c])),
    [channels]
  );

  const effectiveOrders = useMemo(
    () => ordersProp ?? allRows.map(r => r.order),
    [ordersProp, allRows]
  );
  const effectiveFinancialRecords = useMemo(() => {
    if (financialRecordsProp) return financialRecordsProp;
    return allRows
      .map(r => r.record)
      .filter((r): r is OrderFinancialRecord => Boolean(r));
  }, [financialRecordsProp, allRows]);

  const recordsByOrderId = useMemo(
    () => new Map(effectiveFinancialRecords.map(r => [r.pedidoId, r])),
    [effectiveFinancialRecords]
  );

  const sortedUnits = useMemo(
    () => [...units].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
    [units]
  );

  // ============================================================================
  // MODE 1: Lançamentos & Conciliação
  // ============================================================================
  const availableChannelNames = useMemo(() => {
    const names = new Set<string>();
    channels.forEach(c => {
      if (c.nome) names.add(c.nome);
    });
    allRows.forEach(({ order, record }) => {
      if (record?.meioPagamentoNome) names.add(record.meioPagamentoNome);
      resolveEntriesForRecord(order.id, record).forEach(ent => {
        if (ent.meioPagamentoNome?.trim()) names.add(ent.meioPagamentoNome.trim());
      });
    });
    return Array.from(names).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [channels, allRows]);

  const isInvalidFinDateRange = Boolean(startDate && endDate && startDate > endDate);

  const enrichedRows = useMemo(() => {
    const base = scope === 'filtered' && hasActiveFilterDiff ? filteredRows : allRows;

    return base
      .map(({ order, record }) => {
        const entries = resolveEntriesForRecord(order.id, record);
        const { entriesTotal, saldoAPagar } = computeOrderFinancialBalance(order, record, channels);
        const recStatus = getEffectiveReconciliationStatus(order, record);
        const nfStatus = getEffectiveInvoiceStatus(record);
        const valorTotal = Number(order.valorTotal || 0);
        const valorConciliado =
          entriesTotal > 0 ? entriesTotal : Number(record?.valorConciliado || 0);
        const saldoPendente =
          entriesTotal > 0 || saldoAPagar !== valorTotal
            ? saldoAPagar
            : Math.max(0, Number((valorTotal - valorConciliado).toFixed(2)));

        const unidadeOrigemId = order.unidadeOrigemId || 'sem-unidade';
        const unidadeOrigemNome = unitMap.get(unidadeOrigemId)?.nome || 'Unidade';

        const unidadeDestinoId = resolveOrderBillingUnitId(order) || unidadeOrigemId;
        const unidadeDestinoNome =
          unitMap.get(unidadeDestinoId)?.nome || unidadeOrigemNome;

        const nfUnitIds: string[] = [];
        const nfUnitNames: string[] = [];
        const seenNfUnits = new Set<string>();
        const activeEntryChannelNames: string[] = [];
        const seenChannels = new Set<string>();
        const rawStatementDates: string[] = [];
        const rawPaymentDates: string[] = [];

        for (const ent of entries) {
          const ch =
            (ent.meioPagamentoId ? channelById.get(ent.meioPagamentoId) : undefined) ||
            (ent.meioPagamentoNome
              ? channelByName.get(ent.meioPagamentoNome.toLowerCase())
              : undefined);
          if (ch?.unidadeDestinoId && !seenNfUnits.has(ch.unidadeDestinoId)) {
            seenNfUnits.add(ch.unidadeDestinoId);
            nfUnitIds.push(ch.unidadeDestinoId);
            nfUnitNames.push(unitMap.get(ch.unidadeDestinoId)?.nome || 'Unidade');
          }

          const hasActivity =
            (Number(ent.valor) || 0) > 0 ||
            Boolean((ent.dataExtrato || '').trim()) ||
            Boolean((ent.dataPagamento || '').trim()) ||
            isEntryBonificado(ent, channels);
          if (hasActivity && ent.meioPagamentoNome?.trim()) {
            const cName = ent.meioPagamentoNome.trim();
            if (!seenChannels.has(cName)) {
              seenChannels.add(cName);
              activeEntryChannelNames.push(cName);
            }
          }

          const isCash = isEntryCash(ent, channels);
          const stmtD = toLocalDateInput(
            ent.dataExtrato || (isCash ? ent.dataPagamento : '') || ''
          );
          if (stmtD) rawStatementDates.push(stmtD);
          const payD = toLocalDateInput(ent.dataPagamento || '');
          if (payD) rawPaymentDates.push(payD);
        }

        if (rawStatementDates.length === 0 && record?.dataExtrato) {
          const fallbackStmt = toLocalDateInput(record.dataExtrato);
          if (fallbackStmt) rawStatementDates.push(fallbackStmt);
        }
        if (rawPaymentDates.length === 0 && record?.dataPagamento) {
          const fallbackPay = toLocalDateInput(record.dataPagamento);
          if (fallbackPay) rawPaymentDates.push(fallbackPay);
        }

        rawStatementDates.sort((a, b) => a.localeCompare(b));
        rawPaymentDates.sort((a, b) => a.localeCompare(b));

        const dataPedidoYmd = toLocalDateInput(order.dataPedido || '');
        const dataExtratoYmd =
          rawStatementDates.length > 0 ? rawStatementDates[rawStatementDates.length - 1] : '';
        const dataPagamentoYmd =
          rawPaymentDates.length > 0 ? rawPaymentDates[rawPaymentDates.length - 1] : '';

        const meioPagamento =
          activeEntryChannelNames.length > 0
            ? activeEntryChannelNames.join(' + ')
            : record?.meioPagamentoNome?.trim() || 'Sem Meio Definido';

        const nfUnidadeNome = nfUnitNames.length > 0 ? nfUnitNames.join(' + ') : '—';

        return {
          order,
          record,
          recStatus,
          nfStatus,
          unidadeOrigemId,
          unidadeOrigemNome,
          unidadeDestinoId,
          unidadeDestinoNome,
          nfUnitIds,
          nfUnidadeNome,
          valorTotal,
          valorConciliado,
          saldoPendente,
          dataPedidoYmd,
          dataExtratoYmd,
          dataPagamentoYmd,
          meioPagamento,
          activeEntryChannelNames,
          formaPagamentoPedido:
            ORDER_PAYMENT_METHOD_LABELS[order.formaPagamento] || order.formaPagamento || '—',
        };
      })
      .filter(entry => {
        if (
          unitFilter !== 'TODAS' &&
          entry.unidadeOrigemId !== unitFilter &&
          entry.unidadeDestinoId !== unitFilter &&
          !entry.nfUnitIds.includes(unitFilter)
        ) {
          return false;
        }
        if (reconciliationFilter !== 'TODAS' && entry.recStatus !== reconciliationFilter) {
          return false;
        }
        if (nfFilter !== 'TODAS' && entry.nfStatus !== nfFilter) return false;

        if (channelFilter !== 'TODOS') {
          const matchesChannel =
            entry.meioPagamento === channelFilter ||
            entry.activeEntryChannelNames.includes(channelFilter);
          if (!matchesChannel) return false;
        }

        if (!isInvalidFinDateRange && (startDate || endDate)) {
          const refDate = dateField === 'pedido' ? entry.dataPedidoYmd : entry.dataExtratoYmd;
          if (!refDate) return false;
          if (startDate && refDate < startDate) return false;
          if (endDate && refDate > endDate) return false;
        }

        return true;
      });
  }, [
    scope,
    hasActiveFilterDiff,
    filteredRows,
    allRows,
    channels,
    unitMap,
    channelById,
    channelByName,
    unitFilter,
    reconciliationFilter,
    nfFilter,
    channelFilter,
    dateField,
    startDate,
    endDate,
    isInvalidFinDateRange,
  ]);

  const sortedRows = useMemo(() => {
    const dir = sortDirection === 'asc' ? 1 : -1;
    return [...enrichedRows].sort((a, b) => {
      if (sortBy === 'dataPedido') {
        if (a.dataPedidoYmd !== b.dataPedidoYmd) {
          return a.dataPedidoYmd.localeCompare(b.dataPedidoYmd) * dir;
        }
      } else if (sortBy === 'dataExtrato') {
        const da = a.dataExtratoYmd || (dir > 0 ? '9999-99-99' : '');
        const db = b.dataExtratoYmd || (dir > 0 ? '9999-99-99' : '');
        if (da !== db) return da.localeCompare(db) * dir;
      } else if (sortBy === 'valorPedido') {
        if (a.valorTotal !== b.valorTotal) return (a.valorTotal - b.valorTotal) * dir;
      } else if (sortBy === 'saldoPendente') {
        if (a.saldoPendente !== b.saldoPendente) {
          return (a.saldoPendente - b.saldoPendente) * dir;
        }
      } else if (sortBy === 'numeroPedido') {
        return a.order.numeroPedido.localeCompare(b.order.numeroPedido, 'pt-BR') * dir;
      }
      const cCmp = a.order.clienteNome.localeCompare(b.order.clienteNome, 'pt-BR') * dir;
      if (cCmp !== 0) return cCmp;
      return a.order.numeroPedido.localeCompare(b.order.numeroPedido, 'pt-BR');
    });
  }, [enrichedRows, sortBy, sortDirection]);

  const financeiroReportData: TabularReportData<FinanceiroReportColumnKey> | null = useMemo(() => {
    if (!isOpen || reportMode !== 'FINANCEIRO') return null;

    const selectedColDefs = selectedColumns
      .map(key => FINANCEIRO_REPORT_COLUMNS.find(c => c.key === key))
      .filter((c): c is TabularReportColumnDef<FinanceiroReportColumnKey> => Boolean(c));

    const toRow = (
      entry: (typeof sortedRows)[number]
    ): TabularReportRow<FinanceiroReportColumnKey> => ({
      key: entry.order.id,
      rowTone:
        entry.recStatus === 'CONCILIADO' && entry.nfStatus !== 'PENDENTE'
          ? 'default'
          : entry.recStatus === 'PENDENTE'
          ? 'amber'
          : 'default',
      cells: {
        numeroPedido: { text: entry.order.numeroPedido, tone: 'bold' },
        clienteNome: { text: entry.order.clienteNome, tone: 'bold' },
        unidadeOrigemNome: { text: entry.unidadeOrigemNome, tone: 'default' },
        unidadeDestinoNome: { text: entry.unidadeDestinoNome, tone: 'default' },
        nfUnidadeNome: { text: entry.nfUnidadeNome, tone: 'slate' },
        dataPedido: { text: formatDateBR(entry.order.dataPedido), tone: 'slate' },
        valorTotal: {
          text: `R$ ${formatCurrencyBR(entry.valorTotal)}`,
          numValue: entry.valorTotal,
          tone: 'bold',
        },
        valorConciliado: {
          text: `R$ ${formatCurrencyBR(entry.valorConciliado)}`,
          numValue: entry.valorConciliado,
          tone: entry.valorConciliado > 0 ? 'emerald' : 'slate',
        },
        saldoPendente: {
          text: `R$ ${formatCurrencyBR(entry.saldoPendente)}`,
          numValue: entry.saldoPendente,
          tone: entry.saldoPendente > 0 ? 'rose' : 'emerald',
        },
        conciliacao: {
          text: RECONCILIATION_STATUS_LABELS[entry.recStatus],
          tone:
            entry.recStatus === 'CONCILIADO'
              ? 'emerald'
              : entry.recStatus === 'PARCIAL'
              ? 'sky'
              : 'amber',
          badge: true,
        },
        nfStatus: {
          text: INVOICE_STATUS_LABELS[entry.nfStatus],
          tone:
            entry.nfStatus === 'EMITIDA'
              ? 'emerald'
              : entry.nfStatus === 'DISPENSADA'
              ? 'slate'
              : 'rose',
          badge: true,
        },
        formaPagamentoPedido: { text: entry.formaPagamentoPedido, tone: 'slate' },
        dataEntrega: {
          text: formatDeliveryTimeRange(
            entry.order.dataHoraEntrega,
            entry.order.dataHoraEntregaFim,
            {
              tipoEntrega: entry.order.tipoEntrega,
              turnoEntrega:
                entry.order.tipoEntrega === 'DELIVERY' ? entry.order.turnoEntrega : undefined,
            }
          ),
          tone: 'slate',
        },
        statusPedido: {
          text: ORDER_STATUS_LABELS[entry.order.status],
          tone: 'slate',
        },
        meioPagamento: { text: entry.meioPagamento, tone: 'bold' },
        dataPagamento: {
          text: entry.dataPagamentoYmd ? formatDateBR(entry.dataPagamentoYmd) : '—',
          tone: 'slate',
        },
        dataExtrato: {
          text: entry.dataExtratoYmd ? formatDateBR(entry.dataExtratoYmd) : '—',
          tone: 'slate',
        },
        nfDataEmissao: { text: formatDateBR(entry.record?.nfDataEmissao), tone: 'slate' },
        observacoes: {
          text: entry.record?.nfObservacoes || entry.record?.observacoes || '—',
          tone: 'slate',
        },
      },
    });

    const summarize = (entries: typeof sortedRows) => ({
      valorTotal: Number(entries.reduce((s, r) => s + r.valorTotal, 0).toFixed(2)),
      valorConciliado: Number(entries.reduce((s, r) => s + r.valorConciliado, 0).toFixed(2)),
      saldoPendente: Number(entries.reduce((s, r) => s + r.saldoPendente, 0).toFixed(2)),
    });

    const allTabularRows = sortedRows.map(toRow);
    const grandTotals = summarize(sortedRows);

    const groups: Array<TabularReportGroup<FinanceiroReportColumnKey>> = [];
    if (groupBy === 'nenhum') {
      groups.push({
        key: 'all',
        label: 'Todos os Lançamentos',
        rows: allTabularRows,
        subtotals: grandTotals,
      });
    } else {
      const bucket = new Map<string, { label: string; rows: typeof sortedRows }>();
      sortedRows.forEach(entry => {
        let rawKey = '';
        let label = '';
        if (groupBy === 'pendencia') {
          rawKey = getFinancialPendingGroupLabel(entry.order, entry.record);
          label = rawKey;
        } else if (groupBy === 'unidadeOrigem') {
          rawKey = entry.unidadeOrigemNome;
          label = rawKey;
        } else if (groupBy === 'unidadeDestino') {
          rawKey = entry.unidadeDestinoNome;
          label = rawKey;
        } else if (groupBy === 'nfUnidade') {
          rawKey = entry.nfUnidadeNome;
          label = rawKey === '—' ? 'Sem Unidade NF' : rawKey;
        } else if (groupBy === 'meioPagamento') {
          rawKey = entry.meioPagamento;
          label = rawKey;
        } else if (groupBy === 'situacaoNf') {
          if (entry.nfStatus === 'EMITIDA') label = 'NF Emitida';
          else if (entry.nfStatus === 'DISPENSADA') label = 'NF Dispensada';
          else if (isOrderReadyForInvoice(entry.order, entry.record)) {
            label = 'Pronto para Emitir NF';
          } else {
            label = 'Aguardando Conciliação para NF';
          }
          rawKey = label;
        } else if (groupBy === 'dataExtrato') {
          rawKey = entry.dataExtratoYmd || '9999-99-99';
          label = entry.dataExtratoYmd
            ? formatDateBR(entry.dataExtratoYmd)
            : 'Sem Data no Extrato';
        } else {
          rawKey = entry.dataPedidoYmd || '9999-99-99';
          label = entry.dataPedidoYmd
            ? formatDateBR(entry.dataPedidoYmd)
            : 'Sem Data do Pedido';
        }
        const cur = bucket.get(rawKey) || { label, rows: [] };
        cur.rows.push(entry);
        bucket.set(rawKey, cur);
      });

      Array.from(bucket.entries())
        .sort(([ka], [kb]) => {
          if (groupBy === 'pendencia') {
            const list: readonly string[] = FINANCIAL_PENDING_GROUP_ORDER;
            return list.indexOf(ka) - list.indexOf(kb);
          }
          return ka.localeCompare(kb, 'pt-BR');
        })
        .forEach(([key, entry]) => {
          const subs = summarize(entry.rows);
          groups.push({
            key,
            label: entry.label,
            headerSummary: `${entry.rows.length} lançamento(s) • Pedido: R$ ${formatCurrencyBR(
              subs.valorTotal
            )} • Extrato: R$ ${formatCurrencyBR(subs.valorConciliado)}`,
            subtotalLabel: `Subtotal — ${entry.label} (${entry.rows.length})`,
            rows: entry.rows.map(toRow),
            subtotals: subs,
          });
        });
    }

    const chBucket = new Map<
      string,
      { nome: string; count: number; valorConciliado: number }
    >();
    sortedRows.forEach(r => {
      const name = r.meioPagamento;
      const cur = chBucket.get(name) || { nome: name, count: 0, valorConciliado: 0 };
      cur.count += 1;
      cur.valorConciliado = Number((cur.valorConciliado + r.valorConciliado).toFixed(2));
      chBucket.set(name, cur);
    });

    const totalConciliadoGeral = grandTotals.valorConciliado;
    const chEntries = Array.from(chBucket.values()).sort(
      (a, b) => b.valorConciliado - a.valorConciliado || a.nome.localeCompare(b.nome, 'pt-BR')
    );

    const summaryRows: TabularReportRow[] = chEntries.map(ch => {
      const pct =
        totalConciliadoGeral > 0
          ? `${((ch.valorConciliado / totalConciliadoGeral) * 100)
              .toFixed(1)
              .replace('.', ',')}%`
          : '0,0%';
      return {
        key: ch.nome,
        cells: {
          meio: { text: ch.nome, tone: 'bold' },
          lancamentos: { text: String(ch.count), numValue: ch.count, tone: 'slate' },
          valorConciliado: {
            text: `R$ ${formatCurrencyBR(ch.valorConciliado)}`,
            numValue: ch.valorConciliado,
            tone: 'emerald',
          },
          participacao: { text: pct, tone: 'slate' },
        },
      };
    });

    const now = new Date();
    const generatedAtLabel = `${String(now.getDate()).padStart(2, '0')}/${String(
      now.getMonth() + 1
    ).padStart(2, '0')}/${now.getFullYear()} ${String(now.getHours()).padStart(
      2,
      '0'
    )}:${String(now.getMinutes()).padStart(2, '0')}`;

    const groupOpt = GROUP_OPTIONS.find(o => o.value === groupBy);
    const sortOpt = SORT_OPTIONS.find(o => o.value === sortBy);
    const unitLabel =
      unitFilter === 'TODAS' ? 'Todas as Unidades' : unitMap.get(unitFilter)?.nome || 'Unidade';
    const periodText =
      !startDate && !endDate
        ? 'Todo o período'
        : startDate && endDate
        ? startDate === endDate
          ? formatDateBR(startDate)
          : `${formatDateBR(startDate)} até ${formatDateBR(endDate)}`
        : startDate
        ? `A partir de ${formatDateBR(startDate)}`
        : `Até ${formatDateBR(endDate)}`;

    const groupPrefixMap: Record<FinanceiroReportGroupBy, string> = {
      pendencia: 'PENDÊNCIA',
      unidadeOrigem: 'ORIGEM',
      unidadeDestino: 'DESTINO',
      nfUnidade: 'NF-UNIDADE',
      meioPagamento: 'MEIO',
      situacaoNf: 'NF',
      dataExtrato: 'EXTRATO',
      dataPedido: 'PEDIDO',
      nenhum: '',
    };

    return {
      title: 'Relatório Financeiro — Lançamentos & Conciliação',
      filePrefix: 'Beju_Caramelos_Relatorio_Financeiro',
      sheetName: 'Relatorio_Financeiro',
      mainTabLabel: 'Aba 1: Relatorio_Financeiro',
      orientation,
      isGrouped: groupBy !== 'nenhum',
      groupLabel: groupOpt?.label || 'Pendência Financeira',
      groupHeaderPrefix: groupPrefixMap[groupBy],
      itemNounSingular: 'lançamento',
      itemNounPlural: 'lançamentos',
      generatedAtLabel,
      rightMeta: `${sortedRows.length} lançamento(s) • Conciliado: R$ ${formatCurrencyBR(
        grandTotals.valorConciliado
      )} • Agrupado por: ${groupOpt?.label || 'Pendência Financeira'}`,
      filterParts: [
        {
          label: dateField === 'pedido' ? 'Período (Pedido)' : 'Período (Extrato)',
          value: periodText,
        },
        { label: 'Unidade', value: unitLabel },
        {
          label: 'Conciliação',
          value:
            reconciliationFilter === 'TODAS'
              ? 'Todas'
              : RECONCILIATION_STATUS_LABELS[reconciliationFilter],
        },
        {
          label: 'NF',
          value: nfFilter === 'TODAS' ? 'Todas' : INVOICE_STATUS_LABELS[nfFilter],
        },
        {
          label: 'Meio',
          value: channelFilter === 'TODOS' ? 'Todos' : channelFilter,
        },
        {
          label: 'Ordem',
          value: `${sortOpt?.label || 'Data Pedido'} (${
            sortDirection === 'asc' ? 'Crescente' : 'Decrescente'
          })`,
        },
        ...(scope === 'filtered' && searchTerm.trim()
          ? [{ label: 'Busca', value: `"${searchTerm.trim()}"` }]
          : []),
      ],
      selectedColumns: selectedColDefs,
      rows: allTabularRows,
      groups,
      grandTotals,
      emptyMessage: 'Nenhum lançamento financeiro encontrado com os critérios selecionados.',
      includeSummaryInPdf,
      summarySheet: {
        sheetName: 'Resumo_Meios_Pagamento',
        tabLabel: 'Aba 2: Resumo_Meios_Pagamento',
        title: 'Resumo por Meio de Pagamento',
        columns: [
          { key: 'meio', label: 'Meio de Pagamento', align: 'left', kind: 'text', wch: 26 },
          {
            key: 'lancamentos',
            label: 'Lançamentos',
            align: 'center',
            kind: 'number',
            wch: 15,
            summable: true,
          },
          {
            key: 'valorConciliado',
            label: 'Valor Conciliado (R$)',
            align: 'right',
            kind: 'currency',
            wch: 22,
            summable: true,
          },
          { key: 'participacao', label: '% do Total', align: 'center', kind: 'text', wch: 14 },
        ],
        rows: summaryRows,
        totalLabel: `TOTAL CONSOLIDADO (${summaryRows.length} meio(s))`,
        totals: {
          lancamentos: sortedRows.length,
          valorConciliado: totalConciliadoGeral,
        },
        emptyMessage: 'Nenhum meio de pagamento encontrado nos critérios selecionados.',
      },
    };
  }, [
    isOpen,
    reportMode,
    selectedColumns,
    sortedRows,
    groupBy,
    sortBy,
    sortDirection,
    orientation,
    dateField,
    startDate,
    endDate,
    unitFilter,
    reconciliationFilter,
    nfFilter,
    channelFilter,
    unitMap,
    scope,
    searchTerm,
    includeSummaryInPdf,
  ]);

  // ============================================================================
  // MODE 2: Faturamento por Período (GEMINI.md Regra 8)
  // ============================================================================
  const isInvalidBillingDateRange = Boolean(
    billingStartDate && billingEndDate && billingStartDate > billingEndDate
  );

  const faturamentoData: FaturamentoReportData = useMemo(() => {
    const unitLabel =
      billingUnitId === 'all'
        ? 'Todas as Unidades'
        : unitMap.get(billingUnitId)?.nome || 'Unidade';
    const statementPeriodLabel =
      billingStartDate || billingEndDate
        ? `${billingStartDate ? formatDateBR(billingStartDate) : 'Início'} até ${
            billingEndDate ? formatDateBR(billingEndDate) : 'Hoje'
          }`
        : 'Todas as datas';
    const filterLabel = BILLING_REPORT_STATUS_LABELS[billingStatus];
    const dateFilterLabel =
      billingStartDate || billingEndDate ? 'Por Data do Extrato' : 'Todos os Períodos';

    if (!isOpen || reportMode !== 'FATURAMENTO' || isInvalidBillingDateRange) {
      return {
        unitLabel,
        filterLabel,
        dateFilterLabel,
        statementPeriodLabel,
        generatedAtLabel: new Date().toLocaleString('pt-BR'),
        groups: [],
        totalOrders: 0,
        grandTotalValor: 0,
        grandTotalRecebido: 0,
        grandTotalSaldo: 0,
        bonificadoRows: [],
        totalBonificados: 0,
        grandTotalBonificadoComercial: 0,
      };
    }

    const rows: FaturamentoReportRow[] = [];
    const bonificadoRows: FaturamentoBonificadoRow[] = [];

    for (const order of effectiveOrders) {
      if (!isOrderEligibleForFinancial(order)) continue;
      const record = recordsByOrderId.get(order.id);
      const preferredId = resolveOrderBillingUnitId(order);
      const resolvedUnit = unitMap.get(preferredId) || unitMap.get(order.unidadeOrigemId);
      const billingUnit = {
        unidadeId: resolvedUnit?.id || preferredId,
        unidadeNome: resolvedUnit?.nome || 'Unidade Não Identificada',
      };

      if (billingUnitId !== 'all' && billingUnit.unidadeId !== billingUnitId) continue;

      if (billingStatus === 'CONCILIADO') {
        if (getEffectiveReconciliationStatus(order, record) !== 'CONCILIADO') continue;
      } else if (billingStatus === 'NAO_CONCILIADO') {
        if (getEffectiveReconciliationStatus(order, record) === 'CONCILIADO') continue;
      } else if (billingStatus === 'NF_EMITIDA') {
        if (getEffectiveInvoiceStatus(record) !== 'EMITIDA') continue;
      } else if (billingStatus === 'NF_PENDENTE') {
        if (getEffectiveInvoiceStatus(record) !== 'PENDENTE') continue;
      }

      const entries = resolveEntriesForRecord(order.id, record);
      const { entriesTotal, saldoAPagar } = computeOrderFinancialBalance(order, record, channels);

      const rawStatementDates = entries
        .map(ent => {
          const isCash = isEntryCash(ent, channels);
          return toLocalDateInput(ent.dataExtrato || (isCash ? ent.dataPagamento : '') || '');
        })
        .filter(Boolean);

      if (rawStatementDates.length === 0 && record?.dataExtrato) {
        const fallbackIso = toLocalDateInput(record.dataExtrato);
        if (fallbackIso) rawStatementDates.push(fallbackIso);
      }

      const uniqueSortedDates = Array.from(new Set(rawStatementDates)).sort((a, b) =>
        a.localeCompare(b)
      );
      const dataExtratoIso =
        uniqueSortedDates.length > 0 ? uniqueSortedDates[uniqueSortedDates.length - 1] : '';

      if (isOrderPureBonified(order, record, channels)) {
        const dataPedidoIso =
          toLocalDateInput(order.dataPedido || '') ||
          toLocalDateInput(record?.dataPagamento || '');
        if (billingStartDate || billingEndDate) {
          if (!dataPedidoIso) continue;
          if (billingStartDate && dataPedidoIso < billingStartDate) continue;
          if (billingEndDate && dataPedidoIso > billingEndDate) continue;
        }
        const nfStatus = getEffectiveInvoiceStatus(record);
        const nfStatusLabel =
          nfStatus === 'EMITIDA'
            ? 'Emitida'
            : nfStatus === 'DISPENSADA'
            ? 'Dispensada'
            : 'A emitir';
        bonificadoRows.push({
          unidadeId: billingUnit.unidadeId,
          unidadeNome: billingUnit.unidadeNome,
          dataPedidoIso,
          dataPedidoLabel: dataPedidoIso ? formatDateBR(dataPedidoIso) : '—',
          numeroPedido: order.numeroPedido,
          clienteNome: order.clienteNome,
          motivoLabel: order.bonificadoMotivo
            ? getBonificadoMotivoLabel(order.bonificadoMotivo)
            : order.bonificado
            ? 'Cortesia / Bonificação'
            : 'Bonificado (legado)',
          valorComercial: getOrderBonifiedCommercialValue(order),
          nfStatus,
          nfStatusLabel,
        });
        continue;
      }

      if (billingStartDate || billingEndDate) {
        if (!dataExtratoIso) continue;
        if (billingStartDate && dataExtratoIso < billingStartDate) continue;
        if (billingEndDate && dataExtratoIso > billingEndDate) continue;
      }

      const activeChannelNames = Array.from(
        new Set(
          entries
            .filter(
              ent =>
                (Number(ent.valor) || 0) > 0 ||
                Boolean((ent.dataExtrato || '').trim()) ||
                Boolean((ent.dataPagamento || '').trim()) ||
                isEntryBonificado(ent, channels)
            )
            .map(ent => (ent.meioPagamentoNome || '').trim())
            .filter(Boolean)
        )
      );

      const formaPagamentoFinanceiro =
        activeChannelNames.length > 0
          ? activeChannelNames.join(' + ')
          : (record?.meioPagamentoNome || '').trim() || '—';

      const recStatus = getEffectiveReconciliationStatus(order, record);
      const nfStatus = getEffectiveInvoiceStatus(record);
      const formaPagamentoPedido =
        ORDER_PAYMENT_METHOD_LABELS[order.formaPagamento] || order.formaPagamento || '';
      const nfStatusLabel =
        nfStatus === 'EMITIDA'
          ? 'Emitida'
          : nfStatus === 'DISPENSADA'
          ? 'Dispensada'
          : 'A emitir';

      rows.push({
        unidadeId: billingUnit.unidadeId,
        unidadeNome: billingUnit.unidadeNome,
        dataExtratoIso,
        dataExtratoLabel:
          uniqueSortedDates.length > 0
            ? uniqueSortedDates.map(formatDateBR).join(', ')
            : '—',
        numeroPedido: order.numeroPedido,
        formaPagamentoPedido,
        dataPedidoIso: toLocalDateInput(order.dataPedido || ''),
        clienteNome: order.clienteNome,
        valor: Number(order.valorTotal || 0),
        valorRecebido: entriesTotal,
        saldoAReceber: saldoAPagar,
        formaPagamentoFinanceiro,
        conciliado: recStatus === 'CONCILIADO',
        nfStatus,
        nfStatusLabel,
      });
    }

    const grouped = groupAndSortFaturamentoRows(rows);
    bonificadoRows.sort((a, b) => {
      const unitCmp = a.unidadeNome.localeCompare(b.unidadeNome, 'pt-BR', { sensitivity: 'base' });
      if (unitCmp !== 0) return unitCmp;
      const dateCmp = (a.dataPedidoIso || '9999-99-99').localeCompare(
        b.dataPedidoIso || '9999-99-99'
      );
      if (dateCmp !== 0) return dateCmp;
      return a.numeroPedido.localeCompare(b.numeroPedido, 'pt-BR', {
        numeric: true,
        sensitivity: 'base',
      });
    });
    const grandTotalBonificadoComercial = Number(
      bonificadoRows.reduce((sum, r) => sum + r.valorComercial, 0).toFixed(2)
    );

    return {
      unitLabel,
      filterLabel,
      dateFilterLabel,
      statementPeriodLabel,
      generatedAtLabel: new Date().toLocaleString('pt-BR'),
      ...grouped,
      bonificadoRows,
      totalBonificados: bonificadoRows.length,
      grandTotalBonificadoComercial,
    };
  }, [
    isOpen,
    reportMode,
    isInvalidBillingDateRange,
    billingUnitId,
    billingStatus,
    billingStartDate,
    billingEndDate,
    effectiveOrders,
    recordsByOrderId,
    unitMap,
    channels,
  ]);

  // ============================================================================
  // MODE 3: Contas a Receber Abertas (compartilhado via receivablesReportBuilder)
  // ============================================================================
  const applyRecPeriodPreset = (preset: PeriodPreset) => {
    setRecPeriodPreset(preset);
    if (preset === 'TODOS') {
      setRecStartDate('');
      setRecEndDate('');
      return;
    }
    const today = new Date();
    const todayStr = toLocalDateInput(today);
    if (preset === 'MES_ATUAL') {
      const monthStart = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(
        2,
        '0'
      )}-01`;
      setRecStartDate(monthStart);
      setRecEndDate(todayStr);
      return;
    }
    if (preset === 'ULTIMOS_30_DIAS') {
      const past = new Date(today);
      past.setDate(past.getDate() - 30);
      setRecStartDate(toLocalDateInput(past));
      setRecEndDate(todayStr);
    }
  };

  const baseReceivables = useMemo(() => {
    if (!isOpen || reportMode !== 'CONTAS_RECEBER') return [];
    return buildOpenReceivables({
      orders: effectiveOrders,
      units,
      financialRecords: effectiveFinancialRecords,
      financialChannels: channels,
      criterion: recCriterion,
    });
  }, [isOpen, reportMode, effectiveOrders, units, effectiveFinancialRecords, channels, recCriterion]);

  const isInvalidRecDateRange = Boolean(recStartDate && recEndDate && recStartDate > recEndDate);

  const sortedReceivables = useMemo(
    () =>
      filterAndSortReceivables({
        baseReceivables,
        unitFilter: recUnitFilter,
        subFilter: recSubFilter,
        agingFilter: recAgingFilter,
        orderDeliveryFilter: recDeliveryFilter,
        startDate: recStartDate,
        endDate: recEndDate,
        isInvalidDateRange: isInvalidRecDateRange,
        searchTerm: recSearchTerm,
        sortBy: recSortBy,
        sortDirection: recSortDirection,
      }),
    [
      baseReceivables,
      recUnitFilter,
      recSubFilter,
      recAgingFilter,
      recDeliveryFilter,
      recStartDate,
      recEndDate,
      isInvalidRecDateRange,
      recSearchTerm,
      recSortBy,
      recSortDirection,
    ]
  );

  const receivablesReportData: TabularReportData<ReceivablesReportColumnKey> | null = useMemo(() => {
    if (!isOpen || reportMode !== 'CONTAS_RECEBER') return null;
    return buildReceivablesTabularReportData({
      sortedItems: sortedReceivables,
      selectedColumns: recSelectedColumns,
      groupBy: recGroupBy,
      sortBy: recSortBy,
      sortDirection: recSortDirection,
      criterion: recCriterion,
      unitFilter: recUnitFilter,
      units,
      subFilter: recSubFilter,
      agingFilter: recAgingFilter,
      orderDeliveryFilter: recDeliveryFilter,
      startDate: recStartDate,
      endDate: recEndDate,
      searchTerm: recSearchTerm,
      orientation,
      includeSummaryInPdf: recIncludeSummaryInPdf,
    });
  }, [
    isOpen,
    reportMode,
    sortedReceivables,
    recSelectedColumns,
    recGroupBy,
    recSortBy,
    recSortDirection,
    recCriterion,
    recUnitFilter,
    units,
    recSubFilter,
    recAgingFilter,
    recDeliveryFilter,
    recStartDate,
    recEndDate,
    recSearchTerm,
    orientation,
    recIncludeSummaryInPdf,
  ]);

  // ============================================================================
  // Preview & Download handlers (dispatch by reportMode)
  // ============================================================================
  const handleOpenPreview = async () => {
    if (exporting) return;

    if (reportMode === 'FATURAMENTO') {
      if (isInvalidBillingDateRange) return;
      setExporting(true);
      clearPreviewArtifacts();
      try {
        if (format === 'PDF') {
          const { buildFaturamentoPdfBlob } = await import('../utils/faturamentoReportPdf');
          const blob = buildFaturamentoPdfBlob(faturamentoData);
          pdfBlobRef.current = blob;
          setPdfPreviewUrl(URL.createObjectURL(blob));
          setBillingPreviewTab('pdf');
        } else {
          setBillingPreviewTab('faturamento');
        }
        setStep('preview');
      } finally {
        setExporting(false);
      }
      return;
    }

    const activeTabularData =
      reportMode === 'CONTAS_RECEBER' ? receivablesReportData : financeiroReportData;
    const colsCount =
      reportMode === 'CONTAS_RECEBER' ? recSelectedColumns.length : selectedColumns.length;
    const badRange =
      reportMode === 'CONTAS_RECEBER' ? isInvalidRecDateRange : isInvalidFinDateRange;
    if (!activeTabularData || colsCount === 0 || badRange) return;

    setExporting(true);
    clearPreviewArtifacts();
    try {
      if (format === 'PDF') {
        const { buildTabularReportPdfBlob } = await import('../utils/tabularReportPdf');
        const blob = await buildTabularReportPdfBlob(activeTabularData);
        pdfBlobRef.current = blob;
        setPdfPreviewUrl(URL.createObjectURL(blob));
      } else {
        const { buildTabularReportXlsxBuffer } = await import('../utils/tabularReportExcel');
        const buffer = buildTabularReportXlsxBuffer(activeTabularData);
        xlsxBufferRef.current = buffer;
        setPreviewTab('main');
      }
      setStep('preview');
    } finally {
      setExporting(false);
    }
  };

  const handleBackToConfig = () => {
    clearPreviewArtifacts();
    setStep('config');
  };

  const handleConfirmDownload = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      if (reportMode === 'FATURAMENTO') {
        if (format === 'PDF') {
          if (pdfBlobRef.current) {
            const { downloadFaturamentoPdfBlob } = await import('../utils/faturamentoReportPdf');
            downloadFaturamentoPdfBlob(pdfBlobRef.current);
          } else {
            const { exportFaturamentoPdf } = await import('../utils/faturamentoReportPdf');
            exportFaturamentoPdf(faturamentoData);
          }
        } else {
          const { exportFaturamentoStyledExcel } = await import('../utils/faturamentoReportExcel');
          exportFaturamentoStyledExcel(faturamentoData);
        }
        onClose();
        return;
      }

      const activeTabularData =
        reportMode === 'CONTAS_RECEBER' ? receivablesReportData : financeiroReportData;
      if (!activeTabularData) return;

      if (format === 'PDF' && pdfBlobRef.current) {
        const { downloadTabularReportPdfBlob } = await import('../utils/tabularReportPdf');
        downloadTabularReportPdfBlob(pdfBlobRef.current, activeTabularData.filePrefix);
      } else if (format === 'XLSX' && xlsxBufferRef.current) {
        const { downloadTabularReportExcelBuffer } = await import('../utils/tabularReportExcel');
        downloadTabularReportExcelBuffer(xlsxBufferRef.current, activeTabularData.filePrefix);
      }
      onClose();
    } finally {
      setExporting(false);
    }
  };

  // ============================================================================
  // KPIs per mode
  // ============================================================================
  const kpis: ReportKpiItem[] = useMemo(() => {
    if (reportMode === 'FATURAMENTO') {
      return [
        {
          label: 'Pedidos Faturamento',
          value: faturamentoData.totalOrders,
          subtext: `${faturamentoData.groups.length} unidade(s)${
            faturamentoData.totalBonificados > 0
              ? ` • ${faturamentoData.totalBonificados} bonif.`
              : ''
          }`,
          tone: 'neutral',
        },
        {
          label: 'Valor Total',
          value: `R$ ${formatCurrencyBR(faturamentoData.grandTotalValor)}`,
          tone: 'emerald',
        },
        {
          label: 'Valor Recebido',
          value: `R$ ${formatCurrencyBR(faturamentoData.grandTotalRecebido)}`,
          tone: 'neutral',
        },
        {
          label: 'Saldo a Receber',
          value: `R$ ${formatCurrencyBR(faturamentoData.grandTotalSaldo)}`,
          subtext:
            faturamentoData.grandTotalSaldo > 0.009 ? 'Com saldo em aberto' : '100% recebido',
          tone: 'emerald',
          subtextTone: faturamentoData.grandTotalSaldo > 0.009 ? 'rose' : 'default',
        },
      ];
    }

    if (reportMode === 'CONTAS_RECEBER') {
      return computeReceivablesKpis(sortedReceivables, recCriterion);
    }

    const totalPedidos = sortedRows.reduce((s, r) => s + r.valorTotal, 0);
    const totalConciliado = sortedRows.reduce((s, r) => s + r.valorConciliado, 0);
    const totalSaldo = sortedRows.reduce((s, r) => s + r.saldoPendente, 0);
    return [
      {
        label: 'Lançamentos',
        value: sortedRows.length,
        subtext:
          groupBy !== 'nenhum' && financeiroReportData
            ? `${financeiroReportData.groups.length} grupo(s)`
            : undefined,
        tone: 'neutral',
      },
      {
        label: 'Valor Pedidos',
        value: `R$ ${formatCurrencyBR(totalPedidos)}`,
        tone: 'emerald',
      },
      {
        label: 'Valor Extrato',
        value: `R$ ${formatCurrencyBR(totalConciliado)}`,
        tone: 'neutral',
      },
      {
        label: 'Saldo Pendente',
        value: `R$ ${formatCurrencyBR(totalSaldo)}`,
        subtext: totalSaldo > 0 ? 'A conciliar / receber' : '100% conciliado',
        tone: 'emerald',
        subtextTone: totalSaldo > 0 ? 'rose' : 'default',
      },
    ];
  }, [
    reportMode,
    faturamentoData,
    sortedReceivables,
    recCriterion,
    sortedRows,
    groupBy,
    financeiroReportData,
  ]);

  const canPreview =
    reportMode === 'FATURAMENTO'
      ? !isInvalidBillingDateRange
      : reportMode === 'CONTAS_RECEBER'
      ? sortedReceivables.length > 0 &&
        recSelectedColumns.length > 0 &&
        !isInvalidRecDateRange
      : selectedColumns.length > 0 && !isInvalidFinDateRange;

  const modalSubtitle =
    reportMode === 'FATURAMENTO'
      ? 'Relatório de Faturamento por Período • Agrupado por Unidade e Conciliação'
      : reportMode === 'CONTAS_RECEBER'
      ? 'Contas a Receber Abertas • Saldo Financeiro (padrão) ou Situação Pedido'
      : 'Lançamentos & Conciliação • Origem, Destino, NF-Unidade e Meios de Pagamento';

  const hasClearableFinFilters = Boolean(
    startDate ||
      endDate ||
      unitFilter !== 'TODAS' ||
      reconciliationFilter !== 'TODAS' ||
      nfFilter !== 'TODAS' ||
      channelFilter !== 'TODOS'
  );

  const handleClearFinFilters = () => {
    setStartDate('');
    setEndDate('');
    setUnitFilter('TODAS');
    setReconciliationFilter('TODAS');
    setNfFilter('TODAS');
    setChannelFilter('TODOS');
  };

  const hasClearableRecFilters =
    recSubFilter !== 'TODOS' ||
    recAgingFilter !== 'TODOS' ||
    recDeliveryFilter !== 'TODOS' ||
    recUnitFilter !== 'TODAS' ||
    recPeriodPreset !== 'TODOS' ||
    Boolean(recStartDate) ||
    Boolean(recEndDate) ||
    Boolean(recSearchTerm.trim());

  const handleClearRecFilters = () => {
    setRecSubFilter('TODOS');
    setRecAgingFilter('TODOS');
    setRecDeliveryFilter('TODOS');
    setRecUnitFilter('TODAS');
    applyRecPeriodPreset('TODOS');
    setRecSearchTerm('');
  };

  const hasClearableBillingFilters =
    billingUnitId !== 'all' ||
    billingStatus !== 'TODOS' ||
    Boolean(billingStartDate) ||
    Boolean(billingEndDate);

  const handleClearBillingFilters = () => {
    setBillingUnitId('all');
    setBillingStatus('TODOS');
    setBillingStartDate('');
    setBillingEndDate('');
  };

  // ============================================================================
  // Faturamento preview tables (Aba 1 & Aba 2)
  // ============================================================================
  const renderFaturamentoTablePreview = () => (
    <div className="bg-white border border-slate-300 rounded-xl shadow-sm overflow-hidden">
      <div className="px-4 py-3 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-sm font-extrabold tracking-tight">
            BEJU CARAMELOS — RELATÓRIO DE FATURAMENTO
          </div>
          <div className="text-[11px] text-slate-300">
            Agrupado por Unidade e Conciliação • Classificado por Data do Extrato
          </div>
        </div>
        <span className="text-[10px] font-mono text-slate-300">
          {faturamentoData.totalOrders} ped. • Emitido em {faturamentoData.generatedAtLabel}
        </span>
      </div>

      <div className="px-3 py-1.5 bg-blue-50 border-b border-blue-200 text-[10px] text-blue-900 font-semibold flex flex-wrap items-center gap-x-2 gap-y-0.5 break-words">
        <span>
          Unidade: <strong>{faturamentoData.unitLabel}</strong>
        </span>
        <span>•</span>
        <span>
          Situação: <strong>{faturamentoData.filterLabel}</strong>
        </span>
        <span>•</span>
        <span>
          Período: <strong>{faturamentoData.dateFilterLabel}</strong>
        </span>
        <span>•</span>
        <span>
          Extrato: <strong>{faturamentoData.statementPeriodLabel}</strong>
        </span>
      </div>

      <div className="overflow-x-auto max-w-full max-h-[54vh]">
        <table className="w-full min-w-[780px] text-left border-collapse text-[11px]">
          <thead className="sticky top-0 z-10 bg-emerald-700 text-white text-[10px] font-bold">
            <tr>
              <th className="py-2 px-2 text-center border border-emerald-800">Data Extrato</th>
              <th className="py-2 px-2 text-center border border-emerald-800">Pedido</th>
              <th className="py-2 px-2 text-left border border-emerald-800">Cliente</th>
              <th className="py-2 px-2 text-right border border-emerald-800">Valor</th>
              <th className="py-2 px-2 text-right border border-emerald-800">Valor Recebido</th>
              <th className="py-2 px-2 text-right border border-emerald-800">Saldo a Receber</th>
              <th className="py-2 px-2 text-center border border-emerald-800">
                Forma de Pagamento
              </th>
              <th className="py-2 px-2 text-center border border-emerald-800">Nota Fiscal</th>
            </tr>
          </thead>
          <tbody>
            {faturamentoData.groups.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-8 text-center text-slate-500 italic">
                  Nenhum pedido encontrado para os filtros do Relatório de Faturamento.
                </td>
              </tr>
            ) : (
              faturamentoData.groups.map(group => (
                <React.Fragment key={`prev-${group.unidadeId}-${group.unidadeNome}`}>
                  <tr className="bg-emerald-100 text-emerald-950 font-bold text-[11px]">
                    <td colSpan={8} className="py-1.5 px-2.5 border border-emerald-200">
                      UNIDADE: {group.unidadeNome.toUpperCase()} ({group.rows.length} pedido(s))
                    </td>
                  </tr>
                  {group.subgroups.map(sg => {
                    const isSubConc = sg.key === 'CONCILIADO';
                    return (
                      <React.Fragment
                        key={`prev-${group.unidadeId}-${group.unidadeNome}-${sg.key}`}
                      >
                        <tr
                          className={
                            isSubConc
                              ? 'bg-emerald-50 text-emerald-800 font-bold text-[10.5px]'
                              : 'bg-amber-50 text-amber-800 font-bold text-[10.5px]'
                          }
                        >
                          <td colSpan={8} className="py-1 px-3 border border-slate-200">
                            {sg.label.toUpperCase()} ({sg.rows.length} pedido(s))
                          </td>
                        </tr>
                        {sg.rows.map((row, rIdx) => {
                          const hasOpen = Number(row.saldoAReceber) > 0.009;
                          const recVal = Number(row.valorRecebido) || 0;
                          const nfLabel =
                            row.nfStatusLabel ||
                            (row.nfStatus === 'EMITIDA'
                              ? 'Emitida'
                              : row.nfStatus === 'DISPENSADA'
                              ? 'Dispensada'
                              : 'A emitir');
                          return (
                            <tr
                              key={`${row.numeroPedido}-${rIdx}`}
                              className={rIdx % 2 === 0 ? 'bg-white' : 'bg-slate-50'}
                            >
                              <td className="py-1.5 px-2 text-center font-mono text-slate-700 border border-slate-200 whitespace-nowrap">
                                {row.dataExtratoLabel || '—'}
                              </td>
                              <td className="py-1.5 px-2 text-center font-mono font-bold text-slate-900 border border-slate-200 whitespace-nowrap">
                                {formatPedidoWithPaymentMethod(
                                  row.numeroPedido,
                                  row.formaPagamentoPedido
                                )}
                              </td>
                              <td className="py-1.5 px-2 text-slate-900 border border-slate-200">
                                {row.clienteNome}
                              </td>
                              <td className="py-1.5 px-2 text-right font-mono font-bold text-slate-900 border border-slate-200 whitespace-nowrap">
                                R$ {formatCurrencyBR(row.valor)}
                              </td>
                              <td
                                className={`py-1.5 px-2 text-right font-mono border border-slate-200 whitespace-nowrap ${
                                  recVal > 0 ? 'font-bold text-emerald-700' : 'text-slate-500'
                                }`}
                              >
                                R$ {formatCurrencyBR(recVal)}
                              </td>
                              <td
                                className={`py-1.5 px-2 text-right font-mono border border-slate-200 whitespace-nowrap ${
                                  hasOpen ? 'bg-rose-50 font-bold text-rose-700' : 'text-emerald-700'
                                }`}
                              >
                                R$ {formatCurrencyBR(row.saldoAReceber)}
                              </td>
                              <td className="py-1.5 px-2 text-center font-semibold text-slate-700 border border-slate-200 whitespace-nowrap">
                                {row.formaPagamentoFinanceiro || '—'}
                              </td>
                              <td className="py-1.5 px-2 text-center border border-slate-200 whitespace-nowrap">
                                <span
                                  className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                    INVOICE_STATUS_BADGES[row.nfStatus]
                                  }`}
                                >
                                  {nfLabel}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                        <tr
                          className={
                            isSubConc
                              ? 'bg-emerald-50/70 text-emerald-950 font-bold text-[10.5px]'
                              : 'bg-amber-100/70 text-amber-900 font-bold text-[10.5px]'
                          }
                        >
                          <td colSpan={3} className="py-1.5 px-2.5 border border-slate-200">
                            Subtotal {sg.label} ({sg.rows.length} pedido(s))
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono border border-slate-200 whitespace-nowrap">
                            R$ {formatCurrencyBR(sg.totalValor)}
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono border border-slate-200 whitespace-nowrap">
                            R$ {formatCurrencyBR(sg.totalRecebido)}
                          </td>
                          <td
                            className={`py-1.5 px-2 text-right font-mono border border-slate-200 whitespace-nowrap ${
                              sg.totalSaldo > 0.009 ? 'text-rose-700' : ''
                            }`}
                          >
                            R$ {formatCurrencyBR(sg.totalSaldo)}
                          </td>
                          <td colSpan={2} className="py-1.5 px-2 border border-slate-200" />
                        </tr>
                      </React.Fragment>
                    );
                  })}
                  <tr className="bg-emerald-100 text-emerald-950 font-bold text-[11px]">
                    <td colSpan={3} className="py-1.5 px-2.5 border border-emerald-200">
                      Subtotal Unidade — {group.unidadeNome} ({group.rows.length} pedido(s))
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono border border-emerald-200 whitespace-nowrap">
                      R$ {formatCurrencyBR(group.totalValor)}
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono border border-emerald-200 whitespace-nowrap">
                      R$ {formatCurrencyBR(group.totalRecebido)}
                    </td>
                    <td
                      className={`py-1.5 px-2 text-right font-mono border border-emerald-200 whitespace-nowrap ${
                        group.totalSaldo > 0.009 ? 'text-rose-700' : ''
                      }`}
                    >
                      R$ {formatCurrencyBR(group.totalSaldo)}
                    </td>
                    <td colSpan={2} className="py-1.5 px-2 border border-emerald-200" />
                  </tr>
                </React.Fragment>
              ))
            )}
          </tbody>
          <tfoot>
            <tr className="bg-emerald-800 text-white font-bold text-[11px]">
              <td colSpan={3} className="py-2 px-2.5 border border-emerald-900">
                TOTAL GERAL ({faturamentoData.totalOrders} ped. • {faturamentoData.groups.length}{' '}
                unid.)
              </td>
              <td className="py-2 px-2 text-right font-mono border border-emerald-900 whitespace-nowrap">
                R$ {formatCurrencyBR(faturamentoData.grandTotalValor)}
              </td>
              <td className="py-2 px-2 text-right font-mono border border-emerald-900 whitespace-nowrap">
                R$ {formatCurrencyBR(faturamentoData.grandTotalRecebido)}
              </td>
              <td className="py-2 px-2 text-right font-mono border border-emerald-900 whitespace-nowrap">
                R$ {formatCurrencyBR(faturamentoData.grandTotalSaldo)}
              </td>
              <td colSpan={2} className="py-2 px-2 border border-emerald-900" />
            </tr>
          </tfoot>
        </table>
      </div>

      {faturamentoData.bonificadoRows.length > 0 && (
        <div className="border-t border-purple-200 bg-white">
          <div className="px-3 py-2 bg-purple-800 text-white flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono font-bold uppercase tracking-wider">
            <span className="inline-flex items-center gap-1.5 min-w-0">
              <Gift className="w-3.5 h-3.5 shrink-0" />
              Pedidos Bonificados (Cortesias — fora do faturamento)
            </span>
            <span className="shrink-0">
              {faturamentoData.totalBonificados} ped. • R${' '}
              {formatCurrencyBR(faturamentoData.grandTotalBonificadoComercial)}
            </span>
          </div>
          <div className="overflow-x-auto max-w-full">
            <table className="w-full text-left border-collapse text-[11px]">
              <thead className="bg-purple-100 text-purple-900 font-bold text-[10px] uppercase">
                <tr>
                  <th className="py-1.5 px-2 border border-purple-200 text-center">Data Pedido</th>
                  <th className="py-1.5 px-2 border border-purple-200">Unidade</th>
                  <th className="py-1.5 px-2 border border-purple-200 text-center">Pedido</th>
                  <th className="py-1.5 px-2 border border-purple-200">Cliente</th>
                  <th className="py-1.5 px-2 border border-purple-200">Motivo</th>
                  <th className="py-1.5 px-2 border border-purple-200 text-right">
                    Valor Comercial
                  </th>
                  <th className="py-1.5 px-2 border border-purple-200 text-center">Nota Fiscal</th>
                </tr>
              </thead>
              <tbody>
                {faturamentoData.bonificadoRows.map((bRow, bIdx) => (
                  <tr
                    key={`prev-bonif-${bRow.unidadeId}-${bRow.numeroPedido}-${bIdx}`}
                    className={bIdx % 2 === 0 ? 'bg-white' : 'bg-purple-50/50'}
                  >
                    <td className="py-1.5 px-2 border border-purple-200 text-center font-mono whitespace-nowrap">
                      {bRow.dataPedidoLabel || '—'}
                    </td>
                    <td className="py-1.5 px-2 border border-purple-200 font-semibold text-slate-800">
                      {bRow.unidadeNome}
                    </td>
                    <td className="py-1.5 px-2 border border-purple-200 text-center font-mono font-bold text-slate-900 whitespace-nowrap">
                      {bRow.numeroPedido}
                    </td>
                    <td className="py-1.5 px-2 border border-purple-200 text-slate-700">
                      {bRow.clienteNome}
                    </td>
                    <td className="py-1.5 px-2 border border-purple-200 text-purple-800 font-medium">
                      {bRow.motivoLabel}
                    </td>
                    <td className="py-1.5 px-2 border border-purple-200 text-right font-mono font-bold text-purple-900 whitespace-nowrap">
                      R$ {formatCurrencyBR(bRow.valorComercial)}
                    </td>
                    <td className="py-1.5 px-2 border border-purple-200 text-center whitespace-nowrap">
                      {bRow.nfStatusLabel}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-purple-100 text-purple-900 font-bold text-[11px]">
                  <td colSpan={5} className="py-1.5 px-2.5 border border-purple-200">
                    TOTAL DE BONIFICAÇÕES ({faturamentoData.totalBonificados} pedido(s) — fora do
                    faturamento)
                  </td>
                  <td className="py-1.5 px-2 border border-purple-200 text-right font-mono whitespace-nowrap">
                    R$ {formatCurrencyBR(faturamentoData.grandTotalBonificadoComercial)}
                  </td>
                  <td className="py-1.5 px-2 border border-purple-200 text-center text-[10px]">
                    R$ 0,00 faturado
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}
    </div>
  );

  const renderFaturamentoResumoPreview = () => {
    const totalConcCount = faturamentoData.groups.reduce(
      (s, g) => s + (g.subgroups.find(sg => sg.key === 'CONCILIADO')?.rows.length || 0),
      0
    );
    const totalNonConcCount = faturamentoData.groups.reduce(
      (s, g) => s + (g.subgroups.find(sg => sg.key === 'NAO_CONCILIADO')?.rows.length || 0),
      0
    );

    return (
      <div className="bg-white border border-slate-300 rounded-xl shadow-sm overflow-hidden">
        <div className="px-4 py-3 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-sm font-extrabold tracking-tight">
              BEJU CARAMELOS — RESUMO POR UNIDADE
            </div>
            <div className="text-[11px] text-slate-300">
              Consolidado de Faturamento, Conciliação e Saldo a Receber
            </div>
          </div>
          <span className="text-[10px] font-mono text-slate-300">
            {faturamentoData.groups.length} unidade(s) • Emitido em{' '}
            {faturamentoData.generatedAtLabel}
          </span>
        </div>
        <div className="overflow-x-auto max-w-full max-h-[54vh]">
          <table className="w-full min-w-[620px] text-left border-collapse text-[11px]">
            <thead className="sticky top-0 z-10 bg-emerald-700 text-white text-[10px] font-bold">
              <tr>
                <th className="py-2 px-2.5 text-left border border-emerald-800">Unidade</th>
                <th className="py-2 px-2 text-center border border-emerald-800">Pedidos</th>
                <th className="py-2 px-2 text-center border border-emerald-800">Conciliados</th>
                <th className="py-2 px-2 text-center border border-emerald-800">
                  Não Conciliados
                </th>
                <th className="py-2 px-2 text-right border border-emerald-800">Valor Total</th>
                <th className="py-2 px-2 text-right border border-emerald-800">Valor Recebido</th>
                <th className="py-2 px-2.5 text-right border border-emerald-800">
                  Saldo a Receber
                </th>
              </tr>
            </thead>
            <tbody>
              {faturamentoData.groups.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500 italic">
                    Nenhuma unidade encontrada nos filtros selecionados.
                  </td>
                </tr>
              ) : (
                faturamentoData.groups.map((group, idx) => {
                  const cCount =
                    group.subgroups.find(sg => sg.key === 'CONCILIADO')?.rows.length || 0;
                  const ncCount =
                    group.subgroups.find(sg => sg.key === 'NAO_CONCILIADO')?.rows.length || 0;
                  return (
                    <tr
                      key={`sum-${group.unidadeId}-${group.unidadeNome}`}
                      className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50'}
                    >
                      <td className="py-1.5 px-2.5 font-bold text-slate-900 border border-slate-200">
                        {group.unidadeNome}
                      </td>
                      <td className="py-1.5 px-2 text-center font-mono text-slate-700 border border-slate-200">
                        {group.rows.length}
                      </td>
                      <td className="py-1.5 px-2 text-center font-mono font-bold text-emerald-700 border border-slate-200">
                        {cCount}
                      </td>
                      <td className="py-1.5 px-2 text-center font-mono font-bold text-amber-700 border border-slate-200">
                        {ncCount}
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono font-bold text-slate-900 border border-slate-200 whitespace-nowrap">
                        R$ {formatCurrencyBR(group.totalValor)}
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono font-bold text-emerald-700 border border-slate-200 whitespace-nowrap">
                        R$ {formatCurrencyBR(group.totalRecebido)}
                      </td>
                      <td
                        className={`py-1.5 px-2.5 text-right font-mono font-bold border border-slate-200 whitespace-nowrap ${
                          group.totalSaldo > 0.009 ? 'text-rose-700 bg-rose-50' : 'text-emerald-700'
                        }`}
                      >
                        R$ {formatCurrencyBR(group.totalSaldo)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            <tfoot>
              <tr className="bg-emerald-800 text-white font-bold text-[11px]">
                <td className="py-2 px-2.5 border border-emerald-900">
                  TOTAL GERAL ({faturamentoData.groups.length} unid.)
                </td>
                <td className="py-2 px-2 text-center font-mono border border-emerald-900">
                  {faturamentoData.totalOrders}
                </td>
                <td className="py-2 px-2 text-center font-mono border border-emerald-900">
                  {totalConcCount}
                </td>
                <td className="py-2 px-2 text-center font-mono border border-emerald-900">
                  {totalNonConcCount}
                </td>
                <td className="py-2 px-2 text-right font-mono border border-emerald-900 whitespace-nowrap">
                  R$ {formatCurrencyBR(faturamentoData.grandTotalValor)}
                </td>
                <td className="py-2 px-2 text-right font-mono border border-emerald-900 whitespace-nowrap">
                  R$ {formatCurrencyBR(faturamentoData.grandTotalRecebido)}
                </td>
                <td className="py-2 px-2.5 text-right font-mono border border-emerald-900 whitespace-nowrap">
                  R$ {formatCurrencyBR(faturamentoData.grandTotalSaldo)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    );
  };

  const activeTabularData =
    reportMode === 'CONTAS_RECEBER' ? receivablesReportData : financeiroReportData;

  return (
    <ReportModalShell
      isOpen={isOpen}
      onClose={onClose}
      step={step}
      title="Relatório Financeiro"
      configSubtitle={modalSubtitle}
      format={format}
      orientation={reportMode === 'FATURAMENTO' ? 'landscape' : orientation}
      busy={exporting}
      canPreview={canPreview}
      kpis={kpis}
      onOpenPreview={() => void handleOpenPreview()}
      onBackToConfig={handleBackToConfig}
      onConfirmDownload={() => void handleConfirmDownload()}
    >
      {step === 'preview' ? (
        reportMode === 'FATURAMENTO' ? (
          <div className="space-y-3">
            <div className="inline-flex flex-wrap rounded-lg border border-slate-300 bg-slate-100 p-0.5 gap-0.5">
              {format === 'PDF' && pdfPreviewUrl && (
                <button
                  type="button"
                  onClick={() => setBillingPreviewTab('pdf')}
                  className={`px-3 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                    billingPreviewTab === 'pdf'
                      ? 'bg-white text-rose-700 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  PDF (A4 Paisagem)
                </button>
              )}
              <button
                type="button"
                onClick={() => setBillingPreviewTab('faturamento')}
                className={`px-3 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                  billingPreviewTab === 'faturamento'
                    ? 'bg-white text-emerald-800 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Tabela / Aba 1: Relatorio_Faturamento
              </button>
              <button
                type="button"
                onClick={() => setBillingPreviewTab('resumo')}
                className={`px-3 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                  billingPreviewTab === 'resumo'
                    ? 'bg-white text-emerald-800 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Aba 2: Resumo_Unidades
              </button>
            </div>

            {format === 'PDF' && billingPreviewTab === 'pdf' && pdfPreviewUrl ? (
              <ReportPdfPreviewFrame
                pdfUrl={pdfPreviewUrl}
                iframeTitle="Prévia do Relatório de Faturamento PDF"
                fallbackContent={renderFaturamentoTablePreview()}
              />
            ) : billingPreviewTab === 'resumo' ? (
              renderFaturamentoResumoPreview()
            ) : (
              renderFaturamentoTablePreview()
            )}
          </div>
        ) : activeTabularData ? (
          format === 'PDF' && pdfPreviewUrl ? (
            <ReportPdfPreviewFrame
              pdfUrl={pdfPreviewUrl}
              iframeTitle="Prévia do Relatório Financeiro PDF"
              fallbackContent={
                <TabularReportPreviewTable
                  data={activeTabularData}
                  format={format}
                  activeTab={previewTab}
                  onTabChange={setPreviewTab}
                />
              }
            />
          ) : (
            <TabularReportPreviewTable
              data={activeTabularData}
              format={format}
              activeTab={previewTab}
              onTabChange={setPreviewTab}
            />
          )
        ) : null
      ) : (
        <div className="space-y-3 min-w-0">
          {/* 0. Seletor do Tipo de Relatório */}
          <div className="bg-white border border-slate-200 rounded-xl p-2.5 space-y-1.5 min-w-0">
            <span className="block text-[10px] font-mono font-bold uppercase tracking-wider text-slate-500">
              Tipo de Relatório
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => handleModeChange('FINANCEIRO')}
                className={`flex items-start gap-2 px-3 py-2 rounded-lg border text-left transition-all cursor-pointer min-w-0 ${
                  reportMode === 'FINANCEIRO'
                    ? 'bg-emerald-50 border-emerald-500 text-emerald-950 shadow-2xs'
                    : 'bg-slate-50/60 border-slate-200 text-slate-700 hover:bg-slate-100/70'
                }`}
              >
                <Receipt
                  className={`w-4 h-4 mt-0.5 shrink-0 ${
                    reportMode === 'FINANCEIRO' ? 'text-emerald-700' : 'text-slate-400'
                  }`}
                />
                <div className="min-w-0">
                  <div className="text-[11px] font-bold truncate">Lançamentos &amp; Conciliação</div>
                  <div className="text-[10px] opacity-80 leading-snug">
                    Origem, Destino, NF-Unidade e meios
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleModeChange('FATURAMENTO')}
                className={`flex items-start gap-2 px-3 py-2 rounded-lg border text-left transition-all cursor-pointer min-w-0 ${
                  reportMode === 'FATURAMENTO'
                    ? 'bg-emerald-50 border-emerald-500 text-emerald-950 shadow-2xs'
                    : 'bg-slate-50/60 border-slate-200 text-slate-700 hover:bg-slate-100/70'
                }`}
              >
                <Landmark
                  className={`w-4 h-4 mt-0.5 shrink-0 ${
                    reportMode === 'FATURAMENTO' ? 'text-emerald-700' : 'text-slate-400'
                  }`}
                />
                <div className="min-w-0">
                  <div className="text-[11px] font-bold truncate">Faturamento por Período</div>
                  <div className="text-[10px] opacity-80 leading-snug">
                    Agrupado por Unidade, Conciliação e NF
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleModeChange('CONTAS_RECEBER')}
                className={`flex items-start gap-2 px-3 py-2 rounded-lg border text-left transition-all cursor-pointer min-w-0 ${
                  reportMode === 'CONTAS_RECEBER'
                    ? 'bg-emerald-50 border-emerald-500 text-emerald-950 shadow-2xs'
                    : 'bg-slate-50/60 border-slate-200 text-slate-700 hover:bg-slate-100/70'
                }`}
              >
                <Wallet
                  className={`w-4 h-4 mt-0.5 shrink-0 ${
                    reportMode === 'CONTAS_RECEBER' ? 'text-amber-700' : 'text-slate-400'
                  }`}
                />
                <div className="min-w-0">
                  <div className="text-[11px] font-bold truncate">Contas a Receber Abertas</div>
                  <div className="text-[10px] opacity-80 leading-snug">
                    Saldo em aberto, Destino e vencimentos
                  </div>
                </div>
              </button>
            </div>
          </div>

          {/* 1. Formato + Orientação A4 */}
          {reportMode === 'FATURAMENTO' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 min-w-0">
              <div className="bg-white border border-slate-200 rounded-xl p-2.5 space-y-1.5 min-w-0">
                <span className="block text-[10px] font-mono font-bold uppercase tracking-wider text-slate-500">
                  Formato do Arquivo
                </span>
                <div className="grid grid-cols-2 gap-1 bg-slate-100 p-1 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setFormat('PDF')}
                    className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md text-left transition-all cursor-pointer ${
                      format === 'PDF'
                        ? 'bg-white text-rose-700 shadow-2xs ring-1 ring-rose-200 font-bold'
                        : 'text-slate-600 hover:text-slate-900 font-semibold'
                    }`}
                  >
                    <FileText
                      className={`w-3.5 h-3.5 shrink-0 ${
                        format === 'PDF' ? 'text-rose-600' : 'text-slate-400'
                      }`}
                    />
                    <span className="text-[11px] truncate">PDF — A4</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormat('XLSX')}
                    className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md text-left transition-all cursor-pointer ${
                      format === 'XLSX'
                        ? 'bg-white text-emerald-800 shadow-2xs ring-1 ring-emerald-200 font-bold'
                        : 'text-slate-600 hover:text-slate-900 font-semibold'
                    }`}
                  >
                    <FileSpreadsheet
                      className={`w-3.5 h-3.5 shrink-0 ${
                        format === 'XLSX' ? 'text-emerald-600' : 'text-slate-400'
                      }`}
                    />
                    <span className="text-[11px] truncate">XLSX — Excel + Somas</span>
                  </button>
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-2.5 space-y-1 min-w-0 flex flex-col justify-center">
                <span className="block text-[10px] font-mono font-bold uppercase tracking-wider text-slate-500">
                  Layout Oficial de Faturamento
                </span>
                <p className="text-[11px] font-semibold text-slate-700 leading-snug">
                  A4 Paisagem • Agrupado por Unidade e Conciliação • Nº Pedido com Forma de
                  Pagamento e Bonificados separados.
                </p>
              </div>
            </div>
          ) : (
            <ReportOutputStrip
              format={format}
              onFormatChange={setFormat}
              orientation={orientation}
              onOrientationChange={setOrientation}
              selectedColumnsCount={
                reportMode === 'CONTAS_RECEBER'
                  ? recSelectedColumns.length
                  : selectedColumns.length
              }
            />
          )}

          {/* 2. Filtros e Organização por Modo */}
          {reportMode === 'FINANCEIRO' && (
            <>
              <ReportFiltersCard
                hasClearableFilters={hasClearableFinFilters}
                onClearFilters={handleClearFinFilters}
                showScopeToggle={hasActiveFilterDiff}
                scopeLabel="Base de lançamentos"
                scopeSummary={
                  searchTerm.trim() ? `Busca ativa: "${searchTerm.trim()}"` : undefined
                }
                scope={scope}
                filteredCount={filteredRows.length}
                totalCount={allRows.length}
                onScopeChange={setScope}
              >
                <div className="space-y-2 min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-800">
                      <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span>Período</span>
                    </div>
                    <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5">
                      <button
                        type="button"
                        onClick={() => setDateField('pedido')}
                        className={`px-2 py-0.5 rounded-md text-[10px] font-semibold cursor-pointer ${
                          dateField === 'pedido'
                            ? 'bg-white text-slate-900 shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Data do Pedido
                      </button>
                      <button
                        type="button"
                        onClick={() => setDateField('extrato')}
                        className={`px-2 py-0.5 rounded-md text-[10px] font-semibold cursor-pointer ${
                          dateField === 'extrato'
                            ? 'bg-white text-slate-900 shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Data do Extrato
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {datePresets.map(preset => {
                      const isActive = startDate === preset.start && endDate === preset.end;
                      return (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => {
                            setStartDate(preset.start);
                            setEndDate(preset.end);
                          }}
                          className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer ${
                            isActive
                              ? 'bg-brand-600 text-white border-brand-600 shadow-2xs'
                              : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-2 gap-2 min-w-0">
                    <div className="min-w-0">
                      <span className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                        {dateField === 'pedido' ? 'De (Pedido)' : 'De (Extrato)'}
                      </span>
                      <input
                        type="date"
                        value={startDate}
                        onChange={e => setStartDate(e.target.value)}
                        aria-label="Data inicial do relatório financeiro"
                        className="w-full min-w-0 max-w-full h-9 bg-white border border-slate-300 rounded-lg px-2 sm:px-2.5 font-mono text-xs text-slate-800 focus:outline-none focus:border-brand-500"
                      />
                    </div>
                    <div className="min-w-0">
                      <span className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                        {dateField === 'pedido' ? 'Até (Pedido)' : 'Até (Extrato)'}
                      </span>
                      <input
                        type="date"
                        value={endDate}
                        onChange={e => setEndDate(e.target.value)}
                        aria-label="Data final do relatório financeiro"
                        className="w-full min-w-0 max-w-full h-9 bg-white border border-slate-300 rounded-lg px-2 sm:px-2.5 font-mono text-xs text-slate-800 focus:outline-none focus:border-brand-500"
                      />
                    </div>
                  </div>

                  {isInvalidFinDateRange && (
                    <p className="text-[11px] font-semibold text-rose-600">
                      A data inicial não pode ser maior que a data final.
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2.5 border-t border-slate-100 min-w-0">
                  <div className="min-w-0">
                    <span className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                      Unidade (Origem / Destino / NF)
                    </span>
                    <div className="relative flex items-center h-9 bg-white border border-slate-300 rounded-lg pl-3 pr-8 overflow-hidden">
                      <select
                        aria-label="Filtrar por unidade"
                        value={unitFilter}
                        onChange={e => setUnitFilter(e.target.value)}
                        className="w-full min-w-0 truncate appearance-none bg-transparent py-1 text-xs leading-normal font-semibold text-slate-800 outline-none cursor-pointer"
                      >
                        <option value="TODAS">Todas as Unidades</option>
                        {sortedUnits.map(u => (
                          <option key={u.id} value={u.id}>
                            {u.nome}
                          </option>
                        ))}
                      </select>
                      <ChevronDown
                        className="w-4 h-4 text-slate-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2"
                        aria-hidden="true"
                      />
                    </div>
                  </div>

                  <div className="min-w-0">
                    <span className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                      Meio de Pagamento
                    </span>
                    <div className="relative flex items-center h-9 bg-white border border-slate-300 rounded-lg pl-3 pr-8 overflow-hidden">
                      <select
                        aria-label="Filtrar por meio de pagamento"
                        value={channelFilter}
                        onChange={e => setChannelFilter(e.target.value)}
                        className="w-full min-w-0 truncate appearance-none bg-transparent py-1 text-xs leading-normal font-semibold text-slate-800 outline-none cursor-pointer"
                      >
                        <option value="TODOS">Todos os Meios</option>
                        {availableChannelNames.map(ch => (
                          <option key={ch} value={ch}>
                            {ch}
                          </option>
                        ))}
                        <option value="Sem Meio Definido">Sem Meio Definido</option>
                      </select>
                      <ChevronDown
                        className="w-4 h-4 text-slate-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2"
                        aria-hidden="true"
                      />
                    </div>
                  </div>

                  <div className="min-w-0">
                    <span className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                      Conciliação
                    </span>
                    <div className="relative flex items-center h-9 bg-white border border-slate-300 rounded-lg pl-3 pr-8 overflow-hidden">
                      <select
                        aria-label="Filtrar por conciliação"
                        value={reconciliationFilter}
                        onChange={e =>
                          setReconciliationFilter(
                            e.target.value as 'TODAS' | ReconciliationStatus
                          )
                        }
                        className="w-full min-w-0 truncate appearance-none bg-transparent py-1 text-xs leading-normal font-semibold text-slate-800 outline-none cursor-pointer"
                      >
                        <option value="TODAS">Todas</option>
                        <option value="CONCILIADO">Conciliado</option>
                        <option value="PARCIAL">Parcial</option>
                        <option value="PENDENTE">Pendente</option>
                      </select>
                      <ChevronDown
                        className="w-4 h-4 text-slate-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2"
                        aria-hidden="true"
                      />
                    </div>
                  </div>

                  <div className="min-w-0">
                    <span className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                      Nota Fiscal
                    </span>
                    <div className="relative flex items-center h-9 bg-white border border-slate-300 rounded-lg pl-3 pr-8 overflow-hidden">
                      <select
                        aria-label="Filtrar por nota fiscal"
                        value={nfFilter}
                        onChange={e => setNfFilter(e.target.value as 'TODAS' | InvoiceStatus)}
                        className="w-full min-w-0 truncate appearance-none bg-transparent py-1 text-xs leading-normal font-semibold text-slate-800 outline-none cursor-pointer"
                      >
                        <option value="TODAS">Todas</option>
                        <option value="EMITIDA">NF Emitida</option>
                        <option value="PENDENTE">A emitir</option>
                        <option value="DISPENSADA">NF Dispensada</option>
                      </select>
                      <ChevronDown
                        className="w-4 h-4 text-slate-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2"
                        aria-hidden="true"
                      />
                    </div>
                  </div>
                </div>
              </ReportFiltersCard>

              <ReportOrganizationCard
                groupBy={groupBy}
                onGroupByChange={val => setGroupBy(val)}
                groupOptions={GROUP_OPTIONS}
                sortBy={sortBy}
                onSortByChange={val => setSortBy(val)}
                sortOptions={SORT_OPTIONS}
                sortDirection={sortDirection}
                onToggleSortDirection={() =>
                  setSortDirection(prev => (prev === 'asc' ? 'desc' : 'asc'))
                }
                columns={FINANCEIRO_REPORT_COLUMNS}
                defaultColumns={DEFAULT_COLUMNS}
                selectedColumns={selectedColumns}
                onSelectedColumnsChange={setSelectedColumns}
                optionalColumnsTitle="Colunas Adicionais (Datas, Pagamento e NF)"
                extraOption={
                  format === 'PDF' ? (
                    <label className="flex items-center gap-2 text-[11px] font-semibold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={includeSummaryInPdf}
                        onChange={e => setIncludeSummaryInPdf(e.target.checked)}
                        className="rounded border-slate-300 text-brand-600 focus:ring-brand-500 cursor-pointer"
                      />
                      <span>
                        Incluir tabela de Resumo por Meio de Pagamento ao final do PDF
                      </span>
                    </label>
                  ) : undefined
                }
              />
            </>
          )}

          {reportMode === 'FATURAMENTO' && (
            <>
              <ReportFiltersCard
                hasClearableFilters={hasClearableBillingFilters}
                onClearFilters={handleClearBillingFilters}
                showScopeToggle={false}
              >
                <div className="space-y-2 min-w-0">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-800">
                    <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span>Período do Extrato (bonificados filtrados por Data do Pedido)</span>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {datePresets.map(preset => {
                      const isActive =
                        billingStartDate === preset.start && billingEndDate === preset.end;
                      return (
                        <button
                          key={`fat-${preset.label}`}
                          type="button"
                          onClick={() => {
                            setBillingStartDate(preset.start);
                            setBillingEndDate(preset.end);
                          }}
                          className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer ${
                            isActive
                              ? 'bg-brand-600 text-white border-brand-600 shadow-2xs'
                              : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-2 gap-2 min-w-0">
                    <div className="min-w-0">
                      <span className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                        De (Extrato)
                      </span>
                      <input
                        type="date"
                        max={todayLocalDate}
                        value={billingStartDate}
                        onChange={e => setBillingStartDate(e.target.value)}
                        aria-label="Data inicial do extrato de faturamento"
                        className="w-full min-w-0 max-w-full h-9 bg-white border border-slate-300 rounded-lg px-2 sm:px-2.5 font-mono text-xs text-slate-800 focus:outline-none focus:border-brand-500"
                      />
                    </div>
                    <div className="min-w-0">
                      <span className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                        Até (Extrato)
                      </span>
                      <input
                        type="date"
                        max={todayLocalDate}
                        value={billingEndDate}
                        onChange={e => setBillingEndDate(e.target.value)}
                        aria-label="Data final do extrato de faturamento"
                        className="w-full min-w-0 max-w-full h-9 bg-white border border-slate-300 rounded-lg px-2 sm:px-2.5 font-mono text-xs text-slate-800 focus:outline-none focus:border-brand-500"
                      />
                    </div>
                  </div>

                  {isInvalidBillingDateRange && (
                    <p className="text-[11px] font-semibold text-rose-600">
                      A data inicial do extrato não pode ser maior que a data final.
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2.5 border-t border-slate-100 min-w-0">
                  <div className="min-w-0">
                    <span className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                      Unidade (Faturamento / Entrega)
                    </span>
                    <div className="relative flex items-center h-9 bg-white border border-slate-300 rounded-lg pl-3 pr-8 overflow-hidden">
                      <select
                        aria-label="Filtrar faturamento por unidade"
                        value={billingUnitId}
                        onChange={e => setBillingUnitId(e.target.value)}
                        className="w-full min-w-0 truncate appearance-none bg-transparent py-1 text-xs leading-normal font-semibold text-slate-800 outline-none cursor-pointer"
                      >
                        <option value="all">Todas as Unidades</option>
                        {sortedUnits.map(unit => (
                          <option key={unit.id} value={unit.id}>
                            {unit.nome}
                          </option>
                        ))}
                      </select>
                      <ChevronDown
                        className="w-4 h-4 text-slate-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2"
                        aria-hidden="true"
                      />
                    </div>
                  </div>

                  <div className="min-w-0">
                    <span className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                      Situação
                    </span>
                    <div className="relative flex items-center h-9 bg-white border border-slate-300 rounded-lg pl-3 pr-8 overflow-hidden">
                      <select
                        aria-label="Filtrar faturamento por situação"
                        value={billingStatus}
                        onChange={e =>
                          setBillingStatus(e.target.value as BillingReportStatusFilter)
                        }
                        className="w-full min-w-0 truncate appearance-none bg-transparent py-1 text-xs leading-normal font-semibold text-slate-800 outline-none cursor-pointer"
                      >
                        {Object.entries(BILLING_REPORT_STATUS_LABELS).map(([k, label]) => (
                          <option key={k} value={k}>
                            {label}
                          </option>
                        ))}
                      </select>
                      <ChevronDown
                        className="w-4 h-4 text-slate-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2"
                        aria-hidden="true"
                      />
                    </div>
                  </div>
                </div>
              </ReportFiltersCard>

              {/* Resumo rápido por Unidade antes de pré-visualizar */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
                  <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-600">
                    Prévia por Unidade ({faturamentoData.groups.length} unid. •{' '}
                    {faturamentoData.totalOrders} ped.)
                  </span>
                  <span className="text-[10px] font-mono text-slate-500">
                    Ordem: Data do Extrato
                  </span>
                </div>
                {faturamentoData.groups.length === 0 ? (
                  <div className="py-5 text-center text-xs text-slate-400">
                    Nenhum pedido encontrado para os filtros selecionados.
                  </div>
                ) : (
                  <div className="max-h-44 overflow-y-auto overflow-x-auto max-w-full">
                    <table className="w-full text-left border-collapse text-[11px]">
                      <thead className="sticky top-0 bg-emerald-50 border-b border-emerald-200 text-[10px] font-mono uppercase text-emerald-900">
                        <tr>
                          <th className="py-1.5 px-2.5 font-bold">Unidade</th>
                          <th className="py-1.5 px-2 text-center font-bold">Ped.</th>
                          <th className="py-1.5 px-2 text-right font-bold">Valor</th>
                          <th className="py-1.5 px-2 text-right font-bold">Recebido</th>
                          <th className="py-1.5 px-2.5 text-right font-bold">Saldo</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {faturamentoData.groups.map(group => (
                          <tr
                            key={`cfg-${group.unidadeId}-${group.unidadeNome}`}
                            className="bg-white"
                          >
                            <td className="py-1.5 px-2.5 font-bold text-slate-900">
                              {group.unidadeNome}
                            </td>
                            <td className="py-1.5 px-2 text-center font-mono font-bold text-slate-700">
                              {group.rows.length}
                            </td>
                            <td className="py-1.5 px-2 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                              R$ {formatCurrencyBR(group.totalValor)}
                            </td>
                            <td className="py-1.5 px-2 text-right font-mono font-bold text-emerald-700 whitespace-nowrap">
                              R$ {formatCurrencyBR(group.totalRecebido)}
                            </td>
                            <td
                              className={`py-1.5 px-2.5 text-right font-mono font-bold whitespace-nowrap ${
                                group.totalSaldo > 0.009 ? 'text-rose-600' : 'text-emerald-700'
                              }`}
                            >
                              R$ {formatCurrencyBR(group.totalSaldo)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}

          {reportMode === 'CONTAS_RECEBER' && (
            <>
              <ReportFiltersCard
                hasClearableFilters={hasClearableRecFilters}
                onClearFilters={handleClearRecFilters}
                showScopeToggle={false}
                scope="all"
                filteredCount={sortedReceivables.length}
                totalCount={baseReceivables.length}
                onScopeChange={() => {}}
              >
                <div className="space-y-1.5 pb-2.5 border-b border-slate-100 min-w-0">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-800">
                    <Wallet className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    <span>Critério de Contas Abertas</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setRecCriterion('FINANCEIRO_SALDO')}
                      className={`px-3 py-2 rounded-lg border text-left transition-all cursor-pointer min-w-0 ${
                        recCriterion === 'FINANCEIRO_SALDO'
                          ? 'bg-emerald-50 border-emerald-500 text-emerald-950 shadow-2xs'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <div className="text-[11px] font-bold">Saldo a Pagar (Financeiro)</div>
                      <div className="text-[10px] opacity-80">
                        Pedidos com saldo devedor &gt; R$ 0,00 nos lançamentos do Financeiro
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setRecCriterion('PEDIDO_STATUS')}
                      className={`px-3 py-2 rounded-lg border text-left transition-all cursor-pointer min-w-0 ${
                        recCriterion === 'PEDIDO_STATUS'
                          ? 'bg-emerald-50 border-emerald-500 text-emerald-950 shadow-2xs'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <div className="text-[11px] font-bold">
                        Situação do Pagamento (Editar Pedido)
                      </div>
                      <div className="text-[10px] opacity-80">
                        Pedidos marcados como Pendente ou Sinal na tela do pedido
                      </div>
                    </button>
                  </div>
                </div>

                <div className="space-y-2 min-w-0">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-800">
                    <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span>Período (Data Combinada / Entrega)</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {([
                      { id: 'TODOS', label: 'Todo o período' },
                      { id: 'MES_ATUAL', label: 'Mês atual' },
                      { id: 'ULTIMOS_30_DIAS', label: 'Últimos 30 dias' },
                      { id: 'PERSONALIZADO', label: 'Personalizado' },
                    ] as const).map(p => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => applyRecPeriodPreset(p.id)}
                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer ${
                          recPeriodPreset === p.id
                            ? 'bg-brand-600 text-white border-brand-600 shadow-2xs'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                  {recPeriodPreset === 'PERSONALIZADO' && (
                    <div className="grid grid-cols-2 gap-2 min-w-0">
                      <div className="min-w-0">
                        <span className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                          De
                        </span>
                        <input
                          type="date"
                          value={recStartDate}
                          onChange={e => setRecStartDate(e.target.value)}
                          aria-label="Data inicial de entrega"
                          className="w-full min-w-0 max-w-full h-9 bg-white border border-slate-300 rounded-lg px-2 sm:px-2.5 font-mono text-xs text-slate-800 focus:outline-none focus:border-brand-500"
                        />
                      </div>
                      <div className="min-w-0">
                        <span className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                          Até
                        </span>
                        <input
                          type="date"
                          value={recEndDate}
                          onChange={e => setRecEndDate(e.target.value)}
                          aria-label="Data final de entrega"
                          className="w-full min-w-0 max-w-full h-9 bg-white border border-slate-300 rounded-lg px-2 sm:px-2.5 font-mono text-xs text-slate-800 focus:outline-none focus:border-brand-500"
                        />
                      </div>
                    </div>
                  )}
                  {isInvalidRecDateRange && (
                    <p className="text-[11px] font-semibold text-rose-600">
                      A data inicial não pode ser maior que a data final.
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2.5 border-t border-slate-100 min-w-0">
                  <div className="min-w-0">
                    <span className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                      Unidade (Origem ou Destino)
                    </span>
                    <div className="relative flex items-center h-9 bg-white border border-slate-300 rounded-lg pl-3 pr-8 overflow-hidden">
                      <select
                        aria-label="Filtrar contas a receber por unidade"
                        value={recUnitFilter}
                        onChange={e => setRecUnitFilter(e.target.value)}
                        className="w-full min-w-0 truncate appearance-none bg-transparent py-1 text-xs leading-normal font-semibold text-slate-800 outline-none cursor-pointer"
                      >
                        <option value="TODAS">Todas as Unidades</option>
                        {units
                          .filter(u => u.ativo)
                          .map(u => (
                            <option key={u.id} value={u.id}>
                              {u.nome}
                            </option>
                          ))}
                      </select>
                      <ChevronDown className="w-4 h-4 text-slate-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                    </div>
                  </div>

                  <div className="min-w-0">
                    <span className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                      Situação em Aberto
                    </span>
                    <div className="relative flex items-center h-9 bg-white border border-slate-300 rounded-lg pl-3 pr-8 overflow-hidden">
                      <select
                        aria-label="Filtrar contas a receber por situação"
                        value={recSubFilter}
                        onChange={e => setRecSubFilter(e.target.value as ReceivableSubFilter)}
                        className="w-full min-w-0 truncate appearance-none bg-transparent py-1 text-xs leading-normal font-semibold text-slate-800 outline-none cursor-pointer"
                      >
                        <option value="TODOS">Todos em Aberto</option>
                        <option value="PENDENTE">
                          {recCriterion === 'FINANCEIRO_SALDO'
                            ? 'Sem Extrato / Zero Pago'
                            : 'Pendente'}
                        </option>
                        <option value="SINAL">
                          {recCriterion === 'FINANCEIRO_SALDO'
                            ? 'Parcial (Com Lançamento)'
                            : 'Sinal (Parcial)'}
                        </option>
                      </select>
                      <ChevronDown className="w-4 h-4 text-slate-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                    </div>
                  </div>

                  <div className="min-w-0">
                    <span className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                      Vencimento / Atraso
                    </span>
                    <div className="relative flex items-center h-9 bg-white border border-slate-300 rounded-lg pl-3 pr-8 overflow-hidden">
                      <select
                        aria-label="Filtrar por vencimento"
                        value={recAgingFilter}
                        onChange={e => setRecAgingFilter(e.target.value as AgingFilter)}
                        className="w-full min-w-0 truncate appearance-none bg-transparent py-1 text-xs leading-normal font-semibold text-slate-800 outline-none cursor-pointer"
                      >
                        <option value="TODOS">Todos os Vencimentos</option>
                        <option value="VENCIDOS">Somente Vencidos (Em Atraso)</option>
                        <option value="HOJE">Vence Hoje</option>
                        <option value="A_VENCER">A Vencer</option>
                      </select>
                      <ChevronDown className="w-4 h-4 text-slate-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                    </div>
                  </div>

                  <div className="min-w-0">
                    <span className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                      Entrega do Pedido
                    </span>
                    <div className="relative flex items-center h-9 bg-white border border-slate-300 rounded-lg pl-3 pr-8 overflow-hidden">
                      <select
                        aria-label="Filtrar por status de entrega"
                        value={recDeliveryFilter}
                        onChange={e =>
                          setRecDeliveryFilter(e.target.value as OrderDeliveryFilter)
                        }
                        className="w-full min-w-0 truncate appearance-none bg-transparent py-1 text-xs leading-normal font-semibold text-slate-800 outline-none cursor-pointer"
                      >
                        <option value="TODOS">Todos os Status</option>
                        <option value="ENTREGUES">Já Entregues</option>
                        <option value="NAO_ENTREGUES">Ainda Não Entregues</option>
                      </select>
                      <ChevronDown className="w-4 h-4 text-slate-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                    </div>
                  </div>

                  <div className="sm:col-span-2 min-w-0">
                    <SearchInput
                      value={recSearchTerm}
                      onChange={setRecSearchTerm}
                      placeholder="Buscar cliente, nº pedido ou telefone..."
                    />
                  </div>
                </div>
              </ReportFiltersCard>

              <ReportOrganizationCard
                groupBy={recGroupBy}
                onGroupByChange={val => setRecGroupBy(val)}
                groupOptions={RECEIVABLES_GROUP_OPTIONS}
                sortBy={recSortBy}
                onSortByChange={val => setRecSortBy(val)}
                sortOptions={RECEIVABLES_SORT_OPTIONS}
                sortDirection={recSortDirection}
                onToggleSortDirection={() =>
                  setRecSortDirection(prev => (prev === 'asc' ? 'desc' : 'asc'))
                }
                columns={RECEIVABLES_REPORT_COLUMNS}
                defaultColumns={DEFAULT_RECEIVABLES_COLUMNS}
                selectedColumns={recSelectedColumns}
                onSelectedColumnsChange={setRecSelectedColumns}
                optionalColumnsTitle="Colunas Adicionais (Origem, NF-Unidade, Status, Datas, Conciliação e NF)"
                extraOption={
                  format === 'PDF' ? (
                    <label className="flex items-center gap-2 text-[11px] font-semibold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={recIncludeSummaryInPdf}
                        onChange={e => setRecIncludeSummaryInPdf(e.target.checked)}
                        className="rounded border-slate-300 text-brand-600 focus:ring-brand-500 cursor-pointer"
                      />
                      <span>Incluir tabela de Resumo por Unidade de Origem ao final do PDF</span>
                    </label>
                  ) : undefined
                }
              />
            </>
          )}
        </div>
      )}
    </ReportModalShell>
  );
};
