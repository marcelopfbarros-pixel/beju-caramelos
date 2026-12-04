import React, { useMemo, useState, useEffect } from 'react';
import {
  CrmInteraction,
  CrmLead,
  CrmLeadOrigin,
  CrmLeadTemperature,
  CrmStageConfig,
  Customer,
  StoreUnit,
  UserProfile,
} from '../types';
import {
  FIXED_STAGE_LOST,
  FIXED_STAGE_NEW,
  FIXED_STAGE_WON,
  computeKanbanMetrics,
  normalizePhoneKey,
} from '../utils/crmEngine';
import { canDeleteCrmRecords } from '../utils/permissions';
import { dispatchCrmMessage } from '../services/crmWhatsAppAdapter';
import { formatPhoneBR } from '../utils/phoneFormat';
import { CurrencyInput, formatCurrencyBR } from './CurrencyInput';
import { SearchInput } from './SearchInput';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Calendar,
  ChevronDown,
  Flame,
  MessageCircle,
  Plus,
  ShoppingBag,
  Snowflake,
  Thermometer,
  Trash2,
  X,
} from 'lucide-react';

interface CrmKanbanTabProps {
  leads: CrmLead[];
  stages: CrmStageConfig[];
  units: StoreUnit[];
  customers: Customer[];
  userProfile: UserProfile;
  activeUnitId: string;
  createSignal?: number;
  onSaveLead: (lead: CrmLead) => Promise<CrmLead | void> | CrmLead | void;
  onDeleteLead: (leadId: string) => Promise<void> | void;
  onSaveInteraction: (interaction: CrmInteraction) => Promise<CrmInteraction | void> | CrmInteraction | void;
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

export const CrmKanbanTab: React.FC<CrmKanbanTabProps> = ({
  leads,
  stages,
  units,
  customers,
  userProfile,
  activeUnitId,
  createSignal = 0,
  onSaveLead,
  onDeleteLead,
  onSaveInteraction,
  onConvertLeadToOrder,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [tempFilter, setTempFilter] = useState<'TODOS' | CrmLeadTemperature>('TODOS');
  const [onlyStale, setOnlyStale] = useState(false);
  const [showLost, setShowLost] = useState(false);
  const [draggedLeadId, setDraggedLeadId] = useState<string | null>(null);
  const [isLeadModalOpen, setIsLeadModalOpen] = useState(false);
  const [editingLead, setEditingLead] = useState<Partial<CrmLead> | null>(null);

  const allowedUnitIds = useMemo(() => {
    if (userProfile.role === 'ADMIN') return units.map(u => u.id);
    if (Array.isArray(userProfile.unidadesPermitidas) && userProfile.unidadesPermitidas.length > 0) {
      return userProfile.unidadesPermitidas;
    }
    return units.map(u => u.id);
  }, [userProfile, units]);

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
    const q = searchTerm.trim().toLowerCase();
    const STALE_MS = 48 * 60 * 60 * 1000;
    const now = Date.now();
    return scopedLeads.filter(l => {
      if (!showLost && l.etapa === FIXED_STAGE_LOST) return false;
      if (tempFilter !== 'TODOS' && l.temperatura !== tempFilter) return false;
      if (onlyStale) {
        const isClosed = l.etapa === FIXED_STAGE_WON || l.etapa === FIXED_STAGE_LOST;
        const lastTs = new Date(l.ultimoContatoEm || l.createdAt).getTime();
        if (isClosed || Number.isNaN(lastTs) || now - lastTs <= STALE_MS) return false;
      }
      if (q) {
        const hay = `${l.titulo} ${l.clienteNome} ${l.clienteTelefone} ${l.observacoes || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [scopedLeads, showLost, tempFilter, onlyStale, searchTerm]);

  const openNewLead = () => {
    const defaultUnitId =
      activeUnitId && activeUnitId !== 'TODAS'
        ? activeUnitId
        : userProfile.unidadePadraoId || selectableUnits[0]?.id || units[0]?.id || '';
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

  useEffect(() => {
    if (createSignal > 0) {
      openNewLead();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [createSignal]);

  const openEditLead = (lead: CrmLead) => {
    setEditingLead({ ...lead });
    setIsLeadModalOpen(true);
  };

  const handleMoveStage = async (lead: CrmLead, direction: -1 | 1) => {
    const idx = activeColumns.findIndex(c => c.key === lead.etapa);
    if (idx < 0) return;
    const target = activeColumns[idx + direction];
    if (!target) return;
    await onSaveLead({
      ...lead,
      etapa: target.key,
      ultimoContatoEm: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
  };

  const handleDropOnStage = async (stageKey: string) => {
    if (!draggedLeadId) return;
    const lead = scopedLeads.find(l => l.id === draggedLeadId);
    setDraggedLeadId(null);
    if (!lead || lead.etapa === stageKey) return;
    await onSaveLead({
      ...lead,
      etapa: stageKey,
      ultimoContatoEm: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
  };

  const handleWhatsAppFollowUp = async (lead: CrmLead) => {
    const msg = `Olá, ${lead.clienteNome.split(/\s+/)[0] || 'Cliente'}! Passando para acompanhar o seu orçamento (${lead.titulo}) na Beju Caramelos. Como podemos ajudar?`;
    dispatchCrmMessage({ phone: lead.clienteTelefone, message: msg });
    const nowIso = new Date().toISOString();
    await onSaveLead({
      ...lead,
      ultimoContatoEm: nowIso,
      updatedAt: nowIso,
    });
    const phoneKey = normalizePhoneKey(lead.clienteTelefone);
    const matchedCustomer =
      customers.find(c => c.id === lead.clienteId) ||
      customers.find(c => normalizePhoneKey(c.telefone) === phoneKey);
    if (matchedCustomer) {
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
      etapa: editingLead.etapa || FIXED_STAGE_NEW,
      valorEstimado: Math.max(0, Number(editingLead.valorEstimado) || 0),
      dataEvento: editingLead.dataEvento || undefined,
      temperatura: editingLead.temperatura || 'MORNO',
      motivoPerda: editingLead.etapa === FIXED_STAGE_LOST ? editingLead.motivoPerda?.trim() || undefined : undefined,
      pedidoConvertidoId: editingLead.pedidoConvertidoId,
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
    <div className="flex-1 min-h-0 min-w-0 flex flex-col overflow-hidden">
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
      <div className="px-3 py-2 sm:px-6 bg-white/60 border-b border-[#e2e8f0] flex flex-col md:flex-row md:items-center justify-between gap-2 shrink-0">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          {(['TODOS', 'QUENTE', 'MORNO', 'FRIO'] as const).map(t => (
            <button
              key={t}
              type="button"
              onClick={() => setTempFilter(t)}
              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border cursor-pointer transition-colors ${
                tempFilter === t
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
              }`}
            >
              {t === 'TODOS' ? 'Todas' : TEMP_BADGES[t].label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setShowLost(prev => !prev)}
            className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border cursor-pointer transition-colors ${
              showLost
                ? 'bg-rose-600 text-white border-rose-600'
                : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
            }`}
          >
            {showLost ? 'Ocultar Perdidos' : 'Ver Perdidos'}
          </button>
        </div>
        <div className="w-full md:max-w-xs">
          <SearchInput
            value={searchTerm}
            onChange={setSearchTerm}
            placeholder="Buscar oportunidade, cliente ou telefone..."
          />
        </div>
      </div>

      {/* Kanban Board */}
      <div className="flex-1 min-h-0 min-w-0 overflow-y-auto md:overflow-y-hidden md:overflow-x-auto p-3 sm:p-4">
        <div className="flex flex-col md:flex-row gap-3 md:h-full md:min-w-max">
          {activeColumns.map((col, colIdx) => {
            const colLeads = filteredLeads.filter(l => l.etapa === col.key);
            const colSum = colLeads.reduce((s, l) => s + (Number(l.valorEstimado) || 0), 0);
            return (
              <div
                key={col.key}
                onDragOver={e => e.preventDefault()}
                onDrop={() => void handleDropOnStage(col.key)}
                className="w-full md:w-72 shrink-0 bg-white border border-[#e2e8f0] rounded-xl flex flex-col md:h-full overflow-hidden shadow-2xs"
              >
                <div className="px-3 py-2.5 bg-emerald-50 border-b border-emerald-200/80 flex items-center justify-between gap-2 shrink-0">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-bold text-slate-900 truncate">{col.label}</span>
                      <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-full bg-white text-emerald-800 border border-emerald-200">
                        {colLeads.length}
                      </span>
                    </div>
                    <span className="text-[10px] font-mono text-slate-600 block">
                      {col.probability}% • R$ {formatCurrencyBR(colSum)}
                    </span>
                  </div>
                </div>

                <div className="p-2 space-y-2 md:flex-1 md:min-h-0 md:overflow-y-auto">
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
                      const isEditing = isLeadModalOpen && editingLead?.id === lead.id;
                      return (
                        <div
                          key={lead.id}
                          draggable
                          onDragStart={() => setDraggedLeadId(lead.id)}
                          onClick={() => openEditLead(lead)}
                          className={`p-2.5 rounded-xl border transition-colors cursor-pointer space-y-2 ${
                            isEditing
                              ? 'bg-emerald-50/70 border-emerald-400 ring-1 ring-emerald-400'
                              : isStale
                              ? 'bg-amber-50/40 border-amber-300 hover:bg-amber-50/70'
                              : 'bg-white border-slate-200 hover:border-emerald-300 hover:bg-slate-50/60'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-1.5">
                            <div className="min-w-0">
                              <h4 className="text-xs font-bold text-slate-900 truncate">{lead.titulo}</h4>
                              <p className="text-[11px] text-slate-600 truncate">{lead.clienteNome}</p>
                            </div>
                            <span className={`inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded-full border shrink-0 ${tempMeta.cls}`}>
                              <TempIcon className="w-2.5 h-2.5" />
                              <span>{tempMeta.label}</span>
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] font-mono">
                            <span className="font-bold text-emerald-700">
                              R$ {formatCurrencyBR(lead.valorEstimado)}
                            </span>
                            {lead.dataEvento && (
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
                          </div>

                          {/* Card Actions (stopPropagation) */}
                          <div
                            onClick={e => e.stopPropagation()}
                            className="pt-1.5 border-t border-slate-100 flex items-center justify-between gap-1"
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
                                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-[10px] font-bold cursor-pointer"
                              >
                                <MessageCircle className="w-3 h-3" />
                                <span>WhatsApp</span>
                              </button>
                              {lead.etapa !== FIXED_STAGE_LOST && (
                                <button
                                  type="button"
                                  onClick={() => onConvertLeadToOrder(lead)}
                                  title="Gerar Pedido a partir desta oportunidade"
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded bg-brand-600 hover:bg-brand-700 text-white text-[10px] font-bold cursor-pointer"
                                >
                                  <ShoppingBag className="w-3 h-3" />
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
        </div>
      </div>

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
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Nome do Cliente *</label>
                  <input
                    type="text"
                    required
                    value={editingLead.clienteNome || ''}
                    onChange={e => setEditingLead({ ...editingLead, clienteNome: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">WhatsApp *</label>
                  <input
                    type="tel"
                    required
                    value={editingLead.clienteTelefone || ''}
                    onChange={e => setEditingLead({ ...editingLead, clienteTelefone: formatPhoneBR(e.target.value) })}
                    placeholder="(71) 99999-9999"
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg font-mono"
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
                      onChange={e => setEditingLead({ ...editingLead, etapa: e.target.value })}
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

              <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                {editingLead.id && canDelete ? (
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
                ) : (
                  <span />
                )}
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
    </div>
  );
};
