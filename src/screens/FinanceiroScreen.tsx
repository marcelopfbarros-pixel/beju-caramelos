import React, { useEffect, useMemo, useRef, useState } from 'react';
import { normalizeSearchText } from '../utils/textSearch';
import {
  FinancialPaymentCategory,
  FinancialPaymentChannel,
  InvoiceStatus,
  Order,
  OrderFinancialPaymentEntry,
  OrderFinancialRecord,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  Product,
  StoreUnit,
  UserProfile,
} from '../types';
import { HybridFilterSort } from '../components/HybridFilterSort';
import { ColumnFilterSortHeader } from '../components/ColumnFilterSortHeader';
import { CurrencyInput, formatCurrencyBR } from '../components/CurrencyInput';
import { PrintReportHeader } from '../components/PrintReportHeader';
import { SearchInput } from '../components/SearchInput';
import { FinanceiroReportModal } from '../components/FinanceiroReportModal';
import { ConciliacaoTab } from '../components/ConciliacaoTab';
import { ViewModeToggle } from '../components/ViewModeToggle';
import { useExpandedGroups } from '../hooks/useExpandedGroups';
import { formatDeliveryTimeRange } from '../utils/deliveryTimeRange';
import {
  getEffectivePaymentStatus,
  getOrderPaidAmount,
} from '../utils/paymentStatus';
import {
  FINANCIAL_CATEGORY_LABELS,
  FINANCIAL_PENDING_GROUP_ORDER,
  INVOICE_STATUS_BADGES,
  INVOICE_STATUS_LABELS,
  RECONCILIATION_STATUS_BADGES,
  RECONCILIATION_STATUS_LABELS,
  computeConciliatedTotals,
  computeFinancialSummary,
  deriveReconciliationState,
  formatDateBR,
  getEffectiveInvoiceStatus,
  getEffectiveReconciliationStatus,
  getEntryMissingDateWarning,
  getFinancialPendingGroupLabel,
  isEntryBonificado,
  isEntryCash,
  isEntryInvoiceExempt,
  isFutureDateInput,
  isOrderEligibleForFinancial,
  isOrderOperationallyReadyForInvoice,
  isOrderPaidAndAwaitingStatement,
  isOrderReadyForInvoice,
  toLocalDateInput,
} from '../utils/financialReconciliation';
import {
  FaturamentoBonificadoRow,
  FaturamentoReportData,
  FaturamentoReportRow,
  formatPedidoWithPaymentMethod,
  groupAndSortFaturamentoRows,
  resolveOrderBillingUnitId,
} from '../utils/faturamentoReportData';
import {
  getBonificadoMotivoLabel,
  getOrderBonifiedCommercialValue,
  isOrderPureBonified,
} from '../utils/bonificacao';
import { isReplenishmentOrder } from '../utils/orderStatusStyles';
import { getUnitColorScheme } from '../utils/unitColors';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CreditCard,
  Download,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  FileText,
  Filter,
  Gift,
  Landmark,
  Layers,
  Plus,
  Printer,
  Receipt,
  RotateCcw,
  Save,
  Store,
  Trash2,
  Truck,
  X,
} from 'lucide-react';

interface FinanceiroScreenProps {
  orders: Order[];
  products: Product[];
  units: StoreUnit[];
  activeUnitId: string;
  financialChannels: FinancialPaymentChannel[];
  financialRecords: OrderFinancialRecord[];
  userProfile: UserProfile;
  onSaveFinancialRecord: (
    record: OrderFinancialRecord,
    orderPaymentSync?: { statusPagamento: PaymentStatus; valorPago: number }
  ) => Promise<void> | void;
  onSaveFinancialChannel: (
    channel: FinancialPaymentChannel
  ) => Promise<FinancialPaymentChannel | void> | void;
  onDeleteFinancialChannel?: (channelId: string) => Promise<void> | void;
  onOpenOrderInPedidos?: (order: Order, openEditModal?: boolean) => void;
  onVerifyPin?: (pin: string) => Promise<boolean>;
}

type FinancialStatusFilter =
  | 'PENDENTES_GERAL'
  | 'PRONTOS_PARA_NF'
  | 'PENDENTE_CONCILIACAO'
  | 'PENDENTE_NF'
  | 'CONCLUIDOS'
  | 'TODOS';

type FinancialDateFilter = 'TODOS' | 'MES_ATUAL' | 'ULTIMOS_30_DIAS' | 'ULTIMOS_7_DIAS';

type FinancialPaymentStatusFilter = 'TODOS' | 'PAGO' | 'NAO_PAGO' | 'SINAL';

type FinancialSortBy =
  | 'DATA_PEDIDO_ASC'
  | 'DATA_PEDIDO_DESC'
  | 'PRIORIDADE_NF'
  | 'DATA_EXTRATO_DESC'
  | 'DATA_EXTRATO_ASC'
  | 'VALOR_DESC'
  | 'VALOR_ASC'
  | 'SALDO_DESC'
  | 'CLIENTE_ASC'
  | 'CLIENTE_DESC'
  | 'PAGAMENTO_ASC'
  | 'PAGAMENTO_DESC'
  | 'CONCILIADO_ASC'
  | 'CONCILIADO_DESC'
  | 'NF_ASC'
  | 'NF_DESC';

type FinancialGroupBy =
  | 'PENDENCIA'
  | 'MEIO_PAGAMENTO'
  | 'LOJA_ORIGEM'
  | 'SITUACAO_NF'
  | 'DATA_EXTRATO'
  | 'DATA_PEDIDO'
  | 'NENHUM';

const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  PENDENTE: 'Pendente',
  CONFIRMADO: 'Confirmado',
  EM_PRODUCAO: 'Em Produção',
  PRONTO: 'Pronto',
  EM_ROTA: 'Em Rota',
  ENTREGUE: 'Entregue',
  CANCELADO: 'Cancelado',
};

const ORDER_STATUS_BADGES: Record<OrderStatus, string> = {
  PENDENTE: 'bg-amber-100 text-amber-800 border-amber-300',
  CONFIRMADO: 'bg-emerald-100 text-emerald-800 border-emerald-300',
  EM_PRODUCAO: 'bg-blue-100 text-blue-800 border-blue-300',
  PRONTO: 'bg-purple-100 text-purple-800 border-purple-300',
  EM_ROTA: 'bg-indigo-100 text-indigo-800 border-indigo-300',
  ENTREGUE: 'bg-slate-100 text-slate-700 border-slate-300',
  CANCELADO: 'bg-red-100 text-red-800 border-red-300',
};

const ORDER_PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  pix: 'PIX',
  credito: 'Crédito',
  debito: 'Débito',
  dinheiro: 'Dinheiro',
};

const ORDER_PAYMENT_METHOD_BADGES: Record<PaymentMethod, string> = {
  pix: 'bg-teal-50 text-teal-800 border-teal-300',
  credito: 'bg-indigo-50 text-indigo-800 border-indigo-300',
  debito: 'bg-sky-50 text-sky-800 border-sky-300',
  dinheiro: 'bg-emerald-50 text-emerald-800 border-emerald-300',
};

const FINANCIAL_CATEGORY_TEXT_COLORS: Record<FinancialPaymentCategory, string> = {
  PIX: 'text-teal-700',
  CARTAO: 'text-indigo-700',
  DINHEIRO: 'text-emerald-700',
  BOLETO: 'text-amber-700',
  BONIFICADO: 'text-purple-700',
  OUTROS: 'text-rose-700',
};

const getStatementChannelTextColorClass = (
  channel?: FinancialPaymentChannel,
  channelName?: string
): string => {
  const normalizedName = (channel?.nome || channelName || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

  if (channel?.categoria) {
    if (channel.categoria === 'CARTAO' && normalizedName.includes('debito')) {
      return 'text-sky-700';
    }
    return FINANCIAL_CATEGORY_TEXT_COLORS[channel.categoria] || 'text-slate-700';
  }

  if (!normalizedName) return 'text-slate-400';
  if (normalizedName.includes('pix')) return FINANCIAL_CATEGORY_TEXT_COLORS.PIX;
  if (normalizedName.includes('debito')) return 'text-sky-700';
  if (
    normalizedName.includes('cartao') ||
    normalizedName.includes('credito') ||
    normalizedName.includes('c6pay') ||
    normalizedName.includes('sumup') ||
    normalizedName.includes('maquin')
  ) {
    return FINANCIAL_CATEGORY_TEXT_COLORS.CARTAO;
  }
  if (normalizedName.includes('dinheiro') || normalizedName.includes('especie')) {
    return FINANCIAL_CATEGORY_TEXT_COLORS.DINHEIRO;
  }
  if (normalizedName.includes('boleto')) return FINANCIAL_CATEGORY_TEXT_COLORS.BOLETO;
  if (normalizedName.includes('bonif') || normalizedName.includes('cortesia')) {
    return FINANCIAL_CATEGORY_TEXT_COLORS.BONIFICADO;
  }
  return FINANCIAL_CATEGORY_TEXT_COLORS.OUTROS;
};

const FILTER_LABELS: Record<FinancialStatusFilter, string> = {
  PENDENTES_GERAL: 'Pendentes (Conciliação ou NF)',
  PRONTOS_PARA_NF: 'Prontos p/ Emitir NF',
  PENDENTE_CONCILIACAO: 'Pendente Conciliação',
  PENDENTE_NF: 'Pendente de NF',
  CONCLUIDOS: 'Conciliado + NF OK',
  TODOS: 'Todos os Pedidos',
};

const DATE_FILTER_LABELS: Record<FinancialDateFilter, string> = {
  TODOS: 'Todo Período',
  MES_ATUAL: 'Mês Atual',
  ULTIMOS_30_DIAS: 'Últimos 30 dias',
  ULTIMOS_7_DIAS: 'Últimos 7 dias',
};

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

function suggestChannelForOrder(
  order: Order,
  channels: FinancialPaymentChannel[]
): FinancialPaymentChannel | undefined {
  const destUnitId = resolveOrderBillingUnitId(order);
  const active = channels.filter(c => c.ativo);
  const unitMatched = active.filter(c => c.unidadeDestinoId === destUnitId);
  const unassigned = active.filter(c => !c.unidadeDestinoId);
  const pool =
    unitMatched.length > 0
      ? unitMatched
      : unassigned.length > 0
      ? unassigned
      : active.length > 0
      ? active
      : channels;
  if (pool.length === 0) return undefined;

  if (order.formaPagamento === 'pix') {
    return (
      pool.find(c => c.nome.toLowerCase().includes('pix') || c.categoria === 'PIX') ||
      pool[0]
    );
  }
  if (order.formaPagamento === 'dinheiro') {
    return (
      pool.find(c => c.categoria === 'DINHEIRO' || c.nome.toLowerCase().includes('dinheiro')) ||
      pool[0]
    );
  }
  if (order.formaPagamento === 'credito' || order.formaPagamento === 'debito') {
    return (
      pool.find(c => c.categoria === 'CARTAO') ||
      pool[0]
    );
  }
  return pool[0];
}

export const FinanceiroScreen: React.FC<FinanceiroScreenProps> = ({
  orders,
  products,
  units,
  activeUnitId,
  financialChannels,
  financialRecords,
  userProfile,
  onSaveFinancialRecord,
  onSaveFinancialChannel,
  onDeleteFinancialChannel,
  onOpenOrderInPedidos,
  onVerifyPin,
}) => {
  const [activeModuleTab, setActiveModuleTab] = useState<'pedidos_nf' | 'conciliacao'>('pedidos_nf');
  const todayLocalDate = toLocalDateInput();
  const [viewMode, setViewMode] = useState<'TABLE' | 'CARDS'>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 'CARDS' : 'TABLE'
  );
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<FinancialStatusFilter>('TODOS');
  const [orderDateFilter, setOrderDateFilter] = useState<FinancialDateFilter>('TODOS');
  const [statementDateFilter, setStatementDateFilter] = useState<FinancialDateFilter>('TODOS');
  const [channelColumnFilter, setChannelColumnFilter] = useState<string>('TODOS');
  const [paymentStatusFilter, setPaymentStatusFilter] =
    useState<FinancialPaymentStatusFilter>('TODOS');
  const [destinationUnitFilter, setDestinationUnitFilter] = useState<string>('TODOS');
  const [sortBy, setSortBy] = useState<FinancialSortBy>('DATA_PEDIDO_ASC');

  useEffect(() => {
    setDestinationUnitFilter('TODOS');
  }, [activeUnitId]);
  const [groupBy, setGroupBy] = useState<FinancialGroupBy>('PENDENCIA');
  const { isGroupExpanded, toggleGroup } = useExpandedGroups(groupBy);
  const [expandedOrderIds, setExpandedOrderIds] = useState<Set<string>>(() => new Set());
  const toggleOrderExpanded = (orderId: string) => {
    setExpandedOrderIds(prev => {
      const next = new Set(prev);
      if (next.has(orderId)) next.delete(orderId);
      else next.add(orderId);
      return next;
    });
  };

  // Modal de Conciliação & NF
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingOrder, setEditingOrder] = useState<Order | null>(null);
  const [draftEntries, setDraftEntries] = useState<OrderFinancialPaymentEntry[]>([]);
  const [draftConciliated, setDraftConciliated] = useState<boolean>(false);
  const [draftNfStatus, setDraftNfStatus] = useState<InvoiceStatus>('PENDENTE');
  const [draftNfDataEmissao, setDraftNfDataEmissao] = useState<string>('');
  const [draftNfObs, setDraftNfObs] = useState<string>('');
  const [draftObs, setDraftObs] = useState<string>('');
  const [savingRecord, setSavingRecord] = useState(false);

  // Rascunhos inline na tabela de conciliação
  const [inlineDraftsByOrderId, setInlineDraftsByOrderId] = useState<
    Record<string, OrderFinancialPaymentEntry[]>
  >({});
  const [savingInlineOrderId, setSavingInlineOrderId] = useState<string | null>(null);
  const inlineStatementDateRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const modalStatementDateRefs = useRef<Record<number, HTMLInputElement | null>>({});

  const getDefaultChannelUnitId = () =>
    activeUnitId !== 'all'
      ? activeUnitId
      : units.find(u => u.ativo)?.id || units[0]?.id || '';

  // Quick inline new channel inside conciliation modal
  const [showInlineNewChannel, setShowInlineNewChannel] = useState(false);
  const [inlineChannelTargetIdx, setInlineChannelTargetIdx] = useState<number>(0);
  const [inlineChannelName, setInlineChannelName] = useState('');
  const [inlineChannelCat, setInlineChannelCat] = useState<FinancialPaymentCategory>('OUTROS');
  const [inlineChannelUnitId, setInlineChannelUnitId] = useState<string>(() =>
    getDefaultChannelUnitId()
  );

  // Modal de Meios de Pagamento
  const [isChannelsModalOpen, setIsChannelsModalOpen] = useState(false);
  const [channelModalUnitFilter, setChannelModalUnitFilter] = useState<string>('TODOS');
  const [editingChannel, setEditingChannel] = useState<Partial<FinancialPaymentChannel>>(() => ({
    nome: '',
    categoria: 'OUTROS',
    exigeNfPadrao: true,
    unidadeDestinoId: getDefaultChannelUnitId(),
    ativo: true,
    ordem: financialChannels.length + 1,
  }));
  const [savingChannel, setSavingChannel] = useState(false);
  const [pendingChannelUnitMismatch, setPendingChannelUnitMismatch] = useState<{
    mode: 'inline' | 'modal';
    order: Order;
    record?: OrderFinancialRecord;
    entryIdx: number;
    channelIdOrName: string;
    channelName: string;
    channelUnitName: string;
    orderDestUnitName: string;
  } | null>(null);

  // Modal de Relatório Financeiro Padronizado (PDF / XLSX)
  const [isFinanceiroReportModalOpen, setIsFinanceiroReportModalOpen] = useState(false);

  // Modal de Relatório de Faturamento (PDF / XLSX)
  const [isBillingReportModalOpen, setIsBillingReportModalOpen] = useState(false);
  const [billingReportUnitId, setBillingReportUnitId] = useState<string>(activeUnitId);
  const [billingReportStatus, setBillingReportStatus] =
    useState<BillingReportStatusFilter>('TODOS');
  const [billingReportStartDate, setBillingReportStartDate] = useState('');
  const [billingReportEndDate, setBillingReportEndDate] = useState('');
  const [exportingBillingFormat, setExportingBillingFormat] = useState<'PDF' | 'XLSX' | null>(null);
  const [billingReportStep, setBillingReportStep] = useState<'config' | 'preview'>('config');
  const [billingPreviewTab, setBillingPreviewTab] = useState<'pdf' | 'faturamento' | 'resumo'>('pdf');
  const [billingPdfPreviewUrl, setBillingPdfPreviewUrl] = useState<string | null>(null);
  const [preparingBillingPreview, setPreparingBillingPreview] = useState(false);
  const billingPdfBlobRef = useRef<Blob | null>(null);

  const clearBillingPreview = () => {
    setBillingPdfPreviewUrl(prev => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    billingPdfBlobRef.current = null;
  };

  const closeBillingReportModal = () => {
    clearBillingPreview();
    setBillingReportStep('config');
    setIsBillingReportModalOpen(false);
  };

  useEffect(() => {
    return () => {
      if (billingPdfPreviewUrl) URL.revokeObjectURL(billingPdfPreviewUrl);
    };
  }, [billingPdfPreviewUrl]);

  const closeChannelsModal = () => {
    setIsChannelsModalOpen(false);
    setChannelModalUnitFilter('TODOS');
    setEditingChannel({
      nome: '',
      categoria: 'OUTROS',
      exigeNfPadrao: true,
      unidadeDestinoId: getDefaultChannelUnitId(),
      ativo: true,
      ordem: financialChannels.length + 1,
    });
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (pendingChannelUnitMismatch) {
          setPendingChannelUnitMismatch(null);
        } else if (isBillingReportModalOpen) {
          closeBillingReportModal();
        } else if (isChannelsModalOpen) {
          closeChannelsModal();
        } else if (isModalOpen) {
          setIsModalOpen(false);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isModalOpen, isChannelsModalOpen, isBillingReportModalOpen, pendingChannelUnitMismatch]);

  const unitMap = useMemo(() => new Map(units.map(u => [u.id, u])), [units]);
  const productMap = useMemo(() => new Map(products.map(p => [p.id, p])), [products]);
  const channelById = useMemo(
    () => new Map(financialChannels.map(c => [c.id, c])),
    [financialChannels]
  );
  const channelByName = useMemo(
    () => new Map(financialChannels.map(c => [c.nome.toLowerCase(), c])),
    [financialChannels]
  );

  const recordsByOrderId = useMemo(
    () => new Map(financialRecords.map(r => [r.pedidoId, r])),
    [financialRecords]
  );

  const allEligibleFinancialRows = useMemo(
    () =>
      orders
        .filter(order =>
          isOrderEligibleForFinancial(order, recordsByOrderId.get(order.id), financialChannels)
        )
        .map(order => ({ order, record: recordsByOrderId.get(order.id) })),
    [orders, recordsByOrderId, financialChannels]
  );

  const scopedEligibleOrders = useMemo(() => {
    const now = new Date();
    const curYear = now.getFullYear();
    const curMonth = now.getMonth();
    const days7Ago = new Date(curYear, curMonth, now.getDate() - 7).getTime();
    const days30Ago = new Date(curYear, curMonth, now.getDate() - 30).getTime();

    const matchesDatePeriod = (
      refStr: string | undefined,
      filter: FinancialDateFilter
    ): boolean => {
      if (filter === 'TODOS') return true;
      const trimmed = (refStr || '').trim();
      if (!trimmed) return false;
      const d = new Date(
        /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? `${trimmed}T12:00:00` : trimmed
      );
      if (Number.isNaN(d.getTime())) return false;
      if (filter === 'MES_ATUAL') {
        return d.getFullYear() === curYear && d.getMonth() === curMonth;
      }
      if (filter === 'ULTIMOS_7_DIAS') {
        return d.getTime() >= days7Ago;
      }
      if (filter === 'ULTIMOS_30_DIAS') {
        return d.getTime() >= days30Ago;
      }
      return true;
    };

    return orders.filter(order => {
      if (
        !isOrderEligibleForFinancial(order, recordsByOrderId.get(order.id), financialChannels)
      ) {
        return false;
      }
      const matchesUnit =
        activeUnitId === 'all' ||
        resolveOrderBillingUnitId(order) === activeUnitId;
      if (!matchesUnit) return false;

      if (orderDateFilter !== 'TODOS' && !matchesDatePeriod(order.dataPedido, orderDateFilter)) {
        return false;
      }

      if (statementDateFilter !== 'TODOS') {
        const record = recordsByOrderId.get(order.id);
        const entries =
          inlineDraftsByOrderId[order.id] ||
          (record?.lancamentos && record.lancamentos.length > 0 ? record.lancamentos : []);
        const latestEntryDate = entries
          .map(ent => {
            const isCash = isEntryCash(ent, financialChannels);
            return ent.dataExtrato || (isCash ? ent.dataPagamento : '') || '';
          })
          .filter(Boolean)
          .sort()
          .pop();
        const stmtRef = latestEntryDate || record?.dataExtrato || '';
        if (!matchesDatePeriod(stmtRef, statementDateFilter)) return false;
      }

      return true;
    });
  }, [
    orders,
    activeUnitId,
    orderDateFilter,
    statementDateFilter,
    recordsByOrderId,
    inlineDraftsByOrderId,
    financialChannels,
  ]);

  const summary = useMemo(
    () => computeFinancialSummary(scopedEligibleOrders, recordsByOrderId, financialChannels),
    [scopedEligibleOrders, recordsByOrderId, financialChannels]
  );

  const filteredRows = useMemo(() => {
    const term = normalizeSearchText(searchTerm).trim();

    return scopedEligibleOrders
      .map(order => ({
        order,
        record: recordsByOrderId.get(order.id),
      }))
      .filter(({ order, record }) => {
        const recStatus = getEffectiveReconciliationStatus(order, record);
        const nfStatus = getEffectiveInvoiceStatus(record);

        if (statusFilter === 'PENDENTES_GERAL') {
          if (recStatus === 'CONCILIADO' && nfStatus !== 'PENDENTE') return false;
        } else if (statusFilter === 'PRONTOS_PARA_NF') {
          if (!isOrderReadyForInvoice(order, record)) return false;
        } else if (statusFilter === 'PENDENTE_CONCILIACAO') {
          if (recStatus === 'CONCILIADO') return false;
        } else if (statusFilter === 'PENDENTE_NF') {
          if (nfStatus !== 'PENDENTE') return false;
        } else if (statusFilter === 'CONCLUIDOS') {
          if (recStatus !== 'CONCILIADO' || nfStatus === 'PENDENTE') return false;
        }

        if (channelColumnFilter !== 'TODOS') {
          if (channelColumnFilter === 'SEM_MEIO') {
            if (record?.meioPagamentoId || record?.meioPagamentoNome?.trim()) return false;
          } else {
            const matchesChannel =
              record?.meioPagamentoId === channelColumnFilter ||
              record?.meioPagamentoNome === channelColumnFilter;
            if (!matchesChannel) return false;
          }
        }

        if (paymentStatusFilter !== 'TODOS') {
          const payStatus = getEffectivePaymentStatus(order);
          if (paymentStatusFilter === 'PAGO' && payStatus !== 'PAGO') return false;
          if (paymentStatusFilter === 'NAO_PAGO' && payStatus === 'PAGO') return false;
          if (paymentStatusFilter === 'SINAL' && payStatus !== 'SINAL') return false;
        }

        if (destinationUnitFilter !== 'TODOS') {
          if (resolveOrderBillingUnitId(order) !== destinationUnitFilter) return false;
        }

        if (term) {
          const normalizedValueTerm = term.replace(/^r\$\s*/i, '').replace(/\s+/g, '');
          const totalNum = Number(order.valorTotal) || 0;
          const totalBR = formatCurrencyBR(totalNum).toLowerCase();
          const totalBRPlain = totalBR.replace(/\./g, '');
          const totalDot = totalNum.toFixed(2);
          const totalRaw = String(totalNum);
          const matchesOrderValue =
            normalizedValueTerm.length > 0 &&
            /\d/.test(normalizedValueTerm) &&
            (totalBR.includes(normalizedValueTerm) ||
              totalBRPlain.includes(normalizedValueTerm) ||
              totalDot.includes(normalizedValueTerm) ||
              totalRaw.includes(normalizedValueTerm));

          const matchesSearch =
            normalizeSearchText(order.numeroPedido).includes(term) ||
            normalizeSearchText(order.clienteNome).includes(term) ||
            normalizeSearchText(order.clienteTelefone).includes(term) ||
            normalizeSearchText(record?.meioPagamentoNome).includes(term) ||
            normalizeSearchText(record?.referenciaExtrato).includes(term) ||
            normalizeSearchText(record?.nfObservacoes).includes(term) ||
            matchesOrderValue;
          if (!matchesSearch) return false;
        }

        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'DATA_PEDIDO_ASC' || sortBy === 'DATA_PEDIDO_DESC') {
          const dayA = toLocalDateInput(a.order.dataPedido || '');
          const dayB = toLocalDateInput(b.order.dataPedido || '');
          if (dayA !== dayB) {
            return sortBy === 'DATA_PEDIDO_ASC'
              ? dayA.localeCompare(dayB)
              : dayB.localeCompare(dayA);
          }
          const nameCmp = a.order.clienteNome.localeCompare(
            b.order.clienteNome,
            'pt-BR',
            { sensitivity: 'base' }
          );
          if (nameCmp !== 0) return nameCmp;
          return a.order.numeroPedido.localeCompare(b.order.numeroPedido, 'pt-BR');
        }
        if (sortBy === 'PRIORIDADE_NF') {
          const rank = (item: { order: Order; record?: OrderFinancialRecord }) => {
            if (isOrderReadyForInvoice(item.order, item.record)) return 0;
            if (getEffectiveReconciliationStatus(item.order, item.record) !== 'CONCILIADO') return 1;
            if (getEffectiveInvoiceStatus(item.record) === 'PENDENTE') return 2;
            return 3;
          };
          const ra = rank(a);
          const rb = rank(b);
          if (ra !== rb) return ra - rb;
          return (
            new Date(a.order.dataHoraEntrega || a.order.dataPedido).getTime() -
            new Date(b.order.dataHoraEntrega || a.order.dataPedido).getTime()
          );
        }
        if (sortBy === 'DATA_EXTRATO_DESC' || sortBy === 'DATA_EXTRATO_ASC') {
          const da = a.record?.dataExtrato || a.record?.dataPagamento || '';
          const db = b.record?.dataExtrato || b.record?.dataPagamento || '';
          if (da !== db) {
            if (!da) return 1;
            if (!db) return -1;
            return sortBy === 'DATA_EXTRATO_DESC'
              ? db.localeCompare(da)
              : da.localeCompare(db);
          }
          return b.order.numeroPedido.localeCompare(a.order.numeroPedido);
        }
        if (sortBy === 'VALOR_DESC') {
          return (b.order.valorTotal || 0) - (a.order.valorTotal || 0);
        }
        if (sortBy === 'VALOR_ASC') {
          return (a.order.valorTotal || 0) - (b.order.valorTotal || 0);
        }
        if (sortBy === 'SALDO_DESC') {
          const getSaldo = (item: { order: Order; record?: OrderFinancialRecord }) => {
            const total = Number(item.order.valorTotal) || 0;
            const conciliado = Number(item.record?.valorConciliado) || 0;
            return total - conciliado;
          };
          const cmp = getSaldo(b) - getSaldo(a);
          if (cmp !== 0) return cmp;
          return (b.order.valorTotal || 0) - (a.order.valorTotal || 0);
        }
        if (sortBy === 'CLIENTE_DESC') {
          return b.order.clienteNome.localeCompare(a.order.clienteNome, 'pt-BR');
        }
        if (sortBy === 'PAGAMENTO_ASC' || sortBy === 'PAGAMENTO_DESC') {
          const pa = a.record?.meioPagamentoNome || a.order.formaPagamento || '';
          const pb = b.record?.meioPagamentoNome || b.order.formaPagamento || '';
          return sortBy === 'PAGAMENTO_ASC' ? pa.localeCompare(pb, 'pt-BR') : pb.localeCompare(pa, 'pt-BR');
        }
        if (sortBy === 'CONCILIADO_ASC' || sortBy === 'CONCILIADO_DESC') {
          const rank = (item: { order: Order; record?: OrderFinancialRecord }) =>
            getEffectiveReconciliationStatus(item.order, item.record) === 'CONCILIADO' ? 0 : 1;
          const diff = rank(a) - rank(b);
          if (diff !== 0) return sortBy === 'CONCILIADO_ASC' ? diff : -diff;
          return a.order.numeroPedido.localeCompare(b.order.numeroPedido, 'pt-BR');
        }
        if (sortBy === 'NF_ASC' || sortBy === 'NF_DESC') {
          const rank = (item: { order: Order; record?: OrderFinancialRecord }) => {
            const nf = getEffectiveInvoiceStatus(item.record);
            return nf === 'EMITIDA' ? 0 : nf === 'DISPENSADA' ? 1 : 2;
          };
          const diff = rank(a) - rank(b);
          if (diff !== 0) return sortBy === 'NF_ASC' ? diff : -diff;
          return a.order.numeroPedido.localeCompare(b.order.numeroPedido, 'pt-BR');
        }
        return a.order.clienteNome.localeCompare(b.order.clienteNome, 'pt-BR');
      });
  }, [
    scopedEligibleOrders,
    recordsByOrderId,
    statusFilter,
    channelColumnFilter,
    paymentStatusFilter,
    destinationUnitFilter,
    searchTerm,
    sortBy,
  ]);

  const groupedRows = useMemo(() => {
    if (groupBy === 'NENHUM') {
      return [{ label: 'Todos os Pedidos', items: filteredRows }];
    }

    const map = new Map<string, typeof filteredRows>();
    for (const item of filteredRows) {
      let key = '';
      if (groupBy === 'PENDENCIA') {
        key = getFinancialPendingGroupLabel(item.order, item.record);
      } else if (groupBy === 'MEIO_PAGAMENTO') {
        key = item.record?.meioPagamentoNome?.trim() || 'Sem Meio Definido';
      } else if (groupBy === 'LOJA_ORIGEM') {
        key = unitMap.get(item.order.unidadeOrigemId)?.nome || 'Loja Não Identificada';
      } else if (groupBy === 'SITUACAO_NF') {
        const nfStatus = getEffectiveInvoiceStatus(item.record);
        if (nfStatus === 'EMITIDA') {
          key = 'NF Emitida';
        } else if (nfStatus === 'DISPENSADA') {
          key = 'NF Dispensada';
        } else if (isOrderReadyForInvoice(item.order, item.record)) {
          key = 'Pronto para Emitir NF';
        } else {
          key = 'Aguardando Conciliação para NF';
        }
      } else if (groupBy === 'DATA_EXTRATO') {
        key = item.record?.dataExtrato
          ? `${item.record.dataExtrato}::${formatDateBR(item.record.dataExtrato)}`
          : '9999-99-99::Sem Data no Extrato';
      } else if (groupBy === 'DATA_PEDIDO') {
        const pedDay = toLocalDateInput(item.order.dataPedido || '');
        key = pedDay
          ? `${pedDay}::${formatDateBR(pedDay)}`
          : '9999-99-99::Sem Data do Pedido';
      }
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(item);
    }

    return Array.from(map.entries())
      .sort(([ka], [kb]) => {
        if (groupBy === 'PENDENCIA') {
          const orderList: readonly string[] = FINANCIAL_PENDING_GROUP_ORDER;
          return orderList.indexOf(ka) - orderList.indexOf(kb);
        }
        return ka.localeCompare(kb, 'pt-BR');
      })
      .map(([rawKey, items]) => ({
        label:
          groupBy === 'DATA_EXTRATO' || groupBy === 'DATA_PEDIDO'
            ? rawKey.split('::')[1]
            : rawKey,
        items,
      }));
  }, [filteredRows, groupBy, unitMap]);

  const hideUnidadeCol = groupBy === 'LOJA_ORIGEM';
  const visibleColumnCount = 7;

  const activeChannels = useMemo(
    () =>
      [...financialChannels]
        .filter(c => c.ativo)
        .sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0) || a.nome.localeCompare(b.nome, 'pt-BR')),
    [financialChannels]
  );

  const getOrderTableEntries = (
    order: Order,
    record?: OrderFinancialRecord
  ): OrderFinancialPaymentEntry[] => {
    const inlineDraft = inlineDraftsByOrderId[order.id];
    if (inlineDraft && inlineDraft.length > 0) {
      return inlineDraft;
    }
    if (record && record.lancamentos && record.lancamentos.length > 0) {
      return record.lancamentos.map(e => ({ ...e }));
    }
    const suggested = suggestChannelForOrder(order, financialChannels);
    if (
      record &&
      (record.meioPagamentoNome ||
        record.dataPagamento ||
        record.dataExtrato ||
        record.valorConciliado > 0)
    ) {
      return [
        {
          id: `ent-${order.id}-legacy`,
          dataPagamento: record.dataPagamento || '',
          dataExtrato: record.dataExtrato || '',
          meioPagamentoId: record.meioPagamentoId,
          meioPagamentoNome: record.meioPagamentoNome || suggested?.nome || '',
          valor: record.valorConciliado || 0,
          referenciaExtrato: record.referenciaExtrato || '',
        },
      ];
    }
    return [
      {
        id: `ent-${order.id}-0`,
        dataPagamento: '',
        dataExtrato: '',
        meioPagamentoId: suggested?.id,
        meioPagamentoNome: suggested?.nome || '',
        valor: 0,
        referenciaExtrato: '',
      },
    ];
  };

  const buildOrderFinancialPayload = ({
    order,
    entries,
    manualConciliated,
    nfStatus,
    nfDataEmissao,
    nfObservacoes,
    observacoes,
    existing,
  }: {
    order: Order;
    entries: OrderFinancialPaymentEntry[];
    manualConciliated: boolean;
    nfStatus: InvoiceStatus;
    nfDataEmissao?: string;
    nfObservacoes?: string;
    observacoes?: string;
    existing?: OrderFinancialRecord;
  }): {
    nextRecord: OrderFinancialRecord;
    orderPaymentSync?: { statusPagamento: PaymentStatus; valorPago: number };
    canMarkConciliated: boolean;
  } => {
    const normalizedEntries = entries.map(ent => ({
      ...ent,
      meioPagamentoNome: (ent.meioPagamentoNome || '').trim(),
      valor: Math.max(0, Number(ent.valor) || 0),
      referenciaExtrato: ent.referenciaExtrato?.trim() || undefined,
    }));

    const cleanEntries = normalizedEntries.filter(ent => {
      const hasAmount = ent.valor > 0;
      const hasDate = Boolean(
        (ent.dataPagamento || '').trim() || (ent.dataExtrato || '').trim()
      );
      const hasRef = Boolean((ent.referenciaExtrato || '').trim());
      const isBonif = isEntryBonificado(ent, financialChannels);
      return hasAmount || hasDate || hasRef || isBonif;
    });

    const { valorConciliado, conciliacaoStatus, canMarkConciliated } =
      deriveReconciliationState(order, cleanEntries, financialChannels, manualConciliated);

    const uniqueChannels = Array.from(
      new Set(cleanEntries.map(e => e.meioPagamentoNome).filter(Boolean))
    );
    const primaryEntry = cleanEntries[cleanEntries.length - 1] || cleanEntries[0];
    const primaryMeioName =
      uniqueChannels.length > 1
        ? uniqueChannels.join(' + ')
        : primaryEntry?.meioPagamentoNome || undefined;
    const primaryMeioId =
      uniqueChannels.length === 1 ? primaryEntry?.meioPagamentoId : undefined;

    const latestPayDate = cleanEntries
      .map(e => e.dataPagamento)
      .filter(Boolean)
      .sort()
      .pop();
    const latestStmtDate = cleanEntries
      .map(e => e.dataExtrato)
      .filter(Boolean)
      .sort()
      .pop();
    const combinedRef = cleanEntries
      .map(e => e.referenciaExtrato)
      .filter(Boolean)
      .join(' | ');

    const nextRecord: OrderFinancialRecord = {
      id: existing?.id || `fin-${Date.now()}`,
      pedidoId: order.id,
      conciliacaoStatus,
      meioPagamentoId: primaryMeioId,
      meioPagamentoNome: primaryMeioName,
      dataPagamento: latestPayDate || undefined,
      dataExtrato: latestStmtDate || undefined,
      valorConciliado,
      lancamentos: cleanEntries,
      referenciaExtrato: combinedRef || undefined,
      nfStatus,
      nfDataEmissao: nfStatus === 'EMITIDA' ? nfDataEmissao || undefined : undefined,
      nfObservacoes: nfObservacoes?.trim() || undefined,
      observacoes: observacoes?.trim() || undefined,
      atualizadoPor: userProfile.email || userProfile.nome,
      updatedAt: new Date().toISOString(),
    };

    let orderPaymentSync: { statusPagamento: PaymentStatus; valorPago: number } | undefined;
    if (conciliacaoStatus === 'CONCILIADO') {
      if (
        order.statusPagamento !== 'PAGO' ||
        Number(order.valorPago || 0) !== order.valorTotal
      ) {
        orderPaymentSync = {
          statusPagamento: 'PAGO',
          valorPago: order.valorTotal,
        };
      }
    } else if (conciliacaoStatus === 'PARCIAL' && valorConciliado > 0) {
      const cappedPaid = Math.min(order.valorTotal, valorConciliado);
      if (
        order.statusPagamento !== 'SINAL' ||
        Number(order.valorPago || 0) !== cappedPaid
      ) {
        orderPaymentSync = {
          statusPagamento: 'SINAL',
          valorPago: cappedPaid,
        };
      }
    }

    return { nextRecord, orderPaymentSync, canMarkConciliated };
  };

  const persistInlineOrderState = async (
    order: Order,
    entries: OrderFinancialPaymentEntry[],
    existing: OrderFinancialRecord | undefined,
    options: {
      manualConciliated: boolean;
      nfStatus?: InvoiceStatus;
      nfDataEmissao?: string;
    }
  ) => {
    const nfStatus = options.nfStatus ?? existing?.nfStatus ?? 'PENDENTE';
    const nfDataEmissao =
      options.nfDataEmissao !== undefined ? options.nfDataEmissao : existing?.nfDataEmissao;

    const { nextRecord, orderPaymentSync } = buildOrderFinancialPayload({
      order,
      entries,
      manualConciliated: options.manualConciliated,
      nfStatus,
      nfDataEmissao,
      nfObservacoes: existing?.nfObservacoes,
      observacoes: existing?.observacoes,
      existing,
    });

    setSavingInlineOrderId(order.id);
    try {
      await onSaveFinancialRecord(nextRecord, orderPaymentSync);
    } finally {
      setSavingInlineOrderId(prev => (prev === order.id ? null : prev));
    }
  };

  const setInlineEntryPatch = (
    order: Order,
    record: OrderFinancialRecord | undefined,
    entryIdx: number,
    patch: Partial<OrderFinancialPaymentEntry>
  ): OrderFinancialPaymentEntry[] => {
    const base = getOrderTableEntries(order, record).map(e => ({ ...e }));
    const next = base.map((item, idx) => (idx === entryIdx ? { ...item, ...patch } : item));
    setInlineDraftsByOrderId(prev => ({ ...prev, [order.id]: next }));
    return next;
  };

  const handleInlineAmountChange = (
    order: Order,
    record: OrderFinancialRecord | undefined,
    entryIdx: number,
    valor: number
  ) => {
    if (getEffectiveReconciliationStatus(order, record) === 'CONCILIADO') return;
    if (valor <= 0) {
      const currentEntries = getOrderTableEntries(order, record);
      const targetEntry = currentEntries[entryIdx];
      const isCash = targetEntry ? isEntryCash(targetEntry, financialChannels) : false;
      setInlineEntryPatch(
        order,
        record,
        entryIdx,
        isCash ? { valor, dataExtrato: '', dataPagamento: '' } : { valor, dataExtrato: '' }
      );
      return;
    }
    setInlineEntryPatch(order, record, entryIdx, { valor });
  };

  const handleInlineAmountBlur = (order: Order, record: OrderFinancialRecord | undefined) => {
    if (getEffectiveReconciliationStatus(order, record) === 'CONCILIADO') return;
    const currentEntries = getOrderTableEntries(order, record);
    const hasDraftInMemory = Boolean(inlineDraftsByOrderId[order.id]);
    if (!hasDraftInMemory) return;

    const hasAnyValueOrDate = currentEntries.some(
      e =>
        (Number(e.valor) || 0) > 0 ||
        Boolean((e.dataExtrato || '').trim() || (e.dataPagamento || '').trim()) ||
        isEntryBonificado(e, financialChannels)
    );
    if (!hasAnyValueOrDate && !record) return;

    void persistInlineOrderState(order, currentEntries, record, {
      manualConciliated: record?.conciliacaoStatus === 'CONCILIADO',
    });
  };

  const handleReplicateOrderValueToStatement = (
    order: Order,
    record: OrderFinancialRecord | undefined
  ) => {
    if (getEffectiveReconciliationStatus(order, record) === 'CONCILIADO') return;
    const currentEntries = getOrderTableEntries(order, record);
    const totalOrderVal = Number((Number(order.valorTotal) || 0).toFixed(2));

    let targetIdx = 0;
    let replicatedVal = totalOrderVal;

    if (currentEntries.length > 1) {
      const emptyIdx = currentEntries.findIndex(e => (Number(e.valor) || 0) <= 0);
      if (emptyIdx >= 0) {
        targetIdx = emptyIdx;
        const otherSum = currentEntries.reduce(
          (sum, e, idx) => (idx === emptyIdx ? sum : sum + Math.max(0, Number(e.valor) || 0)),
          0
        );
        replicatedVal =
          otherSum > 0
            ? Math.max(0, Number((totalOrderVal - otherSum).toFixed(2)))
            : totalOrderVal;
      }
    }

    const nextEntries = setInlineEntryPatch(order, record, targetIdx, {
      valor: replicatedVal,
    });
    void persistInlineOrderState(order, nextEntries, record, {
      manualConciliated: record?.conciliacaoStatus === 'CONCILIADO',
    });

    if (replicatedVal > 0) {
      const focusKey = `${order.id}::${targetIdx}`;
      const tryFocusDate = (retriesLeft: number) => {
        window.requestAnimationFrame(() => {
          const dateInput = inlineStatementDateRefs.current[focusKey];
          if (!dateInput || dateInput.offsetParent === null) return;
          if (dateInput.disabled && retriesLeft > 0) {
            tryFocusDate(retriesLeft - 1);
            return;
          }
          if (!dateInput.disabled) {
            dateInput.focus();
          }
        });
      };
      tryFocusDate(2);
    }
  };

  const resolveInvoiceStatusForEntries = (
    prevEntries: OrderFinancialPaymentEntry[],
    nextEntries: OrderFinancialPaymentEntry[],
    currentNf: InvoiceStatus
  ): InvoiceStatus => {
    const hadInvoiceExempt = prevEntries.some(e => isEntryInvoiceExempt(e, financialChannels));
    const hasInvoiceExemptNow = nextEntries.some(e => isEntryInvoiceExempt(e, financialChannels));
    if (hasInvoiceExemptNow && currentNf === 'PENDENTE') return 'DISPENSADA';
    if (hadInvoiceExempt && !hasInvoiceExemptNow && currentNf === 'DISPENSADA') return 'PENDENTE';
    return currentNf;
  };

  const checkChannelUnitMismatch = (order: Order, channelIdOrName: string) => {
    if (!channelIdOrName) return null;
    const ch =
      channelById.get(channelIdOrName) ||
      channelByName.get(channelIdOrName.toLowerCase());
    if (!ch?.unidadeDestinoId) return null;
    const orderDestUnitId = resolveOrderBillingUnitId(order);
    if (ch.unidadeDestinoId === orderDestUnitId) return null;
    return {
      channelName: ch.nome,
      channelUnitName: unitMap.get(ch.unidadeDestinoId)?.nome || 'Outra unidade',
      orderDestUnitName: unitMap.get(orderDestUnitId)?.nome || 'Unidade do pedido',
    };
  };

  const applyInlineChannelChange = (
    order: Order,
    record: OrderFinancialRecord | undefined,
    entryIdx: number,
    channelIdOrName: string
  ) => {
    if (getEffectiveReconciliationStatus(order, record) === 'CONCILIADO') return;
    const ch =
      channelById.get(channelIdOrName) ||
      channelByName.get(channelIdOrName.toLowerCase());
    const patch: Partial<OrderFinancialPaymentEntry> = ch
      ? { meioPagamentoId: ch.id, meioPagamentoNome: ch.nome }
      : { meioPagamentoId: undefined, meioPagamentoNome: channelIdOrName };

    const prevEntries = getOrderTableEntries(order, record);
    const nextEntries = setInlineEntryPatch(order, record, entryIdx, patch);
    const currentEntry = nextEntries[entryIdx];
    const currentNf = record?.nfStatus || 'PENDENTE';
    const nextNfStatus = resolveInvoiceStatusForEntries(
      prevEntries,
      nextEntries,
      currentNf
    );

    const hasDataToPersist =
      Boolean(record) ||
      nextNfStatus !== currentNf ||
      (Number(currentEntry?.valor) || 0) > 0 ||
      Boolean((currentEntry?.dataExtrato || '').trim() || (currentEntry?.dataPagamento || '').trim()) ||
      Boolean(ch && (ch.categoria === 'BONIFICADO' || !ch.exigeNfPadrao));

    if (!hasDataToPersist) return;

    void persistInlineOrderState(order, nextEntries, record, {
      manualConciliated: record?.conciliacaoStatus === 'CONCILIADO',
      nfStatus: nextNfStatus,
      nfDataEmissao: nextNfStatus === 'EMITIDA' ? record?.nfDataEmissao : '',
    });
  };

  const handleInlineChannelChange = (
    order: Order,
    record: OrderFinancialRecord | undefined,
    entryIdx: number,
    channelIdOrName: string
  ) => {
    if (getEffectiveReconciliationStatus(order, record) === 'CONCILIADO') return;
    const mismatch = checkChannelUnitMismatch(order, channelIdOrName);
    if (mismatch) {
      setPendingChannelUnitMismatch({
        mode: 'inline',
        order,
        record,
        entryIdx,
        channelIdOrName,
        ...mismatch,
      });
      return;
    }
    applyInlineChannelChange(order, record, entryIdx, channelIdOrName);
  };

  const handleInlineDateChange = (
    order: Order,
    record: OrderFinancialRecord | undefined,
    entryIdx: number,
    dateValue: string
  ) => {
    if (getEffectiveReconciliationStatus(order, record) === 'CONCILIADO') return;
    const currentEntries = getOrderTableEntries(order, record);
    const targetEntry = currentEntries[entryIdx];
    if (dateValue && (Number(targetEntry?.valor) || 0) <= 0) {
      alert('Informe um Valor do Extrato maior que zero antes de preencher a Data do Extrato.');
      return;
    }
    if (dateValue && isFutureDateInput(dateValue)) {
      alert('A data informada no extrato não pode ser futura.');
      return;
    }

    const isCash = targetEntry ? isEntryCash(targetEntry, financialChannels) : false;
    const patch: Partial<OrderFinancialPaymentEntry> = isCash
      ? { dataExtrato: dateValue, dataPagamento: dateValue }
      : { dataExtrato: dateValue };

    const nextEntries = setInlineEntryPatch(order, record, entryIdx, patch);
    void persistInlineOrderState(order, nextEntries, record, {
      manualConciliated: record?.conciliacaoStatus === 'CONCILIADO',
    });
  };

  const handleInlineAddEntry = (order: Order, record: OrderFinancialRecord | undefined) => {
    if (getEffectiveReconciliationStatus(order, record) === 'CONCILIADO') return;
    const currentEntries = getOrderTableEntries(order, record).map(e => ({ ...e }));
    const suggested = suggestChannelForOrder(order, financialChannels);
    const nextEntries: OrderFinancialPaymentEntry[] = [
      ...currentEntries,
      {
        id: `ent-${order.id}-${Date.now()}-${currentEntries.length}`,
        dataPagamento: '',
        dataExtrato: '',
        meioPagamentoId: suggested?.id,
        meioPagamentoNome: suggested?.nome || '',
        valor: 0,
        referenciaExtrato: '',
      },
    ];
    setInlineDraftsByOrderId(prev => ({ ...prev, [order.id]: nextEntries }));
  };

  const handleInlineRemoveEntry = (
    order: Order,
    record: OrderFinancialRecord | undefined,
    entryIdx: number
  ) => {
    if (getEffectiveReconciliationStatus(order, record) === 'CONCILIADO') return;
    const currentEntries = getOrderTableEntries(order, record);
    if (currentEntries.length <= 1) return;
    const nextEntries = currentEntries.filter((_, idx) => idx !== entryIdx).map(e => ({ ...e }));
    setInlineDraftsByOrderId(prev => ({ ...prev, [order.id]: nextEntries }));

    if (record) {
      const nextNfStatus = resolveInvoiceStatusForEntries(
        currentEntries,
        nextEntries,
        record.nfStatus || 'PENDENTE'
      );
      void persistInlineOrderState(order, nextEntries, record, {
        manualConciliated: record.conciliacaoStatus === 'CONCILIADO',
        nfStatus: nextNfStatus,
        nfDataEmissao: nextNfStatus === 'EMITIDA' ? record.nfDataEmissao : '',
      });
    }
  };

  const getConciliationBlockReason = (
    order: Order,
    entries: OrderFinancialPaymentEntry[]
  ): string | null => {
    const missingChannel = entries.some(
      ent => (Number(ent.valor) || 0) > 0 && !(ent.meioPagamentoNome || '').trim()
    );
    if (missingChannel) {
      return 'Selecione o meio de pagamento para o valor informado no extrato.';
    }

    const hasFutureDate = entries.some(
      ent =>
        isFutureDateInput(ent.dataExtrato) ||
        (isEntryCash(ent, financialChannels) &&
          !(ent.dataExtrato || '').trim() &&
          isFutureDateInput(ent.dataPagamento))
    );
    if (hasFutureDate) {
      return 'A data informada no extrato não pode ser futura.';
    }

    const { hasBonificado, canMarkConciliated } = computeConciliatedTotals(
      order,
      entries,
      financialChannels
    );
    const entriesTotal = Number(
      entries.reduce((sum, e) => sum + Math.max(0, Number(e.valor) || 0), 0).toFixed(2)
    );
    const saldoDevedor = hasBonificado
      ? 0
      : Math.max(0, Number((order.valorTotal - entriesTotal).toFixed(2)));

    if (saldoDevedor > 0.009) {
      return 'Só é possível marcar como Conciliado quando o saldo devedor for igual a zero (R$ 0,00).';
    }

    if (!canMarkConciliated) {
      const entryWithMissingDate = entries.find(
        e => getEntryMissingDateWarning(e, financialChannels) !== null
      );
      const warning = entryWithMissingDate
        ? getEntryMissingDateWarning(entryWithMissingDate, financialChannels)
        : null;
      return (
        warning ||
        'Só é possível marcar como Conciliado com saldo devedor zerado (R$ 0,00) e Data do Extrato preenchida (ou Bonificado).'
      );
    }

    return null;
  };

  const handleToggleConciliation = async (
    order: Order,
    record: OrderFinancialRecord | undefined,
    nextConciliated: boolean
  ) => {
    if (getEffectiveInvoiceStatus(record) === 'EMITIDA') {
      alert(
        'Não é possível alterar Conciliado enquanto a Nota Fiscal estiver Emitida. Volte a NF para "A emitir" primeiro.'
      );
      return;
    }

    const entries = getOrderTableEntries(order, record).map(e => ({
      ...e,
      meioPagamentoNome: (e.meioPagamentoNome || '').trim(),
      valor: Math.max(0, Number(e.valor) || 0),
    }));

    if (nextConciliated) {
      const blockReason = getConciliationBlockReason(order, entries);
      if (blockReason) {
        alert(blockReason);
        return;
      }
    } else if (getEffectiveReconciliationStatus(order, record) === 'CONCILIADO') {
      const confirmed = window.confirm(
        `Deseja realmente desmarcar a conciliação do pedido #${order.numeroPedido}?\n\nOs campos de Valor / Data do Extrato serão reabilitados e a Nota Fiscal ficará bloqueada até conciliar novamente.`
      );
      if (!confirmed) return;
    }

    await persistInlineOrderState(order, entries, record, {
      manualConciliated: nextConciliated,
    });
  };

  const handleToggleInvoice = async (
    order: Order,
    record: OrderFinancialRecord | undefined,
    nextIssued: boolean
  ) => {
    const { entries, saldoDevedor } = getOrderRowMetrics(order, record);
    const currentNfStatus = getEffectiveInvoiceStatus(record);
    const nextNfStatus: InvoiceStatus = nextIssued ? 'EMITIDA' : 'PENDENTE';

    if (currentNfStatus === nextNfStatus) return;

    if (nextIssued || currentNfStatus === 'DISPENSADA') {
      const isConciliated = getEffectiveReconciliationStatus(order, record) === 'CONCILIADO';
      if (!isConciliated) {
        alert(
          'Só é possível alterar a situação da Nota Fiscal quando o pedido estiver Conciliado.'
        );
        return;
      }

      if (saldoDevedor > 0.009) {
        alert(
          'Só é possível alterar a situação da Nota Fiscal quando o saldo devedor for igual a zero (R$ 0,00).'
        );
        return;
      }
    }

    if (!nextIssued) {
      const confirmed = window.confirm(
        `Deseja realmente alterar a Nota Fiscal do pedido #${order.numeroPedido} de volta para "A emitir"?`
      );
      if (!confirmed) return;
    }

    const nextNfDate = nextIssued
      ? record?.nfDataEmissao || toLocalDateInput()
      : '';

    await persistInlineOrderState(order, entries, record, {
      manualConciliated: record?.conciliacaoStatus === 'CONCILIADO',
      nfStatus: nextNfStatus,
      nfDataEmissao: nextNfDate,
    });
  };

  const openConciliationModal = (order: Order) => {
    const existing = recordsByOrderId.get(order.id);
    const inlineDraft = inlineDraftsByOrderId[order.id];
    const suggested = suggestChannelForOrder(order, financialChannels);
    const payStatus = getEffectivePaymentStatus(order);

    let initialEntries: OrderFinancialPaymentEntry[] = [];
    if (inlineDraft && inlineDraft.length > 0) {
      initialEntries = inlineDraft.map(e => ({ ...e }));
    } else if (existing && existing.lancamentos && existing.lancamentos.length > 0) {
      initialEntries = existing.lancamentos.map(e => ({ ...e }));
    } else if (
      existing &&
      (existing.meioPagamentoNome || existing.dataPagamento || existing.dataExtrato || existing.valorConciliado > 0)
    ) {
      initialEntries = [
        {
          id: `ent-${Date.now()}`,
          dataPagamento: existing.dataPagamento || '',
          dataExtrato: existing.dataExtrato || '',
          meioPagamentoId: existing.meioPagamentoId,
          meioPagamentoNome: existing.meioPagamentoNome || suggested?.nome || '',
          valor: existing.valorConciliado || 0,
          referenciaExtrato: existing.referenciaExtrato || '',
        },
      ];
    } else {
      const defaultAmt =
        payStatus === 'PAGO'
          ? order.valorTotal
          : payStatus === 'SINAL'
          ? getOrderPaidAmount(order)
          : order.valorTotal;
      initialEntries = [
        {
          id: `ent-${Date.now()}`,
          dataPagamento: '',
          dataExtrato: '',
          meioPagamentoId: suggested?.id,
          meioPagamentoNome: suggested?.nome || '',
          valor: Number((defaultAmt || 0).toFixed(2)),
          referenciaExtrato: '',
        },
      ];
    }

    setEditingOrder(order);
    setDraftEntries(initialEntries);
    setDraftConciliated(existing?.conciliacaoStatus === 'CONCILIADO');
    setDraftNfStatus(existing?.nfStatus || 'PENDENTE');
    setDraftNfDataEmissao(existing?.nfDataEmissao || '');
    setDraftNfObs(existing?.nfObservacoes || '');
    setDraftObs(existing?.observacoes || '');
    setShowInlineNewChannel(false);
    setInlineChannelName('');
    setIsModalOpen(true);
  };

  const hasBonificadoInDraft = useMemo(() => {
    return draftEntries.some(entry => isEntryBonificado(entry, financialChannels));
  }, [draftEntries, financialChannels]);

  const draftReconciliation = useMemo(() => {
    if (!editingOrder) {
      return {
        valorConciliado: 0,
        conciliacaoStatus: 'PENDENTE' as const,
        canMarkConciliated: false,
      };
    }
    return deriveReconciliationState(
      editingOrder,
      draftEntries,
      financialChannels,
      draftConciliated
    );
  }, [editingOrder, draftEntries, financialChannels, draftConciliated]);

  const handleUpdateEntry = (
    idx: number,
    patch: Partial<OrderFinancialPaymentEntry>
  ) => {
    const currentEntry = draftEntries[idx];
    const effectiveValor =
      patch.valor !== undefined
        ? Number(patch.valor) || 0
        : Number(currentEntry?.valor) || 0;
    if (patch.dataExtrato && effectiveValor <= 0) {
      alert('Informe um Valor do Extrato maior que zero antes de preencher a Data do Extrato.');
      return;
    }

    if (patch.dataExtrato !== undefined && isFutureDateInput(patch.dataExtrato)) {
      alert('A data informada no extrato não pode ser futura.');
      return;
    }

    setDraftEntries(prev =>
      prev.map((entry, i) => {
        if (i !== idx) return entry;
        const next = { ...entry, ...patch };
        if (patch.valor !== undefined && (Number(patch.valor) || 0) <= 0) {
          next.dataExtrato = '';
        }
        if (
          patch.dataPagamento !== undefined &&
          !entry.dataExtrato &&
          patch.dataPagamento &&
          !isFutureDateInput(patch.dataPagamento) &&
          (Number(next.valor) || 0) > 0
        ) {
          next.dataExtrato = patch.dataPagamento;
        }
        return next;
      })
    );
  };

  const applyDraftEntriesWithNfSync = (nextEntries: OrderFinancialPaymentEntry[]) => {
    const nextNf = resolveInvoiceStatusForEntries(
      draftEntries,
      nextEntries,
      draftNfStatus
    );
    setDraftEntries(nextEntries);
    if (nextNf !== draftNfStatus) {
      setDraftNfStatus(nextNf);
      if (nextNf !== 'EMITIDA') {
        setDraftNfDataEmissao('');
      }
    }
  };

  const applyModalChannelSelection = (idx: number, channelIdOrName: string) => {
    const ch =
      channelById.get(channelIdOrName) ||
      channelByName.get(channelIdOrName.toLowerCase());

    const patch: Partial<OrderFinancialPaymentEntry> = ch
      ? { meioPagamentoId: ch.id, meioPagamentoNome: ch.nome }
      : { meioPagamentoId: undefined, meioPagamentoNome: channelIdOrName };

    const nextEntries = draftEntries.map((entry, i) =>
      i === idx ? { ...entry, ...patch } : entry
    );
    applyDraftEntriesWithNfSync(nextEntries);
  };

  const handleSelectChannelForEntry = (idx: number, channelIdOrName: string) => {
    if (editingOrder) {
      const mismatch = checkChannelUnitMismatch(editingOrder, channelIdOrName);
      if (mismatch) {
        setPendingChannelUnitMismatch({
          mode: 'modal',
          order: editingOrder,
          entryIdx: idx,
          channelIdOrName,
          ...mismatch,
        });
        return;
      }
    }
    applyModalChannelSelection(idx, channelIdOrName);
  };

  const handleAddEntry = () => {
    if (!editingOrder) return;
    const remaining = Math.max(
      0,
      Number((editingOrder.valorTotal - draftReconciliation.valorConciliado).toFixed(2))
    );
    const suggested = suggestChannelForOrder(editingOrder, financialChannels);
    setDraftEntries(prev => [
      ...prev,
      {
        id: `ent-${Date.now()}-${prev.length}`,
        dataPagamento: '',
        dataExtrato: '',
        meioPagamentoId: suggested?.id,
        meioPagamentoNome: suggested?.nome || '',
        valor: remaining,
        referenciaExtrato: '',
      },
    ]);
  };

  const handleCreateInlineChannel = async () => {
    if (savingChannel) return;
    const trimmed = inlineChannelName.trim();
    if (!trimmed) return;
    const unidadeDestinoId = inlineChannelUnitId.trim();
    if (!unidadeDestinoId) {
      alert('Selecione a Unidade de Destino do novo meio de pagamento.');
      return;
    }
    const isBonificado = inlineChannelCat === 'BONIFICADO';
    const newChannel: FinancialPaymentChannel = {
      id: `fin-ch-${Date.now()}`,
      nome: trimmed,
      categoria: inlineChannelCat,
      exigeNfPadrao: !isBonificado,
      unidadeDestinoId,
      ativo: true,
      ordem: financialChannels.length + 1,
    };
    setSavingChannel(true);
    try {
      const saved = (await onSaveFinancialChannel(newChannel)) || newChannel;
      applyModalChannelSelection(inlineChannelTargetIdx, saved.id || saved.nome);
      setShowInlineNewChannel(false);
      setInlineChannelName('');
    } finally {
      setSavingChannel(false);
    }
  };

  const handleSaveRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingOrder || savingRecord) return;

    const normalizedEntries = draftEntries.map(ent => ({
      ...ent,
      meioPagamentoNome: (ent.meioPagamentoNome || '').trim(),
      valor: Math.max(0, Number(ent.valor) || 0),
      referenciaExtrato: ent.referenciaExtrato?.trim() || undefined,
    }));

    const hasMissingChannel = normalizedEntries.some(
      ent => ent.valor > 0 && !ent.meioPagamentoNome
    );
    if (hasMissingChannel) {
      alert('Selecione o meio de pagamento para o valor conciliado.');
      return;
    }

    const hasFutureStatementDate = normalizedEntries.some(
      ent =>
        isFutureDateInput(ent.dataExtrato) ||
        (isEntryCash(ent, financialChannels) &&
          !(ent.dataExtrato || '').trim() &&
          isFutureDateInput(ent.dataPagamento))
    );
    if (hasFutureStatementDate) {
      alert('A data informada no extrato não pode ser futura.');
      return;
    }

    if (draftConciliated) {
      const blockReason = getConciliationBlockReason(editingOrder, normalizedEntries);
      if (blockReason) {
        alert(blockReason);
        return;
      }
    }

    const modalEntriesTotal = Number(
      normalizedEntries.reduce((sum, ent) => sum + ent.valor, 0).toFixed(2)
    );
    const modalHasBonif = normalizedEntries.some(ent =>
      isEntryBonificado(ent, financialChannels)
    );
    const modalSaldoDevedor = modalHasBonif
      ? 0
      : Math.max(0, Number((editingOrder.valorTotal - modalEntriesTotal).toFixed(2)));
    if (draftNfStatus === 'EMITIDA' && !draftConciliated) {
      alert(
        'Só é possível manter ou marcar a Nota Fiscal como Emitida quando o pedido estiver Conciliado.'
      );
      return;
    }
    if (draftNfStatus === 'EMITIDA' && modalSaldoDevedor > 0.009) {
      alert(
        'Só é possível alterar a situação da Nota Fiscal quando o saldo devedor for igual a zero (R$ 0,00).'
      );
      return;
    }

    if (draftNfStatus === 'EMITIDA' && !draftNfDataEmissao) {
      alert('Informe a data de emissão da Nota Fiscal.');
      return;
    }

    const existing = recordsByOrderId.get(editingOrder.id);
    const { nextRecord, orderPaymentSync } = buildOrderFinancialPayload({
      order: editingOrder,
      entries: normalizedEntries,
      manualConciliated: draftConciliated,
      nfStatus: draftNfStatus,
      nfDataEmissao: draftNfDataEmissao,
      nfObservacoes: draftNfObs,
      observacoes: draftObs,
      existing,
    });

    setSavingRecord(true);
    try {
      await onSaveFinancialRecord(nextRecord, orderPaymentSync);
      setInlineDraftsByOrderId(prev => {
        if (!(editingOrder.id in prev)) return prev;
        const copy = { ...prev };
        delete copy[editingOrder.id];
        return copy;
      });
      setIsModalOpen(false);
    } finally {
      setSavingRecord(false);
    }
  };

  const handleSaveChannelForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingChannel) return;
    const nome = (editingChannel.nome || '').trim();
    if (!nome) {
      alert('Informe o nome da forma de pagamento.');
      return;
    }
    const unidadeDestinoId = (editingChannel.unidadeDestinoId || '').trim();
    if (!unidadeDestinoId) {
      alert('Selecione a Unidade de Destino do meio de pagamento.');
      return;
    }
    setSavingChannel(true);
    try {
      await onSaveFinancialChannel({
        id: editingChannel.id || `fin-ch-${Date.now()}`,
        nome,
        categoria: (editingChannel.categoria || 'OUTROS') as FinancialPaymentCategory,
        exigeNfPadrao: editingChannel.exigeNfPadrao !== false,
        unidadeDestinoId,
        ativo: editingChannel.ativo !== false,
        ordem: Number(editingChannel.ordem ?? financialChannels.length + 1),
      });
      setEditingChannel({
        nome: '',
        categoria: 'OUTROS',
        exigeNfPadrao: true,
        unidadeDestinoId: getDefaultChannelUnitId(),
        ativo: true,
        ordem: financialChannels.length + 2,
      });
    } finally {
      setSavingChannel(false);
    }
  };

  const canDeleteChannels = userProfile.role === 'ADMIN';

  const renderConciliationToggle = (
    order: Order,
    record: OrderFinancialRecord | undefined,
    isConciliated: boolean,
    isSaving: boolean,
    canCheck = true,
    isLockedByNf = false,
    onUncheckOverride?: () => void
  ) => (
    <button
      type="button"
      role="checkbox"
      aria-checked={isConciliated}
      aria-label={`Conciliado do pedido ${order.numeroPedido}`}
      title={
        isLockedByNf
          ? 'Nota Fiscal já emitida — volte a NF para "A emitir" para alterar Conciliado'
          : isConciliated
          ? 'Conciliado — clique para desmarcar'
          : canCheck
          ? 'Marcar pedido como Conciliado'
          : 'Só é possível conciliar com saldo devedor zerado (R$ 0,00) e data no extrato'
      }
      disabled={isSaving || isLockedByNf}
      onClick={e => {
        e.stopPropagation();
        if (isConciliated && onUncheckOverride) {
          onUncheckOverride();
          return;
        }
        void handleToggleConciliation(order, record, !isConciliated);
      }}
      className={`inline-flex items-center justify-center w-6 h-6 rounded-md border-2 transition-all disabled:cursor-not-allowed print:hidden ${
        isLockedByNf
          ? isConciliated
            ? 'bg-emerald-600/50 border-emerald-600/50 text-white opacity-60'
            : 'bg-slate-100 border-slate-200 text-transparent opacity-50'
          : isConciliated
          ? 'bg-emerald-600 border-emerald-600 text-white shadow-2xs hover:bg-emerald-700 hover:border-emerald-700 cursor-pointer disabled:opacity-60'
          : canCheck
          ? 'bg-white border-slate-300 text-transparent hover:border-emerald-500 cursor-pointer disabled:opacity-60'
          : 'bg-slate-100 border-slate-200 text-transparent opacity-60 cursor-not-allowed'
      }`}
    >
      <Check className="w-3.5 h-3.5 stroke-[3]" aria-hidden="true" />
    </button>
  );

  const renderInvoiceToggle = (
    order: Order,
    record: OrderFinancialRecord | undefined,
    nfStatus: InvoiceStatus,
    isSaving: boolean,
    canToggleInvoice = true
  ) => {
    const blockedMsg =
      'Marque Conciliado (com saldo devedor zerado) para habilitar a Nota Fiscal';

    if (nfStatus === 'DISPENSADA') {
      return (
        <div
          className="inline-flex flex-col items-center gap-0.5 print:hidden"
          onClick={e => e.stopPropagation()}
        >
          <button
            type="button"
            disabled={isSaving || !canToggleInvoice}
            onClick={() => void handleToggleInvoice(order, record, false)}
            title={
              canToggleInvoice
                ? 'NF Dispensada — clique para voltar para A emitir'
                : blockedMsg
            }
            className={`px-1.5 py-0.5 rounded-full text-[10px] font-semibold border transition-colors ${
              canToggleInvoice
                ? 'bg-slate-100 text-slate-700 border-slate-300 hover:bg-slate-200 cursor-pointer disabled:opacity-60'
                : 'bg-slate-100 text-slate-400 border-slate-200 opacity-50 cursor-not-allowed'
            }`}
          >
            Dispensada
          </button>
        </div>
      );
    }

    const isIssued = nfStatus === 'EMITIDA';
    const canClickCheck = isIssued || canToggleInvoice;
    const checkTitle =
      !isIssued && !canToggleInvoice
        ? blockedMsg
        : isIssued
        ? `${
            record?.nfDataEmissao
              ? `NF Emitida em ${formatDateBR(record.nfDataEmissao)}`
              : 'NF Emitida'
          } — clique para desmarcar (voltar para A emitir)`
        : 'Marcar Nota Fiscal como Emitida';

    return (
      <div
        className="inline-flex flex-col items-center gap-0.5 print:hidden"
        onClick={e => e.stopPropagation()}
      >
        <button
          type="button"
          role="checkbox"
          aria-checked={isIssued}
          aria-label={`Nota Fiscal do pedido ${order.numeroPedido}`}
          title={checkTitle}
          disabled={isSaving || !canClickCheck}
          onClick={e => {
            e.stopPropagation();
            void handleToggleInvoice(order, record, !isIssued);
          }}
          className={`inline-flex items-center justify-center w-6 h-6 rounded-md border-2 transition-all disabled:cursor-not-allowed ${
            isIssued
              ? 'bg-red-600 border-red-600 text-white shadow-2xs hover:bg-red-700 hover:border-red-700 cursor-pointer disabled:opacity-60'
              : canToggleInvoice
              ? 'bg-white border-slate-300 text-transparent hover:border-red-500 cursor-pointer disabled:opacity-60'
              : 'bg-slate-100 border-slate-200 text-transparent opacity-60 cursor-not-allowed'
          }`}
        >
          <Check className="w-3.5 h-3.5 stroke-[3]" aria-hidden="true" />
        </button>
        {isIssued && record?.nfDataEmissao && (
          <span className="text-[9px] font-mono text-red-700">
            {formatDateBR(record.nfDataEmissao)}
          </span>
        )}
      </div>
    );
  };

  const renderOrderItemsSummary = (order: Order) => {
    const items = order.itens || [];
    const itemsSubtotal = items.reduce((sum, item) => {
      const qty = Number(item.quantidade) || 0;
      const unitPrice = Number(item.precoUnitario) || 0;
      const lineTotal =
        item.subtotal !== undefined && item.subtotal !== null
          ? Number(item.subtotal) || 0
          : qty * unitPrice;
      return sum + lineTotal;
    }, 0);
    const subtotalProdutos =
      Number(order.valorSubtotal) > 0 ? Number(order.valorSubtotal) : itemsSubtotal;
    const frete = Number(order.taxaEntrega) || 0;
    const desconto = Number(order.desconto) || 0;
    const totalPedido = Number(order.valorTotal) || 0;

    return (
      <div className="bg-emerald-50 border border-emerald-200 rounded-lg overflow-hidden shadow-2xs">
        <div className="bg-emerald-100/80 border-b border-emerald-200 px-3 py-1.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold text-slate-800">
              Resumo do Pedido {order.numeroPedido}
            </span>
            <span className="px-1.5 py-0.5 rounded-full bg-emerald-200/70 text-emerald-900 text-[10px] font-mono font-semibold">
              {items.length} {items.length === 1 ? 'item' : 'itens'}
            </span>
          </div>
          <span
            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
              order.tipoEntrega === 'DELIVERY'
                ? 'bg-blue-50 text-blue-700 border-blue-200'
                : 'bg-amber-50 text-amber-700 border-amber-200'
            }`}
          >
            {order.tipoEntrega === 'DELIVERY' ? 'Delivery' : 'Retirada'}
          </span>
        </div>

        <div className="overflow-x-auto max-w-full">
          <table className="w-full text-left border-collapse text-[11px]">
            <thead className="bg-emerald-100/50 border-b border-emerald-200 text-[10px] font-mono uppercase tracking-tight text-emerald-800">
              <tr>
                <th className="py-1.5 px-3 font-semibold">Produto</th>
                <th className="py-1.5 px-2 font-semibold text-right whitespace-nowrap">Qtd.</th>
                <th className="py-1.5 px-2 font-semibold text-right whitespace-nowrap">
                  Valor Unit.
                </th>
                <th className="py-1.5 px-3 font-semibold text-right whitespace-nowrap">
                  Valor Total
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-emerald-200/60">
              {items.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-3 px-3 text-center text-slate-400 italic">
                    Nenhum produto registrado neste pedido.
                  </td>
                </tr>
              ) : (
                items.map((item, idx) => {
                  const prod = productMap.get(item.produtoId);
                  const qty = Number(item.quantidade) || 0;
                  const unitPrice = Number(item.precoUnitario) || 0;
                  const lineTotal =
                    item.subtotal !== undefined && item.subtotal !== null
                      ? Number(item.subtotal) || 0
                      : qty * unitPrice;

                  return (
                    <tr key={item.id || `${order.id}-item-${idx}`} className="bg-emerald-50/70">
                      <td className="py-1.5 px-3 text-slate-800">
                        <div className="font-semibold">
                          {prod?.descricao || 'Produto não identificado'}
                        </div>
                        {item.observacoes && (
                          <div className="text-[10px] text-slate-500">{item.observacoes}</div>
                        )}
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono text-slate-700 whitespace-nowrap">
                        {qty}
                        {prod?.unidade ? ` ${prod.unidade}` : ''}
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono text-slate-700 whitespace-nowrap">
                        R$ {formatCurrencyBR(unitPrice)}
                      </td>
                      <td className="py-1.5 px-3 text-right font-mono font-semibold text-slate-900 whitespace-nowrap">
                        R$ {formatCurrencyBR(lineTotal)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="px-3 py-2 bg-emerald-100/60 border-t border-emerald-200 flex flex-wrap items-center justify-end gap-x-5 gap-y-1 text-[11px] font-mono">
          <span className="text-slate-600">
            Subtotal Produtos:{' '}
            <strong className="text-slate-800">R$ {formatCurrencyBR(subtotalProdutos)}</strong>
          </span>
          <span className="text-slate-600">
            Frete:{' '}
            <strong className="text-slate-800">R$ {formatCurrencyBR(frete)}</strong>
            {order.tipoEntrega === 'RETIRADA' && frete <= 0 && (
              <span className="text-[10px] font-sans text-slate-500 ml-1">(Retirada)</span>
            )}
          </span>
          {desconto > 0 && (
            <span className="text-rose-700">
              Desconto:{' '}
              <strong>- R$ {formatCurrencyBR(desconto)}</strong>
            </span>
          )}
          <span className="text-slate-900 text-xs">
            Total do Pedido:{' '}
            <strong className="font-bold">R$ {formatCurrencyBR(totalPedido)}</strong>
          </span>
        </div>
      </div>
    );
  };

  const getOrderRowMetrics = (order: Order, record?: OrderFinancialRecord) => {
    const entries = getOrderTableEntries(order, record);
    const draftTotals = computeConciliatedTotals(order, entries, financialChannels);
    const entriesTotal = Number(
      entries.reduce((sum, e) => sum + Math.max(0, Number(e.valor) || 0), 0).toFixed(2)
    );
    const saldoDevedor = draftTotals.hasBonificado
      ? 0
      : Math.max(0, Number((order.valorTotal - entriesTotal).toFixed(2)));
    const displayConciliated =
      record?.valorConciliado && record.valorConciliado > 0
        ? record.valorConciliado
        : draftTotals.valorValidadoExtrato;
    return { entries, draftTotals, entriesTotal, saldoDevedor, displayConciliated };
  };

  const getGroupTotals = (
    items: Array<{ order: Order; record?: OrderFinancialRecord }>
  ): { totalPedido: number; totalExtrato: number } => {
    let totalPedido = 0;
    let totalExtrato = 0;
    for (const { order, record } of items) {
      totalPedido += Number(order.valorTotal) || 0;
      totalExtrato += getOrderRowMetrics(order, record).entriesTotal;
    }
    return {
      totalPedido: Number(totalPedido.toFixed(2)),
      totalExtrato: Number(totalExtrato.toFixed(2)),
    };
  };

  const getOrderBillingUnit = (order: Order) => {
    const preferredId = resolveOrderBillingUnitId(order);
    const resolvedUnit = unitMap.get(preferredId) || unitMap.get(order.unidadeOrigemId);
    return {
      unidadeId: resolvedUnit?.id || preferredId,
      unidadeNome: resolvedUnit?.nome || 'Unidade Não Identificada',
    };
  };

  const sortedBillingUnits = useMemo(
    () => [...units].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
    [units]
  );

  const billingReportData: FaturamentoReportData = useMemo(() => {
    const unitLabel =
      billingReportUnitId === 'all'
        ? 'Todas as Unidades'
        : unitMap.get(billingReportUnitId)?.nome || 'Unidade';
    const statementPeriodLabel =
      billingReportStartDate || billingReportEndDate
        ? `${billingReportStartDate ? formatDateBR(billingReportStartDate) : 'Início'} até ${
            billingReportEndDate ? formatDateBR(billingReportEndDate) : 'Hoje'
          }`
        : 'Todas as datas';
    const filterLabel = BILLING_REPORT_STATUS_LABELS[billingReportStatus];
    const dateFilterLabel =
      billingReportStartDate || billingReportEndDate
        ? 'Por Data do Extrato'
        : 'Todos os Períodos';

    if (
      !isBillingReportModalOpen ||
      (billingReportStartDate &&
        billingReportEndDate &&
        billingReportStartDate > billingReportEndDate)
    ) {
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

    const sourceList = orders
      .filter(order => order.status !== 'CANCELADO' && !isReplenishmentOrder(order))
      .map(order => ({
        order,
        record: recordsByOrderId.get(order.id),
      }));

    const rows: FaturamentoReportRow[] = [];
    const bonificadoRows: FaturamentoBonificadoRow[] = [];

    for (const { order, record } of sourceList) {
      const billingUnit = getOrderBillingUnit(order);
      if (billingReportUnitId !== 'all' && billingUnit.unidadeId !== billingReportUnitId) {
        continue;
      }

      const isBonifiedForReport =
        Boolean(order.bonificado) || isOrderPureBonified(order, record, financialChannels);
      if (isBonifiedForReport) {
        const dataPedidoIso =
          toLocalDateInput(order.dataPedido || '') ||
          toLocalDateInput(record?.dataPagamento || '');
        if (billingReportStartDate || billingReportEndDate) {
          if (!dataPedidoIso) continue;
          if (billingReportStartDate && dataPedidoIso < billingReportStartDate) continue;
          if (billingReportEndDate && dataPedidoIso > billingReportEndDate) continue;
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

      if (billingReportStatus === 'CONCILIADO') {
        if (getEffectiveReconciliationStatus(order, record) !== 'CONCILIADO') continue;
      } else if (billingReportStatus === 'NAO_CONCILIADO') {
        if (getEffectiveReconciliationStatus(order, record) === 'CONCILIADO') continue;
      } else if (billingReportStatus === 'NF_EMITIDA') {
        if (getEffectiveInvoiceStatus(record) !== 'EMITIDA') continue;
      } else if (billingReportStatus === 'NF_PENDENTE') {
        if (getEffectiveInvoiceStatus(record) !== 'PENDENTE') continue;
      }

      const { entries, entriesTotal, saldoDevedor } = getOrderRowMetrics(order, record);

      const rawStatementDates = entries
        .map(ent => {
          const isCash = isEntryCash(ent, financialChannels);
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

      if (billingReportStartDate || billingReportEndDate) {
        if (!dataExtratoIso) continue;
        if (billingReportStartDate && dataExtratoIso < billingReportStartDate) continue;
        if (billingReportEndDate && dataExtratoIso > billingReportEndDate) continue;
      }

      const activeChannelNames = Array.from(
        new Set(
          entries
            .filter(
              ent =>
                (Number(ent.valor) || 0) > 0 ||
                Boolean((ent.dataExtrato || '').trim()) ||
                Boolean((ent.dataPagamento || '').trim()) ||
                isEntryBonificado(ent, financialChannels)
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
        saldoAReceber: saldoDevedor,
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
      const dateCmp = (a.dataPedidoIso || '9999-99-99').localeCompare(b.dataPedidoIso || '9999-99-99');
      if (dateCmp !== 0) return dateCmp;
      return a.numeroPedido.localeCompare(b.numeroPedido, 'pt-BR', { numeric: true, sensitivity: 'base' });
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
    isBillingReportModalOpen,
    billingReportUnitId,
    billingReportStatus,
    billingReportStartDate,
    billingReportEndDate,
    orders,
    recordsByOrderId,
    unitMap,
    financialChannels,
    inlineDraftsByOrderId,
  ]);

  const validateBillingDateRange = (): boolean => {
    if (
      billingReportStartDate &&
      billingReportEndDate &&
      billingReportStartDate > billingReportEndDate
    ) {
      alert('A data inicial do extrato não pode ser maior que a data final.');
      return false;
    }
    return true;
  };

  const handleOpenBillingPreview = async () => {
    if (!validateBillingDateRange() || preparingBillingPreview) return;
    setPreparingBillingPreview(true);
    clearBillingPreview();
    try {
      const { buildFaturamentoPdfBlob } = await import('../utils/faturamentoReportPdf');
      const blob = buildFaturamentoPdfBlob(billingReportData);
      billingPdfBlobRef.current = blob;
      setBillingPdfPreviewUrl(URL.createObjectURL(blob));
      setBillingPreviewTab('pdf');
      setBillingReportStep('preview');
    } finally {
      setPreparingBillingPreview(false);
    }
  };

  const handleExportBillingPdf = async () => {
    if (!validateBillingDateRange()) return;
    setExportingBillingFormat('PDF');
    try {
      if (billingReportStep === 'preview' && billingPdfBlobRef.current) {
        const { downloadFaturamentoPdfBlob } = await import('../utils/faturamentoReportPdf');
        downloadFaturamentoPdfBlob(billingPdfBlobRef.current);
      } else {
        const { exportFaturamentoPdf } = await import('../utils/faturamentoReportPdf');
        exportFaturamentoPdf(billingReportData);
      }
    } finally {
      setExportingBillingFormat(null);
    }
  };

  const handleExportBillingExcel = async () => {
    if (!validateBillingDateRange()) return;
    setExportingBillingFormat('XLSX');
    try {
      const { exportFaturamentoStyledExcel } = await import('../utils/faturamentoReportExcel');
      exportFaturamentoStyledExcel(billingReportData);
    } finally {
      setExportingBillingFormat(null);
    }
  };

  const renderOrderNumberControl = (order: Order) => (
    <div className="inline-flex flex-wrap items-center gap-1">
      {onOpenOrderInPedidos ? (
        <button
          type="button"
          onClick={e => {
            e.stopPropagation();
            onOpenOrderInPedidos(order, true);
          }}
          title="Abrir edição do pedido"
          className="text-brand-700 hover:text-brand-900 hover:underline cursor-pointer text-left font-mono font-bold print:text-slate-900 print:no-underline"
        >
          {order.numeroPedido}
        </button>
      ) : (
        <span>{order.numeroPedido}</span>
      )}
      {order.bonificado && (
        <span
          title={getBonificadoMotivoLabel(order.bonificadoMotivo)}
          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-purple-100 text-purple-800 border border-purple-200 text-[9px] font-bold"
        >
          <Gift className="w-2.5 h-2.5" />
          Bonificado
        </span>
      )}
    </div>
  );

  const getUnitBadgeClasses = (unidadeId: string, unitName: string): string =>
    getUnitColorScheme(unidadeId, units, unitName).badge;

  const renderUnitBadge = (
    unidadeId: string,
    unitName: string,
    maxWidthClass = 'max-w-[95px]',
    tooltip?: string,
    icon?: 'truck' | 'store'
  ) => (
    <span
      className={`inline-flex items-center gap-1 ${maxWidthClass} px-2 py-0.5 rounded-full text-[10px] font-semibold border ${getUnitBadgeClasses(
        unidadeId,
        unitName
      )}`}
      title={tooltip || unitName}
    >
      {icon === 'truck' && <Truck className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />}
      {icon === 'store' && <Store className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />}
      <span className="truncate">{unitName}</span>
    </span>
  );

  const renderOrderPaymentMethodBadge = (order: Order) => {
    const label = ORDER_PAYMENT_METHOD_LABELS[order.formaPagamento] || order.formaPagamento;
    const badgeClass =
      ORDER_PAYMENT_METHOD_BADGES[order.formaPagamento] ||
      'bg-slate-100 text-slate-700 border-slate-300';
    return (
      <span
        className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold border whitespace-nowrap ${badgeClass}`}
      >
        {label}
      </span>
    );
  };

  const getPaymentChannelUnitsForEntries = (
    entries: OrderFinancialPaymentEntry[]
  ): Array<{ id: string; nome: string }> => {
    const seen = new Set<string>();
    const result: Array<{ id: string; nome: string }> = [];
    for (const ent of entries) {
      const ch =
        (ent.meioPagamentoId ? channelById.get(ent.meioPagamentoId) : undefined) ||
        (ent.meioPagamentoNome ? channelByName.get(ent.meioPagamentoNome.toLowerCase()) : undefined);
      const unitId = ch?.unidadeDestinoId;
      if (!unitId || seen.has(unitId)) continue;
      seen.add(unitId);
      result.push({
        id: unitId,
        nome: unitMap.get(unitId)?.nome || 'Unidade',
      });
    }
    return result;
  };

  const renderChannelSelectOptions = (
    order: Order,
    entry: OrderFinancialPaymentEntry,
    inactiveSuffix = ''
  ) => {
    const orderDestUnitId = resolveOrderBillingUnitId(order);
    const orderDestUnitName = unitMap.get(orderDestUnitId)?.nome || 'Unidade do pedido';
    const matchingChannels = activeChannels.filter(
      ch => ch.unidadeDestinoId === orderDestUnitId || !ch.unidadeDestinoId
    );
    const otherUnitChannels = activeChannels.filter(
      ch => Boolean(ch.unidadeDestinoId && ch.unidadeDestinoId !== orderDestUnitId)
    );
    const hasLegacySelected =
      Boolean(entry.meioPagamentoNome) &&
      !activeChannels.some(
        c =>
          c.id === entry.meioPagamentoId ||
          c.nome.toLowerCase() === entry.meioPagamentoNome.toLowerCase()
      );

    return (
      <>
        {otherUnitChannels.length > 0 ? (
          <>
            {matchingChannels.length > 0 && (
              <optgroup label={`Unidade de destino (${orderDestUnitName})`}>
                {matchingChannels.map(ch => (
                  <option
                    key={ch.id}
                    value={ch.id}
                    className={getStatementChannelTextColorClass(ch, ch.nome)}
                  >
                    {ch.nome}
                  </option>
                ))}
              </optgroup>
            )}
            <optgroup label="Outras unidades (alerta ao selecionar)">
              {otherUnitChannels.map(ch => {
                const chUnitName =
                  (ch.unidadeDestinoId && unitMap.get(ch.unidadeDestinoId)?.nome) ||
                  'Outra unidade';
                return (
                  <option
                    key={ch.id}
                    value={ch.id}
                    className={getStatementChannelTextColorClass(ch, ch.nome)}
                  >
                    {ch.nome} ({chUnitName})
                  </option>
                );
              })}
            </optgroup>
          </>
        ) : (
          activeChannels.map(ch => (
            <option
              key={ch.id}
              value={ch.id}
              className={getStatementChannelTextColorClass(ch, ch.nome)}
            >
              {ch.nome}
            </option>
          ))
        )}
        {hasLegacySelected && (
          <option
            value={entry.meioPagamentoNome}
            className={getStatementChannelTextColorClass(undefined, entry.meioPagamentoNome)}
          >
            {entry.meioPagamentoNome}
            {inactiveSuffix}
          </option>
        )}
      </>
    );
  };

  const renderOrderPaymentStatusBadge = (order: Order, payStatus: PaymentStatus) => {
    const isPaid = payStatus === 'PAGO';
    const isPartial = payStatus === 'SINAL';
    const label = isPaid ? 'Pago' : isPartial ? 'Não pago (Sinal)' : 'Não pago';
    const badgeClass = isPaid
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
      : isPartial
      ? 'bg-sky-50 text-sky-700 border-sky-200'
      : 'bg-rose-50 text-rose-700 border-rose-200';
    const title = isPartial
      ? `Sinal pago: R$ ${formatCurrencyBR(getOrderPaidAmount(order))}`
      : label;

    return (
      <span
        className={`inline-block px-1.5 py-0.5 rounded-full text-[9px] font-sans font-semibold border whitespace-nowrap ${badgeClass}`}
        title={title}
      >
        {label}
      </span>
    );
  };

  const activeFilterBadgeText = (() => {
    const statusLabels: Record<FinancialStatusFilter, string> = {
      TODOS: 'Todos',
      PENDENTES_GERAL: 'Pendentes (Conc./NF)',
      PRONTOS_PARA_NF: 'Prontos p/ Emitir NF',
      PENDENTE_CONCILIACAO: 'Pendente Conciliação',
      PENDENTE_NF: 'Pendente de NF',
      CONCLUIDOS: 'Conciliado + NF OK',
    };
    const parts = [statusLabels[statusFilter] || statusFilter];
    if (orderDateFilter !== 'TODOS') {
      parts.push(`Pedido: ${DATE_FILTER_LABELS[orderDateFilter]}`);
    }
    if (statementDateFilter !== 'TODOS') {
      parts.push(`Extrato: ${DATE_FILTER_LABELS[statementDateFilter]}`);
    }
    if (channelColumnFilter !== 'TODOS') {
      const chLabel =
        channelColumnFilter === 'SEM_MEIO'
          ? 'Sem meio'
          : financialChannels.find(
              c => c.id === channelColumnFilter || c.nome === channelColumnFilter
            )?.nome || channelColumnFilter;
      parts.push(`Meio: ${chLabel}`);
    }
    if (paymentStatusFilter !== 'TODOS') {
      const payFilterLabels: Record<FinancialPaymentStatusFilter, string> = {
        TODOS: '',
        PAGO: 'Pagto: Pago',
        NAO_PAGO: 'Pagto: Não pago',
        SINAL: 'Pagto: Não pago (Sinal)',
      };
      parts.push(payFilterLabels[paymentStatusFilter]);
    }
    if (destinationUnitFilter !== 'TODOS') {
      parts.push(`Destino: ${unitMap.get(destinationUnitFilter)?.nome || 'Unidade'}`);
    }
    if (searchTerm.trim()) {
      parts.push(`Busca: "${searchTerm.trim()}"`);
    }
    return `${filteredRows.length} pedidos • ${parts.join(' • ')}`;
  })();

  const paymentStatusFilterOptions = [
    { value: 'TODOS', label: 'Pagto: Todos' },
    { value: 'PAGO', label: 'Pagto: Pago' },
    { value: 'NAO_PAGO', label: 'Pagto: Não pago' },
    { value: 'SINAL', label: 'Pagto: Não pago (Sinal)' },
  ];

  const destinationUnitFilterOptions = [
    { value: 'TODOS', label: 'Destino: Todas' },
    ...units
      .filter(u => u.ativo || u.id === destinationUnitFilter)
      .map(u => ({ value: u.id, label: u.nome })),
  ];

  const moduleTabs = (
    <div
      role="tablist"
      aria-label="Módulos do Financeiro"
      className="inline-flex h-8 items-center rounded-lg bg-slate-100 p-0.5 border border-slate-200 shrink-0"
    >
      <button
        type="button"
        role="tab"
        aria-selected={activeModuleTab === 'pedidos_nf'}
        onClick={() => setActiveModuleTab('pedidos_nf')}
        className={`h-full px-2.5 rounded-md text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
          activeModuleTab === 'pedidos_nf'
            ? 'bg-white text-slate-900 shadow-xs'
            : 'text-slate-600 hover:text-slate-900'
        }`}
      >
        <Receipt className="w-3.5 h-3.5 shrink-0" />
        <span>Pedidos &amp; NF</span>
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={activeModuleTab === 'conciliacao'}
        onClick={() => setActiveModuleTab('conciliacao')}
        className={`h-full px-2.5 rounded-md text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
          activeModuleTab === 'conciliacao'
            ? 'bg-white text-emerald-700 shadow-xs'
            : 'text-slate-600 hover:text-slate-900'
        }`}
      >
        <Landmark className="w-3.5 h-3.5 shrink-0" />
        <span>Conciliação</span>
      </button>
    </div>
  );

  return (
    <div className="flex-1 min-h-0 min-w-0 w-full flex flex-col h-full bg-[#f8f9ff] overflow-hidden">
      {activeModuleTab === 'conciliacao' ? (
        <ConciliacaoTab
          orders={orders}
          units={units}
          financialChannels={financialChannels}
          financialRecords={financialRecords}
          userProfile={userProfile}
          onSaveFinancialRecord={onSaveFinancialRecord}
          onVerifyPin={onVerifyPin}
          getOrderRowMetrics={getOrderRowMetrics}
          renderConciliationToggle={renderConciliationToggle}
          renderInvoiceToggle={renderInvoiceToggle}
          moduleTabs={moduleTabs}
        />
      ) : (
        <>
      {/* Header */}
      <div className="shrink-0 min-w-0 flex flex-col md:flex-row md:flex-wrap md:items-center justify-between md:bg-white md:border-b md:border-[#e2e8f0] md:px-4 lg:px-5 md:py-2.5 md:gap-2 print:hidden">
        <div className="bg-white border-b border-[#e2e8f0] px-3 py-2.5 md:p-0 md:bg-transparent md:border-b-0 min-w-0">
          <h1 className="text-xl font-bold text-[#0f172a] font-sans flex flex-wrap items-center gap-2 min-w-0">
            <span>Financeiro</span>
            <span
              className="text-xs font-mono font-semibold px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-800 max-w-full truncate"
              title={activeFilterBadgeText}
            >
              {activeFilterBadgeText}
            </span>
          </h1>
        </div>

        <div className="bg-white border-b border-[#e2e8f0] px-3 py-2 md:p-0 md:bg-transparent md:border-b-0 flex flex-wrap items-center gap-2 min-w-0">
          {moduleTabs}
          <ViewModeToggle
            value={viewMode}
            onChange={m => setViewMode(m === 'TABLE' ? 'TABLE' : 'CARDS')}
          />

          <button
            type="button"
            onClick={() => {
              if (!editingChannel.id && !editingChannel.unidadeDestinoId) {
                setEditingChannel(prev => ({
                  ...prev,
                  unidadeDestinoId: getDefaultChannelUnitId(),
                }));
              }
              setIsChannelsModalOpen(true);
            }}
            title="Gerenciar Meios de Pagamento"
            aria-label="Gerenciar Meios de Pagamento"
            className="flex items-center justify-center h-8 w-8 p-0 text-slate-800 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg transition-colors shadow-2xs cursor-pointer"
          >
            <CreditCard className="w-4 h-4 text-brand-600" />
          </button>

          <button
            type="button"
            onClick={() => {
              clearBillingPreview();
              setBillingReportStep('config');
              setBillingPreviewTab('pdf');
              setBillingReportUnitId(activeUnitId);
              setIsBillingReportModalOpen(true);
            }}
            title="Gerar Relatório de Faturamento (PDF / XLSX)"
            aria-label="Relatório de Faturamento"
            className="flex items-center justify-center h-8 w-8 p-0 text-white bg-brand-600 hover:bg-brand-700 rounded-lg transition-colors shadow-xs cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setIsFinanceiroReportModalOpen(true)}
            title="Exportar Relatório Financeiro (PDF / XLSX)"
            aria-label="Exportar Relatório Financeiro (PDF / XLSX)"
            className="flex items-center justify-center h-8 w-8 p-0 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors shadow-xs cursor-pointer"
          >
            <Download className="w-4 h-4 text-slate-500" />
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            title="Imprimir"
            aria-label="Imprimir"
            className="flex items-center justify-center h-8 w-8 p-0 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors shadow-xs cursor-pointer"
          >
            <Printer className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="shrink-0 min-w-0 flex flex-col md:flex-row md:flex-wrap md:items-center justify-between md:bg-white/70 md:border-b md:border-[#e2e8f0] md:px-4 lg:px-5 md:py-2 md:gap-2 print:hidden">
        {viewMode === 'CARDS' ? (
          <div className="bg-white/70 border-b border-[#e2e8f0] px-3 py-2 md:p-0 md:bg-transparent md:border-b-0 flex items-center w-full md:w-auto md:max-w-full min-w-0 overflow-hidden">
            <HybridFilterSort
              dateLabel="Data do Pedido:"
              dateValue={orderDateFilter}
              onDateChange={v => setOrderDateFilter(v as FinancialDateFilter)}
              dateActive={orderDateFilter !== 'TODOS'}
              dateOptions={[
                { value: 'TODOS', label: 'Pedido: Todo o Período' },
                { value: 'MES_ATUAL', label: 'Pedido: Mês Atual' },
                { value: 'ULTIMOS_30_DIAS', label: 'Pedido: Últimos 30d' },
                { value: 'ULTIMOS_7_DIAS', label: 'Pedido: Últimos 7d' },
              ]}
              secondDateLabel="Data do Extrato:"
              secondDateValue={statementDateFilter}
              onSecondDateChange={v => setStatementDateFilter(v as FinancialDateFilter)}
              secondDateActive={statementDateFilter !== 'TODOS'}
              secondDateOptions={[
                { value: 'TODOS', label: 'Extrato: Todo o Período' },
                { value: 'MES_ATUAL', label: 'Extrato: Mês Atual' },
                { value: 'ULTIMOS_30_DIAS', label: 'Extrato: Últimos 30d' },
                { value: 'ULTIMOS_7_DIAS', label: 'Extrato: Últimos 7d' },
              ]}
              filterLabel="Situação:"
              filterValue={statusFilter}
              onFilterChange={v => setStatusFilter(v as FinancialStatusFilter)}
              filterActive={statusFilter !== 'TODOS'}
              filterOptions={[
                { value: 'PENDENTES_GERAL', label: 'Pendentes (Conc./NF)' },
                { value: 'PRONTOS_PARA_NF', label: 'Prontos p/ Emitir NF' },
                { value: 'PENDENTE_CONCILIACAO', label: 'Pendente Conciliação' },
                { value: 'PENDENTE_NF', label: 'Pendente de NF' },
                { value: 'CONCLUIDOS', label: 'Conciliado + NF OK' },
                { value: 'TODOS', label: 'Todos' },
              ]}
              secondFilterLabel="Pagamento:"
              secondFilterValue={paymentStatusFilter}
              onSecondFilterChange={v =>
                setPaymentStatusFilter(v as FinancialPaymentStatusFilter)
              }
              secondFilterActive={paymentStatusFilter !== 'TODOS'}
              secondFilterOptions={paymentStatusFilterOptions}
              thirdFilterLabel="Destino:"
              thirdFilterValue={destinationUnitFilter}
              onThirdFilterChange={setDestinationUnitFilter}
              thirdFilterActive={destinationUnitFilter !== 'TODOS'}
              thirdFilterOptions={destinationUnitFilterOptions}
              sortValue={sortBy}
              onSortChange={v => setSortBy(v as FinancialSortBy)}
              sortOptions={[
                { value: 'DATA_PEDIDO_ASC', label: 'Data Pedido ↑' },
                { value: 'DATA_PEDIDO_DESC', label: 'Data Pedido ↓' },
                { value: 'PRIORIDADE_NF', label: 'Prioridade NF / Entrega ↑' },
                { value: 'DATA_EXTRATO_DESC', label: 'Data Extrato ↓' },
                { value: 'DATA_EXTRATO_ASC', label: 'Data Extrato ↑' },
                { value: 'VALOR_DESC', label: 'Maior Valor' },
                { value: 'VALOR_ASC', label: 'Menor Valor' },
                { value: 'SALDO_DESC', label: 'Maior Saldo Pendente' },
                { value: 'CLIENTE_ASC', label: 'Cliente (A-Z)' },
                { value: 'CLIENTE_DESC', label: 'Cliente (Z-A)' },
              ]}
              groupValue={groupBy}
              onGroupChange={v => setGroupBy(v as FinancialGroupBy)}
              groupOptions={[
                { value: 'PENDENCIA', label: 'Pendência' },
                { value: 'MEIO_PAGAMENTO', label: 'Meio Pagamento' },
                { value: 'LOJA_ORIGEM', label: 'Loja Origem' },
                { value: 'SITUACAO_NF', label: 'Situação NF' },
                { value: 'DATA_EXTRATO', label: 'Data Extrato' },
                { value: 'DATA_PEDIDO', label: 'Data Pedido' },
                { value: 'NENHUM', label: 'Sem Agrupamento' },
              ]}
              hasActiveFilters={
                orderDateFilter !== 'TODOS' ||
                statementDateFilter !== 'TODOS' ||
                statusFilter !== 'TODOS' ||
                channelColumnFilter !== 'TODOS' ||
                paymentStatusFilter !== 'TODOS' ||
                destinationUnitFilter !== 'TODOS' ||
                searchTerm.trim() !== ''
              }
              onResetFilters={() => {
                setOrderDateFilter('TODOS');
                setStatementDateFilter('TODOS');
                setStatusFilter('TODOS');
                setChannelColumnFilter('TODOS');
                setPaymentStatusFilter('TODOS');
                setDestinationUnitFilter('TODOS');
                setSearchTerm('');
              }}
            />
          </div>
        ) : (
          <div className="bg-white/70 border-b border-[#e2e8f0] px-3 py-2 md:p-0 md:bg-transparent md:border-b-0 flex flex-wrap items-center gap-2 w-full md:w-auto min-w-0">
            <div
              className="relative flex items-center gap-1.5 h-9 bg-slate-50 border border-slate-200 rounded-lg pl-2.5 pr-7 shadow-2xs shrink-0"
              title="Agrupar por"
            >
              <Layers className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <select
                value={groupBy}
                onChange={e => setGroupBy(e.target.value as FinancialGroupBy)}
                aria-label="Agrupar por"
                className="appearance-none bg-transparent py-1 pr-4 -mr-4 text-xs leading-normal font-bold text-slate-800 focus:outline-none cursor-pointer"
              >
                <option value="PENDENCIA">Pendência</option>
                <option value="MEIO_PAGAMENTO">Meio Pagamento</option>
                <option value="LOJA_ORIGEM">Loja Origem</option>
                <option value="SITUACAO_NF">Situação NF</option>
                <option value="DATA_EXTRATO">Data Extrato</option>
                <option value="DATA_PEDIDO">Data Pedido</option>
                <option value="NENHUM">Sem Agrupamento</option>
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
            </div>

            <div
              className={`relative flex items-center gap-1.5 h-9 border rounded-lg pl-2.5 pr-7 shadow-2xs shrink-0 ${
                paymentStatusFilter !== 'TODOS'
                  ? 'bg-blue-50/80 border-blue-300'
                  : 'bg-slate-50 border-slate-200'
              }`}
              title="Filtrar por status de pagamento"
            >
              <Filter
                className={`w-3.5 h-3.5 shrink-0 ${
                  paymentStatusFilter !== 'TODOS' ? 'text-blue-600' : 'text-slate-500'
                }`}
              />
              <select
                value={paymentStatusFilter}
                onChange={e =>
                  setPaymentStatusFilter(e.target.value as FinancialPaymentStatusFilter)
                }
                aria-label="Filtrar por status de pagamento"
                className="appearance-none bg-transparent py-1 pr-4 -mr-4 text-xs leading-normal font-bold text-slate-800 focus:outline-none cursor-pointer"
              >
                {paymentStatusFilterOptions.map(opt => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
            </div>

            <div
              className={`relative flex items-center gap-1.5 h-9 border rounded-lg pl-2.5 pr-7 shadow-2xs shrink-0 ${
                destinationUnitFilter !== 'TODOS'
                  ? 'bg-blue-50/80 border-blue-300'
                  : 'bg-slate-50 border-slate-200'
              }`}
              title="Filtrar por unidade de destino"
            >
              <Store
                className={`w-3.5 h-3.5 shrink-0 ${
                  destinationUnitFilter !== 'TODOS' ? 'text-blue-600' : 'text-slate-500'
                }`}
              />
              <select
                value={destinationUnitFilter}
                onChange={e => setDestinationUnitFilter(e.target.value)}
                aria-label="Filtrar por unidade de destino"
                className="appearance-none bg-transparent py-1 pr-4 -mr-4 text-xs leading-normal font-bold text-slate-800 focus:outline-none cursor-pointer"
              >
                {destinationUnitFilterOptions.map(opt => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
            </div>

            {(orderDateFilter !== 'TODOS' ||
              statementDateFilter !== 'TODOS' ||
              statusFilter !== 'TODOS' ||
              channelColumnFilter !== 'TODOS' ||
              paymentStatusFilter !== 'TODOS' ||
              destinationUnitFilter !== 'TODOS' ||
              searchTerm.trim() !== '') && (
              <button
                type="button"
                onClick={() => {
                  setOrderDateFilter('TODOS');
                  setStatementDateFilter('TODOS');
                  setStatusFilter('TODOS');
                  setChannelColumnFilter('TODOS');
                  setPaymentStatusFilter('TODOS');
                  setDestinationUnitFilter('TODOS');
                  setSearchTerm('');
                }}
                title="Limpar filtros"
                className="inline-flex items-center gap-1 h-9 px-2.5 rounded-lg border border-rose-200 bg-rose-50/70 hover:bg-rose-100 text-rose-700 text-xs font-semibold transition-colors cursor-pointer shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Limpar filtros</span>
              </button>
            )}
          </div>
        )}

        <div className="bg-white/70 border-b border-[#e2e8f0] px-3 py-2 md:p-0 md:bg-transparent md:border-b-0 w-full md:flex-1 md:min-w-[140px] md:max-w-xs">
          <SearchInput
            value={searchTerm}
            onChange={setSearchTerm}
            placeholder="Buscar pedido, cliente, valor, meio ou NF..."
          />
        </div>
      </div>

      {/* Main Content */}
      <div
        className={
          viewMode === 'TABLE'
            ? 'flex-1 min-h-0 min-w-0 flex flex-col p-2.5 sm:p-3 gap-2.5 overflow-hidden'
            : 'flex-1 min-h-0 min-w-0 overflow-y-auto overflow-x-hidden p-2.5 sm:p-3 space-y-3'
        }
      >
        {/* Visualização Cards (Mobile padrão + alternável no Desktop) */}
        {viewMode === 'CARDS' && (
          <div className="space-y-5 print:hidden">
            {filteredRows.length === 0 ? (
              <div className="py-12 text-center text-slate-400 bg-white rounded-xl border border-slate-200">
                <Receipt className="w-8 h-8 mx-auto text-slate-300 mb-2" />
                <p className="text-xs">Nenhum pedido encontrado neste filtro financeiro.</p>
              </div>
            ) : (
              groupedRows.map(group => {
                const expanded = isGroupExpanded(group.label, groupBy !== 'NENHUM');
                const { totalPedido, totalExtrato } = getGroupTotals(group.items);
                return (
                  <div key={group.label} className="space-y-2.5">
                    {groupBy !== 'NENHUM' && (
                      <button
                        type="button"
                        onClick={() => toggleGroup(group.label)}
                        className="w-full max-w-full min-w-0 flex flex-col gap-1 bg-emerald-50 hover:bg-emerald-100/80 border border-emerald-200/80 rounded-lg px-3 py-2 cursor-pointer transition-colors text-left"
                      >
                        <div className="flex items-center justify-between gap-2 w-full min-w-0">
                          <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5 min-w-0">
                            {expanded ? (
                              <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                            ) : (
                              <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                            )}
                            <span className="truncate">{group.label}</span>
                          </span>
                          <span className="text-[11px] font-mono font-semibold text-slate-600 shrink-0">
                            {group.items.length} pedido(s)
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10px] font-mono pl-5">
                          <span className="text-slate-600">
                            Valor Pedido:{' '}
                            <strong className="text-slate-900 font-bold">
                              R$ {formatCurrencyBR(totalPedido)}
                            </strong>
                          </span>
                          <span className="text-slate-600">
                            Valor Extrato:{' '}
                            <strong
                              className={
                                totalExtrato > 0
                                  ? 'text-emerald-700 font-bold'
                                  : 'text-slate-600 font-semibold'
                              }
                            >
                              R$ {formatCurrencyBR(totalExtrato)}
                            </strong>
                          </span>
                        </div>
                      </button>
                    )}

                    {expanded && (
                      <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-3">
                        {group.items.map(({ order, record }) => {
                          const recStatus = getEffectiveReconciliationStatus(order, record);
                          const isConciliated = recStatus === 'CONCILIADO';
                          const nfStatus = getEffectiveInvoiceStatus(record);
                          const readyForNf = isOrderReadyForInvoice(order, record);
                          const awaitingStmt = isOrderPaidAndAwaitingStatement(order, record);
                          const payStatus = getEffectivePaymentStatus(order);
                          const isSelected = isModalOpen && editingOrder?.id === order.id;
                          const isSaving = savingInlineOrderId === order.id;
                          const isOrderExpanded = expandedOrderIds.has(order.id);
                          const unitName = unitMap.get(order.unidadeOrigemId)?.nome || '—';
                          const deliveryUnitId = resolveOrderBillingUnitId(order);
                          const deliveryUnitName = unitMap.get(deliveryUnitId)?.nome || unitName;
                          const {
                            entries,
                            draftTotals,
                            entriesTotal,
                            saldoDevedor,
                            displayConciliated,
                          } = getOrderRowMetrics(order, record);
                          const paymentChannelUnits = getPaymentChannelUnitsForEntries(entries);

                          return (
                            <div
                              key={order.id}
                              onClick={() => openConciliationModal(order)}
                              className={`border rounded-xl p-3.5 shadow-xs flex flex-col justify-between gap-2.5 w-full max-w-full min-w-0 overflow-hidden cursor-pointer transition-colors ${
                                isSelected
                                  ? 'bg-brand-50/70 border-brand-400 ring-2 ring-brand-500 shadow-md'
                                  : readyForNf
                                  ? 'bg-rose-50/40 border-rose-300 hover:border-rose-400'
                                  : 'bg-white border-slate-200 hover:border-brand-400'
                              }`}
                            >
                              <div className="space-y-2">
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0">
                                    <div className="flex flex-wrap items-start gap-2">
                                      <div className="flex flex-col">
                                        <span className="text-xs">
                                          {renderOrderNumberControl(order)}
                                        </span>
                                        <span className="text-[10px] font-mono text-slate-500">
                                          {formatDateBR(order.dataPedido)}
                                        </span>
                                      </div>
                                      <span
                                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${ORDER_STATUS_BADGES[order.status]}`}
                                      >
                                        {ORDER_STATUS_LABELS[order.status]}
                                      </span>
                                    </div>
                                    <h3 className="text-xs font-bold text-slate-800 truncate mt-1">
                                      {order.clienteNome}
                                    </h3>
                                  </div>
                                  <div className="text-right shrink-0">
                                    <button
                                      type="button"
                                      disabled={isConciliated}
                                      onClick={e => {
                                        e.stopPropagation();
                                        handleReplicateOrderValueToStatement(order, record);
                                      }}
                                      title={
                                        isConciliated
                                          ? 'Pedido conciliado — desmarque Conciliado para editar o extrato'
                                          : 'Clique para replicar o valor do pedido para o Valor do Extrato'
                                      }
                                      className="font-mono font-bold text-xs text-slate-900 hover:text-brand-700 hover:underline cursor-pointer disabled:hover:no-underline disabled:hover:text-slate-900 disabled:cursor-default print:no-underline print:text-slate-900"
                                    >
                                      R$ {formatCurrencyBR(order.valorTotal)}
                                    </button>
                                    <div className="mt-0.5">
                                      {renderOrderPaymentStatusBadge(order, payStatus)}
                                    </div>
                                  </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                                  {!hideUnidadeCol &&
                                    renderUnitBadge(
                                      order.unidadeOrigemId,
                                      unitName,
                                      'max-w-[115px]',
                                      `Origem: ${unitName}`
                                    )}
                                  {renderOrderPaymentMethodBadge(order)}
                                  {renderUnitBadge(
                                    deliveryUnitId,
                                    deliveryUnitName,
                                    'max-w-[125px]',
                                    `Unidade de Entrega (${
                                      order.tipoEntrega === 'RETIRADA' ? 'Retirada' : 'Entrega'
                                    }): ${deliveryUnitName}`,
                                    order.tipoEntrega === 'RETIRADA' ? 'store' : 'truck'
                                  )}
                                  <span
                                    className={`px-2 py-0.5 rounded-full font-semibold border ${RECONCILIATION_STATUS_BADGES[recStatus]}`}
                                  >
                                    {RECONCILIATION_STATUS_LABELS[recStatus]}
                                  </span>
                                  <span
                                    className={`px-2 py-0.5 rounded-full font-semibold border ${INVOICE_STATUS_BADGES[nfStatus]}`}
                                  >
                                    {INVOICE_STATUS_LABELS[nfStatus]}
                                  </span>
                                  {readyForNf && (
                                    <span className="px-2 py-0.5 rounded-full font-bold bg-rose-600 text-white text-[9px]">
                                      Emitir NF Agora
                                    </span>
                                  )}
                                  {awaitingStmt && (
                                    <span className="px-2 py-0.5 rounded-full font-semibold bg-amber-50 text-amber-800 border border-amber-200 text-[9px]">
                                      Conferir extrato
                                    </span>
                                  )}
                                </div>

                                <div className="bg-slate-50 border border-slate-200/70 rounded-lg p-2 text-[11px] space-y-1">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-slate-500">Extrato / Meio:</span>
                                    {(() => {
                                      const entryChannelNames = Array.from(
                                        new Set(
                                          entries
                                            .map(e => (e.meioPagamentoNome || '').trim())
                                            .filter(Boolean)
                                        )
                                      );
                                      const summaryChannelName =
                                        record?.meioPagamentoNome ||
                                        (entries.some(e => e.valor > 0 || e.dataExtrato)
                                          ? entryChannelNames.join(' + ')
                                          : '');
                                      const isSingleChannel =
                                        Boolean(summaryChannelName) &&
                                        !summaryChannelName.includes(' + ');
                                      const summaryCh = isSingleChannel
                                        ? (record?.meioPagamentoId
                                            ? channelById.get(record.meioPagamentoId)
                                            : undefined) ||
                                          channelByName.get(summaryChannelName.toLowerCase()) ||
                                          (entries.length === 1 && entries[0].meioPagamentoId
                                            ? channelById.get(entries[0].meioPagamentoId)
                                            : undefined)
                                        : undefined;
                                      const summaryColorClass = isSingleChannel
                                        ? getStatementChannelTextColorClass(
                                            summaryCh,
                                            summaryChannelName
                                          )
                                        : summaryChannelName
                                        ? 'text-slate-800'
                                        : 'text-slate-400';

                                      return (
                                        <span className="font-semibold truncate">
                                          <span className={summaryColorClass}>
                                            {summaryChannelName || 'A preencher'}
                                          </span>
                                          {record?.dataExtrato ? (
                                            <span className="text-slate-600">{` • ${formatDateBR(record.dataExtrato)}`}</span>
                                          ) : null}
                                        </span>
                                      );
                                    })()}
                                  </div>
                                  {entries.some(e => e.valor > 0 || e.dataExtrato || e.dataPagamento) && (
                                    <div className="space-y-0.5 pt-0.5">
                                      {entries.map((ent, idx) => {
                                        const entChannel =
                                          (ent.meioPagamentoId
                                            ? channelById.get(ent.meioPagamentoId)
                                            : undefined) ||
                                          (ent.meioPagamentoNome
                                            ? channelByName.get(ent.meioPagamentoNome.toLowerCase())
                                            : undefined);
                                        const entColorClass = getStatementChannelTextColorClass(
                                          entChannel,
                                          ent.meioPagamentoNome
                                        );

                                        return (
                                          <div
                                            key={ent.id || idx}
                                            className="flex items-center justify-between gap-2 text-[10px] font-mono text-slate-600"
                                          >
                                            <span className="truncate">
                                              <span className={`font-semibold ${entColorClass}`}>
                                                {ent.meioPagamentoNome || 'Sem meio'}
                                              </span>{' '}
                                              • {formatDateBR(ent.dataExtrato || ent.dataPagamento)}
                                            </span>
                                            <span className="font-semibold text-slate-800 shrink-0">
                                              R$ {formatCurrencyBR(ent.valor || 0)}
                                            </span>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  )}
                                  <div className="flex items-center justify-between gap-2 pt-0.5 border-t border-slate-200/60">
                                    <span className="text-slate-500">Soma Extrato:</span>
                                    <span
                                      className={`font-mono font-semibold ${
                                        entriesTotal > 0 &&
                                        Math.abs(entriesTotal - order.valorTotal) <= 0.01
                                          ? 'text-emerald-700'
                                          : 'text-slate-800'
                                      }`}
                                    >
                                      R$ {formatCurrencyBR(entriesTotal)}
                                    </span>
                                  </div>
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-slate-500 inline-flex items-center gap-1">
                                      {saldoDevedor <= 0.009 && (
                                        <CheckCircle2
                                          className="w-3 h-3 text-emerald-600 shrink-0"
                                          aria-hidden="true"
                                        />
                                      )}
                                      <span>Saldo:</span>
                                    </span>
                                    <span
                                      className={`font-mono font-bold ${
                                        saldoDevedor > 0.009 ? 'text-rose-600' : 'text-emerald-700'
                                      }`}
                                    >
                                      R$ {formatCurrencyBR(saldoDevedor)}
                                    </span>
                                  </div>
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-slate-500">Validado Extrato:</span>
                                    <span className="font-mono font-bold text-slate-900">
                                      R$ {formatCurrencyBR(displayConciliated)}
                                    </span>
                                  </div>
                                </div>

                                <div
                                  className="space-y-2"
                                  onClick={e => e.stopPropagation()}
                                >
                                  <button
                                    type="button"
                                    aria-expanded={isOrderExpanded}
                                    onClick={() => toggleOrderExpanded(order.id)}
                                    className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-semibold text-slate-700 cursor-pointer transition-colors"
                                  >
                                    <span className="inline-flex items-center gap-1.5">
                                      {isOrderExpanded ? (
                                        <ChevronDown className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                                      ) : (
                                        <ChevronRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                                      )}
                                      <span>
                                        Resumo do pedido ({order.itens?.length || 0}{' '}
                                        {(order.itens?.length || 0) === 1 ? 'item' : 'itens'})
                                      </span>
                                    </span>
                                    <span className="text-[10px] font-mono text-slate-500">
                                      {isOrderExpanded ? 'Ocultar' : 'Ver itens'}
                                    </span>
                                  </button>
                                  {isOrderExpanded && renderOrderItemsSummary(order)}
                                </div>
                              </div>

                              <div
                                className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2"
                                onClick={e => e.stopPropagation()}
                              >
                                <div className="flex items-center gap-1.5">
                                  <span className="text-[10px] font-mono font-bold uppercase text-slate-500">
                                    Conciliado
                                  </span>
                                  {renderConciliationToggle(
                                    order,
                                    record,
                                    recStatus === 'CONCILIADO',
                                    isSaving,
                                    saldoDevedor <= 0.009 && draftTotals.canMarkConciliated,
                                    nfStatus === 'EMITIDA'
                                  )}
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="text-[10px] font-mono font-bold uppercase text-slate-500">
                                    NF / Unidade
                                  </span>
                                  {renderInvoiceToggle(
                                    order,
                                    record,
                                    nfStatus,
                                    isSaving,
                                    recStatus === 'CONCILIADO' && saldoDevedor <= 0.009
                                  )}
                                  {paymentChannelUnits.map(pu => (
                                    <React.Fragment key={pu.id}>
                                      {renderUnitBadge(
                                        pu.id,
                                        pu.nome,
                                        'max-w-[115px]',
                                        `Unidade do meio de pagamento: ${pu.nome}`
                                      )}
                                    </React.Fragment>
                                  ))}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* Visualização Tabela (Desktop + Impressão) */}
        <div
          id="print-report-area"
          className={
            viewMode === 'TABLE'
              ? 'w-full min-w-0 min-h-0 bg-white border border-[#e2e8f0] rounded-xl shadow-xs overflow-auto max-w-full max-h-full print:overflow-visible print:max-h-none'
              : 'hidden print:block bg-white'
          }
        >
          <PrintReportHeader
            title="Financeiro — Conciliação & Notas Fiscais"
            badge={FILTER_LABELS[statusFilter]}
            subtitle={`${filteredRows.length} pedido(s) • Conciliado: R$ ${formatCurrencyBR(summary.totalConciliatedAmount)}`}
          />
          <table className="w-full text-left border-collapse">
            <colgroup>
              <col className="w-[126px]" />
              <col className="min-w-[120px]" />
              <col className="w-[108px]" />
              <col className="w-[112px]" />
              <col className="w-[208px]" />
              <col className="w-[88px]" />
              <col className="w-[86px]" />
            </colgroup>
            <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 text-[10px] font-mono uppercase tracking-tight text-slate-500">
              <tr>
                <th className="py-2 px-1.5 font-semibold leading-tight">
                  <ColumnFilterSortHeader
                    label="Pedido / Data / Status"
                    allowWrap
                    sortValue={sortBy}
                    onSortChange={v => setSortBy(v as FinancialSortBy)}
                    sortOptions={[
                      { value: 'DATA_PEDIDO_ASC', label: 'Data Pedido ↑', direction: 'asc' },
                      { value: 'DATA_PEDIDO_DESC', label: 'Data Pedido ↓', direction: 'desc' },
                    ]}
                    filterTitle="Data do Pedido"
                    filterValue={orderDateFilter}
                    onFilterChange={v => setOrderDateFilter(v as FinancialDateFilter)}
                    filterOptions={[
                      { value: 'TODOS', label: 'Pedido: Todo o Período' },
                      { value: 'MES_ATUAL', label: 'Pedido: Mês Atual' },
                      { value: 'ULTIMOS_30_DIAS', label: 'Pedido: Últimos 30d' },
                      { value: 'ULTIMOS_7_DIAS', label: 'Pedido: Últimos 7d' },
                    ]}
                  />
                </th>
                <th className="py-2 px-1.5 font-semibold leading-tight">
                  <ColumnFilterSortHeader
                    label={hideUnidadeCol ? 'Cliente / Entrega' : 'Cliente / Entrega / Origem'}
                    allowWrap
                    sortValue={sortBy}
                    onSortChange={v => setSortBy(v as FinancialSortBy)}
                    sortOptions={[
                      { value: 'CLIENTE_ASC', label: 'Cliente (A-Z)', direction: 'asc' },
                      { value: 'CLIENTE_DESC', label: 'Cliente (Z-A)', direction: 'desc' },
                    ]}
                    searchValue={searchTerm}
                    searchPlaceholder="Pedido, cliente, meio..."
                    onSearchChange={setSearchTerm}
                  />
                </th>
                <th className="py-2 px-1.5 font-semibold leading-tight">
                  <ColumnFilterSortHeader
                    label="Forma / Pagamento / Destino"
                    allowWrap
                    sortValue={sortBy}
                    onSortChange={v => setSortBy(v as FinancialSortBy)}
                    sortOptions={[
                      { value: 'PAGAMENTO_ASC', label: 'Pagamento (A-Z)', direction: 'asc' },
                      { value: 'PAGAMENTO_DESC', label: 'Pagamento (Z-A)', direction: 'desc' },
                    ]}
                    filterTitle="Status Pagamento"
                    filterValue={paymentStatusFilter}
                    onFilterChange={v =>
                      setPaymentStatusFilter(v as FinancialPaymentStatusFilter)
                    }
                    filterOptions={[
                      { value: 'TODOS', label: 'Todos' },
                      { value: 'PAGO', label: 'Pago' },
                      { value: 'NAO_PAGO', label: 'Não pago' },
                      { value: 'SINAL', label: 'Não pago (Sinal)' },
                    ]}
                    secondFilterTitle="Destino"
                    secondFilterValue={destinationUnitFilter}
                    onSecondFilterChange={setDestinationUnitFilter}
                    secondFilterOptions={[
                      { value: 'TODOS', label: 'Todos os Destinos' },
                      ...units
                        .filter(u => u.ativo || u.id === destinationUnitFilter)
                        .map(u => ({ value: u.id, label: u.nome })),
                    ]}
                  />
                </th>
                <th className="py-2 px-1.5 font-semibold text-right leading-tight">
                  <ColumnFilterSortHeader
                    label="Valor Pedido"
                    align="right"
                    allowWrap
                    sortValue={sortBy}
                    onSortChange={v => setSortBy(v as FinancialSortBy)}
                    sortOptions={[
                      { value: 'VALOR_DESC', label: 'Maior Valor ↓', direction: 'desc' },
                      { value: 'VALOR_ASC', label: 'Menor Valor ↑', direction: 'asc' },
                      { value: 'SALDO_DESC', label: 'Maior Saldo Pendente', direction: 'custom' },
                    ]}
                  />
                </th>
                <th className="py-2 px-1.5 font-semibold leading-tight">
                  <ColumnFilterSortHeader
                    label="Valor / Data do Extrato"
                    allowWrap
                    sortValue={sortBy}
                    onSortChange={v => setSortBy(v as FinancialSortBy)}
                    sortOptions={[
                      { value: 'DATA_EXTRATO_DESC', label: 'Data Extrato ↓', direction: 'desc' },
                      { value: 'DATA_EXTRATO_ASC', label: 'Data Extrato ↑', direction: 'asc' },
                    ]}
                    filterTitle="Data do Extrato"
                    filterValue={statementDateFilter}
                    onFilterChange={v => setStatementDateFilter(v as FinancialDateFilter)}
                    filterOptions={[
                      { value: 'TODOS', label: 'Extrato: Todo o Período' },
                      { value: 'MES_ATUAL', label: 'Extrato: Mês Atual' },
                      { value: 'ULTIMOS_30_DIAS', label: 'Extrato: Últimos 30d' },
                      { value: 'ULTIMOS_7_DIAS', label: 'Extrato: Últimos 7d' },
                    ]}
                    secondFilterTitle="Meio de Pagamento"
                    secondFilterValue={channelColumnFilter}
                    onSecondFilterChange={setChannelColumnFilter}
                    secondFilterOptions={[
                      { value: 'TODOS', label: 'Todos os Meios' },
                      { value: 'SEM_MEIO', label: 'Sem Meio Definido' },
                      ...financialChannels.map(ch => ({
                        value: ch.id,
                        label: ch.unidadeDestinoId
                          ? `${ch.nome} (${unitMap.get(ch.unidadeDestinoId)?.nome || 'Unidade'})`
                          : ch.nome,
                      })),
                    ]}
                  />
                </th>
                <th className="py-2 px-1 font-semibold text-center whitespace-nowrap">
                  <ColumnFilterSortHeader
                    label="Conciliado"
                    align="center"
                    sortValue={sortBy}
                    onSortChange={v => setSortBy(v as FinancialSortBy)}
                    sortOptions={[
                      { value: 'CONCILIADO_ASC', label: 'Conciliados primeiro', direction: 'asc' },
                      { value: 'CONCILIADO_DESC', label: 'Pendentes primeiro', direction: 'desc' },
                    ]}
                    filterTitle="Situação"
                    filterValue={statusFilter}
                    onFilterChange={v => setStatusFilter(v as FinancialStatusFilter)}
                    filterOptions={[
                      { value: 'TODOS', label: 'Todos' },
                      { value: 'PENDENTES_GERAL', label: 'Pendentes (Conc./NF)' },
                      { value: 'PENDENTE_CONCILIACAO', label: 'Pendente Conciliação' },
                      { value: 'PRONTOS_PARA_NF', label: 'Prontos p/ Emitir NF' },
                      { value: 'PENDENTE_NF', label: 'Pendente de NF' },
                      { value: 'CONCLUIDOS', label: 'Conciliado + NF OK' },
                    ]}
                  />
                </th>
                <th className="py-2 px-1 font-semibold text-center leading-tight">
                  <ColumnFilterSortHeader
                    label="NF / Unidade"
                    align="center"
                    allowWrap
                    sortValue={sortBy}
                    onSortChange={v => setSortBy(v as FinancialSortBy)}
                    sortOptions={[
                      { value: 'PRIORIDADE_NF', label: 'Prioridade NF / Entrega', direction: 'custom' },
                      { value: 'NF_ASC', label: 'NF Emitida primeiro', direction: 'asc' },
                      { value: 'NF_DESC', label: 'NF Pendente primeiro', direction: 'desc' },
                    ]}
                    filterTitle="Situação NF"
                    filterValue={statusFilter}
                    onFilterChange={v => setStatusFilter(v as FinancialStatusFilter)}
                    filterOptions={[
                      { value: 'TODOS', label: 'Todos' },
                      { value: 'PRONTOS_PARA_NF', label: 'Prontos p/ Emitir NF' },
                      { value: 'PENDENTE_NF', label: 'Pendente de NF' },
                      { value: 'CONCLUIDOS', label: 'Conciliado + NF OK' },
                      { value: 'PENDENTES_GERAL', label: 'Pendentes (Conc./NF)' },
                    ]}
                  />
                </th>
              </tr>
            </thead>
            <tbody className="text-[11px]">
              {filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={visibleColumnCount} className="py-12 text-center text-slate-400">
                    <Receipt className="w-8 h-8 mx-auto text-slate-300 mb-2" />
                    <p>Nenhum pedido encontrado neste filtro financeiro.</p>
                  </td>
                </tr>
              ) : (
                groupedRows.map(group => {
                  const expanded = isGroupExpanded(group.label, groupBy !== 'NENHUM');
                  const { totalPedido, totalExtrato } = getGroupTotals(group.items);
                  return (
                    <React.Fragment key={group.label}>
                      {groupBy !== 'NENHUM' && (
                        <tr
                          onClick={() => toggleGroup(group.label)}
                          className="bg-emerald-50 hover:bg-emerald-100/80 border-t border-slate-200 cursor-pointer transition-colors"
                        >
                          <td
                            colSpan={3}
                            className="py-2 px-1.5 text-[11px] font-mono font-bold uppercase tracking-wider text-slate-700"
                          >
                            <span className="inline-flex items-center gap-1.5">
                              {expanded ? (
                                <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                              ) : (
                                <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                              )}
                              <span>
                                {group.label} ({group.items.length})
                              </span>
                            </span>
                          </td>
                          <td className="py-1.5 px-1.5 text-right font-mono leading-tight whitespace-nowrap">
                            <div className="text-[9px] font-sans font-semibold uppercase tracking-normal text-slate-500">
                              Pedido
                            </div>
                            <div className="text-[11px] font-bold text-slate-900">
                              R$ {formatCurrencyBR(totalPedido)}
                            </div>
                          </td>
                          <td className="py-1.5 px-1.5 text-left font-mono leading-tight whitespace-nowrap">
                            <div className="text-[9px] font-sans font-semibold uppercase tracking-normal text-slate-500">
                              Extrato
                            </div>
                            <div
                              className={`text-[11px] font-bold ${
                                totalExtrato > 0 ? 'text-emerald-700' : 'text-slate-600'
                              }`}
                            >
                              R$ {formatCurrencyBR(totalExtrato)}
                            </div>
                          </td>
                          <td colSpan={2} className="py-2 px-1" />
                        </tr>
                      )}
                      {expanded &&
                        group.items.map(({ order, record }) => {
                          const recStatus = getEffectiveReconciliationStatus(order, record);
                          const isConciliated = recStatus === 'CONCILIADO';
                          const nfStatus = getEffectiveInvoiceStatus(record);
                          const readyForNf = isOrderReadyForInvoice(order, record);
                          const payStatus = getEffectivePaymentStatus(order);
                          const isSelected = isModalOpen && editingOrder?.id === order.id;
                          const isSaving = savingInlineOrderId === order.id;
                          const isOrderExpanded = expandedOrderIds.has(order.id);
                          const unitName = unitMap.get(order.unidadeOrigemId)?.nome || '—';
                          const deliveryUnitId = resolveOrderBillingUnitId(order);
                          const deliveryUnitName = unitMap.get(deliveryUnitId)?.nome || unitName;
                          const deliveryTimeText = formatDeliveryTimeRange(
                            order.dataHoraEntrega,
                            order.dataHoraEntregaFim,
                            {
                              tipoEntrega: order.tipoEntrega,
                              turnoEntrega:
                                order.tipoEntrega === 'DELIVERY' ? order.turnoEntrega : undefined,
                            }
                          );
                          const {
                            entries,
                            draftTotals,
                            entriesTotal,
                            saldoDevedor,
                          } = getOrderRowMetrics(order, record);
                          const paymentChannelUnits = getPaymentChannelUnitsForEntries(entries);
                          const rowCount = entries.length;

                          const rowBgClass = isSelected
                            ? 'bg-brand-50/70'
                            : readyForNf
                            ? 'bg-rose-50/40'
                            : 'bg-white';
                          const accentBorderClass = isSelected
                            ? 'border-l-4 border-l-brand-600'
                            : readyForNf
                            ? 'border-l-4 border-l-rose-500'
                            : '';

                          return (
                            <React.Fragment key={order.id}>
                              {entries.map((entry, entryIdx) => {
                                const resolvedCh =
                                  (entry.meioPagamentoId
                                    ? channelById.get(entry.meioPagamentoId)
                                    : undefined) ||
                                  (entry.meioPagamentoNome
                                    ? channelByName.get(entry.meioPagamentoNome.toLowerCase())
                                    : undefined);
                                const channelSelectVal =
                                  resolvedCh?.id ||
                                  entry.meioPagamentoId ||
                                  entry.meioPagamentoNome ||
                                  '';
                                const isCash = isEntryCash(entry, financialChannels);
                                const entryDateVal =
                                  entry.dataExtrato || (isCash ? entry.dataPagamento : '') || '';
                                const missingDateWarning = getEntryMissingDateWarning(
                                  entry,
                                  financialChannels
                                );

                                return (
                                  <tr
                                    key={`${order.id}-${entry.id || entryIdx}`}
                                    onClick={() => openConciliationModal(order)}
                                    className={`cursor-pointer transition-colors hover:bg-slate-50/80 ${rowBgClass} ${
                                      entryIdx === 0 ? 'border-t border-slate-200' : ''
                                    }`}
                                  >
                                    {entryIdx === 0 && (
                                      <>
                                        <td
                                          rowSpan={rowCount}
                                          className={`py-2 px-1.5 align-top font-mono font-bold text-[11px] text-slate-900 whitespace-nowrap ${accentBorderClass}`}
                                        >
                                          <div className="flex items-start gap-1">
                                            <button
                                              type="button"
                                              aria-expanded={isOrderExpanded}
                                              aria-label={
                                                isOrderExpanded
                                                  ? `Ocultar resumo do pedido ${order.numeroPedido}`
                                                  : `Expandir resumo do pedido ${order.numeroPedido}`
                                              }
                                              title={
                                                isOrderExpanded
                                                  ? 'Ocultar resumo do pedido'
                                                  : 'Expandir resumo do pedido'
                                              }
                                              onClick={e => {
                                                e.stopPropagation();
                                                toggleOrderExpanded(order.id);
                                              }}
                                              className="mt-0.5 p-0.5 rounded hover:bg-slate-200/80 text-slate-500 hover:text-slate-900 transition-colors cursor-pointer shrink-0 print:hidden"
                                            >
                                              {isOrderExpanded ? (
                                                <ChevronDown className="w-3.5 h-3.5" />
                                              ) : (
                                                <ChevronRight className="w-3.5 h-3.5" />
                                              )}
                                            </button>
                                            <div className="min-w-0">
                                              <div>{renderOrderNumberControl(order)}</div>
                                              <div className="text-[10px] font-mono font-normal text-slate-500 mt-0.5">
                                                {formatDateBR(order.dataPedido)}
                                              </div>
                                              <div className="flex flex-wrap items-center gap-1 mt-1">
                                                <span
                                                  className={`px-1.5 py-0.5 rounded-full text-[9px] font-sans font-semibold border ${ORDER_STATUS_BADGES[order.status]}`}
                                                >
                                                  {ORDER_STATUS_LABELS[order.status]}
                                                </span>
                                              </div>
                                            </div>
                                          </div>
                                        </td>
                                        <td
                                          rowSpan={rowCount}
                                          className="py-2 px-1.5 align-top text-[11px] max-w-[150px] xl:max-w-[200px] 2xl:max-w-[280px]"
                                        >
                                          <div
                                            className="font-bold text-slate-900 truncate"
                                            title={order.clienteNome}
                                          >
                                            {order.clienteNome}
                                          </div>
                                          <div
                                            className="text-[10px] font-mono text-slate-500 mt-0.5 truncate"
                                            title={deliveryTimeText}
                                          >
                                            {deliveryTimeText}
                                          </div>
                                          {!hideUnidadeCol && (
                                            <div className="mt-1">
                                              {renderUnitBadge(
                                                order.unidadeOrigemId,
                                                unitName,
                                                'max-w-full',
                                                `Unidade de Origem: ${unitName}`
                                              )}
                                            </div>
                                          )}
                                        </td>
                                        <td rowSpan={rowCount} className="py-2 px-1.5 align-top text-[11px]">
                                          <div className="flex flex-col items-start gap-1">
                                            {renderOrderPaymentMethodBadge(order)}
                                            {renderOrderPaymentStatusBadge(order, payStatus)}
                                            {renderUnitBadge(
                                              deliveryUnitId,
                                              deliveryUnitName,
                                              'max-w-[130px]',
                                              `Unidade de Entrega (${
                                                order.tipoEntrega === 'RETIRADA'
                                                  ? 'Retirada'
                                                  : 'Entrega'
                                              }): ${deliveryUnitName}`,
                                              order.tipoEntrega === 'RETIRADA' ? 'store' : 'truck'
                                            )}
                                          </div>
                                          {payStatus === 'SINAL' && (
                                            <div className="text-[10px] font-mono text-sky-700 mt-0.5 whitespace-nowrap">
                                              Sinal: R$ {formatCurrencyBR(getOrderPaidAmount(order))}
                                            </div>
                                          )}
                                          {order.formaPagamento === 'dinheiro' && order.trocoPara && (
                                            <div className="text-[10px] font-mono text-slate-600 mt-0.5 whitespace-nowrap">
                                              Troco p/ R$ {formatCurrencyBR(order.trocoPara)}
                                            </div>
                                          )}
                                          {order.instrucoesPagamento && (
                                            <div
                                              className="text-[10px] text-slate-500 mt-0.5 max-w-[90px] truncate"
                                              title={order.instrucoesPagamento}
                                            >
                                              {order.instrucoesPagamento}
                                            </div>
                                          )}
                                        </td>
                                        <td
                                          rowSpan={rowCount}
                                          className="py-2 px-1.5 align-top text-right font-mono font-bold text-[11px] text-slate-900 whitespace-nowrap"
                                        >
                                          <div>
                                            <button
                                              type="button"
                                              disabled={isConciliated}
                                              onClick={e => {
                                                e.stopPropagation();
                                                handleReplicateOrderValueToStatement(order, record);
                                              }}
                                              title={
                                                isConciliated
                                                  ? 'Pedido conciliado — desmarque Conciliado para editar o extrato'
                                                  : 'Clique para replicar o valor do pedido para o Valor do Extrato'
                                              }
                                              className="hover:text-brand-700 hover:underline cursor-pointer disabled:hover:no-underline disabled:hover:text-slate-900 disabled:cursor-default print:no-underline print:text-slate-900"
                                            >
                                              R$ {formatCurrencyBR(order.valorTotal)}
                                            </button>
                                          </div>
                                          <div
                                            className={`text-[10px] font-semibold mt-0.5 ${
                                              entriesTotal > 0 &&
                                              Math.abs(entriesTotal - order.valorTotal) <= 0.01
                                                ? 'text-emerald-700'
                                                : 'text-slate-600'
                                            }`}
                                          >
                                            Pago: R$ {formatCurrencyBR(entriesTotal)}
                                          </div>
                                          <div
                                            className={`flex items-center justify-end gap-1 text-[10px] font-semibold mt-0.5 ${
                                              saldoDevedor > 0.009 ? 'text-rose-600' : 'text-emerald-700'
                                            }`}
                                          >
                                            {saldoDevedor <= 0.009 && (
                                              <CheckCircle2
                                                className="w-3 h-3 text-emerald-600 shrink-0"
                                                aria-hidden="true"
                                              />
                                            )}
                                            <span>Saldo: R$ {formatCurrencyBR(saldoDevedor)}</span>
                                          </div>
                                        </td>
                                      </>
                                    )}

                                    <td
                                      className={`py-2 px-1.5 align-middle text-[11px] ${
                                        entryIdx > 0 ? 'border-t border-dashed border-slate-200/80' : ''
                                      }`}
                                      onClick={e => e.stopPropagation()}
                                    >
                                      <div className="flex flex-col gap-1 print:hidden">
                                        <div className="flex items-center gap-1">
                                          <CurrencyInput
                                            fixedDecimals
                                            disabled={isConciliated}
                                            value={entry.valor}
                                            ariaLabel={`Valor do extrato ${entryIdx + 1} do pedido ${order.numeroPedido}`}
                                            placeholder="0,00"
                                            onChangeValue={val =>
                                              handleInlineAmountChange(order, record, entryIdx, val)
                                            }
                                            onBlur={() => handleInlineAmountBlur(order, record)}
                                            className="w-[72px] bg-white border border-slate-300 focus:border-brand-500 focus:ring-1 focus:ring-brand-500 rounded-md px-1 py-0.5 text-right font-mono font-bold text-[11px] text-slate-900 outline-none disabled:bg-slate-100 disabled:text-slate-500 disabled:border-slate-200 disabled:cursor-not-allowed"
                                          />
                                          <input
                                            ref={el => {
                                              const refKey = `${order.id}::${entryIdx}`;
                                              if (el) {
                                                inlineStatementDateRefs.current[refKey] = el;
                                              } else {
                                                delete inlineStatementDateRefs.current[refKey];
                                              }
                                            }}
                                            type="date"
                                            disabled={isConciliated || (Number(entry.valor) || 0) <= 0}
                                            max={todayLocalDate}
                                            aria-label={`Data do extrato ${entryIdx + 1} do pedido ${order.numeroPedido}`}
                                            value={entryDateVal}
                                            onChange={e =>
                                              handleInlineDateChange(
                                                order,
                                                record,
                                                entryIdx,
                                                e.target.value
                                              )
                                            }
                                            title={
                                              isConciliated
                                                ? 'Pedido conciliado — desmarque Conciliado para editar a data'
                                                : (Number(entry.valor) || 0) <= 0
                                                ? 'Informe o Valor do Extrato (> 0) para habilitar a Data do Extrato'
                                                : missingDateWarning ||
                                                  (isCash
                                                    ? 'Data do recebimento / extrato'
                                                    : 'Data confirmada no extrato bancário')
                                            }
                                            className={`w-[96px] rounded-md px-1 py-0.5 font-mono text-[10px] border outline-none disabled:bg-slate-100 disabled:text-slate-500 disabled:border-slate-200 disabled:cursor-not-allowed ${
                                              missingDateWarning
                                                ? 'bg-amber-50/70 border-amber-400 text-slate-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-500'
                                                : 'bg-white border-slate-300 text-slate-800 focus:border-brand-500 focus:ring-1 focus:ring-brand-500'
                                            }`}
                                          />
                                          {entryIdx === entries.length - 1 && (
                                            <button
                                              type="button"
                                              disabled={isConciliated}
                                              onClick={() => handleInlineAddEntry(order, record)}
                                              title={
                                                isConciliated
                                                  ? 'Pedido conciliado — desmarque Conciliado para adicionar lançamentos'
                                                  : 'Adicionar outro pagamento do extrato neste pedido'
                                              }
                                              aria-label={`Adicionar pagamento no pedido ${order.numeroPedido}`}
                                              className="inline-flex items-center justify-center p-1 rounded-md border border-dashed border-slate-300 hover:border-brand-500 hover:bg-brand-50 text-slate-600 hover:text-brand-700 transition-colors shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:border-slate-300 disabled:hover:bg-transparent disabled:hover:text-slate-600"
                                            >
                                              <Plus className="w-3 h-3" />
                                            </button>
                                          )}
                                        </div>
                                        <div className="flex items-center gap-1">
                                          <select
                                            disabled={isConciliated}
                                            aria-label={`Meio de pagamento ${entryIdx + 1} do pedido ${order.numeroPedido}`}
                                            title={
                                              isConciliated
                                                ? 'Pedido conciliado — desmarque Conciliado para alterar o meio de pagamento'
                                                : undefined
                                            }
                                            value={channelSelectVal}
                                            onChange={e =>
                                              handleInlineChannelChange(
                                                order,
                                                record,
                                                entryIdx,
                                                e.target.value
                                              )
                                            }
                                            className={`w-[172px] bg-white border border-slate-300 focus:border-brand-500 rounded-md px-1 py-0.5 text-[10px] font-semibold outline-none cursor-pointer disabled:bg-slate-100 disabled:opacity-75 disabled:border-slate-200 disabled:cursor-not-allowed ${getStatementChannelTextColorClass(
                                              resolvedCh,
                                              entry.meioPagamentoNome
                                            )}`}
                                          >
                                            <option value="" className="text-slate-500">
                                              Meio...
                                            </option>
                                            {renderChannelSelectOptions(order, entry)}
                                          </select>
                                          {entries.length > 1 && (
                                            <button
                                              type="button"
                                              disabled={isConciliated}
                                              onClick={() =>
                                                handleInlineRemoveEntry(order, record, entryIdx)
                                              }
                                              title={
                                                isConciliated
                                                  ? 'Pedido conciliado — desmarque Conciliado para remover lançamentos'
                                                  : 'Remover este lançamento'
                                              }
                                              aria-label={`Remover lançamento ${entryIdx + 1} do pedido ${order.numeroPedido}`}
                                              className="p-0.5 rounded-md text-rose-500 hover:text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer shrink-0 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-rose-500"
                                            >
                                              <Trash2 className="w-3 h-3" />
                                            </button>
                                          )}
                                        </div>
                                      </div>
                                      <span className="hidden print:inline font-mono text-xs">
                                        R$ {formatCurrencyBR(entry.valor || 0)}{' '}
                                        {entry.meioPagamentoNome ? (
                                          <span
                                            className={`font-semibold ${getStatementChannelTextColorClass(
                                              resolvedCh,
                                              entry.meioPagamentoNome
                                            )}`}
                                          >
                                            ({entry.meioPagamentoNome})
                                          </span>
                                        ) : (
                                          ''
                                        )}
                                        {entryDateVal ? ` • ${formatDateBR(entryDateVal)}` : ''}
                                      </span>
                                    </td>

                                    {entryIdx === 0 && (
                                      <>
                                        <td
                                          rowSpan={rowCount}
                                          className="py-2 px-1 align-middle text-center text-[11px] whitespace-nowrap"
                                          onClick={e => e.stopPropagation()}
                                        >
                                          {renderConciliationToggle(
                                            order,
                                            record,
                                            isConciliated,
                                            isSaving,
                                            saldoDevedor <= 0.009 && draftTotals.canMarkConciliated,
                                            nfStatus === 'EMITIDA'
                                          )}
                                          <span className="hidden print:inline font-semibold text-xs">
                                            {isConciliated ? 'Sim' : 'Não'}
                                          </span>
                                        </td>
                                        <td
                                          rowSpan={rowCount}
                                          className="py-2 px-1 align-middle text-center text-[11px] whitespace-nowrap"
                                          onClick={e => e.stopPropagation()}
                                        >
                                          <div className="inline-flex flex-col items-center gap-1">
                                            {renderInvoiceToggle(
                                              order,
                                              record,
                                              nfStatus,
                                              isSaving,
                                              isConciliated && saldoDevedor <= 0.009
                                            )}
                                            {paymentChannelUnits.length > 0 && (
                                              <div className="flex flex-col items-center gap-0.5 print:hidden">
                                                {paymentChannelUnits.map(pu => (
                                                  <React.Fragment key={pu.id}>
                                                    {renderUnitBadge(
                                                      pu.id,
                                                      pu.nome,
                                                      'max-w-[115px]',
                                                      `Unidade do meio de pagamento: ${pu.nome}`
                                                    )}
                                                  </React.Fragment>
                                                ))}
                                              </div>
                                            )}
                                          </div>
                                          <span className="hidden print:inline font-semibold text-xs">
                                            {INVOICE_STATUS_LABELS[nfStatus]}
                                            {paymentChannelUnits.length > 0
                                              ? ` (${paymentChannelUnits
                                                  .map(pu => pu.nome)
                                                  .join(', ')})`
                                              : ''}
                                          </span>
                                        </td>
                                      </>
                                    )}
                                  </tr>
                                );
                              })}
                              {isOrderExpanded && (
                                <tr
                                  className="bg-emerald-50/60 border-t border-emerald-200/80 print:hidden"
                                  onClick={e => e.stopPropagation()}
                                >
                                  <td
                                    colSpan={visibleColumnCount}
                                    className={`px-3 py-2.5 ${accentBorderClass}`}
                                  >
                                    {renderOrderItemsSummary(order)}
                                  </td>
                                </tr>
                              )}
                            </React.Fragment>
                          );
                        })}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
        </>
      )}

      {/* Modal de Conciliação Bancária & Emissão de NF */}
      {isModalOpen && editingOrder && (
        <div
          onClick={() => setIsModalOpen(false)}
          className="fixed inset-0 bg-slate-900/45 backdrop-blur-xs flex items-center justify-center z-[60] p-2 sm:p-4"
        >
          <form
            onSubmit={handleSaveRecord}
            onClick={e => e.stopPropagation()}
            className="bg-white rounded-xl sm:rounded-2xl shadow-2xl w-full max-w-2xl max-h-[94dvh] flex flex-col overflow-hidden border border-slate-200"
          >
            <div className="px-3.5 py-2.5 sm:px-6 sm:py-4 bg-[#f8f9ff] border-b border-slate-200 flex items-start justify-between gap-3 shrink-0">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Landmark className="w-4 h-4 text-brand-600 shrink-0" />
                  <h3 className="text-sm font-bold text-slate-900 truncate">
                    Conciliação & Nota Fiscal — {editingOrder.numeroPedido}
                  </h3>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${ORDER_STATUS_BADGES[editingOrder.status]}`}
                  >
                    {ORDER_STATUS_LABELS[editingOrder.status]}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
                  <span className="font-semibold text-slate-800">{editingOrder.clienteNome}</span>
                  <span>•</span>
                  <span className="font-mono font-bold text-slate-900">
                    Total: R$ {formatCurrencyBR(editingOrder.valorTotal)}
                  </span>
                  {onOpenOrderInPedidos && (
                    <button
                      type="button"
                      onClick={() => {
                        const target = editingOrder;
                        setIsModalOpen(false);
                        onOpenOrderInPedidos(target);
                      }}
                      className="inline-flex items-center gap-1 text-brand-700 hover:underline font-semibold cursor-pointer"
                    >
                      <ExternalLink className="w-3 h-3" />
                      <span>Ver em Pedidos</span>
                    </button>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer shrink-0"
                aria-label="Fechar modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 sm:p-5 space-y-4 text-xs overflow-y-auto">
              {/* Bloco 1: Conciliação Bancária */}
              <div className="bg-slate-50/80 border border-slate-200 rounded-xl p-3 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-slate-700 block">
                      1. Conciliação com Extrato Bancário
                    </span>
                    <span className="text-[10px] text-slate-500">
                      Preencha o valor e a data do extrato bancário e confirme a conciliação manualmente.
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold border ${RECONCILIATION_STATUS_BADGES[draftReconciliation.conciliacaoStatus]}`}
                    >
                      {RECONCILIATION_STATUS_LABELS[draftReconciliation.conciliacaoStatus]}
                    </span>
                    <div
                      className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-0.5"
                      role="group"
                      aria-label="Confirmar conciliação manual"
                    >
                      <button
                        type="button"
                        disabled={draftNfStatus === 'EMITIDA'}
                        title={
                          draftNfStatus === 'EMITIDA'
                            ? 'Volte a Nota Fiscal para "A emitir" para alterar Conciliado'
                            : undefined
                        }
                        onClick={() => {
                          if (!draftConciliated) return;
                          const confirmed = window.confirm(
                            `Deseja realmente desmarcar a conciliação do pedido #${editingOrder.numeroPedido}?\n\nOs campos de Valor / Data do Extrato serão reabilitados e a Nota Fiscal ficará bloqueada até conciliar novamente.`
                          );
                          if (!confirmed) return;
                          setDraftConciliated(false);
                        }}
                        className={`px-2 py-1 rounded-md text-[10px] font-bold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                          !draftConciliated
                            ? 'bg-amber-600 text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Não
                      </button>
                      <button
                        type="button"
                        disabled={draftNfStatus === 'EMITIDA'}
                        title={
                          draftNfStatus === 'EMITIDA'
                            ? 'Volte a Nota Fiscal para "A emitir" para alterar Conciliado'
                            : undefined
                        }
                        onClick={() => {
                          if (draftConciliated) return;
                          const blockReason = getConciliationBlockReason(
                            editingOrder,
                            draftEntries
                          );
                          if (blockReason) {
                            alert(blockReason);
                            return;
                          }
                          setDraftConciliated(true);
                          setShowInlineNewChannel(false);
                        }}
                        className={`px-2 py-1 rounded-md text-[10px] font-bold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                          draftConciliated
                            ? 'bg-emerald-600 text-white'
                            : 'text-slate-600 hover:text-emerald-700'
                        }`}
                      >
                        Sim
                      </button>
                    </div>
                  </div>
                </div>

                <div className="space-y-2.5">
                  {draftEntries.map((entry, idx) => {
                    const missingDateWarning = getEntryMissingDateWarning(
                      entry,
                      financialChannels
                    );
                    const modalResolvedCh =
                      (entry.meioPagamentoId
                        ? channelById.get(entry.meioPagamentoId)
                        : undefined) ||
                      (entry.meioPagamentoNome
                        ? channelByName.get(entry.meioPagamentoNome.toLowerCase())
                        : undefined);
                    return (
                    <div
                      key={entry.id}
                      className="bg-white border border-slate-200 rounded-lg p-2.5 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-mono font-bold uppercase text-slate-500">
                          Lançamento #{idx + 1}
                        </span>
                        {draftEntries.length > 1 && (
                          <button
                            type="button"
                            disabled={draftConciliated}
                            onClick={() =>
                              applyDraftEntriesWithNfSync(
                                draftEntries.filter((_, i) => i !== idx)
                              )
                            }
                            className="text-rose-500 hover:text-rose-700 inline-flex items-center gap-1 text-[10px] font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:text-rose-500"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Remover</span>
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div>
                          <div className="flex items-center justify-between mb-0.5">
                            <label className="font-semibold text-slate-700">
                              Meio de Pagamento
                            </label>
                            <button
                              type="button"
                              disabled={draftConciliated}
                              onClick={() => {
                                setInlineChannelTargetIdx(idx);
                                setInlineChannelUnitId(
                                  editingOrder
                                    ? resolveOrderBillingUnitId(editingOrder)
                                    : getDefaultChannelUnitId()
                                );
                                setShowInlineNewChannel(prev => !prev);
                              }}
                              className="text-[10px] font-bold text-brand-700 hover:underline cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:no-underline"
                            >
                              + Novo meio
                            </button>
                          </div>
                          <select
                            disabled={draftConciliated}
                            value={entry.meioPagamentoId || entry.meioPagamentoNome || ''}
                            onChange={e => handleSelectChannelForEntry(idx, e.target.value)}
                            className={`w-full bg-white border border-slate-300 rounded-lg p-1.5 sm:p-2 text-xs font-semibold disabled:bg-slate-100 disabled:opacity-75 disabled:border-slate-200 disabled:cursor-not-allowed ${getStatementChannelTextColorClass(
                              modalResolvedCh,
                              entry.meioPagamentoNome
                            )}`}
                          >
                            <option value="" className="text-slate-500">
                              Selecione...
                            </option>
                            {renderChannelSelectOptions(editingOrder, entry, ' (Inativo/Histórico)')}
                          </select>
                        </div>

                        <div>
                          <div className="flex items-center justify-between mb-0.5">
                            <label className="font-semibold text-slate-700">
                              Valor Recebido (R$)
                            </label>
                            <button
                              type="button"
                              disabled={draftConciliated}
                              onClick={() => {
                                const othersSum = draftEntries.reduce(
                                  (sum, other, oIdx) =>
                                    oIdx === idx ? sum : sum + (Number(other.valor) || 0),
                                  0
                                );
                                const target = Math.max(
                                  0,
                                  Number((editingOrder.valorTotal - othersSum).toFixed(2))
                                );
                                handleUpdateEntry(idx, { valor: target });
                                if (target > 0) {
                                  const tryFocusModalDate = (retriesLeft: number) => {
                                    window.requestAnimationFrame(() => {
                                      const el = modalStatementDateRefs.current[idx];
                                      if (!el) return;
                                      if (el.disabled && retriesLeft > 0) {
                                        tryFocusModalDate(retriesLeft - 1);
                                        return;
                                      }
                                      if (!el.disabled) {
                                        el.focus();
                                      }
                                    });
                                  };
                                  tryFocusModalDate(2);
                                }
                              }}
                              className="text-[10px] font-bold text-brand-700 hover:underline cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:no-underline"
                            >
                              Preencher restante
                            </button>
                          </div>
                          <CurrencyInput
                            fixedDecimals
                            disabled={draftConciliated}
                            value={entry.valor}
                            onChangeValue={val => handleUpdateEntry(idx, { valor: val })}
                            className="w-full bg-white border border-slate-300 rounded-lg p-1.5 sm:p-2 font-mono font-bold text-slate-900 disabled:bg-slate-100 disabled:text-slate-500 disabled:border-slate-200 disabled:cursor-not-allowed"
                          />
                        </div>
                      </div>

                      {showInlineNewChannel && inlineChannelTargetIdx === idx && (
                        <div className="bg-blue-50/70 border border-blue-200 rounded-lg p-2 flex flex-wrap items-end gap-2">
                          <div className="flex-1 min-w-[130px]">
                            <label className="text-[10px] font-bold text-blue-900 block mb-0.5">
                              Nome do Novo Meio
                            </label>
                            <input
                              type="text"
                              value={inlineChannelName}
                              onChange={e => setInlineChannelName(e.target.value)}
                              placeholder="Ex: Link C6, MercadoPago..."
                              className="w-full bg-white border border-blue-300 rounded-md px-2 py-1 text-xs"
                            />
                          </div>
                          <div>
                            <label className="text-[10px] font-bold text-blue-900 block mb-0.5">
                              Categoria
                            </label>
                            <div className="relative">
                              <select
                                value={inlineChannelCat}
                                onChange={e =>
                                  setInlineChannelCat(e.target.value as FinancialPaymentCategory)
                                }
                                className="h-8 appearance-none bg-white border border-blue-300 rounded-md pl-2 pr-7 text-xs cursor-pointer"
                              >
                                {Object.entries(FINANCIAL_CATEGORY_LABELS).map(([k, label]) => (
                                  <option key={k} value={k}>
                                    {label}
                                  </option>
                                ))}
                              </select>
                              <ChevronDown
                                className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2"
                                aria-hidden="true"
                              />
                            </div>
                          </div>
                          <div>
                            <label className="text-[10px] font-bold text-blue-900 block mb-0.5">
                              Unidade de Destino
                            </label>
                            <div className="relative">
                              <select
                                value={inlineChannelUnitId}
                                onChange={e => setInlineChannelUnitId(e.target.value)}
                                aria-label="Unidade de Destino do novo meio"
                                className="h-8 appearance-none bg-white border border-blue-300 rounded-md pl-2 pr-7 text-xs cursor-pointer"
                              >
                                <option value="">Selecione...</option>
                                {units
                                  .filter(u => u.ativo)
                                  .map(u => (
                                    <option key={u.id} value={u.id}>
                                      {u.nome}
                                    </option>
                                  ))}
                              </select>
                              <ChevronDown
                                className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2"
                                aria-hidden="true"
                              />
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={
                              savingChannel || !inlineChannelName.trim() || !inlineChannelUnitId
                            }
                            onClick={handleCreateInlineChannel}
                            className="px-2.5 py-1 h-8 rounded-md bg-brand-600 hover:bg-brand-700 disabled:bg-slate-300 text-white text-[11px] font-bold cursor-pointer"
                          >
                            Criar e Usar
                          </button>
                        </div>
                      )}

                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        <div>
                          <label className="font-semibold text-slate-700 block mb-0.5">
                            Data do Pagamento
                          </label>
                          <input
                            type="date"
                            disabled={draftConciliated}
                            value={entry.dataPagamento || ''}
                            onChange={e =>
                              handleUpdateEntry(idx, { dataPagamento: e.target.value })
                            }
                            className="w-full bg-white border border-slate-300 rounded-lg p-1.5 font-mono text-xs disabled:bg-slate-100 disabled:text-slate-500 disabled:border-slate-200 disabled:cursor-not-allowed"
                          />
                        </div>
                        <div>
                          <label className="font-semibold text-slate-700 block mb-0.5">
                            Data no Extrato
                          </label>
                          <input
                            ref={el => {
                              if (el) {
                                modalStatementDateRefs.current[idx] = el;
                              } else {
                                delete modalStatementDateRefs.current[idx];
                              }
                            }}
                            type="date"
                            disabled={draftConciliated || (Number(entry.valor) || 0) <= 0}
                            max={todayLocalDate}
                            value={entry.dataExtrato || ''}
                            onChange={e =>
                              handleUpdateEntry(idx, { dataExtrato: e.target.value })
                            }
                            title={
                              draftConciliated
                                ? 'Pedido conciliado — desmarque Conciliado para editar a data'
                                : (Number(entry.valor) || 0) <= 0
                                ? 'Informe o Valor Recebido (> 0) para habilitar a Data no Extrato'
                                : undefined
                            }
                            className="w-full bg-white border border-slate-300 focus:border-brand-500 focus:ring-1 focus:ring-brand-500 outline-none rounded-lg p-1.5 font-mono text-xs disabled:bg-slate-100 disabled:text-slate-500 disabled:border-slate-200 disabled:cursor-not-allowed"
                          />
                        </div>
                        <div className="col-span-2 sm:col-span-1">
                          <label className="font-semibold text-slate-700 block mb-0.5">
                            Ref. Extrato (opcional)
                          </label>
                          <input
                            type="text"
                            disabled={draftConciliated}
                            value={entry.referenciaExtrato || ''}
                            onChange={e =>
                              handleUpdateEntry(idx, { referenciaExtrato: e.target.value })
                            }
                            placeholder="NSU, ID PIX, lote..."
                            className="w-full bg-white border border-slate-300 rounded-lg p-1.5 text-xs disabled:bg-slate-100 disabled:text-slate-500 disabled:border-slate-200 disabled:cursor-not-allowed"
                          />
                        </div>
                      </div>

                      {missingDateWarning && (
                        <div className="flex items-center gap-1.5 bg-amber-50 border border-amber-200 text-amber-800 rounded-lg px-2.5 py-1.5 text-[10px] font-medium">
                          <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                          <span>{missingDateWarning}</span>
                        </div>
                      )}
                    </div>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    disabled={draftConciliated}
                    onClick={handleAddEntry}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-[11px] font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-white"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Adicionar parcela / lançamento</span>
                  </button>

                  <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono">
                    <span className="text-slate-600">
                      Conciliado:{' '}
                      <strong className="text-slate-900">
                        R$ {formatCurrencyBR(draftReconciliation.valorConciliado)}
                      </strong>
                    </span>
                    <span className="text-slate-600">
                      Diferença:{' '}
                      <strong
                        className={
                          editingOrder.valorTotal - draftReconciliation.valorConciliado > 0.01 &&
                          !hasBonificadoInDraft
                            ? 'text-amber-700'
                            : 'text-emerald-700'
                        }
                      >
                        R${' '}
                        {formatCurrencyBR(
                          Math.max(0, editingOrder.valorTotal - draftReconciliation.valorConciliado)
                        )}
                      </strong>
                    </span>
                  </div>
                </div>
              </div>

              {/* Bloco 2: Controle de Nota Fiscal (NF) */}
              <div className="bg-slate-50/80 border border-slate-200 rounded-xl p-3 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-slate-700">
                    2. Controle de Emissão de Nota Fiscal (NF)
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${INVOICE_STATUS_BADGES[draftNfStatus]}`}
                  >
                    {INVOICE_STATUS_LABELS[draftNfStatus]}
                  </span>
                </div>

                {isOrderOperationallyReadyForInvoice(editingOrder) ? (
                  <div className="flex items-center gap-2 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg px-2.5 py-1.5 text-[11px] font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-600" />
                    <span>
                      Pedido em status <strong>{ORDER_STATUS_LABELS[editingOrder.status]}</strong> —
                      pronto para entrega e emissão da NF.
                    </span>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 bg-amber-50 border border-amber-200 text-amber-800 rounded-lg px-2.5 py-1.5 text-[11px] font-medium">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 text-amber-600" />
                    <span>
                      Pedido em status <strong>{ORDER_STATUS_LABELS[editingOrder.status]}</strong> —
                      normalmente a NF é emitida após ficar pronto para entrega.
                    </span>
                  </div>
                )}

                <div className="grid grid-cols-3 gap-1.5">
                  {(() => {
                    const modalEntriesTotal = Number(
                      draftEntries
                        .reduce((sum, ent) => sum + Math.max(0, Number(ent.valor) || 0), 0)
                        .toFixed(2)
                    );
                    const modalSaldoDevedor = hasBonificadoInDraft
                      ? 0
                      : Math.max(
                          0,
                          Number((editingOrder.valorTotal - modalEntriesTotal).toFixed(2))
                        );
                    const canSwitchModalNf =
                      draftConciliated && modalSaldoDevedor <= 0.009;
                    const modalNfBlockedMsg = !draftConciliated
                      ? 'Só é possível alterar a situação da Nota Fiscal quando o pedido estiver Conciliado.'
                      : 'Só é possível alterar a situação da Nota Fiscal quando o saldo devedor for igual a zero (R$ 0,00).';

                    return (['PENDENTE', 'EMITIDA', 'DISPENSADA'] as InvoiceStatus[]).map(st => {
                      const active = draftNfStatus === st;
                      const isBlockedChange =
                        !active &&
                        !canSwitchModalNf &&
                        (st === 'EMITIDA' || (st === 'DISPENSADA' && !draftConciliated));

                      return (
                        <button
                          key={st}
                          type="button"
                          disabled={isBlockedChange}
                          title={isBlockedChange ? modalNfBlockedMsg : undefined}
                          onClick={() => {
                            if (isBlockedChange) {
                              alert(modalNfBlockedMsg);
                              return;
                            }
                            if (st === 'PENDENTE' && draftNfStatus !== 'PENDENTE') {
                              const confirmed = window.confirm(
                                `Deseja realmente alterar a Nota Fiscal do pedido #${editingOrder.numeroPedido} de volta para "A emitir"?`
                              );
                              if (!confirmed) return;
                            }
                            setDraftNfStatus(st);
                            if (st === 'EMITIDA' && !draftNfDataEmissao) {
                              setDraftNfDataEmissao(toLocalDateInput());
                            }
                          }}
                          className={`py-2 px-2 rounded-lg border text-xs font-bold transition-all disabled:opacity-50 disabled:cursor-not-allowed ${
                            active
                              ? st === 'EMITIDA'
                                ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs cursor-pointer'
                                : st === 'DISPENSADA'
                                ? 'bg-slate-700 text-white border-slate-700 shadow-xs cursor-pointer'
                                : 'bg-rose-600 text-white border-rose-600 shadow-xs cursor-pointer'
                              : isBlockedChange
                              ? 'bg-slate-100 border-slate-200 text-slate-400 opacity-55 cursor-not-allowed'
                              : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100 cursor-pointer'
                          }`}
                        >
                          {st === 'PENDENTE'
                            ? 'A emitir'
                            : st === 'EMITIDA'
                            ? 'Emitida'
                            : 'Dispensada'}
                        </button>
                      );
                    });
                  })()}
                </div>

                {draftNfStatus === 'EMITIDA' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <label className="font-semibold text-slate-700 block mb-0.5">
                        Data de Emissão da NF *
                      </label>
                      <input
                        type="date"
                        required
                        value={draftNfDataEmissao}
                        onChange={e => setDraftNfDataEmissao(e.target.value)}
                        className="w-full bg-white border border-slate-300 rounded-lg p-1.5 sm:p-2 font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="font-semibold text-slate-700 block mb-0.5">
                        Observações Fiscais (opcional)
                      </label>
                      <input
                        type="text"
                        value={draftNfObs}
                        onChange={e => setDraftNfObs(e.target.value)}
                        placeholder="Ex: NF nº 1234, CPF na nota..."
                        className="w-full bg-white border border-slate-300 rounded-lg p-1.5 sm:p-2 text-xs"
                      />
                    </div>
                  </div>
                )}

                {draftNfStatus !== 'EMITIDA' && (
                  <div>
                    <label className="font-semibold text-slate-700 block mb-0.5">
                      Observações Fiscais / Financeiras (opcional)
                    </label>
                    <input
                      type="text"
                      value={draftNfObs}
                      onChange={e => setDraftNfObs(e.target.value)}
                      placeholder={
                        draftNfStatus === 'DISPENSADA'
                          ? 'Ex: Pedido bonificado / cortesia'
                          : 'Observação sobre a NF...'
                      }
                      className="w-full bg-white border border-slate-300 rounded-lg p-1.5 sm:p-2 text-xs"
                    />
                  </div>
                )}

                <div>
                  <label className="font-semibold text-slate-700 block mb-0.5">
                    Observações Internas da Conciliação
                  </label>
                  <textarea
                    rows={2}
                    value={draftObs}
                    onChange={e => setDraftObs(e.target.value)}
                    placeholder="Detalhes da conferência no extrato, taxa de maquininha, etc..."
                    className="w-full bg-white border border-slate-300 rounded-lg p-1.5 sm:p-2 text-xs"
                  />
                </div>
              </div>
            </div>

            <div className="px-3.5 py-2.5 sm:px-6 sm:py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="px-3.5 sm:px-4 py-1.5 sm:py-2 text-xs font-semibold text-slate-600 hover:bg-slate-200 rounded-lg cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingRecord}
                className="flex items-center gap-1.5 px-4 sm:px-5 py-1.5 sm:py-2 bg-brand-600 hover:bg-brand-700 disabled:bg-slate-300 text-white text-xs font-bold rounded-lg cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{savingRecord ? 'Salvando...' : 'Salvar Conciliação & NF'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal de Gestão de Meios de Pagamento */}
      {isChannelsModalOpen && (() => {
        const sortedChannels = [...financialChannels].sort(
          (a, b) => (a.ordem ?? 0) - (b.ordem ?? 0) || a.nome.localeCompare(b.nome, 'pt-BR')
        );
        const unassignedChannels = sortedChannels.filter(ch => !ch.unidadeDestinoId);
        const activeModalUnits = [...units]
          .filter(
            u =>
              u.ativo ||
              sortedChannels.some(ch => ch.unidadeDestinoId === u.id)
          )
          .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
        const filteredChannels = sortedChannels.filter(ch => {
          if (channelModalUnitFilter === 'TODOS') return true;
          if (channelModalUnitFilter === 'SEM_UNIDADE') return !ch.unidadeDestinoId;
          return ch.unidadeDestinoId === channelModalUnitFilter;
        });
        const showUnassignedGroup =
          (channelModalUnitFilter === 'TODOS' || channelModalUnitFilter === 'SEM_UNIDADE') &&
          unassignedChannels.length > 0;
        const unitGroups = activeModalUnits
          .filter(
            u => channelModalUnitFilter === 'TODOS' || channelModalUnitFilter === u.id
          )
          .map(u => ({
            unit: u,
            items: filteredChannels.filter(ch => ch.unidadeDestinoId === u.id),
          }))
          .filter(g => g.items.length > 0);
        const isEditingExisting = Boolean(editingChannel.id);

        return (
        <div
          onClick={closeChannelsModal}
          className="fixed inset-0 bg-slate-900/45 backdrop-blur-xs flex items-center justify-center z-[60] p-2 sm:p-4"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="bg-white rounded-xl sm:rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90dvh] flex flex-col overflow-hidden border border-slate-200"
          >
            <div className="px-4 py-3 sm:px-6 sm:py-4 bg-[#f8f9ff] border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-brand-100 text-brand-700 flex items-center justify-center shrink-0">
                  <CreditCard className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900 leading-tight">
                    Meios de Pagamento (Financeiro)
                  </h3>
                  <p className="text-[11px] text-slate-500 truncate">
                    Associe cada meio à unidade de destino e defina a regra padrão de NF.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeChannelsModal}
                className="text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-lg p-1.5 cursor-pointer transition-colors"
                aria-label="Fechar meios de pagamento"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 sm:p-5 space-y-4 text-xs overflow-y-auto">
              <form
                onSubmit={handleSaveChannelForm}
                className={`rounded-xl border p-3.5 space-y-3 transition-colors ${
                  isEditingExisting
                    ? 'bg-brand-50/50 border-brand-300 ring-1 ring-brand-200'
                    : 'bg-slate-50/80 border-slate-200'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 text-[11px] font-mono font-bold uppercase tracking-wider ${
                      isEditingExisting ? 'text-brand-800' : 'text-slate-600'
                    }`}
                  >
                    {isEditingExisting
                      ? `Editando: ${editingChannel.nome || 'Meio de Pagamento'}`
                      : 'Novo Meio de Pagamento'}
                  </span>
                  {isEditingExisting && (
                    <button
                      type="button"
                      onClick={() =>
                        setEditingChannel({
                          nome: '',
                          categoria: 'OUTROS',
                          exigeNfPadrao: true,
                          unidadeDestinoId: getDefaultChannelUnitId(),
                          ativo: true,
                          ordem: financialChannels.length + 1,
                        })
                      }
                      className="text-[11px] font-semibold text-slate-600 hover:text-slate-900 hover:underline cursor-pointer"
                    >
                      Cancelar edição
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                  <div className="sm:col-span-5">
                    <label className="font-semibold text-slate-700 block mb-1">Nome *</label>
                    <input
                      type="text"
                      required
                      value={editingChannel.nome || ''}
                      onChange={e =>
                        setEditingChannel({ ...editingChannel, nome: e.target.value })
                      }
                      placeholder="Ex: PixC6, Sumup, Rede..."
                      className="w-full h-9 bg-white border border-slate-300 focus:border-brand-500 rounded-lg px-2.5 text-xs outline-none"
                    />
                  </div>
                  <div className="sm:col-span-4">
                    <label className="font-semibold text-slate-700 block mb-1">
                      Unidade de Destino *
                    </label>
                    <div className="relative">
                      <select
                        required
                        value={editingChannel.unidadeDestinoId || ''}
                        onChange={e =>
                          setEditingChannel({
                            ...editingChannel,
                            unidadeDestinoId: e.target.value || undefined,
                          })
                        }
                        aria-label="Unidade de Destino do meio de pagamento"
                        className="w-full h-9 appearance-none bg-white border border-slate-300 focus:border-brand-500 rounded-lg pl-2.5 pr-8 text-xs font-medium outline-none cursor-pointer"
                      >
                        <option value="">Selecione...</option>
                        {units
                          .filter(u => u.ativo || u.id === editingChannel.unidadeDestinoId)
                          .map(u => (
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
                  <div className="sm:col-span-3">
                    <label className="font-semibold text-slate-700 block mb-1">Categoria</label>
                    <div className="relative">
                      <select
                        value={editingChannel.categoria || 'OUTROS'}
                        onChange={e => {
                          const cat = e.target.value as FinancialPaymentCategory;
                          setEditingChannel({
                            ...editingChannel,
                            categoria: cat,
                            exigeNfPadrao:
                              cat === 'BONIFICADO' ? false : editingChannel.exigeNfPadrao,
                          });
                        }}
                        aria-label="Categoria do meio de pagamento"
                        className="w-full h-9 appearance-none bg-white border border-slate-300 focus:border-brand-500 rounded-lg pl-2.5 pr-8 text-xs font-medium outline-none cursor-pointer"
                      >
                        {Object.entries(FINANCIAL_CATEGORY_LABELS).map(([k, label]) => (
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

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <label className="inline-flex items-center gap-2 text-slate-700 font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editingChannel.exigeNfPadrao !== false}
                      onChange={e =>
                        setEditingChannel({
                          ...editingChannel,
                          exigeNfPadrao: e.target.checked,
                        })
                      }
                      className="rounded border-slate-300 text-brand-600"
                    />
                    <span>Exige emissão de NF por padrão</span>
                    {editingChannel.exigeNfPadrao === false && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-200 text-[9px] font-semibold">
                        NF Dispensada
                      </span>
                    )}
                  </label>

                  <button
                    type="submit"
                    disabled={savingChannel}
                    className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-brand-600 hover:bg-brand-700 disabled:bg-slate-300 text-white font-bold cursor-pointer shadow-xs transition-colors"
                  >
                    {isEditingExisting ? (
                      <Save className="w-3.5 h-3.5" />
                    ) : (
                      <Plus className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {savingChannel
                        ? 'Salvando...'
                        : isEditingExisting
                        ? 'Salvar alterações'
                        : 'Adicionar meio'}
                    </span>
                  </button>
                </div>
              </form>

              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-slate-500">
                    Meios Cadastrados ({filteredChannels.length}
                    {channelModalUnitFilter !== 'TODOS' ? ` de ${financialChannels.length}` : ''})
                  </span>
                  <span className="text-[10px] text-slate-400">
                    Clique em um meio para editar
                  </span>
                </div>

                {/* Unit Filter Pills */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setChannelModalUnitFilter('TODOS')}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer ${
                      channelModalUnitFilter === 'TODOS'
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    Todos ({sortedChannels.length})
                  </button>
                  {unassignedChannels.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setChannelModalUnitFilter('SEM_UNIDADE')}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer ${
                        channelModalUnitFilter === 'SEM_UNIDADE'
                          ? 'bg-amber-600 text-white border-amber-600'
                          : 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                      }`}
                    >
                      Sem unidade ({unassignedChannels.length})
                    </button>
                  )}
                  {activeModalUnits.map(u => {
                    const count = sortedChannels.filter(ch => ch.unidadeDestinoId === u.id).length;
                    const scheme = getUnitColorScheme(u.id, units, u.nome);
                    const isSelected = channelModalUnitFilter === u.id;
                    return (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => setChannelModalUnitFilter(u.id)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer ${
                          isSelected
                            ? scheme.badge + ' ring-1 ring-offset-1 ring-slate-400'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${scheme.iconChip.split(' ')[0]}`}
                          aria-hidden="true"
                        />
                        <span>
                          {u.nome} ({count})
                        </span>
                      </button>
                    );
                  })}
                </div>

                {filteredChannels.length === 0 ? (
                  <div className="border border-dashed border-slate-200 rounded-xl p-6 text-center text-slate-400 text-xs">
                    Nenhum meio de pagamento nesta seleção.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {showUnassignedGroup && (
                      <div className="border border-amber-200 rounded-xl overflow-hidden">
                        <div className="px-3.5 py-2 bg-amber-50 border-b border-amber-200 flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold text-amber-900">
                            Sem unidade vinculada — clique para associar
                          </span>
                          <span className="text-[10px] font-mono font-semibold text-amber-800">
                            {unassignedChannels.length}
                          </span>
                        </div>
                        <div className="divide-y divide-amber-100/80">
                          {unassignedChannels.map(ch => (
                            <div
                              key={ch.id}
                              onClick={() => setEditingChannel({ ...ch })}
                              className={`px-3.5 py-2.5 flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                                editingChannel.id === ch.id
                                  ? 'bg-brand-50/80 ring-1 ring-inset ring-brand-300'
                                  : 'bg-white hover:bg-amber-50/40'
                              }`}
                            >
                              <div className="min-w-0 flex flex-wrap items-center gap-1.5">
                                <span
                                  className={`font-bold text-xs ${
                                    ch.ativo
                                      ? getStatementChannelTextColorClass(ch, ch.nome)
                                      : 'text-slate-400 line-through'
                                  }`}
                                >
                                  {ch.nome}
                                </span>
                                <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[9px] font-mono">
                                  {FINANCIAL_CATEGORY_LABELS[ch.categoria]}
                                </span>
                                {!ch.exigeNfPadrao && (
                                  <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[9px] font-semibold">
                                    NF Dispensada
                                  </span>
                                )}
                              </div>
                              <div
                                className="flex items-center gap-1.5 shrink-0"
                                onClick={e => e.stopPropagation()}
                              >
                                <button
                                  type="button"
                                  onClick={() =>
                                    onSaveFinancialChannel({ ...ch, ativo: !ch.ativo })
                                  }
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold border cursor-pointer ${
                                    ch.ativo
                                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                      : 'bg-slate-100 text-slate-500 border-slate-200'
                                  }`}
                                >
                                  {ch.ativo ? 'Ativo' : 'Inativo'}
                                </button>
                                {canDeleteChannels && onDeleteFinancialChannel && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (
                                        confirm(
                                          `Deseja excluir o meio de pagamento "${ch.nome}"? Registros existentes manterão o nome no histórico.`
                                        )
                                      ) {
                                        onDeleteFinancialChannel(ch.id);
                                      }
                                    }}
                                    title="Excluir meio de pagamento"
                                    aria-label={`Excluir meio de pagamento ${ch.nome}`}
                                    className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-md cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {unitGroups.map(({ unit, items }) => {
                      const scheme = getUnitColorScheme(unit.id, units, unit.nome);
                      return (
                        <div
                          key={unit.id}
                          className="border border-slate-200 rounded-xl overflow-hidden"
                        >
                          <div
                            className={`px-3.5 py-2 border-b flex items-center justify-between gap-2 ${scheme.headerBg}`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 ${scheme.iconChip}`}
                                aria-hidden="true"
                              >
                                <Store className="w-3 h-3" />
                              </span>
                              <span className="text-xs font-bold text-slate-900 truncate">
                                {unit.nome}
                              </span>
                            </div>
                            <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-white/80 text-slate-700 border border-slate-200/80">
                              {items.length} {items.length === 1 ? 'meio' : 'meios'}
                            </span>
                          </div>
                          <div className="divide-y divide-slate-100">
                            {items.map(ch => (
                              <div
                                key={ch.id}
                                onClick={() => setEditingChannel({ ...ch })}
                                className={`px-3.5 py-2.5 flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                                  editingChannel.id === ch.id
                                    ? 'bg-brand-50/80 ring-1 ring-inset ring-brand-300'
                                    : 'bg-white hover:bg-slate-50'
                                }`}
                              >
                                <div className="min-w-0 flex flex-wrap items-center gap-1.5">
                                  <span
                                    className={`font-bold text-xs ${
                                      ch.ativo
                                        ? getStatementChannelTextColorClass(ch, ch.nome)
                                        : 'text-slate-400 line-through'
                                    }`}
                                  >
                                    {ch.nome}
                                  </span>
                                  <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[9px] font-mono">
                                    {FINANCIAL_CATEGORY_LABELS[ch.categoria]}
                                  </span>
                                  {!ch.exigeNfPadrao && (
                                    <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[9px] font-semibold">
                                      NF Dispensada
                                    </span>
                                  )}
                                </div>

                                <div
                                  className="flex items-center gap-1.5 shrink-0"
                                  onClick={e => e.stopPropagation()}
                                >
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onSaveFinancialChannel({ ...ch, ativo: !ch.ativo })
                                    }
                                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold border cursor-pointer ${
                                      ch.ativo
                                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                        : 'bg-slate-100 text-slate-500 border-slate-200'
                                    }`}
                                  >
                                    {ch.ativo ? 'Ativo' : 'Inativo'}
                                  </button>
                                  {canDeleteChannels && onDeleteFinancialChannel && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (
                                          confirm(
                                            `Deseja excluir o meio de pagamento "${ch.nome}"? Registros existentes manterão o nome no histórico.`
                                          )
                                        ) {
                                          onDeleteFinancialChannel(ch.id);
                                        }
                                      }}
                                      title="Excluir meio de pagamento"
                                      aria-label={`Excluir meio de pagamento ${ch.nome}`}
                                      className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-md cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            <div className="px-4 py-2.5 sm:px-6 sm:py-3 bg-slate-50 border-t border-slate-200 flex justify-end shrink-0">
              <button
                type="button"
                onClick={closeChannelsModal}
                className="px-4 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-lg cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
        );
      })()}

      {/* Alerta de confirmação quando Meio de Pagamento pertence a outra Unidade de Destino */}
      {pendingChannelUnitMismatch && (
        <div
          onClick={() => setPendingChannelUnitMismatch(null)}
          className="fixed inset-0 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center z-[70] p-3 sm:p-4"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="bg-white rounded-2xl shadow-2xl border border-amber-200 w-full max-w-md p-5 space-y-4"
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-100 border border-amber-300 text-amber-700 flex items-center justify-center shrink-0">
                <AlertCircle className="w-5 h-5" />
              </div>
              <div className="space-y-1.5 text-xs">
                <h3 className="text-sm font-bold text-slate-900">
                  Unidade do Meio de Pagamento Diferente
                </h3>
                <p className="text-slate-600 leading-relaxed">
                  O meio de pagamento{' '}
                  <strong className="text-slate-900">
                    {pendingChannelUnitMismatch.channelName}
                  </strong>{' '}
                  está associado à unidade{' '}
                  <strong className="text-amber-800">
                    {pendingChannelUnitMismatch.channelUnitName}
                  </strong>
                  , que é diferente da unidade de destino do pedido{' '}
                  <strong className="font-mono text-slate-900">
                    {pendingChannelUnitMismatch.order.numeroPedido}
                  </strong>{' '}
                  (
                  <strong className="text-slate-900">
                    {pendingChannelUnitMismatch.orderDestUnitName}
                  </strong>
                  ).
                </p>
                <p className="font-semibold text-slate-700">
                  Deseja confirmar a seleção deste meio de pagamento mesmo assim?
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPendingChannelUnitMismatch(null)}
                className="px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = pendingChannelUnitMismatch;
                  setPendingChannelUnitMismatch(null);
                  if (target.mode === 'inline') {
                    applyInlineChannelChange(
                      target.order,
                      target.record,
                      target.entryIdx,
                      target.channelIdOrName
                    );
                  } else {
                    applyModalChannelSelection(target.entryIdx, target.channelIdOrName);
                  }
                }}
                className="px-4 py-2 text-xs font-bold text-white bg-amber-600 hover:bg-amber-700 rounded-xl shadow-xs cursor-pointer"
              >
                Confirmar mesmo assim
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Relatório de Faturamento (PDF / XLSX) */}
      {isBillingReportModalOpen && (
        <div
          className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-[70] flex items-center justify-center p-2 sm:p-4 overflow-y-auto print:hidden"
          onClick={closeBillingReportModal}
        >
          <div
            className={`bg-white rounded-2xl shadow-xl border border-slate-200 w-full min-w-0 max-w-full ${
              billingReportStep === 'preview' ? 'sm:max-w-6xl' : 'max-w-2xl'
            } overflow-hidden flex flex-col max-h-[92vh] transition-all`}
            onClick={e => e.stopPropagation()}
          >
            <div className="px-3.5 py-3 sm:px-6 sm:py-4 border-b border-slate-200 flex items-center justify-between gap-2 bg-slate-50 shrink-0">
              <div className="min-w-0">
                <h2 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
                  {billingReportStep === 'preview' ? (
                    <Eye className="w-4 h-4 text-brand-600 shrink-0" />
                  ) : (
                    <FileSpreadsheet className="w-4 h-4 text-brand-600 shrink-0" />
                  )}
                  <span>
                    {billingReportStep === 'preview'
                      ? 'Prévia — Relatório de Faturamento'
                      : 'Relatório de Faturamento'}
                  </span>
                </h2>
                <p className="text-[11px] text-slate-500 truncate mt-0.5">
                  {billingReportStep === 'preview'
                    ? 'Confira o relatório completo (PDF e abas do Excel) antes de baixar'
                    : 'Agrupado por Unidade e Conciliação • Classificado por Data do Extrato • PDF ou Excel (.xlsx)'}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {billingReportStep === 'preview' && (
                  <button
                    type="button"
                    disabled={exportingBillingFormat !== null}
                    onClick={() => {
                      clearBillingPreview();
                      setBillingReportStep('config');
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-bold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Ajustar Filtros</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={closeBillingReportModal}
                  aria-label="Fechar modal"
                  className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 rounded-lg cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-3 sm:p-5 overflow-y-auto space-y-3 sm:space-y-4 text-xs flex-1">
              {billingReportStep === 'preview' ? (
                (() => {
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
                          {billingReportData.totalOrders} ped. • Emitido em {billingReportData.generatedAtLabel}
                        </span>
                      </div>

                      <div className="px-3 py-1.5 bg-blue-50 border-b border-blue-200 text-[10px] text-blue-900 font-semibold">
                        Unidade: <strong>{billingReportData.unitLabel}</strong> • Situação:{' '}
                        <strong>{billingReportData.filterLabel}</strong> • Período:{' '}
                        <strong>{billingReportData.dateFilterLabel}</strong> • Extrato:{' '}
                        <strong>{billingReportData.statementPeriodLabel}</strong>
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
                              <th className="py-2 px-2 text-center border border-emerald-800">Forma de Pagamento</th>
                              <th className="py-2 px-2 text-center border border-emerald-800">Nota Fiscal</th>
                            </tr>
                          </thead>
                          <tbody>
                            {billingReportData.groups.length === 0 ? (
                              <tr>
                                <td colSpan={8} className="py-8 text-center text-slate-500 italic">
                                  Nenhum pedido encontrado para os filtros do Relatório de Faturamento.
                                </td>
                              </tr>
                            ) : (
                              billingReportData.groups.map(group => (
                                <React.Fragment key={`prev-${group.unidadeId}-${group.unidadeNome}`}>
                                  <tr className="bg-emerald-100 text-emerald-950 font-bold text-[11px]">
                                    <td colSpan={8} className="py-1.5 px-2.5 border border-emerald-200">
                                      UNIDADE: {group.unidadeNome.toUpperCase()} ({group.rows.length} pedido(s))
                                    </td>
                                  </tr>
                                  {group.subgroups.map(sg => {
                                    const isSubConc = sg.key === 'CONCILIADO';
                                    return (
                                      <React.Fragment key={`prev-${group.unidadeId}-${group.unidadeNome}-${sg.key}`}>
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
                                                  hasOpen
                                                    ? 'bg-rose-50 font-bold text-rose-700'
                                                    : 'text-emerald-700'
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
                                TOTAL GERAL ({billingReportData.totalOrders} ped. • {billingReportData.groups.length} unid.)
                              </td>
                              <td className="py-2 px-2 text-right font-mono border border-emerald-900 whitespace-nowrap">
                                R$ {formatCurrencyBR(billingReportData.grandTotalValor)}
                              </td>
                              <td className="py-2 px-2 text-right font-mono border border-emerald-900 whitespace-nowrap">
                                R$ {formatCurrencyBR(billingReportData.grandTotalRecebido)}
                              </td>
                              <td className="py-2 px-2 text-right font-mono border border-emerald-900 whitespace-nowrap">
                                R$ {formatCurrencyBR(billingReportData.grandTotalSaldo)}
                              </td>
                              <td colSpan={2} className="py-2 px-2 border border-emerald-900" />
                            </tr>
                          </tfoot>
                        </table>
                      </div>
                      {billingReportData.bonificadoRows.length > 0 && (
                        <div className="border border-purple-200 rounded-xl overflow-hidden bg-white">
                          <div className="px-3 py-2 bg-purple-800 text-white flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono font-bold uppercase tracking-wider">
                            <span className="inline-flex items-center gap-1.5 min-w-0">
                              <Gift className="w-3.5 h-3.5 shrink-0" />
                              Pedidos Bonificados (Cortesias — fora do faturamento)
                            </span>
                            <span className="shrink-0">
                              {billingReportData.totalBonificados} ped. • R$ {formatCurrencyBR(billingReportData.grandTotalBonificadoComercial)}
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
                                  <th className="py-1.5 px-2 border border-purple-200 text-right">Valor Comercial</th>
                                  <th className="py-1.5 px-2 border border-purple-200 text-center">Nota Fiscal</th>
                                </tr>
                              </thead>
                              <tbody>
                                {billingReportData.bonificadoRows.map((bRow, bIdx) => (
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
                                    TOTAL DE BONIFICAÇÕES ({billingReportData.totalBonificados} pedido(s) — fora do faturamento)
                                  </td>
                                  <td className="py-1.5 px-2 border border-purple-200 text-right font-mono whitespace-nowrap">
                                    R$ {formatCurrencyBR(billingReportData.grandTotalBonificadoComercial)}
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

                  const totalConcCount = billingReportData.groups.reduce(
                    (s, g) => s + (g.subgroups.find(sg => sg.key === 'CONCILIADO')?.rows.length || 0),
                    0
                  );
                  const totalNonConcCount = billingReportData.groups.reduce(
                    (s, g) =>
                      s + (g.subgroups.find(sg => sg.key === 'NAO_CONCILIADO')?.rows.length || 0),
                    0
                  );

                  return (
                    <div className="space-y-3">
                      <div className="inline-flex flex-wrap rounded-lg border border-slate-300 bg-slate-100 p-0.5 gap-0.5">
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

                      {billingPreviewTab === 'pdf' && billingPdfPreviewUrl ? (
                        <div className="space-y-3">
                          <div className="hidden sm:block">
                            <iframe
                              src={billingPdfPreviewUrl}
                              title="Prévia do Relatório de Faturamento PDF"
                              className="w-full h-[64vh] rounded-xl border border-slate-300 bg-slate-100"
                            />
                          </div>
                          <div className="sm:hidden space-y-2.5">
                            <div className="flex items-center justify-between gap-2 bg-blue-50 border border-blue-200 rounded-xl p-2.5">
                              <span className="text-[11px] font-semibold text-blue-900">
                                Prévia do PDF pronta
                              </span>
                              <a
                                href={billingPdfPreviewUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-blue-300 rounded-lg text-[11px] font-bold text-blue-800"
                              >
                                <ExternalLink className="w-3 h-3" />
                                <span>Abrir PDF</span>
                              </a>
                            </div>
                            {renderFaturamentoTablePreview()}
                          </div>
                        </div>
                      ) : billingPreviewTab === 'resumo' ? (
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
                              {billingReportData.groups.length} unidade(s) • Emitido em {billingReportData.generatedAtLabel}
                            </span>
                          </div>
                          <div className="overflow-x-auto max-w-full max-h-[54vh]">
                            <table className="w-full min-w-[620px] text-left border-collapse text-[11px]">
                              <thead className="sticky top-0 z-10 bg-emerald-700 text-white text-[10px] font-bold">
                                <tr>
                                  <th className="py-2 px-2.5 text-left border border-emerald-800">Unidade</th>
                                  <th className="py-2 px-2 text-center border border-emerald-800">Pedidos</th>
                                  <th className="py-2 px-2 text-center border border-emerald-800">Conciliados</th>
                                  <th className="py-2 px-2 text-center border border-emerald-800">Não Conciliados</th>
                                  <th className="py-2 px-2 text-right border border-emerald-800">Valor Total</th>
                                  <th className="py-2 px-2 text-right border border-emerald-800">Valor Recebido</th>
                                  <th className="py-2 px-2.5 text-right border border-emerald-800">Saldo a Receber</th>
                                </tr>
                              </thead>
                              <tbody>
                                {billingReportData.groups.length === 0 ? (
                                  <tr>
                                    <td colSpan={7} className="py-8 text-center text-slate-500 italic">
                                      Nenhuma unidade encontrada nos filtros selecionados.
                                    </td>
                                  </tr>
                                ) : (
                                  billingReportData.groups.map((group, idx) => {
                                    const cCount =
                                      group.subgroups.find(sg => sg.key === 'CONCILIADO')?.rows
                                        .length || 0;
                                    const ncCount =
                                      group.subgroups.find(sg => sg.key === 'NAO_CONCILIADO')?.rows
                                        .length || 0;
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
                                            group.totalSaldo > 0.009
                                              ? 'text-rose-700 bg-rose-50'
                                              : 'text-emerald-700'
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
                                    TOTAL GERAL ({billingReportData.groups.length} unid.)
                                  </td>
                                  <td className="py-2 px-2 text-center font-mono border border-emerald-900">
                                    {billingReportData.totalOrders}
                                  </td>
                                  <td className="py-2 px-2 text-center font-mono border border-emerald-900">
                                    {totalConcCount}
                                  </td>
                                  <td className="py-2 px-2 text-center font-mono border border-emerald-900">
                                    {totalNonConcCount}
                                  </td>
                                  <td className="py-2 px-2 text-right font-mono border border-emerald-900 whitespace-nowrap">
                                    R$ {formatCurrencyBR(billingReportData.grandTotalValor)}
                                  </td>
                                  <td className="py-2 px-2 text-right font-mono border border-emerald-900 whitespace-nowrap">
                                    R$ {formatCurrencyBR(billingReportData.grandTotalRecebido)}
                                  </td>
                                  <td className="py-2 px-2.5 text-right font-mono border border-emerald-900 whitespace-nowrap">
                                    R$ {formatCurrencyBR(billingReportData.grandTotalSaldo)}
                                  </td>
                                </tr>
                              </tfoot>
                            </table>
                          </div>
                        </div>
                      ) : (
                        renderFaturamentoTablePreview()
                      )}
                    </div>
                  );
                })()
              ) : (
                <>
              {/* Unidade/Situação + Período do Extrato */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-500">
                      Unidade e Situação
                    </label>
                    {(billingReportUnitId !== 'all' || billingReportStatus !== 'TODOS') && (
                      <button
                        type="button"
                        onClick={() => {
                          setBillingReportUnitId('all');
                          setBillingReportStatus('TODOS');
                        }}
                        className="text-[10px] font-bold text-brand-700 hover:underline cursor-pointer"
                      >
                        Limpar
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <div>
                      <span className="block text-[9px] font-semibold text-slate-500 mb-0.5">
                        Unidade
                      </span>
                      <div className="relative">
                        <select
                          aria-label="Filtrar relatório por unidade"
                          value={billingReportUnitId}
                          onChange={e => setBillingReportUnitId(e.target.value)}
                          className="w-full h-8 appearance-none bg-white border border-slate-300 rounded-lg pl-2 pr-6 text-[11px] font-semibold text-slate-800 outline-none focus:border-brand-500 cursor-pointer"
                        >
                          <option value="all">Todas as Unidades</option>
                          {sortedBillingUnits.map(unit => (
                            <option key={unit.id} value={unit.id}>
                              {unit.nome}
                            </option>
                          ))}
                        </select>
                        <ChevronDown
                          className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2"
                          aria-hidden="true"
                        />
                      </div>
                    </div>
                    <div>
                      <span className="block text-[9px] font-semibold text-slate-500 mb-0.5">
                        Situação
                      </span>
                      <div className="relative">
                        <select
                          aria-label="Filtrar relatório por situação"
                          value={billingReportStatus}
                          onChange={e =>
                            setBillingReportStatus(e.target.value as BillingReportStatusFilter)
                          }
                          className="w-full h-8 appearance-none bg-white border border-slate-300 rounded-lg pl-2 pr-6 text-[11px] font-semibold text-slate-800 outline-none focus:border-brand-500 cursor-pointer"
                        >
                          {Object.entries(BILLING_REPORT_STATUS_LABELS).map(([k, label]) => (
                            <option key={k} value={k}>
                              {label}
                            </option>
                          ))}
                        </select>
                        <ChevronDown
                          className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2"
                          aria-hidden="true"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-500">
                      Data do Extrato (opcional)
                    </label>
                    {(billingReportStartDate || billingReportEndDate) && (
                      <button
                        type="button"
                        onClick={() => {
                          setBillingReportStartDate('');
                          setBillingReportEndDate('');
                        }}
                        className="text-[10px] font-bold text-brand-700 hover:underline cursor-pointer"
                      >
                        Limpar
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <div>
                      <span className="block text-[9px] font-semibold text-slate-500 mb-0.5">
                        De
                      </span>
                      <input
                        type="date"
                        max={todayLocalDate}
                        value={billingReportStartDate}
                        onChange={e => setBillingReportStartDate(e.target.value)}
                        aria-label="Data inicial do extrato"
                        className="w-full h-8 bg-white border border-slate-300 rounded-lg px-2 font-mono text-[11px] text-slate-800"
                      />
                    </div>
                    <div>
                      <span className="block text-[9px] font-semibold text-slate-500 mb-0.5">
                        Até
                      </span>
                      <input
                        type="date"
                        max={todayLocalDate}
                        value={billingReportEndDate}
                        onChange={e => setBillingReportEndDate(e.target.value)}
                        aria-label="Data final do extrato"
                        className="w-full h-8 bg-white border border-slate-300 rounded-lg px-2 font-mono text-[11px] text-slate-800"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* KPIs de prévia */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5">
                  <span className="text-[10px] font-mono uppercase text-slate-500 block">
                    Pedidos
                  </span>
                  <span className="text-sm font-mono font-bold text-slate-900">
                    {billingReportData.totalOrders}
                  </span>
                  <span className="text-[10px] text-slate-500 block">
                    {billingReportData.groups.length} unidade(s)
                  </span>
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5">
                  <span className="text-[10px] font-mono uppercase text-slate-500 block">
                    Valor
                  </span>
                  <span className="text-sm font-mono font-bold text-slate-900">
                    R$ {formatCurrencyBR(billingReportData.grandTotalValor)}
                  </span>
                </div>
                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-2.5">
                  <span className="text-[10px] font-mono uppercase text-emerald-800 block">
                    Valor Recebido
                  </span>
                  <span className="text-sm font-mono font-bold text-emerald-700">
                    R$ {formatCurrencyBR(billingReportData.grandTotalRecebido)}
                  </span>
                </div>
                <div
                  className={`border rounded-xl p-2.5 ${
                    billingReportData.grandTotalSaldo > 0.009
                      ? 'bg-rose-50 border-rose-200'
                      : 'bg-emerald-50 border-emerald-200'
                  }`}
                >
                  <span
                    className={`text-[10px] font-mono uppercase block ${
                      billingReportData.grandTotalSaldo > 0.009
                        ? 'text-rose-800'
                        : 'text-emerald-800'
                    }`}
                  >
                    Saldo a Receber
                  </span>
                  <span
                    className={`text-sm font-mono font-bold ${
                      billingReportData.grandTotalSaldo > 0.009
                        ? 'text-rose-700'
                        : 'text-emerald-700'
                    }`}
                  >
                    R$ {formatCurrencyBR(billingReportData.grandTotalSaldo)}
                  </span>
                </div>
              </div>

              {/* Prévia agrupada por Unidade */}
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                  <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-600">
                    Prévia por Unidade
                  </span>
                  <span className="text-[10px] font-mono text-slate-500">
                    Ordem: Data do Extrato ↑
                  </span>
                </div>
                {billingReportData.groups.length === 0 ? (
                  <div className="py-6 text-center text-xs text-slate-400">
                    Nenhum pedido encontrado com os filtros selecionados.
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
                        {billingReportData.groups.map(group => (
                          <React.Fragment key={`${group.unidadeId}-${group.unidadeNome}`}>
                            <tr className="bg-emerald-50/40">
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
                                  group.totalSaldo > 0.009
                                    ? 'text-rose-600'
                                    : 'text-emerald-700'
                                }`}
                              >
                                R$ {formatCurrencyBR(group.totalSaldo)}
                              </td>
                            </tr>
                            {group.subgroups.map(sg => (
                              <tr
                                key={`${group.unidadeId}-${group.unidadeNome}-${sg.key}`}
                                className="bg-white"
                              >
                                <td className="py-1 pl-5 pr-2 text-[10px] font-semibold">
                                  <span
                                    className={
                                      sg.key === 'CONCILIADO'
                                        ? 'text-emerald-700'
                                        : 'text-amber-700'
                                    }
                                  >
                                    ↳ {sg.label}
                                  </span>
                                </td>
                                <td className="py-1 px-2 text-center font-mono text-[10px] text-slate-600">
                                  {sg.rows.length}
                                </td>
                                <td className="py-1 px-2 text-right font-mono text-[10px] text-slate-700 whitespace-nowrap">
                                  R$ {formatCurrencyBR(sg.totalValor)}
                                </td>
                                <td className="py-1 px-2 text-right font-mono text-[10px] text-emerald-700 whitespace-nowrap">
                                  R$ {formatCurrencyBR(sg.totalRecebido)}
                                </td>
                                <td
                                  className={`py-1 px-2.5 text-right font-mono text-[10px] font-semibold whitespace-nowrap ${
                                    sg.totalSaldo > 0.009
                                      ? 'text-rose-600'
                                      : 'text-emerald-700'
                                  }`}
                                >
                                  R$ {formatCurrencyBR(sg.totalSaldo)}
                                </td>
                              </tr>
                            ))}
                          </React.Fragment>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {billingReportData.bonificadoRows.length > 0 && (
                <div className="border border-purple-200 rounded-xl overflow-hidden">
                  <div className="px-3 py-2 bg-purple-50 border-b border-purple-200 flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 min-w-0 text-[10px] font-mono font-bold uppercase tracking-wider text-purple-900">
                      <Gift className="w-3.5 h-3.5 text-purple-700 shrink-0" />
                      Pedidos Bonificados (Cortesias — fora do faturamento)
                    </span>
                    <span className="text-[10px] font-mono font-bold text-purple-800 shrink-0">
                      {billingReportData.totalBonificados} ped. • R$ {formatCurrencyBR(billingReportData.grandTotalBonificadoComercial)}
                    </span>
                  </div>
                  <div className="max-h-36 overflow-y-auto overflow-x-auto max-w-full">
                    <table className="w-full text-left border-collapse text-[11px]">
                      <thead className="sticky top-0 bg-purple-50/90 border-b border-purple-200 text-[10px] font-mono uppercase text-purple-900">
                        <tr>
                          <th className="py-1.5 px-2 font-bold">Unidade</th>
                          <th className="py-1.5 px-2 font-bold">Pedido</th>
                          <th className="py-1.5 px-2 font-bold">Cliente</th>
                          <th className="py-1.5 px-2 font-bold">Motivo</th>
                          <th className="py-1.5 px-2 text-right font-bold">Val. Comercial</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-purple-100">
                        {billingReportData.bonificadoRows.map(bRow => (
                          <tr key={`${bRow.unidadeId}-${bRow.numeroPedido}`} className="bg-white">
                            <td className="py-1 px-2 font-semibold text-slate-800 truncate max-w-[110px]">
                              {bRow.unidadeNome}
                            </td>
                            <td className="py-1 px-2 font-mono font-bold text-slate-900 whitespace-nowrap">
                              {bRow.numeroPedido}
                            </td>
                            <td className="py-1 px-2 text-slate-700 truncate max-w-[120px]">
                              {bRow.clienteNome}
                            </td>
                            <td className="py-1 px-2 text-purple-800 font-medium truncate max-w-[130px]">
                              {bRow.motivoLabel}
                            </td>
                            <td className="py-1 px-2 text-right font-mono font-bold text-purple-900 whitespace-nowrap">
                              R$ {formatCurrencyBR(bRow.valorComercial)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
                </>
              )}
            </div>

            <div className="px-3.5 py-2.5 sm:px-6 sm:py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-end gap-2 shrink-0">
              {billingReportStep === 'preview' ? (
                <button
                  type="button"
                  disabled={exportingBillingFormat !== null}
                  onClick={() => {
                    clearBillingPreview();
                    setBillingReportStep('config');
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-bold rounded-lg cursor-pointer disabled:opacity-60"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Voltar</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={preparingBillingPreview || exportingBillingFormat !== null}
                  onClick={() => void handleOpenBillingPreview()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-bold rounded-lg shadow-xs transition-colors cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>{preparingBillingPreview ? 'Preparando prévia...' : 'Pré-visualizar'}</span>
                </button>
              )}
              <button
                type="button"
                disabled={preparingBillingPreview || exportingBillingFormat !== null}
                onClick={closeBillingReportModal}
                className="px-3.5 py-1.5 bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-bold rounded-lg cursor-pointer disabled:opacity-60"
              >
                Fechar
              </button>
              <button
                type="button"
                disabled={preparingBillingPreview || exportingBillingFormat !== null}
                onClick={() => void handleExportBillingPdf()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-xs font-bold rounded-lg shadow-xs transition-colors cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>{exportingBillingFormat === 'PDF' ? 'Gerando PDF...' : 'Baixar PDF'}</span>
              </button>
              <button
                type="button"
                disabled={preparingBillingPreview || exportingBillingFormat !== null}
                onClick={() => void handleExportBillingExcel()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold rounded-lg shadow-xs transition-colors cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>
                  {exportingBillingFormat === 'XLSX'
                    ? 'Gerando Excel...'
                    : 'Baixar Excel (.xlsx)'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      <FinanceiroReportModal
        isOpen={isFinanceiroReportModalOpen}
        onClose={() => setIsFinanceiroReportModalOpen(false)}
        allRows={allEligibleFinancialRows}
        filteredRows={filteredRows}
        units={units}
        channels={financialChannels}
        activeUnitId={activeUnitId}
        initialGroupBy={groupBy}
        searchTerm={searchTerm}
      />
    </div>
  );
};
