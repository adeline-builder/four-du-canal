-- =====================================================================
-- Attribution des rôles aux comptes de démonstration
-- Prérequis : avoir créé ces 3 utilisateurs dans
-- Supabase > Authentication > Users > Add user > Create new user
-- (cocher "Auto Confirm User").
-- =====================================================================
insert into public.profiles (id, role, display_name)
select id, 'organisateur', 'Claire' from auth.users where email = 'claire@demo.lefourducanal.fr'
on conflict (id) do update set role = excluded.role, display_name = excluded.display_name;

insert into public.profiles (id, role, display_name)
select id, 'jure', 'Karim' from auth.users where email = 'karim@demo.lefourducanal.fr'
on conflict (id) do update set role = excluded.role, display_name = excluded.display_name;

insert into public.profiles (id, role, display_name)
select id, 'jure', 'Mme Dubois' from auth.users where email = 'dubois@demo.lefourducanal.fr'
on conflict (id) do update set role = excluded.role, display_name = excluded.display_name;

-- Vérification : doit afficher 3 lignes
select p.display_name, p.role, u.email
  from public.profiles p join auth.users u on u.id = p.id
 order by p.role, p.display_name;
