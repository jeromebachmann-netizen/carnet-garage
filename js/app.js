// app.js — logique de l'application (SPA maison, sans framework).

const $app = document.getElementById('app');

// À augmenter à chaque publication : affichée dans Réglages.
const APP_VERSION = '3.1';
const APP_FILES = ['./', './index.html', './css/style.css', './js/db.js', './js/sync.js', './js/app.js', './manifest.json'];

const MAINT_TYPES = [
  { id: 'vidange', label: 'Vidange', icon: '🛢️', color: '#c77700' },
  { id: 'pneus', label: 'Pneus', icon: '🛞', color: '#4a5568' },
  { id: 'freins', label: 'Freins', icon: '🛑', color: '#c0392b' },
  { id: 'revision', label: 'Révision', icon: '⚙️', color: '#2563a8' },
  { id: 'batterie', label: 'Batterie', icon: '🔋', color: '#2e8b57' },
  { id: 'distribution', label: 'Distribution', icon: '⛓️', color: '#7b4bb3' },
  { id: 'ct', label: 'Contrôle technique', icon: '📋', color: '#0f7c8c' },
  { id: 'autre', label: 'Autre', icon: '🔧', color: '#8a6d3b' },
];

// Cases à cocher de la vidange et de la révision. "vidange" : proposé aussi pour une
// simple vidange. "only" : réservé aux voitures ou aux motos. Les "id" sont enregistrés
// dans les fiches : ne pas les renommer.
const CHECK_GROUPS = [
  { title: 'Remplacé', items: [
    { id: 'huile', label: 'Huile moteur', vidange: true },
    { id: 'filtre-huile', label: 'Filtre à huile', vidange: true },
    { id: 'joint-vidange', label: 'Joint du bouchon de vidange', vidange: true },
    { id: 'filtre-air', label: 'Filtre à air' },
    { id: 'filtre-habitacle', label: 'Filtre habitacle', only: 'voiture' },
    { id: 'filtre-carburant', label: 'Filtre à carburant' },
    { id: 'bougies', label: "Bougies d'allumage" },
    { id: 'bougies-prechauffage', label: 'Bougies de préchauffage (diesel)', only: 'voiture' },
    { id: 'liquide-frein', label: 'Liquide de frein' },
    { id: 'liquide-refroidissement', label: 'Liquide de refroidissement' },
    { id: 'huile-boite', label: 'Huile de boîte', only: 'voiture' },
    { id: 'huile-fourche', label: 'Huile de fourche', only: 'moto' },
    { id: 'essuie-glaces', label: "Balais d'essuie-glace", only: 'voiture' },
    { id: 'courroie-accessoires', label: "Courroie d'accessoires", only: 'voiture' },
    { id: 'kit-chaine', label: 'Kit chaîne', only: 'moto' },
  ] },
  { title: 'Contrôlé / fait', items: [
    { id: 'niveaux', label: 'Niveaux', vidange: true },
    { id: 'ctrl-freins', label: 'Plaquettes et disques' },
    { id: 'ctrl-pneus', label: 'Pneus (usure, pression)' },
    { id: 'ctrl-batterie', label: 'Batterie' },
    { id: 'ctrl-eclairage', label: 'Éclairage' },
    { id: 'ctrl-suspension', label: 'Suspension et direction' },
    { id: 'ctrl-echappement', label: 'Échappement' },
    { id: 'chaine', label: 'Chaîne (tension, graissage)', only: 'moto' },
    { id: 'soupapes', label: 'Jeu aux soupapes', only: 'moto' },
    { id: 'voyant', label: "Remise à zéro du voyant d'entretien", vidange: true },
  ] },
];

// Lignes proposées pour ce type d'entretien et ce véhicule. Une ligne déjà cochée reste
// visible même si l'on change de type ou de véhicule : rien n'est perdu sans qu'on le voie.
function checkGroups(type, vehicleType, checked) {
  if (type !== 'vidange' && type !== 'revision') return [];
  const offered = (i) => checked.has(i.id) || ((type === 'revision' || i.vidange) && (!i.only || i.only === vehicleType));
  return CHECK_GROUPS.map((g) => ({ title: g.title, items: g.items.filter(offered) })).filter((g) => g.items.length);
}

// Ce qui est coché dans une fiche, par groupe.
function checkedGroups(e) {
  const done = new Set(e.checks || []);
  return CHECK_GROUPS
    .map((g) => ({ title: g.title, labels: g.items.filter((i) => done.has(i.id)).map((i) => i.label) }))
    .filter((g) => g.labels.length);
}
const checkedLabels = (e) => checkedGroups(e).flatMap((g) => g.labels);

// Suggestions de marques (la saisie reste libre).
const BRANDS = ['Alfa Romeo', 'Aprilia', 'Audi', 'BMW', 'Citroën', 'Cupra', 'Dacia', 'DS', 'Ducati', 'Fiat', 'Ford',
  'Harley-Davidson', 'Honda', 'Hyundai', 'Kawasaki', 'Kia', 'KTM', 'Mazda', 'Mercedes-Benz', 'MG', 'Mini', 'Nissan',
  'Opel', 'Peugeot', 'Piaggio', 'Renault', 'Royal Enfield', 'Seat', 'Skoda', 'Suzuki', 'Tesla', 'Toyota', 'Triumph',
  'Volkswagen', 'Volvo', 'Yamaha'];

// "ab123cd" -> "AB-123-CD" ; les anciennes plaques sont simplement mises en majuscules.
function formatPlate(text) {
  const plate = text.trim().toUpperCase();
  const siv = plate.match(/^([A-Z]{2})[\s-]?(\d{3})[\s-]?([A-Z]{2})$/);
  return siv ? `${siv[1]}-${siv[2]}-${siv[3]}` : plate;
}

const maintType = (id) => MAINT_TYPES.find((t) => t.id === id) || MAINT_TYPES[MAINT_TYPES.length - 1];
function maintLabel(typeId, customLabel) {
  if (typeId === 'autre' && customLabel) return customLabel;
  return maintType(typeId).label;
}

// ---------- Petits utilitaires ----------
function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function fmtDate(iso) {
  if (!iso) return '—';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}
const isEmpty = (n) => n === undefined || n === null || n === '';
const fmtMoney = (n) => (isEmpty(n) ? '—' : Number(n).toLocaleString('fr-FR', { maximumFractionDigits: 2 }) + ' €');
const fmtKm = (n) => (isEmpty(n) ? '—' : Number(n).toLocaleString('fr-FR') + ' km');
// Date locale au format AAAA-MM-JJ, décalée de "offsetDays" jours.
function localDate(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Les adresses temporaires des photos sont libérées à chaque changement d'écran.
let objectUrls = [];
function blobUrl(blob) {
  if (!blob) return '';
  const url = URL.createObjectURL(blob);
  objectUrls.push(url);
  return url;
}
function releaseUrls() {
  objectUrls.forEach((u) => URL.revokeObjectURL(u));
  objectUrls = [];
}

// Redimensionne/compresse une image avant stockage (garde IndexedDB léger).
function resizeImage(file, maxDim = 1600, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    const fail = () => { URL.revokeObjectURL(url); reject(new Error('Image illisible')); };
    img.onerror = fail;
    img.onload = () => {
      let { width, height } = img;
      if (width > maxDim || height > maxDim) {
        if (width > height) { height = Math.round((height * maxDim) / width); width = maxDim; }
        else { width = Math.round((width * maxDim) / height); height = maxDim; }
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff'; // sinon les zones transparentes deviennent noires en JPEG
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob((blob) => {
        if (!blob) return fail();
        URL.revokeObjectURL(url);
        resolve(blob);
      }, 'image/jpeg', quality);
    };
    img.src = url;
  });
}

function toast(msg) {
  document.querySelector('.toast')?.remove();
  const el = document.createElement('div');
  el.className = 'toast';
  el.setAttribute('role', 'status');
  el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 3200);
}

// ---------- Préférences (thème, date du dernier export) ----------
function readPref(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function writePref(key, value) {
  try { localStorage.setItem(key, value); } catch { /* stockage indisponible : sans conséquence */ }
}
const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');
function applyTheme() {
  const pref = readPref('cg-theme') || 'light';
  const theme = pref === 'auto' ? (darkQuery.matches ? 'dark' : 'light') : pref;
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]').content = theme === 'dark' ? '#14161A' : '#1f4e79';
}
darkQuery.addEventListener?.('change', applyTheme);

// ---------- Navigation (reliée au bouton Retour du téléphone) ----------
const state = { view: 'garage', vehicleId: null, entretienId: null, idx: 0 };
let formDirty = false;
let ignorePop = false;

function setState(view, params, idx) {
  formDirty = false;
  Object.assign(state, { view, vehicleId: null, entretienId: null, ...params, idx });
}
function go(view, params = {}) {
  setState(view, params, state.idx + 1);
  history.pushState({ ...state }, '');
  render();
}
function replace(view, params = {}) {
  setState(view, params, state.idx);
  history.replaceState({ ...state }, '');
  render();
}
function back(steps = 1) {
  if (state.idx > 0) history.go(-Math.min(steps, state.idx));
  else replace('garage');
}
function goHome() {
  if (state.idx > 0) history.go(-state.idx);
  else replace('garage');
}

window.addEventListener('popstate', (e) => {
  if (ignorePop) { ignorePop = false; return; }
  const box = document.querySelector('.lightbox');
  if (box) { box.remove(); return; }
  const target = e.state || { view: 'garage', vehicleId: null, entretienId: null, idx: 0 };
  // (go(0) rechargerait la page : on ne restaure que si l'on a réellement changé d'entrée.)
  if (formDirty && state.idx !== target.idx && !confirm('Abandonner la saisie en cours ?')) {
    ignorePop = true;
    history.go(state.idx - target.idx);
    return;
  }
  formDirty = false;
  Object.assign(state, target);
  render();
});

// ---------- Rendu racine ----------
let renderSeq = 0;
async function render() {
  const seq = ++renderSeq;
  releaseUrls();
  window.scrollTo(0, 0);
  const screens = {
    'garage': renderGarage,
    'vehicle-form': renderVehicleForm,
    'vehicle': renderVehicleDetail,
    'entretien-form': renderEntretienForm,
    'entretien-detail': renderEntretienDetail,
    'report': renderReport,
    'settings': renderSettings,
  };
  try {
    await (screens[state.view] || renderGarage)(() => seq !== renderSeq);
  } catch (err) {
    console.error(err);
    toast("Impossible d'afficher cet écran");
  }
}

function shell({ title, showBack, right, body, nav }) {
  $app.innerHTML = `
    <div class="topbar">
      ${showBack ? '<button class="back-btn" data-action="back" aria-label="Retour">‹</button>' : ''}
      <h1>${esc(title)}</h1>
      ${right || ''}
    </div>
    ${body}
    ${nav !== false ? bottomNav() : ''}
  `;
}

function bottomNav() {
  const onSettings = state.view === 'settings';
  return `
    <nav class="bottom-nav">
      <button data-action="nav-garage" class="${onSettings ? '' : 'active'}"><span class="ic">🚗</span>Garage</button>
      <button data-action="nav-settings" class="${onSettings ? 'active' : ''}"><span class="ic">⚙️</span>Réglages</button>
    </nav>
  `;
}

// ---------- Échéances ----------
const lastMileage = (entretiens) => entretiens.reduce((max, e) => Math.max(max, Number(e.mileage) || 0), 0);

// Pour chaque type d'entretien, seule l'échéance du plus récent compte.
function reminders(entretiens) {
  const lastKm = lastMileage(entretiens);
  const today = localDate();
  const soon = localDate(30);
  const seen = new Set();
  const rank = { late: 0, soon: 1, ok: 2 };
  const out = [];
  for (const e of entretiens) {
    const key = `${e.type}|${(e.customType || '').toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (!e.nextDate && !e.nextKm) continue;
    let level = 'ok';
    if ((e.nextDate && e.nextDate <= today) || (e.nextKm && lastKm >= e.nextKm)) level = 'late';
    else if ((e.nextDate && e.nextDate <= soon) || (e.nextKm && e.nextKm - lastKm <= 1000)) level = 'soon';
    out.push({ e, level });
  }
  return out.sort((a, b) => rank[a.level] - rank[b.level]);
}
const LEVEL_LABEL = { late: 'À faire', soon: 'Bientôt', ok: 'Prévu' };
function dueText(e) {
  return [e.nextDate ? `le ${fmtDate(e.nextDate)}` : '', e.nextKm ? `à ${fmtKm(e.nextKm)}` : ''].filter(Boolean).join(' ou ');
}

// ---------- Écran Garage ----------
async function renderGarage(stale) {
  const vehicles = await DB.getAllVehicles();
  const lists = await Promise.all(vehicles.map((v) => DB.getEntretiensForVehicle(v.id)));
  if (stale()) return;

  let body;
  if (vehicles.length === 0) {
    body = `
      <div class="screen">
        <div class="empty-state">
          <div class="big">🔧</div>
          <p>Aucun véhicule pour l'instant.<br>Ajoute ta première voiture ou moto pour commencer ton carnet.</p>
        </div>
        <button class="btn btn-primary" data-action="add-vehicle">+ Ajouter un véhicule</button>
      </div>
    `;
  } else {
    const cards = vehicles.map((v, i) => {
      const entretiens = lists[i];
      const last = entretiens[0];
      const urgent = reminders(entretiens).find((r) => r.level !== 'ok');
      return `
        <button class="vehicle-card type-${v.type}" data-action="open-vehicle" data-id="${esc(v.id)}">
          <div class="thumb">${v.photo ? `<img src="${blobUrl(v.photo)}" alt="">` : (v.type === 'moto' ? '🏍️' : '🚗')}</div>
          <div class="info">
            <p class="name">${esc(v.name)}</p>
            <p class="sub">${last ? 'Dernier : ' + esc(maintLabel(last.type, last.customType)) : 'Aucun entretien'}</p>
            <span class="tag">${v.type === 'moto' ? 'Moto' : 'Voiture'}</span>
            ${urgent ? `<span class="badge ${urgent.level}">${LEVEL_LABEL[urgent.level]} : ${esc(maintLabel(urgent.e.type, urgent.e.customType))}</span>` : ''}
          </div>
        </button>
      `;
    });

    const lastExport = readPref('cg-last-export');
    const needsBackup = lists.some((l) => l.length) && (!lastExport || lastExport < localDate(-30));

    body = `
      <div class="screen">
        ${needsBackup ? `
          <button class="banner" data-action="nav-settings">
            💾 <span>${lastExport ? `Dernière sauvegarde le ${fmtDate(lastExport)}.` : 'Aucune sauvegarde faite.'} Toucher ici pour sauvegarder.</span>
          </button>` : ''}
        <p class="eyebrow">${vehicles.length} véhicule${vehicles.length > 1 ? 's' : ''}</p>
        <div class="vehicle-grid">
          ${cards.join('')}
          <button class="add-vehicle-card" data-action="add-vehicle">
            <span class="plus">+</span>
            <span>Ajouter</span>
          </button>
        </div>
      </div>
    `;
  }
  shell({ title: 'Mon Garage', showBack: false, body });
}

// ---------- Saisie : photos et enregistrement ----------
let formToken = 0;      // change à chaque nouveau formulaire
let photoJobs = Promise.resolve();
let pendingPhotos = 0;
let saving = false;

let vehiclePhotoBlob = null;
let entretienPhotos = [];
let entretienParts = [];
let entretienSteps = [];
let previousEntretiens = [];
let formVehicleId = null;
let formVehicleType = 'voiture';
let entretienChecks = new Set();

function newForm() {
  formToken += 1;
  formDirty = false;
}

// Deux boutons : appareil photo, ou galerie (photos existantes, captures d'écran).
function photoButtons(target, idx = '') {
  const many = target === 'vehicle' ? '' : 'multiple';
  const attrs = `type="file" accept="image/*" hidden data-photo-target="${target}" data-idx="${idx}"`;
  return `
    <label class="add-photo">📷<small>Photo</small><input ${attrs} capture="environment"></label>
    <label class="add-photo">🖼️<small>Galerie</small><input ${attrs} ${many}></label>
  `;
}
function thumbs(blobs, action, idx = '') {
  return blobs.map((blob, i) => `
    <div class="pick-thumb"><img src="${blobUrl(blob)}" alt="" data-action="view-photo">
      <button type="button" class="rm" data-action="${action}" data-idx="${idx}" data-photo="${i}" aria-label="Retirer la photo">×</button></div>
  `).join('');
}

function renderVehiclePhotoPicker() {
  const el = document.getElementById('vehicle-photo-picker');
  if (!el) return;
  el.innerHTML = vehiclePhotoBlob ? thumbs([vehiclePhotoBlob], 'rm-vehicle-photo') : photoButtons('vehicle');
}
function renderEntretienPhotoPicker() {
  const el = document.getElementById('entretien-photo-picker');
  if (!el) return;
  el.innerHTML = thumbs(entretienPhotos, 'rm-entretien-photo') + photoButtons('entretien');
}

function updateBusy() {
  const btn = document.querySelector('[data-action="save-vehicle"], [data-action="save-entretien"]');
  if (!btn) return;
  btn.disabled = pendingPhotos > 0 || saving;
  if (!btn.dataset.label) btn.dataset.label = btn.textContent;
  btn.textContent = pendingPhotos > 0 ? 'Traitement des photos…' : saving ? 'Enregistrement…' : btn.dataset.label;
}

function queuePhotos(input) {
  const token = formToken;
  const files = Array.from(input.files || []);
  const target = input.dataset.photoTarget;
  const step = target === 'step' ? entretienSteps[Number(input.dataset.idx)] : null;
  input.value = '';
  if (!files.length) return;
  formDirty = true;
  pendingPhotos += 1;
  updateBusy();
  photoJobs = photoJobs.then(async () => {
    for (const file of files) {
      try {
        const blob = await resizeImage(file, target === 'vehicle' ? 1200 : 1600);
        if (token !== formToken) return;
        if (target === 'vehicle') vehiclePhotoBlob = blob;
        else if (step) step.photos.push(blob);
        else entretienPhotos.push(blob);
      } catch {
        toast(`Photo illisible : ${file.name}`);
      }
    }
    if (token !== formToken) return;
    if (target === 'vehicle') renderVehiclePhotoPicker();
    else if (step) renderSteps();
    else renderEntretienPhotoPicker();
  }).catch((err) => console.error(err)).finally(() => {
    pendingPhotos -= 1;
    updateBusy();
  });
}

// Attend les photos en cours, puis enregistre une seule fois (double appui ignoré).
async function guardedSave(save) {
  if (saving) return;
  saving = true;
  const token = formToken;
  updateBusy();
  try {
    await photoJobs;
    if (token !== formToken) return;
    await save();
  } catch (err) {
    console.error(err);
    toast(err?.name === 'QuotaExceededError' ? "Espace insuffisant sur l'appareil" : "L'enregistrement a échoué");
  } finally {
    saving = false;
    updateBusy();
  }
}

// ---------- Formulaire véhicule ----------
async function renderVehicleForm(stale) {
  const editing = state.vehicleId ? await DB.getVehicle(state.vehicleId) : null;
  if (stale()) return;
  if (state.vehicleId && !editing) return replace('garage'); // supprimé entre-temps
  newForm();
  vehiclePhotoBlob = editing?.photo || null;
  const type = editing?.type || 'voiture';

  const field = (id, label, value, placeholder, kind = 'text', extra = '') => `
    <div class="form-group">
      <label for="${id}">${label}</label>
      <input type="${kind}" id="${id}" value="${esc(value ?? '')}" placeholder="${placeholder}" ${extra}>
    </div>`;

  const body = `
    <div class="screen" data-form>
      <div class="form-group">
        <label>Photo du véhicule</label>
        <div class="photo-picker" id="vehicle-photo-picker"></div>
      </div>

      <div class="form-group">
        <label>Type</label>
        <div class="type-selector" id="vtype-selector">
          <button type="button" class="type-chip ${type === 'voiture' ? 'selected' : ''}" data-action="pick-chip" data-vtype="voiture">🚗 Voiture</button>
          <button type="button" class="type-chip ${type === 'moto' ? 'selected' : ''}" data-action="pick-chip" data-vtype="moto">🏍️ Moto</button>
        </div>
      </div>

      ${field('f-name', 'Nom (ex : T-Roc, Golf GTE...)', editing?.name, 'T-Roc')}
      <p class="hint">Avec la carte grise : marque (D.1), modèle (D.3), année (B). En J.1, « VP » = voiture ; « MTL » ou « MTT » = moto.</p>
      ${field('f-brand', 'Marque (D.1)', editing?.brand, 'Volkswagen', 'text', 'list="brands"')}
      <datalist id="brands">${BRANDS.map((b) => `<option value="${b}">`).join('')}</datalist>
      ${field('f-model', 'Modèle (D.3)', editing?.model, 'T-Roc 1.5 TSI')}
      ${field('f-plate', 'Immatriculation (A)', editing?.plate, 'AA-123-BB', 'text', 'autocapitalize="characters"')}
      ${field('f-year', 'Année (B)', editing?.year, '2019', 'number')}

      <div class="btn-row">
        <button class="btn btn-primary" data-action="save-vehicle">${editing ? 'Enregistrer' : 'Ajouter au garage'}</button>
      </div>
      ${editing ? `<div class="btn-row"><button class="btn btn-danger" data-action="delete-vehicle" data-id="${esc(editing.id)}">Supprimer ce véhicule</button></div>` : ''}
    </div>
  `;
  shell({ title: editing ? 'Modifier le véhicule' : 'Nouveau véhicule', showBack: true, body, nav: false });
  renderVehiclePhotoPicker();
}

async function saveVehicle() {
  const value = (id) => document.getElementById(id).value.trim();
  if (!value('f-name')) { toast('Donne un nom à ton véhicule'); return; }
  const payload = {
    name: value('f-name'),
    type: document.querySelector('#vtype-selector .selected')?.dataset.vtype || 'voiture',
    brand: value('f-brand'),
    model: value('f-model'),
    plate: formatPlate(value('f-plate')),
    year: value('f-year') ? Number(value('f-year')) : null,
    photo: vehiclePhotoBlob,
  };
  if (state.vehicleId) {
    await DB.updateVehicle(state.vehicleId, payload);
    toast('Véhicule mis à jour');
    formDirty = false;
    back();
  } else {
    const v = await DB.addVehicle(payload);
    toast('Véhicule ajouté');
    replace('vehicle', { vehicleId: v.id });
  }
}

// ---------- Fiche véhicule ----------
function expensesChart(entretiens) {
  const years = new Map();
  for (const e of entretiens) {
    if (!e.date || !Number(e.cost)) continue;
    const y = e.date.slice(0, 4);
    years.set(y, (years.get(y) || 0) + Number(e.cost));
  }
  if (!years.size) return '';
  const max = Math.max(...years.values());
  return `
    <div class="detail-block">
      <h4>Dépenses par année</h4>
      ${[...years.entries()].sort().reverse().map(([y, total]) => `
        <div class="bar-row">
          <span class="bar-year">${esc(y)}</span>
          <span class="bar-track"><span class="bar" style="width:${Math.max(3, Math.round((total / max) * 100))}%"></span></span>
          <span class="bar-value">${fmtMoney(Math.round(total))}</span>
        </div>`).join('')}
    </div>`;
}

function entryCard(v, e) {
  const t = maintType(e.type);
  const searchable = [maintLabel(e.type, e.customType), e.description, fmtDate(e.date), ...checkedLabels(e),
    ...(e.parts || []).flatMap((p) => [p.name, p.reference]),
    ...(e.steps || []).map((s) => s.text)].join(' ').toLowerCase();
  const nbPhotos = (e.photos || []).length + (e.steps || []).reduce((n, s) => n + (s.photos || []).length, 0);
  return `
    <button class="entry-card type-${v.type}" style="--c:${t.color}" data-action="open-entretien" data-id="${esc(e.id)}" data-type="${esc(t.id)}" data-search="${esc(searchable)}">
      <div class="entry-inner">
        <div class="entry-stamp">${t.icon}</div>
        <div class="entry-body">
          <div class="title-row">
            <span class="etype">${esc(maintLabel(e.type, e.customType))}</span>
            <span class="date">${fmtDate(e.date)}</span>
          </div>
          <p class="desc">${esc(e.description || checkedLabels(e).join(', '))}</p>
          <div class="foot-row">
            <span class="cost">${fmtMoney(e.cost)}</span>
            <span>${fmtKm(e.mileage)}</span>
            ${nbPhotos ? `<span>📎 ${nbPhotos}</span>` : ''}
            ${e.steps?.length ? `<span>📝 ${e.steps.length} étape${e.steps.length > 1 ? 's' : ''}</span>` : ''}
          </div>
        </div>
      </div>
    </button>`;
}

async function renderVehicleDetail(stale) {
  const v = await DB.getVehicle(state.vehicleId);
  if (stale()) return;
  if (!v) return replace('garage');
  const entretiens = await DB.getEntretiensForVehicle(v.id);
  if (stale()) return;

  const totalCost = entretiens.reduce((s, e) => s + (Number(e.cost) || 0), 0);
  const lastKm = lastMileage(entretiens);
  const due = reminders(entretiens);
  const usedTypes = MAINT_TYPES.filter((t) => entretiens.some((e) => maintType(e.type).id === t.id));

  const body = `
    <div class="screen">
      <div class="vehicle-hero">
        <div class="photo">${v.photo ? `<img src="${blobUrl(v.photo)}" alt="" data-action="view-photo">` : (v.type === 'moto' ? '🏍️' : '🚗')}</div>
        <div class="details">
          <h2>${esc(v.name)}</h2>
          <div class="meta-row">
            ${v.brand || v.model ? `<span><b>${esc([v.brand, v.model].filter(Boolean).join(' '))}</b></span>` : ''}
            ${v.plate ? `<span>${esc(v.plate)}</span>` : ''}
            ${v.year ? `<span>${esc(v.year)}</span>` : ''}
          </div>
        </div>
      </div>

      <div class="stats-strip">
        <div class="stat-box"><div class="num">${entretiens.length}</div><div class="label">Entretiens</div></div>
        <div class="stat-box"><div class="num">${fmtMoney(Math.round(totalCost * 100) / 100)}</div><div class="label">Dépensé</div></div>
        <div class="stat-box"><div class="num">${lastKm ? lastKm.toLocaleString('fr-FR') : '—'}</div><div class="label">Derniers km</div></div>
      </div>

      ${due.length ? `
        <div class="section-heading"><h3>À prévoir</h3></div>
        ${due.map(({ e, level }) => `
          <button class="reminder ${level}" data-action="open-entretien" data-id="${esc(e.id)}">
            <span class="ric">${maintType(e.type).icon}</span>
            <span class="rtxt"><b>${esc(maintLabel(e.type, e.customType))}</b><br>${esc(dueText(e))}</span>
            <span class="badge ${level}">${LEVEL_LABEL[level]}</span>
          </button>`).join('')}
      ` : ''}

      <div class="section-heading">
        <h3>Historique</h3>
        ${entretiens.length ? '<button class="btn-small" data-action="open-report">🖨️ Bilan PDF</button>' : ''}
      </div>
      ${entretiens.length > 1 ? `
        <div class="filters">
          <input type="search" id="f-search" placeholder="Rechercher (pièce, référence...)" aria-label="Rechercher">
          <select id="f-filter" aria-label="Filtrer par type">
            <option value="">Tous</option>
            ${usedTypes.map((t) => `<option value="${t.id}">${t.label}</option>`).join('')}
          </select>
        </div>` : ''}
      ${entretiens.length === 0 ? `
        <div class="empty-state">
          <div class="big">🧾</div>
          <p>Aucun entretien enregistré.<br>Ajoute ta première facture ou vidange.</p>
        </div>` : `
        <div class="timeline">${entretiens.map((e) => entryCard(v, e)).join('')}</div>
        <p class="no-result" id="no-result" hidden>Aucun entretien ne correspond.</p>`}
      ${expensesChart(entretiens)}
    </div>
    <button class="fab" data-action="add-entretien" data-vehicle="${esc(v.id)}">+ Entretien</button>
  `;

  shell({
    title: v.name,
    showBack: true,
    right: `<button class="icon-btn" data-action="edit-vehicle" data-id="${esc(v.id)}" aria-label="Modifier le véhicule">✎</button>`,
    body,
  });
}

function filterHistory() {
  const query = (document.getElementById('f-search')?.value || '').trim().toLowerCase();
  const type = document.getElementById('f-filter')?.value || '';
  let visible = 0;
  document.querySelectorAll('.entry-card').forEach((card) => {
    const show = (!type || card.dataset.type === type) && (!query || card.dataset.search.includes(query));
    card.hidden = !show;
    if (show) visible += 1;
  });
  const none = document.getElementById('no-result');
  if (none) none.hidden = visible > 0;
}

// ---------- Formulaire entretien ----------
const selectedMaintType = () => document.querySelector('#type-selector .selected')?.dataset.mtype || 'autre';

function findPrevious(type) {
  return previousEntretiens.find((e) => e.type === type && ((e.steps || []).length || (e.parts || []).length));
}
function updateReuseButton() {
  const btn = document.getElementById('reuse-btn');
  if (!btn) return;
  const prev = findPrevious(selectedMaintType());
  btn.hidden = !prev;
  if (prev) btn.textContent = `↺ Reprendre pièces et mode opératoire du ${fmtDate(prev.date)}`;
}
function reusePrevious() {
  const prev = findPrevious(selectedMaintType());
  if (!prev) return;
  const hasContent = entretienSteps.length || entretienParts.length;
  if (hasContent && !confirm('Remplacer les pièces et étapes déjà saisies ?')) return;
  entretienParts = (prev.parts || []).map((p) => ({ ...p }));
  entretienSteps = (prev.steps || []).map((s) => ({ text: s.text || '', photos: (s.photos || []).slice() }));
  formDirty = true;
  renderPartsList();
  renderSteps();
}

async function renderEntretienForm(stale) {
  const editing = state.entretienId ? await DB.getEntretien(state.entretienId) : null;
  if (stale()) return;
  if (state.entretienId && !editing) return replace('garage'); // supprimé entre-temps
  const vehicleId = editing?.vehicleId || state.vehicleId;
  const vehicle = vehicleId ? await DB.getVehicle(vehicleId) : null;
  if (stale()) return;
  if (!vehicle) return replace('garage');
  const all = await DB.getEntretiensForVehicle(vehicleId);
  if (stale()) return;

  newForm();
  ocrResult = null;
  formVehicleId = vehicleId;
  formVehicleType = vehicle.type;
  entretienChecks = new Set(editing?.checks || []);
  previousEntretiens = all.filter((e) => e.id !== editing?.id);
  entretienPhotos = (editing?.photos || []).slice();
  entretienParts = (editing?.parts || []).map((p) => ({ ...p }));
  entretienSteps = (editing?.steps || []).map((s) => ({ text: s.text || '', photos: (s.photos || []).slice() }));
  const selectedType = editing?.type || 'vidange';
  const lastKm = lastMileage(all);

  const body = `
    <div class="screen" data-form>
      <div class="form-group">
        <label>Type d'entretien</label>
        <div class="type-selector" id="type-selector">
          ${MAINT_TYPES.map((t) => `<button type="button" class="type-chip ${t.id === selectedType ? 'selected' : ''}" style="--c:${t.color}" data-action="pick-chip" data-mtype="${t.id}">${t.icon} ${t.label}</button>`).join('')}
        </div>
      </div>

      <div class="form-group" id="custom-type-group" ${selectedType === 'autre' ? '' : 'hidden'}>
        <label for="f-customtype">Préciser</label>
        <input type="text" id="f-customtype" value="${esc(editing?.customType || '')}" placeholder="Ex : Changement d'ampoule">
      </div>

      <div class="form-row">
        <div class="form-group">
          <label for="f-date">Date</label>
          <input type="date" id="f-date" value="${esc(editing ? editing.date : localDate())}">
        </div>
        <div class="form-group">
          <label for="f-mileage">Kilométrage</label>
          <input type="number" inputmode="numeric" id="f-mileage" value="${esc(editing?.mileage ?? '')}" placeholder="${lastKm ? 'Dernier : ' + lastKm : '87500'}">
        </div>
      </div>

      <div class="form-group">
        <label for="f-cost">Coût (€)</label>
        <input type="number" inputmode="decimal" step="0.01" id="f-cost" value="${esc(editing?.cost ?? '')}" placeholder="120.00">
      </div>

      <fieldset class="group" id="checks-group" hidden></fieldset>

      <div class="form-group">
        <label for="f-desc">Description</label>
        <textarea id="f-desc" placeholder="Ce qui a été fait, garage, remarques...">${esc(editing?.description || '')}</textarea>
      </div>

      <fieldset class="group">
        <legend>Prochaine échéance (facultatif)</legend>
        <div class="form-row">
          <div class="form-group">
            <label for="f-nextdate">Date</label>
            <input type="date" id="f-nextdate" value="${esc(editing?.nextDate || '')}">
          </div>
          <div class="form-group">
            <label for="f-nextkm">Kilométrage</label>
            <input type="number" inputmode="numeric" id="f-nextkm" value="${esc(editing?.nextKm ?? '')}">
          </div>
        </div>
        <div class="quick-row">
          <button type="button" class="btn-small" data-action="next-year" data-years="1">Dans 1 an</button>
          <button type="button" class="btn-small" data-action="next-year" data-years="2">Dans 2 ans</button>
          <button type="button" class="btn-small" data-action="next-km" data-km="10000">+10 000 km</button>
          <button type="button" class="btn-small" data-action="next-km" data-km="15000">+15 000 km</button>
        </div>
      </fieldset>

      <div class="form-group">
        <label>Pièces / références</label>
        <div id="parts-list"></div>
        <button type="button" class="add-part-btn" data-action="add-part">+ Ajouter une pièce / référence</button>
        <div class="ocr-row">
          <label class="add-part-btn">📷 Lire une étiquette<input type="file" accept="image/*" capture="environment" hidden data-ocr></label>
          <label class="add-part-btn">🖼️ Lire depuis la galerie<input type="file" accept="image/*" hidden data-ocr></label>
        </div>
        <div id="ocr-panel" aria-live="polite"></div>
      </div>

      <div class="form-group">
        <label>Mode opératoire (étape par étape)</label>
        <button type="button" class="add-part-btn reuse" id="reuse-btn" data-action="reuse-previous" hidden></button>
        <div id="steps-list"></div>
        <button type="button" class="add-part-btn" data-action="add-step">+ Ajouter une étape</button>
      </div>

      <div class="form-group">
        <label>Photos (factures, tickets, captures d'écran...)</label>
        <div class="photo-picker" id="entretien-photo-picker"></div>
      </div>

      <div class="btn-row">
        <button class="btn btn-primary" data-action="save-entretien">${editing ? 'Enregistrer' : 'Ajouter'}</button>
      </div>
      ${editing ? `<div class="btn-row"><button class="btn btn-danger" data-action="delete-entretien" data-id="${esc(editing.id)}">Supprimer</button></div>` : ''}
    </div>
  `;
  shell({ title: editing ? "Modifier l'entretien" : 'Nouvel entretien', showBack: true, body, nav: false });

  renderChecks();
  renderPartsList();
  renderSteps();
  renderEntretienPhotoPicker();
  updateReuseButton();
}

function renderChecks() {
  const el = document.getElementById('checks-group');
  if (!el) return;
  const groups = checkGroups(selectedMaintType(), formVehicleType, entretienChecks);
  el.hidden = !groups.length;
  el.innerHTML = '<legend>Ce qui a été fait (coche)</legend>' + groups.map((g) => `
    <p class="check-title">${g.title}</p>
    <div class="check-list">
      ${g.items.map((i) => `<label class="check"><input type="checkbox" data-check="${i.id}" ${entretienChecks.has(i.id) ? 'checked' : ''}><span>${esc(i.label)}</span></label>`).join('')}
    </div>`).join('');
}

function renderPartsList() {
  const el = document.getElementById('parts-list');
  if (!el) return;
  el.innerHTML = entretienParts.map((p, i) => `
    <div class="part-row">
      <input type="text" placeholder="Nom (ex : Plaquettes)" value="${esc(p.name || '')}" data-part="${i}" data-field="name">
      <input type="text" placeholder="Référence / lien" value="${esc(p.reference || '')}" data-part="${i}" data-field="reference">
      <button type="button" class="rm-part" data-action="rm-part" data-idx="${i}" aria-label="Retirer la pièce">×</button>
    </div>
  `).join('');
}

function renderSteps() {
  const el = document.getElementById('steps-list');
  if (!el) return;
  el.innerHTML = entretienSteps.map((s, i) => `
    <div class="step-card">
      <div class="step-head">
        <span class="step-num">${i + 1}</span>
        <span class="step-tools">
          <button type="button" data-action="move-step" data-idx="${i}" data-dir="-1" aria-label="Monter" ${i === 0 ? 'disabled' : ''}>↑</button>
          <button type="button" data-action="move-step" data-idx="${i}" data-dir="1" aria-label="Descendre" ${i === entretienSteps.length - 1 ? 'disabled' : ''}>↓</button>
          <button type="button" data-action="rm-step" data-idx="${i}" aria-label="Supprimer l'étape">×</button>
        </span>
      </div>
      <textarea data-step="${i}" placeholder="Ex : Desserrer les vis de roue (clé de 17)">${esc(s.text)}</textarea>
      <div class="photo-picker">${thumbs(s.photos, 'rm-step-photo', i)}${photoButtons('step', i)}</div>
    </div>
  `).join('');
}

async function saveEntretien() {
  const value = (id) => document.getElementById(id).value.trim();
  const number = (id) => (value(id) ? Number(value(id)) : null);
  const type = selectedMaintType();
  if (!value('f-date')) { toast('Indique une date'); return; }
  // Un nombre mal saisi est lu comme vide par le navigateur : on refuse plutôt que d'effacer.
  const invalid = ['f-mileage', 'f-cost', 'f-nextkm']
    .map((id) => document.getElementById(id))
    .find((input) => input.validity.badInput || Number(input.value) < 0);
  if (invalid) { toast('Vérifie les nombres saisis (kilométrage, coût)'); invalid.focus(); return; }
  const payload = {
    vehicleId: formVehicleId,
    type,
    customType: type === 'autre' ? value('f-customtype') : '',
    date: value('f-date'),
    mileage: number('f-mileage'),
    cost: number('f-cost'),
    description: value('f-desc'),
    nextDate: value('f-nextdate'),
    nextKm: number('f-nextkm'),
    // Toute case cochée est affichée ; les autres types d'entretien n'en ont pas.
    checks: type === 'vidange' || type === 'revision' ? [...entretienChecks] : [],
    parts: entretienParts
      .map((p) => ({ name: (p.name || '').trim(), reference: (p.reference || '').trim() }))
      .filter((p) => p.name || p.reference),
    steps: entretienSteps.filter((s) => s.text.trim() || s.photos.length),
    photos: entretienPhotos,
  };
  if (state.entretienId) {
    await DB.updateEntretien(state.entretienId, payload);
    toast('Entretien mis à jour');
    formDirty = false;
    back();
  } else {
    const rec = await DB.addEntretien(payload);
    toast('Entretien ajouté');
    replace('entretien-detail', { entretienId: rec.id, vehicleId: formVehicleId });
  }
}

// ---------- Lecture d'étiquette (OCR, entièrement sur l'appareil) ----------
// Les fichiers du module sont dans js/ocr/ et ne sont chargés qu'au premier usage.
let ocrScript = null;
let ocrRunning = false;
let ocrResult = null; // { lines, photo }

function loadOcr(dir) {
  if (!ocrScript) {
    ocrScript = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = dir + 'tesseract.min.js';
      script.onload = () => resolve(window.Tesseract);
      script.onerror = () => { script.remove(); ocrScript = null; reject(new Error('Module de lecture indisponible')); };
      document.head.appendChild(script);
    });
  }
  return ocrScript;
}

async function recognizeText(image, onProgress) {
  const dir = new URL('js/ocr/', location.href).href;
  const Tesseract = await loadOcr(dir);
  let worker = null;
  let timer = null;
  let done = false;
  let fail;
  // Rejetée en cas d'erreur du module ou au bout de deux minutes.
  const failure = new Promise((_, reject) => { fail = reject; });
  const work = async () => {
    const created = await Tesseract.createWorker('fra', 1, {
      workerPath: dir + 'worker.min.js',
      corePath: dir + 'tesseract-core-simd-lstm.wasm.js',
      langPath: dir.replace(/\/$/, ''),
      workerBlobURL: false,
      logger: (m) => { if (m.status === 'recognizing text') onProgress(Math.round(m.progress * 100)); },
      errorHandler: (err) => fail(new Error(String(err))),
    });
    if (done) { created.terminate(); return ''; } // créé trop tard : on le referme
    worker = created;
    const { data } = await worker.recognize(image);
    return data.text;
  };
  timer = setTimeout(() => fail(new Error('Lecture trop longue')), 120000);
  try {
    return await Promise.race([work(), failure]);
  } finally {
    done = true;
    clearTimeout(timer);
    worker?.terminate();
  }
}

function ocrStatus(text) {
  const el = document.getElementById('ocr-panel');
  if (el) el.innerHTML = text ? `<p class="hint">${esc(text)}</p>` : '';
}

async function readLabel(input) {
  const file = input.files[0];
  input.value = '';
  if (!file) return;
  if (ocrRunning) return toast('Une lecture est déjà en cours');
  const token = formToken;
  ocrRunning = true;
  ocrResult = null;
  ocrStatus('Préparation de la lecture…');
  try {
    const photo = await resizeImage(file, 2000, 0.92);
    const text = await recognizeText(photo, (pct) => { if (token === formToken) ocrStatus(`Lecture… ${pct} %`); });
    if (token !== formToken) return;
    const lines = text.split('\n').map((l) => l.trim()).filter((l) => l.replace(/[^\p{L}\p{N}]/gu, '').length >= 3).slice(0, 30);
    ocrResult = { lines, photo };
    renderOcr();
  } catch (err) {
    console.error(err);
    if (token === formToken) ocrStatus("La lecture a échoué. Au premier usage, une connexion internet est nécessaire.");
  } finally {
    ocrRunning = false;
  }
}

function renderOcr() {
  const el = document.getElementById('ocr-panel');
  if (!el) return;
  if (!ocrResult) { el.innerHTML = ''; return; }
  const { lines, photo } = ocrResult;
  el.innerHTML = `
    <div class="ocr-result">
      <p class="hint">${lines.length ? 'Vérifie le texte lu, puis choisis où le placer.' : 'Aucun texte reconnu. Essaie de plus près, avec plus de lumière.'}</p>
      ${lines.map((line, i) => `
        <div class="ocr-line">
          <span class="mono">${esc(line)}</span>
          <button type="button" class="btn-small" data-action="ocr-use" data-idx="${i}" data-field="name">Nom</button>
          <button type="button" class="btn-small" data-action="ocr-use" data-idx="${i}" data-field="reference">Réf.</button>
        </div>`).join('')}
      <div class="quick-row">
        ${photo ? '<button type="button" class="btn-small" data-action="ocr-keep">📎 Garder la photo</button>' : ''}
        <button type="button" class="btn-small" data-action="ocr-close">Fermer</button>
      </div>
    </div>`;
}

// Complète la dernière pièce si la case est libre, sinon en ajoute une.
function useOcrLine(index, field) {
  let part = entretienParts[entretienParts.length - 1];
  if (!part || part[field]) {
    part = { name: '', reference: '' };
    entretienParts.push(part);
  }
  const line = ocrResult.lines[index];
  // "Référence : LS923" -> "LS923" dans le champ référence.
  part[field] = field === 'reference' ? line.replace(/^(référence|reference|réf|ref)[\s.:\-]+/i, '') : line;
  formDirty = true;
  renderPartsList();
}

// ---------- Fiche entretien ----------
function photoStrip(blobs) {
  if (!blobs?.length) return '';
  return `<div class="photo-strip">${blobs.map((b) => `<img src="${blobUrl(b)}" alt="" data-action="view-photo">`).join('')}</div>`;
}
function partReference(reference) {
  if (!reference) return '';
  return /^https?:\/\//.test(reference)
    ? `<a class="pref" href="${esc(reference)}" target="_blank" rel="noopener">${esc(reference)}</a>`
    : `<span class="pref">${esc(reference)}</span>`;
}

async function renderEntretienDetail(stale) {
  const e = await DB.getEntretien(state.entretienId);
  if (stale()) return;
  if (!e) return replace('garage');
  const v = await DB.getVehicle(e.vehicleId);
  if (stale()) return;

  const row = (k, value) => `<div class="kv-row"><span class="k">${k}</span><span class="v">${value}</span></div>`;

  const body = `
    <div class="screen">
      <div class="detail-block accent" style="--c:${maintType(e.type).color}">
        <h4>${maintType(e.type).icon} ${esc(maintLabel(e.type, e.customType))}</h4>
        ${row('Véhicule', esc(v?.name || '—'))}
        ${row('Date', fmtDate(e.date))}
        ${row('Kilométrage', fmtKm(e.mileage))}
        ${row('Coût', fmtMoney(e.cost))}
        ${e.nextDate || e.nextKm ? row('Prochaine échéance', esc(dueText(e))) : ''}
      </div>
      ${checkedGroups(e).map((g) => `
        <div class="detail-block">
          <h4>${g.title}</h4>
          <ul class="done-list">${g.labels.map((label) => `<li>${esc(label)}</li>`).join('')}</ul>
        </div>`).join('')}
      ${e.description ? `<div class="detail-block"><h4>Description</h4><p class="text">${esc(e.description)}</p></div>` : ''}
      ${e.parts?.length ? `
        <div class="detail-block">
          <h4>Pièces / références</h4>
          <ul class="parts-list">
            ${e.parts.map((p) => `<li><div class="pname">${esc(p.name || 'Pièce')}</div>${partReference(p.reference)}</li>`).join('')}
          </ul>
        </div>` : ''}
      ${e.steps?.length ? `
        <div class="detail-block">
          <h4>Mode opératoire</h4>
          <ol class="steps">
            ${e.steps.map((s) => `<li><p class="text">${esc(s.text)}</p>${photoStrip(s.photos)}</li>`).join('')}
          </ol>
        </div>` : ''}
      ${e.photos?.length ? `<div class="detail-block"><h4>Photos</h4>${photoStrip(e.photos)}</div>` : ''}
      <div class="btn-row">
        <button class="btn btn-ghost" data-action="edit-entretien" data-id="${esc(e.id)}" data-vehicle="${esc(e.vehicleId)}">Modifier</button>
        <button class="btn btn-danger" data-action="delete-entretien" data-id="${esc(e.id)}">Supprimer</button>
      </div>
    </div>
  `;
  shell({ title: 'Entretien', showBack: true, body });
}

// ---------- Bilan imprimable (PDF) ----------
async function renderReport(stale) {
  const v = await DB.getVehicle(state.vehicleId);
  if (stale()) return;
  if (!v) return replace('garage');
  const entretiens = await DB.getEntretiensForVehicle(v.id);
  if (stale()) return;
  const total = entretiens.reduce((s, e) => s + (Number(e.cost) || 0), 0);

  const body = `
    <div class="screen report">
      <button class="btn btn-primary no-print" data-action="print">Imprimer / enregistrer en PDF</button>
      <h2>Carnet d'entretien — ${esc(v.name)}</h2>
      <p>${esc([v.brand, v.model, v.plate, v.year].filter(Boolean).join(' · '))}</p>
      <p>${entretiens.length} entretien(s) · total ${fmtMoney(Math.round(total * 100) / 100)} · édité le ${fmtDate(localDate())}</p>
      ${entretiens.map((e) => `
        <section>
          <h3>${fmtDate(e.date)} — ${esc(maintLabel(e.type, e.customType))}</h3>
          <p>${fmtKm(e.mileage)} · ${fmtMoney(e.cost)}</p>
          ${checkedGroups(e).map((g) => `<p>${g.title} : ${esc(g.labels.join(', '))}</p>`).join('')}
          ${e.description ? `<p class="text">${esc(e.description)}</p>` : ''}
          ${e.parts?.length ? `<p>Pièces : ${e.parts.map((p) => esc([p.name, p.reference].filter(Boolean).join(' — '))).join(' ; ')}</p>` : ''}
          ${e.steps?.length ? `<ol>${e.steps.map((s) => `<li class="text">${esc(s.text)}</li>`).join('')}</ol>` : ''}
        </section>`).join('')}
    </div>
  `;
  shell({ title: 'Bilan', showBack: true, body, nav: false });
}

// ---------- Synchronisation PC / téléphone ----------
const plural = (n, word) => `${n} ${word}${n > 1 ? 's' : ''}`;

function syncBlock() {
  const { status, email, detail, lastSync, choice } = Sync.state;
  const button = (action, label, style = 'btn-ghost') => `<button class="btn ${style}" data-action="${action}">${label}</button>`;
  const hint = (text) => `<p class="hint">${text}</p>`;
  const problem = detail ? hint(esc(detail)) : '';
  let body;

  if (status === 'loading') body = hint('Chargement…');
  else if (status === 'preparing') body = hint('Préparation du carnet en ligne… Garde l’application ouverte.');
  else if (status === 'unavailable') body = hint('Indisponible sans connexion internet.') + button('sync-retry', 'Réessayer');
  else if (status === 'signedout') {
    body = hint('Retrouve le même carnet sur le PC et le téléphone. Tes données et photos sont alors copiées chez Google (Firebase), lisibles seulement avec ton compte. Connecte d’abord l’appareil dont le carnet fait référence.')
      + button('sync-connect', 'Se connecter avec Google', 'btn-primary');
  } else if (status === 'choice' && choice.type === 'upload') {
    body = hint(`Aucun carnet en ligne pour ${esc(email)}. Envoyer celui de cet appareil (${plural(choice.vehicles, 'véhicule')}, ${plural(choice.entretiens, 'entretien')}) ? <b>Il servira de référence.</b> Si ton bon carnet est sur un autre appareil, annule et connecte-le d’abord.`)
      + problem + button('sync-upload', 'Envoyer ce carnet', 'btn-primary') + button('sync-disconnect', 'Annuler');
  } else if (status === 'choice') {
    body = hint(`Le carnet en ligne contient ${plural(choice.remoteVehicles, 'véhicule')} et ${plural(choice.remoteEntretiens, 'entretien')}. Cet appareil a ${plural(choice.vehicles, 'véhicule')} et ${plural(choice.entretiens, 'entretien')} absents en ligne ou différents.`)
      + problem + button('sync-replace', 'Garder le carnet en ligne', 'btn-primary') + button('sync-merge', 'Réunir les deux') + button('sync-disconnect', 'Annuler');
  } else {
    const line = status === 'syncing' ? 'Synchronisation…'
      : status === 'ok' && lastSync ? `À jour (${lastSync.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })})`
      : 'Non synchronisé';
    body = hint(`Connecté : ${esc(email)}<br><b>${line}</b>`) + problem
      + button('sync-retry', 'Synchroniser maintenant') + button('sync-disconnect', 'Se déconnecter');
  }
  return `<h4>Synchronisation PC / téléphone</h4>${body}`;
}

function refreshSyncBlock() {
  const el = document.getElementById('sync-block');
  if (el) el.innerHTML = syncBlock();
}

// Réaffiche l'écran après réception de données, sans toucher à une saisie en cours.
function refreshAfterSync() {
  if (['vehicle-form', 'entretien-form'].includes(state.view) || document.querySelector('.lightbox')) return;
  const y = window.scrollY;
  render().then(() => window.scrollTo(0, y));
}

// Garde le carnet en ligne : une copie du carnet de l'appareil est d'abord téléchargée.
async function replaceWithOnline() {
  if (!confirm('Le carnet de cet appareil sera remplacé par le carnet en ligne.\nUne sauvegarde de cet appareil est d’abord téléchargée. Continuer ?')) return;
  if (await exportData()) await Sync.choose('replace');
}

// ---------- Réglages ----------
async function renderSettings(stale) {
  const vehicles = await DB.getAllVehicles();
  const entretiens = await DB.getAllEntretiens();
  const persisted = navigator.storage?.persisted ? await navigator.storage.persisted() : false;
  if (stale()) return;
  const theme = readPref('cg-theme') || 'light';
  const lastExport = readPref('cg-last-export');

  const body = `
    <div class="screen">
      <div class="detail-block" id="sync-block">${syncBlock()}</div>

      <div class="detail-block">
        <h4>Apparence</h4>
        <div class="type-selector">
          ${[['light', '☀️ Clair'], ['dark', '🌙 Sombre'], ['auto', '📱 Comme le téléphone']].map(([id, label]) =>
            `<button type="button" class="type-chip ${theme === id ? 'selected' : ''}" data-action="set-theme" data-theme-id="${id}">${label}</button>`).join('')}
        </div>
      </div>

      <div class="detail-block">
        <h4>Tes données</h4>
        <p class="hint">${Sync.active ? 'Enregistrées sur cet appareil et copiées dans ton carnet en ligne.' : 'Enregistrées uniquement sur cet appareil tant que la synchronisation n’est pas activée.'}</p>
        <div class="settings-row"><span class="lbl">Véhicules</span><span class="mono">${vehicles.length}</span></div>
        <div class="settings-row"><span class="lbl">Entretiens</span><span class="mono">${entretiens.length}</span></div>
        <div class="settings-row"><span class="lbl">Conservation garantie par le navigateur</span><span class="mono">${persisted ? 'Oui' : 'Non'}</span></div>
      </div>

      <div class="detail-block">
        <h4>Sauvegarde</h4>
        <p class="hint">${lastExport ? `Dernier export le ${fmtDate(lastExport)}.` : 'Aucun export fait depuis cet appareil.'} Le fichier .json contient toutes les données et photos.</p>
        <button class="btn btn-primary" data-action="export-data">Exporter</button>
      </div>

      <div class="detail-block">
        <h4>Restauration</h4>
        <p class="hint">Remplace toutes les données de cet appareil par celles d'un fichier exporté.${Sync.active ? ' Avec la synchronisation, le carnet en ligne et tes autres appareils sont aussi remplacés.' : ''}</p>
        <label class="btn btn-ghost">Choisir un fichier
          <input type="file" accept=".json,application/json" hidden id="import-input">
        </label>
      </div>

      <div class="detail-block">
        <h4>Mise à jour</h4>
        <p class="hint">Version installée : <b>${APP_VERSION}</b>. Tes véhicules et entretiens ne sont pas touchés.</p>
        <button class="btn btn-ghost" data-action="update-app">🔄 Mettre à jour l'application</button>
      </div>

      <div class="detail-block">
        <h4>Installer sur le téléphone</h4>
        <p class="hint">Android (Chrome) : menu ⋮ puis « Ajouter à l'écran d'accueil ».<br>iPhone (Safari) : bouton Partager puis « Sur l'écran d'accueil ».</p>
      </div>
    </div>
  `;
  shell({ title: 'Réglages', showBack: false, body });
}

async function exportData() {
  toast('Préparation de la sauvegarde...');
  try {
    const data = await DB.exportAll();
    const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `carnet-garage-sauvegarde-${localDate()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    // Délai long : certains téléphones demandent une confirmation avant de télécharger.
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    writePref('cg-last-export', localDate());
    if (state.view === 'settings') render();
    return true;
  } catch (err) {
    console.error(err);
    toast("L'export a échoué");
    return false;
  }
}

// ---------- Mise à jour de l'application (les données ne sont pas concernées) ----------
async function updateApp() {
  const offline = 'Mise à jour impossible : vérifie la connexion internet';
  if (!navigator.onLine) return toast(offline);
  toast('Recherche de la dernière version…');
  try {
    const registration = await navigator.serviceWorker?.getRegistration();
    await registration?.update();
    // "reload" ignore la copie gardée par le navigateur.
    const responses = await Promise.all(APP_FILES.map((url) => fetch(url, { cache: 'reload' })));
    if (responses.some((r) => !r.ok)) throw new Error('Fichier indisponible');
    try { sessionStorage.setItem('cg-updated', '1'); } catch { /* sans conséquence */ }
    location.reload();
  } catch (err) {
    console.error(err);
    toast(offline);
  }
}

async function importFile(input) {
  const file = input.files[0];
  input.value = '';
  if (!file) return;
  try {
    let data;
    try { data = JSON.parse(await file.text()); } catch { throw new Error('Fichier illisible'); }
    const checked = DB.checkBackup(data);
    const current = [(await DB.getAllVehicles()).length, (await DB.getAllEntretiens()).length];
    const ok = confirm(
      `La sauvegarde contient ${checked.vehicles.length} véhicule(s) et ${checked.entretiens.length} entretien(s).\n` +
      `Elle remplacera les ${current[0]} véhicule(s) et ${current[1]} entretien(s) de cet appareil.${Sync.active ? '\nElle sera aussi appliquée au carnet en ligne et à tes autres appareils.' : ''} Continuer ?`
    );
    if (!ok) return;
    await DB.importAll(data);
    toast('Sauvegarde restaurée');
    goHome();
  } catch (err) {
    console.error(err);
    toast(`Restauration annulée, rien n'a changé. ${err.message || ''}`);
  }
}

// ---------- Visionneuse ----------
function openLightbox(url) {
  const box = document.createElement('div');
  box.className = 'lightbox';
  box.innerHTML = `<button class="close" aria-label="Fermer">×</button><img src="${url}" alt="">`;
  box.addEventListener('click', (e) => { if (e.target === box || e.target.closest('.close')) history.back(); });
  document.body.appendChild(box);
  history.pushState(history.state, '');
}

// ---------- Délégation d'événements globale ----------
document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-action]');
  if (!el || el.disabled) return;
  const idx = Number(el.dataset.idx);

  switch (el.dataset.action) {
    case 'back': return back();
    case 'nav-garage': return goHome();
    case 'nav-settings': return state.view === 'settings' ? undefined : go('settings');
    case 'add-vehicle': return go('vehicle-form');
    case 'edit-vehicle': return go('vehicle-form', { vehicleId: el.dataset.id });
    case 'open-vehicle': return go('vehicle', { vehicleId: el.dataset.id });
    case 'open-report': return go('report', { vehicleId: state.vehicleId });
    case 'print': return window.print();
    case 'save-vehicle': return guardedSave(saveVehicle);
    case 'rm-vehicle-photo':
      vehiclePhotoBlob = null;
      formDirty = true;
      return renderVehiclePhotoPicker();
    case 'delete-vehicle': {
      if (!confirm(`Supprimer ce véhicule et tous ses entretiens${Sync.active ? ', sur tous tes appareils' : ''} ?`)) return;
      await DB.deleteVehicle(el.dataset.id);
      toast('Véhicule supprimé');
      formDirty = false;
      return goHome();
    }
    case 'add-entretien': return go('entretien-form', { vehicleId: el.dataset.vehicle });
    case 'open-entretien': return go('entretien-detail', { entretienId: el.dataset.id, vehicleId: state.vehicleId });
    case 'edit-entretien': return go('entretien-form', { entretienId: el.dataset.id, vehicleId: el.dataset.vehicle });
    case 'save-entretien': return guardedSave(saveEntretien);
    case 'delete-entretien': {
      if (!confirm('Supprimer cet entretien ?')) return;
      // Depuis le formulaire, on remonte aussi la fiche de l'entretien supprimé.
      const steps = state.view === 'entretien-form' ? 2 : 1;
      await DB.deleteEntretien(el.dataset.id);
      toast('Entretien supprimé');
      formDirty = false;
      return back(steps);
    }
    case 'pick-chip': {
      el.parentElement.querySelectorAll('.type-chip').forEach((b) => b.classList.remove('selected'));
      el.classList.add('selected');
      formDirty = true;
      if (el.dataset.mtype) {
        document.getElementById('custom-type-group').hidden = el.dataset.mtype !== 'autre';
        renderChecks();
        updateReuseButton();
      }
      return;
    }
    case 'next-year': {
      const base = document.getElementById('f-date').value || localDate();
      const [y, rest] = [Number(base.slice(0, 4)), base.slice(4)];
      document.getElementById('f-nextdate').value = `${y + Number(el.dataset.years)}${rest === '-02-29' ? '-02-28' : rest}`;
      formDirty = true;
      return;
    }
    case 'next-km': {
      const km = Number(document.getElementById('f-mileage').value) || lastMileage(previousEntretiens);
      if (!km) return toast("Indique d'abord le kilométrage");
      document.getElementById('f-nextkm').value = km + Number(el.dataset.km);
      formDirty = true;
      return;
    }
    case 'add-part':
      entretienParts.push({ name: '', reference: '' });
      formDirty = true;
      return renderPartsList();
    case 'rm-part':
      entretienParts.splice(idx, 1);
      formDirty = true;
      return renderPartsList();
    case 'add-step':
      entretienSteps.push({ text: '', photos: [] });
      formDirty = true;
      return renderSteps();
    case 'rm-step': {
      const step = entretienSteps[idx];
      if ((step.text.trim() || step.photos.length) && !confirm('Supprimer cette étape ?')) return;
      entretienSteps.splice(idx, 1);
      formDirty = true;
      return renderSteps();
    }
    case 'move-step': {
      const to = idx + Number(el.dataset.dir);
      [entretienSteps[idx], entretienSteps[to]] = [entretienSteps[to], entretienSteps[idx]];
      formDirty = true;
      return renderSteps();
    }
    case 'rm-step-photo':
      entretienSteps[idx].photos.splice(Number(el.dataset.photo), 1);
      formDirty = true;
      return renderSteps();
    case 'reuse-previous': return reusePrevious();
    case 'ocr-use':
      el.disabled = true;
      return useOcrLine(idx, el.dataset.field);
    case 'ocr-keep':
      entretienPhotos.push(ocrResult.photo);
      ocrResult.photo = null;
      formDirty = true;
      el.remove();
      return renderEntretienPhotoPicker();
    case 'ocr-close':
      ocrResult = null;
      return renderOcr();
    case 'rm-entretien-photo':
      entretienPhotos.splice(Number(el.dataset.photo), 1);
      formDirty = true;
      return renderEntretienPhotoPicker();
    case 'set-theme':
      writePref('cg-theme', el.dataset.themeId);
      applyTheme();
      return render();
    case 'export-data': return exportData();
    case 'update-app': return updateApp();
    case 'sync-connect': return Sync.connect();
    case 'sync-disconnect': return Sync.disconnect();
    case 'sync-retry': return Sync.retry();
    case 'sync-upload': return Sync.choose('upload');
    case 'sync-merge': return Sync.choose('merge');
    case 'sync-replace': return replaceWithOnline();
    case 'view-photo': return openLightbox(el.src);
  }
});

document.addEventListener('input', (e) => {
  const el = e.target;
  if (el.id === 'f-search') return filterHistory();
  if (el.dataset.part !== undefined) entretienParts[Number(el.dataset.part)][el.dataset.field] = el.value;
  if (el.dataset.step !== undefined) entretienSteps[Number(el.dataset.step)].text = el.value;
  if (el.closest('[data-form]') && el.type !== 'file') formDirty = true;
});

document.addEventListener('change', (e) => {
  const el = e.target;
  if (el.dataset.photoTarget) return queuePhotos(el);
  if (el.dataset.ocr !== undefined) return readLabel(el);
  if (el.id === 'import-input') return importFile(el);
  if (el.dataset.check) {
    if (el.checked) entretienChecks.add(el.dataset.check);
    else entretienChecks.delete(el.dataset.check);
    formDirty = true;
    return;
  }
  if (el.id === 'f-plate') el.value = formatPlate(el.value);
  if (el.id === 'f-filter') return filterHistory();
});

// ---------- Démarrage ----------
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}
// Demande au navigateur de ne pas effacer les données de lui-même.
navigator.storage?.persist?.().catch(() => {});

DB.onChange = () => Sync.request();
Sync.onStatus = refreshSyncBlock;
Sync.onData = refreshAfterSync;
Sync.onChoice = () => { if (state.view !== 'settings') toast('Synchronisation : un choix t’attend dans Réglages'); };
applyTheme();
if (history.state?.view) Object.assign(state, history.state);
else history.replaceState({ ...state }, '');
render();
try {
  if (sessionStorage.getItem('cg-updated')) {
    sessionStorage.removeItem('cg-updated');
    toast(`Application à jour (version ${APP_VERSION})`);
  }
} catch { /* stockage de session indisponible */ }
Sync.init();
