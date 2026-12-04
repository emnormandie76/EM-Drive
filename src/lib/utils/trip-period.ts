// src/lib/utils/trip-period.ts — Les trajets d'une période (calendrier d'un véhicule, défaut 6 du chantier
// « améliorations et défauts »), les trajets pas encore finis (accueil, défaut 9) et ceux qui partent un jour donné,
// à l'heure de Paris (défaut 10). Fonctions pures : la lecture des paramètres et les filtres Prisma.

import type { Prisma } from "@/generated/prisma/client";
import { parisDayRange } from "./paris-day";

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
 * Le filtre « date du trajet » (`date`, AAAA-MM-JJ) : les trajets qui partent ce jour-là, **à l'heure de Paris**
 * (défaut 10). Le jour se calculait au fuseau du serveur, UTC sur Vercel : un départ entre 0 h et 1 h (2 h l'été)
 * était rangé à la veille.
 * - absent ou vide : `null`, pas de filtre ;
 * - un jour qui existe : le filtre, départ dans `[0 h, minuit suivant)` ;
 * - sinon : `"invalid"` (la route répond 400, au lieu d'ignorer le filtre en silence).
 * À combiner par `AND` : il ne doit pas écraser le filtre de statut (« À venir », « Passés »), qui porte aussi sur
 * le départ.
 */
export function parseDepartureDay(dateStr: string | null): Prisma.TripWhereInput | null | "invalid" {
  if (!dateStr) return null;
  const day = parisDayRange(dateStr);
  if (!day) return "invalid";
  return { departureTime: { gte: day.start, lt: day.end } };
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
