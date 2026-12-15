import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

// Les fonctions SQL renvoient leurs erreurs de validation en JSON dans "details".
export function parseError(error) {
  if (!error) return null;
  try {
    const parsed = JSON.parse(error.details || '');
    if (parsed && typeof parsed === 'object') return parsed;
  } catch (_) { /* pas du JSON */ }
  const known = {
    deja_desiste: 'Cette inscription a déjà été annulée.',
    introuvable: 'Ce lien ne correspond à aucune inscription.',
    acces_refuse: 'Votre compte n\'a pas accès à cette page.',
  };
  return { form: known[error.message] || 'Le service ne répond pas. Réessayez dans un instant ou contactez la boutique.' };
}

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
