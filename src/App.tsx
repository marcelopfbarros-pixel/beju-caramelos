import React, { useState, useEffect, useCallback, useRef, Suspense, lazy } from 'react';
import { Header } from './components/Header';
import { Sidebar, ScreenId } from './components/Sidebar';
import { LandingScreen } from './components/LandingScreen';
import { TutorialOverlay } from './components/TutorialOverlay';
import { ButterflyFlight } from './components/ButterflyFlight';
import { PrincessWalk } from './components/PrincessWalk';
import { canAccessCrm, canAccessScreen, canDisableUserConfiguracoes, canDisableUserCrm, canViewFinancials, getDefaultScreenForRole } from './utils/permissions';
import {
  CRM_PROSPECCAO_CONFIG_KEY,
  CRM_REGUAS_CONFIG_KEY,
  CRM_STAGES_CONFIG_KEY,
  CRM_WHATSAPP_CONFIG_KEY,
  DEFAULT_CRM_PROSPECCAO_CONFIG,
  DEFAULT_CRM_REGUAS_CONFIG,
  DEFAULT_CRM_STAGES,
  DEFAULT_CRM_WHATSAPP_CONFIG,
  EMPTY_WHATSAPP_CHANNEL_METRICS,
  FIXED_STAGE_NEW,
  FIXED_STAGE_WON,
  normalizeCrmProspeccaoConfig,
  normalizeCrmReguasConfig,
  normalizeCrmStagesConfig,
  normalizeCrmWhatsAppConfig,
} from './utils/crmEngine';
import {
  DEFAULT_FINANCIAL_PAYMENT_CHANNELS,
  isEntryBonificado,
  isOrderPendingFinancialAction,
  toLocalDateInput,
} from './utils/financialReconciliation';
import {
  getBonificadoMotivoLabel,
  getOrderBonifiedCommercialValue,
  hasFinancialBonificadoEntry,
} from './utils/bonificacao';
import { resolveOrderBillingUnitId } from './utils/faturamentoReportData';
import {
  isLowStockItem,
  pruneZeroedAutoStock,
  stockReservationKey,
} from './utils/stockAvailability';
import { extractLocalDateYyyyMmDd } from './utils/deliveryTimeRange';
import { AvisosPanel } from './components/AvisosPanel';
import { formatCurrencyBR } from './components/CurrencyInput';
import {
  AvisoFeedItem,
  LARGE_ORDER_MIN_QTY,
  LARGE_ORDER_MIN_VALUE,
  buildAvisosFeed,
} from './utils/avisosFeed';

const RightBar = lazy(() => import('./components/RightBar').then(m => ({ default: m.RightBar })));
const PedidosScreen = lazy(() => import('./screens/PedidosScreen').then(m => ({ default: m.PedidosScreen })));
const ProdutosScreen = lazy(() => import('./screens/ProdutosScreen').then(m => ({ default: m.ProdutosScreen })));
const EntregasScreen = lazy(() => import('./screens/EntregasScreen').then(m => ({ default: m.EntregasScreen })));
const FinanceiroScreen = lazy(() => import('./screens/FinanceiroScreen').then(m => ({ default: m.FinanceiroScreen })));
const ProducaoScreen = lazy(() => import('./screens/ProducaoScreen').then(m => ({ default: m.ProducaoScreen })));
const EstoqueScreen = lazy(() => import('./screens/EstoqueScreen').then(m => ({ default: m.EstoqueScreen })));
const LojasScreen = lazy(() => import('./screens/LojasScreen').then(m => ({ default: m.LojasScreen })));
const ClientesScreen = lazy(() => import('./screens/ClientesScreen').then(m => ({ default: m.ClientesScreen })));
const ConfiguracoesScreen = lazy(() => import('./screens/ConfiguracoesScreen').then(m => ({ default: m.ConfiguracoesScreen })));
const CardapioDigitalScreen = lazy(() => import('./screens/CardapioDigitalScreen').then(m => ({ default: m.CardapioDigitalScreen })));
const RastreioPedidoScreen = lazy(() => import('./screens/RastreioPedidoScreen').then(m => ({ default: m.RastreioPedidoScreen })));
import { AppStorage } from './services/storage';
import { SupabaseService } from './services/supabaseService';
import { FullBackupPayload } from './services/excelService';
import { ParsedWhatsAppOrder } from './services/whatsappParserService';
import { supabase } from './services/supabaseClient';
import {
  applyPublicCheckoutOptionsToLocalSettings,
  applyWhatsAppTemplatesConfigToLocalSettings,
  extractPublicCheckoutOptions,
  extractWhatsAppTemplatesConfig,
  getWhatsAppAutomationSettings,
  formatStatusNotificationMessage,
  dispatchWhatsAppMessage,
  normalizePhoneForWhatsApp,
  isPixPaymentPending,
  PUBLIC_CHECKOUT_OPTIONS_CONFIG_KEY,
  PublicCheckoutOptions,
  WHATSAPP_TEMPLATES_CONFIG_KEY,
  WhatsAppTemplatesConfig,
  resolveOrderPixKey
} from './services/whatsappAutomationService';
import {
  Check,
  Copy,
  MessageSquare,
  Send,
  X
} from 'lucide-react';
import { 
  StoreUnit, 
  Category, 
  DigitalMenu,
  Product, 
  Order, 
  OrderStatus,
  SaveOrderOptions,
  StockItem, 
  StockMovement,
  UserProfile,
  ProductionOrder,
  ProductionShift,
  ProductionStatus,
  Customer,
  MonthlyRevenueGoals,
  CardapioIntroConfig,
  CardapioThankYouConfig,
  FinancialPaymentChannel,
  OrderFinancialRecord,
  PaymentStatus,
  ActivityNoticeEvent,
  ActivityNoticeSeverity,
  ActivityNoticeType,
  DatabaseEnvironment,
  DeliveryFeeZone,
  CrmLead,
  CrmInteraction,
  CrmStageConfig,
  CrmReguasConfig,
  CrmProspect,
  CrmProspectQueueItem,
  CrmProspectQueueStatus,
  CrmProspeccaoConfig,
  CrmWhatsAppCloudConfig,
  WhatsAppChannelMetrics,
  WhatsAppConversation,
} from './types';
import {
  DATABASE_ENV_CONFIG_KEY,
  DATABASE_ENV_STORAGE_KEY,
  normalizeDatabaseEnvironment
} from './utils/databaseEnvironment';

export const App: React.FC = () => {
  // State from Local Storage / Database
  const [units, setUnits] = useState<StoreUnit[]>(() => AppStorage.getUnits());
  const [categories, setCategories] = useState<Category[]>(() => AppStorage.getCategories());
  const [digitalMenus, setDigitalMenus] = useState<DigitalMenu[]>(() => AppStorage.getDigitalMenus());
  const [products, setProducts] = useState<Product[]>(() => AppStorage.getProducts());
  const productSaveSeqRef = useRef<Map<string, number>>(new Map());
  const productSaveQueueRef = useRef<Map<string, Promise<void>>>(new Map());
  const [orders, setOrders] = useState<Order[]>(() =>
    SupabaseService.isConfigured() ? [] : AppStorage.getOrders()
  );
  const [stock, setStock] = useState<StockItem[]>(() => AppStorage.getStock());
  const [stockMovements, setStockMovements] = useState<StockMovement[]>(() =>
    SupabaseService.isConfigured() ? [] : AppStorage.getStockMovements()
  );
  const [productionOrders, setProductionOrders] = useState<ProductionOrder[]>(() =>
    SupabaseService.isConfigured() ? [] : AppStorage.getProductionOrders()
  );
  const [customers, setCustomers] = useState<Customer[]>(() =>
    SupabaseService.isConfigured() ? [] : AppStorage.getCustomers()
  );
  const [users, setUsers] = useState<UserProfile[]>(() =>
    SupabaseService.isConfigured() ? [] : AppStorage.getUsers()
  );
  const [financialChannels, setFinancialChannels] = useState<FinancialPaymentChannel[]>(() =>
    AppStorage.getFinancialPaymentChannels()
  );
  const [financialRecords, setFinancialRecords] = useState<OrderFinancialRecord[]>(() =>
    SupabaseService.isConfigured() ? [] : AppStorage.getOrderFinancialRecords()
  );
  const [crmLeads, setCrmLeads] = useState<CrmLead[]>(() =>
    SupabaseService.isConfigured() ? [] : AppStorage.getCrmLeads()
  );
  const [crmInteractions, setCrmInteractions] = useState<CrmInteraction[]>(() =>
    SupabaseService.isConfigured() ? [] : AppStorage.getCrmInteractions()
  );
  const [crmStagesConfig, setCrmStagesConfig] = useState<CrmStageConfig[]>(() =>
    DEFAULT_CRM_STAGES.map(s => ({ ...s }))
  );
  const [crmReguasConfig, setCrmReguasConfig] = useState<CrmReguasConfig>(() => ({
    ...DEFAULT_CRM_REGUAS_CONFIG,
    playbooks: DEFAULT_CRM_REGUAS_CONFIG.playbooks.map(p => ({ ...p })),
  }));
  const [crmProspects, setCrmProspects] = useState<CrmProspect[]>(() =>
    SupabaseService.isConfigured() ? [] : AppStorage.getCrmProspects()
  );
  const [crmProspectQueue, setCrmProspectQueue] = useState<CrmProspectQueueItem[]>(() =>
    SupabaseService.isConfigured() ? [] : AppStorage.getCrmProspectQueue()
  );
  const [crmProspeccaoConfig, setCrmProspeccaoConfig] = useState<CrmProspeccaoConfig>(() => ({
    ...DEFAULT_CRM_PROSPECCAO_CONFIG,
    templates: DEFAULT_CRM_PROSPECCAO_CONFIG.templates.map(t => ({ ...t })),
  }));
  const [crmWhatsAppConfig, setCrmWhatsAppConfig] = useState<CrmWhatsAppCloudConfig>(
    () => normalizeCrmWhatsAppConfig(DEFAULT_CRM_WHATSAPP_CONFIG)
  );
  const [whatsappConversations, setWhatsappConversations] = useState<WhatsAppConversation[]>([]);
  const [whatsappChannelMetrics, setWhatsappChannelMetrics] = useState<WhatsAppChannelMetrics>(
    () => ({ ...EMPTY_WHATSAPP_CHANNEL_METRICS })
  );
  const [whatsappMessageRefreshNonce, setWhatsappMessageRefreshNonce] = useState(0);
  const [clientesTabRequest, setClientesTabRequest] = useState<{
    tab: 'BASE' | 'PROSPECCAO' | 'KANBAN' | 'REGUAS' | 'CHAT' | 'ROI';
    nonce: number;
  } | null>(null);
  const [requestedCustomerEdit, setRequestedCustomerEdit] = useState<{
    nome: string;
    telefone: string;
    endereco?: string;
    detalheEntrega?: string;
    nonce: number;
  } | null>(null);
  const [pedidosPrefillRequest, setPedidosPrefillRequest] = useState<{
    sourceLeadId: string;
    clienteNome: string;
    clienteTelefone: string;
    unidadeOrigemId: string;
    dataEvento?: string;
    observacoes?: string;
    nonce: number;
  } | null>(null);
  const [pedidosParsedImportRequest, setPedidosParsedImportRequest] = useState<{
    parsed: ParsedWhatsAppOrder;
    nonce: number;
  } | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile>(() => AppStorage.getGuestUserProfile());
  const [revenueGoals, setRevenueGoals] = useState<MonthlyRevenueGoals>(() => {
    if (SupabaseService.isConfigured()) return {};
    try {
      const saved = localStorage.getItem('juju_revenue_goals');
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  const handleSaveRevenueGoals = useCallback((goals: MonthlyRevenueGoals) => {
    setRevenueGoals(goals);
    if (!SupabaseService.isConfigured()) {
      try {
        localStorage.setItem('juju_revenue_goals', JSON.stringify(goals));
      } catch {
        // ignore storage quota errors
      }
    } else {
      void SupabaseService.saveAppConfig('revenue_goals', goals).catch(err =>
        console.warn('Falha ao salvar metas de faturamento na nuvem:', err)
      );
    }
  }, []);

  const [cardapioIntroConfig, setCardapioIntroConfig] = useState<CardapioIntroConfig>(() => {
    const defaults: CardapioIntroConfig = {
      imageUrl: '/logo.jpg',
      phrase: 'Beju Caramelos',
      durationSeconds: 5
    };
    try {
      const saved = localStorage.getItem('juju_cardapio_intro_config');
      if (!saved) return defaults;
      const parsed = JSON.parse(saved) as Partial<CardapioIntroConfig>;
      return {
        imageUrl: typeof parsed.imageUrl === 'string' ? parsed.imageUrl : defaults.imageUrl,
        phrase: typeof parsed.phrase === 'string' ? parsed.phrase : defaults.phrase,
        durationSeconds:
          typeof parsed.durationSeconds === 'number' && parsed.durationSeconds > 0
            ? parsed.durationSeconds
            : defaults.durationSeconds
      };
    } catch {
      return defaults;
    }
  });

  const handleSaveCardapioIntroConfig = useCallback((config: CardapioIntroConfig) => {
    const normalized: CardapioIntroConfig = {
      imageUrl: typeof config.imageUrl === 'string' ? config.imageUrl : '/logo.jpg',
      phrase: typeof config.phrase === 'string' ? config.phrase : 'Beju Caramelos',
      durationSeconds:
        typeof config.durationSeconds === 'number' && config.durationSeconds > 0
          ? config.durationSeconds
          : 5
    };
    setCardapioIntroConfig(normalized);
    try {
      localStorage.setItem('juju_cardapio_intro_config', JSON.stringify(normalized));
    } catch (err) {
      console.error('Erro ao salvar configuração de abertura do cardápio:', err);
    }
    if (SupabaseService.isConfigured()) {
      void SupabaseService.saveAppConfig('cardapio_intro_config', normalized).catch(err =>
        console.warn('Falha ao salvar configuração de abertura do cardápio na nuvem:', err)
      );
    }
  }, []);

  const [cardapioThankYouConfig, setCardapioThankYouConfig] = useState<CardapioThankYouConfig>(() => {
    const defaults: CardapioThankYouConfig = {
      imageUrl: '/logo.jpg',
      phrase: 'Muito obrigado!',
      durationSeconds: 3
    };
    try {
      const saved = localStorage.getItem('juju_cardapio_thankyou_config');
      if (!saved) return defaults;
      const parsed = JSON.parse(saved) as Partial<CardapioThankYouConfig>;
      return {
        imageUrl: typeof parsed.imageUrl === 'string' ? parsed.imageUrl : defaults.imageUrl,
        phrase: typeof parsed.phrase === 'string' ? parsed.phrase : defaults.phrase,
        durationSeconds:
          typeof parsed.durationSeconds === 'number' && parsed.durationSeconds > 0
            ? parsed.durationSeconds
            : defaults.durationSeconds
      };
    } catch {
      return defaults;
    }
  });

  const handleSaveCardapioThankYouConfig = useCallback((config: CardapioThankYouConfig) => {
    const normalized: CardapioThankYouConfig = {
      imageUrl: typeof config.imageUrl === 'string' ? config.imageUrl : '/logo.jpg',
      phrase: typeof config.phrase === 'string' ? config.phrase : 'Muito obrigado!',
      durationSeconds:
        typeof config.durationSeconds === 'number' && config.durationSeconds > 0
          ? config.durationSeconds
          : 3
    };
    setCardapioThankYouConfig(normalized);
    try {
      localStorage.setItem('juju_cardapio_thankyou_config', JSON.stringify(normalized));
    } catch (err) {
      console.error('Erro ao salvar configuração de agradecimento do cardápio:', err);
    }
    if (SupabaseService.isConfigured()) {
      void SupabaseService.saveAppConfig('cardapio_thankyou_config', normalized).catch(err =>
        console.warn('Falha ao salvar configuração de agradecimento do cardápio na nuvem:', err)
      );
    }
  }, []);

  const [databaseEnvironment, setDatabaseEnvironment] = useState<DatabaseEnvironment>(() => {
    try {
      return normalizeDatabaseEnvironment(localStorage.getItem(DATABASE_ENV_STORAGE_KEY));
    } catch {
      return 'PRODUCAO';
    }
  });

  const handleSaveDatabaseEnvironment = useCallback((env: DatabaseEnvironment) => {
    const normalized = normalizeDatabaseEnvironment(env);
    setDatabaseEnvironment(normalized);
    try {
      localStorage.setItem(DATABASE_ENV_STORAGE_KEY, normalized);
    } catch (err) {
      console.error('Erro ao salvar ambiente da base localmente:', err);
    }
    if (SupabaseService.isConfigured()) {
      void SupabaseService.saveAppConfig(DATABASE_ENV_CONFIG_KEY, normalized).catch(err =>
        console.warn('Falha ao salvar ambiente da base na nuvem:', err)
      );
    }
  }, []);

  const [activeUnitId, setActiveUnitId] = useState<string>(() => AppStorage.getActiveUnitId());
  const [activeDate, setActiveDate] = useState<string>(() => extractLocalDateYyyyMmDd(new Date().toISOString()));
  const [activeShift, setActiveShift] = useState<ProductionShift | 'TODOS'>('TODOS');
  const [currentScreen, setCurrentScreen] = useState<ScreenId>('pedidos');
  const [selectedOrder, setSelectedOrder] = useState<Order | undefined>(() => orders[0]);
  const [selectedDeliveryIds, setSelectedDeliveryIds] = useState<string[]>([]);
  const [focusRoteiroSignal, setFocusRoteiroSignal] = useState<number>(0);
  const [isTutorialOpen, setIsTutorialOpen] = useState<boolean>(false);
  const [isAvisosOpen, setIsAvisosOpen] = useState<boolean>(false);
  const [avisosLastSeenAt, setAvisosLastSeenAt] = useState<string>(() => {
    try {
      return localStorage.getItem('juju_avisos_last_seen_at') || '1970-01-01T00:00:00.000Z';
    } catch {
      return '1970-01-01T00:00:00.000Z';
    }
  });
  const [readAvisoIds, setReadAvisoIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('juju_avisos_read_ids');
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed)
        ? parsed.filter((id): id is string => typeof id === 'string').slice(-300)
        : [];
    } catch {
      return [];
    }
  });
  const readAvisoIdSet = React.useMemo(() => new Set(readAvisoIds), [readAvisoIds]);
  const [activityNotices, setActivityNotices] = useState<ActivityNoticeEvent[]>(() => {
    if (SupabaseService.isConfigured()) return [];
    try {
      const raw = localStorage.getItem('juju_avisos_events_v1');
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const actorNameRef = useRef<string>('Equipe');

  const recordActivityNotice = useCallback(
    async (input: {
      tipo: ActivityNoticeType;
      severidade?: ActivityNoticeSeverity;
      titulo: string;
      mensagem: string;
      unidadeId?: string;
      referenciaId?: string;
      metadata?: Record<string, unknown>;
    }) => {
      const nowIso = new Date().toISOString();
      const tempId = `aviso-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const localEvent: ActivityNoticeEvent = {
        id: tempId,
        tipo: input.tipo,
        severidade: input.severidade || 'INFO',
        titulo: input.titulo,
        mensagem: input.mensagem,
        atorNome: actorNameRef.current || 'Equipe',
        unidadeId: input.unidadeId,
        referenciaId: input.referenciaId,
        metadata: input.metadata,
        createdAt: nowIso,
      };

      setActivityNotices(prev => {
        const next = [localEvent, ...prev].slice(0, 120);
        if (!SupabaseService.isConfigured()) {
          try {
            localStorage.setItem('juju_avisos_events_v1', JSON.stringify(next));
          } catch {
            // ignore storage quota errors
          }
        }
        return next;
      });

      if (SupabaseService.isConfigured()) {
        const saved = await SupabaseService.logActivityNotice(localEvent);
        if (saved) {
          setActivityNotices(prev => prev.map(ev => (ev.id === tempId ? saved : ev)));
        }
      }
    },
    []
  );

  const handleOpenRoteiroTool = useCallback(() => {
    setFocusRoteiroSignal(s => s + 1);
    if (window.innerWidth < 1024) {
      setCurrentScreen('painel');
    }
  }, []);
  const [isCardapioDigitalOpen, setIsCardapioDigitalOpen] = useState<boolean>(
    () => new URLSearchParams(window.location.search).get('cardapio') === '1'
  );
  const [trackingTokenParam] = useState<string>(
    () => (new URLSearchParams(window.location.search).get('pedido') || '').trim()
  );
  const [deliveryFeeZones, setDeliveryFeeZones] = useState<DeliveryFeeZone[]>([]);
  const [statusNotificationPrompt, setStatusNotificationPrompt] = useState<{
    order: Order;
    status: OrderStatus;
  } | null>(null);
  const [promptCopied, setPromptCopied] = useState(false);

  // Supabase Online Status & User Session
  const [isSupabaseOnline, setIsSupabaseOnline] = useState<boolean>(SupabaseService.isConfigured());
  const [supabaseUser, setSupabaseUser] = useState<any>(null);
  const [isOperatorAuthenticated, setIsOperatorAuthenticated] = useState<boolean>(false);
  const [publicReservedStock, setPublicReservedStock] = useState<Map<string, number>>(() => new Map());
  const [showJulianaButterfly, setShowJulianaButterfly] = useState<boolean>(false);
  const [showMarinaPrincess, setShowMarinaPrincess] = useState<boolean>(false);
  const marinaGreetingSessionRef = useRef<string | null>(null);

  const handleCompleteMarinaPrincess = useCallback(() => {
    setShowMarinaPrincess(false);
  }, []);

  const isMarinaBarrosName = useCallback((nome?: string): boolean => {
    if (!nome) return false;
    const normalized = nome
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
    return normalized.includes('marina') && normalized.includes('barros');
  }, []);

  const triggerButterflyIfJuliana = React.useCallback((nome?: string) => {
    if (nome && nome.toLowerCase().includes('juliana')) {
      setShowJulianaButterfly(true);
    }
  }, []);

  const triggerPrincessIfMarina = useCallback(
    (nome?: string, email?: string) => {
      if (!isMarinaBarrosName(nome)) {
        if (email) {
          marinaGreetingSessionRef.current = null;
        }
        return;
      }
      const sessionKey = (email || nome || '').trim().toLowerCase();
      if (!sessionKey || marinaGreetingSessionRef.current === sessionKey) return;
      marinaGreetingSessionRef.current = sessionKey;
      setShowMarinaPrincess(true);
    },
    [isMarinaBarrosName]
  );

  // Load only non-PII public catalog + reserved stock + public menu configs
  const loadPublicCatalogFromSupabase = useCallback(async () => {
    if (!SupabaseService.isConfigured()) return;
    try {
      const [fetchedUnits, fetchedCats, fetchedMenus, fetchedProds, fetchedStock, fetchedReserved, dbIntro, dbThankYou, dbCheckoutOpts, fetchedZones] =
        await Promise.all([
          SupabaseService.getUnits(),
          SupabaseService.getCategories(),
          SupabaseService.getDigitalMenus().catch(() => [] as DigitalMenu[]),
          SupabaseService.getProducts(),
          SupabaseService.getStock(),
          SupabaseService.getPublicReservedStock(),
          SupabaseService.getAppConfig<CardapioIntroConfig>('cardapio_intro_config'),
          SupabaseService.getAppConfig<CardapioThankYouConfig>('cardapio_thankyou_config'),
          SupabaseService.getAppConfig<PublicCheckoutOptions>(PUBLIC_CHECKOUT_OPTIONS_CONFIG_KEY).catch(() => null),
          SupabaseService.getTypedDeliveryFeeZones().catch(() => [] as DeliveryFeeZone[])
        ]);

      if (dbCheckoutOpts) {
        applyPublicCheckoutOptionsToLocalSettings(dbCheckoutOpts);
      }

      if (fetchedUnits.length > 0) setUnits(fetchedUnits);
      setCategories(fetchedCats);
      setDigitalMenus(fetchedMenus);
      AppStorage.saveDigitalMenus(fetchedMenus);
      setProducts(fetchedProds);
      setStock(fetchedStock);
      setPublicReservedStock(fetchedReserved);
      setDeliveryFeeZones(fetchedZones);

      if (dbIntro) {
        const normalizedIntro: CardapioIntroConfig = {
          imageUrl: typeof dbIntro.imageUrl === 'string' ? dbIntro.imageUrl : '/logo.jpg',
          phrase: typeof dbIntro.phrase === 'string' ? dbIntro.phrase : 'Beju Caramelos',
          durationSeconds:
            typeof dbIntro.durationSeconds === 'number' && dbIntro.durationSeconds > 0
              ? dbIntro.durationSeconds
              : 5
        };
        setCardapioIntroConfig(normalizedIntro);
        try {
          localStorage.setItem('juju_cardapio_intro_config', JSON.stringify(normalizedIntro));
        } catch {
          // ignore storage quota errors
        }
      }

      if (dbThankYou) {
        const normalizedThankYou: CardapioThankYouConfig = {
          imageUrl: typeof dbThankYou.imageUrl === 'string' ? dbThankYou.imageUrl : '/logo.jpg',
          phrase: typeof dbThankYou.phrase === 'string' ? dbThankYou.phrase : 'Muito obrigado!',
          durationSeconds:
            typeof dbThankYou.durationSeconds === 'number' && dbThankYou.durationSeconds > 0
              ? dbThankYou.durationSeconds
              : 3
        };
        setCardapioThankYouConfig(normalizedThankYou);
        try {
          localStorage.setItem('juju_cardapio_thankyou_config', JSON.stringify(normalizedThankYou));
        } catch {
          // ignore storage quota errors
        }
      }

      setIsSupabaseOnline(true);
    } catch (err) {
      console.warn('Falha ao carregar catálogo público do Supabase, mantendo cache local:', err);
      setIsSupabaseOnline(false);
    }
  }, []);

  // Load operational data from Supabase Cloud (authenticated operators only)
  const loadDataFromSupabase = useCallback(async (forceOperatorLoad = false) => {
    if (!SupabaseService.isConfigured()) return;

    try {
      const authUser = await SupabaseService.getCurrentUser();
      if (!authUser && !forceOperatorLoad) {
        await loadPublicCatalogFromSupabase();
        return;
      }

      // 1. Fetch Units
      const fetchedUnits = await SupabaseService.getUnits();
      if (fetchedUnits.length > 0) {
        setUnits(fetchedUnits);
      }

      // 2. Fetch Categories & Digital Menus
      const [fetchedCats, fetchedMenus] = await Promise.all([
        SupabaseService.getCategories(),
        SupabaseService.getDigitalMenus().catch(() => [] as DigitalMenu[])
      ]);
      setCategories(fetchedCats);
      setDigitalMenus(fetchedMenus);
      AppStorage.saveDigitalMenus(fetchedMenus);

      // 3. Fetch Products
      const fetchedProds = await SupabaseService.getProducts();
      setProducts(fetchedProds);

      // 4. Fetch Orders
      const fetchedOrders = await SupabaseService.getOrders();
      setOrders(fetchedOrders);
      setSelectedOrder(prev =>
        fetchedOrders.find(o => o.id === prev?.id) || fetchedOrders[0] || null
      );

      // 5. Fetch Stock
      const fetchedStock = await SupabaseService.getStock();
      setStock(fetchedStock);

      // 6. Fetch Production Orders
      const fetchedPOs = await SupabaseService.getProductionOrders();
      setProductionOrders(fetchedPOs);

      // 7. Fetch Customers
      const fetchedCustomers = await SupabaseService.getCustomers();
      setCustomers(fetchedCustomers);

      // 8. Fetch Users
      const fetchedUsers = await SupabaseService.getUsers();
      if (fetchedUsers.length > 0) {
        setUsers(fetchedUsers);
      }

      // 9. Fetch Stock Movements & Activity Notices
      const [fetchedMovements, fetchedNotices] = await Promise.all([
        SupabaseService.getStockMovements(),
        SupabaseService.getActivityNotices(7)
      ]);
      setStockMovements(fetchedMovements);
      setActivityNotices(fetchedNotices);

      // 9b. Fetch Financeiro (Meios de Pagamento & Conciliação/NF) apenas para ADMIN e GERENTE
      const storedProfile = AppStorage.getUserProfile();
      const activeOperatorEmail = (authUser?.email || storedProfile.email || '').toLowerCase();
      const matchedFetchedUser = fetchedUsers.find(
        u => u.email.toLowerCase() === activeOperatorEmail
      );
      const resolvedOperatorRole = matchedFetchedUser?.role || storedProfile.role;
      const resolvedCrmAllowed = canAccessCrm({
        role: resolvedOperatorRole,
        crmHabilitado: matchedFetchedUser?.crmHabilitado ?? storedProfile.crmHabilitado,
      });

      if (canViewFinancials(resolvedOperatorRole)) {
        try {
          const [fetchedChannels, fetchedFinRecords] = await Promise.all([
            SupabaseService.getFinancialPaymentChannels(),
            SupabaseService.getOrderFinancialRecords()
          ]);
          if (fetchedChannels.length > 0) {
            setFinancialChannels(fetchedChannels);
          }
          setFinancialRecords(fetchedFinRecords);
        } catch (finErr) {
          console.warn('Falha ao carregar dados financeiros do Supabase:', finErr);
        }
      }

      // 9c. Fetch CRM (Funil, Interações, Prospecção & Configurações) apenas quando permitido ao operador
      if (resolvedCrmAllowed) {
        try {
          const [
            fetchedLeads,
            fetchedInteractions,
            fetchedProspects,
            fetchedProspectQueue,
            dbStages,
            dbReguas,
            dbProspeccao,
            dbWhatsAppConfig,
            fetchedConversations,
            fetchedChannelMetrics,
          ] = await Promise.all([
            SupabaseService.getCrmLeads(),
            SupabaseService.getCrmInteractions(),
            SupabaseService.getCrmProspects(),
            SupabaseService.getCrmProspectQueue(),
            SupabaseService.getAppConfig<unknown>(CRM_STAGES_CONFIG_KEY).catch(() => null),
            SupabaseService.getAppConfig<unknown>(CRM_REGUAS_CONFIG_KEY).catch(() => null),
            SupabaseService.getAppConfig<unknown>(CRM_PROSPECCAO_CONFIG_KEY).catch(() => null),
            SupabaseService.getAppConfig<unknown>(CRM_WHATSAPP_CONFIG_KEY).catch(() => null),
            SupabaseService.getWhatsAppConversations().catch(() => [] as WhatsAppConversation[]),
            SupabaseService.getWhatsAppChannelMetrics().catch(() => ({ ...EMPTY_WHATSAPP_CHANNEL_METRICS })),
          ]);
          setCrmLeads(fetchedLeads);
          setCrmInteractions(fetchedInteractions);
          setCrmProspects(fetchedProspects);
          setCrmProspectQueue(fetchedProspectQueue);
          if (dbStages) setCrmStagesConfig(normalizeCrmStagesConfig(dbStages));
          if (dbReguas) setCrmReguasConfig(normalizeCrmReguasConfig(dbReguas));
          if (dbProspeccao) setCrmProspeccaoConfig(normalizeCrmProspeccaoConfig(dbProspeccao));
          if (dbWhatsAppConfig) setCrmWhatsAppConfig(normalizeCrmWhatsAppConfig(dbWhatsAppConfig));
          setWhatsappConversations(fetchedConversations);
          setWhatsappChannelMetrics(fetchedChannelMetrics);
        } catch (crmErr) {
          console.warn('Falha ao carregar dados do CRM do Supabase:', crmErr);
        }
      } else {
        setCrmLeads([]);
        setCrmInteractions([]);
        setCrmProspects([]);
        setCrmProspectQueue([]);
        setWhatsappConversations([]);
        setWhatsappChannelMetrics({ ...EMPTY_WHATSAPP_CHANNEL_METRICS });
      }

      // 10. Sync Shared App Configurations & Delivery Fee Zones
      const [dbGoals, dbIntro, dbThankYou, dbEnv, dbCheckoutOpts, dbWaTemplates, fetchedZones] = await Promise.all([
        SupabaseService.getAppConfig<MonthlyRevenueGoals>('revenue_goals'),
        SupabaseService.getAppConfig<CardapioIntroConfig>('cardapio_intro_config'),
        SupabaseService.getAppConfig<CardapioThankYouConfig>('cardapio_thankyou_config'),
        SupabaseService.getAppConfig<DatabaseEnvironment>(DATABASE_ENV_CONFIG_KEY),
        SupabaseService.getAppConfig<PublicCheckoutOptions>(PUBLIC_CHECKOUT_OPTIONS_CONFIG_KEY).catch(() => null),
        SupabaseService.getAppConfig<WhatsAppTemplatesConfig>(WHATSAPP_TEMPLATES_CONFIG_KEY).catch(() => null),
        SupabaseService.getTypedDeliveryFeeZones().catch(() => [] as DeliveryFeeZone[])
      ]);
      if (dbCheckoutOpts) {
        applyPublicCheckoutOptionsToLocalSettings(dbCheckoutOpts);
      }
      if (dbWaTemplates) {
        applyWhatsAppTemplatesConfigToLocalSettings(dbWaTemplates);
      }
      setDeliveryFeeZones(fetchedZones);

      if (dbEnv !== null && dbEnv !== undefined) {
        const normalizedEnv = normalizeDatabaseEnvironment(dbEnv);
        setDatabaseEnvironment(normalizedEnv);
        try {
          localStorage.setItem(DATABASE_ENV_STORAGE_KEY, normalizedEnv);
        } catch {
          // ignore storage quota errors
        }
      }

      if (dbGoals && typeof dbGoals === 'object') {
        setRevenueGoals(dbGoals);
      }
      if (dbIntro) {
        const normalizedIntro: CardapioIntroConfig = {
          imageUrl: typeof dbIntro.imageUrl === 'string' ? dbIntro.imageUrl : '/logo.jpg',
          phrase: typeof dbIntro.phrase === 'string' ? dbIntro.phrase : 'Beju Caramelos',
          durationSeconds:
            typeof dbIntro.durationSeconds === 'number' && dbIntro.durationSeconds > 0
              ? dbIntro.durationSeconds
              : 5
        };
        setCardapioIntroConfig(normalizedIntro);
        try {
          localStorage.setItem('juju_cardapio_intro_config', JSON.stringify(normalizedIntro));
        } catch {
          // ignore storage quota errors
        }
      }
      if (dbThankYou) {
        const normalizedThankYou: CardapioThankYouConfig = {
          imageUrl: typeof dbThankYou.imageUrl === 'string' ? dbThankYou.imageUrl : '/logo.jpg',
          phrase: typeof dbThankYou.phrase === 'string' ? dbThankYou.phrase : 'Muito obrigado!',
          durationSeconds:
            typeof dbThankYou.durationSeconds === 'number' && dbThankYou.durationSeconds > 0
              ? dbThankYou.durationSeconds
              : 3
        };
        setCardapioThankYouConfig(normalizedThankYou);
        try {
          localStorage.setItem('juju_cardapio_thankyou_config', JSON.stringify(normalizedThankYou));
        } catch {
          // ignore storage quota errors
        }
      }

      setIsSupabaseOnline(true);
    } catch (err) {
      console.warn('Falha ao sincronizar com Supabase Cloud, mantendo cache local:', err);
      setIsSupabaseOnline(false);
    }
  }, [loadPublicCatalogFromSupabase]);

  // Initial Load & Auth check
  useEffect(() => {
    const mergeSessionUserProfile = (prev: UserProfile, sessionUser: any): UserProfile => {
      const nextEmail = (sessionUser.email || prev.email || '').trim();
      const sameUser =
        Boolean(prev.email) &&
        Boolean(nextEmail) &&
        prev.email.toLowerCase() === nextEmail.toLowerCase();
      const metaName =
        sessionUser.user_metadata?.full_name || sessionUser.user_metadata?.name || '';
      const metaAvatar =
        sessionUser.user_metadata?.avatar_url || sessionUser.user_metadata?.picture || '/logo.jpg';
      return {
        ...prev,
        email: nextEmail,
        nome: sameUser && prev.nome && prev.nome !== 'Visitante' ? prev.nome : metaName,
        avatarUrl: sameUser && prev.avatarUrl ? prev.avatarUrl : metaAvatar,
        autenticadoGoogle: sessionUser.app_metadata?.provider === 'google'
      };
    };

    const init = async () => {
      if (trackingTokenParam) return;
      if (SupabaseService.isConfigured()) {
        AppStorage.clearOperationalPii();
        try {
          const user = await SupabaseService.getCurrentUser();
          setSupabaseUser(user);
          if (user) {
            setUserProfile(prev => mergeSessionUserProfile(prev, user));
          }
          await loadDataFromSupabase();
        } catch (e) {
          console.error(e);
        }
      } else {
        AppStorage.clearUserProfile();
      }
    };
    init();

    // BD Auth listener
    if (supabase) {
      const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => {
        setSupabaseUser(session?.user || null);
        if (session?.user) {
          setUserProfile(prev => mergeSessionUserProfile(prev, session.user));
        }
      });

      return () => {
        authListener.subscription.unsubscribe();
      };
    }
  }, [loadDataFromSupabase, trackingTokenParam]);

  const savingOrderLockRef = useRef(false);

  // Realtime subscription for Orders & Production (authenticated operators only)
  useEffect(() => {
    if (!SupabaseService.isConfigured() || (!supabaseUser && !isOperatorAuthenticated) || trackingTokenParam) return;

    const unsubOrders = SupabaseService.subscribeToOrders(() => {
      if (savingOrderLockRef.current) return;
      SupabaseService.getOrders().then(updatedOrders => {
        if (savingOrderLockRef.current) return;
        if (updatedOrders.length > 0) {
          setOrders(updatedOrders);
        }
      }).catch(console.error);
    });

    const unsubProduction = SupabaseService.subscribeToProduction(() => {
      SupabaseService.getProductionOrders().then(updatedPOs => {
        if (updatedPOs.length > 0) {
          setProductionOrders(updatedPOs);
        }
      }).catch(console.error);
    });

    return () => {
      unsubOrders();
      unsubProduction();
    };
  }, [supabaseUser, isOperatorAuthenticated]);

  // Realtime subscription for WhatsApp Conversations & Messages (authenticated CRM operators only)
  useEffect(() => {
    if (
      !SupabaseService.isConfigured() ||
      (!supabaseUser && !isOperatorAuthenticated) ||
      trackingTokenParam ||
      !canAccessCrm(userProfile)
    ) {
      return;
    }

    let debounceTimer: number | null = null;
    const triggerRefresh = () => {
      if (debounceTimer !== null) {
        window.clearTimeout(debounceTimer);
      }
      debounceTimer = window.setTimeout(() => {
        debounceTimer = null;
        setWhatsappMessageRefreshNonce(n => n + 1);
        SupabaseService.getWhatsAppConversations()
          .then(setWhatsappConversations)
          .catch(console.error);
        SupabaseService.getWhatsAppChannelMetrics()
          .then(setWhatsappChannelMetrics)
          .catch(console.error);
      }, 300);
    };

    const unsubWhatsApp = SupabaseService.subscribeToWhatsAppRealtime({
      onConversationChange: triggerRefresh,
      onMessageChange: triggerRefresh,
    });

    return () => {
      if (debounceTimer !== null) {
        window.clearTimeout(debounceTimer);
      }
      unsubWhatsApp();
    };
  }, [
    supabaseUser,
    isOperatorAuthenticated,
    trackingTokenParam,
    userProfile.role,
    userProfile.crmHabilitado,
    userProfile.ativo,
  ]);

  // Persist state updates to LocalStorage (non-PII catalog always cached; operational PII only in offline mode)
  useEffect(() => { AppStorage.saveUnits(units); }, [units]);
  useEffect(() => { AppStorage.saveCategories(categories); }, [categories]);
  useEffect(() => { AppStorage.saveProducts(products); }, [products]);
  useEffect(() => {
    if (!SupabaseService.isConfigured()) AppStorage.saveOrders(orders);
  }, [orders]);
  useEffect(() => { AppStorage.saveStock(stock); }, [stock]);
  useEffect(() => {
    if (!SupabaseService.isConfigured()) AppStorage.saveProductionOrders(productionOrders);
  }, [productionOrders]);
  useEffect(() => {
    if (!SupabaseService.isConfigured()) AppStorage.saveCustomers(customers);
  }, [customers]);
  useEffect(() => { AppStorage.saveFinancialPaymentChannels(financialChannels); }, [financialChannels]);
  useEffect(() => {
    if (!SupabaseService.isConfigured()) AppStorage.saveOrderFinancialRecords(financialRecords);
  }, [financialRecords]);
  useEffect(() => {
    if (!SupabaseService.isConfigured()) AppStorage.saveCrmLeads(crmLeads);
  }, [crmLeads]);
  useEffect(() => {
    if (!SupabaseService.isConfigured()) AppStorage.saveCrmInteractions(crmInteractions);
  }, [crmInteractions]);
  useEffect(() => {
    if (!SupabaseService.isConfigured()) AppStorage.saveCrmProspects(crmProspects);
  }, [crmProspects]);
  useEffect(() => {
    if (!SupabaseService.isConfigured()) AppStorage.saveCrmProspectQueue(crmProspectQueue);
  }, [crmProspectQueue]);
  useEffect(() => {
    if (!SupabaseService.isConfigured() && isOperatorAuthenticated && userProfile.email) {
      AppStorage.saveUserProfile(userProfile);
    } else {
      AppStorage.clearUserProfile();
    }
  }, [userProfile, supabaseUser, isOperatorAuthenticated]);
  useEffect(() => { AppStorage.setActiveUnitId(activeUnitId); }, [activeUnitId]);

  // Suppress browser default page title ("JuJu Delivery - Gestão de Pedidos") on all print outputs
  useEffect(() => {
    const originalTitle = document.title;
    const handleBeforePrint = () => {
      document.title = '\u200B';
    };
    const handleAfterPrint = () => {
      document.title = originalTitle;
    };
    window.addEventListener('beforeprint', handleBeforePrint);
    window.addEventListener('afterprint', handleAfterPrint);
    return () => {
      window.removeEventListener('beforeprint', handleBeforePrint);
      window.removeEventListener('afterprint', handleAfterPrint);
    };
  }, []);

  // Counts for badges (moved below scopedOrders/scopedStock so they update dynamically by unit & status)

  // Handlers for Orders
  const adjustStockBatch = (
    baseStock: StockItem[],
    unidadeId: string,
    produtoId: string,
    delta: number
  ): StockItem[] => {
    const idx = baseStock.findIndex(s => s.unidadeId === unidadeId && s.produtoId === produtoId);
    const nowIso = new Date().toISOString();
    if (idx >= 0) {
      const nextQty = Math.max(0, Number((baseStock[idx].quantidadeAtual + delta).toFixed(3)));
      return baseStock.map((s, i) =>
        i === idx ? { ...s, quantidadeAtual: nextQty, dataAtualizacao: nowIso } : s
      );
    }
    if (delta <= 0) {
      return baseStock;
    }
    return [
      ...baseStock,
      {
        id: `st-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        unidadeId,
        produtoId,
        quantidadeAtual: Math.max(0, Number(delta.toFixed(3))),
        quantidadeMinima: 0,
        dataAtualizacao: nowIso
      }
    ];
  };

  const applyAndPersistStockDelta = async (
    baseStock: StockItem[],
    touchedKeys: ReadonlySet<string>,
    movements: StockMovement[],
    errorLabel: string
  ) => {
    const { nextStock, removedItems } = pruneZeroedAutoStock(baseStock, touchedKeys);
    setStock(nextStock);
    AppStorage.saveStock(nextStock);
    if (movements.length > 0) {
      setStockMovements(prev => {
        const next = [...movements, ...prev];
        if (!SupabaseService.isConfigured()) {
          AppStorage.saveStockMovements(next);
        }
        return next;
      });
    }

    if (isSupabaseOnline) {
      try {
        if (nextStock.length > 0) {
          await SupabaseService.saveStock(nextStock);
        }
        for (const removed of removedItems) {
          await SupabaseService.deleteStockByUnitProduct(removed.unidadeId, removed.produtoId);
        }
        for (const mov of movements) {
          await SupabaseService.saveStockMovement(mov);
        }
        const freshStock = await SupabaseService.getStock();
        setStock(freshStock);
        AppStorage.saveStock(freshStock);
      } catch (err) {
        console.error(`${errorLabel}:`, err);
      }
    }
  };

  const syncOrderDeliveryStock = async (
    order: Order,
    previousStatus: OrderStatus | undefined,
    nextStatus: OrderStatus
  ) => {
    const isNowDelivered = previousStatus !== 'ENTREGUE' && nextStatus === 'ENTREGUE';
    const isRevertedFromDelivered = previousStatus === 'ENTREGUE' && nextStatus !== 'ENTREGUE';
    if (!isNowDelivered && !isRevertedFromDelivered) return;
    if (!order.itens || order.itens.length === 0 || !order.unidadeOrigemId) return;

    const deltaSign = isNowDelivered ? -1 : 1;
    let updatedStock = [...stock];
    const touchedKeys = new Set<string>();
    const newMovements: StockMovement[] = [];
    const nowIso = new Date().toISOString();

    order.itens.forEach(item => {
      if (item.quantidade <= 0) return;
      touchedKeys.add(stockReservationKey(order.unidadeOrigemId, item.produtoId));
      updatedStock = adjustStockBatch(
        updatedStock,
        order.unidadeOrigemId,
        item.produtoId,
        deltaSign * item.quantidade
      );
      newMovements.push({
        id: `mov-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        unidadeId: order.unidadeOrigemId,
        produtoId: item.produtoId,
        tipo: isNowDelivered ? 'SAIDA' : 'AJUSTE',
        quantidade: item.quantidade,
        motivo: isNowDelivered
          ? `Pedido Entregue (${order.numeroPedido})`
          : `Estorno de entrega (${order.numeroPedido})`,
        referenciaId: order.numeroPedido,
        dataMovimentacao: nowIso
      });
    });

    if (newMovements.length === 0) return;

    await applyAndPersistStockDelta(
      updatedStock,
      touchedKeys,
      newMovements,
      'Erro ao baixar/estornar estoque do pedido'
    );
  };

  const handleSaveOrder = async (newOrder: Order, options?: SaveOrderOptions) => {
    const previousOrder = orders.find(o => o.id === newOrder.id);
    const statusChanged = !previousOrder || previousOrder.status !== newOrder.status;

    // 1. Optimistic local update
    setOrders(prev => {
      const exists = prev.some(o => o.id === newOrder.id);
      if (exists) {
        return prev.map(o => o.id === newOrder.id ? newOrder : o);
      }
      return [newOrder, ...prev];
    });
    setSelectedOrder(newOrder);

    if (!options?.skipStockMovement) {
      await syncOrderDeliveryStock(newOrder, previousOrder?.status, newOrder.status);
    }

    if (
      newOrder.status === 'CANCELADO' &&
      (!previousOrder ||
        previousOrder.status !== 'CANCELADO' ||
        previousOrder.motivoCancelamento !== newOrder.motivoCancelamento)
    ) {
      const reasonTxt = (newOrder.motivoCancelamento || '').trim();
      void recordActivityNotice({
        tipo: 'PEDIDO_CANCELADO',
        severidade: 'ALERTA',
        titulo: `Ih, melou o caramelo! Pedido ${newOrder.numeroPedido} cancelado`,
        mensagem: reasonTxt
          ? `${newOrder.clienteNome} (R$ ${formatCurrencyBR(newOrder.valorTotal)}) — Motivo: "${reasonTxt}"`
          : `${newOrder.clienteNome} (R$ ${formatCurrencyBR(newOrder.valorTotal)})`,
        unidadeId: newOrder.unidadeOrigemId,
        referenciaId: newOrder.id,
      });
    } else if (!previousOrder) {
      const isRep =
        newOrder.numeroPedido.toUpperCase().startsWith('#REP-') ||
        (newOrder.observacoes || '').includes('Reposição');
      const totalQty = (newOrder.itens || []).reduce((s, i) => s + (Number(i.quantidade) || 0), 0);
      if (isRep) {
        void recordActivityNotice({
          tipo: 'PEDIDO_REPOSICAO',
          severidade: 'DESTAQUE',
          titulo: `Alô ateliê! Reposição ${newOrder.numeroPedido} solicitada`,
          mensagem: `${totalQty} unidade(s) para abastecer a loja ${units.find(u => u.id === newOrder.unidadeOrigemId)?.nome || ''}.`,
          unidadeId: newOrder.unidadeOrigemId,
          referenciaId: newOrder.id,
        });
      } else if (!newOrder.bonificado && (totalQty >= LARGE_ORDER_MIN_QTY || newOrder.valorTotal >= LARGE_ORDER_MIN_VALUE)) {
        void recordActivityNotice({
          tipo: 'PEDIDO_GRANDE',
          severidade: 'DESTAQUE',
          titulo: `Encomendão no radar! ${newOrder.numeroPedido} de ${newOrder.clienteNome}`,
          mensagem: `${totalQty} unidade(s) • R$ ${formatCurrencyBR(newOrder.valorTotal)} — capricha nos laços!`,
          unidadeId: newOrder.unidadeOrigemId,
          referenciaId: newOrder.id,
        });
      }
    }

    const syncBonificadoFinancialRecord = async (targetOrder: Order) => {
      if (targetOrder.status === 'CANCELADO') {
        return;
      }
      const channels =
        financialChannels.length > 0
          ? financialChannels
          : DEFAULT_FINANCIAL_PAYMENT_CHANNELS;
      const existing = financialRecords.find(r => r.pedidoId === targetOrder.id);

      if (!targetOrder.bonificado || Number(targetOrder.valorTotal || 0) > 0.009) {
        if (existing && existing.nfStatus !== 'EMITIDA') {
          const entries =
            existing.lancamentos && existing.lancamentos.length > 0
              ? existing.lancamentos
              : [];
          const hasBonif = hasFinancialBonificadoEntry(existing, channels);
          const nonBonifCash = entries
            .filter(e => !isEntryBonificado(e, channels))
            .reduce((s, e) => s + Math.max(0, Number(e.valor) || 0), 0);
          if (hasBonif && nonBonifCash <= 0.009) {
            const reverted: OrderFinancialRecord = {
              ...existing,
              conciliacaoStatus: 'PENDENTE',
              meioPagamentoId: undefined,
              meioPagamentoNome: undefined,
              dataPagamento: '',
              dataExtrato: '',
              valorConciliado: 0,
              lancamentos: [],
              referenciaExtrato: '',
              nfStatus: 'PENDENTE',
              updatedAt: new Date().toISOString(),
            };
            setFinancialRecords(prev =>
              prev.map(r => (r.pedidoId === reverted.pedidoId ? reverted : r))
            );
            if (isSupabaseOnline) {
              try {
                const savedRec = await SupabaseService.saveOrderFinancialRecord(reverted);
                setFinancialRecords(prev =>
                  prev.map(r => (r.pedidoId === savedRec.pedidoId ? savedRec : r))
                );
              } catch (err) {
                console.error('Erro ao reverter conciliação automática de bonificação:', err);
              }
            }
          }
        }
        return;
      }

      const bonifChannel =
        channels.find(c => c.categoria === 'BONIFICADO') ||
        DEFAULT_FINANCIAL_PAYMENT_CHANNELS.find(c => c.categoria === 'BONIFICADO') ||
        channels[0];
      const existingBonifEntry = existing?.lancamentos?.find(
        e => e.meioPagamentoNome?.toLowerCase().includes('bonificad')
      );
      const motivoLabel = getBonificadoMotivoLabel(targetOrder.bonificadoMotivo);
      const record: OrderFinancialRecord = {
        id: existing?.id || `fin-${targetOrder.id}`,
        pedidoId: targetOrder.id,
        conciliacaoStatus: 'CONCILIADO',
        meioPagamentoId: bonifChannel?.id,
        meioPagamentoNome: bonifChannel?.nome || 'Bonificado',
        dataPagamento: toLocalDateInput(targetOrder.dataPedido),
        dataExtrato: '',
        valorConciliado: 0,
        lancamentos: [
          {
            id: existingBonifEntry?.id || `ent-bonif-${targetOrder.id}`,
            dataPagamento: toLocalDateInput(targetOrder.dataPedido),
            dataExtrato: '',
            meioPagamentoId: bonifChannel?.id,
            meioPagamentoNome: bonifChannel?.nome || 'Bonificado',
            valor: 0,
            referenciaExtrato: motivoLabel,
          },
        ],
        referenciaExtrato: motivoLabel,
        nfStatus: existing?.nfStatus === 'EMITIDA' ? 'EMITIDA' : 'DISPENSADA',
        observacoes: existing?.observacoes,
        updatedAt: new Date().toISOString(),
      };

      setFinancialRecords(prev => {
        const exists = prev.some(r => r.pedidoId === record.pedidoId);
        return exists
          ? prev.map(r => (r.pedidoId === record.pedidoId ? record : r))
          : [record, ...prev];
      });

      if (isSupabaseOnline) {
        try {
          const savedRec = await SupabaseService.saveOrderFinancialRecord(record);
          setFinancialRecords(prev =>
            prev.map(r => (r.pedidoId === savedRec.pedidoId ? savedRec : r))
          );
        } catch (err) {
          console.error('Erro ao auto-conciliar pedido bonificado no Financeiro:', err);
        }
      }
    };

    if (newOrder.bonificado && (!previousOrder || !previousOrder.bonificado)) {
      void recordActivityNotice({
        tipo: 'PEDIDO_BONIFICADO',
        severidade: 'DESTAQUE',
        titulo: `Cortesia registrada! Pedido ${newOrder.numeroPedido}`,
        mensagem: `${newOrder.clienteNome} • ${getBonificadoMotivoLabel(newOrder.bonificadoMotivo)} (valor comercial R$ ${formatCurrencyBR(getOrderBonifiedCommercialValue(newOrder))})`,
        unidadeId: newOrder.unidadeOrigemId,
        referenciaId: newOrder.id,
      });
    }

    const shouldNotifyWhatsApp =
      statusChanged && !isCardapioDigitalOpen && !options?.skipWhatsAppNotification;
    const waCfg = shouldNotifyWhatsApp ? getWhatsAppAutomationSettings() : null;
    if (waCfg && !waCfg.apiEnabled && waCfg.autoPromptOnStatusChange) {
      setPromptCopied(false);
      setStatusNotificationPrompt({ order: newOrder, status: newOrder.status });
    }

    // 2. Persist to Supabase
    let persistedOrder: Order = newOrder;
    if (isSupabaseOnline) {
      savingOrderLockRef.current = true;
      try {
        const saved = await SupabaseService.saveOrder(newOrder);
        persistedOrder = saved;
        setOrders(prev =>
          prev.map(o =>
            o.id === newOrder.id || o.numeroPedido === saved.numeroPedido ? saved : o
          )
        );
        setSelectedOrder(saved);
        setStatusNotificationPrompt(prev =>
          prev && prev.order.id === newOrder.id ? { ...prev, order: saved } : prev
        );
        if (waCfg && waCfg.apiEnabled && waCfg.apiEndpointUrl.trim()) {
          const msg = formatStatusNotificationMessage(saved, saved.status, products, units, waCfg);
          dispatchWhatsAppMessage(saved.clienteTelefone, msg, waCfg);
        }
        await syncBonificadoFinancialRecord(saved);
      } catch (err) {
        console.error('Erro ao salvar pedido no Supabase:', err);
        if (waCfg && waCfg.apiEnabled && waCfg.apiEndpointUrl.trim()) {
          const msg = formatStatusNotificationMessage(newOrder, newOrder.status, products, units, waCfg);
          dispatchWhatsAppMessage(newOrder.clienteTelefone, msg, waCfg);
        }
      } finally {
        setTimeout(() => {
          savingOrderLockRef.current = false;
        }, 600);
      }
    }

    if (options?.sourceLeadId) {
      const sourceLead = crmLeads.find(l => l.id === options.sourceLeadId);
      if (sourceLead) {
        const orderPhoneKey = normalizePhoneForWhatsApp(persistedOrder.clienteTelefone || '');
        const matchedCustomer =
          customers.find(c => c.id === sourceLead.clienteId) ||
          customers.find(c => normalizePhoneForWhatsApp(c.telefone) === orderPhoneKey);
        let linkedCustomerId = matchedCustomer?.id;
        if (!linkedCustomerId) {
          const newCust: Customer = {
            id: `cli-${Date.now()}`,
            nome: persistedOrder.clienteNome || sourceLead.clienteNome,
            telefone: persistedOrder.clienteTelefone || sourceLead.clienteTelefone,
            endereco: persistedOrder.enderecoEntrega || persistedOrder.clienteEndereco || '',
            createdAt: new Date().toISOString(),
          };
          if (isSupabaseOnline) {
            try {
              const savedCust = await SupabaseService.saveCustomer(newCust);
              linkedCustomerId = savedCust.id;
              setCustomers(prev => (prev.some(c => c.id === savedCust.id) ? prev : [...prev, savedCust]));
            } catch {
              linkedCustomerId = newCust.id;
            }
          } else {
            linkedCustomerId = newCust.id;
          }
        }
        const nowIso = new Date().toISOString();
        const isOrderConfirmedForClose =
          persistedOrder.status !== 'PENDENTE' && persistedOrder.status !== 'CANCELADO';
        await handleSaveCrmLead({
          ...sourceLead,
          clienteId: linkedCustomerId,
          etapa: isOrderConfirmedForClose ? FIXED_STAGE_WON : sourceLead.etapa,
          pedidoConvertidoId: persistedOrder.id,
          ultimoContatoEm: nowIso,
          updatedAt: nowIso,
        });
      }
    } else {
      if (waCfg && waCfg.apiEnabled && waCfg.apiEndpointUrl.trim()) {
        const msg = formatStatusNotificationMessage(newOrder, newOrder.status, products, units, waCfg);
        dispatchWhatsAppMessage(newOrder.clienteTelefone, msg, waCfg);
      }
      await syncBonificadoFinancialRecord(newOrder);
    }
  };

  const handleDeleteOrder = async (orderId: string, forceCancelFirst = false) => {
    const target = orders.find(o => o.id === orderId);
    if (!target) return;
    if (target.status !== 'PENDENTE' && target.status !== 'CANCELADO' && !forceCancelFirst) return;

    if (target.status === 'ENTREGUE') {
      await syncOrderDeliveryStock(target, 'ENTREGUE', 'CANCELADO');
    }

    setOrders(prev => prev.filter(o => o.id !== orderId));
    setFinancialRecords(prev => prev.filter(r => r.pedidoId !== orderId));
    setSelectedOrder(prev => (prev?.id === orderId ? undefined : prev));

    void recordActivityNotice({
      tipo: 'PEDIDO_EXCLUIDO',
      severidade: 'INFO',
      titulo: `Pedido ${target.numeroPedido} removido da fila`,
      mensagem: `${target.clienteNome} • Status anterior: ${target.status} (R$ ${formatCurrencyBR(target.valorTotal)}).`,
      unidadeId: target.unidadeOrigemId,
      referenciaId: target.id,
    });

    if (isSupabaseOnline) {
      try {
        await SupabaseService.deleteOrder(orderId, forceCancelFirst && target.status !== 'CANCELADO');
      } catch (err) {
        console.error('Erro ao excluir pedido no Supabase:', err);
      }
    }
  };

  const handleUpdateOrderStatus = async (orderId: string, status: OrderStatus) => {
    const targetOrder = orders.find(o => o.id === orderId);
    const updatedOrder = targetOrder ? { ...targetOrder, status } : undefined;

    // 1. Optimistic local update
    setOrders(prev => prev.map(o => o.id === orderId ? { ...o, status } : o));

    if (targetOrder) {
      await syncOrderDeliveryStock(targetOrder, targetOrder.status, status);
      if (status === 'CANCELADO' && targetOrder.status !== 'CANCELADO') {
        const reasonTxt = (targetOrder.motivoCancelamento || '').trim();
        void recordActivityNotice({
          tipo: 'PEDIDO_CANCELADO',
          severidade: 'ALERTA',
          titulo: `Ih, melou o caramelo! Pedido ${targetOrder.numeroPedido} cancelado`,
          mensagem: reasonTxt
            ? `${targetOrder.clienteNome} (R$ ${formatCurrencyBR(targetOrder.valorTotal)}) — Motivo: "${reasonTxt}"`
            : `${targetOrder.clienteNome} (R$ ${formatCurrencyBR(targetOrder.valorTotal)})`,
          unidadeId: targetOrder.unidadeOrigemId,
          referenciaId: targetOrder.id,
        });
      }
    }

    // 2. Trigger WhatsApp status notification prompt or background API dispatch
    if (updatedOrder) {
      const waCfg = getWhatsAppAutomationSettings();
      if (waCfg.apiEnabled && waCfg.apiEndpointUrl.trim()) {
        const msg = formatStatusNotificationMessage(updatedOrder, status, products, units, waCfg);
        dispatchWhatsAppMessage(updatedOrder.clienteTelefone, msg, waCfg);
      } else if (waCfg.autoPromptOnStatusChange) {
        setPromptCopied(false);
        setStatusNotificationPrompt({ order: updatedOrder, status });
      }
    }

    // 3. Persist to Supabase
    if (isSupabaseOnline) {
      try {
        await SupabaseService.updateOrderStatus(orderId, status);
      } catch (err) {
        console.error('Erro ao atualizar status do pedido no Supabase:', err);
      }
    }
  };

  // Handlers for Products
  const handleSaveProduct = async (prod: Product) => {
    setProducts(prev => {
      const exists = prev.some(p => p.id === prod.id);
      if (exists) {
        return prev.map(p => p.id === prod.id ? prod : p);
      }
      return [...prev, prod];
    });

    if (isSupabaseOnline) {
      const key = prod.id || prod.sku;
      const seq = (productSaveSeqRef.current.get(key) || 0) + 1;
      productSaveSeqRef.current.set(key, seq);
      const prevChain = productSaveQueueRef.current.get(key) || Promise.resolve();
      const nextChain = prevChain
        .catch(() => {})
        .then(async () => {
          const saved = await SupabaseService.saveProduct(prod);
          if (productSaveSeqRef.current.get(key) === seq) {
            setProducts(prev =>
              prev.map(p => (p.id === prod.id || p.sku === saved.sku ? saved : p))
            );
          }
        })
        .catch(err => {
          console.error('Erro ao salvar produto no Supabase:', err);
        });
      productSaveQueueRef.current.set(key, nextChain);
      await nextChain;
    }
  };

  const handleDeleteProduct = async (productId: string) => {
    setProducts(prev => prev.filter(p => p.id !== productId));
    if (isSupabaseOnline) {
      try {
        await SupabaseService.deleteProduct(productId);
      } catch (err) {
        console.error('Erro ao excluir produto no Supabase:', err);
      }
    }
  };

  const handleBatchImportProducts = async (newProducts: Product[]) => {
    setProducts(prev => {
      const existingSkus = new Set(prev.map(p => p.sku));
      const filteredNew = newProducts.filter(p => !existingSkus.has(p.sku));
      return [...prev, ...filteredNew];
    });

    if (isSupabaseOnline) {
      for (const p of newProducts) {
        try {
          await SupabaseService.saveProduct(p);
        } catch (e) {
          console.error(e);
        }
      }
      loadDataFromSupabase();
    }
  };

  // Handlers for Categories
  const handleSaveCategory = async (cat: Category) => {
    setCategories(prev => [...prev, cat]);
    if (isSupabaseOnline) {
      try {
        const saved = await SupabaseService.saveCategory(cat);
        setCategories(prev => prev.map(c => c.nome === saved.nome ? saved : c));
      } catch (err) {
        console.error('Erro ao salvar categoria no Supabase:', err);
      }
    }
  };

  const handleDeleteCategory = async (catId: string) => {
    setCategories(prev => prev.filter(c => c.id !== catId));
    if (isSupabaseOnline) {
      try {
        await SupabaseService.deleteCategory(catId);
      } catch (err) {
        console.error('Erro ao deletar categoria no Supabase:', err);
      }
    }
  };

  // Handlers for Custom Digital Menus
  const handleSaveDigitalMenu = async (menu: DigitalMenu) => {
    setDigitalMenus(prev => {
      const exists = prev.some(m => m.id === menu.id || m.slug === menu.slug);
      const next = exists
        ? prev.map(m => (m.id === menu.id || m.slug === menu.slug ? menu : m))
        : [...prev, menu];
      AppStorage.saveDigitalMenus(next);
      return next;
    });
    if (isSupabaseOnline) {
      try {
        const saved = await SupabaseService.saveDigitalMenu(menu);
        setDigitalMenus(prev => {
          const next = prev.map(m => (m.id === menu.id || m.slug === saved.slug ? saved : m));
          AppStorage.saveDigitalMenus(next);
          return next;
        });
      } catch (err) {
        console.error('Erro ao salvar cardápio no Supabase:', err);
      }
    }
  };

  const handleDeleteDigitalMenu = async (menuId: string) => {
    setDigitalMenus(prev => {
      const next = prev.filter(m => m.id !== menuId);
      AppStorage.saveDigitalMenus(next);
      return next;
    });
    setProducts(prev =>
      prev.map(p =>
        Array.isArray(p.cardapioIds) && p.cardapioIds.includes(menuId)
          ? { ...p, cardapioIds: p.cardapioIds.filter(id => id !== menuId) }
          : p
      )
    );
    if (isSupabaseOnline) {
      try {
        await SupabaseService.deleteDigitalMenu(menuId);
      } catch (err) {
        console.error('Erro ao deletar cardápio no Supabase:', err);
      }
    }
  };

  // Handlers for Delivery Fee Zones (Taxas por Bairro / CEP)
  const handleSaveDeliveryFeeZone = async (zone: DeliveryFeeZone) => {
    setDeliveryFeeZones(prev => {
      const exists = prev.some(z => z.id === zone.id);
      return exists ? prev.map(z => (z.id === zone.id ? zone : z)) : [...prev, zone];
    });
    if (isSupabaseOnline) {
      try {
        const saved = await SupabaseService.saveDeliveryFeeZone(zone);
        setDeliveryFeeZones(prev => {
          const existsBySaved = prev.some(z => z.id === saved.id || z.id === zone.id);
          if (!existsBySaved) return [...prev, saved];
          return prev.map(z => (z.id === zone.id || z.id === saved.id ? saved : z));
        });
      } catch (err) {
        console.error('Erro ao salvar zona de entrega no Supabase:', err);
        throw err;
      }
    }
  };

  const handleDeleteDeliveryFeeZone = async (zoneId: string) => {
    setDeliveryFeeZones(prev => prev.filter(z => z.id !== zoneId));
    if (isSupabaseOnline) {
      try {
        await SupabaseService.deleteDeliveryFeeZone(zoneId);
      } catch (err) {
        console.error('Erro ao excluir zona de entrega no Supabase:', err);
      }
    }
  };

  // Handlers for Units (N-Lojas)
  const handleSaveUnit = async (unit: StoreUnit) => {
    setUnits(prev => {
      const exists = prev.some(u => u.id === unit.id);
      if (exists) {
        return prev.map(u => u.id === unit.id ? unit : u);
      }
      return [...prev, unit];
    });

    if (isSupabaseOnline) {
      try {
        const saved = await SupabaseService.saveUnit(unit);
        setUnits(prev => prev.map(u => u.codigo === saved.codigo ? saved : u));
      } catch (err) {
        console.error('Erro ao salvar unidade no Supabase:', err);
      }
    }
  };

  const handleDeleteUnit = async (unitId: string) => {
    setUnits(prev => prev.filter(u => u.id !== unitId));
    if (isSupabaseOnline) {
      try {
        await SupabaseService.deleteUnit(unitId);
      } catch (err) {
        console.error('Erro ao deletar unidade no Supabase:', err);
      }
    }
  };

  // Handlers for Full Backup Restore
  const handleRestoreFullBackup = (data: FullBackupPayload) => {
    if (data.units && data.units.length > 0) setUnits(data.units);
    if (data.categories && data.categories.length > 0) setCategories(data.categories);
    if (data.digitalMenus && data.digitalMenus.length > 0) {
      setDigitalMenus(data.digitalMenus);
      if (isSupabaseOnline) {
        void Promise.all(
          data.digitalMenus.map(menu =>
            SupabaseService.saveDigitalMenu(menu).catch(err =>
              console.error('Erro ao restaurar cardápio digital:', err)
            )
          )
        );
      }
    }
    if (data.products && data.products.length > 0) setProducts(data.products);
    if (data.orders && data.orders.length > 0) setOrders(data.orders);
    if (data.stock && data.stock.length > 0) setStock(data.stock);
    if (data.stockMovements && data.stockMovements.length > 0) setStockMovements(data.stockMovements);
    if (data.customers && data.customers.length > 0) setCustomers(data.customers);
    if (data.productionOrders && data.productionOrders.length > 0) setProductionOrders(data.productionOrders);
    if (data.users && data.users.length > 0) setUsers(data.users);
    if (data.financialChannels && data.financialChannels.length > 0) setFinancialChannels(data.financialChannels);
    if (data.financialRecords && data.financialRecords.length > 0) setFinancialRecords(data.financialRecords);
    if (data.crmLeads && data.crmLeads.length > 0) setCrmLeads(data.crmLeads);
    if (data.crmInteractions && data.crmInteractions.length > 0) setCrmInteractions(data.crmInteractions);
    if (data.crmProspects && data.crmProspects.length > 0) setCrmProspects(data.crmProspects);
    if (data.crmProspectQueue && data.crmProspectQueue.length > 0) setCrmProspectQueue(data.crmProspectQueue);
    if (data.appConfigs) {
      if (data.appConfigs[CRM_STAGES_CONFIG_KEY]) {
        const normalizedStages = normalizeCrmStagesConfig(data.appConfigs[CRM_STAGES_CONFIG_KEY]);
        setCrmStagesConfig(normalizedStages);
        if (isSupabaseOnline) {
          void SupabaseService.saveAppConfig(CRM_STAGES_CONFIG_KEY, normalizedStages).catch(err =>
            console.warn('Falha ao restaurar estágios do CRM:', err)
          );
        }
      }
      if (data.appConfigs[CRM_REGUAS_CONFIG_KEY]) {
        const normalizedReguas = normalizeCrmReguasConfig(data.appConfigs[CRM_REGUAS_CONFIG_KEY]);
        setCrmReguasConfig(normalizedReguas);
        if (isSupabaseOnline) {
          void SupabaseService.saveAppConfig(CRM_REGUAS_CONFIG_KEY, normalizedReguas).catch(err =>
            console.warn('Falha ao restaurar regras do CRM:', err)
          );
        }
      }
      if (data.appConfigs[CRM_PROSPECCAO_CONFIG_KEY]) {
        const normalizedProspeccao = normalizeCrmProspeccaoConfig(data.appConfigs[CRM_PROSPECCAO_CONFIG_KEY]);
        setCrmProspeccaoConfig(normalizedProspeccao);
        if (isSupabaseOnline) {
          void SupabaseService.saveAppConfig(CRM_PROSPECCAO_CONFIG_KEY, normalizedProspeccao).catch(err =>
            console.warn('Falha ao restaurar config de prospecção do CRM:', err)
          );
        }
      }
      if (data.appConfigs.revenue_goals && typeof data.appConfigs.revenue_goals === 'object') {
        handleSaveRevenueGoals(data.appConfigs.revenue_goals as MonthlyRevenueGoals);
      }
      if (data.appConfigs.cardapio_intro_config && typeof data.appConfigs.cardapio_intro_config === 'object') {
        handleSaveCardapioIntroConfig(data.appConfigs.cardapio_intro_config as CardapioIntroConfig);
      }
      if (data.appConfigs.cardapio_thankyou_config && typeof data.appConfigs.cardapio_thankyou_config === 'object') {
        handleSaveCardapioThankYouConfig(data.appConfigs.cardapio_thankyou_config as CardapioThankYouConfig);
      }
      if (data.appConfigs.public_checkout_options && typeof data.appConfigs.public_checkout_options === 'object') {
        const mergedOpts = applyPublicCheckoutOptionsToLocalSettings(
          data.appConfigs.public_checkout_options as Partial<PublicCheckoutOptions>
        );
        if (isSupabaseOnline) {
          void SupabaseService.saveAppConfig(
            PUBLIC_CHECKOUT_OPTIONS_CONFIG_KEY,
            extractPublicCheckoutOptions(mergedOpts)
          ).catch(err => console.warn('Falha ao restaurar opções públicas de checkout:', err));
        }
      }
      if (data.appConfigs.whatsapp_templates && typeof data.appConfigs.whatsapp_templates === 'object') {
        const mergedTpl = applyWhatsAppTemplatesConfigToLocalSettings(
          data.appConfigs.whatsapp_templates as Partial<WhatsAppTemplatesConfig>
        );
        if (isSupabaseOnline) {
          void SupabaseService.saveAppConfig(
            WHATSAPP_TEMPLATES_CONFIG_KEY,
            extractWhatsAppTemplatesConfig(mergedTpl)
          ).catch(err => console.warn('Falha ao restaurar templates de WhatsApp:', err));
        }
      }
      if (data.appConfigs.database_environment !== undefined && databaseEnvironment !== 'PRODUCAO') {
        handleSaveDatabaseEnvironment(normalizeDatabaseEnvironment(data.appConfigs.database_environment));
      }
    }
    if (data.deliveryFeeZones && data.deliveryFeeZones.length > 0) {
      if (isSupabaseOnline) {
        void SupabaseService.saveDeliveryFeeZones(data.deliveryFeeZones)
          .then(() => SupabaseService.getTypedDeliveryFeeZones())
          .then(setDeliveryFeeZones)
          .catch(err => console.error('Erro ao restaurar taxas de entrega por bairro:', err));
      } else {
        setDeliveryFeeZones(
          data.deliveryFeeZones.map((z: any, idx: number) => ({
            id: String(z.id || `zone-restored-${idx}`),
            unidadeAtendimentoId: String(z.unidade_atendimento_id || z.unidadeAtendimentoId || ''),
            bairro: String(z.bairro || ''),
            bairroNormalizado: String(z.bairro_normalizado || z.bairroNormalizado || ''),
            cepPrefixo: z.cep_prefixo || z.cepPrefixo || undefined,
            taxaEntrega: Number(z.taxa_entrega ?? z.taxaEntrega ?? 0),
            tempoEstimadoMinutos:
              z.tempo_estimado_minutos !== undefined
                ? Number(z.tempo_estimado_minutos)
                : z.tempoEstimadoMinutos !== undefined
                ? Number(z.tempoEstimadoMinutos)
                : 45,
            ativo: z.ativo !== false,
          }))
        );
      }
    }
  };

  // Handlers for Financeiro (Conciliação Bancária, NF & Meios de Pagamento)
  const handleSaveFinancialRecord = async (
    record: OrderFinancialRecord,
    orderPaymentSync?: { statusPagamento: PaymentStatus; valorPago: number }
  ) => {
    setFinancialRecords(prev => {
      const exists = prev.some(r => r.pedidoId === record.pedidoId);
      if (exists) {
        return prev.map(r => (r.pedidoId === record.pedidoId ? record : r));
      }
      return [record, ...prev];
    });

    if (orderPaymentSync) {
      const targetOrder = orders.find(o => o.id === record.pedidoId);
      if (targetOrder) {
        await handleSaveOrder({
          ...targetOrder,
          statusPagamento: orderPaymentSync.statusPagamento,
          valorPago: orderPaymentSync.valorPago
        });
      }
    }

    if (isSupabaseOnline) {
      try {
        const saved = await SupabaseService.saveOrderFinancialRecord(record);
        setFinancialRecords(prev =>
          prev.map(r => (r.pedidoId === saved.pedidoId ? saved : r))
        );
      } catch (err) {
        console.error('Erro ao salvar registro financeiro no Supabase:', err);
      }
    }
  };

  const handleSaveFinancialChannel = async (
    channel: FinancialPaymentChannel
  ): Promise<FinancialPaymentChannel> => {
    setFinancialChannels(prev => {
      const exists = prev.some(
        c =>
          c.id === channel.id ||
          c.nome.toLowerCase() === channel.nome.trim().toLowerCase()
      );
      if (exists) {
        return prev.map(c =>
          c.id === channel.id ||
          c.nome.toLowerCase() === channel.nome.trim().toLowerCase()
            ? channel
            : c
        );
      }
      return [...prev, channel];
    });

    if (isSupabaseOnline) {
      try {
        const saved = await SupabaseService.saveFinancialPaymentChannel(channel);
        setFinancialChannels(prev =>
          prev.map(c =>
            c.id === channel.id ||
            c.nome.toLowerCase() === saved.nome.toLowerCase()
              ? saved
              : c
          )
        );
        return saved;
      } catch (err) {
        console.error('Erro ao salvar meio de pagamento no Supabase:', err);
      }
    }
    return channel;
  };

  const handleDeleteFinancialChannel = async (channelId: string) => {
    setFinancialChannels(prev => prev.filter(c => c.id !== channelId));
    if (isSupabaseOnline) {
      try {
        await SupabaseService.deleteFinancialPaymentChannel(channelId);
      } catch (err) {
        console.error('Erro ao excluir meio de pagamento no Supabase:', err);
      }
    }
  };

  const handleSaveUserProfile = async (profile: UserProfile) => {
    setUserProfile(profile);
    if (!SupabaseService.isConfigured()) {
      AppStorage.saveUserProfile(profile);
    }
    await handleSaveUser(profile);
  };

  // Handlers for Users Management
  const handleSaveUser = async (user: UserProfile) => {
    const normalizedEmail = user.email.trim().toLowerCase();
    const isBrandNewUser = !users.some(
      u => (user.id && u.id === user.id) || u.email.toLowerCase() === normalizedEmail
    );
    setUsers(prev => {
      const exists = prev.some(u => (user.id && u.id === user.id) || u.email.toLowerCase() === normalizedEmail);
      const next = exists
        ? prev.map(u => ((user.id && u.id === user.id) || u.email.toLowerCase() === normalizedEmail ? user : u))
        : [user, ...prev];
      if (!SupabaseService.isConfigured()) {
        AppStorage.saveUsers(next);
      }
      return next;
    });

    if (isBrandNewUser) {
      void recordActivityNotice({
        tipo: 'NOVO_USUARIO',
        severidade: 'DESTAQUE',
        titulo: `Bem-vindo(a) ao time doce! Novo usuário: ${user.nome}`,
        mensagem: `${user.nome} (${user.email}) entrou para a equipe com perfil ${user.role}.`,
        unidadeId: user.unidadePadraoId,
        referenciaId: normalizedEmail,
      });
    }

    if (isSupabaseOnline) {
      try {
        const saved = await SupabaseService.saveUser(user);
        setUsers(prev => {
          const next = prev.map(u => ((u.id === user.id || u.email.toLowerCase() === normalizedEmail) ? saved : u));
          if (!SupabaseService.isConfigured()) {
            AppStorage.saveUsers(next);
          }
          return next;
        });
      } catch (err) {
        console.error('Erro ao salvar usuário no BD:', err);
      }
    }
  };

  const handleToggleUserActive = async (userIdOrEmail: string, ativo: boolean) => {
    const targetUser = users.find(u => u.id === userIdOrEmail || u.email === userIdOrEmail);
    if (
      !ativo &&
      targetUser &&
      targetUser.role === 'ADMIN' &&
      targetUser.crmHabilitado !== false &&
      !canDisableUserCrm(targetUser, users)
    ) {
      alert('Pelo menos um administrador ativo deve manter acesso ao CRM.');
      return;
    }
    if (!ativo && targetUser && !canDisableUserConfiguracoes(targetUser, users)) {
      alert('Pelo menos um administrador ativo deve manter acesso à tela de Configurações.');
      return;
    }
    setUsers(prev => {
      const next = prev.map(u => (u.id === userIdOrEmail || u.email === userIdOrEmail ? { ...u, ativo } : u));
      if (!SupabaseService.isConfigured()) {
        AppStorage.saveUsers(next);
      }
      return next;
    });

    if (targetUser) {
      void recordActivityNotice({
        tipo: 'USUARIO_STATUS',
        severidade: 'INFO',
        titulo: `Usuário ${targetUser.nome} ${ativo ? 'reativado' : 'desativado'}`,
        mensagem: `Acesso de ${targetUser.email} atualizado para ${ativo ? 'Ativo' : 'Inativo'}.`,
        referenciaId: targetUser.id || targetUser.email,
      });
    }

    if (isSupabaseOnline) {
      try {
        await SupabaseService.toggleUserActive(userIdOrEmail, ativo);
      } catch (err) {
        console.error('Erro ao alterar status do usuário no BD:', err);
      }
    }
  };

  const handleToggleUserCrm = async (userIdOrEmail: string, crmHabilitado: boolean) => {
    const targetUser = users.find(u => u.id === userIdOrEmail || u.email === userIdOrEmail);
    if (!crmHabilitado && targetUser && !canDisableUserCrm(targetUser, users)) {
      alert('Pelo menos um administrador ativo deve manter acesso ao CRM.');
      return;
    }

    const previousUsers = users;
    setUsers(prev => {
      const next = prev.map(u => {
        if (u.id !== userIdOrEmail && u.email !== userIdOrEmail) return u;
        const nextVal = u.role === 'CONFEITEIRO' ? false : crmHabilitado;
        return { ...u, crmHabilitado: nextVal };
      });
      if (!SupabaseService.isConfigured()) {
        AppStorage.saveUsers(next);
      }
      return next;
    });

    if (isSupabaseOnline) {
      try {
        await SupabaseService.toggleUserCrm(userIdOrEmail, crmHabilitado);
      } catch (err: any) {
        console.error('Erro ao alterar acesso ao CRM do usuário no BD:', err);
        setUsers(previousUsers);
        alert(err?.message || 'Não foi possível alterar o acesso ao CRM.');
      }
    }
  };

  const handleRefreshAuth = async () => {
    setIsOperatorAuthenticated(true);
    if (SupabaseService.isConfigured()) {
      const user = await SupabaseService.getCurrentUser();
      setSupabaseUser(user);
      await loadDataFromSupabase(true);
    }
  };

  // Handler for Production Orders + Per-Item Automatic Stock Movement & Central -> Store Transfer
  const handleSaveProductionOrder = async (po: ProductionOrder) => {
    const previousPO = productionOrders.find(p => p.codigoOrdem === po.codigoOrdem);
    const centralUnitId = units.find(u => u.tipo === 'CENTRAL')?.id || po.unidadeId;
    const isManual = po.codigoOrdem.startsWith('OP-MANUAL-');
    const targetMovements: StockMovement[] = [];
    const touchedKeys = new Set<string>();
    let updatedStock = [...stock];
    let movedAny = false;
    const nowIso = new Date().toISOString();

    const getOrderDestinationsForItem = (produtoId: string, totalQty: number, fallbackUnitId?: string) => {
      if (isManual || fallbackUnitId) {
        return [{ unitId: fallbackUnitId || po.unidadeId, qty: totalQty }];
      }
      const getLocalDate = (iso: string) => {
        const d = new Date(iso);
        const offset = d.getTimezoneOffset() * 60000;
        return new Date(d.getTime() - offset).toISOString().split('T')[0];
      };
      const getShift = (iso: string): 'MANHA' | 'TARDE' | 'NOITE' => {
        const h = new Date(iso).getHours();
        return h < 12 ? 'MANHA' : h < 18 ? 'TARDE' : 'NOITE';
      };

      const byUnit = new Map<string, number>();
      orders
        .filter(
          o =>
            o.status !== 'PENDENTE' &&
            o.status !== 'CANCELADO' &&
            o.status !== 'ENTREGUE' &&
            getLocalDate(o.dataHoraEntrega) === po.dataProducao &&
            getShift(o.dataHoraEntrega) === po.turno
        )
        .forEach(o => {
          const itemQty = o.itens
            .filter(i => i.produtoId === produtoId)
            .reduce((s, i) => s + i.quantidade, 0);
          if (itemQty > 0) {
            byUnit.set(o.unidadeOrigemId, (byUnit.get(o.unidadeOrigemId) || 0) + itemQty);
          }
        });

      if (byUnit.size === 0) {
        return [{ unitId: centralUnitId, qty: totalQty }];
      }
      return Array.from(byUnit.entries()).map(([unitId, qty]) => ({ unitId, qty }));
    };

    po.itens.forEach(item => {
      const prevSt: ProductionStatus =
        previousPO?.itemStatuses?.[item.produtoId] || previousPO?.status || 'PLANEJADA';
      const nextSt: ProductionStatus =
        po.itemStatuses?.[item.produtoId] || po.status;
      const prevQty = previousPO?.itens.find(i => i.produtoId === item.produtoId)?.quantidadeProduzida || 0;
      const nextQty = item.quantidadeProduzida || item.quantidadePlanejada || 0;

      const becameConcluded = prevSt !== 'CONCLUIDA' && nextSt === 'CONCLUIDA';
      const revertedFromConcluded = prevSt === 'CONCLUIDA' && nextSt !== 'CONCLUIDA';
      const deltaWhileConcluded = prevSt === 'CONCLUIDA' && nextSt === 'CONCLUIDA' ? nextQty - prevQty : 0;

      if (becameConcluded && nextQty > 0 && centralUnitId) {
        movedAny = true;
        touchedKeys.add(stockReservationKey(centralUnitId, item.produtoId));
        updatedStock = adjustStockBatch(updatedStock, centralUnitId, item.produtoId, nextQty);
        targetMovements.push({
          id: `mov-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          unidadeId: centralUnitId,
          produtoId: item.produtoId,
          tipo: 'ENTRADA',
          quantidade: nextQty,
          motivo: `Conclusão de Produção (${po.codigoOrdem})`,
          referenciaId: po.codigoOrdem,
          dataMovimentacao: nowIso
        });

        const destinations = getOrderDestinationsForItem(item.produtoId, nextQty, item.unidadeDestinoId);
        let remainingToTransfer = nextQty;
        destinations.forEach(({ unitId, qty: destQty }) => {
          if (unitId && unitId !== centralUnitId && remainingToTransfer > 0) {
            const transferQty = Math.min(remainingToTransfer, destQty);
            remainingToTransfer -= transferQty;
            const destUnitName = units.find(u => u.id === unitId)?.nome || unitId;
            touchedKeys.add(stockReservationKey(unitId, item.produtoId));
            updatedStock = adjustStockBatch(updatedStock, centralUnitId, item.produtoId, -transferQty);
            updatedStock = adjustStockBatch(updatedStock, unitId, item.produtoId, transferQty);
            targetMovements.push({
              id: `mov-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              unidadeId: centralUnitId,
              produtoId: item.produtoId,
              tipo: 'SAIDA',
              quantidade: transferQty,
              motivo: `Transferência para ${destUnitName} (${po.codigoOrdem})`,
              referenciaId: po.codigoOrdem,
              dataMovimentacao: nowIso
            });
            targetMovements.push({
              id: `mov-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              unidadeId: unitId,
              produtoId: item.produtoId,
              tipo: 'ENTRADA',
              quantidade: transferQty,
              motivo: `Recebimento da Produção (${po.codigoOrdem})`,
              referenciaId: po.codigoOrdem,
              dataMovimentacao: nowIso
            });
          }
        });
      } else if (revertedFromConcluded && prevQty > 0 && centralUnitId) {
        movedAny = true;
        touchedKeys.add(stockReservationKey(centralUnitId, item.produtoId));
        const destinations = getOrderDestinationsForItem(item.produtoId, prevQty, item.unidadeDestinoId);
        let remainingToRevert = prevQty;
        destinations.forEach(({ unitId, qty: destQty }) => {
          if (unitId && unitId !== centralUnitId && remainingToRevert > 0) {
            const revertQty = Math.min(remainingToRevert, destQty);
            remainingToRevert -= revertQty;
            touchedKeys.add(stockReservationKey(unitId, item.produtoId));
            updatedStock = adjustStockBatch(updatedStock, unitId, item.produtoId, -revertQty);
            updatedStock = adjustStockBatch(updatedStock, centralUnitId, item.produtoId, revertQty);
            targetMovements.push({
              id: `mov-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              unidadeId: unitId,
              produtoId: item.produtoId,
              tipo: 'AJUSTE',
              quantidade: revertQty,
              motivo: `Estorno transferência produção (${po.codigoOrdem})`,
              referenciaId: po.codigoOrdem,
              dataMovimentacao: nowIso
            });
          }
        });
        updatedStock = adjustStockBatch(updatedStock, centralUnitId, item.produtoId, -prevQty);
        targetMovements.push({
          id: `mov-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          unidadeId: centralUnitId,
          produtoId: item.produtoId,
          tipo: 'AJUSTE',
          quantidade: prevQty,
          motivo: `Estorno conclusão produção (${po.codigoOrdem})`,
          referenciaId: po.codigoOrdem,
          dataMovimentacao: nowIso
        });
      } else if (deltaWhileConcluded > 0 && centralUnitId) {
        movedAny = true;
        touchedKeys.add(stockReservationKey(centralUnitId, item.produtoId));
        updatedStock = adjustStockBatch(updatedStock, centralUnitId, item.produtoId, deltaWhileConcluded);
        targetMovements.push({
          id: `mov-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          unidadeId: centralUnitId,
          produtoId: item.produtoId,
          tipo: 'ENTRADA',
          quantidade: deltaWhileConcluded,
          motivo: `Acréscimo de Produção (${po.codigoOrdem})`,
          referenciaId: po.codigoOrdem,
          dataMovimentacao: nowIso
        });
      }
    });

    const finalPo: ProductionOrder = {
      ...po,
      estoqueMovimentado: po.status === 'CONCLUIDA'
    };

    if (movedAny) {
      await applyAndPersistStockDelta(
        updatedStock,
        touchedKeys,
        targetMovements,
        'Erro ao registrar movimentação automática de estoque'
      );
    }

    setProductionOrders(prev => {
      const exists = prev.some(p => p.codigoOrdem === finalPo.codigoOrdem);
      if (exists) {
        return prev.map(p => (p.codigoOrdem === finalPo.codigoOrdem ? finalPo : p));
      }
      return [finalPo, ...prev];
    });

    if (finalPo.status === 'CANCELADA' && previousPO?.status !== 'CANCELADA') {
      void recordActivityNotice({
        tipo: 'PRODUCAO_CANCELADA',
        severidade: 'ALERTA',
        titulo: `Forno pausado! Produção ${finalPo.codigoOrdem} cancelada`,
        mensagem: `Unidade: ${units.find(u => u.id === finalPo.unidadeId)?.nome || finalPo.unidadeId}.`,
        unidadeId: finalPo.unidadeId,
        referenciaId: finalPo.id,
      });
    }

    if (isSupabaseOnline) {
      try {
        const saved = await SupabaseService.saveProductionOrder(finalPo);
        setProductionOrders(prev => prev.map(p => (p.codigoOrdem === saved.codigoOrdem ? saved : p)));
      } catch (err) {
        console.error('Erro ao salvar ordem de produção no Supabase:', err);
      }
    }
  };

  // Handlers for Customers
  const handleSaveCustomer = async (customer: Customer) => {
    setCustomers(prev => {
      const exists = prev.some(c => c.id === customer.id);
      if (exists) {
        return prev.map(c => (c.id === customer.id ? customer : c));
      }
      return [...prev, customer];
    });

    if (isSupabaseOnline) {
      try {
        const saved = await SupabaseService.saveCustomer(customer);
        setCustomers(prev => prev.map(c => (c.id === customer.id || c.telefone === saved.telefone ? saved : c)));
      } catch (err) {
        console.error('Erro ao salvar cliente no Supabase:', err);
      }
    }
  };

  const handleDeleteCustomer = async (customerId: string) => {
    setCustomers(prev => prev.filter(c => c.id !== customerId));
    if (isSupabaseOnline) {
      try {
        await SupabaseService.deleteCustomer(customerId);
      } catch (err) {
        console.error('Erro ao deletar cliente no Supabase:', err);
      }
    }
  };

  // Handlers for CRM (Leads, Interactions & Config)
  const handleSaveCrmLead = async (lead: CrmLead): Promise<CrmLead | void> => {
    const previousSnapshot = crmLeads.find(l => l.id === lead.id);
    setCrmLeads(prev => {
      const exists = prev.some(l => l.id === lead.id);
      return exists ? prev.map(l => (l.id === lead.id ? lead : l)) : [lead, ...prev];
    });
    if (isSupabaseOnline) {
      try {
        const saved = await SupabaseService.saveCrmLead(lead);
        setCrmLeads(prev => prev.map(l => (l.id === lead.id || l.id === saved.id ? saved : l)));
        return saved;
      } catch (err) {
        console.error('Erro ao salvar oportunidade CRM no Supabase:', err);
        setCrmLeads(prev =>
          previousSnapshot
            ? prev.map(l => (l.id === lead.id ? previousSnapshot : l))
            : prev.filter(l => l.id !== lead.id)
        );
        throw err;
      }
    }
    return lead;
  };

  const handleDeleteCrmLead = async (leadId: string) => {
    setCrmLeads(prev => prev.filter(l => l.id !== leadId));
    if (isSupabaseOnline) {
      try {
        await SupabaseService.deleteCrmLead(leadId);
      } catch (err) {
        console.error('Erro ao excluir oportunidade CRM no Supabase:', err);
      }
    }
  };

  const handleSaveCrmInteraction = async (interaction: CrmInteraction): Promise<CrmInteraction | void> => {
    setCrmInteractions(prev => {
      const exists = prev.some(i => i.id === interaction.id);
      return exists ? prev.map(i => (i.id === interaction.id ? interaction : i)) : [interaction, ...prev];
    });
    if (isSupabaseOnline) {
      try {
        const saved = await SupabaseService.saveCrmInteraction(interaction);
        setCrmInteractions(prev =>
          prev.map(i => (i.id === interaction.id || i.id === saved.id ? saved : i))
        );
        return saved;
      } catch (err) {
        console.error('Erro ao salvar interação CRM no Supabase:', err);
      }
    }
    return interaction;
  };

  const handleDeleteCrmInteraction = async (interactionId: string) => {
    const previous = crmInteractions;
    setCrmInteractions(prev => prev.filter(i => i.id !== interactionId));
    if (isSupabaseOnline) {
      try {
        await SupabaseService.deleteCrmInteraction(interactionId);
      } catch (err) {
        console.error('Erro ao excluir interação CRM no Supabase:', err);
        setCrmInteractions(previous);
        alert('Não foi possível excluir o registro de contato. Apenas administradores têm permissão.');
      }
    }
  };

  const handleSaveCrmStages = (stages: CrmStageConfig[], migrateFromStageKeys: string[] = []) => {
    const normalized = normalizeCrmStagesConfig(stages);
    setCrmStagesConfig(normalized);
    if (isSupabaseOnline) {
      void SupabaseService.saveAppConfig(CRM_STAGES_CONFIG_KEY, normalized).catch(err =>
        console.warn('Falha ao salvar estágios do CRM na nuvem:', err)
      );
    }
    if (migrateFromStageKeys.length > 0) {
      const migrateSet = new Set(migrateFromStageKeys);
      const affected = crmLeads.filter(l => migrateSet.has(l.etapa));
      for (const lead of affected) {
        void handleSaveCrmLead({
          ...lead,
          etapa: FIXED_STAGE_NEW,
          updatedAt: new Date().toISOString(),
        }).catch(err => console.error('Falha ao migrar etapa do lead:', err));
      }
    }
  };

  const handleSaveCrmReguas = (config: CrmReguasConfig) => {
    const normalized = normalizeCrmReguasConfig(config);
    setCrmReguasConfig(normalized);
    if (isSupabaseOnline) {
      void SupabaseService.saveAppConfig(CRM_REGUAS_CONFIG_KEY, normalized).catch(err =>
        console.warn('Falha ao salvar regras do CRM na nuvem:', err)
      );
    }
  };

  const handleSaveCrmProspeccaoConfig = (config: CrmProspeccaoConfig) => {
    const normalized = normalizeCrmProspeccaoConfig(config);
    setCrmProspeccaoConfig(normalized);
    if (isSupabaseOnline) {
      void SupabaseService.saveAppConfig(CRM_PROSPECCAO_CONFIG_KEY, normalized).catch(err =>
        console.warn('Falha ao salvar configuração de prospecção na nuvem:', err)
      );
    }
  };

  const handleSaveCrmWhatsAppConfig = (config: CrmWhatsAppCloudConfig) => {
    const normalized = normalizeCrmWhatsAppConfig(config);
    setCrmWhatsAppConfig(normalized);
    if (isSupabaseOnline) {
      void SupabaseService.saveAppConfig(CRM_WHATSAPP_CONFIG_KEY, normalized).catch(err =>
        console.warn('Falha ao salvar configuração do Canal WhatsApp na nuvem:', err)
      );
    }
  };

  const handleWhatsAppConversationUpdated = useCallback((updated: WhatsAppConversation) => {
    setWhatsappConversations(prev =>
      prev.map(c => (c.id === updated.id ? updated : c))
    );
  }, []);

  const handleRefreshWhatsAppConversations = useCallback(async () => {
    if (!SupabaseService.isConfigured()) return;
    const [convs, metrics] = await Promise.all([
      SupabaseService.getWhatsAppConversations(),
      SupabaseService.getWhatsAppChannelMetrics(),
    ]);
    setWhatsappConversations(convs);
    setWhatsappChannelMetrics(metrics);
  }, []);

  const handleRefreshCrmInteractions = useCallback(async () => {
    if (!SupabaseService.isConfigured()) return;
    const [interactions, metrics] = await Promise.all([
      SupabaseService.getCrmInteractions(),
      SupabaseService.getWhatsAppChannelMetrics(),
    ]);
    setCrmInteractions(interactions);
    setWhatsappChannelMetrics(metrics);
  }, []);

  const handleRefreshProspectingQueue = useCallback(async () => {
    if (!SupabaseService.isConfigured()) return;
    const [prospectsRes, queueRes, convsRes, metricsRes] = await Promise.allSettled([
      SupabaseService.getCrmProspects(),
      SupabaseService.getCrmProspectQueue(),
      SupabaseService.getWhatsAppConversations(),
      SupabaseService.getWhatsAppChannelMetrics(),
    ]);
    if (prospectsRes.status === 'fulfilled') setCrmProspects(prospectsRes.value);
    if (queueRes.status === 'fulfilled') setCrmProspectQueue(queueRes.value);
    if (convsRes.status === 'fulfilled') setWhatsappConversations(convsRes.value);
    if (metricsRes.status === 'fulfilled') setWhatsappChannelMetrics(metricsRes.value);
  }, []);

  const handleBulkImportProspects = async (
    rows: Array<Omit<CrmProspect, 'id' | 'createdAt' | 'updatedAt'>>,
    options?: { overwriteDuplicates?: boolean }
  ) => {
    if (rows.length === 0) return;
    if (isSupabaseOnline) {
      const fresh = await SupabaseService.bulkInsertCrmProspects(rows, options);
      setCrmProspects(fresh);
    } else {
      const nowIso = new Date().toISOString();
      setCrmProspects(prev => {
        const byPhone = new Map(prev.map(p => [p.telefoneNormalizado, p]));
        rows.forEach((r, i) => {
          const existing = byPhone.get(r.telefoneNormalizado);
          if (existing) {
            if (options?.overwriteDuplicates) {
              byPhone.set(r.telefoneNormalizado, {
                ...existing,
                ...r,
                updatedAt: nowIso,
              });
            }
          } else {
            byPhone.set(r.telefoneNormalizado, {
              ...r,
              id: `prosp-${Date.now()}-${i}`,
              createdAt: nowIso,
              updatedAt: nowIso,
            });
          }
        });
        return Array.from(byPhone.values());
      });
    }
  };

  const handleSaveCrmProspect = async (prospect: CrmProspect): Promise<CrmProspect | void> => {
    setCrmProspects(prev => {
      const exists = prev.some(p => p.id === prospect.id);
      return exists ? prev.map(p => (p.id === prospect.id ? prospect : p)) : [prospect, ...prev];
    });
    if (isSupabaseOnline) {
      try {
        const saved = await SupabaseService.saveCrmProspect(prospect);
        setCrmProspects(prev => prev.map(p => (p.id === prospect.id || p.id === saved.id ? saved : p)));
        return saved;
      } catch (err) {
        console.error('Erro ao salvar prospect no Supabase:', err);
      }
    }
    return prospect;
  };

  const handleDeleteCrmProspect = async (prospectId: string) => {
    setCrmProspects(prev => prev.filter(p => p.id !== prospectId));
    setCrmProspectQueue(prev => prev.filter(q => q.prospectId !== prospectId));
    if (isSupabaseOnline) {
      try {
        await SupabaseService.deleteCrmProspect(prospectId);
      } catch (err) {
        console.error('Erro ao excluir prospect do Supabase:', err);
      }
    }
  };

  const handleBulkDeleteCrmProspects = async (prospectIds: string[]) => {
    if (prospectIds.length === 0) return;
    const idSet = new Set(prospectIds);
    setCrmProspects(prev => prev.filter(p => !idSet.has(p.id)));
    setCrmProspectQueue(prev => prev.filter(q => !idSet.has(q.prospectId)));
    if (isSupabaseOnline) {
      try {
        await SupabaseService.bulkDeleteCrmProspects(prospectIds);
      } catch (err) {
        console.error('Erro ao excluir prospects em lote do Supabase:', err);
      }
    }
  };

  const handleBulkUpdateCrmProspectPhones = async (updatedProspects: CrmProspect[]) => {
    if (updatedProspects.length === 0) return;
    const nowIso = new Date().toISOString();
    const byId = new Map(updatedProspects.map(p => [p.id, { ...p, updatedAt: nowIso }]));
    setCrmProspects(prev => prev.map(p => byId.get(p.id) || p));
    if (isSupabaseOnline) {
      await SupabaseService.bulkUpdateCrmProspectPhones(
        updatedProspects.map(p => ({
          id: p.id,
          telefone: p.telefone,
          telefoneNormalizado: p.telefoneNormalizado,
        }))
      );
    }
  };

  const handleEnqueueProspectBatch = async (
    items: Array<Omit<CrmProspectQueueItem, 'id' | 'createdAt'>>,
    updatedProspects: CrmProspect[]
  ) => {
    if (isSupabaseOnline) {
      const inserted = await SupabaseService.enqueueCrmProspectBatch(items);
      setCrmProspectQueue(prev =>
        [...prev, ...inserted].sort(
          (a, b) => new Date(a.agendadoPara).getTime() - new Date(b.agendadoPara).getTime()
        )
      );
      await Promise.all(updatedProspects.map(p => handleSaveCrmProspect(p)));
    } else {
      const nowIso = new Date().toISOString();
      const created: CrmProspectQueueItem[] = items.map((item, i) => ({
        ...item,
        id: `pfila-${Date.now()}-${i}`,
        createdAt: nowIso,
      }));
      setCrmProspectQueue(prev =>
        [...prev, ...created].sort(
          (a, b) => new Date(a.agendadoPara).getTime() - new Date(b.agendadoPara).getTime()
        )
      );
      const updatedMap = new Map(updatedProspects.map(p => [p.id, p]));
      setCrmProspects(prev => prev.map(p => updatedMap.get(p.id) || p));
    }
  };

  const handleUpdateProspectQueueItem = async (
    item: CrmProspectQueueItem
  ): Promise<CrmProspectQueueItem | void> => {
    const sortBySchedule = (list: CrmProspectQueueItem[]) =>
      [...list].sort(
        (a, b) => new Date(a.agendadoPara).getTime() - new Date(b.agendadoPara).getTime()
      );
    setCrmProspectQueue(prev => sortBySchedule(prev.map(q => (q.id === item.id ? item : q))));
    if (isSupabaseOnline) {
      try {
        const saved = await SupabaseService.updateCrmProspectQueueItem(item);
        setCrmProspectQueue(prev =>
          sortBySchedule(prev.map(q => (q.id === item.id || q.id === saved.id ? saved : q)))
        );
        return saved;
      } catch (err) {
        console.error('Erro ao atualizar fila de prospecção no Supabase:', err);
      }
    }
    return item;
  };

  const handleBulkUpdateProspectQueueStatus = async (
    ids: string[],
    status: CrmProspectQueueStatus
  ) => {
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    setCrmProspectQueue(prev => prev.map(q => (idSet.has(q.id) ? { ...q, status } : q)));
    if (isSupabaseOnline) {
      try {
        await SupabaseService.bulkUpdateCrmProspectQueueStatus(ids, status);
      } catch (err) {
        console.error('Erro ao atualizar status da fila de prospecção:', err);
      }
    }
  };

  const handleDeleteProspectQueueItems = async (ids: string[]) => {
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    setCrmProspectQueue(prev => prev.filter(q => !idSet.has(q.id)));
    if (isSupabaseOnline) {
      try {
        await SupabaseService.deleteCrmProspectQueueItems(ids);
      } catch (err) {
        console.error('Erro ao retirar itens da fila de prospecção:', err);
      }
    }
  };

  const handlePromoteProspectToLead = async (prospect: CrmProspect) => {
    const defaultUnitId =
      activeUnitId !== 'all' && allowedUnits.some(u => u.id === activeUnitId)
        ? activeUnitId
        : allowedUnits[0]?.id || units[0]?.id || '';
    if (!defaultUnitId) {
      alert('Nenhuma unidade disponível para criar a oportunidade no Funil.');
      return;
    }
    const nowIso = new Date().toISOString();
    const newLead: CrmLead = {
      id: `lead-${Date.now()}`,
      clienteId: prospect.clienteExistenteId,
      unidadeId: defaultUnitId,
      titulo: `Prospecção — ${prospect.nome}`,
      clienteNome: prospect.nome,
      clienteTelefone: prospect.telefone,
      origem: 'WHATSAPP',
      etapa: FIXED_STAGE_NEW,
      valorEstimado: 0,
      temperatura: 'MORNO',
      ultimoContatoEm: prospect.ultimoContatoEm || nowIso,
      responsavelNome: effectiveUserProfile.nome,
      observacoes: `Importado via lote "${prospect.loteOrigem}"`,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    const savedLead = await handleSaveCrmLead(newLead);
    await handleSaveCrmProspect({
      ...prospect,
      status: 'PROMOVIDO',
      leadConvertidoId: (savedLead && savedLead.id) || newLead.id,
      updatedAt: nowIso,
    });
    setClientesTabRequest({ tab: 'KANBAN', nonce: Date.now() });
  };

  const handleReturnLeadToProspecting = async (
    lead: CrmLead,
    adminEmail: string,
    adminPin: string
  ): Promise<void> => {
    const cleanEmail = adminEmail.trim().toLowerCase();
    const cleanPin = adminPin.trim();
    if (!cleanEmail || !/^\d{8}$/.test(cleanPin)) {
      throw new Error('Informe o e-mail e a senha de 8 dígitos de um administrador.');
    }

    if (isSupabaseOnline) {
      await SupabaseService.returnLeadToProspecting(lead.id, cleanEmail, cleanPin);
      const [freshLeads, freshProspects] = await Promise.all([
        SupabaseService.getCrmLeads(),
        SupabaseService.getCrmProspects(),
      ]);
      setCrmLeads(freshLeads);
      setCrmProspects(freshProspects);
      return;
    }

    const adminMatch = users.find(
      u =>
        u.email.toLowerCase() === cleanEmail &&
        u.role === 'ADMIN' &&
        u.ativo !== false &&
        u.senha === cleanPin
    );
    if (!adminMatch) {
      throw new Error('Aceite de administrador inválido.');
    }

    const nowIso = new Date().toISOString();
    setCrmLeads(prev => prev.filter(l => l.id !== lead.id));
    setCrmProspects(prev => {
      const normPhone = normalizePhoneForWhatsApp(lead.clienteTelefone || '');
      const existing = prev.find(
        p => p.leadConvertidoId === lead.id || (normPhone && p.telefoneNormalizado === normPhone)
      );
      if (existing) {
        return prev.map(p =>
          p.id === existing.id
            ? { ...p, status: 'NAO_CONTATADO', leadConvertidoId: undefined, updatedAt: nowIso }
            : p
        );
      }
      const created: CrmProspect = {
        id: `prosp-${Date.now()}`,
        nome: lead.clienteNome,
        telefone: lead.clienteTelefone,
        telefoneNormalizado: normPhone || `lead-${lead.id}`,
        loteOrigem: 'Devolvido do Funil',
        status: 'NAO_CONTATADO',
        clienteExistenteId: lead.clienteId,
        observacoes: lead.observacoes,
        criadoPor: adminMatch.nome,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      return [created, ...prev];
    });
  };

  // Controle de Acesso por Usuário (ativo + unidadesPermitidas)
  const activeEmail = (supabaseUser?.email || userProfile.email || '').toLowerCase();
  const matchedUserRecord = users.find(u => u.email.toLowerCase() === activeEmail);

  const effectiveUserProfile: UserProfile = matchedUserRecord
    ? {
        ...userProfile,
        id: matchedUserRecord.id || userProfile.id,
        nome: matchedUserRecord.nome || userProfile.nome,
        avatarUrl: matchedUserRecord.avatarUrl || userProfile.avatarUrl,
        role: matchedUserRecord.role,
        ativo: matchedUserRecord.ativo !== false,
        crmHabilitado: matchedUserRecord.crmHabilitado,
        senha: matchedUserRecord.senha || userProfile.senha,
        unidadePadraoId: matchedUserRecord.unidadePadraoId || userProfile.unidadePadraoId,
        unidadesPermitidas: matchedUserRecord.unidadesPermitidas,
        telasPermitidas: matchedUserRecord.telasPermitidas
      }
    : userProfile;

  const canAccessCurrentScreen = canAccessScreen(
    effectiveUserProfile.role,
    currentScreen,
    effectiveUserProfile.telasPermitidas
  );

  const handleNavigateScreen = useCallback(
    (screen: ScreenId) => {
      if (canAccessScreen(effectiveUserProfile.role, screen, effectiveUserProfile.telasPermitidas)) {
        setCurrentScreen(screen);
      }
    },
    [effectiveUserProfile.role, effectiveUserProfile.telasPermitidas]
  );

  const handleNavigateToCrmTab = useCallback(
    (tab: 'BASE' | 'PROSPECCAO' | 'KANBAN' | 'REGUAS' | 'CHAT' | 'ROI') => {
      if (!canAccessScreen(effectiveUserProfile.role, 'clientes', effectiveUserProfile.telasPermitidas)) {
        return;
      }
      setClientesTabRequest({ tab, nonce: Date.now() });
      setCurrentScreen('clientes');
    },
    [effectiveUserProfile.role, effectiveUserProfile.telasPermitidas]
  );

  const handleConvertLeadToOrder = (lead: CrmLead) => {
    if (!canAccessScreen(effectiveUserProfile.role, 'pedidos', effectiveUserProfile.telasPermitidas)) {
      alert('Seu usuário não tem permissão para acessar a tela de Pedidos.');
      return;
    }
    setPedidosPrefillRequest({
      sourceLeadId: lead.id,
      clienteNome: lead.clienteNome,
      clienteTelefone: lead.clienteTelefone,
      unidadeOrigemId: lead.unidadeId,
      dataEvento: lead.dataEvento,
      observacoes: [lead.titulo, lead.observacoes].filter(Boolean).join(' — '),
      nonce: Date.now(),
    });
    setCurrentScreen('pedidos');
  };

  const handleImportParsedOrderFromChat = useCallback(
    (parsed: ParsedWhatsAppOrder) => {
      if (!canAccessScreen(effectiveUserProfile.role, 'pedidos', effectiveUserProfile.telasPermitidas)) {
        alert('Seu usuário não tem permissão para acessar a tela de Pedidos.');
        return;
      }
      setPedidosParsedImportRequest({
        parsed,
        nonce: Date.now(),
      });
      setCurrentScreen('pedidos');
    },
    [effectiveUserProfile.role, effectiveUserProfile.telasPermitidas]
  );

  const handleVerifyCurrentUserPin = useCallback(async (pin: string): Promise<boolean> => {
    if (SupabaseService.isConfigured()) {
      return SupabaseService.verifyCurrentOperatorPin(effectiveUserProfile.email, pin);
    }
    return Boolean(effectiveUserProfile.senha && pin === effectiveUserProfile.senha);
  }, [effectiveUserProfile.email, effectiveUserProfile.senha]);

  useEffect(() => {
    if (!supabaseUser && !isOperatorAuthenticated) {
      marinaGreetingSessionRef.current = null;
      setShowMarinaPrincess(false);
      return;
    }
    triggerPrincessIfMarina(effectiveUserProfile.nome, effectiveUserProfile.email);
  }, [
    supabaseUser,
    isOperatorAuthenticated,
    effectiveUserProfile.nome,
    effectiveUserProfile.email,
    triggerPrincessIfMarina
  ]);

  const allowedUnits = React.useMemo(() => {
    if (
      effectiveUserProfile.role === 'ADMIN' &&
      (!effectiveUserProfile.unidadesPermitidas || effectiveUserProfile.unidadesPermitidas.length === 0)
    ) {
      return units;
    }
    if (matchedUserRecord) {
      const permitted = new Set(effectiveUserProfile.unidadesPermitidas || []);
      return units.filter(u => permitted.has(u.id));
    }
    return units;
  }, [units, effectiveUserProfile.role, effectiveUserProfile.unidadesPermitidas, matchedUserRecord]);

  const allowedUnitIds = React.useMemo(() => new Set(allowedUnits.map(u => u.id)), [allowedUnits]);

  const allowedOrders = React.useMemo(
    () => orders.filter(o => allowedUnitIds.has(o.unidadeOrigemId)),
    [orders, allowedUnitIds]
  );

  const allowedStock = React.useMemo(
    () => stock.filter(s => allowedUnitIds.has(s.unidadeId)),
    [stock, allowedUnitIds]
  );

  const scopedOrders = React.useMemo(
    () =>
      activeUnitId === 'all'
        ? allowedOrders
        : allowedOrders.filter(o => resolveOrderBillingUnitId(o) === activeUnitId),
    [allowedOrders, activeUnitId]
  );

  const scopedStock = React.useMemo(
    () =>
      activeUnitId === 'all'
        ? allowedStock
        : allowedStock.filter(s => s.unidadeId === activeUnitId),
    [allowedStock, activeUnitId]
  );

  // Ensure currentScreen is always allowed for the logged-in user's role/custom permissions, and return from mobile 'painel' screen on desktop resize
  useEffect(() => {
    if (!canAccessScreen(effectiveUserProfile.role, currentScreen, effectiveUserProfile.telasPermitidas)) {
      const fallback = getDefaultScreenForRole(effectiveUserProfile.role, effectiveUserProfile.telasPermitidas);
      if (fallback !== currentScreen) {
        setCurrentScreen(fallback);
      }
    }
  }, [effectiveUserProfile.role, effectiveUserProfile.telasPermitidas, currentScreen]);

  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth >= 1024 && currentScreen === 'painel') {
        setCurrentScreen(getDefaultScreenForRole(effectiveUserProfile.role, effectiveUserProfile.telasPermitidas));
      }
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [currentScreen, effectiveUserProfile.role, effectiveUserProfile.telasPermitidas]);

  // Dynamic navigation badges synced with activeUnitId and live order/stock statuses
  const confirmedOrdersCount = React.useMemo(
    () => scopedOrders.filter(o => o.status === 'CONFIRMADO').length,
    [scopedOrders]
  );

  actorNameRef.current = effectiveUserProfile.nome || effectiveUserProfile.email || 'Equipe';

  const avisosFinancialScope = React.useMemo(
    () => (canViewFinancials(effectiveUserProfile.role) ? financialRecords : []),
    [effectiveUserProfile.role, financialRecords]
  );

  const crmAllowedForUser = canAccessCrm(effectiveUserProfile);

  useEffect(() => {
    if (
      !SupabaseService.isConfigured() ||
      (!supabaseUser && !isOperatorAuthenticated) ||
      trackingTokenParam ||
      !crmAllowedForUser
    ) {
      return;
    }

    const unsubCrm = SupabaseService.subscribeToCrm(() => {
      Promise.all([
        SupabaseService.getCrmLeads(),
        SupabaseService.getCrmInteractions(),
      ])
        .then(([freshLeads, freshInteractions]) => {
          setCrmLeads(freshLeads);
          setCrmInteractions(freshInteractions);
        })
        .catch(console.error);
    });

    let prospectingDebounceTimer: number | null = null;
    const unsubProspecting = SupabaseService.subscribeToCrmProspecting(() => {
      if (prospectingDebounceTimer !== null) {
        window.clearTimeout(prospectingDebounceTimer);
      }
      prospectingDebounceTimer = window.setTimeout(() => {
        prospectingDebounceTimer = null;
        void handleRefreshProspectingQueue().catch(console.error);
      }, 350);
    });

    return () => {
      if (prospectingDebounceTimer !== null) {
        window.clearTimeout(prospectingDebounceTimer);
      }
      unsubCrm();
      unsubProspecting();
    };
  }, [supabaseUser, isOperatorAuthenticated, trackingTokenParam, crmAllowedForUser, handleRefreshProspectingQueue]);

  const allowedCrmLeads = React.useMemo(() => {
    if (!crmAllowedForUser) return [];
    if (effectiveUserProfile.role === 'ADMIN') return crmLeads;
    const allowedIds = new Set(allowedUnits.map(u => u.id));
    return crmLeads.filter(l => allowedIds.has(l.unidadeId));
  }, [crmAllowedForUser, effectiveUserProfile.role, crmLeads, allowedUnits]);

  const avisos24h = React.useMemo(
    () =>
      buildAvisosFeed({
        events: activityNotices,
        orders: allowedOrders,
        stock: allowedStock,
        products,
        units: allowedUnits,
        productionOrders,
        financialRecords: avisosFinancialScope,
        customers,
        crmLeads: allowedCrmLeads,
        crmEnabled: crmAllowedForUser,
        window: '24h',
      }),
    [
      activityNotices,
      allowedOrders,
      allowedStock,
      products,
      allowedUnits,
      productionOrders,
      avisosFinancialScope,
      customers,
      allowedCrmLeads,
      crmAllowedForUser,
    ]
  );

  const avisos7d = React.useMemo(
    () =>
      buildAvisosFeed({
        events: activityNotices,
        orders: allowedOrders,
        stock: allowedStock,
        products,
        units: allowedUnits,
        productionOrders,
        financialRecords: avisosFinancialScope,
        customers,
        crmLeads: allowedCrmLeads,
        crmEnabled: crmAllowedForUser,
        window: '7d',
      }),
    [
      activityNotices,
      allowedOrders,
      allowedStock,
      products,
      allowedUnits,
      productionOrders,
      avisosFinancialScope,
      customers,
      allowedCrmLeads,
      crmAllowedForUser,
    ]
  );

  const isAvisoRead = useCallback(
    (item: AvisoFeedItem) =>
      readAvisoIdSet.has(item.id) ||
      (Boolean(avisosLastSeenAt) && item.createdAt <= avisosLastSeenAt),
    [readAvisoIdSet, avisosLastSeenAt]
  );

  const unreadAvisos24h = React.useMemo(
    () => avisos24h.filter(item => !isAvisoRead(item)),
    [avisos24h, isAvisoRead]
  );

  const avisosUnreadCount = unreadAvisos24h.length;

  const handleMarkAvisoRead = useCallback((avisoId: string) => {
    if (!avisoId) return;
    setReadAvisoIds(prev => {
      if (prev.includes(avisoId)) return prev;
      const next = [...prev, avisoId].slice(-300);
      try {
        localStorage.setItem('juju_avisos_read_ids', JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  }, []);

  const handleMarkAvisosRead = useCallback(() => {
    const nowIso = new Date().toISOString();
    setAvisosLastSeenAt(nowIso);
    try {
      localStorage.setItem('juju_avisos_last_seen_at', nowIso);
    } catch {
      // ignore storage quota errors
    }
    const visibleIds = [...avisos24h, ...avisos7d].map(i => i.id);
    if (visibleIds.length > 0) {
      setReadAvisoIds(prev => {
        const merged = Array.from(new Set([...prev, ...visibleIds])).slice(-300);
        try {
          localStorage.setItem('juju_avisos_read_ids', JSON.stringify(merged));
        } catch {
          // ignore storage quota errors
        }
        return merged;
      });
    }
  }, [avisos24h, avisos7d]);

  const handleNavigateAviso = useCallback(
    (item: AvisoFeedItem) => {
      handleMarkAvisoRead(item.id);
      if (
        item.targetScreen &&
        canAccessScreen(effectiveUserProfile.role, item.targetScreen, effectiveUserProfile.telasPermitidas)
      ) {
        setCurrentScreen(item.targetScreen);
        if (item.targetScreen === 'pedidos' && (item.targetOrderId || item.targetOrderStatus)) {
          setPedidosStatusFilterRequest({
            status: item.targetOrderStatus || 'TODOS',
            expandGroups: true,
            editOrderId: item.targetOrderId,
            nonce: Date.now(),
          });
        }
        if (item.targetScreen === 'clientes' && item.targetClientesTab) {
          setClientesTabRequest({
            tab: item.targetClientesTab,
            nonce: Date.now(),
          });
        }
      }
      setIsAvisosOpen(false);
    },
    [effectiveUserProfile.role, effectiveUserProfile.telasPermitidas, handleMarkAvisoRead]
  );

  const pendingOrdersByStore = React.useMemo(() => {
    const pending = allowedOrders.filter(o => o.status === 'PENDENTE');
    const counts = new Map<string, { unitId: string; unitName: string; count: number }>();
    for (const ord of pending) {
      const unitId = ord.unidadeOrigemId || 'sem-unidade';
      const unit = allowedUnits.find(u => u.id === unitId) || units.find(u => u.id === unitId);
      const unitName = unit?.nome || 'Loja não identificada';
      const existing = counts.get(unitId);
      if (existing) {
        existing.count += 1;
      } else {
        counts.set(unitId, { unitId, unitName, count: 1 });
      }
    }
    return Array.from(counts.values()).sort(
      (a, b) => b.count - a.count || a.unitName.localeCompare(b.unitName)
    );
  }, [allowedOrders, allowedUnits, units]);

  const totalPendingOrdersForAppOpen = React.useMemo(
    () => pendingOrdersByStore.reduce((sum, item) => sum + item.count, 0),
    [pendingOrdersByStore]
  );

  const pendingPromptShownRef = useRef(false);
  const [isPendingOrdersDialogOpen, setIsPendingOrdersDialogOpen] = useState(false);
  const [pedidosStatusFilterRequest, setPedidosStatusFilterRequest] = useState<{
    status: string;
    expandGroups?: boolean;
    searchTerm?: string;
    editOrderId?: string;
    nonce: number;
  } | null>(null);

  const handleConsumePedidosFilter = useCallback(() => {
    setPedidosStatusFilterRequest(null);
  }, []);

  const handleNavigateToPedidosFilter = useCallback(
    (filter: { status: string; expandGroups?: boolean; searchTerm?: string }) => {
      if (!canAccessScreen(effectiveUserProfile.role, 'pedidos', effectiveUserProfile.telasPermitidas)) {
        return;
      }
      setPedidosStatusFilterRequest({
        status: filter.status,
        expandGroups: filter.expandGroups,
        searchTerm: filter.searchTerm ?? '',
        nonce: Date.now()
      });
      setCurrentScreen('pedidos');
    },
    [effectiveUserProfile.role, effectiveUserProfile.telasPermitidas]
  );

  const handleOpenOrderInPedidos = useCallback(
    (order: Order, openEditModal = false) => {
      if (!canAccessScreen(effectiveUserProfile.role, 'pedidos', effectiveUserProfile.telasPermitidas)) {
        return;
      }
      const matchesCurrentUnit =
        activeUnitId === 'all' ||
        resolveOrderBillingUnitId(order) === activeUnitId;
      if (!matchesCurrentUnit && allowedUnits.length > 1) {
        setActiveUnitId('all');
      }
      setSelectedOrder(order);
      setPedidosStatusFilterRequest({
        status: 'TODOS',
        expandGroups: true,
        searchTerm: order.numeroPedido,
        editOrderId: openEditModal ? order.id : undefined,
        nonce: Date.now()
      });
      setCurrentScreen('pedidos');
    },
    [activeUnitId, allowedUnits.length, effectiveUserProfile.role, effectiveUserProfile.telasPermitidas]
  );

  const handleOpenCustomerOrdersInPedidos = useCallback(
    (customer: Customer) => {
      if (!canAccessScreen(effectiveUserProfile.role, 'pedidos', effectiveUserProfile.telasPermitidas)) {
        return;
      }
      if (activeUnitId !== 'all' && allowedUnits.length > 1) {
        const normTel = normalizePhoneForWhatsApp(customer.telefone || '');
        const normName = (customer.nome || '').trim().toLowerCase();
        const hasOrderOutsideActiveUnit = allowedOrders.some(o => {
          const oTel = normalizePhoneForWhatsApp(o.clienteTelefone || '');
          const oName = (o.clienteNome || '').trim().toLowerCase();
          const isCustomerMatch =
            (normTel && oTel && normTel === oTel) ||
            (normName && oName === normName);
          if (!isCustomerMatch) return false;
          return resolveOrderBillingUnitId(o) !== activeUnitId;
        });
        if (hasOrderOutsideActiveUnit) {
          setActiveUnitId('all');
        }
      }
      setPedidosStatusFilterRequest({
        status: 'TODOS',
        expandGroups: true,
        searchTerm: customer.nome || customer.telefone,
        nonce: Date.now()
      });
      setCurrentScreen('pedidos');
    },
    [activeUnitId, allowedUnits.length, allowedOrders, effectiveUserProfile.role, effectiveUserProfile.telasPermitidas]
  );

  const handleOpenCustomerInClientes = useCallback(
    (order: Order) => {
      if (!canAccessScreen(effectiveUserProfile.role, 'clientes', effectiveUserProfile.telasPermitidas)) {
        return;
      }
      setRequestedCustomerEdit({
        nome: order.clienteNome || '',
        telefone: order.clienteTelefone || '',
        endereco: order.enderecoEntrega || order.clienteEndereco || '',
        detalheEntrega: order.detalheEntrega || '',
        nonce: Date.now(),
      });
      setCurrentScreen('clientes');
    },
    [effectiveUserProfile.role, effectiveUserProfile.telasPermitidas]
  );

  useEffect(() => {
    const isInWebApp =
      !isCardapioDigitalOpen &&
      (Boolean(supabaseUser) || isOperatorAuthenticated) &&
      effectiveUserProfile.ativo !== false;

    if (!isInWebApp) {
      pendingPromptShownRef.current = false;
      return;
    }

    if (pendingPromptShownRef.current) return;
    pendingPromptShownRef.current = true;
    if (
      totalPendingOrdersForAppOpen > 0 &&
      canAccessScreen(effectiveUserProfile.role, 'pedidos', effectiveUserProfile.telasPermitidas)
    ) {
      setIsPendingOrdersDialogOpen(true);
    }
  }, [
    isCardapioDigitalOpen,
    supabaseUser,
    isOperatorAuthenticated,
    effectiveUserProfile.ativo,
    effectiveUserProfile.role,
    effectiveUserProfile.telasPermitidas,
    totalPendingOrdersForAppOpen
  ]);

  const itemsToProduceCount = React.useMemo(() => {
    const getLocalDate = (iso: string) => {
      const d = new Date(iso);
      const offset = d.getTimezoneOffset() * 60000;
      return new Date(d.getTime() - offset).toISOString().split('T')[0];
    };
    const getShift = (iso: string) => {
      const h = new Date(iso).getHours();
      return h < 12 ? 'MANHA' : h < 18 ? 'TARDE' : 'NOITE';
    };

    const concludedKeys = new Set<string>();
    let manualPendingQty = 0;

    productionOrders.forEach(po => {
      const isManual = po.codigoOrdem.startsWith('OP-MANUAL-');
      po.itens.forEach(it => {
        const st = po.itemStatuses?.[it.produtoId] || po.status;
        if (st === 'CONCLUIDA' || st === 'CANCELADA') {
          concludedKeys.add(`${po.dataProducao}|${po.turno}|${it.produtoId}`);
        } else if (isManual && (activeUnitId === 'all' || po.unidadeId === activeUnitId)) {
          manualPendingQty += Math.max(0, it.quantidadePlanejada - it.quantidadeProduzida);
        }
      });
    });

    const orderItemsQty = scopedOrders
      .filter(
        o =>
          o.status === 'CONFIRMADO' ||
          o.status === 'EM_PRODUCAO'
      )
      .reduce((acc, o) => {
        const ordDate = getLocalDate(o.dataHoraEntrega);
        const ordShift = getShift(o.dataHoraEntrega);
        return (
          acc +
          o.itens.reduce((iAcc, item) => {
            if (concludedKeys.has(`${ordDate}|${ordShift}|${item.produtoId}`)) {
              return iAcc;
            }
            return iAcc + item.quantidade;
          }, 0)
        );
      }, 0);

    return orderItemsQty + manualPendingQty;
  }, [scopedOrders, productionOrders, activeUnitId]);

  const lowStockCount = React.useMemo(
    () => scopedStock.filter(isLowStockItem).length,
    [scopedStock]
  );

  const pendingDeliveriesCount = React.useMemo(
    () =>
      scopedOrders.filter(
        o =>
          o.tipoEntrega === 'DELIVERY' &&
          (o.status === 'PRONTO' || o.status === 'EM_ROTA')
      ).length,
    [scopedOrders]
  );

  const pendingCustomersCount = React.useMemo(
    () => customers.length,
    [customers]
  );

  const activeProductsCount = React.useMemo(
    () => products.filter(p => p.ativo).length,
    [products]
  );

  const activeUnitsCount = React.useMemo(
    () => units.filter(u => u.ativo).length,
    [units]
  );

  const financialRecordsByOrderId = React.useMemo(
    () => new Map(financialRecords.map(r => [r.pedidoId, r])),
    [financialRecords]
  );

  const pendingFinancialCount = React.useMemo(
    () =>
      scopedOrders.filter(o =>
        isOrderPendingFinancialAction(o, financialRecordsByOrderId.get(o.id))
      ).length,
    [scopedOrders, financialRecordsByOrderId]
  );

  useEffect(() => {
    if (allowedUnits.length === 1 && activeUnitId !== allowedUnits[0].id) {
      setActiveUnitId(allowedUnits[0].id);
      return;
    }
    if (activeUnitId !== 'all' && allowedUnits.length > 0 && !allowedUnitIds.has(activeUnitId)) {
      setActiveUnitId(allowedUnits[0].id);
    }
  }, [activeUnitId, allowedUnits, allowedUnitIds]);

  const handleSignOutBlockedUser = async () => {
    try {
      if (SupabaseService.isConfigured()) {
        await SupabaseService.signOut();
      }
    } catch (err) {
      console.error('Erro ao encerrar sessão no BD:', err);
    }
    setSupabaseUser(null);
    setIsOperatorAuthenticated(false);
    const loggedOutProfile = AppStorage.getGuestUserProfile();
    setUserProfile(loggedOutProfile);
    if (SupabaseService.isConfigured()) {
      AppStorage.clearOperationalPii();
      setOrders([]);
      setCustomers([]);
      setUsers([]);
      setFinancialRecords([]);
      setProductionOrders([]);
      setStockMovements([]);
      setActivityNotices([]);
      setCrmLeads([]);
      setCrmInteractions([]);
      setCrmProspects([]);
      setCrmProspectQueue([]);
      setWhatsappConversations([]);
      setWhatsappChannelMetrics({ ...EMPTY_WHATSAPP_CHANNEL_METRICS });
      setCrmWhatsAppConfig(normalizeCrmWhatsAppConfig(DEFAULT_CRM_WHATSAPP_CONFIG));
      setIsAvisosOpen(false);
      setSelectedOrder(undefined);
      setSelectedDeliveryIds([]);
      setRevenueGoals({});
    } else {
      AppStorage.clearUserProfile();
    }
  };

  if (effectiveUserProfile.ativo === false) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-[#f8f9ff] p-6 font-sans">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl shadow-xl p-8 text-center space-y-4">
          <img
            src="/logo.jpg"
            alt="Beju Caramelos"
            className="w-16 h-16 mx-auto rounded-full object-cover ring-4 ring-rose-100"
          />
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">
            Acesso Desativado
          </div>
          <h1 className="text-lg font-bold text-slate-900">Conta sem permissão ativa</h1>
          <p className="text-xs text-slate-600 leading-relaxed">
            O usuário <strong>{effectiveUserProfile.nome}</strong> ({effectiveUserProfile.email}) está com o acesso desativado no sistema. Entre em contato com um administrador ou troque de conta.
          </p>
          <button
            onClick={handleSignOutBlockedUser}
            className="w-full py-2.5 px-4 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl transition-colors"
          >
            Sair / Trocar Conta
          </button>
        </div>
      </div>
    );
  }

  if (trackingTokenParam) {
    return (
      <Suspense fallback={<div className="min-h-screen w-screen flex items-center justify-center bg-[#f8f9ff] text-xs font-semibold text-slate-500">Carregando acompanhamento do pedido...</div>}>
        <RastreioPedidoScreen token={trackingTokenParam} />
      </Suspense>
    );
  }

  if (isCardapioDigitalOpen) {
    const isFromUrlOnly = new URLSearchParams(window.location.search).get('cardapio') === '1';
    return (
      <Suspense fallback={<div className="min-h-screen w-screen flex items-center justify-center bg-[#f8f9ff] text-xs font-semibold text-slate-500">Carregando Cardápio Digital...</div>}>
        <CardapioDigitalScreen
          products={products}
          categories={categories}
          units={units}
          digitalMenus={digitalMenus}
          stock={stock}
          orders={supabaseUser || isOperatorAuthenticated ? orders : []}
          customers={supabaseUser || isOperatorAuthenticated ? customers : []}
          deliveryFeeZones={deliveryFeeZones}
          publicReservedStock={publicReservedStock}
          introConfig={cardapioIntroConfig}
          thankYouConfig={cardapioThankYouConfig}
          onSubmitOrder={async (newOrder, customerRecord) => {
            if (isSupabaseOnline && SupabaseService.isConfigured()) {
              const confirmed = await SupabaseService.submitPublicMenuOrder(newOrder, customerRecord);
              if (supabaseUser || isOperatorAuthenticated) {
                void loadDataFromSupabase(true);
              } else {
                void SupabaseService.getPublicReservedStock()
                  .then(setPublicReservedStock)
                  .catch(() => {});
              }
              return confirmed;
            }
            await handleSaveOrder(newOrder);
            const normPhone = customerRecord.telefone.replace(/\D/g, '');
            const existingCust = customers.find(
              c =>
                c.telefone.replace(/\D/g, '') === normPhone ||
                c.nome.trim().toLowerCase() === customerRecord.nome.trim().toLowerCase()
            );
            await handleSaveCustomer(
              existingCust ? { ...existingCust, ...customerRecord, id: existingCust.id } : customerRecord
            );
            return newOrder;
          }}
          onBackToAdmin={
            isFromUrlOnly
              ? () => {
                  window.history.replaceState({}, '', window.location.pathname);
                  setIsCardapioDigitalOpen(false);
                }
              : () => setIsCardapioDigitalOpen(false)
          }
        />
      </Suspense>
    );
  }

  if (!supabaseUser && !isOperatorAuthenticated) {
    return (
      <LandingScreen
        users={users}
        units={units}
        isSupabaseOnline={isSupabaseOnline}
        onUpdateUserProfile={(profile) => {
          setUserProfile(profile);
          if (!SupabaseService.isConfigured()) {
            AppStorage.saveUserProfile(profile);
          }
          setIsOperatorAuthenticated(true);
          triggerButterflyIfJuliana(profile.nome);
          triggerPrincessIfMarina(profile.nome, profile.email);
        }}
        onRegisterUser={handleSaveUser}
        onSupabaseAuthChange={handleRefreshAuth}
        onOpenCardapioDigital={() => setIsCardapioDigitalOpen(true)}
      />
    );
  }

  return (
    <div
      className="w-full flex flex-col bg-[#f8f9ff] text-[#0f172a] select-none overflow-hidden font-sans"
      style={{ height: '100dvh' }}
    >
      {/* 1. Top Title Bar */}
      <Header
        units={allowedUnits}
        activeUnitId={activeUnitId}
        onSelectUnit={setActiveUnitId}
        userProfile={effectiveUserProfile}
        users={users}
        onOpenSettings={() => handleNavigateScreen('configuracoes')}
        isSupabaseOnline={isSupabaseOnline}
        isOperatorAuthenticated={isOperatorAuthenticated}
        supabaseUser={supabaseUser}
        onUpdateUserProfile={(profile) => {
          setUserProfile(profile);
          setIsOperatorAuthenticated(true);
          triggerButterflyIfJuliana(profile.nome);
          triggerPrincessIfMarina(profile.nome, profile.email);
        }}
        onRegisterUser={handleSaveUser}
        onRefreshAuth={handleRefreshAuth}
        onLogout={handleSignOutBlockedUser}
        activeDate={activeDate}
        activeShift={activeShift}
        onChangeDate={setActiveDate}
        onChangeShift={setActiveShift}
      />

      {/* 2. Main Workspace Layout with 3 Columns */}
      <div className="flex-1 min-h-0 w-full flex overflow-hidden">
        {/* Column 1: Left Navigation Rail */}
        <Sidebar
          currentScreen={currentScreen}
          onNavigate={handleNavigateScreen}
          userRole={effectiveUserProfile.role}
          allowedScreens={effectiveUserProfile.telasPermitidas}
          confirmedOrdersCount={confirmedOrdersCount}
          itemsToProduceCount={itemsToProduceCount}
          lowStockCount={lowStockCount}
          pendingDeliveriesCount={pendingDeliveriesCount}
          pendingFinancialCount={pendingFinancialCount}
          pendingCustomersCount={pendingCustomersCount}
          activeProductsCount={activeProductsCount}
          activeUnitsCount={activeUnitsCount}
          selectedDeliveriesCount={selectedDeliveryIds.length}
          avisos24hCount={avisos24h.length}
          avisosUnreadCount={avisosUnreadCount}
          latestAvisoPreview={unreadAvisos24h[0] ? { emoji: unreadAvisos24h[0].emoji, titulo: unreadAvisos24h[0].titulo } : null}
          avisosPreviewItems={unreadAvisos24h.slice(0, 12).map(item => ({
            id: item.id,
            emoji: item.emoji,
            badgeLabel: item.badgeLabel,
            titulo: item.titulo,
            mensagem: item.mensagem,
            atorNome: item.atorNome,
            createdAt: item.createdAt,
            severidade: item.severidade
          }))}
          onMarkAvisoRead={handleMarkAvisoRead}
          onOpenAvisos={() => setIsAvisosOpen(true)}
        />

        {/* Column 2: Center Main Content Screen */}
        <main className="flex-1 min-w-0 flex flex-col overflow-hidden">
          <Suspense fallback={<div className="flex-1 flex items-center justify-center text-xs font-semibold text-slate-400">Carregando tela...</div>}>
          {!canAccessCurrentScreen ? (
            <div className="flex-1 flex items-center justify-center p-6">
              <div className="max-w-sm w-full bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-2 shadow-xs">
                <h2 className="text-sm font-bold text-slate-900">Sem acesso a esta tela</h2>
                <p className="text-xs text-slate-500">
                  Seu usuário não possui permissão para visualizar esta opção do menu. Solicite liberação ao administrador.
                </p>
              </div>
            </div>
          ) : (
          <>
          {currentScreen === 'pedidos' && (
            <PedidosScreen
              orders={allowedOrders}
              products={products}
              units={allowedUnits}
              categories={categories}
              customers={customers}
              stock={allowedStock}
              deliveryFeeZones={deliveryFeeZones}
              activeUnitId={activeUnitId}
              currentUserRole={effectiveUserProfile.role}
              onVerifyPin={handleVerifyCurrentUserPin}
              requestedStatusFilter={pedidosStatusFilterRequest}
              onConsumeStatusFilterRequest={handleConsumePedidosFilter}
              prefillNewOrder={pedidosPrefillRequest}
              onConsumePrefillNewOrder={() => setPedidosPrefillRequest(null)}
              parsedOrderImport={pedidosParsedImportRequest}
              onConsumeParsedOrderImport={() => setPedidosParsedImportRequest(null)}
              onSaveOrder={handleSaveOrder}
              onDeleteOrder={handleDeleteOrder}
              selectedOrderId={selectedOrder?.id}
              onSelectOrder={setSelectedOrder}
              onSaveCustomer={handleSaveCustomer}
            />
          )}

          {currentScreen === 'producao' && (
            <ProducaoScreen
              orders={orders}
              products={products}
              units={units}
              categories={categories}
              productionOrders={productionOrders}
              userRole={effectiveUserProfile.role}
              onSaveProductionOrder={handleSaveProductionOrder}
              onUpdateOrderStatus={handleUpdateOrderStatus}
            />
          )}

          {currentScreen === 'estoque' && (
            <EstoqueScreen
              stock={allowedStock}
              stockMovements={stockMovements}
              orders={orders}
              products={products}
              categories={categories}
              units={allowedUnits}
              activeUnitId={activeUnitId}
              userRole={effectiveUserProfile.role}
              onUpdateStock={async (newStock) => {
                newStock.forEach(nextItem => {
                  const prevItem = stock.find(
                    s => s.unidadeId === nextItem.unidadeId && s.produtoId === nextItem.produtoId
                  );
                  if (prevItem && prevItem.quantidadeAtual > 0 && nextItem.quantidadeAtual <= 0) {
                    const prodName = products.find(p => p.id === nextItem.produtoId)?.descricao || 'Produto';
                    const unitName = units.find(u => u.id === nextItem.unidadeId)?.nome || 'Unidade';
                    void recordActivityNotice({
                      tipo: 'ESTOQUE_FALTA',
                      severidade: 'ALERTA',
                      titulo: `Zerou o pote! ${prodName} em falta`,
                      mensagem: `Saldo zerado em ${unitName}. Hora de produzir ou transferir!`,
                      unidadeId: nextItem.unidadeId,
                      referenciaId: `${nextItem.unidadeId}::${nextItem.produtoId}`,
                    });
                  }
                });
                setStock(newStock);
                AppStorage.saveStock(newStock);
                if (isSupabaseOnline) {
                  try {
                    await SupabaseService.saveStock(newStock);
                    const freshStock = await SupabaseService.getStock();
                    setStock(freshStock);
                    AppStorage.saveStock(freshStock);
                  } catch (e) {
                    console.error(e);
                  }
                }
              }}
              onDeleteStockItem={async (stockId) => {
                if (isSupabaseOnline) {
                  try {
                    await SupabaseService.deleteStockItem(stockId);
                  } catch (e) {
                    console.error(e);
                  }
                }
              }}
              onRecordStockMovements={async (movements) => {
                if (movements.length === 0) return;
                setStockMovements(prev => {
                  const next = [...movements, ...prev];
                  if (!SupabaseService.isConfigured()) {
                    AppStorage.saveStockMovements(next);
                  }
                  return next;
                });
                if (isSupabaseOnline) {
                  try {
                    for (const mov of movements) {
                      await SupabaseService.saveStockMovement(mov);
                    }
                  } catch (e) {
                    console.error('Erro ao salvar movimentações de estoque:', e);
                  }
                }
              }}
            />
          )}

          {currentScreen === 'entregas' && (
            <EntregasScreen
              orders={scopedOrders}
              products={products}
              units={allowedUnits}
              customers={customers}
              selectedDeliveryIds={selectedDeliveryIds}
              onChangeSelectedDeliveryIds={setSelectedDeliveryIds}
              onOpenRouteTool={handleOpenRoteiroTool}
              onUpdateOrderStatus={handleUpdateOrderStatus}
              stock={allowedStock}
              onOpenOrderInPedidos={handleOpenOrderInPedidos}
              onOpenCustomerInClientes={handleOpenCustomerInClientes}
              onVerifyPin={handleVerifyCurrentUserPin}
            />
          )}

          {currentScreen === 'financeiro' && (
            <FinanceiroScreen
              orders={allowedOrders}
              products={products}
              units={allowedUnits}
              activeUnitId={activeUnitId}
              financialChannels={financialChannels}
              financialRecords={financialRecords}
              userProfile={effectiveUserProfile}
              onSaveFinancialRecord={handleSaveFinancialRecord}
              onSaveFinancialChannel={handleSaveFinancialChannel}
              onDeleteFinancialChannel={handleDeleteFinancialChannel}
              onOpenOrderInPedidos={handleOpenOrderInPedidos}
              onVerifyPin={handleVerifyCurrentUserPin}
            />
          )}

          {currentScreen === 'clientes' && (
            <ClientesScreen
              customers={customers}
              orders={orders}
              products={products}
              units={units}
              userProfile={effectiveUserProfile}
              activeUnitId={activeUnitId === 'all' ? 'TODAS' : activeUnitId}
              crmLeads={crmLeads}
              crmInteractions={crmInteractions}
              crmStages={crmStagesConfig}
              crmReguasConfig={crmReguasConfig}
              crmProspects={crmProspects}
              crmProspectQueue={crmProspectQueue}
              crmProspeccaoConfig={crmProspeccaoConfig}
              financialRecords={financialRecords}
              financialChannels={financialChannels}
              requestedTab={clientesTabRequest}
              onConsumeRequestedTab={() => setClientesTabRequest(null)}
              requestedCustomerEdit={requestedCustomerEdit}
              onConsumeCustomerEditRequest={() => setRequestedCustomerEdit(null)}
              onSaveCustomer={handleSaveCustomer}
              onDeleteCustomer={handleDeleteCustomer}
              onOpenOrderInPedidos={handleOpenOrderInPedidos}
              onOpenCustomerOrdersInPedidos={handleOpenCustomerOrdersInPedidos}
              onSaveCrmLead={handleSaveCrmLead}
              onDeleteCrmLead={handleDeleteCrmLead}
              onSaveCrmInteraction={handleSaveCrmInteraction}
              onDeleteCrmInteraction={handleDeleteCrmInteraction}
              onVerifyPin={handleVerifyCurrentUserPin}
              onSaveCrmStages={handleSaveCrmStages}
              onSaveCrmReguas={handleSaveCrmReguas}
              onSaveCrmProspeccaoConfig={handleSaveCrmProspeccaoConfig}
              onBulkImportProspects={handleBulkImportProspects}
              onSaveCrmProspect={handleSaveCrmProspect}
              onDeleteCrmProspect={handleDeleteCrmProspect}
              onBulkDeleteCrmProspects={handleBulkDeleteCrmProspects}
              onBulkUpdateCrmProspectPhones={handleBulkUpdateCrmProspectPhones}
              onEnqueueProspectBatch={handleEnqueueProspectBatch}
              onUpdateProspectQueueItem={handleUpdateProspectQueueItem}
              onBulkUpdateProspectQueueStatus={handleBulkUpdateProspectQueueStatus}
              onDeleteProspectQueueItems={handleDeleteProspectQueueItems}
              onPromoteProspectToLead={handlePromoteProspectToLead}
              adminUsers={users
                .filter(u => u.role === 'ADMIN' && u.ativo !== false)
                .map(u => ({ nome: u.nome, email: u.email }))}
              onReturnLeadToProspecting={handleReturnLeadToProspecting}
              onConvertLeadToOrder={handleConvertLeadToOrder}
              crmWhatsAppConfig={crmWhatsAppConfig}
              whatsappConversations={whatsappConversations}
              whatsappChannelMetrics={whatsappChannelMetrics}
              whatsappMessageRefreshNonce={whatsappMessageRefreshNonce}
              onSaveCrmWhatsAppConfig={handleSaveCrmWhatsAppConfig}
              onWhatsAppConversationUpdated={handleWhatsAppConversationUpdated}
              onRefreshWhatsAppConversations={handleRefreshWhatsAppConversations}
              onRefreshCrmInteractions={handleRefreshCrmInteractions}
              onRefreshProspectingQueue={handleRefreshProspectingQueue}
              onImportParsedOrderFromChat={handleImportParsedOrderFromChat}
            />
          )}

          {currentScreen === 'produtos' && (
            <ProdutosScreen
              products={products}
              categories={categories}
              units={units}
              digitalMenus={digitalMenus}
              userRole={effectiveUserProfile.role}
              onSaveProduct={handleSaveProduct}
              onDeleteProduct={handleDeleteProduct}
              onSaveCategory={handleSaveCategory}
              onDeleteCategory={handleDeleteCategory}
              onSaveDigitalMenu={handleSaveDigitalMenu}
              onDeleteDigitalMenu={handleDeleteDigitalMenu}
              onBatchImportProducts={handleBatchImportProducts}
            />
          )}

          {currentScreen === 'lojas' && (
            <LojasScreen
              units={units}
              products={products}
              categories={categories}
              stock={stock}
              userRole={effectiveUserProfile.role}
              onSaveUnit={handleSaveUnit}
              onDeleteUnit={handleDeleteUnit}
              onSaveOrder={handleSaveOrder}
              onUpdateStock={async (newStock) => {
                newStock.forEach(nextItem => {
                  const prevItem = stock.find(
                    s => s.unidadeId === nextItem.unidadeId && s.produtoId === nextItem.produtoId
                  );
                  if (prevItem && prevItem.quantidadeAtual > 0 && nextItem.quantidadeAtual <= 0) {
                    const prodName = products.find(p => p.id === nextItem.produtoId)?.descricao || 'Produto';
                    const unitName = units.find(u => u.id === nextItem.unidadeId)?.nome || 'Unidade';
                    void recordActivityNotice({
                      tipo: 'ESTOQUE_FALTA',
                      severidade: 'ALERTA',
                      titulo: `Zerou o pote! ${prodName} em falta`,
                      mensagem: `Saldo zerado em ${unitName}. Hora de produzir ou transferir!`,
                      unidadeId: nextItem.unidadeId,
                      referenciaId: `${nextItem.unidadeId}::${nextItem.produtoId}`,
                    });
                  }
                });
                setStock(newStock);
                AppStorage.saveStock(newStock);
                if (isSupabaseOnline) {
                  try {
                    await SupabaseService.saveStock(newStock);
                    const freshStock = await SupabaseService.getStock();
                    setStock(freshStock);
                    AppStorage.saveStock(freshStock);
                  } catch (e) {
                    console.error(e);
                  }
                }
              }}
              onDeleteStockItem={async (stockId) => {
                if (isSupabaseOnline) {
                  try {
                    await SupabaseService.deleteStockItem(stockId);
                  } catch (e) {
                    console.error(e);
                  }
                }
              }}
            />
          )}

          {currentScreen === 'configuracoes' && (
            <ConfiguracoesScreen
              userProfile={effectiveUserProfile}
              units={units}
              categories={categories}
              products={products}
              orders={orders}
              stock={stock}
              stockMovements={stockMovements}
              customers={customers}
              productionOrders={productionOrders}
              users={users}
              financialRecords={financialRecords}
              financialChannels={financialChannels}
              onSaveUserProfile={handleSaveUserProfile}
              onSaveUser={handleSaveUser}
              onToggleUserActive={handleToggleUserActive}
              onToggleUserCrm={handleToggleUserCrm}
              crmLeads={crmLeads}
              crmInteractions={crmInteractions}
              crmStagesConfig={crmStagesConfig}
              crmReguasConfig={crmReguasConfig}
              onRestoreFullBackup={handleRestoreFullBackup}
              isSupabaseOnline={isSupabaseOnline}
              onSyncSupabase={loadDataFromSupabase}
              revenueGoals={revenueGoals}
              onSaveRevenueGoals={handleSaveRevenueGoals}
              cardapioIntroConfig={cardapioIntroConfig}
              onSaveCardapioIntroConfig={handleSaveCardapioIntroConfig}
              cardapioThankYouConfig={cardapioThankYouConfig}
              onSaveCardapioThankYouConfig={handleSaveCardapioThankYouConfig}
              activeUnitId={activeUnitId}
              digitalMenus={digitalMenus}
              onSaveDigitalMenu={handleSaveDigitalMenu}
              onDeleteDigitalMenu={handleDeleteDigitalMenu}
              onOpenCardapioDigital={() => setIsCardapioDigitalOpen(true)}
              databaseEnvironment={databaseEnvironment}
              onSaveDatabaseEnvironment={handleSaveDatabaseEnvironment}
              onVerifyPin={handleVerifyCurrentUserPin}
              deliveryFeeZones={deliveryFeeZones}
              onSaveDeliveryFeeZone={handleSaveDeliveryFeeZone}
              onDeleteDeliveryFeeZone={handleDeleteDeliveryFeeZone}
            />
          )}

          {currentScreen === 'painel' && (
            <RightBar
              orders={allowedOrders}
              products={products}
              categories={categories}
              units={allowedUnits}
              digitalMenus={digitalMenus}
              customers={customers}
              onSaveCustomer={handleSaveCustomer}
              stock={allowedStock}
              activeUnitId={activeUnitId}
              financialRecords={financialRecords}
              financialChannels={financialChannels}
              selectedOrder={selectedOrder}
              onSelectOrder={setSelectedOrder}
              onSaveOrder={handleSaveOrder}
              selectedDeliveryIds={selectedDeliveryIds}
              onChangeSelectedDeliveryIds={setSelectedDeliveryIds}
              lowStockCount={lowStockCount}
              revenueGoals={revenueGoals}
              userRole={effectiveUserProfile.role}
              allowedScreens={effectiveUserProfile.telasPermitidas}
              currentScreen={currentScreen}
              onNavigate={handleNavigateScreen}
              onNavigateToPedidosFilter={handleNavigateToPedidosFilter}
              isMobileScreen={true}
              focusRoteiroSignal={focusRoteiroSignal}
              onOpenTutorial={() => setIsTutorialOpen(true)}
              crmEnabled={effectiveUserProfile.crmHabilitado !== false}
              crmLeads={crmLeads}
              crmProspects={crmProspects}
              crmProspectQueue={crmProspectQueue}
              whatsappConversations={whatsappConversations}
              crmWhatsAppConfig={crmWhatsAppConfig}
              whatsappChannelMetrics={whatsappChannelMetrics}
              onNavigateToCrmTab={handleNavigateToCrmTab}
            />
          )}
          </>
          )}
          </Suspense>
        </main>

        {/* Column 3: Right Side KPI & Tools Bar (Desktop) */}
        <Suspense fallback={null}>
          <RightBar
            orders={allowedOrders}
            products={products}
            categories={categories}
            units={allowedUnits}
            digitalMenus={digitalMenus}
            customers={customers}
            onSaveCustomer={handleSaveCustomer}
            stock={allowedStock}
            activeUnitId={activeUnitId}
            financialRecords={financialRecords}
            financialChannels={financialChannels}
            selectedOrder={selectedOrder}
            onSelectOrder={setSelectedOrder}
            onSaveOrder={handleSaveOrder}
            selectedDeliveryIds={selectedDeliveryIds}
            onChangeSelectedDeliveryIds={setSelectedDeliveryIds}
            lowStockCount={lowStockCount}
            revenueGoals={revenueGoals}
            userRole={effectiveUserProfile.role}
            allowedScreens={effectiveUserProfile.telasPermitidas}
            currentScreen={currentScreen}
            onNavigate={handleNavigateScreen}
            onNavigateToPedidosFilter={handleNavigateToPedidosFilter}
            focusRoteiroSignal={focusRoteiroSignal}
            onOpenTutorial={() => setIsTutorialOpen(true)}
            crmEnabled={effectiveUserProfile.crmHabilitado !== false}
            crmLeads={crmLeads}
            crmProspects={crmProspects}
            crmProspectQueue={crmProspectQueue}
            whatsappConversations={whatsappConversations}
            crmWhatsAppConfig={crmWhatsAppConfig}
            whatsappChannelMetrics={whatsappChannelMetrics}
            onNavigateToCrmTab={handleNavigateToCrmTab}
          />
        </Suspense>
      </div>

      <TutorialOverlay
        isOpen={isTutorialOpen}
        currentScreen={currentScreen}
        onClose={() => setIsTutorialOpen(false)}
      />

      <AvisosPanel
        isOpen={isAvisosOpen}
        onClose={() => setIsAvisosOpen(false)}
        notices24h={avisos24h}
        notices7d={avisos7d}
        unreadCount={avisosUnreadCount}
        readAvisoIds={readAvisoIdSet}
        avisosLastSeenAt={avisosLastSeenAt}
        onMarkAvisoRead={handleMarkAvisoRead}
        onMarkAllRead={handleMarkAvisosRead}
        onNavigateNotice={handleNavigateAviso}
      />

      {/* Floating WhatsApp Status Notification Prompt */}
      {statusNotificationPrompt && (() => {
        const promptMessage = formatStatusNotificationMessage(
          statusNotificationPrompt.order,
          statusNotificationPrompt.status,
          products,
          units
        );
        const showPixBadge =
          isPixPaymentPending(statusNotificationPrompt.order) &&
          statusNotificationPrompt.status !== 'CANCELADO' &&
          statusNotificationPrompt.status !== 'ENTREGUE';
        const resolvedPix = showPixBadge
          ? resolveOrderPixKey(statusNotificationPrompt.order, units)
          : '';

        return (
          <div className="fixed bottom-4 left-3 right-3 sm:left-auto sm:right-5 sm:bottom-5 z-50 sm:max-w-md w-auto sm:w-full bg-white border border-emerald-300 rounded-2xl shadow-2xl p-4 space-y-2.5 animate-in fade-in slide-in-from-bottom-4 print:hidden">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="p-2 rounded-xl bg-emerald-100 text-emerald-700 shrink-0">
                  <MessageSquare className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h4 className="text-xs font-bold text-slate-900 truncate">
                    Notificar {statusNotificationPrompt.order.clienteNome} no WhatsApp?
                  </h4>
                  <p className="text-[11px] text-slate-500 font-mono truncate">
                    {statusNotificationPrompt.order.numeroPedido} • Status: {statusNotificationPrompt.status}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setStatusNotificationPrompt(null)}
                aria-label="Fechar aviso do WhatsApp"
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {showPixBadge && (
              <div className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] font-mono font-bold text-emerald-800 truncate">
                Chave PIX: {resolvedPix}
              </div>
            )}

            <div className="max-h-32 overflow-y-auto whitespace-pre-wrap break-words text-[11px] bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-slate-700 leading-relaxed select-all">
              {promptMessage}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  dispatchWhatsAppMessage(statusNotificationPrompt.order.clienteTelefone, promptMessage);
                  setStatusNotificationPrompt(null);
                }}
                className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Enviar no WhatsApp</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(promptMessage);
                  setPromptCopied(true);
                  setTimeout(() => setPromptCopied(false), 2000);
                }}
                title="Copiar resumo para área de transferência"
                aria-label="Copiar resumo"
                className="py-2 px-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer inline-flex items-center gap-1 shrink-0"
              >
                {promptCopied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{promptCopied ? 'Copiado' : 'Copiar'}</span>
              </button>
              <button
                type="button"
                onClick={() => setStatusNotificationPrompt(null)}
                className="py-2 px-3 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold transition-colors cursor-pointer shrink-0"
              >
                Agora não
              </button>
            </div>
          </div>
        );
      })()}
      {isPendingOrdersDialogOpen && totalPendingOrdersForAppOpen > 0 && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-red-50 border-2 border-red-200 rounded-2xl shadow-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-red-100 border border-red-200 text-red-700 flex items-center justify-center shrink-0 font-mono font-extrabold text-sm">
                {totalPendingOrdersForAppOpen}
              </div>
              <div>
                <h2 className="text-base font-bold text-red-950">
                  Pedidos Pendentes por Loja
                </h2>
                <p className="text-xs text-red-800 mt-0.5">
                  Existem <strong>{totalPendingOrdersForAppOpen}</strong>{' '}
                  {totalPendingOrdersForAppOpen === 1 ? 'pedido pendente' : 'pedidos pendentes'} aguardando atendimento:
                </p>
              </div>
            </div>

            <div className="bg-white/80 border border-red-200/80 rounded-xl divide-y divide-red-100">
              {pendingOrdersByStore.map(item => (
                <div
                  key={item.unitId}
                  className="px-3.5 py-2.5 flex items-center justify-between text-xs"
                >
                  <span className="font-semibold text-red-950">{item.unitName}</span>
                  <span className="font-mono font-bold px-2 py-0.5 rounded-full bg-red-100 text-red-800">
                    {item.count} {item.count === 1 ? 'pendente' : 'pendentes'}
                  </span>
                </div>
              ))}
            </div>

            <p className="text-xs font-semibold text-red-950">
              Deseja ver a lista de pedidos pendentes?
            </p>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setIsPendingOrdersDialogOpen(false)}
                className="px-4 py-2 rounded-xl bg-white hover:bg-red-100 border border-red-200 text-red-900 text-xs font-bold cursor-pointer transition-colors"
              >
                Não
              </button>
              <button
                type="button"
                onClick={() => {
                  handleNavigateScreen('pedidos');
                  setPedidosStatusFilterRequest({
                    status: 'PENDENTE',
                    expandGroups: true,
                    nonce: Date.now()
                  });
                  setIsPendingOrdersDialogOpen(false);
                }}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold shadow-xs cursor-pointer transition-colors"
              >
                Sim
              </button>
            </div>
          </div>
        </div>
      )}

      <ButterflyFlight
        active={showJulianaButterfly}
        onComplete={() => setShowJulianaButterfly(false)}
      />

      <PrincessWalk
        active={showMarinaPrincess}
        onComplete={handleCompleteMarinaPrincess}
      />
    </div>
  );
};
export default App;
