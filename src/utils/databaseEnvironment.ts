import { DatabaseEnvironment } from '../types';

export const DATABASE_ENV_CONFIG_KEY = 'database_environment';
export const DATABASE_ENV_STORAGE_KEY = 'juju_database_environment';

/**
 * Normalizes a persisted database environment setting.
 * Defaults to `'PRODUCAO'` (fail-closed) when missing or invalid.
 */
export function normalizeDatabaseEnvironment(raw: unknown): DatabaseEnvironment {
  if (raw === 'TESTES') return 'TESTES';
  if (raw && typeof raw === 'object' && 'mode' in raw && (raw as { mode?: unknown }).mode === 'TESTES') {
    return 'TESTES';
  }
  return 'PRODUCAO';
}

export function isProductionDatabase(env: DatabaseEnvironment): boolean {
  return env === 'PRODUCAO';
}

export function isProtectedDataCardEnabled(
  env: DatabaseEnvironment,
  unlocked: boolean
): boolean {
  return env === 'TESTES' || unlocked;
}
