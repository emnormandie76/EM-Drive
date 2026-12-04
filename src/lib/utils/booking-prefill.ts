// src/lib/utils/booking-prefill.ts — Ce que l'adresse de la réservation (/trips/new) préremplit (étape 4 du chantier
// « améliorations et défauts » : demande 7, défaut 5, D87, D88) : le véhicule demandé, le campus de départ, la date et
// l'heure. Fonctions pures, testées (tests/booking-prefill.test.ts), à l'heure du navigateur (piège 5).
//
// Préremplir n'est jamais réserver (piège 6) : une valeur illisible s'ignore, sans erreur ; le véhicule demandé
// repasse par la recherche (`getAvailableVehicles`), puis par `assertVehicleBookable` à l'écriture (D62) ; le campus
// de départ est lu par le serveur (`GET /api/vehicles/[id]/position`), à l'instant que `positionInstant` choisit.

import { fromLocalFields, toLocalFields, todayLocalDate } from "./local-datetime";

export interface BookingPrefill {
  /** Bien formé ; le serveur dit s'il existe (404 : ignoré). */
  vehicleId: string | null;
  /** Bien formé ; l'assistant le garde s'il fait partie des campus. */
  originCampusId: string | null;
  /** AAAA-MM-JJ, heure locale : aujourd'hui ou plus tard. */
  date: string | null;
  /** HH:MM, heure locale : seulement avec une date, à venir, et une heure qui existe ce jour-là. */
  time: string | null;
}

/** Les paramètres d'une adresse : `URLSearchParams`, ou ce que rend `useSearchParams`. */
type ParamReader = { get(name: string): string | null };

/** Un identifiant de la base (cuid, ou `demo-t01`) : lettres, chiffres, tiret et souligné. */
const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

function readId(value: string | null): string | null {
  return value !== null && ID_PATTERN.test(value) ? value : null;
}

/** Une date réelle du calendrier (pas le 30 février), pas encore passée à l'heure locale. */
function readDate(value: string | null, now: Date): string | null {
  const match = value === null ? null : DATE_PATTERN.exec(value);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
  // AAAA-MM-JJ se compare comme du texte
  return value! < todayLocalDate(now) ? null : value;
}

/**
 * Une heure HH:MM de ce jour-là, à venir. Une heure qui n'existe pas à l'heure locale (de 2 h à 3 h, le jour du
 * passage à l'heure d'été) serait décalée par le navigateur : elle s'ignore.
 */
function readTime(value: string | null, date: string | null, now: Date): string | null {
  if (!date || value === null || !TIME_PATTERN.test(value)) return null;
  const instant = fromLocalFields(date, value);
  if (!instant || instant <= now) return null;
  const fields = toLocalFields(instant);
  return fields.date === date && fields.time === value ? value : null;
}

/** Lit l'adresse de la réservation ; ce qui est illisible, passé ou mal formé vaut `null`. */
export function parseBookingPrefill(params: ParamReader, now: Date): BookingPrefill {
  const date = readDate(params.get("date"), now);
  return {
    vehicleId: readId(params.get("vehicleId")),
    originCampusId: readId(params.get("originCampusId")),
    date,
    time: readTime(params.get("time"), date, now),
  };
}

/** Quand lire la position du véhicule : à l'heure choisie (`time`), au début du jour choisi (`day`), ou maintenant. */
export type PositionInstantKind = "time" | "day" | "now";

/**
 * L'instant où le serveur lit le campus du véhicule (D88), une fois, à l'ouverture : la date et l'heure de l'adresse
 * (vue Semaine) ; une date seule (vue Mois) : le début de ce jour, heure locale, ou maintenant si c'est aujourd'hui ;
 * sans date (bouton « Réserver » d'une carte) : maintenant.
 */
export function positionInstant(prefill: BookingPrefill, now: Date): { at: Date; kind: PositionInstantKind } {
  if (prefill.date && prefill.time) {
    const at = fromLocalFields(prefill.date, prefill.time);
    if (at) return { at, kind: "time" };
  }
  if (prefill.date) {
    const startOfDay = fromLocalFields(prefill.date, "00:00");
    if (startOfDay && startOfDay > now) return { at: startOfDay, kind: "day" };
  }
  return { at: now, kind: "now" };
}

/**
 * L'adresse de la réservation préremplie : depuis le calendrier (D87 : date et heure en vue Semaine, date seule en vue
 * Mois) ou une carte de l'accueil (défaut 5 : le véhicule et son campus).
 */
export function buildBookingHref(input: { vehicleId: string; originCampusId?: string; date?: string; time?: string }): string {
  const query = new URLSearchParams({ vehicleId: input.vehicleId });
  if (input.originCampusId) query.set("originCampusId", input.originCampusId);
  if (input.date) query.set("date", input.date);
  if (input.date && input.time) query.set("time", input.time);
  return `/trips/new?${query}`;
}

/**
 * Les campus proposés à l'ouverture de la réservation : le départ demandé s'il fait partie des campus, sinon le
 * premier ; la destination, le premier campus différent du départ (avant : toujours le deuxième, même quand c'était le
 * départ demandé). Null sans campus.
 */
export function initialCampusChoice(
  campusIds: string[],
  wantedOrigin: string | null | undefined
): { origin: string; destination: string } | null {
  if (campusIds.length === 0) return null;
  const origin = wantedOrigin && campusIds.includes(wantedOrigin) ? wantedOrigin : campusIds[0];
  const destination = campusIds.find((id) => id !== origin) ?? origin;
  return { origin, destination };
}
