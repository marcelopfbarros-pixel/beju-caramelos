/**
 * Progressive Brazilian WhatsApp / phone formatter.
 * Formats 10-digit landlines as `(XX) XXXX-XXXX` and 11-digit mobile numbers as `(XX) 9XXXX-XXXX`.
 * Strips an extra leading country code `55` when > 11 digits are pasted or imported.
 */
export function formatPhoneBR(value?: string): string {
  let digits = (value || '').replace(/\D/g, '');
  if (!digits) return '';

  if (digits.length > 11 && digits.startsWith('55')) {
    digits = digits.slice(2);
  }
  digits = digits.slice(0, 11);

  if (digits.length <= 2) {
    return `(${digits}`;
  }
  if (digits.length <= 6) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  }
  if (digits.length <= 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
}
