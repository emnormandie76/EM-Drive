// src/lib/utils/fleet-stats.ts — Les chiffres de l'état de la flotte, sur l'accueil (demande 1 et défaut 12b du
// chantier « améliorations et défauts »). Fonction pure, testée (tests/fleet-stats.test.ts).

import type { VehicleDisplayStatus } from "@/hooks/use-vehicles";

export interface FleetStats {
  total: number;
  available: number;
  inTrip: number;
  /** Maintenance et réservations Car Booking, regroupées (D69). */
  unavailable: number;
}

/** Chaque véhicule compte une fois, selon son statut d'affichage, calculé par le serveur à l'instant présent. */
export function computeFleetStats(vehicles: ReadonlyArray<{ displayStatus: VehicleDisplayStatus }>): FleetStats {
  const count = (...statuses: VehicleDisplayStatus[]) =>
    vehicles.filter((vehicle) => statuses.includes(vehicle.displayStatus)).length;

  return {
    total: vehicles.length,
    available: count("available"),
    inTrip: count("in_trip"),
    unavailable: count("maintenance", "car_booking"),
  };
}
