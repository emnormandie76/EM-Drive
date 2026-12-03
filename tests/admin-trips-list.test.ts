// tests/admin-trips-list.test.ts — Liste des trajets de l'administration (demande 3 et défaut 12c du chantier
// « améliorations et défauts ») : filtre par véhicule, filtre « non annulés », passagers rendus en entier.

import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", async () => {
  const { createPrismaMock } = await import("./helpers/prisma-mock");
  return { prisma: createPrismaMock() };
});
vi.mock("@/lib/auth", () => ({ getSession: vi.fn(), isAdmin: vi.fn() }));

import { prisma } from "@/lib/prisma";
import { getSession, isAdmin } from "@/lib/auth";
import { GET as listAdminTripsRoute } from "@/app/api/admin/trips/route";
import { resetPrismaMock, type PrismaMock } from "./helpers/prisma-mock";
import { hoursFromNow, makePassenger, makeTrip } from "./helpers/fixtures";
import { matchesWhere } from "./helpers/where-matcher";

const db = prisma as unknown as PrismaMock;

function list(query: string) {
  return listAdminTripsRoute(new NextRequest(`http://localhost:3002/api/admin/trips?${query}`));
}

function whereOfLastQuery() {
  return db.trip.findMany.mock.calls.at(-1)?.[0]?.where;
}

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

describe("GET /api/admin/trips", () => {
  it("filtre par véhicule, pour la liste comme pour le total", async () => {
    const response = await list("vehicleId=vehicle-2&page=1&limit=15");
    expect(response.status).toBe(200);
    expect(whereOfLastQuery()).toMatchObject({ vehicleId: "vehicle-2" });
    expect(db.trip.count.mock.calls[0][0].where).toEqual(whereOfLastQuery());
  });

  it("« Non annulés » (status=SCHEDULED) garde les trajets à venir, en cours et terminés, pas les annulés", async () => {
    await list("status=SCHEDULED");
    const rows = [
      makeTrip({ id: "a-venir" }),
      makeTrip({ id: "en-cours", departureTime: hoursFromNow(-1), estimatedArrivalTime: hoursFromNow(1) }),
      makeTrip({ id: "termine", departureTime: hoursFromNow(-30), estimatedArrivalTime: hoursFromNow(-28) }),
      makeTrip({ id: "annule", status: "CANCELLED" }),
    ];
    expect(rows.filter((row) => matchesWhere(row, whereOfLastQuery())).map((row) => row.id)).toEqual([
      "a-venir",
      "en-cours",
      "termine",
    ]);
  });

  it("rend les passagers de chaque trajet en entier : nom, adresse et qui les a inscrits", async () => {
    const passenger = makePassenger({ addedBy: "DRIVER" });
    db.trip.findMany.mockResolvedValue([{ ...makeTrip({ passengers: [passenger] }), vehicle: { id: "vehicle-1", seats: 5 } }]);
    db.trip.count.mockResolvedValue(1);

    const body = await (await list("page=1")).json();
    expect(body.trips[0].passengers).toEqual([passenger]);
    expect(db.trip.findMany.mock.calls[0][0]).toMatchObject({ include: { passengers: true } });
  });

  it("refuse un non-administrateur (rôle relu en base) : 403, aucune lecture", async () => {
    vi.mocked(isAdmin).mockResolvedValue(false);
    const response = await list("vehicleId=vehicle-1");
    expect(response.status).toBe(403);
    expect(db.trip.findMany).not.toHaveBeenCalled();
  });
});
