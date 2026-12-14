# Chantier — Améliorations demandées et défauts relevés

> **Statut au 2026-12-04 :** **étapes 0 à 3 faites et validées**, commitées et poussées sur `dev-claude` (pas en
> ligne : `main` n'a pas avancé). **Étape 4 faite et validée** (2026-12-04 ; réserver depuis le calendrier : D87 à
> D92, défauts 5, 14 et 16 ; retouche D92 après la remarque du propriétaire : moins de texte, prochain départ
> retiré), commitée et poussée sur `dev-claude`, pas en ligne. **Étape 5 faite et validée** (2026-12-04 ; page
> Trajets : filtre par véhicule sans boîte de vitesses, D93 ; « Afficher plus », D94 ; défauts 7, 8, 10, 12d, et 17,
> 18 relevés en route), commitée et poussée sur `dev-claude`, pas en ligne. **Étape 6 faite et validée** (2026-12-04 ;
> export CSV des trajets et du journal, D95 à D98, sans trace dans le journal donc sans migration ; défaut 13 réglé
> selon D86 ; défaut 19 relevé à l'essai), commitée et poussée sur `dev-claude`, pas en ligne. **Étape 7 faite et
> validée** (2026-12-04 ; défaut 19 : la recherche de collègues ne cherche plus que ce que l'on tape, D99, D100),
> commitée et poussée sur `dev-claude`, pas en ligne. **Chantier terminé** (2026-12-04) ; la livraison (`main`) se
> fait sur demande du propriétaire, après la réautorisation du MCP Vercel (mémo §3 et §4.1).
> Source : demande du propriétaire du 2026-12-03 (dix demandes), classées en trois niveaux par l'agent et
> validées (D77). Les défauts relevés pendant l'analyse du code s'y ajoutent (§4, D78). Branche de travail :
> `dev-claude`. Décisions à partir de D77 ; les précédentes sont dans les autres plans de `docs/features/`.

---

## 0. Mode d'emploi pour un agent

- **À lire** : `CLAUDE.md` ; ce plan en entier ; le plan [mise-en-production](mise-en-production.md) §0 et §4
  (pièges 6, 14 et 15) ; [`architecture/mise-en-production.md`](../architecture/mise-en-production.md) (§2.4
  règles, §3 écrans, §4 routes, §4.1 algorithmes) ; [`memory/memory-exploitation.md`](../memory/memory-exploitation.md)
  §2 (migrations), §4 (livrer, vérifier, revenir en arrière) et §5 (dette) ; [`edgecase.md`](../edgecase.md) ; le
  guide Next de ce que l'étape touche (`node_modules/next/dist/docs/`, règle 11).
- **Mêmes règles que les chantiers précédents** : **une étape par session**, compte rendu, puis attente de la
  validation explicite du propriétaire. **Tests d'abord** pour tout ce qui garde ou calcule (droits, conflits,
  disponibilité, dates, export), vus en échec puis verts. Un test qui échoue ne s'affaiblit pas. Pas de commit ni
  de push sans demande.
- **Questions** : celles du §2.2 se posent **au début de leur étape**, par questions à cocher (quatre au plus, la
  recommandation en premier), puis passent au §2.1 avec leur numéro D.
- **Écrans** : Vitest tourne sans DOM. Une règle d'écran qui compte (calcul d'heure, créneau cliquable, lecture
  de l'adresse, contenu d'un export) s'écrit dans une **fonction pure, testée**. Le reste se vérifie par un **essai
  réel joué par l'agent** dans Chrome sur `localhost:3002`, une fois que le propriétaire a ouvert la session
  lui-même. Viser les boutons par leur texte ou leur classe (piège 15), et ne déclencher aucun dialogue du navigateur.
- **Fin de chaque étape** (règle 6) : `npm test` **par PowerShell** (sous Bash, Vitest échoue : piège 6 du plan
  [branchement-portail](branchement-portail.md)), `npx tsc --noEmit`, `npm run lint`. Si une route ou une page
  change : build avec une `DATABASE_URL` factice, puis `tsc` (piège 14). Ensuite : essai réel ; documents de
  contexte mis à jour (architecture §3 et §4, `edgecase.md` si une règle change, mémo §5 pour la dette réglée) ;
  journal (§8) ; compte rendu ; arrêt. Livraison sur demande seulement (mémo §4.1).

---

## 1. Les demandes du propriétaire (2026-12-03)

Reformulées seulement pour la lecture. **Numérotées dans l'ordre du classement validé** (D77), qui n'est pas
l'ordre de la demande d'origine (indiqué entre crochets).

**Prioritaire**

1. [1] Ajouter le mot « actuellement » dans les chiffres (KPI) de l'accueil.
2. [6] Pouvoir **cliquer sur un trajet de l'emploi du temps** d'une voiture : on arrive sur le trajet, pour s'y
   inscrire comme passager ou simplement le voir.
3. [4] Admin → Trajets : pouvoir **voir les passagers** dans le tableau, et **filtrer par voiture** (plaque
   d'immatriculation).
4. [7] Accueil, état de la flotte : **mieux décrire le prochain trajet**. Aujourd'hui on lit seulement « Vers ville,
   date ». Il faut lire d'où à où et de quand à quand. Ajouter un bouton **« Devenir passager »** dans l'encart
   bleu. Le bouton « Réserver » devient **« Réserver un autre trajet »**, pour lever l'ambiguïté.
5. [2] Afficher l'heure estimée sous l'heure de départ et sous l'heure de retour saisies, **à l'étape Recherche** de
   la réservation, au lieu de la page de confirmation.

**Moyen**

6. [3] Afficher le **prochain départ disponible** (s'il y en a un) depuis le campus de départ, à l'étape Recherche.
7. [9] **Réserver une voiture depuis son emploi du temps** : on parcourt le calendrier, on voit que le 17 est libre,
   on clique, et c'est parti.
8. [8] Page Trajets : pouvoir **filtrer par voiture**. Motif donné : certaines personnes ne savent pas conduire une
   boîte automatique, ou une boîte manuelle.

**À la fin**

9. [5] Pouvoir **exporter en Excel** les données du site (trajets, journal d'audit).

**Déjà fait**

10. [10] Remettre « l'Espace Admission » au lieu du mot « portail » à la connexion (§3.1).

---

## 2. Décisions

### 2.1. Tranchées

| # | Date | Question | Réponse |
|---|---|---|---|
| D77 | 2026-12-03 | Dans quel ordre traiter les dix demandes ? | **Classement en trois niveaux, validé par le propriétaire** (« OK ça me va ») : **prioritaire** (petit, visible, sans migration), demandes 1 à 5 ; **moyen** (nouvelle logique serveur, ou une définition à trancher), demandes 6 à 8 ; **à la fin**, demande 9 ; **déjà fait**, demande 10 (§3.1). |
| D78 | 2026-12-03 | Que faire des défauts relevés pendant l'analyse ? | **Les noter pour les corriger** (demande du propriétaire). Chacun se corrige **à l'étape qui touche le même écran** (§4, §6), pour ne pas rouvrir deux fois le même fichier. Organisation proposée par l'agent ; elle vaut une fois l'étape 0 validée. |
| D79 | 2026-12-03 | Q1 : que fait « Devenir passager » dans l'encart bleu ? | **(a) Il mène à la page du trajet**, où « Rejoindre ce trajet » existe déjà avec ses règles et ses messages : aucune écriture nouvelle depuis l'accueil. Le bouton est caché quand le trajet est complet ou parti, ou quand l'appelant en est le conducteur ou déjà passager ; le serveur le calcule à partir de la session (questions à cocher, recommandation retenue). |
| D80 | 2026-12-03 | Q2 : quand le bouton dit-il « Réserver un autre trajet » ? | **(a) Seulement quand l'encart bleu s'affiche** (la voiture a un prochain trajet) ; sinon « Réserver » (questions à cocher, recommandation retenue). |
| D81 | 2026-12-03 | L'encart d'un aller-retour se comprend-il ? (remarque du propriétaire à l'essai) | **Non** : « Caen → Paris · 7 h 00 → 20 h 45 » faisait croire à un aller de 14 heures, « Retour vers Caen, départ à 18 h 00 » ne disait pas le jour, et on ne pouvait pas ouvrir le trajet quand le bouton était caché. Désormais **un trajet par ligne**, chacun avec son jour, son départ et son arrivée (« Aller · Caen → Paris · ven. 4 déc., 7 h 00 → 9 h 45 », « Retour · Paris → Caen · ven. 4 déc., 18 h 00 → 20 h 45 ») ; le type (« Aller simple », « Aller-retour ») et le **conducteur** (« vous », ou son nom, jamais son adresse) s'ajoutent ; **tout l'encart est un lien vers le trajet**, qui finit par « Devenir passager » quand on peut s'inscrire (D79), « Voir le trajet » sinon. Mise en forme proposée par l'agent, à valider avec l'étape. |
| D82 | 2026-12-03 | Q3 : l'heure estimée quitte-t-elle le récapitulatif de la confirmation ? | **(a) Non** : elle s'affiche sous les champs de la recherche, dès la saisie, **et reste dans le récapitulatif**, qui doit rester complet (départ et arrivée estimée de l'aller, puis du retour, chaque heure avec son jour s'il change). Questions à cocher, recommandation retenue. |
| D83 | 2026-12-03 | Q4 : que veut dire « prochain départ disponible » ? | **(a) Le prochain covoiturage** : le prochain trajet prévu qui part du campus de départ et a des places libres, pas encore parti, que l'appelant ne conduit pas et où il n'est pas inscrit (l'appelant vient de la session). Affiché sous le formulaire dès que les campus sont choisis, avec un lien vers sa page ; rien s'il n'y en a pas. Questions à cocher, recommandation retenue. |
| D84 | 2026-12-03 | Q4, sous-question : toutes destinations, ou celle choisie ? | **Celle choisie** : le même campus d'arrivée, ou la même adresse « Autre » (par exemple Rouen). Questions à cocher, recommandation retenue. |
| D85 | 2026-12-03 | Q4, sous-question : à partir de quand ? | **Du jour de départ saisi** (dès 0 h, heure locale, ou dès maintenant si ce jour est aujourd'hui) ; sans date saisie, à partir de maintenant. Il change avec la date, pas avec l'heure. Questions à cocher, recommandation retenue. |
| D86 | 2026-12-04 | Défaut 3 : quand la durée du trajet n'a pas pu être calculée, bloquer la recherche ou continuer avec un avertissement ? | **(a) Bloquer** : l'écran dit la cause, propose « Réessayer le calcul », et la recherche ne part pas tant que la durée manque ; rien de faux n'est enregistré, et les conflits ne se calculent jamais sur un créneau inventé. Recommandation de l'agent au compte rendu, retenue par le propriétaire (« option (a) »). |
| D87 | 2026-12-04 | Q5 : comment réserve-t-on depuis le calendrier ? | **(a) Un clic sur un créneau libre ouvre la réservation préremplie**, au clavier comme à la souris : date et heure en vue Semaine (créneaux d'une demi-heure, de 6 h à 23 h), date seule en vue Mois (clic sur le jour). Seuls les créneaux futurs, hors trajet (battement compris) et hors indisponibilité, sont cliquables ; ce n'est qu'une indication : la recherche et le serveur décident, et rien n'est réservé sans « Confirmer ». Questions à cocher, recommandation retenue. |
| D88 | 2026-12-04 | Le campus de départ suit-il la voiture quand l'heure saisie change ? (question de l'agent : en vue Mois, seul le jour est choisi, et une voiture peut changer de campus dans la journée) | **(a) Lu une fois, expliqué** : le campus est lu par le serveur une fois, à l'ouverture (à l'heure du lien, ou au début du jour en vue Mois, ou maintenant). Si la voiture est ailleurs à l'heure choisie, la recherche le dit (« elle sera à Le Havre au moment du départ, pas à Caen ») avec un bouton « Partir de Le Havre ». Aucun champ ne change tout seul, aucun calcul d'itinéraire en plus. Questions à cocher, recommandation retenue. |
| D89 | 2026-12-04 | Défaut 14 : à quelle étape ? | **À l'étape 4**, qui touche déjà `/trips/new` (D78) : la réponse d'une frappe précédente n'écrase plus la plus récente (fonction pure, testée) ; la requête part 300 ms après la dernière frappe, comme la recherche de collègues, et une même recherche à une espace près ne repart pas (moins d'appels à la BAN). Questions à cocher, recommandation retenue. |
| D90 | 2026-12-04 | Défaut 13 : à quelle étape ? | **À l'étape 6**, qui touche `/admin/trips` (D78). Questions à cocher, recommandation retenue. |
| D91 | 2026-12-04 | Défaut 16 (relevé à l'essai de l'étape 4) : à quelle étape ? | **À l'étape 4** : la position d'un véhicule décide la recherche, la revérification à l'écriture (D62) et le campus proposé (D88), que cette étape touche. `getVehiclePosition` lit le dernier aller simple fini et le dernier aller-retour fini, et garde le plus récent. Questions à cocher, recommandation retenue. |
| D92 | 2026-12-04 | Remarque du propriétaire à l'essai de l'étape 4 : trop de texte sur la page de réservation (« tu parles trop dans le site », « 25 fois la même boîte ») | **Retirés** : l'explication de l'encart d'accueil (campus proposé, « il peut changer de campus… », « s'il est libre… ») ; l'encart qui disait pourquoi le véhicule demandé n'est pas proposé (maintenance, ailleurs avec « Partir de … », déjà réservé avec le trajet), donc la raison promise par le défaut 5 ; le **« Prochain départ disponible »** de la demande 6 (D83 à D85 annulées) : le propriétaire voulait le voir à l'accueil, où l'encart bleu de chaque voiture le montre déjà (questions à cocher : « Retiré, rien ailleurs », recommandation retenue), avec sa route `GET /api/trips/next-departure` et le code serveur qui ne servait qu'à ces encarts (`describeRequestedVehicle`, `getNextDeparture`). **Gardés** : « Véhicule demandé : Peugeot 308 Grise (AB-123-CD) », sans plus ; la voiture en tête des résultats, avec « Véhicule demandé », si elle est libre ; « Covoiturage suggéré », seul bloc de covoiturage de la page. |
| D93 | 2026-12-04 | Q6 : la page Trajets filtre par quoi ? | **(b) Par véhicule seulement**, sans migration : `GET /api/trips` accepte déjà `vehicleId` ; le filtre de la page reprend celui de l'admin (« AB-123-CD — Peugeot 308 Grise », trié par plaque). À la sous-question posée pour l'option (a) (la boîte dans les résultats de la recherche), le propriétaire a répondu « pas besoin de stocker la boîte » : ni colonne `transmission`, ni type `Transmission`, ni saisie dans l'admin. Questions à cocher, l'agent recommandait (a). |
| D94 | 2026-12-04 | Défaut 7 : comment voir au-delà des 20 premiers trajets ? | **« Afficher plus »** : le total en tête de la liste (« 13 trajets », « 1 trajet ») et, en bas, un bouton qui ajoute les 20 suivants ; un changement de filtre repart des 20 premiers. Plutôt que des pages « Précédent / Suivant » comme l'admin. Questions à cocher, recommandation retenue. |
| D95 | 2026-12-04 | Q7 : quel format d'export ? | **(a) CSV lisible par Excel** : séparateur `;`, BOM UTF-8, fins de ligne CRLF, aucune dépendance (dépôt public). Dates et heures écrites « 04/12/2026 07:00 », à l'heure de Paris, côté serveur : chaque heure porte son jour (D81), et Excel en français reconnaît la forme (tri, filtre). Forme des dates proposée par l'agent, à valider avec l'étape. Questions à cocher, recommandation retenue. |
| D96 | 2026-12-04 | Q8 : chaque export s'écrit-il dans le journal d'audit ? | **(b) Non** : aucune trace, donc aucune migration (`AuditAction` inchangée, `drop_vehicle_status` reste la dernière migration). L'agent recommandait (a), une ligne par export (qui, quoi, quels filtres, combien de lignes). Questions à cocher. |
| D97 | 2026-12-04 | Défaut 13 : quelle règle pour la modale admin d'un trajet ? | **(a) La règle de D86** : aucun appel à l'itinéraire à l'ouverture ; les durées du trajet enregistré servent tant que le départ et la destination ne changent pas, aller et retour chacun la sienne (comme `updateTripTimes`, D61) ; sinon la durée se lit une fois par paire (`loadRouteMinutes`) ; si elle manque, la modale dit la cause, propose « Réessayer le calcul » (quand l'itinéraire a échoué) et l'enregistrement ne part pas. Questions à cocher, recommandation retenue. |
| D98 | 2026-12-04 | Sur quelle période un export porte-t-il ? (piège 7 : durée et taille de la réponse d'une fonction Vercel, 4,5 Mo au plus) | **Aucun champ en plus** : un seul bouton « Exporter » (D92), aux filtres de l'écran. Avec la date du filtre, ce jour-là seulement (même ancien) ; sans date, les 12 derniers mois, depuis minuit, heure de Paris, il y a un an jour pour jour (trajets : départ depuis cette date, trajets à venir compris ; journal : écrit depuis cette date). **5 000 lignes au plus** : au-delà, 400 `EXPORT_TOO_LARGE` avec le nombre et quoi faire, et le reste se filtre dans Excel. Questions à cocher, recommandation retenue. |
| D99 | 2026-12-04 | Défaut 19, relevé à l'essai de l'étape 6 : où placer sa correction ? | **Une étape 7 courte**, dans ce chantier, après la validation et le commit de l'étape 6 : test d'abord, commit à part, étape 6 inchangée. Plutôt que dans l'étape 6 avant son commit (l'essai déjà fait ne l'aurait pas couverte) ou en dette connue. Questions à cocher, recommandation retenue. |
| D100 | 2026-12-04 | Défaut 19 : sans la recherche de sa valeur de départ, que montre la liste quand on clique dans le champ sans rien taper ? (question de l'agent au début de l'étape 7 : `onFocus` ouvrait la liste dès deux caractères dans le champ, et elle y montrait le résultat de la recherche inutile) | **(a) Elle ne s'ouvre qu'après une frappe** : fermée tant que le texte du champ vient du composant (valeur de départ, nom réécrit après un choix) ; ouverte dès deux caractères tapés, comme avant, et rouverte au clic sur une frappe déjà faite. Plutôt que de garder la condition d'avant, qui aurait dit « Aucun utilisateur trouvé » sans qu'aucune recherche ne soit partie. Questions à cocher, recommandation retenue. |

### 2.2. À trancher au début de l'étape concernée

Aucune question ouverte : Q7 et Q8 sont tranchées (D95, D96) ; le défaut 19, relevé à l'essai de l'étape 6, est
placé à l'étape 7 (D99), où la question de la liste est tranchée (D100).

---

## 3. Point de départ (relevé du 2026-12-03)

**Dépôt.** `dev-claude` sur `4c0b062`, égal à `origin/dev-claude` et à `origin/main` ; arbre propre avant ce plan.
Aucun code touché à l'étape 0 : tests non relancés (467 verts au dernier relevé, étape 1 du P-05).

**Production**, relue sans session (requêtes publiques) : `/login` 200, bouton « Se connecter avec l'Espace
Admission », lien « Ouvrir l'Espace Admission » ; `/api/auth/providers` : `portail`, `"name":"Espace Admission"` ;
CSP `form-action 'self' https://espace-admission.vercel.app`.

**Base de production** (branche Neon `main`, `SELECT` seul) : 6 trajets, dont 2 allers simples prévus, 3 annulés et
1 aller-retour prévu ; **aucun trajet vers une adresse « Autre »** (défaut 1 : aucune donnée à corriger ce jour).

**MCP Vercel** : `list_deployments` répond **403** (« Not authorized … scope em-normandie1 ») : l'accès du MCP à
l'équipe est perdu. Le propriétaire le réautorise avant la première livraison (l'outil `authorize_team_access`
rend un lien à lui montrer).

### 3.1. Demande 10 : déjà faite

Faite le 2026-11-10 (chantier P-05, commit `807b985`), en ligne, vérifiée ci-dessus. Aucun texte visible du code
ne dit plus « portail » (`git grep` : seuls des commentaires et des noms techniques, G27). Si le propriétaire voit
encore « portail » à la connexion, il dit sur quel écran. Ce peut être une page de l'Espace Admission lui-même :
elle ne nous appartient pas (G25), et c'est l'agent du portail qui la change.

### 3.2. Ce que fait le code pour chaque demande

| Demande | Aujourd'hui | Fichiers |
|---|---|---|
| 1. KPI | Libellés « Flotte Totale », « Disponibles », « En Trajet », « Indisponibles » | `src/components/dashboard/FleetOverview.tsx` l. 31, 43, 55, 67 |
| 2. Calendrier cliquable | Un trajet est un simple bloc, sans lien. La page du trajet a déjà « Rejoindre ce trajet » | `src/components/vehicles/VehicleCalendar.tsx` l. 180-200 (semaine), 266-282 (mois) ; `src/components/trips/PassengerList.tsx` l. 132-139 |
| 3. Admin Trajets | La route renvoie déjà les passagers en entier (`include passengers`) et sait filtrer par `vehicleId`. L'écran n'affiche que leur nombre, et ne propose pas le filtre | `src/app/admin/trips/page.tsx` l. 92-127, 298-302 ; `src/app/api/admin/trips/route.ts` l. 20, 33-35, 57 |
| 4. Encart bleu | `nextTrip` ne porte que `id`, `departureTime`, `destination` ; affiché « Vers X le date » | `src/lib/services/vehicle-service.ts` l. 29-33, 365-373, 408-417 ; `src/components/dashboard/VehicleCard.tsx` l. 53-81 ; `src/hooks/use-vehicles.ts` l. 26-30 |
| 5. Heure estimée | Calculée au clic sur « Rechercher » (`/api/geo/directions`), affichée seulement dans le récapitulatif | `src/components/trips/StepSearch.tsx` l. 151-178 ; `src/components/trips/StepConfirm.tsx` l. 221-232, 268-279 |
| 6. Prochain départ | La recherche propose déjà des covoiturages : même campus, ±2 h, places libres (filtre de destination inopérant : défaut 2) | `vehicle-service.ts` `getSuggestedTrips` l. 288-328 ; `src/app/api/vehicles/availability/route.ts` ; `src/components/trips/TripWizard.tsx` l. 103-131 |
| 7. Réserver depuis le calendrier | L'assistant ne lit que `originCampusId` dans l'adresse ; le formulaire n'a ni date ni heure de départ préremplies | `src/app/trips/new/page.tsx` l. 12-14 ; `StepSearch.tsx` l. 18-27, 67-89 |
| 8. Filtre par voiture | `GET /api/trips` accepte déjà `vehicleId` ; la page ne propose que statut, campus et date. Le schéma ne dit pas si une boîte est manuelle ou automatique | `src/app/trips/page.tsx` l. 67-92 ; `src/app/api/trips/route.ts` l. 25, 38 ; `prisma/schema.prisma` (modèle `Vehicle`) |
| 9. Export | Rien. Le journal se lit par `getAuditLogs`, page par page | `src/app/api/admin/audit/route.ts` ; `src/lib/services/audit-service.ts` ; `src/app/admin/audit/page.tsx` |

---

## 4. Défauts relevés (2026-12-03)

Tous vérifiés dans le code ; les défauts 2 et 5 figuraient déjà au mémo §5 (« relevés à l'étape 3, non corrigés »).

| # | Défaut | Où | Effet | Étape |
|---|---|---|---|---|
| 1 | Une destination « Autre adresse » s'enregistre en **`ROUND_TRIP`** au lieu de `ROUND_TRIP_OTHER`, **sans coordonnées** (`destinationOtherLat/Lng` jamais envoyées) | `StepConfirm.tsx` l. 79-104 (type l. 81) | Le calendrier du véhicule affiche une destination vide pour ces trajets (`vehicles/[id]/calendar/page.tsx` l. 70 ne lit le libellé que pour `ROUND_TRIP_OTHER`) ; la modale admin montre « Aller-retour » au lieu d'« Aller-retour prolongé ». Aucun trajet touché en production ce jour (§3) | 3 |
| 2 | Les **covoiturages suggérés ignorent la destination** : l'assistant n'envoie pas `destinationCampusId` | `StepSearch.tsx` l. 192-200 ; `getSuggestedTrips` l. 300-301 | Tout trajet du campus à ±2 h est proposé comme « correspondant à vos critères », quelle que soit sa destination. S'y ajoutent les trajets déjà partis (fenêtre de −2 h) et ceux que l'on conduit ou où l'on est déjà inscrit | 3 |
| 3 | **Itinéraire en échec compté 1 h**, sans le dire | `StepSearch.tsx` l. 159 (`durationMin \|\| 60`) | Sur un 429 (20 calculs par minute et par personne, D44) ou un 502, la réservation part avec une arrivée fausse, et les conflits se calculent sur un créneau faux | 3 |
| 4 | Erreur de la recherche de véhicules : **le message du serveur est perdu** (`fetch` direct au lieu de `fetchJson`) | `StepSearch.tsx` l. 202-203 | Toujours « Erreur lors de la recherche des véhicules. », jamais la cause | 3 |
| 5 | Le bouton **« Réserver » d'une carte de véhicule passe `vehicleId`, que l'assistant ignore** | `VehicleCard.tsx` l. 78 ; `trips/new/page.tsx` l. 12 | Le véhicule n'est pas présélectionné : il faut le retrouver dans les résultats | 4 |
| 6 | **Calendrier du véhicule incomplet** : il lit `/api/trips?vehicleId=…&status=upcoming` sans limite, donc les **20 premiers** trajets à venir (limite par défaut de la route) ; `upcoming` veut dire « départ ≥ maintenant », d'où **ni le trajet en cours ni les passés** | `vehicles/[id]/calendar/page.tsx` l. 27-30 ; `api/trips/route.ts` l. 29, 48-49 | Calendrier faux dès le 21e trajet, sans le dire ; semaine courante sans le trajet en cours | 1 |
| 7 | **Page Trajets : 20 trajets au plus**, sans pagination ni mention | `trips/page.tsx` l. 30-39 ; `api/trips/route.ts` l. 29 | Les trajets suivants sont invisibles | 5 |
| 8 | **Page Trajets : campus d'arrivée du retour vide** sur les cartes d'aller-retour : `GET /api/trips` n'inclut pas `returnCampus` | `api/trips/route.ts` l. 69-74 ; `TripCard.tsx` l. 92 | Ligne de retour sans lieu d'arrivée | 5 |
| 9 | **Accueil : un trajet en cours disparaît de « Mes trajets à venir »** (`status=upcoming`, départ ≥ maintenant) | `use-trips.ts` l. 82 ; `UpcomingTrips.tsx` l. 39-40 | Pendant son trajet, le conducteur ne le voit plus ; le badge « En cours » prévu par la carte ne s'affiche jamais | 2 |
| 10 | **Filtres par date au fuseau du serveur** (UTC sur Vercel) : `setHours` sur une date analysée en UTC | `api/trips/route.ts` l. 54-63 ; `api/admin/trips/route.ts` l. 37-46 | Un trajet entre 0 h et 1 h (2 h l'été), heure de Paris, est rangé à la veille | 5 |
| 11 | **Date minimale de la recherche calculée en UTC** (`toISOString`) | `StepSearch.tsx` l. 281, 319 | Entre 0 h et 1 h (2 h l'été), la veille reste proposée | 3 |
| 12a | Vue Semaine : un trajet avant 6 h ou après 23 h est **coupé sans le signaler** | `VehicleCalendar.tsx` l. 163-174 | Heure de départ ou de fin trompeuse | 1 |
| 12b | Statut `fully_booked` compté dans les KPI, **jamais calculé** (code mort) | `FleetOverview.tsx` l. 17 ; `vehicle-service.ts` l. 26, 392-401 | Aucun, sinon de la confusion | 1 |
| 12c | Admin Trajets : le filtre « Planifiés/En cours » **compte aussi les terminés** (tout ce qui n'est pas annulé) | `admin/trips/page.tsx` l. 97 ; `api/admin/trips/route.ts` l. 25-31 | Libellé faux | 1 |
| 12d | Carte de la page Trajets : badge **« Passé » dès le départ**, même pendant le trajet | `TripCard.tsx` l. 35-39 | Un trajet en cours paraît fini | 5 |
| 13 | *Relevé à l'étape 3.* La **modale admin d'un trajet compte 1 h** quand l'itinéraire échoue, sans le dire (le défaut 3, ailleurs), et **appelle `/api/geo/directions` dès son ouverture** | `AdminEditTripModal.tsx` l. 160-165 | Arrivée fausse enregistrée par un admin ; un appel à quota à chaque ouverture | 6 (D90 ; corrigé selon D97) |
| 14 | *Relevé à l'essai de l'étape 3.* L'**autocomplétion des adresses « Autre » affiche parfois les communes d'une frappe précédente** : les réponses arrivent dans le désordre et la dernière arrivée l'emporte | `use-geo.ts` (`useAddressAutocomplete`) ; `AddressAutocomplete.tsx` | En tapant « Rouen », la liste proposait Routot, Rou-Marson… et pas Rouen | 4 (D89) |
| 16 | *Relevé à l'essai de l'étape 4* (numéroté 16 dans la question posée au propriétaire ; le 15 n'existe pas). La **position d'un véhicule préfère tout aller-retour fini à un aller simple fini plus tard** : une seule requête triée par l'arrivée du retour, vide pour un aller simple (`NULLS LAST`) | `vehicle-service.ts` (`getVehiclePosition`) | Le 17 décembre à 13 h, la 308 était dite à Caen (aller-retour du 12 au 14) au lieu du Havre (aller simple fini à 12 h 15) : la recherche, la revérification à l'écriture (D62) et le campus proposé se trompaient. Vu sur la branche `dev` (données fictives) ; base de production relue (`SELECT`) : aucun véhicule touché ce jour | 4 (D91) |
| 17 | *Relevé à l'étape 5, dans les lignes du défaut 10.* Sur `GET /api/trips`, le **filtre de date remplaçait celui du statut** (`where.departureTime` écrit deux fois) ; une date illisible était **ignorée en silence** (liste non filtrée), sur les deux routes | `api/trips/route.ts` (ancien code l. 66-83) ; `api/admin/trips/route.ts` | « À venir » et aujourd'hui montrait aussi les trajets déjà partis ce jour-là | 5 (corrigé avec le défaut 10, validé avec l'étape) |
| 18 | *Relevé à l'étape 5.* Le **calendrier du filtre « Date du trajet »** de la page Trajets refusait les jours passés (réglage par défaut du sélecteur, fait pour réserver), alors que la page propose « Passés » et « Tous » ; celui de l'admin les accepte déjà | `trips/page.tsx` (`DatePickerInput` sans `allowPastDates`) | Impossible de filtrer un jour passé | 5 (corrigé, validé avec l'étape) |
| 19 | *Relevé à l'essai de l'étape 6.* La **recherche de collègues cherche sa propre valeur de départ** : `query` part de `defaultValue` (« Antonin Parédé (aparede@…) »), et la recherche suit 300 ms après ; de même après chaque choix (`handleSelect` réécrit « nom (adresse) »). La modale admin d'un trajet interroge donc l'annuaire du portail **à chaque ouverture** (vu : `GET /api/users/search?q=…` à l'ouverture, 503 sur le poste, l'annuaire étant fermé sur le client `dev`) | `src/components/ui/UserSearchAutocomplete.tsx` l. 41-58, 80-84 | Un appel à l'annuaire (30 par minute et par personne, D44 ; 120 par minute pour toutes les applications) à chaque ouverture et à chaque choix, pour rien (la liste ne s'ouvre qu'à la frappe ; en fait, `onFocus` l'ouvrait aussi, d'où D100) | 7 (D99 ; corrigé, D100) |

---

## 5. Pièges connus

1. **Vitest sans DOM** (§0) : la logique d'un écran va dans une fonction pure, testée.
2. **`npm test` par PowerShell** ; sous Bash, Vitest échoue sur tous les fichiers (casse du lecteur).
3. **Toute route nouvelle** (prochain départ, export, position à une date…) s'inscrit dans
   `tests/helpers/access-policy.ts`, faute de quoi `npm test` échoue ; elle passe par `requireAuthSession()` ou
   `requireAdminSession()` (règle 9) et figure dans l'architecture §4.
4. **Itinéraires** (demande 5, défaut 3). La règle 7 interdit tout appel à quota sans accord, et les tests ne
   touchent jamais le réseau. `/api/geo/directions` est limitée à 20 calculs par minute et par personne (D44).
   L'heure estimée « en direct » se calcule donc **une fois par paire départ-destination**, mise en mémoire ; un
   changement d'heure se recalcule localement, sans appel. En production, sans `ORS_API_KEY`, la durée est une
   estimation à vol d'oiseau (mémo §5). Lors de l'essai sur le poste, couper OpenRouteService dans la page.
5. **Fuseau horaire** (défauts 10 et 11, demandes 6, 7 et 9). Le serveur tourne en UTC sur Vercel, et Paris est à
   UTC+1 l'hiver, UTC+2 l'été. Tout « jour » calculé côté serveur se calcule en `Europe/Paris`. `date-fns` v4 n'a
   pas les fuseaux sans `@date-fns/tz` : ajouter une dépendance est une décision à poser, sinon `Intl`. Tester
   une date d'hiver et une date d'été.
6. **Préremplir n'est jamais réserver** (demandes 4 et 7, défaut 5). Les paramètres de l'adresse se valident :
   un identifiant inconnu ou une date illisible s'ignore. Le véhicule présélectionné repasse par la recherche
   (`getAvailableVehicles`), puis par la revérification à l'écriture (`assertVehicleBookable`, D62). Un bouton
   ou un créneau affiché « libre » n'est qu'une indication : le serveur décide.
7. **Données personnelles** (demandes 3 et 9). Noms et adresses sont visibles de tout connecté (cas limite 7, D45,
   accepté). Un export, lui, les fait sortir de l'application : admin seulement, et il faut **neutraliser les
   formules**. Une cellule qui commence par `=`, `+`, `-`, `@`, une tabulation ou un retour chariot se préfixe
   d'une apostrophe. Le volume se borne par une période, car la durée d'une fonction Vercel est limitée.
8. **Migration** (Q6, Q8) : rédigée à la main, additive, sur accord du propriétaire. Elle s'applique sur la
   branche Neon `main` puis `dev`, **avant** le code qui en dépend (mémo §2 et §4.1 point 4). Le port 5432 est
   fermé sur le réseau de l'entreprise (partage de connexion). Une migration ne se modifie plus une fois
   appliquée.
9. **Revenir en arrière** (mémo §4.3) : les déploiements d'avant le 2026-11-10 sont inutilisables. Corriger en
   avant.
10. **Essai réel** : l'annuaire est fermé sur le client `dev` (503 attendu), donc les ajouts de passagers par
    recherche ne se rejouent qu'en production. L'agent ne se connecte jamais lui-même et ne crée aucun compte.

---

## 6. Étapes

### Étape 0 — Analyse et plan, sans code (2026-12-03)

- [x] Code lu pour chaque demande (§3.2) ; production et base relues en lecture seule (§3).
- [x] Classement en trois niveaux proposé, puis validé par le propriétaire (D77).
- [x] Défauts relevés et vérifiés (§4) ; leur place dans les étapes (D78).
- [x] Questions à trancher listées avec leur recommandation (§2.2).
- [x] Plan écrit ; index [`docs/README.md`](../README.md) ; `CLAUDE.md` (« Phase en cours »).
- [x] Validation du propriétaire ; commit à part, à sa demande. *Validée le 2026-12-03 (« Validée, commiter »).*

### Étape 1 — Accueil, calendrier, admin Trajets (demandes 1, 2, 3 ; défauts 6, 12a, 12b, 12c)

Aucune question à poser : tout est décidé.

- [x] **KPI** (demande 1) : « Actuellement disponibles », « Actuellement en trajet », « Actuellement
  indisponibles » ; « Flotte totale » ne change pas, car ce n'est pas un état. Libellés à montrer au compte rendu.
  *Fait ; « Flotte Totale » s'écrit désormais « Flotte totale ». Compte dans `computeFleetStats` (fonction pure,
  `tests/fleet-stats.test.ts`).*
- [x] **Défaut 12b** : retirer `fully_booked`, jamais calculé (types, badge, KPI), ou dire au compte rendu pourquoi
  il reste. *Retiré des deux types (`vehicle-service.ts`, `use-vehicles.ts`), du badge « Complet » et des KPI.*
- [x] **Calendrier cliquable** (demande 2) : chaque trajet, en vue Semaine comme en vue Mois, est un lien vers
  `/trips/[id]`, utilisable au clavier. « +n autres » en vue Mois : mener au jour, ou à la vue Semaine de ce jour.
  *`Link` (`prefetch={false}` : un mois peut porter des dizaines de liens), contour au focus, `aria-label` (trajet,
  horaires, conducteur) ; « +n autres » ouvre la vue Semaine de ce jour. Feuille `components/vehicles/vehicles.css`.*
- [x] **Défaut 6** : le calendrier charge les trajets **de la période affichée**, trajet en cours et trajets passés
  compris, sans limite de 20. Par exemple, `from` et `to` validés sur `GET /api/trips`, ou une route dédiée
  (piège 3). Tests du filtre (avec `where-matcher`). *`from` et `to` sur `GET /api/trips` (aucune route nouvelle,
  la garde ne change pas) : chevauchement de `[from, to)`, combiné par `AND` ; 400 si la période est invalide. La
  page tient la vue et la date, charge 100 trajets par période au plus et dit s'il y en a davantage.*
- [x] **Défaut 12a** : un trajet coupé par la grille de 6 h à 23 h le signale (heure réelle affichée, flèche).
  *« ▲ depuis 05:30 », « ▼ jusqu'à mer. 01:00 », coin droit du côté coupé ; un trajet tout entier avant 6 h ou après
  23 h, auparavant invisible (hauteur négative), s'affiche au bord avec ses deux heures. `layoutWeekTripBlock`.*
- [x] **Admin Trajets** (demande 3) : les passagers se voient dans la ligne, en liste dépliable ou en bulle (nom,
  adresse, « Inscrit » ou « Ajouté par le conducteur »). Filtre par véhicule : liste des véhicules (plaque et nom),
  sur `vehicleId`, que la route accepte déjà. La pagination revient à la page 1 quand le filtre change.
  *Liste dépliable sous la ligne (bouton au nombre de passagers, `aria-expanded`), avec les places occupées.*
- [x] **Défaut 12c** : le libellé du filtre de statut dit ce qu'il filtre (« Non annulés »), ou bien le filtre
  distingue à venir, en cours et terminés. *« Non annulés » ; le filtre serveur ne change pas.*
- [x] Fin d'étape (§0). *501 tests verts (30 fichiers), `tsc` 0, lint 0, build puis `tsc` 0 ; essai réel ;
  architecture, mémo §5, `CLAUDE.md`, journal.*

### Étape 2 — L'encart bleu de l'accueil (demande 4 ; défaut 9)

- [x] Poser Q1 et Q2. *Recommandations retenues : D79 (le bouton mène à la page du trajet), D80 (« Réserver un autre
  trajet » seulement avec l'encart).*
- [x] `nextTrip` enrichi dans `getAllVehiclesWithPositions` et dans son type client : origine, destination, type,
  départ, fin (arrivée de l'aller, ou du retour pour un aller-retour), places restantes ; si Q1 = (b), droit de
  rejoindre pour l'appelant, calculé par `canJoinAsPassenger`. Tests du service (client Prisma simulé).
  *Avec Q1 = (a) aussi, le serveur calcule `callerRole` et `canJoin` (`canJoinAsPassenger` et pas déjà passager)
  pour l'appelant de la session : il faut bien savoir quand cacher le bouton. S'y ajoutent `returnTo`,
  `estimatedArrivalTime` et `returnDepartureTime`, pour la ligne du retour, et `driverName` (D81 ; jamais
  l'adresse). Les passagers ne sont lus que par `userSub` et `addedBy`, et jamais rendus.
  `tests/vehicle-next-trip.test.ts`.*
- [x] Affichage du type « Le Havre → Caen · mer. 17 déc., 9 h 00 → 18 h 30 », avec le retour s'il y en a un.
  Mise en forme dans une fonction pure, testée. *Revu à l'essai, à la demande du propriétaire (D81) : la forme du
  plan mêlait l'aller et le retour. `describeNextTrip` ([next-trip.ts](../../src/lib/utils/next-trip.ts)) écrit
  « Prochain trajet · Aller-retour », puis « Aller · Caen → Paris · ven. 4 déc., 7 h 00 → 9 h 45 » et « Retour ·
  Paris → Caen · ven. 4 déc., 18 h 00 → 20 h 45 » (jour de l'arrivée redit s'il change), « Conducteur : vous » ou
  son nom, places restantes et « Vous êtes passager de ce trajet » ; espaces insécables, flèche liée à l'heure
  d'arrivée. `tests/next-trip-display.test.ts`, vert aussi en UTC et à New York.*
- [x] Bouton **« Devenir passager »** selon Q1 : caché quand le trajet est complet ou parti, et quand l'appelant
  en est le conducteur ou déjà passager. *Tout l'encart est un lien vers `/trips/[id]` (D81) ; il finit par
  « Devenir passager » (en forme de bouton) quand le serveur le permet et que le trajet n'est pas parti
  (`showJoinButton`, même avant la relecture suivante de la flotte, 30 s), par « Voir le trajet » sinon
  (`nextTripLinkLabel`).*
- [x] « Réserver » → **« Réserver un autre trajet »** selon Q2. *`bookButtonLabel` ; aussi sur le bouton désactivé
  d'une voiture indisponible qui a un prochain trajet. Le défaut 5 (`vehicleId` ignoré) reste à l'étape 4.*
- [x] **Défaut 9** : un trajet en cours reste dans « Mes trajets à venir », avec son badge « En cours » (filtre sur
  la fin du trajet, et non plus sur le départ). Attention : `status=upcoming` sert aussi la page Trajets et, avant
  l'étape 1, le calendrier. Changer son sens ou ajouter une valeur, mais le dire et le tester. *Valeur ajoutée :
  `status=unfinished` (fin après maintenant, `tripNotEndedWhere`, combiné par `AND` avec « mes trajets » et une
  période) ; `upcoming` garde son sens, donc la page Trajets (« À venir ») ne change pas : elle n'y montrerait que
  des trajets qu'on ne peut plus rejoindre, avec le badge « Passé » du défaut 12d.*
- [x] Fin d'étape (§0). *538 tests verts (32 fichiers), `tsc` 0, lint 0 ; build avec une base factice puis `tsc` 0,
  rejoués après la retouche D81 (serveur arrêté par le propriétaire) ; essai réel ; architecture, mémo §5,
  `CLAUDE.md`, journal.*

### Étape 3 — L'étape Recherche de la réservation (demandes 5 et 6 ; défauts 1, 2, 3, 4, 11)

- [x] Poser Q3 et Q4. *Recommandations retenues : D82 (l'heure reste dans le récapitulatif), D83 (prochain
  covoiturage), D84 (vers la destination choisie), D85 (à partir du jour saisi, sinon maintenant).*
- [x] **Heure estimée** (demande 5) : la durée se lit une fois par paire départ-destination (piège 4).
  « Arrivée estimée : 11 h 45 » s'affiche sous l'heure de départ, « Retour estimé : 19 h 10 » sous l'heure de
  retour, et se recalcule à chaque changement d'heure. Le contrôle « retour après l'arrivée » s'affiche avant le
  clic. Calcul dans une fonction pure, testée. Récapitulatif selon Q3. *Libellés précisés pour lever
  l'ambiguïté (D81) : « Arrivée estimée à Paris : 9 h 45 » sous le départ, « Arrivée estimée à Caen : 20 h 45 »
  sous le retour (« Retour estimé » pouvait se lire comme le départ du retour), le jour redit s'il change, et
  « Trajet d'environ 2 h 45 ». `estimateTrip` ([trip-estimate.ts](../../src/lib/utils/trip-estimate.ts)) ; durée
  lue par `loadRouteMinutes` ([route-duration.ts](../../src/lib/utils/route-duration.ts)), en mémoire de la page,
  par SWR sans relecture. Récapitulatif (D82) : « mar. 8 déc., 10 h 00 » puis « Arrivée estimée à Le Havre :
  10 h 55 », de même pour le retour. `tests/trip-estimate.test.ts`, `tests/route-duration.test.ts`.*
- [x] **Défaut 3** : si la durée n'a pas pu être calculée, l'écran le dit. Jamais d'heure d'arrivée inventée en
  silence. Proposer au compte rendu : bloquer la recherche, ou continuer avec un avertissement. *Sous l'heure de
  départ : « L'heure d'arrivée ne peut pas être estimée : la durée du trajet n'a pas pu être calculée (cause du
  serveur). » et « Réessayer le calcul ». La recherche est **bloquée** tant que la durée manque : rien d'inventé
  (D86, choix du propriétaire au compte rendu).*
- [x] **Prochain départ disponible** (demande 6) selon Q4 : une fonction serveur, avec une route ou un paramètre
  (piège 3), testée (`where-matcher`). L'affichage montre le trajet, avec un lien vers lui, ou rien s'il n'y en a pas.
  *`getNextDeparture` et `GET /api/trips/next-departure` (garde `requireAuthSession`, inscrite dans la politique
  d'accès) ; `nextDepartureFrom` (D85) ; affiché sous le formulaire par `CarpoolTripCard`, écrit comme l'encart
  de l'accueil (D81), toute la carte menant au trajet. `tests/carpool-suggestions.test.ts`. **Retiré à l'étape 4**
  (D92), avec sa route et ses tests, à la demande du propriétaire.*
- [x] **Défaut 2** : l'assistant envoie `destinationCampusId`. `getSuggestedTrips` écarte les trajets déjà partis,
  ceux que l'appelant conduit et ceux où il est déjà inscrit. Tests. *Une adresse « Autre » envoie
  `destinationOtherLabel`, comparé au libellé ; sans destination, aucune suggestion. Filtre commun
  `carpoolWhere`. Chaque suggestion dit désormais son jour et ses heures (forme de l'encart, `CarpoolTripCard`) :
  avant, elle n'en disait aucune. `where-matcher` sait `none` / `some` / `every` ; `findManyOrderedIn` trie.*
- [x] **Défaut 1** : une adresse « Autre » part en `ROUND_TRIP_OTHER`, avec ses coordonnées. Le corps de la requête
  se construit dans une fonction pure, testée. Vérifier l'affichage de ces trajets dans le calendrier, le détail,
  les cartes et la modale admin. Avant la livraison, relire la base (`SELECT`) : s'il y a des trajets à corriger,
  c'est une écriture, donc sur accord. *`buildCreateTripPayload` ([trip-request.ts](../../src/components/trips/trip-request.ts)),
  rejoué contre `createTripSchema`. Affichage de `demo-t13` vérifié (calendrier, détail, modale admin « Aller-retour
  prolongé », suggestion). Base de production relue le 2026-12-03 : 6 trajets, aucun « Autre », rien à corriger.*
- [x] **Défaut 4** : la recherche de véhicules lit la route par `fetchJson` et affiche le message du serveur.
  *`fetchAvailability` ; vu à l'essai : « Les dates doivent être au format ISO 8601. ».*
- [x] **Défaut 11** : la date minimale se calcule à la date locale (piège 5). *`todayLocalDate`
  ([local-datetime.ts](../../src/lib/utils/local-datetime.ts)).*
- [x] Fin d'étape (§0). *625 tests verts (36 fichiers ; heure estimée verte aussi en UTC et à New York), `tsc` 0,
  lint 0 (0 aussi sans configuration en ligne), build avec une base factice puis `tsc` 0 ; essai réel ;
  architecture, mémo §5, `CLAUDE.md`, journal.*

### Étape 4 — Réserver depuis le calendrier (demande 7 ; défauts 5, 14 et 16)

- [x] Poser Q5. *Recommandations retenues : D87 (clic sur un créneau libre), D88 (campus lu une fois, expliqué ;
  l'explication est retirée par D92), D89 (défaut 14 à cette étape), D90 (défaut 13 à l'étape 6). Défaut 16, relevé
  à l'essai : D91. Remarque du propriétaire à l'essai : D92 (moins de texte, prochain départ retiré).*
- [x] **Retouche D92** (remarque du propriétaire à l'essai). *Retirés de `/trips/new` : l'explication de l'encart
  d'accueil, l'encart des raisons et « Partir de … », le « Prochain départ disponible » ; côté serveur,
  `vehicleId` et `requestedVehicle` de `GET /api/vehicles/availability` (route et `trip-request.ts` revenus à leur
  état d'avant l'étape), `describeRequestedVehicle`, `getNextDeparture`, `GET /api/trips/next-departure`,
  `nextDepartureFrom`, et leurs tests.*
- [x] **Préremplissage de l'assistant par l'adresse** : `vehicleId`, `originCampusId`, date, heure. Lecture
  validée dans une fonction pure, testée (piège 6). *`parseBookingPrefill`
  ([booking-prefill.ts](../../src/lib/utils/booking-prefill.ts)) : identifiants de 64 caractères au plus (lettres,
  chiffres, `-`, `_`) ; `date` en AAAA-MM-JJ, vraie date, pas avant aujourd'hui (date locale) ; `time` en HH:MM,
  avec une date seulement, à venir, et qui existe (l'heure que saute le passage à l'heure d'été est ignorée) ;
  toute autre valeur est ignorée sans message. `buildBookingHref` écrit le lien du calendrier ; le bouton
  « Réserver » d'une carte du tableau de bord passait déjà `vehicleId` et `originCampusId` (inchangé), que l'assistant
  lit désormais. L'assistant préremplit date, heure et campus
  (`initialCampusChoice` : le campus voulu s'il existe, la destination sur un autre campus), et l'heure estimée
  s'affiche aussitôt. Préremplir ne réserve rien : la recherche puis « Confirmer » restent à faire.*
- [x] **Défaut 5** : le véhicule demandé est mis en avant dans les résultats s'il est libre ; sinon l'écran le dit,
  avec la raison si elle est connue. La recherche n'est jamais sautée. *Libre, il vient en tête des résultats avec
  « Véhicule demandé » (`orderVehicles`, [requested-vehicle.ts](../../src/components/trips/requested-vehicle.ts)).
  **La raison n'est plus dite** (D92, choix du propriétaire à l'essai) : la première version l'affichait dans un
  encart (maintenance, ailleurs avec « Partir de … », déjà réservé avec le trajet), retiré avec son code serveur.
  `assertVehicleBookable` décide toujours à l'écriture.*
- [x] **Campus de départ** : celui où sera le véhicule à la date choisie, lu côté serveur (`getVehiclePosition`
  à cette heure). Une route ou un paramètre (piège 3), testé. *`getVehiclePositionAt` et
  `GET /api/vehicles/[id]/position?at=…` (garde `requireAuthSession`, politique d'accès ; `at` absent : maintenant ;
  illisible : 400 sans lecture ; véhicule inconnu : 404, et l'assistant l'ignore sans message). Lu une fois à
  l'ouverture (D88) : à l'heure du lien, au début du jour en vue Mois (`positionInstant`), ou maintenant. L'encart
  au-dessus du formulaire dit seulement « Véhicule demandé : Peugeot 308 Grise (AB-123-CD) » (D92 ; il expliquait
  aussi le campus proposé).*
- [x] **Créneaux cliquables** selon Q5 : seulement les créneaux futurs, hors trajet et hors indisponibilité.
  Fonction pure, testée (ce n'est qu'une indication : le serveur décide). *`canStartAt`, `weekDaySlots`,
  `isDayBookable` ([calendar-slots.ts](../../src/lib/utils/calendar-slots.ts)) : un départ à `s` se propose s'il est
  à venir, si aucun trajet ne part au plus tard à `s + battement` en finissant après `s` (un trajet occupe
  `[départ, fin)`, le nouveau au moins `[s, s + battement]`, sa fin n'étant pas connue), et si aucune
  indisponibilité ne commence au plus tard à `s + battement` sans être finie à `s`. Vue Semaine : un lien par
  demi-heure libre de 6 h à 22 h 30, « + 10 h 00 » au survol et au focus ; vue Mois : la case d'un jour où une
  demi-heure au moins est libre, « + » dans le coin au survol. Le battement vient de `GET /api/vehicles/[id]`
  (`bufferMinutes`). Aucun lien tant que les trajets se chargent, ni si la période en compte plus de 100.*
- [x] **Défaut 14** (D89). *`autocompleteQuery` et `autocompleteReducer`
  ([address-autocomplete.ts](../../src/lib/utils/address-autocomplete.ts)), employés par `useAddressAutocomplete`
  ([use-geo.ts](../../src/hooks/use-geo.ts)) : une réponse ne s'affiche que si elle répond à la dernière recherche
  envoyée ; la requête part 300 ms après la dernière frappe, à trois caractères au moins, et une recherche
  identique à une espace près ne repart pas.*
- [x] **Défaut 16** (D91, relevé à l'essai). *`getVehiclePosition` lit le dernier aller simple fini et le dernier
  aller-retour fini (deux requêtes), et garde le plus récent. `where-matcher` trie désormais comme PostgreSQL
  (`{ sort, nulls }`, `findFirstOrderedIn`), ce qui fait voir le défaut dans les tests.*
- [x] Fin d'étape (§0). *716 tests verts (41 fichiers ; toute la suite verte aussi en UTC et à New York), `tsc` 0,
  lint 0 (0 aussi sans configuration en ligne, client généré exclu), build avec une base factice (serveur arrêté)
  puis `tsc` 0 ; essai réel ; architecture, mémo §5, `edgecase.md` (cas 14), `CLAUDE.md`, journal. Après la
  retouche D92 : 674 tests verts (41 fichiers, aussi en UTC et à New York), `tsc` 0, lint 0, build avec une base
  factice puis `tsc` 0.*

### Étape 5 — Page Trajets (demande 8 ; défauts 7, 8, 10, 12d)

- [x] Poser Q6. *Q6 = (b), véhicule seulement, sans boîte de vitesses (D93) ; défaut 7 par « Afficher plus » (D94).*
- [x] ~~Si Q6 = (a) : migration additive (type `Transmission`, colonne facultative sur `vehicles`)…~~ *Sans objet
  (D93) : aucune migration, aucun champ dans l'admin.*
- [x] **Filtre par véhicule** sur la page Trajets (`vehicleId`, déjà accepté par la route). *« Véhicule » entre le
  campus et la date ; options écrites par `vehicleFilterOptions` ([trip-list.ts](../../src/lib/utils/trip-list.ts)),
  que l'admin emploie aussi (même libellé, même tri). « Réinitialiser les filtres » le remet à « Tous ».*
- [x] **Défaut 7** : pagination, ou « Afficher plus », avec le nombre total. *D94 : tranches de 20 par
  `useSWRInfinite` (`tripsPageKey`), total en tête (`tripCountLabel` : « 13 trajets », « 1 trajet »), « Afficher
  plus » tant que la dernière tranche lue n'est pas la dernière ; un trajet qui glisse d'une tranche à l'autre
  n'apparaît qu'une fois (`mergeTripPages`). Une erreur sur la suite garde la liste et propose « Réessayer ».*
- [x] **Défaut 8** : `GET /api/trips` inclut `returnCampus`. *Et la carte lit le lieu du retour par
  `tripReturnPlace` ([trip-places.ts](../../src/lib/utils/trip-places.ts)), la règle de l'encart de l'accueil et de la
  position (le campus de départ pour un aller-retour ; le campus de retour, sinon de départ, pour une adresse
  « Autre ») ; `summarizeNextTrip` l'emploie désormais aussi. Bases `dev` et `main` relues (`SELECT`) : tous les
  allers-retours ont un campus de retour, rien à corriger.*
- [x] **Défaut 10** : les filtres par date des deux routes calculent le jour en `Europe/Paris`. Fonction pure,
  testée en hiver et en été (piège 5). *`parisDayRange` ([paris-day.ts](../../src/lib/utils/paris-day.ts), `Intl`,
  sans dépendance) : `[0 h, minuit suivant)` à Paris, journées de 23 h et 25 h aux changements d'heure ;
  `parseDepartureDay` ([trip-period.ts](../../src/lib/utils/trip-period.ts)). Avec lui, défaut 17 : la date se
  combine au statut par `AND`, et une date illisible donne 400.*
- [x] **Défaut 12d** : un trajet en cours porte « En cours », pas « Passé ». *`tripTimeBadge`
  ([trip-card.ts](../../src/lib/utils/trip-card.ts)) : « À venir », « En cours » (bleu) jusqu'à l'arrivée du
  retour, « Passé ». La carte écrit aussi ses heures comme ailleurs (D81) : « 9 h 45 », avec le jour quand il
  change (`describeTripCard`).*
- [x] **Défaut 18** (relevé à l'étape 5) : le calendrier du filtre accepte les jours passés (`allowPastDates`).
- [x] Fin d'étape (§0). *737 tests verts (44 fichiers ; toute la suite verte aussi en UTC et à New York), `tsc` 0,
  lint 0 (0 aussi sans configuration en ligne, client généré exclu), build avec une base factice (port libre) puis
  `tsc` 0 ; essai réel ; architecture, mémo §5, `CLAUDE.md`, journal. `edgecase.md` inchangé.*

### Étape 6 — Export des trajets et du journal d'audit (demande 9)

- [x] Poser Q7 et Q8. *Avec le défaut 13 et la période : D95 (CSV), D96 (pas de trace dans le journal), D97 (règle de
  D86), D98 (aucun champ, date du filtre sinon 12 mois, 5 000 lignes).*
- [x] Deux routes admin (trajets, journal), avec les filtres de l'écran et une période bornée (piège 7). Fichier en
  pièce jointe, nommé avec la date. Inscrites dans la politique d'accès (piège 3). *`GET /api/admin/trips/export` et
  `GET /api/admin/audit/export` (`requireAdminSession`), routes à part plutôt qu'un paramètre de la liste : la réponse
  est un fichier et non du JSON, l'export a ses bornes, sa garde se lit dans la table, la liste de l'écran ne change
  pas. Filtres des trajets lus par `parseAdminTripFilters` ([admin-trip-filters.ts](../../src/lib/utils/admin-trip-filters.ts)),
  que la liste emploie désormais aussi (jour de Paris, 400 si la date est illisible). `Content-Disposition:
  attachment; filename="em-drive-trajets-2026-12-04.csv"` (jour de Paris), `Content-Type: text/csv; charset=utf-8`,
  `Cache-Control: no-store`. Compte d'abord : plus de 5 000 lignes, 400 `EXPORT_TOO_LARGE` sans lire les lignes.*
- [x] Écriture des cellules dans une fonction pure, testée : formules neutralisées, guillemets, `;`, retours à la
  ligne, accents (BOM si CSV), dates à l'heure de Paris. *`csvCell`, `toCsv` ([csv.ts](../../src/lib/utils/csv.ts)) ;
  `formatParisDateTime`, `parisDate` ([paris-day.ts](../../src/lib/utils/paris-day.ts), `Intl`) ; `tripsCsv`,
  `auditCsv`, `describeAuditDetails` ([admin-export.ts](../../src/lib/utils/admin-export.ts)) : colonnes et valeurs en
  français (type, statut, inscription, action, type d'entité, détails), jamais les codes bruts ; jamais le
  commentaire d'une indisponibilité (gardé dans les détails du journal, avant et après) ; le commentaire d'un trajet
  non plus (l'écran ne le montre pas). Détails rangés dans un ordre lisible (relevé à l'essai : `jsonb` rend les clés
  courtes d'abord). `tests/admin-export.test.ts`, `tests/export-routes.test.ts`, verts aussi en UTC et à New York.*
- [x] ~~Si Q8 = (a) : migration additive (valeur d'`AuditAction`), puis une ligne d'audit par export (qui, quoi,
  quelle période ; jamais les données).~~ *Sans objet (D96) : aucune migration, aucune trace.*
- [x] Boutons « Exporter » sur `/admin/trips` et `/admin/audit`. *`ExportButton`
  ([ExportButton.tsx](../../src/components/admin/ExportButton.tsx)) : lit le fichier par `fetch` (`fetchExport`,
  [export-download.ts](../../src/lib/utils/export-download.ts)), affiche le message d'un refus, enregistre par un lien
  `blob:` (`saveFile`) ; l'adresse reprend les filtres de l'écran (`adminTripsExportUrl`, `auditExportUrl`).
  `tests/export-download.test.ts`.*
- [x] **Défaut 13** (D90, D97). *`adminDurationSource`, `adminTripEstimate`
  ([admin-trip-times.ts](../../src/lib/utils/admin-trip-times.ts), testés : `tests/admin-trip-times.test.ts`, d'abord
  contre le calcul extrait tel quel, `|| 60` compris) ; `estimateTrip` accepte une durée de retour distincte ; la
  lecture par paire sort de `StepSearch` dans le crochet `useRouteDuration` ([use-geo.ts](../../src/hooks/use-geo.ts)),
  que la modale emploie aussi ; `getDirections` (côté écran) est retiré. La modale écrit « Arrivée estimée à Paris :
  12 h 15 » comme la réservation, et remplit ses champs dès le premier rendu.*
- [x] Fin d'étape (§0) ; mémo : où vont les données exportées. *845 tests verts (48 fichiers ; toute la suite verte
  aussi en UTC et à New York), `tsc` 0, lint 0 (0 aussi sans configuration en ligne, client généré exclu), build avec
  une base factice (port libre) puis `tsc` 0, rejoués après la retouche de l'essai ; essai réel ; architecture, mémo
  (§5, données exportées), `edgecase.md` (cas 17), `CLAUDE.md`, journal.*

### Étape 7 — Recherche de collègues sans appel inutile (défaut 19, D99)

Ajoutée le 2026-12-04, après l'essai de l'étape 6. À commencer une fois l'étape 6 validée et commitée. Aucune
question à poser : la place est décidée (D99), et la règle suit l'esprit de D86 (pas d'appel à quota que
l'utilisateur n'a pas demandé).

- [x] **Tests d'abord** : la règle « faut-il interroger l'annuaire ? » sort de `UserSearchAutocomplete` dans une
  fonction pure (Vitest sans DOM, §0), vue en échec contre le comportement d'aujourd'hui puis verte : aucune
  recherche pour la valeur de départ (`defaultValue`) ni pour le texte réécrit après un choix (« nom (adresse) ») ;
  une recherche dès que l'utilisateur tape, avec les bornes d'aujourd'hui (2 caractères, 300 ms). *Champ décrit par
  son texte et par le texte tapé (`typed`, `null` quand le composant a écrit le champ) : `initialUserSearchField`,
  `typedUserSearchField`, `selectedUserSearchField`, `userSearchUrl`, `userSearchListCanOpen`,
  `USER_SEARCH_MIN_LENGTH`, `USER_SEARCH_DEBOUNCE_MS` ([user-search.ts](../../src/lib/utils/user-search.ts)) ;
  `tests/user-search.test.ts`, 12 tests : d'abord contre la règle d'avant extraite telle quelle (le texte cherché
  suit le texte du champ ; liste ouverte dès deux caractères dans le champ), 4 échecs pour la bonne raison (adresse
  de recherche pour la valeur de départ et pour « Camille Martin (…) » ; liste ouverte sur ces deux textes), les 8
  autres déjà verts (frappe, encodage, bornes, `clearOnSelect`) ; puis 12 verts.*
- [x] Code : `UserSearchAutocomplete` ([UserSearchAutocomplete.tsx](../../src/components/ui/UserSearchAutocomplete.tsx))
  suit cette règle ; rien d'autre ne change (liste, messages, exclusions, `clearOnSelect`). *L'attente de 300 ms suit
  le texte tapé, pas le texte du champ, et la clé SWR est `userSearchUrl` du texte tapé après l'attente. Seule la
  condition d'ouverture de la liste change, selon D100 (question posée au début de l'étape) : `userSearchListCanOpen`
  au lieu de deux caractères dans le champ. Contenu de la liste, messages, exclusions, `clearOnSelect` et réglages SWR
  inchangés.*
- [x] Essai réel : modale admin d'un trajet (`/admin/trips`) : **0 appel** à `/api/users/search` à l'ouverture ni
  après un choix ; une frappe : un appel (503 attendu sur le poste, l'annuaire étant fermé sur le client `dev`, avec
  son message) ; étape Confirmation de la réservation, conducteur assigné : aucun appel après le choix. *Fait (journal,
  2026-12-04) ; les choix sur une réponse simulée dans la page, l'annuaire étant fermé.*
- [x] Fin d'étape (§0) ; mémo §5 (défaut 19 réglé) ; journal. Le chantier se clôt avec cette étape. *857 tests verts
  (49 fichiers), `tsc` 0, lint 0, aucun octet d'espace insécable ni de BOM dans les fichiers touchés ; aucune route ni
  page changée, donc pas de build (§0) ; architecture §3, §4.1 et §7, mémo §5, `CLAUDE.md`, index.*

---

## 7. Hors périmètre

- Le portail et son administration (G25) : un texte de l'Espace Admission lui-même se signale au propriétaire.
- Les noms techniques en « portail » (G27) et le renommage du projet Neon (D57).
- Les valeurs des variables d'environnement, qui reviennent au propriétaire.
- Tout envoi de mail (D6).

---

## 8. Journal de progression

| Date | Étape | Fait | Reste / surprises |
|---|---|---|---|
| 2026-12-03 | 0 | **Analyse.** Lus : `CLAUDE.md`, l'index, le plan du P-05, l'architecture, le mémo §4 et §5, et le code de chaque demande (§3.2). Classement en trois niveaux proposé puis **validé par le propriétaire** (D77). **Demande 10 déjà faite** : `/login` et `/api/auth/providers` relus en production, conformes. **Défauts** : 15 relevés, vérifiés dans le code (§4), placés par étape (D78). Les défauts 2 et 5 étaient déjà au mémo §5. Base de production relue (`SELECT`) : aucun trajet « Autre », donc rien à corriger pour le défaut 1. Plan écrit, index et `CLAUDE.md` à jour. Aucun code. | **Surprises** : (1) le MCP Vercel a perdu l'accès à l'équipe (403), et le propriétaire doit le réautoriser avant une livraison ; (2) le défaut 1 (type faux pour une adresse « Autre ») n'était noté nulle part. **Rien n'est commité.** Suite : validation, puis l'étape 1 par un agent neuf. |
| 2026-12-03 | 0 | **Étape 0 validée par le propriétaire** (questions à cocher : « Validée, commiter » ; étape 1 dans la même session). Commit à part du plan et des documents de l'étape 0 (`f87d4f1`), sans push. | **Prochaine étape : 1**, dans cette session. |
| 2026-12-03 | 1 | **Étape 1.** Lus : plan, pièges du plan de mise en production, architecture §2.4 à §4.1, guide Next de `Link` (règle 11). **Tests d'abord**, vus en échec puis verts : `trips-list.test.ts` (période `from`/`to`, `where-matcher`), `vehicle-calendar.test.ts`, `fleet-stats.test.ts`, `admin-trips-list.test.ts`. **Code** : `trip-period.ts`, `calendar.ts`, `fleet-stats.ts` (fonctions pures) ; `GET /api/trips` (`from`, `to`) ; `VehicleCalendar` (vue et date tenues par la page, liens, place dans la grille) et sa page ; `vehicles.css` ; `FleetOverview` ; `fully_booked` retiré ; `/admin/trips` (filtre par véhicule, passagers dépliables, « Non annulés »). **Vérifications** : 501 tests verts (30 fichiers ; calendrier vert aussi en UTC et à New York), `tsc` 0, lint 0, build avec une base factice puis `tsc` 0. **Essai réel** (Chrome, `localhost:3002`, session ouverte par le propriétaire, base `dev` en lecture) : tuiles « Actuellement… » ; calendrier de AB-123-CD : semaine courante « Aucun trajet sur cette période », semaine du 2 novembre avec le trajet **passé** 19:04 → 20:18 à sa place (invisible avant) ; Entrée sur le lien au clavier, puis clic dans la vue Mois : page du trajet ; route : période invalide → 400 ; admin : filtre EF-456-GH (1 ligne), puis « Non annulés » (aucun trajet), « Réinitialiser » remet les deux filtres ; console sans erreur. | **Non vu à l'écran** : les passagers dépliables (aucun passager sur `dev`, et l'annuaire y est fermé), un trajet coupé par la grille (aucun avant 6 h ni après 23 h), « +n autres » et la ligne « plus de 100 trajets » ; tous couverts par les tests ou relus dans le code. Les passagers se verront en production, après la livraison. **Écarts** : « Flotte Totale » devient « Flotte totale » ; la destination du calendrier lit le campus, sinon l'adresse « Autre », quel que soit le type (un trajet du défaut 1 n'y est plus vide ; la cause reste à l'étape 3). **Rien n'est commité.** |
| 2026-12-03 | 1 | **Données fictives sur la branche Neon `dev`**, à la demande du propriétaire (« mets-moi des données fictives pour que je puisse voir les changements ») : une transaction, **17 trajets** (`demo-t01` à `demo-t17`) et **21 passagers** (`demo-p01` à `demo-p21`), commentaire « Données fictives (essai) », personnes inventées en `@exemple.invalid` (`demo-camille`, `demo-hugo`, `demo-ines`, `demo-lucas`, `demo-sarah`) et le propriétaire. Aucun audit écrit (insertion directe), `main` jamais touchée. Ce qu'elles montrent : un trajet en cours le 3 décembre (« Actuellement en trajet » : 1), un trajet complet (4 sur 4), des passagers inscrits et ajoutés par le conducteur, un trajet annulé avec passager, une destination « Rouen » (`ROUND_TRIP_OTHER`) ; pour AB-123-CD, la semaine du 7 décembre avec les cinq cas de la grille (départ à 05:15, fin à 23:40, trajet de 02:30 à 05:15, passage de minuit, trajet du samedi au lundi) et quatre trajets le 17 décembre (« +1 autre »). Pas de chevauchement de véhicule ni de personne, buffer compris. **Vérifié dans Chrome** (serveur lancé par le propriétaire) : les cinq cas de la grille rendus comme les tests le prévoient ; « +1 autre » ouvre la semaine du 14 ; passagers dépliés (« 4 sur 4 places », « Inscrit », « Ajouté par le conducteur »). **Retouche** : le bouton des passagers ne montre plus que le nombre et la flèche (« Voir les 4 passagers » pour les lecteurs d'écran), pour ne pas élargir le tableau ; il défilait déjà à l'horizontale à 1280 px. 501 tests, `tsc` 0, lint 0. | Pour les retirer, sur accord : `DELETE FROM passengers WHERE id LIKE 'demo-%'` puis `DELETE FROM trips WHERE id LIKE 'demo-%'` sur la branche `dev`. Le trajet en cours du 3 décembre se termine à 20:15. |
| 2026-12-03 | 1 | **Étape 1 validée par le propriétaire** (« je valide, commit et push »). Deux commits sur `dev-claude` (le code avec ses tests, puis les documents), puis `git push -u origin dev-claude` ; la CI rejoue tests, lint et build. | **Livraison non faite** : `main` n'avance que sur demande (mémo §4.1), après la réautorisation du MCP Vercel (403, §3). Prochaine étape : 2, avec Q1 et Q2. |
| 2026-12-03 | 2 | **Étape 2.** Lus : plan, architecture §2.4 à §4.1 et §7, mémo §5, `edgecase.md`, guide Next de `Link` (règle 11), code et tests voisins. **Q1 et Q2** par questions à cocher : recommandations retenues (D79, D80). **Tests d'abord**, vus en échec (15 échecs et un module absent) puis verts : `vehicle-next-trip.test.ts` (service et route), `next-trip-display.test.ts` (mise en forme), `trips-list.test.ts` (défaut 9). **Code** : `getAllVehiclesWithPositions(callerSub)` et `summarizeNextTrip` ; `GET /api/vehicles` passe l'appelant de la session ; `next-trip.ts` (fonctions pures) ; `VehicleCard` (encart, « Devenir passager », « Réserver un autre trajet ») ; `dashboard.css` ; `tripNotEndedWhere` et `status=unfinished` sur `GET /api/trips` ; `MY_TRIPS_KEY`. **Vérifications** : 534 tests verts (32 fichiers ; mise en forme verte aussi en UTC et à New York), `tsc` 0, lint 0 (0 aussi sans configuration en ligne, client généré exclu), build avec une base factice puis `tsc` 0. **Essai réel** (Chrome, `localhost:3002`, session déjà ouverte par le propriétaire, base `dev`) : Zoé « Caen → Le Havre · mar. 8 déc., 10 h 00 → 11 h 15 », « 3 places libres », « Devenir passager » vers `/trips/demo-t10`, où « Rejoindre ce trajet » s'affiche (pas cliqué) ; 308 « Caen → Paris · ven. 4 déc., 7 h 00 → 20 h 45 », « Retour vers Caen, départ à 18 h 00 », « Complet · Vous conduisez ce trajet », sans bouton ; C3 « 2 places libres · Vous êtes passager de ce trajet », sans bouton ; heures conformes à la base (UTC + 1) ; « Réserver un autre trajet » sur les trois cartes ; page Trajets « À venir » inchangée (14 trajets, sans le trajet en cours) ; après l'ajout de `demo-p22`, `demo-t02` en tête de « Mes trajets à venir » avec « En cours » ; à 375 px (cadre de l'application, piège 15) sans défilement horizontal ; console sans erreur. | **Écriture en base** (accord du propriétaire, questions à cocher) : `demo-p22`, le propriétaire passager de `demo-t02` (en cours jusqu'à 20 h 15) sur la branche `dev` ; elle part avec les autres (`DELETE … LIKE 'demo-%'`). **Serveur** : celui du propriétaire, puis arrêté par lui pour le build ; l'agent en a relancé un pour finir l'essai, et l'a arrêté (port 3002 libre). **Retouche à l'essai** : la ligne se coupait entre « → » et l'heure de fin ; la flèche est liée à l'heure (test ajouté, vu en échec). **Non vu à l'écran** : une carte sans prochain trajet (« Réserver » seul, couvert par le test : les trois voitures de `dev` ont un trajet prévu). **Écarts** : l'exemple du plan dit « mer. 17 déc. », mais le 17 décembre 2026 est un jeudi ; « Réserver un autre trajet » tient sur deux lignes dans le bouton (carte de 320 à 380 px), laissé tel quel ; l'architecture disait le lint « 0 aussi avec `--no-inline-config` » : vrai hors client généré seulement, corrigé. **Rien n'est commité.** |
| 2026-12-03 | 2 | **Remarque du propriétaire à l'essai** : sur l'encart de la 308, « Caen → Paris · ven. 4 déc., 7 h 00 → 20 h 45 » puis « Retour vers Caen, départ à 18 h 00 » : quel jour ? 20 h 45 est l'arrivée du retour, pas de l'aller ; et l'encart d'un trajet complet qu'il conduit ne mène nulle part (« C'est mal fait », « plus de détails »). **Retouche (D81)**, tests d'abord (16 échecs vus, puis verts) : un trajet par ligne, chacun avec son jour, son départ et son arrivée ; type et conducteur (`driverName` ajouté au résumé du serveur, jamais l'adresse) ; tout l'encart est un lien vers le trajet, avec « Devenir passager » ou « Voir le trajet » (`nextTripLinkLabel`). **Vérifications** : 538 tests verts (32 fichiers ; mise en forme verte en UTC et à New York), `tsc` 0, lint 0. **Essai** (serveur relancé par le propriétaire) : 308 « Prochain trajet · Aller-retour », « Aller · Caen → Paris · ven. 4 déc., 7 h 00 → 9 h 45 », « Retour · Paris → Caen · ven. 4 déc., 18 h 00 → 20 h 45 », « Conducteur : vous », « Complet », « Voir le trajet » ; clic sur l'encart : `/trips/demo-t03`, qui dit 07:00 → 09:45 puis 18:00 → 20:45 ; Zoé « Aller simple », « Conducteur : Camille Martin », « Devenir passager » ; C3 « Conducteur : Sarah Petit », « Vous êtes passager de ce trajet » ; à 375 px sans défilement horizontal, contour au focus clavier ; console sans erreur. | **Build rejoué** après la retouche, serveur arrêté par le propriétaire : vert avec une base factice, puis `tsc` 0. |
| 2026-12-03 | 2 | **Étape 2 validée par le propriétaire** (« je valide, commit et push »), retouche D81 comprise. Deux commits sur `dev-claude` (le code avec ses tests, puis les documents), puis `git push -u origin dev-claude` ; la CI rejoue tests, lint et build. | **Livraison non faite** : `main` n'avance que sur demande (mémo §4.1), après la réautorisation du MCP Vercel (403, §3). `demo-p22` reste sur la branche `dev` avec les autres données fictives. Prochaine étape : 3, avec Q3 et Q4. |
| 2026-12-03 | 3 | **Étape 3.** CI du dernier push (run 16, `f783bb6`) relue : verte. Lus : plan, architecture §2.4 à §4.1, §7 et §8.1, mémo §5, `edgecase.md` (cas 6, 11, 14), guide Next des gestionnaires de route (règle 11), code et tests voisins ; données `demo-…` de la branche `dev` relues (`SELECT`). **Q3 et Q4** par questions à cocher : recommandations retenues (D82 à D85). **Tests d'abord**, vus en échec puis verts : `trip-estimate.test.ts`, `route-duration.test.ts`, `trip-request.test.ts`, `carpool-suggestions.test.ts`, table des droits. Pour les défauts 1, 2, 4 et 11, le code d'avant a d'abord été extrait tel quel dans les fonctions testées : échecs vus pour la bonne raison (`ROUND_TRIP` au lieu de `ROUND_TRIP_OTHER`, destination absente, message passe-partout, « 2026-12-03 » au lieu de « 2026-12-04 » à 0 h 30) ; le reste, modules absents. **Code** : `trip-estimate.ts`, `route-duration.ts`, `time-text.ts` (jours et heures, sortis de `next-trip.ts`), `todayLocalDate` ; `trip-request.ts` ; `CarpoolTripCard` ; `StepSearch` (durée par paire, heures estimées, prochain départ, date minimale, `fetchAvailability`), `StepConfirm` (corps et récapitulatif), `TripWizard` (suggestions) ; `trips.css` ; `getSuggestedTrips` et `getNextDeparture` (`carpoolWhere`), `parseTripDestination` ; `GET /api/vehicles/availability` (destination, appelant de la session) ; `GET /api/trips/next-departure` ; `where-matcher` (`none`, `some`, `every`, `findManyOrderedIn`). **Vérifications** : 625 tests verts (36 fichiers ; fichiers à l'heure locale verts aussi en UTC et à New York), `tsc` 0, lint 0 (0 aussi sans configuration en ligne, client généré exclu), build avec une base factice (port libre : aucun serveur à arrêter) puis `tsc` 0. **Base de production** relue (`SELECT`) : 6 trajets, aucun vers une adresse « Autre », rien à corriger (défaut 1). **Essai réel** (Chrome, `localhost:3002`, serveur lancé puis arrêté par l'agent avec l'accord du propriétaire, session déjà ouverte, 10 appels à quota au plus) : Caen → Paris, mar. 8 déc. à 22 h 30 : « Arrivée estimée à Paris : mer. 9 déc., 2 h 15 », « Trajet d'environ 3 h 45 » ; 7 h 00 puis 8 h 15 recalculés sans appel (« 12 h 00 ») ; retour à 10 h 00 refusé avant le clic (« … de l'aller : mar. 8 déc., 12 h 00. »), à 18 h 00 « Arrivée estimée à Caen : 21 h 45 » ; date minimale : le 3 décembre (1er et 2 grisés) ; prochain départ « à partir du mar. 8 déc. » : `demo-t07` (Inès Moreau, jeu. 10 déc.), `demo-t05`, conduit par le propriétaire, écarté ; Caen → Paris le 8 à 10 h 00 : aucune suggestion (`demo-t10`, vers Le Havre à la même heure, n'est plus proposé) ; Caen → Le Havre : `demo-t10` suggéré (« mar. 8 déc., 10 h 00 → 11 h 15 », Camille Martin, 3 places), et récapitulatif « mar. 8 déc., 10 h 00 », « Arrivée estimée à Le Havre : 10 h 55 » (« Retour », sans confirmer) ; panne simulée dans la page (429, sans appel) : message sous l'heure, recherche refusée avec le même message, « Réessayer le calcul » une fois la panne retirée : 55 min ; recherche envoyée avec une date illisible (réécrite dans la page) : « Les dates doivent être au format ISO 8601. » ; Paris → Rouen (adresse « Autre ») : 2 h 05, prochain départ et suggestion `demo-t13` (mer. 16 déc., 9 h 00 → 10 h 45, retour 15 h 00 → 16 h 45) ; sa page, le calendrier de la C3 (« Paris → Rouen, mer. 16 déc. 09:00 → 16:45 ») et la modale admin (« Aller-retour prolongé », « Rouen », fermée sans enregistrer) concordent ; console sans erreur. **Appels** : 5 à `/api/geo/directions` (plus une sonde sans session, 401, sans appel au service) et 4 à la BAN : 9. Aucune écriture (0 `POST`, `PATCH`, `DELETE`). | **Défaut 3, à trancher** : la recherche est bloquée tant que la durée manque (provisoire) ; l'autre option est de continuer avec un avertissement visible et une durée de repli. **Surprises** : (1) le premier `next dev` lancé juste après le build servait 404 sur toutes les routes API imbriquées (`/api/auth/*`, `/api/geo/directions`, la nouvelle route) ; arrêté et relancé, tout répondait ; (2) OpenRouteService répond **410** aux cinq appels (`[GEO] ORS API error: 410`) : la durée vient du repli à vol d'oiseau (Caen → Paris 3 h 45), sur le poste comme en production (mémo §5) ; (3) la modale admin appelle l'itinéraire dès son ouverture (5e appel, imprévu) et compte 1 h en cas d'échec : **défaut 13** ; (4) l'autocomplétion a affiché les communes de « Rou » pour « Rouen » (réponses dans le désordre) : **défaut 14** ; une espace ajoutée a relancé la recherche (4e appel BAN) ; (5) le prochain départ et la liste des suggestions peuvent montrer le même trajet (`demo-t10`). **Écarts** : libellés « Arrivée estimée à … » sous les deux heures (le plan disait « Retour estimé », ambigu) ; les suggestions disent leur jour et leurs heures, au format de l'encart (la route rend `NextTripSummary`) ; une adresse « Autre » se compare par son libellé, et sans destination il n'y a plus de suggestion ; `time-text.ts` sorti de `next-trip.ts` ; l'espace insécable s'écrit `String.fromCharCode(0xa0)` (l'outil d'écriture avait mis le caractère brut, corrigé). **Non vu à l'écran** : 375 px (un cadre aurait rechargé la page et refait un appel à quota ; mêmes règles CSS que l'encart, vérifié à l'étape 2) ; le récapitulatif d'un trajet « Autre » (aucune voiture libre à Paris le 16) ; son corps de réservation (couvert par les tests, aucune réservation validée). `edgecase.md` inchangé (aucune règle de sécurité ne change). **Rien n'est commité.** |
| 2026-12-04 | 3 | **Étape 3 validée par le propriétaire** (« je valide, option (a), commit et push ») : le défaut 3 garde le blocage de la recherche (D86). Deux commits sur `dev-claude` (le code avec ses tests, puis les documents), puis `git push -u origin dev-claude` ; la CI rejoue tests, lint et build. | **Livraison non faite** : `main` n'avance que sur demande (mémo §4.1), après la réautorisation du MCP Vercel (403, §3). Prochaine étape : 4 (réserver depuis le calendrier, demande 7, défaut 5), avec Q5. Défauts 13 et 14 à placer (question au début de l'étape 4). |
| 2026-12-04 | 4 | **Étape 4.** CI du dernier push (run 17, `4729a64`) relue : verte. Lus : plan, architecture §3, §4, §4.1 et §7, mémo §5, `edgecase.md`, guides Next (`useSearchParams`, `Link`, gestionnaires de route ; règle 11), code et tests voisins ; données `demo-…` de la branche `dev` relues (`SELECT`). **Q5, campus de départ, défauts 14 et 13** par questions à cocher : recommandations retenues (D87 à D90). **Tests d'abord**, vus en échec puis verts : `booking-prefill.test.ts`, `calendar-slots.test.ts`, `vehicle-position.test.ts`, `requested-vehicle.test.ts`, `address-autocomplete.test.ts`, `wizard-state.test.ts`, `trip-request.test.ts`, table des droits. Pour les défauts 5 et 14, le code d'avant a d'abord été extrait tel quel : échecs vus pour la bonne raison (`vehicleId: null`, l'adresse lue sans le véhicule ; « Rouen » suivi d'une espace, renvoyé tel quel à la BAN ; une réponse tardive qui écrase la plus récente) ; le reste, modules absents et route absente de la table. **Code** : `booking-prefill.ts`, `calendar-slots.ts`, `address-autocomplete.ts`, `requested-vehicle.ts` (fonctions pures) ; `getVehiclePositionAt`, `describeRequestedVehicle`, `findSlotRefusal` ; `GET /api/vehicles/[id]/position` ; `vehicleId` et `requestedVehicle` sur `GET /api/vehicles/availability` ; `bufferMinutes` sur `GET /api/vehicles/[id]` ; `/trips/new` (préremplissage, position lue une fois), `TripWizard` (encart d'accueil, encart du véhicule demandé, « Partir de … », carte mise en avant), `StepSearch` (date, heure, campus initiaux, `startFrom`), `wizard-state`, `trip-request` ; `useAddressAutocomplete` ; `VehicleCalendar` et sa page (créneaux et jours cliquables, légende) ; `trips.css`, `vehicles.css` ; `where-matcher` (`{ sort, nulls }`, `findFirstOrderedIn`). **Défaut 16**, relevé à l'essai (D91) : tests d'abord (Caen au lieu du Havre), puis deux lectures dans `getVehiclePosition`. **Vérifications** : 716 tests verts (41 fichiers ; toute la suite verte aussi en UTC et à New York), `tsc` 0, lint 0 (0 aussi sans configuration en ligne, client généré exclu), build avec une base factice (serveur arrêté, port libre) puis `tsc` 0. **Essai réel** (Chrome, `localhost:3002`, serveur lancé puis arrêté par l'agent avec l'accord du propriétaire, session ouverte par le propriétaire, 15 appels à quota au plus, base `dev` en lecture) : calendrier de la 308, semaine du 14 : les créneaux du jeu. 17 déc. sont ceux des tests (passés, occupés et battement non cliquables), « + 10 h 00 » au survol ; vue Mois : jours passés et 13 décembre (aller-retour du 12 au 14) non cliquables. Clic sur le 17 à 13 h 00 : départ proposé du Havre (après la correction du défaut 16), date, heure et heure estimée remplies ; clic sur le jour 17 : « Véhicule demandé : Peugeot 308 Grise (AB-123-CD). Il sera à Caen au début du jeu. 17 déc. : c'est le campus de départ proposé. Il peut changer de campus dans la journée : la recherche le vérifiera à l'heure choisie. ». Recherches : la 308 libre, en tête avec « Véhicule demandé » ; « … est déjà réservé sur ce créneau, battement de 30 min compris, par ce trajet : » avec le trajet Le Havre → Caen du jeu. 17 déc., 14 h 00 → 15 h 15 (Camille Martin) ; Caen → Paris : « … ne partira pas de Caen : au moment du départ, il sera à Le Havre. » avec « Partir de Le Havre », qui passe le départ au Havre (durée Le Havre → Paris lue), la recherche étant à relancer ; Caen → Le Havre : « …, il sera à Le Havre, votre destination. », sans bouton. Maintenance simulée dans le calendrier (réponse de `GET /api/vehicles/[id]` réécrite dans la page, aucune écriture), du 21 au 24 décembre : bandeau « Maintenance », jours du 21 au 23 non cliquables, 19, 20, 24 et 25 cliquables ; semaine du 21 : 34 créneaux par jour du 24 au 27 ; **Entrée au clavier** sur un créneau du 24 à 9 h 00 : « Il sera à Caen le jeu. 24 déc. à 9 h 00 : c'est le campus de départ proposé. », heure 09:00, « Arrivée estimée à Le Havre : 9 h 55 ». Tableau de bord : « Réserver un autre trajet » de la Zoé : « Véhicule demandé : Renault Zoé Bleue (EF-456-GH). Il est à Caen en ce moment : c'est le campus de départ proposé. ». Adresse forgée (`vehicleId=inconnu-123`, campus inconnu, `date=2026-13-45`, `time=99:99`) : tout ignoré, formulaire par défaut, sans encart ni erreur (position 404). Défaut 14 : « Rouen » tapé : « Recherche en cours... », puis Rouen en tête de liste, un seul appel à la BAN ; une espace ajoutée : liste inchangée, aucun appel ; le choix de Rouen : aucun appel à la BAN (« Arrivée estimée à Rouen : 11 h 03 », itinéraire lu). À 375 px (cadre de l'application, piège 15) : assistant et calendrier sans défilement horizontal de la page (la grille défile dans son cadre, comme avant) ; console sans erreur. **Appels** (sortie du serveur) : 11 à `/api/geo/directions` et 1 à `/api/geo/autocomplete`, soit 12 sur 15, dont au moins un qui n'est pas de l'onglet de l'agent ; 9 lectures de position (sans quota). Aucune écriture (0 `POST`, `PATCH`, `DELETE` hors connexion). | **Surprises** : (1) **défaut 16** (§4, D91) : la 308 était dite à Caen à 13 h le 17, au lieu du Havre ; vu sur `dev`, base de production relue (`SELECT`) : l'ancienne et la nouvelle règle retiennent le même trajet pour les trois véhicules, rien de touché ce jour ; (2) la première connexion du propriétaire a échoué (`SIGNIN_OAUTH_ERROR`, découverte du portail au-delà de 3,5 s), la suivante a réussi ; (3) des lectures qui ne venaient pas de l'onglet de l'agent (une position au 5 décembre à 9 h, un second itinéraire Caen → Le Havre) : le propriétaire, sans doute, dans un autre onglet. **Retouches à l'essai** : l'indication de la vue Mois est passée en haut à droite (en bas, elle couvrait « +1 autre »), puis réduite à « + » (sur une case étroite, « + Réserver » couvrait le numéro du jour ; la bulle et la légende disent « Réserver ») ; plus de soulignement au survol d'un créneau ; `startFrom` porte le nom du campus. **Écarts** : `tests/trip-service.test.ts`, « ignore le trajet modifié lui-même » attend désormais **deux** lectures de position, chacune sans le trajet modifié (la règle change avec D91, règle 5) ; les styles du calendrier ont été ajoutés à `vehicles.css` par un heredoc, contre la convention de `CLAUDE.md` (contenu vérifié, retouches ensuite à l'outil d'écriture). **À juger par le propriétaire** : un même trajet peut paraître trois fois (prochain départ, encart du véhicule demandé, suggestion) ; après « Partir de … », l'encart d'accueil décrit toujours la proposition de départ ; en vue Mois, une case pleine de trajets laisse peu de place à cliquer (la bulle aide). **Non vu à l'écran** : une vraie période d'indisponibilité (simulée dans le calendrier, pour ne rien écrire) et l'encart « … n'est pas libre sur ce créneau : maintenance du … au … » de l'assistant (couvert par les tests) ; le toast de « Partir de … » ; une réservation validée (aucune, règle de l'essai). `edgecase.md` : cas 14 complété (position et préremplissage). **Rien n'est commité.** |
| 2026-12-04 | 4 | **Remarque du propriétaire à l'essai** (captures de `/trips/new`, le 308 le 17 décembre à 7 h) : trop de texte ; l'encart d'accueil explique tout, l'encart des raisons répète en orange le trajet que « Covoiturage suggéré » montre déjà, et le « Prochain départ disponible » le montre une troisième fois ; garder seulement « Véhicule demandé : … » et « Covoiturage suggéré ». Le prochain départ : question à cocher, « Retiré, rien ailleurs » (recommandation), D92. **Tests d'abord**, vus en échec pour la bonne raison (5) : `requestedVehicleIntro` attendu réduit au nom et à la plaque, le véhicule demandé mis en tête par `requestedVehicleId`, la route retirée de la table des droits ; les tests des fonctions retirées sont partis avec elles (règle 5 : le propriétaire a changé la règle). **Code** : `requested-vehicle.ts` réduit à `orderVehicles`, `requestedVehicleIntro` et au type de la position ; `wizard-state` met en tête par l'identifiant ; `TripWizard` (encart d'une ligne, plus d'encart des raisons ni de « Partir de … ») ; `StepSearch` (plus de prochain départ ni de `startFrom`) ; la page passe le nom du véhicule ; `trips.css` (`.next-departure`, `.requested-vehicle-notice`, `.requested-vehicle-intro-hint` retirés) ; `GET /api/vehicles/availability` et `trip-request.ts` revenus à leur version commitée ; `describeRequestedVehicle`, `findSlotRefusal`, `getNextDeparture`, `nextDepartureFrom`, `GET /api/trips/next-departure` retirés ; `getAvailableVehicles` revenu à sa forme d'avant l'étape. **Vérifications** : 674 tests verts (41 fichiers, aussi en UTC et à New York), `next typegen` puis `tsc` 0, lint 0. **Essai** (Chrome, sur le serveur du propriétaire, déjà lancé sur le port 3002, 1 appel à quota : 13 sur 15) : 308 le 17 décembre, Caen → Le Havre, 7 h 00 : « Véhicule demandé : Peugeot 308 Grise (AB-123-CD) » seul au-dessus du formulaire, pas de prochain départ, après la recherche seulement « Covoiturage suggéré » et « Véhicules disponibles (1) » (la Zoé) ; 16 h 00 : la 308 en tête, « Véhicule demandé » ; console sans erreur. | **Build** : le serveur du propriétaire (lancé à 9 h 41) occupait le port 3002 ; le propriétaire a permis de l'arrêter, mais il l'était déjà (aucun processus du projet, port libre). Build vert avec une base factice (`/api/trips/next-departure` n'y figure plus), puis `tsc` 0. Les points « à juger » de l'entrée précédente sont réglés par D92 (le même trajet ne paraît plus qu'une fois, « Partir de … » n'existe plus). **Rien n'est commité.** |
| 2026-12-04 | 4 | **Étape 4 validée par le propriétaire** (« je valide, commit et push »), retouche D92 comprise. Deux commits sur `dev-claude` (le code avec ses tests, puis les documents), puis `git push -u origin dev-claude` ; la CI rejoue tests, lint et build. | **Livraison non faite** : `main` n'avance que sur demande (mémo §4.1), après la réautorisation du MCP Vercel (403, §3). Aucune migration à cette étape. Prochaine étape : 5 (page Trajets, demande 8 ; défauts 7, 8, 10, 12d), avec Q6. |
| 2026-12-04 | 5 | **Étape 5.** CI du dernier push (run 18, `926c206`) relue : verte. Lus : plan, architecture §3 à §5 et §7, mémo §2, §4 et §5, `edgecase.md`, guide Next des gestionnaires de route (règle 11), code et tests voisins ; bases `dev` et `main` relues (`SELECT`) : tous les allers-retours ont un campus de retour. **Q6 et défaut 7** par questions à cocher : véhicule seulement, et « pas besoin de stocker la boîte » (D93, l'agent recommandait la boîte) ; « Afficher plus » (D94). **Aucune migration.** **Tests d'abord** : `trip-day-filter.test.ts`, `trip-card.test.ts`, `trips-page.test.ts`. Pour les défauts 10, 8 et 12d, le code d'avant a d'abord été extrait tel quel (`parseDepartureDay` avec `setHours`, `tripTimeBadge` et `describeTripCard` copiés de `TripCard`) : échecs vus pour la bonne raison **avec `TZ=UTC`** (trajet de 0 h 30, heure de Paris, rangé à la veille ; « Passé » pendant le trajet ; lieu du retour `undefined` ; date illisible acceptée ; « À venir » écrasé par la date) ; au fuseau du poste, l'ancien filtre de date donnait le bon jour, d'où un défaut invisible sur le poste ; `trip-list.ts`, module absent. **Code** : `paris-day.ts`, `trip-places.ts`, `trip-card.ts`, `trip-list.ts` (fonctions pures) ; `parseDepartureDay` ; `GET /api/trips` (`returnCampus`, jour de Paris combiné par `AND`, 400) ; `GET /api/admin/trips` (jour de Paris, 400) ; `summarizeNextTrip` lit `tripReturnPlace` ; `TripCard` ; `/trips` (filtre « Véhicule », `useSWRInfinite`, total, « Afficher plus », jours passés) ; `/admin/trips` (`vehicleFilterOptions`). **Vérifications** : 737 tests verts (44 fichiers ; toute la suite verte aussi en UTC et à New York), `tsc` 0, lint 0 (0 aussi sans configuration en ligne, client généré exclu), aucun caractère insécable brut, build avec une base factice (port libre) puis `tsc` 0. **Essai réel** (Chrome, `localhost:3002`, serveur lancé puis arrêté par l'agent avec l'accord du propriétaire, session du propriétaire déjà ouverte, base `dev` en lecture) : `/trips` « À venir » : « 13 trajets » ; chaque retour d'aller-retour a son lieu d'arrivée (« 8 h 45 Caen », Rouen → « 16 h 45 Paris ») ; heures « 5 h 15 », jour dit quand il change (« ven. 11 déc., 1 h 45 Caen », « lun. 14 déc., 16 h 00 Paris ») ; « Tous » : « 17 trajets », l'aller-retour du jour (`demo-t03`, ven. 4 déc., 7 h 00 → 20 h 45) porte **« En cours »** en bleu ; « Véhicule » EF-456-GH : « 2 trajets », ceux de la Zoé ; tranches de 5 simulées dans la page (`limit=20` réécrit en `limit=5` avant l'envoi, aucune écriture) : 5, puis 10, 15 et 17 cartes distinctes à chaque « Afficher plus », bouton absent à la fin, retour à 5 cartes et « 13 trajets » au changement de statut ; filtre de date : le 3 décembre choisissable, « 1 trajet » (`demo-t02`) ; « Tous » et le 4 : `demo-t03` ; « À venir » et le 4 : « Aucun trajet ne correspond à vos critères » (le trajet du jour est parti) ; `date=2026-02-30` forgée dans la page : 400 « Date invalide… » ; « Réinitialiser les filtres » remet statut, campus, véhicule et date ; à 375 px (cadre de l'application) : aucun défilement horizontal, carte de `demo-t08` sans débordement ; `/admin/trips` : mêmes options de véhicule, date du 9 décembre : les deux trajets du jour (2 h 30, et 8 h 00 annulé) ; console sans erreur. **Appels** : aucun de l'onglet de l'agent à un service à quota ; aucune écriture (0 `POST`, `PATCH`, `DELETE`). | **Surprises** : (1) **défaut 17**, dans les lignes du défaut 10 : la date écrasait le statut, et une date illisible était ignorée ; (2) **défaut 18** : le calendrier du filtre refusait les jours passés ; (3) la sortie du serveur montre une ouverture de `/trips/new` avec un véhicule demandé et **un appel à `/api/geo/directions`** (ORS 410, repli) qui ne viennent pas de l'onglet de l'agent : le propriétaire, sans doute, dans un autre onglet, comme à l'étape 4 ; (4) chaque « Afficher plus » relit aussi la première tranche (réglage par défaut de SWR, qui vérifie que la liste n'a pas bougé) : une lecture de plus, sans quota. **Écarts, à valider** : défauts 17 et 18 corrigés sans question préalable (une ligne chacun, même écran) ; une date illisible donne désormais 400 sur les deux routes (elle était ignorée) ; la carte écrit ses heures « 9 h 45 » au lieu de « 09:45 » et dit le jour quand il change (D81) ; `summarizeNextTrip` lit la règle commune `tripReturnPlace` (comportement inchangé, `vehicle-next-trip.test.ts` vert). **Non vu à l'écran** : le défaut 10 lui-même (le poste est à l'heure de Paris, et aucun trajet de `dev` ne part entre 0 h et 1 h) : couvert par les tests en UTC et à New York, comme dans la CI ; « Afficher plus » en vraies tranches de 20 (17 trajets sur `dev`) ; l'erreur sur la suite de la liste. `edgecase.md` inchangé (aucune règle de sécurité ne change). **Rien n'est commité.** |
| 2026-12-04 | 5 | **Étape 5 validée par le propriétaire** (« je valide, commit et push »), écarts compris (défauts 17 et 18 corrigés, date illisible en 400, heures des cartes « 9 h 45 »). Deux commits sur `dev-claude` (le code avec ses tests, puis les documents), puis `git push -u origin dev-claude` ; la CI rejoue tests, lint et build. | **Livraison non faite** : `main` n'avance que sur demande (mémo §4.1), après la réautorisation du MCP Vercel (403, §3). Aucune migration à cette étape. Prochaine étape : 6 (export des trajets et du journal d'audit, demande 9 ; défaut 13), avec Q7 et Q8. |
| 2026-12-04 | 6 | **Étape 6.** CI du dernier push (run 19, `0f79377`) relue : verte. Lus : plan, architecture §3 à §5, §7 et §8, mémo §2, §4 et §5, `edgecase.md` (cas 7), guides Next des gestionnaires de route et de `route` (règle 11), code et tests voisins ; branche `dev` relue (`SELECT`) : 19 trajets, tous des 12 derniers mois, 23 lignes d'audit, dont 8 avec un commentaire d'indisponibilité écrit. **Q7, Q8, défaut 13 et période** par questions à cocher : CSV (D95), **pas de trace dans le journal** (D96, l'agent recommandait une ligne par export), règle de D86 (D97), aucun champ en plus (D98). **Aucune migration.** **Tests d'abord** : pour le défaut 13, le calcul de la modale extrait tel quel (`|| 60` compris) dans `admin-trip-times.ts` : 15 échecs pour la bonne raison (itinéraire lu à l'ouverture au lieu des durées enregistrées ; sur un 429, arrivée inventée 1 h après le départ) ; pour l'export, modules et routes absents, et la table des droits qui citait deux routes que le code n'avait pas. **Code** : `csv.ts`, `admin-export.ts`, `admin-trip-filters.ts`, `export-download.ts`, `admin-trip-times.ts` ; `parisDate`, `formatParisDateTime` ; `estimateTrip` (durée de retour distincte) ; `useRouteDuration` (sorti de `StepSearch`) ; routes `GET /api/admin/trips/export` et `GET /api/admin/audit/export` ; `GET /api/admin/trips` lit ses filtres par `parseAdminTripFilters` ; `ExportButton` sur `/admin/trips` et `/admin/audit` ; `AdminEditTripModal` (défaut 13) ; `getDirections` côté écran retiré ; client Prisma simulé : `auditLog.findMany` et `count`. **Vérifications** : 845 tests verts (48 fichiers ; toute la suite verte aussi en UTC et à New York), `tsc` 0, lint 0 (0 aussi sans configuration en ligne, client généré exclu), aucun caractère insécable ni BOM brut, build avec une base factice (port libre) puis `tsc` 0, le tout rejoué après la retouche de l'essai. **Essai réel** (Chrome, `localhost:3002`, serveur lancé puis arrêté par l'agent, port libre ensuite ; la session du propriétaire était déjà ouverte dans Chrome, l'agent ne s'est pas connecté ; base `dev` en lecture) : sans cookie, les deux routes répondent 401. `/admin/trips` : « Exporter » à côté de « Réinitialiser » ; le fichier lu par `fetch` : 200, `text/csv; charset=utf-8`, pièce jointe `em-drive-trajets-2026-12-04.csv`, `no-store`, BOM `ef bb bf`, CRLF, 19 lignes, aucun code brut ; `demo-t17` « 17/12/2026 14:00 » comme à l'écran ; Rouen en « Aller-retour prolongé », retour à Paris ; statuts « Planifié » 13, « Annulé » 2, « En cours » 1, « Terminé » 3 ; chaque filtre donne le total de la liste (tous 19, annulés 2, non annulés 17, Zoé 4, 9 décembre 2, annulés et Zoé 2) ; `date=2026-02-30` : 400 « Date invalide… ». Plafond dépassé simulé dans la page (réponse réécrite, rien d'écrit) : clic sur « Exporter », message du serveur dans un toast (« L'export compterait 6 234 lignes, plus que les 5 000 permises : choisissez une date ou un véhicule. »), aucun fichier. **Vrai clic, accord du propriétaire** : `em-drive-trajets-2026-12-04.csv` dans Téléchargements (4 999 octets, BOM, 19 lignes), aucune erreur dans la console (la CSP laisse passer le lien `blob:`). `/admin/audit` : 23 lignes comme la liste ; **9 commentaires affichés par la liste, aucun dans l'export**, ni le mot « comment », ni code brut ; filtres trajet 4 et véhicule 19 comme la liste ; vrai clic : `em-drive-journal-2026-12-04.csv` (4 929 octets, BOM, 23 lignes). **Défaut 13**, aller-retour Caen → Paris du 12 décembre à 8 h 00 : à l'ouverture, **0 appel**, « Arrivée estimée à Paris : 10 h 45 », « Arrivée estimée à Caen : 18 h 45 » (heures enregistrées) ; départ à 9 h 30 : « 12 h 15 », sans appel ; destination Le Havre : 1 appel (ORS 410, repli : 55 min), « 10 h 25 » et « 16 h 55 » ; retour à Paris : aucun appel, de nouveau « 12 h 15 » et « 18 h 45 » ; panne simulée dans la page (429, sans appel) avec un départ du Havre : « L'heure d'arrivée ne peut pas être estimée : la durée du trajet n'a pas pu être calculée (Trop de requêtes en peu de temps : réessayez dans un instant). », « Réessayer le calcul », aucune heure pour le retour ; « Enregistrer » (accord : seulement bloqué) : le même message en toast, **0 `PATCH`** ; simulation retirée, « Réessayer le calcul » : 1 appel, « Trajet d'environ 3 h 19 », « Arrivée estimée à Le Havre : 19 h 19 » ; « Autre destination… » sans coordonnées : « (la destination saisie n'a pas de coordonnées : choisissez un campus) », sans bouton ni appel ; fermée par « Annuler ». À 375 px (cadre de l'application) : `/admin/trips` (« Réinitialiser » et « Exporter » sur une ligne), la modale (0 appel à l'ouverture) et `/admin/audit`, sans défilement horizontal ; console sans erreur. **Appels** : 2 à `/api/geo/directions` sur 5 permis ; aucune écriture (0 `POST`, `PATCH`, `DELETE` dans la sortie du serveur) ; 2 fichiers téléchargés. | **Surprises** : (1) **défaut 19** (§4) : à l'ouverture de la modale, `GET /api/users/search?q=` avec le nom et l'adresse du conducteur (503 sur le poste) : la recherche de collègues cherche sa valeur de départ, et de nouveau après chaque choix ; à placer ; (2) **ordre des détails** : PostgreSQL (`jsonb`) rend les clés courtes d'abord (« Fin ; Motif ; Début ; Indisponibilité (identifiant) ») ; **retouche à l'essai**, test d'abord (vu en échec pour la bonne raison), puis tri par la table des libellés : « Indisponibilité (identifiant) : … ; Motif : Maintenance ; Début : 02/11/2026 15:59 ; Fin : 07/11/2026 17:59 », vu dans la page ; (3) l'outil d'écriture a changé l'échappement du caractère U+FEFF d'un test en un BOM brut (comme l'espace insécable à l'étape 3) : remplacé par `String.fromCharCode(0xfeff)` par une commande `sed` ciblée (octets), contre la convention de `CLAUDE.md`, contenu vérifié ; plus aucun BOM brut hors client généré ; (4) une lecture de la liste du journal (`/api/admin/audit?page=1`, code inchangé) a duré 21,8 s puis répondu 500 (« Connection terminated unexpectedly », connexion WebSocket de Neon coupée) ; la relecture de SWR a eu 200 aussitôt ; (5) l'extension de Chrome masque toute sortie qui contient « = » (`charset=utf-8`, `filename=`) : ces en-têtes se sont vérifiés par des booléens ; (6) six chargements de `/admin/audit` à la suite dans la sortie du serveur, dont la plupart ne viennent pas de l'onglet de l'agent (le propriétaire dans un autre onglet, ou des rechargements). **Écarts, à valider** : les dates du fichier s'écrivent « 04/12/2026 07:00 » (tri et filtre dans Excel) et non « ven. 4 déc., 7 h 00 » comme les écrans (D95) ; le fichier des trajets ajoute aux colonnes de la liste les heures de la modale et l'identifiant (que le journal cite), sans le commentaire du trajet ; refus du plafond en 400 `EXPORT_TOO_LARGE` ; filtres de la liste admin sortis dans `parseAdminTripFilters` et lecture par paire sortie dans `useRouteDuration` (comportement inchangé, tests verts) ; dans la modale : date minimale à la date locale (elle était en UTC, comme le défaut 11), « Information calculée automatiquement : arrivée le … vers … » remplacé par « Arrivée estimée à … » et « Trajet d'environ … » (D92), champs remplis dès le premier rendu ; une destination de campus remplacée par « Autre » est désormais bloquée (pas de coordonnées), alors qu'elle s'enregistrait avec l'ancienne arrivée ; le libellé d'une adresse « Autre » se change toujours sans ses coordonnées (comportement d'avant, hors du défaut 13). **Non vu à l'écran** : un vrai dépassement du plafond (simulé), une formule neutralisée (aucune donnée de `dev` ne commence par « = »), la borne des 12 mois (toutes les données de `dev` s'y trouvent), des durées enregistrées distinctes à l'aller et au retour (égales sur `dev`), une date d'été : tous couverts par les tests, aussi en UTC et à New York ; l'ouverture dans Excel (au propriétaire). `edgecase.md` : cas 17. **Rien n'est commité.** |
| 2026-12-04 | 6 | **Reprise de la documentation par un agent neuf**, à la demande du propriétaire (la session précédente s'est arrêtée en documentant). Relus : journal, cases de l'étape 6, D95 à D98, défaut 19, et les écarts des documents de contexte (architecture §3 à §5, §7, §8 et sa table, mémo §5 « Données exportées », `edgecase.md` cas 17, `CLAUDE.md`) : complets et conformes au code (routes et garde, `parseAdminTripFilters`, `auditLog.findMany` et `count` du client simulé, tests cités). **Vérifications rejouées** : 845 tests verts (48 fichiers), `tsc` 0, lint 0 ; aucun BOM ni espace insécable brut dans les fichiers touchés ; port 3002 libre. Aucun code changé. **Défaut 19** par questions à cocher : une **étape 7 courte** après la validation et le commit de l'étape 6 (D99, recommandation retenue) ; §2.1, §2.2, §4, §6 (étape 7), `CLAUDE.md`, mémo §5 et index des documents mis à jour. | Rien de neuf dans le code. Reste : la **validation de l'étape 6** par le propriétaire, puis l'étape 7. **Rien n'est commité.** |
| 2026-12-04 | 6 | **Étape 6 validée par le propriétaire** (« je valide, commit et push »), écarts compris (dates du fichier « 04/12/2026 07:00 », colonnes en plus dans le fichier des trajets, refus en 400 `EXPORT_TOO_LARGE`, textes et blocage de la modale, ordre des détails du journal). Deux commits sur `dev-claude` (le code avec ses tests, puis les documents), puis `git push -u origin dev-claude` ; la CI rejoue tests, lint et build. Prompt de l'étape 7 remis au propriétaire pour un agent neuf. | **Livraison non faite** : `main` n'avance que sur demande (mémo §4.1), après la réautorisation du MCP Vercel (403, §3). Aucune migration à cette étape. Prochaine étape : 7 (défaut 19, D99), qui clôt le chantier. |
| 2026-12-04 | 7 | **Étape 7** (agent neuf, Opus). CI du dernier push (run 20, `d5dd330`) relue : verte. Lus : `CLAUDE.md`, plan (§0, §2.1, §4 défaut 19, §5, §6 étape 7, journal), architecture §2.1 bis, §3, §4.1 et §7, mémo §3 (annuaire) et §5, le composant et ses deux écrans (`AdminEditTripModal`, `StepConfirm` : conducteur assigné et passagers), le précédent du défaut 14 (`address-autocomplete.ts`). Aucune API de Next touchée (composant React et SWR) : pas de guide à lire (règle 11). **Question à cocher** au début de l'étape : la liste au clic dans le champ sans frappe, « Ne s'ouvre qu'après frappe » (D100, recommandation retenue) ; accord pour lancer le serveur de l'essai. **Tests d'abord** : `user-search.ts` d'abord écrit avec la règle d'avant extraite telle quelle (le texte cherché suit le texte du champ, liste ouverte dès deux caractères dans le champ) ; `tests/user-search.test.ts` : **4 échecs pour la bonne raison** (`/api/users/search?q=Antonin…` pour la valeur de départ, `q=Camille%20Martin%20(demo-camille%40exemple.invalid)` après un choix ; liste ouverte sur ces deux textes), 8 déjà verts (frappe de deux caractères, encodage, sous deux caractères, frappe dans la valeur de départ, bornes 2 et 300 ms, `clearOnSelect`) ; puis la règle corrigée : 12 verts. **Code** : `user-search.ts` (le champ a son texte et son texte tapé, `null` quand le composant l'a écrit) ; `UserSearchAutocomplete` : l'attente de 300 ms suit le texte tapé, la clé SWR est `userSearchUrl` de ce texte, la liste s'ouvre par `userSearchListCanOpen` ; rien d'autre. **Vérifications** : 857 tests verts (49 fichiers), `tsc` 0, lint 0 ; aucun octet `c2 a0` ni `ef bb bf` dans les fichiers touchés (`LC_ALL=C grep -c`, contrôlé sur un fichier témoin) ; pas de build (aucune route ni page changée, §0). **Essai réel** (Chrome, `localhost:3002`, serveur lancé puis arrêté par l'agent avec l'accord du propriétaire, session du propriétaire déjà ouverte, l'agent ne s'est pas connecté ; base `dev` en lecture). Compteur posé dans la page (enveloppe de `fetch` qui compte `/api/users/search` et laisse passer les vraies requêtes), relevé réseau de Chrome et sortie du serveur. `/admin/trips`, modale du trajet du 12 décembre (conducteur : le propriétaire) : à l'ouverture, champ « Antonin Parédé (aparede@…) », **0 appel** après 2 s (serveur : `/api/campuses` et `/api/vehicles` seulement) ; clic dans le champ sans frappe : liste fermée, 0 appel (D100) ; texte remplacé par « Ca » : **1 appel**, `GET /api/users/search?q=Ca` **503** en 3,3 s (`[ANNUAIRE] Indisponible : annuaire fermé sur ce client (unauthorized_client)`), message affiché dans la liste (`role="alert"`) : « La recherche de collègues est indisponible : l'annuaire de l'Espace Admission ne répond pas. Réessayez plus tard. ». Réponse de l'annuaire **simulée dans la page** (personnes fictives en `@exemple.invalid`, aucune requête, rien d'écrit) : « Cam » tapé, Camille Martin proposée et choisie : champ « Camille Martin (camille.martin@exemple.invalid) », **aucun appel après le choix** ; nouveau clic dans le champ : liste fermée ; modale fermée par la croix, sans enregistrer. `/trips/new` (itinéraire aussi simulé dans la page : aucun appel à quota) : Caen → Le Havre, ven. 18 déc. à 10 h 00, recherche (lecture en base), Zoé choisie ; étape Confirmation : « Ce trajet est pour vous » décoché, champ du conducteur assigné vide, 0 appel ; « Ca » tapé, Camille Martin choisie : **aucune requête `/api/` après le choix** ; passagers : « Du » tapé, Camille Martin (conducteur assigné) non proposée, Camille Durand choisie : « Passagers (1 / 4) », champ vidé (`clearOnSelect`), aucune requête ; pas de « Confirmer ». Onglet fermé ; serveur arrêté par son port (ligne de commande vérifiée : `next … start-server.js` du projet), port 3002 libre, aucun processus `node` du projet restant. **Appels** : 1 recherche réelle à l'annuaire (`q=Ca`, 503) ; 3 recherches et 1 itinéraire simulés dans la page, sans réseau ; 0 `/api/geo/*` ; 0 écriture (aucun `POST`, `PATCH`, `PUT`, `DELETE` dans la sortie du serveur). | **Surprises** : (1) le §4 disait « la liste ne s'ouvre qu'à la frappe », mais `onFocus` l'ouvrait dès deux caractères dans le champ, avec le résultat de la recherche inutile : d'où la question D100 ; (2) relevé en lisant le code, non corrigé (hors du défaut 19, comportement d'avant) : dans les 300 ms qui suivent une frappe, la liste s'ouvre avant que la recherche parte, et montre le résultat de la recherche précédente ou « Aucun utilisateur trouvé » (avant, celui de la valeur de départ) ; les adresses « Autre » disent « Recherche en cours » pendant l'attente depuis D89 : à proposer au propriétaire. **Écarts** : D100 (condition d'ouverture de la liste), posée avant le code ; essai étendu au champ des passagers (`clearOnSelect`, exclusion du conducteur assigné). **Non vu à l'écran** : un vrai choix dans l'annuaire (fermé sur le client `dev`) : simulé dans la page, et couvert par le test ; à voir en production après la livraison. La console n'a été relue qu'en fin d'essai (le relevé de l'extension commence à sa première lecture) : aucune erreur depuis. `edgecase.md` inchangé (aucune règle de sécurité ne change). **Rien n'est commité.** |
| 2026-12-04 | 7 | **Étape 7 validée par le propriétaire** (« je valide, commit et push »), D100 comprise. Deux commits sur `dev-claude` (le code avec ses tests, puis les documents), puis `git push -u origin dev-claude` ; la CI rejoue tests, lint et build. **Chantier « améliorations et défauts » terminé** : les demandes sont faites (la 10 l'était déjà ; la 6, le prochain départ, retirée à la demande du propriétaire, D92), et les défauts du §4 sont réglés sur le poste. | **Livraison non faite** : `main` n'avance que sur demande (mémo §4.1), après la réautorisation du MCP Vercel (403, §3). Aucune migration dans tout le chantier (`drop_vehicle_status` reste la dernière). À voir en production après la livraison : un vrai choix dans l'annuaire (défaut 19). Proposé au propriétaire, hors chantier : « Recherche en cours » pendant les 300 ms d'attente de la recherche de collègues (surprise 2 de l'étape 7). Les données fictives `demo-…` restent sur la branche Neon `dev` (retrait sur accord). |
| 2026-12-14 | — | **Point du reste à faire**, à la demande du propriétaire (lectures seules). `origin/main` toujours sur `4c0b062` ; `dev-claude` a 15 commits d'avance ; CI de `40e151a` verte (exécution 21). **MCP Vercel** : `list_deployments` toujours en 403 sur `em-normandie1` ; `authorize_team_access` répond **404 « Team not found »**, avec l'identifiant de l'équipe comme avec son nom court ; `list_teams` ne rend que l'équipe « anton1p's projects ». La connexion du MCP est donc ouverte avec un compte Vercel qui ne voit pas l'équipe : un lien d'autorisation ne suffit pas (§3 de ce plan), il faut **reconnecter le MCP Vercel avec un compte membre de `em-normandie1`**. Projet Neon : nommé `em-drive`, D57 consignée dans le plan du renommage. Aucun code, aucune écriture. | **Livraison toujours en attente** : reconnexion du MCP Vercel par le propriétaire, puis `main` sur sa demande ; ensuite, essai en ligne (vrai choix dans l'annuaire, passagers dépliables de l'admin Trajets). **Rien n'est commité.** |
| 2026-12-14 | — | **MCP Vercel reconnecté par le propriétaire**, en deux temps : la première reconnexion avait repris le compte `anton1p` (session déjà ouverte dans le navigateur) ; la seconde, après déconnexion sur vercel.com puis « Clear authentication » dans `/mcp`, ouvre le compte **`emnormandie76`** (équipe par défaut `em-normandie1`). Vérifié par lectures : `get_auth_user` (compte), `list_deployments` (plus de 403), `get_deployment` sur `em-drive.vercel.app` : **`dpl_Aqv13Mqz9nwXYRxaxt6ExTMd7dtc`**, `main` `4c0b062` (étape 1 du P-05), `READY`, `fra1`, alias `em-drive.vercel.app`. Mémo §0 mis à jour (il citait encore `dpl_7u9j…`). | **Plus rien ne bloque la livraison** : `main` sur demande du propriétaire (mémo §4.1), sans migration, puis essai en ligne. Retour arrière sans danger : `dpl_7u9jQTMin3wneKnkBz6dsRrVr99P` (`15228b8`, code de l'étape 3 des indisponibilités) ; `dpl_67fn…` casse toujours l'application (mémo §4.3). **Rien n'est commité.** |
