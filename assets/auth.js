import { supabase, esc } from './supabase.js';

// Affiche le formulaire de connexion si besoin, puis renvoie { user, role, name }.
export async function requireLogin(zone, rolesAcceptes) {
  const { data } = await supabase.auth.getSession();
  if (data.session) {
    const profil = await chargerProfil(data.session.user);
    if (profil && rolesAcceptes.includes(profil.role)) return profil;
    zone.innerHTML = `<div class="carte"><h2>Accès refusé</h2><p>Le compte ${esc(data.session.user.email)} n'a pas accès à cette page.</p><button class="btn btn-ligne" id="deco">Se déconnecter</button></div>`;
    document.getElementById('deco').onclick = async () => { await supabase.auth.signOut(); location.reload(); };
    return new Promise(() => {});
  }
  zone.innerHTML = `
    <form class="carte" id="login" novalidate>
      <h2>Connexion</h2>
      <p>Espace réservé aux organisateurs et au jury du concours.</p>
      <div class="alerte alerte-erreur" id="login-err" role="alert" hidden></div>
      <div class="champ"><label for="login-email">Adresse e-mail</label><input type="email" id="login-email" autocomplete="username" required></div>
      <div class="champ"><label for="login-mdp">Mot de passe</label><input type="password" id="login-mdp" autocomplete="current-password" required></div>
      <button class="btn" type="submit">Se connecter</button>
    </form>`;
  return new Promise((resolve) => {
    document.getElementById('login').addEventListener('submit', async (e) => {
      e.preventDefault();
      const err = document.getElementById('login-err');
      const email = document.getElementById('login-email').value.trim();
      const password = document.getElementById('login-mdp').value;
      if (!email || !password) { err.textContent = 'Saisissez votre e-mail et votre mot de passe.'; err.hidden = false; return; }
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(email)) {
        err.textContent = 'Le premier champ attend une adresse e-mail, par exemple claire@demo.lefourducanal.fr. Le mot de passe se saisit dans le second champ.';
        err.hidden = false;
        document.getElementById('login-email').focus();
        return;
      }
      const res = await supabase.auth.signInWithPassword({ email, password });
      if (res.error) { err.textContent = 'E-mail ou mot de passe incorrect.'; err.hidden = false; return; }
      const profil = await chargerProfil(res.data.user);
      if (!profil || !rolesAcceptes.includes(profil.role)) {
        await supabase.auth.signOut();
        err.textContent = 'Ce compte n\'a pas accès à cet espace. Contactez Claire pour obtenir un accès.';
        err.hidden = false;
        return;
      }
      resolve(profil);
    });
  });
}

async function chargerProfil(user) {
  const { data } = await supabase.from('profiles').select('id, role, display_name').eq('id', user.id).maybeSingle();
  return data ? { user, role: data.role, name: data.display_name } : null;
}

export async function logout() {
  await supabase.auth.signOut();
  location.reload();
}

export function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { t.hidden = true; }, 2600);
}
