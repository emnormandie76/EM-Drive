// tests/carpool-suggestions.test.ts — Les covoiturages que l'étape Recherche propose (étape 3 du chantier
// « améliorations et défauts ») :
//   - les covoiturages suggérés (défaut 2) : avant, la destination n'était pas filtrée (l'assistant ne l'envoyait
//     pas), et la liste gardait les trajets déjà partis, ceux que l'appelant conduit et ceux où il est inscrit ;
//   - le prochain départ disponible (demande 6, D83 à D85) : le prochain trajet prévu, du même campus vers la même
//     destination, avec des places, à partir du jour saisi, sinon de maintenant.
// L'appelant vient de la session, jamais d'un paramètre. Les filtres se rejouent sur de vraies dates
// (`where-matcher`) ; le tri et la limite aussi (`findManyOrderedIn`).

import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", async () => {
  const { createPrismaMock } = await import("./helpers/prisma-mock");
  return { prisma: createPrismaMock() };
});
vi.mock("@/lib/auth", () => ({ getSession: vi.fn(), isAdmin: vi.fn() }));

import { prisma } from "@/lib/prisma";
import { getSession, isAdmin } from "@/lib/auth";
import { getNextDeparture, getSuggestedTrips } from "@/lib/services/vehicle-service";
import { GET as availabilityRoute } from "@/app/api/vehicles/availability/route";
import { GET as nextDepartureRoute } from "@/app/api/trips/next-departure/route";
import { resetPrismaMock, type PrismaMock } from "./helpers/prisma-mock";
import { findManyOrderedIn } from "./helpers/where-matcher";
import { DRIVER, OTHER, PASSENGER, makePassenger, makeTrip } from "./helpers/fixtures";

const db = prisma as unknown as PrismaMock;

const NOW = new Date("2030-01-01T08:00:00.000Z");
/** L'instant `hours` heures après NOW. */
const at = (hours: number) => new Date(NOW.getTime() + hours * 3600_000);

const CAEN = { name: "Caen" };
const PARIS = { name: "Paris" };
const LE_HAVRE = { name: "Le Havre" };

/** L'appelant : ni conducteur ni passager des trajets, sauf quand le test le dit. */
const CALLER = OTHER;

/**
 * Un trajet prévu de Caen (campus-1) à Paris (campus-2), conduit par DRIVER, véhicule de 5 places, avec ses
 * relations telles que la requête les inclut.
 */
function trip(id: string, departureHours: number, overrides: Record<string, unknown> = {}) {
  return {
    ...makeTrip({ id, departureTime: at(departureHours), estimatedArrivalTime: at(departureHours + 2.75) }),
    originCampus: CAEN,
    destinationCampus: PARIS as { name: string } | null,
    returnCampus: null as { name: string } | null,
    destinationOtherLabel: null as string | null,
    driverDisplayName: "Camille Martin",
    vehicle: { seats: 5 },
    ...overrides,
  };
}

const fourPassengers = ["p1", "p2", "p3", "p4"].map((sub, i) => makePassenger({ id: `row-${i}`, userSub: sub }));

function withTrips(...rows: Record<string, unknown>[]) {
  db.trip.findMany.mockImplementation(findManyOrderedIn(rows));
}

const toParis = { campusId: "campus-2" };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  resetPrismaMock(db);
  db.trip.findMany.mockResolvedValue([]);
  db.vehicle.findMany.mockResolvedValue([]);
  db.appSetting.findUnique.mockResolvedValue(null);
  vi.mocked(getSession).mockResolvedValue({
    user: { sub: CALLER, email: "other@em-normandie.fr", name: "Autre" },
    expires: "2099-01-01T00:00:00.000Z",
  });
  vi.mocked(isAdmin).mockResolvedValue(false);
});

afterEach(() => {
  vi.useRealTimers();
});

// ══════════════════════════════════════════════
// Défaut 2 : covoiturages suggérés
// ══════════════════════════════════════════════

describe("getSuggestedTrips : les covoiturages suggérés (défaut 2)", () => {
  const search = (destination: { campusId: string } | { otherLabel: string } | null, departureHours = 24) =>
    getSuggestedTrips({ originCampusId: "campus-1", destination, departureTime: at(departureHours) }, CALLER);
  const ids = (trips: { id: string }[]) => trips.map((t) => t.id).sort();

  it("ne garde que la destination choisie", async () => {
    withTrips(
      trip("to-paris", 25),
      trip("to-le-havre", 25, { destinationCampusId: "campus-3", destinationCampus: LE_HAVRE }),
      trip("to-rouen", 25, { type: "ROUND_TRIP_OTHER", destinationCampusId: null, destinationCampus: null, destinationOtherLabel: "Rouen" })
    );
    expect(ids(await search(toParis))).toEqual(["to-paris"]);
  });

  it("pour une adresse « Autre », ne garde que la même adresse", async () => {
    withTrips(
      trip("to-paris", 25),
      trip("to-rouen", 25, { type: "ROUND_TRIP_OTHER", destinationCampusId: null, destinationCampus: null, destinationOtherLabel: "Rouen" }),
      trip("to-lisieux", 25, { type: "ROUND_TRIP_OTHER", destinationCampusId: null, destinationCampus: null, destinationOtherLabel: "Lisieux" })
    );
    expect(ids(await search({ otherLabel: "Rouen" }))).toEqual(["to-rouen"]);
  });

  it("sans destination, ne propose rien : aucun trajet ne « correspond à vos critères »", async () => {
    withTrips(trip("to-paris", 25));
    expect(await search(null)).toEqual([]);
  });

  it("écarte un trajet déjà parti, même dans la fenêtre de deux heures", async () => {
    withTrips(trip("left-30-min-ago", -0.5), trip("leaves-in-30-min", 0.5));
    expect(ids(await search(toParis, 1))).toEqual(["leaves-in-30-min"]);
  });

  it("écarte un trajet que l'appelant conduit", async () => {
    withTrips(trip("mine", 25, { driverSub: CALLER }), trip("theirs", 25));
    expect(ids(await search(toParis))).toEqual(["theirs"]);
  });

  it("écarte un trajet où l'appelant est déjà inscrit", async () => {
    withTrips(trip("joined", 25, { passengers: [makePassenger({ userSub: CALLER })] }), trip("not-joined", 25, { passengers: [makePassenger()] }));
    expect(ids(await search(toParis))).toEqual(["not-joined"]);
  });

  it("écarte un trajet complet, annulé, d'un autre campus ou hors de la fenêtre de deux heures", async () => {
    withTrips(
      trip("ok", 22),
      trip("full", 24, { passengers: fourPassengers }),
      trip("cancelled", 24, { status: "CANCELLED" }),
      trip("other-origin", 24, { originCampusId: "campus-3", originCampus: LE_HAVRE }),
      trip("too-late", 26.5)
    );
    expect(ids(await search(toParis))).toEqual(["ok"]);
  });

  it("décrit chaque trajet comme l'encart de l'accueil : lieux, heures, conducteur, places ; jamais les passagers", async () => {
    withTrips(trip("to-paris", 25, { passengers: [makePassenger()] }));
    const [suggestion] = await search(toParis);
    expect(suggestion).toMatchObject({
      id: "to-paris",
      type: "ONE_WAY",
      origin: "Caen",
      destination: "Paris",
      departureTime: at(25),
      estimatedArrivalTime: at(27.75),
      driverName: "Camille Martin",
      seatsAvailable: 3,
      callerRole: null,
      canJoin: true,
    });
    expect(JSON.stringify(suggestion)).not.toContain("passenger@em-normandie.fr");
    expect(suggestion).not.toHaveProperty("passengers");
  });
});

// ══════════════════════════════════════════════
// Demande 6 : prochain départ disponible (D83 à D85)
// ══════════════════════════════════════════════

describe("getNextDeparture : le prochain covoiturage disponible (D83, D84, D85)", () => {
  const next = (from: Date | null = null, destination: { campusId: string } | { otherLabel: string } = toParis) =>
    getNextDeparture({ originCampusId: "campus-1", destination, from }, CALLER);

  it("rend le premier départ à venir, quel que soit l'ordre des lignes", async () => {
    withTrips(trip("later", 72), trip("first", 30), trip("second", 48));
    expect((await next())?.id).toBe("first");
  });

  it("saute les trajets partis, complets, annulés, conduits par l'appelant ou qu'il a rejoints", async () => {
    withTrips(
      trip("left", -1),
      trip("full", 2, { passengers: fourPassengers }),
      trip("cancelled", 3, { status: "CANCELLED" }),
      trip("mine", 4, { driverSub: CALLER }),
      trip("joined", 5, { passengers: [makePassenger({ userSub: CALLER })] }),
      trip("available", 6)
    );
    expect((await next())?.id).toBe("available");
  });

  it("ne garde que la destination choisie (D84) et le campus de départ", async () => {
    withTrips(
      trip("to-le-havre", 2, { destinationCampusId: "campus-3", destinationCampus: LE_HAVRE }),
      trip("from-le-havre", 3, { originCampusId: "campus-3", originCampus: LE_HAVRE }),
      trip("to-paris", 10)
    );
    expect((await next())?.id).toBe("to-paris");
  });

  it("pour une adresse « Autre », cherche la même adresse (D84)", async () => {
    withTrips(
      trip("to-paris", 2),
      trip("to-rouen", 5, { type: "ROUND_TRIP_OTHER", destinationCampusId: null, destinationCampus: null, destinationOtherLabel: "Rouen" })
    );
    expect((await next(null, { otherLabel: "Rouen" }))?.id).toBe("to-rouen");
  });

  it("à partir du jour saisi (D85) : un départ avant ce jour ne compte pas", async () => {
    withTrips(trip("before", 30), trip("that-day", 340));
    expect((await next(at(336)))?.id).toBe("that-day");
  });

  it("un départ pile au début du jour saisi compte", async () => {
    withTrips(trip("at-midnight", 336));
    expect((await next(at(336)))?.id).toBe("at-midnight");
  });

  it("un point de départ déjà passé vaut maintenant : jamais un trajet parti", async () => {
    withTrips(trip("left", -1), trip("upcoming", 1));
    expect((await next(at(-48)))?.id).toBe("upcoming");
  });

  it("rien s'il n'y en a pas", async () => {
    withTrips(trip("left", -1), trip("full", 2, { passengers: fourPassengers }));
    expect(await next()).toBeNull();
  });

  it("décrit le trajet comme l'encart de l'accueil, aller-retour compris, sans les passagers", async () => {
    withTrips(
      trip("round", 24, {
        type: "ROUND_TRIP",
        returnDepartureTime: at(33),
        estimatedReturnArrivalTime: at(35.75),
        passengers: [makePassenger()],
      })
    );
    const found = await next();
    expect(found).toMatchObject({
      id: "round",
      type: "ROUND_TRIP",
      origin: "Caen",
      destination: "Paris",
      returnTo: "Caen",
      departureTime: at(24),
      estimatedArrivalTime: at(26.75),
      returnDepartureTime: at(33),
      endTime: at(35.75),
      driverName: "Camille Martin",
      seatsAvailable: 3,
      canJoin: true,
    });
    expect(found).not.toHaveProperty("passengers");
  });
});

// ══════════════════════════════════════════════
// Les routes : l'appelant vient de la session
// ══════════════════════════════════════════════

const availabilityUrl = (extra: string) =>
  `http://localhost:3002/api/vehicles/availability?originCampusId=campus-1&departureTime=${at(24).toISOString()}&estimatedArrivalTime=${at(26.75).toISOString()}${extra}`;

describe("GET /api/vehicles/availability : les suggestions de l'appelant (défaut 2)", () => {
  it("filtre par la destination envoyée, pour l'appelant de la session (un paramètre ne la remplace pas)", async () => {
    vi.mocked(getSession).mockResolvedValue({
      user: { sub: PASSENGER, email: "passenger@em-normandie.fr", name: "Passager" },
      expires: "2099-01-01T00:00:00.000Z",
    });
    withTrips(
      trip("joined", 24.5, { passengers: [makePassenger({ userSub: PASSENGER })] }),
      trip("open", 24.5),
      trip("to-le-havre", 24.5, { destinationCampusId: "campus-3", destinationCampus: LE_HAVRE })
    );

    const response = await availabilityRoute(new NextRequest(availabilityUrl(`&destinationCampusId=campus-2&callerSub=${OTHER}&driverSub=${DRIVER}`)));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.suggestedTrips.map((t: { id: string }) => t.id)).toEqual(["open"]);
    expect(body.suggestedTrips[0].departureTime).toBe(at(24.5).toISOString());
  });

  it("une adresse « Autre » se filtre par son libellé", async () => {
    withTrips(
      trip("to-paris", 24.5),
      trip("to-rouen", 24.5, { type: "ROUND_TRIP_OTHER", destinationCampusId: null, destinationCampus: null, destinationOtherLabel: "Rouen" })
    );
    const body = await (await availabilityRoute(new NextRequest(availabilityUrl("&destinationOtherLabel=Rouen")))).json();
    expect(body.suggestedTrips.map((t: { id: string }) => t.id)).toEqual(["to-rouen"]);
  });

  it("401 sans session", async () => {
    vi.mocked(getSession).mockResolvedValue(null);
    expect((await availabilityRoute(new NextRequest(availabilityUrl("&destinationCampusId=campus-2")))).status).toBe(401);
  });
});

describe("GET /api/trips/next-departure (D83 à D85)", () => {
  const call = (query: string) => nextDepartureRoute(new NextRequest(`http://localhost:3002/api/trips/next-departure?${query}`));

  it("rend le prochain départ de l'appelant de la session, dates en ISO", async () => {
    withTrips(trip("mine", 2, { driverSub: CALLER }), trip("open", 5));
    const response = await call(`originCampusId=campus-1&destinationCampusId=campus-2&callerSub=${DRIVER}`);
    expect(response.status).toBe(200);
    const { nextDeparture } = await response.json();
    expect(nextDeparture.id).toBe("open");
    expect(nextDeparture.departureTime).toBe(at(5).toISOString());
  });

  it("lit `from` (D85) et `destinationOtherLabel` (D84)", async () => {
    withTrips(
      trip("rouen-soon", 2, { type: "ROUND_TRIP_OTHER", destinationCampusId: null, destinationCampus: null, destinationOtherLabel: "Rouen" }),
      trip("rouen-later", 340, { type: "ROUND_TRIP_OTHER", destinationCampusId: null, destinationCampus: null, destinationOtherLabel: "Rouen" })
    );
    const { nextDeparture } = await (await call(`originCampusId=campus-1&destinationOtherLabel=Rouen&from=${at(336).toISOString()}`)).json();
    expect(nextDeparture.id).toBe("rouen-later");
  });

  it("rend null s'il n'y en a pas", async () => {
    withTrips();
    const response = await call("originCampusId=campus-1&destinationCampusId=campus-2");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ nextDeparture: null });
  });

  it.each([
    ["sans campus de départ", "destinationCampusId=campus-2"],
    ["sans destination", "originCampusId=campus-1"],
    ["avec une date illisible", "originCampusId=campus-1&destinationCampusId=campus-2&from=demain"],
  ])("400 %s, sans lecture de la base", async (_case, query) => {
    const response = await call(query);
    expect(response.status).toBe(400);
    expect((await response.json()).error).toBe("VALIDATION_ERROR");
    expect(db.trip.findMany).not.toHaveBeenCalled();
  });

  it("401 sans session", async () => {
    vi.mocked(getSession).mockResolvedValue(null);
    expect((await call("originCampusId=campus-1&destinationCampusId=campus-2")).status).toBe(401);
    expect(db.trip.findMany).not.toHaveBeenCalled();
  });
});
