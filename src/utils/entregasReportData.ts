import { Customer, Order, OrderStatus, Product, StoreUnit } from '../types';
import {
  DELIVERY_SHIFT_CONFIG,
  addHoursToDateTime,
  extractLocalDateYyyyMmDd,
  extractTimeHHmm,
  inferDeliveryShiftFromDateTime,
} from './deliveryTimeRange';
import { resolveOrderBillingUnitId } from './faturamentoReportData';
import { resolveOrderRegion } from './orderRegion';

export type EntregasReportFormat = 'PDF' | 'XLSX';
export type EntregasReportOrientation = 'landscape' | 'portrait';
export type EntregasReportModalityFilter = 'AMBOS' | 'DELIVERY' | 'RETIRADA';
export type EntregasReportStatusFilter =
  | 'SEM_CANCELADOS'
  | 'SEM_ENTREGUES'
  | 'PRONTO'
  | 'EM_ROTA'
  | 'ENTREGUE'
  | 'CANCELADO'
  | 'TODOS';

export type EntregasReportGroupBy =
  | 'unidadeDestinoModalidade'
  | 'dataTurno'
  | 'unidadeDestino'
  | 'regiao'
  | 'status'
  | 'nenhum';

export type EntregasReportSortBy =
  | 'cliente'
  | 'dataEntrega'
  | 'regiao'
  | 'numeroPedido';

export type EntregasReportSortDirection = 'asc' | 'desc';

export type EntregasReportTone =
  | 'slate'
  | 'emerald'
  | 'teal'
  | 'blue'
  | 'indigo'
  | 'amber'
  | 'rose';

export type EntregasReportColumnKey =
  | 'clientePedido'
  | 'dataHoraCombinada'
  | 'localEntrega'
  | 'itens'
  | 'observacoes'
  | 'status'
  | 'conferencia'
  | 'regiao'
  | 'qtdItens'
  | 'telefone'
  | 'detalheEntrega'
  | 'unidadeDestino';

export interface EntregasReportColumnDef {
  key: EntregasReportColumnKey;
  label: string;
  shortLabel: string;
  isDefault: boolean;
  kind: 'text' | 'number' | 'badge' | 'check';
  align: 'left' | 'center' | 'right';
  pdfWeight: number;
  pdfMinWidthMm: number;
  pdfMaxWidthMm: number;
  excelWch: number;
  excelMinWch: number;
  excelMaxWch: number;
  isFlexible?: boolean;
  summable?: boolean;
}

export interface EntregasReportCombinedParts {
  primary: string;
  secondary: string;
  primaryTone?: EntregasReportTone;
  primaryBold?: boolean;
  secondaryTone?: EntregasReportTone;
  secondaryBold?: boolean;
}

export interface EntregasReportRow {
  orderId: string;
  numeroPedido: string;
  clienteNome: string;
  clienteTelefone: string;
  isPickup: boolean;
  modalidadeLabel: 'Entrega' | 'Retirada';
  destUnitId: string;
  destUnitName: string;
  dataEntregaKey: string;
  dataEntregaLabel: string;
  dataEntregaTimestamp: number;
  turnoOrder: number;
  turnoLabel: string;
  dateTurnoLabel: string;
  horaCombinadaLabel: string;
  enderecoEntrega: string;
  localEntregaText: string;
  detalheEntrega: string;
  regiao: string;
  itensResumo: string;
  qtdItens: number;
  observacoes: string;
  status: OrderStatus;
  statusLabel: string;
  statusTone: EntregasReportTone;
}

export interface EntregasReportGroup {
  key: string;
  label: string;
  accentTone: 'blue' | 'teal' | 'emerald';
  headerSummary: string;
  rows: EntregasReportRow[];
  totalOrders: number;
  deliveryCount: number;
  pickupCount: number;
  totalItems: number;
}

export interface EntregasReportData {
  title: string;
  filePrefix: string;
  orientation: EntregasReportOrientation;
  isGrouped: boolean;
  groupBy: EntregasReportGroupBy;
  groupLabel: string;
  groupHeaderPrefix: string;
  sortLabel: string;
  generatedAtLabel: string;
  rightMeta: string;
  filterParts: Array<{ label: string; value: string }>;
  selectedColumns: EntregasReportColumnDef[];
  selectedColumnKeys: Set<EntregasReportColumnKey>;
  rows: EntregasReportRow[];
  groups: EntregasReportGroup[];
  totalOrders: number;
  deliveryCount: number;
  pickupCount: number;
  totalItems: number;
  emptyMessage: string;
}

export const ENTREGAS_REPORT_COLUMNS: EntregasReportColumnDef[] = [
  {
    key: 'clientePedido',
    label: 'Cliente / Pedido',
    shortLabel: 'Cliente / Pedido',
    isDefault: true,
    kind: 'text',
    align: 'left',
    pdfWeight: 22,
    pdfMinWidthMm: 30,
    pdfMaxWidthMm: 52,
    excelWch: 28,
    excelMinWch: 20,
    excelMaxWch: 36,
    isFlexible: true,
  },
  {
    key: 'dataHoraCombinada',
    label: 'Data/Hora Combinada',
    shortLabel: 'Data/Hora Combinada',
    isDefault: true,
    kind: 'text',
    align: 'center',
    pdfWeight: 15,
    pdfMinWidthMm: 24,
    pdfMaxWidthMm: 34,
    excelWch: 22,
    excelMinWch: 18,
    excelMaxWch: 26,
  },
  {
    key: 'localEntrega',
    label: 'Endereço / Local de Retirada',
    shortLabel: 'Endereço / Local',
    isDefault: true,
    kind: 'text',
    align: 'left',
    pdfWeight: 32,
    pdfMinWidthMm: 34,
    pdfMaxWidthMm: 78,
    excelWch: 36,
    excelMinWch: 22,
    excelMaxWch: 52,
    isFlexible: true,
  },
  {
    key: 'itens',
    label: 'Itens do Pedido',
    shortLabel: 'Itens',
    isDefault: true,
    kind: 'text',
    align: 'left',
    pdfWeight: 28,
    pdfMinWidthMm: 30,
    pdfMaxWidthMm: 68,
    excelWch: 32,
    excelMinWch: 20,
    excelMaxWch: 46,
    isFlexible: true,
  },
  {
    key: 'observacoes',
    label: 'Observações',
    shortLabel: 'Observações',
    isDefault: true,
    kind: 'text',
    align: 'left',
    pdfWeight: 18,
    pdfMinWidthMm: 20,
    pdfMaxWidthMm: 46,
    excelWch: 24,
    excelMinWch: 14,
    excelMaxWch: 36,
    isFlexible: true,
  },
  {
    key: 'status',
    label: 'Status',
    shortLabel: 'Status',
    isDefault: true,
    kind: 'badge',
    align: 'center',
    pdfWeight: 11,
    pdfMinWidthMm: 18,
    pdfMaxWidthMm: 25,
    excelWch: 14,
    excelMinWch: 12,
    excelMaxWch: 18,
  },
  {
    key: 'conferencia',
    label: 'Conferência (Visto)',
    shortLabel: 'Conf.',
    isDefault: true,
    kind: 'check',
    align: 'center',
    pdfWeight: 7,
    pdfMinWidthMm: 12,
    pdfMaxWidthMm: 16,
    excelWch: 9,
    excelMinWch: 8,
    excelMaxWch: 11,
  },
  {
    key: 'regiao',
    label: 'Bairro / Região',
    shortLabel: 'Região',
    isDefault: false,
    kind: 'text',
    align: 'left',
    pdfWeight: 14,
    pdfMinWidthMm: 18,
    pdfMaxWidthMm: 34,
    excelWch: 20,
    excelMinWch: 14,
    excelMaxWch: 28,
  },
  {
    key: 'qtdItens',
    label: 'Qtd. Itens',
    shortLabel: 'Qtd.',
    isDefault: false,
    kind: 'number',
    align: 'center',
    pdfWeight: 7,
    pdfMinWidthMm: 11,
    pdfMaxWidthMm: 15,
    excelWch: 9,
    excelMinWch: 8,
    excelMaxWch: 12,
    summable: true,
  },
  {
    key: 'telefone',
    label: 'Telefone / WhatsApp',
    shortLabel: 'Telefone',
    isDefault: false,
    kind: 'text',
    align: 'center',
    pdfWeight: 13,
    pdfMinWidthMm: 20,
    pdfMaxWidthMm: 28,
    excelWch: 18,
    excelMinWch: 15,
    excelMaxWch: 22,
  },
  {
    key: 'detalheEntrega',
    label: 'Detalhe / Referência',
    shortLabel: 'Referência',
    isDefault: false,
    kind: 'text',
    align: 'left',
    pdfWeight: 16,
    pdfMinWidthMm: 20,
    pdfMaxWidthMm: 40,
    excelWch: 24,
    excelMinWch: 15,
    excelMaxWch: 36,
    isFlexible: true,
  },
  {
    key: 'unidadeDestino',
    label: 'Unidade de Destino',
    shortLabel: 'Destino',
    isDefault: false,
    kind: 'text',
    align: 'left',
    pdfWeight: 14,
    pdfMinWidthMm: 18,
    pdfMaxWidthMm: 32,
    excelWch: 20,
    excelMinWch: 14,
    excelMaxWch: 26,
  },
];

export const DEFAULT_ENTREGAS_REPORT_COLUMNS: EntregasReportColumnKey[] =
  ENTREGAS_REPORT_COLUMNS.filter(c => c.isDefault).map(c => c.key);

export const ENTREGAS_REPORT_GROUP_OPTIONS: Array<{
  value: EntregasReportGroupBy;
  label: string;
}> = [
  { value: 'unidadeDestinoModalidade', label: 'Unidade de Destino / Modalidade' },
  { value: 'dataTurno', label: 'Data / Turno' },
  { value: 'unidadeDestino', label: 'Unidade de Destino' },
  { value: 'regiao', label: 'Bairro / Região' },
  { value: 'status', label: 'Status' },
  { value: 'nenhum', label: 'Sem Agrupamento' },
];

export const ENTREGAS_REPORT_SORT_OPTIONS: Array<{
  value: EntregasReportSortBy;
  label: string;
}> = [
  { value: 'cliente', label: 'Cliente (A-Z)' },
  { value: 'dataEntrega', label: 'Data/Hora Combinada' },
  { value: 'regiao', label: 'Bairro / Região' },
  { value: 'numeroPedido', label: 'Nº Pedido' },
];

export const ENTREGAS_STATUS_FILTER_LABELS: Record<EntregasReportStatusFilter, string> = {
  SEM_CANCELADOS: 'Sem os Cancelados',
  SEM_ENTREGUES: 'Em Aberto (Pronto / Em Rota)',
  PRONTO: 'Pronto (Entrega / Retirada)',
  EM_ROTA: 'Em Rota',
  ENTREGUE: 'Entregue',
  CANCELADO: 'Cancelado',
  TODOS: 'Todos os Status',
};

const WEEKDAYS_PT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

function formatDateBrShort(ymd: string): string {
  if (!ymd) return '';
  const [y, m, d] = ymd.split('-');
  return y && m && d ? `${d}/${m}/${y}` : ymd;
}

function formatDateWithWeekday(ymd: string): string {
  if (!ymd) return 'Sem data definida';
  const parts = ymd.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return ymd;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy} (${WEEKDAYS_PT[d.getDay()]})`;
}

function formatHoraCombinada(order: Order): {
  label: string;
  turnoOrder: number;
  turnoLabel: string;
} {
  if (!order.dataHoraEntrega) {
    return { label: 'A combinar', turnoOrder: 4, turnoLabel: 'Sem Turno' };
  }
  const parsed = new Date(order.dataHoraEntrega);
  if (Number.isNaN(parsed.getTime())) {
    return { label: 'A combinar', turnoOrder: 4, turnoLabel: 'Sem Turno' };
  }

  const h = parsed.getHours();
  const turnoOrder = h < 12 ? 1 : h < 18 ? 2 : 3;
  const turnoLabel = h < 12 ? 'Manhã' : h < 18 ? 'Tarde' : 'Noite';

  const startHHmm = extractTimeHHmm(order.dataHoraEntrega);
  const resolvedEnd = order.dataHoraEntregaFim || addHoursToDateTime(order.dataHoraEntrega, 1);
  const endHHmm = extractTimeHHmm(resolvedEnd);
  const timeRange = startHHmm && endHHmm ? `${startHHmm}-${endHHmm}` : startHHmm || '';

  if (order.tipoEntrega === 'DELIVERY') {
    const shift = order.turnoEntrega || inferDeliveryShiftFromDateTime(order.dataHoraEntrega);
    const shiftLabel = DELIVERY_SHIFT_CONFIG[shift]?.label;
    const shiftOrder = shift === 'MANHA' ? 1 : shift === 'TARDE' ? 2 : 3;
    const label =
      timeRange && shiftLabel
        ? `${timeRange} (${shiftLabel})`
        : timeRange || shiftLabel || 'A combinar';
    return { label, turnoOrder: shiftOrder, turnoLabel: shiftLabel || turnoLabel };
  }

  return { label: timeRange || 'A combinar', turnoOrder, turnoLabel };
}

function resolveStatusDisplay(
  order: Order,
  isPickup: boolean
): { label: string; tone: EntregasReportTone } {
  switch (order.status) {
    case 'PRONTO':
      return isPickup
        ? { label: 'Retirada', tone: 'teal' }
        : { label: 'Entrega', tone: 'blue' };
    case 'EM_ROTA':
      return { label: 'Em Rota', tone: 'indigo' };
    case 'ENTREGUE':
      return { label: 'Entregue', tone: 'emerald' };
    case 'CANCELADO':
      return { label: 'Cancelado', tone: 'rose' };
    default:
      return { label: order.status, tone: 'slate' };
  }
}

export function getEntregasCombinedParts(
  row: EntregasReportRow,
  colKey: EntregasReportColumnKey,
  selectedColumnKeys: Set<EntregasReportColumnKey>
): EntregasReportCombinedParts | null {
  switch (colKey) {
    case 'clientePedido': {
      const showInlinePhone = !selectedColumnKeys.has('telefone') && Boolean(row.clienteTelefone);
      return {
        primary: row.clienteNome,
        secondary: showInlinePhone
          ? `${row.numeroPedido} • ${row.clienteTelefone}`
          : row.numeroPedido,
        primaryTone: 'slate',
        primaryBold: true,
        secondaryTone: 'slate',
        secondaryBold: false,
      };
    }
    case 'dataHoraCombinada':
      return {
        primary: row.dataEntregaLabel,
        secondary: row.horaCombinadaLabel,
        primaryTone: 'slate',
        primaryBold: true,
        secondaryTone: 'slate',
        secondaryBold: false,
      };
    case 'localEntrega': {
      const showInlineRef = !selectedColumnKeys.has('detalheEntrega') && Boolean(row.detalheEntrega);
      if (row.isPickup) {
        return {
          primary: `Retirada na loja: ${row.destUnitName}`,
          secondary: showInlineRef ? row.detalheEntrega : '',
          primaryTone: 'teal',
          primaryBold: true,
          secondaryTone: 'slate',
          secondaryBold: false,
        };
      }
      return {
        primary: row.enderecoEntrega,
        secondary: showInlineRef ? `Ref.: ${row.detalheEntrega}` : '',
        primaryTone: 'slate',
        primaryBold: false,
        secondaryTone: 'slate',
        secondaryBold: false,
      };
    }
    default:
      return null;
  }
}

export function getEntregasCellText(
  row: EntregasReportRow,
  colKey: EntregasReportColumnKey,
  selectedColumnKeys: Set<EntregasReportColumnKey>
): string {
  const combined = getEntregasCombinedParts(row, colKey, selectedColumnKeys);
  if (combined) {
    return combined.secondary ? `${combined.primary}\n${combined.secondary}` : combined.primary;
  }

  switch (colKey) {
    case 'itens':
      return row.itensResumo;
    case 'observacoes':
      return row.observacoes || '—';
    case 'status':
      return row.statusLabel;
    case 'conferencia':
      return row.status === 'ENTREGUE' ? 'OK' : row.status === 'CANCELADO' ? '—' : '[  ]';
    case 'regiao':
      return row.regiao;
    case 'qtdItens':
      return String(row.qtdItens);
    case 'telefone':
      return row.clienteTelefone || '—';
    case 'detalheEntrega':
      return row.detalheEntrega || '—';
    case 'unidadeDestino':
      return row.destUnitName;
    default:
      return '—';
  }
}

export function buildEntregasReportData(params: {
  orders: Order[];
  products: Product[];
  units: StoreUnit[];
  customers: Customer[];
  orientation: EntregasReportOrientation;
  modalityFilter: EntregasReportModalityFilter;
  statusFilter: EntregasReportStatusFilter;
  destinationUnitFilter: string;
  regionFilter: string;
  startDate: string;
  endDate: string;
  groupBy: EntregasReportGroupBy;
  sortBy: EntregasReportSortBy;
  sortDirection: EntregasReportSortDirection;
  selectedColumns: EntregasReportColumnKey[];
  searchTerm?: string;
}): EntregasReportData {
  const {
    orders,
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
    searchTerm,
  } = params;

  const prodMap = new Map(products.map(p => [p.id, p]));
  const unitMap = new Map(units.map(u => [u.id, u]));

  const selectedColDefs = selectedColumns
    .map(k => ENTREGAS_REPORT_COLUMNS.find(c => c.key === k))
    .filter((c): c is EntregasReportColumnDef => Boolean(c));
  const selectedColumnKeys = new Set<EntregasReportColumnKey>(selectedColDefs.map(c => c.key));

  const mappedRows: EntregasReportRow[] = orders.map(order => {
    const destUnitId = resolveOrderBillingUnitId(order);
    const originUnitName = unitMap.get(order.unidadeOrigemId)?.nome || 'Unidade';
    const destUnitName = unitMap.get(destUnitId)?.nome || originUnitName;
    const isPickup = order.tipoEntrega === 'RETIRADA';
    const modalidadeLabel: 'Entrega' | 'Retirada' = isPickup ? 'Retirada' : 'Entrega';

    const dataEntregaKey = extractLocalDateYyyyMmDd(order.dataHoraEntrega);
    const dataEntregaLabel = dataEntregaKey ? formatDateBrShort(dataEntregaKey) : '—';
    const parsedTs = order.dataHoraEntrega ? new Date(order.dataHoraEntrega).getTime() : 0;
    const dataEntregaTimestamp = Number.isNaN(parsedTs) ? 0 : parsedTs;
    const hora = formatHoraCombinada(order);
    const dateTurnoLabel = dataEntregaKey
      ? `${formatDateWithWeekday(dataEntregaKey)} • Turno ${hora.turnoLabel}`
      : 'Sem Data Definida';

    const cust = customers.find(
      c =>
        (order.clienteTelefone && c.telefone === order.clienteTelefone) ||
        c.nome.toLowerCase() === order.clienteNome.toLowerCase()
    );
    const detalheEntrega = (order.detalheEntrega || cust?.detalheEntrega || '').trim();
    const enderecoEntrega = (order.enderecoEntrega || order.clienteEndereco || '—').trim();
    const localEntregaText = isPickup ? `Retirada na loja: ${destUnitName}` : enderecoEntrega;
    const regiao = resolveOrderRegion(order, customers, units).label;

    const itensResumo =
      order.itens.length > 0
        ? order.itens
            .map(it => `${it.quantidade}x ${prodMap.get(it.produtoId)?.descricao || 'Produto'}`)
            .join('\n')
        : '—';
    const qtdItens = order.itens.reduce((sum, it) => sum + (Number(it.quantidade) || 0), 0);
    const statusInfo = resolveStatusDisplay(order, isPickup);

    return {
      orderId: order.id,
      numeroPedido: order.numeroPedido,
      clienteNome: order.clienteNome,
      clienteTelefone: (order.clienteTelefone || '').trim(),
      isPickup,
      modalidadeLabel,
      destUnitId,
      destUnitName,
      dataEntregaKey,
      dataEntregaLabel,
      dataEntregaTimestamp,
      turnoOrder: hora.turnoOrder,
      turnoLabel: hora.turnoLabel,
      dateTurnoLabel,
      horaCombinadaLabel: hora.label,
      enderecoEntrega,
      localEntregaText,
      detalheEntrega,
      regiao,
      itensResumo,
      qtdItens,
      observacoes: (order.observacoes || '').trim(),
      status: order.status,
      statusLabel: statusInfo.label,
      statusTone: statusInfo.tone,
    };
  });

  const dir = sortDirection === 'asc' ? 1 : -1;
  const sortedRows = [...mappedRows].sort((a, b) => {
    if (sortBy === 'dataEntrega') {
      if (a.dataEntregaTimestamp !== b.dataEntregaTimestamp) {
        return (a.dataEntregaTimestamp - b.dataEntregaTimestamp) * dir;
      }
    } else if (sortBy === 'regiao') {
      const rCmp = a.regiao.localeCompare(b.regiao, 'pt-BR') * dir;
      if (rCmp !== 0) return rCmp;
    } else if (sortBy === 'numeroPedido') {
      const nCmp = a.numeroPedido.localeCompare(b.numeroPedido, 'pt-BR') * dir;
      if (nCmp !== 0) return nCmp;
    }
    const cCmp = a.clienteNome.localeCompare(b.clienteNome, 'pt-BR') * dir;
    if (cCmp !== 0) return cCmp;
    return a.numeroPedido.localeCompare(b.numeroPedido, 'pt-BR');
  });

  const buildGroupSummary = (rows: EntregasReportRow[]): string => {
    const deliv = rows.filter(r => !r.isPickup).length;
    const pick = rows.filter(r => r.isPickup).length;
    const items = rows.reduce((s, r) => s + r.qtdItens, 0);
    if (deliv > 0 && pick === 0) {
      return `${deliv} ${deliv === 1 ? 'entrega' : 'entregas'} • ${items} ${
        items === 1 ? 'item' : 'itens'
      }`;
    }
    if (pick > 0 && deliv === 0) {
      return `${pick} ${pick === 1 ? 'retirada' : 'retiradas'} • ${items} ${
        items === 1 ? 'item' : 'itens'
      }`;
    }
    return `${rows.length} ${rows.length === 1 ? 'pedido' : 'pedidos'} • ${items} ${
      items === 1 ? 'item' : 'itens'
    }`;
  };

  const groups: EntregasReportGroup[] = [];
  if (groupBy === 'nenhum') {
    const deliv = sortedRows.filter(r => !r.isPickup).length;
    const pick = sortedRows.filter(r => r.isPickup).length;
    const items = sortedRows.reduce((s, r) => s + r.qtdItens, 0);
    groups.push({
      key: 'all',
      label:
        modalityFilter === 'RETIRADA'
          ? 'Todas as Retiradas'
          : modalityFilter === 'DELIVERY'
          ? 'Todas as Entregas'
          : 'Todas as Entregas e Retiradas',
      accentTone: modalityFilter === 'RETIRADA' ? 'teal' : modalityFilter === 'DELIVERY' ? 'blue' : 'emerald',
      headerSummary: buildGroupSummary(sortedRows),
      rows: sortedRows,
      totalOrders: sortedRows.length,
      deliveryCount: deliv,
      pickupCount: pick,
      totalItems: items,
    });
  } else {
    const bucket = new Map<
      string,
      {
        label: string;
        sortKey: string;
        accentTone: 'blue' | 'teal' | 'emerald';
        rows: EntregasReportRow[];
      }
    >();

    sortedRows.forEach(row => {
      let key = '';
      let label = '';
      let sortKey = '';
      let accentTone: 'blue' | 'teal' | 'emerald' = 'emerald';

      if (groupBy === 'unidadeDestinoModalidade') {
        key = `${row.destUnitName}|${row.modalidadeLabel}`;
        label = `${row.destUnitName} — ${row.modalidadeLabel}`;
        sortKey = `${row.destUnitName}|${row.isPickup ? '2-Retirada' : '1-Entrega'}`;
        accentTone = row.isPickup ? 'teal' : 'blue';
      } else if (groupBy === 'dataTurno') {
        key = `${row.dataEntregaKey}|${row.turnoOrder}`;
        label = row.dateTurnoLabel;
        sortKey = `${row.dataEntregaKey || '9999-99-99'}|${row.turnoOrder}`;
      } else if (groupBy === 'unidadeDestino') {
        key = row.destUnitName;
        label = row.destUnitName;
        sortKey = row.destUnitName;
      } else if (groupBy === 'regiao') {
        key = row.regiao;
        label = row.regiao;
        sortKey = row.regiao;
      } else {
        key = row.statusLabel;
        label = row.statusLabel;
        sortKey = row.statusLabel;
      }

      const cur = bucket.get(key) || { label, sortKey, accentTone, rows: [] };
      cur.rows.push(row);
      bucket.set(key, cur);
    });

    Array.from(bucket.entries())
      .sort(([, a], [, b]) => a.sortKey.localeCompare(b.sortKey, 'pt-BR'))
      .forEach(([key, entry]) => {
        const deliv = entry.rows.filter(r => !r.isPickup).length;
        const pick = entry.rows.filter(r => r.isPickup).length;
        const items = entry.rows.reduce((s, r) => s + r.qtdItens, 0);
        groups.push({
          key,
          label: entry.label,
          accentTone: entry.accentTone,
          headerSummary: buildGroupSummary(entry.rows),
          rows: entry.rows,
          totalOrders: entry.rows.length,
          deliveryCount: deliv,
          pickupCount: pick,
          totalItems: items,
        });
      });
  }

  const now = new Date();
  const generatedAtLabel = `${String(now.getDate()).padStart(2, '0')}/${String(
    now.getMonth() + 1
  ).padStart(2, '0')}/${now.getFullYear()} ${String(now.getHours()).padStart(2, '0')}:${String(
    now.getMinutes()
  ).padStart(2, '0')}`;

  const periodText =
    !startDate && !endDate
      ? 'Todo o período'
      : startDate && endDate
      ? startDate === endDate
        ? formatDateBrShort(startDate)
        : `${formatDateBrShort(startDate)} a ${formatDateBrShort(endDate)}`
      : startDate
      ? `A partir de ${formatDateBrShort(startDate)}`
      : `Até ${formatDateBrShort(endDate)}`;

  const modalityLabelMap: Record<EntregasReportModalityFilter, string> = {
    AMBOS: 'Entregas e Retiradas',
    DELIVERY: 'Somente Entregas',
    RETIRADA: 'Somente Retiradas',
  };

  const groupPrefixMap: Record<EntregasReportGroupBy, string> = {
    unidadeDestinoModalidade: '',
    dataTurno: 'TURNO',
    unidadeDestino: 'DESTINO',
    regiao: 'REGIÃO',
    status: 'STATUS',
    nenhum: '',
  };

  const groupOpt = ENTREGAS_REPORT_GROUP_OPTIONS.find(o => o.value === groupBy);
  const sortOpt = ENTREGAS_REPORT_SORT_OPTIONS.find(o => o.value === sortBy);

  const deliveryCount = sortedRows.filter(r => !r.isPickup).length;
  const pickupCount = sortedRows.filter(r => r.isPickup).length;
  const totalItems = sortedRows.reduce((s, r) => s + r.qtdItens, 0);

  const title =
    modalityFilter === 'RETIRADA'
      ? 'Controle de Retiradas'
      : modalityFilter === 'DELIVERY'
      ? 'Controle de Entregas'
      : 'Controle de Entregas e Retiradas';

  const filePrefix =
    modalityFilter === 'RETIRADA'
      ? 'Beju_Caramelos_Controle_Retiradas'
      : modalityFilter === 'DELIVERY'
      ? 'Beju_Caramelos_Controle_Entregas'
      : 'Beju_Caramelos_Controle_Entregas_Retiradas';

  const rightMeta =
    modalityFilter === 'DELIVERY'
      ? `${deliveryCount} ${deliveryCount === 1 ? 'entrega' : 'entregas'} • ${totalItems} ${
          totalItems === 1 ? 'item' : 'itens'
        }`
      : modalityFilter === 'RETIRADA'
      ? `${pickupCount} ${pickupCount === 1 ? 'retirada' : 'retiradas'} • ${totalItems} ${
          totalItems === 1 ? 'item' : 'itens'
        }`
      : `${sortedRows.length} ${
          sortedRows.length === 1 ? 'pedido' : 'pedidos'
        } (${deliveryCount} ent. • ${pickupCount} ret.) • ${totalItems} ${
          totalItems === 1 ? 'item' : 'itens'
        }`;

  const filterParts: Array<{ label: string; value: string }> = [
    { label: 'Modalidade', value: modalityLabelMap[modalityFilter] },
    { label: 'Período', value: periodText },
    { label: 'Status', value: ENTREGAS_STATUS_FILTER_LABELS[statusFilter] },
    ...(destinationUnitFilter !== 'TODAS'
      ? [
          {
            label: 'Destino',
            value: unitMap.get(destinationUnitFilter)?.nome || 'Unidade',
          },
        ]
      : []),
    ...(regionFilter !== 'TODAS' ? [{ label: 'Região', value: regionFilter }] : []),
    {
      label: 'Ordem',
      value: `${sortOpt?.label || 'Cliente (A-Z)'} (${
        sortDirection === 'asc' ? 'Crescente' : 'Decrescente'
      })`,
    },
    ...(searchTerm?.trim() ? [{ label: 'Busca', value: `"${searchTerm.trim()}"` }] : []),
  ];

  return {
    title,
    filePrefix,
    orientation,
    isGrouped: groupBy !== 'nenhum',
    groupBy,
    groupLabel: groupOpt?.label || 'Unidade de Destino / Modalidade',
    groupHeaderPrefix: groupPrefixMap[groupBy],
    sortLabel: sortOpt?.label || 'Cliente (A-Z)',
    generatedAtLabel,
    rightMeta,
    filterParts,
    selectedColumns: selectedColDefs,
    selectedColumnKeys,
    rows: sortedRows,
    groups,
    totalOrders: sortedRows.length,
    deliveryCount,
    pickupCount,
    totalItems,
    emptyMessage: 'Nenhum pedido encontrado com os critérios selecionados.',
  };
}

function measureColumnMaxLineChars(data: EntregasReportData): Map<EntregasReportColumnKey, number> {
  const maxMap = new Map<EntregasReportColumnKey, number>();
  data.selectedColumns.forEach(c => maxMap.set(c.key, c.shortLabel.length));

  data.rows.forEach(row => {
    data.selectedColumns.forEach(col => {
      const text = getEntregasCellText(row, col.key, data.selectedColumnKeys);
      const longestLine = text
        .split('\n')
        .reduce((max, line) => Math.max(max, line.trim().length), 0);
      const prev = maxMap.get(col.key) || 0;
      if (longestLine > prev) {
        maxMap.set(col.key, longestLine);
      }
    });
  });

  return maxMap;
}

export function computeEntregasColumnWidthsMm(
  data: EntregasReportData,
  usableWidthMm: number
): number[] {
  const columns = data.selectedColumns;
  if (columns.length === 0) return [];
  const charLengths = measureColumnMaxLineChars(data);
  const count = columns.length;
  const charFactor = count <= 7 ? 1.72 : count <= 10 ? 1.48 : 1.28;

  const desired = columns.map(col => {
    const contentChars = charLengths.get(col.key) || 0;
    const minHeaderMm = Math.max(col.pdfMinWidthMm, col.shortLabel.length * 1.65 + 4);
    const estContentMm = contentChars * charFactor + 4;
    return Math.min(col.pdfMaxWidthMm, Math.max(minHeaderMm, estContentMm));
  });

  const sumDesired = desired.reduce((a, b) => a + b, 0);
  if (sumDesired <= usableWidthMm) {
    const remaining = usableWidthMm - sumDesired;
    const flexIndices = columns
      .map((c, idx) => (c.isFlexible ? idx : -1))
      .filter(i => i >= 0);
    if (flexIndices.length > 0) {
      const flexWeightSum =
        flexIndices.reduce((s, i) => s + columns[i].pdfWeight, 0) || 1;
      flexIndices.forEach(i => {
        desired[i] += remaining * (columns[i].pdfWeight / flexWeightSum);
      });
    } else {
      const totalWeight = columns.reduce((s, c) => s + c.pdfWeight, 0) || 1;
      columns.forEach((c, i) => {
        desired[i] += remaining * (c.pdfWeight / totalWeight);
      });
    }
    return desired;
  }

  let excess = sumDesired - usableWidthMm;
  const flexSlack = columns.reduce(
    (acc, col, i) => acc + (col.isFlexible ? Math.max(0, desired[i] - col.pdfMinWidthMm) : 0),
    0
  );
  if (flexSlack > 0) {
    const takeFromFlex = Math.min(excess, flexSlack);
    columns.forEach((col, i) => {
      if (!col.isFlexible) return;
      const slack = Math.max(0, desired[i] - col.pdfMinWidthMm);
      desired[i] -= takeFromFlex * (slack / flexSlack);
    });
    excess -= takeFromFlex;
  }

  if (excess > 0.01) {
    const allSlack = columns.reduce(
      (acc, col, i) => acc + Math.max(0, desired[i] - col.pdfMinWidthMm * 0.8),
      0
    );
    if (allSlack > 0) {
      const takeAll = Math.min(excess, allSlack);
      columns.forEach((col, i) => {
        const slack = Math.max(0, desired[i] - col.pdfMinWidthMm * 0.8);
        desired[i] -= takeAll * (slack / allSlack);
      });
    }
  }

  const finalSum = desired.reduce((a, b) => a + b, 0) || 1;
  return desired.map(w => (w * usableWidthMm) / finalSum);
}

export function computeEntregasExcelWidths(
  data: EntregasReportData
): Array<{ wch: number }> {
  const columns = data.selectedColumns;
  const charLengths = measureColumnMaxLineChars(data);
  const budget = data.orientation === 'portrait' ? 116 : 184;

  const desired = columns.map(col => {
    const contentChars = charLengths.get(col.key) || 0;
    const target = Math.ceil(Math.max(col.label.length + 2, contentChars + 3, col.excelWch));
    return Math.min(col.excelMaxWch, Math.max(col.excelMinWch, target));
  });

  let sum = desired.reduce((a, b) => a + b, 0);
  if (sum > budget) {
    let excess = sum - budget;
    const flexSlack = columns.reduce(
      (acc, c, i) => acc + (c.isFlexible ? Math.max(0, desired[i] - c.excelMinWch) : 0),
      0
    );
    if (flexSlack > 0) {
      const take = Math.min(excess, flexSlack);
      columns.forEach((c, i) => {
        if (!c.isFlexible) return;
        const slack = Math.max(0, desired[i] - c.excelMinWch);
        desired[i] -= take * (slack / flexSlack);
      });
      sum = desired.reduce((a, b) => a + b, 0);
      excess = Math.max(0, sum - budget);
    }

    if (excess > 0.5) {
      const scale = budget / sum;
      columns.forEach((_c, i) => {
        desired[i] = Math.max(7, Math.round(desired[i] * scale));
      });
    }
  }

  return desired.map(w => ({ wch: Math.max(7, Math.round(w)) }));
}
