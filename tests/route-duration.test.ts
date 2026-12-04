// tests/route-duration.test.ts — La durée d'un trajet, lue une fois par paire départ-destination (demande 5, piège 4)
// et jamais inventée quand la route d'itinéraire échoue (défaut 3). `/api/geo/directions` appelle OpenRouteService,
// limité à 20 calculs par minute et par personne (D44) : un changement d'heure ne doit déclencher aucun appel.
// Aucun réseau : `fetch` est simulé.

import { afterEach, describe, expect, it, vi } from "vitest";
import { createRouteDurationLoader, fetchRouteMinutes, type LngLat } from "@/lib/utils/route-duration";
import { FetchError } from "@/lib/utils/fetch-json";

const CAEN: LngLat = [-0.37, 49.18];
const PARIS: LngLat = [2.35, 48.85];
const LE_HAVRE: LngLat = [0.1, 49.49];

describe("createRouteDurationLoader : une lecture par paire départ-destination", () => {
  it("la même paire ne se lit qu'une fois", async () => {
    const fetchMinutes = vi.fn().mockResolvedValue(165);
    const load = createRouteDurationLoader(fetchMinutes);

    await expect(load(CAEN, PARIS)).resolves.toBe(165);
    await expect(load(CAEN, PARIS)).resolves.toBe(165);
    await expect(load([...CAEN], [...PARIS])).resolves.toBe(165);
    expect(fetchMinutes).toHaveBeenCalledTimes(1);
    expect(fetchMinutes).toHaveBeenCalledWith(CAEN, PARIS);
  });

  it("deux demandes simultanées de la même paire partagent la lecture", async () => {
    const fetchMinutes = vi.fn().mockResolvedValue(75);
    const load = createRouteDurationLoader(fetchMinutes);

    await Promise.all([load(CAEN, LE_HAVRE), load(CAEN, LE_HAVRE)]);
    expect(fetchMinutes).toHaveBeenCalledTimes(1);
  });

  it("une autre paire se lit à son tour, puis reste en mémoire elle aussi", async () => {
    const fetchMinutes = vi.fn().mockImplementation(async (_origin: LngLat, destination: LngLat) => (destination === PARIS ? 165 : 75));
    const load = createRouteDurationLoader(fetchMinutes);

    await expect(load(CAEN, PARIS)).resolves.toBe(165);
    await expect(load(CAEN, LE_HAVRE)).resolves.toBe(75);
    await expect(load(CAEN, PARIS)).resolves.toBe(165);
    expect(fetchMinutes).toHaveBeenCalledTimes(2);
  });

  it("un échec ne se garde pas : un nouvel essai relit la durée", async () => {
    const fetchMinutes = vi
      .fn()
      .mockRejectedValueOnce(new FetchError("Trop de requêtes en peu de temps : réessayez dans un instant.", 429, "RATE_LIMITED"))
      .mockResolvedValueOnce(165);
    const load = createRouteDurationLoader(fetchMinutes);

    await expect(load(CAEN, PARIS)).rejects.toThrow("Trop de requêtes");
    await expect(load(CAEN, PARIS)).resolves.toBe(165);
    await expect(load(CAEN, PARIS)).resolves.toBe(165);
    expect(fetchMinutes).toHaveBeenCalledTimes(2);
  });
});

describe("fetchRouteMinutes : la route d'itinéraire, son message en cas d'échec (défaut 3)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const respond = (status: number, body: unknown) =>
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status })));

  it("lit la durée en minutes, avec les coordonnées du départ et de la destination", async () => {
    respond(200, { durationMinutes: 165, distanceKm: 240 });
    await expect(fetchRouteMinutes(CAEN, PARIS)).resolves.toBe(165);

    const url = new URL(vi.mocked(fetch).mock.calls[0][0] as string, "http://localhost");
    expect(url.pathname).toBe("/api/geo/directions");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      originLng: "-0.37",
      originLat: "49.18",
      destLng: "2.35",
      destLat: "48.85",
    });
  });

  it("429 : rejette avec le message du serveur", async () => {
    respond(429, { error: "RATE_LIMITED", message: "Trop de requêtes en peu de temps : réessayez dans un instant." });
    await expect(fetchRouteMinutes(CAEN, PARIS)).rejects.toThrow("Trop de requêtes en peu de temps : réessayez dans un instant.");
  });

  it("502 : rejette avec le message du serveur", async () => {
    respond(502, { error: "GEO_ERROR", message: "Impossible de calculer l'itinéraire." });
    await expect(fetchRouteMinutes(CAEN, PARIS)).rejects.toThrow("Impossible de calculer l'itinéraire.");
  });

  it("pas de réponse : rejette, en français", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    await expect(fetchRouteMinutes(CAEN, PARIS)).rejects.toThrow("Le serveur ne répond pas");
  });

  it.each([[{}], [{ durationMinutes: 0 }], [{ durationMinutes: "beaucoup" }], [{ durationMinutes: -3 }]])(
    "une durée absente ou illisible (%j) ne vaut pas une heure : rejet",
    async (body) => {
      respond(200, body);
      await expect(fetchRouteMinutes(CAEN, PARIS)).rejects.toThrow("La durée du trajet est illisible.");
    }
  );
});
