import {
  BankStatementEntry,
  ReconciliationPeriodLock,
  StatementImportBatch,
} from '../types';
import { extractLocalDateYyyyMmDd } from './deliveryTimeRange';

export interface BatchCompetenceSummary {
  batch: StatementImportBatch;
  belongsToCompetencia: boolean;
  totalEntries: number;
  pendentesCount: number;
  ignoradosCount: number;
  conciliadosCount: number;
  totalBruto: number;
  hasLockedCompetencia: boolean;
  canDelete: boolean;
  blockReason: string | null;
}

/**
 * Summarizes an imported bank statement batch against the active competence,
 * all statement entries across months (since one file may span competencies),
 * and period locks, enforcing that reconciled or locked batches cannot be deleted.
 */
export function summarizeBatchForCompetence(
  batch: StatementImportBatch,
  allStatements: BankStatementEntry[],
  competencia: string,
  periodLocks: ReconciliationPeriodLock[],
  isAdmin: boolean
): BatchCompetenceSummary {
  const batchEntries = allStatements.filter(s => s.loteId === batch.id);

  const belongsToCompetencia =
    batchEntries.some(s => s.competencia === competencia) ||
    (batchEntries.length === 0 &&
      (extractLocalDateYyyyMmDd(batch.periodoInicio).slice(0, 7) === competencia ||
        extractLocalDateYyyyMmDd(batch.periodoFim).slice(0, 7) === competencia ||
        extractLocalDateYyyyMmDd(batch.createdAt).slice(0, 7) === competencia));

  let pendentesCount = 0;
  let ignoradosCount = 0;
  let conciliadosCount = 0;
  let totalBruto = 0;

  for (const entry of batchEntries) {
    totalBruto += Number(entry.valorBruto) || 0;
    const isReconciled =
      entry.status === 'CONCILIADO' ||
      entry.status === 'PARCIAL' ||
      (Array.isArray(entry.linkedOrderIds) && entry.linkedOrderIds.length > 0);
    if (isReconciled) {
      conciliadosCount += 1;
    } else if (entry.status === 'IGNORADO') {
      ignoradosCount += 1;
    } else {
      pendentesCount += 1;
    }
  }

  const closedSet = new Set(
    periodLocks.filter(p => p.status === 'FECHADO').map(p => p.competencia)
  );
  const touchedCompetencias = new Set<string>([competencia]);
  for (const entry of batchEntries) {
    if (entry.competencia) touchedCompetencias.add(entry.competencia);
  }
  let hasLockedCompetencia = false;
  for (const comp of touchedCompetencias) {
    if (closedSet.has(comp)) {
      hasLockedCompetencia = true;
      break;
    }
  }

  let blockReason: string | null = null;
  if (!isAdmin) {
    blockReason = 'Apenas ADMIN';
  } else if (hasLockedCompetencia) {
    blockReason = 'Período fechado';
  } else if (conciliadosCount > 0) {
    blockReason = 'Lote possui lançamento(s) conciliado(s)';
  }

  return {
    batch,
    belongsToCompetencia,
    totalEntries: batchEntries.length,
    pendentesCount,
    ignoradosCount,
    conciliadosCount,
    totalBruto: Number(totalBruto.toFixed(2)),
    hasLockedCompetencia,
    canDelete: blockReason === null,
    blockReason,
  };
}
