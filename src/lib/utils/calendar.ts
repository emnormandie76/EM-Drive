// src/lib/utils/calendar.ts — Règles d'affichage du calendrier d'un véhicule (étape 1 du chantier « améliorations
// et défauts »). Fonctions pures, testées (tests/vehicle-calendar.test.ts) : la période que le calendrier charge
// (défaut 6) et la place d'un trajet dans la grille de 6 h à 23 h de la vue Semaine (défaut 12a).
// Toutes les heures sont celles du navigateur (heure locale).

import { addDays, endOfMonth, endOfWeek, format, isSameDay, startOfDay, startOfMonth, startOfWeek } from "date-fns";
import { fr } from "date-fns/locale";

export type CalendarView = "week" | "month";

/** La grille de la vue Semaine va de 6 h à 23 h. */
export const WEEK_GRID_START_HOUR = 6;
export const WEEK_GRID_END_HOUR = 23;
/** Hauteur d'une heure, en pixels : un pixel par minute. */
export const WEEK_HOUR_HEIGHT = 60;
export const WEEK_GRID_HEIGHT = (WEEK_GRID_END_HOUR - WEEK_GRID_START_HOUR) * WEEK_HOUR_HEIGHT;
/** Hauteur minimale d'un trajet, pour qu'il reste lisible et cliquable. */
export const WEEK_MIN_BLOCK_HEIGHT = 20;

const WEEK_OPTIONS = { weekStartsOn: 1 } as const;
const PX_PER_MINUTE = WEEK_HOUR_HEIGHT / 60;

/**
 * La période affichée, que le calendrier charge en entier : `[from, to)`, de minuit à minuit, heure locale.
 * Semaine : du lundi au lundi suivant. Mois : toute la grille, du lundi de la première semaine au lundi qui suit
 * la dernière.
 */
export function getCalendarRange(view: CalendarView, date: Date): { from: Date; to: Date } {
  if (view === "week") {
    const from = startOfWeek(date, WEEK_OPTIONS);
    return { from, to: addDays(from, 7) };
  }
  const from = startOfWeek(startOfMonth(date), WEEK_OPTIONS);
  const lastDay = startOfDay(endOfWeek(endOfMonth(date), WEEK_OPTIONS));
  return { from, to: addDays(lastDay, 1) };
}

/** Un trajet `[départ, fin)` s'affiche les jours qu'il chevauche ; une fin pile à minuit ne déborde pas. */
export function tripOverlapsDay(departure: Date, end: Date, day: Date): boolean {
  const dayStart = startOfDay(day);
  return departure < addDays(dayStart, 1) && end > dayStart;
}

export interface WeekTripBlock {
  /** Position et hauteur dans la colonne du jour, en pixels depuis 6 h. */
  top: number;
  height: number;
  /** L'heure réelle du départ quand le bloc ne la montre pas à sa place (avant 6 h, ou un autre jour). */
  startLabel: string | null;
  /** L'heure réelle de la fin quand le bloc ne la montre pas à sa place (après 23 h, ou un autre jour). */
  endLabel: string | null;
}

const atHour = (day: Date, hour: number) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour);
const minutesBetween = (a: Date, b: Date) => (b.getTime() - a.getTime()) / 60_000;

/** « 05:30 » le jour même ; « lun. 22:00 » un autre jour. */
function timeLabel(date: Date, day: Date): string {
  return isSameDay(date, day) ? format(date, "HH:mm") : format(date, "EEE HH:mm", { locale: fr });
}

/**
 * La place d'un trajet dans la colonne d'un jour de la vue Semaine, ou `null` s'il n'est pas ce jour-là.
 * Un trajet coupé par la grille le dit : l'heure réelle de son départ ou de sa fin est rendue (défaut 12a). Un
 * trajet tout entier avant 6 h ou après 23 h ne disparaît pas : il s'affiche au bord, avec ses deux heures.
 */
export function layoutWeekTripBlock(departure: Date, end: Date, day: Date): WeekTripBlock | null {
  if (!tripOverlapsDay(departure, end, day)) return null;

  const gridStart = atHour(day, WEEK_GRID_START_HOUR);
  const gridEnd = atHour(day, WEEK_GRID_END_HOUR);
  const visibleStart = departure > gridStart ? departure : gridStart;
  const visibleEnd = end < gridEnd ? end : gridEnd;

  if (visibleEnd <= visibleStart) {
    const beforeGrid = end <= gridStart;
    return {
      top: beforeGrid ? 0 : WEEK_GRID_HEIGHT - WEEK_MIN_BLOCK_HEIGHT,
      height: WEEK_MIN_BLOCK_HEIGHT,
      startLabel: timeLabel(departure, day),
      endLabel: timeLabel(end, day),
    };
  }

  const height = Math.max(minutesBetween(visibleStart, visibleEnd) * PX_PER_MINUTE, WEEK_MIN_BLOCK_HEIGHT);
  const top = Math.min(minutesBetween(gridStart, visibleStart) * PX_PER_MINUTE, WEEK_GRID_HEIGHT - height);

  return {
    top,
    height,
    startLabel: departure < gridStart ? timeLabel(departure, day) : null,
    endLabel: end > gridEnd ? timeLabel(end, day) : null,
  };
}
