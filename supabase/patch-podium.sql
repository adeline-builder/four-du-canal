-- =====================================================================
-- Correctif "classement et publication du podium" (15 décembre)
--  1. La case "Présent" fait foi : seules les galettes présentes sont
--     visibles du jury, notables et classées. Non pointée = absente.
--  2. Ordre du tirage à la fève : l'égalité n'est levée que si l'ordre
--     saisi est complet et sans doublon (1, 2… jusqu'au nombre d'ex aequo).
--  3. Publication du podium refusée par la base tant qu'une galette
--     présente n'a pas la fiche complète de chaque juré ayant noté, ou
--     qu'une égalité sur le podium n'est pas départagée.
-- N'efface AUCUNE donnée. Peut être relancé sans risque.
-- =====================================================================

-- Ordre du tirage : un entier raisonnable
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'registrations_tirage_ordre_check') then
    alter table public.registrations
      add constraint registrations_tirage_ordre_check check (tirage_ordre between 1 and 50);
  end if;
end $$;

-- Galette notable : confirmée, en concours ET pointée présente
create or replace function public.galette_notable(p_reg uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.registrations
                   where id = p_reg and status = 'confirme' and not hors_concours and present) $$;

-- Fiches du jury : uniquement les galettes présentes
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

-- Classement : galettes présentes uniquement ; égalité levée seulement par un ordre de tirage complet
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

-- Contrôles avant publication : renvoie la liste des problèmes (vide = publiable)
create or replace function public._controle_publication()
returns text[] language plpgsql stable security definer set search_path = public as $$
declare
  v_pb  text[] := '{}';
  v_reg record;
  v_manquants text;
  v_eg record;
begin
  if not exists (select 1 from public._classement() where complete) then
    v_pb := v_pb || 'Aucune galette présente n''est encore notée.'::text;
  end if;

  -- Chaque galette présente doit avoir la fiche complète (4 critères, « non goûté » compris)
  -- de chaque juré qui a participé à la notation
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

  -- Égalités non départagées sur le podium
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

revoke execute on function public._controle_publication() from public, anon, authenticated;
revoke execute on function public._avant_publication() from public, anon, authenticated;
revoke execute on function public.controle_publication() from public, anon;
grant execute on function public.controle_publication() to authenticated;
