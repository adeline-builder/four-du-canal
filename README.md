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
| Classement | Fonctionnel | Calculé par la base : goût ×2, moyenne des jurés ayant noté, ex aequo signalés |
| E-mails | **Environnement de test** | File d'envoi réelle (`email_log`). L'envoi part vers **une seule adresse de test** via Resend. Aucun participant ne reçoit d'e-mail |
| Repli jour J | Fourni | `docs/grille-repli-jour-J.xlsx` applique la même formule |

**Ce qui n'est pas fait :** paiement, envoi réel depuis le domaine lefourducanal.fr (domaine à vérifier), intégration dans WordPress (la page est séparée, avec un lien depuis le site), rappel J-3 automatique (déclenché par un bouton).

## Lancer le projet

Le site est fait de fichiers statiques : **pas d'installation, pas de build**.

1. **Base de données** : dans Supabase > SQL Editor, exécuter `supabase/schema.sql`, puis `supabase/comptes-demo.sql` après avoir créé les 3 comptes (voir `docs/MISE-EN-LIGNE.md`). `supabase/donnees-demo.sql` ajoute des données fictives, à utiliser seulement pour la démo.
2. **Connexion** : URL du projet et clé publique dans `assets/config.js`.
3. **En local** : `python3 -m http.server 8000` dans ce dossier, puis ouvrir http://localhost:8000.
4. **En ligne** : Cloudflare Pages, sans commande de build, dossier de sortie `/` (voir `docs/MISE-EN-LIGNE.md`).
5. **E-mails (facultatif)** : déployer `supabase/functions/send-emails` et définir ses secrets.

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

**Limites du prototype :** pas de limitation du nombre de requêtes au-delà de la règle des 30 secondes par adresse, pas d'audit de sécurité professionnel, projet Supabase gratuit mis en pause après 7 jours sans activité.

## Vérifications

`docs/VERIFICATIONS.md` donne le détail. En résumé : 47 tests automatiques de la base, rôle par rôle, tous réussis (`tests/db_tests.sh`), et les parcours testés dans un navigateur (inscription, erreurs, mineur, désistement, admin, jury, podium, CSV, mobile 360 px).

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
