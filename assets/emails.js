// Modèles des e-mails du concours.
// Même contenu que supabase/functions/send-emails/index.ts (à garder synchronisés).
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
    declencheur: 'Désistement d\'un inscrit confirmé',
    destinataire: 'La première personne de la liste d\'attente, qui devient confirmée',
  },
};

export function renderEmail(type, r, siteUrl) {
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
