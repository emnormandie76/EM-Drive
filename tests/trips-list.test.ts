// tests/trips-list.test.ts — « Mes trajets à venir » filtrés par le serveur (D32) ; trajets d'une période (défaut 6)
// Le tableau de bord prenait les 5 prochains trajets de tout le monde puis gardait ceux de l'appelant.
// Le calendrier d'un véhicule ne lisait que les 20 premiers trajets à venir : ni le trajet en cours, ni les passés.

import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", async () => {
  const { createPrismaMock } = await import("./helpers/prisma-mock");
  return { prisma: createPrismaMock() };
});
vi.mock("@/lib/auth", () => ({ getSession: vi.fn(), isAdmin: vi.fn() }));

import { prisma } from "@/lib/prisma";
import { getSession, isAdmin } from "@/lib/auth";
import { GET as listTripsRoute } from "@/app/api/trips/route";
import { MY_TRIPS_KEY } from "@/hooks/use-trips";
import { resetPrismaMock, type PrismaMock } from "./helpers/prisma-mock";
import { DRIVER, OTHER, makeTrip } from "./helpers/fixtures";
import { matchesWhere } from "./helpers/where-matcher";

const db = prisma as unknown as PrismaMock;
const mineFilter = { OR: [{ driverSub: DRIVER }, { passengers: { some: { userSub: DRIVER } } }] };

function list(query: string) {
  return listTripsRoute(new NextRequest(`http://localhost:3002/api/trips?${query}`));
}

function whereOfLastQuery() {
  return db.trip.findMany.mock.calls.at(-1)?.[0]?.where;
}

beforeEach(() => {
  resetPrismaMock(db);
  db.trip.findMany.mockResolvedValue([]);
  db.trip.count.mockResolvedValue(0);
  vi.mocked(getSession).mockResolvedValue({
    user: { sub: DRIVER, email: "d@em-normandie.fr", name: "Conducteur" },
    expires: "2099-01-01T00:00:00.000Z",
  });
  vi.mocked(isAdmin).mockResolvedValue(false);
});

describe("GET /api/trips?mine=true", () => {
  it("ne garde que les trajets où l'appelant conduit ou voyage, avant la limite", async () => {
    const response = await list("status=upcoming&mine=true&limit=5");
    expect(response.status).toBe(200);
    expect(whereOfLastQuery()).toMatchObject(mineFilter);
    expect(db.trip.findMany.mock.calls[0][0]).toMatchObject({ take: 5 });
    // Le total de la pagination suit le même filtre
    expect(db.trip.count.mock.calls[0][0].where).toMatchObject(mineFilter);
  });

  it("l'identité vient de la session, jamais de la requête", async () => {
    await list(`mine=true&driverSub=${OTHER}&userSub=${OTHER}`);
    expect(JSON.stringify(whereOfLastQuery())).not.toContain(OTHER);
    expect(whereOfLastQuery()).toMatchObject(mineFilter);
  });

  it("sans mine=true, la liste reste celle de tous les trajets", async () => {
    await list("status=upcoming");
    expect(whereOfLastQuery()).not.toHaveProperty("OR");
    expect(JSON.stringify(whereOfLastQuery())).not.toContain(DRIVER);
  });

  it("sans session : 401, aucune lecture", async () => {
    vi.mocked(getSession).mockResolvedValue(null);
    const response = await list("mine=true");
    expect(response.status).toBe(401);
    expect(db.trip.findMany).not.toHaveBeenCalled();
  });
});

describe("GET /api/trips?from&to — les trajets d'une période (calendrier, défaut 6)", () => {
  const FROM = "2026-12-07T00:00:00.000Z";
  const TO = "2026-12-14T00:00:00.000Z";
  const at = (iso: string) => new Date(iso);

  // Un trajet occupe [départ, arrivée de l'aller ou du retour) : il est dans la période s'il la chevauche
  const rows = [
    makeTrip({ id: "en-cours-au-debut", departureTime: at("2026-12-06T22:00:00Z"), estimatedArrivalTime: at("2026-12-07T01:00:00Z") }),
    makeTrip({ id: "fini-pile-au-debut", departureTime: at("2026-12-06T20:00:00Z"), estimatedArrivalTime: at(FROM) }),
    makeTrip({ id: "passe-dans-la-periode", departureTime: at("2026-12-08T09:00:00Z"), estimatedArrivalTime: at("2026-12-08T11:00:00Z") }),
    makeTrip({ id: "en-cours-maintenant", departureTime: at("2026-12-09T11:00:00Z"), estimatedArrivalTime: at("2026-12-09T14:00:00Z") }),
    makeTrip({
      id: "retour-dans-la-periode",
      type: "ROUND_TRIP",
      departureTime: at("2026-12-06T08:00:00Z"),
      estimatedArrivalTime: at("2026-12-06T10:00:00Z"),
      returnDepartureTime: at("2026-12-07T08:00:00Z"),
      estimatedReturnArrivalTime: at("2026-12-07T10:00:00Z"),
    }),
    makeTrip({
      id: "aller-retour-fini-avant",
      type: "ROUND_TRIP",
      departureTime: at("2026-12-05T08:00:00Z"),
      estimatedArrivalTime: at("2026-12-05T10:00:00Z"),
      returnDepartureTime: at("2026-12-06T16:00:00Z"),
      estimatedReturnArrivalTime: at("2026-12-06T18:00:00Z"),
    }),
    makeTrip({ id: "part-juste-avant-la-fin", departureTime: at("2026-12-13T23:30:00Z"), estimatedArrivalTime: at("2026-12-14T02:00:00Z") }),
    makeTrip({
      id: "part-pile-a-la-fin",
      type: "ROUND_TRIP_OTHER",
      departureTime: at(TO),
      estimatedArrivalTime: at("2026-12-14T02:00:00Z"),
      returnDepartureTime: at("2026-12-14T10:00:00Z"),
      estimatedReturnArrivalTime: at("2026-12-14T12:00:00Z"),
    }),
    makeTrip({ id: "annule", status: "CANCELLED", departureTime: at("2026-12-10T09:00:00Z"), estimatedArrivalTime: at("2026-12-10T11:00:00Z") }),
    makeTrip({ id: "autre-vehicule", vehicleId: "vehicle-2", departureTime: at("2026-12-10T09:00:00Z"), estimatedArrivalTime: at("2026-12-10T11:00:00Z") }),
  ];

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(at("2026-12-09T12:00:00Z")); // au milieu de la période : passés, en cours et à venir
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("rend tous les trajets du véhicule qui chevauchent la période : en cours, passés et à venir", async () => {
    const response = await list(`vehicleId=vehicle-1&from=${FROM}&to=${TO}&limit=100`);
    expect(response.status).toBe(200);

    const kept = rows.filter((row) => matchesWhere(row, whereOfLastQuery())).map((row) => row.id);
    expect(kept).toEqual([
      "en-cours-au-debut",
      "passe-dans-la-periode",
      "en-cours-maintenant",
      "retour-dans-la-periode",
      "part-juste-avant-la-fin",
    ]);
  });

  it("le total suit le même filtre, et la limite demandée s'applique", async () => {
    await list(`vehicleId=vehicle-1&from=${FROM}&to=${TO}&limit=100`);
    expect(db.trip.count.mock.calls[0][0].where).toEqual(whereOfLastQuery());
    expect(db.trip.findMany.mock.calls[0][0]).toMatchObject({ take: 100, orderBy: { departureTime: "asc" } });
  });

  it("se combine avec « mes trajets » sans l'écraser", async () => {
    await list(`mine=true&from=${FROM}&to=${TO}`);
    expect(whereOfLastQuery()).toMatchObject(mineFilter);
    expect(whereOfLastQuery()).toHaveProperty("AND");
  });

  it.each([
    ["from sans to", `from=${FROM}`],
    ["to sans from", `to=${TO}`],
    ["date illisible", `from=demain&to=${TO}`],
    ["période vide", `from=${FROM}&to=${FROM}`],
    ["période à l'envers", `from=${TO}&to=${FROM}`],
  ])("période invalide (%s) : 400 VALIDATION_ERROR, aucune lecture", async (_label, query) => {
    const response = await list(query);
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: "VALIDATION_ERROR" });
    expect(db.trip.findMany).not.toHaveBeenCalled();
  });
});

describe("GET /api/trips?status=unfinished — « Mes trajets à venir » garde le trajet en cours (défaut 9)", () => {
  // Le tableau de bord filtrait sur le départ (status=upcoming : départ ≥ maintenant) : pendant son trajet, le
  // conducteur ne le voyait plus. `unfinished` filtre sur la fin : arrivée de l'aller, ou du retour.
  const NOW = new Date("2026-12-09T12:00:00Z");
  const h = (hours: number) => new Date(NOW.getTime() + hours * 3600_000);

  const rows = [
    makeTrip({ id: "fini", departureTime: h(-3), estimatedArrivalTime: h(-1) }),
    makeTrip({ id: "fini-pile-maintenant", departureTime: h(-2), estimatedArrivalTime: NOW }),
    makeTrip({ id: "en-cours", departureTime: h(-1), estimatedArrivalTime: h(1) }),
    makeTrip({
      id: "aller-retour-sur-le-retour",
      type: "ROUND_TRIP",
      departureTime: h(-6),
      estimatedArrivalTime: h(-4),
      returnDepartureTime: h(-1),
      estimatedReturnArrivalTime: h(1),
    }),
    makeTrip({
      id: "aller-retour-fini",
      type: "ROUND_TRIP_OTHER",
      departureTime: h(-8),
      estimatedArrivalTime: h(-6),
      returnDepartureTime: h(-3),
      estimatedReturnArrivalTime: h(-1),
    }),
    makeTrip({ id: "a-venir", departureTime: h(24), estimatedArrivalTime: h(26) }),
    makeTrip({ id: "annule-en-cours", status: "CANCELLED", departureTime: h(-1), estimatedArrivalTime: h(1) }),
  ];

  const kept = () => rows.filter((row) => matchesWhere(row, whereOfLastQuery())).map((row) => row.id);

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("garde le trajet en cours et l'aller-retour sur son retour ; écarte les trajets finis et annulés", async () => {
    const response = await list("status=unfinished");
    expect(response.status).toBe(200);
    expect(kept()).toEqual(["en-cours", "aller-retour-sur-le-retour", "a-venir"]);
    expect(db.trip.findMany.mock.calls[0][0]).toMatchObject({ orderBy: { departureTime: "asc" } });
  });

  it("le tableau de bord le demande, pour l'appelant seulement, cinq au plus", async () => {
    const query = new URL(MY_TRIPS_KEY, "http://localhost:3002").searchParams;
    expect(query.get("status")).toBe("unfinished");
    expect(query.get("mine")).toBe("true");
    expect(query.get("limit")).toBe("5");

    await list(query.toString());
    expect(whereOfLastQuery()).toMatchObject(mineFilter);
    expect(kept()).toEqual(["en-cours", "aller-retour-sur-le-retour", "a-venir"]);
    expect(db.trip.count.mock.calls[0][0].where).toEqual(whereOfLastQuery());
  });

  it("se combine avec une période sans l'écraser", async () => {
    await list(`status=unfinished&from=${h(-48).toISOString()}&to=${h(2).toISOString()}`);
    expect(kept()).toEqual(["en-cours", "aller-retour-sur-le-retour"]);
  });

  it("status=upcoming garde son sens (page Trajets, « À venir ») : départ à venir seulement", async () => {
    await list("status=upcoming");
    expect(kept()).toEqual(["a-venir"]);
  });
});
