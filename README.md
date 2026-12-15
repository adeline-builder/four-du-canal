# Concours de galettes du Four du Canal

Prototype réalisé pour le cas pratique Uncode School « Le Four du Canal ». **Niveau 3** : landing page avec inscription, outil pour les organisateurs et le jury, e-mails envoyés en environnement de test.

## Ce qui fonctionne réellement

| Partie | État | Détail |
| --- | --- | --- |
| Landing page (`index.html`) | Fonctionnel | Présentation, places restantes en direct, inscription, liste d'attente, podium publié |
| Inscription | Fonctionnel | Validation dans le navigateur **et** dans la base, mineurs inscrits par un parent, consentements séparés, anti-robot, anti-doublon |
| Désistement (`desistement.html`) | Fonctionnel | Lien personnel ; la place passe au premier de la liste d'attente |
| Espace organisateurs (`admin.html`) | Fonctionnel | Inscrits, pointage, hors concours, désistement, export CSV, classement, podium, réglages |
| Espace jury (`jury.html`) | Fonctionnel | Notation à l'aveugle (numéro, galette, allergènes), « non goûté » possible |
| Classement | Fonctionnel | Calculé par la base pour les galettes pointées présentes (pointage obligatoire : À pointer / Présente / Absente) : goût ×2, moyenne des jurés ayant noté, ex aequo départagés par un tirage complet. Podium publiable seulement quand toutes les fiches sont complètes |
| E-mails | **Environnement de test, envoi automatique** | File d'envoi (`email_log`) traitée toutes les minutes par une tâche planifiée, rappel J-3 programmé le 6 janvier à 9 h ; bouton d'envoi immédiat en secours. L'envoi part vers **une seule adresse de test** via Resend. Aucun participant ne reçoit d'e-mail |
| Repli jour J | Fourni | `docs/grille-repli-jour-J.xlsx` applique la même formule |

**Ce qui n'est pas fait :** paiement, envoi réel depuis le domaine lefourducanal.fr (domaine à vérifier), intégration dans WordPress (la page est séparée, avec un lien depuis le site), envoi aux vrais participants (domaine à vérifier).

## Lancer le projet

Le site est fait de fichiers statiques : **pas d'installation, pas de build**.

1. **Base de données** : dans Supabase > SQL Editor, exécuter `supabase/schema.sql`, puis `supabase/comptes-demo.sql` après avoir créé les 3 comptes (voir `docs/MISE-EN-LIGNE.md`). `supabase/donnees-demo.sql` ajoute des données fictives, à utiliser seulement pour la démo.
2. **Connexion** : URL du projet et clé publique dans `assets/config.js`.
3. **En local** : `python3 -m http.server 8000` dans ce dossier, puis ouvrir http://localhost:8000.
4. **En ligne** : Cloudflare Pages, sans commande de build, dossier de sortie `/` (voir `docs/MISE-EN-LIGNE.md`).
5. **E-mails (facultatif)** : déployer `supabase/functions/send-emails`, définir ses secrets, puis lancer `supabase/cron-emails.sql` pour l'envoi automatique (voir `docs/MISE-EN-LIGNE.md`).

## Comptes de démonstration

| Compte | Rôle | Accès |
| --- | --- | --- |
| claire@demo.lefourducanal.fr | Organisatrice et jurée | `admin.html` et `jury.html` |
| karim@demo.lefourducanal.fr | Juré | `jury.html` |
| dubois@demo.lefourducanal.fr | Jurée | `jury.html` |

## Sécurité : qui peut faire quoi

Les droits sont vérifiés **dans la base** (RLS Supabase et fonctions SQL), pas dans le navigateur :

- Un visiteur ne peut que lire les infos publiques, s'inscrire, se désister avec son lien et voir le podium publié.
- Un juré ne voit ni les noms ni les coordonnées, ne lit que ses propres notes et ne peut pas noter à la place d'un autre.
- Seuls les organisateurs voient les inscrits, le classement et le journal des e-mails.
- Les inscriptions publiques sont fermées côté Supabase Auth.

### Audit de sécurité par une seconde IA (Codex, 15 décembre)

Revue statique du dépôt, en lecture seule. **Aucune vulnérabilité critique relevée.** Les points forts cités : RLS sur toutes les tables, fonctions internes non exposées, échappement HTML, clé publique utilisée comme prévu, envoi d'e-mails réservé aux organisateurs côté serveur, verrou sur le décompte des places.

| Recommandation | Décision | Raison |
| --- | --- | --- |
| Intégrité de la notation (galettes éligibles, clôture) | **Corrigé** | Les notes ne sont acceptées que sur des galettes confirmées et en concours, et sont verrouillées dès la publication du podium (`patch-audit.sql`, 3 tests ajoutés) |
| Lien de désistement confidentiel | **Corrigé en partie** | `Referrer-Policy: no-referrer` et jeton retiré de la barre d'adresse après lecture. Expiration du jeton : production |
| URL des e-mails et CORS fixés côté serveur | **Corrigé** | Secret `SITE_URL` dans l'Edge Function |
| Version du SDK Supabase épinglée | **Corrigé** | `@supabase/supabase-js@2.120.0` |
| Tester la matrice des droits | **Déjà fait** | 63 tests locaux par rôle + contrôles sur la base en ligne (`docs/VERIFICATIONS.md`) |
| Anti-robot serveur (Turnstile), limitation par IP, double opt-in | Production | Utile avant une ouverture au public ; disproportionné pour la démo |
| Réservation atomique et idempotence des e-mails, quota global | Production | Bouton désactivé pendant l'envoi, lots de 50 : risque de doublon faible en test |
| Schéma privé pour les fonctions internes, `search_path` vide | Production | Fonctions déjà non exécutables par l'API ; durcissement supplémentaire |
| Minimisation des colonnes chargées, exports, CSP | Production | Données fictives en démo |

**Limites restantes du prototype :** protections anti-abus du formulaire limitées (champ piège, doublons, 30 secondes par adresse), pas d'audit professionnel ni de test d'intrusion, projet Supabase gratuit mis en pause après 7 jours sans activité.

## Vérifications

`docs/VERIFICATIONS.md` donne le détail. En résumé : 63 tests automatiques de la base, rôle par rôle, tous réussis (`tests/db_tests.sh`), et les parcours testés dans un navigateur (inscription, erreurs, mineur, désistement, admin, jury, podium, CSV, mobile 360 px).

## Structure

```
index.html            landing page + formulaire
desistement.html      page du lien de désistement
admin.html            espace organisateurs
jury.html             espace jury
mentions-legales.html mentions légales + confidentialité (modèle à compléter)
assets/               styles, scripts, modèles d'e-mails, configuration
supabase/             schéma SQL, comptes et données de démo, Edge Function
docs/                 mise en ligne, vérifications, grille Excel de repli
tests/                tests SQL de la base
```
