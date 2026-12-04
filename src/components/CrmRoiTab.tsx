import React, { useMemo } from 'react';
import {
  CrmInteraction,
  CrmReguasConfig,
  CrmRfmSegment,
  Customer,
  FinancialPaymentChannel,
  Order,
  OrderFinancialRecord,
  StoreUnit,
  UserProfile,
} from '../types';
import {
  classifyCustomerRfm,
  computeClosedLoopAttribution,
  computeCustomerStats,
} from '../utils/crmEngine';
import { formatCurrencyBR } from './CurrencyInput';
import {
  Award,
  CheckCircle2,
  MessageSquare,
  ShoppingBag,
  Sparkles,
  Star,
  TrendingUp,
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
}

const SEGMENT_LABELS: Record<CrmRfmSegment, { label: string; cls: string }> = {
  VIP: { label: 'VIP', cls: 'bg-purple-50 border-purple-200 text-purple-900' },
  RECORRENTE: { label: 'Recorrente', cls: 'bg-emerald-50 border-emerald-200 text-emerald-900' },
  NOVO: { label: 'Novo', cls: 'bg-blue-50 border-blue-200 text-blue-900' },
  EM_RISCO: { label: 'Em Risco (30d+)', cls: 'bg-amber-50 border-amber-200 text-amber-900' },
  INATIVO: { label: 'Inativo (60d+)', cls: 'bg-slate-50 border-slate-200 text-slate-700' },
};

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
}) => {
  const allowedUnitIds = useMemo(() => {
    if (userProfile.role === 'ADMIN') return units.map(u => u.id);
    if (Array.isArray(userProfile.unidadesPermitidas) && userProfile.unidadesPermitidas.length > 0) {
      return userProfile.unidadesPermitidas;
    }
    return units.map(u => u.id);
  }, [userProfile, units]);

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

  return (
    <div className="flex-1 min-h-0 min-w-0 overflow-y-auto p-3 sm:p-6 space-y-5">
      {/* Compact KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
        <div className="p-3 bg-white border border-[#e2e8f0] rounded-xl shadow-2xs">
          <span className="text-[10px] font-mono uppercase text-slate-500 flex items-center gap-1">
            <MessageSquare className="w-3 h-3 text-blue-600" />
            Mensagens Enviadas
          </span>
          <div className="text-lg font-mono font-bold text-slate-900 mt-1">
            {attribution.totalMensagens}
          </div>
        </div>

        <div className="p-3 bg-white border border-[#e2e8f0] rounded-xl shadow-2xs">
          <span className="text-[10px] font-mono uppercase text-slate-500 flex items-center gap-1">
            <ShoppingBag className="w-3 h-3 text-emerald-600" />
            Pedidos Gerados
          </span>
          <div className="text-lg font-mono font-bold text-emerald-700 mt-1">
            {attribution.totalPedidos}
          </div>
        </div>

        <div className="p-3 bg-white border border-[#e2e8f0] rounded-xl shadow-2xs">
          <span className="text-[10px] font-mono uppercase text-slate-500 flex items-center gap-1">
            <TrendingUp className="w-3 h-3 text-brand-600" />
            Conversão ({reguasConfig.attributionWindowDays}d)
          </span>
          <div className="text-lg font-mono font-bold text-slate-900 mt-1">
            {attribution.conversaoGeralPct.toFixed(1)}%
          </div>
        </div>

        <div className="p-3 bg-white border border-[#e2e8f0] rounded-xl shadow-2xs">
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

      {/* Attribution by Playbook */}
      <div className="bg-white border border-[#e2e8f0] rounded-xl overflow-hidden shadow-2xs">
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-bold text-slate-900">
            Resultados por Régua / Campanha (Código da Campanha + Janela de {reguasConfig.attributionWindowDays} dias)
          </h3>
          <span className="text-[10px] font-mono text-slate-500">
            Exclui pedidos cancelados e cortesias puras
          </span>
        </div>
        {attribution.rows.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-400">
            Nenhum disparo ou pedido com Código da Campanha registrado neste recorte ainda.
          </div>
        ) : (
          <div className="overflow-x-auto max-w-full">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-emerald-50 border-b border-emerald-200 text-[10px] font-mono uppercase text-emerald-950">
                <tr>
                  <th className="py-2 px-3 font-bold">Régua / Campanha</th>
                  <th className="py-2 px-3 font-bold text-center">Mensagens</th>
                  <th className="py-2 px-3 font-bold text-center">Pedidos</th>
                  <th className="py-2 px-3 font-bold text-center">Conversão</th>
                  <th className="py-2 px-3 font-bold text-right">Vendas Geradas</th>
                  <th className="py-2 px-3 font-bold text-center">Avaliação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {attribution.rows.map(row => (
                  <tr key={row.campanhaCodigo} className="hover:bg-slate-50/70">
                    <td className="py-2 px-3">
                      <div className="font-bold text-slate-900">{row.nome}</div>
                      <div className="text-[10px] font-mono text-slate-500">{row.campanhaCodigo}</div>
                    </td>
                    <td className="py-2 px-3 text-center font-mono">{row.mensagens}</td>
                    <td className="py-2 px-3 text-center font-mono font-bold text-emerald-700">{row.pedidosGerados}</td>
                    <td className="py-2 px-3 text-center font-mono">{row.conversaoPct.toFixed(1)}%</td>
                    <td className="py-2 px-3 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                      R$ {formatCurrencyBR(row.vendasGeradas)}
                    </td>
                    <td className="py-2 px-3 text-center font-mono">
                      {row.avaliacaoMedia !== null ? `★ ${row.avaliacaoMedia}` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Retention / VIP Segments Summary */}
      <div className="bg-white border border-[#e2e8f0] rounded-xl p-4 space-y-3 shadow-2xs">
        <h3 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
          <Award className="w-4 h-4 text-purple-600" />
          <span>Retenção da Base (VIP a partir de {reguasConfig.vipMinOrders} pedidos ou R$ {formatCurrencyBR(reguasConfig.vipMinRevenue)})</span>
        </h3>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
          {(Object.keys(SEGMENT_LABELS) as CrmRfmSegment[]).map(seg => (
            <div key={seg} className={`p-2.5 rounded-xl border ${SEGMENT_LABELS[seg].cls}`}>
              <span className="text-[10px] font-bold uppercase block">{SEGMENT_LABELS[seg].label}</span>
              <div className="text-sm font-mono font-bold mt-0.5">{segmentCounts[seg].count} clientes</div>
              <span className="text-[10px] font-mono opacity-85">
                R$ {formatCurrencyBR(segmentCounts[seg].revenue)}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* WhatsApp Channel Mode Card */}
      <div className="bg-white border border-[#e2e8f0] rounded-xl p-4 space-y-2.5 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <h3 className="text-xs font-bold text-slate-900">
              Canal WhatsApp: Modo Manual Ativo (Custo R$ 0,00/mês)
            </h3>
          </div>
          <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
            Opção 2 Ativa
          </span>
        </div>
        <p className="text-[11px] text-slate-600 leading-relaxed">
          Os envios usam o WhatsApp Web/App oficial com links rastreados e registro automático no histórico do CRM. Quando desejar automação completa (<strong>API Oficial Meta + Coexistência</strong>), a estrutura de banco já está pronta — basta verificar o CNPJ na Meta, conectar o número em Coexistência e ativar as Edge Functions de webhook e envio.
        </p>
      </div>
    </div>
  );
};
