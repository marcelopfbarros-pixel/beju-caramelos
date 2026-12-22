import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { APP_VERSION } from 'virtual:app-version';
import { 
  ShoppingBag, 
  ChefHat, 
  Boxes, 
  Truck, 
  CakeSlice, 
  Building2, 
  Settings,
  Users,
  ChevronLeft,
  ChevronRight,
  Wrench,
  Receipt,
  Bell,
  Sparkles,
  Check,
  User
} from 'lucide-react';

import { UserProfile } from '../types';
import { canAccessScreen } from '../utils/permissions';
import { formatRelativeTimeBR } from '../utils/avisosFeed';

export type ScreenId = 'pedidos' | 'producao' | 'estoque' | 'entregas' | 'financeiro' | 'clientes' | 'produtos' | 'lojas' | 'configuracoes' | 'painel';

export interface SidebarAvisoPreviewItem {
  id: string;
  emoji: string;
  badgeLabel?: string;
  titulo: string;
  mensagem?: string;
  atorNome?: string;
  createdAt: string;
  severidade: 'ALERTA' | 'INFO' | 'DESTAQUE';
}

interface SidebarProps {
  currentScreen: ScreenId;
  onNavigate: (screen: ScreenId) => void;
  userRole?: UserProfile['role'];
  allowedScreens?: ScreenId[];
  confirmedOrdersCount: number;
  itemsToProduceCount: number;
  lowStockCount: number;
  pendingDeliveriesCount: number;
  pendingFinancialCount?: number;
  pendingCustomersCount: number;
  activeProductsCount?: number;
  activeUnitsCount?: number;
  selectedDeliveriesCount?: number;
  avisos24hCount?: number;
  avisosUnreadCount?: number;
  latestAvisoPreview?: { emoji: string; titulo: string } | null;
  avisosPreviewItems?: SidebarAvisoPreviewItem[];
  onMarkAvisoRead?: (avisoId: string) => void;
  onOpenAvisos?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentScreen,
  onNavigate,
  userRole = 'ADMIN',
  allowedScreens,
  confirmedOrdersCount,
  itemsToProduceCount,
  lowStockCount,
  pendingDeliveriesCount,
  pendingFinancialCount = 0,
  pendingCustomersCount,
  activeProductsCount = 0,
  activeUnitsCount = 0,
  selectedDeliveriesCount = 0,
  avisos24hCount = 0,
  avisosUnreadCount = 0,
  latestAvisoPreview = null,
  avisosPreviewItems = [],
  onMarkAvisoRead,
  onOpenAvisos
}) => {
  const [isCollapsed, setIsCollapsed] = useState<boolean>(
    () => typeof window !== 'undefined' && window.innerWidth < 1024
  );
  const [hoveredAviso, setHoveredAviso] = useState<{
    item: SidebarAvisoPreviewItem;
    top: number;
    left: number;
  } | null>(null);

  interface NavItem {
    id: ScreenId;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
    badgeColor?: string;
    mobileOnly?: boolean;
    title?: string;
  }

  const navItems: NavItem[] = ([
    {
      id: 'pedidos' as ScreenId,
      label: 'Pedidos',
      icon: ShoppingBag,
      badge: confirmedOrdersCount,
      badgeColor: 'bg-amber-100 text-amber-800 border-amber-200'
    },
    {
      id: 'producao' as ScreenId,
      label: 'Produção',
      icon: ChefHat,
      badge: itemsToProduceCount,
      badgeColor: 'bg-blue-100 text-blue-800 border-blue-200'
    },
    {
      id: 'estoque' as ScreenId,
      label: 'Estoque',
      icon: Boxes,
      badge: lowStockCount,
      badgeColor: lowStockCount > 0 ? 'bg-red-100 text-red-800 border-red-200' : 'bg-slate-100 text-slate-600 border-slate-200'
    },
    {
      id: 'entregas' as ScreenId,
      label: 'Entregas',
      icon: Truck,
      badge: pendingDeliveriesCount,
      badgeColor: 'bg-emerald-100 text-emerald-800 border-emerald-200'
    },
    {
      id: 'clientes' as ScreenId,
      label: 'Clientes',
      icon: Users,
      badge: pendingCustomersCount,
      badgeColor: 'bg-purple-100 text-purple-800 border-purple-200'
    },
    {
      id: 'produtos' as ScreenId,
      label: 'Produtos',
      icon: CakeSlice,
      badge: activeProductsCount,
      badgeColor: 'bg-pink-100 text-pink-800 border-pink-200'
    },
    {
      id: 'financeiro' as ScreenId,
      label: 'Financeiro',
      icon: Receipt,
      badge: pendingFinancialCount,
      badgeColor: pendingFinancialCount > 0 ? 'bg-rose-100 text-rose-800 border-rose-200' : 'bg-slate-100 text-slate-600 border-slate-200'
    },
    {
      id: 'lojas' as ScreenId,
      label: 'Unidades',
      icon: Building2,
      badge: activeUnitsCount,
      badgeColor: 'bg-sky-100 text-sky-800 border-sky-200'
    },
    {
      id: 'painel' as ScreenId,
      label: 'Painel',
      title: 'Indicadores & Ferramentas',
      icon: Wrench,
      badge: selectedDeliveriesCount > 0 ? selectedDeliveriesCount : undefined,
      badgeColor: 'bg-brand-100 text-brand-800 border-brand-200',
      mobileOnly: true
    },
    {
      id: 'configuracoes' as ScreenId,
      label: 'Configurações',
      icon: Settings
    }
  ] as NavItem[]).filter(item => canAccessScreen(userRole, item.id, allowedScreens));

  return (
    <div
      className={`relative shrink-0 print:hidden ${
        isCollapsed ? 'w-11 sm:w-12' : 'w-11 sm:w-12 lg:w-36'
      } h-full transition-all duration-200`}
    >
      {!isCollapsed && (
        <div
          onClick={() => setIsCollapsed(true)}
          className="lg:hidden fixed inset-0 top-14 md:top-16 bg-slate-900/25 z-30"
          aria-hidden="true"
        />
      )}
      <aside
        className={`flex ${
          isCollapsed ? 'w-11 sm:w-12' : 'w-36 shadow-2xl lg:shadow-none'
        } bg-white border-r border-[#e2e8f0] flex-col h-full overflow-hidden transition-all duration-200 absolute left-0 top-0 z-40 lg:relative`}
      >
      {/* Navigation Items */}
      <div
        className={`px-1.5 py-2 space-y-1 overflow-y-auto ${
          !isCollapsed && onOpenAvisos ? 'grow-0 shrink min-h-0' : 'flex-1 min-h-0'
        }`}
      >
        <div className={`flex items-center ${isCollapsed ? 'justify-center' : 'gap-1 px-0.5'} py-1.5`}>
          <button
            onClick={() => {
              setHoveredAviso(null);
              setIsCollapsed(!isCollapsed);
            }}
            title={isCollapsed ? 'Expandir Menu' : 'Recolher Menu'}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors"
          >
            {isCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
          {!isCollapsed && (
            <span className="text-[11px] font-mono font-semibold uppercase tracking-wider text-[#64748b]">
              MENU
            </span>
          )}
        </div>

        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = currentScreen === item.id;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onNavigate(item.id);
                if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                  setIsCollapsed(true);
                }
              }}
              title={isCollapsed ? (item.title || item.label) : undefined}
              className={`${item.mobileOnly ? 'lg:hidden ' : ''}w-full flex items-center ${
                isCollapsed ? 'justify-center px-1' : 'justify-between gap-1 px-1.5'
              } py-2.5 rounded-lg text-xs font-medium transition-all relative ${
                isActive
                  ? 'bg-brand-50 text-brand-900 border border-brand-200/80 font-semibold shadow-xs'
                  : 'text-[#475569] hover:bg-[#f8f9ff] hover:text-[#0f172a]'
              }`}
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    isActive ? 'text-brand-600' : 'text-[#64748b]'
                  }`}
                />
                {!isCollapsed && <span className="truncate">{item.label}</span>}
              </div>

              {!isCollapsed && item.badge !== undefined && (
                <span
                  className={`text-[10px] font-mono px-1.5 py-0.5 leading-none rounded-full border ${item.badgeColor} font-semibold shrink-0`}
                >
                  {item.badge}
                </span>
              )}

              {isCollapsed && item.badge !== undefined && item.badge > 0 && (
                <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-brand-600"></span>
              )}
            </button>
          );
        })}

        {/* Collapsed Avisos Button strictly below Configurações */}
        {isCollapsed && onOpenAvisos && (
          <div className="pt-2 mt-2 border-t border-dashed border-pink-200">
            <button
              type="button"
              onClick={() => {
                onOpenAvisos();
                if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                  setIsCollapsed(true);
                }
              }}
              title={
                avisos24hCount > 0
                  ? `Avisos (${avisos24hCount} nas últimas 24h)`
                  : 'Avisos — Mural da Equipe (24h / 7 dias)'
              }
              aria-label="Abrir Mural de Avisos"
              className="w-full flex items-center justify-center py-2.5 rounded-lg bg-gradient-to-br from-amber-50 via-pink-50 to-violet-50 border border-pink-200 hover:border-pink-400 text-pink-700 transition-all relative cursor-pointer"
            >
              <Bell className={`w-4 h-4 ${avisosUnreadCount > 0 ? 'text-pink-600' : 'text-pink-500'}`} />
              {(avisosUnreadCount > 0 || avisos24hCount > 0) && (
                <span
                  className={`absolute top-1 right-1 w-2 h-2 rounded-full ${
                    avisosUnreadCount > 0 ? 'bg-pink-600 animate-pulse' : 'bg-amber-500'
                  }`}
                />
              )}
            </button>
          </div>
        )}
      </div>

      {/* Expanded Fun Avisos Panel filling the second half below Configurações */}
      {!isCollapsed && onOpenAvisos && (() => {
        const previewItems: SidebarAvisoPreviewItem[] =
          avisosPreviewItems.length > 0
            ? avisosPreviewItems
            : latestAvisoPreview
            ? [
                {
                  id: 'latest-preview',
                  emoji: latestAvisoPreview.emoji,
                  titulo: latestAvisoPreview.titulo,
                  createdAt: new Date().toISOString(),
                  severidade: 'INFO',
                },
              ]
            : [];

        const openMural = () => {
          setHoveredAviso(null);
          onOpenAvisos();
          if (typeof window !== 'undefined' && window.innerWidth < 1024) {
            setIsCollapsed(true);
          }
        };

        return (
          <div className="grow shrink-0 basis-[76px] min-h-[76px] px-1.5 py-1.5 border-t border-dashed border-pink-200 flex flex-col">
            <div className="w-full flex-1 min-h-0 flex flex-col rounded-xl p-1.5 bg-gradient-to-br from-amber-50 via-pink-50 to-violet-50 border border-pink-200 hover:border-pink-300 shadow-2xs text-left transition-all overflow-hidden">
              <button
                type="button"
                onClick={openMural}
                aria-label="Abrir Mural de Avisos"
                className="flex items-center justify-between gap-1 shrink-0 w-full cursor-pointer group"
              >
                <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-pink-900 min-w-0 group-hover:text-pink-700">
                  <Bell className="w-3.5 h-3.5 text-pink-600 shrink-0" />
                  <span className="truncate">Avisos</span>
                </span>
                <span
                  className={`text-[10px] font-mono font-bold px-1.5 py-0.5 leading-none rounded-full border shrink-0 ${
                    avisosUnreadCount > 0
                      ? 'bg-pink-600 text-white border-pink-600 animate-pulse'
                      : 'bg-white text-slate-500 border-slate-200'
                  }`}
                >
                  {avisosUnreadCount}
                </span>
              </button>

              <div
                onScroll={() => setHoveredAviso(null)}
                onMouseLeave={() => setHoveredAviso(null)}
                className="flex-1 min-h-0 overflow-y-auto space-y-1.5 my-1 pr-0.5 w-full"
              >
                {previewItems.length === 0 ? (
                  <button
                    type="button"
                    onClick={openMural}
                    aria-label="Abrir Mural de Avisos"
                    className="w-full min-h-full flex flex-col items-center justify-center text-center px-1 py-2 cursor-pointer hover:bg-white/50 rounded-lg transition-colors"
                  >
                    <span className="text-lg leading-none" aria-hidden="true">
                      {avisos24hCount > 0 ? '✅' : '🍬'}
                    </span>
                    <p className="mt-1 text-[10px] font-bold leading-tight text-slate-700">
                      {avisos24hCount > 0 ? 'Tudo lido por aqui!' : 'Tudo docinho nas últimas 24h!'}
                    </p>
                    <p className="mt-0.5 text-[9px] text-slate-500">
                      {avisos24hCount > 0
                        ? `${avisos24hCount} no mural (24h)`
                        : 'Nenhum alerta urgente'}
                    </p>
                  </button>
                ) : (
                  previewItems.map(item => {
                    const sevStyle =
                      item.severidade === 'ALERTA'
                        ? 'border-rose-200/90 border-l-2 border-l-rose-500 hover:border-rose-400 hover:bg-white'
                        : item.severidade === 'DESTAQUE'
                        ? 'border-amber-200/90 border-l-2 border-l-amber-500 hover:border-amber-400 hover:bg-white'
                        : 'border-sky-200/90 border-l-2 border-l-sky-500 hover:border-sky-400 hover:bg-white';
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onMouseEnter={(e) => {
                          if (typeof window === 'undefined') return;
                          const rect = e.currentTarget.getBoundingClientRect();
                          const top = Math.min(Math.max(12, rect.top - 8), Math.max(12, window.innerHeight - 230));
                          const left = Math.min(rect.right + 10, Math.max(12, window.innerWidth - 320));
                          setHoveredAviso({ item, top, left });
                        }}
                        onMouseLeave={() => setHoveredAviso(null)}
                        onClick={(e) => {
                          e.stopPropagation();
                          setHoveredAviso(null);
                          if (onMarkAvisoRead) {
                            onMarkAvisoRead(item.id);
                          } else {
                            openMural();
                          }
                        }}
                        aria-label={`Marcar aviso como lido: ${item.titulo}`}
                        className={`w-full text-left rounded-lg bg-white/85 px-1.5 py-1.5 border ${sevStyle} shadow-2xs transition-colors cursor-pointer group/item`}
                      >
                        <p className="text-[10px] font-medium leading-tight text-slate-800 line-clamp-2 break-words">
                          {item.emoji} {item.titulo}
                        </p>
                        <div className="mt-0.5 flex items-center justify-between gap-1 text-[9px] font-mono text-slate-400">
                          <span className="truncate">{formatRelativeTimeBR(item.createdAt)}</span>
                          <span
                            className="inline-flex items-center gap-0.5 text-emerald-600 font-bold opacity-0 group-hover/item:opacity-100 transition-opacity shrink-0"
                            title="Clique para marcar como lido"
                          >
                            <Check className="w-2.5 h-2.5" />
                            <span>Lido</span>
                          </span>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>

              <button
                type="button"
                onClick={openMural}
                aria-label="Abrir Mural de Avisos"
                className="shrink-0 pt-1 border-t border-pink-200/70 w-full flex items-center justify-between text-[9px] font-mono font-bold text-pink-600 hover:text-pink-800 cursor-pointer"
              >
                <span className="inline-flex items-center gap-0.5">
                  <Sparkles className="w-2.5 h-2.5" />
                  <span>24h · até 7d</span>
                </span>
                <span>Ver →</span>
              </button>
            </div>
          </div>
        );
      })()}

      {!isCollapsed && hoveredAviso && typeof document !== 'undefined' && createPortal(
        (() => {
          const item = hoveredAviso.item;
          const borderAccent =
            item.severidade === 'ALERTA'
              ? 'border-rose-300'
              : item.severidade === 'DESTAQUE'
              ? 'border-amber-300'
              : 'border-sky-300';
          const pillAccent =
            item.severidade === 'ALERTA'
              ? 'bg-rose-100 text-rose-800 border-rose-200'
              : item.severidade === 'DESTAQUE'
              ? 'bg-amber-100 text-amber-800 border-amber-200'
              : 'bg-sky-100 text-sky-800 border-sky-200';
          const fallbackBadge =
            item.severidade === 'ALERTA'
              ? 'Alerta'
              : item.severidade === 'DESTAQUE'
              ? 'Destaque'
              : 'Aviso';

          return (
            <div
              role="tooltip"
              style={{ top: hoveredAviso.top, left: hoveredAviso.left }}
              className={`fixed z-[65] pointer-events-none w-72 sm:w-80 max-h-[calc(100dvh-24px)] overflow-y-auto rounded-2xl bg-white border-2 ${borderAccent} shadow-2xl p-3.5 space-y-2 animate-in fade-in duration-100`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${pillAccent}`}>
                  <span>{item.emoji}</span>
                  <span>{item.badgeLabel || fallbackBadge}</span>
                </span>
                <span className="text-[10px] font-mono text-slate-400">
                  {formatRelativeTimeBR(item.createdAt)}
                </span>
              </div>
              <h4 className="text-xs font-extrabold text-slate-900 leading-snug break-words">
                {item.titulo}
              </h4>
              {item.mensagem && (
                <p className="text-[11px] text-slate-700 leading-relaxed break-words whitespace-pre-wrap">
                  {item.mensagem}
                </p>
              )}
              <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2 text-[10px]">
                <span className="inline-flex items-center gap-1 text-slate-500 font-medium truncate">
                  <User className="w-3 h-3 shrink-0" />
                  <span className="truncate">{item.atorNome || 'Equipe'}</span>
                </span>
                <span className="inline-flex items-center gap-1 font-bold text-emerald-700 shrink-0">
                  <Check className="w-3 h-3" />
                  <span>Clique p/ marcar lido</span>
                </span>
              </div>
            </div>
          );
        })(),
        document.body
      )}

      {/* Bottom Footer */}
      {!isCollapsed && (
        <div className="shrink-0 px-1.5 py-2 border-t border-slate-100 text-[10px] text-slate-400 font-mono text-center truncate">
          Beju Caramelos v{APP_VERSION || '1.0.0'}
        </div>
      )}
    </aside>
    </div>
  );
};
