import * as XLSXStyleMod from 'xlsx-js-style';
import type { CellObject, CellStyle, Range, WorkBook, WorkSheet } from 'xlsx-js-style';

const XLSX = (
  (XLSXStyleMod as unknown as { default?: typeof XLSXStyleMod }).default ?? XLSXStyleMod
) as typeof XLSXStyleMod;

export interface RoteiroExcelStopRow {
  stopIndex: number;
  numeroPedido: string;
  clienteNome: string;
  clienteTelefone: string;
  enderecoEntrega: string;
  produtosSummary: string;
  detalheEntrega: string;
}

export interface RoteiroExcelRouteGroup {
  routeIndex: number;
  label: string;
  mapsUrl: string;
  totalDistanceKm: number;
  totalDurationMin: number;
  stops: RoteiroExcelStopRow[];
}

export type RoteiroPageBreakMode = 'ONE_PER_PAGE' | 'CONTINUOUS' | 'CONTINUOUS_SPLIT';

export interface RoteiroExcelExportParams {
  title: string;
  originSubtitle: string;
  metaSubtitle: string;
  routes: RoteiroExcelRouteGroup[];
  pageBreakMode?: RoteiroPageBreakMode;
  includeMapsLink?: boolean;
}

const COLORS = {
  white: 'FFFFFF',
  slate50: 'F8FAFC',
  slate300: 'CBD5E1',
  slate700: '334155',
  slate900: '0F172A',
  pink600: 'DB2777',
  pink800: '9D174D',
  emerald50: 'ECFDF5',
  emerald200: 'A7F3D0',
  emerald700: '047857',
  blue50: 'EFF6FF',
  blue200: 'BFDBFE',
  blue700: '1D4ED8',
  blue800: '1E40AF',
} as const;

const THIN_SLATE_BORDER = {
  top: { style: 'thin' as const, color: { rgb: COLORS.slate300 } },
  bottom: { style: 'thin' as const, color: { rgb: COLORS.slate300 } },
  left: { style: 'thin' as const, color: { rgb: COLORS.slate300 } },
  right: { style: 'thin' as const, color: { rgb: COLORS.slate300 } },
};

const HEADER_BORDER = {
  top: { style: 'medium' as const, color: { rgb: COLORS.pink800 } },
  bottom: { style: 'medium' as const, color: { rgb: COLORS.pink800 } },
  left: { style: 'thin' as const, color: { rgb: COLORS.pink800 } },
  right: { style: 'thin' as const, color: { rgb: COLORS.pink800 } },
};

const LINK_BORDER = {
  top: { style: 'thin' as const, color: { rgb: COLORS.blue200 } },
  bottom: { style: 'thin' as const, color: { rgb: COLORS.blue200 } },
  left: { style: 'thin' as const, color: { rgb: COLORS.blue200 } },
  right: { style: 'thin' as const, color: { rgb: COLORS.blue200 } },
};

function setCell(ws: WorkSheet, r: number, c: number, cell: CellObject): void {
  const ref = XLSX.utils.encode_cell({ r, c });
  ws[ref] = cell;
}

function applyMergedRange(
  ws: WorkSheet,
  merges: Range[],
  startRow: number,
  startCol: number,
  endRow: number,
  endCol: number,
  firstCellValue: string,
  style: CellStyle,
  hyperlink?: { Target: string; Tooltip?: string }
): void {
  merges.push({
    s: { r: startRow, c: startCol },
    e: { r: endRow, c: endCol },
  });
  for (let r = startRow; r <= endRow; r += 1) {
    for (let c = startCol; c <= endCol; c += 1) {
      const isOrigin = r === startRow && c === startCol;
      const cell: CellObject = {
        t: 's',
        v: isOrigin ? firstCellValue : '',
        s: style,
      };
      if (isOrigin && hyperlink?.Target) {
        cell.l = hyperlink;
      }
      setCell(ws, r, c, cell);
    }
  }
}

function sanitizeSheetName(rawName: string, fallbackIndex: number): string {
  const cleaned = (rawName || `Rota ${fallbackIndex}`)
    .replace(/[\\/?*[\]:]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return (cleaned || `Rota ${fallbackIndex}`).slice(0, 31);
}

function buildSheetForRoutes(
  title: string,
  originSubtitle: string,
  metaSubtitle: string,
  subsetRoutes: RoteiroExcelRouteGroup[],
  showRouteBanner: boolean,
  includeMapsLink = true
): WorkSheet {
  const ws: WorkSheet = {};
  const merges: Range[] = [];
  const rowHeights: Array<{ hpt: number }> = [];
  const totalCols = 6; // A..F
  const lastCol = totalCols - 1;

  const bannerStyle: CellStyle = {
    font: { name: 'Calibri', sz: 13, bold: true, color: { rgb: COLORS.white } },
    fill: { patternType: 'solid', fgColor: { rgb: COLORS.pink600 } },
    alignment: { horizontal: 'left', vertical: 'center' },
    border: HEADER_BORDER,
  };

  const subtitleStyle: CellStyle = {
    font: { name: 'Calibri', sz: 10, bold: false, color: { rgb: COLORS.slate700 } },
    fill: { patternType: 'solid', fgColor: { rgb: COLORS.slate50 } },
    alignment: { horizontal: 'left', vertical: 'center', wrapText: true },
    border: THIN_SLATE_BORDER,
  };

  const routeHeaderStyle: CellStyle = {
    font: { name: 'Calibri', sz: 11, bold: true, color: { rgb: COLORS.emerald700 } },
    fill: { patternType: 'solid', fgColor: { rgb: COLORS.emerald50 } },
    alignment: { horizontal: 'left', vertical: 'center' },
    border: {
      top: { style: 'medium', color: { rgb: COLORS.emerald700 } },
      bottom: { style: 'thin', color: { rgb: COLORS.emerald200 } },
      left: { style: 'thin', color: { rgb: COLORS.emerald200 } },
      right: { style: 'thin', color: { rgb: COLORS.emerald200 } },
    },
  };

  const colHeaderStyle: CellStyle = {
    font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.white } },
    fill: { patternType: 'solid', fgColor: { rgb: COLORS.pink600 } },
    alignment: { horizontal: 'left', vertical: 'center', wrapText: true },
    border: HEADER_BORDER,
  };

  let r = 0;

  // Row 0: Title Banner
  applyMergedRange(ws, merges, r, 0, r, lastCol, title, bannerStyle);
  rowHeights[r] = { hpt: 26 };
  r += 1;

  // Row 1: Origin Subtitle
  applyMergedRange(ws, merges, r, 0, r, lastCol, originSubtitle, subtitleStyle);
  rowHeights[r] = { hpt: 20 };
  r += 1;

  // Row 2: Meta Subtitle
  applyMergedRange(ws, merges, r, 0, r, lastCol, metaSubtitle, subtitleStyle);
  rowHeights[r] = { hpt: 19 };
  r += 1;

  const headers = [
    '# / Pedido',
    'Cliente',
    'Telefone',
    'Endereço',
    'Produtos',
    'Detalhe do Endereço',
  ];

  subsetRoutes.forEach((route, routeIdx) => {
    if (routeIdx > 0) {
      rowHeights[r] = { hpt: 10 };
      r += 1;
    }

    if (showRouteBanner) {
      const routeTitle = `${route.label} (${route.stops.length} entrega(s)${
        route.totalDistanceKm > 0
          ? ` • ~${route.totalDistanceKm.toFixed(1)} km • ~${route.totalDurationMin} min ida/volta`
          : ''
      })`;
      applyMergedRange(ws, merges, r, 0, r, lastCol, routeTitle, routeHeaderStyle);
      rowHeights[r] = { hpt: 22 };
      r += 1;
    }

    // Column Header Row
    headers.forEach((h, c) => {
      setCell(ws, r, c, {
        t: 's',
        v: h,
        s: colHeaderStyle,
      });
    });
    rowHeights[r] = { hpt: 22 };
    r += 1;

    route.stops.forEach((stop, sIdx) => {
      const rowBg = sIdx % 2 === 0 ? COLORS.white : COLORS.slate50;
      const baseCellStyle: CellStyle = {
        font: { name: 'Calibri', sz: 10, color: { rgb: COLORS.slate900 } },
        fill: { patternType: 'solid', fgColor: { rgb: rowBg } },
        alignment: { horizontal: 'left', vertical: 'top', wrapText: true },
        border: THIN_SLATE_BORDER,
      };

      const values = [
        `${stop.stopIndex} (${stop.numeroPedido})`,
        stop.clienteNome,
        stop.clienteTelefone,
        stop.enderecoEntrega || '-',
        stop.produtosSummary || '-',
        stop.detalheEntrega || '-',
      ];

      values.forEach((val, c) => {
        setCell(ws, r, c, {
          t: 's',
          v: String(val),
          s: c === 0 ? { ...baseCellStyle, font: { ...baseCellStyle.font, bold: true } } : baseCellStyle,
        });
      });

      const maxLines = Math.max(
        1,
        Math.ceil(String(stop.enderecoEntrega || '').length / 38),
        Math.ceil(String(stop.produtosSummary || '').length / 32),
        Math.ceil(String(stop.detalheEntrega || '').length / 28)
      );
      rowHeights[r] = { hpt: Math.max(20, Math.min(72, maxLines * 14 + 6)) };
      r += 1;
    });

    // Google Maps Link Row for this route
    if (includeMapsLink) {
      const linkLabelStyle: CellStyle = {
        font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.blue800 } },
        fill: { patternType: 'solid', fgColor: { rgb: COLORS.blue50 } },
        alignment: { horizontal: 'left', vertical: 'center' },
        border: LINK_BORDER,
      };
      const linkValueStyle: CellStyle = {
        font: { name: 'Calibri', sz: 9, underline: true, color: { rgb: COLORS.blue700 } },
        fill: { patternType: 'solid', fgColor: { rgb: COLORS.blue50 } },
        alignment: { horizontal: 'left', vertical: 'center', wrapText: true },
        border: LINK_BORDER,
      };

      setCell(ws, r, 0, {
        t: 's',
        v: 'Link Google Maps:',
        s: linkLabelStyle,
      });
      applyMergedRange(
        ws,
        merges,
        r,
        1,
        r,
        lastCol,
        route.mapsUrl || '-',
        linkValueStyle,
        route.mapsUrl
          ? { Target: route.mapsUrl, Tooltip: `Abrir ${route.label} no Google Maps` }
          : undefined
      );
      const urlLines = Math.max(1, Math.ceil((route.mapsUrl || '').length / 115));
      rowHeights[r] = { hpt: Math.max(22, Math.min(70, urlLines * 14 + 8)) };
      r += 1;
    }
  });

  ws['!ref'] = XLSX.utils.encode_range({
    s: { r: 0, c: 0 },
    e: { r: Math.max(0, r - 1), c: lastCol },
  });
  ws['!merges'] = merges;
  ws['!cols'] = [
    { wch: 22 },
    { wch: 26 },
    { wch: 16 },
    { wch: 40 },
    { wch: 34 },
    { wch: 30 },
  ];
  ws['!rows'] = rowHeights;
  ws['!margins'] = {
    left: 0.4,
    right: 0.4,
    top: 0.5,
    bottom: 0.5,
    header: 0.25,
    footer: 0.25,
  };

  return ws;
}

export function buildRoteiroEntregasWorkbook(params: RoteiroExcelExportParams): {
  workbook: WorkBook;
  sheet1: WorkSheet;
} {
  const wb = XLSX.utils.book_new();
  const isOnePerPage = params.pageBreakMode === 'ONE_PER_PAGE' && params.routes.length > 1;
  const includeMapsLink = params.includeMapsLink ?? true;

  if (isOnePerPage) {
    let firstSheet: WorkSheet | null = null;
    params.routes.forEach((route, idx) => {
      const routeMeta = `${params.metaSubtitle.split('|')[0]?.trim() || ''} | ${route.label}: ${
        route.stops.length
      } entrega(s)${
        route.totalDistanceKm > 0
          ? ` | Ida/Volta: ~${route.totalDistanceKm.toFixed(1)} km (~${route.totalDurationMin} min)`
          : ''
      }`;
      const ws = buildSheetForRoutes(
        params.title,
        params.originSubtitle,
        routeMeta,
        [route],
        true,
        includeMapsLink
      );
      if (!firstSheet) firstSheet = ws;
      XLSX.utils.book_append_sheet(wb, ws, sanitizeSheetName(route.label, idx + 1));
    });
    return { workbook: wb, sheet1: firstSheet || {} };
  }

  const ws = buildSheetForRoutes(
    params.title,
    params.originSubtitle,
    params.metaSubtitle,
    params.routes,
    params.routes.length > 1,
    includeMapsLink
  );
  XLSX.utils.book_append_sheet(wb, ws, 'Romaneio');
  return { workbook: wb, sheet1: ws };
}

export function exportRoteiroEntregasXlsx(
  params: RoteiroExcelExportParams,
  fileName: string
): Blob {
  const { workbook } = buildRoteiroEntregasWorkbook(params);
  const buffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return blob;
}
