---
name: delivery-route-planner
description: >-
  Guides the delivery route optimizer, balanced multi-route splitting, closed-loop
  (return-to-origin) time minimization, Google Maps multi-stop WhatsApp links, and
  Leaflet/PDF romaneio export in JuJu Delivery. Use whenever modifying
  routeOptimizerService.ts, RoutePlannerTool / InteractiveRouteMapView in RightBar.tsx,
  or route WhatsApp/PDF dispatch logic.
---

# Delivery Route Planner — Multi-Route & Closed-Loop Optimization

## 1. Closed-Loop Round-Trip Time Optimization (`routeOptimizerService.ts`)

Every route starts at **node `0` (Unidade de Partida)**, visits its assigned deliveries, and **returns to node `0`**. All optimization decisions minimize **total round-trip driving duration** (including the return leg `durationsMin[lastStop][0]`).

- **Single OSRM Matrix Call**: Geocode `originCoords` + all `N` delivery stops with bounded concurrency (batch size 3) via `parseAddressForGeocoding` (`beju_geo_v5_` `localStorage` cache + `memoryGeoCache` + Photon + BrasilAPI v2 for explicit/embedded/ViaCEP CEPs + expanded Salvador/BA & Lauro de Freitas `KNOWN_LOCATIONS`), then call `buildDrivingMatrix([originCoords, ...stopCoords])` **once** (`https://router.project-osrm.org/table/v1/driving/...?annotations=duration,distance`, falling back to `Haversine * 1.35` at `28 km/h`).
- **Route Splitting (`computeRouteSizes(totalStops, routeCount, maxStopsPerRoute, distributionMode)`)**:
  - `RouteDistributionMode = 'BALANCED' | 'MAXIMIZED'`:
    - `'BALANCED'`: distributes evenly (`base = Math.floor(N / K)`, first `N % K` routes get `base + 1`, e.g., `10` with `3` routes → `[4, 3, 3]`).
    - `'MAXIMIZED'`: fills initial routes up to `maxStopsPerRoute` (`>= ceil(N / K)`) leaving the remainder on the last route with at least 1 stop (e.g., `10` with `3` routes and max `4` → `[4, 4, 2]`).
- **Synchronized UI Controls (`RoutePlannerTool`)**:
  - **Rotas** stepper (`1..N`), **Máx. / Rota** stepper (`1..N`), and **Distribuição** segmented toggle (`Balanceada` / `Maximizada`) kept in sync via `splitDriver` (`'SINGLE' | 'ROUTES' | 'STOPS'`).
- **Two-Stage Multi-Route Partitioning (`partitionAndOptimizeRoutesFromMatrix`)**:
  1. **Best-Cut Radial Angular Sweep**: Sort stops by `atan2(lat - origin.lat, lng - origin.lng)`, evaluate all `N` circular start offsets partitioned by `targetSizes`, and score each group by its exact closed-loop tour duration (`solveFastestSubset(..., includeReturnToOrigin = true)`).
  2. **Inter-Route Pairwise Swap Local Search**: Repeatedly test swapping pairs `(a ∈ Route i, b ∈ Route j)` and keep any swap that reduces `cost(Route i) + cost(Route j)` by `> 0.05` min while preserving exact balanced group sizes.
  3. **Intra-Route Sequencing (`solveFastestSubset`)**:
     - `<= 8` stops per route: exact DFS branch-and-bound with pruning + return leg `durationsMin[lastNode][0]`.
     - `> 8` stops per route: Nearest Neighbor from `0` + asymmetric 2-opt on `[0, ...tour, 0]`.

## 2. Google Maps URL & WhatsApp Link Invariants (`RightBar.tsx`)

- **Never emit literal `|`** in `&waypoints=`: WhatsApp's link detector truncates URLs at raw pipe characters, dropping intermediate stops.
- Always encode parameters with `encodeMapsUrlParam`:
  - Strip/replace `|`, normalize whitespace, `encodeURIComponent`, RFC 3986 escape `[!'()*]`, and replace `%20` with `+`.
  - Join waypoints with `%7C`.
- **Return-to-origin in Google Maps**: When `stops.length <= 9`, set `origin = originParam` (`lat,lng`), `destination = originAddress` (formatted store address so Google Maps does not deduplicate identical `origin`/`destination` strings), and `waypoints = all non-empty stop addresses joined by %7C`. When `stops.length > 9`, set `destination = last stop` and `waypoints = stops[0..-2]`.
- **Address Normalization (`formatGeocodableAddress`)**: Strip `nº`/`n°`/`n.`, strip internal unit complements (`apto`, `bloco`, `torre`, `loja`, `sala`, `casa`, `quadra`), preserve building-first + neighborhood names when no street keyword is present, and append resolved `city - state` + `CEP` + `, Brasil`.

## 3. UI, Map & Dispatch Standards (`RightBar.tsx`)

- **Color Palette (`ROUTE_COLOR_PALETTE`)**: `#db2777`, `#2563eb`, `#059669`, `#d97706`, `#7c3aed`, `#0891b2`.
- **Route Split Controls**: Shown whenever `rawSelectedDeliveries.length >= 2` as synchronized `Rotas` stepper, `Máx. / Rota` stepper, and `Distribuição` (`Balanceada` / `Maximizada`) segmented toggle.
- **Interactive Leaflet Map (`InteractiveRouteMapView`)**:
  - Draw `🏪` origin marker, colored numbered stop markers (`R{routeIndex}·{idx+1}` in multi-route view, `{idx+1}` in single-route view) with radial dispersion (spiderfy + dashed stem) for colliding coordinates so every intermediate stop stays visible/clickable, instant dashed closed-loop preview (`origin → stops → origin`), and upgrade each route in parallel via OSRM `/route/v1/driving/...?overview=full&geometries=geojson` using true stop coordinates.
  - Modal uses `lg:h-[88dvh]` + `lg:grid-rows-[minmax(0,1fr)]` + `min-h-0` so the left stops list scrolls cleanly on desktop and clicking a stop card focuses its map marker.
- **Unified Dispatch Card**: Single detailed route card adapting to the active tab (`Todas` shows 4 consolidated actions: Map, WhatsApp, Copy All Links, Consolidated PDF; individual/single route shows 5 actions: Map, Google Maps, WhatsApp, Copy Link, Individual PDF), plus an empty-state `PDF das Prontas` icon button.
