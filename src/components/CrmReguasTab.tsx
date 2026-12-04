import React, { useMemo, useState } from 'react';
import {
  CrmInteraction,
  CrmReguasConfig,
  Customer,
  FinancialPaymentChannel,
  Order,
  OrderFinancialRecord,
  Product,
  StoreUnit,
  UserProfile,
} from '../types';
import {
  PlaybookQueueItem,
  buildPlaybookQueue,
} from '../utils/crmEngine';
import {
  buildTrackedCardapioUrl,
  dispatchCrmMessage,
  renderCrmTemplate,
} from '../services/crmWhatsAppAdapter';
import { formatCurrencyBR } from './CurrencyInput';
import { SearchInput } from './SearchInput';
import {
  Ban,
  CheckCircle2,
  Clock,
  ExternalLink,
  MessageCircle,
  Send,
  Star,
  UserCheck,
  X,
} from 'lucide-react';

interface CrmReguasTabProps {
  customers: Customer[];
  orders: Order[];
  products: Product[];
  units: StoreUnit[];
  interactions: CrmInteraction[];
  reguasConfig: CrmReguasConfig;
  financialRecords: OrderFinancialRecord[];
  financialChannels: FinancialPaymentChannel[];
  userProfile: UserProfile;
  viewMode: 'CARDS' | 'TABLE';
  onSaveCustomer: (customer: Customer) => void;
  onSaveInteraction: (interaction: CrmInteraction) => Promise<CrmInteraction | void> | CrmInteraction | void;
}

const SEGMENT_BADGES = {
  VIP: 'bg-purple-100 text-purple-800 border-purple-200',
  RECORRENTE: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  NOVO: 'bg-blue-100 text-blue-800 border-blue-200',
  EM_RISCO: 'bg-amber-100 text-amber-800 border-amber-200',
  INATIVO: 'bg-slate-100 text-slate-700 border-slate-200',
} as const;

export const CrmReguasTab: React.FC<CrmReguasTabProps> = ({
  customers,
  orders,
  products,
  units,
  interactions,
  reguasConfig,
  financialRecords,
  financialChannels,
  userProfile,
  viewMode,
  onSaveCustomer,
  onSaveInteraction,
}) => {
  const [filterMode, setFilterMode] = useState<string>('FILA_DIA');
  const [searchTerm, setSearchTerm] = useState('');
  const [activeSendItem, setActiveSendItem] = useState<PlaybookQueueItem | null>(null);
  const [draftMessage, setDraftMessage] = useState('');
  const [csatNota, setCsatNota] = useState<number | null>(null);

  const productNameById = useMemo(
    () => new Map(products.map(p => [p.id, p.descricao])),
    [products]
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
      }),
    [customers, orders, interactions, reguasConfig, financialRecords, financialChannels, productNameById]
  );

  const activePlaybooks = useMemo(
    () => reguasConfig.playbooks.filter(p => p.active),
    [reguasConfig.playbooks]
  );

  const filteredQueue = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return queue.filter(item => {
      if (filterMode === 'FILA_DIA' && item.eligibility !== 'READY') return false;
      if (filterMode === 'AGUARDANDO_ACEITE' && item.eligibility !== 'AWAITING_CONSENT') return false;
      if (filterMode === 'PAUSA' && item.eligibility !== 'COOLDOWN') return false;
      if (
        filterMode !== 'TODAS' &&
        filterMode !== 'FILA_DIA' &&
        filterMode !== 'AGUARDANDO_ACEITE' &&
        filterMode !== 'PAUSA'
      ) {
        if (item.playbook.id !== filterMode) return false;
      }
      if (q) {
        const hay = `${item.customer.nome} ${item.customer.telefone} ${item.playbook.nome}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [queue, filterMode, searchTerm]);

  const counts = useMemo(() => ({
    ready: queue.filter(i => i.eligibility === 'READY').length,
    awaiting: queue.filter(i => i.eligibility === 'AWAITING_CONSENT').length,
    cooldown: queue.filter(i => i.eligibility === 'COOLDOWN').length,
  }), [queue]);

  const openCampaignModal = (item: PlaybookQueueItem) => {
    const unitName =
      units.find(u => u.id === item.stats.ultimoPedidoUnidadeId)?.nome ||
      units[0]?.nome ||
      'Beju Caramelos';
    const linkCardapio = buildTrackedCardapioUrl(
      item.playbook.campanhaCodigo,
      item.stats.ultimoPedidoUnidadeId
    );
    const rendered = renderCrmTemplate(item.playbook.template, {
      cliente: item.customer.nome,
      ultimoProduto: item.stats.ultimoProduto,
      totalGasto: item.stats.totalGasto,
      qtdPedidos: item.stats.ordersCount,
      linkCardapio,
      unidade: unitName,
      dataEspecial: item.specialDateLabel,
    });
    setDraftMessage(rendered);
    setCsatNota(null);
    setActiveSendItem(item);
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

  const handleSendAndLog = async () => {
    if (!activeSendItem) return;
    const item = activeSendItem;
    dispatchCrmMessage({
      phone: item.customer.telefone,
      message: draftMessage,
    });
    const nowIso = new Date().toISOString();
    await onSaveInteraction({
      id: `crm-int-${Date.now()}`,
      clienteId: item.customer.id,
      tipo: item.playbook.triggerType === 'POS_ENTREGA' ? 'POS_ENTREGA' : 'CAMPANHA',
      canal: 'WHATSAPP',
      campanhaCodigo: item.playbook.campanhaCodigo,
      mensagemResumo: draftMessage.slice(0, 180),
      csatNota: csatNota ?? undefined,
      operadorNome: userProfile.nome,
      createdAt: nowIso,
    });
    onSaveCustomer({
      ...item.customer,
      ultimoContatoCrmEm: nowIso,
    });
    setActiveSendItem(null);
  };

  return (
    <div className="flex-1 min-h-0 min-w-0 flex flex-col overflow-hidden">
      {/* Filter Chips + Search */}
      <div className="px-3 py-2.5 sm:px-6 bg-white/80 border-b border-[#e2e8f0] flex flex-col md:flex-row md:items-center justify-between gap-2 shrink-0">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={() => setFilterMode('FILA_DIA')}
            className={`px-2.5 py-1 rounded-full text-[11px] font-bold border cursor-pointer transition-colors ${
              filterMode === 'FILA_DIA'
                ? 'bg-brand-600 text-white border-brand-600'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            Fila do Dia ({counts.ready})
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('AGUARDANDO_ACEITE')}
            className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border cursor-pointer transition-colors ${
              filterMode === 'AGUARDANDO_ACEITE'
                ? 'bg-amber-600 text-white border-amber-600'
                : 'bg-white text-amber-800 border-amber-300 hover:bg-amber-50'
            }`}
          >
            Aguardando aceite ({counts.awaiting})
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('PAUSA')}
            className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border cursor-pointer transition-colors ${
              filterMode === 'PAUSA'
                ? 'bg-slate-800 text-white border-slate-800'
                : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
            }`}
          >
            Em Carência ({counts.cooldown})
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('TODAS')}
            className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border cursor-pointer transition-colors ${
              filterMode === 'TODAS'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
            }`}
          >
            Todas ({queue.length})
          </button>
          {activePlaybooks.map(pb => (
            <button
              key={pb.id}
              type="button"
              onClick={() => setFilterMode(pb.id)}
              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border cursor-pointer transition-colors ${
                filterMode === pb.id
                  ? 'bg-emerald-700 text-white border-emerald-700'
                  : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
              }`}
            >
              {pb.nome}
            </button>
          ))}
        </div>
        <div className="w-full md:max-w-xs">
          <SearchInput
            value={searchTerm}
            onChange={setSearchTerm}
            placeholder="Buscar cliente ou régua..."
          />
        </div>
      </div>

      {/* Queue List */}
      <div className="flex-1 min-h-0 min-w-0 overflow-y-auto p-3 sm:p-5">
        {filteredQueue.length === 0 ? (
          <div className="py-12 text-center bg-white border border-[#e2e8f0] rounded-xl text-slate-400">
            <CheckCircle2 className="w-8 h-8 mx-auto mb-2 text-emerald-400" />
            <p className="text-xs font-medium text-slate-600">
              Nenhuma pendência nesta seleção.
            </p>
          </div>
        ) : viewMode === 'CARDS' ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {filteredQueue.map(item => (
              <div
                key={item.id}
                className="w-full max-w-full min-w-0 overflow-hidden bg-white border border-[#e2e8f0] rounded-xl p-3.5 space-y-2.5 shadow-2xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h4 className="text-xs font-bold text-slate-900 truncate">{item.customer.nome}</h4>
                    <p className="text-[11px] font-mono text-slate-500">{item.customer.telefone}</p>
                  </div>
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border shrink-0 ${SEGMENT_BADGES[item.segment]}`}>
                    {item.segment === 'EM_RISCO' ? 'Em Risco' : item.segment}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                  <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold">
                    {item.playbook.nome}
                  </span>
                  <span className="text-slate-600">{item.reasonDetail}</span>
                </div>

                <div className="flex items-center justify-between text-[11px] font-mono text-slate-600 bg-slate-50 rounded-lg px-2.5 py-1.5">
                  <span>{item.stats.ordersCount} pedido(s)</span>
                  <span className="font-bold text-slate-900">
                    Total Gasto: R$ {formatCurrencyBR(item.stats.totalGasto)}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1 border-t border-slate-100">
                  {item.eligibility === 'AWAITING_CONSENT' ? (
                    <button
                      type="button"
                      onClick={() => void handleRegisterConsent(item.customer)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 text-[11px] font-bold cursor-pointer"
                    >
                      <UserCheck className="w-3.5 h-3.5" />
                      <span>Registrar Aceite</span>
                    </button>
                  ) : item.eligibility === 'COOLDOWN' ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500">
                      <Clock className="w-3.5 h-3.5" />
                      Em pausa ({item.cooldownDaysRemaining}d)
                    </span>
                  ) : item.eligibility === 'OPTED_OUT' ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-600">
                      <Ban className="w-3.5 h-3.5" />
                      Não Enviar Campanhas
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => openCampaignModal(item)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-[11px] font-bold cursor-pointer"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>Enviar WhatsApp</span>
                    </button>
                  )}

                  {item.eligibility !== 'OPTED_OUT' && (
                    <button
                      type="button"
                      onClick={() => void handleRegisterOptOut(item.customer)}
                      title="Marcar Não Enviar Campanhas"
                      className="text-[10px] font-semibold text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      Não Enviar
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="bg-white border border-[#e2e8f0] rounded-xl overflow-x-auto max-w-full shadow-2xs">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-emerald-50 border-b border-emerald-200 text-[10px] font-mono uppercase text-emerald-950">
                <tr>
                  <th className="py-2.5 px-3 font-bold">Cliente</th>
                  <th className="py-2.5 px-3 font-bold">Régua &amp; Motivo</th>
                  <th className="py-2.5 px-3 font-bold text-center">Perfil</th>
                  <th className="py-2.5 px-3 font-bold text-right">Total Gasto</th>
                  <th className="py-2.5 px-3 font-bold text-center">Situação</th>
                  <th className="py-2.5 px-3 font-bold text-right">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredQueue.map(item => (
                  <tr key={item.id} className="hover:bg-slate-50/70">
                    <td className="py-2 px-3">
                      <div className="font-bold text-slate-900">{item.customer.nome}</div>
                      <div className="text-[11px] font-mono text-slate-500">{item.customer.telefone}</div>
                    </td>
                    <td className="py-2 px-3">
                      <div className="font-semibold text-emerald-800">{item.playbook.nome}</div>
                      <div className="text-[11px] text-slate-500">{item.reasonDetail}</div>
                    </td>
                    <td className="py-2 px-3 text-center">
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${SEGMENT_BADGES[item.segment]}`}>
                        {item.segment === 'EM_RISCO' ? 'Em Risco' : item.segment}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                      R$ {formatCurrencyBR(item.stats.totalGasto)}
                    </td>
                    <td className="py-2 px-3 text-center">
                      {item.eligibility === 'READY' && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                          Pronto
                        </span>
                      )}
                      {item.eligibility === 'AWAITING_CONSENT' && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                          Aguardando aceite
                        </span>
                      )}
                      {item.eligibility === 'COOLDOWN' && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                          Pausa {item.cooldownDaysRemaining}d
                        </span>
                      )}
                      {item.eligibility === 'OPTED_OUT' && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-700">
                          Não Enviar
                        </span>
                      )}
                    </td>
                    <td className="py-2 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {item.eligibility === 'READY' && (
                          <button
                            type="button"
                            onClick={() => openCampaignModal(item)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-[11px] font-bold cursor-pointer"
                          >
                            <MessageCircle className="w-3 h-3" />
                            <span>Enviar</span>
                          </button>
                        )}
                        {item.eligibility === 'AWAITING_CONSENT' && (
                          <button
                            type="button"
                            onClick={() => void handleRegisterConsent(item.customer)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 text-[11px] font-bold cursor-pointer"
                          >
                            <UserCheck className="w-3 h-3" />
                            <span>Aceite</span>
                          </button>
                        )}
                        {item.eligibility !== 'OPTED_OUT' && (
                          <button
                            type="button"
                            onClick={() => void handleRegisterOptOut(item.customer)}
                            title="Não Enviar Campanhas"
                            aria-label="Não Enviar Campanhas"
                            className="p-1 text-slate-400 hover:text-rose-600 rounded cursor-pointer"
                          >
                            <Ban className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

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

              <div className="p-2.5 rounded-lg bg-emerald-50/70 border border-emerald-200 text-[11px] space-y-1">
                <span className="font-mono font-bold text-emerald-900 flex items-center gap-1">
                  <ExternalLink className="w-3 h-3" />
                  Link Rastreado da Campanha:
                </span>
                <p className="font-mono text-[10px] text-emerald-800 break-all">
                  {buildTrackedCardapioUrl(
                    activeSendItem.playbook.campanhaCodigo,
                    activeSendItem.stats.ultimoPedidoUnidadeId
                  )}
                </p>
              </div>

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
            </div>

            <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setActiveSendItem(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => void handleSendAndLog()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Enviar no WhatsApp e Registrar</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
