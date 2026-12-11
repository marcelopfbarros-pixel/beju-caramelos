import React, { useMemo } from 'react';
import {
  CrmInteraction,
  CrmLead,
  CrmLeadOrigin,
  CrmLeadTemperature,
  CrmProspect,
  CrmProspectQueueItem,
  CrmReguasConfig,
  CrmRfmSegment,
  CrmStageConfig,
  CrmWhatsAppCloudConfig,
  Customer,
  FinancialPaymentChannel,
  Order,
  OrderFinancialRecord,
  StoreUnit,
  UserProfile,
  WhatsAppChannelMetrics,
} from '../types';
import {
  DEFAULT_CRM_STAGES,
  DEFAULT_CRM_WHATSAPP_CONFIG,
  EMPTY_WHATSAPP_CHANNEL_METRICS,
  FIXED_STAGE_LOST,
  FIXED_STAGE_WON,
  classifyCustomerRfm,
  computeClosedLoopAttribution,
  computeCustomerStats,
  computeKanbanMetrics,
} from '../utils/crmEngine';
import { formatCurrencyBR } from './CurrencyInput';
import {
  ArrowRight,
  Award,
  CheckCircle2,
  Flame,
  Kanban,
  MessageSquare,
  Send,
  ShoppingBag,
  Sparkles,
  Star,
  TrendingUp,
  Users,
} from 'lucide-react';

interface CrmRoiTabProps {
  customers: Customer[];
  orders: Order[];
  interactions: CrmInteraction[];
  reguasConfig: CrmReguasConfig;
  financialRecords: OrderFinancialRecord[];
  financialChannels: FinancialPaymentChannel[];
  units: StoreUnit[];
  userProfile: UserProfile;
  activeUnitId: string;
  prospects?: CrmProspect[];
  queueItems?: CrmProspectQueueItem[];
  leads?: CrmLead[];
  stages?: CrmStageConfig[];
  whatsappConfig?: CrmWhatsAppCloudConfig;
  whatsappMetrics?: WhatsAppChannelMetrics;
  onOpenWhatsAppConfig?: () => void;
}

const SEGMENT_LABELS: Record<CrmRfmSegment, { label: string; cls: string; barCls: string }> = {
  VIP: { label: 'VIP', cls: 'bg-purple-50 border-purple-200 text-purple-900', barCls: 'bg-purple-600' },
  RECORRENTE: { label: 'Recorrente', cls: 'bg-emerald-50 border-emerald-200 text-emerald-900', barCls: 'bg-emerald-500' },
  NOVO: { label: 'Novo', cls: 'bg-blue-50 border-blue-200 text-blue-900', barCls: 'bg-blue-500' },
  EM_RISCO: { label: 'Em Risco (30d+)', cls: 'bg-amber-50 border-amber-200 text-amber-900', barCls: 'bg-amber-500' },
  INATIVO: { label: 'Inativo (60d+)', cls: 'bg-slate-50 border-slate-200 text-slate-700', barCls: 'bg-slate-400' },
};

const STAGE_BAR_COLORS = [
  'bg-blue-500',
  'bg-indigo-500',
  'bg-violet-500',
  'bg-fuchsia-500',
  'bg-emerald-600',
  'bg-rose-500',
];

const ORIGIN_LABELS: Record<CrmLeadOrigin, string> = {
  WHATSAPP: 'WhatsApp',
  INSTAGRAM: 'Instagram',
  INDICACAO: 'Indicação',
  LOJA_FISICA: 'Loja Física',
  CARDAPIO_DIGITAL: 'Cardápio Digital',
  OUTRO: 'Outro',
};

const TEMP_LABELS: Record<CrmLeadTemperature, { label: string; barCls: string; pillCls: string }> = {
  QUENTE: { label: 'Quente', barCls: 'bg-rose-500', pillCls: 'bg-rose-100 text-rose-800' },
  MORNO: { label: 'Morno', barCls: 'bg-amber-500', pillCls: 'bg-amber-100 text-amber-800' },
  FRIO: { label: 'Frio', barCls: 'bg-slate-400', pillCls: 'bg-slate-100 text-slate-700' },
};

function pct(part: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((part / total) * 100);
}

export const CrmRoiTab: React.FC<CrmRoiTabProps> = ({
  customers,
  orders,
  interactions,
  reguasConfig,
  financialRecords,
  financialChannels,
  units,
  userProfile,
  activeUnitId,
  prospects = [],
  queueItems = [],
  leads = [],
  stages = DEFAULT_CRM_STAGES,
  whatsappConfig = DEFAULT_CRM_WHATSAPP_CONFIG,
  whatsappMetrics = EMPTY_WHATSAPP_CHANNEL_METRICS,
  onOpenWhatsAppConfig,
}) => {
  const allowedUnitIds = useMemo(() => {
    if (userProfile.role === 'ADMIN') return units.map(u => u.id);
    if (Array.isArray(userProfile.unidadesPermitidas) && userProfile.unidadesPermitidas.length > 0) {
      return userProfile.unidadesPermitidas;
    }
    return units.map(u => u.id);
  }, [userProfile, units]);

  // 1. Prospecção Metrics
  const prospeccaoStats = useMemo(() => {
    const total = prospects.length;
    let aguardando = 0;
    let agendados = 0;
    let contatadoOnly = 0;
    let respondeu = 0;
    let promovido = 0;
    let naoContatar = 0;

    const loteMap = new Map<string, { total: number; contacted: number; promoted: number }>();

    for (const p of prospects) {
      if (p.status === 'NAO_CONTATADO') aguardando += 1;
      else if (p.status === 'AGENDADO') agendados += 1;
      else if (p.status === 'CONTATADO') contatadoOnly += 1;
      else if (p.status === 'RESPONDEU') respondeu += 1;
      else if (p.status === 'PROMOVIDO') promovido += 1;
      else if (p.status === 'NAO_CONTATAR') naoContatar += 1;

      const lote = p.loteOrigem || 'Manual';
      const entry = loteMap.get(lote) || { total: 0, contacted: 0, promoted: 0 };
      entry.total += 1;
      if (
        p.status === 'CONTATADO' ||
        p.status === 'RESPONDEU' ||
        p.status === 'PROMOVIDO' ||
        p.status === 'NAO_CONTATAR'
      ) {
        entry.contacted += 1;
      }
      if (p.status === 'PROMOVIDO') entry.promoted += 1;
      loteMap.set(lote, entry);
    }

    const activeQueueCount = queueItems.filter(
      q => q.status === 'PENDENTE' || q.status === 'PRONTO' || q.status === 'PAUSADO'
    ).length;

    const contactedTotal = contatadoOnly + respondeu + promovido + naoContatar;
    const engagedTotal = respondeu + promovido;
    const promotionRatePct = contactedTotal > 0 ? (promovido / contactedTotal) * 100 : 0;

    const topLotes = Array.from(loteMap.entries())
      .map(([name, d]) => ({ name, ...d }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 5);

    return {
      total,
      aguardando,
      agendados,
      activeQueueCount,
      contatadoOnly,
      respondeu,
      promovido,
      naoContatar,
      contactedTotal,
      engagedTotal,
      promotionRatePct,
      topLotes,
    };
  }, [prospects, queueItems]);

  // 2. Funil Metrics (scoped by activeUnitId / allowedUnitIds)
  const scopedLeads = useMemo(() => {
    return leads.filter(l => {
      if (activeUnitId && activeUnitId !== 'TODAS') {
        return l.unidadeId === activeUnitId;
      }
      return allowedUnitIds.includes(l.unidadeId);
    });
  }, [leads, activeUnitId, allowedUnitIds]);

  const kanbanMetrics = useMemo(
    () => computeKanbanMetrics(scopedLeads, stages),
    [scopedLeads, stages]
  );

  const funnelBreakdown = useMemo(() => {
    const sortedStages = [...stages].sort((a, b) => a.order - b.order).filter(s => s.active);
    const stageRows = sortedStages.map((stage, idx) => {
      const stageLeads = scopedLeads.filter(l => l.etapa === stage.key);
      const value = stageLeads.reduce((s, l) => s + (Number(l.valorEstimado) || 0), 0);
      const barCls =
        stage.key === FIXED_STAGE_WON
          ? 'bg-emerald-600'
          : stage.key === FIXED_STAGE_LOST || stage.isLostStage
            ? 'bg-rose-500'
            : STAGE_BAR_COLORS[idx % (STAGE_BAR_COLORS.length - 1)];
      return {
        key: stage.key,
        label: stage.label,
        probability: stage.probability,
        count: stageLeads.length,
        value,
        barCls,
      };
    });

    const tempCounts: Record<CrmLeadTemperature, number> = { QUENTE: 0, MORNO: 0, FRIO: 0 };
    const originMap = new Map<CrmLeadOrigin, number>();

    for (const l of scopedLeads) {
      tempCounts[l.temperatura] = (tempCounts[l.temperatura] || 0) + 1;
      originMap.set(l.origem, (originMap.get(l.origem) || 0) + 1);
    }

    const originRows = Array.from(originMap.entries())
      .map(([origin, count]) => ({ origin, label: ORIGIN_LABELS[origin] || origin, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    const totalLeads = scopedLeads.length;
    const lostCount = scopedLeads.filter(l => l.etapa === FIXED_STAGE_LOST).length;
    const decidedCount = kanbanMetrics.closedCount + lostCount;
    const winRatePct = decidedCount > 0 ? (kanbanMetrics.closedCount / decidedCount) * 100 : 0;

    return {
      totalLeads,
      lostCount,
      winRatePct,
      stageRows,
      tempCounts,
      originRows,
    };
  }, [scopedLeads, stages, kanbanMetrics]);

  // 3. Pós-venda & Retenção Attribution
  const attribution = useMemo(
    () =>
      computeClosedLoopAttribution({
        interactions,
        orders,
        customers,
        reguasConfig,
        financialRecords,
        financialChannels,
        allowedUnitIds,
        activeUnitId,
      }),
    [interactions, orders, customers, reguasConfig, financialRecords, financialChannels, allowedUnitIds, activeUnitId]
  );

  const segmentCounts = useMemo(() => {
    const counts: Record<CrmRfmSegment, { count: number; revenue: number }> = {
      VIP: { count: 0, revenue: 0 },
      RECORRENTE: { count: 0, revenue: 0 },
      NOVO: { count: 0, revenue: 0 },
      EM_RISCO: { count: 0, revenue: 0 },
      INATIVO: { count: 0, revenue: 0 },
    };
    const scopedOrders = orders.filter(o => {
      if (activeUnitId && activeUnitId !== 'TODAS') {
        return o.unidadeOrigemId === activeUnitId || o.unidadeRetiradaId === activeUnitId;
      }
      return allowedUnitIds.includes(o.unidadeOrigemId);
    });
    for (const c of customers) {
      const stats = computeCustomerStats(c, scopedOrders, financialRecords, financialChannels);
      const seg = classifyCustomerRfm(stats, reguasConfig);
      counts[seg].count += 1;
      counts[seg].revenue += stats.totalGasto;
    }
    return counts;
  }, [customers, orders, financialRecords, financialChannels, reguasConfig, activeUnitId, allowedUnitIds]);

  const maxAttributionSales = useMemo(
    () => Math.max(1, ...attribution.rows.map(r => r.vendasGeradas)),
    [attribution.rows]
  );

  // SVG Donut geometry for Contactados breakdown
  const donutSegments = useMemo(() => {
    const total = prospeccaoStats.contactedTotal;
    const raw = [
      { key: 'CONTATADO', label: 'Contatado', count: prospeccaoStats.contatadoOnly, stroke: '#f59e0b', dot: 'bg-amber-500' },
      { key: 'RESPONDEU', label: 'Respondeu', count: prospeccaoStats.respondeu, stroke: '#059669', dot: 'bg-emerald-600' },
      { key: 'PROMOVIDO', label: 'No Funil', count: prospeccaoStats.promovido, stroke: '#9333ea', dot: 'bg-purple-600' },
      { key: 'NAO_CONTATAR', label: 'Não Contatar', count: prospeccaoStats.naoContatar, stroke: '#e11d48', dot: 'bg-rose-600' },
    ];
    const radius = 42;
    const circumference = 2 * Math.PI * radius;
    let offset = 0;
    return raw.map(seg => {
      const ratio = total > 0 ? seg.count / total : 0;
      const len = ratio * circumference;
      const item = {
        ...seg,
        pct: total > 0 ? Math.round(ratio * 100) : 0,
        dashArray: `${len} ${circumference}`,
        dashOffset: -offset,
      };
      offset += len;
      return item;
    });
  }, [prospeccaoStats]);

  const prospecFunnelBars = [
    { label: 'Base Total', count: prospeccaoStats.total, barCls: 'bg-slate-600', pctOfBase: 100 },
    { label: 'Aguardando', count: prospeccaoStats.aguardando, barCls: 'bg-blue-500', pctOfBase: pct(prospeccaoStats.aguardando, prospeccaoStats.total) },
    { label: 'Na Fila Agendada', count: prospeccaoStats.activeQueueCount || prospeccaoStats.agendados, barCls: 'bg-amber-500', pctOfBase: pct(prospeccaoStats.activeQueueCount || prospeccaoStats.agendados, prospeccaoStats.total) },
    { label: 'Contactados', count: prospeccaoStats.contactedTotal, barCls: 'bg-teal-500', pctOfBase: pct(prospeccaoStats.contactedTotal, prospeccaoStats.total) },
    { label: 'Responderam / Engajados', count: prospeccaoStats.engagedTotal, barCls: 'bg-emerald-600', pctOfBase: pct(prospeccaoStats.engagedTotal, prospeccaoStats.total) },
    { label: 'Promovidos ao Funil', count: prospeccaoStats.promovido, barCls: 'bg-purple-600', pctOfBase: pct(prospeccaoStats.promovido, prospeccaoStats.total) },
  ];

  return (
    <div className="flex-1 min-h-0 min-w-0 w-full max-w-full overflow-y-auto p-3 sm:p-5 space-y-5">
      {/* 0. Fluxo Sequencial Consolidado: 1. Prospecção -> 2. Funil -> 3. Pós-venda */}
      <section className="bg-white border border-[#e2e8f0] rounded-xl p-3.5 sm:p-4 space-y-3 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xs font-bold uppercase tracking-wide text-slate-800 flex items-center gap-1.5">
            <TrendingUp className="w-4 h-4 text-emerald-600" />
            <span>Jornada Sequencial do CRM (Prospecção → Funil → Pós-venda)</span>
          </h2>
          <span className="text-[11px] font-mono text-slate-500">
            Visão ponta a ponta do relacionamento
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 items-stretch">
          {/* Step 1: Prospecção */}
          <div className="relative rounded-xl border border-blue-200 border-t-4 border-t-blue-500 bg-blue-50/35 p-3 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <span className="w-5 h-5 rounded-full bg-blue-600 text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                  1
                </span>
                <span className="text-xs font-bold text-slate-900">Prospecção</span>
              </div>
              <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-white border border-blue-200 text-blue-800">
                {prospeccaoStats.promotionRatePct.toFixed(1)}% → Funil
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center bg-white/90 rounded-lg border border-blue-100 p-2">
              <div>
                <span className="text-[10px] text-slate-500 block">Base</span>
                <span className="text-sm font-mono font-bold text-slate-900">
                  {prospeccaoStats.total.toLocaleString('pt-BR')}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-slate-500 block">Contactados</span>
                <span className="text-sm font-mono font-bold text-teal-700">
                  {prospeccaoStats.contactedTotal.toLocaleString('pt-BR')}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-slate-500 block">No Funil</span>
                <span className="text-sm font-mono font-bold text-purple-700">
                  {prospeccaoStats.promovido.toLocaleString('pt-BR')}
                </span>
              </div>
            </div>
            <div className="hidden lg:flex absolute -right-3 top-1/2 -translate-y-1/2 z-10 w-6 h-6 rounded-full bg-white border border-slate-300 items-center justify-center shadow-xs">
              <ArrowRight className="w-3.5 h-3.5 text-slate-600" />
            </div>
          </div>

          {/* Step 2: Funil */}
          <div className="relative rounded-xl border border-purple-200 border-t-4 border-t-purple-600 bg-purple-50/35 p-3 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <span className="w-5 h-5 rounded-full bg-purple-600 text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                  2
                </span>
                <span className="text-xs font-bold text-slate-900">Funil de Vendas</span>
              </div>
              <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-white border border-purple-200 text-purple-800">
                {funnelBreakdown.winRatePct.toFixed(1)}% Fechamento
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center bg-white/90 rounded-lg border border-purple-100 p-2">
              <div>
                <span className="text-[10px] text-slate-500 block">Oportun.</span>
                <span className="text-sm font-mono font-bold text-slate-900">
                  {funnelBreakdown.totalLeads}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-slate-500 block">Negociando</span>
                <span className="text-xs font-mono font-bold text-indigo-700">
                  R$ {formatCurrencyBR(kanbanMetrics.openValue)}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-slate-500 block">Fechados ({kanbanMetrics.closedCount})</span>
                <span className="text-xs font-mono font-bold text-emerald-700">
                  R$ {formatCurrencyBR(kanbanMetrics.closedValue)}
                </span>
              </div>
            </div>
            <div className="hidden lg:flex absolute -right-3 top-1/2 -translate-y-1/2 z-10 w-6 h-6 rounded-full bg-white border border-slate-300 items-center justify-center shadow-xs">
              <ArrowRight className="w-3.5 h-3.5 text-slate-600" />
            </div>
          </div>

          {/* Step 3: Pós-venda */}
          <div className="rounded-xl border border-emerald-200 border-t-4 border-t-emerald-600 bg-emerald-50/35 p-3 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <span className="w-5 h-5 rounded-full bg-emerald-600 text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                  3
                </span>
                <span className="text-xs font-bold text-slate-900">Pós-venda &amp; Retenção</span>
              </div>
              <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-white border border-emerald-200 text-emerald-800">
                {attribution.conversaoGeralPct.toFixed(1)}% Conversão
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center bg-white/90 rounded-lg border border-emerald-100 p-2">
              <div>
                <span className="text-[10px] text-slate-500 block">Mensagens</span>
                <span className="text-sm font-mono font-bold text-slate-900">
                  {attribution.totalMensagens}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-slate-500 block">Pedidos</span>
                <span className="text-sm font-mono font-bold text-emerald-700">
                  {attribution.totalPedidos}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-slate-500 block">Vendas</span>
                <span className="text-xs font-mono font-bold text-emerald-700">
                  R$ {formatCurrencyBR(attribution.totalVendas)}
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 1. Etapa 1 — Prospecção */}
      <section className="bg-white border border-blue-200 rounded-xl p-3.5 sm:p-4 space-y-4 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-blue-100">
          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-900 flex items-center gap-2">
            <span className="w-5 h-5 rounded-full bg-blue-600 text-white text-[11px] font-bold flex items-center justify-center">
              1
            </span>
            <Send className="w-4 h-4 text-blue-600" />
            <span>Resultados de Prospecção</span>
          </h3>
          <span className="text-[11px] font-mono text-slate-500">
            {prospeccaoStats.contactedTotal.toLocaleString('pt-BR')} de{' '}
            {prospeccaoStats.total.toLocaleString('pt-BR')} abordados ({pct(prospeccaoStats.contactedTotal, prospeccaoStats.total)}%)
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Funnel Bars */}
          <div className="lg:col-span-7 space-y-2.5">
            <div className="text-[11px] font-bold text-slate-700">Funil de Prospecção</div>
            <div className="space-y-2">
              {prospecFunnelBars.map(row => (
                <div key={row.label} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-700">{row.label}</span>
                    <span className="font-mono font-bold text-slate-900">
                      {row.count.toLocaleString('pt-BR')}{' '}
                      <span className="text-[11px] font-normal text-slate-500">({row.pctOfBase}%)</span>
                    </span>
                  </div>
                  <div className="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${row.barCls}`}
                      style={{ width: `${Math.max(row.count > 0 ? 3 : 0, row.pctOfBase)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>

            {prospeccaoStats.topLotes.length > 0 && (
              <div className="pt-2 border-t border-slate-100 space-y-1.5">
                <div className="text-[11px] font-bold text-slate-700">Top Lotes Importados</div>
                <div className="space-y-1.5">
                  {prospeccaoStats.topLotes.map(lote => {
                    const ratio = pct(lote.contacted, lote.total);
                    return (
                      <div key={lote.name} className="flex items-center gap-2 text-[11px]">
                        <span className="w-36 truncate font-medium text-slate-700" title={lote.name}>
                          {lote.name}
                        </span>
                        <div className="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden">
                          <div className="h-full bg-blue-500 rounded-full" style={{ width: `${ratio}%` }} />
                        </div>
                        <span className="font-mono text-slate-600 shrink-0">
                          {lote.contacted}/{lote.total} ({ratio}%)
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Contactados Donut Chart */}
          <div className="lg:col-span-5 bg-slate-50/70 border border-slate-200 rounded-xl p-3 space-y-3">
            <div className="text-[11px] font-bold text-slate-700">
              Distribuição dos Contactados ({prospeccaoStats.contactedTotal.toLocaleString('pt-BR')})
            </div>
            <div className="flex flex-col sm:flex-row items-center gap-4">
              <div className="relative w-28 h-28 shrink-0">
                <svg viewBox="0 0 110 110" className="w-full h-full -rotate-90">
                  <circle
                    cx="55"
                    cy="55"
                    r="42"
                    fill="none"
                    stroke="#e2e8f0"
                    strokeWidth="14"
                  />
                  {prospeccaoStats.contactedTotal > 0 &&
                    donutSegments.map(
                      seg =>
                        seg.count > 0 && (
                          <circle
                            key={seg.key}
                            cx="55"
                            cy="55"
                            r="42"
                            fill="none"
                            stroke={seg.stroke}
                            strokeWidth="14"
                            strokeDasharray={seg.dashArray}
                            strokeDashoffset={seg.dashOffset}
                          />
                        )
                    )}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="text-sm font-mono font-bold text-slate-900">
                    {prospeccaoStats.contactedTotal}
                  </span>
                  <span className="text-[10px] text-slate-500">abordados</span>
                </div>
              </div>

              <div className="flex-1 w-full space-y-1.5 text-xs">
                {donutSegments.map(seg => (
                  <div key={seg.key} className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-slate-700 font-medium">
                      <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${seg.dot}`} />
                      <span>{seg.label}</span>
                    </span>
                    <span className="font-mono font-bold text-slate-900">
                      {seg.count}{' '}
                      <span className="text-[10px] font-normal text-slate-500">({seg.pct}%)</span>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Etapa 2 — Funil de Vendas */}
      <section className="bg-white border border-purple-200 rounded-xl p-3.5 sm:p-4 space-y-4 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-purple-100">
          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-900 flex items-center gap-2">
            <span className="w-5 h-5 rounded-full bg-purple-600 text-white text-[11px] font-bold flex items-center justify-center">
              2
            </span>
            <Kanban className="w-4 h-4 text-purple-600" />
            <span>Resultados do Funil de Vendas</span>
          </h3>
          <span className="text-[11px] font-mono text-slate-500">
            {funnelBreakdown.totalLeads} oportunidade(s) no recorte
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Stage-by-Stage Progressive Bars */}
          <div className="lg:col-span-7 space-y-2.5">
            <div className="text-[11px] font-bold text-slate-700">Pipeline por Estágio</div>
            <div className="space-y-2">
              {funnelBreakdown.stageRows.map(stage => {
                const share = pct(stage.count, funnelBreakdown.totalLeads);
                return (
                  <div key={stage.key} className="space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-800">
                        {stage.label}{' '}
                        <span className="text-[10px] font-mono text-slate-400">({stage.probability}%)</span>
                      </span>
                      <span className="font-mono text-slate-900">
                        <strong>{stage.count}</strong> op. •{' '}
                        <strong className="text-emerald-700">R$ {formatCurrencyBR(stage.value)}</strong>
                      </span>
                    </div>
                    <div className="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${stage.barCls}`}
                        style={{ width: `${Math.max(stage.count > 0 ? 4 : 0, share)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Financial KPIs + Temperature Stacked Bar + Origin */}
          <div className="lg:col-span-5 space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                <span className="text-[10px] font-mono uppercase text-slate-500 block">Em Negociação</span>
                <span className="text-sm font-mono font-bold text-slate-900">
                  R$ {formatCurrencyBR(kanbanMetrics.openValue)}
                </span>
              </div>
              <div className="p-2.5 rounded-xl bg-indigo-50/70 border border-indigo-200">
                <span className="text-[10px] font-mono uppercase text-indigo-700 block">Previsão Ponderada</span>
                <span className="text-sm font-mono font-bold text-indigo-900">
                  R$ {formatCurrencyBR(kanbanMetrics.weightedForecast)}
                </span>
              </div>
              <div className="p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200">
                <span className="text-[10px] font-mono uppercase text-emerald-700 block">
                  Fechados ({kanbanMetrics.closedCount})
                </span>
                <span className="text-sm font-mono font-bold text-emerald-900">
                  R$ {formatCurrencyBR(kanbanMetrics.closedValue)}
                </span>
              </div>
              <div className="p-2.5 rounded-xl bg-amber-50/70 border border-amber-200">
                <span className="text-[10px] font-mono uppercase text-amber-700 block">Sem Retorno &gt;48h</span>
                <span className="text-sm font-mono font-bold text-amber-900">
                  {kanbanMetrics.staleCount} op.
                </span>
              </div>
            </div>

            {/* Temperature Stacked Bar */}
            <div className="p-3 rounded-xl bg-slate-50/70 border border-slate-200 space-y-2">
              <div className="text-[11px] font-bold text-slate-700 flex items-center gap-1">
                <Flame className="w-3.5 h-3.5 text-rose-500" />
                <span>Temperatura das Oportunidades</span>
              </div>
              <div className="w-full h-3 rounded-full bg-slate-200 overflow-hidden flex">
                {(['QUENTE', 'MORNO', 'FRIO'] as CrmLeadTemperature[]).map(t => {
                  const share = pct(funnelBreakdown.tempCounts[t], funnelBreakdown.totalLeads);
                  if (share === 0) return null;
                  return (
                    <div
                      key={t}
                      className={`h-full ${TEMP_LABELS[t].barCls}`}
                      style={{ width: `${share}%` }}
                      title={`${TEMP_LABELS[t].label}: ${funnelBreakdown.tempCounts[t]} (${share}%)`}
                    />
                  );
                })}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                {(['QUENTE', 'MORNO', 'FRIO'] as CrmLeadTemperature[]).map(t => (
                  <span key={t} className={`px-2 py-0.5 rounded-full font-bold ${TEMP_LABELS[t].pillCls}`}>
                    {TEMP_LABELS[t].label}: {funnelBreakdown.tempCounts[t]}
                  </span>
                ))}
              </div>
            </div>

            {funnelBreakdown.originRows.length > 0 && (
              <div className="p-3 rounded-xl bg-slate-50/70 border border-slate-200 space-y-1.5">
                <div className="text-[11px] font-bold text-slate-700">Origem das Oportunidades</div>
                {funnelBreakdown.originRows.map(orig => {
                  const share = pct(orig.count, funnelBreakdown.totalLeads);
                  return (
                    <div key={orig.origin} className="flex items-center gap-2 text-[11px]">
                      <span className="w-28 truncate text-slate-700 font-medium">{orig.label}</span>
                      <div className="flex-1 h-2 rounded-full bg-slate-200 overflow-hidden">
                        <div className="h-full bg-purple-500 rounded-full" style={{ width: `${share}%` }} />
                      </div>
                      <span className="font-mono text-slate-700 shrink-0">
                        {orig.count} ({share}%)
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 3. Etapa 3 — Pós-venda & Retenção */}
      <section className="bg-white border border-emerald-200 rounded-xl p-3.5 sm:p-4 space-y-4 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-emerald-100">
          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-900 flex items-center gap-2">
            <span className="w-5 h-5 rounded-full bg-emerald-600 text-white text-[11px] font-bold flex items-center justify-center">
              3
            </span>
            <Award className="w-4 h-4 text-emerald-600" />
            <span>Resultados de Pós-venda &amp; Retenção</span>
          </h3>
          <span className="text-[11px] font-mono text-slate-500">
            Janela de atribuição: {reguasConfig.attributionWindowDays} dias
          </span>
        </div>

        {/* Compact KPI Strip */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
          <div className="p-3 bg-slate-50/70 border border-slate-200 rounded-xl">
            <span className="text-[10px] font-mono uppercase text-slate-500 flex items-center gap-1">
              <MessageSquare className="w-3 h-3 text-blue-600" />
              Mensagens Enviadas
            </span>
            <div className="text-lg font-mono font-bold text-slate-900 mt-1">
              {attribution.totalMensagens}
            </div>
          </div>

          <div className="p-3 bg-slate-50/70 border border-slate-200 rounded-xl">
            <span className="text-[10px] font-mono uppercase text-slate-500 flex items-center gap-1">
              <ShoppingBag className="w-3 h-3 text-emerald-600" />
              Pedidos Gerados
            </span>
            <div className="text-lg font-mono font-bold text-emerald-700 mt-1">
              {attribution.totalPedidos}
            </div>
          </div>

          <div className="p-3 bg-slate-50/70 border border-slate-200 rounded-xl">
            <span className="text-[10px] font-mono uppercase text-slate-500 flex items-center gap-1">
              <TrendingUp className="w-3 h-3 text-brand-600" />
              Conversão ({reguasConfig.attributionWindowDays}d)
            </span>
            <div className="text-lg font-mono font-bold text-slate-900 mt-1">
              {attribution.conversaoGeralPct.toFixed(1)}%
            </div>
          </div>

          <div className="p-3 bg-slate-50/70 border border-slate-200 rounded-xl">
            <span className="text-[10px] font-mono uppercase text-slate-500 flex items-center gap-1">
              <Sparkles className="w-3 h-3 text-purple-600" />
              Vendas Geradas
            </span>
            <div className="flex items-baseline justify-between gap-2 mt-1">
              <span className="text-lg font-mono font-bold text-brand-700">
                R$ {formatCurrencyBR(attribution.totalVendas)}
              </span>
              {attribution.avaliacaoMediaGeral !== null && (
                <span className="inline-flex items-center gap-0.5 text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800">
                  <Star className="w-2.5 h-2.5" />
                  {attribution.avaliacaoMediaGeral}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Attribution by Playbook (Visual Bars + Table) */}
        <div className="border border-[#e2e8f0] rounded-xl overflow-hidden">
          <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-bold text-slate-900">
              Desempenho por Regra / Campanha
            </h4>
            <span className="text-[10px] font-mono text-slate-500">
              Exclui pedidos cancelados e cortesias puras
            </span>
          </div>
          {attribution.rows.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">
              Nenhum disparo ou pedido com Código da Campanha registrado neste recorte ainda.
            </div>
          ) : (
            <div className="overflow-x-auto max-w-full">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-emerald-50 border-b border-emerald-200 text-[10px] font-mono uppercase text-emerald-950">
                  <tr>
                    <th className="py-2 px-3 font-bold">Regra / Campanha</th>
                    <th className="py-2 px-3 font-bold text-center">Mensagens</th>
                    <th className="py-2 px-3 font-bold text-center">Pedidos</th>
                    <th className="py-2 px-3 font-bold text-center">Conversão</th>
                    <th className="py-2 px-3 font-bold text-right">Vendas Geradas</th>
                    <th className="py-2 px-3 font-bold text-center">Avaliação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {attribution.rows.map(row => {
                    const barPct = Math.round((row.vendasGeradas / maxAttributionSales) * 100);
                    return (
                      <tr key={row.campanhaCodigo} className="hover:bg-slate-50/70">
                        <td className="py-2 px-3 min-w-[200px]">
                          <div className="font-bold text-slate-900">{row.nome}</div>
                          <div className="text-[10px] font-mono text-slate-500">{row.campanhaCodigo}</div>
                          <div className="w-full h-1.5 rounded-full bg-slate-100 mt-1 overflow-hidden">
                            <div
                              className="h-full bg-emerald-500 rounded-full"
                              style={{ width: `${Math.max(row.vendasGeradas > 0 ? 4 : 0, barPct)}%` }}
                            />
                          </div>
                        </td>
                        <td className="py-2 px-3 text-center font-mono">{row.mensagens}</td>
                        <td className="py-2 px-3 text-center font-mono font-bold text-emerald-700">
                          {row.pedidosGerados}
                        </td>
                        <td className="py-2 px-3 text-center font-mono">{row.conversaoPct.toFixed(1)}%</td>
                        <td className="py-2 px-3 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                          R$ {formatCurrencyBR(row.vendasGeradas)}
                        </td>
                        <td className="py-2 px-3 text-center font-mono">
                          {row.avaliacaoMedia !== null ? `★ ${row.avaliacaoMedia}` : '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Retention / VIP Segments Summary with Proportional Stacked Bar */}
        <div className="space-y-2.5 pt-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
              <Users className="w-4 h-4 text-purple-600" />
              <span>
                Retenção da Base (VIP a partir de {reguasConfig.vipMinOrders} pedidos ou R${' '}
                {formatCurrencyBR(reguasConfig.vipMinRevenue)})
              </span>
            </h4>
            <span className="text-[11px] font-mono text-slate-500">
              {customers.length} clientes na base
            </span>
          </div>

          <div className="w-full h-3 rounded-full bg-slate-100 overflow-hidden flex">
            {(Object.keys(SEGMENT_LABELS) as CrmRfmSegment[]).map(seg => {
              const share = pct(segmentCounts[seg].count, customers.length);
              if (share === 0) return null;
              return (
                <div
                  key={seg}
                  className={`h-full ${SEGMENT_LABELS[seg].barCls}`}
                  style={{ width: `${share}%` }}
                  title={`${SEGMENT_LABELS[seg].label}: ${segmentCounts[seg].count} (${share}%)`}
                />
              );
            })}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
            {(Object.keys(SEGMENT_LABELS) as CrmRfmSegment[]).map(seg => {
              const share = pct(segmentCounts[seg].count, customers.length);
              return (
                <div key={seg} className={`p-2.5 rounded-xl border ${SEGMENT_LABELS[seg].cls}`}>
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[10px] font-bold uppercase">{SEGMENT_LABELS[seg].label}</span>
                    <span className="text-[10px] font-mono opacity-80">{share}%</span>
                  </div>
                  <div className="text-sm font-mono font-bold mt-0.5">
                    {segmentCounts[seg].count} clientes
                  </div>
                  <span className="text-[10px] font-mono opacity-85">
                    R$ {formatCurrencyBR(segmentCounts[seg].revenue)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* WhatsApp Channel Mode Card */}
      <div className="bg-white border border-[#e2e8f0] rounded-xl p-4 space-y-3 shadow-2xs">
        {whatsappConfig.transportMode === 'CLOUD_API' ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <h3 className="text-xs font-bold text-slate-900">
                  Canal WhatsApp: API Oficial Meta Ativa
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-mono font-bold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                  API Oficial Ativa •{' '}
                  {units
                    .filter(u => Boolean(whatsappConfig.unitPhoneNumberIds?.[u.id]))
                    .map(u => u.nome)
                    .join(' & ') || 'Número Padrão'}
                </span>
                {onOpenWhatsAppConfig && (
                  <button
                    type="button"
                    onClick={onOpenWhatsAppConfig}
                    className="text-[11px] font-semibold text-brand-700 hover:underline cursor-pointer"
                  >
                    Configurar Canal
                  </button>
                )}
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
                <div className="text-[10px] font-mono uppercase text-slate-500">
                  Conversas 24h (Grátis)
                </div>
                <div className="text-sm font-mono font-bold text-slate-900 mt-0.5">
                  {whatsappMetrics.activeWindow24hCount}
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
                <div className="text-[10px] font-mono uppercase text-slate-500">
                  Entregues / Lidas
                </div>
                <div className="text-sm font-mono font-bold text-emerald-700 mt-0.5">
                  {pct(whatsappMetrics.deliveredCount, whatsappMetrics.sentOutboundCount)}% /{' '}
                  {pct(whatsappMetrics.readCount, whatsappMetrics.sentOutboundCount)}%
                </div>
                <div className="text-[10px] text-slate-500">
                  {whatsappMetrics.coexistenceEchoCount} ecos via celular
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
                <div className="text-[10px] font-mono uppercase text-slate-500">
                  Teto MARKETING (Mês)
                </div>
                <div className="text-sm font-mono font-bold text-slate-900 mt-0.5">
                  {whatsappMetrics.monthlyMarketingUsed} / {whatsappConfig.monthlyMarketingLimit}
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
                <div className="text-[10px] font-mono uppercase text-slate-500">
                  Opt-outs LGPD
                </div>
                <div className="text-sm font-mono font-bold text-rose-700 mt-0.5">
                  {whatsappMetrics.optOutCount}
                </div>
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <h3 className="text-xs font-bold text-slate-900">
                  Canal WhatsApp: Modo Manual Ativo (Custo R$ 0,00/mês)
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-mono font-bold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                  Modo Manual Ativo
                </span>
                {onOpenWhatsAppConfig && (
                  <button
                    type="button"
                    onClick={onOpenWhatsAppConfig}
                    className="text-[11px] font-semibold text-brand-700 hover:underline cursor-pointer"
                  >
                    Configurar Canal
                  </button>
                )}
              </div>
            </div>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              Os envios usam o WhatsApp Web/App oficial com links rastreados e registro automático no histórico do CRM. Quando desejar automação completa (<strong>API Oficial Meta + Coexistência</strong>), ative o modo API Oficial em <strong>Configurar CRM → Canal WhatsApp</strong>.
            </p>
          </>
        )}
      </div>
    </div>
  );
};
