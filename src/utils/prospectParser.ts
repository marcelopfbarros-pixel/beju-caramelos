import * as XLSX from 'xlsx';
import { CrmProspect, Customer } from '../types';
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
  | 'TELEFONE_EXTERIOR'
  | 'NOME_ESTRANHO';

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
  strangeNameReason?: string;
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
  strangeNameCandidates: ParsedProspectCandidate[];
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
  'autopecas', 'oficina', 'mecanica', 'petshop', 'veterinaria', 'otica',
  'papelaria', 'livraria', 'grafica', 'transportadora', 'logistica',
  'servicos', 'solucoes', 'tecnologia', 'sistemas', 'consultoria',
  'assessoria', 'corretora', 'seguros', 'seguradora', 'laboratorio',
  'hospital', 'odonto', 'odontologia', 'estetica', 'pilates', 'crossfit',
  'lanchonete', 'pizzaria', 'hamburgueria', 'sorveteria', 'acaiteria',
  'panificadora', 'rotisserie', 'acougue', 'peixaria', 'adega', 'bebidas',
  'floricultura', 'decoracao', 'decoracoes', 'moveis', 'colchoes',
  'eletro', 'eletronica', 'informatica', 'celulares', 'assistencia',
  'lavanderia', 'costura', 'atelier', 'atelie', 'modas', 'calcados',
  'joias', 'semijoias', 'acessorios', 'cosmeticos', 'perfumaria',
  'suplementos', 'produtos', 'vendas', 'suporte', 'compras', 'marketing',
  'oficial', 'matriz', 'filial', 'unidade', 'clube', 'shop', 'team',
  'digital', 'midia', 'producoes', 'fotografia', 'turismo', 'viagens',
  'locadora', 'estacionamento', 'posto', 'motos', 'bikes', 'tintas',
  'ferragens', 'materiais', 'construcao', 'marmoraria', 'vidracaria',
  'serralheria', 'marcenaria', 'eletrica', 'hidraulica', 'dedetizadora',
  'limpeza', 'jardinagem', 'paisagismo', 'aluguel', 'locacao', 'imoveis',
  'emporium', 'brigaderia', 'brownieria', 'gelateria', 'patisserie',
  'churrascaria', 'espetaria', 'sushi', 'temakeria', 'marmitaria',
  'cantina', 'trattoria', 'osteria', 'cervejaria', 'tabacaria',
  'loterica', 'cartorio', 'despachante',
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
  const trimmed = (rawPhone || '').replace(/[\u200B-\u200F\u202A-\u202E\uFEFF]/g, '').trim();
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

  // Handle 550 + 10/11 digits (e.g. 55011999998888 -> 5511999998888)
  if (digits.startsWith('550') && (digits.length === 13 || digits.length === 14)) {
    const stripped = `55${digits.slice(3)}`;
    const ddd = stripped.slice(2, 4);
    if (VALID_BR_DDDS.has(ddd)) {
      return {
        validDialable: true,
        isBrazilian: true,
        normalizedPhone: stripped,
        displayPhone: formatPhoneBR(stripped) || trimmed,
      };
    }
  }

  // Handle carrier code 0XX + 10/11 local digits (e.g. 01511999998888 -> 5511999998888)
  if (
    digits.startsWith('0') &&
    !digits.startsWith('00') &&
    (digits.length === 13 || digits.length === 14)
  ) {
    const localAfterCarrier = digits.slice(3);
    const ddd = localAfterCarrier.slice(0, 2);
    if (VALID_BR_DDDS.has(ddd)) {
      const normalized = `55${localAfterCarrier}`;
      return {
        validDialable: true,
        isBrazilian: true,
        normalizedPhone: normalized,
        displayPhone: formatPhoneBR(normalized) || trimmed,
      };
    }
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

const GENERIC_NON_PERSON_EXACT = new Set<string>([
  'cliente', 'contato', 'lead', 'prospect', 'prospecto', 'usuario', 'user',
  'admin', 'teste', 'test', 'desconhecido', 'unknown', 'sem nome',
  'nao informado', 'n/a', 'na', 'null', 'undefined', 'none', 'nenhum',
  'novo', 'nova', 'anonimo', 'whatsapp', 'wpp', 'zap', 'telefone', 'celular',
  'numero', 'numero novo', 'novo numero', 'chip', 'oi', 'ola', 'bom dia',
  'boa tarde', 'boa noite', 'bloqueado', 'spam', 'golpe', 'nao atender',
  'ligar', 'recado', 'entrega', 'entregador', 'motoboy', 'motorista',
  'uber', 'ifood', 'rappi', 'correios', 'portaria', 'porteiro', 'zelador',
  'sindico', 'vizinho', 'vizinha', 'amigo', 'amiga', 'casa', 'trabalho',
  'servico', 'pessoal', 'banco', 'cartao', 'pix', 'boleto', 'cobranca',
  'divulgacao', 'promocao', 'oferta', 'catalogo', 'cardapio', 'pedido',
  'pedidos', 'orcamento', 'encomenda', 'encomendas', 'festa', 'casamento',
  'aniversario', 'formatura', 'evento', 'empresa', 'firma', 'negocio',
  'marca', 'perfil', 'pagina', 'canal', 'bot', 'robo', 'assistente',
  'atendente', 'outro', 'outros', 'geral', 'vip', 'ok', 'eu', 'voce',
]);

const GENERIC_NON_PERSON_PREFIX_REGEX =
  /^(cliente|contato|lead|prospect|prospecto|teste|test|whatsapp|wpp|zap|motoboy|entregador|motorista|portaria|numero|chip|novo numero|spam|bloqueado|nao atender)\b/i;

const ADDRESS_PREFIX_REGEX =
  /^(rua|av\.?|avenida|alameda|travessa|rodovia|estrada|praca|cep|apto|apartamento|bloco|lote|quadra)\b/i;

export function detectStrangePersonName(rawName: string): {
  isStrange: boolean;
  reason?: string;
} {
  const trimmed = (rawName || '').trim();
  if (!trimmed) {
    return { isStrange: true, reason: 'Nome vazio' };
  }

  // Strip a single optional leading WhatsApp push-name tilde (e.g. "~Maria Silva")
  const cleaned = trimmed.replace(/^~\s*/, '').trim();
  if (!cleaned) {
    return { isStrange: true, reason: 'Nome vazio' };
  }

  if (/\S+@\S+\.\S+/.test(cleaned)) {
    return { isStrange: true, reason: 'Contém e-mail no nome' };
  }

  if (/(?:[\u2600-\u27BF]|[\uD83C-\uDBFF][\uDC00-\uDFFF])/.test(cleaned)) {
    return { isStrange: true, reason: 'Contém emojis ou ícones' };
  }

  if (/[|~^<>{}[\]\\=_*#$%!?/]+/.test(cleaned) || /[.\-_]{2,}/.test(cleaned)) {
    return { isStrange: true, reason: 'Contém símbolos incomuns' };
  }

  const lettersOnly = cleaned.replace(/[^a-zA-ZÀ-ÿ]/g, '');
  if (lettersOnly.length === 0) {
    return { isStrange: true, reason: 'Sem letras (apenas números ou símbolos)' };
  }
  if (lettersOnly.length < 2) {
    return { isStrange: true, reason: 'Nome muito curto (1 letra)' };
  }

  if (/\d/.test(cleaned)) {
    const digitCount = cleaned.replace(/\D/g, '').length;
    if (digitCount >= 6) {
      return { isStrange: true, reason: 'Parece telefone ou código numérico' };
    }
    return { isStrange: true, reason: 'Contém números no nome' };
  }

  const normalized = normalizeToken(cleaned);
  if (ADDRESS_PREFIX_REGEX.test(normalized)) {
    return { isStrange: true, reason: 'Parece endereço, não nome' };
  }

  if (GENERIC_NON_PERSON_EXACT.has(normalized) || GENERIC_NON_PERSON_PREFIX_REGEX.test(normalized)) {
    return { isStrange: true, reason: 'Rótulo genérico/não pessoal' };
  }

  if (/([a-zA-ZÀ-ÿ])\1{2,}/i.test(lettersOnly) && !/iii/i.test(lettersOnly)) {
    return { isStrange: true, reason: 'Caracteres repetidos (parece inválido)' };
  }

  const words = normalized.split(/[^a-z]+/).filter(Boolean);
  if (words.length > 6) {
    return { isStrange: true, reason: 'Muito longo (parece frase ou observação)' };
  }
  if (words.length > 0 && words.every(w => w.length === 1)) {
    return { isStrange: true, reason: 'Apenas iniciais soltas' };
  }
  const allowedNoVowel = new Set(['srta', 'ltda', 'cnpj', 'eireli']);
  if (words.some(w => w.length >= 4 && !/[aeiouy]/.test(w) && !allowedNoVowel.has(w))) {
    return { isStrange: true, reason: 'Sequência sem vogais (parece inválido)' };
  }
  if (words.some(w => w.length >= 22)) {
    return { isStrange: true, reason: 'Palavra muito longa sem espaços' };
  }

  return { isStrange: false };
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
  const strangeNameCandidates: ParsedProspectCandidate[] = [];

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

    const strangeCheck = !pjCheck.isNonIndividual
      ? detectStrangePersonName(rawName)
      : { isStrange: false };
    if (strangeCheck.isStrange) {
      flags.push('NOME_ESTRANHO');
      flagReasons.push(strangeCheck.reason || 'Nome estranho para pessoa física');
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
      strangeNameReason: strangeCheck.reason,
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
      if (flags.includes('NOME_ESTRANHO')) strangeNameCandidates.push(candidate);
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
    strangeNameCandidates,
    duplicateInFileCount,
    alreadyInProspectsCount,
    invalidRowsCount,
    totalDataRows,
  };
}

export interface ExistingProspectQualityItem {
  prospect: CrmProspect;
  flags: ProspectQualityFlag[];
  flagReasons: string[];
  existingCustomerName?: string;
  nonIndividualReason?: string;
  strangeNameReason?: string;
  duplicateRef?: string;
  detectedCountryHint?: string;
}

export interface ExistingProspectPhoneNormalization {
  prospect: CrmProspect;
  currentTelefone: string;
  currentNormalizado: string;
  normalizedTelefone: string;
  normalizedWhatsApp: string;
}

export interface ExistingProspectQualityResult {
  totalAnalyzed: number;
  cleanCount: number;
  flagged: ExistingProspectQualityItem[];
  nonIndividual: ExistingProspectQualityItem[];
  existingCustomers: ExistingProspectQualityItem[];
  strangeNames: ExistingProspectQualityItem[];
  duplicates: ExistingProspectQualityItem[];
  nonBrazilPhones: ExistingProspectQualityItem[];
  phoneNormalizations: ExistingProspectPhoneNormalization[];
}

export function analyzeExistingProspectsQuality(
  targetProspects: CrmProspect[],
  allProspects: CrmProspect[],
  customers: Customer[]
): ExistingProspectQualityResult {
  const customerByPhone = new Map<string, { id: string; nome: string }>();
  const customerById = new Map<string, Customer>();
  for (const c of customers) {
    customerById.set(c.id, c);
    const norm = normalizePhoneForWhatsApp(c.telefone || '');
    if (norm) customerByPhone.set(norm, { id: c.id, nome: c.nome });
  }

  const targetIdSet = new Set(targetProspects.map(p => p.id));
  const otherProspectByPhone = new Map<string, CrmProspect>();
  const ownerIdByNormalizedPhone = new Map<string, string>();
  for (const p of allProspects) {
    if (p.telefoneNormalizado && !ownerIdByNormalizedPhone.has(p.telefoneNormalizado)) {
      ownerIdByNormalizedPhone.set(p.telefoneNormalizado, p.id);
    }
    if (targetIdSet.has(p.id)) continue;
    const norm = p.telefoneNormalizado || normalizePhoneForWhatsApp(p.telefone || '');
    if (norm && !otherProspectByPhone.has(norm)) {
      otherProspectByPhone.set(norm, p);
    }
  }

  const ordered = [...targetProspects].sort((a, b) => {
    const ta = new Date(a.createdAt || 0).getTime();
    const tb = new Date(b.createdAt || 0).getTime();
    return (Number.isNaN(ta) ? 0 : ta) - (Number.isNaN(tb) ? 0 : tb);
  });

  const seenInTarget = new Map<string, CrmProspect>();
  const claimedNormalizedPhones = new Set<string>();
  const flagged: ExistingProspectQualityItem[] = [];
  const nonIndividual: ExistingProspectQualityItem[] = [];
  const existingCustomers: ExistingProspectQualityItem[] = [];
  const strangeNames: ExistingProspectQualityItem[] = [];
  const duplicates: ExistingProspectQualityItem[] = [];
  const nonBrazilPhones: ExistingProspectQualityItem[] = [];
  const phoneNormalizations: ExistingProspectPhoneNormalization[] = [];

  for (const p of ordered) {
    const phoneAnalysis = analyzePhoneForProspectImport(p.telefone || p.telefoneNormalizado || '');
    const normPhone =
      (phoneAnalysis.validDialable && phoneAnalysis.normalizedPhone) ||
      p.telefoneNormalizado ||
      normalizePhoneForWhatsApp(p.telefone || '');

    if (phoneAnalysis.validDialable && phoneAnalysis.normalizedPhone) {
      const targetDisplay = phoneAnalysis.displayPhone || p.telefone.trim();
      const targetNorm = phoneAnalysis.normalizedPhone;
      const needsChange = p.telefone !== targetDisplay || p.telefoneNormalizado !== targetNorm;
      if (needsChange) {
        const ownerId = ownerIdByNormalizedPhone.get(targetNorm);
        const collisionSafe =
          targetNorm === p.telefoneNormalizado ||
          ((!ownerId || ownerId === p.id) && !claimedNormalizedPhones.has(targetNorm));
        if (collisionSafe) {
          claimedNormalizedPhones.add(targetNorm);
          phoneNormalizations.push({
            prospect: p,
            currentTelefone: p.telefone,
            currentNormalizado: p.telefoneNormalizado,
            normalizedTelefone: targetDisplay,
            normalizedWhatsApp: targetNorm,
          });
        }
      }
    }

    const flags: ProspectQualityFlag[] = [];
    const flagReasons: string[] = [];

    let duplicateRef: string | undefined;
    if (normPhone) {
      const other = otherProspectByPhone.get(normPhone);
      const prevInTarget = seenInTarget.get(normPhone);
      if (other) {
        duplicateRef = other.nome;
        flags.push('DUPLICADO');
        flagReasons.push(`Duplicado com "${other.nome}" (${other.status})`);
      } else if (prevInTarget) {
        duplicateRef = prevInTarget.nome;
        flags.push('DUPLICADO');
        flagReasons.push(`Telefone duplicado com "${prevInTarget.nome}"`);
      } else {
        seenInTarget.set(normPhone, p);
      }
    }

    const matchedCustomer =
      (p.clienteExistenteId ? customerById.get(p.clienteExistenteId) : undefined) ||
      (normPhone ? customerByPhone.get(normPhone) : undefined);
    if (matchedCustomer) {
      flags.push('JA_CLIENTE');
      flagReasons.push(`Já é cliente (${matchedCustomer.nome})`);
    }

    const pjCheck = detectNonIndividualName(p.nome);
    if (pjCheck.isNonIndividual) {
      flags.push('NAO_PF');
      flagReasons.push(pjCheck.reason || 'Não parece Pessoa Física');
    }

    const strangeCheck = !pjCheck.isNonIndividual
      ? detectStrangePersonName(p.nome)
      : { isStrange: false };
    if (strangeCheck.isStrange) {
      flags.push('NOME_ESTRANHO');
      flagReasons.push(strangeCheck.reason || 'Nome estranho para pessoa física');
    }

    let detectedCountryHint: string | undefined;
    if (!phoneAnalysis.validDialable) {
      detectedCountryHint = 'Número inválido (<8 dígitos)';
      flags.push('TELEFONE_EXTERIOR');
      flagReasons.push(detectedCountryHint);
    } else if (!phoneAnalysis.isBrazilian) {
      detectedCountryHint = phoneAnalysis.countryHint;
      flags.push('TELEFONE_EXTERIOR');
      flagReasons.push(
        phoneAnalysis.countryHint
          ? `Fora do Brasil: ${phoneAnalysis.countryHint}`
          : 'Telefone fora do padrão brasileiro'
      );
    }

    if (flags.length > 0) {
      const item: ExistingProspectQualityItem = {
        prospect: p,
        flags,
        flagReasons,
        existingCustomerName: matchedCustomer?.nome,
        nonIndividualReason: pjCheck.reason,
        strangeNameReason: strangeCheck.reason,
        duplicateRef,
        detectedCountryHint,
      };
      flagged.push(item);
      if (flags.includes('NAO_PF')) nonIndividual.push(item);
      if (flags.includes('JA_CLIENTE')) existingCustomers.push(item);
      if (flags.includes('NOME_ESTRANHO')) strangeNames.push(item);
      if (flags.includes('DUPLICADO')) duplicates.push(item);
      if (flags.includes('TELEFONE_EXTERIOR')) nonBrazilPhones.push(item);
    }
  }

  flagged.sort((a, b) => a.prospect.nome.localeCompare(b.prospect.nome, 'pt-BR', { sensitivity: 'base' }));
  phoneNormalizations.sort((a, b) =>
    a.prospect.nome.localeCompare(b.prospect.nome, 'pt-BR', { sensitivity: 'base' })
  );

  return {
    totalAnalyzed: targetProspects.length,
    cleanCount: targetProspects.length - flagged.length,
    flagged,
    nonIndividual,
    existingCustomers,
    strangeNames,
    duplicates,
    nonBrazilPhones,
    phoneNormalizations,
  };
}
