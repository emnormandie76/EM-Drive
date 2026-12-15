# EM Drive — état du code

> Ce que fait le code de la branche `dev-claude` (créée depuis `jules`). Chaque étape du plan
> [`features/mise-en-production.md`](../features/mise-en-production.md), puis du plan
> [`features/indisponibilites-et-corrections.md`](../features/indisponibilites-et-corrections.md) (D58 et
> suivantes, depuis le 2026-11-02), puis du plan [`features/ameliorations-et-defauts.md`](../features/ameliorations-et-defauts.md)
> (D77 et suivantes, depuis le 2026-12-03), tient ce document à jour ; les
> décisions citées (G1…, D1…) et les pièges (§4) y sont expliqués. Les spécifications d'origine sont dans
> [`SAD.md`](../SAD.md) et [`Cahier des charge.md`](../Cahier%20des%20charge.md).

---

## 1. Ce que c'est

**EM Drive** est une application web interne de réservation de véhicules et de covoiturage entre trois
campus (Le Havre, Caen, Paris). Un utilisateur crée un trajet (aller simple, aller-retour inter-campus, ou
aller-retour vers une destination « autre »), choisit un véhicule libre, et d'autres utilisateurs peuvent
s'inscrire comme passagers. Un administrateur gère la flotte, les trajets, les paramètres et lit un journal
d'audit. Les accès et les rôles se gèrent dans le **portail**, affiché « Espace Admission » (G26), par lequel on se
connecte (§2).

- **Pile** : Next.js 16.2.3 (App Router, Turbopack), React 19, TypeScript strict, Prisma 7.7 avec
  l'adaptateur Neon (WebSocket, port 443), NextAuth v4 (JWT, fournisseur OIDC), SWR, date-fns, Sonner, Lucide.
- **Base** : PostgreSQL hébergée chez Neon. Une seule base est configurée par `DATABASE_URL` (voir mémo
  d'exploitation, [`memory/memory-exploitation.md`](../memory/memory-exploitation.md)).
- **En ligne** depuis le 2026-10-29 (étape 4) : <https://em-drive.vercel.app>, projet Vercel `em-drive`, région
  `fra1`, base Neon `resavroom` branche `main` ; le poste travaille sur la branche `dev` (mémo §0, §4).
- **Connexion** : par le portail, affiché « Espace Admission », à `https://espace-admission.vercel.app` depuis la
  bascule du 2026-11-10 (G28) ; fournisseur d'identité OIDC (G9), selon le **contrat portail v1**
  (`../portail/docs/architecture/contrat-apps.md`, lecture seule), branchée à l'étape 2a avec le client `dev`
  (`http://localhost:3002`), en production à l'étape 4 avec le client `production`.
- **Recherche de collègues** : par l'annuaire du portail (contrat portail v1 §7), depuis l'étape 2b (§2.1).
- **Sécurité d'un service exposé** (étape 4) : en-têtes et CSP, limitation de débit des routes à quota (§8.1).
- **Ne fait pas partie du code actuel** : connexion Microsoft Entra ID (abandonnée, G8), envoi de mails (D6 :
  aucun). Les tests automatisés existent depuis l'étape 1 (§7), l'intégration continue depuis l'étape 4 (§9).

---

## 2. Authentification et accès

### 2.1. Connexion par le portail (contrat portail v1)

**Contrat appliqué : contrat portail v1** (`../portail/docs/architecture/contrat-apps.md`, v1 précisée le
2026-10-28), branché à l'étape 2a (G9, D8 à D14, D17 à D23). EM Drive est déclarée au portail : `resavroom`,
restreinte, rôles `USER` et `ADMIN`, clients `dev` et, depuis l'étape 4, `production` (mémo §3).

[src/lib/auth.ts](../../src/lib/auth.ts) déclare un seul fournisseur NextAuth, **`portail`**, de type `oauth` :

| Point du contrat | Réglage |
|---|---|
| Découverte (§3.3) | `wellKnown` = `PORTAIL_ISSUER` + `/.well-known/openid-configuration` ([src/lib/portail.ts](../../src/lib/portail.ts)) ; aucune route du portail écrite en dur |
| Flux | code d'autorisation, `checks: ["pkce", "state", "nonce"]` (PKCE S256), `idToken: true` (NextAuth vérifie `iss`, `aud`, `exp`, `nonce` par `openid-client`) |
| Client | `PORTAIL_CLIENT_ID`, `PORTAIL_CLIENT_SECRET`, `token_endpoint_auth_method: "client_secret_basic"` |
| Scopes | `openid profile email`, sans `offline_access` |
| Retour | `NEXTAUTH_URL` + `/api/auth/callback/portail`, adresse exacte déclarée : `http://localhost:3002/…` (client `dev`, D12), `https://em-drive.vercel.app/…` (client `production`, D50) |
| Profil (§3.4) | `profile()` lit `sub` (→ `id`), `email`, `name`, `role` ; `email_verified` est ignoré |

Les rappels de NextAuth (D22) :

- **`signIn`** appelle `reconcilePerson` ([person-service.ts](../../src/lib/services/person-service.ts)), qui
  retrouve le compte local (contrat §3.2) **par `sub`**, sinon **par l'adresse** (puis enregistre le `sub`),
  sinon le **crée**, et recopie adresse, nom, rôle et heure de connexion dans la table `people` (§5). Refus,
  renvoyés vers `/unauthorized` et consignés dans l'audit (`SIGNIN_REFUSED`, entité `person`) : adresse déjà
  liée à un autre `sub` (adresse réattribuée, ou nouvelle adresse déjà portée par une autre personne), rôle
  autre que `USER` ou `ADMIN` (D20). Un profil sans `sub` ou sans adresse est refusé sans audit.
- **`jwt`** : à la connexion, pose `sub`, `role` (affichage seulement), `signedInAt` (heure de connexion, en
  secondes) et `idToken` ; ne lit pas la base. À chaque lecture, **lève une erreur 8 h après `signedInAt`** :
  NextAuth repousse sinon l'expiration à chaque lecture (piège 11), alors que le contrat veut 8 h fixes.
  L'erreur efface la session (route `/api/auth/session`) ou la rend nulle (`getServerSession`).
- **`session`** : expose `sub`, `email`, `name`, `isAdmin` (affichage) et une expiration à `signedInAt` + 8 h ;
  jamais l'`id_token`.

**Session** : JWT, `maxAge` 8 h ([src/lib/auth-session.ts](../../src/lib/auth-session.ts)), plus le refus
ci-dessus. **Cookies renommés** (D12) : `resavroom.session-token`, `resavroom.csrf-token`,
`resavroom.callback-url`, `resavroom.state`, `resavroom.pkce.code_verifier`, `resavroom.nonce` ; en https,
préfixes `__Secure-` (et `__Host-` pour le jeton CSRF), selon `NEXTAUTH_URL`. Le proxy et la déconnexion lisent
le même nom par `sessionCookieName()`.

**Pages** : `/login` ([page.tsx](../../src/app/%28auth%29/login/page.tsx)) montre un bouton « Se connecter avec
l'Espace Admission » (`signIn("portail")`) ; avec `?error=…` (`pages.error`), un message neutre et un lien
« Ouvrir l'Espace Admission » vers le portail, **sans relancer le flux**. `/unauthorized` dit qu'EM Drive ne peut
pas ouvrir de session avec ce compte, avec un lien « Retour à l'Espace Admission ». Les textes visibles disent
« l'Espace Admission » depuis le 2026-11-10 (G31) ; le fournisseur garde l'`id` `portail` (adresse de retour) et
s'appelle « Espace Admission » (D75, visible dans `/api/auth/providers`). Un refus d'accès (personne hors de la grille) s'affiche sur le portail :
ResaVroom ne reçoit rien (contrat §3.6).

**Déconnexion** (contrat §3.8, D23) : la barre de navigation envoie un formulaire `POST /api/auth/logout`
([route.ts](../../src/app/api/auth/logout/route.ts)). La route lit l'`id_token` dans le cookie chiffré, efface
tous les morceaux du cookie de session, puis renvoie (303) vers `end_session_endpoint`, lu dans la découverte
et vérifié sur l'origine de l'émetteur, avec `id_token_hint`, `client_id` et `post_logout_redirect_uri`
(`NEXTAUTH_URL` + `/login`). Sans session, ou si le portail ne répond pas (5 s), elle renvoie vers `/login`.

**Identité** : partout, la personne est désignée par son **`sub`** du portail, recopié avec l'adresse et le nom
dans les trajets, passagers et journaux (`driverSub`, `userSub` ; piège 6). L'appelant vient de sa session ;
**une autre personne vient de l'annuaire**, jamais du corps de la requête (ci-dessous, D24).

### 2.1 bis. Recherche par l'annuaire du portail (contrat portail v1 §7)

**Contrat appliqué : contrat portail v1 §7**, branché à l'étape 2b (D24 à D28).
[src/lib/portail-directory.ts](../../src/lib/portail-directory.ts) est le seul module qui parle à l'annuaire ;
il lit `PORTAIL_CLIENT_SECRET` et commence par `import "server-only"` : une importation depuis un composant
client casse le build (D28 ; Next résout ce module sans paquet).

| Point du contrat | Réglage |
|---|---|
| Jeton | `POST` sur `token_endpoint`, lu dans la découverte (`portalDiscoveryUrl()`) et refusé hors de l'origine de l'émetteur ; corps `grant_type=client_credentials&scope=directory` en `application/x-www-form-urlencoded` ; `client_secret_basic` : `Authorization: Basic base64(id:secret)`, l'identifiant et le secret d'abord encodés en x-www-form-urlencoded (RFC 6749 §2.3.1) |
| Durée du jeton | gardé en mémoire du serveur jusqu'à `expires_in` (une heure) moins une minute ; une demande en cours est partagée entre les recherches simultanées ; sans durée lisible, il ne sert qu'une fois |
| Requête | `GET <origine de PORTAIL_ISSUER>/api/directory?q=…` avec `Authorization: Bearer` ; `q` de moins de deux caractères (après `trim`) → aucune requête, liste vide |
| 401 de l'annuaire | jeton jeté, un nouveau demandé, **un seul** nouvel essai ; un second 401 → indisponible |
| Annuaire fermé | 400 `unauthorized_client` à la demande de jeton → indisponible |
| Erreurs (D25) | `DirectoryUnavailableError` (503 `DIRECTORY_UNAVAILABLE` : fermé, 401 répété, panne, délai de 5 s par appel, réponse d'une autre forme) ; `DirectoryRateLimitedError` (429 `DIRECTORY_RATE_LIMITED`) |
| Réponse gardée (D26) | `{ sub, name, email }` : le rôle est écarté ; un nom vide est remplacé par l'adresse |
| Journal | une ligne `[ANNUAIRE]` avec le seul motif (code d'état, nom de l'erreur) : jamais le jeton, le secret, un nom ni une adresse (le message d'une erreur d'analyse JSON, qui cite le corps, n'est pas écrit) |

**Recherche** : `GET /api/users/search?q=…` (connecté) rend `searchDirectory(q)`, soit `[{ sub, name, email }]`
des personnes qui ont accès à ResaVroom, ou l'erreur ci-dessus en `{ error, message }`.

**Identité d'une autre personne** (écart 5 du relevé P-01, D24) : `resolveChosenPerson({ sub, email }, appelant)`
rend l'appelant lui-même (sa session) sans appel ; sinon exige l'adresse (400 `VALIDATION_ERROR`), cherche
l'annuaire avec `q` = l'adresse (il ne cherche pas par `sub`), garde l'entrée au `sub` identique et rend **son nom
et son adresse** ; absente : 400 `PERSON_NOT_IN_DIRECTORY`. Elle sert au conducteur choisi par un admin
(`POST /api/trips`, et `PATCH /api/trips/[id]` quand le conducteur change : un conducteur inchangé garde ses
valeurs en base, sans appel), aux passagers de `POST /api/trips` et au passager ajouté par le conducteur
(`POST /api/trips/[id]/passengers`, `addedBy=DRIVER`). Les écrans n'envoient que le `sub` et l'adresse ; un nom
envoyé est ignoré. Sans annuaire, ces écritures répondent 503 ; créer un trajet pour soi, sans passager, n'en
dépend pas.

**Retrait d'accès** (G15) : il prend effet à la connexion suivante, que le portail refuse ; une session
ResaVroom déjà ouverte va à son terme (8 h au plus), et le rôle en base reste celui de la dernière connexion.

### 2.2. Rôles

Deux rôles, déclarés au portail (D8) et recopiés à chaque connexion dans `people.role` :

| Rôle | Peut | Ne peut pas |
|---|---|---|
| **`USER`** (« Utilisateur ») | consulter flotte, trajets et calendriers ; créer un trajet à son nom ; s'inscrire comme passager ; annuler ou décaler son propre trajet (règles §2.4) ; se retirer d'un trajet | accéder à `/admin` et aux routes `/api/admin/*` ; modifier un trajet autre que l'heure de départ |
| **`ADMIN`** (« Administrateur ») | tout ce qui précède sur tous les trajets ; créer un trajet pour un autre conducteur ; modifier librement un trajet (véhicule, conducteur, destination, statut, horaires) ; gérer véhicules et paramètres ; lire le journal d'audit ; nettoyer la base (§8) | gérer les accès et les rôles (le portail seul, G11, G12) |

Le rôle est **relu en base à chaque requête gardée** (`isAdmin(sub)` dans
[src/lib/auth.ts](../../src/lib/auth.ts) lit `people.role`) ; le drapeau `isAdmin` de la session ne sert qu'à
l'affichage de la barre de navigation ([Navbar.tsx](../../src/components/layout/Navbar.tsx)).

### 2.3. Gardes

| Niveau | Fichier | Effet |
|---|---|---|
| Redirection des pages sans session | [src/proxy.ts](../../src/proxy.ts) | `withAuth` de NextAuth, avec le cookie `resavroom.session-token` et un rappel `authorized` qui refuse un jeton de plus de 8 h (`signedInAt`) : redirige vers `/login` ; couvre toutes les pages sauf `login`, `unauthorized`, `_next/static`, `_next/image`, `favicon.ico` ; **exclut `/api`**, dont les routes répondent 401 elles-mêmes. Vérification optimiste seulement. Jusqu'à l'étape 1, `middleware.ts` était à la racine et Next l'ignorait (piège 3, D4) |
| Garde API « connecté » | `requireAuthSession()` dans [src/lib/api-helpers.ts](../../src/lib/api-helpers.ts) | 401 `UNAUTHORIZED` |
| Garde API « administrateur » | `requireAdminSession()` dans le même fichier | 401 puis 403 `FORBIDDEN` |
| Garde de pages admin | [src/app/admin/layout.tsx](../../src/app/admin/layout.tsx) | redirige vers `/login` ou `/dashboard` |
| Garde d'actions serveur | `verifyAdmin()` dans [src/app/admin/settings/actions.ts](../../src/app/admin/settings/actions.ts) | lève une erreur |
| Règles métier de permission | [src/lib/validators/permission-checker.ts](../../src/lib/validators/permission-checker.ts) | voir §2.4 |

### 2.4. Règles de permission sur les trajets

| Règle | Fonction | Appelée par |
|---|---|---|
| Supprimer (annuler) : admin toujours ; sinon conducteur seulement, et seulement s'il n'y a aucun passager `SELF` | `canDeleteTrip` | `cancelTrip` ([trip-service.ts](../../src/lib/services/trip-service.ts)) |
| Changer les horaires (bouton « Modifier les horaires ») : personne, admin compris, une fois le trajet parti (D63) ; sinon admin toujours, ou conducteur ; s'il y a des passagers `SELF`, au moins 48 h avant le départ (`MIN_HOURS_BEFORE_MODIFICATION`). La modale complète de `/admin/trips` (`updateTripInfo`) ne passe pas par cette règle | `canModifyDepartureTime` | `updateTripTimes`, et [GET /api/trips/[id]](../../src/app/api/trips/[id]/route.ts) (bouton) |
| Véhicule réservable (D62, D58) : aucune période d'indisponibilité (maintenance, Car Booking) ne couvre le créneau entier `[départ, fin + buffer)`, et le véhicule est au campus de départ à l'heure du départ (position tirée des trajets, le trajet modifié exclu ; une indisponibilité ne la déplace pas, D66). Point unique : un véhicule n'a plus de statut, seules les périodes comptent (D59, D72) | `assertVehicleBookable(véhicule, campus, départ, fin + buffer, tx, trajet exclu)` ([vehicle-service.ts](../../src/lib/services/vehicle-service.ts)) | `createTrip`, `updateTripTimes`, `updateTripInfo` (quand le véhicule, le campus de départ ou le créneau d'un trajet prévu change) ; la recherche applique la même lecture (`getAvailableVehicles`) |
| Déclarer, modifier, retirer une indisponibilité : administrateur ; fin obligatoire pour Car Booking et après le début ; jamais sur un trajet réservé (409 avec la liste, D60) ni sur une autre période du véhicule (409, D70) | `createUnavailability`, `updateUnavailability`, `deleteUnavailability` ([unavailability-service.ts](../../src/lib/services/unavailability-service.ts)) | routes `/api/admin/vehicles/[id]/unavailabilities` et `/api/admin/unavailabilities/[id]` (§4) |
| Rejoindre : trajet `SCHEDULED`, futur, passager ≠ conducteur, places libres (`seats - 1`) | `canJoinAsPassenger` | `addPassenger` (à l'écriture, pour tous, admin compris), [GET /api/trips/[id]](../../src/app/api/trips/[id]/route.ts) (bouton) et, depuis le 2026-12-03, `getAllVehiclesWithPositions` (bouton « Devenir passager » de l'accueil, caché aussi pour qui est déjà passager, D79 ; §4.1) |
| Ajouter un passager « par le conducteur » (`addedBy: DRIVER`) : conducteur du trajet ou admin | dans `addPassenger` | `POST /api/trips/[id]/passengers` |
| Désigner une autre personne (conducteur choisi par un admin, passagers à la création, passager ajouté par le conducteur) : son identité vient de l'annuaire, jamais du corps (D24, §2.1 bis) | `resolveChosenPerson` | `POST /api/trips`, `PATCH /api/trips/[id]`, `POST /api/trips/[id]/passengers` |
| Passagers à la création : ni le conducteur, ni deux fois la même personne, dans la limite des places | dans `createTrip` | `POST /api/trips` |
| Changer de conducteur (admin) : pas pour un passager du trajet | dans `updateTripInfo` | `PATCH /api/trips/[id]` |
| Retirer un passager : admin toujours ; sinon le passager lui-même, ou le conducteur pour un passager qu'il a ajouté (`DRIVER`), et seulement avant le départ (SAD, cahier des charges) | `canLeaveTrip` + règle dans `removePassenger` | `DELETE /api/trips/[id]/passengers/[passengerId]` |

---

## 3. Écrans

| Chemin | Accès | Fichier | Remarque |
|---|---|---|---|
| `/` | connecté | [src/app/page.tsx](../../src/app/page.tsx) | redirige vers `/dashboard` |
| `/login` | public | [src/app/(auth)/login/page.tsx](../../src/app/%28auth%29/login/page.tsx) | bouton « Se connecter avec l'Espace Admission » ([PortalSignInButton.tsx](../../src/app/%28auth%29/login/PortalSignInButton.tsx)) ; avec `?error=…`, message neutre et lien « Ouvrir l'Espace Admission », sans relancer le flux (§2.1) ; pleine fenêtre (`.login-container` en `position: fixed`, étape 3) |
| `/unauthorized` | public | [src/app/(auth)/unauthorized/page.tsx](../../src/app/%28auth%29/unauthorized/page.tsx) | « Connexion refusée » : cible du rappel `signIn` quand le compte ne peut pas être rattaché (§2.1) ; lien « Retour à l'Espace Admission » |
| `/dashboard` | connecté | [src/app/dashboard/page.tsx](../../src/app/dashboard/page.tsx) | « Mes trajets à venir » : les cinq premiers trajets **pas encore finis** de l'appelant, conducteur ou passager, filtrés par le serveur (`GET /api/trips?status=unfinished&mine=true&limit=5`, `MY_TRIPS_KEY` de [use-trips.ts](../../src/hooks/use-trips.ts), D32) ; depuis le 2026-12-03 (défaut 9), le trajet en cours y reste, en tête, avec son badge « En cours » (`status=upcoming` l'écartait dès son départ) ; flotte (position, statut) : le statut d'une carte (`VehicleStatusBadge`) vient des trajets en cours et des périodes d'indisponibilité en cours, « Maintenance » ou « Car Booking » (D69), avec le bouton de réservation désactivé et la période (motif, dates) sous la position ; **encart bleu « Prochain trajet »** (depuis le 2026-12-03, demande 4, D79, D80, D81) : le type (« Prochain trajet · Aller-retour »), puis **un trajet par ligne**, chacun avec son jour, son départ et son arrivée (« Aller · Caen → Paris · ven. 4 déc., 7 h 00 → 9 h 45 », « Retour · Paris → Caen · ven. 4 déc., 18 h 00 → 20 h 45 » ; le jour de l'arrivée redit s'il change), le conducteur (« Conducteur : vous », ou son nom), les places restantes (« 3 places libres », « Complet ») et « Vous êtes passager de ce trajet » ; texte écrit par `describeNextTrip` ([next-trip.ts](../../src/lib/utils/next-trip.ts), fonction pure, testée, heure du navigateur, espaces insécables dans les jours et les heures) ; **tout l'encart est un lien** vers `/trips/[id]` (D81), où « Rejoindre ce trajet » applique les règles (D79) ; il finit par **« Devenir passager »** (en forme de bouton) si le serveur le permet (`nextTrip.canJoin`) et tant que le trajet n'est pas parti (`showJoinButton`), par « Voir le trajet » sinon (`nextTripLinkLabel`) ; le bouton de réservation dit **« Réserver un autre trajet »** quand l'encart s'affiche, « Réserver » sinon (`bookButtonLabel`, D80) ; tuiles de la flotte (depuis le 2026-12-03, demande 1 du chantier « améliorations et défauts ») : « Flotte totale », « Actuellement disponibles », « Actuellement en trajet », « Actuellement indisponibles » (maintenance et Car Booking regroupées), comptées par `computeFleetStats` ([fleet-stats.ts](../../src/lib/utils/fleet-stats.ts), fonction pure, testée) ; polling SWR 30 s ; états de chargement, vide et d'erreur par section |
| `/trips` | connecté | [src/app/trips/page.tsx](../../src/app/trips/page.tsx) | liste filtrable (statut, campus de départ, **véhicule**, date) ; le statut « À venir » envoie `status=upcoming` (départ à venir : un trajet en cours n'y est pas, inchangé au défaut 9), « Passés » `past`, « Tous » `all`. Depuis le 2026-12-04 (étape 5 du chantier « améliorations et défauts ») : filtre **« Véhicule »** (demande 8, D93 : sans boîte de vitesses), options de `vehicleFilterOptions` ([trip-list.ts](../../src/lib/utils/trip-list.ts), comme l'admin : « AB-123-CD — Peugeot 308 Grise », triées par plaque) ; le calendrier du filtre de date accepte les jours passés (défaut 18 : il les refusait, alors que « Passés » et « Tous » existent) ; **le total** en tête de la liste (« 13 trajets », « 1 trajet », `tripCountLabel`) et les trajets **par tranches de 20** (`useSWRInfinite`, adresse de chaque tranche par `tripsPageKey`) avec **« Afficher plus »** tant que la dernière tranche lue n'est pas la dernière (défaut 7, D94 : la page s'arrêtait aux 20 premiers sans le dire) ; un trajet qui glisse d'une tranche à l'autre n'apparaît qu'une fois (`mergeTripPages`) ; un changement de filtre repart de la première tranche ; une erreur sur la suite garde la liste et propose « Réessayer ». **Carte** ([TripCard.tsx](../../src/components/trips/TripCard.tsx), texte de [trip-card.ts](../../src/lib/utils/trip-card.ts), fonctions pures, testées) : type, badge de temps « À venir », **« En cours »** (bleu, du départ à l'arrivée du retour ; il disait « Passé » dès le départ, défaut 12d) ou « Passé » (`tripTimeBadge`) ; le jour du départ en titre, puis l'aller et le retour, chaque heure écrite « 9 h 45 » et précédée de son jour quand il change (« ven. 11 déc., 1 h 45 », D81) ; le retour arrive au lieu que donne `tripReturnPlace` (défaut 8 : la ligne n'avait pas de lieu d'arrivée) ; places, conducteur, véhicule, « Voir le trajet ». Squelettes au chargement, état d'erreur avec « Réessayer », état vide avec « Réinitialiser les filtres » (les quatre filtres) |
| `/trips/new` | connecté | [src/app/trips/new/page.tsx](../../src/app/trips/new/page.tsx) | assistant `TripWizard` : recherche (`StepSearch`) puis confirmation (`StepConfirm`). **Préremplissage par l'adresse** (depuis le 2026-12-04, étape 4 du chantier « améliorations et défauts », demande 7, défaut 5) : `vehicleId`, `originCampusId`, `date` (AAAA-MM-JJ) et `time` (HH:MM), lus par `parseBookingPrefill` ([booking-prefill.ts](../../src/lib/utils/booking-prefill.ts), fonction pure, testée, piège 6 du plan) : identifiant mal formé, date fausse ou passée, heure sans date, passée ou sautée par le passage à l'heure d'été sont ignorés sans message. Le calendrier d'un véhicule et le bouton « Réserver » d'une carte de l'accueil y mènent. Avec un véhicule, la page lit une fois sa position (`GET /api/vehicles/[id]/position`, à l'heure du lien, au début du jour s'il n'y a qu'une date, sinon maintenant : `positionInstant`, D88) et propose ce campus au départ, **sans l'expliquer** ; au-dessus du formulaire, un encart dit seulement « Véhicule demandé : Peugeot 308 Grise (AB-123-CD) » (`requestedVehicleIntro`, [requested-vehicle.ts](../../src/components/trips/requested-vehicle.ts), D92) ; un véhicule inconnu (404) est ignoré, et si la position ne se lit pas, l'encart ne s'affiche pas. Date et heure se remplissent, et l'heure estimée s'affiche aussitôt. **Préremplir ne réserve rien** : la recherche puis « Confirmer » restent à faire. Après la recherche, le véhicule demandé vient **en tête des résultats** avec « Véhicule demandé » s'il y figure, donc s'il est libre (`orderVehicles`, dans `wizard-state`) ; sinon il n'y est pas, et **l'écran ne dit pas pourquoi** (D92 : la recherche suffit). Aucun champ ne change tout seul après l'ouverture (D88). **Autocomplétion des adresses « Autre »** (défaut 14, D89) : la requête part 300 ms après la dernière frappe, à trois caractères au moins ; une recherche identique à une espace près ne repart pas ; une réponse ne s'affiche que si elle répond à la dernière recherche envoyée (`autocompleteReducer`, [address-autocomplete.ts](../../src/lib/utils/address-autocomplete.ts), dans `useAddressAutocomplete`). **Étape Recherche** (depuis le 2026-12-03, étape 3 du chantier « améliorations et défauts ») : la **durée du trajet se lit une fois par paire départ-destination**, dès que les deux sont choisis, puis reste en mémoire de la page (`loadRouteMinutes`, [route-duration.ts](../../src/lib/utils/route-duration.ts), par SWR sans relecture ; un échec ne se garde pas) ; **« Arrivée estimée à Paris : 9 h 45 »** s'affiche sous l'heure de départ et **« Arrivée estimée à Caen : 20 h 45 »** sous l'heure de retour, avec le jour s'il change (« sam. 5 déc., 1 h 15 »), et « Trajet d'environ 2 h 45 » ; un changement d'heure se recalcule sans appel ; un retour qui part avant l'arrivée estimée de l'aller est refusé sous le champ, avant tout clic (demande 5, D82) ; règles dans `estimateTrip` ([trip-estimate.ts](../../src/lib/utils/trip-estimate.ts), fonction pure, testée). **Durée inconnue** (429, 502, pas de réponse) : aucune heure n'est inventée, l'écran dit la cause avec « Réessayer le calcul », et la recherche ne part pas (défaut 3 ; jusque-là, 1 h comptée en silence ; D86 : le propriétaire a choisi de bloquer plutôt que de continuer avec un avertissement). **Date minimale** : la date locale (`todayLocalDate`, défaut 11). Le **« Prochain départ disponible »** affiché sous le formulaire depuis l'étape 3 (demande 6, D83 à D85) est **retiré** le 2026-12-04, avec sa route `GET /api/trips/next-departure` (D92, choix du propriétaire : l'encart bleu de l'accueil suffit) ; seul reste « Covoiturage suggéré » après la recherche. La recherche lit la route par `fetchAvailability` ([trip-request.ts](../../src/components/trips/trip-request.ts), `fetchJson` : le message du serveur s'affiche, défaut 4) et envoie la destination (défaut 2). Un covoiturage suggéré s'écrit comme l'encart de l'accueil (`CarpoolTripCard`, `describeNextTrip` : un trajet par ligne avec son jour, conducteur, places) et toute la carte mène au trajet (« Devenir passager »). **Confirmation** : le corps de `POST /api/trips` se construit dans `buildCreateTripPayload` (une adresse « Autre » part en `ROUND_TRIP_OTHER` avec `destinationOtherLat` et `destinationOtherLng`, défaut 1 : elle partait en `ROUND_TRIP` sans coordonnées) ; le récapitulatif garde l'arrivée estimée de l'aller et du retour, avec leur jour s'il change (D82). Dans `StepConfirm`, passagers choisis dans l'annuaire (le conducteur et les passagers déjà choisis ne sont pas proposés ; un passager choisi ensuite comme conducteur sort de la liste, D27) et, pour un admin, conducteur choisi dans l'annuaire. État dans [wizard-state.ts](../../src/components/trips/wizard-state.ts) (fonction pure, testée) : tout changement du formulaire efface les résultats, une recherche lancée avant un changement ne rend pas les siens, seul un véhicule de la recherche en cours se choisit ; « Retour » retrouve le formulaire rempli (la recherche reste montée, masquée) ; un refus du véhicule par le serveur (`VEHICLE_CONFLICT`, `VEHICLE_UNAVAILABLE`, `VEHICLE_NOT_AT_CAMPUS`) efface les résultats et ramène à la recherche |
| `/trips/[id]` | connecté | [src/app/trips/[id]/page.tsx](../../src/app/trips/[id]/page.tsx) | détail, frise, passagers, actions selon `permissions` ; « Modifier les horaires » (ex-« Modifier l'heure ») ouvre [EditTripTimesModal](../../src/components/trips/EditTripTimesModal.tsx) (départ, et retour pour un aller-retour, arrivées calculées avec les durées du trajet, message du serveur en cas de refus, D61 ; calendrier ouvert dans la modale, `DatePickerInput inline`, comme dans `AdminEditTripModal`) ; 404 → « Trajet introuvable » avec retour à la liste |
| `/vehicles/[id]/calendar` | connecté | [src/app/vehicles/[id]/calendar/page.tsx](../../src/app/vehicles/[id]/calendar/page.tsx) | calendrier hebdomadaire et mensuel (défilement horizontal interne sous 800 px). Depuis le 2026-12-03 (étape 1 du chantier « améliorations et défauts ») : la page tient la vue et la date, et charge **les trajets de la période affichée**, passés et en cours compris (`GET /api/trips?vehicleId&from&to&limit=100`, période de `getCalendarRange`, SWR `keepPreviousData`) ; une ligne d'état dit le chargement, la période vide, ou une période de plus de 100 trajets (le calendrier n'en montre alors que 100). **Chaque trajet est un lien** vers `/trips/[id]` (bloc en vue Semaine, ligne en vue Mois ; clavier, contour au focus, `aria-label` : trajet, horaires, conducteur) ; « +n autres » en vue Mois ouvre la vue Semaine de ce jour. Vue Semaine : grille de 6 h à 23 h ; un trajet coupé par la grille dit son heure réelle (« ▲ depuis 05:30 », « ▼ jusqu'à mer. 01:00 »), et un trajet tout entier avant 6 h ou après 23 h s'affiche au bord avec ses deux heures (il disparaissait) ; règles dans [calendar.ts](../../src/lib/utils/calendar.ts) (fonctions pures, testées) ; destination : le campus, sinon l'adresse « Autre » ; les périodes d'indisponibilité en cours et à venir s'écrivent en liste (motif, dates, et le commentaire pour un admin seulement, D67) puis en **un bandeau continu** par période (D71) : au-dessus des colonnes en vue Semaine, sur les jours en vue Mois, libellé une fois, flèche `◀` `▶` s'il déborde, voies distinctes pour des périodes superposées ; couleurs distinctes des trajets (rouge : maintenance, orange : Car Booking) ; la mise en page est `layoutUnavailabilityBars` ([unavailability.ts](../../src/lib/utils/unavailability.ts), fonction pure, testée). **Réserver depuis le calendrier** (depuis le 2026-12-04, demande 7, D87) : en vue Semaine, chaque demi-heure libre de 6 h à 22 h 30 est un lien vers `/trips/new?vehicleId&date&time` (« + 10 h 00 » au survol et au focus, `aria-label` « Réserver Peugeot 308 Grise le jeu. 17 déc. à 10 h 00 »), posé sous les trajets ; en vue Mois, la case d'un jour où une demi-heure au moins est libre mène à `/trips/new?vehicleId&date` (« + » dans le coin au survol et au focus, bulle « Réserver … ») ; légende « Créneau libre (cliquer pour réserver à cette heure) » ou « Jour libre (cliquer pour réserver ce jour-là) ». Libre : à venir, sans trajet ni indisponibilité sur `[début, début + battement]` (`canStartAt`, `weekDaySlots`, `isDayBookable`, [calendar-slots.ts](../../src/lib/utils/calendar-slots.ts), fonctions pures, testées, §4.1) ; le battement vient de `GET /api/vehicles/[id]` (`bufferMinutes`). Aucun lien tant que les trajets se chargent, ni quand la période en compte plus de 100. Ce n'est qu'une indication : la recherche et le serveur décident ; 404 → « Véhicule introuvable » |
| `/admin` | admin | [src/app/admin/page.tsx](../../src/app/admin/page.tsx) | compteurs lus directement via Prisma (composant serveur) : véhicules, indisponibles (une période couvre l'instant), trajets à venir ; `await connection()` en tête : rendu à la requête, jamais pré-rendu au build (D30) |
| `/admin/vehicles` | admin | [src/app/admin/vehicles/page.tsx](../../src/app/admin/vehicles/page.tsx) | ajout, modification ; statut tiré des périodes en cours ; un bouton « Indisponibilités » par véhicule (remplace l'interrupteur de maintenance, D59) ouvre [VehicleUnavailabilitiesModal](../../src/components/admin/VehicleUnavailabilitiesModal.tsx) : liste des périodes en cours et à venir, ajout (motif, début, fin ou « sans date de fin » pour une maintenance, commentaire), modification (D68), retrait avec confirmation en ligne ; un refus 409 affiche les trajets en cause (liens) ou les périodes qui se chevauchent ; campus du formulaire lus dans `/api/campuses` (ils étaient tirés des véhicules : flotte vide, aucun campus) ; une plaque déjà prise affiche le message du 409 (cas limite 10) |
| `/admin/trips` | admin | [src/app/admin/trips/page.tsx](../../src/app/admin/trips/page.tsx) | liste paginée ; filtres : statut (« Tous », « Non annulés », qui garde aussi les terminés, « Annulés »), véhicule (plaque et nom, depuis le 2026-12-03 ; options de `vehicleFilterOptions` depuis le 2026-12-04, partagées avec `/trips`), date (jour de Paris côté serveur depuis le 2026-12-04, défaut 10) ; tout changement de filtre revient à la page 1 ; passagers **dépliables dans la ligne** (bouton au nombre de passagers, `aria-expanded`, `aria-label` « Voir les n passagers ») : nom, adresse, « Inscrit » ou « Ajouté par le conducteur », places occupées ; modale `AdminEditTripModal` (conducteur choisi dans l'annuaire, passagers du trajet non proposés ; depuis le 2026-12-04, défaut 19, son ouverture n'interroge plus l'annuaire : seul un texte tapé se cherche) ; annulation forcée sans promesse de mail (D31). **« Exporter »** (depuis le 2026-12-04, étape 6 du chantier « améliorations et défauts », demande 9, D95 à D98) à côté de « Réinitialiser » : le CSV de ce que les filtres montrent (statut, véhicule, date ; sans date, les 12 derniers mois), par `ExportButton` ([ExportButton.tsx](../../src/components/admin/ExportButton.tsx)) : le fichier se lit par `fetch` (`fetchExport`) et s'enregistre par un lien `blob:` ; un refus du serveur (plus de 5 000 lignes, date illisible) s'affiche dans un toast, avec son message. **Heures de la modale** (défaut 13, D97, règle de D86) : aucun appel à l'itinéraire à l'ouverture ; les durées du trajet enregistré servent tant que le départ et la destination sont les siens, aller et retour chacun la sienne (D61) ; un autre départ ou une autre destination lit la durée une fois par paire (`useRouteDuration`) ; « Arrivée estimée à Paris : 12 h 15 », « Trajet d'environ 2 h 45 » sous l'heure de départ, l'arrivée du retour sous l'heure de retour (`adminTripEstimate`, [admin-trip-times.ts](../../src/lib/utils/admin-trip-times.ts), par `estimateTrip`) ; sans durée (itinéraire en échec, campus inconnu, « Autre destination » sans coordonnées), la cause s'affiche, avec « Réessayer le calcul » si l'itinéraire a échoué, et « Enregistrer » ne part pas (toast). Les champs se remplissent dès le premier rendu ; date minimale : la date locale |
| `/admin/settings` | admin | [src/app/admin/settings/page.tsx](../../src/app/admin/settings/page.tsx) | `buffer_minutes` ; `DatabaseControls` : métriques Neon **au clic seulement** (D35), nettoyage derrière une modale où l'on tape `SUPPRIMER` (cas limite 8) |
| `/admin/audit` | admin | [src/app/admin/audit/page.tsx](../../src/app/admin/audit/page.tsx) | journal paginé, filtre par type d'entité (`entityType` : trajets, véhicules, paramètres, personnes ; le filtre envoyait `entity`, que la route ignorait, corrigé à l'étape 3) ; **« Exporter »** (depuis le 2026-12-04, demande 9) sous le filtre : le CSV du type choisi, sur les 12 derniers mois (`ExportButton`, comme `/admin/trips`) |

`/admin/users` (administrateurs et services) et son entrée de menu sont retirés à l'étape 2a : les accès se
gèrent dans le portail.

**Pages de Next à la racine** (D33, étape 3), en français : [error.tsx](../../src/app/error.tsx) (erreur de rendu
d'une page, sous la mise en page racine : la barre reste ; « Réessayer » par `unstable_retry`, code `digest`
affiché), [global-error.tsx](../../src/app/global-error.tsx) (erreur de la mise en page racine elle-même : ses
propres `<html>` et `<body>`), [not-found.tsx](../../src/app/not-found.tsx) (« Page introuvable » pour toute
adresse inconnue, une fois connecté ; sans session, le proxy renvoie d'abord vers `/login`),
[loading.tsx](../../src/app/loading.tsx) (« Chargement de la page… » pendant une navigation).

**États des écrans** (D33) : [PageState.tsx](../../src/components/ui/PageState.tsx) (`LoadingState`, `EmptyState`,
`ErrorState` avec « Réessayer »), employé par le tableau de bord, les trajets, le détail, le calendrier, l'assistant
et l'administration. Les écrans lisent les routes par [fetch-json.ts](../../src/lib/utils/fetch-json.ts) : une
réponse `{ error, message }` en 4xx ou 5xx devient une `FetchError` (message, statut, code) au lieu de passer pour
des données, et une coupure réseau donne « Le serveur ne répond pas… » (le navigateur ne dit que « Failed to
fetch »). Avant l'étape 3, une erreur de l'API s'affichait le plus souvent comme une liste vide.

Composants : `src/components/ui/` (Badge, Button, Card, Input, Select, Modal, `CustomCalendarPicker`,
`UserSearchAutocomplete`, `PageState`), `layout/Navbar` (déconnexion par formulaire `POST /api/auth/logout` ;
menu mobile jusqu'à 1023 px), `dashboard/*`, `trips/*`, `vehicles/VehicleCalendar`, `admin/*`.
[`UserSearchAutocomplete`](../../src/components/ui/UserSearchAutocomplete.tsx) interroge `/api/users/search`
(300 ms après la frappe, deux caractères au moins, SWR sans nouvel essai ni relecture au retour sur l'onglet),
rend `{ sub, name, email }`, écarte les `sub` de `excludeSubs`, se vide après un choix avec `clearOnSelect`, et
affiche le message d'une erreur (annuaire indisponible, trop de recherches) à la place de « Aucun utilisateur
trouvé ». Depuis le 2026-12-04 (défaut 19, D99, D100), **seul un texte tapé se cherche** : ni la valeur de départ
(`defaultValue`, le conducteur dans la modale admin d'un trajet), ni le « nom (adresse) » écrit après un choix ne
partent à l'annuaire, et la liste ne s'ouvre que sur un texte tapé de deux caractères (règle au §4.1). Avant, la
modale interrogeait l'annuaire à chaque ouverture et après chaque choix.
Hooks SWR : [src/hooks/](../../src/hooks/) (`use-vehicles`, `use-trips`, `use-geo`).

---

## 4. Routes API

Toutes les réponses d'erreur ont la forme `{ error: CODE, message }`. Les erreurs métier
([src/lib/utils/errors.ts](../../src/lib/utils/errors.ts)) sont converties par `handleBusinessError` : conflits en
**409** (`VEHICLE_CONFLICT`, `DRIVER_OVERLAP`, `PASSENGER_OVERLAP`, avec `conflictingTripId` ; `LICENSE_PLATE_TAKEN`
depuis l'étape 3, D34 ; `VEHICLE_UNAVAILABLE` et `VEHICLE_NOT_AT_CAMPUS` depuis l'étape 1 du chantier « indisponibilités », D62 ;
`UNAVAILABILITY_TRIPS_CONFLICT` avec `conflictingTrips` (D60) et `UNAVAILABILITY_OVERLAP` avec `overlappingPeriods`
(D70) à l'étape 2), `PERMISSION_DENIED`
en **403**, `NOT_FOUND` (véhicule ou période inconnus, `NotFoundError`) en **404**,
`VALIDATION_ERROR` et `PERSON_NOT_IN_DIRECTORY` en **400**, `DIRECTORY_RATE_LIMITED` en **429**,
`DIRECTORY_UNAVAILABLE` en **503** (§2.1 bis) ; toute autre erreur donne **500** `INTERNAL_ERROR`.

**Corps validés** (étape 1, cas limite 6) : les routes d'écriture qui survivront à l'étape 2a lisent leur corps
par `parseJsonBody` et un schéma zod de [request-schemas.ts](../../src/lib/validators/request-schemas.ts) (trajets,
passagers, véhicules, paramètres). JSON mal formé, champ manquant ou invalide, date nulle ou incohérente :
**400** `VALIDATION_ERROR`, avec le champ fautif dans le message (en français). Les champs inconnus sont ignorés.

**Table de référence** : la colonne « Garde » ci-dessous est [tests/helpers/access-policy.ts](../../tests/helpers/access-policy.ts),
vérifiée contre le code par [tests/access-policy.test.ts](../../tests/access-policy.test.ts) (toute route ou
méthode ajoutée sans y figurer fait échouer `npm test`).

| Route | Méthodes | Garde | Remarque |
|---|---|---|---|
| `/api/auth/[...nextauth]` | GET, POST | public | NextAuth : fournisseur `portail`, retour `/api/auth/callback/portail` (§2.1) |
| `/api/auth/logout` | POST | public | déconnexion par le portail (§2.1, D23) : efface la session, 303 vers `end_session_endpoint` ou `/login` |
| `/api/campuses` | GET | connecté | |
| `/api/vehicles` | GET | connecté | véhicules avec position et statut d'affichage (`displayStatus` : `available`, `in_trip`, `maintenance`, `car_booking` ; `fully_booked`, jamais calculé, retiré le 2026-12-03), `currentUnavailability` (motif et dates de la période en cours, jamais le commentaire, D67) et `nextTrip` (depuis le 2026-12-03, demande 4 : `id`, `type`, `origin`, `destination`, `returnTo`, `departureTime`, `estimatedArrivalTime`, `returnDepartureTime`, `endTime`, `driverName`, `seatsAvailable`, `callerRole`, `canJoin` ; le nom du conducteur, jamais son adresse, D81) ; `callerRole` et `canJoin` se calculent pour l'appelant de la **session** (la route ne lit aucun paramètre) ; **jamais la liste des passagers** (D79, §4.1) |
| `/api/vehicles/[id]` | GET | connecté | le véhicule et ses `unavailabilities` (en cours et à venir, pour le calendrier) : motif et dates pour tous, commentaire et auteur pour un admin seulement (rôle relu en base) ; `bufferMinutes` (le battement réglé, 30 par défaut), pour les créneaux cliquables du calendrier (depuis le 2026-12-04, D87) |
| `/api/vehicles/[id]/position` | GET | connecté | où sera le véhicule (depuis le 2026-12-04, étape 4, D88) : `at` facultatif (ISO ; absent : maintenant ; illisible : 400 `VALIDATION_ERROR` sans lecture) ; rend `{ vehicle: { id, name, licensePlate }, campus: { id, name }, at }` (`getVehiclePositionAt`) ; véhicule inconnu → 404 `NOT_FOUND` ; lit la base seule, aucun service extérieur |
| `/api/vehicles/availability` | GET | connecté | véhicules libres + covoiturages suggérés ; la destination (`destinationCampusId`, ou `destinationOtherLabel` pour une adresse « Autre ») filtre les suggestions, et sans destination il n'y en a aucune (défaut 2, 2026-12-03) ; l'appelant vient de la session ; chaque suggestion a la forme de `nextTrip` (`NextTripSummary`), sans les passagers |
| `/api/trips` | GET | connecté | tous les trajets non annulés, quel que soit l'appelant ; `status` : `upcoming` (départ à venir, page Trajets), `unfinished` (pas encore fini : fin = arrivée de l'aller, ou du retour pour un aller-retour, après maintenant ; trajet en cours compris ; `tripNotEndedWhere` de [trip-period.ts](../../src/lib/utils/trip-period.ts), combiné par `AND` ; accueil, depuis le 2026-12-03, défaut 9), `past` (départ passé), `all` ou toute autre valeur (sans filtre de temps) ; avec `mine=true`, ceux que l'appelant conduit ou où il voyage, filtrés avant la pagination, l'identité lue dans la session (D32) ; avec `from` et `to` (dates ISO, ensemble, `from` avant `to`, sinon 400 `VALIDATION_ERROR`), ceux qui chevauchent `[from, to)`, passés et en cours compris (`tripOverlapsPeriodWhere`, [trip-period.ts](../../src/lib/utils/trip-period.ts), combiné par `AND` ; calendrier d'un véhicule, depuis le 2026-12-03) ; avec `date` (AAAA-MM-JJ), ceux qui partent ce jour-là **à l'heure de Paris**, `[0 h, minuit suivant)` (`parseDepartureDay`, [trip-period.ts](../../src/lib/utils/trip-period.ts), depuis le 2026-12-04, défaut 10 : le jour se prenait au fuseau du serveur, UTC sur Vercel), **combiné par `AND`** avec le statut (défaut 17 : la date l'écrasait), une date illisible ou qui n'existe pas → 400 `VALIDATION_ERROR` sans lecture (elle était ignorée) ; `vehicleId` : un véhicule (page Trajets, demande 8) ; chaque trajet vient avec `vehicle`, `originCampus`, `destinationCampus`, **`returnCampus`** (depuis le 2026-12-04, défaut 8) et `passengers` ; `page` et `limit` (20 par défaut, 100 par page au plus), et `pagination` `{ page, limit, total, totalPages }` (« Afficher plus » de la page Trajets, D94) |
| `/api/trips` | POST | connecté | l'admin peut choisir le conducteur (`driverSub`, `driverEmail`) ; passagers `{ userSub, userEmail }` ; nom et adresse de chacun lus dans l'annuaire (D24, écart 5 corrigé) ; passagers limités aux places, sans le conducteur ni doublon |
| `/api/trips/[id]` | GET | connecté | ajoute `permissions` calculées pour l'appelant |
| `/api/trips/[id]` | PATCH | connecté | non-admin ou corps limité aux horaires/statut : `updateTripTimes` (`departureTime` requis, `returnDepartureTime` facultatif, D61) ; admin avec d'autres champs : `updateTripInfo`, un nouveau conducteur étant lu dans l'annuaire (D24) et refusé s'il est passager ; véhicule en maintenance → 409 `VEHICLE_UNAVAILABLE`, ailleurs → 409 `VEHICLE_NOT_AT_CAMPUS` (D62) ; trajet parti → 403 (D63) |
| `/api/trips/[id]` | DELETE | connecté + `canDeleteTrip` | annulation logique (`CANCELLED`) |
| `/api/trips/[id]/passengers` | POST | connecté + règles dans `addPassenger` | `addedBy` = `SELF` (soi-même) ou `DRIVER` (conducteur ou admin ; `userSub` et `userEmail`, passager lu dans l'annuaire, D24) ; `canJoinAsPassenger` appliquée |
| `/api/trips/[id]/passengers/[passengerId]` | DELETE | connecté + règles dans `removePassenger` | admin ; soi-même ou conducteur pour ses ajouts `DRIVER`, avant le départ |
| `/api/geo/autocomplete` | GET | connecté | proxy BAN (communes) ; 60 requêtes par minute et par personne (D44, §8.1) |
| `/api/geo/directions` | GET | connecté | proxy ORS, repli à vol d'oiseau ; 20 requêtes par minute et par personne (D44) |
| `/api/users/search` | GET | connecté | annuaire du portail (contrat portail v1 §7, §2.1 bis) : `[{ sub, name, email }]` ; `[]` sous deux caractères ; 503 ou 429 si l'annuaire ne répond pas (D25) ; 30 recherches par minute et par personne (D44) |
| `/api/admin/vehicles` | POST | admin | plaque déjà prise → 409 `LICENSE_PLATE_TAKEN` (cas limite 10, D34) |
| `/api/admin/vehicles/[id]` | PATCH | admin | audit `VEHICLE_UPDATED` ; n'accepte plus `status` (400 qui renvoie aux indisponibilités, D59, maintenu une fois la colonne retirée, D73 ; `POST /api/admin/vehicles` non plus) ; plaque déjà prise → 409 `LICENSE_PLATE_TAKEN`. Les actions d'audit `VEHICLE_MAINTENANCE_ON` / `_OFF` ne s'écrivent plus (des lignes du journal les portent) |
| `/api/admin/vehicles/[id]/unavailabilities` | GET, POST | admin | GET : périodes en cours et à venir, avec commentaire et auteur ; POST `{ reason, startsAt, endsAt?, comment? }` (dates ISO) → 201 ; fin obligatoire pour `CAR_BOOKING` et après le début (400) ; 409 `UNAVAILABILITY_OVERLAP` puis 409 `UNAVAILABILITY_TRIPS_CONFLICT` ; 404 véhicule inconnu ; audit `VEHICLE_UNAVAILABILITY_CREATED` (entité : le véhicule) |
| `/api/admin/unavailabilities/[id]` | PATCH, DELETE | admin | PATCH : champs facultatifs, mêmes contrôles sur la période fusionnée (D68), audit `VEHICLE_UNAVAILABILITY_UPDATED` avec l'avant et l'après ; DELETE : audit `VEHICLE_UNAVAILABILITY_DELETED` ; 404 période inconnue |
| `/api/admin/settings` | GET, PATCH | admin | audit `SETTINGS_UPDATED` ; seule la clé `buffer_minutes` est acceptée (entier de 0 à 1440) |
| `/api/admin/trips` | GET | admin | liste paginée (max 100), passagers en entier ; filtres `status` (`CANCELLED`, ou toute autre valeur : non annulés), `vehicleId`, `date` (AAAA-MM-JJ, jour de Paris depuis le 2026-12-04, défaut 10 ; illisible → 400 `VALIDATION_ERROR` sans lecture) ; lus par `parseAdminTripFilters` ([admin-trip-filters.ts](../../src/lib/utils/admin-trip-filters.ts)), les mêmes que l'export |
| `/api/admin/trips/export` | GET | admin | depuis le 2026-12-04 (demande 9, D95 à D98) : les trajets en **CSV pour Excel** (`;`, BOM UTF-8, CRLF), aux filtres de la liste (`parseAdminTripFilters` : statut, véhicule, date au jour de Paris ; illisible → 400 sans lecture) ; avec une date, ce jour-là ; sans date, départ depuis minuit, heure de Paris, il y a un an (`exportPeriodStart`), trajets à venir compris ; compte d'abord : plus de **5 000** lignes → 400 `EXPORT_TOO_LARGE` (nombre et conseil), sans lire les lignes ; sinon les lit (véhicule : nom, plaque, places ; campus : nom ; passagers : nom, adresse, inscription seulement), du plus récent au plus ancien, et rend `tripsCsv` en pièce jointe : `Content-Type: text/csv; charset=utf-8`, `Content-Disposition: attachment; filename="em-drive-trajets-AAAA-MM-JJ.csv"` (jour de Paris), `Cache-Control: no-store`. Route à part plutôt qu'un paramètre de la liste : un fichier et non du JSON, ses propres bornes, sa garde dans la table. Aucune trace dans le journal (D96) |
| `/api/admin/audit` | GET | admin | journal paginé |
| `/api/admin/audit/export` | GET | admin | depuis le 2026-12-04 (demande 9) : le journal en CSV, au type d'entité de l'écran (`entityType`), écrit depuis minuit, heure de Paris, il y a un an ; même plafond (400 `EXPORT_TOO_LARGE`, « choisissez un type d'entité ») ; `auditCsv` en pièce jointe `em-drive-journal-AAAA-MM-JJ.csv`, mêmes en-têtes ; détails en français, **sans le commentaire d'une indisponibilité** (D67), que `logAudit` garde dans les détails |

Retirées à l'étape 2a : `/api/auth/check-admin` (route de débogage, D14), `/api/admin/admins`,
`/api/admin/admins/[id]`, `/api/admin/services`, `/api/admin/services/[id]` (tables supprimées, D10, D17).
Retirée le 2026-12-04 (étape 4 du chantier « améliorations et défauts », D92) : `/api/trips/next-departure`, le
prochain départ disponible de l'étape 3, que plus aucun écran n'affichait.

Actions serveur ([actions.ts](../../src/app/admin/settings/actions.ts)) : `getNeonMetrics()` (lit l'API Neon avec
`NEON_PROJET_ID` et `NEON_API_KEY` ; appelée au clic seulement depuis l'étape 3, D35 ; sans l'une des deux, rend
`{ configured: false }` et l'écran dit « non configurées », depuis l'étape 4 : la production n'a pas de clé Neon,
D49, et Next masque en production le message d'une erreur d'action) et `cleanupDatabase(cible,
statut)` (admin seulement) : suppression définitive des **trajets terminés depuis plus d'un mois** (fin = arrivée du
retour, sinon de l'aller ; jusqu'à l'étape 3, le filtre portait sur la date de création et visait des trajets
futurs réservés de longue date, cas limite 8), statut `ALL`, `CANCELLED` ou `SCHEDULED` vérifié, ou des journaux
créés depuis plus d'un mois.

Le type de retour de `requireAuthSession()` et `requireAdminSession()` est une union explicite (`{ error }` ou
`{ session }`) depuis l'étape 3 : « `"error" in auth` » l'affine, et les routes ne semblent plus pouvoir rendre
`undefined` (comportement inchangé). Une violation d'unicité Prisma (`P2002`, l'adaptateur Neon y convertit le
23505 de PostgreSQL) se reconnaît par `isUniqueConstraintError` ([prisma-errors.ts](../../src/lib/utils/prisma-errors.ts)).

### 4.1. Algorithmes métier

| Sujet | Fichier | Règle |
|---|---|---|
| Position d'un véhicule | `getVehiclePosition` ([vehicle-service.ts](../../src/lib/services/vehicle-service.ts)) | dérivée du dernier trajet non annulé terminé : `ONE_WAY` → destination ; `ROUND_TRIP` → origine ; `ROUND_TRIP_OTHER` → campus de retour ; sans trajet → campus par défaut ; lue dans la transaction de l'écriture, le trajet modifié exclu (D62). « Dernier » : depuis le 2026-12-04 (défaut 16, D91), **deux lectures**, le dernier aller simple fini (`estimatedArrivalTime ≤ instant`) et le dernier aller-retour fini (`estimatedReturnArrivalTime ≤ instant`), et le plus récent des deux l'emporte ; une seule requête triée par l'arrivée du retour faisait passer tout aller-retour avant un aller simple fini plus tard. Un trajet qui finit pile à l'instant compte. `getVehiclePositionAt` ajoute le nom du véhicule et du campus (route `…/position`) |
| Véhicule demandé | `orderVehicles` ([requested-vehicle.ts](../../src/components/trips/requested-vehicle.ts)), dans `wizardReducer` | côté écran seulement : le véhicule demandé par l'adresse passe en tête des résultats s'il y figure (la recherche ne rend que des véhicules libres) ; absent, rien n'est dit (D92). Le serveur ne reçoit pas le véhicule demandé ; `assertVehicleBookable` revérifie à l'écriture (D62) |
| Créneaux cliquables du calendrier | `canStartAt`, `weekDaySlots`, `isDayBookable` ([calendar-slots.ts](../../src/lib/utils/calendar-slots.ts)) | à l'heure du navigateur ; un départ à `s` se propose si `s > maintenant`, si aucun trajet n'a `départ ≤ s + battement` et `fin > s` (un trajet occupe `[départ, fin)` ; le nouveau au moins `[s, s + battement]`, sa fin n'étant pas connue au calendrier), et si aucune indisponibilité n'a `début ≤ s + battement` et (`fin` absente ou `> s`) ; demi-heures de 6 h à 22 h 30 en vue Semaine (`new Date(a, m, j, 0, minutes)` : juste à la nuit du changement d'heure) ; un jour est cliquable si une demi-heure de 0 h à 23 h 30 l'est. Plus large que la recherche (qui connaît la durée) : la recherche peut encore refuser (D87) |
| Indisponibilité | `findVehicleUnavailability` ([vehicle-service.ts](../../src/lib/services/vehicle-service.ts)) | seul lecteur des périodes pour une décision de réservation (D58) : période du véhicule avec `début < fin du créneau` et (`fin` absente ou `fin > début du créneau`) ; la période occupe `[début, fin)`, sans fin elle n'a pas de limite ; deux créneaux qui se touchent ne sont pas en conflit (piège 4) |
| Disponibilité | `getAvailableVehicles`, `findVehicleConflict` | tous les véhicules (un véhicule n'a plus de statut, D59, D72) ; aucune période d'indisponibilité sur `[départ, fin + buffer)`, positionné au campus de départ, sans trajet qui chevauche `[départ, fin + buffer)` |
| Statut d'un véhicule | `getAllVehiclesWithPositions` | une requête pour les périodes en cours (`début ≤ maintenant`, fin absente ou `> maintenant`) ; `maintenance` avant `car_booking` avant `in_trip` avant `available` (D69) ; ni commentaire ni auteur (D67) |
| Prochain trajet (accueil) | `getAllVehiclesWithPositions(callerSub)`, `summarizeNextTrip` ([vehicle-service.ts](../../src/lib/services/vehicle-service.ts)) | premier trajet `SCHEDULED` du véhicule au départ `> maintenant` (un trajet en cours ou annulé n'est jamais le prochain) ; campus d'origine, de destination et de retour lus par leur seul nom ; des passagers, seulement `userSub` et `addedBy`, pour compter et situer l'appelant, jamais rendus ; destination : le campus, sinon l'adresse « Autre » ; `returnTo` : le campus de départ (`ROUND_TRIP`), le campus de retour, sinon de départ (`ROUND_TRIP_OTHER`), comme `getVehiclePosition` ; fin : arrivée du retour, sinon de l'aller ; conducteur : son nom (`driverDisplayName`), jamais son adresse (D81) ; `returnTo` lu par `tripReturnPlace` depuis le 2026-12-04 (même règle, partagée avec la page Trajets) ; places : `places - 1 - passagers` ; `callerRole` : `driver`, `passenger` ou rien ; `canJoin` = `canJoinAsPassenger` (§2.4) **et** pas déjà passager. Ce n'est qu'une indication : l'inscription passe par la page du trajet puis `addPassenger`, qui revérifie tout (D79) |
| Covoiturages suggérés à la recherche | `getSuggestedTrips`, `carpoolWhere` ([vehicle-service.ts](../../src/lib/services/vehicle-service.ts)) | trajets que l'appelant (de la session) pourrait rejoindre : `SCHEDULED`, même campus de départ, même destination (le même campus, ou `destinationCampusId` nul et le même `destinationOtherLabel`, D84), départ `> maintenant`, pas conduits par lui (`driverSub` différent), où il n'est pas inscrit (`passengers: { none: { userSub } }`), puis au moins une place (`passagers < places - 1`), à deux heures près du départ demandé (défaut 2) ; sans destination, aucun. Décrits par `summarizeNextTrip`, comme l'encart de l'accueil, sans la liste des passagers. Le « prochain départ » (`getNextDeparture`, D83, D85) est retiré le 2026-12-04 (D92) |
| Jour d'un filtre de date | `parisDayRange` ([paris-day.ts](../../src/lib/utils/paris-day.ts)), `parseDepartureDay` ([trip-period.ts](../../src/lib/utils/trip-period.ts)) | côté serveur, `AAAA-MM-JJ` lu en `Europe/Paris` par `Intl` (aucune dépendance, quel que soit le fuseau du processus) : `[minuit, minuit suivant)`, 23 h au passage à l'heure d'été, 25 h à l'heure d'hiver ; forme fausse ou jour qui n'existe pas (30 février) : refus. Départ `≥ début` et `< fin`, combiné par `AND` (défauts 10 et 17, 2026-12-04) |
| Lieu du retour | `tripReturnPlace` ([trip-places.ts](../../src/lib/utils/trip-places.ts)) | une seule règle pour l'encart de l'accueil (`summarizeNextTrip`) et la carte de la page Trajets (défaut 8), celle de `getVehiclePosition` : aller simple, rien ; `ROUND_TRIP`, le campus de départ ; `ROUND_TRIP_OTHER`, le campus de retour, sinon de départ |
| Badge de temps d'une carte | `tripTimeBadge` ([trip-card.ts](../../src/lib/utils/trip-card.ts)) | à l'heure du navigateur, mêmes bornes que `getTripDisplayStatus` : « À venir » avant le départ, « En cours » de `départ` (compris) à la fin (arrivée du retour, sinon de l'aller ; exclue), « Passé » ensuite ; rien pour un trajet annulé (défaut 12d) |
| Liste de la page Trajets | `tripsPageKey`, `mergeTripPages` ([trip-list.ts](../../src/lib/utils/trip-list.ts)) | tranches de 20 (`page`, `limit`) ; plus de tranche quand la précédente avait `page ≥ totalPages` ; tranches mises bout à bout sans doublon d'identifiant ; total et « Afficher plus » lus dans la dernière tranche (défaut 7, D94) |
| Export CSV (demande 9) | `csvCell`, `toCsv` ([csv.ts](../../src/lib/utils/csv.ts)) ; `tripsCsv`, `auditCsv`, `describeAuditDetails`, `exportPeriodStart`, `exportFileName` ([admin-export.ts](../../src/lib/utils/admin-export.ts)) | depuis le 2026-12-04 (D95 à D98). **Cellule** : une valeur qui commence par `=`, `+`, `-`, `@`, une tabulation ou un retour chariot reçoit une apostrophe devant (formule neutralisée) ; puis, si elle contient `;`, `"` ou un retour à la ligne, elle se met entre guillemets, guillemets doublés. **Fichier** : BOM UTF-8, `;`, CRLF après chaque ligne. **Dates** : « 04/12/2026 07:00 », à l'heure de Paris par `Intl` (`formatParisDateTime`, [paris-day.ts](../../src/lib/utils/paris-day.ts)), jamais au fuseau du serveur. **Trajets** : départ, arrivée, départ et arrivée du retour, type (« Aller simple », « Aller-retour », « Aller-retour prolongé »), statut comme l'écran (« Planifié », « En cours », « Terminé », « Annulé », par `getTripDisplayStatus`), campus de départ, destination, retour à (`tripReturnPlace`), plaque, nom du véhicule, conducteur et son adresse, nombre de passagers, places (`seats - 1`), « Nom <adresse> (Inscrit) » pour chaque passager, identifiant ; pas le commentaire du trajet. **Journal** : date, adresse de l'utilisateur, action et type d'entité en français (`AUDIT_ACTION_LABELS`, toutes les valeurs d'`AuditAction`), identifiant, détails « Clé : valeur ; … » en français (dates de Paris, codes traduits, objets imbriqués entre parenthèses), rangés dans l'ordre de la table des libellés (`jsonb` rend les clés courtes d'abord), **jamais une clé `comment`**, à toute profondeur. **Période** : sans date, depuis minuit, heure de Paris, il y a un an jour pour jour (le 29 février devient le 1er mars) ; **plafond** 5 000 lignes (`EXPORT_MAX_ROWS`). **Nom** : `em-drive-trajets-AAAA-MM-JJ.csv`, `em-drive-journal-AAAA-MM-JJ.csv`, jour de Paris |
| Heures de la modale admin d'un trajet (défaut 13) | `adminDurationSource`, `adminTripEstimate` ([admin-trip-times.ts](../../src/lib/utils/admin-trip-times.ts)) | à l'heure du navigateur, depuis le 2026-12-04 (D97, règle de D86). **Source de la durée** : départ et destination du trajet (campus de départ et de destination identiques, ou la même adresse « Autre », dont la modale garde les coordonnées) avec une durée enregistrée lisible → les **durées enregistrées**, aller `arrivée − départ`, retour `arrivée du retour − départ du retour`, sinon celle de l'aller (D61), sans aucun appel ; sinon, l'itinéraire de la nouvelle paire, en attente tant que les campus ne sont pas chargés ; ou la cause : pas de campus de départ, même campus au départ et à l'arrivée, campus inconnu, « Autre » sans coordonnées. **Heures** : `estimateTrip` (arrivée = départ + durée, en temps écoulé ; durée du retour distincte par `returnDuration`) ; sans durée connue, aucune heure, `blocker` dit pourquoi et l'enregistrement ne part pas. Avant : itinéraire lu à chaque ouverture, et 1 h comptée en silence quand il échouait |
| Recherche de collègues (défaut 19) | `initialUserSearchField`, `typedUserSearchField`, `selectedUserSearchField`, `userSearchUrl`, `userSearchListCanOpen` ([user-search.ts](../../src/lib/utils/user-search.ts)), dans `UserSearchAutocomplete` | côté écran, depuis le 2026-12-04 (D99, D100). Le champ a son texte et son **texte tapé** : la valeur de départ et le « nom (adresse) » écrit après un choix (ou le champ vidé par `clearOnSelect`) n'ont pas de texte tapé ; une frappe rend le texte tapé égal au texte du champ, tel quel (sans `trim`, comme avant). La recherche part 300 ms après la dernière frappe (`USER_SEARCH_DEBOUNCE_MS`), l'attente suivant le texte tapé, si ce texte a deux caractères au moins (`USER_SEARCH_MIN_LENGTH`) : `/api/users/search?q=` puis le texte encodé ; sinon, aucun appel. La liste s'ouvre (au focus ou à la frappe) sur un texte tapé de deux caractères au moins, jamais sur un texte écrit par le composant (D100). Avant : le texte cherché suivait le texte du champ, d'où un appel à l'annuaire à chaque ouverture de la modale admin et après chaque choix |
| Fin d'un trajet | [dates.ts](../../src/lib/utils/dates.ts) | `estimatedReturnArrivalTime ?? estimatedArrivalTime` ; le buffer (`buffer_minutes`, 30 par défaut) s'ajoute pour les conflits |
| Statut d'affichage | `getTripDisplayStatus` | `cancelled`, `scheduled`, `in_progress`, `completed` dérivés du temps ; la base ne stocke que `SCHEDULED` et `CANCELLED` |
| Création | `createTrip` ([trip-service.ts](../../src/lib/services/trip-service.ts)) | transaction `Serializable` : passagers dans la limite des places, sans le conducteur ni doublon, conflit véhicule, véhicule réservable (`assertVehicleBookable`, D62 : indisponibilités sur `[départ, fin + buffer)`, puis campus), conflit conducteur, conflit de chaque passager ; audit hors transaction. Les identités viennent de la route, déjà lues dans l'annuaire (D24) |
| Modification admin | `updateTripInfo` | refuse un nouveau conducteur qui est passager du trajet ; transaction `Serializable` : conflit véhicule, véhicule réservable si le véhicule, le campus de départ ou le créneau (départ ou fin) d'un trajet prévu change (D62, indisponibilités comprises), conflit conducteur (trajet exclu) ; les passagers ne sont pas revérifiés ; un trajet passé se corrige ici (D63) |
| Changement d'horaire | `updateTripTimes` | nouveau départ et, pour un aller-retour, nouveau départ du retour (absent : décalé du même écart) ; arrivées = départs + durées de route du trajet (D61) ; refuse un trajet annulé, un trajet parti et un départ passé, pour tous (D63), et un retour qui part avant l'arrivée de l'aller ; transaction `Serializable` qui revérifie véhicule (conflit, maintenance, campus), conducteur et chaque passager sur le nouveau créneau, buffer compris, trajet exclu ; audit des anciens et nouveaux départs |
| Passagers | `addPassenger`, `removePassenger` | ajout : droit d'ajouter, `canJoinAsPassenger` et chevauchement du passager, lus et écrits dans une même transaction `Serializable` ; retrait : règles du §2.4 |
| Indisponibilités (écriture) | `createUnavailability`, `updateUnavailability`, `deleteUnavailability` ([unavailability-service.ts](../../src/lib/services/unavailability-service.ts)) | admin ; transaction `Serializable` (une réservation concurrente revérifie les périodes) : règles de la période (fin obligatoire pour Car Booking, après le début, sur la période fusionnée à la modification), puis **aucune autre période du véhicule ne la chevauche** (D70, 409 `UNAVAILABILITY_OVERLAP`, la période modifiée écartée), puis **aucun trajet réservé** (D60, 409 `UNAVAILABILITY_TRIPS_CONFLICT` avec la liste : trajet non annulé avec `départ < fin de période` et `fin + buffer > max(début, maintenant)` ; un trajet déjà fini n'est pas listé) ; le commentaire vide devient absent ; audit hors transaction, sur le véhicule |
| Chevauchement | `findVehicleConflict`, `findPersonConflict` | trajet non annulé avec `departureTime < fin` et arrivée (aller ou retour selon le type) `> début` ; un trajet peut être exclu |
| Itinéraire | [geo-service.ts](../../src/lib/services/geo-service.ts) | BAN pour les communes ; ORS pour durée et distance, à `<ORS_API_URL>/v2/directions/driving-car` (base par défaut `https://api.heigit.org/openrouteservice`, chemin compris ; clé dans l'en-tête `Authorization`, plus dans l'adresse : défaut 20, 2026-12-14, test `geo-service.test.ts`) ; repli Haversine × 1,3 à 70 km/h, minimum 10 min, sans clé, sur une erreur HTTP ou une panne réseau (l'ancienne adresse `api.openrouteservice.org`, retirée le 2026-11-24, répondait 410 : la durée venait toujours du repli). Côté écran (assistant de réservation, et modale admin d'un trajet depuis le défaut 13), une lecture par paire départ-destination, gardée en mémoire de la page ; un échec rejette avec le message du serveur et ne se garde pas ([route-duration.ts](../../src/lib/utils/route-duration.ts)), par le crochet `useRouteDuration` ([use-geo.ts](../../src/hooks/use-geo.ts), SWR sans relecture, `retry` pour « Réessayer le calcul ») ; arrivée = départ + durée, en temps écoulé (`estimateTrip`). L'ancien `getDirections` côté écran, qui rendait `null` sur un échec, est retiré |

Constantes : [src/lib/utils/constants.ts](../../src/lib/utils/constants.ts) (`MAX_PASSENGERS` 4, `TOTAL_SEATS` 5,
48 h, 30 min, polling 30 s). La capacité réelle d'un trajet est `vehicle.seats - 1`.

---

## 5. Tables

Schéma : [prisma/schema.prisma](../../prisma/schema.prisma). Quatre migrations. Deux appliquées au projet Neon
`em-drive` (alors nommé `resavroom`) le 2026-10-28 : `20260415124547_init` (étape 1, puis le seed) et
`20261028160000_portail_identity` (étape 2a, écrite à la main : table `people` et énumération `Role`, colonnes
`*_entra_id` renommées `*_sub` sans perte, `AuditAction` recréée, `admins` et `authorized_services` supprimées
avec l'accord du propriétaire, D17). Une troisième, `20261102160000_vehicle_unavailabilities` (étape 2 du chantier
« indisponibilités et corrections », écrite à la main, **additive**) : type `UnavailabilityReason`, table
`vehicle_unavailabilities`, trois valeurs d'`AuditAction`, et la reprise des véhicules en `MAINTENANCE` en périodes
ouvertes ; appliquée le 2026-11-02 à la branche `dev` puis à la branche `main` (accord du propriétaire,
partage de connexion). Une quatrième, `20261102180000_drop_vehicle_status` (étape 3 du même chantier, écrite à la
main, **destructive** : `ALTER TABLE "vehicles" DROP COLUMN "status"` puis `DROP TYPE "VehicleStatus"`, seule
exception accordée à la règle 8, D72), **appliquée le 2026-11-10** à la branche `dev` puis à la branche `main`
(accord du propriétaire, partage de connexion), après la mise en ligne du code dont le client ne sélectionne plus
`status` (mémo §4.1). Base et schéma vérifiés
identiques après chaque application (`prisma migrate diff --from-config-datasource` : « empty migration »).
Client généré dans `src/generated/prisma/` (versionné ; ne
pas éditer).

| Table (modèle) | Contenu | Relations et contraintes |
|---|---|---|
| `campuses` (Campus) | nom unique, latitude, longitude | référencé par véhicules et trajets (origine, destination, retour) |
| `vehicles` (Vehicle) | nom, plaque unique, places (5 par défaut, conducteur inclus), campus par défaut ; plus de statut : la disponibilité vient des périodes d'indisponibilité (D59). L'ancienne colonne `status` et le type `VehicleStatus` ne sont plus dans le schéma (D72) ; ils restent en base jusqu'à l'application de la migration `20261102180000_drop_vehicle_status` | N trajets, N périodes d'indisponibilité |
| `vehicle_unavailabilities` (VehicleUnavailability) | véhicule, `reason` (`UnavailabilityReason` : `CAR_BOOKING`, `MAINTENANCE`), `starts_at`, `ends_at` (facultative : sans fin, maintenance seulement), `comment`, `created_by_sub` et `created_by_email` (copies de l'admin, piège 6), `created_at`, `updated_at` | clé étrangère vers `vehicles` (sans suppression en cascade) ; index `(vehicle_id, starts_at)` ; occupe `[starts_at, ends_at)` ; commentaire et auteur lus des seuls admins (D67) ; sans effet sur la position du véhicule (D66) ; ne chevauche pas une autre période du même véhicule (D70, vérifié par le service, pas par la base) |
| `trips` (Trip) | véhicule, conducteur (`driverSub`, e-mail, nom copiés), `type` (`ONE_WAY`, `ROUND_TRIP`, `ROUND_TRIP_OTHER`), campus origine/destination/retour, destination « autre » (libellé, lat, lng), quatre horaires, commentaire, `status` | index `(vehicleId, status, departureTime)` et `(driverSub, status)` |
| `passengers` (Passenger) | `userSub`, e-mail, nom, `addedBy` `DRIVER`/`SELF` | unique `(tripId, userSub)` ; suppression en cascade avec le trajet |
| `people` (Person) | `sub` du portail (unique, facultatif pour l'étape « par l'adresse »), `email` (unique), `name`, `role` (`Role` : `USER`, `ADMIN`), `last_login_at` | écrite par le rapprochement à chaque connexion (§2.1) ; lue par `isAdmin` ; pas de clé étrangère depuis les autres tables (copies, piège 6) |
| `app_settings` (AppSetting) | clé/valeur ; clé connue : `buffer_minutes` | |
| `audit_logs` (AuditLog) | `userSub`, e-mail, `action` (15 valeurs, dont `SIGNIN_REFUSED` et `VEHICLE_UNAVAILABILITY_CREATED` / `_UPDATED` / `_DELETED`, qui portent l'identifiant de la période dans `details`), type (`trip`, `vehicle`, `setting`, `person`) et id d'entité, `details` JSON | index `(entityType, entityId)` et `createdAt` |

Données de départ : [prisma/seed.ts](../../prisma/seed.ts) (3 campus, 3 véhicules, `buffer_minutes = 30`) ; plus
d'administrateur de départ (D21) : le premier administrateur est la personne qui reçoit `ADMIN` du portail.

---

## 6. Styles

- Jetons de conception (couleurs, rayons, ombres, verre dépoli, transitions) : `:root` de
  [src/app/globals.css](../../src/app/globals.css). Ajoutés à l'étape 3, parce que des composants les employaient
  sans qu'ils existent : `--color-surface-hover`, `--color-bg-secondary`, `--color-text-muted`, `--color-primary-dark`.
- **Utilitaires** (D36) : le projet n'a pas Tailwind, mais les composants emploient des classes de son style.
  Jusqu'à l'étape 3, aucune n'était définie (sans effet). La section « UTILITAIRES » de `globals.css` définit
  celles qui sont employées (`flex`, `gap-4`, `mb-6`, `text-2xl`, `font-bold`, `text-muted`, `grid-2`, `w-full`,
  `hover-lift`…), aux valeurs de Tailwind et avec les jetons. **N'en ajouter qu'à l'usage** ; pas de classe à valeur
  arbitraire (`bg-[…]`) : un style en ligne. Animations communes (`spin`, `pulse`, `.icon-spin`, `.spinner`) au même
  endroit.
- Feuilles par domaine, importées par le code qui les utilise : `components/ui/ui.css` (dont les états
  `.state-panel` et le squelette `.skeleton`), `components/layout/layout.css`, `components/dashboard/dashboard.css`
  (dont l'encart du prochain trajet, depuis le 2026-12-03 : `.vc-next-trip`, lien `.vc-next-trip-link` avec survol et
  contour au focus, lignes `.vc-next-trip-leg`, `.vc-next-trip-meta`, appels `.vc-next-trip-cta` et `.vc-next-trip-more`),
  `components/trips/trips.css` (dont le détail d'un trajet ; depuis le 2026-12-04, l'encart du véhicule demandé
  `.requested-vehicle-intro` et la carte mise en avant `.vehicle-result-card.requested` avec son libellé
  `.vehicle-result-requested` ; `.next-departure` retiré avec le prochain départ, D92), `components/vehicles/vehicles.css` (trajets cliquables du
  calendrier : `.calendar-trip`, `.calendar-trip-chip`, `.calendar-more`, survol et contour au focus, depuis le
  2026-12-03 ; créneaux libres depuis le 2026-12-04 : `.calendar-slot` et son indication `.calendar-slot-hint` en vue
  Semaine, `.calendar-day-book` en vue Mois, lien qui couvre la case sous `.calendar-day-content`, laquelle laisse
  passer les clics sauf sur les trajets et « +n autres »). Une page qui emploie les classes d'un domaine importe sa feuille (`/trips/new` ne l'importait pas).
- **Points de rupture** (étape 3) : 480 px (marges de `.app-container`), 640 px (`.grid-2` passe à deux colonnes ;
  détail d'un trajet resserré), 768 px (menu latéral de l'administration), 1023 px (menu mobile de la barre),
  1024 px (`.grid-3`, `.grid-4`). Les grilles de cartes utilisent `minmax(min(320px, 100%), 1fr)`. Vérifié sans
  défilement horizontal à 375, 768 et 1280 px (essai de fin d'étape 3).
- La barre du haut (`.navbar`, `components/layout/layout.css`) a un fond plein (`--color-surface`) depuis le
  2026-11-02 ; elle était translucide et floutée (`--glass-bg`, qui reste employé ailleurs).
- `.admin-container` élargit l'administration au-delà des 1200 px de l'application, centré, sans dépasser la
  fenêtre (`min(1600px, 100vw - 3rem)` : sous Windows, `100vw` compte la barre de défilement) et sans `transform`
  (il casserait les modales en `position: fixed`).
- Beaucoup de styles sont aussi écrits en `style={{…}}` dans les composants. Police : Inter
  (`next/font/google`). Interface en français, vouvoiement.

---

## 7. Tests

**Vitest** ([vitest.config.ts](../../vitest.config.ts), `npm test`), installé à l'étape 1 (D2). Les tests ne
touchent ni le réseau ni une base : `@/lib/prisma` est remplacé par un client simulé
([tests/helpers/prisma-mock.ts](../../tests/helpers/prisma-mock.ts)), et le portail par une imitation de son
annuaire qui suit le contrat §7 ([tests/helpers/portail-fake.ts](../../tests/helpers/portail-fake.ts) : `fetch`
simulé, découverte, jeton `client_credentials` vérifié en `client_secret_basic`, annuaire filtré sur le nom ou
l'adresse, pannes réglables). `server-only` est remplacé par le module vide de Next (alias de
`vitest.config.ts`, D28). Limite assumée : les requêtes SQL de chevauchement ne sont pas exécutées. Pour les
bornes des périodes, [where-matcher.ts](../../tests/helpers/where-matcher.ts) rejoue la clause `where` reçue par
le client simulé sur des lignes en mémoire, avec de vraies dates (égalité, `null`, `lt`, `lte`, `gt`, `gte`, `not`,
`in`, `OR`, `AND`, et `some`, `none`, `every` sur une relation à plusieurs comme `passengers`, depuis le 2026-12-03) :
les créneaux qui se touchent et les périodes sans fin se vérifient ainsi, sans base ; `findManyOrderedIn` applique
aussi `orderBy` et `take`, pour un service qui prend le premier d'une liste triée, et `findFirstOrderedIn` fait de même
pour `findFirst` ; depuis le 2026-12-04 (défaut 16), le tri suit PostgreSQL, `{ sort, nulls }` compris (sans `nulls` :
`null` en dernier en ordre croissant, en premier en ordre décroissant).

| Fichier | Ce qu'il vérifie |
|---|---|
| [access-policy.test.ts](../../tests/access-policy.test.ts) | chaque méthode de chaque route API appelle la garde de la table (§4) ; aucune route oubliée |
| [auth.test.ts](../../tests/auth.test.ts) | connexion par le portail (§2.1), en appelant directement les rappels d'`authOptions` : réglages du fournisseur (découverte, PKCE, `state`, `nonce`, `client_secret_basic`, scopes), `profile()`, rapprochement par `sub` / adresse / création, refus consignés, rôle recopié, rôle inconnu refusé, 8 h fixes même relue (`vi.setSystemTime`), session sans `id_token`, cookies renommés (`__Secure-` en https), `isAdmin` et garde administrateur qui suivent la base |
| [logout.test.ts](../../tests/logout.test.ts) | `POST /api/auth/logout` avec `fetch` simulé : adresse de fin de session et ses trois paramètres, cookies effacés (morceaux compris), repli sur `/login` sans session, portail muet ou adresse hors de l'émetteur |
| [portail-directory.test.ts](../../tests/portail-directory.test.ts) | annuaire (§2.1 bis), contre le portail imité, l'heure simulée (`vi.setSystemTime`) : jeton sur le `token_endpoint` de la découverte, corps et en-tête Basic exacts (secret fictif avec un deux-points et l'exemple de la RFC 6749, annexe B), gardé jusqu'à son terme moins la marge puis renouvelé, demande partagée, aucun appel sous deux caractères, délai sur chaque appel, secret jamais envoyé hors de l'émetteur ; fermé, 401 puis un seul nouvel essai, deux 401, 429, panne, 500, réponse illisible ; forme `{ sub, name, email }` ; rien de secret ni de personnel dans la console ; `resolveChosenPerson` (D24) |
| [directory-routes.test.ts](../../tests/directory-routes.test.ts) | route par route, Prisma simulé et portail imité : `/api/users/search` (401, moins de deux caractères, forme, 503, 429) ; écart 5 (conducteur choisi par un admin à la création et en modification, passager ajouté par le conducteur : nom et adresse de l'annuaire, inconnu refusé, conducteur inchangé sans appel) ; cas limite 11 (passagers par `sub` et adresse, absent de l'annuaire, égal au conducteur, doublon, annuaire fermé) |
| [permission-checker.test.ts](../../tests/permission-checker.test.ts) | les quatre règles du §2.4, dont le trajet parti refusé à tous (D63) |
| [conflicts.test.ts](../../tests/conflicts.test.ts) | forme des requêtes de chevauchement, exclusion d'un trajet |
| [trip-service.test.ts](../../tests/trip-service.test.ts) | cas limites 1, 2, 3 et 9 ; capacité à la création ; passager en double (cas limite 11) ; nouveau conducteur déjà passager ; `updateTripTimes` (départ et retour séparés, durées gardées, retour avant l'arrivée, aller simple, départ passé, trajet parti ou annulé, D61, D63) ; véhicule réservable à la création, au changement d'horaire et en modification admin (maintenance, autre campus, trajet modifié exclu des deux lectures de position depuis le défaut 16, D62 ; cas limite 14) |
| [trip-times-route.test.ts](../../tests/trip-times-route.test.ts) | `PATCH /api/trips/[id]` : départ et retour transmis au service (D61), 403 pour un trajet parti même admin (D63), 409 `VEHICLE_UNAVAILABLE` (D62) |
| [vehicle-unavailability.test.ts](../../tests/vehicle-unavailability.test.ts) | le contrôle commun des périodes (D58, D59) : `findVehicleUnavailability` rejoué sur de vraies dates (créneaux qui se touchent, une milliseconde de recouvrement, période sans fin, autre véhicule) ; `assertVehicleBookable` (motif du refus, tout le créneau) ; création, changement d'horaire et modification admin d'un trajet (buffer compris, aller-retour, arrivée seule qui change) ; `getAvailableVehicles` ; statut du tableau de bord (maintenance avant Car Booking, période à venir ou finie, sans commentaire, position inchangée, D66, D67, D69 ; le service prend l'appelant depuis l'étape 2 du chantier « améliorations et défauts ») |
| [unavailability-service.test.ts](../../tests/unavailability-service.test.ts) | création, modification (D68), retrait, liste des périodes ; règles de fin (Car Booking, après le début, sur la période fusionnée) ; 409 avec la liste des trajets (buffer, aller-retour, annulé, autre véhicule, trajet fini ou en cours, D60) ; 409 de chevauchement entre périodes (motifs croisés, période sans fin, la période modifiée écartée, D70) ; transaction `Serializable` ; audit ; 404 |
| [unavailability-routes.test.ts](../../tests/unavailability-routes.test.ts) | les quatre routes admin : 401, 403 (rôle relu), 400 par corps invalide (onze cas), 201, 404, 409 (corps avec `conflictingTrips` / `overlappingPeriods`, sans commentaire), audit ; `GET /api/vehicles/[id]` (commentaire et auteur pour un admin seulement, D67) ; `status` refusé par les routes véhicule (D59, D73) |
| [vehicle-status-removed.test.ts](../../tests/vehicle-status-removed.test.ts) | retrait de `vehicles.status` (D72) : ni colonne ni type dans le schéma et le client généré, `AuditAction` qui garde `VEHICLE_MAINTENANCE_ON` / `_OFF` ; la migration `drop_vehicle_status` existe, vient en dernier et ne contient que les deux `DROP` ; `getAllVehiclesWithPositions`, `GET /api/vehicles` et `GET /api/vehicles/[id]` ne renvoient aucun `status` (le mock rend les colonnes du client généré, comme Prisma) |
| [unavailability-layout.test.ts](../../tests/unavailability-layout.test.ts) | bandeau continu du calendrier (D71) : colonnes, débordements, période sans fin, fin exclue, voies d'empilement |
| [unavailability-display.test.ts](../../tests/unavailability-display.test.ts) | libellés des motifs, `formatPeriod`, conversion de l'heure locale (piège 3) |
| [wizard-state.test.ts](../../tests/wizard-state.test.ts) | assistant de réservation : résultats effacés au changement du formulaire, véhicule hors de la recherche en cours refusé, « Retour » qui garde la recherche, véhicule refusé par le serveur (cas limite 14) ; le véhicule demandé en tête des résultats, et choisi seulement s'il y figure (défaut 5) |
| [booking-prefill.test.ts](../../tests/booking-prefill.test.ts) | la réservation préremplie (demande 7, défaut 5, piège 6 du plan) : `parseBookingPrefill` (véhicule, campus, date, heure ; identifiant mal formé, date fausse ou passée, heure sans date, hors format, passée aujourd'hui ou sautée par le passage à l'heure d'été ignorés ; minuit, été) ; `positionInstant` (heure, début du jour, maintenant) ; `buildBookingHref` ; `initialCampusChoice` ; vert aussi en UTC et à New York |
| [calendar-slots.test.ts](../../tests/calendar-slots.test.ts) | créneaux cliquables du calendrier (D87) : `canStartAt` (passé ou pile maintenant, pendant un trajet, pile à sa fin libre, battement avant un trajet, indisponibilité qui couvre l'instant ou commence dans le battement, à sa fin, sans fin) ; `weekDaySlots` (34 demi-heures de 6 h à 22 h 30, le 17 décembre de la 308, aujourd'hui, passage de minuit, passage à l'heure d'été) ; `isDayBookable` (jour passé, aujourd'hui, aller-retour sur trois jours, indisponibilité de plusieurs jours ou sans fin) ; `toVehicleSchedule` ; vert aussi en UTC et à New York |
| [vehicle-position.test.ts](../../tests/vehicle-position.test.ts) | `getVehiclePositionAt` (dernier trajet fini, trajet en cours, fin pile à l'heure, rattachement, véhicule inconnu sans lecture) ; défaut 16, filtres et tris rejoués : un aller simple fini après un aller-retour l'emporte, et l'inverse, le trajet modifié écarté des deux lectures, revérification à l'écriture qui suit (D62) ; `GET /api/vehicles/[id]/position` (200, maintenant, trois 400 sans lecture, 404, 401 sans lecture) ; `bufferMinutes` de `GET /api/vehicles/[id]` |
| [requested-vehicle.test.ts](../../tests/requested-vehicle.test.ts) | défaut 5 (D92) : `orderVehicles` (le demandé en tête, ordre inchangé sans demande ou s'il est absent des résultats) ; `requestedVehicleIntro` (le nom et la plaque, rien de plus) |
| [user-search.test.ts](../../tests/user-search.test.ts) | défaut 19 (D99, D100) : aucune recherche pour la valeur de départ, ni pour le « nom (adresse) » écrit après un choix, ni pour le champ vidé par `clearOnSelect` ; une frappe de deux caractères cherche, texte encodé dans `q` ; sous deux caractères, rien ; une frappe dans la valeur de départ la fait chercher telle qu'elle est ; bornes de 2 caractères et 300 ms ; liste fermée au clic sur un texte écrit par le composant, ouverte dès deux caractères tapés. Vu d'abord en échec contre la règle d'avant extraite telle quelle |
| [address-autocomplete.test.ts](../../tests/address-autocomplete.test.ts) | défaut 14 (D89) : `autocompleteQuery` (moins de trois caractères, espaces en trop) ; `autocompleteReducer` : une réponse tardive n'écrase pas la plus récente, une recherche identique ne repart pas, un échec ne vaut que pour la dernière recherche ; délai de 300 ms |
| [trip-estimate.test.ts](../../tests/trip-estimate.test.ts) | l'heure estimée de l'étape Recherche (demande 5, D82) : arrivée = départ + durée à l'heure locale, recalculée à chaque changement d'heure, en temps écoulé la nuit du changement d'heure, jour redit s'il change, été ; retour sur la même durée, autre jour, lendemain ; retour avant ou pile à l'arrivée refusé avant le clic, une minute après accepté ; champs manquants ; durée inconnue (429, 502, pas de réponse), en cours, sans destination, nulle ou illisible : aucune heure, et la cause dite (défaut 3) ; `formatDuration`, `arrivalLine` (récapitulatif) ; `todayLocalDate` à 0 h 30 et 23 h 30, hiver et été (défaut 11) ; vert aussi en UTC et à New York |
| [route-duration.test.ts](../../tests/route-duration.test.ts) | la durée, une lecture par paire départ-destination (piège 4) : même paire, demandes simultanées, autre paire, échec non gardé puis nouvel essai ; `fetchRouteMinutes` : coordonnées envoyées, message du serveur sur un 429 ou un 502, coupure du réseau, durée absente ou illisible rejetée (défaut 3) |
| [trip-request.test.ts](../../tests/trip-request.test.ts) | ce que l'assistant envoie : corps de `POST /api/trips` rejoué contre `createTripSchema` après JSON (adresse « Autre » en `ROUND_TRIP_OTHER` avec libellé, coordonnées et campus de retour, défaut 1 ; aller-retour et aller simple vers un campus ; sub et adresse seulement, D24) ; paramètres de la recherche (campus de destination ou adresse « Autre », retour, jamais l'identité de l'appelant, défaut 2) ; `fetchAvailability` rend le message du serveur et celui d'une coupure (défaut 4) |
| [carpool-suggestions.test.ts](../../tests/carpool-suggestions.test.ts) | `getSuggestedTrips` (défaut 2), filtre rejoué par `where-matcher` : destination choisie (campus ou adresse « Autre »), rien sans destination, trajet déjà parti dans la fenêtre, conduit par l'appelant, où il est inscrit, complet, annulé, autre campus, hors de la fenêtre écartés ; forme de l'encart, sans passagers ; route `GET /api/vehicles/availability` (appelant de la session même avec un paramètre, adresse « Autre », 401). Les tests du prochain départ (`getNextDeparture`, sa route) sont partis avec lui (D92) |
| [request-schemas.test.ts](../../tests/request-schemas.test.ts) | schémas zod sur les corps réellement envoyés par l'interface ; cas limite 11 (`sub` exigé, nom plus lu) |
| [routes-validation.test.ts](../../tests/routes-validation.test.ts) | un corps invalide donne 400, jamais 500, sur cinq routes d'écriture |
| [proxy.test.ts](../../tests/proxy.test.ts) | emplacement, export et matcher de `src/proxy.ts` ; lecture du cookie `resavroom.session-token` (pas celui par défaut) ; redirection 8 h après la connexion, même si le jeton a été relu |
| [vehicle-routes.test.ts](../../tests/vehicle-routes.test.ts) | cas limite 10 (D34) : plaque déjà prise en création et en modification → 409 `LICENSE_PLATE_TAKEN`, sans audit ; une autre erreur reste 500 |
| [database-cleanup.test.ts](../../tests/database-cleanup.test.ts) | cas limite 8 : `cleanupDatabase` évalue son filtre sur des trajets types (futur réservé de longue date jamais visé, aller-retour jugé sur le retour, statut), statut ou cible inconnus refusés, garde admin, journaux |
| [trips-list.test.ts](../../tests/trips-list.test.ts) | `GET /api/trips?mine=true` : filtre conducteur ou passager avant la limite, identité de la session et jamais de la requête ; sans `mine`, liste inchangée ; 401. `from` et `to` (défaut 6), filtre rejoué par `where-matcher` sur de vraies dates : trajet en cours au début, passé, en cours maintenant, retour d'un aller-retour dans la période gardés ; trajet fini pile au début, parti pile à la fin, annulé, autre véhicule écartés ; total sur le même filtre ; combiné avec `mine` ; cinq périodes invalides → 400 sans lecture. `status=unfinished` (défaut 9), rejoué par `where-matcher` : trajet en cours et aller-retour sur son retour gardés, trajet fini, fini pile maintenant, aller-retour fini et annulé écartés ; la requête du tableau de bord (`MY_TRIPS_KEY`) le demande avec `mine` et 5 ; combiné avec une période ; `status=upcoming` garde son sens (départ à venir) |
| [vehicle-next-trip.test.ts](../../tests/vehicle-next-trip.test.ts) | l'encart bleu côté serveur (demande 4, D79, D81) : `nextTrip` d'un aller simple, d'un aller-retour, d'une destination « Autre » avec ou sans campus de retour, d'une adresse « Autre » sans campus (défaut 1) ; nom du conducteur sans son adresse ; places restantes ; aucun prochain trajet ; trajet en cours ou annulé jamais choisi ; `canJoin` refusé pour un trajet complet, au conducteur, à un passager déjà inscrit ; passagers demandés sans nom ni adresse, jamais rendus ; `GET /api/vehicles` : appelant lu dans la session, rien des passagers dans la réponse, dates en ISO |
| [next-trip-display.test.ts](../../tests/next-trip-display.test.ts) | `describeNextTrip`, `showJoinButton`, `nextTripLinkLabel`, `bookButtonLabel` ([next-trip.ts](../../src/lib/utils/next-trip.ts)) à l'heure locale (D81) : aller simple sur une ligne ; aller-retour en deux lignes, l'aller jusqu'à son arrivée puis le retour, chacun avec son jour (le cas relevé par le propriétaire) ; destination « Autre » ; retour un autre jour ; passage de minuit ; minuit et juillet ; espaces insécables et flèche liée à l'heure d'arrivée ; aller-retour sans heure de retour ; texte pour lecteur d'écran ; conducteur ou « vous », places, place de l'appelant ; « Devenir passager » ou « Voir le trajet » (serveur, départ) ; « Réserver un autre trajet » seulement avec l'encart (D80) ; vert aussi en UTC et à New York |
| [admin-trips-list.test.ts](../../tests/admin-trips-list.test.ts) | `GET /api/admin/trips` : filtre par véhicule (liste et total), « Non annulés » qui garde à venir, en cours et terminés (défaut 12c), passagers rendus en entier, 403 pour un non-admin |
| [admin-export.test.ts](../../tests/admin-export.test.ts) | l'export, fonctions pures (demande 9, D95 à D98) : `csvCell` (accents ; vide ; formules neutralisées pour `=`, `+`, `-`, `@`, tabulation, retour chariot ; formule qui contient `;` ; `;`, guillemet, retours à la ligne ; virgule seule) ; `toCsv` (BOM, `;`, CRLF, en-tête seul) ; heure de Paris (hiver, été, autour de minuit, changement d'année, passages à l'heure d'été et d'hiver) ; nom du fichier et début de la période au jour de Paris (29 février) ; plafond ; `tripsCsv` (en-tête, aller simple, aller-retour qui passe minuit, adresse « Autre », quatre statuts, passagers, formule neutralisée, aucun code brut) ; `AUDIT_ACTION_LABELS` pour toutes les valeurs d'`AuditAction` ; `describeAuditDetails` (chaque forme de détails écrite par `logAudit`, ordre lisible quel que soit l'ordre de `jsonb`, jamais le commentaire, avant et après compris) ; `auditCsv` ; vert aussi en UTC et à New York |
| [export-routes.test.ts](../../tests/export-routes.test.ts) | `GET /api/admin/trips/export` et `GET /api/admin/audit/export` : 401 et 403 sans lecture ; en-têtes (type, pièce jointe au jour de Paris, même à 0 h 30, `no-store`) ; BOM lu en octets ; passagers par nom, adresse et inscription seulement, commentaire du trajet absent ; même filtre pour le compte et la lecture, pagination de l'écran ignorée ; filtres et période rejoués par `where-matcher` sur de vraies dates (12 mois au jour de Paris, trajets à venir, statut, véhicule, date, date ancienne, combinés) ; trois dates illisibles → 400 sans lecture ; plus de 5 000 lignes → 400 `EXPORT_TOO_LARGE` sans lecture, 5 000 pile acceptées ; journal : type d'entité et 12 mois, commentaire jamais exporté |
| [export-download.test.ts](../../tests/export-download.test.ts) | le bouton « Exporter » côté écran : adresses aux filtres de l'écran sans pagination ; nom du fichier lu dans `Content-Disposition` (nom suspect refusé) ; `fetchExport` (fichier et nom ; refus du serveur avec son message et son code ; corps illisible ; réseau coupé) |
| [admin-trip-times.test.ts](../../tests/admin-trip-times.test.ts) | défaut 13 (D97) : `adminDurationSource` (durées enregistrées à l'ouverture, même sans les campus ; aller simple ; adresse « Autre » inchangée ; autre destination ou autre départ : l'itinéraire de la nouvelle paire ; retour aux lieux du trajet ; durée enregistrée illisible ; en attente ; « Autre » sans coordonnées ; même campus ; pas de départ) ; `adminTripEstimate` (heure qui suit le départ saisi sans appel ; retour sur sa propre durée, D61 ; texte de la réservation ; itinéraire lu ; échec 429, en cours, en attente, sans coordonnées : aucune heure, la cause, bloqué ; retour avant l'arrivée ; aller simple). Vu d'abord en échec contre le calcul extrait tel quel (`|| 60`) ; vert aussi en UTC et à New York |
| [trip-day-filter.test.ts](../../tests/trip-day-filter.test.ts) | défaut 10 (et 17) : `parisDayRange` (hiver, été, journées de 23 h et 25 h, changement d'année ; sept formes refusées) ; sur `GET /api/trips` et `GET /api/admin/trips`, filtre rejoué par `where-matcher` : minuit pile et 0 h 30 de Paris gardés, 23 h 30 de la veille et minuit du lendemain écartés, 1 h 30 de Paris un 14 juillet ; total sur le même filtre ; trois dates illisibles → 400 sans lecture ; date vide sans filtre ; « À venir » et « Passés » combinés avec la date. Vu en échec avec `TZ=UTC` contre l'ancien code (au fuseau du poste, l'ancien filtre donnait le bon jour) ; vert en UTC, à New York et à Paris |
| [trip-card.test.ts](../../tests/trip-card.test.ts) | la carte de la page Trajets, à l'heure locale : `tripTimeBadge` (défaut 12d : avant, pile au départ, pendant, à l'arrivée ; aller-retour jusqu'à l'arrivée du retour ; annulé) ; `describeTripCard` (aller simple, aller-retour, adresse « Autre », destination inconnue, arrivée après minuit, retour un autre jour, retour qui finit après minuit, été, sans heures de retour, espaces insécables ; défaut 8 : sans `returnCampus`, le campus de départ) ; `tripReturnPlace` ; vert aussi en UTC et à New York |
| [trips-page.test.ts](../../tests/trips-page.test.ts) | la liste de la page Trajets (défaut 7, D94 ; demande 8, D93) : `tripsPageKey` (filtres vides absents, véhicule, tranche suivante, fin) ; `mergeTripPages` (rien, une tranche sur deux, toutes, doublon d'une tranche à l'autre, total de la dernière lecture) ; `tripCountLabel` ; `vehicleFilterOptions` ; contre la route : la deuxième tranche saute 20 trajets et rend le total, le véhicule filtre la liste et le total, `returnCampus` inclus (défaut 8) |
| [vehicle-calendar.test.ts](../../tests/vehicle-calendar.test.ts) | règles du calendrier ([calendar.ts](../../src/lib/utils/calendar.ts)) à l'heure locale : période chargée en vue Semaine et Mois (minuit, passage à l'heure d'été) ; jours d'un trajet (passage de minuit, fin pile à minuit) ; place d'un trajet dans la grille de 6 h à 23 h (défaut 12a : coupé en haut ou en bas avec l'heure réelle, tout entier hors de la grille, plusieurs jours, hauteur minimale, autre jour) ; vert aussi en UTC et à New York |
| [fleet-stats.test.ts](../../tests/fleet-stats.test.ts) | chiffres de l'accueil (demande 1, défaut 12b) : chaque véhicule compte une fois, maintenance et Car Booking regroupées, flotte vide |
| [fetch-json.test.ts](../../tests/fetch-json.test.ts) | lecteur des écrans : réponse d'erreur → `FetchError` (message, statut, code), corps illisible, réseau coupé (message en français) |
| [security-headers.test.ts](../../tests/security-headers.test.ts) | D43 : une règle d'en-têtes pour toutes les routes ; nosniff, Referrer-Policy, `X-Frame-Options`, Permissions-Policy, HSTS d'un an au moins, pas de `X-Powered-By` ; CSP directive par directive, aucune source extérieure ni joker, `unsafe-eval` en développement seulement, `form-action` limité à l'application et à l'origine du portail (l'application seule sans émetteur) |
| [rate-limit.test.ts](../../tests/rate-limit.test.ts) | D44 : sur les trois routes à quota, la limite passe, la suivante reçoit 429 `RATE_LIMITED` avec `Retry-After`, sans appel au service ni donnée de la personne ; fenêtre d'une minute ; compteurs par personne et par route ; sans session, recherche trop courte ou coordonnées invalides : rien n'est compté |
| [deployment-config.test.ts](../../tests/deployment-config.test.ts) | D46 : `vercel.json` fixe `fra1` et ne porte aucune variable ; D42 : workflow de CI (push de `dev-claude` et `main`, tests, lint, build puis `tsc`, aucun secret, `DATABASE_URL` factice, droits en lecture) ; chaque variable de `.env.example` est lue par le code (D6) |
| [neon-metrics.test.ts](../../tests/neon-metrics.test.ts) | D49 : sans `NEON_PROJET_ID` ou `NEON_API_KEY`, `getNeonMetrics` rend « non configuré » sans appel à l'API Neon ; garde admin conservée |

L'ancien script `tests/admin_delegation.ts`, qui vidait les trajets de la base réelle, a été retiré (piège 1).

| Commande | Rôle | Résultat relevé le 2026-12-15 (défaut 20, après le chantier « améliorations et défauts ») |
|---|---|---|
| `npm test` | Vitest | 50 fichiers, 865 tests, tous verts (les 845 de l'étape 6 aussi avec `TZ=UTC` et `TZ=America/New_York` ; les 12 de l'étape 7 et les 8 du défaut 20 n'ont pas de date) |
| `npx tsc --noEmit` | types | 0 erreur |
| `npm run lint` | ESLint | 0 problème, sans aucun `eslint-disable` hors `src/generated/` (D5) ; 0 aussi avec `--no-inline-config --ignore-pattern "src/generated/**"` (sans ce motif, `--no-inline-config` ne signale que le client généré, dont les commentaires de désactivation sont les siens) |
| `npm run build` | compilation de production | sans erreur ; lancé avec une `DATABASE_URL` factice dans son seul processus (D30) ; seules des pages client sans lecture de la base sont pré-rendues, toutes les routes `/admin` et `/api` sont dynamiques |

---

## 8. Sécurité

**Protégé** : connexion par le portail seulement, selon le contrat portail v1 (§2.1 : PKCE, `state`, `nonce`,
client confidentiel, session de 8 h fixes, cookies propres, rapprochement par `sub` avec refus consigné d'une
adresse réattribuée, rôle relu en base) ; redirection des pages sans session (§2.3) ; gardes API et pages admin
(§2.3), table vérifiée par test ; règles de passagers appliquées à l'écriture (§2.4) ; transactions
`Serializable` pour la création, le changement d'horaire, la modification admin d'un trajet et l'ajout d'un
passager, qui revérifient aussi que le véhicule est réservable (périodes d'indisponibilité, campus de départ, D62) ; indisponibilités déclarées, modifiées et retirées par un admin seulement, en transaction `Serializable`, sans trajet réservé ni chevauchement, avec audit, commentaire et auteur réservés aux admins (D60, D67, D70) ;
corps des routes d'écriture validés (§4) ; audit des actions sensibles (l'écriture de l'audit ne bloque jamais
l'opération) ; annuaire du portail (§2.1 bis) : secret du client dans un module `server-only`, envoyé au seul
`token_endpoint` de l'origine de l'émetteur, jeton en mémoire du serveur, aucun jeton ni nom ni adresse dans les
journaux ; l'identité d'une autre personne vient de l'annuaire, jamais du corps de la requête (D24) ; en-têtes de
sécurité et CSP (§8.1, D43) ; limitation de débit des routes qui appellent un service extérieur (§8.1, D44) ;
**exports CSV** (depuis le 2026-12-04, demande 9, cas limite 17) : admin seulement (rôle relu en base), formules
neutralisées, 5 000 lignes et 12 mois au plus, pièce jointe jamais mise en cache (`Cache-Control: no-store`), rien de
plus que les écrans d'administration et jamais le commentaire d'une indisponibilité ; aucune trace dans le journal
(D96).

### 8.1. En-têtes, CSP et limitation de débit (étape 4)

**En-têtes** ([next.config.ts](../../next.config.ts), `headers()`, source `/:path*` : toutes les routes, pages et
API) : `Content-Security-Policy` ci-dessous ; `X-Content-Type-Options: nosniff` ;
`Referrer-Policy: strict-origin-when-cross-origin` ; `X-Frame-Options: SAMEORIGIN` ;
`Permissions-Policy: camera=(), microphone=(), geolocation=(), browsing-topics=()` ;
`Strict-Transport-Security: max-age=63072000; includeSubDomains` ; `poweredByHeader: false` (pas de `X-Powered-By`).

**CSP sans nonce** (D43 : un nonce rendrait toutes les pages dynamiques) : `default-src 'self'` ;
`script-src 'self' 'unsafe-inline'` (Next écrit des scripts en ligne ; `'unsafe-eval'` en développement seulement,
pour React) ; `style-src 'self' 'unsafe-inline'` (styles en ligne des composants) ; `img-src 'self' data: blob:` ;
`font-src 'self'` (Inter est servie par l'application, `next/font`) ; `connect-src 'self'` (les écrans n'appellent
que `/api`) ; `object-src 'none'` ; `base-uri 'self'` ; `form-action 'self'` plus **l'origine du portail**, lue
dans `PORTAIL_ISSUER` au build (contrat §2 : le formulaire de déconnexion redirige vers le portail ; sans émetteur,
l'application seule ; `https://espace-admission.vercel.app` depuis la bascule du 2026-11-10 : une nouvelle adresse
du portail demande un nouveau build) ; `frame-ancestors 'self'` (le cadrage par l'application elle-même sert aux essais de largeur,
piège 15). Limite assumée : `'unsafe-inline'` laisse passer un script injecté dans la page ; la CSP protège surtout
du cadrage par un autre site, de l'injection de `<base>` et d'`<object>`, et des envois vers d'autres origines.
Vérifié sur `next start` (2026-10-29) : en-têtes servis sur `/login` et `/api/trips`. Les routes d'export (2026-12-04)
gardent ces en-têtes et ajoutent les leurs (`Content-Type: text/csv; charset=utf-8`, `Content-Disposition:
attachment`, `Cache-Control: no-store`) ; le bouton « Exporter » lit le fichier par `fetch` (`connect-src 'self'`) puis
l'enregistre par un lien `blob:` cliqué : un téléchargement n'est pas une ressource chargée par la page, et la CSP
ne l'a pas bloqué (essai réel du 2026-12-04, Chrome, aucune erreur dans la console). La CSP n'a pas changé.

**Limitation de débit** ([src/lib/rate-limit.ts](../../src/lib/rate-limit.ts), D44, cas limite 6) : fenêtre fixe
d'une minute, par personne (`sub` de la session) et par route, en mémoire de l'instance, sur les trois routes qui
appellent un service extérieur à quota : `/api/geo/directions` (OpenRouteService, 20), `/api/geo/autocomplete`
(BAN, 60), `/api/users/search` (annuaire du portail, 30 ; l'annuaire en permet 120 par minute pour toutes les
applications). Au-delà : 429 `RATE_LIMITED`, « Trop de requêtes en peu de temps : réessayez dans un instant. »,
avec `Retry-After`. Ne compte que ce qui appellerait le service : ni une requête sans session (401), ni une
recherche de moins de deux caractères, ni des coordonnées invalides (400). **Limite assumée** : sur Vercel, chaque
instance compte de son côté ; les autres routes, gardées par la session et la grille du portail (D16), ne sont
pas limitées.

**Écarts** (relevé du 2026-10-26, mis à jour aux étapes 1, 2a, 2b, 3 et 4 ; seul le 7 est un risque accepté, par
le propriétaire, et le 13 l'est par le portail ; voir les cas limites et le plan) :

| # | Écart | Cas limite |
|---|---|---|
| 1 | *Corrigé à l'étape 1* : `addPassenger` applique `canJoinAsPassenger` et réserve `addedBy: "DRIVER"` au conducteur ou à un admin ; `createTrip` limite les passagers aux places | EC 1 |
| 2 | *Corrigé à l'étape 1* : retrait selon le SAD (§2.4) | EC 2 |
| 3 | *Corrigé à l'étape 1* : `updateDepartureTime` (devenue `updateTripTimes` le 2026-11-02) revérifie véhicule, conducteur et passagers | EC 3 |
| 4 | *Corrigé à l'étape 2a* : `authorized_services` est supprimée ; le mode restreint et la grille du portail filtrent la connexion | EC 4 |
| 5 | *Corrigé à l'étape 2a* : le fournisseur de développement et ses comptes sont retirés ; seul le fournisseur `portail` existe | EC 5 |
| 6 | *Corrigé à l'étape 1* : corps validés par zod (§4). *Corrigé en partie à l'étape 4* (D44) : débit limité sur les trois routes qui appellent un service extérieur (§8.1), par instance | EC 6 |
| 7 | `GET /api/trips` expose à tout utilisateur connecté tous les trajets avec e-mails des conducteurs et passagers ; `/api/users/search` lui rend le nom et l'adresse des personnes qui ont accès (usage prévu par le contrat §7). **Risque accepté** par le propriétaire à l'étape 4 (D45) | EC 7 |
| 8 | *Corrigé en partie à l'étape 3* : `cleanupDatabase` ne vise plus que des trajets terminés depuis plus d'un mois (il visait la date de création, donc des trajets futurs), statut vérifié ; confirmation par une modale où l'on tape `SUPPRIMER`. Reste : la suppression est définitive, et cette confirmation est côté client (la garde serveur est le rôle admin) | EC 8 |
| 9 | *Corrigé à l'étape 1* : les deux traces de débogage sont retirées | EC 9 |
| 10 | *Corrigé à l'étape 3* (D34) : une plaque déjà prise répond 409 `LICENSE_PLATE_TAKEN` avec un message en français, affiché par l'écran | EC 10 |
| 11 | *Corrigé à l'étape 2b* : les passagers se choisissent dans l'annuaire, avec leur `sub` (D27) ; doublon refusé en 400. Reste : sans annuaire (fermé, en panne), la création avec passagers répond 503 | EC 11 |
| 12 | Une adresse portée en base par une autre personne (autre `sub`) bloque la connexion, sans écran pour lever le conflit | EC 12 |
| 13 | Après un retrait d'accès, la session ouverte va à son terme (8 h au plus) et le rôle en base reste celui de la dernière connexion (contrat, G15) | EC 13 |
| 14 | *Corrigé à l'étape 2b* (écart 5 du relevé P-01, D24) : l'identité d'une autre personne (conducteur choisi par un admin, passagers à la création, passager ajouté par le conducteur) était recopiée du corps de la requête ; elle vient de l'annuaire | EC 11 |
| 15 | *Corrigé le 2026-11-02* (chantier « indisponibilités et corrections », étape 1, D62) : la maintenance et le campus du véhicule n'étaient vérifiés que par la recherche ; une recherche périmée ou une requête forgée réservait un véhicule en maintenance ou ailleurs. `assertVehicleBookable` les revérifie à l'écriture, et l'assistant efface les résultats périmés. Depuis l'étape 2, la maintenance et Car Booking sont des périodes datées lues sur le créneau entier, buffer compris (D58) | EC 14 |
| 16 | *Corrigé le 2026-11-02* (étape 2, D60) : une indisponibilité déclarée sur des trajets réservés les aurait laissés sans véhicule ; 409 avec la liste des trajets. Limite : la reprise de la migration écrit en SQL, sans ce contrôle (une période reprise peut recouvrir un trajet prévu) | EC 15 |
| 17 | *Corrigé le 2026-11-02* (étape 2, D70, à l'essai réel) : deux périodes d'un même véhicule pouvaient se chevaucher ; 409 avec la liste. Reste : les chevauchements déjà en base (branche `dev`) | EC 16 |
| 18 | *Depuis le 2026-12-04* (demande 9) : l'export fait sortir de l'application les noms et adresses des conducteurs et des passagers, et le journal d'audit. Parades : admin seulement, formules neutralisées, période et volume bornés, `no-store`, jamais de commentaire d'indisponibilité. Reste : une fois téléchargé, le fichier n'a plus aucune garde, et l'export ne laisse aucune trace (D96) | EC 17 |

---

## 9. Outillage et build

- Scripts `package.json` : `dev` (`next dev -p 3002`, port fixe connu du portail, D12), `build`, `start`,
  `lint`, `test` (`vitest run`). Alias `@/*` → `src/`. `"type": "module"`. Dépendances ajoutées à l'étape 1 :
  `zod` 4, `vitest` 4.1 (Vitest 5 exige `@types/node` 22 ou plus ; le projet est en 20). Retirée à l'étape 2a :
  `@azure/msal-node` (D14). Retirée à l'étape 3 : `@prisma/adapter-pg`, sans usage (D32). Aucune dépendance ajoutée à l'étape 2b :
  `import "server-only"` est résolu par Next lui-même (sa doc : installation facultative ; types dans
  `next/types/global.d.ts`), et Vitest le remplace par `next/dist/compiled/server-only/empty.js` (D28).
- `next dev` affiche un avertissement `DEP0169` (`url.parse()`) venu d'`openid-client`, la bibliothèque OIDC de
  NextAuth v4 : sans effet, pas dans notre code.
- Prisma 7 : l'URL du CLI est dans [prisma.config.ts](../../prisma.config.ts), pas dans le schéma ; depuis
  l'étape 1 (D15), il charge `.env.local` puis `.env` et lit `DATABASE_URL_UNPOOLED` (connexion directe). Le
  client runtime est [src/lib/prisma.ts](../../src/lib/prisma.ts) (adaptateur Neon + `ws`, `DATABASE_URL`
  pooled). Les migrations se jouent par la procédure du mémo d'exploitation.
- **Build** (étape 3) : `npm run build` passe. Avant de le lancer, s'assurer qu'aucune page n'est pré-rendue avec
  une lecture de la base (la base réelle est partagée) : `/admin`, seul composant serveur qui lit Prisma, appelle
  `connection()` ; et le lancer avec une `DATABASE_URL` factice dans son seul processus, par exemple
  `DATABASE_URL="postgresql://build:build@build.invalid:5432/build" npm run build` (`process.env` l'emporte sur
  `.env.local`) : une lecture de la base échouerait au lieu de toucher la base réelle. Le build écrit `.next/` :
  `tsc` peut ensuite citer des types périmés (piège 14). Ne pas le lancer pendant que `npm run dev` tourne.
- ESLint : 0 problème, aucun `eslint-disable` hors du client généré (D5) ; `eslint.config.mjs` inchangé.
- **Build sans base ni portail** (Preview, étape 4) : il passe aussi quand `DATABASE_URL`, `PORTAIL_*` et
  `NEXTAUTH_SECRET` manquent (vérifié en les vidant dans le seul processus du build). Une variable **vide** n'est
  pas une variable absente : NextAuth lit `NEXTAUTH_URL ?? VERCEL_URL`, et une `NEXTAUTH_URL` vide fait échouer le
  pré-rendu de `/trips/new` (`Invalid URL`) ; ne jamais poser une variable vide sur Vercel (piège 16).
- **Configuration de Vercel** ([vercel.json](../../vercel.json), étape 4) : `"regions": ["fra1"]` (D46 : fonctions à
  Francfort, à côté de la base) ; aucune variable dans ce fichier.
- **Intégration continue** ([.github/workflows/ci.yml](../../.github/workflows/ci.yml), D42, étape 4) : à chaque push
  de `dev-claude` et de `main`, sur Node 24 (celui du poste) : `npm ci`, `npm test`, `npm run lint`, `npm run build`
  puis `npx tsc --noEmit` (piège 14). Aucun secret ; `DATABASE_URL` factice (D30) ; droits du jeton en lecture ;
  un nouveau push annule le précédent sur la même branche. Minutes d'Actions à quota (dépôt privé).
- **Auteur des commits** (piège 13, D39) : configuration locale du dépôt, `emnormandie76
  <335444819+emnormandie76@users.noreply.github.com>`, comme le portail.
- Hébergement : Vercel, projet `em-drive`, `https://em-drive.vercel.app` (D50, mémo §4).

---

## 10. Pour aller plus loin

- Plan, décisions, pièges, journal : [`features/mise-en-production.md`](../features/mise-en-production.md).
- Exploitation (variables, base, MCP) : [`memory/memory-exploitation.md`](../memory/memory-exploitation.md).
- Cas limites : [`edgecase.md`](../edgecase.md).
- Spécifications d'origine : [`SAD.md`](../SAD.md) (algorithmes §7, pages UI, phases) et
  [`Cahier des charge.md`](../Cahier%20des%20charge.md).
