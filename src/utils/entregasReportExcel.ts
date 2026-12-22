import * as XLSXStyleMod from 'xlsx-js-style';
import type { CellObject, CellStyle, Range, WorkBook, WorkSheet } from 'xlsx-js-style';
import {
  EntregasReportData,
  EntregasReportOrientation,
  EntregasReportRow,
  EntregasReportTone,
  computeEntregasExcelWidths,
  getEntregasCellText,
  getEntregasCombinedParts,
} from './entregasReportData';

const XLSX = (
  (XLSXStyleMod as unknown as { default?: typeof XLSXStyleMod }).default ?? XLSXStyleMod
) as typeof XLSXStyleMod;

interface ExcelRichTextCellSpec {
  primary: string;
  secondary: string;
  primaryRgb: string;
  primaryBold: boolean;
  secondaryRgb: string;
  secondaryBold: boolean;
}

const COLORS = {
  white: 'FFFFFF',
  slate50: 'F8FAFC',
  slate100: 'F1F5F9',
  slate300: 'CBD5E1',
  slate500: '64748B',
  slate600: '475569',
  slate700: '334155',
  slate800: '1E293B',
  slate900: '0F172A',
  brand100: 'D1FAE5',
  brand200: 'A7F3D0',
  brand50: 'ECFDF5',
  brand700: '047857',
  brand800: '065F46',
  brand900: '004F35',
  teal50: 'F0FDFA',
  teal200: '99F6E4',
  teal700: '0F766E',
  teal900: '134E4A',
  blue50: 'EFF6FF',
  blue200: 'BFDBFE',
  blue700: '1D4ED8',
  blue900: '1E3A8A',
  indigo50: 'EEF2FF',
  indigo800: '3730A3',
  amber50: 'FFFBEB',
  amber800: '92400E',
  rose50: 'FFF1F2',
  rose300: 'FDA4AF',
  rose700: 'BE123C',
  filterBg: 'F8F9FF',
} as const;

const THIN_SLATE_BORDER = {
  top: { style: 'thin' as const, color: { rgb: COLORS.slate300 } },
  bottom: { style: 'thin' as const, color: { rgb: COLORS.slate300 } },
  left: { style: 'thin' as const, color: { rgb: COLORS.slate300 } },
  right: { style: 'thin' as const, color: { rgb: COLORS.slate300 } },
};

const HEADER_BORDER = {
  top: { style: 'medium' as const, color: { rgb: COLORS.brand900 } },
  bottom: { style: 'medium' as const, color: { rgb: COLORS.brand900 } },
  left: { style: 'thin' as const, color: { rgb: COLORS.brand800 } },
  right: { style: 'thin' as const, color: { rgb: COLORS.brand800 } },
};

const GRAND_TOTAL_BORDER = {
  top: { style: 'medium' as const, color: { rgb: COLORS.brand900 } },
  bottom: { style: 'medium' as const, color: { rgb: COLORS.brand900 } },
  left: { style: 'thin' as const, color: { rgb: COLORS.brand700 } },
  right: { style: 'thin' as const, color: { rgb: COLORS.brand700 } },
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
  style: CellStyle
): void {
  merges.push({
    s: { r: startRow, c: startCol },
    e: { r: endRow, c: endCol },
  });
  for (let r = startRow; r <= endRow; r += 1) {
    for (let c = startCol; c <= endCol; c += 1) {
      setCell(ws, r, c, {
        t: 's',
        v: r === startRow && c === startCol ? firstCellValue : '',
        s: style,
      });
    }
  }
}

function resolveToneExcelColors(
  tone: EntregasReportTone,
  badge: boolean,
  rowBg: string
): { bg: string; fg: string; bold: boolean } {
  switch (tone) {
    case 'emerald':
      return { bg: badge ? COLORS.brand50 : rowBg, fg: COLORS.brand700, bold: true };
    case 'teal':
      return { bg: badge ? COLORS.teal50 : rowBg, fg: COLORS.teal700, bold: true };
    case 'blue':
      return { bg: badge ? COLORS.blue50 : rowBg, fg: COLORS.blue700, bold: true };
    case 'indigo':
      return { bg: badge ? COLORS.indigo50 : rowBg, fg: COLORS.indigo800, bold: true };
    case 'amber':
      return { bg: badge ? COLORS.amber50 : rowBg, fg: COLORS.amber800, bold: true };
    case 'rose':
      return { bg: badge ? COLORS.rose50 : rowBg, fg: COLORS.rose700, bold: true };
    case 'slate':
    default:
      return { bg: badge ? COLORS.slate100 : rowBg, fg: COLORS.slate700, bold: badge };
  }
}

function resolveCombinedToneExcelRgb(
  tone: EntregasReportTone | undefined,
  isPrimary: boolean,
  isBold: boolean
): string {
  switch (tone) {
    case 'emerald':
      return COLORS.brand700;
    case 'teal':
      return COLORS.teal700;
    case 'blue':
      return COLORS.blue700;
    case 'indigo':
      return COLORS.indigo800;
    case 'amber':
      return COLORS.amber800;
    case 'rose':
      return COLORS.rose700;
    case 'slate':
    default:
      if (isPrimary) {
        return isBold ? COLORS.slate900 : COLORS.slate800;
      }
      return COLORS.slate600;
  }
}

export function buildEntregasReportWorkbook(data: EntregasReportData): {
  workbook: WorkBook;
  richTextCells: Map<string, ExcelRichTextCellSpec>;
} {
  const wb: WorkBook = XLSX.utils.book_new();
  const ws: WorkSheet = {};
  const merges: Range[] = [];
  const cols = data.selectedColumns;
  const maxColIdx = Math.max(0, cols.length - 1);

  const titleStyle: CellStyle = {
    font: { name: 'Calibri', sz: 13, bold: true, color: { rgb: COLORS.slate900 } },
    fill: { patternType: 'solid', fgColor: { rgb: COLORS.rose50 } },
    alignment: { horizontal: 'left', vertical: 'center' },
    border: {
      top: { style: 'thin', color: { rgb: COLORS.rose300 } },
      bottom: { style: 'medium', color: { rgb: COLORS.rose300 } },
      left: { style: 'thin', color: { rgb: COLORS.rose300 } },
      right: { style: 'thin', color: { rgb: COLORS.rose300 } },
    },
  };

  const metaStyle: CellStyle = {
    font: { name: 'Calibri', sz: 9.5, color: { rgb: COLORS.slate600 } },
    fill: { patternType: 'solid', fgColor: { rgb: COLORS.filterBg } },
    alignment: { horizontal: 'left', vertical: 'center', wrapText: true },
    border: THIN_SLATE_BORDER,
  };

  const orientationLabel = data.orientation === 'portrait' ? 'A4 Retrato' : 'A4 Paisagem';
  const metaText = `${data.filterParts
    .map(p => `${p.label}: ${p.value}`)
    .join('   •   ')}   •   Emitido em: ${data.generatedAtLabel}`;

  applyMergedRange(
    ws,
    merges,
    0,
    0,
    0,
    maxColIdx,
    `Beju Caramelos — ${data.title} (${orientationLabel})`,
    titleStyle
  );
  applyMergedRange(ws, merges, 1, 0, 1, maxColIdx, metaText, metaStyle);

  const headerRowIdx = 3;
  cols.forEach((col, colIdx) => {
    setCell(ws, headerRowIdx, colIdx, {
      t: 's',
      v: col.label,
      s: {
        font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.white } },
        fill: { patternType: 'solid', fgColor: { rgb: COLORS.brand700 } },
        alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
        border: HEADER_BORDER,
      },
    });
  });

  const rowHeights: Array<{ hpt: number }> = [
    { hpt: 28 },
    { hpt: 22 },
    { hpt: 6 },
    { hpt: 26 },
  ];

  const colWidths = computeEntregasExcelWidths(data);
  let cursorRow = headerRowIdx + 1;
  const richTextCells = new Map<string, ExcelRichTextCellSpec>();
  const dataRowRanges: Array<{ startExcelRow: number; endExcelRow: number }> = [];

  const writeOrderRow = (row: EntregasReportRow, rowIdx: number) => {
    const r = cursorRow;
    const rowBg =
      row.status === 'CANCELADO'
        ? COLORS.rose50
        : rowIdx % 2 === 0
        ? COLORS.white
        : COLORS.slate50;

    let maxLines = 1;

    cols.forEach((col, colIdx) => {
      let bg: string = rowBg;
      let fg: string = COLORS.slate900;
      let bold = false;

      if (col.key === 'status') {
        const styled = resolveToneExcelColors(row.statusTone, true, rowBg);
        bg = styled.bg;
        fg = styled.fg;
        bold = styled.bold;
      } else if (col.key === 'qtdItens') {
        fg = COLORS.brand800;
        bold = true;
      } else if (col.key === 'regiao') {
        fg = COLORS.slate900;
        bold = true;
      } else if (col.key === 'conferencia') {
        fg = row.status === 'ENTREGUE' ? COLORS.brand700 : COLORS.slate500;
        bold = row.status === 'ENTREGUE';
      }

      const baseStyle: CellStyle = {
        font: { name: 'Calibri', sz: 9.5, bold, color: { rgb: fg } },
        fill: { patternType: 'solid', fgColor: { rgb: bg } },
        alignment: { horizontal: col.align, vertical: 'center', wrapText: true },
        border: THIN_SLATE_BORDER,
      };

      if (col.kind === 'number' && col.key === 'qtdItens') {
        setCell(ws, r, colIdx, {
          t: 'n',
          v: row.qtdItens,
          z: '#,##0',
          s: { ...baseStyle, numFmt: '#,##0' },
        });
      } else {
        const textVal = getEntregasCellText(row, col.key, data.selectedColumnKeys);
        setCell(ws, r, colIdx, {
          t: 's',
          v: textVal,
          s: baseStyle,
        });

        const combined = getEntregasCombinedParts(row, col.key, data.selectedColumnKeys);
        if (combined) {
          const ref = XLSX.utils.encode_cell({ r, c: colIdx });
          const primaryBold = combined.primaryBold !== false;
          const secondaryBold = Boolean(combined.secondaryBold);
          richTextCells.set(ref, {
            primary: combined.primary,
            secondary: combined.secondary,
            primaryRgb: resolveCombinedToneExcelRgb(combined.primaryTone, true, primaryBold),
            primaryBold,
            secondaryRgb: resolveCombinedToneExcelRgb(
              combined.secondaryTone,
              false,
              secondaryBold
            ),
            secondaryBold,
          });
        }

        const colWch = Math.max(8, colWidths[colIdx]?.wch || 14);
        const wrapped = textVal
          .split('\n')
          .reduce(
            (sum, line) => sum + Math.max(1, Math.ceil(line.length / Math.max(6, colWch - 2))),
            0
          );
        if (wrapped > maxLines) {
          maxLines = wrapped;
        }
      }
    });

    rowHeights.push({ hpt: Math.max(21, maxLines * 14.5) });
    cursorRow += 1;
  };

  if (data.rows.length === 0) {
    applyMergedRange(ws, merges, cursorRow, 0, cursorRow, maxColIdx, data.emptyMessage, {
      font: { name: 'Calibri', sz: 10, italic: true, color: { rgb: COLORS.slate600 } },
      fill: { patternType: 'solid', fgColor: { rgb: COLORS.white } },
      alignment: { horizontal: 'center', vertical: 'center' },
      border: THIN_SLATE_BORDER,
    });
    rowHeights.push({ hpt: 24 });
    cursorRow += 1;
  } else {
    data.groups.forEach(group => {
      if (data.isGrouped) {
        const bg =
          group.accentTone === 'blue'
            ? COLORS.blue50
            : group.accentTone === 'teal'
            ? COLORS.teal50
            : COLORS.brand100;
        const fg =
          group.accentTone === 'blue'
            ? COLORS.blue900
            : group.accentTone === 'teal'
            ? COLORS.teal900
            : COLORS.brand900;
        const topBorder =
          group.accentTone === 'blue'
            ? COLORS.blue700
            : group.accentTone === 'teal'
            ? COLORS.teal700
            : COLORS.brand700;
        const bottomBorder =
          group.accentTone === 'blue'
            ? COLORS.blue200
            : group.accentTone === 'teal'
            ? COLORS.teal200
            : COLORS.brand200;

        const prefix = data.groupHeaderPrefix ? `${data.groupHeaderPrefix}: ` : '';
        applyMergedRange(
          ws,
          merges,
          cursorRow,
          0,
          cursorRow,
          maxColIdx,
          `${prefix}${group.label.toUpperCase()}   (${group.headerSummary})`,
          {
            font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: fg } },
            fill: { patternType: 'solid', fgColor: { rgb: bg } },
            alignment: { horizontal: 'left', vertical: 'center' },
            border: {
              top: { style: 'medium', color: { rgb: topBorder } },
              bottom: { style: 'thin', color: { rgb: bottomBorder } },
              left: { style: 'thin', color: { rgb: bottomBorder } },
              right: { style: 'thin', color: { rgb: bottomBorder } },
            },
          }
        );
        rowHeights.push({ hpt: 23 });
        cursorRow += 1;
      }

      if (group.rows.length > 0) {
        const startExcelRow = cursorRow + 1;
        group.rows.forEach((row, idx) => writeOrderRow(row, idx));
        const endExcelRow = cursorRow;
        dataRowRanges.push({ startExcelRow, endExcelRow });
      }
    });
  }

  // Grand total operational footer
  const grandTotalRowIdx = cursorRow;
  const grandTotalLabelStyle: CellStyle = {
    font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.white } },
    fill: { patternType: 'solid', fgColor: { rgb: COLORS.brand800 } },
    alignment: { horizontal: 'left', vertical: 'center' },
    border: GRAND_TOTAL_BORDER,
  };
  const grandTotalEmptyStyle: CellStyle = {
    font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.white } },
    fill: { patternType: 'solid', fgColor: { rgb: COLORS.brand800 } },
    alignment: { horizontal: 'center', vertical: 'center' },
    border: GRAND_TOTAL_BORDER,
  };

  const summaryText = `TOTAL GERAL: ${data.totalOrders} ${
    data.totalOrders === 1 ? 'pedido' : 'pedidos'
  } (${data.deliveryCount} ent. • ${data.pickupCount} ret.) • ${data.totalItems} ${
    data.totalItems === 1 ? 'item' : 'itens'
  }`;

  const qtdIdx = cols.findIndex(c => c.key === 'qtdItens');
  if (qtdIdx === -1) {
    applyMergedRange(
      ws,
      merges,
      grandTotalRowIdx,
      0,
      grandTotalRowIdx,
      maxColIdx,
      summaryText,
      grandTotalLabelStyle
    );
  } else {
    let labelPlaced = false;
    if (qtdIdx > 1) {
      applyMergedRange(
        ws,
        merges,
        grandTotalRowIdx,
        0,
        grandTotalRowIdx,
        qtdIdx - 1,
        summaryText,
        grandTotalLabelStyle
      );
      labelPlaced = true;
    }

    cols.forEach((col, colIdx) => {
      if (qtdIdx > 1 && colIdx < qtdIdx) return;

      if (col.key === 'qtdItens') {
        const colLetter = XLSX.utils.encode_col(colIdx);
        const formulaRefs = dataRowRanges.map(
          r => `${colLetter}${r.startExcelRow}:${colLetter}${r.endExcelRow}`
        );
        if (formulaRefs.length > 0) {
          setCell(ws, grandTotalRowIdx, colIdx, {
            t: 'n',
            f: `SUM(${formulaRefs.join(',')})`,
            v: data.totalItems,
            z: '#,##0',
            s: {
              font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.white } },
              fill: { patternType: 'solid', fgColor: { rgb: COLORS.brand800 } },
              alignment: { horizontal: 'center', vertical: 'center' },
              border: GRAND_TOTAL_BORDER,
              numFmt: '#,##0',
            },
          });
        } else {
          setCell(ws, grandTotalRowIdx, colIdx, {
            t: 'n',
            v: 0,
            z: '#,##0',
            s: {
              font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.white } },
              fill: { patternType: 'solid', fgColor: { rgb: COLORS.brand800 } },
              alignment: { horizontal: 'center', vertical: 'center' },
              border: GRAND_TOTAL_BORDER,
              numFmt: '#,##0',
            },
          });
        }
      } else if (!labelPlaced) {
        setCell(ws, grandTotalRowIdx, colIdx, {
          t: 's',
          v: `TOTAL (${data.totalOrders})`,
          s: grandTotalLabelStyle,
        });
        labelPlaced = true;
      } else {
        setCell(ws, grandTotalRowIdx, colIdx, {
          t: 's',
          v: '',
          s: grandTotalEmptyStyle,
        });
      }
    });
  }
  rowHeights.push({ hpt: 25 });

  ws['!ref'] = XLSX.utils.encode_range({
    s: { r: 0, c: 0 },
    e: { r: grandTotalRowIdx, c: maxColIdx },
  });
  ws['!merges'] = merges;
  ws['!cols'] = colWidths;
  ws['!rows'] = rowHeights;
  ws['!margins'] = {
    left: 0.25,
    right: 0.25,
    top: 0.35,
    bottom: 0.35,
    header: 0.2,
    footer: 0.2,
  };

  XLSX.utils.book_append_sheet(wb, ws, 'Controle_Entregas');
  return { workbook: wb, richTextCells };
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function patchRichTextCellsInXml(
  xml: string,
  richTextCells: Map<string, ExcelRichTextCellSpec>
): string {
  let patched = xml;
  richTextCells.forEach((spec, ref) => {
    const cellRegex = new RegExp(
      `<c r="${ref}"([^>]*)t="str"[^>]*><v[^>]*>[\\s\\S]*?<\\/v><\\/c>`
    );
    patched = patched.replace(cellRegex, (_match, rawAttrs: string) => {
      const cleanAttrs = rawAttrs.replace(/\s*xml:space="preserve"/g, '');
      const primaryBoldTag = spec.primaryBold ? '<b/>' : '';
      const secondaryBoldTag = spec.secondaryBold ? '<b/>' : '';
      const primaryRun =
        `<r><rPr>${primaryBoldTag}<sz val="9.5"/><color rgb="FF${spec.primaryRgb}"/><rFont val="Calibri"/></rPr>` +
        `<t xml:space="preserve">${escapeXml(spec.primary)}${spec.secondary ? '&#10;' : ''}</t></r>`;
      const secondaryRun = spec.secondary
        ? `<r><rPr>${secondaryBoldTag}<sz val="8.5"/><color rgb="FF${spec.secondaryRgb}"/><rFont val="Calibri"/></rPr>` +
          `<t xml:space="preserve">${escapeXml(spec.secondary)}</t></r>`
        : '';
      return `<c r="${ref}"${cleanAttrs}t="inlineStr"><is>${primaryRun}${secondaryRun}</is></c>`;
    });
  });
  return patched;
}

function patchWorksheetXmlForA4(
  xml: string,
  orientation: EntregasReportOrientation
): string {
  let patched = xml;
  if (patched.includes('<sheetPr')) {
    if (/<sheetPr[^>]*\/>/.test(patched)) {
      patched = patched.replace(
        /<sheetPr([^>]*)\/>/,
        '<sheetPr$1><pageSetUpPr fitToPage="1"/></sheetPr>'
      );
    } else if (!patched.includes('<pageSetUpPr')) {
      patched = patched.replace(
        /<sheetPr([^>]*)>/,
        '<sheetPr$1><pageSetUpPr fitToPage="1"/>'
      );
    }
  } else {
    patched = patched.replace(
      '<dimension ',
      '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension '
    );
  }

  const pageSetupTag = `<pageSetup paperSize="9" orientation="${orientation}" fitToWidth="1" fitToHeight="0"/>`;
  if (/<pageSetup\b[^>]*\/>/.test(patched)) {
    patched = patched.replace(/<pageSetup\b[^>]*\/>/, pageSetupTag);
  } else if (/<pageMargins\b[^>]*\/>/.test(patched)) {
    patched = patched.replace(/(<pageMargins\b[^>]*\/>)/, `$1${pageSetupTag}`);
  } else {
    patched = patched.replace('</worksheet>', `${pageSetupTag}</worksheet>`);
  }

  return patched;
}

export function buildEntregasReportXlsxBuffer(data: EntregasReportData): Uint8Array {
  const { workbook, richTextCells } = buildEntregasReportWorkbook(data);
  const raw = XLSX.write(workbook, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer | number[];
  const cfb = XLSX.CFB.read(new Uint8Array(raw), { type: 'array' });

  const decoder = new TextDecoder();
  const encoder = new TextEncoder();

  const entry = XLSX.CFB.find(cfb, '/xl/worksheets/sheet1.xml');
  if (entry && entry.content) {
    const xml = decoder.decode(new Uint8Array(entry.content as Uint8Array | number[]));
    let patched = patchWorksheetXmlForA4(xml, data.orientation);
    if (richTextCells.size > 0) {
      patched = patchRichTextCellsInXml(patched, richTextCells);
    }
    const bytes = encoder.encode(patched);
    entry.content = Array.from(bytes);
    entry.size = bytes.length;
  }

  const out = XLSX.CFB.write(cfb, { type: 'array', fileType: 'zip' }) as ArrayBuffer | number[];
  return new Uint8Array(out);
}

export function downloadEntregasReportExcelBuffer(
  buffer: Uint8Array,
  filePrefix = 'Beju_Caramelos_Controle_Entregas_Retiradas'
): void {
  const blob = new Blob([buffer as BlobPart], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const min = String(now.getMinutes()).padStart(2, '0');
  link.href = url;
  link.download = `${filePrefix}_${yyyy}-${mm}-${dd}_${hh}${min}.xlsx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
