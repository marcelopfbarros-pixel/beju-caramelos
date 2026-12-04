import {
  CrmInteraction,
  CrmLead,
  CrmPlaybookConfig,
  CrmReguasConfig,
  CrmRfmSegment,
  CrmSpecialDate,
  CrmStageConfig,
  Customer,
  FinancialPaymentChannel,
  Order,
  OrderFinancialRecord,
} from '../types';
import { getOrderRevenueContribution } from './bonificacao';
import { toLocalDateInput } from './financialReconciliation';

export const CRM_STAGES_CONFIG_KEY = 'crm_kanban_stages_config';
export const CRM_REGUAS_CONFIG_KEY = 'crm_reguas_config';

export const FIXED_STAGE_NEW = 'NOVO_CONTATO';
export const FIXED_STAGE_WON = 'FECHADO';
export const FIXED_STAGE_LOST = 'PERDIDO';

export const DEFAULT_CRM_STAGES: CrmStageConfig[] = [
  { key: FIXED_STAGE_NEW, label: 'Novo Contato', probability: 15, active: true, isFixedAnchor: true, order: 1 },
  { key: 'ORCAMENTO', label: 'Orçamento', probability: 35, active: true, order: 2 },
  { key: 'PROPOSTA_ENVIADA', label: 'Proposta Enviada', probability: 60, active: true, order: 3 },
  { key: 'AGUARDANDO_SINAL', label: 'Aguardando Sinal', probability: 85, active: true, order: 4 },
  { key: FIXED_STAGE_WON, label: 'Pedido Fechado', probability: 100, active: true, isFixedAnchor: true, order: 5 },
  { key: FIXED_STAGE_LOST, label: 'Perdido', probability: 0, active: true, isLostStage: true, order: 6 },
];

export const DEFAULT_CRM_PLAYBOOKS: CrmPlaybookConfig[] = [
  {
    id: 'POS_ENTREGA_D1',
    nome: '1 Dia Pós-Entrega (Avaliação)',
    triggerType: 'POS_ENTREGA',
    triggerDays: 1,
    campanhaCodigo: 'CRM_POS_ENTREGA',
    template:
      'Olá, {primeiro_nome}! Tudo docinho por aí? Passando para saber se o seu pedido ({ultimo_produto}) chegou certinho e o que você achou de 1 a 5. Seu retorno é muito importante para a Beju Caramelos!',
    active: true,
    isTransactional: true,
    isSystem: true,
  },
  {
    id: 'SEGUNDA_COMPRA_D14',
    nome: '14 Dias — 2ª Compra',
    triggerType: 'SEGUNDA_COMPRA',
    triggerDays: 14,
    campanhaCodigo: 'CRM_2COMPRA_D14',
    template:
      'Oi, {primeiro_nome}! Já faz alguns dias desde a sua última experiência com a Beju Caramelos. Preparamos nosso cardápio atualizado para o seu próximo pedido: {link_cardapio}',
    active: true,
    isSystem: true,
  },
  {
    id: 'ANIVERSARIO_D7',
    nome: 'Aniversários & Datas (7 dias antes)',
    triggerType: 'ANIVERSARIO',
    triggerDays: 7,
    campanhaCodigo: 'CRM_ANIVERSARIO',
    template:
      'Olá, {primeiro_nome}! {data_especial} está chegando e queremos celebrar com você! Garanta suas caixas e delícias artesanais da Beju Caramelos com antecedência: {link_cardapio}',
    active: true,
    isSystem: true,
  },
  {
    id: 'REATIVACAO_45D',
    nome: 'Reativação (Sumidos 45+ dias)',
    triggerType: 'REATIVACAO',
    triggerDays: 45,
    campanhaCodigo: 'CRM_REATIVACAO_45D',
    template:
      'Oi, {primeiro_nome}! Sentimos sua falta por aqui na Beju Caramelos. Confira as novidades fresquinhas do nosso cardápio: {link_cardapio}',
    active: true,
    isSystem: true,
  },
  {
    id: 'VIP_EXCLUSIVO',
    nome: 'Clientes VIP',
    triggerType: 'VIP',
    triggerDays: 30,
    campanhaCodigo: 'CRM_VIP',
    template:
      'Olá, {primeiro_nome}! Você é um cliente especial da Beju Caramelos ({qtd_pedidos} pedidos conosco!). Confira nosso cardápio de encomendas e novidades: {link_cardapio}',
    active: true,
    isSystem: true,
  },
];

export const DEFAULT_CRM_REGUAS_CONFIG: CrmReguasConfig = {
  cooldownDays: 7,
  vipMinOrders: 4,
  vipMinRevenue: 500,
  attributionWindowDays: 14,
  playbooks: DEFAULT_CRM_PLAYBOOKS.map(p => ({ ...p })),
};

export function normalizeCrmStagesConfig(raw: unknown): CrmStageConfig[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return DEFAULT_CRM_STAGES.map(s => ({ ...s }));
  }
  const normalized: CrmStageConfig[] = raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item, idx) => {
      const key = String(item.key || `STAGE_${idx + 1}`).trim();
      const isFixedAnchor = key === FIXED_STAGE_NEW || key === FIXED_STAGE_WON;
      const isLostStage = key === FIXED_STAGE_LOST || Boolean(item.isLostStage);
      return {
        key,
        label: String(item.label || key).trim() || key,
        probability: isFixedAnchor
          ? key === FIXED_STAGE_WON
            ? 100
            : Math.min(99, Math.max(1, Number(item.probability ?? 15)))
          : isLostStage
          ? 0
          : Math.min(99, Math.max(0, Number(item.probability ?? 50))),
        active: isFixedAnchor ? true : item.active !== false,
        isFixedAnchor,
        isLostStage,
        order: Number.isFinite(Number(item.order)) ? Number(item.order) : idx + 1,
      };
    });

  if (!normalized.some(s => s.key === FIXED_STAGE_NEW)) {
    normalized.unshift({ ...DEFAULT_CRM_STAGES[0] });
  }
  if (!normalized.some(s => s.key === FIXED_STAGE_WON)) {
    normalized.push({ ...DEFAULT_CRM_STAGES[4] });
  }
  if (!normalized.some(s => s.key === FIXED_STAGE_LOST)) {
    normalized.push({ ...DEFAULT_CRM_STAGES[5] });
  }

  return normalized.sort((a, b) => a.order - b.order);
}

export function normalizeCrmReguasConfig(raw: unknown): CrmReguasConfig {
  if (!raw || typeof raw !== 'object') {
    return {
      ...DEFAULT_CRM_REGUAS_CONFIG,
      playbooks: DEFAULT_CRM_PLAYBOOKS.map(p => ({ ...p })),
    };
  }
  const obj = raw as Partial<CrmReguasConfig>;
  const rawPlaybooks = Array.isArray(obj.playbooks) && obj.playbooks.length > 0
    ? obj.playbooks
    : DEFAULT_CRM_PLAYBOOKS;

  return {
    cooldownDays: Math.max(1, Math.min(90, Math.round(Number(obj.cooldownDays ?? 7) || 7))),
    vipMinOrders: Math.max(2, Math.round(Number(obj.vipMinOrders ?? 4) || 4)),
    vipMinRevenue: Math.max(0, Number(obj.vipMinRevenue ?? 500) || 500),
    attributionWindowDays: Math.max(1, Math.min(60, Math.round(Number(obj.attributionWindowDays ?? 14) || 14))),
    playbooks: rawPlaybooks.map((p, idx) => ({
      id: String(p.id || `PLAYBOOK_${idx + 1}`),
      nome: String(p.nome || `Régua ${idx + 1}`).trim(),
      triggerType: p.triggerType || 'PERSONALIZADA',
      triggerDays: Math.max(0, Math.round(Number(p.triggerDays ?? 7) || 0)),
      campanhaCodigo: String(p.campanhaCodigo || `CRM_${idx + 1}`).trim().toUpperCase(),
      template: String(p.template || ''),
      active: p.active !== false,
      isTransactional: Boolean(p.isTransactional) || p.triggerType === 'POS_ENTREGA',
      isSystem: Boolean(p.isSystem),
    })),
  };
}

export function normalizePhoneKey(phone?: string): string {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('55') && digits.length >= 12) return digits;
  if (digits.length === 10 || digits.length === 11) return `55${digits}`;
  return digits;
}

export interface CustomerStatsSummary {
  ordersCount: number;
  totalGasto: number;
  ultimoPedidoIso?: string;
  ultimoPedidoTs: number;
  ultimaEntregaIso?: string;
  ultimaEntregaTs: number;
  ultimoProduto?: string;
  ultimoPedidoUnidadeId?: string;
  diasDesdeUltimoPedido: number | null;
  diasDesdeUltimaEntrega: number | null;
}

export function computeCustomerStats(
  customer: Customer,
  orders: Order[],
  financialRecords: OrderFinancialRecord[] = [],
  financialChannels: FinancialPaymentChannel[] = [],
  productNameById: Map<string, string> = new Map(),
  nowMs = Date.now()
): CustomerStatsSummary {
  const custPhone = normalizePhoneKey(customer.telefone);
  const custName = (customer.nome || '').trim().toLowerCase();
  const recByOrderId = new Map(financialRecords.map(r => [r.pedidoId, r]));

  const validOrders = orders.filter(o => {
    if (o.status === 'CANCELADO') return false;
    const oPhone = normalizePhoneKey(o.clienteTelefone);
    if (custPhone && oPhone) return oPhone === custPhone;
    return Boolean(custName) && (o.clienteNome || '').trim().toLowerCase() === custName;
  });

  if (validOrders.length === 0) {
    return {
      ordersCount: 0,
      totalGasto: 0,
      ultimoPedidoTs: 0,
      ultimaEntregaTs: 0,
      diasDesdeUltimoPedido: null,
      diasDesdeUltimaEntrega: null,
    };
  }

  let totalGasto = 0;
  let ultimoPedidoTs = 0;
  let ultimoPedidoIso: string | undefined;
  let ultimoProduto: string | undefined;
  let ultimoPedidoUnidadeId: string | undefined;
  let ultimaEntregaTs = 0;
  let ultimaEntregaIso: string | undefined;

  for (const ord of validOrders) {
    totalGasto += getOrderRevenueContribution(ord, recByOrderId.get(ord.id), financialChannels);
    const pedTs = new Date(ord.dataPedido).getTime();
    if (!Number.isNaN(pedTs) && pedTs >= ultimoPedidoTs) {
      ultimoPedidoTs = pedTs;
      ultimoPedidoIso = ord.dataPedido;
      ultimoPedidoUnidadeId = ord.unidadeOrigemId;
      const firstItem = ord.itens?.[0];
      if (firstItem) {
        ultimoProduto = productNameById.get(firstItem.produtoId) || ultimoProduto;
      }
    }
    if (ord.status === 'ENTREGUE') {
      const delIso = ord.dataHoraEntregaFim || ord.dataHoraEntrega || ord.dataPedido;
      const delTs = new Date(delIso).getTime();
      if (!Number.isNaN(delTs) && delTs >= ultimaEntregaTs) {
        ultimaEntregaTs = delTs;
        ultimaEntregaIso = delIso;
      }
    }
  }

  const DAY_MS = 24 * 60 * 60 * 1000;
  const diasDesdeUltimoPedido =
    ultimoPedidoTs > 0 ? Math.max(0, Math.floor((nowMs - ultimoPedidoTs) / DAY_MS)) : null;
  const diasDesdeUltimaEntrega =
    ultimaEntregaTs > 0 ? Math.max(0, Math.floor((nowMs - ultimaEntregaTs) / DAY_MS)) : null;

  return {
    ordersCount: validOrders.length,
    totalGasto: Number(totalGasto.toFixed(2)),
    ultimoPedidoIso,
    ultimoPedidoTs,
    ultimaEntregaIso,
    ultimaEntregaTs,
    ultimoProduto,
    ultimoPedidoUnidadeId,
    diasDesdeUltimoPedido,
    diasDesdeUltimaEntrega,
  };
}

export function classifyCustomerRfm(
  stats: CustomerStatsSummary,
  config: Pick<CrmReguasConfig, 'vipMinOrders' | 'vipMinRevenue'> = DEFAULT_CRM_REGUAS_CONFIG
): CrmRfmSegment {
  if (stats.ordersCount === 0) return 'NOVO';
  const days = stats.diasDesdeUltimoPedido ?? 0;
  if (days >= 60) return 'INATIVO';
  if (days >= 30) return 'EM_RISCO';
  if (stats.ordersCount >= config.vipMinOrders || stats.totalGasto >= config.vipMinRevenue) {
    return 'VIP';
  }
  if (stats.ordersCount >= 2) return 'RECORRENTE';
  return 'NOVO';
}

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function daysUntilMonthDay(month: number, day: number, nowDate: Date): number | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const todayMid = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate());
  const makeTarget = (y: number) => {
    const safeDay = month === 2 && day === 29 && !isLeapYear(y) ? 28 : day;
    return new Date(y, month - 1, safeDay);
  };
  let target = makeTarget(nowDate.getFullYear());
  if (target.getTime() < todayMid.getTime()) {
    target = makeTarget(nowDate.getFullYear() + 1);
  }
  return Math.round((target.getTime() - todayMid.getTime()) / (24 * 60 * 60 * 1000));
}

export function getUpcomingBirthdayDays(
  dataNascimento?: string,
  datasEspeciais: CrmSpecialDate[] = [],
  nowMs = Date.now()
): { daysUntil: number; label: string; isToday: boolean } | null {
  const nowDate = new Date(nowMs);
  const candidates: Array<{ daysUntil: number; label: string }> = [];

  if (dataNascimento) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(dataNascimento.trim());
    if (m) {
      const days = daysUntilMonthDay(Number(m[2]), Number(m[3]), nowDate);
      if (days !== null) candidates.push({ daysUntil: days, label: 'Seu aniversário' });
    }
  }

  for (const sd of datasEspeciais || []) {
    const m = /^(\d{2})-(\d{2})$/.exec((sd.mesDia || '').trim());
    if (m) {
      const days = daysUntilMonthDay(Number(m[1]), Number(m[2]), nowDate);
      if (days !== null) {
        candidates.push({ daysUntil: days, label: sd.label?.trim() || 'Sua data especial' });
      }
    }
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => a.daysUntil - b.daysUntil);
  const best = candidates[0];
  return {
    daysUntil: best.daysUntil,
    label: best.label,
    isToday: best.daysUntil === 0,
  };
}

export function getCustomerCooldownState(
  clienteId: string,
  interactions: CrmInteraction[],
  cooldownDays = 7,
  nowMs = Date.now()
): { inCooldown: boolean; daysRemaining: number; lastContactIso?: string } {
  const DAY_MS = 24 * 60 * 60 * 1000;
  let latestTs = 0;
  let latestIso: string | undefined;

  for (const inter of interactions) {
    if (inter.clienteId !== clienteId) continue;
    if (inter.tipo === 'OPTOUT') continue;
    const ts = new Date(inter.createdAt).getTime();
    if (!Number.isNaN(ts) && ts > latestTs) {
      latestTs = ts;
      latestIso = inter.createdAt;
    }
  }

  if (!latestTs) return { inCooldown: false, daysRemaining: 0 };
  const elapsedDays = (nowMs - latestTs) / DAY_MS;
  if (elapsedDays < cooldownDays) {
    return {
      inCooldown: true,
      daysRemaining: Math.max(1, Math.ceil(cooldownDays - elapsedDays)),
      lastContactIso: latestIso,
    };
  }
  return { inCooldown: false, daysRemaining: 0, lastContactIso: latestIso };
}

export type PlaybookQueueEligibility =
  | 'READY'
  | 'COOLDOWN'
  | 'AWAITING_CONSENT'
  | 'OPTED_OUT';

export interface PlaybookQueueItem {
  id: string;
  customer: Customer;
  playbook: CrmPlaybookConfig;
  stats: CustomerStatsSummary;
  segment: CrmRfmSegment;
  eligibility: PlaybookQueueEligibility;
  cooldownDaysRemaining: number;
  reasonDetail: string;
  specialDateLabel?: string;
}

export function buildPlaybookQueue(params: {
  customers: Customer[];
  orders: Order[];
  interactions: CrmInteraction[];
  reguasConfig: CrmReguasConfig;
  financialRecords?: OrderFinancialRecord[];
  financialChannels?: FinancialPaymentChannel[];
  productNameById?: Map<string, string>;
  nowMs?: number;
}): PlaybookQueueItem[] {
  const {
    customers,
    orders,
    interactions,
    reguasConfig,
    financialRecords = [],
    financialChannels = [],
    productNameById = new Map(),
    nowMs = Date.now(),
  } = params;

  const activePlaybooks = reguasConfig.playbooks.filter(p => p.active);
  if (activePlaybooks.length === 0) return [];

  const queue: PlaybookQueueItem[] = [];

  for (const customer of customers) {
    if (!(customer.telefone || '').trim()) continue;
    const stats = computeCustomerStats(
      customer,
      orders,
      financialRecords,
      financialChannels,
      productNameById,
      nowMs
    );
    const segment = classifyCustomerRfm(stats, reguasConfig);
    const cooldown = getCustomerCooldownState(
      customer.id,
      interactions,
      reguasConfig.cooldownDays,
      nowMs
    );
    const hasOptOut = Boolean(customer.optoutMarketingEm);
    const hasOptIn = Boolean(customer.aceitaCampanhasWhatsapp) && !hasOptOut;

    const alreadySentRecently = (playbook: CrmPlaybookConfig, daysWindow: number) => {
      const cutoff = nowMs - daysWindow * 24 * 60 * 60 * 1000;
      return interactions.some(
        inter =>
          inter.clienteId === customer.id &&
          (inter.campanhaCodigo === playbook.campanhaCodigo || inter.tipo === playbook.id) &&
          new Date(inter.createdAt).getTime() >= cutoff
      );
    };

    for (const playbook of activePlaybooks) {
      let matched = false;
      let reasonDetail = '';
      let specialDateLabel: string | undefined;

      if (playbook.triggerType === 'POS_ENTREGA') {
        if (
          stats.diasDesdeUltimaEntrega !== null &&
          stats.diasDesdeUltimaEntrega >= playbook.triggerDays &&
          stats.diasDesdeUltimaEntrega <= playbook.triggerDays + 7 &&
          !alreadySentRecently(playbook, 10)
        ) {
          matched = true;
          reasonDetail = `Entregue há ${stats.diasDesdeUltimaEntrega} dia(s)`;
        }
      } else if (playbook.triggerType === 'SEGUNDA_COMPRA') {
        if (
          stats.ordersCount === 1 &&
          stats.diasDesdeUltimoPedido !== null &&
          stats.diasDesdeUltimoPedido >= playbook.triggerDays &&
          stats.diasDesdeUltimoPedido <= playbook.triggerDays + 21 &&
          !alreadySentRecently(playbook, 21)
        ) {
          matched = true;
          reasonDetail = `1ª compra há ${stats.diasDesdeUltimoPedido} dias`;
        }
      } else if (playbook.triggerType === 'ANIVERSARIO') {
        const bday = getUpcomingBirthdayDays(
          customer.dataNascimento,
          customer.datasEspeciais,
          nowMs
        );
        if (bday && bday.daysUntil <= playbook.triggerDays && !alreadySentRecently(playbook, 30)) {
          matched = true;
          specialDateLabel = bday.label;
          reasonDetail = bday.isToday
            ? `${bday.label} é hoje!`
            : `${bday.label} em ${bday.daysUntil} dia(s)`;
        }
      } else if (playbook.triggerType === 'REATIVACAO') {
        if (
          stats.ordersCount >= 1 &&
          stats.diasDesdeUltimoPedido !== null &&
          stats.diasDesdeUltimoPedido >= playbook.triggerDays &&
          !alreadySentRecently(playbook, 30)
        ) {
          matched = true;
          reasonDetail = `Sem comprar há ${stats.diasDesdeUltimoPedido} dias`;
        }
      } else if (playbook.triggerType === 'VIP') {
        if (segment === 'VIP' && !alreadySentRecently(playbook, Math.max(14, playbook.triggerDays))) {
          matched = true;
          reasonDetail = `${stats.ordersCount} pedidos • VIP`;
        }
      } else if (playbook.triggerType === 'PERSONALIZADA') {
        if (
          stats.ordersCount >= 1 &&
          (stats.diasDesdeUltimoPedido ?? 0) >= playbook.triggerDays &&
          !alreadySentRecently(playbook, Math.max(14, playbook.triggerDays))
        ) {
          matched = true;
          reasonDetail = `Campanha personalizada (${playbook.triggerDays}+ dias)`;
        }
      }

      if (!matched) continue;

      let eligibility: PlaybookQueueEligibility = 'READY';
      if (hasOptOut) {
        eligibility = 'OPTED_OUT';
      } else if (!playbook.isTransactional && !hasOptIn) {
        eligibility = 'AWAITING_CONSENT';
      } else if (cooldown.inCooldown) {
        eligibility = 'COOLDOWN';
      }

      queue.push({
        id: `${customer.id}::${playbook.id}`,
        customer,
        playbook,
        stats,
        segment,
        eligibility,
        cooldownDaysRemaining: cooldown.daysRemaining,
        reasonDetail,
        specialDateLabel,
      });
    }
  }

  const priorityRank: Record<PlaybookQueueEligibility, number> = {
    READY: 0,
    AWAITING_CONSENT: 1,
    COOLDOWN: 2,
    OPTED_OUT: 3,
  };

  return queue.sort(
    (a, b) =>
      priorityRank[a.eligibility] - priorityRank[b.eligibility] ||
      b.stats.totalGasto - a.stats.totalGasto
  );
}

export interface PlaybookAttributionRow {
  campanhaCodigo: string;
  nome: string;
  mensagens: number;
  pedidosGerados: number;
  conversaoPct: number;
  vendasGeradas: number;
  avaliacaoMedia: number | null;
}

export interface ClosedLoopAttributionSummary {
  rows: PlaybookAttributionRow[];
  totalMensagens: number;
  totalPedidos: number;
  conversaoGeralPct: number;
  totalVendas: number;
  avaliacaoMediaGeral: number | null;
}

export function computeClosedLoopAttribution(params: {
  interactions: CrmInteraction[];
  orders: Order[];
  customers: Customer[];
  reguasConfig: CrmReguasConfig;
  financialRecords?: OrderFinancialRecord[];
  financialChannels?: FinancialPaymentChannel[];
  allowedUnitIds?: string[];
  activeUnitId?: string;
}): ClosedLoopAttributionSummary {
  const {
    interactions,
    orders,
    customers,
    reguasConfig,
    financialRecords = [],
    financialChannels = [],
    allowedUnitIds,
    activeUnitId,
  } = params;

  const recByOrderId = new Map(financialRecords.map(r => [r.pedidoId, r]));
  const customerById = new Map(customers.map(c => [c.id, c]));
  const customerIdByPhone = new Map<string, string>();
  for (const c of customers) {
    const p = normalizePhoneKey(c.telefone);
    if (p) customerIdByPhone.set(p, c.id);
  }

  const playbookNameByCode = new Map<string, string>();
  for (const pb of reguasConfig.playbooks) {
    playbookNameByCode.set(pb.campanhaCodigo.toUpperCase(), pb.nome);
  }

  const scopedOrders = orders.filter(o => {
    if (o.status === 'CANCELADO') return false;
    if (activeUnitId && activeUnitId !== 'TODAS') {
      return o.unidadeOrigemId === activeUnitId || o.unidadeRetiradaId === activeUnitId;
    }
    if (allowedUnitIds && allowedUnitIds.length > 0) {
      return allowedUnitIds.includes(o.unidadeOrigemId);
    }
    return true;
  });

  const outreachInteractions = interactions.filter(
    i => i.tipo !== 'OPTOUT' && i.tipo !== 'OPTIN' && Boolean((i.campanhaCodigo || '').trim())
  );

  const rowMap = new Map<
    string,
    {
      campanhaCodigo: string;
      nome: string;
      mensagens: number;
      pedidosSet: Set<string>;
      vendasGeradas: number;
      csatNotas: number[];
    }
  >();

  const ensureRow = (rawCode: string) => {
    const code = rawCode.trim().toUpperCase();
    const existing = rowMap.get(code);
    if (existing) return existing;
    const created = {
      campanhaCodigo: code,
      nome: playbookNameByCode.get(code) || code,
      mensagens: 0,
      pedidosSet: new Set<string>(),
      vendasGeradas: 0,
      csatNotas: [] as number[],
    };
    rowMap.set(code, created);
    return created;
  };

  for (const inter of outreachInteractions) {
    const row = ensureRow(inter.campanhaCodigo!);
    row.mensagens += 1;
    if (typeof inter.csatNota === 'number' && inter.csatNota >= 1 && inter.csatNota <= 5) {
      row.csatNotas.push(inter.csatNota);
    }
  }

  const windowMs = reguasConfig.attributionWindowDays * 24 * 60 * 60 * 1000;

  for (const ord of scopedOrders) {
    const rev = getOrderRevenueContribution(ord, recByOrderId.get(ord.id), financialChannels);
    const directCode = (ord.campanhaCodigo || '').trim().toUpperCase();
    if (directCode) {
      const row = ensureRow(directCode);
      if (!row.pedidosSet.has(ord.id)) {
        row.pedidosSet.add(ord.id);
        row.vendasGeradas += rev;
      }
      continue;
    }

    const ordTs = new Date(ord.dataPedido).getTime();
    if (Number.isNaN(ordTs)) continue;
    const ordPhone = normalizePhoneKey(ord.clienteTelefone);
    const matchedCustId = ordPhone ? customerIdByPhone.get(ordPhone) : undefined;
    if (!matchedCustId) continue;
    const cust = customerById.get(matchedCustId);
    if (!cust) continue;

    let bestTouch: CrmInteraction | null = null;
    let bestTouchTs = 0;
    for (const inter of outreachInteractions) {
      if (inter.clienteId !== cust.id) continue;
      const touchTs = new Date(inter.createdAt).getTime();
      if (Number.isNaN(touchTs) || touchTs > ordTs) continue;
      if (ordTs - touchTs <= windowMs && touchTs >= bestTouchTs) {
        bestTouchTs = touchTs;
        bestTouch = inter;
      }
    }

    if (bestTouch?.campanhaCodigo) {
      const row = ensureRow(bestTouch.campanhaCodigo);
      if (!row.pedidosSet.has(ord.id)) {
        row.pedidosSet.add(ord.id);
        row.vendasGeradas += rev;
      }
    }
  }

  const rows: PlaybookAttributionRow[] = Array.from(rowMap.values()).map(r => {
    const pedidosGerados = r.pedidosSet.size;
    const conversaoPct = r.mensagens > 0 ? (pedidosGerados / r.mensagens) * 100 : 0;
    const avaliacaoMedia =
      r.csatNotas.length > 0
        ? Number((r.csatNotas.reduce((s, n) => s + n, 0) / r.csatNotas.length).toFixed(1))
        : null;
    return {
      campanhaCodigo: r.campanhaCodigo,
      nome: r.nome,
      mensagens: r.mensagens,
      pedidosGerados,
      conversaoPct: Number(conversaoPct.toFixed(1)),
      vendasGeradas: Number(r.vendasGeradas.toFixed(2)),
      avaliacaoMedia,
    };
  });

  rows.sort((a, b) => b.vendasGeradas - a.vendasGeradas || b.mensagens - a.mensagens);

  const totalMensagens = rows.reduce((s, r) => s + r.mensagens, 0);
  const totalPedidos = rows.reduce((s, r) => s + r.pedidosGerados, 0);
  const totalVendas = Number(rows.reduce((s, r) => s + r.vendasGeradas, 0).toFixed(2));
  const conversaoGeralPct =
    totalMensagens > 0 ? Number(((totalPedidos / totalMensagens) * 100).toFixed(1)) : 0;
  const allCsat = outreachInteractions
    .map(i => i.csatNota)
    .filter((n): n is number => typeof n === 'number' && n >= 1 && n <= 5);
  const avaliacaoMediaGeral =
    allCsat.length > 0
      ? Number((allCsat.reduce((s, n) => s + n, 0) / allCsat.length).toFixed(1))
      : null;

  return {
    rows,
    totalMensagens,
    totalPedidos,
    conversaoGeralPct,
    totalVendas,
    avaliacaoMediaGeral,
  };
}

export interface KanbanMetricsSummary {
  openCount: number;
  openValue: number;
  weightedForecast: number;
  closedCount: number;
  closedValue: number;
  staleCount: number;
}

export function computeKanbanMetrics(
  leads: CrmLead[],
  stages: CrmStageConfig[],
  nowMs = Date.now()
): KanbanMetricsSummary {
  const stageMap = new Map(stages.map(s => [s.key, s]));
  const STALE_MS = 48 * 60 * 60 * 1000;

  let openCount = 0;
  let openValue = 0;
  let weightedForecast = 0;
  let closedCount = 0;
  let closedValue = 0;
  let staleCount = 0;

  for (const lead of leads) {
    const val = Math.max(0, Number(lead.valorEstimado) || 0);
    if (lead.etapa === FIXED_STAGE_WON) {
      closedCount += 1;
      closedValue += val;
      continue;
    }
    const stageCfg = stageMap.get(lead.etapa);
    if (lead.etapa === FIXED_STAGE_LOST || stageCfg?.isLostStage) {
      continue;
    }
    openCount += 1;
    openValue += val;
    const prob = (stageCfg?.probability ?? 15) / 100;
    weightedForecast += val * prob;

    const lastTouchTs = new Date(lead.ultimoContatoEm || lead.createdAt).getTime();
    if (!Number.isNaN(lastTouchTs) && nowMs - lastTouchTs > STALE_MS) {
      staleCount += 1;
    }
  }

  return {
    openCount,
    openValue: Number(openValue.toFixed(2)),
    weightedForecast: Number(weightedForecast.toFixed(2)),
    closedCount,
    closedValue: Number(closedValue.toFixed(2)),
    staleCount,
  };
}

export function getLeadStageLabel(etapa: string, stages: CrmStageConfig[]): string {
  return stages.find(s => s.key === etapa)?.label || etapa;
}

export function getTodayLocalYyyyMmDd(nowMs = Date.now()): string {
  return toLocalDateInput(new Date(nowMs).toISOString());
}
