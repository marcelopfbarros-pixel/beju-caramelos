import { formatCep, searchCepByAddress } from './cepService';

export interface AddressSuggestion {
  id: string;
  primaryText: string;
  secondaryText: string;
  formattedAddress: string;
  cep?: string;
  source: 'google' | 'photon' | 'viacep';
  placeId?: string;
}

const SALVADOR_BIAS = { lat: -12.9777, lon: -38.5016 };
let googleMapsLoaderPromise: Promise<any> | null = null;

function getGoogleMapsApiKey(): string {
  try {
    return String(import.meta.env?.VITE_GOOGLE_MAPS_API_KEY || '').trim();
  } catch {
    return '';
  }
}

export function isGooglePlacesConfigured(): boolean {
  return Boolean(getGoogleMapsApiKey());
}

function loadGooglePlacesLibrary(): Promise<any> {
  if (typeof window === 'undefined') return Promise.resolve(null);
  const w = window as any;
  if (w.google?.maps?.places?.AutocompleteService) {
    return Promise.resolve(w.google);
  }
  const apiKey = getGoogleMapsApiKey();
  if (!apiKey) return Promise.resolve(null);

  if (!googleMapsLoaderPromise) {
    googleMapsLoaderPromise = new Promise(resolve => {
      const existingScript = document.querySelector<HTMLScriptElement>(
        'script[data-beju-gmaps-places="true"]'
      );
      if (existingScript) {
        existingScript.addEventListener('load', () => resolve((window as any).google || null), {
          once: true
        });
        existingScript.addEventListener('error', () => resolve(null), { once: true });
        return;
      }

      const script = document.createElement('script');
      script.dataset.bejuGmapsPlaces = 'true';
      script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(
        apiKey
      )}&libraries=places&language=pt-BR&region=BR`;
      script.async = true;
      script.defer = true;
      script.onload = () => resolve((window as any).google || null);
      script.onerror = () => resolve(null);
      document.head.appendChild(script);
    });
  }
  return googleMapsLoaderPromise;
}

async function fetchGooglePlacesSuggestions(query: string): Promise<AddressSuggestion[]> {
  const googleObj = await loadGooglePlacesLibrary();
  const AutocompleteService = googleObj?.maps?.places?.AutocompleteService;
  if (!AutocompleteService) return [];

  return new Promise(resolve => {
    try {
      const service = new AutocompleteService();
      service.getPlacePredictions(
        {
          input: query,
          componentRestrictions: { country: 'br' },
          types: ['address']
        },
        (predictions: any[] | null, status: string) => {
          if (status !== 'OK' || !Array.isArray(predictions)) {
            resolve([]);
            return;
          }
          resolve(
            predictions.slice(0, 6).map((p, idx) => ({
              id: `gmaps-${p.place_id || idx}`,
              primaryText: p.structured_formatting?.main_text || p.description || query,
              secondaryText: p.structured_formatting?.secondary_text || '',
              formattedAddress: p.description || '',
              source: 'google' as const,
              placeId: p.place_id
            }))
          );
        }
      );
    } catch {
      resolve([]);
    }
  });
}

function extractTypedNumber(query: string): string {
  const match = query.match(/(?:,\s*|\s+)(\d{1,5}[a-zA-Z]?)(?:\b|$)/);
  return match ? match[1].trim() : '';
}

function extractStreetQueryPart(query: string): string {
  const firstSegment = query.split(',')[0] || query;
  return firstSegment
    .replace(/\s+\d{1,5}[a-zA-Z]?\s*$/, '')
    .trim();
}

async function fetchPhotonSuggestions(
  query: string,
  typedNumber: string,
  signal?: AbortSignal
): Promise<AddressSuggestion[]> {
  try {
    const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&lat=${
      SALVADOR_BIAS.lat
    }&lon=${SALVADOR_BIAS.lon}&limit=6&lang=pt`;
    const res = await fetch(url, { signal });
    if (!res.ok) return [];
    const data = await res.json();
    const features = Array.isArray(data?.features) ? data.features : [];

    const suggestions: AddressSuggestion[] = [];
    for (let i = 0; i < features.length; i += 1) {
      const props = features[i]?.properties || {};
      const cc = String(props.countrycode || '').toUpperCase();
      if (cc && cc !== 'BR') continue;

      const streetName = String(props.street || props.name || '').trim();
      if (!streetName) continue;

      const houseNum = String(props.housenumber || typedNumber || '').trim();
      const primary = houseNum ? `${streetName}, ${houseNum}` : streetName;
      const district = String(props.district || props.suburb || props.locality || '').trim();
      const city = String(props.city || props.county || '').trim();
      const state = String(props.state || '').trim();
      const postcode = props.postcode ? formatCep(String(props.postcode)) : undefined;

      const secondaryParts = [district, city && state ? `${city} - ${state}` : city || state, postcode]
        .filter(Boolean);
      const formattedParts = [primary, district, city && state ? `${city} - ${state}` : city || state]
        .filter(Boolean);
      if (postcode) formattedParts.push(`CEP ${postcode}`);

      suggestions.push({
        id: `photon-${props.osm_id || i}-${primary}`,
        primaryText: primary,
        secondaryText: secondaryParts.join(' • '),
        formattedAddress: formattedParts.join(', '),
        cep: postcode,
        source: 'photon'
      });
    }
    return suggestions;
  } catch {
    return [];
  }
}

async function fetchViaCepSuggestions(
  query: string,
  typedNumber: string
): Promise<AddressSuggestion[]> {
  const streetPart = extractStreetQueryPart(query);
  if (streetPart.length < 3) return [];

  try {
    const hits = await searchCepByAddress('BA', 'Salvador', streetPart);
    return hits.slice(0, 6).map((hit, idx) => {
      const streetWithNum =
        hit.logradouro && typedNumber ? `${hit.logradouro}, ${typedNumber}` : hit.logradouro;
      const primary = streetWithNum || hit.bairro || hit.formattedAddress;
      const cityState =
        hit.localidade && hit.uf ? `${hit.localidade} - ${hit.uf}` : hit.localidade || '';
      const secondary = [hit.bairro, cityState, hit.cep ? `CEP ${hit.cep}` : '']
        .filter(Boolean)
        .join(' • ');
      const formatted = [streetWithNum || hit.logradouro, hit.bairro, cityState, hit.cep ? `CEP ${hit.cep}` : '']
        .filter(Boolean)
        .join(', ');

      return {
        id: `viacep-${hit.cep || idx}-${primary}`,
        primaryText: primary,
        secondaryText: secondary,
        formattedAddress: formatted || hit.formattedAddress,
        cep: hit.cep || undefined,
        source: 'viacep'
      };
    });
  } catch {
    return [];
  }
}

/**
 * Search address autocomplete suggestions.
 * Uses Google Maps Places API when VITE_GOOGLE_MAPS_API_KEY is configured,
 * and falls back seamlessly to Photon (OpenStreetMap) + ViaCEP.
 */
export async function searchAddressSuggestions(
  query: string,
  signal?: AbortSignal
): Promise<AddressSuggestion[]> {
  const trimmed = (query || '').trim();
  if (trimmed.length < 3) return [];

  if (isGooglePlacesConfigured()) {
    const googleHits = await fetchGooglePlacesSuggestions(trimmed);
    if (signal?.aborted) return [];
    if (googleHits.length > 0) return googleHits;
  }

  const typedNumber = extractTypedNumber(trimmed);
  const [photonHits, viaCepHits] = await Promise.all([
    fetchPhotonSuggestions(trimmed, typedNumber, signal),
    fetchViaCepSuggestions(trimmed, typedNumber)
  ]);

  if (signal?.aborted) return [];

  const merged: AddressSuggestion[] = [];
  const seen = new Set<string>();
  for (const item of [...viaCepHits, ...photonHits]) {
    const key = item.formattedAddress
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    merged.push(item);
    if (merged.length >= 6) break;
  }
  return merged;
}

/**
 * Resolve full formatted address & postal code when a Google Place prediction is chosen.
 */
export async function resolveAddressSuggestionDetails(
  suggestion: AddressSuggestion
): Promise<{ formattedAddress: string; cep?: string }> {
  if (suggestion.source !== 'google' || !suggestion.placeId) {
    return {
      formattedAddress: suggestion.formattedAddress,
      cep: suggestion.cep
    };
  }

  const googleObj = await loadGooglePlacesLibrary();
  const PlacesService = googleObj?.maps?.places?.PlacesService;
  if (!PlacesService) {
    return {
      formattedAddress: suggestion.formattedAddress,
      cep: suggestion.cep
    };
  }

  return new Promise(resolve => {
    try {
      const service = new PlacesService(document.createElement('div'));
      service.getDetails(
        {
          placeId: suggestion.placeId,
          fields: ['formatted_address', 'address_components']
        },
        (place: any, status: string) => {
          if (status !== 'OK' || !place) {
            resolve({ formattedAddress: suggestion.formattedAddress, cep: suggestion.cep });
            return;
          }
          const postalComp = Array.isArray(place.address_components)
            ? place.address_components.find((c: any) =>
                Array.isArray(c.types) && c.types.includes('postal_code')
              )
            : undefined;
          const cep = postalComp?.long_name ? formatCep(String(postalComp.long_name)) : undefined;
          resolve({
            formattedAddress: String(place.formatted_address || suggestion.formattedAddress),
            cep
          });
        }
      );
    } catch {
      resolve({ formattedAddress: suggestion.formattedAddress, cep: suggestion.cep });
    }
  });
}
