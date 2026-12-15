-- =====================================================================
-- Correctif "pointage obligatoire" (15 décembre)
-- Chaque galette confirmée doit être pointée Présente ou Absente.
-- "À pointer" (valeur vide) bloque la publication du podium : un oubli
-- de pointage ne peut plus écarter une galette sans alerte.
-- Les galettes jusqu'ici "non cochées" passent à "À pointer".
-- N'efface aucune autre donnée. Peut être relancé sans risque.
-- =====================================================================

alter table public.registrations alter column present drop not null;
alter table public.registrations alter column present drop default;
update public.registrations set present = null where present = false;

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
revoke execute on function public._controle_publication() from public, anon, authenticated;
