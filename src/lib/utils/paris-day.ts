// src/lib/utils/paris-day.ts — Le jour civil à Paris, côté serveur (défaut 10 du chantier « améliorations et
// défauts », piège 5). Le serveur tourne en UTC sur Vercel ; Paris est à UTC + 1 l'hiver, UTC + 2 l'été. Un « jour »
// choisi dans un filtre (AAAA-MM-JJ) se lit donc en `Europe/Paris`, avec `Intl` (aucune dépendance), quel que soit
// le fuseau du processus. Fonction pure, testée (tests/trip-day-filter.test.ts).

const PARIS_TIME_ZONE = "Europe/Paris";

/** Les champs de l'heure de Paris à un instant ; heure de 0 à 23. */
const parisClock = new Intl.DateTimeFormat("en-US", {
  timeZone: PARIS_TIME_ZONE,
  hourCycle: "h23",
  year: "numeric",
  month: "numeric",
  day: "numeric",
  hour: "numeric",
  minute: "numeric",
  second: "numeric",
});

/** Avance de l'heure de Paris sur UTC à cet instant, en millisecondes (une ou deux heures). */
function parisOffsetMs(instant: number): number {
  const parts = Object.fromEntries(
    parisClock.formatToParts(new Date(instant)).map((part) => [part.type, Number(part.value)])
  );
  const asIfUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  return asIfUtc - Math.floor(instant / 1000) * 1000;
}

/**
 * L'instant de minuit, heure de Paris, le jour donné. Le changement d'heure se fait à 2 h ou 3 h du matin, jamais à
 * minuit : minuit existe toujours et n'est jamais ambigu. Deux passes : l'avance lue à minuit UTC peut différer de
 * celle de minuit à Paris (la veille d'un changement d'heure, c'est la même ; par prudence, on relit).
 */
function parisMidnight(year: number, month: number, day: number): Date {
  const utcMidnight = Date.UTC(year, month - 1, day);
  const guess = utcMidnight - parisOffsetMs(utcMidnight);
  return new Date(utcMidnight - parisOffsetMs(guess));
}

export interface DayRange {
  /** Minuit, heure de Paris, au début du jour (compris). */
  start: Date;
  /** Minuit, heure de Paris, au début du lendemain (exclu). */
  end: Date;
}

/**
 * Le jour `AAAA-MM-JJ` à Paris, en instants : `[start, end)`. Une journée dure 23 h au passage à l'heure d'été et
 * 25 h au passage à l'heure d'hiver. Rend `null` pour toute autre forme ou une date qui n'existe pas (30 février).
 */
export function parisDayRange(day: string): DayRange | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) return null;
  const [year, month, date] = match.slice(1).map(Number);

  const check = new Date(Date.UTC(year, month - 1, date));
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== date) return null;

  const next = new Date(Date.UTC(year, month - 1, date + 1));
  return {
    start: parisMidnight(year, month, date),
    end: parisMidnight(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate()),
  };
}
