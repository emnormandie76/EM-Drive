// src/components/trips/trip-request.ts — Ce que l'assistant de réservation envoie au serveur (étape 3 du chantier
// « améliorations et défauts »). Fonctions pures (et une lecture par `fetchJson`), testées sans DOM :
//   - le corps de POST /api/trips (défaut 1 : une adresse « Autre » partait en ROUND_TRIP, sans coordonnées) ;
//   - les paramètres de la recherche (défaut 2 : la destination n'était pas envoyée, les covoiturages suggérés ne la
//     filtraient pas) ;
//   - la recherche elle-même, qui rend le message du serveur en cas d'erreur (défaut 4).
// L'identité de l'appelant n'est jamais envoyée : le serveur la lit dans la session.

import { fetchJson } from "@/lib/utils/fetch-json";
import type { NextTripView } from "@/lib/utils/next-trip";
import type { AvailableVehicle, TripSearchParams } from "./StepSearch";

/** Une personne choisie dans l'annuaire : son sub et son adresse ; le serveur relit son nom dans l'annuaire (D24). */
export interface ChosenPerson {
  sub: string;
  email: string;
}

export interface CreateTripOptions {
  comment: string;
  /** Conducteur choisi par un admin ; absent, l'appelant conduit. */
  driver?: ChosenPerson;
  passengers: ChosenPerson[];
}

/** Réponse de GET /api/vehicles/availability (dates en texte ISO, comme toute réponse JSON). */
export interface AvailabilityResponse {
  availableVehicles: AvailableVehicle[];
  /** Les covoiturages suggérés, décrits comme l'encart de l'accueil (`NextTripSummary`). */
  suggestedTrips: NextTripView[];
}

/** Une destination « Autre » : pas de campus, une adresse avec ses coordonnées. */
const isOtherDestination = (params: TripSearchParams) => !params.destinationCampusId;

/**
 * Le corps de POST /api/trips. Une adresse « Autre » est toujours un aller-retour prolongé (`ROUND_TRIP_OTHER`),
 * avec son libellé et ses coordonnées ; le retour ramène au campus de départ, que la position du véhicule lit
 * ensuite (`getVehiclePosition`).
 */
export function buildCreateTripPayload(params: TripSearchParams, vehicle: AvailableVehicle, options: CreateTripOptions) {
  const other = isOtherDestination(params);
  const type = other ? "ROUND_TRIP_OTHER" : params.isRoundTrip ? "ROUND_TRIP" : "ONE_WAY";
  const hasReturn = type !== "ONE_WAY";

  return {
    vehicleId: vehicle.id,
    type,
    originCampusId: params.originCampusId,
    destinationCampusId: other ? undefined : params.destinationCampusId,
    destinationOtherLabel: other ? params.destinationText : undefined,
    destinationOtherLat: other ? params.destinationLatitude : undefined,
    destinationOtherLng: other ? params.destinationLongitude : undefined,
    returnCampusId: hasReturn ? params.originCampusId : undefined,
    departureTime: params.departureTime.toISOString(),
    estimatedArrivalTime: params.estimatedArrivalTime.toISOString(),
    returnDepartureTime: hasReturn ? params.returnDepartureTime?.toISOString() : undefined,
    estimatedReturnArrivalTime: hasReturn ? params.estimatedReturnArrivalTime?.toISOString() : undefined,
    comment: options.comment,
    driverSub: options.driver?.sub,
    driverEmail: options.driver?.email,
    passengers: options.passengers.map((p) => ({ userSub: p.sub, userEmail: p.email })),
  };
}

/** Les paramètres de GET /api/vehicles/availability : le créneau, et la destination pour les covoiturages suggérés. */
export function buildAvailabilityQuery(params: TripSearchParams): URLSearchParams {
  const query = new URLSearchParams({
    originCampusId: params.originCampusId,
    departureTime: params.departureTime.toISOString(),
    estimatedArrivalTime: params.estimatedArrivalTime.toISOString(),
  });
  if (isOtherDestination(params)) query.set("destinationOtherLabel", params.destinationText);
  else query.set("destinationCampusId", params.destinationCampusId!);

  if (params.returnDepartureTime && params.estimatedReturnArrivalTime) {
    query.set("returnDepartureTime", params.returnDepartureTime.toISOString());
    query.set("estimatedReturnArrivalTime", params.estimatedReturnArrivalTime.toISOString());
  }
  return query;
}

/** La recherche : véhicules libres et covoiturages suggérés ; une erreur rejette avec le message du serveur. */
export function fetchAvailability(params: TripSearchParams): Promise<AvailabilityResponse> {
  return fetchJson<AvailabilityResponse>(`/api/vehicles/availability?${buildAvailabilityQuery(params)}`);
}
