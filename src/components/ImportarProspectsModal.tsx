import React, { useMemo, useRef, useState } from 'react';
import { CrmProspect, Customer } from '../types';
import { normalizePhoneForWhatsApp } from '../services/whatsappAutomationService';
import {
  classifyProspectMatrix,
  detectProspectColumns,
  ParsedProspectCandidate,
  ProspectColumnMapping,
  ProspectQualityFlag,
  readSpreadsheetMatrix,
} from '../utils/prospectParser';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  ChevronDown,
  CopyCheck,
  FileSpreadsheet,
  Globe,
  Upload,
  UserX,
  Users,
  X,
} from 'lucide-react';

interface ImportarProspectsModalProps {
  isOpen: boolean;
  onClose: () => void;
  existingProspects: CrmProspect[];
  customers: Customer[];
  operatorName: string;
  onConfirmImport: (
    rows: Array<Omit<CrmProspect, 'id' | 'createdAt' | 'updatedAt'>>,
    options?: { overwriteDuplicates?: boolean }
  ) => Promise<void>;
}

const FLAG_META: Record<
  ProspectQualityFlag,
  { label: string; shortLabel: string; badgeCls: string; cardCls: string }
> = {
  DUPLICADO: {
    label: 'Duplicado',
    shortLabel: 'Duplicados',
    badgeCls: 'bg-amber-100 text-amber-800 border-amber-200',
    cardCls: 'bg-amber-50 border-amber-200 text-amber-900',
  },
  JA_CLIENTE: {
    label: 'Já na Base de Clientes',
    shortLabel: 'Já Clientes',
    badgeCls: 'bg-blue-100 text-blue-800 border-blue-200',
    cardCls: 'bg-blue-50 border-blue-200 text-blue-900',
  },
  NAO_PF: {
    label: 'Não Pessoa Física (PJ)',
    shortLabel: 'Não PF / PJ',
    badgeCls: 'bg-purple-100 text-purple-800 border-purple-200',
    cardCls: 'bg-purple-50 border-purple-200 text-purple-900',
  },
  TELEFONE_EXTERIOR: {
    label: 'Telefone fora do Brasil',
    shortLabel: 'Fora do Brasil',
    badgeCls: 'bg-rose-100 text-rose-800 border-rose-200',
    cardCls: 'bg-rose-50 border-rose-200 text-rose-900',
  },
  NOME_ESTRANHO: {
    label: 'Nome Estranho / Suspeito',
    shortLabel: 'Nome Estranho',
    badgeCls: 'bg-orange-100 text-orange-800 border-orange-200',
    cardCls: 'bg-orange-50 border-orange-200 text-orange-900',
  },
};

function candidateKey(c: ParsedProspectCandidate): string {
  return `${c.rowNumber}-${c.telefoneNormalizado}`;
}

function formatImportTimestampBR(date = new Date()): string {
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = date.getFullYear();
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy} ${hh}:${min}`;
}

export const ImportarProspectsModal: React.FC<ImportarProspectsModalProps> = ({
  isOpen,
  onClose,
  existingProspects,
  customers,
  operatorName,
  onConfirmImport,
}) => {
  const [selectedFileName, setSelectedFileName] = useState('');
  const [loteLabel, setLoteLabel] = useState('');
  const [matrix, setMatrix] = useState<string[][]>([]);
  const [mapping, setMapping] = useState<ProspectColumnMapping>({
    nameCol: 0,
    phoneCol: 1,
    headerRowIdx: 0,
  });
  const [selectedFlaggedKeys, setSelectedFlaggedKeys] = useState<Set<string>>(() => new Set());
  const [alertFilter, setAlertFilter] = useState<'TODOS' | ProspectQualityFlag>('TODOS');
  const [loadingParse, setLoadingParse] = useState(false);
  const [savingImport, setSavingImport] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const existingProspectByPhone = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of existingProspects) {
      if (p.telefoneNormalizado) map.set(p.telefoneNormalizado, p.nome);
    }
    return map;
  }, [existingProspects]);

  const existingCustomerByPhone = useMemo(() => {
    const map = new Map<string, { id: string; nome: string }>();
    for (const c of customers) {
      const norm = normalizePhoneForWhatsApp(c.telefone || '');
      if (norm) map.set(norm, { id: c.id, nome: c.nome });
    }
    return map;
  }, [customers]);

  const parseResult = useMemo(() => {
    if (matrix.length === 0) return null;
    return classifyProspectMatrix(
      matrix,
      mapping,
      existingProspectByPhone,
      existingCustomerByPhone
    );
  }, [matrix, mapping, existingProspectByPhone, existingCustomerByPhone]);

  if (!isOpen) return null;

  const resetState = () => {
    setSelectedFileName('');
    setLoteLabel('');
    setMatrix([]);
    setMapping({ nameCol: 0, phoneCol: 1, headerRowIdx: 0 });
    setSelectedFlaggedKeys(new Set());
    setAlertFilter('TODOS');
    setErrorMsg(null);
  };

  const handleClose = () => {
    if (savingImport) return;
    resetState();
    onClose();
  };

  const handleFileSelected = async (file?: File | null) => {
    if (!file) return;
    setErrorMsg(null);
    setLoadingParse(true);
    try {
      const rows = await readSpreadsheetMatrix(file);
      if (rows.length === 0) {
        setErrorMsg('A planilha está vazia ou não possui linhas válidas.');
        setMatrix([]);
        return;
      }
      const detected = detectProspectColumns(rows);
      const baseName = file.name.replace(/\.(xlsx|xls|csv)$/i, '').trim() || 'Planilha';
      setSelectedFileName(file.name);
      setLoteLabel(`${baseName} (${formatImportTimestampBR()})`);
      setMatrix(rows);
      setMapping(detected);
      setSelectedFlaggedKeys(new Set());
      setAlertFilter('TODOS');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Não foi possível ler a planilha. Verifique se é .xlsx, .xls ou .csv.');
      setMatrix([]);
    } finally {
      setLoadingParse(false);
    }
  };

  const selectedFlaggedCandidates = parseResult
    ? parseResult.flaggedCandidates.filter(c => selectedFlaggedKeys.has(candidateKey(c)))
    : [];

  const totalToImport = parseResult
    ? parseResult.validNew.length + selectedFlaggedCandidates.length
    : 0;

  const toggleFlaggedCandidate = (c: ParsedProspectCandidate) => {
    const k = candidateKey(c);
    setSelectedFlaggedKeys(prev => {
      const next = new Set(prev);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });
  };

  const getFlagGroupCandidates = (flag: ProspectQualityFlag): ParsedProspectCandidate[] => {
    if (!parseResult) return [];
    if (flag === 'DUPLICADO') return parseResult.duplicateCandidates;
    if (flag === 'JA_CLIENTE') return parseResult.matchedExistingCustomers;
    if (flag === 'NAO_PF') return parseResult.nonIndividualCandidates;
    if (flag === 'NOME_ESTRANHO') return parseResult.strangeNameCandidates;
    return parseResult.nonBrazilPhoneCandidates;
  };

  const isFlagGroupAllSelected = (flag: ProspectQualityFlag): boolean => {
    const group = getFlagGroupCandidates(flag);
    return group.length > 0 && group.every(c => selectedFlaggedKeys.has(candidateKey(c)));
  };

  const toggleFlagGroup = (flag: ProspectQualityFlag) => {
    const group = getFlagGroupCandidates(flag);
    if (group.length === 0) return;
    const allSelected = group.every(c => selectedFlaggedKeys.has(candidateKey(c)));
    setSelectedFlaggedKeys(prev => {
      const next = new Set(prev);
      for (const c of group) {
        const k = candidateKey(c);
        if (allSelected) next.delete(k);
        else next.add(k);
      }
      return next;
    });
  };

  const handleConfirm = async () => {
    if (!parseResult || totalToImport === 0) return;
    setSavingImport(true);
    setErrorMsg(null);
    try {
      const fallbackBase = selectedFileName.replace(/\.(xlsx|xls|csv)$/i, '').trim() || 'Planilha';
      const batchName = loteLabel.trim() || `${fallbackBase} (${formatImportTimestampBR()})`;
      const candidates = [...parseResult.validNew, ...selectedFlaggedCandidates];
      const hasSelectedDuplicates = selectedFlaggedCandidates.some(c =>
        c.flags.includes('DUPLICADO')
      );

      const payload: Array<Omit<CrmProspect, 'id' | 'createdAt' | 'updatedAt'>> = candidates.map(c => ({
        nome: c.nome,
        telefone: c.telefone,
        telefoneNormalizado: c.telefoneNormalizado,
        loteOrigem: batchName,
        status: 'NAO_CONTATADO',
        clienteExistenteId: c.existingCustomerId,
        observacoes: c.flagReasons.length > 0 ? `Importado com alerta: ${c.flagReasons.join('; ')}` : undefined,
        criadoPor: operatorName,
      }));
      await onConfirmImport(payload, { overwriteDuplicates: hasSelectedDuplicates });
      resetState();
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao importar contatos para o CRM.');
    } finally {
      setSavingImport(false);
    }
  };

  const visibleFlaggedRows = parseResult
    ? alertFilter === 'TODOS'
      ? parseResult.flaggedCandidates
      : parseResult.flaggedCandidates.filter(c => c.flags.includes(alertFilter))
    : [];

  const previewRows = parseResult
    ? [...parseResult.validNew, ...selectedFlaggedCandidates].slice(0, 15)
    : [];

  return (
    <div className="fixed inset-0 z-[70] bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4">
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-4xl max-h-[92dvh] flex flex-col overflow-hidden">
        <div className="px-4 py-3 bg-[#f8f9ff] border-b border-slate-200 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <FileSpreadsheet className="w-5 h-5 text-emerald-600 shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-900 truncate">
                Importar Lista de Prospecção (.xlsx / .csv)
              </h3>
              <p className="text-[11px] text-slate-500 truncate">
                Análise automática de duplicados, já clientes, PJ/empresas e telefones fora do Brasil.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Fechar modal"
            className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4 text-xs">
          {/* File Dropzone */}
          <div
            onDragOver={e => e.preventDefault()}
            onDrop={e => {
              e.preventDefault();
              void handleFileSelected(e.dataTransfer.files?.[0]);
            }}
            onClick={() => fileInputRef.current?.click()}
            className="border-2 border-dashed border-slate-300 hover:border-emerald-500 bg-slate-50/70 hover:bg-emerald-50/40 rounded-xl p-4 text-center cursor-pointer transition-colors"
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={e => void handleFileSelected(e.target.files?.[0])}
            />
            <Upload className="w-6 h-6 text-emerald-600 mx-auto mb-1.5" />
            <p className="font-bold text-slate-800">
              {loadingParse
                ? 'Analisando planilha...'
                : selectedFileName
                  ? `Arquivo selecionado: ${selectedFileName}`
                  : 'Clique ou arraste sua planilha (.xlsx, .xls ou .csv)'}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Colunas esperadas: Nome e Telefone/WhatsApp (com ou sem cabeçalho).
            </p>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {parseResult && (
            <>
              {/* Batch Label + Column Mapping */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 bg-slate-50 border border-slate-200 rounded-xl p-3">
                <div>
                  <label className="text-[11px] font-bold text-slate-700 block mb-1">
                    Nome do Lote
                  </label>
                  <input
                    type="text"
                    value={loteLabel}
                    onChange={e => setLoteLabel(e.target.value)}
                    placeholder="Ex: Feira_Abril"
                    className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-700 block mb-1">
                    Coluna do Nome
                  </label>
                  <div className="relative">
                    <select
                      value={mapping.nameCol}
                      onChange={e => {
                        setMapping(prev => ({ ...prev, nameCol: Number(e.target.value) }));
                        setSelectedFlaggedKeys(new Set());
                      }}
                      aria-label="Coluna do Nome"
                      className="w-full h-9 appearance-none bg-white border border-slate-300 rounded-lg pl-2.5 pr-7 text-xs cursor-pointer"
                    >
                      {parseResult.rawHeaders.map((hdr, idx) => (
                        <option key={idx} value={idx}>
                          {hdr}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
                  </div>
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-700 block mb-1">
                    Coluna do WhatsApp
                  </label>
                  <div className="relative">
                    <select
                      value={mapping.phoneCol}
                      onChange={e => {
                        setMapping(prev => ({ ...prev, phoneCol: Number(e.target.value) }));
                        setSelectedFlaggedKeys(new Set());
                      }}
                      aria-label="Coluna do WhatsApp"
                      className="w-full h-9 appearance-none bg-white border border-slate-300 rounded-lg pl-2.5 pr-7 text-xs cursor-pointer"
                    >
                      {parseResult.rawHeaders.map((hdr, idx) => (
                        <option key={idx} value={idx}>
                          {hdr}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
                  </div>
                </div>
              </div>

              {/* Header row toggle */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex items-center gap-2 text-[11px] text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={mapping.headerRowIdx === -1}
                    onChange={e => {
                      setMapping(prev => ({
                        ...prev,
                        headerRowIdx: e.target.checked ? -1 : 0,
                      }));
                      setSelectedFlaggedKeys(new Set());
                    }}
                    className="rounded border-slate-300 text-emerald-600"
                  />
                  <span>A planilha não possui linha de cabeçalho (importar a partir da linha 1)</span>
                </label>
                {parseResult.invalidRowsCount > 0 && (
                  <span className="text-[11px] font-mono text-slate-500">
                    {parseResult.invalidRowsCount} linha(s) ignorada(s) sem número discável (&lt;8 dígitos)
                  </span>
                )}
              </div>

              {/* 6-Card Quality Classification Summary */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200">
                  <span className="text-[10px] font-mono uppercase text-emerald-700 block">
                    Prontos PF Brasil
                  </span>
                  <span className="text-base font-mono font-bold text-emerald-900">
                    {parseResult.validNew.length}
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200">
                  <span className="text-[10px] font-mono uppercase text-amber-700 block">
                    Duplicados
                  </span>
                  <span className="text-base font-mono font-bold text-amber-900">
                    {parseResult.duplicateCandidates.length}
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-blue-50 border border-blue-200">
                  <span className="text-[10px] font-mono uppercase text-blue-700 block">
                    Já na Base Clientes
                  </span>
                  <span className="text-base font-mono font-bold text-blue-900">
                    {parseResult.matchedExistingCustomers.length}
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-purple-50 border border-purple-200">
                  <span className="text-[10px] font-mono uppercase text-purple-700 block">
                    Não Pessoa Física
                  </span>
                  <span className="text-base font-mono font-bold text-purple-900">
                    {parseResult.nonIndividualCandidates.length}
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-orange-50 border border-orange-200">
                  <span className="text-[10px] font-mono uppercase text-orange-700 block">
                    Nome Estranho
                  </span>
                  <span className="text-base font-mono font-bold text-orange-900">
                    {parseResult.strangeNameCandidates.length}
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200">
                  <span className="text-[10px] font-mono uppercase text-rose-700 block">
                    Fora do Brasil
                  </span>
                  <span className="text-base font-mono font-bold text-rose-900">
                    {parseResult.nonBrazilPhoneCandidates.length}
                  </span>
                </div>
              </div>

              {/* Quality Alerts & Import Confirmation Section */}
              {parseResult.flaggedCandidates.length > 0 && (
                <div className="border-2 border-amber-300 bg-amber-50/40 rounded-xl p-3 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      <div>
                        <h4 className="text-xs font-bold text-slate-900">
                          Análise de Qualidade: {parseResult.flaggedCandidates.length} item(ns) com alerta encontrado(s). Deseja importar algum destes itens?
                        </h4>
                        <p className="text-[11px] text-slate-600">
                          Por padrão, itens com alerta ficam desmarcados. Marque por categoria ou individualmente abaixo os que deseja incluir na importação.
                        </p>
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-white border border-amber-300 text-[11px] font-mono font-bold text-amber-900 shrink-0">
                      {selectedFlaggedCandidates.length} / {parseResult.flaggedCandidates.length} marcados
                    </span>
                  </div>

                  {/* Quick Category Confirmation Toggles */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {parseResult.duplicateCandidates.length > 0 && (
                      <label className="flex items-center gap-2 p-2 rounded-lg border border-amber-200 bg-white cursor-pointer hover:bg-amber-50/50">
                        <input
                          type="checkbox"
                          checked={isFlagGroupAllSelected('DUPLICADO')}
                          onChange={() => toggleFlagGroup('DUPLICADO')}
                          className="rounded border-amber-300 text-amber-600"
                        />
                        <CopyCheck className="w-4 h-4 text-amber-600 shrink-0" />
                        <span className="text-[11px] text-slate-800">
                          Importar <strong>{parseResult.duplicateCandidates.length}</strong> duplicado(s){' '}
                          <span className="text-slate-500">(atualiza o registro existente)</span>
                        </span>
                      </label>
                    )}

                    {parseResult.matchedExistingCustomers.length > 0 && (
                      <label className="flex items-center gap-2 p-2 rounded-lg border border-blue-200 bg-white cursor-pointer hover:bg-blue-50/50">
                        <input
                          type="checkbox"
                          checked={isFlagGroupAllSelected('JA_CLIENTE')}
                          onChange={() => toggleFlagGroup('JA_CLIENTE')}
                          className="rounded border-blue-300 text-blue-600"
                        />
                        <Users className="w-4 h-4 text-blue-600 shrink-0" />
                        <span className="text-[11px] text-slate-800">
                          Importar <strong>{parseResult.matchedExistingCustomers.length}</strong> que já são clientes
                        </span>
                      </label>
                    )}

                    {parseResult.nonIndividualCandidates.length > 0 && (
                      <label className="flex items-center gap-2 p-2 rounded-lg border border-purple-200 bg-white cursor-pointer hover:bg-purple-50/50">
                        <input
                          type="checkbox"
                          checked={isFlagGroupAllSelected('NAO_PF')}
                          onChange={() => toggleFlagGroup('NAO_PF')}
                          className="rounded border-purple-300 text-purple-600"
                        />
                        <Building2 className="w-4 h-4 text-purple-600 shrink-0" />
                        <span className="text-[11px] text-slate-800">
                          Importar <strong>{parseResult.nonIndividualCandidates.length}</strong> não Pessoa Física (PJ/empresas)
                        </span>
                      </label>
                    )}

                    {parseResult.nonBrazilPhoneCandidates.length > 0 && (
                      <label className="flex items-center gap-2 p-2 rounded-lg border border-rose-200 bg-white cursor-pointer hover:bg-rose-50/50">
                        <input
                          type="checkbox"
                          checked={isFlagGroupAllSelected('TELEFONE_EXTERIOR')}
                          onChange={() => toggleFlagGroup('TELEFONE_EXTERIOR')}
                          className="rounded border-rose-300 text-rose-600"
                        />
                        <Globe className="w-4 h-4 text-rose-600 shrink-0" />
                        <span className="text-[11px] text-slate-800">
                          Importar <strong>{parseResult.nonBrazilPhoneCandidates.length}</strong> telefone(s) fora do Brasil
                        </span>
                      </label>
                    )}

                    {parseResult.strangeNameCandidates.length > 0 && (
                      <label className="flex items-center gap-2 p-2 rounded-lg border border-orange-200 bg-white cursor-pointer hover:bg-orange-50/50">
                        <input
                          type="checkbox"
                          checked={isFlagGroupAllSelected('NOME_ESTRANHO')}
                          onChange={() => toggleFlagGroup('NOME_ESTRANHO')}
                          className="rounded border-orange-300 text-orange-600"
                        />
                        <UserX className="w-4 h-4 text-orange-600 shrink-0" />
                        <span className="text-[11px] text-slate-800">
                          Importar <strong>{parseResult.strangeNameCandidates.length}</strong> com nome estranho/suspeito
                        </span>
                      </label>
                    )}
                  </div>

                  {/* Filter Pills + Per-Item Table */}
                  <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                    <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1">
                        {(
                          [
                            { key: 'TODOS', label: `Todos (${parseResult.flaggedCandidates.length})` },
                            { key: 'DUPLICADO', label: `Duplicados (${parseResult.duplicateCandidates.length})` },
                            { key: 'JA_CLIENTE', label: `Já Clientes (${parseResult.matchedExistingCustomers.length})` },
                            { key: 'NAO_PF', label: `Não PF (${parseResult.nonIndividualCandidates.length})` },
                            { key: 'NOME_ESTRANHO', label: `Nome Estranho (${parseResult.strangeNameCandidates.length})` },
                            { key: 'TELEFONE_EXTERIOR', label: `Fora do Brasil (${parseResult.nonBrazilPhoneCandidates.length})` },
                          ] as Array<{ key: 'TODOS' | ProspectQualityFlag; label: string }>
                        ).map(tab => (
                          <button
                            key={tab.key}
                            type="button"
                            onClick={() => setAlertFilter(tab.key)}
                            className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border cursor-pointer transition-colors ${
                              alertFilter === tab.key
                                ? 'bg-slate-900 text-white border-slate-900'
                                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                            }`}
                          >
                            {tab.label}
                          </button>
                        ))}
                      </div>
                      {selectedFlaggedKeys.size > 0 && (
                        <button
                          type="button"
                          onClick={() => setSelectedFlaggedKeys(new Set())}
                          className="text-[11px] font-semibold text-rose-600 hover:underline cursor-pointer"
                        >
                          Desmarcar todos
                        </button>
                      )}
                    </div>

                    <div className="overflow-auto max-h-56">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead className="bg-slate-100 text-[10px] font-mono uppercase text-slate-600 sticky top-0">
                          <tr>
                            <th className="py-1.5 px-2.5 w-8">Imp.</th>
                            <th className="py-1.5 px-2.5">Linha</th>
                            <th className="py-1.5 px-2.5">Nome</th>
                            <th className="py-1.5 px-2.5">Telefone</th>
                            <th className="py-1.5 px-2.5">Alertas Identificados</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {visibleFlaggedRows.length === 0 ? (
                            <tr>
                              <td colSpan={5} className="py-5 text-center text-slate-400 italic">
                                Nenhum item nesta categoria.
                              </td>
                            </tr>
                          ) : (
                            visibleFlaggedRows.map(c => {
                              const k = candidateKey(c);
                              const checked = selectedFlaggedKeys.has(k);
                              return (
                                <tr
                                  key={k}
                                  onClick={() => toggleFlaggedCandidate(c)}
                                  className={`cursor-pointer transition-colors ${
                                    checked ? 'bg-emerald-50/50' : 'hover:bg-slate-50'
                                  }`}
                                >
                                  <td className="py-1.5 px-2.5" onClick={e => e.stopPropagation()}>
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={() => toggleFlaggedCandidate(c)}
                                      aria-label={`Importar ${c.nome}`}
                                      className="rounded border-slate-300 text-emerald-600 cursor-pointer"
                                    />
                                  </td>
                                  <td className="py-1.5 px-2.5 font-mono text-slate-500">#{c.rowNumber}</td>
                                  <td className="py-1.5 px-2.5 font-semibold text-slate-900">{c.nome}</td>
                                  <td className="py-1.5 px-2.5 font-mono text-slate-700 whitespace-nowrap">
                                    {c.telefone}
                                  </td>
                                  <td className="py-1.5 px-2.5">
                                    <div className="flex flex-wrap items-center gap-1">
                                      {c.flags.map(flag => (
                                        <span
                                          key={flag}
                                          className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold border ${FLAG_META[flag].badgeCls}`}
                                        >
                                          {FLAG_META[flag].shortLabel}
                                        </span>
                                      ))}
                                      <span className="text-[11px] text-slate-600">
                                        {c.flagReasons.join(' • ')}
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
                </div>
              )}

              {/* Preview Table of Clean + Opted-In Contacts */}
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-[11px] font-bold text-slate-700">
                  <span>
                    Prévia dos Contatos a Importar ({previewRows.length} de {totalToImport})
                  </span>
                  {totalToImport > 0 && (
                    <span className="inline-flex items-center gap-1 text-emerald-700">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Prontos para importar
                    </span>
                  )}
                </div>
                <div className="overflow-x-auto max-h-44">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-slate-100 text-[10px] font-mono uppercase text-slate-600 sticky top-0">
                      <tr>
                        <th className="py-1.5 px-3">Linha</th>
                        <th className="py-1.5 px-3">Nome</th>
                        <th className="py-1.5 px-3">WhatsApp</th>
                        <th className="py-1.5 px-3">Classificação</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {previewRows.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="py-6 text-center text-slate-400 italic">
                            Nenhum contato selecionado para importar.
                          </td>
                        </tr>
                      ) : (
                        previewRows.map(c => (
                          <tr key={`prev-${candidateKey(c)}`}>
                            <td className="py-1.5 px-3 font-mono text-slate-500">#{c.rowNumber}</td>
                            <td className="py-1.5 px-3 font-semibold text-slate-900">{c.nome}</td>
                            <td className="py-1.5 px-3 font-mono text-emerald-700">{c.telefone}</td>
                            <td className="py-1.5 px-3 text-[11px] text-slate-500">
                              {c.flags.length === 0 ? (
                                <span className="text-emerald-700 font-semibold">Novo PF Brasil</span>
                              ) : (
                                <span className="text-amber-700 font-semibold">
                                  Confirmado ({c.flagReasons.join(', ')})
                                </span>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>

        <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="text-[11px] text-slate-500">
            {parseResult && (
              <span>
                {parseResult.validNew.length} novo(s) + {selectedFlaggedCandidates.length} com alerta confirmado(s)
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleClose}
              className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={savingImport || totalToImport === 0}
              onClick={() => void handleConfirm()}
              className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
            >
              {savingImport
                ? 'Importando...'
                : `Importar ${totalToImport} Contato${totalToImport === 1 ? '' : 's'}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
