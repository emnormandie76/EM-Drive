// tests/user-search.test.ts — La recherche de collègues dans l'annuaire de l'Espace Admission (défaut 19, D99, D100,
// étape 7 du chantier « améliorations et défauts »). Relevé à l'essai de l'étape 6 : à l'ouverture de la modale admin
// d'un trajet, `GET /api/users/search?q=` partait avec le nom et l'adresse du conducteur, valeur de départ du champ,
// et de nouveau après chaque choix (« nom (adresse) » réécrit) : un appel à quota (30 par minute et par personne,
// D44) que personne n'avait demandé. Désormais seul un texte tapé se cherche, et la liste ne s'ouvre que pour lui.

import { describe, expect, it } from "vitest";
import {
  USER_SEARCH_DEBOUNCE_MS,
  USER_SEARCH_MIN_LENGTH,
  initialUserSearchField,
  selectedUserSearchField,
  typedUserSearchField,
  userSearchListCanOpen,
  userSearchUrl,
} from "@/lib/utils/user-search";

const DRIVER = "Antonin Parédé (aparede@exemple.invalid)";
const CAMILLE = { name: "Camille Martin", email: "demo-camille@exemple.invalid" };

describe("userSearchUrl : aucune recherche que l'utilisateur n'a pas tapée (défaut 19)", () => {
  it("la valeur de départ (le conducteur de la modale admin) ne part pas à l'annuaire", () => {
    const field = initialUserSearchField(DRIVER);
    expect(field.text).toBe(DRIVER);
    expect(userSearchUrl(field.typed)).toBeNull();
  });

  it("sans valeur de départ, le champ est vide et rien ne part", () => {
    const field = initialUserSearchField();
    expect(field.text).toBe("");
    expect(userSearchUrl(field.typed)).toBeNull();
  });

  it("le texte réécrit après un choix (« nom (adresse) ») ne part pas à l'annuaire", () => {
    const field = selectedUserSearchField(CAMILLE);
    expect(field.text).toBe("Camille Martin (demo-camille@exemple.invalid)");
    expect(userSearchUrl(field.typed)).toBeNull();
  });

  it("avec `clearOnSelect` (passagers), le champ se vide après un choix et rien ne part", () => {
    const field = selectedUserSearchField(CAMILLE, true);
    expect(field.text).toBe("");
    expect(userSearchUrl(field.typed)).toBeNull();
  });
});

describe("userSearchUrl : une frappe cherche, avec les bornes d'aujourd'hui", () => {
  it("deux caractères tapés : la recherche part, le texte encodé dans `q`", () => {
    expect(userSearchUrl(typedUserSearchField("Ca").typed)).toBe("/api/users/search?q=Ca");
    expect(userSearchUrl(typedUserSearchField("Jé D").typed)).toBe("/api/users/search?q=J%C3%A9%20D");
  });

  it("sous deux caractères, ou le champ vidé : rien ne part", () => {
    expect(userSearchUrl(typedUserSearchField("C").typed)).toBeNull();
    expect(userSearchUrl(typedUserSearchField("").typed)).toBeNull();
  });

  it("une frappe dans la valeur de départ ou dans le nom choisi la fait chercher, telle qu'elle est", () => {
    const edited = typedUserSearchField(DRIVER.slice(0, -1));
    expect(edited.text).toBe("Antonin Parédé (aparede@exemple.invalid");
    expect(userSearchUrl(edited.typed)).toBe(
      `/api/users/search?q=${encodeURIComponent("Antonin Parédé (aparede@exemple.invalid")}`
    );
  });

  it("bornes inchangées : deux caractères, 300 ms après la dernière frappe", () => {
    expect(USER_SEARCH_MIN_LENGTH).toBe(2);
    expect(USER_SEARCH_DEBOUNCE_MS).toBe(300);
  });
});

describe("userSearchListCanOpen : la liste ne s'ouvre que sur un texte tapé (D100)", () => {
  it("au clic dans le champ qui montre la valeur de départ : fermée (aucune recherche à montrer)", () => {
    expect(userSearchListCanOpen(initialUserSearchField(DRIVER))).toBe(false);
  });

  it("au clic dans le champ qui montre le nom choisi : fermée", () => {
    expect(userSearchListCanOpen(selectedUserSearchField(CAMILLE))).toBe(false);
  });

  it("dès deux caractères tapés : ouverte, comme aujourd'hui", () => {
    expect(userSearchListCanOpen(typedUserSearchField("Ca"))).toBe(true);
    expect(userSearchListCanOpen(typedUserSearchField(DRIVER.slice(0, -1)))).toBe(true);
  });

  it("sous deux caractères tapés, ou champ vide : fermée", () => {
    expect(userSearchListCanOpen(typedUserSearchField("C"))).toBe(false);
    expect(userSearchListCanOpen(typedUserSearchField(""))).toBe(false);
    expect(userSearchListCanOpen(selectedUserSearchField(CAMILLE, true))).toBe(false);
  });
});
