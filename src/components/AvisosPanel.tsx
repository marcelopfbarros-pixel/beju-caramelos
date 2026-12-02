import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Bell,
  Check,
  CheckCheck,
  Clock,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import {
  AvisoCategory,
  AvisoFeedItem,
  AvisoTone,
  AvisoWindow,
  formatRelativeTimeBR,
} from '../utils/avisosFeed';

interface AvisosPanelProps {
  isOpen: boolean;
  onClose: () => void;
  notices24h: AvisoFeedItem[];
  notices7d: AvisoFeedItem[];
  unreadCount: number;
  readAvisoIds?: Set<string>;
  avisosLastSeenAt?: string;
  onMarkAvisoRead?: (avisoId: string) => void;
  onMarkAllRead: () => void;
  onNavigateNotice: (item: AvisoFeedItem) => void;
}

const TONE_CARD_STYLES: Record<AvisoTone, string> = {
  rose: 'bg-gradient-to-br from-rose-50 via-white to-red-50/70 border-rose-200 hover:border-rose-300',
  amber: 'bg-gradient-to-br from-amber-50 via-white to-orange-50/70 border-amber-200 hover:border-amber-300',
  pink: 'bg-gradient-to-br from-pink-50 via-white to-rose-50/70 border-pink-200 hover:border-pink-300',
  emerald: 'bg-gradient-to-br from-emerald-50 via-white to-teal-50/70 border-emerald-200 hover:border-emerald-300',
  violet: 'bg-gradient-to-br from-violet-50 via-white to-fuchsia-50/70 border-violet-200 hover:border-violet-300',
  sky: 'bg-gradient-to-br from-sky-50 via-white to-indigo-50/70 border-sky-200 hover:border-sky-300',
};

const TONE_BADGE_STYLES: Record<AvisoTone, string> = {
  rose: 'bg-rose-100 text-rose-800 border-rose-200',
  amber: 'bg-amber-100 text-amber-800 border-amber-200',
  pink: 'bg-pink-100 text-pink-800 border-pink-200',
  emerald: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  violet: 'bg-violet-100 text-violet-800 border-violet-200',
  sky: 'bg-sky-100 text-sky-800 border-sky-200',
};

const CATEGORY_TABS: Array<{ id: AvisoCategory; label: string; emoji: string }> = [
  { id: 'TODOS', label: 'Todos', emoji: '✨' },
  { id: 'CANCELADOS', label: 'Cancelados', emoji: '😢' },
  { id: 'ATRASADOS', label: 'Atrasados', emoji: '🛵' },
  { id: 'ESTOQUE', label: 'Estoque', emoji: '🍬' },
  { id: 'ENCOMENDOES', label: 'Encomendões', emoji: '🤩' },
  { id: 'EQUIPE', label: 'Equipe', emoji: '🎉' },
];

export const AvisosPanel: React.FC<AvisosPanelProps> = ({
  isOpen,
  onClose,
  notices24h,
  notices7d,
  unreadCount,
  readAvisoIds,
  avisosLastSeenAt,
  onMarkAvisoRead,
  onMarkAllRead,
  onNavigateNotice,
}) => {
  const [windowMode, setWindowMode] = useState<AvisoWindow>('24h');
  const [category, setCategory] = useState<AvisoCategory>('TODOS');

  const activeList = windowMode === '7d' ? notices7d : notices24h;

  const categoryCounts = useMemo(() => {
    const counts: Record<AvisoCategory, number> = {
      TODOS: activeList.length,
      CANCELADOS: 0,
      ATRASADOS: 0,
      ESTOQUE: 0,
      ENCOMENDOES: 0,
      EQUIPE: 0,
    };
    activeList.forEach(item => {
      counts[item.category] += 1;
    });
    return counts;
  }, [activeList]);

  const filteredNotices = useMemo(
    () => (category === 'TODOS' ? activeList : activeList.filter(i => i.category === category)),
    [activeList, category]
  );

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[70] bg-slate-900/45 backdrop-blur-xs flex items-center sm:items-stretch justify-center sm:justify-start p-2.5 sm:p-0 print:hidden"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Mural de Avisos da Equipe"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md sm:ml-14 lg:ml-38 sm:my-3 sm:mr-3 max-h-[90dvh] sm:max-h-[calc(100dvh-1.5rem)] bg-white rounded-2xl shadow-2xl border border-pink-200 flex flex-col overflow-hidden"
      >
        {/* Playful Candy Header */}
        <div className="px-4 py-3.5 bg-gradient-to-r from-pink-500 via-rose-500 to-amber-500 text-white shrink-0">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-white/20 backdrop-blur-xs border border-white/30 flex items-center justify-center shrink-0">
                <Bell className="w-5 h-5 text-white" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <h2 className="text-sm sm:text-base font-extrabold tracking-tight truncate">
                    Mural de Avisos
                  </h2>
                  <Sparkles className="w-3.5 h-3.5 text-amber-200 shrink-0" />
                </div>
                <p className="text-[11px] text-white/90 truncate">
                  As últimas quentinhas e movimentações do ateliê!
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar Mural de Avisos"
              className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white transition-colors cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* 24h vs 7d Window Switcher */}
          <div className="mt-3 grid grid-cols-2 gap-1.5 bg-black/15 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setWindowMode('24h')}
              className={`py-1.5 px-2.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                windowMode === '24h'
                  ? 'bg-white text-rose-700 shadow-xs'
                  : 'text-white/90 hover:bg-white/10'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>Últimas 24h</span>
              <span
                className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${
                  windowMode === '24h' ? 'bg-rose-100 text-rose-800' : 'bg-white/20 text-white'
                }`}
              >
                {notices24h.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setWindowMode('7d')}
              className={`py-1.5 px-2.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                windowMode === '7d'
                  ? 'bg-white text-rose-700 shadow-xs'
                  : 'text-white/90 hover:bg-white/10'
              }`}
            >
              <span>Até 7 dias</span>
              <span
                className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${
                  windowMode === '7d' ? 'bg-rose-100 text-rose-800' : 'bg-white/20 text-white'
                }`}
              >
                {notices7d.length}
              </span>
            </button>
          </div>
        </div>

        {/* Playful Category Chips */}
        <div className="px-3.5 py-2.5 bg-pink-50/60 border-b border-pink-100 flex items-center gap-1.5 overflow-x-auto shrink-0">
          {CATEGORY_TABS.map(tab => {
            const active = category === tab.id;
            const count = categoryCounts[tab.id];
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCategory(tab.id)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold border whitespace-nowrap transition-all cursor-pointer ${
                  active
                    ? 'bg-pink-600 text-white border-pink-600 shadow-2xs'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-pink-300 hover:bg-pink-50'
                }`}
              >
                <span>{tab.emoji}</span>
                <span>{tab.label}</span>
                {count > 0 && (
                  <span
                    className={`px-1 rounded-full text-[10px] font-mono ${
                      active ? 'bg-white/25 text-white' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Feed Cards */}
        <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5 bg-[#fffafc]">
          {filteredNotices.length === 0 ? (
            <div className="bg-white border-2 border-dashed border-pink-200 rounded-2xl p-6 text-center space-y-2.5 my-4">
              <div className="text-3xl">🍬</div>
              <h3 className="text-sm font-bold text-slate-800">
                Tudo docinho e tranquilo por aqui!
              </h3>
              <p className="text-xs text-slate-500">
                {windowMode === '24h'
                  ? 'Nenhum aviso agitado nas últimas 24 horas para esse filtro.'
                  : 'Nenhum aviso encontrado nos últimos 7 dias para esse filtro.'}
              </p>
              {windowMode === '24h' && notices7d.length > notices24h.length && (
                <button
                  type="button"
                  onClick={() => {
                    setCategory('TODOS');
                    setWindowMode('7d');
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-pink-100 hover:bg-pink-200 text-pink-800 text-xs font-bold transition-colors cursor-pointer"
                >
                  <span>Espiar últimos 7 dias ({notices7d.length})</span>
                </button>
              )}
            </div>
          ) : (
            filteredNotices.map(item => {
              const isRead = Boolean(
                (readAvisoIds && readAvisoIds.has(item.id)) ||
                  (avisosLastSeenAt && item.createdAt <= avisosLastSeenAt)
              );
              return (
              <article
                key={item.id}
                className={`rounded-2xl border p-3 transition-all shadow-2xs space-y-2 ${TONE_CARD_STYLES[item.tone]} ${
                  isRead ? 'opacity-75' : ''
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-white border border-slate-200/80 shadow-2xs flex items-center justify-center text-lg shrink-0">
                    {item.emoji}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${TONE_BADGE_STYLES[item.tone]}`}
                        >
                          {item.badgeLabel}
                        </span>
                        {!isRead ? (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-pink-600 text-white">
                            Novo
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[9px] font-semibold bg-slate-100 text-slate-500">
                            Lido
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] font-mono text-slate-500">
                        {formatRelativeTimeBR(item.createdAt)}
                      </span>
                    </div>
                    <h3 className="text-xs font-extrabold text-slate-900 leading-snug">
                      {item.titulo}
                    </h3>
                    <p className="text-[11px] text-slate-700 leading-relaxed break-words">
                      {item.mensagem}
                    </p>
                  </div>
                </div>

                <div className="pt-1.5 border-t border-slate-200/60 flex items-center justify-between gap-2 text-[10px]">
                  <span className="inline-flex items-center gap-1 text-slate-500 font-medium truncate">
                    <User className="w-3 h-3 shrink-0" />
                    <span className="truncate">{item.atorNome}</span>
                  </span>
                  <div className="flex items-center gap-2.5 shrink-0">
                    {!isRead && onMarkAvisoRead && (
                      <button
                        type="button"
                        onClick={() => onMarkAvisoRead(item.id)}
                        className="inline-flex items-center gap-1 font-bold text-emerald-700 hover:text-emerald-900 hover:underline cursor-pointer"
                      >
                        <Check className="w-3 h-3" />
                        <span>Marcar lido</span>
                      </button>
                    )}
                    {item.targetScreen && (
                      <button
                        type="button"
                        onClick={() => onNavigateNotice(item)}
                        className="inline-flex items-center gap-1 font-bold text-pink-700 hover:text-pink-900 hover:underline cursor-pointer"
                      >
                        <span>Abrir</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              </article>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 bg-white border-t border-pink-100 flex items-center justify-between gap-2 text-[11px] shrink-0">
          <span className="text-slate-500 font-mono">
            {unreadCount > 0 ? `${unreadCount} novidade(s) hoje` : 'Mural em dia ✨'}
          </span>
          <div className="flex items-center gap-2">
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={onMarkAllRead}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-pink-50 hover:bg-pink-100 text-pink-700 border border-pink-200 font-bold transition-colors cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>Marcar lidos</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold transition-colors cursor-pointer"
            >
              Fechar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
