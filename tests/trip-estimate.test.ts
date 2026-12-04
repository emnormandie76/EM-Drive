// tests/trip-estimate.test.ts — L'heure estimée de l'étape Recherche (demande 5, D82), la durée inconnue (défaut 3),
// la date minimale du formulaire (défaut 11) et le point de départ du « prochain départ » (D85).
// Toutes les dates se construisent à l'heure locale (`new Date(année, mois, jour, h, min)`) et s'attendent à l'heure
// locale : le fichier passe quel que soit le fuseau du poste (vérifié aussi avec TZ=UTC et TZ=America/New_York).

import { describe, expect, it } from "vitest";
import {
  arrivalLine,
  estimateTrip,
  formatDuration,
  nextDepartureFrom,
  type RouteDuration,
  type TripEstimateInput,
} from "@/lib/utils/trip-estimate";
import { todayLocalDate } from "@/lib/utils/local-datetime";

/** Espace insécable, construit ici : un éditeur le rendrait invisible dans le source. */
const NBSP = String.fromCharCode(0xa0);
/** Le texte attendu, écrit avec des espaces ordinaires dans les heures et les jours (« 9 h 45 », « sam. 5 déc. »). */
const nb = (text: string) => text.replace(/(\d) h (\d)/g, `$1${NBSP}h${NBSP}$2`).replace(/(\d) h\b/g, `$1${NBSP}h`);

/** Caen → Paris : 2 h 45 de route. */
const KNOWN: RouteDuration = { status: "known", minutes: 165 };

function input(overrides: Partial<TripEstimateInput> = {}): TripEstimateInput {
  return {
    departureDate: "2026-12-04",
    departureTime: "07:00",
    isRoundTrip: false,
    returnDate: "",
    returnTime: "",
    duration: KNOWN,
    destinationLabel: "Paris",
    returnLabel: "Caen",
    ...overrides,
  };
}

const roundTrip = (overrides: Partial<TripEstimateInput> = {}) =>
  input({ isRoundTrip: true, returnDate: "2026-12-04", returnTime: "18:00", ...overrides });

// ══════════════════════════════════════════════
// Arrivée = départ + durée, à l'heure locale
// ══════════════════════════════════════════════

describe("estimateTrip : l'arrivée estimée sous l'heure de départ (demande 5)", () => {
  it("arrivée = départ + durée, à l'heure locale", () => {
    const estimate = estimateTrip(input());
    expect(estimate.departure).toEqual(new Date(2026, 11, 4, 7, 0));
    expect(estimate.arrival).toEqual(new Date(2026, 11, 4, 9, 45));
    expect(estimate.arrivalText).toBe(nb("Arrivée estimée à Paris : 9 h 45"));
  });

  it("se recalcule à chaque changement d'heure, avec la même durée (aucun appel : fonction pure)", () => {
    expect(estimateTrip(input({ departureTime: "08:30" })).arrival).toEqual(new Date(2026, 11, 4, 11, 15));
    expect(estimateTrip(input({ departureTime: "14:05" })).arrivalText).toBe(nb("Arrivée estimée à Paris : 16 h 50"));
  });

  it("ajoute la durée en temps réel écoulé, même la nuit du changement d'heure", () => {
    const estimate = estimateTrip(input({ departureDate: "2026-10-25", departureTime: "01:30", duration: { status: "known", minutes: 120 } }));
    expect(estimate.arrival!.getTime() - estimate.departure!.getTime()).toBe(120 * 60_000);
  });

  it("redit le jour quand l'arrivée change de jour", () => {
    const estimate = estimateTrip(input({ departureTime: "22:30" }));
    expect(estimate.arrival).toEqual(new Date(2026, 11, 5, 1, 15));
    expect(estimate.arrivalText).toBe(nb(`Arrivée estimée à Paris : sam.${NBSP}5${NBSP}déc., 1 h 15`));
  });

  it("vaut aussi en été", () => {
    expect(estimateTrip(input({ departureDate: "2026-07-15" })).arrivalText).toBe(nb("Arrivée estimée à Paris : 9 h 45"));
  });

  it("dit la durée du trajet", () => {
    expect(estimateTrip(input()).durationText).toBe(nb("Trajet d'environ 2 h 45"));
  });

  it("sans date ou sans heure de départ, aucune arrivée, et la recherche le dit", () => {
    for (const missing of [{ departureDate: "" }, { departureTime: "" }]) {
      const estimate = estimateTrip(input(missing));
      expect(estimate.arrival).toBeNull();
      expect(estimate.arrivalText).toBeNull();
      expect(estimate.blocker).toBe("Veuillez renseigner la date et l'heure de départ.");
    }
  });

  it("un aller simple complet peut partir à la recherche", () => {
    expect(estimateTrip(input()).blocker).toBeNull();
  });
});

// ══════════════════════════════════════════════
// Le retour
// ══════════════════════════════════════════════

describe("estimateTrip : l'arrivée du retour sous l'heure de retour", () => {
  it("retour = départ du retour + la même durée, vers le campus de départ", () => {
    const estimate = estimateTrip(roundTrip());
    expect(estimate.returnDeparture).toEqual(new Date(2026, 11, 4, 18, 0));
    expect(estimate.returnArrival).toEqual(new Date(2026, 11, 4, 20, 45));
    expect(estimate.returnArrivalText).toBe(nb("Arrivée estimée à Caen : 20 h 45"));
    expect(estimate.returnError).toBeNull();
    expect(estimate.blocker).toBeNull();
  });

  it("un retour un autre jour se lit par rapport à son propre départ", () => {
    const estimate = estimateTrip(roundTrip({ returnDate: "2026-12-07" }));
    expect(estimate.returnArrival).toEqual(new Date(2026, 11, 7, 20, 45));
    expect(estimate.returnArrivalText).toBe(nb("Arrivée estimée à Caen : 20 h 45"));
  });

  it("redit le jour quand le retour arrive le lendemain", () => {
    const estimate = estimateTrip(roundTrip({ returnTime: "22:30" }));
    expect(estimate.returnArrivalText).toBe(nb(`Arrivée estimée à Caen : sam.${NBSP}5${NBSP}déc., 1 h 15`));
  });

  it("refuse, avant le clic, un retour qui part avant l'arrivée de l'aller, en disant cette arrivée", () => {
    const estimate = estimateTrip(roundTrip({ returnTime: "09:00" }));
    const message = nb(`Le retour doit partir après l'arrivée estimée de l'aller : ven.${NBSP}4${NBSP}déc., 9 h 45.`);
    expect(estimate.returnError).toBe(message);
    expect(estimate.returnArrivalText).toBeNull();
    expect(estimate.blocker).toBe(message);
  });

  it("refuse un retour qui part pile à l'arrivée de l'aller", () => {
    expect(estimateTrip(roundTrip({ returnTime: "09:45" })).returnError).not.toBeNull();
  });

  it("accepte un retour qui part une minute après l'arrivée", () => {
    expect(estimateTrip(roundTrip({ returnTime: "09:46" })).returnError).toBeNull();
  });

  it("le contrôle suit l'heure de départ : avancer le départ rend le même retour possible", () => {
    expect(estimateTrip(roundTrip({ returnTime: "09:00" })).returnError).not.toBeNull();
    expect(estimateTrip(roundTrip({ departureTime: "06:00", returnTime: "09:00" })).returnError).toBeNull();
  });

  it("sans date ou sans heure de retour, la recherche le dit", () => {
    const estimate = estimateTrip(roundTrip({ returnTime: "" }));
    expect(estimate.returnArrival).toBeNull();
    expect(estimate.blocker).toBe("Veuillez renseigner la date et l'heure de retour.");
  });

  it("un aller simple ignore les champs du retour", () => {
    const estimate = estimateTrip(input({ returnDate: "2026-12-04", returnTime: "06:00" }));
    expect(estimate.returnDeparture).toBeNull();
    expect(estimate.returnError).toBeNull();
    expect(estimate.blocker).toBeNull();
  });
});

// ══════════════════════════════════════════════
// Défaut 3 : durée inconnue, jamais d'heure inventée
// ══════════════════════════════════════════════

describe("estimateTrip : durée inconnue (défaut 3)", () => {
  const unknown = (message: string): RouteDuration => ({ status: "unknown", message });

  it.each([
    ["429", "Trop de requêtes en peu de temps : réessayez dans un instant."],
    ["502", "Impossible de calculer l'itinéraire."],
    ["pas de réponse", "Le serveur ne répond pas. Vérifiez votre connexion, puis réessayez."],
  ])("%s : aucune heure d'arrivée inventée, et l'écran dit pourquoi", (_case, message) => {
    const estimate = estimateTrip(roundTrip({ duration: unknown(message) }));
    expect(estimate.arrival).toBeNull();
    expect(estimate.arrivalText).toBeNull();
    expect(estimate.returnArrival).toBeNull();
    expect(estimate.returnArrivalText).toBeNull();
    expect(estimate.durationText).toBeNull();
    expect(estimate.durationError).toBe(
      `L'heure d'arrivée ne peut pas être estimée : la durée du trajet n'a pas pu être calculée (${message.replace(/\.$/, "")}).`
    );
    // D86 : sans durée, la recherche ne part pas (le propriétaire a choisi de bloquer plutôt que d'avertir)
    expect(estimate.blocker).toBe(estimate.durationError);
  });

  it("le départ reste lu, et un retour avant le départ se refuse quand même", () => {
    const estimate = estimateTrip(roundTrip({ duration: unknown("Impossible de calculer l'itinéraire."), returnTime: "06:00" }));
    expect(estimate.departure).toEqual(new Date(2026, 11, 4, 7, 0));
    expect(estimate.returnError).toBe("Le retour doit partir après le départ de l'aller.");
  });

  it("pendant le calcul, aucune heure, et l'écran le dit", () => {
    const estimate = estimateTrip(input({ duration: { status: "loading" } }));
    expect(estimate.arrival).toBeNull();
    expect(estimate.durationText).toBe("Calcul de la durée du trajet…");
    expect(estimate.blocker).toBe("Calcul de la durée du trajet en cours : réessayez dans un instant.");
  });

  it("sans destination choisie, aucune heure, et la recherche le dit", () => {
    const estimate = estimateTrip(input({ duration: { status: "idle" } }));
    expect(estimate.arrival).toBeNull();
    expect(estimate.durationText).toBeNull();
    expect(estimate.blocker).toBe("Veuillez sélectionner une destination valide.");
  });

  it("une durée nulle ou illisible ne vaut pas une durée connue", () => {
    for (const minutes of [0, -5, Number.NaN]) {
      const estimate = estimateTrip(input({ duration: { status: "known", minutes } }));
      expect(estimate.arrival).toBeNull();
      expect(estimate.blocker).not.toBeNull();
    }
  });
});

// ══════════════════════════════════════════════
// Mise en forme
// ══════════════════════════════════════════════

describe("formatDuration et arrivalLine", () => {
  it("écrit une durée en heures et minutes", () => {
    expect(formatDuration(45)).toBe(`45${NBSP}min`);
    expect(formatDuration(60)).toBe(nb("1 h"));
    expect(formatDuration(61)).toBe(nb("1 h 01"));
    expect(formatDuration(165)).toBe(nb("2 h 45"));
  });

  it("écrit l'arrivée, avec son jour seulement s'il change (récapitulatif de la confirmation, D82)", () => {
    expect(arrivalLine(new Date(2026, 11, 4, 7, 0), new Date(2026, 11, 4, 9, 45), "Paris")).toBe(nb("Arrivée estimée à Paris : 9 h 45"));
    expect(arrivalLine(new Date(2026, 11, 31, 23, 0), new Date(2027, 0, 1, 1, 0), "Paris")).toBe(
      nb(`Arrivée estimée à Paris : ven.${NBSP}1${NBSP}janv., 1 h 00`)
    );
  });
});

// ══════════════════════════════════════════════
// Défaut 11 : la date minimale, à la date locale
// ══════════════════════════════════════════════

describe("todayLocalDate : la date minimale du formulaire (défaut 11)", () => {
  it("à 0 h 30, c'est déjà le jour même (l'UTC dirait la veille à Paris)", () => {
    expect(todayLocalDate(new Date(2026, 11, 4, 0, 30))).toBe("2026-12-04");
  });

  it("à 23 h 30, c'est encore le jour même (l'UTC dirait le lendemain à New York)", () => {
    expect(todayLocalDate(new Date(2026, 11, 3, 23, 30))).toBe("2026-12-03");
  });

  it("vaut aussi en été", () => {
    expect(todayLocalDate(new Date(2026, 6, 15, 0, 15))).toBe("2026-07-15");
    expect(todayLocalDate(new Date(2026, 6, 15, 23, 45))).toBe("2026-07-15");
  });
});

// ══════════════════════════════════════════════
// D85 : le prochain départ, à partir du jour saisi
// ══════════════════════════════════════════════

describe("nextDepartureFrom : à partir de quand chercher le prochain départ (D85)", () => {
  const NOW = new Date(2026, 11, 3, 15, 20);

  it("sans date saisie : maintenant (le serveur prend son heure, l'adresse reste stable)", () => {
    expect(nextDepartureFrom("", NOW)).toBeNull();
  });

  it("le jour même : maintenant", () => {
    expect(nextDepartureFrom("2026-12-03", NOW)).toBeNull();
  });

  it("un jour à venir : dès 0 h, heure locale", () => {
    expect(nextDepartureFrom("2026-12-17", NOW)).toBe(new Date(2026, 11, 17, 0, 0).toISOString());
  });

  it("un jour passé ou illisible : maintenant", () => {
    expect(nextDepartureFrom("2026-12-01", NOW)).toBeNull();
    expect(nextDepartureFrom("pas-une-date", NOW)).toBeNull();
  });
});
