import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, ChevronDown } from 'lucide-react';
import {
  ReportFiltersCard,
  ReportFormat,
  ReportKpiItem,
  ReportModalShell,
  ReportOrganizationCard,
  ReportOrientation,
  ReportOutputStrip,
  ReportPdfPreviewFrame,
  ReportPreviewBanner,
  ReportSortDirection,
} from './ReportModalShell';
import { Customer, Order, Product, StoreUnit } from '../types';
import { extractLocalDateYyyyMmDd } from '../utils/deliveryTimeRange';
import { resolveOrderBillingUnitId } from '../utils/faturamentoReportData';
import { resolveOrderRegion } from '../utils/orderRegion';
import {
  DEFAULT_ENTREGAS_REPORT_COLUMNS,
  ENTREGAS_REPORT_COLUMNS,
  ENTREGAS_REPORT_GROUP_OPTIONS,
  ENTREGAS_REPORT_SORT_OPTIONS,
  EntregasReportColumnKey,
  EntregasReportData,
  EntregasReportGroupBy,
  EntregasReportModalityFilter,
  EntregasReportSortBy,
  EntregasReportStatusFilter,
  EntregasReportTone,
  buildEntregasReportData,
  computeEntregasColumnWidthsMm,
  getEntregasCellText,
  getEntregasCombinedParts,
} from '../utils/entregasReportData';

export type {
  EntregasReportColumnKey,
  EntregasReportGroupBy,
  EntregasReportModalityFilter,
  EntregasReportSortBy,
};

interface EntregasReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  allDeliveries: Order[];
  filteredDeliveries: Order[];
  products: Product[];
  units: StoreUnit[];
  customers: Customer[];
  initialDateFilter:
    | 'TODAS'
    | 'ATRASADOS'
    | 'HOJE'
    | 'AMANHA'
    | 'PROXIMOS_7_DIAS'
    | 'DATA';
  initialCustomDate: string;
  initialStatusFilter:
    | 'SEM_ENTREGUES'
    | 'SO_ENTREGUES'
    | 'SO_CANCELADOS'
    | 'SEM_CANCELADOS'
    | 'SEM_FILTRO';
  initialGroupBy: 'LOJA_DATA_TURNO' | 'LOJA' | 'REGIAO' | 'STATUS' | 'NENHUM';
  initialDestinationUnitId?: string;
  searchTerm: string;
}

type DatePresetKey =
  | 'TODOS'
  | 'HOJE'
  | 'AMANHA'
  | 'PROXIMOS_7_DIAS'
  | 'ESTE_MES'
  | 'PERSONALIZADO';

interface DatePresetOption {
  value: DatePresetKey;
  label: string;
  start?: string;
  end?: string;
}

function toLocalYyyyMmDd(date: Date): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function getDatePresetOptions(): DatePresetOption[] {
  const now = new Date();
  const today = toLocalYyyyMmDd(now);
  const tomorrow = toLocalYyyyMmDd(
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  );
  const next7End = toLocalYyyyMmDd(
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + 6)
  );
  const monthStart = toLocalYyyyMmDd(new Date(now.getFullYear(), now.getMonth(), 1));
  const monthEnd = toLocalYyyyMmDd(new Date(now.getFullYear(), now.getMonth() + 1, 0));

  return [
    { value: 'TODOS', label: 'Todo o período', start: '', end: '' },
    { value: 'HOJE', label: 'Hoje', start: today, end: today },
    { value: 'AMANHA', label: 'Amanhã', start: tomorrow, end: tomorrow },
    { value: 'PROXIMOS_7_DIAS', label: 'Próximos 7 dias', start: today, end: next7End },
    { value: 'ESTE_MES', label: 'Este mês', start: monthStart, end: monthEnd },
    { value: 'PERSONALIZADO', label: 'Período personalizado...' },
  ];
}

function mapInitialStatusFilter(
  initialStatusFilter: EntregasReportModalProps['initialStatusFilter']
): EntregasReportStatusFilter {
  switch (initialStatusFilter) {
    case 'SEM_ENTREGUES':
      return 'SEM_ENTREGUES';
    case 'SO_ENTREGUES':
      return 'ENTREGUE';
    case 'SO_CANCELADOS':
      return 'CANCELADO';
    case 'SEM_CANCELADOS':
      return 'SEM_CANCELADOS';
    default:
      return 'TODOS';
  }
}

const BADGE_CLASSES: Record<EntregasReportTone, string> = {
  slate: 'bg-slate-100 text-slate-700 border-slate-300',
  emerald: 'bg-emerald-100 text-emerald-800 border-emerald-300',
  teal: 'bg-teal-100 text-teal-800 border-teal-300',
  blue: 'bg-blue-100 text-blue-800 border-blue-300',
  indigo: 'bg-indigo-100 text-indigo-800 border-indigo-300',
  amber: 'bg-amber-100 text-amber-800 border-amber-300',
  rose: 'bg-rose-100 text-rose-800 border-rose-300',
};

function resolveCombinedToneTailwindClass(
  tone: EntregasReportTone | undefined,
  isPrimary: boolean,
  isBold: boolean
): string {
  switch (tone) {
    case 'emerald':
      return 'text-emerald-700';
    case 'teal':
      return 'text-teal-700';
    case 'blue':
      return 'text-blue-700';
    case 'indigo':
      return 'text-indigo-800';
    case 'amber':
      return 'text-amber-800';
    case 'rose':
      return 'text-rose-700';
    case 'slate':
    default:
      if (isPrimary) {
        return isBold ? 'text-slate-900' : 'text-slate-800';
      }
      return 'text-slate-500';
  }
}

export const EntregasReportModal: React.FC<EntregasReportModalProps> = ({
  isOpen,
  onClose,
  allDeliveries,
  filteredDeliveries,
  products,
  units,
  customers,
  initialDateFilter,
  initialCustomDate,
  initialStatusFilter,
  initialDestinationUnitId = 'TODAS',
  searchTerm,
}) => {
  const [scope, setScope] = useState<'filtered' | 'all'>('filtered');
  const [format, setFormat] = useState<ReportFormat>('PDF');
  const [orientation, setOrientation] = useState<ReportOrientation>('landscape');
  const [modalityFilter, setModalityFilter] = useState<EntregasReportModalityFilter>('AMBOS');
  const [datePreset, setDatePreset] = useState<DatePresetKey>('TODOS');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [statusFilter, setStatusFilter] =
    useState<EntregasReportStatusFilter>('SEM_CANCELADOS');
  const [destinationUnitFilter, setDestinationUnitFilter] = useState<string>('TODAS');
  const [regionFilter, setRegionFilter] = useState<string>('TODAS');
  const [groupBy, setGroupBy] = useState<EntregasReportGroupBy>('unidadeDestinoModalidade');
  const [sortBy, setSortBy] = useState<EntregasReportSortBy>('cliente');
  const [sortDirection, setSortDirection] = useState<ReportSortDirection>('asc');
  const [selectedColumns, setSelectedColumns] = useState<EntregasReportColumnKey[]>(
    DEFAULT_ENTREGAS_REPORT_COLUMNS
  );
  const [exporting, setExporting] = useState(false);
  const [step, setStep] = useState<'config' | 'preview'>('config');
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

  const datePresetOptions = useMemo(() => getDatePresetOptions(), [isOpen]);
  const isInvalidDateRange = Boolean(startDate && endDate && startDate > endDate);
  const hasActiveFilterDiff = filteredDeliveries.length !== allDeliveries.length;

  useEffect(() => {
    if (!isOpen) {
      clearPreviewArtifacts();
      setStep('config');
      return;
    }
    setScope(hasActiveFilterDiff ? 'filtered' : 'all');
    setModalityFilter('AMBOS');
    setStatusFilter(mapInitialStatusFilter(initialStatusFilter));
    setDestinationUnitFilter(initialDestinationUnitId || 'TODAS');
    setRegionFilter('TODAS');
    setGroupBy('unidadeDestinoModalidade');
    setSortBy('cliente');
    setSortDirection('asc');

    const now = new Date();
    const today = toLocalYyyyMmDd(now);
    const tomorrow = toLocalYyyyMmDd(
      new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
    );
    const next7 = toLocalYyyyMmDd(
      new Date(now.getFullYear(), now.getMonth(), now.getDate() + 6)
    );

    if (initialDateFilter === 'HOJE') {
      setDatePreset('HOJE');
      setStartDate(today);
      setEndDate(today);
    } else if (initialDateFilter === 'AMANHA') {
      setDatePreset('AMANHA');
      setStartDate(tomorrow);
      setEndDate(tomorrow);
    } else if (initialDateFilter === 'PROXIMOS_7_DIAS') {
      setDatePreset('PROXIMOS_7_DIAS');
      setStartDate(today);
      setEndDate(next7);
    } else if (initialDateFilter === 'DATA' && initialCustomDate) {
      setDatePreset('PERSONALIZADO');
      setStartDate(initialCustomDate);
      setEndDate(initialCustomDate);
    } else {
      setDatePreset('TODOS');
      setStartDate('');
      setEndDate('');
    }
    setStep('config');
  }, [
    isOpen,
    hasActiveFilterDiff,
    initialDateFilter,
    initialCustomDate,
    initialStatusFilter,
    initialDestinationUnitId,
    clearPreviewArtifacts,
  ]);

  useEffect(() => {
    return () => {
      if (pdfPreviewUrl) URL.revokeObjectURL(pdfPreviewUrl);
    };
  }, [pdfPreviewUrl]);

  const availableRegions = useMemo(() => {
    const set = new Set<string>();
    allDeliveries.forEach(o => {
      set.add(resolveOrderRegion(o, customers, units).label);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [allDeliveries, customers, units]);

  const handleDatePresetChange = (nextPreset: DatePresetKey) => {
    setDatePreset(nextPreset);
    if (nextPreset === 'PERSONALIZADO') return;
    const opt = datePresetOptions.find(p => p.value === nextPreset);
    setStartDate(opt?.start ?? '');
    setEndDate(opt?.end ?? '');
  };

  const handleStatusFilterChange = (next: EntregasReportStatusFilter) => {
    setStatusFilter(next);
    if (scope === 'filtered' && hasActiveFilterDiff) {
      const mappedInitial = mapInitialStatusFilter(initialStatusFilter);
      if (mappedInitial !== 'TODOS') {
        const isSubset =
          next === mappedInitial ||
          (mappedInitial === 'SEM_CANCELADOS' && next !== 'CANCELADO' && next !== 'TODOS') ||
          (mappedInitial === 'SEM_ENTREGUES' &&
            (next === 'PRONTO' || next === 'EM_ROTA'));
        if (!isSubset) {
          setScope('all');
        }
      }
    }
  };

  const targetOrders = useMemo(() => {
    const base =
      scope === 'filtered' && hasActiveFilterDiff ? filteredDeliveries : allDeliveries;

    return base.filter(order => {
      if (modalityFilter === 'DELIVERY' && order.tipoEntrega !== 'DELIVERY') return false;
      if (modalityFilter === 'RETIRADA' && order.tipoEntrega !== 'RETIRADA') return false;

      if (statusFilter === 'SEM_CANCELADOS' && order.status === 'CANCELADO') return false;
      if (
        statusFilter === 'SEM_ENTREGUES' &&
        (order.status === 'ENTREGUE' || order.status === 'CANCELADO')
      ) {
        return false;
      }
      if (
        (statusFilter === 'PRONTO' ||
          statusFilter === 'EM_ROTA' ||
          statusFilter === 'ENTREGUE' ||
          statusFilter === 'CANCELADO') &&
        order.status !== statusFilter
      ) {
        return false;
      }

      if (
        destinationUnitFilter !== 'TODAS' &&
        resolveOrderBillingUnitId(order) !== destinationUnitFilter
      ) {
        return false;
      }

      if (regionFilter !== 'TODAS') {
        const reg = resolveOrderRegion(order, customers, units).label;
        if (reg !== regionFilter) return false;
      }

      if (startDate || endDate) {
        const d = extractLocalDateYyyyMmDd(order.dataHoraEntrega);
        if (!d) return false;
        if (startDate && d < startDate) return false;
        if (endDate && d > endDate) return false;
      }

      return true;
    });
  }, [
    scope,
    hasActiveFilterDiff,
    filteredDeliveries,
    allDeliveries,
    modalityFilter,
    statusFilter,
    destinationUnitFilter,
    regionFilter,
    startDate,
    endDate,
    customers,
    units,
  ]);

  const reportData: EntregasReportData | null = useMemo(() => {
    if (!isOpen) return null;
    return buildEntregasReportData({
      orders: targetOrders,
      products,
      units,
      customers,
      orientation,
      modalityFilter,
      statusFilter,
      destinationUnitFilter,
      regionFilter,
      startDate,
      endDate,
      groupBy,
      sortBy,
      sortDirection,
      selectedColumns,
      searchTerm: scope === 'filtered' ? searchTerm : '',
    });
  }, [
    isOpen,
    targetOrders,
    products,
    units,
    customers,
    orientation,
    modalityFilter,
    statusFilter,
    destinationUnitFilter,
    regionFilter,
    startDate,
    endDate,
    groupBy,
    sortBy,
    sortDirection,
    selectedColumns,
    scope,
    searchTerm,
  ]);

  const hasClearableFilters = Boolean(
    modalityFilter !== 'AMBOS' ||
      datePreset !== 'TODOS' ||
      startDate ||
      endDate ||
      statusFilter !== 'SEM_CANCELADOS' ||
      destinationUnitFilter !== 'TODAS' ||
      regionFilter !== 'TODAS'
  );

  const handleClearFilters = () => {
    setModalityFilter('AMBOS');
    setDatePreset('TODOS');
    setStartDate('');
    setEndDate('');
    setStatusFilter('SEM_CANCELADOS');
    setDestinationUnitFilter('TODAS');
    setRegionFilter('TODAS');
  };

  const handleOpenPreview = async () => {
    if (!reportData || selectedColumns.length === 0 || isInvalidDateRange || exporting) return;
    setExporting(true);
    clearPreviewArtifacts();
    try {
      if (format === 'PDF') {
        const { buildEntregasReportPdfBlob } = await import('../utils/entregasReportPdf');
        const blob = await buildEntregasReportPdfBlob(reportData);
        pdfBlobRef.current = blob;
        setPdfPreviewUrl(URL.createObjectURL(blob));
      } else {
        const { buildEntregasReportXlsxBuffer } = await import('../utils/entregasReportExcel');
        const buffer = buildEntregasReportXlsxBuffer(reportData);
        xlsxBufferRef.current = buffer;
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
        const { downloadEntregasReportPdfBlob } = await import('../utils/entregasReportPdf');
        downloadEntregasReportPdfBlob(pdfBlobRef.current, reportData.filePrefix);
      } else if (format === 'XLSX' && xlsxBufferRef.current) {
        const { downloadEntregasReportExcelBuffer } = await import(
          '../utils/entregasReportExcel'
        );
        downloadEntregasReportExcelBuffer(xlsxBufferRef.current, reportData.filePrefix);
      }
      onClose();
    } finally {
      setExporting(false);
    }
  };

  const kpis: ReportKpiItem[] = useMemo(() => {
    const rows = reportData?.rows || [];
    const deliveryCount = rows.filter(r => !r.isPickup).length;
    const pickupCount = rows.filter(r => r.isPickup).length;
    const prontoCount = rows.filter(r => r.status === 'PRONTO').length;
    const emRotaCount = rows.filter(r => r.status === 'EM_ROTA').length;
    const entregueCount = rows.filter(r => r.status === 'ENTREGUE').length;
    const totalVolumes = rows.reduce((sum, r) => sum + r.qtdItens, 0);
    const distinctDestUnits = new Set(rows.map(r => r.destUnitId)).size;
    const distinctRegions = new Set(rows.map(r => r.regiao)).size;

    return [
      {
        label:
          modalityFilter === 'RETIRADA'
            ? 'Retiradas'
            : modalityFilter === 'DELIVERY'
            ? 'Entregas'
            : 'Pedidos',
        value: rows.length,
        subtext:
          modalityFilter === 'AMBOS'
            ? `${deliveryCount} entrega(s) • ${pickupCount} retirada(s)`
            : groupBy !== 'nenhum' && reportData
            ? `${reportData.groups.length} grupo(s)`
            : undefined,
        tone: 'neutral',
      },
      {
        label: 'Em Aberto',
        value: prontoCount + emRotaCount,
        subtext: `${prontoCount} pronto(s) • ${emRotaCount} em rota`,
        tone: 'emerald',
      },
      {
        label: 'Entregues',
        value: entregueCount,
        subtext: `${totalVolumes} item(ns)`,
        tone: 'neutral',
      },
      {
        label: 'Destinos',
        value: `${distinctDestUnits} unid.`,
        subtext: `${distinctRegions} região(ões)`,
        tone: 'emerald',
      },
    ];
  }, [reportData, modalityFilter, groupBy]);

  const renderOperationalPreview = () => {
    if (!reportData) return null;
    const cols = reportData.selectedColumns;
    const previewUsableMm = orientation === 'portrait' ? 194 : 281;
    const previewWidthsMm = computeEntregasColumnWidthsMm(reportData, previewUsableMm);
    const previewWidthPcts = previewWidthsMm.map(
      w => `${((w / previewUsableMm) * 100).toFixed(2)}%`
    );
    const qtdIdx = cols.findIndex(c => c.key === 'qtdItens');

    return (
      <ReportPreviewBanner
        reportTitle={reportData.title}
        generatedAtLabel={reportData.generatedAtLabel}
        rightMeta={reportData.rightMeta}
        filterParts={reportData.filterParts}
      >
        <div className="overflow-x-auto max-w-full max-h-[54vh]">
          <table
            className="w-full table-fixed text-left border-collapse text-[11px]"
            style={{
              minWidth: `${Math.max(
                orientation === 'portrait' ? 640 : 860,
                cols.length * 95
              )}px`,
            }}
          >
            <colgroup>
              {cols.map((col, idx) => (
                <col key={col.key} style={{ width: previewWidthPcts[idx] }} />
              ))}
            </colgroup>
            <thead className="sticky top-0 z-10 bg-emerald-700 text-white text-[10px] font-bold">
              <tr>
                {cols.map(col => (
                  <th
                    key={col.key}
                    className="py-2 px-2 border border-emerald-800 whitespace-nowrap text-center"
                  >
                    {col.shortLabel}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {reportData.rows.length === 0 ? (
                <tr>
                  <td colSpan={cols.length} className="py-8 text-center text-slate-500 italic">
                    {reportData.emptyMessage}
                  </td>
                </tr>
              ) : (
                reportData.groups.map(group => {
                  const groupHeaderCls =
                    group.accentTone === 'blue'
                      ? 'bg-blue-50 text-blue-900 border-l-4 border-l-blue-600'
                      : group.accentTone === 'teal'
                      ? 'bg-teal-50 text-teal-900 border-l-4 border-l-teal-600'
                      : 'bg-emerald-100 text-emerald-950 border-l-4 border-l-emerald-600';

                  return (
                    <React.Fragment key={group.key}>
                      {reportData.isGrouped && (
                        <tr className={`font-bold text-[11px] ${groupHeaderCls}`}>
                          <td
                            colSpan={cols.length}
                            className="py-1.5 px-2.5 border border-slate-200"
                          >
                            {reportData.groupHeaderPrefix
                              ? `${reportData.groupHeaderPrefix}: `
                              : ''}
                            {group.label.toUpperCase()} ({group.headerSummary})
                          </td>
                        </tr>
                      )}
                      {group.rows.map((row, rowIdx) => {
                        const rowBg =
                          row.status === 'CANCELADO'
                            ? 'bg-rose-50/70'
                            : rowIdx % 2 === 0
                            ? 'bg-white'
                            : 'bg-slate-50';

                        return (
                          <tr key={row.orderId} className={rowBg}>
                            {cols.map(col => {
                              const alignCls =
                                col.align === 'center'
                                  ? 'text-center'
                                  : col.align === 'right'
                                  ? 'text-right'
                                  : 'text-left';

                              if (col.key === 'conferencia') {
                                return (
                                  <td
                                    key={col.key}
                                    className={`py-1.5 px-2 border border-slate-200 align-middle ${alignCls}`}
                                  >
                                    {row.status === 'ENTREGUE' ? (
                                      <span className="font-bold text-emerald-700 text-[10px]">
                                        OK
                                      </span>
                                    ) : row.status === 'CANCELADO' ? (
                                      <span className="text-slate-400">—</span>
                                    ) : (
                                      <span
                                        className="inline-block w-3.5 h-3.5 rounded-[3px] border border-slate-400 bg-white align-middle"
                                        aria-label="Caixa de conferência"
                                      />
                                    )}
                                  </td>
                                );
                              }

                              if (col.key === 'status') {
                                return (
                                  <td
                                    key={col.key}
                                    className={`py-1.5 px-2 border border-slate-200 align-middle ${alignCls}`}
                                  >
                                    <span
                                      className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                        BADGE_CLASSES[row.statusTone]
                                      }`}
                                    >
                                      {row.statusLabel}
                                    </span>
                                  </td>
                                );
                              }

                              const combined = getEntregasCombinedParts(
                                row,
                                col.key,
                                reportData.selectedColumnKeys
                              );
                              if (combined) {
                                const primaryIsBold = combined.primaryBold !== false;
                                const secondaryIsBold = Boolean(combined.secondaryBold);
                                const priCls = resolveCombinedToneTailwindClass(
                                  combined.primaryTone,
                                  true,
                                  primaryIsBold
                                );
                                const secCls = resolveCombinedToneTailwindClass(
                                  combined.secondaryTone,
                                  false,
                                  secondaryIsBold
                                );
                                return (
                                  <td
                                    key={col.key}
                                    className={`py-1.5 px-2 border border-slate-200 align-middle ${alignCls}`}
                                  >
                                    <div
                                      className={`${
                                        primaryIsBold ? 'font-bold' : 'font-normal'
                                      } ${priCls} leading-snug`}
                                    >
                                      {combined.primary}
                                    </div>
                                    {combined.secondary && (
                                      <div
                                        className={`${
                                          secondaryIsBold ? 'font-bold' : 'font-normal'
                                        } text-[10px] leading-snug ${secCls}`}
                                      >
                                        {combined.secondary}
                                      </div>
                                    )}
                                  </td>
                                );
                              }

                              const text = getEntregasCellText(
                                row,
                                col.key,
                                reportData.selectedColumnKeys
                              );
                              const extraCls =
                                col.key === 'qtdItens'
                                  ? 'font-mono font-bold text-emerald-800'
                                  : col.key === 'regiao'
                                  ? 'font-semibold text-slate-900'
                                  : 'text-slate-700 whitespace-pre-line';

                              return (
                                <td
                                  key={col.key}
                                  className={`py-1.5 px-2 border border-slate-200 align-middle ${alignCls} ${extraCls}`}
                                >
                                  {text}
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
            <tfoot>
              {qtdIdx === -1 ? (
                <tr className="bg-emerald-800 text-white font-bold text-[11px]">
                  <td colSpan={cols.length} className="py-2 px-2.5 border border-emerald-900">
                    TOTAL GERAL: {reportData.totalOrders}{' '}
                    {reportData.totalOrders === 1 ? 'pedido' : 'pedidos'} (
                    {reportData.deliveryCount} ent. • {reportData.pickupCount} ret.) •{' '}
                    {reportData.totalItems} {reportData.totalItems === 1 ? 'item' : 'itens'}
                  </td>
                </tr>
              ) : (
                <tr className="bg-emerald-800 text-white font-bold text-[11px]">
                  {cols.map((col, idx) => {
                    if (idx === 0 && qtdIdx > 1) {
                      return (
                        <td
                          key={col.key}
                          colSpan={qtdIdx}
                          className="py-2 px-2.5 border border-emerald-900"
                        >
                          TOTAL GERAL: {reportData.totalOrders}{' '}
                          {reportData.totalOrders === 1 ? 'pedido' : 'pedidos'} (
                          {reportData.deliveryCount} ent. • {reportData.pickupCount} ret.)
                        </td>
                      );
                    }
                    if (idx > 0 && idx < qtdIdx) return null;
                    if (col.key === 'qtdItens') {
                      return (
                        <td
                          key={col.key}
                          className="py-2 px-2 border border-emerald-900 font-mono text-center whitespace-nowrap"
                        >
                          {reportData.totalItems}
                        </td>
                      );
                    }
                    return (
                      <td key={col.key} className="py-2 px-2 border border-emerald-900">
                        {idx === qtdIdx ? `TOTAL (${reportData.totalOrders})` : ''}
                      </td>
                    );
                  })}
                </tr>
              )}
            </tfoot>
          </table>
        </div>
      </ReportPreviewBanner>
    );
  };

  return (
    <ReportModalShell
      isOpen={isOpen}
      onClose={onClose}
      step={step}
      title="Controle de Entregas e Retiradas"
      configSubtitle="Lista operacional simplificada para conferência e execução de entregas e retiradas"
      format={format}
      orientation={orientation}
      busy={exporting}
      canPreview={selectedColumns.length > 0 && !isInvalidDateRange}
      kpis={kpis}
      onOpenPreview={() => void handleOpenPreview()}
      onBackToConfig={handleBackToConfig}
      onConfirmDownload={() => void handleConfirmDownload()}
    >
      {step === 'preview' && reportData ? (
        format === 'PDF' && pdfPreviewUrl ? (
          <ReportPdfPreviewFrame
            pdfUrl={pdfPreviewUrl}
            iframeTitle="Prévia do Controle de Entregas e Retiradas PDF"
            fallbackContent={renderOperationalPreview()}
          />
        ) : (
          renderOperationalPreview()
        )
      ) : (
        <div className="space-y-3">
          {/* 1. Formato + Orientação A4 */}
          <ReportOutputStrip
            format={format}
            onFormatChange={setFormat}
            orientation={orientation}
            onOrientationChange={setOrientation}
            selectedColumnsCount={selectedColumns.length}
          />

          {/* 2. Filtros Operacionais (2 linhas limpas) */}
          <ReportFiltersCard
            hasClearableFilters={hasClearableFilters}
            onClearFilters={handleClearFilters}
            showScopeToggle={hasActiveFilterDiff}
            scopeLabel="Base de entregas e retiradas"
            scopeSummary={
              searchTerm.trim() ? `Busca ativa: "${searchTerm.trim()}"` : undefined
            }
            scope={scope}
            filteredCount={filteredDeliveries.length}
            totalCount={allDeliveries.length}
            onScopeChange={setScope}
          >
            {/* Linha 1: Modalidade + Período (Data Combinada) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 min-w-0">
              <div className="min-w-0">
                <span className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                  Modalidade
                </span>
                <div
                  className="grid grid-cols-3 h-9 rounded-lg bg-slate-100 border border-slate-200 p-0.5 gap-0.5"
                  role="group"
                  aria-label="Filtrar modalidade do relatório"
                >
                  {(
                    [
                      { value: 'AMBOS', label: 'Ambos' },
                      { value: 'DELIVERY', label: 'Entrega' },
                      { value: 'RETIRADA', label: 'Retirada' },
                    ] as const
                  ).map(opt => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setModalityFilter(opt.value)}
                      aria-pressed={modalityFilter === opt.value}
                      className={`rounded-md text-xs font-bold transition-colors cursor-pointer ${
                        modalityFilter === opt.value
                          ? 'bg-brand-600 text-white shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="min-w-0">
                <span className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                  Período (Data Combinada)
                </span>
                <div className="relative">
                  <Calendar
                    className={`w-3.5 h-3.5 pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 ${
                      datePreset !== 'TODOS' ? 'text-brand-600' : 'text-slate-400'
                    }`}
                    aria-hidden="true"
                  />
                  <select
                    aria-label="Filtrar por período combinado"
                    value={datePreset}
                    onChange={e => handleDatePresetChange(e.target.value as DatePresetKey)}
                    className={`w-full h-9 appearance-none border rounded-lg pl-8 pr-8 text-xs font-semibold outline-none focus:border-brand-500 cursor-pointer ${
                      datePreset !== 'TODOS'
                        ? 'bg-brand-50/50 border-brand-300 text-brand-900'
                        : 'bg-white border-slate-300 text-slate-800'
                    }`}
                  >
                    {datePresetOptions.map(opt => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    className="w-4 h-4 text-slate-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                </div>

                {datePreset === 'PERSONALIZADO' && (
                  <div className="grid grid-cols-2 gap-1.5 mt-1.5 min-w-0">
                    <div className="min-w-0">
                      <span className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                        De
                      </span>
                      <input
                        type="date"
                        value={startDate}
                        max={endDate || undefined}
                        onChange={e => setStartDate(e.target.value)}
                        aria-label="Data inicial"
                        className="w-full min-w-0 max-w-full h-8 bg-white border border-slate-300 rounded-lg px-2 font-mono text-[11px] text-slate-800 focus:outline-none focus:border-brand-500"
                      />
                    </div>
                    <div className="min-w-0">
                      <span className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                        Até
                      </span>
                      <input
                        type="date"
                        value={endDate}
                        min={startDate || undefined}
                        onChange={e => setEndDate(e.target.value)}
                        aria-label="Data final"
                        className="w-full min-w-0 max-w-full h-8 bg-white border border-slate-300 rounded-lg px-2 font-mono text-[11px] text-slate-800 focus:outline-none focus:border-brand-500"
                      />
                    </div>
                  </div>
                )}

                {isInvalidDateRange && (
                  <p className="text-[11px] font-semibold text-rose-600 mt-1">
                    A data inicial não pode ser maior que a data final.
                  </p>
                )}
              </div>
            </div>

            {/* Linha 2: Status + Unidade de Destino + Bairro / Região */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2.5 border-t border-slate-100">
              <div>
                <span className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                  Status
                </span>
                <div className="relative">
                  <select
                    aria-label="Filtrar por status"
                    value={statusFilter}
                    onChange={e =>
                      handleStatusFilterChange(e.target.value as EntregasReportStatusFilter)
                    }
                    className="w-full h-9 appearance-none bg-white border border-slate-300 rounded-lg pl-3 pr-8 text-xs font-semibold text-slate-800 outline-none focus:border-brand-500 cursor-pointer"
                  >
                    <option value="SEM_CANCELADOS">Sem os Cancelados</option>
                    <option value="SEM_ENTREGUES">Em Aberto (Pronto / Em Rota)</option>
                    <option value="PRONTO">Pronto (Entrega / Retirada)</option>
                    <option value="EM_ROTA">Em Rota</option>
                    <option value="ENTREGUE">Entregue</option>
                    <option value="CANCELADO">Cancelado</option>
                    <option value="TODOS">Todos os Status</option>
                  </select>
                  <ChevronDown
                    className="w-4 h-4 text-slate-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                </div>
              </div>

              <div>
                <span className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                  Unidade de Destino
                </span>
                <div className="relative">
                  <select
                    aria-label="Filtrar por unidade de destino"
                    value={destinationUnitFilter}
                    onChange={e => setDestinationUnitFilter(e.target.value)}
                    className="w-full h-9 appearance-none bg-white border border-slate-300 rounded-lg pl-3 pr-8 text-xs font-semibold text-slate-800 outline-none focus:border-brand-500 cursor-pointer"
                  >
                    <option value="TODAS">Todas as Unidades</option>
                    {units.map(u => (
                      <option key={u.id} value={u.id}>
                        {u.nome}
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    className="w-4 h-4 text-slate-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                </div>
              </div>

              <div>
                <span className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                  Bairro / Região
                </span>
                <div className="relative">
                  <select
                    aria-label="Filtrar por bairro ou região"
                    value={regionFilter}
                    onChange={e => setRegionFilter(e.target.value)}
                    className="w-full h-9 appearance-none bg-white border border-slate-300 rounded-lg pl-3 pr-8 text-xs font-semibold text-slate-800 outline-none focus:border-brand-500 cursor-pointer"
                  >
                    <option value="TODAS">Todas as Regiões</option>
                    {availableRegions.map(reg => (
                      <option key={reg} value={reg}>
                        {reg}
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    className="w-4 h-4 text-slate-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                </div>
              </div>
            </div>
          </ReportFiltersCard>

          {/* 3. Organização e Colunas */}
          <ReportOrganizationCard
            groupBy={groupBy}
            onGroupByChange={val => setGroupBy(val)}
            groupOptions={ENTREGAS_REPORT_GROUP_OPTIONS}
            sortBy={sortBy}
            onSortByChange={val => setSortBy(val)}
            sortOptions={ENTREGAS_REPORT_SORT_OPTIONS}
            sortDirection={sortDirection}
            onToggleSortDirection={() =>
              setSortDirection(prev => (prev === 'asc' ? 'desc' : 'asc'))
            }
            columns={ENTREGAS_REPORT_COLUMNS}
            defaultColumns={DEFAULT_ENTREGAS_REPORT_COLUMNS}
            selectedColumns={selectedColumns}
            onSelectedColumnsChange={setSelectedColumns}
            optionalColumnsTitle="Colunas Opcionais (Região, Volumes e Detalhes)"
          />
        </div>
      )}
    </ReportModalShell>
  );
};
