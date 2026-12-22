import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, ChevronDown } from 'lucide-react';
import { formatCurrencyBR } from './CurrencyInput';
import {
  ReportFiltersCard,
  ReportKpiItem,
  ReportModalShell,
  ReportOrganizationCard,
  ReportOutputStrip,
  ReportPdfPreviewFrame,
  ReportPreviewBanner,
} from './ReportModalShell';
import { Order, Product, StoreUnit } from '../types';
import {
  DEFAULT_PEDIDOS_REPORT_COLUMNS,
  PEDIDOS_REPORT_COLUMNS,
  PEDIDOS_REPORT_GROUP_OPTIONS,
  PEDIDOS_REPORT_SORT_OPTIONS,
  PedidosReportColumnKey,
  PedidosReportConfig,
  PedidosReportFormat,
  PedidosReportGroupBy,
  PedidosReportOrientation,
  PedidosReportSortBy,
  PedidosReportSortDirection,
  PedidosReportTone,
  buildPedidosReportData,
  computeBalancedColumnWidthsMm,
  getPedidosReportColumnTotal,
  getPedidosReportCombinedParts,
  getPedidosReportOrderCellText,
} from '../utils/pedidosReportData';

interface PedidosReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  orders: Order[];
  filteredOrders: Order[];
  products: Product[];
  units: StoreUnit[];
  activeUnitId: string;
  statusFilter: string;
  searchTerm: string;
}

type PedidosReportStatusFilter =
  | 'SEM_CANCELADOS'
  | 'TODOS'
  | 'SEM_ENTREGUES'
  | 'PENDENTE'
  | 'CONFIRMADO'
  | 'EM_PRODUCAO'
  | 'PRONTO'
  | 'EM_ROTA'
  | 'ENTREGUE'
  | 'CANCELADO';

const STATUS_FILTER_LABELS: Record<string, string> = {
  SEM_CANCELADOS: 'Sem os Cancelados',
  SEM_ENTREGUES: 'Em Aberto (Sem Entregues/Cancelados)',
  TODOS: 'Todos os Status',
  PENDENTE: 'Pendente',
  CONFIRMADO: 'Confirmado',
  EM_PRODUCAO: 'Em Produção',
  PRONTO: 'Pronto',
  EM_ROTA: 'Em Rota',
  ENTREGUE: 'Entregue',
  CANCELADO: 'Cancelado',
};

function resolveCombinedToneTailwindClass(
  tone: PedidosReportTone | undefined,
  isPrimary: boolean,
  isBold: boolean
): string {
  switch (tone) {
    case 'emerald':
      return 'text-emerald-700';
    case 'blue':
      return 'text-blue-700';
    case 'amber':
      return 'text-amber-800';
    case 'purple':
      return 'text-purple-800';
    case 'indigo':
      return 'text-indigo-800';
    case 'rose':
      return 'text-rose-700';
    case 'slate':
    default:
      if (isPrimary) {
        return isBold ? 'text-slate-900' : 'text-slate-700';
      }
      return 'text-slate-500';
  }
}

function toLocalYyyyMmDd(date: Date): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

type DeliveryDatePresetKey =
  | 'TODOS'
  | 'HOJE'
  | 'AMANHA'
  | 'PROXIMOS_7_DIAS'
  | 'ESTE_MES'
  | 'MES_ANTERIOR'
  | 'PERSONALIZADO';

type OrderDatePresetKey =
  | 'TODOS'
  | 'HOJE'
  | 'ULTIMOS_7_DIAS'
  | 'ULTIMOS_30_DIAS'
  | 'ESTE_MES'
  | 'MES_ANTERIOR'
  | 'PERSONALIZADO';

interface DatePresetOption<T extends string> {
  value: T;
  label: string;
  start?: string;
  end?: string;
}

function getDeliveryDatePresetOptions(): DatePresetOption<DeliveryDatePresetKey>[] {
  const now = new Date();
  const today = toLocalYyyyMmDd(now);
  const tomorrow = toLocalYyyyMmDd(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
  const next7End = toLocalYyyyMmDd(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 6));
  const monthStart = toLocalYyyyMmDd(new Date(now.getFullYear(), now.getMonth(), 1));
  const monthEnd = toLocalYyyyMmDd(new Date(now.getFullYear(), now.getMonth() + 1, 0));
  const prevMonthStart = toLocalYyyyMmDd(new Date(now.getFullYear(), now.getMonth() - 1, 1));
  const prevMonthEnd = toLocalYyyyMmDd(new Date(now.getFullYear(), now.getMonth(), 0));

  return [
    { value: 'TODOS', label: 'Todo o período', start: '', end: '' },
    { value: 'HOJE', label: 'Hoje', start: today, end: today },
    { value: 'AMANHA', label: 'Amanhã', start: tomorrow, end: tomorrow },
    { value: 'PROXIMOS_7_DIAS', label: 'Próximos 7 dias', start: today, end: next7End },
    { value: 'ESTE_MES', label: 'Este mês', start: monthStart, end: monthEnd },
    { value: 'MES_ANTERIOR', label: 'Mês anterior', start: prevMonthStart, end: prevMonthEnd },
    { value: 'PERSONALIZADO', label: 'Período personalizado...' },
  ];
}

function getOrderDatePresetOptions(): DatePresetOption<OrderDatePresetKey>[] {
  const now = new Date();
  const today = toLocalYyyyMmDd(now);
  const last7Start = toLocalYyyyMmDd(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6));
  const last30Start = toLocalYyyyMmDd(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29));
  const monthStart = toLocalYyyyMmDd(new Date(now.getFullYear(), now.getMonth(), 1));
  const monthEnd = toLocalYyyyMmDd(new Date(now.getFullYear(), now.getMonth() + 1, 0));
  const prevMonthStart = toLocalYyyyMmDd(new Date(now.getFullYear(), now.getMonth() - 1, 1));
  const prevMonthEnd = toLocalYyyyMmDd(new Date(now.getFullYear(), now.getMonth(), 0));

  return [
    { value: 'TODOS', label: 'Todo o período', start: '', end: '' },
    { value: 'HOJE', label: 'Hoje', start: today, end: today },
    { value: 'ULTIMOS_7_DIAS', label: 'Últimos 7 dias', start: last7Start, end: today },
    { value: 'ULTIMOS_30_DIAS', label: 'Últimos 30 dias', start: last30Start, end: today },
    { value: 'ESTE_MES', label: 'Este mês', start: monthStart, end: monthEnd },
    { value: 'MES_ANTERIOR', label: 'Mês anterior', start: prevMonthStart, end: prevMonthEnd },
    { value: 'PERSONALIZADO', label: 'Período personalizado...' },
  ];
}

export const PedidosReportModal: React.FC<PedidosReportModalProps> = ({
  isOpen,
  onClose,
  orders,
  filteredOrders,
  products,
  units,
  activeUnitId,
  statusFilter,
  searchTerm,
}) => {
  const [scope, setScope] = useState<'filtered' | 'all'>('filtered');
  const [format, setFormat] = useState<PedidosReportFormat>('PDF');
  const [orientation, setOrientation] = useState<PedidosReportOrientation>('landscape');
  const [groupBy, setGroupBy] = useState<PedidosReportGroupBy>('dataEntrega');
  const [deliveryDatePreset, setDeliveryDatePreset] = useState<DeliveryDatePresetKey>('TODOS');
  const [deliveryStartDate, setDeliveryStartDate] = useState<string>('');
  const [deliveryEndDate, setDeliveryEndDate] = useState<string>('');
  const [orderDatePreset, setOrderDatePreset] = useState<OrderDatePresetKey>('TODOS');
  const [orderStartDate, setOrderStartDate] = useState<string>('');
  const [orderEndDate, setOrderEndDate] = useState<string>('');
  const [originUnitFilter, setOriginUnitFilter] = useState<string>('TODAS');
  const [pickupUnitFilter, setPickupUnitFilter] = useState<string>('TODAS');
  const [modalityFilter, setModalityFilter] = useState<'TODAS' | 'DELIVERY' | 'RETIRADA'>('TODAS');
  const [reportStatusFilter, setReportStatusFilter] =
    useState<PedidosReportStatusFilter>('SEM_CANCELADOS');
  const [sortBy, setSortBy] = useState<PedidosReportSortBy>('dataEntrega');
  const [sortDirection, setSortDirection] = useState<PedidosReportSortDirection>('asc');
  const [selectedColumns, setSelectedColumns] = useState<PedidosReportColumnKey[]>(
    DEFAULT_PEDIDOS_REPORT_COLUMNS
  );
  const [exporting, setExporting] = useState(false);
  const [step, setStep] = useState<'config' | 'preview'>('config');
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null);
  const [xlsxPreviewTab, setXlsxPreviewTab] = useState<'pedidos' | 'resumo'>('pedidos');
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

  const deliveryPresetOptions = useMemo(() => getDeliveryDatePresetOptions(), [isOpen]);
  const orderPresetOptions = useMemo(() => getOrderDatePresetOptions(), [isOpen]);

  const isInvalidDeliveryDateRange = Boolean(
    deliveryStartDate && deliveryEndDate && deliveryStartDate > deliveryEndDate
  );
  const isInvalidOrderDateRange = Boolean(
    orderStartDate && orderEndDate && orderStartDate > orderEndDate
  );
  const isInvalidDateRange = isInvalidDeliveryDateRange || isInvalidOrderDateRange;

  const hasActiveFilterDiff = filteredOrders.length !== orders.length;

  useEffect(() => {
    if (!isOpen) {
      clearPreviewArtifacts();
      setStep('config');
      return;
    }
    setScope(hasActiveFilterDiff ? 'filtered' : 'all');
    setDeliveryDatePreset('TODOS');
    setDeliveryStartDate('');
    setDeliveryEndDate('');
    setOrderDatePreset('TODOS');
    setOrderStartDate('');
    setOrderEndDate('');
    setOriginUnitFilter('TODAS');
    setPickupUnitFilter('TODAS');
    setModalityFilter('TODAS');
    setReportStatusFilter('SEM_CANCELADOS');
    setStep('config');
  }, [isOpen, hasActiveFilterDiff, clearPreviewArtifacts]);

  useEffect(() => {
    return () => {
      if (pdfPreviewUrl) URL.revokeObjectURL(pdfPreviewUrl);
    };
  }, [pdfPreviewUrl]);

  const baseOrders = useMemo(() => {
    if (scope === 'filtered' && hasActiveFilterDiff) {
      return filteredOrders;
    }
    return orders;
  }, [scope, hasActiveFilterDiff, filteredOrders, orders]);

  const handleReportStatusFilterChange = (next: PedidosReportStatusFilter) => {
    setReportStatusFilter(next);
    if (scope === 'filtered' && hasActiveFilterDiff && statusFilter !== 'TODOS') {
      const isSubset =
        next === statusFilter ||
        (statusFilter === 'SEM_ENTREGUES' &&
          (next === 'PENDENTE' ||
            next === 'CONFIRMADO' ||
            next === 'EM_PRODUCAO' ||
            next === 'PRONTO' ||
            next === 'EM_ROTA'));
      if (!isSubset) {
        setScope('all');
      }
    }
  };

  const targetOrders = useMemo(() => {
    return baseOrders.filter(o => {
      if (reportStatusFilter === 'SEM_CANCELADOS' && o.status === 'CANCELADO') {
        return false;
      }
      if (
        reportStatusFilter === 'SEM_ENTREGUES' &&
        (o.status === 'ENTREGUE' || o.status === 'CANCELADO')
      ) {
        return false;
      }
      if (
        reportStatusFilter !== 'TODOS' &&
        reportStatusFilter !== 'SEM_CANCELADOS' &&
        reportStatusFilter !== 'SEM_ENTREGUES' &&
        o.status !== reportStatusFilter
      ) {
        return false;
      }
      if (originUnitFilter !== 'TODAS' && o.unidadeOrigemId !== originUnitFilter) {
        return false;
      }
      if (pickupUnitFilter !== 'TODAS') {
        const effectivePickupUnitId =
          o.unidadeRetiradaId || (o.tipoEntrega === 'RETIRADA' ? o.unidadeOrigemId : null);
        if (effectivePickupUnitId !== pickupUnitFilter) {
          return false;
        }
      }
      if (modalityFilter !== 'TODAS' && o.tipoEntrega !== modalityFilter) {
        return false;
      }
      return true;
    });
  }, [baseOrders, reportStatusFilter, originUnitFilter, pickupUnitFilter, modalityFilter]);

  const reportConfig: PedidosReportConfig = useMemo(
    () => ({
      format,
      columns: selectedColumns,
      sortBy,
      sortDirection,
      groupBy,
      deliveryStartDate: deliveryStartDate || undefined,
      deliveryEndDate: deliveryEndDate || undefined,
      orderStartDate: orderStartDate || undefined,
      orderEndDate: orderEndDate || undefined,
      orientation,
    }),
    [
      format,
      selectedColumns,
      sortBy,
      sortDirection,
      groupBy,
      deliveryStartDate,
      deliveryEndDate,
      orderStartDate,
      orderEndDate,
      orientation,
    ]
  );

  const reportData = useMemo(() => {
    if (!isOpen) return null;
    const baseUnitLabel =
      scope === 'all' || activeUnitId === 'all'
        ? 'Todas as Unidades'
        : units.find(u => u.id === activeUnitId)?.nome || 'Unidade';
    const unitFilterParts: string[] = [];
    if (originUnitFilter !== 'TODAS') {
      unitFilterParts.push(
        `Origem: ${units.find(u => u.id === originUnitFilter)?.nome || 'Unidade'}`
      );
    }
    if (pickupUnitFilter !== 'TODAS') {
      unitFilterParts.push(
        `Retirada: ${units.find(u => u.id === pickupUnitFilter)?.nome || 'Unidade'}`
      );
    }
    const unitLabel = unitFilterParts.length > 0 ? unitFilterParts.join(' • ') : baseUnitLabel;
    const modalitySuffix =
      modalityFilter === 'DELIVERY'
        ? ' (Entrega)'
        : modalityFilter === 'RETIRADA'
        ? ' (Retirada)'
        : '';
    const resolvedStatusLabel =
      scope === 'filtered' &&
      hasActiveFilterDiff &&
      statusFilter !== 'TODOS' &&
      (reportStatusFilter === 'TODOS' ||
        (reportStatusFilter === 'SEM_CANCELADOS' && statusFilter !== 'CANCELADO'))
        ? STATUS_FILTER_LABELS[statusFilter] || statusFilter
        : STATUS_FILTER_LABELS[reportStatusFilter] || reportStatusFilter;
    const statusLabel = `${resolvedStatusLabel}${modalitySuffix}`;
    const scopeLabel =
      scope === 'filtered' && hasActiveFilterDiff
        ? `Pedidos filtrados (${targetOrders.length} de ${orders.length})`
        : `Todos os pedidos (${targetOrders.length})`;

    return buildPedidosReportData({
      orders: targetOrders,
      products,
      units,
      config: reportConfig,
      filterContext: {
        unitLabel,
        statusLabel,
        searchTerm: scope === 'filtered' ? searchTerm : '',
        scopeLabel,
      },
    });
  }, [
    isOpen,
    scope,
    activeUnitId,
    originUnitFilter,
    pickupUnitFilter,
    modalityFilter,
    reportStatusFilter,
    units,
    statusFilter,
    hasActiveFilterDiff,
    targetOrders,
    orders.length,
    products,
    reportConfig,
    searchTerm,
  ]);

  const hasClearableFilters = Boolean(
    deliveryDatePreset !== 'TODOS' ||
      deliveryStartDate ||
      deliveryEndDate ||
      orderDatePreset !== 'TODOS' ||
      orderStartDate ||
      orderEndDate ||
      originUnitFilter !== 'TODAS' ||
      pickupUnitFilter !== 'TODAS' ||
      modalityFilter !== 'TODAS' ||
      reportStatusFilter !== 'SEM_CANCELADOS'
  );

  const handleClearFilters = () => {
    setDeliveryDatePreset('TODOS');
    setDeliveryStartDate('');
    setDeliveryEndDate('');
    setOrderDatePreset('TODOS');
    setOrderStartDate('');
    setOrderEndDate('');
    setOriginUnitFilter('TODAS');
    setPickupUnitFilter('TODAS');
    setModalityFilter('TODAS');
    setReportStatusFilter('SEM_CANCELADOS');
  };

  const handleDeliveryPresetChange = (nextPreset: DeliveryDatePresetKey) => {
    setDeliveryDatePreset(nextPreset);
    if (nextPreset === 'PERSONALIZADO') return;
    const opt = deliveryPresetOptions.find(p => p.value === nextPreset);
    setDeliveryStartDate(opt?.start ?? '');
    setDeliveryEndDate(opt?.end ?? '');
  };

  const handleOrderPresetChange = (nextPreset: OrderDatePresetKey) => {
    setOrderDatePreset(nextPreset);
    if (nextPreset === 'PERSONALIZADO') return;
    const opt = orderPresetOptions.find(p => p.value === nextPreset);
    setOrderStartDate(opt?.start ?? '');
    setOrderEndDate(opt?.end ?? '');
  };

  const handleOpenPreview = async () => {
    if (!reportData || selectedColumns.length === 0 || isInvalidDateRange || exporting) return;
    setExporting(true);
    clearPreviewArtifacts();
    try {
      if (format === 'PDF') {
        const { buildPedidosReportPdfBlob } = await import('../utils/pedidosReportPdf');
        const blob = await buildPedidosReportPdfBlob(reportData);
        pdfBlobRef.current = blob;
        setPdfPreviewUrl(URL.createObjectURL(blob));
      } else {
        const { buildPedidosReportXlsxBuffer } = await import('../utils/pedidosReportExcel');
        const buffer = buildPedidosReportXlsxBuffer(reportData);
        xlsxBufferRef.current = buffer;
        setXlsxPreviewTab('pedidos');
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
    if (exporting) return;
    setExporting(true);
    try {
      if (format === 'PDF' && pdfBlobRef.current) {
        const { downloadPedidosReportPdfBlob } = await import('../utils/pedidosReportPdf');
        downloadPedidosReportPdfBlob(pdfBlobRef.current);
      } else if (format === 'XLSX' && xlsxBufferRef.current) {
        const { downloadPedidosReportExcelBuffer } = await import('../utils/pedidosReportExcel');
        downloadPedidosReportExcelBuffer(xlsxBufferRef.current);
      }
      onClose();
    } finally {
      setExporting(false);
    }
  };

  const kpis: ReportKpiItem[] = useMemo(() => {
    if (!reportData) return [];
    const groupText =
      groupBy !== 'nenhum' && reportData.groups.length > 0
        ? ` • ${reportData.groups.length} grupo(s)`
        : '';
    return [
      {
        label: 'Pedidos',
        value: reportData.totalOrders,
        subtext: `${reportData.deliveryCount} Ent. • ${reportData.pickupCount} Ret.${groupText}`,
        tone: 'neutral',
      },
      {
        label: 'Itens',
        value: `${reportData.totalItemQuantity} un.`,
        subtext: `${reportData.productSummary.length} prod.`,
        tone: 'emerald',
      },
      {
        label: 'Unidades',
        value: reportData.distinctUnitsCount,
        tone: 'neutral',
      },
      {
        label: 'Valor Total',
        value: `R$ ${formatCurrencyBR(reportData.grandTotalValor)}`,
        tone: 'emerald',
      },
    ];
  }, [reportData, groupBy]);

  const renderSpreadsheetPreview = () => {
    if (!reportData) return null;
    const cols = reportData.selectedColumns;
    const isGrouped = reportData.config.groupBy !== 'nenhum';
    const hasAnySummable = cols.some(c => c.summable);
    const firstSummableIdx = cols.findIndex(c => c.summable);
    const previewUsableMm = orientation === 'portrait' ? 194 : 281;
    const previewWidthsMm = computeBalancedColumnWidthsMm(reportData, previewUsableMm);
    const previewWidthPcts = previewWidthsMm.map(
      w => `${((w / previewUsableMm) * 100).toFixed(2)}%`
    );

    const tabs =
      format === 'XLSX'
        ? [
            { key: 'pedidos', label: 'Aba 1: Relatorio_Pedidos' },
            { key: 'resumo', label: 'Aba 2: Resumo_Itens' },
          ]
        : undefined;

    return (
      <ReportPreviewBanner
        tabs={tabs}
        activeTab={xlsxPreviewTab}
        onTabChange={key => setXlsxPreviewTab(key === 'resumo' ? 'resumo' : 'pedidos')}
        reportTitle={
          xlsxPreviewTab === 'resumo' && format === 'XLSX'
            ? 'Resumo Consolidado de Itens'
            : 'Relatório de Pedidos'
        }
        generatedAtLabel={reportData.generatedAtLabel}
        rightMeta={`${reportData.totalOrders} pedido(s) • Agrupado por: ${
          reportData.groupLabel
        } • ${orientation === 'portrait' ? 'A4 Retrato' : 'A4 Paisagem'}`}
        filterParts={[
          { label: 'Entrega', value: reportData.periodLabel },
          ...(reportData.orderPeriodLabel && reportData.orderPeriodLabel !== 'Todo o período'
            ? [{ label: 'Data do Pedido', value: reportData.orderPeriodLabel }]
            : []),
          { label: 'Unidade', value: reportData.unitLabel },
          { label: 'Status', value: reportData.statusLabel },
          { label: 'Ordem', value: reportData.sortLabel },
        ]}
      >
        {xlsxPreviewTab === 'resumo' && format === 'XLSX' ? (
          <div className="overflow-x-auto max-w-full max-h-[54vh]">
            <table className="w-full min-w-[460px] text-left border-collapse text-[11px]">
              <thead className="sticky top-0 bg-emerald-700 text-white text-[10px] font-bold uppercase">
                <tr>
                  <th className="py-2 px-2.5 text-center border border-emerald-800">SKU</th>
                  <th className="py-2 px-2.5 text-center border border-emerald-800">Produto</th>
                  <th className="py-2 px-2.5 text-center border border-emerald-800">Unidade</th>
                  <th className="py-2 px-2.5 text-center border border-emerald-800">Pedidos</th>
                  <th className="py-2 px-2.5 text-center border border-emerald-800">Qtd. Total</th>
                </tr>
              </thead>
              <tbody>
                {reportData.productSummary.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-slate-500 italic">
                      Nenhum item encontrado nos pedidos selecionados.
                    </td>
                  </tr>
                ) : (
                  reportData.productSummary.map((item, idx) => (
                    <tr key={item.produtoId} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50'}>
                      <td className="py-1.5 px-2 text-center font-mono text-slate-600 border border-slate-200">
                        {item.sku}
                      </td>
                      <td className="py-1.5 px-2 font-bold text-slate-900 border border-slate-200">
                        {item.descricao}
                      </td>
                      <td className="py-1.5 px-2 text-center text-slate-700 border border-slate-200">
                        {item.unidade}
                      </td>
                      <td className="py-1.5 px-2 text-center font-mono text-slate-700 border border-slate-200">
                        {item.ordersCount}
                      </td>
                      <td className="py-1.5 px-2 text-center font-mono font-bold text-emerald-800 border border-slate-200">
                        {item.totalQuantidade}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              <tfoot>
                <tr className="bg-emerald-800 text-white font-bold text-[11px]">
                  <td colSpan={4} className="py-2 px-2.5 border border-emerald-900">
                    TOTAL CONSOLIDADO ({reportData.productSummary.length} item(ns))
                  </td>
                  <td className="py-2 px-2 text-center font-mono border border-emerald-900">
                    {reportData.totalItemQuantity}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto max-w-full max-h-[54vh]">
            <table
              className="w-full table-fixed text-left border-collapse text-[11px]"
              style={{
                minWidth: `${Math.max(
                  orientation === 'portrait' ? 680 : 880,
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
                {reportData.orders.length === 0 ? (
                  <tr>
                    <td colSpan={cols.length} className="py-8 text-center text-slate-500 italic">
                      Nenhum pedido encontrado com os critérios selecionados.
                    </td>
                  </tr>
                ) : (
                  reportData.groups.map(group => (
                    <React.Fragment key={group.key}>
                      {isGrouped && (
                        <tr className="bg-emerald-100 text-emerald-950 font-bold text-[11px]">
                          <td colSpan={cols.length} className="py-1.5 px-2.5 border border-emerald-200">
                            {reportData.groupHeaderPrefix}: {group.label.toUpperCase()} ({group.totalOrders}{' '}
                            pedido(s) • {group.totalItemQuantity} item(ns))
                          </td>
                        </tr>
                      )}
                      {group.orders.map((orderRow, orderIdx) => {
                        const zebraBg = orderRow.isReplenishment
                          ? 'bg-sky-50'
                          : orderIdx % 2 === 0
                          ? 'bg-white'
                          : 'bg-slate-50';
                        const itemsToRender =
                          reportData.expandItems && orderRow.itens.length > 0
                            ? orderRow.itens
                            : [undefined];
                        const spanCount = itemsToRender.length;

                        return itemsToRender.map((item, subIdx) => (
                          <tr key={`${orderRow.orderId}-${subIdx}`} className={zebraBg}>
                            {cols.map(col => {
                              if (subIdx > 0 && col.level === 'order') return null;
                              const rowSpan =
                                subIdx === 0 && col.level === 'order' && spanCount > 1
                                  ? spanCount
                                  : undefined;
                              const alignCls =
                                col.align === 'center'
                                  ? 'text-center'
                                  : col.align === 'right'
                                  ? 'text-right'
                                  : 'text-left';

                              const combined = getPedidosReportCombinedParts(orderRow, col.key);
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
                                    rowSpan={rowSpan}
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

                              const text = getPedidosReportOrderCellText(orderRow, col.key, item);
                              const extraCls =
                                col.key === 'quantidadeItem'
                                  ? 'font-mono font-bold text-emerald-800'
                                  : col.key === 'valorTotal'
                                  ? 'font-mono font-bold text-slate-900'
                                  : col.kind === 'currency'
                                  ? 'font-mono text-slate-800 whitespace-nowrap'
                                  : 'text-slate-700 whitespace-pre-line';
                              return (
                                <td
                                  key={col.key}
                                  rowSpan={rowSpan}
                                  className={`py-1.5 px-2 border border-slate-200 align-middle ${alignCls} ${extraCls}`}
                                >
                                  {text}
                                </td>
                              );
                            })}
                          </tr>
                        ));
                      })}
                    </React.Fragment>
                  ))
                )}
              </tbody>
              <tfoot>
                {!hasAnySummable ? (
                  <tr className="bg-emerald-800 text-white font-bold text-[11px]">
                    <td colSpan={cols.length} className="py-2 px-2.5 border border-emerald-900">
                      TOTAL GERAL: {reportData.totalOrders} pedido(s) • {reportData.totalItemQuantity}{' '}
                      item(ns) • R$ {formatCurrencyBR(reportData.grandTotalValor)}
                    </td>
                  </tr>
                ) : (
                  <tr className="bg-emerald-800 text-white font-bold text-[11px]">
                    {cols.map((col, idx) => {
                      if (idx === 0 && firstSummableIdx > 1) {
                        return (
                          <td
                            key={col.key}
                            colSpan={firstSummableIdx}
                            className="py-2 px-2.5 border border-emerald-900"
                          >
                            TOTAL GERAL ({reportData.totalOrders} ped.
                            {isGrouped && reportData.groups.length > 0
                              ? ` • ${reportData.groups.length} grupo(s)`
                              : ''}
                            )
                          </td>
                        );
                      }
                      if (idx > 0 && idx < firstSummableIdx) return null;
                      const alignCls =
                        col.align === 'center'
                          ? 'text-center'
                          : col.align === 'right'
                          ? 'text-right'
                          : 'text-left';
                      if (col.summable) {
                        const total = getPedidosReportColumnTotal(reportData, col.key) ?? 0;
                        return (
                          <td
                            key={col.key}
                            className={`py-2 px-2 border border-emerald-900 font-mono whitespace-nowrap ${alignCls}`}
                          >
                            {col.kind === 'currency' ? `R$ ${formatCurrencyBR(total)}` : total}
                          </td>
                        );
                      }
                      return (
                        <td key={col.key} className="py-2 px-2 border border-emerald-900">
                          {idx === firstSummableIdx ? `TOTAL (${reportData.totalOrders})` : ''}
                        </td>
                      );
                    })}
                  </tr>
                )}
              </tfoot>
            </table>
          </div>
        )}
      </ReportPreviewBanner>
    );
  };

  const renderDatePeriodField = <T extends string>(params: {
    label: string;
    selectAriaLabel: string;
    startAriaLabel: string;
    endAriaLabel: string;
    preset: T;
    options: DatePresetOption<T>[];
    onPresetChange: (next: T) => void;
    startDate: string;
    endDate: string;
    onStartDateChange: (value: string) => void;
    onEndDateChange: (value: string) => void;
    isInvalid: boolean;
    invalidMessage: string;
  }) => {
    const isActive = params.preset !== 'TODOS';
    return (
      <div className="min-w-0">
        <span className="block text-[10px] font-semibold text-slate-500 mb-0.5">
          {params.label}
        </span>
        <div className="relative">
          <Calendar
            className={`w-3.5 h-3.5 pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 ${
              isActive ? 'text-brand-600' : 'text-slate-400'
            }`}
            aria-hidden="true"
          />
          <select
            aria-label={params.selectAriaLabel}
            value={params.preset}
            onChange={e => params.onPresetChange(e.target.value as T)}
            className={`w-full h-9 appearance-none border rounded-lg pl-8 pr-8 text-xs font-semibold outline-none focus:border-brand-500 cursor-pointer ${
              isActive
                ? 'bg-brand-50/50 border-brand-300 text-brand-900'
                : 'bg-white border-slate-300 text-slate-800'
            }`}
          >
            {params.options.map(opt => (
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

        {params.preset === 'PERSONALIZADO' && (
          <div className="grid grid-cols-2 gap-1.5 mt-1.5 min-w-0">
            <div className="min-w-0">
              <span className="block text-[10px] font-semibold text-slate-500 mb-0.5">De</span>
              <input
                type="date"
                value={params.startDate}
                max={params.endDate || undefined}
                onChange={e => params.onStartDateChange(e.target.value)}
                aria-label={params.startAriaLabel}
                className="w-full min-w-0 max-w-full h-8 bg-white border border-slate-300 rounded-lg px-2 font-mono text-[11px] text-slate-800 focus:outline-none focus:border-brand-500"
              />
            </div>
            <div className="min-w-0">
              <span className="block text-[10px] font-semibold text-slate-500 mb-0.5">Até</span>
              <input
                type="date"
                value={params.endDate}
                min={params.startDate || undefined}
                onChange={e => params.onEndDateChange(e.target.value)}
                aria-label={params.endAriaLabel}
                className="w-full min-w-0 max-w-full h-8 bg-white border border-slate-300 rounded-lg px-2 font-mono text-[11px] text-slate-800 focus:outline-none focus:border-brand-500"
              />
            </div>
          </div>
        )}

        {params.isInvalid && (
          <p className="text-[11px] font-semibold text-rose-600 mt-1">{params.invalidMessage}</p>
        )}
      </div>
    );
  };

  return (
    <ReportModalShell
      isOpen={isOpen}
      onClose={onClose}
      step={step}
      title="Relatório de Pedidos"
      configSubtitle="Escolha formato, períodos, filtros, agrupamento, ordenação e colunas"
      format={format}
      orientation={orientation}
      busy={exporting}
      canPreview={selectedColumns.length > 0 && !isInvalidDateRange}
      kpis={kpis}
      onOpenPreview={() => void handleOpenPreview()}
      onBackToConfig={handleBackToConfig}
      onConfirmDownload={() => void handleConfirmDownload()}
    >
      {step === 'preview' ? (
        format === 'PDF' && pdfPreviewUrl ? (
          <ReportPdfPreviewFrame
            pdfUrl={pdfPreviewUrl}
            iframeTitle="Prévia do Relatório de Pedidos PDF"
            fallbackContent={renderSpreadsheetPreview()}
          />
        ) : (
          renderSpreadsheetPreview()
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

          {/* 2. Filtros */}
          <ReportFiltersCard
            hasClearableFilters={hasClearableFilters}
            onClearFilters={handleClearFilters}
            showScopeToggle={hasActiveFilterDiff}
            scopeLabel="Base de pedidos"
            scopeSummary={
              reportData
                ? `${reportData.unitLabel} • ${reportData.statusLabel}${
                    searchTerm.trim() ? ` • Busca: "${searchTerm.trim()}"` : ''
                  }`
                : undefined
            }
            scope={scope}
            filteredCount={filteredOrders.length}
            totalCount={orders.length}
            onScopeChange={setScope}
          >
            {/* Data da Entrega + Data do Pedido */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 min-w-0">
              {renderDatePeriodField({
                label: 'Data da Entrega',
                selectAriaLabel: 'Filtrar por data da entrega',
                startAriaLabel: 'Data inicial de entrega',
                endAriaLabel: 'Data final de entrega',
                preset: deliveryDatePreset,
                options: deliveryPresetOptions,
                onPresetChange: handleDeliveryPresetChange,
                startDate: deliveryStartDate,
                endDate: deliveryEndDate,
                onStartDateChange: setDeliveryStartDate,
                onEndDateChange: setDeliveryEndDate,
                isInvalid: isInvalidDeliveryDateRange,
                invalidMessage: 'A data inicial de entrega não pode ser maior que a data final.',
              })}
              {renderDatePeriodField({
                label: 'Data do Pedido',
                selectAriaLabel: 'Filtrar por data do pedido',
                startAriaLabel: 'Data inicial do pedido',
                endAriaLabel: 'Data final do pedido',
                preset: orderDatePreset,
                options: orderPresetOptions,
                onPresetChange: handleOrderPresetChange,
                startDate: orderStartDate,
                endDate: orderEndDate,
                onStartDateChange: setOrderStartDate,
                onEndDateChange: setOrderEndDate,
                isInvalid: isInvalidOrderDateRange,
                invalidMessage: 'A data inicial do pedido não pode ser maior que a data final.',
              })}
            </div>

            {/* Status + Unidade de Origem + Unidade de Retirada + Modalidade */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 pt-2.5 border-t border-slate-100">
              <div>
                <span className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                  Status
                </span>
                <div className="relative">
                  <select
                    aria-label="Filtrar por status do pedido"
                    value={reportStatusFilter}
                    onChange={e =>
                      handleReportStatusFilterChange(e.target.value as PedidosReportStatusFilter)
                    }
                    className="w-full h-9 appearance-none bg-white border border-slate-300 rounded-lg pl-3 pr-8 text-xs font-semibold text-slate-800 outline-none focus:border-brand-500 cursor-pointer"
                  >
                    <option value="SEM_CANCELADOS">Sem os Cancelados</option>
                    <option value="TODOS">Todos os Status</option>
                    <option value="SEM_ENTREGUES">Em Aberto (Sem Entregues/Cancelados)</option>
                    <option value="PENDENTE">Pendente</option>
                    <option value="CONFIRMADO">Confirmado</option>
                    <option value="EM_PRODUCAO">Em Produção</option>
                    <option value="PRONTO">Pronto</option>
                    <option value="EM_ROTA">Em Rota</option>
                    <option value="ENTREGUE">Entregue</option>
                    <option value="CANCELADO">Cancelado</option>
                  </select>
                  <ChevronDown
                    className="w-4 h-4 text-slate-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                </div>
              </div>

              <div>
                <span className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                  Unidade de Origem
                </span>
                <div className="relative">
                  <select
                    aria-label="Filtrar por unidade de origem"
                    value={originUnitFilter}
                    onChange={e => setOriginUnitFilter(e.target.value)}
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
                  Unidade de Retirada
                </span>
                <div className="relative">
                  <select
                    aria-label="Filtrar por unidade de retirada"
                    value={pickupUnitFilter}
                    onChange={e => setPickupUnitFilter(e.target.value)}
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
                  Modalidade
                </span>
                <div className="relative">
                  <select
                    aria-label="Filtrar por modalidade"
                    value={modalityFilter}
                    onChange={e =>
                      setModalityFilter(e.target.value as 'TODAS' | 'DELIVERY' | 'RETIRADA')
                    }
                    className="w-full h-9 appearance-none bg-white border border-slate-300 rounded-lg pl-3 pr-8 text-xs font-semibold text-slate-800 outline-none focus:border-brand-500 cursor-pointer"
                  >
                    <option value="TODAS">Todas (Entrega e Retirada)</option>
                    <option value="DELIVERY">Entrega (Delivery)</option>
                    <option value="RETIRADA">Retirada na Loja</option>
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
            groupOptions={PEDIDOS_REPORT_GROUP_OPTIONS}
            sortBy={sortBy}
            onSortByChange={val => setSortBy(val)}
            sortOptions={PEDIDOS_REPORT_SORT_OPTIONS}
            sortDirection={sortDirection}
            onToggleSortDirection={() =>
              setSortDirection(prev => (prev === 'asc' ? 'desc' : 'asc'))
            }
            columns={PEDIDOS_REPORT_COLUMNS}
            defaultColumns={DEFAULT_PEDIDOS_REPORT_COLUMNS}
            selectedColumns={selectedColumns}
            onSelectedColumnsChange={setSelectedColumns}
            optionalColumnsTitle="Colunas Adicionais (Contato, Status e Financeiro)"
          />
        </div>
      )}
    </ReportModalShell>
  );
};
