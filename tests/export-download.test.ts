// tests/export-download.test.ts — Le bouton « Exporter » de /admin/trips et /admin/audit (demande 9 du chantier
// « améliorations et défauts »), côté écran : l'adresse reprend les filtres affichés ; le fichier se lit par `fetch`,
// pour que le message d'un refus du serveur s'affiche (un simple lien vers la route montrerait son JSON d'erreur).

import { afterEach, describe, expect, it, vi } from "vitest";
import { FetchError } from "@/lib/utils/fetch-json";
import {
  adminTripsExportUrl,
  attachmentFileName,
  auditExportUrl,
  fetchExport,
} from "@/lib/utils/export-download";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("adminTripsExportUrl — les filtres de l'écran, sans la pagination", () => {
  it("aucun filtre", () => {
    expect(adminTripsExportUrl({ status: "all", vehicleId: "", date: "" })).toBe("/api/admin/trips/export");
  });

  it("statut, véhicule et date", () => {
    expect(adminTripsExportUrl({ status: "CANCELLED", vehicleId: "vehicle-2", date: "2026-12-08" })).toBe(
      "/api/admin/trips/export?status=CANCELLED&vehicleId=vehicle-2&date=2026-12-08"
    );
    expect(adminTripsExportUrl({ status: "SCHEDULED", vehicleId: "", date: "" })).toBe("/api/admin/trips/export?status=SCHEDULED");
  });
});

describe("auditExportUrl — le type d'entité de l'écran", () => {
  it("« Tous » : aucun filtre ; sinon le type", () => {
    expect(auditExportUrl("all")).toBe("/api/admin/audit/export");
    expect(auditExportUrl("vehicle")).toBe("/api/admin/audit/export?entityType=vehicle");
  });
});

describe("attachmentFileName — le nom donné par le serveur", () => {
  it("lit le nom entre guillemets, ou sans", () => {
    expect(attachmentFileName('attachment; filename="em-drive-trajets-2026-12-04.csv"', "export.csv")).toBe(
      "em-drive-trajets-2026-12-04.csv"
    );
    expect(attachmentFileName("attachment; filename=em-drive-journal-2026-12-04.csv", "export.csv")).toBe(
      "em-drive-journal-2026-12-04.csv"
    );
  });

  it("sans en-tête, ou un nom suspect : le nom de repli", () => {
    expect(attachmentFileName(null, "em-drive-trajets.csv")).toBe("em-drive-trajets.csv");
    expect(attachmentFileName("attachment", "em-drive-trajets.csv")).toBe("em-drive-trajets.csv");
    expect(attachmentFileName('attachment; filename="../../secret.csv"', "em-drive-trajets.csv")).toBe("em-drive-trajets.csv");
  });
});

describe("fetchExport — le fichier, ou le message du serveur", () => {
  it("200 : le contenu et le nom du fichier", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(String.fromCharCode(0xfeff) + "Date;Action\r\n", {
          status: 200,
          headers: {
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": 'attachment; filename="em-drive-journal-2026-12-04.csv"',
          },
        })
      )
    );
    const result = await fetchExport("/api/admin/audit/export", "em-drive-journal.csv");
    expect(result.fileName).toBe("em-drive-journal-2026-12-04.csv");
    expect(new Uint8Array(await result.blob.arrayBuffer()).slice(0, 3)).toEqual(new Uint8Array([0xef, 0xbb, 0xbf]));
  });

  it("un refus du serveur : son message, pas son JSON", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(JSON.stringify({ error: "EXPORT_TOO_LARGE", message: "Trop de lignes à exporter." }), { status: 400 })
      )
    );
    const error = await fetchExport("/api/admin/trips/export", "x.csv").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(FetchError);
    expect(error).toMatchObject({ status: 400, code: "EXPORT_TOO_LARGE", message: "Trop de lignes à exporter." });
  });

  it("une erreur sans corps lisible : un message en français", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("<html>panne</html>", { status: 500 })));
    const error = await fetchExport("/api/admin/trips/export", "x.csv").catch((e: unknown) => e);
    expect(error).toMatchObject({ status: 500, message: "Le serveur n'a pas répondu comme prévu." });
  });

  it("sans réseau : un message en français", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    const error = await fetchExport("/api/admin/trips/export", "x.csv").catch((e: unknown) => e);
    expect(error).toMatchObject({ status: 0, message: "Le serveur ne répond pas. Vérifiez votre connexion, puis réessayez." });
  });
});
