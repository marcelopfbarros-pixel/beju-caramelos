import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useCompactToolbar } from '../hooks/useCompactToolbar';
import { normalizeSearchText } from '../utils/textSearch';
import {
  CrmProspect,
  CrmProspectAttachment,
  CrmProspectQueueItem,
  CrmProspectQueueMode,
  CrmProspectQueueStatus,
  CrmProspectStatus,
  CrmProspectTemplate,
  CrmProspeccaoConfig,
  CrmWhatsAppCloudConfig,
  Customer,
  MetaSyncedTemplate,
  UserProfile,
  WhatsAppConversation,
} from '../types';
import { formatCurrencyBR } from './CurrencyInput';
import {
  buildTrackedCardapioUrl,
  renderCrmTemplate,
} from '../services/crmWhatsAppAdapter';
import { SupabaseService } from '../services/supabaseService';
import { normalizePhoneForWhatsApp, openWhatsAppUrl } from '../services/whatsappAutomationService';
import { canDeleteCrmRecords } from '../utils/permissions';
import { getTodayLocalYyyyMmDd } from '../utils/crmEngine';
import {
  buildChatTagsLookup,
  getChatTagColorClass,
  resolveContactChatTags,
} from '../utils/chatTags';
import { formatPhoneBR } from '../utils/phoneFormat';
import {
  ACCEPTED_PROSPECT_ATTACHMENT_ATTR,
  applyAttachmentToMessage,
  copyAttachmentImageToClipboard,
  isImageAttachment,
  triggerAttachmentDownload,
} from '../utils/prospectAttachment';
import { buildProspectSchedule, ProspectScheduleMode, ScheduledProspectDraft } from '../utils/prospectScheduler';
import { analyzeExistingProspectsQuality } from '../utils/prospectParser';
import { LimparProspectsModal } from './LimparProspectsModal';
import { SearchInput } from './SearchInput';
import {
  ArrowLeft,
  ArrowRight,
  Ban,
  Bell,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Loader2,
  MessageCircle,
  Paperclip,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Send,
  Sparkles,
  Tag,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';

function encodeMetaQueueTemplateId(tpl: MetaSyncedTemplate): string {
  const category = tpl.category === 'UTILITY' ? 'UTILITY' : 'MARKETING';
  const paramCount = typeof tpl.paramCount === 'number' ? tpl.paramCount : 0;
  return `meta::${tpl.name}::${tpl.language || 'pt_BR'}::${category}::${paramCount}`;
}

function parseMetaQueueTemplateName(templateId?: string): string | null {
  if (!templateId || !templateId.startsWith('meta::')) return null;
  const parts = templateId.split('::');
  return parts[1]?.trim() || null;
}

function parseMetaQueueTemplateKey(templateId?: string): string | null {
  if (!templateId || !templateId.startsWith('meta::')) return null;
  const parts = templateId.split('::');
  const name = parts[1]?.trim();
  const language = parts[2]?.trim();
  return name && language ? `${name}::${language}` : null;
}

function renderMetaTemplateMessage(
  tpl: MetaSyncedTemplate,
  prospect?: CrmProspect,
  campanhaCodigo = 'PROSPECCAO'
): string {
  const bodyRaw = tpl.bodyText || `[Modelo ${tpl.name}]`;
  const bodyWithTokens = bodyRaw
    .replace(/\{\{1\}\}/g, '{primeiro_nome}')
    .replace(/\{\{2\}\}/g, '{link_cardapio}')
    .replace(/\{\{3\}\}/g, '{cliente}');
  return renderCrmTemplate(bodyWithTokens, {
    cliente: prospect?.nome || 'Cliente',
    linkCardapio: buildTrackedCardapioUrl(campanhaCodigo),
  });
}

interface CrmProspeccaoTabProps {
  prospects: CrmProspect[];
  queueItems: CrmProspectQueueItem[];
  customers?: Customer[];
  whatsappConversations?: WhatsAppConversation[];
  config: CrmProspeccaoConfig;
  userProfile: UserProfile;
  viewMode: 'BOARD' | 'CARDS' | 'TABLE';
  whatsappConfig?: CrmWhatsAppCloudConfig;
  monthlyMarketingUsed?: number;
  onOpenImportModal: () => void;
  onSaveProspect: (prospect: CrmProspect) => Promise<CrmProspect | void> | CrmProspect | void;
  onDeleteProspect: (prospectId: string) => Promise<void> | void;
  onBulkDeleteProspects?: (prospectIds: string[]) => Promise<void> | void;
  onNormalizeProspects?: (updatedProspects: CrmProspect[]) => Promise<void> | void;
  onEnqueueBatch: (
    items: Array<Omit<CrmProspectQueueItem, 'id' | 'createdAt'>>,
    updatedProspects: CrmProspect[]
  ) => Promise<void>;
  onUpdateQueueItem: (item: CrmProspectQueueItem) => Promise<CrmProspectQueueItem | void> | CrmProspectQueueItem | void;
  onBulkUpdateQueueStatus: (ids: string[], status: CrmProspectQueueStatus) => Promise<void>;
  onDeleteQueueItems?: (ids: string[]) => Promise<void>;
  onPromoteToFunnel: (prospect: CrmProspect) => Promise<void>;
  onRefreshProspectingQueue?: () => Promise<void> | void;
}

type KanbanStage = 'AGUARDANDO' | 'FILA' | 'CONTACTADOS' | 'NO_FUNIL' | 'NAO_CONTATAR';
type ContactedStatusKey = 'CONTATADO' | 'RESPONDEU' | 'PROMOVIDO' | 'NAO_CONTATAR';
type ContactedFilterOption = 'TODOS' | 'CONTATADO' | 'RESPONDEU';

const CONTACTED_STATUS_META: Record<
  ContactedStatusKey,
  { label: string; badgeCls: string; dotCls: string; borderCls: string }
> = {
  CONTATADO: {
    label: 'Contatado',
    badgeCls: 'bg-amber-500 text-white',
    dotCls: 'bg-amber-500',
    borderCls: 'border-l-amber-500',
  },
  RESPONDEU: {
    label: 'Respondeu',
    badgeCls: 'bg-emerald-600 text-white',
    dotCls: 'bg-emerald-600',
    borderCls: 'border-l-emerald-500',
  },
  PROMOVIDO: {
    label: 'No Funil',
    badgeCls: 'bg-purple-600 text-white',
    dotCls: 'bg-purple-600',
    borderCls: 'border-l-purple-500',
  },
  NAO_CONTATAR: {
    label: 'Não Contatar',
    badgeCls: 'bg-rose-600 text-white',
    dotCls: 'bg-rose-600',
    borderCls: 'border-l-rose-500',
  },
};

const PAGE_SIZE = 50;

function formatDateTimeShortBR(iso?: string): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '—';
  return dt.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function isContactedStatusKey(status: CrmProspectStatus): status is ContactedStatusKey {
  return (
    status === 'CONTATADO' ||
    status === 'RESPONDEU' ||
    status === 'PROMOVIDO' ||
    status === 'NAO_CONTATAR'
  );
}

export const CrmProspeccaoTab: React.FC<CrmProspeccaoTabProps> = ({
  prospects,
  queueItems,
  customers = [],
  whatsappConversations = [],
  config,
  userProfile,
  viewMode,
  whatsappConfig,
  monthlyMarketingUsed = 0,
  onOpenImportModal,
  onSaveProspect,
  onDeleteProspect,
  onBulkDeleteProspects,
  onNormalizeProspects,
  onEnqueueBatch,
  onUpdateQueueItem,
  onBulkUpdateQueueStatus,
  onDeleteQueueItems,
  onPromoteToFunnel,
  onRefreshProspectingQueue,
}) => {
  const [loteFilter, setLoteFilter] = useState<string>('TODOS');
  const [searchTerm, setSearchTerm] = useState('');
  const [batchTemplateChoice, setBatchTemplateChoice] = useState<string>('ROTATE');
  const [contactedStatusFilter, setContactedStatusFilter] = useState<ContactedFilterOption>('TODOS');
  const [showNaoContatar, setShowNaoContatar] = useState(false);

  // Independent selections per Kanban column
  const [selectedAguardandoIds, setSelectedAguardandoIds] = useState<Set<string>>(() => new Set());
  const [selectedFilaIds, setSelectedFilaIds] = useState<Set<string>>(() => new Set());
  const [selectedContactadosIds, setSelectedContactadosIds] = useState<Set<string>>(() => new Set());
  const [selectedFunilIds, setSelectedFunilIds] = useState<Set<string>>(() => new Set());
  const [selectedNaoContatarIds, setSelectedNaoContatarIds] = useState<Set<string>>(() => new Set());

  // Pagination per large list
  const [aguardandoPage, setAguardandoPage] = useState(1);
  const [contactadosPage, setContactadosPage] = useState(1);
  const [funilPage, setFunilPage] = useState(1);
  const [naoContatarPage, setNaoContatarPage] = useState(1);
  const [flatPage, setFlatPage] = useState(1);

  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [isCleanupModalOpen, setIsCleanupModalOpen] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Clickable status popover & drag-and-drop states
  const [openStatusMenuId, setOpenStatusMenuId] = useState<string | null>(null);
  const [dragPayload, setDragPayload] = useState<{ stage: KanbanStage; id: string } | null>(null);
  const [dragOverStage, setDragOverStage] = useState<KanbanStage | null>(null);

  // Confirmation modals
  const [returnConfirmState, setReturnConfirmState] = useState<{
    prospects: CrmProspect[];
    explicitTarget?: 'AGUARDANDO' | 'FILA';
  } | null>(null);
  const [leaveFunilConfirmState, setLeaveFunilConfirmState] = useState<{
    prospect: CrmProspect;
    nextStatus: 'CONTATADO' | 'RESPONDEU' | 'NAO_CONTATAR';
    pendingEdits?: Partial<CrmProspect>;
  } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  // Edit Prospect Modal
  const [editingProspect, setEditingProspect] = useState<CrmProspect | null>(null);
  const [editNome, setEditNome] = useState('');
  const [editTelefone, setEditTelefone] = useState('');
  const [editLote, setEditLote] = useState('');
  const [editStatus, setEditStatus] = useState<CrmProspectStatus>('NAO_CONTATADO');
  const [editObservacoes, setEditObservacoes] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  // Edit Queue Item Modal
  const [editingQueueItem, setEditingQueueItem] = useState<CrmProspectQueueItem | null>(null);
  const [editQueueMode, setEditQueueMode] = useState<CrmProspectQueueMode>('ASSISTIDO');
  const [editQueueMetaKey, setEditQueueMetaKey] = useState<string>('');
  const [editQueueDate, setEditQueueDate] = useState('');
  const [editQueueTime, setEditQueueTime] = useState('');
  const [editQueueTemplateId, setEditQueueTemplateId] = useState('');
  const [editQueueCampanha, setEditQueueCampanha] = useState('');
  const [editQueueMessage, setEditQueueMessage] = useState('');
  const [editQueueStatus, setEditQueueStatus] = useState<CrmProspectQueueStatus>('PENDENTE');
  const [editQueueAttachment, setEditQueueAttachment] = useState<CrmProspectAttachment | null>(null);
  const [uploadingEditQueueFile, setUploadingEditQueueFile] = useState(false);
  const [editQueueError, setEditQueueError] = useState<string | null>(null);
  const [savingEditQueue, setSavingEditQueue] = useState(false);
  const editQueueFileInputRef = useRef<HTMLInputElement>(null);

  // Single / Guided Step-by-Step Sender Modal
  const [guidedQueue, setGuidedQueue] = useState<CrmProspect[] | null>(null);
  const [guidedIdx, setGuidedIdx] = useState(0);
  const [guidedTemplateId, setGuidedTemplateId] = useState<string>('');
  const [guidedDraft, setGuidedDraft] = useState('');
  const [guidedAttachment, setGuidedAttachment] = useState<CrmProspectAttachment | null>(null);
  const [guidedLocalFile, setGuidedLocalFile] = useState<File | null>(null);
  const [uploadingGuidedFile, setUploadingGuidedFile] = useState(false);
  const [guidedFileError, setGuidedFileError] = useState<string | null>(null);
  const [clipboardHint, setClipboardHint] = useState<string | null>(null);
  const guidedFileInputRef = useRef<HTMLInputElement>(null);

  // Schedule Cadence Modal
  const [isScheduleOpen, setIsScheduleOpen] = useState(false);
  const [scheduleTargets, setScheduleTargets] = useState<CrmProspect[]>([]);
  const [scheduleMode, setScheduleMode] = useState<ProspectScheduleMode>('WINDOW');
  const [scheduleDate, setScheduleDate] = useState(() => getTodayLocalYyyyMmDd());
  const [windowStart, setWindowStart] = useState(config.windowStartHHmm);
  const [windowEnd, setWindowEnd] = useState(config.windowEndHHmm);
  const [minInterval, setMinInterval] = useState(config.minIntervalMin);
  const [maxInterval, setMaxInterval] = useState(config.maxIntervalMin);
  const [dailyCap, setDailyCap] = useState(config.dailyCap);
  const [skipSundays, setSkipSundays] = useState(true);
  const [scheduleTemplateIds, setScheduleTemplateIds] = useState<string[]>([]);
  const [scheduleAttachment, setScheduleAttachment] = useState<CrmProspectAttachment | null>(null);
  const [uploadingScheduleFile, setUploadingScheduleFile] = useState(false);
  const [scheduleFileError, setScheduleFileError] = useState<string | null>(null);
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [scheduleQueueMode, setScheduleQueueMode] = useState<CrmProspectQueueMode>('ASSISTIDO');
  const [scheduleConfirmApiCost, setScheduleConfirmApiCost] = useState(false);
  const [approvedMetaTemplates, setApprovedMetaTemplates] = useState<MetaSyncedTemplate[]>([]);
  const [loadingMetaTemplates, setLoadingMetaTemplates] = useState(false);
  const [metaTemplatesError, setMetaTemplatesError] = useState<string | null>(null);
  const [selectedScheduleMetaKey, setSelectedScheduleMetaKey] = useState<string>('');
  const scheduleFileInputRef = useRef<HTMLInputElement>(null);
  const [processingApiQueue, setProcessingApiQueue] = useState(false);
  const [apiQueueFeedback, setApiQueueFeedback] = useState<{
    type: 'ok' | 'warn' | 'err';
    text: string;
  } | null>(null);

  const activeTemplates = useMemo(
    () => config.templates.filter(t => t.active),
    [config.templates]
  );
  const usableTemplates = activeTemplates.length > 0 ? activeTemplates : config.templates;

  const templateById = useMemo(
    () => new Map(config.templates.map(t => [t.id, t])),
    [config.templates]
  );

  const selectableTemplates = useMemo(() => {
    const usedIds = new Set<string>();
    for (const p of prospects) {
      if (p.templateId) usedIds.add(p.templateId);
    }
    for (const q of queueItems) {
      if (q.templateId) usedIds.add(q.templateId);
    }
    const usableIdSet = new Set(usableTemplates.map(t => t.id));
    const historical = config.templates.filter(t => !usableIdSet.has(t.id) && usedIds.has(t.id));
    return [...usableTemplates, ...historical];
  }, [usableTemplates, config.templates, prospects, queueItems]);

  const latestQueueTemplateByProspectId = useMemo(() => {
    const map = new Map<string, string>();
    const sorted = [...queueItems].sort((a, b) => {
      const ta = new Date(a.enviadoEm || a.agendadoPara || a.createdAt || 0).getTime();
      const tb = new Date(b.enviadoEm || b.agendadoPara || b.createdAt || 0).getTime();
      return (Number.isNaN(tb) ? 0 : tb) - (Number.isNaN(ta) ? 0 : ta);
    });
    for (const q of sorted) {
      if (q.templateId && !map.has(q.prospectId)) {
        map.set(q.prospectId, q.templateId);
      }
    }
    return map;
  }, [queueItems]);

  const latestSentAtByProspectId = useMemo(() => {
    const map = new Map<string, string>();
    const sorted = [...queueItems].sort((a, b) => {
      const ta = new Date(a.enviadoEm || 0).getTime();
      const tb = new Date(b.enviadoEm || 0).getTime();
      return (Number.isNaN(tb) ? 0 : tb) - (Number.isNaN(ta) ? 0 : ta);
    });
    for (const q of sorted) {
      if (q.status === 'ENVIADO' && q.enviadoEm && !map.has(q.prospectId)) {
        map.set(q.prospectId, q.enviadoEm);
      }
    }
    return map;
  }, [queueItems]);

  const selectedTemplate =
    batchTemplateChoice !== 'ROTATE' ? templateById.get(batchTemplateChoice) : undefined;

  const matchesSelectedModelo = (templateId?: string, campanhaCodigo?: string): boolean => {
    if (batchTemplateChoice === 'ROTATE') return true;
    if (templateId === batchTemplateChoice) return true;
    if (selectedTemplate && campanhaCodigo && campanhaCodigo === selectedTemplate.campanhaCodigo) {
      return true;
    }
    return false;
  };

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 15000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!openStatusMenuId) return;
    const closeMenu = () => setOpenStatusMenuId(null);
    document.addEventListener('click', closeMenu);
    return () => document.removeEventListener('click', closeMenu);
  }, [openStatusMenuId]);

  useEffect(() => {
    setWindowStart(config.windowStartHHmm);
    setWindowEnd(config.windowEndHHmm);
    setMinInterval(config.minIntervalMin);
    setMaxInterval(config.maxIntervalMin);
    setDailyCap(config.dailyCap);
  }, [config]);

  const prospectById = useMemo(
    () => new Map(prospects.map(p => [p.id, p])),
    [prospects]
  );

  const chatTagsLookup = useMemo(
    () => buildChatTagsLookup(whatsappConversations),
    [whatsappConversations]
  );

  const renderChatTagPills = (phone?: string, customerId?: string) => {
    const tags = resolveContactChatTags(chatTagsLookup, { customerId, phone });
    if (tags.length === 0) return null;
    return (
      <>
        {tags.map(tag => (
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
      </>
    );
  };

  const lotes = useMemo(() => {
    const set = new Set<string>();
    for (const p of prospects) {
      if (p.loteOrigem) set.add(p.loteOrigem);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [prospects]);

  const todayKey = getTodayLocalYyyyMmDd(nowMs);

  const sentTodayCount = useMemo(() => {
    let count = 0;
    for (const p of prospects) {
      if (p.ultimoContatoEm) {
        const d = new Date(p.ultimoContatoEm);
        if (!Number.isNaN(d.getTime())) {
          const y = d.getFullYear();
          const m = String(d.getMonth() + 1).padStart(2, '0');
          const day = String(d.getDate()).padStart(2, '0');
          if (`${y}-${m}-${day}` === todayKey) {
            count += 1;
          }
        }
      }
    }
    return count;
  }, [prospects, todayKey]);

  const visibleQueueItems = useMemo(
    () => queueItems.filter(q => q.status !== 'CANCELADO'),
    [queueItems]
  );

  const dueQueueItems = useMemo(() => {
    return visibleQueueItems
      .filter(q => {
        if (q.modoEnvio !== 'ASSISTIDO') return false;
        if (q.status !== 'PENDENTE' && q.status !== 'PRONTO') return false;
        const ts = new Date(q.agendadoPara).getTime();
        return !Number.isNaN(ts) && ts <= nowMs;
      })
      .sort((a, b) => new Date(a.agendadoPara).getTime() - new Date(b.agendadoPara).getTime());
  }, [visibleQueueItems, nowMs]);

  const matchesSearchAndLote = (p?: CrmProspect): boolean => {
    if (!p) return false;
    if (loteFilter !== 'TODOS' && p.loteOrigem !== loteFilter) return false;
    const q = normalizeSearchText(searchTerm).trim();
    if (!q) return true;
    return (
      normalizeSearchText(p.nome).includes(q) ||
      normalizeSearchText(p.telefone).includes(q) ||
      normalizeSearchText(p.loteOrigem).includes(q) ||
      normalizeSearchText(p.observacoes).includes(q)
    );
  };

  // Column 1: Contatos Aguardando
  const aguardandoProspects = useMemo(() => {
    return prospects
      .filter(p => p.status === 'NAO_CONTATADO' && matchesSearchAndLote(p))
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prospects, loteFilter, searchTerm]);

  // Column 2: Fila (PENDENTE / PRONTO / PAUSADO)
  const activeFilaItems = useMemo(() => {
    return visibleQueueItems
      .filter(item => {
        if (item.status !== 'PENDENTE' && item.status !== 'PRONTO' && item.status !== 'PAUSADO') {
          return false;
        }
        if (!matchesSelectedModelo(item.templateId, item.campanhaCodigo)) return false;
        const prospect = prospectById.get(item.prospectId);
        return matchesSearchAndLote(prospect);
      })
      .sort((a, b) => new Date(a.agendadoPara).getTime() - new Date(b.agendadoPara).getTime());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleQueueItems, prospectById, loteFilter, searchTerm, batchTemplateChoice, selectedTemplate]);

  const pendingFilaIds = useMemo(
    () =>
      activeFilaItems
        .filter(q => q.status === 'PENDENTE' || q.status === 'PRONTO')
        .map(q => q.id),
    [activeFilaItems]
  );

  const pausedFilaIds = useMemo(
    () => activeFilaItems.filter(q => q.status === 'PAUSADO').map(q => q.id),
    [activeFilaItems]
  );

  const allFilaPaused = activeFilaItems.length > 0 && pendingFilaIds.length === 0 && pausedFilaIds.length > 0;
  const canUseApiQueue = Boolean(
    whatsappConfig?.transportMode === 'CLOUD_API' && whatsappConfig?.enableApiProspectingQueue
  );

  const loadApprovedMetaTemplatesForSchedule = useCallback(async () => {
    setLoadingMetaTemplates(true);
    setMetaTemplatesError(null);
    try {
      const res = await SupabaseService.syncMetaTemplates();
      if (!res.ok) {
        setMetaTemplatesError(res.message || 'Falha ao consultar modelos aprovados da Meta.');
        return;
      }
      const approved = (res.templates || []).filter(
        t => String(t.status || '').toUpperCase() === 'APPROVED'
      );
      setApprovedMetaTemplates(approved);
      const preferredName = whatsappConfig?.metaTemplates?.prospeccao_inicial?.name;
      const preferred =
        approved.find(t => t.name === preferredName) || approved[0] || null;
      if (preferred) {
        const preferredKey = `${preferred.name}::${preferred.language}`;
        setSelectedScheduleMetaKey(prev =>
          prev && approved.some(t => `${t.name}::${t.language}` === prev)
            ? prev
            : preferredKey
        );
      } else {
        setSelectedScheduleMetaKey('');
      }
    } catch (err: any) {
      setMetaTemplatesError(err?.message || 'Erro ao sincronizar modelos da Meta.');
    } finally {
      setLoadingMetaTemplates(false);
    }
  }, [whatsappConfig?.metaTemplates?.prospeccao_inicial?.name]);

  useEffect(() => {
    const isModalActive = isScheduleOpen || Boolean(editingQueueItem);
    const needsMetaTemplates = canUseApiQueue || editingQueueItem?.modoEnvio === 'API';
    if (!isModalActive || !needsMetaTemplates) return;
    void loadApprovedMetaTemplatesForSchedule();
  }, [isScheduleOpen, editingQueueItem, canUseApiQueue, loadApprovedMetaTemplatesForSchedule]);

  const selectedScheduleMetaTemplate = useMemo(
    () =>
      approvedMetaTemplates.find(t => `${t.name}::${t.language}` === selectedScheduleMetaKey) ||
      approvedMetaTemplates[0] ||
      null,
    [approvedMetaTemplates, selectedScheduleMetaKey]
  );

  const selectedEditMetaTemplate = useMemo(() => {
    if (approvedMetaTemplates.length === 0) return null;
    const savedName = parseMetaQueueTemplateName(editQueueTemplateId);
    const defaultName = whatsappConfig?.metaTemplates?.prospeccao_inicial?.name;
    return (
      approvedMetaTemplates.find(t => `${t.name}::${t.language}` === editQueueMetaKey) ||
      (savedName ? approvedMetaTemplates.find(t => t.name === savedName) : undefined) ||
      (defaultName ? approvedMetaTemplates.find(t => t.name === defaultName) : undefined) ||
      approvedMetaTemplates[0] ||
      null
    );
  }, [
    approvedMetaTemplates,
    editQueueMetaKey,
    editQueueTemplateId,
    whatsappConfig?.metaTemplates?.prospeccao_inicial?.name,
  ]);

  const editMetaPreviewMessage = useMemo(() => {
    if (!selectedEditMetaTemplate || !editingQueueItem) return '';
    return renderMetaTemplateMessage(
      selectedEditMetaTemplate,
      prospectById.get(editingQueueItem.prospectId),
      editQueueCampanha.trim() || 'PROSPECCAO'
    );
  }, [selectedEditMetaTemplate, editingQueueItem, prospectById, editQueueCampanha]);

  useEffect(() => {
    if (!editingQueueItem || approvedMetaTemplates.length === 0) return;
    const explicitKey = parseMetaQueueTemplateKey(editingQueueItem.templateId);
    const explicitName = parseMetaQueueTemplateName(editingQueueItem.templateId);
    const defaultName = whatsappConfig?.metaTemplates?.prospeccao_inicial?.name;
    const preferred =
      (explicitKey
        ? approvedMetaTemplates.find(t => `${t.name}::${t.language}` === explicitKey)
        : undefined) ||
      (explicitName ? approvedMetaTemplates.find(t => t.name === explicitName) : undefined) ||
      (defaultName ? approvedMetaTemplates.find(t => t.name === defaultName) : undefined) ||
      approvedMetaTemplates[0];
    if (!preferred) return;
    const preferredKey = `${preferred.name}::${preferred.language}`;
    setEditQueueMetaKey(prev =>
      prev && approvedMetaTemplates.some(t => `${t.name}::${t.language}` === prev)
        ? prev
        : preferredKey
    );
  }, [
    editingQueueItem,
    approvedMetaTemplates,
    whatsappConfig?.metaTemplates?.prospeccao_inicial?.name,
  ]);
  const pendingApiFilaItems = useMemo(
    () =>
      activeFilaItems.filter(
        q => q.modoEnvio === 'API' && (q.status === 'PENDENTE' || q.status === 'PRONTO')
      ),
    [activeFilaItems]
  );
  const dueApiFilaItems = useMemo(
    () =>
      pendingApiFilaItems.filter(q => {
        const ts = new Date(q.agendadoPara).getTime();
        return !Number.isNaN(ts) && ts <= nowMs;
      }),
    [pendingApiFilaItems, nowMs]
  );

  useEffect(() => {
    if (!onRefreshProspectingQueue || dueApiFilaItems.length === 0) return;
    const timer = window.setInterval(() => {
      void onRefreshProspectingQueue();
    }, 15000);
    return () => window.clearInterval(timer);
  }, [onRefreshProspectingQueue, dueApiFilaItems.length]);

  const handleProcessApiQueueNow = async () => {
    if (processingApiQueue) return;
    if (pendingApiFilaItems.length === 0) {
      setApiQueueFeedback({
        type: 'warn',
        text: 'Não há itens pendentes no modo API na fila para processar.',
      });
      return;
    }

    let ignoreSchedule = false;
    if (dueApiFilaItems.length === 0) {
      const confirmed = window.confirm(
        `Há ${pendingApiFilaItems.length} item(ns) na fila API agendados para horário futuro. Deseja disparar agora mesmo (até 10 contatos)?`
      );
      if (!confirmed) return;
      ignoreSchedule = true;
    }

    setProcessingApiQueue(true);
    setApiQueueFeedback(null);
    try {
      const res = await SupabaseService.processWhatsAppProspectingQueueNow({ ignoreSchedule });
      await onRefreshProspectingQueue?.();

      if (!res.ok) {
        setApiQueueFeedback({
          type: 'err',
          text: res.message || 'Falha ao processar a fila API agora.',
        });
        return;
      }

      if (res.skipped) {
        const reasonMap: Record<string, string> = {
          'API prospecting queue disabled': 'Fila API desabilitada em Configurar CRM → Canal WhatsApp.',
          'Monthly MARKETING limit reached': 'Teto mensal de mensagens MARKETING atingido.',
          'No default Phone Number ID configured': 'Nenhum Meta Phone Number ID configurado.',
          'Missing Supabase/Meta secrets': 'Segredos da Meta ausentes no servidor.',
        };
        setApiQueueFeedback({
          type: 'warn',
          text: (res.reason && reasonMap[res.reason]) || res.reason || 'Processamento ignorado pelo servidor.',
        });
        return;
      }

      const processed = res.processed ?? 0;
      const sent = res.sent ?? 0;
      const failed = res.failed ?? 0;
      const canceled = res.canceled ?? 0;

      if (processed === 0) {
        setApiQueueFeedback({
          type: 'warn',
          text: 'Nenhum item elegível foi encontrado para disparo agora.',
        });
      } else {
        setApiQueueFeedback({
          type: failed > 0 && sent === 0 ? 'err' : 'ok',
          text: `Fila processada: ${sent} enviado(s), ${failed} falha(s), ${canceled} cancelado(s) (de ${processed} processado(s)).`,
        });
      }
    } catch (err: any) {
      setApiQueueFeedback({
        type: 'err',
        text: err?.message || 'Erro inesperado ao processar a fila API.',
      });
    } finally {
      setProcessingApiQueue(false);
    }
  };

  // Column 3: Contatados (CONTATADO / RESPONDEU)
  const allContactedProspects = useMemo(() => {
    return prospects
      .filter(p => {
        if ((p.status !== 'CONTATADO' && p.status !== 'RESPONDEU') || !matchesSearchAndLote(p)) {
          return false;
        }
        const resolvedTplId = p.templateId || latestQueueTemplateByProspectId.get(p.id);
        return matchesSelectedModelo(resolvedTplId);
      })
      .sort((a, b) => {
        const ta = new Date(a.ultimoContatoEm || a.updatedAt).getTime();
        const tb = new Date(b.ultimoContatoEm || b.updatedAt).getTime();
        return (Number.isNaN(tb) ? 0 : tb) - (Number.isNaN(ta) ? 0 : ta);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prospects, loteFilter, searchTerm, batchTemplateChoice, selectedTemplate, latestQueueTemplateByProspectId]);

  const filteredContactedProspects = useMemo(() => {
    if (contactedStatusFilter === 'TODOS') return allContactedProspects;
    return allContactedProspects.filter(p => p.status === contactedStatusFilter);
  }, [allContactedProspects, contactedStatusFilter]);

  // Column 4: No Funil (PROMOVIDO)
  const funilProspects = useMemo(() => {
    return prospects
      .filter(p => {
        if (p.status !== 'PROMOVIDO' || !matchesSearchAndLote(p)) return false;
        const resolvedTplId = p.templateId || latestQueueTemplateByProspectId.get(p.id);
        return matchesSelectedModelo(resolvedTplId);
      })
      .sort((a, b) => {
        const ta = new Date(a.ultimoContatoEm || a.updatedAt).getTime();
        const tb = new Date(b.ultimoContatoEm || b.updatedAt).getTime();
        return (Number.isNaN(tb) ? 0 : tb) - (Number.isNaN(ta) ? 0 : ta);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prospects, loteFilter, searchTerm, batchTemplateChoice, selectedTemplate, latestQueueTemplateByProspectId]);

  // Column 5: Não Contatar (NAO_CONTATAR) - hidden by default
  const naoContatarProspects = useMemo(() => {
    return prospects
      .filter(p => {
        if (p.status !== 'NAO_CONTATAR' || !matchesSearchAndLote(p)) return false;
        const resolvedTplId = p.templateId || latestQueueTemplateByProspectId.get(p.id);
        return matchesSelectedModelo(resolvedTplId);
      })
      .sort((a, b) => {
        const ta = new Date(a.updatedAt || a.ultimoContatoEm || 0).getTime();
        const tb = new Date(b.updatedAt || b.ultimoContatoEm || 0).getTime();
        return (Number.isNaN(tb) ? 0 : tb) - (Number.isNaN(ta) ? 0 : ta);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prospects, loteFilter, searchTerm, batchTemplateChoice, selectedTemplate, latestQueueTemplateByProspectId]);

  // Unified filtered list for CARDS / TABLE views
  const unifiedFilteredProspects = useMemo(() => {
    return prospects.filter(p => {
      if (!showNaoContatar && p.status === 'NAO_CONTATAR') return false;
      if (!matchesSearchAndLote(p)) return false;
      const resolvedTplId = p.templateId || latestQueueTemplateByProspectId.get(p.id);
      return matchesSelectedModelo(resolvedTplId);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prospects, showNaoContatar, loteFilter, searchTerm, batchTemplateChoice, selectedTemplate, latestQueueTemplateByProspectId]);

  const aguardandoCleanupAnalysis = useMemo(
    () => analyzeExistingProspectsQuality(aguardandoProspects, prospects, customers),
    [aguardandoProspects, prospects, customers]
  );

  const higienizarBadgeCount = useMemo(() => {
    const ids = new Set<string>();
    for (const item of aguardandoCleanupAnalysis.flagged) ids.add(item.prospect.id);
    for (const item of aguardandoCleanupAnalysis.phoneNormalizations) ids.add(item.prospect.id);
    return ids.size;
  }, [aguardandoCleanupAnalysis]);

  useEffect(() => {
    setAguardandoPage(1);
    setContactadosPage(1);
    setFunilPage(1);
    setNaoContatarPage(1);
    setFlatPage(1);
  }, [loteFilter, searchTerm, contactedStatusFilter, batchTemplateChoice, showNaoContatar]);

  const aguardandoTotalPages = Math.max(1, Math.ceil(aguardandoProspects.length / PAGE_SIZE));
  const safeAguardandoPage = Math.min(aguardandoPage, aguardandoTotalPages);
  const pagedAguardando = useMemo(() => {
    const start = (safeAguardandoPage - 1) * PAGE_SIZE;
    return aguardandoProspects.slice(start, start + PAGE_SIZE);
  }, [aguardandoProspects, safeAguardandoPage]);

  const contactadosTotalPages = Math.max(1, Math.ceil(filteredContactedProspects.length / PAGE_SIZE));
  const safeContactadosPage = Math.min(contactadosPage, contactadosTotalPages);
  const pagedContactados = useMemo(() => {
    const start = (safeContactadosPage - 1) * PAGE_SIZE;
    return filteredContactedProspects.slice(start, start + PAGE_SIZE);
  }, [filteredContactedProspects, safeContactadosPage]);

  const funilTotalPages = Math.max(1, Math.ceil(funilProspects.length / PAGE_SIZE));
  const safeFunilPage = Math.min(funilPage, funilTotalPages);
  const pagedFunil = useMemo(() => {
    const start = (safeFunilPage - 1) * PAGE_SIZE;
    return funilProspects.slice(start, start + PAGE_SIZE);
  }, [funilProspects, safeFunilPage]);

  const naoContatarTotalPages = Math.max(1, Math.ceil(naoContatarProspects.length / PAGE_SIZE));
  const safeNaoContatarPage = Math.min(naoContatarPage, naoContatarTotalPages);
  const pagedNaoContatar = useMemo(() => {
    const start = (safeNaoContatarPage - 1) * PAGE_SIZE;
    return naoContatarProspects.slice(start, start + PAGE_SIZE);
  }, [naoContatarProspects, safeNaoContatarPage]);

  const flatTotalPages = Math.max(1, Math.ceil(unifiedFilteredProspects.length / PAGE_SIZE));
  const safeFlatPage = Math.min(flatPage, flatTotalPages);
  const pagedUnified = useMemo(() => {
    const start = (safeFlatPage - 1) * PAGE_SIZE;
    return unifiedFilteredProspects.slice(start, start + PAGE_SIZE);
  }, [unifiedFilteredProspects, safeFlatPage]);

  const queueItemByProspectId = useMemo(() => {
    const map = new Map<string, CrmProspectQueueItem>();
    for (const q of activeFilaItems) {
      if (!map.has(q.prospectId)) {
        map.set(q.prospectId, q);
      }
    }
    return map;
  }, [activeFilaItems]);

  const renderMessageForTemplate = (prospect: CrmProspect, tpl: CrmProspectTemplate) => {
    const linkCardapio = buildTrackedCardapioUrl(tpl.campanhaCodigo);
    return renderCrmTemplate(tpl.mensagem, {
      cliente: prospect.nome,
      linkCardapio,
    });
  };

  const openGuidedSender = (list: CrmProspect[]) => {
    if (list.length === 0 || usableTemplates.length === 0) return;
    const firstTpl =
      batchTemplateChoice !== 'ROTATE'
        ? usableTemplates.find(t => t.id === batchTemplateChoice) || usableTemplates[0]
        : usableTemplates[0];
    setGuidedQueue(list);
    setGuidedIdx(0);
    setGuidedTemplateId(firstTpl.id);
    setGuidedDraft(renderMessageForTemplate(list[0], firstTpl));
    setGuidedAttachment(firstTpl.anexo ? { ...firstTpl.anexo } : null);
    setGuidedLocalFile(null);
    setGuidedFileError(null);
    setClipboardHint(null);
  };

  const handleGuidedTemplateChange = (nextTplId: string) => {
    if (!guidedQueue) return;
    const prospect = guidedQueue[guidedIdx];
    const tpl = usableTemplates.find(t => t.id === nextTplId) || usableTemplates[0];
    setGuidedTemplateId(tpl.id);
    if (prospect && tpl) {
      setGuidedDraft(renderMessageForTemplate(prospect, tpl));
    }
    if (!guidedLocalFile) {
      setGuidedAttachment(tpl.anexo ? { ...tpl.anexo } : null);
    }
  };

  const advanceGuided = (nextIdx: number) => {
    if (!guidedQueue || nextIdx >= guidedQueue.length) {
      setGuidedQueue(null);
      setGuidedAttachment(null);
      setGuidedLocalFile(null);
      setSelectedAguardandoIds(new Set());
      return;
    }
    const nextProspect = guidedQueue[nextIdx];
    const nextTpl =
      batchTemplateChoice === 'ROTATE'
        ? usableTemplates[nextIdx % usableTemplates.length]
        : usableTemplates.find(t => t.id === guidedTemplateId) || usableTemplates[0];
    setGuidedIdx(nextIdx);
    setGuidedTemplateId(nextTpl.id);
    setGuidedDraft(renderMessageForTemplate(nextProspect, nextTpl));
    if (!guidedLocalFile) {
      setGuidedAttachment(nextTpl.anexo ? { ...nextTpl.anexo } : null);
    }
  };

  const handleUploadGuidedAttachment = async (file?: File | null) => {
    if (!file) return;
    setGuidedFileError(null);
    setUploadingGuidedFile(true);
    try {
      const uploaded = await SupabaseService.uploadCrmProspectAttachment(file);
      setGuidedAttachment(uploaded);
      setGuidedLocalFile(file);
    } catch (err: any) {
      setGuidedFileError(err?.message || 'Falha ao enviar arquivo.');
    } finally {
      setUploadingGuidedFile(false);
      if (guidedFileInputRef.current) guidedFileInputRef.current.value = '';
    }
  };

  const handleGuidedSendAndNext = async () => {
    if (!guidedQueue) return;
    const prospect = guidedQueue[guidedIdx];
    if (!prospect) return;
    let finalMessage = guidedDraft;
    if (guidedAttachment) {
      finalMessage = applyAttachmentToMessage(guidedDraft, guidedAttachment);
      if (isImageAttachment(guidedAttachment.mime, guidedAttachment.nome)) {
        const copied = await copyAttachmentImageToClipboard(
          guidedAttachment.url,
          guidedAttachment.mime,
          guidedLocalFile
        );
        if (copied) {
          setClipboardHint('Imagem copiada! Cole com Ctrl+V no WhatsApp.');
          window.setTimeout(() => setClipboardHint(null), 5000);
        }
      }
    }
    openWhatsAppUrl(prospect.telefone, finalMessage);
    await onSaveProspect({
      ...prospect,
      status: prospect.status === 'PROMOVIDO' ? 'PROMOVIDO' : 'CONTATADO',
      templateId: guidedTemplateId,
      ultimoContatoEm: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    advanceGuided(guidedIdx + 1);
  };

  const toggleIdInSet = (
    setter: React.Dispatch<React.SetStateAction<Set<string>>>,
    id: string
  ) => {
    setter(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSelectNextAguardando = (n: number) => {
    const next = new Set<string>();
    for (const p of aguardandoProspects.slice(0, n)) {
      next.add(p.id);
    }
    setSelectedAguardandoIds(next);
  };

  const handleQuickEnqueueProspects = async (targetProspects: CrmProspect[]) => {
    if (targetProspects.length === 0 || usableTemplates.length === 0) return;
    const chosenTemplates =
      batchTemplateChoice === 'ROTATE'
        ? usableTemplates
        : usableTemplates.filter(t => t.id === batchTemplateChoice);
    const tpls = chosenTemplates.length > 0 ? chosenTemplates : usableTemplates.slice(0, 1);

    const draft = buildProspectSchedule(targetProspects, tpls, {
      mode: 'WINDOW',
      startDateYyyyMmDd: getTodayLocalYyyyMmDd(),
      windowStartHHmm: config.windowStartHHmm,
      windowEndHHmm: config.windowEndHHmm,
      minIntervalMin: config.minIntervalMin,
      maxIntervalMin: config.maxIntervalMin,
      dailyCap: config.dailyCap,
      alreadySentTodayCount: sentTodayCount,
      skipSundays: true,
    });
    if (draft.length === 0) return;

    const loteEnvioId = `lote-${Date.now()}`;
    const nowIso = new Date().toISOString();
    const queuePayload: Array<Omit<CrmProspectQueueItem, 'id' | 'createdAt'>> = draft.map(d => ({
      prospectId: d.prospect.id,
      loteEnvioId,
      templateId: d.template.id,
      campanhaCodigo: d.campanhaCodigo,
      mensagemRenderizada: d.mensagemRenderizada,
      modoEnvio: 'ASSISTIDO',
      status: 'PENDENTE',
      agendadoPara: d.agendadoParaIso,
      tentativas: 0,
      operadorNome: userProfile.nome || 'Equipe',
      ...(d.anexo
        ? {
            anexoUrl: d.anexo.url,
            anexoNome: d.anexo.nome,
            anexoMime: d.anexo.mime,
          }
        : {}),
    }));

    const updatedProspects: CrmProspect[] = draft.map(d => ({
      ...d.prospect,
      status: 'AGENDADO',
      templateId: d.template.id,
      updatedAt: nowIso,
    }));

    await onEnqueueBatch(queuePayload, updatedProspects);
    const movedIds = new Set(targetProspects.map(p => p.id));
    setSelectedAguardandoIds(prev => {
      const next = new Set(prev);
      movedIds.forEach(id => next.delete(id));
      return next;
    });
    setSelectedContactadosIds(prev => {
      const next = new Set(prev);
      movedIds.forEach(id => next.delete(id));
      return next;
    });
    setSelectedFunilIds(prev => {
      const next = new Set(prev);
      movedIds.forEach(id => next.delete(id));
      return next;
    });
    setSelectedNaoContatarIds(prev => {
      const next = new Set(prev);
      movedIds.forEach(id => next.delete(id));
      return next;
    });
  };

  const handleOpenScheduleModalFor = (list: CrmProspect[]) => {
    if (list.length === 0) return;
    setScheduleTargets(list);
    setScheduleDate(getTodayLocalYyyyMmDd());
    if (batchTemplateChoice !== 'ROTATE' && usableTemplates.some(t => t.id === batchTemplateChoice)) {
      setScheduleTemplateIds([batchTemplateChoice]);
    } else {
      setScheduleTemplateIds(usableTemplates.map(t => t.id));
    }
    setScheduleAttachment(null);
    setScheduleFileError(null);
    const allowApi =
      whatsappConfig?.transportMode === 'CLOUD_API' &&
      Boolean(whatsappConfig?.enableApiProspectingQueue);
    const defaultMode: CrmProspectQueueMode =
      allowApi && whatsappConfig?.defaultProspectQueueMode === 'API' ? 'API' : 'ASSISTIDO';
    setScheduleQueueMode(defaultMode);
    setScheduleConfirmApiCost(false);
    setIsScheduleOpen(true);
  };

  const handleUploadScheduleAttachment = async (file?: File | null) => {
    if (!file) return;
    setScheduleFileError(null);
    setUploadingScheduleFile(true);
    try {
      const uploaded = await SupabaseService.uploadCrmProspectAttachment(file);
      setScheduleAttachment(uploaded);
    } catch (err: any) {
      setScheduleFileError(err?.message || 'Falha ao enviar arquivo.');
    } finally {
      setUploadingScheduleFile(false);
      if (scheduleFileInputRef.current) scheduleFileInputRef.current.value = '';
    }
  };

  const schedulePreview: ScheduledProspectDraft[] = useMemo(() => {
    if (!isScheduleOpen || scheduleTargets.length === 0) return [];
    if (scheduleQueueMode === 'API') {
      if (!selectedScheduleMetaTemplate) return [];
      const bodyRaw =
        selectedScheduleMetaTemplate.bodyText || `[Modelo ${selectedScheduleMetaTemplate.name}]`;
      const bodyWithTokens = bodyRaw
        .replace(/\{\{1\}\}/g, '{primeiro_nome}')
        .replace(/\{\{2\}\}/g, '{link_cardapio}')
        .replace(/\{\{3\}\}/g, '{cliente}');
      const supportsMediaHeader =
        selectedScheduleMetaTemplate.headerFormat === 'IMAGE' ||
        selectedScheduleMetaTemplate.headerFormat === 'DOCUMENT';
      const metaTemplateAsProspectTemplate: CrmProspectTemplate = {
        id: encodeMetaQueueTemplateId(selectedScheduleMetaTemplate),
        nome: selectedScheduleMetaTemplate.name,
        campanhaCodigo: 'PROSPECCAO',
        mensagem: bodyWithTokens,
        active: true,
      };
      return buildProspectSchedule(scheduleTargets, [metaTemplateAsProspectTemplate], {
        mode: scheduleMode,
        startDateYyyyMmDd: scheduleDate,
        windowStartHHmm: windowStart,
        windowEndHHmm: windowEnd,
        minIntervalMin: minInterval,
        maxIntervalMin: maxInterval,
        dailyCap,
        alreadySentTodayCount: sentTodayCount,
        skipSundays,
        attachmentOverride: supportsMediaHeader ? scheduleAttachment : null,
      });
    }
    const chosenTemplates = usableTemplates.filter(t => scheduleTemplateIds.includes(t.id));
    const tpls = chosenTemplates.length > 0 ? chosenTemplates : usableTemplates.slice(0, 1);
    return buildProspectSchedule(scheduleTargets, tpls, {
      mode: scheduleMode,
      startDateYyyyMmDd: scheduleDate,
      windowStartHHmm: windowStart,
      windowEndHHmm: windowEnd,
      minIntervalMin: minInterval,
      maxIntervalMin: maxInterval,
      dailyCap,
      alreadySentTodayCount: sentTodayCount,
      skipSundays,
      attachmentOverride: scheduleAttachment,
    });
  }, [
    isScheduleOpen,
    scheduleTargets,
    scheduleQueueMode,
    selectedScheduleMetaTemplate,
    usableTemplates,
    scheduleTemplateIds,
    scheduleMode,
    scheduleDate,
    windowStart,
    windowEnd,
    minInterval,
    maxInterval,
    dailyCap,
    sentTodayCount,
    skipSundays,
    scheduleAttachment,
  ]);

  const handleConfirmSchedule = async () => {
    if (schedulePreview.length === 0) return;
    if (scheduleQueueMode === 'API' && (!selectedScheduleMetaTemplate || !scheduleConfirmApiCost)) {
      return;
    }
    setSavingSchedule(true);
    try {
      const loteEnvioId = `lote-${Date.now()}`;
      const nowIso = new Date().toISOString();
      const queuePayload: Array<Omit<CrmProspectQueueItem, 'id' | 'createdAt'>> =
        schedulePreview.map(d => ({
          prospectId: d.prospect.id,
          loteEnvioId,
          templateId: d.template.id,
          campanhaCodigo: d.campanhaCodigo,
          mensagemRenderizada: d.mensagemRenderizada,
          modoEnvio: scheduleQueueMode,
          status: 'PENDENTE',
          agendadoPara: d.agendadoParaIso,
          tentativas: 0,
          operadorNome: userProfile.nome || 'Equipe',
          ...(d.anexo
            ? {
                anexoUrl: d.anexo.url,
                anexoNome: d.anexo.nome,
                anexoMime: d.anexo.mime,
              }
            : {}),
        }));

      const updatedProspects: CrmProspect[] = schedulePreview.map(d => ({
        ...d.prospect,
        status: 'AGENDADO',
        templateId: d.template.id,
        updatedAt: nowIso,
      }));

      await onEnqueueBatch(queuePayload, updatedProspects);
      setIsScheduleOpen(false);
      setScheduleTargets([]);
      setSelectedAguardandoIds(new Set());
    } finally {
      setSavingSchedule(false);
    }
  };

  const handleDispatchQueueItem = async (item: CrmProspectQueueItem) => {
    const prospect = prospectById.get(item.prospectId);
    if (!prospect) return;
    if (item.anexoUrl && isImageAttachment(item.anexoMime, item.anexoNome)) {
      const copied = await copyAttachmentImageToClipboard(item.anexoUrl, item.anexoMime);
      if (copied) {
        setClipboardHint('Imagem copiada! Cole com Ctrl+V no WhatsApp.');
        window.setTimeout(() => setClipboardHint(null), 5000);
      }
    }
    openWhatsAppUrl(prospect.telefone, item.mensagemRenderizada);
    const nowIso = new Date().toISOString();
    await onUpdateQueueItem({
      ...item,
      status: 'ENVIADO',
      enviadoEm: nowIso,
      tentativas: item.tentativas + 1,
    });
    await onSaveProspect({
      ...prospect,
      status: prospect.status === 'PROMOVIDO' ? 'PROMOVIDO' : 'CONTATADO',
      templateId: item.templateId,
      ultimoContatoEm: nowIso,
      updatedAt: nowIso,
    });
    setSelectedFilaIds(prev => {
      const next = new Set(prev);
      next.delete(item.id);
      return next;
    });
  };

  const handleConfirmPromoteToFunnel = async (prospect: CrmProspect) => {
    if (!confirm(`Confirmar envio de "${prospect.nome}" para o Funil?`)) {
      return;
    }
    const activeForProspect = visibleQueueItems
      .filter(
        q =>
          q.prospectId === prospect.id &&
          (q.status === 'PENDENTE' || q.status === 'PRONTO' || q.status === 'PAUSADO')
      )
      .map(q => q.id);
    if (activeForProspect.length > 0 && onDeleteQueueItems) {
      await onDeleteQueueItems(activeForProspect);
    }
    await onPromoteToFunnel(prospect);
  };

  const handleBulkPromoteToFunnel = async (list: CrmProspect[]) => {
    const eligible = list.filter(p => p.status !== 'PROMOVIDO');
    if (eligible.length === 0) return;
    if (!confirm(`Confirmar envio de ${eligible.length} contato(s) para o Funil?`)) {
      return;
    }
    for (const p of eligible) {
      const activeForProspect = visibleQueueItems
        .filter(
          q =>
            q.prospectId === p.id &&
            (q.status === 'PENDENTE' || q.status === 'PRONTO' || q.status === 'PAUSADO')
        )
        .map(q => q.id);
      if (activeForProspect.length > 0 && onDeleteQueueItems) {
        await onDeleteQueueItems(activeForProspect);
      }
      await onPromoteToFunnel(p);
    }
    setSelectedContactadosIds(new Set());
  };

  const handleRemoveQueueItems = async (itemsToRemove: CrmProspectQueueItem[]) => {
    if (itemsToRemove.length === 0) return;
    const removeIdSet = new Set(itemsToRemove.map(q => q.id));

    if (onDeleteQueueItems) {
      await onDeleteQueueItems(Array.from(removeIdSet));
    } else if (itemsToRemove.length === 1) {
      await onUpdateQueueItem({ ...itemsToRemove[0], status: 'CANCELADO' });
    } else {
      await onBulkUpdateQueueStatus(Array.from(removeIdSet), 'CANCELADO');
    }

    const nowIso = new Date().toISOString();
    const touchedProspectIds = new Set(itemsToRemove.map(q => q.prospectId));
    for (const prospectId of touchedProspectIds) {
      const prospect = prospectById.get(prospectId);
      if (!prospect || prospect.status !== 'AGENDADO') continue;
      const hasOtherActive = visibleQueueItems.some(
        q =>
          q.prospectId === prospectId &&
          !removeIdSet.has(q.id) &&
          (q.status === 'PENDENTE' || q.status === 'PRONTO' || q.status === 'PAUSADO')
      );
      if (!hasOtherActive) {
        await onSaveProspect({
          ...prospect,
          status: 'NAO_CONTATADO',
          updatedAt: nowIso,
        });
      }
    }
    setSelectedFilaIds(prev => {
      const next = new Set(prev);
      removeIdSet.forEach(id => next.delete(id));
      return next;
    });
  };

  const handleReturnProspectsToAguardando = async (targetProspects: CrmProspect[]) => {
    if (targetProspects.length === 0) return;
    const idSet = new Set(targetProspects.map(p => p.id));
    const activeQueueIds = visibleQueueItems
      .filter(
        q =>
          idSet.has(q.prospectId) &&
          (q.status === 'PENDENTE' || q.status === 'PRONTO' || q.status === 'PAUSADO')
      )
      .map(q => q.id);
    if (activeQueueIds.length > 0 && onDeleteQueueItems) {
      await onDeleteQueueItems(activeQueueIds);
    }
    const nowIso = new Date().toISOString();
    for (const p of targetProspects) {
      await onSaveProspect({
        ...p,
        status: 'NAO_CONTATADO',
        updatedAt: nowIso,
      });
    }
    setSelectedContactadosIds(prev => {
      const next = new Set(prev);
      idSet.forEach(id => next.delete(id));
      return next;
    });
    setSelectedFunilIds(prev => {
      const next = new Set(prev);
      idSet.forEach(id => next.delete(id));
      return next;
    });
    setSelectedNaoContatarIds(prev => {
      const next = new Set(prev);
      idSet.forEach(id => next.delete(id));
      return next;
    });
  };

  const handleChangeContactedStatus = async (
    prospect: CrmProspect,
    nextStatus: ContactedStatusKey
  ) => {
    setOpenStatusMenuId(null);
    if (prospect.status === nextStatus) return;

    if (nextStatus === 'PROMOVIDO') {
      await handleConfirmPromoteToFunnel(prospect);
      return;
    }

    if (prospect.status === 'PROMOVIDO') {
      setLeaveFunilConfirmState({ prospect, nextStatus });
      return;
    }

    await onSaveProspect({
      ...prospect,
      status: nextStatus,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleBulkDeleteIds = async (ids: string[]) => {
    if (ids.length === 0) return;
    if (
      !confirm(
        `Excluir permanentemente ${ids.length} contato(s) selecionado(s)? Esta ação não pode ser desfeita.`
      )
    ) {
      return;
    }
    setBulkDeleting(true);
    try {
      const idSet = new Set(ids);
      const activeQueueIds = visibleQueueItems
        .filter(
          q =>
            idSet.has(q.prospectId) &&
            (q.status === 'PENDENTE' || q.status === 'PRONTO' || q.status === 'PAUSADO')
        )
        .map(q => q.id);
      if (activeQueueIds.length > 0 && onDeleteQueueItems) {
        await onDeleteQueueItems(activeQueueIds);
      }
      if (onBulkDeleteProspects) {
        await onBulkDeleteProspects(ids);
      } else {
        for (const id of ids) {
          await onDeleteProspect(id);
        }
      }
      setSelectedAguardandoIds(prev => {
        const next = new Set(prev);
        ids.forEach(id => next.delete(id));
        return next;
      });
      setSelectedFilaIds(prev => {
        const next = new Set(prev);
        activeQueueIds.forEach(id => next.delete(id));
        return next;
      });
      setSelectedContactadosIds(prev => {
        const next = new Set(prev);
        ids.forEach(id => next.delete(id));
        return next;
      });
      setSelectedFunilIds(prev => {
        const next = new Set(prev);
        ids.forEach(id => next.delete(id));
        return next;
      });
      setSelectedNaoContatarIds(prev => {
        const next = new Set(prev);
        ids.forEach(id => next.delete(id));
        return next;
      });
    } finally {
      setBulkDeleting(false);
    }
  };

  const handleEliminateCleanedProspects = async (ids: string[]) => {
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    const activeQueueIds = visibleQueueItems
      .filter(
        q =>
          idSet.has(q.prospectId) &&
          (q.status === 'PENDENTE' || q.status === 'PRONTO' || q.status === 'PAUSADO')
      )
      .map(q => q.id);
    if (activeQueueIds.length > 0 && onDeleteQueueItems) {
      await onDeleteQueueItems(activeQueueIds);
    }
    if (onBulkDeleteProspects) {
      await onBulkDeleteProspects(ids);
    } else {
      for (const id of ids) {
        await onDeleteProspect(id);
      }
    }
    setSelectedAguardandoIds(prev => {
      const next = new Set(prev);
      ids.forEach(id => next.delete(id));
      return next;
    });
  };

  const handleMarkCleanedAsDoNotContact = async (list: CrmProspect[]) => {
    if (list.length === 0) return;
    const nowIso = new Date().toISOString();
    for (const p of list) {
      await onSaveProspect({
        ...p,
        status: 'NAO_CONTATAR',
        updatedAt: nowIso,
      });
    }
    setSelectedAguardandoIds(prev => {
      const next = new Set(prev);
      list.forEach(p => next.delete(p.id));
      return next;
    });
  };

  const handleNormalizeCleanedProspects = async (updatedProspects: CrmProspect[]) => {
    if (updatedProspects.length === 0) return;
    if (onNormalizeProspects) {
      await onNormalizeProspects(updatedProspects);
    } else {
      for (const p of updatedProspects) {
        await onSaveProspect(p);
      }
    }
  };

  const openEditProspect = (p: CrmProspect) => {
    setOpenStatusMenuId(null);
    setEditingProspect(p);
    setEditNome(p.nome);
    setEditTelefone(p.telefone);
    setEditLote(p.loteOrigem);
    setEditStatus(p.status);
    setEditObservacoes(p.observacoes || '');
    setEditError(null);
  };

  const handleSaveEditedProspect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProspect) return;
    const trimmedName = editNome.trim();
    const normPhone = normalizePhoneForWhatsApp(editTelefone);
    const localLen = normPhone.startsWith('55') ? normPhone.slice(2).length : normPhone.length;
    if (!trimmedName) {
      setEditError('Informe o nome do contato.');
      return;
    }
    if (!normPhone || localLen < 10) {
      setEditError('Informe um WhatsApp válido com DDD (mínimo 10 dígitos).');
      return;
    }
    const duplicate = prospects.find(
      other => other.id !== editingProspect.id && other.telefoneNormalizado === normPhone
    );
    if (duplicate) {
      setEditError(`Já existe outro contato com este WhatsApp (${duplicate.nome}).`);
      return;
    }

    const baseEdits: Partial<CrmProspect> = {
      nome: trimmedName,
      telefone: formatPhoneBR(normPhone) || editTelefone.trim(),
      telefoneNormalizado: normPhone,
      loteOrigem: editLote.trim() || 'Manual',
      observacoes: editObservacoes.trim() || undefined,
    };

    if (
      editingProspect.status === 'PROMOVIDO' &&
      editStatus !== 'PROMOVIDO' &&
      (editStatus === 'CONTATADO' || editStatus === 'RESPONDEU' || editStatus === 'NAO_CONTATAR')
    ) {
      setEditingProspect(null);
      setLeaveFunilConfirmState({
        prospect: editingProspect,
        nextStatus: editStatus,
        pendingEdits: baseEdits,
      });
      return;
    }

    if (editingProspect.status !== 'PROMOVIDO' && editStatus === 'PROMOVIDO') {
      const target: CrmProspect = {
        ...editingProspect,
        ...baseEdits,
        updatedAt: new Date().toISOString(),
      };
      setEditingProspect(null);
      await handleConfirmPromoteToFunnel(target);
      return;
    }

    setSavingEdit(true);
    setEditError(null);
    try {
      await onSaveProspect({
        ...editingProspect,
        ...baseEdits,
        status: editStatus,
        updatedAt: new Date().toISOString(),
      });
      setEditingProspect(null);
    } catch (err: any) {
      setEditError(err?.message || 'Erro ao salvar alterações do contato.');
    } finally {
      setSavingEdit(false);
    }
  };

  const openEditQueueItem = (item: CrmProspectQueueItem) => {
    const dt = new Date(item.agendadoPara);
    const validDt = Number.isNaN(dt.getTime()) ? new Date() : dt;
    const yyyy = validDt.getFullYear();
    const mm = String(validDt.getMonth() + 1).padStart(2, '0');
    const dd = String(validDt.getDate()).padStart(2, '0');
    const hh = String(validDt.getHours()).padStart(2, '0');
    const min = String(validDt.getMinutes()).padStart(2, '0');

    const initialMode: CrmProspectQueueMode = item.modoEnvio === 'API' ? 'API' : 'ASSISTIDO';
    const explicitKey = parseMetaQueueTemplateKey(item.templateId);
    const explicitName = parseMetaQueueTemplateName(item.templateId);
    const matchedMeta =
      (explicitKey
        ? approvedMetaTemplates.find(t => `${t.name}::${t.language}` === explicitKey)
        : undefined) ||
      (explicitName ? approvedMetaTemplates.find(t => t.name === explicitName) : undefined);

    setEditingQueueItem(item);
    setEditQueueMode(initialMode);
    setEditQueueMetaKey(
      matchedMeta ? `${matchedMeta.name}::${matchedMeta.language}` : explicitKey || ''
    );
    setEditQueueDate(`${yyyy}-${mm}-${dd}`);
    setEditQueueTime(`${hh}:${min}`);
    setEditQueueTemplateId(item.templateId || '');
    setEditQueueCampanha(item.campanhaCodigo || '');
    setEditQueueMessage(item.mensagemRenderizada || '');
    setEditQueueStatus(item.status);
    setEditQueueAttachment(
      item.anexoUrl && item.anexoNome
        ? {
            url: item.anexoUrl,
            nome: item.anexoNome,
            mime: item.anexoMime || 'application/octet-stream',
            incluirLinkNaMensagem: item.mensagemRenderizada.includes(item.anexoUrl),
          }
        : null
    );
    setEditQueueError(null);
  };

  const handleEditQueueModeChange = (nextMode: CrmProspectQueueMode) => {
    setEditQueueMode(nextMode);
    setEditQueueError(null);
    if (nextMode === 'API') {
      if (approvedMetaTemplates.length === 0 && !loadingMetaTemplates) {
        void loadApprovedMetaTemplatesForSchedule();
      }
      return;
    }

    if (!editQueueTemplateId || editQueueTemplateId.startsWith('meta::')) {
      const firstTpl = usableTemplates[0];
      if (firstTpl) {
        setEditQueueTemplateId(firstTpl.id);
        setEditQueueCampanha(firstTpl.campanhaCodigo);
        const prospect = editingQueueItem ? prospectById.get(editingQueueItem.prospectId) : undefined;
        if (
          prospect &&
          (!editQueueMessage.trim() ||
            editQueueMessage.trim() === editMetaPreviewMessage.trim() ||
            editingQueueItem?.templateId?.startsWith('meta::'))
        ) {
          setEditQueueMessage(renderMessageForTemplate(prospect, firstTpl));
        }
      }
    }
  };

  const handleApplyTemplateToEditQueue = (tplId: string) => {
    setEditQueueTemplateId(tplId);
    if (!editingQueueItem) return;
    const tpl = usableTemplates.find(t => t.id === tplId);
    const prospect = prospectById.get(editingQueueItem.prospectId);
    if (!tpl || !prospect) return;
    setEditQueueCampanha(tpl.campanhaCodigo);
    setEditQueueMessage(renderMessageForTemplate(prospect, tpl));
    setEditQueueAttachment(tpl.anexo ? { ...tpl.anexo } : null);
  };

  const handleUploadEditQueueAttachment = async (file?: File | null) => {
    if (!file) return;
    setEditQueueError(null);
    setUploadingEditQueueFile(true);
    try {
      const uploaded = await SupabaseService.uploadCrmProspectAttachment(file);
      setEditQueueAttachment(uploaded);
    } catch (err: any) {
      setEditQueueError(err?.message || 'Falha ao enviar arquivo.');
    } finally {
      setUploadingEditQueueFile(false);
      if (editQueueFileInputRef.current) editQueueFileInputRef.current.value = '';
    }
  };

  const handleSaveEditedQueueItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingQueueItem) return;
    const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(editQueueDate.trim());
    const timeMatch = /^(\d{2}):(\d{2})$/.exec(editQueueTime.trim());
    if (!dateMatch || !timeMatch) {
      setEditQueueError('Informe uma data e horário válidos.');
      return;
    }
    const localDt = new Date(
      Number(dateMatch[1]),
      Number(dateMatch[2]) - 1,
      Number(dateMatch[3]),
      Number(timeMatch[1]),
      Number(timeMatch[2]),
      0,
      0
    );
    if (Number.isNaN(localDt.getTime())) {
      setEditQueueError('Data ou horário inválido.');
      return;
    }

    let nextTemplateId = '';
    let finalMessage = '';
    let finalAttachment: CrmProspectAttachment | null = editQueueAttachment;

    if (editQueueMode === 'API') {
      if (selectedEditMetaTemplate) {
        nextTemplateId = encodeMetaQueueTemplateId(selectedEditMetaTemplate);
        finalMessage =
          editMetaPreviewMessage.trim() ||
          selectedEditMetaTemplate.bodyText ||
          selectedEditMetaTemplate.name;
        const supportsMediaHeader =
          selectedEditMetaTemplate.headerFormat === 'IMAGE' ||
          selectedEditMetaTemplate.headerFormat === 'DOCUMENT';
        finalAttachment = supportsMediaHeader ? editQueueAttachment : null;
      } else if (editingQueueItem.templateId?.startsWith('meta::')) {
        nextTemplateId = editingQueueItem.templateId;
        finalMessage =
          editingQueueItem.mensagemRenderizada ||
          editQueueMessage.trim() ||
          parseMetaQueueTemplateName(editingQueueItem.templateId) ||
          'Modelo Meta';
      } else {
        setEditQueueError('Selecione um modelo aprovado pela Meta para salvar um envio no modo API.');
        return;
      }
    } else {
      const trimmedMsg = editQueueMessage.trim();
      if (!trimmedMsg) {
        setEditQueueError('A mensagem não pode ficar vazia.');
        return;
      }
      nextTemplateId =
        editQueueTemplateId && !editQueueTemplateId.startsWith('meta::')
          ? editQueueTemplateId
          : usableTemplates[0]?.id || 'manual';
      finalAttachment = editQueueAttachment;
      finalMessage = finalAttachment
        ? applyAttachmentToMessage(trimmedMsg, finalAttachment)
        : trimmedMsg;
    }

    setSavingEditQueue(true);
    setEditQueueError(null);
    try {
      const nowIso = new Date().toISOString();
      const updatedItem: CrmProspectQueueItem = {
        ...editingQueueItem,
        agendadoPara: localDt.toISOString(),
        modoEnvio: editQueueMode,
        templateId: nextTemplateId || editingQueueItem.templateId,
        campanhaCodigo: editQueueCampanha.trim().toUpperCase() || editingQueueItem.campanhaCodigo,
        mensagemRenderizada: finalMessage,
        status: editQueueStatus,
        enviadoEm:
          editQueueStatus === 'ENVIADO'
            ? editingQueueItem.enviadoEm || nowIso
            : undefined,
        erroUltimo: editQueueStatus === 'PENDENTE' ? undefined : editingQueueItem.erroUltimo,
        anexoUrl: finalAttachment?.url,
        anexoNome: finalAttachment?.nome,
        anexoMime: finalAttachment?.mime,
      };
      await onUpdateQueueItem(updatedItem);

      const prospect = prospectById.get(editingQueueItem.prospectId);
      if (prospect) {
        if (
          (editQueueStatus === 'PENDENTE' || editQueueStatus === 'PRONTO' || editQueueStatus === 'PAUSADO') &&
          prospect.status === 'NAO_CONTATADO'
        ) {
          await onSaveProspect({ ...prospect, status: 'AGENDADO', updatedAt: nowIso });
        } else if (editQueueStatus === 'ENVIADO' && prospect.status !== 'PROMOVIDO') {
          await onSaveProspect({
            ...prospect,
            status: 'CONTATADO',
            ultimoContatoEm: updatedItem.enviadoEm || nowIso,
            updatedAt: nowIso,
          });
        }
      }

      setEditingQueueItem(null);
    } catch (err: any) {
      setEditQueueError(err?.message || 'Erro ao salvar alterações do agendamento.');
    } finally {
      setSavingEditQueue(false);
    }
  };

  const handleDropOnStage = async (targetStage: KanbanStage) => {
    setDragOverStage(null);
    if (!dragPayload) return;
    const { stage: sourceStage, id } = dragPayload;
    setDragPayload(null);
    if (sourceStage === targetStage) return;

    const queueItem = sourceStage === 'FILA' ? activeFilaItems.find(q => q.id === id) : undefined;
    const sourceProspect =
      sourceStage === 'FILA'
        ? queueItem
          ? prospectById.get(queueItem.prospectId)
          : undefined
        : prospectById.get(id);

    if (sourceStage === 'AGUARDANDO' && targetStage === 'FILA') {
      if (sourceProspect) await handleQuickEnqueueProspects([sourceProspect]);
      return;
    }

    if (sourceStage === 'FILA' && targetStage === 'AGUARDANDO') {
      if (queueItem) await handleRemoveQueueItems([queueItem]);
      return;
    }

    if (sourceStage === 'AGUARDANDO' && targetStage === 'CONTACTADOS') {
      if (sourceProspect) openGuidedSender([sourceProspect]);
      return;
    }

    if (sourceStage === 'FILA' && targetStage === 'CONTACTADOS') {
      if (queueItem) await handleDispatchQueueItem(queueItem);
      return;
    }

    if (targetStage === 'NO_FUNIL') {
      if (sourceProspect) await handleConfirmPromoteToFunnel(sourceProspect);
      return;
    }

    if (targetStage === 'NAO_CONTATAR') {
      if (!sourceProspect) return;
      if (sourceStage === 'NO_FUNIL' || sourceProspect.status === 'PROMOVIDO') {
        setLeaveFunilConfirmState({ prospect: sourceProspect, nextStatus: 'NAO_CONTATAR' });
        return;
      }
      if (sourceStage === 'FILA' && queueItem) {
        await handleRemoveQueueItems([queueItem]);
      }
      await handleChangeContactedStatus(sourceProspect, 'NAO_CONTATAR');
      return;
    }

    if (targetStage === 'CONTACTADOS') {
      if (!sourceProspect) return;
      if (sourceStage === 'NO_FUNIL' || sourceProspect.status === 'PROMOVIDO') {
        setLeaveFunilConfirmState({ prospect: sourceProspect, nextStatus: 'CONTATADO' });
        return;
      }
      if (sourceStage === 'NAO_CONTATAR') {
        await handleChangeContactedStatus(sourceProspect, 'CONTATADO');
      }
      return;
    }

    if (
      (sourceStage === 'CONTACTADOS' || sourceStage === 'NO_FUNIL' || sourceStage === 'NAO_CONTATAR') &&
      (targetStage === 'AGUARDANDO' || targetStage === 'FILA')
    ) {
      if (sourceProspect) {
        setReturnConfirmState({ prospects: [sourceProspect], explicitTarget: targetStage });
      }
    }
  };

  const renderClickableStatusBadge = (p: CrmProspect) => {
    const key: ContactedStatusKey = isContactedStatusKey(p.status) ? p.status : 'CONTATADO';
    const meta = CONTACTED_STATUS_META[key];
    const isOpen = openStatusMenuId === p.id;
    return (
      <div className="relative shrink-0" onClick={e => e.stopPropagation()}>
        <button
          type="button"
          onClick={() => setOpenStatusMenuId(prev => (prev === p.id ? null : p.id))}
          title="Clique para alterar status"
          className={`px-2 py-0.5 rounded-full text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer hover:opacity-90 transition-opacity ${meta.badgeCls}`}
        >
          <span>{meta.label}</span>
          <ChevronDown className="w-3 h-3 opacity-85" />
        </button>
        {isOpen && (
          <div className="absolute right-0 mt-1 w-40 rounded-lg border border-slate-200 bg-white shadow-xl py-1 z-30">
            {(Object.entries(CONTACTED_STATUS_META) as Array<
              [ContactedStatusKey, (typeof CONTACTED_STATUS_META)[ContactedStatusKey]]
            >).map(([optKey, optMeta]) => (
              <button
                key={optKey}
                type="button"
                onClick={() => void handleChangeContactedStatus(p, optKey)}
                className={`w-full px-2.5 py-1.5 text-left text-xs flex items-center justify-between gap-2 hover:bg-slate-50 cursor-pointer ${
                  p.status === optKey ? 'font-bold text-slate-900' : 'text-slate-700'
                }`}
              >
                <span className="flex items-center gap-2">
                  <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${optMeta.dotCls}`} />
                  <span>{optMeta.label}</span>
                </span>
                {p.status === optKey && <span className="text-emerald-600 font-bold">✓</span>}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  };

  const renderUnifiedStatusBadge = (p: CrmProspect) => {
    if (p.status === 'NAO_CONTATADO') {
      return (
        <span className="px-2 py-0.5 rounded-full bg-blue-600 text-white text-[11px] font-bold shrink-0">
          Aguardando
        </span>
      );
    }
    if (p.status === 'AGENDADO') {
      const qItem = queueItemByProspectId.get(p.id);
      return (
        <span className="px-2 py-0.5 rounded-full bg-amber-500 text-white text-[11px] font-bold shrink-0">
          {qItem ? `Fila · ${formatDateTimeShortBR(qItem.agendadoPara)}` : 'Na Fila'}
        </span>
      );
    }
    return renderClickableStatusBadge(p);
  };

  const renderProspectArrows = (p: CrmProspect) => {
    const qItem = queueItemByProspectId.get(p.id);
    const isAguardando = p.status === 'NAO_CONTATADO';
    const isFila = p.status === 'AGENDADO';
    const isContacted = isContactedStatusKey(p.status);

    const canLeft = isFila || isContacted;
    const canRight = isAguardando || isFila || (isContacted && p.status !== 'PROMOVIDO');

    const leftTitle = isFila
      ? 'Voltar para Aguardando'
      : isContacted
        ? 'Retornar para Fila ou Aguardando'
        : '';
    const rightTitle = isAguardando
      ? 'Mover para Fila'
      : isFila
        ? 'Enviar e mover para Contatados'
        : isContacted && p.status !== 'PROMOVIDO'
          ? 'Enviar para o Funil'
          : 'Já está no Funil';

    return (
      <div className="flex items-center gap-1">
        <button
          type="button"
          disabled={!canLeft}
          onClick={() => {
            if (isFila && qItem) {
              void handleRemoveQueueItems([qItem]);
            } else if (isFila) {
              void handleReturnProspectsToAguardando([p]);
            } else if (isContacted) {
              setReturnConfirmState({ prospects: [p] });
            }
          }}
          title={leftTitle}
          aria-label={leftTitle || 'Etapa anterior'}
          className="p-1 rounded border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-30 disabled:cursor-default cursor-pointer text-slate-700 transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          disabled={!canRight}
          onClick={() => {
            if (isAguardando) {
              void handleQuickEnqueueProspects([p]);
            } else if (isFila && qItem) {
              void handleDispatchQueueItem(qItem);
            } else if (isFila) {
              openGuidedSender([p]);
            } else if (isContacted && p.status !== 'PROMOVIDO') {
              void handleConfirmPromoteToFunnel(p);
            }
          }}
          title={rightTitle}
          aria-label={rightTitle || 'Próxima etapa'}
          className={`p-1 rounded border disabled:opacity-30 disabled:cursor-default cursor-pointer transition-colors ${
            isContacted && canRight
              ? 'border-purple-300 bg-purple-50 hover:bg-purple-100 text-purple-700'
              : 'border-slate-200 bg-white hover:bg-slate-100 text-slate-700'
          }`}
        >
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  };

  const canDelete = canDeleteCrmRecords(userProfile.role);
  const nextDueItem = dueQueueItems[0];
  const nextDueProspect = nextDueItem ? prospectById.get(nextDueItem.prospectId) : undefined;

  const selectedAguardandoList = useMemo(
    () => aguardandoProspects.filter(p => selectedAguardandoIds.has(p.id)),
    [aguardandoProspects, selectedAguardandoIds]
  );
  const selectedFilaList = useMemo(
    () => activeFilaItems.filter(q => selectedFilaIds.has(q.id)),
    [activeFilaItems, selectedFilaIds]
  );
  const selectedContactadosList = useMemo(
    () => filteredContactedProspects.filter(p => selectedContactadosIds.has(p.id)),
    [filteredContactedProspects, selectedContactadosIds]
  );
  const selectedFunilList = useMemo(
    () => funilProspects.filter(p => selectedFunilIds.has(p.id)),
    [funilProspects, selectedFunilIds]
  );
  const selectedNaoContatarList = useMemo(
    () => naoContatarProspects.filter(p => selectedNaoContatarIds.has(p.id)),
    [naoContatarProspects, selectedNaoContatarIds]
  );

  const allAguardandoSelected =
    aguardandoProspects.length > 0 && selectedAguardandoList.length === aguardandoProspects.length;
  const someAguardandoSelected = selectedAguardandoList.length > 0 && !allAguardandoSelected;
  const handleToggleSelectAllAguardando = () => {
    if (allAguardandoSelected) {
      setSelectedAguardandoIds(new Set());
    } else {
      setSelectedAguardandoIds(new Set(aguardandoProspects.map(p => p.id)));
    }
  };

  const allFilaSelected =
    activeFilaItems.length > 0 && selectedFilaList.length === activeFilaItems.length;
  const someFilaSelected = selectedFilaList.length > 0 && !allFilaSelected;
  const handleToggleSelectAllFila = () => {
    if (allFilaSelected) {
      setSelectedFilaIds(new Set());
    } else {
      setSelectedFilaIds(new Set(activeFilaItems.map(q => q.id)));
    }
  };

  const allContactadosSelected =
    filteredContactedProspects.length > 0 &&
    selectedContactadosList.length === filteredContactedProspects.length;
  const someContactadosSelected = selectedContactadosList.length > 0 && !allContactadosSelected;
  const handleToggleSelectAllContactados = () => {
    if (allContactadosSelected) {
      setSelectedContactadosIds(new Set());
    } else {
      setSelectedContactadosIds(new Set(filteredContactedProspects.map(p => p.id)));
    }
  };

  const allFunilSelected =
    funilProspects.length > 0 && selectedFunilList.length === funilProspects.length;
  const someFunilSelected = selectedFunilList.length > 0 && !allFunilSelected;
  const handleToggleSelectAllFunil = () => {
    if (allFunilSelected) {
      setSelectedFunilIds(new Set());
    } else {
      setSelectedFunilIds(new Set(funilProspects.map(p => p.id)));
    }
  };

  const allNaoContatarSelected =
    naoContatarProspects.length > 0 &&
    selectedNaoContatarList.length === naoContatarProspects.length;
  const someNaoContatarSelected =
    selectedNaoContatarList.length > 0 && !allNaoContatarSelected;
  const handleToggleSelectAllNaoContatar = () => {
    if (allNaoContatarSelected) {
      setSelectedNaoContatarIds(new Set());
    } else {
      setSelectedNaoContatarIds(new Set(naoContatarProspects.map(p => p.id)));
    }
  };

  const { ref: prospToolbarRef, isCompact: isProspToolbarCompact } =
    useCompactToolbar<HTMLDivElement>({
      minViewportWidth: 768,
      deps: [viewMode, batchTemplateChoice, lotes.length, aguardandoProspects.length, showNaoContatar, naoContatarProspects.length],
    });

  return (
    <div className="flex-1 min-h-0 min-w-0 w-full max-w-full flex flex-col overflow-hidden">
      {/* Clipboard Toast Banner */}
      {clipboardHint && (
        <div className="px-3 py-1.5 sm:px-6 bg-amber-500 text-slate-950 text-xs font-bold flex items-center justify-between gap-2 shrink-0">
          <span>📋 {clipboardHint}</span>
          <button
            type="button"
            onClick={() => setClipboardHint(null)}
            className="p-0.5 rounded hover:bg-amber-400 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Live Due-Slot Alert Banner */}
      {nextDueItem && nextDueProspect && (
        <div className="px-3 py-2 sm:px-6 bg-emerald-600 text-white flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0 text-xs">
            <Bell className="w-4 h-4 shrink-0 animate-bounce" />
            <span className="font-bold truncate">
              {dueQueueItems.length} envio(s) agendado(s) pronto(s) agora — Próximo:{' '}
              <span className="underline">{nextDueProspect.nome}</span> ({formatDateTimeShortBR(nextDueItem.agendadoPara)})
            </span>
          </div>
          <button
            type="button"
            onClick={() => void handleDispatchQueueItem(nextDueItem)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white text-emerald-800 hover:bg-emerald-50 text-xs font-bold shadow-xs cursor-pointer shrink-0"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            <span>Abrir WhatsApp &amp; Marcar Enviado</span>
          </button>
        </div>
      )}

      {/* Compact Top Filter & Template Toolbar */}
      <div
        ref={prospToolbarRef}
        data-toolbar-compact={isProspToolbarCompact ? 'true' : 'false'}
        className="px-3 py-2 sm:px-6 bg-white/80 border-b border-[#e2e8f0] flex flex-col lg:flex-row lg:items-center justify-between gap-2 shrink-0 min-w-0"
      >
        <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
          <div className="flex-1 min-w-[180px] max-w-xs">
            <SearchInput
              value={searchTerm}
              onChange={setSearchTerm}
              placeholder="Buscar nome, telefone ou lote..."
            />
          </div>

          {lotes.length > 0 && (
            <div className="relative inline-flex items-center h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs shrink-0">
              <span className="text-slate-500 font-medium mr-1">Lote:</span>
              <select
                value={loteFilter}
                onChange={e => setLoteFilter(e.target.value)}
                aria-label="Filtrar por Lote"
                className="h-9 appearance-none bg-transparent pr-5 font-semibold text-slate-800 cursor-pointer focus:outline-none max-w-[150px]"
              >
                <option value="TODOS">Todos os lotes</option>
                {lotes.map(l => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
            </div>
          )}
        </div>

        <div data-toolbar-group className="flex flex-wrap items-center gap-2 shrink-0">
          <div
            className={`relative inline-flex items-center h-9 rounded-lg border px-2.5 text-xs shrink-0 transition-colors ${
              batchTemplateChoice !== 'ROTATE'
                ? 'border-blue-400 bg-blue-50/90 ring-1 ring-blue-200/80'
                : 'border-slate-300 bg-white'
            }`}
          >
            <span
              className={`font-medium mr-1 ${
                batchTemplateChoice !== 'ROTATE' ? 'text-blue-700 font-bold' : 'text-slate-500'
              }`}
            >
              Modelo:
            </span>
            <select
              value={batchTemplateChoice}
              onChange={e => setBatchTemplateChoice(e.target.value)}
              aria-label="Filtrar e selecionar Modelo de mensagem"
              className={`h-9 appearance-none bg-transparent pr-5 font-semibold cursor-pointer focus:outline-none max-w-[220px] ${
                batchTemplateChoice !== 'ROTATE' ? 'text-blue-950' : 'text-slate-800'
              }`}
            >
              <option value="ROTATE">Todos / Rodízio ({usableTemplates.length} modelos)</option>
              {selectableTemplates.map(t => (
                <option key={t.id} value={t.id}>
                  {t.nome}
                  {t.anexo ? ' (📎)' : ''}
                  {!t.active ? ' (inativo)' : ''}
                </option>
              ))}
            </select>
            <ChevronDown
              className={`w-3.5 h-3.5 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 ${
                batchTemplateChoice !== 'ROTATE' ? 'text-blue-600' : 'text-slate-400'
              }`}
            />
          </div>

          {batchTemplateChoice !== 'ROTATE' && (
            <button
              type="button"
              onClick={() => setBatchTemplateChoice('ROTATE')}
              title="Limpar filtro de Modelo"
              aria-label="Limpar filtro de Modelo"
              className="h-9 px-2 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 inline-flex items-center gap-1 text-[11px] font-bold cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowNaoContatar(prev => !prev)}
            title={
              showNaoContatar
                ? 'Ocultar coluna Não Contatar'
                : 'Mostrar coluna Não Contatar'
            }
            aria-label={
              showNaoContatar
                ? 'Ocultar coluna Não Contatar'
                : 'Mostrar coluna Não Contatar'
            }
            className={`toolbar-btn-h9 h-9 px-2.5 sm:px-3 rounded-lg text-xs font-semibold border cursor-pointer transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              showNaoContatar
                ? 'bg-rose-600 text-white border-rose-600'
                : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
            }`}
          >
            <Ban className="w-3.5 h-3.5 shrink-0" />
            <span className="toolbar-btn-label">
              {showNaoContatar ? 'Ocultar Não Contatar' : 'Ver Não Contatar'}
            </span>
            {naoContatarProspects.length > 0 && (
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono leading-none ${
                  showNaoContatar
                    ? 'bg-white/20 text-white'
                    : 'bg-rose-100 text-rose-800 border border-rose-200'
                }`}
              >
                {naoContatarProspects.length}
              </span>
            )}
          </button>

          {viewMode !== 'BOARD' && canUseApiQueue && (
            <button
              type="button"
              disabled={processingApiQueue || pendingApiFilaItems.length === 0}
              onClick={() => void handleProcessApiQueueNow()}
              title="Processar até 10 contatos da Fila API agora (para testes ou disparo imediato)"
              aria-label="Processar Fila API Agora"
              className="toolbar-btn-h9 h-9 inline-flex items-center justify-center gap-1.5 px-3 rounded-lg border border-emerald-400 bg-emerald-50 hover:bg-emerald-100 disabled:opacity-45 text-emerald-900 text-xs font-bold shadow-xs cursor-pointer shrink-0"
            >
              {processingApiQueue ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              ) : (
                <Send className="w-3.5 h-3.5 shrink-0" />
              )}
              <span className="toolbar-btn-label">Processar Fila API Agora</span>
              {pendingApiFilaItems.length > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-emerald-700 text-white text-[10px] font-mono">
                  {pendingApiFilaItems.length}
                </span>
              )}
            </button>
          )}

          {viewMode !== 'BOARD' && (
            <button
              type="button"
              disabled={aguardandoProspects.length === 0}
              onClick={() => setIsCleanupModalOpen(true)}
              title="Analisar e limpar contatos não-PF, já clientes, nomes estranhos e normalizar WhatsApp em Aguardando"
              aria-label="Higienizar contatos"
              className={`toolbar-btn-h9 h-9 inline-flex items-center justify-center gap-1.5 px-3 rounded-lg border text-xs font-bold shadow-xs cursor-pointer shrink-0 disabled:opacity-45 ${
                higienizarBadgeCount > 0
                  ? 'bg-amber-100 hover:bg-amber-200 border-amber-300 text-amber-900'
                  : 'bg-white hover:bg-slate-50 border-slate-300 text-slate-700'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span className="toolbar-btn-label">Higienizar</span>
              {higienizarBadgeCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-amber-700 text-white text-[10px] font-mono">
                  {higienizarBadgeCount}
                </span>
              )}
            </button>
          )}

        </div>
      </div>

      {apiQueueFeedback && (
        <div
          className={`mx-2.5 sm:mx-3 mt-2 px-3 py-2 rounded-lg border text-xs font-semibold flex items-center justify-between gap-2 shrink-0 ${
            apiQueueFeedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
              : apiQueueFeedback.type === 'warn'
              ? 'bg-amber-50 border-amber-300 text-amber-900'
              : 'bg-rose-50 border-rose-300 text-rose-900'
          }`}
        >
          <span>{apiQueueFeedback.text}</span>
          <button
            type="button"
            onClick={() => setApiQueueFeedback(null)}
            aria-label="Fechar aviso"
            className="p-0.5 hover:opacity-75 cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Content: BOARD (4 or 5 side-by-side Kanban columns) | CARDS | TABLE */}
      {viewMode === 'BOARD' ? (
        <div className="flex-1 min-h-0 min-w-0 w-full max-w-full overflow-y-auto md:overflow-y-hidden md:overflow-x-auto p-2.5 sm:p-3">
          <div className="flex flex-col md:flex-row gap-2 md:h-full w-full min-w-0">
            {/* COLUNA 1: Aguardando */}
            <section
              onDragOver={e => {
                e.preventDefault();
                setDragOverStage('AGUARDANDO');
              }}
              onDragLeave={() => setDragOverStage(prev => (prev === 'AGUARDANDO' ? null : prev))}
              onDrop={() => void handleDropOnStage('AGUARDANDO')}
              className={`bg-white border border-blue-200 rounded-xl flex flex-col w-full md:flex-1 md:min-w-0 md:h-full min-h-[320px] md:min-h-0 overflow-hidden shadow-2xs transition-shadow ${
                dragOverStage === 'AGUARDANDO' ? 'ring-2 ring-blue-400' : ''
              }`}
            >
              <div className="bg-blue-50/90 px-3 py-2 border-b border-blue-200 space-y-1.5 shrink-0">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <input
                      type="checkbox"
                      checked={allAguardandoSelected}
                      ref={el => {
                        if (el) el.indeterminate = someAguardandoSelected;
                      }}
                      disabled={aguardandoProspects.length === 0}
                      onChange={handleToggleSelectAllAguardando}
                      title={
                        allAguardandoSelected
                          ? 'Desmarcar todos de Aguardando'
                          : 'Selecionar todos de Aguardando'
                      }
                      aria-label={
                        allAguardandoSelected
                          ? 'Desmarcar todos de Aguardando'
                          : 'Selecionar todos de Aguardando'
                      }
                      className="rounded border-blue-300 text-blue-600 shrink-0 cursor-pointer disabled:opacity-40"
                    />
                    <span className="w-5 h-5 rounded-full bg-blue-600 text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                      1
                    </span>
                    <h3 className="text-xs font-bold text-slate-900 truncate">Aguardando</h3>
                  </div>
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-mono font-bold bg-white border border-blue-200 text-blue-800 shrink-0">
                    {aguardandoProspects.length.toLocaleString('pt-BR')}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1 text-[11px] min-h-[2rem]">
                  <span className="text-slate-500 font-medium">Selecionar:</span>
                  {[5, 10, 15, 20].map(n => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => handleSelectNextAguardando(n)}
                      className="px-1.5 py-0.5 rounded bg-white border border-slate-200 hover:bg-blue-100 hover:border-blue-300 text-slate-700 font-mono font-bold cursor-pointer"
                    >
                      {n}
                    </button>
                  ))}
                  {selectedAguardandoIds.size > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedAguardandoIds(new Set())}
                      className="px-1.5 py-0.5 rounded text-rose-600 hover:bg-rose-50 font-semibold cursor-pointer"
                    >
                      Limpar ({selectedAguardandoIds.size})
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={aguardandoProspects.length === 0}
                    onClick={() => setIsCleanupModalOpen(true)}
                    title="Analisar e eliminar contatos não-PF, já clientes, nomes estranhos e normalizar WhatsApp"
                    aria-label="Higienizar Aguardando"
                    className={`ml-auto inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold border cursor-pointer transition-colors disabled:opacity-45 shrink-0 ${
                      higienizarBadgeCount > 0
                        ? 'bg-amber-100 hover:bg-amber-200 border-amber-300 text-amber-900'
                        : 'bg-white hover:bg-blue-100 border-blue-200 text-blue-700'
                    }`}
                  >
                    <Sparkles className="w-3 h-3 shrink-0" />
                    <span>Higienizar</span>
                    {higienizarBadgeCount > 0 && (
                      <span className="px-1 rounded-full bg-amber-700 text-white text-[10px] font-mono">
                        {higienizarBadgeCount}
                      </span>
                    )}
                  </button>
                </div>
              </div>

              {selectedAguardandoList.length > 0 && (
                <div className="bg-blue-100/70 border-b border-blue-200 px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-1.5 shrink-0">
                  <span className="text-[11px] font-bold text-blue-900">
                    {selectedAguardandoList.length} sel.
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openGuidedSender(selectedAguardandoList)}
                      className="px-2 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer"
                    >
                      Enviar 1-a-1
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOpenScheduleModalFor(selectedAguardandoList)}
                      className="px-2 py-1 rounded-md bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-bold cursor-pointer"
                    >
                      Agendar
                    </button>
                    {canDelete && (
                      <button
                        type="button"
                        disabled={bulkDeleting}
                        onClick={() => void handleBulkDeleteIds(selectedAguardandoList.map(p => p.id))}
                        title="Excluir selecionados"
                        aria-label="Excluir selecionados"
                        className="p-1.5 rounded-md bg-rose-100 hover:bg-rose-200 text-rose-700 cursor-pointer disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              )}

              <div className="p-2 space-y-2 flex-1 min-h-0 overflow-y-auto bg-blue-50/25">
                {pagedAguardando.length === 0 ? (
                  <div className="py-10 text-center text-xs text-slate-400 italic space-y-2">
                    <p>
                      {prospects.length === 0
                        ? 'Nenhum contato importado ainda.'
                        : 'Nenhum contato aguardando.'}
                    </p>
                    {prospects.length === 0 && (
                      <button
                        type="button"
                        onClick={onOpenImportModal}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold not-italic cursor-pointer"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5" />
                        <span>Importar .xlsx</span>
                      </button>
                    )}
                  </div>
                ) : (
                  pagedAguardando.map(p => {
                    const isChecked = selectedAguardandoIds.has(p.id);
                    const isEditing = editingProspect?.id === p.id;
                    return (
                      <div
                        key={p.id}
                        draggable
                        onDragStart={() => setDragPayload({ stage: 'AGUARDANDO', id: p.id })}
                        onClick={() => openEditProspect(p)}
                        className={`rounded-xl border border-l-4 border-l-blue-500 p-2.5 space-y-2 cursor-pointer transition-colors ${
                          isEditing
                            ? 'border-brand-500 ring-2 ring-brand-500 bg-blue-50/60'
                            : isChecked
                              ? 'border-blue-500 bg-blue-50/50'
                              : 'border-slate-200 bg-white hover:border-blue-300'
                        }`}
                      >
                        <div className="flex items-start gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onClick={e => e.stopPropagation()}
                            onChange={() => toggleIdInSet(setSelectedAguardandoIds, p.id)}
                            aria-label={`Selecionar ${p.nome}`}
                            className="mt-0.5 rounded border-slate-300 text-blue-600 shrink-0 cursor-pointer"
                          />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-1.5 min-w-0">
                              <h4 title={p.nome} className="text-xs font-bold text-slate-900 truncate">
                                {p.nome}
                              </h4>
                              <span className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-[10px] text-slate-600 shrink-0 truncate max-w-[100px]">
                                {p.loteOrigem}
                              </span>
                            </div>
                            <p className="text-[11px] font-mono text-slate-500 truncate mt-0.5">
                              {p.telefone}
                              {p.observacoes ? ` · ${p.observacoes}` : ''}
                            </p>
                            {(() => {
                              const pills = renderChatTagPills(p.telefone, p.clienteExistenteId);
                              return pills ? (
                                <div className="flex flex-wrap items-center gap-1 mt-1">{pills}</div>
                              ) : null;
                            })()}
                          </div>
                        </div>

                        <div
                          onClick={e => e.stopPropagation()}
                          className="pt-1.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-1"
                        >
                          {renderProspectArrows(p)}
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openGuidedSender([p])}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-[11px] font-bold cursor-pointer"
                            >
                              <MessageCircle className="w-3 h-3" />
                              <span>Enviar</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleConfirmPromoteToFunnel(p)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-100 hover:bg-purple-100 text-slate-700 hover:text-purple-800 border border-slate-200 text-[11px] font-bold cursor-pointer"
                            >
                              <span>Funil →</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {aguardandoTotalPages > 1 && (
                <div className="px-2.5 py-1.5 border-t border-blue-200 bg-white flex items-center justify-between gap-2 text-[11px] shrink-0">
                  <span className="text-slate-500 font-mono">
                    Pág. {safeAguardandoPage}/{aguardandoTotalPages}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={safeAguardandoPage <= 1}
                      onClick={() => setAguardandoPage(p => Math.max(1, p - 1))}
                      aria-label="Página anterior Aguardando"
                      className="p-1 rounded border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={safeAguardandoPage >= aguardandoTotalPages}
                      onClick={() => setAguardandoPage(p => Math.min(aguardandoTotalPages, p + 1))}
                      aria-label="Próxima página Aguardando"
                      className="p-1 rounded border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </section>

            {/* COLUNA 2: Fila */}
            <section
              onDragOver={e => {
                e.preventDefault();
                setDragOverStage('FILA');
              }}
              onDragLeave={() => setDragOverStage(prev => (prev === 'FILA' ? null : prev))}
              onDrop={() => void handleDropOnStage('FILA')}
              className={`bg-white border border-amber-200 rounded-xl flex flex-col w-full md:flex-1 md:min-w-0 md:h-full min-h-[320px] md:min-h-0 overflow-hidden shadow-2xs transition-shadow ${
                dragOverStage === 'FILA' ? 'ring-2 ring-amber-400' : ''
              }`}
            >
              <div className="bg-amber-50/90 px-3 py-2 border-b border-amber-200 space-y-1.5 shrink-0">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <input
                      type="checkbox"
                      checked={allFilaSelected}
                      ref={el => {
                        if (el) el.indeterminate = someFilaSelected;
                      }}
                      disabled={activeFilaItems.length === 0}
                      onChange={handleToggleSelectAllFila}
                      title={allFilaSelected ? 'Desmarcar todos da Fila' : 'Selecionar todos da Fila'}
                      aria-label={allFilaSelected ? 'Desmarcar todos da Fila' : 'Selecionar todos da Fila'}
                      className="rounded border-amber-300 text-amber-600 shrink-0 cursor-pointer disabled:opacity-40"
                    />
                    <span className="w-5 h-5 rounded-full bg-amber-500 text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                      2
                    </span>
                    <h3 className="text-xs font-bold text-slate-900 truncate">Fila</h3>
                  </div>
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-mono font-bold bg-white border border-amber-200 text-amber-800 shrink-0">
                    {activeFilaItems.length}
                  </span>
                </div>

                {/* Natural-width Pausar Fila / Retomar Fila + Processar Fila API Agora */}
                <div className="flex flex-wrap items-center gap-1.5 min-h-[2rem]">
                  {allFilaPaused ? (
                    <button
                      type="button"
                      onClick={() => void onBulkUpdateQueueStatus(pausedFilaIds, 'PENDENTE')}
                      className="w-auto inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-emerald-300 bg-white hover:bg-emerald-50 text-emerald-800 text-xs font-bold cursor-pointer transition-colors"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>Retomar Fila</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={pendingFilaIds.length === 0}
                      onClick={() => void onBulkUpdateQueueStatus(pendingFilaIds, 'PAUSADO')}
                      className="w-auto inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-amber-300 bg-white hover:bg-amber-50 disabled:opacity-45 text-amber-900 text-xs font-bold cursor-pointer transition-colors"
                    >
                      <Pause className="w-3.5 h-3.5" />
                      <span>Pausar Fila</span>
                    </button>
                  )}

                  {canUseApiQueue && (
                    <button
                      type="button"
                      disabled={processingApiQueue || pendingApiFilaItems.length === 0}
                      onClick={() => void handleProcessApiQueueNow()}
                      title="Disparar agora até 10 contatos pendentes da Fila API (para testes ou envio imediato)"
                      aria-label="Processar Fila API Agora"
                      className="w-auto inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-emerald-400 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 text-white text-xs font-bold cursor-pointer transition-colors shadow-2xs"
                    >
                      {processingApiQueue ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                      ) : (
                        <Send className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span>Processar Fila API Agora</span>
                      {pendingApiFilaItems.length > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full bg-white/20 text-white text-[10px] font-mono leading-none">
                          {pendingApiFilaItems.length}
                        </span>
                      )}
                    </button>
                  )}
                </div>
              </div>

              {selectedFilaList.length > 0 && (
                <div className="bg-amber-100/70 border-b border-amber-200 px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-1.5 shrink-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-bold text-amber-900">
                      {selectedFilaList.length} sel.
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedFilaIds(new Set())}
                      className="text-[11px] text-rose-600 hover:underline font-semibold cursor-pointer"
                    >
                      Limpar
                    </button>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        const ids = selectedFilaList.map(q => q.id);
                        setSelectedFilaIds(new Set());
                        void onBulkUpdateQueueStatus(ids, 'PAUSADO');
                      }}
                      className="px-2 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 cursor-pointer"
                    >
                      Pausar
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const ids = selectedFilaList.map(q => q.id);
                        setSelectedFilaIds(new Set());
                        void onBulkUpdateQueueStatus(ids, 'PENDENTE');
                      }}
                      className="px-2 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 cursor-pointer"
                    >
                      Retomar
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleRemoveQueueItems(selectedFilaList)}
                      className="px-2 py-1 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold cursor-pointer"
                    >
                      ← Aguardando
                    </button>
                    {canDelete && (
                      <button
                        type="button"
                        disabled={bulkDeleting}
                        onClick={() =>
                          void handleBulkDeleteIds(
                            Array.from(new Set(selectedFilaList.map(q => q.prospectId)))
                          )
                        }
                        title="Excluir selecionados"
                        aria-label="Excluir selecionados"
                        className="p-1.5 rounded-md bg-rose-100 hover:bg-rose-200 text-rose-700 cursor-pointer disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              )}

              <div className="p-2 space-y-2 flex-1 min-h-0 overflow-y-auto bg-amber-50/25">
                {activeFilaItems.length === 0 ? (
                  <div className="py-10 text-center text-xs text-slate-400 italic">
                    Fila vazia. Use → ou arraste contatos da Coluna 1.
                  </div>
                ) : (
                  activeFilaItems.map(item => {
                    const prospect = prospectById.get(item.prospectId);
                    const isDue =
                      (item.status === 'PENDENTE' || item.status === 'PRONTO') &&
                      new Date(item.agendadoPara).getTime() <= nowMs;
                    const isPaused = item.status === 'PAUSADO';
                    const isChecked = selectedFilaIds.has(item.id);
                    const isEditingQueue = editingQueueItem?.id === item.id;

                    return (
                      <div
                        key={item.id}
                        draggable
                        onDragStart={() => setDragPayload({ stage: 'FILA', id: item.id })}
                        onClick={() => openEditQueueItem(item)}
                        className={`rounded-xl border border-l-4 p-2.5 space-y-2 cursor-pointer transition-colors ${
                          isEditingQueue
                            ? 'border-brand-500 ring-2 ring-brand-500 bg-amber-50/60 border-l-amber-500'
                            : isChecked
                              ? 'border-amber-500 bg-amber-50/40 border-l-amber-500'
                              : isPaused
                                ? 'border-slate-200 border-l-slate-400 bg-slate-50/80 opacity-80'
                                : isDue
                                  ? 'border-emerald-300 border-l-emerald-500 bg-emerald-50/40'
                                  : 'border-slate-200 border-l-amber-500 bg-white hover:border-amber-300'
                        }`}
                      >
                        <div className="flex items-start gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onClick={e => e.stopPropagation()}
                            onChange={() => toggleIdInSet(setSelectedFilaIds, item.id)}
                            aria-label={`Selecionar ${prospect?.nome || 'item da fila'}`}
                            className="mt-0.5 rounded border-slate-300 text-amber-600 shrink-0 cursor-pointer"
                          />
                          <div className="flex-1 min-w-0 flex items-start justify-between gap-1.5">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                {isDue && (
                                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                                )}
                                <h4
                                  title={prospect?.nome || 'Contato'}
                                  className="text-xs font-bold text-slate-900 truncate"
                                >
                                  {prospect?.nome || 'Contato'}
                                </h4>
                                {item.modoEnvio === 'API' && (
                                  <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-brand-50 text-brand-700 border border-brand-200 shrink-0">
                                    API Meta
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] font-mono text-slate-500 truncate">
                                {prospect?.telefone || '—'}
                              </p>
                            </div>
                            {isPaused ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-200 text-slate-700 shrink-0">
                                Pausado · {formatDateTimeShortBR(item.agendadoPara)}
                              </span>
                            ) : isDue ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-600 text-white shrink-0">
                                Agora · {formatDateTimeShortBR(item.agendadoPara)}
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200 shrink-0">
                                {formatDateTimeShortBR(item.agendadoPara)}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1 text-[10px]">
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 font-semibold text-slate-700 truncate max-w-[160px]">
                            {parseMetaQueueTemplateName(item.templateId)
                              ? `Meta: ${parseMetaQueueTemplateName(item.templateId)}`
                              : templateById.get(item.templateId)?.nome || item.campanhaCodigo}
                          </span>
                          {item.anexoNome && (
                            <a
                              href={item.anexoUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={e => e.stopPropagation()}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-50 border border-blue-200 text-blue-700 font-semibold hover:underline max-w-[140px] truncate"
                            >
                              <Paperclip className="w-2.5 h-2.5 shrink-0" />
                              <span className="truncate">{item.anexoNome}</span>
                            </a>
                          )}
                          {renderChatTagPills(prospect?.telefone, prospect?.clienteExistenteId)}
                        </div>
                        <p className="text-[11px] text-slate-600 line-clamp-1" title={item.mensagemRenderizada}>
                          {item.mensagemRenderizada}
                        </p>

                        <div
                          onClick={e => e.stopPropagation()}
                          className="pt-1.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-1"
                        >
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => void handleRemoveQueueItems([item])}
                              title="Voltar para Aguardando"
                              aria-label="Voltar para Aguardando"
                              className="p-1 rounded border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 cursor-pointer"
                            >
                              <ArrowLeft className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDispatchQueueItem(item)}
                              title="Enviar e mover para Contatados"
                              aria-label="Enviar e mover para Contatados"
                              className="p-1 rounded border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 cursor-pointer"
                            >
                              <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                void onUpdateQueueItem({
                                  ...item,
                                  status: isPaused ? 'PENDENTE' : 'PAUSADO',
                                })
                              }
                              title={isPaused ? 'Retomar envio' : 'Pausar envio'}
                              aria-label={isPaused ? 'Retomar envio' : 'Pausar envio'}
                              className="p-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 cursor-pointer"
                            >
                              {isPaused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDispatchQueueItem(item)}
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-bold cursor-pointer ${
                                isDue
                                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                  : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200'
                              }`}
                            >
                              <MessageCircle className="w-3 h-3 shrink-0" />
                              <span>Enviar</span>
                            </button>
                            {prospect && prospect.status !== 'PROMOVIDO' && (
                              <button
                                type="button"
                                onClick={() => void handleConfirmPromoteToFunnel(prospect)}
                                className="px-2 py-1 rounded-md border border-slate-200 bg-white hover:bg-purple-50 text-slate-700 hover:text-purple-800 text-[11px] font-bold cursor-pointer"
                              >
                                Funil →
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </section>

            {/* COLUNA 3: Contactados */}
            <section
              onDragOver={e => {
                e.preventDefault();
                setDragOverStage('CONTACTADOS');
              }}
              onDragLeave={() => setDragOverStage(prev => (prev === 'CONTACTADOS' ? null : prev))}
              onDrop={() => void handleDropOnStage('CONTACTADOS')}
              className={`bg-white border border-emerald-200 rounded-xl flex flex-col w-full md:flex-1 md:min-w-0 md:h-full min-h-[320px] md:min-h-0 overflow-hidden shadow-2xs transition-shadow ${
                dragOverStage === 'CONTACTADOS' ? 'ring-2 ring-emerald-400' : ''
              }`}
            >
              <div className="bg-emerald-50/90 px-3 py-2 border-b border-emerald-200 space-y-1.5 shrink-0">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <input
                      type="checkbox"
                      checked={allContactadosSelected}
                      ref={el => {
                        if (el) el.indeterminate = someContactadosSelected;
                      }}
                      disabled={filteredContactedProspects.length === 0}
                      onChange={handleToggleSelectAllContactados}
                      title={
                        allContactadosSelected
                          ? 'Desmarcar todos de Contatados'
                          : 'Selecionar todos de Contatados'
                      }
                      aria-label={
                        allContactadosSelected
                          ? 'Desmarcar todos de Contatados'
                          : 'Selecionar todos de Contatados'
                      }
                      className="rounded border-emerald-300 text-emerald-600 shrink-0 cursor-pointer disabled:opacity-40"
                    />
                    <span className="w-5 h-5 rounded-full bg-emerald-600 text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                      3
                    </span>
                    <h3 className="text-xs font-bold text-slate-900 truncate">Contatados</h3>
                  </div>
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-mono font-bold bg-white border border-emerald-200 text-emerald-800 shrink-0">
                    {filteredContactedProspects.length}
                  </span>
                </div>

                {/* Status do Contato dropdown filter */}
                <div className="flex items-center gap-2 min-h-[2rem]">
                  <label htmlFor="prospeccao-contacted-status-filter" className="text-[11px] font-semibold text-slate-600 shrink-0">
                    Status:
                  </label>
                  <div className="relative flex-1 min-w-0 h-9 flex items-center bg-white border border-slate-300 rounded-lg pl-2.5 pr-7 overflow-hidden">
                    <select
                      id="prospeccao-contacted-status-filter"
                      value={contactedStatusFilter}
                      onChange={e =>
                        setContactedStatusFilter(e.target.value as ContactedFilterOption)
                      }
                      className="w-full h-9 appearance-none bg-transparent text-xs font-semibold text-slate-800 cursor-pointer focus:outline-none truncate"
                    >
                      <option value="TODOS">Todos os status</option>
                      <option value="CONTATADO">Contatado</option>
                      <option value="RESPONDEU">Respondeu</option>
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
                  </div>
                </div>
              </div>

              {selectedContactadosList.length > 0 && (
                <div className="bg-emerald-100/70 border-b border-emerald-200 px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-1.5 shrink-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-bold text-emerald-900">
                      {selectedContactadosList.length} sel.
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedContactadosIds(new Set())}
                      className="text-[11px] text-rose-600 hover:underline font-semibold cursor-pointer"
                    >
                      Limpar
                    </button>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setReturnConfirmState({ prospects: selectedContactadosList })}
                      className="px-2 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 cursor-pointer"
                    >
                      ← Retornar
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleBulkPromoteToFunnel(selectedContactadosList)}
                      className="px-2 py-1 rounded-md bg-purple-600 hover:bg-purple-700 text-white text-[11px] font-bold cursor-pointer"
                    >
                      → Funil
                    </button>
                    {canDelete && (
                      <button
                        type="button"
                        disabled={bulkDeleting}
                        onClick={() => void handleBulkDeleteIds(selectedContactadosList.map(p => p.id))}
                        title="Excluir selecionados"
                        aria-label="Excluir selecionados"
                        className="p-1.5 rounded-md bg-rose-100 hover:bg-rose-200 text-rose-700 cursor-pointer disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              )}

              <div className="p-2 space-y-2 flex-1 min-h-0 overflow-y-auto bg-emerald-50/25">
                {pagedContactados.length === 0 ? (
                  <div className="py-10 text-center text-xs text-slate-400 italic">
                    Nenhum contato neste status.
                  </div>
                ) : (
                  pagedContactados.map(p => {
                    const key: ContactedStatusKey = isContactedStatusKey(p.status)
                      ? p.status
                      : 'CONTATADO';
                    const meta = CONTACTED_STATUS_META[key];
                    const isChecked = selectedContactadosIds.has(p.id);
                    const isEditing = editingProspect?.id === p.id;
                    return (
                      <div
                        key={p.id}
                        draggable
                        onDragStart={() => setDragPayload({ stage: 'CONTACTADOS', id: p.id })}
                        onClick={() => openEditProspect(p)}
                        className={`rounded-xl border border-l-4 ${meta.borderCls} p-2.5 space-y-2 cursor-pointer transition-colors ${
                          isEditing
                            ? 'border-brand-500 ring-2 ring-brand-500 bg-emerald-50/60'
                            : isChecked
                              ? 'border-emerald-500 bg-emerald-50/40'
                              : 'border-slate-200 bg-white hover:border-emerald-300'
                        }`}
                      >
                        <div className="flex items-start gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onClick={e => e.stopPropagation()}
                            onChange={() => toggleIdInSet(setSelectedContactadosIds, p.id)}
                            aria-label={`Selecionar ${p.nome}`}
                            className="mt-0.5 rounded border-slate-300 text-emerald-600 shrink-0 cursor-pointer"
                          />
                          <div className="flex-1 min-w-0 flex items-start justify-between gap-1.5">
                            <div className="min-w-0">
                              <h4 title={p.nome} className="text-xs font-bold text-slate-900 truncate">
                                {p.nome}
                              </h4>
                              <p className="text-[11px] font-mono text-slate-500 truncate">
                                {p.telefone}
                              </p>
                            </div>
                            {renderClickableStatusBadge(p)}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-slate-500">
                          <span className="truncate max-w-[150px]">{p.loteOrigem}</span>
                          {(() => {
                            const tplId = p.templateId || latestQueueTemplateByProspectId.get(p.id);
                            const metaName = parseMetaQueueTemplateName(tplId);
                            const tpl = tplId ? templateById.get(tplId) : undefined;
                            const label = metaName ? `Meta: ${metaName}` : tpl?.nome;
                            return label ? (
                              <span className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-[10px] font-semibold text-slate-700 truncate max-w-[140px]">
                                {label}
                              </span>
                            ) : null;
                          })()}
                          {(() => {
                            const sentAtIso = p.ultimoContatoEm || latestSentAtByProspectId.get(p.id);
                            return sentAtIso ? (
                              <span
                                title={`Enviado em ${formatDateTimeShortBR(sentAtIso)}`}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 font-mono shrink-0"
                              >
                                <Send className="w-2.5 h-2.5 shrink-0" />
                                <span>Enviado · {formatDateTimeShortBR(sentAtIso)}</span>
                              </span>
                            ) : null;
                          })()}
                          {renderChatTagPills(p.telefone, p.clienteExistenteId)}
                        </div>
                        {p.observacoes && (
                          <p className="text-[11px] text-slate-600 truncate" title={p.observacoes}>
                            {p.observacoes}
                          </p>
                        )}

                        <div
                          onClick={e => e.stopPropagation()}
                          className="pt-1.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-1"
                        >
                          {renderProspectArrows(p)}
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openGuidedSender([p])}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-[11px] font-bold cursor-pointer"
                            >
                              <MessageCircle className="w-3 h-3 shrink-0" />
                              <span>Reenviar</span>
                            </button>
                            {p.status === 'PROMOVIDO' ? (
                              <span className="text-[11px] font-bold text-purple-700 px-1">
                                ✓ No Funil
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => void handleConfirmPromoteToFunnel(p)}
                                title="Enviar para o Funil"
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-100 hover:bg-purple-100 text-slate-700 hover:text-purple-800 border border-slate-200 text-[11px] font-bold cursor-pointer"
                              >
                                <span>Funil →</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {contactadosTotalPages > 1 && (
                <div className="px-2.5 py-1.5 border-t border-emerald-200 bg-white flex items-center justify-between gap-2 text-[11px] shrink-0">
                  <span className="text-slate-500 font-mono">
                    Pág. {safeContactadosPage}/{contactadosTotalPages}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={safeContactadosPage <= 1}
                      onClick={() => setContactadosPage(p => Math.max(1, p - 1))}
                      aria-label="Página anterior Contatados"
                      className="p-1 rounded border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={safeContactadosPage >= contactadosTotalPages}
                      onClick={() => setContactadosPage(p => Math.min(contactadosTotalPages, p + 1))}
                      aria-label="Próxima página Contatados"
                      className="p-1 rounded border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </section>

            {/* COLUNA 4: No Funil */}
            <section
              onDragOver={e => {
                e.preventDefault();
                setDragOverStage('NO_FUNIL');
              }}
              onDragLeave={() => setDragOverStage(prev => (prev === 'NO_FUNIL' ? null : prev))}
              onDrop={() => void handleDropOnStage('NO_FUNIL')}
              className={`bg-white border border-purple-200 rounded-xl flex flex-col w-full md:flex-1 md:min-w-0 md:h-full min-h-[320px] md:min-h-0 overflow-hidden shadow-2xs transition-shadow ${
                dragOverStage === 'NO_FUNIL' ? 'ring-2 ring-purple-400' : ''
              }`}
            >
              <div className="bg-purple-50/90 px-3 py-2 border-b border-purple-200 space-y-1.5 shrink-0">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <input
                      type="checkbox"
                      checked={allFunilSelected}
                      ref={el => {
                        if (el) el.indeterminate = someFunilSelected;
                      }}
                      disabled={funilProspects.length === 0}
                      onChange={handleToggleSelectAllFunil}
                      title={
                        allFunilSelected
                          ? 'Desmarcar todos de No Funil'
                          : 'Selecionar todos de No Funil'
                      }
                      aria-label={
                        allFunilSelected
                          ? 'Desmarcar todos de No Funil'
                          : 'Selecionar todos de No Funil'
                      }
                      className="rounded border-purple-300 text-purple-600 shrink-0 cursor-pointer disabled:opacity-40"
                    />
                    <span className="w-5 h-5 rounded-full bg-purple-600 text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                      4
                    </span>
                    <h3 className="text-xs font-bold text-slate-900 truncate">No Funil</h3>
                  </div>
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-mono font-bold bg-white border border-purple-200 text-purple-800 shrink-0">
                    {funilProspects.length}
                  </span>
                </div>
                <div className="flex items-center min-h-[2rem] min-w-0 text-[11px] text-purple-900/80 font-medium">
                  <span className="truncate">Oportunidades já enviadas ao Funil</span>
                </div>
              </div>

              {selectedFunilList.length > 0 && (
                <div className="bg-purple-100/70 border-b border-purple-200 px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-1.5 shrink-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-bold text-purple-900">
                      {selectedFunilList.length} sel.
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedFunilIds(new Set())}
                      className="text-[11px] text-rose-600 hover:underline font-semibold cursor-pointer"
                    >
                      Limpar
                    </button>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setReturnConfirmState({ prospects: selectedFunilList })}
                      className="px-2 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 cursor-pointer"
                    >
                      ← Retornar
                    </button>
                    {canDelete && (
                      <button
                        type="button"
                        disabled={bulkDeleting}
                        onClick={() => void handleBulkDeleteIds(selectedFunilList.map(p => p.id))}
                        title="Excluir selecionados"
                        aria-label="Excluir selecionados"
                        className="p-1.5 rounded-md bg-rose-100 hover:bg-rose-200 text-rose-700 cursor-pointer disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              )}

              <div className="p-2 space-y-2 flex-1 min-h-0 overflow-y-auto bg-purple-50/25">
                {pagedFunil.length === 0 ? (
                  <div className="py-10 text-center text-xs text-slate-400 italic">
                    Nenhum contato no Funil.
                  </div>
                ) : (
                  pagedFunil.map(p => {
                    const isChecked = selectedFunilIds.has(p.id);
                    const isEditing = editingProspect?.id === p.id;
                    return (
                      <div
                        key={p.id}
                        draggable
                        onDragStart={() => setDragPayload({ stage: 'NO_FUNIL', id: p.id })}
                        onClick={() => openEditProspect(p)}
                        className={`rounded-xl border border-l-4 border-l-purple-500 p-2.5 space-y-2 cursor-pointer transition-colors ${
                          isEditing
                            ? 'border-brand-500 ring-2 ring-brand-500 bg-purple-50/60'
                            : isChecked
                              ? 'border-purple-500 bg-purple-50/40'
                              : 'border-slate-200 bg-white hover:border-purple-300'
                        }`}
                      >
                        <div className="flex items-start gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onClick={e => e.stopPropagation()}
                            onChange={() => toggleIdInSet(setSelectedFunilIds, p.id)}
                            aria-label={`Selecionar ${p.nome}`}
                            className="mt-0.5 rounded border-slate-300 text-purple-600 shrink-0 cursor-pointer"
                          />
                          <div className="flex-1 min-w-0 flex items-start justify-between gap-1.5">
                            <div className="min-w-0">
                              <h4 title={p.nome} className="text-xs font-bold text-slate-900 truncate">
                                {p.nome}
                              </h4>
                              <p className="text-[11px] font-mono text-slate-500 truncate">
                                {p.telefone}
                              </p>
                            </div>
                            {renderClickableStatusBadge(p)}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-slate-500">
                          <span className="truncate max-w-[150px]">{p.loteOrigem}</span>
                          {(() => {
                            const tplId = p.templateId || latestQueueTemplateByProspectId.get(p.id);
                            const metaName = parseMetaQueueTemplateName(tplId);
                            const tpl = tplId ? templateById.get(tplId) : undefined;
                            const label = metaName ? `Meta: ${metaName}` : tpl?.nome;
                            return label ? (
                              <span className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-[10px] font-semibold text-slate-700 truncate max-w-[140px]">
                                {label}
                              </span>
                            ) : null;
                          })()}
                          {(() => {
                            const sentAtIso = p.ultimoContatoEm || latestSentAtByProspectId.get(p.id);
                            return sentAtIso ? (
                              <span
                                title={`Enviado em ${formatDateTimeShortBR(sentAtIso)}`}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 font-mono shrink-0"
                              >
                                <Send className="w-2.5 h-2.5 shrink-0" />
                                <span>Enviado · {formatDateTimeShortBR(sentAtIso)}</span>
                              </span>
                            ) : null;
                          })()}
                          {renderChatTagPills(p.telefone, p.clienteExistenteId)}
                        </div>
                        {p.observacoes && (
                          <p className="text-[11px] text-slate-600 truncate" title={p.observacoes}>
                            {p.observacoes}
                          </p>
                        )}

                        <div
                          onClick={e => e.stopPropagation()}
                          className="pt-1.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-1"
                        >
                          {renderProspectArrows(p)}
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openGuidedSender([p])}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-[11px] font-bold cursor-pointer"
                            >
                              <MessageCircle className="w-3 h-3 shrink-0" />
                              <span>Reenviar</span>
                            </button>
                            <span className="text-[11px] font-bold text-purple-700 px-1">
                              ✓ No Funil
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {funilTotalPages > 1 && (
                <div className="px-2.5 py-1.5 border-t border-purple-200 bg-white flex items-center justify-between gap-2 text-[11px] shrink-0">
                  <span className="text-slate-500 font-mono">
                    Pág. {safeFunilPage}/{funilTotalPages}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={safeFunilPage <= 1}
                      onClick={() => setFunilPage(p => Math.max(1, p - 1))}
                      aria-label="Página anterior No Funil"
                      className="p-1 rounded border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={safeFunilPage >= funilTotalPages}
                      onClick={() => setFunilPage(p => Math.min(funilTotalPages, p + 1))}
                      aria-label="Próxima página No Funil"
                      className="p-1 rounded border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </section>

            {/* COLUNA 5: Não Contatar (escondida por default) */}
            {showNaoContatar && (
              <section
                onDragOver={e => {
                  e.preventDefault();
                  setDragOverStage('NAO_CONTATAR');
                }}
                onDragLeave={() => setDragOverStage(prev => (prev === 'NAO_CONTATAR' ? null : prev))}
                onDrop={() => void handleDropOnStage('NAO_CONTATAR')}
                className={`bg-white border border-rose-200 rounded-xl flex flex-col w-full md:flex-1 md:min-w-0 md:h-full min-h-[320px] md:min-h-0 overflow-hidden shadow-2xs transition-shadow ${
                  dragOverStage === 'NAO_CONTATAR' ? 'ring-2 ring-rose-400' : ''
                }`}
              >
                <div className="bg-rose-50/90 px-3 py-2 border-b border-rose-200 space-y-1.5 shrink-0">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={allNaoContatarSelected}
                        ref={el => {
                          if (el) el.indeterminate = someNaoContatarSelected;
                        }}
                        disabled={naoContatarProspects.length === 0}
                        onChange={handleToggleSelectAllNaoContatar}
                        title={
                          allNaoContatarSelected
                            ? 'Desmarcar todos de Não Contatar'
                            : 'Selecionar todos de Não Contatar'
                        }
                        aria-label={
                          allNaoContatarSelected
                            ? 'Desmarcar todos de Não Contatar'
                            : 'Selecionar todos de Não Contatar'
                        }
                        className="rounded border-rose-300 text-rose-600 shrink-0 cursor-pointer disabled:opacity-40"
                      />
                      <span className="w-5 h-5 rounded-full bg-rose-600 text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                        5
                      </span>
                      <h3 className="text-xs font-bold text-slate-900 truncate">Não Contatar</h3>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-mono font-bold bg-white border border-rose-200 text-rose-800">
                        {naoContatarProspects.length}
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowNaoContatar(false)}
                        title="Ocultar coluna Não Contatar"
                        aria-label="Ocultar coluna Não Contatar"
                        className="p-0.5 rounded text-rose-500 hover:text-rose-800 hover:bg-rose-100 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center min-h-[2rem] min-w-0 text-[11px] text-rose-900/80 font-medium">
                    <span className="truncate">Contatos bloqueados / opt-out</span>
                  </div>
                </div>

                {selectedNaoContatarList.length > 0 && (
                  <div className="bg-rose-100/70 border-b border-rose-200 px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-1.5 shrink-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-bold text-rose-900">
                        {selectedNaoContatarList.length} sel.
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedNaoContatarIds(new Set())}
                        className="text-[11px] text-rose-700 hover:underline font-semibold cursor-pointer"
                      >
                        Limpar
                      </button>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setReturnConfirmState({ prospects: selectedNaoContatarList })}
                        className="px-2 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 cursor-pointer"
                      >
                        ← Retornar
                      </button>
                      {canDelete && (
                        <button
                          type="button"
                          disabled={bulkDeleting}
                          onClick={() =>
                            void handleBulkDeleteIds(selectedNaoContatarList.map(p => p.id))
                          }
                          title="Excluir selecionados"
                          aria-label="Excluir selecionados"
                          className="p-1.5 rounded-md bg-rose-200 hover:bg-rose-300 text-rose-800 cursor-pointer disabled:opacity-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                )}

                <div className="p-2 space-y-2 flex-1 min-h-0 overflow-y-auto bg-rose-50/25">
                  {pagedNaoContatar.length === 0 ? (
                    <div className="py-10 text-center text-xs text-slate-400 italic">
                      Nenhum contato bloqueado.
                    </div>
                  ) : (
                    pagedNaoContatar.map(p => {
                      const isChecked = selectedNaoContatarIds.has(p.id);
                      const isEditing = editingProspect?.id === p.id;
                      return (
                        <div
                          key={p.id}
                          draggable
                          onDragStart={() => setDragPayload({ stage: 'NAO_CONTATAR', id: p.id })}
                          onClick={() => openEditProspect(p)}
                          className={`rounded-xl border border-l-4 border-l-rose-500 p-2.5 space-y-2 cursor-pointer transition-colors ${
                            isEditing
                              ? 'border-brand-500 ring-2 ring-brand-500 bg-rose-50/60'
                              : isChecked
                                ? 'border-rose-500 bg-rose-50/40'
                                : 'border-slate-200 bg-white hover:border-rose-300'
                          }`}
                        >
                          <div className="flex items-start gap-2 min-w-0">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onClick={e => e.stopPropagation()}
                              onChange={() => toggleIdInSet(setSelectedNaoContatarIds, p.id)}
                              aria-label={`Selecionar ${p.nome}`}
                              className="mt-0.5 rounded border-slate-300 text-rose-600 shrink-0 cursor-pointer"
                            />
                            <div className="flex-1 min-w-0 flex items-start justify-between gap-1.5">
                              <div className="min-w-0">
                                <h4 title={p.nome} className="text-xs font-bold text-slate-900 truncate">
                                  {p.nome}
                                </h4>
                                <p className="text-[11px] font-mono text-slate-500 truncate">
                                  {p.telefone}
                                </p>
                              </div>
                              {renderClickableStatusBadge(p)}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-slate-500">
                            <span className="truncate max-w-[150px]">{p.loteOrigem}</span>
                            {(() => {
                              const sentAtIso = p.ultimoContatoEm || latestSentAtByProspectId.get(p.id);
                              return sentAtIso ? (
                                <span
                                  title={`Enviado em ${formatDateTimeShortBR(sentAtIso)}`}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 font-mono shrink-0"
                                >
                                  <Send className="w-2.5 h-2.5 shrink-0" />
                                  <span>Enviado · {formatDateTimeShortBR(sentAtIso)}</span>
                                </span>
                              ) : null;
                            })()}
                            {renderChatTagPills(p.telefone, p.clienteExistenteId)}
                          </div>
                          {p.observacoes && (
                            <p className="text-[11px] text-slate-600 truncate" title={p.observacoes}>
                              {p.observacoes}
                            </p>
                          )}

                          <div
                            onClick={e => e.stopPropagation()}
                            className="pt-1.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-1"
                          >
                            {renderProspectArrows(p)}
                            <button
                              type="button"
                              onClick={() => void handleConfirmPromoteToFunnel(p)}
                              title="Enviar para o Funil"
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-100 hover:bg-purple-100 text-slate-700 hover:text-purple-800 border border-slate-200 text-[11px] font-bold cursor-pointer"
                            >
                              <span>Funil →</span>
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {naoContatarTotalPages > 1 && (
                  <div className="px-2.5 py-1.5 border-t border-rose-200 bg-white flex items-center justify-between gap-2 text-[11px] shrink-0">
                    <span className="text-slate-500 font-mono">
                      Pág. {safeNaoContatarPage}/{naoContatarTotalPages}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={safeNaoContatarPage <= 1}
                        onClick={() => setNaoContatarPage(p => Math.max(1, p - 1))}
                        aria-label="Página anterior Não Contatar"
                        className="p-1 rounded border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={safeNaoContatarPage >= naoContatarTotalPages}
                        onClick={() =>
                          setNaoContatarPage(p => Math.min(naoContatarTotalPages, p + 1))
                        }
                        aria-label="Próxima página Não Contatar"
                        className="p-1 rounded border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                      >
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </section>
            )}
          </div>
        </div>
      ) : (
        /* CARDS or TABLE unified views */
        <div className="flex-1 min-h-0 min-w-0 overflow-y-auto p-3 sm:p-5">
          {unifiedFilteredProspects.length === 0 ? (
            <div className="py-12 text-center bg-white border border-[#e2e8f0] rounded-xl text-slate-400 space-y-2">
              <FileSpreadsheet className="w-8 h-8 mx-auto text-emerald-500" />
              <p className="text-xs font-semibold text-slate-600">
                {prospects.length === 0
                  ? 'Nenhum contato de prospecção importado ainda.'
                  : 'Nenhum contato encontrado com este filtro.'}
              </p>
              {prospects.length === 0 && (
                <button
                  type="button"
                  onClick={onOpenImportModal}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>Importar Planilha (.xlsx)</span>
                </button>
              )}
            </div>
          ) : viewMode === 'CARDS' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-2.5">
              {pagedUnified.map(p => {
                const isEditingRow = editingProspect?.id === p.id;
                return (
                  <div
                    key={p.id}
                    onClick={() => openEditProspect(p)}
                    className={`bg-white border rounded-xl p-2.5 space-y-2 shadow-2xs transition-colors min-w-0 cursor-pointer ${
                      isEditingRow
                        ? 'border-brand-500 ring-2 ring-brand-500 bg-emerald-50/40'
                        : 'border-[#e2e8f0] hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2 min-w-0">
                      <div className="min-w-0">
                        <h4 title={p.nome} className="text-xs font-bold text-slate-900 truncate">
                          {p.nome}
                        </h4>
                        <p className="text-[11px] font-mono text-emerald-700 truncate">{p.telefone}</p>
                      </div>
                      {renderUnifiedStatusBadge(p)}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] text-slate-500">
                      <span className="truncate">Lote: {p.loteOrigem}</span>
                      {(() => {
                        const sentAtIso = p.ultimoContatoEm || latestSentAtByProspectId.get(p.id);
                        return sentAtIso ? (
                          <span
                            title={`Enviado em ${formatDateTimeShortBR(sentAtIso)}`}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 font-mono shrink-0"
                          >
                            <Send className="w-2.5 h-2.5 shrink-0" />
                            <span>Enviado · {formatDateTimeShortBR(sentAtIso)}</span>
                          </span>
                        ) : null;
                      })()}
                    </div>
                    {(() => {
                      const pills = renderChatTagPills(p.telefone, p.clienteExistenteId);
                      return pills ? (
                        <div className="flex flex-wrap items-center gap-1">{pills}</div>
                      ) : null;
                    })()}

                    <div
                      onClick={e => e.stopPropagation()}
                      className="pt-1.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-1"
                    >
                      {renderProspectArrows(p)}
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openGuidedSender([p])}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-[11px] font-bold cursor-pointer"
                        >
                          <MessageCircle className="w-3 h-3" />
                          <span>Enviar</span>
                        </button>
                        {p.status !== 'PROMOVIDO' && (
                          <button
                            type="button"
                            onClick={() => void handleConfirmPromoteToFunnel(p)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-purple-50 hover:bg-purple-100 text-purple-800 border border-purple-200 text-[11px] font-bold cursor-pointer"
                          >
                            <UserPlus className="w-3 h-3" />
                            <span>Funil</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="bg-white border border-[#e2e8f0] rounded-xl overflow-auto max-h-full max-w-full shadow-2xs">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 z-10 bg-emerald-50 border-b border-emerald-200 text-[11px] font-mono uppercase text-emerald-950">
                  <tr>
                    <th className="py-2 px-3 font-bold">Contato</th>
                    <th className="py-2 px-3 font-bold">WhatsApp</th>
                    <th className="py-2 px-3 font-bold">Lote</th>
                    <th className="py-2 px-3 font-bold text-center">Status</th>
                    <th className="py-2 px-3 font-bold">Último Contato</th>
                    <th className="py-2 px-3 font-bold text-right">Mover / Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pagedUnified.map(p => {
                    const isEditingRow = editingProspect?.id === p.id;
                    return (
                      <tr
                        key={p.id}
                        onClick={() => openEditProspect(p)}
                        className={`cursor-pointer transition-colors ${
                          isEditingRow ? 'bg-emerald-100/70' : 'hover:bg-slate-50/70'
                        }`}
                      >
                        <td className="py-2 px-3 font-bold text-slate-900">
                          <div>{p.nome}</div>
                          {(() => {
                            const pills = renderChatTagPills(p.telefone, p.clienteExistenteId);
                            return pills ? (
                              <div className="flex flex-wrap items-center gap-1 mt-1 font-normal">{pills}</div>
                            ) : null;
                          })()}
                        </td>
                        <td className="py-2 px-3 font-mono text-emerald-700 whitespace-nowrap">{p.telefone}</td>
                        <td className="py-2 px-3 text-slate-600">{p.loteOrigem}</td>
                        <td className="py-2 px-3 text-center">{renderUnifiedStatusBadge(p)}</td>
                        <td className="py-2 px-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                          {(() => {
                            const sentAtIso = p.ultimoContatoEm || latestSentAtByProspectId.get(p.id);
                            return sentAtIso ? (
                              <span
                                title={`Enviado em ${formatDateTimeShortBR(sentAtIso)}`}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 font-mono shrink-0"
                              >
                                <Send className="w-2.5 h-2.5 shrink-0" />
                                <span>Enviado · {formatDateTimeShortBR(sentAtIso)}</span>
                              </span>
                            ) : (
                              '—'
                            );
                          })()}
                        </td>
                        <td className="py-2 px-3 text-right whitespace-nowrap" onClick={e => e.stopPropagation()}>
                          <div className="inline-flex items-center gap-1.5">
                            {renderProspectArrows(p)}
                            <button
                              type="button"
                              onClick={() => openGuidedSender([p])}
                              className="px-2 py-1 rounded bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-[11px] font-bold cursor-pointer"
                            >
                              Enviar
                            </button>
                            {p.status !== 'PROMOVIDO' && (
                              <button
                                type="button"
                                onClick={() => void handleConfirmPromoteToFunnel(p)}
                                className="px-2 py-1 rounded bg-purple-600 hover:bg-purple-700 text-white text-[11px] font-bold cursor-pointer"
                              >
                                Funil
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {unifiedFilteredProspects.length > PAGE_SIZE && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
              <span>
                Mostrando {(safeFlatPage - 1) * PAGE_SIZE + 1}–
                {Math.min(safeFlatPage * PAGE_SIZE, unifiedFilteredProspects.length)} de{' '}
                {unifiedFilteredProspects.length}
              </span>
              <div className="inline-flex items-center gap-1">
                <button
                  type="button"
                  disabled={safeFlatPage <= 1}
                  onClick={() => setFlatPage(p => Math.max(1, p - 1))}
                  aria-label="Página anterior"
                  className="p-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <span className="px-2 font-mono font-semibold">
                  {safeFlatPage} / {flatTotalPages}
                </span>
                <button
                  type="button"
                  disabled={safeFlatPage >= flatTotalPages}
                  onClick={() => setFlatPage(p => Math.min(flatTotalPages, p + 1))}
                  aria-label="Próxima página"
                  className="p-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Confirmation Modal: Return from Contactados to 1st or 2nd column */}
      {returnConfirmState && (
        <div className="fixed inset-0 z-[80] bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4">
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-md p-4 space-y-3">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                <RotateCcw className="w-5 h-5" />
              </div>
              <div className="space-y-1 min-w-0">
                <h3 className="text-sm font-bold text-slate-900">
                  {returnConfirmState.explicitTarget === 'FILA'
                    ? 'Mover para a Fila?'
                    : returnConfirmState.explicitTarget === 'AGUARDANDO'
                      ? 'Mover para Aguardando?'
                      : `Retornar ${returnConfirmState.prospects.length > 1 ? `${returnConfirmState.prospects.length} contatos` : 'contato'}?`}
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {returnConfirmState.prospects.length === 1
                    ? `Confirma mover "${returnConfirmState.prospects[0].nome}" para uma etapa anterior?`
                    : `Confirma mover os ${returnConfirmState.prospects.length} contatos selecionados para uma etapa anterior?`}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => setReturnConfirmState(null)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer"
              >
                Cancelar
              </button>
              {(!returnConfirmState.explicitTarget ||
                returnConfirmState.explicitTarget === 'AGUARDANDO') && (
                <button
                  type="button"
                  disabled={confirmBusy}
                  onClick={async () => {
                    setConfirmBusy(true);
                    try {
                      await handleReturnProspectsToAguardando(returnConfirmState.prospects);
                      setReturnConfirmState(null);
                    } finally {
                      setConfirmBusy(false);
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                >
                  Mover p/ Aguardando (1ª)
                </button>
              )}
              {(!returnConfirmState.explicitTarget || returnConfirmState.explicitTarget === 'FILA') && (
                <button
                  type="button"
                  disabled={confirmBusy}
                  onClick={async () => {
                    setConfirmBusy(true);
                    try {
                      await handleQuickEnqueueProspects(returnConfirmState.prospects);
                      setReturnConfirmState(null);
                    } finally {
                      setConfirmBusy(false);
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                >
                  Mover p/ Fila (2ª)
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modal: Changing status FROM "No Funil" (PROMOVIDO) */}
      {leaveFunilConfirmState && (
        <div className="fixed inset-0 z-[80] bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4">
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-md p-4 space-y-3">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-purple-100 text-purple-700 flex items-center justify-center shrink-0">
                <RotateCcw className="w-5 h-5" />
              </div>
              <div className="space-y-1.5 min-w-0">
                <h3 className="text-sm font-bold text-slate-900">
                  Alterar status de &ldquo;No Funil&rdquo;?
                </h3>
                <div className="flex items-center gap-1.5 text-xs">
                  <span className="px-2 py-0.5 rounded-full font-bold bg-purple-600 text-white">
                    No Funil
                  </span>
                  <span className="text-slate-400">→</span>
                  <span
                    className={`px-2 py-0.5 rounded-full font-bold ${
                      CONTACTED_STATUS_META[leaveFunilConfirmState.nextStatus].badgeCls
                    }`}
                  >
                    {CONTACTED_STATUS_META[leaveFunilConfirmState.nextStatus].label}
                  </span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Este contato já está marcado como <strong>No Funil</strong>. Confirma alterar o status de &ldquo;
                  {leaveFunilConfirmState.prospect.nome}&rdquo; para{' '}
                  <strong>{CONTACTED_STATUS_META[leaveFunilConfirmState.nextStatus].label}</strong>?
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => setLeaveFunilConfirmState(null)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={confirmBusy}
                onClick={async () => {
                  setConfirmBusy(true);
                  try {
                    await onSaveProspect({
                      ...leaveFunilConfirmState.prospect,
                      ...(leaveFunilConfirmState.pendingEdits || {}),
                      status: leaveFunilConfirmState.nextStatus,
                      updatedAt: new Date().toISOString(),
                    });
                    setLeaveFunilConfirmState(null);
                  } finally {
                    setConfirmBusy(false);
                  }
                }}
                className="px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
              >
                Confirmar Alteração
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Guided 1-by-1 Sender Modal */}
      {guidedQueue && guidedQueue[guidedIdx] && (
        <div className="fixed inset-0 z-[70] bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4">
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-lg max-h-[92dvh] flex flex-col overflow-hidden">
            <div className="px-4 py-3 bg-[#f8f9ff] border-b border-slate-200 flex items-center justify-between shrink-0">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Enviar 1º Contato ({guidedIdx + 1} de {guidedQueue.length})
                </h3>
                <p className="text-[11px] text-slate-500">
                  {guidedQueue[guidedIdx].nome} • {guidedQueue[guidedIdx].telefone}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setGuidedQueue(null)}
                aria-label="Fechar envio"
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3 text-xs overflow-y-auto">
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Modelo de Mensagem</label>
                <div className="relative">
                  <select
                    value={guidedTemplateId}
                    onChange={e => handleGuidedTemplateChange(e.target.value)}
                    className="w-full h-9 appearance-none bg-white border border-slate-300 rounded-lg pl-3 pr-8 text-xs font-semibold cursor-pointer"
                  >
                    {usableTemplates.map(t => (
                      <option key={t.id} value={t.id}>
                        {t.nome} ({t.campanhaCodigo})
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                </div>
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Prévia da Mensagem</label>
                <textarea
                  rows={5}
                  value={guidedDraft}
                  onChange={e => setGuidedDraft(e.target.value)}
                  className="w-full p-3 bg-white border border-slate-300 rounded-lg leading-relaxed focus:outline-none focus:border-emerald-500"
                />
              </div>

              {/* Guided Modal File Attachment */}
              <div className="p-3 rounded-xl border border-slate-200 bg-slate-50/80 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-slate-800 flex items-center gap-1.5">
                    <Paperclip className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Anexar Arquivo (PDF, Imagem ou Vídeo — máx. 15 MB)</span>
                  </span>
                  <div>
                    <input
                      ref={guidedFileInputRef}
                      type="file"
                      accept={ACCEPTED_PROSPECT_ATTACHMENT_ATTR}
                      className="hidden"
                      onChange={e => void handleUploadGuidedAttachment(e.target.files?.[0])}
                    />
                    <button
                      type="button"
                      disabled={uploadingGuidedFile}
                      onClick={() => guidedFileInputRef.current?.click()}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-emerald-50 hover:border-emerald-300 text-slate-700 text-[11px] font-bold cursor-pointer disabled:opacity-50"
                    >
                      {uploadingGuidedFile ? (
                        <Loader2 className="w-3 h-3 animate-spin text-emerald-600" />
                      ) : (
                        <Paperclip className="w-3 h-3 text-emerald-600" />
                      )}
                      <span>
                        {uploadingGuidedFile
                          ? 'Enviando...'
                          : guidedAttachment
                            ? 'Trocar Arquivo'
                            : 'Anexar Arquivo'}
                      </span>
                    </button>
                  </div>
                </div>

                {guidedFileError && (
                  <p className="text-[11px] font-semibold text-rose-700">{guidedFileError}</p>
                )}

                {guidedAttachment ? (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-lg bg-white border border-slate-200">
                      <div className="flex items-center gap-2 min-w-0">
                        {isImageAttachment(guidedAttachment.mime, guidedAttachment.nome) ? (
                          <img
                            src={guidedAttachment.url}
                            alt={guidedAttachment.nome}
                            className="w-10 h-10 rounded object-cover border border-slate-200 shrink-0"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
                            <FileText className="w-4 h-4 text-emerald-700" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 truncate max-w-[200px]">
                            {guidedAttachment.nome}
                          </p>
                          <a
                            href={guidedAttachment.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[10px] text-sky-700 hover:underline"
                          >
                            <ExternalLink className="w-3 h-3" />
                            <span>Abrir</span>
                          </a>
                        </div>
                      </div>

                      <div className="flex items-center gap-1">
                        {isImageAttachment(guidedAttachment.mime, guidedAttachment.nome) ? (
                          <button
                            type="button"
                            onClick={() =>
                              void copyAttachmentImageToClipboard(
                                guidedAttachment.url,
                                guidedAttachment.mime,
                                guidedLocalFile
                              ).then(ok => {
                                if (ok) setClipboardHint('Imagem copiada! Cole com Ctrl+V no WhatsApp.');
                              })
                            }
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 text-[10px] font-bold cursor-pointer"
                          >
                            <Copy className="w-3 h-3" />
                            <span>Copiar Imagem</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              triggerAttachmentDownload(guidedAttachment.url, guidedAttachment.nome)
                            }
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 text-[10px] font-bold cursor-pointer"
                          >
                            <Download className="w-3 h-3" />
                            <span>Baixar</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setGuidedAttachment(null);
                            setGuidedLocalFile(null);
                          }}
                          className="p-1 rounded-md border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer"
                          title="Remover anexo"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={guidedAttachment.incluirLinkNaMensagem !== false}
                          onChange={e =>
                            setGuidedAttachment(prev =>
                              prev ? { ...prev, incluirLinkNaMensagem: e.target.checked } : prev
                            )
                          }
                          className="rounded border-slate-300 text-emerald-600"
                        />
                        <span>Incluir link do arquivo na mensagem</span>
                      </label>
                    </div>
                    <p className="text-[10px] text-slate-500">
                      Imagens são copiadas automaticamente ao abrir o WhatsApp — basta colar com <strong>Ctrl+V</strong>; PDFs/vídeos seguem como link clicável na mensagem.
                    </p>
                  </div>
                ) : (
                  <p className="text-[10px] text-slate-500">
                    Nenhum arquivo anexado. Opcionalmente anexe um catálogo PDF, cardápio em imagem ou vídeo.
                  </p>
                )}
              </div>
            </div>

            <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-2 shrink-0">
              <button
                type="button"
                onClick={() => advanceGuided(guidedIdx + 1)}
                className="px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer"
              >
                {guidedIdx + 1 < guidedQueue.length ? 'Pular este' : 'Fechar'}
              </button>
              <button
                type="button"
                onClick={() => void handleGuidedSendAndNext()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>
                  {guidedIdx + 1 < guidedQueue.length
                    ? 'Abrir WhatsApp & Próximo'
                    : 'Abrir WhatsApp & Concluir'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Schedule Cadence Modal */}
      {isScheduleOpen && (
        <div className="fixed inset-0 z-[70] bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4">
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[92dvh] flex flex-col overflow-hidden">
            <div className="px-4 py-3 bg-[#f8f9ff] border-b border-slate-200 flex items-center justify-between shrink-0">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Agendar Cadência ({scheduleTargets.length} contatos)
                </h3>
                <p className="text-[11px] text-slate-500">
                  Distribui os envios com variação aleatória de minutos; quando der a hora, o painel alerta para envio em 1 clique.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsScheduleOpen(false)}
                aria-label="Fechar agendamento"
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3.5 text-xs">
              {canUseApiQueue && (
                <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-800">1. Modo de Envio deste Lote</span>
                    <span className="text-[11px] font-mono text-slate-500">
                      Teto MARKETING: {monthlyMarketingUsed} / {whatsappConfig?.monthlyMarketingLimit ?? 200}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setScheduleQueueMode('ASSISTIDO')}
                      className={`text-left rounded-lg p-2.5 bg-white cursor-pointer ${
                        scheduleQueueMode === 'ASSISTIDO'
                          ? 'border-2 border-brand-600'
                          : 'border border-slate-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-bold text-slate-900">Envio Assistido</span>
                        <span className="font-bold text-emerald-700">R$ 0,00</span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Usa modelos de texto livre (disparo manual no WhatsApp Web/App).
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => setScheduleQueueMode('API')}
                      className={`text-left rounded-lg p-2.5 bg-white cursor-pointer ${
                        scheduleQueueMode === 'API'
                          ? 'border-2 border-brand-600'
                          : 'border border-slate-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-bold text-slate-900">API Oficial Meta</span>
                        <span className="font-semibold text-amber-700">Modelos Meta</span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Usa apenas modelos aprovados pela Meta (envio automático).
                      </p>
                    </button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setScheduleMode('WINDOW')}
                  className={`p-2.5 rounded-xl border text-left cursor-pointer ${
                    scheduleMode === 'WINDOW'
                      ? 'border-sky-500 bg-sky-50 text-sky-900'
                      : 'border-slate-200 bg-white text-slate-700'
                  }`}
                >
                  <div className="font-bold">Distribuir na Janela</div>
                  <div className="text-[11px] opacity-80">Espalha o lote entre hora início e fim</div>
                </button>
                <button
                  type="button"
                  onClick={() => setScheduleMode('INTERVAL')}
                  className={`p-2.5 rounded-xl border text-left cursor-pointer ${
                    scheduleMode === 'INTERVAL'
                      ? 'border-sky-500 bg-sky-50 text-sky-900'
                      : 'border-slate-200 bg-white text-slate-700'
                  }`}
                >
                  <div className="font-bold">Intervalo Aleatório</div>
                  <div className="text-[11px] opacity-80">Espaço de X a Y minutos entre envios</div>
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                <div>
                  <label className="text-[11px] font-semibold text-slate-700 block mb-1">Data Início</label>
                  <input
                    type="date"
                    value={scheduleDate}
                    onChange={e => setScheduleDate(e.target.value)}
                    className="w-full h-9 px-2 bg-white border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-slate-700 block mb-1">Início</label>
                  <input
                    type="time"
                    value={windowStart}
                    onChange={e => setWindowStart(e.target.value)}
                    className="w-full h-9 px-2 bg-white border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-slate-700 block mb-1">Fim</label>
                  <input
                    type="time"
                    value={windowEnd}
                    onChange={e => setWindowEnd(e.target.value)}
                    className="w-full h-9 px-2 bg-white border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                    {scheduleMode === 'INTERVAL' ? 'Mín. (min)' : 'Cap / Dia'}
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={scheduleMode === 'INTERVAL' ? minInterval : dailyCap}
                    onChange={e =>
                      scheduleMode === 'INTERVAL'
                        ? setMinInterval(Math.max(1, Number(e.target.value) || 5))
                        : setDailyCap(Math.max(1, Number(e.target.value) || 20))
                    }
                    className="w-full h-9 px-2 bg-white border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                    {scheduleMode === 'INTERVAL' ? 'Máx. (min)' : 'Cap / Dia'}
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={scheduleMode === 'INTERVAL' ? maxInterval : dailyCap}
                    onChange={e =>
                      scheduleMode === 'INTERVAL'
                        ? setMaxInterval(Math.max(minInterval, Number(e.target.value) || 15))
                        : setDailyCap(Math.max(1, Number(e.target.value) || 20))
                    }
                    disabled={scheduleMode === 'WINDOW'}
                    className="w-full h-9 px-2 bg-white border border-slate-300 rounded-lg font-mono disabled:opacity-50"
                  />
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-[11px] text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={skipSundays}
                  onChange={e => setSkipSundays(e.target.checked)}
                  className="rounded border-slate-300 text-sky-600"
                />
                <span>Pular domingos se o lote passar para os próximos dias</span>
              </label>

              {scheduleQueueMode === 'API' ? (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="font-bold text-slate-800">
                      Modelo Aprovado pela Meta para este lote:
                    </label>
                    <button
                      type="button"
                      disabled={loadingMetaTemplates}
                      onClick={() => void loadApprovedMetaTemplatesForSchedule()}
                      className="h-7 px-2.5 rounded-md border border-emerald-300 bg-white hover:bg-emerald-50 text-[11px] font-bold text-emerald-800 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3 h-3 ${loadingMetaTemplates ? 'animate-spin' : ''}`} />
                      <span>{loadingMetaTemplates ? 'Sincronizando...' : 'Sincronizar'}</span>
                    </button>
                  </div>

                  {metaTemplatesError && (
                    <p className="text-[11px] text-rose-700 font-semibold">{metaTemplatesError}</p>
                  )}

                  {approvedMetaTemplates.length === 0 ? (
                    <div className="rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-[11px] text-amber-950">
                      {loadingMetaTemplates
                        ? 'Consultando modelos aprovados na sua conta Meta...'
                        : 'Nenhum modelo aprovado encontrado na Meta WABA. Crie ou aprove um modelo em Configurar CRM → Canal WhatsApp.'}
                    </div>
                  ) : (
                    <>
                      <div className="relative h-9 flex items-center border border-slate-300 focus-within:border-emerald-500 rounded-lg bg-white pl-2.5 pr-8 overflow-hidden">
                        <select
                          value={
                            selectedScheduleMetaTemplate
                              ? `${selectedScheduleMetaTemplate.name}::${selectedScheduleMetaTemplate.language}`
                              : ''
                          }
                          onChange={e => setSelectedScheduleMetaKey(e.target.value)}
                          aria-label="Selecionar modelo aprovado pela Meta"
                          style={{
                            WebkitAppearance: 'none',
                            MozAppearance: 'none',
                            appearance: 'none',
                            backgroundImage: 'none',
                          }}
                          className="appearance-none bg-transparent py-1 text-xs font-semibold text-slate-800 focus:outline-none cursor-pointer min-w-0 w-full truncate"
                        >
                          {approvedMetaTemplates.map(tpl => (
                            <option
                              key={`${tpl.name}::${tpl.language}`}
                              value={`${tpl.name}::${tpl.language}`}
                            >
                              {tpl.name} • {tpl.category} • {tpl.language}
                            </option>
                          ))}
                        </select>
                        <ChevronDown className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                      </div>

                      {selectedScheduleMetaTemplate && (
                        <div className="rounded-lg border border-emerald-200 bg-white p-2.5 space-y-1 max-h-36 overflow-auto">
                          <span className="block text-[10px] font-mono font-bold uppercase tracking-wider text-emerald-800">
                            Prévia da mensagem ({selectedScheduleMetaTemplate.category} • {selectedScheduleMetaTemplate.language})
                          </span>
                          {selectedScheduleMetaTemplate.headerText && (
                            <p className="text-xs font-bold text-slate-900 whitespace-pre-wrap">
                              {selectedScheduleMetaTemplate.headerText}
                            </p>
                          )}
                          <p className="text-xs text-slate-800 whitespace-pre-wrap leading-relaxed">
                            {schedulePreview[0]?.mensagemRenderizada ||
                              selectedScheduleMetaTemplate.bodyText ||
                              selectedScheduleMetaTemplate.name}
                          </p>
                          {selectedScheduleMetaTemplate.footerText && (
                            <p className="text-[11px] text-slate-500 whitespace-pre-wrap">
                              {selectedScheduleMetaTemplate.footerText}
                            </p>
                          )}
                        </div>
                      )}
                    </>
                  )}
                </div>
              ) : (
                <div className="space-y-1.5">
                  <label className="font-semibold text-slate-700 block">
                    Modelos para usar / rotacionar neste lote:
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {usableTemplates.map(t => {
                      const checked = scheduleTemplateIds.includes(t.id);
                      return (
                        <label
                          key={t.id}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                            checked
                              ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                              : 'bg-white border-slate-200 text-slate-600'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setScheduleTemplateIds(prev =>
                                prev.includes(t.id)
                                  ? prev.length > 1
                                    ? prev.filter(x => x !== t.id)
                                    : prev
                                  : [...prev, t.id]
                              )
                            }
                            className="rounded border-slate-300 text-emerald-600"
                          />
                          <span>{t.nome}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              {(scheduleQueueMode === 'ASSISTIDO' ||
                selectedScheduleMetaTemplate?.headerFormat === 'IMAGE' ||
                selectedScheduleMetaTemplate?.headerFormat === 'DOCUMENT') && (
                <div className="p-2.5 rounded-xl border border-slate-200 bg-slate-50/80 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-slate-800 flex items-center gap-1.5">
                      <Paperclip className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Anexo para este Lote (opcional — sobrepõe anexo do modelo)</span>
                    </span>
                    <div className="flex items-center gap-1.5">
                      <input
                        ref={scheduleFileInputRef}
                        type="file"
                        accept={ACCEPTED_PROSPECT_ATTACHMENT_ATTR}
                        className="hidden"
                        onChange={e => void handleUploadScheduleAttachment(e.target.files?.[0])}
                      />
                      <button
                        type="button"
                        disabled={uploadingScheduleFile}
                        onClick={() => scheduleFileInputRef.current?.click()}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-emerald-50 text-slate-700 text-[11px] font-bold cursor-pointer disabled:opacity-50"
                      >
                        {uploadingScheduleFile ? (
                          <Loader2 className="w-3 h-3 animate-spin text-emerald-600" />
                        ) : (
                          <Paperclip className="w-3 h-3 text-emerald-600" />
                        )}
                        <span>
                          {uploadingScheduleFile
                            ? 'Enviando...'
                            : scheduleAttachment
                              ? 'Trocar'
                              : 'Anexar Arquivo'}
                        </span>
                      </button>
                      {scheduleAttachment && (
                        <button
                          type="button"
                          onClick={() => setScheduleAttachment(null)}
                          className="px-2 py-1 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 text-[11px] font-semibold cursor-pointer"
                        >
                          Remover
                        </button>
                      )}
                    </div>
                  </div>
                  {scheduleFileError && (
                    <p className="text-[11px] text-rose-700 font-semibold">{scheduleFileError}</p>
                  )}
                  {scheduleAttachment && (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] bg-white border border-slate-200 rounded-lg px-2.5 py-1.5">
                      <span className="font-semibold text-slate-800 truncate">{scheduleAttachment.nome}</span>
                      <label className="inline-flex items-center gap-1.5 text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={scheduleAttachment.incluirLinkNaMensagem !== false}
                          onChange={e =>
                            setScheduleAttachment(prev =>
                              prev ? { ...prev, incluirLinkNaMensagem: e.target.checked } : prev
                            )
                          }
                          className="rounded border-slate-300 text-emerald-600"
                        />
                        <span>Incluir link na mensagem</span>
                      </label>
                    </div>
                  )}
                </div>
              )}

              {scheduleQueueMode === 'API' && selectedScheduleMetaTemplate && (
                <div className="rounded-lg border border-amber-300 bg-amber-50 p-2.5 space-y-1.5 text-amber-950">
                  <p className="text-[11px]">
                    {selectedScheduleMetaTemplate.category === 'UTILITY' ? (
                      <>
                        <strong>Estimativa de tarifa Meta:</strong> {schedulePreview.length} contato(s) × modelo UTILITY ≈ R${' '}
                        {formatCurrencyBR(schedulePreview.length * 0.04)}.
                      </>
                    ) : (
                      <>
                        <strong>Estimativa de tarifa Meta:</strong> {schedulePreview.length} contato(s) × modelo MARKETING = R${' '}
                        {formatCurrencyBR(schedulePreview.length * 0.3)} a R${' '}
                        {formatCurrencyBR(schedulePreview.length * 0.42)}.
                      </>
                    )}
                  </p>
                  <label className="flex items-center gap-2 text-[11px] font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={scheduleConfirmApiCost}
                      onChange={e => setScheduleConfirmApiCost(e.target.checked)}
                      className="accent-brand-600"
                    />
                    <span>
                      Confirmo o envio automático via API Meta ({selectedScheduleMetaTemplate.name}).
                    </span>
                  </label>
                </div>
              )}

              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-700">
                  Prévia dos Horários Agendados ({schedulePreview.length})
                </div>
                <div className="max-h-48 overflow-y-auto divide-y divide-slate-100">
                  {schedulePreview.map(d => (
                    <div key={d.prospect.id} className="px-3 py-1.5 flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-mono font-bold text-sky-800 shrink-0">
                        {formatDateTimeShortBR(d.agendadoParaIso)}
                      </span>
                      <span className="font-semibold text-slate-900 truncate flex-1">{d.prospect.nome}</span>
                      {d.anexo && (
                        <span
                          title={d.anexo.nome}
                          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] shrink-0"
                        >
                          <Paperclip className="w-2.5 h-2.5" />
                        </span>
                      )}
                      <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] shrink-0">
                        {d.template.nome}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setIsScheduleOpen(false)}
                className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={
                  savingSchedule ||
                  schedulePreview.length === 0 ||
                  (scheduleQueueMode === 'API' &&
                    (!selectedScheduleMetaTemplate || !scheduleConfirmApiCost))
                }
                onClick={() => void handleConfirmSchedule()}
                className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
              >
                {savingSchedule
                  ? 'Agendando...'
                  : `Confirmar Agendamento (${schedulePreview.length})`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Prospect Modal */}
      {editingProspect && (
        <div className="fixed inset-0 z-[70] bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4">
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-md max-h-[92dvh] flex flex-col overflow-hidden">
            <div className="px-4 py-3 bg-[#f8f9ff] border-b border-slate-200 flex items-center justify-between shrink-0">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900 truncate">
                  Editar Contato (Prospecção)
                </h3>
                <p className="text-[11px] text-slate-500 truncate">{editingProspect.telefone}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditingProspect(null)}
                aria-label="Fechar edição"
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={e => void handleSaveEditedProspect(e)} className="p-4 space-y-3 text-xs overflow-y-auto">
              {editError && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 font-semibold">
                  {editError}
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Nome</label>
                <input
                  type="text"
                  required
                  value={editNome}
                  onChange={e => setEditNome(e.target.value)}
                  className="w-full h-9 px-3 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-brand-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">WhatsApp</label>
                  <input
                    type="text"
                    required
                    value={editTelefone}
                    onChange={e => setEditTelefone(e.target.value)}
                    className="w-full h-9 px-3 bg-white border border-slate-300 rounded-lg font-mono focus:outline-none focus:border-brand-500"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Status</label>
                  <div className="relative">
                    <select
                      value={editStatus}
                      onChange={e => setEditStatus(e.target.value as CrmProspectStatus)}
                      className="w-full h-9 appearance-none bg-white border border-slate-300 rounded-lg pl-2.5 pr-7 text-xs font-semibold cursor-pointer"
                    >
                      <option value="NAO_CONTATADO">Não Contatado</option>
                      <option value="AGENDADO">Agendado</option>
                      <option value="CONTATADO">Contatado</option>
                      <option value="RESPONDEU">Respondeu</option>
                      <option value="PROMOVIDO">No Funil</option>
                      <option value="NAO_CONTATAR">Não Contatar</option>
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
                  </div>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Lote de Origem</label>
                <input
                  type="text"
                  value={editLote}
                  onChange={e => setEditLote(e.target.value)}
                  className="w-full h-9 px-3 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-brand-500"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Observações</label>
                <textarea
                  rows={3}
                  value={editObservacoes}
                  onChange={e => setEditObservacoes(e.target.value)}
                  placeholder="Anotações sobre este contato..."
                  className="w-full p-2.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-brand-500"
                />
              </div>

              <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                {canDelete ? (
                  <button
                    type="button"
                    onClick={() => {
                      const target = editingProspect;
                      if (confirm(`Excluir o prospect "${target.nome}"?`)) {
                        setEditingProspect(null);
                        void onDeleteProspect(target.id);
                      }
                    }}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Excluir</span>
                  </button>
                ) : (
                  <div />
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingProspect(null)}
                    className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-bold cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={savingEdit}
                    className="px-4 py-2 rounded-lg bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white font-bold cursor-pointer"
                  >
                    {savingEdit ? 'Salvando...' : 'Salvar Alterações'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Queue Item Modal */}
      {editingQueueItem && (
        <div className="fixed inset-0 z-[70] bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4">
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-lg max-h-[92dvh] flex flex-col overflow-hidden">
            <div className="px-4 py-3 bg-[#f8f9ff] border-b border-slate-200 flex items-center justify-between shrink-0">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900 truncate">
                  Editar Envio Agendado
                </h3>
                <p className="text-[11px] text-slate-500 truncate">
                  {prospectById.get(editingQueueItem.prospectId)?.nome || 'Contato'} •{' '}
                  {prospectById.get(editingQueueItem.prospectId)?.telefone || '—'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingQueueItem(null)}
                aria-label="Fechar edição de agendamento"
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={e => void handleSaveEditedQueueItem(e)} className="p-4 space-y-3 text-xs overflow-y-auto">
              {editQueueError && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 font-semibold">
                  {editQueueError}
                </div>
              )}

              {(canUseApiQueue || editingQueueItem.modoEnvio === 'API') && (
                <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-800">Modo de Envio</span>
                    {editQueueMode === 'API' && (
                      <span className="text-[11px] font-mono text-slate-500">
                        Teto MARKETING: {monthlyMarketingUsed} / {whatsappConfig?.monthlyMarketingLimit ?? 200}
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => handleEditQueueModeChange('ASSISTIDO')}
                      className={`text-left rounded-lg p-2 bg-white cursor-pointer ${
                        editQueueMode === 'ASSISTIDO'
                          ? 'border-2 border-brand-600'
                          : 'border border-slate-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-bold text-slate-900">Envio Assistido</span>
                        <span className="font-bold text-emerald-700">R$ 0,00</span>
                      </div>
                      <p className="text-[10px] text-slate-500 mt-0.5">
                        Texto livre no WhatsApp Web/App.
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleEditQueueModeChange('API')}
                      className={`text-left rounded-lg p-2 bg-white cursor-pointer ${
                        editQueueMode === 'API'
                          ? 'border-2 border-brand-600'
                          : 'border border-slate-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-bold text-slate-900">API Oficial Meta</span>
                        <span className="font-semibold text-amber-700">Modelos Meta</span>
                      </div>
                      <p className="text-[10px] text-slate-500 mt-0.5">
                        Modelo aprovado pela Meta (automático).
                      </p>
                    </button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Data</label>
                  <input
                    type="date"
                    required
                    value={editQueueDate}
                    onChange={e => setEditQueueDate(e.target.value)}
                    className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Horário</label>
                  <input
                    type="time"
                    required
                    value={editQueueTime}
                    onChange={e => setEditQueueTime(e.target.value)}
                    className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="block font-semibold text-slate-700 mb-1">Status</label>
                  <div className="relative h-9 flex items-center border border-slate-300 rounded-lg bg-white pl-2.5 pr-7 overflow-hidden">
                    <select
                      value={editQueueStatus}
                      onChange={e => setEditQueueStatus(e.target.value as CrmProspectQueueStatus)}
                      className="w-full appearance-none bg-transparent py-1 text-xs font-semibold cursor-pointer focus:outline-none"
                    >
                      <option value="PENDENTE">Aguardando</option>
                      {editQueueStatus === 'PRONTO' && <option value="PRONTO">Pronto</option>}
                      <option value="PAUSADO">Pausado</option>
                      <option value="ENVIADO">Enviado</option>
                      {editQueueStatus === 'FALHOU' && <option value="FALHOU">Falhou</option>}
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
                  </div>
                </div>
              </div>

              {editQueueMode === 'API' ? (
                <>
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="font-bold text-slate-800">
                        Modelo Aprovado pela Meta
                      </label>
                      <button
                        type="button"
                        disabled={loadingMetaTemplates}
                        onClick={() => void loadApprovedMetaTemplatesForSchedule()}
                        className="h-7 px-2.5 rounded-md border border-emerald-300 bg-white hover:bg-emerald-50 text-[11px] font-bold text-emerald-800 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <RefreshCw className={`w-3 h-3 ${loadingMetaTemplates ? 'animate-spin' : ''}`} />
                        <span>{loadingMetaTemplates ? 'Sincronizando...' : 'Sincronizar'}</span>
                      </button>
                    </div>

                    {metaTemplatesError && (
                      <p className="text-[11px] text-rose-700 font-semibold">{metaTemplatesError}</p>
                    )}

                    {approvedMetaTemplates.length === 0 ? (
                      <div className="rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-[11px] text-amber-950 space-y-1">
                        <p>
                          {loadingMetaTemplates
                            ? 'Consultando modelos aprovados na sua conta Meta...'
                            : 'Nenhum modelo aprovado encontrado na Meta WABA. Crie ou aprove um modelo em Configurar CRM → Canal WhatsApp.'}
                        </p>
                        {parseMetaQueueTemplateName(editingQueueItem.templateId) && (
                          <p className="font-semibold">
                            Modelo atual salvo: {parseMetaQueueTemplateName(editingQueueItem.templateId)}
                          </p>
                        )}
                      </div>
                    ) : (
                      <>
                        <div className="relative h-9 flex items-center border border-slate-300 focus-within:border-emerald-500 rounded-lg bg-white pl-2.5 pr-8 overflow-hidden">
                          <select
                            value={
                              selectedEditMetaTemplate
                                ? `${selectedEditMetaTemplate.name}::${selectedEditMetaTemplate.language}`
                                : ''
                            }
                            onChange={e => setEditQueueMetaKey(e.target.value)}
                            aria-label="Selecionar modelo aprovado pela Meta"
                            style={{
                              WebkitAppearance: 'none',
                              MozAppearance: 'none',
                              appearance: 'none',
                              backgroundImage: 'none',
                            }}
                            className="appearance-none bg-transparent py-1 text-xs font-semibold text-slate-800 focus:outline-none cursor-pointer min-w-0 w-full truncate"
                          >
                            {approvedMetaTemplates.map(tpl => (
                              <option
                                key={`${tpl.name}::${tpl.language}`}
                                value={`${tpl.name}::${tpl.language}`}
                              >
                                {tpl.name} • {tpl.category} • {tpl.language}
                              </option>
                            ))}
                          </select>
                          <ChevronDown className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                        </div>

                        {selectedEditMetaTemplate && (
                          <div className="rounded-lg border border-emerald-200 bg-white p-2.5 space-y-1 max-h-36 overflow-auto">
                            <span className="block text-[10px] font-mono font-bold uppercase tracking-wider text-emerald-800">
                              Prévia da mensagem ({selectedEditMetaTemplate.category} • {selectedEditMetaTemplate.language})
                            </span>
                            {selectedEditMetaTemplate.headerText && (
                              <p className="text-xs font-bold text-slate-900 whitespace-pre-wrap">
                                {selectedEditMetaTemplate.headerText}
                              </p>
                            )}
                            <p className="text-xs text-slate-800 whitespace-pre-wrap leading-relaxed">
                              {editMetaPreviewMessage ||
                                selectedEditMetaTemplate.bodyText ||
                                selectedEditMetaTemplate.name}
                            </p>
                            {selectedEditMetaTemplate.footerText && (
                              <p className="text-[11px] text-slate-500 whitespace-pre-wrap">
                                {selectedEditMetaTemplate.footerText}
                              </p>
                            )}
                            <p className="text-[10px] text-slate-500 pt-1 border-t border-slate-100">
                              As variáveis do modelo aprovado são preenchidas automaticamente pela API no disparo.
                            </p>
                          </div>
                        )}
                      </>
                    )}
                  </div>

                  {(selectedEditMetaTemplate?.headerFormat === 'IMAGE' ||
                    selectedEditMetaTemplate?.headerFormat === 'DOCUMENT') && (
                    <div className="p-2.5 rounded-xl border border-slate-200 bg-slate-50/80 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-slate-800 flex items-center gap-1.5">
                          <Paperclip className="w-3.5 h-3.5 text-emerald-600" />
                          <span>Arquivo Anexo (Cabeçalho {selectedEditMetaTemplate.headerFormat})</span>
                        </span>
                        <div className="flex items-center gap-1.5">
                          <input
                            ref={editQueueFileInputRef}
                            type="file"
                            accept={ACCEPTED_PROSPECT_ATTACHMENT_ATTR}
                            className="hidden"
                            onChange={e => void handleUploadEditQueueAttachment(e.target.files?.[0])}
                          />
                          <button
                            type="button"
                            disabled={uploadingEditQueueFile}
                            onClick={() => editQueueFileInputRef.current?.click()}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-emerald-50 text-slate-700 text-[11px] font-bold cursor-pointer disabled:opacity-50"
                          >
                            {uploadingEditQueueFile ? (
                              <Loader2 className="w-3 h-3 animate-spin text-emerald-600" />
                            ) : (
                              <Paperclip className="w-3 h-3 text-emerald-600" />
                            )}
                            <span>
                              {uploadingEditQueueFile
                                ? 'Enviando...'
                                : editQueueAttachment
                                  ? 'Trocar'
                                  : 'Anexar'}
                            </span>
                          </button>
                          {editQueueAttachment && (
                            <button
                              type="button"
                              onClick={() => setEditQueueAttachment(null)}
                              className="px-2 py-1 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 text-[11px] font-semibold cursor-pointer"
                            >
                              Remover
                            </button>
                          )}
                        </div>
                      </div>
                      {editQueueAttachment && (
                        <div className="flex items-center justify-between gap-2 text-[11px] bg-white border border-slate-200 rounded-lg px-2.5 py-1.5">
                          <a
                            href={editQueueAttachment.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-semibold text-sky-700 hover:underline truncate max-w-[260px]"
                          >
                            {editQueueAttachment.nome}
                          </a>
                        </div>
                      )}
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Aplicar Modelo de Mensagem (opcional)
                    </label>
                    <div className="relative h-9 flex items-center border border-slate-300 rounded-lg bg-white pl-2.5 pr-7 overflow-hidden">
                      <select
                        value={
                          usableTemplates.some(t => t.id === editQueueTemplateId)
                            ? editQueueTemplateId
                            : ''
                        }
                        onChange={e => handleApplyTemplateToEditQueue(e.target.value)}
                        className="w-full appearance-none bg-transparent py-1 text-xs font-semibold cursor-pointer focus:outline-none"
                      >
                        {!usableTemplates.some(t => t.id === editQueueTemplateId) && (
                          <option value="">Personalizado / manter texto atual</option>
                        )}
                        {usableTemplates.map(t => (
                          <option key={t.id} value={t.id}>
                            {t.nome} ({t.campanhaCodigo})
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
                    </div>
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Mensagem a Enviar</label>
                    <textarea
                      rows={6}
                      required
                      value={editQueueMessage}
                      onChange={e => setEditQueueMessage(e.target.value)}
                      className="w-full p-2.5 bg-white border border-slate-300 rounded-lg leading-relaxed focus:outline-none focus:border-brand-500"
                    />
                  </div>

                  {/* Attachment editor */}
                  <div className="p-2.5 rounded-xl border border-slate-200 bg-slate-50/80 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-slate-800 flex items-center gap-1.5">
                        <Paperclip className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Arquivo Anexo</span>
                      </span>
                      <div className="flex items-center gap-1.5">
                        <input
                          ref={editQueueFileInputRef}
                          type="file"
                          accept={ACCEPTED_PROSPECT_ATTACHMENT_ATTR}
                          className="hidden"
                          onChange={e => void handleUploadEditQueueAttachment(e.target.files?.[0])}
                        />
                        <button
                          type="button"
                          disabled={uploadingEditQueueFile}
                          onClick={() => editQueueFileInputRef.current?.click()}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-emerald-50 text-slate-700 text-[11px] font-bold cursor-pointer disabled:opacity-50"
                        >
                          {uploadingEditQueueFile ? (
                            <Loader2 className="w-3 h-3 animate-spin text-emerald-600" />
                          ) : (
                            <Paperclip className="w-3 h-3 text-emerald-600" />
                          )}
                          <span>
                            {uploadingEditQueueFile
                              ? 'Enviando...'
                              : editQueueAttachment
                                ? 'Trocar'
                                : 'Anexar'}
                          </span>
                        </button>
                        {editQueueAttachment && (
                          <button
                            type="button"
                            onClick={() => setEditQueueAttachment(null)}
                            className="px-2 py-1 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 text-[11px] font-semibold cursor-pointer"
                          >
                            Remover
                          </button>
                        )}
                      </div>
                    </div>
                    {editQueueAttachment && (
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] bg-white border border-slate-200 rounded-lg px-2.5 py-1.5">
                        <a
                          href={editQueueAttachment.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-semibold text-sky-700 hover:underline truncate max-w-[220px]"
                        >
                          {editQueueAttachment.nome}
                        </a>
                        <label className="inline-flex items-center gap-1.5 text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={editQueueAttachment.incluirLinkNaMensagem !== false}
                            onChange={e =>
                              setEditQueueAttachment(prev =>
                                prev ? { ...prev, incluirLinkNaMensagem: e.target.checked } : prev
                              )
                            }
                            className="rounded border-slate-300 text-emerald-600"
                          />
                          <span>Incluir link na mensagem</span>
                        </label>
                      </div>
                    )}
                  </div>
                </>
              )}

              <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const target = editingQueueItem;
                    const prospectName = prospectById.get(target.prospectId)?.nome || 'este contato';
                    if (confirm(`Retirar "${prospectName}" da fila agendada?`)) {
                      setEditingQueueItem(null);
                      void handleRemoveQueueItems([target]);
                    }
                  }}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Retirar da Fila</span>
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingQueueItem(null)}
                    className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-bold cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={
                      savingEditQueue ||
                      (editQueueMode === 'API' &&
                        !selectedEditMetaTemplate &&
                        !editingQueueItem.templateId?.startsWith('meta::'))
                    }
                    className="px-4 py-2 rounded-lg bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white font-bold cursor-pointer"
                  >
                    {savingEditQueue ? 'Salvando...' : 'Salvar Alterações'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      <LimparProspectsModal
        isOpen={isCleanupModalOpen}
        onClose={() => setIsCleanupModalOpen(false)}
        analysis={aguardandoCleanupAnalysis}
        activeLoteLabel={loteFilter !== 'TODOS' ? loteFilter : undefined}
        canDelete={canDelete}
        onEliminateProspects={handleEliminateCleanedProspects}
        onMarkAsDoNotContact={handleMarkCleanedAsDoNotContact}
        onNormalizeProspects={handleNormalizeCleanedProspects}
      />
    </div>
  );
};
