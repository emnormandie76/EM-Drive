// tests/vehicle-next-trip.test.ts — L'encart bleu de l'accueil (demande 4, D79) : le prochain trajet d'un véhicule
// dit d'où à où et de quand à quand, combien de places restent, et si l'appelant peut devenir passager. Avant, il ne
// portait que l'identifiant, le départ et la destination. Le droit de rejoindre se calcule côté serveur, à partir de
// la session, sans exposer la liste des passagers dans /api/vehicles.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", async () => {
  const { createPrismaMock } = await import("./helpers/prisma-mock");
  return { prisma: createPrismaMock() };
});
vi.mock("@/lib/auth", () => ({ getSession: vi.fn(), isAdmin: vi.fn() }));

import { prisma } from "@/lib/prisma";
import { getSession, isAdmin } from "@/lib/auth";
import { getAllVehiclesWithPositions } from "@/lib/services/vehicle-service";
import { GET as listVehiclesRoute } from "@/app/api/vehicles/route";
import { resetPrismaMock, type PrismaMock } from "./helpers/prisma-mock";
import { findFirstIn } from "./helpers/where-matcher";
import { DRIVER, OTHER, PASSENGER, makePassenger, makeTrip, makeVehicle } from "./helpers/fixtures";

const db = prisma as unknown as PrismaMock;

const NOW = new Date("2030-01-01T08:00:00.000Z");
/** L'instant `hours` heures après NOW. */
const at = (hours: number) => new Date(NOW.getTime() + hours * 3600_000);

const LE_HAVRE = { id: "campus-1", name: "Le Havre", latitude: 49.49, longitude: 0.1 };
const CAEN = { id: "campus-2", name: "Caen", latitude: 49.18, longitude: -0.37 };
const PARIS = { id: "campus-3", name: "Paris", latitude: 48.85, longitude: 2.35 };

const vehicle = { id: "vehicle-1", name: "Zoé", licensePlate: "AB-123-CD", seats: 5, defaultCampusId: "campus-1", defaultCampus: LE_HAVRE };

/** Un trajet du véhicule 1 avec ses relations, telles que la requête les inclut. */
function tripRow(overrides: Record<string, unknown> = {}) {
  return {
    ...makeTrip({ departureTime: at(24), estimatedArrivalTime: at(26) }),
    originCampus: LE_HAVRE,
    destinationCampus: CAEN as typeof CAEN | null,
    returnCampus: null as typeof CAEN | null,
    destinationOtherLabel: null as string | null,
    ...overrides,
  };
}

/** Les trajets du véhicule, dans l'ordre des départs : chaque requête de `trip.findFirst` les filtre par son `where`. */
function withTrips(...rows: Record<string, unknown>[]) {
  db.trip.findFirst.mockImplementation(findFirstIn(rows));
}

async function nextTripFor(callerSub: string) {
  const [v] = await getAllVehiclesWithPositions(callerSub);
  return v.nextTrip;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  resetPrismaMock(db);
  db.vehicle.findMany.mockResolvedValue([vehicle]);
  db.vehicle.findUniqueOrThrow.mockResolvedValue(makeVehicle());
  db.vehicleUnavailability.findMany.mockResolvedValue([]);
  db.campus.findUniqueOrThrow.mockResolvedValue(LE_HAVRE);
  db.trip.findFirst.mockResolvedValue(null);
  vi.mocked(getSession).mockResolvedValue({
    user: { sub: OTHER, email: "other@em-normandie.fr", name: "Autre" },
    expires: "2099-01-01T00:00:00.000Z",
  });
  vi.mocked(isAdmin).mockResolvedValue(false);
});

afterEach(() => {
  vi.useRealTimers();
});

// ══════════════════════════════════════════════
// D'où à où, de quand à quand
// ══════════════════════════════════════════════

describe("getAllVehiclesWithPositions : le prochain trajet décrit (demande 4)", () => {
  it("aller simple : origine, destination, type, départ, fin = arrivée de l'aller, places restantes", async () => {
    withTrips(tripRow());
    expect(await nextTripFor(OTHER)).toEqual({
      id: "trip-1",
      type: "ONE_WAY",
      origin: "Le Havre",
      destination: "Caen",
      returnTo: null,
      departureTime: at(24),
      estimatedArrivalTime: at(26),
      returnDepartureTime: null,
      endTime: at(26),
      driverName: "Conducteur",
      seatsAvailable: 4,
      callerRole: null,
      canJoin: true,
    });
  });

  it("le nom du conducteur, jamais son adresse (D81)", async () => {
    withTrips(tripRow({ driverDisplayName: "Camille Martin", driverEmail: "camille.martin@em-normandie.fr" }));
    const next = await nextTripFor(OTHER);
    expect(next).toMatchObject({ driverName: "Camille Martin" });
    expect(JSON.stringify(next)).not.toContain("camille.martin@em-normandie.fr");
  });

  it("aller-retour : la fin est l'arrivée du retour, qui ramène au campus de départ", async () => {
    withTrips(
      tripRow({
        type: "ROUND_TRIP",
        returnDepartureTime: at(32),
        estimatedReturnArrivalTime: at(34),
      })
    );
    expect(await nextTripFor(OTHER)).toMatchObject({
      type: "ROUND_TRIP",
      origin: "Le Havre",
      destination: "Caen",
      returnTo: "Le Havre",
      departureTime: at(24),
      estimatedArrivalTime: at(26),
      returnDepartureTime: at(32),
      endTime: at(34),
    });
  });

  it("destination « Autre » : l'adresse saisie, et le retour vers le campus de retour", async () => {
    withTrips(
      tripRow({
        type: "ROUND_TRIP_OTHER",
        destinationCampusId: null,
        destinationCampus: null,
        destinationOtherLabel: "Rouen",
        returnCampusId: "campus-3",
        returnCampus: PARIS,
        returnDepartureTime: at(30),
        estimatedReturnArrivalTime: at(33),
      })
    );
    expect(await nextTripFor(OTHER)).toMatchObject({
      destination: "Rouen",
      returnTo: "Paris",
      endTime: at(33),
    });
  });

  it("destination « Autre » sans campus de retour : le retour ramène au campus de départ", async () => {
    withTrips(
      tripRow({
        type: "ROUND_TRIP_OTHER",
        destinationCampus: null,
        destinationOtherLabel: "Rouen",
        returnDepartureTime: at(30),
        estimatedReturnArrivalTime: at(33),
      })
    );
    expect(await nextTripFor(OTHER)).toMatchObject({ destination: "Rouen", returnTo: "Le Havre" });
  });

  it("adresse « Autre » enregistrée sans campus (défaut 1) : l'adresse, pas une destination vide", async () => {
    withTrips(tripRow({ type: "ROUND_TRIP", destinationCampus: null, destinationOtherLabel: "Rouen", returnDepartureTime: at(30), estimatedReturnArrivalTime: at(33) }));
    expect(await nextTripFor(OTHER)).toMatchObject({ destination: "Rouen" });
  });

  it("places restantes : places du véhicule, moins le conducteur et les passagers", async () => {
    withTrips(tripRow({ passengers: [makePassenger({ id: "p1", userSub: "a" }), makePassenger({ id: "p2", userSub: "b" })] }));
    expect(await nextTripFor(OTHER)).toMatchObject({ seatsAvailable: 2, canJoin: true });
  });

  it("sans trajet à venir : pas d'encart", async () => {
    withTrips();
    expect(await nextTripFor(OTHER)).toBeNull();
  });

  it("un trajet parti (en cours) n'est pas le prochain : l'encart montre le suivant", async () => {
    withTrips(
      tripRow({ id: "en-cours", departureTime: at(-1), estimatedArrivalTime: at(1) }),
      tripRow({ id: "annule", status: "CANCELLED", departureTime: at(5), estimatedArrivalTime: at(7) }),
      tripRow({ id: "suivant", departureTime: at(24), estimatedArrivalTime: at(26) })
    );
    const [v] = await getAllVehiclesWithPositions(OTHER);
    expect(v.displayStatus).toBe("in_trip");
    expect(v.nextTrip).toMatchObject({ id: "suivant" });
  });
});

// ══════════════════════════════════════════════
// « Devenir passager » : calculé pour l'appelant
// ══════════════════════════════════════════════

describe("getAllVehiclesWithPositions : peut-on devenir passager ? (D79)", () => {
  it("trajet complet : non", async () => {
    withTrips(
      tripRow({
        passengers: ["a", "b", "c", "d"].map((sub, i) => makePassenger({ id: `p${i}`, userSub: sub })),
      })
    );
    expect(await nextTripFor(OTHER)).toMatchObject({ seatsAvailable: 0, canJoin: false, callerRole: null });
  });

  it("l'appelant conduit ce trajet : non, et l'encart le dit", async () => {
    withTrips(tripRow());
    expect(await nextTripFor(DRIVER)).toMatchObject({ callerRole: "driver", canJoin: false });
  });

  it("l'appelant est déjà passager : non, et l'encart le dit", async () => {
    withTrips(tripRow({ passengers: [makePassenger({ userSub: PASSENGER })] }));
    expect(await nextTripFor(PASSENGER)).toMatchObject({ callerRole: "passenger", canJoin: false, seatsAvailable: 3 });
  });

  it("ne demande des passagers que leur identifiant et leur mode d'ajout : ni nom ni adresse", async () => {
    withTrips(tripRow());
    await nextTripFor(OTHER);
    const nextTripQuery = db.trip.findFirst.mock.calls
      .map(([args]) => args)
      .find((args) => (args.where?.departureTime as { gt?: Date } | undefined)?.gt);
    expect(nextTripQuery?.include?.passengers).toEqual({ select: { userSub: true, addedBy: true } });
  });

  it("ne rend pas la liste des passagers", async () => {
    withTrips(tripRow({ passengers: [makePassenger({ userSub: PASSENGER, userEmail: "passager@em-normandie.fr", userDisplayName: "Passager Secret" })] }));
    const next = await nextTripFor(OTHER);
    expect(next).not.toHaveProperty("passengers");
    const json = JSON.stringify(next);
    expect(json).not.toContain(PASSENGER);
    expect(json).not.toContain("passager@em-normandie.fr");
    expect(json).not.toContain("Passager Secret");
  });
});

// ══════════════════════════════════════════════
// GET /api/vehicles : l'appelant vient de la session
// ══════════════════════════════════════════════

describe("GET /api/vehicles : droit de rejoindre lu dans la session", () => {
  const passengerSession = {
    user: { sub: PASSENGER, email: "passager@em-normandie.fr", name: "Passager" },
    expires: "2099-01-01T00:00:00.000Z",
  };

  it("pour un passager déjà inscrit : « passenger », sans bouton", async () => {
    vi.mocked(getSession).mockResolvedValue(passengerSession);
    withTrips(tripRow({ passengers: [makePassenger({ userSub: PASSENGER })] }));
    const [v] = await (await listVehiclesRoute()).json();
    expect(v.nextTrip).toMatchObject({ callerRole: "passenger", canJoin: false });
  });

  it("pour une autre personne : le bouton, et rien des passagers dans la réponse", async () => {
    withTrips(tripRow({ passengers: [makePassenger({ userSub: PASSENGER, userEmail: "passager@em-normandie.fr" })] }));
    const response = await listVehiclesRoute();
    const text = await response.text();
    expect(JSON.parse(text)[0].nextTrip).toMatchObject({ callerRole: null, canJoin: true, seatsAvailable: 3 });
    expect(text).not.toContain("passager@em-normandie.fr");
    expect(text).not.toContain(PASSENGER);
  });

  it("dates en ISO dans la réponse", async () => {
    withTrips(tripRow());
    const [v] = await (await listVehiclesRoute()).json();
    expect(v.nextTrip).toMatchObject({ departureTime: at(24).toISOString(), endTime: at(26).toISOString() });
  });
});
