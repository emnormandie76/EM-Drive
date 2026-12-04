// tests/admin-trip-times.test.ts — Défaut 13 du chantier « améliorations et défauts » (D90, règle de D86 retenue
// par le propriétaire, D97) : la modale admin d'un trajet lisait l'itinéraire dès son ouverture (un appel à quota à
// chaque fois, D44) et comptait 1 h quand il échouait, sans le dire. Désormais :
// - tant que le départ et la destination sont ceux du trajet, ses durées enregistrées servent (aller et retour,
//   comme « Modifier les horaires », D61), sans aucun appel ;
// - quand ils changent, la durée se lit une fois par paire (`loadRouteMinutes`) ;
// - si elle manque, aucune heure n'est inventée : la cause est dite et l'enregistrement est bloqué.
// Heures saisies à l'heure du navigateur : vert aussi avec TZ=UTC et TZ=America/New_York.

import { describe, expect, it } from "vitest";
import {
  adminDurationSource,
  adminTripEstimate,
  type AdminDurationSource,
  type AdminTripRecord,
  type CampusPoint,
} from "@/lib/utils/admin-trip-times";
import { fromLocalFields } from "@/lib/utils/local-datetime";
import type { RouteDuration } from "@/lib/utils/trip-estimate";

const NBSP = String.fromCharCode(0xa0);

const CAMPUSES: CampusPoint[] = [
  { id: "caen", longitude: -0.37, latitude: 49.18 },
  { id: "paris", longitude: 2.35, latitude: 48.85 },
  { id: "le-havre", longitude: 0.11, latitude: 49.49 },
];

/** Un aller-retour Caen → Paris : aller de 2 h 15, retour de 2 h 20 (durées distinctes, D61). */
function storedTrip(overrides: Partial<AdminTripRecord> = {}): AdminTripRecord {
  return {
    originCampusId: "caen",
    destinationCampusId: "paris",
    destinationOtherLat: null,
    destinationOtherLng: null,
    departureTime: "2026-12-08T09:00:00.000Z",
    estimatedArrivalTime: "2026-12-08T11:15:00.000Z",
    returnDepartureTime: "2026-12-08T17:00:00.000Z",
    estimatedReturnArrivalTime: "2026-12-08T19:20:00.000Z",
    ...overrides,
  };
}

const IDLE: RouteDuration = { status: "idle" };

function estimate(source: AdminDurationSource, route: RouteDuration = IDLE, overrides: Record<string, unknown> = {}) {
  return adminTripEstimate({
    source,
    route,
    departureDate: "2026-12-08",
    departureTime: "10:00",
    isRoundTrip: true,
    returnDate: "2026-12-08",
    returnTime: "18:00",
    destinationLabel: "Paris",
    returnLabel: "Caen",
    ...overrides,
  });
}

const local = (date: string, time: string) => fromLocalFields(date, time) as Date;
const plusMinutes = (date: Date, minutes: number) => new Date(date.getTime() + minutes * 60_000);

describe("adminDurationSource — d'où vient la durée", () => {
  it("à l'ouverture, départ et destination inchangés : les durées du trajet enregistré, aucun itinéraire à lire", () => {
    expect(adminDurationSource(storedTrip(), { originCampusId: "caen", destinationCampusId: "paris" }, CAMPUSES)).toEqual({
      kind: "stored",
      minutes: 135,
      returnMinutes: 140,
    });
  });

  it("même avant que les campus soient chargés : les durées enregistrées suffisent", () => {
    expect(adminDurationSource(storedTrip(), { originCampusId: "caen", destinationCampusId: "paris" }, undefined)).toMatchObject({
      kind: "stored",
    });
  });

  it("un aller simple : le retour, s'il est ajouté, prend la durée de l'aller", () => {
    const trip = storedTrip({ returnDepartureTime: null, estimatedReturnArrivalTime: null });
    expect(adminDurationSource(trip, { originCampusId: "caen", destinationCampusId: "paris" }, CAMPUSES)).toEqual({
      kind: "stored",
      minutes: 135,
      returnMinutes: 135,
    });
  });

  it("une adresse « Autre » inchangée : les durées enregistrées", () => {
    const trip = storedTrip({ destinationCampusId: null, destinationOtherLat: 49.44, destinationOtherLng: 1.1 });
    expect(adminDurationSource(trip, { originCampusId: "caen", destinationCampusId: "" }, CAMPUSES)).toMatchObject({
      kind: "stored",
    });
  });

  it("la destination change : l'itinéraire de la nouvelle paire", () => {
    expect(adminDurationSource(storedTrip(), { originCampusId: "caen", destinationCampusId: "le-havre" }, CAMPUSES)).toEqual({
      kind: "route",
      origin: [-0.37, 49.18],
      destination: [0.11, 49.49],
    });
  });

  it("le départ change : l'itinéraire de la nouvelle paire", () => {
    expect(adminDurationSource(storedTrip(), { originCampusId: "le-havre", destinationCampusId: "paris" }, CAMPUSES)).toEqual({
      kind: "route",
      origin: [0.11, 49.49],
      destination: [2.35, 48.85],
    });
  });

  it("revenu au départ et à la destination du trajet : de nouveau les durées enregistrées", () => {
    const trip = storedTrip();
    expect(adminDurationSource(trip, { originCampusId: "caen", destinationCampusId: "le-havre" }, CAMPUSES).kind).toBe("route");
    expect(adminDurationSource(trip, { originCampusId: "caen", destinationCampusId: "paris" }, CAMPUSES).kind).toBe("stored");
  });

  it("une durée enregistrée illisible (arrivée avant le départ) : l'itinéraire est lu", () => {
    const trip = storedTrip({ estimatedArrivalTime: "2026-12-08T08:00:00.000Z" });
    expect(adminDurationSource(trip, { originCampusId: "caen", destinationCampusId: "paris" }, CAMPUSES).kind).toBe("route");
  });

  it("paire changée, campus pas encore chargés : en attente", () => {
    expect(adminDurationSource(storedTrip(), { originCampusId: "caen", destinationCampusId: "le-havre" }, undefined)).toEqual({
      kind: "waiting",
    });
  });

  it("campus remplacé par une adresse saisie, sans coordonnées : la cause", () => {
    expect(adminDurationSource(storedTrip(), { originCampusId: "caen", destinationCampusId: "" }, CAMPUSES)).toEqual({
      kind: "missing",
      message: "la destination saisie n'a pas de coordonnées : choisissez un campus",
    });
  });

  it("même campus au départ et à l'arrivée : la cause", () => {
    expect(adminDurationSource(storedTrip(), { originCampusId: "paris", destinationCampusId: "paris" }, CAMPUSES)).toEqual({
      kind: "missing",
      message: "le départ et la destination sont le même campus",
    });
  });

  it("aucun campus de départ choisi : la cause", () => {
    expect(adminDurationSource(storedTrip(), { originCampusId: "", destinationCampusId: "paris" }, CAMPUSES)).toEqual({
      kind: "missing",
      message: "choisissez un campus de départ",
    });
  });
});

describe("adminTripEstimate — les heures, jamais inventées", () => {
  const stored: AdminDurationSource = { kind: "stored", minutes: 135, returnMinutes: 140 };
  const route: AdminDurationSource = { kind: "route", origin: [-0.37, 49.18], destination: [0.11, 49.49] };

  it("durées enregistrées : l'arrivée suit l'heure de départ saisie, sans appel", () => {
    const result = estimate(stored, IDLE, { departureTime: "08:30" });
    expect(result.arrival).toEqual(plusMinutes(local("2026-12-08", "08:30"), 135));
    expect(result.blocker).toBeNull();
  });

  it("aller-retour : le retour garde sa propre durée enregistrée (D61)", () => {
    const result = estimate(stored);
    expect(result.arrival).toEqual(plusMinutes(local("2026-12-08", "10:00"), 135));
    expect(result.returnArrival).toEqual(plusMinutes(local("2026-12-08", "18:00"), 140));
  });

  it("l'arrivée s'écrit comme dans la réservation : « Arrivée estimée à Paris : 12 h 15 »", () => {
    const result = estimate(stored);
    expect(result.arrivalText).toBe(`Arrivée estimée à Paris : 12${NBSP}h${NBSP}15`);
    expect(result.returnArrivalText).toBe(`Arrivée estimée à Caen : 20${NBSP}h${NBSP}20`);
  });

  it("itinéraire lu : arrivée = départ + durée, aller et retour", () => {
    const result = estimate(route, { status: "known", minutes: 55 });
    expect(result.arrival).toEqual(plusMinutes(local("2026-12-08", "10:00"), 55));
    expect(result.returnArrival).toEqual(plusMinutes(local("2026-12-08", "18:00"), 55));
    expect(result.blocker).toBeNull();
  });

  it("itinéraire en échec (429) : aucune heure, la cause dite, l'enregistrement bloqué", () => {
    const result = estimate(route, { status: "unknown", message: "Trop de requêtes en peu de temps : réessayez dans un instant." });
    expect(result.arrival).toBeNull();
    expect(result.returnArrival).toBeNull();
    expect(result.durationError).toBe(
      "L'heure d'arrivée ne peut pas être estimée : la durée du trajet n'a pas pu être calculée " +
        "(Trop de requêtes en peu de temps : réessayez dans un instant)."
    );
    expect(result.blocker).toBe(result.durationError);
  });

  it("itinéraire en cours de lecture : aucune heure, enregistrement bloqué", () => {
    const result = estimate(route, { status: "loading" });
    expect(result.arrival).toBeNull();
    expect(result.blocker).not.toBeNull();
  });

  it("en attente des campus : aucune heure, enregistrement bloqué", () => {
    const result = estimate({ kind: "waiting" });
    expect(result.arrival).toBeNull();
    expect(result.blocker).not.toBeNull();
  });

  it("destination sans coordonnées : aucune heure, la cause dite, bloqué", () => {
    const result = estimate({ kind: "missing", message: "la destination saisie n'a pas de coordonnées : choisissez un campus" });
    expect(result.arrival).toBeNull();
    expect(result.durationError).toContain("la destination saisie n'a pas de coordonnées");
    expect(result.blocker).toBe(result.durationError);
  });

  it("un retour qui part avant l'arrivée de l'aller : refusé avant l'enregistrement", () => {
    const result = estimate(stored, IDLE, { returnTime: "11:00" });
    expect(result.returnError).toMatch(/^Le retour doit partir après l'arrivée estimée de l'aller/);
    expect(result.blocker).toBe(result.returnError);
  });

  it("un aller simple : aucune heure de retour", () => {
    const result = estimate(stored, IDLE, { isRoundTrip: false, returnDate: "", returnTime: "" });
    expect(result.returnArrival).toBeNull();
    expect(result.blocker).toBeNull();
  });
});
