# Cas limites et parades — EM Drive

> Un cas par entrée, numéroté à vie (jamais renuméroté). État du code concerné :
> [`architecture/mise-en-production.md`](architecture/mise-en-production.md) §8. Relevé initial du 2026-10-26,
> mis à jour aux étapes 1, 2a et 2b (2026-10-28), 3 et 4 (2026-10-29), puis par le chantier « indisponibilités et
> corrections » (2026-11-02) et le chantier « améliorations et défauts » (2026-12-04) : chaque cas dit si une parade
> est écrite.

### Edge Case 1 : Inscription d'un passager sans aucun contrôle de capacité ni d'identité
- **Contexte :** `POST /api/trips/[id]/passengers`, par n'importe quel utilisateur connecté.
- **Problème :** `addPassenger` ne vérifie que le chevauchement du passager. Un trajet complet, passé, annulé, ou dont l'appelant est le conducteur est accepté. Avec `addedBy: "DRIVER"`, l'appelant n'a pas à être le conducteur et choisit l'identité du passager.
- **Solution actuelle :** corrigé à l'étape 1 (D3). `addPassenger` applique `canJoinAsPassenger` (statut, départ futur, conducteur exclu, places) et réserve `addedBy: "DRIVER"` au conducteur ou à un admin, dans une transaction `Serializable` ; `createTrip` limite les passagers aux places et refuse le conducteur parmi eux. Tests : `tests/trip-service.test.ts`.
- **Risque accepté :** non.

### Edge Case 2 : Retrait de passager plus large que la règle écrite
- **Contexte :** `removePassenger`.
- **Problème :** le commentaire prévoit « le conducteur retire ses passagers `DRIVER` », le code laisse le conducteur retirer tout passager, y compris `SELF`. `canLeaveTrip` (retrait impossible après le départ) n'est jamais appelée.
- **Solution actuelle :** corrigé à l'étape 1 (D3), selon le SAD et le cahier des charges : admin toujours ; sinon le passager lui-même ou le conducteur pour un passager qu'il a ajouté, avant le départ. Tests : `tests/trip-service.test.ts`.
- **Risque accepté :** non.

### Edge Case 3 : Décalage d'horaire sans contrôle de conflit
- **Contexte :** `PATCH /api/trips/[id]` par le conducteur ou par un admin ne changeant que les horaires.
- **Problème :** `updateDepartureTime` décale les quatre dates du même delta sans vérifier les chevauchements de véhicule, de conducteur ni de passagers, ni le buffer. Deux trajets peuvent occuper le même véhicule.
- **Solution actuelle :** corrigé à l'étape 1 (D3) : transaction `Serializable` qui revérifie véhicule, conducteur et chaque passager sur le nouveau créneau, buffer compris, trajet exclu. Tests : `tests/trip-service.test.ts`.
- **Risque accepté :** non.

### Edge Case 4 : Liste blanche de services jamais appliquée
- **Contexte :** connexion d'un utilisateur.
- **Problème :** la table `authorized_services` est éditable dans l'admin mais aucun code ne la lit pour accepter ou refuser une connexion, contrairement à ce que disait l'ancien README.
- **Solution actuelle :** corrigé à l'étape 2a (G9, G14, D17) : la table `authorized_services`, ses routes et son écran sont supprimés. Seul le portail décide qui entre : EM Drive y est déclarée **restreinte**, et une personne hors de sa grille voit le refus du portail, sans que EM Drive reçoive rien (contrat portail v1 §3.6). Vérifié lors de l'essai réel du 2026-10-28 (refus avant l'attribution du rôle et après son retrait).
- **Risque accepté :** non.

### Edge Case 5 : Fournisseur de connexion de développement
- **Contexte :** `src/lib/auth.ts`.
- **Problème :** trois comptes et un mot de passe commun sont codés en dur ; l'administrateur a l'identifiant `TO_BE_CONFIGURED`. Déployé tel quel, n'importe qui connaissant le dépôt peut se connecter en administrateur.
- **Solution actuelle :** corrigé à l'étape 2a (G9) : le fournisseur de développement, ses comptes, son mot de passe et l'administrateur `TO_BE_CONFIGURED` (code, seed et base) sont retirés. Le seul fournisseur est `portail` (OIDC, PKCE, `state`, `nonce`, client confidentiel) ; le rôle vient du portail et est relu en base. Tests : `tests/auth.test.ts` (un seul fournisseur, ses réglages). La recherche de collègues, simulée jusque-là, passe par l'annuaire du portail depuis l'étape 2b.
- **Risque accepté :** non.

### Edge Case 6 : Corps de requêtes non validés, aucune limitation de débit
- **Contexte :** toutes les routes `POST`/`PATCH`.
- **Problème :** les champs sont lus directement de `request.json()` ; `updateTripInfo` reçoit le corps brut ; `PATCH /api/admin/settings` accepte n'importe quelle clé ; une date invalide donne `Invalid Date` et une erreur 500.
- **Solution actuelle :** corrigé en partie à l'étape 1 : schémas zod (`src/lib/validators/request-schemas.ts`) sur les routes de trajets, passagers, véhicules et paramètres ; corps invalide → 400. `admins` et `services` ne sont pas validés (ils disparaissent en 2a). Tests : `tests/request-schemas.test.ts`, `tests/routes-validation.test.ts`. Limitation de débit à l'étape 4 (D44) : `src/lib/rate-limit.ts`, fenêtre d'une minute par personne et par route, sur les trois routes qui appellent un service extérieur à quota (`/api/geo/directions` 20, `/api/geo/autocomplete` 60, `/api/users/search` 30) ; au-delà, 429 `RATE_LIMITED` avec `Retry-After`. Tests : `tests/rate-limit.test.ts` (vus en échec : 200 au lieu de 429). Reste : compteurs propres à chaque instance de Vercel (protection partielle) ; les autres routes, gardées par la session et la grille du portail, ne sont pas limitées.
- **Risque accepté :** non (protection partielle assumée, D44).

### Edge Case 7 : Tous les trajets, avec e-mails, visibles de tout utilisateur connecté
- **Contexte :** `GET /api/trips`, `GET /api/trips/[id]`.
- **Problème :** les e-mails des conducteurs et des passagers sont renvoyés à tout utilisateur authentifié. Depuis l'étape 2b, `/api/users/search` rend aussi à tout utilisateur connecté le nom et l'adresse des personnes qui ont accès à ResaVroom (annuaire du portail, quand il est ouvert) ; c'est l'usage prévu par le contrat portail v1 §7 (chercher un passager), sans le rôle (D26).
- **Solution actuelle :** aucune, voulue : le covoiturage demande de pouvoir joindre le conducteur et les passagers, et le mode restreint du portail (D16) limite la lecture aux collègues de la grille d'EM Drive.
- **Risque accepté :** **oui**, par le propriétaire, le 2026-10-29 (D45, étape 4).

### Edge Case 8 : Nettoyage définitif de la base depuis l'interface
- **Contexte :** `/admin/settings`, action serveur `cleanupDatabase`.
- **Problème :** supprime sans retour possible tous les trajets (et leurs passagers en cascade) ou journaux de plus d'un mois, selon un filtre de statut. Seule garde en plus du rôle admin : `window.confirm`. *Relevé à l'étape 3* : le filtre des trajets portait sur leur **date de création**, si bien qu'un trajet réservé il y a plus d'un mois mais pas encore parti était supprimé (« Tous les statuts » ou « Planifiés ») ; le statut arrivait tel quel dans le filtre Prisma.
- **Solution actuelle :** garde admin (`verifyAdmin`). Corrigé en partie à l'étape 3 (D32) : seuls les trajets **terminés** depuis plus d'un mois sont visés (fin = arrivée du retour, sinon de l'aller) ; statut limité à `ALL`, `CANCELLED`, `SCHEDULED` (« Terminés (non annulés) »), sinon refus sans rien supprimer ; confirmation par une modale où l'on tape `SUPPRIMER`, qui dit ce qui sera supprimé. Tests : `tests/database-cleanup.test.ts` (vus en échec contre l'ancien code). Reste : suppression définitive, confirmation côté client seulement.
- **Risque accepté :** non formalisé.

### Edge Case 9 : Identifiants écrits dans les journaux serveur
- **Contexte :** `removePassenger` et `DELETE /api/trips/[id]/passengers/[passengerId]`.
- **Problème :** `console.error("403 Debug", …)` et `console.log("DELETE route hit", …)` écrivent des identifiants d'utilisateurs et de trajets ; ce sont des traces de débogage.
- **Solution actuelle :** corrigé à l'étape 1 : les deux traces sont retirées. Les autres `console.error` restants journalisent des erreurs, sans identifiant d'utilisateur.
- **Risque accepté :** non.

### Edge Case 10 : Doublon d'administrateur ou de service renvoyé en 500
- **Contexte :** `POST /api/admin/admins`, `POST /api/admin/services` ; aussi `POST`/`PATCH /api/admin/vehicles` avec une plaque déjà prise (relevé à l'étape 1).
- **Problème :** la violation d'unicité Prisma n'est pas une `BusinessError` ; `handleBusinessError` la renvoie en 500 `INTERNAL_ERROR` sans message utile.
- **Solution actuelle :** `admins` et `services` ont disparu à l'étape 2a (routes et tables supprimées). Plaques : corrigé à l'étape 3 (D34) : la violation d'unicité (`P2002`, convertie depuis le 23505 de PostgreSQL par l'adaptateur Neon) devient `LicensePlateTakenError`, 409 `LICENSE_PLATE_TAKEN`, « Cette plaque d'immatriculation est déjà utilisée par un autre véhicule. », que `/admin/vehicles` affiche ; sans audit. Tests : `tests/vehicle-routes.test.ts` (vus en échec : 500).
- **Risque accepté :** non (corrigé).

### Edge Case 11 : Création d'un trajet avec passagers impossible depuis l'interface
- **Contexte :** assistant de création (`StepConfirm`), `POST /api/trips`. Relevé à l'étape 1 (2026-10-28).
- **Problème :** les passagers se saisissent en texte libre (nom et e-mail) et partent sans identifiant (`userSub` depuis l'étape 2a, `userEntraId` avant), que la base exige. Avant l'étape 1, la création échouait en 500 ; depuis, elle est refusée en 400 avec le message « passengers.0.userSub ». La recherche (`UserSearchAutocomplete`) ne sert qu'au choix du conducteur par un admin.
- **Solution actuelle :** corrigé à l'étape 2b (D24, D27). Les passagers se choisissent dans l'annuaire du portail, par la même recherche que le conducteur ; le conducteur et les passagers déjà choisis ne sont pas proposés, et un passager choisi ensuite comme conducteur sort de la liste. L'écran n'envoie que `userSub` et `userEmail` ; le serveur retrouve chaque passager dans l'annuaire (par son adresse, puis le même `sub`) et en recopie le nom et l'adresse, refuse en 400 une personne absente de l'annuaire (`PERSON_NOT_IN_DIRECTORY`), un passager égal au conducteur ou en double (le doublon donnait une erreur 500). Tests : `tests/directory-routes.test.ts`, `tests/trip-service.test.ts`, `tests/request-schemas.test.ts`. Limite : sans annuaire (fermé, en panne), la création avec passagers répond 503 ; essayé en réel le 2026-10-28 sans passager de bout en bout (une seule personne dans la grille).
- **Risque accepté :** non (défaut fonctionnel, pas de faille).

### Edge Case 12 : Adresse déjà portée par une autre personne
- **Contexte :** connexion par le portail, rappel `signIn` (`reconcilePerson`). Relevé à l'étape 2a (2026-10-28).
- **Problème :** le contrat portail v1 (§3.2) demande de refuser une adresse liée à un autre `sub` (signe d'une adresse réattribuée). Le même refus vaut quand le super-admin change l'adresse d'une personne pour une adresse que `people` attribue encore à quelqu'un d'autre (qui ne s'est pas reconnecté depuis son propre changement). La personne refusée ne peut plus entrer, et ResaVroom n'a aucun écran pour lever le conflit.
- **Solution actuelle :** refus vers `/unauthorized`, consigné dans l'audit (`SIGNIN_REFUSED`, raison `EMAIL_BOUND_TO_OTHER_SUB`, id de la personne qui porte l'adresse). Le conflit se lève quand l'autre personne se reconnecte (son adresse est alors mise à jour) ou par une correction en base, sur accord du propriétaire. Tests : `tests/auth.test.ts`.
- **Risque accepté :** à décider (situation rare : changement d'adresse par le super-admin).

### Edge Case 13 : Rôle et session après un retrait d'accès
- **Contexte :** le super-admin retire l'accès ou le rôle `ADMIN` d'une personne dans le portail. Relevé à l'étape 2a (2026-10-28).
- **Problème :** le retrait prend effet à la connexion suivante (G15). Une session ResaVroom déjà ouverte reste valable jusqu'à son terme, 8 h au plus après la connexion ; et `people.role`, relu par les gardes, garde la valeur de la dernière connexion tant que la personne ne se reconnecte pas.
- **Solution actuelle :** voulu par le contrat portail v1 (§3.1, §3.2) : sessions de 8 h fixes depuis la connexion, jamais prolongées (`tests/auth.test.ts`, `tests/proxy.test.ts`) ; la connexion suivante est refusée par le portail, ou recopie le nouveau rôle. Vérifié lors de l'essai réel du 2026-10-28.
- **Risque accepté :** oui, par décision du portail (G15, portail G6), et non par ResaVroom.

### Edge Case 14 : Réservation sur une recherche périmée (véhicule en maintenance ou ailleurs)
- **Contexte :** assistant de réservation (`TripWizard`, `StepSearch`), `POST /api/trips`, `PATCH /api/trips/[id]`. Relevé le 2026-11-02 (chantier « indisponibilités et corrections », §3), sur signalement du propriétaire.
- **Problème :** après une recherche, un changement du formulaire n'effaçait pas les résultats ; la réservation partait avec les critères de la dernière recherche, pas ceux affichés. « Retour » depuis la confirmation vidait le formulaire mais gardait les résultats. Côté serveur, seule la recherche vérifiait la maintenance et le campus du véhicule : `createTrip`, le changement d'horaire et la modification admin ne revérifiaient que les chevauchements, si bien qu'une recherche périmée ou une requête forgée réservait un véhicule en maintenance ou qui serait ailleurs.
- **Solution actuelle :** corrigé le 2026-11-02 (étape 1, D62). Serveur : `assertVehicleBookable` (périodes d'indisponibilité sur le créneau `[départ, fin + buffer)` depuis l'étape 2, D58 ; auparavant la colonne `status` ; puis position au départ tirée des trajets, le trajet modifié exclu), dans la transaction de `createTrip`, `updateTripTimes` et `updateTripInfo` (quand le véhicule, le campus de départ ou le créneau d'un trajet prévu change) ; refus 409 `VEHICLE_UNAVAILABLE` (message selon le motif : maintenance ou Car Booking) ou `VEHICLE_NOT_AT_CAMPUS`. Écran : état de l'assistant dans une fonction pure (`wizard-state.ts`) ; tout changement du formulaire efface les résultats, une recherche lancée avant un changement ne rend pas les siens, seul un véhicule de la recherche en cours se choisit, « Retour » retrouve le formulaire rempli, un refus du serveur ramène à la recherche. Tests : `tests/trip-service.test.ts`, `tests/trip-times-route.test.ts`, `tests/wizard-state.test.ts` (vus en échec : trajet créé sur un véhicule en maintenance ou ailleurs). Limite : la recherche ne vérifie pas qu'un trajet déjà réservé plus tard part du campus où ce nouveau trajet laissera le véhicule (algorithme d'origine, SAD 7.2).
  Complété le 2026-12-04 (chantier « améliorations et défauts », étape 4). **Position** (défaut 16, D91) : la position que lit `assertVehicleBookable` (et la recherche) prend le trajet fini le plus récent, quel que soit son type ; une seule requête triée par l'arrivée du retour faisait passer tout aller-retour avant un aller simple fini plus tard, si bien qu'un trajet pouvait être refusé depuis le bon campus et accepté depuis le mauvais (vu sur la branche `dev` ; rien de touché en production ce jour). Tests : `tests/vehicle-position.test.ts` (tris rejoués par `where-matcher`), `tests/trip-service.test.ts`. **Réservation préremplie** (`/trips/new?vehicleId&originCampusId&date&time`, liens du calendrier et de l'accueil) : elle ne réserve rien et ne saute pas la recherche ; chaque valeur illisible ou passée est ignorée (`parseBookingPrefill`) ; le campus proposé est lu par le serveur (`GET /api/vehicles/[id]/position`, session exigée) ; le véhicule demandé ne se choisit que s'il figure dans les résultats de la recherche en cours (`wizard-state.ts`), et l'écriture revérifie tout. Tests : `tests/booking-prefill.test.ts`, `tests/requested-vehicle.test.ts`, `tests/wizard-state.test.ts`.
- **Risque accepté :** non.

### Edge Case 15 : Une indisponibilité déclarée sur des trajets déjà réservés
- **Contexte :** `POST` et `PATCH` des périodes d'indisponibilité (maintenance, réservation Car Booking), `/admin/vehicles`. Relevé le 2026-11-02 (chantier « indisponibilités et corrections », étape 2).
- **Problème :** un admin déclare une période sur un créneau où un trajet est déjà réservé : sans contrôle, le véhicule serait promis deux fois, et aucun avis n'existe pour les personnes touchées (D6 : aucun mail).
- **Solution actuelle :** corrigé à l'étape 2 (D60). `createUnavailability` et `updateUnavailability` (`unavailability-service.ts`), dans une transaction `Serializable`, refusent en 409 `UNAVAILABILITY_TRIPS_CONFLICT` avec la liste des trajets (heure, trajet, conducteur) : l'écran les affiche avec un lien vers chacun, et l'admin les déplace ou les annule d'abord. Un trajet occupe `[départ, fin + buffer)`, une période `[début, fin)` (sans fin : sans limite) : deux créneaux qui se touchent ne sont pas en conflit. Un trajet déjà fini n'est pas listé (on ne peut plus le déplacer, et une panne peut dater d'hier) ; un trajet en cours l'est. Fin obligatoire pour Car Booking, et après le début. Tests : `tests/unavailability-service.test.ts`, `tests/unavailability-routes.test.ts` (bornes rejouées sur de vraies dates par `tests/helpers/where-matcher.ts`). Limite : la reprise de la migration du 2026-11-02 écrit en SQL, sans ce contrôle : un véhicule déjà en `MAINTENANCE` avec des trajets prévus (cas de la branche `dev`) reçoit une période ouverte qui recouvre ces trajets, comme l'ancien statut le permettait ; la période se modifie ou se retire, mais ne peut plus recevoir de fin tant que le trajet y est.
- **Risque accepté :** non.

### Edge Case 16 : Deux indisponibilités du même véhicule au même moment
- **Contexte :** mêmes routes. Relevé à l'essai réel du 2026-11-02 par le propriétaire : plusieurs maintenances, ou une maintenance et une réservation Car Booking, sur le même véhicule et le même créneau.
- **Problème :** des périodes superposées sont redondantes, s'empilent dans le calendrier, et celle qu'on retire laisse le véhicule indisponible par une autre sans qu'on le voie.
- **Solution actuelle :** corrigé à l'étape 2 (D70). Deux périodes d'un même véhicule ne se chevauchent pas, quels que soient leurs motifs : 409 `UNAVAILABILITY_OVERLAP` avec la liste des périodes en cause (motif et dates, jamais le commentaire), à la création et à la modification (la période modifiée ne se compte pas elle-même) ; deux périodes qui se touchent sont permises. Contrôle fait avant celui des trajets. Calendrier : un bandeau continu par période (D71), sans bloc répété par jour. Tests : `tests/unavailability-service.test.ts`, `tests/unavailability-routes.test.ts`, `tests/unavailability-layout.test.ts`. Limite : les périodes qui se chevauchaient déjà avant la règle (branche `dev`, trois maintenances et un Car Booking sur la Renault Zoé) restent ; le calendrier les empile sur des voies distinctes, et on les retire ou les modifie une à une.
- **Risque accepté :** non.

### Edge Case 17 : Un export fait sortir noms, adresses et journal de l'application
- **Contexte :** boutons « Exporter » de `/admin/trips` et `/admin/audit`, routes `GET /api/admin/trips/export` et `GET /api/admin/audit/export`. Créés le 2026-12-04 (chantier « améliorations et défauts », étape 6, demande 9, D95 à D98).
- **Problème :** dans l'application, noms et adresses ne se lisent qu'avec une session (cas 7) ; un fichier exporté, lui, n'a plus aucune garde : il se copie, s'envoie, reste dans un dossier de téléchargements. Un tableur peut aussi exécuter une cellule qui commence par `=`, `+`, `-` ou `@` (injection de formule) : un nom ou une adresse « Autre » saisis par un utilisateur arriveraient tels quels sur le poste d'un admin. Le journal garde enfin le commentaire des indisponibilités, réservé aux admins à l'écran (D67).
- **Solution actuelle :** admin seulement, rôle relu en base (`requireAdminSession`, table des droits) ; une cellule qui commence par `=`, `+`, `-`, `@`, une tabulation ou un retour chariot reçoit une apostrophe devant (`csvCell`) ; rien de plus que ce que les écrans d'administration montrent (pas le commentaire d'un trajet), et jamais une clé `comment` des détails du journal, à toute profondeur ; période et volume bornés (la date du filtre, sinon 12 mois ; 5 000 lignes, au-delà 400 sans lecture) ; réponse `Cache-Control: no-store`. Tests : `tests/admin-export.test.ts`, `tests/export-routes.test.ts`, `tests/access-policy.test.ts`. Vérifié à l'essai réel du 2026-12-04 sur la branche `dev` : 9 commentaires affichés par le journal, aucun dans l'export. Limites : aucune trace d'un export dans le journal (D96, choix du propriétaire) ; une fois téléchargé, le fichier relève de l'admin qui l'a pris (mémo §5) ; l'apostrophe d'une cellule neutralisée reste visible dans le tableur.
- **Risque accepté :** en partie : l'absence de trace est un choix du propriétaire (D96) ; le reste est paré.
