import { supabase, parseError, esc } from './supabase.js';
import { PROTOTYPE } from './config.js';

const $ = (id) => document.getElementById(id);
const form = $('form');
let info = null;

if (!PROTOTYPE) $('proto').hidden = true;

// ---------- Infos publiques : places, lieu, règlement, podium ----------
async function chargerInfos() {
  const { data, error } = await supabase.rpc('public_info');
  if (error || !data) {
    $('places').textContent = '20 places';
    return;
  }
  info = data;
  $('lieu-accroche').textContent = data.lieu;

  const complet = data.restantes === 0;
  $('places').textContent = complet
    ? `Complet : inscription en liste d'attente (${data.attente} en attente)`
    : `${data.restantes} place${data.restantes > 1 ? 's' : ''} sur ${data.capacity} encore libre${data.restantes > 1 ? 's' : ''}`;
  $('cta-accroche').textContent = complet ? 'Rejoindre la liste d\'attente' : 'Je m\'inscris gratuitement';
  $('etat-places').textContent = complet
    ? 'Les places sont toutes prises. Inscrivez-vous sur la liste d\'attente : si une place se libère, vous serez prévenu(e) par e-mail, dans l\'ordre d\'inscription.'
    : 'L\'inscription est gratuite et prend deux minutes.';
  $('envoyer').textContent = complet ? 'M\'inscrire sur la liste d\'attente' : 'Envoyer mon inscription';

  if (data.reglement_url) {
    $('bloc-reglement').hidden = false;
    $('accept_reglement').required = true;
    $('lien-reglement').href = data.reglement_url;
  }
  if (data.podium_publie) chargerPodium();
}

async function chargerPodium() {
  const { data } = await supabase.rpc('podium');
  if (!data || !data.length) return;
  const parCat = { enfants: [], adultes: [] };
  data.forEach((p) => parCat[p.category]?.push(p));
  const bloc = (titre, liste) => liste.length ? `
    <div><h3>${titre}</h3><ol>${liste.map((p) => `<li value="${p.rang}"><strong>${esc(p.nom)}</strong>${p.galette ? `<span class="galette-nom">, ${esc(p.galette)}</span>` : ''}</li>`).join('')}</ol></div>` : '';
  $('podium').innerHTML = bloc('Enfants', parCat.enfants) + bloc('Adultes', parCat.adultes);
  $('podium-section').hidden = false;
}

// ---------- Formulaire : affichage selon l'âge ----------
function majAge() {
  const age = parseInt($('age').value, 10);
  const mineur = Number.isFinite(age) && age < 18;
  $('bloc-parent').hidden = !mineur;
  $('parent_name').required = mineur;
  $('label-email').textContent = mineur ? 'Votre adresse e-mail (parent)' : 'Adresse e-mail';
  $('label-phone').textContent = mineur ? 'Votre téléphone (parent)' : 'Téléphone';
  $('txt-image').textContent = mineur
    ? 'J\'accepte que mon enfant soit photographié avec sa galette pour l\'Instagram du Four du Canal.'
    : 'J\'accepte d\'être photographié(e) avec ma galette pour l\'Instagram du Four du Canal.';
  let cat = '';
  if (Number.isFinite(age) && age >= 7 && age <= 120) cat = age <= 13 ? 'Catégorie : enfants.' : 'Catégorie : adultes.';
  $('categorie-info').textContent = cat;
}
$('age').addEventListener('input', majAge);

// ---------- Validation (la base revérifie tout) ----------
const champs = ['first_name', 'last_name', 'age', 'parent_name', 'email', 'phone', 'contains_nuts', 'galette_name', 'allergens', 'accept_reglement'];

function afficherErreurs(errs) {
  champs.forEach((c) => {
    const msg = $(`err-${c}`);
    if (msg) msg.textContent = errs[c] || '';
    const input = $(c);
    const conteneur = (input || $('champ-noix'))?.closest('.champ');
    if (input) input.setAttribute('aria-invalid', errs[c] ? 'true' : 'false');
    if (conteneur && (input || c === 'contains_nuts')) conteneur.classList.toggle('erreur', Boolean(errs[c]));
  });
  if (errs.contains_nuts) $('champ-noix').classList.add('erreur');
  const globale = $('erreur-globale');
  const nb = Object.keys(errs).filter((k) => k !== 'form').length;
  if (errs.form || nb) {
    globale.textContent = errs.form || (nb === 1 ? 'Un champ est à corriger.' : `${nb} champs sont à corriger.`);
    globale.hidden = false;
    const premier = champs.find((c) => errs[c]);
    const cible = premier === 'contains_nuts' ? form.querySelector('input[name=contains_nuts]') : $(premier);
    (cible || globale).focus();
  } else {
    globale.hidden = true;
  }
}

function lireFormulaire() {
  const v = (id) => $(id).value.trim();
  const radio = (name) => form.querySelector(`input[name=${name}]:checked`)?.value ?? null;
  const nuts = radio('contains_nuts');
  return {
    first_name: v('first_name'),
    last_name: v('last_name'),
    age: v('age') === '' ? null : Number(v('age')),
    parent_name: v('parent_name'),
    email: v('email'),
    phone: v('phone'),
    galette_name: v('galette_name'),
    contains_nuts: nuts === null ? null : nuts === 'true',
    allergens: v('allergens'),
    consent_image: $('consent_image').checked,
    consent_news: $('consent_news').checked,
    deja_client: radio('deja_client'),
    accept_reglement: $('accept_reglement').checked,
    website: $('website').value,
  };
}

function valider(d) {
  const e = {};
  if (!d.first_name) e.first_name = 'Indiquez le prénom du participant.';
  if (!d.last_name) e.last_name = 'Indiquez le nom du participant.';
  if (d.age === null || !Number.isInteger(d.age)) e.age = 'Indiquez l\'âge du participant au 9 janvier.';
  else if (d.age < 7) e.age = 'Le concours est ouvert à partir de 7 ans.';
  else if (d.age > 120) e.age = 'Vérifiez l\'âge saisi.';
  if (d.age !== null && d.age < 18 && !d.parent_name) e.parent_name = 'Pour un mineur, indiquez le nom du parent qui l\'inscrit.';
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(d.email)) e.email = 'Indiquez une adresse e-mail valide, par exemple nom@exemple.fr.';
  if (!/^(\+33|0033|0)[1-9][0-9]{8}$/.test(d.phone.replace(/[\s.\-()]/g, ''))) e.phone = 'Indiquez un numéro de téléphone français à 10 chiffres.';
  if (d.contains_nuts === null) e.contains_nuts = 'Indiquez si votre galette contient des fruits à coque.';
  if (info?.reglement_url && !d.accept_reglement) e.accept_reglement = 'Vous devez accepter le règlement du concours.';
  return e;
}

form.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const donnees = lireFormulaire();
  const errs = valider(donnees);
  afficherErreurs(errs);
  if (Object.keys(errs).length) return;

  const bouton = $('envoyer');
  const texte = bouton.textContent;
  bouton.disabled = true;
  bouton.textContent = 'Envoi en cours…';
  const { data, error } = await supabase.rpc('register', { p: donnees });
  bouton.disabled = false;
  bouton.textContent = texte;

  if (error) {
    afficherErreurs(parseError(error));
    return;
  }
  afficherConfirmation(data, donnees);
  chargerInfos();
});

function afficherConfirmation(res, d) {
  const mineur = d.age < 18;
  const qui = mineur ? `${esc(res.first_name)} est inscrit(e)` : `C'est noté, ${esc(res.first_name)}`;
  const cat = res.category === 'enfants' ? 'enfants (7 à 13 ans)' : 'adultes (14 ans et plus)';
  const html = res.status === 'confirme' ? `
    <div class="confirmation" tabindex="-1" id="confirmation">
      <h2>${qui} !</h2>
      <p><strong>La place est réservée</strong> dans la catégorie ${cat}.</p>
      <p>Rendez-vous le <strong>samedi 9 janvier à 14 h</strong> avec la galette et sa fève.</p>
      <p>Un e-mail de confirmation est prévu à l'adresse ${esc(d.email)}, avec le lien pour se désister en cas d'empêchement. <em>Dans ce prototype, il part en environnement de test.</em></p>
      <button class="btn btn-ligne" type="button" id="autre">Inscrire une autre personne</button>
    </div>` : `
    <div class="confirmation" tabindex="-1" id="confirmation">
      <h2>Vous êtes sur la liste d'attente</h2>
      <p>${esc(res.first_name)} est <strong>en position ${res.rank}</strong> dans la liste d'attente.</p>
      <p>Si une place se libère, un e-mail sera envoyé à ${esc(d.email)}, dans l'ordre d'inscription. <em>Dans ce prototype, les e-mails partent en environnement de test.</em></p>
      <button class="btn btn-ligne" type="button" id="autre">Inscrire une autre personne</button>
    </div>`;
  $('zone-formulaire').insertAdjacentHTML('beforeend', html);
  form.hidden = true;
  $('confirmation').focus();
  $('autre').addEventListener('click', () => {
    $('confirmation').remove();
    form.reset();
    majAge();
    form.hidden = false;
    $('first_name').focus();
  });
}

chargerInfos();
