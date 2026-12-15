import { supabase, parseError, esc } from './supabase.js';
import { requireLogin, logout, toast } from './auth.js';
import { EMAILS, renderEmail } from './emails.js';

const $ = (id) => document.getElementById(id);
const SITE = location.origin + location.pathname.replace(/\/[^/]*$/, '');
let inscrits = [];
let reglages = null;
let dernierClassement = [];

const profil = await requireLogin($('zone'), ['organisateur']);
$('zone').hidden = true;
$('app').hidden = false;
$('nav-compte').hidden = false;
$('qui').textContent = `Connectée : ${profil.name}`;
$('deconnexion').onclick = logout;

// ---------- Onglets ----------
document.querySelectorAll('[data-onglet]').forEach((b) => b.addEventListener('click', () => ouvrir(b.dataset.onglet)));
function ouvrir(nom) {
  document.querySelectorAll('[data-onglet]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.onglet === nom)));
  document.querySelectorAll('[role=tabpanel]').forEach((p) => { p.hidden = p.id !== `onglet-${nom}`; });
  ({ inscrits: chargerInscrits, classement: chargerClassement, emails: chargerEmails, reglages: chargerReglages })[nom]();
}

const statutTxt = { confirme: 'Confirmé', attente: 'Liste d\'attente', desiste: 'Désisté' };
const fmtDate = (d) => new Date(d).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

// ---------- INSCRITS ----------
async function chargerInscrits() {
  const [{ data, error }, s] = await Promise.all([
    supabase.from('registrations').select('*').order('numero', { ascending: true }),
    supabase.from('settings').select('*').eq('id', 1).single(),
  ]);
  if (error) { toast(parseError(error).form); return; }
  inscrits = data;
  reglages = s.data;
  // Rang d'attente
  let rang = 0;
  [...inscrits].sort((a, b) => a.created_at.localeCompare(b.created_at)).forEach((r) => { r.rang_attente = r.status === 'attente' ? ++rang : null; });
  afficherCompteurs();
  afficherInscrits();
}

function afficherCompteurs() {
  const n = (f) => inscrits.filter(f).length;
  const actifs = inscrits.filter((r) => r.status !== 'desiste');
  const reponses = actifs.filter((r) => r.deja_client);
  const nouveaux = reponses.filter((r) => r.deja_client === 'non').length;
  $('compteurs').innerHTML = `
    <span>Confirmés : ${n((r) => r.status === 'confirme')} / ${reglages?.capacity ?? '?'}</span>
    <span>Liste d'attente : ${n((r) => r.status === 'attente')}</span>
    <span>Désistés : ${n((r) => r.status === 'desiste')}</span>
    <span>Présentes : ${n((r) => r.present === true)}</span>
    <span>Absentes : ${n((r) => r.present === false && r.status === 'confirme')}</span>
    <span${n((r) => r.status === 'confirme' && !r.hors_concours && r.present === null) ? ' class="msg-erreur" style="display:inline;margin:0"' : ''}>À pointer : ${n((r) => r.status === 'confirme' && !r.hors_concours && r.present === null)}</span>
    <span>Nouveaux visages : ${reponses.length ? Math.round((100 * nouveaux) / reponses.length) + ' %' : '-'} <span class="facultatif">(${nouveaux} sur ${reponses.length} réponses)</span></span>`;
}

function afficherInscrits() {
  const cat = $('f-cat').value;
  const st = $('f-statut').value;
  const liste = inscrits.filter((r) => (!cat || r.category === cat) && (!st || r.status === st));
  $('table-inscrits').innerHTML = `
    <thead><tr><th class="num">N°</th><th>Participant</th><th>Contact</th><th>Galette</th><th>Accords</th><th>Statut</th><th>Pointage</th><th>Hors concours</th><th>Action</th></tr></thead>
    <tbody>${liste.length ? liste.map(ligne).join('') : '<tr><td colspan="9">Aucune inscription pour ces filtres.</td></tr>'}</tbody>`;
}

function ligne(r) {
  const inactif = r.status === 'desiste';
  return `<tr class="${inactif ? 'inactif' : ''}">
    <td class="num">${r.numero}</td>
    <td><strong>${esc(r.first_name)} ${esc(r.last_name)}</strong><br>${r.age} ans, ${r.category}${r.parent_name ? `<br>Parent : ${esc(r.parent_name)}` : ''}</td>
    <td><a href="mailto:${esc(r.email)}">${esc(r.email)}</a><br><a href="tel:${esc(r.phone)}">${esc(r.phone)}</a></td>
    <td>${esc(r.galette_name) || '<span class="facultatif">Sans nom</span>'}${r.contains_nuts ? '<br><span class="pastille p-noix">Fruits à coque</span>' : ''}${r.allergens ? `<br><span class="facultatif">${esc(r.allergens)}</span>` : ''}</td>
    <td>Photo : ${r.consent_image ? 'oui' : 'non'}<br>Infos : ${r.consent_news ? 'oui' : 'non'}</td>
    <td><span class="pastille p-${r.status}">${statutTxt[r.status]}${r.rang_attente ? ` n°${r.rang_attente}` : ''}</span></td>
    <td>${r.status === 'confirme' ? `<select aria-label="Pointage : ${esc(r.first_name)}" data-champ="present" data-id="${r.id}" class="pointage ${r.present === null && !r.hors_concours ? 'a-pointer' : ''}" style="min-height:2.25rem;width:auto">
      <option value="" ${r.present === null ? 'selected' : ''}>À pointer</option>
      <option value="true" ${r.present === true ? 'selected' : ''}>Présente</option>
      <option value="false" ${r.present === false ? 'selected' : ''}>Absente</option>
    </select>` : '<span class="facultatif">-</span>'}</td>
    <td><input type="checkbox" aria-label="Hors concours : ${esc(r.first_name)}" data-champ="hors_concours" data-id="${r.id}" ${r.hors_concours ? 'checked' : ''} ${inactif ? 'disabled' : ''}></td>
    <td>${inactif ? '' : `<button class="btn btn-danger btn-petit" data-desister="${r.id}" data-nom="${esc(r.first_name)} ${esc(r.last_name)}">Désister</button>`}</td>
  </tr>`;
}

$('f-cat').onchange = afficherInscrits;
$('f-statut').onchange = afficherInscrits;

$('table-inscrits').addEventListener('change', async (e) => {
  const el = e.target.closest('[data-champ]');
  if (!el) return;
  const champ = el.dataset.champ;
  const valeur = el.tagName === 'SELECT' ? (el.value === '' ? null : el.value === 'true') : el.checked;
  const { error } = await supabase.from('registrations').update({ [champ]: valeur }).eq('id', el.dataset.id);
  if (error) { toast('Modification non enregistrée.'); chargerInscrits(); return; }
  const r = inscrits.find((x) => x.id === el.dataset.id);
  r[champ] = valeur;
  afficherCompteurs();
  afficherInscrits();
  toast(champ === 'present'
    ? (valeur === true ? 'Galette pointée présente.' : valeur === false ? 'Galette pointée absente.' : 'Pointage retiré.')
    : (valeur ? 'Galette mise hors concours.' : 'Galette remise en concours.'));
});

$('table-inscrits').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-desister]');
  if (!b) return;
  if (!confirm(`Désister ${b.dataset.nom} ? Sa place ira au premier de la liste d'attente. Cette action est définitive.`)) return;
  const { data, error } = await supabase.rpc('admin_cancel', { p_reg: b.dataset.desister });
  if (error) { toast(parseError(error).form); return; }
  toast(data.promoted ? 'Désistement enregistré, une personne de la liste d\'attente a été confirmée.' : 'Désistement enregistré.');
  chargerInscrits();
});

// Export CSV lisible par Excel (séparateur ; et BOM UTF-8 pour les accents)
$('export').onclick = () => {
  const cols = [['numero', 'N°'], ['first_name', 'Prénom'], ['last_name', 'Nom'], ['age', 'Âge'], ['category', 'Catégorie'], ['parent_name', 'Parent'],
    ['email', 'E-mail'], ['phone', 'Téléphone'], ['galette_name', 'Galette'], ['contains_nuts', 'Fruits à coque'], ['allergens', 'Allergènes'],
    ['consent_image', 'Photo'], ['consent_news', 'Prochains événements'], ['status', 'Statut'], ['present', 'Pointage'], ['hors_concours', 'Hors concours']];
  const val = (v, col) => (col === 'present' ? (v === true ? 'présente' : v === false ? 'absente' : 'à pointer') : v === true ? 'oui' : v === false ? 'non' : v ?? '');
  const cell = (v, col) => `"${String(val(v, col)).replace(/"/g, '""')}"`;
  const lignes = [cols.map((c) => cell(c[1])).join(';'), ...inscrits.map((r) => cols.map((c) => cell(r[c[0]], c[0])).join(';'))];
  const blob = new Blob(['﻿' + lignes.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `inscrits-concours-galettes-${new Date().toISOString().slice(0, 10)}.csv` });
  a.click();
  URL.revokeObjectURL(a.href);
};

// ---------- CLASSEMENT ----------
async function chargerClassement() {
  const [{ data, error }, s, ins] = await Promise.all([
    supabase.rpc('classement'),
    supabase.from('settings').select('*').eq('id', 1).single(),
    supabase.from('registrations').select('numero, first_name, last_name, category, status, hors_concours, present').order('numero'),
  ]);
  if (error) { toast(parseError(error).form); return; }
  reglages = s.data;
  dernierClassement = data;
  $('err-publier').hidden = true;
  $('publier').textContent = reglages.podium_publie ? 'Retirer le podium de la page publique' : 'Publier le podium sur la page publique';
  $('publier').className = reglages.podium_publie ? 'btn btn-danger btn-petit' : 'btn btn-petit';
  const n = (v) => (v === null ? '-' : Number(v).toFixed(2).replace('.', ','));
  const rang = (k) => (k === 1 ? '1er' : `${k}e`);
  // Groupes d'égalité parfaite (même note finale, même goût) dans une catégorie
  const cle = (r) => `${r.category}|${r.note_finale}|${r.gout}`;
  const taille = {};
  data.filter((r) => r.complete).forEach((r) => { taille[cle(r)] = (taille[cle(r)] || 0) + 1; });
  const tirageEntame = (r) => data.some((x) => x.complete && cle(x) === cle(r) && x.tirage_ordre !== null);
  const egalite = (r) => {
    const t = taille[cle(r)] || 1;
    if (t < 2) return '';
    const opts = ['<option value="">Choisir</option>'];
    for (let k = 1; k <= t; k += 1) opts.push(`<option value="${k}" ${r.tirage_ordre === k ? 'selected' : ''}>${rang(k)}</option>`);
    const etat = r.ex_aequo
      ? `<span class="pastille p-exaequo">${tirageEntame(r) ? 'Ordre du tirage incomplet ou en double' : 'Ex aequo : tirage à la fève'}</span><br>`
      : '<span class="pastille p-confirme">Départagé par tirage</span><br>';
    return `${etat}<label class="facultatif">Place au tirage (${t} ex aequo) <select data-tirage="${r.registration_id}" style="min-height:2.25rem;width:auto" ${reglages.podium_publie ? 'disabled title="Retirez le podium pour modifier le tirage"' : ''}>${opts.join('')}</select></label>`;
  };
  const absentes = (cat) => (ins.data || []).filter((r) => r.category === cat && r.status === 'confirme' && !r.hors_concours && r.present === false);
  const aPointer = (cat) => (ins.data || []).filter((r) => r.category === cat && r.status === 'confirme' && !r.hors_concours && r.present === null);
  const bloc = (cat, titre) => {
    const classes = data.filter((r) => r.category === cat && r.complete);
    const incompletes = data.filter((r) => r.category === cat && !r.complete);
    const abs = absentes(cat);
    return `<h2>${titre}</h2>
      <div class="tableau-scroll"><table>
        <thead><tr><th class="num">Rang</th><th class="num">N°</th><th>Participant</th><th>Galette</th><th class="num">Goût ×2</th><th class="num">Aspect</th><th class="num">Technique</th><th class="num">Originalité</th><th class="num">Note /10</th><th class="num">Jurés</th><th>Égalité</th></tr></thead>
        <tbody>${classes.length ? classes.map((r) => `<tr>
          <td class="num"><strong>${r.rang}</strong></td><td class="num">${r.numero}</td>
          <td>${esc(r.first_name)} ${esc(r.last_name)}</td><td>${esc(r.galette_name) || '-'}</td>
          <td class="num">${n(r.gout)}</td><td class="num">${n(r.aspect)}</td><td class="num">${n(r.technique)}</td><td class="num">${n(r.originalite)}</td>
          <td class="num"><strong>${n(r.note_finale)}</strong></td><td class="num">${r.nb_jures}</td>
          <td>${egalite(r)}</td>
        </tr>`).join('') : '<tr><td colspan="11">Aucune galette présente entièrement notée pour l\'instant.</td></tr>'}</tbody>
      </table></div>
      ${incompletes.length ? `<p class="msg-erreur" style="margin-top:.6rem">Présentes mais notation incomplète (bloque la publication) : ${incompletes.map((r) => `n°${r.numero} ${esc(r.first_name)}`).join(', ')}.</p>` : ''}
      ${aPointer(cat).length ? `<p class="msg-erreur" style="margin-top:.4rem">À pointer Présente ou Absente (bloque la publication) : ${aPointer(cat).map((r) => `n°${r.numero} ${esc(r.first_name)}`).join(', ')}.</p>` : ''}
      ${abs.length ? `<p class="mentions-form" style="margin-top:.4rem">Absentes, non classées : ${abs.map((r) => `n°${r.numero} ${esc(r.first_name)}`).join(', ')}.</p>` : ''}`;
  };
  $('classement').innerHTML = bloc('enfants', 'Enfants') + bloc('adultes', 'Adultes');
}

$('classement').addEventListener('change', async (e) => {
  const i = e.target.closest('[data-tirage]');
  if (!i) return;
  const v = i.value === '' ? null : parseInt(i.value, 10);
  const { error } = await supabase.from('registrations').update({ tirage_ordre: v }).eq('id', i.dataset.tirage);
  if (error) { toast('Ordre non enregistré.'); return; }
  toast('Ordre du tirage enregistré.');
  chargerClassement();
});

$('publier').onclick = async () => {
  const publier = !reglages.podium_publie;
  const err = $('err-publier');
  err.hidden = true;
  if (publier) {
    // Vérification préalable : la base refuserait de toute façon, mais on explique pourquoi
    const { data: pb, error: e1 } = await supabase.rpc('controle_publication');
    if (e1) { toast(parseError(e1).form); return; }
    if (pb && pb.length) {
      err.innerHTML = `<strong>Le podium ne peut pas encore être publié :</strong><ul>${pb.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;
      err.hidden = false;
      return;
    }
    if (!confirm('Publier le podium (3 premiers par catégorie, prénom et initiale) sur la page publique ? Les notes du jury seront alors verrouillées.')) return;
  }
  const { error } = await supabase.from('settings').update({ podium_publie: publier, updated_at: new Date().toISOString() }).eq('id', 1);
  if (error) { err.textContent = parseError(error).form; err.hidden = false; return; }
  toast(publier ? 'Podium publié sur la page du concours. Notes verrouillées.' : 'Podium retiré de la page publique. Notes de nouveau modifiables.');
  chargerClassement();
};
$('rafraichir').onclick = chargerClassement;

// ---------- E-MAILS ----------
const statutEmail = { en_attente: 'En attente d\'envoi', test_envoye: 'Test envoyé', envoye: 'Envoyé', echec: 'Échec' };

async function chargerEmails() {
  if (!inscrits.length) await chargerInscrits();
  const exemple = { first_name: 'Léa', category: 'adultes', cancel_token: '00000000-0000-0000-0000-000000000000', lieu: reglages?.lieu };
  $('table-modeles').innerHTML = `<thead><tr><th>E-mail</th><th>Déclencheur</th><th>Destinataire</th><th></th></tr></thead><tbody>${Object.entries(EMAILS).map(([k, m]) =>
    `<tr><td><strong>${m.nom}</strong></td><td>${m.declencheur}</td><td>${m.destinataire}</td><td><button class="btn btn-ligne btn-petit" data-modele="${k}">Voir le contenu</button></td></tr>`).join('')}</tbody>`;
  $('table-modeles').onclick = (e) => {
    const b = e.target.closest('[data-modele]');
    if (b) apercu(b.dataset.modele, exemple, 'Exemple avec un participant fictif');
  };

  const { data, error } = await supabase.from('email_log').select('*').order('created_at', { ascending: false });
  if (error) { toast(parseError(error).form); return; }
  $('table-emails').innerHTML = `<thead><tr><th>Date</th><th>E-mail</th><th>Destinataire</th><th>Statut</th><th></th></tr></thead><tbody>${data.length ? data.map((m) => {
    const r = inscrits.find((x) => x.id === m.registration_id);
    return `<tr><td>${fmtDate(m.created_at)}</td><td>${EMAILS[m.type].nom}</td><td>${esc(m.recipient)}${r ? `<br><span class="facultatif">${esc(r.first_name)} ${esc(r.last_name)}</span>` : ''}</td>
      <td><span class="pastille ${m.status === 'echec' ? 'p-noix' : m.status === 'en_attente' ? 'p-attente' : 'p-confirme'}">${statutEmail[m.status]}</span>${m.detail ? `<br><span class="facultatif">${esc(m.detail)}</span>` : ''}</td>
      <td>${r ? `<button class="btn btn-ligne btn-petit" data-log="${m.id}">Voir</button>` : ''}</td></tr>`;
  }).join('') : '<tr><td colspan="5">Aucun e-mail pour l\'instant. Chaque inscription en ajoute un.</td></tr>'}</tbody>`;
  $('table-emails').onclick = (e) => {
    const b = e.target.closest('[data-log]');
    if (!b) return;
    const m = data.find((x) => x.id === b.dataset.log);
    const r = inscrits.find((x) => x.id === m.registration_id);
    apercu(m.type, { ...r, lieu: reglages?.lieu }, `Envoyé à ${m.recipient}`);
  };
}

function apercu(type, r, contexte) {
  const mail = renderEmail(type, r, SITE);
  // Rendu de l'e-mail HTML dans un cadre isolé (sandbox) : aucun script, liens ouverts dans un nouvel onglet
  $('apercu').innerHTML = `<div class="carte" style="max-width:44rem"><p class="facultatif">${esc(contexte)}</p><p><strong>Objet : ${esc(mail.subject)}</strong></p>
    <iframe title="Aperçu de l'e-mail" sandbox="allow-popups allow-popups-to-escape-sandbox" style="width:100%;height:640px;border:2px solid var(--brume);border-radius:var(--r-petit);background:#F4F8F8"></iframe></div>`;
  $('apercu').querySelector('iframe').srcdoc = mail.html;
  $('apercu').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

$('rappel').onclick = async () => {
  if (!confirm('Préparer l\'e-mail de rappel pour tous les inscrits confirmés qui ne l\'ont pas encore reçu ?')) return;
  const { data, error } = await supabase.rpc('queue_reminders');
  if (error) { toast(parseError(error).form); return; }
  toast(data ? `${data} rappel${data > 1 ? 's' : ''} ajouté${data > 1 ? 's' : ''} à la file d'envoi.` : 'Tous les confirmés ont déjà leur rappel.');
  chargerEmails();
};

$('envoyer-emails').onclick = async (e) => {
  e.target.disabled = true;
  const { data, error } = await supabase.functions.invoke('send-emails', { body: { site_url: SITE } });
  e.target.disabled = false;
  if (error) {
    // Lire la raison précise renvoyée par la fonction (statut + message)
    let raison = error.message;
    try {
      const rep = error.context;
      if (rep && typeof rep.status === 'number') {
        const corps = await rep.clone().json().catch(async () => ({ error: await rep.text() }));
        raison = `erreur ${rep.status} : ${corps.error || corps.message || corps.msg || JSON.stringify(corps)}`;
      }
    } catch (_) { /* on garde le message générique */ }
    toast(`Envoi impossible (${raison}).`);
    $('envoyer-emails').insertAdjacentHTML('afterend', `<p class="msg-erreur" id="err-envoi">Détail : ${esc(raison)}</p>`);
    document.querySelectorAll('#err-envoi').forEach((el, i, all) => { if (i < all.length - 1) el.remove(); });
    return;
  }
  document.getElementById('err-envoi')?.remove();
  toast(`${data.sent} e-mail${data.sent > 1 ? 's' : ''} envoyé${data.sent > 1 ? 's' : ''} en test${data.failed ? `, ${data.failed} en échec` : ''}.`);
  chargerEmails();
};

// ---------- RÉGLAGES ----------
async function chargerReglages() {
  const { data } = await supabase.from('settings').select('*').eq('id', 1).single();
  reglages = data;
  $('r-capacity').value = data.capacity;
  $('r-lieu').value = data.lieu;
  $('r-reglement').value = data.reglement_url || '';
}

$('form-reglages').addEventListener('submit', async (e) => {
  e.preventDefault();
  const err = $('err-reglages');
  const capacity = parseInt($('r-capacity').value, 10);
  const lieu = $('r-lieu').value.trim();
  const url = $('r-reglement').value.trim();
  const pb = [];
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 200) pb.push('Le nombre de places doit être compris entre 1 et 200.');
  if (!lieu) pb.push('Indiquez le lieu, même provisoire.');
  if (url && !/^https:\/\/\S+$/.test(url)) pb.push('Le lien du règlement doit commencer par https://');
  if (pb.length) { err.textContent = pb.join(' '); err.hidden = false; return; }
  err.hidden = true;
  const { error } = await supabase.from('settings').update({ capacity, lieu, reglement_url: url || null, updated_at: new Date().toISOString() }).eq('id', 1);
  if (error) { err.textContent = 'Réglages non enregistrés. Réessayez.'; err.hidden = false; return; }
  toast('Réglages enregistrés.');
});

ouvrir('inscrits');
