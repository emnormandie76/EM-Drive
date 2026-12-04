# Documentation d'EM Drive

| Document | Rôle |
|---|---|
| [features/mise-en-production.md](features/mise-en-production.md) | **le plan** : décisions (§2), pièges (§4), étapes (§5), journal (§9) |
| [features/renommage-em-drive.md](features/renommage-em-drive.md) | **plan de renommage** en « EM Drive » : décisions D52-D57, pièges, cases, journal |
| [features/indisponibilites-et-corrections.md](features/indisponibilites-et-corrections.md) | chantier terminé (2026-11-10) : indisponibilités datées (Car Booking, maintenance), « Modifier l'heure », recherche périmée, en-tête ; D58 à D73 |
| [features/branchement-portail.md](features/branchement-portail.md) | **chantiers venus du portail** depuis la mise en production : nouvelle adresse de l'Espace Admission (P-05) ; G26 et suivantes, D74 et suivantes |
| [features/ameliorations-et-defauts.md](features/ameliorations-et-defauts.md) | chantier **terminé le 2026-12-04, pas encore en ligne** (ouvert le 2026-12-03) : dix demandes du propriétaire classées en trois niveaux, défauts relevés, sept étapes (la 7 ajoutée pour le défaut 19, D99) ; D77 à D100 |
| [architecture/mise-en-production.md](architecture/mise-en-production.md) | **l'état réel du code** : accès, écrans, routes, tables, sécurité |
| [memory/memory-exploitation.md](memory/memory-exploitation.md) | exploitation : ce qui est en ligne, variables, base, services externes |
| [edgecase.md](edgecase.md) | cas limites numérotés et leur parade |
| [SAD.md](SAD.md) | spécifications d'origine (architecture logicielle, algorithmes, 12 phases) — référence, lecture seule |
| [Cahier des charge.md](Cahier%20des%20charge.md) | exigences fonctionnelles d'origine — référence, lecture seule |

Hors de `docs/` : [../README.md](../README.md) (démarrage pour les humains), [../.env.example](../.env.example)
(liste des variables).

Les anciens documents de pilotage (`context/`, `prompt/`, `errors/`), `message-IT.md` et `fix_eslint.sh` ont été
retirés à l'étape 0 (2026-10-28) ; l'historique Git les garde.
