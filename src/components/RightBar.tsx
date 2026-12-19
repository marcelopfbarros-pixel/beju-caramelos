import React, { useState, useMemo, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  Order,
  Product,
  Category,
  DigitalMenu,
  StoreUnit,
  StockItem,
  MonthlyRevenueGoals,
  ProductionShift,
  OrderFinancialRecord,
  FinancialPaymentChannel,
  OrderFinancialPaymentEntry,
  CrmLead,
  CrmProspect,
  CrmProspectQueueItem,
  CrmWhatsAppCloudConfig,
  WhatsAppChannelMetrics,
  WhatsAppConversation,
} from '../types';
import { FIXED_STAGE_LOST, FIXED_STAGE_WON } from '../utils/crmEngine';
import { filterProductsForCardapio } from '../utils/cardapioVisibility';
import { getMonthGoalForUnit, getYearGoalForUnit } from '../utils/revenueGoals';
import { canEditRevenueGoals, canViewFinancials, UserRole } from '../utils/permissions';
import { ScreenId } from './Sidebar';
import { ProgramacaoProducaoModal, toLocalDateKey } from './ProgramacaoProducaoModal';
import { BonificacoesReportModal } from './BonificacoesReportModal';
import { TutorialOverlay } from './TutorialOverlay';
import { ContasReceberReportModal } from './ContasReceberReportModal';
import { buildOpenReceivables, ReceivableFilterCriterion } from '../utils/receivables';
import { CurrencyInput, formatCurrencyBR } from './CurrencyInput';
import { IndicadoresCharts } from './IndicadoresCharts';
import { isReplenishmentOrder } from '../utils/orderStatusStyles';
import {
  getBonificadoMotivoLabel,
  getOrderBonifiedCommercialValue,
  getOrderRevenueContribution,
  isOrderBonified,
  isOrderPureBonified,
} from '../utils/bonificacao';
import { normalizeTextKey } from '../utils/orderRegion';
import { isLowStockItem } from '../utils/stockAvailability';
import {
  PAYMENT_STATUS_BADGE_CLASSES,
  PAYMENT_STATUS_LABELS,
  getEffectivePaymentStatus,
  getOrderPaidAmount,
  getOrderRemainingAmount,
} from '../utils/paymentStatus';
import { 
  TrendingUp, 
  CheckCircle2,
  CalendarClock,
  Users,
  Truck, 
  AlertTriangle, 
  Copy, 
  Check, 
  MessageSquare,
  ChevronLeft,
  ChevronRight,
  Target,
  Settings,
  Gift,
  Flame,
  MessageCircle,
  Sparkles,
} from 'lucide-react';

import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { Customer } from '../types';
import { MapPin, Navigation, Share2, FileDown, FileSpreadsheet, ExternalLink, X, ChevronDown, ChevronUp, Wrench, Search, Loader2, UserCheck, Send, ChefHat, HelpCircle, Store, ShoppingBag, Wallet, Landmark, Minus, Plus } from 'lucide-react';
import {
  DEFAULT_FINANCIAL_PAYMENT_CHANNELS,
  computeConciliatedTotals,
  getEffectiveInvoiceStatus,
  getEffectiveReconciliationStatus,
  isEntryBonificado,
  isEntryCash,
  isOrderEligibleForFinancial,
  toLocalDateInput,
} from '../utils/financialReconciliation';
import {
  FaturamentoGroupedSummary,
  FaturamentoReportRow,
  groupAndSortFaturamentoRows,
  resolveOrderBillingUnitId,
} from '../utils/faturamentoReportData';
import {
  formatCep,
  lookupByCep,
  searchCepByAddress,
  extractStreetAndNumber,
  buildFormattedAddressFromCep,
  CepAddressResult
} from '../services/cepService';
import {
  computeMultiDeliveryRoutes,
  computeRouteSizes,
  LatLng,
  OptimizedMultiRouteResult,
  OptimizedSubRoute,
  RouteDistributionMode,
} from '../services/routeOptimizerService';
import {
  buildOrderPixBrCode,
  buildOrderTrackingUrl,
  formatOrderSummaryMessage,
  formatRouteWhatsAppMessage,
  formatStatusNotificationMessage,
  dispatchWhatsAppMessage,
  getWhatsAppAutomationSettings,
  isPixPaymentPending,
  normalizePhoneForWhatsApp,
  openWhatsAppUrl,
  resolveOrderPixKey,
  resolveOrderUnit,
  WA_SETTINGS_UPDATED_EVENT
} from '../services/whatsappAutomationService';
import { PixQrCodeCard } from './PixQrCodeCard';

interface RightBarProps {
  orders: Order[];
  products: Product[];
  categories?: Category[];
  digitalMenus?: DigitalMenu[];
  units: StoreUnit[];
  customers?: Customer[];
  onSaveCustomer?: (customer: Customer) => void;
  stock?: StockItem[];
  activeUnitId?: string;
  financialRecords?: OrderFinancialRecord[];
  financialChannels?: FinancialPaymentChannel[];
  selectedOrder?: Order;
  onSelectOrder?: (order: Order) => void;
  onSaveOrder?: (order: Order) => void;
  selectedDeliveryIds?: string[];
  onChangeSelectedDeliveryIds?: (ids: string[]) => void;
  lowStockCount: number;
  revenueGoals?: MonthlyRevenueGoals;
  userRole?: UserRole;
  allowedScreens?: ScreenId[];
  currentScreen?: ScreenId;
  onNavigate?: (screen: ScreenId) => void;
  onNavigateToPedidosFilter?: (filter: { status: string; expandGroups?: boolean; searchTerm?: string }) => void;
  isMobileDrawer?: boolean;
  isMobileScreen?: boolean;
  onCloseMobileDrawer?: () => void;
  focusRoteiroSignal?: number;
  onOpenTutorial?: () => void;
  crmEnabled?: boolean;
  crmLeads?: CrmLead[];
  crmProspects?: CrmProspect[];
  crmProspectQueue?: CrmProspectQueueItem[];
  whatsappConversations?: WhatsAppConversation[];
  crmWhatsAppConfig?: CrmWhatsAppCloudConfig;
  whatsappChannelMetrics?: WhatsAppChannelMetrics;
  onNavigateToCrmTab?: (tab: 'BASE' | 'PROSPECCAO' | 'KANBAN' | 'REGUAS' | 'CHAT' | 'ROI') => void;
}

export const RightBar: React.FC<RightBarProps> = ({
  orders,
  products,
  categories = [],
  digitalMenus = [],
  units,
  customers = [],
  onSaveCustomer,
  stock = [],
  activeUnitId = 'all',
  financialRecords = [],
  financialChannels = DEFAULT_FINANCIAL_PAYMENT_CHANNELS,
  selectedOrder,
  onSelectOrder,
  onSaveOrder,
  selectedDeliveryIds = [],
  onChangeSelectedDeliveryIds,
  lowStockCount,
  revenueGoals = {},
  userRole = 'ADMIN',
  allowedScreens,
  currentScreen = 'pedidos',
  onNavigate,
  onNavigateToPedidosFilter,
  isMobileDrawer = false,
  isMobileScreen = false,
  onCloseMobileDrawer,
  focusRoteiroSignal = 0,
  onOpenTutorial,
  crmEnabled = true,
  crmLeads = [],
  crmProspects = [],
  crmProspectQueue = [],
  whatsappConversations = [],
  crmWhatsAppConfig,
  whatsappChannelMetrics,
  onNavigateToCrmTab,
}) => {
  const [copied, setCopied] = useState(false);
  const [trackingCopied, setTrackingCopied] = useState(false);
  const [waSettings, setWaSettings] = useState(() => getWhatsAppAutomationSettings());

  useEffect(() => {
    const syncWa = () => setWaSettings(getWhatsAppAutomationSettings());
    window.addEventListener(WA_SETTINGS_UPDATED_EVENT, syncWa);
    window.addEventListener('storage', syncWa);
    return () => {
      window.removeEventListener(WA_SETTINGS_UPDATED_EVENT, syncWa);
      window.removeEventListener('storage', syncWa);
    };
  }, []);
  const [waPreviewMode, setWaPreviewMode] = useState<'RESUMO' | 'STATUS'>('RESUMO');
  const [localSelectedOrderId, setLocalSelectedOrderId] = useState<string>('');
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [goalScope, setGoalScope] = useState<'MENSAL' | 'ANUAL'>('MENSAL');
  const [activeTab, setActiveTab] = useState<'INDICADORES' | 'FERRAMENTAS'>(() =>
    focusRoteiroSignal > 0 ? 'FERRAMENTAS' : 'INDICADORES'
  );
  const [expandedTool, setExpandedTool] = useState<'WHATSAPP' | 'PAGAMENTOS_PENDENTES' | 'CONCILIACAO' | 'ROTEIRIZADOR' | 'BUSCA_CEP' | 'PLANEJAMENTO_PRODUCAO' | 'CARDAPIO_CLIENTES' | 'TUTORIAL' | null>(() =>
    focusRoteiroSignal > 0 ? 'ROTEIRIZADOR' : null
  );
  const [expandedIndicator, setExpandedIndicator] = useState<
    'METAS' | 'KPIS' | 'CRM' | 'BONIFICACOES' | 'REGIAO' | 'PRODUTO' | 'UNIDADE' | null
  >('METAS');
  const toggleIndicator = (id: 'METAS' | 'KPIS' | 'CRM' | 'BONIFICACOES' | 'REGIAO' | 'PRODUTO' | 'UNIDADE') =>
    setExpandedIndicator(prev => (prev === id ? null : id));
  const [paymentCriterion, setPaymentCriterion] = useState<ReceivableFilterCriterion>('FINANCEIRO_SALDO');
  const [paymentFilter, setPaymentFilter] = useState<'TODOS' | 'PENDENTE' | 'SINAL'>('TODOS');
  const [isReceivablesReportOpen, setIsReceivablesReportOpen] = useState(false);
  const [editingDepositOrderId, setEditingDepositOrderId] = useState<string | null>(null);
  const [depositDraftValue, setDepositDraftValue] = useState<number>(0);
  const [isProgramacaoModalOpen, setIsProgramacaoModalOpen] = useState(false);
  const [isBonificacoesReportOpen, setIsBonificacoesReportOpen] = useState(false);
  const [isTutorialOpen, setIsTutorialOpen] = useState(false);
  const [cardapioTargetKey, setCardapioTargetKey] = useState<string>(() => {
    const defaultUnit = activeUnitId !== 'all' ? activeUnitId : units.find(u => u.ativo)?.id || '';
    return defaultUnit ? `UNIT::${defaultUnit}` : '';
  });
  const [cardapioLinkCopied, setCardapioLinkCopied] = useState(false);
  const [progStartDate, setProgStartDate] = useState<string>(() => toLocalDateKey(new Date().toISOString()));
  const [progEndDate, setProgEndDate] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() + 7);
    return toLocalDateKey(d.toISOString());
  });
  const [progSelectedShifts, setProgSelectedShifts] = useState<ProductionShift[]>(['MANHA', 'TARDE', 'NOITE']);

  useEffect(() => {
    if (focusRoteiroSignal > 0) {
      setIsCollapsed(false);
      setActiveTab('FERRAMENTAS');
      setExpandedTool('ROTEIRIZADOR');
    }
  }, [focusRoteiroSignal]);

  // Dynamic Computations (filtered by activeUnitId when a specific unit is selected)
  const scopedOrders = activeUnitId === 'all'
    ? orders
    : orders.filter(
        o => resolveOrderBillingUnitId(o) === activeUnitId
      );

  const activeFinancialChannels = useMemo(
    () =>
      financialChannels.length > 0
        ? financialChannels
        : DEFAULT_FINANCIAL_PAYMENT_CHANNELS,
    [financialChannels]
  );

  const financialRecordsByOrderId = useMemo(
    () => new Map(financialRecords.map(r => [r.pedidoId, r])),
    [financialRecords]
  );

  const validOrders = scopedOrders.filter(o => o.status !== 'CANCELADO');
  const customerValidOrders = validOrders.filter(o => !isReplenishmentOrder(o));
  const allCustomerValidOrders = useMemo(
    () => orders.filter(o => o.status !== 'CANCELADO' && !isReplenishmentOrder(o)),
    [orders]
  );
  const paidCustomerValidOrders = customerValidOrders.filter(
    o =>
      !isOrderPureBonified(
        o,
        financialRecordsByOrderId.get(o.id),
        activeFinancialChannels
      )
  );
  const totalRevenue = validOrders.reduce(
    (acc, o) =>
      acc +
      getOrderRevenueContribution(
        o,
        financialRecordsByOrderId.get(o.id),
        activeFinancialChannels
      ),
    0
  );
  const avgTicket =
    paidCustomerValidOrders.length > 0
      ? totalRevenue / paidCustomerValidOrders.length
      : 0;
  const confirmedOrders = scopedOrders.filter(o => o.status === 'CONFIRMADO').length;
  const activeOrders = scopedOrders.filter(o => o.status !== 'ENTREGUE' && o.status !== 'CANCELADO').length;

  const pendingPaymentOrders = customerValidOrders.filter(
    o =>
      !isOrderPureBonified(
        o,
        financialRecordsByOrderId.get(o.id),
        activeFinancialChannels
      ) && getEffectivePaymentStatus(o) !== 'PAGO'
  );
  const pendingPaymentOrdersCount = pendingPaymentOrders.length;
  const totalReceivable = pendingPaymentOrders.reduce(
    (sum, o) => sum + getOrderRemainingAmount(o),
    0
  );

  const bonificacaoAnalytics = useMemo(() => {
    const now = new Date();
    const curYear = now.getFullYear();
    const curMonth = now.getMonth();
    let totalCount = 0;
    let totalCommercial = 0;
    let monthCount = 0;
    let monthCommercial = 0;
    const byReasonMap = new Map<string, { label: string; count: number; commercial: number }>();

    for (const o of customerValidOrders) {
      const rec = financialRecordsByOrderId.get(o.id);
      if (!isOrderBonified(o, rec, activeFinancialChannels)) continue;
      const commercial = getOrderBonifiedCommercialValue(o);
      totalCount += 1;
      totalCommercial += commercial;
      const d = new Date(o.dataHoraEntrega || o.dataPedido);
      if (!Number.isNaN(d.getTime()) && d.getFullYear() === curYear && d.getMonth() === curMonth) {
        monthCount += 1;
        monthCommercial += commercial;
      }
      const reasonKey = o.bonificadoMotivo || (o.bonificado ? 'CORTESIA_SEM_MOTIVO' : 'FINANCEIRO_LEGADO');
      const reasonLabel = o.bonificadoMotivo
        ? getBonificadoMotivoLabel(o.bonificadoMotivo)
        : o.bonificado
        ? 'Cortesia / Bonificação'
        : 'Financeiro (legado)';
      const existing = byReasonMap.get(reasonKey);
      if (existing) {
        existing.count += 1;
        existing.commercial += commercial;
      } else {
        byReasonMap.set(reasonKey, { label: reasonLabel, count: 1, commercial });
      }
    }

    const byReason = Array.from(byReasonMap.values()).sort(
      (a, b) => b.commercial - a.commercial || b.count - a.count
    );
    const shareOfRevenuePct =
      totalRevenue > 0 ? (totalCommercial / totalRevenue) * 100 : 0;

    return {
      totalCount,
      totalCommercial,
      monthCount,
      monthCommercial,
      shareOfRevenuePct,
      byReason,
    };
  }, [customerValidOrders, financialRecordsByOrderId, activeFinancialChannels, totalRevenue]);

  const conciliationPreview: FaturamentoGroupedSummary = useMemo(() => {
    const channels =
      financialChannels.length > 0 ? financialChannels : DEFAULT_FINANCIAL_PAYMENT_CHANNELS;
    const recordsByOrderId = new Map(financialRecords.map(r => [r.pedidoId, r]));
    const unitMap = new Map(units.map(u => [u.id, u]));
    const rows: FaturamentoReportRow[] = [];

    for (const order of orders) {
      if (!isOrderEligibleForFinancial(order)) continue;

      const record = recordsByOrderId.get(order.id);
      if (isOrderPureBonified(order, record, channels)) continue;

      const preferredId = resolveOrderBillingUnitId(order);
      const resolvedUnit = unitMap.get(preferredId) || unitMap.get(order.unidadeOrigemId);
      const unidadeId = resolvedUnit?.id || preferredId;
      const unidadeNome = resolvedUnit?.nome || 'Unidade Não Identificada';

      if (activeUnitId !== 'all' && unidadeId !== activeUnitId) {
        continue;
      }

      let entries: OrderFinancialPaymentEntry[] = [];
      if (record && record.lancamentos && record.lancamentos.length > 0) {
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
      const entriesTotal = draftTotals.valorValidadoExtrato;
      const saldoDevedor = draftTotals.hasBonificado
        ? 0
        : Math.max(0, Number((order.valorTotal - entriesTotal).toFixed(2)));
      const recStatus = getEffectiveReconciliationStatus(order, record);
      const nfStatus = getEffectiveInvoiceStatus(record);

      const rawDates = entries
        .map(ent => {
          const isCash = isEntryCash(ent, channels);
          return toLocalDateInput(ent.dataExtrato || (isCash ? ent.dataPagamento : '') || '');
        })
        .filter(Boolean);
      if (rawDates.length === 0 && record?.dataExtrato) {
        const fallbackIso = toLocalDateInput(record.dataExtrato);
        if (fallbackIso) rawDates.push(fallbackIso);
      }
      const uniqueSortedDates = Array.from(new Set(rawDates)).sort((a, b) => a.localeCompare(b));
      const dataExtratoIso =
        uniqueSortedDates.length > 0 ? uniqueSortedDates[uniqueSortedDates.length - 1] : '';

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

      rows.push({
        unidadeId,
        unidadeNome,
        dataExtratoIso,
        dataExtratoLabel: '—',
        numeroPedido: order.numeroPedido,
        formaPagamentoPedido: order.formaPagamento || '',
        dataPedidoIso: toLocalDateInput(order.dataPedido || ''),
        clienteNome: order.clienteNome,
        valor: Number(order.valorTotal || 0),
        valorRecebido: entriesTotal,
        saldoAReceber: saldoDevedor,
        formaPagamentoFinanceiro:
          activeChannelNames.length > 0
            ? activeChannelNames.join(' + ')
            : (record?.meioPagamentoNome || '').trim() || '—',
        conciliado: recStatus === 'CONCILIADO',
        nfStatus,
        nfStatusLabel:
          nfStatus === 'EMITIDA'
            ? 'Emitida'
            : nfStatus === 'DISPENSADA'
            ? 'Dispensada'
            : 'A emitir',
      });
    }

    return groupAndSortFaturamentoRows(rows);
  }, [orders, units, activeUnitId, financialRecords, financialChannels]);

  const todayKey = toLocalDateKey(new Date().toISOString());
  const ordersToday = validOrders.filter(
    o => toLocalDateKey(o.dataHoraEntrega) === todayKey
  );
  const ordersTodayCount = ordersToday.length;
  const todayDeliveryCount = ordersToday.filter(o => o.tipoEntrega === 'DELIVERY').length;
  const todayPickupCount = ordersToday.filter(o => o.tipoEntrega === 'RETIRADA').length;

  const inProductionOrders = scopedOrders.filter(o => o.status === 'EM_PRODUCAO').length;
  const readyOrders = scopedOrders.filter(o => o.status === 'PRONTO').length;
  const itemsToProduceCount = scopedOrders
    .filter(o => o.status === 'CONFIRMADO' || o.status === 'EM_PRODUCAO')
    .reduce(
      (sum, o) =>
        sum + (o.itens || []).reduce((s, it) => s + (Number(it.quantidade) || 0), 0),
      0
    );

  const { uniqueOrderCustomers, repeatCustomers, repeatRate } = useMemo(() => {
    const counts = new Map<string, number>();
    for (const order of customerValidOrders) {
      const normPhone = normalizePhoneForWhatsApp(order.clienteTelefone || '');
      const normName = normalizeTextKey(order.clienteNome || '');
      const key = normPhone
        ? `tel:${normPhone}`
        : normName
        ? `name:${normName}`
        : `ord:${order.id}`;
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    const unique = counts.size;
    const repeat = Array.from(counts.values()).filter(c => c >= 2).length;
    const rate = unique > 0 ? Math.round((repeat / unique) * 100) : 0;
    return { uniqueOrderCustomers: unique, repeatCustomers: repeat, repeatRate: rate };
  }, [customerValidOrders]);

  const pendingDeliveries = scopedOrders.filter(
    o => o.tipoEntrega === 'DELIVERY' && o.status !== 'ENTREGUE' && o.status !== 'CANCELADO'
  );
  const deliveriesToday = pendingDeliveries.length;
  const inRouteCount = pendingDeliveries.filter(o => o.status === 'EM_ROTA').length;

  const scopedLowStockCount = stock.length > 0
    ? stock.filter(
        s => (activeUnitId === 'all' || s.unidadeId === activeUnitId) && isLowStockItem(s)
      ).length
    : lowStockCount;

  const activeUnits = useMemo(() => units.filter(u => u.ativo), [units]);

  const goalAnalytics = useMemo(() => {
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth(); // 0-indexed
    const monthLabel = now.toLocaleDateString('pt-BR', { month: 'short', year: 'numeric' }).replace('.', '');

    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const dayOfMonth = now.getDate();

    const startOfYear = new Date(year, 0, 1);
    const endOfYear = new Date(year + 1, 0, 1);
    const totalDaysInYear = Math.round((endOfYear.getTime() - startOfYear.getTime()) / 86400000);
    const dayOfYear = Math.max(1, Math.floor((now.getTime() - startOfYear.getTime()) / 86400000) + 1);

    let monthRealized = 0;
    let yearRealized = 0;
    validOrders.forEach(o => {
      const rev = getOrderRevenueContribution(
        o,
        financialRecordsByOrderId.get(o.id),
        activeFinancialChannels
      );
      if (rev <= 0) return;
      const d = new Date(o.dataHoraEntrega || o.dataPedido);
      if (d.getFullYear() === year) {
        yearRealized += rev;
        if (d.getMonth() === month) {
          monthRealized += rev;
        }
      }
    });

    const monthGoal = getMonthGoalForUnit(revenueGoals, activeUnitId, year, month, activeUnits);
    const yearGoal = getYearGoalForUnit(revenueGoals, activeUnitId, year, activeUnits);

    const isMonthly = goalScope === 'MENSAL';
    const realized = isMonthly ? monthRealized : yearRealized;
    const goal = isMonthly ? monthGoal : yearGoal;
    const elapsedDays = isMonthly ? dayOfMonth : dayOfYear;
    const totalDays = isMonthly ? daysInMonth : totalDaysInYear;
    const remainingDays = Math.max(0, totalDays - elapsedDays);

    const actualPct = goal > 0 ? (realized / goal) * 100 : 0;
    const expectedPct = (elapsedDays / totalDays) * 100;
    const paceDelta = actualPct - expectedPct;

    const dailyRunRate = elapsedDays > 0 ? realized / elapsedDays : 0;
    const projectedTotal = dailyRunRate * totalDays;
    const remainingGap = Math.max(0, goal - realized);
    const requiredDaily = remainingDays > 0 ? remainingGap / remainingDays : remainingGap;

    let statusLabel = 'Sem meta';
    let statusTone: 'emerald' | 'blue' | 'amber' | 'rose' | 'slate' = 'slate';
    if (goal > 0) {
      if (actualPct >= 100) {
        statusLabel = 'Meta batida!';
        statusTone = 'emerald';
      } else if (paceDelta >= 2) {
        statusLabel = 'Acima do ritmo';
        statusTone = 'emerald';
      } else if (paceDelta >= -8) {
        statusLabel = 'No ritmo';
        statusTone = 'blue';
      } else if (paceDelta >= -20) {
        statusLabel = 'Atenção ao ritmo';
        statusTone = 'amber';
      } else {
        statusLabel = 'Abaixo do ritmo';
        statusTone = 'rose';
      }
    }

    return {
      periodLabel: isMonthly ? monthLabel : String(year),
      realized,
      goal,
      actualPct,
      expectedPct,
      projectedTotal,
      remainingGap,
      requiredDaily,
      remainingDays,
      dailyRunRate,
      statusLabel,
      statusTone
    };
  }, [validOrders, revenueGoals, goalScope, activeUnitId, activeUnits]);

  const targetOrder =
    scopedOrders.find(o => o.id === selectedOrder?.id) ||
    selectedOrder ||
    scopedOrders.find(o => o.id === localSelectedOrderId) ||
    scopedOrders[0] ||
    orders[0];
  const selectableOrders =
    scopedOrders.length > 0
      ? targetOrder && !scopedOrders.some(o => o.id === targetOrder.id)
        ? [targetOrder, ...scopedOrders]
        : scopedOrders
      : orders;

  const generateWhatsAppText = (order?: Order): string =>
    formatOrderSummaryMessage(order, products, units, waSettings);

  const whatsappMessage =
    targetOrder && waPreviewMode === 'STATUS'
      ? formatStatusNotificationMessage(targetOrder, targetOrder.status, products, units, waSettings)
      : generateWhatsAppText(targetOrder);

  const handleCopy = () => {
    navigator.clipboard.writeText(whatsappMessage);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  if (isCollapsed && !isMobileDrawer && !isMobileScreen) {
    return (
      <aside className="hidden lg:flex w-12 bg-white border-l border-[#e2e8f0] flex-col items-center py-3 gap-4 shrink-0 h-full transition-all duration-200 print:hidden">
        <button
          onClick={() => setIsCollapsed(false)}
          title="Expandir Painel Lateral"
          className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <div className="flex flex-col items-center gap-3 text-slate-400">
          <button
            type="button"
            onClick={() => {
              setActiveTab('INDICADORES');
              setIsCollapsed(false);
            }}
            title="Aba Indicadores"
            className="p-1.5 rounded-lg hover:bg-slate-100 transition-colors"
          >
            <TrendingUp className="w-4 h-4 text-brand-600" />
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('FERRAMENTAS');
              setIsCollapsed(false);
            }}
            title="Aba Ferramentas"
            className="p-1.5 rounded-lg hover:bg-slate-100 transition-colors"
          >
            <Wrench className="w-4 h-4 text-emerald-600" />
          </button>
        </div>
      </aside>
    );
  }

  return (
    <aside
      className={
        isMobileScreen
          ? 'w-full flex-1 min-h-0 h-full bg-white flex flex-col overflow-hidden print:hidden'
          : isMobileDrawer
          ? 'w-full min-h-0 h-full bg-white flex flex-col overflow-hidden print:hidden'
          : 'hidden lg:flex w-72 2xl:w-80 bg-white border-l border-[#e2e8f0] flex-col shrink-0 min-h-0 h-full overflow-hidden transition-all duration-200 print:hidden'
      }
    >
      {/* Top Header with Tabs: Indicadores | Ferramentas (pinned at top) */}
      <div className="shrink-0 px-2.5 2xl:px-4 pt-3 2xl:pt-4 pb-2 border-b border-slate-200 bg-white">
        <div className="flex items-center justify-between gap-1.5">
          <div className="grid grid-cols-2 flex-1 min-w-0 bg-slate-100 p-1 rounded-xl border border-slate-200">
            <button
              type="button"
              onClick={() => setActiveTab('INDICADORES')}
              className={`flex items-center justify-center gap-1 py-1.5 px-1.5 min-w-0 rounded-lg text-[11px] 2xl:text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'INDICADORES'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <TrendingUp className={`w-3.5 h-3.5 shrink-0 ${activeTab === 'INDICADORES' ? 'text-brand-600' : 'text-slate-400'}`} />
              <span className="truncate">Indicadores</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('FERRAMENTAS')}
              className={`flex items-center justify-center gap-1 py-1.5 px-1.5 min-w-0 rounded-lg text-[11px] 2xl:text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'FERRAMENTAS'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Wrench className={`w-3.5 h-3.5 shrink-0 ${activeTab === 'FERRAMENTAS' ? 'text-brand-600' : 'text-slate-400'}`} />
              <span className="truncate">Ferramentas</span>
              {selectedDeliveryIds.length > 0 && (
                <span className="shrink-0 px-1 py-0.2 rounded-full text-[9px] font-mono bg-brand-600 text-white">
                  {selectedDeliveryIds.length}
                </span>
              )}
            </button>
          </div>

          {isMobileScreen ? null : isMobileDrawer ? (
            <button
              onClick={onCloseMobileDrawer}
              title="Fechar Painel"
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition-colors shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          ) : (
            <button
              onClick={() => setIsCollapsed(true)}
              title="Recolher Painel Lateral"
              className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors shrink-0"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Content Area (inset inside RightBar padding so the vertical scrollbar sits directly beside the cards) */}
      <div className="flex-1 min-h-0 w-full flex flex-col p-2.5 2xl:p-3 overflow-hidden">
        <div className="flex-1 min-h-0 w-full overflow-y-auto tools-scrollbar pr-1.5 space-y-3.5">
            {/* ABA 1: INDICADORES */}
        {activeTab === 'INDICADORES' && (
          <div className="space-y-3">
            {/* 1. Card de Metas no TOPO (ADMIN e GERENTE) */}
            {canViewFinancials(userRole, allowedScreens) && (
              <div className="rounded-xl border border-blue-200 bg-gradient-to-br from-blue-50 to-sky-50/80 shadow-2xs overflow-hidden">
                <button
                  type="button"
                  onClick={() => toggleIndicator('METAS')}
                  aria-expanded={expandedIndicator === 'METAS'}
                  className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-blue-100/50 transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <Target className="w-3.5 h-3.5 text-brand-600 shrink-0" />
                      <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-slate-700 truncate">
                        Meta {goalAnalytics.periodLabel}
                      </span>
                    </div>
                    <p className="text-[10px] font-semibold text-brand-700 truncate pl-5">
                      {activeUnitId === 'all'
                        ? 'Todas as Unidades (Consolidado)'
                        : activeUnits.find(u => u.id === activeUnitId)?.nome || 'Unidade'}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {expandedIndicator !== 'METAS' && goalAnalytics.goal > 0 && (
                      <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-full bg-white/90 text-slate-700 border border-blue-200">
                        {goalAnalytics.actualPct.toFixed(0)}%
                      </span>
                    )}
                    {expandedIndicator === 'METAS' ? (
                      <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                    )}
                  </div>
                </button>

                {expandedIndicator === 'METAS' && (
                  <div className="px-3.5 pb-3.5 pt-2.5 border-t border-blue-200/70 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-wide">
                        Escopo
                      </span>
                      <div className="inline-flex bg-white/80 p-0.5 rounded-lg border border-blue-200/80 shrink-0">
                        <button
                          type="button"
                          onClick={() => setGoalScope('MENSAL')}
                          className={`px-2 py-0.5 text-[10px] font-bold rounded-md transition-all cursor-pointer ${
                            goalScope === 'MENSAL' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500 hover:text-slate-800'
                          }`}
                        >
                          Mensal
                        </button>
                        <button
                          type="button"
                          onClick={() => setGoalScope('ANUAL')}
                          className={`px-2 py-0.5 text-[10px] font-bold rounded-md transition-all cursor-pointer ${
                            goalScope === 'ANUAL' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500 hover:text-slate-800'
                          }`}
                        >
                          Anual
                        </button>
                      </div>
                    </div>

                    {goalAnalytics.goal <= 0 ? (
                      <div className="py-2 text-center space-y-2">
                        <p className="text-[11px] text-slate-500">
                          Nenhuma meta definida para {goalAnalytics.periodLabel}.
                        </p>
                        {canEditRevenueGoals(userRole) && (
                          <button
                            type="button"
                            onClick={() => onNavigate?.('configuracoes')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-[11px] font-bold transition-colors cursor-pointer"
                          >
                            <Settings className="w-3 h-3" />
                            <span>Cadastrar Meta</span>
                          </button>
                        )}
                      </div>
                    ) : (
                      <>
                        <div className="flex items-baseline justify-between gap-2">
                          <div>
                            <div className="text-sm font-mono font-bold text-slate-900">
                              R$ {formatCurrencyBR(goalAnalytics.realized)}
                            </div>
                            <div className="text-[10px] font-mono text-slate-500">
                              de R$ {formatCurrencyBR(goalAnalytics.goal)}
                            </div>
                          </div>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full border shrink-0 ${
                              goalAnalytics.statusTone === 'emerald'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : goalAnalytics.statusTone === 'blue'
                                ? 'bg-blue-50 text-blue-700 border-blue-200'
                                : goalAnalytics.statusTone === 'amber'
                                ? 'bg-amber-50 text-amber-700 border-amber-200'
                                : 'bg-rose-50 text-rose-700 border-rose-200'
                            }`}
                          >
                            {goalAnalytics.statusLabel}
                          </span>
                        </div>

                        {/* Progress Bar with Expected Pace Marker */}
                        <div className="space-y-1">
                          <div className="relative h-2.5 w-full bg-white/80 rounded-full overflow-hidden border border-blue-200/80">
                            <div
                              className={`h-full rounded-full transition-all duration-300 ${
                                goalAnalytics.statusTone === 'emerald'
                                  ? 'bg-emerald-500'
                                  : goalAnalytics.statusTone === 'blue'
                                  ? 'bg-brand-600'
                                  : goalAnalytics.statusTone === 'amber'
                                  ? 'bg-amber-500'
                                  : 'bg-rose-500'
                              }`}
                              style={{ width: `${Math.min(100, goalAnalytics.actualPct)}%` }}
                            />
                            {/* Expected Pace Marker */}
                            <div
                              className="absolute top-0 bottom-0 w-0.5 bg-slate-900/70"
                              style={{ left: `${Math.min(99, goalAnalytics.expectedPct)}%` }}
                              title={`Ritmo esperado hoje: ${goalAnalytics.expectedPct.toFixed(0)}%`}
                            />
                          </div>
                          <div className="flex items-center justify-between text-[10px] font-mono text-slate-500">
                            <span>
                              Real: <strong className="text-slate-800">{goalAnalytics.actualPct.toFixed(1)}%</strong>
                            </span>
                            <span>
                              Esperado hoje: <strong className="text-slate-700">{goalAnalytics.expectedPct.toFixed(0)}%</strong>
                            </span>
                          </div>
                        </div>

                        {/* Smart Forecast & Daily Required */}
                        <div className="grid grid-cols-2 gap-2 pt-1.5 border-t border-blue-200/70 text-[10px]">
                          <div className="bg-white/80 rounded-lg p-2 border border-blue-200/70">
                            <span className="text-slate-500 block font-medium">Projeção</span>
                            <span className={`font-mono font-bold ${
                              goalAnalytics.projectedTotal >= goalAnalytics.goal ? 'text-emerald-700' : 'text-amber-700'
                            }`}>
                              R$ {formatCurrencyBR(goalAnalytics.projectedTotal)}
                            </span>
                          </div>
                          <div className="bg-white/80 rounded-lg p-2 border border-blue-200/70">
                            {goalAnalytics.remainingGap <= 0 ? (
                              <>
                                <span className="text-emerald-700 block font-medium">Superávit</span>
                                <span className="font-mono font-bold text-emerald-700">
                                  +R$ {formatCurrencyBR(goalAnalytics.realized - goalAnalytics.goal)}
                                </span>
                              </>
                            ) : (
                              <>
                                <span className="text-slate-500 block font-medium">
                                  Necessário/dia ({goalAnalytics.remainingDays}d)
                                </span>
                                <span className="font-mono font-bold text-slate-900">
                                  R$ {formatCurrencyBR(goalAnalytics.requiredDaily)}/dia
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* 2. Grid de KPIs */}
            <div className="rounded-xl border border-emerald-200 bg-gradient-to-br from-emerald-50 to-green-50/80 shadow-2xs overflow-hidden">
              <button
                type="button"
                onClick={() => toggleIndicator('KPIS')}
                aria-expanded={expandedIndicator === 'KPIS'}
                className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-emerald-100/50 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <TrendingUp className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-slate-700 truncate">
                    Resumo Operacional
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {expandedIndicator !== 'KPIS' && (
                    <span className="text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded-full bg-white/90 text-emerald-800 border border-emerald-200">
                      {activeOrders} ativos
                    </span>
                  )}
                  {expandedIndicator === 'KPIS' ? (
                    <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                  )}
                </div>
              </button>

              {expandedIndicator === 'KPIS' && (
                <div className="p-2.5 border-t border-emerald-200/70">
                  <div className="grid grid-cols-2 gap-2">
              {/* KPI 1: Faturamento (ADMIN e GERENTE) */}
              {canViewFinancials(userRole, allowedScreens) && (
                <button
                  type="button"
                  onClick={() => onNavigate?.('pedidos')}
                  className="text-left bg-[#f8f9ff] hover:bg-indigo-50/70 border border-slate-200/90 rounded-lg p-2 transition-colors cursor-pointer"
                  title="Ver pedidos"
                >
                  <span className="text-[9px] font-medium text-slate-500 uppercase block leading-tight">Faturamento</span>
                  <div className="text-xs font-bold font-mono text-slate-900 mt-0.5 leading-tight">
                    R$ {formatCurrencyBR(totalRevenue)}
                  </div>
                  <span className="text-[9px] text-emerald-600 font-semibold mt-0.5 block leading-tight">
                    {validOrders.length} ped. • TM R$ {formatCurrencyBR(avgTicket)}
                  </span>
                </button>
              )}

              {/* KPI 2: A Receber (ADMIN e GERENTE) */}
              {canViewFinancials(userRole, allowedScreens) && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('FERRAMENTAS');
                    setExpandedTool('PAGAMENTOS_PENDENTES');
                  }}
                  className={`text-left border rounded-lg p-2 transition-colors cursor-pointer ${
                    totalReceivable > 0
                      ? 'bg-amber-50/60 hover:bg-amber-100/70 border-amber-200/80'
                      : 'bg-emerald-50/60 hover:bg-emerald-100/70 border-emerald-200/80'
                  }`}
                  title="Ver pagamentos pendentes"
                >
                  <div className="flex items-center justify-between">
                    <span className={`text-[9px] font-medium uppercase leading-tight ${
                      totalReceivable > 0 ? 'text-amber-800' : 'text-emerald-800'
                    }`}>
                      A Receber
                    </span>
                    <Wallet className={`w-2.5 h-2.5 ${totalReceivable > 0 ? 'text-amber-600' : 'text-emerald-600'}`} />
                  </div>
                  <div className={`text-xs font-bold font-mono mt-0.5 leading-tight ${
                    totalReceivable > 0 ? 'text-amber-900' : 'text-emerald-900'
                  }`}>
                    R$ {formatCurrencyBR(totalReceivable)}
                  </div>
                  <span className={`text-[9px] font-medium block leading-tight mt-0.5 ${
                    totalReceivable > 0 ? 'text-amber-700' : 'text-emerald-700'
                  }`}>
                    {pendingPaymentOrdersCount > 0 ? `${pendingPaymentOrdersCount} ped. pendentes` : 'Tudo quitado'}
                  </span>
                </button>
              )}

              {/* KPI 3: Pedidos Confirmados */}
              <button
                type="button"
                onClick={() =>
                  onNavigateToPedidosFilter
                    ? onNavigateToPedidosFilter({ status: 'CONFIRMADO', expandGroups: true })
                    : onNavigate?.('pedidos')
                }
                className="text-left bg-emerald-50/70 hover:bg-emerald-100/70 border border-emerald-200/80 rounded-lg p-2 transition-colors cursor-pointer"
                title="Ver pedidos confirmados"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[9px] font-medium text-emerald-800 uppercase leading-tight">Confirmados</span>
                  <CheckCircle2 className="w-2.5 h-2.5 text-emerald-600" />
                </div>
                <div className="text-xs font-bold font-mono text-emerald-900 mt-0.5 leading-tight">
                  {confirmedOrders}
                </div>
                <span className="text-[9px] text-emerald-700 font-medium block leading-tight mt-0.5">
                  {activeOrders} em aberto
                </span>
              </button>

              {/* KPI 4: Pedidos para Hoje */}
              <button
                type="button"
                onClick={() => onNavigate?.('pedidos')}
                className="text-left bg-sky-50/70 hover:bg-sky-100/70 border border-sky-200/80 rounded-lg p-2 transition-colors cursor-pointer"
                title="Ir para Gestão de Pedidos"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[9px] font-medium text-sky-800 uppercase leading-tight">Hoje</span>
                  <CalendarClock className="w-2.5 h-2.5 text-sky-600" />
                </div>
                <div className="text-xs font-bold font-mono text-sky-900 mt-0.5 leading-tight">
                  {ordersTodayCount}
                </div>
                <span className="text-[9px] text-sky-700 font-medium block leading-tight mt-0.5">
                  {ordersTodayCount > 0 ? `${todayDeliveryCount} del. • ${todayPickupCount} ret.` : 'Sem agendados'}
                </span>
              </button>

              {/* KPI 5: Em Produção */}
              <button
                type="button"
                onClick={() => onNavigate?.('producao')}
                className="text-left bg-purple-50/70 hover:bg-purple-100/70 border border-purple-200/80 rounded-lg p-2 transition-colors cursor-pointer"
                title="Ir para Produção"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[9px] font-medium text-purple-800 uppercase leading-tight">Em Produção</span>
                  <ChefHat className="w-2.5 h-2.5 text-purple-600" />
                </div>
                <div className="text-xs font-bold font-mono text-purple-900 mt-0.5 leading-tight">
                  {inProductionOrders}
                </div>
                <span className="text-[9px] text-purple-700 font-medium block leading-tight mt-0.5">
                  {readyOrders > 0
                    ? `${readyOrders} pronto(s)`
                    : `${Number.isInteger(itemsToProduceCount) ? itemsToProduceCount : itemsToProduceCount.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} itens na fila`}
                </span>
              </button>

              {/* KPI 6: Entregas Agendadas */}
              <button
                type="button"
                onClick={() => onNavigate?.('entregas')}
                className="text-left bg-blue-50/60 hover:bg-blue-100/70 border border-blue-200/80 rounded-lg p-2 transition-colors cursor-pointer"
                title="Ir para Entregas & Expedição"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[9px] font-medium text-blue-800 uppercase leading-tight">Entregas</span>
                  <Truck className="w-2.5 h-2.5 text-blue-600" />
                </div>
                <div className="text-xs font-bold font-mono text-blue-900 mt-0.5 leading-tight">
                  {deliveriesToday}
                </div>
                <span className="text-[9px] text-blue-700 font-medium block leading-tight mt-0.5">
                  {inRouteCount > 0 ? `${inRouteCount} em rota` : 'Na fila'}
                </span>
              </button>

              {/* KPI 7: Alerta de Estoque Mínimo */}
              <button
                type="button"
                onClick={() => onNavigate?.('estoque')}
                className={`text-left border rounded-lg p-2 transition-colors cursor-pointer ${
                  scopedLowStockCount > 0
                    ? 'bg-rose-50/70 hover:bg-rose-100/70 border-rose-200/80'
                    : 'bg-emerald-50/60 hover:bg-emerald-100/70 border-emerald-200/80'
                }`}
                title="Ir para Controle de Estoque"
              >
                <div className="flex items-center justify-between">
                  <span className={`text-[9px] font-medium uppercase leading-tight ${
                    scopedLowStockCount > 0 ? 'text-rose-800' : 'text-emerald-800'
                  }`}>Estoque Mín.</span>
                  <AlertTriangle className={`w-2.5 h-2.5 ${scopedLowStockCount > 0 ? 'text-rose-600' : 'text-emerald-600'}`} />
                </div>
                <div className={`text-xs font-bold font-mono mt-0.5 leading-tight ${
                  scopedLowStockCount > 0 ? 'text-rose-900' : 'text-emerald-900'
                }`}>
                  {scopedLowStockCount}
                </div>
                <span className={`text-[9px] font-medium block leading-tight mt-0.5 ${
                  scopedLowStockCount > 0 ? 'text-rose-700' : 'text-emerald-700'
                }`}>
                  {scopedLowStockCount > 0 ? 'Crítico' : 'Normal'}
                </span>
              </button>

              {/* KPI 8: Recorrência de Clientes */}
              <button
                type="button"
                onClick={() => onNavigate?.('clientes')}
                className="text-left bg-teal-50/70 hover:bg-teal-100/70 border border-teal-200/80 rounded-lg p-2 transition-colors cursor-pointer"
                title="Ir para Clientes"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[9px] font-medium text-teal-800 uppercase leading-tight">Recorrência</span>
                  <Users className="w-2.5 h-2.5 text-teal-600" />
                </div>
                <div className="text-xs font-bold font-mono text-teal-900 mt-0.5 leading-tight">
                  {repeatRate}%
                </div>
                <span className="text-[9px] text-teal-700 font-medium block leading-tight mt-0.5">
                  {repeatCustomers} de {uniqueOrderCustomers} cli.
                </span>
              </button>
                  </div>
                </div>
              )}
            </div>

            {/* 2A-CRM. Card de Monitoramento do CRM */}
            {userRole !== 'CONFEITEIRO' &&
              crmEnabled !== false &&
              (!allowedScreens || allowedScreens.includes('clientes')) &&
              (() => {
                const nowDate = new Date();
                const nowTs = nowDate.getTime();
                const curMonth = nowDate.getMonth();
                const curYear = nowDate.getFullYear();
                const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;

                const scopedConvs =
                  activeUnitId === 'all'
                    ? whatsappConversations
                    : whatsappConversations.filter(c => c.unidadeId === activeUnitId);
                const scopedLeads =
                  activeUnitId === 'all'
                    ? crmLeads
                    : crmLeads.filter(l => l.unidadeId === activeUnitId);

                const unreadMessages = scopedConvs.reduce(
                  (sum, c) => sum + Math.max(0, Number(c.naoLidasCount) || 0),
                  0
                );
                const unassignedConvs = scopedConvs.filter(
                  c => !c.atribuidoParaEmail && !c.atribuidoParaNome
                ).length;
                const activeWindows24h = scopedConvs.filter(c => {
                  if (!c.janela24hExpiraEm) return false;
                  const exp = new Date(c.janela24hExpiraEm).getTime();
                  return !Number.isNaN(exp) && exp > nowTs;
                }).length;

                const openLeads = scopedLeads.filter(
                  l => l.etapa !== FIXED_STAGE_WON && l.etapa !== FIXED_STAGE_LOST
                );
                const openPipelineValue = openLeads.reduce(
                  (sum, l) => sum + (Number(l.valorEstimado) || 0),
                  0
                );
                const hotLeadsCount = openLeads.filter(l => l.temperatura === 'QUENTE').length;
                const staleLeadsCount = openLeads.filter(l => {
                  const ref = l.ultimoContatoEm || l.updatedAt || l.createdAt;
                  if (!ref) return false;
                  const ts = new Date(ref).getTime();
                  return !Number.isNaN(ts) && nowTs - ts > sevenDaysMs;
                }).length;

                const wonLeads = scopedLeads.filter(l => l.etapa === FIXED_STAGE_WON);
                const lostLeadsCount = scopedLeads.filter(l => l.etapa === FIXED_STAGE_LOST).length;
                const closedTotal = wonLeads.length + lostLeadsCount;
                const conversionRate =
                  closedTotal > 0 ? Math.round((wonLeads.length / closedTotal) * 100) : 0;
                const wonThisMonth = wonLeads.filter(l => {
                  const ref = l.updatedAt || l.createdAt;
                  if (!ref) return false;
                  const d = new Date(ref);
                  return !Number.isNaN(d.getTime()) && d.getMonth() === curMonth && d.getFullYear() === curYear;
                });

                const pendingProspects = crmProspects.filter(
                  p => p.status === 'NAO_CONTATADO'
                ).length;
                const queuedDispatches = crmProspectQueue.filter(
                  q => q.status === 'PENDENTE'
                ).length;

                const isCloudApi = crmWhatsAppConfig?.transportMode === 'CLOUD_API';
                const marketingUsed = whatsappChannelMetrics?.monthlyMarketingUsed ?? 0;
                const marketingLimit = Math.max(1, crmWhatsAppConfig?.monthlyMarketingLimit ?? 200);
                const marketingPct = Math.min(100, Math.round((marketingUsed / marketingLimit) * 100));

                const navigateCrm = (
                  tab: 'BASE' | 'PROSPECCAO' | 'KANBAN' | 'REGUAS' | 'CHAT' | 'ROI'
                ) => {
                  if (onNavigateToCrmTab) {
                    onNavigateToCrmTab(tab);
                  } else {
                    onNavigate?.('clientes');
                  }
                  if (isMobileDrawer) onCloseMobileDrawer?.();
                };

                return (
                  <div className="rounded-xl border border-indigo-200 bg-gradient-to-br from-indigo-50/80 via-white to-sky-50/70 shadow-2xs overflow-hidden">
                    <button
                      type="button"
                      onClick={() => toggleIndicator('CRM')}
                      aria-expanded={expandedIndicator === 'CRM'}
                      className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-indigo-100/50 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <Sparkles className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                        <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-indigo-950 truncate">
                          Monitoramento CRM
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {expandedIndicator !== 'CRM' && (
                          <span
                            className={`text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded-full border whitespace-nowrap ${
                              unreadMessages > 0
                                ? 'bg-rose-50 text-rose-700 border-rose-200'
                                : 'bg-white/90 text-indigo-800 border-indigo-200'
                            }`}
                          >
                            {unreadMessages > 0
                              ? `${unreadMessages} msg`
                              : `${openLeads.length} leads`}
                          </span>
                        )}
                        {expandedIndicator === 'CRM' ? (
                          <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                        )}
                      </div>
                    </button>

                    {expandedIndicator === 'CRM' && (
                      <div className="p-3 border-t border-indigo-200/70 space-y-2.5">
                        {/* Canal Status */}
                        <div className="flex items-center justify-between gap-1.5 text-[10px]">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-bold border ${
                              isCloudApi
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                                : 'bg-slate-100 text-slate-700 border-slate-300'
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                isCloudApi ? 'bg-emerald-500' : 'bg-slate-400'
                              }`}
                            />
                            {isCloudApi ? 'API Oficial Meta' : 'Modo Manual'}
                          </span>
                          <span className="font-mono text-slate-600 font-semibold">
                            {activeWindows24h} jan. 24h ativa(s)
                          </span>
                        </div>

                        {/* 4 Mini-cards */}
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => navigateCrm('CHAT')}
                            className={`text-left rounded-lg p-2 border transition-colors cursor-pointer ${
                              unreadMessages > 0
                                ? 'bg-rose-50/80 hover:bg-rose-100/80 border-rose-200'
                                : 'bg-emerald-50/70 hover:bg-emerald-100/70 border-emerald-200/80'
                            }`}
                            title="Abrir Chat WhatsApp"
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span
                                className={`text-[9px] font-medium uppercase leading-tight ${
                                  unreadMessages > 0 ? 'text-rose-800' : 'text-emerald-800'
                                }`}
                              >
                                Chat WhatsApp
                              </span>
                              <MessageCircle
                                className={`w-2.5 h-2.5 shrink-0 ${
                                  unreadMessages > 0 ? 'text-rose-600' : 'text-emerald-600'
                                }`}
                              />
                            </div>
                            <div
                              className={`text-xs font-bold font-mono mt-0.5 leading-tight ${
                                unreadMessages > 0 ? 'text-rose-900' : 'text-emerald-950'
                              }`}
                            >
                              {unreadMessages} não lida(s)
                            </div>
                            <span
                              className={`text-[9px] font-medium block leading-tight mt-0.5 ${
                                unreadMessages > 0 ? 'text-rose-700' : 'text-emerald-700'
                              }`}
                            >
                              {unassignedConvs} sem resp.
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => navigateCrm('KANBAN')}
                            className="text-left bg-indigo-50/70 hover:bg-indigo-100/70 border border-indigo-200/80 rounded-lg p-2 transition-colors cursor-pointer"
                            title="Abrir Funil de Vendas"
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-[9px] font-medium text-indigo-800 uppercase leading-tight">
                                Funil Aberto
                              </span>
                              <Flame className="w-2.5 h-2.5 text-amber-600 shrink-0" />
                            </div>
                            <div className="text-xs font-bold font-mono text-indigo-950 mt-0.5 leading-tight">
                              {openLeads.length} leads
                            </div>
                            <span className="text-[9px] text-indigo-700 font-semibold block leading-tight mt-0.5 truncate">
                              R$ {formatCurrencyBR(openPipelineValue)} • {hotLeadsCount} quente(s)
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => navigateCrm('PROSPECCAO')}
                            className="text-left bg-sky-50/70 hover:bg-sky-100/70 border border-sky-200/80 rounded-lg p-2 transition-colors cursor-pointer"
                            title="Abrir Prospecção"
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-[9px] font-medium text-sky-800 uppercase leading-tight">
                                Prospecção
                              </span>
                              <Send className="w-2.5 h-2.5 text-sky-600 shrink-0" />
                            </div>
                            <div className="text-xs font-bold font-mono text-sky-950 mt-0.5 leading-tight">
                              {pendingProspects} novo(s)
                            </div>
                            <span className="text-[9px] text-sky-700 font-medium block leading-tight mt-0.5">
                              {queuedDispatches} na fila
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => navigateCrm('ROI')}
                            className="text-left bg-violet-50/70 hover:bg-violet-100/70 border border-violet-200/80 rounded-lg p-2 transition-colors cursor-pointer"
                            title="Abrir ROI & Conversão"
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-[9px] font-medium text-violet-800 uppercase leading-tight">
                                Conversão
                              </span>
                              <TrendingUp className="w-2.5 h-2.5 text-violet-600 shrink-0" />
                            </div>
                            <div className="text-xs font-bold font-mono text-violet-950 mt-0.5 leading-tight">
                              {conversionRate}%
                            </div>
                            <span className="text-[9px] text-violet-700 font-medium block leading-tight mt-0.5">
                              {wonThisMonth.length} ganho(s) no mês
                            </span>
                          </button>
                        </div>

                        {staleLeadsCount > 0 && (
                          <button
                            type="button"
                            onClick={() => navigateCrm('KANBAN')}
                            className="w-full text-left px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100/80 border border-amber-300 text-[10px] font-semibold text-amber-900 flex items-center gap-1.5 cursor-pointer transition-colors"
                          >
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                            <span>
                              {staleLeadsCount} oportunidade(s) sem contato há +7 dias
                            </span>
                          </button>
                        )}

                        {isCloudApi && (
                          <div className="bg-white/90 border border-indigo-200/70 rounded-lg px-2.5 py-1.5 space-y-1">
                            <div className="flex items-center justify-between text-[10px]">
                              <span className="font-semibold text-slate-600">
                                Cota Marketing Meta (mês)
                              </span>
                              <span className="font-mono font-bold text-indigo-900">
                                {marketingUsed}/{marketingLimit}
                              </span>
                            </div>
                            <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all ${
                                  marketingPct >= 90
                                    ? 'bg-rose-500'
                                    : marketingPct >= 70
                                    ? 'bg-amber-500'
                                    : 'bg-indigo-600'
                                }`}
                                style={{ width: `${marketingPct}%` }}
                              />
                            </div>
                          </div>
                        )}

                        <div className="grid grid-cols-4 gap-1 pt-0.5">
                          {(
                            [
                              { tab: 'CHAT', label: 'Chat' },
                              { tab: 'KANBAN', label: 'Funil' },
                              { tab: 'REGUAS', label: 'Réguas' },
                              { tab: 'ROI', label: 'ROI' },
                            ] as const
                          ).map(item => (
                            <button
                              key={item.tab}
                              type="button"
                              onClick={() => navigateCrm(item.tab)}
                              className="py-1 px-1.5 rounded-md bg-white hover:bg-indigo-50 border border-indigo-200 text-[10px] font-bold text-indigo-800 cursor-pointer transition-colors text-center"
                            >
                              {item.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

            {/* 2B. Card de Bonificações (ADMIN e GERENTE) */}
            {canViewFinancials(userRole, allowedScreens) && (
              <div className="rounded-xl border border-purple-200 bg-gradient-to-br from-purple-50 to-fuchsia-50/70 shadow-2xs overflow-hidden">
                <button
                  type="button"
                  onClick={() => toggleIndicator('BONIFICACOES')}
                  aria-expanded={expandedIndicator === 'BONIFICACOES'}
                  className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-purple-100/50 transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Gift className="w-3.5 h-3.5 text-purple-600 shrink-0" />
                    <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-purple-900 truncate">
                      Bonificações
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {expandedIndicator !== 'BONIFICACOES' && (
                      <span className="text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded-full bg-white/90 text-purple-800 border border-purple-200 whitespace-nowrap">
                        {bonificacaoAnalytics.totalCount} • R$ {formatCurrencyBR(bonificacaoAnalytics.totalCommercial)}
                      </span>
                    )}
                    {expandedIndicator === 'BONIFICACOES' ? (
                      <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                    )}
                  </div>
                </button>

                {expandedIndicator === 'BONIFICACOES' && (
                  <div className="p-3 border-t border-purple-200/70 space-y-2.5">
                    <div className="grid grid-cols-2 gap-2">
                      <div className="bg-white/90 border border-purple-200/80 rounded-lg p-2">
                        <span className="text-[9px] font-medium text-purple-700 uppercase block leading-tight">
                          No Mês Atual
                        </span>
                        <div className="text-xs font-bold font-mono text-purple-950 mt-0.5">
                          R$ {formatCurrencyBR(bonificacaoAnalytics.monthCommercial)}
                        </div>
                        <span className="text-[9px] text-purple-700 font-semibold block">
                          {bonificacaoAnalytics.monthCount} {bonificacaoAnalytics.monthCount === 1 ? 'pedido' : 'pedidos'}
                        </span>
                      </div>
                      <div className="bg-white/90 border border-purple-200/80 rounded-lg p-2">
                        <span className="text-[9px] font-medium text-purple-700 uppercase block leading-tight">
                          Total Período
                        </span>
                        <div className="text-xs font-bold font-mono text-purple-950 mt-0.5">
                          R$ {formatCurrencyBR(bonificacaoAnalytics.totalCommercial)}
                        </div>
                        <span className="text-[9px] text-purple-700 font-semibold block">
                          {bonificacaoAnalytics.totalCount} ped. ({bonificacaoAnalytics.shareOfRevenuePct.toFixed(1)}% fat.)
                        </span>
                      </div>
                    </div>

                    {bonificacaoAnalytics.byReason.length === 0 ? (
                      <p className="text-[11px] text-purple-800/75 text-center py-1">
                        Nenhum pedido bonificado neste recorte.
                      </p>
                    ) : (
                      <div className="space-y-1">
                        <span className="text-[9px] font-mono font-bold uppercase tracking-wider text-purple-800 block">
                          Por Motivo (Valor Comercial)
                        </span>
                        {bonificacaoAnalytics.byReason.map(item => (
                          <div
                            key={item.label}
                            className="flex items-center justify-between gap-2 text-[11px] bg-white/80 border border-purple-100 rounded-lg px-2 py-1"
                          >
                            <span className="text-slate-700 font-medium truncate" title={item.label}>
                              {item.label} ({item.count})
                            </span>
                            <span className="font-mono font-bold text-purple-900 shrink-0">
                              R$ {formatCurrencyBR(item.commercial)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => setIsBonificacoesReportOpen(true)}
                      className="w-full py-2 px-3 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-2xs"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
                      <span>Gerar Lista por Período (PDF / XLSX)</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* 3. Gráficos por Região, Produto e Unidade */}
            <IndicadoresCharts
              orders={customerValidOrders}
              products={products}
              customers={customers}
              units={units}
              financialRecords={financialRecords}
              financialChannels={financialChannels}
              canViewFinancials={canViewFinancials(userRole, allowedScreens)}
              isRegionExpanded={expandedIndicator === 'REGIAO'}
              onToggleRegion={() => toggleIndicator('REGIAO')}
              isProductExpanded={expandedIndicator === 'PRODUTO'}
              onToggleProduct={() => toggleIndicator('PRODUTO')}
              isUnitExpanded={expandedIndicator === 'UNIDADE'}
              onToggleUnit={() => toggleIndicator('UNIDADE')}
            />
          </div>
        )}

        {/* ABA 2: FERRAMENTAS (Accordion - only one expanded at a time, default WHATSAPP) */}
        {activeTab === 'FERRAMENTAS' && (
          <div className="space-y-3">
            {/* Card 1: Resumo do WhatsApp */}
            <div className="rounded-xl border-2 border-emerald-500 bg-emerald-50/60 shadow-2xs overflow-hidden">
              <div
                onClick={() =>
                  setExpandedTool(prev => (prev === 'WHATSAPP' ? null : 'WHATSAPP'))
                }
                className="w-full flex items-center justify-between gap-2 px-3 py-2.5 bg-emerald-50 hover:bg-emerald-100/80 transition-colors cursor-pointer text-left"
              >
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setExpandedTool(prev => (prev === 'WHATSAPP' ? null : 'WHATSAPP'));
                  }}
                  className="flex items-center gap-2 min-w-0 text-left cursor-pointer"
                >
                  <MessageSquare className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span className="text-xs font-bold text-slate-900 whitespace-nowrap truncate">
                    Resumo do Pedido
                  </span>
                </button>
                <div className="flex items-center gap-1.5 shrink-0">
                  {targetOrder && (
                    <div
                      className="relative inline-flex items-center"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <select
                        aria-label="Selecionar pedido para resumo"
                        value={targetOrder.id}
                        onChange={(e) => {
                          const chosen =
                            selectableOrders.find(o => o.id === e.target.value) ||
                            orders.find(o => o.id === e.target.value);
                          if (chosen) {
                            setLocalSelectedOrderId(chosen.id);
                            onSelectOrder?.(chosen);
                          }
                        }}
                        className="appearance-none text-[10px] font-mono font-bold pl-2.5 pr-5 py-0.5 rounded-full bg-brand-50 text-brand-700 border border-brand-200 cursor-pointer focus:outline-none focus:ring-1 focus:ring-brand-500 max-w-[104px] 2xl:max-w-[120px] truncate"
                      >
                        {selectableOrders.map(o => (
                          <option key={o.id} value={o.id}>
                            {o.numeroPedido}
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="w-2.5 h-2.5 text-brand-600 pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2" />
                    </div>
                  )}
                  <button
                    type="button"
                    aria-label={
                      expandedTool === 'WHATSAPP'
                        ? 'Recolher Resumo do Pedido'
                        : 'Expandir Resumo do Pedido'
                    }
                    onClick={(e) => {
                      e.stopPropagation();
                      setExpandedTool(prev => (prev === 'WHATSAPP' ? null : 'WHATSAPP'));
                    }}
                    className="text-slate-500 cursor-pointer"
                  >
                    {expandedTool === 'WHATSAPP' ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              {expandedTool === 'WHATSAPP' && (
                <div className="p-3 border-t border-[#e2e8f0] space-y-2.5">
                  <div className="grid grid-cols-2 bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setWaPreviewMode('RESUMO')}
                      className={`py-1 px-2 rounded-md font-bold transition-all cursor-pointer ${
                        waPreviewMode === 'RESUMO'
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      Resumo Completo
                    </button>
                    <button
                      type="button"
                      onClick={() => setWaPreviewMode('STATUS')}
                      className={`py-1 px-2 rounded-md font-bold transition-all cursor-pointer truncate ${
                        waPreviewMode === 'STATUS'
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      Status ({targetOrder?.status || 'PENDENTE'})
                    </button>
                  </div>

                  <div className="bg-[#f8f9ff] border border-slate-200 rounded-xl p-3 text-xs font-mono text-slate-800 whitespace-pre-wrap leading-relaxed max-h-64 overflow-y-auto shadow-inner select-text">
                    {whatsappMessage}
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={handleCopy}
                      className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-[11px] font-bold transition-all shadow-2xs cursor-pointer ${
                        copied
                          ? 'bg-emerald-600 text-white'
                          : 'bg-brand-600 hover:bg-brand-700 text-white'
                      }`}
                    >
                      {copied ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>Copiado!</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copiar Texto</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={!targetOrder}
                      onClick={() => {
                        if (!targetOrder) return;
                        dispatchWhatsAppMessage(targetOrder.clienteTelefone, whatsappMessage);
                      }}
                      className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-[11px] font-bold bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 text-white transition-all shadow-2xs cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Enviar WhatsApp</span>
                    </button>
                  </div>

                  {waSettings.includeTrackingLink && targetOrder?.trackingToken && targetOrder.status !== 'CANCELADO' && (
                    <button
                      type="button"
                      onClick={() => {
                        const url = buildOrderTrackingUrl(targetOrder.trackingToken);
                        if (!url) return;
                        navigator.clipboard.writeText(url);
                        setTrackingCopied(true);
                        setTimeout(() => setTrackingCopied(false), 2500);
                      }}
                      className="w-full flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg text-[11px] font-semibold bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 transition-colors cursor-pointer"
                    >
                      {trackingCopied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <ExternalLink className="w-3.5 h-3.5 text-brand-600" />}
                      <span>{trackingCopied ? 'Link de Rastreio Copiado!' : 'Copiar Link de Rastreio'}</span>
                    </button>
                  )}

                  {targetOrder && isPixPaymentPending(targetOrder) && (
                    <PixQrCodeCard
                      pixKey={resolveOrderPixKey(targetOrder, units)}
                      brCode={buildOrderPixBrCode(targetOrder, units)}
                      amount={getOrderRemainingAmount(targetOrder)}
                      unitName={resolveOrderUnit(targetOrder, units)?.nome || 'Beju Caramelos'}
                      compact
                      showQrByDefault={false}
                      showDynamicQr={waSettings.enableDynamicPixQrCode}
                    />
                  )}
                </div>
              )}
            </div>

            {/* Card 2: Pagamentos Pendentes */}
            {(() => {
              const allPendingItems = buildOpenReceivables({
                orders: scopedOrders,
                units,
                financialRecords,
                financialChannels: activeFinancialChannels,
                criterion: paymentCriterion,
              });

              const filteredPendingItems = allPendingItems.filter(item => {
                if (paymentFilter === 'TODOS') return true;
                return item.subStatus === paymentFilter;
              });

              const filteredTotalToReceive = Number(
                filteredPendingItems.reduce((sum, item) => sum + item.saldoReceber, 0).toFixed(2)
              );
              const filteredOverdueCount = filteredPendingItems.filter(
                item => item.daysOverdue !== null && item.daysOverdue > 0
              ).length;

              return (
                <div className="rounded-xl border-2 border-emerald-500 bg-emerald-50/60 shadow-2xs overflow-hidden">
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedTool(prev =>
                        prev === 'PAGAMENTOS_PENDENTES' ? null : 'PAGAMENTOS_PENDENTES'
                      )
                    }
                    className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 bg-emerald-50 hover:bg-emerald-100/80 transition-colors cursor-pointer text-left"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Wallet className="w-4 h-4 text-amber-600 shrink-0" />
                      <span className="text-xs font-bold text-slate-900 truncate">
                        Pagamentos Pendentes
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                        {allPendingItems.length}
                      </span>
                      {expandedTool === 'PAGAMENTOS_PENDENTES' ? (
                        <ChevronUp className="w-4 h-4 text-slate-500" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-slate-500" />
                      )}
                    </div>
                  </button>

                  {expandedTool === 'PAGAMENTOS_PENDENTES' && (
                    <div className="p-3 border-t border-[#e2e8f0] space-y-2.5 text-xs">
                      <div className="bg-white border border-slate-200 rounded-lg px-2.5 py-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-slate-600 truncate">
                            Total a receber
                          </span>
                          <span className="text-xs font-mono font-bold text-amber-800 shrink-0">
                            R$ {formatCurrencyBR(filteredTotalToReceive)}
                          </span>
                        </div>
                        {filteredOverdueCount > 0 && (
                          <div className="text-[10px] font-semibold text-rose-700 mt-0.5">
                            {filteredOverdueCount} vencido(s) em atraso
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => setIsReceivablesReportOpen(true)}
                        title="Abrir Relatório Completo de Contas a Receber Abertas (PDF / Excel)"
                        aria-label="Abrir Relatório Completo de Contas a Receber Abertas (PDF / Excel)"
                        className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold rounded-lg shadow-xs transition-colors cursor-pointer"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
                        <span>Abrir Relatório Completo (PDF / Excel)</span>
                      </button>

                      {/* Criterion Selector: Financeiro vs Editar Pedido */}
                      <div
                        className="grid grid-cols-2 bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-[10px]"
                        role="group"
                        aria-label="Critério de filtro de contas a receber"
                      >
                        <button
                          type="button"
                          onClick={() => setPaymentCriterion('FINANCEIRO_SALDO')}
                          title="Filtrar pelos pedidos com Saldo a Pagar em aberto no Financeiro"
                          className={`py-1 px-1.5 rounded-md font-bold transition-all cursor-pointer truncate ${
                            paymentCriterion === 'FINANCEIRO_SALDO'
                              ? 'bg-emerald-600 text-white shadow-2xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          Saldo Financeiro
                        </button>
                        <button
                          type="button"
                          onClick={() => setPaymentCriterion('PEDIDO_STATUS')}
                          title="Filtrar pela Situação do Pagamento na tela Editar Pedido (Pendente ou Sinal)"
                          className={`py-1 px-1.5 rounded-md font-bold transition-all cursor-pointer truncate ${
                            paymentCriterion === 'PEDIDO_STATUS'
                              ? 'bg-emerald-600 text-white shadow-2xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          Situação Pedido
                        </button>
                      </div>

                      <div className="grid grid-cols-3 bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-[10px]">
                        {([
                          { id: 'TODOS', label: `Todos (${allPendingItems.length})` },
                          {
                            id: 'PENDENTE',
                            label: paymentCriterion === 'FINANCEIRO_SALDO' ? 'Sem extrato' : 'Pendente',
                          },
                          {
                            id: 'SINAL',
                            label: paymentCriterion === 'FINANCEIRO_SALDO' ? 'Parcial' : 'Sinal',
                          },
                        ] as const).map(tab => (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => setPaymentFilter(tab.id)}
                            className={`py-1 px-1.5 rounded-md font-bold transition-all cursor-pointer truncate ${
                              paymentFilter === tab.id
                                ? 'bg-white text-slate-900 shadow-2xs'
                                : 'text-slate-500 hover:text-slate-800'
                            }`}
                          >
                            {tab.label}
                          </button>
                        ))}
                      </div>

                      <div className="max-h-72 overflow-y-auto space-y-2 pr-0.5">
                        {filteredPendingItems.length === 0 ? (
                          <div className="py-5 text-center text-[11px] text-slate-400">
                            Nenhuma conta em aberto neste filtro.
                          </div>
                        ) : (
                          filteredPendingItems.map(item => {
                            const { order } = item;
                            const payStatus = getEffectivePaymentStatus(order);
                            const paid = getOrderPaidAmount(order);
                            const isEditingDeposit = editingDepositOrderId === order.id;

                            return (
                              <div
                                key={order.id}
                                className="rounded-xl border border-slate-200 bg-white p-2.5 space-y-2"
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <button
                                    type="button"
                                    onClick={() => onSelectOrder?.(order)}
                                    className="text-left min-w-0 cursor-pointer"
                                    title="Selecionar pedido"
                                  >
                                    <div className="flex flex-wrap items-center gap-1">
                                      <span className="font-mono font-bold text-[11px] text-slate-900">
                                        {order.numeroPedido}
                                      </span>
                                      <span
                                        className={`text-[9px] font-semibold px-1.5 py-0.5 rounded-full border ${
                                          item.subStatus === 'SINAL'
                                            ? PAYMENT_STATUS_BADGE_CLASSES.SINAL
                                            : PAYMENT_STATUS_BADGE_CLASSES.PENDENTE
                                        }`}
                                      >
                                        {paymentCriterion === 'FINANCEIRO_SALDO'
                                          ? item.subStatus === 'SINAL'
                                            ? 'Parcial'
                                            : 'Sem extrato'
                                          : PAYMENT_STATUS_LABELS[item.subStatus]}
                                      </span>
                                      {item.agingTone === 'rose' && (
                                        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                                          {item.agingLabel}
                                        </span>
                                      )}
                                      {item.agingTone === 'amber' && (
                                        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                                          Hoje
                                        </span>
                                      )}
                                      {item.hasDiscrepancy && (
                                        <span
                                          title={
                                            paymentCriterion === 'FINANCEIRO_SALDO'
                                              ? 'Situação no pedido está como Pago, mas falta lançamento/conciliação no Financeiro'
                                              : 'Financeiro já está Conciliado, mas a Situação do Pedido ainda está em aberto'
                                          }
                                          className="text-[9px] font-semibold px-1.5 py-0.5 rounded-full bg-purple-50 text-purple-800 border border-purple-200"
                                        >
                                          {paymentCriterion === 'FINANCEIRO_SALDO'
                                            ? 'Ped: Pago'
                                            : 'Fin: Conciliado'}
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-[11px] font-semibold text-slate-700 truncate mt-0.5">
                                      {order.clienteNome}
                                    </div>
                                  </button>
                                  <div className="text-right shrink-0">
                                    <div className="text-[11px] font-mono font-bold text-slate-900">
                                      R$ {formatCurrencyBR(item.saldoReceber)}
                                    </div>
                                    <div className="text-[9px] font-mono text-slate-400 uppercase">
                                      {order.formaPagamento}
                                      {item.valorRecebido > 0
                                        ? ` • ${
                                            paymentCriterion === 'FINANCEIRO_SALDO' ? 'Ext' : 'Pago'
                                          } R$ ${formatCurrencyBR(item.valorRecebido)}`
                                        : ''}
                                    </div>
                                  </div>
                                </div>

                                {isEditingDeposit ? (
                                  <div className="pt-1.5 border-t border-slate-100 space-y-1.5">
                                    <div className="flex items-center gap-1.5">
                                      <CurrencyInput
                                        allowEmpty
                                        value={depositDraftValue}
                                        onChangeValue={val =>
                                          setDepositDraftValue(Math.min(order.valorTotal, Math.max(0, val)))
                                        }
                                        className="flex-1 min-w-0 bg-slate-50 border border-slate-300 rounded-lg px-2 py-1 text-[11px] font-mono font-bold"
                                      />
                                      <button
                                        type="button"
                                        onClick={() => {
                                          if (!onSaveOrder) return;
                                          const clamped = Math.min(order.valorTotal, Math.max(0, depositDraftValue));
                                          onSaveOrder({
                                            ...order,
                                            statusPagamento: clamped >= order.valorTotal ? 'PAGO' : clamped > 0 ? 'SINAL' : 'PENDENTE',
                                            valorPago: clamped,
                                          });
                                          setEditingDepositOrderId(null);
                                        }}
                                        className="px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-[10px] font-bold cursor-pointer shrink-0"
                                      >
                                        Salvar
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setEditingDepositOrderId(null)}
                                        className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 text-[10px] font-semibold cursor-pointer shrink-0"
                                      >
                                        Cancelar
                                      </button>
                                    </div>
                                  </div>
                                ) : (
                                  <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-slate-100">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingDepositOrderId(order.id);
                                        setDepositDraftValue(
                                          payStatus === 'SINAL'
                                            ? paid
                                            : Number((order.valorTotal / 2).toFixed(2))
                                        );
                                      }}
                                      className="py-1 px-2 rounded-lg border border-sky-200 bg-sky-50 hover:bg-sky-100 text-sky-700 text-[10px] font-bold cursor-pointer transition-colors"
                                    >
                                      {payStatus === 'SINAL' ? 'Editar Sinal' : 'Registrar Sinal'}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        onSaveOrder?.({
                                          ...order,
                                          statusPagamento: 'PAGO',
                                          valorPago: order.valorTotal,
                                        });
                                      }}
                                      className="py-1 px-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold cursor-pointer transition-colors"
                                    >
                                      Marcar Pago
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Card 2b: Conciliação (Prévia por Unidade) */}
            {canViewFinancials(userRole, allowedScreens) && (
              <div className="rounded-xl border-2 border-emerald-500 bg-emerald-50/60 shadow-2xs overflow-hidden">
                <button
                  type="button"
                  onClick={() =>
                    setExpandedTool(prev => (prev === 'CONCILIACAO' ? null : 'CONCILIACAO'))
                  }
                  className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 bg-emerald-50 hover:bg-emerald-100/80 transition-colors cursor-pointer text-left"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Landmark className="w-4 h-4 text-teal-600 shrink-0" />
                    <span className="text-xs font-bold text-slate-900 truncate">Conciliação</span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-teal-50 text-teal-800 border border-teal-200">
                      {conciliationPreview.totalOrders} ped.
                    </span>
                    {expandedTool === 'CONCILIACAO' ? (
                      <ChevronUp className="w-4 h-4 text-slate-500" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-500" />
                    )}
                  </div>
                </button>

                {expandedTool === 'CONCILIACAO' && (
                  <div className="p-3 border-t border-[#e2e8f0] space-y-2.5 text-xs">
                    <div className="grid grid-cols-2 gap-1.5">
                      <div className="bg-slate-50 border border-slate-200 rounded-lg p-2">
                        <span className="block text-[9px] font-mono uppercase text-slate-500">
                          Valor
                        </span>
                        <span className="text-[11px] font-mono font-bold text-slate-900">
                          R$ {formatCurrencyBR(conciliationPreview.grandTotalValor)}
                        </span>
                      </div>
                      <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-2">
                        <span className="block text-[9px] font-mono uppercase text-emerald-800">
                          Recebido
                        </span>
                        <span className="text-[11px] font-mono font-bold text-emerald-700">
                          R$ {formatCurrencyBR(conciliationPreview.grandTotalRecebido)}
                        </span>
                      </div>
                      <div
                        className={`col-span-2 border rounded-lg p-2 flex items-center justify-between ${
                          conciliationPreview.grandTotalSaldo > 0.009
                            ? 'bg-rose-50 border-rose-200'
                            : 'bg-emerald-50 border-emerald-200'
                        }`}
                      >
                        <span
                          className={`text-[9px] font-mono uppercase font-bold ${
                            conciliationPreview.grandTotalSaldo > 0.009
                              ? 'text-rose-800'
                              : 'text-emerald-800'
                          }`}
                        >
                          Saldo a Receber
                        </span>
                        <span
                          className={`text-[11px] font-mono font-bold ${
                            conciliationPreview.grandTotalSaldo > 0.009
                              ? 'text-rose-700'
                              : 'text-emerald-700'
                          }`}
                        >
                          R$ {formatCurrencyBR(conciliationPreview.grandTotalSaldo)}
                        </span>
                      </div>
                    </div>

                    {conciliationPreview.groups.length === 0 ? (
                      <div className="py-4 text-center text-[11px] text-slate-400">
                        Nenhum pedido elegível para conciliação.
                      </div>
                    ) : (
                      <div className="border border-slate-200 rounded-lg overflow-x-auto max-w-full max-h-64 overflow-y-auto">
                        <table className="w-full text-left border-collapse text-[10px]">
                          <thead className="sticky top-0 bg-emerald-50 border-b border-emerald-200 text-[9px] font-mono uppercase text-emerald-900">
                            <tr>
                              <th className="py-1 px-1.5 font-bold">Unidade</th>
                              <th className="py-1 px-1 text-center font-bold">Ped.</th>
                              <th className="py-1 px-1 text-right font-bold">Valor</th>
                              <th className="py-1 px-1 text-right font-bold">Receb.</th>
                              <th className="py-1 px-1.5 text-right font-bold">Saldo</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {conciliationPreview.groups.map(group => (
                              <React.Fragment key={`${group.unidadeId}-${group.unidadeNome}`}>
                                <tr className="bg-emerald-50/40">
                                  <td className="py-1 px-1.5 font-bold text-slate-900 max-w-[82px] truncate" title={group.unidadeNome}>
                                    {group.unidadeNome}
                                  </td>
                                  <td className="py-1 px-1 text-center font-mono font-bold text-slate-700">
                                    {group.rows.length}
                                  </td>
                                  <td className="py-1 px-1 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                                    {formatCurrencyBR(group.totalValor)}
                                  </td>
                                  <td className="py-1 px-1 text-right font-mono font-bold text-emerald-700 whitespace-nowrap">
                                    {formatCurrencyBR(group.totalRecebido)}
                                  </td>
                                  <td
                                    className={`py-1 px-1.5 text-right font-mono font-bold whitespace-nowrap ${
                                      group.totalSaldo > 0.009
                                        ? 'text-rose-600'
                                        : 'text-emerald-700'
                                    }`}
                                  >
                                    {formatCurrencyBR(group.totalSaldo)}
                                  </td>
                                </tr>
                                {group.subgroups.map(sg => (
                                  <tr
                                    key={`${group.unidadeId}-${group.unidadeNome}-${sg.key}`}
                                    className="bg-white"
                                  >
                                    <td className="py-0.5 pl-3 pr-1 text-[9px] font-semibold whitespace-nowrap">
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
                                    <td className="py-0.5 px-1 text-center font-mono text-[9px] text-slate-600">
                                      {sg.rows.length}
                                    </td>
                                    <td className="py-0.5 px-1 text-right font-mono text-[9px] text-slate-700 whitespace-nowrap">
                                      {formatCurrencyBR(sg.totalValor)}
                                    </td>
                                    <td className="py-0.5 px-1 text-right font-mono text-[9px] text-emerald-700 whitespace-nowrap">
                                      {formatCurrencyBR(sg.totalRecebido)}
                                    </td>
                                    <td
                                      className={`py-0.5 px-1.5 text-right font-mono text-[9px] font-semibold whitespace-nowrap ${
                                        sg.totalSaldo > 0.009
                                          ? 'text-rose-600'
                                          : 'text-emerald-700'
                                      }`}
                                    >
                                      {formatCurrencyBR(sg.totalSaldo)}
                                    </td>
                                  </tr>
                                ))}
                              </React.Fragment>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}

                    {onNavigate && currentScreen !== 'financeiro' && (
                      <button
                        type="button"
                        onClick={() => {
                          onNavigate('financeiro');
                          onCloseMobileDrawer?.();
                        }}
                        className="w-full py-1.5 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <Landmark className="w-3.5 h-3.5" />
                        <span>Abrir tela Financeiro</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Card 2: Roteirizador Google Maps & PDF */}
            <RoutePlannerTool
              orders={orders}
              products={products}
              units={units}
              customers={customers}
              activeUnitId={activeUnitId}
              selectedDeliveryIds={selectedDeliveryIds}
              onChangeSelectedDeliveryIds={onChangeSelectedDeliveryIds}
              onNavigate={onNavigate}
              isExpanded={expandedTool === 'ROTEIRIZADOR'}
              onToggleExpand={() =>
                setExpandedTool(prev => (prev === 'ROTEIRIZADOR' ? null : 'ROTEIRIZADOR'))
              }
            />

            {/* Card 3: Buscador de CEP & Endereço */}
            <CepFinderTool
              customers={customers}
              onSaveCustomer={onSaveCustomer}
              isExpanded={expandedTool === 'BUSCA_CEP'}
              onToggleExpand={() =>
                setExpandedTool(prev => (prev === 'BUSCA_CEP' ? null : 'BUSCA_CEP'))
              }
            />

            {/* Card 4: Planejamento de Produção (Tabela Dinâmica) */}
            <div className="bg-emerald-50/60 border-2 border-emerald-500 rounded-xl shadow-xs overflow-hidden">
              <button
                type="button"
                onClick={() =>
                  setExpandedTool(prev =>
                    prev === 'PLANEJAMENTO_PRODUCAO' ? null : 'PLANEJAMENTO_PRODUCAO'
                  )
                }
                className="w-full px-3.5 py-2.5 bg-emerald-50 hover:bg-emerald-100/80 flex items-center justify-between text-left transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <ChefHat className="w-4 h-4 text-orange-600 shrink-0" />
                  <span className="text-xs font-bold text-slate-900 truncate">
                    Planejamento de Produção
                  </span>
                </div>
                {expandedTool === 'PLANEJAMENTO_PRODUCAO' ? (
                  <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                )}
              </button>

              {expandedTool === 'PLANEJAMENTO_PRODUCAO' && (
                <div className="p-3.5 space-y-2.5 border-t border-slate-100 text-xs">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">De:</label>
                      <input
                        type="date"
                        value={progStartDate}
                        onChange={(e) => setProgStartDate(e.target.value)}
                        className="w-full bg-white border border-slate-300 rounded-lg px-2 py-1 text-[11px] font-mono text-slate-800"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">Até:</label>
                      <input
                        type="date"
                        value={progEndDate}
                        onChange={(e) => setProgEndDate(e.target.value)}
                        className="w-full bg-white border border-slate-300 rounded-lg px-2 py-1 text-[11px] font-mono text-slate-800"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500 mb-1">Data/Turno:</label>
                    <div className="flex flex-wrap gap-1">
                      <button
                        type="button"
                        onClick={() => setProgSelectedShifts(['MANHA', 'TARDE', 'NOITE'])}
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border transition-colors cursor-pointer ${
                          progSelectedShifts.length === 3
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        Todos
                      </button>
                      {([
                        { id: 'MANHA', label: 'Manhã' },
                        { id: 'TARDE', label: 'Tarde' },
                        { id: 'NOITE', label: 'Noite' },
                      ] as const).map(sh => {
                        const active = progSelectedShifts.includes(sh.id);
                        return (
                          <button
                            key={sh.id}
                            type="button"
                            onClick={() =>
                              setProgSelectedShifts(prev => {
                                if (prev.includes(sh.id)) {
                                  return prev.length > 1 ? prev.filter(s => s !== sh.id) : prev;
                                }
                                return [...prev, sh.id];
                              })
                            }
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border transition-colors cursor-pointer ${
                              active && progSelectedShifts.length < 3
                                ? 'bg-brand-600 text-white border-brand-600'
                                : active
                                ? 'bg-brand-50 text-brand-700 border-brand-200'
                                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                            }`}
                          >
                            {sh.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsProgramacaoModalOpen(true)}
                    className="w-full flex items-center justify-center gap-1.5 py-2 px-3 bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold rounded-lg shadow-xs transition-colors cursor-pointer"
                  >
                    <ChefHat className="w-3.5 h-3.5" />
                    <span>Abrir Programação de Produção</span>
                  </button>
                </div>
              )}
            </div>

            {/* Card 5: Tutorial Interativo da Tela Atual */}
            <div className="bg-emerald-50/60 border-2 border-emerald-500 rounded-xl shadow-xs overflow-hidden">
              <button
                type="button"
                onClick={() =>
                  setExpandedTool(prev => (prev === 'TUTORIAL' ? null : 'TUTORIAL'))
                }
                className="w-full px-3.5 py-2.5 bg-emerald-50 hover:bg-emerald-100/80 flex items-center justify-between text-left transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <HelpCircle className="w-4 h-4 text-purple-600 shrink-0" />
                  <span className="text-xs font-bold text-slate-900 truncate">
                    Tutorial da Tela
                  </span>
                </div>
                {expandedTool === 'TUTORIAL' ? (
                  <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                )}
              </button>

              {expandedTool === 'TUTORIAL' && (
                <div className="p-3.5 space-y-2.5 border-t border-slate-100 text-xs">
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    Veja o passo a passo guiado dos recursos da tela aberta no momento.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      if (isMobileDrawer && onCloseMobileDrawer) {
                        onCloseMobileDrawer();
                      }
                      if (onOpenTutorial) {
                        onOpenTutorial();
                      } else {
                        setIsTutorialOpen(true);
                      }
                    }}
                    className="w-full flex items-center justify-center gap-1.5 py-2 px-3 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-lg shadow-xs transition-colors cursor-pointer"
                  >
                    <HelpCircle className="w-3.5 h-3.5" />
                    <span>Iniciar Tutorial</span>
                  </button>
                </div>
              )}
            </div>

            {/* Card 6: Cardápio Clientes */}
            <div className="bg-emerald-50/60 border-2 border-emerald-500 rounded-xl shadow-xs overflow-hidden">
              <button
                type="button"
                onClick={() =>
                  setExpandedTool(prev => (prev === 'CARDAPIO_CLIENTES' ? null : 'CARDAPIO_CLIENTES'))
                }
                className="w-full px-3.5 py-2.5 bg-emerald-50 hover:bg-emerald-100/80 flex items-center justify-between text-left transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <ShoppingBag className="w-4 h-4 text-rose-600 shrink-0" />
                  <span className="text-xs font-bold text-slate-900 truncate">
                    Cardápio Clientes
                  </span>
                </div>
                {expandedTool === 'CARDAPIO_CLIENTES' ? (
                  <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                )}
              </button>

              {expandedTool === 'CARDAPIO_CLIENTES' && (() => {
                const activeDigitalMenus = digitalMenus
                  .filter(m => m.ativo)
                  .sort((a, b) => a.ordem - b.ordem || a.nome.localeCompare(b.nome, 'pt-BR'));

                const isValidUnitTarget =
                  cardapioTargetKey.startsWith('UNIT::') &&
                  activeUnits.some(u => u.id === cardapioTargetKey.slice(6));
                const isValidMenuTarget =
                  cardapioTargetKey.startsWith('MENU::') &&
                  activeDigitalMenus.some(m => m.id === cardapioTargetKey.slice(6));

                const fallbackTargetKey = activeUnits[0]
                  ? `UNIT::${activeUnits[0].id}`
                  : activeDigitalMenus[0]
                  ? `MENU::${activeDigitalMenus[0].id}`
                  : '';

                const effectiveTargetKey =
                  isValidUnitTarget || isValidMenuTarget ? cardapioTargetKey : fallbackTargetKey;

                const isMenuTarget = effectiveTargetKey.startsWith('MENU::');
                const selectedUnit = !isMenuTarget
                  ? activeUnits.find(u => u.id === effectiveTargetKey.slice(6))
                  : undefined;
                const selectedMenu = isMenuTarget
                  ? activeDigitalMenus.find(m => m.id === effectiveTargetKey.slice(6))
                  : undefined;

                const visibleProductCount = filterProductsForCardapio(products, {
                  unitId: selectedUnit?.id || null,
                  menuId: selectedMenu?.id || null,
                }).length;

                const cardapioUrl = selectedMenu
                  ? `${window.location.origin}/?cardapio=1&menu=${encodeURIComponent(selectedMenu.slug)}`
                  : selectedUnit
                  ? `${window.location.origin}/?cardapio=1&unidade=${encodeURIComponent(selectedUnit.id)}`
                  : `${window.location.origin}/?cardapio=1`;

                return (
                  <div className="p-3.5 space-y-2.5 border-t border-slate-100 text-xs">
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-500 uppercase mb-1">
                        Cardápio (Unidade ou Personalizado)
                      </label>
                      <div className="relative flex items-center">
                        <Store className="w-3.5 h-3.5 text-brand-600 absolute left-2.5 pointer-events-none" />
                        <select
                          value={effectiveTargetKey}
                          onChange={e => {
                            setCardapioTargetKey(e.target.value);
                            setCardapioLinkCopied(false);
                          }}
                          className="w-full pl-8 pr-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 outline-none focus:border-brand-500 cursor-pointer"
                        >
                          {activeUnits.length > 0 && (
                            <optgroup label="Cardápios por Unidade">
                              {activeUnits.map(u => (
                                <option key={u.id} value={`UNIT::${u.id}`}>
                                  {u.tipo === 'CENTRAL' ? '🏭 ' : '🏪 '}{u.nome}
                                </option>
                              ))}
                            </optgroup>
                          )}
                          {activeDigitalMenus.length > 0 && (
                            <optgroup label="Cardápios Personalizados">
                              {activeDigitalMenus.map(m => (
                                <option key={m.id} value={`MENU::${m.id}`}>
                                  ✨ {m.nome}
                                </option>
                              ))}
                            </optgroup>
                          )}
                        </select>
                      </div>
                    </div>

                    {(selectedUnit || selectedMenu) && (
                      <div className="px-2.5 py-1.5 rounded-lg bg-emerald-50/70 border border-emerald-200 text-[11px] text-emerald-900 flex items-center justify-between">
                        <span className="truncate font-medium">
                          {selectedMenu ? `✨ ${selectedMenu.nome}` : selectedUnit?.nome}
                        </span>
                        <span className="font-mono font-bold shrink-0 ml-2">
                          {visibleProductCount} produto(s)
                        </span>
                      </div>
                    )}

                    <div>
                      <label className="block text-[10px] font-semibold text-slate-500 uppercase mb-1">
                        Link do Cardápio
                      </label>
                      <input
                        type="text"
                        readOnly
                        value={cardapioUrl}
                        onFocus={e => e.target.select()}
                        className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-[10px] font-mono text-slate-600 outline-none"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(cardapioUrl);
                          setCardapioLinkCopied(true);
                          setTimeout(() => setCardapioLinkCopied(false), 2000);
                        }}
                        className="flex items-center justify-center gap-1.5 py-2 px-2.5 bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold rounded-lg transition-colors cursor-pointer"
                      >
                        {cardapioLinkCopied ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                            <span>Copiado!</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>Copiar Link</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => window.open(cardapioUrl, '_blank', 'noopener,noreferrer')}
                        className="flex items-center justify-center gap-1.5 py-2 px-2.5 bg-brand-600 hover:bg-brand-700 text-white text-[11px] font-bold rounded-lg transition-colors cursor-pointer"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Abrir</span>
                      </button>
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>
        )}
        </div>
      </div>

      <ContasReceberReportModal
        isOpen={isReceivablesReportOpen}
        onClose={() => setIsReceivablesReportOpen(false)}
        orders={orders}
        units={units}
        financialRecords={financialRecords}
        financialChannels={activeFinancialChannels}
        activeUnitId={activeUnitId}
        initialCriterion={paymentCriterion}
        initialSubFilter={paymentFilter}
      />

      <ProgramacaoProducaoModal
        isOpen={isProgramacaoModalOpen}
        onClose={() => setIsProgramacaoModalOpen(false)}
        orders={orders}
        products={products}
        categories={categories}
        units={units}
        activeUnitId={activeUnitId}
        startDate={progStartDate}
        endDate={progEndDate}
        selectedShifts={progSelectedShifts}
        onChangeStartDate={setProgStartDate}
        onChangeEndDate={setProgEndDate}
        onChangeSelectedShifts={setProgSelectedShifts}
      />

      <TutorialOverlay
        isOpen={isTutorialOpen}
        currentScreen={currentScreen}
        onClose={() => setIsTutorialOpen(false)}
      />

      {/* Lista de Pedidos Bonificados (Rendered via Portal so Mobile Drawer never clips it) */}
      {isBonificacoesReportOpen &&
        createPortal(
          <BonificacoesReportModal
            isOpen={isBonificacoesReportOpen}
            onClose={() => setIsBonificacoesReportOpen(false)}
            orders={allCustomerValidOrders}
            products={products}
            units={units}
            initialUnitId={activeUnitId}
            financialRecords={financialRecords}
            financialChannels={financialChannels}
          />,
          document.body
        )}
    </aside>
  );
};

interface CepFinderToolProps {
  customers: Customer[];
  onSaveCustomer?: (customer: Customer) => void;
  isExpanded: boolean;
  onToggleExpand: () => void;
}

const CepFinderTool: React.FC<CepFinderToolProps> = ({
  customers,
  onSaveCustomer,
  isExpanded,
  onToggleExpand
}) => {
  const [searchMode, setSearchMode] = useState<'POR_ENDERECO' | 'POR_CEP'>('POR_ENDERECO');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [cepInput, setCepInput] = useState<string>('');
  const [ufInput, setUfInput] = useState<string>('BA');
  const [cityInput, setCityInput] = useState<string>('Salvador');
  const [streetInput, setStreetInput] = useState<string>('');
  const [numberInput, setNumberInput] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [results, setResults] = useState<CepAddressResult[]>([]);
  const [selectedResult, setSelectedResult] = useState<CepAddressResult | null>(null);
  const [copiedAddr, setCopiedAddr] = useState<boolean>(false);
  const [savedCustomerSuccess, setSavedCustomerSuccess] = useState<boolean>(false);

  const selectedCustomer = useMemo(
    () => customers.find(c => c.id === selectedCustomerId),
    [customers, selectedCustomerId]
  );

  const handleSelectCustomer = (customerId: string) => {
    setSelectedCustomerId(customerId);
    setSavedCustomerSuccess(false);
    const cust = customers.find(c => c.id === customerId);
    if (!cust) return;

    if (cust.cep) {
      setCepInput(formatCep(cust.cep));
    }
    const { street, numberPart } = extractStreetAndNumber(cust.endereco || '');
    if (street) setStreetInput(street);
    if (numberPart) setNumberInput(numberPart);
  };

  const handleSearch = async () => {
    setStatusMessage(null);
    setSavedCustomerSuccess(false);

    if (searchMode === 'POR_CEP') {
      const digits = cepInput.replace(/\D/g, '');
      if (digits.length !== 8) {
        setStatusMessage('Informe um CEP válido com 8 dígitos.');
        return;
      }
      setLoading(true);
      const res = await lookupByCep(digits);
      setLoading(false);
      if (!res) {
        setResults([]);
        setSelectedResult(null);
        setStatusMessage('CEP não encontrado na base dos Correios.');
        return;
      }
      setResults([res]);
      setSelectedResult(res);
      setCityInput(res.localidade || cityInput);
      setUfInput(res.uf || ufInput);
      setStreetInput(res.logradouro || streetInput);
    } else {
      if (streetInput.trim().length < 3) {
        setStatusMessage('Digite pelo menos 3 letras da rua ou avenida.');
        return;
      }
      setLoading(true);
      const list = await searchCepByAddress(ufInput, cityInput, streetInput);
      setLoading(false);
      if (list.length === 0) {
        setResults([]);
        setSelectedResult(null);
        setStatusMessage('Nenhum CEP localizado para este endereço.');
        return;
      }
      setResults(list);
      setSelectedResult(list[0]);
      setCepInput(list[0].cep);
    }
  };

  const finalFormattedAddress = useMemo(() => {
    if (!selectedResult) return '';
    return buildFormattedAddressFromCep({
      logradouro: selectedResult.logradouro,
      bairro: selectedResult.bairro,
      localidade: selectedResult.localidade,
      uf: selectedResult.uf,
      existingNumberOrComplement: numberInput
    });
  }, [selectedResult, numberInput]);

  const handleCopyFoundAddress = () => {
    if (!selectedResult) return;
    const text = `${finalFormattedAddress} - CEP: ${selectedResult.cep}`;
    navigator.clipboard.writeText(text);
    setCopiedAddr(true);
    setTimeout(() => setCopiedAddr(false), 2000);
  };

  const handleApplyToCustomer = () => {
    if (!selectedCustomer || !selectedResult || !onSaveCustomer) return;
    onSaveCustomer({
      ...selectedCustomer,
      cep: selectedResult.cep,
      endereco: finalFormattedAddress || selectedCustomer.endereco
    });
    setSavedCustomerSuccess(true);
    setTimeout(() => setSavedCustomerSuccess(false), 2500);
  };

  return (
    <div className="rounded-xl border-2 border-emerald-500 bg-emerald-50/60 shadow-2xs overflow-hidden">
      <button
        type="button"
        onClick={onToggleExpand}
        className="w-full flex items-center justify-between px-3.5 py-2.5 bg-emerald-50 hover:bg-emerald-100/80 transition-colors cursor-pointer text-left"
      >
        <div className="flex items-center gap-2">
          <Search className="w-4 h-4 text-indigo-600 shrink-0" />
          <span className="text-xs font-bold text-slate-900">Buscador de CEP</span>
        </div>
        <div className="flex items-center gap-1.5">
          {isExpanded ? (
            <ChevronUp className="w-4 h-4 text-slate-500" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-500" />
          )}
        </div>
      </button>

      {isExpanded && (
        <div className="p-3 border-t border-[#e2e8f0] space-y-2.5 text-xs">
          {/* Mode Toggle */}
          <div className="grid grid-cols-2 bg-slate-100 p-0.5 rounded-lg border border-slate-200">
            <button
              type="button"
              onClick={() => {
                setSearchMode('POR_ENDERECO');
                setStatusMessage(null);
              }}
              className={`py-1 px-2 rounded-md text-[11px] font-bold transition-all cursor-pointer ${
                searchMode === 'POR_ENDERECO'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Por Endereço
            </button>
            <button
              type="button"
              onClick={() => {
                setSearchMode('POR_CEP');
                setStatusMessage(null);
              }}
              className={`py-1 px-2 rounded-md text-[11px] font-bold transition-all cursor-pointer ${
                searchMode === 'POR_CEP'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Por CEP
            </button>
          </div>

          {/* Optional Client Selector to auto-fill or update client address */}
          {customers.length > 0 && (
            <div>
              <label className="text-[10px] font-mono font-bold uppercase text-slate-500 block mb-1">
                Vincular a Cliente (Opcional):
              </label>
              <select
                value={selectedCustomerId}
                onChange={e => handleSelectCustomer(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 text-[11px] font-semibold text-slate-800 focus:outline-none focus:border-brand-500"
              >
                <option value="">— Selecionar cliente para corrigir endereço —</option>
                {customers.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.nome} {c.cep ? `(${c.cep})` : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          {searchMode === 'POR_CEP' ? (
            <div className="grid grid-cols-3 gap-1.5">
              <div className="col-span-2">
                <label className="text-[10px] font-mono font-bold uppercase text-slate-500 block mb-0.5">
                  CEP (8 dígitos)
                </label>
                <input
                  type="text"
                  maxLength={9}
                  placeholder="40000-000"
                  value={cepInput}
                  onChange={e => setCepInput(formatCep(e.target.value))}
                  className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 font-mono text-xs"
                />
              </div>
              <div>
                <label className="text-[10px] font-mono font-bold uppercase text-slate-500 block mb-0.5">
                  Número
                </label>
                <input
                  type="text"
                  placeholder="Ex: 120"
                  value={numberInput}
                  onChange={e => setNumberInput(e.target.value)}
                  className="w-full bg-white border border-slate-300 rounded-lg px-2 py-1.5 text-xs"
                />
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="grid grid-cols-3 gap-1.5">
                <div>
                  <label className="text-[10px] font-mono font-bold uppercase text-slate-500 block mb-0.5">
                    UF
                  </label>
                  <input
                    type="text"
                    maxLength={2}
                    value={ufInput}
                    onChange={e => setUfInput(e.target.value.toUpperCase())}
                    className="w-full bg-white border border-slate-300 rounded-lg px-2 py-1.5 font-mono text-xs uppercase"
                  />
                </div>
                <div className="col-span-2">
                  <label className="text-[10px] font-mono font-bold uppercase text-slate-500 block mb-0.5">
                    Cidade
                  </label>
                  <input
                    type="text"
                    value={cityInput}
                    onChange={e => setCityInput(e.target.value)}
                    className="w-full bg-white border border-slate-300 rounded-lg px-2 py-1.5 text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                <div className="col-span-2">
                  <label className="text-[10px] font-mono font-bold uppercase text-slate-500 block mb-0.5">
                    Rua / Avenida
                  </label>
                  <input
                    type="text"
                    placeholder="Ex: Waldemar Falcão"
                    value={streetInput}
                    onChange={e => setStreetInput(e.target.value)}
                    className="w-full bg-white border border-slate-300 rounded-lg px-2 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-mono font-bold uppercase text-slate-500 block mb-0.5">
                    Número
                  </label>
                  <input
                    type="text"
                    placeholder="Ex: 781"
                    value={numberInput}
                    onChange={e => setNumberInput(e.target.value)}
                    className="w-full bg-white border border-slate-300 rounded-lg px-2 py-1.5 text-xs"
                  />
                </div>
              </div>
            </div>
          )}

          <button
            type="button"
            disabled={loading}
            onClick={handleSearch}
            className="w-full flex items-center justify-center gap-1.5 py-2 px-3 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-200 text-white font-bold text-xs rounded-lg transition-colors cursor-pointer"
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
            <span>{searchMode === 'POR_CEP' ? 'Consultar CEP' : 'Descobrir CEP e Endereço'}</span>
          </button>

          {statusMessage && (
            <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
              {statusMessage}
            </p>
          )}

          {results.length > 1 && (
            <div className="space-y-1">
              <span className="text-[10px] font-mono font-bold uppercase text-slate-500 block">
                {results.length} trechos encontrados (clique p/ selecionar):
              </span>
              <div className="max-h-28 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100 bg-slate-50">
                {results.map((r, i) => (
                  <button
                    key={`${r.cep}-${i}`}
                    type="button"
                    onClick={() => {
                      setSelectedResult(r);
                      setCepInput(r.cep);
                    }}
                    className={`w-full text-left px-2.5 py-1.5 text-[11px] flex items-center justify-between gap-2 transition-colors ${
                      selectedResult?.cep === r.cep
                        ? 'bg-indigo-50 text-indigo-950 font-semibold'
                        : 'hover:bg-white text-slate-700'
                    }`}
                  >
                    <div className="truncate">
                      <span>{r.logradouro}</span>
                      {r.complemento && <span className="text-slate-500"> ({r.complemento})</span>}
                      <span className="block text-[10px] text-slate-500">{r.bairro}</span>
                    </div>
                    <span className="font-mono font-bold text-indigo-700 shrink-0">{r.cep}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {selectedResult && (
            <div className="bg-[#f8f9ff] border border-indigo-200 rounded-xl p-2.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono font-bold uppercase text-indigo-700">
                  Endereço Oficial Localizado
                </span>
                <span className="text-xs font-mono font-bold bg-indigo-600 text-white px-2 py-0.5 rounded">
                  CEP {selectedResult.cep}
                </span>
              </div>
              <p className="text-xs font-semibold text-slate-900 leading-snug">
                {finalFormattedAddress}
              </p>

              <div className="grid grid-cols-2 gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={handleCopyFoundAddress}
                  className={`flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                    copiedAddr
                      ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                      : 'bg-white hover:bg-slate-100 border-slate-300 text-slate-700'
                  }`}
                >
                  {copiedAddr ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedAddr ? 'Copiado!' : 'Copiar Endereço'}</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    window.open(
                      `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                        `${finalFormattedAddress}, ${selectedResult.cep}, Brasil`
                      )}`,
                      '_blank',
                      'noopener,noreferrer'
                    )
                  }
                  className="flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg text-[11px] font-bold bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 transition-colors cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-brand-600" />
                  <span>Ver no Maps</span>
                </button>
              </div>

              {selectedCustomer && onSaveCustomer && (
                <button
                  type="button"
                  onClick={handleApplyToCustomer}
                  className={`w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                    savedCustomerSuccess
                      ? 'bg-emerald-600 text-white'
                      : 'bg-brand-600 hover:bg-brand-700 text-white'
                  }`}
                >
                  {savedCustomerSuccess ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Endereço de {selectedCustomer.nome} atualizado!</span>
                    </>
                  ) : (
                    <>
                      <UserCheck className="w-3.5 h-3.5" />
                      <span>Salvar em {selectedCustomer.nome}</span>
                    </>
                  )}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

interface RoutePlannerToolProps {
  orders: Order[];
  products: Product[];
  units: StoreUnit[];
  customers: Customer[];
  activeUnitId?: string;
  selectedDeliveryIds: string[];
  onChangeSelectedDeliveryIds?: (ids: string[]) => void;
  onNavigate?: (screen: ScreenId) => void;
  isExpanded: boolean;
  onToggleExpand: () => void;
}

const RoutePlannerTool: React.FC<RoutePlannerToolProps> = ({
  orders,
  products,
  units,
  customers,
  activeUnitId = 'all',
  selectedDeliveryIds,
  onChangeSelectedDeliveryIds,
  onNavigate,
  isExpanded,
  onToggleExpand
}) => {
  const [customOriginUnitId, setCustomOriginUnitId] = useState<string>('');
  const [copiedRouteKey, setCopiedRouteKey] = useState<string | null>(null);
  const [isMapWindowOpen, setIsMapWindowOpen] = useState(false);
  const [isOptimizingRoute, setIsOptimizingRoute] = useState(false);
  const [splitDriver, setSplitDriver] = useState<'SINGLE' | 'ROUTES' | 'STOPS'>('SINGLE');
  const [desiredRouteCount, setDesiredRouteCount] = useState<number>(1);
  const [desiredMaxStops, setDesiredMaxStops] = useState<number>(4);
  const [distributionMode, setDistributionMode] = useState<RouteDistributionMode>('BALANCED');
  const [activeRouteTab, setActiveRouteTab] = useState<'ALL' | number>('ALL');
  const [focusedStopId, setFocusedStopId] = useState<string | null>(null);
  const [multiRoute, setMultiRoute] = useState<OptimizedMultiRouteResult | null>(null);

  const pendingDeliveries = useMemo(
    () =>
      orders.filter(
        o =>
          o.tipoEntrega === 'DELIVERY' &&
          o.status === 'PRONTO'
      ),
    [orders]
  );

  const rawSelectedDeliveries = useMemo(
    () => orders.filter(o => selectedDeliveryIds.includes(o.id)),
    [orders, selectedDeliveryIds]
  );

  const originUnit = useMemo(() => {
    if (customOriginUnitId) {
      const found = units.find(u => u.id === customOriginUnitId);
      if (found) return found;
    }
    if (activeUnitId && activeUnitId !== 'all') {
      const found = units.find(u => u.id === activeUnitId);
      if (found) return found;
    }
    if (rawSelectedDeliveries.length > 0) {
      const firstUnit = units.find(u => u.id === rawSelectedDeliveries[0].unidadeOrigemId);
      if (firstUnit) return firstUnit;
    }
    return units[0];
  }, [customOriginUnitId, activeUnitId, rawSelectedDeliveries, units]);

  const resolveUnitCityState = (unit?: StoreUnit, rawAddr = ''): { city: string; state: string } => {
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

    if (isSalvadorHint) {
      return { city: 'Salvador', state: 'BA' };
    }
    if (lowerCity === 'lauro de freitas' || lowerAddr.includes('lauro de freitas')) {
      return { city: 'Lauro de Freitas', state: 'BA' };
    }
    if (lowerCity && lowerCity !== 'são paulo' && lowerCity !== 'sao paulo') {
      return { city: unit!.cidade.trim(), state: 'BA' };
    }
    return { city: unit?.cidade?.trim() || 'Salvador', state: lowerCity.includes('paulo') ? 'SP' : 'BA' };
  };

  // Formats an address so Google Maps geocoder reliably locates the street & number
  const formatGeocodableAddress = (rawAddress: string, unit?: StoreUnit, explicitCep?: string): string => {
    const { city, state } = resolveUnitCityState(unit, rawAddress);
    if (!rawAddress || !rawAddress.trim()) {
      return explicitCep ? `${explicitCep}, ${city} - ${state}, Brasil` : `${city} - ${state}, Brasil`;
    }

    // Replace fictional mock street if still present in localStorage
    let cleaned = rawAddress
      .replace(/\u00a0/g, ' ')
      .replace(/Rua dos Padeiros,\s*500\s*-\s*Galp[aã]o\s*3/i, 'Av. Marquês de São Vicente, 500');

    // Extract embedded CEP if none explicitly provided
    const embeddedCepMatch = cleaned.match(/(?:cep[:\s-]*)?(\d{2}\.?\d{3}-?\d{3})/i);
    const resolvedCep = explicitCep?.trim() || (embeddedCepMatch ? embeddedCepMatch[1].replace(/\./g, '') : '');

    // Strip descriptive prefix before a street keyword (e.g. "Dr. Álvaro Cruz - Rua Prof. Aristides Novis, 474")
    const prefixStreetMatch = cleaned.match(
      /^[^,-]{2,45}\s*-\s*((?:rua|r\.?|av\.?|avenida|alameda|al\.?|travessa|tv\.?|largo|praça|praca|pç\.?|ladeira|estrada|rodovia)\b.+)$/i
    );
    if (prefixStreetMatch) {
      cleaned = prefixStreetMatch[1].trim();
    }

    // Normalize "nº" / "n°" / "n." before street numbers and strip inline complement phrases
    cleaned = cleaned
      .replace(/(?:cep[:\s-]*)?\d{2}\.?\d{3}-?\d{3}/gi, '')
      .replace(/\bn[º°o]?\.?\s*(\d)/gi, '$1')
      .replace(/(\d+)\s*\/\s*\d+\b/g, '$1')
      .replace(
        /\s*[-–,]?\s*(?:loja|sala|apto?\.?|apartamento|bloco|bl\.?|galp[aã]o|andar|conjunto|cj\.?|box|quiosque|torre)\s*[a-z0-9º°-]*/gi,
        ''
      )
      .replace(/\b\d{1,2}[º°o]\s*andar\b/gi, '')
      .replace(/\s{2,}/g, ' ')
      .trim();

    const pureComplementRegex =
      /^\s*(?:loja|sala|apto?\.?|apartamento|bloco|bl\.?|galp[aã]o|andar|conjunto|cj\.?|casa|lote|quadra|box|quiosque|edf\.?|edif[ií]cio|ed\.?|cond\.?|condom[ií]nio|torre|mans[aã]o)\b/i;

    const rawParts = cleaned
      .split(',')
      .map(p => p.replace(/^[-–\s]+|[-–\s]+$/g, '').trim())
      .filter(Boolean);

    const parts = rawParts.filter(p => !pureComplementRegex.test(p));
    const fallbackParts = parts.length > 0 ? parts : rawParts;

    const baseAddress = fallbackParts.join(', ');
    if (!baseAddress) {
      return resolvedCep ? `${resolvedCep}, ${city} - ${state}, Brasil` : `${city} - ${state}, Brasil`;
    }

    const lowerBase = baseAddress.toLowerCase();
    const cepSuffix = resolvedCep ? `, ${resolvedCep}` : '';
    const hasCity = lowerBase.includes(city.toLowerCase());
    const hasState =
      new RegExp(`\\b${state.toLowerCase()}\\b`, 'i').test(lowerBase) ||
      lowerBase.includes(`- ${state.toLowerCase()}`);

    if (hasCity && hasState) {
      return `${baseAddress}${cepSuffix}, Brasil`;
    }
    if (hasCity) {
      return `${baseAddress} - ${state}${cepSuffix}, Brasil`;
    }
    return `${baseAddress}, ${city} - ${state}${cepSuffix}, Brasil`;
  };

  const originAddress = useMemo(() => {
    if (!originUnit) return 'Salvador - BA, Brasil';
    return formatGeocodableAddress(originUnit.endereco, originUnit, originUnit.cep);
  }, [originUnit]);

  const originDisplayAddress = useMemo(() => {
    if (!originUnit) return 'Salvador - BA';
    const { city, state } = resolveUnitCityState(originUnit, originUnit.endereco);
    const cepLabel = originUnit.cep ? ` (CEP: ${originUnit.cep})` : '';
    if (originUnit.endereco.toLowerCase().includes(city.toLowerCase())) {
      return `${originUnit.endereco} - ${state}${cepLabel}`;
    }
    return `${originUnit.endereco}, ${city} - ${state}${cepLabel}`;
  }, [originUnit]);

  const totalSelectedCount = rawSelectedDeliveries.length;
  const effectiveRouteCount = useMemo(() => {
    if (totalSelectedCount <= 1 || splitDriver === 'SINGLE') return 1;
    if (splitDriver === 'ROUTES') {
      return Math.max(1, Math.min(totalSelectedCount, desiredRouteCount));
    }
    const maxPer = Math.max(1, Math.min(totalSelectedCount, desiredMaxStops));
    return Math.ceil(totalSelectedCount / maxPer);
  }, [totalSelectedCount, splitDriver, desiredRouteCount, desiredMaxStops]);

  const effectiveMaxStops = useMemo(() => {
    if (totalSelectedCount <= 1 || splitDriver === 'SINGLE') {
      return Math.max(1, totalSelectedCount);
    }
    if (splitDriver === 'STOPS') {
      return Math.max(1, Math.min(totalSelectedCount, desiredMaxStops));
    }
    return Math.ceil(totalSelectedCount / effectiveRouteCount);
  }, [totalSelectedCount, splitDriver, desiredMaxStops, effectiveRouteCount]);

  const plannedSizes = useMemo(
    () =>
      computeRouteSizes(
        totalSelectedCount,
        effectiveRouteCount,
        effectiveMaxStops,
        distributionMode
      ),
    [totalSelectedCount, effectiveRouteCount, effectiveMaxStops, distributionMode]
  );

  const handleChangeRouteCount = (nextK: number) => {
    const n = Math.max(1, totalSelectedCount);
    const clampedK = Math.max(1, Math.min(n, Math.round(nextK)));
    if (clampedK <= 1) {
      setSplitDriver('SINGLE');
      setDesiredRouteCount(1);
      setDesiredMaxStops(n);
    } else {
      setSplitDriver('ROUTES');
      setDesiredRouteCount(clampedK);
      setDesiredMaxStops(Math.ceil(n / clampedK));
    }
    setActiveRouteTab('ALL');
  };

  const handleChangeMaxStops = (nextM: number) => {
    const n = Math.max(1, totalSelectedCount);
    const clampedM = Math.max(1, Math.min(n, Math.round(nextM)));
    if (clampedM >= n) {
      setSplitDriver('SINGLE');
      setDesiredRouteCount(1);
      setDesiredMaxStops(n);
    } else {
      setSplitDriver('STOPS');
      setDesiredMaxStops(clampedM);
      setDesiredRouteCount(Math.ceil(n / clampedM));
    }
    setActiveRouteTab('ALL');
  };

  // Automatically compute balanced/maximized closed-loop fastest driving routes (OSRM road duration matrix)
  useEffect(() => {
    let cancelled = false;
    if (rawSelectedDeliveries.length === 0) {
      setMultiRoute(null);
      setIsOptimizingRoute(false);
      return;
    }
    const { city, state } = resolveUnitCityState(originUnit, originUnit?.endereco || '');

    setIsOptimizingRoute(true);
    computeMultiDeliveryRoutes(
      originUnit,
      rawSelectedDeliveries,
      customers,
      effectiveMaxStops,
      city,
      state,
      {
        routeCount: effectiveRouteCount,
        distributionMode,
      }
    )
      .then(res => {
        if (!cancelled) {
          setMultiRoute(res);
          setIsOptimizingRoute(false);
          if (activeRouteTab !== 'ALL' && activeRouteTab > res.routes.length) {
            setActiveRouteTab('ALL');
          }
        }
      })
      .catch(() => {
        if (!cancelled) setIsOptimizingRoute(false);
      });
    return () => {
      cancelled = true;
    };
  }, [originUnit, rawSelectedDeliveries, customers, effectiveMaxStops, effectiveRouteCount, distributionMode]);

  const routes = useMemo<OptimizedSubRoute[]>(() => {
    if (multiRoute && multiRoute.routes.length > 0) {
      return multiRoute.routes;
    }
    if (rawSelectedDeliveries.length === 0) return [];
    return [
      {
        routeIndex: 1,
        label: 'Rota 1',
        color: '#db2777',
        stops: rawSelectedDeliveries.map((order, idx) => ({
          order,
          stopIndex: idx + 1,
          coords: { lat: -12.9822, lng: -38.4812 },
          distanceFromPrevKm: 0,
          durationFromPrevMin: 0,
          cumulativeDistanceKm: 0,
          cumulativeDurationMin: 0,
        })),
        deliveryDistanceKm: 0,
        deliveryDurationMin: 0,
        returnDistanceKm: 0,
        returnDurationMin: 0,
        totalDistanceKm: 0,
        totalDurationMin: 0,
      },
    ];
  }, [multiRoute, rawSelectedDeliveries]);

  const visibleRoutes = useMemo(() => {
    if (routes.length <= 1 || activeRouteTab === 'ALL') return routes;
    const found = routes.find(r => r.routeIndex === activeRouteTab);
    return found ? [found] : routes;
  }, [routes, activeRouteTab]);

  const focusedSingleRoute = useMemo<OptimizedSubRoute | null>(() => {
    if (routes.length === 1) return routes[0];
    if (activeRouteTab !== 'ALL') {
      return routes.find(r => r.routeIndex === activeRouteTab) || null;
    }
    return null;
  }, [routes, activeRouteTab]);

  const getOrderDeliveryDetail = (order: Order): string => {
    if (order.detalheEntrega && order.detalheEntrega.trim().length > 0) {
      return order.detalheEntrega.trim();
    }
    const normalizedPhone = order.clienteTelefone.replace(/\D/g, '');
    const matchedCustomer = customers.find(
      c =>
        c.telefone.replace(/\D/g, '') === normalizedPhone ||
        c.nome.trim().toLowerCase() === order.clienteNome.trim().toLowerCase()
    );
    return matchedCustomer?.detalheEntrega?.trim() || '-';
  };

  const getOrderProductsSummary = (order: Order): string => {
    const summary = (order.itens || [])
      .map(item => {
        const prod = products.find(p => p.id === item.produtoId);
        return `${item.quantidade}x ${prod?.descricao || 'Produto'}`;
      })
      .join(', ');
    return summary || 'Itens não especificados';
  };

  const encodeMapsUrlParam = (value: string): string =>
    encodeURIComponent(value.replace(/\|/g, ' ').replace(/\s+/g, ' ').trim())
      .replace(/[!'()*]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)
      .replace(/%20/g, '+');

  // Build Google Maps Directions URL (with return-to-origin loop when <= 9 stops)
  const buildGoogleMapsRouteUrl = (deliveriesList: Order[], includeReturn = true): string => {
    if (deliveriesList.length === 0) {
      return `https://www.google.com/maps/search/?api=1&query=${encodeMapsUrlParam(originAddress)}`;
    }
    const originParam = multiRoute?.originCoords
      ? `${multiRoute.originCoords.lat.toFixed(6)},${multiRoute.originCoords.lng.toFixed(6)}`
      : originAddress;

    const addresses = deliveriesList
      .map(o => formatGeocodableAddress(o.enderecoEntrega || o.clienteEndereco || '', originUnit))
      .filter(addr => addr.trim().length > 0);

    if (addresses.length === 0) {
      return `https://www.google.com/maps/search/?api=1&query=${encodeMapsUrlParam(originAddress)}`;
    }

    if (includeReturn && addresses.length <= 9) {
      const waypointsParam = `&waypoints=${addresses.map(w => encodeMapsUrlParam(w)).join('%7C')}`;
      return `https://www.google.com/maps/dir/?api=1&origin=${encodeMapsUrlParam(
        originParam
      )}&destination=${encodeMapsUrlParam(originAddress)}${waypointsParam}&travelmode=driving`;
    }

    const destination = addresses[addresses.length - 1];
    const waypoints = addresses.slice(0, -1);
    const waypointsParam =
      waypoints.length > 0
        ? `&waypoints=${waypoints.map(w => encodeMapsUrlParam(w)).join('%7C')}`
        : '';
    return `https://www.google.com/maps/dir/?api=1&origin=${encodeMapsUrlParam(
      originParam
    )}&destination=${encodeMapsUrlParam(
      destination
    )}${waypointsParam}&travelmode=driving`;
  };

  const buildWhatsappForSubRoute = (route: OptimizedSubRoute, totalRoutes: number) => {
    const deliveriesList = route.stops.map(s => s.order);
    const stopsLines = route.stops
      .map((stop, idx) => {
        const o = stop.order;
        const detail = getOrderDeliveryDetail(o);
        return `${idx + 1}. *${o.clienteNome}* (${o.clienteTelefone})\n   📌 ${o.enderecoEntrega || '-'}${
          detail !== '-' ? ` | Compl: ${detail}` : ''
        }`;
      })
      .join('\n');
    const returnLine =
      route.returnDistanceKm > 0
        ? `\n🏁 *Retorno (${originUnit?.nome || 'Unidade'}):* +${route.returnDistanceKm} km (~${route.returnDurationMin} min) • Total ida/volta: ~${route.totalDistanceKm} km / ~${route.totalDurationMin} min`
        : '';
    return formatRouteWhatsAppMessage({
      unitName: originUnit?.nome || 'Unidade',
      originAddress,
      stopsCount: deliveriesList.length,
      stopsText: `${stopsLines}${returnLine}`,
      routeUrl: buildGoogleMapsRouteUrl(deliveriesList, true),
      routeTitleSuffix: totalRoutes > 1 ? `ROTA ${route.routeIndex} DE ${totalRoutes}` : undefined,
    });
  };

  const buildWhatsappConsolidated = (routesList: OptimizedSubRoute[]) => {
    if (routesList.length === 1) {
      return buildWhatsappForSubRoute(routesList[0], 1);
    }
    const header = `🚚 *ROTAS DE ENTREGAS (${routesList.length} ROTAS) - BEJU CARAMELOS*\n📍 *Partida/Retorno (${originUnit?.nome || 'Unidade'}):* ${originAddress}`;
    const body = routesList
      .map(route => {
        const deliveriesList = route.stops.map(s => s.order);
        const stopsText = route.stops
          .map(
            (stop, idx) =>
              `   ${idx + 1}. *${stop.order.clienteNome}* — ${stop.order.enderecoEntrega || '-'}`
          )
          .join('\n');
        return `\n🔹 *${route.label}* (${route.stops.length} entregas • ~${route.totalDistanceKm} km • ~${route.totalDurationMin} min ida/volta)\n${stopsText}\n   🗺️ ${buildGoogleMapsRouteUrl(deliveriesList, true)}`;
      })
      .join('\n');
    return `${header}${body}`;
  };

  const triggerCopyFeedback = (key: string) => {
    setCopiedRouteKey(key);
    setTimeout(() => setCopiedRouteKey(prev => (prev === key ? null : prev)), 2000);
  };

  const handleCopyForTarget = (target: 'ALL' | OptimizedSubRoute) => {
    if (target !== 'ALL') {
      const url = buildGoogleMapsRouteUrl(
        target.stops.map(s => s.order),
        true
      );
      navigator.clipboard.writeText(url);
      triggerCopyFeedback(`route-${target.routeIndex}`);
      return;
    }
    if (routes.length === 1) {
      const url = buildGoogleMapsRouteUrl(
        routes[0].stops.map(s => s.order),
        true
      );
      navigator.clipboard.writeText(url);
      triggerCopyFeedback('ALL');
      return;
    }
    const allLinks = routes
      .map(
        r =>
          `${r.label} (${r.stops.length} entregas): ${buildGoogleMapsRouteUrl(
            r.stops.map(s => s.order),
            true
          )}`
      )
      .join('\n\n');
    navigator.clipboard.writeText(allLinks);
    triggerCopyFeedback('ALL');
  };

  const handleShareWhatsappForTarget = (target: 'ALL' | OptimizedSubRoute) => {
    const msg =
      target === 'ALL'
        ? buildWhatsappConsolidated(routes)
        : buildWhatsappForSubRoute(target, routes.length);
    navigator.clipboard.writeText(msg);
    openWhatsAppUrl(undefined, msg);
  };

  const handleOpenGoogleMapsForRoute = (route: OptimizedSubRoute) => {
    const url = buildGoogleMapsRouteUrl(
      route.stops.map(s => s.order),
      true
    );
    window.open(
      url,
      `juju_google_maps_route_${route.routeIndex}`,
      'width=1100,height=800,menubar=no,toolbar=no,location=yes,status=yes,resizable=yes,scrollbars=yes'
    );
  };

  const handleGeneratePdf = async (
    mode: 'SINGLE_ROUTE' | 'CONSOLIDATED',
    targetRoute?: OptimizedSubRoute
  ) => {
    const targetRoutes: OptimizedSubRoute[] =
      mode === 'SINGLE_ROUTE' && targetRoute
        ? [targetRoute]
        : routes.length > 0
        ? routes
        : pendingDeliveries.length > 0
        ? [
            {
              routeIndex: 1,
              label: 'Rota 1',
              color: '#db2777',
              stops: pendingDeliveries.map((order, idx) => ({
                order,
                stopIndex: idx + 1,
                coords: { lat: -12.9822, lng: -38.4812 },
                distanceFromPrevKm: 0,
                durationFromPrevMin: 0,
                cumulativeDistanceKm: 0,
                cumulativeDurationMin: 0,
              })),
              deliveryDistanceKm: 0,
              deliveryDurationMin: 0,
              returnDistanceKm: 0,
              returnDurationMin: 0,
              totalDistanceKm: 0,
              totalDurationMin: 0,
            },
          ]
        : [];

    if (targetRoutes.length === 0) return;

    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    const isSingle = targetRoutes.length === 1;
    const totalStopsCount = targetRoutes.reduce((sum, r) => sum + r.stops.length, 0);

    doc.setFontSize(14);
    doc.setFont('helvetica', 'bold');
    doc.text(
      isSingle && routes.length > 1
        ? `ROMANEIO ${targetRoutes[0].label.toUpperCase()} DE ${routes.length} - BEJU CARAMELOS`
        : 'ROMANEIO E ROTA DE ENTREGAS - BEJU CARAMELOS',
      14,
      14
    );

    doc.setFontSize(9);
    doc.setFont('helvetica', 'normal');
    doc.text(
      `Partida/Retorno (${originUnit?.nome || 'Unidade'}): ${originAddress}`,
      14,
      20
    );
    doc.text(
      `Gerado em: ${new Date().toLocaleString('pt-BR')} | ${
        isSingle
          ? `Entregas: ${totalStopsCount}${
              targetRoutes[0].totalDistanceKm > 0
                ? ` | Ida/Volta: ~${targetRoutes[0].totalDistanceKm} km (~${targetRoutes[0].totalDurationMin} min)`
                : ''
            }`
          : `Total: ${targetRoutes.length} rotas | ${totalStopsCount} entregas | ~${multiRoute?.totalDistanceKm || 0} km (~${multiRoute?.totalDurationMin || 0} min)`
      }`,
      14,
      25
    );

    let cursorY = 30;
    targetRoutes.forEach((route, rIdx) => {
      if (rIdx > 0) {
        const lastFinalY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY;
        cursorY = (lastFinalY ?? cursorY) + 10;
        if (cursorY > 165) {
          doc.addPage();
          cursorY = 16;
        }
      }

      if (!isSingle) {
        doc.setFontSize(10.5);
        doc.setFont('helvetica', 'bold');
        doc.text(
          `${route.label} (${route.stops.length} entregas • ~${route.totalDistanceKm} km • ~${route.totalDurationMin} min ida/volta)`,
          14,
          cursorY
        );
        cursorY += 3;
      }

      const tableRows = route.stops.map((stop, idx) => [
        `${idx + 1} (${stop.order.numeroPedido})`,
        stop.order.clienteNome,
        stop.order.clienteTelefone,
        stop.order.enderecoEntrega || '-',
        getOrderProductsSummary(stop.order),
        getOrderDeliveryDetail(stop.order),
      ]);

      autoTable(doc, {
        startY: cursorY,
        head: [
          [
            '# / Pedido',
            'Cliente',
            'Telefone',
            'Endereço',
            'Produtos',
            'Detalhe do Endereço',
          ],
        ],
        body: tableRows,
        styles: {
          fontSize: 8.5,
          cellPadding: 2.5,
          overflow: 'linebreak',
        },
        headStyles: {
          fillColor: [219, 39, 119],
          textColor: [255, 255, 255],
          fontStyle: 'bold',
        },
        columnStyles: {
          0: { cellWidth: 24 },
          1: { cellWidth: 42 },
          2: { cellWidth: 32 },
          3: { cellWidth: 72 },
          4: { cellWidth: 55 },
          5: { cellWidth: 44 },
        },
      });
    });

    const dateTag = new Date().toISOString().slice(0, 10);
    const fileName =
      isSingle && routes.length > 1
        ? `romaneio-rota-${targetRoutes[0].routeIndex}-${dateTag}.pdf`
        : !isSingle
        ? `romaneio-entregas-${targetRoutes.length}-rotas-${dateTag}.pdf`
        : `romaneio-entregas-${dateTag}.pdf`;
    doc.save(fileName);

    const pdfBlob = doc.output('blob');
    const pdfFile = new File([pdfBlob], fileName, { type: 'application/pdf' });
    const shareText = isSingle
      ? buildWhatsappForSubRoute(targetRoutes[0], routes.length)
      : buildWhatsappConsolidated(targetRoutes);

    const nav = navigator as Navigator & {
      canShare?: (data?: ShareData) => boolean;
    };

    if (typeof nav.share === 'function' && typeof nav.canShare === 'function') {
      try {
        if (nav.canShare({ files: [pdfFile] })) {
          await nav.share({
            title: 'Romaneio de Entregas - Beju Caramelos',
            text: shareText,
            files: [pdfFile],
          });
          return;
        }
      } catch {
        // Fallback to WhatsApp web link below
      }
    }

    const msg = `${shareText}\n\n📄 *O PDF com a tabela de entregas (${fileName}) foi baixado para envio ao entregador!*`;
    openWhatsAppUrl(undefined, msg);
  };

  return (
    <div className="rounded-xl border-2 border-emerald-500 bg-emerald-50/60 shadow-2xs overflow-hidden">
      <button
        type="button"
        onClick={onToggleExpand}
        className="w-full flex items-center justify-between px-3.5 py-2.5 bg-emerald-50 hover:bg-emerald-100/80 transition-colors cursor-pointer text-left"
      >
        <div className="flex items-center gap-2">
          <Navigation className="w-4 h-4 text-sky-600 shrink-0" />
          <span className="text-xs font-bold text-slate-900">Roteiro</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-brand-50 text-brand-700 border border-brand-200">
            {rawSelectedDeliveries.length} selecionada(s)
          </span>
          {isExpanded ? (
            <ChevronUp className="w-4 h-4 text-slate-500" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-500" />
          )}
        </div>
      </button>

      {isExpanded && (
        <div className="p-3 border-t border-[#e2e8f0] space-y-2.5">
          {/* Unidade Starting Point Selector */}
      <div className="bg-white border border-slate-200 rounded-lg p-2 space-y-1">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-mono font-bold uppercase text-slate-500 shrink-0">
            Partida / Retorno
          </span>
          <div className="relative h-8 bg-slate-50 border border-slate-200 rounded-md pr-6 flex items-center min-w-0 max-w-[155px]">
            <select
              value={originUnit?.id || ''}
              onChange={e => setCustomOriginUnitId(e.target.value)}
              aria-label="Unidade de partida e retorno"
              className="appearance-none bg-transparent w-full h-full pl-2 pr-4 -mr-4 text-[11px] font-bold text-slate-800 focus:outline-none cursor-pointer truncate"
            >
              {units.map(u => (
                <option key={u.id} value={u.id}>
                  {u.nome}
                </option>
              ))}
            </select>
            <ChevronDown className="w-3 h-3 text-slate-400 pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2" />
          </div>
        </div>
        <div className="flex items-start gap-1 text-[10px] text-slate-500 leading-tight" title={originAddress}>
          <MapPin className="w-3 h-3 text-brand-600 shrink-0 mt-0.5" />
          <span className="truncate">{originAddress}</span>
        </div>
      </div>

      {/* Divisão das Rotas (Rotas + Máx./Rota + Distribuição) */}
      {totalSelectedCount >= 2 && (
        <div className="bg-white border border-slate-200 rounded-lg p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[10px] font-mono font-bold uppercase text-slate-500">
              Divisão das Rotas
            </span>
            <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-sky-50 text-sky-800 border border-sky-200 truncate">
              {plannedSizes.length <= 1
                ? `1 rota (${totalSelectedCount})`
                : `${plannedSizes.length} rotas: ${plannedSizes.join(' + ')}`}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {/* Quantidade de Rotas */}
            <div className="space-y-1">
              <span className="text-[10px] font-semibold text-slate-600 block">
                Rotas
              </span>
              <div className="flex items-center justify-between h-9 bg-slate-50 border border-slate-200 rounded-lg px-1">
                <button
                  type="button"
                  disabled={effectiveRouteCount <= 1}
                  onClick={() => handleChangeRouteCount(effectiveRouteCount - 1)}
                  title="Diminuir quantidade de rotas"
                  aria-label="Diminuir quantidade de rotas"
                  className="w-7 h-7 rounded-md flex items-center justify-center text-slate-700 hover:bg-white hover:shadow-2xs disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer transition-colors"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="text-xs font-mono font-bold text-slate-900 select-none">
                  {effectiveRouteCount}
                </span>
                <button
                  type="button"
                  disabled={effectiveRouteCount >= totalSelectedCount}
                  onClick={() => handleChangeRouteCount(effectiveRouteCount + 1)}
                  title="Aumentar quantidade de rotas"
                  aria-label="Aumentar quantidade de rotas"
                  className="w-7 h-7 rounded-md flex items-center justify-center text-slate-700 hover:bg-white hover:shadow-2xs disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Quantidade de Entregas por Rota */}
            <div className="space-y-1">
              <span className="text-[10px] font-semibold text-slate-600 block">
                Máx. / Rota
              </span>
              <div className="flex items-center justify-between h-9 bg-slate-50 border border-slate-200 rounded-lg px-1">
                <button
                  type="button"
                  disabled={effectiveMaxStops <= 1}
                  onClick={() => handleChangeMaxStops(effectiveMaxStops - 1)}
                  title="Diminuir entregas por rota"
                  aria-label="Diminuir entregas por rota"
                  className="w-7 h-7 rounded-md flex items-center justify-center text-slate-700 hover:bg-white hover:shadow-2xs disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer transition-colors"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="text-xs font-mono font-bold text-slate-900 select-none">
                  {effectiveMaxStops}
                </span>
                <button
                  type="button"
                  disabled={effectiveMaxStops >= totalSelectedCount}
                  onClick={() => handleChangeMaxStops(effectiveMaxStops + 1)}
                  title="Aumentar entregas por rota"
                  aria-label="Aumentar entregas por rota"
                  className="w-7 h-7 rounded-md flex items-center justify-center text-slate-700 hover:bg-white hover:shadow-2xs disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Modo de Distribuição: Balanceada vs Maximizada */}
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-semibold text-slate-600">
                Distribuição
              </span>
              {effectiveRouteCount <= 1 && (
                <span className="text-[9.5px] text-slate-400">
                  Ativo ao dividir em 2+ rotas
                </span>
              )}
            </div>
            <div
              className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-slate-100 border border-slate-200"
              role="group"
              aria-label="Modo de distribuição das entregas nas rotas"
            >
              <button
                type="button"
                onClick={() => setDistributionMode('BALANCED')}
                title="Distribui de forma equilibrada entre as rotas (ex.: 4 + 3 + 3)"
                aria-pressed={distributionMode === 'BALANCED'}
                className={`h-7 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                  distributionMode === 'BALANCED'
                    ? 'bg-emerald-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Balanceada
              </button>
              <button
                type="button"
                onClick={() => setDistributionMode('MAXIMIZED')}
                title="Preenche as primeiras rotas até o máximo antes da última (ex.: 4 + 4 + 2)"
                aria-pressed={distributionMode === 'MAXIMIZED'}
                className={`h-7 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                  distributionMode === 'MAXIMIZED'
                    ? 'bg-brand-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Maximizada
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Selected Deliveries List or Quick Selection */}
      {rawSelectedDeliveries.length === 0 ? (
        <div className="bg-slate-50 border border-dashed border-slate-300 rounded-lg p-2.5 text-center space-y-2">
          <p className="text-[11px] text-slate-500 leading-snug">
            Selecione as entregas com status <strong>Pronto</strong> na tela <strong>Entregas</strong> ou abaixo para traçar a rota mais rápida.
          </p>
          <div className="flex items-center justify-center gap-1.5">
            {pendingDeliveries.length > 0 && onChangeSelectedDeliveryIds && (
              <button
                type="button"
                onClick={() => onChangeSelectedDeliveryIds(pendingDeliveries.map(o => o.id))}
                className="px-2.5 py-1 bg-brand-600 hover:bg-brand-700 text-white rounded-md text-[11px] font-bold transition-colors cursor-pointer"
              >
                Selecionar Prontas ({pendingDeliveries.length})
              </button>
            )}
            {pendingDeliveries.length > 0 && (
              <button
                type="button"
                onClick={() => void handleGeneratePdf('CONSOLIDATED')}
                title="Baixar PDF das entregas prontas"
                aria-label="Baixar PDF das entregas prontas"
                className="p-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-md transition-colors cursor-pointer shrink-0"
              >
                <FileDown className="w-3.5 h-3.5" />
              </button>
            )}
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('entregas')}
                className="px-2.5 py-1 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-md text-[11px] font-semibold transition-colors cursor-pointer"
              >
                Abrir Entregas
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[10px] text-slate-500 font-mono">
            <span>
              {routes.length > 1
                ? `${routes.length} ROTAS OTIMIZADAS (${rawSelectedDeliveries.length})`
                : `SEQUÊNCIA MAIS RÁPIDA (${rawSelectedDeliveries.length})`}
            </span>
            {onChangeSelectedDeliveryIds && (
              <button
                type="button"
                onClick={() => onChangeSelectedDeliveryIds([])}
                className="text-red-600 hover:underline font-semibold"
              >
                Limpar
              </button>
            )}
          </div>

          {routes.length > 1 && (
            <div className="flex flex-wrap gap-1">
              <button
                type="button"
                onClick={() => setActiveRouteTab('ALL')}
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold border transition-colors cursor-pointer ${
                  activeRouteTab === 'ALL'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                }`}
              >
                Todas ({routes.length})
              </button>
              {routes.map(r => (
                <button
                  key={r.routeIndex}
                  type="button"
                  onClick={() => setActiveRouteTab(r.routeIndex)}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border transition-colors cursor-pointer ${
                    activeRouteTab === r.routeIndex
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: r.color }}
                  />
                  <span>
                    {r.label} ({r.stops.length})
                  </span>
                </button>
              ))}
            </div>
          )}

          {isOptimizingRoute && (
            <div className="flex items-center gap-1.5 text-[10px] font-mono text-brand-700 bg-brand-50 border border-brand-200 rounded px-2 py-1">
              <Loader2 className="w-3 h-3 animate-spin" />
              <span>Calculando rota(s) mais rápida(s)...</span>
            </div>
          )}

          {routes.length > 0 && (() => {
            const isAllRoutesMode = routes.length > 1 && activeRouteTab === 'ALL';
            const activeRoute = focusedSingleRoute || routes[0];
            const isRouteCopied = isAllRoutesMode
              ? copiedRouteKey === 'ALL'
              : copiedRouteKey === `route-${activeRoute.routeIndex}`;

            return (
              <div className="rounded-lg border border-slate-200 bg-white/90 p-2 space-y-2">
                <div className="pb-1.5 border-b border-slate-100 space-y-1.5">
                  <div className="flex items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {isAllRoutesMode ? (
                        <div className="flex items-center -space-x-1 shrink-0">
                          {routes.slice(0, 4).map(r => (
                            <span
                              key={r.routeIndex}
                              className="w-2.5 h-2.5 rounded-full border border-white shrink-0"
                              style={{ backgroundColor: r.color }}
                            />
                          ))}
                        </div>
                      ) : (
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: activeRoute.color }}
                        />
                      )}
                      <span className="text-[11px] font-bold text-slate-900 truncate">
                        {isAllRoutesMode
                          ? `Todas (${routes.length} rotas • ${rawSelectedDeliveries.length})`
                          : `${routes.length > 1 ? activeRoute.label : 'Rota Única'} (${activeRoute.stops.length})`}
                      </span>
                    </div>
                    {isAllRoutesMode ? (
                      multiRoute && multiRoute.totalDistanceKm > 0 ? (
                        <span className="text-[10px] font-mono font-semibold text-slate-600 shrink-0">
                          ~{multiRoute.totalDistanceKm} km • ~{multiRoute.totalDurationMin} min
                        </span>
                      ) : null
                    ) : activeRoute.totalDistanceKm > 0 ? (
                      <span className="text-[10px] font-mono font-semibold text-slate-600 shrink-0">
                        ~{activeRoute.totalDistanceKm} km • ~{activeRoute.totalDurationMin} min
                      </span>
                    ) : null}
                  </div>

                  {isAllRoutesMode ? (
                    <div className="grid grid-cols-4 gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveRouteTab('ALL');
                          setIsMapWindowOpen(true);
                        }}
                        title="Ver mapa com todas as rotas"
                        aria-label="Ver mapa com todas as rotas"
                        className="h-7 rounded-md flex items-center justify-center bg-brand-600 hover:bg-brand-700 text-white transition-colors cursor-pointer"
                      >
                        <MapPin className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleShareWhatsappForTarget('ALL')}
                        title="Enviar todas as rotas no WhatsApp"
                        aria-label="Enviar todas as rotas no WhatsApp"
                        className="h-7 rounded-md flex items-center justify-center bg-emerald-600 hover:bg-emerald-700 text-white transition-colors cursor-pointer"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCopyForTarget('ALL')}
                        title="Copiar links de todas as rotas"
                        aria-label="Copiar links de todas as rotas"
                        className={`h-7 rounded-md flex items-center justify-center border transition-colors cursor-pointer ${
                          isRouteCopied
                            ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                            : 'bg-white hover:bg-slate-50 border-slate-300 text-slate-700'
                        }`}
                      >
                        {isRouteCopied ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleGeneratePdf('CONSOLIDATED')}
                        title="Baixar PDF consolidado de todas as rotas"
                        aria-label="Baixar PDF consolidado de todas as rotas"
                        className="h-7 rounded-md flex items-center justify-center bg-slate-900 hover:bg-slate-800 text-white transition-colors cursor-pointer"
                      >
                        <FileDown className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-5 gap-1">
                      <button
                        type="button"
                        onClick={() => setIsMapWindowOpen(true)}
                        title={`Ver ${activeRoute.label} no mapa`}
                        aria-label={`Ver ${activeRoute.label} no mapa`}
                        className="h-7 rounded-md flex items-center justify-center bg-brand-600 hover:bg-brand-700 text-white transition-colors cursor-pointer"
                      >
                        <MapPin className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenGoogleMapsForRoute(activeRoute)}
                        title={`Abrir ${activeRoute.label} no Google Maps`}
                        aria-label={`Abrir ${activeRoute.label} no Google Maps`}
                        className="h-7 rounded-md flex items-center justify-center bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 transition-colors cursor-pointer"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleShareWhatsappForTarget(activeRoute)}
                        title={`Enviar ${activeRoute.label} no WhatsApp`}
                        aria-label={`Enviar ${activeRoute.label} no WhatsApp`}
                        className="h-7 rounded-md flex items-center justify-center bg-emerald-600 hover:bg-emerald-700 text-white transition-colors cursor-pointer"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCopyForTarget(activeRoute)}
                        title={`Copiar link ${activeRoute.label}`}
                        aria-label={`Copiar link ${activeRoute.label}`}
                        className={`h-7 rounded-md flex items-center justify-center border transition-colors cursor-pointer ${
                          isRouteCopied
                            ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                            : 'bg-white hover:bg-slate-50 border-slate-300 text-slate-700'
                        }`}
                      >
                        {isRouteCopied ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleGeneratePdf('SINGLE_ROUTE', activeRoute)}
                        title={`Baixar PDF ${activeRoute.label}`}
                        aria-label={`Baixar PDF ${activeRoute.label}`}
                        className="h-7 rounded-md flex items-center justify-center bg-slate-900 hover:bg-slate-800 text-white transition-colors cursor-pointer"
                      >
                        <FileDown className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  {visibleRoutes.map(route => (
                    <div key={route.routeIndex} className="space-y-1">
                      {isAllRoutesMode && (
                        <button
                          type="button"
                          onClick={() => setActiveRouteTab(route.routeIndex)}
                          title={`Focar ${route.label}`}
                          className="w-full flex items-center justify-between gap-1.5 px-2 py-1 rounded-md bg-slate-100/80 hover:bg-slate-200/70 transition-colors cursor-pointer text-left"
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: route.color }}
                            />
                            <span className="text-[10.5px] font-bold text-slate-800 truncate">
                              {route.label} ({route.stops.length})
                            </span>
                          </div>
                          {route.totalDistanceKm > 0 && (
                            <span className="text-[9.5px] font-mono text-slate-500 shrink-0">
                              ~{route.totalDistanceKm} km • ~{route.totalDurationMin} min
                            </span>
                          )}
                        </button>
                      )}

                  {route.stops.map((stop, idx) => (
                    <div
                      key={stop.order.id}
                      className="flex items-center justify-between gap-1.5 bg-slate-50 border border-slate-200 rounded px-2 py-1 text-[11px]"
                    >
                      <div className="truncate">
                        <span
                          className="font-mono font-bold mr-1"
                          style={{ color: route.color }}
                        >
                          {idx + 1}.
                        </span>
                        <span className="font-semibold text-slate-800">{stop.order.clienteNome}</span>
                        {stop.durationFromPrevMin > 0 && (
                          <span className="ml-1 text-[9px] font-mono text-emerald-700 bg-emerald-50 px-1 py-0.2 rounded border border-emerald-200">
                            +{stop.distanceFromPrevKm}km (~{stop.durationFromPrevMin}m)
                          </span>
                        )}
                        <span className="text-[10px] text-slate-500 block truncate">
                          {stop.order.enderecoEntrega || '-'}
                        </span>
                      </div>
                      {onChangeSelectedDeliveryIds && (
                        <button
                          type="button"
                          onClick={() =>
                            onChangeSelectedDeliveryIds(
                              selectedDeliveryIds.filter(id => id !== stop.order.id)
                            )
                          }
                          className="text-slate-400 hover:text-red-600 p-0.5 shrink-0"
                          title="Remover da rota"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  ))}

                      {route.returnDistanceKm > 0 && (
                        <div className="text-[9.5px] font-mono text-slate-500 bg-slate-100/80 rounded px-2 py-0.5 flex items-center justify-between">
                          <span>🏁 Retorno à unidade</span>
                          <span>+{route.returnDistanceKm}km (~{route.returnDurationMin}m)</span>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            );
          })()}
        </div>
      )}
        </div>
      )}

      {/* Interactive Route Window Modal (Rendered via Portal to document.body so Mobile Drawer never clips it) */}
      {isMapWindowOpen &&
        createPortal(
          <div className="fixed inset-0 z-[100] bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-5xl overflow-hidden flex flex-col lg:h-[88dvh] max-h-[92dvh]">
              <div className="px-3.5 sm:px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50 shrink-0">
                <div className="min-w-0">
                  <h3 className="text-xs sm:text-sm font-bold text-slate-900 flex items-center gap-1.5 truncate">
                    <Navigation className="w-4 h-4 text-brand-600 shrink-0" />
                    <span className="truncate">
                      {routes.length > 1
                        ? `Rotas Mais Rápidas (${routes.length} rotas) — ${originUnit?.nome}`
                        : `Rota Mais Rápida (Carro) — Partida: ${originUnit?.nome}`}
                    </span>
                  </h3>
                  <p className="text-[11px] text-slate-500 font-mono truncate">
                    {focusedSingleRoute
                      ? `${focusedSingleRoute.label}: ${focusedSingleRoute.stops.length} parada(s) • ~${focusedSingleRoute.totalDistanceKm} km • ~${focusedSingleRoute.totalDurationMin} min (ida/volta)`
                      : `${rawSelectedDeliveries.length} parada(s)${
                          multiRoute
                            ? ` • ~${multiRoute.totalDistanceKm} km • ~${multiRoute.totalDurationMin} min (ida/volta)`
                            : ''
                        }`}
                  </p>
                </div>

                {routes.length > 1 && (
                  <div className="flex flex-wrap items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setActiveRouteTab('ALL')}
                      className={`px-2 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                        activeRouteTab === 'ALL'
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                      }`}
                    >
                      Todas ({routes.length})
                    </button>
                    {routes.map(r => (
                      <button
                        key={r.routeIndex}
                        type="button"
                        onClick={() => setActiveRouteTab(r.routeIndex)}
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                          activeRouteTab === r.routeIndex
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                        }`}
                      >
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: r.color }}
                        />
                        <span>{r.label}</span>
                      </button>
                    ))}
                  </div>
                )}

                <div className="flex items-center gap-1.5 ml-auto">
                  {focusedSingleRoute && (
                    <button
                      type="button"
                      onClick={() => handleOpenGoogleMapsForRoute(focusedSingleRoute)}
                      className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 bg-brand-600 hover:bg-brand-700 text-white rounded-lg text-[11px] sm:text-xs font-bold transition-colors cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                      <span>Abrir no Google Maps</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      handleShareWhatsappForTarget(focusedSingleRoute ? focusedSingleRoute : 'ALL')
                    }
                    className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[11px] sm:text-xs font-bold transition-colors cursor-pointer"
                  >
                    <Share2 className="w-3.5 h-3.5 shrink-0" />
                    <span className="hidden sm:inline">
                      {focusedSingleRoute && routes.length > 1
                        ? `WhatsApp (${focusedSingleRoute.label})`
                        : 'Compartilhar no WhatsApp'}
                    </span>
                    <span className="sm:hidden">WhatsApp</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void handleGeneratePdf(
                        focusedSingleRoute ? 'SINGLE_ROUTE' : 'CONSOLIDATED',
                        focusedSingleRoute || undefined
                      )
                    }
                    className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-[11px] sm:text-xs font-bold transition-colors cursor-pointer"
                  >
                    <FileDown className="w-3.5 h-3.5 shrink-0" />
                    <span className="hidden sm:inline">
                      {focusedSingleRoute ? `PDF (${focusedSingleRoute.label})` : 'PDF Consolidado'}
                    </span>
                    <span className="sm:hidden">PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsMapWindowOpen(false)}
                    className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-200 transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="flex flex-col lg:grid lg:grid-cols-3 lg:grid-rows-[minmax(0,1fr)] flex-1 min-h-0 overflow-y-auto lg:overflow-hidden">
                {/* Map View (Shown at the top on mobile, right 2 cols on desktop) */}
                <div className="order-1 lg:order-2 lg:col-span-2 bg-slate-100 relative h-[280px] sm:h-[340px] lg:h-full lg:min-h-[460px] min-h-0 shrink-0">
                  <InteractiveRouteMapView
                    originUnit={originUnit}
                    originAddress={originDisplayAddress}
                    originCoords={multiRoute?.originCoords || null}
                    routes={visibleRoutes}
                    focusedStopId={focusedStopId}
                  />
                </div>

                {/* Stops & Details List (Scrollable below map on mobile, left col on desktop) */}
                <div className="order-2 lg:order-1 p-3.5 sm:p-4 border-t lg:border-t-0 lg:border-r border-slate-200 lg:overflow-y-auto min-h-0 lg:h-full space-y-3 bg-slate-50/60">
                  <div className="bg-white p-3 rounded-xl border border-brand-200 shadow-2xs">
                    <span className="text-[10px] font-mono font-bold uppercase text-brand-700 block">
                      Ponto de Partida e Retorno (Unidade)
                    </span>
                    <p className="text-xs font-bold text-slate-900 mt-0.5">{originUnit?.nome}</p>
                    <p className="text-[11px] text-slate-600 mt-0.5">{originDisplayAddress}</p>
                  </div>

                  {visibleRoutes.map(route => (
                    <div key={route.routeIndex} className="space-y-2">
                      <div className="flex items-center justify-between gap-2 bg-white px-2.5 py-1.5 rounded-lg border border-slate-200">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: route.color }}
                          />
                          <span className="text-xs font-bold text-slate-900 truncate">
                            {route.label} ({route.stops.length})
                          </span>
                          <span className="text-[10px] font-mono text-slate-500">
                            ~{route.totalDistanceKm} km • ~{route.totalDurationMin} min
                          </span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleOpenGoogleMapsForRoute(route)}
                            title={`Abrir ${route.label} no Google Maps`}
                            className="p-1 rounded bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 cursor-pointer"
                          >
                            <ExternalLink className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleShareWhatsappForTarget(route)}
                            title={`WhatsApp ${route.label}`}
                            className="p-1 rounded bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 cursor-pointer"
                          >
                            <Share2 className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleGeneratePdf('SINGLE_ROUTE', route)}
                            title={`PDF ${route.label}`}
                            className="p-1 rounded bg-slate-900 hover:bg-slate-800 text-white cursor-pointer"
                          >
                            <FileDown className="w-3 h-3" />
                          </button>
                        </div>
                      </div>

                      {route.stops.map((stop, index) => (
                        <div
                          key={stop.order.id}
                          onClick={() => setFocusedStopId(stop.order.id)}
                          className={`bg-white p-3 rounded-xl border shadow-2xs space-y-1 cursor-pointer transition-all ${
                            focusedStopId === stop.order.id
                              ? 'border-brand-500 ring-2 ring-brand-200'
                              : 'border-slate-200 hover:border-slate-300'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span
                              className="text-xs font-mono font-bold"
                              style={{ color: route.color }}
                            >
                              Parada #{index + 1} • {stop.order.numeroPedido}
                            </span>
                            {stop.durationFromPrevMin > 0 && (
                              <span className="text-[10px] font-mono font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
                                +{stop.distanceFromPrevKm} km (~{stop.durationFromPrevMin} min)
                              </span>
                            )}
                          </div>
                          <p className="text-xs font-bold text-slate-900">{stop.order.clienteNome}</p>
                          <p className="text-[11px] font-mono text-slate-600">{stop.order.clienteTelefone}</p>
                          <p className="text-[11px] text-slate-700">{stop.order.enderecoEntrega || '-'}</p>
                          <p className="text-[10px] text-slate-500">
                            <strong>Detalhe:</strong> {getOrderDeliveryDetail(stop.order)}
                          </p>
                          <p className="text-[10px] text-slate-600 bg-slate-50 px-2 py-1 rounded border border-slate-100">
                            <strong>Produtos:</strong> {getOrderProductsSummary(stop.order)}
                          </p>
                        </div>
                      ))}

                      {route.returnDistanceKm > 0 && (
                        <div className="bg-slate-100 px-3 py-1.5 rounded-lg border border-slate-200 flex items-center justify-between text-[11px] font-mono text-slate-700">
                          <span>🏁 Retorno à unidade ({originUnit?.nome})</span>
                          <span className="font-bold">
                            +{route.returnDistanceKm} km (~{route.returnDurationMin} min)
                          </span>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};

interface InteractiveRouteMapViewProps {
  originUnit?: StoreUnit;
  originAddress: string;
  originCoords: LatLng | null;
  routes: OptimizedSubRoute[];
  focusedStopId?: string | null;
}

const InteractiveRouteMapView: React.FC<InteractiveRouteMapViewProps> = ({
  originUnit,
  originAddress,
  originCoords,
  routes,
  focusedStopId
}) => {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const stopMarkersRef = useRef<Map<string, L.Marker>>(new Map());

  useEffect(() => {
    if (!focusedStopId || !mapInstanceRef.current) return;
    const marker = stopMarkersRef.current.get(focusedStopId);
    if (marker) {
      mapInstanceRef.current.panTo(marker.getLatLng(), { animate: true });
      marker.openPopup();
    }
  }, [focusedStopId]);

  useEffect(() => {
    let cancelled = false;

    const renderMap = async () => {
      if (!originCoords || routes.length === 0 || !mapContainerRef.current) return;

      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
      stopMarkersRef.current.clear();

      const origin = originCoords;
      const map = L.map(mapContainerRef.current, {
        zoomControl: true,
        attributionControl: true
      }).setView([origin.lat, origin.lng], 13);
      mapInstanceRef.current = map;

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap'
      }).addTo(map);

      const allLatLngs: [number, number][] = [[origin.lat, origin.lng]];
      const isMulti = routes.length > 1;

      // Origin Marker (Unidade)
      const originIcon = L.divIcon({
        className: '',
        html: `<div style="background:#059669;color:#fff;font-weight:800;font-family:monospace;font-size:13px;width:28px;height:28px;border-radius:9999px;display:flex;align-items:center;justify-content:center;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,0.35);">🏪</div>`,
        iconSize: [28, 28],
        iconAnchor: [14, 14]
      });
      L.marker([origin.lat, origin.lng], { icon: originIcon, zIndexOffset: 1000 })
        .addTo(map)
        .bindPopup(`<b>Partida/Retorno: ${originUnit?.nome || 'Unidade'}</b><br/>${originAddress}`);

      // Bucket overlapping/identical coordinates so every intermediate stop marker remains visibly separated
      const coordBucketKey = (lat: number, lng: number) =>
        `${Math.round(lat * 2500)}:${Math.round(lng * 2500)}`;
      const originBucketKey = coordBucketKey(origin.lat, origin.lng);
      const bucketItems = new Map<string, Array<{ stopId: string; lat: number; lng: number }>>();

      routes.forEach(route => {
        route.stops.forEach(stop => {
          const key = coordBucketKey(stop.coords.lat, stop.coords.lng);
          const list = bucketItems.get(key) || [];
          list.push({ stopId: stop.order.id, lat: stop.coords.lat, lng: stop.coords.lng });
          bucketItems.set(key, list);
        });
      });

      const displayCoordsByStopId = new Map<string, LatLng>();
      bucketItems.forEach((items, key) => {
        const collidesWithOrigin = key === originBucketKey;
        if (items.length === 1 && !collidesWithOrigin) {
          displayCoordsByStopId.set(items[0].stopId, { lat: items[0].lat, lng: items[0].lng });
          return;
        }
        const totalInRing = items.length + (collidesWithOrigin ? 1 : 0);
        const radiusLat = 0.00045 * (totalInRing > 6 ? 1.35 : 1);
        items.forEach((item, slotIdx) => {
          const effectiveIdx = slotIdx + (collidesWithOrigin ? 1 : 0);
          const angle = (2 * Math.PI * effectiveIdx) / totalInRing;
          const radiusLng = radiusLat / Math.max(0.2, Math.cos((item.lat * Math.PI) / 180));
          displayCoordsByStopId.set(item.stopId, {
            lat: item.lat + Math.sin(angle) * radiusLat,
            lng: item.lng + Math.cos(angle) * radiusLng,
          });
        });
      });

      const previewLinesByRoute = new Map<number, L.Polyline>();
      let globalStopOrder = 0;

      routes.forEach(route => {
        const routeLatLngs: [number, number][] = [[origin.lat, origin.lng]];
        route.stops.forEach((stop, idx) => {
          globalStopOrder += 1;
          const displayCoords = displayCoordsByStopId.get(stop.order.id) || stop.coords;
          const wasOffset =
            Math.abs(displayCoords.lat - stop.coords.lat) > 1e-6 ||
            Math.abs(displayCoords.lng - stop.coords.lng) > 1e-6;

          routeLatLngs.push([stop.coords.lat, stop.coords.lng]);
          allLatLngs.push([displayCoords.lat, displayCoords.lng]);

          if (wasOffset) {
            L.polyline(
              [
                [stop.coords.lat, stop.coords.lng],
                [displayCoords.lat, displayCoords.lng],
              ],
              {
                color: route.color,
                weight: 1.5,
                opacity: 0.55,
                dashArray: '2, 3',
              }
            ).addTo(map);
          }

          const badgeText = isMulti ? `R${route.routeIndex}·${idx + 1}` : `${idx + 1}`;
          const stopIcon = L.divIcon({
            className: '',
            html: `<div style="background:${route.color};color:#fff;font-weight:800;font-family:monospace;font-size:${
              isMulti ? '10px' : '12px'
            };min-width:26px;height:26px;padding:0 5px;border-radius:9999px;display:flex;align-items:center;justify-content:center;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,0.35);">${badgeText}</div>`,
            iconSize: [isMulti ? 36 : 26, 26],
            iconAnchor: [isMulti ? 18 : 13, 13]
          });
          const marker = L.marker([displayCoords.lat, displayCoords.lng], {
            icon: stopIcon,
            zIndexOffset: 500 + globalStopOrder,
          })
            .addTo(map)
            .bindPopup(
              `<b>${isMulti ? `${route.label} — ` : ''}Parada #${idx + 1}: ${stop.order.clienteNome}</b><br/>${stop.order.enderecoEntrega || ''}`
            );
          stopMarkersRef.current.set(stop.order.id, marker);
        });
        // Close loop visually back to origin
        routeLatLngs.push([origin.lat, origin.lng]);

        if (routeLatLngs.length >= 2) {
          const previewLine = L.polyline(routeLatLngs, {
            color: route.color,
            weight: 3.5,
            opacity: 0.72,
            dashArray: '6, 6'
          }).addTo(map);
          previewLinesByRoute.set(route.routeIndex, previewLine);
        }
      });

      if (allLatLngs.length >= 2) {
        const initialBounds = L.latLngBounds(allLatLngs);
        map.fitBounds(initialBounds, { padding: [30, 30] });
      }

      setTimeout(() => {
        if (!cancelled && mapInstanceRef.current) {
          mapInstanceRef.current.invalidateSize();
        }
      }, 80);

      // Fetch real road geometry (including return-to-origin leg) in parallel per visible route
      const allRoadBounds: [number, number][] = [];
      await Promise.all(
        routes.map(async route => {
          const allCoords = [origin, ...route.stops.map(s => s.coords), origin];
          if (allCoords.length < 2) return;
          try {
            const coordsStr = allCoords
              .map(c => `${c.lng.toFixed(6)},${c.lat.toFixed(6)}`)
              .join(';');
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), 6000);
            const res = await fetch(
              `https://router.project-osrm.org/route/v1/driving/${coordsStr}?overview=full&geometries=geojson`,
              { signal: controller.signal }
            ).finally(() => clearTimeout(timer));

            if (res.ok) {
              const data = await res.json();
              const coordsGeo = data?.routes?.[0]?.geometry?.coordinates;
              if (Array.isArray(coordsGeo) && coordsGeo.length > 0 && !cancelled) {
                const preview = previewLinesByRoute.get(route.routeIndex);
                if (preview) preview.remove();
                const polyLatLngs: [number, number][] = coordsGeo.map((pt: [number, number]) => [pt[1], pt[0]]);
                polyLatLngs.forEach(pt => allRoadBounds.push(pt));
                L.polyline(polyLatLngs, {
                  color: route.color,
                  weight: 5,
                  opacity: 0.9
                }).addTo(map);
              }
            }
          } catch {
            // keep previewLine on network failure
          }
        })
      );

      if (!cancelled && (allRoadBounds.length >= 2 || allLatLngs.length >= 2)) {
        map.fitBounds(L.latLngBounds([...allLatLngs, ...allRoadBounds]), { padding: [30, 30] });
      }

      setTimeout(() => {
        if (!cancelled && mapInstanceRef.current) {
          mapInstanceRef.current.invalidateSize();
        }
      }, 300);
    };

    renderMap();

    return () => {
      cancelled = true;
      stopMarkersRef.current.clear();
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, [routes, originCoords, originUnit, originAddress]);

  if (!originCoords || routes.length === 0) {
    return (
      <div className="w-full h-full flex items-center justify-center text-xs text-slate-500 gap-2">
        <Loader2 className="w-4 h-4 animate-spin text-brand-600" />
        <span>Carregando traçado da rota...</span>
      </div>
    );
  }

  return <div ref={mapContainerRef} style={{ width: '100%', height: '100%', minHeight: '280px' }} className="z-10" />;
};
