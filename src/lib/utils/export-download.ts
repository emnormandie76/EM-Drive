// src/lib/utils/export-download.ts — Le bouton « Exporter » de /admin/trips et /admin/audit (demande 9 du chantier
// « améliorations et défauts »), côté écran. Le fichier se lit par `fetch`, et non par un simple lien vers la route :
// un refus du serveur (date illisible, plus de 5 000 lignes) doit afficher son message, pas son JSON d'erreur. Le
// fichier reçu s'enregistre ensuite par un lien `blob:` (`saveFile`), que la CSP laisse passer (un téléchargement
// n'est pas une ressource chargée par la page). Fonctions testées (tests/export-download.test.ts), sauf `saveFile`.

import { FetchError } from "./fetch-json";

/** Les filtres de /admin/trips : « all » ou vide veut dire « tous ». La pagination ne part pas. */
export function adminTripsExportUrl(filters: { status: string; vehicleId: string; date: string }): string {
  const query = new URLSearchParams();
  if (filters.status && filters.status !== "all") query.set("status", filters.status);
  if (filters.vehicleId) query.set("vehicleId", filters.vehicleId);
  if (filters.date) query.set("date", filters.date);
  const search = query.toString();
  return `/api/admin/trips/export${search ? `?${search}` : ""}`;
}

/** Le type d'entité de /admin/audit : « all » veut dire « tous ». */
export function auditExportUrl(entityType: string): string {
  return entityType && entityType !== "all"
    ? `/api/admin/audit/export?${new URLSearchParams({ entityType }).toString()}`
    : "/api/admin/audit/export";
}

/** Le nom donné par `Content-Disposition` (« em-drive-trajets-2026-12-04.csv ») ; sinon, ou s'il est suspect, le repli. */
export function attachmentFileName(contentDisposition: string | null, fallback: string): string {
  const match = contentDisposition ? /filename="?([^";]+)"?/i.exec(contentDisposition) : null;
  const name = match?.[1]?.trim();
  return name && /^[\w.-]+$/.test(name) && !name.startsWith(".") ? name : fallback;
}

/**
 * Lit le fichier d'export. Rejette avec une `FetchError` qui porte le message du serveur (comme `fetchJson`), ou
 * celui d'une coupure du réseau.
 */
export async function fetchExport(url: string, fallbackName: string): Promise<{ blob: Blob; fileName: string }> {
  let response: Response;
  try {
    response = await fetch(url);
  } catch {
    throw new FetchError("Le serveur ne répond pas. Vérifiez votre connexion, puis réessayez.", 0);
  }

  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: string; message?: string } | null;
    throw new FetchError(body?.message || "Le serveur n'a pas répondu comme prévu.", response.status, body?.error);
  }

  return {
    blob: await response.blob(),
    fileName: attachmentFileName(response.headers.get("Content-Disposition"), fallbackName),
  };
}

/** Enregistre le fichier reçu : un lien `blob:` cliqué puis retiré (navigateur seulement). */
export function saveFile(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Laisse au navigateur le temps de commencer le téléchargement
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
