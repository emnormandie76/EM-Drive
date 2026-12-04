// tests/helpers/access-policy.ts — Table de référence des droits par route API
// Lue par tests/access-policy.test.ts contre le code ; reprise dans l'architecture §4.
//   public : aucune garde (NextAuth, ou la déconnexion, qui ne fait qu'effacer la session)
//   auth   : utilisateur connecté (requireAuthSession, ou getSession avec 401)
//   admin  : administrateur, rôle relu en base (requireAdminSession)
// Étape 2a : check-admin, admin/admins et admin/services sont retirés ; auth/logout arrive (D23).

export type Guard = "public" | "auth" | "admin";

export const ACCESS_POLICY: Record<string, Record<string, Guard>> = {
  "auth/[...nextauth]": { GET: "public", POST: "public" },
  "auth/logout": { POST: "public" },
  campuses: { GET: "auth" },
  vehicles: { GET: "auth" },
  "vehicles/[id]": { GET: "auth" },
  // Étape 4 du chantier « améliorations et défauts » : campus de départ d'une réservation préremplie (D88)
  "vehicles/[id]/position": { GET: "auth" },
  "vehicles/availability": { GET: "auth" },
  trips: { GET: "auth", POST: "auth" },
  "trips/[id]": { GET: "auth", PATCH: "auth", DELETE: "auth" },
  "trips/[id]/passengers": { POST: "auth" },
  "trips/[id]/passengers/[passengerId]": { DELETE: "auth" },
  // Étape 3 du chantier « améliorations et défauts » : prochain départ disponible (demande 6, D83 à D85)
  "geo/autocomplete": { GET: "auth" },
  "geo/directions": { GET: "auth" },
  "users/search": { GET: "auth" },
  "admin/settings": { GET: "admin", PATCH: "admin" },
  "admin/trips": { GET: "admin" },
  "admin/audit": { GET: "admin" },
  // Étape 6 du chantier « améliorations et défauts » : export CSV des trajets et du journal (demande 9, D95 à D98)
  "admin/trips/export": { GET: "admin" },
  "admin/audit/export": { GET: "admin" },
  "admin/vehicles": { POST: "admin" },
  "admin/vehicles/[id]": { PATCH: "admin" },
  // Étape 2 du chantier « indisponibilités et corrections » (D58, D68)
  "admin/vehicles/[id]/unavailabilities": { GET: "admin", POST: "admin" },
  "admin/unavailabilities/[id]": { PATCH: "admin", DELETE: "admin" },
};
