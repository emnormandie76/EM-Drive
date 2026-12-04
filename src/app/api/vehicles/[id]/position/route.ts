// GET /api/vehicles/[id]/position — Où sera un véhicule à une heure donnée (étape 4 du chantier « améliorations et
// défauts » : demande 7, défaut 5, D88). Le campus de départ d'une réservation préremplie depuis le calendrier ou le
// bouton « Réserver » d'une carte de l'accueil : celui du dernier trajet fini à cette heure (`getVehiclePosition`).
// `at` facultatif (ISO ; absent : maintenant). Réponse : `{ vehicle: { id, name, licensePlate }, campus: { id, name },
// at }`. Lit la base seule, aucun service extérieur. Ce n'est qu'une proposition : la recherche et l'écriture revérifient.

import { NextRequest, NextResponse } from "next/server";
import { requireAuthSession } from "@/lib/api-helpers";
import { getVehiclePositionAt } from "@/lib/services/vehicle-service";

type RouteParams = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, { params }: RouteParams) {
  const auth = await requireAuthSession();
  if ("error" in auth) return auth.error;

  const { id } = await params;
  const atStr = request.nextUrl.searchParams.get("at");
  const at = atStr === null ? new Date() : new Date(atStr);
  if (isNaN(at.getTime())) {
    return NextResponse.json(
      { error: "VALIDATION_ERROR", message: "at doit être une date au format ISO 8601." },
      { status: 400 }
    );
  }

  try {
    const position = await getVehiclePositionAt(id, at);
    if (!position) {
      return NextResponse.json({ error: "NOT_FOUND", message: "Véhicule non trouvé" }, { status: 404 });
    }
    return NextResponse.json({ ...position, at: at.toISOString() });
  } catch (error) {
    console.error("[API] GET /api/vehicles/[id]/position error:", error);
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Erreur lors de la lecture de la position du véhicule." },
      { status: 500 }
    );
  }
}
