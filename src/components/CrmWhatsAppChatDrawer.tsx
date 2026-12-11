import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CrmLead,
  CrmWhatsAppCloudConfig,
  Customer,
  MetaTemplateMapping,
  Product,
  StoreUnit,
  UserProfile,
  WhatsAppConversation,
  WhatsAppMessage,
} from '../types';
import { SupabaseService } from '../services/supabaseService';
import {
  buildMetaTemplateBodyParams,
  buildTrackedCardapioUrl,
  dispatchCrmMessageAsync,
  renderCrmTemplate,
} from '../services/crmWhatsAppAdapter';
import { ParsedWhatsAppOrder, WhatsAppParserService } from '../services/whatsappParserService';
import { FIXED_STAGE_NEW, normalizePhoneKey } from '../utils/crmEngine';
import { formatPhoneBR } from '../utils/phoneFormat';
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
  Store,
  UserCheck,
  X,
} from 'lucide-react';

interface CrmWhatsAppChatDrawerProps {
  conversations: WhatsAppConversation[];
  units: StoreUnit[];
  customers: Customer[];
  products: Product[];
  crmLeads: CrmLead[];
  userProfile: UserProfile;
  whatsappConfig: CrmWhatsAppCloudConfig;
  messageRefreshNonce?: number;
  mode?: 'inline' | 'drawer';
  isOpen?: boolean;
  onClose?: () => void;
  canConfigCrm?: boolean;
  onOpenWhatsAppConfig?: () => void;
  onConversationUpdated?: (updated: WhatsAppConversation) => void;
  onRefreshConversations?: () => Promise<void> | void;
  onCreateLeadFromChat?: (lead: CrmLead) => Promise<CrmLead | void> | CrmLead | void;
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

export const CrmWhatsAppChatDrawer: React.FC<CrmWhatsAppChatDrawerProps> = ({
  conversations,
  units,
  customers,
  products,
  crmLeads,
  userProfile,
  whatsappConfig,
  messageRefreshNonce = 0,
  mode = 'inline',
  isOpen = true,
  onClose,
  canConfigCrm = false,
  onOpenWhatsAppConfig,
  onConversationUpdated,
  onRefreshConversations,
  onCreateLeadFromChat,
  onImportParsedOrder,
}) => {
  const [unitFilter, setUnitFilter] = useState<string>('ALL');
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
  const [creatingLead, setCreatingLead] = useState(false);
  const [parsingOrder, setParsingOrder] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const fileInputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const sendLockRef = useRef(false);
  const pendingPreviewUrlRef = useRef<string | null>(null);
  pendingPreviewUrlRef.current = pendingAttachment?.previewUrl || null;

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

  const hasOpenLeadForConv = useCallback(
    (conv: WhatsAppConversation, cust?: Customer): boolean => {
      const key = normalizePhoneKey(conv.telefoneNormalizado || conv.clienteTelefone || '');
      return crmLeads.some(l => {
        if (l.etapa === 'PERDIDO') return false;
        if (cust && l.clienteId === cust.id) return true;
        return Boolean(key && normalizePhoneKey(l.clienteTelefone || '') === key);
      });
    },
    [crmLeads]
  );

  const filteredConversations = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return conversations.filter(c => {
      if (unitFilter !== 'ALL' && c.unidadeId !== unitFilter) return false;
      if (!q) return true;
      const cust = resolveCustomer(c);
      const hay = `${cust?.nome || ''} ${c.contatoNome || ''} ${c.clienteTelefone} ${c.atribuidoParaNome || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [conversations, unitFilter, searchTerm, resolveCustomer]);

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
    () => filteredConversations.find(c => c.id === selectedConvId) || conversations.find(c => c.id === selectedConvId) || null,
    [filteredConversations, conversations, selectedConvId]
  );

  const loadMessagesForConversation = useCallback(async (conversaId: string) => {
    if (!conversaId) {
      setMessages([]);
      return;
    }
    setLoadingMessages(true);
    try {
      const list = await SupabaseService.getWhatsAppMessages(conversaId, 150);
      setMessages(list);
    } finally {
      setLoadingMessages(false);
    }
  }, []);

  useEffect(() => {
    if (!selectedConv?.id) {
      setMessages([]);
      return;
    }
    void loadMessagesForConversation(selectedConv.id);
  }, [selectedConv?.id, messageRefreshNonce, loadMessagesForConversation]);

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

  const handleClaimConversation = async () => {
    if (!selectedConv || claiming) return;
    setClaiming(true);
    try {
      const updated = await SupabaseService.claimWhatsAppConversation(selectedConv.id, {
        email: userProfile.email || '',
        nome: userProfile.nome || 'Operador',
      });
      if (updated) {
        onConversationUpdated?.(updated);
        setFeedback({ type: 'ok', text: `Atendimento assumido por ${updated.atribuidoParaNome || userProfile.nome}!` });
      }
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Falha ao assumir atendimento.' });
    } finally {
      setClaiming(false);
    }
  };

  const handleCreateOpportunity = async () => {
    if (!selectedConv || !onCreateLeadFromChat || creatingLead) return;
    const cust = resolveCustomer(selectedConv);
    const defaultUnitId =
      selectedConv.unidadeId ||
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

  const handleImportOrder = async (singleMessageText?: string) => {
    if (!selectedConv || !onImportParsedOrder || parsingOrder) return;
    const cust = resolveCustomer(selectedConv);
    const inboundTexts = singleMessageText
      ? [singleMessageText]
      : messages
          .filter(m => m.direcao === 'INBOUND' && m.tipo === 'text' && Boolean(m.conteudo?.trim()))
          .slice(-8)
          .map(m => m.conteudo!.trim());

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
        await loadMessagesForConversation(selectedConv.id);
        await onRefreshConversations?.();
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
        await loadMessagesForConversation(selectedConv.id);
        await onRefreshConversations?.();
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

  const templateEntries = useMemo(
    () => Object.entries(whatsappConfig.metaTemplates || {}) as Array<[string, MetaTemplateMapping]>,
    [whatsappConfig.metaTemplates]
  );

  const selectedTemplateMapping = useMemo(
    () =>
      whatsappConfig.metaTemplates?.[selectedTemplateKey] ||
      templateEntries[0]?.[1],
    [whatsappConfig.metaTemplates, selectedTemplateKey, templateEntries]
  );

  const buildTemplatePreviewForSelected = useCallback(
    (conv: WhatsAppConversation, mapping?: MetaTemplateMapping): { preview: string; params: string[] } => {
      if (!mapping) return { preview: '', params: [] };
      const cust = resolveCustomer(conv);
      const unitObj = (conv.unidadeId && unitById.get(conv.unidadeId)) || units[0];
      const linkCardapio = buildTrackedCardapioUrl(mapping.name.toUpperCase(), unitObj?.codigo);
      const vars = {
        cliente: cust?.nome || conv.contatoNome || 'Cliente',
        unidade: unitObj?.nome || 'Beju Caramelos',
        dataEntrega: 'a combinar',
        ultimoProduto: 'Caramelos Beju',
        linkCardapio,
      };
      const params = buildMetaTemplateBodyParams(mapping, vars);
      const sampleText = mapping.params.map(p => `{${p}}`).join(' • ');
      const preview = `[Modelo ${mapping.name}] ${renderCrmTemplate(sampleText, vars)}`;
      return { preview, params };
    },
    [resolveCustomer, unitById, units]
  );

  const handleSendTemplate = async () => {
    if (!selectedConv || !selectedTemplateMapping || sending || sendLockRef.current) return;
    if (whatsappConfig.transportMode !== 'CLOUD_API') {
      setFeedback({ type: 'err', text: 'Envio de Modelos Meta exige o modo API Oficial Meta ativo.' });
      return;
    }
    const cust = resolveCustomer(selectedConv);
    const isOptOut = Boolean(cust && cust.aceitaCampanhasWhatsapp === false);
    if (isOptOut && selectedTemplateMapping.category === 'MARKETING') {
      setFeedback({ type: 'err', text: 'Cliente com Opt-out LGPD: modelos MARKETING estão bloqueados.' });
      return;
    }
    const { preview, params } = buildTemplatePreviewForSelected(selectedConv, selectedTemplateMapping);
    sendLockRef.current = true;
    setSending(true);
    try {
      const res = await dispatchCrmMessageAsync({
        phone: selectedConv.clienteTelefone,
        message: preview,
        mode: 'CLOUD_API',
        unidadeId: selectedConv.unidadeId || whatsappConfig.defaultUnitId || null,
        clienteId: cust?.id || null,
        conversaId: selectedConv.id,
        templateName: selectedTemplateMapping.name,
        templateLanguage: selectedTemplateMapping.language || 'pt_BR',
        templateCategory: selectedTemplateMapping.category,
        templateParams: params,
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
      await loadMessagesForConversation(selectedConv.id);
      await onRefreshConversations?.();
      setFeedback({ type: 'ok', text: `Modelo ${selectedTemplateMapping.name} enviado!` });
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
  const selectedHasLead = selectedConv ? hasOpenLeadForConv(selectedConv, selectedCustomer) : false;

  const { ref: threadHeaderRef, isCompact: isThreadHeaderCompact } =
    useCompactToolbar<HTMLDivElement>({
      minViewportWidth: 0,
      deps: [selectedConv?.id, selectedHasLead, selectedConv?.atribuidoParaNome],
    });

  const tplPreviewState = selectedConv
    ? buildTemplatePreviewForSelected(selectedConv, selectedTemplateMapping)
    : { preview: '', params: [] };
  const tplBlockedByOptOut = Boolean(
    selectedOptOut && selectedTemplateMapping?.category === 'MARKETING'
  );

  const chatContent = (
    <div className="flex-1 min-h-0 min-w-0 w-full max-w-full flex flex-col bg-white border-2 border-emerald-500/80 rounded-2xl overflow-hidden shadow-md">
      {/* Chat Header */}
      <div className="px-3.5 py-2.5 sm:px-5 bg-gradient-to-r from-emerald-50 via-teal-50/80 to-emerald-50/40 border-b-2 border-emerald-300 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-emerald-600 text-white shadow-xs ring-2 ring-emerald-200 shrink-0">
            <MessageCircle className="w-4 h-4" />
          </span>
          <div className="flex items-center gap-2 flex-wrap min-w-0">
            <h2 className="text-sm font-bold text-slate-900">Chat</h2>
            <span
              className={`text-[11px] font-bold px-2 py-0.5 rounded-full border ${
                whatsappConfig.transportMode === 'CLOUD_API'
                  ? 'bg-emerald-100 border-emerald-400 text-emerald-900'
                  : 'bg-amber-100 border-amber-400 text-amber-900'
              }`}
            >
              {whatsappConfig.transportMode === 'CLOUD_API' ? 'Realtime Ativo' : 'Modo Manual'}
            </span>
          </div>
        </div>

        <div className="flex flex-nowrap items-center gap-2 w-full sm:w-auto">
          <div className="relative h-9 flex flex-1 sm:flex-initial sm:w-56 items-center gap-1.5 border-2 border-emerald-300 focus-within:border-emerald-500 rounded-lg bg-white pl-2.5 pr-7 min-w-0 shadow-2xs">
            <Store className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
            <select
              value={unitFilter}
              onChange={e => setUnitFilter(e.target.value)}
              aria-label="Filtrar conversas por unidade"
              style={{ WebkitAppearance: 'none', MozAppearance: 'none', appearance: 'none', backgroundImage: 'none' }}
              className="appearance-none bg-transparent py-1 pr-5 -mr-5 text-xs leading-normal font-semibold text-slate-800 focus:outline-none cursor-pointer min-w-0 flex-1 truncate"
            >
              <option value="ALL">Unidades Permitidas (Todas)</option>
              {allowedUnits.map(u => (
                <option key={u.id} value={u.id}>
                  {u.nome}
                </option>
              ))}
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-emerald-700 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
          </div>

          {onRefreshConversations && (
            <button
              type="button"
              onClick={() => void onRefreshConversations()}
              title="Atualizar conversas"
              aria-label="Atualizar conversas"
              className="h-9 w-9 rounded-lg border-2 border-emerald-300 bg-white hover:bg-emerald-50 inline-flex items-center justify-center text-emerald-700 cursor-pointer shrink-0 shadow-2xs"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          )}

          {mode === 'drawer' && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar Chat"
              className="h-9 w-9 rounded-lg border-2 border-slate-300 bg-white hover:bg-slate-50 inline-flex items-center justify-center text-slate-600 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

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
              <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded-full bg-white border border-emerald-300 text-emerald-800">
                Coexistence
              </span>
            </div>
            <SearchInput
              value={searchTerm}
              onChange={setSearchTerm}
              placeholder="Buscar nome, telefone ou operador..."
            />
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
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => void handleSelectConversation(conv)}
                    className={`w-full max-w-full min-w-0 text-left px-2.5 py-2 rounded-xl flex flex-wrap items-center gap-x-2 gap-y-1 transition-all cursor-pointer ${
                      active
                        ? 'bg-emerald-50 border-2 border-emerald-500 border-l-4 border-l-emerald-600 shadow-sm'
                        : 'bg-white border border-slate-300 hover:border-emerald-400 hover:bg-emerald-50/40 shadow-2xs'
                    }`}
                  >
                    <span className="text-xs font-bold text-slate-900 truncate">{displayName}</span>
                    <span className="text-[11px] font-mono text-slate-600 shrink-0">
                      {formatPhoneBR(conv.clienteTelefone) || conv.clienteTelefone}
                    </span>
                    {unit && (
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded-full border font-bold shrink-0 ${getUnitBadgeClass(
                          unit.id
                        )}`}
                      >
                        {unit.nome}
                      </span>
                    )}
                    {conv.atribuidoParaNome && (
                      <span className="text-[10px] text-sky-800 font-semibold shrink-0">
                        • {conv.atribuidoParaNome}
                      </span>
                    )}
                    {!cust && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-100 border border-amber-400 text-amber-900 font-bold shrink-0">
                        Não cadastrado
                      </span>
                    )}
                    {isOptOut && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-rose-100 border border-rose-400 text-rose-900 font-bold shrink-0">
                        LGPD Opt-Out
                      </span>
                    )}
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
                  </button>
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
          className={`flex-1 flex flex-col bg-[#eef4f1] min-w-0 min-h-0 ${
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
                    {selectedUnit && (
                      <span
                        className={`text-[11px] px-2 py-0.5 rounded-full border font-bold shrink-0 ${getUnitBadgeClass(
                          selectedUnit.id
                        )}`}
                      >
                        {selectedUnit.nome}
                      </span>
                    )}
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
                    onClick={() => void handleClaimConversation()}
                    title="Assumir atendimento"
                    aria-label="Assumir atendimento"
                    className="toolbar-btn h-8 px-2.5 rounded-lg border-2 border-slate-300 bg-white hover:border-sky-400 hover:bg-sky-50 text-xs font-semibold text-slate-800 inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    {claiming ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> : <UserCheck className="w-3.5 h-3.5 text-sky-700 shrink-0" />}
                    <span className="toolbar-btn-label">Assumir atendimento</span>
                  </button>

                  {!selectedHasLead ? (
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
                    <span
                      title="Já possui oportunidade no Funil"
                      aria-label="Já possui oportunidade no Funil"
                      className="toolbar-btn h-8 px-2.5 rounded-lg border-2 border-emerald-400 bg-emerald-100 text-xs font-bold text-emerald-900 inline-flex items-center justify-center gap-1"
                    >
                      <Check className="w-3.5 h-3.5 shrink-0" />
                      <span className="toolbar-btn-label">Oportunidade</span>
                    </span>
                  )}

                  {onImportParsedOrder && (
                    <button
                      type="button"
                      disabled={parsingOrder}
                      onClick={() => void handleImportOrder()}
                      title="Importar Pedido a partir do Chat"
                      aria-label="Importar Pedido"
                      className="toolbar-btn h-8 px-2.5 rounded-lg border-2 border-emerald-500 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50 shadow-2xs"
                    >
                      {parsingOrder ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> : <ShoppingBag className="w-3.5 h-3.5 text-emerald-700 shrink-0" />}
                      <span className="toolbar-btn-label">Importar Pedido</span>
                    </button>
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
                  <div className="rounded-lg border border-orange-400 border-l-4 border-l-orange-500 bg-orange-100/75 px-3 py-1.5 text-xs text-orange-950">
                    <strong>Número ainda não cadastrado:</strong> clique em <strong>+ Oportunidade</strong> acima se quiser enviá-lo para o Funil.
                  </div>
                )}

                {selectedOptOut && (
                  <div className="rounded-lg border border-rose-400 border-l-4 border-l-rose-600 bg-rose-100/85 px-3 py-1.5 text-xs text-rose-950 font-bold">
                    Opt-out LGPD ativo: modelos MARKETING bloqueados; apenas UTILITY permitido.
                  </div>
                )}
              </div>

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
                    return (
                      <div key={msg.id} className={`flex ${isOut ? 'justify-end' : 'justify-start'}`}>
                        <div
                          className={`max-w-[85%] rounded-xl px-3.5 py-2.5 border-2 space-y-1 shadow-xs ${
                            isOut
                              ? 'bg-emerald-100 border-emerald-400'
                              : 'bg-white border-slate-300'
                          }`}
                        >
                          {(msg.operadorNome || viaCell || msg.templateName) && (
                            <div className="flex flex-wrap items-center gap-1.5">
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
                            {!isOut && msg.tipo === 'text' && msg.conteudo && onImportParsedOrder ? (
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

              {/* Composer */}
              <div className="p-3 sm:p-4 border-t-2 border-emerald-300 bg-white shadow-[0_-2px_8px_rgba(15,23,42,0.04)] shrink-0">
                {selectedWindow.active || whatsappConfig.transportMode === 'MANUAL_WA_ME' ? (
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
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="relative flex-1 h-9 flex items-center border-2 border-slate-300 focus-within:border-emerald-500 rounded-lg bg-white pl-2.5 pr-7 min-w-[200px]">
                        <select
                          value={selectedTemplateKey}
                          onChange={e => setSelectedTemplateKey(e.target.value)}
                          aria-label="Selecionar modelo aprovado da Meta"
                          style={{ WebkitAppearance: 'none', MozAppearance: 'none', appearance: 'none', backgroundImage: 'none' }}
                          className="appearance-none bg-transparent py-1 pr-5 -mr-5 text-xs leading-normal font-semibold text-slate-800 focus:outline-none cursor-pointer min-w-0 flex-1 truncate"
                        >
                          {templateEntries.map(([key, tpl]) => (
                            <option key={key} value={key}>
                              {tpl.name} [{tpl.category}]
                            </option>
                          ))}
                        </select>
                        <ChevronDown className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                      </div>
                      <button
                        type="button"
                        disabled={sending || tplBlockedByOptOut || !selectedTemplateMapping}
                        onClick={() => void handleSendTemplate()}
                        className="h-9 px-4 rounded-lg bg-brand-600 hover:bg-brand-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer shadow-xs"
                      >
                        {sending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                        <span>Enviar Modelo</span>
                      </button>
                    </div>
                    <div className="rounded-lg border border-slate-300 bg-slate-50 p-2.5 text-xs text-slate-700">
                      {tplBlockedByOptOut ? (
                        <span className="text-rose-700 font-bold">
                          Bloqueado por LGPD Opt-Out: escolha um modelo UTILITY.
                        </span>
                      ) : (
                        <span>
                          <strong>Prévia ({selectedTemplateMapping?.category}):</strong> {tplPreviewState.preview}
                        </span>
                      )}
                    </div>
                  </div>
                )}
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
