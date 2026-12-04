// tests/carpool-suggestions.test.ts — Les covoiturages que l'étape Recherche propose (étape 3 du chantier
// « améliorations et défauts ») : les covoiturages suggérés (défaut 2). Avant, la destination n'était pas filtrée
// (l'assistant ne l'envoyait pas), et la liste gardait les trajets déjà partis, ceux que l'appelant conduit et ceux
// où il est inscrit. Le « prochain départ disponible » (demande 6) a été retiré à l'étape 4, avec ses tests (D92).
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
import { getSuggestedTrips } from "@/lib/services/vehicle-service";
import { GET as availabilityRoute } from "@/app/api/vehicles/availability/route";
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
