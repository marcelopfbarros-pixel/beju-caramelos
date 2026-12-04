import React, { useEffect, useState } from 'react';
import {
  CrmPlaybookConfig,
  CrmPlaybookTriggerType,
  CrmReguasConfig,
  CrmStageConfig,
} from '../types';
import {
  DEFAULT_CRM_PLAYBOOKS,
  DEFAULT_CRM_REGUAS_CONFIG,
  DEFAULT_CRM_STAGES,
  FIXED_STAGE_LOST,
  FIXED_STAGE_NEW,
  FIXED_STAGE_WON,
} from '../utils/crmEngine';
import { CurrencyInput } from './CurrencyInput';
import {
  AlertTriangle,
  ChevronDown,
  Layers,
  MessageSquare,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  X,
} from 'lucide-react';

interface CrmConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
  stages: CrmStageConfig[];
  reguasConfig: CrmReguasConfig;
  leadCountByStage: Map<string, number>;
  onSaveStages: (stages: CrmStageConfig[], migrateFromStageKeys?: string[]) => void;
  onSaveReguas: (config: CrmReguasConfig) => void;
}

const TRIGGER_LABELS: Record<CrmPlaybookTriggerType, string> = {
  POS_ENTREGA: 'Pós-Entrega (Avaliação)',
  SEGUNDA_COMPRA: '2ª Compra (após 1º pedido)',
  ANIVERSARIO: 'Aniversários & Datas Especiais',
  REATIVACAO: 'Reativação (dias sem comprar)',
  VIP: 'Clientes VIP',
  PERSONALIZADA: 'Campanha Personalizada',
};

const TEMPLATE_VARIABLES = [
  '{primeiro_nome}',
  '{cliente}',
  '{ultimo_produto}',
  '{total_gasto}',
  '{qtd_pedidos}',
  '{link_cardapio}',
  '{data_especial}',
];

export const CrmConfigModal: React.FC<CrmConfigModalProps> = ({
  isOpen,
  onClose,
  stages,
  reguasConfig,
  leadCountByStage,
  onSaveStages,
  onSaveReguas,
}) => {
  const [activeTab, setActiveTab] = useState<'ESTAGIOS' | 'REGUAS'>('ESTAGIOS');
  const [draftStages, setDraftStages] = useState<CrmStageConfig[]>([]);
  const [draftReguas, setDraftReguas] = useState<CrmReguasConfig>(DEFAULT_CRM_REGUAS_CONFIG);
  const [migrateKeys, setMigrateKeys] = useState<Set<string>>(() => new Set());
  const [selectedPlaybookId, setSelectedPlaybookId] = useState<string>('');

  useEffect(() => {
    if (!isOpen) return;
    setDraftStages(stages.map(s => ({ ...s })).sort((a, b) => a.order - b.order));
    setDraftReguas({
      ...reguasConfig,
      playbooks: reguasConfig.playbooks.map(p => ({ ...p })),
    });
    setMigrateKeys(new Set());
    setSelectedPlaybookId(reguasConfig.playbooks[0]?.id || '');
  }, [isOpen, stages, reguasConfig]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleAddStage = () => {
    const customIndex = draftStages.length + 1;
    const key = `ETAPA_${Date.now().toString(36).toUpperCase()}`;
    const wonIdx = draftStages.findIndex(s => s.key === FIXED_STAGE_WON);
    const insertIdx = wonIdx >= 0 ? wonIdx : draftStages.length;
    const next = [...draftStages];
    next.splice(insertIdx, 0, {
      key,
      label: `Nova Etapa ${customIndex}`,
      probability: 50,
      active: true,
      order: insertIdx + 1,
    });
    setDraftStages(next.map((s, idx) => ({ ...s, order: idx + 1 })));
  };

  const handleToggleStageActive = (stage: CrmStageConfig) => {
    if (stage.isFixedAnchor) return;
    const openCount = leadCountByStage.get(stage.key) || 0;
    if (stage.active && openCount > 0) {
      const ok = confirm(
        `Existem ${openCount} oportunidade(s) em "${stage.label}". Ao desativar, elas serão movidas com segurança para "Novo Contato". Deseja continuar?`
      );
      if (!ok) return;
      setMigrateKeys(prev => new Set(prev).add(stage.key));
    }
    setDraftStages(prev =>
      prev.map(s => (s.key === stage.key ? { ...s, active: !s.active } : s))
    );
  };

  const handleDeleteStage = (stage: CrmStageConfig) => {
    if (stage.isFixedAnchor || stage.isLostStage) return;
    const openCount = leadCountByStage.get(stage.key) || 0;
    if (openCount > 0) {
      const ok = confirm(
        `Existem ${openCount} oportunidade(s) em "${stage.label}". Ao excluir esta etapa, elas serão movidas para "Novo Contato". Deseja continuar?`
      );
      if (!ok) return;
      setMigrateKeys(prev => new Set(prev).add(stage.key));
    }
    setDraftStages(prev =>
      prev
        .filter(s => s.key !== stage.key)
        .map((s, idx) => ({ ...s, order: idx + 1 }))
    );
  };

  const handleAddPlaybook = () => {
    const id = `CUSTOM_${Date.now().toString(36).toUpperCase()}`;
    const newPb: CrmPlaybookConfig = {
      id,
      nome: 'Nova Régua Personalizada',
      triggerType: 'PERSONALIZADA',
      triggerDays: 20,
      campanhaCodigo: `CRM_${draftReguas.playbooks.length + 1}`,
      template:
        'Olá, {primeiro_nome}! Temos uma novidade especial na Beju Caramelos para você: {link_cardapio}',
      active: true,
      isSystem: false,
    };
    setDraftReguas(prev => ({
      ...prev,
      playbooks: [...prev.playbooks, newPb],
    }));
    setSelectedPlaybookId(id);
  };

  const handleDeletePlaybook = (pb: CrmPlaybookConfig) => {
    if (draftReguas.playbooks.length <= 1) {
      alert('Mantenha pelo menos uma régua configurada.');
      return;
    }
    if (!confirm(`Excluir a régua "${pb.nome}"? O histórico de mensagens já enviadas será preservado.`)) {
      return;
    }
    const remaining = draftReguas.playbooks.filter(p => p.id !== pb.id);
    setDraftReguas(prev => ({ ...prev, playbooks: remaining }));
    if (selectedPlaybookId === pb.id) {
      setSelectedPlaybookId(remaining[0]?.id || '');
    }
  };

  const activePlaybook =
    draftReguas.playbooks.find(p => p.id === selectedPlaybookId) || draftReguas.playbooks[0];

  const updateActivePlaybook = (patch: Partial<CrmPlaybookConfig>) => {
    if (!activePlaybook) return;
    setDraftReguas(prev => ({
      ...prev,
      playbooks: prev.playbooks.map(p =>
        p.id === activePlaybook.id ? { ...p, ...patch } : p
      ),
    }));
  };

  const handleSaveAll = () => {
    const cleanedStages = draftStages.map((s, idx) => ({
      ...s,
      label: s.label.trim() || s.key,
      order: idx + 1,
    }));
    onSaveStages(cleanedStages, Array.from(migrateKeys));
    onSaveReguas({
      ...draftReguas,
      playbooks: draftReguas.playbooks.map(p => ({
        ...p,
        nome: p.nome.trim() || p.campanhaCodigo,
        campanhaCodigo: p.campanhaCodigo.trim().toUpperCase() || p.id,
      })),
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[70] bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4">
      <div className="bg-white border border-[#e2e8f0] rounded-2xl shadow-2xl w-full max-w-3xl max-h-[92dvh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3 sm:px-5 sm:py-3.5 bg-[#f8f9ff] border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-slate-900 truncate">
              Configurar Estágios e Réguas do CRM
            </h2>
            <p className="text-[11px] text-slate-500">
              Personalize colunas do Funil de Vendas, pausas anti-spam e mensagens de retenção.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar configuração do CRM"
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 rounded-lg cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Sub-Tabs */}
        <div className="px-4 py-2 bg-white border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
          <div className="grid grid-cols-2 sm:inline-flex w-full sm:w-auto rounded-lg border border-slate-300 bg-slate-100 p-0.5 gap-0.5">
            <button
              type="button"
              onClick={() => setActiveTab('ESTAGIOS')}
              className={`inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                activeTab === 'ESTAGIOS'
                  ? 'bg-brand-600 text-white shadow-2xs'
                  : 'text-slate-600 hover:bg-white/70'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Estágios do Funil</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('REGUAS')}
              className={`inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                activeTab === 'REGUAS'
                  ? 'bg-brand-600 text-white shadow-2xs'
                  : 'text-slate-600 hover:bg-white/70'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>Réguas &amp; Parâmetros</span>
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-3.5 sm:p-5 space-y-4">
          {activeTab === 'ESTAGIOS' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-slate-600">
                  As âncoras <strong>Novo Contato</strong> e <strong>Pedido Fechado</strong> são fixas. Etapas intermediárias podem ser renomeadas, desativadas ou excluídas.
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setDraftStages(DEFAULT_CRM_STAGES.map(s => ({ ...s })))}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Padrão</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleAddStage}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Novo Estágio</span>
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                {draftStages.map(stage => {
                  const openCount = leadCountByStage.get(stage.key) || 0;
                  const isLockedAnchor = Boolean(stage.isFixedAnchor);
                  const isLost = Boolean(stage.isLostStage || stage.key === FIXED_STAGE_LOST);
                  return (
                    <div
                      key={stage.key}
                      className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center gap-2.5 ${
                        stage.active ? 'bg-white border-slate-200' : 'bg-slate-50 border-slate-200 opacity-70'
                      }`}
                    >
                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 mb-1">
                          <span className="text-[10px] font-mono font-bold text-slate-500">
                            {stage.key}
                          </span>
                          {isLockedAnchor && (
                            <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                              Âncora Fixa
                            </span>
                          )}
                          {isLost && (
                            <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-rose-100 text-rose-800">
                              Arquivo Perdido
                            </span>
                          )}
                          {openCount > 0 && (
                            <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded-full bg-blue-100 text-blue-800">
                              {openCount} op.
                            </span>
                          )}
                        </div>
                        <input
                          type="text"
                          value={stage.label}
                          onChange={e =>
                            setDraftStages(prev =>
                              prev.map(s => (s.key === stage.key ? { ...s, label: e.target.value } : s))
                            )
                          }
                          className="w-full px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-brand-500"
                        />
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                        <div className="w-20">
                          <label className="text-[10px] font-mono text-slate-500 block">Prob %</label>
                          <input
                            type="number"
                            min={0}
                            max={100}
                            disabled={stage.key === FIXED_STAGE_WON || isLost}
                            value={stage.probability}
                            onChange={e =>
                              setDraftStages(prev =>
                                prev.map(s =>
                                  s.key === stage.key
                                    ? {
                                        ...s,
                                        probability: Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                                      }
                                    : s
                                )
                              )
                            }
                            className="w-full px-2 py-1 text-xs font-mono font-bold bg-white border border-slate-300 rounded-lg disabled:bg-slate-100"
                          />
                        </div>

                        <button
                          type="button"
                          disabled={isLockedAnchor}
                          onClick={() => handleToggleStageActive(stage)}
                          className={`mt-4 px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                            stage.active
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                              : 'bg-slate-100 text-slate-600 border-slate-300 hover:bg-slate-200'
                          }`}
                        >
                          {stage.active ? 'Ativo' : 'Inativo'}
                        </button>

                        {!isLockedAnchor && !isLost && (
                          <button
                            type="button"
                            onClick={() => handleDeleteStage(stage)}
                            title="Excluir estágio"
                            aria-label={`Excluir ${stage.label}`}
                            className="mt-4 p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === 'REGUAS' && (
            <div className="space-y-4">
              {/* Global Parameters */}
              <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-3">
                <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-700">
                  Parâmetros Globais de Retenção e Atribuição
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Pausa Anti-Spam (dias)</label>
                    <input
                      type="number"
                      min={1}
                      max={90}
                      value={draftReguas.cooldownDays}
                      onChange={e =>
                        setDraftReguas(prev => ({
                          ...prev,
                          cooldownDays: Math.max(1, Number(e.target.value) || 7),
                        }))
                      }
                      className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Pedidos p/ VIP</label>
                    <input
                      type="number"
                      min={2}
                      max={100}
                      value={draftReguas.vipMinOrders}
                      onChange={e =>
                        setDraftReguas(prev => ({
                          ...prev,
                          vipMinOrders: Math.max(2, Number(e.target.value) || 4),
                        }))
                      }
                      className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Total Gasto p/ VIP (R$)</label>
                    <CurrencyInput
                      value={draftReguas.vipMinRevenue}
                      onChangeValue={val =>
                        setDraftReguas(prev => ({ ...prev, vipMinRevenue: val }))
                      }
                      className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Janela Resultados (dias)</label>
                    <input
                      type="number"
                      min={1}
                      max={60}
                      value={draftReguas.attributionWindowDays}
                      onChange={e =>
                        setDraftReguas(prev => ({
                          ...prev,
                          attributionWindowDays: Math.max(1, Number(e.target.value) || 14),
                        }))
                      }
                      className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                </div>
              </div>

              {/* Playbook Selector & Editor */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-700">
                    Réguas de Relacionamento ({draftReguas.playbooks.length})
                  </h3>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setDraftReguas({
                          ...DEFAULT_CRM_REGUAS_CONFIG,
                          playbooks: DEFAULT_CRM_PLAYBOOKS.map(p => ({ ...p })),
                        })
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Padrão</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleAddPlaybook}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Nova Régua</span>
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {draftReguas.playbooks.map(pb => (
                    <button
                      key={pb.id}
                      type="button"
                      onClick={() => setSelectedPlaybookId(pb.id)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer ${
                        activePlaybook?.id === pb.id
                          ? 'bg-slate-900 text-white border-slate-900'
                          : pb.active
                          ? 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                          : 'bg-slate-100 text-slate-400 border-slate-200 line-through'
                      }`}
                    >
                      {pb.nome}
                    </button>
                  ))}
                </div>

                {activePlaybook && (
                  <div className="p-3.5 rounded-xl border border-slate-200 bg-white space-y-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                      <span className="font-mono font-bold text-slate-700">
                        Editando: {activePlaybook.nome}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => updateActivePlaybook({ active: !activePlaybook.active })}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                            activePlaybook.active
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : 'bg-slate-100 text-slate-600 border-slate-300'
                          }`}
                        >
                          {activePlaybook.active ? 'Ativa' : 'Inativa'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeletePlaybook(activePlaybook)}
                          title="Excluir régua"
                          aria-label="Excluir régua"
                          className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">Nome da Régua</label>
                        <input
                          type="text"
                          value={activePlaybook.nome}
                          onChange={e => updateActivePlaybook({ nome: e.target.value })}
                          className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">Gatilho</label>
                        <div className="relative flex items-center">
                          <select
                            value={activePlaybook.triggerType}
                            onChange={e =>
                              updateActivePlaybook({
                                triggerType: e.target.value as CrmPlaybookTriggerType,
                                isTransactional: e.target.value === 'POS_ENTREGA',
                              })
                            }
                            className="w-full h-9 appearance-none bg-white border border-slate-300 rounded-lg pl-2.5 pr-7 text-xs cursor-pointer"
                          >
                            {Object.entries(TRIGGER_LABELS).map(([k, lbl]) => (
                              <option key={k} value={k}>
                                {lbl}
                              </option>
                            ))}
                          </select>
                          <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block font-semibold text-slate-700 mb-1">Dias</label>
                          <input
                            type="number"
                            min={0}
                            max={365}
                            value={activePlaybook.triggerDays}
                            onChange={e =>
                              updateActivePlaybook({ triggerDays: Math.max(0, Number(e.target.value) || 0) })
                            }
                            className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg font-mono"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold text-slate-700 mb-1">Cód. Campanha</label>
                          <input
                            type="text"
                            value={activePlaybook.campanhaCodigo}
                            onChange={e =>
                              updateActivePlaybook({ campanhaCodigo: e.target.value.toUpperCase() })
                            }
                            className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg font-mono uppercase"
                          />
                        </div>
                      </div>
                    </div>

                    {activePlaybook.triggerType === 'POS_ENTREGA' && (
                      <div className="flex items-center gap-2 p-2 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900">
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                        <span>
                          Pós-entrega roda como atendimento transacional (bloqueado apenas se o cliente marcar &ldquo;Não Enviar Campanhas&rdquo;).
                        </span>
                      </div>
                    )}

                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-1">
                        <label className="font-semibold text-slate-700">Mensagem no WhatsApp</label>
                        <div className="flex flex-wrap gap-1">
                          {TEMPLATE_VARIABLES.map(v => (
                            <button
                              key={v}
                              type="button"
                              onClick={() =>
                                updateActivePlaybook({
                                  template: `${activePlaybook.template}${activePlaybook.template ? ' ' : ''}${v}`,
                                })
                              }
                              className="px-1.5 py-0.5 rounded bg-slate-100 hover:bg-emerald-50 hover:text-emerald-800 border border-slate-200 font-mono text-[10px] cursor-pointer"
                            >
                              {v}
                            </button>
                          ))}
                        </div>
                      </div>
                      <textarea
                        rows={4}
                        value={activePlaybook.template}
                        onChange={e => updateActivePlaybook({ template: e.target.value })}
                        className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg font-mono text-[11px]"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleSaveAll}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold shadow-xs cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Salvar Configurações do CRM</span>
          </button>
        </div>
      </div>
    </div>
  );
};
