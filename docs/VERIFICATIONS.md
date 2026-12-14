# Vérifications effectuées

Le 14 décembre 2026, sur une copie locale de la base (PostgreSQL 16 avec les rôles Supabase `anon` et `authenticated` et la RLS active), et dans un navigateur Chromium (Playwright) branché sur cette base.

## Les trois vérifications à présenter

| Vérification | Comment | Résultat |
| --- | --- | --- |
| **1. Inscription valide et cas d'erreur** | Formulaire envoyé vide, puis enfant de 10 ans sans parent, e-mail et téléphone invalides, puis corrigé | Erreurs sous chaque champ (« Indiquez une adresse e-mail valide… », « Pour un mineur, indiquez le nom du parent… »), puis confirmation, ligne créée, e-mail mis en file, places restantes 20 → 19 |
| **2. Un visiteur ou un juré ne peut pas lire les données personnelles** | Requêtes directes à la base en anonyme, avec un compte sans rôle et avec un compte juré | Anonyme : `permission denied`. Compte sans rôle et juré : 0 inscription visible. Le juré ne reçoit que numéro, galette et allergènes |
| **3. Le classement applique la règle de la cliente** | Exemple de la note de cadrage (goût noté par 2 jurés sur 3), puis deux galettes à égalité | 7,60 / 10 comme calculé à la main ; égalité signalée « tirage à la fève », puis ordre appliqué après saisie |

## Tests automatiques de la base : 47 réussis sur 47

Script : `tests/db_tests.sh`.

- Inscriptions : adulte valide, e-mail invalide, champs vides, enfant sans parent, ado de 15 ans sans parent, enfant de 5 ans, doublon, robot, règlement exigé une fois publié.
- Places : liste d'attente au-delà de la capacité, rang 1, places restantes à 0, hausse de capacité qui promeut la liste d'attente.
- Désistement : promotion du premier en attente, e-mail « place libérée », lien réutilisé ou inconnu refusé.
- Droits : anonyme, compte sans rôle, juré, organisatrice ; fonctions internes inaccessibles ; juré qui note à la place d'un autre refusé ; note de 11 refusée.
- Classement : 7,60, ex aequo, tirage, galette sans note non classée, hors concours retiré.
- Podium : invisible avant publication, puis prénom + initiale, sans aucune note.
- Rappel J-3 : mis en file une seule fois par personne.

## Parcours testés dans le navigateur

| Parcours | Résultat |
| --- | --- |
| Landing à 360 px de large (T13) | Aucun défilement horizontal |
| Connexion avec un mauvais mot de passe | « E-mail ou mot de passe incorrect. » |
| Espace organisateurs : compteurs, liste, désistement d'un confirmé | Le premier en attente devient confirmé, e-mail « place libérée » en file |
| Export CSV (T14) | Fichier avec BOM UTF-8, séparateur `;`, accents corrects dans Excel |
| Jury (compte Karim) | Aucun nom de participant affiché ; fiche incomplète refusée avec un message ; « Non goûté » enregistré comme vide |
| Publication du podium | Visible sur la landing : 3 premiers par catégorie, prénom + initiale |
| Page de désistement | Confirmation, puis « Désistement déjà enregistré » au rechargement |
| Grille Excel de repli | 350 formules sans erreur ; exemple = 7,60 ; égalité et départage par le goût identiques à la base |

## Non vérifié

- L'envoi réel par Resend : la fonction a été relue et sa syntaxe vérifiée, mais elle n'a pas pu être exécutée depuis l'environnement de développement. À tester après déploiement (étape 4 de `MISE-EN-LIGNE.md`).
- Le rendu des polices Google Fonts (bloquées dans l'environnement de test ; polices de secours utilisées pour les captures).
- Un audit de sécurité par une seconde IA (Codex) : à faire sur le dépôt GitHub avant le rendu.
