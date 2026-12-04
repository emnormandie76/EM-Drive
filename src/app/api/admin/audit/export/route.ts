// GET /api/admin/audit/export — Le journal d'audit de /admin/audit en CSV pour Excel (demande 9 du chantier
// « améliorations et défauts », D95 à D98). Une route à part, comme l'export des trajets.
// Même filtre que l'écran (type d'entité) ; les 12 derniers mois ; 5 000 lignes au plus ; détails en français, sans
// le commentaire d'une indisponibilité. Aucune trace dans le journal (D96).

import { NextRequest, NextResponse } from "next/server";
import { requireAdminSession } from "@/lib/api-helpers";
import { prisma } from "@/lib/prisma";
import {
  EXPORT_MAX_ROWS,
  auditCsv,
  csvAttachment,
  exportFileName,
  exportPeriodStart,
  exportTooLarge,
} from "@/lib/utils/admin-export";

export async function GET(request: NextRequest) {
  const auth = await requireAdminSession();
  if ("error" in auth) return auth.error;

  const entityType = request.nextUrl.searchParams.get("entityType");
  const now = new Date();
  const where = {
    ...(entityType && { entityType }),
    createdAt: { gte: exportPeriodStart(now) },
  };

  try {
    const total = await prisma.auditLog.count({ where });
    if (total > EXPORT_MAX_ROWS) return exportTooLarge(total, "choisissez un type d'entité");

    const logs = await prisma.auditLog.findMany({
      where,
      select: { createdAt: true, userEmail: true, action: true, entityType: true, entityId: true, details: true },
      orderBy: { createdAt: "desc" },
      take: EXPORT_MAX_ROWS,
    });

    return csvAttachment(auditCsv(logs), exportFileName("journal", now));
  } catch (error) {
    console.error("[API] GET /api/admin/audit/export error:", error);
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Erreur lors de l'export du journal." },
      { status: 500 }
    );
  }
}
