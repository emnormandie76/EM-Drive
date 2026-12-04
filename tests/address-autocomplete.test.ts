// tests/address-autocomplete.test.ts — L'autocomplétion des adresses « Autre » de la réservation (défaut 14, D89,
// étape 4 du chantier « améliorations et défauts »). Relevé à l'essai de l'étape 3 : en tapant « Rouen », la liste
// montrait les communes de « Rou », parce que la réponse d'une frappe précédente arrivait après la plus récente et
// l'écrasait. Désormais seule la réponse de la dernière recherche envoyée s'affiche, et une même recherche à une
// espace près ne repart pas (moins d'appels à la BAN).

import { describe, expect, it } from "vitest";
import {
  AUTOCOMPLETE_DEBOUNCE_MS,
  autocompleteQuery,
  autocompleteReducer,
  initialAutocompleteState,
  type AutocompleteAction,
  type AutocompleteState,
} from "@/lib/utils/address-autocomplete";

type Place = { label: string };
const ROU: Place[] = [{ label: "Routot" }, { label: "Rou-Marson" }];
const ROUEN: Place[] = [{ label: "Rouen" }];

const run = (...actions: AutocompleteAction<Place>[]): AutocompleteState<Place> =>
  actions.reduce(autocompleteReducer<Place>, initialAutocompleteState<Place>());

describe("autocompleteReducer : la dernière recherche l'emporte (défaut 14)", () => {
  it("la réponse d'une frappe précédente, arrivée après la plus récente, ne l'écrase pas", () => {
    const state = run(
      { type: "typed", query: "Rou" },
      { type: "typed", query: "Rouen" },
      { type: "responded", query: "Rouen", results: ROUEN },
      { type: "responded", query: "Rou", results: ROU }
    );
    expect(state).toEqual({ sent: "Rouen", results: ROUEN, loading: false });
  });

  it("arrivée avant la plus récente, elle ne s'affiche pas non plus : on attend la bonne", () => {
    const state = run({ type: "typed", query: "Rou" }, { type: "typed", query: "Rouen" }, { type: "responded", query: "Rou", results: ROU });
    expect(state).toEqual({ sent: "Rouen", results: [], loading: true });
  });

  it("sous trois lettres : rien n'est cherché, la liste se vide, et une réponse tardive est ignorée", () => {
    const state = run(
      { type: "typed", query: "Rouen" },
      { type: "responded", query: "Rouen", results: ROUEN },
      { type: "typed", query: "Rou" },
      { type: "typed", query: null },
      { type: "responded", query: "Rou", results: ROU }
    );
    expect(state).toEqual({ sent: null, results: [], loading: false });
  });

  it("la même recherche ne repart pas : l'état ne change pas", () => {
    const state = run({ type: "typed", query: "Rouen" }, { type: "responded", query: "Rouen", results: ROUEN });
    expect(autocompleteReducer(state, { type: "typed", query: "Rouen" })).toBe(state);
  });

  it("l'échec de la recherche en cours vide la liste ; celui d'une ancienne est ignoré", () => {
    const failed = run({ type: "typed", query: "Rouen" }, { type: "failed", query: "Rouen" });
    expect(failed).toEqual({ sent: "Rouen", results: [], loading: false });

    const stale = run(
      { type: "typed", query: "Rou" },
      { type: "typed", query: "Rouen" },
      { type: "responded", query: "Rouen", results: ROUEN },
      { type: "failed", query: "Rou" }
    );
    expect(stale).toEqual({ sent: "Rouen", results: ROUEN, loading: false });
  });
});

describe("autocompleteQuery : ce qui part à la BAN pour un texte saisi", () => {
  it("à une espace près, la même recherche : espaces de bord retirées, espaces répétées réduites", () => {
    expect(autocompleteQuery("Rouen ")).toBe("Rouen");
    expect(autocompleteQuery("  Rouen")).toBe("Rouen");
    expect(autocompleteQuery("Saint  Lô")).toBe("Saint Lô");
  });

  it("sous trois lettres, espaces comprises : rien", () => {
    expect(autocompleteQuery("")).toBeNull();
    expect(autocompleteQuery("Ro")).toBeNull();
    expect(autocompleteQuery(" Ro ")).toBeNull();
    expect(autocompleteQuery("Rou")).toBe("Rou");
  });

  it("la requête part 300 ms après la dernière frappe, comme la recherche de collègues", () => {
    expect(AUTOCOMPLETE_DEBOUNCE_MS).toBe(300);
  });
});
