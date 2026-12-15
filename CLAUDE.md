# EM Drive (dépôt EM-Drive, ex-EMN-resaVroom)

**EM Drive** est une application web interne de réservation de véhicules et de covoiturage entre trois
campus (Le Havre, Caen, Paris), pour les salariés d'une entreprise. **En ligne depuis le 2026-10-29** sur
<https://em-drive.vercel.app> (étape 4). On s'y connecte par le **portail**, affiché **« Espace Admission »**
(G9, G26, contrat portail v1), à `https://espace-admission.vercel.app` depuis la bascule du 2026-11-10 : client
`production` en ligne, client `dev` sur le poste (`http://localhost:3002`).

- **Next.js 16.2** (App Router) et **React 19**, TypeScript strict : pages, routes API et actions serveur.
- **Prisma 7.7** avec l'adaptateur Neon (WebSocket) ; **NextAuth v4** (JWT) ; SWR, Sonner, Lucide.
- **PostgreSQL chez Neon** : le projet `em-drive` (`wispy-shadow-66847588`, ex-`resavroom`, D57), créé par l'intégration Neon de
  Vercel (D7), migré (quatre migrations appliquées ; la dernière, `drop_vehicle_status`, le 2026-11-10) et seedé. **Deux branches** (D40) : `main` sert la **production** (reliée
  au projet Vercel), `dev` sert le **poste** (`.env.local`). L'ancienne base `neon-cyclamen-river` (compte
  Anton1P) n'est plus utilisée. Lectures sur ce seul projet ; migration et seed sur accord.
- **Hébergement** : Vercel, projet `em-drive`, <https://em-drive.vercel.app>, branche de production `main`
  (avancée par le propriétaire seul, D38), région `fra1`. Livrer, vérifier, revenir en arrière : mémo §4.
  Dépôt : `github.com/emnormandie76/EM-Drive`, **public** (D51 ; renommé depuis `EMN-resaVroom`, qui redirige) :
  jamais de secret dans un fichier suivi. L'application s'appellera « EM Drive » : renommage complet hors de ce
  chantier, sur ordre du propriétaire.

## Documents de référence

[`docs/README.md`](docs/README.md) est l'index de la documentation.

| Document | Rôle |
|---|---|
| [docs/features/mise-en-production.md](docs/features/mise-en-production.md) | **le plan** : décisions (§2), pièges (§4), étapes (§5), journal (§9) |
| [docs/architecture/mise-en-production.md](docs/architecture/mise-en-production.md) | **l'état réel du code** |
| [docs/memory/memory-exploitation.md](docs/memory/memory-exploitation.md) | exploitation : variables, base, services externes |
| [docs/edgecase.md](docs/edgecase.md) | cas limites et parades |
| [docs/SAD.md](docs/SAD.md), [docs/Cahier des charge.md](docs/Cahier%20des%20charge.md) | spécifications d'origine (lecture seule) |
| [README.md](README.md) | démarrage pour les humains |

## Phase en cours

Chantier « mise en production » ([plan](docs/features/mise-en-production.md)), branche `dev-claude` :

- **étape 0 faite** (2026-10-26) et validée (2026-10-28) : architecture de contexte installée, anciens documents
  retirés, aucun code modifié ;
- **D1 tranchée** (2026-10-28) : connexion par le portail (G9 ; prompt guidé P-01 du portail, contrat portail
  v1). L'étape 0 de ce branchement (préparation, sans code) est faite, validée et commitée (2026-10-28) ;
- **étape 1 faite et validée** (2026-10-28) : Vitest, cas limites 1, 2, 3, 9 et 6 (zod), `src/proxy.ts`,
  projet Neon neuf migré et seedé, `README.md` réécrit ;
- **étape 2a faite et validée** (2026-10-28, commit `25a24c0`) : connexion par le portail (fournisseur OIDC
  `portail`, table `people`, colonnes `*_sub`, 8 h fixes, cookies `resavroom.*`, déconnexion par le portail),
  décisions D17 à D23, migration `20261028160000_portail_identity` appliquée, essai réel conforme ;
- **étape 2b faite et validée** (2026-10-28) : recherche par l'annuaire du portail
  (`src/lib/portail-directory.ts`, `server-only`), identité d'une autre personne lue dans l'annuaire (écart 5),
  passagers choisis dans l'annuaire (cas limite 11), décisions D24 à D28, essai réel conforme, annuaire refermé ;
- **étape 3 faite et validée** (2026-10-29) : polish. D5, D30 à D36 : ESLint à 0 sans
  `eslint-disable` ; pages Next en français à la racine (`error`, `global-error`, `not-found`, `loading`) ; états
  communs (`PageState`, `fetch-json`) ; responsive vérifié à 375, 768 et 1280 px ; utilitaires CSS définis dans
  `globals.css` (pas de Tailwind) ; mentions de mails retirées ; cas 10 (409), cas 8 (filtre sur la fin des trajets,
  modale), « mes trajets » filtrés par le serveur, métriques Neon au clic ; build vert (`DATABASE_URL` factice) ;
- **étape 4 faite et validée** (2026-10-29) : mise en ligne. D6, D16, D37 à D51 : aucun mail ;
  mode restreinte ; en-têtes et CSP ; limitation de débit des routes à quota ; `vercel.json` (`fra1`) ; CI GitHub
  Actions ; branche Neon `dev` pour le poste ; projet Vercel `em-drive` ; client `production` du portail ; essai en
  ligne conforme. **Chantier « mise en production » terminé.**
- **Chantier « renommage EM Drive »** (2026-10-29, [plan](docs/features/renommage-em-drive.md)) : D52 à D57
  tranchées ; code, docs et portail faits (D55 le 2026-11-02) ; projet Neon nommé `em-drive` (D57, constaté le
  2026-12-14). **Chantier terminé.**
- **Chantier « indisponibilités et corrections »** (2026-11-02,
  [plan](docs/features/indisponibilites-et-corrections.md)) : D58 à D73 tranchées ; **étape 1 faite et validée**
  (2026-11-02, commitée) ; **étape 2 faite et validée** (2026-11-02, en ligne) ; **étape 3 faite et validée**
  (2026-11-10), **livrée** le même jour (code en ligne, `main` sur `15228b8`, puis migration). Étape 1 :
  en-tête opaque, recherche périmée, « Modifier les horaires », véhicule revérifié à l'écriture (D62) ; étape 2 :
  indisponibilités datées (Car Booking, maintenance), table `vehicle_unavailabilities`, migration
  `20261102160000_vehicle_unavailabilities` **appliquée sur `dev` et sur `main`**, routes admin, modale
  « Indisponibilités », calendrier en bandeaux ; étape 3 : `vehicles.status` et `VehicleStatus` retirés du schéma
  et du code (D72, D73), migration `20261102180000_drop_vehicle_status` **appliquée le 2026-11-10 sur `dev`
  puis sur `main`**, après la mise en ligne du code (ordre inverse de l'étape 2, mémo §4.1 point 7). Depuis, le
  retour arrière de Vercel vers un déploiement d'avant l'étape 3 (`e3a8894` et avant) casse l'application (mémo
  §4.3). **Chantier terminé et livré (2026-11-10).**
- **Chantier « branchement au portail »** (2026-11-10, [plan](docs/features/branchement-portail.md), prompt
  guidé P-05 du portail) : le portail s'affiche désormais « Espace Admission ». Depuis la bascule du 2026-11-10, il
  est à `https://espace-admission.vercel.app` (émetteur `…/api/auth`, G26 à G32). Bascule constatée : production
  redéployée, `.env.local` changé, essai conforme. **Étape 0 faite et validée** (2026-11-10), D74 à D76.
  **Étape 1 faite, validée et livrée** (2026-11-10 ; vérifiée en ligne le 2026-12-03) : les textes visibles disent
  « l'Espace Admission » (G31) ; le fournisseur s'appelle « Espace Admission » (D75) et garde son `id` `portail` ;
  les documents portent la nouvelle adresse. Les noms techniques gardent « portail » (G27). **Chantier terminé.**
- **Chantier « améliorations et défauts »** (2026-12-03, [plan](docs/features/ameliorations-et-defauts.md)) : dix
  demandes du propriétaire classées en trois niveaux (D77) ; 15 défauts relevés, chacun corrigé à l'étape qui
  touche le même écran (D78) ; six étapes, puis une septième pour le défaut 19 (D99), questions Q1 à Q8 posées au début de leur étape. **Étape 0 faite et
  validée** (2026-12-03, plan sans code, commitée) ; **étape 1 faite et validée** (2026-12-03 : chiffres
  « Actuellement… », calendrier cliquable chargé par période, admin Trajets avec passagers et filtre par véhicule ;
  défauts 6, 12a, 12b, 12c), commitée et poussée sur `dev-claude`, pas encore en ligne ; **étape 2 faite et
  validée** (2026-12-03 : encart bleu de l'accueil, un trajet par ligne avec son jour, encart cliquable, « Devenir
  passager » vers la page du trajet, « Réserver un autre trajet », D79 à D81 ; défaut 9, `status=unfinished`),
  commitée et poussée sur `dev-claude`, pas encore en ligne ; **étape 3 faite et validée** (2026-12-04 : heure
  estimée sous les champs de la recherche, prochain départ disponible, `GET /api/trips/next-departure`, D82 à D86 ;
  défauts 1, 2, 3, 4 et 11 ; sans durée, la recherche est bloquée), commitée et poussée sur `dev-claude`, pas encore
  en ligne ; **étape 4 faite et validée** (2026-12-04 : réserver depuis le calendrier, créneaux et jours cliquables,
  réservation préremplie, campus lu par `GET /api/vehicles/[id]/position`, véhicule demandé mis en tête s'il est
  libre ; D87 à D92 ; défauts 5, 14 et 16, ce dernier relevé à l'essai ; D92, remarque du propriétaire : moins de
  texte, et le prochain départ de l'étape 3 retiré avec sa route), commitée et poussée sur `dev-claude`, pas encore
  en ligne. Défaut 13 placé à l'étape 6 (D90). **Étape 5 faite et validée** (2026-12-04 : page Trajets, filtre par
  véhicule sans boîte de vitesses, D93, donc aucune migration ; total et « Afficher plus », D94 ; défauts 7, 8, 10
  (jour des filtres de date à l'heure de Paris), 12d, et 17, 18 relevés en route), commitée et poussée sur
  `dev-claude`, pas encore en ligne. Données fictives `demo-…` sur la branche Neon `dev`. **Étape 6 faite et
  validée** (2026-12-04) : export CSV des trajets et du journal (demande 9 ; D95 à D98 : CSV pour Excel, aucune trace
  dans le journal donc aucune migration, date du filtre sinon 12 mois, 5 000 lignes au plus ;
  `GET /api/admin/trips/export`, `GET /api/admin/audit/export`, boutons « Exporter ») ; défaut 13 réglé selon D86
  (D97) ; défaut 19 relevé à l'essai. Commitée et poussée sur `dev-claude`, pas encore en ligne. **Étape 7 faite et
  validée** (2026-12-04) : défaut 19 (D99), la recherche de collègues ne cherche plus que ce que l'on tape (ni la
  valeur de départ, ni le nom écrit après un choix), et sa liste ne s'ouvre que sur un texte tapé (D100) ; règle dans
  `src/lib/utils/user-search.ts`. Commitée et poussée sur `dev-claude`. **Chantier terminé (2026-12-04), livré le
  2026-12-14** (`main` sur `03baaa3`, `dpl_CBXHngxJsDrBAEa6vR2824dSoDXu`, sans migration ; contrôles sans session
  conformes), après la reconnexion du MCP Vercel au compte `emnormandie76`. Essai en ligne conforme le même jour
  (défauts 13 et 19 vus en production ; journal du plan). **Défaut 20** (2026-12-15, hors étape) :
  OpenRouteService à sa nouvelle adresse `api.heigit.org/openrouteservice`, clé dans l'en-tête ; testé, essai réel
  conforme sur le poste (73 min Le Havre → Caen) ; pas encore commité ni en ligne.

L'étape en cours se lit dans le journal du plan du chantier en cours.

## Règles pour tout agent

1. **Avant toute action**, lire dans le plan le journal (§9), le mode d'emploi (§0), les pièges (§4) et la
   section de l'étape en cours, puis l'état du code. En fin de session, compléter le journal : fait, reste,
   surprises, écarts au plan et leur raison.
2. **Une étape à la fois.** Ne pas commencer la suivante tant que les cases ne sont pas cochées, que les
   vérifications ne sont pas vertes **et** que le propriétaire n'a pas validé.
3. **Ce qui revient au propriétaire** : valeurs des variables d'environnement, identité du projet Neon, accès,
   déploiement, déclaration de ResaVroom au portail et ouverture de l'annuaire (avec le super-admin du
   portail). S'arrêter, le guider pas à pas sans jamais lui demander de secret dans le chat, vérifier, puis
   consigner au journal.
4. **Ne pas s'écarter** du plan ni de l'architecture de sa propre initiative. En cas de doute, exposer le
   problème avec deux options et une recommandation (questions à cocher), puis consigner au journal.
5. **Un test qui échoue** ne se désactive pas et ne s'affaiblit pas. Quand le propriétaire change une règle,
   l'attendu du test change avec elle, et le journal le dit.
6. **En fin d'étape** : `npm test`, `npx tsc --noEmit` et `npm run lint` ;
   mettre à jour les docs de contexte pour qu'elles décrivent ce que le code fait réellement ; faire un compte
   rendu, puis s'arrêter.
7. **Dépenses et réseau.** Aucun appel payant ou à quota (OpenRouteService, API Neon) sans accord explicite ;
   les tests ne touchent jamais le réseau externe.
8. **Base de données.** Lectures libres ; toute écriture, migration ou suppression exige l'accord du
   propriétaire, à chaque fois. Interdits : `migrate reset`, `db push --force-reset`, `DROP`, `TRUNCATE`,
   `deleteMany` sans filtre, et tout script qui écrit dans la base réelle (l'ancien `tests/admin_delegation.ts`,
   qui vidait les trajets, est retiré : ne pas le restaurer). Seule exception accordée à ce jour : la
   suppression de `admins`, `authorized_services` et de l'ancien type `AuditAction` dans la migration de
   l'étape 2a (D17, D18), déjà appliquée.
   Une migration se rédige à la main et ne se modifie plus une fois appliquée.
9. **Sécurité.** Tout accès passe par `requireAuthSession()` / `requireAdminSession()`
   ([src/lib/api-helpers.ts](src/lib/api-helpers.ts)) ; le rôle est relu en base, jamais déduit du jeton. La
   table des gardes par route est dans l'architecture §4 ; les écarts connus sont dans l'architecture §8 et
   `docs/edgecase.md`.
10. **Parties à ne pas modifier.** `src/generated/prisma/` (généré), `docs/SAD.md` et `docs/Cahier des charge.md`
    (spécifications d'origine), la branche `main`.
11. **Next.js.** Lire le guide concerné de `node_modules/next/dist/docs/` avant de toucher au code Next
    (voir AGENTS.md).

## Modèle

Opus. Si la session tourne sur un autre modèle, le signaler à l'utilisateur en début de session.

## Conventions

- Échanges et documentation en français.
- Code en anglais ; commentaires et docstrings en français ; messages de commit en français, au format
  `feat(portée): …`, `fix(portée): …`, `docs(portée): …`.
- Interface en français, vouvoiement.
- Le poste est sous Windows 11 (PowerShell ; Bash disponible). Les fichiers s'écrivent avec l'outil d'écriture,
  pas avec un heredoc.
- **Secrets** : `.env` et `.env.local` appartiennent au propriétaire. Ne jamais les lire, les afficher, les
  modifier ni les committer. La liste des variables est dans `.env.example` et dans le mémo d'exploitation.
- **Branches.** Branche de travail : `dev-claude` (depuis `jules`). Existantes : `main`, `jules` (distante
  `origin`). Pas de commit ni de push sans demande explicite. Push : `git push -u origin dev-claude`.
- Ne jamais écrire un fichier par une chaîne PowerShell entre guillemets doubles : les accents graves
  (`` `b ``, `` `n ``) y sont des échappements (piège 5 du plan, qui a abîmé l'ancien `README.md`).

## Services externes (MCP)

Configurés dans [.mcp.json](.mcp.json). Périmètre commun : lectures permises, toute écriture sur accord, aucun
secret. Vercel héberge ResaVroom (projet `em-drive`) ; Neon porte sa base ; GitHub, son dépôt et sa CI.

**Neon** — D7 tranchée le 2026-10-28. **Projet confirmé : `em-drive` (`wispy-shadow-66847588`, ex-`resavroom`)**, branches
`main` (`br-sparkling-snow-bal3lt7i`, **production**) et `dev` (`br-rapid-butterfly-bawwyftk`, le poste, D40) :
passer `branch_id` explicitement pour lire l'une ou l'autre. Organisation « Vercel: EM-Normandie » (gérée par Vercel). Le MCP
voit toute l'organisation : passer toujours `project_id` explicitement. Jamais touchés : `portail-admission`
(`shy-art-03916923`, le portail), `vc-bdd` (`noisy-credit-34683167`), `neon-bisque-pillar`
(`gentle-thunder-89807010`), et l'ancienne base `neon-cyclamen-river` (compte Anton1P).

| | Outils |
|---|---|
| **Permis sans demander** | `list_projects`, `describe_project`, `list_branches`, `describe_branch`, `get_database_tables`, `describe_table_schema`, `list_slow_queries`, `explain_sql_statement`, `run_sql` en `SELECT` seulement — sur un projet confirmé |
| **Avec l'accord du propriétaire, à chaque fois** | `run_sql` / `run_sql_transaction` en écriture, `prepare_database_migration`, `complete_database_migration`, `create_branch`, `reset_from_parent`, `restore_snapshot`, tout `update_*` et `create_*` |
| **Jamais** | `get_connection_string`, `*_credential`, `reset_postgres_role_password`, `get_realtime_secret`, `rotate_*`, tout `delete_*`, `recover_project` |

**Vercel** — projet de ResaVroom : **`em-drive`** (`prj_0k8AbhtL2khvOn9YKfoB4a3AhWdn`), créé par le propriétaire
à l'étape 4 ; offre Hobby (journaux d'exécution gardés une heure : interroger sur 50 min au plus). Équipe
`em-normandie1` (`team_hWcs8vjorV4Dp3j3YhN7HL1w`), dont le propriétaire a accordé la portée au MCP le 2026-10-29 :
passer ce `teamId` (les journaux l'exigent). Ne jamais toucher `app-vc`, `les-petits-pronos-de-la-promo` ni
`portail-admission`.

| | Outils |
|---|---|
| **Permis sans demander** | `list_projects`, `get_project`, `list_deployments`, `get_deployment`, `list_deployment_events`, `get_runtime_logs`, `get_runtime_errors` |
| **Avec l'accord du propriétaire, à chaque fois** | `create_project`, `create_deployment`, `update_project`, domaines, alias, promotion et retour arrière, pare-feu |
| **Jamais** | `get_project_env`, `filter_project_envs`, `create_project_env`, `edit_project_env`, `get_shared_env_var`, jetons Edge Config, clés KMS, tout ce qui lit ou change un secret |

**GitHub** (dépôt `emnormandie76/EM-Drive`, ex-`EMN-resaVroom`) — jeton lu dans la variable `GITHUB_MCP_PAT`, jamais affiché.

| | Outils |
|---|---|
| **Permis sans demander** | `get_file_contents`, `list_branches`, `list_commits`, `get_commit`, `search_code`, `actions_get`, `actions_list`, `get_job_logs` |
| **Avec l'accord du propriétaire, à chaque fois** | `create_branch`, `create_or_update_file`, `push_files`, `delete_file`, `actions_run_trigger`, `create_repository`, `fork_repository` |
| **Jamais** | `delete_repository`, tout ce qui touche à `main` |

**Portail**, affiché **« Espace Admission »** (<https://espace-admission.vercel.app> depuis la bascule du
2026-11-10 ; l'ancienne adresse <https://portail-admission.vercel.app> y renvoie) — fournisseur d'identité de
ResaVroom (G9), qui n'est pas à elle. Ses projets Vercel et Neon et son dépôt gardent le nom `portail-admission`. **Jamais** : écrire dans `../portail`, appeler un MCP sur ses ressources (dépôt
`emnormandie76/portail-admission`, projets Vercel et Neon `portail-admission`), demander ou lire
`PORTAIL_CLIENT_SECRET`, créer un compte de test, **travailler dans l'administration du portail, même dans la
session du propriétaire** (D29 du portail, G25) : un réglage du portail à changer (annuaire, grille, client) se
signale au propriétaire, qui le fait lui-même ou le confie à l'agent du portail. Contrat appliqué : contrat portail v1
(`../portail/docs/architecture/contrat-apps.md`, lecture seule) ; il ne se discute pas dans ce dépôt.
ResaVroom y est déclarée (2026-10-28) : identifiant `resavroom`, nom **« EM Drive »** (renommé le 2026-10-29,
chantier renommage en cours), restreinte (D16), rôles `USER` et `ADMIN`, accueil `https://em-drive.vercel.app/` ; client
**`production`** (2026-10-29 : retour `https://em-drive.vercel.app/api/auth/callback/portail`, déconnexion
`https://em-drive.vercel.app/login`, **annuaire ouvert**, D48) et client **`dev`** (`http://localhost:3002`,
annuaire **fermé** : sur le poste, la recherche de collègues répond 503, c'est attendu) ; pas de client
`recette` ; propriétaire dans la grille en `ADMIN` (détails dans le mémo §3). Pour se connecter, il faut un rôle
dans la grille : le demander au super-admin du portail.

## Commandes

| Commande | Rôle |
|---|---|
| `npm run dev` | serveur de développement sur le port 3002 (D12, adresse connue du portail ; base de `DATABASE_URL` : la branche Neon `dev`). Arrêter sa tâche ne tue pas son processus `node` : l'arrêter par son port, après avoir vérifié sa ligne de commande |
| `npm test` | Vitest : aucun réseau, aucune base, portail imité (865 tests, 50 fichiers, le 2026-12-15) ; la CI les rejoue à chaque push de `dev-claude` et `main` |
| `npx tsc --noEmit` | contrôle des types (0 erreur) |
| `npm run lint` | ESLint : 0 problème depuis l'étape 3 (D5), sans aucun `eslint-disable` hors `src/generated/` ; n'en ajouter aucun |
| `npx next typegen` | régénère les types de routes de `.next/types` après le retrait d'une route (sinon `tsc` cite l'ancienne) ; `.next/dev/types`, laissé par `next dev`, se régénère au `next dev` suivant ou peut être effacé (cache ignoré par Git) |
| `npm run build` | build de production (vert depuis l'étape 3). Serveur de dev arrêté ; avec une `DATABASE_URL` factice dans son seul processus (`DATABASE_URL="postgresql://build:build@build.invalid:5432/build" npm run build`), pour qu'il ne puisse pas lire la base partagée (D30) ; puis `tsc` (piège 14) |
| `npx prisma generate` | régénère le client dans `src/generated/prisma/` |
| `npx prisma migrate dev` / `migrate deploy` | applique une migration — **accord du propriétaire requis** ; lit `DATABASE_URL_UNPOOLED` de `.env.local` (D15) ; port 5432, fermé sur le réseau de l'entreprise (mémo §2) |
| `npx prisma db seed` | écrit les données de départ — **accord du propriétaire requis** |
| `npx prisma studio` | interface sur la base partagée — **accord du propriétaire requis** |

@AGENTS.md
