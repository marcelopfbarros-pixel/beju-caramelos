import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ExternalLink,
  Eye,
  FileDown,
  FileSpreadsheet,
  FileText,
  Loader2,
  MapPin,
  X,
} from 'lucide-react';
import { ReportPdfPreviewFrame } from './ReportModalShell';
import type { RoteiroExcelExportParams, RoteiroPageBreakMode } from '../utils/roteiroEntregasExcel';

interface RoteiroReportPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  exportData: RoteiroExcelExportParams | null;
  routeColorsByIndex: Record<number, string>;
  pageBreakMode: RoteiroPageBreakMode;
  onPageBreakModeChange: (mode: RoteiroPageBreakMode) => void;
  includeMapsLink: boolean;
  onIncludeMapsLinkChange: (include: boolean) => void;
  onDownloadPdf: () => Promise<void>;
  onDownloadXlsx: () => Promise<void>;
}

export const RoteiroReportPreviewModal: React.FC<RoteiroReportPreviewModalProps> = ({
  isOpen,
  onClose,
  exportData,
  routeColorsByIndex,
  pageBreakMode,
  onPageBreakModeChange,
  includeMapsLink,
  onIncludeMapsLinkChange,
  onDownloadPdf,
  onDownloadXlsx,
}) => {
  const [previewMode, setPreviewMode] = useState<'PDF' | 'TABLE'>('PDF');
  const [activeSheetFilter, setActiveSheetFilter] = useState<'ALL' | number>('ALL');
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null);
  const [pdfPageCount, setPdfPageCount] = useState<number>(1);
  const [isBuildingPdf, setIsBuildingPdf] = useState<boolean>(false);
  const [isDownloading, setIsDownloading] = useState<'PDF' | 'XLSX' | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setActiveSheetFilter('ALL');
  }, [isOpen, pageBreakMode]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isDownloading) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isDownloading, onClose]);

  useEffect(() => {
    if (!isOpen || !exportData || exportData.routes.length === 0) {
      setPdfPreviewUrl(null);
      setPdfPageCount(1);
      setIsBuildingPdf(false);
      return;
    }

    let cancelled = false;
    let createdUrl: string | null = null;
    setIsBuildingPdf(true);

    (async () => {
      try {
        const { buildRoteiroEntregasPdfDoc } = await import('../utils/roteiroEntregasPdf');
        if (cancelled) return;
        const { doc, pageCount } = buildRoteiroEntregasPdfDoc({
          ...exportData,
          pageBreakMode,
          includeMapsLink,
        });
        if (cancelled) return;
        const blob = doc.output('blob');
        createdUrl = URL.createObjectURL(blob);
        setPdfPreviewUrl(createdUrl);
        setPdfPageCount(pageCount);
      } catch (err) {
        console.error('Erro ao gerar pré-visualização do PDF de entregas:', err);
        if (!cancelled) {
          setPdfPreviewUrl(null);
        }
      } finally {
        if (!cancelled) {
          setIsBuildingPdf(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [isOpen, exportData, pageBreakMode, includeMapsLink]);

  const totalStops = useMemo(
    () => (exportData ? exportData.routes.reduce((s, r) => s + r.stops.length, 0) : 0),
    [exportData]
  );

  const displayedRoutes = useMemo(() => {
    if (!exportData) return [];
    if (pageBreakMode !== 'ONE_PER_PAGE' || activeSheetFilter === 'ALL') {
      return exportData.routes;
    }
    const found = exportData.routes.find(r => r.routeIndex === activeSheetFilter);
    return found ? [found] : exportData.routes;
  }, [exportData, pageBreakMode, activeSheetFilter]);

  if (!isOpen || !exportData) return null;

  const isMultiRoute = exportData.routes.length > 1;
  const excelSheetsCount = pageBreakMode === 'ONE_PER_PAGE' && isMultiRoute ? exportData.routes.length : 1;

  const tablePreviewContent = (
    <div className="bg-white border border-slate-300 rounded-xl shadow-xs overflow-hidden min-w-0 max-w-full">
      {/* Document Banner */}
      <div className="px-3.5 sm:px-4 py-3 border-b-2 border-rose-300 bg-gradient-to-r from-rose-50 via-white to-amber-50 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src="/logo.jpg"
            alt="Beju Caramelos"
            className="w-9 h-9 rounded-full object-cover border-2 border-rose-300 shrink-0"
          />
          <div className="min-w-0">
            <div className="text-xs sm:text-sm font-extrabold text-slate-900 truncate">
              {exportData.title}
            </div>
            <div className="text-[11px] text-slate-700 truncate">{exportData.originSubtitle}</div>
            <div className="text-[10px] font-mono text-slate-500 truncate">
              {exportData.metaSubtitle}
            </div>
          </div>
        </div>
        <span className="text-[10px] font-mono font-bold px-2 py-1 rounded-lg bg-white border border-slate-200 text-slate-700 shrink-0">
          PDF: {pdfPageCount} pág. • Excel: {excelSheetsCount === 1 ? '1 aba (Romaneio)' : `${excelSheetsCount} abas`}
        </span>
      </div>

      {/* Excel Sheet Filter Bar when 1 route per page/sheet */}
      {pageBreakMode === 'ONE_PER_PAGE' && isMultiRoute && (
        <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] font-mono font-bold uppercase text-slate-500 mr-1">
            Abas Excel:
          </span>
          <button
            type="button"
            onClick={() => setActiveSheetFilter('ALL')}
            className={`px-2 py-0.5 rounded-md text-[11px] font-bold border transition-colors cursor-pointer ${
              activeSheetFilter === 'ALL'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
            }`}
          >
            Todas ({exportData.routes.length})
          </button>
          {exportData.routes.map(route => (
            <button
              key={route.routeIndex}
              type="button"
              onClick={() => setActiveSheetFilter(route.routeIndex)}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold border transition-colors cursor-pointer ${
                activeSheetFilter === route.routeIndex
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
              }`}
            >
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: routeColorsByIndex[route.routeIndex] || '#db2777' }}
              />
              <span>Aba: {route.label}</span>
            </button>
          ))}
        </div>
      )}

      {/* Routes Tables */}
      <div className="p-3 sm:p-4 space-y-4">
        {displayedRoutes.map((route, rIdx) => (
          <React.Fragment key={route.routeIndex}>
            {rIdx > 0 && pageBreakMode === 'ONE_PER_PAGE' && activeSheetFilter === 'ALL' && (
              <div className="flex items-center gap-2 py-1" aria-hidden="true">
                <div className="flex-1 border-t-2 border-dashed border-rose-300" />
                <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-rose-700 bg-rose-50 px-2.5 py-0.5 rounded-full border border-rose-200 shrink-0">
                  Quebra de página (Nova página no PDF / Nova aba no Excel)
                </span>
                <div className="flex-1 border-t-2 border-dashed border-rose-300" />
              </div>
            )}

            <div className="space-y-2 min-w-0 max-w-full">
              {isMultiRoute && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: routeColorsByIndex[route.routeIndex] || '#db2777' }}
                    />
                    <span className="text-xs font-bold text-slate-900 truncate">
                      {route.label} ({route.stops.length} entregas)
                    </span>
                  </div>
                  {route.totalDistanceKm > 0 && (
                    <span className="text-[10.5px] font-mono font-semibold text-slate-600 shrink-0">
                      ~{route.totalDistanceKm} km • ~{route.totalDurationMin} min ida/volta
                    </span>
                  )}
                </div>
              )}

              <div className="overflow-x-auto max-w-full rounded-lg border border-slate-200">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead>
                    <tr className="bg-[#db2777] text-white">
                      <th className="px-2.5 py-2 font-bold whitespace-nowrap"># / Pedido</th>
                      <th className="px-2.5 py-2 font-bold whitespace-nowrap">Cliente</th>
                      <th className="px-2.5 py-2 font-bold whitespace-nowrap">Telefone</th>
                      <th className="px-2.5 py-2 font-bold min-w-[180px]">Endereço</th>
                      <th className="px-2.5 py-2 font-bold min-w-[160px]">Produtos</th>
                      <th className="px-2.5 py-2 font-bold min-w-[130px]">Detalhe do Endereço</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {route.stops.map(stop => (
                      <tr key={`${route.routeIndex}-${stop.stopIndex}-${stop.numeroPedido}`} className="odd:bg-white even:bg-slate-50/70 align-top">
                        <td className="px-2.5 py-2 font-mono font-bold text-slate-900 whitespace-nowrap">
                          {stop.stopIndex} ({stop.numeroPedido})
                        </td>
                        <td className="px-2.5 py-2 font-semibold text-slate-800">
                          {stop.clienteNome}
                        </td>
                        <td className="px-2.5 py-2 font-mono text-slate-700 whitespace-nowrap">
                          {stop.clienteTelefone}
                        </td>
                        <td className="px-2.5 py-2 text-slate-700">{stop.enderecoEntrega || '-'}</td>
                        <td className="px-2.5 py-2 text-slate-700">{stop.produtosSummary}</td>
                        <td className="px-2.5 py-2 text-slate-600">{stop.detalheEntrega}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {includeMapsLink && (
                <div className="px-3 py-2 rounded-lg bg-blue-50/70 border border-blue-200 text-[11px] flex flex-wrap items-start gap-1.5 min-w-0">
                  <span className="font-bold text-slate-900 shrink-0">
                    {exportData.routes.length === 1
                      ? 'Link Google Maps:'
                      : `Link Google Maps (${route.label}):`}
                  </span>
                  <a
                    href={route.mapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-blue-700 hover:underline break-all min-w-0"
                  >
                    <span>{route.mapsUrl}</span>
                    <ExternalLink className="w-3 h-3 shrink-0" />
                  </a>
                </div>
              )}
            </div>
          </React.Fragment>
        ))}
      </div>
    </div>
  );

  return createPortal(
    <div
      onClick={() => {
        if (!isDownloading) onClose();
      }}
      className="fixed inset-0 z-[110] bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4"
    >
      <div
        onClick={e => e.stopPropagation()}
        className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-5xl min-w-0 max-h-[92dvh] lg:h-[88dvh] overflow-hidden flex flex-col"
      >
        {/* Header */}
        <div className="px-3.5 sm:px-5 py-3 border-b border-slate-200 flex items-center justify-between gap-2 bg-slate-50 shrink-0">
          <div className="min-w-0">
            <h4 className="text-xs sm:text-sm font-bold text-slate-900 flex items-center gap-2 truncate">
              <Eye className="w-4 h-4 text-brand-600 shrink-0" />
              <span className="truncate">Pré-visualização — Rota de Entregas</span>
            </h4>
            <p className="text-[11px] text-slate-500 truncate mt-0.5">
              {exportData.routes.length}{' '}
              {exportData.routes.length === 1 ? 'rota' : 'rotas'} • {totalStops}{' '}
              {totalStops === 1 ? 'entrega' : 'entregas'} • {exportData.originSubtitle}
            </p>
          </div>
          <button
            type="button"
            disabled={Boolean(isDownloading)}
            onClick={onClose}
            aria-label="Fechar pré-visualização"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200 transition-colors cursor-pointer disabled:opacity-50 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Toolbar */}
        <div className="px-3.5 sm:px-5 py-2.5 border-b border-slate-200 bg-white flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div
            className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1"
            role="tablist"
            aria-label="Modo de pré-visualização do relatório"
          >
            <button
              type="button"
              role="tab"
              aria-selected={previewMode === 'PDF'}
              onClick={() => setPreviewMode('PDF')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                previewMode === 'PDF'
                  ? 'bg-white text-rose-700 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileText className="w-3.5 h-3.5 shrink-0" />
              <span>Prévia PDF</span>
              {!isBuildingPdf && pdfPreviewUrl && (
                <span className="px-1.5 py-0.2 rounded-full bg-rose-100 text-rose-800 font-mono text-[10px]">
                  {pdfPageCount} pág.
                </span>
              )}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={previewMode === 'TABLE'}
              onClick={() => setPreviewMode('TABLE')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                previewMode === 'TABLE'
                  ? 'bg-white text-emerald-800 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
              <span>Prévia Tabela / Excel</span>
            </button>
          </div>

          <div className="flex items-center gap-2 flex-wrap max-w-full">
            <label
              title="Incluir link da rota no Google Maps no relatório"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-[11px] font-bold cursor-pointer transition-colors ${
                includeMapsLink
                  ? 'bg-blue-50 border-blue-200 text-blue-800'
                  : 'bg-slate-100 border-slate-200 text-slate-600 hover:text-slate-900'
              }`}
            >
              <input
                type="checkbox"
                checked={includeMapsLink}
                onChange={e => onIncludeMapsLinkChange(e.target.checked)}
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
              />
              <MapPin className="w-3.5 h-3.5 shrink-0" />
              <span>Link Maps</span>
            </label>

            {isMultiRoute && (
              <div className="flex items-center gap-2 flex-wrap max-w-full">
                <span className="text-[10px] font-mono font-bold uppercase text-slate-500">
                  Paginação:
                </span>
                <div
                  className="inline-flex flex-wrap rounded-xl bg-slate-100 border border-slate-200 p-0.5 max-w-full"
                  role="group"
                  aria-label="Paginação entre rotas na impressão"
                >
                  <button
                    type="button"
                    onClick={() => onPageBreakModeChange('CONTINUOUS_SPLIT')}
                    aria-pressed={pageBreakMode === 'CONTINUOUS_SPLIT'}
                    title="Impressão contínua, mesmo dividindo uma rota entre duas páginas"
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                      pageBreakMode === 'CONTINUOUS_SPLIT'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Contínua
                  </button>
                  <button
                    type="button"
                    onClick={() => onPageBreakModeChange('CONTINUOUS')}
                    aria-pressed={pageBreakMode === 'CONTINUOUS'}
                    title="Sem quebra fixa, evitando dividir uma rota entre duas páginas"
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                      pageBreakMode === 'CONTINUOUS'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Rota inteira
                  </button>
                  <button
                    type="button"
                    onClick={() => onPageBreakModeChange('ONE_PER_PAGE')}
                    aria-pressed={pageBreakMode === 'ONE_PER_PAGE'}
                    title="Inicia cada rota em uma nova página no PDF e em uma aba no Excel"
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                      pageBreakMode === 'ONE_PER_PAGE'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    1 rota / página
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-4 bg-slate-100/70">
          {previewMode === 'PDF' ? (
            isBuildingPdf || !pdfPreviewUrl ? (
              <div className="h-full min-h-[260px] flex flex-col items-center justify-center gap-2 text-xs text-slate-600">
                <Loader2 className="w-5 h-5 animate-spin text-brand-600" />
                <span>Gerando pré-visualização do PDF...</span>
              </div>
            ) : (
              <ReportPdfPreviewFrame
                pdfUrl={pdfPreviewUrl}
                iframeTitle="Pré-visualização do Relatório Rota de Entregas (PDF)"
                fallbackContent={tablePreviewContent}
              />
            )
          ) : (
            tablePreviewContent
          )}
        </div>

        {/* Footer */}
        <div className="px-3.5 sm:px-5 py-3 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <span className="text-[11px] font-mono text-slate-500">
            PDF: {pdfPageCount || 1} pág. • Excel:{' '}
            {pageBreakMode === 'ONE_PER_PAGE' && isMultiRoute
              ? `${exportData.routes.length} abas`
              : '1 aba'}
          </span>
          <div className="flex flex-wrap items-center gap-2 ml-auto">
            <button
              type="button"
              disabled={Boolean(isDownloading)}
              onClick={onClose}
              className="px-3.5 py-1.5 bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-bold rounded-lg cursor-pointer disabled:opacity-50"
            >
              Fechar
            </button>
            <button
              type="button"
              disabled={Boolean(isDownloading)}
              onClick={() => {
                setIsDownloading('XLSX');
                void onDownloadXlsx().finally(() => setIsDownloading(null));
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg shadow-xs transition-colors cursor-pointer disabled:opacity-50"
            >
              {isDownloading === 'XLSX' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileSpreadsheet className="w-3.5 h-3.5" />
              )}
              <span>Baixar Excel (.xlsx)</span>
            </button>
            <button
              type="button"
              disabled={Boolean(isDownloading)}
              onClick={() => {
                setIsDownloading('PDF');
                void onDownloadPdf().finally(() => setIsDownloading(null));
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-lg shadow-xs transition-colors cursor-pointer disabled:opacity-50"
            >
              {isDownloading === 'PDF' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileDown className="w-3.5 h-3.5" />
              )}
              <span>Baixar PDF (.pdf)</span>
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
