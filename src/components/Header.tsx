import React, { useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { StoreUnit, UserProfile, ProductionShift } from '../types';
import { Store, Settings, Download, ChevronDown, Check } from 'lucide-react';
import { AuthModal } from './AuthModal';
import { getSeasonalDecoration } from '../utils/seasonalDecoration';
import { canOpenSettings } from '../utils/permissions';
import { getUnitColorScheme } from '../utils/unitColors';

function isLocalHostedEnvironment(): boolean {
  if (typeof window === 'undefined') return true;
  if (window.location.protocol === 'file:') return true;
  const host = (window.location.hostname || '').toLowerCase();
  if (!host) return true;
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host === '[::1]' ||
    host.endsWith('.local')
  ) {
    return true;
  }
  if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host)) return true;
  if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(host)) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}$/.test(host)) return true;
  return false;
}

interface HeaderProps {
  units: StoreUnit[];
  activeUnitId: string;
  onSelectUnit: (unitId: string) => void;
  userProfile: UserProfile;
  users?: UserProfile[];
  onOpenSettings: () => void;
  isSupabaseOnline: boolean;
  isOperatorAuthenticated?: boolean;
  supabaseUser: any;
  onUpdateUserProfile: (profile: UserProfile) => void;
  onRegisterUser?: (user: UserProfile) => Promise<void> | void;
  onRefreshAuth: () => void;
  onLogout?: () => void;
  activeDate?: string;
  activeShift?: ProductionShift | 'TODOS';
  onChangeDate?: (date: string) => void;
  onChangeShift?: (shift: ProductionShift | 'TODOS') => void;
}

export const Header: React.FC<HeaderProps> = ({
  units,
  activeUnitId,
  onSelectUnit,
  userProfile,
  users = [],
  onOpenSettings,
  isOperatorAuthenticated = false,
  supabaseUser,
  onUpdateUserProfile,
  onRegisterUser,
  onRefreshAuth,
  onLogout
}) => {
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [now, setNow] = useState<Date>(() => new Date());
  const [isHourlyBlink, setIsHourlyBlink] = useState(false);
  const [isSpecialBlink, setIsSpecialBlink] = useState(false);
  const [isUnitMenuOpen, setIsUnitMenuOpen] = useState(false);
  const [unitMenuPos, setUnitMenuPos] = useState<{ top: number; left: number; width: number }>({
    top: 56,
    left: 8,
    width: 240,
  });
  const unitTriggerRef = useRef<HTMLButtonElement | null>(null);
  const unitMenuRef = useRef<HTMLDivElement | null>(null);
  const [showSeasonalDecoration, setShowSeasonalDecoration] = useState<boolean>(() => {
    try {
      return localStorage.getItem('juju_seasonal_decoration') !== 'false';
    } catch {
      return true;
    }
  });

  const toggleSeasonalDecoration = () => {
    setShowSeasonalDecoration(prev => {
      const next = !prev;
      try {
        localStorage.setItem('juju_seasonal_decoration', String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  useEffect(() => {
    let blinkEndTimeout: ReturnType<typeof setTimeout> | undefined;
    let nextHourTimeout: ReturnType<typeof setTimeout> | undefined;

    const triggerBlink = () => {
      setIsHourlyBlink(true);
      if (blinkEndTimeout) clearTimeout(blinkEndTimeout);
      blinkEndTimeout = setTimeout(() => setIsHourlyBlink(false), 4000);
    };

    const scheduleNextHour = () => {
      const current = new Date();
      const msUntilNextHour =
        (60 - current.getMinutes()) * 60 * 1000 -
        current.getSeconds() * 1000 -
        current.getMilliseconds();

      nextHourTimeout = setTimeout(() => {
        setNow(new Date());
        triggerBlink();
        scheduleNextHour();
      }, Math.max(msUntilNextHour, 50));
    };

    // If mounted right on the hour (:00:00 - :00:02), trigger immediately
    const initial = new Date();
    if (initial.getMinutes() === 0 && initial.getSeconds() <= 2) {
      triggerBlink();
    }
    scheduleNextHour();

    return () => {
      if (nextHourTimeout) clearTimeout(nextHourTimeout);
      if (blinkEndTimeout) clearTimeout(blinkEndTimeout);
    };
  }, []);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const handleInstallPwa = async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    setDeferredPrompt(null);
  };

  const isConnected = Boolean(supabaseUser || isOperatorAuthenticated);
  const seasonal = getSeasonalDecoration(now, userProfile?.nome);
  const activeUnits = units.filter(u => u.ativo);
  const selectedUnit = activeUnitId !== 'all' ? units.find(u => u.id === activeUnitId) : undefined;
  const selectedUnitColors = selectedUnit
    ? getUnitColorScheme(selectedUnit.id, units, selectedUnit.nome)
    : null;

  useEffect(() => {
    if (!isUnitMenuOpen) return;

    const updatePosition = () => {
      if (!unitTriggerRef.current) return;
      const rect = unitTriggerRef.current.getBoundingClientRect();
      const viewportW = window.innerWidth;
      const desiredWidth = Math.max(rect.width, 230);
      const maxWidth = Math.max(180, viewportW - 16);
      const width = Math.min(desiredWidth, maxWidth);
      const clampedLeft = Math.max(8, Math.min(rect.left, viewportW - width - 8));
      setUnitMenuPos({
        top: rect.bottom + 6,
        left: clampedLeft,
        width,
      });
    };

    updatePosition();

    const handleMouseDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        unitTriggerRef.current?.contains(target) ||
        unitMenuRef.current?.contains(target)
      ) {
        return;
      }
      setIsUnitMenuOpen(false);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsUnitMenuOpen(false);
      }
    };

    window.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', updatePosition);
    return () => {
      window.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', updatePosition);
    };
  }, [isUnitMenuOpen]);

  useEffect(() => {
    if (!seasonal.blinkEvery10Min || !showSeasonalDecoration) {
      setIsSpecialBlink(false);
      return;
    }

    let blinkOffTimeout: ReturnType<typeof setTimeout> | undefined;
    const triggerSpecialBlink = () => {
      setIsSpecialBlink(true);
      if (blinkOffTimeout) clearTimeout(blinkOffTimeout);
      blinkOffTimeout = setTimeout(() => setIsSpecialBlink(false), 10000);
    };

    triggerSpecialBlink();
    const interval = setInterval(triggerSpecialBlink, 10 * 60 * 1000);

    return () => {
      clearInterval(interval);
      if (blinkOffTimeout) clearTimeout(blinkOffTimeout);
    };
  }, [seasonal.blinkEvery10Min, seasonal.id, showSeasonalDecoration]);

  const isLocalEnv = useMemo(() => isLocalHostedEnvironment(), []);
  const envHostLabel = typeof window !== 'undefined' ? window.location.host : '';
  const appVersion = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.0.0';

  return (
    <>
    <header
      className={`h-14 md:h-16 border-b px-2.5 md:px-4 flex items-center justify-between gap-2 z-20 shrink-0 transition-colors duration-200 print:hidden ${
        selectedUnitColors ? selectedUnitColors.headerBg : 'bg-white border-[#e2e8f0]'
      }`}
    >
      {/* Brand Identity & Logo */}
      <div
        className={`flex items-center gap-2 md:gap-3 min-w-0 ${isHourlyBlink ? 'animate-hourly-blink' : ''}`}
        title={`Beju Caramelos • ${seasonal.label}`}
      >
        <img
          src="/logo.jpg"
          alt="Beju Caramelos"
          className="w-8 h-8 md:w-10 md:h-10 rounded-full object-cover shadow-sm ring-2 ring-slate-200 shrink-0"
        />
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className={`text-sm sm:text-xl font-bold tracking-tight font-sans truncate ${
                showSeasonalDecoration ? seasonal.textGradientClass : 'text-[#0f172a]'
              }`}
            >
              Beju Caramelos
            </span>
            <button
              type="button"
              onClick={toggleSeasonalDecoration}
              title={
                showSeasonalDecoration
                  ? `Decoração sazonal: ${seasonal.label} (clique para desativar)`
                  : `Ativar decoração sazonal (${seasonal.label})`
              }
              aria-label={
                showSeasonalDecoration
                  ? `Desativar decoração sazonal: ${seasonal.label}`
                  : `Ativar decoração sazonal: ${seasonal.label}`
              }
              aria-pressed={showSeasonalDecoration}
              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full border text-[10px] sm:text-xs font-semibold shadow-xs shrink-0 transition-all cursor-pointer ${
                showSeasonalDecoration
                  ? `${seasonal.badgeClass}${isSpecialBlink ? ' animate-pulse ring-2 ring-offset-1 ring-current' : ''}`
                  : 'bg-slate-100 border-slate-200 text-slate-400 opacity-60 hover:opacity-100 hover:text-slate-600'
              }`}
            >
              <span aria-hidden="true" className={showSeasonalDecoration ? '' : 'grayscale'}>
                {seasonal.icons[0]}
              </span>
              {showSeasonalDecoration && (
                <>
                  <span className="hidden lg:inline">{seasonal.label}</span>
                  <span aria-hidden="true" className="hidden sm:inline">{seasonal.icons[1]}</span>
                </>
              )}
            </button>
            {/* STAGING STAMP — remover ao fazer merge com a branch main */}
            <span
              title="Ambiente de Staging (branch feat/crm-phase-b-cloud-api — remover no merge com main)"
              aria-label="Ambiente Staging"
              className="inline-flex items-center justify-center px-1.5 sm:px-2 py-0.5 ml-0.5 sm:ml-1.5 rounded-sm border-2 border-red-600/90 outline-1 outline-offset-1 outline-red-600/50 bg-red-50/85 text-red-700 font-mono text-[9px] sm:text-[11px] font-black uppercase tracking-[0.16em] leading-none -rotate-6 shadow-2xs select-none shrink-0"
            >
              Staging
            </span>
          </div>
        </div>
      </div>

      {/* Center Controls: Environment Stamp + N-Stores Delivery Unit Selector */}
      <div className="flex items-center gap-1.5 sm:gap-2 md:gap-3 min-w-0">
        <span
          className={`inline-flex items-center gap-1 h-6 sm:h-7 px-2 rounded-full border text-[10px] sm:text-[11px] font-mono font-extrabold uppercase tracking-wider shrink-0 select-none shadow-2xs ${
            isLocalEnv
              ? 'bg-yellow-600 text-white border-yellow-700'
              : 'bg-green-600 text-white border-green-700'
          }`}
          title={
            isLocalEnv
              ? `Ambiente Local • v${appVersion} (${envHostLabel || 'localhost'})`
              : `Ambiente Deployed • v${appVersion} (${envHostLabel || 'Netlify'})`
          }
          aria-label={
            isLocalEnv
              ? `Ambiente Local v${appVersion}`
              : `Ambiente Deployed v${appVersion}`
          }
        >
          <span
            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
              isLocalEnv ? 'bg-yellow-200' : 'bg-green-200'
            }`}
            aria-hidden="true"
          />
          <span>{isLocalEnv ? 'Local' : 'Deployed'}</span>
          <span className="opacity-75 hidden sm:inline">•</span>
          <span className="opacity-85 hidden sm:inline">v{appVersion}</span>
        </span>

        {/* Dynamic N-Store Dropdown (overflow-safe) */}
        <button
          ref={unitTriggerRef}
          type="button"
          onClick={() => {
            if (activeUnits.length > 1) {
              setIsUnitMenuOpen(prev => !prev);
            }
          }}
          aria-haspopup="listbox"
          aria-expanded={isUnitMenuOpen}
          aria-label="Unidade de Entrega"
          title={
            selectedUnit
              ? `Unidade de Entrega: ${selectedUnit.nome}`
              : 'Unidade de Entrega: Todas as Unidades'
          }
          className={`flex items-center gap-1.5 md:gap-2 h-9 bg-white/95 border rounded-lg pl-2 md:pl-2.5 pr-2.5 shadow-xs transition-colors max-w-[165px] sm:max-w-[330px] md:max-w-[380px] min-w-0 ${
            activeUnits.length > 1 ? 'cursor-pointer' : 'cursor-default'
          } ${
            selectedUnitColors
              ? selectedUnitColors.triggerBorder
              : 'border-[#cbd5e1] hover:border-brand-500'
          }`}
        >
          <span
            className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 ${
              selectedUnitColors
                ? selectedUnitColors.iconChip
                : 'bg-white border border-slate-300 text-brand-600'
            }`}
            aria-hidden="true"
          >
            <Store className="w-3 h-3" />
          </span>
          <span className="hidden sm:inline text-xs leading-normal font-medium text-[#64748b] shrink-0">
            Unidade de Entrega:
          </span>
          <span className="text-[11px] md:text-xs leading-normal font-semibold text-[#0f172a] truncate min-w-0 flex-1 text-left">
            {selectedUnit ? selectedUnit.nome : 'Todas as Unidades'}
          </span>
          {activeUnits.length > 1 && (
            <ChevronDown
              className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform ${
                isUnitMenuOpen ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          )}
        </button>
      </div>

      {/* User Profile & Auth Trigger */}
      <div className="flex items-center gap-1.5 md:gap-2 shrink-0">
        {deferredPrompt && (
          <button
            type="button"
            onClick={handleInstallPwa}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-brand-600 hover:bg-brand-700 text-white text-[11px] font-bold shadow-xs transition-colors cursor-pointer"
            title="Instalar aplicativo na tela inicial"
            aria-label="Instalar aplicativo na tela inicial"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Instalar App</span>
          </button>
        )}

        <button
          onClick={() => setShowAuthModal(true)}
          className={`flex items-center gap-2.5 p-1.5 pr-2 rounded-lg border border-transparent transition-all text-left ${
            selectedUnitColors
              ? 'hover:bg-white/60 hover:border-white/80'
              : 'hover:bg-slate-50 hover:border-slate-200'
          }`}
          title="Login / Logout do Usuário (E-mail e Senha)"
        >
          <img
            src={userProfile.avatarUrl || '/logo.jpg'}
            alt={userProfile.nome}
            className="w-8 h-8 rounded-full object-cover ring-2 ring-brand-500/20"
          />
          <div className="hidden sm:block">
            <div className="flex items-center gap-1">
              <span className="text-xs font-semibold text-[#0f172a]">{userProfile.nome}</span>
            </div>
            <span className="text-[10px] text-[#64748b] font-mono">
              {isConnected ? `${userProfile.role} • Logado` : userProfile.role}
            </span>
          </div>
        </button>

        {canOpenSettings(userProfile.role, userProfile.telasPermitidas) && (
          <button
            type="button"
            onClick={onOpenSettings}
            className={`hidden md:inline-flex p-2 rounded-lg text-slate-500 hover:text-slate-900 transition-colors ${
              selectedUnitColors ? 'hover:bg-white/60' : 'hover:bg-slate-100'
            }`}
            title="Abrir Configurações do Sistema"
            aria-label="Abrir Configurações do Sistema"
          >
            <Settings className="w-4 h-4" />
          </button>
        )}
      </div>
    </header>

    {isUnitMenuOpen &&
      typeof document !== 'undefined' &&
      createPortal(
        <div
          ref={unitMenuRef}
          role="listbox"
          aria-label="Selecionar Unidade de Entrega"
          style={{
            top: unitMenuPos.top,
            left: unitMenuPos.left,
            width: unitMenuPos.width,
          }}
          className="fixed z-[65] bg-white border border-slate-200 rounded-xl shadow-xl p-1.5 space-y-0.5 text-xs"
        >
          {activeUnits.length > 1 && (
            <button
              type="button"
              role="option"
              aria-selected={activeUnitId === 'all'}
              onClick={() => {
                onSelectUnit('all');
                setIsUnitMenuOpen(false);
              }}
              className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-left transition-colors cursor-pointer ${
                activeUnitId === 'all'
                  ? 'bg-slate-100 text-slate-900 font-bold'
                  : 'text-slate-700 hover:bg-slate-50 font-medium'
              }`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <span
                  className="w-5 h-5 rounded-md bg-white border border-slate-300 text-slate-600 flex items-center justify-center shrink-0"
                  aria-hidden="true"
                >
                  <Store className="w-3 h-3" />
                </span>
                <span className="truncate">Todas as Unidades</span>
              </span>
              {activeUnitId === 'all' && <Check className="w-3.5 h-3.5 text-slate-700 shrink-0" />}
            </button>
          )}
          {activeUnits.map(u => {
            const scheme = getUnitColorScheme(u.id, units, u.nome);
            const isSelected = activeUnitId === u.id;
            return (
              <button
                key={u.id}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => {
                  onSelectUnit(u.id);
                  setIsUnitMenuOpen(false);
                }}
                className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-left transition-colors cursor-pointer ${
                  isSelected
                    ? scheme.optionActive
                    : 'text-slate-700 hover:bg-slate-50 font-medium'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <span
                    className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 ${scheme.iconChip}`}
                    aria-hidden="true"
                  >
                    <Store className="w-3 h-3" />
                  </span>
                  <span className="truncate">{u.nome}</span>
                </span>
                {isSelected && <Check className="w-3.5 h-3.5 text-slate-800 shrink-0" />}
              </button>
            );
          })}
        </div>,
        document.body
      )}

    {/* Auth Modal */}
    <AuthModal
      isOpen={showAuthModal}
      onClose={() => setShowAuthModal(false)}
      currentUser={userProfile}
      users={users}
      onUpdateUserProfile={onUpdateUserProfile}
      onRegisterUser={onRegisterUser}
      supabaseUser={supabaseUser}
      onSupabaseAuthChange={onRefreshAuth}
      onLogout={onLogout}
    />
    </>
  );
};
