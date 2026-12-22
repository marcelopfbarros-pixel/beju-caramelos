import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { RoteiroExcelExportParams } from './roteiroEntregasExcel';

/**
 * Builds the landscape A4 jsPDF document for "ROTA DE ENTREGAS - BEJU CARAMELOS"
 * shared by both live PDF preview and PDF download.
 */
export function buildRoteiroEntregasPdfDoc(
  params: RoteiroExcelExportParams
): { doc: jsPDF; pageCount: number } {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const targetRoutes = params.routes;
  const pageBreakMode = params.pageBreakMode ?? 'CONTINUOUS';
  const includeMapsLink = params.includeMapsLink ?? true;
  const isSingle = targetRoutes.length === 1;

  doc.setFontSize(14);
  doc.setFont('helvetica', 'bold');
  doc.text(params.title, 14, 14);

  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text(params.originSubtitle, 14, 20);
  doc.text(params.metaSubtitle, 14, 25);

  const colWidths = [24, 42, 32, 72, 55, 44];
  const pageTopY = 16;
  const pageBottomY = 196;

  let cursorY = 30;
  targetRoutes.forEach((route, rIdx) => {
    const tableRows = route.stops.map(stop => [
      `${stop.stopIndex} (${stop.numeroPedido})`,
      stop.clienteNome,
      stop.clienteTelefone,
      stop.enderecoEntrega || '-',
      stop.produtosSummary,
      stop.detalheEntrega,
    ]);

    const routeMapsUrl = route.mapsUrl;
    doc.setFontSize(8.5);
    const wrappedUrlLines = includeMapsLink
      ? (doc.splitTextToSize(routeMapsUrl, 265) as string[])
      : [];
    const linkBlockHeight = includeMapsLink ? 6 + 4.5 + wrappedUrlLines.length * 4 : 0;

    const estimatedRowsHeight = tableRows.reduce((sum, row) => {
      const maxLines = row.reduce((mx, cellVal, cIdx) => {
        const lines = doc.splitTextToSize(
          String(cellVal || ''),
          Math.max(10, colWidths[cIdx] - 5)
        ) as string[];
        return Math.max(mx, lines.length);
      }, 1);
      return sum + maxLines * 3.8 + 5.2;
    }, 0);
    const estimatedRouteHeight = (isSingle ? 0 : 6) + 9 + estimatedRowsHeight + linkBlockHeight;

    if (rIdx > 0) {
      if (pageBreakMode === 'ONE_PER_PAGE') {
        doc.addPage();
        cursorY = pageTopY;
      } else if (pageBreakMode === 'CONTINUOUS_SPLIT') {
        cursorY += 8;
        if (cursorY > pageBottomY - 22) {
          doc.addPage();
          cursorY = pageTopY;
        }
      } else {
        cursorY += 8;
        if (cursorY + estimatedRouteHeight > pageBottomY) {
          if (pageTopY + estimatedRouteHeight <= pageBottomY || cursorY > 155) {
            doc.addPage();
            cursorY = pageTopY;
          }
        }
      }
    }

    if (!isSingle) {
      doc.setFontSize(10.5);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(15, 23, 42);
      doc.text(
        `${route.label} (${route.stops.length} entregas • ~${route.totalDistanceKm} km • ~${route.totalDurationMin} min ida/volta)`,
        14,
        cursorY
      );
      cursorY += 3;
    }

    autoTable(doc, {
      startY: cursorY,
      margin: { top: 14, bottom: 14, left: 14, right: 14 },
      rowPageBreak: 'avoid',
      head: [
        [
          '# / Pedido',
          'Cliente',
          'Telefone',
          'Endereço',
          'Produtos',
          'Detalhe do Endereço',
        ],
      ],
      body: tableRows,
      styles: {
        fontSize: 8.5,
        cellPadding: 2.5,
        overflow: 'linebreak',
      },
      headStyles: {
        fillColor: [219, 39, 119],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
      },
      columnStyles: {
        0: { cellWidth: colWidths[0] },
        1: { cellWidth: colWidths[1] },
        2: { cellWidth: colWidths[2] },
        3: { cellWidth: colWidths[3] },
        4: { cellWidth: colWidths[4] },
        5: { cellWidth: colWidths[5] },
      },
    });

    const lastFinalY =
      (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? cursorY;

    if (includeMapsLink) {
      let linkY = lastFinalY + 6;
      const linkHeight = 5 + wrappedUrlLines.length * 4;

      if (linkY + linkHeight > pageBottomY) {
        doc.addPage();
        linkY = pageTopY;
      }

      doc.setFontSize(8.5);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(15, 23, 42);
      doc.text(
        isSingle ? 'Link Google Maps:' : `Link Google Maps (${route.label}):`,
        14,
        linkY
      );

      const urlStartY = linkY + 4.5;
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(29, 78, 216);
      doc.text(wrappedUrlLines, 14, urlStartY);
      doc.link(14, urlStartY - 3, 265, wrappedUrlLines.length * 4 + 2, { url: routeMapsUrl });
      doc.setTextColor(0, 0, 0);

      cursorY = urlStartY + wrappedUrlLines.length * 4;
    } else {
      cursorY = lastFinalY;
    }
  });

  return { doc, pageCount: doc.getNumberOfPages() };
}
