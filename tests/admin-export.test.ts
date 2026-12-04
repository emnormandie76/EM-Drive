// tests/admin-export.test.ts — L'export des trajets et du journal d'audit (demande 9 du chantier « améliorations et
// défauts », D95 à D98), fonctions pures : l'écriture des cellules CSV (formules neutralisées, guillemets, « ; »,
// retours à la ligne, accents), les dates à l'heure de Paris côté serveur (le serveur est en UTC sur Vercel), et les
// colonnes et valeurs en français, sans le commentaire d'une indisponibilité. Vert aussi avec TZ=UTC et
// TZ=America/New_York : aucun calcul ne dépend du fuseau du processus.

import { afterEach, describe, expect, it, vi } from "vitest";

// Le statut d'un trajet vient de `getTripDisplayStatus` (dates.ts), dont le module importe le client Prisma : aucune base ici
vi.mock("@/lib/prisma", () => ({ prisma: {} }));

import { AuditAction } from "@/generated/prisma/enums";
import { CSV_BOM, csvCell, toCsv } from "@/lib/utils/csv";
import { formatParisDateTime, parisDate } from "@/lib/utils/paris-day";
import {
  AUDIT_ACTION_LABELS,
  EXPORT_MAX_ROWS,
  auditCsv,
  describeAuditDetails,
  exportFileName,
  exportPeriodStart,
  tripsCsv,
  type ExportAuditLog,
  type ExportTrip,
} from "@/lib/utils/admin-export";

const at = (iso: string) => new Date(iso);

afterEach(() => {
  vi.useRealTimers();
});

describe("csvCell — une cellule pour Excel en français", () => {
  it("un texte simple passe tel quel, accents compris", () => {
    expect(csvCell("Le Havre")).toBe("Le Havre");
    expect(csvCell("Aller-retour prolongé")).toBe("Aller-retour prolongé");
    expect(csvCell("Hélène Œuvray")).toBe("Hélène Œuvray");
  });

  it("vide, nul ou absent : une cellule vide ; un nombre s'écrit tel quel", () => {
    expect(csvCell(null)).toBe("");
    expect(csvCell(undefined)).toBe("");
    expect(csvCell("")).toBe("");
    expect(csvCell(4)).toBe("4");
    expect(csvCell(0)).toBe("0");
  });

  it.each([
    ["=", "=1+1", "'=1+1"],
    ["+", "+33 6 12 34 56 78", "'+33 6 12 34 56 78"],
    ["-", "-2+3", "'-2+3"],
    ["@", "@SUM(A1:A2)", "'@SUM(A1:A2)"],
    ["une tabulation", "\t=1+1", "'\t=1+1"],
  ])("une cellule qui commence par %s reçoit une apostrophe devant (formule neutralisée)", (_label, value, expected) => {
    expect(csvCell(value)).toBe(expected);
  });

  it("un retour chariot en tête : neutralisé, puis mis entre guillemets", () => {
    expect(csvCell("\r=1+1")).toBe("\"'\r=1+1\"");
  });

  it("une formule qui contient aussi « ; » : neutralisée, puis mise entre guillemets", () => {
    expect(csvCell('=HYPERLINK("http://exemple.invalid";"clic")')).toBe(
      "\"'=HYPERLINK(\"\"http://exemple.invalid\"\";\"\"clic\"\")\""
    );
  });

  it("un signe au milieu du texte ne change rien", () => {
    expect(csvCell("Caen = Paris")).toBe("Caen = Paris");
    expect(csvCell("jean-paul@exemple.invalid")).toBe("jean-paul@exemple.invalid");
  });

  it("« ; », guillemet ou retour à la ligne : la cellule entre guillemets, les guillemets doublés", () => {
    expect(csvCell("Caen; Paris")).toBe('"Caen; Paris"');
    expect(csvCell('Dit "Zoé"')).toBe('"Dit ""Zoé"""');
    expect(csvCell("ligne 1\nligne 2")).toBe('"ligne 1\nligne 2"');
    expect(csvCell("ligne 1\r\nligne 2")).toBe('"ligne 1\r\nligne 2"');
  });

  it("une virgule seule ne demande pas de guillemets (le séparateur est « ; »)", () => {
    expect(csvCell("Martin, Camille")).toBe("Martin, Camille");
  });
});

describe("toCsv — le fichier entier", () => {
  it("BOM UTF-8 en tête, « ; » entre les cellules, CRLF après chaque ligne", () => {
    const csv = toCsv(["Nom", "Ville"], [["Zoé", "Caen"], ["Hugo", "Le Havre"]]);
    expect(CSV_BOM).toBe(String.fromCharCode(0xfeff));
    expect(csv).toBe(`${CSV_BOM}Nom;Ville\r\nZoé;Caen\r\nHugo;Le Havre\r\n`);
  });

  it("l'en-tête seul quand il n'y a aucune ligne", () => {
    expect(toCsv(["Nom"], [])).toBe(`${CSV_BOM}Nom\r\n`);
  });

  it("chaque cellule passe par csvCell", () => {
    expect(toCsv(["A", "B"], [["=1", "x;y"]])).toBe(`${CSV_BOM}A;B\r\n'=1;"x;y"\r\n`);
  });
});

describe("Heure de Paris, côté serveur (piège 5)", () => {
  it("hiver (UTC + 1)", () => {
    expect(formatParisDateTime(at("2026-12-04T06:00:00Z"))).toBe("04/12/2026 07:00");
  });

  it("été (UTC + 2)", () => {
    expect(formatParisDateTime(at("2026-07-14T05:30:00Z"))).toBe("14/07/2026 07:30");
  });

  it("autour de minuit : 23 h 30 UTC est déjà le lendemain à Paris", () => {
    expect(formatParisDateTime(at("2026-12-03T23:30:00Z"))).toBe("04/12/2026 00:30");
    expect(parisDate(at("2026-12-03T23:30:00Z"))).toBe("2026-12-04");
    expect(formatParisDateTime(at("2026-12-04T22:59:00Z"))).toBe("04/12/2026 23:59");
    expect(formatParisDateTime(at("2026-12-04T23:00:00Z"))).toBe("05/12/2026 00:00");
    expect(parisDate(at("2026-12-04T23:00:00Z"))).toBe("2026-12-05");
  });

  it("minuit l'été, et le changement d'année", () => {
    expect(formatParisDateTime(at("2026-07-13T22:00:00Z"))).toBe("14/07/2026 00:00");
    expect(parisDate(at("2026-12-31T23:15:00Z"))).toBe("2027-01-01");
  });

  it("passage à l'heure d'été et à l'heure d'hiver", () => {
    expect(formatParisDateTime(at("2026-03-29T01:30:00Z"))).toBe("29/03/2026 03:30");
    expect(formatParisDateTime(at("2026-10-25T00:30:00Z"))).toBe("25/10/2026 02:30");
    expect(formatParisDateTime(at("2026-10-25T01:30:00Z"))).toBe("25/10/2026 02:30");
  });
});

describe("exportFileName et exportPeriodStart — le jour de Paris", () => {
  it("le fichier porte le jour de Paris, même quand UTC est encore la veille", () => {
    expect(exportFileName("trajets", at("2026-12-04T10:00:00Z"))).toBe("em-drive-trajets-2026-12-04.csv");
    expect(exportFileName("journal", at("2026-12-04T23:30:00Z"))).toBe("em-drive-journal-2026-12-05.csv");
  });

  it("la période sans date : depuis minuit, heure de Paris, il y a un an jour pour jour", () => {
    expect(exportPeriodStart(at("2026-12-04T10:00:00Z"))).toEqual(at("2025-12-03T23:00:00Z"));
    // 0 h 30 à Paris le 5 décembre : c'est le 5 décembre 2025 qui compte
    expect(exportPeriodStart(at("2026-12-04T23:30:00Z"))).toEqual(at("2025-12-04T23:00:00Z"));
    // L'été : minuit de Paris est à 22 h UTC la veille
    expect(exportPeriodStart(at("2026-07-14T10:00:00Z"))).toEqual(at("2025-07-13T22:00:00Z"));
  });

  it("le 29 février : le 1er mars de l'année d'avant", () => {
    expect(exportPeriodStart(at("2028-02-29T12:00:00Z"))).toEqual(at("2027-02-28T23:00:00Z"));
  });

  it("le plafond : 5 000 lignes (une réponse de Vercel ne dépasse pas 4,5 Mo)", () => {
    expect(EXPORT_MAX_ROWS).toBe(5000);
  });
});

// ── Trajets ──

function exportTrip(overrides: Partial<ExportTrip> = {}): ExportTrip {
  return {
    id: "trip-1",
    type: "ONE_WAY",
    status: "SCHEDULED",
    departureTime: at("2026-12-08T09:00:00Z"),
    estimatedArrivalTime: at("2026-12-08T10:15:00Z"),
    returnDepartureTime: null,
    estimatedReturnArrivalTime: null,
    originCampus: { name: "Caen" },
    destinationCampus: { name: "Le Havre" },
    destinationOtherLabel: null,
    returnCampus: null,
    vehicle: { name: "Renault Zoé Bleue", licensePlate: "EF-456-GH", seats: 5 },
    driverDisplayName: "Camille Martin",
    driverEmail: "camille@exemple.invalid",
    passengers: [],
    ...overrides,
  };
}

const lines = (csv: string) => csv.replace(CSV_BOM, "").split("\r\n").filter(Boolean);

describe("tripsCsv — les trajets, en français", () => {
  it("l'en-tête : les colonnes de l'écran d'administration, en français", () => {
    expect(lines(tripsCsv([]))).toEqual([
      "Départ;Arrivée estimée;Départ du retour;Arrivée estimée du retour;Type;Statut;Campus de départ;Destination;" +
        "Retour à;Véhicule;Nom du véhicule;Conducteur;Adresse du conducteur;Passagers;Places;Liste des passagers;Identifiant",
    ]);
  });

  it("un aller simple : heures de Paris, type et statut en français, aucun retour", () => {
    vi.useFakeTimers();
    vi.setSystemTime(at("2026-12-04T10:00:00Z"));
    expect(lines(tripsCsv([exportTrip()]))[1]).toBe(
      "08/12/2026 10:00;08/12/2026 11:15;;;Aller simple;Planifié;Caen;Le Havre;;EF-456-GH;Renault Zoé Bleue;" +
        "Camille Martin;camille@exemple.invalid;0;4;;trip-1"
    );
  });

  it("un aller-retour : le retour, son jour, et le lieu où il ramène", () => {
    vi.useFakeTimers();
    vi.setSystemTime(at("2026-12-04T10:00:00Z"));
    const trip = exportTrip({
      type: "ROUND_TRIP",
      departureTime: at("2026-12-10T22:30:00Z"),
      estimatedArrivalTime: at("2026-12-11T00:45:00Z"),
      returnDepartureTime: at("2026-12-11T17:00:00Z"),
      estimatedReturnArrivalTime: at("2026-12-11T19:15:00Z"),
      destinationCampus: { name: "Paris" },
    });
    expect(lines(tripsCsv([trip]))[1]).toBe(
      "10/12/2026 23:30;11/12/2026 01:45;11/12/2026 18:00;11/12/2026 20:15;Aller-retour;Planifié;Caen;Paris;Caen;" +
        "EF-456-GH;Renault Zoé Bleue;Camille Martin;camille@exemple.invalid;0;4;;trip-1"
    );
  });

  it("une adresse « Autre » : son libellé, et le campus de retour", () => {
    vi.useFakeTimers();
    vi.setSystemTime(at("2026-12-04T10:00:00Z"));
    const trip = exportTrip({
      type: "ROUND_TRIP_OTHER",
      destinationCampus: null,
      destinationOtherLabel: "Rouen",
      returnCampus: { name: "Paris" },
      returnDepartureTime: at("2026-12-08T14:00:00Z"),
      estimatedReturnArrivalTime: at("2026-12-08T15:45:00Z"),
    });
    const row = lines(tripsCsv([trip]))[1].split(";");
    expect(row.slice(4, 9)).toEqual(["Aller-retour prolongé", "Planifié", "Caen", "Rouen", "Paris"]);
  });

  it("statut : planifié, en cours, terminé, annulé (comme l'écran d'administration)", () => {
    vi.useFakeTimers();
    vi.setSystemTime(at("2026-12-08T09:30:00Z"));
    const rows = lines(
      tripsCsv([
        exportTrip({ id: "a-venir", departureTime: at("2026-12-08T10:00:00Z"), estimatedArrivalTime: at("2026-12-08T11:00:00Z") }),
        exportTrip({ id: "en-cours" }),
        exportTrip({ id: "termine", departureTime: at("2026-12-07T09:00:00Z"), estimatedArrivalTime: at("2026-12-07T10:00:00Z") }),
        exportTrip({ id: "annule", status: "CANCELLED" }),
      ])
    ).slice(1);
    expect(rows.map((row) => row.split(";")[5])).toEqual(["Planifié", "En cours", "Terminé", "Annulé"]);
  });

  it("les passagers : leur nombre, les places, et chacun avec son adresse et qui l'a inscrit", () => {
    vi.useFakeTimers();
    vi.setSystemTime(at("2026-12-04T10:00:00Z"));
    const trip = exportTrip({
      passengers: [
        { userDisplayName: "Hugo Bernard", userEmail: "hugo@exemple.invalid", addedBy: "SELF" },
        { userDisplayName: "Inès Moreau", userEmail: "ines@exemple.invalid", addedBy: "DRIVER" },
      ],
    });
    const row = lines(tripsCsv([trip]))[1].split(";");
    expect(row.slice(13, 16)).toEqual([
      "2",
      "4",
      "Hugo Bernard <hugo@exemple.invalid> (Inscrit), Inès Moreau <ines@exemple.invalid> (Ajouté par le conducteur)",
    ]);
  });

  it("un nom qui commence par « = » est neutralisé dans le fichier", () => {
    vi.useFakeTimers();
    vi.setSystemTime(at("2026-12-04T10:00:00Z"));
    const row = lines(tripsCsv([exportTrip({ driverDisplayName: "=1+1" })]))[1];
    expect(row).toContain(";'=1+1;");
  });

  it("aucun code brut : ni ONE_WAY, ni SCHEDULED, ni SELF", () => {
    vi.useFakeTimers();
    vi.setSystemTime(at("2026-12-04T10:00:00Z"));
    const csv = tripsCsv([
      exportTrip({ passengers: [{ userDisplayName: "Hugo", userEmail: "hugo@exemple.invalid", addedBy: "SELF" }] }),
      exportTrip({ type: "ROUND_TRIP", status: "CANCELLED" }),
    ]);
    expect(csv).not.toMatch(/ONE_WAY|ROUND_TRIP|SCHEDULED|CANCELLED|\bSELF\b|\bDRIVER\b/);
  });
});

// ── Journal d'audit ──

function exportLog(overrides: Partial<ExportAuditLog> = {}): ExportAuditLog {
  return {
    createdAt: at("2026-12-04T09:15:00Z"),
    userEmail: "admin@exemple.invalid",
    action: "TRIP_CREATED",
    entityType: "trip",
    entityId: "demo-t01",
    details: { type: "ONE_WAY", vehicleId: "vehicle-1" },
    ...overrides,
  };
}

describe("AUDIT_ACTION_LABELS — chaque action a son libellé français", () => {
  it("toutes les valeurs d'AuditAction, aucune oubliée", () => {
    for (const action of Object.values(AuditAction)) {
      expect(AUDIT_ACTION_LABELS[action], action).toMatch(/^[A-ZÉ][a-zéèêàçûôî' -]+/);
    }
  });
});

describe("describeAuditDetails — les détails en français, sans commentaire", () => {
  it("création d'un trajet", () => {
    expect(describeAuditDetails({ type: "ROUND_TRIP_OTHER", vehicleId: "vehicle-1" })).toBe(
      "Type : Aller-retour prolongé ; Véhicule (identifiant) : vehicle-1"
    );
  });

  it("changement d'horaire : les dates à l'heure de Paris", () => {
    expect(
      describeAuditDetails({
        oldDepartureTime: "2026-12-08T09:00:00.000Z",
        newDepartureTime: "2026-12-08T23:30:00.000Z",
      })
    ).toBe("Ancien départ : 08/12/2026 10:00 ; Nouveau départ : 09/12/2026 00:30");
  });

  it("modification par un admin : le message en français", () => {
    expect(describeAuditDetails({ message: "Admin modified trip details" })).toBe(
      "Message : Détails du trajet modifiés par un admin"
    );
  });

  it("passager ajouté, inscription en français", () => {
    expect(describeAuditDetails({ passengerSub: "sub-123", addedBy: "DRIVER" })).toBe(
      "Passager (identifiant) : sub-123 ; Inscrit par : le conducteur"
    );
  });

  it("indisponibilité : motif en français, fin absente dite, **jamais le commentaire**", () => {
    expect(
      describeAuditDetails({
        unavailabilityId: "u-1",
        reason: "MAINTENANCE",
        startsAt: "2026-12-21T07:00:00.000Z",
        endsAt: null,
        comment: "Pneu crevé, voir le garage Dupont",
      })
    ).toBe("Indisponibilité (identifiant) : u-1 ; Motif : Maintenance ; Début : 21/12/2026 08:00 ; Fin : sans fin");
  });

  it("dans un ordre lisible, quel que soit l'ordre rendu par la base (jsonb range les clés courtes d'abord)", () => {
    // Relevé à l'essai réel : « Fin ; Motif ; Début ; Indisponibilité (identifiant) »
    expect(
      describeAuditDetails({
        endsAt: "2026-11-07T16:59:00.000Z",
        reason: "MAINTENANCE",
        startsAt: "2026-11-02T14:59:00.000Z",
        unavailabilityId: "u-1",
      })
    ).toBe("Indisponibilité (identifiant) : u-1 ; Motif : Maintenance ; Début : 02/11/2026 15:59 ; Fin : 07/11/2026 17:59");
    expect(
      describeAuditDetails({
        after: { endsAt: null, reason: "MAINTENANCE", startsAt: "2026-11-09T06:58:00.000Z" },
        before: { endsAt: null, reason: "MAINTENANCE", startsAt: "2026-11-09T06:58:00.000Z" },
        unavailabilityId: "u-1",
      })
    ).toBe(
      "Indisponibilité (identifiant) : u-1 ; Avant : (Motif : Maintenance ; Début : 09/11/2026 07:58 ; Fin : sans fin) ; " +
        "Après : (Motif : Maintenance ; Début : 09/11/2026 07:58 ; Fin : sans fin)"
    );
    // Une clé inconnue vient après les connues, dans son ordre
    expect(describeAuditDetails({ zz: 1, newValue: "45", aa: 2, oldValue: "30" })).toBe(
      "Ancienne valeur : 30 ; Nouvelle valeur : 45 ; zz : 1 ; aa : 2"
    );
  });

  it("indisponibilité modifiée : avant et après, sans aucun des deux commentaires", () => {
    const text = describeAuditDetails({
      unavailabilityId: "u-1",
      before: { reason: "CAR_BOOKING", startsAt: "2026-12-21T07:00:00.000Z", endsAt: "2026-12-22T17:00:00.000Z", comment: "secret avant" },
      after: { reason: "CAR_BOOKING", startsAt: "2026-12-21T07:00:00.000Z", endsAt: "2026-12-23T17:00:00.000Z", comment: "secret après" },
    });
    expect(text).toBe(
      "Indisponibilité (identifiant) : u-1 ; " +
        "Avant : (Motif : Réservé sur Car Booking ; Début : 21/12/2026 08:00 ; Fin : 22/12/2026 18:00) ; " +
        "Après : (Motif : Réservé sur Car Booking ; Début : 21/12/2026 08:00 ; Fin : 23/12/2026 18:00)"
    );
    expect(text).not.toContain("secret");
  });

  it("véhicule modifié : les champs envoyés, traduits", () => {
    expect(describeAuditDetails({ changedFields: { name: "Zoé", seats: 4, defaultCampusId: "campus-2" } })).toBe(
      "Champs modifiés : (Nom : Zoé ; Places : 4 ; Campus par défaut (identifiant) : campus-2)"
    );
  });

  it("paramètre modifié, connexion refusée", () => {
    expect(describeAuditDetails({ oldValue: "30", newValue: "45" })).toBe("Ancienne valeur : 30 ; Nouvelle valeur : 45");
    expect(describeAuditDetails({ reason: "EMAIL_BOUND_TO_OTHER_SUB", email: "x@exemple.invalid" })).toBe(
      "Motif : Adresse déjà liée à un autre compte ; Adresse : x@exemple.invalid"
    );
    expect(describeAuditDetails({ reason: "UNKNOWN_ROLE", role: null })).toBe("Motif : Rôle inconnu ; Rôle : —");
  });

  it("rien, ou autre chose qu'un objet : une cellule vide", () => {
    expect(describeAuditDetails(null)).toBe("");
    expect(describeAuditDetails(undefined)).toBe("");
    expect(describeAuditDetails("texte")).toBe("");
    expect(describeAuditDetails({})).toBe("");
  });

  it("une clé inconnue garde son nom ; oui et non pour un booléen", () => {
    expect(describeAuditDetails({ nouveauChamp: true, autre: false })).toBe("nouveauChamp : oui ; autre : non");
  });
});

describe("auditCsv — le journal, en français", () => {
  it("l'en-tête et une ligne : date de Paris, action et type d'entité en français", () => {
    expect(lines(auditCsv([exportLog()]))).toEqual([
      "Date;Utilisateur;Action;Type d'entité;Identifiant de l'entité;Détails",
      // Les détails contiennent « ; » : la cellule est entre guillemets
      '04/12/2026 10:15;admin@exemple.invalid;Trajet créé;Trajet;demo-t01;"Type : Aller simple ; Véhicule (identifiant) : vehicle-1"',
    ]);
  });

  it("chaque type d'entité en français", () => {
    const rows = lines(
      auditCsv([
        exportLog({ entityType: "trip" }),
        exportLog({ entityType: "vehicle", action: "VEHICLE_UPDATED", details: null }),
        exportLog({ entityType: "setting", action: "SETTINGS_UPDATED", details: null }),
        exportLog({ entityType: "person", action: "SIGNIN_REFUSED", details: null }),
      ])
    ).slice(1);
    expect(rows.map((row) => row.split(";").slice(2, 4))).toEqual([
      ["Trajet créé", "Trajet"],
      ["Véhicule modifié", "Véhicule"],
      ["Paramètre modifié", "Paramètre"],
      ["Connexion refusée", "Personne"],
    ]);
  });

  it("le commentaire d'une indisponibilité ne sort jamais", () => {
    const csv = auditCsv([
      exportLog({
        action: "VEHICLE_UNAVAILABILITY_CREATED",
        entityType: "vehicle",
        details: { unavailabilityId: "u-1", reason: "MAINTENANCE", startsAt: "2026-12-21T07:00:00.000Z", endsAt: null, comment: "Garage Dupont" },
      }),
    ]);
    expect(csv).not.toContain("Garage Dupont");
    expect(csv).not.toMatch(/comment/i);
  });

  it("aucun code brut d'action", () => {
    const csv = auditCsv(Object.values(AuditAction).map((action) => exportLog({ action, details: null })));
    for (const action of Object.values(AuditAction)) expect(csv).not.toContain(action);
  });
});
