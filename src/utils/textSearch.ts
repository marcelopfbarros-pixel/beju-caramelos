/**
 * Normalizes text for accent-insensitive and case-insensitive search.
 * Example: "Márcia" -> "marcia", "João" -> "joao", "Açaí" -> "acai".
 */
export function normalizeSearchText(value: string | null | undefined): string {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}
