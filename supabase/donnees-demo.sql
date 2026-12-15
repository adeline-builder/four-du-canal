-- =====================================================================
-- Données fictives pour la démonstration (facultatif)
-- 14 inscriptions inventées, dont 2 en liste d'attente si la capacité
-- est réglée à 12, et des notes pour simuler la fin du concours.
-- À lancer APRÈS comptes-demo.sql. Efface les inscriptions existantes.
-- =====================================================================
-- Vide les tables et remet les numéros de galettes à 1
truncate public.email_log, public.scores, public.registrations restart identity;
update public.settings set capacity = 12, podium_publie = false;

insert into public.registrations
  (first_name, last_name, age, category, email, phone, parent_name, galette_name, contains_nuts, allergens,
   consent_image, consent_news, deja_client, status, created_at)
values
  ('Léa',     'Martin',  34, 'adultes', 'lea.martin@exemple.fr',   '0611111111', null,          'La classique du canal', true,  null,               true,  true,  'oui', 'confirme', now() - interval '6 days'),
  ('Paul',    'Durand',  52, 'adultes', 'paul.durand@exemple.fr',  '0622222222', null,          'Pomme-cannelle',        false, 'Gluten, lait, œuf', true,  false, 'non', 'confirme', now() - interval '6 days'),
  ('Inès',    'Roux',    28, 'adultes', 'ines.roux@exemple.fr',    '0633333333', null,          'Pistache-griotte',      true,  null,               false, true,  'non', 'confirme', now() - interval '5 days'),
  ('Marc',    'Blanc',   61, 'adultes', 'marc.blanc@exemple.fr',   '0644444444', null,          'Briochée provençale',   false, 'Fleur d''oranger', true,  false, 'oui', 'confirme', now() - interval '5 days'),
  ('Sophie',  'Bernard', 45, 'adultes', 'sophie.b@exemple.fr',     '0655555555', null,          'Chocolat-poire',        false, null,               true,  true,  'non', 'confirme', now() - interval '4 days'),
  ('Hugo',    'Lefèvre', 16, 'adultes', 'famille.lefevre@exemple.fr','0666666666','Nathalie Lefèvre','Frangipane-yuzu',   true,  null,               true,  false, 'non', 'confirme', now() - interval '4 days'),
  ('Nadia',   'Haddad',  39, 'adultes', 'nadia.h@exemple.fr',      '0677777777', null,          null,                    false, 'Sans fruits à coque', true, true,  'non', 'confirme', now() - interval '3 days'),
  ('Jeanne',  'Morel',   12, 'enfants', 'famille.morel@exemple.fr','0688888888', 'Julien Morel','La galette de Jeanne', true,  null,               true,  false, 'oui', 'confirme', now() - interval '3 days'),
  ('Lucas',   'Petit',   10, 'enfants', 'anne.petit@exemple.fr',   '0699999999', 'Anne Petit',  'Choco-banane',          false, null,               false, false, 'non', 'confirme', now() - interval '2 days'),
  ('Emma',    'Garcia',   9, 'enfants', 'garcia@exemple.fr',       '0610101010', 'Carlos Garcia','Galette arc-en-ciel',  false, 'Colorants',        true,  true,  'non', 'confirme', now() - interval '2 days'),
  ('Noah',    'Fontaine',11, 'enfants', 'fontaine@exemple.fr',     '0620202020', 'Claire Fontaine','Frangipane maison',  true,  null,               true,  false, 'oui', 'confirme', now() - interval '1 day'),
  ('Chloé',   'Mercier', 13, 'enfants', 'mercier@exemple.fr',      '0630303030', 'Paul Mercier','Pomme-caramel',        false, null,               true,  false, 'non', 'confirme', now() - interval '1 day'),
  ('Thomas',  'Girard',  30, 'adultes', 'thomas.g@exemple.fr',     '0640404040', null,          'Marron-chocolat',       true,  null,               true,  false, 'non', 'attente',  now() - interval '12 hours'),
  ('Camille', 'Lambert', 27, 'adultes', 'camille.l@exemple.fr',    '0650505050', null,          null,                    false, null,               false, false, 'non', 'attente',  now() - interval '6 hours');

-- Pointage du jour J : toutes présentes, sauf Nadia marquée absente
update public.registrations set present = true  where status = 'confirme' and first_name <> 'Nadia';
update public.registrations set present = false where first_name = 'Nadia';

-- Notes : Claire, Karim et Mme Dubois (qui ne goûte pas les galettes aux fruits à coque)
insert into public.scores (registration_id, juror_id, criterion, value)
select r.id, p.id, c.criterion,
       case
         when p.display_name = 'Mme Dubois' and r.contains_nuts and c.criterion = 'gout' then null
         else least(10, greatest(3, 5 + (abs(hashtext(r.first_name || p.display_name || c.criterion)) % 5)))
       end
  from public.registrations r
  cross join public.profiles p
  cross join (values ('gout'), ('aspect'), ('technique'), ('originalite')) as c(criterion)
 where r.status = 'confirme' and r.present;

-- Deux galettes à égalité parfaite pour montrer le tirage à la fève
update public.scores s set value = t.value
  from public.scores t
  join public.registrations rt on rt.id = t.registration_id and rt.first_name = 'Lucas'
  join public.registrations rs on rs.first_name = 'Chloé'
 where s.registration_id = rs.id and s.juror_id = t.juror_id and s.criterion = t.criterion;

-- Une galette présente pas encore notée par Karim (pour montrer le blocage de la publication)
delete from public.scores s
 using public.registrations r, public.profiles p
 where s.registration_id = r.id and s.juror_id = p.id
   and r.first_name = 'Marc' and p.display_name = 'Karim';

select first_name, category, status, present from public.registrations order by category, numero;
