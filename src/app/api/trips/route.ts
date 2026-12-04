// GET /api/trips — Liste des trajets avec filtres
// POST /api/trips — Création d'un trajet (transaction)

import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@/generated/prisma/client";
import { requireAuthSession, handleBusinessError } from "@/lib/api-helpers";
import { isAdmin } from "@/lib/auth";
import { createTrip } from "@/lib/services/trip-service";
import { resolveChosenPerson } from "@/lib/portail-directory";
import { prisma } from "@/lib/prisma";
import { getTripDisplayStatus } from "@/lib/utils/dates";
import { parseDepartureDay, parseTripPeriod, tripNotEndedWhere, tripOverlapsPeriodWhere } from "@/lib/utils/trip-period";
import { createTripSchema, parseJsonBody } from "@/lib/validators/request-schemas";

// ══════════════════════════════════════════════
// GET /api/trips
// ══════════════════════════════════════════════

export async function GET(request: NextRequest) {
  const auth = await requireAuthSession();
  if ("error" in auth) return auth.error;

  const searchParams = request.nextUrl.searchParams;
  // upcoming : départ à venir (page Trajets) ; unfinished : pas encore fini, en cours compris (accueil, défaut 9) ;
  // past : départ passé ; all, ou toute autre valeur : sans filtre de temps
  const status = searchParams.get("status") ?? "all";
  const originCampusId = searchParams.get("originCampusId");
  const vehicleId = searchParams.get("vehicleId");
  const dateStr = searchParams.get("date");
  const mine = searchParams.get("mine") === "true";
  const page = parseInt(searchParams.get("page") ?? "1", 10);
  const limit = Math.min(parseInt(searchParams.get("limit") ?? "20", 10), 100);
  const skip = (page - 1) * limit;

  // Période affichée par le calendrier d'un véhicule : les trajets qui la chevauchent (défaut 6)
  const period = parseTripPeriod(searchParams.get("from"), searchParams.get("to"));
  if (period === "invalid") {
    return NextResponse.json(
      {
        error: "VALIDATION_ERROR",
        message: "Période invalide : « from » et « to » vont ensemble, en dates ISO, « from » avant « to ».",
      },
      { status: 400 }
    );
  }

  // Jour du départ, à l'heure de Paris (défaut 10)
  const day = parseDepartureDay(dateStr);
  if (day === "invalid") {
    return NextResponse.json(
      { error: "VALIDATION_ERROR", message: "Date invalide : « date » s'écrit AAAA-MM-JJ, et le jour doit exister." },
      { status: 400 }
    );
  }

  const now = new Date();

  // Construire le filtre where
  const where: Prisma.TripWhereInput = {
    status: { not: "CANCELLED" },
    ...(originCampusId && { originCampusId }),
    ...(vehicleId && { vehicleId }),
  };

  // « Mes trajets » : ceux que l'appelant conduit ou où il voyage, filtrés avant la limite ;
  // l'identité vient de la session, jamais de la requête
  if (mine) {
    const { sub } = auth.session.user;
    where.OR = [{ driverSub: sub }, { passengers: { some: { userSub: sub } } }];
  }

  // Conditions combinées par AND, pour ne pas écraser le OR de « mes trajets »
  const and: Prisma.TripWhereInput[] = [];

  if (status === "upcoming") {
    where.departureTime = { gte: now };
  } else if (status === "unfinished") {
    and.push(tripNotEndedWhere(now));
  } else if (status === "past") {
    where.departureTime = { lt: now };
  }

  // Combiné par AND : la date ne remplace plus le filtre de statut, qui porte lui aussi sur le départ
  if (day) {
    and.push(day);
  }

  if (period) {
    and.push(...tripOverlapsPeriodWhere(period));
  }
  if (and.length > 0) {
    where.AND = and;
  }

  try {
    const [trips, total] = await Promise.all([
      prisma.trip.findMany({
        where,
        include: {
          vehicle: true,
          originCampus: true,
          destinationCampus: true,
          // Défaut 8 : la ligne du retour d'un aller-retour dit où il arrive
          returnCampus: true,
          passengers: true,
        },
        orderBy: { departureTime: status === "past" ? "desc" : "asc" },
        skip,
        take: limit,
      }),
      prisma.trip.count({ where }),
    ]);

    const tripsWithStatus = trips.map((trip) => ({
      ...trip,
      displayStatus: getTripDisplayStatus(trip),
      seatsAvailable: trip.vehicle.seats - 1 - trip.passengers.length,
    }));

    return NextResponse.json({
      trips: tripsWithStatus,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  } catch (error) {
    console.error("[API] GET /api/trips error:", error);
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Erreur lors de la récupération des trajets." },
      { status: 500 }
    );
  }
}

// ══════════════════════════════════════════════
// POST /api/trips
// ══════════════════════════════════════════════

export async function POST(request: NextRequest) {
  const auth = await requireAuthSession();
  if ("error" in auth) return auth.error;

  try {
    const body = await parseJsonBody(request, createTripSchema);
    const { sub, email, name } = auth.session.user;
    const caller = { sub, email, name };
    const userIsAdmin = await isAdmin(sub);

    // Écart 5 (D24) : l'identité d'une autre personne vient de l'annuaire, jamais du corps de la requête
    const driver = userIsAdmin && body.driverSub
      ? await resolveChosenPerson({ sub: body.driverSub, email: body.driverEmail }, caller)
      : caller;
    const passengers = await Promise.all(
      (body.passengers ?? []).map((p) => resolveChosenPerson({ sub: p.userSub, email: p.userEmail }, caller))
    );

    const trip = await createTrip({
      vehicleId: body.vehicleId,
      driverSub: driver.sub,
      driverEmail: driver.email,
      driverDisplayName: driver.name,
      type: body.type,
      originCampusId: body.originCampusId,
      destinationCampusId: body.destinationCampusId,
      destinationOtherLabel: body.destinationOtherLabel,
      destinationOtherLat: body.destinationOtherLat,
      destinationOtherLng: body.destinationOtherLng,
      returnCampusId: body.returnCampusId,
      departureTime: body.departureTime,
      estimatedArrivalTime: body.estimatedArrivalTime,
      returnDepartureTime: body.returnDepartureTime,
      estimatedReturnArrivalTime: body.estimatedReturnArrivalTime,
      comment: body.comment,
      passengers: passengers.length
        ? passengers.map((p) => ({ userSub: p.sub, userEmail: p.email, userDisplayName: p.name }))
        : undefined,
    });

    return NextResponse.json(trip, { status: 201 });
  } catch (error) {
    return handleBusinessError(error);
  }
}
