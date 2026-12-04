// src/components/trips/requested-vehicle.ts — Le véhicule demandé par l'adresse de la réservation (étape 4 du chantier
// « améliorations et défauts » : défaut 5, D88, D92), depuis le bouton « Réserver » d'une carte de l'accueil ou le
// calendrier. Fonctions pures, testées (tests/requested-vehicle.test.ts).
//
// La recherche n'est jamais sautée : le véhicule vient en tête des résultats s'il y figure, c'est-à-dire s'il est
// libre ; sinon il n'y est pas, et l'écran n'en dit pas plus (D92 : la recherche suffit, sans texte d'explication).

/** Ce que `GET /api/vehicles/[id]/position` rend : le véhicule, et le campus où il sera à l'heure lue. */
export interface VehiclePositionView {
  vehicle: { id: string; name: string; licensePlate: string };
  campus: { id: string; name: string };
  at: string;
}

/** Le véhicule demandé et libre en tête, les autres dans leur ordre. */
export function orderVehicles<T extends { id: string }>(vehicles: T[], requestedId: string | null | undefined): T[] {
  const requested = vehicles.find((vehicle) => vehicle.id === requestedId);
  return requested ? [requested, ...vehicles.filter((vehicle) => vehicle !== requested)] : vehicles;
}

/** « Véhicule demandé : Peugeot 308 Grise (AB-123-CD) » : rien de plus au-dessus du formulaire (D92). */
export function requestedVehicleIntro(vehicle: { name: string; licensePlate: string }): string {
  return `Véhicule demandé : ${vehicle.name} (${vehicle.licensePlate})`;
}
