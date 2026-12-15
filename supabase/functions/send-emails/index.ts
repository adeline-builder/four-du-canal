// Edge Function Supabase : envoie les e-mails en attente de la table email_log.
// Mode test (par défaut) : chaque e-mail part vers TEST_RECIPIENT uniquement,
// depuis l'adresse de test de Resend. Aucun participant ne reçoit de message.
//
// Secrets à définir dans Supabase > Edge Functions > Secrets :
//   RESEND_API_KEY   clé API Resend (re_...)
//   TEST_RECIPIENT   l'adresse e-mail du compte Resend (seule adresse autorisée en test)
//   EMAIL_MODE       "test" (défaut) ou "production" (exige un domaine vérifié)
//   EMAIL_FROM       en production : "Le Four du Canal <concours@lefourducanal.fr>"
//   EMAIL_REPLY_TO   contact.lefourducanal@gmail.com
//   SITE_URL         https://four-du-canal.adeline-webmeup.workers.dev (liens des e-mails + origine autorisée)
//   CRON_SECRET      longue chaîne aléatoire, identique au secret 'cron_secret' du Vault (tâche planifiée)
import { createClient } from 'npm:@supabase/supabase-js@2';

const SITE = (Deno.env.get('SITE_URL') ?? '').replace(/\/$/, '');
const cors = {
  'Access-Control-Allow-Origin': SITE ? new URL(SITE).origin : '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'content-type': 'application/json' } });

// Modèles : copie de assets/emails.js (garder les deux fichiers identiques)
function renderEmail(type: string, r: Record<string, any>, siteUrl: string) {
  const lien = `${siteUrl}/desistement.html?t=${r.cancel_token}`;
  const prenom = r.first_name;
  const signature = '\n\nÀ très vite,\nClaire et toute l\'équipe du Four du Canal\nlefourducanal.fr';
  const lieu = `Où : ${r.lieu || 'communiqué très bientôt'}`;
  switch (type) {
    case 'confirmation':
      return {
        subject: `${prenom} est inscrit(e) au concours de galettes du 9 janvier`,
        text: `Bonjour,\n\nL'inscription de ${prenom} au concours de galettes des rois du Four du Canal est confirmée (catégorie ${r.category}).\n\nRendez-vous le samedi 9 janvier à 14 h avec la galette faite maison et sa fève.\n${lieu}\n\nVous ne pouvez plus venir ? Prévenez-nous en un clic pour libérer la place :\n${lien}${signature}`,
      };
    case 'attente':
      return {
        subject: `${prenom} est sur la liste d'attente du concours de galettes`,
        text: `Bonjour,\n\nToutes les places du concours du samedi 9 janvier sont prises : ${prenom} est inscrit(e) sur la liste d'attente.\n\nSi une place se libère, nous vous écrivons aussitôt, dans l'ordre d'inscription.\n\nVous ne souhaitez plus attendre ? Retirez-vous de la liste :\n${lien}${signature}`,
      };
    case 'rappel':
      return {
        subject: 'Rappel : concours de galettes samedi 9 janvier à 14 h',
        text: `Bonjour,\n\nPlus que trois jours avant le concours de galettes des rois !\n\nNous attendons ${prenom} samedi 9 janvier à 14 h, avec la galette et sa fève.\n${lieu}\n\nUn empêchement ? Prévenez-nous en un clic, la place ira à une personne de la liste d'attente :\n${lien}${signature}`,
      };
    case 'place_liberee':
      return {
        subject: `Une place s'est libérée : ${prenom} participe au concours !`,
        text: `Bonjour,\n\nBonne nouvelle : une place s'est libérée et ${prenom} participe au concours de galettes des rois du samedi 9 janvier à 14 h.\n${lieu}\n\nSi vous ne pouvez finalement pas venir, libérez la place ici :\n${lien}${signature}`,
      };
    default:
      return { subject: '', text: '' };
  }
}


Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });

  const secretKeys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}');
  const secret = secretKeys.default ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, secret);

  // 1. Deux appelants autorisés : la tâche planifiée (secret partagé) ou une organisatrice connectée
  const cronSecret = Deno.env.get('CRON_SECRET');
  const appelCron = Boolean(cronSecret) && req.headers.get('x-cron-secret') === cronSecret;
  if (!appelCron) {
    const token = (req.headers.get('authorization') ?? '').replace('Bearer ', '');
    const { data: u } = await admin.auth.getUser(token);
    if (!u?.user) return json({ error: 'Connexion requise' }, 401);
    const { data: profil } = await admin.from('profiles').select('role').eq('id', u.user.id).maybeSingle();
    if (profil?.role !== 'organisateur') return json({ error: 'Réservé aux organisateurs' }, 403);
  }

  // L'URL des liens est fixée côté serveur ; celle envoyée par la page ne sert qu'à défaut
  const { site_url } = await req.json().catch(() => ({}));
  const siteUrl = SITE || String(site_url || '').replace(/\/$/, '');
  const mode = Deno.env.get('EMAIL_MODE') === 'production' ? 'production' : 'test';
  const testTo = Deno.env.get('TEST_RECIPIENT');
  const apiKey = Deno.env.get('RESEND_API_KEY');
  if (!apiKey || (mode === 'test' && !testTo)) return json({ error: 'Secrets RESEND_API_KEY / TEST_RECIPIENT manquants' }, 500);

  // 2. E-mails en attente (50 maximum par clic, la limite gratuite de Resend étant de 100 par jour)
  const { data: file } = await admin.from('email_log').select('*').eq('status', 'en_attente').order('created_at').limit(50);
  const { data: reglages } = await admin.from('settings').select('lieu').eq('id', 1).single();
  let sent = 0, failed = 0;

  for (const m of file ?? []) {
    const { data: r } = await admin.from('registrations').select('*').eq('id', m.registration_id).maybeSingle();
    if (!r) continue;
    const mail = renderEmail(m.type, { ...r, lieu: reglages?.lieu }, siteUrl);
    const test = mode === 'test';
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        from: test ? 'Le Four du Canal (test) <onboarding@resend.dev>' : Deno.env.get('EMAIL_FROM'),
        to: [test ? testTo : m.recipient],
        reply_to: Deno.env.get('EMAIL_REPLY_TO') ?? undefined,
        subject: test ? `[TEST pour ${m.recipient}] ${mail.subject}` : mail.subject,
        text: test ? `Environnement de test : cet e-mail aurait été envoyé à ${m.recipient}.\n\n${mail.text}` : mail.text,
      }),
    });
    const ok = res.ok;
    const detail = ok ? (test ? `Reçu par ${testTo}` : null) : (await res.text()).slice(0, 200);
    await admin.from('email_log').update({
      status: ok ? (test ? 'test_envoye' : 'envoye') : 'echec',
      sent_at: new Date().toISOString(),
      detail,
    }).eq('id', m.id);
    ok ? sent++ : failed++;
  }
  return json({ sent, failed, mode, declencheur: appelCron ? 'automatique' : 'manuel' });
});
