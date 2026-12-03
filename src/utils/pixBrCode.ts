/**
 * EMVCo / Banco Central BR Code (PIX Copia e Cola) generator.
 * Pure client-side implementation following BCB PIX Manual de Padrões.
 */

function formatEmvTag(id: string, value: string): string {
  const len = String(value.length).padStart(2, '0');
  return `${id}${len}${value}`;
}

export function crc16CcittFalse(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i += 1) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc & 0x8000) !== 0 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export function sanitizeEmvAscii(text: string, maxLen: number, fallback: string): string {
  const cleaned = String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase()
    .slice(0, maxLen)
    .trim();
  return cleaned || fallback;
}

export function extractOrderTxid(numeroPedido?: string): string {
  const cleaned = String(numeroPedido || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 25);
  return cleaned || '***';
}

export function normalizePixKeyForBrCode(rawKey: string): string {
  const trimmed = String(rawKey || '').trim();
  if (!trimmed) return '';
  if (trimmed.includes('@')) return trimmed.toLowerCase();
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(trimmed)) {
    return trimmed.toLowerCase();
  }
  if (trimmed.startsWith('+')) {
    return `+${trimmed.slice(1).replace(/\D/g, '')}`;
  }
  const digitsOnly = trimmed.replace(/\D/g, '');
  if (digitsOnly.length > 0 && /^[+\d\s().\-/]+$/.test(trimmed)) {
    return digitsOnly;
  }
  return trimmed;
}

export function generatePixBrCode(params: {
  pixKey: string;
  amount?: number;
  merchantName?: string;
  merchantCity?: string;
  txid?: string;
}): string {
  const normalizedKey = normalizePixKeyForBrCode(params.pixKey);
  if (!normalizedKey) return '';

  const merchantAccount =
    formatEmvTag('00', 'br.gov.bcb.pix') +
    formatEmvTag('01', normalizedKey);

  const txid = extractOrderTxid(params.txid);
  const additionalData = formatEmvTag('05', txid);

  const merchantName = sanitizeEmvAscii(
    params.merchantName || 'BEJU CARAMELOS',
    25,
    'BEJU CARAMELOS'
  );
  const merchantCity = sanitizeEmvAscii(
    params.merchantCity || 'SALVADOR',
    15,
    'SALVADOR'
  );

  const parts: string[] = [
    formatEmvTag('00', '01'),
    formatEmvTag('26', merchantAccount),
    formatEmvTag('52', '0000'),
    formatEmvTag('53', '986'),
  ];

  if (typeof params.amount === 'number' && Number.isFinite(params.amount) && params.amount > 0) {
    parts.push(formatEmvTag('54', params.amount.toFixed(2)));
  }

  parts.push(
    formatEmvTag('58', 'BR'),
    formatEmvTag('59', merchantName),
    formatEmvTag('60', merchantCity),
    formatEmvTag('62', additionalData),
    '6304'
  );

  const withoutCrc = parts.join('');
  return `${withoutCrc}${crc16CcittFalse(withoutCrc)}`;
}
