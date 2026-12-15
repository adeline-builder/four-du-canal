import { supabase, parseError, esc } from './supabase.js';
import { requireLogin, logout, toast } from './auth.js';

const $ = (id) => document.getElementById(id);
const CRITERES = [['gout', 'Goût (×2)'], ['aspect', 'Aspect'], ['technique', 'Technique'], ['originalite', 'Originalité']];
let galettes = [];
let mesNotes = {}; // { registration_id: { gout: 7 | null, ... } }

const profil = await requireLogin($('zone'), ['jure', 'organisateur']);
$('zone').hidden = true;
$('app').hidden = false;
$('nav-compte').hidden = false;
$('qui').textContent = `Juré : ${profil.name}`;
$('lien-admin').hidden = profil.role !== 'organisateur';
$('deconnexion').onclick = logout;

async function charger() {
  const [g, n] = await Promise.all([
    supabase.rpc('jury_galettes'),
    supabase.from('scores').select('registration_id, criterion, value').eq('juror_id', profil.user.id),
  ]);
  if (g.error || n.error) { $('fiches').innerHTML = `<div class="alerte alerte-erreur">${esc(parseError(g.error || n.error).form)}</div>`; return; }
  galettes = g.data;
  mesNotes = {};
  n.data.forEach((s) => { (mesNotes[s.registration_id] ||= {})[s.criterion] = s.value; });
  afficher();
}

const estNotee = (id) => CRITERES.every(([c]) => mesNotes[id] && c in mesNotes[id]);

function afficher() {
  const cat = $('f-cat').value;
  const aNoter = $('f-etat').value === 'a-noter';
  const liste = galettes.filter((g) => (!cat || g.category === cat) && (!aNoter || !estNotee(g.registration_id)));
  const faites = galettes.filter((g) => estNotee(g.registration_id)).length;
  $('avancement').textContent = `${faites} galette${faites > 1 ? 's' : ''} notée${faites > 1 ? 's' : ''} sur ${galettes.length}`;
  $('fiches').innerHTML = liste.length ? liste.map(fiche).join('') : (galettes.length ? '<p>Aucune galette à afficher pour ces filtres.</p>' : '<p>Aucune galette pointée présente pour l\'instant. Elles apparaîtront dès que l\'organisatrice les aura pointées à leur arrivée.</p>');
}

function options(valeur, defini) {
  const opts = ['<option value="">À noter</option>', `<option value="ng" ${defini && valeur === null ? 'selected' : ''}>Non goûté</option>`];
  for (let i = 10; i >= 0; i -= 1) opts.push(`<option value="${i}" ${defini && valeur === i ? 'selected' : ''}>${i}</option>`);
  return opts.join('');
}

function fiche(g) {
  const notes = mesNotes[g.registration_id] || {};
  return `<form class="fiche ${estNotee(g.registration_id) ? 'notee' : ''}" data-id="${g.registration_id}" aria-labelledby="t-${g.numero}">
    <div class="fiche-tete">
      <span class="numero" id="t-${g.numero}">Galette n°${g.numero}</span>
      <span>${g.category === 'enfants' ? 'Enfants' : 'Adultes'}${estNotee(g.registration_id) ? ', <strong>notée</strong>' : ''}</span>
    </div>
    <p><strong>${esc(g.galette_name) || 'Galette sans nom'}</strong>
      ${g.contains_nuts ? '<br><span class="pastille p-noix">Contient des fruits à coque</span>' : '<br><span class="pastille p-confirme">Sans fruits à coque</span>'}
      ${g.allergens ? `<br><span class="facultatif">Allergènes signalés : ${esc(g.allergens)}</span>` : ''}</p>
    <div class="notes-grille">
      ${CRITERES.map(([c, label]) => `<div class="note-ligne"><label for="n-${g.numero}-${c}">${label}</label><select id="n-${g.numero}-${c}" name="${c}">${options(notes[c], c in notes)}</select></div>`).join('')}
    </div>
    <p class="msg-erreur" role="alert"></p>
    <button class="btn btn-petit" type="submit">Enregistrer mes notes</button>
  </form>`;
}

$('fiches').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  const id = f.dataset.id;
  const lignes = [];
  const manquants = [];
  CRITERES.forEach(([c, label]) => {
    const v = f.elements[c].value;
    if (v === '') { manquants.push(label.replace(' (×2)', '')); return; }
    lignes.push({ registration_id: id, juror_id: profil.user.id, criterion: c, value: v === 'ng' ? null : Number(v), updated_at: new Date().toISOString() });
  });
  const err = f.querySelector('.msg-erreur');
  if (manquants.length) { err.textContent = `Choisissez une note ou « Non goûté » pour : ${manquants.join(', ')}.`; return; }
  err.textContent = '';
  const { error } = await supabase.from('scores').upsert(lignes, { onConflict: 'registration_id,juror_id,criterion' });
  if (error) {
    err.textContent = error.code === '42501'
      ? 'Notes refusées : le podium est publié (notation close), ou cette galette n\'est plus en concours ou n\'est plus pointée présente.'
      : 'Notes non enregistrées. Vérifiez la connexion et réessayez.';
    return;
  }
  lignes.forEach((l) => { (mesNotes[id] ||= {})[l.criterion] = l.value; });
  toast(`Notes de la galette n°${galettes.find((g) => g.registration_id === id).numero} enregistrées.`);
  afficher();
});

$('f-cat').onchange = afficher;
$('f-etat').onchange = afficher;
charger();
