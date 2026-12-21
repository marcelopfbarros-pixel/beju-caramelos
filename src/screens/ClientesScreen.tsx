import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useCompactToolbar } from '../hooks/useCompactToolbar';
import { normalizeSearchText } from '../utils/textSearch';
import { formatPhoneBR } from '../utils/phoneFormat';
import {
  CrmInteraction,
  CrmLead,
  CrmProspect,
  CrmProspectQueueItem,
  CrmProspectQueueStatus,
  CrmProspeccaoConfig,
  CrmReguasConfig,
  CrmSpecialDate,
  CrmStageConfig,
  CrmWhatsAppCloudConfig,
  Customer,
  FinancialPaymentChannel,
  Order,
  OrderFinancialRecord,
  OrderStatus,
  Product,
  StoreUnit,
  UserProfile,
  WhatsAppChannelMetrics,
  WhatsAppConversation,
} from '../types';
import {
  Users,
  Plus,
  Search,
  Phone,
  MapPin,
  Trash2,
  X,
  Save,
  Printer,
  Download,
  Loader2,
  ChevronDown,
  ChevronRight,
  ShoppingBag,
  Truck,
  Store,
  Clock,
  ExternalLink,
  DollarSign,
  Kanban,
  MessageCircle,
  MessageSquare,
  BarChart3,
  Settings,
  Cake,
  Send,
  Sparkles,
  FileSpreadsheet,
  Layers,
  RefreshCw,
  RotateCcw,
  Tag,
} from 'lucide-react';
import { PrintReportHeader } from '../components/PrintReportHeader';
import { HybridFilterSort } from '../components/HybridFilterSort';
import { ColumnFilterSortHeader } from '../components/ColumnFilterSortHeader';
import { SearchInput } from '../components/SearchInput';
import { ClientesReportModal } from '../components/ClientesReportModal';
import { ViewModeToggle } from '../components/ViewModeToggle';
import { CrmConfigModal } from '../components/CrmConfigModal';
import { CrmInteractionsTimeline } from '../components/CrmInteractionsTimeline';
import { CrmKanbanTab } from '../components/CrmKanbanTab';
import { CrmProspeccaoTab } from '../components/CrmProspeccaoTab';
import { CrmReguasTab } from '../components/CrmReguasTab';
import { CrmRoiTab } from '../components/CrmRoiTab';
import { CrmWhatsAppChatDrawer } from '../components/CrmWhatsAppChatDrawer';
import { ParsedWhatsAppOrder } from '../services/whatsappParserService';
import { ImportarProspectsModal } from '../components/ImportarProspectsModal';
import { formatCurrencyBR } from '../components/CurrencyInput';
import { useExpandedGroups } from '../hooks/useExpandedGroups';
import {
  buildWhatsAppUrl,
  normalizePhoneForWhatsApp,
  openWhatsAppUrl,
  resolveOrderUnit,
} from '../services/whatsappAutomationService';
import { formatDeliveryTimeRange } from '../utils/deliveryTimeRange';
import { extractNeighborhoodFromAddress } from '../utils/orderRegion';
import {
  buildChatTagsLookup,
  getChatTagColorClass,
  resolveContactChatTags,
} from '../utils/chatTags';
import { canAccessCrm, canConfigureCrm, canDeleteCrmRecords } from '../utils/permissions';
import {
  DEFAULT_CRM_PROSPECCAO_CONFIG,
  DEFAULT_CRM_REGUAS_CONFIG,
  DEFAULT_CRM_STAGES,
  DEFAULT_CRM_WHATSAPP_CONFIG,
  EMPTY_WHATSAPP_CHANNEL_METRICS,
  FIXED_STAGE_LOST,
  FIXED_STAGE_WON,
  buildPlaybookQueue,
  classifyCustomerRfm,
  computeClosedLoopAttribution,
  computeCustomerStats,
  computeKanbanMetrics,
  formatBirthdayDisplayBR,
  getUpcomingBirthdayDays,
  parseBirthdayDdMmToDate,
} from '../utils/crmEngine';
import {
  PAYMENT_STATUS_BADGE_CLASSES,
  PAYMENT_STATUS_LABELS,
  getEffectivePaymentStatus,
  getOrderRemainingAmount,
} from '../utils/paymentStatus';
import {
  formatCep,
  lookupByCep,
  searchCepByAddress,
  extractStreetAndNumber,
  buildFormattedAddressFromCep,
  CepAddressResult
} from '../services/cepService';

export type ClientesSectionTab = 'BASE' | 'PROSPECCAO' | 'KANBAN' | 'REGUAS' | 'CHAT' | 'ROI';

interface ClientesScreenProps {
  customers: Customer[];
  orders?: Order[];
  products?: Product[];
  units?: StoreUnit[];
  userProfile?: UserProfile;
  activeUnitId?: string;
  crmLeads?: CrmLead[];
  crmInteractions?: CrmInteraction[];
  crmStages?: CrmStageConfig[];
  crmReguasConfig?: CrmReguasConfig;
  crmProspects?: CrmProspect[];
  crmProspectQueue?: CrmProspectQueueItem[];
  crmProspeccaoConfig?: CrmProspeccaoConfig;
  financialRecords?: OrderFinancialRecord[];
  financialChannels?: FinancialPaymentChannel[];
  requestedTab?: { tab: ClientesSectionTab; nonce: number } | null;
  onConsumeRequestedTab?: () => void;
  requestedCustomerEdit?: {
    nome: string;
    telefone: string;
    endereco?: string;
    detalheEntrega?: string;
    nonce: number;
  } | null;
  onConsumeCustomerEditRequest?: () => void;
  onSaveCustomer: (customer: Customer) => void;
  onDeleteCustomer: (customerId: string) => void;
  onOpenOrderInPedidos?: (order: Order) => void;
  onOpenCustomerOrdersInPedidos?: (customer: Customer) => void;
  onSaveCrmLead?: (lead: CrmLead) => Promise<CrmLead | void> | CrmLead | void;
  onDeleteCrmLead?: (leadId: string) => Promise<void> | void;
  onSaveCrmInteraction?: (interaction: CrmInteraction) => Promise<CrmInteraction | void> | CrmInteraction | void;
  onDeleteCrmInteraction?: (interactionId: string) => Promise<void> | void;
  onVerifyPin?: (pin: string) => Promise<boolean> | boolean;
  onSaveCrmStages?: (stages: CrmStageConfig[], migrateFromStageKeys?: string[]) => void;
  onSaveCrmReguas?: (config: CrmReguasConfig) => void;
  onSaveCrmProspeccaoConfig?: (config: CrmProspeccaoConfig) => void;
  onBulkImportProspects?: (
    rows: Array<Omit<CrmProspect, 'id' | 'createdAt' | 'updatedAt'>>,
    options?: { overwriteDuplicates?: boolean }
  ) => Promise<void>;
  onSaveCrmProspect?: (prospect: CrmProspect) => Promise<CrmProspect | void> | CrmProspect | void;
  onDeleteCrmProspect?: (prospectId: string) => Promise<void> | void;
  onBulkDeleteCrmProspects?: (prospectIds: string[]) => Promise<void> | void;
  onBulkUpdateCrmProspectPhones?: (prospects: CrmProspect[]) => Promise<void> | void;
  onEnqueueProspectBatch?: (items: Array<Omit<CrmProspectQueueItem, 'id' | 'createdAt'>>, updatedProspects: CrmProspect[]) => Promise<void>;
  onUpdateProspectQueueItem?: (item: CrmProspectQueueItem) => Promise<CrmProspectQueueItem | void> | CrmProspectQueueItem | void;
  onBulkUpdateProspectQueueStatus?: (ids: string[], status: CrmProspectQueueStatus) => Promise<void>;
  onDeleteProspectQueueItems?: (ids: string[]) => Promise<void>;
  onPromoteProspectToLead?: (prospect: CrmProspect) => Promise<void>;
  adminUsers?: Array<{ nome: string; email: string }>;
  onReturnLeadToProspecting?: (lead: CrmLead, adminEmail: string, adminPin: string) => Promise<void>;
  onConvertLeadToOrder?: (lead: CrmLead) => void;
  crmWhatsAppConfig?: CrmWhatsAppCloudConfig;
  whatsappConversations?: WhatsAppConversation[];
  whatsappChannelMetrics?: WhatsAppChannelMetrics;
  whatsappMessageRefreshNonce?: number;
  onSaveCrmWhatsAppConfig?: (config: CrmWhatsAppCloudConfig) => void;
  onWhatsAppConversationUpdated?: (updated: WhatsAppConversation) => void;
  onRefreshWhatsAppConversations?: () => Promise<void> | void;
  onRefreshCrmInteractions?: () => Promise<void> | void;
  onRefreshProspectingQueue?: () => Promise<void> | void;
  onImportParsedOrderFromChat?: (parsed: ParsedWhatsAppOrder) => void;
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

const ORDER_STATUS_BADGES: Record<OrderStatus, string> = {
  PENDENTE: 'bg-amber-100 text-amber-800 border-amber-300',
  CONFIRMADO: 'bg-emerald-100 text-emerald-800 border-emerald-300',
  EM_PRODUCAO: 'bg-blue-100 text-blue-800 border-blue-300',
  PRONTO: 'bg-purple-100 text-purple-800 border-purple-300',
  EM_ROTA: 'bg-indigo-100 text-indigo-800 border-indigo-300',
  ENTREGUE: 'bg-slate-100 text-slate-700 border-slate-300',
  CANCELADO: 'bg-red-100 text-red-800 border-red-300',
};

function formatOrderDateTimeBR(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const ClientesScreen: React.FC<ClientesScreenProps> = ({
  customers,
  orders = [],
  products = [],
  units = [],
  userProfile,
  activeUnitId = 'TODAS',
  crmLeads = [],
  crmInteractions = [],
  crmStages = DEFAULT_CRM_STAGES,
  crmReguasConfig = DEFAULT_CRM_REGUAS_CONFIG,
  crmProspects = [],
  crmProspectQueue = [],
  crmProspeccaoConfig = DEFAULT_CRM_PROSPECCAO_CONFIG,
  financialRecords = [],
  financialChannels = [],
  requestedTab,
  onConsumeRequestedTab,
  requestedCustomerEdit,
  onConsumeCustomerEditRequest,
  onSaveCustomer,
  onDeleteCustomer,
  onOpenOrderInPedidos,
  onOpenCustomerOrdersInPedidos,
  onSaveCrmLead,
  onDeleteCrmLead,
  onSaveCrmInteraction,
  onDeleteCrmInteraction,
  onVerifyPin,
  onSaveCrmStages,
  onSaveCrmReguas,
  onSaveCrmProspeccaoConfig,
  onBulkImportProspects,
  onSaveCrmProspect,
  onDeleteCrmProspect,
  onBulkDeleteCrmProspects,
  onBulkUpdateCrmProspectPhones,
  onEnqueueProspectBatch,
  onUpdateProspectQueueItem,
  onBulkUpdateProspectQueueStatus,
  onDeleteProspectQueueItems,
  onPromoteProspectToLead,
  adminUsers = [],
  onReturnLeadToProspecting,
  onConvertLeadToOrder,
  crmWhatsAppConfig = DEFAULT_CRM_WHATSAPP_CONFIG,
  whatsappConversations = [],
  whatsappChannelMetrics = EMPTY_WHATSAPP_CHANNEL_METRICS,
  whatsappMessageRefreshNonce = 0,
  onSaveCrmWhatsAppConfig,
  onWhatsAppConversationUpdated,
  onRefreshWhatsAppConversations,
  onRefreshCrmInteractions,
  onRefreshProspectingQueue,
  onImportParsedOrderFromChat,
}) => {
  const crmAllowed = canAccessCrm(userProfile);
  const canConfigCrm = Boolean(userProfile && canConfigureCrm(userProfile.role));
  const [activeSection, setActiveSection] = useState<ClientesSectionTab>('BASE');
  const [isCrmConfigOpen, setIsCrmConfigOpen] = useState(false);
  const [crmConfigInitialTab, setCrmConfigInitialTab] = useState<
    'PROSPECCAO' | 'ESTAGIOS' | 'REGUAS' | 'CANAL_WHATSAPP'
  >('PROSPECCAO');
  const [isImportProspectsOpen, setIsImportProspectsOpen] = useState(false);
  const [kanbanCreateSignal, setKanbanCreateSignal] = useState(0);
  const [kanbanFocusLeadRequest, setKanbanFocusLeadRequest] = useState<{
    leadId: string;
    nonce: number;
  } | null>(null);
  const [refreshingChatConversations, setRefreshingChatConversations] = useState(false);
  const [chatManualRefreshNonce, setChatManualRefreshNonce] = useState(0);

  const handleRefreshChatConversations = async () => {
    if (refreshingChatConversations) return;
    setRefreshingChatConversations(true);
    try {
      if (onRefreshWhatsAppConversations) {
        await onRefreshWhatsAppConversations();
      }
      setChatManualRefreshNonce(n => n + 1);
    } finally {
      setRefreshingChatConversations(false);
    }
  };

  const totalUnreadWhatsApp = useMemo(
    () => whatsappConversations.reduce((acc, c) => acc + (c.naoLidasCount || 0), 0),
    [whatsappConversations]
  );

  const chatTagsLookup = useMemo(
    () => buildChatTagsLookup(whatsappConversations),
    [whatsappConversations]
  );

  useEffect(() => {
    if (!crmAllowed && activeSection !== 'BASE') {
      setActiveSection('BASE');
    }
    if (activeSection !== 'KANBAN') {
      setKanbanCreateSignal(0);
    }
  }, [crmAllowed, activeSection]);

  useEffect(() => {
    if (!requestedTab || !crmAllowed) return;
    setActiveSection(requestedTab.tab);
    onConsumeRequestedTab?.();
  }, [requestedTab, crmAllowed, onConsumeRequestedTab]);

  const [searchTerm, setSearchTerm] = useState('');
  const [viewMode, setViewMode] = useState<'TABLE' | 'CARDS'>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 'CARDS' : 'TABLE'
  );
  const [reguasViewMode, setReguasViewMode] = useState<'BOARD' | 'CARDS' | 'TABLE'>('BOARD');
  const [prospeccaoViewMode, setProspeccaoViewMode] = useState<'BOARD' | 'CARDS' | 'TABLE'>('BOARD');
  const [kanbanViewMode, setKanbanViewMode] = useState<'BOARD' | 'CARDS' | 'TABLE'>('BOARD');
  const [groupBy, setGroupBy] = useState<'PENDENCIA' | 'REGIAO' | 'INICIAL' | 'NENHUM'>('PENDENCIA');
  const { isGroupExpanded, toggleGroup } = useExpandedGroups(groupBy);
  const [openOrdersFilter, setOpenOrdersFilter] = useState<'TODOS' | 'COM_ABERTOS' | 'COM_SALDO' | 'SEM_ABERTOS' | 'RECORRENTES'>('TODOS');
  const [sortBy, setSortBy] = useState<
    | 'PROXIMA_ENTREGA'
    | 'ABERTOS_DESC'
    | 'ABERTOS_ASC'
    | 'FATURAMENTO_DESC'
    | 'ULTIMO_PEDIDO_DESC'
    | 'NOME_ASC'
    | 'NOME_DESC'
    | 'TELEFONE_ASC'
    | 'TELEFONE_DESC'
    | 'ENDERECO_ASC'
    | 'ENDERECO_DESC'
  >('PROXIMA_ENTREGA');
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [viewingOrdersCustomer, setViewingOrdersCustomer] = useState<Customer | null>(null);
  const [expandedCustomerIds, setExpandedCustomerIds] = useState<Set<string>>(() => new Set());
  const toggleCustomerExpanded = (customerId: string) => {
    setExpandedCustomerIds(prev => {
      const next = new Set(prev);
      if (next.has(customerId)) next.delete(customerId);
      else next.add(customerId);
      return next;
    });
  };
  const [editingCustomer, setEditingCustomer] = useState<Partial<Customer>>({
    nome: '',
    telefone: '',
    cep: '',
    endereco: '',
    detalheEntrega: '',
    observacoes: ''
  });
  const [birthdayInput, setBirthdayInput] = useState('');
  const [tagsInput, setTagsInput] = useState('');
  const [newSpecialLabel, setNewSpecialLabel] = useState('');
  const [newSpecialMesDia, setNewSpecialMesDia] = useState('');
  const [cepLoading, setCepLoading] = useState(false);
  const [cepMessage, setCepMessage] = useState<string | null>(null);
  const [addressCandidates, setAddressCandidates] = useState<CepAddressResult[]>([]);

  useEffect(() => {
    if (!viewingOrdersCustomer) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setViewingOrdersCustomer(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [viewingOrdersCustomer]);

  const productMap = useMemo(() => new Map(products.map(p => [p.id, p])), [products]);

  const { openOrdersByCustomerId, allOrdersByCustomerId, customerStatsById } = useMemo(() => {
    const openByNormTel = new Map<string, Order[]>();
    const openByRawTel = new Map<string, Order[]>();
    const openByName = new Map<string, Order[]>();
    const allByNormTel = new Map<string, Order[]>();
    const allByRawTel = new Map<string, Order[]>();
    const allByName = new Map<string, Order[]>();
    const historyByNormTel = new Map<string, Order[]>();
    const historyByRawTel = new Map<string, Order[]>();
    const historyByName = new Map<string, Order[]>();

    orders.forEach(o => {
      const normTel = normalizePhoneForWhatsApp(o.clienteTelefone || '');
      const rawTel = (o.clienteTelefone || '').trim();
      const nameKey = (o.clienteNome || '').trim().toLowerCase();

      if (normTel) {
        const list = historyByNormTel.get(normTel) || [];
        list.push(o);
        historyByNormTel.set(normTel, list);
      }
      if (rawTel) {
        const list = historyByRawTel.get(rawTel) || [];
        list.push(o);
        historyByRawTel.set(rawTel, list);
      }
      if (nameKey) {
        const list = historyByName.get(nameKey) || [];
        list.push(o);
        historyByName.set(nameKey, list);
      }

      if (o.status === 'CANCELADO') return;

      if (normTel) {
        const list = allByNormTel.get(normTel) || [];
        list.push(o);
        allByNormTel.set(normTel, list);
      }
      if (rawTel) {
        const list = allByRawTel.get(rawTel) || [];
        list.push(o);
        allByRawTel.set(rawTel, list);
      }
      if (nameKey) {
        const list = allByName.get(nameKey) || [];
        list.push(o);
        allByName.set(nameKey, list);
      }

      if (o.status !== 'ENTREGUE') {
        if (normTel) {
          const list = openByNormTel.get(normTel) || [];
          list.push(o);
          openByNormTel.set(normTel, list);
        }
        if (rawTel) {
          const list = openByRawTel.get(rawTel) || [];
          list.push(o);
          openByRawTel.set(rawTel, list);
        }
        if (nameKey) {
          const list = openByName.get(nameKey) || [];
          list.push(o);
          openByName.set(nameKey, list);
        }
      }
    });

    const openResult = new Map<string, Order[]>();
    const allHistoryResult = new Map<string, Order[]>();
    const statsResult = new Map<string, { orderCount: number; totalRevenue: number; lastOrderTs: number; pendingBalance: number }>();
    customers.forEach(c => {
      const normTel = normalizePhoneForWhatsApp(c.telefone || '');
      const rawTel = (c.telefone || '').trim();
      const nameKey = (c.nome || '').trim().toLowerCase();

      const matchedOpen =
        (normTel && openByNormTel.get(normTel)) ||
        (rawTel && openByRawTel.get(rawTel)) ||
        (nameKey && openByName.get(nameKey)) ||
        [];

      const sorted = [...matchedOpen].sort(
        (a, b) =>
          new Date(a.dataHoraEntrega || a.dataPedido).getTime() -
          new Date(b.dataHoraEntrega || b.dataPedido).getTime()
      );
      openResult.set(c.id, sorted);

      const matchedHistoryRaw =
        (normTel && historyByNormTel.get(normTel)) ||
        (rawTel && historyByRawTel.get(rawTel)) ||
        (nameKey && historyByName.get(nameKey)) ||
        [];
      const seenOrderIds = new Set<string>();
      const matchedHistory = matchedHistoryRaw
        .filter(o => {
          if (seenOrderIds.has(o.id)) return false;
          seenOrderIds.add(o.id);
          return true;
        })
        .sort((a, b) => {
          const ta = new Date(a.dataPedido || a.dataHoraEntrega).getTime() || 0;
          const tb = new Date(b.dataPedido || b.dataHoraEntrega).getTime() || 0;
          if (tb !== ta) return tb - ta;
          return (b.numeroPedido || '').localeCompare(a.numeroPedido || '', 'pt-BR');
        });
      allHistoryResult.set(c.id, matchedHistory);

      const matchedAll =
        (normTel && allByNormTel.get(normTel)) ||
        (rawTel && allByRawTel.get(rawTel)) ||
        (nameKey && allByName.get(nameKey)) ||
        [];
      let totalRevenue = 0;
      let lastOrderTs = 0;
      let pendingBalance = 0;
      for (const o of matchedAll) {
        totalRevenue += Number(o.valorTotal) || 0;
        pendingBalance += getOrderRemainingAmount(o);
        const ts = new Date(o.dataPedido || o.dataHoraEntrega).getTime();
        if (Number.isFinite(ts) && ts > lastOrderTs) lastOrderTs = ts;
      }
      statsResult.set(c.id, {
        orderCount: matchedAll.length,
        totalRevenue,
        lastOrderTs,
        pendingBalance: Number(pendingBalance.toFixed(2)),
      });
    });

    return { openOrdersByCustomerId: openResult, allOrdersByCustomerId: allHistoryResult, customerStatsById: statsResult };
  }, [customers, orders]);

  const getOpenOrders = (customer: Customer): Order[] => {
    return openOrdersByCustomerId.get(customer.id) || [];
  };

  const getOpenOrdersCount = (customer: Customer) => {
    return getOpenOrders(customer).length;
  };

  const getEarliestDeliveryTs = (customer: Customer) => {
    const list = getOpenOrders(customer);
    if (list.length === 0) return Number.MAX_SAFE_INTEGER;
    return new Date(list[0].dataHoraEntrega || list[0].dataPedido).getTime();
  };

  const filtered = useMemo(() => {
    const normalizedSearch = normalizeSearchText(searchTerm).trim();
    return customers
      .filter(c => {
        const matchSearch =
          !normalizedSearch ||
          normalizeSearchText(c.nome).includes(normalizedSearch) ||
          c.telefone.includes(searchTerm) ||
          (c.cep || '').includes(searchTerm) ||
          normalizeSearchText(c.endereco).includes(normalizedSearch);
        if (!matchSearch) return false;
        const openCount = getOpenOrdersCount(c);
        const totalCount = customerStatsById.get(c.id)?.orderCount || 0;
        const pendingBalance = customerStatsById.get(c.id)?.pendingBalance || 0;
        if (openOrdersFilter === 'COM_ABERTOS' && openCount === 0) return false;
        if (openOrdersFilter === 'COM_SALDO' && pendingBalance <= 0) return false;
        if (openOrdersFilter === 'SEM_ABERTOS' && openCount > 0) return false;
        if (openOrdersFilter === 'RECORRENTES' && totalCount < 2) return false;
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'PROXIMA_ENTREGA') {
          const da = getEarliestDeliveryTs(a);
          const db = getEarliestDeliveryTs(b);
          if (da !== db) return da - db;
          return a.nome.localeCompare(b.nome, 'pt-BR');
        }
        if (sortBy === 'ABERTOS_DESC' || sortBy === 'ABERTOS_ASC') {
          const diff =
            sortBy === 'ABERTOS_DESC'
              ? getOpenOrdersCount(b) - getOpenOrdersCount(a)
              : getOpenOrdersCount(a) - getOpenOrdersCount(b);
          if (diff !== 0) return diff;
          return a.nome.localeCompare(b.nome, 'pt-BR');
        }
        if (sortBy === 'FATURAMENTO_DESC') {
          const revA = customerStatsById.get(a.id)?.totalRevenue || 0;
          const revB = customerStatsById.get(b.id)?.totalRevenue || 0;
          if (revB !== revA) return revB - revA;
          return a.nome.localeCompare(b.nome, 'pt-BR');
        }
        if (sortBy === 'ULTIMO_PEDIDO_DESC') {
          const tsA = customerStatsById.get(a.id)?.lastOrderTs || 0;
          const tsB = customerStatsById.get(b.id)?.lastOrderTs || 0;
          if (tsB !== tsA) return tsB - tsA;
          return a.nome.localeCompare(b.nome, 'pt-BR');
        }
        if (sortBy === 'NOME_DESC') {
          return b.nome.localeCompare(a.nome, 'pt-BR');
        }
        if (sortBy === 'TELEFONE_ASC' || sortBy === 'TELEFONE_DESC') {
          return sortBy === 'TELEFONE_ASC'
            ? (a.telefone || '').localeCompare(b.telefone || '', 'pt-BR')
            : (b.telefone || '').localeCompare(a.telefone || '', 'pt-BR');
        }
        if (sortBy === 'ENDERECO_ASC' || sortBy === 'ENDERECO_DESC') {
          return sortBy === 'ENDERECO_ASC'
            ? (a.endereco || '').localeCompare(b.endereco || '', 'pt-BR')
            : (b.endereco || '').localeCompare(a.endereco || '', 'pt-BR');
        }
        return a.nome.localeCompare(b.nome, 'pt-BR');
      });
  }, [customers, searchTerm, openOrdersFilter, sortBy, openOrdersByCustomerId, customerStatsById]);

  const groupedCustomers = useMemo(() => {
    if (groupBy === 'NENHUM') {
      return [{ label: 'Todos os Clientes', items: filtered }];
    }
    const map = new Map<string, Customer[]>();
    for (const c of filtered) {
      let key = '';
      if (groupBy === 'PENDENCIA') {
        key = getOpenOrdersCount(c) > 0 ? 'Com Pedidos em Aberto' : 'Sem Pedidos em Aberto';
      } else if (groupBy === 'REGIAO') {
        key = extractNeighborhoodFromAddress(c.endereco) || 'Região Não Informada';
      } else {
        key = (c.nome.trim().charAt(0) || '#').toUpperCase();
      }
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(c);
    }
    return Array.from(map.entries())
      .map(([label, items]) => ({ label, items }))
      .sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'));
  }, [filtered, groupBy, openOrdersByCustomerId]);

  const visibleColumnCount = 6;
  const hasActiveFilters = openOrdersFilter !== 'TODOS' || searchTerm.trim() !== '';
  const handleResetFilters = () => {
    setOpenOrdersFilter('TODOS');
    setSearchTerm('');
  };

  const handleOpenNew = () => {
    setEditingCustomer({
      nome: '',
      telefone: '',
      cep: '',
      endereco: '',
      detalheEntrega: '',
      observacoes: '',
      aceitaCampanhasWhatsapp: false,
      datasEspeciais: [],
      tags: [],
      preferencias: '',
    });
    setBirthdayInput('');
    setTagsInput('');
    setNewSpecialLabel('');
    setNewSpecialMesDia('');
    setCepMessage(null);
    setAddressCandidates([]);
    setIsModalOpen(true);
  };

  const handleOpenNewFromChat = (prefill: {
    nome?: string;
    telefone?: string;
    observacoes?: string;
  }) => {
    const rawPhone = String(prefill.telefone || '').trim();
    const formattedPhone = formatPhoneBR(rawPhone) || rawPhone;
    const rawName = String(prefill.nome || '').trim();
    const cleanName =
      rawName && !/^\+?[\d\s()-]{6,}$/.test(rawName) ? rawName : '';

    setEditingCustomer({
      nome: cleanName,
      telefone: formattedPhone,
      cep: '',
      endereco: '',
      detalheEntrega: '',
      observacoes: prefill.observacoes || '',
      aceitaCampanhasWhatsapp: false,
      datasEspeciais: [],
      tags: [],
      preferencias: '',
    });
    setBirthdayInput('');
    setTagsInput('');
    setNewSpecialLabel('');
    setNewSpecialMesDia('');
    setCepMessage(null);
    setAddressCandidates([]);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (customer: Customer) => {
    setEditingCustomer({ ...customer });
    setBirthdayInput(formatBirthdayDisplayBR(customer.dataNascimento));
    setTagsInput((customer.tags || []).join(', '));
    setNewSpecialLabel('');
    setNewSpecialMesDia('');
    setCepMessage(null);
    setAddressCandidates([]);
    setIsModalOpen(true);
  };

  const lastConsumedCustomerEditNonceRef = useRef<number | null>(null);
  useEffect(() => {
    if (!requestedCustomerEdit) return;
    if (lastConsumedCustomerEditNonceRef.current === requestedCustomerEdit.nonce) return;
    lastConsumedCustomerEditNonceRef.current = requestedCustomerEdit.nonce;

    setActiveSection('BASE');

    const reqDigits = (requestedCustomerEdit.telefone || '').replace(/\D/g, '');
    const reqNameNorm = normalizeSearchText(requestedCustomerEdit.nome || '').trim();

    let matched: Customer | undefined;
    if (reqDigits.length >= 8) {
      matched = customers.find(c => {
        const cDigits = (c.telefone || '').replace(/\D/g, '');
        if (cDigits.length < 8) return false;
        if (cDigits === reqDigits) return true;
        const tailLen = Math.min(11, Math.min(cDigits.length, reqDigits.length));
        return tailLen >= 10 && cDigits.slice(-tailLen) === reqDigits.slice(-tailLen);
      });
    }
    if (!matched && reqNameNorm) {
      matched = customers.find(c => normalizeSearchText(c.nome || '').trim() === reqNameNorm);
    }

    if (matched) {
      handleOpenEdit(matched);
    } else {
      setEditingCustomer({
        nome: requestedCustomerEdit.nome,
        telefone: requestedCustomerEdit.telefone,
        cep: '',
        endereco: requestedCustomerEdit.endereco || '',
        detalheEntrega: requestedCustomerEdit.detalheEntrega || '',
        observacoes: '',
        aceitaCampanhasWhatsapp: false,
        datasEspeciais: [],
        tags: [],
        preferencias: '',
      });
      setBirthdayInput('');
      setTagsInput('');
      setNewSpecialLabel('');
      setNewSpecialMesDia('');
      setCepMessage(null);
      setAddressCandidates([]);
      setIsModalOpen(true);
    }

    onConsumeCustomerEditRequest?.();
  }, [requestedCustomerEdit, customers, onConsumeCustomerEditRequest]);

  const handleLookupCustomerCep = async (cepValue?: string) => {
    const raw = cepValue !== undefined ? cepValue : editingCustomer.cep || '';
    const digits = raw.replace(/\D/g, '');
    if (digits.length !== 8) {
      setCepMessage('Digite um CEP válido com 8 dígitos.');
      return;
    }
    setCepLoading(true);
    setCepMessage(null);
    setAddressCandidates([]);
    const result = await lookupByCep(digits);
    setCepLoading(false);

    if (!result) {
      setCepMessage('CEP não encontrado. Você também pode buscar pelo nome da rua abaixo.');
      return;
    }

    const { numberPart } = extractStreetAndNumber(editingCustomer.endereco || '');
    const formattedAddr = buildFormattedAddressFromCep({
      logradouro: result.logradouro,
      bairro: result.bairro,
      localidade: result.localidade,
      uf: result.uf,
      existingNumberOrComplement: numberPart
    });

    setEditingCustomer(prev => ({
      ...prev,
      cep: result.cep,
      endereco: formattedAddr || prev.endereco
    }));
    setCepMessage(`Endereço localizado: ${result.logradouro}, ${result.bairro} (${result.localidade}/${result.uf})`);
  };

  const handleFindCepFromCustomerAddress = async () => {
    const rawAddr = editingCustomer.endereco || '';
    const { street } = extractStreetAndNumber(rawAddr);
    if (!street || street.trim().length < 3) {
      setCepMessage('Digite pelo menos o nome da rua/avenida no campo Endereço para descobrir o CEP.');
      return;
    }
    setCepLoading(true);
    setCepMessage(null);
    const results = await searchCepByAddress('BA', 'Salvador', street);
    setCepLoading(false);

    if (results.length === 0) {
      setCepMessage('Nenhum CEP encontrado para este logradouro em Salvador/BA.');
      setAddressCandidates([]);
      return;
    }

    if (results.length === 1) {
      const r = results[0];
      const { numberPart } = extractStreetAndNumber(rawAddr);
      setEditingCustomer(prev => ({
        ...prev,
        cep: r.cep,
        endereco: buildFormattedAddressFromCep({
          logradouro: r.logradouro,
          bairro: r.bairro,
          localidade: r.localidade,
          uf: r.uf,
          existingNumberOrComplement: numberPart
        })
      }));
      setAddressCandidates([]);
      setCepMessage(`CEP ${r.cep} aplicado automaticamente!`);
    } else {
      setAddressCandidates(results);
      setCepMessage(`Encontrados ${results.length} CEPs para "${street}". Selecione o trecho correto:`);
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCustomer.nome?.trim() || !editingCustomer.telefone?.trim()) {
      alert('Preencha Nome e Telefone do cliente.');
      return;
    }

    const parsedBirthday = crmAllowed
      ? parseBirthdayDdMmToDate(birthdayInput)
      : editingCustomer.dataNascimento;
    const parsedTags = crmAllowed
      ? tagsInput
          .split(',')
          .map(t => t.trim())
          .filter(Boolean)
      : editingCustomer.tags;

    onSaveCustomer({
      ...editingCustomer,
      id: editingCustomer.id || `cli-${Date.now()}`,
      nome: editingCustomer.nome.trim(),
      telefone: editingCustomer.telefone.trim(),
      cep: editingCustomer.cep ? formatCep(editingCustomer.cep) : undefined,
      endereco: editingCustomer.endereco?.trim() || '',
      detalheEntrega: editingCustomer.detalheEntrega?.trim() || undefined,
      observacoes: editingCustomer.observacoes?.trim() || undefined,
      createdAt: editingCustomer.createdAt || new Date().toISOString(),
      dataNascimento: parsedBirthday,
      datasEspeciais: editingCustomer.datasEspeciais,
      tags: parsedTags,
      preferencias: editingCustomer.preferencias?.trim() || undefined,
      aceitaCampanhasWhatsapp: Boolean(editingCustomer.aceitaCampanhasWhatsapp),
    });
    setIsModalOpen(false);
  };

  const effectiveUserProfile: UserProfile = userProfile || {
    email: '',
    nome: 'Equipe',
    avatarUrl: '',
    role: 'ATENDIMENTO',
    unidadePadraoId: units[0]?.id || '',
    autenticadoGoogle: false,
    crmHabilitado: true,
  };

  const leadCountByStage = useMemo(() => {
    const map = new Map<string, number>();
    for (const l of crmLeads) {
      if (l.etapa === FIXED_STAGE_WON || l.etapa === FIXED_STAGE_LOST) continue;
      map.set(l.etapa, (map.get(l.etapa) || 0) + 1);
    }
    return map;
  }, [crmLeads]);

  const activeBadgeText = useMemo(() => {
    if (!crmAllowed || activeSection === 'BASE') {
      const filterLabels: Record<string, string> = {
        TODOS: 'Todos',
        COM_ABERTOS: 'Com Pedidos Abertos',
        COM_SALDO: 'Com Saldo a Pagar',
        SEM_ABERTOS: 'Sem Pedidos Abertos',
        RECORRENTES: 'Recorrentes (2+ pedidos)',
      };
      const parts = [filterLabels[openOrdersFilter] || openOrdersFilter];
      if (searchTerm.trim()) {
        parts.push(`Busca: "${searchTerm.trim()}"`);
      }
      return `${filtered.length} clientes • ${parts.join(' • ')}`;
    }
    if (activeSection === 'PROSPECCAO') {
      const pending = crmProspects.filter(p => p.status === 'NAO_CONTATADO').length;
      return `${pending} pendentes • ${crmProspects.length} prospects`;
    }
    if (activeSection === 'KANBAN') {
      const m = computeKanbanMetrics(crmLeads, crmStages);
      return `${m.openCount} em negociação • R$ ${formatCurrencyBR(m.openValue)}`;
    }
    if (activeSection === 'REGUAS') {
      const allowedUnitIds =
        effectiveUserProfile.role === 'ADMIN'
          ? units.map(u => u.id)
          : Array.isArray(effectiveUserProfile.unidadesPermitidas) && effectiveUserProfile.unidadesPermitidas.length > 0
          ? effectiveUserProfile.unidadesPermitidas
          : units.map(u => u.id);
      const q = buildPlaybookQueue({
        customers,
        orders,
        interactions: crmInteractions,
        reguasConfig: crmReguasConfig,
        financialRecords,
        financialChannels,
        allowedUnitIds,
        activeUnitId,
      });
      const ready = q.filter(i => i.eligibility === 'READY').length;
      const activeTotal = q.filter(i => i.eligibility !== 'OPTED_OUT').length;
      return `${ready} prontos • ${activeTotal} na fila`;
    }
    if (activeSection === 'CHAT') {
      return `${whatsappConversations.length} conversa(s)${
        totalUnreadWhatsApp > 0 ? ` • ${totalUnreadWhatsApp} não lida(s)` : ''
      }`;
    }
    const attr = computeClosedLoopAttribution({
      interactions: crmInteractions,
      orders,
      customers,
      reguasConfig: crmReguasConfig,
      financialRecords,
      financialChannels,
      activeUnitId,
    });
    return `${attr.totalPedidos} pedidos • R$ ${formatCurrencyBR(attr.totalVendas)}`;
  }, [
    crmAllowed,
    activeSection,
    openOrdersFilter,
    searchTerm,
    filtered.length,
    crmProspects,
    crmLeads,
    crmStages,
    effectiveUserProfile,
    units,
    customers,
    orders,
    crmInteractions,
    crmReguasConfig,
    financialRecords,
    financialChannels,
    activeUnitId,
    whatsappConversations.length,
    totalUnreadWhatsApp,
  ]);

  const renderCustomerOrdersHistory = (customer: Customer, mode: 'TABLE' | 'CARDS') => {
    const customerOrders = allOrdersByCustomerId.get(customer.id) || [];
    const activeOrdersTotal = customerOrders
      .filter(o => o.status !== 'CANCELADO')
      .reduce((sum, o) => sum + (Number(o.valorTotal) || 0), 0);
    const activeRemainingTotal = customerOrders
      .filter(o => o.status !== 'CANCELADO')
      .reduce((sum, o) => sum + getOrderRemainingAmount(o), 0);

    return (
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-full min-w-0 bg-emerald-50/70 border border-emerald-200/80 rounded-lg p-2.5 sm:p-3 space-y-2 print:hidden"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-mono font-bold uppercase tracking-wider text-emerald-950">
              <ShoppingBag className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
              <span>Pedidos ({customerOrders.length})</span>
            </span>
            {customerOrders.length > 0 && (
              <span className="text-[11px] font-mono font-semibold text-emerald-800 bg-white/80 border border-emerald-200 px-2 py-0.5 rounded-full">
                Total ativo: R$ {formatCurrencyBR(activeOrdersTotal)}
              </span>
            )}
            {activeRemainingTotal > 0 && (
              <span className="text-[11px] font-mono font-semibold text-rose-700 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded-full">
                Saldo a pagar: R$ {formatCurrencyBR(activeRemainingTotal)}
              </span>
            )}
          </div>
          {customerOrders.length > 0 && onOpenCustomerOrdersInPedidos && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenCustomerOrdersInPedidos(customer);
              }}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800 hover:text-emerald-950 hover:underline cursor-pointer"
            >
              <ExternalLink className="w-3 h-3" />
              <span>Ver em Pedidos</span>
            </button>
          )}
        </div>

        {customerOrders.length === 0 ? (
          <p className="text-xs text-slate-500 italic py-1">
            Nenhum pedido registrado para este cliente.
          </p>
        ) : mode === 'TABLE' ? (
          <div className="overflow-x-auto max-w-full bg-white rounded-lg border border-emerald-200/80">
            <table className="w-full text-left border-collapse text-[11px]">
              <thead className="bg-emerald-50/90 border-b border-emerald-200/80 text-[10px] font-mono uppercase tracking-wider text-slate-600">
                <tr>
                  <th className="py-2 px-2.5 font-semibold">Pedido</th>
                  <th className="py-2 px-2.5 font-semibold">Data do Pedido</th>
                  <th className="py-2 px-2.5 font-semibold">Data da Entrega</th>
                  <th className="py-2 px-2.5 font-semibold text-center">Status</th>
                  <th className="py-2 px-2.5 font-semibold text-center">Qtd. Itens</th>
                  <th className="py-2 px-2.5 font-semibold text-right">Valor Total</th>
                  <th className="py-2 px-2.5 font-semibold text-right">Saldo a Pagar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {customerOrders.map(order => {
                  const totalQty = order.itens.reduce(
                    (sum, item) => sum + (Number(item.quantidade) || 0),
                    0
                  );
                  const remainingAmount =
                    order.status === 'CANCELADO' ? 0 : getOrderRemainingAmount(order);
                  const deliveryLabel = formatDeliveryTimeRange(
                    order.dataHoraEntrega,
                    order.dataHoraEntregaFim,
                    {
                      tipoEntrega: order.tipoEntrega,
                      turnoEntrega: order.tipoEntrega === 'DELIVERY' ? order.turnoEntrega : undefined,
                    }
                  );
                  return (
                    <tr
                      key={order.id}
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenOrderInPedidos?.(order);
                      }}
                      className={`transition-colors ${
                        onOpenOrderInPedidos
                          ? 'hover:bg-emerald-50/40 cursor-pointer'
                          : 'hover:bg-slate-50/60'
                      }`}
                    >
                      <td className="py-2 px-2.5 font-mono font-bold text-slate-900 whitespace-nowrap">
                        {order.numeroPedido}
                      </td>
                      <td className="py-2 px-2.5 font-mono text-slate-600 whitespace-nowrap">
                        {formatOrderDateTimeBR(order.dataPedido)}
                      </td>
                      <td className="py-2 px-2.5 font-mono text-slate-700 whitespace-nowrap">
                        {deliveryLabel || '—'}
                      </td>
                      <td className="py-2 px-2.5 text-center whitespace-nowrap">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold border ${ORDER_STATUS_BADGES[order.status]}`}
                        >
                          {ORDER_STATUS_LABELS[order.status]}
                        </span>
                      </td>
                      <td className="py-2 px-2.5 text-center font-mono font-semibold text-slate-700 whitespace-nowrap">
                        {totalQty} un.
                      </td>
                      <td className="py-2 px-2.5 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                        R$ {formatCurrencyBR(order.valorTotal)}
                      </td>
                      <td
                        className={`py-2 px-2.5 text-right font-mono whitespace-nowrap ${
                          order.status === 'CANCELADO'
                            ? 'text-slate-400'
                            : remainingAmount > 0
                            ? 'font-bold text-rose-700'
                            : 'font-semibold text-emerald-700'
                        }`}
                      >
                        R$ {formatCurrencyBR(remainingAmount)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="space-y-2 max-h-72 overflow-y-auto pr-0.5">
            {customerOrders.map(order => {
              const totalQty = order.itens.reduce(
                (sum, item) => sum + (Number(item.quantidade) || 0),
                0
              );
              const remainingAmount =
                order.status === 'CANCELADO' ? 0 : getOrderRemainingAmount(order);
              const deliveryLabel = formatDeliveryTimeRange(
                order.dataHoraEntrega,
                order.dataHoraEntregaFim,
                {
                  tipoEntrega: order.tipoEntrega,
                  turnoEntrega: order.tipoEntrega === 'DELIVERY' ? order.turnoEntrega : undefined,
                }
              );
              return (
                <div
                  key={order.id}
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenOrderInPedidos?.(order);
                  }}
                  className={`bg-white border border-emerald-200/70 rounded-lg p-2 space-y-1 text-[11px] min-w-0 ${
                    onOpenOrderInPedidos ? 'hover:border-emerald-400 cursor-pointer' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-slate-900 truncate">
                      {order.numeroPedido}
                    </span>
                    <span
                      className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${ORDER_STATUS_BADGES[order.status]}`}
                    >
                      {ORDER_STATUS_LABELS[order.status]}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-[10.5px] text-slate-600 font-mono">
                    <span>Pedido: {formatOrderDateTimeBR(order.dataPedido)}</span>
                    <span>Entrega: {deliveryLabel || '—'}</span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 pt-0.5 border-t border-slate-100 text-[11px] font-mono">
                    <span className="text-slate-700 font-semibold">{totalQty} un.</span>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-900">
                        R$ {formatCurrencyBR(order.valorTotal)}
                      </span>
                      <span
                        className={
                          order.status === 'CANCELADO'
                            ? 'text-slate-400'
                            : remainingAmount > 0
                            ? 'font-bold text-rose-700'
                            : 'font-semibold text-emerald-700'
                        }
                      >
                        A pagar: R$ {formatCurrencyBR(remainingAmount)}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  const { ref: topToolbarRef, isCompact: isTopToolbarCompact } =
    useCompactToolbar<HTMLDivElement>({
      deps: [
        activeSection,
        crmAllowed,
        totalUnreadWhatsApp > 0,
        viewMode,
        prospeccaoViewMode,
        kanbanViewMode,
        reguasViewMode,
      ],
    });

  return (
    <div className="flex-1 min-w-0 w-full flex flex-col h-full bg-[#f8f9ff] overflow-hidden">
      {/* Header */}
      <div
        ref={topToolbarRef}
        data-toolbar-compact={isTopToolbarCompact ? 'true' : 'false'}
        className="shrink-0 min-w-0 flex flex-col md:flex-row md:flex-wrap md:items-center md:justify-between md:bg-white md:border-b md:border-[#e2e8f0] md:px-4 lg:px-6 md:py-3 md:gap-x-3 md:gap-y-2 print:hidden"
      >
        <div
          data-toolbar-overflow
          className="bg-white border-b border-[#e2e8f0] px-3 py-2.5 md:p-0 md:bg-transparent md:border-b-0 flex flex-nowrap items-center justify-between md:justify-start gap-2 sm:gap-3 min-w-0 max-w-full overflow-x-auto"
        >
          <h1 className="text-lg sm:text-xl font-bold text-[#0f172a] font-sans flex items-center gap-2 min-w-0 shrink-0">
            <span>Clientes</span>
            <span
              className="text-xs font-mono font-semibold px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-800 max-w-[95px] sm:max-w-[150px] xl:max-w-[220px] truncate"
              title={activeBadgeText}
            >
              {activeBadgeText}
            </span>
          </h1>

          {crmAllowed && (
            <div
              role="tablist"
              aria-label="Seções de Clientes e CRM"
              className="inline-flex h-8 items-center rounded-lg bg-slate-100 p-0.5 border border-slate-200 gap-0.5 shrink-0"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeSection === 'BASE'}
                title="Base de Clientes"
                aria-label="Base de Clientes"
                onClick={() => setActiveSection('BASE')}
                className={`toolbar-tab-btn h-full px-2 xl:px-2.5 rounded-md text-xs font-bold flex items-center justify-center gap-1 xl:gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                  activeSection === 'BASE' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Users className="w-3.5 h-3.5 shrink-0 text-sky-600" />
                <span className="hidden sm:inline toolbar-btn-label">Base</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeSection === 'PROSPECCAO'}
                title="Prospecção Ativa (.xlsx / Cadência)"
                aria-label="Prospecção"
                onClick={() => setActiveSection('PROSPECCAO')}
                className={`toolbar-tab-btn h-full px-2 xl:px-2.5 rounded-md text-xs font-bold flex items-center justify-center gap-1 xl:gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                  activeSection === 'PROSPECCAO' ? 'bg-white text-teal-800 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Send className="w-3.5 h-3.5 shrink-0 text-teal-600" />
                <span className="hidden sm:inline toolbar-btn-label">Prospecção</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeSection === 'KANBAN'}
                title="Funil"
                aria-label="Funil"
                onClick={() => setActiveSection('KANBAN')}
                className={`toolbar-tab-btn h-full px-2 xl:px-2.5 rounded-md text-xs font-bold flex items-center justify-center gap-1 xl:gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                  activeSection === 'KANBAN' ? 'bg-white text-amber-800 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Kanban className="w-3.5 h-3.5 shrink-0 text-amber-600" />
                <span className="hidden sm:inline toolbar-btn-label">Funil</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeSection === 'REGUAS'}
                title="Pós-venda & Retenção"
                aria-label="Pós-venda"
                onClick={() => setActiveSection('REGUAS')}
                className={`toolbar-tab-btn h-full px-2 xl:px-2.5 rounded-md text-xs font-bold flex items-center justify-center gap-1 xl:gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                  activeSection === 'REGUAS' ? 'bg-white text-emerald-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <MessageSquare className="w-3.5 h-3.5 shrink-0 text-emerald-600" />
                <span className="hidden sm:inline toolbar-btn-label">Pós-venda</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeSection === 'CHAT'}
                title="Chat WhatsApp (API Oficial Meta)"
                aria-label="Chat"
                onClick={() => setActiveSection('CHAT')}
                className={`toolbar-tab-btn h-full px-2 xl:px-2.5 rounded-md text-xs font-bold flex items-center justify-center gap-1 xl:gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                  activeSection === 'CHAT'
                    ? 'bg-white text-emerald-800 border border-emerald-500 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <MessageCircle className="w-3.5 h-3.5 shrink-0 text-emerald-600" />
                <span className="hidden sm:inline toolbar-btn-label">Chat</span>
                {totalUnreadWhatsApp > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-600 text-white leading-none">
                    {totalUnreadWhatsApp}
                  </span>
                )}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeSection === 'ROI'}
                title="Resultados & Retenção"
                aria-label="Resultados"
                onClick={() => setActiveSection('ROI')}
                className={`toolbar-tab-btn h-full px-2 xl:px-2.5 rounded-md text-xs font-bold flex items-center justify-center gap-1 xl:gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                  activeSection === 'ROI' ? 'bg-white text-purple-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <BarChart3 className="w-3.5 h-3.5 shrink-0 text-purple-600" />
                <span className="hidden sm:inline toolbar-btn-label">Resultados</span>
              </button>
            </div>
          )}
        </div>

        <div data-toolbar-group className="bg-white border-b border-[#e2e8f0] px-3 py-2 md:p-0 md:bg-transparent md:border-b-0 flex flex-wrap items-center justify-end gap-2 md:ml-auto min-w-0 shrink-0">

          {activeSection === 'BASE' && (
            <ViewModeToggle
              value={viewMode}
              onChange={m => setViewMode(m === 'TABLE' ? 'TABLE' : 'CARDS')}
            />
          )}

          {crmAllowed && activeSection === 'PROSPECCAO' && (
            <ViewModeToggle
              showKanban
              ariaLabel="Modo de visualização Prospecção"
              value={prospeccaoViewMode === 'BOARD' ? 'KANBAN' : prospeccaoViewMode}
              onChange={m => setProspeccaoViewMode(m === 'KANBAN' ? 'BOARD' : m)}
            />
          )}

          {crmAllowed && activeSection === 'KANBAN' && (
            <ViewModeToggle
              showKanban
              ariaLabel="Modo de visualização Funil"
              value={kanbanViewMode === 'BOARD' ? 'KANBAN' : kanbanViewMode}
              onChange={m => setKanbanViewMode(m === 'KANBAN' ? 'BOARD' : m)}
            />
          )}

          {crmAllowed && activeSection === 'REGUAS' && (
            <ViewModeToggle
              showKanban
              ariaLabel="Modo de visualização Pós-venda"
              value={reguasViewMode === 'BOARD' ? 'KANBAN' : reguasViewMode}
              onChange={m => setReguasViewMode(m === 'KANBAN' ? 'BOARD' : m)}
            />
          )}

          {activeSection === 'BASE' && (
            <button
              type="button"
              onClick={() => setIsReportModalOpen(true)}
              title="Exportar Relatório de Clientes (PDF / XLSX)"
              aria-label="Exportar Relatório de Clientes (PDF / XLSX)"
              className="flex items-center justify-center h-8 w-8 p-0 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors shadow-xs cursor-pointer"
            >
              <Download className="w-4 h-4 text-slate-500" />
            </button>
          )}

          {(activeSection === 'BASE' || (crmAllowed && activeSection === 'PROSPECCAO')) && (
            <button
              onClick={handleOpenNew}
              title="Novo Cliente"
              aria-label="Novo Cliente"
              className="flex items-center justify-center h-8 w-8 p-0 text-xs font-bold text-white bg-brand-600 hover:bg-brand-700 rounded-lg transition-all shadow-sm cursor-pointer"
            >
              <Plus className="w-4 h-4" />
            </button>
          )}

          {crmAllowed && activeSection === 'KANBAN' && (
            <button
              type="button"
              onClick={() => setKanbanCreateSignal(s => s + 1)}
              title="Nova Oportunidade"
              aria-label="Nova Oportunidade"
              className="flex items-center justify-center h-8 w-8 p-0 text-xs font-bold text-white bg-brand-600 hover:bg-brand-700 rounded-lg transition-all shadow-sm cursor-pointer"
            >
              <Plus className="w-4 h-4" />
            </button>
          )}

          {crmAllowed && activeSection === 'PROSPECCAO' && (
            <button
              type="button"
              onClick={() => setIsImportProspectsOpen(true)}
              title="Importar planilha .xlsx com Nome e WhatsApp"
              aria-label="Importar planilha .xlsx"
              className="flex items-center justify-center h-8 w-8 p-0 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors shadow-xs cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4" />
            </button>
          )}

          {crmAllowed && activeSection === 'CHAT' && onRefreshWhatsAppConversations && (
            <button
              type="button"
              disabled={refreshingChatConversations}
              onClick={() => void handleRefreshChatConversations()}
              title="Atualizar conversas e mensagens"
              aria-label="Atualizar conversas e mensagens"
              className="flex items-center justify-center h-8 w-8 p-0 text-xs font-semibold text-emerald-700 bg-white border border-emerald-300 rounded-lg hover:bg-emerald-50 transition-colors shadow-xs cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-4 h-4 ${refreshingChatConversations ? 'animate-spin' : ''}`} />
            </button>
          )}

          {crmAllowed && canConfigCrm && (
            <button
              type="button"
              onClick={() => {
                setCrmConfigInitialTab('PROSPECCAO');
                setIsCrmConfigOpen(true);
              }}
              title="Configurar CRM"
              aria-label="Configurar CRM"
              className="flex items-center justify-center h-8 w-8 p-0 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors shadow-xs cursor-pointer"
            >
              <Settings className="w-4 h-4 text-slate-600" />
            </button>
          )}

          <button
            onClick={() => window.print()}
            title="Imprimir"
            aria-label="Imprimir"
            className="flex items-center justify-center h-8 w-8 p-0 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors shadow-xs cursor-pointer"
          >
            <Printer className="w-4 h-4" />
          </button>
        </div>
      </div>

      {crmAllowed && activeSection === 'PROSPECCAO' ? (
        <CrmProspeccaoTab
          prospects={crmProspects}
          queueItems={crmProspectQueue}
          customers={customers}
          whatsappConversations={whatsappConversations}
          config={crmProspeccaoConfig}
          userProfile={effectiveUserProfile}
          viewMode={prospeccaoViewMode}
          whatsappConfig={crmWhatsAppConfig}
          monthlyMarketingUsed={whatsappChannelMetrics.monthlyMarketingUsed}
          onOpenImportModal={() => setIsImportProspectsOpen(true)}
          onSaveProspect={onSaveCrmProspect || (async () => undefined)}
          onDeleteProspect={onDeleteCrmProspect || (async () => undefined)}
          onBulkDeleteProspects={onBulkDeleteCrmProspects}
          onNormalizeProspects={onBulkUpdateCrmProspectPhones}
          onEnqueueBatch={onEnqueueProspectBatch || (async () => undefined)}
          onUpdateQueueItem={onUpdateProspectQueueItem || (async () => undefined)}
          onBulkUpdateQueueStatus={onBulkUpdateProspectQueueStatus || (async () => undefined)}
          onDeleteQueueItems={onDeleteProspectQueueItems}
          onPromoteToFunnel={onPromoteProspectToLead || (async () => undefined)}
          onRefreshProspectingQueue={onRefreshProspectingQueue}
        />
      ) : crmAllowed && activeSection === 'KANBAN' ? (
        <CrmKanbanTab
          leads={crmLeads}
          stages={crmStages}
          units={units}
          customers={customers}
          orders={orders}
          interactions={crmInteractions}
          whatsappConversations={whatsappConversations}
          userProfile={effectiveUserProfile}
          activeUnitId={activeUnitId}
          viewMode={kanbanViewMode}
          createSignal={kanbanCreateSignal}
          focusLeadRequest={kanbanFocusLeadRequest}
          onConsumeFocusLead={() => setKanbanFocusLeadRequest(null)}
          whatsappConfig={crmWhatsAppConfig}
          onRefreshInteractions={onRefreshCrmInteractions}
          onSaveLead={onSaveCrmLead || (async () => undefined)}
          onDeleteLead={onDeleteCrmLead || (async () => undefined)}
          onSaveInteraction={onSaveCrmInteraction || (async () => undefined)}
          onDeleteInteraction={onDeleteCrmInteraction}
          onVerifyPin={onVerifyPin}
          adminUsers={adminUsers}
          onReturnLeadToProspecting={onReturnLeadToProspecting}
          onConvertLeadToOrder={onConvertLeadToOrder || (() => undefined)}
        />
      ) : crmAllowed && activeSection === 'REGUAS' ? (
        <CrmReguasTab
          customers={customers}
          orders={orders}
          products={products}
          units={units}
          interactions={crmInteractions}
          whatsappConversations={whatsappConversations}
          reguasConfig={crmReguasConfig}
          financialRecords={financialRecords}
          financialChannels={financialChannels}
          userProfile={effectiveUserProfile}
          activeUnitId={activeUnitId}
          viewMode={reguasViewMode}
          whatsappConfig={crmWhatsAppConfig}
          monthlyMarketingUsed={whatsappChannelMetrics.monthlyMarketingUsed}
          onRefreshInteractions={onRefreshCrmInteractions}
          onSaveCustomer={onSaveCustomer}
          onEditCustomer={handleOpenEdit}
          editingCustomerId={isModalOpen ? editingCustomer.id : undefined}
          onSaveInteraction={onSaveCrmInteraction || (async () => undefined)}
        />
      ) : crmAllowed && activeSection === 'CHAT' ? (
        <CrmWhatsAppChatDrawer
          conversations={whatsappConversations}
          units={units}
          customers={customers}
          products={products}
          crmLeads={crmLeads}
          userProfile={effectiveUserProfile}
          activeUnitId={activeUnitId}
          whatsappConfig={crmWhatsAppConfig}
          messageRefreshNonce={whatsappMessageRefreshNonce + chatManualRefreshNonce}
          manualRefreshNonce={chatManualRefreshNonce}
          mode="inline"
          canConfigCrm={canConfigCrm}
          onOpenWhatsAppConfig={() => {
            setCrmConfigInitialTab('CANAL_WHATSAPP');
            setIsCrmConfigOpen(true);
          }}
          onConversationUpdated={onWhatsAppConversationUpdated}
          onRefreshConversations={onRefreshWhatsAppConversations}
          onCreateLeadFromChat={onSaveCrmLead}
          onOpenLeadInFunnel={lead => {
            setKanbanFocusLeadRequest({ leadId: lead.id, nonce: Date.now() });
            setActiveSection('KANBAN');
          }}
          onRegisterCustomerFromChat={handleOpenNewFromChat}
          onImportParsedOrder={onImportParsedOrderFromChat}
        />
      ) : crmAllowed && activeSection === 'ROI' ? (
        <CrmRoiTab
          customers={customers}
          orders={orders}
          interactions={crmInteractions}
          reguasConfig={crmReguasConfig}
          financialRecords={financialRecords}
          financialChannels={financialChannels}
          units={units}
          userProfile={effectiveUserProfile}
          activeUnitId={activeUnitId}
          prospects={crmProspects}
          queueItems={crmProspectQueue}
          leads={crmLeads}
          stages={crmStages}
          whatsappConfig={crmWhatsAppConfig}
          whatsappMetrics={whatsappChannelMetrics}
          onOpenWhatsAppConfig={
            canConfigCrm
              ? () => {
                  setCrmConfigInitialTab('CANAL_WHATSAPP');
                  setIsCrmConfigOpen(true);
                }
              : undefined
          }
        />
      ) : (
      <>

      {/* Search & Filter Bar */}
      <div className="shrink-0 min-w-0 flex flex-col md:flex-row md:flex-wrap md:items-center justify-between md:bg-white/70 md:border-b md:border-[#e2e8f0] md:px-6 md:py-2.5 md:gap-3 print:hidden">
        {viewMode === 'CARDS' ? (
          <div className="bg-white/70 border-b border-[#e2e8f0] px-3 py-2 md:p-0 md:bg-transparent md:border-b-0 flex items-center w-full md:w-auto min-w-0 overflow-hidden">
            <HybridFilterSort
              filterLabel="Pedidos:"
              filterValue={openOrdersFilter}
              onFilterChange={(v) => setOpenOrdersFilter(v as 'TODOS' | 'COM_ABERTOS' | 'COM_SALDO' | 'SEM_ABERTOS' | 'RECORRENTES')}
              filterActive={openOrdersFilter !== 'TODOS'}
              filterOptions={[
                { value: 'TODOS', label: 'Todos' },
                { value: 'COM_ABERTOS', label: 'Com Pedidos Abertos' },
                { value: 'COM_SALDO', label: 'Com Saldo a Pagar' },
                { value: 'SEM_ABERTOS', label: 'Sem Pedidos Abertos' },
                { value: 'RECORRENTES', label: 'Recorrentes (2+ pedidos)' }
              ]}
              sortValue={sortBy}
              onSortChange={(v) => setSortBy(v as typeof sortBy)}
              sortOptions={[
                { value: 'PROXIMA_ENTREGA', label: 'Data/Turno Entrega ↑' },
                { value: 'ABERTOS_DESC', label: 'Mais Pedidos Abertos' },
                { value: 'ABERTOS_ASC', label: 'Menos Pedidos Abertos' },
                { value: 'FATURAMENTO_DESC', label: 'Maior Faturamento' },
                { value: 'ULTIMO_PEDIDO_DESC', label: 'Último Pedido ↓' },
                { value: 'NOME_ASC', label: 'Nome (A-Z)' },
                { value: 'NOME_DESC', label: 'Nome (Z-A)' }
              ]}
              groupValue={groupBy}
              onGroupChange={(v) => setGroupBy(v as 'PENDENCIA' | 'REGIAO' | 'INICIAL' | 'NENHUM')}
              groupOptions={[
                { value: 'PENDENCIA', label: 'Pedidos em Aberto' },
                { value: 'REGIAO', label: 'Bairro / Região' },
                { value: 'INICIAL', label: 'Letra Inicial' },
                { value: 'NENHUM', label: 'Sem Agrupamento' }
              ]}
              hasActiveFilters={hasActiveFilters}
              onResetFilters={handleResetFilters}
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
                onChange={(e) => setGroupBy(e.target.value as 'PENDENCIA' | 'REGIAO' | 'INICIAL' | 'NENHUM')}
                aria-label="Agrupar por"
                className="appearance-none bg-transparent py-1 pr-4 -mr-4 text-xs leading-normal font-bold text-slate-800 focus:outline-none cursor-pointer"
              >
                <option value="PENDENCIA">Pedidos em Aberto</option>
                <option value="REGIAO">Bairro / Região</option>
                <option value="INICIAL">Letra Inicial</option>
                <option value="NENHUM">Sem Agrupamento</option>
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
            </div>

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
            placeholder="Buscar por nome, telefone ou endereço..."
          />
        </div>
      </div>

      {/* Content */}
      <div
        className={
          viewMode === 'TABLE'
            ? 'flex-1 min-h-0 min-w-0 flex flex-col p-3 sm:p-6 overflow-hidden'
            : 'flex-1 min-h-0 min-w-0 overflow-y-auto overflow-x-hidden p-3 sm:p-6'
        }
      >
        {viewMode === 'CARDS' && (
          <div className="space-y-6 print:hidden">
            {filtered.length === 0 ? (
              <div className="py-12 text-center text-slate-400 bg-white rounded-xl border border-slate-200">
                <Users className="w-8 h-8 mx-auto text-slate-300 mb-2" />
                <p>Nenhum cliente encontrado.</p>
              </div>
            ) : (
              groupedCustomers.map(group => {
                const expanded = isGroupExpanded(group.label, groupBy !== 'NENHUM');
                return (
                <div key={group.label} className="space-y-3">
                  {groupBy !== 'NENHUM' && (
                    <button
                      type="button"
                      onClick={() => toggleGroup(group.label)}
                      className="w-full flex items-center justify-between px-3 py-2 bg-emerald-50 hover:bg-emerald-100/80 border border-emerald-200/80 rounded-lg cursor-pointer transition-colors"
                    >
                      <h2 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                        {expanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                        <span>{group.label}</span>
                      </h2>
                      <span className="text-[11px] font-mono font-semibold text-slate-600">
                        {group.items.length} cliente(s)
                      </span>
                    </button>
                  )}
                  {expanded && (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {group.items.map(customer => {
                      const openOrdersCount = getOpenOrdersCount(customer);
                      const pendingBalance = customerStatsById.get(customer.id)?.pendingBalance || 0;
                      const hasPendingBalance = pendingBalance > 0;
                      const isCustomerExpanded = expandedCustomerIds.has(customer.id);
                      const isEditingCard =
                        (isModalOpen && editingCustomer.id === customer.id) ||
                        viewingOrdersCustomer?.id === customer.id;
                      return (
                        <div
                          key={customer.id}
                          onClick={() => handleOpenEdit(customer)}
                          className={`border rounded-xl p-4 shadow-xs flex flex-col justify-between gap-3 min-w-0 overflow-hidden cursor-pointer transition-colors ${
                            isEditingCard
                              ? 'bg-brand-50/70 border-brand-400 ring-2 ring-brand-500 shadow-md'
                              : hasPendingBalance
                              ? 'bg-rose-50 border-rose-300 hover:border-rose-400'
                              : 'bg-white border-[#e2e8f0] hover:border-brand-400'
                          }`}
                        >
                          <div className="space-y-2">
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-start gap-1.5 min-w-0">
                                <button
                                  type="button"
                                  aria-expanded={isCustomerExpanded}
                                  aria-label={
                                    isCustomerExpanded
                                      ? `Ocultar pedidos de ${customer.nome}`
                                      : `Expandir pedidos de ${customer.nome}`
                                  }
                                  title={
                                    isCustomerExpanded
                                      ? 'Ocultar lista de pedidos'
                                      : 'Expandir lista de pedidos'
                                  }
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    toggleCustomerExpanded(customer.id);
                                  }}
                                  className="mt-0.5 p-0.5 rounded hover:bg-slate-200/80 text-slate-500 hover:text-slate-900 transition-colors cursor-pointer shrink-0"
                                >
                                  {isCustomerExpanded ? (
                                    <ChevronDown className="w-4 h-4" />
                                  ) : (
                                    <ChevronRight className="w-4 h-4" />
                                  )}
                                </button>
                                <h3 className="text-sm font-bold text-slate-900 min-w-0 break-words flex items-center gap-1.5 flex-wrap">
                                  <span>{customer.nome}</span>
                                  {hasPendingBalance && (
                                    <span
                                      title={`Saldo a pagar: R$ ${formatCurrencyBR(pendingBalance)}`}
                                      aria-label={`Saldo a pagar: R$ ${formatCurrencyBR(pendingBalance)}`}
                                      className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-rose-600 text-white shadow-2xs animate-pulse shrink-0"
                                    >
                                      <DollarSign className="w-3.5 h-3.5 stroke-[2.5]" />
                                    </span>
                                  )}
                                </h3>
                              </div>
                              {openOrdersCount > 0 ? (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setViewingOrdersCustomer(customer);
                                  }}
                                  title={`Ver ${openOrdersCount} pedido(s) aberto(s) de ${customer.nome}`}
                                  aria-label={`Ver ${openOrdersCount} pedido(s) aberto(s) de ${customer.nome}`}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-amber-100 hover:bg-amber-200 text-amber-800 border border-amber-300 hover:border-amber-400 transition-colors cursor-pointer shrink-0"
                                >
                                  <ShoppingBag className="w-3 h-3" />
                                  <span>{openOrdersCount} aberto(s)</span>
                                </button>
                              ) : (
                                <span className="text-[10px] font-mono text-slate-400 shrink-0">0 abertos</span>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5 text-xs font-mono text-slate-700">
                              {normalizePhoneForWhatsApp(customer.telefone) ? (
                                <a
                                  href={buildWhatsAppUrl(customer.telefone)}
                                  onClick={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    openWhatsAppUrl(customer.telefone);
                                  }}
                                  title="Abrir conversa no WhatsApp"
                                  className="inline-flex items-center gap-1.5 text-emerald-700 hover:text-emerald-800 hover:underline"
                                >
                                  <Phone className="w-3.5 h-3.5 text-emerald-600" />
                                  <span>{customer.telefone}</span>
                                </a>
                              ) : (
                                <>
                                  <Phone className="w-3.5 h-3.5 text-emerald-600" />
                                  <span>{customer.telefone}</span>
                                </>
                              )}
                            </div>
                            <div className="flex items-start gap-1.5 text-xs text-slate-600">
                              <MapPin className="w-3.5 h-3.5 text-rose-500 shrink-0 mt-0.5" />
                              <div className="leading-tight">
                                <span>{customer.endereco || '—'}</span>
                                {customer.cep && (
                                  <span className="block text-[10px] font-mono text-slate-500 mt-0.5">
                                    CEP: {customer.cep}
                                  </span>
                                )}
                              </div>
                            </div>
                            {customer.observacoes && (
                              <p className="text-[11px] text-slate-500 italic">{customer.observacoes}</p>
                            )}
                            {(() => {
                              const chatTags = resolveContactChatTags(chatTagsLookup, {
                                customerId: customer.id,
                                phone: customer.telefone,
                              });
                              const stats = crmAllowed
                                ? computeCustomerStats(customer, orders, financialRecords, financialChannels)
                                : null;
                              const seg =
                                stats && stats.ordersCount > 0
                                  ? classifyCustomerRfm(stats, crmReguasConfig)
                                  : null;
                              const bday = crmAllowed
                                ? getUpcomingBirthdayDays(customer.dataNascimento, customer.datasEspeciais)
                                : null;
                              const hasCrmBadges =
                                crmAllowed &&
                                (seg === 'VIP' ||
                                  seg === 'EM_RISCO' ||
                                  Boolean(bday && bday.daysUntil <= 7) ||
                                  Boolean(customer.aceitaCampanhasWhatsapp && !customer.optoutMarketingEm));
                              if (!hasCrmBadges && chatTags.length === 0) return null;
                              return (
                                <div className="flex flex-wrap items-center gap-1 pt-0.5">
                                  {crmAllowed && seg === 'VIP' && (
                                    <span className="inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-purple-100 text-purple-800 border border-purple-200">
                                      <Sparkles className="w-2.5 h-2.5" />
                                      VIP
                                    </span>
                                  )}
                                  {crmAllowed && seg === 'EM_RISCO' && (
                                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                                      Em Risco
                                    </span>
                                  )}
                                  {crmAllowed && bday && bday.daysUntil <= 7 && (
                                    <span className="inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-pink-100 text-pink-800 border border-pink-200">
                                      <Cake className="w-2.5 h-2.5" />
                                      {bday.isToday ? 'Hoje!' : `Em ${bday.daysUntil}d`}
                                    </span>
                                  )}
                                  {crmAllowed &&
                                    customer.aceitaCampanhasWhatsapp &&
                                    !customer.optoutMarketingEm && (
                                      <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                                        Aceita Campanhas
                                      </span>
                                    )}
                                  {chatTags.map(tag => (
                                    <span
                                      key={tag}
                                      className={`inline-flex items-center gap-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded-full border ${getChatTagColorClass(
                                        tag
                                      )}`}
                                    >
                                      <Tag className="w-2.5 h-2.5 shrink-0" />
                                      <span>{tag}</span>
                                    </span>
                                  ))}
                                </div>
                              );
                            })()}
                          </div>
                          {isCustomerExpanded && renderCustomerOrdersHistory(customer, 'CARDS')}
                          <div className="pt-2 border-t border-slate-100 flex items-center justify-end gap-2" onClick={(e) => e.stopPropagation()}>
                            <button
                              onClick={() => {
                                if (confirm(`Deseja remover o cliente ${customer.nome}?`)) {
                                  onDeleteCustomer(customer.id);
                                }
                              }}
                              className="p-1.5 text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors"
                              title="Excluir Cliente"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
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

        <div
          id="print-report-area"
          className={`${
            viewMode === 'CARDS'
              ? 'hidden print:block'
              : 'bg-white border border-[#e2e8f0] rounded-xl shadow-xs overflow-auto max-w-full max-h-full min-h-0 print:overflow-visible print:max-h-none'
          } ${viewMode === 'CARDS' ? 'bg-white' : ''}`}
        >
          <PrintReportHeader
            title="Clientes"
            badge={
              groupBy === 'NENHUM'
                ? 'Geral'
                : groupBy === 'PENDENCIA'
                ? 'Por Pedidos em Aberto'
                : groupBy === 'REGIAO'
                ? 'Por Bairro / Região'
                : 'Por Inicial'
            }
            subtitle={`${filtered.length} cliente(s)`}
          />
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 z-10 bg-slate-50/95 border-b border-slate-200 text-[11px] font-mono uppercase tracking-wider text-slate-500">
              <tr>
                <th className="py-3 px-4 font-semibold">
                  <ColumnFilterSortHeader
                    label="Nome"
                    sortValue={sortBy}
                    onSortChange={(v) => setSortBy(v as typeof sortBy)}
                    sortOptions={[
                      { value: 'NOME_ASC', label: 'Nome (A-Z)', direction: 'asc' },
                      { value: 'NOME_DESC', label: 'Nome (Z-A)', direction: 'desc' },
                      { value: 'FATURAMENTO_DESC', label: 'Maior Faturamento', direction: 'custom' },
                      { value: 'ULTIMO_PEDIDO_DESC', label: 'Último Pedido ↓', direction: 'custom' },
                    ]}
                    searchValue={searchTerm}
                    searchPlaceholder="Nome, telefone ou endereço..."
                    onSearchChange={setSearchTerm}
                  />
                </th>
                <th className="py-3 px-4 font-semibold">
                  <ColumnFilterSortHeader
                    label="Telefone / WhatsApp"
                    sortValue={sortBy}
                    onSortChange={(v) => setSortBy(v as typeof sortBy)}
                    sortOptions={[
                      { value: 'TELEFONE_ASC', label: 'Telefone ↑', direction: 'asc' },
                      { value: 'TELEFONE_DESC', label: 'Telefone ↓', direction: 'desc' },
                    ]}
                  />
                </th>
                <th className="py-3 px-4 font-semibold">
                  <ColumnFilterSortHeader
                    label="Endereço Padrão"
                    sortValue={sortBy}
                    onSortChange={(v) => setSortBy(v as typeof sortBy)}
                    sortOptions={[
                      { value: 'ENDERECO_ASC', label: 'Endereço (A-Z)', direction: 'asc' },
                      { value: 'ENDERECO_DESC', label: 'Endereço (Z-A)', direction: 'desc' },
                    ]}
                  />
                </th>
                <th className="py-3 px-4 font-semibold text-center">
                  <ColumnFilterSortHeader
                    label="Pedidos Abertos"
                    align="center"
                    sortValue={sortBy}
                    onSortChange={(v) => setSortBy(v as typeof sortBy)}
                    sortOptions={[
                      { value: 'PROXIMA_ENTREGA', label: 'Data/Turno Entrega ↑', direction: 'asc' },
                      { value: 'ABERTOS_DESC', label: 'Mais Pedidos Abertos', direction: 'desc' },
                      { value: 'ABERTOS_ASC', label: 'Menos Pedidos Abertos', direction: 'asc' },
                    ]}
                    filterTitle="Pedidos"
                    filterValue={openOrdersFilter}
                    onFilterChange={(v) => setOpenOrdersFilter(v as 'TODOS' | 'COM_ABERTOS' | 'COM_SALDO' | 'SEM_ABERTOS' | 'RECORRENTES')}
                    filterOptions={[
                      { value: 'TODOS', label: 'Todos' },
                      { value: 'COM_ABERTOS', label: 'Com Pedidos Abertos' },
                      { value: 'COM_SALDO', label: 'Com Saldo a Pagar' },
                      { value: 'SEM_ABERTOS', label: 'Sem Pedidos Abertos' },
                      { value: 'RECORRENTES', label: 'Recorrentes (2+ pedidos)' },
                    ]}
                  />
                </th>
                <th className="py-3 px-4 font-semibold">Observações</th>
                <th className="py-3 px-4 font-semibold text-right print:hidden">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={visibleColumnCount} className="py-12 text-center text-slate-400">
                    <Users className="w-8 h-8 mx-auto text-slate-300 mb-2" />
                    <p>Nenhum cliente encontrado.</p>
                  </td>
                </tr>
              ) : (
                groupedCustomers.map(group => {
                  const expanded = isGroupExpanded(group.label, groupBy !== 'NENHUM');
                  return (
                  <React.Fragment key={group.label}>
                    {groupBy !== 'NENHUM' && (
                      <tr
                        onClick={() => toggleGroup(group.label)}
                        className="bg-emerald-50 hover:bg-emerald-100/80 cursor-pointer transition-colors"
                      >
                        <td colSpan={visibleColumnCount} className="py-2 px-4 text-[11px] font-mono font-bold uppercase tracking-wider text-slate-700">
                          <span className="inline-flex items-center gap-1.5">
                            {expanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                            <span>{group.label} ({group.items.length})</span>
                          </span>
                        </td>
                      </tr>
                    )}
                    {expanded && group.items.map(customer => {
                      const openOrdersCount = getOpenOrdersCount(customer);
                      const pendingBalance = customerStatsById.get(customer.id)?.pendingBalance || 0;
                      const hasPendingBalance = pendingBalance > 0;
                      const isCustomerExpanded = expandedCustomerIds.has(customer.id);
                      const isEditingRow =
                        (isModalOpen && editingCustomer.id === customer.id) ||
                        viewingOrdersCustomer?.id === customer.id;
                      return (
                      <React.Fragment key={customer.id}>
                      <tr
                        onClick={() => handleOpenEdit(customer)}
                        className={`cursor-pointer transition-colors ${
                          isEditingRow
                            ? 'bg-brand-50/70 ring-1 ring-inset ring-brand-400 border-l-4 border-l-brand-600'
                            : hasPendingBalance
                            ? 'bg-rose-50 hover:bg-rose-100/80 border-l-4 border-l-rose-500'
                            : 'hover:bg-slate-50/70'
                        }`}
                      >
                        <td className="py-3.5 px-4 font-bold text-slate-900">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              aria-expanded={isCustomerExpanded}
                              aria-label={
                                isCustomerExpanded
                                  ? `Ocultar pedidos de ${customer.nome}`
                                  : `Expandir pedidos de ${customer.nome}`
                              }
                              title={
                                isCustomerExpanded
                                  ? 'Ocultar lista de pedidos'
                                  : 'Expandir lista de pedidos'
                              }
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleCustomerExpanded(customer.id);
                              }}
                              className="p-0.5 rounded hover:bg-slate-200/80 text-slate-500 hover:text-slate-900 transition-colors cursor-pointer shrink-0 print:hidden"
                            >
                              {isCustomerExpanded ? (
                                <ChevronDown className="w-3.5 h-3.5" />
                              ) : (
                                <ChevronRight className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <span>{customer.nome}</span>
                            {hasPendingBalance && (
                              <span
                                title={`Saldo a pagar: R$ ${formatCurrencyBR(pendingBalance)}`}
                                aria-label={`Saldo a pagar: R$ ${formatCurrencyBR(pendingBalance)}`}
                                className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-rose-600 text-white shadow-2xs animate-pulse shrink-0"
                              >
                                <DollarSign className="w-3.5 h-3.5 stroke-[2.5]" />
                              </span>
                            )}
                          </div>
                          {(() => {
                            const chatTags = resolveContactChatTags(chatTagsLookup, {
                              customerId: customer.id,
                              phone: customer.telefone,
                            });
                            if (chatTags.length === 0) return null;
                            return (
                              <div className="flex flex-wrap items-center gap-1 mt-1 pl-5">
                                {chatTags.map(tag => (
                                  <span
                                    key={tag}
                                    className={`inline-flex items-center gap-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded-full border ${getChatTagColorClass(
                                      tag
                                    )}`}
                                  >
                                    <Tag className="w-2.5 h-2.5 shrink-0" />
                                    <span>{tag}</span>
                                  </span>
                                ))}
                              </div>
                            );
                          })()}
                        </td>
                        <td className="py-3.5 px-4 font-mono text-slate-700">
                          {normalizePhoneForWhatsApp(customer.telefone) ? (
                            <a
                              href={buildWhatsAppUrl(customer.telefone)}
                              onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                openWhatsAppUrl(customer.telefone);
                              }}
                              title="Abrir conversa no WhatsApp"
                              className="inline-flex items-center gap-1.5 text-emerald-700 hover:text-emerald-800 hover:underline"
                            >
                              <Phone className="w-3.5 h-3.5 text-emerald-600" />
                              <span>{customer.telefone}</span>
                            </a>
                          ) : (
                            <span className="inline-flex items-center gap-1.5">
                              <Phone className="w-3.5 h-3.5 text-emerald-600" />
                              {customer.telefone}
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-slate-600">
                          <span className="inline-flex items-center gap-1.5">
                            <MapPin className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                            <span>
                              {customer.endereco || '—'}
                              {customer.cep && (
                                <span className="ml-1.5 text-[10px] font-mono bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded border border-slate-200">
                                  CEP {customer.cep}
                                </span>
                              )}
                            </span>
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          {openOrdersCount > 0 ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setViewingOrdersCustomer(customer);
                              }}
                              title={`Ver ${openOrdersCount} pedido(s) aberto(s) de ${customer.nome}`}
                              aria-label={`Ver ${openOrdersCount} pedido(s) aberto(s) de ${customer.nome}`}
                              className="inline-flex items-center justify-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold bg-amber-100 hover:bg-amber-200 text-amber-800 border border-amber-300 hover:border-amber-400 transition-colors cursor-pointer"
                            >
                              <ShoppingBag className="w-3 h-3" />
                              <span>{openOrdersCount}</span>
                            </button>
                          ) : (
                            <span className="text-slate-400 font-mono text-[11px]">0</span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-slate-500 italic">
                          {customer.observacoes || '—'}
                        </td>
                        <td className="py-3.5 px-4 text-right space-x-2 print:hidden" onClick={(e) => e.stopPropagation()}>
                          <button
                            onClick={() => {
                              if (confirm(`Deseja remover o cliente ${customer.nome}?`)) {
                                onDeleteCustomer(customer.id);
                              }
                            }}
                            className="p-1.5 text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors"
                            title="Excluir Cliente"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                      {isCustomerExpanded && (
                        <tr
                          className="bg-emerald-50/60 border-t border-emerald-200/80 print:hidden"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <td colSpan={visibleColumnCount} className="px-4 py-3">
                            {renderCustomerOrdersHistory(customer, 'TABLE')}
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

      {/* Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center z-[70] p-2 sm:p-4">
          <form onSubmit={handleSave} className="bg-white rounded-xl sm:rounded-2xl shadow-2xl w-full max-w-md max-h-[94dvh] sm:max-h-[92dvh] flex flex-col overflow-hidden border border-slate-200">
            <div className="px-3.5 py-2.5 sm:px-6 sm:py-4 bg-[#f8f9ff] border-b border-slate-200 flex items-center justify-between shrink-0">
              <h3 className="text-sm font-bold text-slate-900">
                {editingCustomer.id ? 'Editar Cliente' : 'Novo Cliente'}
              </h3>
              <button type="button" onClick={() => setIsModalOpen(false)} className="text-slate-400 hover:text-slate-700 p-1">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 sm:p-5 space-y-2.5 sm:space-y-3.5 text-xs overflow-y-auto">
              <div>
                <label className="font-semibold text-slate-700 block mb-0.5 sm:mb-1">Nome Completo *</label>
                <input
                  type="text"
                  required
                  value={editingCustomer.nome || ''}
                  onChange={(e) => setEditingCustomer({ ...editingCustomer, nome: e.target.value })}
                  placeholder="Ex: Ana Maria Santos"
                  className="w-full bg-white border border-slate-300 rounded-lg p-1.5 sm:p-2.5"
                />
              </div>

              <label className="flex items-start gap-2 p-2.5 rounded-lg bg-emerald-50/70 border border-emerald-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(editingCustomer.aceitaCampanhasWhatsapp) && !editingCustomer.optoutMarketingEm}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    const nowIso = new Date().toISOString();
                    setEditingCustomer(prev => ({
                      ...prev,
                      aceitaCampanhasWhatsapp: checked,
                      optinMarketingEm: checked ? prev.optinMarketingEm || nowIso : prev.optinMarketingEm,
                      optinMarketingOrigem: checked ? prev.optinMarketingOrigem || 'MANUAL_OPERADOR' : prev.optinMarketingOrigem,
                      optoutMarketingEm: checked ? undefined : nowIso,
                    }));
                  }}
                  className="mt-0.5 w-4 h-4 rounded border-slate-300 text-emerald-600"
                />
                <span className="text-[11px] text-slate-700 leading-snug">
                  <strong className="text-emerald-900">Aceita Campanhas no WhatsApp</strong>
                  {editingCustomer.optinMarketingEm && (
                    <span className="block text-[10px] text-slate-500 font-mono">
                      Aceite em {new Date(editingCustomer.optinMarketingEm).toLocaleDateString('pt-BR')}
                      {editingCustomer.optinMarketingOrigem ? ` (${editingCustomer.optinMarketingOrigem})` : ''}
                    </span>
                  )}
                </span>
              </label>

              <div>
                <label className="font-semibold text-slate-700 block mb-0.5 sm:mb-1">Telefone / WhatsApp *</label>
                <input
                  type="text"
                  required
                  value={editingCustomer.telefone || ''}
                  onChange={(e) => setEditingCustomer({ ...editingCustomer, telefone: e.target.value })}
                  placeholder="Ex: +55 11 98765-4321"
                  className="w-full bg-white border border-slate-300 rounded-lg p-1.5 sm:p-2.5 font-mono"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-0.5 sm:mb-1">CEP</label>
                <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                  <input
                    type="text"
                    value={editingCustomer.cep || ''}
                    onChange={(e) => {
                      const formatted = formatCep(e.target.value);
                      setEditingCustomer({ ...editingCustomer, cep: formatted });
                      if (formatted.replace(/\D/g, '').length === 8) {
                        handleLookupCustomerCep(formatted);
                      }
                    }}
                    placeholder="00000-000"
                    maxLength={9}
                    className="w-28 sm:w-36 bg-white border border-slate-300 rounded-lg p-1.5 sm:p-2.5 font-mono"
                  />
                  <button
                    type="button"
                    disabled={cepLoading}
                    onClick={() => handleLookupCustomerCep()}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 sm:px-3 sm:py-2 bg-brand-600 hover:bg-brand-700 disabled:bg-slate-200 text-white rounded-lg font-bold text-xs transition-colors cursor-pointer"
                  >
                    {cepLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                    <span>Buscar CEP</span>
                  </button>
                  <button
                    type="button"
                    disabled={cepLoading}
                    onClick={handleFindCepFromCustomerAddress}
                    className="flex items-center gap-1 px-2.5 py-1.5 sm:px-3 sm:py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 rounded-lg font-semibold text-[11px] transition-colors cursor-pointer"
                    title="Descobrir o CEP e endereço correto a partir do nome da rua digitado abaixo"
                  >
                    <MapPin className="w-3.5 h-3.5 text-brand-600" />
                    <span>Descobrir pelo Endereço</span>
                  </button>
                </div>
                {cepMessage && (
                  <p className="text-[11px] text-brand-700 font-medium mt-1.5">{cepMessage}</p>
                )}
                {addressCandidates.length > 0 && (
                  <div className="mt-2 max-h-32 overflow-y-auto border border-slate-200 rounded-lg bg-slate-50 divide-y divide-slate-200">
                    {addressCandidates.map((cand, idx) => (
                      <button
                        key={`${cand.cep}-${idx}`}
                        type="button"
                        onClick={() => {
                          const { numberPart } = extractStreetAndNumber(editingCustomer.endereco || '');
                          setEditingCustomer(prev => ({
                            ...prev,
                            cep: cand.cep,
                            endereco: buildFormattedAddressFromCep({
                              logradouro: cand.logradouro,
                              bairro: cand.bairro,
                              localidade: cand.localidade,
                              uf: cand.uf,
                              existingNumberOrComplement: numberPart
                            })
                          }));
                          setAddressCandidates([]);
                          setCepMessage(`CEP ${cand.cep} selecionado!`);
                        }}
                        className="w-full text-left px-3 py-1.5 hover:bg-brand-50 transition-colors flex items-center justify-between gap-2"
                      >
                        <div className="truncate">
                          <span className="font-semibold text-slate-800">{cand.logradouro}</span>
                          {cand.complemento && <span className="text-slate-500"> ({cand.complemento})</span>}
                          <span className="block text-[10px] text-slate-500">
                            {cand.bairro} — {cand.localidade}/{cand.uf}
                          </span>
                        </div>
                        <span className="font-mono font-bold text-[11px] text-brand-700 shrink-0">
                          {cand.cep}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-0.5 sm:mb-1">Endereço Completo</label>
                <input
                  type="text"
                  value={editingCustomer.endereco || ''}
                  onChange={(e) => setEditingCustomer({ ...editingCustomer, endereco: e.target.value })}
                  placeholder="Rua, Número, Complemento, Bairro"
                  className="w-full bg-white border border-slate-300 rounded-lg p-1.5 sm:p-2.5"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-0.5 sm:mb-1">Detalhe da Entrega</label>
                <input
                  type="text"
                  value={editingCustomer.detalheEntrega || ''}
                  onChange={(e) => setEditingCustomer({ ...editingCustomer, detalheEntrega: e.target.value })}
                  placeholder="Ex: Deixar na portaria, tocar interfone 51, presente para..."
                  className="w-full bg-white border border-slate-300 rounded-lg p-1.5 sm:p-2.5"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-0.5 sm:mb-1">Observações</label>
                <textarea
                  rows={2}
                  value={editingCustomer.observacoes || ''}
                  onChange={(e) => setEditingCustomer({ ...editingCustomer, observacoes: e.target.value })}
                  placeholder="Preferências, restrições ou referência de entrega..."
                  className="w-full bg-white border border-slate-300 rounded-lg p-1.5 sm:p-2.5"
                />
              </div>

              {crmAllowed && (
                <div className="pt-2.5 border-t border-slate-200 space-y-2.5">
                  <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-emerald-800">
                    Relacionamento &amp; Campanhas (CRM)
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <label className="font-semibold text-slate-700 block mb-0.5">
                        Aniversário
                      </label>
                      <input
                        type="text"
                        value={birthdayInput}
                        onChange={(e) => setBirthdayInput(e.target.value)}
                        placeholder="Ex: 15/08 ou 15/08/1990"
                        className="w-full bg-white border border-slate-300 rounded-lg p-1.5 sm:p-2 font-mono"
                      />
                    </div>
                    <div>
                      <label className="font-semibold text-slate-700 block mb-0.5">
                        Tags (separadas por vírgula)
                      </label>
                      <input
                        type="text"
                        value={tagsInput}
                        onChange={(e) => setTagsInput(e.target.value)}
                        placeholder="Ex: Corporativo, Sem Glúten, VIP"
                        className="w-full bg-white border border-slate-300 rounded-lg p-1.5 sm:p-2"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="font-semibold text-slate-700 block mb-0.5">Preferências</label>
                    <input
                      type="text"
                      value={editingCustomer.preferencias || ''}
                      onChange={(e) => setEditingCustomer({ ...editingCustomer, preferencias: e.target.value })}
                      placeholder="Ex: Ama Red Velvet, prefere entrega pela manhã..."
                      className="w-full bg-white border border-slate-300 rounded-lg p-1.5 sm:p-2"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="font-semibold text-slate-700 block">Datas Especiais</label>
                    {(editingCustomer.datasEspeciais || []).length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {(editingCustomer.datasEspeciais || []).map((sd: CrmSpecialDate) => (
                          <span
                            key={sd.id}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-pink-50 text-pink-800 border border-pink-200 text-[10px] font-semibold"
                          >
                            <span>{sd.label} ({sd.mesDia.split('-').reverse().join('/')})</span>
                            <button
                              type="button"
                              onClick={() =>
                                setEditingCustomer(prev => ({
                                  ...prev,
                                  datasEspeciais: (prev.datasEspeciais || []).filter(item => item.id !== sd.id),
                                }))
                              }
                              className="text-pink-600 hover:text-rose-700 cursor-pointer"
                              aria-label={`Remover ${sd.label}`}
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={newSpecialLabel}
                        onChange={(e) => setNewSpecialLabel(e.target.value)}
                        placeholder="Ex: Bodas, Aniv. Filho"
                        className="flex-1 bg-white border border-slate-300 rounded-lg p-1.5 text-xs"
                      />
                      <input
                        type="text"
                        value={newSpecialMesDia}
                        onChange={(e) => setNewSpecialMesDia(e.target.value)}
                        placeholder="DD/MM"
                        maxLength={5}
                        className="w-20 bg-white border border-slate-300 rounded-lg p-1.5 text-xs font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const m = /^(\d{1,2})\/(\d{1,2})$/.exec(newSpecialMesDia.trim());
                          if (!newSpecialLabel.trim() || !m) {
                            alert('Informe a descrição e a data no formato DD/MM.');
                            return;
                          }
                          const dd = String(Number(m[1])).padStart(2, '0');
                          const mm = String(Number(m[2])).padStart(2, '0');
                          const next: CrmSpecialDate = {
                            id: `sd-${Date.now()}`,
                            label: newSpecialLabel.trim(),
                            mesDia: `${mm}-${dd}`,
                          };
                          setEditingCustomer(prev => ({
                            ...prev,
                            datasEspeciais: [...(prev.datasEspeciais || []), next],
                          }));
                          setNewSpecialLabel('');
                          setNewSpecialMesDia('');
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-700 font-semibold text-xs cursor-pointer"
                      >
                        + Data
                      </button>
                    </div>
                  </div>

                  {editingCustomer.id && (
                    <CrmInteractionsTimeline
                      interactions={crmInteractions.filter(i => i.clienteId === editingCustomer.id)}
                      title="Histórico de Contatos (WhatsApp / CRM)"
                      canDelete={canDeleteCrmRecords(effectiveUserProfile.role)}
                      onDeleteInteraction={onDeleteCrmInteraction}
                      onVerifyPin={onVerifyPin}
                      onAddManualNote={async (summary) => {
                        const nowIso = new Date().toISOString();
                        await onSaveCrmInteraction?.({
                          id: `crm-int-${Date.now()}`,
                          clienteId: editingCustomer.id!,
                          tipo: 'FOLLOW_UP_LEAD',
                          canal: 'WHATSAPP',
                          mensagemResumo: summary,
                          operadorNome: effectiveUserProfile.nome,
                          createdAt: nowIso,
                        });
                      }}
                    />
                  )}
                </div>
              )}
            </div>

            <div className="px-3.5 py-2.5 sm:px-6 sm:py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="px-3.5 sm:px-4 py-1.5 sm:py-2 text-xs font-semibold text-slate-600 hover:bg-slate-200 rounded-lg"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="flex items-center gap-1.5 px-4 sm:px-5 py-1.5 sm:py-2 bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold rounded-lg"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Salvar Cliente</span>
              </button>
            </div>
          </form>
        </div>
      )}
      {/* Modal de Pedidos Abertos do Cliente */}
      {viewingOrdersCustomer && (() => {
        const customerOpenOrders = getOpenOrders(viewingOrdersCustomer);
        const totalOpenValue = customerOpenOrders.reduce(
          (sum, o) => sum + (o.valorTotal || 0),
          0
        );
        const waDigits = normalizePhoneForWhatsApp(viewingOrdersCustomer.telefone || '');

        return (
          <div
            onClick={() => setViewingOrdersCustomer(null)}
            className="fixed inset-0 bg-slate-900/45 backdrop-blur-xs flex items-center justify-center z-[70] p-2 sm:p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-xl sm:rounded-2xl shadow-2xl w-full max-w-2xl max-h-[92dvh] flex flex-col overflow-hidden border border-slate-200"
            >
              <div className="px-3.5 py-2.5 sm:px-6 sm:py-4 bg-[#f8f9ff] border-b border-slate-200 flex items-start justify-between gap-3 shrink-0">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <ShoppingBag className="w-4 h-4 text-amber-600 shrink-0" />
                    <h3 className="text-sm font-bold text-slate-900 truncate">
                      Pedidos Abertos — {viewingOrdersCustomer.nome}
                    </h3>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    {waDigits ? (
                      <a
                        href={buildWhatsAppUrl(viewingOrdersCustomer.telefone)}
                        onClick={(e) => {
                          e.preventDefault();
                          openWhatsAppUrl(viewingOrdersCustomer.telefone);
                        }}
                        className="inline-flex items-center gap-1 font-mono text-emerald-700 hover:underline"
                      >
                        <Phone className="w-3 h-3" />
                        <span>{viewingOrdersCustomer.telefone}</span>
                      </a>
                    ) : (
                      <span className="inline-flex items-center gap-1 font-mono text-slate-600">
                        <Phone className="w-3 h-3 text-emerald-600" />
                        <span>{viewingOrdersCustomer.telefone}</span>
                      </span>
                    )}
                    <span className="px-2 py-0.5 rounded-full font-mono font-bold bg-amber-100 text-amber-800 border border-amber-300 text-[10px]">
                      {customerOpenOrders.length}{' '}
                      {customerOpenOrders.length === 1 ? 'pedido' : 'pedidos'}
                    </span>
                    <span className="px-2 py-0.5 rounded-full font-mono font-bold bg-emerald-100 text-emerald-800 border border-emerald-300 text-[10px]">
                      Total: R$ {formatCurrencyBR(totalOpenValue)}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setViewingOrdersCustomer(null)}
                  className="text-slate-400 hover:text-slate-700 p-1 shrink-0 cursor-pointer"
                  aria-label="Fechar lista de pedidos abertos"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-3 sm:p-5 space-y-3 text-xs overflow-y-auto">
                {customerOpenOrders.length === 0 ? (
                  <div className="py-10 text-center text-slate-400">
                    <ShoppingBag className="w-8 h-8 mx-auto text-slate-300 mb-2" />
                    <p>Este cliente não possui pedidos em aberto no momento.</p>
                  </div>
                ) : (
                  customerOpenOrders.map(order => {
                    const payStatus = getEffectivePaymentStatus(order);
                    const remainingAmt = getOrderRemainingAmount(order);
                    const unit = resolveOrderUnit(order, units);
                    const deliveryAddr =
                      (order.enderecoEntrega || '').trim() ||
                      (order.clienteEndereco || '').trim();

                    return (
                      <div
                        key={order.id}
                        className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2.5"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                            <span className="font-mono font-bold text-slate-900 text-xs">
                              {order.numeroPedido}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${ORDER_STATUS_BADGES[order.status]}`}
                            >
                              {ORDER_STATUS_LABELS[order.status]}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${PAYMENT_STATUS_BADGE_CLASSES[payStatus]}`}
                            >
                              {PAYMENT_STATUS_LABELS[payStatus]}
                            </span>
                          </div>
                          <div className="text-right shrink-0">
                            <div className="font-mono font-bold text-slate-900 text-xs">
                              R$ {formatCurrencyBR(order.valorTotal)}
                            </div>
                            {payStatus !== 'PAGO' && remainingAmt > 0 && (
                              <div className="font-mono text-[10px] font-semibold text-amber-700">
                                Restante: R$ {formatCurrencyBR(remainingAmt)}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-600">
                          <span className="inline-flex items-center gap-1 font-mono text-slate-700">
                            <Clock className="w-3 h-3 text-slate-400 shrink-0" />
                            <span>
                              {formatDeliveryTimeRange(
                                order.dataHoraEntrega,
                                order.dataHoraEntregaFim,
                                {
                                  tipoEntrega: order.tipoEntrega,
                                  turnoEntrega:
                                    order.tipoEntrega === 'DELIVERY'
                                      ? order.turnoEntrega
                                      : undefined,
                                }
                              )}
                            </span>
                          </span>
                          <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                            {order.tipoEntrega === 'DELIVERY' ? (
                              <Truck className="w-3 h-3 text-blue-600 shrink-0" />
                            ) : (
                              <Store className="w-3 h-3 text-emerald-600 shrink-0" />
                            )}
                            <span>
                              {order.tipoEntrega === 'DELIVERY' ? 'Delivery' : 'Retirada'}
                              {unit?.nome ? ` • ${unit.nome}` : ''}
                            </span>
                          </span>
                        </div>

                        {order.tipoEntrega === 'DELIVERY' && deliveryAddr && (
                          <div className="flex items-start gap-1.5 text-[11px] text-slate-600">
                            <MapPin className="w-3.5 h-3.5 text-rose-500 shrink-0 mt-0.5" />
                            <span className="break-words min-w-0">
                              {deliveryAddr}
                              {order.detalheEntrega ? ` • ${order.detalheEntrega}` : ''}
                            </span>
                          </div>
                        )}

                        {order.itens && order.itens.length > 0 && (
                          <div className="bg-white border border-slate-200/80 rounded-lg divide-y divide-slate-100">
                            {order.itens.map((item, idx) => {
                              const prod = productMap.get(item.produtoId);
                              return (
                                <div
                                  key={item.id || `${order.id}-${item.produtoId}-${idx}`}
                                  className="px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px]"
                                >
                                  <span className="text-slate-800 min-w-0 truncate">
                                    <strong className="font-mono text-slate-900">
                                      {item.quantidade}x
                                    </strong>{' '}
                                    {prod?.descricao || 'Produto'}
                                  </span>
                                  <span className="font-mono font-semibold text-slate-700 shrink-0">
                                    R$ {formatCurrencyBR(item.subtotal)}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 bg-white border border-slate-200/80 rounded-lg px-2.5 py-1.5 text-[11px]">
                          <div className="flex items-center gap-1.5">
                            <span className="text-slate-500">Taxa de entrega:</span>
                            <span className="font-mono font-semibold text-slate-700">
                              R$ {formatCurrencyBR(order.taxaEntrega || 0)}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <span className="text-slate-500">Desconto:</span>
                            <span
                              className={`font-mono font-semibold ${
                                (order.desconto || 0) > 0 ? 'text-emerald-700' : 'text-slate-500'
                              }`}
                            >
                              {(order.desconto || 0) > 0
                                ? `-R$ ${formatCurrencyBR(order.desconto)}`
                                : `R$ ${formatCurrencyBR(0)}`}
                            </span>
                          </div>
                        </div>

                        {onOpenOrderInPedidos && (
                          <div className="flex justify-end pt-0.5">
                            <button
                              type="button"
                              onClick={() => {
                                setViewingOrdersCustomer(null);
                                onOpenOrderInPedidos(order);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-[11px] font-bold transition-colors cursor-pointer"
                            >
                              <ExternalLink className="w-3 h-3" />
                              <span>Abrir em Pedidos</span>
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              <div className="px-3.5 py-2.5 sm:px-6 sm:py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
                <div>
                  {onOpenCustomerOrdersInPedidos && (
                    <button
                      type="button"
                      onClick={() => {
                        const targetCustomer = viewingOrdersCustomer;
                        setViewingOrdersCustomer(null);
                        onOpenCustomerOrdersInPedidos(targetCustomer);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-xs font-semibold rounded-lg transition-colors cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Ver todos em Pedidos</span>
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setViewingOrdersCustomer(null)}
                  className="px-4 py-1.5 sm:py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-lg transition-colors cursor-pointer"
                >
                  Fechar
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      <ClientesReportModal
        isOpen={isReportModalOpen}
        onClose={() => setIsReportModalOpen(false)}
        allCustomers={customers}
        filteredCustomers={filtered}
        orders={orders}
        initialOpenOrdersFilter={openOrdersFilter}
        initialGroupBy={groupBy}
        searchTerm={searchTerm}
      />

      {crmAllowed && (
        <ImportarProspectsModal
          isOpen={isImportProspectsOpen}
          onClose={() => setIsImportProspectsOpen(false)}
          existingProspects={crmProspects}
          customers={customers}
          operatorName={effectiveUserProfile.nome}
          onConfirmImport={onBulkImportProspects || (async () => undefined)}
        />
      )}

      {crmAllowed && canConfigCrm && (
        <CrmConfigModal
          isOpen={isCrmConfigOpen}
          onClose={() => setIsCrmConfigOpen(false)}
          stages={crmStages}
          reguasConfig={crmReguasConfig}
          prospeccaoConfig={crmProspeccaoConfig}
          units={units}
          whatsappConfig={crmWhatsAppConfig}
          monthlyMarketingUsed={whatsappChannelMetrics.monthlyMarketingUsed}
          initialTab={crmConfigInitialTab}
          leadCountByStage={leadCountByStage}
          onSaveStages={onSaveCrmStages || (() => undefined)}
          onSaveReguas={onSaveCrmReguas || (() => undefined)}
          onSaveProspeccao={onSaveCrmProspeccaoConfig}
          onSaveWhatsAppConfig={onSaveCrmWhatsAppConfig}
        />
      )}
    </div>
  );
};
