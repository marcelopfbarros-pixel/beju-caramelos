import { DeliveryFeeZone } from '../types';

export function normalizeNeighborhoodText(text?: string): string {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function hasBoundaryMatch(normalizedAddress: string, candidate: string): boolean {
  if (!candidate) return false;
  const regex = new RegExp(`(?:^|[\\s,\\-/.()])${escapeRegex(candidate)}(?:$|[\\s,\\-/.()])`, 'i');
  return regex.test(normalizedAddress);
}

/**
 * Matches an address / CEP against configured active delivery fee zones.
 * Priority:
 *   1. Longest matching CEP prefix (digits)
 *   2. Longest matching normalized neighborhood name in the address
 */
export function matchDeliveryFeeZone(
  address: string,
  cep: string | undefined,
  zones: DeliveryFeeZone[]
): DeliveryFeeZone | null {
  const activeZones = zones.filter(z => z.ativo);
  if (activeZones.length === 0) return null;

  const cleanCep = String(cep || '').replace(/\D/g, '');
  if (cleanCep.length >= 3) {
    const cepMatches = activeZones
      .map(zone => ({
        zone,
        prefix: String(zone.cepPrefixo || '').replace(/\D/g, ''),
      }))
      .filter(entry => entry.prefix.length >= 3 && cleanCep.startsWith(entry.prefix))
      .sort((a, b) => b.prefix.length - a.prefix.length);

    if (cepMatches.length > 0) {
      return cepMatches[0].zone;
    }
  }

  const normalizedAddr = normalizeNeighborhoodText(address);
  if (!normalizedAddr) return null;

  const bairroMatches = activeZones
    .map(zone => ({
      zone,
      key: normalizeNeighborhoodText(zone.bairroNormalizado || zone.bairro),
    }))
    .filter(entry => entry.key.length >= 2 && hasBoundaryMatch(normalizedAddr, entry.key))
    .sort((a, b) => b.key.length - a.key.length);

  return bairroMatches.length > 0 ? bairroMatches[0].zone : null;
}
