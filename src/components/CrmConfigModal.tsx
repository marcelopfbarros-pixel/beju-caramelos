import React, { useEffect, useRef, useState } from 'react';
import {
  CrmPlaybookConfig,
  CrmPlaybookTriggerType,
  CrmProspectAttachment,
  CrmProspectTemplate,
  CrmProspeccaoConfig,
  CrmReguasConfig,
  CrmStageConfig,
} from '../types';
import { SupabaseService } from '../services/supabaseService';
import {
  ACCEPTED_PROSPECT_ATTACHMENT_ATTR,
  isImageAttachment,
} from '../utils/prospectAttachment';
import {
  DEFAULT_CRM_PLAYBOOKS,
  DEFAULT_CRM_PROSPECT_TEMPLATES,
  DEFAULT_CRM_PROSPECCAO_CONFIG,
  DEFAULT_CRM_REGUAS_CONFIG,
  DEFAULT_CRM_STAGES,
  FIXED_STAGE_LOST,
  FIXED_STAGE_NEW,
  FIXED_STAGE_WON,
  normalizeCrmProspeccaoConfig,
} from '../utils/crmEngine';
import { CurrencyInput } from './CurrencyInput';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ExternalLink,
  FileText,
  Layers,
  Loader2,
  MessageSquare,
  Paperclip,
  Plus,
  RotateCcw,
  Save,
  Send,
  Trash2,
  X,
} from 'lucide-react';

interface CrmConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
  stages: CrmStageConfig[];
  reguasConfig: CrmReguasConfig;
  prospeccaoConfig?: CrmProspeccaoConfig;
  leadCountByStage: Map<string, number>;
  onSaveStages: (stages: CrmStageConfig[], migrateFromStageKeys?: string[]) => void;
  onSaveReguas: (config: CrmReguasConfig) => void;
  onSaveProspeccao?: (config: CrmProspeccaoConfig) => void;
}

const TRIGGER_LABELS: Record<CrmPlaybookTriggerType, string> = {
  ANTES_ENTREGA: 'Antes da Entrega (Lembrete)',
  POS_ENTREGA: 'Pós-Entrega (Avaliação)',
  SEGUNDA_COMPRA: '2ª Compra (após 1º pedido)',
  ANIVERSARIO: 'Aniversários & Datas Especiais',
  REATIVACAO: 'Reativação (dias sem comprar)',
  VIP: 'Clientes VIP',
  PERSONALIZADA: 'Campanha Personalizada',
};

const TEMPLATE_VARIABLES: Array<{ token: string; hint: string }> = [
  { token: '{primeiro_nome}', hint: 'Primeiro nome do cliente' },
  { token: '{cliente}', hint: 'Nome completo do cliente' },
  { token: '{ultimo_produto}', hint: 'Produto do pedido de referência' },
  { token: '{unidade}', hint: 'Unidade onde foi feito o pedido' },
  { token: '{endereco_unidade}', hint: 'Endereço da unidade do pedido' },
  { token: '{data_entrega}', hint: 'Data da entrega do pedido' },
  { token: '{total_gasto}', hint: 'Total gasto pelo cliente' },
  { token: '{qtd_pedidos}', hint: 'Quantidade de pedidos do cliente' },
  { token: '{link_cardapio}', hint: 'Link rastreado do Cardápio Digital' },
  { token: '{data_especial}', hint: 'Nome da data comemorativa' },
];

const PROSPECT_TEMPLATE_VARIABLES = [
  '{primeiro_nome}',
  '{cliente}',
  '{link_cardapio}',
  '{link_anexo}',
];

export const CrmConfigModal: React.FC<CrmConfigModalProps> = ({
  isOpen,
  onClose,
  stages,
  reguasConfig,
  prospeccaoConfig,
  leadCountByStage,
  onSaveStages,
  onSaveReguas,
  onSaveProspeccao,
}) => {
  const [activeTab, setActiveTab] = useState<'ESTAGIOS' | 'REGUAS' | 'PROSPECCAO'>('PROSPECCAO');
  const [draftStages, setDraftStages] = useState<CrmStageConfig[]>([]);
  const [draftReguas, setDraftReguas] = useState<CrmReguasConfig>(DEFAULT_CRM_REGUAS_CONFIG);
  const [draftProsp, setDraftProsp] = useState<CrmProspeccaoConfig>(DEFAULT_CRM_PROSPECCAO_CONFIG);
  const [migrateKeys, setMigrateKeys] = useState<Set<string>>(() => new Set());
  const [selectedPlaybookId, setSelectedPlaybookId] = useState<string>('');
  const [selectedProspectTplId, setSelectedProspectTplId] = useState<string>('');
  const [uploadingTemplateFile, setUploadingTemplateFile] = useState(false);
  const [templateFileError, setTemplateFileError] = useState<string | null>(null);
  const templateFileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setDraftStages(stages.map(s => ({ ...s })).sort((a, b) => a.order - b.order));
    setDraftReguas({
      ...reguasConfig,
      playbooks: reguasConfig.playbooks.map(p => ({ ...p })),
    });
    const normProsp = normalizeCrmProspeccaoConfig(prospeccaoConfig);
    setDraftProsp(normProsp);
    setMigrateKeys(new Set());
    setSelectedPlaybookId(reguasConfig.playbooks[0]?.id || '');
    setSelectedProspectTplId(normProsp.templates[0]?.id || '');
  }, [isOpen, stages, reguasConfig, prospeccaoConfig]);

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
        `Existem ${openCount} oportunidade(s) em "${stage.label}". Ao desativar, elas serão movidas com segurança para "Contato". Deseja continuar?`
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
        `Existem ${openCount} oportunidade(s) em "${stage.label}". Ao excluir esta etapa, elas serão movidas para "Contato". Deseja continuar?`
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

  const isMovableStage = (stage: CrmStageConfig) =>
    !stage.isFixedAnchor &&
    !stage.isLostStage &&
    stage.key !== FIXED_STAGE_NEW &&
    stage.key !== FIXED_STAGE_WON &&
    stage.key !== FIXED_STAGE_LOST;

  const handleMoveStage = (stageKey: string, direction: -1 | 1) => {
    setDraftStages(prev => {
      const idx = prev.findIndex(s => s.key === stageKey);
      if (idx < 0 || !isMovableStage(prev[idx])) return prev;
      const targetIdx = idx + direction;
      if (targetIdx < 0 || targetIdx >= prev.length || !isMovableStage(prev[targetIdx])) {
        return prev;
      }
      const next = [...prev];
      const temp = next[idx];
      next[idx] = next[targetIdx];
      next[targetIdx] = temp;
      return next.map((s, i) => ({ ...s, order: i + 1 }));
    });
  };

  const handleAddPlaybook = () => {
    const id = `CUSTOM_${Date.now().toString(36).toUpperCase()}`;
    const newPb: CrmPlaybookConfig = {
      id,
      nome: 'Nova Regra Personalizada',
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
      alert('Mantenha pelo menos uma regra configurada.');
      return;
    }
    if (!confirm(`Excluir a regra "${pb.nome}"? O histórico de mensagens já enviadas será preservado.`)) {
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

  const activeProspectTemplate =
    draftProsp.templates.find(t => t.id === selectedProspectTplId) || draftProsp.templates[0];

  const updateActiveProspectTemplate = (patch: Partial<CrmProspectTemplate>) => {
    if (!activeProspectTemplate) return;
    setDraftProsp(prev => ({
      ...prev,
      templates: prev.templates.map(t =>
        t.id === activeProspectTemplate.id ? { ...t, ...patch } : t
      ),
    }));
  };

  const handleAddProspectTemplate = () => {
    const id = `PROSP_CUSTOM_${Date.now()}`;
    const newTpl: CrmProspectTemplate = {
      id,
      nome: `Nova Mensagem ${draftProsp.templates.length + 1}`,
      campanhaCodigo: `CRM_PROSP_${draftProsp.templates.length + 1}`,
      mensagem:
        'Olá, {primeiro_nome}! Aqui é da *Beju Caramelos* 🍬 Conheça nossos doces artesanais e monte seu pedido: {link_cardapio}',
      active: true,
    };
    setDraftProsp(prev => ({ ...prev, templates: [...prev.templates, newTpl] }));
    setSelectedProspectTplId(id);
  };

  const handleDeleteProspectTemplate = (tpl: CrmProspectTemplate) => {
    if (draftProsp.templates.length <= 1) {
      alert('Mantenha pelo menos um modelo de mensagem de prospecção.');
      return;
    }
    if (!confirm(`Excluir o modelo "${tpl.nome}"?`)) return;
    const remaining = draftProsp.templates.filter(t => t.id !== tpl.id);
    setDraftProsp(prev => ({ ...prev, templates: remaining }));
    if (selectedProspectTplId === tpl.id) {
      setSelectedProspectTplId(remaining[0]?.id || '');
    }
  };

  const handleUploadTemplateAttachment = async (file?: File | null) => {
    if (!file || !activeProspectTemplate) return;
    setTemplateFileError(null);
    setUploadingTemplateFile(true);
    try {
      const uploaded: CrmProspectAttachment = await SupabaseService.uploadCrmProspectAttachment(file);
      updateActiveProspectTemplate({
        anexo: {
          ...uploaded,
          incluirLinkNaMensagem: activeProspectTemplate.anexo?.incluirLinkNaMensagem !== false,
        },
      });
    } catch (err: any) {
      setTemplateFileError(err?.message || 'Falha ao enviar arquivo.');
    } finally {
      setUploadingTemplateFile(false);
      if (templateFileInputRef.current) templateFileInputRef.current.value = '';
    }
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
    onSaveProspeccao?.(normalizeCrmProspeccaoConfig(draftProsp));
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[70] bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4">
      <div className="bg-white border border-[#e2e8f0] rounded-2xl shadow-2xl w-full max-w-3xl max-h-[92dvh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3 sm:px-5 sm:py-3.5 bg-[#f8f9ff] border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-slate-900 truncate">
              Configurar CRM
            </h2>
            <p className="text-[11px] text-slate-500">
              Personalize modelos de Prospecção, etapas do Funil e regras de Pós-venda.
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
          <div className="grid grid-cols-3 sm:inline-flex w-full sm:w-auto rounded-lg border border-slate-300 bg-slate-100 p-0.5 gap-0.5">
            <button
              type="button"
              onClick={() => setActiveTab('PROSPECCAO')}
              className={`inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                activeTab === 'PROSPECCAO'
                  ? 'bg-brand-600 text-white shadow-2xs'
                  : 'text-slate-600 hover:bg-white/70'
              }`}
            >
              <Send className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Prospecção</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('ESTAGIOS')}
              className={`inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                activeTab === 'ESTAGIOS'
                  ? 'bg-brand-600 text-white shadow-2xs'
                  : 'text-slate-600 hover:bg-white/70'
              }`}
            >
              <Layers className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Funil</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('REGUAS')}
              className={`inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                activeTab === 'REGUAS'
                  ? 'bg-brand-600 text-white shadow-2xs'
                  : 'text-slate-600 hover:bg-white/70'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Pós-venda</span>
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-3.5 sm:p-5 space-y-4">
          {activeTab === 'ESTAGIOS' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-slate-600">
                  As âncoras <strong>Contato</strong> e <strong>Fechado</strong> são fixas. Etapas intermediárias podem ser renomeadas, desativadas ou excluídas.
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
                {draftStages.map((stage, stageIdx) => {
                  const openCount = leadCountByStage.get(stage.key) || 0;
                  const isLockedAnchor = Boolean(stage.isFixedAnchor);
                  const isLost = Boolean(stage.isLostStage || stage.key === FIXED_STAGE_LOST);
                  const canMove = isMovableStage(stage);
                  const canMoveUp = canMove && stageIdx > 0 && isMovableStage(draftStages[stageIdx - 1]);
                  const canMoveDown = canMove && stageIdx < draftStages.length - 1 && isMovableStage(draftStages[stageIdx + 1]);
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

                        {canMove && (
                          <div className="mt-4 inline-flex items-center gap-0.5">
                            <button
                              type="button"
                              disabled={!canMoveUp}
                              onClick={() => handleMoveStage(stage.key, -1)}
                              title="Subir estágio"
                              aria-label={`Subir ${stage.label}`}
                              className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={!canMoveDown}
                              onClick={() => handleMoveStage(stage.key, 1)}
                              title="Descer estágio"
                              aria-label={`Descer ${stage.label}`}
                              className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}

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
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 items-end text-xs">
                  <div className="flex flex-col justify-end">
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
                  <div className="flex flex-col justify-end">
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
                  <div className="flex flex-col justify-end">
                    <label className="block font-semibold text-slate-700 mb-1">Total Gasto p/ VIP (R$)</label>
                    <CurrencyInput
                      value={draftReguas.vipMinRevenue}
                      onChangeValue={val =>
                        setDraftReguas(prev => ({ ...prev, vipMinRevenue: val }))
                      }
                      className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                  <div className="flex flex-col justify-end">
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
                    Regras de Relacionamento ({draftReguas.playbooks.length})
                  </h3>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setDraftReguas({
                          ...DEFAULT_CRM_REGUAS_CONFIG,
                          playbooks: DEFAULT_CRM_PLAYBOOKS.map(p => ({ ...p })),
                        });
                        setSelectedPlaybookId(DEFAULT_CRM_PLAYBOOKS[0]?.id || '');
                      }}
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
                      <span>Nova Regra</span>
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 min-w-[200px] flex items-center">
                    <select
                      value={activePlaybook?.id || ''}
                      onChange={e => setSelectedPlaybookId(e.target.value)}
                      aria-label="Selecionar regra de relacionamento"
                      className="w-full h-9 appearance-none bg-white border border-slate-300 rounded-lg pl-3 pr-8 text-xs font-semibold text-slate-800 cursor-pointer focus:outline-none focus:border-brand-500"
                    >
                      {draftReguas.playbooks.map(pb => (
                        <option key={pb.id} value={pb.id}>
                          {pb.nome}{pb.active ? '' : ' (Inativa)'}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="w-4 h-4 text-slate-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                  </div>
                  {activePlaybook && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => updateActivePlaybook({ active: !activePlaybook.active })}
                        className={`h-9 px-3 rounded-lg text-xs font-bold border cursor-pointer transition-colors ${
                          activePlaybook.active
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                            : 'bg-slate-100 text-slate-600 border-slate-300 hover:bg-slate-200'
                        }`}
                      >
                        {activePlaybook.active ? 'Ativa' : 'Inativa'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeletePlaybook(activePlaybook)}
                        title="Excluir regra"
                        aria-label="Excluir regra"
                        className="h-9 w-9 flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 border border-slate-200 rounded-lg cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>

                {activePlaybook && (
                  <div className="p-3.5 sm:p-4 rounded-xl border border-slate-200 bg-white space-y-3 text-xs">
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                      <div className="sm:col-span-6">
                        <label className="block font-semibold text-slate-700 mb-1">Nome da Regra</label>
                        <input
                          type="text"
                          value={activePlaybook.nome}
                          onChange={e => updateActivePlaybook({ nome: e.target.value })}
                          className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-brand-500"
                        />
                      </div>
                      <div className="sm:col-span-6">
                        <label className="block font-semibold text-slate-700 mb-1">Gatilho</label>
                        <div className="relative flex items-center">
                          <select
                            value={activePlaybook.triggerType}
                            onChange={e =>
                              updateActivePlaybook({
                                triggerType: e.target.value as CrmPlaybookTriggerType,
                                isTransactional:
                                  e.target.value === 'POS_ENTREGA' ||
                                  e.target.value === 'ANTES_ENTREGA',
                              })
                            }
                            className="w-full h-9 appearance-none bg-white border border-slate-300 rounded-lg pl-2.5 pr-7 text-xs cursor-pointer focus:outline-none focus:border-brand-500"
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
                      <div className="sm:col-span-4">
                        <label className="block font-semibold text-slate-700 mb-1">
                          {activePlaybook.triggerType === 'ANTES_ENTREGA'
                            ? 'Dias antes da entrega'
                            : activePlaybook.triggerType === 'POS_ENTREGA'
                            ? 'Dias após entrega'
                            : activePlaybook.triggerType === 'SEGUNDA_COMPRA'
                            ? 'Dias após 1º pedido'
                            : activePlaybook.triggerType === 'ANIVERSARIO'
                            ? 'Dias de antecedência'
                            : activePlaybook.triggerType === 'REATIVACAO'
                            ? 'Dias sem comprar'
                            : 'Intervalo (dias)'}
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={365}
                          value={activePlaybook.triggerDays}
                          onChange={e =>
                            updateActivePlaybook({ triggerDays: Math.max(0, Number(e.target.value) || 0) })
                          }
                          className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg font-mono focus:outline-none focus:border-brand-500"
                        />
                      </div>
                      <div className="sm:col-span-8">
                        <label className="block font-semibold text-slate-700 mb-1">Código da Campanha</label>
                        <input
                          type="text"
                          value={activePlaybook.campanhaCodigo}
                          onChange={e =>
                            updateActivePlaybook({ campanhaCodigo: e.target.value.toUpperCase() })
                          }
                          className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg font-mono uppercase focus:outline-none focus:border-brand-500"
                        />
                      </div>
                    </div>

                    {(activePlaybook.triggerType === 'POS_ENTREGA' ||
                      activePlaybook.triggerType === 'ANTES_ENTREGA') && (
                      <div className="flex items-center gap-2 p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900">
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                        <span>
                          {activePlaybook.triggerType === 'ANTES_ENTREGA'
                            ? 'Pré-entrega roda como atendimento transacional para pedidos agendados ainda não entregues (bloqueado apenas se o cliente marcar “Não Enviar Campanhas”).'
                            : 'Pós-entrega roda como atendimento transacional (bloqueado apenas se o cliente marcar “Não Enviar Campanhas”).'}
                        </span>
                      </div>
                    )}

                    <div className="space-y-1.5">
                      <label className="block font-semibold text-slate-700">Mensagem no WhatsApp</label>
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="text-[10px] font-semibold text-slate-500 mr-1">Inserir variável:</span>
                        {TEMPLATE_VARIABLES.map(v => (
                          <button
                            key={v.token}
                            type="button"
                            title={v.hint}
                            onClick={() =>
                              updateActivePlaybook({
                                template: `${activePlaybook.template}${activePlaybook.template ? ' ' : ''}${v.token}`,
                              })
                            }
                            className="px-2 py-0.5 rounded-md bg-slate-100 hover:bg-emerald-50 hover:text-emerald-800 border border-slate-200 font-mono text-[10px] cursor-pointer"
                          >
                            {v.token}
                          </button>
                        ))}
                      </div>
                      <textarea
                        rows={4}
                        value={activePlaybook.template}
                        onChange={e => updateActivePlaybook({ template: e.target.value })}
                        className="w-full p-2.5 bg-white border border-slate-300 rounded-lg font-sans text-xs leading-relaxed focus:outline-none focus:border-brand-500"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'PROSPECCAO' && (
            <div className="space-y-4">
              {/* Guardrails */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-bold text-slate-900">
                      Limites Padrão de Ritmo (Anti-Bloqueio)
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Valores sugeridos ao agendar lotes de prospecção no WhatsApp.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setDraftProsp({
                        ...DEFAULT_CRM_PROSPECCAO_CONFIG,
                        templates: DEFAULT_CRM_PROSPECT_TEMPLATES.map(t => ({ ...t })),
                      })
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Restaurar Padrão</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
                  <div>
                    <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                      Máx. / Dia
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={500}
                      value={draftProsp.dailyCap}
                      onChange={e =>
                        setDraftProsp(prev => ({
                          ...prev,
                          dailyCap: Math.max(1, Number(e.target.value) || 20),
                        }))
                      }
                      className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                      Início Janela
                    </label>
                    <input
                      type="time"
                      value={draftProsp.windowStartHHmm}
                      onChange={e =>
                        setDraftProsp(prev => ({ ...prev, windowStartHHmm: e.target.value || '09:00' }))
                      }
                      className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                      Fim Janela
                    </label>
                    <input
                      type="time"
                      value={draftProsp.windowEndHHmm}
                      onChange={e =>
                        setDraftProsp(prev => ({ ...prev, windowEndHHmm: e.target.value || '18:00' }))
                      }
                      className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                      Intervalo Mín. (min)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={240}
                      value={draftProsp.minIntervalMin}
                      onChange={e =>
                        setDraftProsp(prev => ({
                          ...prev,
                          minIntervalMin: Math.max(1, Number(e.target.value) || 5),
                        }))
                      }
                      className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                      Intervalo Máx. (min)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={360}
                      value={draftProsp.maxIntervalMin}
                      onChange={e =>
                        setDraftProsp(prev => ({
                          ...prev,
                          maxIntervalMin: Math.max(prev.minIntervalMin, Number(e.target.value) || 15),
                        }))
                      }
                      className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                </div>
              </div>

              {/* Prospect First-Contact Templates */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-bold text-slate-900">
                      Modelos de 1º Contato (Prospecção)
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Mensagens prontas para escolher ou rotacionar ao abordar novos contatos.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleAddProspectTemplate}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Nova Mensagem</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 min-w-[220px]">
                    <select
                      value={activeProspectTemplate?.id || ''}
                      onChange={e => setSelectedProspectTplId(e.target.value)}
                      className="w-full h-9 appearance-none bg-white border border-slate-300 rounded-lg pl-3 pr-8 text-xs font-semibold text-slate-800 cursor-pointer"
                    >
                      {draftProsp.templates.map(t => (
                        <option key={t.id} value={t.id}>
                          {t.active ? '● ' : '○ '}
                          {t.nome} ({t.campanhaCodigo})
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                  </div>
                  {activeProspectTemplate && draftProsp.templates.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleDeleteProspectTemplate(activeProspectTemplate)}
                      title="Excluir modelo selecionado"
                      className="h-9 px-2.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Excluir</span>
                    </button>
                  )}
                </div>

                {activeProspectTemplate && (
                  <div className="p-3.5 rounded-xl border border-slate-200 bg-white space-y-3 text-xs">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">Nome do Modelo</label>
                        <input
                          type="text"
                          value={activeProspectTemplate.nome}
                          onChange={e => updateActiveProspectTemplate({ nome: e.target.value })}
                          className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">Código Campanha (UTM)</label>
                        <input
                          type="text"
                          value={activeProspectTemplate.campanhaCodigo}
                          onChange={e =>
                            updateActiveProspectTemplate({
                              campanhaCodigo: e.target.value.toUpperCase().replace(/\s+/g, '_'),
                            })
                          }
                          className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg font-mono uppercase"
                        />
                      </div>
                      <div className="flex items-end">
                        <label className="inline-flex items-center gap-2 h-9 px-3 rounded-lg border border-slate-200 bg-slate-50 cursor-pointer w-full">
                          <input
                            type="checkbox"
                            checked={activeProspectTemplate.active}
                            onChange={e => updateActiveProspectTemplate({ active: e.target.checked })}
                            className="rounded border-slate-300 text-emerald-600"
                          />
                          <span className="font-semibold text-slate-700">Modelo ativo</span>
                        </label>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="block font-semibold text-slate-700">Mensagem no WhatsApp</label>
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="text-[10px] font-semibold text-slate-500 mr-1">Inserir variável:</span>
                        {PROSPECT_TEMPLATE_VARIABLES.map(v => (
                          <button
                            key={v}
                            type="button"
                            onClick={() =>
                              updateActiveProspectTemplate({
                                mensagem: `${activeProspectTemplate.mensagem}${
                                  activeProspectTemplate.mensagem ? ' ' : ''
                                }${v}`,
                              })
                            }
                            className="px-2 py-0.5 rounded-md bg-slate-100 hover:bg-emerald-50 hover:text-emerald-800 border border-slate-200 font-mono text-[10px] cursor-pointer"
                          >
                            {v}
                          </button>
                        ))}
                      </div>
                      <textarea
                        rows={4}
                        value={activeProspectTemplate.mensagem}
                        onChange={e => updateActiveProspectTemplate({ mensagem: e.target.value })}
                        className="w-full p-2.5 bg-white border border-slate-300 rounded-lg font-sans text-xs leading-relaxed focus:outline-none focus:border-brand-500"
                      />
                    </div>

                    {/* Template File Attachment */}
                    <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/80 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-semibold text-slate-800 flex items-center gap-1.5">
                            <Paperclip className="w-3.5 h-3.5 text-emerald-600" />
                            <span>Arquivo Anexo do Modelo (PDF, Imagem ou Vídeo — máx. 15 MB)</span>
                          </span>
                          <p className="text-[10px] text-slate-500">
                            Sempre que usar este modelo, o anexo já vem carregado pronto para envio.
                          </p>
                        </div>
                        <div>
                          <input
                            ref={templateFileInputRef}
                            type="file"
                            accept={ACCEPTED_PROSPECT_ATTACHMENT_ATTR}
                            className="hidden"
                            onChange={e => void handleUploadTemplateAttachment(e.target.files?.[0])}
                          />
                          <button
                            type="button"
                            disabled={uploadingTemplateFile}
                            onClick={() => templateFileInputRef.current?.click()}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-emerald-50 hover:border-emerald-300 text-slate-700 text-[11px] font-bold cursor-pointer disabled:opacity-50"
                          >
                            {uploadingTemplateFile ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600" />
                            ) : (
                              <Paperclip className="w-3.5 h-3.5 text-emerald-600" />
                            )}
                            <span>
                              {uploadingTemplateFile
                                ? 'Enviando...'
                                : activeProspectTemplate.anexo
                                ? 'Trocar Arquivo'
                                : 'Anexar Arquivo'}
                            </span>
                          </button>
                        </div>
                      </div>

                      {templateFileError && (
                        <p className="text-[11px] text-rose-700 font-semibold">{templateFileError}</p>
                      )}

                      {activeProspectTemplate.anexo && (
                        <div className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-lg bg-white border border-slate-200">
                          <div className="flex items-center gap-2 min-w-0">
                            {isImageAttachment(
                              activeProspectTemplate.anexo.mime,
                              activeProspectTemplate.anexo.nome
                            ) ? (
                              <img
                                src={activeProspectTemplate.anexo.url}
                                alt={activeProspectTemplate.anexo.nome}
                                className="w-10 h-10 rounded object-cover border border-slate-200 shrink-0"
                              />
                            ) : (
                              <div className="w-10 h-10 rounded bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
                                <FileText className="w-4 h-4 text-emerald-700" />
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="font-semibold text-slate-900 truncate max-w-[260px]">
                                {activeProspectTemplate.anexo.nome}
                              </p>
                              <a
                                href={activeProspectTemplate.anexo.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[10px] text-sky-700 hover:underline"
                              >
                                <ExternalLink className="w-3 h-3" />
                                <span>Visualizar arquivo</span>
                              </a>
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-700 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={activeProspectTemplate.anexo.incluirLinkNaMensagem !== false}
                                onChange={e =>
                                  updateActiveProspectTemplate({
                                    anexo: {
                                      ...activeProspectTemplate.anexo!,
                                      incluirLinkNaMensagem: e.target.checked,
                                    },
                                  })
                                }
                                className="rounded border-slate-300 text-emerald-600"
                              />
                              <span>Incluir link na mensagem</span>
                            </label>
                            <button
                              type="button"
                              onClick={() => updateActiveProspectTemplate({ anexo: undefined })}
                              className="px-2 py-1 rounded-md border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-semibold cursor-pointer"
                            >
                              Remover
                            </button>
                          </div>
                        </div>
                      )}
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
