// tests/export-routes.test.ts — Les deux routes d'export (demande 9 du chantier « améliorations et défauts », D95 à
// D98) : `GET /api/admin/trips/export` et `GET /api/admin/audit/export`. Admin seulement (rôle relu en base) ; mêmes
// filtres que l'écran, relus comme les routes de liste (jour de Paris, 400 si la date est illisible) ; sans date, les
// 12 derniers mois ; 5 000 lignes au plus ; un CSV en pièce jointe, nommé du jour de Paris, jamais mis en cache.
// Filtres et période rejoués par `where-matcher` sur de vraies dates.

import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", async () => {
  const { createPrismaMock } = await import("./helpers/prisma-mock");
  return { prisma: createPrismaMock() };
});
vi.mock("@/lib/auth", () => ({ getSession: vi.fn(), isAdmin: vi.fn() }));

import { prisma } from "@/lib/prisma";
import { getSession, isAdmin } from "@/lib/auth";
import { GET as exportTripsRoute } from "@/app/api/admin/trips/export/route";
import { GET as exportAuditRoute } from "@/app/api/admin/audit/export/route";
import { resetPrismaMock, type PrismaMock } from "./helpers/prisma-mock";
import { makePassenger, makeTrip } from "./helpers/fixtures";
import { matchesWhere } from "./helpers/where-matcher";

const db = prisma as unknown as PrismaMock;
const at = (iso: string) => new Date(iso);
type Where = Record<string, unknown>;

function exportTrips(query = "") {
  return exportTripsRoute(new NextRequest(`http://localhost:3002/api/admin/trips/export?${query}`));
}

function exportAudit(query = "") {
  return exportAuditRoute(new NextRequest(`http://localhost:3002/api/admin/audit/export?${query}`));
}

/** Le texte du fichier, BOM compris : `text()` retire le BOM, d'où la lecture des octets. */
async function fileOf(response: Response): Promise<{ bytes: Uint8Array; text: string }> {
  const bytes = new Uint8Array(await response.arrayBuffer());
  return { bytes, text: new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes) };
}

/** Un trajet tel que la route le lit : avec ses relations. */
function tripRow(overrides: Record<string, unknown> = {}) {
  return {
    ...makeTrip(),
    destinationOtherLabel: null,
    comment: "Commentaire du trajet : ne sort pas",
    originCampus: { name: "Caen" },
    destinationCampus: { name: "Le Havre" },
    returnCampus: null,
    vehicle: { name: "Renault Zoé Bleue", licensePlate: "EF-456-GH", seats: 5 },
    ...overrides,
  };
}

/** La base simulée : `count` et `findMany` filtrent les lignes par le `where` reçu. */
function tripsInDatabase(rows: Array<Record<string, unknown>>) {
  db.trip.count.mockImplementation(async ({ where }: { where?: Where }) => rows.filter((row) => matchesWhere(row, where)).length);
  db.trip.findMany.mockImplementation(async ({ where }: { where?: Where }) => rows.filter((row) => matchesWhere(row, where)));
}

function logsInDatabase(rows: Array<Record<string, unknown>>) {
  db.auditLog.count.mockImplementation(async ({ where }: { where?: Where }) => rows.filter((row) => matchesWhere(row, where)).length);
  db.auditLog.findMany.mockImplementation(async ({ where }: { where?: Where }) => rows.filter((row) => matchesWhere(row, where)));
}

/** Les identifiants exportés (dernière colonne des trajets). */
async function exportedTripIds(response: Response): Promise<string[]> {
  const { text } = await fileOf(response);
  return text
    .split("\r\n")
    .slice(1)
    .filter(Boolean)
    .map((line) => line.split(";").at(-1) as string);
}

beforeEach(() => {
  resetPrismaMock(db);
  db.trip.count.mockResolvedValue(0);
  db.trip.findMany.mockResolvedValue([]);
  db.auditLog.count.mockResolvedValue(0);
  db.auditLog.findMany.mockResolvedValue([]);
  vi.mocked(getSession).mockResolvedValue({
    user: { sub: "admin-id", email: "admin@em-normandie.fr", name: "Admin" },
    expires: "2099-01-01T00:00:00.000Z",
  });
  vi.mocked(isAdmin).mockResolvedValue(true);
  vi.useFakeTimers({ toFake: ["Date"] });
  // Le 4 décembre 2026 à 11 h, heure de Paris
  vi.setSystemTime(at("2026-12-04T10:00:00Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("GET /api/admin/trips/export — gardes", () => {
  it("sans session : 401, aucune lecture", async () => {
    vi.mocked(getSession).mockResolvedValue(null);
    const response = await exportTrips();
    expect(response.status).toBe(401);
    expect(db.trip.count).not.toHaveBeenCalled();
    expect(db.trip.findMany).not.toHaveBeenCalled();
  });

  it("un non-administrateur (rôle relu en base) : 403, aucune lecture", async () => {
    vi.mocked(isAdmin).mockResolvedValue(false);
    const response = await exportTrips();
    expect(response.status).toBe(403);
    expect(db.trip.count).not.toHaveBeenCalled();
    expect(db.trip.findMany).not.toHaveBeenCalled();
  });
});

describe("GET /api/admin/trips/export — le fichier", () => {
  it("CSV en pièce jointe, nommé du jour de Paris, jamais mis en cache", async () => {
    const response = await exportTrips();
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("text/csv; charset=utf-8");
    expect(response.headers.get("Content-Disposition")).toBe('attachment; filename="em-drive-trajets-2026-12-04.csv"');
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });

  it("à 0 h 30 à Paris (23 h 30 UTC), le fichier porte déjà le jour de Paris", async () => {
    vi.setSystemTime(at("2026-12-04T23:30:00Z"));
    const response = await exportTrips();
    expect(response.headers.get("Content-Disposition")).toBe('attachment; filename="em-drive-trajets-2026-12-05.csv"');
  });

  it("commence par le BOM UTF-8 puis l'en-tête ; les accents passent", async () => {
    tripsInDatabase([tripRow()]);
    const { bytes, text } = await fileOf(await exportTrips());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(text.slice(1).startsWith("Départ;Arrivée estimée;")).toBe(true);
    expect(text).toContain("Renault Zoé Bleue");
  });

  it("les passagers, oui ; le commentaire du trajet, non (l'écran ne le montre pas)", async () => {
    tripsInDatabase([tripRow({ passengers: [makePassenger({ userDisplayName: "Hugo Bernard", addedBy: "DRIVER" })] })]);
    const { text } = await fileOf(await exportTrips());
    expect(text).toContain("Hugo Bernard <passenger@em-normandie.fr> (Ajouté par le conducteur)");
    expect(text).not.toContain("Commentaire du trajet");
  });

  it("lit les passagers par leur nom, leur adresse et leur inscription seulement", async () => {
    await exportTrips();
    const query = db.trip.findMany.mock.calls[0][0];
    expect(query.include.passengers).toEqual({ select: { userDisplayName: true, userEmail: true, addedBy: true } });
    expect(query.orderBy).toEqual({ departureTime: "desc" });
    expect(query.take).toBe(5000);
    expect(query.skip).toBeUndefined();
  });

  it("le même filtre pour le compte et pour la lecture ; la pagination de l'écran est ignorée", async () => {
    await exportTrips("vehicleId=vehicle-2&page=3&limit=15");
    expect(db.trip.count.mock.calls[0][0].where).toEqual(db.trip.findMany.mock.calls[0][0].where);
    expect(db.trip.findMany.mock.calls[0][0].skip).toBeUndefined();
    expect(db.trip.findMany.mock.calls[0][0].take).toBe(5000);
  });
});

describe("GET /api/admin/trips/export — filtres de l'écran et période", () => {
  const rows = [
    tripRow({ id: "il-y-a-13-mois", departureTime: at("2025-11-04T10:00:00Z"), estimatedArrivalTime: at("2025-11-04T11:00:00Z") }),
    // Le 3 décembre 2025 à 23 h 30 UTC : 0 h 30 le 4 décembre à Paris, premier jour de la période
    tripRow({ id: "debut-periode", departureTime: at("2025-12-03T23:30:00Z"), estimatedArrivalTime: at("2025-12-04T00:30:00Z") }),
    tripRow({ id: "veille-periode", departureTime: at("2025-12-03T22:30:00Z"), estimatedArrivalTime: at("2025-12-03T23:30:00Z") }),
    tripRow({ id: "il-y-a-11-mois", departureTime: at("2026-01-04T10:00:00Z"), estimatedArrivalTime: at("2026-01-04T11:00:00Z") }),
    tripRow({ id: "annule", status: "CANCELLED", departureTime: at("2026-11-20T10:00:00Z"), estimatedArrivalTime: at("2026-11-20T11:00:00Z") }),
    tripRow({ id: "autre-vehicule", vehicleId: "vehicle-2", departureTime: at("2026-11-21T10:00:00Z"), estimatedArrivalTime: at("2026-11-21T11:00:00Z") }),
    // Le 8 décembre à 0 h 30, heure de Paris
    tripRow({ id: "8-dec-0h30", departureTime: at("2026-12-07T23:30:00Z"), estimatedArrivalTime: at("2026-12-08T00:45:00Z") }),
    tripRow({ id: "dans-un-mois", departureTime: at("2027-01-04T10:00:00Z"), estimatedArrivalTime: at("2027-01-04T11:00:00Z") }),
  ];

  it("sans date : les 12 derniers mois (depuis minuit, heure de Paris, il y a un an), trajets à venir compris", async () => {
    tripsInDatabase(rows);
    const ids = await exportedTripIds(await exportTrips());
    expect(ids.sort()).toEqual(["8-dec-0h30", "annule", "autre-vehicule", "dans-un-mois", "debut-periode", "il-y-a-11-mois"]);
  });

  it("« Annulés » et « Non annulés », comme l'écran", async () => {
    tripsInDatabase(rows);
    expect(await exportedTripIds(await exportTrips("status=CANCELLED"))).toEqual(["annule"]);
    const kept = await exportedTripIds(await exportTrips("status=SCHEDULED"));
    expect(kept).not.toContain("annule");
    expect(kept).toContain("autre-vehicule");
  });

  it("un véhicule", async () => {
    tripsInDatabase(rows);
    expect(await exportedTripIds(await exportTrips("vehicleId=vehicle-2"))).toEqual(["autre-vehicule"]);
  });

  it("une date : ce jour-là à l'heure de Paris, et lui seul", async () => {
    tripsInDatabase(rows);
    expect(await exportedTripIds(await exportTrips("date=2026-12-08"))).toEqual(["8-dec-0h30"]);
    expect(await exportedTripIds(await exportTrips("date=2026-12-07"))).toEqual([]);
  });

  it("une date de plus d'un an : ce jour-là quand même (un seul jour, le volume est borné)", async () => {
    tripsInDatabase(rows);
    expect(await exportedTripIds(await exportTrips("date=2025-11-04"))).toEqual(["il-y-a-13-mois"]);
  });

  it("filtres combinés", async () => {
    tripsInDatabase(rows);
    expect(await exportedTripIds(await exportTrips("status=CANCELLED&vehicleId=vehicle-2"))).toEqual([]);
  });

  it.each(["2026-02-30", "04/12/2026", "demain"])("date illisible (« %s ») : 400, aucune lecture", async (date) => {
    const response = await exportTrips(`date=${encodeURIComponent(date)}`);
    expect(response.status).toBe(400);
    expect((await response.json()).error).toBe("VALIDATION_ERROR");
    expect(db.trip.count).not.toHaveBeenCalled();
    expect(db.trip.findMany).not.toHaveBeenCalled();
  });

  it("plus de 5 000 lignes : 400 qui le dit, aucune ligne lue", async () => {
    db.trip.count.mockResolvedValue(6234);
    const response = await exportTrips();
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error).toBe("EXPORT_TOO_LARGE");
    expect(body.message).toMatch(/6\s234/);
    expect(body.message).toMatch(/5\s000/);
    expect(db.trip.findMany).not.toHaveBeenCalled();
  });

  it("5 000 lignes pile : l'export part", async () => {
    db.trip.count.mockResolvedValue(5000);
    expect((await exportTrips()).status).toBe(200);
  });
});

// ── Journal d'audit ──

function logRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "log-1",
    userSub: "admin-id",
    userEmail: "admin@exemple.invalid",
    action: "TRIP_CREATED",
    entityType: "trip",
    entityId: "demo-t01",
    details: null,
    createdAt: at("2026-12-04T09:15:00Z"),
    ...overrides,
  };
}

describe("GET /api/admin/audit/export", () => {
  it("sans session : 401 ; non-administrateur : 403 ; aucune lecture", async () => {
    vi.mocked(getSession).mockResolvedValue(null);
    expect((await exportAudit()).status).toBe(401);
    vi.mocked(getSession).mockResolvedValue({ user: { sub: "u", email: "u@exemple.invalid", name: "U" }, expires: "2099-01-01T00:00:00.000Z" });
    vi.mocked(isAdmin).mockResolvedValue(false);
    expect((await exportAudit()).status).toBe(403);
    expect(db.auditLog.count).not.toHaveBeenCalled();
    expect(db.auditLog.findMany).not.toHaveBeenCalled();
  });

  it("CSV en pièce jointe, nommé du jour de Paris, jamais mis en cache ; BOM en tête", async () => {
    vi.setSystemTime(at("2026-12-04T23:30:00Z"));
    const response = await exportAudit();
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("text/csv; charset=utf-8");
    expect(response.headers.get("Content-Disposition")).toBe('attachment; filename="em-drive-journal-2026-12-05.csv"');
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const { bytes, text } = await fileOf(response);
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(text.slice(1).startsWith("Date;Utilisateur;Action;")).toBe(true);
  });

  it("le type d'entité de l'écran, et les 12 derniers mois", async () => {
    logsInDatabase([
      logRow({ id: "trajet-recent", entityId: "t-recent" }),
      logRow({ id: "trajet-ancien", entityId: "t-ancien", createdAt: at("2025-11-30T10:00:00Z") }),
      logRow({ id: "vehicule", entityType: "vehicle", entityId: "v-1", action: "VEHICLE_UPDATED" }),
      logRow({ id: "debut-periode", entityId: "t-debut", createdAt: at("2025-12-03T23:00:00Z") }),
    ]);
    const { text } = await fileOf(await exportAudit("entityType=trip"));
    expect(text).toContain("t-recent");
    expect(text).toContain("t-debut");
    expect(text).not.toContain("t-ancien");
    expect(text).not.toContain("v-1");

    const all = (await fileOf(await exportAudit())).text;
    expect(all).toContain("v-1");
    expect(all).not.toContain("t-ancien");
  });

  it("le même filtre pour le compte et la lecture ; du plus récent au plus ancien, 5 000 au plus", async () => {
    await exportAudit("entityType=vehicle&page=2");
    const query = db.auditLog.findMany.mock.calls[0][0];
    expect(db.auditLog.count.mock.calls[0][0].where).toEqual(query.where);
    expect(query.orderBy).toEqual({ createdAt: "desc" });
    expect(query.take).toBe(5000);
    expect(query.skip).toBeUndefined();
  });

  it("le commentaire d'une indisponibilité ne sort jamais", async () => {
    logsInDatabase([
      logRow({
        action: "VEHICLE_UNAVAILABILITY_UPDATED",
        entityType: "vehicle",
        details: {
          unavailabilityId: "u-1",
          before: { reason: "MAINTENANCE", startsAt: "2026-12-21T07:00:00.000Z", endsAt: null, comment: "Garage Dupont" },
          after: { reason: "MAINTENANCE", startsAt: "2026-12-21T07:00:00.000Z", endsAt: "2026-12-24T17:00:00.000Z", comment: "Garage Martin" },
        },
      }),
    ]);
    const { text } = await fileOf(await exportAudit());
    expect(text).toContain("Indisponibilité modifiée");
    expect(text).not.toContain("Garage");
  });

  it("plus de 5 000 lignes : 400 qui le dit, aucune ligne lue", async () => {
    db.auditLog.count.mockResolvedValue(5001);
    const response = await exportAudit();
    expect(response.status).toBe(400);
    expect((await response.json()).error).toBe("EXPORT_TOO_LARGE");
    expect(db.auditLog.findMany).not.toHaveBeenCalled();
  });
});
