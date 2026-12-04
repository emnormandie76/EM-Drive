// GET /api/trips/next-departure — Le prochain départ disponible (demande 6 du chantier « améliorations et défauts »)
// Le prochain covoiturage (D83) du campus `originCampusId` vers la destination choisie (D84 : `destinationCampusId`,
// ou `destinationOtherLabel` pour une adresse « Autre »), à partir de `from` (le début du jour saisi, D85 ; absent :
// maintenant). Places libres, pas encore parti, ni conduit ni déjà rejoint par l'appelant, lu dans la session.
// Réponse : `{ nextDeparture }`, décrit comme l'encart de l'accueil (`NextTripSummary`), ou null.

import { NextRequest, NextResponse } from "next/server";
import { requireAuthSession } from "@/lib/api-helpers";
import { getNextDeparture, parseTripDestination } from "@/lib/services/vehicle-service";

const invalid = (message: string) => NextResponse.json({ error: "VALIDATION_ERROR", message }, { status: 400 });

export async function GET(request: NextRequest) {
  const auth = await requireAuthSession();
  if ("error" in auth) return auth.error;

  const searchParams = request.nextUrl.searchParams;
  const originCampusId = searchParams.get("originCampusId")?.trim();
  const destination = parseTripDestination(searchParams.get("destinationCampusId"), searchParams.get("destinationOtherLabel"));
  const fromStr = searchParams.get("from");

  if (!originCampusId) return invalid("originCampusId est requis.");
  if (!destination) return invalid("destinationCampusId ou destinationOtherLabel est requis.");

  const from = fromStr === null ? null : new Date(fromStr);
  if (from && isNaN(from.getTime())) return invalid("from doit être une date au format ISO 8601.");

  try {
    const nextDeparture = await getNextDeparture({ originCampusId, destination, from }, auth.session.user.sub);
    return NextResponse.json({ nextDeparture });
  } catch (error) {
    console.error("[API] GET /api/trips/next-departure error:", error);
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Erreur lors de la recherche du prochain départ." },
      { status: 500 }
    );
  }
}
