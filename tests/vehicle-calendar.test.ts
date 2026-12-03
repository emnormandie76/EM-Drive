// tests/vehicle-calendar.test.ts — Règles d'affichage du calendrier d'un véhicule (étape 1 du chantier
// « améliorations et défauts ») : période chargée (défaut 6) et place d'un trajet dans la grille de 6 h à 23 h de la
// vue Semaine (défaut 12a). Les dates s'écrivent à l'heure locale, comme le navigateur les affiche.

import { describe, expect, it } from "vitest";
import {
  getCalendarRange,
  layoutWeekTripBlock,
  tripOverlapsDay,
  WEEK_GRID_HEIGHT,
  WEEK_MIN_BLOCK_HEIGHT,
} from "@/lib/utils/calendar";

/** Une date à l'heure locale : 2026, mois de 1 à 12, jour, heure, minute. */
const local = (month: number, day: number, hour = 0, minute = 0, year = 2026) =>
  new Date(year, month - 1, day, hour, minute);

describe("getCalendarRange — la période que le calendrier charge", () => {
  it("vue Semaine : du lundi 0 h au lundi suivant 0 h", () => {
    expect(getCalendarRange("week", local(12, 9, 15, 0))).toEqual({ from: local(12, 7), to: local(12, 14) });
  });

  it("vue Semaine : un dimanche appartient à la semaine commencée le lundi d'avant", () => {
    expect(getCalendarRange("week", local(12, 13, 23, 30))).toEqual({ from: local(12, 7), to: local(12, 14) });
  });

  it("vue Mois : toute la grille affichée, du lundi de la première semaine au lundi après la dernière", () => {
    // Décembre 2026 commence un mardi et finit un jeudi
    expect(getCalendarRange("month", local(12, 17))).toEqual({ from: local(11, 30), to: local(1, 4, 0, 0, 2027) });
  });

  it("au passage à l'heure d'été, les bornes restent à minuit, heure locale", () => {
    const { from, to } = getCalendarRange("week", local(3, 26));
    expect(from).toEqual(local(3, 23));
    expect(to).toEqual(local(3, 30));
  });
});

describe("tripOverlapsDay — les jours où un trajet s'affiche", () => {
  it("un trajet qui passe minuit s'affiche sur les deux jours", () => {
    expect(tripOverlapsDay(local(12, 8, 22), local(12, 9, 1), local(12, 8))).toBe(true);
    expect(tripOverlapsDay(local(12, 8, 22), local(12, 9, 1), local(12, 9))).toBe(true);
  });

  it("un trajet qui finit pile à minuit ne déborde pas sur le lendemain", () => {
    expect(tripOverlapsDay(local(12, 8, 22), local(12, 9), local(12, 9))).toBe(false);
  });

  it("un trajet qui part à minuit s'affiche ce jour-là, pas la veille", () => {
    expect(tripOverlapsDay(local(12, 9), local(12, 9, 2), local(12, 9))).toBe(true);
    expect(tripOverlapsDay(local(12, 9), local(12, 9, 2), local(12, 8))).toBe(false);
  });
});

describe("layoutWeekTripBlock — un trajet dans la grille de 6 h à 23 h (défaut 12a)", () => {
  const tuesday = local(12, 8);

  it("un trajet dans la grille : à sa place, sans repère", () => {
    expect(layoutWeekTripBlock(local(12, 8, 9), local(12, 8, 11, 30), tuesday)).toEqual({
      top: 180,
      height: 150,
      startLabel: null,
      endLabel: null,
    });
  });

  it("parti avant 6 h : coupé en haut, l'heure réelle du départ est dite", () => {
    expect(layoutWeekTripBlock(local(12, 8, 5, 30), local(12, 8, 7), tuesday)).toEqual({
      top: 0,
      height: 60,
      startLabel: "05:30",
      endLabel: null,
    });
  });

  it("fini après 23 h : coupé en bas, l'heure réelle de la fin est dite", () => {
    expect(layoutWeekTripBlock(local(12, 8, 22), local(12, 8, 23, 45), tuesday)).toEqual({
      top: 960,
      height: 60,
      startLabel: null,
      endLabel: "23:45",
    });
  });

  it("fini pile à 23 h : à sa place, sans repère", () => {
    expect(layoutWeekTripBlock(local(12, 8, 22), local(12, 8, 23), tuesday)).toEqual({
      top: 960,
      height: 60,
      startLabel: null,
      endLabel: null,
    });
  });

  it("tout entier avant 6 h : il ne disparaît plus, il s'affiche en haut avec ses deux heures", () => {
    expect(layoutWeekTripBlock(local(12, 8, 2), local(12, 8, 4), tuesday)).toEqual({
      top: 0,
      height: WEEK_MIN_BLOCK_HEIGHT,
      startLabel: "02:00",
      endLabel: "04:00",
    });
  });

  it("tout entier après 23 h : il s'affiche en bas avec ses deux heures", () => {
    expect(layoutWeekTripBlock(local(12, 8, 23, 15), local(12, 8, 23, 50), tuesday)).toEqual({
      top: WEEK_GRID_HEIGHT - WEEK_MIN_BLOCK_HEIGHT,
      height: WEEK_MIN_BLOCK_HEIGHT,
      startLabel: "23:15",
      endLabel: "23:50",
    });
  });

  it("un trajet qui passe minuit : la fin le jour du départ, le départ le lendemain, avec le jour", () => {
    expect(layoutWeekTripBlock(local(12, 8, 22), local(12, 9, 1), tuesday)).toEqual({
      top: 960,
      height: 60,
      startLabel: null,
      endLabel: "mer. 01:00",
    });
    expect(layoutWeekTripBlock(local(12, 8, 22), local(12, 9, 1), local(12, 9))).toEqual({
      top: 0,
      height: WEEK_MIN_BLOCK_HEIGHT,
      startLabel: "mar. 22:00",
      endLabel: "01:00",
    });
  });

  it("le jour du milieu d'un trajet de plusieurs jours : toute la colonne, départ et fin datés", () => {
    expect(layoutWeekTripBlock(local(12, 7, 8), local(12, 9, 18), tuesday)).toEqual({
      top: 0,
      height: WEEK_GRID_HEIGHT,
      startLabel: "lun. 08:00",
      endLabel: "mer. 18:00",
    });
  });

  it("un trajet court garde une hauteur cliquable, sans sortir de la grille", () => {
    expect(layoutWeekTripBlock(local(12, 8, 10), local(12, 8, 10, 10), tuesday)).toEqual({
      top: 240,
      height: WEEK_MIN_BLOCK_HEIGHT,
      startLabel: null,
      endLabel: null,
    });
    expect(layoutWeekTripBlock(local(12, 8, 22, 50), local(12, 8, 23), tuesday)).toEqual({
      top: WEEK_GRID_HEIGHT - WEEK_MIN_BLOCK_HEIGHT,
      height: WEEK_MIN_BLOCK_HEIGHT,
      startLabel: null,
      endLabel: null,
    });
  });

  it("un trajet d'un autre jour : rien", () => {
    expect(layoutWeekTripBlock(local(12, 9, 9), local(12, 9, 11), tuesday)).toBeNull();
    expect(layoutWeekTripBlock(local(12, 7, 22), local(12, 8), tuesday)).toBeNull();
  });

  it("le jour du passage à l'heure d'été, l'heure affichée reste l'heure locale", () => {
    expect(layoutWeekTripBlock(local(3, 29, 9), local(3, 29, 10), local(3, 29))).toEqual({
      top: 180,
      height: 60,
      startLabel: null,
      endLabel: null,
    });
  });
});
