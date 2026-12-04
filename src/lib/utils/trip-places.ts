// src/lib/utils/trip-places.ts — Où un aller-retour ramène le véhicule : une seule règle pour l'encart de l'accueil
// (`summarizeNextTrip`, D81) et la carte de la page Trajets (défaut 8 du chantier « améliorations et défauts »), la
// même que la position du véhicule (`getVehiclePosition`). Fonction pure, sans base : employée aussi côté navigateur.

export interface TripReturnInput {
  type: "ONE_WAY" | "ROUND_TRIP" | "ROUND_TRIP_OTHER";
  originCampus: { name: string };
  returnCampus?: { name: string } | null;
}

/**
 * Le lieu où finit le retour : rien pour un aller simple ; le campus de départ pour un aller-retour ; le campus de
 * retour pour un aller-retour vers une adresse « Autre », sinon le campus de départ.
 */
export function tripReturnPlace(trip: TripReturnInput): string | null {
  if (trip.type === "ONE_WAY") return null;
  if (trip.type === "ROUND_TRIP_OTHER") return trip.returnCampus?.name ?? trip.originCampus.name;
  return trip.originCampus.name;
}
