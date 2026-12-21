import React, { useMemo, useState, useEffect, useRef } from 'react';
import { normalizeSearchText } from '../utils/textSearch';
import {
  CrmInteraction,
  CrmLead,
  CrmLeadOrigin,
  CrmLeadTemperature,
  CrmStageConfig,
  CrmWhatsAppCloudConfig,
  Customer,
  Order,
  OrderStatus,
  StoreUnit,
  UserProfile,
  WhatsAppConversation,
} from '../types';
import {
  FIXED_STAGE_LOST,
  FIXED_STAGE_NEW,
  FIXED_STAGE_WON,
  computeKanbanMetrics,
  normalizePhoneKey,
} from '../utils/crmEngine';
import { canDeleteCrmRecords } from '../utils/permissions';
import {
  buildChatTagsLookup,
  getChatTagColorClass,
  resolveContactChatTags,
} from '../utils/chatTags';
import { dispatchCrmMessage, dispatchCrmMessageAsync } from '../services/crmWhatsAppAdapter';
import { formatPhoneBR } from '../utils/phoneFormat';
import { CurrencyInput, formatCurrencyBR } from './CurrencyInput';
import { SearchInput } from './SearchInput';
import { CrmInteractionsTimeline } from './CrmInteractionsTimeline';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Calendar,
  ChevronDown,
  Filter,
  Flame,
  Lock,
  MessageCircle,
  Plus,
  RotateCcw,
  ShoppingBag,
  Snowflake,
  Tag,
  Thermometer,
  Trash2,
  X,
} from 'lucide-react';

interface CrmKanbanTabProps {
  leads: CrmLead[];
  stages: CrmStageConfig[];
  units: StoreUnit[];
  customers: Customer[];
  orders?: Order[];
  interactions?: CrmInteraction[];
  whatsappConversations?: WhatsAppConversation[];
  userProfile: UserProfile;
  activeUnitId: string;
  viewMode?: 'BOARD' | 'CARDS' | 'TABLE';
  createSignal?: number;
  focusLeadRequest?: { leadId: string; nonce: number } | null;
  onConsumeFocusLead?: () => void;
  whatsappConfig?: CrmWhatsAppCloudConfig;
  onRefreshInteractions?: () => Promise<void> | void;
  onSaveLead: (lead: CrmLead) => Promise<CrmLead | void> | CrmLead | void;
  onDeleteLead: (leadId: string) => Promise<void> | void;
  onSaveInteraction: (interaction: CrmInteraction) => Promise<CrmInteraction | void> | CrmInteraction | void;
  onDeleteInteraction?: (interactionId: string) => Promise<void> | void;
  onVerifyPin?: (pin: string) => Promise<boolean> | boolean;
  adminUsers?: Array<{ nome: string; email: string }>;
  onReturnLeadToProspecting?: (lead: CrmLead, adminEmail: string, adminPin: string) => Promise<void>;
  onConvertLeadToOrder: (lead: CrmLead) => void;
}

const ORIGIN_LABELS: Record<CrmLeadOrigin, string> = {
  WHATSAPP: 'WhatsApp',
  INSTAGRAM: 'Instagram',
  INDICACAO: 'Indicação',
  LOJA_FISICA: 'Loja Física',
  CARDAPIO_DIGITAL: 'Cardápio Digital',
  OUTRO: 'Outro',
};

const TEMP_BADGES: Record<CrmLeadTemperature, { label: string; cls: string; icon: React.ComponentType<{ className?: string }> }> = {
  QUENTE: { label: 'Quente', cls: 'bg-rose-100 text-rose-800 border-rose-200', icon: Flame },
  MORNO: { label: 'Morno', cls: 'bg-amber-100 text-amber-800 border-amber-200', icon: Thermometer },
  FRIO: { label: 'Frio', cls: 'bg-slate-100 text-slate-700 border-slate-200', icon: Snowflake },
};

interface StageColorTheme {
  columnBorder: string;
  headerBg: string;
  countBadge: string;
  cardCls: string;
  bodyBg: string;
}

const PROGRESSIVE_STAGE_THEMES: StageColorTheme[] = [
  {
    columnBorder: 'border-blue-200',
    headerBg: 'bg-blue-100/75 border-b border-blue-200/90',
    countBadge: 'bg-white text-blue-800 border-blue-200',
    cardCls: 'bg-blue-50/55 border-blue-200 border-l-4 border-l-blue-500 hover:bg-blue-50/90',
    bodyBg: 'bg-blue-50/30',
  },
  {
    columnBorder: 'border-indigo-200',
    headerBg: 'bg-indigo-100/75 border-b border-indigo-200/90',
    countBadge: 'bg-white text-indigo-800 border-indigo-200',
    cardCls: 'bg-indigo-50/55 border-indigo-200 border-l-4 border-l-indigo-500 hover:bg-indigo-50/90',
    bodyBg: 'bg-indigo-50/30',
  },
  {
    columnBorder: 'border-violet-200',
    headerBg: 'bg-violet-100/75 border-b border-violet-200/90',
    countBadge: 'bg-white text-violet-800 border-violet-200',
    cardCls: 'bg-violet-50/55 border-violet-200 border-l-4 border-l-violet-500 hover:bg-violet-50/90',
    bodyBg: 'bg-violet-50/30',
  },
  {
    columnBorder: 'border-fuchsia-200',
    headerBg: 'bg-fuchsia-100/75 border-b border-fuchsia-200/90',
    countBadge: 'bg-white text-fuchsia-800 border-fuchsia-200',
    cardCls: 'bg-fuchsia-50/55 border-fuchsia-200 border-l-4 border-l-fuchsia-500 hover:bg-fuchsia-50/90',
    bodyBg: 'bg-fuchsia-50/30',
  },
  {
    columnBorder: 'border-rose-200',
    headerBg: 'bg-rose-100/75 border-b border-rose-200/90',
    countBadge: 'bg-white text-rose-800 border-rose-200',
    cardCls: 'bg-rose-50/55 border-rose-200 border-l-4 border-l-rose-500 hover:bg-rose-50/90',
    bodyBg: 'bg-rose-50/30',
  },
  {
    columnBorder: 'border-red-200',
    headerBg: 'bg-red-100/75 border-b border-red-200/90',
    countBadge: 'bg-white text-red-800 border-red-200',
    cardCls: 'bg-red-50/55 border-red-200 border-l-4 border-l-red-500 hover:bg-red-50/90',
    bodyBg: 'bg-red-50/30',
  },
];

function getProgressiveStageTheme(colIdx: number, totalCols: number): StageColorTheme {
  if (totalCols <= 1) return PROGRESSIVE_STAGE_THEMES[0];
  const mappedIdx = Math.round((colIdx / (totalCols - 1)) * (PROGRESSIVE_STAGE_THEMES.length - 1));
  return PROGRESSIVE_STAGE_THEMES[mappedIdx];
}

const CONFIRMED_ORDER_STATUSES = new Set<OrderStatus>([
  'CONFIRMADO',
  'EM_PRODUCAO',
  'PRONTO',
  'EM_ROTA',
  'ENTREGUE',
]);

const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  PENDENTE: 'Pendente',
  CONFIRMADO: 'Confirmado',
  EM_PRODUCAO: 'Em Produção',
  PRONTO: 'Pronto',
  EM_ROTA: 'Em Rota',
  ENTREGUE: 'Entregue',
  CANCELADO: 'Cancelado',
};

function isOrderConfirmedForClosing(status?: OrderStatus): boolean {
  return !!status && CONFIRMED_ORDER_STATUSES.has(status);
}

function toLocalYyyyMmDd(raw?: string): string | null {
  if (!raw) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return null;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function resolveOrderEligibilityForClosing(
  lead: Partial<CrmLead>,
  allOrders: Order[],
  allLeads: CrmLead[]
): { allowed: boolean; order?: Order; blockedReason?: string } {
  if (lead.pedidoConvertidoId) {
    const linked = allOrders.find(o => o.id === lead.pedidoConvertidoId);
    if (linked) {
      if (isOrderConfirmedForClosing(linked.status)) {
        return { allowed: true, order: linked };
      }
      return {
        allowed: false,
        order: linked,
        blockedReason: `Não é possível mover para Fechado: o pedido ${linked.numeroPedido} vinculado está com status "${ORDER_STATUS_LABELS[linked.status]}". Altere o pedido para Confirmado primeiro.`,
      };
    }
  }

  const usedOrderIds = new Set(
    allLeads
      .filter(l => l.id !== lead.id && l.pedidoConvertidoId)
      .map(l => l.pedidoConvertidoId!)
  );
  const phoneKey = normalizePhoneKey(lead.clienteTelefone || '');
  if (phoneKey.length >= 8) {
    const leadDate = toLocalYyyyMmDd(lead.createdAt);
    const candidates = allOrders
      .filter(o => {
        if (usedOrderIds.has(o.id)) return false;
        if (normalizePhoneKey(o.clienteTelefone) !== phoneKey) return false;
        if (leadDate) {
          const ordDate = toLocalYyyyMmDd(o.dataPedido);
          if (ordDate && ordDate < leadDate) return false;
        }
        return true;
      })
      .sort((a, b) => new Date(b.dataPedido).getTime() - new Date(a.dataPedido).getTime());

    const confirmedMatch = candidates.find(o => isOrderConfirmedForClosing(o.status));
    if (confirmedMatch) {
      return { allowed: true, order: confirmedMatch };
    }
    const pendingMatch = candidates.find(o => o.status === 'PENDENTE');
    if (pendingMatch) {
      return {
        allowed: false,
        order: pendingMatch,
        blockedReason: `Não é possível mover para Fechado: o pedido ${pendingMatch.numeroPedido} deste cliente ainda está como "Pendente". Confirme o pedido primeiro.`,
      };
    }
  }

  return {
    allowed: false,
    blockedReason:
      'Não é possível mover para Fechado: é necessário lançar um Pedido com status Confirmado primeiro (use o botão "Pedido" no card).',
  };
}

export const CrmKanbanTab: React.FC<CrmKanbanTabProps> = ({
  leads,
  stages,
  units,
  customers,
  orders = [],
  interactions = [],
  whatsappConversations = [],
  userProfile,
  activeUnitId,
  viewMode = 'BOARD',
  createSignal = 0,
  focusLeadRequest = null,
  onConsumeFocusLead,
  whatsappConfig,
  onRefreshInteractions,
  onSaveLead,
  onDeleteLead,
  onSaveInteraction,
  onDeleteInteraction,
  onVerifyPin,
  adminUsers = [],
  onReturnLeadToProspecting,
  onConvertLeadToOrder,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [originFilter, setOriginFilter] = useState<'TODOS' | CrmLeadOrigin>('TODOS');
  const [tempFilter, setTempFilter] = useState<'TODOS' | CrmLeadTemperature>('TODOS');
  const hasOriginOrTempFilter = originFilter !== 'TODOS' || tempFilter !== 'TODOS';
  const [onlyStale, setOnlyStale] = useState(false);
  const [showLost, setShowLost] = useState(false);
  const [draggedLeadId, setDraggedLeadId] = useState<string | null>(null);
  const [isLeadModalOpen, setIsLeadModalOpen] = useState(false);
  const [editingLead, setEditingLead] = useState<Partial<CrmLead> | null>(null);
  const [showCustomerSuggestions, setShowCustomerSuggestions] = useState(false);
  const [stageBlockError, setStageBlockError] = useState<string | null>(null);
  const [modalStageError, setModalStageError] = useState<string | null>(null);

  // Admin approval modal for returning a lead to Prospecção
  const [returnTargetLead, setReturnTargetLead] = useState<CrmLead | null>(null);
  const [returnAdminEmail, setReturnAdminEmail] = useState('');
  const [returnAdminPin, setReturnAdminPin] = useState('');
  const [returnError, setReturnError] = useState<string | null>(null);
  const [returningLead, setReturningLead] = useState(false);

  const allowedUnitIds = useMemo(() => {
    if (userProfile.role === 'ADMIN') return units.map(u => u.id);
    if (Array.isArray(userProfile.unidadesPermitidas) && userProfile.unidadesPermitidas.length > 0) {
      return userProfile.unidadesPermitidas;
    }
    return units.map(u => u.id);
  }, [userProfile, units]);

  const chatTagsLookup = useMemo(
    () => buildChatTagsLookup(whatsappConversations),
    [whatsappConversations]
  );

  const renderLeadChatTags = (lead: CrmLead) => {
    const tags = resolveContactChatTags(chatTagsLookup, {
      customerId: lead.clienteId,
      phone: lead.clienteTelefone,
    });
    if (tags.length === 0) return null;
    return tags.map(tag => (
      <span
        key={tag}
        className={`inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded-full border font-semibold shrink-0 ${getChatTagColorClass(
          tag
        )}`}
      >
        <Tag className="w-2.5 h-2.5 shrink-0" />
        <span>{tag}</span>
      </span>
    ));
  };

  const selectableUnits = useMemo(
    () => units.filter(u => u.ativo && allowedUnitIds.includes(u.id)),
    [units, allowedUnitIds]
  );

  const scopedLeads = useMemo(() => {
    return leads.filter(l => {
      if (activeUnitId && activeUnitId !== 'TODAS') {
        return l.unidadeId === activeUnitId;
      }
      return allowedUnitIds.includes(l.unidadeId);
    });
  }, [leads, activeUnitId, allowedUnitIds]);

  const metrics = useMemo(() => computeKanbanMetrics(scopedLeads, stages), [scopedLeads, stages]);

  const activeColumns = useMemo(() => {
    return [...stages]
      .sort((a, b) => a.order - b.order)
      .filter(s => s.active && (showLost || (!s.isLostStage && s.key !== FIXED_STAGE_LOST)));
  }, [stages, showLost]);

  const filteredLeads = useMemo(() => {
    const q = normalizeSearchText(searchTerm).trim();
    const STALE_MS = 48 * 60 * 60 * 1000;
    const now = Date.now();
    return scopedLeads.filter(l => {
      if (!showLost && l.etapa === FIXED_STAGE_LOST) return false;
      if (originFilter !== 'TODOS' && l.origem !== originFilter) return false;
      if (tempFilter !== 'TODOS' && l.temperatura !== tempFilter) return false;
      if (onlyStale) {
        const isClosed = l.etapa === FIXED_STAGE_WON || l.etapa === FIXED_STAGE_LOST;
        const lastTs = new Date(l.ultimoContatoEm || l.createdAt).getTime();
        if (isClosed || Number.isNaN(lastTs) || now - lastTs <= STALE_MS) return false;
      }
      if (q) {
        const hay = normalizeSearchText(`${l.titulo} ${l.clienteNome} ${l.clienteTelefone} ${l.observacoes || ''}`);
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [scopedLeads, showLost, originFilter, tempFilter, onlyStale, searchTerm]);

  const openNewLead = () => {
    const defaultUnitId =
      activeUnitId && activeUnitId !== 'TODAS'
        ? activeUnitId
        : userProfile.unidadePadraoId || selectableUnits[0]?.id || units[0]?.id || '';
    setShowCustomerSuggestions(false);
    setModalStageError(null);
    setEditingLead({
      titulo: '',
      clienteNome: '',
      clienteTelefone: '',
      origem: 'WHATSAPP',
      etapa: FIXED_STAGE_NEW,
      valorEstimado: 0,
      temperatura: 'MORNO',
      unidadeId: defaultUnitId,
      responsavelNome: userProfile.nome,
      observacoes: '',
    });
    setIsLeadModalOpen(true);
  };

  const lastHandledCreateSignalRef = useRef(createSignal);

  useEffect(() => {
    if (createSignal > lastHandledCreateSignalRef.current) {
      lastHandledCreateSignalRef.current = createSignal;
      openNewLead();
    } else {
      lastHandledCreateSignalRef.current = createSignal;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [createSignal]);

  const openEditLead = (lead: CrmLead) => {
    setShowCustomerSuggestions(false);
    setModalStageError(null);
    setEditingLead({ ...lead });
    setIsLeadModalOpen(true);
  };

  useEffect(() => {
    if (!focusLeadRequest) return;
    const target = leads.find(l => l.id === focusLeadRequest.leadId);
    if (target) {
      openEditLead(target);
    }
    onConsumeFocusLead?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusLeadRequest?.nonce]);

  const handleMoveStage = async (lead: CrmLead, direction: -1 | 1) => {
    const idx = activeColumns.findIndex(c => c.key === lead.etapa);
    if (idx < 0) return;
    const target = activeColumns[idx + direction];
    if (!target) return;

    let linkedOrderId = lead.pedidoConvertidoId;
    if (target.key === FIXED_STAGE_WON && lead.etapa !== FIXED_STAGE_WON) {
      const eligibility = resolveOrderEligibilityForClosing(lead, orders, leads);
      if (!eligibility.allowed) {
        setStageBlockError(
          eligibility.blockedReason ||
            'Não é possível mover para Fechado sem um Pedido Confirmado.'
        );
        return;
      }
      linkedOrderId = eligibility.order?.id || linkedOrderId;
    }

    setStageBlockError(null);
    await onSaveLead({
      ...lead,
      etapa: target.key,
      pedidoConvertidoId: linkedOrderId,
      ultimoContatoEm: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
  };

  const handleDropOnStage = async (stageKey: string) => {
    if (!draggedLeadId) return;
    const lead = scopedLeads.find(l => l.id === draggedLeadId);
    setDraggedLeadId(null);
    if (!lead || lead.etapa === stageKey) return;

    let linkedOrderId = lead.pedidoConvertidoId;
    if (stageKey === FIXED_STAGE_WON && lead.etapa !== FIXED_STAGE_WON) {
      const eligibility = resolveOrderEligibilityForClosing(lead, orders, leads);
      if (!eligibility.allowed) {
        setStageBlockError(
          eligibility.blockedReason ||
            'Não é possível mover para Fechado sem um Pedido Confirmado.'
        );
        return;
      }
      linkedOrderId = eligibility.order?.id || linkedOrderId;
    }

    setStageBlockError(null);
    await onSaveLead({
      ...lead,
      etapa: stageKey,
      pedidoConvertidoId: linkedOrderId,
      ultimoContatoEm: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
  };

  const handleWhatsAppFollowUp = async (lead: CrmLead) => {
    const msg = `Olá, ${lead.clienteNome.split(/\s+/)[0] || 'Cliente'}! Passando para acompanhar o seu orçamento (${lead.titulo}) na Beju Caramelos. Como podemos ajudar?`;
    const phoneKey = normalizePhoneKey(lead.clienteTelefone);
    const matchedCustomer =
      customers.find(c => c.id === lead.clienteId) ||
      customers.find(c => normalizePhoneKey(c.telefone) === phoneKey);

    const res = await dispatchCrmMessageAsync({
      phone: lead.clienteTelefone,
      message: msg,
      mode: whatsappConfig?.transportMode,
      unidadeId: lead.unidadeId,
      clienteId: matchedCustomer?.id || null,
      leadId: lead.id,
      preferFreeText: true,
    });

    if (!res.ok) {
      if (res.code === 'WINDOW_EXPIRED') {
        const openManual = confirm(
          'A janela de 24h está encerrada para envio de texto livre pela API Oficial. Deseja abrir no WhatsApp Web/App (Modo Manual) ou usar um Modelo Meta no Chat?'
        );
        if (!openManual) return;
        dispatchCrmMessage({ phone: lead.clienteTelefone, message: msg, mode: 'MANUAL_WA_ME' });
      } else {
        alert(res.message || 'Falha ao enviar mensagem pelo WhatsApp.');
        return;
      }
    }

    const nowIso = new Date().toISOString();
    await onSaveLead({
      ...lead,
      ultimoContatoEm: nowIso,
      updatedAt: nowIso,
    });
    if (res.mode === 'CLOUD_API' && res.ok) {
      await onRefreshInteractions?.();
    } else if (matchedCustomer) {
      await onSaveInteraction({
        id: `crm-int-${Date.now()}`,
        clienteId: matchedCustomer.id,
        leadId: lead.id,
        tipo: 'FOLLOW_UP_LEAD',
        canal: 'WHATSAPP',
        mensagemResumo: `Follow-up: ${lead.titulo}`,
        operadorNome: userProfile.nome,
        createdAt: nowIso,
      });
    }
  };

  const handleSubmitLeadModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingLead?.titulo?.trim() || !editingLead?.clienteNome?.trim() || !editingLead?.clienteTelefone?.trim()) {
      alert('Preencha Título, Nome e Telefone da oportunidade.');
      return;
    }
    if (!editingLead.unidadeId) {
      alert('Selecione a unidade de atendimento.');
      return;
    }
    const targetStage = editingLead.etapa || FIXED_STAGE_NEW;
    const existingLead = editingLead.id ? leads.find(l => l.id === editingLead.id) : undefined;
    let resolvedOrderId = editingLead.pedidoConvertidoId;
    if (targetStage === FIXED_STAGE_WON && existingLead?.etapa !== FIXED_STAGE_WON) {
      const eligibility = resolveOrderEligibilityForClosing(editingLead, orders, leads);
      if (!eligibility.allowed) {
        setModalStageError(
          eligibility.blockedReason ||
            'Não é possível mover para Fechado sem um Pedido Confirmado.'
        );
        return;
      }
      resolvedOrderId = eligibility.order?.id || resolvedOrderId;
    }
    setModalStageError(null);

    const phoneKey = normalizePhoneKey(editingLead.clienteTelefone);
    const matchedCustomer =
      customers.find(c => c.id === editingLead.clienteId) ||
      customers.find(c => normalizePhoneKey(c.telefone) === phoneKey);
    const nowIso = new Date().toISOString();
    await onSaveLead({
      id: editingLead.id || `lead-${Date.now()}`,
      clienteId: matchedCustomer?.id || editingLead.clienteId,
      unidadeId: editingLead.unidadeId,
      titulo: editingLead.titulo.trim(),
      clienteNome: editingLead.clienteNome.trim(),
      clienteTelefone: formatPhoneBR(editingLead.clienteTelefone.trim()) || editingLead.clienteTelefone.trim(),
      origem: editingLead.origem || 'WHATSAPP',
      etapa: targetStage,
      valorEstimado: Math.max(0, Number(editingLead.valorEstimado) || 0),
      dataEvento: editingLead.dataEvento || undefined,
      temperatura: editingLead.temperatura || 'MORNO',
      motivoPerda: targetStage === FIXED_STAGE_LOST ? editingLead.motivoPerda?.trim() || undefined : undefined,
      pedidoConvertidoId: resolvedOrderId,
      ultimoContatoEm: editingLead.ultimoContatoEm || nowIso,
      responsavelNome: editingLead.responsavelNome || userProfile.nome,
      observacoes: editingLead.observacoes?.trim() || undefined,
      createdAt: editingLead.createdAt || nowIso,
      updatedAt: nowIso,
    });
    setIsLeadModalOpen(false);
  };

  const canDelete = canDeleteCrmRecords(userProfile.role);
  const nowMs = Date.now();
  const STALE_MS = 48 * 60 * 60 * 1000;

  return (
    <div className="flex-1 min-h-0 min-w-0 w-full max-w-full flex flex-col overflow-hidden">
      {/* Compact KPI Strip: grid-cols-2 mobile, 4 cols desktop */}
      <div className="px-3 py-2.5 sm:px-6 bg-white/80 border-b border-[#e2e8f0] shrink-0">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
          <div className="px-3 py-1.5 rounded-xl bg-white border border-[#e2e8f0] flex items-center justify-between gap-2 min-w-0">
            <div className="min-w-0">
              <span className="text-[10px] font-mono uppercase text-slate-500 block truncate">Em Negociação</span>
              <span className="text-xs sm:text-sm font-mono font-bold text-slate-900">
                R$ {formatCurrencyBR(metrics.openValue)}
              </span>
            </div>
            <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-full bg-blue-100 text-blue-800 shrink-0">
              {metrics.openCount}
            </span>
          </div>

          <div className="px-3 py-1.5 rounded-xl bg-white border border-[#e2e8f0] flex items-center justify-between gap-2 min-w-0">
            <div className="min-w-0">
              <span className="text-[10px] font-mono uppercase text-slate-500 block truncate">Previsão</span>
              <span className="text-xs sm:text-sm font-mono font-bold text-brand-700">
                R$ {formatCurrencyBR(metrics.weightedForecast)}
              </span>
            </div>
          </div>

          <div className="px-3 py-1.5 rounded-xl bg-white border border-[#e2e8f0] flex items-center justify-between gap-2 min-w-0">
            <div className="min-w-0">
              <span className="text-[10px] font-mono uppercase text-slate-500 block truncate">Fechados</span>
              <span className="text-xs sm:text-sm font-mono font-bold text-emerald-700">
                R$ {formatCurrencyBR(metrics.closedValue)}
              </span>
            </div>
            <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 shrink-0">
              {metrics.closedCount}
            </span>
          </div>

          <button
            type="button"
            onClick={() => setOnlyStale(prev => !prev)}
            className={`px-3 py-1.5 rounded-xl border flex items-center justify-between gap-2 min-w-0 text-left cursor-pointer transition-colors ${
              onlyStale
                ? 'bg-amber-50 border-amber-300'
                : 'bg-white border-[#e2e8f0] hover:bg-amber-50/40'
            }`}
          >
            <div className="min-w-0">
              <span className="text-[10px] font-mono uppercase text-slate-500 block truncate">Sem Retorno &gt;48h</span>
              <span className={`text-xs sm:text-sm font-mono font-bold ${metrics.staleCount > 0 ? 'text-amber-700' : 'text-slate-700'}`}>
                {metrics.staleCount} op.
              </span>
            </div>
            {metrics.staleCount > 0 && <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />}
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="px-3 py-2 sm:px-6 bg-white/60 border-b border-[#e2e8f0] grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 shrink-0 min-w-0 w-full max-w-full overflow-hidden">
        <div className="order-2 md:order-1 md:justify-self-start flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={() => setShowLost(prev => !prev)}
            className={`h-9 px-2.5 sm:px-3 rounded-lg text-xs font-semibold border cursor-pointer transition-colors inline-flex items-center whitespace-nowrap shrink-0 ${
              showLost
                ? 'bg-rose-600 text-white border-rose-600'
                : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
            }`}
          >
            {showLost ? 'Ocultar Perdidos' : 'Ver Perdidos'}
          </button>
        </div>

        <div className="order-1 md:order-2 md:justify-self-center w-full md:w-auto max-w-full min-w-0">
          <div
            className={`flex md:inline-flex flex-nowrap items-center h-9 w-full md:w-auto max-w-full min-w-0 overflow-hidden rounded-lg border divide-x divide-blue-200 shadow-xs transition-colors ${
              hasOriginOrTempFilter
                ? 'bg-blue-50 border-blue-400 ring-1 ring-blue-300/80'
                : 'bg-blue-50/90 border-blue-300 ring-1 ring-blue-200/70'
            }`}
          >
            {/* Origem */}
            <div
              className={`relative flex flex-1 md:flex-[0_1_auto] items-center gap-1 sm:gap-1.5 h-full min-w-0 pl-2 sm:pl-2.5 pr-5 sm:pr-6 transition-colors ${
                originFilter !== 'TODOS' ? 'bg-blue-200/70' : ''
              }`}
              title="Filtrar por Origem"
            >
              <Filter className="hidden sm:block w-3.5 h-3.5 text-blue-600 shrink-0" />
              <span className="text-[11px] font-bold text-blue-700 shrink-0">Origem:</span>
              <select
                value={originFilter}
                onChange={e => setOriginFilter(e.target.value as 'TODOS' | CrmLeadOrigin)}
                aria-label="Filtrar por Origem"
                className="appearance-none bg-transparent h-9 py-0 pr-5 -mr-4 leading-normal w-full md:w-auto max-w-full min-w-0 md:max-w-[110px] xl:max-w-[150px] truncate text-[11px] sm:text-xs font-bold text-blue-950 outline-none cursor-pointer"
              >
                <option value="TODOS">Todas</option>
                {(Object.entries(ORIGIN_LABELS) as Array<[CrmLeadOrigin, string]>).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-blue-600 pointer-events-none absolute right-1.5 sm:right-2 top-1/2 -translate-y-1/2" />
            </div>

            {/* Temperatura */}
            <div
              className={`relative flex flex-1 md:flex-[0_1_auto] items-center gap-1 sm:gap-1.5 h-full min-w-0 pl-2 sm:pl-2.5 pr-5 sm:pr-6 transition-colors ${
                tempFilter !== 'TODOS' ? 'bg-blue-200/70' : ''
              }`}
              title="Filtrar por Temperatura"
            >
              <Thermometer className="hidden sm:block w-3.5 h-3.5 text-blue-600 shrink-0" />
              <span className="text-[11px] font-bold text-blue-700 shrink-0">
                <span className="hidden xl:inline">Temperatura:</span>
                <span className="xl:hidden">Temp.:</span>
              </span>
              <select
                value={tempFilter}
                onChange={e => setTempFilter(e.target.value as 'TODOS' | CrmLeadTemperature)}
                aria-label="Filtrar por Temperatura"
                className="appearance-none bg-transparent h-9 py-0 pr-5 -mr-4 leading-normal w-full md:w-auto max-w-full min-w-0 md:max-w-[90px] xl:max-w-[110px] truncate text-[11px] sm:text-xs font-bold text-blue-950 outline-none cursor-pointer"
              >
                <option value="TODOS">Todas</option>
                <option value="QUENTE">Quente</option>
                <option value="MORNO">Morno</option>
                <option value="FRIO">Frio</option>
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-blue-600 pointer-events-none absolute right-1.5 sm:right-2 top-1/2 -translate-y-1/2" />
            </div>

            {/* Reset */}
            <button
              type="button"
              onClick={() => {
                setOriginFilter('TODOS');
                setTempFilter('TODOS');
              }}
              disabled={!hasOriginOrTempFilter}
              title={hasOriginOrTempFilter ? 'Limpar filtros de Origem e Temperatura' : 'Limpar filtros (no padrão)'}
              aria-label="Limpar filtros de Origem e Temperatura"
              className={`h-full px-2 flex items-center justify-center transition-colors shrink-0 ${
                hasOriginOrTempFilter
                  ? 'text-rose-600 bg-rose-50/80 hover:text-rose-700 hover:bg-rose-100 cursor-pointer'
                  : 'text-blue-400/70 cursor-not-allowed'
              }`}
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="order-3 md:justify-self-end w-full md:max-w-xs min-w-0">
          <SearchInput
            value={searchTerm}
            onChange={setSearchTerm}
            placeholder="Buscar oportunidade, cliente ou telefone..."
          />
        </div>
      </div>

      {/* Stage Block Error Banner */}
      {stageBlockError && (
        <div className="mx-3 mt-2.5 sm:mx-6 px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            <span className="font-semibold">{stageBlockError}</span>
          </div>
          <button
            type="button"
            onClick={() => setStageBlockError(null)}
            aria-label="Fechar aviso"
            className="p-1 text-rose-500 hover:text-rose-800 rounded cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Kanban Board / Cards / Table */}
      {viewMode === 'BOARD' ? (
      <div className="flex-1 min-h-0 min-w-0 w-full max-w-full overflow-y-auto md:overflow-y-hidden md:overflow-x-auto p-2.5 sm:p-3">
        <div className="flex flex-col md:flex-row gap-2 md:h-full w-full min-w-0">
          {activeColumns.map((col, colIdx) => {
            const theme = getProgressiveStageTheme(colIdx, activeColumns.length);
            const colLeads = filteredLeads.filter(l => l.etapa === col.key);
            const colSum = colLeads.reduce((s, l) => s + (Number(l.valorEstimado) || 0), 0);
            return (
                <div
                  key={col.key}
                  onDragOver={e => e.preventDefault()}
                  onDrop={() => void handleDropOnStage(col.key)}
                  className={`w-full md:flex-1 ${
                    activeColumns.length > 6 ? 'md:min-w-[140px]' : 'md:min-w-0'
                  } bg-white border ${theme.columnBorder} rounded-xl flex flex-col md:h-full overflow-hidden shadow-2xs`}
                >
                  <div className={`px-2.5 py-2 ${theme.headerBg} flex items-center justify-between gap-1.5 shrink-0 min-w-0`}>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1 min-w-0">
                        <span title={col.label} className="text-xs font-bold text-slate-900 truncate">{col.label}</span>
                        <span className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-full border shrink-0 ${theme.countBadge}`}>
                          {colLeads.length}
                        </span>
                      </div>
                      <span
                        title={`${col.probability}% • R$ ${formatCurrencyBR(colSum)}`}
                        className="text-[10px] font-mono text-slate-600 block truncate"
                      >
                        {col.probability}% • R$ {formatCurrencyBR(colSum)}
                      </span>
                    </div>
                  </div>

                  <div className={`p-1.5 sm:p-2 space-y-2 md:flex-1 md:min-h-0 md:overflow-y-auto overflow-x-hidden ${theme.bodyBg}`}>
                    {colLeads.length === 0 ? (
                      <div className="py-6 text-center text-[11px] text-slate-400 italic">
                        Nenhuma oportunidade
                      </div>
                    ) : (
                      colLeads.map(lead => {
                        const tempMeta = TEMP_BADGES[lead.temperatura] || TEMP_BADGES.MORNO;
                        const TempIcon = tempMeta.icon;
                        const isClosed = lead.etapa === FIXED_STAGE_WON || lead.etapa === FIXED_STAGE_LOST;
                        const lastTs = new Date(lead.ultimoContatoEm || lead.createdAt).getTime();
                        const isStale = !isClosed && !Number.isNaN(lastTs) && nowMs - lastTs > STALE_MS;
                        const unitName = units.find(u => u.id === lead.unidadeId)?.nome || '';
                        const linkedOrder = lead.pedidoConvertidoId
                          ? orders.find(o => o.id === lead.pedidoConvertidoId)
                          : undefined;
                        const isEditing = isLeadModalOpen && editingLead?.id === lead.id;
                        return (
                          <div
                            key={lead.id}
                            draggable
                            onDragStart={() => setDraggedLeadId(lead.id)}
                            onClick={() => openEditLead(lead)}
                            className={`p-2 rounded-xl border transition-colors cursor-pointer space-y-1.5 min-w-0 overflow-hidden ${
                              isEditing
                                ? `${theme.cardCls} ring-2 ring-brand-500 shadow-sm`
                                : theme.cardCls
                            }`}
                          >
                          <div className="flex items-start justify-between gap-1 min-w-0">
                            <div className="min-w-0 flex-1">
                              <h4 title={lead.titulo} className="text-xs font-bold text-slate-900 truncate">{lead.titulo}</h4>
                              <p title={lead.clienteNome} className="text-[11px] font-semibold text-red-600 truncate">{lead.clienteNome}</p>
                            </div>
                            <span title={tempMeta.label} className={`inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded-full border shrink-0 ${tempMeta.cls}`}>
                              <TempIcon className="w-2.5 h-2.5 shrink-0" />
                              <span className="hidden 2xl:inline">{tempMeta.label}</span>
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] font-mono">
                            <span className="font-bold text-emerald-700">
                              R$ {formatCurrencyBR(lead.valorEstimado)}
                            </span>
                            {lead.dataEvento && /^\d{4}-\d{2}-\d{2}$/.test(lead.dataEvento) && (
                              <span className="inline-flex items-center gap-1 text-[10px] text-slate-500">
                                <Calendar className="w-3 h-3" />
                                {lead.dataEvento.split('-').reverse().join('/')}
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-1 text-[10px]">
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-semibold">
                              {ORIGIN_LABELS[lead.origem] || lead.origem}
                            </span>
                            {unitName && (
                              <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 font-semibold truncate max-w-[110px]">
                                {unitName}
                              </span>
                            )}
                            {isStale && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-bold">
                                &gt;48h
                              </span>
                            )}
                            {linkedOrder && (
                              <span
                                className={`px-1.5 py-0.5 rounded font-semibold border ${
                                  isOrderConfirmedForClosing(linkedOrder.status)
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : linkedOrder.status === 'PENDENTE'
                                      ? 'bg-amber-50 text-amber-800 border-amber-200'
                                      : 'bg-rose-50 text-rose-700 border-rose-200'
                                }`}
                              >
                                {linkedOrder.numeroPedido} • {ORDER_STATUS_LABELS[linkedOrder.status]}
                              </span>
                            )}
                            {renderLeadChatTags(lead)}
                          </div>

                          {/* Card Actions (stopPropagation) */}
                          <div
                            onClick={e => e.stopPropagation()}
                            className="pt-1.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-1"
                          >
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={colIdx === 0}
                                onClick={() => void handleMoveStage(lead, -1)}
                                title="Mover para etapa anterior"
                                aria-label="Etapa anterior"
                                className="p-1 rounded border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-35 cursor-pointer"
                              >
                                <ArrowLeft className="w-3 h-3 text-slate-600" />
                              </button>
                              <button
                                type="button"
                                disabled={colIdx === activeColumns.length - 1}
                                onClick={() => void handleMoveStage(lead, 1)}
                                title="Avançar etapa"
                                aria-label="Próxima etapa"
                                className="p-1 rounded border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-35 cursor-pointer"
                              >
                                <ArrowRight className="w-3 h-3 text-slate-600" />
                              </button>
                            </div>

                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => void handleWhatsAppFollowUp(lead)}
                                title="Enviar follow-up no WhatsApp"
                                aria-label="Enviar follow-up no WhatsApp"
                                className="inline-flex items-center gap-1 px-1.5 py-1 rounded bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-[10px] font-bold cursor-pointer"
                              >
                                <MessageCircle className="w-3 h-3 shrink-0" />
                                <span className="hidden 2xl:inline">WhatsApp</span>
                              </button>
                              {lead.etapa !== FIXED_STAGE_LOST && (
                                <button
                                  type="button"
                                  onClick={() => onConvertLeadToOrder(lead)}
                                  title="Gerar Pedido a partir desta oportunidade"
                                  aria-label="Gerar Pedido"
                                  className="inline-flex items-center gap-1 px-1.5 py-1 rounded bg-brand-600 hover:bg-brand-700 text-white text-[10px] font-bold cursor-pointer"
                                >
                                  <ShoppingBag className="w-3 h-3 shrink-0" />
                                  <span>Pedido</span>
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                  </div>
                </div>
              );
          })}
          {activeColumns.length > 6 && (
            <div className="hidden md:block w-1 shrink-0" aria-hidden="true" />
          )}
        </div>
      </div>
      ) : viewMode === 'CARDS' ? (
        <div className="flex-1 min-h-0 min-w-0 w-full max-w-full overflow-y-auto p-3 sm:p-5">
          {filteredLeads.length === 0 ? (
            <div className="py-12 text-center bg-white border border-[#e2e8f0] rounded-xl text-xs text-slate-400 italic">
              Nenhuma oportunidade encontrada
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-2.5">
              {filteredLeads.map(lead => {
                const colIdx = Math.max(
                  0,
                  activeColumns.findIndex(c => c.key === lead.etapa)
                );
                const col = activeColumns[colIdx];
                const theme = getProgressiveStageTheme(colIdx, activeColumns.length);
                const tempMeta = TEMP_BADGES[lead.temperatura] || TEMP_BADGES.MORNO;
                const TempIcon = tempMeta.icon;
                const isClosed = lead.etapa === FIXED_STAGE_WON || lead.etapa === FIXED_STAGE_LOST;
                const lastTs = new Date(lead.ultimoContatoEm || lead.createdAt).getTime();
                const isStale = !isClosed && !Number.isNaN(lastTs) && nowMs - lastTs > STALE_MS;
                const unitName = units.find(u => u.id === lead.unidadeId)?.nome || '';
                const linkedOrder = lead.pedidoConvertidoId
                  ? orders.find(o => o.id === lead.pedidoConvertidoId)
                  : undefined;
                const isEditing = isLeadModalOpen && editingLead?.id === lead.id;

                return (
                  <div
                    key={lead.id}
                    onClick={() => openEditLead(lead)}
                    className={`p-2.5 rounded-xl border transition-colors cursor-pointer space-y-2 min-w-0 overflow-hidden ${
                      isEditing ? `${theme.cardCls} ring-2 ring-brand-500 shadow-sm` : theme.cardCls
                    }`}
                  >
                    <div className="flex items-start justify-between gap-1.5 min-w-0">
                      <div className="min-w-0 flex-1">
                        <span
                          className={`inline-block mb-1 text-[10px] font-bold px-1.5 py-0.5 rounded-full border ${theme.countBadge}`}
                        >
                          {col?.label || lead.etapa}
                        </span>
                        <h4 title={lead.titulo} className="text-xs font-bold text-slate-900 truncate">
                          {lead.titulo}
                        </h4>
                        <p title={lead.clienteNome} className="text-[11px] font-semibold text-red-600 truncate">
                          {lead.clienteNome}
                        </p>
                      </div>
                      <span
                        title={tempMeta.label}
                        className={`inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded-full border shrink-0 ${tempMeta.cls}`}
                      >
                        <TempIcon className="w-2.5 h-2.5 shrink-0" />
                        <span>{tempMeta.label}</span>
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] font-mono">
                      <span className="font-bold text-emerald-700">
                        R$ {formatCurrencyBR(lead.valorEstimado)}
                      </span>
                      {lead.dataEvento && /^\d{4}-\d{2}-\d{2}$/.test(lead.dataEvento) && (
                        <span className="inline-flex items-center gap-1 text-[10px] text-slate-500">
                          <Calendar className="w-3 h-3" />
                          {lead.dataEvento.split('-').reverse().join('/')}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1 text-[10px]">
                      <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-semibold">
                        {ORIGIN_LABELS[lead.origem] || lead.origem}
                      </span>
                      {unitName && (
                        <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 font-semibold truncate max-w-[110px]">
                          {unitName}
                        </span>
                      )}
                      {isStale && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-bold">
                          &gt;48h
                        </span>
                      )}
                      {linkedOrder && (
                        <span
                          className={`px-1.5 py-0.5 rounded font-semibold border ${
                            isOrderConfirmedForClosing(linkedOrder.status)
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : linkedOrder.status === 'PENDENTE'
                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                : 'bg-rose-50 text-rose-700 border-rose-200'
                          }`}
                        >
                          {linkedOrder.numeroPedido} • {ORDER_STATUS_LABELS[linkedOrder.status]}
                        </span>
                      )}
                      {renderLeadChatTags(lead)}
                    </div>

                    <div
                      onClick={e => e.stopPropagation()}
                      className="pt-1.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-1"
                    >
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={colIdx === 0}
                          onClick={() => void handleMoveStage(lead, -1)}
                          title="Mover para etapa anterior"
                          aria-label="Etapa anterior"
                          className="p-1 rounded border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-35 cursor-pointer"
                        >
                          <ArrowLeft className="w-3 h-3 text-slate-600" />
                        </button>
                        <button
                          type="button"
                          disabled={colIdx >= activeColumns.length - 1}
                          onClick={() => void handleMoveStage(lead, 1)}
                          title="Avançar etapa"
                          aria-label="Próxima etapa"
                          className="p-1 rounded border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-35 cursor-pointer"
                        >
                          <ArrowRight className="w-3 h-3 text-slate-600" />
                        </button>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void handleWhatsAppFollowUp(lead)}
                          title="Enviar follow-up no WhatsApp"
                          aria-label="Enviar follow-up no WhatsApp"
                          className="inline-flex items-center gap-1 px-1.5 py-1 rounded bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-[10px] font-bold cursor-pointer"
                        >
                          <MessageCircle className="w-3 h-3 shrink-0" />
                          <span>WhatsApp</span>
                        </button>
                        {lead.etapa !== FIXED_STAGE_LOST && (
                          <button
                            type="button"
                            onClick={() => onConvertLeadToOrder(lead)}
                            title="Gerar Pedido a partir desta oportunidade"
                            aria-label="Gerar Pedido"
                            className="inline-flex items-center gap-1 px-1.5 py-1 rounded bg-brand-600 hover:bg-brand-700 text-white text-[10px] font-bold cursor-pointer"
                          >
                            <ShoppingBag className="w-3 h-3 shrink-0" />
                            <span>Pedido</span>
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
      ) : (
        <div className="flex-1 min-h-0 min-w-0 w-full max-w-full overflow-y-auto p-3 sm:p-5">
          {filteredLeads.length === 0 ? (
            <div className="py-12 text-center bg-white border border-[#e2e8f0] rounded-xl text-xs text-slate-400 italic">
              Nenhuma oportunidade encontrada
            </div>
          ) : (
            <div className="bg-white border border-[#e2e8f0] rounded-xl overflow-auto max-h-full max-w-full shadow-2xs">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 z-10 bg-emerald-50 border-b border-emerald-200 text-xs font-mono uppercase text-emerald-950">
                  <tr>
                    <th className="py-2.5 px-3 font-bold">Oportunidade</th>
                    <th className="py-2.5 px-3 font-bold">Etapa</th>
                    <th className="py-2.5 px-3 font-bold text-center">Temp.</th>
                    <th className="py-2.5 px-3 font-bold text-right">Valor</th>
                    <th className="py-2.5 px-3 font-bold">Evento / Origem</th>
                    <th className="py-2.5 px-3 font-bold text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredLeads.map(lead => {
                    const colIdx = Math.max(
                      0,
                      activeColumns.findIndex(c => c.key === lead.etapa)
                    );
                    const col = activeColumns[colIdx];
                    const theme = getProgressiveStageTheme(colIdx, activeColumns.length);
                    const tempMeta = TEMP_BADGES[lead.temperatura] || TEMP_BADGES.MORNO;
                    const TempIcon = tempMeta.icon;
                    const unitName = units.find(u => u.id === lead.unidadeId)?.nome || '';
                    const linkedOrder = lead.pedidoConvertidoId
                      ? orders.find(o => o.id === lead.pedidoConvertidoId)
                      : undefined;
                    const isEditing = isLeadModalOpen && editingLead?.id === lead.id;

                    return (
                      <tr
                        key={lead.id}
                        onClick={() => openEditLead(lead)}
                        className={`cursor-pointer transition-colors ${
                          isEditing ? 'bg-emerald-100/70' : 'hover:bg-slate-50/70'
                        }`}
                      >
                        <td className="py-2 px-3">
                          <div className="font-bold text-slate-900">{lead.titulo}</div>
                          <div className="text-[11px] font-semibold text-red-600">{lead.clienteNome}</div>
                          {linkedOrder && (
                            <span
                              className={`inline-block mt-0.5 px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                                isOrderConfirmedForClosing(linkedOrder.status)
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : linkedOrder.status === 'PENDENTE'
                                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                                    : 'bg-rose-50 text-rose-700 border-rose-200'
                              }`}
                            >
                              {linkedOrder.numeroPedido} • {ORDER_STATUS_LABELS[linkedOrder.status]}
                            </span>
                          )}
                          {(() => {
                            const tags = renderLeadChatTags(lead);
                            return tags ? (
                              <div className="flex flex-wrap items-center gap-1 mt-1">{tags}</div>
                            ) : null;
                          })()}
                        </td>
                        <td className="py-2 px-3">
                          <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${theme.countBadge}`}>
                            {col?.label || lead.etapa}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-center">
                          <span className={`inline-flex items-center gap-0.5 text-[10px] font-bold px-2 py-0.5 rounded-full border ${tempMeta.cls}`}>
                            <TempIcon className="w-2.5 h-2.5 shrink-0" />
                            <span>{tempMeta.label}</span>
                          </span>
                        </td>
                        <td className="py-2 px-3 text-right font-mono font-bold text-emerald-700 whitespace-nowrap">
                          R$ {formatCurrencyBR(lead.valorEstimado)}
                        </td>
                        <td className="py-2 px-3 text-[11px] text-slate-600">
                          <div>{ORIGIN_LABELS[lead.origem] || lead.origem}{unitName ? ` • ${unitName}` : ''}</div>
                          {lead.dataEvento && /^\d{4}-\d{2}-\d{2}$/.test(lead.dataEvento) && (
                            <div className="text-[10px] font-mono text-slate-500">
                              Evento: {lead.dataEvento.split('-').reverse().join('/')}
                            </div>
                          )}
                        </td>
                        <td
                          className="py-2 px-3 text-right whitespace-nowrap"
                          onClick={e => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={colIdx === 0}
                              onClick={() => void handleMoveStage(lead, -1)}
                              title="Mover para etapa anterior"
                              aria-label="Etapa anterior"
                              className="p-1 rounded border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-35 cursor-pointer"
                            >
                              <ArrowLeft className="w-3 h-3 text-slate-600" />
                            </button>
                            <button
                              type="button"
                              disabled={colIdx >= activeColumns.length - 1}
                              onClick={() => void handleMoveStage(lead, 1)}
                              title="Avançar etapa"
                              aria-label="Próxima etapa"
                              className="p-1 rounded border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-35 cursor-pointer"
                            >
                              <ArrowRight className="w-3 h-3 text-slate-600" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleWhatsAppFollowUp(lead)}
                              title="Enviar follow-up no WhatsApp"
                              aria-label="Enviar follow-up no WhatsApp"
                              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-[10px] font-bold cursor-pointer"
                            >
                              <MessageCircle className="w-3 h-3 shrink-0" />
                              <span>WhatsApp</span>
                            </button>
                            {lead.etapa !== FIXED_STAGE_LOST && (
                              <button
                                type="button"
                                onClick={() => onConvertLeadToOrder(lead)}
                                title="Gerar Pedido a partir desta oportunidade"
                                aria-label="Gerar Pedido"
                                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-brand-600 hover:bg-brand-700 text-white text-[10px] font-bold cursor-pointer"
                              >
                                <ShoppingBag className="w-3 h-3 shrink-0" />
                                <span>Pedido</span>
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
        </div>
      )}

      {/* Lead Create / Edit Modal */}
      {isLeadModalOpen && editingLead && (
        <div className="fixed inset-0 z-[70] bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4">
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-lg max-h-[92dvh] flex flex-col overflow-hidden">
            <div className="px-4 py-3 bg-[#f8f9ff] border-b border-slate-200 flex items-center justify-between shrink-0">
              <h3 className="text-sm font-bold text-slate-900">
                {editingLead.id ? 'Editar Oportunidade' : 'Nova Oportunidade'}
              </h3>
              <button
                type="button"
                onClick={() => setIsLeadModalOpen(false)}
                aria-label="Fechar modal"
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmitLeadModal} className="p-4 space-y-3 text-xs overflow-y-auto">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Título da Oportunidade *</label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Bolo Casamento 3 andares / 100 caixas corporativas"
                  value={editingLead.titulo || ''}
                  onChange={e => setEditingLead({ ...editingLead, titulo: e.target.value })}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-brand-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="relative">
                  <label className="block font-semibold text-slate-700 mb-1">Cliente *</label>
                  <SearchInput
                    value={editingLead.clienteNome || ''}
                    placeholder="Buscar cliente ou digitar novo..."
                    onFocus={() => setShowCustomerSuggestions(true)}
                    onBlur={() => setTimeout(() => setShowCustomerSuggestions(false), 180)}
                    onChange={val => {
                      const matched = customers.find(c => c.id === editingLead.clienteId);
                      setEditingLead({
                        ...editingLead,
                        clienteNome: val,
                        clienteId: matched && matched.nome === val ? matched.id : undefined,
                      });
                      setShowCustomerSuggestions(true);
                    }}
                    onClear={() => {
                      setEditingLead({
                        ...editingLead,
                        clienteNome: '',
                        clienteId: undefined,
                      });
                      setShowCustomerSuggestions(true);
                    }}
                    iconClassName="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    inputClassName="w-full h-9 bg-white border border-slate-300 rounded-lg pl-8 pr-8 text-xs focus:outline-none focus:border-brand-500"
                  />
                  {showCustomerSuggestions && (() => {
                    const query = normalizeSearchText(editingLead.clienteNome).trim();
                    const rawDigits = (editingLead.clienteNome || '').replace(/\D/g, '');
                    const matched = customers.filter(c => {
                      if (!query) return true;
                      if (normalizeSearchText(c.nome).includes(query)) return true;
                      if (normalizeSearchText(c.telefone).includes(query)) return true;
                      return rawDigits.length >= 3 && c.telefone.replace(/\D/g, '').includes(rawDigits);
                    });
                    if (matched.length === 0) return null;
                    return (
                      <div className="absolute right-0 left-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-lg max-h-48 overflow-y-auto z-30 divide-y divide-slate-100">
                        {matched.map(c => (
                          <button
                            key={c.id}
                            type="button"
                            onMouseDown={e => {
                              e.preventDefault();
                              setEditingLead(prev => ({
                                ...prev,
                                clienteId: c.id,
                                clienteNome: c.nome,
                                clienteTelefone: formatPhoneBR(c.telefone) || c.telefone,
                              }));
                              setShowCustomerSuggestions(false);
                            }}
                            className="w-full text-left px-3 py-2 hover:bg-brand-50 transition-colors text-xs cursor-pointer"
                          >
                            <div className="font-bold text-slate-900 truncate">{c.nome}</div>
                            <div className="text-[10px] font-mono text-slate-500">{c.telefone}</div>
                          </button>
                        ))}
                      </div>
                    );
                  })()}
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">WhatsApp *</label>
                  <input
                    type="tel"
                    required
                    value={editingLead.clienteTelefone || ''}
                    onChange={e => setEditingLead({ ...editingLead, clienteTelefone: formatPhoneBR(e.target.value) })}
                    placeholder="(71) 99999-9999"
                    className="w-full h-9 px-3 bg-white border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Unidade *</label>
                  <div className="relative flex items-center">
                    <select
                      value={editingLead.unidadeId || ''}
                      onChange={e => setEditingLead({ ...editingLead, unidadeId: e.target.value })}
                      className="w-full h-9 appearance-none bg-white border border-slate-300 rounded-lg pl-2.5 pr-7 text-xs cursor-pointer"
                    >
                      {selectableUnits.map(u => (
                        <option key={u.id} value={u.id}>
                          {u.nome}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
                  </div>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Etapa</label>
                  <div className="relative flex items-center">
                    <select
                      value={editingLead.etapa || FIXED_STAGE_NEW}
                      onChange={e => {
                        setModalStageError(null);
                        setEditingLead({ ...editingLead, etapa: e.target.value });
                      }}
                      className="w-full h-9 appearance-none bg-white border border-slate-300 rounded-lg pl-2.5 pr-7 text-xs cursor-pointer"
                    >
                      {stages.filter(s => s.active || s.key === editingLead.etapa).map(s => (
                        <option key={s.key} value={s.key}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
                  </div>
                </div>
              </div>

              {(() => {
                const linkedOrder = editingLead.pedidoConvertidoId
                  ? orders.find(o => o.id === editingLead.pedidoConvertidoId)
                  : undefined;
                if (!linkedOrder && !modalStageError) return null;
                return (
                  <div className="space-y-1.5">
                    {linkedOrder && (
                      <div
                        className={`px-3 py-2 rounded-lg border text-[11px] font-semibold flex items-center justify-between gap-2 ${
                          isOrderConfirmedForClosing(linkedOrder.status)
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                            : linkedOrder.status === 'PENDENTE'
                              ? 'bg-amber-50 border-amber-200 text-amber-800'
                              : 'bg-rose-50 border-rose-200 text-rose-800'
                        }`}
                      >
                        <span>
                          Pedido vinculado: {linkedOrder.numeroPedido} ({ORDER_STATUS_LABELS[linkedOrder.status]})
                        </span>
                      </div>
                    )}
                    {modalStageError && (
                      <div className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-[11px] font-semibold flex items-center justify-between gap-2">
                        <span>{modalStageError}</span>
                        {editingLead.id && editingLead.etapa === FIXED_STAGE_WON && !linkedOrder && (
                          <button
                            type="button"
                            onClick={() => {
                              const fullLead = leads.find(l => l.id === editingLead.id);
                              if (fullLead) {
                                setIsLeadModalOpen(false);
                                onConvertLeadToOrder(fullLead);
                              }
                            }}
                            className="px-2 py-1 rounded bg-brand-600 hover:bg-brand-700 text-white font-bold shrink-0 cursor-pointer"
                          >
                            Gerar Pedido
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })()}

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Valor Estimado (R$)</label>
                  <CurrencyInput
                    value={Number(editingLead.valorEstimado || 0)}
                    onChangeValue={val => setEditingLead({ ...editingLead, valorEstimado: val })}
                    className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Temperatura</label>
                  <div className="relative flex items-center">
                    <select
                      value={editingLead.temperatura || 'MORNO'}
                      onChange={e =>
                        setEditingLead({ ...editingLead, temperatura: e.target.value as CrmLeadTemperature })
                      }
                      className="w-full h-9 appearance-none bg-white border border-slate-300 rounded-lg pl-2.5 pr-7 text-xs cursor-pointer"
                    >
                      <option value="QUENTE">Quente</option>
                      <option value="MORNO">Morno</option>
                      <option value="FRIO">Frio</option>
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
                  </div>
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="block font-semibold text-slate-700 mb-1">Data do Evento</label>
                  <input
                    type="date"
                    value={editingLead.dataEvento || ''}
                    onChange={e => setEditingLead({ ...editingLead, dataEvento: e.target.value })}
                    className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Origem</label>
                <div className="relative flex items-center">
                  <select
                    value={editingLead.origem || 'WHATSAPP'}
                    onChange={e => setEditingLead({ ...editingLead, origem: e.target.value as CrmLeadOrigin })}
                    className="w-full h-9 appearance-none bg-white border border-slate-300 rounded-lg pl-2.5 pr-7 text-xs cursor-pointer"
                  >
                    {Object.entries(ORIGIN_LABELS).map(([k, lbl]) => (
                      <option key={k} value={k}>
                        {lbl}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
                </div>
              </div>

              {editingLead.etapa === FIXED_STAGE_LOST && (
                <div>
                  <label className="block font-semibold text-rose-700 mb-1">Motivo da Perda</label>
                  <input
                    type="text"
                    placeholder="Ex: Preço, prazo, desistência..."
                    value={editingLead.motivoPerda || ''}
                    onChange={e => setEditingLead({ ...editingLead, motivoPerda: e.target.value })}
                    className="w-full px-3 py-2 bg-rose-50/40 border border-rose-200 rounded-lg"
                  />
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Observações</label>
                <textarea
                  rows={3}
                  value={editingLead.observacoes || ''}
                  onChange={e => setEditingLead({ ...editingLead, observacoes: e.target.value })}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg"
                />
              </div>

              {(() => {
                const phoneKey = normalizePhoneKey(editingLead.clienteTelefone || '');
                const matchedCust =
                  customers.find(c => c.id === editingLead.clienteId) ||
                  (phoneKey ? customers.find(c => normalizePhoneKey(c.telefone) === phoneKey) : undefined);
                const matchedCustomerId = matchedCust?.id;
                const leadInteractions = interactions.filter(
                  i =>
                    (editingLead.id && i.leadId === editingLead.id) ||
                    (matchedCustomerId && i.clienteId === matchedCustomerId)
                );
                return (
                  <CrmInteractionsTimeline
                    interactions={leadInteractions}
                    title="Histórico de Contatos (WhatsApp / CRM)"
                    canDelete={canDelete}
                    onDeleteInteraction={onDeleteInteraction}
                    onVerifyPin={onVerifyPin}
                    disabledNoteHint="Selecione um cliente cadastrado acima para registrar anotações da conversa."
                    onAddManualNote={
                      matchedCustomerId
                        ? async (summary) => {
                            const nowIso = new Date().toISOString();
                            await onSaveInteraction({
                              id: `crm-int-${Date.now()}`,
                              clienteId: matchedCustomerId,
                              leadId: editingLead.id,
                              tipo: 'FOLLOW_UP_LEAD',
                              canal: 'WHATSAPP',
                              mensagemResumo: summary,
                              operadorNome: userProfile.nome,
                              createdAt: nowIso,
                            });
                            setEditingLead(prev => (prev ? { ...prev, ultimoContatoEm: nowIso } : prev));
                            if (editingLead.id) {
                              const existing = leads.find(l => l.id === editingLead.id);
                              if (existing) {
                                await onSaveLead({
                                  ...existing,
                                  ultimoContatoEm: nowIso,
                                  updatedAt: nowIso,
                                });
                              }
                            }
                          }
                        : undefined
                    }
                  />
                );
              })()}

              <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {editingLead.id && canDelete && (
                    <button
                      type="button"
                      onClick={async () => {
                        if (confirm(`Excluir a oportunidade "${editingLead.titulo}"?`)) {
                          await onDeleteLead(editingLead.id!);
                          setIsLeadModalOpen(false);
                        }
                      }}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 font-semibold cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Excluir</span>
                    </button>
                  )}
                  {editingLead.id && onReturnLeadToProspecting && (
                    <button
                      type="button"
                      onClick={() => {
                        const fullLead = leads.find(l => l.id === editingLead.id);
                        if (!fullLead) return;
                        const defaultEmail =
                          userProfile.role === 'ADMIN'
                            ? userProfile.email
                            : adminUsers[0]?.email || '';
                        setReturnTargetLead(fullLead);
                        setReturnAdminEmail(defaultEmail);
                        setReturnAdminPin('');
                        setReturnError(null);
                      }}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-teal-300 bg-teal-50 hover:bg-teal-100 text-teal-800 font-semibold cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Devolver p/ Prospecção</span>
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsLeadModalOpen(false)}
                    className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 font-semibold text-slate-700 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand-600 hover:bg-brand-700 text-white font-bold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Salvar Oportunidade</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Admin Approval Modal: Return Lead to Prospecção */}
      {returnTargetLead && (
        <div className="fixed inset-0 z-[80] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4">
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-4 py-3 bg-amber-50 border-b border-amber-200 flex items-center justify-between">
              <div className="flex items-center gap-2 min-w-0">
                <Lock className="w-4 h-4 text-amber-700 shrink-0" />
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900 truncate">
                    Autorização de Administrador
                  </h3>
                  <p className="text-[11px] text-amber-800 truncate">
                    Devolver &ldquo;{returnTargetLead.clienteNome}&rdquo; para Prospecção
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !returningLead && setReturnTargetLead(null)}
                aria-label="Fechar autorização"
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={async e => {
                e.preventDefault();
                if (!onReturnLeadToProspecting || !returnTargetLead) return;
                setReturnError(null);
                setReturningLead(true);
                try {
                  await onReturnLeadToProspecting(
                    returnTargetLead,
                    returnAdminEmail,
                    returnAdminPin
                  );
                  setReturnTargetLead(null);
                  setIsLeadModalOpen(false);
                } catch (err: any) {
                  setReturnError(err?.message || 'Aceite de administrador inválido.');
                } finally {
                  setReturningLead(false);
                }
              }}
              className="p-4 space-y-3 text-xs"
            >
              <p className="text-[11px] text-slate-600 leading-relaxed">
                Esta ação remove a oportunidade do <strong>Funil</strong> e devolve o contato para a aba{' '}
                <strong>Prospecção</strong> como <em>Não Contatado</em>. Um administrador precisa aprovar com e-mail e senha de 8 dígitos.
              </p>

              {returnError && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 font-semibold">
                  {returnError}
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Administrador</label>
                {adminUsers.length > 0 ? (
                  <div className="relative">
                    <select
                      value={returnAdminEmail}
                      onChange={e => setReturnAdminEmail(e.target.value)}
                      className="w-full h-9 appearance-none bg-white border border-slate-300 rounded-lg pl-2.5 pr-7 text-xs font-semibold cursor-pointer"
                    >
                      {adminUsers.map(a => (
                        <option key={a.email} value={a.email}>
                          {a.nome} ({a.email})
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
                  </div>
                ) : (
                  <input
                    type="email"
                    required
                    value={returnAdminEmail}
                    onChange={e => setReturnAdminEmail(e.target.value)}
                    placeholder="admin@beju.com.br"
                    className="w-full h-9 px-3 bg-white border border-slate-300 rounded-lg"
                  />
                )}
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Senha de 8 dígitos do Administrador
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={8}
                  required
                  autoFocus
                  value={returnAdminPin}
                  onChange={e => setReturnAdminPin(e.target.value.replace(/\D/g, '').slice(0, 8))}
                  placeholder="••••••••"
                  className="w-full h-9 px-3 bg-white border border-slate-300 rounded-lg font-mono tracking-widest"
                />
              </div>

              <div className="pt-2 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={returningLead}
                  onClick={() => setReturnTargetLead(null)}
                  className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-bold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={returningLead || returnAdminPin.length !== 8}
                  className="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white font-bold cursor-pointer"
                >
                  {returningLead ? 'Autorizando...' : 'Confirmar Devolução'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
