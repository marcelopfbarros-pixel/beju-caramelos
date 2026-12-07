import * as XLSX from 'xlsx';
import { normalizePhoneForWhatsApp } from '../services/whatsappAutomationService';
import { formatPhoneBR } from './phoneFormat';

export interface ProspectColumnMapping {
  nameCol: number;
  phoneCol: number;
  headerRowIdx: number;
}

export type ProspectQualityFlag =
  | 'DUPLICADO'
  | 'JA_CLIENTE'
  | 'NAO_PF'
  | 'TELEFONE_EXTERIOR';

export interface ParsedProspectCandidate {
  rowNumber: number;
  nome: string;
  rawPhone: string;
  telefone: string;
  telefoneNormalizado: string;
  flags: ProspectQualityFlag[];
  flagReasons: string[];
  duplicateSource?: 'FILE' | 'PROSPECTS';
  duplicateRef?: string;
  existingCustomerId?: string;
  existingCustomerName?: string;
  nonIndividualReason?: string;
  detectedCountryHint?: string;
}

export interface ProspectParseResult {
  rawHeaders: string[];
  previewMatrix: string[][];
  detectedMapping: ProspectColumnMapping;
  validNew: ParsedProspectCandidate[];
  flaggedCandidates: ParsedProspectCandidate[];
  matchedExistingCustomers: ParsedProspectCandidate[];
  duplicateCandidates: ParsedProspectCandidate[];
  nonIndividualCandidates: ParsedProspectCandidate[];
  nonBrazilPhoneCandidates: ParsedProspectCandidate[];
  duplicateInFileCount: number;
  alreadyInProspectsCount: number;
  invalidRowsCount: number;
  totalDataRows: number;
}

const VALID_BR_DDDS = new Set<string>([
  '11', '12', '13', '14', '15', '16', '17', '18', '19',
  '21', '22', '24', '27', '28',
  '31', '32', '33', '34', '35', '37', '38',
  '41', '42', '43', '44', '45', '46', '47', '48', '49',
  '51', '53', '54', '55',
  '61', '62', '63', '64', '65', '66', '67', '68', '69',
  '71', '73', '74', '75', '77', '79',
  '81', '82', '83', '84', '85', '86', '87', '88', '89',
  '91', '92', '93', '94', '95', '96', '97', '98', '99',
]);

const INTL_DDI_HINTS: Array<{ prefix: string; label: string }> = [
  { prefix: '351', label: '+351 (Portugal)' },
  { prefix: '598', label: '+598 (Uruguai)' },
  { prefix: '595', label: '+595 (Paraguai)' },
  { prefix: '591', label: '+591 (Bolívia)' },
  { prefix: '593', label: '+593 (Equador)' },
  { prefix: '1', label: '+1 (EUA/Canadá)' },
  { prefix: '33', label: '+33 (França)' },
  { prefix: '34', label: '+34 (Espanha)' },
  { prefix: '39', label: '+39 (Itália)' },
  { prefix: '44', label: '+44 (Reino Unido)' },
  { prefix: '49', label: '+49 (Alemanha)' },
  { prefix: '51', label: '+51 (Peru)' },
  { prefix: '52', label: '+52 (México)' },
  { prefix: '54', label: '+54 (Argentina)' },
  { prefix: '56', label: '+56 (Chile)' },
  { prefix: '57', label: '+57 (Colômbia)' },
  { prefix: '58', label: '+58 (Venezuela)' },
  { prefix: '81', label: '+81 (Japão)' },
];

const CORPORATE_SUFFIX_REGEX =
  /\b(ltda|me|mei|eireli|epp|slu|s\/a|s\.a|cia|inc|llc|corp|holding|group|grupo)\b/i;

const COMMERCIAL_KEYWORDS = [
  'padaria', 'cafeteria', 'cafe', 'bistro', 'restaurante', 'doceria', 'confeitaria',
  'chocolateria', 'emporio', 'mercado', 'supermercado', 'mercearia', 'hortifruti',
  'loja', 'boutique', 'atacado', 'distribuidora', 'comercio', 'industria',
  'eventos', 'buffet', 'cerimonial', 'hotel', 'pousada', 'resort',
  'agencia', 'studio', 'estudio', 'clinica', 'consultorio', 'escritorio',
  'advocacia', 'contabilidade', 'imobiliaria', 'construtora', 'engenharia',
  'arquitetura', 'farmacia', 'drogaria', 'academia', 'escola', 'colegio',
  'faculdade', 'barbearia', 'salao', 'igreja', 'associacao', 'fundacao',
  'instituto', 'sindicato', 'condominio', 'prefeitura', 'secretaria',
  'cooperativa', 'central', 'atendimento', 'comercial', 'financeiro',
  'recepcao', 'sac', 'delivery', 'express', 'center', 'shopping', 'store',
  'market', 'bakery', 'coffee', 'food', 'sweets', 'cake', 'festas',
  'presentes', 'chocolates', 'doces', 'bolos', 'gourmet', 'bar', 'pub',
];

const COMMERCIAL_KEYWORD_REGEX = new RegExp(
  `\\b(${COMMERCIAL_KEYWORDS.join('|')})\\b`,
  'i'
);

function normalizeToken(value: unknown): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function detectCountryHint(digitsWithoutPrefix: string): string {
  for (const item of INTL_DDI_HINTS) {
    if (digitsWithoutPrefix.startsWith(item.prefix)) {
      return item.label;
    }
  }
  return 'DDI internacional';
}

export function analyzePhoneForProspectImport(rawPhone: string): {
  validDialable: boolean;
  isBrazilian: boolean;
  normalizedPhone: string;
  displayPhone: string;
  countryHint?: string;
} {
  const trimmed = (rawPhone || '').trim();
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 8) {
    return { validDialable: false, isBrazilian: false, normalizedPhone: '', displayPhone: trimmed };
  }

  const hasPlusPrefix = trimmed.startsWith('+');
  const has00Prefix = digits.startsWith('00') && digits.length >= 10;

  if (hasPlusPrefix || has00Prefix) {
    const cleanDigits = has00Prefix ? digits.slice(2) : digits;
    if (cleanDigits.startsWith('55') && (cleanDigits.length === 12 || cleanDigits.length === 13)) {
      const ddd = cleanDigits.slice(2, 4);
      if (VALID_BR_DDDS.has(ddd)) {
        return {
          validDialable: true,
          isBrazilian: true,
          normalizedPhone: cleanDigits,
          displayPhone: formatPhoneBR(cleanDigits) || trimmed,
        };
      }
      return {
        validDialable: true,
        isBrazilian: false,
        normalizedPhone: cleanDigits,
        displayPhone: trimmed,
        countryHint: 'DDD brasileiro inválido',
      };
    }
    return {
      validDialable: true,
      isBrazilian: false,
      normalizedPhone: cleanDigits,
      displayPhone: hasPlusPrefix ? trimmed : `+${cleanDigits}`,
      countryHint: detectCountryHint(cleanDigits),
    };
  }

  // Strip single leading trunk 0 (e.g. 011999998888 -> 11999998888)
  const localCandidate =
    digits.startsWith('0') && (digits.length === 11 || digits.length === 12)
      ? digits.slice(1)
      : digits;

  // Check 55 + 10/11 digits without '+'
  if (
    localCandidate.startsWith('55') &&
    (localCandidate.length === 12 || localCandidate.length === 13)
  ) {
    const ddd = localCandidate.slice(2, 4);
    if (VALID_BR_DDDS.has(ddd)) {
      return {
        validDialable: true,
        isBrazilian: true,
        normalizedPhone: localCandidate,
        displayPhone: formatPhoneBR(localCandidate) || trimmed,
      };
    }
    return {
      validDialable: true,
      isBrazilian: false,
      normalizedPhone: localCandidate,
      displayPhone: trimmed,
      countryHint: 'DDD brasileiro inválido',
    };
  }

  // Check local 10 or 11 Brazilian digits
  if (localCandidate.length === 10 || localCandidate.length === 11) {
    const ddd = localCandidate.slice(0, 2);
    if (VALID_BR_DDDS.has(ddd) && !digits.startsWith('0800') && !digits.startsWith('0300')) {
      const normalized = `55${localCandidate}`;
      return {
        validDialable: true,
        isBrazilian: true,
        normalizedPhone: normalized,
        displayPhone: formatPhoneBR(normalized) || trimmed,
      };
    }
    return {
      validDialable: true,
      isBrazilian: false,
      normalizedPhone: digits,
      displayPhone: trimmed,
      countryHint: 'DDD/formato fora do padrão brasileiro',
    };
  }

  // Fallback for 8-9 digit numbers or >=12 non-55 numbers
  const fallbackNorm = normalizePhoneForWhatsApp(trimmed);
  return {
    validDialable: true,
    isBrazilian: false,
    normalizedPhone: fallbackNorm || digits,
    displayPhone: trimmed,
    countryHint: digits.length >= 12 ? detectCountryHint(digits) : 'Sem DDD / fora do padrão BR',
  };
}

export function detectNonIndividualName(rawName: string): {
  isNonIndividual: boolean;
  reason?: string;
} {
  const trimmed = (rawName || '').trim();
  if (!trimmed) return { isNonIndividual: false };

  if (/\b\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\b/.test(trimmed)) {
    return { isNonIndividual: true, reason: 'Contém CNPJ' };
  }
  if (/@[a-z0-9_.]{2,}/i.test(trimmed) || /\b(www\.|\.com\b|\.com\.br\b)/i.test(trimmed)) {
    return { isNonIndividual: true, reason: 'Perfil/domínio comercial' };
  }

  const normalized = normalizeToken(trimmed);
  const suffixMatch = CORPORATE_SUFFIX_REGEX.exec(normalized);
  if (suffixMatch) {
    return { isNonIndividual: true, reason: `Razão social (${suffixMatch[1].toUpperCase()})` };
  }

  const keywordMatch = COMMERCIAL_KEYWORD_REGEX.exec(normalized);
  if (keywordMatch) {
    return { isNonIndividual: true, reason: `Estabelecimento/Empresa ("${keywordMatch[1]}")` };
  }

  if (/\b&\b/.test(trimmed)) {
    return { isNonIndividual: true, reason: 'Nome comercial ("&")' };
  }

  return { isNonIndividual: false };
}

export async function readSpreadsheetMatrix(file: File): Promise<string[][]> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) return [];
  const sheet = workbook.Sheets[firstSheetName];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });
  return rows
    .map(row => (Array.isArray(row) ? row.map(cell => String(cell ?? '').trim()) : []))
    .filter(row => row.some(cell => cell.length > 0));
}

export function detectProspectColumns(matrix: string[][]): ProspectColumnMapping {
  if (matrix.length === 0) {
    return { nameCol: 0, phoneCol: 1, headerRowIdx: 0 };
  }

  const maxScanRows = Math.min(5, matrix.length);
  for (let r = 0; r < maxScanRows; r++) {
    const row = matrix[r];
    let nameCol = -1;
    let phoneCol = -1;
    row.forEach((cell, idx) => {
      const tok = normalizeToken(cell);
      if (!tok) return;
      if (
        nameCol === -1 &&
        /\b(nome|name|cliente|contato|lead|pessoa|razao)\b/.test(tok)
      ) {
        nameCol = idx;
      }
      if (
        phoneCol === -1 &&
        /\b(whatsapp|wpp|zap|telefone|tel|celular|cel|fone|phone|numero)\b/.test(tok)
      ) {
        phoneCol = idx;
      }
    });
    if (nameCol !== -1 && phoneCol !== -1 && nameCol !== phoneCol) {
      return { nameCol, phoneCol, headerRowIdx: r };
    }
  }

  const firstRow = matrix[0] || [];
  const col0Digits = String(firstRow[0] || '').replace(/\D/g, '');
  const col1Digits = String(firstRow[1] || '').replace(/\D/g, '');
  const looksHeaderless = col1Digits.length >= 8 || col0Digits.length >= 8;

  if (looksHeaderless) {
    if (col0Digits.length >= 8 && col1Digits.length < 8) {
      return { nameCol: 1, phoneCol: 0, headerRowIdx: -1 };
    }
    return { nameCol: 0, phoneCol: firstRow.length > 1 ? 1 : 0, headerRowIdx: -1 };
  }

  return {
    nameCol: 0,
    phoneCol: firstRow.length > 1 ? 1 : 0,
    headerRowIdx: 0,
  };
}

export function classifyProspectMatrix(
  matrix: string[][],
  mapping: ProspectColumnMapping,
  existingProspectPhones: Set<string> | Map<string, string>,
  existingCustomerByPhone: Map<string, { id: string; nome: string }>
): ProspectParseResult {
  const headerRow =
    mapping.headerRowIdx >= 0 && mapping.headerRowIdx < matrix.length
      ? matrix[mapping.headerRowIdx]
      : [];
  const maxCols = matrix.reduce((m, r) => Math.max(m, r.length), 0);
  const rawHeaders = Array.from({ length: Math.max(2, maxCols) }, (_, idx) => {
    const label = headerRow[idx];
    return label ? `${label} (Col ${idx + 1})` : `Coluna ${idx + 1}`;
  });

  const existingProspectNameByPhone =
    existingProspectPhones instanceof Map
      ? existingProspectPhones
      : new Map(Array.from(existingProspectPhones).map(p => [p, '']));

  const startRow = mapping.headerRowIdx >= 0 ? mapping.headerRowIdx + 1 : 0;
  const seenInFile = new Map<string, number>();

  const validNew: ParsedProspectCandidate[] = [];
  const flaggedCandidates: ParsedProspectCandidate[] = [];
  const matchedExistingCustomers: ParsedProspectCandidate[] = [];
  const duplicateCandidates: ParsedProspectCandidate[] = [];
  const nonIndividualCandidates: ParsedProspectCandidate[] = [];
  const nonBrazilPhoneCandidates: ParsedProspectCandidate[] = [];

  let duplicateInFileCount = 0;
  let alreadyInProspectsCount = 0;
  let invalidRowsCount = 0;
  let totalDataRows = 0;

  for (let i = startRow; i < matrix.length; i++) {
    const row = matrix[i] || [];
    const rawName = String(row[mapping.nameCol] ?? '').trim();
    const rawPhone = String(row[mapping.phoneCol] ?? '').trim();

    if (!rawName && !rawPhone) continue;
    totalDataRows += 1;

    const phoneAnalysis = analyzePhoneForProspectImport(rawPhone);
    if (!phoneAnalysis.validDialable || !phoneAnalysis.normalizedPhone) {
      invalidRowsCount += 1;
      continue;
    }

    const normalizedPhone = phoneAnalysis.normalizedPhone;
    const displayName = rawName || phoneAnalysis.displayPhone || normalizedPhone;
    const displayPhone = phoneAnalysis.displayPhone || rawPhone;

    const flags: ProspectQualityFlag[] = [];
    const flagReasons: string[] = [];

    let duplicateSource: 'FILE' | 'PROSPECTS' | undefined;
    let duplicateRef: string | undefined;

    if (seenInFile.has(normalizedPhone)) {
      duplicateInFileCount += 1;
      duplicateSource = 'FILE';
      duplicateRef = `Linha #${seenInFile.get(normalizedPhone)}`;
      flags.push('DUPLICADO');
      flagReasons.push(`Duplicado na planilha (${duplicateRef})`);
    } else {
      seenInFile.set(normalizedPhone, i + 1);
      if (existingProspectNameByPhone.has(normalizedPhone)) {
        alreadyInProspectsCount += 1;
        duplicateSource = 'PROSPECTS';
        const existingName = existingProspectNameByPhone.get(normalizedPhone);
        duplicateRef = existingName || 'Prospecção';
        flags.push('DUPLICADO');
        flagReasons.push(
          existingName
            ? `Já existe em Prospecção (${existingName})`
            : 'Já existe em Prospecção'
        );
      }
    }

    const matchedCustomer = existingCustomerByPhone.get(normalizedPhone);
    if (matchedCustomer) {
      flags.push('JA_CLIENTE');
      flagReasons.push(`Já é cliente (${matchedCustomer.nome})`);
    }

    const pjCheck = detectNonIndividualName(rawName);
    if (pjCheck.isNonIndividual) {
      flags.push('NAO_PF');
      flagReasons.push(pjCheck.reason || 'Não parece Pessoa Física');
    }

    if (!phoneAnalysis.isBrazilian) {
      flags.push('TELEFONE_EXTERIOR');
      flagReasons.push(
        phoneAnalysis.countryHint
          ? `Fora do Brasil: ${phoneAnalysis.countryHint}`
          : 'Telefone fora do padrão brasileiro'
      );
    }

    const candidate: ParsedProspectCandidate = {
      rowNumber: i + 1,
      nome: displayName,
      rawPhone,
      telefone: displayPhone,
      telefoneNormalizado: normalizedPhone,
      flags,
      flagReasons,
      duplicateSource,
      duplicateRef,
      existingCustomerId: matchedCustomer?.id,
      existingCustomerName: matchedCustomer?.nome,
      nonIndividualReason: pjCheck.reason,
      detectedCountryHint: phoneAnalysis.countryHint,
    };

    if (flags.length === 0) {
      validNew.push(candidate);
    } else {
      flaggedCandidates.push(candidate);
      if (flags.includes('DUPLICADO')) duplicateCandidates.push(candidate);
      if (flags.includes('JA_CLIENTE')) matchedExistingCustomers.push(candidate);
      if (flags.includes('NAO_PF')) nonIndividualCandidates.push(candidate);
      if (flags.includes('TELEFONE_EXTERIOR')) nonBrazilPhoneCandidates.push(candidate);
    }
  }

  return {
    rawHeaders,
    previewMatrix: matrix.slice(0, 15),
    detectedMapping: mapping,
    validNew,
    flaggedCandidates,
    matchedExistingCustomers,
    duplicateCandidates,
    nonIndividualCandidates,
    nonBrazilPhoneCandidates,
    duplicateInFileCount,
    alreadyInProspectsCount,
    invalidRowsCount,
    totalDataRows,
  };
}
