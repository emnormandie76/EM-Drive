// tests/geo-service.test.ts — Durée d'un trajet par OpenRouteService (défaut 20, relevé le 2026-12-14).
// HeiGIT a retiré l'adresse api.openrouteservice.org le 2026-11-24 (elle répond 410) au profit de
// api.heigit.org/openrouteservice : chaque calcul retombait sur le repli à vol d'oiseau, en production comme sur
// le poste. La clé passe dans l'en-tête Authorization, plus dans l'adresse. Aucun réseau : fetch est simulé.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const LE_HAVRE = { latitude: 49.4944, longitude: 0.1079 };
const CAEN = { latitude: 49.1829, longitude: -0.3707 };
const KEY = "cle-ors-fictive";

const fetchSpy = vi.fn();

/** Réponse GeoJSON d'ORS réduite à ce que lit le service : un segment, durée en secondes, distance en mètres. */
function orsResponse(durationSeconds: number, distanceMeters: number): Response {
  const body = { features: [{ properties: { segments: [{ duration: durationSeconds, distance: distanceMeters }] } }] };
  return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/geo+json" } });
}

/** Le service lit ses variables au chargement : on le recharge après les avoir posées. */
async function loadGeo(env: { key?: string; url?: string }) {
  vi.stubEnv("ORS_API_KEY", env.key ?? "");
  vi.stubEnv("ORS_API_URL", env.url ?? "");
  vi.resetModules();
  return import("@/lib/services/geo-service");
}

/** Le repli à vol d'oiseau pour le même trajet, lu sans clé (aucun appel). */
async function fallbackFor(origin: typeof LE_HAVRE, destination: typeof CAEN) {
  const geo = await loadGeo({});
  return geo.getDirections(origin, destination);
}

function calledUrl(): URL {
  return new URL(String(fetchSpy.mock.calls[0][0]));
}

function calledHeaders(): Headers {
  return new Headers((fetchSpy.mock.calls[0][1] as RequestInit | undefined)?.headers);
}

beforeEach(() => {
  vi.stubGlobal("fetch", fetchSpy);
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  fetchSpy.mockReset();
});

describe("getDirections : la nouvelle adresse d'OpenRouteService (défaut 20)", () => {
  it("appelle api.heigit.org/openrouteservice, et non l'adresse retirée api.openrouteservice.org", async () => {
    fetchSpy.mockResolvedValue(orsResponse(3300, 88_000));
    const geo = await loadGeo({ key: KEY });

    await geo.getDirections(LE_HAVRE, CAEN);

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const url = calledUrl();
    expect(url.origin).toBe("https://api.heigit.org");
    expect(url.pathname).toBe("/openrouteservice/v2/directions/driving-car");
    expect(url.searchParams.get("start")).toBe("0.1079,49.4944");
    expect(url.searchParams.get("end")).toBe("-0.3707,49.1829");
  });

  it("passe la clé dans l'en-tête Authorization, jamais dans l'adresse", async () => {
    fetchSpy.mockResolvedValue(orsResponse(3300, 88_000));
    const geo = await loadGeo({ key: KEY });

    await geo.getDirections(LE_HAVRE, CAEN);

    expect(calledHeaders().get("Authorization")).toBe(KEY);
    expect(calledUrl().searchParams.has("api_key")).toBe(false);
    expect(String(fetchSpy.mock.calls[0][0])).not.toContain(KEY);
  });

  it.each([
    ["sans barre finale", "https://ors.exemple.invalid/openrouteservice"],
    ["avec une barre finale", "https://ors.exemple.invalid/openrouteservice/"],
  ])("ORS_API_URL %s garde son chemin", async (_label, base) => {
    fetchSpy.mockResolvedValue(orsResponse(3300, 88_000));
    const geo = await loadGeo({ key: KEY, url: base });

    await geo.getDirections(LE_HAVRE, CAEN);

    const url = calledUrl();
    expect(url.origin).toBe("https://ors.exemple.invalid");
    expect(url.pathname).toBe("/openrouteservice/v2/directions/driving-car");
  });
});

describe("getDirections : lecture de la réponse et repli", () => {
  it("rend la durée en minutes arrondies au-dessus et la distance au dixième de kilomètre", async () => {
    fetchSpy.mockResolvedValue(orsResponse(3301, 88_160));
    const geo = await loadGeo({ key: KEY });

    await expect(geo.getDirections(LE_HAVRE, CAEN)).resolves.toEqual({ durationMinutes: 56, distanceKm: 88.2 });
  });

  it("sur un 410 (adresse retirée) ou toute erreur HTTP : repli à vol d'oiseau, erreur journalisée", async () => {
    const fallback = await fallbackFor(LE_HAVRE, CAEN);
    fetchSpy.mockResolvedValue(new Response("<html>Gone</html>", { status: 410 }));
    const geo = await loadGeo({ key: KEY });

    await expect(geo.getDirections(LE_HAVRE, CAEN)).resolves.toEqual(fallback);
    expect(console.error).toHaveBeenCalledWith("[GEO] ORS API error: 410");
  });

  it("sur une panne réseau : repli à vol d'oiseau", async () => {
    const fallback = await fallbackFor(LE_HAVRE, CAEN);
    fetchSpy.mockRejectedValue(new TypeError("fetch failed"));
    const geo = await loadGeo({ key: KEY });

    await expect(geo.getDirections(LE_HAVRE, CAEN)).resolves.toEqual(fallback);
  });

  it("sans clé : repli à vol d'oiseau, sans aucun appel", async () => {
    const result = await fallbackFor(LE_HAVRE, CAEN);

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(result?.durationMinutes).toBeGreaterThanOrEqual(10);
  });
});
