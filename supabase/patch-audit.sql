-- =====================================================================
-- Correctifs issus de l'audit de sécurité (Codex, 15 décembre)
-- Intégrité de la notation. N'efface AUCUNE donnée : à exécuter tel quel
-- dans Supabase > SQL Editor sur la base existante.
-- (Déjà inclus dans schema.sql pour une installation neuve.)
-- =====================================================================

-- La notation est ouverte tant que le podium n'est pas publié
create or replace function public.notation_ouverte() returns boolean
language sql stable security definer set search_path = public as
$$ select not podium_publie from public.settings where id = 1 $$;

-- Seules les galettes confirmées et en concours peuvent être notées
create or replace function public.galette_notable(p_reg uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.registrations
                   where id = p_reg and status = 'confirme' and not hors_concours) $$;

revoke execute on function public.notation_ouverte() from public, anon;
revoke execute on function public.galette_notable(uuid) from public, anon;
grant execute on function public.notation_ouverte() to authenticated;
grant execute on function public.galette_notable(uuid) to authenticated;

drop policy if exists scores_insert on public.scores;
drop policy if exists scores_update on public.scores;

create policy scores_insert on public.scores for insert to authenticated
  with check (juror_id = auth.uid() and public.is_juror()
              and public.notation_ouverte() and public.galette_notable(registration_id));

create policy scores_update on public.scores for update to authenticated
  using (juror_id = auth.uid() and public.is_juror() and public.notation_ouverte())
  with check (juror_id = auth.uid() and public.is_juror()
              and public.notation_ouverte() and public.galette_notable(registration_id));
