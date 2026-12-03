// tests/fleet-stats.test.ts — Les chiffres de l'accueil (demande 1, défaut 12b du chantier « améliorations et
// défauts ») : chaque véhicule compte une fois, selon son statut d'affichage. Le statut « complet » (`fully_booked`),
// jamais calculé par le serveur, n'existe plus.

import { describe, expect, it } from "vitest";
import { computeFleetStats } from "@/lib/utils/fleet-stats";
import type { VehicleDisplayStatus } from "@/hooks/use-vehicles";

const fleet = (...statuses: VehicleDisplayStatus[]) => statuses.map((displayStatus) => ({ displayStatus }));

describe("computeFleetStats", () => {
  it("compte la flotte, les disponibles, ceux en trajet et les indisponibles", () => {
    expect(
      computeFleetStats(fleet("available", "available", "in_trip", "maintenance", "car_booking", "available"))
    ).toEqual({ total: 6, available: 3, inTrip: 1, unavailable: 2 });
  });

  it("maintenance et Car Booking se regroupent en « indisponibles » (D69)", () => {
    expect(computeFleetStats(fleet("maintenance", "car_booking"))).toEqual({
      total: 2,
      available: 0,
      inTrip: 0,
      unavailable: 2,
    });
  });

  it("flotte vide : tout à zéro", () => {
    expect(computeFleetStats([])).toEqual({ total: 0, available: 0, inTrip: 0, unavailable: 0 });
  });

  it("la somme des trois états fait la flotte", () => {
    const stats = computeFleetStats(fleet("available", "in_trip", "maintenance", "car_booking", "in_trip"));
    expect(stats.available + stats.inTrip + stats.unavailable).toBe(stats.total);
  });
});
