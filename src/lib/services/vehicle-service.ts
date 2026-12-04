// src/lib/services/vehicle-service.ts — Service de gestion des véhicules
// Implémente les algorithmes SAD 7.1 (position) et 7.2 (disponibilité)

import { prisma } from "@/lib/prisma";
import { addMinutes, getBufferMinutes } from "@/lib/utils/dates";
import { VehicleNotAtCampusError, VehicleUnavailableError } from "@/lib/utils/errors";
import { canJoinAsPassenger } from "@/lib/validators/permission-checker";
import type { Vehicle, Campus, Passenger, Prisma, TripStatus, TripType, UnavailabilityReason } from "@/generated/prisma/client";

// ══════════════════════════════════════════════
// TYPES
// ══════════════════════════════════════════════

// Type pour le client transactionnel Prisma
type TransactionClient = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

/** Période d'indisponibilité telle que tout utilisateur la voit : motif et dates, jamais le commentaire (D67). */
export interface UnavailabilityPeriod {
  reason: UnavailabilityReason;
  startsAt: Date;
  /** Absente : sans limite (maintenance dont la fin est inconnue). */
  endsAt: Date | null;
}

/**
 * Le prochain trajet d'un véhicule, tel que l'encart bleu de l'accueil le décrit (demande 4, D79, D81) : d'où à où,
 * de quand à quand (l'aller, puis le retour), le conducteur, les places restantes et la place de l'appelant.
 * Jamais la liste des passagers.
 */
export interface NextTripSummary {
  id: string;
  type: TripType;
  /** Campus de départ. */
  origin: string;
  /** Campus d'arrivée, sinon l'adresse « Autre ». */
  destination: string;
  /** Où le retour ramène : le campus de départ (`ROUND_TRIP`), le campus de retour (`ROUND_TRIP_OTHER`) ; null pour un aller simple. */
  returnTo: string | null;
  departureTime: Date;
  /** Arrivée de l'aller. */
  estimatedArrivalTime: Date;
  /** Départ du retour ; null pour un aller simple. */
  returnDepartureTime: Date | null;
  /** Fin du trajet : arrivée de l'aller, ou du retour pour un aller-retour. */
  endTime: Date;
  /** Nom du conducteur (D81), visible de tout connecté comme dans la liste des trajets ; jamais son adresse. */
  driverName: string;
  /** Places des passagers encore libres (le conducteur occupe une place). */
  seatsAvailable: number;
  /** Place de l'appelant dans ce trajet, lue dans sa session. */
  callerRole: "driver" | "passenger" | null;
  /**
   * L'appelant peut devenir passager : `canJoinAsPassenger` (prévu, pas parti, pas son conducteur, pas complet) et
   * pas déjà passager. Une indication pour l'écran : l'inscription repasse par `addPassenger`, qui décide.
   */
  canJoin: boolean;
}

export interface VehicleWithPosition extends Vehicle {
  currentCampus: Campus;
  displayStatus: "available" | "in_trip" | "maintenance" | "car_booking";
  /** La période d'indisponibilité en cours, la maintenance avant Car Booking (D69) ; null si aucune. */
  currentUnavailability: UnavailabilityPeriod | null;
  /** Le premier trajet prévu qui n'est pas encore parti ; null s'il n'y en a pas. */
  nextTrip: NextTripSummary | null;
}

export interface AvailabilityQuery {
  originCampusId: string;
  departureTime: Date;
  estimatedArrivalTime: Date;
  returnDepartureTime?: Date;
  estimatedReturnArrivalTime?: Date;
}

export interface AvailableVehicle {
  id: string;
  name: string;
  licensePlate: string;
  seats: number;
}

/** La destination d'une recherche : un campus, ou une adresse « Autre » (par son libellé, par exemple « Rouen »). */
export type TripDestination = { campusId: string } | { otherLabel: string };

/** Lit la destination dans l'adresse d'une route : le campus s'il est donné, sinon l'adresse « Autre » ; null sans l'un ni l'autre. */
export function parseTripDestination(campusId: string | null, otherLabel: string | null): TripDestination | null {
  if (campusId?.trim()) return { campusId: campusId.trim() };
  if (otherLabel?.trim()) return { otherLabel: otherLabel.trim() };
  return null;
}

// ══════════════════════════════════════════════
// POSITION DU VÉHICULE (SAD 7.1)
// ══════════════════════════════════════════════

/**
 * Calcule le campus où se trouve le véhicule `vehicleId` à l'instant `atTime`.
 *
 * Algorithme :
 * 1. Récupérer le dernier trajet non annulé dont la fin ≤ atTime (fin : arrivée de l'aller simple, ou du retour)
 * 2. Selon le type :
 *    - ONE_WAY → véhicule au destinationCampusId
 *    - ROUND_TRIP → véhicule au originCampusId (il est revenu)
 *    - ROUND_TRIP_OTHER → véhicule au returnCampusId
 * 3. Si aucun trajet → véhicule au defaultCampusId
 *
 * `excludeTripId` écarte le trajet qu'on modifie : son ancien horaire ne doit pas servir à situer le véhicule.
 *
 * Défaut 16 (relevé à l'essai de l'étape 4 du chantier « améliorations et défauts ») : une seule requête triée par
 * l'arrivée du retour (NULLS LAST) faisait passer tout aller-retour avant les allers simples, qui n'ont pas de retour ;
 * le dernier aller simple fini était ignoré dès qu'un aller-retour plus ancien existait. Deux lectures désormais :
 * le dernier aller simple fini (par son arrivée) et le dernier aller-retour fini (par l'arrivée de son retour) ; le
 * plus récent l'emporte. Lues l'une après l'autre : dans une transaction, les requêtes partagent une connexion.
 */
export async function getVehiclePosition(
  vehicleId: string,
  atTime: Date,
  tx?: TransactionClient,
  excludeTripId?: string
): Promise<string> {
  const db = tx ?? prisma;
  const common = {
    vehicleId,
    ...(excludeTripId && { id: { not: excludeTripId } }),
    status: { not: "CANCELLED" as const },
  };
  const select = {
    type: true,
    originCampusId: true,
    destinationCampusId: true,
    returnCampusId: true,
    estimatedArrivalTime: true,
    estimatedReturnArrivalTime: true,
  } as const;

  const lastOneWay = await db.trip.findFirst({
    where: { ...common, type: "ONE_WAY", estimatedArrivalTime: { lte: atTime } },
    orderBy: { estimatedArrivalTime: "desc" },
    select,
  });
  const lastRoundTrip = await db.trip.findFirst({
    where: {
      ...common,
      type: { in: ["ROUND_TRIP", "ROUND_TRIP_OTHER"] },
      estimatedReturnArrivalTime: { lte: atTime },
    },
    orderBy: { estimatedReturnArrivalTime: "desc" },
    select,
  });

  // Le plus récent des deux, par sa fin (arrivée de l'aller simple, arrivée du retour) ; à égalité, l'aller-retour
  const lastTrip =
    lastOneWay && lastRoundTrip
      ? lastOneWay.estimatedArrivalTime > (lastRoundTrip.estimatedReturnArrivalTime ?? lastRoundTrip.estimatedArrivalTime)
        ? lastOneWay
        : lastRoundTrip
      : (lastOneWay ?? lastRoundTrip);

  if (!lastTrip) {
    const vehicle = await db.vehicle.findUniqueOrThrow({
      where: { id: vehicleId },
      select: { defaultCampusId: true },
    });
    return vehicle.defaultCampusId;
  }

  switch (lastTrip.type) {
    case "ONE_WAY":
      return lastTrip.destinationCampusId || lastTrip.originCampusId;
    case "ROUND_TRIP":
      return lastTrip.originCampusId;
    case "ROUND_TRIP_OTHER":
      return lastTrip.returnCampusId || lastTrip.originCampusId;
  }
}

/** Libellé du refus d'un créneau, selon le motif de la période qui le couvre (D58). */
const UNAVAILABLE_MESSAGES: Record<UnavailabilityReason, string> = {
  MAINTENANCE: "Ce véhicule est en maintenance sur ce créneau : il ne peut pas être réservé.",
  CAR_BOOKING: "Ce véhicule est réservé sur Car Booking sur ce créneau : il ne peut pas être réservé.",
};

/**
 * Vérifie, dans la transaction de l'écriture, que le véhicule peut partir de `originCampusId` à `departureTime`
 * et rouler jusqu'à `endTimeWithBuffer` (D62) : aucune période d'indisponibilité ne couvre le créneau entier
 * `[départ, fin + buffer)`, et il sera à ce campus à cette heure. C'est le point unique qui dit si un véhicule
 * peut partir (D62) : la recherche, la création, le changement d'horaire et la modification admin le suivent.
 * Seules les périodes comptent : un véhicule n'a plus de statut (D59, D72). `excludeTripId` écarte le trajet qu'on modifie.
 */
export async function assertVehicleBookable(
  vehicleId: string,
  originCampusId: string,
  departureTime: Date,
  endTimeWithBuffer: Date,
  tx?: TransactionClient,
  excludeTripId?: string
): Promise<void> {
  const unavailability = await findVehicleUnavailability(vehicleId, departureTime, endTimeWithBuffer, tx);
  if (unavailability) {
    throw new VehicleUnavailableError(UNAVAILABLE_MESSAGES[unavailability.reason]);
  }

  const campusId = await getVehiclePosition(vehicleId, departureTime, tx, excludeTripId);
  if (campusId !== originCampusId) {
    throw new VehicleNotAtCampusError();
  }
}

/**
 * Où sera le véhicule à `atTime` (`getVehiclePosition`), avec son nom et celui du campus : le campus de départ d'une
 * réservation préremplie depuis le calendrier ou une carte de l'accueil (D88). Null pour un véhicule inconnu.
 */
export async function getVehiclePositionAt(
  vehicleId: string,
  atTime: Date
): Promise<{ vehicle: { id: string; name: string; licensePlate: string }; campus: { id: string; name: string } } | null> {
  const vehicle = await prisma.vehicle.findUnique({
    where: { id: vehicleId },
    select: { id: true, name: true, licensePlate: true },
  });
  if (!vehicle) return null;

  const campusId = await getVehiclePosition(vehicleId, atTime);
  const campus = await prisma.campus.findUniqueOrThrow({ where: { id: campusId }, select: { id: true, name: true } });
  return {
    vehicle: { id: vehicle.id, name: vehicle.name, licensePlate: vehicle.licensePlate },
    campus: { id: campus.id, name: campus.name },
  };
}

/**
 * Récupère la position actuelle d'un véhicule avec les infos du campus.
 */
export async function getVehicleCurrentCampus(vehicleId: string): Promise<Campus> {
  const campusId = await getVehiclePosition(vehicleId, new Date());
  
  if (!campusId) {
    // Sécurité fallback si les données du trajet sont manquantes (cas limite legacy)
    const vehicle = await prisma.vehicle.findUniqueOrThrow({
      where: { id: vehicleId },
      select: { defaultCampusId: true }
    });
    return prisma.campus.findUniqueOrThrow({ where: { id: vehicle.defaultCampusId } });
  }

  return prisma.campus.findUniqueOrThrow({ where: { id: campusId } });
}

// ══════════════════════════════════════════════
// DISPONIBILITÉ (SAD 7.2)
// ══════════════════════════════════════════════

/**
 * Cherche un trajet qui chevauche le créneau [start, end] pour un véhicule.
 * Retourne le trajet conflictuel ou null. `excludeTripId` écarte le trajet qu'on modifie.
 */
export async function findVehicleConflict(
  vehicleId: string,
  start: Date,
  end: Date,
  tx?: TransactionClient,
  excludeTripId?: string
): Promise<{ id: string } | null> {
  const db = tx ?? prisma;
  return await db.trip.findFirst({
    where: {
      vehicleId,
      ...(excludeTripId && { id: { not: excludeTripId } }),
      status: { not: "CANCELLED" },
      departureTime: { lt: end },
      OR: [
        { type: "ONE_WAY", estimatedArrivalTime: { gt: start } },
        {
          type: { in: ["ROUND_TRIP", "ROUND_TRIP_OTHER"] },
          estimatedReturnArrivalTime: { gt: start },
        },
      ],
    },
    select: { id: true },
  });
}

/**
 * Cherche une période d'indisponibilité du véhicule qui chevauche le créneau `[start, end)`, `end` étant la fin du
 * trajet plus le buffer. Une période occupe `[début, fin)`, et sans fin elle n'a pas de limite : il y a conflit
 * si début < `end` et fin > `start`. Deux créneaux qui se touchent ne sont pas en conflit (piège 4, comme
 * `findVehicleConflict`). Seul lecteur des périodes pour les décisions de réservation (D58).
 */
export async function findVehicleUnavailability(
  vehicleId: string,
  start: Date,
  end: Date,
  tx?: TransactionClient
): Promise<{ id: string; reason: UnavailabilityReason; startsAt: Date; endsAt: Date | null } | null> {
  const db = tx ?? prisma;
  return await db.vehicleUnavailability.findFirst({
    where: {
      vehicleId,
      startsAt: { lt: end },
      OR: [{ endsAt: null }, { endsAt: { gt: start } }],
    },
    orderBy: { startsAt: "asc" },
    select: { id: true, reason: true, startsAt: true, endsAt: true },
  });
}

/**
 * Retourne la liste des véhicules disponibles pour le créneau demandé.
 *
 * Un véhicule est disponible si :
 * 1. Aucune période d'indisponibilité (maintenance, Car Booking) ne couvre le créneau (buffer inclus), D59
 * 2. Il SERA au campus de départ à l'heure de départ
 * 3. Il n'a PAS de trajet qui chevauche le créneau (buffer inclus)
 */
export async function getAvailableVehicles(
  query: AvailabilityQuery
): Promise<AvailableVehicle[]> {
  const bufferMinutes = await getBufferMinutes();
  const endTimeWithBuffer = addMinutes(
    query.estimatedReturnArrivalTime ?? query.estimatedArrivalTime,
    bufferMinutes
  );

  const vehicles = await prisma.vehicle.findMany();

  const available: AvailableVehicle[] = [];

  for (const vehicle of vehicles) {
    // Les mêmes périodes que celles que `assertVehicleBookable` revérifiera à l'écriture
    const unavailability = await findVehicleUnavailability(vehicle.id, query.departureTime, endTimeWithBuffer);
    if (unavailability) continue;

    // Vérifier la position à l'heure de départ
    const positionCampusId = await getVehiclePosition(vehicle.id, query.departureTime);
    if (positionCampusId !== query.originCampusId) continue;

    // Vérifier l'absence de chevauchement
    const conflict = await findVehicleConflict(vehicle.id, query.departureTime, endTimeWithBuffer);
    if (conflict) continue;

    available.push({
      id: vehicle.id,
      name: vehicle.name,
      licensePlate: vehicle.licensePlate,
      seats: vehicle.seats,
    });
  }

  return available;
}

// ══════════════════════════════════════════════
// COVOITURAGES SUGGÉRÉS À LA RECHERCHE (défaut 2 ; le « prochain départ » de la demande 6 est retiré, D92)
// ══════════════════════════════════════════════

/** Ce que la description d'un trajet lit : les noms des lieux, les places du véhicule, et des passagers, seulement de quoi compter. */
const TRIP_SUMMARY_INCLUDE = {
  originCampus: { select: { name: true } },
  destinationCampus: { select: { name: true } },
  returnCampus: { select: { name: true } },
  passengers: { select: { userSub: true, addedBy: true } },
  vehicle: { select: { seats: true } },
} satisfies Prisma.TripInclude;

/** La même destination : le même campus d'arrivée, ou la même adresse « Autre » (D84). */
function destinationWhere(destination: TripDestination): Prisma.TripWhereInput {
  return "campusId" in destination
    ? { destinationCampusId: destination.campusId }
    : { destinationCampusId: null, destinationOtherLabel: destination.otherLabel };
}

/**
 * Les trajets que l'appelant pourrait rejoindre, du campus de départ vers la destination : prévus, pas encore partis
 * à `now`, qu'il ne conduit pas et où il n'est pas déjà inscrit. Les places se comptent ensuite (`hasFreeSeat`).
 * `callerSub` vient de la session, jamais de la requête.
 */
function carpoolWhere(
  originCampusId: string,
  destination: TripDestination,
  callerSub: string,
  now: Date,
  extra: Prisma.TripWhereInput[] = []
): Prisma.TripWhereInput {
  return {
    status: "SCHEDULED",
    originCampusId,
    ...destinationWhere(destination),
    driverSub: { not: callerSub },
    passengers: { none: { userSub: callerSub } },
    AND: [{ departureTime: { gt: now } }, ...extra],
  };
}

const hasFreeSeat = (trip: { passengers: unknown[]; vehicle: { seats: number } }) => trip.passengers.length < trip.vehicle.seats - 1;

/**
 * Les covoiturages suggérés par la recherche (défaut 2) : vers la même destination, au départ du même campus, à deux
 * heures près de l'heure demandée, avec des places, pas encore partis, ni conduits ni déjà rejoints par l'appelant.
 * Sans destination, aucun trajet ne « correspond aux critères » : rien. Chaque trajet est décrit comme l'encart de
 * l'accueil (`NextTripSummary`), sans la liste des passagers.
 */
export async function getSuggestedTrips(
  query: { originCampusId: string; destination: TripDestination | null; departureTime: Date },
  callerSub: string
): Promise<NextTripSummary[]> {
  if (!query.destination) return [];

  const windowStart = addMinutes(query.departureTime, -120);
  const windowEnd = addMinutes(query.departureTime, 120);
  const trips = await prisma.trip.findMany({
    where: carpoolWhere(query.originCampusId, query.destination, callerSub, new Date(), [
      { departureTime: { gte: windowStart, lte: windowEnd } },
    ]),
    orderBy: { departureTime: "asc" },
    include: TRIP_SUMMARY_INCLUDE,
  });

  return trips.filter(hasFreeSeat).map((trip) => summarizeNextTrip(trip, trip.vehicle.seats, callerSub));
}

// ══════════════════════════════════════════════
// LISTE DES VÉHICULES AVEC POSITION (Dashboard)
// ══════════════════════════════════════════════

/**
 * Retourne tous les véhicules avec leur position actuelle, leur statut d'affichage et leur prochain trajet.
 * Utilisé pour le dashboard. `callerSub` est l'appelant, lu dans sa session par la route (jamais dans la
 * requête) : son droit de devenir passager du prochain trajet se calcule pour lui.
 */
export async function getAllVehiclesWithPositions(callerSub: string): Promise<VehicleWithPosition[]> {
  const vehicles = await prisma.vehicle.findMany({
    include: { defaultCampus: true },
  });

  const now = new Date();
  const result: VehicleWithPosition[] = [];

  // Périodes en cours, de tous les véhicules, en une requête ; sans commentaire ni auteur (D67)
  const currentPeriods = await prisma.vehicleUnavailability.findMany({
    where: { startsAt: { lte: now }, OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
    orderBy: { startsAt: "asc" },
    select: { vehicleId: true, reason: true, startsAt: true, endsAt: true },
  });

  for (const vehicle of vehicles) {
    // La maintenance l'emporte sur Car Booking quand les deux couvrent l'instant (D69)
    const mine = currentPeriods.filter((period) => period.vehicleId === vehicle.id);
    const current = mine.find((period) => period.reason === "MAINTENANCE") ?? mine[0];
    const currentUnavailability: UnavailabilityPeriod | null = current
      ? { reason: current.reason, startsAt: current.startsAt, endsAt: current.endsAt }
      : null;

    // Position actuelle (une indisponibilité ne la déplace pas, D66)
    const currentCampus = await getVehicleCurrentCampus(vehicle.id);

    // Prochain trajet ; des passagers, seulement de quoi compter les places et situer l'appelant
    const nextTrip = await prisma.trip.findFirst({
      where: {
        vehicleId: vehicle.id,
        status: "SCHEDULED",
        departureTime: { gt: now },
      },
      orderBy: { departureTime: "asc" },
      include: {
        originCampus: { select: { name: true } },
        destinationCampus: { select: { name: true } },
        returnCampus: { select: { name: true } },
        passengers: { select: { userSub: true, addedBy: true } },
      },
    });

    // Trajet en cours ?
    const currentTrip = await prisma.trip.findFirst({
      where: {
        vehicleId: vehicle.id,
        status: "SCHEDULED",
        departureTime: { lte: now },
        OR: [
          { type: "ONE_WAY", estimatedArrivalTime: { gt: now } },
          {
            type: { in: ["ROUND_TRIP", "ROUND_TRIP_OTHER"] },
            estimatedReturnArrivalTime: { gt: now },
          },
        ],
      },
    });

    // Calcul du displayStatus
    let displayStatus: VehicleWithPosition["displayStatus"];
    if (currentUnavailability?.reason === "MAINTENANCE") {
      displayStatus = "maintenance";
    } else if (currentUnavailability?.reason === "CAR_BOOKING") {
      displayStatus = "car_booking";
    } else if (currentTrip) {
      displayStatus = "in_trip";
    } else {
      displayStatus = "available";
    }

    result.push({
      ...vehicle,
      currentCampus,
      displayStatus,
      currentUnavailability,
      nextTrip: nextTrip ? summarizeNextTrip(nextTrip, vehicle.seats, callerSub) : null,
    });
  }

  return result;
}

/** Le prochain trajet tel que la requête de `getAllVehiclesWithPositions` le lit. */
interface NextTripRow {
  id: string;
  type: TripType;
  status: TripStatus;
  driverSub: string;
  driverDisplayName: string;
  departureTime: Date;
  estimatedArrivalTime: Date;
  returnDepartureTime: Date | null;
  estimatedReturnArrivalTime: Date | null;
  destinationOtherLabel: string | null;
  originCampus: { name: string };
  destinationCampus: { name: string } | null;
  returnCampus: { name: string } | null;
  passengers: Pick<Passenger, "userSub" | "addedBy">[];
}

/**
 * Ce que l'accueil dit du prochain trajet (demande 4) : les lieux et les heures, les places restantes et la place
 * de l'appelant. Les passagers ne servent qu'à compter et à situer l'appelant : ils ne sont pas rendus.
 */
function summarizeNextTrip(trip: NextTripRow, vehicleSeats: number, callerSub: string): NextTripSummary {
  const isPassenger = trip.passengers.some((passenger) => passenger.userSub === callerSub);
  const callerRole = trip.driverSub === callerSub ? "driver" : isPassenger ? "passenger" : null;
  const joinable = canJoinAsPassenger({ ...trip, vehicleSeats }, callerSub).allowed;

  return {
    id: trip.id,
    type: trip.type,
    origin: trip.originCampus.name,
    destination: trip.destinationCampus?.name ?? trip.destinationOtherLabel ?? "Autre",
    // Où le véhicule revient, comme `getVehiclePosition` le lit
    returnTo:
      trip.type === "ONE_WAY"
        ? null
        : trip.type === "ROUND_TRIP_OTHER"
          ? (trip.returnCampus?.name ?? trip.originCampus.name)
          : trip.originCampus.name,
    departureTime: trip.departureTime,
    estimatedArrivalTime: trip.estimatedArrivalTime,
    returnDepartureTime: trip.type === "ONE_WAY" ? null : trip.returnDepartureTime,
    // Fin d'un trajet (architecture §4.1) : arrivée du retour, sinon de l'aller
    endTime: (trip.type === "ONE_WAY" ? null : trip.estimatedReturnArrivalTime) ?? trip.estimatedArrivalTime,
    driverName: trip.driverDisplayName,
    seatsAvailable: Math.max(0, vehicleSeats - 1 - trip.passengers.length),
    callerRole,
    canJoin: joinable && !isPassenger,
  };
}
