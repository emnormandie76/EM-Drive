// tests/calendar-slots.test.ts — Les créneaux cliquables du calendrier d'un véhicule (étape 4 du chantier
// « améliorations et défauts » : demande 7, D87). Une indication pour l'écran, le serveur décide (piège 6) : un départ
// est proposé s'il est à venir, hors trajet (battement compris) et hors indisponibilité. Heure locale (piège 5) :
// vert aussi en UTC et à New York.

import { describe, expect, it } from "vitest";
import { format } from "date-fns";
import { WEEK_HOUR_HEIGHT } from "@/lib/utils/calendar";
import {
  SLOT_MINUTES,
  canStartAt,
  isDayBookable,
  toVehicleSchedule,
  weekDaySlots,
  type VehicleSchedule,
} from "@/lib/utils/calendar-slots";

/** Une date à l'heure locale : mois de 1 à 12, jour, heure, minute, année (2026 par défaut). */
const local = (month: number, day: number, hour = 0, minute = 0, year = 2026) =>
  new Date(year, month - 1, day, hour, minute);

/** Le vendredi 4 décembre 2026 à 10 h 00, heure locale. */
const NOW = local(12, 4, 10);

function schedule(
  trips: [Date, Date][] = [],
  unavailabilities: [Date, Date | null][] = [],
  bufferMinutes = 30
): VehicleSchedule {
  return {
    trips: trips.map(([departure, end]) => ({ departure, end })),
    unavailabilities: unavailabilities.map(([startsAt, endsAt]) => ({ startsAt, endsAt })),
    bufferMinutes,
  };
}

/** Le jeudi 17 décembre de la 308 (données d'essai) : quatre allers simples entre Caen et Le Havre. */
const DECEMBER_17 = schedule([
  [local(12, 17, 7), local(12, 17, 8, 15)],
  [local(12, 17, 9), local(12, 17, 10, 15)],
  [local(12, 17, 11), local(12, 17, 12, 15)],
  [local(12, 17, 14), local(12, 17, 15, 15)],
]);

const freeTimes = (day: Date, s: VehicleSchedule, now = NOW) =>
  weekDaySlots(day, s, now)
    .filter((slot) => slot.bookable)
    .map((slot) => format(slot.start, "HH:mm"));

describe("canStartAt : un départ serait-il possible à cet instant ?", () => {
  it("sans trajet ni indisponibilité, un instant à venir est libre", () => {
    expect(canStartAt(local(12, 17, 10), schedule(), NOW)).toBe(true);
  });

  it("un instant passé, ou pile maintenant, ne se propose jamais", () => {
    expect(canStartAt(local(12, 4, 9, 30), schedule(), NOW)).toBe(false);
    expect(canStartAt(NOW, schedule(), NOW)).toBe(false);
    expect(canStartAt(local(12, 4, 10, 30), schedule(), NOW)).toBe(true);
  });

  it("pendant un trajet : occupé ; pile à sa fin : libre (un trajet qui finit laisse partir, comme findVehicleConflict)", () => {
    const s = schedule([[local(12, 17, 9), local(12, 17, 10, 15)]]);
    expect(canStartAt(local(12, 17, 9), s, NOW)).toBe(false);
    expect(canStartAt(local(12, 17, 10), s, NOW)).toBe(false);
    expect(canStartAt(local(12, 17, 10, 15), s, NOW)).toBe(true);
  });

  it("avant un trajet, le battement compte : un départ qui ne laisse pas plus que le battement est occupé", () => {
    const s = schedule([[local(12, 17, 11), local(12, 17, 12, 15)]]);
    // 10 h 30 + 30 min = 11 h : aucun trajet, si court soit-il, ne finit à temps
    expect(canStartAt(local(12, 17, 10, 30), s, NOW)).toBe(false);
    expect(canStartAt(local(12, 17, 10), s, NOW)).toBe(true);
    expect(canStartAt(local(12, 17, 10), { ...s, bufferMinutes: 60 }, NOW)).toBe(false);
    // Sans battement, un départ pile au début d'un trajet reste occupé
    expect(canStartAt(local(12, 17, 11), { ...s, bufferMinutes: 0 }, NOW)).toBe(false);
    expect(canStartAt(local(12, 17, 10, 59), { ...s, bufferMinutes: 0 }, NOW)).toBe(true);
  });

  it("une indisponibilité qui couvre l'instant, ou commence dans le battement : occupé ; à sa fin : libre", () => {
    const s = schedule([], [[local(12, 20, 8), local(12, 22, 18)]]);
    expect(canStartAt(local(12, 21, 12), s, NOW)).toBe(false);
    expect(canStartAt(local(12, 20, 7, 30), s, NOW)).toBe(false);
    expect(canStartAt(local(12, 20, 7), s, NOW)).toBe(true);
    expect(canStartAt(local(12, 22, 17, 30), s, NOW)).toBe(false);
    expect(canStartAt(local(12, 22, 18), s, NOW)).toBe(true);
  });

  it("une indisponibilité sans fin occupe tout ce qui suit son début", () => {
    const s = schedule([], [[local(12, 20, 8), null]]);
    expect(canStartAt(local(12, 19, 12), s, NOW)).toBe(true);
    expect(canStartAt(local(6, 1, 12, 0, 2027), s, NOW)).toBe(false);
  });
});

describe("weekDaySlots : les créneaux d'une demi-heure de la vue Semaine (6 h à 23 h)", () => {
  it("34 créneaux, de 6 h 00 à 22 h 30, chacun à sa place dans la grille", () => {
    const slots = weekDaySlots(local(12, 17), schedule(), NOW);
    expect(SLOT_MINUTES).toBe(30);
    expect(slots).toHaveLength(34);
    expect(slots[0]).toEqual({ start: local(12, 17, 6), top: 0, height: WEEK_HOUR_HEIGHT / 2, bookable: true });
    expect(slots[1]).toMatchObject({ start: local(12, 17, 6, 30), top: WEEK_HOUR_HEIGHT / 2 });
    expect(slots[33]).toMatchObject({ start: local(12, 17, 22, 30), top: 16.5 * WEEK_HOUR_HEIGHT });
  });

  it("le 17 décembre de la 308 : libre avant 6 h 30, entre 12 h 30 et 13 h 00, puis dès 15 h 30", () => {
    expect(freeTimes(local(12, 17), DECEMBER_17)).toEqual([
      "06:00",
      "12:30",
      "13:00",
      "15:30", "16:00", "16:30", "17:00", "17:30", "18:00", "18:30", "19:00", "19:30",
      "20:00", "20:30", "21:00", "21:30", "22:00", "22:30",
    ]);
  });

  it("aujourd'hui, seuls les créneaux après maintenant sont proposés", () => {
    expect(freeTimes(local(12, 4), schedule())[0]).toBe("10:30");
    expect(freeTimes(local(12, 3), schedule())).toEqual([]);
  });

  it("passage de minuit : un trajet de 22 h à 1 h occupe la fin du premier jour et le début du second", () => {
    const s = schedule([[local(12, 8, 22), local(12, 9, 1)]]);
    expect(freeTimes(local(12, 8), s).slice(-2)).toEqual(["20:30", "21:00"]);
    expect(canStartAt(local(12, 9, 0, 30), s, NOW)).toBe(false);
    expect(canStartAt(local(12, 9, 1), s, NOW)).toBe(true);
    expect(freeTimes(local(12, 9), s)).toHaveLength(34);
  });

  it("au passage à l'heure d'été, les créneaux gardent leur heure locale", () => {
    const before = local(3, 1, 0, 0, 2027);
    const slots = weekDaySlots(local(3, 28, 0, 0, 2027), schedule(), before);
    expect(slots.map((slot) => slot.start.getHours() * 60 + slot.start.getMinutes())).toEqual(
      Array.from({ length: 34 }, (_, i) => 6 * 60 + 30 * i)
    );
    // Un trajet de nuit, de la veille 23 h au matin 6 h 30, à travers le changement d'heure
    const night = schedule([[local(3, 27, 23, 0, 2027), local(3, 28, 6, 30, 2027)]]);
    expect(freeTimes(local(3, 28, 0, 0, 2027), night, before)[0]).toBe("06:30");
  });

  it("une indisponibilité qui commence dans la journée ferme les créneaux à partir de son battement", () => {
    const s = schedule([], [[local(12, 18, 14), local(12, 18, 16)]]);
    const free = freeTimes(local(12, 18), s);
    expect(free).toContain("13:00");
    expect(free).not.toContain("13:30");
    expect(free).not.toContain("15:30");
    expect(free).toContain("16:00");
  });
});

describe("isDayBookable : un jour de la vue Mois est cliquable s'il lui reste un créneau libre", () => {
  it("un jour à venir sans trajet : oui ; un jour passé : non", () => {
    expect(isDayBookable(local(12, 17), schedule(), NOW)).toBe(true);
    expect(isDayBookable(local(12, 3), schedule(), NOW)).toBe(false);
  });

  it("aujourd'hui : s'il reste un créneau après maintenant", () => {
    expect(isDayBookable(local(12, 4), schedule(), NOW)).toBe(true);
    expect(isDayBookable(local(12, 4), schedule(), local(12, 4, 23, 40))).toBe(false);
  });

  it("le 17 décembre de la 308 reste cliquable : il a des créneaux libres entre ses trajets", () => {
    expect(isDayBookable(local(12, 17), DECEMBER_17, NOW)).toBe(true);
  });

  it("un aller-retour du samedi 8 h au lundi 18 h 45 : le samedi matin et le lundi soir restent libres, pas le dimanche", () => {
    const s = schedule([[local(12, 12, 8), local(12, 14, 18, 45)]]);
    expect(isDayBookable(local(12, 12), s, NOW)).toBe(true);
    expect(isDayBookable(local(12, 13), s, NOW)).toBe(false);
    expect(isDayBookable(local(12, 14), s, NOW)).toBe(true);
  });

  it("une indisponibilité de plusieurs jours, ou sans fin, ferme les jours qu'elle couvre", () => {
    const s = schedule([], [[local(12, 20), local(12, 23)]]);
    expect(isDayBookable(local(12, 19), s, NOW)).toBe(true);
    expect(isDayBookable(local(12, 21), s, NOW)).toBe(false);
    expect(isDayBookable(local(12, 22), s, NOW)).toBe(false);
    expect(isDayBookable(local(12, 23), s, NOW)).toBe(true);
    const open = schedule([], [[local(12, 20, 12), null]]);
    expect(isDayBookable(local(12, 20), open, NOW)).toBe(true);
    expect(isDayBookable(local(1, 15, 0, 0, 2027), open, NOW)).toBe(false);
  });
});

describe("toVehicleSchedule : ce que la page du calendrier fournit (dates en texte ISO)", () => {
  it("convertit les trajets (départ, fin) et les périodes (début, fin ou sans fin)", () => {
    const departure = local(12, 17, 9);
    const end = local(12, 17, 10, 15);
    const starts = local(12, 20, 8);
    expect(
      toVehicleSchedule(
        [{ departureTime: departure.toISOString(), endTime: end.toISOString() }],
        [{ startsAt: starts.toISOString(), endsAt: null }],
        45
      )
    ).toEqual({ trips: [{ departure, end }], unavailabilities: [{ startsAt: starts, endsAt: null }], bufferMinutes: 45 });
  });
});
