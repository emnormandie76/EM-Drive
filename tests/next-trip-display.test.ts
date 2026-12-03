// tests/next-trip-display.test.ts — Mise en forme de l'encart bleu de l'accueil (demande 4, D79, D80, D81)
// Depuis la remarque du propriétaire à l'essai (D81), l'aller et le retour s'écrivent chacun sur sa ligne, avec son
// jour, son départ et son arrivée : « Aller · Caen → Paris · ven. 4 déc., 7 h 00 → 9 h 45 », puis « Retour · Paris →
// Caen · ven. 4 déc., 18 h 00 → 20 h 45 ». La première version disait « Caen → Paris · 7 h 00 → 20 h 45 » et
// « Retour vers Caen, départ à 18 h 00 », sans jour : on croyait l'aller long de 14 heures.
// Les dates s'écrivent à l'heure locale, comme le navigateur les affiche : les tests construisent des dates locales,
// et passent donc quel que soit le fuseau du poste (vérifié aussi avec TZ=UTC et TZ=America/New_York).

import { describe, expect, it } from "vitest";
import {
  bookButtonLabel,
  describeNextTrip,
  nextTripLinkLabel,
  showJoinButton,
  type NextTripView,
} from "@/lib/utils/next-trip";

/** Une date à l'heure locale : mois de 1 à 12. */
const local = (month: number, day: number, hour = 0, minute = 0, year = 2026) =>
  new Date(year, month - 1, day, hour, minute);

const NBSP = String.fromCharCode(0xa0);
/** Les espaces insécables (qui gardent « 9 h 00 » d'un bloc) lus comme des espaces, pour comparer. */
const plain = (text: string) => text.split(NBSP).join(" ");
/** Les lignes d'un encart, espaces insécables lus comme des espaces. */
const legsOf = (trip: NextTripView) =>
  describeNextTrip(trip).legs.map((leg) => ({ label: leg.label, route: plain(leg.route), schedule: plain(leg.schedule) }));

/** Un aller simple Caen → Le Havre, mar. 8 déc. 2026, 10 h 00 → 11 h 15, conduit par Camille Martin. */
function trip(overrides: Partial<NextTripView> = {}): NextTripView {
  return {
    id: "trip-1",
    type: "ONE_WAY",
    origin: "Caen",
    destination: "Le Havre",
    returnTo: null,
    departureTime: local(12, 8, 10, 0).toISOString(),
    estimatedArrivalTime: local(12, 8, 11, 15).toISOString(),
    returnDepartureTime: null,
    endTime: local(12, 8, 11, 15).toISOString(),
    driverName: "Camille Martin",
    seatsAvailable: 3,
    callerRole: null,
    canJoin: true,
    ...overrides,
  };
}

/** L'aller-retour de la remarque du propriétaire : Caen → Paris, ven. 4 déc., 7 h 00 → 9 h 45, retour 18 h 00 → 20 h 45. */
const roundTrip = (overrides: Partial<NextTripView> = {}) =>
  trip({
    type: "ROUND_TRIP",
    origin: "Caen",
    destination: "Paris",
    returnTo: "Caen",
    departureTime: local(12, 4, 7, 0).toISOString(),
    estimatedArrivalTime: local(12, 4, 9, 45).toISOString(),
    returnDepartureTime: local(12, 4, 18, 0).toISOString(),
    endTime: local(12, 4, 20, 45).toISOString(),
    ...overrides,
  });

describe("describeNextTrip — chaque trajet sur sa ligne, avec son jour (D81)", () => {
  it("aller simple : une ligne, du départ à l'arrivée", () => {
    const d = describeNextTrip(trip());
    expect(d.kind).toBe("Aller simple");
    expect(legsOf(trip())).toEqual([
      { label: null, route: "Caen → Le Havre", schedule: "mar. 8 déc., 10 h 00 → 11 h 15" },
    ]);
  });

  it("aller-retour : l'aller jusqu'à son arrivée, puis le retour, chacun avec son jour", () => {
    expect(describeNextTrip(roundTrip()).kind).toBe("Aller-retour");
    expect(legsOf(roundTrip())).toEqual([
      { label: "Aller", route: "Caen → Paris", schedule: "ven. 4 déc., 7 h 00 → 9 h 45" },
      { label: "Retour", route: "Paris → Caen", schedule: "ven. 4 déc., 18 h 00 → 20 h 45" },
    ]);
  });

  it("destination « Autre » : le retour part de l'adresse et va au campus de retour", () => {
    expect(legsOf(roundTrip({ type: "ROUND_TRIP_OTHER", origin: "Le Havre", destination: "Rouen", returnTo: "Paris" }))).toEqual([
      { label: "Aller", route: "Le Havre → Rouen", schedule: "ven. 4 déc., 7 h 00 → 9 h 45" },
      { label: "Retour", route: "Rouen → Paris", schedule: "ven. 4 déc., 18 h 00 → 20 h 45" },
    ]);
  });

  it("un retour un autre jour que l'aller porte son propre jour", () => {
    const legs = legsOf(
      roundTrip({ returnDepartureTime: local(12, 6, 16, 0).toISOString(), endTime: local(12, 6, 18, 45).toISOString() })
    );
    expect(legs[1]).toEqual({ label: "Retour", route: "Paris → Caen", schedule: "dim. 6 déc., 16 h 00 → 18 h 45" });
  });

  it("un trajet qui passe minuit redit le jour de l'arrivée", () => {
    const legs = legsOf(
      trip({
        departureTime: local(12, 6, 22, 0).toISOString(),
        estimatedArrivalTime: local(12, 7, 1, 30).toISOString(),
        endTime: local(12, 7, 1, 30).toISOString(),
      })
    );
    expect(legs[0].schedule).toBe("dim. 6 déc., 22 h 00 → lun. 7 déc., 1 h 30");
  });

  it("heure locale, l'été aussi : minuit s'écrit « 0 h 05 », juillet « juil. »", () => {
    const legs = legsOf(
      trip({
        departureTime: local(7, 4, 0, 5).toISOString(),
        estimatedArrivalTime: local(7, 4, 2, 0).toISOString(),
        endTime: local(7, 4, 2, 0).toISOString(),
      })
    );
    expect(legs[0].schedule).toBe("sam. 4 juil., 0 h 05 → 2 h 00");
  });

  it("le jour et les heures ne se coupent pas ; la flèche reste avec l'heure d'arrivée", () => {
    const [leg] = describeNextTrip(trip()).legs;
    expect(leg.schedule).toContain(["mar.", "8", "déc."].join(NBSP));
    expect(leg.schedule).toContain(`10${NBSP}h${NBSP}00 →${NBSP}11${NBSP}h${NBSP}15`);
  });

  it("un aller-retour sans heure de retour en base : l'aller seul, jamais une ligne vide", () => {
    expect(legsOf(roundTrip({ returnDepartureTime: null }))).toHaveLength(1);
  });

  it("le texte lu par un lecteur d'écran dit tout l'encart", () => {
    expect(plain(describeNextTrip(roundTrip()).text)).toBe(
      "Aller-retour. Aller : Caen → Paris, ven. 4 déc., 7 h 00 → 9 h 45. Retour : Paris → Caen, ven. 4 déc., 18 h 00 → 20 h 45."
    );
    expect(plain(describeNextTrip(trip()).text)).toBe("Aller simple. Caen → Le Havre, mar. 8 déc., 10 h 00 → 11 h 15.");
  });
});

describe("describeNextTrip — conducteur, places, place de l'appelant", () => {
  it("le conducteur, ou « vous » quand c'est l'appelant", () => {
    expect(describeNextTrip(trip()).driver).toBe("Conducteur : Camille Martin");
    expect(describeNextTrip(trip({ callerRole: "driver", canJoin: false })).driver).toBe("Conducteur : vous");
  });

  it("places restantes", () => {
    expect(describeNextTrip(trip({ seatsAvailable: 3 })).seats).toBe("3 places libres");
    expect(describeNextTrip(trip({ seatsAvailable: 1 })).seats).toBe("1 place libre");
    expect(describeNextTrip(trip({ seatsAvailable: 0, canJoin: false })).seats).toBe("Complet");
  });

  it("« Vous êtes passager de ce trajet » pour un passager, rien sinon", () => {
    expect(describeNextTrip(trip({ callerRole: "passenger", canJoin: false })).role).toBe("Vous êtes passager de ce trajet");
    expect(describeNextTrip(trip()).role).toBeNull();
    expect(describeNextTrip(trip({ callerRole: "driver", canJoin: false })).role).toBeNull();
  });
});

describe("showJoinButton et nextTripLinkLabel — l'encart mène toujours au trajet (D79, D81)", () => {
  const before = local(12, 8, 9, 0);

  it("« Devenir passager » quand le serveur le permet et que le trajet n'est pas parti", () => {
    expect(showJoinButton(trip(), before)).toBe(true);
    expect(nextTripLinkLabel(trip(), before)).toBe("Devenir passager");
  });

  it("« Voir le trajet » quand le serveur ne le permet pas (complet, conducteur, déjà passager)", () => {
    expect(showJoinButton(trip({ canJoin: false }), before)).toBe(false);
    expect(nextTripLinkLabel(trip({ canJoin: false }), before)).toBe("Voir le trajet");
  });

  it("« Voir le trajet » dès le départ, même avant la prochaine lecture de la flotte", () => {
    expect(nextTripLinkLabel(trip(), local(12, 8, 10, 0))).toBe("Voir le trajet");
    expect(nextTripLinkLabel(trip(), local(12, 8, 10, 30))).toBe("Voir le trajet");
  });
});

describe("bookButtonLabel — « Réserver » ou « Réserver un autre trajet » (D80)", () => {
  it("« Réserver un autre trajet » seulement quand l'encart bleu s'affiche", () => {
    expect(bookButtonLabel(trip())).toBe("Réserver un autre trajet");
    expect(bookButtonLabel(null)).toBe("Réserver");
  });
});
