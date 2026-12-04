// src/lib/utils/trip-estimate.ts — L'heure estimée de l'étape Recherche de la réservation (demande 5 du chantier
// « améliorations et défauts », D82) et le point de départ du prochain covoiturage (demande 6, D85). Fonctions
// pures, testées, à l'heure du navigateur : l'écran les rappelle à chaque frappe, sans aucun appel.
//
// La durée du trajet se lit une fois par paire départ-destination (route-duration.ts, piège 4) ; tant qu'elle n'est
// pas connue, aucune heure d'arrivée ne s'affiche ni ne part au serveur (défaut 3 : on comptait 1 h en silence).

import { fromLocalFields } from "./local-datetime";
import { formatDayTime, formatDuration, formatTimeAfter } from "./time-text";

export { formatDuration };

/** La durée du trajet, telle que l'écran la connaît. */
export type RouteDuration =
  /** Pas de destination choisie : rien à calculer. */
  | { status: "idle" }
  | { status: "loading" }
  | { status: "known"; minutes: number }
  /** La route d'itinéraire a échoué (429, 502, pas de réponse) : son message. */
  | { status: "unknown"; message: string };

export interface TripEstimateInput {
  /** AAAA-MM-JJ, heure locale */
  departureDate: string;
  /** HH:MM, heure locale */
  departureTime: string;
  isRoundTrip: boolean;
  returnDate: string;
  returnTime: string;
  duration: RouteDuration;
  /** Où l'aller arrive : « Paris », « Rouen » */
  destinationLabel: string;
  /** Où le retour ramène : le campus de départ */
  returnLabel: string;
}

export interface TripEstimate {
  departure: Date | null;
  /** Départ + durée ; null si l'un des deux manque. */
  arrival: Date | null;
  /** Null pour un aller simple, ou si un champ du retour manque. */
  returnDeparture: Date | null;
  returnArrival: Date | null;
  /** « Trajet d'environ 2 h 45 », « Calcul de la durée du trajet… » ; null sinon. */
  durationText: string | null;
  /** La durée n'a pas pu être calculée : l'écran le dit, avec la cause. */
  durationError: string | null;
  /** « Arrivée estimée à Paris : 9 h 45 », sous l'heure de départ. */
  arrivalText: string | null;
  /** « Arrivée estimée à Caen : 20 h 45 », sous l'heure de retour. */
  returnArrivalText: string | null;
  /** Le retour part avant l'arrivée de l'aller (ou avant son départ, si la durée manque). */
  returnError: string | null;
  /** Ce qui empêche de lancer la recherche ; null si elle peut partir. */
  blocker: string | null;
}

/** « Arrivée estimée à Paris : 9 h 45 », avec le jour de l'arrivée s'il n'est pas celui du départ (D81). */
export function arrivalLine(start: Date, end: Date, place: string): string {
  return `Arrivée estimée à ${place} : ${formatTimeAfter(start, end)}`;
}

/** Une durée utilisable : un nombre de minutes fini et positif. */
const knownMinutes = (duration: RouteDuration): number | null =>
  duration.status === "known" && Number.isFinite(duration.minutes) && duration.minutes > 0 ? duration.minutes : null;

const addMinutes = (date: Date, minutes: number) => new Date(date.getTime() + minutes * 60_000);

function durationErrorOf(duration: RouteDuration): string | null {
  if (duration.status === "unknown") {
    const reason = duration.message.trim().replace(/\.$/, "");
    return `L'heure d'arrivée ne peut pas être estimée : la durée du trajet n'a pas pu être calculée (${reason}).`;
  }
  if (duration.status === "known" && knownMinutes(duration) === null) {
    return "L'heure d'arrivée ne peut pas être estimée : la durée du trajet est illisible.";
  }
  return null;
}

/**
 * Les heures estimées d'un trajet saisi : arrivée = départ + durée, retour = départ du retour + la même durée, et le
 * contrôle « le retour part après l'arrivée », avant tout clic. Jamais d'heure sans durée connue.
 */
export function estimateTrip(input: TripEstimateInput): TripEstimate {
  const minutes = knownMinutes(input.duration);
  const departure = fromLocalFields(input.departureDate, input.departureTime);
  const arrival = departure && minutes !== null ? addMinutes(departure, minutes) : null;

  const returnDeparture = input.isRoundTrip ? fromLocalFields(input.returnDate, input.returnTime) : null;

  let returnError: string | null = null;
  if (departure && returnDeparture) {
    if (arrival && returnDeparture <= arrival) {
      returnError = `Le retour doit partir après l'arrivée estimée de l'aller : ${formatDayTime(arrival)}.`;
    } else if (!arrival && returnDeparture <= departure) {
      returnError = "Le retour doit partir après le départ de l'aller.";
    }
  }

  const returnArrival = returnDeparture && minutes !== null && !returnError ? addMinutes(returnDeparture, minutes) : null;

  const durationText =
    input.duration.status === "loading"
      ? "Calcul de la durée du trajet…"
      : minutes !== null
        ? `Trajet d'environ ${formatDuration(minutes)}`
        : null;
  const durationError = durationErrorOf(input.duration);

  let blocker: string | null = null;
  if (!departure) blocker = "Veuillez renseigner la date et l'heure de départ.";
  else if (input.duration.status === "idle") blocker = "Veuillez sélectionner une destination valide.";
  else if (input.duration.status === "loading") blocker = "Calcul de la durée du trajet en cours : réessayez dans un instant.";
  else if (durationError) blocker = durationError;
  else if (input.isRoundTrip && !returnDeparture) blocker = "Veuillez renseigner la date et l'heure de retour.";
  else if (returnError) blocker = returnError;

  return {
    departure,
    arrival,
    returnDeparture,
    returnArrival,
    durationText,
    durationError,
    arrivalText: departure && arrival ? arrivalLine(departure, arrival, input.destinationLabel) : null,
    returnArrivalText: returnDeparture && returnArrival ? arrivalLine(returnDeparture, returnArrival, input.returnLabel) : null,
    returnError,
    blocker,
  };
}

/**
 * À partir de quand chercher le prochain covoiturage (D85) : le début (0 h, heure locale) du jour de départ saisi,
 * s'il est à venir ; sinon null, et le serveur prend « maintenant ». Null aussi sans date ou avec une date
 * illisible : l'adresse de la requête ne change pas à chaque seconde.
 */
export function nextDepartureFrom(departureDate: string, now: Date): string | null {
  const startOfDay = fromLocalFields(departureDate, "00:00");
  if (!startOfDay || startOfDay <= now) return null;
  return startOfDay.toISOString();
}
