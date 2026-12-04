// GET /api/admin/trips/export — Les trajets de /admin/trips en CSV pour Excel (demande 9 du chantier « améliorations
// et défauts », D95 à D98). Une route à part plutôt qu'un paramètre de la liste : la réponse est un fichier, pas du
// JSON ; l'export a ses propres bornes (période, plafond) ; sa garde se lit dans la table des droits ; la liste que
// lit l'écran ne change pas.
// Mêmes filtres que l'écran (statut, véhicule, date au jour de Paris ; 400 si la date est illisible). Sans date, les
// 12 derniers mois, trajets à venir compris ; 5 000 lignes au plus. Aucune trace dans le journal (D96).

import { NextRequest, NextResponse } from "next/server";
import { requireAdminSession } from "@/lib/api-helpers";
import { prisma } from "@/lib/prisma";
import {
  EXPORT_MAX_ROWS,
  csvAttachment,
  exportFileName,
  exportPeriodStart,
  exportTooLarge,
  tripsCsv,
} from "@/lib/utils/admin-export";
import { INVALID_DAY_MESSAGE, parseAdminTripFilters } from "@/lib/utils/admin-trip-filters";

const campusName = { select: { name: true } } as const;

export async function GET(request: NextRequest) {
  const auth = await requireAdminSession();
  if ("error" in auth) return auth.error;

  const filters = parseAdminTripFilters(request.nextUrl.searchParams);
  if (filters === "invalid") {
    return NextResponse.json({ error: "VALIDATION_ERROR", message: INVALID_DAY_MESSAGE }, { status: 400 });
  }

  const now = new Date();
  // Une date borne déjà l'export à une journée ; sinon, les 12 derniers mois (D98)
  const where = filters.hasDay
    ? filters.where
    : { ...filters.where, departureTime: { gte: exportPeriodStart(now) } };

  try {
    const total = await prisma.trip.count({ where });
    if (total > EXPORT_MAX_ROWS) return exportTooLarge(total, "choisissez une date ou un véhicule");

    const trips = await prisma.trip.findMany({
      where,
      include: {
        vehicle: { select: { name: true, licensePlate: true, seats: true } },
        originCampus: campusName,
        destinationCampus: campusName,
        returnCampus: campusName,
        passengers: { select: { userDisplayName: true, userEmail: true, addedBy: true } },
      },
      orderBy: { departureTime: "desc" },
      take: EXPORT_MAX_ROWS,
    });

    return csvAttachment(tripsCsv(trips), exportFileName("trajets", now));
  } catch (error) {
    console.error("[API] GET /api/admin/trips/export error:", error);
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Erreur lors de l'export des trajets." },
      { status: 500 }
    );
  }
}
