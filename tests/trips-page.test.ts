// tests/trips-page.test.ts — La page Trajets (étape 5 du chantier « améliorations et défauts »).
// Défaut 7 : la page ne montrait que les 20 premiers trajets, sans le dire ; elle dit le total et charge les suivants
// par « Afficher plus » (D94). Demande 8 : filtre par véhicule (D93 : sans boîte de vitesses). Défaut 8 : la route
// rend le campus de retour. Les règles sont des fonctions pures (`trip-list.ts`), rejouées contre la vraie route.

import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", async () => {
  const { createPrismaMock } = await import("./helpers/prisma-mock");
  return { prisma: createPrismaMock() };
});
vi.mock("@/lib/auth", () => ({ getSession: vi.fn(), isAdmin: vi.fn() }));

import { prisma } from "@/lib/prisma";
import { getSession, isAdmin } from "@/lib/auth";
import { GET as listTripsRoute } from "@/app/api/trips/route";
import {
  TRIPS_PAGE_SIZE,
  mergeTripPages,
  tripCountLabel,
  tripsPageKey,
  vehicleFilterOptions,
  type TripListFilters,
} from "@/lib/utils/trip-list";
import { resetPrismaMock, type PrismaMock } from "./helpers/prisma-mock";
import { DRIVER, makeTrip } from "./helpers/fixtures";

const db = prisma as unknown as PrismaMock;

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

const NO_FILTER: TripListFilters = { status: "upcoming", originCampusId: "", vehicleId: "", date: "" };
const page = (pageNumber: number, totalPages: number, ids: string[], total = ids.length) => ({
  trips: ids.map((id) => ({ id })),
  pagination: { page: pageNumber, limit: TRIPS_PAGE_SIZE, total, totalPages },
});

describe("tripsPageKey — l'adresse de chaque tranche de 20 trajets (défaut 7)", () => {
  it("première tranche : le statut, la page 1 et 20 trajets ; les filtres vides ne partent pas", () => {
    expect(TRIPS_PAGE_SIZE).toBe(20);
    expect(tripsPageKey(NO_FILTER, 0, null)).toBe("/api/trips?status=upcoming&page=1&limit=20");
  });

  it("avec les filtres : campus de départ, véhicule (demande 8) et date", () => {
    const filters = { status: "all", originCampusId: "campus-1", vehicleId: "vehicle-2", date: "2026-12-04" };
    expect(tripsPageKey(filters, 0, null)).toBe(
      "/api/trips?status=all&originCampusId=campus-1&vehicleId=vehicle-2&date=2026-12-04&page=1&limit=20"
    );
  });

  it("tranche suivante tant que la précédente n'était pas la dernière", () => {
    expect(tripsPageKey(NO_FILTER, 1, page(1, 2, ["a"]))).toBe("/api/trips?status=upcoming&page=2&limit=20");
    expect(tripsPageKey(NO_FILTER, 2, page(2, 2, ["b"]))).toBeNull();
    expect(tripsPageKey(NO_FILTER, 1, page(1, 0, []))).toBeNull();
  });
});

describe("mergeTripPages — les tranches chargées, le total et « Afficher plus »", () => {
  it("rien de chargé : aucun trajet, rien à afficher en plus", () => {
    expect(mergeTripPages(undefined)).toEqual({ trips: [], total: 0, hasMore: false });
  });

  it("une tranche sur deux : ses trajets, le total, et « Afficher plus »", () => {
    const ids = Array.from({ length: 20 }, (_, i) => `t${i + 1}`);
    expect(mergeTripPages([page(1, 2, ids, 34)])).toEqual({ trips: ids.map((id) => ({ id })), total: 34, hasMore: true });
  });

  it("les deux tranches : tous les trajets, plus de bouton", () => {
    const merged = mergeTripPages([page(1, 2, ["a", "b"], 3), page(2, 2, ["c"], 3)]);
    expect(merged.trips.map((t) => t.id)).toEqual(["a", "b", "c"]);
    expect(merged).toMatchObject({ total: 3, hasMore: false });
  });

  it("un trajet qui glisse d'une tranche à l'autre entre deux lectures n'apparaît qu'une fois", () => {
    const merged = mergeTripPages([page(1, 2, ["a", "b"], 4), page(2, 2, ["b", "c"], 4)]);
    expect(merged.trips.map((t) => t.id)).toEqual(["a", "b", "c"]);
  });

  it("le total vient de la dernière lecture", () => {
    expect(mergeTripPages([page(1, 2, ["a", "b"], 4), page(2, 2, ["c"], 3)]).total).toBe(3);
  });
});

describe("tripCountLabel — le total, en peu de mots", () => {
  it.each([
    [0, "Aucun trajet"],
    [1, "1 trajet"],
    [34, "34 trajets"],
  ])("%i → « %s »", (total, label) => {
    expect(tripCountLabel(total)).toBe(label);
  });
});

describe("vehicleFilterOptions — le filtre par véhicule, comme dans l'admin", () => {
  it("« Tous les véhicules », puis chaque véhicule par sa plaque et son nom, triés par plaque", () => {
    const options = vehicleFilterOptions([
      { id: "v2", name: "Renault Zoé Bleue", licensePlate: "EF-456-GH" },
      { id: "v1", name: "Peugeot 308 Grise", licensePlate: "AB-123-CD" },
    ]);
    expect(options).toEqual([
      { value: "", label: "Tous les véhicules" },
      { value: "v1", label: "AB-123-CD — Peugeot 308 Grise" },
      { value: "v2", label: "EF-456-GH — Renault Zoé Bleue" },
    ]);
  });

  it("sans véhicules lus : « Tous les véhicules » seul", () => {
    expect(vehicleFilterOptions(undefined)).toEqual([{ value: "", label: "Tous les véhicules" }]);
  });
});

describe("GET /api/trips, appelée par la page", () => {
  const callPage = (key: string) => listTripsRoute(new NextRequest(new URL(key, "http://localhost:3002")));

  it("la deuxième tranche saute les 20 premiers trajets, et la réponse dit le total", async () => {
    db.trip.count.mockResolvedValue(34);
    const response = await callPage(tripsPageKey(NO_FILTER, 1, page(1, 2, ["a"], 34))!);
    expect(db.trip.findMany.mock.calls[0][0]).toMatchObject({ skip: 20, take: 20 });
    expect((await response.json()).pagination).toEqual({ page: 2, limit: 20, total: 34, totalPages: 2 });
  });

  it("le filtre par véhicule arrive dans la requête, pour la liste comme pour le total (demande 8)", async () => {
    await callPage(tripsPageKey({ ...NO_FILTER, vehicleId: "vehicle-2" }, 0, null)!);
    expect(db.trip.findMany.mock.calls[0][0].where).toMatchObject({ vehicleId: "vehicle-2" });
    expect(db.trip.count.mock.calls[0][0].where).toEqual(db.trip.findMany.mock.calls[0][0].where);
  });

  it("défaut 8 : chaque trajet vient avec son campus de retour", async () => {
    const row = {
      ...makeTrip({ type: "ROUND_TRIP", returnCampusId: "campus-1" }),
      vehicle: { id: "vehicle-1", seats: 5 },
      returnCampus: { id: "campus-1", name: "Caen" },
    };
    db.trip.findMany.mockResolvedValue([row]);
    db.trip.count.mockResolvedValue(1);

    const body = await (await callPage(tripsPageKey(NO_FILTER, 0, null)!)).json();
    expect(db.trip.findMany.mock.calls[0][0].include).toMatchObject({ returnCampus: true });
    expect(body.trips[0].returnCampus).toEqual({ id: "campus-1", name: "Caen" });
  });
});
