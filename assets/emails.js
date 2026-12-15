// Modèles des e-mails du concours.
// Même contenu que supabase/functions/send-emails/index.ts (bloc entre les marqueurs MODELES).
export const EMAILS = {
  confirmation: {
    nom: 'Confirmation d\'inscription',
    declencheur: 'Inscription envoyée alors qu\'il reste des places',
    destinataire: 'Le participant, ou son parent s\'il est mineur',
  },
  attente: {
    nom: 'Inscription en liste d\'attente',
    declencheur: 'Inscription envoyée alors que toutes les places sont prises',
    destinataire: 'Le participant, ou son parent s\'il est mineur',
  },
  rappel: {
    nom: 'Rappel J-3',
    declencheur: 'Automatique le mercredi 6 janvier à 9 h (bouton « Préparer le rappel J-3 » en secours)',
    destinataire: 'Tous les inscrits confirmés, une seule fois chacun',
  },
  place_liberee: {
    nom: 'Une place s\'est libérée',
    declencheur: 'Désistement d\'un inscrit confirmé, ou hausse du nombre de places',
    destinataire: 'La première personne de la liste d\'attente, qui devient confirmée',
  },
};

// MODELES-DEBUT
function contenuEmail(type, r) {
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

const echapper = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function renderEmail(type, r, siteUrl, bandeau = '') {
  const lien = `${siteUrl}/desistement.html?t=${r.cancel_token}`;
  const c = contenuEmail(type, r);
  const signature = ['À très vite,', 'Claire et toute l\'équipe du Four du Canal', 'lefourducanal.fr'];

  // Version texte : pour les messageries qui n'affichent pas le HTML
  const text = [bandeau, 'Bonjour,', ...c.paragraphes, lien, signature.join('\n')].filter(Boolean).join('\n\n');

  // Version HTML : mise en page en tableau et styles en ligne (seule méthode fiable dans les messageries)
  const p = (t) => `<p style="margin:0 0 16px;font:16px/1.55 Arial,Helvetica,sans-serif;color:#12343B">${echapper(t)}</p>`;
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

export { renderEmail };
