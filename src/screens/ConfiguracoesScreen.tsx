import React, { useState, useRef, useEffect } from 'react';
import { useCompactToolbar } from '../hooks/useCompactToolbar';
import { UserProfile, StoreUnit, Category, DigitalMenu, DeliveryFeeZone, Product, Order, StockItem, StockMovement, Customer, ProductionOrder, MonthlyRevenueGoals, CardapioIntroConfig, CardapioThankYouConfig, OrderFinancialRecord, FinancialPaymentChannel, DatabaseEnvironment, CrmLead, CrmInteraction, CrmStageConfig, CrmReguasConfig, SidebarScreenId } from '../types';
import { CRM_REGUAS_CONFIG_KEY, CRM_STAGES_CONFIG_KEY } from '../utils/crmEngine';
import {
  ALL_SIDEBAR_SCREENS,
  canAccessScreen,
  canDisableUserConfiguracoes,
  canDisableUserCrm,
  getEffectiveAllowedScreens,
} from '../utils/permissions';
import { filterProductsForCardapio } from '../utils/cardapioVisibility';
import {
  DATABASE_ENV_CONFIG_KEY,
  isProductionDatabase,
  isProtectedDataCardEnabled,
} from '../utils/databaseEnvironment';
import { getMonthGoalForUnit, getMonthYearKey, getUnitMonthGoalKey, getYearGoalForUnit } from '../utils/revenueGoals';
import { 
  User, 
  Building2, 
  Database, 
  ShieldCheck, 
  Download, 
  Upload, 
  Save, 
  CheckCircle, 
  Sparkles,
  ExternalLink,
  Plus,
  Power,
  X,
  Users,
  Target,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  MessageSquare,
  Copy,
  Check,
  Truck,
  Trash2,
  LayoutGrid,
  List,
  AlertTriangle,
  Lock,
  Unlock,
  MapPin
} from 'lucide-react';
import { ExcelService, FullBackupPayload, LastBackupMeta } from '../services/excelService';
import { CurrencyInput, formatCurrencyBR } from '../components/CurrencyInput';
import { getOrderRevenueContribution } from '../utils/bonificacao';
import { SupabaseService } from '../services/supabaseService';
import {
  WhatsAppAutomationSettings,
  getWhatsAppAutomationSettings,
  saveWhatsAppAutomationSettings,
  extractPublicCheckoutOptions,
  extractWhatsAppTemplatesConfig,
  PUBLIC_CHECKOUT_OPTIONS_CONFIG_KEY,
  WHATSAPP_TEMPLATES_CONFIG_KEY,
  DEFAULT_WHATSAPP_TEMPLATES,
  DEFAULT_ORDER_SUMMARY_TEMPLATE,
  DEFAULT_PIX_INSTRUCTION_TEXT,
  DEFAULT_ROUTE_WHATSAPP_TEMPLATE,
  WA_SETTINGS_UPDATED_EVENT,
  openWhatsAppUrl
} from '../services/whatsappAutomationService';

interface ConfiguracoesScreenProps {
  userProfile: UserProfile;
  units: StoreUnit[];
  categories: Category[];
  products: Product[];
  orders: Order[];
  stock: StockItem[];
  stockMovements?: StockMovement[];
  customers: Customer[];
  productionOrders: ProductionOrder[];
  users: UserProfile[];
  financialRecords?: OrderFinancialRecord[];
  financialChannels?: FinancialPaymentChannel[];
  onSaveUserProfile: (profile: UserProfile) => void;
  onSaveUser: (user: UserProfile) => void;
  onToggleUserActive: (userId: string, ativo: boolean) => void;
  onToggleUserCrm?: (userId: string, crmHabilitado: boolean) => void;
  crmLeads?: CrmLead[];
  crmInteractions?: CrmInteraction[];
  crmStagesConfig?: CrmStageConfig[];
  crmReguasConfig?: CrmReguasConfig;
  onRestoreFullBackup: (data: FullBackupPayload) => void;
  isSupabaseOnline: boolean;
  onSyncSupabase?: () => Promise<void> | void;
  revenueGoals?: MonthlyRevenueGoals;
  onSaveRevenueGoals?: (goals: MonthlyRevenueGoals) => void;
  cardapioIntroConfig?: CardapioIntroConfig;
  onSaveCardapioIntroConfig?: (config: CardapioIntroConfig) => void;
  cardapioThankYouConfig?: CardapioThankYouConfig;
  onSaveCardapioThankYouConfig?: (config: CardapioThankYouConfig) => void;
  onOpenCardapioDigital?: () => void;
  activeUnitId?: string;
  digitalMenus?: DigitalMenu[];
  onSaveDigitalMenu?: (menu: DigitalMenu) => void;
  onDeleteDigitalMenu?: (menuId: string) => void;
  databaseEnvironment?: DatabaseEnvironment;
  onSaveDatabaseEnvironment?: (env: DatabaseEnvironment) => void;
  onVerifyPin?: (pin: string) => Promise<boolean> | boolean;
  deliveryFeeZones?: DeliveryFeeZone[];
  onSaveDeliveryFeeZone?: (zone: DeliveryFeeZone) => Promise<void> | void;
  onDeleteDeliveryFeeZone?: (zoneId: string) => Promise<void> | void;
}

export const ConfiguracoesScreen: React.FC<ConfiguracoesScreenProps> = ({
  userProfile,
  units,
  categories,
  products,
  orders,
  stock,
  stockMovements = [],
  customers,
  productionOrders,
  users,
  financialRecords = [],
  financialChannels = [],
  onSaveUserProfile,
  onSaveUser,
  onToggleUserActive,
  onToggleUserCrm,
  crmLeads = [],
  crmInteractions = [],
  crmStagesConfig,
  crmReguasConfig,
  onRestoreFullBackup,
  isSupabaseOnline,
  onSyncSupabase,
  revenueGoals = {},
  onSaveRevenueGoals,
  cardapioIntroConfig = { imageUrl: '/logo.jpg', phrase: 'Beju Caramelos', durationSeconds: 5 },
  onSaveCardapioIntroConfig,
  cardapioThankYouConfig = { imageUrl: '/logo.jpg', phrase: 'Muito obrigado!', durationSeconds: 3 },
  onSaveCardapioThankYouConfig,
  onOpenCardapioDigital,
  activeUnitId,
  digitalMenus = [],
  databaseEnvironment = 'PRODUCAO',
  onSaveDatabaseEnvironment,
  onVerifyPin,
  deliveryFeeZones = [],
  onSaveDeliveryFeeZone,
  onDeleteDeliveryFeeZone
}) => {
  const [activeTab, setActiveTab] = useState<'perfil' | 'usuarios' | 'empresas' | 'metas' | 'whatsapp' | 'cardapio' | 'banco'>('perfil');
  const [usersViewMode, setUsersViewMode] = useState<'CARDS' | 'TABLE'>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 'CARDS' : 'TABLE'
  );
  const [waSettings, setWaSettings] = useState<WhatsAppAutomationSettings>(() =>
    getWhatsAppAutomationSettings()
  );
  useEffect(() => {
    const syncWa = () => setWaSettings(getWhatsAppAutomationSettings());
    window.addEventListener(WA_SETTINGS_UPDATED_EVENT, syncWa);
    window.addEventListener('storage', syncWa);
    return () => {
      window.removeEventListener(WA_SETTINGS_UPDATED_EVENT, syncWa);
      window.removeEventListener('storage', syncWa);
    };
  }, []);
  const [waSavedSuccess, setWaSavedSuccess] = useState(false);
  const [catalogLinkCopied, setCatalogLinkCopied] = useState(false);
  const [copiedSpecificMenuKey, setCopiedSpecificMenuKey] = useState<string | null>(null);
  const [draftIntroConfig, setDraftIntroConfig] = useState<CardapioIntroConfig>(cardapioIntroConfig);
  const [introSavedSuccess, setIntroSavedSuccess] = useState(false);
  const [draftThankYouConfig, setDraftThankYouConfig] = useState<CardapioThankYouConfig>(cardapioThankYouConfig);
  const [thankYouSavedSuccess, setThankYouSavedSuccess] = useState(false);

  useEffect(() => {
    setDraftIntroConfig(cardapioIntroConfig);
  }, [cardapioIntroConfig]);

  useEffect(() => {
    setDraftThankYouConfig(cardapioThankYouConfig);
  }, [cardapioThankYouConfig]);
  const [selectedGoalYear, setSelectedGoalYear] = useState<number>(new Date().getFullYear());
  const [selectedGoalUnitId, setSelectedGoalUnitId] = useState<string>(
    () => activeUnitId || units.find(u => u.ativo)?.id || 'all'
  );
  const [draftGoals, setDraftGoals] = useState<MonthlyRevenueGoals>(revenueGoals);

  useEffect(() => {
    if (activeUnitId) {
      setSelectedGoalUnitId(activeUnitId);
    }
  }, [activeUnitId]);
  const [goalsSavedSuccess, setGoalsSavedSuccess] = useState(false);
  const [bulkGoalValue, setBulkGoalValue] = useState<string>('');
  const [formData, setFormData] = useState<UserProfile>(userProfile);
  const [saveSuccess, setSaveSuccess] = useState(false);

  // Gestão de usuários
  const [showUserModal, setShowUserModal] = useState(false);
  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
  const [userForm, setUserForm] = useState<UserProfile>({
    nome: '',
    email: '',
    avatarUrl: '',
    role: 'ATENDIMENTO',
    unidadePadraoId: units[0]?.id || '',
    autenticadoGoogle: false,
    ativo: true,
    unidadesPermitidas: units.map(u => u.id)
  });

  // Associação de lojas e telas por usuário
  const [selectedAssocUserId, setSelectedAssocUserId] = useState<string>('');
  const [selectedScreenUserId, setSelectedScreenUserId] = useState<string>('');
  const [exportingBackup, setExportingBackup] = useState<'XLSX' | 'JSON' | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);
  const [backupFeedback, setBackupFeedback] = useState<string | null>(null);
  const [lastBackupMeta, setLastBackupMeta] = useState<LastBackupMeta | null>(() => {
    try {
      const raw = localStorage.getItem('juju_last_backup_meta');
      return raw ? (JSON.parse(raw) as LastBackupMeta) : null;
    } catch {
      return null;
    }
  });
  const [myNewPassword, setMyNewPassword] = useState('');
  const [myConfirmPassword, setMyConfirmPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string | null>(null);

  useEffect(() => {
    setFormData(userProfile);
  }, [userProfile]);

  useEffect(() => {
    setDraftGoals(revenueGoals);
  }, [revenueGoals]);

  useEffect(() => {
    if (!selectedAssocUserId && users.length > 0) {
      setSelectedAssocUserId(users[0].id || users[0].email);
    }
  }, [users, selectedAssocUserId]);

  useEffect(() => {
    if (!selectedScreenUserId && users.length > 0) {
      const otherUser = users.find(
        u => u.email.toLowerCase() !== (userProfile.email || '').toLowerCase()
      );
      const initial = otherUser || users[0];
      setSelectedScreenUserId(initial.id || initial.email);
    }
  }, [users, selectedScreenUserId, userProfile.email]);
  const [mockLoading, setMockLoading] = useState<'populate' | 'clean' | null>(null);
  const [mockMessage, setMockMessage] = useState<string | null>(null);
  const [confirmCleanMock, setConfirmCleanMock] = useState(false);
  const [mockCardUnlocked, setMockCardUnlocked] = useState(false);
  const [restoreCardUnlocked, setRestoreCardUnlocked] = useState(false);
  const [unlockModalAction, setUnlockModalAction] = useState<
    | { type: 'unlock_card'; card: 'mock' | 'restore' }
    | { type: 'change_env'; nextEnv: DatabaseEnvironment }
    | null
  >(null);
  const [unlockPin, setUnlockPin] = useState('');
  const [unlockError, setUnlockError] = useState('');
  const [verifyingUnlockPin, setVerifyingUnlockPin] = useState(false);
  const [showZoneModal, setShowZoneModal] = useState(false);
  const [savingZone, setSavingZone] = useState(false);
  const [distanceSavedSuccess, setDistanceSavedSuccess] = useState(false);
  const [editingZone, setEditingZone] = useState<Partial<DeliveryFeeZone>>({
    bairro: '',
    cepPrefixo: '',
    unidadeAtendimentoId: '',
    taxaEntrega: 15,
    tempoEstimadoMinutos: 45,
    ativo: true,
  });
  const backupFileRef = useRef<HTMLInputElement>(null);
  const avatarFileRef = useRef<HTMLInputElement>(null);

  const isAdmin = userProfile.role === 'ADMIN';
  const isProdDb = isProductionDatabase(databaseEnvironment);
  const isMockCardLocked = !isProtectedDataCardEnabled(databaseEnvironment, mockCardUnlocked);
  const isRestoreCardLocked = !isProtectedDataCardEnabled(databaseEnvironment, restoreCardUnlocked);

  useEffect(() => {
    setMockCardUnlocked(false);
    setRestoreCardUnlocked(false);
    setConfirmCleanMock(false);
    setUnlockModalAction(null);
    setUnlockPin('');
    setUnlockError('');
  }, [activeTab, databaseEnvironment]);

  const openNewZoneModal = () => {
    const defaultUnit = units.find(u => u.ativo && u.tipo === 'LOJA') || units.find(u => u.ativo) || units[0];
    setEditingZone({
      id: `zone-${Date.now()}`,
      bairro: '',
      cepPrefixo: '',
      unidadeAtendimentoId: defaultUnit?.id || '',
      taxaEntrega: 15,
      tempoEstimadoMinutos: 45,
      ativo: true,
    });
    setShowZoneModal(true);
  };

  const openEditZoneModal = (zone: DeliveryFeeZone) => {
    setEditingZone({ ...zone });
    setShowZoneModal(true);
  };

  const handleSaveZoneModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || savingZone) return;
    const bairro = (editingZone.bairro || '').trim();
    if (!bairro) {
      alert('Informe o nome do bairro.');
      return;
    }
    const unitId = editingZone.unidadeAtendimentoId || units[0]?.id || '';
    if (!unitId) {
      alert('Selecione a unidade de atendimento.');
      return;
    }
    const normalized = bairro
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim();
    setSavingZone(true);
    try {
      await onSaveDeliveryFeeZone?.({
        id: editingZone.id || `zone-${Date.now()}`,
        bairro,
        bairroNormalizado: normalized,
        cepPrefixo: (editingZone.cepPrefixo || '').replace(/\D/g, '') || undefined,
        unidadeAtendimentoId: unitId,
        taxaEntrega: Math.max(0, Number(editingZone.taxaEntrega) || 0),
        tempoEstimadoMinutos: Math.max(1, Math.round(Number(editingZone.tempoEstimadoMinutos) || 45)),
        ativo: editingZone.ativo !== false,
      });
      setShowZoneModal(false);
    } catch (err: any) {
      alert(err?.message || 'Não foi possível salvar a zona de entrega.');
    } finally {
      setSavingZone(false);
    }
  };

  const persistWaSettings = (next: WhatsAppAutomationSettings) => {
    setWaSettings(next);
    saveWhatsAppAutomationSettings(next);
    if (isSupabaseOnline && isAdmin) {
      void SupabaseService.saveAppConfig(
        PUBLIC_CHECKOUT_OPTIONS_CONFIG_KEY,
        extractPublicCheckoutOptions(next)
      ).catch(err => console.warn('Falha ao salvar opções públicas de checkout:', err));
      void SupabaseService.saveAppConfig(
        WHATSAPP_TEMPLATES_CONFIG_KEY,
        extractWhatsAppTemplatesConfig(next)
      ).catch(err => console.warn('Falha ao salvar templates de WhatsApp na nuvem:', err));
    }
  };

  const handleAvatarFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const dataUrl = reader.result;
      const img = new Image();
      img.onload = () => {
        const maxSide = 256;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, w, h);
          setFormData(prev => ({ ...prev, avatarUrl: canvas.toDataURL('image/jpeg', 0.85) }));
        } else {
          setFormData(prev => ({ ...prev, avatarUrl: dataUrl }));
        }
      };
      img.onerror = () => {
        setFormData(prev => ({ ...prev, avatarUrl: dataUrl }));
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || '';

  const handleSaveProfile = async () => {
    setPasswordError(null);
    let updatedProfile = { ...formData };
    if (myNewPassword || myConfirmPassword) {
      if (!/^\d{8}$/.test(myNewPassword)) {
        setPasswordError('A nova senha deve conter exatamente 8 números.');
        return;
      }
      if (myNewPassword !== myConfirmPassword) {
        setPasswordError('A confirmação da senha não confere.');
        return;
      }
      updatedProfile = { ...updatedProfile, senha: myNewPassword };
      setMyNewPassword('');
      setMyConfirmPassword('');
    }
    await onSaveUserProfile(updatedProfile);
    setSaveSuccess(true);
    setTimeout(() => setSaveSuccess(false), 2500);
  };

  const openNewUserModal = () => {
    setEditingUser(null);
    setUserForm({
      id: `usr-${Date.now()}`,
      nome: '',
      email: '',
      avatarUrl: '',
      role: 'ATENDIMENTO',
      unidadePadraoId: units[0]?.id || '',
      autenticadoGoogle: false,
      ativo: true,
      crmHabilitado: true,
      unidadesPermitidas: units.map(u => u.id),
      telasPermitidas: undefined
    });
    setShowUserModal(true);
  };

  const openEditUserModal = (u: UserProfile) => {
    setEditingUser(u);
    setUserForm({
      ...u,
      ativo: u.ativo !== false,
      crmHabilitado: u.role === 'CONFEITEIRO' ? false : u.crmHabilitado !== false,
      unidadesPermitidas: u.unidadesPermitidas || [],
      telasPermitidas: Array.isArray(u.telasPermitidas) ? [...u.telasPermitidas] : undefined
    });
    setShowUserModal(true);
  };

  const handleSaveUserModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!userForm.nome.trim() || !userForm.email.trim()) {
      alert('Informe o nome e o e-mail do usuário.');
      return;
    }
    const pwd = (userForm.senha || '').trim();
    if ((!editingUser || pwd.length > 0) && !/^\d{8}$/.test(pwd)) {
      alert('A senha deve conter exatamente 8 números (ex: 12345678).');
      return;
    }
    const nextCrm = userForm.role === 'CONFEITEIRO' ? false : userForm.crmHabilitado !== false;
    const nextAtivo = userForm.ativo !== false;
    if (
      editingUser &&
      editingUser.role === 'ADMIN' &&
      editingUser.ativo !== false &&
      editingUser.crmHabilitado !== false &&
      !canDisableUserCrm(editingUser, users) &&
      (userForm.role !== 'ADMIN' || !nextAtivo || !nextCrm)
    ) {
      alert('Pelo menos um administrador ativo deve manter acesso ao CRM.');
      return;
    }
    const nextHasConfigAccess = canAccessScreen(userForm.role, 'configuracoes', userForm.telasPermitidas);
    if (
      editingUser &&
      !canDisableUserConfiguracoes(editingUser, users) &&
      (!nextAtivo || !nextHasConfigAccess)
    ) {
      alert('Pelo menos um administrador ativo deve manter acesso à tela de Configurações.');
      return;
    }
    onSaveUser({
      ...userForm,
      crmHabilitado: nextCrm,
      telasPermitidas: Array.isArray(userForm.telasPermitidas) ? userForm.telasPermitidas : undefined,
      senha: pwd.length === 8 ? pwd : editingUser?.senha
    });
    setShowUserModal(false);
  };

  const selectedAssocUser = users.find(u => (u.id || u.email) === selectedAssocUserId) || users[0];
  const selectedScreenUser = users.find(u => (u.id || u.email) === selectedScreenUserId) || users[0];

  const isConfigLockedForUser = (targetUser: UserProfile): boolean => {
    const isSelf =
      targetUser.email.trim().toLowerCase() === (userProfile.email || '').trim().toLowerCase();
    if (isSelf && targetUser.role === 'ADMIN') return true;
    return !canDisableUserConfiguracoes(targetUser, users);
  };

  const handleToggleUserScreen = (targetUser: UserProfile, screenId: SidebarScreenId) => {
    const currentScreens = getEffectiveAllowedScreens(targetUser.role, targetUser.telasPermitidas);
    const hasScreen = currentScreens.includes(screenId);
    if (hasScreen && screenId === 'configuracoes' && isConfigLockedForUser(targetUser)) {
      alert('Pelo menos um administrador ativo (e o seu próprio acesso) deve manter a tela Configurações habilitada.');
      return;
    }
    const nextScreens = hasScreen
      ? currentScreens.filter(id => id !== screenId)
      : [...currentScreens, screenId];
    onSaveUser({
      ...targetUser,
      telasPermitidas: nextScreens
    });
  };

  const handleBulkUserScreens = (
    targetUser: UserProfile,
    mode: 'ALL' | 'NONE' | 'DEFAULT'
  ) => {
    if (mode === 'DEFAULT') {
      onSaveUser({
        ...targetUser,
        telasPermitidas: undefined
      });
      return;
    }
    if (mode === 'ALL') {
      onSaveUser({
        ...targetUser,
        telasPermitidas: ALL_SIDEBAR_SCREENS.map(s => s.id)
      });
      return;
    }
    const keepConfig = isConfigLockedForUser(targetUser);
    onSaveUser({
      ...targetUser,
      telasPermitidas: keepConfig ? ['configuracoes'] : []
    });
  };

  const handleToggleUnitAssociation = (unitId: string) => {
    if (!selectedAssocUser) return;
    const current = selectedAssocUser.unidadesPermitidas || [];
    const exists = current.includes(unitId);
    const updated = exists ? current.filter(id => id !== unitId) : [...current, unitId];
    onSaveUser({
      ...selectedAssocUser,
      unidadesPermitidas: updated
    });
  };

  useEffect(() => {
    if (!isSupabaseOnline || activeTab !== 'banco') return;
    let active = true;
    void SupabaseService.getAppConfig<LastBackupMeta>('last_backup_meta').then(meta => {
      if (active && meta && meta.exportedAt) {
        setLastBackupMeta(meta);
        try {
          localStorage.setItem('juju_last_backup_meta', JSON.stringify(meta));
        } catch {
          // ignore localStorage quota errors
        }
      }
    });
    return () => {
      active = false;
    };
  }, [isSupabaseOnline, activeTab]);

  const buildBackupPayload = async (): Promise<FullBackupPayload> => {
    const localAppConfigs: Record<string, unknown> = {
      revenue_goals: revenueGoals,
      cardapio_intro_config: cardapioIntroConfig,
      cardapio_thankyou_config: cardapioThankYouConfig,
      [PUBLIC_CHECKOUT_OPTIONS_CONFIG_KEY]: extractPublicCheckoutOptions(waSettings),
      [WHATSAPP_TEMPLATES_CONFIG_KEY]: extractWhatsAppTemplatesConfig(waSettings),
      [DATABASE_ENV_CONFIG_KEY]: databaseEnvironment,
      ...(crmStagesConfig ? { [CRM_STAGES_CONFIG_KEY]: crmStagesConfig } : {}),
      ...(crmReguasConfig ? { [CRM_REGUAS_CONFIG_KEY]: crmReguasConfig } : {}),
    };

    if (!isSupabaseOnline) {
      return {
        units,
        categories,
        digitalMenus,
        products,
        orders,
        stock,
        stockMovements,
        customers,
        productionOrders,
        users,
        financialRecords,
        financialChannels,
        crmLeads,
        crmInteractions,
        appConfigs: localAppConfigs,
        deliveryFeeZones: deliveryFeeZones.map(z => ({
          id: z.id,
          unidade_atendimento_id: z.unidadeAtendimentoId,
          bairro: z.bairro,
          bairro_normalizado: z.bairroNormalizado,
          cep_prefixo: z.cepPrefixo ?? null,
          taxa_entrega: z.taxaEntrega,
          tempo_estimado_minutos: z.tempoEstimadoMinutos ?? null,
          ativo: z.ativo,
        }))
      };
    }

    const [
      dbUnits,
      dbCats,
      dbDigitalMenus,
      dbProds,
      dbOrders,
      dbStock,
      dbStockMovs,
      dbCustomers,
      dbProdOrders,
      dbUsers,
      dbFinRecs,
      dbFinChs,
      dbAppConfigs,
      dbDeliveryZones,
      dbCrmLeads,
      dbCrmInteractions,
      dbCrmProspects,
      dbCrmProspectQueue,
      dbExtratosImportados,
      dbExtratoLancamentos,
      dbExtratoVinculos,
      dbConciliacaoPeriodos,
      dbAvisosAtividade,
      dbConfigAssistente,
      dbWhatsappConversas,
      dbWhatsappMensagens
    ] = await Promise.all([
      SupabaseService.getUnits().catch(() => units),
      SupabaseService.getCategories().catch(() => categories),
      SupabaseService.getDigitalMenus().catch(() => digitalMenus),
      SupabaseService.getProducts().catch(() => products),
      SupabaseService.getOrders().catch(() => orders),
      SupabaseService.getStock().catch(() => stock),
      SupabaseService.getStockMovements().catch(() => stockMovements),
      SupabaseService.getCustomers().catch(() => customers),
      SupabaseService.getProductionOrders().catch(() => productionOrders),
      SupabaseService.getUsers().catch(() => users),
      SupabaseService.getOrderFinancialRecords().catch(() => financialRecords),
      SupabaseService.getFinancialPaymentChannels().catch(() => financialChannels),
      SupabaseService.getAllAppConfigs().catch(() => localAppConfigs),
      SupabaseService.getDeliveryFeeZones().catch(() => []),
      SupabaseService.getCrmLeads().catch(() => crmLeads),
      SupabaseService.getCrmInteractions().catch(() => crmInteractions),
      SupabaseService.getCrmProspects().catch(() => []),
      SupabaseService.getCrmProspectQueue().catch(() => []),
      SupabaseService.getRawTableForBackup('extratos_importados').catch(() => []),
      SupabaseService.getRawTableForBackup('extrato_lancamentos').catch(() => []),
      SupabaseService.getRawTableForBackup('extrato_conciliacao_vinculos').catch(() => []),
      SupabaseService.getRawTableForBackup('conciliacao_periodos_fechados').catch(() => []),
      SupabaseService.getRawTableForBackup('avisos_atividade').catch(() => []),
      SupabaseService.getRawTableForBackup('config_assistente').catch(() => []),
      SupabaseService.getRawTableForBackup('whatsapp_conversas').catch(() => []),
      SupabaseService.getRawTableForBackup('whatsapp_mensagens').catch(() => [])
    ]);

    return {
      units: dbUnits.length ? dbUnits : units,
      categories: dbCats.length ? dbCats : categories,
      digitalMenus: dbDigitalMenus.length ? dbDigitalMenus : digitalMenus,
      products: dbProds.length ? dbProds : products,
      orders: dbOrders.length ? dbOrders : orders,
      stock: dbStock.length ? dbStock : stock,
      stockMovements: dbStockMovs.length ? dbStockMovs : stockMovements,
      customers: dbCustomers.length ? dbCustomers : customers,
      productionOrders: dbProdOrders.length ? dbProdOrders : productionOrders,
      users: dbUsers.length ? dbUsers : users,
      financialRecords: dbFinRecs.length ? dbFinRecs : financialRecords,
      financialChannels: dbFinChs.length ? dbFinChs : financialChannels,
      crmLeads: dbCrmLeads.length ? dbCrmLeads : crmLeads,
      crmInteractions: dbCrmInteractions.length ? dbCrmInteractions : crmInteractions,
      appConfigs: Object.keys(dbAppConfigs).length ? dbAppConfigs : localAppConfigs,
      deliveryFeeZones: dbDeliveryZones,
      crmProspects: dbCrmProspects,
      crmProspectQueue: dbCrmProspectQueue,
      extratosImportados: dbExtratosImportados,
      extratoLancamentos: dbExtratoLancamentos,
      extratoConciliacaoVinculos: dbExtratoVinculos,
      conciliacaoPeriodosFechados: dbConciliacaoPeriodos,
      avisosAtividade: dbAvisosAtividade,
      configAssistente: dbConfigAssistente,
      whatsappConversas: dbWhatsappConversas,
      whatsappMensagens: dbWhatsappMensagens
    };
  };

  const recordBackupMeta = (format: 'XLSX' | 'JSON', payload: FullBackupPayload) => {
    const totalRecords =
      (payload.units?.length || 0) +
      (payload.categories?.length || 0) +
      (payload.digitalMenus?.length || 0) +
      (payload.products?.length || 0) +
      (payload.orders?.length || 0) +
      (payload.stock?.length || 0) +
      (payload.stockMovements?.length || 0) +
      (payload.customers?.length || 0) +
      (payload.productionOrders?.length || 0) +
      (payload.users?.length || 0) +
      (payload.financialChannels?.length || 0) +
      (payload.financialRecords?.length || 0) +
      (payload.crmLeads?.length || 0) +
      (payload.crmInteractions?.length || 0) +
      Object.keys(payload.appConfigs || {}).length +
      (payload.deliveryFeeZones?.length || 0) +
      (payload.crmProspects?.length || 0) +
      (payload.crmProspectQueue?.length || 0) +
      (payload.extratosImportados?.length || 0) +
      (payload.extratoLancamentos?.length || 0) +
      (payload.extratoConciliacaoVinculos?.length || 0) +
      (payload.conciliacaoPeriodosFechados?.length || 0) +
      (payload.avisosAtividade?.length || 0) +
      (payload.configAssistente?.length || 0) +
      (payload.whatsappConversas?.length || 0) +
      (payload.whatsappMensagens?.length || 0);

    const meta: LastBackupMeta = {
      exportedAt: new Date().toISOString(),
      exportedBy: userProfile.nome || userProfile.email || 'Operador',
      format,
      totalRecords
    };
    setLastBackupMeta(meta);
    try {
      localStorage.setItem('juju_last_backup_meta', JSON.stringify(meta));
    } catch {
      // ignore localStorage quota errors
    }
    if (isSupabaseOnline) {
      void SupabaseService.saveAppConfig('last_backup_meta', meta).catch(err =>
        console.warn('Não foi possível registrar last_backup_meta no Supabase:', err)
      );
    }
    return totalRecords;
  };

  const handleExportFullBackup = async () => {
    setExportingBackup('XLSX');
    setBackupError(null);
    setBackupFeedback(null);
    try {
      const payload = await buildBackupPayload();
      ExcelService.exportFullBackup(
        payload.units || [],
        payload.categories || [],
        payload.products || [],
        payload.orders || [],
        payload.stock || [],
        payload.customers || [],
        payload.productionOrders || [],
        payload.users || [],
        payload.financialRecords || [],
        payload.financialChannels || [],
        payload.stockMovements || [],
        payload.appConfigs || {},
        payload.deliveryFeeZones || [],
        payload.digitalMenus || [],
        payload.crmLeads || [],
        payload.crmInteractions || [],
        {
          crmProspects: payload.crmProspects,
          crmProspectQueue: payload.crmProspectQueue,
          extratosImportados: payload.extratosImportados,
          extratoLancamentos: payload.extratoLancamentos,
          extratoConciliacaoVinculos: payload.extratoConciliacaoVinculos,
          conciliacaoPeriodosFechados: payload.conciliacaoPeriodosFechados,
          avisosAtividade: payload.avisosAtividade,
          configAssistente: payload.configAssistente,
          whatsappConversas: payload.whatsappConversas,
          whatsappMensagens: payload.whatsappMensagens,
        }
      );
      const total = recordBackupMeta('XLSX', payload);
      setBackupFeedback(`Planilha .xlsx exportada com sucesso (${total} registros em todas as tabelas).`);
    } catch (err: any) {
      console.error('Erro ao exportar backup .xlsx:', err);
      const msg = err?.message ? String(err.message) : 'Erro inesperado ao gerar planilha .xlsx.';
      setBackupError(`Falha ao exportar .xlsx: ${msg}`);
      alert(`Não foi possível gerar o backup .xlsx:\n${msg}`);
    } finally {
      setExportingBackup(null);
    }
  };

  const handleExportFullBackupJson = async () => {
    setExportingBackup('JSON');
    setBackupError(null);
    setBackupFeedback(null);
    try {
      const payload = await buildBackupPayload();
      ExcelService.exportFullBackupJson(payload, userProfile.nome || userProfile.email || 'Operador');
      const total = recordBackupMeta('JSON', payload);
      setBackupFeedback(`Snapshot .json exportado com sucesso (${total} registros sem truncamento).`);
    } catch (err: any) {
      console.error('Erro ao exportar backup .json:', err);
      const msg = err?.message ? String(err.message) : 'Erro inesperado ao gerar snapshot .json.';
      setBackupError(`Falha ao exportar .json: ${msg}`);
      alert(`Não foi possível gerar o snapshot .json:\n${msg}`);
    } finally {
      setExportingBackup(null);
    }
  };

  const handleBackupUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (isRestoreCardLocked) {
      if (backupFileRef.current) backupFileRef.current.value = '';
      return;
    }
    const file = e.target.files?.[0];
    if (!file) return;

    const confirmed = window.confirm(
      isSupabaseOnline
        ? `Deseja restaurar o backup "${file.name}"?\n\nOs dados operacionais serão carregados na sessão atual e as configurações/taxas de bairro serão sincronizadas com o banco. Para restauração completa no PostgreSQL em produção, utilize pg_restore (docs/BACKUP_POLICY.md).`
        : `Deseja restaurar o backup "${file.name}"?\n\nOs dados carregados na sessão serão atualizados com o conteúdo do arquivo.`
    );
    if (!confirmed) {
      if (backupFileRef.current) backupFileRef.current.value = '';
      return;
    }

    try {
      const isJson = file.name.toLowerCase().endsWith('.json');
      const data = isJson
        ? await ExcelService.importFullBackupJson(file)
        : await ExcelService.importFullBackup(file);
      onRestoreFullBackup(data);
      alert(
        isSupabaseOnline
          ? `Backup em ${isJson ? 'JSON (.json)' : 'Excel (.xlsx)'} carregado na sessão (e configurações/taxas de entrega sincronizadas com o Supabase)!`
          : `Backup completo em ${isJson ? 'JSON (.json)' : 'Excel (.xlsx)'} restaurado com sucesso na sessão local!`
      );
    } catch (err) {
      console.error(err);
      alert('Erro ao restaurar arquivo de backup. Verifique se o arquivo (.json ou .xlsx) é válido.');
    } finally {
      if (backupFileRef.current) backupFileRef.current.value = '';
    }
  };

  const handlePopulateMockData = async () => {
    if (isMockCardLocked) return;
    setConfirmCleanMock(false);
    setMockLoading('populate');
    setMockMessage(null);
    try {
      const counts = await SupabaseService.populateMockData();
      if (onSyncSupabase) await onSyncSupabase();
      setMockMessage(
        `Mock data populado (identificado com "MOCK")! Clientes: ${counts.clientes}, Pedidos: ${counts.pedidos} (${counts.itensPedido} itens), Movimentações: ${counts.movimentacoes}, Produção: ${counts.ordensProducao} (${counts.itensProducao} itens). Unidades, Produtos e Usuários preservados.`
      );
    } catch (err: any) {
      console.error('Erro ao popular mock data:', err);
      setMockMessage(`Erro ao popular mock data: ${err.message || 'Verifique as permissões do banco'}`);
    } finally {
      setMockLoading(null);
    }
  };

  const handleCleanMockData = async () => {
    if (isMockCardLocked) return;
    if (!confirmCleanMock) {
      setConfirmCleanMock(true);
      return;
    }
    setConfirmCleanMock(false);
    setMockLoading('clean');
    setMockMessage(null);
    try {
      await SupabaseService.cleanMockData();
      if (onSyncSupabase) await onSyncSupabase();
      setMockMessage('Registros identificados com "MOCK" limpos com sucesso! Dados reais e as tabelas de Unidades, Produtos e Usuários foram preservados.');
    } catch (err: any) {
      console.error('Erro ao limpar mock data:', err);
      setMockMessage(`Erro ao limpar mock data: ${err.message || 'Verifique as permissões do banco'}`);
    } finally {
      setMockLoading(null);
    }
  };

  const handleChangeDatabaseEnvironment = (nextEnv: DatabaseEnvironment) => {
    if (!isAdmin || nextEnv === databaseEnvironment) return;
    setUnlockModalAction({ type: 'change_env', nextEnv });
    setUnlockPin('');
    setUnlockError('');
  };

  const openUnlockModal = (card: 'mock' | 'restore') => {
    setUnlockModalAction({ type: 'unlock_card', card });
    setUnlockPin('');
    setUnlockError('');
  };

  const handleConfirmUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!unlockModalAction || verifyingUnlockPin) return;
    const trimmedPin = unlockPin.trim();
    if (!trimmedPin) {
      setUnlockError('Informe sua senha de operador.');
      return;
    }
    setVerifyingUnlockPin(true);
    setUnlockError('');
    try {
      const isValid = onVerifyPin ? await onVerifyPin(trimmedPin) : false;
      if (!isValid) {
        setUnlockError('Senha incorreta. Informe sua senha de operador para confirmar esta alteração.');
        return;
      }
      if (unlockModalAction.type === 'change_env') {
        if (isAdmin) {
          onSaveDatabaseEnvironment?.(unlockModalAction.nextEnv);
        }
      } else if (unlockModalAction.card === 'mock') {
        setMockCardUnlocked(true);
      } else {
        setRestoreCardUnlocked(true);
      }
      setUnlockModalAction(null);
      setUnlockPin('');
      setUnlockError('');
    } catch {
      setUnlockError('Não foi possível validar a senha agora. Tente novamente.');
    } finally {
      setVerifyingUnlockPin(false);
    }
  };

  const renderProductionLockControl = (target: 'mock' | 'restore', isLocked: boolean) => {
    if (!isAdmin) {
      return (
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-600 shrink-0">
          <Lock className="w-3.5 h-3.5 text-slate-400" />
          <span>Somente ADMIN</span>
        </span>
      );
    }
    if (!isProdDb) return null;
    if (isLocked) {
      return (
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-200">
            <Lock className="w-3 h-3" />
            <span>Bloqueado</span>
          </span>
          <button
            type="button"
            onClick={() => openUnlockModal(target)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-bold text-slate-800 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg shadow-2xs transition-colors cursor-pointer"
          >
            <Unlock className="w-3 h-3 text-amber-600" />
            <span>Desbloquear com senha</span>
          </button>
        </div>
      );
    }
    return (
      <div className="flex flex-wrap items-center gap-2 shrink-0">
        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
          <Unlock className="w-3 h-3" />
          <span>Desbloqueado</span>
        </span>
        <button
          type="button"
          onClick={() => {
            if (target === 'mock') {
              setMockCardUnlocked(false);
              setConfirmCleanMock(false);
            } else {
              setRestoreCardUnlocked(false);
            }
          }}
          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg transition-colors cursor-pointer"
        >
          <Lock className="w-3 h-3 text-slate-500" />
          <span>Bloquear</span>
        </button>
      </div>
    );
  };

  type ConfigTabId = 'perfil' | 'usuarios' | 'empresas' | 'metas' | 'whatsapp' | 'cardapio' | 'banco';
  const configTabs: { id: ConfigTabId; label: string; mobileLabel?: string; icon: React.ReactNode }[] = [
    { id: 'perfil', label: 'Perfil', icon: <User className="w-3.5 h-3.5 shrink-0" /> },
    ...(userProfile.role === 'ADMIN'
      ? [{ id: 'usuarios' as ConfigTabId, label: 'Usuários', icon: <Users className="w-3.5 h-3.5 shrink-0" /> }]
      : []),
    { id: 'empresas', label: 'Unidades', icon: <Building2 className="w-3.5 h-3.5 shrink-0" /> },
    { id: 'metas', label: 'Metas', icon: <Target className="w-3.5 h-3.5 shrink-0" /> },
    {
      id: 'whatsapp',
      label: 'WhatsApp',
      icon: <MessageSquare className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
    },
    {
      id: 'cardapio',
      label: 'Cardápio',
      icon: <Sparkles className="w-3.5 h-3.5 text-brand-600 shrink-0" />
    },
    { id: 'banco', label: 'Dados', icon: <Database className="w-3.5 h-3.5 shrink-0" /> }
  ];

  const { ref: topToolbarRef, isCompact: isTopToolbarCompact } =
    useCompactToolbar<HTMLDivElement>({
      deps: [activeTab],
    });

  return (
    <div className="flex-1 min-w-0 flex flex-col h-full bg-[#f8f9ff] overflow-hidden">
      {/* Top Header */}
      <div className="bg-white border-b border-[#e2e8f0] md:px-6 md:py-4">
        <div
          ref={topToolbarRef}
          data-toolbar-compact={isTopToolbarCompact ? 'true' : 'false'}
          className="max-w-5xl mx-auto flex flex-col md:flex-row md:items-center justify-between md:gap-4"
        >
          <div className="border-b border-[#e2e8f0] px-3 py-2.5 md:p-0 md:border-b-0">
            <h1 className="text-xl font-bold text-[#0f172a] font-sans flex flex-wrap items-center gap-2">
              <span>Configurações</span>
              <span className="text-xs font-mono font-semibold px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-800">
                {configTabs.find(t => t.id === activeTab)?.label || 'Perfil'}
              </span>
            </h1>
          </div>

          <div className="px-3 py-2 md:p-0">
            {/* Segmented Navigation Tabs */}
            <div data-toolbar-group className="grid grid-cols-3 md:inline-flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200 w-full md:w-auto">
              {configTabs.map(tab => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  title={tab.label}
                  aria-label={tab.label}
                  className={`toolbar-tab-btn flex items-center justify-center gap-1.5 h-8 px-2 md:px-2.5 lg:px-3 text-[11px] md:text-xs font-semibold rounded-lg transition-all min-w-0 ${
                    activeTab === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.icon}
                  {tab.mobileLabel ? (
                    <>
                      <span className="truncate md:hidden">{tab.mobileLabel}</span>
                      <span className="hidden md:inline toolbar-btn-label">{tab.label}</span>
                    </>
                  ) : (
                    <span className="truncate toolbar-btn-label">{tab.label}</span>
                  )}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Tab Contents */}
      <div className="flex-1 min-w-0 overflow-y-auto overflow-x-hidden p-3 sm:p-6">
        <div className="max-w-5xl mx-auto space-y-6">
        {/* SEÇÃO 1: PERFIL DO USUÁRIO */}
        {activeTab === 'perfil' && (
          <div className="bg-white border border-[#e2e8f0] rounded-xl p-4 sm:p-6 shadow-xs space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Meu Perfil</h2>
                <p className="text-xs text-slate-500">Dados do operador conectado e senha de acesso</p>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 text-[11px] font-mono font-semibold">
                {formData.role}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Nome Completo</label>
                <input
                  type="text"
                  value={formData.nome}
                  onChange={(e) => setFormData({ ...formData, nome: e.target.value })}
                  className="w-full bg-white border border-slate-300 rounded-lg p-2.5"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">E-mail Cadastrado</label>
                <input
                  type="email"
                  disabled
                  value={formData.email}
                  className="w-full bg-slate-100 border border-slate-300 rounded-lg p-2.5 text-slate-600 font-mono"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Nível de Permissão (Role)</label>
                <div className="relative flex items-center">
                  <select
                    value={formData.role}
                    onChange={(e) => setFormData({ ...formData, role: e.target.value as any })}
                    className="w-full h-9 appearance-none bg-white border border-slate-300 rounded-lg pl-3 pr-8 py-1 text-xs leading-normal font-medium cursor-pointer"
                  >
                    <option value="ADMIN">Administrador Geral</option>
                    <option value="GERENTE">Gerente de Loja</option>
                    <option value="ATENDIMENTO">Atendimento / Recepção WhatsApp</option>
                    <option value="CONFEITEIRO">Chef / Produção Central</option>
                  </select>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                </div>
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Unidade Padrão de Trabalho</label>
                <div className="relative flex items-center">
                  <select
                    value={formData.unidadePadraoId}
                    onChange={(e) => setFormData({ ...formData, unidadePadraoId: e.target.value })}
                    className="w-full h-9 appearance-none bg-white border border-slate-300 rounded-lg pl-3 pr-8 py-1 text-xs leading-normal font-medium cursor-pointer"
                  >
                    {units.map(u => (
                      <option key={u.id} value={u.id}>{u.nome}</option>
                    ))}
                  </select>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                </div>
              </div>

              <div className="col-span-full">
                <label className="font-semibold text-slate-700 block mb-1">Foto do Avatar</label>
                <div className="flex flex-wrap items-center gap-3">
                  <img
                    src={formData.avatarUrl || '/logo.jpg'}
                    alt={formData.nome}
                    className="w-12 h-12 rounded-full object-cover border border-slate-300 ring-2 ring-brand-500/20 shrink-0"
                  />
                  <input
                    ref={avatarFileRef}
                    type="file"
                    accept="image/*"
                    onChange={handleAvatarFileChange}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => avatarFileRef.current?.click()}
                    className="flex items-center gap-1.5 px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 rounded-lg text-xs font-semibold transition-colors shrink-0"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Selecionar Arquivo</span>
                  </button>
                  <input
                    type="text"
                    value={formData.avatarUrl}
                    onChange={(e) => setFormData({ ...formData, avatarUrl: e.target.value })}
                    placeholder="Ou cole a URL da imagem..."
                    className="flex-1 min-w-[160px] bg-white border border-slate-300 rounded-lg p-2.5 font-mono text-[11px]"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs pt-2 border-t border-slate-100">
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Nova Senha (8 números)</label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={8}
                  value={myNewPassword}
                  onChange={(e) => setMyNewPassword(e.target.value.replace(/\D/g, '').slice(0, 8))}
                  placeholder="Deixe em branco para manter"
                  className="w-full bg-white border border-slate-300 rounded-lg p-2.5 font-mono tracking-widest"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Confirmar Nova Senha</label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={8}
                  value={myConfirmPassword}
                  onChange={(e) => setMyConfirmPassword(e.target.value.replace(/\D/g, '').slice(0, 8))}
                  placeholder="Repita os 8 números"
                  className="w-full bg-white border border-slate-300 rounded-lg p-2.5 font-mono tracking-widest"
                />
              </div>
              {passwordError && (
                <p className="col-span-full text-xs font-semibold text-rose-600">{passwordError}</p>
              )}
            </div>

            <div className="pt-4 border-t border-slate-100 flex items-center justify-end gap-3">
              {saveSuccess && (
                <span className="text-xs font-semibold text-emerald-700 flex items-center gap-1">
                  <CheckCircle className="w-4 h-4" />
                  Salvo com sucesso!
                </span>
              )}
              <button
                onClick={handleSaveProfile}
                className="flex items-center gap-1.5 px-5 py-2.5 bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold rounded-lg shadow-sm"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Salvar Alterações</span>
              </button>
            </div>
          </div>
        )}

        {/* GESTÃO DE USUÁRIOS DO SISTEMA (APENAS ADMIN) */}
        {activeTab === 'usuarios' && userProfile.role === 'ADMIN' && (
          <div className="bg-white border border-[#e2e8f0] rounded-xl p-4 sm:p-6 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="p-2 rounded-lg bg-brand-50 text-brand-700 shrink-0">
                  <Users className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900">Usuários do Sistema</h3>
                  <p className="text-xs text-slate-500">
                    Inclua, edite ou ative/desative operadores com acesso ao sistema
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <div
                  className="inline-flex h-8 items-center rounded-lg border border-slate-300 bg-white p-0.5 shadow-2xs shrink-0"
                  role="group"
                  aria-label="Modo de visualização"
                >
                  <button
                    type="button"
                    onClick={() => setUsersViewMode('CARDS')}
                    title="Cards"
                    aria-label="Cards"
                    className={`h-full flex items-center justify-center px-2 rounded-md text-xs font-semibold transition-colors ${
                      usersViewMode === 'CARDS' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setUsersViewMode('TABLE')}
                    title="Tabela"
                    aria-label="Tabela"
                    className={`h-full flex items-center justify-center px-2 rounded-md text-xs font-semibold transition-colors ${
                      usersViewMode === 'TABLE' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <List className="w-3.5 h-3.5" />
                  </button>
                </div>

                <button
                  onClick={openNewUserModal}
                  title="Incluir Usuário"
                  aria-label="Incluir Usuário"
                  className="flex items-center justify-center gap-1.5 h-8 w-8 md:w-auto px-0 md:px-3.5 bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold rounded-lg shadow-2xs transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span className="hidden md:inline">Incluir Usuário</span>
                </button>
              </div>
            </div>

            {usersViewMode === 'CARDS' ? (
              users.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400">
                  Nenhum usuário cadastrado. Clique em "Incluir Usuário" para adicionar.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {users.map(u => {
                    const isActive = u.ativo !== false;
                    const unitName = units.find(un => un.id === u.unidadePadraoId)?.nome || 'Não definida';
                    const isEditingCard = showUserModal && Boolean(editingUser && (editingUser.id ? editingUser.id === u.id : editingUser.email === u.email));
                    return (
                      <div
                        key={u.id || u.email}
                        onClick={() => openEditUserModal(u)}
                        className={`rounded-xl border p-3.5 flex flex-col justify-between gap-3 min-w-0 overflow-hidden cursor-pointer transition-colors ${
                          isEditingCard
                            ? 'bg-brand-50/70 border-brand-400 ring-2 ring-brand-500 shadow-md'
                            : 'border-slate-200 bg-slate-50/40 hover:border-brand-400'
                        } ${!isActive ? 'opacity-60' : ''}`}
                      >
                        <div className="flex items-start justify-between gap-2 min-w-0">
                          <div className="flex items-center gap-2.5 min-w-0">
                            {u.avatarUrl ? (
                              <img
                                src={u.avatarUrl}
                                alt={u.nome}
                                className="w-9 h-9 rounded-full object-cover border border-slate-200 shrink-0"
                              />
                            ) : (
                              <div className="w-9 h-9 rounded-full bg-brand-100 text-brand-700 flex items-center justify-center font-bold text-xs shrink-0">
                                {u.nome.slice(0, 2).toUpperCase()}
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-slate-900 truncate">{u.nome}</div>
                              <div className="text-[11px] font-mono text-slate-500 truncate">{u.email}</div>
                            </div>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                              isActive
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-rose-50 text-rose-700 border border-rose-200'
                            }`}
                          >
                            {isActive ? 'Ativo' : 'Inativo'}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/70 min-w-0">
                          <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                            <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-bold shrink-0">
                              {u.role}
                            </span>
                            <span className="text-[11px] text-slate-600 truncate" title={unitName}>
                              {unitName}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold shrink-0 ${
                                Array.isArray(u.telasPermitidas)
                                  ? 'bg-brand-50 text-brand-700 border border-brand-200'
                                  : 'bg-slate-100 text-slate-600'
                              }`}
                              title="Telas habilitadas no menu lateral"
                            >
                              {getEffectiveAllowedScreens(u.role, u.telasPermitidas).length}/{ALL_SIDEBAR_SCREENS.length} telas
                            </span>
                          </div>
                          <div className="inline-flex items-center gap-2 shrink-0" onClick={(e) => e.stopPropagation()}>
                            {(() => {
                              const isLockedChef = u.role === 'CONFEITEIRO';
                              const crmOn = isLockedChef ? false : u.crmHabilitado !== false;
                              const isLastAdminWithCrm = u.role === 'ADMIN' && crmOn && !canDisableUserCrm(u, users);
                              const isLocked = isLockedChef || isLastAdminWithCrm;
                              const tip = isLockedChef
                                ? 'Confeiteiro não possui acesso à tela de Clientes/CRM'
                                : isLastAdminWithCrm
                                ? 'Pelo menos um administrador ativo deve manter acesso ao CRM'
                                : crmOn
                                ? 'Ocultar CRM para este usuário'
                                : 'Mostrar CRM para este usuário';
                              return (
                                <button
                                  type="button"
                                  role="switch"
                                  aria-checked={crmOn}
                                  disabled={isLocked}
                                  onClick={() => onToggleUserCrm?.(u.id || u.email, !crmOn)}
                                  title={tip}
                                  aria-label={`CRM Visível para ${u.nome}`}
                                  className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-full border text-[10px] font-bold transition-colors ${
                                    isLocked
                                      ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                                      : crmOn
                                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100 cursor-pointer'
                                      : 'bg-white text-slate-500 border-slate-300 hover:bg-slate-50 cursor-pointer'
                                  }`}
                                >
                                  <span>CRM</span>
                                  <span
                                    className={`w-5 h-3 rounded-full relative transition-colors ${
                                      crmOn ? 'bg-emerald-600' : 'bg-slate-300'
                                    }`}
                                  >
                                    <span
                                      className={`absolute top-0.5 w-2 h-2 rounded-full bg-white transition-all ${
                                        crmOn ? 'left-2.5' : 'left-0.5'
                                      }`}
                                    />
                                  </span>
                                </button>
                              );
                            })()}
                            <button
                              onClick={() => onToggleUserActive(u.id || u.email, !isActive)}
                              title={isActive ? 'Desativar usuário' : 'Ativar usuário'}
                              aria-label={isActive ? 'Desativar usuário' : 'Ativar usuário'}
                              className={`p-1.5 rounded-lg border bg-white transition-colors ${
                                isActive
                                  ? 'border-rose-200 text-rose-600 hover:bg-rose-50'
                                  : 'border-emerald-200 text-emerald-600 hover:bg-emerald-50'
                              }`}
                            >
                              <Power className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )
            ) : (
            <div className="overflow-x-auto max-w-full">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <th className="py-2.5 px-3">Usuário</th>
                    <th className="py-2.5 px-3">E-mail</th>
                    <th className="py-2.5 px-3">Cargo</th>
                    <th className="py-2.5 px-3">Unidade Padrão</th>
                    <th className="py-2.5 px-3">Telas Menu</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3 text-center">CRM Visível</th>
                    <th className="py-2.5 px-3 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {users.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-6 text-center text-slate-400">
                        Nenhum usuário cadastrado. Clique em "Incluir Usuário" para adicionar.
                      </td>
                    </tr>
                  ) : (
                    users.map(u => {
                      const isActive = u.ativo !== false;
                      const unitName = units.find(un => un.id === u.unidadePadraoId)?.nome || 'Não definida';
                      const isEditingRow = showUserModal && Boolean(editingUser && (editingUser.id ? editingUser.id === u.id : editingUser.email === u.email));
                      return (
                        <tr
                          key={u.id || u.email}
                          onClick={() => openEditUserModal(u)}
                          className={`cursor-pointer transition-colors ${
                            isEditingRow
                              ? 'bg-brand-50/70 ring-1 ring-inset ring-brand-400 border-l-4 border-l-brand-600'
                              : 'hover:bg-slate-50/70'
                          } ${!isActive ? 'opacity-60' : ''}`}
                        >
                          <td className="py-2.5 px-3 font-semibold text-slate-800 flex items-center gap-2">
                            {u.avatarUrl ? (
                              <img src={u.avatarUrl} alt={u.nome} className="w-7 h-7 rounded-full object-cover border border-slate-200" />
                            ) : (
                              <div className="w-7 h-7 rounded-full bg-brand-100 text-brand-700 flex items-center justify-center font-bold text-[10px]">
                                {u.nome.slice(0, 2).toUpperCase()}
                              </div>
                            )}
                            <span>{u.nome}</span>
                          </td>
                          <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600">{u.email}</td>
                          <td className="py-2.5 px-3">
                            <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-bold">
                              {u.role}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-slate-600">{unitName}</td>
                          <td className="py-2.5 px-3">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold ${
                                Array.isArray(u.telasPermitidas)
                                  ? 'bg-brand-50 text-brand-700 border border-brand-200'
                                  : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              {Array.isArray(u.telasPermitidas) ? 'Custom' : 'Padrão'} · {getEffectiveAllowedScreens(u.role, u.telasPermitidas).length}/{ALL_SIDEBAR_SCREENS.length}
                            </span>
                          </td>
                          <td className="py-2.5 px-3">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              isActive ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-rose-50 text-rose-700 border border-rose-200'
                            }`}>
                              {isActive ? 'Ativo' : 'Inativo'}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-center" onClick={(e) => e.stopPropagation()}>
                            {(() => {
                              const isLockedChef = u.role === 'CONFEITEIRO';
                              const crmOn = isLockedChef ? false : u.crmHabilitado !== false;
                              const isLastAdminWithCrm = u.role === 'ADMIN' && crmOn && !canDisableUserCrm(u, users);
                              const isLocked = isLockedChef || isLastAdminWithCrm;
                              const tip = isLockedChef
                                ? 'Confeiteiro não possui acesso à tela de Clientes/CRM'
                                : isLastAdminWithCrm
                                ? 'Pelo menos um administrador ativo deve manter acesso ao CRM'
                                : crmOn
                                ? 'Ocultar CRM para este usuário'
                                : 'Mostrar CRM para este usuário';
                              return (
                                <button
                                  type="button"
                                  role="switch"
                                  aria-checked={crmOn}
                                  disabled={isLocked}
                                  onClick={() => onToggleUserCrm?.(u.id || u.email, !crmOn)}
                                  title={tip}
                                  aria-label={`CRM Visível para ${u.nome}`}
                                  className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-full border text-[10px] font-bold transition-colors ${
                                    isLocked
                                      ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                                      : crmOn
                                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100 cursor-pointer'
                                      : 'bg-white text-slate-500 border-slate-300 hover:bg-slate-50 cursor-pointer'
                                  }`}
                                >
                                  <span
                                    className={`w-6 h-3.5 rounded-full relative transition-colors ${
                                      crmOn ? 'bg-emerald-600' : 'bg-slate-300'
                                    }`}
                                  >
                                    <span
                                      className={`absolute top-0.5 w-2.5 h-2.5 rounded-full bg-white transition-all ${
                                        crmOn ? 'left-3' : 'left-0.5'
                                      }`}
                                    />
                                  </span>
                                  <span>{crmOn ? 'Sim' : 'Não'}</span>
                                </button>
                              );
                            })()}
                          </td>
                          <td className="py-2.5 px-3 text-right" onClick={(e) => e.stopPropagation()}>
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                onClick={() => onToggleUserActive(u.id || u.email, !isActive)}
                                title={isActive ? 'Desativar usuário' : 'Ativar usuário'}
                                aria-label={isActive ? 'Desativar usuário' : 'Ativar usuário'}
                                className={`p-1.5 rounded-lg border transition-colors ${
                                  isActive
                                    ? 'border-rose-200 text-rose-600 hover:bg-rose-50'
                                    : 'border-emerald-200 text-emerald-600 hover:bg-emerald-50'
                                }`}
                              >
                                <Power className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
            )}

            {/* Controle de Acesso às Telas do Menu Lateral */}
            {isAdmin && users.length > 0 && selectedScreenUser && (
              <div className="pt-5 border-t border-slate-200 space-y-4 w-full max-w-full min-w-0 overflow-hidden">
                <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-xs font-bold text-slate-900">
                        Acesso às Telas do Menu Lateral
                      </h3>
                      <span
                        className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full ${
                          Array.isArray(selectedScreenUser.telasPermitidas)
                            ? 'bg-brand-100 text-brand-800'
                            : 'bg-blue-100 text-blue-800'
                        }`}
                      >
                        {Array.isArray(selectedScreenUser.telasPermitidas)
                          ? `Personalizado (${getEffectiveAllowedScreens(selectedScreenUser.role, selectedScreenUser.telasPermitidas).length}/${ALL_SIDEBAR_SCREENS.length})`
                          : `Padrão do Cargo (${getEffectiveAllowedScreens(selectedScreenUser.role, selectedScreenUser.telasPermitidas).length}/${ALL_SIDEBAR_SCREENS.length})`}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      Habilite ou desabilite individualmente quais opções do menu lateral esquerdo cada usuário pode visualizar e acessar.
                    </p>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center gap-2 shrink-0">
                    <div className="relative flex items-center w-full sm:w-64">
                      <select
                        value={selectedScreenUser.id || selectedScreenUser.email}
                        onChange={(e) => setSelectedScreenUserId(e.target.value)}
                        aria-label="Selecionar usuário para configurar telas"
                        className="w-full h-9 appearance-none bg-slate-50 border border-slate-300 rounded-lg pl-3 pr-8 py-1 text-xs leading-normal font-semibold text-slate-800 cursor-pointer"
                      >
                        {users.map(u => (
                          <option key={u.id || u.email} value={u.id || u.email}>
                            {u.nome} ({u.role}){u.email.toLowerCase() === (userProfile.email || '').toLowerCase() ? ' — Você' : ''}
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleBulkUserScreens(selectedScreenUser, 'ALL')}
                    className="px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-[11px] font-bold transition-colors cursor-pointer"
                  >
                    Habilitar Todas
                  </button>
                  <button
                    type="button"
                    onClick={() => handleBulkUserScreens(selectedScreenUser, 'NONE')}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-semibold transition-colors cursor-pointer"
                  >
                    Desabilitar Todas
                  </button>
                  <button
                    type="button"
                    disabled={!Array.isArray(selectedScreenUser.telasPermitidas)}
                    onClick={() => handleBulkUserScreens(selectedScreenUser, 'DEFAULT')}
                    className="px-2.5 py-1.5 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 disabled:opacity-50 disabled:cursor-not-allowed text-blue-800 text-[11px] font-semibold transition-colors cursor-pointer"
                  >
                    Restaurar Padrão do Cargo ({selectedScreenUser.role})
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {ALL_SIDEBAR_SCREENS.map(screen => {
                    const effectiveScreens = getEffectiveAllowedScreens(
                      selectedScreenUser.role,
                      selectedScreenUser.telasPermitidas
                    );
                    const isEnabled = effectiveScreens.includes(screen.id);
                    const isLockedConfig =
                      screen.id === 'configuracoes' &&
                      isEnabled &&
                      isConfigLockedForUser(selectedScreenUser);

                    return (
                      <button
                        key={screen.id}
                        type="button"
                        role="switch"
                        aria-checked={isEnabled}
                        disabled={isLockedConfig}
                        onClick={() => handleToggleUserScreen(selectedScreenUser, screen.id)}
                        title={
                          isLockedConfig
                            ? 'Mantenha ao menos um administrador ativo com acesso a Configurações'
                            : isEnabled
                            ? `Desabilitar ${screen.label} para ${selectedScreenUser.nome}`
                            : `Habilitar ${screen.label} para ${selectedScreenUser.nome}`
                        }
                        className={`flex items-center justify-between gap-2 p-3 rounded-xl border text-left transition-colors ${
                          isLockedConfig
                            ? 'border-slate-200 bg-slate-100/80 opacity-75 cursor-not-allowed'
                            : isEnabled
                            ? 'border-emerald-200 bg-emerald-50/40 hover:bg-emerald-50 cursor-pointer'
                            : 'border-slate-200 bg-slate-50/60 hover:bg-slate-100/70 cursor-pointer'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-900 truncate">
                            {screen.label}
                          </div>
                          <div className="text-[10px] text-slate-500">
                            {isLockedConfig
                              ? 'Obrigatório para admin ativo'
                              : isEnabled
                              ? 'Habilitada no menu'
                              : 'Oculta no menu'}
                          </div>
                        </div>
                        <span
                          className={`w-8 h-4.5 rounded-full relative transition-colors shrink-0 ${
                            isEnabled ? 'bg-emerald-600' : 'bg-slate-300'
                          }`}
                        >
                          <span
                            className={`absolute top-0.5 w-3.5 h-3.5 rounded-full bg-white transition-all shadow-2xs ${
                              isEnabled ? 'left-4' : 'left-0.5'
                            }`}
                          />
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* SEÇÃO 2: EMPRESAS & LOJAS GERENCIADAS */}
        {activeTab === 'empresas' && (
          <div className="bg-white border border-[#e2e8f0] rounded-xl p-4 sm:p-6 shadow-xs space-y-6">
            {userProfile.role === 'ADMIN' && (
              <div className="border-b border-slate-100 pb-4">
                <div className="w-full sm:w-72">
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Usuário Selecionado</label>
                  <div className="relative flex items-center">
                    <select
                      value={selectedAssocUser ? (selectedAssocUser.id || selectedAssocUser.email) : ''}
                      onChange={(e) => setSelectedAssocUserId(e.target.value)}
                      className="w-full h-9 appearance-none bg-slate-50 border border-slate-300 rounded-lg pl-3 pr-8 py-1 text-xs leading-normal font-semibold text-slate-800 cursor-pointer"
                    >
                      {users.map(u => (
                        <option key={u.id || u.email} value={u.id || u.email}>
                          {u.nome} ({u.role}) {u.ativo === false ? '— Inativo' : ''}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                  </div>
                </div>
              </div>
            )}

            <div className="space-y-3">
              {units
                .filter(unit =>
                  userProfile.role === 'ADMIN' ||
                  !userProfile.unidadesPermitidas ||
                  userProfile.unidadesPermitidas.length === 0 ||
                  userProfile.unidadesPermitidas.includes(unit.id)
                )
                .map(unit => {
                  const isAdmin = userProfile.role === 'ADMIN';
                  const isAssociated = isAdmin
                    ? (selectedAssocUser?.unidadesPermitidas || []).includes(unit.id)
                    : true;
                  return (
                    <div
                      key={unit.id}
                      className={`p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                        isAssociated ? 'border-emerald-200 bg-emerald-50/30' : 'border-slate-200 bg-slate-50/60'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        {isAdmin && (
                          <input
                            type="checkbox"
                            checked={isAssociated}
                            disabled={!selectedAssocUser}
                            onChange={() => handleToggleUnitAssociation(unit.id)}
                            className="w-4 h-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500 cursor-pointer"
                          />
                        )}
                        <div className={`p-2 rounded-lg ${
                          unit.tipo === 'CENTRAL' ? 'bg-amber-100 text-amber-800' : 'bg-brand-100 text-brand-800'
                        }`}>
                          <Building2 className="w-4 h-4" />
                        </div>
                        <div>
                          <h4 className="text-xs font-bold text-slate-900">{unit.nome}</h4>
                          <p className="text-[11px] text-slate-500">{unit.endereco} • WhatsApp: {unit.telefone}</p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-mono px-2.5 py-1 rounded-md bg-white border border-slate-200 font-semibold text-slate-700">
                          {unit.tipo === 'CENTRAL' ? 'Matriz' : 'Filial'}
                        </span>
                        {isAdmin ? (
                          <button
                            type="button"
                            disabled={!selectedAssocUser}
                            onClick={() => handleToggleUnitAssociation(unit.id)}
                            className={`text-xs font-semibold px-2.5 py-1 rounded-full border transition-colors ${
                              isAssociated
                                ? 'text-emerald-700 bg-emerald-50 border-emerald-200 hover:bg-emerald-100'
                                : 'text-slate-600 bg-white border-slate-300 hover:bg-slate-100'
                            }`}
                          >
                            {isAssociated ? 'Associada' : 'Desassociada'}
                          </button>
                        ) : (
                          <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200">
                            Acesso Liberado
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
            </div>

            {/* Taxa de Entrega (Por Distância vs. Por Bairro) */}
            <div className="pt-4 border-t border-slate-200 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  {waSettings.deliveryFeeMode === 'BAIRRO' ? (
                    <MapPin className="w-5 h-5 text-brand-600 shrink-0 mt-0.5" />
                  ) : (
                    <Truck className="w-5 h-5 text-brand-600 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-xs font-bold text-slate-900">
                        Taxa de Entrega ({waSettings.deliveryFeeMode === 'BAIRRO' ? 'Por Bairro' : 'Por Distância'})
                      </h3>
                      <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded-full bg-blue-100 text-blue-800">
                        {waSettings.deliveryFeeMode === 'BAIRRO'
                          ? `${deliveryFeeZones.filter(z => z.ativo).length} zona(s) ativa(s)`
                          : `Base R$ ${formatCurrencyBR(waSettings.baseFeeAmount)} até ${waSettings.baseFeeMaxKm} km`}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {waSettings.deliveryFeeMode === 'BAIRRO'
                        ? 'Zonas cadastradas por bairro/CEP definem a taxa fixa e a unidade; endereços fora das zonas usam o cálculo por distância.'
                        : 'Modo padrão: seleciona automaticamente a loja ativa mais próxima pelo CEP/endereço e calcula a taxa pela distância estimada.'}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <div
                    role="group"
                    aria-label="Modo de cálculo da taxa de entrega"
                    className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1 shadow-2xs"
                  >
                    <button
                      type="button"
                      disabled={!isAdmin}
                      aria-pressed={waSettings.deliveryFeeMode === 'DISTANCIA'}
                      onClick={() => persistWaSettings({ ...waSettings, deliveryFeeMode: 'DISTANCIA' })}
                      className={`px-3 py-1.5 text-xs font-bold rounded-md transition-colors cursor-pointer disabled:cursor-not-allowed ${
                        waSettings.deliveryFeeMode === 'DISTANCIA'
                          ? 'bg-slate-900 text-white shadow-2xs'
                          : 'text-slate-600 hover:bg-white'
                      }`}
                    >
                      Por Distância
                    </button>
                    <button
                      type="button"
                      disabled={!isAdmin}
                      aria-pressed={waSettings.deliveryFeeMode === 'BAIRRO'}
                      onClick={() => persistWaSettings({ ...waSettings, deliveryFeeMode: 'BAIRRO' })}
                      className={`px-3 py-1.5 text-xs font-bold rounded-md transition-colors cursor-pointer disabled:cursor-not-allowed ${
                        waSettings.deliveryFeeMode === 'BAIRRO'
                          ? 'bg-brand-600 text-white shadow-2xs'
                          : 'text-slate-600 hover:bg-white'
                      }`}
                    >
                      Por Bairro
                    </button>
                  </div>

                  {waSettings.deliveryFeeMode === 'BAIRRO' && isAdmin && (
                    <button
                      type="button"
                      onClick={openNewZoneModal}
                      title="Nova Zona"
                      aria-label="Nova Zona"
                      className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-2 bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold rounded-lg shadow-2xs shrink-0 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span className="hidden md:inline">Nova Zona</span>
                    </button>
                  )}
                </div>
              </div>

              {waSettings.deliveryFeeMode === 'DISTANCIA' ? (
                <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
                    <div>
                      <label className="font-semibold text-slate-700 block mb-1">
                        Limite da Taxa Base (km)
                      </label>
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        disabled={!isAdmin}
                        value={waSettings.baseFeeMaxKm}
                        onChange={e =>
                          setWaSettings({ ...waSettings, baseFeeMaxKm: Number(e.target.value) || 0 })
                        }
                        className="w-full bg-white border border-slate-300 rounded-lg p-2.5 font-mono disabled:bg-slate-100"
                      />
                    </div>
                    <div>
                      <label className="font-semibold text-slate-700 block mb-1">
                        Taxa Base até {waSettings.baseFeeMaxKm} km (R$)
                      </label>
                      <CurrencyInput
                        disabled={!isAdmin}
                        value={waSettings.baseFeeAmount}
                        onChangeValue={val =>
                          setWaSettings({ ...waSettings, baseFeeAmount: val })
                        }
                        className="w-full bg-white border border-slate-300 rounded-lg p-2.5 font-mono disabled:bg-slate-100"
                      />
                    </div>
                    <div>
                      <label className="font-semibold text-slate-700 block mb-1">
                        Adicional por km (&gt; {waSettings.baseFeeMaxKm} km)
                      </label>
                      <CurrencyInput
                        disabled={!isAdmin}
                        value={waSettings.extraFeePerKm}
                        onChangeValue={val =>
                          setWaSettings({ ...waSettings, extraFeePerKm: val })
                        }
                        className="w-full bg-white border border-slate-300 rounded-lg p-2.5 font-mono disabled:bg-slate-100"
                      />
                    </div>
                    <div>
                      <label className="font-semibold text-slate-700 block mb-1">
                        Taxa Padrão sem CEP (R$)
                      </label>
                      <CurrencyInput
                        disabled={!isAdmin}
                        value={waSettings.defaultDeliveryFee}
                        onChangeValue={val =>
                          setWaSettings({ ...waSettings, defaultDeliveryFee: val })
                        }
                        className="w-full bg-white border border-slate-300 rounded-lg p-2.5 font-mono disabled:bg-slate-100"
                      />
                    </div>
                    <div>
                      <label className="font-semibold text-slate-700 block mb-1">
                        Raio Máximo (km)
                      </label>
                      <input
                        type="number"
                        step="1"
                        min="1"
                        disabled={!isAdmin}
                        value={waSettings.maxDeliveryRadiusKm}
                        onChange={e =>
                          setWaSettings({ ...waSettings, maxDeliveryRadiusKm: Number(e.target.value) || 25 })
                        }
                        className="w-full bg-white border border-slate-300 rounded-lg p-2.5 font-mono disabled:bg-slate-100"
                      />
                    </div>
                  </div>
                  {isAdmin && (
                    <div className="flex items-center justify-end gap-3">
                      {distanceSavedSuccess && (
                        <span className="text-xs font-semibold text-emerald-600 flex items-center gap-1">
                          <CheckCircle className="w-4 h-4" />
                          <span>Regras de distância salvas!</span>
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          persistWaSettings(waSettings);
                          setDistanceSavedSuccess(true);
                          setTimeout(() => setDistanceSavedSuccess(false), 3000);
                        }}
                        className="inline-flex items-center gap-1.5 px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold rounded-lg shadow-2xs cursor-pointer"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>Salvar Taxas por Distância</span>
                      </button>
                    </div>
                  )}
                </div>
              ) : deliveryFeeZones.length === 0 ? (
                <div className="p-6 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 text-center text-xs text-slate-500">
                  Nenhuma zona de entrega cadastrada ainda. Sem zonas cadastradas, o sistema continua usando o cálculo automático por distância/CEP.
                </div>
              ) : (
                <>
                  {/* Mobile Cards */}
                  <div className="grid grid-cols-1 gap-2.5 md:hidden">
                    {deliveryFeeZones.map(zone => {
                      const unitName = units.find(u => u.id === zone.unidadeAtendimentoId)?.nome || 'Unidade';
                      const isEditingCard = showZoneModal && editingZone.id === zone.id;
                      return (
                        <div
                          key={zone.id}
                          onClick={() => isAdmin && openEditZoneModal(zone)}
                          className={`p-3.5 rounded-xl border transition-colors ${
                            isAdmin ? 'cursor-pointer ' : ''
                          }${
                            isEditingCard
                              ? 'bg-brand-50/70 border-brand-400 ring-1 ring-brand-400'
                              : zone.ativo
                              ? 'bg-white border-slate-200 hover:bg-slate-50/70'
                              : 'bg-slate-50 border-slate-200 opacity-65'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <p className="text-xs font-bold text-slate-900 truncate">{zone.bairro}</p>
                                {!zone.ativo && (
                                  <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-slate-200 text-slate-700 shrink-0">
                                    Inativa
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-slate-500 mt-0.5">
                                {unitName} • ~{zone.tempoEstimadoMinutos} min
                              </p>
                              {zone.cepPrefixo && (
                                <p className="text-[10px] font-mono text-slate-500 mt-0.5">
                                  CEP prefixo: {zone.cepPrefixo}
                                </p>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <span className="text-xs font-mono font-bold text-emerald-700">
                                R$ {formatCurrencyBR(zone.taxaEntrega)}
                              </span>
                              {isAdmin && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (confirm(`Deseja excluir a zona "${zone.bairro}"?`)) {
                                      void onDeleteDeliveryFeeZone?.(zone.id);
                                    }
                                  }}
                                  title="Excluir Zona"
                                  aria-label="Excluir Zona"
                                  className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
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

                  {/* Desktop Table */}
                  <div className="hidden md:block overflow-x-auto max-w-full border border-slate-200 rounded-xl">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                          <th className="py-2.5 px-3">Bairro</th>
                          <th className="py-2.5 px-3">Prefixo CEP</th>
                          <th className="py-2.5 px-3">Unidade</th>
                          <th className="py-2.5 px-3 text-right">Taxa Entrega</th>
                          <th className="py-2.5 px-3 text-center">Tempo Est.</th>
                          <th className="py-2.5 px-3 text-center">Status</th>
                          {isAdmin && <th className="py-2.5 px-3 text-right">Ações</th>}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {deliveryFeeZones.map(zone => {
                          const unitName = units.find(u => u.id === zone.unidadeAtendimentoId)?.nome || 'Unidade';
                          const isEditingRow = showZoneModal && editingZone.id === zone.id;
                          return (
                            <tr
                              key={zone.id}
                              onClick={() => isAdmin && openEditZoneModal(zone)}
                              className={`transition-colors ${
                                isAdmin ? 'cursor-pointer ' : ''
                              }${
                                isEditingRow
                                  ? 'bg-brand-50/70 ring-1 ring-inset ring-brand-400 border-l-4 border-l-brand-600'
                                  : 'hover:bg-slate-50/70'
                              } ${!zone.ativo ? 'opacity-65' : ''}`}
                            >
                              <td className="py-2.5 px-3 font-semibold text-slate-900">{zone.bairro}</td>
                              <td className="py-2.5 px-3 font-mono text-slate-600">{zone.cepPrefixo || '—'}</td>
                              <td className="py-2.5 px-3 text-slate-700">{unitName}</td>
                              <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-700">
                                R$ {formatCurrencyBR(zone.taxaEntrega)}
                              </td>
                              <td className="py-2.5 px-3 text-center font-mono text-slate-600">
                                {zone.tempoEstimadoMinutos} min
                              </td>
                              <td className="py-2.5 px-3 text-center">
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                    zone.ativo
                                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                      : 'bg-slate-100 text-slate-600 border-slate-200'
                                  }`}
                                >
                                  {zone.ativo ? 'Ativa' : 'Inativa'}
                                </span>
                              </td>
                              {isAdmin && (
                                <td className="py-2.5 px-3 text-right" onClick={(e) => e.stopPropagation()}>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (confirm(`Deseja excluir a zona "${zone.bairro}"?`)) {
                                        void onDeleteDeliveryFeeZone?.(zone.id);
                                      }
                                    }}
                                    title="Excluir Zona"
                                    aria-label="Excluir Zona"
                                    className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </td>
                              )}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* SEÇÃO 3: METAS DE FATURAMENTO */}
        {activeTab === 'metas' && (() => {
          const monthNames = [
            'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
            'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
          ];
          const activeUnits = units.filter(u => u.ativo);
          const isConsolidated = selectedGoalUnitId === 'all';
          const selectedUnit = activeUnits.find(u => u.id === selectedGoalUnitId);
          const currentYear = new Date().getFullYear();
          const yearOptions = Array.from({ length: 8 }, (_, i) => currentYear - 2 + i);

          const getMonthKey = (monthIndex: number) =>
            isConsolidated
              ? getMonthYearKey(selectedGoalYear, monthIndex)
              : getUnitMonthGoalKey(selectedGoalUnitId, selectedGoalYear, monthIndex);

          const financialRecordByOrderId = new Map(
            financialRecords.map(r => [r.pedidoId, r])
          );
          const realizedByMonth = new Array<number>(12).fill(0);
          orders.forEach(o => {
            if (o.status === 'CANCELADO') return;
            if (!isConsolidated && o.unidadeOrigemId !== selectedGoalUnitId) return;
            const rev = getOrderRevenueContribution(
              o,
              financialRecordByOrderId.get(o.id),
              financialChannels
            );
            if (rev <= 0) return;
            const d = new Date(o.dataHoraEntrega || o.dataPedido);
            if (d.getFullYear() === selectedGoalYear) {
              realizedByMonth[d.getMonth()] += rev;
            }
          });

          const annualGoalTotal = getYearGoalForUnit(draftGoals, selectedGoalUnitId, selectedGoalYear, activeUnits);
          const annualRealizedTotal = realizedByMonth.reduce((sum, v) => sum + v, 0);
          const annualPct = annualGoalTotal > 0 ? Math.min(100, (annualRealizedTotal / annualGoalTotal) * 100) : 0;

          const handleApplyBulk = () => {
            if (isConsolidated) return;
            const val = parseFloat(bulkGoalValue.replace(',', '.'));
            if (isNaN(val) || val < 0) return;
            const updated = { ...draftGoals };
            for (let idx = 0; idx < 12; idx++) {
              updated[getMonthKey(idx)] = val;
            }
            setDraftGoals(updated);
            if (onSaveRevenueGoals) {
              onSaveRevenueGoals(updated);
            }
          };

          const handleSaveGoals = () => {
            if (onSaveRevenueGoals) {
              onSaveRevenueGoals(draftGoals);
            }
            setGoalsSavedSuccess(true);
            setTimeout(() => setGoalsSavedSuccess(false), 3000);
          };

          return (
            <div className="bg-white border border-[#e2e8f0] rounded-xl p-4 sm:p-6 shadow-xs space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <Target className="w-4 h-4 text-brand-600" />
                    <span>
                      Metas Mensais de Faturamento {selectedUnit ? `• ${selectedUnit.nome}` : '• Consolidado'}
                    </span>
                  </h2>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {isConsolidated
                      ? 'Visão consolidada somando as metas de todas as unidades. Selecione uma unidade para editar.'
                      : 'Defina as metas mensais individuais desta unidade.'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative flex items-center">
                    <select
                      value={selectedGoalUnitId}
                      onChange={(e) => {
                        setSelectedGoalUnitId(e.target.value);
                      }}
                      className="h-9 appearance-none pl-3 pr-8 py-1 bg-white border border-slate-300 rounded-lg text-xs leading-normal font-semibold text-slate-900 outline-none cursor-pointer"
                    >
                      <option value="all">Todas as Unidades (Consolidado)</option>
                      {activeUnits.map(u => (
                        <option key={u.id} value={u.id}>
                          {u.tipo === 'CENTRAL' ? '🏭 ' : '🏪 '}{u.nome}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSelectedGoalYear(y => y - 1)}
                      className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-600"
                      title="Ano anterior"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <div className="relative flex items-center">
                      <select
                        value={selectedGoalYear}
                        onChange={(e) => setSelectedGoalYear(Number(e.target.value))}
                        className="h-9 appearance-none pl-3 pr-7 py-1 bg-white border border-slate-300 rounded-lg text-xs leading-normal font-mono font-bold text-slate-900 outline-none cursor-pointer"
                      >
                        {yearOptions.map(yr => (
                          <option key={yr} value={yr}>{yr}</option>
                        ))}
                      </select>
                      <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedGoalYear(y => y + 1)}
                      className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-600"
                      title="Próximo ano"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Annual Summary + Quick Fill */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="p-4 rounded-xl bg-[#f8f9ff] border border-slate-200">
                  <span className="text-[10px] font-mono font-semibold uppercase text-slate-500">
                    Meta Anual ({selectedGoalYear})
                  </span>
                  <div className="text-lg font-mono font-bold text-slate-900 mt-1">
                    R$ {formatCurrencyBR(annualGoalTotal)}
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-emerald-50/60 border border-emerald-200">
                  <span className="text-[10px] font-mono font-semibold uppercase text-emerald-700">
                    Realizado em {selectedGoalYear}
                  </span>
                  <div className="text-lg font-mono font-bold text-emerald-900 mt-1">
                    R$ {formatCurrencyBR(annualRealizedTotal)}
                  </div>
                  <span className="text-[11px] font-mono font-semibold text-emerald-700">
                    {annualGoalTotal > 0 ? `${annualPct.toFixed(1)}% da meta anual` : 'Defina metas abaixo'}
                  </span>
                </div>

                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col justify-between gap-2">
                  <span className="text-[10px] font-mono font-semibold uppercase text-slate-500">
                    Preenchimento Rápido ({selectedGoalYear})
                  </span>
                  <div className="flex items-center gap-2">
                    <CurrencyInput
                      allowEmpty
                      placeholder="Ex: 50.000,00"
                      value={parseFloat(bulkGoalValue) || 0}
                      onChangeValue={(val) => setBulkGoalValue(val > 0 ? String(val) : '')}
                      disabled={isConsolidated}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-mono focus:border-brand-500 outline-none disabled:bg-slate-100 disabled:text-slate-400"
                    />
                    <button
                      type="button"
                      onClick={handleApplyBulk}
                      disabled={isConsolidated}
                      className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 text-white text-xs font-semibold rounded-lg whitespace-nowrap transition-colors"
                    >
                      Aplicar p/ 12 meses
                    </button>
                  </div>
                </div>
              </div>

              {/* Per-Unit Annual Overview */}
              {activeUnits.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {activeUnits.map(u => {
                    const uGoal = getYearGoalForUnit(draftGoals, u.id, selectedGoalYear, activeUnits);
                    const uRealized = orders
                      .filter(o => o.status !== 'CANCELADO' && o.unidadeOrigemId === u.id && new Date(o.dataHoraEntrega || o.dataPedido).getFullYear() === selectedGoalYear)
                      .reduce(
                        (sum, o) =>
                          sum +
                          getOrderRevenueContribution(
                            o,
                            financialRecordByOrderId.get(o.id),
                            financialChannels
                          ),
                        0
                      );
                    const uPct = uGoal > 0 ? Math.min(100, (uRealized / uGoal) * 100) : 0;
                    const isSelected = selectedGoalUnitId === u.id;
                    return (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => {
                          setSelectedGoalUnitId(u.id);
                        }}
                        className={`text-left p-3 rounded-xl border transition-all cursor-pointer ${
                          isSelected
                            ? 'border-brand-500 bg-brand-50/40 ring-1 ring-brand-500/30'
                            : 'border-slate-200 bg-slate-50/60 hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-slate-900 truncate">
                            {u.tipo === 'CENTRAL' ? '🏭 ' : '🏪 '}{u.nome}
                          </span>
                          <span className="text-[10px] font-mono font-bold text-slate-600">
                            {uGoal > 0 ? `${((uRealized / uGoal) * 100).toFixed(0)}%` : 'Sem meta'}
                          </span>
                        </div>
                        <div className="mt-1 flex items-center justify-between text-[11px] font-mono text-slate-600">
                          <span>Meta: R$ {formatCurrencyBR(uGoal)}</span>
                          <span>Real: R$ {formatCurrencyBR(uRealized)}</span>
                        </div>
                        <div className="mt-1.5 h-1 w-full bg-slate-200 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${uPct >= 100 ? 'bg-emerald-500' : 'bg-brand-600'}`}
                            style={{ width: `${uPct}%` }}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* 12 Months Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {monthNames.map((name, idx) => {
                  const key = getMonthKey(idx);
                  const goalVal = getMonthGoalForUnit(draftGoals, selectedGoalUnitId, selectedGoalYear, idx, activeUnits);
                  const realized = realizedByMonth[idx];
                  const pct = goalVal > 0 ? Math.min(100, (realized / goalVal) * 100) : 0;

                  return (
                    <div key={key} className="p-4 rounded-xl border border-slate-200 bg-white hover:border-brand-400 transition-colors space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-900">{name}</span>
                        <span className="text-[10px] font-mono text-slate-400">{getMonthYearKey(selectedGoalYear, idx)}</span>
                      </div>

                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-mono font-bold text-slate-400">
                          R$
                        </span>
                        <CurrencyInput
                          allowEmpty
                          placeholder="0,00"
                          disabled={isConsolidated}
                          value={goalVal}
                          onChangeValue={(nextVal) => {
                            if (isConsolidated) return;
                            const updated = { ...draftGoals, [key]: nextVal };
                            setDraftGoals(updated);
                            if (onSaveRevenueGoals) {
                              onSaveRevenueGoals(updated);
                            }
                          }}
                          className={`w-full pl-9 pr-3 py-2 border border-slate-200 rounded-lg text-xs font-mono font-bold text-right text-slate-900 outline-none ${
                            isConsolidated
                              ? 'bg-slate-100 text-slate-600 cursor-default'
                              : 'bg-slate-50 focus:bg-white focus:border-brand-500'
                          }`}
                        />
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[10px] font-mono">
                          <span className="text-slate-500">
                            Realizado: <strong className="text-slate-800">R$ {formatCurrencyBR(realized)}</strong>
                          </span>
                          <span className={pct >= 100 ? 'text-emerald-600 font-bold' : 'text-slate-600 font-semibold'}>
                            {goalVal > 0 ? `${((realized / goalVal) * 100).toFixed(0)}%` : '—'}
                          </span>
                        </div>
                        <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${
                              pct >= 100 ? 'bg-emerald-500' : pct >= 60 ? 'bg-brand-600' : 'bg-amber-500'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-slate-100">
                <div className="text-xs text-emerald-600 font-semibold flex items-center gap-1.5">
                  {goalsSavedSuccess && (
                    <>
                      <CheckCircle className="w-4 h-4" />
                      <span>Metas salvas com sucesso!</span>
                    </>
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleSaveGoals}
                  className="flex items-center gap-1.5 px-5 py-2.5 bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold rounded-lg transition-all shadow-sm"
                >
                  <Save className="w-4 h-4" />
                  <span>Salvar Metas</span>
                </button>
              </div>
            </div>
          );
        })()}

        {/* SEÇÃO 4: BANCO DE DADOS BD & EXCEL */}
        {activeTab === 'banco' && (
          <div className="bg-white border border-[#e2e8f0] rounded-xl p-3.5 sm:p-6 shadow-xs space-y-6 w-full max-w-full min-w-0 overflow-hidden">
            <div className="border-b border-slate-100 pb-4">
              <h2 className="text-sm font-bold text-slate-900">Dados</h2>
            </div>

            {/* Connection Status Card */}
            <div className={`w-full max-w-full min-w-0 overflow-hidden p-3.5 sm:p-5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
              isSupabaseOnline ? 'border-emerald-200 bg-emerald-50/50' : 'border-amber-200 bg-amber-50/50'
            }`}>
              <div className="flex items-center gap-3 min-w-0">
                <Database className={`w-7 h-7 shrink-0 ${isSupabaseOnline ? 'text-emerald-600' : 'text-amber-600'}`} />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="text-xs font-bold text-slate-900">BD Cloud PostgreSQL</h4>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                      isSupabaseOnline ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                    }`}>
                      {isSupabaseOnline ? '● Online & Conectado' : '● Modo Offline (LocalStorage)'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 font-mono mt-0.5 min-w-0 break-all">
                    {supabaseUrl || 'Conectado ao BD'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <a
                  href="https://supabase.com/dashboard/project/zfqpqhutklhvwoulflwc"
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg shadow-2xs transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-slate-500" />
                  <span>Painel do BD</span>
                </a>
              </div>
            </div>

            {/* Database Environment Mode Selector */}
            <div className={`w-full max-w-full min-w-0 overflow-hidden p-3.5 sm:p-5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
              isProdDb ? 'border-rose-200 bg-rose-50/40' : 'border-amber-200 bg-amber-50/50'
            }`}>
              <div className="flex items-start gap-3 min-w-0">
                <ShieldCheck className={`w-6 h-6 shrink-0 mt-0.5 ${isProdDb ? 'text-rose-600' : 'text-amber-600'}`} />
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="text-xs font-bold text-slate-900">Ambiente da Base de Dados</h4>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                      isProdDb
                        ? 'bg-rose-100 text-rose-800 border-rose-200'
                        : 'bg-amber-100 text-amber-800 border-amber-200'
                    }`}>
                      {isProdDb ? 'Base de Produção' : 'Base de Testes'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    {isProdDb
                      ? 'Modo protegido ativo: os cards "Dados Mock para Testes" e "Restaurar / Carga em Lote" iniciam desabilitados por padrão e exigem senha para desbloqueio. A troca de ambiente também exige senha.'
                      : 'Modo de testes ativo: os cards "Dados Mock para Testes" e "Restaurar / Carga em Lote" ficam liberados diretamente nesta base. A troca de ambiente exige senha.'}
                  </p>
                </div>
              </div>

              {isAdmin ? (
                <div
                  role="group"
                  aria-label="Ambiente da Base de Dados"
                  className="grid grid-cols-2 sm:inline-flex w-full sm:w-auto shrink-0 rounded-lg border border-slate-200 bg-white p-1 shadow-2xs"
                >
                  <button
                    type="button"
                    aria-pressed={isProdDb}
                    title={isProdDb ? 'Ambiente atual: Base de Produção' : 'Alterar para Base de Produção (requer senha de operador)'}
                    onClick={() => handleChangeDatabaseEnvironment('PRODUCAO')}
                    className={`px-2 sm:px-3 py-1.5 text-[11px] sm:text-xs font-bold leading-tight text-center rounded-md transition-colors cursor-pointer ${
                      isProdDb
                        ? 'bg-rose-600 text-white shadow-2xs'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    Base de Produção
                  </button>
                  <button
                    type="button"
                    aria-pressed={!isProdDb}
                    title={!isProdDb ? 'Ambiente atual: Base de Testes' : 'Alterar para Base de Testes (requer senha de operador)'}
                    onClick={() => handleChangeDatabaseEnvironment('TESTES')}
                    className={`px-2 sm:px-3 py-1.5 text-[11px] sm:text-xs font-bold leading-tight text-center rounded-md transition-colors cursor-pointer ${
                      !isProdDb
                        ? 'bg-amber-500 text-white shadow-2xs'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    Base de Testes
                  </button>
                </div>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-600 shrink-0 self-start sm:self-center">
                  <Lock className="w-3.5 h-3.5 text-slate-400" />
                  <span>Somente ADMIN pode alterar</span>
                </span>
              )}
            </div>

            {/* Mock Data Populate & Clean Card */}
            <div className={`w-full max-w-full min-w-0 p-5 rounded-xl border space-y-3 transition-colors ${
              isMockCardLocked ? 'border-slate-200 bg-slate-100/70' : 'border-indigo-200 bg-indigo-50/40'
            }`}>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Database className={`w-5 h-5 ${isMockCardLocked ? 'text-slate-400' : 'text-indigo-600'}`} />
                  <h4 className="text-xs font-bold text-slate-900">Dados Mock para Testes (BD Cloud)</h4>
                </div>
                {renderProductionLockControl('mock', isMockCardLocked)}
              </div>
              {mockMessage && (
                <div className="text-xs text-indigo-900 font-semibold">{mockMessage}</div>
              )}
              {isMockCardLocked && (
                <div className="px-3 py-2 rounded-lg bg-amber-50/90 border border-amber-200 text-[11px] text-amber-900 font-medium flex items-center gap-2">
                  <Lock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  <span>Card protegido por estar em Base de Produção. Desbloqueie com sua senha para popular ou limpar dados de teste.</span>
                </div>
              )}
              <p className="text-[11px] text-slate-600 leading-relaxed">
                Popule o banco de dados com registros fictícios identificados com <strong>MOCK</strong> (até 50 registros por tabela) para testes ou remova apenas os registros marcados com <strong>MOCK</strong>. As tabelas de <strong>Unidades</strong>, <strong>Produtos</strong>, <strong>Usuários</strong> e registros reais nunca são alterados ou removidos.
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handlePopulateMockData}
                  disabled={!isAdmin || isMockCardLocked || mockLoading !== null || !isSupabaseOnline}
                  className="flex items-center justify-center gap-2 py-2 px-4 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 disabled:text-slate-500 disabled:cursor-not-allowed text-white text-xs font-bold rounded-lg shadow-2xs transition-colors cursor-pointer"
                >
                  <Sparkles className={`w-3.5 h-3.5 ${mockLoading === 'populate' ? 'animate-spin' : ''}`} />
                  <span>{mockLoading === 'populate' ? 'Populando BD...' : 'Popular Mock Data (até 50/tabela)'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleCleanMockData}
                  disabled={!isAdmin || isMockCardLocked || mockLoading !== null || !isSupabaseOnline}
                  className={`flex items-center justify-center gap-2 py-2 px-4 text-white text-xs font-bold rounded-lg shadow-2xs transition-colors cursor-pointer ${
                    confirmCleanMock
                      ? 'bg-rose-700 hover:bg-rose-800 ring-2 ring-rose-300'
                      : 'bg-rose-600 hover:bg-rose-700'
                  } disabled:bg-slate-300 disabled:text-slate-500 disabled:cursor-not-allowed`}
                >
                  <Trash2 className={`w-3.5 h-3.5 ${mockLoading === 'clean' ? 'animate-pulse' : ''}`} />
                  <span>
                    {mockLoading === 'clean'
                      ? 'Limpando BD...'
                      : confirmCleanMock
                      ? 'Confirmar Limpeza do BD'
                      : 'Limpar Dados Mock'}
                  </span>
                </button>
                {confirmCleanMock && mockLoading === null && !isMockCardLocked && (
                  <button
                    type="button"
                    onClick={() => setConfirmCleanMock(false)}
                    className="py-2 px-3 bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-semibold rounded-lg transition-colors cursor-pointer"
                  >
                    Cancelar
                  </button>
                )}
              </div>
            </div>

            {/* Backup Health & Automated Daily pg_dump Banner */}
            {(() => {
              const daysSinceBackup = lastBackupMeta?.exportedAt
                ? Math.floor((Date.now() - new Date(lastBackupMeta.exportedAt).getTime()) / (1000 * 60 * 60 * 24))
                : null;
              const isStaleOrMissing = daysSinceBackup === null || daysSinceBackup > 7;
              return (
                <div className={`p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  isStaleOrMissing ? 'border-amber-200 bg-amber-50/70' : 'border-emerald-200 bg-emerald-50/50'
                }`}>
                  <div className="flex items-start gap-2.5">
                    {isStaleOrMissing ? (
                      <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                    ) : (
                      <CheckCircle className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                    )}
                    <div className="space-y-0.5">
                      <div className="text-xs font-bold text-slate-900">
                        {lastBackupMeta
                          ? isStaleOrMissing
                            ? `Último backup manual há ${daysSinceBackup} dia(s) — recomendamos baixar um Snapshot (.json)`
                            : `Backup manual em dia (${lastBackupMeta.format})`
                          : 'Nenhum backup manual registrado ainda — baixe um Snapshot (.json)'}
                      </div>
                      <p className="text-[11px] text-slate-600">
                        {lastBackupMeta
                          ? `Última exportação: ${new Date(lastBackupMeta.exportedAt).toLocaleString('pt-BR')} • ${lastBackupMeta.totalRecords} registro(s) • por ${lastBackupMeta.exportedBy}`
                          : 'Backups automáticos diários (03:00 BRT, pg_dump AES-256) configuráveis via GitHub Actions (docs/BACKUP_POLICY.md).'}
                      </p>
                    </div>
                  </div>
                  <span className="text-[10px] font-mono font-bold px-2.5 py-1 rounded-full bg-white border border-slate-200 text-slate-700 shrink-0 self-start sm:self-center">
                    Política 3-2-1 Ativa
                  </span>
                </div>
              );
            })()}

            {/* Excel & JSON Download / Upload Tools */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
              {/* Card Download */}
              <div className="p-5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-3">
                <div className="flex items-center gap-2">
                  <Download className="w-5 h-5 text-brand-600" />
                  <h4 className="text-xs font-bold text-slate-900">Exportar Backup Completo (.json / .xlsx)</h4>
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  Inclui todas as 28 tabelas do banco: <strong>Lojas, Categorias, Cardápios, Produtos, Clientes, Pedidos (+ Itens), Estoque, Movimentações, Ordens de Produção (+ Itens), Usuários, Financeiro/NF, Extratos e Conciliação, CRM (Leads, Interações, Prospects e Fila), Avisos, Assistente IA, WhatsApp, Configurações e Taxas por Bairro</strong>. Campos acima de 32 mil caracteres (ex.: fotos base64) são truncados apenas no <code>.xlsx</code>; para cópia íntegra sem truncamento, use <strong>Snapshot (.json)</strong>.
                </p>
                {backupError && (
                  <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-[11px] font-semibold text-rose-700">
                    {backupError}
                  </div>
                )}
                {backupFeedback && (
                  <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-emerald-700">
                    {backupFeedback}
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleExportFullBackupJson}
                    disabled={exportingBackup !== null}
                    className="w-full flex items-center justify-center gap-1.5 py-2.5 px-3 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold rounded-lg transition-colors shadow-2xs cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 shrink-0" />
                    <span>{exportingBackup === 'JSON' ? 'Gerando...' : 'Snapshot (.json)'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportFullBackup}
                    disabled={exportingBackup !== null}
                    className="w-full flex items-center justify-center gap-1.5 py-2.5 px-3 bg-white border border-slate-300 hover:bg-slate-100 disabled:opacity-60 text-slate-800 text-xs font-bold rounded-lg transition-colors shadow-2xs cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <span>{exportingBackup === 'XLSX' ? 'Exportando...' : 'Planilha (.xlsx)'}</span>
                  </button>
                </div>
              </div>

              {/* Card Upload */}
              <div className={`w-full max-w-full min-w-0 p-5 rounded-xl border space-y-3 transition-colors ${
                isRestoreCardLocked ? 'border-slate-200 bg-slate-100/70' : 'border-slate-200 bg-slate-50/70'
              }`}>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Upload className={`w-5 h-5 ${isRestoreCardLocked ? 'text-slate-400' : 'text-purple-600'}`} />
                    <h4 className="text-xs font-bold text-slate-900">Restaurar / Carga em Lote (.json / .xlsx)</h4>
                  </div>
                  {renderProductionLockControl('restore', isRestoreCardLocked)}
                </div>
                {isRestoreCardLocked && (
                  <div className="px-3 py-2 rounded-lg bg-amber-50/90 border border-amber-200 text-[11px] text-amber-900 font-medium flex items-center gap-2">
                    <Lock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    <span>Card protegido por estar em Base de Produção. Desbloqueie com sua senha para restaurar backups.</span>
                  </div>
                )}
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  Envie um arquivo de backup (.json sem perdas ou planilha .xlsx) para restaurar os dados e configurações de todas as unidades.
                </p>
                <input
                  type="file"
                  ref={backupFileRef}
                  disabled={!isAdmin || isRestoreCardLocked}
                  onChange={handleBackupUpload}
                  accept=".json,.xlsx"
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={!isAdmin || isRestoreCardLocked}
                  onClick={() => {
                    if (isAdmin && !isRestoreCardLocked) backupFileRef.current?.click();
                  }}
                  className="w-full flex items-center justify-center gap-2 py-2.5 px-4 bg-purple-600 hover:bg-purple-700 disabled:bg-slate-300 disabled:text-slate-500 disabled:cursor-not-allowed text-white text-xs font-bold rounded-lg transition-colors shadow-2xs cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Selecionar Arquivo (.json ou .xlsx)</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* SEÇÃO CARDÁPIO DIGITAL */}
        {activeTab === 'cardapio' && (
          <div className="space-y-6">
            {/* Card 1: Cardápio Digital Público & Assistente IA */}
            <div className="bg-white border border-[#e2e8f0] rounded-xl p-6 shadow-xs space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-brand-600" />
                    <span>Cardápio Digital Público & Assistente IA de Encomendas</span>
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Compartilhe o link abaixo com seus clientes no WhatsApp ou Instagram. O cliente monta o pedido (ou conversa com a IA), valida o CEP e o pedido já entra direto na fila de Pedidos!
                  </p>
                </div>
                {onOpenCardapioDigital && (
                  <button
                    type="button"
                    onClick={() => {
                      onSaveCardapioIntroConfig?.(draftIntroConfig);
                      onSaveCardapioThankYouConfig?.(draftThankYouConfig);
                      onOpenCardapioDigital();
                    }}
                    className="flex items-center gap-1.5 px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white rounded-lg text-xs font-bold shrink-0 cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Abrir Cardápio Digital</span>
                  </button>
                )}
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={`${window.location.origin}/?cardapio=1`}
                  className="flex-1 bg-slate-50 border border-slate-300 rounded-lg p-2.5 text-xs font-mono text-slate-700"
                />
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(`${window.location.origin}/?cardapio=1`);
                    setCatalogLinkCopied(true);
                    setTimeout(() => setCatalogLinkCopied(false), 2000);
                  }}
                  className="flex items-center justify-center gap-1.5 px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-bold cursor-pointer"
                >
                  {catalogLinkCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{catalogLinkCopied ? 'Link Copiado!' : 'Copiar Link'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const url = `${window.location.origin}/?cardapio=1`;
                    const msg = `🍰 *Cardápio Digital — Beju Caramelos*\nFaça sua encomenda online com nosso Assistente IA e cálculo automático de entrega:\n${url}`;
                    openWhatsAppUrl(undefined, msg);
                  }}
                  className="flex items-center justify-center gap-1.5 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold cursor-pointer"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>Compartilhar no WhatsApp</span>
                </button>
              </div>

              <div className="pt-3 border-t border-slate-100 space-y-2">
                <p className="text-[11px] font-bold text-slate-800">
                  Links de Cardápios Específicos (Unidades e Personalizados)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {units
                    .filter(u => u.ativo)
                    .map(unit => {
                      const unitUrl = `${window.location.origin}/?cardapio=1&unidade=${encodeURIComponent(unit.id)}`;
                      const count = filterProductsForCardapio(products, { unitId: unit.id }).length;
                      const key = `unit-${unit.id}`;
                      return (
                        <div
                          key={key}
                          className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs min-w-0"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-800 truncate">
                              {unit.tipo === 'CENTRAL' ? '🏭' : '🏪'} {unit.nome}
                            </p>
                            <p className="text-[10px] font-mono text-slate-500">
                              {count} produto(s) visíveis
                            </p>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard.writeText(unitUrl);
                                setCopiedSpecificMenuKey(key);
                                setTimeout(() => setCopiedSpecificMenuKey(null), 2000);
                              }}
                              className="px-2 py-1 rounded-md bg-white border border-slate-200 hover:bg-slate-100 text-[11px] font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
                            >
                              {copiedSpecificMenuKey === key ? (
                                <Check className="w-3 h-3 text-emerald-600" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                              <span>{copiedSpecificMenuKey === key ? 'Copiado' : 'Copiar'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => window.open(unitUrl, '_blank', 'noopener,noreferrer')}
                              className="p-1.5 rounded-md bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 cursor-pointer"
                              title={`Abrir cardápio de ${unit.nome}`}
                            >
                              <ExternalLink className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  {digitalMenus
                    .filter(m => m.ativo)
                    .map(menu => {
                      const menuUrl = `${window.location.origin}/?cardapio=1&menu=${encodeURIComponent(menu.slug)}`;
                      const count = filterProductsForCardapio(products, { menuId: menu.id }).length;
                      const key = `menu-${menu.id}`;
                      return (
                        <div
                          key={key}
                          className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-indigo-50/60 border border-indigo-200 text-xs min-w-0"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-indigo-950 truncate">
                              ✨ {menu.nome}
                            </p>
                            <p className="text-[10px] font-mono text-indigo-600">
                              {count} produto(s) visíveis • ?menu={menu.slug}
                            </p>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard.writeText(menuUrl);
                                setCopiedSpecificMenuKey(key);
                                setTimeout(() => setCopiedSpecificMenuKey(null), 2000);
                              }}
                              className="px-2 py-1 rounded-md bg-white border border-indigo-200 hover:bg-indigo-100/70 text-[11px] font-semibold text-indigo-800 inline-flex items-center gap-1 cursor-pointer"
                            >
                              {copiedSpecificMenuKey === key ? (
                                <Check className="w-3 h-3 text-emerald-600" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                              <span>{copiedSpecificMenuKey === key ? 'Copiado' : 'Copiar'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => window.open(menuUrl, '_blank', 'noopener,noreferrer')}
                              className="p-1.5 rounded-md bg-white border border-indigo-200 hover:bg-indigo-100/70 text-indigo-800 cursor-pointer"
                              title={`Abrir cardápio ${menu.nome}`}
                            >
                              <ExternalLink className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                </div>
              </div>

              <div className="pt-4 border-t border-slate-100 space-y-3">
                <div>
                  <h3 className="text-xs font-bold text-slate-900">
                    Animação de Abertura do Cardápio Digital
                  </h3>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Exibida toda vez que o cardápio é aberto: foto centralizada no terço do meio da tela e frase logo abaixo, com entrada suave e saída com fade-out.
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
                  <div className="md:col-span-3 flex flex-col items-center gap-2 p-3 bg-slate-50 border border-slate-200 rounded-xl">
                    <img
                      src={draftIntroConfig.imageUrl || '/logo.jpg'}
                      alt="Prévia da abertura"
                      className="w-20 h-20 rounded-xl object-contain bg-white border border-slate-200 shadow-2xs"
                    />
                    <div className="flex flex-wrap items-center justify-center gap-1.5">
                      <label className="px-2.5 py-1 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg text-[11px] font-semibold text-slate-700 cursor-pointer">
                        <span>Enviar Foto</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={e => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            const reader = new FileReader();
                            reader.onload = () => {
                              if (typeof reader.result !== 'string') return;
                              const rawDataUrl = reader.result;
                              const img = new Image();
                              img.onload = () => {
                                const maxDim = 480;
                                let { width, height } = img;
                                if (width > maxDim || height > maxDim) {
                                  const ratio = Math.min(maxDim / width, maxDim / height);
                                  width = Math.round(width * ratio);
                                  height = Math.round(height * ratio);
                                }
                                const canvas = document.createElement('canvas');
                                canvas.width = width;
                                canvas.height = height;
                                const ctx = canvas.getContext('2d');
                                const finalUrl = ctx
                                  ? (() => {
                                      ctx.drawImage(img, 0, 0, width, height);
                                      return canvas.toDataURL('image/jpeg', 0.75);
                                    })()
                                  : rawDataUrl;
                                setDraftIntroConfig(prev => {
                                  const next = { ...prev, imageUrl: finalUrl };
                                  onSaveCardapioIntroConfig?.(next);
                                  return next;
                                });
                              };
                              img.onerror = () => {
                                setDraftIntroConfig(prev => {
                                  const next = { ...prev, imageUrl: rawDataUrl };
                                  onSaveCardapioIntroConfig?.(next);
                                  return next;
                                });
                              };
                              img.src = rawDataUrl;
                            };
                            reader.readAsDataURL(file);
                            e.target.value = '';
                          }}
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          const next = { ...draftIntroConfig, imageUrl: '/logo.jpg' };
                          setDraftIntroConfig(next);
                          onSaveCardapioIntroConfig?.(next);
                        }}
                        className="px-2.5 py-1 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg text-[11px] font-semibold text-slate-600 cursor-pointer"
                      >
                        Restaurar Logo
                      </button>
                    </div>
                  </div>

                  <div className="md:col-span-9 space-y-3">
                    <div>
                      <label
                        htmlFor="cardapio-intro-image-url"
                        className="block text-[11px] font-bold text-slate-700 mb-1"
                      >
                        URL da Foto (padrão: /logo.jpg)
                      </label>
                      <input
                        id="cardapio-intro-image-url"
                        type="text"
                        value={draftIntroConfig.imageUrl}
                        onChange={e => {
                          const next = { ...draftIntroConfig, imageUrl: e.target.value };
                          setDraftIntroConfig(next);
                          onSaveCardapioIntroConfig?.(next);
                        }}
                        placeholder="/logo.jpg"
                        className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="sm:col-span-2">
                        <label
                          htmlFor="cardapio-intro-phrase"
                          className="block text-[11px] font-bold text-slate-700 mb-1"
                        >
                          Frase abaixo da foto
                        </label>
                        <input
                          id="cardapio-intro-phrase"
                          type="text"
                          value={draftIntroConfig.phrase}
                          onChange={e => {
                            const next = { ...draftIntroConfig, phrase: e.target.value };
                            setDraftIntroConfig(next);
                            onSaveCardapioIntroConfig?.(next);
                          }}
                          placeholder="Beju Caramelos"
                          className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="cardapio-intro-duration"
                          className="block text-[11px] font-bold text-slate-700 mb-1"
                        >
                          Duração (segundos)
                        </label>
                        <input
                          id="cardapio-intro-duration"
                          type="number"
                          min={1}
                          max={30}
                          step={0.5}
                          value={draftIntroConfig.durationSeconds}
                          onChange={e => {
                            const val = parseFloat(e.target.value);
                            const next = {
                              ...draftIntroConfig,
                              durationSeconds: Number.isFinite(val) && val > 0 ? val : 5
                            };
                            setDraftIntroConfig(next);
                            onSaveCardapioIntroConfig?.(next);
                          }}
                          className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
                        />
                      </div>
                    </div>

                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => {
                          onSaveCardapioIntroConfig?.(draftIntroConfig);
                          setIntroSavedSuccess(true);
                          setTimeout(() => setIntroSavedSuccess(false), 2000);
                        }}
                        className="flex items-center justify-center gap-1.5 px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white rounded-lg text-xs font-bold cursor-pointer"
                      >
                        {introSavedSuccess ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
                        <span>{introSavedSuccess ? 'Configuração Salva!' : 'Salvar Abertura'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <div className="pt-4 border-t border-slate-100 space-y-3">
                <div>
                  <h3 className="text-xs font-bold text-slate-900">
                    Animação ao Finalizar Pedido (Cardápio Digital)
                  </h3>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Exibida ao clicar em &quot;Finalizar Pedido...&quot;: mostra a logo e a frase em várias cores pela duração definida.
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
                  <div className="md:col-span-3 flex flex-col items-center gap-2 p-3 bg-slate-50 border border-slate-200 rounded-xl">
                    <img
                      src={draftThankYouConfig.imageUrl || '/logo.jpg'}
                      alt="Prévia do agradecimento"
                      className="w-20 h-20 rounded-xl object-contain bg-white border border-slate-200 shadow-2xs"
                    />
                    <div className="flex flex-wrap items-center justify-center gap-1.5">
                      <label className="px-2.5 py-1 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg text-[11px] font-semibold text-slate-700 cursor-pointer">
                        <span>Enviar Logo</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={e => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            const reader = new FileReader();
                            reader.onload = () => {
                              if (typeof reader.result !== 'string') return;
                              const rawDataUrl = reader.result;
                              const img = new Image();
                              img.onload = () => {
                                const maxDim = 480;
                                let { width, height } = img;
                                if (width > maxDim || height > maxDim) {
                                  const ratio = Math.min(maxDim / width, maxDim / height);
                                  width = Math.round(width * ratio);
                                  height = Math.round(height * ratio);
                                }
                                const canvas = document.createElement('canvas');
                                canvas.width = width;
                                canvas.height = height;
                                const ctx = canvas.getContext('2d');
                                const finalUrl = ctx
                                  ? (() => {
                                      ctx.drawImage(img, 0, 0, width, height);
                                      return canvas.toDataURL('image/jpeg', 0.75);
                                    })()
                                  : rawDataUrl;
                                setDraftThankYouConfig(prev => {
                                  const next = { ...prev, imageUrl: finalUrl };
                                  onSaveCardapioThankYouConfig?.(next);
                                  return next;
                                });
                              };
                              img.onerror = () => {
                                setDraftThankYouConfig(prev => {
                                  const next = { ...prev, imageUrl: rawDataUrl };
                                  onSaveCardapioThankYouConfig?.(next);
                                  return next;
                                });
                              };
                              img.src = rawDataUrl;
                            };
                            reader.readAsDataURL(file);
                            e.target.value = '';
                          }}
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          const next = { ...draftThankYouConfig, imageUrl: '/logo.jpg' };
                          setDraftThankYouConfig(next);
                          onSaveCardapioThankYouConfig?.(next);
                        }}
                        className="px-2.5 py-1 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg text-[11px] font-semibold text-slate-600 cursor-pointer"
                      >
                        Restaurar Logo
                      </button>
                    </div>
                  </div>

                  <div className="md:col-span-9 space-y-3">
                    <div>
                      <label
                        htmlFor="cardapio-thankyou-image-url"
                        className="block text-[11px] font-bold text-slate-700 mb-1"
                      >
                        URL da Logo (padrão: /logo.jpg)
                      </label>
                      <input
                        id="cardapio-thankyou-image-url"
                        type="text"
                        value={draftThankYouConfig.imageUrl}
                        onChange={e => {
                          const next = { ...draftThankYouConfig, imageUrl: e.target.value };
                          setDraftThankYouConfig(next);
                          onSaveCardapioThankYouConfig?.(next);
                        }}
                        placeholder="/logo.jpg"
                        className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="sm:col-span-2">
                        <label
                          htmlFor="cardapio-thankyou-phrase"
                          className="block text-[11px] font-bold text-slate-700 mb-1"
                        >
                          Frase de agradecimento (colorida)
                        </label>
                        <input
                          id="cardapio-thankyou-phrase"
                          type="text"
                          value={draftThankYouConfig.phrase}
                          onChange={e => {
                            const next = { ...draftThankYouConfig, phrase: e.target.value };
                            setDraftThankYouConfig(next);
                            onSaveCardapioThankYouConfig?.(next);
                          }}
                          placeholder="Muito obrigado!"
                          className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="cardapio-thankyou-duration"
                          className="block text-[11px] font-bold text-slate-700 mb-1"
                        >
                          Duração (segundos)
                        </label>
                        <input
                          id="cardapio-thankyou-duration"
                          type="number"
                          min={1}
                          max={30}
                          step={0.5}
                          value={draftThankYouConfig.durationSeconds}
                          onChange={e => {
                            const val = parseFloat(e.target.value);
                            const next = {
                              ...draftThankYouConfig,
                              durationSeconds: Number.isFinite(val) && val > 0 ? val : 3
                            };
                            setDraftThankYouConfig(next);
                            onSaveCardapioThankYouConfig?.(next);
                          }}
                          className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
                        />
                      </div>
                    </div>

                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => {
                          onSaveCardapioThankYouConfig?.(draftThankYouConfig);
                          setThankYouSavedSuccess(true);
                          setTimeout(() => setThankYouSavedSuccess(false), 2000);
                        }}
                        className="flex items-center justify-center gap-1.5 px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white rounded-lg text-xs font-bold cursor-pointer"
                      >
                        {thankYouSavedSuccess ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
                        <span>{thankYouSavedSuccess ? 'Configuração Salva!' : 'Salvar Agradecimento'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* SEÇÃO WHATSAPP */}
        {activeTab === 'whatsapp' && (
          <div className="space-y-6 w-full max-w-full min-w-0">
            {/* Card 0: Preferência local de abertura do WhatsApp neste computador */}
            <div className="bg-white border border-[#e2e8f0] rounded-xl p-4 sm:p-6 shadow-xs space-y-3 w-full max-w-full min-w-0 overflow-hidden">
              <div className="border-b border-slate-100 pb-3">
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Modo de Abertura do WhatsApp (neste computador)</span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Define se os botões de WhatsApp abrem diretamente o aplicativo instalado (<code className="bg-slate-100 px-1 rounded border border-slate-200">whatsapp://</code>) ou o WhatsApp Web no navegador. Salvo apenas neste dispositivo.
                </p>
              </div>
              <div
                role="group"
                aria-label="Modo de Abertura do WhatsApp"
                className="grid grid-cols-2 w-full sm:max-w-md rounded-lg border border-slate-200 bg-white p-1 shadow-2xs"
              >
                <button
                  type="button"
                  aria-pressed={waSettings.openMode !== 'WEB'}
                  onClick={() => {
                    const next = { ...waSettings, openMode: 'APP' as const };
                    setWaSettings(next);
                    saveWhatsAppAutomationSettings(next);
                  }}
                  className={`px-2 sm:px-3 py-1.5 text-[11px] sm:text-xs font-bold leading-tight text-center rounded-md transition-colors cursor-pointer ${
                    waSettings.openMode !== 'WEB'
                      ? 'bg-emerald-600 text-white shadow-2xs'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  App WhatsApp (Desktop)
                </button>
                <button
                  type="button"
                  aria-pressed={waSettings.openMode === 'WEB'}
                  onClick={() => {
                    const next = { ...waSettings, openMode: 'WEB' as const };
                    setWaSettings(next);
                    saveWhatsAppAutomationSettings(next);
                  }}
                  className={`px-2 sm:px-3 py-1.5 text-[11px] sm:text-xs font-bold leading-tight text-center rounded-md transition-colors cursor-pointer ${
                    waSettings.openMode === 'WEB'
                      ? 'bg-slate-900 text-white shadow-2xs'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  WhatsApp Web (Navegador)
                </button>
              </div>
            </div>

            {/* Card 1: Opções de Link de Rastreio & QR Code Dinâmico PIX */}
            <div className="bg-white border border-[#e2e8f0] rounded-xl p-4 sm:p-6 shadow-xs space-y-4 w-full max-w-full min-w-0 overflow-hidden">
              <div className="border-b border-slate-100 pb-3">
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-brand-600 shrink-0" />
                  <span>Opções das Mensagens &amp; Resumo do Pedido (PIX e Rastreio)</span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  As opções abaixo controlam o comportamento da ferramenta <strong>Resumo do Pedido</strong>, das notificações via WhatsApp e da tela de confirmação do Cardápio Digital.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 min-w-0">
                <div className="p-3.5 sm:p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2.5 min-w-0 overflow-hidden">
                  <div>
                    <h3 className="text-xs font-bold text-slate-900">Link de Rastreio do Pedido</h3>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Define se o link público <code className="bg-white px-1 rounded border border-slate-200">/?pedido=...</code> aparece no Resumo do Pedido e nas mensagens de WhatsApp.
                    </p>
                  </div>
                  <div
                    role="group"
                    aria-label="Link de Rastreio do Pedido"
                    className="grid grid-cols-2 w-full rounded-lg border border-slate-200 bg-white p-1 shadow-2xs"
                  >
                    <button
                      type="button"
                      disabled={!isAdmin}
                      aria-pressed={!waSettings.includeTrackingLink}
                      onClick={() => persistWaSettings({ ...waSettings, includeTrackingLink: false })}
                      className={`px-2 sm:px-3 py-1.5 text-[11px] sm:text-xs font-bold leading-tight text-center rounded-md transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                        !waSettings.includeTrackingLink
                          ? 'bg-slate-900 text-white shadow-2xs'
                          : 'text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      Sem Link de rastreio
                    </button>
                    <button
                      type="button"
                      disabled={!isAdmin}
                      aria-pressed={waSettings.includeTrackingLink}
                      onClick={() => persistWaSettings({ ...waSettings, includeTrackingLink: true })}
                      className={`px-2 sm:px-3 py-1.5 text-[11px] sm:text-xs font-bold leading-tight text-center rounded-md transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                        waSettings.includeTrackingLink
                          ? 'bg-emerald-600 text-white shadow-2xs'
                          : 'text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      Com Link de rastreio
                    </button>
                  </div>
                </div>

                <div className="p-3.5 sm:p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2.5 min-w-0 overflow-hidden">
                  <div>
                    <h3 className="text-xs font-bold text-slate-900">QR Code Dinâmico PIX (Copia e Cola)</h3>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Quando desativado (padrão), exibe apenas a <strong>Chave PIX</strong> da unidade no Resumo do Pedido, mensagens e confirmação.
                    </p>
                  </div>
                  <div
                    role="group"
                    aria-label="QR Code Dinâmico PIX"
                    className="grid grid-cols-2 w-full rounded-lg border border-slate-200 bg-white p-1 shadow-2xs"
                  >
                    <button
                      type="button"
                      disabled={!isAdmin}
                      aria-pressed={!waSettings.enableDynamicPixQrCode}
                      onClick={() => persistWaSettings({ ...waSettings, enableDynamicPixQrCode: false })}
                      className={`px-2 sm:px-3 py-1.5 text-[11px] sm:text-xs font-bold leading-tight text-center rounded-md transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                        !waSettings.enableDynamicPixQrCode
                          ? 'bg-slate-900 text-white shadow-2xs'
                          : 'text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      Sem QR code dinâmico
                    </button>
                    <button
                      type="button"
                      disabled={!isAdmin}
                      aria-pressed={waSettings.enableDynamicPixQrCode}
                      onClick={() => persistWaSettings({ ...waSettings, enableDynamicPixQrCode: true })}
                      className={`px-2 sm:px-3 py-1.5 text-[11px] sm:text-xs font-bold leading-tight text-center rounded-md transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                        waSettings.enableDynamicPixQrCode
                          ? 'bg-brand-600 text-white shadow-2xs'
                          : 'text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      Com QR code dinâmico
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Card 2: Templates e Mensagens de WhatsApp */}
            <div className="bg-white border border-[#e2e8f0] rounded-xl p-4 sm:p-6 shadow-xs space-y-5 w-full max-w-full min-w-0 overflow-hidden">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div className="min-w-0">
                  <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <MessageSquare className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>Templates de Mensagens &amp; Notificações de Status</span>
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Variáveis de pedido/status: <code className="bg-slate-100 px-1 rounded">{'{cliente}'}</code>,{' '}
                    <code className="bg-slate-100 px-1 rounded">{'{pedido}'}</code>,{' '}
                    <code className="bg-slate-100 px-1 rounded">{'{itens}'}</code>,{' '}
                    <code className="bg-slate-100 px-1 rounded">{'{total}'}</code>,{' '}
                    <code className="bg-slate-100 px-1 rounded">{'{modalidade}'}</code>,{' '}
                    <code className="bg-slate-100 px-1 rounded">{'{endereco}'}</code>,{' '}
                    <code className="bg-slate-100 px-1 rounded">{'{unidade}'}</code>,{' '}
                    <code className="bg-slate-100 px-1 rounded">{'{horario}'}</code>,{' '}
                    <code className="bg-slate-100 px-1 rounded">{'{pagamento}'}</code>,{' '}
                    <code className="bg-slate-100 px-1 rounded">{'{pix}'}</code>,{' '}
                    <code className="bg-slate-100 px-1 rounded">{'{rastreio}'}</code>
                  </p>
                </div>
                <button
                  type="button"
                  disabled={!isAdmin}
                  onClick={() =>
                    setWaSettings({
                      ...waSettings,
                      summaryTemplate: DEFAULT_ORDER_SUMMARY_TEMPLATE,
                      pixInstructionText: DEFAULT_PIX_INSTRUCTION_TEXT,
                      routeTemplate: DEFAULT_ROUTE_WHATSAPP_TEMPLATE,
                      templates: { ...DEFAULT_WHATSAPP_TEMPLATES }
                    })
                  }
                  className="text-xs font-semibold text-brand-700 hover:underline shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed self-start sm:self-center"
                >
                  Restaurar Templates Padrão
                </button>
              </div>

              <label className="flex items-center gap-2.5 p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 cursor-pointer text-xs font-semibold text-emerald-950">
                <input
                  type="checkbox"
                  disabled={!isAdmin}
                  checked={waSettings.autoPromptOnStatusChange}
                  onChange={e =>
                    setWaSettings({ ...waSettings, autoPromptOnStatusChange: e.target.checked })
                  }
                  className="w-4 h-4 rounded border-emerald-400 text-emerald-600 shrink-0"
                />
                <span>
                  Exibir aviso rápido &ldquo;Notificar cliente no WhatsApp?&rdquo; sempre que o status de um pedido for alterado (Confirmado, Em Produção, Pronto, Em Rota, Entregue, Cancelado)
                </span>
              </label>

              {/* Resumo do Pedido + Instrução do Comprovante PIX */}
              <div className="grid grid-cols-1 gap-4 text-xs min-w-0">
                <div className="p-3.5 sm:p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2 min-w-0">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                    <label className="font-mono font-bold text-slate-800 block">
                      Resumo do Pedido (Ferramenta &ldquo;Resumo do Pedido&rdquo; e &ldquo;Copiar Resumo&rdquo;)
                    </label>
                    <span className="text-[11px] text-slate-500">
                      Extras: <code className="bg-white px-1 rounded border border-slate-200">{'{modalidade_linha}'}</code>,{' '}
                      <code className="bg-white px-1 rounded border border-slate-200">{'{resumo_financeiro}'}</code>,{' '}
                      <code className="bg-white px-1 rounded border border-slate-200">{'{observacoes}'}</code>
                    </span>
                  </div>
                  <textarea
                    rows={7}
                    disabled={!isAdmin}
                    value={waSettings.summaryTemplate ?? DEFAULT_ORDER_SUMMARY_TEMPLATE}
                    onChange={e =>
                      setWaSettings({
                        ...waSettings,
                        summaryTemplate: e.target.value,
                      })
                    }
                    className="w-full bg-white border border-slate-300 rounded-lg p-2.5 font-mono text-[11px] disabled:bg-slate-100 disabled:text-slate-500"
                  />
                </div>

                <div className="p-3.5 sm:p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-1.5 min-w-0">
                  <label className="font-mono font-bold text-slate-800 block">
                    Instrução de Comprovante PIX (inserida dentro de {'{pix}'})
                  </label>
                  <input
                    type="text"
                    disabled={!isAdmin}
                    placeholder={DEFAULT_PIX_INSTRUCTION_TEXT}
                    value={waSettings.pixInstructionText ?? DEFAULT_PIX_INSTRUCTION_TEXT}
                    onChange={e =>
                      setWaSettings({
                        ...waSettings,
                        pixInstructionText: e.target.value,
                      })
                    }
                    className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 font-mono text-[11px] disabled:bg-slate-100 disabled:text-slate-500"
                  />
                  <p className="text-[11px] text-slate-500">
                    Exibida em itálico logo abaixo da Chave PIX / Copia e Cola. Deixe em branco para omitir a linha.
                  </p>
                </div>
              </div>

              {/* Templates por Status */}
              <div className="space-y-2 min-w-0">
                <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-600">
                  Mensagens Automáticas por Status do Pedido (todos os 7 status)
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs min-w-0">
                  {(
                    [
                      { key: 'PENDENTE', label: 'PENDENTE — Pendente' },
                      { key: 'CONFIRMADO', label: 'CONFIRMADO — Confirmado' },
                      { key: 'EM_PRODUCAO', label: 'EM_PRODUCAO — Em Produção' },
                      { key: 'PRONTO', label: 'PRONTO — Pronto' },
                      { key: 'EM_ROTA', label: 'EM_ROTA — Em Rota' },
                      { key: 'ENTREGUE', label: 'ENTREGUE — Entregue' },
                      { key: 'CANCELADO', label: 'CANCELADO — Cancelado' },
                    ] as const
                  ).map(({ key: st, label }) => (
                    <div key={st} className="space-y-1 min-w-0">
                      <label className="font-mono font-bold text-slate-700 block">
                        Status: {label}
                      </label>
                      <textarea
                        rows={4}
                        disabled={!isAdmin}
                        value={waSettings.templates[st] || ''}
                        onChange={e =>
                          setWaSettings({
                            ...waSettings,
                            templates: {
                              ...waSettings.templates,
                              [st]: e.target.value
                            }
                          })
                        }
                        className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2.5 font-mono text-[11px] disabled:bg-slate-100 disabled:text-slate-500"
                      />
                    </div>
                  ))}
                </div>
              </div>

              {/* Rota / Romaneio de Entregas */}
              <div className="p-3.5 sm:p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2 text-xs min-w-0">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                  <label className="font-mono font-bold text-slate-800 block">
                    Rota de Entregas — Entregador (Roteirizador no Painel)
                  </label>
                  <span className="text-[11px] text-slate-500">
                    Variáveis: <code className="bg-white px-1 rounded border border-slate-200">{'{unidade}'}</code>,{' '}
                    <code className="bg-white px-1 rounded border border-slate-200">{'{partida}'}</code>,{' '}
                    <code className="bg-white px-1 rounded border border-slate-200">{'{qtd_paradas}'}</code>,{' '}
                    <code className="bg-white px-1 rounded border border-slate-200">{'{paradas}'}</code>,{' '}
                    <code className="bg-white px-1 rounded border border-slate-200">{'{link_rota}'}</code>
                  </span>
                </div>
                <textarea
                  rows={5}
                  disabled={!isAdmin}
                  value={waSettings.routeTemplate ?? DEFAULT_ROUTE_WHATSAPP_TEMPLATE}
                  onChange={e =>
                    setWaSettings({
                      ...waSettings,
                      routeTemplate: e.target.value,
                    })
                  }
                  className="w-full bg-white border border-slate-300 rounded-lg p-2.5 font-mono text-[11px] disabled:bg-slate-100 disabled:text-slate-500"
                />
              </div>
            </div>

            {/* Card 4: Integração Opcional via API / Webhook */}
            <div className="bg-white border border-[#e2e8f0] rounded-xl p-4 sm:p-6 shadow-xs space-y-4 w-full max-w-full min-w-0 overflow-hidden">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    Integração Opcional com API de WhatsApp (Evolution API / Z-API / Webhook)
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Quando desativado, o sistema usa o disparo 1-Clique abrindo o WhatsApp Web/App gratuitamente. Quando ativado, dispara via HTTP POST para seu endpoint.
                  </p>
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={waSettings.apiEnabled}
                    onChange={e => setWaSettings({ ...waSettings, apiEnabled: e.target.checked })}
                    className="w-4 h-4 rounded border-slate-300 text-brand-600"
                  />
                  <span>Ativar Disparo via API</span>
                </label>
              </div>

              {waSettings.apiEnabled && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Provedor</label>
                    <div className="relative flex items-center">
                      <select
                        value={waSettings.apiProvider}
                        onChange={e =>
                          setWaSettings({ ...waSettings, apiProvider: e.target.value as any })
                        }
                        className="w-full h-9 appearance-none bg-white border border-slate-300 rounded-lg pl-3 pr-8 py-1 text-xs leading-normal cursor-pointer"
                      >
                        <option value="WEBHOOK">Webhook Customizado / n8n / Make</option>
                        <option value="EVOLUTION">Evolution API</option>
                        <option value="ZAPI">Z-API</option>
                      </select>
                      <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                    </div>
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Endpoint URL (POST)</label>
                    <input
                      type="url"
                      placeholder="https://sua-api.com/message/sendText/..."
                      value={waSettings.apiEndpointUrl}
                      onChange={e => setWaSettings({ ...waSettings, apiEndpointUrl: e.target.value })}
                      className="w-full bg-white border border-slate-300 rounded-lg p-2.5 font-mono"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">API Key / Bearer Token</label>
                    <input
                      type="password"
                      placeholder="Token de autenticação"
                      value={waSettings.apiToken}
                      onChange={e => setWaSettings({ ...waSettings, apiToken: e.target.value })}
                      className="w-full bg-white border border-slate-300 rounded-lg p-2.5 font-mono"
                    />
                  </div>
                </div>
              )}

              <div className="pt-2 flex items-center justify-end gap-3">
                {waSavedSuccess && (
                  <span className="text-xs font-semibold text-emerald-600 flex items-center gap-1">
                    <CheckCircle className="w-4 h-4" />
                    <span>Configurações de Automação WhatsApp salvas!</span>
                  </span>
                )}
                <button
                  type="button"
                  disabled={!isAdmin}
                  onClick={() => {
                    persistWaSettings(waSettings);
                    setWaSavedSuccess(true);
                    setTimeout(() => setWaSavedSuccess(false), 3000);
                  }}
                  className="flex items-center gap-2 px-5 py-2.5 bg-brand-600 hover:bg-brand-700 disabled:bg-slate-300 disabled:text-slate-500 disabled:cursor-not-allowed text-white text-xs font-bold rounded-lg shadow-sm cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>Salvar Configurações de WhatsApp</span>
                </button>
              </div>
            </div>
          </div>
        )}
        </div>
      </div>

      {/* Modal Incluir / Editar Usuário */}
      {showUserModal && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-2 sm:p-4">
          <div className="bg-white rounded-xl sm:rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md max-h-[94dvh] sm:max-h-[92dvh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-3.5 py-2.5 sm:px-5 sm:py-3.5 border-b border-slate-100 bg-slate-50 shrink-0">
              <h3 className="text-sm font-bold text-slate-900">
                {editingUser ? 'Editar Usuário' : 'Incluir Novo Usuário'}
              </h3>
              <button
                onClick={() => setShowUserModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveUserModal} className="p-3 sm:p-5 space-y-2.5 sm:space-y-3 text-xs overflow-y-auto">
              <div>
                <label className="block font-semibold text-slate-700 mb-0.5 sm:mb-1">Nome Completo *</label>
                <input
                  type="text"
                  required
                  value={userForm.nome}
                  onChange={e => setUserForm({ ...userForm, nome: e.target.value })}
                  className="w-full border border-slate-300 rounded-lg p-1.5 sm:p-2.5"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-0.5 sm:mb-1">E-mail *</label>
                <input
                  type="email"
                  required
                  disabled={!!editingUser}
                  value={userForm.email}
                  onChange={e => setUserForm({ ...userForm, email: e.target.value })}
                  className="w-full border border-slate-300 rounded-lg p-1.5 sm:p-2.5 disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-0.5 sm:mb-1">
                  Senha de Acesso (8 números) {editingUser ? '(deixe em branco para manter)' : '*'}
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={8}
                  required={!editingUser}
                  placeholder="•••••••• (8 dígitos numéricos)"
                  value={userForm.senha || ''}
                  onChange={e => setUserForm({ ...userForm, senha: e.target.value.replace(/\D/g, '').slice(0, 8) })}
                  className="w-full border border-slate-300 rounded-lg p-1.5 sm:p-2.5 font-mono tracking-widest"
                />
              </div>
              <div className="grid grid-cols-2 gap-2 sm:gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-0.5 sm:mb-1">Cargo (Role)</label>
                  <div className="relative flex items-center">
                    <select
                      value={userForm.role}
                      onChange={e => setUserForm({ ...userForm, role: e.target.value as any })}
                      className="w-full h-9 appearance-none bg-white border border-slate-300 rounded-lg pl-3 pr-8 py-1 text-xs leading-normal cursor-pointer"
                    >
                      <option value="ADMIN">ADMIN</option>
                      <option value="GERENTE">GERENTE</option>
                      <option value="ATENDIMENTO">ATENDIMENTO</option>
                      <option value="CONFEITEIRO">CONFEITEIRO</option>
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                  </div>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-0.5 sm:mb-1">Unidade Padrão</label>
                  <div className="relative flex items-center">
                    <select
                      value={userForm.unidadePadraoId}
                      onChange={e => setUserForm({ ...userForm, unidadePadraoId: e.target.value })}
                      className="w-full h-9 appearance-none bg-white border border-slate-300 rounded-lg pl-3 pr-8 py-1 text-xs leading-normal cursor-pointer"
                    >
                      {units.map(u => (
                        <option key={u.id} value={u.id}>{u.nome}</option>
                      ))}
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="user-ativo"
                  checked={userForm.ativo !== false}
                  onChange={e => setUserForm({ ...userForm, ativo: e.target.checked })}
                  className="w-4 h-4 rounded border-slate-300 text-brand-600"
                />
                <label htmlFor="user-ativo" className="font-semibold text-slate-700 cursor-pointer">
                  Usuário Ativo no Sistema
                </label>
              </div>
              {(() => {
                const isLockedChef = userForm.role === 'CONFEITEIRO';
                const crmChecked = isLockedChef ? false : userForm.crmHabilitado !== false;
                const isLastAdminWithCrm = Boolean(
                  editingUser &&
                    editingUser.role === 'ADMIN' &&
                    editingUser.ativo !== false &&
                    editingUser.crmHabilitado !== false &&
                    userForm.role === 'ADMIN' &&
                    crmChecked &&
                    !canDisableUserCrm(editingUser, users)
                );
                return (
                  <div className="flex items-start gap-2 pt-0.5">
                    <input
                      type="checkbox"
                      id="user-crm-habilitado"
                      disabled={isLockedChef || isLastAdminWithCrm}
                      checked={crmChecked}
                      onChange={e => setUserForm({ ...userForm, crmHabilitado: e.target.checked })}
                      className="mt-0.5 w-4 h-4 rounded border-slate-300 text-emerald-600 disabled:opacity-50"
                    />
                    <label htmlFor="user-crm-habilitado" className="font-semibold text-slate-700 cursor-pointer leading-snug">
                      <span>Acesso ao CRM (Funil, Regras e Resultados)</span>
                      {isLastAdminWithCrm && (
                        <span className="block text-[10px] font-normal text-slate-500">
                          Pelo menos um administrador ativo deve manter acesso ao CRM.
                        </span>
                      )}
                      {isLockedChef && (
                        <span className="block text-[10px] font-normal text-slate-500">
                          Confeiteiro não acessa a tela de Clientes/CRM.
                        </span>
                      )}
                    </label>
                  </div>
                );
              })()}
              {(() => {
                const effectiveModalScreens = getEffectiveAllowedScreens(
                  userForm.role,
                  userForm.telasPermitidas
                );
                const isLockedConfig =
                  editingUser
                    ? isConfigLockedForUser({ ...editingUser, ...userForm })
                    : false;
                return (
                  <div className="pt-2 border-t border-slate-100 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-700">
                        Telas do Menu Lateral ({effectiveModalScreens.length}/{ALL_SIDEBAR_SCREENS.length})
                      </span>
                      {Array.isArray(userForm.telasPermitidas) && (
                        <button
                          type="button"
                          onClick={() => setUserForm({ ...userForm, telasPermitidas: undefined })}
                          className="text-[11px] font-semibold text-brand-600 hover:underline cursor-pointer"
                        >
                          Restaurar padrão ({userForm.role})
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {ALL_SIDEBAR_SCREENS.map(screen => {
                        const checked = effectiveModalScreens.includes(screen.id);
                        const locked = screen.id === 'configuracoes' && checked && isLockedConfig;
                        return (
                          <label
                            key={screen.id}
                            className={`flex items-center gap-1.5 px-2 py-1.5 rounded-lg border text-[11px] font-medium transition-colors ${
                              locked
                                ? 'border-slate-200 bg-slate-100 text-slate-500 cursor-not-allowed'
                                : checked
                                ? 'border-emerald-200 bg-emerald-50/50 text-slate-800 cursor-pointer'
                                : 'border-slate-200 bg-white text-slate-500 cursor-pointer'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={locked}
                              onChange={() => {
                                const next = checked
                                  ? effectiveModalScreens.filter(id => id !== screen.id)
                                  : [...effectiveModalScreens, screen.id];
                                setUserForm({ ...userForm, telasPermitidas: next });
                              }}
                              className="w-3.5 h-3.5 rounded border-slate-300 text-emerald-600 disabled:opacity-50"
                            />
                            <span className="truncate">{screen.label}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}
              <div className="pt-2.5 sm:pt-3 border-t border-slate-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowUserModal(false)}
                  className="px-3.5 sm:px-4 py-1.5 sm:py-2 text-slate-600 hover:bg-slate-100 rounded-lg font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-3.5 sm:px-4 py-1.5 sm:py-2 bg-brand-600 hover:bg-brand-700 text-white rounded-lg font-bold"
                >
                  Salvar Usuário
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PASSWORD UNLOCK MODAL FOR PROTECTED DATA ACTIONS */}
      {unlockModalAction !== null && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-[70] p-3 sm:p-4">
          <form
            onSubmit={handleConfirmUnlock}
            className="bg-white rounded-2xl shadow-2xl w-full max-w-sm max-h-[92dvh] overflow-y-auto p-4 sm:p-6 border border-slate-200 space-y-4"
          >
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Lock className="w-4 h-4 text-amber-600 shrink-0" />
                <span>Confirmação de Senha Necessária</span>
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                {unlockModalAction.type === 'change_env' ? (
                  unlockModalAction.nextEnv === 'TESTES' ? (
                    <>
                      Esta ação alterará o ambiente para <strong>Base de Testes</strong>, liberando automaticamente os cards <strong>Dados Mock para Testes</strong> e <strong>Restaurar / Carga em Lote</strong> sem exigir senha. Digite sua senha de operador (8 dígitos) para confirmar.
                    </>
                  ) : (
                    <>
                      Esta ação alterará o ambiente para <strong>Base de Produção</strong>, bloqueando por padrão os cards <strong>Dados Mock para Testes</strong> e <strong>Restaurar / Carga em Lote</strong>. Digite sua senha de operador (8 dígitos) para confirmar.
                    </>
                  )
                ) : (
                  <>
                    Esta base está marcada como <strong>Base de Produção</strong>. Digite sua senha de operador (8 dígitos) para habilitar temporariamente o card{' '}
                    <strong>
                      {unlockModalAction.card === 'mock'
                        ? 'Dados Mock para Testes (BD Cloud)'
                        : 'Restaurar / Carga em Lote (.json / .xlsx)'}
                    </strong>
                    .
                  </>
                )}
              </p>
            </div>
            <div>
              <label htmlFor="unlock-data-card-pin" className="block text-xs font-semibold text-slate-700 mb-1">
                Senha do Usuário
              </label>
              <input
                id="unlock-data-card-pin"
                type="password"
                inputMode="numeric"
                maxLength={8}
                autoFocus
                value={unlockPin}
                onChange={(e) => {
                  setUnlockPin(e.target.value);
                  setUnlockError('');
                }}
                placeholder="Digite sua senha de 8 dígitos..."
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-brand-500"
              />
              {unlockError && (
                <p className="text-xs text-rose-600 font-semibold mt-1">{unlockError}</p>
              )}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={verifyingUnlockPin}
                onClick={() => {
                  setUnlockModalAction(null);
                  setUnlockPin('');
                  setUnlockError('');
                }}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={verifyingUnlockPin}
                className="px-4 py-2 text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg shadow-xs cursor-pointer"
              >
                {verifyingUnlockPin
                  ? 'Validando...'
                  : unlockModalAction.type === 'change_env'
                  ? 'Confirmar Alteração'
                  : 'Desbloquear'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL CADASTRO / EDIÇÃO DE ZONA DE TAXA DE ENTREGA */}
      {showZoneModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center z-[70] p-3 sm:p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md max-h-[92dvh] flex flex-col border border-slate-200 overflow-hidden">
            <div className="px-4 py-3 bg-[#f8f9ff] border-b border-slate-200 flex items-center justify-between shrink-0">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <MapPin className="w-4 h-4 text-brand-600" />
                <span>{editingZone.id && deliveryFeeZones.some(z => z.id === editingZone.id) ? 'Editar Zona de Entrega' : 'Nova Zona de Entrega'}</span>
              </h3>
              <button
                type="button"
                aria-label="Fechar modal"
                onClick={() => setShowZoneModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveZoneModal} className="p-4 space-y-3 text-xs overflow-y-auto">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Nome do Bairro *</label>
                <input
                  type="text"
                  required
                  value={editingZone.bairro || ''}
                  onChange={e => setEditingZone({ ...editingZone, bairro: e.target.value })}
                  placeholder="Ex: Pituba, Horto Florestal, Itaigara..."
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-brand-500"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Prefixo CEP (opcional)</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={8}
                    value={editingZone.cepPrefixo || ''}
                    onChange={e => setEditingZone({ ...editingZone, cepPrefixo: e.target.value.replace(/\D/g, '') })}
                    placeholder="Ex: 41830"
                    className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 font-mono text-xs focus:outline-none focus:border-brand-500"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Tempo Estimado (min)</label>
                  <input
                    type="number"
                    min={1}
                    max={300}
                    value={editingZone.tempoEstimadoMinutos ?? 45}
                    onChange={e => setEditingZone({ ...editingZone, tempoEstimadoMinutos: Number(e.target.value || 45) })}
                    className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 font-mono text-xs focus:outline-none focus:border-brand-500"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Unidade Atendimento *</label>
                  <div className="relative flex items-center">
                    <select
                      value={editingZone.unidadeAtendimentoId || ''}
                      onChange={e => setEditingZone({ ...editingZone, unidadeAtendimentoId: e.target.value })}
                      className="w-full h-9 appearance-none bg-white border border-slate-300 rounded-lg pl-3 pr-8 py-1 text-xs cursor-pointer"
                    >
                      {units.filter(u => u.ativo || u.id === editingZone.unidadeAtendimentoId).map(u => (
                        <option key={u.id} value={u.id}>{u.nome}{!u.ativo ? ' (Inativa)' : ''}</option>
                      ))}
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                  </div>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Taxa de Entrega (R$) *</label>
                  <CurrencyInput
                    value={Number(editingZone.taxaEntrega || 0)}
                    onChangeValue={(val) => setEditingZone({ ...editingZone, taxaEntrega: val })}
                    className="w-full h-9 bg-white border border-slate-300 rounded-lg px-3 py-1.5 font-mono text-xs focus:outline-none focus:border-brand-500"
                  />
                </div>
              </div>
              <label className="flex items-center gap-2 pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editingZone.ativo !== false}
                  onChange={e => setEditingZone({ ...editingZone, ativo: e.target.checked })}
                  className="w-4 h-4 rounded border-slate-300 text-brand-600"
                />
                <span className="font-semibold text-slate-700">Zona Ativa para Cálculo Automático</span>
              </label>
              <div className="pt-2 border-t border-slate-100 flex justify-end gap-2">
                <button
                  type="button"
                  disabled={savingZone}
                  onClick={() => setShowZoneModal(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingZone}
                  className="px-4 py-2 text-xs font-bold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60 rounded-lg cursor-pointer"
                >
                  {savingZone ? 'Salvando...' : 'Salvar Zona'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
