// src/lib/utils/admin-trip-filters.ts — Les filtres de l'écran /admin/trips (statut, véhicule, date), lus de la même
// façon par la liste (`GET /api/admin/trips`) et par l'export (`GET /api/admin/trips/export`, demande 9 du chantier
// « améliorations et défauts ») : l'export sort ce que les filtres montrent. Fonction pure, testée par les routes
// (tests/admin-trips-list.test.ts, tests/trip-day-filter.test.ts, tests/export-routes.test.ts).

import type { Prisma } from "@/generated/prisma/client";
import { parseDepartureDay } from "./trip-period";

/** Le message d'une date illisible ou qui n'existe pas (400 `VALIDATION_ERROR`). */
export const INVALID_DAY_MESSAGE = "Date invalide : « date » s'écrit AAAA-MM-JJ, et le jour doit exister.";

export interface AdminTripFilters {
  where: Prisma.TripWhereInput;
  /** Un jour est choisi (`date`) : il borne déjà les trajets à une journée. */
  hasDay: boolean;
}

/**
 * - `date` (AAAA-MM-JJ) : les trajets qui partent ce jour-là, à l'heure de Paris (défaut 10) ; illisible :
 *   `"invalid"` (la route répond 400 sans lire la base) ;
 * - `status` : `CANCELLED`, ou toute autre valeur : les non annulés, terminés compris (défaut 12c) ;
 * - `vehicleId` : un véhicule.
 */
export function parseAdminTripFilters(searchParams: URLSearchParams): AdminTripFilters | "invalid" {
  const day = parseDepartureDay(searchParams.get("date"));
  if (day === "invalid") return "invalid";

  const where: Prisma.TripWhereInput = day ? { ...day } : {};

  const status = searchParams.get("status");
  if (status) where.status = status === "CANCELLED" ? "CANCELLED" : { not: "CANCELLED" };

  const vehicleId = searchParams.get("vehicleId");
  if (vehicleId) where.vehicleId = vehicleId;

  return { where, hasDay: day !== null };
}
