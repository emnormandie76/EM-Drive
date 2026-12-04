// src/lib/utils/admin-trip-times.ts — Les heures estimées de la modale admin d'un trajet (AdminEditTripModal), défaut
// 13 du chantier « améliorations et défauts » (D90 ; règle de D86 retenue par le propriétaire, D97). Fonctions pures,
// testées (tests/admin-trip-times.test.ts), à l'heure du navigateur.
//
// La modale lisait l'itinéraire dès son ouverture (un appel à OpenRouteService, service à quota, 20 calculs par
// minute et par personne, D44) et comptait 1 h quand il échouait, sans le dire : un admin enregistrait une arrivée
// fausse. Désormais :
// - tant que le départ et la destination sont ceux du trajet, ses durées enregistrées servent (aller et retour, comme
//   « Modifier les horaires », D61) : aucun appel ;
// - quand ils changent, la durée se lit une fois par paire (`loadRouteMinutes`, par `useRouteDuration`) ;
// - si elle manque, aucune heure n'est inventée : la modale dit la cause, propose « Réessayer le calcul » quand
//   l'itinéraire a échoué, et l'enregistrement est bloqué.

import type { LngLat } from "./route-duration";
import { estimateTrip, type RouteDuration, type TripEstimate } from "./trip-estimate";

/** Ce que la modale sait du trajet enregistré (`AdminTrip`) : ses lieux et ses quatre heures, en ISO. */
export interface AdminTripRecord {
  originCampusId: string;
  destinationCampusId: string | null;
  destinationOtherLat: number | null;
  destinationOtherLng: number | null;
  departureTime: string;
  estimatedArrivalTime: string;
  returnDepartureTime: string | null;
  estimatedReturnArrivalTime: string | null;
}

export interface CampusPoint {
  id: string;
  longitude: number;
  latitude: number;
}

/** D'où vient la durée du trajet saisi dans la modale. */
export type AdminDurationSource =
  /** Départ et destination du trajet : ses durées enregistrées, en minutes (aller, retour). */
  | { kind: "stored"; minutes: number; returnMinutes: number }
  /** Une autre paire : la durée se lit par l'itinéraire (une fois par paire). */
  | { kind: "route"; origin: LngLat; destination: LngLat }
  /** Une autre paire, mais les campus ne sont pas encore chargés. */
  | { kind: "waiting" }
  /** Aucune durée possible : la cause, en minuscules (elle s'insère dans une phrase). */
  | { kind: "missing"; message: string };

/** Minutes écoulées entre deux instants ISO ; null si l'un manque ou si la durée n'est pas positive. */
function minutesBetween(start: string | null, end: string | null): number | null {
  if (!start || !end) return null;
  const minutes = (new Date(end).getTime() - new Date(start).getTime()) / 60_000;
  return Number.isFinite(minutes) && minutes > 0 ? minutes : null;
}

/**
 * La source de la durée : les durées enregistrées tant que le départ et la destination sont ceux du trajet (une
 * adresse « Autre » garde les coordonnées du trajet, la modale ne les change pas) ; sinon l'itinéraire de la nouvelle
 * paire, ou la cause qui l'empêche.
 * `chosen.destinationCampusId` vide veut dire « Autre destination ».
 */
export function adminDurationSource(
  trip: AdminTripRecord,
  chosen: { originCampusId: string; destinationCampusId: string },
  campuses: CampusPoint[] | undefined
): AdminDurationSource {
  const samePlaces =
    chosen.originCampusId === trip.originCampusId && (chosen.destinationCampusId || null) === (trip.destinationCampusId || null);
  const storedMinutes = minutesBetween(trip.departureTime, trip.estimatedArrivalTime);
  if (samePlaces && storedMinutes !== null) {
    const storedReturn = minutesBetween(trip.returnDepartureTime, trip.estimatedReturnArrivalTime);
    return { kind: "stored", minutes: storedMinutes, returnMinutes: storedReturn ?? storedMinutes };
  }

  if (!chosen.originCampusId) return { kind: "missing", message: "choisissez un campus de départ" };
  if (chosen.destinationCampusId && chosen.destinationCampusId === chosen.originCampusId) {
    return { kind: "missing", message: "le départ et la destination sont le même campus" };
  }

  // Une adresse « Autre » : seulement celle du trajet, dont la modale connaît les coordonnées
  let otherDestination: LngLat | null = null;
  if (!chosen.destinationCampusId) {
    if (trip.destinationCampusId !== null || trip.destinationOtherLat === null || trip.destinationOtherLng === null) {
      return { kind: "missing", message: "la destination saisie n'a pas de coordonnées : choisissez un campus" };
    }
    otherDestination = [trip.destinationOtherLng, trip.destinationOtherLat];
  }

  if (!campuses) return { kind: "waiting" };
  const originCampus = campuses.find((c) => c.id === chosen.originCampusId);
  if (!originCampus) return { kind: "missing", message: "le campus de départ est inconnu" };
  const origin: LngLat = [originCampus.longitude, originCampus.latitude];

  if (otherDestination) return { kind: "route", origin, destination: otherDestination };

  const destinationCampus = campuses.find((c) => c.id === chosen.destinationCampusId);
  if (!destinationCampus) return { kind: "missing", message: "le campus de destination est inconnu" };
  return { kind: "route", origin, destination: [destinationCampus.longitude, destinationCampus.latitude] };
}

export interface AdminTripEstimateInput {
  source: AdminDurationSource;
  /** La durée lue par l'itinéraire (`useRouteDuration`) ; ne compte que pour une source « route ». */
  route: RouteDuration;
  /** AAAA-MM-JJ et HH:MM, heure locale */
  departureDate: string;
  departureTime: string;
  isRoundTrip: boolean;
  returnDate: string;
  returnTime: string;
  /** Où l'aller arrive ; où le retour ramène. */
  destinationLabel: string;
  returnLabel: string;
}

/**
 * Les heures de la modale, par `estimateTrip` (les mêmes règles et les mêmes textes que la réservation) : arrivée =
 * départ + durée ; retour = départ du retour + sa durée ; sans durée connue, aucune heure, et `blocker` dit pourquoi
 * l'enregistrement ne part pas.
 */
export function adminTripEstimate(input: AdminTripEstimateInput): TripEstimate {
  const { source } = input;
  let duration: RouteDuration;
  let returnDuration: RouteDuration | undefined;
  switch (source.kind) {
    case "stored":
      duration = { status: "known", minutes: source.minutes };
      returnDuration = { status: "known", minutes: source.returnMinutes };
      break;
    case "route":
      duration = input.route.status === "idle" ? { status: "loading" } : input.route;
      break;
    case "waiting":
      duration = { status: "loading" };
      break;
    case "missing":
      duration = { status: "unknown", message: source.message };
      break;
  }

  return estimateTrip({
    departureDate: input.departureDate,
    departureTime: input.departureTime,
    isRoundTrip: input.isRoundTrip,
    returnDate: input.returnDate,
    returnTime: input.returnTime,
    duration,
    returnDuration,
    destinationLabel: input.destinationLabel,
    returnLabel: input.returnLabel,
  });
}
