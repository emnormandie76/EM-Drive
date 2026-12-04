// tests/booking-prefill.test.ts — Ce que l'adresse de la réservation (/trips/new) préremplit (étape 4 du chantier
// « améliorations et défauts » : demande 7, défaut 5, D87, D88). Fonctions pures, à l'heure locale (piège 5) : vertes
// aussi en UTC et à New York. Préremplir n'est jamais réserver (piège 6) : une valeur illisible s'ignore, sans erreur ;
// un identifiant bien formé mais inconnu s'ignore quand le serveur répond 404 (tests/vehicle-position.test.ts).

import { describe, expect, it } from "vitest";
import {
  buildBookingHref,
  initialCampusChoice,
  parseBookingPrefill,
  positionInstant,
} from "@/lib/utils/booking-prefill";

/** Une date à l'heure locale : mois de 1 à 12, jour, heure, minute, année (2026 par défaut). */
const local = (month: number, day: number, hour = 0, minute = 0, year = 2026) =>
  new Date(year, month - 1, day, hour, minute);

/** Le vendredi 4 décembre 2026 à 10 h 00, heure locale. */
const NOW = local(12, 4, 10);
const parse = (query: string, now = NOW) => parseBookingPrefill(new URLSearchParams(query), now);
const EMPTY = { vehicleId: null, originCampusId: null, date: null, time: null };

describe("parseBookingPrefill : lecture de l'adresse (piège 6)", () => {
  it("lit le véhicule, le campus de départ, la date et l'heure", () => {
    expect(parse("vehicleId=cmvs4jzyd0003cgfi2w1sl33v&originCampusId=campus-1&date=2026-12-17&time=10:30")).toEqual({
      vehicleId: "cmvs4jzyd0003cgfi2w1sl33v",
      originCampusId: "campus-1",
      date: "2026-12-17",
      time: "10:30",
    });
  });

  it("défaut 5 : le véhicule du bouton « Réserver » d'une carte de l'accueil est lu", () => {
    expect(parse("vehicleId=vehicle-1&originCampusId=campus-2")).toEqual({
      ...EMPTY,
      vehicleId: "vehicle-1",
      originCampusId: "campus-2",
    });
  });

  it("sans paramètre : rien n'est prérempli", () => {
    expect(parse("")).toEqual(EMPTY);
  });

  it("un identifiant mal formé s'ignore", () => {
    for (const value of ["", "%20%20", "..%2Fadmin", "%3Cscript%3E", "a%20b", "a".repeat(65)]) {
      expect(parse(`vehicleId=${value}&originCampusId=${value}`)).toEqual(EMPTY);
    }
  });

  it("une date illisible s'ignore, avec son heure", () => {
    for (const date of ["17%2F12%2F2026", "2026-12-32", "2026-02-30", "2026-13-01", "demain", "2026-12-17T10%3A00", "20261217", "2026-1-7"]) {
      expect(parse(`date=${date}&time=10:00`)).toEqual(EMPTY);
    }
  });

  it("une date passée s'ignore, avec son heure ; aujourd'hui est gardé", () => {
    expect(parse("date=2026-12-03&time=11:00")).toEqual(EMPTY);
    expect(parse("date=2026-12-04").date).toBe("2026-12-04");
  });

  it("une heure hors format s'ignore, la date reste", () => {
    for (const time of ["25:00", "9:30", "10h30", "10:60", "10:30:00", "", "midi"]) {
      expect(parse(`date=2026-12-17&time=${time}`)).toEqual({ ...EMPTY, date: "2026-12-17" });
    }
  });

  it("une heure sans date s'ignore", () => {
    expect(parse("time=10:30")).toEqual(EMPTY);
  });

  it("aujourd'hui, une heure passée ou pile maintenant s'ignore ; plus tard, elle est gardée", () => {
    expect(parse("date=2026-12-04&time=09:30")).toEqual({ ...EMPTY, date: "2026-12-04" });
    expect(parse("date=2026-12-04&time=10:00")).toEqual({ ...EMPTY, date: "2026-12-04" });
    expect(parse("date=2026-12-04&time=10:30")).toEqual({ ...EMPTY, date: "2026-12-04", time: "10:30" });
  });

  it("passage de minuit : à 23 h 50, le lendemain est à venir ; à 0 h 30, la veille est passée", () => {
    expect(parse("date=2026-12-05&time=00:15", local(12, 4, 23, 50))).toEqual({ ...EMPTY, date: "2026-12-05", time: "00:15" });
    expect(parse("date=2026-12-04&time=23:00", local(12, 5, 0, 30))).toEqual(EMPTY);
  });

  it("l'été aussi, la date est locale", () => {
    expect(parse("date=2027-07-14&time=08:00", local(7, 13, 23, 30, 2027))).toEqual({ ...EMPTY, date: "2027-07-14", time: "08:00" });
  });

  it("une heure qui n'existe pas ce jour-là, à l'heure locale (passage à l'heure d'été), s'ignore", () => {
    // À Paris, le 28 mars 2027, on passe de 2 h à 3 h : 2 h 30 n'existe pas. En UTC ou à New York, elle existe.
    const exists = new Date(2027, 2, 28, 2, 30).getHours() === 2;
    expect(parse("date=2027-03-28&time=02:30").time).toBe(exists ? "02:30" : null);
    expect(parse("date=2027-03-28&time=03:30").time).toBe("03:30");
  });
});

describe("positionInstant : l'heure à laquelle le serveur lit le campus du véhicule (D88)", () => {
  it("date et heure (vue Semaine) : cet instant", () => {
    expect(positionInstant({ ...EMPTY, vehicleId: "v", date: "2026-12-17", time: "13:00" }, NOW)).toEqual({
      at: local(12, 17, 13),
      kind: "time",
    });
  });

  it("date seule (vue Mois) : le début de ce jour, heure locale", () => {
    expect(positionInstant({ ...EMPTY, vehicleId: "v", date: "2026-12-17" }, NOW)).toEqual({ at: local(12, 17), kind: "day" });
  });

  it("date seule, aujourd'hui : maintenant", () => {
    expect(positionInstant({ ...EMPTY, vehicleId: "v", date: "2026-12-04" }, NOW)).toEqual({ at: NOW, kind: "now" });
  });

  it("sans date (bouton « Réserver » d'une carte) : maintenant", () => {
    expect(positionInstant({ ...EMPTY, vehicleId: "v" }, NOW)).toEqual({ at: NOW, kind: "now" });
  });
});

describe("buildBookingHref : l'adresse que le calendrier ouvre (D87)", () => {
  it("vue Semaine : le véhicule, la date et l'heure, relus tels quels", () => {
    const href = buildBookingHref({ vehicleId: "vehicle-1", date: "2026-12-17", time: "10:30" });
    expect(href.startsWith("/trips/new?")).toBe(true);
    expect(parse(href.slice(href.indexOf("?") + 1))).toEqual({ ...EMPTY, vehicleId: "vehicle-1", date: "2026-12-17", time: "10:30" });
  });

  it("vue Mois : le véhicule et la date seuls", () => {
    expect(buildBookingHref({ vehicleId: "vehicle-1", date: "2026-12-17" })).toBe("/trips/new?vehicleId=vehicle-1&date=2026-12-17");
  });
});

describe("initialCampusChoice : les campus proposés à l'ouverture de la réservation", () => {
  const CAMPUSES = ["caen", "le-havre", "paris"];

  it("le campus de départ demandé, et une destination différente (le premier autre campus)", () => {
    expect(initialCampusChoice(CAMPUSES, "le-havre")).toEqual({ origin: "le-havre", destination: "caen" });
    expect(initialCampusChoice(CAMPUSES, "caen")).toEqual({ origin: "caen", destination: "le-havre" });
    expect(initialCampusChoice(CAMPUSES, "paris")).toEqual({ origin: "paris", destination: "caen" });
  });

  it("un campus inconnu ou absent : le premier campus (une adresse bricolée s'ignore)", () => {
    expect(initialCampusChoice(CAMPUSES, "inconnu")).toEqual({ origin: "caen", destination: "le-havre" });
    expect(initialCampusChoice(CAMPUSES, null)).toEqual({ origin: "caen", destination: "le-havre" });
  });

  it("un seul campus, ou aucun", () => {
    expect(initialCampusChoice(["caen"], "caen")).toEqual({ origin: "caen", destination: "caen" });
    expect(initialCampusChoice([], "caen")).toBeNull();
  });
});
