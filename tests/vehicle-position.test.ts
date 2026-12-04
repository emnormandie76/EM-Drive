// tests/vehicle-position.test.ts — Le campus de départ d'une réservation préremplie (étape 4 du chantier
// « améliorations et défauts » : demande 7, défaut 5, D88) : celui où sera le véhicule à l'heure choisie, lu par le
// serveur (`getVehiclePosition` à cette heure), par `GET /api/vehicles/[id]/position`. Et le battement que le
// calendrier utilise pour ses créneaux cliquables (`GET /api/vehicles/[id]`, D87).
// Les filtres de position se rejouent sur de vraies dates (`where-matcher`), et leur tri aussi (défaut 16).

import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", async () => {
  const { createPrismaMock } = await import("./helpers/prisma-mock");
  return { prisma: createPrismaMock() };
});
vi.mock("@/lib/auth", () => ({ getSession: vi.fn(), isAdmin: vi.fn() }));

import { prisma } from "@/lib/prisma";
import { getSession, isAdmin } from "@/lib/auth";
import { assertVehicleBookable, getVehiclePosition, getVehiclePositionAt } from "@/lib/services/vehicle-service";
import { VehicleNotAtCampusError } from "@/lib/utils/errors";
import { GET as positionRoute } from "@/app/api/vehicles/[id]/position/route";
import { GET as vehicleRoute } from "@/app/api/vehicles/[id]/route";
import { resetPrismaMock, type PrismaMock } from "./helpers/prisma-mock";
import { findFirstIn, findFirstOrderedIn } from "./helpers/where-matcher";
import { DRIVER, makeTrip } from "./helpers/fixtures";

const db = prisma as unknown as PrismaMock;

const NOW = new Date("2026-12-04T09:00:00.000Z");
/** Le 17 décembre 2026 à `hour` heures, en UTC. */
const dec17 = (hour: number, minute = 0) => new Date(Date.UTC(2026, 11, 17, hour, minute));

const CAMPUSES: Record<string, { id: string; name: string }> = {
  caen: { id: "caen", name: "Caen" },
  "le-havre": { id: "le-havre", name: "Le Havre" },
};

const VEHICLE = { id: "vehicle-308", name: "Peugeot 308 Grise", licensePlate: "AB-123-CD", seats: 5, defaultCampusId: "le-havre" };

/**
 * Les allers simples de la 308 le 17 décembre, du dernier fini au premier (findFirstIn rend la première ligne qui
 * passe le filtre ; la requête trie par fin décroissante) : Caen → Le Havre puis Le Havre → Caen.
 */
const TRIPS = [
  makeTrip({ id: "t16", vehicleId: VEHICLE.id, originCampusId: "caen", destinationCampusId: "le-havre", departureTime: dec17(10), estimatedArrivalTime: dec17(11, 15) }),
  makeTrip({ id: "t15", vehicleId: VEHICLE.id, originCampusId: "le-havre", destinationCampusId: "caen", departureTime: dec17(8), estimatedArrivalTime: dec17(9, 15) }),
  makeTrip({ id: "t14", vehicleId: VEHICLE.id, originCampusId: "caen", destinationCampusId: "le-havre", departureTime: dec17(6), estimatedArrivalTime: dec17(7, 15) }),
];

const call = (query: string, id = VEHICLE.id) =>
  positionRoute(new NextRequest(`http://localhost:3002/api/vehicles/${id}/position${query}`), {
    params: Promise.resolve({ id }),
  });

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  resetPrismaMock(db);
  vi.mocked(getSession).mockResolvedValue({
    user: { sub: DRIVER, email: "driver@em-normandie.fr", name: "Conducteur" },
    expires: "2099-01-01T00:00:00.000Z",
  });
  vi.mocked(isAdmin).mockResolvedValue(false);
  db.vehicle.findUnique.mockImplementation(async ({ where }: { where: { id: string } }) => (where.id === VEHICLE.id ? VEHICLE : null));
  db.vehicle.findUniqueOrThrow.mockResolvedValue(VEHICLE);
  db.trip.findFirst.mockImplementation(findFirstIn(TRIPS));
  db.campus.findUniqueOrThrow.mockImplementation(async ({ where }: { where: { id: string } }) => CAMPUSES[where.id]);
  db.vehicleUnavailability.findMany.mockResolvedValue([]);
  db.appSetting.findUnique.mockResolvedValue(null);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("getVehiclePositionAt : où sera le véhicule à l'heure choisie", () => {
  it("le campus du dernier trajet fini à cette heure, avec le nom du véhicule", async () => {
    expect(await getVehiclePositionAt(VEHICLE.id, dec17(9, 30))).toEqual({
      vehicle: { id: VEHICLE.id, name: VEHICLE.name, licensePlate: VEHICLE.licensePlate },
      campus: { id: "caen", name: "Caen" },
    });
    expect((await getVehiclePositionAt(VEHICLE.id, dec17(12)))?.campus.name).toBe("Le Havre");
  });

  it("pendant un trajet, il est encore là d'où le trajet part (le dernier trajet fini compte)", async () => {
    expect((await getVehiclePositionAt(VEHICLE.id, dec17(8, 30)))?.campus.name).toBe("Le Havre");
  });

  it("un trajet qui finit pile à l'heure choisie compte : le véhicule est arrivé", async () => {
    expect((await getVehiclePositionAt(VEHICLE.id, dec17(9, 15)))?.campus.name).toBe("Caen");
  });

  it("sans trajet fini avant : son campus de rattachement", async () => {
    expect((await getVehiclePositionAt(VEHICLE.id, dec17(5)))?.campus.name).toBe("Le Havre");
  });

  it("un véhicule inconnu : null, sans lire ses trajets", async () => {
    expect(await getVehiclePositionAt("inconnu", dec17(12))).toBeNull();
    expect(db.trip.findFirst).not.toHaveBeenCalled();
  });
});

describe("getVehiclePosition : le trajet fini le plus récent, quel que soit son type (défaut 16)", () => {
  // Relevé à l'essai de l'étape 4 : le tri par l'arrivée du retour (NULLS LAST) faisait passer tout aller-retour avant
  // les allers simples, qui n'ont pas de retour ; le 17 décembre à 13 h, la 308 était dite à Caen, et non au Havre.
  const dec14 = (hour: number, minute = 0) => new Date(Date.UTC(2026, 11, 14, hour, minute));
  const ROUND_TRIP_DEC_12_14 = makeTrip({
    id: "t08",
    vehicleId: VEHICLE.id,
    type: "ROUND_TRIP",
    originCampusId: "caen",
    destinationCampusId: "paris",
    returnCampusId: "caen",
    departureTime: new Date(Date.UTC(2026, 11, 12, 7)),
    estimatedArrivalTime: new Date(Date.UTC(2026, 11, 12, 9, 45)),
    returnDepartureTime: dec14(13),
    estimatedReturnArrivalTime: dec14(17, 45),
  });
  const DAY = [...TRIPS, ROUND_TRIP_DEC_12_14];

  beforeEach(() => {
    // Le premier selon l'ordre demandé par la requête, comme Prisma, et non selon l'ordre des lignes
    db.trip.findFirst.mockImplementation(findFirstOrderedIn(DAY));
  });

  it("un aller simple fini après un aller-retour l'emporte", async () => {
    expect(await getVehiclePosition(VEHICLE.id, dec17(12))).toBe("le-havre");
    expect(await getVehiclePosition(VEHICLE.id, dec17(10))).toBe("caen");
    expect(await getVehiclePosition(VEHICLE.id, dec17(8))).toBe("le-havre");
  });

  it("avant les allers simples du jour, l'aller-retour fini le 14 ramène le véhicule à Caen", async () => {
    expect(await getVehiclePosition(VEHICLE.id, dec17(5))).toBe("caen");
    expect(await getVehiclePosition(VEHICLE.id, dec14(17, 45))).toBe("caen");
    expect(await getVehiclePosition(VEHICLE.id, dec14(17))).toBe("le-havre"); // pas encore rentré : rattachement
  });

  it("un aller-retour fini après un aller simple l'emporte aussi", async () => {
    const later = makeTrip({
      id: "rouen",
      vehicleId: VEHICLE.id,
      type: "ROUND_TRIP_OTHER",
      originCampusId: "le-havre",
      destinationCampusId: null,
      returnCampusId: "paris",
      departureTime: dec17(13),
      estimatedArrivalTime: dec17(14),
      returnDepartureTime: dec17(15),
      estimatedReturnArrivalTime: dec17(16),
    });
    db.trip.findFirst.mockImplementation(findFirstOrderedIn([...DAY, later]));
    expect(await getVehiclePosition(VEHICLE.id, dec17(17))).toBe("paris");
  });

  it("le trajet modifié reste écarté des deux lectures", async () => {
    expect(await getVehiclePosition(VEHICLE.id, dec17(12), undefined, "t16")).toBe("caen");
    expect(await getVehiclePosition(VEHICLE.id, dec17(5), undefined, "t08")).toBe("le-havre");
  });

  it("la revérification à l'écriture suit : depuis Le Havre à 13 h, oui ; depuis Caen, non (D62)", async () => {
    db.vehicleUnavailability.findFirst.mockResolvedValue(null);
    await expect(assertVehicleBookable(VEHICLE.id, "le-havre", dec17(12), dec17(13))).resolves.toBeUndefined();
    await expect(assertVehicleBookable(VEHICLE.id, "caen", dec17(12), dec17(13))).rejects.toBeInstanceOf(VehicleNotAtCampusError);
  });
});

describe("GET /api/vehicles/[id]/position", () => {
  it("rend le véhicule, le campus et l'heure lue", async () => {
    const response = await call(`?at=${encodeURIComponent(dec17(9, 30).toISOString())}`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      vehicle: { id: VEHICLE.id, name: VEHICLE.name, licensePlate: VEHICLE.licensePlate },
      campus: { id: "caen", name: "Caen" },
      at: dec17(9, 30).toISOString(),
    });
  });

  it("sans heure : maintenant", async () => {
    const body = await (await call("")).json();
    expect(body.at).toBe(NOW.toISOString());
    expect(body.campus.name).toBe("Le Havre");
  });

  it("heure illisible : 400 VALIDATION_ERROR, sans lecture", async () => {
    for (const at of ["demain", "", "2026-13-45T10:00:00Z"]) {
      const response = await call(`?at=${encodeURIComponent(at)}`);
      expect(response.status).toBe(400);
      expect((await response.json()).error).toBe("VALIDATION_ERROR");
    }
    expect(db.vehicle.findUnique).not.toHaveBeenCalled();
  });

  it("véhicule inconnu : 404 NOT_FOUND", async () => {
    const response = await call("", "inconnu");
    expect(response.status).toBe(404);
    expect((await response.json()).error).toBe("NOT_FOUND");
  });

  it("sans session : 401, sans lecture", async () => {
    vi.mocked(getSession).mockResolvedValue(null);
    expect((await call("")).status).toBe(401);
    expect(db.vehicle.findUnique).not.toHaveBeenCalled();
  });
});

describe("GET /api/vehicles/[id] : le battement, pour les créneaux cliquables du calendrier (D87)", () => {
  const callVehicle = () =>
    vehicleRoute(new NextRequest(`http://localhost:3002/api/vehicles/${VEHICLE.id}`), { params: Promise.resolve({ id: VEHICLE.id }) });

  it("rend le battement réglé par l'admin", async () => {
    db.appSetting.findUnique.mockResolvedValue({ key: "buffer_minutes", value: "45" });
    expect((await (await callVehicle()).json()).bufferMinutes).toBe(45);
  });

  it("30 minutes par défaut", async () => {
    expect((await (await callVehicle()).json()).bufferMinutes).toBe(30);
  });
});
