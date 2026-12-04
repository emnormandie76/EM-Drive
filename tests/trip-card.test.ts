// tests/trip-card.test.ts — La carte d'un trajet de la page Trajets (étape 5 du chantier « améliorations et défauts »).
// Défaut 12d : la carte disait « Passé » dès le départ, même pendant le trajet ; elle dit « En cours » jusqu'à la fin
// (arrivée de l'aller, ou du retour), comme `getTripDisplayStatus`. Défaut 8 : la ligne du retour d'un aller-retour
// n'avait pas de lieu d'arrivée (`returnCampus` absent de la réponse) ; le lieu suit la règle de l'encart de l'accueil
// et de la position du véhicule (`tripReturnPlace`). Les heures s'écrivent comme ailleurs (D81) : « 9 h 45 », avec le
// jour quand il change. Dates construites à l'heure locale : les tests passent quel que soit le fuseau du poste
// (vérifié aussi avec TZ=UTC et TZ=America/New_York).

import { describe, expect, it } from "vitest";
import { describeTripCard, tripTimeBadge, type TripCardView } from "@/lib/utils/trip-card";
import { tripReturnPlace } from "@/lib/utils/trip-places";

/** Une date à l'heure locale : mois de 1 à 12. */
const local = (month: number, day: number, hour = 0, minute = 0, year = 2026) =>
  new Date(year, month - 1, day, hour, minute);

const NBSP = String.fromCharCode(0xa0);
/** Les espaces insécables lus comme des espaces, pour comparer. */
const plain = (text: string) => text.split(NBSP).join(" ");

/** Un aller simple Caen → Le Havre, mar. 8 déc. 2026, 10 h 00 → 11 h 15. */
function trip(overrides: Partial<TripCardView> = {}): TripCardView {
  return {
    type: "ONE_WAY",
    status: "SCHEDULED",
    originCampus: { name: "Caen" },
    destinationCampus: { name: "Le Havre" },
    destinationOtherLabel: null,
    returnCampus: null,
    departureTime: local(12, 8, 10, 0).toISOString(),
    estimatedArrivalTime: local(12, 8, 11, 15).toISOString(),
    returnDepartureTime: null,
    estimatedReturnArrivalTime: null,
    ...overrides,
  };
}

/** L'aller-retour Caen → Paris du ven. 4 déc. : 7 h 00 → 9 h 45, retour 18 h 00 → 20 h 45, ramené à Caen. */
const roundTrip = (overrides: Partial<TripCardView> = {}) =>
  trip({
    type: "ROUND_TRIP",
    destinationCampus: { name: "Paris" },
    returnCampus: { name: "Caen" },
    departureTime: local(12, 4, 7, 0).toISOString(),
    estimatedArrivalTime: local(12, 4, 9, 45).toISOString(),
    returnDepartureTime: local(12, 4, 18, 0).toISOString(),
    estimatedReturnArrivalTime: local(12, 4, 20, 45).toISOString(),
    ...overrides,
  });

/** Les lignes de la carte, espaces insécables lus comme des espaces. */
const legsOf = (view: TripCardView) =>
  describeTripCard(view).legs.map((leg) => ({
    from: { time: plain(leg.from.time), place: leg.from.place },
    to: { time: plain(leg.to.time), place: leg.to.place },
  }));

describe("tripTimeBadge — défaut 12d : « En cours » pendant le trajet", () => {
  const oneWay = trip();
  const departure = new Date(oneWay.departureTime);
  const arrival = new Date(oneWay.estimatedArrivalTime);
  const ms = (date: Date, delta: number) => new Date(date.getTime() + delta);

  it("avant le départ : « À venir »", () => {
    expect(tripTimeBadge(oneWay, ms(departure, -60_000))).toBe("À venir");
  });

  it("pile au départ, puis pendant le trajet : « En cours » (il disait « Passé » dès le départ)", () => {
    expect(tripTimeBadge(oneWay, departure)).toBe("En cours");
    expect(tripTimeBadge(oneWay, local(12, 8, 10, 30))).toBe("En cours");
    expect(tripTimeBadge(oneWay, ms(arrival, -1))).toBe("En cours");
  });

  it("à l'arrivée et après : « Passé »", () => {
    expect(tripTimeBadge(oneWay, arrival)).toBe("Passé");
    expect(tripTimeBadge(oneWay, local(12, 9, 8, 0))).toBe("Passé");
  });

  it("aller-retour : « En cours » jusqu'à l'arrivée du retour, journée sur place comprise", () => {
    const round = roundTrip();
    expect(tripTimeBadge(round, local(12, 4, 8, 0))).toBe("En cours");
    expect(tripTimeBadge(round, local(12, 4, 13, 0))).toBe("En cours");
    expect(tripTimeBadge(round, local(12, 4, 20, 0))).toBe("En cours");
    expect(tripTimeBadge(round, local(12, 4, 20, 45))).toBe("Passé");
  });

  it("trajet annulé : aucun badge de temps (la carte dit « Annulé »)", () => {
    expect(tripTimeBadge(trip({ status: "CANCELLED" }), local(12, 8, 10, 30))).toBeNull();
  });
});

describe("describeTripCard — les lignes de la carte", () => {
  it("aller simple : le jour en titre, l'heure et le lieu du départ et de l'arrivée", () => {
    const card = describeTripCard(trip());
    expect(plain(card.day)).toBe("mardi 8 décembre");
    expect(legsOf(trip())).toEqual([
      { from: { time: "10 h 00", place: "Caen" }, to: { time: "11 h 15", place: "Le Havre" } },
    ]);
  });

  it("aller-retour : l'aller, puis le retour de la destination au campus de retour (défaut 8)", () => {
    expect(legsOf(roundTrip())).toEqual([
      { from: { time: "7 h 00", place: "Caen" }, to: { time: "9 h 45", place: "Paris" } },
      { from: { time: "18 h 00", place: "Paris" }, to: { time: "20 h 45", place: "Caen" } },
    ]);
  });

  it("défaut 8 : sans campus de retour dans la réponse, le retour ramène au campus de départ, jamais à un lieu vide", () => {
    expect(legsOf(roundTrip({ returnCampus: undefined }))[1].to.place).toBe("Caen");
    expect(legsOf(roundTrip({ returnCampus: null }))[1].to.place).toBe("Caen");
  });

  it("destination « Autre » : le libellé, et le retour vers le campus de retour choisi", () => {
    const other = roundTrip({
      type: "ROUND_TRIP_OTHER",
      originCampus: { name: "Paris" },
      destinationCampus: null,
      destinationOtherLabel: "Rouen",
      returnCampus: { name: "Le Havre" },
    });
    expect(legsOf(other).map((leg) => [leg.from.place, leg.to.place])).toEqual([
      ["Paris", "Rouen"],
      ["Rouen", "Le Havre"],
    ]);
  });

  it("sans destination lisible : « Destination inconnue »", () => {
    expect(legsOf(trip({ destinationCampus: null }))[0].to.place).toBe("Destination inconnue");
  });

  it("une arrivée après minuit porte son jour (D81)", () => {
    const late = trip({ departureTime: local(12, 8, 22, 30).toISOString(), estimatedArrivalTime: local(12, 9, 2, 15).toISOString() });
    expect(legsOf(late)[0]).toEqual({ from: { time: "22 h 30", place: "Caen" }, to: { time: "mer. 9 déc., 2 h 15", place: "Le Havre" } });
  });

  it("un retour un autre jour porte son jour ; son arrivée, le même jour que lui, non", () => {
    const later = roundTrip({
      departureTime: local(12, 12, 7, 0).toISOString(),
      estimatedArrivalTime: local(12, 12, 9, 45).toISOString(),
      returnDepartureTime: local(12, 14, 15, 0).toISOString(),
      estimatedReturnArrivalTime: local(12, 14, 17, 45).toISOString(),
    });
    expect(legsOf(later)[1]).toEqual({
      from: { time: "lun. 14 déc., 15 h 00", place: "Paris" },
      to: { time: "17 h 45", place: "Caen" },
    });
  });

  it("un retour qui finit après minuit porte le jour de son arrivée", () => {
    const night = roundTrip({
      departureTime: local(12, 10, 19, 0).toISOString(),
      estimatedArrivalTime: local(12, 10, 21, 45).toISOString(),
      returnDepartureTime: local(12, 10, 22, 0).toISOString(),
      estimatedReturnArrivalTime: local(12, 11, 0, 45).toISOString(),
    });
    expect(legsOf(night)[1]).toEqual({
      from: { time: "22 h 00", place: "Paris" },
      to: { time: "ven. 11 déc., 0 h 45", place: "Caen" },
    });
  });

  it("été : l'heure locale", () => {
    const summer = trip({ departureTime: local(7, 14, 8, 5).toISOString(), estimatedArrivalTime: local(7, 14, 9, 20).toISOString() });
    expect(plain(describeTripCard(summer).day)).toBe("mardi 14 juillet");
    expect(legsOf(summer)[0].from.time).toBe("8 h 05");
  });

  it("aller-retour sans heures de retour : l'aller seul", () => {
    expect(legsOf(roundTrip({ returnDepartureTime: null, estimatedReturnArrivalTime: null }))).toHaveLength(1);
  });

  it("les heures ne se coupent pas en fin de ligne (espaces insécables)", () => {
    const [leg] = describeTripCard(trip()).legs;
    expect(leg.from.time).toBe(`10${NBSP}h${NBSP}00`);
  });
});

describe("tripReturnPlace — où un aller-retour ramène, une seule règle (carte, encart de l'accueil, position)", () => {
  const base = { originCampus: { name: "Caen" } };

  it("aller simple : aucun retour", () => {
    expect(tripReturnPlace({ ...base, type: "ONE_WAY", returnCampus: { name: "Paris" } })).toBeNull();
  });

  it("aller-retour : le campus de départ, comme la position du véhicule", () => {
    expect(tripReturnPlace({ ...base, type: "ROUND_TRIP", returnCampus: { name: "Caen" } })).toBe("Caen");
    expect(tripReturnPlace({ ...base, type: "ROUND_TRIP", returnCampus: null })).toBe("Caen");
  });

  it("aller-retour vers une adresse « Autre » : le campus de retour, sinon le campus de départ", () => {
    expect(tripReturnPlace({ ...base, type: "ROUND_TRIP_OTHER", returnCampus: { name: "Le Havre" } })).toBe("Le Havre");
    expect(tripReturnPlace({ ...base, type: "ROUND_TRIP_OTHER", returnCampus: null })).toBe("Caen");
    expect(tripReturnPlace({ ...base, type: "ROUND_TRIP_OTHER" })).toBe("Caen");
  });
});
