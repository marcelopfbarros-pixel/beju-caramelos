import React, { useEffect, useMemo, useState } from 'react';
import { normalizeSearchText } from '../utils/textSearch';
import { CrmProspect } from '../types';
import {
  ExistingProspectQualityItem,
  ExistingProspectQualityResult,
  ProspectQualityFlag,
} from '../utils/prospectParser';
import { SearchInput } from './SearchInput';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  CopyCheck,
  Globe,
  Phone,
  Sparkles,
  Trash2,
  Users,
  UserX,
  X,
} from 'lucide-react';

interface LimparProspectsModalProps {
  isOpen: boolean;
  onClose: () => void;
  analysis: ExistingProspectQualityResult;
  activeLoteLabel?: string;
  canDelete: boolean;
  onEliminateProspects: (prospectIds: string[]) => Promise<void>;
  onMarkAsDoNotContact?: (prospects: CrmProspect[]) => Promise<void>;
  onNormalizeProspects?: (updatedProspects: CrmProspect[]) => Promise<void>;
}

const FLAG_META: Record<
  ProspectQualityFlag,
  { label: string; shortLabel: string; badgeCls: string }
> = {
  NAO_PF: {
    label: 'Não Pessoa Física (PJ)',
    shortLabel: 'Não PF / PJ',
    badgeCls: 'bg-purple-100 text-purple-800 border-purple-200',
  },
  JA_CLIENTE: {
    label: 'Já na Base de Clientes',
    shortLabel: 'Já Cliente',
    badgeCls: 'bg-blue-100 text-blue-800 border-blue-200',
  },
  NOME_ESTRANHO: {
    label: 'Nome Estranho / Suspeito',
    shortLabel: 'Nome Estranho',
    badgeCls: 'bg-orange-100 text-orange-800 border-orange-200',
  },
  DUPLICADO: {
    label: 'Duplicado',
    shortLabel: 'Duplicado',
    badgeCls: 'bg-amber-100 text-amber-800 border-amber-200',
  },
  TELEFONE_EXTERIOR: {
    label: 'Telefone fora do Brasil',
    shortLabel: 'Fora do Brasil',
    badgeCls: 'bg-rose-100 text-rose-800 border-rose-200',
  },
};

export const LimparProspectsModal: React.FC<LimparProspectsModalProps> = ({
  isOpen,
  onClose,
  analysis,
  activeLoteLabel,
  canDelete,
  onEliminateProspects,
  onMarkAsDoNotContact,
  onNormalizeProspects,
}) => {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [categoryFilter, setCategoryFilter] = useState<'TODOS' | ProspectQualityFlag>('TODOS');
  const [searchTerm, setSearchTerm] = useState('');
  const [applyPhoneNormalization, setApplyPhoneNormalization] = useState(true);
  const [showNormalizationPreview, setShowNormalizationPreview] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setSelectedIds(new Set(analysis.flagged.map(item => item.prospect.id)));
    setCategoryFilter('TODOS');
    setSearchTerm('');
    setApplyPhoneNormalization(analysis.phoneNormalizations.length > 0);
    setShowNormalizationPreview(analysis.flagged.length === 0 && analysis.phoneNormalizations.length > 0);
    setErrorMsg(null);
  }, [isOpen, analysis]);

  const effectiveNormalizations = useMemo(
    () => analysis.phoneNormalizations.filter(n => !selectedIds.has(n.prospect.id)),
    [analysis.phoneNormalizations, selectedIds]
  );

  const itemById = useMemo(() => {
    const map = new Map<string, ExistingProspectQualityItem>();
    for (const item of analysis.flagged) {
      map.set(item.prospect.id, item);
    }
    return map;
  }, [analysis.flagged]);

  const visibleItems = useMemo(() => {
    const q = normalizeSearchText(searchTerm).trim();
    return analysis.flagged.filter(item => {
      if (categoryFilter !== 'TODOS' && !item.flags.includes(categoryFilter)) return false;
      if (!q) return true;
      return (
        normalizeSearchText(item.prospect.nome).includes(q) ||
        normalizeSearchText(item.prospect.telefone).includes(q) ||
        normalizeSearchText(item.prospect.loteOrigem).includes(q) ||
        item.flagReasons.some(r => normalizeSearchText(r).includes(q))
      );
    });
  }, [analysis.flagged, categoryFilter, searchTerm]);

  if (!isOpen) return null;

  const getCategoryItems = (flag: ProspectQualityFlag): ExistingProspectQualityItem[] => {
    if (flag === 'NAO_PF') return analysis.nonIndividual;
    if (flag === 'JA_CLIENTE') return analysis.existingCustomers;
    if (flag === 'NOME_ESTRANHO') return analysis.strangeNames;
    if (flag === 'DUPLICADO') return analysis.duplicates;
    return analysis.nonBrazilPhones;
  };

  const isCategoryAllSelected = (flag: ProspectQualityFlag): boolean => {
    const group = getCategoryItems(flag);
    return group.length > 0 && group.every(item => selectedIds.has(item.prospect.id));
  };

  const toggleCategory = (flag: ProspectQualityFlag) => {
    const group = getCategoryItems(flag);
    if (group.length === 0) return;
    const allSelected = group.every(item => selectedIds.has(item.prospect.id));
    setSelectedIds(prev => {
      const next = new Set(prev);
      for (const item of group) {
        if (allSelected) next.delete(item.prospect.id);
        else next.add(item.prospect.id);
      }
      return next;
    });
  };

  const toggleItem = (id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleClose = () => {
    if (processing) return;
    onClose();
  };

  const buildNormalizedProspectsPayload = (): CrmProspect[] =>
    effectiveNormalizations.map(item => ({
      ...item.prospect,
      telefone: item.normalizedTelefone,
      telefoneNormalizado: item.normalizedWhatsApp,
      updatedAt: new Date().toISOString(),
    }));

  const handleNormalizeOnly = async () => {
    if (!onNormalizeProspects || effectiveNormalizations.length === 0) return;
    setProcessing(true);
    setErrorMsg(null);
    try {
      await onNormalizeProspects(buildNormalizedProspectsPayload());
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao normalizar números de WhatsApp.');
    } finally {
      setProcessing(false);
    }
  };

  const handleEliminate = async () => {
    const ids = Array.from(selectedIds);
    const shouldNormalize =
      Boolean(onNormalizeProspects) && applyPhoneNormalization && effectiveNormalizations.length > 0;
    if (ids.length === 0) {
      if (shouldNormalize) {
        await handleNormalizeOnly();
      }
      return;
    }
    const confirmMsg = shouldNormalize
      ? `Eliminar permanentemente ${ids.length} contato(s) selecionado(s) e normalizar o WhatsApp de ${effectiveNormalizations.length} contato(s) restante(s)? Esta ação não pode ser desfeita.`
      : `Eliminar permanentemente ${ids.length} contato(s) selecionado(s) de "Contatos Aguardando"? Esta ação não pode ser desfeita.`;
    if (!confirm(confirmMsg)) {
      return;
    }
    setProcessing(true);
    setErrorMsg(null);
    try {
      await onEliminateProspects(ids);
      if (shouldNormalize && onNormalizeProspects) {
        await onNormalizeProspects(buildNormalizedProspectsPayload());
      }
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao higienizar contatos selecionados.');
    } finally {
      setProcessing(false);
    }
  };

  const handleMoveDoNotContact = async () => {
    const shouldNormalize =
      Boolean(onNormalizeProspects) && applyPhoneNormalization && effectiveNormalizations.length > 0;
    const targets = Array.from(selectedIds)
      .map(id => itemById.get(id)?.prospect)
      .filter((p): p is CrmProspect => Boolean(p));
    if (targets.length === 0) {
      if (shouldNormalize) {
        await handleNormalizeOnly();
      }
      return;
    }
    if (!onMarkAsDoNotContact) return;
    const confirmMsg = shouldNormalize
      ? `Mover ${targets.length} contato(s) para "Não Contatar" e normalizar o WhatsApp de ${effectiveNormalizations.length} contato(s) restante(s)?`
      : `Mover ${targets.length} contato(s) selecionado(s) para "Não Contatar"? Eles sairão de Contatos Aguardando.`;
    if (!confirm(confirmMsg)) {
      return;
    }
    setProcessing(true);
    setErrorMsg(null);
    try {
      await onMarkAsDoNotContact(targets);
      if (shouldNormalize && onNormalizeProspects) {
        await onNormalizeProspects(buildNormalizedProspectsPayload());
      }
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao atualizar contatos selecionados.');
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4">
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-4xl max-h-[92dvh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3 bg-[#f8f9ff] border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-amber-100 border border-amber-200 flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4 text-amber-700" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-900 truncate">
                Higienizar Contatos Aguardando
              </h3>
              <p className="text-[11px] text-slate-500 truncate">
                {analysis.totalAnalyzed.toLocaleString('pt-BR')} contato(s) analisado(s)
                {activeLoteLabel ? ` (lote: ${activeLoteLabel})` : ''} •{' '}
                {analysis.cleanCount.toLocaleString('pt-BR')} limpo(s) preservado(s)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Fechar modal"
            className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-4 space-y-3 text-xs">
          {errorMsg && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {analysis.flagged.length === 0 && analysis.phoneNormalizations.length === 0 ? (
            <div className="py-10 px-4 text-center rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-2">
              <CheckCircle2 className="w-9 h-9 text-emerald-600 mx-auto" />
              <h4 className="text-sm font-bold text-emerald-950">
                Lista limpa e números normalizados!
              </h4>
              <p className="text-xs text-emerald-800 max-w-md mx-auto">
                Todos os {analysis.totalAnalyzed.toLocaleString('pt-BR')} contato(s) em
                &ldquo;Contatos Aguardando&rdquo; parecem ser Pessoa Física do Brasil, com WhatsApp padronizado e fora da base de clientes.
              </p>
            </div>
          ) : (
            <>
              {analysis.phoneNormalizations.length > 0 && onNormalizeProspects && (
                <div className="border border-blue-200 bg-blue-50/60 rounded-xl p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="flex items-center gap-2 cursor-pointer min-w-0">
                      <input
                        type="checkbox"
                        checked={applyPhoneNormalization}
                        onChange={e => setApplyPhoneNormalization(e.target.checked)}
                        className="rounded border-blue-300 text-blue-600 shrink-0"
                      />
                      <Phone className="w-4 h-4 text-blue-600 shrink-0" />
                      <div className="min-w-0">
                        <span className="text-xs font-bold text-blue-950 block">
                          Normalizar WhatsApp de {effectiveNormalizations.length} contato(s)
                        </span>
                        <span className="text-[11px] text-blue-800 block">
                          Padroniza exibição para (XX) 9XXXX-XXXX e código canônico 55XXXXXXXXXXX.
                        </span>
                      </div>
                    </label>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setShowNormalizationPreview(prev => !prev)}
                        className="px-2.5 py-1 rounded-lg border border-blue-200 bg-white hover:bg-blue-100/60 text-blue-800 text-[11px] font-semibold cursor-pointer"
                      >
                        {showNormalizationPreview ? 'Ocultar prévia' : `Ver prévia (${effectiveNormalizations.length})`}
                      </button>
                      {analysis.flagged.length > 0 && effectiveNormalizations.length > 0 && (
                        <button
                          type="button"
                          disabled={processing}
                          onClick={() => void handleNormalizeOnly()}
                          className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-[11px] font-bold cursor-pointer"
                        >
                          Normalizar Agora
                        </button>
                      )}
                    </div>
                  </div>

                  {showNormalizationPreview && effectiveNormalizations.length > 0 && (
                    <div className="bg-white border border-blue-200 rounded-lg overflow-auto max-h-44">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead className="bg-blue-50 text-[10px] font-mono uppercase text-blue-900 sticky top-0">
                          <tr>
                            <th className="py-1.5 px-2.5">Nome</th>
                            <th className="py-1.5 px-2.5">Atual</th>
                            <th className="py-1.5 px-2.5">Novo Formato</th>
                            <th className="py-1.5 px-2.5">Canônico</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {effectiveNormalizations.map(item => (
                            <tr key={`norm-${item.prospect.id}`}>
                              <td className="py-1.5 px-2.5 font-semibold text-slate-900">{item.prospect.nome}</td>
                              <td className="py-1.5 px-2.5 font-mono text-slate-500 whitespace-nowrap">
                                {item.currentTelefone}
                              </td>
                              <td className="py-1.5 px-2.5 font-mono font-bold text-emerald-700 whitespace-nowrap">
                                {item.normalizedTelefone}
                              </td>
                              <td className="py-1.5 px-2.5 font-mono text-blue-700 whitespace-nowrap">
                                {item.normalizedWhatsApp}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {analysis.flagged.length > 0 && (
                <>
              {/* 5 Summary Cards (clickable to filter) */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {(
                  [
                    {
                      flag: 'NAO_PF' as const,
                      title: 'Não Pessoa Física',
                      count: analysis.nonIndividual.length,
                      cls: 'bg-purple-50 border-purple-200 text-purple-900',
                      labelCls: 'text-purple-700',
                      activeRing: 'ring-2 ring-purple-500',
                    },
                    {
                      flag: 'JA_CLIENTE' as const,
                      title: 'Já na Base Clientes',
                      count: analysis.existingCustomers.length,
                      cls: 'bg-blue-50 border-blue-200 text-blue-900',
                      labelCls: 'text-blue-700',
                      activeRing: 'ring-2 ring-blue-500',
                    },
                    {
                      flag: 'NOME_ESTRANHO' as const,
                      title: 'Nome Estranho',
                      count: analysis.strangeNames.length,
                      cls: 'bg-orange-50 border-orange-200 text-orange-900',
                      labelCls: 'text-orange-700',
                      activeRing: 'ring-2 ring-orange-500',
                    },
                    {
                      flag: 'DUPLICADO' as const,
                      title: 'Duplicados',
                      count: analysis.duplicates.length,
                      cls: 'bg-amber-50 border-amber-200 text-amber-900',
                      labelCls: 'text-amber-700',
                      activeRing: 'ring-2 ring-amber-500',
                    },
                    {
                      flag: 'TELEFONE_EXTERIOR' as const,
                      title: 'Fora do Brasil',
                      count: analysis.nonBrazilPhones.length,
                      cls: 'bg-rose-50 border-rose-200 text-rose-900',
                      labelCls: 'text-rose-700',
                      activeRing: 'ring-2 ring-rose-500',
                    },
                  ]
                ).map(card => (
                  <button
                    key={card.flag}
                    type="button"
                    onClick={() =>
                      setCategoryFilter(prev => (prev === card.flag ? 'TODOS' : card.flag))
                    }
                    className={`p-2.5 rounded-xl border text-left cursor-pointer transition-all ${card.cls} ${
                      categoryFilter === card.flag ? card.activeRing : ''
                    }`}
                  >
                    <span className={`text-[10px] font-mono uppercase block truncate ${card.labelCls}`}>
                      {card.title}
                    </span>
                    <span className="text-base font-mono font-bold">
                      {card.count}
                    </span>
                  </button>
                ))}
              </div>

              {/* Category-level Toggles */}
              <div className="border border-amber-200 bg-amber-50/40 rounded-xl p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <div>
                      <h4 className="text-xs font-bold text-slate-900">
                        {analysis.flagged.length} contato(s) sinalizado(s) para revisão
                      </h4>
                      <p className="text-[11px] text-slate-600">
                        Marque ou desmarque por categoria ou individualmente antes de confirmar a remoção.
                      </p>
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-white border border-amber-300 text-[11px] font-mono font-bold text-amber-900 shrink-0">
                    {selectedIds.size} / {analysis.flagged.length} marcado(s)
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {analysis.nonIndividual.length > 0 && (
                    <label className="flex items-center gap-2 p-2 rounded-lg border border-purple-200 bg-white cursor-pointer hover:bg-purple-50/50">
                      <input
                        type="checkbox"
                        checked={isCategoryAllSelected('NAO_PF')}
                        onChange={() => toggleCategory('NAO_PF')}
                        className="rounded border-purple-300 text-purple-600"
                      />
                      <Building2 className="w-4 h-4 text-purple-600 shrink-0" />
                      <span className="text-[11px] text-slate-800">
                        Selecionar <strong>{analysis.nonIndividual.length}</strong> Não Pessoa Física (PJ/empresas)
                      </span>
                    </label>
                  )}

                  {analysis.existingCustomers.length > 0 && (
                    <label className="flex items-center gap-2 p-2 rounded-lg border border-blue-200 bg-white cursor-pointer hover:bg-blue-50/50">
                      <input
                        type="checkbox"
                        checked={isCategoryAllSelected('JA_CLIENTE')}
                        onChange={() => toggleCategory('JA_CLIENTE')}
                        className="rounded border-blue-300 text-blue-600"
                      />
                      <Users className="w-4 h-4 text-blue-600 shrink-0" />
                      <span className="text-[11px] text-slate-800">
                        Selecionar <strong>{analysis.existingCustomers.length}</strong> que já são clientes
                      </span>
                    </label>
                  )}

                  {analysis.strangeNames.length > 0 && (
                    <label className="flex items-center gap-2 p-2 rounded-lg border border-orange-200 bg-white cursor-pointer hover:bg-orange-50/50">
                      <input
                        type="checkbox"
                        checked={isCategoryAllSelected('NOME_ESTRANHO')}
                        onChange={() => toggleCategory('NOME_ESTRANHO')}
                        className="rounded border-orange-300 text-orange-600"
                      />
                      <UserX className="w-4 h-4 text-orange-600 shrink-0" />
                      <span className="text-[11px] text-slate-800">
                        Selecionar <strong>{analysis.strangeNames.length}</strong> com nome estranho/suspeito
                      </span>
                    </label>
                  )}

                  {analysis.duplicates.length > 0 && (
                    <label className="flex items-center gap-2 p-2 rounded-lg border border-amber-200 bg-white cursor-pointer hover:bg-amber-50/50">
                      <input
                        type="checkbox"
                        checked={isCategoryAllSelected('DUPLICADO')}
                        onChange={() => toggleCategory('DUPLICADO')}
                        className="rounded border-amber-300 text-amber-600"
                      />
                      <CopyCheck className="w-4 h-4 text-amber-600 shrink-0" />
                      <span className="text-[11px] text-slate-800">
                        Selecionar <strong>{analysis.duplicates.length}</strong> duplicado(s)
                      </span>
                    </label>
                  )}

                  {analysis.nonBrazilPhones.length > 0 && (
                    <label className="flex items-center gap-2 p-2 rounded-lg border border-rose-200 bg-white cursor-pointer hover:bg-rose-50/50">
                      <input
                        type="checkbox"
                        checked={isCategoryAllSelected('TELEFONE_EXTERIOR')}
                        onChange={() => toggleCategory('TELEFONE_EXTERIOR')}
                        className="rounded border-rose-300 text-rose-600"
                      />
                      <Globe className="w-4 h-4 text-rose-600 shrink-0" />
                      <span className="text-[11px] text-slate-800">
                        Selecionar <strong>{analysis.nonBrazilPhones.length}</strong> telefone(s) fora do Brasil
                      </span>
                    </label>
                  )}
                </div>
              </div>

              {/* Filter Pills + Search + Select/Deselect All */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1">
                    {(
                      [
                        { key: 'TODOS', label: `Todos (${analysis.flagged.length})` },
                        { key: 'NAO_PF', label: `Não PF (${analysis.nonIndividual.length})` },
                        { key: 'JA_CLIENTE', label: `Já Clientes (${analysis.existingCustomers.length})` },
                        { key: 'NOME_ESTRANHO', label: `Nome Estranho (${analysis.strangeNames.length})` },
                        { key: 'DUPLICADO', label: `Duplicados (${analysis.duplicates.length})` },
                        { key: 'TELEFONE_EXTERIOR', label: `Fora do Brasil (${analysis.nonBrazilPhones.length})` },
                      ] as Array<{ key: 'TODOS' | ProspectQualityFlag; label: string }>
                    ).map(tab => (
                      <button
                        key={tab.key}
                        type="button"
                        onClick={() => setCategoryFilter(tab.key)}
                        className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border cursor-pointer transition-colors ${
                          categoryFilter === tab.key
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-2 w-full sm:w-auto min-w-0 shrink-0">
                    <div className="flex-1 sm:flex-initial sm:w-44 min-w-0">
                      <SearchInput
                        value={searchTerm}
                        onChange={setSearchTerm}
                        placeholder="Filtrar nome ou motivo..."
                        inputClassName="w-full h-7 pl-7 pr-6 py-0 text-[11px] bg-white border border-slate-300 rounded-md focus:outline-none focus:border-brand-500"
                        iconClassName="w-3 h-3 absolute left-2 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                        clearButtonClassName="absolute right-1.5 top-1/2 -translate-y-1/2 p-0.5 rounded-full text-slate-400 hover:text-slate-700 cursor-pointer"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedIds(
                          selectedIds.size === analysis.flagged.length
                            ? new Set()
                            : new Set(analysis.flagged.map(i => i.prospect.id))
                        )
                      }
                      className="text-[11px] font-semibold text-blue-700 hover:underline whitespace-nowrap cursor-pointer"
                    >
                      {selectedIds.size === analysis.flagged.length
                        ? 'Desmarcar todos'
                        : 'Selecionar todos'}
                    </button>
                  </div>
                </div>

                {/* Review Table */}
                <div className="overflow-auto max-h-64">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-slate-100 text-[10px] font-mono uppercase text-slate-600 sticky top-0">
                      <tr>
                        <th className="py-1.5 px-2.5 w-8">Elim.</th>
                        <th className="py-1.5 px-2.5">Nome</th>
                        <th className="py-1.5 px-2.5">Telefone</th>
                        <th className="py-1.5 px-2.5">Lote</th>
                        <th className="py-1.5 px-2.5">Motivos Identificados</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {visibleItems.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-5 text-center text-slate-400 italic">
                            Nenhum contato encontrado neste filtro.
                          </td>
                        </tr>
                      ) : (
                        visibleItems.map(item => {
                          const checked = selectedIds.has(item.prospect.id);
                          return (
                            <tr
                              key={item.prospect.id}
                              onClick={() => toggleItem(item.prospect.id)}
                              className={`cursor-pointer transition-colors ${
                                checked ? 'bg-rose-50/50' : 'hover:bg-slate-50'
                              }`}
                            >
                              <td className="py-1.5 px-2.5" onClick={e => e.stopPropagation()}>
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleItem(item.prospect.id)}
                                  aria-label={`Eliminar ${item.prospect.nome}`}
                                  className="rounded border-slate-300 text-rose-600 cursor-pointer"
                                />
                              </td>
                              <td className="py-1.5 px-2.5 font-semibold text-slate-900">
                                {item.prospect.nome}
                              </td>
                              <td className="py-1.5 px-2.5 font-mono text-slate-700 whitespace-nowrap">
                                {item.prospect.telefone}
                              </td>
                              <td className="py-1.5 px-2.5 text-slate-500 whitespace-nowrap">
                                {item.prospect.loteOrigem}
                              </td>
                              <td className="py-1.5 px-2.5">
                                <div className="flex flex-wrap items-center gap-1">
                                  {item.flags.map(flag => (
                                    <span
                                      key={flag}
                                      className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold border ${FLAG_META[flag].badgeCls}`}
                                    >
                                      {FLAG_META[flag].shortLabel}
                                    </span>
                                  ))}
                                  <span className="text-[11px] text-slate-600">
                                    {item.flagReasons.join(' • ')}
                                  </span>
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
                </>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="text-[11px] text-slate-500">
            {analysis.flagged.length > 0 || effectiveNormalizations.length > 0 ? (
              <span>
                {analysis.flagged.length > 0 && (
                  <>
                    {selectedIds.size} de {analysis.flagged.length} para remover •{' '}
                  </>
                )}
                {applyPhoneNormalization && effectiveNormalizations.length > 0 && (
                  <>
                    {effectiveNormalizations.length} WhatsApp para normalizar •{' '}
                  </>
                )}
                {analysis.cleanCount} limpo(s) preservado(s)
              </span>
            ) : (
              <span>Nenhum contato pendente de limpeza</span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleClose}
              disabled={processing}
              className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
            >
              {analysis.flagged.length === 0 && effectiveNormalizations.length === 0 ? 'Fechar' : 'Cancelar'}
            </button>

            {selectedIds.size === 0 &&
            applyPhoneNormalization &&
            effectiveNormalizations.length > 0 &&
            onNormalizeProspects ? (
              <button
                type="button"
                disabled={processing}
                onClick={() => void handleNormalizeOnly()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
              >
                <Phone className="w-3.5 h-3.5" />
                <span>
                  {processing
                    ? 'Normalizando...'
                    : `Normalizar ${effectiveNormalizations.length} WhatsApp`}
                </span>
              </button>
            ) : (
              analysis.flagged.length > 0 &&
              (canDelete ? (
                <button
                  type="button"
                  disabled={
                    processing ||
                    (selectedIds.size === 0 &&
                      !(applyPhoneNormalization && effectiveNormalizations.length > 0))
                  }
                  onClick={() => void handleEliminate()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>
                    {processing
                      ? 'Processando...'
                      : applyPhoneNormalization && effectiveNormalizations.length > 0
                        ? `Normalizar ${effectiveNormalizations.length} e Eliminar ${selectedIds.size}`
                        : `Eliminar ${selectedIds.size} Contato${selectedIds.size === 1 ? '' : 's'}`}
                  </span>
                </button>
              ) : (
                onMarkAsDoNotContact && (
                  <button
                    type="button"
                    disabled={
                      processing ||
                      (selectedIds.size === 0 &&
                        !(applyPhoneNormalization && effectiveNormalizations.length > 0))
                    }
                    onClick={() => void handleMoveDoNotContact()}
                    title="Exclusão definitiva requer perfil Admin; moverá para Não Contatar"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                  >
                    <span>
                      {processing
                        ? 'Processando...'
                        : applyPhoneNormalization && effectiveNormalizations.length > 0
                          ? `Normalizar ${effectiveNormalizations.length} e Mover ${selectedIds.size}`
                          : `Mover ${selectedIds.size} para Não Contatar`}
                    </span>
                  </button>
                )
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
