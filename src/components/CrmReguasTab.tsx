import React, { useMemo, useState } from 'react';
import { useCompactToolbar } from '../hooks/useCompactToolbar';
import { normalizeSearchText } from '../utils/textSearch';
import {
  CrmInteraction,
  CrmPlaybookTriggerType,
  CrmReguasConfig,
  CrmWhatsAppCloudConfig,
  Customer,
  FinancialPaymentChannel,
  Order,
  OrderFinancialRecord,
  Product,
  StoreUnit,
  UserProfile,
  WhatsAppConversation,
} from '../types';
import {
  PlaybookQueueEligibility,
  PlaybookQueueItem,
  buildPlaybookQueue,
  formatDeliveryDateBR,
} from '../utils/crmEngine';
import {
  buildMetaTemplateBodyParams,
  buildTrackedCardapioUrl,
  dispatchCrmMessageAsync,
  renderCrmTemplate,
  resolveMetaTemplateForTrigger,
} from '../services/crmWhatsAppAdapter';
import { useExpandedGroups } from '../hooks/useExpandedGroups';
import {
  buildChatTagsLookup,
  getChatTagColorClass,
  resolveContactChatTags,
} from '../utils/chatTags';
import { formatCurrencyBR } from './CurrencyInput';
import { SearchInput } from './SearchInput';
import {
  AlertTriangle,
  Ban,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  ExternalLink,
  Loader2,
  MessageCircle,
  RotateCcw,
  Send,
  ShieldOff,
  Star,
  Tag,
  UserCheck,
  X,
} from 'lucide-react';

interface CrmReguasTabProps {
  customers: Customer[];
  orders: Order[];
  products: Product[];
  units: StoreUnit[];
  interactions: CrmInteraction[];
  whatsappConversations?: WhatsAppConversation[];
  reguasConfig: CrmReguasConfig;
  financialRecords: OrderFinancialRecord[];
  financialChannels: FinancialPaymentChannel[];
  userProfile: UserProfile;
  activeUnitId?: string;
  viewMode: 'BOARD' | 'CARDS' | 'TABLE';
  whatsappConfig?: CrmWhatsAppCloudConfig;
  monthlyMarketingUsed?: number;
  onRefreshInteractions?: () => Promise<void> | void;
  onSaveCustomer: (customer: Customer) => void;
  onEditCustomer?: (customer: Customer) => void;
  editingCustomerId?: string;
  onSaveInteraction: (interaction: CrmInteraction) => Promise<CrmInteraction | void> | CrmInteraction | void;
}

const SEGMENT_BADGES = {
  VIP: 'bg-purple-100 text-purple-800 border-purple-200',
  RECORRENTE: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  NOVO: 'bg-blue-100 text-blue-800 border-blue-200',
  EM_RISCO: 'bg-amber-100 text-amber-800 border-amber-200',
  INATIVO: 'bg-slate-100 text-slate-700 border-slate-200',
} as const;

interface ColumnTheme {
  borderTop: string;
  headerBg: string;
  dot: string;
  pill: string;
}

const SITUATION_THEMES: Record<PlaybookQueueEligibility, { label: string; theme: ColumnTheme }> = {
  AWAITING_CONSENT: {
    label: 'Aguardando Aceite',
    theme: {
      borderTop: 'border-t-amber-500',
      headerBg: 'bg-amber-50',
      dot: 'bg-amber-500',
      pill: 'bg-amber-100 text-amber-900 border-amber-200',
    },
  },
  READY: {
    label: 'Pronto para Envio',
    theme: {
      borderTop: 'border-t-emerald-500',
      headerBg: 'bg-emerald-50',
      dot: 'bg-emerald-500',
      pill: 'bg-emerald-100 text-emerald-900 border-emerald-200',
    },
  },
  COOLDOWN: {
    label: 'Em Carência',
    theme: {
      borderTop: 'border-t-sky-500',
      headerBg: 'bg-sky-50',
      dot: 'bg-sky-500',
      pill: 'bg-sky-100 text-sky-900 border-sky-200',
    },
  },
  OPTED_OUT: {
    label: 'Não Enviar',
    theme: {
      borderTop: 'border-t-rose-500',
      headerBg: 'bg-rose-50',
      dot: 'bg-rose-500',
      pill: 'bg-rose-100 text-rose-900 border-rose-200',
    },
  },
};

const CUSTOM_PLAYBOOK_THEMES: ColumnTheme[] = [
  {
    borderTop: 'border-t-teal-500',
    headerBg: 'bg-teal-50',
    dot: 'bg-teal-500',
    pill: 'bg-teal-100 text-teal-900 border-teal-200',
  },
  {
    borderTop: 'border-t-cyan-500',
    headerBg: 'bg-cyan-50',
    dot: 'bg-cyan-500',
    pill: 'bg-cyan-100 text-cyan-900 border-cyan-200',
  },
  {
    borderTop: 'border-t-fuchsia-500',
    headerBg: 'bg-fuchsia-50',
    dot: 'bg-fuchsia-500',
    pill: 'bg-fuchsia-100 text-fuchsia-900 border-fuchsia-200',
  },
  {
    borderTop: 'border-t-violet-500',
    headerBg: 'bg-violet-50',
    dot: 'bg-violet-500',
    pill: 'bg-violet-100 text-violet-900 border-violet-200',
  },
];

function formatUnitAddress(unit?: StoreUnit): string {
  if (!unit) return '';
  const addr = (unit.endereco || '').trim();
  const city = (unit.cidade || '').trim();
  if (!addr) return city;
  if (city && !addr.toLowerCase().includes(city.toLowerCase())) {
    return `${addr} - ${city}`;
  }
  return addr;
}

function getPlaybookTheme(triggerType: CrmPlaybookTriggerType, index = 0): ColumnTheme {
  switch (triggerType) {
    case 'ANTES_ENTREGA':
      return {
        borderTop: 'border-t-sky-500',
        headerBg: 'bg-sky-50',
        dot: 'bg-sky-500',
        pill: 'bg-sky-100 text-sky-900 border-sky-200',
      };
    case 'POS_ENTREGA':
      return {
        borderTop: 'border-t-amber-500',
        headerBg: 'bg-amber-50',
        dot: 'bg-amber-500',
        pill: 'bg-amber-100 text-amber-900 border-amber-200',
      };
    case 'SEGUNDA_COMPRA':
      return {
        borderTop: 'border-t-indigo-500',
        headerBg: 'bg-indigo-50',
        dot: 'bg-indigo-500',
        pill: 'bg-indigo-100 text-indigo-900 border-indigo-200',
      };
    case 'ANIVERSARIO':
      return {
        borderTop: 'border-t-pink-500',
        headerBg: 'bg-pink-50',
        dot: 'bg-pink-500',
        pill: 'bg-pink-100 text-pink-900 border-pink-200',
      };
    case 'REATIVACAO':
      return {
        borderTop: 'border-t-orange-500',
        headerBg: 'bg-orange-50',
        dot: 'bg-orange-500',
        pill: 'bg-orange-100 text-orange-900 border-orange-200',
      };
    case 'VIP':
      return {
        borderTop: 'border-t-purple-500',
        headerBg: 'bg-purple-50',
        dot: 'bg-purple-500',
        pill: 'bg-purple-100 text-purple-900 border-purple-200',
      };
    default:
      return CUSTOM_PLAYBOOK_THEMES[Math.abs(index) % CUSTOM_PLAYBOOK_THEMES.length];
  }
}

export const CrmReguasTab: React.FC<CrmReguasTabProps> = ({
  customers,
  orders,
  products,
  units,
  interactions,
  whatsappConversations = [],
  reguasConfig,
  financialRecords,
  financialChannels,
  userProfile,
  activeUnitId = 'TODAS',
  viewMode,
  whatsappConfig,
  monthlyMarketingUsed = 0,
  onRefreshInteractions,
  onSaveCustomer,
  onEditCustomer,
  editingCustomerId,
  onSaveInteraction,
}) => {
  const [groupBy, setGroupBy] = useState<'REGRA' | 'SITUACAO' | 'NENHUM'>('SITUACAO');
  const [secondaryFilter, setSecondaryFilter] = useState<string>('TODAS');
  const [showBlocked, setShowBlocked] = useState(false);
  const { isGroupExpanded, toggleGroup } = useExpandedGroups(groupBy);
  const [searchTerm, setSearchTerm] = useState('');
  const [activeSendItem, setActiveSendItem] = useState<PlaybookQueueItem | null>(null);

  const chatTagsLookup = useMemo(
    () => buildChatTagsLookup(whatsappConversations),
    [whatsappConversations]
  );

  const renderCustomerChatTags = (customer: Customer) => {
    const tags = resolveContactChatTags(chatTagsLookup, {
      customerId: customer.id,
      phone: customer.telefone,
    });
    if (tags.length === 0) return null;
    return (
      <div className="flex flex-wrap items-center gap-1 mt-1">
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
      </div>
    );
  };
  const [draftMessage, setDraftMessage] = useState('');
  const [csatNota, setCsatNota] = useState<number | null>(null);
  const [copiedMessage, setCopiedMessage] = useState(false);
  const [sendingSingle, setSendingSingle] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  const [selectedReadyIds, setSelectedReadyIds] = useState<Set<string>>(() => new Set());
  const [isBatchModalOpen, setIsBatchModalOpen] = useState(false);
  const [batchRunning, setBatchRunning] = useState(false);
  const [batchProgress, setBatchProgress] = useState<{
    done: number;
    total: number;
    sent: number;
    failed: number;
    lastError?: string;
  } | null>(null);

  const effectiveGroupBy: 'REGRA' | 'SITUACAO' | 'NENHUM' =
    viewMode === 'BOARD' && groupBy === 'NENHUM' ? 'SITUACAO' : groupBy;

  const allowedUnitIds = useMemo(() => {
    if (userProfile.role === 'ADMIN') return units.map(u => u.id);
    if (Array.isArray(userProfile.unidadesPermitidas) && userProfile.unidadesPermitidas.length > 0) {
      return userProfile.unidadesPermitidas;
    }
    return units.map(u => u.id);
  }, [userProfile, units]);

  const productNameById = useMemo(
    () => new Map(products.map(p => [p.id, p.descricao])),
    [products]
  );

  const unitCodeById = useMemo(
    () => new Map(units.map(u => [u.id, u.codigo || u.nome])),
    [units]
  );

  const queue = useMemo(
    () =>
      buildPlaybookQueue({
        customers,
        orders,
        interactions,
        reguasConfig,
        financialRecords,
        financialChannels,
        productNameById,
        allowedUnitIds,
        activeUnitId,
      }),
    [customers, orders, interactions, reguasConfig, financialRecords, financialChannels, productNameById, allowedUnitIds, activeUnitId]
  );

  const activePlaybooks = useMemo(
    () => reguasConfig.playbooks.filter(p => p.active),
    [reguasConfig.playbooks]
  );

  const playbookThemeById = useMemo(() => {
    const map = new Map<string, ColumnTheme>();
    activePlaybooks.forEach((pb, idx) => {
      map.set(pb.id, getPlaybookTheme(pb.triggerType, idx));
    });
    return map;
  }, [activePlaybooks]);

  const blockedCount = useMemo(
    () => queue.filter(i => i.eligibility === 'OPTED_OUT').length,
    [queue]
  );

  const filteredQueue = useMemo(() => {
    const q = normalizeSearchText(searchTerm).trim();
    return queue.filter(item => {
      if (!showBlocked && item.eligibility === 'OPTED_OUT') return false;
      if (effectiveGroupBy === 'SITUACAO') {
        if (secondaryFilter !== 'TODAS' && item.playbook.id !== secondaryFilter) return false;
      } else {
        if (secondaryFilter !== 'TODAS' && item.eligibility !== secondaryFilter) return false;
      }
      if (q) {
        const hay = normalizeSearchText(`${item.customer.nome} ${item.customer.telefone} ${item.playbook.nome} ${item.reasonDetail} ${item.stats.ultimoProdutoEntregue || ''} ${item.stats.ultimoProduto || ''}`);
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [queue, showBlocked, effectiveGroupBy, secondaryFilter, searchTerm]);

  const boardColumns = useMemo(() => {
    if (effectiveGroupBy === 'SITUACAO') {
      const order: PlaybookQueueEligibility[] = ['AWAITING_CONSENT', 'READY', 'COOLDOWN'];
      if (showBlocked) order.push('OPTED_OUT');
      return order.map(elig => {
        const meta = SITUATION_THEMES[elig];
        const items = filteredQueue.filter(i => i.eligibility === elig);
        const totalGasto = items.reduce((sum, i) => sum + i.stats.totalGasto, 0);
        return {
          key: elig,
          label: meta.label,
          theme: meta.theme,
          items,
          totalGasto,
        };
      });
    }

    return activePlaybooks.map((pb, idx) => {
      const items = filteredQueue.filter(i => i.playbook.id === pb.id);
      const totalGasto = items.reduce((sum, i) => sum + i.stats.totalGasto, 0);
      return {
        key: pb.id,
        label: pb.nome,
        theme: getPlaybookTheme(pb.triggerType, idx),
        items,
        totalGasto,
      };
    });
  }, [effectiveGroupBy, showBlocked, filteredQueue, activePlaybooks]);

  const groupedQueue = useMemo(() => {
    if (effectiveGroupBy === 'NENHUM') {
      const totalGasto = filteredQueue.reduce((sum, i) => sum + i.stats.totalGasto, 0);
      return [{ label: 'Todos', items: filteredQueue, totalGasto, dot: 'bg-emerald-500' }];
    }
    const SITUACAO_ORDER: Record<string, number> = {
      'Aguardando Aceite': 0,
      'Pronto para Envio': 1,
      'Em Carência': 2,
      'Não Enviar': 3,
    };
    const map = new Map<string, { items: PlaybookQueueItem[]; dot: string }>();
    for (const item of filteredQueue) {
      const key =
        effectiveGroupBy === 'REGRA'
          ? item.playbook.nome
          : SITUATION_THEMES[item.eligibility].label;
      const dot =
        effectiveGroupBy === 'REGRA'
          ? (playbookThemeById.get(item.playbook.id) || getPlaybookTheme(item.playbook.triggerType)).dot
          : SITUATION_THEMES[item.eligibility].theme.dot;
      if (!map.has(key)) map.set(key, { items: [], dot });
      map.get(key)!.items.push(item);
    }
    return Array.from(map.entries())
      .map(([label, entry]) => ({
        label,
        items: entry.items,
        dot: entry.dot,
        totalGasto: entry.items.reduce((sum, i) => sum + i.stats.totalGasto, 0),
      }))
      .sort((a, b) => {
        if (effectiveGroupBy === 'SITUACAO') {
          return (SITUACAO_ORDER[a.label] ?? 99) - (SITUACAO_ORDER[b.label] ?? 99);
        }
        return a.label.localeCompare(b.label, 'pt-BR');
      });
  }, [filteredQueue, effectiveGroupBy, playbookThemeById]);

  const showRegraCol = effectiveGroupBy !== 'REGRA';
  const showSituacaoCol = effectiveGroupBy !== 'SITUACAO';
  const visibleTableColCount = 5 + (showRegraCol ? 1 : 0) + (showSituacaoCol ? 1 : 0);

  const openCampaignModal = (item: PlaybookQueueItem) => {
    const referenceUnitId =
      item.playbook.triggerType === 'ANTES_ENTREGA'
        ? item.stats.proximaEntregaUnidadeId || item.stats.ultimoPedidoUnidadeId
        : item.playbook.triggerType === 'POS_ENTREGA'
        ? item.stats.ultimaEntregaUnidadeId || item.stats.ultimoPedidoUnidadeId
        : item.stats.ultimoPedidoUnidadeId;
    const unitObj = units.find(u => u.id === referenceUnitId) || units[0];
    const unitName = unitObj?.nome || 'Beju Caramelos';
    const linkCardapio = buildTrackedCardapioUrl(
      item.playbook.campanhaCodigo,
      unitObj?.codigo
    );
    const preferredProduct =
      item.playbook.triggerType === 'ANTES_ENTREGA'
        ? item.stats.proximaEntregaProduto || item.stats.ultimoProduto
        : item.playbook.triggerType === 'POS_ENTREGA'
        ? item.stats.ultimoProdutoEntregue || item.stats.ultimoProduto
        : item.stats.ultimoProduto;
    const referenceDeliveryIso =
      item.playbook.triggerType === 'ANTES_ENTREGA'
        ? item.stats.proximaEntregaIso
        : item.playbook.triggerType === 'POS_ENTREGA'
        ? item.stats.ultimaEntregaIso || item.stats.ultimoPedidoDataEntregaIso
        : item.stats.ultimoPedidoDataEntregaIso || item.stats.ultimaEntregaIso;
    const rendered = renderCrmTemplate(item.playbook.template, {
      cliente: item.customer.nome,
      ultimoProduto: preferredProduct,
      totalGasto: item.stats.totalGasto,
      qtdPedidos: item.stats.ordersCount,
      linkCardapio,
      unidade: unitName,
      enderecoUnidade: formatUnitAddress(unitObj),
      dataEntrega: formatDeliveryDateBR(referenceDeliveryIso),
      dataEspecial: item.specialDateLabel,
    });
    setDraftMessage(rendered);
    setCsatNota(null);
    setCopiedMessage(false);
    setSendError(null);
    setActiveSendItem(item);
  };

  const buildItemTemplatePayload = (item: PlaybookQueueItem) => {
    const referenceUnitId =
      item.playbook.triggerType === 'ANTES_ENTREGA'
        ? item.stats.proximaEntregaUnidadeId || item.stats.ultimoPedidoUnidadeId
        : item.playbook.triggerType === 'POS_ENTREGA'
        ? item.stats.ultimaEntregaUnidadeId || item.stats.ultimoPedidoUnidadeId
        : item.stats.ultimoPedidoUnidadeId;
    const unitObj = units.find(u => u.id === referenceUnitId) || units[0];
    const linkCardapio = buildTrackedCardapioUrl(item.playbook.campanhaCodigo, unitObj?.codigo);
    const preferredProduct =
      item.playbook.triggerType === 'ANTES_ENTREGA'
        ? item.stats.proximaEntregaProduto || item.stats.ultimoProduto
        : item.playbook.triggerType === 'POS_ENTREGA'
        ? item.stats.ultimoProdutoEntregue || item.stats.ultimoProduto
        : item.stats.ultimoProduto;
    const referenceDeliveryIso =
      item.playbook.triggerType === 'ANTES_ENTREGA'
        ? item.stats.proximaEntregaIso
        : item.playbook.triggerType === 'POS_ENTREGA'
        ? item.stats.ultimaEntregaIso || item.stats.ultimoPedidoDataEntregaIso
        : item.stats.ultimoPedidoDataEntregaIso || item.stats.ultimaEntregaIso;

    const vars = {
      cliente: item.customer.nome,
      ultimoProduto: preferredProduct,
      totalGasto: item.stats.totalGasto,
      qtdPedidos: item.stats.ordersCount,
      linkCardapio,
      unidade: unitObj?.nome || 'Beju Caramelos',
      enderecoUnidade: formatUnitAddress(unitObj),
      dataEntrega: formatDeliveryDateBR(referenceDeliveryIso),
      dataEspecial: item.specialDateLabel,
    };

    const rendered = renderCrmTemplate(item.playbook.template, vars);
    const { mapping } = resolveMetaTemplateForTrigger(item.playbook.triggerType, whatsappConfig);
    const bodyParams = buildMetaTemplateBodyParams(mapping, vars);
    return {
      unitId: unitObj?.id || null,
      rendered,
      mapping,
      bodyParams,
    };
  };

  const handleRegisterConsent = async (customer: Customer) => {
    const nowIso = new Date().toISOString();
    onSaveCustomer({
      ...customer,
      aceitaCampanhasWhatsapp: true,
      optinMarketingEm: nowIso,
      optinMarketingOrigem: 'MANUAL_OPERADOR',
      optoutMarketingEm: undefined,
    });
    await onSaveInteraction({
      id: `crm-int-${Date.now()}`,
      clienteId: customer.id,
      tipo: 'OPTIN',
      canal: 'MANUAL',
      mensagemResumo: 'Aceite de campanhas registrado pelo operador',
      operadorNome: userProfile.nome,
      createdAt: nowIso,
    });
  };

  const handleRegisterOptOut = async (customer: Customer) => {
    if (!confirm(`Marcar "${customer.nome}" como Não Enviar Campanhas no WhatsApp?`)) return;
    const nowIso = new Date().toISOString();
    onSaveCustomer({
      ...customer,
      aceitaCampanhasWhatsapp: false,
      optoutMarketingEm: nowIso,
    });
    await onSaveInteraction({
      id: `crm-int-${Date.now()}`,
      clienteId: customer.id,
      tipo: 'OPTOUT',
      canal: 'MANUAL',
      mensagemResumo: 'Cliente optou por não receber campanhas',
      operadorNome: userProfile.nome,
      createdAt: nowIso,
    });
  };

  const handleReactivateCustomer = async (customer: Customer) => {
    const nowIso = new Date().toISOString();
    onSaveCustomer({
      ...customer,
      aceitaCampanhasWhatsapp: true,
      optinMarketingEm: nowIso,
      optinMarketingOrigem: 'MANUAL_OPERADOR',
      optoutMarketingEm: undefined,
    });
    await onSaveInteraction({
      id: `crm-int-${Date.now()}`,
      clienteId: customer.id,
      tipo: 'OPTIN',
      canal: 'MANUAL',
      mensagemResumo: 'Cliente reativado para campanhas pelo operador',
      operadorNome: userProfile.nome,
      createdAt: nowIso,
    });
  };

  const handleSendAndLog = async () => {
    if (!activeSendItem) return;
    const item = activeSendItem;
    setSendError(null);
    setSendingSingle(true);
    try {
      const payloadInfo = buildItemTemplatePayload(item);
      const res = await dispatchCrmMessageAsync({
        phone: item.customer.telefone,
        message: draftMessage,
        mode: whatsappConfig?.transportMode,
        unidadeId: payloadInfo.unitId,
        clienteId: item.customer.id,
        campanhaCodigo: item.playbook.campanhaCodigo,
        templateName: payloadInfo.mapping.name,
        templateLanguage: payloadInfo.mapping.language,
        templateCategory: payloadInfo.mapping.category,
        templateParams: payloadInfo.bodyParams,
      });

      if (!res.ok) {
        if (res.code === 'MARKETING_LIMIT_REACHED') {
          setSendError(
            `Teto mensal de MARKETING atingido (${res.used ?? monthlyMarketingUsed}/${res.limit ?? whatsappConfig?.monthlyMarketingLimit ?? 200}). Modelos UTILITY e janela 24h seguem liberados.`
          );
        } else if (res.code === 'LGPD_OPTOUT') {
          setSendError('Cliente não aceita mensagens de marketing (Opt-Out LGPD).');
        } else {
          setSendError(res.message || 'Falha ao enviar mensagem pelo WhatsApp.');
        }
        return;
      }

      const nowIso = new Date().toISOString();
      if (res.mode === 'CLOUD_API') {
        await onRefreshInteractions?.();
        if (csatNota !== null) {
          await onSaveInteraction({
            id: `crm-int-${Date.now()}`,
            clienteId: item.customer.id,
            tipo: 'POS_ENTREGA',
            canal: 'MANUAL',
            mensagemResumo: `Avaliação pós-venda registrada: ${csatNota}/5`,
            csatNota,
            operadorNome: userProfile.nome,
            createdAt: nowIso,
          });
        }
      } else {
        await onSaveInteraction({
          id: `crm-int-${Date.now()}`,
          clienteId: item.customer.id,
          tipo:
            item.playbook.triggerType === 'POS_ENTREGA'
              ? 'POS_ENTREGA'
              : item.playbook.triggerType === 'ANTES_ENTREGA'
              ? 'ANTES_ENTREGA'
              : 'CAMPANHA',
          canal: 'WHATSAPP',
          campanhaCodigo: item.playbook.campanhaCodigo,
          mensagemResumo: draftMessage.slice(0, 180),
          csatNota: csatNota ?? undefined,
          operadorNome: userProfile.nome,
          createdAt: nowIso,
        });
      }

      onSaveCustomer({
        ...item.customer,
        ultimoContatoCrmEm: nowIso,
      });
      setActiveSendItem(null);
    } finally {
      setSendingSingle(false);
    }
  };

  const readyFilteredItems = useMemo(
    () => filteredQueue.filter(i => i.eligibility === 'READY'),
    [filteredQueue]
  );

  const selectedReadyItems = useMemo(
    () => readyFilteredItems.filter(i => selectedReadyIds.has(i.id)),
    [readyFilteredItems, selectedReadyIds]
  );

  const toggleReadySelection = (id: string) => {
    setSelectedReadyIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleConfirmBatchSend = async () => {
    if (selectedReadyItems.length === 0) return;
    setBatchRunning(true);
    let sent = 0;
    let failed = 0;
    let lastError: string | undefined;
    const total = selectedReadyItems.length;
    setBatchProgress({ done: 0, total, sent: 0, failed: 0 });

    try {
      for (let idx = 0; idx < selectedReadyItems.length; idx++) {
        const item = selectedReadyItems[idx];
        const payloadInfo = buildItemTemplatePayload(item);
        const res = await dispatchCrmMessageAsync({
          phone: item.customer.telefone,
          message: payloadInfo.rendered,
          mode: whatsappConfig?.transportMode,
          unidadeId: payloadInfo.unitId,
          clienteId: item.customer.id,
          campanhaCodigo: item.playbook.campanhaCodigo,
          templateName: payloadInfo.mapping.name,
          templateLanguage: payloadInfo.mapping.language,
          templateCategory: payloadInfo.mapping.category,
          templateParams: payloadInfo.bodyParams,
        });

        if (res.ok) {
          sent += 1;
          const nowIso = new Date().toISOString();
          if (res.mode !== 'CLOUD_API') {
            await onSaveInteraction({
              id: `crm-int-${Date.now()}-${idx}`,
              clienteId: item.customer.id,
              tipo:
                item.playbook.triggerType === 'POS_ENTREGA'
                  ? 'POS_ENTREGA'
                  : item.playbook.triggerType === 'ANTES_ENTREGA'
                  ? 'ANTES_ENTREGA'
                  : 'CAMPANHA',
              canal: 'WHATSAPP',
              campanhaCodigo: item.playbook.campanhaCodigo,
              mensagemResumo: payloadInfo.rendered.slice(0, 180),
              operadorNome: userProfile.nome,
              createdAt: nowIso,
            });
          }
          onSaveCustomer({
            ...item.customer,
            ultimoContatoCrmEm: nowIso,
          });
        } else {
          failed += 1;
          lastError = res.message || res.code || 'Falha no envio';
        }

        setBatchProgress({ done: idx + 1, total, sent, failed, lastError });
      }

      if (whatsappConfig?.transportMode === 'CLOUD_API') {
        await onRefreshInteractions?.();
      }
      setSelectedReadyIds(new Set());
    } finally {
      setBatchRunning(false);
    }
  };

  const renderActionButtons = (item: PlaybookQueueItem) => {
    if (item.eligibility === 'AWAITING_CONSENT') {
      return (
        <div className="inline-flex items-center gap-1">
          <button
            type="button"
            onClick={() => void handleRegisterConsent(item.customer)}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 text-[11px] font-bold cursor-pointer transition-colors"
            title="Registrar aceite de campanhas WhatsApp"
          >
            <UserCheck className="w-3 h-3" />
            <span>Aceite</span>
          </button>
          <button
            type="button"
            onClick={() => void handleRegisterOptOut(item.customer)}
            title="Não Enviar Campanhas"
            aria-label="Não Enviar Campanhas"
            className="inline-flex items-center justify-center w-6 h-6 rounded-md border border-slate-200 hover:border-rose-300 hover:bg-rose-50 text-slate-400 hover:text-rose-600 cursor-pointer transition-colors"
          >
            <Ban className="w-3 h-3" />
          </button>
        </div>
      );
    }
    if (item.eligibility === 'READY') {
      const checked = selectedReadyIds.has(item.id);
      return (
        <div className="inline-flex items-center gap-1">
          <input
            type="checkbox"
            checked={checked}
            onChange={() => toggleReadySelection(item.id)}
            title="Selecionar para envio em lote"
            aria-label={`Selecionar ${item.customer.nome}`}
            className="rounded border-slate-300 text-emerald-600 cursor-pointer mr-0.5"
          />
          <button
            type="button"
            onClick={() => openCampaignModal(item)}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer transition-colors"
            title="Abrir prévia e enviar no WhatsApp"
          >
            <MessageCircle className="w-3 h-3" />
            <span>Enviar</span>
          </button>
          <button
            type="button"
            onClick={() => void handleRegisterOptOut(item.customer)}
            title="Não Enviar Campanhas"
            aria-label="Não Enviar Campanhas"
            className="inline-flex items-center justify-center w-6 h-6 rounded-md border border-slate-200 hover:border-rose-300 hover:bg-rose-50 text-slate-400 hover:text-rose-600 cursor-pointer transition-colors"
          >
            <Ban className="w-3 h-3" />
          </button>
        </div>
      );
    }
    if (item.eligibility === 'COOLDOWN') {
      return (
        <div className="inline-flex items-center gap-1">
          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-sky-50 text-sky-800 border border-sky-200">
            <Clock className="w-3 h-3" />
            <span>Pausa {item.cooldownDaysRemaining}d</span>
          </span>
          <button
            type="button"
            onClick={() => openCampaignModal(item)}
            title="Enviar mesmo em carência"
            aria-label="Enviar mesmo em carência"
            className="inline-flex items-center justify-center w-6 h-6 rounded-md border border-slate-200 hover:border-emerald-300 hover:bg-emerald-50 text-slate-400 hover:text-emerald-700 cursor-pointer transition-colors"
          >
            <Send className="w-3 h-3" />
          </button>
        </div>
      );
    }
    return (
      <button
        type="button"
        onClick={() => void handleReactivateCustomer(item.customer)}
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-slate-300 bg-white hover:bg-emerald-50 hover:border-emerald-300 text-slate-700 hover:text-emerald-800 text-[11px] font-bold cursor-pointer transition-colors"
        title="Reativar cliente para campanhas"
      >
        <RotateCcw className="w-3 h-3" />
        <span>Reativar</span>
      </button>
    );
  };

  const renderQueueCard = (item: PlaybookQueueItem) => {
    const playbookTheme =
      playbookThemeById.get(item.playbook.id) || getPlaybookTheme(item.playbook.triggerType);
    const situationMeta = SITUATION_THEMES[item.eligibility];
    const referenceUnitId =
      item.playbook.triggerType === 'ANTES_ENTREGA'
        ? item.stats.proximaEntregaUnidadeId || item.stats.ultimoPedidoUnidadeId
        : item.playbook.triggerType === 'POS_ENTREGA'
        ? item.stats.ultimaEntregaUnidadeId || item.stats.ultimoPedidoUnidadeId
        : item.stats.ultimoPedidoUnidadeId;
    const unitCode = referenceUnitId
      ? unitCodeById.get(referenceUnitId)
      : undefined;
    const preferredProduct =
      item.playbook.triggerType === 'ANTES_ENTREGA'
        ? item.stats.proximaEntregaProduto || item.stats.ultimoProduto
        : item.playbook.triggerType === 'POS_ENTREGA'
        ? item.stats.ultimoProdutoEntregue || item.stats.ultimoProduto
        : item.stats.ultimoProduto;

    return (
      <div
        key={item.id}
        onClick={() => onEditCustomer?.(item.customer)}
        className={`w-full max-w-full min-w-0 overflow-hidden border rounded-lg p-2 space-y-1.5 shadow-2xs transition-colors ${
          onEditCustomer ? 'cursor-pointer' : ''
        } ${
          editingCustomerId === item.customer.id
            ? 'border-brand-500 ring-2 ring-brand-500 bg-emerald-50/40'
            : 'bg-white border-[#e2e8f0] hover:border-slate-300'
        }`}
      >
        <div className="flex items-center justify-between gap-1 min-w-0">
          {effectiveGroupBy === 'SITUACAO' ? (
            <span
              title={item.playbook.nome}
              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-semibold border min-w-0 max-w-full ${playbookTheme.pill}`}
            >
              <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${playbookTheme.dot}`} />
              <span className="truncate">{item.playbook.nome}</span>
            </span>
          ) : (
            <span
              title={situationMeta.label}
              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-semibold border min-w-0 max-w-full ${situationMeta.theme.pill}`}
            >
              <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${situationMeta.theme.dot}`} />
              <span className="truncate">{situationMeta.label}</span>
            </span>
          )}
          <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full border shrink-0 ${SEGMENT_BADGES[item.segment]}`}>
            {item.segment === 'EM_RISCO' ? 'Em Risco' : item.segment}
          </span>
        </div>

        <div className="min-w-0">
          <div className="flex items-center justify-between gap-1.5 min-w-0">
            <h4 title={item.customer.nome} className="text-xs font-bold text-slate-900 truncate leading-tight">
              {item.customer.nome}
            </h4>
            {unitCode && (
              <span className="text-[10px] font-mono font-semibold text-slate-500 shrink-0">
                {unitCode}
              </span>
            )}
          </div>
          <p className="text-[11px] font-mono text-slate-500 truncate leading-tight mt-0.5">{item.customer.telefone}</p>
          {renderCustomerChatTags(item.customer)}
        </div>

        <div className="text-[11px] leading-snug text-slate-600 bg-slate-50 border border-slate-200/80 rounded-md px-2 py-1">
          <p title={item.reasonDetail} className="font-semibold text-slate-800 truncate">{item.reasonDetail}</p>
          {preferredProduct && (
            <p title={`Último: ${preferredProduct}`} className="truncate text-[10px] text-slate-500">Último: {preferredProduct}</p>
          )}
        </div>

        <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-slate-100 min-w-0">
          <div className="min-w-0 truncate">
            <span className="text-[11px] font-mono font-bold text-slate-900">
              R$ {formatCurrencyBR(item.stats.totalGasto)}
            </span>
            <span className="text-[10px] text-slate-500 ml-1">({item.stats.ordersCount} ped.)</span>
          </div>
          <div className="shrink-0" onClick={e => e.stopPropagation()}>
            {renderActionButtons(item)}
          </div>
        </div>
      </div>
    );
  };

  const { ref: reguasToolbarRef, isCompact: isReguasToolbarCompact } =
    useCompactToolbar<HTMLDivElement>({
      minViewportWidth: 768,
      deps: [effectiveGroupBy, blockedCount, readyFilteredItems.length, selectedReadyItems.length],
    });

  return (
    <div className="flex-1 min-h-0 min-w-0 flex flex-col overflow-hidden">
      {/* Unified Filter & Grouping Toolbar */}
      <div
        ref={reguasToolbarRef}
        data-toolbar-compact={isReguasToolbarCompact ? 'true' : 'false'}
        className="px-3 py-2.5 sm:px-6 bg-white/80 border-b border-[#e2e8f0] flex flex-col md:flex-row md:items-center justify-between gap-2 shrink-0 min-w-0"
      >
        <div data-toolbar-group className="flex flex-wrap items-center gap-2 min-w-0">
          <div className="relative inline-flex items-center h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs shrink-0">
            <span className="text-slate-500 font-medium mr-1">Agrupar:</span>
            <select
              value={effectiveGroupBy}
              onChange={e => {
                setGroupBy(e.target.value as 'REGRA' | 'SITUACAO' | 'NENHUM');
                setSecondaryFilter('TODAS');
              }}
              aria-label="Agrupar fila de pós-venda"
              className="h-9 appearance-none bg-transparent pr-5 font-semibold text-slate-800 cursor-pointer focus:outline-none"
            >
              <option value="SITUACAO">Situação</option>
              <option value="REGRA">Regra</option>
              {viewMode !== 'BOARD' && <option value="NENHUM">Sem Agrupamento</option>}
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
          </div>

          <div className="relative inline-flex items-center h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs shrink-0">
            <span className="text-slate-500 font-medium mr-1">Filtrar:</span>
            <select
              value={secondaryFilter}
              onChange={e => setSecondaryFilter(e.target.value)}
              aria-label="Filtrar fila de pós-venda"
              className="h-9 appearance-none bg-transparent pr-5 font-semibold text-slate-800 cursor-pointer focus:outline-none"
            >
              {effectiveGroupBy === 'SITUACAO' ? (
                <>
                  <option value="TODAS">Todas as Regras</option>
                  {activePlaybooks.map(pb => (
                    <option key={pb.id} value={pb.id}>
                      {pb.nome}
                    </option>
                  ))}
                </>
              ) : (
                <>
                  <option value="TODAS">Todas as Situações</option>
                  <option value="AWAITING_CONSENT">Aguardando Aceite</option>
                  <option value="READY">Pronto para Envio</option>
                  <option value="COOLDOWN">Em Carência</option>
                </>
              )}
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
          </div>

          <button
            type="button"
            onClick={() => setShowBlocked(prev => !prev)}
            title={`Ver Bloqueados (${blockedCount})`}
            aria-label={`Ver Bloqueados (${blockedCount})`}
            className={`toolbar-btn-h9 h-9 inline-flex items-center justify-center gap-1.5 px-3 rounded-lg border text-xs font-semibold cursor-pointer transition-colors shrink-0 ${
              showBlocked
                ? 'bg-rose-50 text-rose-800 border-rose-300'
                : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
            }`}
          >
            <ShieldOff className="w-3.5 h-3.5 shrink-0" />
            <span className="toolbar-btn-label">Ver Bloqueados ({blockedCount})</span>
          </button>

          {readyFilteredItems.length > 0 && (
            <button
              type="button"
              onClick={() => {
                if (selectedReadyItems.length === readyFilteredItems.length) {
                  setSelectedReadyIds(new Set());
                } else {
                  setSelectedReadyIds(new Set(readyFilteredItems.map(i => i.id)));
                }
              }}
              title={
                selectedReadyItems.length === readyFilteredItems.length && readyFilteredItems.length > 0
                  ? 'Desmarcar prontos'
                  : `Selecionar prontos (${readyFilteredItems.length})`
              }
              aria-label={
                selectedReadyItems.length === readyFilteredItems.length && readyFilteredItems.length > 0
                  ? 'Desmarcar prontos'
                  : `Selecionar prontos (${readyFilteredItems.length})`
              }
              className="toolbar-btn-h9 h-9 inline-flex items-center justify-center gap-1.5 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer shrink-0"
            >
              <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span className="toolbar-btn-label">
                {selectedReadyItems.length === readyFilteredItems.length && readyFilteredItems.length > 0
                  ? 'Desmarcar prontos'
                  : `Selecionar prontos (${readyFilteredItems.length})`}
              </span>
            </button>
          )}

          {selectedReadyItems.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setBatchProgress(null);
                setIsBatchModalOpen(true);
              }}
              title={`Enviar selecionados (${selectedReadyItems.length})`}
              aria-label={`Enviar selecionados (${selectedReadyItems.length})`}
              className="toolbar-btn-h9 h-9 inline-flex items-center justify-center gap-1.5 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer shrink-0"
            >
              <Send className="w-3.5 h-3.5 shrink-0" />
              <span className="toolbar-btn-label">Enviar selecionados ({selectedReadyItems.length})</span>
            </button>
          )}
        </div>

        <div className="w-full md:w-64 shrink-0">
          <SearchInput
            value={searchTerm}
            onChange={setSearchTerm}
            placeholder="Buscar cliente, telefone, regra..."
          />
        </div>
      </div>

      {/* Queue Views */}
      {viewMode === 'BOARD' ? (
        <div className="flex-1 min-h-0 min-w-0 overflow-x-auto overflow-y-hidden p-2.5 sm:p-3">
          <div className="flex gap-2.5 h-full items-stretch">
            {boardColumns.map(col => (
              <section
                key={col.key}
                className={`w-[240px] shrink-0 md:shrink md:flex-1 ${
                  boardColumns.length > 4 ? 'md:min-w-[200px]' : 'md:min-w-0'
                } max-h-full flex flex-col bg-white border border-[#e2e8f0] border-t-4 ${col.theme.borderTop} rounded-xl shadow-2xs overflow-hidden`}
              >
                <header className={`px-2.5 py-2 ${col.theme.headerBg} border-b border-slate-200/80 flex items-center justify-between gap-2 shrink-0`}>
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${col.theme.dot}`} />
                    <h3 className="text-xs font-bold uppercase tracking-wide text-slate-800 truncate">
                      {col.label}
                    </h3>
                  </div>
                  <span className="px-1.5 py-0.5 rounded-full text-[11px] font-mono font-bold bg-white border border-slate-200 text-slate-700 shrink-0">
                    {col.items.length}
                  </span>
                </header>
                <div className="px-2.5 py-1 border-b border-slate-100 bg-slate-50/70 flex items-center justify-between text-[11px] text-slate-500 shrink-0">
                  <span>Total Gasto</span>
                  <span className="font-mono font-bold text-slate-800">
                    R$ {formatCurrencyBR(col.totalGasto)}
                  </span>
                </div>
                <div className="flex-1 min-h-0 overflow-y-auto p-2 space-y-1.5">
                  {col.items.length > 0 ? (
                    col.items.map(renderQueueCard)
                  ) : (
                    <div className="border border-dashed border-slate-200 rounded-xl p-4 text-center text-xs text-slate-400">
                      Nenhum cliente nesta coluna
                    </div>
                  )}
                </div>
              </section>
            ))}
          </div>
        </div>
      ) : (
        <div className="flex-1 min-h-0 min-w-0 overflow-y-auto p-3 sm:p-5">
          {filteredQueue.length === 0 ? (
            <div className="py-12 text-center bg-white border border-[#e2e8f0] rounded-xl text-slate-400">
              <CheckCircle2 className="w-8 h-8 mx-auto mb-2 text-emerald-400" />
              <p className="text-xs font-medium text-slate-600">
                Nenhuma pendência nesta seleção.
              </p>
            </div>
          ) : viewMode === 'CARDS' ? (
            <div className="space-y-4">
              {groupedQueue.map(group => {
                const expanded = isGroupExpanded(group.label, effectiveGroupBy !== 'NENHUM');
                return (
                  <div key={group.label} className="space-y-2.5">
                    {effectiveGroupBy !== 'NENHUM' && (
                      <button
                        type="button"
                        onClick={() => toggleGroup(group.label)}
                        className="w-full flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-emerald-50 hover:bg-emerald-100/80 border border-emerald-200/80 rounded-lg cursor-pointer transition-colors"
                      >
                        <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                          {expanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                          <span className={`w-2 h-2 rounded-full ${group.dot}`} />
                          <span>{group.label}</span>
                          <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-white border border-emerald-200 text-slate-700">
                            {group.items.length}
                          </span>
                        </h3>
                        <span className="text-xs font-mono font-semibold text-slate-700">
                          Total Gasto: R$ {formatCurrencyBR(group.totalGasto)}
                        </span>
                      </button>
                    )}
                    {expanded && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-2">
                        {group.items.map(renderQueueCard)}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="bg-white border border-[#e2e8f0] rounded-xl overflow-auto max-h-full max-w-full shadow-2xs">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 z-10 bg-emerald-50 border-b border-emerald-200 text-xs font-mono uppercase text-emerald-950">
                  <tr>
                    <th className="py-2.5 px-3 font-bold">Cliente</th>
                    {showRegraCol && <th className="py-2.5 px-3 font-bold">Regra</th>}
                    <th className="py-2.5 px-3 font-bold">Motivo</th>
                    <th className="py-2.5 px-3 font-bold text-center">Perfil</th>
                    <th className="py-2.5 px-3 font-bold text-right">Total Gasto</th>
                    {showSituacaoCol && <th className="py-2.5 px-3 font-bold text-center">Situação</th>}
                    <th className="py-2.5 px-3 font-bold text-right">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {groupedQueue.map(group => {
                    const expanded = isGroupExpanded(group.label, effectiveGroupBy !== 'NENHUM');
                    return (
                      <React.Fragment key={group.label}>
                        {effectiveGroupBy !== 'NENHUM' && (
                          <tr
                            onClick={() => toggleGroup(group.label)}
                            className="bg-emerald-50 hover:bg-emerald-100/80 border-b border-emerald-200/80 cursor-pointer transition-colors"
                          >
                            <td colSpan={visibleTableColCount} className="px-3 py-2">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-xs font-mono font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                                  {expanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                                  <span className={`w-2 h-2 rounded-full ${group.dot}`} />
                                  <span>{group.label}</span>
                                  <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-white border border-emerald-200 text-slate-700">
                                    {group.items.length}
                                  </span>
                                </span>
                                <span className="text-xs font-mono font-semibold text-slate-700">
                                  Total Gasto: R$ {formatCurrencyBR(group.totalGasto)}
                                </span>
                              </div>
                            </td>
                          </tr>
                        )}
                        {expanded &&
                          group.items.map(item => {
                            const playbookTheme =
                              playbookThemeById.get(item.playbook.id) || getPlaybookTheme(item.playbook.triggerType);
                            const situationMeta = SITUATION_THEMES[item.eligibility];
                            const unitCode = item.stats.ultimoPedidoUnidadeId
                              ? unitCodeById.get(item.stats.ultimoPedidoUnidadeId)
                              : undefined;
                            return (
                              <tr
                                key={item.id}
                                onClick={() => onEditCustomer?.(item.customer)}
                                className={`transition-colors ${onEditCustomer ? 'cursor-pointer' : ''} ${
                                  editingCustomerId === item.customer.id
                                    ? 'bg-emerald-100/70'
                                    : 'hover:bg-slate-50/70'
                                }`}
                              >
                                <td className="py-2 px-3">
                                  <div className="font-bold text-slate-900">{item.customer.nome}</div>
                                  <div className="text-xs font-mono text-slate-500">
                                    {item.customer.telefone}
                                    {unitCode ? ` • ${unitCode}` : ''}
                                  </div>
                                  {renderCustomerChatTags(item.customer)}
                                </td>
                                {showRegraCol && (
                                  <td className="py-2 px-3">
                                    <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-semibold border ${playbookTheme.pill}`}>
                                      <span className={`w-1.5 h-1.5 rounded-full ${playbookTheme.dot}`} />
                                      <span>{item.playbook.nome}</span>
                                    </span>
                                  </td>
                                )}
                                <td className="py-2 px-3 text-xs text-slate-600">
                                  {item.reasonDetail}
                                </td>
                                <td className="py-2 px-3 text-center">
                                  <span className={`text-xs font-bold px-2 py-0.5 rounded-full border ${SEGMENT_BADGES[item.segment]}`}>
                                    {item.segment === 'EM_RISCO' ? 'Em Risco' : item.segment}
                                  </span>
                                </td>
                                <td className="py-2 px-3 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                                  R$ {formatCurrencyBR(item.stats.totalGasto)}
                                </td>
                                {showSituacaoCol && (
                                  <td className="py-2 px-3 text-center">
                                    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold px-2 py-0.5 rounded-full border ${situationMeta.theme.pill}`}>
                                      <span className={`w-1.5 h-1.5 rounded-full ${situationMeta.theme.dot}`} />
                                      <span>{situationMeta.label}</span>
                                    </span>
                                  </td>
                                )}
                                <td
                                  className="py-2 px-3 text-right whitespace-nowrap"
                                  onClick={e => e.stopPropagation()}
                                >
                                  {renderActionButtons(item)}
                                </td>
                              </tr>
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
      )}

      {/* Campaign Preview / Dispatch Modal */}
      {activeSendItem && (
        <div className="fixed inset-0 z-[70] bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4">
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-md max-h-[92dvh] flex flex-col overflow-hidden">
            <div className="px-4 py-3 bg-[#f8f9ff] border-b border-slate-200 flex items-center justify-between shrink-0">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900 truncate">
                  Enviar Mensagem — {activeSendItem.customer.nome}
                </h3>
                <p className="text-[11px] font-mono text-slate-500">
                  {activeSendItem.playbook.nome} ({activeSendItem.playbook.campanhaCodigo})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveSendItem(null)}
                aria-label="Fechar modal"
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3 text-xs overflow-y-auto">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Mensagem (editável antes do envio)
                </label>
                <textarea
                  rows={5}
                  value={draftMessage}
                  onChange={e => setDraftMessage(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg font-sans text-xs"
                />
              </div>

              {/\{\s*link_cardapio\s*\}/i.test(activeSendItem.playbook.template) && (
                <div className="p-2.5 rounded-lg bg-emerald-50/70 border border-emerald-200 text-[11px] space-y-1">
                  <span className="font-mono font-bold text-emerald-900 flex items-center gap-1">
                    <ExternalLink className="w-3 h-3" />
                    Link Rastreado da Campanha:
                  </span>
                  <p className="font-mono text-[10px] text-emerald-800 break-all">
                    {buildTrackedCardapioUrl(
                      activeSendItem.playbook.campanhaCodigo,
                      (units.find(u => u.id === activeSendItem.stats.ultimoPedidoUnidadeId) || units[0])?.codigo
                    )}
                  </p>
                </div>
              )}

              {activeSendItem.playbook.triggerType === 'POS_ENTREGA' && (
                <div className="space-y-1">
                  <label className="block font-semibold text-slate-700">
                    Registrar Nota Pós-Venda (opcional)
                  </label>
                  <div className="flex items-center gap-1.5">
                    {[1, 2, 3, 4, 5].map(n => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setCsatNota(csatNota === n ? null : n)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-mono font-bold cursor-pointer ${
                          csatNota === n
                            ? 'bg-amber-500 text-white border-amber-500'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-amber-50'
                        }`}
                      >
                        <Star className="w-3 h-3" />
                        <span>{n}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {sendError && (
                <div className="p-2.5 rounded-lg border border-rose-300 bg-rose-50 text-rose-800 text-[11px] font-semibold flex items-start gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0 mt-0.5" />
                  <span>{sendError}</span>
                </div>
              )}
            </div>

            <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(draftMessage).then(() => {
                    setCopiedMessage(true);
                    setTimeout(() => setCopiedMessage(false), 2000);
                  });
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                {copiedMessage ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedMessage ? 'Copiado!' : 'Copiar'}</span>
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveSendItem(null)}
                  className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={sendingSingle}
                  onClick={() => void handleSendAndLog()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                >
                  {sendingSingle ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {whatsappConfig?.transportMode === 'CLOUD_API'
                      ? 'Enviar via API Oficial'
                      : 'Enviar no WhatsApp e Registrar'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Batch Send Confirmation Modal */}
      {isBatchModalOpen && (
        <div className="fixed inset-0 z-[70] bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4">
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-md max-h-[92dvh] flex flex-col overflow-hidden">
            <div className="px-4 py-3 bg-[#f8f9ff] border-b border-slate-200 flex items-center justify-between shrink-0">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900 truncate">
                  Enviar Selecionados ({selectedReadyItems.length})
                </h3>
                <p className="text-[11px] text-slate-500">
                  Canal ativo:{' '}
                  <strong>
                    {whatsappConfig?.transportMode === 'CLOUD_API'
                      ? 'API Oficial Meta'
                      : 'Modo Manual (wa.me)'}
                  </strong>
                </p>
              </div>
              <button
                type="button"
                disabled={batchRunning}
                onClick={() => setIsBatchModalOpen(false)}
                aria-label="Fechar envio em lote"
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer disabled:opacity-40"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3 text-xs overflow-y-auto">
              <p className="text-slate-600 leading-relaxed">
                {whatsappConfig?.transportMode === 'CLOUD_API'
                  ? 'Cada cliente selecionado receberá o Modelo Meta correspondente à sua régua diretamente pela API Oficial, respeitando opt-outs LGPD e o teto mensal MARKETING.'
                  : 'Os links do WhatsApp serão abertos em sequência para os clientes selecionados com registro automático no histórico.'}
              </p>

              {whatsappConfig?.transportMode === 'CLOUD_API' && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-700">
                  Consumo atual do teto MARKETING:{' '}
                  <strong className="font-mono">
                    {monthlyMarketingUsed} / {whatsappConfig.monthlyMarketingLimit}
                  </strong>
                </div>
              )}

              {batchProgress && (
                <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-slate-700">
                    <span>
                      Progresso: {batchProgress.done} / {batchProgress.total}
                    </span>
                    <span className="font-mono">
                      {batchProgress.sent} enviados • {batchProgress.failed} falhas
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-white border border-slate-200 overflow-hidden">
                    <div
                      className="h-full bg-emerald-600 transition-all"
                      style={{
                        width: `${
                          batchProgress.total > 0
                            ? Math.round((batchProgress.done / batchProgress.total) * 100)
                            : 0
                        }%`,
                      }}
                    />
                  </div>
                  {batchProgress.lastError && (
                    <p className="text-[11px] text-rose-700 font-semibold">
                      Último aviso: {batchProgress.lastError}
                    </p>
                  )}
                </div>
              )}
            </div>

            <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                disabled={batchRunning}
                onClick={() => setIsBatchModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer disabled:opacity-40"
              >
                {batchProgress && !batchRunning ? 'Fechar' : 'Cancelar'}
              </button>
              {(!batchProgress || batchRunning) && (
                <button
                  type="button"
                  disabled={batchRunning || selectedReadyItems.length === 0}
                  onClick={() => void handleConfirmBatchSend()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                >
                  {batchRunning ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5" />
                  )}
                  <span>{batchRunning ? 'Enviando...' : 'Confirmar Disparo'}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
