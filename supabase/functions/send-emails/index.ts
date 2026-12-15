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

// Modèles : copie exacte du bloc MODELES de assets/emails.js (garder les deux identiques)
// MODELES-DEBUT
function contenuEmail(type: string, r: Record<string, any>) {
  const prenom = r.first_name;
  const lieu = `Où : ${r.lieu || 'communiqué très bientôt'}`;
  switch (type) {
    case 'confirmation':
      return {
        subject: `${prenom} est inscrit(e) au concours de galettes du 9 janvier`,
        paragraphes: [
          `L'inscription de ${prenom} au concours de galettes des rois du Four du Canal est confirmée (catégorie ${r.category}).`,
          'Rendez-vous le samedi 9 janvier à 14 h avec la galette faite maison et sa fève.',
          lieu,
          'Vous ne pouvez plus venir ? Prévenez-nous en un clic pour libérer la place :',
        ],
        bouton: 'Je ne peux plus venir',
      };
    case 'attente':
      return {
        subject: `${prenom} est sur la liste d'attente du concours de galettes`,
        paragraphes: [
          `Toutes les places du concours du samedi 9 janvier sont prises : ${prenom} est inscrit(e) sur la liste d'attente.`,
          'Si une place se libère, nous vous écrivons aussitôt, dans l\'ordre d\'inscription.',
          'Vous ne souhaitez plus attendre ? Retirez-vous de la liste :',
        ],
        bouton: 'Me retirer de la liste d\'attente',
      };
    case 'rappel':
      return {
        subject: 'Rappel : concours de galettes samedi 9 janvier à 14 h',
        paragraphes: [
          'Plus que trois jours avant le concours de galettes des rois !',
          `Nous attendons ${prenom} samedi 9 janvier à 14 h, avec la galette et sa fève.`,
          lieu,
          'Un empêchement ? Prévenez-nous en un clic, la place ira à une personne de la liste d\'attente :',
        ],
        bouton: 'Je ne peux plus venir',
      };
    case 'place_liberee':
      return {
        subject: `Une place s'est libérée : ${prenom} participe au concours !`,
        paragraphes: [
          `Bonne nouvelle : une place s'est libérée et ${prenom} participe au concours de galettes des rois du samedi 9 janvier à 14 h.`,
          lieu,
          'Si vous ne pouvez finalement pas venir, libérez la place :',
        ],
        bouton: 'Je ne peux plus venir',
      };
    default:
      return { subject: '', paragraphes: [], bouton: '' };
  }
}

const echapper = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c]));

function renderEmail(type: string, r: Record<string, any>, siteUrl: string, bandeau = '') {
  const lien = `${siteUrl}/desistement.html?t=${r.cancel_token}`;
  const c = contenuEmail(type, r);
  const signature = ['À très vite,', 'Claire et toute l\'équipe du Four du Canal', 'lefourducanal.fr'];

  // Version texte : pour les messageries qui n'affichent pas le HTML
  const text = [bandeau, 'Bonjour,', ...c.paragraphes, lien, signature.join('\n')].filter(Boolean).join('\n\n');

  // Version HTML : mise en page en tableau et styles en ligne (seule méthode fiable dans les messageries)
  const p = (t: string) => `<p style="margin:0 0 16px;font:16px/1.55 Arial,Helvetica,sans-serif;color:#12343B">${echapper(t)}</p>`;
  const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${echapper(c.subject)}</title></head>
<body style="margin:0;padding:0;background:#F4F8F8">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F4F8F8"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#FFFFFF;border-radius:12px">
${bandeau ? `<tr><td style="padding:12px 28px;background:#FFF7DF;border-radius:12px 12px 0 0;font:13px/1.4 Arial,Helvetica,sans-serif;color:#8A5A0C">${echapper(bandeau)}</td></tr>` : ''}
<tr><td style="padding:28px 28px 8px;font:22px/1.2 Georgia,'Times New Roman',serif;color:#12343B">Le Four du Canal</td></tr>
<tr><td style="padding:12px 28px 4px">
${p('Bonjour,')}
${c.paragraphes.map(p).join('\n')}
</td></tr>
<tr><td style="padding:4px 28px 8px">
<table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="border-radius:999px;background:#E0A526">
<a href="${echapper(lien)}" target="_blank" style="display:inline-block;padding:14px 26px;font:bold 16px Arial,Helvetica,sans-serif;color:#12343B;text-decoration:none;border-radius:999px">${echapper(c.bouton)}</a>
</td></tr></table>
<p style="margin:14px 0 0;font:13px/1.5 Arial,Helvetica,sans-serif;color:#3F5C61">Le bouton ne fonctionne pas ? Copiez ce lien dans votre navigateur :<br><a href="${echapper(lien)}" style="color:#2E6E73;word-break:break-all">${echapper(lien)}</a></p>
</td></tr>
<tr><td style="padding:20px 28px 28px;font:15px/1.55 Arial,Helvetica,sans-serif;color:#12343B">${signature.map(echapper).join('<br>')}</td></tr>
</table></td></tr></table></body></html>`;

  return { subject: c.subject, text, html };
}
// MODELES-FIN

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
    const test = mode === 'test';
    const bandeau = test ? `Environnement de test : cet e-mail aurait été envoyé à ${m.recipient}.` : '';
    const mail = renderEmail(m.type, { ...r, lieu: reglages?.lieu }, siteUrl, bandeau);
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        from: test ? 'Le Four du Canal (test) <onboarding@resend.dev>' : Deno.env.get('EMAIL_FROM'),
        to: [test ? testTo : m.recipient],
        reply_to: Deno.env.get('EMAIL_REPLY_TO') ?? undefined,
        subject: test ? `[TEST pour ${m.recipient}] ${mail.subject}` : mail.subject,
        text: mail.text,
        html: mail.html,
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
