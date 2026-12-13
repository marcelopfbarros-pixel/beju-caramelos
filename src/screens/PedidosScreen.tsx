import React, { useState, useEffect, useMemo, useRef } from 'react';
import { normalizeSearchText } from '../utils/textSearch';
import { HybridFilterSort } from '../components/HybridFilterSort';
import { ColumnFilterSortHeader } from '../components/ColumnFilterSortHeader';
import { CurrencyInput, formatCurrencyBR } from '../components/CurrencyInput';
import { TimeSelect15 } from '../components/TimeSelect15';
import { useExpandedGroups } from '../hooks/useExpandedGroups';
import { useCompactToolbar } from '../hooks/useCompactToolbar';
import { ORDER_CARD_STATUS_STYLES, isReplenishmentOrder, REPLENISHMENT_CARD_STYLE } from '../utils/orderStatusStyles';
import { computeReservedStockMap, getUnitProductAvailability } from '../utils/stockAvailability';
import {
  PAYMENT_STATUS_BADGE_CLASSES,
  PAYMENT_STATUS_LABELS,
  getEffectivePaymentStatus,
  getOrderPaidAmount,
  getOrderRemainingAmount,
} from '../utils/paymentStatus';
import {
  addHoursToDateTime,
  applyDeliveryShiftToDate,
  combineDateWithTime,
  extractTimeHHmm,
  formatDeliveryTimeRange,
  inferDeliveryShiftFromDateTime
} from '../utils/deliveryTimeRange';
import { 
  Order, 
  Product, 
  StoreUnit, 
  Category, 
  OrderStatus, 
  DeliveryType, 
  DeliveryShift,
  PaymentMethod,
  PaymentStatus,
  OrderItem,
  Customer,
  SaveOrderOptions,
  StockItem,
  DeliveryFeeZone,
  UserProfile,
  BonificadoMotivo
} from '../types';
import {
  BONIFICADO_MOTIVO_OPTIONS,
  canManageBonificado,
  getBonificadoMotivoLabel,
  getOrderBonifiedCommercialValue
} from '../utils/bonificacao';
import { resolveOrderBillingUnitId } from '../utils/faturamentoReportData';
import { getUnitColorScheme } from '../utils/unitColors';
import { 
  AlarmClock,
  Calendar,
  Plus, 
  Download, 
  Phone, 
  Truck, 
  Store, 
  Copy, 
  Check, 
  X, 
  Trash2, 
  ChevronRight,
  ChevronDown,
  Filter,
  Sparkles,
  AlertCircle,
  AlertTriangle,
  Printer,
  LayoutGrid,
  Table as TableIcon,
  MessageSquare,
  MapPin,
  Loader2,
  Gift,
  Layers,
  RotateCcw
} from 'lucide-react';
import { PedidosReportModal } from '../components/PedidosReportModal';
import { WhatsAppImportModal } from '../components/WhatsAppImportModal';
import { CancelOrderReasonModal } from '../components/CancelOrderReasonModal';
import { ParsedWhatsAppOrder } from '../services/whatsappParserService';
import { PrintReportHeader } from '../components/PrintReportHeader';
import { SearchInput } from '../components/SearchInput';
import { formatPhoneBR } from '../utils/phoneFormat';
import { evaluateRetroactiveOrderDates } from '../utils/retroactiveDate';
import {
  AddressSuggestion,
  isGooglePlacesConfigured,
  resolveAddressSuggestionDetails,
  searchAddressSuggestions
} from '../services/addressAutocompleteService';
import {
  buildWhatsAppUrl,
  formatOrderSummaryMessage,
  formatStatusNotificationMessage,
  dispatchWhatsAppMessage,
  getWhatsAppAutomationSettings,
  calculateNearestUnitAndDeliveryFee,
  normalizePhoneForWhatsApp,
  openWhatsAppUrl
} from '../services/whatsappAutomationService';

interface PedidosScreenProps {
  orders: Order[];
  products: Product[];
  units: StoreUnit[];
  categories: Category[];
  customers: Customer[];
  stock?: StockItem[];
  deliveryFeeZones?: DeliveryFeeZone[];
  activeUnitId: string;
  currentUserRole?: UserProfile['role'];
  onVerifyPin?: (pin: string) => Promise<boolean> | boolean;
  requestedStatusFilter?: {
    status: string;
    expandGroups?: boolean;
    searchTerm?: string;
    editOrderId?: string;
    nonce: number;
  } | null;
  onConsumeStatusFilterRequest?: () => void;
  prefillNewOrder?: {
    sourceLeadId: string;
    clienteNome: string;
    clienteTelefone: string;
    unidadeOrigemId: string;
    dataEvento?: string;
    observacoes?: string;
    nonce: number;
  } | null;
  onConsumePrefillNewOrder?: () => void;
  parsedOrderImport?: {
    parsed: ParsedWhatsAppOrder;
    nonce: number;
  } | null;
  onConsumeParsedOrderImport?: () => void;
  onSaveOrder: (order: Order, options?: SaveOrderOptions) => void;
  onDeleteOrder?: (orderId: string, forceCancelFirst?: boolean) => void;
  selectedOrderId?: string;
  onSelectOrder: (order: Order) => void;
  onSaveCustomer: (customer: Customer) => void;
}

function getCurrentLocalDateTime(): string {
  const now = new Date();
  const tzOffset = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - tzOffset).toISOString().slice(0, 16);
}

function toLocalDateTimeInput(isoStr?: string): string {
  if (!isoStr) return getCurrentLocalDateTime();
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(isoStr)) return isoStr;
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return getCurrentLocalDateTime();
  const tzOffset = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - tzOffset).toISOString().slice(0, 16);
}

function formatDateKeyBR(dateKey?: string): string {
  if (!dateKey || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return '—';
  const [y, m, d] = dateKey.split('-');
  return `${d}/${m}/${y}`;
}

function matchesDateRange(dateKey: string, startDate: string, endDate: string): boolean {
  if (!startDate && !endDate) return true;
  if (!dateKey) return false;
  if (startDate && endDate && startDate > endDate) return false;
  if (startDate && dateKey < startDate) return false;
  if (endDate && dateKey > endDate) return false;
  return true;
}

function formatCustomRangeLabel(prefix: string, startDate: string, endDate: string): string {
  if (startDate && endDate) {
    return `${prefix}: ${formatDateKeyBR(startDate)}–${formatDateKeyBR(endDate)}`;
  }
  if (startDate) {
    return `${prefix}: a partir de ${formatDateKeyBR(startDate)}`;
  }
  if (endDate) {
    return `${prefix}: até ${formatDateKeyBR(endDate)}`;
  }
  return `${prefix}: Período`;
}

function combineOrderDateWithLocalTime(dateKey: string, existingIso?: string): string {
  const localExisting = existingIso ? toLocalDateTimeInput(existingIso) : '';
  const hhmm =
    localExisting && localExisting.length >= 16 ? localExisting.slice(11, 16) : '12:00';
  const parsed = new Date(`${dateKey}T${hhmm}:00`);
  if (Number.isNaN(parsed.getTime())) {
    return new Date().toISOString();
  }
  return parsed.toISOString();
}

type PedidosOrderDateFilter =
  | 'TODOS'
  | 'HOJE'
  | 'ULTIMOS_7_DIAS'
  | 'ULTIMOS_30_DIAS'
  | 'MES_ATUAL'
  | 'PERIODO';

type PedidosDeliveryDateFilter =
  | 'TODOS'
  | 'ATRASADOS'
  | 'HOJE'
  | 'AMANHA'
  | 'PROXIMOS_7_DIAS'
  | 'MES_ATUAL'
  | 'PERIODO';

type PedidosSortBy =
  | 'ENTREGA_ASC'
  | 'ENTREGA_DESC'
  | 'URGENCIA'
  | 'DATA_PEDIDO_DESC'
  | 'DATA_PEDIDO_ASC'
  | 'VALOR_DESC'
  | 'VALOR_ASC'
  | 'CLIENTE_ASC'
  | 'CLIENTE_DESC'
  | 'MODALIDADE_ASC'
  | 'MODALIDADE_DESC'
  | 'LOJA_ASC'
  | 'LOJA_DESC'
  | 'PAGAMENTO_ASC'
  | 'PAGAMENTO_DESC'
  | 'STATUS_ASC'
  | 'STATUS_DESC';

type PedidosPaymentColumnFilter = 'TODOS' | 'PENDENTE' | 'SINAL' | 'PAGO' | 'BONIFICADO';

export const PedidosScreen: React.FC<PedidosScreenProps> = ({
  orders,
  products,
  units,
  categories,
  customers,
  stock = [],
  deliveryFeeZones = [],
  activeUnitId,
  currentUserRole,
  onVerifyPin,
  requestedStatusFilter,
  onConsumeStatusFilterRequest,
  prefillNewOrder,
  onConsumePrefillNewOrder,
  parsedOrderImport,
  onConsumeParsedOrderImport,
  onSaveOrder,
  onDeleteOrder,
  onSelectOrder,
  onSaveCustomer
}) => {
  const [searchTerm, setSearchTerm] = useState(() => requestedStatusFilter?.searchTerm || '');
  const [orderNumberFilter, setOrderNumberFilter] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>(
    () => requestedStatusFilter?.status || 'SEM_ENTREGUES'
  );
  const [orderDateFilter, setOrderDateFilter] = useState<PedidosOrderDateFilter>('TODOS');
  const [orderDateStart, setOrderDateStart] = useState<string>('');
  const [orderDateEnd, setOrderDateEnd] = useState<string>('');
  const [deliveryDateFilter, setDeliveryDateFilter] = useState<PedidosDeliveryDateFilter>('TODOS');
  const [deliveryDateStart, setDeliveryDateStart] = useState<string>('');
  const [deliveryDateEnd, setDeliveryDateEnd] = useState<string>('');
  const isOrderDateRangeInvalid =
    orderDateFilter === 'PERIODO' &&
    Boolean(orderDateStart && orderDateEnd && orderDateStart > orderDateEnd);
  const isDeliveryDateRangeInvalid =
    deliveryDateFilter === 'PERIODO' &&
    Boolean(deliveryDateStart && deliveryDateEnd && deliveryDateStart > deliveryDateEnd);
  const [deliveryTypeFilter, setDeliveryTypeFilter] = useState<'TODOS' | 'DELIVERY' | 'RETIRADA'>('TODOS');
  const [unitColumnFilter, setUnitColumnFilter] = useState<string>('TODOS');
  const [paymentStatusFilter, setPaymentStatusFilter] = useState<PedidosPaymentColumnFilter>('TODOS');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [sortBy, setSortBy] = useState<PedidosSortBy>('ENTREGA_ASC');
  const [groupBy, setGroupBy] = useState<'NENHUM' | 'MODALIDADE' | 'LOJA_ORIGEM' | 'DATA_ENTREGA' | 'STATUS' | 'PAGAMENTO'>('LOJA_ORIGEM');

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 60000);
    return () => window.clearInterval(timer);
  }, []);
  const { isGroupExpanded, toggleGroup, expandAll } = useExpandedGroups(groupBy);
  const [verifyingStatusPin, setVerifyingStatusPin] = useState(false);
  const [viewMode, setViewMode] = useState<'TABLE' | 'CARDS'>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 'CARDS' : 'TABLE'
  );
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [activeSourceLeadId, setActiveSourceLeadId] = useState<string | null>(null);
  const [pendingStatusChange, setPendingStatusChange] = useState<OrderStatus | null>(null);
  const [pendingQuickPinChange, setPendingQuickPinChange] = useState<{
    order: Order;
    nextStatus: OrderStatus;
  } | null>(null);
  const [pendingQuickStatusConfirm, setPendingQuickStatusConfirm] = useState<{
    order: Order;
    nextStatus: OrderStatus;
  } | null>(null);
  const [pendingModalStatusConfirm, setPendingModalStatusConfirm] = useState<OrderStatus | null>(null);
  const [pendingCancelTarget, setPendingCancelTarget] = useState<
    | { mode: 'quick'; order: Order }
    | { mode: 'modal' }
    | { mode: 'modal_save' }
    | null
  >(null);
  const [orderToDelete, setOrderToDelete] = useState<Order | null>(null);
  const [statusAuthPin, setStatusAuthPin] = useState('');
  const [statusAuthError, setStatusAuthError] = useState('');
  const [isWhatsAppModalOpen, setIsWhatsAppModalOpen] = useState(false);
  const [isExportReportModalOpen, setIsExportReportModalOpen] = useState(false);
  const [importBanner, setImportBanner] = useState<{
    source: 'gemini' | 'local_fallback';
    unmatchedItems: string[];
    fallbackReason?: string;
  } | null>(null);
  const [copyFeedback, setCopyFeedback] = useState(false);

  // Item selector & Discount state
  const [selectedProdToAdd, setSelectedProdToAdd] = useState<string>('');
  const [productSearch, setProductSearch] = useState<string>('');
  const [showProductSuggestions, setShowProductSuggestions] = useState<boolean>(false);
  const [selectedQtyToAdd, setSelectedQtyToAdd] = useState<number>(1);
  const [discountType, setDiscountType] = useState<'R$' | '%'>('R$');
  const [discountValue, setDiscountValue] = useState<number>(0);
  const discountConfigRef = useRef<{ type: 'R$' | '%'; value: number }>({ type: 'R$', value: 0 });
  const routeCalcRequestIdRef = useRef(0);

  const updateDiscountConfig = (type: 'R$' | '%', value: number) => {
    discountConfigRef.current = { type, value };
    setDiscountType(type);
    setDiscountValue(value);
  };
  const [saveCustomerToBase, setSaveCustomerToBase] = useState<boolean>(true);
  const [showCustomerSuggestions, setShowCustomerSuggestions] = useState<boolean>(false);
  const [addressSuggestions, setAddressSuggestions] = useState<AddressSuggestion[]>([]);
  const [showAddressSuggestions, setShowAddressSuggestions] = useState<boolean>(false);
  const [loadingAddressSuggestions, setLoadingAddressSuggestions] = useState<boolean>(false);
  const [activeAddressIdx, setActiveAddressIdx] = useState<number>(-1);
  const addressAbortRef = useRef<AbortController | null>(null);
  const addressDebounceRef = useRef<number | null>(null);
  const suppressAddressSearchRef = useRef<boolean>(false);
  const [skipStockMovement, setSkipStockMovement] = useState<boolean>(false);
  const [skipWhatsAppNotification, setSkipWhatsAppNotification] = useState<boolean>(false);
  const retroactiveOptionsTouchedRef = useRef<{ stock: boolean; whatsapp: boolean }>({
    stock: false,
    whatsapp: false,
  });
  const [pendingRetroactiveSave, setPendingRetroactiveSave] = useState<{
    order: Order;
    orderDateKey: string;
    deliveryDateKey: string;
    isOrderDatePast: boolean;
    isDeliveryDatePast: boolean;
    isOrderAfterDelivery: boolean;
  } | null>(null);

  const resetRetroactiveOptions = () => {
    setSkipStockMovement(false);
    setSkipWhatsAppNotification(false);
    retroactiveOptionsTouchedRef.current = { stock: false, whatsapp: false };
    setPendingRetroactiveSave(null);
  };

  const renderRetroactiveDateBadge = () => (
    <span
      className="inline-flex items-center gap-1 text-[11px] font-bold text-red-600 whitespace-nowrap"
      role="alert"
    >
      <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>Data retroativa</span>
    </span>
  );

  // New Order Form State in Logical Order
  const [editingOrder, setEditingOrder] = useState<Partial<Order>>({
    numeroPedido: `#PED-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`,
    status: 'CONFIRMADO',
    dataPedido: new Date().toISOString(),
    dataHoraEntrega: getCurrentLocalDateTime(),
    dataHoraEntregaFim: addHoursToDateTime(getCurrentLocalDateTime(), 1),
    turnoEntrega: inferDeliveryShiftFromDateTime(getCurrentLocalDateTime()),
    tipoEntrega: 'DELIVERY',
    unidadeOrigemId: activeUnitId !== 'all' ? activeUnitId : units[0]?.id || 'u-central',
    clienteNome: '',
    clienteTelefone: '',
    clienteEndereco: '',
    enderecoEntrega: '',
    taxaEntrega: 15.00,
    desconto: 0.00,
    formaPagamento: 'pix',
    trocoPara: undefined,
    instrucoesPagamento: '',
    observacoes: '',
    itens: []
  });

  const todayDateKey = getCurrentLocalDateTime().slice(0, 10);
  const editingOrderDateKey = editingOrder.dataPedido
    ? toLocalDateTimeInput(editingOrder.dataPedido).slice(0, 10)
    : todayDateKey;
  const editingDeliveryDateKey = editingOrder.dataHoraEntrega
    ? toLocalDateTimeInput(editingOrder.dataHoraEntrega).slice(0, 10)
    : todayDateKey;
  const isNewOrderModal = !editingOrder.id;
  const savedEditingOrder = editingOrder.id
    ? orders.find(o => o.id === editingOrder.id)
    : undefined;
  const savedEditingOrderDateKey = savedEditingOrder?.dataPedido
    ? toLocalDateTimeInput(savedEditingOrder.dataPedido).slice(0, 10)
    : null;
  const savedEditingDeliveryDateKey = savedEditingOrder?.dataHoraEntrega
    ? toLocalDateTimeInput(savedEditingOrder.dataHoraEntrega).slice(0, 10)
    : null;
  const {
    isOrderDateRetroactive,
    isDeliveryDateRetroactive,
    hasRetroactiveDate: hasEditingRetroactiveDate,
  } = evaluateRetroactiveOrderDates({
    isNewOrder: isNewOrderModal,
    todayDateKey,
    orderDateKey: editingOrderDateKey,
    deliveryDateKey: editingDeliveryDateKey,
    savedOrderDateKey: savedEditingOrderDateKey,
    savedDeliveryDateKey: savedEditingDeliveryDateKey,
  });
  const isEditingOrderAfterDelivery = Boolean(
    editingOrderDateKey && editingDeliveryDateKey && editingOrderDateKey > editingDeliveryDateKey
  );
  const isCanceledOrderModal = editingOrder.status === 'CANCELADO';

  useEffect(() => {
    if (!isCanceledOrderModal) return;
    setShowCustomerSuggestions(false);
    setShowAddressSuggestions(false);
    setShowProductSuggestions(false);
  }, [isCanceledOrderModal]);

  useEffect(() => {
    if (!hasEditingRetroactiveDate) {
      setSkipStockMovement(false);
      setSkipWhatsAppNotification(false);
      retroactiveOptionsTouchedRef.current = { stock: false, whatsapp: false };
      return;
    }
    if (!retroactiveOptionsTouchedRef.current.stock) {
      setSkipStockMovement(isDeliveryDateRetroactive);
    }
    if (!retroactiveOptionsTouchedRef.current.whatsapp) {
      setSkipWhatsAppNotification(true);
    }
  }, [hasEditingRetroactiveDate, isDeliveryDateRetroactive]);

  const modalReservedMap = useMemo(
    () => computeReservedStockMap(orders, editingOrder.id),
    [orders, editingOrder.id]
  );

  const productMap = useMemo(() => new Map(products.map(p => [p.id, p])), [products]);
  const [expandedOrderIds, setExpandedOrderIds] = useState<Set<string>>(() => new Set());
  const toggleOrderExpanded = (orderId: string) => {
    setExpandedOrderIds(prev => {
      const next = new Set(prev);
      if (next.has(orderId)) next.delete(orderId);
      else next.add(orderId);
      return next;
    });
  };

  const nowDate = new Date(nowMs);
  const toLocalDateKeyFromDate = (d: Date): string => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };
  const todayKey = toLocalDateKeyFromDate(nowDate);
  const tomorrowKey = toLocalDateKeyFromDate(
    new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate() + 1)
  );
  const next7EndKey = toLocalDateKeyFromDate(
    new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate() + 7)
  );
  const days7AgoKey = toLocalDateKeyFromDate(
    new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate() - 7)
  );
  const days30AgoKey = toLocalDateKeyFromDate(
    new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate() - 30)
  );
  const currentMonthPrefix = todayKey.slice(0, 7);

  const getOrderUrgencyState = (order: Order): 'OVERDUE' | 'TODAY' | 'NORMAL' => {
    if (order.status === 'ENTREGUE' || order.status === 'CANCELADO') return 'NORMAL';
    const deliveryKey = order.dataHoraEntrega
      ? toLocalDateTimeInput(order.dataHoraEntrega).slice(0, 10)
      : '';
    if (!deliveryKey) return 'NORMAL';
    const endTimeRef = order.dataHoraEntregaFim || order.dataHoraEntrega;
    const endMs = endTimeRef ? new Date(endTimeRef).getTime() : NaN;
    if (deliveryKey < todayKey || (!Number.isNaN(endMs) && endMs < nowMs)) {
      return 'OVERDUE';
    }
    if (deliveryKey === todayKey) return 'TODAY';
    return 'NORMAL';
  };

  // Filtered & sorted orders
  const filteredOrders = orders
    .filter(o => {
      const matchesUnit = activeUnitId === 'all' || resolveOrderBillingUnitId(o) === activeUnitId;
      const matchesStatus =
        statusFilter === 'TODOS'
          ? true
          : statusFilter === 'SEM_ENTREGUES'
          ? o.status !== 'ENTREGUE' && o.status !== 'CANCELADO'
          : o.status === statusFilter;

      const orderKey = o.dataPedido ? toLocalDateTimeInput(o.dataPedido).slice(0, 10) : '';
      const matchesOrderDate =
        orderDateFilter === 'TODOS'
          ? true
          : orderDateFilter === 'HOJE'
          ? orderKey === todayKey
          : orderDateFilter === 'ULTIMOS_7_DIAS'
          ? Boolean(orderKey) && orderKey >= days7AgoKey && orderKey <= todayKey
          : orderDateFilter === 'ULTIMOS_30_DIAS'
          ? Boolean(orderKey) && orderKey >= days30AgoKey && orderKey <= todayKey
          : orderDateFilter === 'PERIODO'
          ? matchesDateRange(orderKey, orderDateStart, orderDateEnd)
          : orderKey.startsWith(currentMonthPrefix);

      const deliveryKey = o.dataHoraEntrega
        ? toLocalDateTimeInput(o.dataHoraEntrega).slice(0, 10)
        : '';
      const matchesDeliveryDate =
        deliveryDateFilter === 'TODOS'
          ? true
          : deliveryDateFilter === 'ATRASADOS'
          ? getOrderUrgencyState(o) === 'OVERDUE'
          : deliveryDateFilter === 'HOJE'
          ? deliveryKey === todayKey
          : deliveryDateFilter === 'AMANHA'
          ? deliveryKey === tomorrowKey
          : deliveryDateFilter === 'PROXIMOS_7_DIAS'
          ? Boolean(deliveryKey) && deliveryKey >= todayKey && deliveryKey <= next7EndKey
          : deliveryDateFilter === 'PERIODO'
          ? matchesDateRange(deliveryKey, deliveryDateStart, deliveryDateEnd)
          : deliveryKey.startsWith(currentMonthPrefix);

      const matchesDeliveryType =
        deliveryTypeFilter === 'TODOS' ? true : o.tipoEntrega === deliveryTypeFilter;

      const matchesUnitColumn =
        unitColumnFilter === 'TODOS'
          ? true
          : o.unidadeOrigemId === unitColumnFilter;

      const matchesPaymentStatus = (() => {
        if (paymentStatusFilter === 'TODOS') return true;
        if (paymentStatusFilter === 'BONIFICADO') return Boolean(o.bonificado);
        if (isReplenishmentOrder(o) || (o.bonificado && o.valorTotal <= 0.009)) return false;
        return getEffectivePaymentStatus(o) === paymentStatusFilter;
      })();

      const normalizedOrderNumberFilter = normalizeSearchText(orderNumberFilter).trim();
      const matchesOrderNumber =
        !normalizedOrderNumberFilter ||
        normalizeSearchText(o.numeroPedido).includes(normalizedOrderNumberFilter);

      const normalizedSearch = normalizeSearchText(searchTerm).trim();
      const searchDigits = searchTerm.replace(/\D/g, '');
      const matchesSearch =
        !normalizedSearch ||
        normalizeSearchText(o.numeroPedido).includes(normalizedSearch) ||
        normalizeSearchText(o.clienteNome).includes(normalizedSearch) ||
        o.clienteTelefone.includes(searchTerm) ||
        (searchDigits.length >= 3 &&
          o.clienteTelefone.replace(/\D/g, '').includes(searchDigits));
      return (
        matchesUnit &&
        matchesStatus &&
        matchesOrderDate &&
        matchesDeliveryDate &&
        matchesDeliveryType &&
        matchesUnitColumn &&
        matchesPaymentStatus &&
        matchesOrderNumber &&
        matchesSearch
      );
    })
    .sort((a, b) => {
      if (sortBy === 'ENTREGA_ASC') {
        return new Date(a.dataHoraEntrega).getTime() - new Date(b.dataHoraEntrega).getTime();
      }
      if (sortBy === 'ENTREGA_DESC') {
        return new Date(b.dataHoraEntrega).getTime() - new Date(a.dataHoraEntrega).getTime();
      }
      if (sortBy === 'URGENCIA') {
        const rank = (o: Order) => {
          const u = getOrderUrgencyState(o);
          return u === 'OVERDUE' ? 0 : u === 'TODAY' ? 1 : 2;
        };
        const cmp = rank(a) - rank(b);
        if (cmp !== 0) return cmp;
        return new Date(a.dataHoraEntrega).getTime() - new Date(b.dataHoraEntrega).getTime();
      }
      if (sortBy === 'DATA_PEDIDO_DESC') {
        return new Date(b.dataPedido || 0).getTime() - new Date(a.dataPedido || 0).getTime();
      }
      if (sortBy === 'DATA_PEDIDO_ASC') {
        return new Date(a.dataPedido || 0).getTime() - new Date(b.dataPedido || 0).getTime();
      }
      if (sortBy === 'VALOR_DESC') {
        return b.valorTotal - a.valorTotal;
      }
      if (sortBy === 'VALOR_ASC') {
        return a.valorTotal - b.valorTotal;
      }
      if (sortBy === 'CLIENTE_DESC') {
        return b.clienteNome.localeCompare(a.clienteNome, 'pt-BR');
      }
      if (sortBy === 'MODALIDADE_ASC') {
        return a.tipoEntrega.localeCompare(b.tipoEntrega, 'pt-BR');
      }
      if (sortBy === 'MODALIDADE_DESC') {
        return b.tipoEntrega.localeCompare(a.tipoEntrega, 'pt-BR');
      }
      if (sortBy === 'LOJA_ASC' || sortBy === 'LOJA_DESC') {
        const nameA = units.find(u => u.id === a.unidadeOrigemId)?.nome || '';
        const nameB = units.find(u => u.id === b.unidadeOrigemId)?.nome || '';
        return sortBy === 'LOJA_ASC'
          ? nameA.localeCompare(nameB, 'pt-BR')
          : nameB.localeCompare(nameA, 'pt-BR');
      }
      if (sortBy === 'PAGAMENTO_ASC' || sortBy === 'PAGAMENTO_DESC') {
        const payLabel = (o: Order) =>
          o.bonificado && o.valorTotal <= 0.009
            ? 'BONIFICADO'
            : `${o.formaPagamento || ''} ${getEffectivePaymentStatus(o)}`;
        return sortBy === 'PAGAMENTO_ASC'
          ? payLabel(a).localeCompare(payLabel(b), 'pt-BR')
          : payLabel(b).localeCompare(payLabel(a), 'pt-BR');
      }
      if (sortBy === 'STATUS_ASC' || sortBy === 'STATUS_DESC') {
        const orderList: OrderStatus[] = [
          'PENDENTE',
          'CONFIRMADO',
          'EM_PRODUCAO',
          'PRONTO',
          'EM_ROTA',
          'ENTREGUE',
          'CANCELADO',
        ];
        const idxA = orderList.indexOf(a.status);
        const idxB = orderList.indexOf(b.status);
        return sortBy === 'STATUS_ASC' ? idxA - idxB : idxB - idxA;
      }
      return a.clienteNome.localeCompare(b.clienteNome, 'pt-BR');
    });

  const computeDiscountAmount = (subtotal: number, dType: 'R$' | '%', dVal: number): number => {
    if (dVal <= 0) return 0;
    if (dType === '%') {
      const pct = Math.min(100, Math.max(0, dVal));
      return Number(((subtotal * pct) / 100).toFixed(2));
    }
    return Math.max(0, dVal);
  };

  // Calculate Order Totals dynamically
  const calculateTotals = (itens: OrderItem[], taxa: number, desc: number) => {
    const subtotal = Number(itens.reduce((acc, i) => acc + i.quantidade * i.precoUnitario, 0).toFixed(2));
    const total = Number(Math.max(0, subtotal + taxa - desc).toFixed(2));
    return { subtotal, total };
  };

  const handleAddItem = (productId: string, qty = 1) => {
    const prod = products.find(p => p.id === productId);
    if (!prod || qty <= 0) return;

    const currentItens = editingOrder.itens || [];
    const existingIndex = currentItens.findIndex(i => i.produtoId === productId);

    let updatedItens: OrderItem[];
    if (existingIndex >= 0) {
      updatedItens = currentItens.map((item, idx) => {
        if (idx === existingIndex) {
          const qtd = item.quantidade + qty;
          return { ...item, quantidade: qtd, subtotal: qtd * item.precoUnitario };
        }
        return item;
      });
    } else {
      updatedItens = [
        ...currentItens,
        {
          id: `item-${Date.now()}-${Math.random()}`,
          produtoId: prod.id,
          quantidade: qty,
          precoUnitario: prod.precoUnitario,
          subtotal: qty * prod.precoUnitario
        }
      ];
    }

    const subtotalCalc = updatedItens.reduce((acc, i) => acc + (i.quantidade * i.precoUnitario), 0);
    const computedDesc = editingOrder.bonificado
      ? Number(subtotalCalc.toFixed(2))
      : computeDiscountAmount(subtotalCalc, discountType, discountValue);
    if (editingOrder.bonificado) {
      updateDiscountConfig('R$', computedDesc);
    }
    const { subtotal, total } = calculateTotals(
      updatedItens,
      editingOrder.taxaEntrega || 0,
      computedDesc
    );

    setEditingOrder(prev => ({
      ...prev,
      itens: updatedItens,
      desconto: computedDesc,
      valorSubtotal: subtotal,
      valorTotal: total
    }));
  };

  const handleUpdateItemQuantity = (itemId: string, delta: number) => {
    const currentItens = editingOrder.itens || [];
    const updatedItens = currentItens
      .map(item => {
        if (item.id === itemId) {
          const novaQtd = Math.max(0, item.quantidade + delta);
          return { ...item, quantidade: novaQtd, subtotal: novaQtd * item.precoUnitario };
        }
        return item;
      })
      .filter(item => item.quantidade > 0);

    const subtotalCalc = updatedItens.reduce((acc, i) => acc + (i.quantidade * i.precoUnitario), 0);
    const computedDesc = editingOrder.bonificado
      ? Number(subtotalCalc.toFixed(2))
      : computeDiscountAmount(subtotalCalc, discountType, discountValue);
    if (editingOrder.bonificado) {
      updateDiscountConfig('R$', computedDesc);
    }
    const { subtotal, total } = calculateTotals(
      updatedItens,
      editingOrder.taxaEntrega || 0,
      computedDesc
    );

    setEditingOrder(prev => ({
      ...prev,
      itens: updatedItens,
      desconto: computedDesc,
      valorSubtotal: subtotal,
      valorTotal: total
    }));
  };

  const commitOrderSave = (fullOrder: Order, options?: SaveOrderOptions) => {
    // Save/link new customer to base if requested and not already registered
    if (saveCustomerToBase) {
      const normalizedPhone = fullOrder.clienteTelefone.replace(/\D/g, '');
      const alreadyExists = customers.some(
        c =>
          c.telefone.replace(/\D/g, '') === normalizedPhone ||
          c.nome.toLowerCase() === fullOrder.clienteNome.trim().toLowerCase()
      );
      if (!alreadyExists) {
        onSaveCustomer({
          id: `cli-${Date.now()}`,
          nome: fullOrder.clienteNome.trim(),
          telefone: fullOrder.clienteTelefone.trim(),
          endereco: fullOrder.enderecoEntrega?.trim() || fullOrder.clienteEndereco?.trim() || '',
          detalheEntrega: fullOrder.detalheEntrega?.trim() || undefined
        });
      }
    }

    onSaveOrder(fullOrder, {
      ...options,
      sourceLeadId: activeSourceLeadId || options?.sourceLeadId,
    });
    setActiveSourceLeadId(null);
    setPendingRetroactiveSave(null);
    setIsModalOpen(false);
    setImportBanner(null);
  };

  const handleSave = (overrideCancelReason?: string) => {
    if (!editingOrder.dataHoraEntrega) {
      alert('O campo "Data/Hora Combinada" é obrigatório.');
      return;
    }
    if (!editingOrder.clienteNome || !editingOrder.clienteTelefone) {
      alert('Por favor, informe ao menos o Nome e o WhatsApp do cliente.');
      return;
    }
    if (!editingOrder.itens || editingOrder.itens.length === 0) {
      alert('Adicione ao menos um produto ao pedido.');
      return;
    }
    const existingOrder = editingOrder.id ? orders.find(o => o.id === editingOrder.id) : undefined;
    const allowBonificado = canManageBonificado(currentUserRole);
    const effectiveBonificado = allowBonificado
      ? Boolean(editingOrder.bonificado)
      : Boolean(existingOrder?.bonificado);
    const effectiveBonificadoMotivo = allowBonificado
      ? editingOrder.bonificadoMotivo
      : existingOrder?.bonificadoMotivo;

    if (effectiveBonificado && !effectiveBonificadoMotivo) {
      alert('Selecione o Motivo da Bonificação.');
      return;
    }

    const effectiveCancelReason =
      editingOrder.status === 'CANCELADO'
        ? (typeof overrideCancelReason === 'string'
            ? overrideCancelReason
            : editingOrder.motivoCancelamento || ''
          ).trim() || undefined
        : undefined;

    if (editingOrder.status === 'CANCELADO' && !effectiveCancelReason) {
      setPendingCancelTarget({ mode: 'modal_save' });
      return;
    }

    const subtotalCalc = editingOrder.itens.reduce((acc, i) => acc + (i.quantidade * i.precoUnitario), 0);
    const effectiveTaxa = editingOrder.tipoEntrega === 'DELIVERY' ? (editingOrder.taxaEntrega || 0) : 0;
    const finalDesc = effectiveBonificado
      ? Number(subtotalCalc.toFixed(2))
      : computeDiscountAmount(subtotalCalc, discountType, discountValue);
    const { subtotal, total } = calculateTotals(
      editingOrder.itens,
      effectiveTaxa,
      finalDesc
    );
    const resolvedPayStatus: PaymentStatus =
      effectiveBonificado && total <= 0.009
        ? 'PAGO'
        : getEffectivePaymentStatus(editingOrder);
    const resolvedPaidAmount =
      effectiveBonificado && total <= 0.009
        ? 0
        : resolvedPayStatus === 'PAGO'
        ? total
        : resolvedPayStatus === 'SINAL'
        ? getOrderPaidAmount({ ...editingOrder, valorTotal: total })
        : 0;

    const fullOrder: Order = {
      id: editingOrder.id || `ord-${Date.now()}`,
      numeroPedido: editingOrder.numeroPedido || `#PED-${Date.now()}`,
      status: (editingOrder.status as OrderStatus) || 'CONFIRMADO',
      dataPedido: editingOrder.dataPedido || new Date().toISOString(),
      dataHoraEntrega: editingOrder.dataHoraEntrega || new Date().toISOString(),
      dataHoraEntregaFim:
        editingOrder.dataHoraEntregaFim ||
        addHoursToDateTime(editingOrder.dataHoraEntrega || new Date().toISOString(), 1),
      turnoEntrega:
        editingOrder.tipoEntrega === 'DELIVERY'
          ? editingOrder.turnoEntrega || inferDeliveryShiftFromDateTime(editingOrder.dataHoraEntrega)
          : undefined,
      tipoEntrega: (editingOrder.tipoEntrega as DeliveryType) || 'DELIVERY',
      unidadeOrigemId: editingOrder.unidadeOrigemId || units[0].id,
      unidadeRetiradaId:
        editingOrder.tipoEntrega === 'RETIRADA'
          ? editingOrder.unidadeRetiradaId || editingOrder.unidadeOrigemId
          : undefined,
      clienteNome: editingOrder.clienteNome || '',
      clienteTelefone: formatPhoneBR(editingOrder.clienteTelefone || '') || editingOrder.clienteTelefone || '',
      clienteEndereco: editingOrder.clienteEndereco,
      enderecoEntrega: editingOrder.tipoEntrega === 'DELIVERY' ? editingOrder.enderecoEntrega : undefined,
      valorSubtotal: subtotal,
      taxaEntrega: effectiveTaxa,
      desconto: finalDesc,
      valorTotal: total,
      formaPagamento: (editingOrder.formaPagamento as PaymentMethod) || 'pix',
      bonificado: effectiveBonificado,
      bonificadoMotivo: effectiveBonificado ? effectiveBonificadoMotivo : undefined,
      statusPagamento: resolvedPayStatus,
      valorPago: resolvedPaidAmount,
      trocoPara: editingOrder.trocoPara,
      instrucoesPagamento: editingOrder.instrucoesPagamento,
      observacoes: editingOrder.observacoes,
      detalheEntrega: editingOrder.detalheEntrega,
      motivoCancelamento: effectiveCancelReason,
      trackingToken: editingOrder.trackingToken,
      campanhaCodigo: editingOrder.campanhaCodigo || existingOrder?.campanhaCodigo,
      itens: editingOrder.itens
    };

    if (hasEditingRetroactiveDate) {
      setPendingRetroactiveSave({
        order: fullOrder,
        orderDateKey: editingOrderDateKey,
        deliveryDateKey: editingDeliveryDateKey,
        isOrderDatePast: isOrderDateRetroactive,
        isDeliveryDatePast: isDeliveryDateRetroactive,
        isOrderAfterDelivery: isEditingOrderAfterDelivery,
      });
      return;
    }

    commitOrderSave(fullOrder, undefined);
  };

  const [routeCalcBadge, setRouteCalcBadge] = useState<string | null>(null);

  const handleOpenEditOrder = (order: Order) => {
    setActiveSourceLeadId(null);
    routeCalcRequestIdRef.current += 1;
    resetRetroactiveOptions();
    setImportBanner(null);
    setRouteCalcBadge(null);
    setAddressSuggestions([]);
    setShowAddressSuggestions(false);
    setLoadingAddressSuggestions(false);
    updateDiscountConfig('R$', order.desconto || 0);
    setSelectedProdToAdd(products.find(p => p.ativo)?.id || '');
    setSelectedQtyToAdd(1);
    setEditingOrder({
      ...order,
      clienteTelefone: formatPhoneBR(order.clienteTelefone || '') || order.clienteTelefone || '',
      dataPedido: order.dataPedido || new Date().toISOString(),
      dataHoraEntrega: toLocalDateTimeInput(order.dataHoraEntrega),
      dataHoraEntregaFim: order.dataHoraEntregaFim
        ? toLocalDateTimeInput(order.dataHoraEntregaFim)
        : addHoursToDateTime(toLocalDateTimeInput(order.dataHoraEntrega), 1),
      turnoEntrega:
        order.turnoEntrega ||
        (order.tipoEntrega === 'DELIVERY'
          ? inferDeliveryShiftFromDateTime(order.dataHoraEntrega)
          : undefined),
      itens: (order.itens || []).map(i => ({ ...i }))
    });
    setIsModalOpen(true);
  };

  useEffect(() => {
    if (!prefillNewOrder) return;
    const baseDelivery =
      prefillNewOrder.dataEvento && /^\d{4}-\d{2}-\d{2}$/.test(prefillNewOrder.dataEvento)
        ? combineDateWithTime(prefillNewOrder.dataEvento, '12:00')
        : getCurrentLocalDateTime();
    const endDelivery = addHoursToDateTime(baseDelivery, 1);
    const shift = inferDeliveryShiftFromDateTime(baseDelivery);

    setActiveSourceLeadId(prefillNewOrder.sourceLeadId);
    setImportBanner(null);
    setRouteCalcBadge(null);
    setAddressSuggestions([]);
    setShowAddressSuggestions(false);
    setLoadingAddressSuggestions(false);
    setEditingOrder({
      numeroPedido: `#PED-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`,
      status: 'CONFIRMADO',
      dataPedido: new Date().toISOString(),
      dataHoraEntrega: baseDelivery,
      dataHoraEntregaFim: endDelivery,
      turnoEntrega: shift,
      tipoEntrega: 'DELIVERY',
      unidadeOrigemId:
        prefillNewOrder.unidadeOrigemId ||
        (activeUnitId !== 'all' ? activeUnitId : units[0]?.id || 'u-central'),
      clienteNome: prefillNewOrder.clienteNome || '',
      clienteTelefone: formatPhoneBR(prefillNewOrder.clienteTelefone || '') || prefillNewOrder.clienteTelefone || '',
      clienteEndereco: '',
      enderecoEntrega: '',
      taxaEntrega: 15.0,
      desconto: 0,
      valorSubtotal: 0,
      valorTotal: 15.0,
      formaPagamento: 'pix',
      statusPagamento: 'PENDENTE',
      valorPago: 0,
      observacoes: prefillNewOrder.observacoes || '',
      itens: [],
    });
    setIsModalOpen(true);
    onConsumePrefillNewOrder?.();
  }, [prefillNewOrder?.nonce, prefillNewOrder, activeUnitId, units, onConsumePrefillNewOrder]);

  useEffect(() => {
    if (!parsedOrderImport) return;
    handleWhatsAppOrderParsed(parsedOrderImport.parsed);
    onConsumeParsedOrderImport?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parsedOrderImport?.nonce]);

  useEffect(() => {
    if (!requestedStatusFilter) return;
    if (requestedStatusFilter.status) {
      setStatusFilter(requestedStatusFilter.status);
    }
    setOrderDateFilter('TODOS');
    setOrderDateStart('');
    setOrderDateEnd('');
    setDeliveryDateFilter('TODOS');
    setDeliveryDateStart('');
    setDeliveryDateEnd('');
    setDeliveryTypeFilter('TODOS');
    setUnitColumnFilter('TODOS');
    setPaymentStatusFilter('TODOS');
    setOrderNumberFilter('');
    if (requestedStatusFilter.searchTerm !== undefined) {
      setSearchTerm(requestedStatusFilter.searchTerm);
    }
    if (requestedStatusFilter.expandGroups) {
      expandAll();
    }
    if (requestedStatusFilter.editOrderId) {
      const targetOrder = orders.find(o => o.id === requestedStatusFilter.editOrderId);
      if (targetOrder) {
        onSelectOrder(targetOrder);
        handleOpenEditOrder(targetOrder);
      }
    }
    onConsumeStatusFilterRequest?.();
  }, [
    requestedStatusFilter?.nonce,
    requestedStatusFilter?.status,
    requestedStatusFilter?.searchTerm,
    requestedStatusFilter?.expandGroups,
    requestedStatusFilter?.editOrderId,
    orders,
    expandAll,
    onSelectOrder,
    onConsumeStatusFilterRequest
  ]);

  const recalculateNearestStoreAndFee = async (
    addr: string,
    cep: string | undefined,
    itensToCalc?: OrderItem[],
    preferExplicitUnitId?: string,
    preserveExplicitFee?: number
  ) => {
    if (!addr.trim() && !(cep || '').replace(/\D/g, '')) return;
    const requestId = ++routeCalcRequestIdRef.current;
    setRouteCalcBadge('Calculando loja mais próxima e taxa...');
    try {
      const res = await calculateNearestUnitAndDeliveryFee(addr, cep, units, deliveryFeeZones);
      if (requestId !== routeCalcRequestIdRef.current) return;
      const { type: activeDiscountType, value: activeDiscountValue } = discountConfigRef.current;
      const resolvedFee = preserveExplicitFee !== undefined ? preserveExplicitFee : res.deliveryFee;

      setEditingOrder(prev => {
        const items = itensToCalc || prev.itens || [];
        const fee = prev.tipoEntrega === 'RETIRADA' ? 0 : prev.bonificado ? (prev.taxaEntrega || 0) : resolvedFee;
        const rawSubtotal = Number(items.reduce((acc, i) => acc + i.quantidade * i.precoUnitario, 0).toFixed(2));
        const computedDesc = prev.bonificado
          ? rawSubtotal
          : computeDiscountAmount(rawSubtotal, activeDiscountType, activeDiscountValue);
        const { subtotal, total } = calculateTotals(items, fee, computedDesc);
        return {
          ...prev,
          unidadeOrigemId: preferExplicitUnitId || res.nearestUnit?.id || prev.unidadeOrigemId,
          taxaEntrega: fee,
          desconto: computedDesc,
          valorSubtotal: subtotal,
          valorTotal: total
        };
      });
      setRouteCalcBadge(
        res.matchedZone
          ? `Zona cadastrada: ${res.matchedZone.bairro} (${res.nearestUnit?.nome}) • Taxa: R$ ${formatCurrencyBR(resolvedFee)} (~${res.matchedZone.tempoEstimadoMinutos} min)`
          : `Loja mais próxima: ${res.nearestUnit?.nome} (~${res.distanceKm} km) • Taxa: R$ ${formatCurrencyBR(resolvedFee)}`
      );
    } catch {
      if (requestId === routeCalcRequestIdRef.current) {
        setRouteCalcBadge(null);
      }
    }
  };

  const handleWhatsAppOrderParsed = (parsed: ParsedWhatsAppOrder) => {
    routeCalcRequestIdRef.current += 1;
    resetRetroactiveOptions();
    const defaultFee = getWhatsAppAutomationSettings().defaultDeliveryFee ?? 18.0;
    const hasExplicitTaxa = parsed.taxaEntrega !== undefined;
    const taxa =
      parsed.tipoEntrega === 'DELIVERY'
        ? hasExplicitTaxa
          ? parsed.taxaEntrega!
          : defaultFee
        : 0.0;
    const desconto = Number((parsed.desconto || 0).toFixed(2));
    const { subtotal, total } = calculateTotals(parsed.itens, taxa, desconto);
      setRouteCalcBadge(null);
      setAddressSuggestions([]);
      setShowAddressSuggestions(false);
      setLoadingAddressSuggestions(false);
      updateDiscountConfig('R$', desconto);

      setEditingOrder({
        numeroPedido: `#PED-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`,
        status: 'CONFIRMADO',
        dataPedido: new Date().toISOString(),
        dataHoraEntrega: parsed.dataHoraEntrega,
        dataHoraEntregaFim: parsed.dataHoraEntregaFim || addHoursToDateTime(parsed.dataHoraEntrega, 1),
        turnoEntrega: parsed.turnoEntrega,
        tipoEntrega: parsed.tipoEntrega,
        unidadeOrigemId: parsed.unidadeSugeridaId || (activeUnitId !== 'all' ? activeUnitId : units[0]?.id || 'u-central'),
        unidadeRetiradaId: parsed.tipoEntrega === 'RETIRADA'
          ? (parsed.unidadeSugeridaId || (activeUnitId !== 'all' ? activeUnitId : units[0]?.id))
          : undefined,
        clienteNome: parsed.clienteNome,
        clienteTelefone: formatPhoneBR(parsed.clienteTelefone || '') || parsed.clienteTelefone || '',
      clienteEndereco: parsed.enderecoEntrega || '',
      enderecoEntrega: parsed.enderecoEntrega || '',
      taxaEntrega: taxa,
      desconto,
      valorSubtotal: subtotal,
      valorTotal: total,
      formaPagamento: parsed.formaPagamento,
      trocoPara: parsed.trocoPara,
      instrucoesPagamento: '',
      observacoes: parsed.observacoes || '',
      itens: parsed.itens
    });

    if (parsed.tipoEntrega === 'DELIVERY' && parsed.enderecoEntrega) {
      if (!hasExplicitTaxa) {
        recalculateNearestStoreAndFee(
          parsed.enderecoEntrega,
          undefined,
          parsed.itens,
          parsed.unidadeSugeridaId
        );
      } else if (!parsed.unidadeSugeridaId) {
        recalculateNearestStoreAndFee(
          parsed.enderecoEntrega,
          undefined,
          parsed.itens,
          undefined,
          taxa
        );
      }
    }

    setImportBanner({
      source: parsed.source,
      unmatchedItems: parsed.unmatchedItems,
      fallbackReason: parsed.fallbackReason
    });
    setIsModalOpen(true);
  };

  const handleCopySummary = (order: Partial<Order>) => {
    const summary = formatOrderSummaryMessage(order, products, units);

    navigator.clipboard.writeText(summary);
    setCopyFeedback(true);
    setTimeout(() => setCopyFeedback(false), 2000);
  };

  const ORDER_STATUS_FLOW: OrderStatus[] = ['PENDENTE', 'CONFIRMADO', 'EM_PRODUCAO', 'PRONTO', 'EM_ROTA', 'ENTREGUE'];
  const ALL_ORDER_STATUSES: OrderStatus[] = [...ORDER_STATUS_FLOW, 'CANCELADO'];
  const isDeletableOrderStatus = (status?: OrderStatus) =>
    status === 'PENDENTE' || status === 'CANCELADO';
  const STATUS_BADGES: Record<OrderStatus, string> = {
    PENDENTE: 'bg-amber-100 text-amber-800 border-amber-300',
    CONFIRMADO: 'bg-emerald-100 text-emerald-800 border-emerald-300',
    EM_PRODUCAO: 'bg-blue-100 text-blue-800 border-blue-300',
    PRONTO: 'bg-purple-100 text-purple-800 border-purple-300',
    EM_ROTA: 'bg-indigo-100 text-indigo-800 border-indigo-300',
    ENTREGUE: 'bg-slate-100 text-slate-700 border-slate-300',
    CANCELADO: 'bg-red-100 text-red-800 border-red-300'
  };

  const handleQuickStatusChange = (order: Order, nextStatus: OrderStatus) => {
    if (order.status === nextStatus) return;
    if (order.status === 'ENTREGUE' && nextStatus !== 'ENTREGUE') {
      setPendingQuickPinChange({ order, nextStatus });
      setStatusAuthPin('');
      setStatusAuthError('');
      return;
    }
    if (nextStatus === 'CANCELADO') {
      setPendingCancelTarget({ mode: 'quick', order });
      return;
    }
    setPendingQuickStatusConfirm({ order, nextStatus });
  };

  const renderStatusControl = (order: Order) => {
    return (
      <div
        className="inline-flex items-center print:hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <select
          value={order.status}
          onChange={(e) => handleQuickStatusChange(order, e.target.value as OrderStatus)}
          aria-label={`Alterar status do pedido ${order.numeroPedido}`}
          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border cursor-pointer focus:outline-none max-w-[108px] ${STATUS_BADGES[order.status]}`}
        >
          {ALL_ORDER_STATUSES.map(st => (
            <option key={st} value={st} className="bg-white text-slate-900">
              {st}
            </option>
          ))}
        </select>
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
        {order.status === 'CANCELADO' && order.motivoCancelamento && (
          <div className="px-3 py-2 bg-red-50 border-t border-red-200 text-[11px] text-red-900">
            <strong className="font-semibold">Justificativa do cancelamento:</strong>{' '}
            <span>{order.motivoCancelamento}</span>
          </div>
        )}
      </div>
    );
  };

  const hideModalidade = groupBy === 'MODALIDADE';
  const hideStatus = groupBy === 'STATUS';
  const hidePagamento = groupBy === 'PAGAMENTO';
  const visibleColumnCount =
    8 -
    (hideStatus ? 1 : 0) -
    (hidePagamento ? 1 : 0);

  const groupedOrders = useMemo(() => {
    if (groupBy === 'NENHUM') {
      return [{ key: 'ALL', label: '', orders: filteredOrders }];
    }
    const statusLabels: Record<OrderStatus, string> = {
      PENDENTE: 'Pendente',
      CONFIRMADO: 'Confirmado',
      EM_PRODUCAO: 'Em Produção',
      PRONTO: 'Pronto',
      EM_ROTA: 'Em Rota',
      ENTREGUE: 'Entregue',
      CANCELADO: 'Cancelado',
    };
    const map = new Map<string, { key: string; label: string; orders: Order[] }>();
    filteredOrders.forEach(o => {
      let key = '';
      let label = '';
      if (groupBy === 'MODALIDADE') {
        key = o.tipoEntrega;
        label = o.tipoEntrega === 'DELIVERY' ? 'Entrega (Delivery)' : 'Retirada em Loja';
      } else if (groupBy === 'LOJA_ORIGEM') {
        key = o.unidadeOrigemId;
        label = units.find(u => u.id === o.unidadeOrigemId)?.nome || 'Unidade';
      } else if (groupBy === 'DATA_ENTREGA') {
        const dayKey = o.dataHoraEntrega ? toLocalDateTimeInput(o.dataHoraEntrega).slice(0, 10) : '9999-99-99';
        key = dayKey;
        label = dayKey === '9999-99-99' ? 'Sem Data Definida' : dayKey.split('-').reverse().join('/');
      } else if (groupBy === 'STATUS') {
        key = o.status;
        label = statusLabels[o.status] || o.status;
      } else if (groupBy === 'PAGAMENTO') {
        const payStatus = getEffectivePaymentStatus(o);
        key = payStatus;
        label = PAYMENT_STATUS_LABELS[payStatus] || payStatus;
      }
      const cur = map.get(key) || { key, label, orders: [] };
      cur.orders.push(o);
      map.set(key, cur);
    });
    return Array.from(map.values()).sort((a, b) =>
      groupBy === 'DATA_ENTREGA'
        ? a.key.localeCompare(b.key)
        : a.label.localeCompare(b.label, 'pt-BR')
    );
  }, [filteredOrders, groupBy, units]);

  const filteredOrdersTotalValue = useMemo(
    () => filteredOrders.reduce((sum, o) => sum + (Number(o.valorTotal) || 0), 0),
    [filteredOrders]
  );

  useEffect(() => {
    if (addressDebounceRef.current) {
      window.clearTimeout(addressDebounceRef.current);
      addressDebounceRef.current = null;
    }
    if (addressAbortRef.current) {
      addressAbortRef.current.abort();
      addressAbortRef.current = null;
    }

    if (!isModalOpen || editingOrder.tipoEntrega !== 'DELIVERY' || !showAddressSuggestions) {
      setLoadingAddressSuggestions(false);
      return;
    }

    if (suppressAddressSearchRef.current) {
      suppressAddressSearchRef.current = false;
      setLoadingAddressSuggestions(false);
      return;
    }

    const query = (editingOrder.enderecoEntrega || '').trim();
    if (query.length < 3) {
      setAddressSuggestions([]);
      setLoadingAddressSuggestions(false);
      return;
    }

    const controller = new AbortController();
    addressAbortRef.current = controller;
    setLoadingAddressSuggestions(true);

    addressDebounceRef.current = window.setTimeout(async () => {
      try {
        const hits = await searchAddressSuggestions(query, controller.signal);
        if (!controller.signal.aborted) {
          setAddressSuggestions(hits);
          setActiveAddressIdx(-1);
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoadingAddressSuggestions(false);
        }
      }
    }, 300);

    return () => {
      if (addressDebounceRef.current) {
        window.clearTimeout(addressDebounceRef.current);
        addressDebounceRef.current = null;
      }
      controller.abort();
    };
  }, [editingOrder.enderecoEntrega, isModalOpen, editingOrder.tipoEntrega, showAddressSuggestions]);

  const handleSelectAddressSuggestion = async (suggestion: AddressSuggestion) => {
    suppressAddressSearchRef.current = true;
    setShowAddressSuggestions(false);
    setAddressSuggestions([]);
    setActiveAddressIdx(-1);
    setEditingOrder(prev => ({
      ...prev,
      enderecoEntrega: suggestion.formattedAddress
    }));

    const details = await resolveAddressSuggestionDetails(suggestion);
    const resolvedAddr = details.formattedAddress || suggestion.formattedAddress;
    const resolvedCep = details.cep || suggestion.cep;
    if (resolvedAddr !== suggestion.formattedAddress) {
      suppressAddressSearchRef.current = true;
      setEditingOrder(prev => ({
        ...prev,
        enderecoEntrega: resolvedAddr
      }));
    }
    recalculateNearestStoreAndFee(resolvedAddr, resolvedCep);
  };

  const hasActiveFilters =
    statusFilter !== 'SEM_ENTREGUES' ||
    orderDateFilter !== 'TODOS' ||
    deliveryDateFilter !== 'TODOS' ||
    deliveryTypeFilter !== 'TODOS' ||
    unitColumnFilter !== 'TODOS' ||
    paymentStatusFilter !== 'TODOS' ||
    orderNumberFilter.trim() !== '' ||
    searchTerm.trim() !== '';

  const handleResetFilters = () => {
    setStatusFilter('SEM_ENTREGUES');
    setOrderDateFilter('TODOS');
    setOrderDateStart('');
    setOrderDateEnd('');
    setDeliveryDateFilter('TODOS');
    setDeliveryDateStart('');
    setDeliveryDateEnd('');
    setDeliveryTypeFilter('TODOS');
    setUnitColumnFilter('TODOS');
    setPaymentStatusFilter('TODOS');
    setOrderNumberFilter('');
    setSearchTerm('');
  };

  const orderDateLabels: Record<PedidosOrderDateFilter, string> = {
    TODOS: '',
    HOJE: 'Pedido: Hoje',
    ULTIMOS_7_DIAS: 'Pedido: Últimos 7d',
    ULTIMOS_30_DIAS: 'Pedido: Últimos 30d',
    MES_ATUAL: 'Pedido: Mês Atual',
    PERIODO: formatCustomRangeLabel('Pedido', orderDateStart, orderDateEnd),
  };

  const deliveryDateLabels: Record<PedidosDeliveryDateFilter, string> = {
    TODOS: '',
    ATRASADOS: 'Entrega: Atrasados',
    HOJE: 'Entrega: Hoje',
    AMANHA: 'Entrega: Amanhã',
    PROXIMOS_7_DIAS: 'Entrega: Próx. 7d',
    MES_ATUAL: 'Entrega: Mês Atual',
    PERIODO: formatCustomRangeLabel('Entrega', deliveryDateStart, deliveryDateEnd),
  };

  const activeFilterBadgeText = (() => {
    const statusLabels: Record<string, string> = {
      SEM_ENTREGUES: 'Em Aberto',
      TODOS: 'Todos os Status',
      PENDENTE: 'Pendente',
      CONFIRMADO: 'Confirmado',
      EM_PRODUCAO: 'Em Produção',
      PRONTO: 'Pronto',
      EM_ROTA: 'Em Rota',
      ENTREGUE: 'Entregue',
      CANCELADO: 'Cancelado',
    };
    const paymentFilterLabels: Record<PedidosPaymentColumnFilter, string> = {
      TODOS: '',
      PENDENTE: 'Pagto: Pendente',
      SINAL: 'Pagto: Sinal',
      PAGO: 'Pagto: Pago',
      BONIFICADO: 'Pagto: Bonificado',
    };
    const parts = [statusLabels[statusFilter] || statusFilter];
    if (orderDateFilter !== 'TODOS') {
      parts.push(orderDateLabels[orderDateFilter]);
    }
    if (deliveryDateFilter !== 'TODOS') {
      parts.push(deliveryDateLabels[deliveryDateFilter]);
    }
    if (deliveryTypeFilter !== 'TODOS') {
      parts.push(deliveryTypeFilter === 'DELIVERY' ? 'Entrega' : 'Retirada');
    }
    if (unitColumnFilter !== 'TODOS') {
      const unitLabel = units.find(u => u.id === unitColumnFilter)?.nome || 'Unidade';
      parts.push(`Loja: ${unitLabel}`);
    }
    if (paymentStatusFilter !== 'TODOS') {
      parts.push(paymentFilterLabels[paymentStatusFilter]);
    }
    if (orderNumberFilter.trim()) {
      parts.push(`Nº: "${orderNumberFilter.trim()}"`);
    }
    if (searchTerm.trim()) {
      parts.push(`Busca: "${searchTerm.trim()}"`);
    }
    return `${filteredOrders.length} pedidos • ${parts.join(' • ')}`;
  })();

  const statusFilterOptions = [
    { value: 'SEM_ENTREGUES', label: 'Em Aberto' },
    { value: 'TODOS', label: 'Todos os Status' },
    { value: 'PENDENTE', label: 'Pendente' },
    { value: 'CONFIRMADO', label: 'Confirmado' },
    { value: 'EM_PRODUCAO', label: 'Em Produção' },
    { value: 'PRONTO', label: 'Pronto' },
    { value: 'EM_ROTA', label: 'Em Rota' },
    { value: 'ENTREGUE', label: 'Entregue' },
    { value: 'CANCELADO', label: 'Cancelado' },
  ];

  const orderDateFilterOptions = [
    { value: 'TODOS', label: 'Pedido: Todo o Período' },
    { value: 'HOJE', label: 'Pedido: Hoje' },
    { value: 'ULTIMOS_7_DIAS', label: 'Pedido: Últimos 7d' },
    { value: 'ULTIMOS_30_DIAS', label: 'Pedido: Últimos 30d' },
    { value: 'MES_ATUAL', label: 'Pedido: Mês Atual' },
    { value: 'PERIODO', label: 'Pedido: Período (De–Até)' },
  ];

  const deliveryDateFilterOptions = [
    { value: 'TODOS', label: 'Entrega: Todo o Período' },
    { value: 'ATRASADOS', label: 'Entrega: Atrasados' },
    { value: 'HOJE', label: 'Entrega: Hoje' },
    { value: 'AMANHA', label: 'Entrega: Amanhã' },
    { value: 'PROXIMOS_7_DIAS', label: 'Entrega: Próx. 7 dias' },
    { value: 'MES_ATUAL', label: 'Entrega: Mês Atual' },
    { value: 'PERIODO', label: 'Entrega: Período (De–Até)' },
  ];

  const groupOptions = [
    { value: 'LOJA_ORIGEM', label: 'Loja Origem' },
    { value: 'MODALIDADE', label: 'Entrega / Retirada' },
    { value: 'DATA_ENTREGA', label: 'Data de Entrega' },
    { value: 'STATUS', label: 'Status do Pedido' },
    { value: 'PAGAMENTO', label: 'Status Pagamento' },
    { value: 'NENHUM', label: 'Sem Agrupamento' },
  ];

  const customDateRangeControls = (
    <>
      {orderDateFilter === 'PERIODO' && (
        <div
          className={`flex flex-col sm:flex-row sm:items-center gap-1.5 w-full sm:w-auto max-w-full min-w-0 px-2 py-1.5 sm:py-0 sm:h-9 rounded-lg border ${
            isOrderDateRangeInvalid
              ? 'border-rose-300 bg-rose-50/70'
              : 'border-blue-300 bg-blue-50/70'
          }`}
        >
          <div className="flex items-center justify-between gap-1.5 shrink-0">
            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-800 whitespace-nowrap">
              <Calendar className="w-3.5 h-3.5 text-blue-600 shrink-0" />
              <span>Pedido:</span>
            </span>
            <button
              type="button"
              onClick={() => {
                setOrderDateFilter('TODOS');
                setOrderDateStart('');
                setOrderDateEnd('');
              }}
              title="Limpar período do pedido"
              aria-label="Limpar período do pedido"
              className="sm:hidden p-0.5 text-slate-500 hover:text-rose-600 rounded cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-2 sm:flex sm:items-center gap-1.5 w-full sm:w-auto min-w-0">
            <label className="flex items-center gap-1 min-w-0">
              <span className="text-[10px] font-semibold text-slate-600 shrink-0">De</span>
              <input
                type="date"
                value={orderDateStart}
                max={orderDateEnd || undefined}
                onChange={(e) => setOrderDateStart(e.target.value)}
                aria-label="Data inicial do pedido"
                className="w-full sm:w-[126px] min-w-0 max-w-full h-7 px-1.5 rounded border border-blue-200 bg-white text-[11px] font-mono font-semibold text-slate-800 focus:outline-none focus:border-blue-500"
              />
            </label>
            <label className="flex items-center gap-1 min-w-0">
              <span className="text-[10px] font-semibold text-slate-600 shrink-0">Até</span>
              <input
                type="date"
                value={orderDateEnd}
                min={orderDateStart || undefined}
                onChange={(e) => setOrderDateEnd(e.target.value)}
                aria-label="Data final do pedido"
                className="w-full sm:w-[126px] min-w-0 max-w-full h-7 px-1.5 rounded border border-blue-200 bg-white text-[11px] font-mono font-semibold text-slate-800 focus:outline-none focus:border-blue-500"
              />
            </label>
          </div>
          {isOrderDateRangeInvalid && (
            <span className="text-[10px] font-bold text-rose-600 whitespace-nowrap">
              Início &gt; Fim
            </span>
          )}
          <button
            type="button"
            onClick={() => {
              setOrderDateFilter('TODOS');
              setOrderDateStart('');
              setOrderDateEnd('');
            }}
            title="Limpar período do pedido"
            aria-label="Limpar período do pedido"
            className="hidden sm:inline-flex p-0.5 text-slate-500 hover:text-rose-600 rounded shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
      {deliveryDateFilter === 'PERIODO' && (
        <div
          className={`flex flex-col sm:flex-row sm:items-center gap-1.5 w-full sm:w-auto max-w-full min-w-0 px-2 py-1.5 sm:py-0 sm:h-9 rounded-lg border ${
            isDeliveryDateRangeInvalid
              ? 'border-rose-300 bg-rose-50/70'
              : 'border-emerald-300 bg-emerald-50/70'
          }`}
        >
          <div className="flex items-center justify-between gap-1.5 shrink-0">
            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-800 whitespace-nowrap">
              <Calendar className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>Entrega:</span>
            </span>
            <button
              type="button"
              onClick={() => {
                setDeliveryDateFilter('TODOS');
                setDeliveryDateStart('');
                setDeliveryDateEnd('');
              }}
              title="Limpar período de entrega"
              aria-label="Limpar período de entrega"
              className="sm:hidden p-0.5 text-slate-500 hover:text-rose-600 rounded cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-2 sm:flex sm:items-center gap-1.5 w-full sm:w-auto min-w-0">
            <label className="flex items-center gap-1 min-w-0">
              <span className="text-[10px] font-semibold text-slate-600 shrink-0">De</span>
              <input
                type="date"
                value={deliveryDateStart}
                max={deliveryDateEnd || undefined}
                onChange={(e) => setDeliveryDateStart(e.target.value)}
                aria-label="Data inicial da entrega"
                className="w-full sm:w-[126px] min-w-0 max-w-full h-7 px-1.5 rounded border border-emerald-200 bg-white text-[11px] font-mono font-semibold text-slate-800 focus:outline-none focus:border-emerald-500"
              />
            </label>
            <label className="flex items-center gap-1 min-w-0">
              <span className="text-[10px] font-semibold text-slate-600 shrink-0">Até</span>
              <input
                type="date"
                value={deliveryDateEnd}
                min={deliveryDateStart || undefined}
                onChange={(e) => setDeliveryDateEnd(e.target.value)}
                aria-label="Data final da entrega"
                className="w-full sm:w-[126px] min-w-0 max-w-full h-7 px-1.5 rounded border border-emerald-200 bg-white text-[11px] font-mono font-semibold text-slate-800 focus:outline-none focus:border-emerald-500"
              />
            </label>
          </div>
          {isDeliveryDateRangeInvalid && (
            <span className="text-[10px] font-bold text-rose-600 whitespace-nowrap">
              Início &gt; Fim
            </span>
          )}
          <button
            type="button"
            onClick={() => {
              setDeliveryDateFilter('TODOS');
              setDeliveryDateStart('');
              setDeliveryDateEnd('');
            }}
            title="Limpar período de entrega"
            aria-label="Limpar período de entrega"
            className="hidden sm:inline-flex p-0.5 text-slate-500 hover:text-rose-600 rounded shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </>
  );

  const { ref: topToolbarRef, isCompact: isTopToolbarCompact } =
    useCompactToolbar<HTMLDivElement>({
      deps: [activeFilterBadgeText, viewMode],
    });

  return (
    <div className="flex-1 min-w-0 flex flex-col h-full bg-[#f8f9ff] overflow-hidden">
      {/* Top Action Bar */}
      <div
        ref={topToolbarRef}
        data-toolbar-compact={isTopToolbarCompact ? 'true' : 'false'}
        className="flex flex-col md:flex-row md:items-center justify-between md:bg-white md:border-b md:border-[#e2e8f0] md:px-6 md:py-4 md:gap-4 print:hidden"
      >
        <div className="bg-white border-b border-[#e2e8f0] px-3 py-2.5 md:p-0 md:bg-transparent md:border-b-0 min-w-0">
          <h1 className="text-xl font-bold text-[#0f172a] font-sans flex flex-wrap items-center gap-2 min-w-0">
            <span>Pedidos</span>
            <span
              className="text-xs font-mono font-semibold px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-800 max-w-full truncate"
              title={activeFilterBadgeText}
            >
              {activeFilterBadgeText}
            </span>
          </h1>
        </div>

        {/* Buttons */}
        <div data-toolbar-group className="bg-white border-b border-[#e2e8f0] px-3 py-2 md:p-0 md:bg-transparent md:border-b-0 flex flex-wrap items-center gap-2">
          <div className="inline-flex h-8 items-center rounded-lg border border-slate-300 bg-white p-0.5 shadow-2xs shrink-0" role="group" aria-label="Modo de visualização">
            <button
              type="button"
              onClick={() => setViewMode('CARDS')}
              title="Cards"
              aria-label="Cards"
              className={`h-full flex items-center justify-center px-2 rounded-md text-xs font-semibold transition-colors ${
                viewMode === 'CARDS' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('TABLE')}
              title="Tabela"
              aria-label="Tabela"
              className={`h-full flex items-center justify-center px-2 rounded-md text-xs font-semibold transition-colors ${
                viewMode === 'TABLE' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <TableIcon className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setIsExportReportModalOpen(true)}
            title="Exportar Relatório de Pedidos (PDF / XLSX)"
            aria-label="Exportar Relatório de Pedidos (PDF / XLSX)"
            className="flex items-center justify-center h-8 w-8 p-0 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors shadow-xs cursor-pointer"
          >
            <Download className="w-4 h-4 text-slate-500" />
          </button>

          <button
            onClick={() => setIsWhatsAppModalOpen(true)}
            title="Importar"
            aria-label="Importar"
            className="toolbar-btn flex items-center justify-center gap-1.5 h-8 w-8 md:w-auto px-0 md:px-3 text-xs font-bold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 rounded-lg transition-all shadow-xs active:scale-95 shrink-0"
          >
            <svg
              viewBox="0 0 24 24"
              fill="currentColor"
              fillRule="evenodd"
              aria-hidden="true"
              className="w-4 h-4 text-emerald-600 shrink-0"
            >
              <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91C21.95 6.45 17.5 2 12.04 2zm5.79 14.12c-.24.68-1.38 1.3-1.91 1.38-.5.07-1.13.1-1.82-.12-.42-.13-.96-.31-1.65-.61-2.9-1.25-4.79-4.18-4.94-4.38-.14-.2-1.18-1.57-1.18-3s.75-2.12 1.01-2.41c.27-.29.58-.36.77-.36.2 0 .39 0 .56.01.18.01.42-.07.66.5.24.59.82 2.01.89 2.15.07.15.12.32.02.52-.1.2-.15.32-.29.49-.15.17-.3.38-.44.51-.14.14-.3.3-.13.59.17.29.76 1.26 1.64 2.04 1.13 1 2.08 1.31 2.38 1.46.29.15.46.12.63-.07.17-.2.73-.85.92-1.14.2-.29.39-.24.66-.14.27.1 1.71.81 2 .95.29.15.49.22.56.34.08.13.08.73-.16 1.41z" />
            </svg>
            <span className="hidden md:inline toolbar-btn-label">Importar</span>
          </button>

          <button
            onClick={() => {
              routeCalcRequestIdRef.current += 1;
              resetRetroactiveOptions();
              setImportBanner(null);
              setRouteCalcBadge(null);
              setAddressSuggestions([]);
              setShowAddressSuggestions(false);
              setLoadingAddressSuggestions(false);
              updateDiscountConfig('R$', 0);
              setSelectedProdToAdd(products.find(p => p.ativo)?.id || '');
              setSelectedQtyToAdd(1);
              const nowLocal = getCurrentLocalDateTime();
              setEditingOrder({
                numeroPedido: `#PED-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`,
                status: 'CONFIRMADO',
                dataPedido: new Date().toISOString(),
                dataHoraEntrega: nowLocal,
                dataHoraEntregaFim: addHoursToDateTime(nowLocal, 1),
                turnoEntrega: inferDeliveryShiftFromDateTime(nowLocal),
                tipoEntrega: 'DELIVERY',
                unidadeOrigemId: activeUnitId !== 'all' ? activeUnitId : units[0]?.id || 'u-central',
                clienteNome: '',
                clienteTelefone: '',
                clienteEndereco: '',
                enderecoEntrega: '',
                taxaEntrega: getWhatsAppAutomationSettings().defaultDeliveryFee ?? 18.00,
                desconto: 0.00,
                formaPagamento: 'pix',
                statusPagamento: 'PENDENTE',
                trocoPara: undefined,
                instrucoesPagamento: '',
                observacoes: '',
                itens: []
              });
              setIsModalOpen(true);
            }}
            title="Novo Pedido"
            aria-label="Novo Pedido"
            className="toolbar-btn flex items-center justify-center gap-1.5 h-8 w-8 md:w-auto px-0 md:px-3.5 text-xs font-bold text-white bg-brand-600 hover:bg-brand-700 rounded-lg transition-all shadow-sm active:scale-95 shrink-0"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span className="hidden md:inline toolbar-btn-label">Pedido</span>
          </button>

          <button
            onClick={() => window.print()}
            title="Imprimir"
            aria-label="Imprimir"
            className="flex items-center justify-center h-8 w-8 p-0 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors shadow-xs"
          >
            <Printer className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="shrink-0 min-w-0 flex flex-col md:flex-row md:flex-wrap md:items-center justify-between md:bg-white/70 md:border-b md:border-[#e2e8f0] md:px-4 lg:px-5 md:py-2 md:gap-2 print:hidden">
        {viewMode === 'CARDS' ? (
          <div className="bg-white/70 border-b border-[#e2e8f0] px-3 py-2 md:p-0 md:bg-transparent md:border-b-0 flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 w-full md:w-auto md:max-w-full min-w-0 overflow-hidden">
            {/* Hybrid Status Filter & Sort (Cards / Mobile) */}
            <HybridFilterSort
              dateLabel="Data do Pedido:"
              dateValue={orderDateFilter}
              onDateChange={(v) => setOrderDateFilter(v as PedidosOrderDateFilter)}
              dateActive={orderDateFilter !== 'TODOS'}
              dateOptions={orderDateFilterOptions}
              secondDateLabel="Data da Entrega:"
              secondDateValue={deliveryDateFilter}
              onSecondDateChange={(v) => setDeliveryDateFilter(v as PedidosDeliveryDateFilter)}
              secondDateActive={deliveryDateFilter !== 'TODOS'}
              secondDateOptions={deliveryDateFilterOptions}
              filterLabel="Status:"
              filterValue={statusFilter}
              onFilterChange={setStatusFilter}
              filterActive={statusFilter !== 'SEM_ENTREGUES'}
              filterOptions={statusFilterOptions}
              sortValue={sortBy}
              onSortChange={(v) => setSortBy(v as PedidosSortBy)}
              sortOptions={[
                { value: 'ENTREGA_ASC', label: 'Data/Turno Entrega ↑' },
                { value: 'ENTREGA_DESC', label: 'Data/Turno Entrega ↓' },
                { value: 'URGENCIA', label: 'Urgência / Atraso' },
                { value: 'DATA_PEDIDO_DESC', label: 'Data do Pedido ↓' },
                { value: 'DATA_PEDIDO_ASC', label: 'Data do Pedido ↑' },
                { value: 'VALOR_DESC', label: 'Maior Valor' },
                { value: 'VALOR_ASC', label: 'Menor Valor' },
                { value: 'CLIENTE_ASC', label: 'Cliente (A-Z)' },
                { value: 'CLIENTE_DESC', label: 'Cliente (Z-A)' },
              ]}
              groupValue={groupBy}
              onGroupChange={(v) => setGroupBy(v as 'NENHUM' | 'MODALIDADE' | 'LOJA_ORIGEM' | 'DATA_ENTREGA' | 'STATUS' | 'PAGAMENTO')}
              groupOptions={groupOptions}
              hasActiveFilters={hasActiveFilters}
              onResetFilters={handleResetFilters}
            />
            {customDateRangeControls}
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
                onChange={(e) => setGroupBy(e.target.value as 'NENHUM' | 'MODALIDADE' | 'LOJA_ORIGEM' | 'DATA_ENTREGA' | 'STATUS' | 'PAGAMENTO')}
                aria-label="Agrupar por"
                className="appearance-none bg-transparent py-1 pr-4 -mr-4 text-xs leading-normal font-bold text-slate-800 focus:outline-none cursor-pointer"
              >
                {groupOptions.map(opt => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
            </div>

            {hideStatus && (
              <div
                className="relative flex items-center gap-1.5 h-9 bg-slate-50 border border-slate-200 rounded-lg pl-2.5 pr-7 shadow-2xs shrink-0"
                title="Filtrar Status"
              >
                <Filter className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  aria-label="Filtrar Status"
                  className="appearance-none bg-transparent py-1 pr-4 -mr-4 text-xs leading-normal font-bold text-slate-800 focus:outline-none cursor-pointer"
                >
                  {statusFilterOptions.map(opt => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
              </div>
            )}

            {customDateRangeControls}

            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                title="Limpar todos os filtros"
                className="inline-flex items-center gap-1 h-9 px-2.5 rounded-lg border border-rose-200 bg-rose-50/70 hover:bg-rose-100 text-rose-700 text-xs font-semibold transition-colors cursor-pointer shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Limpar filtros</span>
              </button>
            )}

            <span className="hidden lg:inline text-[11px] text-slate-500">
              Use os cabeçalhos das colunas para filtrar e classificar
            </span>
          </div>
        )}

        {/* Search */}
        <div className="bg-white/70 border-b border-[#e2e8f0] px-3 py-2 md:p-0 md:bg-transparent md:border-b-0 w-full md:flex-1 md:min-w-[140px] md:max-w-xs">
          <SearchInput
            value={searchTerm}
            onChange={setSearchTerm}
            placeholder="Buscar por Nº, cliente ou WhatsApp..."
          />
        </div>
      </div>

      {/* Orders Table / Cards */}
      <div
        className={
          viewMode === 'TABLE'
            ? 'flex-1 min-h-0 min-w-0 flex flex-col p-2.5 sm:p-3 overflow-hidden'
            : 'flex-1 min-h-0 min-w-0 overflow-y-auto overflow-x-hidden p-2.5 sm:p-3'
        }
      >
        <div
          id="print-report-area"
          className={
            viewMode === 'TABLE'
              ? 'bg-white border border-[#e2e8f0] rounded-xl shadow-xs overflow-auto max-w-full max-h-full min-h-0 print:overflow-visible print:max-h-none'
              : 'hidden print:block bg-white'
          }
        >
          <PrintReportHeader
            title="Pedidos"
            badge="Pedidos"
            subtitle={[
              groupBy === 'MODALIDADE'
                ? `Agrupado por Entrega / Retirada • ${filteredOrders.length} pedido(s)`
                : groupBy === 'LOJA_ORIGEM'
                ? `Agrupado por Loja Origem • ${filteredOrders.length} pedido(s)`
                : groupBy === 'DATA_ENTREGA'
                ? `Agrupado por Data de Entrega • ${filteredOrders.length} pedido(s)`
                : groupBy === 'STATUS'
                ? `Agrupado por Status • ${filteredOrders.length} pedido(s)`
                : groupBy === 'PAGAMENTO'
                ? `Agrupado por Status de Pagamento • ${filteredOrders.length} pedido(s)`
                : `${filteredOrders.length} pedido(s)`,
              orderDateFilter !== 'TODOS' ? orderDateLabels[orderDateFilter] : '',
              deliveryDateFilter !== 'TODOS' ? deliveryDateLabels[deliveryDateFilter] : '',
              orderNumberFilter.trim() ? `Nº: "${orderNumberFilter.trim()}"` : '',
            ]
              .filter(Boolean)
              .join(' • ')}
          />
          <table className="w-full text-left text-xs border-collapse">
            <thead className="sticky top-0 z-10 bg-[#f8f9ff] border-b border-[#e2e8f0] text-[10px] font-mono font-semibold uppercase text-slate-500 tracking-tight">
              <tr>
                <th className="py-2 px-1.5">
                  <ColumnFilterSortHeader
                    label="Pedido / Data / Origem"
                    allowWrap
                    sortValue={sortBy}
                    onSortChange={(v) => setSortBy(v as PedidosSortBy)}
                    sortOptions={[
                      { value: 'DATA_PEDIDO_DESC', label: 'Data do Pedido ↓', direction: 'desc' },
                      { value: 'DATA_PEDIDO_ASC', label: 'Data do Pedido ↑', direction: 'asc' },
                      { value: 'LOJA_ASC', label: 'Origem (A-Z)', direction: 'asc' },
                      { value: 'LOJA_DESC', label: 'Origem (Z-A)', direction: 'desc' },
                    ]}
                    filterTitle="Data do Pedido"
                    filterValue={orderDateFilter}
                    onFilterChange={(v) => setOrderDateFilter(v as PedidosOrderDateFilter)}
                    filterOptions={orderDateFilterOptions}
                    secondFilterTitle="Unidade de Origem"
                    secondFilterValue={unitColumnFilter}
                    onSecondFilterChange={setUnitColumnFilter}
                    secondFilterOptions={[
                      { value: 'TODOS', label: 'Todas as Unidades' },
                      ...units.map(u => ({ value: u.id, label: u.nome })),
                    ]}
                    searchValue={orderNumberFilter}
                    onSearchChange={setOrderNumberFilter}
                    searchPlaceholder="Filtrar nº do pedido..."
                  />
                </th>
                <th className="py-2 px-1.5">
                  <ColumnFilterSortHeader
                    label="Data Combinada"
                    sortValue={sortBy}
                    onSortChange={(v) => setSortBy(v as PedidosSortBy)}
                    sortOptions={[
                      { value: 'ENTREGA_ASC', label: 'Data/Turno Entrega ↑', direction: 'asc' },
                      { value: 'ENTREGA_DESC', label: 'Data/Turno Entrega ↓', direction: 'desc' },
                      { value: 'URGENCIA', label: 'Urgência / Atraso', direction: 'custom' },
                    ]}
                    filterTitle="Data da Entrega"
                    filterValue={deliveryDateFilter}
                    onFilterChange={(v) => setDeliveryDateFilter(v as PedidosDeliveryDateFilter)}
                    filterOptions={deliveryDateFilterOptions}
                  />
                </th>
                <th className="py-2 px-1.5">
                  <ColumnFilterSortHeader
                    label="Cliente & WhatsApp"
                    sortValue={sortBy}
                    onSortChange={(v) => setSortBy(v as PedidosSortBy)}
                    sortOptions={[
                      { value: 'CLIENTE_ASC', label: 'Cliente (A-Z)', direction: 'asc' },
                      { value: 'CLIENTE_DESC', label: 'Cliente (Z-A)', direction: 'desc' },
                    ]}
                    searchValue={searchTerm}
                    searchPlaceholder="Nome, telefone ou nº..."
                    onSearchChange={setSearchTerm}
                  />
                </th>
                <th className="py-2 px-1.5">
                  <ColumnFilterSortHeader
                    label={hideModalidade ? 'Destino' : 'Modalidade / Destino'}
                    allowWrap
                    sortValue={sortBy}
                    onSortChange={(v) => setSortBy(v as PedidosSortBy)}
                    sortOptions={[
                      { value: 'MODALIDADE_ASC', label: 'Entrega primeiro', direction: 'asc' },
                      { value: 'MODALIDADE_DESC', label: 'Retirada primeiro', direction: 'desc' },
                    ]}
                    filterTitle="Modalidade"
                    filterValue={deliveryTypeFilter}
                    onFilterChange={(v) => setDeliveryTypeFilter(v as 'TODOS' | 'DELIVERY' | 'RETIRADA')}
                    filterOptions={[
                      { value: 'TODOS', label: 'Todas' },
                      { value: 'DELIVERY', label: 'Entrega (Delivery)' },
                      { value: 'RETIRADA', label: 'Retirada em Loja' },
                    ]}
                  />
                </th>
                {!hidePagamento && (
                  <th className="py-2 px-1.5">
                    <ColumnFilterSortHeader
                      label="Pagamento"
                      sortValue={sortBy}
                      onSortChange={(v) => setSortBy(v as PedidosSortBy)}
                      sortOptions={[
                        { value: 'PAGAMENTO_ASC', label: 'Pagamento (A-Z)', direction: 'asc' },
                        { value: 'PAGAMENTO_DESC', label: 'Pagamento (Z-A)', direction: 'desc' },
                      ]}
                      filterTitle="Status Pagamento"
                      filterValue={paymentStatusFilter}
                      onFilterChange={(v) => setPaymentStatusFilter(v as PedidosPaymentColumnFilter)}
                      filterOptions={[
                        { value: 'TODOS', label: 'Todos' },
                        { value: 'PENDENTE', label: 'Pendente' },
                        { value: 'SINAL', label: 'Sinal' },
                        { value: 'PAGO', label: 'Pago' },
                        { value: 'BONIFICADO', label: 'Bonificado' },
                      ]}
                    />
                  </th>
                )}
                <th className="py-2 px-1.5 text-right">
                  <ColumnFilterSortHeader
                    label="Total (R$)"
                    align="right"
                    sortValue={sortBy}
                    onSortChange={(v) => setSortBy(v as PedidosSortBy)}
                    sortOptions={[
                      { value: 'VALOR_DESC', label: 'Maior Valor ↓', direction: 'desc' },
                      { value: 'VALOR_ASC', label: 'Menor Valor ↑', direction: 'asc' },
                    ]}
                  />
                </th>
                {!hideStatus && (
                  <th className="py-2 px-1.5 text-center">
                    <ColumnFilterSortHeader
                      label="Status"
                      align="center"
                      sortValue={sortBy}
                      onSortChange={(v) => setSortBy(v as PedidosSortBy)}
                      sortOptions={[
                        { value: 'STATUS_ASC', label: 'Fluxo (Pendente → Cancelado)', direction: 'asc' },
                        { value: 'STATUS_DESC', label: 'Fluxo Inverso', direction: 'desc' },
                      ]}
                      filterTitle="Status"
                      filterValue={statusFilter}
                      filterDefaultValue="SEM_ENTREGUES"
                      onFilterChange={setStatusFilter}
                      filterOptions={statusFilterOptions}
                    />
                  </th>
                )}
                <th className="py-2 px-1.5 text-center print:hidden">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#e2e8f0]">
              {filteredOrders.length === 0 ? (
                <tr>
                  <td colSpan={visibleColumnCount} className="py-12 text-center text-slate-400 text-xs">
                    Nenhum pedido encontrado com os filtros atuais.
                  </td>
                </tr>
              ) : (
                groupedOrders.map(group => {
                    const expanded = isGroupExpanded(group.key, groupBy !== 'NENHUM');
                    return (
                    <React.Fragment key={group.key}>
                      {groupBy !== 'NENHUM' && (
                        <tr
                          onClick={() => toggleGroup(group.key)}
                          className="bg-emerald-50 hover:bg-emerald-100/80 border-y border-emerald-200 cursor-pointer transition-colors"
                        >
                          <td colSpan={visibleColumnCount} className="py-2 px-3 font-bold text-slate-800 text-xs">
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1.5">
                                {expanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                                <span>{group.label}</span>
                              </span>
                              <span className="font-mono text-[11px] text-slate-600 whitespace-nowrap">
                                {group.orders.length} pedido(s) • Total: R$ {formatCurrencyBR(group.orders.reduce((s, o) => s + o.valorTotal, 0))}
                              </span>
                            </div>
                          </td>
                        </tr>
                      )}
                      {expanded && group.orders.map(order => {
                  const originUnit = units.find(u => u.id === order.unidadeOrigemId);
                  const originUnitName = originUnit?.nome || '—';
                  const originUnitBadgeClass = getUnitColorScheme(
                    order.unidadeOrigemId,
                    units,
                    originUnitName
                  ).badge;
                  const deliveryUnitId = resolveOrderBillingUnitId(order);
                  const deliveryUnit = units.find(u => u.id === deliveryUnitId);
                  const deliveryUnitName = deliveryUnit?.nome || originUnitName;
                  const deliveryUnitBadgeClass = getUnitColorScheme(
                    deliveryUnitId,
                    units,
                    deliveryUnitName
                  ).badge;

                  const isRep = isReplenishmentOrder(order);
                  const isSelected = isModalOpen && editingOrder.id === order.id;
                  const isOrderExpanded = expandedOrderIds.has(order.id);
                  const urgency = getOrderUrgencyState(order);
                  const isOverdue = urgency === 'OVERDUE';
                  const isDueToday = urgency === 'TODAY';
                  const rowAccentBorderClass = isOverdue
                    ? 'border-l-4 border-l-red-500'
                    : isDueToday
                    ? 'border-l-4 border-l-blue-400'
                    : isSelected
                    ? isRep
                      ? 'border-l-4 border-l-sky-500'
                      : 'border-l-4 border-l-brand-600'
                    : isRep
                    ? 'border-l-4 border-l-sky-500'
                    : '';
                  return (
                    <React.Fragment key={order.id}>
                    <tr
                      onClick={() => {
                        onSelectOrder(order);
                        handleOpenEditOrder(order);
                      }}
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? `ring-1 ring-inset ring-brand-400 ${
                              isOverdue
                                ? 'bg-red-100/90 border-l-4 border-l-red-500'
                                : isDueToday
                                ? 'bg-blue-100/90 border-l-4 border-l-blue-500'
                                : isRep
                                ? 'bg-brand-50/70 border-l-4 border-l-sky-500'
                                : 'bg-brand-50/70 border-l-4 border-l-brand-600'
                            }`
                          : isOverdue
                          ? 'bg-red-100/80 hover:bg-red-100 border-l-4 border-l-red-500'
                          : isDueToday
                          ? 'bg-blue-100/75 hover:bg-blue-100 border-l-4 border-l-blue-400'
                          : isRep
                          ? 'bg-sky-50/90 hover:bg-sky-100/80 border-l-4 border-l-sky-500'
                          : 'hover:bg-slate-50/80'
                      }`}
                    >
                      <td className="py-2 px-1.5 font-mono text-[11px] font-bold text-slate-900 whitespace-nowrap">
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
                            onClick={(e) => {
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
                          <div>
                            <div>{order.numeroPedido}</div>
                            {order.dataPedido && (
                              <div className="text-[10px] font-mono font-normal text-slate-500">
                                {formatDateKeyBR(toLocalDateTimeInput(order.dataPedido).slice(0, 10))}
                              </div>
                            )}
                            <div className="mt-1">
                              <span
                                title={`Unidade de Origem: ${originUnitName}`}
                                className={`inline-block max-w-[130px] truncate px-2 py-0.5 rounded-full text-[10px] font-sans font-semibold border ${originUnitBadgeClass}`}
                              >
                                {originUnitName}
                              </span>
                            </div>
                            {isRep && (
                              <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-sky-600 text-white text-[9px] font-sans font-bold uppercase tracking-wider">
                                Reposição
                              </span>
                            )}
                            {order.campanhaCodigo && (
                              <span
                                title={`Pedido originado de campanha CRM (${order.campanhaCodigo})`}
                                className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-purple-50 text-purple-700 border border-purple-200 text-[9px] font-mono font-bold"
                              >
                                {order.campanhaCodigo}
                              </span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-2 px-1.5 font-mono text-[11px] text-slate-700 whitespace-nowrap">
                        {isOverdue ? (
                          <div
                            className="inline-flex items-center gap-1.5 text-red-800 font-semibold"
                            title="Pedido atrasado"
                          >
                            <AlarmClock
                              className="w-3.5 h-3.5 text-red-600 animate-slow-blink shrink-0"
                              aria-label="Pedido atrasado"
                            />
                            <span>
                              {formatDeliveryTimeRange(order.dataHoraEntrega, order.dataHoraEntregaFim, {
                                tipoEntrega: order.tipoEntrega,
                                turnoEntrega: order.tipoEntrega === 'DELIVERY' ? order.turnoEntrega : undefined
                              })}
                            </span>
                          </div>
                        ) : (
                          <div className={isDueToday ? 'text-blue-900 font-semibold' : ''}>
                            {formatDeliveryTimeRange(order.dataHoraEntrega, order.dataHoraEntregaFim, {
                              tipoEntrega: order.tipoEntrega,
                              turnoEntrega: order.tipoEntrega === 'DELIVERY' ? order.turnoEntrega : undefined
                            })}
                          </div>
                        )}
                        {order.detalheEntrega && (
                          <div
                            className="text-[10px] font-sans font-medium text-blue-600 mt-0.5 max-w-[140px] truncate"
                            title={order.detalheEntrega}
                          >
                            {order.detalheEntrega}
                          </div>
                        )}
                      </td>
                      <td className="py-2 px-1.5 max-w-[140px]">
                        <div className="font-semibold text-slate-900 text-xs max-w-[135px] truncate" title={order.clienteNome}>{order.clienteNome}</div>
                        <div className="text-[10px] font-mono text-emerald-700 flex items-center gap-1 mt-0.5 whitespace-nowrap">
                          {normalizePhoneForWhatsApp(order.clienteTelefone) ? (
                            <a
                              href={buildWhatsAppUrl(order.clienteTelefone)}
                              onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                openWhatsAppUrl(order.clienteTelefone);
                              }}
                              title="Abrir conversa no WhatsApp"
                              className="inline-flex items-center gap-1 text-emerald-700 hover:text-emerald-800 hover:underline"
                            >
                              <Phone className="w-3 h-3 shrink-0" />
                              <span>{order.clienteTelefone}</span>
                            </a>
                          ) : (
                            <>
                              <Phone className="w-3 h-3 shrink-0" />
                              <span>{order.clienteTelefone}</span>
                            </>
                          )}
                        </div>
                      </td>
                      <td className="py-2 px-1.5 whitespace-nowrap">
                        <div className="flex flex-col items-start gap-1">
                          {!hideModalidade && (
                            <span
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-semibold border ${
                                order.tipoEntrega === 'DELIVERY'
                                  ? 'bg-blue-50 text-blue-700 border-blue-200'
                                  : 'bg-amber-50 text-amber-700 border-amber-200'
                              }`}
                            >
                              {order.tipoEntrega === 'DELIVERY' ? (
                                <Truck className="w-3 h-3" />
                              ) : (
                                <Store className="w-3 h-3" />
                              )}
                              {order.tipoEntrega === 'DELIVERY' ? 'Entrega' : 'Retirada'}
                            </span>
                          )}
                          <span
                            title={`Unidade de Entrega (${
                              order.tipoEntrega === 'RETIRADA' ? 'Retirada' : 'Entrega'
                            }): ${deliveryUnitName}`}
                            className={`inline-flex items-center gap-1 max-w-[135px] px-2 py-0.5 rounded-full text-[10px] font-semibold border ${deliveryUnitBadgeClass}`}
                          >
                            {order.tipoEntrega === 'RETIRADA' ? (
                              <Store className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                            ) : (
                              <Truck className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                            )}
                            <span className="truncate">{deliveryUnitName}</span>
                          </span>
                        </div>
                      </td>
                      {!hidePagamento && (
                      <td className="py-2 px-1.5 whitespace-nowrap">
                        {isRep ? (
                          <span className="text-[11px] font-semibold text-sky-700">—</span>
                        ) : order.bonificado && order.valorTotal <= 0.009 ? (
                          <div className="flex flex-col items-start gap-0.5">
                            <span
                              title={getBonificadoMotivoLabel(order.bonificadoMotivo)}
                              className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-purple-100 text-purple-800 border border-purple-300"
                            >
                              <Gift className="w-2.5 h-2.5" />
                              Bonificado
                            </span>
                            {order.bonificadoMotivo && (
                              <span className="text-[10px] text-purple-700 truncate max-w-[130px]" title={getBonificadoMotivoLabel(order.bonificadoMotivo)}>
                                {getBonificadoMotivoLabel(order.bonificadoMotivo)}
                              </span>
                            )}
                          </div>
                        ) : (() => {
                          const payStatus = getEffectivePaymentStatus(order);
                          const remaining = getOrderRemainingAmount(order);
                          return (
                            <div className="flex flex-col items-start gap-0.5">
                              {order.bonificado && (
                                <span
                                  title={getBonificadoMotivoLabel(order.bonificadoMotivo)}
                                  className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-purple-100 text-purple-800 border border-purple-300"
                                >
                                  <Gift className="w-2.5 h-2.5" />
                                  Bonificado (Frete)
                                </span>
                              )}
                              <span className="font-mono uppercase font-semibold text-[10px] px-1.5 py-0.5 bg-slate-100 rounded text-slate-800 border border-slate-200">
                                {order.formaPagamento}
                              </span>
                              <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full border ${PAYMENT_STATUS_BADGE_CLASSES[payStatus]}`}>
                                {payStatus === 'SINAL'
                                  ? `Sinal • Cobrar R$ ${formatCurrencyBR(remaining)}`
                                  : PAYMENT_STATUS_LABELS[payStatus]}
                              </span>
                            </div>
                          );
                        })()}
                      </td>
                      )}
                      <td className="py-2 px-1.5 font-mono text-[11px] font-bold text-right text-slate-900 whitespace-nowrap">
                        <div>R$ {formatCurrencyBR(order.valorTotal)}</div>
                        {order.bonificado && (
                          <div className="text-[10px] font-normal text-purple-700">
                            Comercial: R$ {formatCurrencyBR(getOrderBonifiedCommercialValue(order))}
                          </div>
                        )}
                      </td>
                      {!hideStatus && (
                      <td className="py-2 px-1.5 text-center whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        {renderStatusControl(order)}
                        <span className={`hidden print:inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold border ${STATUS_BADGES[order.status]}`}>
                          {order.status}
                        </span>
                      </td>
                      )}
                      <td
                        className="py-2 px-1.5 text-center print:hidden whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex items-center justify-center gap-0.5">
                          <button
                            onClick={() => {
                              const msg = formatStatusNotificationMessage(order, order.status, products, units);
                              dispatchWhatsAppMessage(order.clienteTelefone, msg);
                            }}
                            title={`Notificar status (${order.status}) no WhatsApp`}
                            className="p-1 text-emerald-600 hover:text-emerald-800 hover:bg-emerald-50 rounded-lg transition-colors"
                          >
                            <MessageSquare className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleCopySummary(order)}
                            title="Copiar Resumo para WhatsApp"
                            className="p-1 text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg transition-colors"
                          >
                            <Copy className="w-4 h-4" />
                          </button>
                          {isDeletableOrderStatus(order.status) && onDeleteOrder && (
                            <button
                              type="button"
                              onClick={() => setOrderToDelete(order)}
                              title={order.status === 'CANCELADO' ? 'Excluir Pedido Cancelado' : 'Excluir Pedido Pendente'}
                              aria-label={order.status === 'CANCELADO' ? 'Excluir Pedido Cancelado' : 'Excluir Pedido Pendente'}
                              className="p-1 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                    {isOrderExpanded && (
                      <tr
                        className="bg-emerald-50/60 border-t border-emerald-200/80 print:hidden"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <td
                          colSpan={visibleColumnCount}
                          className={`px-3 py-2.5 ${rowAccentBorderClass}`}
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
            {filteredOrders.length > 0 && (
              <tfoot className="sticky bottom-0 z-10 print:static">
                <tr className="bg-indigo-100/95 border-t-2 border-indigo-300 text-slate-900 font-bold">
                  <td colSpan={visibleColumnCount} className="py-2.5 px-3 text-xs font-bold text-slate-900">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 uppercase tracking-wide">
                        <span>Total Geral</span>
                        {groupBy !== 'NENHUM' && (
                          <span className="text-[11px] font-mono font-semibold text-indigo-800 normal-case">
                            ({groupedOrders.length} {groupedOrders.length === 1 ? 'grupo' : 'grupos'})
                          </span>
                        )}
                      </span>
                      <span className="font-mono text-xs font-extrabold text-slate-950 whitespace-nowrap">
                        {filteredOrders.length} pedido(s) • Total: R$ {formatCurrencyBR(filteredOrdersTotalValue)}
                      </span>
                    </div>
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        {viewMode === 'CARDS' && (
          <div className="space-y-6 print:hidden">
            {filteredOrders.length === 0 ? (
              <div className="py-12 text-center text-slate-400 text-xs bg-white border border-slate-200 rounded-xl">
                Nenhum pedido encontrado com os filtros atuais.
              </div>
            ) : (
              groupedOrders.map(group => {
                  const expanded = isGroupExpanded(group.key, groupBy !== 'NENHUM');
                  return (
                  <div key={group.key} className="space-y-3">
                    {group.label && (
                      <button
                        type="button"
                        onClick={() => toggleGroup(group.key)}
                        className="w-full flex items-center justify-between px-3 py-2 bg-emerald-50 hover:bg-emerald-100/80 rounded-lg border border-emerald-200/80 text-xs font-bold text-slate-800 cursor-pointer transition-colors"
                      >
                        <span className="inline-flex items-center gap-1.5">
                          {expanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                          <span>{group.label}</span>
                        </span>
                        <span className="font-mono text-[11px] text-slate-600">
                          {group.orders.length} pedido(s) • R$ {formatCurrencyBR(group.orders.reduce((s, o) => s + o.valorTotal, 0))}
                        </span>
                      </button>
                    )}
                    {expanded && (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      {group.orders.map(order => {
                        const originUnit = units.find(u => u.id === order.unidadeOrigemId);
                        const originUnitName = originUnit?.nome || '—';
                        const originUnitBadgeClass = getUnitColorScheme(
                          order.unidadeOrigemId,
                          units,
                          originUnitName
                        ).badge;
                        const deliveryUnitId = resolveOrderBillingUnitId(order);
                        const deliveryUnit = units.find(u => u.id === deliveryUnitId);
                        const deliveryUnitName = deliveryUnit?.nome || originUnitName;
                        const deliveryUnitBadgeClass = getUnitColorScheme(
                          deliveryUnitId,
                          units,
                          deliveryUnitName
                        ).badge;
                        const isRep = isReplenishmentOrder(order);
                        const isSelected = isModalOpen && editingOrder.id === order.id;
                        const isOrderExpanded = expandedOrderIds.has(order.id);
                        const urgency = getOrderUrgencyState(order);
                        const isOverdue = urgency === 'OVERDUE';
                        const isDueToday = urgency === 'TODAY';
                        return (
                          <div
                            key={order.id}
                            onClick={() => {
                              onSelectOrder(order);
                              handleOpenEditOrder(order);
                            }}
                            className={`border rounded-xl p-4 shadow-xs transition-colors cursor-pointer flex flex-col justify-between gap-3 min-w-0 overflow-hidden ${
                              isOverdue
                                ? 'bg-red-50 border-red-300 hover:border-red-400 ring-1 ring-red-200'
                                : isDueToday
                                ? 'bg-blue-50 border-blue-300 hover:border-blue-400 ring-1 ring-blue-200'
                                : isRep
                                ? REPLENISHMENT_CARD_STYLE
                                : ORDER_CARD_STATUS_STYLES[order.status]
                            }${isSelected ? ' ring-2 ring-brand-500 shadow-md' : ''}`}
                          >
                            <div className="flex items-start justify-between border-b border-slate-100 pb-2">
                              <div>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-mono font-bold text-xs text-slate-900">{order.numeroPedido}</span>
                                  {order.dataPedido && (
                                    <span className="font-mono text-[10px] font-medium text-slate-500">
                                      {formatDateKeyBR(toLocalDateTimeInput(order.dataPedido).slice(0, 10))}
                                    </span>
                                  )}
                                  {isOverdue && (
                                    <span
                                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-red-100 border border-red-300 text-red-700 text-[9px] font-bold uppercase"
                                      title="Pedido atrasado"
                                    >
                                      <AlarmClock className="w-3 h-3 animate-slow-blink shrink-0" aria-hidden="true" />
                                      <span>Atrasado</span>
                                    </span>
                                  )}
                                  {isRep && (
                                    <span className="px-1.5 py-0.5 rounded bg-sky-600 text-white text-[9px] font-bold uppercase">
                                      Reposição
                                    </span>
                                  )}
                                  {order.campanhaCodigo && (
                                    <span
                                      title={`Pedido originado de campanha CRM (${order.campanhaCodigo})`}
                                      className="px-1.5 py-0.5 rounded bg-purple-50 text-purple-700 border border-purple-200 text-[9px] font-mono font-bold"
                                    >
                                      {order.campanhaCodigo}
                                    </span>
                                  )}
                                </div>
                                <div className="mt-1">
                                  <span
                                    title={`Unidade de Origem: ${originUnitName}`}
                                    className={`inline-block max-w-[140px] truncate px-2 py-0.5 rounded-full text-[10px] font-semibold border ${originUnitBadgeClass}`}
                                  >
                                    {originUnitName}
                                  </span>
                                </div>
                              </div>
                              {renderStatusControl(order)}
                              <span className="hidden print:inline-block text-[10px] font-mono font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                                {order.status}
                              </span>
                            </div>
                            <div className="space-y-1 text-xs">
                              <div className="font-bold text-slate-900">{order.clienteNome}</div>
                              {normalizePhoneForWhatsApp(order.clienteTelefone) ? (
                                <a
                                  href={buildWhatsAppUrl(order.clienteTelefone)}
                                  onClick={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    openWhatsAppUrl(order.clienteTelefone);
                                  }}
                                  title="Abrir conversa no WhatsApp"
                                  className="inline-flex items-center gap-1 font-mono text-[11px] text-emerald-700 hover:text-emerald-800 hover:underline"
                                >
                                  <Phone className="w-3 h-3" />
                                  <span>{order.clienteTelefone}</span>
                                </a>
                              ) : (
                                <div className="font-mono text-[11px] text-emerald-700">{order.clienteTelefone}</div>
                              )}
                              <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-1.5">
                                <span>
                                  {formatDeliveryTimeRange(order.dataHoraEntrega, order.dataHoraEntregaFim, {
                                    tipoEntrega: order.tipoEntrega,
                                    turnoEntrega: order.tipoEntrega === 'DELIVERY' ? order.turnoEntrega : undefined
                                  })}
                                  {!hideModalidade && (
                                    <>
                                      {' '}• {order.tipoEntrega === 'DELIVERY' ? 'Entrega' : 'Retirada'}
                                    </>
                                  )}
                                </span>
                                <span
                                  title={`Unidade de Entrega (${
                                    order.tipoEntrega === 'RETIRADA' ? 'Retirada' : 'Entrega'
                                  }): ${deliveryUnitName}`}
                                  className={`inline-flex items-center gap-1 max-w-[135px] px-2 py-0.5 rounded-full text-[10px] font-semibold border ${deliveryUnitBadgeClass}`}
                                >
                                  {order.tipoEntrega === 'RETIRADA' ? (
                                    <Store className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                                  ) : (
                                    <Truck className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                                  )}
                                  <span className="truncate">{deliveryUnitName}</span>
                                </span>
                              </div>
                            </div>
                            <div
                              className="space-y-2"
                              onClick={(e) => e.stopPropagation()}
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
                            <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                                <span className="font-mono font-bold text-sm text-slate-900">R$ {formatCurrencyBR(order.valorTotal)}</span>
                                {!isRep && order.bonificado && order.valorTotal <= 0.009 ? (
                                  <span
                                    title={getBonificadoMotivoLabel(order.bonificadoMotivo)}
                                    className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-100 text-purple-800 border border-purple-300"
                                  >
                                    <Gift className="w-3 h-3" />
                                    {getBonificadoMotivoLabel(order.bonificadoMotivo)}
                                  </span>
                                ) : !isRep && (() => {
                                  const payStatus = getEffectivePaymentStatus(order);
                                  const remaining = getOrderRemainingAmount(order);
                                  return (
                                    <>
                                      {order.bonificado && (
                                        <span
                                          title={getBonificadoMotivoLabel(order.bonificadoMotivo)}
                                          className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-100 text-purple-800 border border-purple-300"
                                        >
                                          <Gift className="w-3 h-3" />
                                          Bonificado
                                        </span>
                                      )}
                                      <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${PAYMENT_STATUS_BADGE_CLASSES[payStatus]}`}>
                                        {payStatus === 'SINAL'
                                          ? `Sinal • Cobrar R$ ${formatCurrencyBR(remaining)}`
                                          : PAYMENT_STATUS_LABELS[payStatus]}
                                      </span>
                                    </>
                                  );
                                })()}
                              </div>
                              <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                                <button
                                  onClick={() => {
                                    const msg = formatStatusNotificationMessage(order, order.status, products, units);
                                    dispatchWhatsAppMessage(order.clienteTelefone, msg);
                                  }}
                                  className="p-1.5 text-emerald-600 hover:text-emerald-800 hover:bg-emerald-50 rounded-lg"
                                  title={`Notificar status (${order.status}) no WhatsApp`}
                                >
                                  <MessageSquare className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  onClick={() => handleCopySummary(order)}
                                  className="p-1.5 text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg"
                                  title="Copiar Resumo WhatsApp"
                                >
                                  <Copy className="w-3.5 h-3.5" />
                                </button>
                                {isDeletableOrderStatus(order.status) && onDeleteOrder && (
                                  <button
                                    type="button"
                                    onClick={() => setOrderToDelete(order)}
                                    className="p-1.5 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg cursor-pointer"
                                    title={order.status === 'CANCELADO' ? 'Excluir Pedido Cancelado' : 'Excluir Pedido Pendente'}
                                    aria-label={order.status === 'CANCELADO' ? 'Excluir Pedido Cancelado' : 'Excluir Pedido Pendente'}
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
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
      </div>

      {/* NEW / EDIT ORDER MODAL (Logical Order) */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center z-50 p-2 sm:p-4">
          <div className="bg-white rounded-xl sm:rounded-2xl shadow-2xl w-full max-w-4xl max-h-[95dvh] sm:max-h-[92dvh] flex flex-col overflow-hidden border border-slate-200">
            {/* Modal Header */}
            <div className="px-3.5 py-2.5 sm:px-6 sm:py-4 bg-[#f8f9ff] border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-slate-900 font-sans">
                  {editingOrder.id ? 'Editar Pedido' : 'Novo Pedido'}
                </h2>
              </div>
              <button
                onClick={() => setIsModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body (Scrollable) */}
            <div className="flex-1 overflow-y-auto p-2.5 sm:p-5 space-y-2 sm:space-y-4">
              {importBanner && (
                <div className={`p-2.5 sm:p-3.5 rounded-xl border text-xs flex items-start gap-2.5 ${
                  importBanner.source === 'gemini'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-amber-50 border-amber-200 text-amber-900'
                }`}>
                  {importBanner.source === 'gemini' ? (
                    <Sparkles className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  )}
                  <div className="space-y-1">
                    <p className="font-bold">
                      {importBanner.source === 'gemini'
                        ? 'Pedido preenchido automaticamente via Gemini AI (Supabase Edge Function)'
                        : 'Pedido preenchido via Parser Inteligente Local'}
                    </p>
                    {importBanner.fallbackReason && (
                      <p className="text-[11px] opacity-85">{importBanner.fallbackReason}</p>
                    )}
                    {importBanner.unmatchedItems.length > 0 && (
                      <p className="text-[11px] font-semibold text-red-700">
                        ⚠️ Itens não encontrados no catálogo (selecione manualmente abaixo): {importBanner.unmatchedItems.join(', ')}
                      </p>
                    )}
                  </div>
                </div>
              )}

              {/* PASSO 1: DADOS DO PEDIDO & LOJA */}
              <div className="bg-slate-50/70 border border-slate-200 rounded-xl p-2.5 sm:p-3.5">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-slate-500">
                    1. Dados do Pedido
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-slate-200/80 border border-slate-300 text-slate-800 font-mono text-xs font-bold">
                    {editingOrder.numeroPedido || ''}
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 sm:gap-3 text-xs">
                  <div>
                    <label className="font-semibold text-slate-700 block mb-0.5 sm:mb-1">Status</label>
                    <select
                      value={editingOrder.status}
                      onChange={(e) => {
                        const nextStatus = e.target.value as OrderStatus;
                        if (nextStatus === editingOrder.status) return;
                        const savedOrder = editingOrder.id ? orders.find(o => o.id === editingOrder.id) : undefined;
                        if (savedOrder?.status === 'ENTREGUE' && nextStatus !== 'ENTREGUE') {
                          setPendingStatusChange(nextStatus);
                          setStatusAuthPin('');
                          setStatusAuthError('');
                          return;
                        }
                        if (nextStatus === 'CANCELADO') {
                          setPendingCancelTarget({ mode: 'modal' });
                          return;
                        }
                        setPendingModalStatusConfirm(nextStatus);
                      }}
                      className={`w-full border rounded-lg p-1.5 sm:p-2 transition-colors ${
                        isCanceledOrderModal
                          ? 'bg-red-100 border-red-400 text-red-800 font-bold focus:outline-none focus:ring-2 focus:ring-red-300'
                          : 'bg-white border-slate-300 font-medium'
                      }`}
                    >
                      <option value="PENDENTE" className="bg-white text-slate-900 font-medium">Pendente</option>
                      <option value="CONFIRMADO" className="bg-white text-slate-900 font-medium">Confirmado</option>
                      <option value="EM_PRODUCAO" className="bg-white text-slate-900 font-medium">Em Produção</option>
                      <option value="PRONTO" className="bg-white text-slate-900 font-medium">Pronto</option>
                      <option value="EM_ROTA" className="bg-white text-slate-900 font-medium">Em Rota</option>
                      <option value="ENTREGUE" className="bg-white text-slate-900 font-medium">Entregue</option>
                      <option value="CANCELADO" className="bg-red-50 text-red-800 font-bold">Cancelado</option>
                    </select>
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-0.5 sm:mb-1">Loja de Origem</label>
                    <select
                      disabled={isCanceledOrderModal}
                      value={editingOrder.unidadeOrigemId}
                      onChange={(e) => {
                        const newUnitId = e.target.value;
                        const isRepEditing = isReplenishmentOrder({
                          numeroPedido: editingOrder.numeroPedido || '',
                          observacoes: editingOrder.observacoes
                        });
                        if (isRepEditing) {
                          const targetUnit = units.find(u => u.id === newUnitId);
                          if (targetUnit) {
                            setEditingOrder({
                              ...editingOrder,
                              unidadeOrigemId: newUnitId,
                              clienteNome: `Reposição — ${targetUnit.nome}`,
                              clienteTelefone: formatPhoneBR(targetUnit.telefone || editingOrder.clienteTelefone || '') || targetUnit.telefone || editingOrder.clienteTelefone,
                              clienteEndereco: targetUnit.endereco,
                              enderecoEntrega: `${targetUnit.endereco}, ${targetUnit.cidade}`
                            });
                            return;
                          }
                        }
                        setEditingOrder({ ...editingOrder, unidadeOrigemId: newUnitId });
                      }}
                      className="w-full bg-white border border-slate-300 rounded-lg p-1.5 sm:p-2 font-medium disabled:bg-slate-100 disabled:text-slate-500 disabled:opacity-65 disabled:cursor-not-allowed"
                    >
                      {units.map(u => (
                        <option key={u.id} value={u.id}>
                          {u.nome}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="col-span-2 sm:col-span-1">
                    <label className="font-semibold text-slate-700 block mb-0.5 sm:mb-1">
                      Data do Pedido
                    </label>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <input
                        type="date"
                        aria-label="Data do pedido"
                        max={todayDateKey}
                        disabled={isCanceledOrderModal}
                        value={editingOrderDateKey}
                        onChange={(e) => {
                          const newDate = e.target.value;
                          if (!newDate) return;
                          setEditingOrder({
                            ...editingOrder,
                            dataPedido: combineOrderDateWithLocalTime(newDate, editingOrder.dataPedido),
                          });
                        }}
                        className={`flex-1 min-w-[138px] border rounded-lg p-1.5 sm:p-2 font-mono text-xs disabled:bg-slate-100 disabled:text-slate-500 disabled:opacity-65 disabled:cursor-not-allowed ${
                          isOrderDateRetroactive
                            ? 'border-red-400 bg-red-50/40 text-red-900'
                            : 'bg-white border-slate-300'
                        }`}
                      />
                      {isOrderDateRetroactive && renderRetroactiveDateBadge()}
                    </div>
                  </div>
                </div>
                {isCanceledOrderModal && editingOrder.motivoCancelamento && (
                  <div className="mt-2.5 p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-900 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <span className="font-bold block text-red-950">Justificativa do Cancelamento</span>
                      <p className="text-[11px] text-red-800 break-words">{editingOrder.motivoCancelamento}</p>
                    </div>
                  </div>
                )}
              </div>

              <fieldset
                disabled={isCanceledOrderModal}
                className={`space-y-2 sm:space-y-4 min-w-0 border-0 p-0 m-0 ${
                  isCanceledOrderModal
                    ? 'opacity-65 [&_button]:cursor-not-allowed [&_input]:cursor-not-allowed [&_select]:cursor-not-allowed [&_textarea]:cursor-not-allowed [&_label]:cursor-not-allowed'
                    : ''
                }`}
              >
              {/* PASSO 2: DADOS DO CLIENTE */}
              <div className="bg-slate-50/70 border border-slate-200 rounded-xl p-2.5 sm:p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-slate-500">
                    2. Dados do Cliente
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 sm:gap-3 text-xs">
                  <div className="relative">
                    <label className="font-semibold text-slate-700 block mb-0.5 sm:mb-1">Nome Completo *</label>
                    <SearchInput
                      value={editingOrder.clienteNome || ''}
                      placeholder="Digite o nome ou pesquise por nome/tel..."
                      disabled={isCanceledOrderModal}
                      onFocus={() => setShowCustomerSuggestions(true)}
                      onBlur={() => setTimeout(() => setShowCustomerSuggestions(false), 180)}
                      onChange={(val) => {
                        setEditingOrder({ ...editingOrder, clienteNome: val });
                        setShowCustomerSuggestions(true);
                      }}
                      onClear={() => {
                        setEditingOrder({ ...editingOrder, clienteNome: '' });
                        setShowCustomerSuggestions(true);
                      }}
                      iconClassName="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                      inputClassName="w-full bg-white border border-slate-300 rounded-lg pl-8 pr-8 py-1.5 sm:py-2 focus:outline-none focus:border-brand-500 disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed"
                    />
                    {!isCanceledOrderModal && showCustomerSuggestions && (() => {
                      const query = normalizeSearchText(editingOrder.clienteNome).trim();
                      const rawQuery = (editingOrder.clienteNome || '').trim();
                      const matched = customers.filter(c =>
                        !query ||
                        normalizeSearchText(c.nome).includes(query) ||
                        c.telefone.includes(rawQuery)
                      );
                      if (matched.length === 0) return null;
                      return (
                        <div className="absolute right-0 left-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-lg max-h-48 overflow-y-auto z-30 divide-y divide-slate-100">
                          {matched.map(c => (
                            <button
                              key={c.id}
                              type="button"
                              onMouseDown={(e) => {
                                e.preventDefault();
                                setEditingOrder(prev => ({
                                  ...prev,
                                  clienteNome: c.nome,
                                  clienteTelefone: formatPhoneBR(c.telefone) || c.telefone,
                                  clienteEndereco: c.endereco,
                                  enderecoEntrega: c.endereco,
                                  detalheEntrega: c.detalheEntrega || ''
                                }));
                                setShowCustomerSuggestions(false);
                                if (c.endereco || c.cep) {
                                  recalculateNearestStoreAndFee(c.endereco, c.cep);
                                }
                              }}
                              className="w-full text-left px-3 py-2 hover:bg-brand-50 transition-colors text-xs cursor-pointer"
                            >
                              <div className="font-bold text-slate-900">{c.nome}</div>
                              <div className="text-[10px] font-mono text-slate-500">{c.telefone}</div>
                            </button>
                          ))}
                        </div>
                      );
                    })()}
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-0.5 sm:mb-1">Telefone WhatsApp *</label>
                    <input
                      type="tel"
                      inputMode="tel"
                      maxLength={15}
                      placeholder="(71) 99999-9999"
                      value={editingOrder.clienteTelefone || ''}
                      onChange={(e) => setEditingOrder({ ...editingOrder, clienteTelefone: formatPhoneBR(e.target.value) })}
                      className="w-full bg-white border border-slate-300 rounded-lg p-1.5 sm:p-2 font-mono"
                    />
                  </div>
                </div>

                <label className="inline-flex items-center gap-2 text-[11px] text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={saveCustomerToBase}
                    onChange={(e) => setSaveCustomerToBase(e.target.checked)}
                    className="rounded text-brand-600 focus:ring-brand-500"
                  />
                  <span>Salvar automaticamente no Cadastro de Clientes caso seja um novo cliente</span>
                </label>
              </div>

              {/* PASSO 3: MODALIDADE & ENDEREÇO */}
              <div className="bg-slate-50/70 border border-slate-200 rounded-xl p-2.5 sm:p-3.5">
                <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-slate-500 block mb-2">
                  3. Dados da Entrega
                </span>
                <div className="space-y-2 text-xs">
                  <div className="flex items-center gap-4">
                    <label className="flex items-center gap-2 cursor-pointer font-medium text-slate-800">
                      <input
                        type="radio"
                        name="modalidade"
                        checked={editingOrder.tipoEntrega === 'DELIVERY'}
                        onChange={() => {
                          const currentDate = toLocalDateTimeInput(editingOrder.dataHoraEntrega || getCurrentLocalDateTime()).slice(0, 10);
                          const shift = editingOrder.turnoEntrega || inferDeliveryShiftFromDateTime(editingOrder.dataHoraEntrega);
                          const { start, end } = applyDeliveryShiftToDate(currentDate, shift);
                          const items = editingOrder.itens || [];
                          const sub = Number(items.reduce((acc, i) => acc + i.quantidade * i.precoUnitario, 0).toFixed(2));
                          const descAmt = editingOrder.bonificado
                            ? sub
                            : computeDiscountAmount(sub, discountConfigRef.current.type, discountConfigRef.current.value);
                          const { subtotal, total } = calculateTotals(items, editingOrder.taxaEntrega || 0, descAmt);
                          setEditingOrder({
                            ...editingOrder,
                            tipoEntrega: 'DELIVERY',
                            unidadeRetiradaId: undefined,
                            turnoEntrega: shift,
                            dataHoraEntrega: start,
                            dataHoraEntregaFim: end,
                            desconto: descAmt,
                            valorSubtotal: subtotal,
                            valorTotal: total
                          });
                        }}
                        className="text-brand-600 focus:ring-brand-500"
                      />
                      <span>🚚 Entrega</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer font-medium text-slate-800">
                      <input
                        type="radio"
                        name="modalidade"
                        checked={editingOrder.tipoEntrega === 'RETIRADA'}
                        onChange={() => {
                          const items = editingOrder.itens || [];
                          const sub = Number(items.reduce((acc, i) => acc + i.quantidade * i.precoUnitario, 0).toFixed(2));
                          const descAmt = editingOrder.bonificado
                            ? sub
                            : computeDiscountAmount(sub, discountConfigRef.current.type, discountConfigRef.current.value);
                          const { subtotal, total } = calculateTotals(items, 0, descAmt);
                          setEditingOrder({
                            ...editingOrder,
                            tipoEntrega: 'RETIRADA',
                            unidadeRetiradaId: editingOrder.unidadeRetiradaId || editingOrder.unidadeOrigemId,
                            turnoEntrega: undefined,
                            taxaEntrega: 0,
                            desconto: descAmt,
                            valorSubtotal: subtotal,
                            valorTotal: total
                          });
                        }}
                        className="text-brand-600 focus:ring-brand-500"
                      />
                      <span>🏪 Retirada</span>
                    </label>
                  </div>

                  {editingOrder.tipoEntrega === 'DELIVERY' ? (
                    <div className="space-y-2">
                      <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-end gap-2 sm:gap-3">
                        <div className={`${isDeliveryDateRetroactive ? 'col-span-2 sm:col-span-1 ' : ''}min-w-0 sm:w-auto sm:shrink-0`}>
                          <label className="font-semibold text-slate-700 block mb-0.5 sm:mb-1">Data da Entrega *</label>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <input
                              type="date"
                              required
                              aria-label="Data da entrega"
                              value={toLocalDateTimeInput(editingOrder.dataHoraEntrega || getCurrentLocalDateTime()).slice(0, 10)}
                              onChange={(e) => {
                                const newDate = e.target.value;
                                if (!newDate) return;
                                const shift =
                                  editingOrder.turnoEntrega ||
                                  inferDeliveryShiftFromDateTime(editingOrder.dataHoraEntrega);
                                const { start, end } = applyDeliveryShiftToDate(newDate, shift);
                                setEditingOrder({
                                  ...editingOrder,
                                  turnoEntrega: shift,
                                  dataHoraEntrega: start,
                                  dataHoraEntregaFim: end
                                });
                              }}
                              className={`w-full sm:w-[150px] border rounded-lg p-1.5 sm:p-2 font-mono text-xs ${
                                isDeliveryDateRetroactive
                                  ? 'border-red-400 bg-red-50/40 text-red-900'
                                  : 'bg-white border-slate-300'
                              }`}
                            />
                            {isDeliveryDateRetroactive && renderRetroactiveDateBadge()}
                          </div>
                        </div>
                        <div className="min-w-0 sm:w-[130px] sm:shrink-0">
                          <label className="font-semibold text-slate-700 block mb-0.5 sm:mb-1">Turno *</label>
                          <select
                            value={
                              editingOrder.turnoEntrega ||
                              inferDeliveryShiftFromDateTime(editingOrder.dataHoraEntrega)
                            }
                            onChange={(e) => {
                              const newShift = e.target.value as DeliveryShift;
                              const currentDate = toLocalDateTimeInput(editingOrder.dataHoraEntrega || getCurrentLocalDateTime()).slice(0, 10);
                              const { start, end } = applyDeliveryShiftToDate(currentDate, newShift);
                              setEditingOrder({
                                ...editingOrder,
                                turnoEntrega: newShift,
                                dataHoraEntrega: start,
                                dataHoraEntregaFim: end
                              });
                            }}
                            className="w-full bg-white border border-slate-300 rounded-lg p-1.5 sm:p-2 font-medium"
                          >
                            <option value="MANHA">Manhã</option>
                            <option value="TARDE">Tarde</option>
                            <option value="NOITE">Noite</option>
                          </select>
                        </div>
                        <div className="col-span-2 sm:flex-1 sm:min-w-[200px]">
                          <label className="font-semibold text-slate-700 block mb-0.5 sm:mb-1">Observação da Entrega</label>
                          <input
                            type="text"
                            placeholder="Ex: Portaria, interfone 51, horário preferido..."
                            value={editingOrder.detalheEntrega || ''}
                            onChange={(e) => setEditingOrder({ ...editingOrder, detalheEntrega: e.target.value })}
                            className="w-full bg-white border border-slate-300 rounded-lg p-1.5 sm:p-2"
                          />
                        </div>
                      </div>
                      {editingOrder.clienteEndereco && (
                        <div className="p-2 sm:p-2.5 rounded-lg bg-white border border-slate-200 flex flex-wrap items-center justify-between gap-1.5 sm:gap-2">
                          <div className="text-[11px] text-slate-600 truncate max-w-full">
                            <span className="font-semibold text-slate-700">Endereço cadastrado:</span> {editingOrder.clienteEndereco}
                          </div>
                          <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-brand-700 cursor-pointer shrink-0">
                            <input
                              type="checkbox"
                              checked={editingOrder.enderecoEntrega !== editingOrder.clienteEndereco}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setEditingOrder({ ...editingOrder, enderecoEntrega: '' });
                                } else {
                                  setEditingOrder({ ...editingOrder, enderecoEntrega: editingOrder.clienteEndereco || '' });
                                }
                              }}
                              className="rounded text-brand-600 focus:ring-brand-500"
                            />
                            <span>Usar endereço alternativo</span>
                          </label>
                        </div>
                      )}
                      <div>
                        <div className="flex flex-wrap items-center justify-between gap-1 mb-0.5 sm:mb-1">
                          <label className="font-semibold text-slate-700">
                            {editingOrder.clienteEndereco && editingOrder.enderecoEntrega !== editingOrder.clienteEndereco
                              ? 'Endereço Alternativo de Entrega *'
                              : 'Endereço Completo de Entrega'}
                          </label>
                          <button
                            type="button"
                            onClick={() =>
                              recalculateNearestStoreAndFee(editingOrder.enderecoEntrega || '', undefined)
                            }
                            className="inline-flex items-center gap-1 text-[11px] font-bold text-brand-700 hover:underline cursor-pointer"
                          >
                            <MapPin className="w-3 h-3" />
                            <span>Calcular Loja Mais Próxima & Taxa</span>
                          </button>
                        </div>
                        <div className="relative">
                          <div className="relative">
                            <input
                              type="text"
                              autoComplete="off"
                              role="combobox"
                              aria-autocomplete="list"
                              aria-expanded={showAddressSuggestions && addressSuggestions.length > 0}
                              placeholder="Rua, Número, Bairro, Complemento, CEP..."
                              value={editingOrder.enderecoEntrega || ''}
                              onFocus={() => {
                                if ((editingOrder.enderecoEntrega || '').trim().length >= 3) {
                                  setShowAddressSuggestions(true);
                                }
                              }}
                              onBlur={() => setTimeout(() => setShowAddressSuggestions(false), 180)}
                              onChange={(e) => {
                                suppressAddressSearchRef.current = false;
                                setEditingOrder({ ...editingOrder, enderecoEntrega: e.target.value });
                                setShowAddressSuggestions(true);
                              }}
                              onKeyDown={(e) => {
                                if (!showAddressSuggestions || addressSuggestions.length === 0) return;
                                if (e.key === 'ArrowDown') {
                                  e.preventDefault();
                                  setActiveAddressIdx(prev => (prev + 1) % addressSuggestions.length);
                                } else if (e.key === 'ArrowUp') {
                                  e.preventDefault();
                                  setActiveAddressIdx(prev => (prev <= 0 ? addressSuggestions.length - 1 : prev - 1));
                                } else if (e.key === 'Enter' && activeAddressIdx >= 0) {
                                  e.preventDefault();
                                  const picked = addressSuggestions[activeAddressIdx];
                                  if (picked) void handleSelectAddressSuggestion(picked);
                                } else if (e.key === 'Escape') {
                                  setShowAddressSuggestions(false);
                                }
                              }}
                              className="w-full bg-white border border-slate-300 rounded-lg pl-2.5 pr-8 py-1.5 sm:py-2 focus:outline-none focus:border-brand-500"
                            />
                            {loadingAddressSuggestions && (
                              <Loader2
                                className="w-3.5 h-3.5 text-brand-600 animate-spin absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                                aria-hidden="true"
                              />
                            )}
                          </div>
                          {!isCanceledOrderModal && showAddressSuggestions && addressSuggestions.length > 0 && (
                            <div
                              role="listbox"
                              aria-label="Sugestões de endereço"
                              className="absolute right-0 left-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-lg max-h-56 overflow-y-auto z-30 divide-y divide-slate-100"
                            >
                              {addressSuggestions.map((sug, idx) => (
                                <button
                                  key={sug.id}
                                  type="button"
                                  role="option"
                                  aria-selected={idx === activeAddressIdx}
                                  onMouseDown={(e) => {
                                    e.preventDefault();
                                    void handleSelectAddressSuggestion(sug);
                                  }}
                                  className={`w-full text-left px-3 py-2 flex items-start gap-2 text-xs cursor-pointer transition-colors ${
                                    idx === activeAddressIdx ? 'bg-brand-50' : 'hover:bg-slate-50'
                                  }`}
                                >
                                  <MapPin className="w-3.5 h-3.5 text-brand-600 shrink-0 mt-0.5" />
                                  <div className="min-w-0 flex-1">
                                    <div className="font-semibold text-slate-900 truncate">{sug.primaryText}</div>
                                    {sug.secondaryText && (
                                      <div className="text-[10px] text-slate-500 truncate">{sug.secondaryText}</div>
                                    )}
                                  </div>
                                </button>
                              ))}
                              <div className="px-3 py-1 bg-slate-50 text-[10px] text-slate-400 font-mono flex items-center justify-between">
                                <span>
                                  {isGooglePlacesConfigured()
                                    ? 'Sugestões de endereço • Google Maps'
                                    : 'Sugestões de endereço • Mapa / CEP'}
                                </span>
                                <span>↑↓ Enter para selecionar</span>
                              </div>
                            </div>
                          )}
                        </div>
                        {routeCalcBadge && (
                          <p className="text-[11px] font-mono font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1 mt-1.5">
                            {routeCalcBadge}
                          </p>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-end gap-2 sm:gap-3">
                        <div className="col-span-2 sm:w-auto sm:shrink-0">
                          <label className="font-semibold text-slate-700 block mb-0.5 sm:mb-1">Data da Retirada *</label>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <input
                              type="date"
                              required
                              aria-label="Data da retirada"
                              value={toLocalDateTimeInput(editingOrder.dataHoraEntrega || getCurrentLocalDateTime()).slice(0, 10)}
                              onChange={(e) => {
                                const newDate = e.target.value;
                                if (!newDate) return;
                                const startTime = extractTimeHHmm(editingOrder.dataHoraEntrega) || '12:00';
                                const endTime = extractTimeHHmm(
                                  editingOrder.dataHoraEntregaFim ||
                                    addHoursToDateTime(editingOrder.dataHoraEntrega || getCurrentLocalDateTime(), 1)
                                ) || '13:00';
                                setEditingOrder({
                                  ...editingOrder,
                                  dataHoraEntrega: `${newDate}T${startTime}`,
                                  dataHoraEntregaFim: `${newDate}T${endTime}`
                                });
                              }}
                              className={`w-full sm:w-[150px] border rounded-lg p-1.5 sm:p-2 font-mono text-xs ${
                                isDeliveryDateRetroactive
                                  ? 'border-red-400 bg-red-50/40 text-red-900'
                                  : 'bg-white border-slate-300'
                              }`}
                            />
                            {isDeliveryDateRetroactive && renderRetroactiveDateBadge()}
                          </div>
                        </div>
                        <div className="min-w-0">
                          <label className="font-semibold text-slate-700 block mb-0.5 sm:mb-1">Das *</label>
                          <TimeSelect15
                            ariaLabel="Hora inicial da retirada"
                            className="w-full py-1.5 sm:w-auto sm:py-2"
                            disabled={isCanceledOrderModal}
                            value={extractTimeHHmm(editingOrder.dataHoraEntrega || getCurrentLocalDateTime())}
                            onChange={(hhmm) => {
                              const newStart = combineDateWithTime(
                                editingOrder.dataHoraEntrega || getCurrentLocalDateTime(),
                                hhmm
                              );
                              if (newStart) {
                                setEditingOrder({
                                  ...editingOrder,
                                  dataHoraEntrega: newStart,
                                  dataHoraEntregaFim: addHoursToDateTime(newStart, 1)
                                });
                              }
                            }}
                          />
                        </div>
                        <div className="min-w-0">
                          <label className="font-semibold text-slate-700 block mb-0.5 sm:mb-1">Às</label>
                          <TimeSelect15
                            ariaLabel="Hora final da retirada"
                            className="w-full py-1.5 sm:w-auto sm:py-2"
                            disabled={isCanceledOrderModal}
                            value={extractTimeHHmm(
                              editingOrder.dataHoraEntregaFim ||
                                addHoursToDateTime(editingOrder.dataHoraEntrega || getCurrentLocalDateTime(), 1)
                            )}
                            onChange={(hhmm) => {
                              const newEnd = combineDateWithTime(
                                editingOrder.dataHoraEntrega || getCurrentLocalDateTime(),
                                hhmm
                              );
                              if (newEnd) {
                                setEditingOrder({ ...editingOrder, dataHoraEntregaFim: newEnd });
                              }
                            }}
                          />
                        </div>
                      </div>
                      <div>
                        <label className="font-semibold text-slate-700 block mb-0.5 sm:mb-1">Local de Retirada (Loja ou Ateliê de Produção)</label>
                        <select
                          value={editingOrder.unidadeRetiradaId || editingOrder.unidadeOrigemId}
                          onChange={(e) => setEditingOrder({ ...editingOrder, unidadeRetiradaId: e.target.value })}
                          className="w-full bg-white border border-slate-300 rounded-lg p-1.5 sm:p-2 font-medium"
                        >
                          {units.filter(u => u.ativo).map(u => (
                            <option key={u.id} value={u.id}>
                              {u.tipo === 'CENTRAL' ? '🏭 [Ateliê] ' : '🏪 '}{u.nome} - {u.endereco}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {(hasEditingRetroactiveDate || isEditingOrderAfterDelivery) && (
                <div className="bg-amber-50 border border-amber-300 rounded-xl p-2.5 sm:p-3 space-y-2 text-xs">
                  <div className="flex items-start gap-2 text-amber-900">
                    <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      <p className="font-bold">
                        {hasEditingRetroactiveDate
                          ? 'Lançamento com data retroativa detectado'
                          : 'Atenção às datas informadas'}
                      </p>
                      {hasEditingRetroactiveDate && (
                        <p className="text-[11px] text-amber-800">
                          {isOrderDateRetroactive && (
                            <span>
                              Data do Pedido: <strong className="font-mono">{formatDateKeyBR(editingOrderDateKey)}</strong>
                              {isDeliveryDateRetroactive ? ' • ' : ''}
                            </span>
                          )}
                          {isDeliveryDateRetroactive && (
                            <span>
                              Data da {editingOrder.tipoEntrega === 'RETIRADA' ? 'Retirada' : 'Entrega'}:{' '}
                              <strong className="font-mono">{formatDateKeyBR(editingDeliveryDateKey)}</strong>
                            </span>
                          )}
                        </p>
                      )}
                      {isEditingOrderAfterDelivery && (
                        <p className="text-[11px] font-semibold text-rose-700">
                          Atenção: a Data do Pedido está posterior à Data da{' '}
                          {editingOrder.tipoEntrega === 'RETIRADA' ? 'Retirada' : 'Entrega'}.
                        </p>
                      )}
                    </div>
                  </div>

                  {hasEditingRetroactiveDate && (
                    <div className="space-y-1.5 pt-1 border-t border-amber-200/80">
                      <label className="flex items-start gap-2 cursor-pointer text-[11px] text-slate-800">
                        <input
                          type="checkbox"
                          checked={skipStockMovement}
                          onChange={(e) => {
                            retroactiveOptionsTouchedRef.current.stock = true;
                            setSkipStockMovement(e.target.checked);
                          }}
                          className="mt-0.5 rounded text-amber-600 focus:ring-amber-500"
                        />
                        <span>
                          <strong className="block font-semibold">
                            Não baixar / movimentar estoque ao salvar
                          </strong>
                          <span className="text-slate-600">
                            Recomendado para pedidos passados já entregues cujo estoque físico atual já foi ajustado.
                          </span>
                        </span>
                      </label>

                      <label className="flex items-start gap-2 cursor-pointer text-[11px] text-slate-800">
                        <input
                          type="checkbox"
                          checked={skipWhatsAppNotification}
                          onChange={(e) => {
                            retroactiveOptionsTouchedRef.current.whatsapp = true;
                            setSkipWhatsAppNotification(e.target.checked);
                          }}
                          className="mt-0.5 rounded text-amber-600 focus:ring-amber-500"
                        />
                        <span>
                          <strong className="block font-semibold">
                            Não notificar cliente no WhatsApp
                          </strong>
                          <span className="text-slate-600">
                            Evita disparo de mensagem retroativa ao cliente.
                          </span>
                        </span>
                      </label>
                    </div>
                  )}
                </div>
              )}

              {/* PASSO 4: ITENS DO PEDIDO */}
              <div className="bg-slate-50/70 border border-slate-200 rounded-xl p-2.5 sm:p-3.5">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-slate-500">
                    4. Produtos Solicitados
                  </span>
                  <span className="hidden sm:inline text-xs text-slate-500">
                    Selecione o produto e a quantidade na caixa abaixo
                  </span>
                </div>

                {/* Searchable Product Selection Combobox */}
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-1.5 sm:gap-2 mb-2 sm:mb-3">
                  <div className="relative flex-1 min-w-0">
                    <SearchInput
                      value={productSearch}
                      placeholder="Digite o nome ou SKU do produto..."
                      disabled={isCanceledOrderModal}
                      onFocus={() => setShowProductSuggestions(true)}
                      onBlur={() => setTimeout(() => setShowProductSuggestions(false), 160)}
                      onChange={(val) => {
                        setProductSearch(val);
                        setSelectedProdToAdd('');
                        setShowProductSuggestions(true);
                      }}
                      onClear={() => {
                        setProductSearch('');
                        setSelectedProdToAdd('');
                        setShowProductSuggestions(true);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          const q = productSearch.trim().toLowerCase();
                          const matches = products
                            .filter(p => p.ativo)
                            .filter(p => !q || p.descricao.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q));
                          const chosen = products.find(p => p.id === selectedProdToAdd) || matches[0];
                          if (chosen) {
                            handleAddItem(chosen.id, selectedQtyToAdd);
                            setSelectedQtyToAdd(1);
                            setSelectedProdToAdd('');
                            setProductSearch('');
                            setShowProductSuggestions(false);
                          }
                        }
                      }}
                      inputClassName="w-full bg-white border border-slate-300 rounded-lg pl-8 pr-8 py-1.5 sm:py-2 text-xs font-medium text-slate-800 focus:outline-none focus:border-brand-500 disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed"
                      clearButtonClassName="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                    />

                    {!isCanceledOrderModal && showProductSuggestions && (
                      <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded-lg shadow-lg max-h-56 overflow-y-auto z-30 divide-y divide-slate-100">
                        {(() => {
                          const q = productSearch.trim().toLowerCase();
                          const matches = products
                            .filter(p => p.ativo)
                            .filter(
                              p =>
                                !q ||
                                p.descricao.toLowerCase().includes(q) ||
                                p.sku.toLowerCase().includes(q)
                            );
                          if (matches.length === 0) {
                            return (
                              <div className="px-3 py-2.5 text-xs text-slate-400 italic">
                                Nenhum produto encontrado para &ldquo;{productSearch}&rdquo;.
                              </div>
                            );
                          }
                          return matches.map(prod => {
                            const unitIdForStock = editingOrder.unidadeOrigemId || '';
                            const avail =
                              stock.length > 0 && unitIdForStock
                                ? getUnitProductAvailability(stock, modalReservedMap, unitIdForStock, prod.id)
                                : null;
                            return (
                            <button
                              key={prod.id}
                              type="button"
                              onMouseDown={(e) => {
                                e.preventDefault();
                                setSelectedProdToAdd(prod.id);
                                setProductSearch(`${prod.sku} — ${prod.descricao}`);
                                setShowProductSuggestions(false);
                              }}
                              className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between gap-2 hover:bg-brand-50 transition-colors cursor-pointer ${
                                selectedProdToAdd === prod.id ? 'bg-brand-50/70 font-semibold' : ''
                              }`}
                            >
                              <span className="truncate text-slate-800">
                                <span className="font-mono text-slate-500 mr-1.5">{prod.sku}</span>
                                {prod.descricao}
                              </span>
                              <span className="flex items-center gap-1.5 shrink-0">
                                {avail && (
                                  <span
                                    className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-full border ${
                                      avail.disponivel <= 0
                                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                                        : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    }`}
                                  >
                                    Disp: {avail.disponivel}
                                  </span>
                                )}
                                <span className="font-mono font-bold text-brand-700">
                                  R$ {formatCurrencyBR(prod.precoUnitario)} / {prod.unidade}
                                </span>
                              </span>
                            </button>
                            );
                          });
                        })()}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 sm:gap-2">
                    <input
                      type="number"
                      min="1"
                      value={selectedQtyToAdd}
                      onChange={(e) => setSelectedQtyToAdd(Math.max(1, Number(e.target.value)))}
                      className="w-16 sm:w-20 bg-white border border-slate-300 rounded-lg p-1.5 sm:p-2 text-xs font-mono text-center font-bold"
                      title="Quantidade"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const q = productSearch.trim().toLowerCase();
                        const matches = products
                          .filter(p => p.ativo)
                          .filter(p => !q || p.descricao.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q));
                        const prodId = selectedProdToAdd || (matches.length === 1 ? matches[0].id : '');
                        if (!prodId) return;
                        handleAddItem(prodId, selectedQtyToAdd);
                        setSelectedQtyToAdd(1);
                        setSelectedProdToAdd('');
                        setProductSearch('');
                        setShowProductSuggestions(false);
                      }}
                      className="flex-1 sm:flex-initial justify-center flex items-center gap-1.5 px-3 sm:px-4 py-1.5 sm:py-2 bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold rounded-lg transition-colors whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Adicionar Item</span>
                    </button>
                  </div>
                </div>

                {/* Items Table in Order */}
                <div className="bg-white border border-slate-200 rounded-lg overflow-hidden overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-100 text-slate-600 font-semibold text-[11px]">
                      <tr>
                        <th className="py-1.5 px-2 sm:py-2 sm:px-3 text-left">Produto</th>
                        <th className="py-1.5 px-2 sm:py-2 sm:px-3 text-center">Qtd</th>
                        <th className="py-1.5 px-2 sm:py-2 sm:px-3 text-right">Preço Unit.</th>
                        <th className="py-1.5 px-2 sm:py-2 sm:px-3 text-right">Subtotal</th>
                        <th className="py-1.5 px-2 sm:py-2 sm:px-3 text-center">Remover</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {(editingOrder.itens || []).length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-3 sm:py-6 text-center text-slate-400">
                            Nenhum item adicionado ainda.
                          </td>
                        </tr>
                      ) : (
                        (editingOrder.itens || []).map(item => {
                          const prod = products.find(p => p.id === item.produtoId);
                          const unitIdForStock = editingOrder.unidadeOrigemId || '';
                          const avail =
                            stock.length > 0 && unitIdForStock
                              ? getUnitProductAvailability(stock, modalReservedMap, unitIdForStock, item.produtoId)
                              : null;
                          const exceedsAvailable = avail !== null && item.quantidade > avail.disponivel;
                          return (
                            <tr key={item.id}>
                              <td className="py-1.5 px-2 sm:py-2 sm:px-3 font-medium text-slate-900">
                                <div>{prod?.descricao || 'Produto'}</div>
                                {exceedsAvailable && avail && (
                                  <span className="inline-block mt-0.5 text-[10px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded px-1.5 py-0.5">
                                    Sob encomenda / produção (Disp: {avail.disponivel})
                                  </span>
                                )}
                              </td>
                              <td className="py-1.5 px-2 sm:py-2 sm:px-3 text-center">
                                <div className="inline-flex items-center gap-1 bg-slate-100 rounded px-1.5 py-0.5">
                                  <button
                                    type="button"
                                    onClick={() => handleUpdateItemQuantity(item.id, -1)}
                                    className="text-slate-600 hover:text-black font-bold px-1"
                                  >-</button>
                                  <span className="font-mono font-bold w-6 text-center">{item.quantidade}</span>
                                  <button
                                    type="button"
                                    onClick={() => handleUpdateItemQuantity(item.id, 1)}
                                    className="text-slate-600 hover:text-black font-bold px-1"
                                  >+</button>
                                </div>
                              </td>
                              <td className="py-1.5 px-2 sm:py-2 sm:px-3 text-right font-mono text-slate-700 whitespace-nowrap">
                                R$ {formatCurrencyBR(item.precoUnitario)}
                              </td>
                              <td className="py-1.5 px-2 sm:py-2 sm:px-3 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                                R$ {formatCurrencyBR(item.subtotal)}
                              </td>
                              <td className="py-1.5 px-2 sm:py-2 sm:px-3 text-center">
                                <button
                                  type="button"
                                  onClick={() => handleUpdateItemQuantity(item.id, -item.quantidade)}
                                  className="text-rose-500 hover:text-rose-700 p-1"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* PASSO 5: FECHAMENTO FINANCEIRO & FORMAS DE PAGAMENTO */}
              <div className="bg-slate-50/70 border border-slate-200 rounded-xl p-2.5 sm:p-3.5">
                <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-slate-500 block mb-2">
                  5. Valores & Forma de Pagamento
                </span>

                {/* Pedido Bonificado (Cortesia) — exclusivo ADMIN / GERENTE */}
                {!isReplenishmentOrder({
                  numeroPedido: editingOrder.numeroPedido || '',
                  observacoes: editingOrder.observacoes
                }) && (canManageBonificado(currentUserRole) || editingOrder.bonificado) && (
                  <div className={`mb-2.5 sm:mb-3 rounded-xl border p-2.5 transition-colors ${
                    editingOrder.bonificado
                      ? 'bg-purple-50/80 border-purple-300'
                      : 'bg-white border-slate-200'
                  }`}>
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <label className={`flex items-center gap-2 text-xs font-bold ${
                        canManageBonificado(currentUserRole) && !isCanceledOrderModal ? 'cursor-pointer' : 'opacity-80'
                      } text-purple-900`}>
                        <input
                          type="checkbox"
                          disabled={!canManageBonificado(currentUserRole) || isCanceledOrderModal}
                          checked={Boolean(editingOrder.bonificado)}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            const items = editingOrder.itens || [];
                            const sub = Number(items.reduce((acc, i) => acc + i.quantidade * i.precoUnitario, 0).toFixed(2));
                            if (checked) {
                              updateDiscountConfig('R$', sub);
                              setEditingOrder({
                                ...editingOrder,
                                bonificado: true,
                                bonificadoMotivo: editingOrder.bonificadoMotivo || 'CORTESIA_VIP',
                                taxaEntrega: 0,
                                desconto: sub,
                                valorSubtotal: sub,
                                valorTotal: 0,
                                statusPagamento: 'PAGO',
                                valorPago: 0,
                              });
                            } else {
                              updateDiscountConfig('R$', 0);
                              const taxa = editingOrder.tipoEntrega === 'DELIVERY' ? (editingOrder.taxaEntrega || 0) : 0;
                              const { subtotal, total } = calculateTotals(items, taxa, 0);
                              setEditingOrder({
                                ...editingOrder,
                                bonificado: false,
                                bonificadoMotivo: undefined,
                                desconto: 0,
                                valorSubtotal: subtotal,
                                valorTotal: total,
                                statusPagamento: 'PENDENTE',
                                valorPago: 0,
                              });
                            }
                          }}
                          className="rounded border-purple-400 text-purple-600 focus:ring-purple-500"
                        />
                        <Gift className="w-3.5 h-3.5 text-purple-700 shrink-0" />
                        <span>Pedido Bonificado (Cortesia)</span>
                      </label>

                      {editingOrder.bonificado && (
                        <div className="flex items-center gap-1.5 min-w-0 sm:w-64">
                          <select
                            disabled={!canManageBonificado(currentUserRole) || isCanceledOrderModal}
                            value={editingOrder.bonificadoMotivo || ''}
                            onChange={(e) =>
                              setEditingOrder({
                                ...editingOrder,
                                bonificadoMotivo: (e.target.value || undefined) as BonificadoMotivo | undefined,
                              })
                            }
                            aria-label="Motivo da Bonificação"
                            className="w-full bg-white border border-purple-300 rounded-lg px-2 py-1.5 text-xs font-semibold text-purple-900 focus:outline-none focus:ring-2 focus:ring-purple-400"
                          >
                            <option value="">Selecione o motivo...</option>
                            {BONIFICADO_MOTIVO_OPTIONS.map(opt => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>
                    {editingOrder.bonificado && (
                      <p className="mt-1.5 text-[11px] text-purple-800 leading-snug">
                        Produtos 100% bonificados (valor comercial preservado no subtotal). Deixe a Taxa de Entrega em R$ 0,00 ou informe um valor se o destinatário pagar apenas o frete.
                      </p>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-2 md:grid-cols-4 gap-2 sm:gap-3 text-xs mb-2.5 sm:mb-3.5">
                  <div className="min-w-0">
                    <label className="font-semibold text-slate-700 block mb-0.5 sm:mb-1 truncate">Subtotal dos Itens</label>
                    <input
                      type="text"
                      disabled
                      value={`R$ ${formatCurrencyBR(editingOrder.valorSubtotal || 0)}`}
                      className="w-full bg-slate-100 border border-slate-300 rounded-lg p-1.5 sm:p-2 font-mono font-bold"
                    />
                  </div>
                  <div className="min-w-0">
                    <label className="font-semibold text-slate-700 block mb-0.5 sm:mb-1 truncate">Taxa de Entrega (R$)</label>
                    <CurrencyInput
                      disabled={isCanceledOrderModal || editingOrder.tipoEntrega === 'RETIRADA'}
                      value={editingOrder.taxaEntrega || 0}
                      onChangeValue={(taxa) => {
                        const items = editingOrder.itens || [];
                        const sub = Number(items.reduce((acc, i) => acc + i.quantidade * i.precoUnitario, 0).toFixed(2));
                        const descAmt = editingOrder.bonificado
                          ? sub
                          : computeDiscountAmount(sub, discountConfigRef.current.type, discountConfigRef.current.value);
                        const { subtotal, total } = calculateTotals(items, taxa, descAmt);
                        setEditingOrder({
                          ...editingOrder,
                          taxaEntrega: taxa,
                          desconto: descAmt,
                          valorSubtotal: subtotal,
                          valorTotal: total,
                          ...(editingOrder.bonificado && total <= 0.009
                            ? { statusPagamento: 'PAGO', valorPago: 0 }
                            : editingOrder.bonificado && total > 0.009 && editingOrder.statusPagamento === 'PAGO' && (editingOrder.valorPago || 0) === 0
                            ? { statusPagamento: 'PENDENTE', valorPago: 0 }
                            : {})
                        });
                      }}
                      className="w-full bg-white border border-slate-300 rounded-lg p-1.5 sm:p-2 font-mono disabled:bg-slate-100"
                    />
                  </div>
                  <div className="min-w-0">
                    <label className="font-semibold text-slate-700 block mb-0.5 sm:mb-1 truncate">Desconto</label>
                    <div className="flex items-center gap-1">
                      <select
                        disabled={isCanceledOrderModal || Boolean(editingOrder.bonificado)}
                        value={discountType}
                        onChange={(e) => {
                          const newType = e.target.value as 'R$' | '%';
                          updateDiscountConfig(newType, discountValue);
                          const items = editingOrder.itens || [];
                          const sub = Number(items.reduce((acc, i) => acc + i.quantidade * i.precoUnitario, 0).toFixed(2));
                          const descAmt = computeDiscountAmount(sub, newType, discountValue);
                          const { subtotal, total } = calculateTotals(items, editingOrder.taxaEntrega || 0, descAmt);
                          setEditingOrder({ ...editingOrder, desconto: descAmt, valorSubtotal: subtotal, valorTotal: total });
                        }}
                        className="bg-white border border-slate-300 rounded-lg px-1.5 sm:px-2 py-1.5 sm:py-2 font-mono font-bold text-slate-700 disabled:bg-slate-100"
                      >
                        <option value="R$">R$</option>
                        <option value="%">%</option>
                      </select>
                      {discountType === 'R$' ? (
                        <CurrencyInput
                          disabled={isCanceledOrderModal || Boolean(editingOrder.bonificado)}
                          value={discountValue}
                          onChangeValue={(val) => {
                            updateDiscountConfig(discountType, val);
                            const items = editingOrder.itens || [];
                            const sub = Number(items.reduce((acc, i) => acc + i.quantidade * i.precoUnitario, 0).toFixed(2));
                            const descAmt = computeDiscountAmount(sub, discountType, val);
                            const { subtotal, total } = calculateTotals(items, editingOrder.taxaEntrega || 0, descAmt);
                            setEditingOrder({ ...editingOrder, desconto: descAmt, valorSubtotal: subtotal, valorTotal: total });
                          }}
                          className="w-full min-w-0 bg-white border border-slate-300 rounded-lg p-1.5 sm:p-2 font-mono text-rose-600 disabled:bg-slate-100"
                        />
                      ) : (
                        <input
                          type="number"
                          min="0"
                          max={100}
                          step={1}
                          disabled={isCanceledOrderModal || Boolean(editingOrder.bonificado)}
                          value={discountValue}
                          onChange={(e) => {
                            const val = Math.max(0, Number(e.target.value));
                            updateDiscountConfig(discountType, val);
                            const items = editingOrder.itens || [];
                            const sub = Number(items.reduce((acc, i) => acc + i.quantidade * i.precoUnitario, 0).toFixed(2));
                            const descAmt = computeDiscountAmount(sub, discountType, val);
                            const { subtotal, total } = calculateTotals(items, editingOrder.taxaEntrega || 0, descAmt);
                            setEditingOrder({ ...editingOrder, desconto: descAmt, valorSubtotal: subtotal, valorTotal: total });
                          }}
                          className="w-full min-w-0 bg-white border border-slate-300 rounded-lg p-1.5 sm:p-2 font-mono text-rose-600 disabled:bg-slate-100"
                        />
                      )}
                    </div>
                    {discountType === '%' && discountValue > 0 && (
                      <span className="text-[10px] font-mono text-rose-600 mt-0.5 block">
                        -R$ {formatCurrencyBR(editingOrder.desconto || 0)}
                      </span>
                    )}
                  </div>
                  <div className="min-w-0">
                    <label className="font-semibold text-slate-700 block mb-0.5 sm:mb-1 truncate">TOTAL A PAGAR (R$)</label>
                    <input
                      type="text"
                      disabled
                      value={`R$ ${formatCurrencyBR(editingOrder.valorTotal || 0)}`}
                      className={`w-full rounded-lg p-1.5 sm:p-2 font-mono font-bold text-xs sm:text-sm border ${
                        editingOrder.bonificado && (editingOrder.valorTotal || 0) <= 0.009
                          ? 'bg-purple-50 border-purple-300 text-purple-900'
                          : 'bg-emerald-50 border-emerald-300 text-emerald-900'
                      }`}
                    />
                  </div>
                </div>

                {/* FORMAS DE PAGAMENTO: PIX, DÉBITO, CRÉDITO, DINHEIRO (oculto em Pedido Especial de Reposição e Bonificado R$ 0,00) */}
                {isReplenishmentOrder({
                  numeroPedido: editingOrder.numeroPedido || '',
                  observacoes: editingOrder.observacoes
                }) ? (
                  <div className="p-2.5 sm:p-3 rounded-xl bg-sky-50 border border-sky-200 text-xs text-sky-900 font-medium">
                    Pedido Especial de Reposição — transferência interna sem forma de pagamento.
                  </div>
                ) : editingOrder.bonificado && (editingOrder.valorTotal || 0) <= 0.009 ? (
                  <div className="p-2.5 sm:p-3 rounded-xl bg-purple-50 border border-purple-200 text-xs text-purple-900 font-semibold flex items-center gap-2">
                    <Gift className="w-4 h-4 text-purple-700 shrink-0" />
                    <span>Cortesia • Sem cobrança — será conciliado automaticamente no Financeiro (NF Dispensada).</span>
                  </div>
                ) : (
                <div className="space-y-1.5 sm:space-y-2.5">
                  <label className="font-semibold text-slate-800 text-xs block">
                    Forma de Pagamento (Obrigatório):
                  </label>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-1.5 sm:gap-2">
                    {[
                      { id: 'pix', label: 'PIX Instantâneo' },
                      { id: 'debito', label: 'Cartão de Débito' },
                      { id: 'credito', label: 'Cartão de Crédito' },
                      { id: 'dinheiro', label: 'Dinheiro (Espécie)' }
                    ].map(p => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setEditingOrder({ ...editingOrder, formaPagamento: p.id as PaymentMethod })}
                        className={`py-1.5 px-2 sm:p-2.5 rounded-lg sm:rounded-xl border text-xs font-semibold text-center transition-all ${
                          editingOrder.formaPagamento === p.id
                            ? 'bg-brand-600 text-white border-brand-600 shadow-sm'
                            : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>

                  {editingOrder.formaPagamento === 'dinheiro' && (
                    <div className="pt-1 sm:pt-2">
                      <label className="text-xs font-semibold text-slate-700 block mb-0.5 sm:mb-1">
                        Precisa de Troco para quanto? (R$)
                      </label>
                      <CurrencyInput
                        allowEmpty
                        disabled={isCanceledOrderModal}
                        placeholder="Ex: 100,00"
                        value={editingOrder.trocoPara}
                        onChangeValue={(val) => setEditingOrder({ ...editingOrder, trocoPara: val > 0 ? val : undefined })}
                        className="w-full sm:w-48 bg-white border border-slate-300 rounded-lg p-1.5 sm:p-2 font-mono text-xs"
                      />
                    </div>
                  )}

                  {/* Status do Pagamento: Pendente / Sinal 50% / Pago */}
                  <div className="pt-2 border-t border-slate-200/80 space-y-2">
                    <label className="font-semibold text-slate-800 text-xs block">
                      Situação do Pagamento:
                    </label>
                    <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
                      {(['PENDENTE', 'SINAL', 'PAGO'] as PaymentStatus[]).map(st => {
                        const active = getEffectivePaymentStatus(editingOrder) === st;
                        return (
                          <button
                            key={st}
                            type="button"
                            onClick={() => {
                              const total = editingOrder.valorTotal || 0;
                              setEditingOrder({
                                ...editingOrder,
                                statusPagamento: st,
                                valorPago:
                                  st === 'PAGO'
                                    ? total
                                    : st === 'SINAL'
                                    ? Number((total / 2).toFixed(2))
                                    : 0,
                              });
                            }}
                            className={`py-1.5 px-2 rounded-lg border text-xs font-semibold text-center transition-all cursor-pointer ${
                              active
                                ? st === 'PAGO'
                                  ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                                  : st === 'SINAL'
                                  ? 'bg-sky-600 text-white border-sky-600 shadow-sm'
                                  : 'bg-amber-500 text-white border-amber-500 shadow-sm'
                                : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            {PAYMENT_STATUS_LABELS[st]}
                          </button>
                        );
                      })}
                    </div>

                    {getEffectivePaymentStatus(editingOrder) === 'SINAL' && (
                      <div className="grid grid-cols-2 gap-2 sm:gap-3 pt-1">
                        <div>
                          <label className="text-[11px] font-semibold text-slate-700 block mb-0.5">
                            Valor do Sinal Pago (R$)
                          </label>
                          <CurrencyInput
                            allowEmpty
                            disabled={isCanceledOrderModal}
                            value={getOrderPaidAmount(editingOrder)}
                            onChangeValue={(val) => {
                              const total = editingOrder.valorTotal || 0;
                              const clamped = Math.min(total, Math.max(0, val));
                              setEditingOrder({
                                ...editingOrder,
                                statusPagamento: 'SINAL',
                                valorPago: clamped,
                              });
                            }}
                            className="w-full bg-white border border-slate-300 rounded-lg p-1.5 sm:p-2 font-mono text-xs font-bold text-sky-800"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-semibold text-slate-700 block mb-0.5">
                            Restante a Cobrar (R$)
                          </label>
                          <input
                            type="text"
                            disabled
                            value={`R$ ${formatCurrencyBR(getOrderRemainingAmount(editingOrder))}`}
                            className="w-full bg-amber-50 border border-amber-200 text-amber-900 rounded-lg p-1.5 sm:p-2 font-mono text-xs font-bold"
                          />
                        </div>
                      </div>
                    )}

                    {getEffectivePaymentStatus(editingOrder) === 'PAGO' && (
                      <p className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5">
                        Pagamento integral confirmado — nada a cobrar na entrega.
                      </p>
                    )}
                  </div>
                </div>
                )}
              </div>

              {/* PASSO 6: OBSERVAÇÕES */}
              <div>
                <label className="font-semibold text-slate-700 text-xs block mb-0.5 sm:mb-1">
                  Observações Adicionais (Restrições, bilhete presente, ponto de referência...)
                </label>
                <textarea
                  rows={2}
                  placeholder="Ex: Embalagem para presente, sem nozes, tocar interfone..."
                  value={editingOrder.observacoes || ''}
                  onChange={(e) => setEditingOrder({ ...editingOrder, observacoes: e.target.value })}
                  className="w-full bg-white border border-slate-300 rounded-lg p-1.5 sm:p-2 text-xs"
                />
              </div>
              </fieldset>
            </div>

            {/* Modal Footer Actions */}
            <div className="px-3 sm:px-6 py-2 sm:py-3.5 bg-[#f8f9ff] border-t border-slate-200 flex flex-wrap items-center justify-between gap-1.5 sm:gap-2">
              <button
                type="button"
                disabled={isCanceledOrderModal}
                onClick={() => handleCopySummary(editingOrder)}
                className="flex items-center justify-center gap-1.5 px-3 sm:px-4 py-1.5 sm:py-2.5 text-xs font-bold text-emerald-800 bg-emerald-100 hover:bg-emerald-200 rounded-xl transition-colors border border-emerald-300 whitespace-nowrap w-full sm:w-auto disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-emerald-100"
              >
                {copyFeedback ? <Check className="w-4 h-4 text-emerald-700 shrink-0" /> : <Copy className="w-4 h-4 text-emerald-700 shrink-0" />}
                <span>{copyFeedback ? 'Resumo Copiado!' : 'Copiar Resumo WhatsApp'}</span>
              </button>

              <div className="flex items-center justify-end gap-1.5 sm:gap-2 w-full sm:w-auto">
                {editingOrder.id &&
                  onDeleteOrder &&
                  (isDeletableOrderStatus(orders.find(o => o.id === editingOrder.id)?.status) ||
                    editingOrder.status === 'CANCELADO') && (
                    <button
                      type="button"
                      onClick={() => {
                        const target = orders.find(o => o.id === editingOrder.id);
                        if (target && (isDeletableOrderStatus(target.status) || editingOrder.status === 'CANCELADO')) {
                          setOrderToDelete({
                            ...target,
                            status: editingOrder.status === 'CANCELADO' ? 'CANCELADO' : target.status
                          });
                        }
                      }}
                      className="flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 sm:py-2 text-xs font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Excluir Pedido</span>
                    </button>
                  )}
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-3 sm:px-4 py-1.5 sm:py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg whitespace-nowrap"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => handleSave()}
                  className="px-4 sm:px-6 py-1.5 sm:py-2.5 text-xs font-bold text-white bg-brand-600 hover:bg-brand-700 rounded-xl transition-all shadow-sm whitespace-nowrap"
                >
                  Salvar Pedido
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* WHATSAPP AI IMPORT MODAL */}
      <WhatsAppImportModal
        isOpen={isWhatsAppModalOpen}
        onClose={() => setIsWhatsAppModalOpen(false)}
        products={products}
        units={units}
        onOrderParsed={handleWhatsAppOrderParsed}
      />

      {/* PASSWORD CONFIRMATION MODAL FOR ENTREGUE STATUS CHANGE */}
      {(pendingStatusChange || pendingQuickPinChange) && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-[60] p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (verifyingStatusPin) return;
              setVerifyingStatusPin(true);
              try {
                const isValid = onVerifyPin ? await onVerifyPin(statusAuthPin.trim()) : false;
                if (!isValid) {
                  setStatusAuthError('Senha incorreta. Informe a senha do usuário para alterar um pedido já Entregue.');
                  return;
                }
                if (pendingQuickPinChange) {
                  if (pendingQuickPinChange.nextStatus === 'CANCELADO') {
                    setPendingCancelTarget({ mode: 'quick', order: pendingQuickPinChange.order });
                  } else {
                    onSaveOrder({
                      ...pendingQuickPinChange.order,
                      status: pendingQuickPinChange.nextStatus,
                      motivoCancelamento: undefined
                    });
                  }
                  setPendingQuickPinChange(null);
                } else if (pendingStatusChange) {
                  if (pendingStatusChange === 'CANCELADO') {
                    setPendingCancelTarget({ mode: 'modal' });
                  } else {
                    setEditingOrder({
                      ...editingOrder,
                      status: pendingStatusChange,
                      motivoCancelamento: undefined
                    });
                  }
                  setPendingStatusChange(null);
                }
                setStatusAuthPin('');
                setStatusAuthError('');
              } catch {
                setStatusAuthError('Não foi possível validar a senha agora. Tente novamente.');
              } finally {
                setVerifyingStatusPin(false);
              }
            }}
            className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6 border border-slate-200 space-y-4"
          >
            <div>
              <h3 className="text-sm font-bold text-slate-900">Confirmação de Senha Necessária</h3>
              <p className="text-xs text-slate-500 mt-1">
                {pendingQuickPinChange ? (
                  <>
                    O pedido <strong className="font-mono text-slate-900">{pendingQuickPinChange.order.numeroPedido}</strong> já está com status <strong>ENTREGUE</strong>. Digite sua senha de usuário para alterar o status para <strong>{pendingQuickPinChange.nextStatus.replace('_', ' ')}</strong>.
                  </>
                ) : (
                  <>
                    Este pedido já está com status <strong>ENTREGUE</strong>. Digite sua senha de usuário para alterar o status para <strong>{(pendingStatusChange || '').replace('_', ' ')}</strong>.
                  </>
                )}
              </p>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Senha do Usuário</label>
              <input
                type="password"
                inputMode="numeric"
                autoFocus
                required
                value={statusAuthPin}
                onChange={(e) => {
                  setStatusAuthPin(e.target.value);
                  setStatusAuthError('');
                }}
                placeholder="Digite sua senha de 8 dígitos"
                className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs font-mono focus:outline-none focus:border-brand-500"
              />
              {statusAuthError && (
                <p className="text-[11px] text-rose-600 font-semibold mt-1">{statusAuthError}</p>
              )}
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setPendingStatusChange(null);
                  setPendingQuickPinChange(null);
                  setStatusAuthPin('');
                  setStatusAuthError('');
                }}
                className="px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={verifyingStatusPin}
                className="px-4 py-1.5 text-xs font-bold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60 rounded-lg"
              >
                {verifyingStatusPin ? 'Validando...' : 'Confirmar Alteração'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* STATUS CHANGE CONFIRMATION MODAL (QUICK TABLE/CARD OR MODAL) */}
      {(pendingQuickStatusConfirm || pendingModalStatusConfirm) && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center z-[60] p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6 border border-slate-200 space-y-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Confirmar Alteração de Status</h3>
              <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                {pendingQuickStatusConfirm ? (
                  <>
                    Deseja alterar o status do pedido{' '}
                    <strong className="font-mono text-slate-900">{pendingQuickStatusConfirm.order.numeroPedido}</strong> de{' '}
                    <strong>{pendingQuickStatusConfirm.order.status.replace('_', ' ')}</strong> para{' '}
                    <strong>{pendingQuickStatusConfirm.nextStatus.replace('_', ' ')}</strong>?
                  </>
                ) : (
                  <>
                    Deseja alterar o status do pedido de{' '}
                    <strong>{(editingOrder.status || 'PENDENTE').replace('_', ' ')}</strong> para{' '}
                    <strong>{(pendingModalStatusConfirm || 'PENDENTE').replace('_', ' ')}</strong>?
                  </>
                )}
              </p>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setPendingQuickStatusConfirm(null);
                  setPendingModalStatusConfirm(null);
                }}
                className="px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  if (pendingQuickStatusConfirm) {
                    onSaveOrder({
                      ...pendingQuickStatusConfirm.order,
                      status: pendingQuickStatusConfirm.nextStatus,
                      motivoCancelamento: undefined
                    });
                    setPendingQuickStatusConfirm(null);
                  } else if (pendingModalStatusConfirm) {
                    setEditingOrder({
                      ...editingOrder,
                      status: pendingModalStatusConfirm,
                      motivoCancelamento: undefined
                    });
                    setPendingModalStatusConfirm(null);
                  }
                }}
                className="px-4 py-1.5 text-xs font-bold text-white bg-brand-600 hover:bg-brand-700 rounded-lg cursor-pointer"
              >
                Confirmar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CANCEL ORDER JUSTIFICATION MODAL */}
      <CancelOrderReasonModal
        isOpen={Boolean(pendingCancelTarget)}
        orderNumber={
          pendingCancelTarget?.mode === 'quick'
            ? pendingCancelTarget.order.numeroPedido
            : editingOrder.numeroPedido
        }
        customerName={
          pendingCancelTarget?.mode === 'quick'
            ? pendingCancelTarget.order.clienteNome
            : editingOrder.clienteNome
        }
        initialReason={
          pendingCancelTarget?.mode === 'quick'
            ? pendingCancelTarget.order.motivoCancelamento
            : editingOrder.motivoCancelamento
        }
        onCancel={() => setPendingCancelTarget(null)}
        onConfirm={(reason) => {
          const target = pendingCancelTarget;
          setPendingCancelTarget(null);
          if (!target) return;
          if (target.mode === 'quick') {
            onSaveOrder({
              ...target.order,
              status: 'CANCELADO',
              motivoCancelamento: reason
            });
          } else if (target.mode === 'modal') {
            setEditingOrder(prev => ({
              ...prev,
              status: 'CANCELADO',
              motivoCancelamento: reason
            }));
          } else if (target.mode === 'modal_save') {
            setEditingOrder(prev => ({
              ...prev,
              status: 'CANCELADO',
              motivoCancelamento: reason
            }));
            handleSave(reason);
          }
        }}
      />

      {/* Retroactive Order/Delivery Date Confirmation Modal */}
      {pendingRetroactiveSave && (
        <div
          onClick={() => setPendingRetroactiveSave(null)}
          className="fixed inset-0 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center z-[70] p-3 sm:p-4"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-md w-full p-4 sm:p-5 space-y-3.5"
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-100 border border-amber-300 text-amber-700 flex items-center justify-center shrink-0">
                <AlertCircle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Confirmar Registro com Data Retroativa
                </h3>
                <p className="text-xs text-slate-600 mt-1">
                  Você está salvando o pedido{' '}
                  <strong className="font-mono text-slate-900">
                    {pendingRetroactiveSave.order.numeroPedido}
                  </strong>{' '}
                  com data no passado. Confira os dados abaixo antes de confirmar:
                </p>
              </div>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-600">Data do Pedido:</span>
                <span className="inline-flex items-center gap-1.5 font-mono font-bold text-slate-900">
                  <span>{formatDateKeyBR(pendingRetroactiveSave.orderDateKey)}</span>
                  {pendingRetroactiveSave.isOrderDatePast && (
                    <span className="px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300 text-[10px] font-sans font-semibold">
                      Retroativa
                    </span>
                  )}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-600">
                  Data da {pendingRetroactiveSave.order.tipoEntrega === 'RETIRADA' ? 'Retirada' : 'Entrega'}:
                </span>
                <span className="inline-flex items-center gap-1.5 font-mono font-bold text-slate-900">
                  <span>{formatDateKeyBR(pendingRetroactiveSave.deliveryDateKey)}</span>
                  {pendingRetroactiveSave.isDeliveryDatePast && (
                    <span className="px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300 text-[10px] font-sans font-semibold">
                      Retroativa
                    </span>
                  )}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-600">Status do Pedido:</span>
                <span className="font-semibold text-slate-900">
                  {pendingRetroactiveSave.order.status.replace('_', ' ')}
                </span>
              </div>
            </div>

            {pendingRetroactiveSave.isOrderAfterDelivery && (
              <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl px-3 py-2 text-[11px] font-semibold">
                Atenção: a Data do Pedido é posterior à Data da{' '}
                {pendingRetroactiveSave.order.tipoEntrega === 'RETIRADA' ? 'Retirada' : 'Entrega'}.
              </div>
            )}

            {pendingRetroactiveSave.isDeliveryDatePast &&
              pendingRetroactiveSave.order.status !== 'ENTREGUE' &&
              pendingRetroactiveSave.order.status !== 'CANCELADO' && (
                <div className="bg-blue-50 border border-blue-200 text-blue-900 rounded-xl px-3 py-2 text-[11px] leading-relaxed">
                  Dica: pedidos retroativos em status aberto entram na reserva de estoque e no
                  contador de Produção. Se já foi concluído, considere salvar com status{' '}
                  <strong>ENTREGUE</strong>.
                </div>
              )}

            <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-3 space-y-2 text-[11px]">
              <label className="flex items-start gap-2 cursor-pointer text-slate-800">
                <input
                  type="checkbox"
                  checked={skipStockMovement}
                  onChange={(e) => {
                    retroactiveOptionsTouchedRef.current.stock = true;
                    setSkipStockMovement(e.target.checked);
                  }}
                  className="mt-0.5 rounded text-amber-600 focus:ring-amber-500"
                />
                <span>
                  <strong className="block font-semibold">
                    Não baixar / movimentar estoque ao salvar
                  </strong>
                  <span className="text-slate-600">
                    Recomendado para pedidos passados já entregues cujo estoque físico atual já foi ajustado.
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-2 cursor-pointer text-slate-800">
                <input
                  type="checkbox"
                  checked={skipWhatsAppNotification}
                  onChange={(e) => {
                    retroactiveOptionsTouchedRef.current.whatsapp = true;
                    setSkipWhatsAppNotification(e.target.checked);
                  }}
                  className="mt-0.5 rounded text-amber-600 focus:ring-amber-500"
                />
                <span>
                  <strong className="block font-semibold">
                    Não notificar cliente no WhatsApp
                  </strong>
                  <span className="text-slate-600">
                    Evita disparo de mensagem retroativa ao cliente.
                  </span>
                </span>
              </label>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPendingRetroactiveSave(null)}
                className="px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
              >
                Voltar e Revisar
              </button>
              <button
                type="button"
                onClick={() =>
                  commitOrderSave(pendingRetroactiveSave.order, {
                    skipStockMovement,
                    skipWhatsAppNotification,
                  })
                }
                className="px-4 py-2 text-xs font-bold text-white bg-amber-600 hover:bg-amber-700 rounded-xl cursor-pointer shadow-xs"
              >
                Confirmar e Salvar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Pending Order Confirmation Modal */}
      {orderToDelete && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center z-[70] p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-sm w-full p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Excluir Pedido {orderToDelete.status === 'CANCELADO' ? 'Cancelado' : 'Pendente'} {orderToDelete.numeroPedido}?
                </h3>
                <p className="text-xs text-slate-600 mt-1">
                  Apenas pedidos com status <strong>PENDENTE</strong> ou <strong>CANCELADO</strong> podem ser excluídos. Essa ação removerá permanentemente o pedido de{' '}
                  <strong>{orderToDelete.clienteNome}</strong>.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setOrderToDelete(null)}
                className="px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  if (isDeletableOrderStatus(orderToDelete.status)) {
                    const savedOrder = orders.find(o => o.id === orderToDelete.id);
                    const needsCancelFirst = Boolean(
                      savedOrder &&
                        !isDeletableOrderStatus(savedOrder.status) &&
                        orderToDelete.status === 'CANCELADO'
                    );
                    onDeleteOrder?.(orderToDelete.id, needsCancelFirst);
                    if (editingOrder.id === orderToDelete.id) {
                      setIsModalOpen(false);
                    }
                  }
                  setOrderToDelete(null);
                }}
                className="px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-xl cursor-pointer shadow-xs"
              >
                Excluir Pedido
              </button>
            </div>
          </div>
        </div>
      )}
      <PedidosReportModal
        isOpen={isExportReportModalOpen}
        onClose={() => setIsExportReportModalOpen(false)}
        orders={orders}
        filteredOrders={filteredOrders}
        products={products}
        units={units}
        activeUnitId={activeUnitId}
        statusFilter={statusFilter}
        searchTerm={[
          orderNumberFilter.trim() ? `Nº: ${orderNumberFilter.trim()}` : '',
          searchTerm.trim(),
        ]
          .filter(Boolean)
          .join(' • ')}
      />
    </div>
  );
};
