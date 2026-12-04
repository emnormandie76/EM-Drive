// src/lib/utils/time-text.ts — Jours, heures et durées tels que les écrans les écrivent (« ven. 4 déc. », « 9 h 45 »,
// « 2 h 45 ») : l'encart de l'accueil (D81), l'heure estimée de la réservation (demande 5) et le prochain départ
// (demande 6). Fonctions pures, à l'heure du navigateur. Les groupes de mots ne se coupent pas en fin de ligne.

import { format, isSameDay } from "date-fns";
import { fr } from "date-fns/locale";

/** Espace insécable : la ligne ne se coupe pas là. */
export const NBSP = String.fromCharCode(0xa0);

/** Un groupe de mots qui ne se coupe pas en fin de ligne. */
export const keepTogether = (text: string) => text.replace(/ /g, NBSP);

/** « ven. 4 déc. » */
export const formatDay = (date: Date) => keepTogether(format(date, "EEE d MMM", { locale: fr }));

/** « 9 h 00 » */
export const formatTime = (date: Date) => keepTogether(format(date, "H 'h' mm"));

/** « ven. 4 déc., 9 h 45 » */
export const formatDayTime = (date: Date) => `${formatDay(date)}, ${formatTime(date)}`;

/** L'heure de `end`, précédée de son jour s'il n'est pas celui de `start` : « 9 h 45 », « sam. 5 déc., 1 h 15 ». */
export const formatTimeAfter = (start: Date, end: Date) => (isSameDay(start, end) ? formatTime(end) : formatDayTime(end));

/** Une durée en minutes : « 45 min », « 1 h », « 2 h 45 », « 1 h 01 ». */
export function formatDuration(minutes: number): string {
  const total = Math.round(minutes);
  if (total < 60) return keepTogether(`${total} min`);
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  return keepTogether(rest === 0 ? `${hours} h` : `${hours} h ${String(rest).padStart(2, "0")}`);
}
