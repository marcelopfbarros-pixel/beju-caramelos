import { Order, StoreUnit, Customer } from '../types';
import { searchCepByAddress } from './cepService';

export interface LatLng {
  lat: number;
  lng: number;
}

export interface OptimizedStop {
  order: Order;
  stopIndex: number;
  coords: LatLng;
  distanceFromPrevKm: number;
  durationFromPrevMin: number;
  cumulativeDistanceKm: number;
  cumulativeDurationMin: number;
}

export interface OptimizedRouteResult {
  originCoords: LatLng;
  stops: OptimizedStop[];
  totalDistanceKm: number;
  totalDurationMin: number;
  usedRoadNetwork: boolean;
}

export interface OptimizedSubRoute {
  routeIndex: number;
  label: string;
  color: string;
  stops: OptimizedStop[];
  deliveryDistanceKm: number;
  deliveryDurationMin: number;
  returnDistanceKm: number;
  returnDurationMin: number;
  totalDistanceKm: number;
  totalDurationMin: number;
}

export interface OptimizedMultiRouteResult {
  originCoords: LatLng;
  routes: OptimizedSubRoute[];
  totalDistanceKm: number;
  totalDurationMin: number;
  usedRoadNetwork: boolean;
}

export const ROUTE_COLOR_PALETTE = [
  '#db2777', // Rosa
  '#2563eb', // Azul
  '#059669', // Verde
  '#d97706', // Laranja
  '#7c3aed', // Roxo
  '#0891b2', // Ciano
] as const;

export type RouteDistributionMode = 'BALANCED' | 'MAXIMIZED';

export function computeRouteSizes(
  totalStops: number,
  routeCount: number,
  maxStopsPerRoute: number,
  distributionMode: RouteDistributionMode = 'BALANCED'
): number[] {
  if (totalStops <= 0) return [];
  const k = Math.max(1, Math.min(totalStops, Math.round(routeCount || 1)));
  if (k <= 1) return [totalStops];

  if (distributionMode === 'MAXIMIZED') {
    const minPossibleCap = Math.ceil(totalStops / k);
    const cap = Math.max(
      minPossibleCap,
      Math.min(totalStops, Math.round(maxStopsPerRoute || minPossibleCap))
    );
    const sizes: number[] = [];
    let remaining = totalStops;
    for (let i = 0; i < k; i++) {
      const routesLeftAfter = k - i - 1;
      const take = Math.max(1, Math.min(cap, remaining - routesLeftAfter));
      sizes.push(take);
      remaining -= take;
    }
    return sizes;
  }

  const base = Math.floor(totalStops / k);
  const remainder = totalStops % k;
  return Array.from({ length: k }, (_, i) => base + (i < remainder ? 1 : 0));
}

export function computeBalancedRouteSizes(totalStops: number, maxStopsPerRoute: number): number[] {
  if (totalStops <= 0) return [];
  if (maxStopsPerRoute <= 0 || maxStopsPerRoute >= totalStops) return [totalStops];
  const routeCount = Math.ceil(totalStops / maxStopsPerRoute);
  return computeRouteSizes(totalStops, routeCount, maxStopsPerRoute, 'BALANCED');
}

// Known neighborhood & avenue coordinates in Salvador/BA and São Paulo/SP for instant fallback
const KNOWN_LOCATIONS: Array<{ keywords: string[]; coords: LatLng }> = [
  // Salvador - BA (Store Units & Key Neighborhoods)
  { keywords: ['waldemar falcão', 'waldemar falcao', 'horto florestal', 'horto'], coords: { lat: -12.9968, lng: -38.4939 } },
  { keywords: ['barro vermelho', 'rio vermelho'], coords: { lat: -13.0106, lng: -38.4906 } },
  { keywords: ['shopping paralela', 'luís viana', 'luis viana', 'paralela', 'trobogy'], coords: { lat: -12.9369, lng: -38.3951 } },
  { keywords: ['pituba', 'paulo vi', 'manoel dias'], coords: { lat: -12.9994, lng: -38.4581 } },
  { keywords: ['itaigara', 'acm', 'antônio carlos magalhães'], coords: { lat: -12.9912, lng: -38.4663 } },
  { keywords: ['caminho das árvores', 'caminho das arvores', 'tancredo neves', 'salvador shopping'], coords: { lat: -12.9789, lng: -38.4552 } },
  { keywords: ['barra', 'oceânica', 'oceanica', 'farol da barra'], coords: { lat: -13.0084, lng: -38.5269 } },
  { keywords: ['graça', 'graca', 'euclydes da cunha'], coords: { lat: -12.9992, lng: -38.5208 } },
  { keywords: ['ondina', 'adhemar de barros'], coords: { lat: -13.0098, lng: -38.5082 } },
  { keywords: ['vitória', 'vitoria', 'sete de setembro', 'corredor da vitória'], coords: { lat: -12.9918, lng: -38.5256 } },
  { keywords: ['canela', 'campo grande'], coords: { lat: -12.9896, lng: -38.5194 } },
  { keywords: ['federação', 'federacao', 'cardeal da silva'], coords: { lat: -12.9985, lng: -38.5051 } },
  { keywords: ['brotas', 'dom joão vi', 'dom joao vi', 'acupe'], coords: { lat: -12.9862, lng: -38.4875 } },
  { keywords: ['imbuí', 'imbui', 'jorge amado'], coords: { lat: -12.9685, lng: -38.4318 } },
  { keywords: ['stiep', 'costa azul', 'armação', 'armacao', 'jardim armação'], coords: { lat: -12.9841, lng: -38.4395 } },
  { keywords: ['boca do rio', 'corsário', 'corsario'], coords: { lat: -12.9718, lng: -38.4212 } },
  { keywords: ['patamares', 'pinto de aguiar', 'greenville'], coords: { lat: -12.9562, lng: -38.4041 } },
  { keywords: ['piatã', 'piata', 'orlando gomes'], coords: { lat: -12.9481, lng: -38.3822 } },
  { keywords: ['itapuã', 'itapua', 'dorival caymmi'], coords: { lat: -12.9388, lng: -38.3612 } },
  { keywords: ['stella maris', 'flamengo', 'pedra do sal'], coords: { lat: -12.9225, lng: -38.3324 } },
  { keywords: ['alphaville', 'alphaville 1', 'alphaville 2'], coords: { lat: -12.9432, lng: -38.4105 } },
  { keywords: ['lauro de freitas', 'vilas do atlântico', 'vilas do atlantico', 'buraquinho', 'estrada do coco'], coords: { lat: -12.8886, lng: -38.3168 } },
  { keywords: ['cabula', 'silveira martins', 'horto bela vista'], coords: { lat: -12.9614, lng: -38.4648 } },
  { keywords: ['pernambués', 'pernambues', 'bela vista'], coords: { lat: -12.9715, lng: -38.4671 } },
  { keywords: ['cidade jardim'], coords: { lat: -12.9903, lng: -38.4819 } },
  { keywords: ['pituaçu', 'pituacu'], coords: { lat: -12.9565, lng: -38.4148 } },
  { keywords: ['jardim apipema', 'apipema', 'sabino silva'], coords: { lat: -13.0052, lng: -38.5138 } },
  { keywords: ['candeal'], coords: { lat: -12.9932, lng: -38.4815 } },
  { keywords: ['garcia'], coords: { lat: -12.9918, lng: -38.5125 } },
  { keywords: ['chame-chame'], coords: { lat: -13.0029, lng: -38.5229 } },
  { keywords: ['amaralina'], coords: { lat: -13.0112, lng: -38.4712 } },
  { keywords: ['são marcos', 'sao marcos'], coords: { lat: -12.9316, lng: -38.4315 } },
  { keywords: ['undae', 'edf undae'], coords: { lat: -13.0108, lng: -38.5112 } },
  // São Paulo - SP (Fallback Mock Data)
  { keywords: ['oscar freire', 'jardins'], coords: { lat: -23.5616, lng: -46.6692 } },
  { keywords: ['bela cintra', 'consolação', 'consolacao'], coords: { lat: -23.5558, lng: -46.6615 } },
  { keywords: ['alameda lorena', 'cerqueira césar', 'cerqueira cesar'], coords: { lat: -23.5665, lng: -46.6648 } },
  { keywords: ['moema', 'ibirapuera'], coords: { lat: -23.6012, lng: -46.6654 } },
  { keywords: ['pinheiros'], coords: { lat: -23.5672, lng: -46.6938 } },
  { keywords: ['barra funda', 'marquês de são vicente', 'padeiros'], coords: { lat: -23.5254, lng: -46.6675 } }
];

const memoryGeoCache = new Map<string, LatLng>();

function getCacheKey(text: string): string {
  return text.trim().toLowerCase().replace(/\s+/g, ' ');
}

function loadCachedCoords(key: string): LatLng | null {
  if (memoryGeoCache.has(key)) return memoryGeoCache.get(key)!;
  try {
    const raw = localStorage.getItem(`beju_geo_v5_${key}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (typeof parsed.lat === 'number' && typeof parsed.lng === 'number') {
        memoryGeoCache.set(key, parsed);
        return parsed;
      }
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function saveCachedCoords(key: string, coords: LatLng): void {
  memoryGeoCache.set(key, coords);
  try {
    localStorage.setItem(`beju_geo_v5_${key}`, JSON.stringify(coords));
  } catch {
    // ignore quota errors
  }
}

function isGenericCityCentroid(lat: number, lng: number): boolean {
  const genericCentroids: LatLng[] = [
    { lat: -12.97563, lng: -38.49096 }, // BrasilAPI Salvador generic centroid
    { lat: -12.9714, lng: -38.5014 },
    { lat: -12.9822, lng: -38.4812 },
    { lat: -23.5505, lng: -46.6333 }
  ];
  return genericCentroids.some(
    c => Math.abs(lat - c.lat) < 0.0015 && Math.abs(lng - c.lng) < 0.0015
  );
}

function matchKnownLocation(address: string): LatLng | null {
  const lower = (address || '').toLowerCase();
  for (const entry of KNOWN_LOCATIONS) {
    if (entry.keywords.some(kw => lower.includes(kw))) {
      return entry.coords;
    }
  }
  return null;
}

function fetchWithTimeout(url: string, options: RequestInit = {}, timeoutMs = 3500): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(url, { ...options, signal: controller.signal }).finally(() => clearTimeout(timer));
}

function parseAddressForGeocoding(rawAddress: string): {
  embeddedCep: string;
  street: string;
  houseNumber: string;
  buildingOrFallback: string;
} {
  if (!rawAddress || !rawAddress.trim()) {
    return { embeddedCep: '', street: '', houseNumber: '', buildingOrFallback: '' };
  }

  const cepMatch = rawAddress.match(
    /(?:cep[:\s-]*(\d{2}\.?\d{3}-?\d{3}))|(?:\b(\d{2}\.\d{3}-\d{3})\b)|(?:\b(\d{5}-\d{3})\b)/i
  );
  const embeddedCep = cepMatch
    ? (cepMatch[1] || cepMatch[2] || cepMatch[3] || '').replace(/\D/g, '')
    : '';

  let normalized = rawAddress
    .replace(/\u00a0/g, ' ')
    .replace(/(?:cep[:\s-]*)?\d{2}\.?\d{3}-?\d{3}/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  // Strip descriptive prefix before a street name (e.g. "Dr. Álvaro Cruz - Rua Prof. Aristides Novis, 474")
  const prefixStreetMatch = normalized.match(
    /^[^,-]{2,45}\s*-\s*((?:rua|r\.?|av\.?|avenida|alameda|al\.?|travessa|tv\.?|largo|praça|praca|pç\.?|ladeira|estrada|rodovia)\b.+)$/i
  );
  if (prefixStreetMatch) {
    normalized = prefixStreetMatch[1].trim();
  }

  const parts = normalized
    .split(',')
    .map(p => p.trim())
    .filter(Boolean);

  const buildingOrComplementRegex =
    /^(?:edf\.?|edif[ií]cio|cond\.?|condom[ií]nio|apto?\.?|apartamento|bloco|bl\.?|torre|loja|sala|casa|lote|quadra|box|quiosque|andar)\b/i;

  const firstPart = parts[0] || '';
  const secondPart = parts[1] || '';

  if (!firstPart) {
    return { embeddedCep, street: '', houseNumber: '', buildingOrFallback: '' };
  }

  if (buildingOrComplementRegex.test(firstPart)) {
    const cleanedParts = parts
      .map(p =>
        p
          .replace(/\b(?:ap(?:to)?\.?|apartamento|torre|bloco|bl\.?|sala|loja|andar)\s*[a-z0-9º°-]*/gi, '')
          .replace(/[-–]\s*$/, '')
          .trim()
      )
      .filter(Boolean);
    return {
      embeddedCep,
      street: '',
      houseNumber: '',
      buildingOrFallback: cleanedParts.slice(0, 2).join(', '),
    };
  }

  let street = firstPart;
  let houseNumber = '';

  // Case 1: Inline number in first segment, e.g. "Rua Manoel Barreto 218" or "Rua Hilton Rodrigues nº46/1303"
  const inlineWithLabel = street.match(/\s+n[º°o]?\.?\s*(\d{1,5})(?:\/\d+|[a-zA-Z])?(?:\s+.*)?$/i);
  const inlineTrailingNum = street.match(/\s+(\d{1,5})(?:\/\d+|[a-zA-Z])?(?:\s+(?:edf\.?|edif[ií]cio|cond\.?|apto?\.?|ap\.?|mans[aã]o).*)?$/i);
  if (inlineWithLabel) {
    houseNumber = inlineWithLabel[1];
    street = street.slice(0, inlineWithLabel.index).trim();
  } else if (inlineTrailingNum) {
    houseNumber = inlineTrailingNum[1];
    street = street.slice(0, inlineTrailingNum.index).trim();
  } else if (secondPart) {
    // Case 2: Number in second segment, e.g. "Rua Waldemar Falcão, nº1449" or "Rua Anthenor Tupinambá, 136"
    const secondNumMatch = secondPart.match(/^(?:n[º°o]?\.?\s*)?(\d{1,5})(?:\b|\/|[a-zA-Z])/i);
    if (secondNumMatch) {
      houseNumber = secondNumMatch[1];
    }
  }

  street = street
    .replace(/\s*[-–]\s*(?:edf\.?|edif[ií]cio|cond\.?|apto?\.?|ap\.?).*$/i, '')
    .replace(/\s+n[º°o]?\.?\s*$/i, '')
    .trim();

  return {
    embeddedCep,
    street,
    houseNumber,
    buildingOrFallback: street,
  };
}

async function queryPhoton(query: string): Promise<LatLng | null> {
  if (!query.trim()) return null;
  try {
    const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&limit=1`;
    const res = await fetchWithTimeout(url);
    if (!res.ok) return null;
    const data = await res.json();
    const feat = data?.features?.[0];
    const coordsArr = feat?.geometry?.coordinates;
    const osmType = String(feat?.properties?.type || '').toLowerCase();
    const isGenericCityHit = osmType === 'city' || osmType === 'state' || osmType === 'country';
    if (Array.isArray(coordsArr) && coordsArr.length >= 2 && !isGenericCityHit) {
      const lng = Number(coordsArr[0]);
      const lat = Number(coordsArr[1]);
      if (!Number.isNaN(lat) && !Number.isNaN(lng) && !isGenericCityCentroid(lat, lng)) {
        return { lat, lng };
      }
    }
  } catch {
    // ignore transient geocoder error
  }
  return null;
}

async function queryBrasilApiCep(cleanCep: string): Promise<LatLng | null> {
  if (cleanCep.length !== 8) return null;
  try {
    const res = await fetchWithTimeout(`https://brasilapi.com.br/api/cep/v2/${cleanCep}`);
    if (!res.ok) return null;
    const data = await res.json();
    const lat = Number(data?.location?.coordinates?.latitude);
    const lng = Number(data?.location?.coordinates?.longitude);
    if (
      !Number.isNaN(lat) &&
      !Number.isNaN(lng) &&
      lat !== 0 &&
      lng !== 0 &&
      !isGenericCityCentroid(lat, lng)
    ) {
      return { lat, lng };
    }
  } catch {
    // ignore transient CEP lookup error
  }
  return null;
}

export async function resolveCoordinates(
  rawAddress: string,
  cep?: string,
  city = 'Salvador',
  state = 'BA'
): Promise<LatLng> {
  const cacheKey = getCacheKey(`${rawAddress}|${cep || ''}|${city}|${state}`);
  const cached = loadCachedCoords(cacheKey);
  if (cached) return cached;

  const parsed = parseAddressForGeocoding(rawAddress);

  // 1. Try Photon OpenStreetMap Geocoder (street + number, then street-only, then building)
  if (parsed.street) {
    if (parsed.houseNumber) {
      const withNumber = await queryPhoton(
        `${parsed.street} ${parsed.houseNumber}, ${city}, ${state}, Brasil`
      );
      if (withNumber) {
        saveCachedCoords(cacheKey, withNumber);
        return withNumber;
      }
    }
    const streetOnly = await queryPhoton(`${parsed.street}, ${city}, ${state}, Brasil`);
    if (streetOnly) {
      saveCachedCoords(cacheKey, streetOnly);
      return streetOnly;
    }
  } else if (parsed.buildingOrFallback) {
    const buildingHit = await queryPhoton(
      `${parsed.buildingOrFallback}, ${city}, ${state}, Brasil`
    );
    if (buildingHit) {
      saveCachedCoords(cacheKey, buildingHit);
      return buildingHit;
    }
  }

  // 2. Try BrasilAPI CEP v2 (explicit CEP or CEP extracted from address text)
  const effectiveCep = (cep || '').replace(/\D/g, '') || parsed.embeddedCep;
  if (effectiveCep.length === 8) {
    const cepCoords = await queryBrasilApiCep(effectiveCep);
    if (cepCoords) {
      saveCachedCoords(cacheKey, cepCoords);
      return cepCoords;
    }
  }

  // 3. Try discovering CEP/neighborhood from street via ViaCEP
  if (!effectiveCep && parsed.street.length >= 3) {
    try {
      const cepMatches = await searchCepByAddress(state, city, parsed.street);
      if (cepMatches.length > 0) {
        const discoveredCep = (cepMatches[0].cep || '').replace(/\D/g, '');
        if (discoveredCep.length === 8) {
          const discoveredCoords = await queryBrasilApiCep(discoveredCep);
          if (discoveredCoords) {
            saveCachedCoords(cacheKey, discoveredCoords);
            return discoveredCoords;
          }
        }
        const byBairro = matchKnownLocation(`${cepMatches[0].logradouro} ${cepMatches[0].bairro}`);
        if (byBairro) {
          saveCachedCoords(cacheKey, byBairro);
          return byBairro;
        }
      }
    } catch {
      // continue to fallback
    }
  }

  // 4. Match against known street/neighborhood coordinates (reliable offline/fallback)
  const known = matchKnownLocation(rawAddress);
  if (known) {
    saveCachedCoords(cacheKey, known);
    return known;
  }

  // Default city center fallback (Salvador or São Paulo)
  if (city.toLowerCase().includes('paulo')) {
    return { lat: -23.5616, lng: -46.6652 };
  }
  return { lat: -12.9822, lng: -38.4812 };
}

export function haversineKm(a: LatLng, b: LatLng): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos((a.lat * Math.PI) / 180) *
      Math.cos((b.lat * Math.PI) / 180) *
      sinLng *
      sinLng;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Fetches real road driving durations (seconds) and distances (meters) between all points using OSRM Table API.
 * Falls back to Haversine * 1.35 urban road factor (at 28 km/h avg urban speed) if OSRM is unreachable.
 */
async function buildDrivingMatrix(points: LatLng[]): Promise<{
  durationsMin: number[][];
  distancesKm: number[][];
  usedRoadNetwork: boolean;
}> {
  const n = points.length;
  if (n <= 1) {
    return { durationsMin: [[0]], distancesKm: [[0]], usedRoadNetwork: true };
  }

  try {
    const coordsParam = points.map(p => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`).join(';');
    const url = `https://router.project-osrm.org/table/v1/driving/${coordsParam}?annotations=duration,distance`;
    const res = await fetch(url);
    if (res.ok) {
      const data = await res.json();
      if (
        data.code === 'Ok' &&
        Array.isArray(data.durations) &&
        Array.isArray(data.distances)
      ) {
        const durationsMin = data.durations.map((row: number[]) =>
          row.map(sec => (typeof sec === 'number' ? sec / 60 : 999))
        );
        const distancesKm = data.distances.map((row: number[]) =>
          row.map(meters => (typeof meters === 'number' ? meters / 1000 : 999))
        );
        return { durationsMin, distancesKm, usedRoadNetwork: true };
      }
    }
  } catch {
    // Fallback to Haversine urban estimate below
  }

  const durationsMin: number[][] = Array.from({ length: n }, () => Array(n).fill(0));
  const distancesKm: number[][] = Array.from({ length: n }, () => Array(n).fill(0));
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      const roadKm = haversineKm(points[i], points[j]) * 1.35;
      distancesKm[i][j] = roadKm;
      durationsMin[i][j] = (roadKm / 28) * 60; // 28 km/h urban traffic average
    }
  }
  return { durationsMin, distancesKm, usedRoadNetwork: false };
}

/**
 * Solves for the fastest tour starting at node 0 (Unidade) that visits all given subsetNodes (1..N),
 * optionally including the return leg back to node 0 (closed-loop round-trip).
 */
function solveFastestSubset(
  durationsMin: number[][],
  subsetNodes: number[],
  includeReturnToOrigin = true
): { order: number[]; cost: number } {
  const count = subsetNodes.length;
  if (count === 0) return { order: [], cost: 0 };
  if (count === 1) {
    const node = subsetNodes[0];
    const cost =
      durationsMin[0][node] + (includeReturnToOrigin ? durationsMin[node][0] : 0);
    return { order: [node], cost };
  }

  // Exact branch-and-bound for up to 8 stops per route (< 2ms)
  if (count <= 8) {
    let bestOrder = [...subsetNodes];
    let bestCost = Number.POSITIVE_INFINITY;
    const used = new Array(count).fill(false);
    const current: number[] = [];

    const dfs = (lastNode: number, currentCost: number) => {
      if (currentCost >= bestCost) return;
      if (current.length === count) {
        const totalCost =
          currentCost + (includeReturnToOrigin ? durationsMin[lastNode][0] : 0);
        if (totalCost < bestCost) {
          bestCost = totalCost;
          bestOrder = [...current];
        }
        return;
      }
      for (let i = 0; i < count; i++) {
        if (used[i]) continue;
        const nextNode = subsetNodes[i];
        used[i] = true;
        current.push(nextNode);
        dfs(nextNode, currentCost + durationsMin[lastNode][nextNode]);
        current.pop();
        used[i] = false;
      }
    };

    dfs(0, 0);
    return { order: bestOrder, cost: bestCost };
  }

  // For > 8 stops: Nearest Neighbor from node 0 + asymmetric 2-Opt refinement
  const unvisited = new Set<number>(subsetNodes);
  const tour: number[] = [];
  let curr = 0;
  while (unvisited.size > 0) {
    let nearest = -1;
    let nearestCost = Number.POSITIVE_INFINITY;
    for (const candidate of unvisited) {
      const c = durationsMin[curr][candidate];
      if (c < nearestCost) {
        nearestCost = c;
        nearest = candidate;
      }
    }
    tour.push(nearest);
    unvisited.delete(nearest);
    curr = nearest;
  }

  const path = includeReturnToOrigin ? [0, ...tour, 0] : [0, ...tour];
  const endIdx = includeReturnToOrigin ? path.length - 1 : path.length;
  let improved = true;
  while (improved) {
    improved = false;
    for (let i = 1; i < endIdx - 1; i++) {
      for (let k = i + 1; k < endIdx; k++) {
        let oldSegCost = durationsMin[path[i - 1]][path[i]];
        for (let m = i; m < k; m++) oldSegCost += durationsMin[path[m]][path[m + 1]];
        if (k + 1 < path.length) oldSegCost += durationsMin[path[k]][path[k + 1]];

        const reversed = path.slice(i, k + 1).reverse();
        let newSegCost = durationsMin[path[i - 1]][reversed[0]];
        for (let m = 0; m < reversed.length - 1; m++) {
          newSegCost += durationsMin[reversed[m]][reversed[m + 1]];
        }
        if (k + 1 < path.length) {
          newSegCost += durationsMin[reversed[reversed.length - 1]][path[k + 1]];
        }

        if (newSegCost + 0.01 < oldSegCost) {
          path.splice(i, k - i + 1, ...reversed);
          improved = true;
        }
      }
    }
  }

  const finalOrder = includeReturnToOrigin ? path.slice(1, -1) : path.slice(1);
  let totalCost = durationsMin[0][finalOrder[0]];
  for (let i = 0; i < finalOrder.length - 1; i++) {
    totalCost += durationsMin[finalOrder[i]][finalOrder[i + 1]];
  }
  if (includeReturnToOrigin) {
    totalCost += durationsMin[finalOrder[finalOrder.length - 1]][0];
  }
  return { order: finalOrder, cost: totalCost };
}

function buildSubRouteFromNodes(
  routeIndex: number,
  orderedNodes: number[],
  deliveries: Order[],
  stopCoords: LatLng[],
  durationsMin: number[][],
  distancesKm: number[][]
): OptimizedSubRoute {
  let cumulativeKm = 0;
  let cumulativeMin = 0;
  let prevNode = 0;

  const stops: OptimizedStop[] = orderedNodes.map((nodeIdx, idx) => {
    const order = deliveries[nodeIdx - 1];
    const coords = stopCoords[nodeIdx - 1];
    const legKm = distancesKm[prevNode][nodeIdx];
    const legMin = Math.max(1, Math.round(durationsMin[prevNode][nodeIdx]));
    cumulativeKm += legKm;
    cumulativeMin += legMin;
    prevNode = nodeIdx;

    return {
      order,
      stopIndex: idx + 1,
      coords,
      distanceFromPrevKm: Number(legKm.toFixed(1)),
      durationFromPrevMin: legMin,
      cumulativeDistanceKm: Number(cumulativeKm.toFixed(1)),
      cumulativeDurationMin: cumulativeMin,
    };
  });

  const lastNode = orderedNodes.length > 0 ? orderedNodes[orderedNodes.length - 1] : 0;
  const returnKm = lastNode > 0 ? distancesKm[lastNode][0] : 0;
  const returnMin = lastNode > 0 ? Math.max(1, Math.round(durationsMin[lastNode][0])) : 0;

  const deliveryDistanceKm = Number(cumulativeKm.toFixed(1));
  const deliveryDurationMin = Math.round(cumulativeMin);
  const returnDistanceKm = Number(returnKm.toFixed(1));
  const returnDurationMin = returnMin;

  return {
    routeIndex,
    label: `Rota ${routeIndex}`,
    color: ROUTE_COLOR_PALETTE[(routeIndex - 1) % ROUTE_COLOR_PALETTE.length],
    stops,
    deliveryDistanceKm,
    deliveryDurationMin,
    returnDistanceKm,
    returnDurationMin,
    totalDistanceKm: Number((cumulativeKm + returnKm).toFixed(1)),
    totalDurationMin: deliveryDurationMin + returnDurationMin,
  };
}

export function partitionAndOptimizeRoutesFromMatrix(params: {
  originCoords: LatLng;
  deliveries: Order[];
  stopCoords: LatLng[];
  durationsMin: number[][];
  distancesKm: number[][];
  maxStopsPerRoute: number;
  usedRoadNetwork: boolean;
  includeReturnToOrigin?: boolean;
  routeCount?: number;
  distributionMode?: RouteDistributionMode;
}): OptimizedMultiRouteResult {
  const {
    originCoords,
    deliveries,
    stopCoords,
    durationsMin,
    distancesKm,
    maxStopsPerRoute,
    usedRoadNetwork,
    includeReturnToOrigin = true,
    routeCount: explicitRouteCount,
    distributionMode = 'BALANCED',
  } = params;

  const n = deliveries.length;
  if (n === 0) {
    return {
      originCoords,
      routes: [],
      totalDistanceKm: 0,
      totalDurationMin: 0,
      usedRoadNetwork,
    };
  }

  const resolvedRouteCount =
    explicitRouteCount && explicitRouteCount > 0
      ? Math.max(1, Math.min(n, Math.round(explicitRouteCount)))
      : maxStopsPerRoute > 0 && maxStopsPerRoute < n
      ? Math.ceil(n / maxStopsPerRoute)
      : 1;

  const targetSizes = computeRouteSizes(
    n,
    resolvedRouteCount,
    maxStopsPerRoute,
    distributionMode
  );

  if (targetSizes.length <= 1) {
    const allNodes = Array.from({ length: n }, (_, i) => i + 1);
    const { order } = solveFastestSubset(durationsMin, allNodes, includeReturnToOrigin);
    const singleRoute = buildSubRouteFromNodes(
      1,
      order,
      deliveries,
      stopCoords,
      durationsMin,
      distancesKm
    );
    return {
      originCoords,
      routes: [singleRoute],
      totalDistanceKm: singleRoute.totalDistanceKm,
      totalDurationMin: singleRoute.totalDurationMin,
      usedRoadNetwork,
    };
  }

  // Step 1: Radial angular sweep around origin
  const angularNodes = Array.from({ length: n }, (_, i) => ({
    nodeIdx: i + 1,
    angle: Math.atan2(stopCoords[i].lat - originCoords.lat, stopCoords[i].lng - originCoords.lng),
  }))
    .sort((a, b) => a.angle - b.angle)
    .map(item => item.nodeIdx);

  let bestGroups: number[][] = [];
  let bestOrders: number[][] = [];
  let bestCosts: number[] = [];
  let bestTotalCost = Number.POSITIVE_INFINITY;

  for (let start = 0; start < n; start++) {
    const rotated = [...angularNodes.slice(start), ...angularNodes.slice(0, start)];
    const groups: number[][] = [];
    const orders: number[][] = [];
    const costs: number[] = [];
    let offset = 0;
    let totalCost = 0;

    for (const size of targetSizes) {
      const grp = rotated.slice(offset, offset + size);
      offset += size;
      const solved = solveFastestSubset(durationsMin, grp, includeReturnToOrigin);
      groups.push(grp);
      orders.push(solved.order);
      costs.push(solved.cost);
      totalCost += solved.cost;
    }

    if (totalCost < bestTotalCost) {
      bestTotalCost = totalCost;
      bestGroups = groups;
      bestOrders = orders;
      bestCosts = costs;
    }
  }

  // Step 2: Inter-route pairwise swap local search to minimize total closed-loop time
  const routeCount = bestGroups.length;
  for (let pass = 0; pass < 60; pass++) {
    let improved = false;
    for (let r1 = 0; r1 < routeCount; r1++) {
      for (let r2 = r1 + 1; r2 < routeCount; r2++) {
        for (let i1 = 0; i1 < bestGroups[r1].length; i1++) {
          for (let i2 = 0; i2 < bestGroups[r2].length; i2++) {
            const g1 = [...bestGroups[r1]];
            const g2 = [...bestGroups[r2]];
            const tmp = g1[i1];
            g1[i1] = g2[i2];
            g2[i2] = tmp;

            const s1 = solveFastestSubset(durationsMin, g1, includeReturnToOrigin);
            const s2 = solveFastestSubset(durationsMin, g2, includeReturnToOrigin);

            if (s1.cost + s2.cost + 0.05 < bestCosts[r1] + bestCosts[r2]) {
              bestGroups[r1] = g1;
              bestGroups[r2] = g2;
              bestOrders[r1] = s1.order;
              bestOrders[r2] = s2.order;
              bestCosts[r1] = s1.cost;
              bestCosts[r2] = s2.cost;
              improved = true;
            }
          }
        }
      }
    }
    if (!improved) break;
  }

  const sortedOrders = [...bestOrders].sort((a, b) => b.length - a.length);
  const routes = sortedOrders.map((orderedNodes, idx) =>
    buildSubRouteFromNodes(
      idx + 1,
      orderedNodes,
      deliveries,
      stopCoords,
      durationsMin,
      distancesKm
    )
  );

  const totalDistanceKm = Number(
    routes.reduce((sum, r) => sum + r.totalDistanceKm, 0).toFixed(1)
  );
  const totalDurationMin = routes.reduce((sum, r) => sum + r.totalDurationMin, 0);

  return {
    originCoords,
    routes,
    totalDistanceKm,
    totalDurationMin,
    usedRoadNetwork,
  };
}

async function resolveOriginAndStopCoords(
  originUnit: StoreUnit | undefined,
  deliveries: Order[],
  customers: Customer[],
  city = 'Salvador',
  state = 'BA'
): Promise<{ originCoords: LatLng; stopCoords: LatLng[] }> {
  const originCoords = await resolveCoordinates(
    originUnit?.endereco || '',
    originUnit?.cep,
    city,
    state
  );

  // Bounded concurrency (3 at a time) to prevent Photon geocoder rate-limiting/timeouts
  const stopCoords: LatLng[] = new Array(deliveries.length);
  const batchSize = 3;
  for (let start = 0; start < deliveries.length; start += batchSize) {
    const batch = deliveries.slice(start, start + batchSize);
    const resolvedBatch = await Promise.all(
      batch.map(order => {
        const normPhone = (order.clienteTelefone || '').replace(/\D/g, '');
        const matchedCustomer = customers.find(
          c =>
            c.telefone.replace(/\D/g, '') === normPhone ||
            c.nome.trim().toLowerCase() === order.clienteNome.trim().toLowerCase()
        );
        const addr =
          order.enderecoEntrega || order.clienteEndereco || matchedCustomer?.endereco || '';
        return resolveCoordinates(addr, matchedCustomer?.cep, city, state);
      })
    );
    resolvedBatch.forEach((coords, offset) => {
      stopCoords[start + offset] = coords;
    });
  }

  return { originCoords, stopCoords };
}

export async function computeMultiDeliveryRoutes(
  originUnit: StoreUnit | undefined,
  deliveries: Order[],
  customers: Customer[],
  maxStopsPerRoute: number,
  city = 'Salvador',
  state = 'BA',
  options?: {
    routeCount?: number;
    distributionMode?: RouteDistributionMode;
  }
): Promise<OptimizedMultiRouteResult> {
  const { originCoords, stopCoords } = await resolveOriginAndStopCoords(
    originUnit,
    deliveries,
    customers,
    city,
    state
  );

  if (deliveries.length === 0) {
    return {
      originCoords,
      routes: [],
      totalDistanceKm: 0,
      totalDurationMin: 0,
      usedRoadNetwork: true,
    };
  }

  const allPoints: LatLng[] = [originCoords, ...stopCoords];
  const { durationsMin, distancesKm, usedRoadNetwork } = await buildDrivingMatrix(allPoints);

  return partitionAndOptimizeRoutesFromMatrix({
    originCoords,
    deliveries,
    stopCoords,
    durationsMin,
    distancesKm,
    maxStopsPerRoute,
    usedRoadNetwork,
    includeReturnToOrigin: true,
    routeCount: options?.routeCount,
    distributionMode: options?.distributionMode,
  });
}

export async function computeFastestDeliveryRoute(
  originUnit: StoreUnit | undefined,
  deliveries: Order[],
  customers: Customer[],
  city = 'Salvador',
  state = 'BA'
): Promise<OptimizedRouteResult> {
  const multi = await computeMultiDeliveryRoutes(
    originUnit,
    deliveries,
    customers,
    deliveries.length,
    city,
    state
  );
  const first = multi.routes[0];
  return {
    originCoords: multi.originCoords,
    stops: first?.stops || [],
    totalDistanceKm: first?.totalDistanceKm || 0,
    totalDurationMin: first?.totalDurationMin || 0,
    usedRoadNetwork: multi.usedRoadNetwork,
  };
}
