// app.js — logique de l'application (SPA maison, sans framework).

const $app = document.getElementById('app');

const MAINT_TYPES = [
  { id: 'vidange', label: 'Vidange', icon: '🛢️' },
  { id: 'pneus', label: 'Pneus', icon: '🛞' },
  { id: 'freins', label: 'Freins', icon: '🛑' },
  { id: 'revision', label: 'Révision', icon: '⚙️' },
  { id: 'batterie', label: 'Batterie', icon: '🔋' },
  { id: 'distribution', label: 'Distribution', icon: '⛓️' },
  { id: 'ct', label: 'Contrôle technique', icon: '📋' },
  { id: 'autre', label: 'Autre', icon: '🔧' },
];

function maintIcon(typeId) {
  return (MAINT_TYPES.find((t) => t.id === typeId) || MAINT_TYPES[MAINT_TYPES.length - 1]).icon;
}
function maintLabel(typeId, customLabel) {
  if (typeId === 'autre' && customLabel) return customLabel;
  return (MAINT_TYPES.find((t) => t.id === typeId) || {}).label || typeId;
}

// ---------- Petits utilitaires ----------
function esc(str) {
  return String(str ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function fmtDate(iso) {
  if (!iso) return '—';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}
function fmtMoney(n) {
  if (n === undefined || n === null || n === '') return '—';
  return Number(n).toLocaleString('fr-FR', { minimumFractionDigits: 0, maximumFractionDigits: 2 }) + ' €';
}
function fmtKm(n) {
  if (n === undefined || n === null || n === '') return '—';
  return Number(n).toLocaleString('fr-FR') + ' km';
}
function blobUrl(blob) {
  if (!blob) return null;
  return URL.createObjectURL(blob);
}

// Redimensionne/compresse une image avant stockage (garde IndexedDB léger).
function resizeImage(file, maxDim = 1600, quality = 0.82) {
  return new Promise((resolve) => {
    const img = new Image();
    const reader = new FileReader();
    reader.onload = (e) => { img.src = e.target.result; };
    img.onload = () => {
      let { width, height } = img;
      if (width > maxDim || height > maxDim) {
        if (width > height) { height = Math.round((height * maxDim) / width); width = maxDim; }
        else { width = Math.round((width * maxDim) / height); height = maxDim; }
      }
      const canvas = document.createElement('canvas');
      canvas.width = width; canvas.height = height;
      canvas.getContext('2d').drawImage(img, 0, 0, width, height);
      canvas.toBlob((blob) => resolve(blob), 'image/jpeg', quality);
    };
    reader.readAsDataURL(file);
  });
}

function toast(msg) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 2200);
}

// ---------- État / routage ----------
const state = {
  view: 'garage',
  vehicleId: null,
  entretienId: null,
  stack: [],
};

function go(view, params = {}) {
  state.stack.push({ view: state.view, vehicleId: state.vehicleId, entretienId: state.entretienId });
  Object.assign(state, { view, vehicleId: null, entretienId: null, ...params });
  render();
}
function replace(view, params = {}) {
  Object.assign(state, { view, vehicleId: null, entretienId: null, ...params });
  render();
}
function back() {
  const prev = state.stack.pop();
  if (prev) { Object.assign(state, prev); render(); }
  else replace('garage');
}

// ---------- Rendu racine ----------
async function render() {
  window.scrollTo(0, 0);
  switch (state.view) {
    case 'garage': return renderGarage();
    case 'vehicle-form': return renderVehicleForm();
    case 'vehicle': return renderVehicleDetail();
    case 'entretien-form': return renderEntretienForm();
    case 'entretien-detail': return renderEntretienDetail();
    case 'settings': return renderSettings();
    default: return renderGarage();
  }
}

function shell({ title, showBack, right, body, nav }) {
  $app.innerHTML = `
    <div class="topbar">
      ${showBack ? `<button class="back-btn" data-action="back">‹</button>` : ''}
      <h1>${esc(title)}</h1>
      ${right || ''}
    </div>
    ${body}
    ${nav !== false ? bottomNav() : ''}
  `;
}

function bottomNav() {
  const onGarage = state.view === 'garage' || state.view === 'vehicle' || state.view === 'vehicle-form' || state.view === 'entretien-form' || state.view === 'entretien-detail';
  return `
    <div class="bottom-nav">
      <button data-action="nav-garage" class="${onGarage ? 'active' : ''}">
        <span class="ic">🚗</span>Garage
      </button>
      <button data-action="nav-settings" class="${state.view === 'settings' ? 'active' : ''}">
        <span class="ic">⚙️</span>Réglages
      </button>
    </div>
  `;
}

// ---------- Écran Garage ----------
async function renderGarage() {
  const vehicles = await DB.getAllVehicles();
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
    const cards = await Promise.all(vehicles.map(async (v) => {
      const entretiens = await DB.getEntretiensForVehicle(v.id);
      const last = entretiens[0];
      const photoTag = v.photo ? `<img src="${blobUrl(v.photo)}" alt="">` : (v.type === 'moto' ? '🏍️' : '🚗');
      return `
        <button class="vehicle-card type-${v.type}" data-action="open-vehicle" data-id="${v.id}">
          <div class="thumb">${photoTag}</div>
          <div class="info">
            <p class="name">${esc(v.name)}</p>
            <p class="sub">${last ? 'Dernier : ' + esc(maintLabel(last.type, last.customType)) : 'Aucun entretien'}</p>
            <span class="tag">${v.type === 'moto' ? 'Moto' : 'Voiture'}</span>
          </div>
        </button>
      `;
    }));
    body = `
      <div class="screen">
        <p class="eyebrow">${vehicles.length} véhicule${vehicles.length > 1 ? 's' : ''}</p>
        <div class="vehicle-grid">
          ${cards.join('')}
          <button class="add-vehicle-card" data-action="add-vehicle">
            <span class="plus">+</span>
            <span>Ajouter</span>
          </button>
        </div>
      </div>
      <button class="fab" data-action="add-vehicle" aria-label="Ajouter un véhicule">+</button>
    `;
  }
  shell({ title: 'Mon Garage', showBack: false, body });
}

// ---------- Formulaire véhicule ----------
let vehiclePhotoBlob = null;

async function renderVehicleForm() {
  const editing = state.vehicleId ? await DB.getVehicle(state.vehicleId) : null;
  vehiclePhotoBlob = editing ? editing.photo || null : null;

  const body = `
    <div class="screen">
      <div class="form-group">
        <label>Photo du véhicule</label>
        <div class="photo-picker" id="vehicle-photo-picker">
          ${vehiclePhotoBlob ? `
            <div class="pick-thumb"><img src="${blobUrl(vehiclePhotoBlob)}"><button class="rm" data-action="rm-vehicle-photo">×</button></div>
          ` : `
            <label class="add-photo">📷<input type="file" accept="image/*" capture="environment" hidden id="vehicle-photo-input"></label>
          `}
        </div>
      </div>

      <div class="form-group">
        <label>Type</label>
        <div class="type-selector">
          <button type="button" class="type-chip ${(editing?.type || 'voiture') === 'voiture' ? 'selected' : ''}" data-vtype="voiture">🚗 Voiture</button>
          <button type="button" class="type-chip ${editing?.type === 'moto' ? 'selected' : ''}" data-vtype="moto">🏍️ Moto</button>
        </div>
      </div>

      <div class="form-group">
        <label>Nom (ex : T-Roc, Golf GTE...)</label>
        <input type="text" id="f-name" value="${esc(editing?.name || '')}" placeholder="T-Roc">
      </div>

      <div class="form-group">
        <label>Marque</label>
        <input type="text" id="f-brand" value="${esc(editing?.brand || '')}" placeholder="Volkswagen">
      </div>

      <div class="form-group">
        <label>Modèle</label>
        <input type="text" id="f-model" value="${esc(editing?.model || '')}" placeholder="T-Roc 1.5 TSI">
      </div>

      <div class="form-group">
        <label>Immatriculation</label>
        <input type="text" id="f-plate" value="${esc(editing?.plate || '')}" placeholder="AA-123-BB">
      </div>

      <div class="form-group">
        <label>Année</label>
        <input type="number" id="f-year" value="${esc(editing?.year || '')}" placeholder="2019">
      </div>

      <div class="btn-row">
        <button class="btn btn-primary" data-action="save-vehicle">${editing ? 'Enregistrer' : 'Ajouter au garage'}</button>
      </div>
      ${editing ? `<div class="btn-row"><button class="btn btn-danger" data-action="delete-vehicle" data-id="${editing.id}">Supprimer ce véhicule</button></div>` : ''}
    </div>
  `;
  shell({ title: editing ? 'Modifier le véhicule' : 'Nouveau véhicule', showBack: true, body, nav: false });

  document.querySelectorAll('[data-vtype]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-vtype]').forEach((b) => b.classList.remove('selected'));
      btn.classList.add('selected');
    });
  });
  const input = document.getElementById('vehicle-photo-input');
  if (input) input.addEventListener('change', onVehiclePhotoChange);
}

async function onVehiclePhotoChange(e) {
  const file = e.target.files[0];
  if (!file) return;
  vehiclePhotoBlob = await resizeImage(file, 1200, 0.82);
  renderVehiclePhotoPicker();
}
function renderVehiclePhotoPicker() {
  const el = document.getElementById('vehicle-photo-picker');
  el.innerHTML = vehiclePhotoBlob ? `
    <div class="pick-thumb"><img src="${blobUrl(vehiclePhotoBlob)}"><button class="rm" data-action="rm-vehicle-photo">×</button></div>
  ` : `
    <label class="add-photo">📷<input type="file" accept="image/*" capture="environment" hidden id="vehicle-photo-input"></label>
  `;
  const input = document.getElementById('vehicle-photo-input');
  if (input) input.addEventListener('change', onVehiclePhotoChange);
}

async function saveVehicle() {
  const name = document.getElementById('f-name').value.trim();
  if (!name) { toast('Donne un nom à ton véhicule'); return; }
  const type = document.querySelector('[data-vtype].selected')?.dataset.vtype || 'voiture';
  const payload = {
    name,
    type,
    brand: document.getElementById('f-brand').value.trim(),
    model: document.getElementById('f-model').value.trim(),
    plate: document.getElementById('f-plate').value.trim(),
    year: document.getElementById('f-year').value ? Number(document.getElementById('f-year').value) : null,
    photo: vehiclePhotoBlob,
  };
  if (state.vehicleId) {
    await DB.updateVehicle(state.vehicleId, payload);
    toast('Véhicule mis à jour');
    replace('vehicle', { vehicleId: state.vehicleId });
  } else {
    const v = await DB.addVehicle(payload);
    toast('Véhicule ajouté');
    replace('vehicle', { vehicleId: v.id });
  }
}

// ---------- Fiche véhicule ----------
async function renderVehicleDetail() {
  const v = await DB.getVehicle(state.vehicleId);
  if (!v) return replace('garage');
  const entretiens = await DB.getEntretiensForVehicle(v.id);

  const totalCost = entretiens.reduce((s, e) => s + (Number(e.cost) || 0), 0);
  const lastKm = entretiens.reduce((max, e) => (e.mileage && Number(e.mileage) > max ? Number(e.mileage) : max), 0);

  const timelineHtml = entretiens.length === 0 ? `
    <div class="empty-state">
      <div class="big">🧾</div>
      <p>Aucun entretien enregistré.<br>Ajoute ta première facture ou vidange.</p>
    </div>
  ` : `
    <div class="timeline">
      ${entretiens.map((e) => `
        <button class="entry-card type-${v.type}" data-action="open-entretien" data-id="${e.id}">
          <div class="entry-inner">
            <div class="entry-stamp">${maintIcon(e.type)}</div>
            <div class="entry-body">
              <div class="title-row">
                <span class="etype">${esc(maintLabel(e.type, e.customType))}</span>
                <span class="date">${fmtDate(e.date)}</span>
              </div>
              <p class="desc">${esc(e.description || '')}</p>
              <div class="foot-row">
                <span class="cost">${fmtMoney(e.cost)}</span>
                <span>${fmtKm(e.mileage)}</span>
                ${e.photos && e.photos.length ? `<span class="photo-dot" title="${e.photos.length} photo(s)"></span>` : ''}
              </div>
            </div>
          </div>
        </button>
      `).join('')}
    </div>
  `;

  const body = `
    <div class="screen">
      <div class="vehicle-hero">
        <div class="photo">${v.photo ? `<img src="${blobUrl(v.photo)}">` : (v.type === 'moto' ? '🏍️' : '🚗')}</div>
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
        <div class="stat-box"><div class="num">${fmtMoney(totalCost)}</div><div class="label">Dépensé</div></div>
        <div class="stat-box"><div class="num">${lastKm ? lastKm.toLocaleString('fr-FR') : '—'}</div><div class="label">Derniers km</div></div>
      </div>

      <div class="section-heading">
        <h3>Historique</h3>
      </div>
      ${timelineHtml}
    </div>
    <button class="fab" data-action="add-entretien" data-vehicle="${v.id}" aria-label="Ajouter un entretien">+</button>
  `;

  shell({
    title: v.name,
    showBack: true,
    right: `<button class="icon-btn" data-action="edit-vehicle" data-id="${v.id}">✎</button>`,
    body,
  });
}

// ---------- Formulaire entretien ----------
let entretienPhotos = [];
let entretienParts = [];

async function renderEntretienForm() {
  const vehicleId = state.vehicleId;
  const editing = state.entretienId ? await DB.getEntretien(state.entretienId) : null;
  entretienPhotos = editing ? (editing.photos || []).slice() : [];
  entretienParts = editing ? (editing.parts || []).map((p) => ({ ...p })) : [];
  const selectedType = editing?.type || 'vidange';

  const body = `
    <div class="screen">
      <div class="form-group">
        <label>Type d'entretien</label>
        <div class="type-selector" id="type-selector">
          ${MAINT_TYPES.map((t) => `<button type="button" class="type-chip ${t.id === selectedType ? 'selected' : ''}" data-mtype="${t.id}">${t.icon} ${t.label}</button>`).join('')}
        </div>
      </div>

      <div class="form-group" id="custom-type-group" style="${selectedType === 'autre' ? '' : 'display:none'}">
        <label>Préciser</label>
        <input type="text" id="f-customtype" value="${esc(editing?.customType || '')}" placeholder="Ex : Changement d'ampoule">
      </div>

      <div class="form-group">
        <label>Date</label>
        <input type="date" id="f-date" value="${editing?.date || new Date().toISOString().slice(0, 10)}">
      </div>

      <div class="form-group">
        <label>Kilométrage</label>
        <input type="number" id="f-mileage" value="${editing?.mileage ?? ''}" placeholder="87 500">
      </div>

      <div class="form-group">
        <label>Coût</label>
        <input type="number" step="0.01" id="f-cost" value="${editing?.cost ?? ''}" placeholder="120.00">
      </div>

      <div class="form-group">
        <label>Description</label>
        <textarea id="f-desc" placeholder="Ce qui a été fait, garage, remarques...">${esc(editing?.description || '')}</textarea>
      </div>

      <div class="form-group">
        <label>Pièces / références</label>
        <div id="parts-list"></div>
        <button type="button" class="add-part-btn" data-action="add-part">+ Ajouter une pièce / référence</button>
      </div>

      <div class="form-group">
        <label>Photos (factures, tickets, pièces...)</label>
        <div class="photo-picker" id="entretien-photo-picker"></div>
      </div>

      <div class="btn-row">
        <button class="btn btn-primary" data-action="save-entretien" data-vehicle="${vehicleId || editing?.vehicleId}">${editing ? 'Enregistrer' : 'Ajouter'}</button>
      </div>
      ${editing ? `<div class="btn-row"><button class="btn btn-danger" data-action="delete-entretien" data-id="${editing.id}" data-vehicle="${editing.vehicleId}">Supprimer</button></div>` : ''}
    </div>
  `;
  shell({ title: editing ? "Modifier l'entretien" : 'Nouvel entretien', showBack: true, body, nav: false });

  document.querySelectorAll('#type-selector [data-mtype]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#type-selector [data-mtype]').forEach((b) => b.classList.remove('selected'));
      btn.classList.add('selected');
      document.getElementById('custom-type-group').style.display = btn.dataset.mtype === 'autre' ? '' : 'none';
    });
  });

  renderPartsList();
  renderEntretienPhotoPicker();
}

function renderPartsList() {
  const el = document.getElementById('parts-list');
  el.innerHTML = entretienParts.map((p, i) => `
    <div class="part-row" data-idx="${i}">
      <input type="text" placeholder="Nom (ex : Plaquettes)" value="${esc(p.name || '')}" data-field="name">
      <input type="text" placeholder="Référence / lien" value="${esc(p.reference || '')}" data-field="reference">
      <button type="button" class="rm-part" data-action="rm-part" data-idx="${i}">×</button>
    </div>
  `).join('');
  el.querySelectorAll('.part-row input').forEach((input) => {
    input.addEventListener('input', (e) => {
      const idx = Number(e.target.closest('.part-row').dataset.idx);
      entretienParts[idx][e.target.dataset.field] = e.target.value;
    });
  });
}

function renderEntretienPhotoPicker() {
  const el = document.getElementById('entretien-photo-picker');
  el.innerHTML = entretienPhotos.map((blob, i) => `
    <div class="pick-thumb"><img src="${blobUrl(blob)}"><button class="rm" data-action="rm-entretien-photo" data-idx="${i}">×</button></div>
  `).join('') + `
    <label class="add-photo">📷<input type="file" accept="image/*" capture="environment" multiple hidden id="entretien-photo-input"></label>
  `;
  document.getElementById('entretien-photo-input').addEventListener('change', onEntretienPhotoChange);
}

async function onEntretienPhotoChange(e) {
  const files = Array.from(e.target.files || []);
  for (const f of files) {
    entretienPhotos.push(await resizeImage(f, 1600, 0.82));
  }
  renderEntretienPhotoPicker();
}

async function saveEntretien(vehicleId) {
  const type = document.querySelector('#type-selector .selected')?.dataset.mtype || 'autre';
  const payload = {
    vehicleId,
    type,
    customType: type === 'autre' ? document.getElementById('f-customtype').value.trim() : '',
    date: document.getElementById('f-date').value,
    mileage: document.getElementById('f-mileage').value ? Number(document.getElementById('f-mileage').value) : null,
    cost: document.getElementById('f-cost').value ? Number(document.getElementById('f-cost').value) : null,
    description: document.getElementById('f-desc').value.trim(),
    parts: entretienParts.filter((p) => p.name || p.reference),
    photos: entretienPhotos,
  };
  if (!payload.date) { toast('Indique une date'); return; }

  if (state.entretienId) {
    await DB.updateEntretien(state.entretienId, payload);
    toast('Entretien mis à jour');
    replace('entretien-detail', { entretienId: state.entretienId, vehicleId });
  } else {
    const rec = await DB.addEntretien(payload);
    toast('Entretien ajouté');
    replace('entretien-detail', { entretienId: rec.id, vehicleId });
  }
}

// ---------- Fiche entretien ----------
async function renderEntretienDetail() {
  const e = await DB.getEntretien(state.entretienId);
  if (!e) return replace('garage');
  const v = await DB.getVehicle(e.vehicleId);

  const partsHtml = (e.parts && e.parts.length) ? `
    <div class="detail-block">
      <h4>Pièces / références</h4>
      <ul class="parts-list">
        ${e.parts.map((p) => `
          <li>
            <div class="pname">${esc(p.name || 'Pièce')}</div>
            ${p.reference ? (/^https?:\/\//.test(p.reference)
              ? `<a class="pref" href="${esc(p.reference)}" target="_blank" rel="noopener">${esc(p.reference)}</a>`
              : `<span class="pref">${esc(p.reference)}</span>`) : ''}
          </li>
        `).join('')}
      </ul>
    </div>
  ` : '';

  const photosHtml = (e.photos && e.photos.length) ? `
    <div class="detail-block">
      <h4>Photos</h4>
      <div class="photo-strip">
        ${e.photos.map((blob, i) => `<img src="${blobUrl(blob)}" data-action="view-photo" data-idx="${i}">`).join('')}
      </div>
    </div>
  ` : '';

  const body = `
    <div class="screen">
      <div class="detail-block">
        <h4>${esc(maintLabel(e.type, e.customType))}</h4>
        <div class="kv-row"><span class="k">Véhicule</span><span class="v">${esc(v?.name || '—')}</span></div>
        <div class="kv-row"><span class="k">Date</span><span class="v">${fmtDate(e.date)}</span></div>
        <div class="kv-row"><span class="k">Kilométrage</span><span class="v">${fmtKm(e.mileage)}</span></div>
        <div class="kv-row"><span class="k">Coût</span><span class="v">${fmtMoney(e.cost)}</span></div>
      </div>
      ${e.description ? `<div class="detail-block"><h4>Description</h4><p style="margin:0;font-size:14px;line-height:1.5">${esc(e.description)}</p></div>` : ''}
      ${partsHtml}
      ${photosHtml}
      <div class="btn-row">
        <button class="btn btn-ghost" data-action="edit-entretien" data-id="${e.id}" data-vehicle="${e.vehicleId}">Modifier</button>
        <button class="btn btn-danger" data-action="delete-entretien" data-id="${e.id}" data-vehicle="${e.vehicleId}">Supprimer</button>
      </div>
    </div>
  `;
  shell({ title: 'Entretien', showBack: true, body });

  window.__currentEntretienPhotos = e.photos || [];
}

// ---------- Réglages ----------
async function renderSettings() {
  const vehicles = await DB.getAllVehicles();
  const entretiens = await DB.getAllEntretiens();
  const body = `
    <div class="screen">
      <div class="detail-block">
        <h4>À propos de tes données</h4>
        <p style="font-size:13px;color:var(--text-muted);line-height:1.6;margin:0">
          Tout est stocké uniquement sur cet appareil (aucun serveur, aucune synchronisation).
          Pense à exporter régulièrement une sauvegarde, surtout avant de changer de téléphone.
        </p>
      </div>

      <div class="detail-block">
        <div class="settings-row">
          <div><div class="lbl">Véhicules enregistrés</div></div>
          <div class="v" style="font-family:var(--font-mono)">${vehicles.length}</div>
        </div>
        <div class="settings-row">
          <div><div class="lbl">Entretiens enregistrés</div></div>
          <div class="v" style="font-family:var(--font-mono)">${entretiens.length}</div>
        </div>
      </div>

      <div class="detail-block">
        <div class="settings-row">
          <div>
            <div class="lbl">Exporter une sauvegarde</div>
            <div class="desc">Télécharge un fichier .json avec toutes les données et photos</div>
          </div>
        </div>
        <button class="btn btn-primary" style="margin-top:10px" data-action="export-data">Exporter</button>
      </div>

      <div class="detail-block">
        <div class="settings-row">
          <div>
            <div class="lbl">Restaurer une sauvegarde</div>
            <div class="desc">Importe un fichier .json exporté précédemment</div>
          </div>
        </div>
        <label class="btn btn-ghost" style="margin-top:10px;display:flex">
          Choisir un fichier
          <input type="file" accept="application/json" hidden id="import-input">
        </label>
      </div>
    </div>
  `;
  shell({ title: 'Réglages', showBack: false, body });
  document.getElementById('import-input').addEventListener('change', onImportFile);
}

async function exportData() {
  toast('Préparation de la sauvegarde...');
  const data = await DB.exportAll();
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `carnet-garage-sauvegarde-${stamp}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

async function onImportFile(e) {
  const file = e.target.files[0];
  if (!file) return;
  const text = await file.text();
  let data;
  try { data = JSON.parse(text); } catch { toast('Fichier invalide'); return; }
  const ok = confirm('Importer ce fichier ? Les données actuelles seront remplacées.');
  if (!ok) return;
  await DB.importAll(data, { replace: true });
  toast('Sauvegarde restaurée');
  replace('garage');
}

// ---------- Délégation d'événements globale ----------
document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const action = el.dataset.action;

  switch (action) {
    case 'back': return back();
    case 'nav-garage': return replace('garage');
    case 'nav-settings': return replace('settings');
    case 'add-vehicle': return go('vehicle-form');
    case 'edit-vehicle': return go('vehicle-form', { vehicleId: el.dataset.id });
    case 'open-vehicle': return go('vehicle', { vehicleId: el.dataset.id });
    case 'save-vehicle': return saveVehicle();
    case 'rm-vehicle-photo': vehiclePhotoBlob = null; return renderVehiclePhotoPicker();
    case 'delete-vehicle': {
      if (!confirm('Supprimer ce véhicule et tous ses entretiens ?')) return;
      await DB.deleteVehicle(el.dataset.id);
      toast('Véhicule supprimé');
      state.stack = [];
      return replace('garage');
    }
    case 'add-entretien': return go('entretien-form', { vehicleId: el.dataset.vehicle });
    case 'open-entretien': return go('entretien-detail', { entretienId: el.dataset.id, vehicleId: state.vehicleId });
    case 'edit-entretien': return go('entretien-form', { entretienId: el.dataset.id, vehicleId: el.dataset.vehicle });
    case 'save-entretien': return saveEntretien(el.dataset.vehicle);
    case 'delete-entretien': {
      if (!confirm('Supprimer cet entretien ?')) return;
      await DB.deleteEntretien(el.dataset.id);
      toast('Entretien supprimé');
      state.stack = [];
      return replace('vehicle', { vehicleId: el.dataset.vehicle });
    }
    case 'add-part':
      entretienParts.push({ name: '', reference: '' });
      return renderPartsList();
    case 'rm-part':
      entretienParts.splice(Number(el.dataset.idx), 1);
      return renderPartsList();
    case 'rm-entretien-photo':
      entretienPhotos.splice(Number(el.dataset.idx), 1);
      return renderEntretienPhotoPicker();
    case 'export-data': return exportData();
    case 'view-photo': {
      const blob = window.__currentEntretienPhotos[Number(el.dataset.idx)];
      openLightbox(blobUrl(blob));
      return;
    }
  }
});

function openLightbox(url) {
  const box = document.createElement('div');
  box.className = 'lightbox';
  box.innerHTML = `<button class="close" data-close>×</button><img src="${url}">`;
  box.addEventListener('click', (e) => { if (e.target === box || e.target.dataset.close !== undefined) box.remove(); });
  document.body.appendChild(box);
}

// ---------- Démarrage ----------
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

render();
