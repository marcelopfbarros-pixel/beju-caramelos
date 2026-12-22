import React, { useState, useMemo, useEffect } from 'react';
import { normalizeSearchText } from '../utils/textSearch';
import { Order, OrderStatus, Product, StoreUnit, Customer, StockItem } from '../types';
import { ORDER_CARD_STATUS_STYLES, isReplenishmentOrder } from '../utils/orderStatusStyles';
import { formatDeliveryTimeRange } from '../utils/deliveryTimeRange';
import {
  PAYMENT_STATUS_BADGE_CLASSES,
  PAYMENT_STATUS_LABELS,
  getEffectivePaymentStatus,
  getOrderPaidAmount,
  getOrderRemainingAmount,
} from '../utils/paymentStatus';
import { Printer, Clock, MapPin, Phone, CheckCircle, Tag, Layers, MessageSquare, ChevronDown, ChevronRight, X, Download, Calendar, Filter, RotateCcw, ExternalLink, Lock, Store, Eye, EyeOff } from 'lucide-react';
import { ViewModeToggle } from '../components/ViewModeToggle';
import { PrintReportHeader } from '../components/PrintReportHeader';
import { HybridFilterSort } from '../components/HybridFilterSort';
import { ColumnFilterSortHeader } from '../components/ColumnFilterSortHeader';
import { SearchInput } from '../components/SearchInput';
import { EntregasReportModal } from '../components/EntregasReportModal';
import { formatCurrencyBR } from '../components/CurrencyInput';
import { useExpandedGroups } from '../hooks/useExpandedGroups';
import { resolveOrderRegion } from '../utils/orderRegion';
import { resolveOrderBillingUnitId } from '../utils/faturamentoReportData';
import {
  formatStatusNotificationMessage,
  dispatchWhatsAppMessage,
  openWhatsAppUrl,
  normalizePhoneForWhatsApp
} from '../services/whatsappAutomationService';

interface EntregasScreenProps {
  orders: Order[];
  products: Product[];
  units: StoreUnit[];
  stock?: StockItem[];
  customers?: Customer[];
  selectedDeliveryIds?: string[];
  onChangeSelectedDeliveryIds?: (ids: string[]) => void;
  onOpenRouteTool?: () => void;
  onUpdateOrderStatus: (orderId: string, status: any) => void;
  onOpenOrderInPedidos?: (order: Order, openEditModal?: boolean) => void;
  onOpenCustomerInClientes?: (order: Order) => void;
  onVerifyPin?: (pin: string) => Promise<boolean> | boolean;
}

type KanbanColumnKey = 'RETIRADA' | 'ENTREGA' | 'EM_ROTA' | 'ENTREGUE' | 'CANCELADO';

const KANBAN_COLUMN_CONFIG: Array<{
  key: KanbanColumnKey;
  targetStatus: OrderStatus;
  title: string;
  dotClass: string;
  headerClass: string;
  badgeClass: string;
  dropRingClass: string;
}> = [
  {
    key: 'RETIRADA',
    targetStatus: 'PRONTO',
    title: 'Retirada',
    dotClass: 'bg-teal-500',
    headerClass: 'bg-teal-50 border-teal-200 text-teal-900',
    badgeClass: 'bg-teal-100 text-teal-800 border-teal-300',
    dropRingClass: 'ring-2 ring-teal-400 bg-teal-50/40',
  },
  {
    key: 'ENTREGA',
    targetStatus: 'PRONTO',
    title: 'Entrega',
    dotClass: 'bg-purple-500',
    headerClass: 'bg-purple-50 border-purple-200 text-purple-900',
    badgeClass: 'bg-purple-100 text-purple-800 border-purple-300',
    dropRingClass: 'ring-2 ring-purple-400 bg-purple-50/40',
  },
  {
    key: 'EM_ROTA',
    targetStatus: 'EM_ROTA',
    title: 'Em Rota',
    dotClass: 'bg-sky-500',
    headerClass: 'bg-sky-50 border-sky-200 text-sky-900',
    badgeClass: 'bg-sky-100 text-sky-800 border-sky-300',
    dropRingClass: 'ring-2 ring-sky-400 bg-sky-50/40',
  },
  {
    key: 'ENTREGUE',
    targetStatus: 'ENTREGUE',
    title: 'Entregue',
    dotClass: 'bg-emerald-500',
    headerClass: 'bg-emerald-50 border-emerald-200 text-emerald-900',
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-300',
    dropRingClass: 'ring-2 ring-emerald-400 bg-emerald-50/40',
  },
  {
    key: 'CANCELADO',
    targetStatus: 'CANCELADO',
    title: 'Cancelado',
    dotClass: 'bg-rose-500',
    headerClass: 'bg-rose-50 border-rose-200 text-rose-900',
    badgeClass: 'bg-rose-100 text-rose-800 border-rose-300',
    dropRingClass: 'ring-2 ring-rose-400 bg-rose-50/40',
  },
];

function getKanbanColumnForOrder(order: Order): KanbanColumnKey {
  if (order.status === 'PRONTO') {
    return order.tipoEntrega === 'RETIRADA' ? 'RETIRADA' : 'ENTREGA';
  }
  if (order.status === 'EM_ROTA') return 'EM_ROTA';
  if (order.status === 'ENTREGUE') return 'ENTREGUE';
  return 'CANCELADO';
}

function canDropOrderOnKanbanColumn(order: Order, targetCol: KanbanColumnKey): boolean {
  if (getKanbanColumnForOrder(order) === targetCol) return false;
  if (order.tipoEntrega === 'RETIRADA') {
    return targetCol === 'RETIRADA' || targetCol === 'ENTREGUE' || targetCol === 'CANCELADO';
  }
  return targetCol !== 'RETIRADA';
}

function formatKanbanStatusLabel(order: Order, status: OrderStatus): string {
  if (status === 'PRONTO') {
    return order.tipoEntrega === 'RETIRADA' ? 'Retirada' : 'Entrega';
  }
  if (status === 'EM_ROTA') return 'Em Rota';
  if (status === 'ENTREGUE') return 'Entregue';
  if (status === 'CANCELADO') return 'Cancelado';
  return status.replace('_', ' ');
}

function resolveUnitCityState(unit?: StoreUnit, rawAddr = ''): { city: string; state: string } {
  const phoneDigits = (unit?.telefone || '').replace(/\D/g, '');
  const lowerAddr = rawAddr.toLowerCase();
  const lowerCity = (unit?.cidade || '').trim().toLowerCase();
  const isBahiaPhone =
    phoneDigits.startsWith('5571') ||
    (phoneDigits.length >= 10 && phoneDigits.slice(0, 2) === '71');
  const isSalvadorHint =
    isBahiaPhone ||
    lowerCity === 'salvador' ||
    lowerAddr.includes('salvador') ||
    lowerAddr.includes('horto florestal') ||
    lowerAddr.includes('barro vermelho') ||
    lowerAddr.includes('shopping paralela') ||
    lowerAddr.includes('luís viana') ||
    lowerAddr.includes('luis viana') ||
    lowerAddr.includes('waldemar falcão') ||
    lowerAddr.includes('waldemar falcao');
  if (isSalvadorHint) return { city: 'Salvador', state: 'BA' };
  if (lowerCity === 'lauro de freitas' || lowerAddr.includes('lauro de freitas')) {
    return { city: 'Lauro de Freitas', state: 'BA' };
  }
  if (lowerCity && lowerCity !== 'são paulo' && lowerCity !== 'sao paulo') {
    return { city: unit!.cidade.trim(), state: 'BA' };
  }
  return { city: unit?.cidade?.trim() || 'Salvador', state: lowerCity.includes('paulo') ? 'SP' : 'BA' };
}

function formatGeocodableAddress(rawAddress: string, unit?: StoreUnit, explicitCep?: string): string {
  const { city, state } = resolveUnitCityState(unit, rawAddress);
  if (!rawAddress || !rawAddress.trim()) {
    return explicitCep ? `${explicitCep}, ${city}, ${state}, Brasil` : `${city}, ${state}, Brasil`;
  }
  let cleaned = rawAddress.replace(/Rua dos Padeiros,\s*500\s*-\s*Galp[aã]o\s*3/i, 'Av. Marquês de São Vicente, 500');
  cleaned = cleaned
    .replace(/\bn[º°]\.?\s*/gi, '')
    .replace(
      /\s*-\s*(loja|sala|apto\.?|apartamento|ap\.?|bloco|bl\.?|galp[aã]o|andar|conjunto|cj\.?|box|quiosque)\s+[a-z0-9-]+\b/gi,
      ''
    )
    .replace(/\s{2,}/g, ' ');
  const complementRegex =
    /^\s*(loja|sala|apto\.?|apartamento|ap\.?|bloco|bl\.?|galp[aã]o|andar|conjunto|cj\.?|casa|lote|quadra|box|quiosque|edif[ií]cio|edf\.?|ed\.?|condom[ií]nio|cond\.?|torre)\b/i;
  const parts = cleaned
    .split(',')
    .map(p => p.trim())
    .filter(p => p.length > 0 && !complementRegex.test(p));
  const baseAddress = parts.join(', ');
  const lowerBase = baseAddress.toLowerCase();
  const cepSuffix = explicitCep?.trim() ? `, ${explicitCep.trim()}` : '';
  if (lowerBase.includes(city.toLowerCase())) {
    return `${baseAddress}, ${state}${cepSuffix}, Brasil`;
  }
  return `${baseAddress}, ${city} - ${state}${cepSuffix}, Brasil`;
}

function encodeMapsUrlParam(value: string): string {
  return encodeURIComponent(value.replace(/\|/g, ' ').replace(/\s+/g, ' ').trim())
    .replace(/[!'()*]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)
    .replace(/%20/g, '+');
}

function getLocalDateKey(isoDate: string): string {
  const d = new Date(isoDate);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export const EntregasScreen: React.FC<EntregasScreenProps> = ({
  orders,
  products,
  units,
  stock = [],
  customers = [],
  selectedDeliveryIds = [],
  onChangeSelectedDeliveryIds,
  onOpenRouteTool,
  onUpdateOrderStatus,
  onOpenOrderInPedidos,
  onOpenCustomerInClientes,
  onVerifyPin,
}) => {
  const toggleRouteDelivery = (orderId: string) => {
    if (!onChangeSelectedDeliveryIds) return;
    if (selectedDeliveryIds.includes(orderId)) {
      onChangeSelectedDeliveryIds(selectedDeliveryIds.filter(id => id !== orderId));
    } else {
      onChangeSelectedDeliveryIds([...selectedDeliveryIds, orderId]);
    }
  };

  const toggleSelectColumnOrders = (columnOrders: Order[]) => {
    if (!onChangeSelectedDeliveryIds || columnOrders.length === 0) return;
    const colIds = columnOrders.map(o => o.id);
    const allSelected = colIds.every(id => selectedDeliveryIds.includes(id));
    if (allSelected) {
      onChangeSelectedDeliveryIds(selectedDeliveryIds.filter(id => !colIds.includes(id)));
    } else {
      onChangeSelectedDeliveryIds(Array.from(new Set([...selectedDeliveryIds, ...colIds])));
    }
  };
  const [selectedOrderForPrint, setSelectedOrderForPrint] = useState<Order | null>(null);
  const [batchLabelsOrders, setBatchLabelsOrders] = useState<Order[] | null>(null);
  const [isBatchLabelsChoiceOpen, setIsBatchLabelsChoiceOpen] = useState(false);
  const [pendingStatusConfirm, setPendingStatusConfirm] = useState<{
    order: Order;
    nextStatus: OrderStatus;
  } | null>(null);
  const [confirmPin, setConfirmPin] = useState('');
  const [confirmPinError, setConfirmPinError] = useState<string | null>(null);
  const [isVerifyingPin, setIsVerifyingPin] = useState(false);
  const [draggedOrderId, setDraggedOrderId] = useState<string | null>(null);
  const [dragOverStage, setDragOverStage] = useState<KanbanColumnKey | null>(null);
  const [showCancelledKanban, setShowCancelledKanban] = useState<boolean>(false);
  const [printMode, setPrintMode] = useState<'receipt' | 'label' | 'batch_labels' | 'report'>('receipt');
  const [labelFormat, setLabelFormat] = useState<'A4361' | '6181'>('A4361');
  const [labelColorMode, setLabelColorMode] = useState<'COLOR' | 'BW'>('COLOR');
  const [dateFilterMode, setDateFilterMode] = useState<'TODAS' | 'ATRASADOS' | 'HOJE' | 'AMANHA' | 'PROXIMOS_7_DIAS' | 'DATA'>('TODAS');
  const [kanbanDateFilterMode, setKanbanDateFilterMode] = useState<'TODAS' | 'ATRASADOS' | 'HOJE' | 'AMANHA' | 'PROXIMOS_7_DIAS' | 'DATA'>('HOJE');
  const [destinationUnitFilter, setDestinationUnitFilter] = useState<string>('TODAS');
  const [statusFilter, setStatusFilter] = useState<'SEM_ENTREGUES' | 'SO_ENTREGUES' | 'SO_CANCELADOS' | 'SEM_FILTRO'>('SEM_ENTREGUES');
  const [sortBy, setSortBy] = useState<
    | 'ENTREGA_ASC'
    | 'ENTREGA_DESC'
    | 'VALOR_DESC'
    | 'VALOR_ASC'
    | 'CLIENTE_ASC'
    | 'CLIENTE_DESC'
    | 'PEDIDO_ASC'
    | 'PEDIDO_DESC'
    | 'ENDERECO_ASC'
    | 'ENDERECO_DESC'
    | 'STATUS_ASC'
    | 'STATUS_DESC'
  >('ENTREGA_ASC');
  const [searchTerm, setSearchTerm] = useState('');
  const [customDate, setCustomDate] = useState<string>(getLocalDateKey(new Date().toISOString()));
  const [kanbanCustomDate, setKanbanCustomDate] = useState<string>(getLocalDateKey(new Date().toISOString()));
  const [viewMode, setViewMode] = useState<'CARDS' | 'TABLE' | 'KANBAN'>('KANBAN');
  const [groupBy, setGroupBy] = useState<'LOJA_DATA_TURNO' | 'LOJA' | 'REGIAO' | 'STATUS' | 'NENHUM'>('LOJA_DATA_TURNO');
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const { isGroupExpanded, toggleGroup } = useExpandedGroups(groupBy);

  const getDeliveryDetail = (order: Order) => {
    if (order.detalheEntrega) return order.detalheEntrega;
    const customer = customers.find(
      c => c.telefone === order.clienteTelefone || c.nome.toLowerCase() === order.clienteNome.toLowerCase()
    );
    return customer?.detalheEntrega || '';
  };

  const todayKey = useMemo(() => getLocalDateKey(new Date().toISOString()), []);
  const tomorrowKey = useMemo(() => {
    const t = new Date();
    t.setDate(t.getDate() + 1);
    return getLocalDateKey(t.toISOString());
  }, []);
  const next7DaysEndKey = useMemo(() => {
    const t = new Date();
    t.setDate(t.getDate() + 6);
    return getLocalDateKey(t.toISOString());
  }, []);

  const ALLOWED_DELIVERY_STATUSES: OrderStatus[] = ['PRONTO', 'EM_ROTA', 'ENTREGUE', 'CANCELADO'];

  const deliveryOrders = orders.filter(
    o =>
      o.tipoEntrega === 'DELIVERY' &&
      ALLOWED_DELIVERY_STATUSES.includes(o.status)
  );

  const matchesDateAndSearch = (
    o: Order,
    activeDateMode: typeof dateFilterMode,
    activeCustomDate: string
  ) => {
    if (destinationUnitFilter !== 'TODAS') {
      const destUnitId = resolveOrderBillingUnitId(o);
      if (destUnitId !== destinationUnitFilter) return false;
    }
    const orderDate = getLocalDateKey(o.dataHoraEntrega);
    if (activeDateMode === 'ATRASADOS') {
      if (o.status === 'ENTREGUE' || o.status === 'CANCELADO') return false;
      const deadlineMs = new Date(o.dataHoraEntregaFim || o.dataHoraEntrega).getTime();
      if (!(Number.isFinite(deadlineMs) && deadlineMs < Date.now())) return false;
    } else if (activeDateMode === 'HOJE') {
      if (orderDate !== todayKey) return false;
    } else if (activeDateMode === 'AMANHA') {
      if (orderDate !== tomorrowKey) return false;
    } else if (activeDateMode === 'PROXIMOS_7_DIAS') {
      if (!(orderDate && orderDate >= todayKey && orderDate <= next7DaysEndKey)) return false;
    } else if (activeDateMode === 'DATA') {
      if (orderDate !== activeCustomDate) return false;
    }
    const term = normalizeSearchText(searchTerm).trim();
    if (term) {
      const match =
        normalizeSearchText(o.numeroPedido).includes(term) ||
        normalizeSearchText(o.clienteNome).includes(term) ||
        normalizeSearchText(o.clienteTelefone).includes(term) ||
        normalizeSearchText(o.enderecoEntrega).includes(term) ||
        normalizeSearchText(getDeliveryDetail(o)).includes(term);
      if (!match) return false;
    }
    return true;
  };

  const pendingDeliveries = deliveryOrders
    .filter(o => {
      if (statusFilter === 'SEM_ENTREGUES') {
        if (o.status === 'ENTREGUE' || o.status === 'CANCELADO') return false;
      } else if (statusFilter === 'SO_ENTREGUES') {
        if (o.status !== 'ENTREGUE') return false;
      } else if (statusFilter === 'SO_CANCELADOS') {
        if (o.status !== 'CANCELADO') return false;
      }
      return matchesDateAndSearch(o, dateFilterMode, customDate);
    })
    .sort((a, b) => {
      if (sortBy === 'ENTREGA_ASC') {
        return new Date(a.dataHoraEntrega).getTime() - new Date(b.dataHoraEntrega).getTime();
      }
      if (sortBy === 'ENTREGA_DESC') {
        return new Date(b.dataHoraEntrega).getTime() - new Date(a.dataHoraEntrega).getTime();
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
      if (sortBy === 'PEDIDO_ASC') {
        return a.numeroPedido.localeCompare(b.numeroPedido, 'pt-BR');
      }
      if (sortBy === 'PEDIDO_DESC') {
        return b.numeroPedido.localeCompare(a.numeroPedido, 'pt-BR');
      }
      if (sortBy === 'ENDERECO_ASC') {
        return (a.enderecoEntrega || '').localeCompare(b.enderecoEntrega || '', 'pt-BR');
      }
      if (sortBy === 'ENDERECO_DESC') {
        return (b.enderecoEntrega || '').localeCompare(a.enderecoEntrega || '', 'pt-BR');
      }
      if (sortBy === 'STATUS_ASC' || sortBy === 'STATUS_DESC') {
        const idxA = ALLOWED_DELIVERY_STATUSES.indexOf(a.status);
        const idxB = ALLOWED_DELIVERY_STATUSES.indexOf(b.status);
        return sortBy === 'STATUS_ASC' ? idxA - idxB : idxB - idxA;
      }
      return a.clienteNome.localeCompare(b.clienteNome, 'pt-BR');
    });

  const prodMap = new Map(products.map(p => [p.id, p]));
  const unitMap = useMemo(() => new Map(units.map(u => [u.id, u])), [units]);
  const sortedUnits = useMemo(
    () => [...units].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
    [units]
  );

  const kanbanEligibleOrders = useMemo(
    () =>
      orders.filter(
        o =>
          ALLOWED_DELIVERY_STATUSES.includes(o.status) &&
          (o.tipoEntrega === 'DELIVERY' || (o.tipoEntrega === 'RETIRADA' && !isReplenishmentOrder(o)))
      ),
    [orders]
  );

  const kanbanDeliveries = useMemo(
    () =>
      kanbanEligibleOrders
        .filter(o => matchesDateAndSearch(o, kanbanDateFilterMode, kanbanCustomDate))
        .sort((a, b) => new Date(a.dataHoraEntrega).getTime() - new Date(b.dataHoraEntrega).getTime()),
    [kanbanEligibleOrders, kanbanDateFilterMode, kanbanCustomDate, destinationUnitFilter, searchTerm, todayKey, tomorrowKey, next7DaysEndKey, customers]
  );

  const cancelledKanbanCount = useMemo(
    () => kanbanDeliveries.filter(o => o.status === 'CANCELADO').length,
    [kanbanDeliveries]
  );

  const visibleKanbanColumns = useMemo(
    () =>
      showCancelledKanban
        ? KANBAN_COLUMN_CONFIG
        : KANBAN_COLUMN_CONFIG.filter(c => c.key !== 'CANCELADO'),
    [showCancelledKanban]
  );

  const visibleKanbanDeliveries = useMemo(
    () =>
      showCancelledKanban
        ? kanbanDeliveries
        : kanbanDeliveries.filter(o => o.status !== 'CANCELADO'),
    [kanbanDeliveries, showCancelledKanban]
  );

  const filteredReportOrders = useMemo(() => {
    if (viewMode === 'KANBAN') return visibleKanbanDeliveries;
    return kanbanEligibleOrders.filter(o => {
      if (statusFilter === 'SEM_ENTREGUES') {
        if (o.status === 'ENTREGUE' || o.status === 'CANCELADO') return false;
      } else if (statusFilter === 'SO_ENTREGUES') {
        if (o.status !== 'ENTREGUE') return false;
      } else if (statusFilter === 'SO_CANCELADOS') {
        if (o.status !== 'CANCELADO') return false;
      }
      return matchesDateAndSearch(o, dateFilterMode, customDate);
    });
  }, [
    viewMode,
    visibleKanbanDeliveries,
    kanbanEligibleOrders,
    statusFilter,
    dateFilterMode,
    customDate,
    destinationUnitFilter,
    searchTerm,
    todayKey,
    tomorrowKey,
    next7DaysEndKey,
    customers,
  ]);

  const resolveDestinationUnit = (order: Order): StoreUnit | undefined => {
    const destId = resolveOrderBillingUnitId(order);
    return unitMap.get(destId) || unitMap.get(order.unidadeOrigemId) || units[0];
  };

  const buildSingleDeliveryRouteUrl = (order: Order): string => {
    const destUnit = resolveDestinationUnit(order);
    const origin = destUnit
      ? formatGeocodableAddress(destUnit.endereco, destUnit, destUnit.cep)
      : 'Salvador - BA, Brasil';
    const destination = formatGeocodableAddress(
      order.enderecoEntrega || order.clienteEndereco || '',
      destUnit
    );
    return `https://www.google.com/maps/dir/?api=1&origin=${encodeMapsUrlParam(
      origin
    )}&destination=${encodeMapsUrlParam(destination)}&travelmode=driving`;
  };

  const handleOpenSingleDeliveryRoute = (order: Order) => {
    const routeUrl = buildSingleDeliveryRouteUrl(order);
    window.open(
      routeUrl,
      'juju_google_maps_single_route',
      'width=1100,height=800,menubar=no,toolbar=no,location=yes,status=yes,resizable=yes,scrollbars=yes'
    );
  };

  useEffect(() => {
    setConfirmPin('');
    setConfirmPinError(null);
    setIsVerifyingPin(false);
  }, [pendingStatusConfirm]);

  const getShiftLabel = (isoDate: string) => {
    const d = new Date(isoDate);
    const dateStr = d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
    const h = d.getHours();
    const turno = h < 12 ? 'Manhã' : h < 18 ? 'Tarde' : 'Noite';
    return `${dateStr} • Turno ${turno}`;
  };

  interface DeliverySubGroup {
    subLabel: string | null;
    items: Order[];
  }
  interface DeliveryGroup {
    label: string;
    subGroups: DeliverySubGroup[];
    totalCount: number;
  }

  const groupedDeliveries = useMemo<DeliveryGroup[]>(() => {
    if (groupBy === 'NENHUM') {
      return [{ label: 'Todas as Entregas', subGroups: [{ subLabel: null, items: pendingDeliveries }], totalCount: pendingDeliveries.length }];
    }
    if (groupBy === 'LOJA_DATA_TURNO') {
      const storeMap = new Map<string, Map<string, Order[]>>();
      for (const order of pendingDeliveries) {
        const unit = unitMap.get(order.unidadeOrigemId);
        const storeKey = unit ? `${unit.tipo === 'CENTRAL' ? '🏭 ' : '🏪 '}${unit.nome}` : 'Unidade não informada';
        const shiftKey = getShiftLabel(order.dataHoraEntrega);
        if (!storeMap.has(storeKey)) storeMap.set(storeKey, new Map());
        const subMap = storeMap.get(storeKey)!;
        if (!subMap.has(shiftKey)) subMap.set(shiftKey, []);
        subMap.get(shiftKey)!.push(order);
      }
      return Array.from(storeMap.entries())
        .map(([label, subMap]) => {
          const subGroups = Array.from(subMap.entries())
            .map(([subLabel, items]) => ({ subLabel, items }))
            .sort((a, b) => {
              const tA = new Date(a.items[0]?.dataHoraEntrega || 0).getTime();
              const tB = new Date(b.items[0]?.dataHoraEntrega || 0).getTime();
              return tA - tB || (a.subLabel || '').localeCompare(b.subLabel || '', 'pt-BR');
            });
          const totalCount = subGroups.reduce((acc, sg) => acc + sg.items.length, 0);
          return { label, subGroups, totalCount };
        })
        .sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'));
    }
    const deliveryStatusLabels: Record<string, string> = {
      PRONTO: 'Pronto',
      EM_ROTA: 'Em Rota',
      ENTREGUE: 'Entregue',
      CANCELADO: 'Cancelado',
    };
    const map = new Map<string, Order[]>();
    for (const order of pendingDeliveries) {
      let key = '';
      if (groupBy === 'LOJA') {
        const unit = unitMap.get(order.unidadeOrigemId);
        key = unit ? `${unit.tipo === 'CENTRAL' ? '🏭 ' : '🏪 '}${unit.nome}` : 'Unidade não informada';
      } else if (groupBy === 'REGIAO') {
        key = resolveOrderRegion(order, customers, units).label;
      } else {
        key = deliveryStatusLabels[order.status] || order.status;
      }
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(order);
    }
    return Array.from(map.entries())
      .map(([label, items]) => ({
        label,
        subGroups: [{ subLabel: null, items }],
        totalCount: items.length
      }))
      .sort((a, b) =>
        groupBy.includes('DATA')
          ? new Date(a.subGroups[0].items[0]?.dataHoraEntrega || 0).getTime() -
              new Date(b.subGroups[0].items[0]?.dataHoraEntrega || 0).getTime() ||
            a.label.localeCompare(b.label, 'pt-BR')
          : a.label.localeCompare(b.label, 'pt-BR')
      );
  }, [pendingDeliveries, groupBy, unitMap, customers, units]);

  const hideEntrega = groupBy === 'LOJA_DATA_TURNO';
  const hideStatus = groupBy === 'STATUS';
  const hideLojaCard = groupBy === 'LOJA' || groupBy === 'LOJA_DATA_TURNO';
  const visibleScreenCols = 8 - (hideEntrega ? 1 : 0) - (hideStatus ? 1 : 0);
  const visiblePrintCols = 6 - (hideEntrega ? 1 : 0) - (hideStatus ? 1 : 0);

  const handlePrint = (order: Order, mode: 'receipt' | 'label' = 'receipt') => {
    setPrintMode(mode);
    setSelectedOrderForPrint(order);
    setTimeout(() => {
      window.print();
    }, 150);
  };

  const triggerBatchLabelsPrint = (targetOrders: Order[]) => {
    if (targetOrders.length === 0) return;
    setIsBatchLabelsChoiceOpen(false);
    setBatchLabelsOrders(targetOrders);
    setPrintMode('batch_labels');
    setSelectedOrderForPrint(null);
    setTimeout(() => {
      window.print();
    }, 150);
  };

  const activeVisibleDeliveries = viewMode === 'KANBAN' ? visibleKanbanDeliveries : pendingDeliveries;

  const selectedDeliveriesForLabels = useMemo(() => {
    const inFiltered = activeVisibleDeliveries.filter(o => selectedDeliveryIds.includes(o.id));
    if (inFiltered.length > 0) return inFiltered;
    return kanbanEligibleOrders.filter(o => selectedDeliveryIds.includes(o.id));
  }, [activeVisibleDeliveries, kanbanEligibleOrders, selectedDeliveryIds]);

  const selectedRouteDeliveriesCount = useMemo(
    () =>
      orders.filter(
        o =>
          selectedDeliveryIds.includes(o.id) &&
          o.tipoEntrega === 'DELIVERY' &&
          o.status !== 'ENTREGUE' &&
          o.status !== 'CANCELADO'
      ).length,
    [orders, selectedDeliveryIds]
  );

  useEffect(() => {
    if (!isBatchLabelsChoiceOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsBatchLabelsChoiceOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isBatchLabelsChoiceOpen]);

  const handlePrintBatchLabels = () => {
    if (selectedDeliveriesForLabels.length > 0) {
      setIsBatchLabelsChoiceOpen(true);
      return;
    }
    triggerBatchLabelsPrint(activeVisibleDeliveries);
  };

  const handlePrintReport = () => {
    setPrintMode('report');
    setSelectedOrderForPrint(null);
    setTimeout(() => {
      window.print();
    }, 150);
  };

  const hasActiveFilters =
    viewMode === 'KANBAN'
      ? kanbanDateFilterMode !== 'HOJE' ||
        destinationUnitFilter !== 'TODAS' ||
        showCancelledKanban ||
        searchTerm.trim() !== ''
      : statusFilter !== 'SEM_ENTREGUES' ||
        dateFilterMode !== 'TODAS' ||
        destinationUnitFilter !== 'TODAS' ||
        searchTerm.trim() !== '';

  const handleResetFilters = () => {
    if (viewMode === 'KANBAN') {
      setKanbanDateFilterMode('HOJE');
      setKanbanCustomDate(todayKey);
      setDestinationUnitFilter('TODAS');
      setShowCancelledKanban(false);
      setSearchTerm('');
      return;
    }
    setStatusFilter('SEM_ENTREGUES');
    setDateFilterMode('TODAS');
    setDestinationUnitFilter('TODAS');
    setSearchTerm('');
  };

  const renderDestinationUnitFilter = () => (
    <div
      className={`relative flex items-center gap-1.5 h-9 border rounded-lg pl-2.5 pr-7 shadow-2xs shrink-0 ${
        destinationUnitFilter !== 'TODAS'
          ? 'bg-blue-50 border-blue-300 text-blue-900'
          : 'bg-slate-50 border-slate-200 text-slate-800'
      }`}
      title="Unidade de Destino"
    >
      <Store className={`w-3.5 h-3.5 shrink-0 ${destinationUnitFilter !== 'TODAS' ? 'text-blue-600' : 'text-slate-500'}`} />
      <span className="text-xs font-medium text-slate-500 hidden sm:inline">Destino:</span>
      <select
        value={destinationUnitFilter}
        onChange={(e) => setDestinationUnitFilter(e.target.value)}
        aria-label="Filtrar por Unidade de Destino"
        className="appearance-none bg-transparent py-1 pr-4 -mr-4 text-xs leading-normal font-bold focus:outline-none cursor-pointer"
      >
        <option value="TODAS">Todas as Unidades</option>
        {sortedUnits.map(u => (
          <option key={u.id} value={u.id}>
            {u.nome}
          </option>
        ))}
      </select>
      <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
    </div>
  );

  const activeFilterBadgeText = (() => {
    const statusLabels: Record<string, string> = {
      SEM_ENTREGUES: 'Sem Entregues',
      SO_ENTREGUES: 'Só Entregues',
      SO_CANCELADOS: 'Só Cancelados',
      SEM_FILTRO: 'Todas',
    };
    const parts =
      viewMode === 'KANBAN'
        ? ['Kanban']
        : [statusLabels[statusFilter] || statusFilter];
    const activeDateMode = viewMode === 'KANBAN' ? kanbanDateFilterMode : dateFilterMode;
    const activeCustomDate = viewMode === 'KANBAN' ? kanbanCustomDate : customDate;
    if (activeDateMode === 'ATRASADOS') {
      parts.push('Atrasadas');
    } else if (activeDateMode === 'HOJE') {
      parts.push('Hoje');
    } else if (activeDateMode === 'AMANHA') {
      parts.push('Amanhã');
    } else if (activeDateMode === 'PROXIMOS_7_DIAS') {
      parts.push('Próx. 7 dias');
    } else if (activeDateMode === 'DATA' && activeCustomDate) {
      const [y, m, d] = activeCustomDate.split('-');
      parts.push(y && m && d ? `${d}/${m}/${y}` : activeCustomDate);
    }
    if (destinationUnitFilter !== 'TODAS') {
      const destUnitName = unitMap.get(destinationUnitFilter)?.nome;
      if (destUnitName) parts.push(`Destino: ${destUnitName}`);
    }
    if (searchTerm.trim()) {
      parts.push(`Busca: "${searchTerm.trim()}"`);
    }
    const visibleCount = viewMode === 'KANBAN' ? visibleKanbanDeliveries.length : pendingDeliveries.length;
    return `${visibleCount} entrega(s) • ${parts.join(' • ')}`;
  })();

  return (
    <div className="flex-1 min-w-0 flex flex-col h-full bg-[#f8f9ff] overflow-hidden">
      {/* Top Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between md:bg-white md:border-b md:border-[#e2e8f0] md:px-6 md:py-4 md:gap-4 print:hidden">
        <div className="bg-white border-b border-[#e2e8f0] px-3 py-2.5 md:p-0 md:bg-transparent md:border-b-0 min-w-0">
          <h1 className="text-xl font-bold text-[#0f172a] font-sans flex flex-wrap items-center gap-2 min-w-0">
            <span>Entregas</span>
            <span
              className="text-xs font-mono font-semibold px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-800 max-w-full truncate"
              title={activeFilterBadgeText}
            >
              {activeFilterBadgeText}
            </span>
          </h1>
        </div>

        <div className="bg-white border-b border-[#e2e8f0] px-3 py-2 md:p-0 md:bg-transparent md:border-b-0 flex flex-wrap items-center gap-2">
          <ViewModeToggle value={viewMode} onChange={setViewMode} showKanban />

          <button
            type="button"
            onClick={() => {
              if (selectedRouteDeliveriesCount > 0 && onOpenRouteTool) {
                onOpenRouteTool();
                return;
              }
              if (!onChangeSelectedDeliveryIds) return;
              const readyIds = activeVisibleDeliveries
                .filter(o => o.tipoEntrega === 'DELIVERY' && o.status === 'PRONTO')
                .map(o => o.id);
              onChangeSelectedDeliveryIds(readyIds);
            }}
            className={`h-8 w-8 p-0 inline-flex items-center justify-center rounded-lg transition-colors border shrink-0 ${
              selectedRouteDeliveriesCount > 0
                ? 'bg-brand-600 text-white border-brand-600 hover:bg-brand-700'
                : 'bg-white text-slate-700 border-slate-300 hover:border-brand-500'
            }`}
            title={
              selectedRouteDeliveriesCount > 0
                ? `Rota (${selectedRouteDeliveriesCount} selecionada(s)) — Abrir ferramenta Roteiro`
                : 'Selecionar entregas com status Pronto para planejar rota'
            }
            aria-label={
              selectedRouteDeliveriesCount > 0
                ? `Rota (${selectedRouteDeliveriesCount} selecionada(s)) — Abrir ferramenta Roteiro`
                : 'Selecionar entregas com status Pronto para planejar rota'
            }
          >
            <MapPin className="w-4 h-4" />
          </button>
          {selectedDeliveryIds.length > 0 && (
            <button
              type="button"
              onClick={() => onChangeSelectedDeliveryIds?.([])}
              title="Limpar seleção"
              aria-label="Limpar seleção"
              className="h-8 w-8 p-0 inline-flex items-center justify-center rounded-lg text-slate-600 bg-slate-100 border border-slate-200 hover:bg-slate-200 transition-colors shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsReportModalOpen(true)}
            title="Exportar Relatório de Entregas e Retiradas (PDF / XLSX)"
            aria-label="Exportar Relatório de Entregas e Retiradas (PDF / XLSX)"
            className="flex items-center justify-center h-8 w-8 p-0 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors shadow-xs cursor-pointer shrink-0"
          >
            <Download className="w-4 h-4 text-slate-500" />
          </button>

          {/* Print + Batch Labels (Desktop only) */}
          <div className="hidden md:flex items-center gap-2 flex-wrap">
          <select
            value={labelFormat}
            onChange={(e) => setLabelFormat(e.target.value as 'A4361' | '6181')}
            aria-label="Formato da etiqueta"
            className="h-8 bg-white border border-rose-200 text-rose-800 rounded-lg px-2.5 py-0 text-xs font-semibold"
            title="Padrão de Etiqueta Pimaco / Avery"
          >
            <option value="A4361">Etiqueta A4361 (63,5 × 46,5 mm)</option>
            <option value="6181">Etiqueta 6181 (101,6 × 25,4 mm)</option>
          </select>
          <select
            value={labelColorMode}
            onChange={(e) => setLabelColorMode(e.target.value as 'COLOR' | 'BW')}
            aria-label="Modo de cor da etiqueta"
            className="h-8 bg-white border border-slate-300 text-slate-800 rounded-lg px-2.5 py-0 text-xs font-semibold"
            title="Modo de Impressão da Etiqueta (Colorido ou Preto e Branco)"
          >
            <option value="COLOR">Colorido</option>
            <option value="BW">Preto e Branco</option>
          </select>
          <button
            onClick={handlePrintBatchLabels}
            disabled={activeVisibleDeliveries.length === 0 && selectedDeliveriesForLabels.length === 0}
            title={
              selectedDeliveriesForLabels.length > 0
                ? `Imprimir etiquetas (${selectedDeliveriesForLabels.length} selecionada(s) ou ${activeVisibleDeliveries.length} listada(s))`
                : `Imprimir etiquetas em lote (${activeVisibleDeliveries.length})`
            }
            aria-label={
              selectedDeliveriesForLabels.length > 0
                ? `Imprimir etiquetas (${selectedDeliveriesForLabels.length} selecionada(s) ou ${activeVisibleDeliveries.length} listada(s))`
                : `Imprimir etiquetas em lote (${activeVisibleDeliveries.length})`
            }
            className={`h-8 w-8 p-0 flex items-center justify-center rounded-lg text-white disabled:opacity-40 shadow-xs transition-all ${
              labelColorMode === 'BW'
                ? 'bg-slate-900 hover:bg-slate-800'
                : 'bg-gradient-to-r from-rose-500 to-pink-600 hover:from-rose-600 hover:to-pink-700'
            }`}
          >
            <Tag className="w-4 h-4" />
          </button>

          <button
            onClick={handlePrintReport}
            disabled={activeVisibleDeliveries.length === 0}
            title="Imprimir"
            aria-label="Imprimir"
            className="h-8 w-8 p-0 flex items-center justify-center text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-40 rounded-lg transition-colors shadow-xs"
          >
            <Printer className="w-4 h-4" />
          </button>
          </div>
        </div>
      </div>

      {/* Filter, Sort, Group & Search Bar */}
      <div className="shrink-0 min-w-0 flex flex-col md:flex-row md:flex-wrap md:items-center justify-between md:bg-white/70 md:border-b md:border-[#e2e8f0] md:px-6 md:py-2.5 md:gap-2.5 print:hidden">
        {viewMode === 'CARDS' ? (
          <div className="bg-white/70 border-b border-[#e2e8f0] px-3 py-2 md:p-0 md:bg-transparent md:border-b-0 flex flex-wrap items-center gap-2 w-full md:w-auto min-w-0 overflow-hidden">
            <HybridFilterSort
              dateLabel="Data da Entrega:"
              dateValue={dateFilterMode}
              onDateChange={(v) => setDateFilterMode(v as 'TODAS' | 'ATRASADOS' | 'HOJE' | 'AMANHA' | 'PROXIMOS_7_DIAS' | 'DATA')}
              dateActive={dateFilterMode !== 'TODAS'}
              dateOptions={[
                { value: 'TODAS', label: 'Todo o Período' },
                { value: 'ATRASADOS', label: 'Atrasados' },
                { value: 'HOJE', label: 'Hoje' },
                { value: 'AMANHA', label: 'Amanhã' },
                { value: 'PROXIMOS_7_DIAS', label: 'Próx. 7 dias' },
                { value: 'DATA', label: 'Data Específica' }
              ]}
              filterLabel="Status:"
              filterValue={statusFilter}
              onFilterChange={(v) => setStatusFilter(v as 'SEM_ENTREGUES' | 'SO_ENTREGUES' | 'SO_CANCELADOS' | 'SEM_FILTRO')}
              filterActive={statusFilter !== 'SEM_ENTREGUES'}
              filterOptions={[
                { value: 'SEM_ENTREGUES', label: 'Sem Entregues' },
                { value: 'SO_ENTREGUES', label: 'Só Entregues' },
                { value: 'SO_CANCELADOS', label: 'Só Cancelados' },
                { value: 'SEM_FILTRO', label: 'Todas' }
              ]}
              sortValue={sortBy}
              onSortChange={(v) => setSortBy(v as typeof sortBy)}
              sortOptions={[
                { value: 'ENTREGA_ASC', label: 'Data/Turno Entrega ↑' },
                { value: 'ENTREGA_DESC', label: 'Data/Turno Entrega ↓' },
                { value: 'VALOR_DESC', label: 'Maior Valor' },
                { value: 'VALOR_ASC', label: 'Menor Valor' },
                { value: 'CLIENTE_ASC', label: 'Cliente (A-Z)' },
                { value: 'CLIENTE_DESC', label: 'Cliente (Z-A)' }
              ]}
              groupValue={groupBy}
              onGroupChange={(v) => setGroupBy(v as 'LOJA_DATA_TURNO' | 'LOJA' | 'REGIAO' | 'STATUS' | 'NENHUM')}
              groupOptions={[
                { value: 'LOJA_DATA_TURNO', label: 'Loja/Unidade → Data/Turno' },
                { value: 'LOJA', label: 'Loja / Unidade' },
                { value: 'REGIAO', label: 'Bairro / Região' },
                { value: 'STATUS', label: 'Status' },
                { value: 'NENHUM', label: 'Sem Agrupamento' }
              ]}
              hasActiveFilters={hasActiveFilters}
              onResetFilters={handleResetFilters}
            />
            {dateFilterMode === 'DATA' && (
              <input
                type="date"
                value={customDate}
                onChange={(e) => {
                  setCustomDate(e.target.value);
                  setDateFilterMode('DATA');
                }}
                aria-label="Selecionar data de entrega"
                className="h-9 px-2 py-0 leading-normal rounded-lg text-xs font-mono border border-blue-500 bg-blue-50 text-blue-900 font-bold"
              />
            )}
            {renderDestinationUnitFilter()}
          </div>
        ) : viewMode === 'KANBAN' ? (
          <div className="bg-white/70 border-b border-[#e2e8f0] px-3 py-2 md:p-0 md:bg-transparent md:border-b-0 flex flex-wrap items-center gap-2 w-full md:w-auto min-w-0">
            <div
              className={`relative flex items-center gap-1.5 h-9 border rounded-lg pl-2.5 pr-7 shadow-2xs shrink-0 ${
                kanbanDateFilterMode !== 'TODAS'
                  ? 'bg-blue-50 border-blue-300 text-blue-900'
                  : 'bg-slate-50 border-slate-200 text-slate-800'
              }`}
              title="Data da Entrega"
            >
              <Calendar className={`w-3.5 h-3.5 shrink-0 ${kanbanDateFilterMode !== 'TODAS' ? 'text-blue-600' : 'text-slate-500'}`} />
              <span className="text-xs font-medium text-slate-500 hidden sm:inline">Data da Entrega:</span>
              <select
                value={kanbanDateFilterMode}
                onChange={(e) => setKanbanDateFilterMode(e.target.value as 'TODAS' | 'ATRASADOS' | 'HOJE' | 'AMANHA' | 'PROXIMOS_7_DIAS' | 'DATA')}
                aria-label="Data da Entrega"
                className="appearance-none bg-transparent py-1 pr-4 -mr-4 text-xs leading-normal font-bold focus:outline-none cursor-pointer"
              >
                <option value="TODAS">Todo o Período</option>
                <option value="ATRASADOS">Atrasados</option>
                <option value="HOJE">Hoje</option>
                <option value="AMANHA">Amanhã</option>
                <option value="PROXIMOS_7_DIAS">Próx. 7 dias</option>
                <option value="DATA">Data Específica</option>
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
            </div>
            {kanbanDateFilterMode === 'DATA' && (
              <input
                type="date"
                value={kanbanCustomDate}
                onChange={(e) => {
                  setKanbanCustomDate(e.target.value);
                  setKanbanDateFilterMode('DATA');
                }}
                aria-label="Selecionar data de entrega"
                className="h-9 px-2 py-0 leading-normal rounded-lg text-xs font-mono border border-blue-500 bg-blue-50 text-blue-900 font-bold"
              />
            )}
            {renderDestinationUnitFilter()}
            <button
              type="button"
              onClick={() => setShowCancelledKanban(prev => !prev)}
              aria-pressed={showCancelledKanban}
              title={showCancelledKanban ? 'Ocultar coluna Cancelado' : 'Mostrar coluna Cancelado'}
              className={`inline-flex items-center gap-1.5 h-9 px-2.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer shrink-0 ${
                showCancelledKanban
                  ? 'bg-rose-50 border-rose-300 text-rose-800'
                  : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
              }`}
            >
              {showCancelledKanban ? (
                <Eye className="w-3.5 h-3.5 text-rose-600 shrink-0" />
              ) : (
                <EyeOff className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              )}
              <span>
                Cancelado{cancelledKanbanCount > 0 ? ` (${cancelledKanbanCount})` : ''}
              </span>
            </button>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                title="Limpar filtros"
                className="inline-flex items-center gap-1 h-9 px-2.5 rounded-lg border border-rose-200 bg-rose-50/70 hover:bg-rose-100 text-rose-700 text-xs font-semibold transition-colors cursor-pointer shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Limpar filtros</span>
              </button>
            )}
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
                onChange={(e) => setGroupBy(e.target.value as 'LOJA_DATA_TURNO' | 'LOJA' | 'REGIAO' | 'STATUS' | 'NENHUM')}
                aria-label="Agrupar por"
                className="appearance-none bg-transparent py-1 pr-4 -mr-4 text-xs leading-normal font-bold text-slate-800 focus:outline-none cursor-pointer"
              >
                <option value="LOJA_DATA_TURNO">Loja/Unidade → Data/Turno</option>
                <option value="LOJA">Loja / Unidade</option>
                <option value="REGIAO">Bairro / Região</option>
                <option value="STATUS">Status</option>
                <option value="NENHUM">Sem Agrupamento</option>
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
            </div>

            {hideEntrega && (
              <>
                <div
                  className="relative flex items-center gap-1.5 h-9 bg-slate-50 border border-slate-200 rounded-lg pl-2.5 pr-7 shadow-2xs shrink-0"
                  title="Data da Entrega"
                >
                  <Calendar className={`w-3.5 h-3.5 shrink-0 ${dateFilterMode !== 'TODAS' ? 'text-blue-600' : 'text-slate-500'}`} />
                  <select
                    value={dateFilterMode}
                    onChange={(e) => setDateFilterMode(e.target.value as 'TODAS' | 'ATRASADOS' | 'HOJE' | 'AMANHA' | 'PROXIMOS_7_DIAS' | 'DATA')}
                    aria-label="Data da Entrega"
                    className="appearance-none bg-transparent py-1 pr-4 -mr-4 text-xs leading-normal font-bold text-slate-800 focus:outline-none cursor-pointer"
                  >
                    <option value="TODAS">Todo o Período</option>
                    <option value="ATRASADOS">Atrasados</option>
                    <option value="HOJE">Hoje</option>
                    <option value="AMANHA">Amanhã</option>
                    <option value="PROXIMOS_7_DIAS">Próx. 7 dias</option>
                    <option value="DATA">Data Específica</option>
                  </select>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
                </div>
                {dateFilterMode === 'DATA' && (
                  <input
                    type="date"
                    value={customDate}
                    onChange={(e) => {
                      setCustomDate(e.target.value);
                      setDateFilterMode('DATA');
                    }}
                    aria-label="Selecionar data de entrega"
                    className="h-9 px-2 py-0 leading-normal rounded-lg text-xs font-mono border border-blue-500 bg-blue-50 text-blue-900 font-bold"
                  />
                )}
              </>
            )}

            {hideStatus && (
              <div
                className="relative flex items-center gap-1.5 h-9 bg-slate-50 border border-slate-200 rounded-lg pl-2.5 pr-7 shadow-2xs shrink-0"
                title="Status"
              >
                <Filter className={`w-3.5 h-3.5 shrink-0 ${statusFilter !== 'SEM_ENTREGUES' ? 'text-blue-600' : 'text-slate-500'}`} />
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as 'SEM_ENTREGUES' | 'SO_ENTREGUES' | 'SO_CANCELADOS' | 'SEM_FILTRO')}
                  aria-label="Filtrar Status"
                  className="appearance-none bg-transparent py-1 pr-4 -mr-4 text-xs leading-normal font-bold text-slate-800 focus:outline-none cursor-pointer"
                >
                  <option value="SEM_ENTREGUES">Sem Entregues</option>
                  <option value="SO_ENTREGUES">Só Entregues</option>
                  <option value="SO_CANCELADOS">Só Cancelados</option>
                  <option value="SEM_FILTRO">Todas</option>
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
              </div>
            )}

            {renderDestinationUnitFilter()}

            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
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
            placeholder="Buscar pedido, cliente ou endereço..."
          />
        </div>
      </div>

      {/* Main Content */}
      <div
        className={
          viewMode === 'TABLE'
            ? 'flex-1 min-h-0 min-w-0 flex flex-col p-3 sm:p-6 overflow-hidden print:hidden'
            : 'flex-1 min-h-0 min-w-0 overflow-y-auto overflow-x-hidden p-3 sm:p-6 print:hidden'
        }
      >
        {viewMode === 'KANBAN' ? (() => {
          const draggedOrder = draggedOrderId
            ? kanbanDeliveries.find(o => o.id === draggedOrderId) || null
            : null;
          return (
          <div className={`grid grid-cols-1 md:grid-cols-2 ${showCancelledKanban ? 'xl:grid-cols-5' : 'xl:grid-cols-4'} gap-3.5 items-start min-w-0`}>
            {visibleKanbanColumns.map(col => {
              const stageOrders = kanbanDeliveries.filter(o => getKanbanColumnForOrder(o) === col.key);
              const stageTotal = stageOrders.reduce((acc, o) => acc + (Number(o.valorTotal) || 0), 0);
              const selectedInColCount = stageOrders.filter(o => selectedDeliveryIds.includes(o.id)).length;
              const isAllColSelected = stageOrders.length > 0 && selectedInColCount === stageOrders.length;
              const isPartiallyColSelected =
                selectedInColCount > 0 && selectedInColCount < stageOrders.length;
              const canAcceptDrop = draggedOrder
                ? canDropOrderOnKanbanColumn(draggedOrder, col.key)
                : false;
              const isDropTarget = dragOverStage === col.key && canAcceptDrop;
              const isDimmedColumn = Boolean(
                draggedOrder &&
                  !canAcceptDrop &&
                  getKanbanColumnForOrder(draggedOrder) !== col.key
              );

              return (
                <div
                  key={col.key}
                  onDragOver={(e) => {
                    if (canAcceptDrop) {
                      e.preventDefault();
                      if (dragOverStage !== col.key) setDragOverStage(col.key);
                    } else if (dragOverStage === col.key) {
                      setDragOverStage(null);
                    }
                  }}
                  onDragLeave={() => {
                    if (dragOverStage === col.key) setDragOverStage(null);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOverStage(null);
                    const droppedId = e.dataTransfer.getData('text/plain') || draggedOrderId;
                    setDraggedOrderId(null);
                    if (!droppedId) return;
                    const droppedOrder = kanbanDeliveries.find(o => o.id === droppedId);
                    if (!droppedOrder || !canDropOrderOnKanbanColumn(droppedOrder, col.key)) return;
                    setPendingStatusConfirm({ order: droppedOrder, nextStatus: col.targetStatus });
                  }}
                  className={`rounded-xl border border-slate-200 bg-slate-50/80 flex flex-col min-w-0 transition-all ${
                    isDropTarget ? col.dropRingClass : ''
                  } ${isDimmedColumn ? 'opacity-60' : ''}`}
                >
                  <div className={`px-3 py-2.5 rounded-t-xl border-b flex items-center justify-between gap-2 ${col.headerClass}`}>
                    <div className="flex items-center gap-2 min-w-0">
                      <input
                        type="checkbox"
                        ref={(el) => {
                          if (el) el.indeterminate = isPartiallyColSelected;
                        }}
                        disabled={stageOrders.length === 0}
                        checked={isAllColSelected}
                        onChange={() => toggleSelectColumnOrders(stageOrders)}
                        title={
                          stageOrders.length === 0
                            ? `Nenhum pedido em ${col.title}`
                            : isAllColSelected
                            ? `Desmarcar todos os ${stageOrders.length} pedido(s) de ${col.title}`
                            : `Selecionar todos os ${stageOrders.length} pedido(s) de ${col.title}`
                        }
                        aria-label={`Selecionar todos os pedidos de ${col.title}`}
                        className={`w-3.5 h-3.5 rounded border-slate-300 text-brand-600 focus:ring-brand-500 shrink-0 ${
                          stageOrders.length === 0 ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'
                        }`}
                      />
                      <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${col.dotClass}`} />
                      <h3 className="text-xs font-bold uppercase tracking-wide truncate">{col.title}</h3>
                      <span className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-full border ${col.badgeClass}`}>
                        {stageOrders.length}
                      </span>
                    </div>
                    <span className="text-[11px] font-mono font-bold shrink-0">
                      R$ {formatCurrencyBR(stageTotal)}
                    </span>
                  </div>

                  <div className="p-2.5 space-y-2.5 min-h-[140px]">
                    {stageOrders.length === 0 ? (
                      <div className="py-8 text-center text-[11px] text-slate-400 border border-dashed border-slate-200 rounded-lg bg-white/60">
                        {col.key === 'RETIRADA'
                          ? 'Nenhuma retirada pendente'
                          : `Nenhum pedido em ${col.title}`}
                      </div>
                    ) : (
                      stageOrders.map(order => {
                        const destUnit = resolveDestinationUnit(order);
                        const isPickup = order.tipoEntrega === 'RETIRADA';
                        const isRouteEligible =
                          !isPickup && order.status !== 'ENTREGUE' && order.status !== 'CANCELADO';
                        const isSelectedForRoute = selectedDeliveryIds.includes(order.id);
                        const hasPhone = Boolean(normalizePhoneForWhatsApp(order.clienteTelefone));
                        const hasAddress = Boolean((order.enderecoEntrega || '').trim());
                        const payStatus = getEffectivePaymentStatus(order);
                        const remaining = getOrderRemainingAmount(order);

                        return (
                          <div
                            key={order.id}
                            draggable
                            onDragStart={(e) => {
                              e.dataTransfer.setData('text/plain', order.id);
                              setDraggedOrderId(order.id);
                            }}
                            onDragEnd={() => {
                              setDraggedOrderId(null);
                              setDragOverStage(null);
                            }}
                            className={`rounded-xl p-3 shadow-xs border transition-all bg-white space-y-2 min-w-0 ${
                              isSelectedForRoute
                                ? 'ring-2 ring-brand-500/40 border-brand-500'
                                : 'border-slate-200 hover:border-slate-300'
                            } ${draggedOrderId === order.id ? 'opacity-60' : ''}`}
                          >
                            {/* Header */}
                            <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2">
                              <div className="flex items-start gap-2 min-w-0">
                                <input
                                  type="checkbox"
                                  checked={isSelectedForRoute}
                                  onChange={() => toggleRouteDelivery(order.id)}
                                  title={
                                    isRouteEligible
                                      ? 'Selecionar pedido para rota e/ou impressão de etiquetas'
                                      : 'Selecionar pedido (ex.: impressão de etiquetas)'
                                  }
                                  aria-label={`Selecionar pedido ${order.numeroPedido}`}
                                  className="mt-0.5 w-3.5 h-3.5 rounded border-slate-300 text-brand-600 focus:ring-brand-500 cursor-pointer"
                                />
                                <div className="min-w-0">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onOpenOrderInPedidos?.(order, true);
                                    }}
                                    title={`Editar pedido ${order.numeroPedido}`}
                                    className="text-xs font-mono font-bold text-slate-900 hover:text-brand-700 hover:underline cursor-pointer text-left block truncate"
                                  >
                                    {order.numeroPedido}
                                  </button>
                                  <div className="flex items-center gap-1 min-w-0">
                                    <span className="text-[10px] text-slate-500 truncate">
                                      Destino: {destUnit?.nome || 'Unidade'}
                                    </span>
                                    {isPickup && (
                                      <span className="text-[9px] font-bold px-1.5 py-0.2 rounded-full bg-teal-50 text-teal-800 border border-teal-200 shrink-0">
                                        Retirada
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>
                              <div className="flex items-center gap-1 text-[10px] font-mono font-semibold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200 shrink-0">
                                <Clock className="w-3 h-3 text-amber-600" />
                                <span>
                                  {new Date(order.dataHoraEntrega).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}{' '}
                                  {new Date(order.dataHoraEntrega).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                                </span>
                              </div>
                            </div>

                            {/* Customer, Phone & Address */}
                            <div className="space-y-1 min-w-0">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onOpenCustomerInClientes?.(order);
                                }}
                                title={`Editar cliente ${order.clienteNome}`}
                                className="text-xs font-bold text-slate-900 hover:text-brand-700 hover:underline cursor-pointer text-left block truncate max-w-full"
                              >
                                {order.clienteNome}
                              </button>

                              {hasPhone ? (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openWhatsAppUrl(order.clienteTelefone);
                                  }}
                                  title="Abrir WhatsApp do cliente"
                                  className="inline-flex items-center gap-1 text-[11px] font-mono text-emerald-700 hover:text-emerald-800 hover:underline cursor-pointer"
                                >
                                  <Phone className="w-3 h-3 shrink-0" />
                                  <span>{order.clienteTelefone}</span>
                                </button>
                              ) : (
                                <div className="flex items-center gap-1 text-[11px] font-mono text-slate-500">
                                  <Phone className="w-3 h-3 shrink-0" />
                                  <span>{order.clienteTelefone || 'Sem telefone'}</span>
                                </div>
                              )}

                              {isPickup ? (
                                <div className="flex items-start gap-1.5 text-[11px] text-teal-900 bg-teal-50/70 p-1.5 rounded-lg border border-teal-200">
                                  <Store className="w-3 h-3 text-teal-600 shrink-0 mt-0.5" />
                                  <span className="leading-tight truncate">
                                    Retirada na loja: {destUnit?.nome || 'Unidade'}
                                  </span>
                                </div>
                              ) : hasAddress ? (
                                <a
                                  href={buildSingleDeliveryRouteUrl(order)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onClick={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    handleOpenSingleDeliveryRoute(order);
                                  }}
                                  title={`Ver rota no Google Maps: ${destUnit?.nome || 'Unidade'} → ${order.enderecoEntrega}`}
                                  className="flex items-start gap-1.5 text-[11px] text-slate-700 hover:text-brand-700 bg-slate-50 hover:bg-sky-50/70 p-1.5 rounded-lg border border-slate-200 hover:border-sky-300 transition-colors group"
                                >
                                  <MapPin className="w-3 h-3 text-rose-500 shrink-0 mt-0.5" />
                                  <span className="leading-tight line-clamp-2 flex-1 group-hover:underline">
                                    {order.enderecoEntrega}
                                  </span>
                                  <ExternalLink className="w-3 h-3 text-slate-400 group-hover:text-brand-600 shrink-0 mt-0.5" />
                                </a>
                              ) : (
                                <div className="flex items-start gap-1.5 text-[11px] text-slate-400 bg-slate-50 p-1.5 rounded-lg border border-slate-200">
                                  <MapPin className="w-3 h-3 text-slate-400 shrink-0 mt-0.5" />
                                  <span>Endereço não informado</span>
                                </div>
                              )}
                            </div>

                            {/* Financial */}
                            <div className="flex items-center justify-between gap-2 text-[11px] bg-emerald-50/60 px-2 py-1 rounded-lg border border-emerald-100">
                              <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full border ${PAYMENT_STATUS_BADGE_CLASSES[payStatus]}`}>
                                {payStatus === 'PAGO' ? 'Pago' : `Cobrar R$ ${formatCurrencyBR(remaining)}`}
                              </span>
                              <span className="font-mono font-bold text-emerald-900">
                                R$ {formatCurrencyBR(order.valorTotal)}
                              </span>
                            </div>

                            {/* Footer: Stage switcher + compact actions */}
                            <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-slate-100">
                              <div className="relative flex-1 min-w-0 h-8 bg-slate-50 border border-slate-200 rounded-lg pr-6 flex items-center">
                                <select
                                  value={order.status}
                                  onChange={(e) => {
                                    const nextStatus = e.target.value as OrderStatus;
                                    if (nextStatus !== order.status) {
                                      setPendingStatusConfirm({ order, nextStatus });
                                    }
                                  }}
                                  aria-label={`Estágio do pedido ${order.numeroPedido}`}
                                  className="appearance-none bg-transparent w-full h-full pl-2 pr-4 -mr-4 text-[11px] font-bold text-slate-800 focus:outline-none cursor-pointer"
                                >
                                  {isPickup ? (
                                    <>
                                      <option value="PRONTO">Retirada</option>
                                      <option value="ENTREGUE">Entregue</option>
                                      <option value="CANCELADO">Cancelado</option>
                                    </>
                                  ) : (
                                    <>
                                      <option value="PRONTO">Entrega</option>
                                      <option value="EM_ROTA">Em Rota</option>
                                      <option value="ENTREGUE">Entregue</option>
                                      <option value="CANCELADO">Cancelado</option>
                                    </>
                                  )}
                                </select>
                                <ChevronDown className="w-3 h-3 text-slate-400 pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2" />
                              </div>

                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  const msg = formatStatusNotificationMessage(order, order.status, products, units);
                                  dispatchWhatsAppMessage(order.clienteTelefone, msg);
                                }}
                                title={`Notificar cliente no WhatsApp (${order.status})`}
                                aria-label="Notificar cliente no WhatsApp"
                                className="h-8 w-8 p-0 flex items-center justify-center rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 shrink-0 cursor-pointer"
                              >
                                <MessageSquare className="w-3.5 h-3.5" />
                              </button>

                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handlePrint(order, 'receipt');
                                }}
                                title="Imprimir Comprovante"
                                aria-label="Imprimir Comprovante"
                                className="h-8 w-8 p-0 flex items-center justify-center rounded-lg bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 shrink-0 cursor-pointer"
                              >
                                <Printer className="w-3.5 h-3.5" />
                              </button>

                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handlePrint(order, 'label');
                                }}
                                title="Imprimir Etiqueta"
                                aria-label="Imprimir Etiqueta"
                                className="hidden md:flex h-8 w-8 p-0 items-center justify-center rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 shrink-0 cursor-pointer"
                              >
                                <Tag className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          );
        })() : pendingDeliveries.length === 0 ? (
          <div className="py-16 text-center text-slate-400 bg-white rounded-xl border border-slate-200">
            <CheckCircle className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
            <p className="text-sm font-semibold text-slate-700">Nenhuma entrega encontrada para esta data!</p>
            <p className="text-xs text-slate-500">Altere o filtro de data acima ou aguarde novos pedidos.</p>
          </div>
        ) : viewMode === 'CARDS' ? (
          <div className="space-y-6">
            {groupedDeliveries.map(group => {
              const groupExpanded = isGroupExpanded(`g:${group.label}`, groupBy !== 'NENHUM');
              return (
              <div key={group.label} className="space-y-4">
                {groupBy !== 'NENHUM' && (
                  <button
                    type="button"
                    onClick={() => toggleGroup(`g:${group.label}`)}
                    className="w-full flex items-center justify-between px-3 py-2 bg-emerald-50 hover:bg-emerald-100/80 border border-emerald-200/80 rounded-lg cursor-pointer transition-colors"
                  >
                    <h2 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                      {groupExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                      <span>{group.label}</span>
                    </h2>
                    <span className="text-[11px] font-mono font-semibold text-slate-600">
                      {group.totalCount} entrega(s)
                    </span>
                  </button>
                )}

                {groupExpanded && group.subGroups.map(sub => {
                  const subKey = `s:${group.label}|${sub.subLabel || 'all'}`;
                  const subExpanded = !sub.subLabel || isGroupExpanded(subKey, groupBy !== 'NENHUM');
                  return (
                  <div key={sub.subLabel || 'all'} className="space-y-3">
                    {sub.subLabel && (
                      <button
                        type="button"
                        onClick={() => toggleGroup(subKey)}
                        className="w-full flex items-center justify-between bg-emerald-50/60 hover:bg-emerald-100/60 px-3 py-1.5 rounded-lg border border-emerald-200/60 cursor-pointer transition-colors"
                      >
                        <span className="text-[11px] font-mono font-bold text-slate-700 inline-flex items-center gap-1.5">
                          {subExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                          <span>{sub.subLabel}</span>
                        </span>
                        <span className="text-[11px] font-mono font-semibold text-slate-600">
                          {sub.items.length} entrega(s)
                        </span>
                      </button>
                    )}

                    {subExpanded && (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      {sub.items.map(order => {
                        const unit = units.find(u => u.id === order.unidadeOrigemId);
                        const destUnit = resolveDestinationUnit(order);
                        const isDelivered = order.status === 'ENTREGUE';
                        const isCancelled = order.status === 'CANCELADO';
                        const isLockedStatus = isDelivered || isCancelled;
                        const isSelectedForRoute = selectedDeliveryIds.includes(order.id);
                        const hasPhone = Boolean(normalizePhoneForWhatsApp(order.clienteTelefone));
                        const hasAddress = Boolean((order.enderecoEntrega || '').trim());

                        return (
                          <div
                            key={order.id}
                            className={`rounded-xl p-4 shadow-xs flex flex-col justify-between transition-colors border min-w-0 overflow-hidden ${
                              ORDER_CARD_STATUS_STYLES[order.status]
                            } ${
                              !isLockedStatus && isSelectedForRoute
                                ? 'ring-2 ring-brand-500/40 border-brand-500'
                                : ''
                            }`}
                          >
                            <div className="space-y-3">
                              {/* Header */}
                              <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                                <div className="flex items-start gap-2">
                                  <input
                                    type="checkbox"
                                    disabled={isLockedStatus}
                                    checked={!isLockedStatus && isSelectedForRoute}
                                    onChange={() => toggleRouteDelivery(order.id)}
                                    title={
                                      isLockedStatus
                                        ? 'Pedido entregue ou cancelado não pode ser selecionado para a rota'
                                        : 'Incluir esta entrega no roteirizador Google Maps'
                                    }
                                    className={`mt-0.5 w-3.5 h-3.5 rounded border-slate-300 text-brand-600 focus:ring-brand-500 ${
                                      isLockedStatus ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'
                                    }`}
                                  />
                                  <div>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        onOpenOrderInPedidos?.(order, true);
                                      }}
                                      title={`Editar pedido ${order.numeroPedido}`}
                                      className="text-xs font-mono font-bold text-slate-900 hover:text-brand-700 hover:underline cursor-pointer text-left"
                                    >
                                      {order.numeroPedido}
                                    </button>
                                    {!hideLojaCard && (
                                      <span className="text-[10px] text-slate-500 block font-medium">Origem: {unit?.nome}</span>
                                    )}
                                  </div>
                                </div>
                                <div className="flex items-center gap-1 text-xs font-mono font-semibold text-amber-700 bg-amber-50 px-2.5 py-1 rounded-lg border border-amber-200">
                                  <Clock className="w-3.5 h-3.5 text-amber-600" />
                                  <span>
                                    {!hideEntrega && (
                                      <>
                                        {new Date(order.dataHoraEntrega).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}{' '}
                                      </>
                                    )}
                                    {new Date(order.dataHoraEntrega).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                                  </span>
                                </div>
                              </div>

                              {/* Recipient Details */}
                              <div>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onOpenCustomerInClientes?.(order);
                                  }}
                                  title={`Editar cliente ${order.clienteNome}`}
                                  className="text-sm font-bold text-slate-900 hover:text-brand-700 hover:underline cursor-pointer text-left block max-w-full truncate"
                                >
                                  {order.clienteNome}
                                </button>
                                <div className="flex items-center gap-1.5 text-xs text-slate-600 mt-1">
                                  <Phone className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                  {hasPhone ? (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        openWhatsAppUrl(order.clienteTelefone);
                                      }}
                                      title="Abrir WhatsApp do cliente"
                                      className="font-mono text-emerald-700 hover:text-emerald-800 hover:underline cursor-pointer"
                                    >
                                      {order.clienteTelefone}
                                    </button>
                                  ) : (
                                    <span className="font-mono">{order.clienteTelefone}</span>
                                  )}
                                </div>
                                {hasAddress ? (
                                  <a
                                    href={buildSingleDeliveryRouteUrl(order)}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    onClick={(e) => {
                                      e.preventDefault();
                                      e.stopPropagation();
                                      handleOpenSingleDeliveryRoute(order);
                                    }}
                                    title={`Ver rota no Google Maps: ${destUnit?.nome || 'Unidade'} → ${order.enderecoEntrega}`}
                                    className="flex items-start gap-1.5 text-xs text-slate-700 hover:text-brand-700 mt-1.5 bg-white/80 hover:bg-sky-50/70 p-2 rounded-lg border border-slate-200 hover:border-sky-300 transition-colors group"
                                  >
                                    <MapPin className="w-3.5 h-3.5 text-rose-500 shrink-0 mt-0.5" />
                                    <span className="leading-tight flex-1 group-hover:underline">{order.enderecoEntrega}</span>
                                    <ExternalLink className="w-3.5 h-3.5 text-slate-400 group-hover:text-brand-600 shrink-0 mt-0.5" />
                                  </a>
                                ) : (
                                  <div className="flex items-start gap-1.5 text-xs text-slate-700 mt-1.5 bg-white/80 p-2 rounded-lg border border-slate-200">
                                    <MapPin className="w-3.5 h-3.5 text-rose-500 shrink-0 mt-0.5" />
                                    <span className="leading-tight">Endereço não informado</span>
                                  </div>
                                )}
                              </div>

                              {/* Items Checklist Preview */}
                              <div className="border-t border-slate-100 pt-2 text-xs">
                                <span className="text-[10px] font-mono uppercase font-semibold text-slate-400 block mb-1">
                                  Itens para Conferência:
                                </span>
                                <ul className="space-y-1">
                                  {order.itens.map(item => (
                                    <li key={item.id} className="flex items-center justify-between text-slate-700">
                                      <span>• {item.quantidade}x {prodMap.get(item.produtoId)?.descricao}</span>
                                      <span className="font-mono text-[11px] text-slate-500">R$ {formatCurrencyBR(item.subtotal)}</span>
                                    </li>
                                  ))}
                                </ul>
                              </div>

                              {/* Financial Summary */}
                              {(() => {
                                const payStatus = getEffectivePaymentStatus(order);
                                const remaining = getOrderRemainingAmount(order);
                                return (
                                  <div className="bg-emerald-50/60 p-2 rounded-lg border border-emerald-100 space-y-1 text-xs">
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="text-emerald-900 font-semibold uppercase text-[10px]">
                                        {order.formaPagamento} {order.trocoPara ? `(Troco p/ R$ ${formatCurrencyBR(order.trocoPara)})` : ''}
                                      </span>
                                      <span className="font-mono font-bold text-emerald-900 text-sm">
                                        R$ {formatCurrencyBR(order.valorTotal)}
                                      </span>
                                    </div>
                                    <div className="flex items-center justify-between gap-2 pt-0.5 border-t border-emerald-200/60">
                                      <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full border ${PAYMENT_STATUS_BADGE_CLASSES[payStatus]}`}>
                                        {PAYMENT_STATUS_LABELS[payStatus]}
                                      </span>
                                      <span className="text-[11px] font-mono font-bold text-slate-800">
                                        {payStatus === 'PAGO'
                                          ? 'Nada a cobrar'
                                          : `Cobrar: R$ ${formatCurrencyBR(remaining)}`}
                                      </span>
                                    </div>
                                  </div>
                                );
                              })()}
                            </div>

                            {/* Actions */}
                            <div className="mt-4 pt-3 border-t border-slate-100 space-y-2">
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    const msg = formatStatusNotificationMessage(order, order.status, products, units);
                                    dispatchWhatsAppMessage(order.clienteTelefone, msg);
                                  }}
                                  className="flex-1 min-w-0 h-9 flex items-center justify-center gap-1 px-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-[11px] font-semibold rounded-lg transition-colors cursor-pointer"
                                  title={`Notificar cliente no WhatsApp (${order.status})`}
                                >
                                  <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                                  <span className="truncate">WhatsApp</span>
                                </button>

                                {order.clienteTelefone && (
                                  <a
                                    href={`tel:${order.clienteTelefone.replace(/[^\d+]/g, '')}`}
                                    className="md:hidden flex-1 min-w-0 h-9 flex items-center justify-center gap-1 px-2 bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 text-[11px] font-semibold rounded-lg transition-colors"
                                    title="Ligar para cliente"
                                  >
                                    <Phone className="w-3.5 h-3.5 shrink-0" />
                                    <span className="truncate">Ligar</span>
                                  </a>
                                )}

                                {order.enderecoEntrega && (
                                  <a
                                    href={buildSingleDeliveryRouteUrl(order)}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    onClick={(e) => {
                                      e.preventDefault();
                                      e.stopPropagation();
                                      handleOpenSingleDeliveryRoute(order);
                                    }}
                                    className="md:hidden flex-1 min-w-0 h-9 flex items-center justify-center gap-1 px-2 bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 text-[11px] font-semibold rounded-lg transition-colors"
                                    title={`Ver rota no Google Maps (${destUnit?.nome || 'Unidade'} → ${order.enderecoEntrega})`}
                                  >
                                    <MapPin className="w-3.5 h-3.5 shrink-0" />
                                    <span className="truncate">Mapa</span>
                                  </a>
                                )}

                                <button
                                  type="button"
                                  onClick={() => handlePrint(order, 'receipt')}
                                  className="flex-1 min-w-0 flex h-9 items-center justify-center gap-1 px-2 bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 text-[11px] font-semibold rounded-lg transition-colors cursor-pointer"
                                  title="Imprimir Comprovante"
                                  aria-label="Imprimir Comprovante"
                                >
                                  <Printer className="w-3.5 h-3.5 shrink-0" />
                                  <span className="hidden md:inline truncate">Comprovante</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handlePrint(order, 'label')}
                                  className="hidden md:flex flex-1 min-w-0 h-9 items-center justify-center gap-1 px-2 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-semibold rounded-lg transition-colors cursor-pointer"
                                  title="Imprimir Etiqueta Adesiva Colorida"
                                >
                                  <Tag className="w-3.5 h-3.5 shrink-0" />
                                  <span className="truncate">Etiqueta</span>
                                </button>
                              </div>

                              <button
                                type="button"
                                disabled={isLockedStatus}
                                onClick={() => {
                                  if (isLockedStatus) return;
                                  const nextStatus: OrderStatus = order.status === 'EM_ROTA' ? 'ENTREGUE' : 'EM_ROTA';
                                  setPendingStatusConfirm({ order, nextStatus });
                                }}
                                className={`w-full h-9 flex items-center justify-center gap-1.5 px-3 text-xs font-bold rounded-lg shadow-2xs transition-colors ${
                                  isLockedStatus
                                    ? 'bg-red-600 text-white opacity-90 cursor-not-allowed'
                                    : order.status === 'EM_ROTA'
                                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer'
                                    : 'bg-brand-600 hover:bg-brand-700 text-white cursor-pointer'
                                }`}
                              >
                                {isDelivered
                                  ? 'Entregue'
                                  : isCancelled
                                  ? 'Cancelado'
                                  : order.status === 'EM_ROTA'
                                  ? 'Concluir Entrega'
                                  : 'Despachar'}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    )}
                  </div>
                  );
                })}
              </div>
              );
            })}
          </div>
        ) : (
          <div className="bg-white border border-[#e2e8f0] rounded-xl shadow-xs overflow-auto max-w-full max-h-full min-h-0">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="sticky top-0 z-10 bg-[#f8f9ff] border-b border-[#e2e8f0] text-[11px] font-mono font-semibold uppercase text-slate-500 tracking-wider">
                <tr>
                  <th className="py-3 px-3 w-8 text-center">Rota</th>
                  <th className="py-3 px-4">
                    <ColumnFilterSortHeader
                      label="Pedido"
                      sortValue={sortBy}
                      onSortChange={(v) => setSortBy(v as typeof sortBy)}
                      sortOptions={[
                        { value: 'PEDIDO_ASC', label: 'Pedido (A-Z)', direction: 'asc' },
                        { value: 'PEDIDO_DESC', label: 'Pedido (Z-A)', direction: 'desc' },
                      ]}
                    />
                  </th>
                  <th className="py-3 px-4">
                    <ColumnFilterSortHeader
                      label="Cliente"
                      sortValue={sortBy}
                      onSortChange={(v) => setSortBy(v as typeof sortBy)}
                      sortOptions={[
                        { value: 'CLIENTE_ASC', label: 'Cliente (A-Z)', direction: 'asc' },
                        { value: 'CLIENTE_DESC', label: 'Cliente (Z-A)', direction: 'desc' },
                      ]}
                      searchValue={searchTerm}
                      searchPlaceholder="Pedido, cliente ou endereço..."
                      onSearchChange={setSearchTerm}
                    />
                  </th>
                  <th className="py-3 px-4">
                    <ColumnFilterSortHeader
                      label="Endereço"
                      sortValue={sortBy}
                      onSortChange={(v) => setSortBy(v as typeof sortBy)}
                      sortOptions={[
                        { value: 'ENDERECO_ASC', label: 'Endereço (A-Z)', direction: 'asc' },
                        { value: 'ENDERECO_DESC', label: 'Endereço (Z-A)', direction: 'desc' },
                      ]}
                    />
                  </th>
                  {!hideEntrega && (
                    <th className="py-3 px-4">
                      <ColumnFilterSortHeader
                        label="Entrega"
                        sortValue={sortBy}
                        onSortChange={(v) => setSortBy(v as typeof sortBy)}
                        sortOptions={[
                          { value: 'ENTREGA_ASC', label: 'Data/Turno Entrega ↑', direction: 'asc' },
                          { value: 'ENTREGA_DESC', label: 'Data/Turno Entrega ↓', direction: 'desc' },
                        ]}
                        filterTitle="Data da Entrega"
                        filterValue={dateFilterMode}
                        onFilterChange={(v) => setDateFilterMode(v as 'TODAS' | 'ATRASADOS' | 'HOJE' | 'AMANHA' | 'PROXIMOS_7_DIAS' | 'DATA')}
                        filterOptions={[
                          { value: 'TODAS', label: 'Todo o Período' },
                          { value: 'ATRASADOS', label: 'Atrasados' },
                          { value: 'HOJE', label: 'Hoje' },
                          { value: 'AMANHA', label: 'Amanhã' },
                          { value: 'PROXIMOS_7_DIAS', label: 'Próx. 7 dias' },
                          { value: 'DATA', label: 'Data Específica' },
                        ]}
                        customFilterContent={
                          dateFilterMode === 'DATA' ? (
                            <div className="space-y-1">
                              <span className="text-[10px] font-mono font-bold uppercase text-slate-400 block">
                                Data específica
                              </span>
                              <input
                                type="date"
                                value={customDate}
                                onChange={(e) => {
                                  setCustomDate(e.target.value);
                                  setDateFilterMode('DATA');
                                }}
                                aria-label="Selecionar data de entrega"
                                className="w-full h-8 px-2 rounded-lg text-xs font-mono border border-blue-400 bg-blue-50 text-blue-900 font-bold"
                              />
                            </div>
                          ) : undefined
                        }
                        isCustomFilterActive={dateFilterMode === 'DATA'}
                      />
                    </th>
                  )}
                  {!hideStatus && (
                    <th className="py-3 px-4">
                      <ColumnFilterSortHeader
                        label="Status"
                        sortValue={sortBy}
                        onSortChange={(v) => setSortBy(v as typeof sortBy)}
                        sortOptions={[
                          { value: 'STATUS_ASC', label: 'Pronto → Entregue', direction: 'asc' },
                          { value: 'STATUS_DESC', label: 'Entregue → Pronto', direction: 'desc' },
                        ]}
                        filterTitle="Status"
                        filterValue={statusFilter}
                        filterDefaultValue="SEM_ENTREGUES"
                        onFilterChange={(v) => setStatusFilter(v as 'SEM_ENTREGUES' | 'SO_ENTREGUES' | 'SO_CANCELADOS' | 'SEM_FILTRO')}
                        filterOptions={[
                          { value: 'SEM_ENTREGUES', label: 'Sem Entregues' },
                          { value: 'SO_ENTREGUES', label: 'Só Entregues' },
                          { value: 'SO_CANCELADOS', label: 'Só Cancelados' },
                          { value: 'SEM_FILTRO', label: 'Todas' },
                        ]}
                      />
                    </th>
                  )}
                  <th className="py-3 px-4 text-right">
                    <ColumnFilterSortHeader
                      label="Total"
                      align="right"
                      sortValue={sortBy}
                      onSortChange={(v) => setSortBy(v as typeof sortBy)}
                      sortOptions={[
                        { value: 'VALOR_DESC', label: 'Maior Valor ↓', direction: 'desc' },
                        { value: 'VALOR_ASC', label: 'Menor Valor ↑', direction: 'asc' },
                      ]}
                    />
                  </th>
                  <th className="py-3 px-4 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e2e8f0]">
                {groupedDeliveries.map(group => {
                  const groupExpanded = isGroupExpanded(`tg:${group.label}`, groupBy !== 'NENHUM');
                  return (
                  <React.Fragment key={group.label}>
                    {groupBy !== 'NENHUM' && (
                      <tr
                        onClick={() => toggleGroup(`tg:${group.label}`)}
                        className="bg-emerald-50 hover:bg-emerald-100/80 cursor-pointer transition-colors"
                      >
                        <td colSpan={visibleScreenCols} className="py-2 px-4 text-[11px] font-mono font-bold uppercase tracking-wider text-slate-700">
                          <span className="inline-flex items-center gap-1.5">
                            {groupExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                            <span>{group.label} ({group.totalCount})</span>
                          </span>
                        </td>
                      </tr>
                    )}
                    {groupExpanded && group.subGroups.map(sub => {
                      const subKey = `ts:${group.label}|${sub.subLabel || 'all'}`;
                      const subExpanded = !sub.subLabel || isGroupExpanded(subKey, groupBy !== 'NENHUM');
                      return (
                      <React.Fragment key={sub.subLabel || 'all'}>
                        {sub.subLabel && (
                          <tr
                            onClick={() => toggleGroup(subKey)}
                            className="bg-emerald-50/60 hover:bg-emerald-100/60 cursor-pointer transition-colors"
                          >
                            <td colSpan={visibleScreenCols} className="py-1.5 px-6 text-[11px] font-mono font-semibold text-slate-600">
                              <span className="inline-flex items-center gap-1.5">
                                {subExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                                <span>{sub.subLabel} ({sub.items.length})</span>
                              </span>
                            </td>
                          </tr>
                        )}
                        {subExpanded && sub.items.map(order => {
                          const destUnit = resolveDestinationUnit(order);
                          const isDelivered = order.status === 'ENTREGUE';
                          const isCancelled = order.status === 'CANCELADO';
                          const isLockedStatus = isDelivered || isCancelled;
                          const isSelectedForRoute = selectedDeliveryIds.includes(order.id);
                          const hasPhone = Boolean(normalizePhoneForWhatsApp(order.clienteTelefone));
                          const hasAddress = Boolean((order.enderecoEntrega || '').trim());
                          return (
                            <tr
                              key={order.id}
                              className={
                                isDelivered
                                  ? 'bg-emerald-50/70'
                                  : isCancelled
                                  ? 'bg-rose-50/60'
                                  : isSelectedForRoute
                                  ? 'bg-brand-50/40'
                                  : 'hover:bg-slate-50/80'
                              }
                            >
                              <td className="py-3 px-3 text-center">
                                <input
                                  type="checkbox"
                                  disabled={isLockedStatus}
                                  checked={!isLockedStatus && isSelectedForRoute}
                                  onChange={() => toggleRouteDelivery(order.id)}
                                  title={
                                    isLockedStatus
                                      ? 'Pedido entregue ou cancelado não pode ser selecionado para a rota'
                                      : 'Incluir esta entrega no roteirizador Google Maps'
                                  }
                                  className={`w-3.5 h-3.5 rounded border-slate-300 text-brand-600 focus:ring-brand-500 ${
                                    isLockedStatus ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'
                                  }`}
                                />
                              </td>
                              <td className="py-3 px-4 font-mono font-bold text-slate-900">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onOpenOrderInPedidos?.(order, true);
                                  }}
                                  title={`Editar pedido ${order.numeroPedido}`}
                                  className="hover:text-brand-700 hover:underline cursor-pointer text-left"
                                >
                                  {order.numeroPedido}
                                </button>
                              </td>
                              <td className="py-3 px-4">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onOpenCustomerInClientes?.(order);
                                  }}
                                  title={`Editar cliente ${order.clienteNome}`}
                                  className="font-semibold text-slate-900 hover:text-brand-700 hover:underline cursor-pointer text-left block"
                                >
                                  {order.clienteNome}
                                </button>
                                {hasPhone ? (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      openWhatsAppUrl(order.clienteTelefone);
                                    }}
                                    title="Abrir WhatsApp do cliente"
                                    className="text-[11px] font-mono text-emerald-700 hover:text-emerald-800 hover:underline cursor-pointer"
                                  >
                                    {order.clienteTelefone}
                                  </button>
                                ) : (
                                  <div className="text-[11px] font-mono text-slate-500">{order.clienteTelefone}</div>
                                )}
                              </td>
                              <td className="py-3 px-4 text-slate-600 max-w-xs">
                                {hasAddress ? (
                                  <a
                                    href={buildSingleDeliveryRouteUrl(order)}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    onClick={(e) => {
                                      e.preventDefault();
                                      e.stopPropagation();
                                      handleOpenSingleDeliveryRoute(order);
                                    }}
                                    title={`Ver rota no Google Maps: ${destUnit?.nome || 'Unidade'} → ${order.enderecoEntrega}`}
                                    className="inline-flex items-center gap-1 text-slate-700 hover:text-brand-700 hover:underline max-w-full"
                                  >
                                    <span className="truncate">{order.enderecoEntrega}</span>
                                    <ExternalLink className="w-3 h-3 shrink-0 text-slate-400" />
                                  </a>
                                ) : (
                                  '-'
                                )}
                              </td>
                              {!hideEntrega && (
                              <td className="py-3 px-4 font-mono text-slate-700">
                                {formatDeliveryTimeRange(order.dataHoraEntrega, order.dataHoraEntregaFim, {
                                  tipoEntrega: order.tipoEntrega,
                                  turnoEntrega: order.tipoEntrega === 'DELIVERY' ? order.turnoEntrega : undefined
                                })}
                              </td>
                              )}
                              {!hideStatus && (
                              <td className="py-3 px-4 font-mono text-[11px] font-bold">{order.status}</td>
                              )}
                              <td className="py-3 px-4 text-right font-mono font-bold text-slate-900">
                                <div>R$ {formatCurrencyBR(order.valorTotal)}</div>
                                {(() => {
                                  const payStatus = getEffectivePaymentStatus(order);
                                  const remaining = getOrderRemainingAmount(order);
                                  return (
                                    <span className={`inline-block mt-0.5 text-[10px] font-sans font-semibold px-1.5 py-0.5 rounded-full border ${PAYMENT_STATUS_BADGE_CLASSES[payStatus]}`}>
                                      {payStatus === 'PAGO' ? 'Pago' : `Cobrar R$ ${formatCurrencyBR(remaining)}`}
                                    </span>
                                  );
                                })()}
                              </td>
                              <td className="py-3 px-4 text-right">
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const msg = formatStatusNotificationMessage(order, order.status, products, units);
                                      dispatchWhatsAppMessage(order.clienteTelefone, msg);
                                    }}
                                    className="p-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded"
                                    title={`Notificar cliente no WhatsApp (${order.status})`}
                                  >
                                    <MessageSquare className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    onClick={() => handlePrint(order, 'receipt')}
                                    className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-[11px] font-semibold"
                                  >
                                    Comprovante
                                  </button>
                                  <button
                                    disabled={isLockedStatus}
                                    onClick={() => {
                                      if (isLockedStatus) return;
                                      const nextStatus: OrderStatus = order.status === 'EM_ROTA' ? 'ENTREGUE' : 'EM_ROTA';
                                      setPendingStatusConfirm({ order, nextStatus });
                                    }}
                                    className={`px-2.5 py-1 rounded text-[11px] font-bold ${
                                      isLockedStatus
                                        ? 'bg-red-600 text-white cursor-not-allowed'
                                        : order.status === 'EM_ROTA'
                                        ? 'bg-emerald-600 text-white'
                                        : 'bg-brand-600 text-white'
                                    }`}
                                  >
                                    {isDelivered
                                      ? 'Entregue'
                                      : isCancelled
                                      ? 'Cancelado'
                                      : order.status === 'EM_ROTA'
                                      ? 'Concluir'
                                      : 'Despachar'}
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </React.Fragment>
                      );
                    })}
                  </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* PRINT DELIVERIES REPORT (When printMode === 'report') */}
      {printMode === 'report' && (
        <div id="print-report-area" className="hidden print:block p-6 bg-white text-slate-900">
          <PrintReportHeader
            title="Entregas"
            badge={
              groupBy === 'LOJA_DATA_TURNO'
                ? 'Loja/Unidade → Data/Turno'
                : groupBy === 'LOJA'
                ? 'Por Loja / Unidade'
                : groupBy === 'REGIAO'
                ? 'Por Região / Bairro'
                : groupBy === 'STATUS'
                ? 'Por Status'
                : 'Geral'
            }
            subtitle={`${pendingDeliveries.length} entrega(s)`}
          />
          <table className="w-full text-left text-xs border-collapse mt-4">
            <thead className="bg-slate-100 border-b border-slate-300 text-[10px] font-mono uppercase text-slate-700">
              <tr>
                <th className="py-2 px-3">Pedido</th>
                <th className="py-2 px-3">Cliente</th>
                <th className="py-2 px-3">Endereço</th>
                {!hideEntrega && <th className="py-2 px-3">Entrega</th>}
                {!hideStatus && <th className="py-2 px-3">Status</th>}
                <th className="py-2 px-3 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {groupedDeliveries.map(group => (
                <React.Fragment key={group.label}>
                  {groupBy !== 'NENHUM' && (
                    <tr className="bg-slate-100">
                      <td colSpan={visiblePrintCols} className="py-1.5 px-3 font-mono font-bold text-[11px] uppercase text-slate-800">
                        {group.label} ({group.totalCount})
                      </td>
                    </tr>
                  )}
                  {group.subGroups.map(sub => (
                    <React.Fragment key={sub.subLabel || 'all'}>
                      {sub.subLabel && (
                        <tr className="bg-slate-50">
                          <td colSpan={visiblePrintCols} className="py-1 px-5 font-mono font-semibold text-[10px] text-slate-700">
                            {sub.subLabel} ({sub.items.length})
                          </td>
                        </tr>
                      )}
                      {sub.items.map(order => (
                        <tr key={order.id}>
                          <td className="py-2 px-3 font-mono font-bold">{order.numeroPedido}</td>
                          <td className="py-2 px-3">{order.clienteNome} ({order.clienteTelefone})</td>
                          <td className="py-2 px-3">{order.enderecoEntrega || '-'}</td>
                          {!hideEntrega && (
                          <td className="py-2 px-3 font-mono">
                            {new Date(order.dataHoraEntrega).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}
                          </td>
                          )}
                          {!hideStatus && (
                          <td className="py-2 px-3 font-mono">{order.status}</td>
                          )}
                          <td className="py-2 px-3 text-right font-mono font-bold">R$ {formatCurrencyBR(order.valorTotal)}</td>
                        </tr>
                      ))}
                    </React.Fragment>
                  ))}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* PRINT SLIP / RECEIPT TEMPLATE (Hidden on screen, visible only when printing) */}
      {printMode === 'receipt' && selectedOrderForPrint && (
        <div id="print-area" className="hidden print:block p-4 max-w-sm mx-auto font-mono text-xs text-black bg-white">
          <div className="text-center pb-3 border-b-2 border-dashed border-black">
            <img
              src="/logo.jpg"
              alt="Beju Caramelos"
              className="w-14 h-14 mx-auto mb-2 rounded-full object-cover"
            />
            <h2 className="text-base font-bold uppercase tracking-wider">Beju Caramelos</h2>
            <p className="text-[10px]">Romaneio de Entrega</p>
            <p className="text-[10px] mt-1 font-bold">PEDIDO: {selectedOrderForPrint.numeroPedido}</p>
            <p className="text-[10px]">{new Date().toLocaleString('pt-BR')}</p>
          </div>

          <div className="py-3 border-b-2 border-dashed border-black space-y-1">
            <p><strong>DESTINATÁRIO:</strong> {selectedOrderForPrint.clienteNome}</p>
            <p><strong>TEL:</strong> {selectedOrderForPrint.clienteTelefone}</p>
            <p><strong>ENDEREÇO:</strong> {selectedOrderForPrint.enderecoEntrega}</p>
            <p>
              <strong>ENTREGA:</strong>{' '}
              {new Date(selectedOrderForPrint.dataHoraEntrega).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}
            </p>
          </div>

          <div className="py-3 border-b-2 border-dashed border-black">
            <p className="font-bold mb-1">ITENS DO PEDIDO:</p>
            {selectedOrderForPrint.itens.map((item, idx) => (
              <div key={idx} className="flex justify-between py-0.5">
                <span>[ ] {item.quantidade}x {prodMap.get(item.produtoId)?.descricao}</span>
                <span>R$ {formatCurrencyBR(item.subtotal)}</span>
              </div>
            ))}
          </div>

          <div className="py-3 border-b-2 border-dashed border-black space-y-1">
            <div className="flex justify-between">
              <span>Subtotal:</span>
              <span>R$ {formatCurrencyBR(selectedOrderForPrint.valorSubtotal)}</span>
            </div>
            <div className="flex justify-between">
              <span>Taxa Entrega:</span>
              <span>R$ {formatCurrencyBR(selectedOrderForPrint.taxaEntrega)}</span>
            </div>
            {selectedOrderForPrint.desconto > 0 && (
              <div className="flex justify-between">
                <span>Desconto:</span>
                <span>-R$ {formatCurrencyBR(selectedOrderForPrint.desconto)}</span>
              </div>
            )}
            <div className="flex justify-between text-sm font-bold pt-1">
              <span>TOTAL:</span>
              <span>R$ {formatCurrencyBR(selectedOrderForPrint.valorTotal)}</span>
            </div>
            <p className="pt-1"><strong>FORMA PAGTO:</strong> {selectedOrderForPrint.formaPagamento.toUpperCase()}</p>
            {(() => {
              const payStatus = getEffectivePaymentStatus(selectedOrderForPrint);
              const paid = getOrderPaidAmount(selectedOrderForPrint);
              const remaining = getOrderRemainingAmount(selectedOrderForPrint);
              if (payStatus === 'PAGO') {
                return <p><strong>SITUAÇÃO:</strong> PAGO INTEGRALMENTE (NADA A COBRAR)</p>;
              }
              if (payStatus === 'SINAL') {
                return (
                  <p>
                    <strong>SINAL PAGO:</strong> R$ {formatCurrencyBR(paid)} | <strong>COBRAR NA ENTREGA:</strong> R$ {formatCurrencyBR(remaining)}
                  </p>
                );
              }
              return <p><strong>COBRAR NA ENTREGA:</strong> R$ {formatCurrencyBR(remaining)}</p>;
            })()}
            {selectedOrderForPrint.trocoPara && (
              <p><strong>LEVAR TROCO PARA:</strong> R$ {formatCurrencyBR(selectedOrderForPrint.trocoPara)}</p>
            )}
          </div>

          {selectedOrderForPrint.observacoes && (
            <div className="py-2 border-b-2 border-dashed border-black">
              <p><strong>OBSERVAÇÕES:</strong></p>
              <p>{selectedOrderForPrint.observacoes}</p>
            </div>
          )}

          <div className="pt-6 text-center space-y-4">
            <div className="border-t border-black w-48 mx-auto pt-1">
              Assinatura do Recebedor
            </div>
            <p className="text-[9px]">Obrigado pela preferência!</p>
          </div>
        </div>
      )}

      {/* ADHESIVE LABELS PRINT TEMPLATE (Pimaco A4361 / 6181 - Colorido ou Preto e Branco) */}
      {(printMode === 'label' || printMode === 'batch_labels') && (
        <div
          id="print-labels-area"
          data-color-mode={labelColorMode}
          className="hidden print:grid bg-white mx-auto box-border"
          style={{
            WebkitPrintColorAdjust: 'exact',
            printColorAdjust: 'exact',
            width: '100%',
            maxWidth: '188mm',
            gridTemplateColumns: labelFormat === 'A4361' ? 'repeat(3, minmax(0, 1fr))' : 'repeat(2, minmax(0, 1fr))',
            padding: '2mm 0',
            columnGap: labelFormat === 'A4361' ? '2.5mm' : '4mm',
            rowGap: '2.5mm',
            justifyContent: 'center',
            alignContent: 'start'
          }}
        >
          {(printMode === 'label' && selectedOrderForPrint ? [selectedOrderForPrint] : batchLabelsOrders ?? activeVisibleDeliveries).map(order => {
            const detail = getDeliveryDetail(order);
            const is6181 = labelFormat === '6181';
            const isBW = labelColorMode === 'BW';
            return (
              <div
                key={order.id}
                className={`break-inside-avoid rounded-xl border overflow-hidden flex flex-col justify-between box-border w-full ${
                  isBW
                    ? 'border-slate-900 bg-white text-black'
                    : 'border-rose-300 bg-gradient-to-r from-rose-50 via-white to-amber-50'
                }`}
                style={{
                  WebkitPrintColorAdjust: 'exact',
                  printColorAdjust: 'exact',
                  filter: isBW ? 'grayscale(100%)' : undefined,
                  width: '100%',
                  height: is6181 ? '26mm' : '44mm',
                  padding: is6181 ? '2.2mm 3mm' : '2.8mm 3.2mm'
                }}
              >
                {is6181 ? (
                  /* Layout compacto horizontal 101.6 x 25.4 mm (6181) */
                  <div className="flex items-center justify-between gap-2.5 h-full">
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <img
                        src="/logo.jpg"
                        alt="Beju Caramelos"
                        className={`w-8 h-8 rounded-full object-cover border shrink-0 ${
                          isBW ? 'border-slate-900 grayscale contrast-125' : 'border-rose-300'
                        }`}
                      />
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] font-extrabold text-slate-900 truncate">{order.clienteNome}</span>
                          <span
                            className={`px-1.5 py-0.5 rounded font-mono text-[8px] font-bold shrink-0 ${
                              isBW ? 'bg-slate-900 text-white' : 'bg-rose-600 text-white'
                            }`}
                          >
                            {order.numeroPedido}
                          </span>
                        </div>
                        <p className={`text-[9px] font-semibold truncate ${isBW ? 'text-slate-900' : 'text-amber-900'}`}>
                          {detail || order.enderecoEntrega || 'Entrega Beju Caramelos'}
                        </p>
                      </div>
                    </div>
                    <div className={`text-right shrink-0 text-[8px] font-mono font-semibold leading-tight ${isBW ? 'text-slate-900' : 'text-rose-800'}`}>
                      <div>{new Date(order.dataHoraEntrega).toLocaleDateString('pt-BR')}</div>
                      <div>{formatDeliveryTimeRange(order.dataHoraEntrega, order.dataHoraEntregaFim, {
                        includeDate: false,
                        separator: '-',
                        tipoEntrega: order.tipoEntrega,
                        turnoEntrega: order.tipoEntrega === 'DELIVERY' ? order.turnoEntrega : undefined
                      })}</div>
                    </div>
                  </div>
                ) : (
                  /* Layout A4361 63.5 x 46.5 mm */
                  <>
                    <div className={`flex items-center justify-between border-b pb-1.5 ${isBW ? 'border-slate-800' : 'border-rose-200'}`}>
                      <div className="flex items-center gap-1.5">
                        <img
                          src="/logo.jpg"
                          alt="Beju Caramelos"
                          className={`w-5 h-5 rounded-full object-cover border ${
                            isBW ? 'border-slate-900 grayscale contrast-125' : 'border-rose-300'
                          }`}
                        />
                        <span className={`text-[8px] font-extrabold tracking-wide uppercase ${isBW ? 'text-black' : 'text-rose-900'}`}>
                          Beju Caramelos
                        </span>
                      </div>
                      <span
                        className={`px-1.5 py-0.5 rounded-full font-mono text-[8px] font-bold ${
                          isBW ? 'bg-slate-900 text-white' : 'bg-rose-600 text-white'
                        }`}
                      >
                        {order.numeroPedido}
                      </span>
                    </div>

                    <div className="my-auto py-1 space-y-1.5">
                      <p className="text-[11px] font-extrabold text-slate-900 leading-tight truncate">{order.clienteNome}</p>
                      {detail && (
                        <div
                          className={`px-2 py-1 rounded border ${
                            isBW ? 'bg-slate-100 border-slate-800' : 'bg-amber-100/90 border-amber-300'
                          }`}
                        >
                          <p className={`text-[9px] font-semibold leading-tight line-clamp-2 ${isBW ? 'text-black' : 'text-amber-950'}`}>
                            {detail}
                          </p>
                        </div>
                      )}
                    </div>

                    <div className={`pt-1 border-t flex items-center justify-between text-[7.5px] font-mono font-semibold ${isBW ? 'border-slate-800 text-slate-900' : 'border-rose-200 text-rose-800'}`}>
                      <span>{new Date(order.dataHoraEntrega).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</span>
                      <span className="truncate ml-1.5">{order.clienteTelefone}</span>
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}

      {pendingStatusConfirm && (() => {
        const requiresPinForDelivered =
          pendingStatusConfirm.order.status === 'ENTREGUE' &&
          pendingStatusConfirm.nextStatus !== 'ENTREGUE';
        const handleConfirmStatusChange = async () => {
          if (requiresPinForDelivered) {
            const cleanPin = confirmPin.replace(/\D/g, '');
            if (cleanPin.length !== 8) {
              setConfirmPinError('Informe seu PIN numérico de 8 dígitos para alterar um pedido entregue.');
              return;
            }
            if (!onVerifyPin) {
              setConfirmPinError('Validação de PIN indisponível nesta sessão.');
              return;
            }
            setIsVerifyingPin(true);
            setConfirmPinError(null);
            try {
              const valid = await onVerifyPin(cleanPin);
              if (!valid) {
                setConfirmPinError('PIN incorreto. Tente novamente.');
                setIsVerifyingPin(false);
                return;
              }
            } catch {
              setConfirmPinError('Erro ao validar PIN. Tente novamente.');
              setIsVerifyingPin(false);
              return;
            }
            setIsVerifyingPin(false);
          }
          onUpdateOrderStatus(pendingStatusConfirm.order.id, pendingStatusConfirm.nextStatus);
          setPendingStatusConfirm(null);
        };

        return (
          <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center z-[70] p-4 print:hidden">
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6 border border-slate-200 space-y-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Confirmar Alteração de Status</h3>
                <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                  Deseja alterar o status do pedido{' '}
                  <strong className="font-mono text-slate-900">{pendingStatusConfirm.order.numeroPedido}</strong> de{' '}
                  <strong>{formatKanbanStatusLabel(pendingStatusConfirm.order, pendingStatusConfirm.order.status)}</strong> para{' '}
                  <strong>{formatKanbanStatusLabel(pendingStatusConfirm.order, pendingStatusConfirm.nextStatus)}</strong>?
                </p>
              </div>

              {requiresPinForDelivered && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-amber-900">
                    <Lock className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                    <span>Pedido já entregue — informe seu PIN</span>
                  </div>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={8}
                    value={confirmPin}
                    onChange={(e) => {
                      setConfirmPin(e.target.value.replace(/\D/g, '').slice(0, 8));
                      setConfirmPinError(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !isVerifyingPin) {
                        void handleConfirmStatusChange();
                      }
                    }}
                    placeholder="PIN numérico (8 dígitos)"
                    aria-label="PIN do operador"
                    className="w-full h-9 px-3 rounded-lg border border-amber-300 bg-white text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-400"
                    autoFocus
                  />
                  {confirmPinError && (
                    <p className="text-[11px] font-semibold text-rose-600">{confirmPinError}</p>
                  )}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={isVerifyingPin}
                  onClick={() => setPendingStatusConfirm(null)}
                  className="px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer disabled:opacity-50"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={isVerifyingPin}
                  onClick={() => {
                    void handleConfirmStatusChange();
                  }}
                  className={`px-4 py-1.5 text-xs font-bold text-white rounded-lg cursor-pointer disabled:opacity-50 ${
                    pendingStatusConfirm.nextStatus === 'CANCELADO'
                      ? 'bg-rose-600 hover:bg-rose-700'
                      : 'bg-brand-600 hover:bg-brand-700'
                  }`}
                >
                  {isVerifyingPin ? 'Validando...' : 'Confirmar'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {isBatchLabelsChoiceOpen && (
        <div
          onClick={() => setIsBatchLabelsChoiceOpen(false)}
          className="fixed inset-0 z-[70] bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 print:hidden"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-sm w-full p-5 space-y-4"
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center shrink-0">
                <Tag className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900">
                  Imprimir Etiquetas em Lote
                </h3>
                <p className="text-xs text-slate-600 mt-1">
                  Formato {labelFormat === '6181' ? '6181 (101,6 × 25,4 mm)' : 'A4361 (63,5 × 46,5 mm)'} •{' '}
                  {labelColorMode === 'BW' ? 'Preto e Branco' : 'Colorido'}
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <button
                type="button"
                onClick={() => triggerBatchLabelsPrint(selectedDeliveriesForLabels)}
                className="w-full px-4 py-2.5 text-left rounded-xl bg-gradient-to-r from-rose-500 to-pink-600 hover:from-rose-600 hover:to-pink-700 text-white shadow-xs transition-all cursor-pointer"
              >
                <div className="text-xs font-bold">
                  Apenas etiquetas selecionadas ({selectedDeliveriesForLabels.length})
                </div>
                <div className="text-[11px] text-rose-100 mt-0.5">
                  Imprime somente as entregas marcadas na seleção atual
                </div>
              </button>

              {activeVisibleDeliveries.length > 0 && (
                <button
                  type="button"
                  onClick={() => triggerBatchLabelsPrint(activeVisibleDeliveries)}
                  className="w-full px-4 py-2.5 text-left rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 transition-colors cursor-pointer"
                >
                  <div className="text-xs font-bold">
                    Todas as entregas listadas ({activeVisibleDeliveries.length})
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Imprime todas as entregas exibidas no filtro atual
                  </div>
                </button>
              )}
            </div>

            <div className="flex items-center justify-end pt-1">
              <button
                type="button"
                onClick={() => setIsBatchLabelsChoiceOpen(false)}
                className="px-3.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      <EntregasReportModal
        isOpen={isReportModalOpen}
        onClose={() => setIsReportModalOpen(false)}
        allDeliveries={kanbanEligibleOrders}
        filteredDeliveries={filteredReportOrders}
        products={products}
        units={units}
        customers={customers}
        initialDateFilter={viewMode === 'KANBAN' ? kanbanDateFilterMode : dateFilterMode}
        initialCustomDate={viewMode === 'KANBAN' ? kanbanCustomDate : customDate}
        initialStatusFilter={
          viewMode === 'KANBAN'
            ? showCancelledKanban
              ? 'SEM_FILTRO'
              : 'SEM_CANCELADOS'
            : statusFilter
        }
        initialGroupBy={groupBy}
        initialDestinationUnitId={destinationUnitFilter}
        searchTerm={searchTerm}
      />
    </div>
  );
};
