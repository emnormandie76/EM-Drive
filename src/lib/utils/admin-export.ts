// src/lib/utils/admin-export.ts — L'export des trajets et du journal d'audit (demande 9 du chantier « améliorations et
// défauts », D95 à D98) : un CSV pour Excel en français (D95), sans trace dans le journal (D96), aux filtres de
// l'écran et borné (D98 : la date du filtre, sinon les 12 derniers mois ; 5 000 lignes au plus).
// Fonctions testées (tests/admin-export.test.ts, tests/export-routes.test.ts) : colonnes et valeurs en français,
// jamais les codes bruts ; dates à l'heure de Paris, côté serveur ; rien de plus que ce que les écrans
// d'administration montrent, et jamais le commentaire d'une indisponibilité (D67).

import { NextResponse } from "next/server";
import type { AuditAction, PassengerAddedBy, TripStatus, TripType } from "@/generated/prisma/enums";
import { toCsv } from "./csv";
import { getTripDisplayStatus, type DisplayStatus } from "./dates";
import { formatParisDateTime, parisDate, parisDayRange } from "./paris-day";
import { NBSP } from "./time-text";
import { tripReturnPlace } from "./trip-places";
import { UNAVAILABILITY_LABELS } from "./unavailability";

/**
 * Lignes d'un export, au plus (D98). Une réponse de fonction Vercel ne dépasse pas 4,5 Mo, et sa durée est limitée :
 * 5 000 trajets avec leurs passagers tiennent en 2 Mo environ. Au-delà, l'export est refusé avec un message.
 */
export const EXPORT_MAX_ROWS = 5000;

// ══════════════════════════════════════════════
// PÉRIODE ET NOM DU FICHIER
// ══════════════════════════════════════════════

/**
 * Le début de la période d'un export sans date (D98) : minuit, heure de Paris, il y a un an jour pour jour (le
 * 29 février devient le 1er mars). Les trajets à venir restent compris : leur nombre est borné par les réservations.
 */
export function exportPeriodStart(now: Date): Date {
  const [year, month, day] = parisDate(now).split("-").map(Number);
  const yearBefore = new Date(Date.UTC(year - 1, month - 1, day));
  const range = parisDayRange(yearBefore.toISOString().slice(0, 10));
  if (!range) throw new Error(`Jour de Paris illisible : ${parisDate(now)}`);
  return range.start;
}

/** « em-drive-trajets-2026-12-04.csv » : le jour de Paris, même entre minuit et 1 h (2 h l'été), quand UTC est la veille. */
export function exportFileName(kind: "trajets" | "journal", now: Date): string {
  return `em-drive-${kind}-${parisDate(now)}.csv`;
}

// ══════════════════════════════════════════════
// LIBELLÉS
// ══════════════════════════════════════════════

/** Les libellés de la modale d'administration d'un trajet. */
export const TRIP_TYPE_LABELS: Record<TripType, string> = {
  ONE_WAY: "Aller simple",
  ROUND_TRIP: "Aller-retour",
  ROUND_TRIP_OTHER: "Aller-retour prolongé",
};

/** Les libellés de la colonne « Statut » de /admin/trips. */
const TRIP_STATUS_LABELS: Record<DisplayStatus, string> = {
  scheduled: "Planifié",
  in_progress: "En cours",
  completed: "Terminé",
  cancelled: "Annulé",
};

/** Les libellés des passagers dépliés de /admin/trips. */
const ADDED_BY_LABELS: Record<PassengerAddedBy, string> = {
  SELF: "Inscrit",
  DRIVER: "Ajouté par le conducteur",
};

/** Chaque action du journal, en français (le type `Record` n'en laisse oublier aucune, le test le revérifie). */
export const AUDIT_ACTION_LABELS: Record<AuditAction, string> = {
  TRIP_CREATED: "Trajet créé",
  TRIP_UPDATED: "Trajet modifié",
  TRIP_CANCELLED: "Trajet annulé",
  TRIP_FORCE_DELETED: "Trajet annulé par un admin",
  PASSENGER_ADDED: "Passager ajouté",
  PASSENGER_REMOVED: "Passager retiré",
  VEHICLE_CREATED: "Véhicule ajouté",
  VEHICLE_UPDATED: "Véhicule modifié",
  VEHICLE_MAINTENANCE_ON: "Maintenance commencée (ancien statut)",
  VEHICLE_MAINTENANCE_OFF: "Maintenance terminée (ancien statut)",
  SETTINGS_UPDATED: "Paramètre modifié",
  SIGNIN_REFUSED: "Connexion refusée",
  VEHICLE_UNAVAILABILITY_CREATED: "Indisponibilité déclarée",
  VEHICLE_UNAVAILABILITY_UPDATED: "Indisponibilité modifiée",
  VEHICLE_UNAVAILABILITY_DELETED: "Indisponibilité retirée",
};

/** Les types d'entité du filtre de /admin/audit. */
const ENTITY_TYPE_LABELS: Record<string, string> = {
  trip: "Trajet",
  vehicle: "Véhicule",
  setting: "Paramètre",
  person: "Personne",
};

// ══════════════════════════════════════════════
// TRAJETS
// ══════════════════════════════════════════════

/** Un trajet tel que l'export le lit (`GET /api/admin/trips/export`). */
export interface ExportTrip {
  id: string;
  type: TripType;
  status: TripStatus;
  departureTime: Date;
  estimatedArrivalTime: Date;
  returnDepartureTime: Date | null;
  estimatedReturnArrivalTime: Date | null;
  originCampus: { name: string };
  destinationCampus: { name: string } | null;
  destinationOtherLabel: string | null;
  returnCampus: { name: string } | null;
  vehicle: { name: string; licensePlate: string; seats: number };
  driverDisplayName: string;
  driverEmail: string;
  passengers: Array<{ userDisplayName: string; userEmail: string; addedBy: PassengerAddedBy }>;
}

const TRIP_HEADER = [
  "Départ",
  "Arrivée estimée",
  "Départ du retour",
  "Arrivée estimée du retour",
  "Type",
  "Statut",
  "Campus de départ",
  "Destination",
  "Retour à",
  "Véhicule",
  "Nom du véhicule",
  "Conducteur",
  "Adresse du conducteur",
  "Passagers",
  "Places",
  "Liste des passagers",
  "Identifiant",
];

const dateTimeCell = (instant: Date | null) => (instant ? formatParisDateTime(instant) : "");

/**
 * Les trajets, une ligne chacun : ce que /admin/trips montre (heures, conducteur, véhicule, itinéraire, type,
 * passagers dépliés, statut), plus les heures de la modale et l'identifiant, que le journal cite. Pas le commentaire
 * du trajet, que l'écran ne montre pas. Le statut se calcule à l'heure du serveur, comme celui de l'écran.
 */
export function tripsCsv(trips: ExportTrip[]): string {
  const rows = trips.map((trip) => {
    const isRoundTrip = trip.type !== "ONE_WAY";
    return [
      dateTimeCell(trip.departureTime),
      dateTimeCell(trip.estimatedArrivalTime),
      isRoundTrip ? dateTimeCell(trip.returnDepartureTime) : "",
      isRoundTrip ? dateTimeCell(trip.estimatedReturnArrivalTime) : "",
      TRIP_TYPE_LABELS[trip.type],
      TRIP_STATUS_LABELS[getTripDisplayStatus(trip)],
      trip.originCampus.name,
      trip.destinationCampus?.name ?? trip.destinationOtherLabel ?? "",
      tripReturnPlace(trip) ?? "",
      trip.vehicle.licensePlate,
      trip.vehicle.name,
      trip.driverDisplayName,
      trip.driverEmail,
      trip.passengers.length,
      trip.vehicle.seats - 1,
      trip.passengers
        .map((passenger) => `${passenger.userDisplayName} <${passenger.userEmail}> (${ADDED_BY_LABELS[passenger.addedBy]})`)
        .join(", "),
      trip.id,
    ];
  });
  return toCsv(TRIP_HEADER, rows);
}

// ══════════════════════════════════════════════
// JOURNAL D'AUDIT
// ══════════════════════════════════════════════

/** Une ligne du journal telle que l'export la lit (`GET /api/admin/audit/export`). */
export interface ExportAuditLog {
  createdAt: Date;
  userEmail: string;
  action: AuditAction;
  entityType: string;
  entityId: string;
  details: unknown;
}

const AUDIT_HEADER = ["Date", "Utilisateur", "Action", "Type d'entité", "Identifiant de l'entité", "Détails"];

/**
 * Les clés connues des détails (`logAudit`), en français, **dans l'ordre où elles s'écrivent** : PostgreSQL (`jsonb`)
 * rend les clés les plus courtes d'abord (« Fin ; Motif ; Début », relevé à l'essai). Une clé inconnue garde son nom
 * et vient après les connues, dans son ordre.
 */
const DETAIL_KEY_LABELS: Record<string, string> = {
  unavailabilityId: "Indisponibilité (identifiant)",
  type: "Type",
  vehicleId: "Véhicule (identifiant)",
  driverSub: "Conducteur (identifiant)",
  passengerCount: "Passagers",
  oldDepartureTime: "Ancien départ",
  newDepartureTime: "Nouveau départ",
  oldReturnDepartureTime: "Ancien départ du retour",
  newReturnDepartureTime: "Nouveau départ du retour",
  message: "Message",
  passengerSub: "Passager (identifiant)",
  addedBy: "Inscrit par",
  removedPassengerSub: "Passager retiré (identifiant)",
  changedFields: "Champs modifiés",
  name: "Nom",
  licensePlate: "Plaque",
  seats: "Places",
  defaultCampusId: "Campus par défaut (identifiant)",
  status: "Statut",
  oldValue: "Ancienne valeur",
  newValue: "Nouvelle valeur",
  reason: "Motif",
  email: "Adresse",
  role: "Rôle",
  startsAt: "Début",
  endsAt: "Fin",
  before: "Avant",
  after: "Après",
};

/** Les codes connus des valeurs, en français (types de trajet, statuts, motifs, refus de connexion, rôles). */
const DETAIL_VALUE_LABELS: Record<string, string> = {
  ...TRIP_TYPE_LABELS,
  ...UNAVAILABILITY_LABELS,
  SCHEDULED: "Planifié",
  CANCELLED: "Annulé",
  AVAILABLE: "Disponible",
  UNKNOWN_ROLE: "Rôle inconnu",
  EMAIL_BOUND_TO_OTHER_SUB: "Adresse déjà liée à un autre compte",
  INVALID_PROFILE: "Profil incomplet",
  USER: "Utilisateur",
  ADMIN: "Administrateur",
  "Admin modified trip details": "Détails du trajet modifiés par un admin",
};

/** `addedBy` d'un passager ajouté : « Inscrit par : le conducteur ». */
const ADDED_BY_DETAIL: Record<string, string> = {
  SELF: "le passager lui-même",
  DRIVER: "le conducteur",
};

/**
 * Les clés qui ne sortent jamais de l'application : le commentaire d'une indisponibilité, réservé aux admins à
 * l'écran (D67), que `logAudit` garde dans les détails (avant, après).
 */
const HIDDEN_DETAIL_KEYS = new Set(["comment"]);

/** Un instant ISO, tel que `logAudit` l'écrit (`toISOString`). */
const ISO_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

function detailValue(key: string, value: unknown): string {
  if (value === null || value === undefined) return key === "endsAt" ? "sans fin" : "—";
  if (typeof value === "boolean") return value ? "oui" : "non";
  if (typeof value === "number") return String(value);
  if (typeof value === "string") {
    if (key === "addedBy" && value in ADDED_BY_DETAIL) return ADDED_BY_DETAIL[value];
    if (ISO_INSTANT.test(value)) {
      const instant = new Date(value);
      if (!isNaN(instant.getTime())) return formatParisDateTime(instant);
    }
    return DETAIL_VALUE_LABELS[value] ?? value;
  }
  if (Array.isArray(value)) return value.map((item) => detailValue(key, item)).join(", ");
  if (typeof value === "object") return `(${describeEntries(value as Record<string, unknown>)})`;
  return String(value);
}

const DETAIL_KEY_ORDER = Object.keys(DETAIL_KEY_LABELS);

/** Le rang d'une clé : celui de la table des libellés ; une clé inconnue, après toutes les connues. */
const detailRank = (key: string) => {
  const rank = DETAIL_KEY_ORDER.indexOf(key);
  return rank === -1 ? DETAIL_KEY_ORDER.length : rank;
};

function describeEntries(entries: Record<string, unknown>): string {
  return Object.entries(entries)
    .filter(([key]) => !HIDDEN_DETAIL_KEYS.has(key))
    // Tri stable : les clés inconnues gardent leur ordre entre elles
    .sort(([a], [b]) => detailRank(a) - detailRank(b))
    .map(([key, value]) => `${DETAIL_KEY_LABELS[key] ?? key} : ${detailValue(key, value)}`)
    .join(" ; ");
}

/**
 * Les détails d'une ligne du journal, en français : « Ancien départ : 08/12/2026 10:00 ; Nouveau départ : … ». Dates
 * à l'heure de Paris ; objets imbriqués (avant, après) entre parenthèses ; jamais de commentaire.
 */
export function describeAuditDetails(details: unknown): string {
  if (!details || typeof details !== "object" || Array.isArray(details)) return "";
  return describeEntries(details as Record<string, unknown>);
}

/** Le journal, une ligne par entrée : ce que /admin/audit montre, en français. */
export function auditCsv(logs: ExportAuditLog[]): string {
  const rows = logs.map((log) => [
    formatParisDateTime(log.createdAt),
    log.userEmail,
    AUDIT_ACTION_LABELS[log.action] ?? log.action,
    ENTITY_TYPE_LABELS[log.entityType] ?? log.entityType,
    log.entityId,
    describeAuditDetails(log.details),
  ]);
  return toCsv(AUDIT_HEADER, rows);
}

// ══════════════════════════════════════════════
// RÉPONSES
// ══════════════════════════════════════════════

/** « 5 000 », « 6 234 » : espace insécable entre les milliers. */
const formatCount = (count: number) => String(count).replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);

/** Le fichier en pièce jointe, jamais mis en cache (il porte des noms et des adresses). */
export function csvAttachment(csv: string, fileName: string): NextResponse {
  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${fileName}"`,
      "Cache-Control": "no-store",
    },
  });
}

/** Plus de lignes que le plafond (D98) : 400, avec le nombre et ce qu'il faut faire. */
export function exportTooLarge(total: number, hint: string): NextResponse {
  return NextResponse.json(
    {
      error: "EXPORT_TOO_LARGE",
      message: `L'export compterait ${formatCount(total)} lignes, plus que les ${formatCount(EXPORT_MAX_ROWS)} permises : ${hint}.`,
    },
    { status: 400 }
  );
}
