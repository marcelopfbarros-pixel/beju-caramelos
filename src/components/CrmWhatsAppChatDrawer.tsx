import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CrmLead,
  CrmWhatsAppCloudConfig,
  Customer,
  MetaSyncedTemplate,
  MetaTemplateCategory,
  MetaTemplateMapping,
  Product,
  StoreUnit,
  UserProfile,
  WhatsAppConversation,
  WhatsAppMessage,
} from '../types';
import { SupabaseService } from '../services/supabaseService';
import {
  buildTrackedCardapioUrl,
  dispatchCrmMessageAsync,
} from '../services/crmWhatsAppAdapter';
import { ParsedWhatsAppOrder, WhatsAppParserService } from '../services/whatsappParserService';
import {
  FIXED_STAGE_LOST,
  FIXED_STAGE_NEW,
  FIXED_STAGE_WON,
  normalizePhoneKey,
} from '../utils/crmEngine';
import { formatPhoneBR } from '../utils/phoneFormat';
import {
  CHAT_CUSTOM_TAGS_CONFIG_KEY,
  CHAT_CUSTOM_TAGS_STORAGE_KEY,
  DEFAULT_CHAT_CONTACT_TAGS,
  DEFAULT_CHAT_TAG_KEYS,
  getChatTagColorClass,
  isDefaultChatTag,
  normalizeTagKey,
} from '../utils/chatTags';
import { SearchInput } from './SearchInput';
import { useCompactToolbar } from '../hooks/useCompactToolbar';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCheck,
  ChevronDown,
  Clock,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Loader2,
  MessageCircle,
  Paperclip,
  Plus,
  RefreshCw,
  Send,
  Settings,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Tag,
  UserCheck,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react';

interface CrmWhatsAppChatDrawerProps {
  conversations: WhatsAppConversation[];
  units: StoreUnit[];
  customers: Customer[];
  products: Product[];
  crmLeads: CrmLead[];
  userProfile: UserProfile;
  activeUnitId?: string;
  whatsappConfig: CrmWhatsAppCloudConfig;
  messageRefreshNonce?: number;
  manualRefreshNonce?: number;
  mode?: 'inline' | 'drawer';
  isOpen?: boolean;
  onClose?: () => void;
  canConfigCrm?: boolean;
  onOpenWhatsAppConfig?: () => void;
  onConversationUpdated?: (updated: WhatsAppConversation) => void;
  onRefreshConversations?: () => Promise<void> | void;
  onCreateLeadFromChat?: (lead: CrmLead) => Promise<CrmLead | void> | CrmLead | void;
  onOpenLeadInFunnel?: (lead: CrmLead) => void;
  onRegisterCustomerFromChat?: (prefill: {
    nome?: string;
    telefone?: string;
    observacoes?: string;
  }) => void;
  onImportParsedOrder?: (parsed: ParsedWhatsAppOrder) => void;
}

function formatMessageTimeBR(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) {
    return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  }
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
}

function formatWindowRemaining(expiraEm?: string, nowMs = Date.now()): { active: boolean; label: string } {
  if (!expiraEm) {
    return { active: false, label: 'Janela 24h encerrada' };
  }
  const expMs = new Date(expiraEm).getTime();
  if (Number.isNaN(expMs) || expMs <= nowMs) {
    return { active: false, label: 'Janela 24h encerrada' };
  }
  const diffMin = Math.max(1, Math.floor((expMs - nowMs) / 60000));
  const hours = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  return {
    active: true,
    label: hours > 0 ? `${hours}h ${String(mins).padStart(2, '0')}m restantes (Grátis)` : `${mins}m restantes (Grátis)`,
  };
}

const CHAT_SPLIT_STORAGE_KEY = 'juju_crm_chat_split_pct';
const MIN_MASTER_PCT = 22;
const MAX_MASTER_PCT = 55;
const DEFAULT_MASTER_PCT = 34;

function clampMasterPct(value: number): number {
  return Math.min(MAX_MASTER_PCT, Math.max(MIN_MASTER_PCT, Math.round(value * 10) / 10));
}

const CHAT_TEMPLATE_HEIGHT_STORAGE_KEY = 'juju_crm_chat_template_height_pct';
const MIN_TEMPLATE_HEIGHT_PCT = 22;
const MAX_TEMPLATE_HEIGHT_PCT = 82;
const DEFAULT_TEMPLATE_KEY_STEP_PCT = 45;

function clampTemplateHeightPct(value: number): number {
  return Math.min(MAX_TEMPLATE_HEIGHT_PCT, Math.max(MIN_TEMPLATE_HEIGHT_PCT, Math.round(value * 10) / 10));
}

export const CrmWhatsAppChatDrawer: React.FC<CrmWhatsAppChatDrawerProps> = ({
  conversations,
  units,
  customers,
  products,
  crmLeads,
  userProfile,
  activeUnitId = 'TODAS',
  whatsappConfig,
  messageRefreshNonce = 0,
  manualRefreshNonce = 0,
  mode = 'inline',
  isOpen = true,
  onClose,
  canConfigCrm = false,
  onOpenWhatsAppConfig,
  onConversationUpdated,
  onRefreshConversations,
  onCreateLeadFromChat,
  onOpenLeadInFunnel,
  onRegisterCustomerFromChat,
  onImportParsedOrder,
}) => {
  const [assigneeFilter, setAssigneeFilter] = useState<'ALL' | 'MINE' | 'UNASSIGNED'>('ALL');
  const [tagFilter, setTagFilter] = useState<string>('TODAS');
  const [customTags, setCustomTags] = useState<string[]>(() => {
    try {
      const raw = window.localStorage.getItem(CHAT_CUSTOM_TAGS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return parsed.map(t => String(t || '').trim()).filter(Boolean);
        }
      }
    } catch {
      // ignore storage errors
    }
    return [];
  });
  const [isTagPickerOpen, setIsTagPickerOpen] = useState(false);
  const [newTagInput, setNewTagInput] = useState('');
  const [updatingTags, setUpdatingTags] = useState(false);
  const tagPickerRef = useRef<HTMLDivElement>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedConvId, setSelectedConvId] = useState<string>('');
  const [mobileShowDetail, setMobileShowDetail] = useState(false);
  const [masterWidthPct, setMasterWidthPct] = useState<number>(() => {
    try {
      const saved = window.localStorage.getItem(CHAT_SPLIT_STORAGE_KEY);
      if (saved !== null) {
        const parsed = Number(saved);
        if (Number.isFinite(parsed)) {
          return clampMasterPct(parsed);
        }
      }
    } catch {
      // ignore storage errors
    }
    return DEFAULT_MASTER_PCT;
  });
  const [isResizing, setIsResizing] = useState(false);
  const [templateHeightPct, setTemplateHeightPct] = useState<number | null>(() => {
    try {
      const saved = window.localStorage.getItem(CHAT_TEMPLATE_HEIGHT_STORAGE_KEY);
      if (saved !== null) {
        const parsed = Number(saved);
        if (Number.isFinite(parsed)) {
          return clampTemplateHeightPct(parsed);
        }
      }
    } catch {
      // ignore storage errors
    }
    return null;
  });
  const [isResizingTemplate, setIsResizingTemplate] = useState(false);

  const [messages, setMessages] = useState<WhatsAppMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [signedUrlByPath, setSignedUrlByPath] = useState<Record<string, string>>({});
  const [lightboxMedia, setLightboxMedia] = useState<{ url: string; caption?: string } | null>(null);

  const [draftText, setDraftText] = useState('');
  const [selectedTemplateKey, setSelectedTemplateKey] = useState<string>(() => {
    const keys = Object.keys(whatsappConfig.metaTemplates || {});
    return keys[0] || 'pos_entrega';
  });
  const [sending, setSending] = useState(false);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [pendingAttachment, setPendingAttachment] = useState<{
    conversaId: string;
    storagePath: string;
    mediaType: 'image' | 'document';
    fileName: string;
    mimeType: string;
    previewUrl?: string | null;
  } | null>(null);
  const [claiming, setClaiming] = useState(false);
  const [updatingUnit, setUpdatingUnit] = useState(false);
  const [refreshingConversations, setRefreshingConversations] = useState(false);
  const [creatingLead, setCreatingLead] = useState(false);
  const [parsingOrder, setParsingOrder] = useState(false);
  const [isSelectingOrderMsgs, setIsSelectingOrderMsgs] = useState(false);
  const [selectedOrderMsgIds, setSelectedOrderMsgIds] = useState<string[]>([]);
  const [syncedMetaTemplates, setSyncedMetaTemplates] = useState<MetaSyncedTemplate[]>([]);
  const [loadingMetaTemplates, setLoadingMetaTemplates] = useState(false);
  const [metaTemplatesLoadedOnce, setMetaTemplatesLoadedOnce] = useState(false);
  const [metaTemplatesSyncError, setMetaTemplatesSyncError] = useState<string | null>(null);
  const [showTemplateComposerOverride, setShowTemplateComposerOverride] = useState(false);
  const [templateParamValues, setTemplateParamValues] = useState<string[]>([]);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const fileInputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const sendLockRef = useRef(false);
  const lastMarkedReadKeyRef = useRef<string>('');
  const ackedMetaReadIdsRef = useRef<Set<string>>(new Set());
  const lastManualRefreshNonceRef = useRef(manualRefreshNonce);
  const pendingPreviewUrlRef = useRef<string | null>(null);
  pendingPreviewUrlRef.current = pendingAttachment?.previewUrl || null;

  const [isDesktopViewport, setIsDesktopViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );
  const [isPageVisible, setIsPageVisible] = useState<boolean>(() =>
    typeof document !== 'undefined' ? !document.hidden : true
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(min-width: 768px)');
    const updateViewport = () => setIsDesktopViewport(mq.matches);
    updateViewport();
    mq.addEventListener('change', updateViewport);
    return () => mq.removeEventListener('change', updateViewport);
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;
    const syncVisibility = () => {
      setIsPageVisible(!document.hidden && document.hasFocus());
    };
    const onShow = () => setIsPageVisible(!document.hidden);
    const onBlur = () => setIsPageVisible(false);
    document.addEventListener('visibilitychange', syncVisibility);
    window.addEventListener('focus', onShow);
    window.addEventListener('blur', onBlur);
    return () => {
      document.removeEventListener('visibilitychange', syncVisibility);
      window.removeEventListener('focus', onShow);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  const clearPendingAttachment = useCallback(() => {
    setPendingAttachment(prev => {
      if (prev?.previewUrl) {
        try {
          URL.revokeObjectURL(prev.previewUrl);
        } catch {
          // ignore revoke errors
        }
      }
      return null;
    });
  }, []);

  useEffect(() => {
    clearPendingAttachment();
  }, [selectedConvId, clearPendingAttachment]);

  useEffect(() => {
    return () => {
      if (pendingPreviewUrlRef.current) {
        try {
          URL.revokeObjectURL(pendingPreviewUrlRef.current);
        } catch {
          // ignore revoke errors
        }
      }
    };
  }, []);
  const splitContainerRef = useRef<HTMLDivElement>(null);
  const masterWidthPctRef = useRef(masterWidthPct);
  masterWidthPctRef.current = masterWidthPct;
  const detailBodyRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLDivElement>(null);
  const templateHeightPctRef = useRef<number | null>(templateHeightPct);
  templateHeightPctRef.current = templateHeightPct;

  const resetTemplateHeight = useCallback(() => {
    setTemplateHeightPct(null);
    templateHeightPctRef.current = null;
    try {
      window.localStorage.removeItem(CHAT_TEMPLATE_HEIGHT_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    if (!isResizing) return;
    const prevCursor = document.body.style.cursor;
    const prevUserSelect = document.body.style.userSelect;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    const handlePointerMove = (e: PointerEvent) => {
      const container = splitContainerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0) return;
      const pct = clampMasterPct(((e.clientX - rect.left) / rect.width) * 100);
      masterWidthPctRef.current = pct;
      setMasterWidthPct(pct);
    };

    const handlePointerUp = () => {
      setIsResizing(false);
      try {
        window.localStorage.setItem(CHAT_SPLIT_STORAGE_KEY, String(masterWidthPctRef.current));
      } catch {
        // ignore storage errors
      }
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);

    return () => {
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevUserSelect;
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [isResizing]);

  useEffect(() => {
    if (!isResizingTemplate) return;
    const prevCursor = document.body.style.cursor;
    const prevUserSelect = document.body.style.userSelect;
    document.body.style.cursor = 'row-resize';
    document.body.style.userSelect = 'none';

    const handlePointerMove = (e: PointerEvent) => {
      const container = detailBodyRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      if (rect.height <= 0) return;
      const pct = clampTemplateHeightPct(((rect.bottom - e.clientY) / rect.height) * 100);
      templateHeightPctRef.current = pct;
      setTemplateHeightPct(pct);
    };

    const handlePointerUp = () => {
      setIsResizingTemplate(false);
      if (templateHeightPctRef.current !== null) {
        try {
          window.localStorage.setItem(
            CHAT_TEMPLATE_HEIGHT_STORAGE_KEY,
            String(templateHeightPctRef.current)
          );
        } catch {
          // ignore storage errors
        }
      }
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);

    return () => {
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevUserSelect;
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [isResizingTemplate]);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 60000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!feedback) return;
    const t = window.setTimeout(() => setFeedback(null), 5000);
    return () => window.clearTimeout(t);
  }, [feedback]);

  const allowedUnits = useMemo(() => {
    const active = units.filter(u => u.ativo);
    if (userProfile.role === 'ADMIN') return active;
    if (Array.isArray(userProfile.unidadesPermitidas) && userProfile.unidadesPermitidas.length > 0) {
      return active.filter(u => userProfile.unidadesPermitidas!.includes(u.id));
    }
    return active;
  }, [units, userProfile]);

  const unitById = useMemo(() => new Map(units.map(u => [u.id, u])), [units]);
  const unitIndexById = useMemo(() => new Map(units.map((u, idx) => [u.id, idx])), [units]);

  const STORE_BADGE_PALETTE = [
    'bg-emerald-100 text-emerald-900 border-emerald-300',
    'bg-indigo-100 text-indigo-900 border-indigo-300',
    'bg-amber-100 text-amber-900 border-amber-300',
    'bg-purple-100 text-purple-900 border-purple-300',
    'bg-cyan-100 text-cyan-900 border-cyan-300',
    'bg-rose-100 text-rose-900 border-rose-300',
  ];

  const getUnitBadgeClass = useCallback(
    (unitId?: string) => {
      if (!unitId) return 'bg-slate-100 text-slate-800 border-slate-300';
      const idx = unitIndexById.get(unitId) ?? 0;
      return STORE_BADGE_PALETTE[idx % STORE_BADGE_PALETTE.length];
    },
    [unitIndexById]
  );

  const customerById = useMemo(() => new Map(customers.map(c => [c.id, c])), [customers]);
  const customerByPhoneKey = useMemo(() => {
    const map = new Map<string, Customer>();
    for (const c of customers) {
      const k = normalizePhoneKey(c.telefone || '');
      if (k && !map.has(k)) map.set(k, c);
    }
    return map;
  }, [customers]);

  const resolveCustomer = useCallback(
    (conv: WhatsAppConversation): Customer | undefined => {
      if (conv.clienteId && customerById.has(conv.clienteId)) {
        return customerById.get(conv.clienteId);
      }
      const key = normalizePhoneKey(conv.telefoneNormalizado || conv.clienteTelefone || '');
      return key ? customerByPhoneKey.get(key) : undefined;
    },
    [customerById, customerByPhoneKey]
  );

  const isConversationMine = useCallback(
    (conv: WhatsAppConversation): boolean => {
      const myEmail = (userProfile.email || '').trim().toLowerCase();
      const convEmail = (conv.atribuidoParaEmail || '').trim().toLowerCase();
      if (myEmail && convEmail) return myEmail === convEmail;
      const myName = (userProfile.nome || '').trim().toLowerCase();
      const convName = (conv.atribuidoParaNome || '').trim().toLowerCase();
      return !convEmail && Boolean(myName && convName && myName === convName);
    },
    [userProfile.email, userProfile.nome]
  );

  const findOpenLeadForConv = useCallback(
    (conv: WhatsAppConversation, cust?: Customer): CrmLead | undefined => {
      const key = normalizePhoneKey(conv.telefoneNormalizado || conv.clienteTelefone || '');
      return crmLeads.find(l => {
        if (l.etapa === FIXED_STAGE_LOST || l.etapa === FIXED_STAGE_WON) return false;
        if (cust && l.clienteId === cust.id) return true;
        return Boolean(key && normalizePhoneKey(l.clienteTelefone || '') === key);
      });
    },
    [crmLeads]
  );

  const allowedUnitIds = useMemo(() => new Set(allowedUnits.map(u => u.id)), [allowedUnits]);
  const selectedTopBarUnitId =
    activeUnitId && activeUnitId !== 'TODAS' && activeUnitId !== 'all' ? activeUnitId : null;

  const unitScopedConversations = useMemo(() => {
    return conversations.filter(c => {
      if (!c.unidadeId || !unitById.has(c.unidadeId)) return true;
      if (userProfile.role !== 'ADMIN' && allowedUnitIds.size > 0 && !allowedUnitIds.has(c.unidadeId)) {
        return false;
      }
      if (selectedTopBarUnitId) return c.unidadeId === selectedTopBarUnitId;
      return true;
    });
  }, [conversations, unitById, userProfile.role, allowedUnitIds, selectedTopBarUnitId]);

  const assigneeCounts = useMemo(() => {
    let mine = 0;
    let unassigned = 0;
    for (const c of unitScopedConversations) {
      if (isConversationMine(c)) mine += 1;
      else if (!c.atribuidoParaEmail && !c.atribuidoParaNome) unassigned += 1;
    }
    return { total: unitScopedConversations.length, mine, unassigned };
  }, [unitScopedConversations, isConversationMine]);

  const filteredConversations = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return unitScopedConversations.filter(c => {
      if (assigneeFilter === 'MINE' && !isConversationMine(c)) return false;
      if (assigneeFilter === 'UNASSIGNED' && (c.atribuidoParaEmail || c.atribuidoParaNome)) {
        return false;
      }
      const convTags = c.tags || [];
      if (tagFilter === '__NO_TAGS__' && convTags.length > 0) return false;
      if (
        tagFilter !== 'TODAS' &&
        tagFilter !== '__NO_TAGS__' &&
        !convTags.some(t => normalizeTagKey(t) === normalizeTagKey(tagFilter))
      ) {
        return false;
      }
      if (!q) return true;
      const cust = resolveCustomer(c);
      const hay = `${cust?.nome || ''} ${c.contatoNome || ''} ${c.clienteTelefone} ${c.atribuidoParaNome || ''} ${convTags.join(' ')}`.toLowerCase();
      return hay.includes(q);
    });
  }, [unitScopedConversations, assigneeFilter, tagFilter, isConversationMine, searchTerm, resolveCustomer]);

  useEffect(() => {
    let active = true;
    SupabaseService.getAppConfig<string[]>(CHAT_CUSTOM_TAGS_CONFIG_KEY)
      .then(remote => {
        if (!active || !Array.isArray(remote)) return;
        const cleaned = remote.map(t => String(t || '').trim()).filter(Boolean);
        setCustomTags(prev => {
          const seen = new Set<string>(DEFAULT_CHAT_TAG_KEYS);
          const merged: string[] = [];
          for (const t of [...prev, ...cleaned]) {
            const key = normalizeTagKey(t);
            if (!key || seen.has(key)) continue;
            seen.add(key);
            merged.push(t);
          }
          try {
            window.localStorage.setItem(CHAT_CUSTOM_TAGS_STORAGE_KEY, JSON.stringify(merged));
          } catch {
            // ignore storage errors
          }
          return merged;
        });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    setIsTagPickerOpen(false);
  }, [selectedConvId]);

  useEffect(() => {
    if (!isTagPickerOpen) return;
    const handleMouseDown = (ev: MouseEvent) => {
      if (tagPickerRef.current && !tagPickerRef.current.contains(ev.target as Node)) {
        setIsTagPickerOpen(false);
      }
    };
    const handleKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setIsTagPickerOpen(false);
    };
    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isTagPickerOpen]);

  const availableTags = useMemo(() => {
    const seen = new Set<string>(DEFAULT_CHAT_TAG_KEYS);
    const extras: string[] = [];
    for (const raw of customTags) {
      const cleaned = raw.replace(/\s+/g, ' ').trim();
      const key = normalizeTagKey(cleaned);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      extras.push(cleaned);
    }
    for (const conv of conversations) {
      for (const raw of conv.tags || []) {
        const cleaned = raw.replace(/\s+/g, ' ').trim();
        const key = normalizeTagKey(cleaned);
        if (!key || seen.has(key)) continue;
        seen.add(key);
        extras.push(cleaned);
      }
    }
    extras.sort((a, b) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' }));
    return [...DEFAULT_CHAT_CONTACT_TAGS, ...extras];
  }, [customTags, conversations]);

  const tagCounts = useMemo(() => {
    const counts = new Map<string, number>();
    let noTags = 0;
    for (const conv of unitScopedConversations) {
      const tags = conv.tags || [];
      if (tags.length === 0) {
        noTags += 1;
        continue;
      }
      const convSeen = new Set<string>();
      for (const t of tags) {
        const key = normalizeTagKey(t);
        if (!key || convSeen.has(key)) continue;
        convSeen.add(key);
        counts.set(key, (counts.get(key) || 0) + 1);
      }
    }
    return { counts, noTags };
  }, [unitScopedConversations]);

  useEffect(() => {
    if (!selectedConvId && filteredConversations.length > 0) {
      setSelectedConvId(filteredConversations[0].id);
    } else if (
      selectedConvId &&
      filteredConversations.length > 0 &&
      !filteredConversations.some(c => c.id === selectedConvId)
    ) {
      setSelectedConvId(filteredConversations[0].id);
    }
  }, [filteredConversations, selectedConvId]);

  const selectedConv = useMemo(
    () => filteredConversations.find(c => c.id === selectedConvId) || null,
    [filteredConversations, selectedConvId]
  );

  const loadMessagesForConversation = useCallback(async (conversaId: string, silent = false) => {
    if (!conversaId) {
      setMessages([]);
      return;
    }
    if (!silent) {
      setLoadingMessages(true);
    }
    try {
      const list = await SupabaseService.getWhatsAppMessages(conversaId, 150);
      setMessages(list);
    } finally {
      if (!silent) {
        setLoadingMessages(false);
      }
    }
  }, []);

  useEffect(() => {
    setIsSelectingOrderMsgs(false);
    setSelectedOrderMsgIds([]);
    setShowTemplateComposerOverride(false);
    if (!selectedConv?.id) {
      setMessages([]);
      return;
    }
    void loadMessagesForConversation(selectedConv.id, false);
  }, [selectedConv?.id, loadMessagesForConversation]);

  useEffect(() => {
    if (!selectedConv?.id || messageRefreshNonce <= 0) return;
    void loadMessagesForConversation(selectedConv.id, true);
  }, [selectedConv?.id, messageRefreshNonce, loadMessagesForConversation]);

  useEffect(() => {
    if (manualRefreshNonce <= lastManualRefreshNonceRef.current) return;
    lastManualRefreshNonceRef.current = manualRefreshNonce;
    setFeedback({ type: 'ok', text: 'Conversas e mensagens atualizadas!' });
  }, [manualRefreshNonce]);

  const isViewingSelectedThread =
    isOpen && Boolean(selectedConv?.id) && (isDesktopViewport || mobileShowDetail) && isPageVisible;

  useEffect(() => {
    if (!isViewingSelectedThread || !selectedConv?.id) return;

    if (selectedConv.naoLidasCount > 0) {
      const readKey = `${selectedConv.id}::${selectedConv.ultimaMensagemEm || ''}::${selectedConv.naoLidasCount}`;
      if (lastMarkedReadKeyRef.current !== readKey) {
        lastMarkedReadKeyRef.current = readKey;
        onConversationUpdated?.({
          ...selectedConv,
          naoLidasCount: 0,
          ultimaLeituraOperadorEm: new Date().toISOString(),
        });
        void SupabaseService.markWhatsAppConversationRead(selectedConv.id);
      }
    }

    if (whatsappConfig.transportMode === 'CLOUD_API') {
      const inboundWithWamid = [...messages]
        .reverse()
        .find(
          m =>
            m.conversaId === selectedConv.id &&
            m.direcao === 'INBOUND' &&
            Boolean(m.whatsappMessageId && m.whatsappMessageId.startsWith('wamid.'))
        );
      const latestWamid = inboundWithWamid?.whatsappMessageId;
      if (latestWamid && !ackedMetaReadIdsRef.current.has(latestWamid)) {
        ackedMetaReadIdsRef.current.add(latestWamid);
        void SupabaseService.markWhatsAppMessageReadOnMeta({
          conversaId: selectedConv.id,
          messageId: latestWamid,
          unidadeId: selectedConv.unidadeId,
        });
      }
    }
  }, [
    isViewingSelectedThread,
    selectedConv,
    messages,
    whatsappConfig.transportMode,
    onConversationUpdated,
  ]);

  useEffect(() => {
    if (!isOpen || !isPageVisible) return;
    const intervalId = window.setInterval(() => {
      if (selectedConv?.id) {
        void loadMessagesForConversation(selectedConv.id, true);
      }
      void onRefreshConversations?.();
    }, 10000);
    return () => window.clearInterval(intervalId);
  }, [isOpen, isPageVisible, selectedConv?.id, loadMessagesForConversation, onRefreshConversations]);

  // Resolve signed URLs for media paths in whatsapp-midias
  useEffect(() => {
    const paths = messages
      .map(m => m.midiaUrl)
      .filter((p): p is string => Boolean(p) && !signedUrlByPath[p!]);
    if (paths.length === 0) return;
    let cancelled = false;
    (async () => {
      const entries = await Promise.all(
        Array.from(new Set(paths)).map(async p => {
          const url = await SupabaseService.getWhatsAppMediaSignedUrl(p, 3600);
          return [p, url] as const;
        })
      );
      if (cancelled) return;
      setSignedUrlByPath(prev => {
        const next = { ...prev };
        for (const [p, url] of entries) {
          if (url) next[p] = url;
        }
        return next;
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [messages, signedUrlByPath]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, selectedConv?.id]);

  const handleSelectConversation = async (conv: WhatsAppConversation) => {
    setSelectedConvId(conv.id);
    setMobileShowDetail(true);
    if (conv.naoLidasCount > 0) {
      onConversationUpdated?.({ ...conv, naoLidasCount: 0 });
      await SupabaseService.markWhatsAppConversationRead(conv.id);
    }
  };

  const handleRefreshAll = async () => {
    if (refreshingConversations) return;
    setRefreshingConversations(true);
    try {
      await Promise.all([
        onRefreshConversations ? onRefreshConversations() : Promise.resolve(),
        selectedConv?.id ? loadMessagesForConversation(selectedConv.id) : Promise.resolve(),
      ]);
      setFeedback({ type: 'ok', text: 'Conversas e mensagens atualizadas!' });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Falha ao atualizar conversas.' });
    } finally {
      setRefreshingConversations(false);
    }
  };

  const autoClaimIfUnassigned = async (conv: WhatsAppConversation) => {
    if (conv.atribuidoParaEmail || conv.atribuidoParaNome) return;
    try {
      const updated = await SupabaseService.claimWhatsAppConversation(conv.id, {
        email: userProfile.email || '',
        nome: userProfile.nome || 'Operador',
      });
      if (updated) onConversationUpdated?.(updated);
    } catch {
      // ignore silent auto-claim errors
    }
  };

  const handleToggleClaimConversation = async () => {
    if (!selectedConv || claiming) return;
    const mine = isConversationMine(selectedConv);
    if (!mine && (selectedConv.atribuidoParaNome || selectedConv.atribuidoParaEmail)) {
      const currentOwner = selectedConv.atribuidoParaNome || selectedConv.atribuidoParaEmail;
      const confirmed = window.confirm(
        `Conversa em atendimento por ${currentOwner}. Deseja assumir mesmo assim?`
      );
      if (!confirmed) return;
    }
    setClaiming(true);
    try {
      const updated = mine
        ? await SupabaseService.releaseWhatsAppConversation(selectedConv.id)
        : await SupabaseService.claimWhatsAppConversation(selectedConv.id, {
            email: userProfile.email || '',
            nome: userProfile.nome || 'Operador',
          });
      if (updated) {
        onConversationUpdated?.(updated);
        setFeedback({
          type: 'ok',
          text: mine
            ? 'Atendimento liberado!'
            : `Atendimento assumido por ${updated.atribuidoParaNome || userProfile.nome}!`,
        });
      }
    } catch (err: any) {
      setFeedback({
        type: 'err',
        text: err?.message || (mine ? 'Falha ao liberar atendimento.' : 'Falha ao assumir atendimento.'),
      });
    } finally {
      setClaiming(false);
    }
  };

  const handleChangeConversationUnit = async (nextUnitId: string) => {
    if (!selectedConv || updatingUnit) return;
    const normalizedNext = nextUnitId.trim() || null;
    const currentUnitId = selectedConv.unidadeId || null;
    if (normalizedNext === currentUnitId) return;
    setUpdatingUnit(true);
    try {
      const updated = await SupabaseService.updateWhatsAppConversationUnit(
        selectedConv.id,
        normalizedNext
      );
      const nextConv: WhatsAppConversation = updated || {
        ...selectedConv,
        unidadeId: normalizedNext || undefined,
      };
      onConversationUpdated?.(nextConv);
      setFeedback({
        type: 'ok',
        text: normalizedNext
          ? `Unidade da conversa alterada para ${unitById.get(normalizedNext)?.nome || 'selecionada'}.`
          : 'Conversa marcada como "Sem unidade" (visível em todas as unidades).',
      });
    } catch (err: any) {
      setFeedback({
        type: 'err',
        text: err?.message || 'Falha ao alterar a unidade da conversa.',
      });
    } finally {
      setUpdatingUnit(false);
    }
  };

  const persistCustomTags = useCallback((next: string[]) => {
    setCustomTags(next);
    try {
      window.localStorage.setItem(CHAT_CUSTOM_TAGS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
    SupabaseService.saveAppConfig(CHAT_CUSTOM_TAGS_CONFIG_KEY, next).catch(err => {
      console.warn('Falha ao salvar tags personalizadas:', err);
    });
  }, []);

  const handleToggleConversationTag = async (tagLabel: string) => {
    if (!selectedConv || updatingTags) return;
    const targetKey = normalizeTagKey(tagLabel);
    const currentTags = selectedConv.tags || [];
    const exists = currentTags.some(t => normalizeTagKey(t) === targetKey);
    const nextTags = exists
      ? currentTags.filter(t => normalizeTagKey(t) !== targetKey)
      : [...currentTags, tagLabel];

    const previousConv = selectedConv;
    onConversationUpdated?.({ ...selectedConv, tags: nextTags });
    setUpdatingTags(true);
    try {
      const saved = await SupabaseService.updateWhatsAppConversationTags(
        selectedConv.id,
        nextTags
      );
      if (saved) {
        onConversationUpdated?.(saved);
      }
    } catch (err: any) {
      onConversationUpdated?.(previousConv);
      setFeedback({
        type: 'err',
        text: err?.message || 'Falha ao atualizar tags do contato.',
      });
    } finally {
      setUpdatingTags(false);
    }
  };

  const handleCreateAndAssignCustomTag = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const cleaned = newTagInput.replace(/\s+/g, ' ').trim().slice(0, 40);
    if (!cleaned || !selectedConv || updatingTags) return;

    const targetKey = normalizeTagKey(cleaned);
    const existingCanonical = availableTags.find(t => normalizeTagKey(t) === targetKey);
    const finalLabel = existingCanonical || cleaned;

    if (!existingCanonical && !isDefaultChatTag(finalLabel)) {
      const nextCatalog = [...customTags, finalLabel];
      persistCustomTags(nextCatalog);
    }
    setNewTagInput('');

    const alreadyAssigned = (selectedConv.tags || []).some(
      t => normalizeTagKey(t) === targetKey
    );
    if (!alreadyAssigned) {
      await handleToggleConversationTag(finalLabel);
    }
  };

  const handleRemoveCustomTagFromCatalog = (tagLabel: string) => {
    if (isDefaultChatTag(tagLabel)) return;
    const targetKey = normalizeTagKey(tagLabel);
    const nextCatalog = customTags.filter(t => normalizeTagKey(t) !== targetKey);
    persistCustomTags(nextCatalog);
  };

  const handleCreateOpportunity = async () => {
    if (!selectedConv || !onCreateLeadFromChat || creatingLead) return;
    const cust = resolveCustomer(selectedConv);
    const defaultUnitId =
      selectedConv.unidadeId ||
      selectedTopBarUnitId ||
      whatsappConfig.defaultUnitId ||
      userProfile.unidadePadraoId ||
      allowedUnits[0]?.id ||
      units[0]?.id ||
      '';
    if (!defaultUnitId) {
      setFeedback({ type: 'err', text: 'Nenhuma unidade disponível para criar a oportunidade.' });
      return;
    }
    setCreatingLead(true);
    try {
      const displayName = cust?.nome || selectedConv.contatoNome || formatPhoneBR(selectedConv.clienteTelefone) || 'Contato WhatsApp';
      const nowIso = new Date().toISOString();
      await onCreateLeadFromChat({
        id: `lead-chat-${Date.now()}`,
        clienteId: cust?.id,
        unidadeId: defaultUnitId,
        titulo: `Atendimento WhatsApp — ${displayName}`,
        clienteNome: displayName,
        clienteTelefone: selectedConv.clienteTelefone,
        origem: 'WHATSAPP',
        etapa: FIXED_STAGE_NEW,
        valorEstimado: 0,
        temperatura: 'MORNO',
        ultimoContatoEm: nowIso,
        responsavelNome: userProfile.nome || 'Equipe',
        observacoes: 'Criado a partir do Chat WhatsApp',
        createdAt: nowIso,
      });
      setFeedback({ type: 'ok', text: 'Oportunidade adicionada ao Funil de Vendas!' });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Não foi possível criar a oportunidade.' });
    } finally {
      setCreatingLead(false);
    }
  };

  const handleOpenRegisterCustomer = (conv: WhatsAppConversation) => {
    onRegisterCustomerFromChat?.({
      nome: conv.contatoNome || '',
      telefone: conv.clienteTelefone,
      observacoes: 'Cadastrado a partir do Chat WhatsApp',
    });
  };

  const getDefaultRecentOrderMsgIds = useCallback((): string[] => {
    const allInboundTextMsgs = messages.filter(
      m => m.direcao === 'INBOUND' && m.tipo === 'text' && Boolean(m.conteudo?.trim())
    );
    const cutoff24h = Date.now() - 24 * 60 * 60 * 1000;
    const recent24h = allInboundTextMsgs.filter(m => {
      const ts = new Date(m.createdAt).getTime();
      return !Number.isNaN(ts) && ts >= cutoff24h;
    });
    const chosen = recent24h.length > 0 ? recent24h.slice(-8) : allInboundTextMsgs.slice(-5);
    return chosen.map(m => m.id);
  }, [messages]);

  const handleStartOrderSelection = () => {
    if (!selectedConv || !onImportParsedOrder || parsingOrder) return;
    const selectableTextMsgs = messages.filter(
      m => m.tipo === 'text' && Boolean(m.conteudo?.trim())
    );
    if (selectableTextMsgs.length === 0) {
      setFeedback({
        type: 'err',
        text: 'Nenhuma mensagem de texto nesta conversa para importar pedido.',
      });
      return;
    }
    setSelectedOrderMsgIds(getDefaultRecentOrderMsgIds());
    setIsSelectingOrderMsgs(true);
  };

  const toggleOrderMsgSelection = (msgId: string) => {
    setSelectedOrderMsgIds(prev =>
      prev.includes(msgId) ? prev.filter(id => id !== msgId) : [...prev, msgId]
    );
  };

  const handleConfirmImportSelectedMessages = async () => {
    if (selectedOrderMsgIds.length === 0 || parsingOrder) return;
    const selectedSet = new Set(selectedOrderMsgIds);
    const combinedText = messages
      .filter(m => selectedSet.has(m.id) && m.tipo === 'text' && Boolean(m.conteudo?.trim()))
      .map(m => m.conteudo!.trim())
      .join('\n')
      .trim();
    if (!combinedText) {
      setFeedback({ type: 'err', text: 'Selecione ao menos uma mensagem com texto.' });
      return;
    }
    await handleImportOrder(combinedText);
    setIsSelectingOrderMsgs(false);
    setSelectedOrderMsgIds([]);
  };

  const handleImportOrder = async (singleMessageText?: string) => {
    if (!selectedConv || !onImportParsedOrder || parsingOrder) return;
    const cust = resolveCustomer(selectedConv);
    let inboundTexts: string[];
    if (singleMessageText) {
      inboundTexts = [singleMessageText];
    } else {
      const allInboundTextMsgs = messages.filter(
        m => m.direcao === 'INBOUND' && m.tipo === 'text' && Boolean(m.conteudo?.trim())
      );
      const cutoff24h = Date.now() - 24 * 60 * 60 * 1000;
      const recent24h = allInboundTextMsgs.filter(m => {
        const ts = new Date(m.createdAt).getTime();
        return !Number.isNaN(ts) && ts >= cutoff24h;
      });
      const chosen = recent24h.length > 0 ? recent24h.slice(-8) : allInboundTextMsgs.slice(-5);
      inboundTexts = chosen.map(m => m.conteudo!.trim());
    }

    const rawText = inboundTexts.join('\n').trim();
    if (!rawText) {
      setFeedback({ type: 'err', text: 'Nenhuma mensagem de texto do cliente encontrada para importar pedido.' });
      return;
    }

    setParsingOrder(true);
    try {
      const parsed = await WhatsAppParserService.parseMessage(rawText, products, units);
      const enriched: ParsedWhatsAppOrder = {
        ...parsed,
        clienteNome:
          parsed.clienteNome && parsed.clienteNome !== 'Cliente WhatsApp'
            ? parsed.clienteNome
            : cust?.nome || selectedConv.contatoNome || 'Cliente WhatsApp',
        clienteTelefone: parsed.clienteTelefone || selectedConv.clienteTelefone,
        enderecoEntrega: parsed.enderecoEntrega?.trim() || cust?.endereco?.trim() || '',
        unidadeSugeridaId: parsed.unidadeSugeridaId || selectedConv.unidadeId || whatsappConfig.defaultUnitId || undefined,
      };
      onImportParsedOrder(enriched);
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Falha ao interpretar mensagem como pedido.' });
    } finally {
      setParsingOrder(false);
    }
  };

  const handleSendFreeText = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedConv || sending || uploadingMedia || sendLockRef.current) return;
    const text = draftText.trim();
    const activeAttachment =
      pendingAttachment && pendingAttachment.conversaId === selectedConv.id
        ? pendingAttachment
        : null;
    if (!text && !activeAttachment) return;

    const cust = resolveCustomer(selectedConv);
    sendLockRef.current = true;
    setSending(true);
    try {
      if (activeAttachment) {
        const res = await SupabaseService.invokeWhatsAppSend({
          action: 'send_media',
          phone: selectedConv.clienteTelefone,
          unidadeId: selectedConv.unidadeId || whatsappConfig.defaultUnitId || null,
          conversaId: selectedConv.id,
          storagePath: activeAttachment.storagePath,
          mediaType: activeAttachment.mediaType,
          fileName: activeAttachment.fileName,
          mimeType: activeAttachment.mimeType,
          caption: text || undefined,
        });
        if (!res.ok) {
          setFeedback({
            type: 'err',
            text:
              res.code === 'WINDOW_EXPIRED'
                ? 'Janela 24h encerrada. Envie um Modelo Meta aprovado.'
                : res.message || 'Falha ao enviar mídia via Meta.',
          });
          return;
        }
        clearPendingAttachment();
        setDraftText('');
        if (selectedConv.naoLidasCount > 0) {
          onConversationUpdated?.({
            ...selectedConv,
            naoLidasCount: 0,
            ultimaLeituraOperadorEm: new Date().toISOString(),
          });
          void SupabaseService.markWhatsAppConversationRead(selectedConv.id);
        }
        await loadMessagesForConversation(selectedConv.id, true);
        await onRefreshConversations?.();
        void autoClaimIfUnassigned(selectedConv);
        setFeedback({ type: 'ok', text: 'Mídia enviada via WhatsApp Cloud API!' });
        return;
      }

      const res = await dispatchCrmMessageAsync({
        phone: selectedConv.clienteTelefone,
        message: text,
        mode: whatsappConfig.transportMode,
        unidadeId: selectedConv.unidadeId || whatsappConfig.defaultUnitId || null,
        clienteId: cust?.id || null,
        conversaId: selectedConv.id,
        preferFreeText: true,
      });

      if (!res.ok) {
        setFeedback({
          type: 'err',
          text:
            res.code === 'WINDOW_EXPIRED'
              ? 'Janela 24h encerrada. Envie um Modelo Meta aprovado.'
              : res.message || 'Falha ao enviar mensagem.',
        });
        return;
      }

      setDraftText('');
      if (res.mode === 'MANUAL_WA_ME') {
        setFeedback({ type: 'ok', text: 'WhatsApp aberto em Modo Manual (wa.me).' });
      } else {
        if (selectedConv.naoLidasCount > 0) {
          onConversationUpdated?.({
            ...selectedConv,
            naoLidasCount: 0,
            ultimaLeituraOperadorEm: new Date().toISOString(),
          });
          void SupabaseService.markWhatsAppConversationRead(selectedConv.id);
        }
        await loadMessagesForConversation(selectedConv.id, true);
        await onRefreshConversations?.();
        void autoClaimIfUnassigned(selectedConv);
      }
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao enviar mensagem.' });
    } finally {
      sendLockRef.current = false;
      setSending(false);
    }
  };

  const handleStageMediaUpload = async (file?: File | null) => {
    if (!file || !selectedConv || uploadingMedia || sending) return;
    if (whatsappConfig.transportMode !== 'CLOUD_API') {
      setFeedback({ type: 'err', text: 'Envio direto de mídia exige o modo API Oficial Meta ativo.' });
      return;
    }
    setUploadingMedia(true);
    try {
      const uploaded = await SupabaseService.uploadWhatsAppMedia(selectedConv.id, file);
      const previewUrl = uploaded.mediaType === 'image' ? URL.createObjectURL(file) : null;
      setPendingAttachment(prev => {
        if (prev?.previewUrl) {
          try {
            URL.revokeObjectURL(prev.previewUrl);
          } catch {
            // ignore revoke errors
          }
        }
        return {
          conversaId: selectedConv.id,
          storagePath: uploaded.storagePath,
          mediaType: uploaded.mediaType,
          fileName: uploaded.fileName,
          mimeType: uploaded.mimeType,
          previewUrl,
        };
      });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao carregar anexo.' });
    } finally {
      setUploadingMedia(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const loadApprovedMetaTemplates = useCallback(async () => {
    if (whatsappConfig.transportMode !== 'CLOUD_API') return;
    setLoadingMetaTemplates(true);
    setMetaTemplatesSyncError(null);
    try {
      const res = await SupabaseService.syncMetaTemplates();
      if (!res.ok) {
        setMetaTemplatesSyncError(res.message || 'Falha ao consultar modelos aprovados da Meta.');
        return;
      }
      const approved = (res.templates || [])
        .filter(t => String(t.status || '').toUpperCase() === 'APPROVED')
        .sort((a, b) => {
          const catA = a.category === 'UTILITY' ? 0 : a.category === 'MARKETING' ? 1 : 2;
          const catB = b.category === 'UTILITY' ? 0 : b.category === 'MARKETING' ? 1 : 2;
          if (catA !== catB) return catA - catB;
          return a.name.localeCompare(b.name, 'pt-BR');
        });
      setSyncedMetaTemplates(approved);
      setMetaTemplatesLoadedOnce(true);
    } catch (err: any) {
      setMetaTemplatesSyncError(err?.message || 'Erro ao sincronizar modelos Meta.');
    } finally {
      setLoadingMetaTemplates(false);
    }
  }, [whatsappConfig.transportMode]);

  useEffect(() => {
    if (
      isOpen &&
      whatsappConfig.transportMode === 'CLOUD_API' &&
      !metaTemplatesLoadedOnce &&
      !loadingMetaTemplates
    ) {
      void loadApprovedMetaTemplates();
    }
  }, [
    isOpen,
    whatsappConfig.transportMode,
    metaTemplatesLoadedOnce,
    loadingMetaTemplates,
    loadApprovedMetaTemplates,
  ]);

  const TRIGGER_FRIENDLY_LABELS: Record<string, string> = {
    pre_entrega: 'Pré-entrega',
    pos_entrega: 'Pós-entrega',
    aniversario: 'Aniversário',
    reativacao: 'Reativação',
    prospeccao_inicial: 'Prospecção',
  };

  const TOKEN_PARAM_LABELS: Record<string, string> = {
    primeiro_nome: 'Primeiro nome',
    cliente: 'Nome do cliente',
    ultimo_produto: 'Último produto',
    data_entrega: 'Data de entrega',
    unidade: 'Unidade',
    endereco_unidade: 'Endereço da unidade',
    link_cardapio: 'Link do cardápio',
    data_especial: 'Data especial',
    qtd_pedidos: 'Qtd. pedidos',
    total_gasto: 'Total gasto',
  };

  const availableApprovedTemplates = useMemo(() => {
    const configByName = new Map<string, { triggerKey: string; mapping: MetaTemplateMapping }>();
    for (const [k, m] of Object.entries(whatsappConfig.metaTemplates || {})) {
      if (m?.name) configByName.set(m.name, { triggerKey: k, mapping: m });
    }
    return syncedMetaTemplates.map(tpl => {
      const matched = configByName.get(tpl.name);
      const triggerLabel = matched ? TRIGGER_FRIENDLY_LABELS[matched.triggerKey] : undefined;
      return {
        key: `${tpl.name}::${tpl.language}`,
        name: tpl.name,
        language: tpl.language || 'pt_BR',
        category: (tpl.category || 'UTILITY').toUpperCase() as MetaTemplateCategory,
        bodyText: tpl.bodyText || '',
        headerFormat: tpl.headerFormat || null,
        headerText: tpl.headerText || null,
        footerText: tpl.footerText || null,
        paramCount: tpl.paramCount ?? 0,
        exampleParams: tpl.exampleParams || [],
        friendlyLabel: triggerLabel ? `${triggerLabel} (${tpl.name})` : tpl.name,
        paramTokens: matched?.mapping.params || [],
      };
    });
  }, [syncedMetaTemplates, whatsappConfig.metaTemplates]);

  const activeApprovedTemplate = useMemo(
    () =>
      availableApprovedTemplates.find(t => t.key === selectedTemplateKey) ||
      availableApprovedTemplates[0] ||
      null,
    [availableApprovedTemplates, selectedTemplateKey]
  );

  useEffect(() => {
    if (
      activeApprovedTemplate &&
      activeApprovedTemplate.key !== selectedTemplateKey &&
      availableApprovedTemplates.length > 0
    ) {
      setSelectedTemplateKey(activeApprovedTemplate.key);
    }
  }, [activeApprovedTemplate, selectedTemplateKey, availableApprovedTemplates.length]);

  useEffect(() => {
    if (!activeApprovedTemplate || !selectedConv) {
      setTemplateParamValues([]);
      return;
    }
    const count = activeApprovedTemplate.paramCount || 0;
    if (count === 0) {
      setTemplateParamValues([]);
      return;
    }
    const cust = resolveCustomer(selectedConv);
    const fullName = (cust?.nome || selectedConv.contatoNome || 'Cliente').trim();
    const firstName = fullName.split(/\s+/)[0] || 'Cliente';
    const unitObj = (selectedConv.unidadeId && unitById.get(selectedConv.unidadeId)) || units[0];
    const linkCardapio = buildTrackedCardapioUrl(
      activeApprovedTemplate.name.toUpperCase(),
      unitObj?.codigo
    );
    const tokenValues: Record<string, string> = {
      primeiro_nome: firstName,
      cliente: fullName,
      ultimo_produto: 'Caramelos Beju',
      data_entrega: 'a combinar',
      unidade: unitObj?.nome || 'Beju Caramelos',
      endereco_unidade: unitObj?.endereco || '',
      link_cardapio: linkCardapio,
      data_especial: 'Sua data especial',
      qtd_pedidos: '1',
      total_gasto: 'R$ 0,00',
    };

    const nextVals: string[] = [];
    for (let i = 0; i < count; i += 1) {
      const token = activeApprovedTemplate.paramTokens[i];
      if (token && tokenValues[token] !== undefined) {
        nextVals.push(tokenValues[token]);
      } else if (i === 0) {
        nextVals.push(firstName);
      } else {
        nextVals.push(activeApprovedTemplate.exampleParams[i] || '');
      }
    }
    setTemplateParamValues(nextVals);
  }, [activeApprovedTemplate?.key, selectedConv?.id, resolveCustomer, unitById, units]);

  const renderedMetaPreview = useMemo(() => {
    if (!activeApprovedTemplate) {
      return { header: null as string | null, body: '', footer: null as string | null, fullText: '' };
    }
    const rawBody = activeApprovedTemplate.bodyText || '';
    const filledBody = rawBody
      ? rawBody.replace(/\{\{(\d+)\}\}/g, (_m, numStr) => {
          const idx = Number(numStr) - 1;
          const val = idx >= 0 ? (templateParamValues[idx] || '').trim() : '';
          return val || `{{${numStr}}}`;
        })
      : `[Modelo ${activeApprovedTemplate.name}]`;

    const parts = [
      activeApprovedTemplate.headerText?.trim() || '',
      filledBody.trim(),
      activeApprovedTemplate.footerText?.trim() || '',
    ].filter(Boolean);

    return {
      header: activeApprovedTemplate.headerText?.trim() || null,
      body: filledBody.trim(),
      footer: activeApprovedTemplate.footerText?.trim() || null,
      fullText: parts.join('\n\n') || `[Modelo ${activeApprovedTemplate.name}]`,
    };
  }, [activeApprovedTemplate, templateParamValues]);

  const handleSendTemplate = async () => {
    if (!selectedConv || !activeApprovedTemplate || sending || sendLockRef.current) return;
    if (whatsappConfig.transportMode !== 'CLOUD_API') {
      setFeedback({ type: 'err', text: 'Envio de Modelos Meta exige o modo API Oficial Meta ativo.' });
      return;
    }
    const cust = resolveCustomer(selectedConv);
    const isOptOut = Boolean(cust && cust.aceitaCampanhasWhatsapp === false);
    if (isOptOut && activeApprovedTemplate.category === 'MARKETING') {
      setFeedback({ type: 'err', text: 'Cliente com Opt-out LGPD: modelos MARKETING estão bloqueados.' });
      return;
    }
    const requiredParams = templateParamValues.slice(0, activeApprovedTemplate.paramCount);
    if (activeApprovedTemplate.paramCount > 0 && requiredParams.some(v => !v.trim())) {
      setFeedback({ type: 'err', text: 'Preencha todas as variáveis ({{1}}, {{2}}...) do modelo antes de enviar.' });
      return;
    }

    sendLockRef.current = true;
    setSending(true);
    try {
      const res = await dispatchCrmMessageAsync({
        phone: selectedConv.clienteTelefone,
        message: renderedMetaPreview.fullText,
        mode: 'CLOUD_API',
        unidadeId: selectedConv.unidadeId || whatsappConfig.defaultUnitId || null,
        clienteId: cust?.id || null,
        conversaId: selectedConv.id,
        templateName: activeApprovedTemplate.name,
        templateLanguage: activeApprovedTemplate.language || 'pt_BR',
        templateCategory: activeApprovedTemplate.category,
        templateParams: requiredParams,
      });
      if (!res.ok) {
        if (res.code === 'MARKETING_LIMIT_REACHED') {
          setFeedback({
            type: 'err',
            text: `Teto mensal de MARKETING atingido (${res.used ?? ''}/${res.limit ?? whatsappConfig.monthlyMarketingLimit}). Janela 24h e UTILITY seguem liberados.`,
          });
        } else if (res.code === 'LGPD_OPTOUT') {
          setFeedback({ type: 'err', text: 'Bloqueado por LGPD Opt-Out do cliente.' });
        } else {
          setFeedback({ type: 'err', text: res.message || 'Falha ao enviar modelo Meta.' });
        }
        return;
      }
      if (selectedConv.naoLidasCount > 0) {
        onConversationUpdated?.({
          ...selectedConv,
          naoLidasCount: 0,
          ultimaLeituraOperadorEm: new Date().toISOString(),
        });
        void SupabaseService.markWhatsAppConversationRead(selectedConv.id);
      }
      await loadMessagesForConversation(selectedConv.id, true);
      await onRefreshConversations?.();
      void autoClaimIfUnassigned(selectedConv);
      setShowTemplateComposerOverride(false);
      setFeedback({ type: 'ok', text: `Modelo "${activeApprovedTemplate.name}" enviado com sucesso!` });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao enviar modelo Meta.' });
    } finally {
      sendLockRef.current = false;
      setSending(false);
    }
  };

  const renderDeliveryTick = (msg: WhatsAppMessage) => {
    if (msg.direcao !== 'OUTBOUND') return null;
    if (msg.statusEntrega === 'failed') {
      return (
        <span
          title={msg.erroDetalhe || 'Falha no envio'}
          className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-rose-600"
        >
          <AlertCircle className="w-3 h-3" />
          <span>Falhou</span>
        </span>
      );
    }
    if (msg.statusEntrega === 'read') {
      return (
        <span title="Lida" className="inline-flex">
          <CheckCheck className="w-3.5 h-3.5 text-sky-600 shrink-0" />
        </span>
      );
    }
    if (msg.statusEntrega === 'delivered') {
      return (
        <span title="Entregue" className="inline-flex">
          <CheckCheck className="w-3.5 h-3.5 text-slate-400 shrink-0" />
        </span>
      );
    }
    if (msg.statusEntrega === 'queued') {
      return (
        <span title="Na fila" className="inline-flex">
          <Clock className="w-3 h-3 text-slate-400 shrink-0" />
        </span>
      );
    }
    return (
      <span title="Enviada" className="inline-flex">
        <Check className="w-3.5 h-3.5 text-slate-400 shrink-0" />
      </span>
    );
  };

  const renderMessageBody = (msg: WhatsAppMessage) => {
    const signedUrl = msg.midiaUrl ? signedUrlByPath[msg.midiaUrl] : undefined;
    const mediaError = msg.metadata && typeof msg.metadata.media_error === 'string' ? msg.metadata.media_error : null;

    if (msg.tipo === 'audio') {
      return (
        <div className="space-y-1">
          {signedUrl ? (
            <audio controls preload="none" src={signedUrl} className="w-full max-w-[260px] h-9" />
          ) : (
            <div className="text-[11px] text-slate-500 italic">
              {mediaError ? `Áudio indisponível (${mediaError})` : 'Carregando áudio...'}
            </div>
          )}
        </div>
      );
    }

    if (msg.tipo === 'image') {
      return (
        <div className="space-y-1.5">
          {signedUrl ? (
            <button
              type="button"
              onClick={() => setLightboxMedia({ url: signedUrl, caption: msg.conteudo })}
              className="block rounded-lg overflow-hidden border border-slate-200 bg-white hover:opacity-95 cursor-pointer"
            >
              <img
                src={signedUrl}
                alt={msg.midiaNome || 'Imagem WhatsApp'}
                className="max-h-48 w-auto object-cover"
              />
            </button>
          ) : (
            <div className="h-20 px-4 rounded-lg border border-dashed border-slate-300 bg-white flex items-center justify-center gap-1.5 text-[11px] text-slate-500">
              <ImageIcon className="w-4 h-4" />
              <span>{mediaError ? `Imagem indisponível (${mediaError})` : 'Carregando imagem...'}</span>
            </div>
          )}
          {msg.conteudo && msg.conteudo !== 'Imagem recebida' && (
            <p className="text-xs text-slate-800 whitespace-pre-wrap break-words">{msg.conteudo}</p>
          )}
        </div>
      );
    }

    if (msg.tipo === 'document') {
      return (
        <div className="rounded-lg border border-slate-200 bg-white p-2.5 flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4 text-emerald-700" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-900 truncate max-w-[180px]">
                {msg.midiaNome || msg.conteudo || 'Documento PDF'}
              </p>
              <p className="text-[10px] text-slate-500">{msg.midiaMime || 'application/pdf'}</p>
            </div>
          </div>
          {signedUrl && (
            <a
              href={signedUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-300 bg-slate-50 hover:bg-slate-100 text-[11px] font-semibold text-slate-700 shrink-0"
            >
              <ExternalLink className="w-3 h-3" />
              <span>Abrir</span>
            </a>
          )}
        </div>
      );
    }

    return <p className="text-xs text-slate-800 leading-relaxed whitespace-pre-wrap break-words">{msg.conteudo || ''}</p>;
  };

  if (mode === 'drawer' && !isOpen) return null;

  const selectedCustomer = selectedConv ? resolveCustomer(selectedConv) : undefined;
  const selectedOptOut = Boolean(selectedCustomer && selectedCustomer.aceitaCampanhasWhatsapp === false);
  const selectedWindow = selectedConv
    ? formatWindowRemaining(selectedConv.janela24hExpiraEm, nowMs)
    : { active: false, label: '' };
  const selectedUnit = selectedConv?.unidadeId ? unitById.get(selectedConv.unidadeId) : undefined;
  const selectedOpenLead = selectedConv
    ? findOpenLeadForConv(selectedConv, selectedCustomer)
    : undefined;
  const isSelectedMine = selectedConv ? isConversationMine(selectedConv) : false;

  const { ref: threadHeaderRef, isCompact: isThreadHeaderCompact } =
    useCompactToolbar<HTMLDivElement>({
      minViewportWidth: 0,
      deps: [
        selectedConv?.id,
        selectedConv?.unidadeId,
        Boolean(selectedOpenLead),
        selectedConv?.atribuidoParaNome,
        isSelectedMine,
      ],
    });

  const tplBlockedByOptOut = Boolean(
    selectedOptOut && activeApprovedTemplate?.category === 'MARKETING'
  );
  const isTemplateComposerActive = !(
    (selectedWindow.active || whatsappConfig.transportMode === 'MANUAL_WA_ME') &&
    !showTemplateComposerOverride
  );

  const chatContent = (
    <div className="flex-1 min-h-0 min-w-0 w-full max-w-full flex flex-col bg-white border-2 border-emerald-500/80 rounded-2xl overflow-hidden shadow-md">
      {/* Chat Header (Drawer mode only) */}
      {mode === 'drawer' && (
        <div className="px-3.5 py-2.5 sm:px-5 bg-gradient-to-r from-emerald-50 via-teal-50/80 to-emerald-50/40 border-b-2 border-emerald-300 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-emerald-600 text-white shadow-xs ring-2 ring-emerald-200 shrink-0">
              <MessageCircle className="w-4 h-4" />
            </span>
            <h2 className="text-sm font-bold text-slate-900">Chat</h2>
          </div>

          <div className="flex flex-nowrap items-center gap-2 shrink-0">
            {onRefreshConversations && (
              <button
                type="button"
                disabled={refreshingConversations}
                onClick={() => void handleRefreshAll()}
                title="Atualizar conversas e mensagens"
                aria-label="Atualizar conversas e mensagens"
                className="h-9 w-9 rounded-lg border-2 border-emerald-300 bg-white hover:bg-emerald-50 inline-flex items-center justify-center text-emerald-700 cursor-pointer shrink-0 shadow-2xs disabled:opacity-60"
              >
                <RefreshCw className={`w-4 h-4 ${refreshingConversations ? 'animate-spin' : ''}`} />
              </button>
            )}

            {onClose && (
              <button
                type="button"
                onClick={onClose}
                title="Fechar Chat"
                aria-label="Fechar Chat"
                className="h-9 w-9 rounded-lg border-2 border-slate-300 bg-white hover:bg-slate-50 inline-flex items-center justify-center text-slate-600 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      )}

      {feedback && (
        <div
          className={`px-4 py-2 text-xs font-semibold border-b-2 flex items-center justify-between gap-2 shrink-0 ${
            feedback.type === 'ok'
              ? 'bg-emerald-100 text-emerald-950 border-emerald-300'
              : 'bg-rose-100 text-rose-950 border-rose-300'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} className="p-0.5 hover:opacity-75 cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Master-Detail Body */}
      <div
        ref={splitContainerRef}
        style={{ '--chat-master-w': `${masterWidthPct}%` } as React.CSSProperties}
        className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden"
      >
        {/* Master Pane */}
        <aside
          className={`w-full md:w-[var(--chat-master-w)] md:flex-none md:shrink-0 border-b-2 md:border-b-0 border-emerald-300 bg-slate-100/90 flex flex-col min-h-0 ${
            mobileShowDetail ? 'hidden md:flex' : 'flex'
          }`}
        >
          <div className="p-2.5 bg-emerald-100/60 border-b-2 border-emerald-200 space-y-2 shrink-0">
            <div className="flex items-center justify-between gap-2 px-0.5">
              <span className="text-[11px] font-extrabold uppercase tracking-wide text-emerald-950">
                Conversas Recentes ({filteredConversations.length})
              </span>
              <div className="flex flex-col items-end gap-1 shrink-0">
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full border leading-tight ${
                    whatsappConfig.transportMode === 'CLOUD_API'
                      ? 'bg-emerald-100 border-emerald-400 text-emerald-900'
                      : 'bg-amber-100 border-amber-400 text-amber-900'
                  }`}
                >
                  {whatsappConfig.transportMode === 'CLOUD_API' ? 'Realtime Ativo' : 'Modo Manual'}
                </span>
                <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded-full bg-white border border-emerald-300 text-emerald-800 leading-tight">
                  Coexistence
                </span>
              </div>
            </div>
            <SearchInput
              value={searchTerm}
              onChange={setSearchTerm}
              placeholder="Buscar nome, telefone ou operador..."
            />
            <div
              className="grid grid-cols-3 bg-white p-0.5 rounded-lg border border-emerald-300 text-[10px]"
              role="group"
              aria-label="Filtrar conversas por atendimento"
            >
              {([
                { id: 'ALL', label: `Todas (${assigneeCounts.total})` },
                { id: 'MINE', label: `Meus (${assigneeCounts.mine})` },
                { id: 'UNASSIGNED', label: `Sem resp. (${assigneeCounts.unassigned})` },
              ] as const).map(tab => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setAssigneeFilter(tab.id)}
                  className={`py-1 px-1 rounded-md font-bold transition-all cursor-pointer truncate ${
                    assigneeFilter === tab.id
                      ? 'bg-emerald-600 text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <div className="relative h-9 flex items-center bg-white border border-emerald-300 rounded-lg pl-7 pr-7 overflow-hidden">
              <Tag className="w-3.5 h-3.5 text-emerald-700 pointer-events-none absolute left-2 top-1/2 -translate-y-1/2" />
              <select
                value={tagFilter}
                onChange={e => setTagFilter(e.target.value)}
                aria-label="Filtrar conversas por tag"
                style={{
                  WebkitAppearance: 'none',
                  MozAppearance: 'none',
                  appearance: 'none',
                  backgroundImage: 'none',
                }}
                className="w-full appearance-none bg-transparent py-1 text-xs font-semibold text-slate-800 focus:outline-none cursor-pointer truncate"
              >
                <option value="TODAS">Todas as tags ({unitScopedConversations.length})</option>
                <option value="__NO_TAGS__">Sem tags ({tagCounts.noTags})</option>
                {availableTags.map(tag => (
                  <option key={tag} value={tag}>
                    {tag} ({tagCounts.counts.get(normalizeTagKey(tag)) || 0})
                  </option>
                ))}
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-emerald-700 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-2 space-y-1.5">
            {filteredConversations.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-600 space-y-2 bg-white rounded-xl border border-slate-300">
                <MessageCircle className="w-7 h-7 mx-auto text-emerald-500" />
                <p className="font-bold text-slate-800">Nenhuma conversa ainda</p>
                <p>
                  {whatsappConfig.transportMode === 'CLOUD_API'
                    ? 'As mensagens recebidas no WhatsApp das lojas aparecerão aqui em tempo real.'
                    : 'Ative a API Oficial Meta em Configurar CRM → Canal WhatsApp para receber mensagens aqui.'}
                </p>
                {canConfigCrm && onOpenWhatsAppConfig && (
                  <button
                    type="button"
                    onClick={onOpenWhatsAppConfig}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-400 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 font-bold cursor-pointer"
                  >
                    <Settings className="w-3.5 h-3.5" />
                    <span>Configurar Canal</span>
                  </button>
                )}
              </div>
            ) : (
              filteredConversations.map(conv => {
                const cust = resolveCustomer(conv);
                const unit = conv.unidadeId ? unitById.get(conv.unidadeId) : undefined;
                const displayName = cust?.nome || conv.contatoNome || formatPhoneBR(conv.clienteTelefone) || conv.clienteTelefone;
                const active = conv.id === selectedConv?.id;
                const isOptOut = Boolean(cust && cust.aceitaCampanhasWhatsapp === false);

                return (
                  <div
                    key={conv.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => void handleSelectConversation(conv)}
                    onKeyDown={e => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        void handleSelectConversation(conv);
                      }
                    }}
                    className={`w-full max-w-full min-w-0 text-left px-2.5 py-2 rounded-xl flex flex-wrap items-center gap-x-2 gap-y-1 transition-all cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                      active
                        ? 'bg-emerald-50 border-2 border-emerald-500 border-l-4 border-l-emerald-600 shadow-sm'
                        : 'bg-white border border-slate-300 hover:border-emerald-400 hover:bg-emerald-50/40 shadow-2xs'
                    }`}
                  >
                    <span className="text-xs font-bold text-slate-900 truncate">{displayName}</span>
                    <span className="text-[11px] font-mono text-slate-600 shrink-0">
                      {formatPhoneBR(conv.clienteTelefone) || conv.clienteTelefone}
                    </span>
                    {unit ? (
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded-full border font-bold shrink-0 ${getUnitBadgeClass(
                          unit.id
                        )}`}
                      >
                        {unit.nome}
                      </span>
                    ) : (
                      <span
                        title="Conversa sem unidade vinculada — visível em todas as unidades"
                        className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-rose-600 text-white border border-rose-700 font-extrabold uppercase tracking-wide shadow-xs ring-2 ring-rose-300/80 animate-pulse shrink-0"
                      >
                        <AlertTriangle className="w-3 h-3 shrink-0" />
                        <span>Sem unidade</span>
                      </span>
                    )}
                    {conv.atribuidoParaNome && (
                      <span className="text-[10px] text-sky-800 font-semibold shrink-0">
                        • {conv.atribuidoParaNome}
                      </span>
                    )}
                    {!cust && (
                      onRegisterCustomerFromChat ? (
                        <button
                          type="button"
                          onClick={e => {
                            e.stopPropagation();
                            handleOpenRegisterCustomer(conv);
                          }}
                          title="Clique para adicionar este contato à base de clientes"
                          aria-label="Cadastrar contato na base de clientes"
                          className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-full bg-amber-100 hover:bg-amber-200 border border-amber-400 text-amber-950 font-bold shrink-0 cursor-pointer transition-colors"
                        >
                          <UserPlus className="w-2.5 h-2.5 shrink-0" />
                          <span>Não cadastrado • Cadastrar</span>
                        </button>
                      ) : (
                        <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-100 border border-amber-400 text-amber-900 font-bold shrink-0">
                          Não cadastrado
                        </span>
                      )
                    )}
                    {isOptOut && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-rose-100 border border-rose-400 text-rose-900 font-bold shrink-0">
                        LGPD Opt-Out
                      </span>
                    )}
                    {(conv.tags || []).map(tag => (
                      <span
                        key={tag}
                        className={`inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded-full border font-semibold shrink-0 ${getChatTagColorClass(
                          tag
                        )}`}
                      >
                        <Tag className="w-2.5 h-2.5 shrink-0" />
                        <span>{tag}</span>
                      </span>
                    ))}
                    <span className="ml-auto flex items-center gap-1.5 shrink-0">
                      {conv.naoLidasCount > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-bold shadow-xs">
                          {conv.naoLidasCount}
                        </span>
                      )}
                      <span className="text-[11px] font-mono font-semibold text-slate-500">
                        {formatMessageTimeBR(conv.ultimaMensagemEm || conv.createdAt)}
                      </span>
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </aside>

        {/* Resizable Split Divider (Desktop) */}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Redimensionar largura da coluna Conversas Recentes"
          aria-valuemin={MIN_MASTER_PCT}
          aria-valuemax={MAX_MASTER_PCT}
          aria-valuenow={Math.round(masterWidthPct)}
          tabIndex={0}
          title="Arraste para redimensionar (duplo clique para restaurar)"
          onPointerDown={e => {
            e.preventDefault();
            setIsResizing(true);
          }}
          onDoubleClick={() => {
            setMasterWidthPct(DEFAULT_MASTER_PCT);
            try {
              window.localStorage.setItem(CHAT_SPLIT_STORAGE_KEY, String(DEFAULT_MASTER_PCT));
            } catch {
              // ignore storage errors
            }
          }}
          onKeyDown={e => {
            if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
            e.preventDefault();
            const delta = e.key === 'ArrowLeft' ? -2 : 2;
            const next = clampMasterPct(masterWidthPct + delta);
            setMasterWidthPct(next);
            try {
              window.localStorage.setItem(CHAT_SPLIT_STORAGE_KEY, String(next));
            } catch {
              // ignore storage errors
            }
          }}
          className={`hidden md:flex items-center justify-center w-2 shrink-0 cursor-col-resize select-none transition-colors group focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
            isResizing ? 'bg-emerald-500' : 'bg-emerald-200/80 hover:bg-emerald-400'
          }`}
        >
          <span
            className={`w-1 h-10 rounded-full transition-colors ${
              isResizing ? 'bg-white' : 'bg-emerald-600/60 group-hover:bg-white'
            }`}
          />
        </div>

        {/* Detail Pane */}
        <div
          style={{ containerType: 'size' }}
          className={`flex-1 flex flex-col bg-[#eef4f1] min-w-0 min-h-0 overflow-hidden ${
            mobileShowDetail ? 'flex' : 'hidden md:flex'
          }`}
        >
          {!selectedConv ? (
            <div className="flex-1 flex flex-col items-center justify-center p-6 text-center text-slate-500 space-y-2 bg-white">
              <MessageCircle className="w-10 h-10 text-emerald-400" />
              <p className="text-xs font-semibold text-slate-700">
                Selecione uma conversa à esquerda para visualizar o histórico e responder.
              </p>
            </div>
          ) : (
            <>
              {/* Thread Header */}
              <div
                ref={threadHeaderRef}
                data-toolbar-compact={isThreadHeaderCompact ? 'true' : 'false'}
                className="px-3 sm:px-4 py-3 border-b-2 border-slate-300 bg-gradient-to-r from-slate-50 via-sky-50/70 to-indigo-50/40 flex flex-wrap items-center justify-between gap-2 shrink-0"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <button
                    type="button"
                    onClick={() => setMobileShowDetail(false)}
                    className="md:hidden h-8 px-2.5 rounded-lg border-2 border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-800 inline-flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Voltar</span>
                  </button>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
                    <span className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                      {selectedCustomer?.nome || selectedConv.contatoNome || formatPhoneBR(selectedConv.clienteTelefone)}
                    </span>
                    <span className="text-[11px] text-slate-600 font-mono shrink-0">
                      {formatPhoneBR(selectedConv.clienteTelefone) || selectedConv.clienteTelefone}
                    </span>
                    {(() => {
                      const selectableUnits =
                        selectedUnit && !allowedUnits.some(u => u.id === selectedUnit.id)
                          ? [selectedUnit, ...allowedUnits]
                          : allowedUnits;
                      return (
                        <div
                          className={`relative inline-flex items-center rounded-full border h-6 pl-2 pr-5 shrink-0 transition-colors ${
                            selectedUnit
                              ? `${getUnitBadgeClass(selectedUnit.id)} font-bold text-[11px]`
                              : 'bg-rose-600 text-white border-rose-700 font-extrabold uppercase tracking-wide text-[11px] shadow-xs ring-2 ring-rose-300/80'
                          }`}
                        >
                          {!selectedUnit && <AlertTriangle className="w-3 h-3 shrink-0 mr-1" />}
                          <select
                            value={selectedUnit ? selectedUnit.id : ''}
                            disabled={updatingUnit}
                            onChange={e => void handleChangeConversationUnit(e.target.value)}
                            aria-label="Alterar unidade da conversa"
                            title={
                              selectedUnit
                                ? 'Clique para alterar a unidade desta conversa'
                                : 'Conversa sem unidade vinculada — clique para atribuir uma unidade'
                            }
                            style={{
                              WebkitAppearance: 'none',
                              MozAppearance: 'none',
                              appearance: 'none',
                              backgroundImage: 'none',
                            }}
                            className="appearance-none bg-transparent py-0 pr-1 text-[11px] leading-tight focus:outline-none cursor-pointer disabled:cursor-wait"
                          >
                            <option value="" className="bg-white text-slate-900 font-medium normal-case">
                              Sem unidade
                            </option>
                            {selectableUnits.map(u => (
                              <option
                                key={u.id}
                                value={u.id}
                                className="bg-white text-slate-900 font-medium normal-case"
                              >
                                {u.nome}
                              </option>
                            ))}
                          </select>
                          {updatingUnit ? (
                            <Loader2 className="w-3 h-3 animate-spin pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2" />
                          ) : (
                            <ChevronDown className="w-3 h-3 opacity-80 pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2" />
                          )}
                        </div>
                      );
                    })()}
                    {selectedConv.atribuidoParaNome && (
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-sky-100 border border-sky-300 text-sky-900 font-medium shrink-0">
                        Em atendimento: <strong>{selectedConv.atribuidoParaNome}</strong>
                      </span>
                    )}
                  </div>
                </div>

                <div data-toolbar-group className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={claiming}
                    onClick={() => void handleToggleClaimConversation()}
                    title={
                      isSelectedMine
                        ? 'Liberar atendimento'
                        : selectedConv.atribuidoParaNome || selectedConv.atribuidoParaEmail
                        ? `Transferir atendimento de ${selectedConv.atribuidoParaNome || selectedConv.atribuidoParaEmail}`
                        : 'Assumir atendimento'
                    }
                    aria-label={isSelectedMine ? 'Liberar atendimento' : 'Assumir atendimento'}
                    className={`toolbar-btn h-8 px-2.5 rounded-lg border-2 text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50 transition-colors ${
                      isSelectedMine
                        ? 'border-sky-400 bg-sky-50 text-sky-900 hover:border-rose-400 hover:bg-rose-50 hover:text-rose-800'
                        : 'border-slate-300 bg-white hover:border-sky-400 hover:bg-sky-50 text-slate-800'
                    }`}
                  >
                    {claiming ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                    ) : isSelectedMine ? (
                      <UserMinus className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <UserCheck className="w-3.5 h-3.5 text-sky-700 shrink-0" />
                    )}
                    <span className="toolbar-btn-label">
                      {isSelectedMine ? 'Liberar atendimento' : 'Assumir atendimento'}
                    </span>
                  </button>

                  {!selectedOpenLead ? (
                    <button
                      type="button"
                      disabled={creatingLead || !onCreateLeadFromChat}
                      onClick={() => void handleCreateOpportunity()}
                      title="Criar oportunidade no Funil"
                      aria-label="Criar oportunidade no Funil"
                      className="toolbar-btn h-8 px-2.5 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50 shadow-xs"
                    >
                      {creatingLead ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> : <Plus className="w-3.5 h-3.5 shrink-0" />}
                      <span className="toolbar-btn-label">Oportunidade</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onOpenLeadInFunnel?.(selectedOpenLead)}
                      title="Abrir oportunidade no Funil de Vendas"
                      aria-label="Abrir oportunidade no Funil de Vendas"
                      className="toolbar-btn h-8 px-2.5 rounded-lg border-2 border-emerald-400 bg-emerald-100 hover:bg-emerald-200/80 text-xs font-bold text-emerald-900 inline-flex items-center justify-center gap-1 cursor-pointer transition-colors"
                    >
                      <Check className="w-3.5 h-3.5 shrink-0" />
                      <span className="toolbar-btn-label">Oportunidade</span>
                    </button>
                  )}

                  {onImportParsedOrder && (
                    <button
                      type="button"
                      disabled={parsingOrder}
                      onClick={() => {
                        if (isSelectingOrderMsgs) {
                          setIsSelectingOrderMsgs(false);
                          setSelectedOrderMsgIds([]);
                        } else {
                          handleStartOrderSelection();
                        }
                      }}
                      title={
                        isSelectingOrderMsgs
                          ? 'Cancelar seleção de mensagens'
                          : 'Escolher mensagens do chat para importar pedido'
                      }
                      aria-label="Importar Pedido"
                      className={`toolbar-btn h-8 px-2.5 rounded-lg border-2 text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50 shadow-2xs transition-colors ${
                        isSelectingOrderMsgs
                          ? 'border-emerald-600 bg-emerald-600 text-white'
                          : 'border-emerald-500 bg-emerald-50 hover:bg-emerald-100 text-emerald-900'
                      }`}
                    >
                      {parsingOrder ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                      ) : (
                        <ShoppingBag
                          className={`w-3.5 h-3.5 shrink-0 ${
                            isSelectingOrderMsgs ? 'text-white' : 'text-emerald-700'
                          }`}
                        />
                      )}
                      <span className="toolbar-btn-label">
                        {isSelectingOrderMsgs ? 'Selecionando...' : 'Importar Pedido'}
                      </span>
                    </button>
                  )}
                </div>
              </div>

              {/* Contact Tags Strip */}
              <div className="px-3 sm:px-4 py-1.5 border-b border-slate-200 bg-white/95 flex flex-wrap items-center gap-1.5 shrink-0">
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 shrink-0">
                  <Tag className="w-3.5 h-3.5" />
                  <span>Tags:</span>
                </span>
                {(selectedConv.tags || []).map(tag => (
                  <span
                    key={tag}
                    className={`inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full border font-semibold shrink-0 ${getChatTagColorClass(
                      tag
                    )}`}
                  >
                    <span>{tag}</span>
                    <button
                      type="button"
                      disabled={updatingTags}
                      onClick={() => void handleToggleConversationTag(tag)}
                      title={`Remover tag ${tag}`}
                      aria-label={`Remover tag ${tag}`}
                      className="rounded-full hover:bg-black/10 p-0.5 cursor-pointer disabled:opacity-50"
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  </span>
                ))}
                <div ref={tagPickerRef} className="relative">
                  <button
                    type="button"
                    disabled={updatingTags}
                    onClick={() => setIsTagPickerOpen(prev => !prev)}
                    aria-expanded={isTagPickerOpen}
                    aria-label="Gerenciar tags do contato"
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-dashed border-slate-300 hover:border-emerald-400 hover:bg-emerald-50 text-slate-700 text-[11px] font-semibold cursor-pointer disabled:opacity-50 transition-colors"
                  >
                    {updatingTags ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Plus className="w-3 h-3" />
                    )}
                    <span>Tag</span>
                  </button>

                  {isTagPickerOpen && (
                    <div className="absolute left-0 top-full mt-1.5 z-30 w-64 sm:w-72 max-w-[calc(100vw-2rem)] bg-white rounded-xl border border-slate-300 shadow-xl p-2.5 space-y-2">
                      <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-100">
                        <span className="text-xs font-bold text-slate-800">Tags do contato</span>
                        <button
                          type="button"
                          onClick={() => setIsTagPickerOpen(false)}
                          aria-label="Fechar seletor de tags"
                          className="p-0.5 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="max-h-48 overflow-y-auto space-y-1 pr-0.5">
                        {availableTags.map(tag => {
                          const assigned = (selectedConv.tags || []).some(
                            t => normalizeTagKey(t) === normalizeTagKey(tag)
                          );
                          const isCustom = !isDefaultChatTag(tag);
                          return (
                            <div key={tag} className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={updatingTags}
                                onClick={() => void handleToggleConversationTag(tag)}
                                className={`flex-1 min-w-0 flex items-center justify-between gap-2 px-2 py-1 rounded-lg border text-left text-[11px] font-semibold cursor-pointer transition-colors ${
                                  assigned
                                    ? `${getChatTagColorClass(tag)} ring-1 ring-inset ring-black/10`
                                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                                }`}
                              >
                                <span className="truncate">{tag}</span>
                                {assigned && <Check className="w-3.5 h-3.5 shrink-0" />}
                              </button>
                              {isCustom && !assigned && (
                                <button
                                  type="button"
                                  onClick={() => handleRemoveCustomTagFromCatalog(tag)}
                                  title={`Excluir "${tag}" das sugestões`}
                                  aria-label={`Excluir "${tag}" das sugestões`}
                                  className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer shrink-0"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      <div className="flex items-center gap-1.5 pt-2 border-t border-slate-100">
                        <input
                          type="text"
                          maxLength={40}
                          value={newTagInput}
                          onChange={e => setNewTagInput(e.target.value)}
                          onKeyDown={e => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              void handleCreateAndAssignCustomTag();
                            }
                          }}
                          placeholder="Criar nova tag..."
                          className="flex-1 min-w-0 h-8 px-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-500"
                        />
                        <button
                          type="button"
                          disabled={!newTagInput.trim() || updatingTags}
                          onClick={() => void handleCreateAndAssignCustomTag()}
                          className="h-8 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Criar</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Banners */}
              <div className="px-3 sm:px-4 py-2.5 bg-white border-b-2 border-slate-200 space-y-2 shrink-0">
                {selectedWindow.active ? (
                  <div className="rounded-lg border border-emerald-400 border-l-4 border-l-emerald-600 bg-emerald-100/80 px-3 py-1.5 text-xs flex flex-wrap items-center justify-between gap-2">
                    <span className="text-emerald-950 font-bold">
                      Janela 24h ativa • {selectedWindow.label}
                    </span>
                    <span className="text-emerald-900 font-medium text-[11px]">Texto e mídias sem tarifa</span>
                  </div>
                ) : (
                  <div className="rounded-lg border border-amber-400 border-l-4 border-l-amber-600 bg-amber-100/80 px-3 py-1.5 text-xs flex flex-wrap items-center justify-between gap-2">
                    <span className="text-amber-950 font-bold flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                      <span>Janela 24h encerrada — envie um Modelo Meta aprovado</span>
                    </span>
                  </div>
                )}

                {!selectedCustomer && (
                  <div className="rounded-lg border border-orange-400 border-l-4 border-l-orange-500 bg-orange-100/75 px-3 py-1.5 text-xs text-orange-950 flex flex-wrap items-center justify-between gap-2">
                    <span>
                      <strong>Número ainda não cadastrado:</strong> cadastre na base de clientes ou clique em <strong>+ Oportunidade</strong> acima para enviá-lo ao Funil.
                    </span>
                    {onRegisterCustomerFromChat && (
                      <button
                        type="button"
                        onClick={() => handleOpenRegisterCustomer(selectedConv)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold shadow-2xs cursor-pointer shrink-0 transition-colors"
                      >
                        <UserPlus className="w-3 h-3 shrink-0" />
                        <span>Cadastrar Cliente</span>
                      </button>
                    )}
                  </div>
                )}

                {selectedOptOut && (
                  <div className="rounded-lg border border-rose-400 border-l-4 border-l-rose-600 bg-rose-100/85 px-3 py-1.5 text-xs text-rose-950 font-bold">
                    Opt-out LGPD ativo: modelos MARKETING bloqueados; apenas UTILITY permitido.
                  </div>
                )}
              </div>

              {/* Order Selection Bar */}
              {isSelectingOrderMsgs && (
                <div className="px-3 sm:px-4 py-2 bg-emerald-50 border-b-2 border-emerald-400 flex flex-wrap items-center justify-between gap-2 shrink-0">
                  <div className="text-xs font-bold text-emerald-950 flex items-center gap-1.5">
                    <ShoppingBag className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                    <span>
                      Escolha as mensagens com os dados do pedido ({selectedOrderMsgIds.length}{' '}
                      selecionada{selectedOrderMsgIds.length === 1 ? '' : 's'})
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSelectedOrderMsgIds(getDefaultRecentOrderMsgIds())}
                      className="px-2 py-1 rounded-md border border-emerald-300 bg-white hover:bg-emerald-100 text-[11px] font-semibold text-emerald-900 cursor-pointer"
                    >
                      Últimas 24h
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedOrderMsgIds([])}
                      className="px-2 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-700 cursor-pointer"
                    >
                      Limpar
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsSelectingOrderMsgs(false);
                        setSelectedOrderMsgIds([]);
                      }}
                      className="px-2 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-700 cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      disabled={selectedOrderMsgIds.length === 0 || parsingOrder}
                      onClick={() => void handleConfirmImportSelectedMessages()}
                      className="px-3 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer shadow-xs"
                    >
                      {parsingOrder ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Sparkles className="w-3 h-3" />
                      )}
                      <span>Extrair Pedido ({selectedOrderMsgIds.length})</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Messages Timeline + Resizable Composer */}
              <div ref={detailBodyRef} className="flex-1 min-h-0 flex flex-col overflow-hidden">
                {/* Messages Timeline */}
                <div className="flex-1 min-h-0 p-3 sm:p-4 space-y-3 overflow-y-auto">
                {loadingMessages ? (
                  <div className="py-10 flex items-center justify-center gap-2 text-xs text-slate-600">
                    <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
                    <span>Carregando mensagens...</span>
                  </div>
                ) : messages.length === 0 ? (
                  <div className="py-10 text-center text-xs text-slate-500">
                    Nenhuma mensagem registrada nesta conversa ainda.
                  </div>
                ) : (
                  messages.map(msg => {
                    const isOut = msg.direcao === 'OUTBOUND';
                    const viaCell = Boolean(msg.metadata && msg.metadata.via_coexistence === true);
                    const isSelectableText =
                      isSelectingOrderMsgs &&
                      msg.tipo === 'text' &&
                      Boolean(msg.conteudo?.trim());
                    const isMsgSelected =
                      isSelectableText && selectedOrderMsgIds.includes(msg.id);
                    return (
                      <div key={msg.id} className={`flex ${isOut ? 'justify-end' : 'justify-start'}`}>
                        <div
                          onClick={
                            isSelectableText ? () => toggleOrderMsgSelection(msg.id) : undefined
                          }
                          className={`max-w-[85%] rounded-xl px-3.5 py-2.5 border-2 space-y-1 shadow-xs transition-all ${
                            isMsgSelected
                              ? 'bg-emerald-50 border-emerald-500 ring-2 ring-emerald-400 cursor-pointer'
                              : isSelectableText
                              ? isOut
                                ? 'bg-emerald-100/70 border-emerald-300 hover:border-emerald-500 cursor-pointer'
                                : 'bg-white border-slate-300 hover:border-emerald-400 cursor-pointer'
                              : isOut
                              ? 'bg-emerald-100 border-emerald-400'
                              : 'bg-white border-slate-300'
                          }`}
                        >
                          {(isSelectableText || msg.operadorNome || viaCell || msg.templateName) && (
                            <div className="flex flex-wrap items-center gap-1.5">
                              {isSelectableText && (
                                <input
                                  type="checkbox"
                                  checked={isMsgSelected}
                                  onChange={() => toggleOrderMsgSelection(msg.id)}
                                  onClick={e => e.stopPropagation()}
                                  aria-label="Selecionar mensagem para importar pedido"
                                  className="w-3.5 h-3.5 rounded border-slate-400 text-emerald-600 cursor-pointer"
                                />
                              )}
                              {msg.operadorNome && (
                                <span className="text-[10px] font-bold text-slate-600">
                                  Enviado por {msg.operadorNome}
                                </span>
                              )}
                              {viaCell && (
                                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-sky-100 border border-sky-300 text-[10px] font-bold text-sky-900">
                                  <Smartphone className="w-3 h-3" />
                                  <span>Via Celular</span>
                                </span>
                              )}
                              {msg.templateName && (
                                <span className="text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-white border border-slate-300 text-slate-700">
                                  {msg.templateName}
                                </span>
                              )}
                            </div>
                          )}

                          {renderMessageBody(msg)}

                          <div className="flex items-center justify-between gap-3 pt-0.5">
                            {!isSelectingOrderMsgs &&
                            !isOut &&
                            msg.tipo === 'text' &&
                            msg.conteudo &&
                            onImportParsedOrder ? (
                              <button
                                type="button"
                                onClick={() => void handleImportOrder(msg.conteudo)}
                                className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 hover:underline cursor-pointer"
                              >
                                <Sparkles className="w-2.5 h-2.5" />
                                <span>Importar</span>
                              </button>
                            ) : (
                              <span />
                            )}
                            <div className="flex items-center gap-1 text-[10px] text-slate-600 font-mono">
                              <span>{formatMessageTimeBR(msg.createdAt)}</span>
                              {renderDeliveryTick(msg)}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Resizable Horizontal Divider for Modelo Meta Aprovado */}
              {isTemplateComposerActive && (
                <div
                  role="separator"
                  aria-orientation="horizontal"
                  aria-label="Redimensionar altura da seção Modelo Meta Aprovado"
                  aria-valuemin={MIN_TEMPLATE_HEIGHT_PCT}
                  aria-valuemax={MAX_TEMPLATE_HEIGHT_PCT}
                  aria-valuenow={Math.round(templateHeightPct ?? DEFAULT_TEMPLATE_KEY_STEP_PCT)}
                  tabIndex={0}
                  title="Arraste para ajustar a altura (duplo clique para restaurar)"
                  onPointerDown={e => {
                    e.preventDefault();
                    setIsResizingTemplate(true);
                  }}
                  onDoubleClick={resetTemplateHeight}
                  onKeyDown={e => {
                    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
                    e.preventDefault();
                    let basePct = templateHeightPct;
                    if (basePct === null) {
                      const bodyRect = detailBodyRef.current?.getBoundingClientRect();
                      const compRect = composerRef.current?.getBoundingClientRect();
                      basePct =
                        bodyRect && compRect && bodyRect.height > 0
                          ? (compRect.height / bodyRect.height) * 100
                          : DEFAULT_TEMPLATE_KEY_STEP_PCT;
                    }
                    const delta = e.key === 'ArrowUp' ? 3 : -3;
                    const next = clampTemplateHeightPct(basePct + delta);
                    setTemplateHeightPct(next);
                    try {
                      window.localStorage.setItem(CHAT_TEMPLATE_HEIGHT_STORAGE_KEY, String(next));
                    } catch {
                      // ignore storage errors
                    }
                  }}
                  className={`flex items-center justify-center h-2 shrink-0 cursor-row-resize touch-none select-none transition-colors group focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                    isResizingTemplate ? 'bg-emerald-500' : 'bg-emerald-200/80 hover:bg-emerald-400'
                  }`}
                >
                  <span
                    className={`h-1 w-10 rounded-full transition-colors ${
                      isResizingTemplate ? 'bg-white' : 'bg-emerald-600/60 group-hover:bg-white'
                    }`}
                  />
                </div>
              )}

              {/* Composer */}
              <div
                ref={composerRef}
                style={
                  isTemplateComposerActive && templateHeightPct !== null
                    ? { height: `${templateHeightPct}%` }
                    : undefined
                }
                className={`p-3 sm:p-4 bg-white shadow-[0_-2px_8px_rgba(15,23,42,0.04)] shrink-0 flex flex-col overflow-hidden ${
                  isTemplateComposerActive
                    ? templateHeightPct !== null
                      ? 'border-t border-emerald-200'
                      : 'border-t border-emerald-200 max-h-[70%]'
                    : 'border-t-2 border-emerald-300'
                }`}
              >
                {!isTemplateComposerActive ? (
                  <div className="space-y-2">
                    {pendingAttachment && pendingAttachment.conversaId === selectedConv.id && (
                      <div className="rounded-lg border border-emerald-300 bg-emerald-50/80 px-2.5 py-2 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          {pendingAttachment.previewUrl ? (
                            <img
                              src={pendingAttachment.previewUrl}
                              alt={pendingAttachment.fileName}
                              className="w-10 h-10 rounded-md object-cover border border-emerald-200 shrink-0"
                            />
                          ) : (
                            <div className="w-9 h-9 rounded-md bg-white border border-emerald-200 flex items-center justify-center shrink-0">
                              <FileText className="w-4 h-4 text-emerald-700" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-slate-900 truncate">
                              {pendingAttachment.fileName}
                            </p>
                            <p className="text-[11px] text-emerald-800">
                              Anexo carregado • pronto para envio
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={clearPendingAttachment}
                          title="Remover anexo"
                          aria-label="Remover anexo"
                          className="p-1 rounded-md text-slate-500 hover:text-rose-700 hover:bg-rose-50 cursor-pointer shrink-0"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                    <form onSubmit={e => void handleSendFreeText(e)} className="flex items-center gap-2">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp,application/pdf"
                        className="hidden"
                        onChange={e => void handleStageMediaUpload(e.target.files?.[0])}
                      />
                      <button
                        type="button"
                        disabled={uploadingMedia || sending || whatsappConfig.transportMode !== 'CLOUD_API'}
                        onClick={() => fileInputRef.current?.click()}
                        title={
                          whatsappConfig.transportMode === 'CLOUD_API'
                            ? 'Anexar Imagem ou PDF'
                            : 'Anexo direto disponível no modo API Oficial Meta'
                        }
                        aria-label="Anexar Imagem ou PDF"
                        className="h-9 w-9 rounded-lg border-2 border-slate-300 bg-slate-50 hover:bg-slate-100 inline-flex items-center justify-center shrink-0 text-slate-700 cursor-pointer disabled:opacity-45"
                      >
                        {uploadingMedia ? <Loader2 className="w-4 h-4 animate-spin text-emerald-600" /> : <Paperclip className="w-4 h-4" />}
                      </button>
                      {whatsappConfig.transportMode === 'CLOUD_API' && (
                        <button
                          type="button"
                          onClick={() => setShowTemplateComposerOverride(true)}
                          title="Enviar um Modelo Meta aprovado"
                          aria-label="Enviar um Modelo Meta aprovado"
                          className="h-9 px-2.5 rounded-lg border-2 border-slate-300 bg-slate-50 hover:bg-emerald-50 hover:border-emerald-400 inline-flex items-center gap-1 shrink-0 text-[11px] font-bold text-slate-700 cursor-pointer"
                        >
                          <FileText className="w-3.5 h-3.5 text-emerald-700" />
                          <span className="hidden sm:inline">Modelos</span>
                        </button>
                      )}
                      <input
                        type="text"
                        value={draftText}
                        onChange={e => setDraftText(e.target.value)}
                        placeholder={
                          pendingAttachment && pendingAttachment.conversaId === selectedConv.id
                            ? 'Adicione uma legenda opcional e clique em Enviar...'
                            : whatsappConfig.transportMode === 'CLOUD_API'
                            ? 'Digite sua resposta (janela 24h gratuita)...'
                            : 'Digite sua mensagem (abrirá no WhatsApp Web/App)...'
                        }
                        className="flex-1 h-9 px-3 rounded-lg border-2 border-slate-300 bg-white text-xs text-slate-900 min-w-0 focus:outline-none focus:border-emerald-500"
                      />
                      <button
                        type="submit"
                        disabled={
                          sending ||
                          uploadingMedia ||
                          (!draftText.trim() && !(pendingAttachment && pendingAttachment.conversaId === selectedConv.id))
                        }
                        className="h-9 px-4 rounded-lg bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer shadow-xs"
                      >
                        {sending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                        <span>Enviar</span>
                      </button>
                    </form>
                  </div>
                ) : (
                  <div className={`${templateHeightPct !== null ? 'flex-1' : 'flex-initial'} min-h-0 flex flex-col gap-2.5`}>
                    {/* Cabeçalho claro do seletor de Modelos Meta */}
                    <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
                      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                        <span className="text-[11px] font-extrabold uppercase tracking-wide text-slate-800">
                          Modelo Meta Aprovado
                        </span>
                        {activeApprovedTemplate && (
                          <>
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                              Aprovado
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                activeApprovedTemplate.category === 'UTILITY'
                                  ? 'bg-sky-50 text-sky-800 border-sky-200'
                                  : 'bg-amber-50 text-amber-800 border-amber-300'
                              }`}
                            >
                              {activeApprovedTemplate.category}
                            </span>
                            <span className="px-1.5 py-0.5 rounded-md text-[10px] font-mono font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                              {activeApprovedTemplate.language}
                            </span>
                          </>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        {selectedWindow.active && showTemplateComposerOverride && (
                          <button
                            type="button"
                            onClick={() => setShowTemplateComposerOverride(false)}
                            className="px-2 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-700 cursor-pointer"
                          >
                            Voltar para texto livre
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={loadingMetaTemplates}
                          onClick={() => void loadApprovedMetaTemplates()}
                          title="Sincronizar modelos aprovados direto da Meta WABA"
                          className="px-2 py-1 rounded-md border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-[11px] font-bold text-emerald-800 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <RefreshCw
                            className={`w-3 h-3 ${loadingMetaTemplates ? 'animate-spin' : ''}`}
                          />
                          <span>{loadingMetaTemplates ? 'Sincronizando...' : 'Sincronizar'}</span>
                        </button>
                      </div>
                    </div>

                    {metaTemplatesSyncError && (
                      <div className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-900 shrink-0">
                        {metaTemplatesSyncError}
                      </div>
                    )}

                    {availableApprovedTemplates.length === 0 ? (
                      <div className="rounded-xl border border-amber-300 bg-amber-50/80 p-3 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2 shrink-0">
                        <span>
                          {loadingMetaTemplates
                            ? 'Consultando modelos aprovados na sua conta Meta...'
                            : 'Nenhum modelo aprovado encontrado na sua conta Meta WABA. Crie/aprove um modelo no Gerenciador do WhatsApp e clique em Sincronizar.'}
                        </span>
                      </div>
                    ) : (
                      <>
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <div className="relative flex-1 h-9 flex items-center border-2 border-slate-300 focus-within:border-emerald-500 rounded-lg bg-white pl-2.5 pr-8 min-w-[200px] overflow-hidden">
                            <select
                              value={activeApprovedTemplate?.key || ''}
                              onChange={e => setSelectedTemplateKey(e.target.value)}
                              aria-label="Selecionar modelo aprovado da Meta"
                              style={{
                                WebkitAppearance: 'none',
                                MozAppearance: 'none',
                                appearance: 'none',
                                backgroundImage: 'none',
                              }}
                              className="appearance-none bg-transparent py-1 text-xs leading-normal font-semibold text-slate-800 focus:outline-none cursor-pointer min-w-0 w-full truncate"
                            >
                              {availableApprovedTemplates.map(tpl => (
                                <option key={tpl.key} value={tpl.key}>
                                  {tpl.friendlyLabel} • {tpl.category} • {tpl.language}
                                </option>
                              ))}
                            </select>
                            <ChevronDown className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                          </div>
                          <button
                            type="button"
                            disabled={
                              sending || tplBlockedByOptOut || !activeApprovedTemplate
                            }
                            onClick={() => void handleSendTemplate()}
                            className="h-9 px-4 rounded-lg bg-brand-600 hover:bg-brand-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer shadow-xs"
                          >
                            {sending ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Send className="w-3.5 h-3.5" />
                            )}
                            <span>Enviar Modelo</span>
                          </button>
                        </div>

                        {activeApprovedTemplate && activeApprovedTemplate.paramCount > 0 && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 shrink-0 max-h-32 overflow-y-auto">
                            {Array.from({ length: activeApprovedTemplate.paramCount }).map(
                              (_, idx) => {
                                const token = activeApprovedTemplate.paramTokens[idx];
                                const labelHint = token
                                  ? TOKEN_PARAM_LABELS[token] || token
                                  : idx === 0
                                  ? 'Primeiro nome / texto'
                                  : `Parâmetro ${idx + 1}`;
                                return (
                                  <div key={`tpl-param-${idx}`} className="min-w-0">
                                    <label className="block text-[10px] font-semibold text-slate-600 mb-0.5 truncate">
                                      {`Variável {{${idx + 1}}} — ${labelHint}`}
                                    </label>
                                    <input
                                      type="text"
                                      value={templateParamValues[idx] ?? ''}
                                      onChange={e => {
                                        const val = e.target.value;
                                        setTemplateParamValues(prev => {
                                          const next = [...prev];
                                          next[idx] = val;
                                          return next;
                                        });
                                      }}
                                      placeholder={
                                        activeApprovedTemplate.exampleParams[idx] ||
                                        `Valor para {{${idx + 1}}}`
                                      }
                                      className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-emerald-500"
                                    />
                                  </div>
                                );
                              }
                            )}
                          </div>
                        )}

                        {tplBlockedByOptOut ? (
                          <div className="rounded-lg border border-rose-300 bg-rose-50 p-2.5 text-xs text-rose-800 font-bold shrink-0">
                            Bloqueado por LGPD Opt-Out: escolha um modelo UTILITY.
                          </div>
                        ) : (
                          <div
                            className={`rounded-xl border border-emerald-300 bg-emerald-50/75 flex flex-col flex-initial min-h-0 overflow-hidden ${
                              templateHeightPct === null ? 'max-h-[50cqh]' : ''
                            }`}
                          >
                            <span className="block shrink-0 px-3 pt-2.5 pb-1 text-[10px] font-mono font-bold uppercase tracking-wider text-emerald-800">
                              Prévia da mensagem
                            </span>
                            <div className="min-h-0 px-3 pb-2.5 space-y-1 overflow-auto">
                              {renderedMetaPreview.header && (
                                <p className="text-xs font-bold text-slate-900 whitespace-pre-wrap">
                                  {renderedMetaPreview.header}
                                </p>
                              )}
                              <p className="text-xs text-slate-800 whitespace-pre-wrap leading-relaxed">
                                {renderedMetaPreview.body}
                              </p>
                              {renderedMetaPreview.footer && (
                                <p className="text-[11px] text-slate-500 whitespace-pre-wrap pt-0.5">
                                  {renderedMetaPreview.footer}
                                </p>
                              )}
                            </div>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Image Lightbox Modal */}
      {lightboxMedia && (
        <div
          className="fixed inset-0 z-[80] bg-slate-900/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setLightboxMedia(null)}
        >
          <div
            className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-2xl w-full max-h-[90dvh] flex flex-col overflow-hidden"
            onClick={e => e.stopPropagation()}
          >
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-800 truncate">
                {lightboxMedia.caption || 'Prévia da Imagem'}
              </span>
              <button
                type="button"
                onClick={() => setLightboxMedia(null)}
                aria-label="Fechar imagem"
                className="p-1 rounded-lg text-slate-500 hover:bg-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 flex items-center justify-center overflow-auto bg-slate-900/5">
              <img
                src={lightboxMedia.url}
                alt={lightboxMedia.caption || 'Imagem WhatsApp'}
                className="max-h-[75dvh] w-auto rounded-lg object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );

  if (mode === 'drawer') {
    return (
      <div className="fixed inset-0 z-[70] bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4">
        <div className="w-full max-w-5xl h-[90dvh] flex flex-col">{chatContent}</div>
      </div>
    );
  }

  return (
    <div className="flex-1 min-h-0 min-w-0 p-3 sm:p-5 flex flex-col overflow-hidden">
      {chatContent}
    </div>
  );
};
