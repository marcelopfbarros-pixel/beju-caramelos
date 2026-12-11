import {
  ActivityNoticeEvent,
  ActivityNoticeSeverity,
  ActivityNoticeType,
  CrmLead,
  Customer,
  Order,
  OrderFinancialRecord,
  Product,
  ProductionOrder,
  StockItem,
  StoreUnit,
} from '../types';
import { ScreenId } from '../components/Sidebar';
import { formatCurrencyBR } from '../components/CurrencyInput';
import { getEffectiveInvoiceStatus, getEffectiveReconciliationStatus } from './financialReconciliation';
import { FIXED_STAGE_LOST, FIXED_STAGE_WON, getUpcomingBirthdayDays } from './crmEngine';

export const LARGE_ORDER_MIN_QTY = 10;
export const LARGE_ORDER_MIN_VALUE = 300;

export type AvisoWindow = '24h' | '7d';

export type AvisoCategory =
  | 'TODOS'
  | 'CANCELADOS'
  | 'ATRASADOS'
  | 'ESTOQUE'
  | 'ENCOMENDOES'
  | 'EQUIPE';

export type AvisoTone = 'rose' | 'amber' | 'violet' | 'emerald' | 'sky' | 'pink';

export interface AvisoFeedItem {
  id: string;
  tipo: ActivityNoticeType;
  category: Exclude<AvisoCategory, 'TODOS'>;
  severidade: ActivityNoticeSeverity;
  emoji: string;
  badgeLabel: string;
  tone: AvisoTone;
  titulo: string;
  mensagem: string;
  atorNome: string;
  createdAt: string;
  targetScreen?: ScreenId;
  targetOrderId?: string;
  targetOrderStatus?: string;
  targetClientesTab?: 'BASE' | 'PROSPECCAO' | 'KANBAN' | 'REGUAS' | 'CHAT' | 'ROI';
  isAutoDerived?: boolean;
}

const ONE_DAY_MS = 24 * 60 * 60 * 1000;
const SEVEN_DAYS_MS = 7 * ONE_DAY_MS;

export function formatRelativeTimeBR(iso: string, nowMs = Date.now()): string {
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return 'agora há pouco';
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 60) return 'agora há pouco';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `há ${diffMin} min`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `há ${diffHours}h`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'ontem';
  if (diffDays <= 7) return `há ${diffDays} dias`;
  return new Date(ts).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
}

function getNoticeMeta(tipo: ActivityNoticeType): {
  category: Exclude<AvisoCategory, 'TODOS'>;
  emoji: string;
  badgeLabel: string;
  tone: AvisoTone;
  targetScreen: ScreenId;
} {
  switch (tipo) {
    case 'PEDIDO_CANCELADO':
      return { category: 'CANCELADOS', emoji: '😢', badgeLabel: 'Cancelado', tone: 'rose', targetScreen: 'pedidos' };
    case 'PEDIDO_EXCLUIDO':
      return { category: 'CANCELADOS', emoji: '🧹', badgeLabel: 'Excluído', tone: 'rose', targetScreen: 'pedidos' };
    case 'PRODUCAO_CANCELADA':
      return { category: 'CANCELADOS', emoji: '🧑‍🍳', badgeLabel: 'Forno Pausado', tone: 'rose', targetScreen: 'producao' };
    case 'PEDIDO_ATRASADO':
      return { category: 'ATRASADOS', emoji: '🛵', badgeLabel: 'Atrasado', tone: 'amber', targetScreen: 'entregas' };
    case 'ESTOQUE_FALTA':
      return { category: 'ESTOQUE', emoji: '🍬', badgeLabel: 'Estoque', tone: 'pink', targetScreen: 'estoque' };
    case 'PEDIDO_GRANDE':
      return { category: 'ENCOMENDOES', emoji: '🤩', badgeLabel: 'Encomendão', tone: 'emerald', targetScreen: 'pedidos' };
    case 'PEDIDO_REPOSICAO':
      return { category: 'ESTOQUE', emoji: '📦', badgeLabel: 'Reposição', tone: 'sky', targetScreen: 'pedidos' };
    case 'PEDIDO_BONIFICADO':
      return { category: 'ENCOMENDOES', emoji: '🎁', badgeLabel: 'Bonificado', tone: 'violet', targetScreen: 'pedidos' };
    case 'NOVO_USUARIO':
      return { category: 'EQUIPE', emoji: '🎉', badgeLabel: 'Novo Membro', tone: 'violet', targetScreen: 'configuracoes' };
    case 'USUARIO_STATUS':
      return { category: 'EQUIPE', emoji: '🧁', badgeLabel: 'Equipe', tone: 'violet', targetScreen: 'configuracoes' };
    case 'NF_PENDENTE':
      return { category: 'ENCOMENDOES', emoji: '🧾', badgeLabel: 'Nota Fiscal', tone: 'sky', targetScreen: 'financeiro' };
    case 'CRM_ANIVERSARIO':
      return { category: 'ENCOMENDOES', emoji: '🎂', badgeLabel: 'Aniversário', tone: 'pink', targetScreen: 'clientes' };
    case 'CRM_LEAD_PARADO':
      return { category: 'ATRASADOS', emoji: '💬', badgeLabel: 'Funil Parado', tone: 'amber', targetScreen: 'clientes' };
    case 'WHATSAPP_INBOUND':
      return { category: 'ENCOMENDOES', emoji: '💬', badgeLabel: 'WhatsApp', tone: 'emerald', targetScreen: 'clientes' };
    default:
      return { category: 'EQUIPE', emoji: '✨', badgeLabel: 'Novidade', tone: 'pink', targetScreen: 'pedidos' };
  }
}

function dedupKey(tipo: ActivityNoticeType, referenciaId?: string): string {
  return `${tipo}::${(referenciaId || '').trim().toLowerCase()}`;
}

export function buildAvisosFeed(params: {
  events: ActivityNoticeEvent[];
  orders: Order[];
  stock: StockItem[];
  products: Product[];
  units: StoreUnit[];
  productionOrders: ProductionOrder[];
  financialRecords: OrderFinancialRecord[];
  customers?: Customer[];
  crmLeads?: CrmLead[];
  crmEnabled?: boolean;
  window: AvisoWindow;
  nowMs?: number;
}): AvisoFeedItem[] {
  const {
    events,
    orders,
    stock,
    products,
    units,
    productionOrders,
    financialRecords,
    customers = [],
    crmLeads = [],
    crmEnabled = false,
    window,
    nowMs = Date.now(),
  } = params;

  const cutoffMs = nowMs - (window === '7d' ? SEVEN_DAYS_MS : ONE_DAY_MS);
  const unitMap = new Map(units.map(u => [u.id, u]));
  const productMap = new Map(products.map(p => [p.id, p]));
  const items: AvisoFeedItem[] = [];
  const seenKeys = new Set<string>();

  // 1. Persisted user-action events within the active window
  for (const ev of events) {
    if (!crmEnabled && (ev.tipo === 'CRM_ANIVERSARIO' || ev.tipo === 'CRM_LEAD_PARADO' || ev.tipo === 'WHATSAPP_INBOUND')) {
      continue;
    }
    const ts = new Date(ev.createdAt).getTime();
    if (Number.isNaN(ts) || ts < cutoffMs) continue;
    const meta = getNoticeMeta(ev.tipo);
    const key = ev.referenciaId ? dedupKey(ev.tipo, ev.referenciaId) : `ev::${ev.id}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);

    items.push({
      id: ev.id,
      tipo: ev.tipo,
      category: meta.category,
      severidade: ev.severidade,
      emoji: meta.emoji,
      badgeLabel: meta.badgeLabel,
      tone: meta.tone,
      titulo: ev.titulo,
      mensagem: ev.mensagem,
      atorNome: ev.atorNome || 'Equipe',
      createdAt: ev.createdAt,
      targetScreen: meta.targetScreen,
      targetOrderId:
        meta.targetScreen === 'pedidos' && ev.referenciaId && orders.some(o => o.id === ev.referenciaId)
          ? ev.referenciaId
          : undefined,
      targetClientesTab: ev.tipo === 'WHATSAPP_INBOUND' ? 'CHAT' : undefined,
      isAutoDerived: false,
    });
  }

  // 2. Live operational radar: Canceled orders within window (always show motivo)
  for (const ord of orders) {
    if (ord.status !== 'CANCELADO') continue;
    const refIso = ord.dataPedido || ord.dataHoraEntrega;
    const ts = new Date(refIso).getTime();
    if (Number.isNaN(ts) || ts < cutoffMs) continue;

    const key = dedupKey('PEDIDO_CANCELADO', ord.id);
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);

    const reasonText = (ord.motivoCancelamento || '').trim();
    const unitName = unitMap.get(ord.unidadeOrigemId)?.nome;
    items.push({
      id: `auto-cancel-${ord.id}`,
      tipo: 'PEDIDO_CANCELADO',
      category: 'CANCELADOS',
      severidade: 'ALERTA',
      emoji: '😢',
      badgeLabel: 'Cancelado',
      tone: 'rose',
      titulo: `Ih, melou o caramelo! Pedido ${ord.numeroPedido} cancelado`,
      mensagem: reasonText
        ? `${ord.clienteNome} (R$ ${formatCurrencyBR(ord.valorTotal)})${unitName ? ` • ${unitName}` : ''} — Motivo: "${reasonText}"`
        : `${ord.clienteNome} (R$ ${formatCurrencyBR(ord.valorTotal)})${unitName ? ` • ${unitName}` : ''} — Sem justificativa registrada.`,
      atorNome: 'Radar ao vivo',
      createdAt: refIso,
      targetScreen: 'pedidos',
      targetOrderId: ord.id,
      targetOrderStatus: 'CANCELADO',
      isAutoDerived: true,
    });
  }

  // 3. Live operational radar: Undelivered / overdue orders within window
  for (const ord of orders) {
    if (ord.status === 'ENTREGUE' || ord.status === 'CANCELADO') continue;
    const endRef = ord.dataHoraEntregaFim || ord.dataHoraEntrega;
    const endTs = new Date(endRef).getTime();
    if (Number.isNaN(endTs) || endTs >= nowMs || endTs < cutoffMs) continue;

    const key = dedupKey('PEDIDO_ATRASADO', ord.id);
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);

    const unitName = unitMap.get(ord.unidadeOrigemId)?.nome;
    items.push({
      id: `auto-overdue-${ord.id}`,
      tipo: 'PEDIDO_ATRASADO',
      category: 'ATRASADOS',
      severidade: 'ALERTA',
      emoji: '🛵',
      badgeLabel: 'Não entregue',
      tone: 'amber',
      titulo: `Cadê o entregador?! ${ord.numeroPedido} passou do horário`,
      mensagem: `${ord.clienteNome} aguarda entrega/retirada (${ord.status.replace('_', ' ')}) • R$ ${formatCurrencyBR(ord.valorTotal)}${unitName ? ` • ${unitName}` : ''}.`,
      atorNome: 'Radar ao vivo',
      createdAt: endRef,
      targetScreen: 'pedidos',
      targetOrderId: ord.id,
      targetOrderStatus: ord.status,
      isAutoDerived: true,
    });
  }

  // 4. Live operational radar: Out-of-stock (zeroed) & low-stock items
  let lowStockExtraCount = 0;
  for (const st of stock) {
    const prod = productMap.get(st.produtoId);
    const unit = unitMap.get(st.unidadeId);
    if (prod && prod.ativo === false) continue;
    if (unit && unit.ativo === false) continue;

    if (st.quantidadeAtual <= 0) {
      const refId = `${st.unidadeId}::${st.produtoId}`;
      const key = dedupKey('ESTOQUE_FALTA', refId);
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);

      items.push({
        id: `auto-oos-${st.id || refId}`,
        tipo: 'ESTOQUE_FALTA',
        category: 'ESTOQUE',
        severidade: 'ALERTA',
        emoji: '🍬',
        badgeLabel: 'Em falta!',
        tone: 'pink',
        titulo: `Zerou o pote! ${prod?.descricao || 'Produto'} em falta`,
        mensagem: `Saldo zerado em ${unit?.nome || 'Unidade'} (mínimo ideal: ${st.quantidadeMinima} ${prod?.unidade || 'un'}). Hora de acionar a cozinha!`,
        atorNome: 'Radar estoque',
        createdAt: st.dataAtualizacao || new Date(nowMs).toISOString(),
        targetScreen: 'estoque',
        isAutoDerived: true,
      });
    } else if (st.quantidadeAtual <= st.quantidadeMinima) {
      lowStockExtraCount += 1;
    }
  }

  if (lowStockExtraCount > 0) {
    items.push({
      id: 'auto-low-stock-summary',
      tipo: 'ESTOQUE_FALTA',
      category: 'ESTOQUE',
      severidade: 'INFO',
      emoji: '🍯',
      badgeLabel: 'Abaixo do Mín.',
      tone: 'amber',
      titulo: `Pote quase no fundo: ${lowStockExtraCount} item(ns) no mínimo`,
      mensagem: `Há ${lowStockExtraCount} produto(s) com estoque igual ou abaixo do mínimo configurado.`,
      atorNome: 'Radar estoque',
      createdAt: new Date(nowMs - 60_000).toISOString(),
      targetScreen: 'estoque',
      isAutoDerived: true,
    });
  }

  // 5. Live operational radar: Large quantity / high-value orders & Replenishment orders
  for (const ord of orders) {
    if (ord.status === 'CANCELADO') continue;
    const refIso = ord.dataPedido || ord.dataHoraEntrega;
    const ts = new Date(refIso).getTime();
    if (Number.isNaN(ts) || ts < cutoffMs) continue;

    const isRep =
      ord.numeroPedido.toUpperCase().startsWith('#REP-') ||
      (ord.observacoes || '').includes('Reposição');

    if (isRep && ord.status !== 'ENTREGUE') {
      const repKey = dedupKey('PEDIDO_REPOSICAO', ord.id);
      if (!seenKeys.has(repKey)) {
        seenKeys.add(repKey);
        const unitName = unitMap.get(ord.unidadeOrigemId)?.nome || 'Loja';
        items.push({
          id: `auto-rep-${ord.id}`,
          tipo: 'PEDIDO_REPOSICAO',
          category: 'ESTOQUE',
          severidade: 'DESTAQUE',
          emoji: '📦',
          badgeLabel: 'Reposição',
          tone: 'sky',
          titulo: `Alô ateliê! Reposição ${ord.numeroPedido} aberta`,
          mensagem: `${unitName} pediu reforço nas vitrines (${ord.itens.reduce((s, i) => s + (i.quantidade || 0), 0)} un).`,
          atorNome: 'Radar ao vivo',
          createdAt: refIso,
          targetScreen: 'pedidos',
          targetOrderId: ord.id,
          isAutoDerived: true,
        });
      }
    }

    const totalQty = (ord.itens || []).reduce((sum, i) => sum + (Number(i.quantidade) || 0), 0);
    if (!isRep && (totalQty >= LARGE_ORDER_MIN_QTY || ord.valorTotal >= LARGE_ORDER_MIN_VALUE)) {
      const bigKey = dedupKey('PEDIDO_GRANDE', ord.id);
      if (!seenKeys.has(bigKey)) {
        seenKeys.add(bigKey);
        items.push({
          id: `auto-big-${ord.id}`,
          tipo: 'PEDIDO_GRANDE',
          category: 'ENCOMENDOES',
          severidade: 'DESTAQUE',
          emoji: '🤩',
          badgeLabel: 'Encomendão!',
          tone: 'emerald',
          titulo: `Encomendão no radar! ${ord.numeroPedido} para ${ord.clienteNome}`,
          mensagem: `${totalQty} unidade(s) • R$ ${formatCurrencyBR(ord.valorTotal)} — capricha nos laços!`,
          atorNome: 'Radar ao vivo',
          createdAt: refIso,
          targetScreen: 'pedidos',
          targetOrderId: ord.id,
          isAutoDerived: true,
        });
      }
    }
  }

  // 6. Canceled production orders within window
  for (const po of productionOrders) {
    if (po.status !== 'CANCELADA') continue;
    const refIso = po.dataProducao;
    const ts = new Date(refIso).getTime();
    if (Number.isNaN(ts) || ts < cutoffMs) continue;

    const key = dedupKey('PRODUCAO_CANCELADA', po.id);
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);

    items.push({
      id: `auto-prod-cancel-${po.id}`,
      tipo: 'PRODUCAO_CANCELADA',
      category: 'CANCELADOS',
      severidade: 'ALERTA',
      emoji: '🧑‍🍳',
      badgeLabel: 'Forno Pausado',
      tone: 'rose',
      titulo: `Produção ${po.codigoOrdem} cancelada`,
      mensagem: `Ordem de produção na unidade ${unitMap.get(po.unidadeId)?.nome || po.unidadeId} foi marcada como Cancelada.`,
      atorNome: 'Radar cozinha',
      createdAt: refIso,
      targetScreen: 'producao',
      isAutoDerived: true,
    });
  }

  // 7. Consolidated Financeiro NF reminder
  const recByOrderId = new Map(financialRecords.map(r => [r.pedidoId, r]));
  const readyForNfCount = orders.filter(ord => {
    if (ord.status === 'CANCELADO') return false;
    const rec = recByOrderId.get(ord.id);
    return (
      getEffectiveReconciliationStatus(ord, rec) === 'CONCILIADO' &&
      getEffectiveInvoiceStatus(rec) === 'PENDENTE'
    );
  }).length;

  if (readyForNfCount > 0) {
    items.push({
      id: 'auto-nf-ready-summary',
      tipo: 'NF_PENDENTE',
      category: 'ENCOMENDOES',
      severidade: 'INFO',
      emoji: '🧾',
      badgeLabel: 'Prontos p/ NF',
      tone: 'sky',
      titulo: `Hora da NF! ${readyForNfCount} pedido(s) conciliado(s)`,
      mensagem: `Existem ${readyForNfCount} pedido(s) já conciliados aguardando emissão de Nota Fiscal.`,
      atorNome: 'Radar financeiro',
      createdAt: new Date(nowMs - 120_000).toISOString(),
      targetScreen: 'financeiro',
      isAutoDerived: true,
    });
  }

  // 8. CRM Radar (only when CRM is enabled for the active user)
  if (crmEnabled) {
    for (const c of customers) {
      const bday = getUpcomingBirthdayDays(c.dataNascimento, c.datasEspeciais, nowMs);
      if (!bday || !bday.isToday) continue;
      const key = dedupKey('CRM_ANIVERSARIO', c.id);
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);

      items.push({
        id: `auto-crm-bday-${c.id}`,
        tipo: 'CRM_ANIVERSARIO',
        category: 'ENCOMENDOES',
        severidade: 'DESTAQUE',
        emoji: '🎂',
        badgeLabel: 'Aniversário',
        tone: 'pink',
        titulo: `Dia de parabéns! ${c.nome} celebra hoje`,
        mensagem: `${bday.label} é hoje! Envie um mimo especial pelo WhatsApp na aba Pós-venda.`,
        atorNome: 'Radar CRM',
        createdAt: new Date(nowMs - 30_000).toISOString(),
        targetScreen: 'clientes',
        targetClientesTab: 'REGUAS',
        isAutoDerived: true,
      });
    }

    const STALE_MS = 48 * 60 * 60 * 1000;
    for (const lead of crmLeads) {
      if (lead.etapa === FIXED_STAGE_WON || lead.etapa === FIXED_STAGE_LOST) continue;
      const lastIso = lead.ultimoContatoEm || lead.createdAt;
      const lastTs = new Date(lastIso).getTime();
      if (Number.isNaN(lastTs) || nowMs - lastTs <= STALE_MS) continue;
      const key = dedupKey('CRM_LEAD_PARADO', lead.id);
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);

      const hours = Math.floor((nowMs - lastTs) / (60 * 60 * 1000));
      const unitName = unitMap.get(lead.unidadeId)?.nome;
      items.push({
        id: `auto-crm-stale-${lead.id}`,
        tipo: 'CRM_LEAD_PARADO',
        category: 'ATRASADOS',
        severidade: 'ALERTA',
        emoji: '💬',
        badgeLabel: 'Funil Parado',
        tone: 'amber',
        titulo: `Oportunidade esfriando! ${lead.titulo}`,
        mensagem: `${lead.clienteNome} (R$ ${formatCurrencyBR(lead.valorEstimado)})${unitName ? ` • ${unitName}` : ''} sem retorno há ${hours}h.`,
        atorNome: 'Radar CRM',
        createdAt: lastIso,
        targetScreen: 'clientes',
        targetClientesTab: 'KANBAN',
        isAutoDerived: true,
      });
    }
  }

  const severityRank: Record<ActivityNoticeSeverity, number> = {
    ALERTA: 0,
    DESTAQUE: 1,
    INFO: 2,
  };

  return items.sort((a, b) => {
    const tDiff = new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    if (Math.abs(tDiff) > 60_000) return tDiff;
    const sDiff = severityRank[a.severidade] - severityRank[b.severidade];
    return sDiff !== 0 ? sDiff : tDiff;
  });
}
