// src/lib/utils/trip-card.ts — La carte d'un trajet de la page Trajets (étape 5 du chantier « améliorations et
// défauts »). Fonctions pures, testées (tests/trip-card.test.ts), à l'heure du navigateur :
// - le badge de temps (défaut 12d) : « En cours » du départ à la fin du trajet ; il disait « Passé » dès le départ ;
// - les lignes de la carte : le lieu d'arrivée du retour (défaut 8, `tripReturnPlace`) et les heures écrites comme
//   ailleurs (D81) : « 9 h 45 », précédée du jour quand il change.

import { format } from "date-fns";
import { fr } from "date-fns/locale";
import { formatTime, formatTimeAfter, keepTogether } from "./time-text";
import { tripReturnPlace } from "./trip-places";

/** Ce que la carte lit d'un trajet de `GET /api/trips` (dates en ISO). */
export interface TripCardView {
  type: "ONE_WAY" | "ROUND_TRIP" | "ROUND_TRIP_OTHER";
  status: "SCHEDULED" | "CANCELLED";
  originCampus: { name: string };
  destinationCampus: { name: string } | null;
  destinationOtherLabel: string | null;
  returnCampus?: { name: string } | null;
  departureTime: string;
  estimatedArrivalTime: string;
  returnDepartureTime: string | null;
  estimatedReturnArrivalTime: string | null;
}

export type TripTimeBadge = "À venir" | "En cours" | "Passé";

/**
 * Où en est le trajet à `now` (défaut 12d), comme `getTripDisplayStatus` : « À venir » avant le départ, « En cours »
 * du départ à la fin (arrivée du retour pour un aller-retour, journée sur place comprise), « Passé » ensuite. Rien
 * pour un trajet annulé : la carte dit déjà « Annulé ».
 */
export function tripTimeBadge(trip: TripCardView, now: Date): TripTimeBadge | null {
  if (trip.status === "CANCELLED") return null;
  const departure = new Date(trip.departureTime);
  const end = new Date(trip.estimatedReturnArrivalTime ?? trip.estimatedArrivalTime);
  if (now < departure) return "À venir";
  return now < end ? "En cours" : "Passé";
}

/** Un bout de ligne : « 9 h 45 » (ou « mer. 9 déc., 2 h 15 ») et le lieu. */
export interface TripCardStop {
  time: string;
  place: string;
}

/** L'aller, ou le retour : d'où, vers où. */
export interface TripCardLeg {
  from: TripCardStop;
  to: TripCardStop;
}

export interface TripCardDescription {
  /** Le jour du départ, en titre : « vendredi 4 décembre ». */
  day: string;
  /** L'aller, puis le retour s'il y en a un. */
  legs: TripCardLeg[];
}

/**
 * Les lignes de la carte. Le jour du départ est en titre ; une autre heure porte son jour s'il change : l'arrivée de
 * l'aller et le départ du retour par rapport au départ, l'arrivée du retour par rapport au départ du retour (D81).
 */
export function describeTripCard(trip: TripCardView): TripCardDescription {
  const departure = new Date(trip.departureTime);
  const arrival = new Date(trip.estimatedArrivalTime);
  const destination = trip.destinationCampus?.name || trip.destinationOtherLabel || "Destination inconnue";

  const legs: TripCardLeg[] = [
    {
      from: { time: formatTime(departure), place: trip.originCampus.name },
      to: { time: formatTimeAfter(departure, arrival), place: destination },
    },
  ];

  const returnPlace = tripReturnPlace(trip);
  if (returnPlace && trip.returnDepartureTime && trip.estimatedReturnArrivalTime) {
    const returnDeparture = new Date(trip.returnDepartureTime);
    legs.push({
      from: { time: formatTimeAfter(departure, returnDeparture), place: destination },
      to: { time: formatTimeAfter(returnDeparture, new Date(trip.estimatedReturnArrivalTime)), place: returnPlace },
    });
  }

  return { day: keepTogether(format(departure, "EEEE d MMMM", { locale: fr })), legs };
}
