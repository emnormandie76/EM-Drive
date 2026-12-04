// src/lib/utils/address-autocomplete.ts — L'autocomplétion des adresses « Autre » de la réservation (défaut 14, D89,
// étape 4 du chantier « améliorations et défauts »). Fonctions pures, testées (tests/address-autocomplete.test.ts).
//
// Avant : chaque frappe de trois lettres ou plus partait à la BAN, et la dernière réponse arrivée l'emportait ; en
// tapant « Rouen », la réponse de « Rou », plus lente, s'affichait à sa place. Désormais : la requête part 300 ms après
// la dernière frappe (comme la recherche de collègues), une même recherche à une espace près ne repart pas, et seule
// la réponse de la dernière recherche envoyée s'affiche.

/** Lettres à taper avant de chercher. */
export const AUTOCOMPLETE_MIN_LENGTH = 3;
/** Attente après la dernière frappe, en millisecondes, comme `UserSearchAutocomplete`. */
export const AUTOCOMPLETE_DEBOUNCE_MS = 300;

export interface AutocompleteState<T> {
  /** La dernière recherche envoyée ; null si rien n'est cherché. */
  sent: string | null;
  /** Les propositions de cette recherche (vide tant qu'elle n'a pas répondu, ou après un échec). */
  results: T[];
  loading: boolean;
}

export type AutocompleteAction<T> =
  /** Une recherche à envoyer (après l'attente) ; null sous trois lettres. */
  | { type: "typed"; query: string | null }
  | { type: "responded"; query: string; results: T[] }
  | { type: "failed"; query: string };

/**
 * Ce qui part à la BAN pour un texte saisi : les espaces de bord retirées et les espaces répétées réduites (« Rouen »
 * et « Rouen  » sont la même recherche) ; null sous trois lettres.
 */
export function autocompleteQuery(text: string): string | null {
  const query = text.trim().replace(/\s+/g, " ");
  return query.length < AUTOCOMPLETE_MIN_LENGTH ? null : query;
}

export function initialAutocompleteState<T>(): AutocompleteState<T> {
  return { sent: null, results: [], loading: false };
}

/**
 * Une recherche nouvelle remplace la précédente ; la même ne change rien (aucun nouvel appel). Une réponse, ou un
 * échec, ne compte que pour la dernière recherche envoyée : celle d'une frappe précédente s'ignore, quel que soit
 * l'ordre d'arrivée.
 */
export function autocompleteReducer<T>(state: AutocompleteState<T>, action: AutocompleteAction<T>): AutocompleteState<T> {
  switch (action.type) {
    case "typed":
      if (action.query === state.sent) return state;
      if (action.query === null) return { sent: null, results: [], loading: false };
      return { sent: action.query, results: [], loading: true };
    case "responded":
      if (action.query !== state.sent) return state;
      return { sent: state.sent, results: action.results, loading: false };
    case "failed":
      if (action.query !== state.sent) return state;
      return { sent: state.sent, results: [], loading: false };
  }
}
