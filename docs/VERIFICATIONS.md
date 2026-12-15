# Vérifications effectuées

Le 14 décembre 2026, sur une copie locale de la base (PostgreSQL 16 avec les rôles Supabase `anon` et `authenticated` et la RLS active), et dans un navigateur Chromium (Playwright) branché sur cette base.

## Les trois vérifications à présenter

| Vérification | Comment | Résultat |
| --- | --- | --- |
| **1. Inscription valide et cas d'erreur** | Formulaire envoyé vide, puis enfant de 10 ans sans parent, e-mail et téléphone invalides, puis corrigé | Erreurs sous chaque champ (« Indiquez une adresse e-mail valide… », « Pour un mineur, indiquez le nom du parent… »), puis confirmation, ligne créée, e-mail mis en file, places restantes 20 → 19 |
| **2. Un visiteur ou un juré ne peut pas lire les données personnelles** | Requêtes directes à la base en anonyme, avec un compte sans rôle et avec un compte juré | Anonyme : `permission denied`. Compte sans rôle et juré : 0 inscription visible. Le juré ne reçoit que numéro, galette et allergènes |
| **3. Le classement applique la règle de la cliente** | Exemple de la note de cadrage (goût noté par 2 jurés sur 3), puis deux galettes à égalité | 7,60 / 10 comme calculé à la main ; égalité signalée « tirage à la fève », puis ordre appliqué après saisie |

## Vérifications sur la version en ligne (14 décembre, après déploiement)

URL : https://four-du-canal.adeline-webmeup.workers.dev, base Supabase réelle.

| Vérification | Résultat |
| --- | --- |
| La landing lit la base (places, lieu) | « 20 places sur 20 encore libres », aucune erreur dans la console |
| Fichiers non publics (schéma SQL, tests, grille Excel, README, configuration) | 404 |
| Lecture directe des tables par un anonyme (registrations, scores, email_log, profiles, settings) | Refusée par Supabase (401, permission denied) |
| Appel anonyme de classement, jury_galettes, queue_reminders, _cancel | Refusé (401) |
| Connexion de Claire sur l'espace organisateurs | Liste, compteurs et classement corrects avec les données de démo |
| Connexion de Karim sur l'espace organisateurs | Refusée, comme prévu (rôle juré) |
| Connexion de Karim sur l'espace jury | Fiches avec numéro, galette et allergènes, sans aucun nom ; 11 galettes notées sur 12 |
| E-mails en environnement de test (Resend) | Inscription en liste d'attente + désistement d'un confirmé : 2 e-mails en file, envoyés en test, reçus dans la boîte de test avec l'objet [TEST pour …] ; le lien de désistement de l'e-mail annule bien l'inscription |

Panne trouvée et corrigée en ligne : la fonction d'envoi répondait 403. Le journal Supabase a montré que le rôle serveur (`service_role`) n'avait pas de droits sur les tables, puisque l'accès automatique avait été désactivé à la création du projet. Correction : droits ajoutés à `schema.sql`. Invisible en local, où ce rôle avait des droits par défaut.

E-mails HTML avec bouton de désistement (version texte conservée en secours) : les 4 modèles ont été générés et vérifiés à l'écran sur ordinateur (640 px) et sur mobile (360 px). Un prénom contenant une balise HTML est affiché comme du texte, il n'est pas interprété.

Panne n°2 (envoi automatique) : la tâche planifiée tournait chaque minute mais recevait `401 UNAUTHORIZED_NO_AUTH_HEADER`. Diagnostic par une requête sur `cron.job_run_details`, `net._http_response` et `email_log` : le réglage Verify JWT s'était réactivé au redéploiement. Correction : réglage désactivé, documenté dans `MISE-EN-LIGNE.md`.

Revue du formulaire (module « Textes, formulaires et erreurs ») : les champs obligatoires n'étaient pas signalés. Correction : astérisque sur chaque champ obligatoire, légende en tête de formulaire, mention « facultatif » conservée, attributs `required` et `aria-required` pour les lecteurs d'écran. Parcours d'inscription d'un mineur retesté.

Test utilisateur : un mot de passe saisi dans le champ e-mail produisait un message trop vague. Correction : la page indique désormais que le premier champ attend une adresse e-mail (commit 2).

## Vérification 4 : audit par une seconde IA (Codex)

Revue statique du dépôt par Codex, qui n'a pas écrit le code. Aucune vulnérabilité critique. Ses recommandations ont été triées une à une (tableau dans le README) : 4 corrigées, 1 déjà couverte par les tests, les autres reportées à une mise en production avec la raison. Correctif principal : notes verrouillées dès la publication du podium et refusées sur une galette désistée ou hors concours.

## Vérification 5 : test utilisateur du classement (15 décembre)

Deux défauts trouvés en testant l'espace organisateurs :

| Défaut constaté | Correction | Test |
| --- | --- | --- |
| Ordre du tirage libre : « 1 et 3 » ou « 1 et 1 » levaient l'égalité | Choix limité à 1er, 2e… selon le nombre d'ex aequo ; égalité levée seulement si l'ordre est complet et sans doublon ; valeur hors 1 à 50 refusée par la base ; tirage verrouillé une fois le podium publié | 3 tests SQL + test navigateur |
| Podium publiable avec des galettes non notées | Pointage obligatoire à trois états (À pointer / Présente / Absente) : une galette « À pointer » bloque la publication, un oubli ne peut plus écarter une galette sans alerte. La case « Présent » fait foi : seules les galettes présentes sont vues par le jury et classées. Publication refusée par la base tant qu'une galette présente n'a pas la fiche complète de chaque juré, ou qu'une égalité du podium n'est pas départagée ; le message dit quoi faire | 9 tests SQL + test navigateur |

## Tests automatiques de la base : 63 réussis sur 63

Script : `tests/db_tests.sh`.

- Inscriptions : adulte valide, e-mail invalide, champs vides, enfant sans parent, ado de 15 ans sans parent, enfant de 5 ans, doublon, robot, règlement exigé une fois publié.
- Places : liste d'attente au-delà de la capacité, rang 1, places restantes à 0, hausse de capacité qui promeut la liste d'attente.
- Désistement : promotion du premier en attente, e-mail « place libérée », lien réutilisé ou inconnu refusé.
- Droits : anonyme, compte sans rôle, juré, organisatrice ; fonctions internes inaccessibles ; juré qui note à la place d'un autre refusé ; note de 11 refusée.
- Classement : 7,60, ex aequo, tirage, galette sans note non classée, hors concours retiré.
- Podium : invisible avant publication, puis prénom + initiale, sans aucune note.
- Rappel J-3 : mis en file une seule fois par personne.
- Classement et publication : tirage en double ou incomplet, publication refusée (fiche manquante, égalité), acceptée quand tout est complet ; galette « À pointer » bloquant la publication ; galette absente invisible du jury, non classée, non notable.
- Intégrité de la notation (après audit) : notes refusées une fois le podium publié, refusées sur une galette désistée, acceptées de nouveau si le podium est retiré.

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

- Les tâches planifiées (`cron-emails.sql`) : `pg_cron`, `pg_net` et le Vault n'existent que sur Supabase. Vérifiés localement : la préparation du rappel, l'impossibilité de l'appeler depuis l'API, le refus du script si le secret n'est pas remplacé. À tester en ligne : inscription, puis e-mail reçu en moins d'une minute.

- L'envoi à de vrais participants : impossible sans domaine vérifié (prévu hors V1).
