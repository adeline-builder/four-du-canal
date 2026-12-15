-- =====================================================================
-- Le Four du Canal — Concours de galettes des rois
-- Schéma Supabase : tables, règles d'accès (RLS) et fonctions
-- À coller dans Supabase > SQL Editor, puis "Run". Le script peut être
-- relancé : il supprime et recrée tout (ATTENTION : efface les données).
-- =====================================================================

drop table if exists public.email_log cascade;
drop table if exists public.scores cascade;
drop table if exists public.registrations cascade;
drop table if exists public.profiles cascade;
drop table if exists public.settings cascade;

-- ---------------------------------------------------------------------
-- 1. TABLES
-- ---------------------------------------------------------------------

-- Réglages du concours (une seule ligne)
create table public.settings (
  id            int primary key default 1 check (id = 1),
  capacity      int  not null default 20 check (capacity between 1 and 200),
  event_date    date not null default '2027-01-09',
  lieu          text not null default 'Lieu confirmé le 19 décembre au plus tard (boutique Le Four du Canal ou salle des fêtes voisine).',
  reglement_url text,            -- vide tant que la cliente n'a pas fourni le règlement
  podium_publie boolean not null default false,
  updated_at    timestamptz not null default now()
);
insert into public.settings (id) values (1);

-- Comptes connectés : organisateurs et jurés
create table public.profiles (
  id           uuid primary key references auth.users(id) on delete cascade,
  role         text not null check (role in ('organisateur', 'jure')),
  display_name text not null
);

-- Inscriptions
create table public.registrations (
  id              uuid primary key default gen_random_uuid(),
  numero          int generated always as identity,          -- numéro de passage (anonyme pour le jury)
  created_at      timestamptz not null default now(),
  first_name      text not null,
  last_name       text not null,
  age             int  not null check (age between 7 and 120),
  category        text not null check (category in ('enfants', 'adultes')),
  email           text not null,          -- e-mail de contact (celui du parent pour un mineur)
  phone           text not null,          -- téléphone de contact (celui du parent pour un mineur)
  parent_name     text,                   -- obligatoire si mineur
  galette_name    text,
  contains_nuts   boolean not null,
  allergens       text,
  consent_image   boolean not null default false,
  consent_news    boolean not null default false,
  consent_at      timestamptz not null default now(),
  deja_client     text check (deja_client in ('oui', 'non')),
  status          text not null check (status in ('confirme', 'attente', 'desiste')),
  status_at       timestamptz not null default now(),
  present         boolean,               -- pointage du jour J : vrai = présente, faux = absente, vide = à pointer
  hors_concours   boolean not null default false,
  tirage_ordre    int check (tirage_ordre between 1 and 50), -- ordre saisi après tirage au sort à la fève (ex aequo)
  cancel_token    uuid not null unique default gen_random_uuid(),
  check (age >= 18 or parent_name is not null)
);
create index on public.registrations (status, created_at);

-- Notes du jury : une ligne par jury x galette x critère ; value vide = "non goûté"
create table public.scores (
  id              uuid primary key default gen_random_uuid(),
  registration_id uuid not null references public.registrations(id) on delete cascade,
  juror_id        uuid not null references public.profiles(id) on delete cascade,
  criterion       text not null check (criterion in ('gout', 'aspect', 'technique', 'originalite')),
  value           int  check (value between 0 and 10),
  updated_at      timestamptz not null default now(),
  unique (registration_id, juror_id, criterion)
);

-- Journal des e-mails (file d'attente + historique)
create table public.email_log (
  id              uuid primary key default gen_random_uuid(),
  created_at      timestamptz not null default now(),
  registration_id uuid references public.registrations(id) on delete cascade,
  type            text not null check (type in ('confirmation', 'attente', 'rappel', 'place_liberee')),
  recipient       text not null,
  status          text not null default 'en_attente' check (status in ('en_attente', 'test_envoye', 'envoye', 'echec')),
  sent_at         timestamptz,
  detail          text
);

-- ---------------------------------------------------------------------
-- 2. FONCTIONS UTILITAIRES DE RÔLE
-- ---------------------------------------------------------------------
create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as
$$ select role from public.profiles where id = auth.uid() $$;

create or replace function public.is_organizer() returns boolean
language sql stable security definer set search_path = public as
$$ select coalesce(public.my_role() = 'organisateur', false) $$;

create or replace function public.is_juror() returns boolean
language sql stable security definer set search_path = public as
$$ select coalesce(public.my_role() in ('jure', 'organisateur'), false) $$;
-- Note : Claire est à la fois organisatrice et jurée, d'où 'organisateur' accepté ici.

-- ---------------------------------------------------------------------
-- 3. RLS : tout est fermé par défaut, on ouvre au cas par cas
-- ---------------------------------------------------------------------
alter table public.settings      enable row level security;
alter table public.profiles      enable row level security;
alter table public.registrations enable row level security;
alter table public.scores        enable row level security;
alter table public.email_log     enable row level security;

-- Réglages : lecture et modification par les organisateurs (le public passe par public_info())
create policy settings_org_select on public.settings for select to authenticated using (public.is_organizer());
create policy settings_org_update on public.settings for update to authenticated using (public.is_organizer()) with check (public.is_organizer());

-- Profils : chacun voit le sien, les organisateurs voient tout
create policy profiles_self on public.profiles for select to authenticated using (id = auth.uid() or public.is_organizer());

-- Inscriptions : organisateurs uniquement (le public passe par register(), les jurés par jury_galettes())
create policy reg_org_select on public.registrations for select to authenticated using (public.is_organizer());
create policy reg_org_update on public.registrations for update to authenticated using (public.is_organizer()) with check (public.is_organizer());

-- Notes : un juré gère ses propres notes, les organisateurs lisent tout
create policy scores_select on public.scores for select to authenticated using (juror_id = auth.uid() or public.is_organizer());
-- Notation : ouverte jusqu'à la publication du podium, sur les seules galettes confirmées et en concours
create or replace function public.notation_ouverte() returns boolean
language sql stable security definer set search_path = public as
$$ select not podium_publie from public.settings where id = 1 $$;
create or replace function public.galette_notable(p_reg uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.registrations
                   where id = p_reg and status = 'confirme' and not hors_concours and present) $$;
create policy scores_insert on public.scores for insert to authenticated
  with check (juror_id = auth.uid() and public.is_juror()
              and public.notation_ouverte() and public.galette_notable(registration_id));
create policy scores_update on public.scores for update to authenticated
  using (juror_id = auth.uid() and public.is_juror() and public.notation_ouverte())
  with check (juror_id = auth.uid() and public.is_juror()
              and public.notation_ouverte() and public.galette_notable(registration_id));

-- Journal des e-mails : organisateurs en lecture
create policy email_org_select on public.email_log for select to authenticated using (public.is_organizer());

-- Droits sur les tables (l'option "accès automatique" est désactivée dans le projet)
grant usage on schema public to anon, authenticated;
revoke all on all tables in schema public from anon, authenticated;
grant select, update on public.settings to authenticated;
grant select on public.profiles to authenticated;
grant select, update (present, hors_concours, tirage_ordre, galette_name) on public.registrations to authenticated;
grant select on public.registrations to authenticated;
grant select, insert, update on public.scores to authenticated;
grant select on public.email_log to authenticated;
-- Rôle serveur (Edge Function send-emails) : nécessaire car l'accès automatique est désactivé
grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

-- ---------------------------------------------------------------------
-- 4. FONCTIONS INTERNES (non appelables depuis le navigateur)
-- ---------------------------------------------------------------------

-- Ajoute un e-mail à la file d'attente
create or replace function public._queue_email(p_reg uuid, p_type text)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into email_log (registration_id, type, recipient)
  select id, p_type, email from registrations where id = p_reg;
end $$;

-- Désiste une inscription et fait monter le premier de la liste d'attente
create or replace function public._cancel(p_reg uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_status   text;
  v_promoted uuid;
begin
  perform 1 from settings where id = 1 for update;           -- évite deux promotions simultanées
  select status into v_status from registrations where id = p_reg for update;
  if v_status is null then raise exception 'introuvable'; end if;
  if v_status = 'desiste' then raise exception 'deja_desiste'; end if;

  update registrations set status = 'desiste', status_at = now() where id = p_reg;

  if v_status = 'confirme' then
    select id into v_promoted from registrations
     where status = 'attente' order by created_at limit 1 for update skip locked;
    if v_promoted is not null then
      update registrations set status = 'confirme', status_at = now() where id = v_promoted;
      perform _queue_email(v_promoted, 'place_liberee');
    end if;
  end if;
  return jsonb_build_object('ok', true, 'promoted', v_promoted is not null);
end $$;

-- Classement (sans contrôle d'accès) : galettes présentes uniquement ;
-- égalité levée seulement par un ordre de tirage complet et sans doublon
create or replace function public._classement()
returns table (
  registration_id uuid, numero int, category text, first_name text, last_name text, galette_name text,
  gout numeric, aspect numeric, technique numeric, originalite numeric,
  nb_jures int, complete boolean, note_finale numeric, rang int, ex_aequo boolean, tirage_ordre int
) language sql stable security definer set search_path = public as $$
  with moyennes as (
    select r.id, r.numero, r.category, r.first_name, r.last_name, r.galette_name, r.tirage_ordre,
           avg(s.value) filter (where s.criterion = 'gout')        as gout,
           avg(s.value) filter (where s.criterion = 'aspect')      as aspect,
           avg(s.value) filter (where s.criterion = 'technique')   as technique,
           avg(s.value) filter (where s.criterion = 'originalite') as originalite,
           count(distinct s.juror_id) filter (where s.value is not null)::int as nb_jures
      from registrations r
      left join scores s on s.registration_id = r.id
     where r.status = 'confirme' and not r.hors_concours and r.present
     group by r.id
  ), notes as (
    select m.*,
           (m.gout is not null and m.aspect is not null and m.technique is not null and m.originalite is not null) as complete,
           (2 * m.gout + m.aspect + m.technique + m.originalite) / 5 as finale
      from moyennes m
  ), groupes as (
    -- Galettes à égalité parfaite (même note finale, même goût) et état du tirage
    select n.category, n.finale, n.gout, count(*) as nb,
           count(n.tirage_ordre) as nb_saisis, count(distinct n.tirage_ordre) as nb_distincts,
           min(n.tirage_ordre) as mini, max(n.tirage_ordre) as maxi
      from notes n where n.complete
     group by n.category, n.finale, n.gout
  ), classes as (
    select n.id,
           rank() over (partition by n.category order by n.finale desc, n.gout desc) as rang_brut,
           g.nb,
           (g.nb = 1 or (g.nb_saisis = g.nb and g.nb_distincts = g.nb and g.mini = 1 and g.maxi = g.nb)) as resolu
      from notes n
      join groupes g on g.category = n.category and g.finale = n.finale and g.gout = n.gout
     where n.complete
  )
  select n.id, n.numero, n.category, n.first_name, n.last_name, n.galette_name,
         round(n.gout, 2), round(n.aspect, 2), round(n.technique, 2), round(n.originalite, 2),
         n.nb_jures, n.complete, round(n.finale, 2),
         case when c.nb > 1 and c.resolu then (c.rang_brut + n.tirage_ordre - 1)::int else c.rang_brut::int end,
         coalesce(c.nb > 1 and not c.resolu, false),
         n.tirage_ordre
    from notes n
    left join classes c on c.id = n.id
   order by n.category, n.complete desc, 13 desc nulls last, 14 nulls last, n.numero;
$$;

-- ---------------------------------------------------------------------
-- 5. FONCTIONS PUBLIQUES (appelées par la landing page)
-- ---------------------------------------------------------------------

-- Infos affichées sur la landing : places, lieu, règlement, podium publié
create or replace function public.public_info()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'capacity',      s.capacity,
    'confirmes',     (select count(*) from registrations where status = 'confirme'),
    'attente',       (select count(*) from registrations where status = 'attente'),
    'restantes',     greatest(s.capacity - (select count(*) from registrations where status = 'confirme'), 0),
    'lieu',          s.lieu,
    'event_date',    s.event_date,
    'reglement_url', s.reglement_url,
    'podium_publie', s.podium_publie
  ) from settings s where s.id = 1
$$;

-- Inscription : toutes les règles sont vérifiées ici, côté base
create or replace function public.register(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_first   text := btrim(coalesce(p->>'first_name', ''));
  v_last    text := btrim(coalesce(p->>'last_name', ''));
  v_email   text := lower(btrim(coalesce(p->>'email', '')));
  v_phone   text := regexp_replace(coalesce(p->>'phone', ''), '[\s.\-()]', '', 'g');
  v_parent  text := nullif(btrim(coalesce(p->>'parent_name', '')), '');
  v_galette text := nullif(btrim(coalesce(p->>'galette_name', '')), '');
  v_allerg  text := nullif(btrim(coalesce(p->>'allergens', '')), '');
  v_deja    text := nullif(p->>'deja_client', '');
  v_age     int;
  v_cat     text;
  v_errors  jsonb := '{}'::jsonb;
  v_set     settings%rowtype;
  v_conf    int;
  v_status  text;
  v_id      uuid;
  v_rank    int;
begin
  -- Anti-robot : champ invisible rempli = robot
  if coalesce(p->>'website', '') <> '' then
    raise exception 'refuse' using detail = '{"form":"Inscription refusée."}';
  end if;

  -- Âge
  begin
    v_age := (p->>'age')::int;
  exception when others then v_age := null;
  end;
  if v_age is null then
    v_errors := v_errors || '{"age":"Indiquez l''âge du participant au 9 janvier."}';
  elsif v_age < 7 then
    v_errors := v_errors || '{"age":"Le concours est ouvert à partir de 7 ans."}';
  elsif v_age > 120 then
    v_errors := v_errors || '{"age":"Vérifiez l''âge saisi."}';
  end if;
  v_cat := case when v_age <= 13 then 'enfants' else 'adultes' end;

  -- Identité
  if length(v_first) = 0 or length(v_first) > 60 then
    v_errors := v_errors || '{"first_name":"Indiquez le prénom du participant."}';
  end if;
  if length(v_last) = 0 or length(v_last) > 60 then
    v_errors := v_errors || '{"last_name":"Indiquez le nom du participant."}';
  end if;

  -- Contact
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]{2,}$' or length(v_email) > 254 then
    v_errors := v_errors || '{"email":"Indiquez une adresse e-mail valide, par exemple nom@exemple.fr."}';
  end if;
  if v_phone !~ '^(\+33|0033|0)[1-9][0-9]{8}$' then
    v_errors := v_errors || '{"phone":"Indiquez un numéro de téléphone français à 10 chiffres."}';
  end if;

  -- Mineur : un parent inscrit
  if v_age is not null and v_age < 18 and (v_parent is null or length(v_parent) > 120) then
    v_errors := v_errors || '{"parent_name":"Pour un mineur, indiquez le nom du parent qui l''inscrit."}';
  end if;

  -- Allergènes : réponse obligatoire
  if p->'contains_nuts' is null or jsonb_typeof(p->'contains_nuts') <> 'boolean' then
    v_errors := v_errors || '{"contains_nuts":"Indiquez si votre galette contient des fruits à coque."}';
  end if;

  -- Longueurs des champs libres
  if length(coalesce(v_galette, '')) > 80 then
    v_errors := v_errors || '{"galette_name":"80 caractères maximum."}';
  end if;
  if length(coalesce(v_allerg, '')) > 200 then
    v_errors := v_errors || '{"allergens":"200 caractères maximum."}';
  end if;
  if v_deja is not null and v_deja not in ('oui', 'non') then
    v_deja := null;
  end if;

  -- Règlement : à accepter seulement s'il est publié
  select * into v_set from settings where id = 1 for update;   -- verrou : une inscription à la fois pour le décompte des places
  if v_set.reglement_url is not null and coalesce((p->>'accept_reglement')::boolean, false) is not true then
    v_errors := v_errors || '{"accept_reglement":"Vous devez accepter le règlement du concours."}';
  end if;

  if v_errors <> '{}'::jsonb then
    raise exception 'validation' using detail = v_errors::text;
  end if;

  -- Doublon et envoi trop rapproché
  if exists (select 1 from registrations
              where lower(email) = v_email and lower(first_name) = lower(v_first)
                and category = v_cat and status <> 'desiste') then
    raise exception 'doublon' using detail = '{"form":"Ce participant est déjà inscrit dans cette catégorie avec cette adresse e-mail."}';
  end if;
  if exists (select 1 from registrations
              where lower(email) = v_email and created_at > now() - interval '30 seconds') then
    raise exception 'trop_rapide' using detail = '{"form":"Une inscription vient d''être envoyée avec cette adresse. Patientez 30 secondes avant d''en envoyer une autre."}';
  end if;

  -- Place ou liste d'attente
  select count(*) into v_conf from registrations where status = 'confirme';
  v_status := case when v_conf < v_set.capacity then 'confirme' else 'attente' end;

  insert into registrations (first_name, last_name, age, category, email, phone, parent_name,
                             galette_name, contains_nuts, allergens, consent_image, consent_news,
                             deja_client, status)
  values (v_first, v_last, v_age, v_cat, v_email, v_phone, case when v_age < 18 then v_parent end,
          v_galette, (p->>'contains_nuts')::boolean, v_allerg,
          coalesce((p->>'consent_image')::boolean, false), coalesce((p->>'consent_news')::boolean, false),
          v_deja, v_status)
  returning id into v_id;

  perform _queue_email(v_id, case when v_status = 'confirme' then 'confirmation' else 'attente' end);

  if v_status = 'attente' then
    select count(*) into v_rank from registrations where status = 'attente';
  end if;

  return jsonb_build_object('ok', true, 'status', v_status, 'category', v_cat, 'rank', v_rank, 'first_name', v_first);
end $$;

-- Page de désistement : ce que le lien permet de voir (prénom et statut seulement)
create or replace function public.registration_by_token(p_token uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('first_name', first_name, 'status', status, 'category', category)
    from registrations where cancel_token = p_token
$$;

-- Désistement par le lien personnel
create or replace function public.cancel_by_token(p_token uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  select id into v_id from registrations where cancel_token = p_token;
  if v_id is null then raise exception 'introuvable'; end if;
  return _cancel(v_id);
end $$;

-- Podium public : 3 premiers par catégorie, prénom + initiale, sans les notes
create or replace function public.podium()
returns jsonb language sql stable security definer set search_path = public as $$
  select case when (select podium_publie from settings where id = 1) then
    coalesce((select jsonb_agg(jsonb_build_object(
              'category', category, 'rang', rang,
              'nom', first_name || ' ' || upper(left(last_name, 1)) || '.',
              'galette', galette_name) order by category desc, rang)
       from public._classement() where complete and rang <= 3), '[]'::jsonb)
  else null end
$$;

-- ---------------------------------------------------------------------
-- 6. FONCTIONS POUR LE JURY ET LES ORGANISATEURS (connexion obligatoire)
-- ---------------------------------------------------------------------

-- Fiches de dégustation : numéro, galette, allergènes, jamais l'identité
create or replace function public.jury_galettes()
returns table (registration_id uuid, numero int, category text, galette_name text,
               contains_nuts boolean, allergens text, present boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_juror() then raise exception 'acces_refuse'; end if;
  return query
    select r.id, r.numero, r.category, r.galette_name, r.contains_nuts, r.allergens, r.present
      from registrations r
     where r.status = 'confirme' and not r.hors_concours and r.present
     order by r.numero;
end $$;

create or replace function public.classement()
returns table (
  registration_id uuid, numero int, category text, first_name text, last_name text, galette_name text,
  gout numeric, aspect numeric, technique numeric, originalite numeric,
  nb_jures int, complete boolean, note_finale numeric, rang int, ex_aequo boolean, tirage_ordre int
) language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_organizer() then raise exception 'acces_refuse'; end if;
  return query select * from public._classement();
end $$;

-- Désistement saisi par un organisateur (appel téléphonique, par exemple)
create or replace function public.admin_cancel(p_reg uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public.is_organizer() then raise exception 'acces_refuse'; end if;
  return _cancel(p_reg);
end $$;

-- Prépare l'e-mail de rappel J-3 pour tous les confirmés qui ne l'ont pas encore reçu
create or replace function public._queue_reminders()
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  insert into email_log (registration_id, type, recipient)
  select r.id, 'rappel', r.email from registrations r
   where r.status = 'confirme'
     and not exists (select 1 from email_log e where e.registration_id = r.id and e.type = 'rappel');
  get diagnostics n = row_count;
  return n;
end $$;

-- Version appelable par l'organisatrice (bouton de secours) ; la tâche planifiée appelle _queue_reminders()
create or replace function public.queue_reminders()
returns int language plpgsql security definer set search_path = public as $$
begin
  if not public.is_organizer() then raise exception 'acces_refuse'; end if;
  return public._queue_reminders();
end $$;

-- Hausse du nombre de places (salle des fêtes obtenue) : la liste d'attente monte automatiquement
create or replace function public._apres_capacite()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if new.capacity > old.capacity then
    for v_id in
      select id from registrations where status = 'attente' order by created_at
       limit greatest(new.capacity - (select count(*) from registrations where status = 'confirme'), 0)
    loop
      update registrations set status = 'confirme', status_at = now() where id = v_id;
      perform _queue_email(v_id, 'place_liberee');
    end loop;
  end if;
  return new;
end $$;
create trigger apres_capacite after update of capacity on public.settings
  for each row execute function public._apres_capacite();

-- Contrôles avant publication (remplace la version précédente)
create or replace function public._controle_publication()
returns text[] language plpgsql stable security definer set search_path = public as $$
declare
  v_pb  text[] := '{}';
  v_reg record;
  v_manquants text;
  v_eg record;
begin
  -- 1. Pointage : chaque galette confirmée et en concours doit être Présente ou Absente
  for v_reg in
    select r.numero, r.first_name, coalesce(r.galette_name, 'sans nom') as nom
      from registrations r
     where r.status = 'confirme' and not r.hors_concours and r.present is null
     order by r.numero
  loop
    v_pb := v_pb || format('Galette n°%s (%s, %s) : à pointer Présente ou Absente.', v_reg.numero, v_reg.nom, v_reg.first_name);
  end loop;

  if not exists (select 1 from public._classement() where complete) then
    v_pb := v_pb || 'Aucune galette présente n''est encore notée.'::text;
  end if;

  -- 2. Chaque galette présente doit avoir la fiche complète (4 critères, « non goûté » compris)
  --    de chaque juré qui a participé à la notation
  for v_reg in
    select r.id, r.numero, coalesce(r.galette_name, 'sans nom') as nom
      from registrations r
     where r.status = 'confirme' and not r.hors_concours and r.present
     order by r.numero
  loop
    select string_agg(p.display_name, ', ' order by p.display_name) into v_manquants
      from profiles p
     where p.id in (select distinct juror_id from scores)
       and (select count(*) from scores s where s.juror_id = p.id and s.registration_id = v_reg.id) < 4;
    if v_manquants is not null then
      v_pb := v_pb || format('Galette n°%s (%s) : fiche incomplète ou manquante de %s.', v_reg.numero, v_reg.nom, v_manquants);
    end if;
  end loop;

  -- 3. Égalités non départagées sur le podium
  for v_eg in
    select distinct category, rang from public._classement() where ex_aequo and rang <= 3
  loop
    v_pb := v_pb || format('Égalité non départagée en catégorie %s au rang %s : faites le tirage à la fève et saisissez l''ordre complet (1, 2…).', v_eg.category, v_eg.rang);
  end loop;

  return v_pb;
end $$;

create or replace function public._avant_publication()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_pb text[];
begin
  if new.podium_publie and not old.podium_publie then
    v_pb := public._controle_publication();
    if array_length(v_pb, 1) > 0 then
      raise exception 'publication_impossible'
        using detail = jsonb_build_object('form', 'Publication impossible. ' || array_to_string(v_pb, ' '))::text;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists avant_publication on public.settings;
create trigger avant_publication before update of podium_publie on public.settings
  for each row execute function public._avant_publication();

-- Contrôle consultable par l'organisatrice avant de cliquer sur "Publier"
create or replace function public.controle_publication()
returns text[] language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_organizer() then raise exception 'acces_refuse'; end if;
  return public._controle_publication();
end $$;

-- ---------------------------------------------------------------------
-- 7. DROITS D'EXÉCUTION : rien par défaut, puis ouverture au cas par cas
-- ---------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon, authenticated;

grant execute on function public.public_info()               to anon, authenticated;
grant execute on function public.register(jsonb)             to anon, authenticated;
grant execute on function public.registration_by_token(uuid) to anon, authenticated;
grant execute on function public.cancel_by_token(uuid)       to anon, authenticated;
grant execute on function public.podium()                    to anon, authenticated;

grant execute on function public.my_role()          to authenticated;
grant execute on function public.is_organizer()     to authenticated;
grant execute on function public.is_juror()         to authenticated;
grant execute on function public.notation_ouverte() to authenticated;
grant execute on function public.galette_notable(uuid) to authenticated;
grant execute on function public.jury_galettes()    to authenticated;
grant execute on function public.classement()       to authenticated;
grant execute on function public.admin_cancel(uuid) to authenticated;
grant execute on function public.queue_reminders()  to authenticated;
grant execute on function public.controle_publication() to authenticated;
-- _queue_email, _cancel et _classement restent inaccessibles depuis le navigateur.
