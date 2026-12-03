// GET /api/vehicles — Liste des véhicules avec position actuelle et prochain trajet

import { NextResponse } from "next/server";
import { requireAuthSession } from "@/lib/api-helpers";
import { getAllVehiclesWithPositions } from "@/lib/services/vehicle-service";

export async function GET() {
  const auth = await requireAuthSession();
  if ("error" in auth) return auth.error;

  try {
    // Le droit de devenir passager du prochain trajet se calcule pour l'appelant de la session (D79)
    const vehicles = await getAllVehiclesWithPositions(auth.session.user.sub);
    return NextResponse.json(vehicles);
  } catch (error) {
    console.error("[API] GET /api/vehicles error:", error);
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Erreur lors de la récupération des véhicules." },
      { status: 500 }
    );
  }
}
