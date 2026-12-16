import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, ChevronDown } from 'lucide-react';
import { formatCurrencyBR } from './CurrencyInput';
import { toLocalDateKey } from './ProgramacaoProducaoModal';
import {
  ReportFiltersCard,
  ReportFormat,
  ReportKpiItem,
  ReportModalShell,
  ReportOrganizationCard,
  ReportOrientation,
  ReportOutputStrip,
  ReportPdfPreviewFrame,
  ReportSelectOption,
  ReportSortDirection,
} from './ReportModalShell';
import { TabularReportPreviewTable } from './TabularReportPreviewTable';
import {
  FinancialPaymentChannel,
  Order,
  OrderFinancialRecord,
  Product,
  StoreUnit,
} from '../types';
import {
  BONIFICADO_MOTIVO_OPTIONS,
  getBonificadoMotivoLabel,
  getOrderBonifiedCommercialValue,
  isOrderBonified,
} from '../utils/bonificacao';
import { resolveOrderBillingUnitId } from '../utils/faturamentoReportData';
import { DEFAULT_FINANCIAL_PAYMENT_CHANNELS } from '../utils/financialReconciliation';
import {
  TabularCellTone,
  TabularReportColumnDef,
  TabularReportData,
  TabularReportGroup,
  TabularReportRow,
} from '../utils/tabularReportTypes';

export type BonificacoesReportColumnKey =
  | 'numeroPedido'
  | 'data'
  | 'clienteNome'
  | 'motivo'
  | 'unidadeDestino'
  | 'itensResumo'
  | 'valorComercial'
  | 'qtdItens'
  | 'valorCobrado'
  | 'unidadeOrigem'
  | 'modalidade'
  | 'observacoes';

export type BonificacoesReportGroupBy = 'motivo' | 'unidade' | 'mes' | 'nenhum';

export type BonificacoesReportSortBy =
  | 'data'
  | 'valorComercial'
  | 'cliente'
  | 'numeroPedido'
  | 'motivo';

type PeriodPreset =
  | 'ESTE_MES'
  | 'MES_ANTERIOR'
  | 'ULTIMOS_30_DIAS'
  | 'ESTE_ANO'
  | 'TODO_PERIODO'
  | 'PERSONALIZADO';

interface BonificacoesReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  orders: Order[];
  products: Product[];
  units: StoreUnit[];
  initialUnitId: string;
  financialRecords: OrderFinancialRecord[];
  financialChannels: FinancialPaymentChannel[];
}

const BONIFICACOES_REPORT_COLUMNS: Array<TabularReportColumnDef<BonificacoesReportColumnKey>> = [
  {
    key: 'numeroPedido',
    label: 'Nº Pedido',
    shortLabel: 'Pedido',
    isDefault: true,
    kind: 'text',
    align: 'center',
    pdfWeight: 12,
    pdfMinWidthMm: 18,
    pdfMaxWidthMm: 26,
    excelWch: 15,
    excelMinWch: 12,
    excelMaxWch: 20,
  },
  {
    key: 'data',
    label: 'Data',
    shortLabel: 'Data',
    isDefault: true,
    kind: 'text',
    align: 'center',
    pdfWeight: 13,
    pdfMinWidthMm: 18,
    pdfMaxWidthMm: 24,
    excelWch: 13,
    excelMinWch: 11,
    excelMaxWch: 16,
  },
  {
    key: 'clienteNome',
    label: 'Cliente',
    shortLabel: 'Cliente',
    isDefault: true,
    kind: 'text',
    align: 'left',
    pdfWeight: 20,
    pdfMinWidthMm: 24,
    pdfMaxWidthMm: 46,
    excelWch: 24,
    excelMinWch: 16,
    excelMaxWch: 36,
    isFlexible: true,
  },
  {
    key: 'motivo',
    label: 'Motivo',
    shortLabel: 'Motivo',
    isDefault: true,
    kind: 'badge',
    align: 'left',
    pdfWeight: 18,
    pdfMinWidthMm: 22,
    pdfMaxWidthMm: 38,
    excelWch: 24,
    excelMinWch: 16,
    excelMaxWch: 32,
  },
  {
    key: 'unidadeDestino',
    label: 'Unidade Destino',
    shortLabel: 'Destino',
    isDefault: true,
    kind: 'text',
    align: 'left',
    pdfWeight: 16,
    pdfMinWidthMm: 20,
    pdfMaxWidthMm: 34,
    excelWch: 20,
    excelMinWch: 14,
    excelMaxWch: 28,
  },
  {
    key: 'itensResumo',
    label: 'Itens',
    shortLabel: 'Itens',
    isDefault: true,
    kind: 'text',
    align: 'left',
    pdfWeight: 24,
    pdfMinWidthMm: 26,
    pdfMaxWidthMm: 56,
    excelWch: 30,
    excelMinWch: 18,
    excelMaxWch: 46,
    isFlexible: true,
  },
  {
    key: 'valorComercial',
    label: 'Valor Comercial',
    shortLabel: 'V. Comercial',
    isDefault: true,
    kind: 'currency',
    align: 'right',
    pdfWeight: 15,
    pdfMinWidthMm: 20,
    pdfMaxWidthMm: 30,
    excelWch: 16,
    excelMinWch: 14,
    excelMaxWch: 20,
    summable: true,
  },
  {
    key: 'qtdItens',
    label: 'Qtd. Itens',
    shortLabel: 'Qtd.',
    isDefault: false,
    kind: 'number',
    align: 'right',
    pdfWeight: 10,
    pdfMinWidthMm: 14,
    pdfMaxWidthMm: 20,
    excelWch: 11,
    excelMinWch: 9,
    excelMaxWch: 14,
    summable: true,
  },
  {
    key: 'valorCobrado',
    label: 'Valor Cobrado',
    shortLabel: 'V. Cobrado',
    isDefault: false,
    kind: 'currency',
    align: 'right',
    pdfWeight: 14,
    pdfMinWidthMm: 18,
    pdfMaxWidthMm: 28,
    excelWch: 15,
    excelMinWch: 13,
    excelMaxWch: 19,
    summable: true,
  },
  {
    key: 'unidadeOrigem',
    label: 'Unidade Origem',
    shortLabel: 'Origem',
    isDefault: false,
    kind: 'text',
    align: 'left',
    pdfWeight: 15,
    pdfMinWidthMm: 18,
    pdfMaxWidthMm: 32,
    excelWch: 18,
    excelMinWch: 14,
    excelMaxWch: 26,
  },
  {
    key: 'modalidade',
    label: 'Modalidade',
    shortLabel: 'Modalidade',
    isDefault: false,
    kind: 'text',
    align: 'center',
    pdfWeight: 12,
    pdfMinWidthMm: 16,
    pdfMaxWidthMm: 22,
    excelWch: 13,
    excelMinWch: 11,
    excelMaxWch: 16,
  },
  {
    key: 'observacoes',
    label: 'Observações',
    shortLabel: 'Obs.',
    isDefault: false,
    kind: 'text',
    align: 'left',
    pdfWeight: 20,
    pdfMinWidthMm: 22,
    pdfMaxWidthMm: 46,
    excelWch: 26,
    excelMinWch: 16,
    excelMaxWch: 40,
    isFlexible: true,
  },
];

const DEFAULT_COLUMNS: BonificacoesReportColumnKey[] = BONIFICACOES_REPORT_COLUMNS.filter(
  c => c.isDefault
).map(c => c.key);

const GROUP_OPTIONS: Array<ReportSelectOption<BonificacoesReportGroupBy>> = [
  { value: 'motivo', label: 'Motivo da Bonificação' },
  { value: 'unidade', label: 'Unidade de Destino' },
  { value: 'mes', label: 'Mês / Ano' },
  { value: 'nenhum', label: 'Sem Agrupamento' },
];

const SORT_OPTIONS: Array<ReportSelectOption<BonificacoesReportSortBy>> = [
  { value: 'data', label: 'Data' },
  { value: 'valorComercial', label: 'Valor Comercial' },
  { value: 'cliente', label: 'Cliente' },
  { value: 'numeroPedido', label: 'Nº Pedido' },
  { value: 'motivo', label: 'Motivo' },
];

const PERIOD_PRESET_OPTIONS: Array<{ value: PeriodPreset; label: string }> = [
  { value: 'ESTE_MES', label: 'Este mês' },
  { value: 'MES_ANTERIOR', label: 'Mês anterior' },
  { value: 'ULTIMOS_30_DIAS', label: 'Últimos 30 dias' },
  { value: 'ESTE_ANO', label: 'Este ano' },
  { value: 'TODO_PERIODO', label: 'Todo o período' },
  { value: 'PERSONALIZADO', label: 'Período personalizado' },
];

function computePresetRange(preset: PeriodPreset): { start: string; end: string } {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  const pad = (n: number) => String(n).padStart(2, '0');
  const fmtLocal = (d: Date) =>
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

  if (preset === 'ESTE_MES') {
    const start = `${y}-${pad(m + 1)}-01`;
    const lastDay = new Date(y, m + 1, 0);
    return { start, end: fmtLocal(lastDay) };
  }
  if (preset === 'MES_ANTERIOR') {
    const firstPrev = new Date(y, m - 1, 1);
    const lastPrev = new Date(y, m, 0);
    return { start: fmtLocal(firstPrev), end: fmtLocal(lastPrev) };
  }
  if (preset === 'ULTIMOS_30_DIAS') {
    const startDate = new Date(now);
    startDate.setDate(startDate.getDate() - 29);
    return { start: fmtLocal(startDate), end: fmtLocal(now) };
  }
  if (preset === 'ESTE_ANO') {
    return { start: `${y}-01-01`, end: `${y}-12-31` };
  }
  return { start: '', end: '' };
}

function formatDateBrShort(ymd: string): string {
  if (!ymd) return '';
  const [y, m, d] = ymd.split('-');
  if (!y || !m || !d) return ymd;
  return `${d}/${m}/${y}`;
}

function formatOrderDateBR(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

function formatMonthYearLabel(iso?: string): { key: string; label: string } {
  if (!iso) return { key: '0000-00', label: 'Sem Data' };
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { key: '0000-00', label: 'Sem Data' };
  const y = d.getFullYear();
  const m = d.getMonth();
  const monthNames = [
    'Janeiro',
    'Fevereiro',
    'Março',
    'Abril',
    'Maio',
    'Junho',
    'Julho',
    'Agosto',
    'Setembro',
    'Outubro',
    'Novembro',
    'Dezembro',
  ];
  return {
    key: `${y}-${String(m + 1).padStart(2, '0')}`,
    label: `${monthNames[m]} / ${y}`,
  };
}

export const BonificacoesReportModal: React.FC<BonificacoesReportModalProps> = ({
  isOpen,
  onClose,
  orders,
  products,
  units,
  initialUnitId,
  financialRecords,
  financialChannels,
}) => {
  const [step, setStep] = useState<'config' | 'preview'>('config');
  const [format, setFormat] = useState<ReportFormat>('PDF');
  const [orientation, setOrientation] = useState<ReportOrientation>('landscape');
  const [periodPreset, setPeriodPreset] = useState<PeriodPreset>('ESTE_MES');
  const [startDate, setStartDate] = useState<string>(() => computePresetRange('ESTE_MES').start);
  const [endDate, setEndDate] = useState<string>(() => computePresetRange('ESTE_MES').end);
  const [motivoFilter, setMotivoFilter] = useState<string>('TODOS');
  const [unitFilter, setUnitFilter] = useState<string>('TODAS');
  const [groupBy, setGroupBy] = useState<BonificacoesReportGroupBy>('motivo');
  const [sortBy, setSortBy] = useState<BonificacoesReportSortBy>('data');
  const [sortDirection, setSortDirection] = useState<ReportSortDirection>('desc');
  const [selectedColumns, setSelectedColumns] =
    useState<BonificacoesReportColumnKey[]>(DEFAULT_COLUMNS);
  const [includeSummaryInPdf, setIncludeSummaryInPdf] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null);
  const [previewTab, setPreviewTab] = useState<'main' | 'summary'>('main');

  const pdfBlobRef = useRef<Blob | null>(null);
  const xlsxBufferRef = useRef<Uint8Array | null>(null);

  const clearPreviewArtifacts = useCallback(() => {
    if (pdfPreviewUrl) {
      URL.revokeObjectURL(pdfPreviewUrl);
    }
    setPdfPreviewUrl(null);
    pdfBlobRef.current = null;
    xlsxBufferRef.current = null;
  }, [pdfPreviewUrl]);

  useEffect(() => {
    if (isOpen) {
      const range = computePresetRange('ESTE_MES');
      setStep('config');
      setPeriodPreset('ESTE_MES');
      setStartDate(range.start);
      setEndDate(range.end);
      setMotivoFilter('TODOS');
      setUnitFilter(initialUnitId && initialUnitId !== 'all' ? initialUnitId : 'TODAS');
      setPreviewTab('main');
    } else {
      clearPreviewArtifacts();
    }
  }, [isOpen, initialUnitId]);

  useEffect(() => {
    return () => {
      if (pdfPreviewUrl) {
        URL.revokeObjectURL(pdfPreviewUrl);
      }
    };
  }, [pdfPreviewUrl]);

  const effectiveChannels = useMemo(
    () =>
      financialChannels.length > 0 ? financialChannels : DEFAULT_FINANCIAL_PAYMENT_CHANNELS,
    [financialChannels]
  );

  const financialRecordsByOrderId = useMemo(
    () => new Map(financialRecords.map(r => [r.pedidoId, r])),
    [financialRecords]
  );

  const prodMap = useMemo(() => new Map(products.map(p => [p.id, p])), [products]);
  const unitMap = useMemo(() => new Map(units.map(u => [u.id, u])), [units]);
  const sortedUnits = useMemo(
    () => [...units].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
    [units]
  );

  const isInvalidDateRange = Boolean(startDate && endDate && startDate > endDate);

  const handlePresetChange = (preset: PeriodPreset) => {
    setPeriodPreset(preset);
    if (preset === 'PERSONALIZADO') return;
    const range = computePresetRange(preset);
    setStartDate(range.start);
    setEndDate(range.end);
  };

  interface EnrichedBonificadoRow {
    order: Order;
    dateIso: string;
    dateKey: string;
    dateBr: string;
    motivoKey: string;
    motivoLabel: string;
    destUnitId: string;
    destUnitName: string;
    originUnitName: string;
    itensResumo: string;
    qtdItens: number;
    valorComercial: number;
    valorCobrado: number;
    modalidadeLabel: string;
    monthInfo: { key: string; label: string };
  }

  const allBonifiedRows = useMemo<EnrichedBonificadoRow[]>(() => {
    return orders
      .filter(o =>
        isOrderBonified(o, financialRecordsByOrderId.get(o.id), effectiveChannels)
      )
      .map(o => {
        const dateIso = o.dataHoraEntrega || o.dataPedido || '';
        const dateKey = dateIso ? toLocalDateKey(dateIso) : '';
        const motivoKey =
          o.bonificadoMotivo || (o.bonificado ? 'CORTESIA_SEM_MOTIVO' : 'FINANCEIRO_LEGADO');
        const motivoLabel = o.bonificadoMotivo
          ? getBonificadoMotivoLabel(o.bonificadoMotivo)
          : o.bonificado
          ? 'Cortesia / Bonificação'
          : 'Financeiro (legado)';
        const destUnitId = resolveOrderBillingUnitId(o);
        const destUnitName = unitMap.get(destUnitId)?.nome || 'Unidade não informada';
        const originUnitName = unitMap.get(o.unidadeOrigemId)?.nome || 'Unidade não informada';
        const itens = o.itens || [];
        const qtdItens = itens.reduce((sum, item) => sum + (Number(item.quantidade) || 0), 0);
        const itensResumo =
          itens
            .map(item => `${item.quantidade}x ${prodMap.get(item.produtoId)?.descricao || 'Produto'}`)
            .join(', ') || 'Sem itens';
        const valorComercial = getOrderBonifiedCommercialValue(o);
        const valorCobrado = Math.max(0, Number(o.valorTotal) || 0);
        const modalidadeLabel = o.tipoEntrega === 'DELIVERY' ? 'Delivery' : 'Retirada';
        return {
          order: o,
          dateIso,
          dateKey,
          dateBr: formatOrderDateBR(dateIso),
          motivoKey,
          motivoLabel,
          destUnitId,
          destUnitName,
          originUnitName,
          itensResumo,
          qtdItens,
          valorComercial,
          valorCobrado,
          modalidadeLabel,
          monthInfo: formatMonthYearLabel(dateIso),
        };
      });
  }, [orders, financialRecordsByOrderId, effectiveChannels, unitMap, prodMap]);

  const filteredRows = useMemo(() => {
    if (isInvalidDateRange) return [];
    return allBonifiedRows.filter(r => {
      if (startDate && (!r.dateKey || r.dateKey < startDate)) return false;
      if (endDate && (!r.dateKey || r.dateKey > endDate)) return false;
      if (motivoFilter !== 'TODOS' && r.motivoKey !== motivoFilter) return false;
      if (unitFilter !== 'TODAS' && r.destUnitId !== unitFilter) return false;
      return true;
    });
  }, [allBonifiedRows, isInvalidDateRange, startDate, endDate, motivoFilter, unitFilter]);

  const sortedRows = useMemo(() => {
    const dir = sortDirection === 'asc' ? 1 : -1;
    return [...filteredRows].sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'data') {
        const ta = new Date(a.dateIso || 0).getTime();
        const tb = new Date(b.dateIso || 0).getTime();
        cmp = ta - tb;
      } else if (sortBy === 'valorComercial') {
        cmp = a.valorComercial - b.valorComercial;
      } else if (sortBy === 'cliente') {
        cmp = a.order.clienteNome.localeCompare(b.order.clienteNome, 'pt-BR');
      } else if (sortBy === 'numeroPedido') {
        cmp = a.order.numeroPedido.localeCompare(b.order.numeroPedido, 'pt-BR');
      } else if (sortBy === 'motivo') {
        cmp = a.motivoLabel.localeCompare(b.motivoLabel, 'pt-BR');
      }
      if (cmp !== 0) return cmp * dir;
      return a.order.numeroPedido.localeCompare(b.order.numeroPedido, 'pt-BR');
    });
  }, [filteredRows, sortBy, sortDirection]);

  const reportData = useMemo<TabularReportData<BonificacoesReportColumnKey> | null>(() => {
    if (selectedColumns.length === 0) return null;
    const selectedColDefs = BONIFICACOES_REPORT_COLUMNS.filter(c =>
      selectedColumns.includes(c.key)
    );

    const buildRow = (r: EnrichedBonificadoRow): TabularReportRow<BonificacoesReportColumnKey> => {
      const reasonTone: TabularCellTone =
        r.motivoKey === 'REPOSICAO_AVARIA'
          ? 'amber'
          : r.motivoKey === 'USO_INTERNO'
          ? 'slate'
          : 'sky';

      return {
        key: r.order.id,
        rowTone: 'default',
        cells: {
          numeroPedido: { text: r.order.numeroPedido, tone: 'bold' },
          data: { text: r.dateBr },
          clienteNome: { text: r.order.clienteNome, tone: 'bold' },
          motivo: { text: r.motivoLabel, tone: reasonTone, badge: true },
          unidadeDestino: { text: r.destUnitName },
          itensResumo: { text: r.itensResumo },
          valorComercial: {
            text: `R$ ${formatCurrencyBR(r.valorComercial)}`,
            numValue: r.valorComercial,
            tone: 'emerald',
          },
          qtdItens: { text: String(r.qtdItens), numValue: r.qtdItens },
          valorCobrado: {
            text: `R$ ${formatCurrencyBR(r.valorCobrado)}`,
            numValue: r.valorCobrado,
            tone: r.valorCobrado > 0 ? 'bold' : 'slate',
          },
          unidadeOrigem: { text: r.originUnitName },
          modalidade: { text: r.modalidadeLabel },
          observacoes: { text: (r.order.observacoes || '').trim() || '—' },
        },
      };
    };

    const computeSubtotals = (
      items: EnrichedBonificadoRow[]
    ): Partial<Record<BonificacoesReportColumnKey, number>> => {
      const totals: Partial<Record<BonificacoesReportColumnKey, number>> = {};
      if (selectedColumns.includes('valorComercial')) {
        totals.valorComercial = Number(
          items.reduce((s, r) => s + r.valorComercial, 0).toFixed(2)
        );
      }
      if (selectedColumns.includes('qtdItens')) {
        totals.qtdItens = items.reduce((s, r) => s + r.qtdItens, 0);
      }
      if (selectedColumns.includes('valorCobrado')) {
        totals.valorCobrado = Number(
          items.reduce((s, r) => s + r.valorCobrado, 0).toFixed(2)
        );
      }
      return totals;
    };

    const groups: Array<TabularReportGroup<BonificacoesReportColumnKey>> = [];
    if (groupBy === 'nenhum') {
      groups.push({
        key: 'all',
        label: 'Todos os Pedidos Bonificados',
        rows: sortedRows.map(buildRow),
        subtotals: computeSubtotals(sortedRows),
      });
    } else {
      const map = new Map<string, { sortKey: string; label: string; items: EnrichedBonificadoRow[] }>();
      sortedRows.forEach(r => {
        let key = '';
        let label = '';
        let sortKey = '';
        if (groupBy === 'motivo') {
          key = r.motivoKey;
          label = r.motivoLabel;
          sortKey = r.motivoLabel;
        } else if (groupBy === 'unidade') {
          key = r.destUnitId;
          label = r.destUnitName;
          sortKey = r.destUnitName;
        } else {
          key = r.monthInfo.key;
          label = r.monthInfo.label;
          sortKey = r.monthInfo.key;
        }
        const existing = map.get(key);
        if (existing) {
          existing.items.push(r);
        } else {
          map.set(key, { sortKey, label, items: [r] });
        }
      });

      const entries = Array.from(map.entries()).sort(([, a], [, b]) =>
        groupBy === 'mes'
          ? b.sortKey.localeCompare(a.sortKey)
          : a.sortKey.localeCompare(b.sortKey, 'pt-BR')
      );

      entries.forEach(([key, entry]) => {
        const groupTotal = entry.items.reduce((s, r) => s + r.valorComercial, 0);
        groups.push({
          key,
          label: entry.label,
          headerSummary: `${entry.items.length} ${
            entry.items.length === 1 ? 'pedido' : 'pedidos'
          } • R$ ${formatCurrencyBR(groupTotal)}`,
          subtotalLabel: `Subtotal — ${entry.label}`,
          rows: entry.items.map(buildRow),
          subtotals: computeSubtotals(entry.items),
        });
      });
    }

    const allRows = groups.flatMap(g => g.rows);
    const grandTotals = computeSubtotals(sortedRows);

    // Summary by Motivo
    const motivoBucket = new Map<
      string,
      { label: string; count: number; items: number; commercial: number }
    >();
    let totalCommercialSum = 0;
    sortedRows.forEach(r => {
      totalCommercialSum += r.valorComercial;
      const cur = motivoBucket.get(r.motivoKey) || {
        label: r.motivoLabel,
        count: 0,
        items: 0,
        commercial: 0,
      };
      cur.count += 1;
      cur.items += r.qtdItens;
      cur.commercial = Number((cur.commercial + r.valorComercial).toFixed(2));
      motivoBucket.set(r.motivoKey, cur);
    });

    const motivoSummaryEntries = Array.from(motivoBucket.values()).sort(
      (a, b) => b.commercial - a.commercial || b.count - a.count
    );

    const summaryRows: TabularReportRow[] = motivoSummaryEntries.map(m => {
      const share =
        totalCommercialSum > 0 ? ((m.commercial / totalCommercialSum) * 100).toFixed(1) : '0.0';
      return {
        key: m.label,
        cells: {
          motivo: { text: m.label, tone: 'bold' },
          pedidos: { text: String(m.count), numValue: m.count, tone: 'bold' },
          itens: { text: String(m.items), numValue: m.items },
          valorComercial: {
            text: `R$ ${formatCurrencyBR(m.commercial)}`,
            numValue: m.commercial,
            tone: 'emerald',
          },
          participacao: { text: `${share}%` },
        },
      };
    });

    const totalPedidosCount = sortedRows.length;
    const totalItensCount = sortedRows.reduce((s, r) => s + r.qtdItens, 0);

    const now = new Date();
    const generatedAtLabel = `${String(now.getDate()).padStart(2, '0')}/${String(
      now.getMonth() + 1
    ).padStart(2, '0')}/${now.getFullYear()} ${String(now.getHours()).padStart(
      2,
      '0'
    )}:${String(now.getMinutes()).padStart(2, '0')}`;

    const periodText =
      !startDate && !endDate
        ? 'Todo o período'
        : startDate && endDate
        ? startDate === endDate
          ? formatDateBrShort(startDate)
          : `${formatDateBrShort(startDate)} até ${formatDateBrShort(endDate)}`
        : startDate
        ? `A partir de ${formatDateBrShort(startDate)}`
        : `Até ${formatDateBrShort(endDate)}`;

    const motivoFilterLabel =
      motivoFilter === 'TODOS'
        ? 'Todos'
        : motivoFilter === 'CORTESIA_SEM_MOTIVO'
        ? 'Cortesia / Bonificação'
        : motivoFilter === 'FINANCEIRO_LEGADO'
        ? 'Financeiro (legado)'
        : getBonificadoMotivoLabel(motivoFilter);

    const groupOpt = GROUP_OPTIONS.find(o => o.value === groupBy);
    const sortOpt = SORT_OPTIONS.find(o => o.value === sortBy);
    const groupPrefixMap: Record<BonificacoesReportGroupBy, string> = {
      motivo: 'MOTIVO',
      unidade: 'UNIDADE',
      mes: 'MÊS',
      nenhum: '',
    };

    return {
      title: 'Relatório de Pedidos Bonificados',
      filePrefix: 'Beju_Caramelos_Relatorio_Bonificacoes',
      sheetName: 'Pedidos_Bonificados',
      mainTabLabel: 'Aba 1: Pedidos_Bonificados',
      orientation,
      isGrouped: groupBy !== 'nenhum',
      groupLabel: groupOpt?.label || 'Motivo da Bonificação',
      groupHeaderPrefix: groupPrefixMap[groupBy],
      itemNounSingular: 'pedido bonificado',
      itemNounPlural: 'pedidos bonificados',
      generatedAtLabel,
      rightMeta: `${sortedRows.length} pedido(s) • Valor Comercial: R$ ${formatCurrencyBR(
        totalCommercialSum
      )} • ${orientation === 'portrait' ? 'A4 Retrato' : 'A4 Paisagem'}`,
      filterParts: [
        { label: 'Período', value: periodText },
        { label: 'Motivo', value: motivoFilterLabel },
        {
          label: 'Destino',
          value: unitFilter === 'TODAS' ? 'Todas' : unitMap.get(unitFilter)?.nome || 'Unidade',
        },
        {
          label: 'Ordem',
          value: `${sortOpt?.label || 'Data'} (${
            sortDirection === 'asc' ? 'Crescente ↑' : 'Decrescente ↓'
          })`,
        },
      ],
      selectedColumns: selectedColDefs,
      rows: allRows,
      groups,
      grandTotals,
      emptyMessage: 'Nenhum pedido bonificado encontrado no período selecionado.',
      includeSummaryInPdf,
      summarySheet: {
        sheetName: 'Resumo_Motivos',
        tabLabel: 'Aba 2: Resumo_Motivos',
        title: 'Resumo Consolidado por Motivo de Bonificação',
        columns: [
          { key: 'motivo', label: 'Motivo', align: 'left', kind: 'text', wch: 28 },
          {
            key: 'pedidos',
            label: 'Pedidos',
            align: 'center',
            kind: 'number',
            wch: 12,
            summable: true,
          },
          {
            key: 'itens',
            label: 'Itens',
            align: 'center',
            kind: 'number',
            wch: 12,
            summable: true,
          },
          {
            key: 'valorComercial',
            label: 'Valor Comercial',
            align: 'right',
            kind: 'currency',
            wch: 18,
            summable: true,
          },
          { key: 'participacao', label: '% do Total', align: 'center', kind: 'text', wch: 12 },
        ],
        rows: summaryRows,
        totalLabel: 'TOTAL GERAL',
        totals: {
          pedidos: totalPedidosCount,
          itens: totalItensCount,
          valorComercial: Number(totalCommercialSum.toFixed(2)),
        },
        emptyMessage: 'Nenhum motivo encontrado.',
      },
    };
  }, [
    selectedColumns,
    sortedRows,
    groupBy,
    orientation,
    startDate,
    endDate,
    motivoFilter,
    unitFilter,
    unitMap,
    sortBy,
    sortDirection,
    includeSummaryInPdf,
  ]);

  const hasClearableFilters = Boolean(
    periodPreset !== 'ESTE_MES' || motivoFilter !== 'TODOS' || unitFilter !== 'TODAS'
  );

  const handleClearFilters = () => {
    const range = computePresetRange('ESTE_MES');
    setPeriodPreset('ESTE_MES');
    setStartDate(range.start);
    setEndDate(range.end);
    setMotivoFilter('TODOS');
    setUnitFilter('TODAS');
  };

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

  const kpis: ReportKpiItem[] = useMemo(() => {
    const totalCommercial = sortedRows.reduce((s, r) => s + r.valorComercial, 0);
    const totalItems = sortedRows.reduce((s, r) => s + r.qtdItens, 0);
    const distinctMotivos = new Set(sortedRows.map(r => r.motivoKey)).size;
    const avgCommercial = sortedRows.length > 0 ? totalCommercial / sortedRows.length : 0;

    return [
      {
        label: 'Pedidos Bonificados',
        value: sortedRows.length,
        subtext:
          groupBy !== 'nenhum' && reportData
            ? `${reportData.groups.length} grupo(s)`
            : undefined,
        tone: 'neutral',
      },
      {
        label: 'Valor Comercial',
        value: `R$ ${formatCurrencyBR(totalCommercial)}`,
        tone: 'emerald',
      },
      {
        label: 'Itens Bonificados',
        value: totalItems,
        subtext: `${distinctMotivos} motivo(s)`,
        tone: 'neutral',
      },
      {
        label: 'Ticket Médio',
        value: `R$ ${formatCurrencyBR(avgCommercial)}`,
        tone: 'emerald',
      },
    ];
  }, [sortedRows, groupBy, reportData]);

  return (
    <ReportModalShell
      isOpen={isOpen}
      onClose={onClose}
      step={step}
      title="Lista de Pedidos Bonificados"
      configSubtitle="Escolha formato, período, motivo, unidade de destino, agrupamento e colunas"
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
            iframeTitle="Prévia do Relatório de Pedidos Bonificados PDF"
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
          >
            {/* Período */}
            <div className="space-y-2 min-w-0">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-800">
                <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span>Período</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 min-w-0">
                <div className="min-w-0">
                  <span className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                    Intervalo
                  </span>
                  <div className="relative">
                    <select
                      aria-label="Selecionar período de bonificações"
                      value={periodPreset}
                      onChange={e => handlePresetChange(e.target.value as PeriodPreset)}
                      className="w-full h-9 appearance-none bg-white border border-slate-300 rounded-lg pl-3 pr-8 text-xs font-semibold text-slate-800 outline-none focus:border-brand-500 cursor-pointer"
                    >
                      {PERIOD_PRESET_OPTIONS.map(opt => (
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
                </div>

                <div>
                  <span className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                    Motivo
                  </span>
                  <div className="relative">
                    <select
                      aria-label="Filtrar por motivo da bonificação"
                      value={motivoFilter}
                      onChange={e => setMotivoFilter(e.target.value)}
                      className="w-full h-9 appearance-none bg-white border border-slate-300 rounded-lg pl-3 pr-8 text-xs font-semibold text-slate-800 outline-none focus:border-brand-500 cursor-pointer"
                    >
                      <option value="TODOS">Todos os Motivos</option>
                      {BONIFICADO_MOTIVO_OPTIONS.map(opt => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                      <option value="CORTESIA_SEM_MOTIVO">Cortesia / Bonificação</option>
                      <option value="FINANCEIRO_LEGADO">Financeiro (legado)</option>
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
                      value={unitFilter}
                      onChange={e => setUnitFilter(e.target.value)}
                      className="w-full h-9 appearance-none bg-white border border-slate-300 rounded-lg pl-3 pr-8 text-xs font-semibold text-slate-800 outline-none focus:border-brand-500 cursor-pointer"
                    >
                      <option value="TODAS">Todas as Unidades</option>
                      {sortedUnits.map(u => (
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
              </div>

              {periodPreset === 'PERSONALIZADO' && (
                <div className="grid grid-cols-2 gap-2 pt-1 min-w-0">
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
                      min={startDate || undefined}
                      onChange={e => setEndDate(e.target.value)}
                      aria-label="Data final"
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
          </ReportFiltersCard>

          {/* 3. Organização e Colunas */}
          <ReportOrganizationCard
            groupBy={groupBy}
            onGroupByChange={val => setGroupBy(val)}
            groupOptions={GROUP_OPTIONS}
            sortBy={sortBy}
            onSortByChange={val => setSortBy(val)}
            sortOptions={SORT_OPTIONS}
            sortDirection={sortDirection}
            onToggleSortDirection={() =>
              setSortDirection(prev => (prev === 'asc' ? 'desc' : 'asc'))
            }
            columns={BONIFICACOES_REPORT_COLUMNS}
            defaultColumns={DEFAULT_COLUMNS}
            selectedColumns={selectedColumns}
            onSelectedColumnsChange={setSelectedColumns}
            optionalColumnsTitle="Colunas Adicionais (Qtd. Itens, Valor Cobrado, Origem e Obs.)"
            extraOption={
              format === 'PDF' ? (
                <label className="flex items-center gap-2 text-[11px] font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeSummaryInPdf}
                    onChange={e => setIncludeSummaryInPdf(e.target.checked)}
                    className="rounded border-slate-300 text-brand-600 focus:ring-brand-500 cursor-pointer"
                  />
                  <span>Incluir tabela de Resumo por Motivo ao final do PDF</span>
                </label>
              ) : undefined
            }
          />
        </div>
      )}
    </ReportModalShell>
  );
};
