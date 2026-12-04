// src/lib/utils/route-duration.ts — La durée d'un trajet, pour l'heure estimée de la réservation (demande 5 du
// chantier « améliorations et défauts »). `/api/geo/directions` appelle OpenRouteService, service à quota, limité à
// 20 calculs par minute et par personne (D44) : la durée se lit **une fois par paire départ-destination** et se garde
// en mémoire ; un changement d'heure se recalcule sans appel (piège 4). Un échec ne se garde pas, pour qu'un nouvel
// essai relise la durée, et il rejette avec le message du serveur : jamais de durée inventée (défaut 3).

import { fetchJson } from "./fetch-json";

/** Longitude, latitude (l'ordre de GeoJSON et d'OpenRouteService). */
export type LngLat = readonly [number, number];

type FetchMinutes = (origin: LngLat, destination: LngLat) => Promise<number>;

const keyOf = (origin: LngLat, destination: LngLat) => `${origin[0]},${origin[1]}>${destination[0]},${destination[1]}`;

/** Une lecture par paire : les demandes suivantes (et simultanées) de la même paire reprennent la première. */
export function createRouteDurationLoader(fetchMinutes: FetchMinutes) {
  const cache = new Map<string, Promise<number>>();

  return function loadRouteMinutes(origin: LngLat, destination: LngLat): Promise<number> {
    const key = keyOf(origin, destination);
    const cached = cache.get(key);
    if (cached) return cached;

    const pending = fetchMinutes(origin, destination).catch((error: unknown) => {
      cache.delete(key);
      throw error;
    });
    cache.set(key, pending);
    return pending;
  };
}

/**
 * Lit la durée en minutes par `/api/geo/directions`. Rejette avec le message du serveur (429, 502…) ou de la coupure
 * réseau (`fetchJson`), et rejette aussi une durée absente ou illisible.
 */
export async function fetchRouteMinutes(origin: LngLat, destination: LngLat): Promise<number> {
  const query = new URLSearchParams({
    originLng: String(origin[0]),
    originLat: String(origin[1]),
    destLng: String(destination[0]),
    destLat: String(destination[1]),
  });
  const data = await fetchJson<{ durationMinutes?: unknown }>(`/api/geo/directions?${query}`);
  const minutes = data?.durationMinutes;
  if (typeof minutes !== "number" || !Number.isFinite(minutes) || minutes <= 0) {
    throw new Error("La durée du trajet est illisible.");
  }
  return minutes;
}

/** Le chargeur de l'application : sa mémoire dure autant que la page (et se partage entre deux réservations). */
export const loadRouteMinutes = createRouteDurationLoader(fetchRouteMinutes);
