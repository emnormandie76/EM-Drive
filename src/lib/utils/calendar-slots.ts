// src/lib/utils/calendar-slots.ts — Les créneaux cliquables du calendrier d'un véhicule (étape 4 du chantier
// « améliorations et défauts » : demande 7, D87). Un clic sur un créneau libre ouvre la réservation préremplie : date
// et heure en vue Semaine (créneaux d'une demi-heure de la grille de 6 h à 23 h), date seule en vue Mois.
// Fonctions pures, testées (tests/calendar-slots.test.ts), à l'heure du navigateur.
//
// Ce n'est qu'une indication (piège 6) : la durée du trajet n'est pas encore connue, et le calendrier ne voit que les
// trajets de la période affichée. La recherche (`getAvailableVehicles`) puis l'écriture (`assertVehicleBookable`, D62)
// décident. Les règles suivent celles du serveur : un trajet occupe `[départ, fin)` et un nouveau trajet
// `[départ, fin + battement)` (`findVehicleConflict`) ; une indisponibilité occupe `[début, fin)`, sans fin elle n'a pas
// de limite (`findVehicleUnavailability`).

import { WEEK_GRID_END_HOUR, WEEK_GRID_START_HOUR, WEEK_HOUR_HEIGHT } from "./calendar";

/** Un créneau de la vue Semaine dure une demi-heure. */
export const SLOT_MINUTES = 30;

const PX_PER_MINUTE = WEEK_HOUR_HEIGHT / 60;

export interface VehicleSchedule {
  /** Trajets non annulés : départ, et fin (arrivée de l'aller, ou du retour). */
  trips: { departure: Date; end: Date }[];
  /** Périodes d'indisponibilité ; `endsAt` null : sans fin. */
  unavailabilities: { startsAt: Date; endsAt: Date | null }[];
  /** Le battement réglé par l'admin (`buffer_minutes`). */
  bufferMinutes: number;
}

/** Ce que la page du calendrier a lu (dates en texte ISO), mis sous la forme que les règles lisent. */
export function toVehicleSchedule(
  trips: { departureTime: string; endTime: string }[],
  unavailabilities: { startsAt: string; endsAt: string | null }[],
  bufferMinutes: number
): VehicleSchedule {
  return {
    trips: trips.map((trip) => ({ departure: new Date(trip.departureTime), end: new Date(trip.endTime) })),
    unavailabilities: unavailabilities.map((period) => ({
      startsAt: new Date(period.startsAt),
      endsAt: period.endsAt ? new Date(period.endsAt) : null,
    })),
    bufferMinutes,
  };
}

/**
 * Un départ à `start` serait-il possible, pour un trajet si court soit-il ? `start` est à venir ; aucun trajet
 * n'occupe `start`, ni ne part avant que le battement soit écoulé (`départ ≤ start + battement`) ; un trajet qui finit
 * pile à `start` laisse partir. De même pour une indisponibilité.
 */
export function canStartAt(start: Date, schedule: VehicleSchedule, now: Date): boolean {
  if (start <= now) return false;
  const bufferEnd = new Date(start.getTime() + schedule.bufferMinutes * 60_000);
  const taken = schedule.trips.some((trip) => trip.departure <= bufferEnd && trip.end > start);
  if (taken) return false;
  return !schedule.unavailabilities.some(
    (period) => period.startsAt <= bufferEnd && (period.endsAt === null || period.endsAt > start)
  );
}

/** L'instant `minutes` après minuit, ce jour-là, à l'heure locale (heure murale, même un jour de changement d'heure). */
const atMinutes = (day: Date, minutes: number) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, minutes);

export interface WeekSlot {
  start: Date;
  /** Position et hauteur dans la colonne du jour, en pixels depuis 6 h (comme `layoutWeekTripBlock`). */
  top: number;
  height: number;
  /** Cliquable : un départ y serait possible (`canStartAt`). */
  bookable: boolean;
}

/** Les créneaux d'une demi-heure de la grille de la vue Semaine (de 6 h 00 à 22 h 30), chacun à sa place. */
export function weekDaySlots(day: Date, schedule: VehicleSchedule, now: Date): WeekSlot[] {
  const slots: WeekSlot[] = [];
  for (let minutes = WEEK_GRID_START_HOUR * 60; minutes < WEEK_GRID_END_HOUR * 60; minutes += SLOT_MINUTES) {
    const start = atMinutes(day, minutes);
    slots.push({
      start,
      top: (minutes - WEEK_GRID_START_HOUR * 60) * PX_PER_MINUTE,
      height: SLOT_MINUTES * PX_PER_MINUTE,
      bookable: canStartAt(start, schedule, now),
    });
  }
  return slots;
}

/**
 * Un jour de la vue Mois est cliquable s'il lui reste au moins un créneau d'une demi-heure libre, de 0 h à 23 h 30 ;
 * le clic ne préremplit que la date, l'heure reste à choisir.
 */
export function isDayBookable(day: Date, schedule: VehicleSchedule, now: Date): boolean {
  for (let minutes = 0; minutes < 24 * 60; minutes += SLOT_MINUTES) {
    if (canStartAt(atMinutes(day, minutes), schedule, now)) return true;
  }
  return false;
}
