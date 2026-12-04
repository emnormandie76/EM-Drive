// src/lib/utils/csv.ts — Un fichier CSV pour Excel en français (D95 du chantier « améliorations et défauts ») :
// séparateur « ; », BOM UTF-8 (sans lui, Excel lit les accents en Windows-1252), fins de ligne CRLF. Aucune
// dépendance. Fonctions pures, testées (tests/admin-export.test.ts).
//
// Un export fait sortir des noms et des adresses de l'application (piège 7, cas limite 17) : une cellule qui
// commence par « = », « + », « - », « @ », une tabulation ou un retour chariot serait lue comme une formule par
// le tableur (injection de formule) ; elle reçoit une apostrophe devant, qui la laisse en texte.

export const CSV_SEPARATOR = ";";
export const CSV_BOM = String.fromCharCode(0xfeff);
export const CSV_EOL = "\r\n";

export type CsvValue = string | number | null | undefined;

/** Une cellule : formule neutralisée, puis guillemets si elle contient « ; », « " » ou un retour à la ligne. */
export function csvCell(value: CsvValue): string {
  if (value === null || value === undefined) return "";
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  if (/[;"\r\n]/.test(text)) text = `"${text.replace(/"/g, '""')}"`;
  return text;
}

/** Le fichier : BOM, l'en-tête, puis une ligne par enregistrement, chacune terminée par CRLF. */
export function toCsv(header: string[], rows: CsvValue[][]): string {
  const lines = [header, ...rows].map((cells) => cells.map(csvCell).join(CSV_SEPARATOR));
  return CSV_BOM + lines.map((line) => line + CSV_EOL).join("");
}
