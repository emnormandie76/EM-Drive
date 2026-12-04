// tests/trip-day-filter.test.ts — Le filtre « date du trajet » compte le jour à l'heure de Paris (défaut 10 du chantier
// « améliorations et défauts », piège 5). Les deux routes analysaient « 2026-12-04 » en UTC puis prenaient le jour au
// fuseau du serveur (`setHours`) : sur Vercel (UTC), un trajet parti entre 0 h et 1 h, heure de Paris (2 h l'été),
// était rangé à la veille. Sur le poste (Paris), l'ancien code donnait le bon jour : le défaut se voit avec TZ=UTC ou
// TZ=America/New_York, comme dans la CI. Le nouveau calcul ne dépend pas du fuseau du serveur.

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
import { GET as listAdminTripsRoute } from "@/app/api/admin/trips/route";
import { parisDayRange } from "@/lib/utils/paris-day";
import { resetPrismaMock, type PrismaMock } from "./helpers/prisma-mock";
import { makeTrip } from "./helpers/fixtures";
import { matchesWhere } from "./helpers/where-matcher";

const db = prisma as unknown as PrismaMock;
const at = (iso: string) => new Date(iso);

beforeEach(() => {
  resetPrismaMock(db);
  db.trip.findMany.mockResolvedValue([]);
  db.trip.count.mockResolvedValue(0);
  vi.mocked(getSession).mockResolvedValue({
    user: { sub: "admin-id", email: "admin@em-normandie.fr", name: "Admin" },
    expires: "2099-01-01T00:00:00.000Z",
  });
  vi.mocked(isAdmin).mockResolvedValue(true);
});

describe("parisDayRange — le jour civil à Paris, en instants UTC", () => {
  it("hiver (UTC + 1) : du 3 décembre 23 h 00 UTC au 4 décembre 23 h 00 UTC", () => {
    expect(parisDayRange("2026-12-04")).toEqual({ start: at("2026-12-03T23:00:00Z"), end: at("2026-12-04T23:00:00Z") });
  });

  it("été (UTC + 2) : du 13 juillet 22 h 00 UTC au 14 juillet 22 h 00 UTC", () => {
    expect(parisDayRange("2026-07-14")).toEqual({ start: at("2026-07-13T22:00:00Z"), end: at("2026-07-14T22:00:00Z") });
  });

  it("passage à l'heure d'été : une journée de 23 heures", () => {
    expect(parisDayRange("2026-03-29")).toEqual({ start: at("2026-03-28T23:00:00Z"), end: at("2026-03-29T22:00:00Z") });
  });

  it("passage à l'heure d'hiver : une journée de 25 heures", () => {
    expect(parisDayRange("2026-10-25")).toEqual({ start: at("2026-10-24T22:00:00Z"), end: at("2026-10-25T23:00:00Z") });
  });

  it("changement d'année", () => {
    expect(parisDayRange("2026-12-31")).toEqual({ start: at("2026-12-30T23:00:00Z"), end: at("2026-12-31T23:00:00Z") });
    expect(parisDayRange("2027-01-01")).toEqual({ start: at("2026-12-31T23:00:00Z"), end: at("2027-01-01T23:00:00Z") });
  });

  it.each([
    ["jour qui n'existe pas", "2026-02-30"],
    ["mois 13", "2026-13-01"],
    ["format français", "04/12/2026"],
    ["jour sur un chiffre", "2026-12-4"],
    ["date et heure", "2026-12-04T10:00:00Z"],
    ["texte", "demain"],
    ["vide", ""],
  ])("%s (« %s ») : null", (_label, day) => {
    expect(parisDayRange(day)).toBeNull();
  });
});

// Le 4 décembre (hiver) : la journée de Paris va de 2026-12-03T23:00Z à 2026-12-04T23:00Z
const winterRows = [
  makeTrip({ id: "veille-23h30", departureTime: at("2026-12-03T22:30:00Z"), estimatedArrivalTime: at("2026-12-03T23:45:00Z") }),
  makeTrip({ id: "minuit-pile", departureTime: at("2026-12-03T23:00:00Z"), estimatedArrivalTime: at("2026-12-04T00:15:00Z") }),
  makeTrip({ id: "0h30", departureTime: at("2026-12-03T23:30:00Z"), estimatedArrivalTime: at("2026-12-04T00:45:00Z") }),
  makeTrip({ id: "midi", departureTime: at("2026-12-04T11:00:00Z"), estimatedArrivalTime: at("2026-12-04T12:15:00Z") }),
  makeTrip({ id: "23h30", departureTime: at("2026-12-04T22:30:00Z"), estimatedArrivalTime: at("2026-12-04T23:45:00Z") }),
  makeTrip({ id: "lendemain-minuit", departureTime: at("2026-12-04T23:00:00Z"), estimatedArrivalTime: at("2026-12-05T00:15:00Z") }),
  makeTrip({ id: "lendemain-0h30", departureTime: at("2026-12-04T23:30:00Z"), estimatedArrivalTime: at("2026-12-05T00:45:00Z") }),
];

// Le 14 juillet (été) : de 2026-07-13T22:00Z à 2026-07-14T22:00Z
const summerRows = [
  makeTrip({ id: "veille-23h30", departureTime: at("2026-07-13T21:30:00Z"), estimatedArrivalTime: at("2026-07-13T22:45:00Z") }),
  makeTrip({ id: "1h30", departureTime: at("2026-07-13T23:30:00Z"), estimatedArrivalTime: at("2026-07-14T00:45:00Z") }),
  makeTrip({ id: "23h59", departureTime: at("2026-07-14T21:59:00Z"), estimatedArrivalTime: at("2026-07-14T23:00:00Z") }),
  makeTrip({ id: "lendemain-0h30", departureTime: at("2026-07-14T22:30:00Z"), estimatedArrivalTime: at("2026-07-14T23:45:00Z") }),
];

const routes = [
  ["GET /api/trips", (query: string) => listTripsRoute(new NextRequest(`http://localhost:3002/api/trips?${query}`))],
  ["GET /api/admin/trips", (query: string) => listAdminTripsRoute(new NextRequest(`http://localhost:3002/api/admin/trips?${query}`))],
] as const;

describe.each(routes)("%s?date= — le jour de Paris, quel que soit le fuseau du serveur (défaut 10)", (_name, list) => {
  const kept = (rows: ReturnType<typeof makeTrip>[]) => {
    const where = db.trip.findMany.mock.calls.at(-1)?.[0]?.where;
    return rows.filter((row) => matchesWhere(row, where)).map((row) => row.id);
  };

  it("hiver : de 0 h à minuit, heure de Paris ; le trajet de 0 h 30 n'est plus rangé à la veille", async () => {
    const response = await list("date=2026-12-04");
    expect(response.status).toBe(200);
    expect(kept(winterRows)).toEqual(["minuit-pile", "0h30", "midi", "23h30"]);
  });

  it("été : le trajet de 1 h 30, heure de Paris, est bien du 14 juillet", async () => {
    await list("date=2026-07-14");
    expect(kept(summerRows)).toEqual(["1h30", "23h59"]);
  });

  it("le total suit le même filtre", async () => {
    await list("date=2026-12-04");
    expect(db.trip.count.mock.calls[0][0].where).toEqual(db.trip.findMany.mock.calls[0][0].where);
  });

  it.each([
    ["jour qui n'existe pas", "2026-02-30"],
    ["format français", "04%2F12%2F2026"],
    ["texte", "demain"],
  ])("date illisible (%s) : 400 VALIDATION_ERROR, aucune lecture", async (_label, value) => {
    const response = await list(`date=${value}`);
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: "VALIDATION_ERROR" });
    expect(db.trip.findMany).not.toHaveBeenCalled();
  });

  it("date vide : pas de filtre de jour", async () => {
    const response = await list("date=");
    expect(response.status).toBe(200);
    expect(kept(winterRows)).toHaveLength(winterRows.length);
  });
});

describe("GET /api/trips : la date se combine avec le statut au lieu de l'écraser", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(at("2026-12-04T12:00:00Z")); // 13 h à Paris
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("« À venir » et le 4 décembre : les trajets de ce jour qui ne sont pas encore partis", async () => {
    await listTripsRoute(new NextRequest("http://localhost:3002/api/trips?status=upcoming&date=2026-12-04"));
    const where = db.trip.findMany.mock.calls[0][0].where;
    expect(winterRows.filter((row) => matchesWhere(row, where)).map((row) => row.id)).toEqual(["23h30"]);
  });

  it("« Passés » et le 4 décembre : les trajets de ce jour déjà partis", async () => {
    await listTripsRoute(new NextRequest("http://localhost:3002/api/trips?status=past&date=2026-12-04"));
    const where = db.trip.findMany.mock.calls[0][0].where;
    expect(winterRows.filter((row) => matchesWhere(row, where)).map((row) => row.id)).toEqual(["minuit-pile", "0h30", "midi"]);
  });
});
