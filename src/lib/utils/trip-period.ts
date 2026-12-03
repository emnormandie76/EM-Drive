// src/lib/utils/trip-period.ts — Les trajets d'une période (calendrier d'un véhicule, défaut 6 du chantier
// « améliorations et défauts ») et les trajets pas encore finis (accueil, défaut 9). Fonctions pures : la lecture
// des paramètres et les filtres Prisma.

import type { Prisma } from "@/generated/prisma/client";

export interface TripPeriod {
  from: Date;
  to: Date;
}

/**
 * Lit `from` et `to` (dates ISO) dans l'adresse.
 * - aucun des deux : `null`, pas de filtre ;
 * - les deux, lisibles, et `from` avant `to` : la période ;
 * - sinon : `"invalid"` (la route répond 400).
 */
export function parseTripPeriod(fromStr: string | null, toStr: string | null): TripPeriod | null | "invalid" {
  if (fromStr === null && toStr === null) return null;
  if (fromStr === null || toStr === null) return "invalid";

  const from = new Date(fromStr);
  const to = new Date(toStr);
  if (isNaN(from.getTime()) || isNaN(to.getTime()) || from >= to) return "invalid";

  return { from, to };
}

/**
 * Un trajet occupe `[départ, arrivée de l'aller ou du retour selon le type)` : il est dans la période s'il la
 * chevauche, qu'il soit passé, en cours ou à venir. Deux créneaux qui se touchent ne se chevauchent pas, comme pour
 * les conflits (`findVehicleConflict`). À combiner par `AND`, pour ne pas écraser un autre filtre.
 */
export function tripOverlapsPeriodWhere({ from, to }: TripPeriod): Prisma.TripWhereInput[] {
  return [{ departureTime: { lt: to } }, tripNotEndedWhere(from)];
}

/**
 * Les trajets qui ne sont pas finis à l'instant `now` : en cours ou à venir (« Mes trajets à venir », défaut 9).
 * La fin est l'arrivée de l'aller, ou du retour pour un aller-retour ; un trajet qui finit à `now` est fini, comme
 * dans `getTripDisplayStatus`. À combiner par `AND`, pour ne pas écraser le filtre « mes trajets » (`OR`).
 */
export function tripNotEndedWhere(now: Date): Prisma.TripWhereInput {
  return {
    OR: [
      { type: "ONE_WAY", estimatedArrivalTime: { gt: now } },
      { type: { in: ["ROUND_TRIP", "ROUND_TRIP_OTHER"] }, estimatedReturnArrivalTime: { gt: now } },
    ],
  };
}
