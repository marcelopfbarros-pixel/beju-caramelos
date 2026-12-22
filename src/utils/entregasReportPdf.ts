import { jsPDF } from 'jspdf';
import * as autoTableMod from 'jspdf-autotable';
import type { CellDef, Color, RowInput, Styles } from 'jspdf-autotable';
import {
  EntregasReportColumnDef,
  EntregasReportCombinedParts,
  EntregasReportData,
  EntregasReportRow,
  EntregasReportTone,
  computeEntregasColumnWidthsMm,
  getEntregasCellText,
  getEntregasCombinedParts,
} from './entregasReportData';

const autoTable = (
  autoTableMod.autoTable ??
  (autoTableMod as unknown as { default?: typeof autoTableMod.autoTable }).default ??
  autoTableMod
) as typeof autoTableMod.autoTable;

const PDF_COLORS = {
  slate900: [15, 23, 42] as [number, number, number],
  slate800: [30, 41, 59] as [number, number, number],
  slate700: [51, 65, 85] as [number, number, number],
  slate600: [71, 85, 105] as [number, number, number],
  slate500: [100, 116, 139] as [number, number, number],
  slate300: [203, 213, 225] as [number, number, number],
  slate100: [241, 245, 249] as [number, number, number],
  slate50: [248, 250, 252] as [number, number, number],
  white: [255, 255, 255] as [number, number, number],
  brand900: [0, 79, 53] as [number, number, number],
  brand800: [6, 95, 70] as [number, number, number],
  brand700: [4, 120, 87] as [number, number, number],
  brand100: [209, 250, 229] as [number, number, number],
  brand50: [236, 253, 245] as [number, number, number],
  teal900: [19, 78, 74] as [number, number, number],
  teal700: [15, 118, 110] as [number, number, number],
  teal50: [240, 253, 250] as [number, number, number],
  blue900: [30, 58, 138] as [number, number, number],
  blue700: [29, 78, 216] as [number, number, number],
  blue50: [239, 246, 255] as [number, number, number],
  indigo800: [55, 48, 163] as [number, number, number],
  indigo50: [238, 242, 255] as [number, number, number],
  amber800: [146, 64, 14] as [number, number, number],
  amber50: [255, 251, 235] as [number, number, number],
  rose900: [136, 19, 55] as [number, number, number],
  rose700: [190, 18, 60] as [number, number, number],
  rose300: [253, 164, 175] as [number, number, number],
  rose200: [254, 205, 211] as [number, number, number],
  rose50: [255, 241, 242] as [number, number, number],
};

function sanitizePdfText(value: string): string {
  return (value || '')
    .replace(/\s*→\s*/g, ' / ')
    .replace(/[↑↓]/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function resolveToneColors(
  tone: EntregasReportTone,
  badge: boolean,
  fallbackBg: Color
): { fillColor: Color; textColor: Color; fontStyle: 'normal' | 'bold' } {
  switch (tone) {
    case 'emerald':
      return {
        fillColor: badge ? PDF_COLORS.brand50 : fallbackBg,
        textColor: PDF_COLORS.brand700,
        fontStyle: 'bold',
      };
    case 'teal':
      return {
        fillColor: badge ? PDF_COLORS.teal50 : fallbackBg,
        textColor: PDF_COLORS.teal700,
        fontStyle: 'bold',
      };
    case 'blue':
      return {
        fillColor: badge ? PDF_COLORS.blue50 : fallbackBg,
        textColor: PDF_COLORS.blue700,
        fontStyle: 'bold',
      };
    case 'indigo':
      return {
        fillColor: badge ? PDF_COLORS.indigo50 : fallbackBg,
        textColor: PDF_COLORS.indigo800,
        fontStyle: 'bold',
      };
    case 'amber':
      return {
        fillColor: badge ? PDF_COLORS.amber50 : fallbackBg,
        textColor: PDF_COLORS.amber800,
        fontStyle: 'bold',
      };
    case 'rose':
      return {
        fillColor: badge ? PDF_COLORS.rose50 : fallbackBg,
        textColor: PDF_COLORS.rose700,
        fontStyle: 'bold',
      };
    case 'slate':
    default:
      return {
        fillColor: badge ? PDF_COLORS.slate100 : fallbackBg,
        textColor: PDF_COLORS.slate700,
        fontStyle: badge ? 'bold' : 'normal',
      };
  }
}

function resolveCombinedTonePdfColor(
  tone: EntregasReportTone | undefined,
  isPrimary: boolean,
  isBold: boolean
): [number, number, number] {
  switch (tone) {
    case 'emerald':
      return PDF_COLORS.brand700;
    case 'teal':
      return PDF_COLORS.teal700;
    case 'blue':
      return PDF_COLORS.blue700;
    case 'indigo':
      return PDF_COLORS.indigo800;
    case 'amber':
      return PDF_COLORS.amber800;
    case 'rose':
      return PDF_COLORS.rose700;
    case 'slate':
    default:
      if (isPrimary) {
        return isBold ? PDF_COLORS.slate900 : PDF_COLORS.slate800;
      }
      return PDF_COLORS.slate600;
  }
}

export interface EntregasPdfBuildOptions {
  logoDataUrl?: string;
}

export function buildEntregasReportPdfDocument(
  data: EntregasReportData,
  options?: EntregasPdfBuildOptions
): jsPDF {
  const orientation = data.orientation;
  const isPortrait = orientation === 'portrait';
  const doc = new jsPDF({ orientation, unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 8;
  const usableWidth = pageWidth - marginX * 2;

  // 1. Rose-50 header banner matching all Beju Caramelos reports
  const headerY = 8;
  const titleStartX = options?.logoDataUrl ? marginX + 16 : marginX + 3.5;
  const rightX = marginX + usableWidth - 3.5;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isPortrait ? 11 : 12.5);
  const bejuWidth = doc.getTextWidth('Beju Caramelos');

  const safeTitle = sanitizePdfText(data.title);
  doc.setFontSize(isPortrait ? 8.8 : 9.6);
  const subtitleWidth = doc.getTextWidth(safeTitle);
  const leftTitleWidth = Math.max(bejuWidth, subtitleWidth);
  const rightMaxWidth = Math.max(
    56,
    usableWidth - (titleStartX - marginX) - leftTitleWidth - 8
  );

  const safeRightMeta = sanitizePdfText(data.rightMeta);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(isPortrait ? 6.2 : 6.8);
  const rightMetaLines = (doc.splitTextToSize(safeRightMeta, rightMaxWidth) as string[]).slice(
    0,
    2
  );
  const headerH = rightMetaLines.length > 1 ? 18.5 : 15.5;

  doc.setFillColor(...PDF_COLORS.rose50);
  doc.setDrawColor(...PDF_COLORS.rose200);
  doc.setLineWidth(0.25);
  doc.roundedRect(marginX, headerY, usableWidth, headerH, 2, 2, 'FD');

  doc.setDrawColor(...PDF_COLORS.rose300);
  doc.setLineWidth(0.6);
  doc.line(marginX + 1, headerY + headerH, marginX + usableWidth - 1, headerY + headerH);

  if (options?.logoDataUrl) {
    try {
      doc.addImage(options.logoDataUrl, 'JPEG', marginX + 3, headerY + 2.5, 10.5, 10.5);
      doc.setDrawColor(...PDF_COLORS.rose300);
      doc.setLineWidth(0.35);
      doc.roundedRect(marginX + 3, headerY + 2.5, 10.5, 10.5, 1.5, 1.5, 'S');
    } catch {
      // ignore invalid image
    }
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isPortrait ? 11 : 12.5);
  doc.setTextColor(...PDF_COLORS.slate900);
  doc.text('Beju Caramelos', titleStartX, headerY + 6.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isPortrait ? 8.8 : 9.6);
  doc.setTextColor(...PDF_COLORS.rose900);
  doc.text(safeTitle, titleStartX, headerY + 12.2);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(isPortrait ? 6.2 : 6.8);
  doc.setTextColor(...PDF_COLORS.slate500);
  const rightMetaStartY = headerY + (rightMetaLines.length > 1 ? 10.6 : 11.8);
  rightMetaLines.forEach((line, idx) => {
    doc.text(line, rightX, rightMetaStartY + idx * 3.4, { align: 'right' });
  });

  // 2. Slim filter metadata strip
  const metaY = headerY + headerH + 2;
  const metaLine = data.filterParts
    .map(p => `${sanitizePdfText(p.label)}: ${sanitizePdfText(p.value)}`)
    .join('  |  ');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isPortrait ? 6.0 : 6.6);
  const metaLines = (
    doc.splitTextToSize(metaLine || 'Sem filtros adicionais', usableWidth - 7) as string[]
  ).slice(0, 3);
  const metaH = Math.max(7.2, metaLines.length * 3.5 + 3.4);

  doc.setFillColor(...PDF_COLORS.slate50);
  doc.setDrawColor(...PDF_COLORS.slate300);
  doc.setLineWidth(0.2);
  doc.roundedRect(marginX, metaY, usableWidth, metaH, 1.2, 1.2, 'FD');

  doc.setTextColor(...PDF_COLORS.slate700);
  metaLines.forEach((line, idx) => {
    doc.text(line, marginX + 3.5, metaY + 4.1 + idx * 3.5);
  });

  // 3. Table layout & body
  const cols = data.selectedColumns;
  const count = cols.length;
  const columnWidths = computeEntregasColumnWidthsMm(data, usableWidth);
  const fontSize = isPortrait ? (count >= 9 ? 5.8 : 6.8) : count >= 10 ? 6.5 : 7.5;
  const headFontSize = fontSize + 0.3;
  const cellPadding = isPortrait ? (count >= 9 ? 1.05 : 1.35) : 1.6;

  const bodyRows: RowInput[] = [];
  const combinedCells = new Map<
    string,
    EntregasReportCombinedParts & { align: 'left' | 'center' | 'right' }
  >();
  const checkCells = new Map<string, EntregasReportRow['status']>();
  const groupAccentBars = new Map<number, [number, number, number]>();

  if (data.rows.length === 0) {
    bodyRows.push([
      {
        content: data.emptyMessage,
        colSpan: cols.length,
        styles: {
          halign: 'center',
          fontStyle: 'italic',
          textColor: PDF_COLORS.slate600,
          fillColor: PDF_COLORS.white,
          cellPadding: 6,
        },
      },
    ]);
  } else {
    data.groups.forEach(group => {
      if (data.isGrouped) {
        const groupRowIdx = bodyRows.length;
        const fillColor =
          group.accentTone === 'blue'
            ? PDF_COLORS.blue50
            : group.accentTone === 'teal'
            ? PDF_COLORS.teal50
            : PDF_COLORS.brand100;
        const textColor =
          group.accentTone === 'blue'
            ? PDF_COLORS.blue900
            : group.accentTone === 'teal'
            ? PDF_COLORS.teal900
            : PDF_COLORS.brand900;
        const barColor =
          group.accentTone === 'blue'
            ? PDF_COLORS.blue700
            : group.accentTone === 'teal'
            ? PDF_COLORS.teal700
            : PDF_COLORS.brand700;
        groupAccentBars.set(groupRowIdx, barColor);

        const prefix = data.groupHeaderPrefix ? `${data.groupHeaderPrefix}: ` : '';
        bodyRows.push([
          {
            content: `${prefix}${group.label}   (${group.headerSummary})`,
            colSpan: cols.length,
            styles: {
              halign: 'left',
              fontStyle: 'bold',
              fontSize: Math.min(8.3, fontSize + 0.6),
              fillColor,
              textColor,
              cellPadding: {
                top: Math.max(1.7, cellPadding + 0.4),
                bottom: Math.max(1.7, cellPadding + 0.4),
                left: 3.4,
                right: 2.5,
              },
            },
          },
        ]);
      }

      group.rows.forEach((row, rowIdx) => {
        const bodyRowIdx = bodyRows.length;
        const rowBg: Color =
          row.status === 'CANCELADO'
            ? PDF_COLORS.rose50
            : rowIdx % 2 === 0
            ? PDF_COLORS.white
            : PDF_COLORS.slate50;

        bodyRows.push(
          cols.map((col: EntregasReportColumnDef, colIdx: number): CellDef => {
            const combined = getEntregasCombinedParts(
              row,
              col.key,
              data.selectedColumnKeys
            );
            if (combined) {
              combinedCells.set(`${bodyRowIdx}:${colIdx}`, {
                ...combined,
                align: col.align,
              });
            }

            if (col.key === 'conferencia') {
              checkCells.set(`${bodyRowIdx}:${colIdx}`, row.status);
              return {
                content:
                  row.status === 'ENTREGUE'
                    ? 'OK'
                    : row.status === 'CANCELADO'
                    ? '—'
                    : ' ',
                styles: {
                  halign: 'center',
                  fillColor: rowBg,
                  textColor:
                    row.status === 'ENTREGUE' ? PDF_COLORS.brand700 : PDF_COLORS.slate500,
                  fontStyle: row.status === 'ENTREGUE' ? 'bold' : 'normal',
                },
              };
            }

            const text = getEntregasCellText(row, col.key, data.selectedColumnKeys);
            let fillColor: Color = rowBg;
            let textColor: Color = PDF_COLORS.slate800;
            let fontStyle: 'normal' | 'bold' = 'normal';

            if (col.key === 'status') {
              const styled = resolveToneColors(row.statusTone, true, rowBg);
              fillColor = styled.fillColor;
              textColor = styled.textColor;
              fontStyle = styled.fontStyle;
            } else if (col.key === 'qtdItens') {
              textColor = PDF_COLORS.brand800;
              fontStyle = 'bold';
            } else if (col.key === 'regiao') {
              textColor = PDF_COLORS.slate900;
              fontStyle = 'bold';
            } else if (col.key === 'observacoes' || col.key === 'detalheEntrega') {
              textColor = text === '—' ? PDF_COLORS.slate500 : PDF_COLORS.slate700;
            }

            return {
              content: text,
              styles: {
                halign: col.align,
                fillColor,
                textColor,
                fontStyle,
              },
            };
          })
        );
      });
    });
  }

  // Operational Grand Total Footer Row (no monetary amounts)
  const grandTotalStyle = (halign: 'left' | 'center' | 'right'): Partial<Styles> => ({
    halign,
    fontStyle: 'bold',
    fontSize: Math.min(8.2, fontSize + 0.4),
    fillColor: PDF_COLORS.brand800,
    textColor: PDF_COLORS.white,
    cellPadding: Math.max(1.6, cellPadding + 0.35),
  });

  const summaryText = `TOTAL GERAL: ${data.totalOrders} ${
    data.totalOrders === 1 ? 'pedido' : 'pedidos'
  } (${data.deliveryCount} ent. • ${data.pickupCount} ret.) • ${data.totalItems} ${
    data.totalItems === 1 ? 'item' : 'itens'
  }`;

  const qtdIdx = cols.findIndex(c => c.key === 'qtdItens');
  if (qtdIdx === -1) {
    bodyRows.push([
      {
        content: summaryText,
        colSpan: cols.length,
        styles: grandTotalStyle('left'),
      },
    ]);
  } else {
    const totalRow: CellDef[] = [];
    let labelPlaced = false;
    cols.forEach((col, idx) => {
      if (idx === 0 && qtdIdx > 1) {
        totalRow.push({
          content: summaryText,
          colSpan: qtdIdx,
          styles: grandTotalStyle('left'),
        });
        labelPlaced = true;
        return;
      }
      if (idx > 0 && idx < qtdIdx) return;

      if (col.key === 'qtdItens') {
        totalRow.push({
          content: String(data.totalItems),
          styles: grandTotalStyle('center'),
        });
      } else if (!labelPlaced) {
        totalRow.push({
          content: `TOTAL (${data.totalOrders})`,
          styles: grandTotalStyle('left'),
        });
        labelPlaced = true;
      } else {
        totalRow.push({
          content: '',
          styles: grandTotalStyle(col.align),
        });
      }
    });
    bodyRows.push(totalRow);
  }

  const columnStyles: Record<number, Partial<Styles>> = {};
  cols.forEach((col, idx) => {
    columnStyles[idx] = {
      cellWidth: columnWidths[idx],
      halign: col.align,
    };
  });

  autoTable(doc, {
    startY: metaY + metaH + 2.5,
    margin: { top: 10, right: marginX, bottom: 10, left: marginX },
    tableWidth: usableWidth,
    head: [cols.map(c => c.shortLabel)],
    body: bodyRows,
    theme: 'grid',
    showHead: 'everyPage',
    rowPageBreak: 'avoid',
    styles: {
      font: 'helvetica',
      fontSize,
      cellPadding,
      lineColor: PDF_COLORS.slate300,
      lineWidth: 0.16,
      valign: 'middle',
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: PDF_COLORS.brand700,
      textColor: PDF_COLORS.white,
      fontStyle: 'bold',
      fontSize: headFontSize,
      halign: 'center',
      valign: 'middle',
      cellPadding: Math.max(1.4, cellPadding + 0.2),
    },
    columnStyles,
    didParseCell: hookData => {
      if (hookData.section === 'head') {
        hookData.cell.styles.halign = 'center';
      } else if (hookData.section === 'body') {
        const entry = combinedCells.get(`${hookData.row.index}:${hookData.column.index}`);
        if (entry && (entry.primaryBold !== false || Boolean(entry.secondaryBold))) {
          hookData.cell.styles.fontStyle = 'bold';
        }
      }
    },
    willDrawCell: hookData => {
      if (
        hookData.section === 'body' &&
        combinedCells.has(`${hookData.row.index}:${hookData.column.index}`)
      ) {
        hookData.cell.text = [];
      }
    },
    didDrawCell: hookData => {
      if (hookData.section !== 'body') return;

      // Left accent bar on group header rows
      if (hookData.column.index === 0) {
        const barColor = groupAccentBars.get(hookData.row.index);
        if (barColor) {
          doc.setFillColor(...barColor);
          doc.rect(hookData.cell.x, hookData.cell.y, 1.4, hookData.cell.height, 'F');
        }
      }

      // Vector checkbox in Conf. column for open deliveries/pickups
      const checkStatus = checkCells.get(`${hookData.row.index}:${hookData.column.index}`);
      if (checkStatus && checkStatus !== 'ENTREGUE' && checkStatus !== 'CANCELADO') {
        const boxSize = 3.3;
        const bx = hookData.cell.x + (hookData.cell.width - boxSize) / 2;
        const by = hookData.cell.y + (hookData.cell.height - boxSize) / 2;
        doc.setFillColor(...PDF_COLORS.white);
        doc.setDrawColor(...PDF_COLORS.slate500);
        doc.setLineWidth(0.32);
        doc.roundedRect(bx, by, boxSize, boxSize, 0.55, 0.55, 'FD');
        return;
      }

      // 2-line rich text cells
      const entry = combinedCells.get(`${hookData.row.index}:${hookData.column.index}`);
      if (!entry) return;

      const padX = cellPadding;
      const maxW = Math.max(4, hookData.cell.width - padX * 2);
      const primaryFontSize = fontSize;
      const secondaryFontSize = Math.max(4.8, fontSize - 0.6);
      const primaryIsBold = entry.primaryBold !== false;
      const secondaryIsBold = Boolean(entry.secondaryBold);

      doc.setFont('helvetica', primaryIsBold ? 'bold' : 'normal');
      doc.setFontSize(primaryFontSize);
      const primaryLines = doc.splitTextToSize(entry.primary, maxW) as string[];

      doc.setFont('helvetica', secondaryIsBold ? 'bold' : 'normal');
      doc.setFontSize(secondaryFontSize);
      const secondaryLines = entry.secondary
        ? (doc.splitTextToSize(entry.secondary, maxW) as string[])
        : [];

      const lineH1 = primaryFontSize * 0.405;
      const lineH2 = secondaryFontSize * 0.405;
      const totalH = primaryLines.length * lineH1 + secondaryLines.length * lineH2;
      let cursorY =
        hookData.cell.y +
        Math.max(padX, (hookData.cell.height - totalH) / 2) +
        lineH1 * 0.78;

      const anchorX =
        entry.align === 'center'
          ? hookData.cell.x + hookData.cell.width / 2
          : entry.align === 'right'
          ? hookData.cell.x + hookData.cell.width - padX
          : hookData.cell.x + padX;
      const textOpts =
        entry.align === 'center'
          ? { align: 'center' as const }
          : entry.align === 'right'
          ? { align: 'right' as const }
          : undefined;

      doc.setFont('helvetica', primaryIsBold ? 'bold' : 'normal');
      doc.setFontSize(primaryFontSize);
      doc.setTextColor(...resolveCombinedTonePdfColor(entry.primaryTone, true, primaryIsBold));
      primaryLines.forEach(line => {
        doc.text(line, anchorX, cursorY, textOpts);
        cursorY += lineH1;
      });

      if (secondaryLines.length > 0) {
        doc.setFont('helvetica', secondaryIsBold ? 'bold' : 'normal');
        doc.setFontSize(secondaryFontSize);
        doc.setTextColor(
          ...resolveCombinedTonePdfColor(entry.secondaryTone, false, secondaryIsBold)
        );
        secondaryLines.forEach(line => {
          doc.text(line, anchorX, cursorY, textOpts);
          cursorY += lineH2;
        });
      }
    },
  });

  // Page numbering & timestamp in top-right corner
  const totalPages = doc.getNumberOfPages();
  for (let page = 1; page <= totalPages; page += 1) {
    doc.setPage(page);
    const label = `${data.generatedAtLabel}  •  Página ${page} de ${totalPages}`;
    if (page === 1) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(isPortrait ? 7.4 : 8);
      doc.setTextColor(...PDF_COLORS.slate800);
      doc.text(label, rightX, headerY + 6.3, { align: 'right' });
    } else {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(...PDF_COLORS.slate600);
      doc.text(label, rightX, 6.5, { align: 'right' });
    }
  }

  return doc;
}

async function loadLogoDataUrl(): Promise<string | undefined> {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return undefined;
  try {
    const res = await fetch('/logo.jpg');
    if (!res.ok) return undefined;
    const blob = await res.blob();
    return await new Promise<string | undefined>(resolve => {
      const reader = new FileReader();
      reader.onloadend = () =>
        resolve(typeof reader.result === 'string' ? reader.result : undefined);
      reader.onerror = () => resolve(undefined);
      reader.readAsDataURL(blob);
    });
  } catch {
    return undefined;
  }
}

export async function buildEntregasReportPdfBlob(
  data: EntregasReportData
): Promise<Blob> {
  const logoDataUrl = await loadLogoDataUrl();
  const doc = buildEntregasReportPdfDocument(data, { logoDataUrl });
  return doc.output('blob');
}

export function downloadEntregasReportPdfBlob(
  blob: Blob,
  filePrefix = 'Beju_Caramelos_Controle_Entregas_Retiradas'
): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const min = String(now.getMinutes()).padStart(2, '0');
  link.href = url;
  link.download = `${filePrefix}_${yyyy}-${mm}-${dd}_${hh}${min}.pdf`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
