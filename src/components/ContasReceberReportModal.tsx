import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Calendar, ChevronDown, Wallet } from 'lucide-react';
import {
  ReportFiltersCard,
  ReportFormat,
  ReportKpiItem,
  ReportModalShell,
  ReportOrganizationCard,
  ReportOrientation,
  ReportOutputStrip,
  ReportPdfPreviewFrame,
  ReportSortDirection,
} from './ReportModalShell';
import { SearchInput } from './SearchInput';
import { TabularReportPreviewTable } from './TabularReportPreviewTable';
import {
  FinancialPaymentChannel,
  Order,
  OrderFinancialRecord,
  StoreUnit,
} from '../types';
import { toLocalDateInput } from '../utils/financialReconciliation';
import {
  ReceivableFilterCriterion,
  ReceivableSubFilter,
  buildOpenReceivables,
} from '../utils/receivables';
import {
  AgingFilter,
  DEFAULT_RECEIVABLES_COLUMNS,
  OrderDeliveryFilter,
  PeriodPreset,
  RECEIVABLES_GROUP_OPTIONS,
  RECEIVABLES_REPORT_COLUMNS,
  RECEIVABLES_SORT_OPTIONS,
  ReceivablesReportColumnKey,
  ReceivablesReportGroupBy,
  ReceivablesReportSortBy,
  buildReceivablesTabularReportData,
  computeReceivablesKpis,
  filterAndSortReceivables,
} from '../utils/receivablesReportBuilder';
import { TabularReportData } from '../utils/tabularReportTypes';

export type {
  ReceivablesReportColumnKey,
  ReceivablesReportGroupBy,
  ReceivablesReportSortBy,
};

interface ContasReceberReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  orders: Order[];
  units: StoreUnit[];
  financialRecords: OrderFinancialRecord[];
  financialChannels: FinancialPaymentChannel[];
  activeUnitId: string;
  initialCriterion?: ReceivableFilterCriterion;
  initialSubFilter?: ReceivableSubFilter;
}

export const ContasReceberReportModal: React.FC<ContasReceberReportModalProps> = ({
  isOpen,
  onClose,
  orders,
  units,
  financialRecords,
  financialChannels,
  activeUnitId,
  initialCriterion = 'FINANCEIRO_SALDO',
  initialSubFilter = 'TODOS',
}) => {
  const [step, setStep] = useState<'config' | 'preview'>('config');
  const [format, setFormat] = useState<ReportFormat>('PDF');
  const [orientation, setOrientation] = useState<ReportOrientation>('landscape');
  const [criterion, setCriterion] = useState<ReceivableFilterCriterion>(initialCriterion);
  const [subFilter, setSubFilter] = useState<ReceivableSubFilter>(initialSubFilter);
  const [agingFilter, setAgingFilter] = useState<AgingFilter>('TODOS');
  const [orderDeliveryFilter, setOrderDeliveryFilter] = useState<OrderDeliveryFilter>('TODOS');
  const [unitFilter, setUnitFilter] = useState<string>(
    activeUnitId !== 'all' ? activeUnitId : 'TODAS'
  );
  const [periodPreset, setPeriodPreset] = useState<PeriodPreset>('TODOS');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [groupBy, setGroupBy] = useState<ReceivablesReportGroupBy>('unidadeOrigem');
  const [sortBy, setSortBy] = useState<ReceivablesReportSortBy>('atraso');
  const [sortDirection, setSortDirection] = useState<ReportSortDirection>('desc');
  const [selectedColumns, setSelectedColumns] = useState<ReceivablesReportColumnKey[]>(
    DEFAULT_RECEIVABLES_COLUMNS
  );
  const [includeSummaryInPdf, setIncludeSummaryInPdf] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [previewTab, setPreviewTab] = useState<'main' | 'summary'>('main');
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null);
  const pdfBlobRef = useRef<Blob | null>(null);
  const xlsxBufferRef = useRef<Uint8Array | null>(null);

  const clearPreviewArtifacts = useCallback(() => {
    setPdfPreviewUrl(prev => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    pdfBlobRef.current = null;
    xlsxBufferRef.current = null;
  }, []);

  useEffect(() => {
    if (!isOpen) {
      clearPreviewArtifacts();
      return;
    }
    setStep('config');
    setPreviewTab('main');
    setCriterion(initialCriterion);
    setSubFilter(initialSubFilter);
    setUnitFilter(activeUnitId !== 'all' ? activeUnitId : 'TODAS');
  }, [isOpen, initialCriterion, initialSubFilter, activeUnitId, clearPreviewArtifacts]);

  useEffect(() => () => clearPreviewArtifacts(), [clearPreviewArtifacts]);

  const applyPeriodPreset = (preset: PeriodPreset) => {
    setPeriodPreset(preset);
    if (preset === 'TODOS') {
      setStartDate('');
      setEndDate('');
      return;
    }
    const today = new Date();
    const todayStr = toLocalDateInput(today);
    if (preset === 'MES_ATUAL') {
      const monthStart = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(
        2,
        '0'
      )}-01`;
      setStartDate(monthStart);
      setEndDate(todayStr);
      return;
    }
    if (preset === 'ULTIMOS_30_DIAS') {
      const past = new Date(today);
      past.setDate(past.getDate() - 30);
      setStartDate(toLocalDateInput(past));
      setEndDate(todayStr);
    }
  };

  const baseReceivables = useMemo(
    () =>
      buildOpenReceivables({
        orders,
        units,
        financialRecords,
        financialChannels,
        criterion,
      }),
    [orders, units, financialRecords, financialChannels, criterion]
  );

  const isInvalidDateRange = Boolean(startDate && endDate && startDate > endDate);

  const sortedItems = useMemo(
    () =>
      filterAndSortReceivables({
        baseReceivables,
        unitFilter,
        subFilter,
        agingFilter,
        orderDeliveryFilter,
        startDate,
        endDate,
        isInvalidDateRange,
        searchTerm,
        sortBy,
        sortDirection,
      }),
    [
      baseReceivables,
      unitFilter,
      subFilter,
      agingFilter,
      orderDeliveryFilter,
      startDate,
      endDate,
      isInvalidDateRange,
      searchTerm,
      sortBy,
      sortDirection,
    ]
  );

  const reportData: TabularReportData<ReceivablesReportColumnKey> | null = useMemo(() => {
    if (!isOpen) return null;
    return buildReceivablesTabularReportData({
      sortedItems,
      selectedColumns,
      groupBy,
      sortBy,
      sortDirection,
      criterion,
      unitFilter,
      units,
      subFilter,
      agingFilter,
      orderDeliveryFilter,
      startDate,
      endDate,
      searchTerm,
      orientation,
      includeSummaryInPdf,
    });
  }, [
    isOpen,
    sortedItems,
    selectedColumns,
    groupBy,
    sortBy,
    sortDirection,
    criterion,
    unitFilter,
    units,
    subFilter,
    agingFilter,
    orderDeliveryFilter,
    startDate,
    endDate,
    searchTerm,
    orientation,
    includeSummaryInPdf,
  ]);

  const handleOpenPreview = async () => {
    if (!reportData || selectedColumns.length === 0 || isInvalidDateRange || exporting) return;
    setExporting(true);
    clearPreviewArtifacts();
    try {
      if (format === 'PDF') {
        const { buildTabularReportPdfBlob } = await import('../utils/tabularReportPdf');
        const blob = await buildTabularReportPdfBlob(reportData);
        pdfBlobRef.current = blob;
        setPdfPreviewUrl(URL.createObjectURL(blob));
      } else {
        const { buildTabularReportXlsxBuffer } = await import('../utils/tabularReportExcel');
        const buffer = buildTabularReportXlsxBuffer(reportData);
        xlsxBufferRef.current = buffer;
        setPreviewTab('main');
      }
      setStep('preview');
    } finally {
      setExporting(false);
    }
  };

  const handleBackToConfig = () => {
    clearPreviewArtifacts();
    setStep('config');
  };

  const handleConfirmDownload = async () => {
    if (!reportData || exporting) return;
    setExporting(true);
    try {
      if (format === 'PDF' && pdfBlobRef.current) {
        const { downloadTabularReportPdfBlob } = await import('../utils/tabularReportPdf');
        downloadTabularReportPdfBlob(pdfBlobRef.current, reportData.filePrefix);
      } else if (format === 'XLSX' && xlsxBufferRef.current) {
        const { downloadTabularReportExcelBuffer } = await import('../utils/tabularReportExcel');
        downloadTabularReportExcelBuffer(xlsxBufferRef.current, reportData.filePrefix);
      }
      onClose();
    } finally {
      setExporting(false);
    }
  };

  const kpis: ReportKpiItem[] = useMemo(
    () => computeReceivablesKpis(sortedItems, criterion),
    [sortedItems, criterion]
  );

  const hasClearableFilters =
    subFilter !== 'TODOS' ||
    agingFilter !== 'TODOS' ||
    orderDeliveryFilter !== 'TODOS' ||
    unitFilter !== 'TODAS' ||
    periodPreset !== 'TODOS' ||
    Boolean(startDate) ||
    Boolean(endDate) ||
    Boolean(searchTerm.trim());

  const handleClearFilters = () => {
    setSubFilter('TODOS');
    setAgingFilter('TODOS');
    setOrderDeliveryFilter('TODOS');
    setUnitFilter('TODAS');
    applyPeriodPreset('TODOS');
    setSearchTerm('');
  };

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <ReportModalShell
      isOpen={isOpen}
      onClose={onClose}
      step={step}
      title="Relatório de Contas a Receber Abertas"
      configSubtitle="Saldo Financeiro (padrão) ou Situação do Pedido, agrupado por Unidade de Origem"
      format={format}
      orientation={orientation}
      busy={exporting}
      canPreview={sortedItems.length > 0 && selectedColumns.length > 0 && !isInvalidDateRange}
      kpis={kpis}
      onOpenPreview={() => void handleOpenPreview()}
      onBackToConfig={handleBackToConfig}
      onConfirmDownload={() => void handleConfirmDownload()}
    >
      {step === 'preview' && reportData ? (
        format === 'PDF' && pdfPreviewUrl ? (
          <ReportPdfPreviewFrame
            pdfUrl={pdfPreviewUrl}
            iframeTitle="Prévia do Relatório de Contas a Receber PDF"
            fallbackContent={
              <TabularReportPreviewTable
                data={reportData}
                format={format}
                activeTab={previewTab}
                onTabChange={setPreviewTab}
              />
            }
          />
        ) : (
          <TabularReportPreviewTable
            data={reportData}
            format={format}
            activeTab={previewTab}
            onTabChange={setPreviewTab}
          />
        )
      ) : (
        <div className="space-y-3 min-w-0">
          {/* 1. Formato + Orientação A4 */}
          <ReportOutputStrip
            format={format}
            onFormatChange={setFormat}
            orientation={orientation}
            onOrientationChange={setOrientation}
            selectedColumnsCount={selectedColumns.length}
          />

          {/* 2. Filtros */}
          <ReportFiltersCard
            hasClearableFilters={hasClearableFilters}
            onClearFilters={handleClearFilters}
            showScopeToggle={false}
            scope="all"
            filteredCount={sortedItems.length}
            totalCount={baseReceivables.length}
            onScopeChange={() => {}}
          >
            {/* Critério de Origem */}
            <div className="space-y-1.5 pb-2.5 border-b border-slate-100 min-w-0">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-800">
                <Wallet className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                <span>Critério de Contas Abertas</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setCriterion('FINANCEIRO_SALDO')}
                  className={`px-3 py-2 rounded-lg border text-left transition-all cursor-pointer min-w-0 ${
                    criterion === 'FINANCEIRO_SALDO'
                      ? 'bg-emerald-50 border-emerald-500 text-emerald-950 shadow-2xs'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <div className="text-[11px] font-bold">Saldo a Pagar (Financeiro)</div>
                  <div className="text-[10px] opacity-80">
                    Pedidos com saldo devedor &gt; R$ 0,00 nos lançamentos do Financeiro
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setCriterion('PEDIDO_STATUS')}
                  className={`px-3 py-2 rounded-lg border text-left transition-all cursor-pointer min-w-0 ${
                    criterion === 'PEDIDO_STATUS'
                      ? 'bg-emerald-50 border-emerald-500 text-emerald-950 shadow-2xs'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <div className="text-[11px] font-bold">Situação do Pagamento (Editar Pedido)</div>
                  <div className="text-[10px] opacity-80">
                    Pedidos marcados como Pendente ou Sinal na tela do pedido
                  </div>
                </button>
              </div>
            </div>

            {/* Período (Data Combinada / Entrega) */}
            <div className="space-y-2 min-w-0">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-800">
                <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span>Período (Data Combinada / Entrega)</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {([
                  { id: 'TODOS', label: 'Todo o período' },
                  { id: 'MES_ATUAL', label: 'Mês atual' },
                  { id: 'ULTIMOS_30_DIAS', label: 'Últimos 30 dias' },
                  { id: 'PERSONALIZADO', label: 'Personalizado' },
                ] as const).map(p => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => applyPeriodPreset(p.id)}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer ${
                      periodPreset === p.id
                        ? 'bg-brand-600 text-white border-brand-600 shadow-2xs'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              {periodPreset === 'PERSONALIZADO' && (
                <div className="grid grid-cols-2 gap-2 min-w-0">
                  <div className="min-w-0">
                    <span className="block text-[10px] font-semibold text-slate-500 mb-0.5">De</span>
                    <input
                      type="date"
                      value={startDate}
                      onChange={e => setStartDate(e.target.value)}
                      aria-label="Data inicial de entrega"
                      className="w-full min-w-0 max-w-full h-9 bg-white border border-slate-300 rounded-lg px-2 sm:px-2.5 font-mono text-xs text-slate-800 focus:outline-none focus:border-brand-500"
                    />
                  </div>
                  <div className="min-w-0">
                    <span className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                      Até
                    </span>
                    <input
                      type="date"
                      value={endDate}
                      onChange={e => setEndDate(e.target.value)}
                      aria-label="Data final de entrega"
                      className="w-full min-w-0 max-w-full h-9 bg-white border border-slate-300 rounded-lg px-2 sm:px-2.5 font-mono text-xs text-slate-800 focus:outline-none focus:border-brand-500"
                    />
                  </div>
                </div>
              )}
              {isInvalidDateRange && (
                <p className="text-[11px] font-semibold text-rose-600">
                  A data inicial não pode ser maior que a data final.
                </p>
              )}
            </div>

            {/* Unidade + Situação + Vencimento + Status Pedido + Busca */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2.5 border-t border-slate-100 min-w-0">
              <div className="min-w-0">
                <span className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                  Unidade (Origem ou Destino)
                </span>
                <div className="relative flex items-center h-9 bg-white border border-slate-300 rounded-lg pl-3 pr-8 overflow-hidden">
                  <select
                    aria-label="Filtrar por unidade"
                    value={unitFilter}
                    onChange={e => setUnitFilter(e.target.value)}
                    className="w-full min-w-0 truncate appearance-none bg-transparent py-1 text-xs leading-normal font-semibold text-slate-800 outline-none cursor-pointer"
                  >
                    <option value="TODAS">Todas as Unidades</option>
                    {units
                      .filter(u => u.ativo)
                      .map(u => (
                        <option key={u.id} value={u.id}>
                          {u.nome}
                        </option>
                      ))}
                  </select>
                  <ChevronDown className="w-4 h-4 text-slate-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                </div>
              </div>

              <div className="min-w-0">
                <span className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                  Situação em Aberto
                </span>
                <div className="relative flex items-center h-9 bg-white border border-slate-300 rounded-lg pl-3 pr-8 overflow-hidden">
                  <select
                    aria-label="Filtrar por situação em aberto"
                    value={subFilter}
                    onChange={e => setSubFilter(e.target.value as ReceivableSubFilter)}
                    className="w-full min-w-0 truncate appearance-none bg-transparent py-1 text-xs leading-normal font-semibold text-slate-800 outline-none cursor-pointer"
                  >
                    <option value="TODOS">Todos em Aberto</option>
                    <option value="PENDENTE">
                      {criterion === 'FINANCEIRO_SALDO' ? 'Sem Extrato / Zero Pago' : 'Pendente'}
                    </option>
                    <option value="SINAL">
                      {criterion === 'FINANCEIRO_SALDO'
                        ? 'Parcial (Com Lançamento)'
                        : 'Sinal (Parcial)'}
                    </option>
                  </select>
                  <ChevronDown className="w-4 h-4 text-slate-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                </div>
              </div>

              <div className="min-w-0">
                <span className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                  Vencimento / Atraso
                </span>
                <div className="relative flex items-center h-9 bg-white border border-slate-300 rounded-lg pl-3 pr-8 overflow-hidden">
                  <select
                    aria-label="Filtrar por vencimento"
                    value={agingFilter}
                    onChange={e => setAgingFilter(e.target.value as AgingFilter)}
                    className="w-full min-w-0 truncate appearance-none bg-transparent py-1 text-xs leading-normal font-semibold text-slate-800 outline-none cursor-pointer"
                  >
                    <option value="TODOS">Todos os Vencimentos</option>
                    <option value="VENCIDOS">Somente Vencidos (Em Atraso)</option>
                    <option value="HOJE">Vence Hoje</option>
                    <option value="A_VENCER">A Vencer</option>
                  </select>
                  <ChevronDown className="w-4 h-4 text-slate-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                </div>
              </div>

              <div className="min-w-0">
                <span className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                  Entrega do Pedido
                </span>
                <div className="relative flex items-center h-9 bg-white border border-slate-300 rounded-lg pl-3 pr-8 overflow-hidden">
                  <select
                    aria-label="Filtrar por status de entrega"
                    value={orderDeliveryFilter}
                    onChange={e => setOrderDeliveryFilter(e.target.value as OrderDeliveryFilter)}
                    className="w-full min-w-0 truncate appearance-none bg-transparent py-1 text-xs leading-normal font-semibold text-slate-800 outline-none cursor-pointer"
                  >
                    <option value="TODOS">Todos os Status</option>
                    <option value="ENTREGUES">Já Entregues</option>
                    <option value="NAO_ENTREGUES">Ainda Não Entregues</option>
                  </select>
                  <ChevronDown className="w-4 h-4 text-slate-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                </div>
              </div>

              <div className="sm:col-span-2 min-w-0">
                <SearchInput
                  value={searchTerm}
                  onChange={setSearchTerm}
                  placeholder="Buscar cliente, nº pedido ou telefone..."
                />
              </div>
            </div>
          </ReportFiltersCard>

          {/* 3. Organização e Colunas */}
          <ReportOrganizationCard
            groupBy={groupBy}
            onGroupByChange={val => setGroupBy(val)}
            groupOptions={RECEIVABLES_GROUP_OPTIONS}
            sortBy={sortBy}
            onSortByChange={val => setSortBy(val)}
            sortOptions={RECEIVABLES_SORT_OPTIONS}
            sortDirection={sortDirection}
            onToggleSortDirection={() =>
              setSortDirection(prev => (prev === 'asc' ? 'desc' : 'asc'))
            }
            columns={RECEIVABLES_REPORT_COLUMNS}
            defaultColumns={DEFAULT_RECEIVABLES_COLUMNS}
            selectedColumns={selectedColumns}
            onSelectedColumnsChange={setSelectedColumns}
            optionalColumnsTitle="Colunas Adicionais (Origem, NF-Unidade, Status, Datas, Conciliação e NF)"
            extraOption={
              format === 'PDF' ? (
                <label className="flex items-center gap-2 text-[11px] font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeSummaryInPdf}
                    onChange={e => setIncludeSummaryInPdf(e.target.checked)}
                    className="rounded border-slate-300 text-brand-600 focus:ring-brand-500 cursor-pointer"
                  />
                  <span>Incluir tabela de Resumo por Unidade de Origem ao final do PDF</span>
                </label>
              ) : undefined
            }
          />
        </div>
      )}
    </ReportModalShell>,
    document.body
  );
};
