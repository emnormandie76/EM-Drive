// tests/trip-request.test.ts — Ce que l'assistant de réservation envoie au serveur (étape 3 du chantier
// « améliorations et défauts ») : le corps de POST /api/trips (défaut 1 : une adresse « Autre » partait en
// ROUND_TRIP, sans coordonnées), les paramètres de la recherche (défaut 2 : la destination n'était pas envoyée) et
// le message d'erreur du serveur (défaut 4 : toujours « Erreur lors de la recherche des véhicules. »).
// Les corps se rejouent contre le schéma zod de la route. Aucun réseau : `fetch` est simulé.

import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildAvailabilityQuery,
  buildCreateTripPayload,
  fetchAvailability,
  type CreateTripOptions,
} from "@/components/trips/trip-request";
import type { AvailableVehicle, TripSearchParams } from "@/components/trips/StepSearch";
import { createTripSchema } from "@/lib/validators/request-schemas";

const vehicle: AvailableVehicle = { id: "vehicle-1", name: "Zoé", licensePlate: "AB-123-CD", seats: 5 };

const departure = new Date("2026-12-04T06:00:00.000Z");
const arrival = new Date("2026-12-04T08:45:00.000Z");
const returnDeparture = new Date("2026-12-04T17:00:00.000Z");
const returnArrival = new Date("2026-12-04T19:45:00.000Z");

/** Caen → Paris, aller simple. */
const toCampus: TripSearchParams = {
  originCampusId: "campus-caen",
  originLabel: "Caen",
  destinationText: "Paris",
  destinationCampusId: "campus-paris",
  departureTime: departure,
  estimatedArrivalTime: arrival,
  isRoundTrip: false,
};

const toCampusAndBack: TripSearchParams = {
  ...toCampus,
  isRoundTrip: true,
  returnDepartureTime: returnDeparture,
  estimatedReturnArrivalTime: returnArrival,
};

/** Paris → Rouen (adresse « Autre », toujours un aller-retour), comme `demo-t13`. */
const toOther: TripSearchParams = {
  originCampusId: "campus-paris",
  originLabel: "Paris",
  destinationText: "Rouen",
  destinationLatitude: 49.4431,
  destinationLongitude: 1.0993,
  departureTime: departure,
  estimatedArrivalTime: arrival,
  returnDepartureTime: returnDeparture,
  estimatedReturnArrivalTime: returnArrival,
  isRoundTrip: true,
};

const noOptions: CreateTripOptions = { comment: "", passengers: [] };

/** Le corps tel que le serveur le lit : passé par JSON (les champs `undefined` disparaissent), puis par zod. */
const asServerReadsIt = (payload: unknown) => createTripSchema.parse(JSON.parse(JSON.stringify(payload)));

// ══════════════════════════════════════════════
// Défaut 1 : le corps de POST /api/trips
// ══════════════════════════════════════════════

describe("buildCreateTripPayload : le corps de la réservation (défaut 1)", () => {
  it("une adresse « Autre » part en ROUND_TRIP_OTHER, avec son libellé et ses coordonnées", () => {
    const body = asServerReadsIt(buildCreateTripPayload(toOther, vehicle, noOptions));
    expect(body.type).toBe("ROUND_TRIP_OTHER");
    expect(body.destinationCampusId).toBeUndefined();
    expect(body.destinationOtherLabel).toBe("Rouen");
    expect(body.destinationOtherLat).toBe(49.4431);
    expect(body.destinationOtherLng).toBe(1.0993);
    // Le retour ramène au campus de départ, que la position du véhicule lit ensuite (getVehiclePosition)
    expect(body.returnCampusId).toBe("campus-paris");
    expect(body.returnDepartureTime).toEqual(returnDeparture);
    expect(body.estimatedReturnArrivalTime).toEqual(returnArrival);
  });

  it("un aller-retour vers un campus reste ROUND_TRIP, sans adresse ni coordonnées", () => {
    const body = asServerReadsIt(buildCreateTripPayload(toCampusAndBack, vehicle, noOptions));
    expect(body.type).toBe("ROUND_TRIP");
    expect(body.destinationCampusId).toBe("campus-paris");
    expect(body.destinationOtherLabel).toBeUndefined();
    expect(body.destinationOtherLat).toBeUndefined();
    expect(body.destinationOtherLng).toBeUndefined();
    expect(body.returnCampusId).toBe("campus-caen");
  });

  it("un aller simple reste ONE_WAY, sans retour", () => {
    const body = asServerReadsIt(buildCreateTripPayload(toCampus, vehicle, noOptions));
    expect(body.type).toBe("ONE_WAY");
    expect(body.destinationCampusId).toBe("campus-paris");
    expect(body.returnCampusId).toBeUndefined();
    expect(body.returnDepartureTime).toBeUndefined();
    expect(body.estimatedReturnArrivalTime).toBeUndefined();
  });

  it("envoie le véhicule choisi, les heures en ISO et le motif", () => {
    const payload = buildCreateTripPayload(toCampus, vehicle, { ...noOptions, comment: "Jury" }) as Record<string, unknown>;
    expect(payload.vehicleId).toBe("vehicle-1");
    expect(payload.departureTime).toBe("2026-12-04T06:00:00.000Z");
    expect(payload.estimatedArrivalTime).toBe("2026-12-04T08:45:00.000Z");
    expect(payload.comment).toBe("Jury");
  });

  it("n'envoie que le sub et l'adresse des personnes choisies : le serveur relit leur nom dans l'annuaire (D24)", () => {
    const payload = buildCreateTripPayload(toCampus, vehicle, {
      comment: "",
      driver: { sub: "sub-d", email: "d@em-normandie.fr" },
      passengers: [{ sub: "sub-p", email: "p@em-normandie.fr" }],
    });
    const body = asServerReadsIt(payload);
    expect(body.driverSub).toBe("sub-d");
    expect(body.driverEmail).toBe("d@em-normandie.fr");
    expect(body.passengers).toEqual([{ userSub: "sub-p", userEmail: "p@em-normandie.fr" }]);
    expect(JSON.stringify(payload)).not.toMatch(/name/i);
  });

  it("sans conducteur choisi, n'envoie aucun conducteur (l'appelant conduit)", () => {
    const body = asServerReadsIt(buildCreateTripPayload(toCampus, vehicle, noOptions));
    expect(body.driverSub).toBeUndefined();
    expect(body.driverEmail).toBeUndefined();
  });
});

// ══════════════════════════════════════════════
// Défaut 2 : la recherche envoie la destination
// ══════════════════════════════════════════════

describe("buildAvailabilityQuery : les paramètres de la recherche (défaut 2)", () => {
  it("envoie le campus de destination", () => {
    const query = buildAvailabilityQuery(toCampus);
    expect(query.get("originCampusId")).toBe("campus-caen");
    expect(query.get("destinationCampusId")).toBe("campus-paris");
    expect(query.has("destinationOtherLabel")).toBe(false);
    expect(query.get("departureTime")).toBe("2026-12-04T06:00:00.000Z");
    expect(query.get("estimatedArrivalTime")).toBe("2026-12-04T08:45:00.000Z");
    expect(query.has("returnDepartureTime")).toBe(false);
  });

  it("pour une adresse « Autre », envoie son libellé à la place du campus", () => {
    const query = buildAvailabilityQuery(toOther);
    expect(query.has("destinationCampusId")).toBe(false);
    expect(query.get("destinationOtherLabel")).toBe("Rouen");
  });

  it("envoie le retour d'un aller-retour", () => {
    const query = buildAvailabilityQuery(toCampusAndBack);
    expect(query.get("returnDepartureTime")).toBe("2026-12-04T17:00:00.000Z");
    expect(query.get("estimatedReturnArrivalTime")).toBe("2026-12-04T19:45:00.000Z");
  });

  it("n'envoie jamais l'identité de l'appelant : le serveur la lit dans la session", () => {
    const keys = [...buildAvailabilityQuery(toCampusAndBack).keys()];
    expect(keys.some((key) => /sub|user|caller|driver/i.test(key))).toBe(false);
  });
});

// ══════════════════════════════════════════════
// Défaut 4 : le message du serveur
// ══════════════════════════════════════════════

describe("fetchAvailability : le message du serveur (défaut 4)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("rend les véhicules libres et les covoiturages suggérés", async () => {
    const body = { availableVehicles: [vehicle], suggestedTrips: [] };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status: 200 })));

    await expect(fetchAvailability(toCampus)).resolves.toEqual(body);
    expect(vi.mocked(fetch).mock.calls[0][0]).toBe(`/api/vehicles/availability?${buildAvailabilityQuery(toCampus)}`);
  });

  it("une erreur rejette avec le message du serveur, et non un message passe-partout", async () => {
    const message = "Les dates doivent être au format ISO 8601.";
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: "VALIDATION_ERROR", message }), { status: 400 }))
    );
    await expect(fetchAvailability(toCampus)).rejects.toThrow(message);
  });

  it("une coupure du réseau rejette en français", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    await expect(fetchAvailability(toCampus)).rejects.toThrow("Le serveur ne répond pas");
  });
});
