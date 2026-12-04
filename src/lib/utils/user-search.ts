// src/lib/utils/user-search.ts — La recherche de collègues dans l'annuaire de l'Espace Admission
// (`UserSearchAutocomplete`). Défaut 19, D99, D100, étape 7 du chantier « améliorations et défauts ». Fonctions
// pures, testées (tests/user-search.test.ts).
//
// Avant : le texte cherché suivait le texte du champ. La valeur de départ (le conducteur, dans la modale admin d'un
// trajet) partait donc à l'annuaire 300 ms après l'ouverture, et le texte réécrit après un choix (« nom (adresse) »)
// de même : un appel à quota (30 par minute et par personne, D44) que personne n'avait demandé. Désormais seul un
// texte tapé se cherche, avec les bornes d'avant (deux caractères, 300 ms après la dernière frappe), et la liste ne
// s'ouvre que pour lui (D100) : sur un texte que le composant a écrit, elle n'aurait aucune recherche à montrer.

/** Caractères à taper avant de chercher. */
export const USER_SEARCH_MIN_LENGTH = 2;
/** Attente après la dernière frappe, en millisecondes. */
export const USER_SEARCH_DEBOUNCE_MS = 300;

/** Le champ de la recherche : ce qu'il montre, et ce que l'utilisateur y a tapé. */
export interface UserSearchField {
  /** Le texte du champ. */
  text: string;
  /** Le texte tapé, seul à chercher ; null quand le texte du champ vient du composant (valeur de départ, choix). */
  typed: string | null;
}

/** À l'ouverture : la valeur de départ s'affiche, sans être cherchée. */
export function initialUserSearchField(defaultValue?: string): UserSearchField {
  return { text: defaultValue || "", typed: null };
}

/** Une frappe : le texte du champ est celui de l'utilisateur. */
export function typedUserSearchField(text: string): UserSearchField {
  return { text, typed: text };
}

/** Un choix dans la liste : « nom (adresse) », ou un champ vide avec `clearOnSelect` ; rien à chercher. */
export function selectedUserSearchField(
  user: { name: string; email: string },
  clearOnSelect?: boolean
): UserSearchField {
  return { text: clearOnSelect ? "" : `${user.name} (${user.email})`, typed: null };
}

/** L'adresse de la recherche pour un texte tapé (lu après l'attente) ; null : aucun appel à l'annuaire. */
export function userSearchUrl(typed: string | null): string | null {
  if (typed === null || typed.length < USER_SEARCH_MIN_LENGTH) return null;
  return `/api/users/search?q=${encodeURIComponent(typed)}`;
}

/** La liste peut-elle s'ouvrir (au focus ou à la frappe) ? Seulement sur un texte tapé de deux caractères (D100). */
export function userSearchListCanOpen(field: UserSearchField): boolean {
  return field.typed !== null && field.typed.length >= USER_SEARCH_MIN_LENGTH;
}
