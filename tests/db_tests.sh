#!/bin/bash
# Tests de la base, rôle par rôle. Usage : bash tests/db_tests.sh
P="psql -h /tmp/pg -p 5433 -U postgres -d t -X -A -t -q"
pass=0; fail=0
check() { # nom, attendu (regex), sql
  out=$($P -c "$3" 2>&1)
  if echo "$out" | grep -Eq "$2"; then echo "OK   $1"; pass=$((pass+1)); else echo "FAIL $1"; echo "     -> $out"; fail=$((fail+1)); fi
}
anon()  { echo "set role anon; $1"; }
user()  { echo "set role authenticated; set request.jwt.claim.sub = '$1'; $2"; }
ORG=11111111-1111-1111-1111-111111111111; KARIM=22222222-2222-2222-2222-222222222222; DUBOIS=33333333-3333-3333-3333-333333333333; INTRUS=44444444-4444-4444-4444-444444444444

$P -c "delete from email_log; delete from scores; delete from registrations; delete from profiles; delete from auth.users; update settings set capacity=3, podium_publie=false, reglement_url=null;"
$P -c "insert into auth.users values ('$ORG','claire@test.fr'),('$KARIM','karim@test.fr'),('$DUBOIS','dubois@test.fr'),('$INTRUS','intrus@test.fr');
       insert into profiles values ('$ORG','organisateur','Claire'),('$KARIM','jure','Karim'),('$DUBOIS','jure','Mme Dubois');"

adulte() { echo "{\"first_name\":\"$1\",\"last_name\":\"$2\",\"age\":$3,\"email\":\"$4\",\"phone\":\"06 12 34 56 78\",\"contains_nuts\":true,\"galette_name\":\"$5\"}"; }

echo "--- T1 / T2 / T3 / T4 : inscriptions et validation"
check "T1 inscription valide adulte"         '"status": "confirme"'  "$(anon "select register('$(adulte Léa Martin 34 lea@test.fr Frangipane)'::jsonb);")"
check "T1 e-mail de confirmation en file"    '^1$'                   "select count(*) from email_log where type='confirmation' and recipient='lea@test.fr';"
check "T2 e-mail invalide refusé"            'adresse e-mail valide' "$(anon "select register('{\"first_name\":\"A\",\"last_name\":\"B\",\"age\":30,\"email\":\"pas-un-mail\",\"phone\":\"0612345678\",\"contains_nuts\":false}'::jsonb);")"
check "T2 champs vides refusés"              'prénom.*|nom du participant' "$(anon "select register('{\"age\":30,\"email\":\"x@y.fr\",\"phone\":\"0612345678\",\"contains_nuts\":false}'::jsonb);")"
check "T2 aucune ligne créée par les refus"  '^1$'                   "select count(*) from registrations;"
check "T3 enfant sans parent refusé"         'nom du parent'         "$(anon "select register('$(adulte Tom Petit 10 parent@test.fr Choco)'::jsonb);")"
check "T3 ado 15 ans sans parent refusé"     'nom du parent'         "$(anon "select register('$(adulte Max Ado 15 ado@test.fr X)'::jsonb);")"
check "T3 enfant avec parent accepté"        '"category": "enfants"' "$(anon "select register('{\"first_name\":\"Tom\",\"last_name\":\"Petit\",\"age\":10,\"email\":\"parent@test.fr\",\"phone\":\"0612345678\",\"parent_name\":\"Anne Petit\",\"contains_nuts\":false}'::jsonb);")"
check "T4 enfant de 5 ans refusé"            'partir de 7 ans'       "$(anon "select register('{\"first_name\":\"Zoé\",\"last_name\":\"Petit\",\"age\":5,\"email\":\"parent@test.fr\",\"phone\":\"0612345678\",\"parent_name\":\"Anne Petit\",\"contains_nuts\":false}'::jsonb);")"
check "Doublon refusé"                       'déjà inscrit'          "$(anon "select register('$(adulte Léa Martin 34 lea@test.fr Frangipane)'::jsonb);")"
check "Robot (champ piège) refusé"           'refusée'               "$(anon "select register('{\"website\":\"spam\"}'::jsonb);")"
$P -c "update registrations set created_at = now() - interval '1 minute';"

echo "--- T5 / T6 / T7 : capacité, liste d'attente, désistement (capacité réglée à 3)"
check "3e inscription confirmée"             '"status": "confirme"'  "$(anon "select register('$(adulte Paul Durand 52 paul@test.fr Pomme)'::jsonb);")"
check "T5 4e inscription en liste d'attente" '"rank": 1.*"status": "attente"|"status": "attente".*"rank": 1' "$(anon "select register('$(adulte Inès Roux 28 ines@test.fr Pistache)'::jsonb);")"
check "T5 places restantes = 0"              '"restantes": 0'        "$(anon "select public_info();")"
TOKEN=$($P -c "select cancel_token from registrations where email='paul@test.fr';")
check "Page désistement : prénom seul"       '"first_name": "Paul"'  "$(anon "select registration_by_token('$TOKEN');")"
check "T6 désistement d'un confirmé"         '"promoted": true'      "$(anon "select cancel_by_token('$TOKEN');")"
check "T6 Inès promue confirmée"             '^confirme$'            "select status from registrations where email='ines@test.fr';"
check "T6 e-mail place libérée en file"      '^1$'                   "select count(*) from email_log where type='place_liberee' and recipient='ines@test.fr';"
check "T7 lien réutilisé refusé"             'deja_desiste'          "$(anon "select cancel_by_token('$TOKEN');")"
check "T7 lien inconnu refusé"               'introuvable'           "$(anon "select cancel_by_token(gen_random_uuid());")"

echo "--- T8 / T9 : droits d'accès"
check "Jury : aucune galette tant que personne n'est pointé présent" '^0$' "$(user $KARIM "select count(*) from jury_galettes();")"
$P -c "update registrations set present = true where status = 'confirme';"
check "T8 anonyme : lecture des inscriptions refusée" 'permission denied' "$(anon "select * from registrations;")"
check "T8 anonyme : classement refusé"       'permission denied'     "$(anon "select * from classement();")"
check "T8 compte sans rôle : 0 inscription visible" '^0$'            "$(user $INTRUS "select count(*) from registrations;")"
check "T9 juré : 0 inscription visible"      '^0$'                   "$(user $KARIM "select count(*) from registrations;")"
check "T9 juré : fiches sans identité"       'Frangipane'            "$(user $KARIM "select galette_name from jury_galettes();")"
check "T9 juré : classement refusé"          'acces_refuse'          "$(user $KARIM "select * from classement();")"
check "Organisatrice : voit toutes les inscriptions" '^4$'           "$(user $ORG "select count(*) from registrations;")"

echo "--- T10 / T11 : notes et classement"
$P -c "update registrations set present = true where status = 'confirme';"
LEA=$($P -c "select id from registrations where email='lea@test.fr';")
INES=$($P -c "select id from registrations where email='ines@test.fr';")
note() { # juré, inscription, goût, aspect, technique, originalité (NULL possible)
  echo "set role authenticated; set request.jwt.claim.sub = '$1';
  insert into scores (registration_id, juror_id, criterion, value) values
  ('$2','$1','gout',$3),('$2','$1','aspect',$4),('$2','$1','technique',$5),('$2','$1','originalite',$6)
  on conflict (registration_id, juror_id, criterion) do update set value = excluded.value;"; }
check "Juré : enregistre ses notes"          '^$'                    "$(note $ORG $LEA 8 7 6 9)"
$P -c "$(note $KARIM $LEA 8 7 6 9)" >/dev/null
$P -c "$(note $DUBOIS $LEA NULL 7 6 9)" >/dev/null
check "Juré : ne peut pas noter à la place d'un autre" 'row-level security' "$(user $KARIM "insert into scores (registration_id, juror_id, criterion, value) values ('$LEA','$DUBOIS','gout',1);")"
check "Juré : ne voit pas les notes des autres" '^4$'                "$(user $KARIM "select count(*) from scores;")"
check "Note hors 0-10 refusée"               'check constraint'      "$(user $KARIM "update scores set value = 11 where juror_id='$KARIM' and criterion='gout';")"
check "T10 exemple de la note : 7,60 / 10"   '^7\.60$'               "$(user $ORG "select note_finale from classement() where registration_id='$LEA';")"
$P -c "$(note $ORG $INES 8 7 6 9)" >/dev/null
$P -c "$(note $KARIM $INES 8 7 6 9)" >/dev/null
check "T11 égalité parfaite : ex aequo signalé" '^true\|1$'             "$(user $ORG "select ex_aequo::text || '|' || rang from classement() where registration_id='$INES';")"
$P -c "update registrations set tirage_ordre = 1 where id in ('$INES','$LEA');"
check "Tirage en double (1 et 1) : égalité maintenue" '^true\|1 true\|1$' "$(user $ORG "select string_agg(ex_aequo::text || '|' || rang, ' ' order by numero) from classement() where category='adultes';")"
$P -c "update registrations set tirage_ordre = 3 where id='$LEA';"
check "Tirage incomplet (1 et 3) : égalité maintenue" '^true\|1 true\|1$' "$(user $ORG "select string_agg(ex_aequo::text || '|' || rang, ' ' order by numero) from classement() where category='adultes';")"
check "Tirage invalide (0) refusé par la base" 'check constraint' "update registrations set tirage_ordre = 0 where id='$LEA';"
$P -c "update registrations set tirage_ordre = 1 where id='$INES'; update registrations set tirage_ordre = 2 where id='$LEA';"
check "T11 après tirage à la fève : Inès 1re, Léa 2e" '^false\|1 false\|2$'  "$(user $ORG "select string_agg(ex_aequo::text || '|' || rang, ' ' order by rang) from classement() where category='adultes';")"
check "Galette sans aucune note : non classée" '^false$'               "$(user $ORG "select complete::text from classement() where category='enfants';")"
$P -c "update registrations set hors_concours = true where email='parent@test.fr';"
check "Hors concours : retiré du classement" '^0$'                   "$(user $ORG "select count(*) from classement() where category='enfants';")"

echo "--- T12 : podium"
check "T12 podium invisible avant publication" '^$'                  "$(anon "select podium();")"
check "Publication refusée : fiche manquante d'un juré" 'Publication impossible.*Mme Dubois' "$(user $ORG "update settings set podium_publie = true;")"
check "Contrôle consultable avant publication" 'fiche incomplète' "$(user $ORG "select controle_publication();")"
$P -c "$(note $DUBOIS $INES NULL 7 6 9)" >/dev/null
$P -c "update registrations set tirage_ordre = null where id='$LEA';"
check "Publication refusée : égalité non départagée" 'Égalité non départagée' "$(user $ORG "update settings set podium_publie = true;")"
$P -c "update registrations set tirage_ordre = 2 where id='$LEA';"
check "Publication acceptée quand tout est complet" '^$' "$(user $ORG "update settings set podium_publie = true;")"
check "T12 podium publié : prénom + initiale, sans note" '"nom": "Inès R\.".*"rang": 1' "$(anon "select podium();")"
check "T12 podium : aucune note exposée"     '^0$'                   "$(anon "select count(*) from jsonb_array_elements(podium()) e where e ? 'note_finale' or e ? 'gout';")"


echo "--- Intégrité de la notation (audit)"
check "Notes refusées une fois le podium publié (upsert, comme la page jury)" 'row-level security' "$(user $KARIM "insert into scores (registration_id, juror_id, criterion, value) values ('$LEA','$KARIM','aspect',2) on conflict (registration_id, juror_id, criterion) do update set value = excluded.value;")"
check "Podium publié : la note de Karim n'a pas bougé" '^7$' "select value from scores s join profiles p on p.id = s.juror_id where p.display_name='Karim' and s.criterion='aspect' and s.registration_id='$LEA';"
$P -c "update settings set podium_publie = false;"
PAUL=$($P -c "select id from registrations where email='paul@test.fr';")
check "Notes refusées sur une galette désistée" 'row-level security' "$(user $KARIM "insert into scores (registration_id, juror_id, criterion, value) values ('$PAUL','$KARIM','gout',5);")"
check "Notes acceptées à nouveau après retrait du podium" '^$' "$(user $KARIM "update scores set value = 7 where juror_id='$KARIM' and criterion='aspect' and registration_id='$LEA';")"

echo "--- Pointage obligatoire"
$P -c "update registrations set present = null where id='$INES';"
check "Publication refusée : galette à pointer" 'à pointer Présente ou Absente' "$(user $ORG "update settings set podium_publie = true;")"
$P -c "update registrations set present = true where id='$INES';"

echo "--- Présence"
$P -c "update settings set podium_publie = false; update registrations set present = false where id='$INES';"
check "Galette pointée absente : invisible du jury" '^0$' "$(user $KARIM "select count(*) from jury_galettes() where registration_id='$INES';")"
check "Galette pointée absente : non classée" '^0$' "$(user $ORG "select count(*) from classement() where registration_id='$INES';")"
check "Galette pointée absente : notes refusées" 'row-level security' "$(user $KARIM "insert into scores (registration_id, juror_id, criterion, value) values ('$INES','$KARIM','aspect',5) on conflict (registration_id, juror_id, criterion) do update set value = excluded.value;")"
$P -c "update registrations set present = true where id='$INES';"

echo "--- Autres"
check "Juré : ne peut pas modifier les réglages" '^0$|UPDATE 0'      "$(user $KARIM "with u as (update settings set capacity = 99 returning 1) select count(*) from u;")"
check "Rappel J-3 : mis en file pour les confirmés" '^[0-9]+$'       "$(user $ORG "select queue_reminders();")"
check "Rappel J-3 : pas de doublon au 2e clic" '^0$'                 "$(user $ORG "select queue_reminders();")"
check "Anonyme : fonctions internes inaccessibles" 'permission denied' "$(anon "select _cancel(gen_random_uuid());")"
$P -c "update settings set reglement_url='https://exemple.fr/reglement.pdf';"
check "Règlement publié : acceptation exigée" 'accepter le règlement' "$(anon "select register('$(adulte Marc Blanc 40 marc@test.fr Y)'::jsonb);")"

$P -c "update settings set reglement_url=null;"
$P -c "update registrations set created_at = now() - interval '1 minute';"
anon_reg() { $P -c "$(anon "select register('$(adulte $1 Test 30 $2 G)'::jsonb);")" >/dev/null; }
$P -c "update settings set capacity = (select count(*) from registrations where status='confirme');"
anon_reg Alice alice@test.fr; anon_reg Bruno bruno@test.fr
check "Hausse de capacité : 2 en attente avant" '^2$' "select count(*) from registrations where status='attente';"
$P -c "update settings set capacity = capacity + 5;"
check "Hausse de capacité : liste d'attente promue" '^0$' "select count(*) from registrations where status='attente';"
check "Hausse de capacité : e-mails place libérée" '^2$' "select count(*) from email_log where type='place_liberee' and recipient in ('alice@test.fr','bruno@test.fr');"

echo; echo "Résultat : $pass réussis, $fail échoués"
