-- =====================================================================
-- Envoi automatique des e-mails : deux tâches planifiées Supabase
--   1. Toutes les minutes : s'il y a des e-mails en attente, appelle la
--      fonction send-emails (sinon, ne fait rien et ne consomme rien).
--   2. Le 6 janvier à 9 h (heure de Paris) : prépare le rappel J-3.
-- N'efface aucune donnée. Peut être relancé sans risque.
--
-- AVANT DE LANCER : à la ligne 39, remplacer le texte en majuscules entre
-- apostrophes par la même valeur que le secret CRON_SECRET de la fonction send-emails.
-- =====================================================================

-- Extensions nécessaires (tâches planifiées + appels HTTP depuis la base)
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

-- Rappel J-3 : version interne, appelable par la tâche planifiée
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
revoke execute on function public._queue_reminders() from public, anon, authenticated;

create or replace function public.queue_reminders()
returns int language plpgsql security definer set search_path = public as $$
begin
  if not public.is_organizer() then raise exception 'acces_refuse'; end if;
  return public._queue_reminders();
end $$;

-- Secret partagé avec la fonction, rangé dans le coffre-fort chiffré de Supabase (Vault)
do $$
declare v_secret text := 'COLLE_ICI_TON_CRON_SECRET';
begin
  if v_secret = 'COLLE_ICI_' || 'TON_CRON_SECRET' or length(v_secret) < 24 then
    raise exception 'Secret manquant : remplace le texte en majuscules de la ligne 39 par ton secret (24 caractères minimum).';
  end if;
  if exists (select 1 from vault.secrets where name = 'cron_secret') then
    perform vault.update_secret((select id from vault.secrets where name = 'cron_secret'), v_secret);
  else
    perform vault.create_secret(v_secret, 'cron_secret');
  end if;
end $$;

-- Si le script est relancé : on retire les anciennes tâches avant de les recréer
select cron.unschedule(jobname) from cron.job where jobname in ('envoi-emails', 'rappel-j3');

-- Tâche 1 : toutes les minutes, envoi des e-mails en attente
select cron.schedule('envoi-emails', '* * * * *', $job$
  select net.http_post(
    url     := 'https://inegxtctogovofyhnucs.supabase.co/functions/v1/send-emails',
    headers := jsonb_build_object(
                 'Content-Type', 'application/json',
                 'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
    body    := '{}'::jsonb)
  where exists (select 1 from public.email_log where status = 'en_attente');
$job$);

-- Tâche 2 : le 6 janvier à 8 h UTC, soit 9 h à Paris, préparation du rappel J-3
select cron.schedule('rappel-j3', '0 8 6 1 *', $job$ select public._queue_reminders(); $job$);

-- Vérification : doit afficher les 2 tâches, actives
select jobname, schedule, active from cron.job where jobname in ('envoi-emails', 'rappel-j3');
