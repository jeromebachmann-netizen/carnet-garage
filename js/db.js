// db.js — couche d'accès à IndexedDB. Tout est local à l'appareil.
// Deux stores : "vehicles" et "entretiens" (chaque entretien référence un vehicleId).

const DB_NAME = 'carnet-garage';
const DB_VERSION = 2;      // structure de la base locale
const BACKUP_VERSION = 1;  // format du fichier de sauvegarde

let dbPromise = null;

function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains('vehicles')) {
        const vs = db.createObjectStore('vehicles', { keyPath: 'id' });
        vs.createIndex('createdAt', 'createdAt');
      }
      if (!db.objectStoreNames.contains('entretiens')) {
        const es = db.createObjectStore('entretiens', { keyPath: 'id' });
        es.createIndex('vehicleId', 'vehicleId');
        es.createIndex('date', 'date');
      }
      // Traces des suppressions, pour les propager aux autres appareils.
      if (!db.objectStoreNames.contains('tombstones')) db.createObjectStore('tombstones', { keyPath: 'key' });
    };
    req.onsuccess = (e) => {
      const db = e.target.result;
      db.onversionchange = () => { db.close(); dbPromise = null; };
      resolve(db);
    };
    req.onblocked = () => window.toast?.("Ferme les autres fenêtres de l'application, puis recharge");
    req.onerror = (e) => { dbPromise = null; reject(e.target.error); };
  });
  return dbPromise;
}

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
}

function tx(storeName, mode) {
  return openDB().then((db) => db.transaction(storeName, mode).objectStore(storeName));
}

function reqToPromise(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

// Écriture tout-ou-rien : la promesse n'est tenue que lorsque la transaction est
// validée. "work" doit enchaîner ses requêtes sans aucun await extérieur, sinon
// IndexedDB referme la transaction.
function writeTx(storeNames, work) {
  return openDB().then((db) => new Promise((resolve, reject) => {
    const t = db.transaction(storeNames, 'readwrite');
    t.oncomplete = () => resolve();
    t.onabort = () => reject(t.error || new Error('Écriture annulée'));
    try {
      work(t);
    } catch (err) {
      t.abort();
      reject(err);
    }
  }));
}

async function patchRecord(storeName, id, patch, missingMessage) {
  let updated = null;
  await writeTx([storeName], (t) => {
    const store = t.objectStore(storeName);
    store.get(id).onsuccess = (e) => {
      if (!e.target.result) { t.abort(); return; }
      const old = e.target.result;
      updated = { ...old, ...patch, updatedAt: Math.max(Date.now(), (old.updatedAt || 0) + 1) };
      store.put(updated);
    };
  }).catch((err) => { throw updated ? err : new Error(missingMessage); });
  return updated;
}

// ---------- Photos <-> texte (pour la sauvegarde) ----------
function blobToBase64(blob) {
  if (!blob) return Promise.resolve(null);
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Une photo est illisible'));
    reader.readAsDataURL(blob);
  });
}

async function base64ToBlob(dataUrl) {
  if (!dataUrl) return null;
  const res = await fetch(dataUrl);
  return res.blob();
}

async function mapSeries(list, fn) {
  const out = [];
  for (const item of list) out.push(await fn(item));
  return out;
}

// Convertit les photos d'un entretien (factures + étapes du mode opératoire).
async function convertEntretienPhotos(e, convert) {
  const out = { ...e, photos: await mapSeries(e.photos || [], convert) };
  if (e.steps) {
    out.steps = await mapSeries(e.steps, async (s) => ({ text: s.text || '', photos: await mapSeries(s.photos || [], convert) }));
  }
  return out;
}

// ---------- Contrôle des données venant de l'extérieur (fichier ou carnet en ligne) ----------
const BAD_FILE = "Ce fichier n'est pas une sauvegarde Carnet de Garage";

const isObject = (o) => !!o && typeof o === 'object' && !Array.isArray(o);
const str = (v) => (typeof v === 'string' ? v : v === undefined || v === null ? '' : String(v));
const num = (v) => (v === undefined || v === null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const day = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '');
const list = (v) => (Array.isArray(v) ? v : []);
// Les identifiants sont réinjectés dans le HTML : caractères sûrs uniquement.
const safeId = (v) => {
  if (typeof v !== 'string' || !/^[\w-]{1,64}$/.test(v)) throw new Error(BAD_FILE);
  return v;
};
// Seules les photos intégrées au fichier sont acceptées (jamais une adresse web).
const photoData = (v) => {
  if (!v) return null;
  if (typeof v !== 'string' || !/^data:image\/(jpeg|png|webp);base64,/.test(v.slice(0, 40))) throw new Error(BAD_FILE);
  return v;
};

// Ne garde que les champs connus. "photo" contrôle la représentation d'une photo.
function cleanVehicle(v, photo) {
  if (!isObject(v)) throw new Error(BAD_FILE);
  return {
    id: safeId(v.id),
    createdAt: num(v.createdAt) ?? Date.now(),
    name: str(v.name),
    type: v.type === 'moto' ? 'moto' : 'voiture',
    brand: str(v.brand),
    model: str(v.model),
    plate: str(v.plate),
    year: num(v.year),
    photo: photo(v.photo),
  };
}

function cleanEntretien(e, photo) {
  if (!isObject(e)) throw new Error(BAD_FILE);
  const photos = (v) => list(v).map(photo).filter(Boolean);
  return {
    id: safeId(e.id),
    vehicleId: safeId(e.vehicleId),
    createdAt: num(e.createdAt) ?? Date.now(),
    type: typeof e.type === 'string' && /^[a-z]+$/.test(e.type) ? e.type : 'autre',
    customType: str(e.customType),
    date: day(e.date),
    mileage: num(e.mileage),
    cost: num(e.cost),
    description: str(e.description),
    nextDate: day(e.nextDate),
    nextKm: num(e.nextKm),
    checks: [...new Set(list(e.checks).filter((c) => typeof c === 'string' && /^[a-z-]{1,40}$/.test(c)))].slice(0, 100),
    parts: list(e.parts).filter(isObject).map((p) => ({ name: str(p.name), reference: str(p.reference) })),
    photos: photos(e.photos),
    steps: list(e.steps).filter(isObject).map((s) => ({ text: str(s.text), photos: photos(s.photos) })),
  };
}

function checkBackup(data) {
  if (!isObject(data) || !Array.isArray(data.vehicles) || !Array.isArray(data.entretiens)) throw new Error(BAD_FILE);
  if (Number(data.version) > BACKUP_VERSION) throw new Error("Sauvegarde créée par une version plus récente de l'application");
  return {
    vehicles: data.vehicles.map((v) => cleanVehicle(v, photoData)),
    entretiens: data.entretiens.map((e) => cleanEntretien(e, photoData)),
  };
}

const byDateDesc = (a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || 0) - (a.createdAt || 0);

// ---------- Suppressions à propager ----------
const tombKey = (kind, id) => `${kind}:${id}`;
function bury(t, kind, id, at) {
  t.objectStore('tombstones').put({ key: tombKey(kind, id), kind, id, at });
}

// Supprime une fiche et garde sa trace. La trace est toujours postérieure à la
// version supprimée, même si l'horloge d'un autre appareil avance.
function removeAndBury(t, kind, id) {
  const store = t.objectStore(kind);
  store.get(id).onsuccess = (e) => {
    const r = e.target.result;
    store.delete(id);
    bury(t, kind, id, Math.max(Date.now(), ((r && (r.updatedAt || r.createdAt)) || 0) + 1));
  };
}

// Prévient la synchronisation après une modification faite sur cet appareil.
function changed(value) {
  DB.onChange?.();
  return value;
}

async function getAll(storeName) {
  const store = await tx(storeName, 'readonly');
  return reqToPromise(store.getAll());
}

const DB = {
  uid,
  checkBackup,
  cleanVehicle,
  cleanEntretien,
  onChange: null,

  // ---------- Véhicules ----------
  async addVehicle(vehicle) {
    const record = { id: uid(), createdAt: Date.now(), updatedAt: Date.now(), ...vehicle };
    await writeTx(['vehicles'], (t) => t.objectStore('vehicles').add(record));
    return changed(record);
  },

  updateVehicle(id, patch) {
    return patchRecord('vehicles', id, patch, 'Véhicule introuvable').then(changed);
  },

  // Supprime le véhicule et ses entretiens en une seule fois.
  deleteVehicle(id) {
    return writeTx(['vehicles', 'entretiens', 'tombstones'], (t) => {
      removeAndBury(t, 'vehicles', id);
      t.objectStore('entretiens').index('vehicleId').getAllKeys(id).onsuccess = (e) => {
        e.target.result.forEach((k) => removeAndBury(t, 'entretiens', k));
      };
    }).then(changed);
  },

  async getVehicle(id) {
    const store = await tx('vehicles', 'readonly');
    return reqToPromise(store.get(id));
  },

  async getAllVehicles() {
    const all = await getAll('vehicles');
    return all.sort((a, b) => b.createdAt - a.createdAt);
  },

  // ---------- Entretiens ----------
  async addEntretien(entretien) {
    const record = { id: uid(), createdAt: Date.now(), updatedAt: Date.now(), ...entretien };
    await writeTx(['entretiens'], (t) => t.objectStore('entretiens').add(record));
    return changed(record);
  },

  updateEntretien(id, patch) {
    return patchRecord('entretiens', id, patch, 'Entretien introuvable').then(changed);
  },

  deleteEntretien(id) {
    return writeTx(['entretiens', 'tombstones'], (t) => removeAndBury(t, 'entretiens', id)).then(changed);
  },

  async getEntretien(id) {
    const store = await tx('entretiens', 'readonly');
    return reqToPromise(store.get(id));
  },

  async getEntretiensForVehicle(vehicleId) {
    const store = await tx('entretiens', 'readonly');
    const all = await reqToPromise(store.index('vehicleId').getAll(vehicleId));
    return all.sort(byDateDesc);
  },

  getAllEntretiens() {
    return getAll('entretiens');
  },

  // ---------- Accès réservé à la synchronisation (kind = "vehicles" ou "entretiens") ----------
  getRecords: getAll,

  getTombstones() {
    return getAll('tombstones');
  },

  clearTombstones() {
    return writeTx(['tombstones'], (t) => t.objectStore('tombstones').clear());
  },

  // Efface la trace, sauf si une suppression plus récente l'a remplacée entre-temps.
  removeTombstone(kind, id, at) {
    return writeTx(['tombstones'], (t) => {
      const store = t.objectStore('tombstones');
      store.get(tombKey(kind, id)).onsuccess = (e) => {
        if (e.target.result && e.target.result.at <= at) store.delete(tombKey(kind, id));
      };
    });
  },

  // Enregistre une version reçue, sauf si l'appareil a plus récent (modification ou suppression).
  async putRemote(kind, record) {
    let written = false;
    await writeTx([kind, 'tombstones'], (t) => {
      const tombs = t.objectStore('tombstones');
      const store = t.objectStore(kind);
      tombs.get(tombKey(kind, record.id)).onsuccess = (ev) => {
        const tomb = ev.target.result;
        if (tomb && tomb.at >= record.updatedAt) return;
        store.get(record.id).onsuccess = (e) => {
          const current = e.target.result;
          if (current && (current.updatedAt || current.createdAt || 0) >= record.updatedAt) return;
          store.put(record);
          if (tomb) tombs.delete(tomb.key);
          written = true;
        };
      };
    });
    return written;
  },

  // Applique une suppression venue d'un autre appareil.
  async deleteRemote(kind, id, at) {
    let deleted = false;
    await writeTx(['vehicles', 'entretiens', 'tombstones'], (t) => {
      const store = t.objectStore(kind);
      store.get(id).onsuccess = (e) => {
        const current = e.target.result;
        if (!current || (current.updatedAt || current.createdAt || 0) > at) return;
        store.delete(id);
        deleted = true;
        if (kind !== 'vehicles') return;
        // Entretiens saisis ici pour un véhicule supprimé ailleurs : supprimés aussi.
        const estore = t.objectStore('entretiens');
        // La trace porte la date de la suppression : une restauration plus récente l'emporte.
        estore.index('vehicleId').getAll(id).onsuccess = (ev) => {
          ev.target.result.forEach((r) => {
            estore.delete(r.id);
            bury(t, 'entretiens', r.id, Math.max(at, r.updatedAt || r.createdAt || 0));
          });
        };
      };
    });
    return deleted;
  },

  // Remplace le contenu de l'appareil par celui du carnet en ligne.
  replaceAll(vehicles, entretiens) {
    return writeTx(['vehicles', 'entretiens', 'tombstones'], (t) => {
      const vstore = t.objectStore('vehicles');
      const estore = t.objectStore('entretiens');
      vstore.clear();
      estore.clear();
      t.objectStore('tombstones').clear();
      vehicles.forEach((v) => vstore.put(v));
      entretiens.forEach((e) => estore.put(e));
    });
  },

  // ---------- Export / Import (sauvegarde manuelle) ----------
  async exportAll() {
    const [vehicles, entretiens] = await Promise.all([this.getAllVehicles(), this.getAllEntretiens()]);
    return {
      exportedAt: new Date().toISOString(),
      version: BACKUP_VERSION,
      vehicles: await mapSeries(vehicles, async (v) => ({ ...v, photo: await blobToBase64(v.photo) })),
      entretiens: await mapSeries(entretiens, (e) => convertEntretienPhotos(e, blobToBase64)),
    };
  },

  // Remplace toutes les données. Tout est contrôlé et converti AVANT de toucher
  // à la base, puis effacé et réécrit dans une seule transaction : en cas
  // d'erreur, les données actuelles restent intactes.
  async importAll(data) {
    const checked = checkBackup(data);
    const now = Date.now();
    const vehicles = await mapSeries(checked.vehicles, async (v) => ({ ...v, updatedAt: now, photo: await base64ToBlob(v.photo) }));
    const entretiens = await mapSeries(checked.entretiens, async (e) => ({ ...(await convertEntretienPhotos(e, base64ToBlob)), updatedAt: now }));

    await writeTx(['vehicles', 'entretiens', 'tombstones'], (t) => {
      const tombs = t.objectStore('tombstones');
      // Ce qui n'est pas dans la sauvegarde est supprimé ; le reste redevient actif.
      [['vehicles', vehicles], ['entretiens', entretiens]].forEach(([kind, records]) => {
        const store = t.objectStore(kind);
        const kept = new Set(records.map((r) => r.id));
        store.getAll().onsuccess = (e) => {
          e.target.result.filter((r) => !kept.has(r.id))
            .forEach((r) => bury(t, kind, r.id, Math.max(now, (r.updatedAt || r.createdAt || 0) + 1)));
          store.clear();
          records.forEach((r) => { store.put(r); tombs.delete(tombKey(kind, r.id)); });
        };
      });
    });
    changed();
  },
};

window.DB = DB;
