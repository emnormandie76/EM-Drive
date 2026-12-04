// src/lib/utils/trip-list.ts — La liste de la page Trajets (étape 5 du chantier « améliorations et défauts »).
// Défaut 7 : la page ne montrait que les 20 premiers trajets, sans le dire ; elle charge désormais les trajets par
// tranches de 20, dit le total et propose « Afficher plus » (D94). Demande 8 : filtre par véhicule (D93). Fonctions
// pures, testées (tests/trips-page.test.ts) ; la page les donne à `useSWRInfinite`.

/** Trajets par tranche (la route en accepte 100 au plus). */
export const TRIPS_PAGE_SIZE = 20;

/** Les filtres de la page ; une chaîne vide veut dire « tous ». */
export interface TripListFilters {
  status: string;
  originCampusId: string;
  vehicleId: string;
  /** AAAA-MM-JJ : jour du départ, à l'heure de Paris (défaut 10). */
  date: string;
}

interface PageInfo {
  page: number;
  totalPages: number;
}

/**
 * L'adresse de la tranche `pageIndex` (0 pour la première) ; `null` quand la précédente était la dernière, ce qui
 * arrête le chargement. Les filtres vides ne partent pas.
 */
export function tripsPageKey(
  filters: TripListFilters,
  pageIndex: number,
  previousPage: { pagination: PageInfo } | null
): string | null {
  if (previousPage && previousPage.pagination.page >= previousPage.pagination.totalPages) return null;

  const query = new URLSearchParams();
  if (filters.status) query.set("status", filters.status);
  if (filters.originCampusId) query.set("originCampusId", filters.originCampusId);
  if (filters.vehicleId) query.set("vehicleId", filters.vehicleId);
  if (filters.date) query.set("date", filters.date);
  query.set("page", String(pageIndex + 1));
  query.set("limit", String(TRIPS_PAGE_SIZE));
  return `/api/trips?${query.toString()}`;
}

/**
 * Les tranches chargées, mises bout à bout. Un trajet qui glisse d'une tranche à l'autre entre deux lectures (un
 * trajet ajouté, ou parti pendant la lecture) n'apparaît qu'une fois. Le total vient de la dernière lecture ;
 * « Afficher plus » tant que la dernière tranche lue n'est pas la dernière.
 */
export function mergeTripPages<Trip extends { id: string }>(
  pages: Array<{ trips: Trip[]; pagination: PageInfo & { total: number } }> | undefined
): { trips: Trip[]; total: number; hasMore: boolean } {
  if (!pages || pages.length === 0) return { trips: [], total: 0, hasMore: false };

  const seen = new Set<string>();
  const trips: Trip[] = [];
  for (const trip of pages.flatMap((page) => page.trips)) {
    if (seen.has(trip.id)) continue;
    seen.add(trip.id);
    trips.push(trip);
  }
  const last = pages[pages.length - 1].pagination;
  return { trips, total: last.total, hasMore: last.page < last.totalPages };
}

/** « 34 trajets », « 1 trajet », « Aucun trajet ». */
export function tripCountLabel(total: number): string {
  if (total === 0) return "Aucun trajet";
  return `${total} trajet${total > 1 ? "s" : ""}`;
}

/**
 * Le filtre par véhicule (demande 8), comme celui de l'admin : « Tous les véhicules », puis chaque véhicule par sa
 * plaque et son nom, triés par plaque.
 */
export function vehicleFilterOptions(
  vehicles: Array<{ id: string; name: string; licensePlate: string }> | undefined
): Array<{ value: string; label: string }> {
  return [
    { value: "", label: "Tous les véhicules" },
    ...[...(vehicles ?? [])]
      .sort((a, b) => a.licensePlate.localeCompare(b.licensePlate, "fr"))
      .map((vehicle) => ({ value: vehicle.id, label: `${vehicle.licensePlate} — ${vehicle.name}` })),
  ];
}
