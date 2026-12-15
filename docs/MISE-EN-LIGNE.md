# Mise en ligne pas à pas

## 1. Supabase (base de données et comptes)

1. **SQL Editor > New query** : coller `supabase/schema.sql`, puis **Run**.
2. **Authentication > Users > Add user > Create new user**, en cochant *Auto Confirm User*, pour :
   `claire@demo.lefourducanal.fr`, `karim@demo.lefourducanal.fr`, `dubois@demo.lefourducanal.fr`.
3. **SQL Editor** : exécuter `supabase/comptes-demo.sql`. Le résultat doit afficher 3 lignes.
4. **Authentication > Sign In / Providers** : désactiver *Allow new users to sign up*.
5. *(Démo uniquement)* : exécuter `supabase/donnees-demo.sql`. **Attention : ce script efface les inscriptions existantes.**

## 2. GitHub (versionner le code)

1. Sur github.com : **New repository**, nommé `four-du-canal`, **Private**, sans README.
2. Sur la page du dépôt vide : **uploading an existing file**. Glisser **le contenu** du dossier (pas le dossier lui-même), puis **Commit changes**.

## 3. Cloudflare Pages (URL de démonstration)

1. dash.cloudflare.com > **Workers & Pages > Create > Pages > Connect to Git**, puis choisir le dépôt `four-du-canal`.
2. Framework preset : **None**. Build command : *vide*. Build output directory : `/`.
3. **Save and Deploy**. L'URL est du type `https://four-du-canal.pages.dev`.
4. Plus tard, en production : *Custom domains* > `concours.lefourducanal.fr` (demande l'accès au DNS chez OVH).

## 4. E-mails en environnement de test (Resend)

1. Créer un compte sur resend.com. **L'adresse du compte est la seule qui recevra les tests.**
2. **API Keys > Create API Key** (permission *Sending access*). Copier la clé `re_…`.
3. Supabase > **Edge Functions > Deploy a new function > Via Editor**. Nom : `send-emails`. Coller `supabase/functions/send-emails/index.ts`, puis **Deploy**.
4. Supabase > **Edge Functions > Secrets** :
   - `RESEND_API_KEY` = la clé `re_…`
   - `TEST_RECIPIENT` = l'adresse du compte Resend
   - `EMAIL_REPLY_TO` = `contact.lefourducanal@gmail.com`
5. Dans `admin.html`, onglet E-mails : **Envoyer les e-mails en attente (test)**. Le statut passe à « Test envoyé » et les messages arrivent dans la boîte de test, avec l'objet `[TEST pour adresse-du-participant]`.

Si l'envoi renvoie une erreur 401 : dans les réglages de la fonction, désactiver *Verify JWT*. La fonction vérifie elle-même que l'appel vient d'une organisatrice connectée.

## 5. Envoi automatique toutes les minutes (tâches planifiées)

1. Crée un secret aléatoire d'au moins 32 caractères, par exemple avec le générateur de ton gestionnaire de mots de passe, **sans espace ni apostrophe**. Ne le partage pas.
2. **Edge Functions > Secrets** : ajoute `CRON_SECRET` = ce secret.
3. **Edge Functions > send-emails > Code** : colle la dernière version de `supabase/functions/send-emails/index.ts`, puis **Deploy**. **Après chaque déploiement, vérifie dans Settings que Verify JWT est désactivé** : un redéploiement depuis l'éditeur peut le réactiver, et la tâche planifiée est alors rejetée (`401 UNAUTHORIZED_NO_AUTH_HEADER`). La fonction contrôle elle-même ses appelants : le secret de la tâche, ou une organisatrice connectée.
4. **SQL Editor** : ouvre `supabase/cron-emails.sql`, remplace `COLLE_ICI_TON_CRON_SECRET` par **le même secret**, puis **Run** sans rien sélectionner. Le résultat affiche 2 tâches actives : `envoi-emails` (toutes les minutes) et `rappel-j3` (6 janvier, 9 h à Paris).
5. Test : inscris quelqu'un sur la page publique, attends une minute ; l'e-mail arrive dans la boîte de test et le journal indique « Test envoyé ».
6. Suivi : **Integrations > Cron** (ou la table `cron.job_run_details`) montre l'historique des exécutions.

Pour arrêter l'envoi automatique : `select cron.unschedule('envoi-emails');` dans le SQL Editor.

## 6. Passer en réel (hors périmètre V1)

- Vérifier le domaine `lefourducanal.fr` dans Resend (enregistrements DNS chez OVH, via Thomas).
- Secrets `EMAIL_MODE=production` et `EMAIL_FROM=Le Four du Canal <concours@lefourducanal.fr>`.
- Dans `assets/config.js` : `PROTOTYPE = false`.
- Compléter `mentions-legales.html` (forme juridique, adresse, SIRET).
- Retirer les comptes de démo, créer ceux de Claire, Julien, Karim et Mme Dubois.
