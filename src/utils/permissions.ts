import { SidebarScreenId, UserProfile } from '../types';
import { ScreenId } from '../components/Sidebar';

export type UserRole = UserProfile['role'];

export const ALL_SIDEBAR_SCREENS: ReadonlyArray<{
  id: ScreenId;
  label: string;
  mobileOnly?: boolean;
}> = [
  { id: 'pedidos', label: 'Pedidos' },
  { id: 'producao', label: 'Produção' },
  { id: 'estoque', label: 'Estoque' },
  { id: 'entregas', label: 'Entregas' },
  { id: 'clientes', label: 'Clientes' },
  { id: 'produtos', label: 'Produtos' },
  { id: 'financeiro', label: 'Financeiro' },
  { id: 'lojas', label: 'Unidades' },
  { id: 'painel', label: 'Painel (Mobile)', mobileOnly: true },
  { id: 'configuracoes', label: 'Configurações' },
];

export const VALID_SCREEN_IDS = new Set<ScreenId>(ALL_SIDEBAR_SCREENS.map(s => s.id));

const SCREEN_ACCESS: Record<UserRole, ScreenId[]> = {
  ADMIN: ['pedidos', 'producao', 'estoque', 'entregas', 'financeiro', 'clientes', 'produtos', 'lojas', 'configuracoes', 'painel'],
  GERENTE: ['pedidos', 'producao', 'estoque', 'entregas', 'financeiro', 'clientes', 'produtos', 'lojas', 'painel'],
  ATENDIMENTO: ['pedidos', 'producao', 'estoque', 'entregas', 'clientes', 'produtos', 'painel'],
  CONFEITEIRO: ['producao', 'estoque', 'produtos', 'painel'],
};

export function normalizeAllowedScreens(raw: unknown): SidebarScreenId[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const seen = new Set<SidebarScreenId>();
  const out: SidebarScreenId[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && VALID_SCREEN_IDS.has(item as ScreenId)) {
      const id = item as SidebarScreenId;
      if (!seen.has(id)) {
        seen.add(id);
        out.push(id);
      }
    }
  }
  return out;
}

export function getDefaultScreensForRole(role: UserRole): ScreenId[] {
  return [...(SCREEN_ACCESS[role] || SCREEN_ACCESS.ATENDIMENTO)];
}

export function getEffectiveAllowedScreens(
  role: UserRole,
  telasPermitidas?: ScreenId[] | null
): ScreenId[] {
  if (Array.isArray(telasPermitidas)) {
    return normalizeAllowedScreens(telasPermitidas) || [];
  }
  return getDefaultScreensForRole(role);
}

export function canAccessScreen(
  role: UserRole,
  screen: ScreenId,
  telasPermitidas?: ScreenId[] | null
): boolean {
  if (Array.isArray(telasPermitidas)) {
    return telasPermitidas.includes(screen);
  }
  return (SCREEN_ACCESS[role] || SCREEN_ACCESS.ATENDIMENTO).includes(screen);
}

export function getDefaultScreenForRole(
  role: UserRole,
  telasPermitidas?: ScreenId[] | null
): ScreenId {
  const preferred: ScreenId = role === 'CONFEITEIRO' ? 'producao' : 'pedidos';
  if (canAccessScreen(role, preferred, telasPermitidas)) return preferred;
  const firstDesktop = ALL_SIDEBAR_SCREENS.find(
    s => !s.mobileOnly && canAccessScreen(role, s.id, telasPermitidas)
  );
  if (firstDesktop) return firstDesktop.id;
  const anyAllowed = ALL_SIDEBAR_SCREENS.find(s => canAccessScreen(role, s.id, telasPermitidas));
  return anyAllowed ? anyAllowed.id : preferred;
}

export function canEditProducts(role: UserRole): boolean {
  return role === 'ADMIN';
}

export function canEditProduction(role: UserRole): boolean {
  return role === 'ADMIN' || role === 'CONFEITEIRO';
}

export function canEditStock(role: UserRole): boolean {
  return role === 'ADMIN' || role === 'GERENTE' || role === 'CONFEITEIRO';
}

export function canManageUnits(role: UserRole): boolean {
  return role === 'ADMIN';
}

export function canOpenSettings(
  role: UserRole,
  telasPermitidas?: ScreenId[] | null
): boolean {
  return canAccessScreen(role, 'configuracoes', telasPermitidas);
}

export function canViewFinancials(
  role: UserRole,
  telasPermitidas?: ScreenId[] | null
): boolean {
  if (Array.isArray(telasPermitidas)) {
    return telasPermitidas.includes('financeiro');
  }
  return role === 'ADMIN' || role === 'GERENTE';
}

export function canDisableUserConfiguracoes(
  targetUser: Pick<UserProfile, 'id' | 'email' | 'role' | 'ativo' | 'telasPermitidas'>,
  allUsers: UserProfile[]
): boolean {
  if (targetUser.role !== 'ADMIN') return true;
  if (targetUser.ativo === false) return true;
  if (!canAccessScreen(targetUser.role, 'configuracoes', targetUser.telasPermitidas)) return true;

  const targetEmail = (targetUser.email || '').trim().toLowerCase();
  return allUsers.some(u => {
    if (u.role !== 'ADMIN' || u.ativo === false) return false;
    if (!canAccessScreen(u.role, 'configuracoes', u.telasPermitidas)) return false;
    if (targetUser.id && u.id) return u.id !== targetUser.id;
    return (u.email || '').trim().toLowerCase() !== targetEmail;
  });
}

export function canEditRevenueGoals(role: UserRole): boolean {
  return role === 'ADMIN';
}

export function canAccessCrm(
  user?: Pick<UserProfile, 'role' | 'crmHabilitado'> | null
): boolean {
  if (!user) return false;
  if (user.role === 'CONFEITEIRO') return false;
  return user.crmHabilitado !== false;
}

export function canDisableUserCrm(
  targetUser: Pick<UserProfile, 'id' | 'email' | 'role' | 'ativo' | 'crmHabilitado'>,
  allUsers: UserProfile[]
): boolean {
  if (targetUser.role === 'CONFEITEIRO') return false;
  if (targetUser.role !== 'ADMIN') return true;
  if (targetUser.ativo === false || targetUser.crmHabilitado === false) return true;

  const targetEmail = (targetUser.email || '').trim().toLowerCase();
  return allUsers.some(u => {
    if (u.role !== 'ADMIN' || u.ativo === false || u.crmHabilitado === false) return false;
    if (targetUser.id && u.id) return u.id !== targetUser.id;
    return (u.email || '').trim().toLowerCase() !== targetEmail;
  });
}

export function canConfigureCrm(role: UserRole): boolean {
  return role === 'ADMIN';
}

export function canDeleteCrmRecords(role: UserRole): boolean {
  return role === 'ADMIN';
}
