// tests/requested-vehicle.test.ts — Le véhicule demandé (étape 4 du chantier « améliorations et défauts » : défaut 5,
// D88, D92). Le bouton « Réserver » d'une carte de l'accueil, ou le calendrier, demande un véhicule : la recherche
// n'est jamais sautée, et le véhicule vient en tête des résultats s'il y figure, c'est-à-dire s'il est libre.
// L'écran ne dit rien de plus (D92, choix du propriétaire à l'essai) : ni le campus proposé, ni pourquoi il manque
// aux résultats ; la recherche suffit.

import { describe, expect, it } from "vitest";
import { orderVehicles, requestedVehicleIntro } from "@/components/trips/requested-vehicle";

describe("orderVehicles : le véhicule demandé et libre vient en tête", () => {
  const a = { id: "a" };
  const b = { id: "b" };
  const c = { id: "c" };

  it("le demandé en premier, les autres dans leur ordre", () => {
    expect(orderVehicles([a, b, c], "c")).toEqual([c, a, b]);
  });

  it("sans demande, ou demandé absent des résultats : l'ordre ne change pas", () => {
    expect(orderVehicles([a, b, c], null)).toEqual([a, b, c]);
    expect(orderVehicles([a, b, c], "z")).toEqual([a, b, c]);
  });
});

describe("requestedVehicleIntro : le véhicule demandé, rien de plus (D92)", () => {
  it("son nom et sa plaque, sans le campus ni la disponibilité", () => {
    expect(requestedVehicleIntro({ name: "Peugeot 308 Grise", licensePlate: "AB-123-CD" })).toBe(
      "Véhicule demandé : Peugeot 308 Grise (AB-123-CD)"
    );
  });
});
