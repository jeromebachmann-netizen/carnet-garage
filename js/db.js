// db.js — couche d'accès à IndexedDB. Tout est local à l'appareil.
// Deux stores : "vehicles" et "entretiens" (chaque entretien référence un vehicleId).

const DB_NAME = 'carnet-garage';
const DB_VERSION = 1;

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
    };
    req.onsuccess = (e) => resolve(e.target.result);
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
      updated = { ...e.target.result, ...patch };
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

// ---------- Contrôle d'un fichier de sauvegarde avant import ----------
const BAD_FILE = "Ce fichier n'est pas une sauvegarde Carnet de Garage";

const isObject = (o) => !!o && typeof o === 'object' && !Array.isArray(o);
const str = (v) => (typeof v === 'string' ? v : v === undefined || v === null ? '' : String(v));
const num = (v) => (v === undefined || v === null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const day = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '');
const list = (v) => (Array.isArray(v) ? v : []);
// Les identifiants sont réinjectés dans le HTML : caractères sûrs uniquement.
const safeId = (v) => {
  if (typeof v !== 'string' || !/^[\w-]{1,64}$/.test(v)) throw new Error(BAD_FILE);
  return v;
};
// Seules les photos intégrées au fichier sont acceptées (jamais une adresse web).
const photoData = (v) => {
  if (!v) return null;
  if (typeof v !== 'string' || !v.startsWith('data:')) throw new Error(BAD_FILE);
  return v;
};
const photoList = (v) => list(v).map(photoData).filter(Boolean);

function checkBackup(data) {
  if (!isObject(data) || !Array.isArray(data.vehicles) || !Array.isArray(data.entretiens)) throw new Error(BAD_FILE);
  if (Number(data.version) > DB_VERSION) throw new Error("Sauvegarde créée par une version plus récente de l'application");

  const vehicles = data.vehicles.map((v) => {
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
      photo: photoData(v.photo),
    };
  });

  const entretiens = data.entretiens.map((e) => {
    if (!isObject(e)) throw new Error(BAD_FILE);
    return {
      id: safeId(e.id),
      vehicleId: safeId(e.vehicleId),
      createdAt: num(e.createdAt) ?? Date.now(),
      type: /^[a-z]+$/.test(e.type) ? e.type : 'autre',
      customType: str(e.customType),
      date: day(e.date),
      mileage: num(e.mileage),
      cost: num(e.cost),
      description: str(e.description),
      nextDate: day(e.nextDate),
      nextKm: num(e.nextKm),
      parts: list(e.parts).filter(isObject).map((p) => ({ name: str(p.name), reference: str(p.reference) })),
      photos: photoList(e.photos),
      steps: list(e.steps).filter(isObject).map((s) => ({ text: str(s.text), photos: photoList(s.photos) })),
    };
  });

  return { vehicles, entretiens };
}

const byDateDesc = (a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || 0) - (a.createdAt || 0);

const DB = {
  uid,
  checkBackup,

  // ---------- Véhicules ----------
  async addVehicle(vehicle) {
    const record = { id: uid(), createdAt: Date.now(), ...vehicle };
    await writeTx(['vehicles'], (t) => t.objectStore('vehicles').add(record));
    return record;
  },

  updateVehicle(id, patch) {
    return patchRecord('vehicles', id, patch, 'Véhicule introuvable');
  },

  // Supprime le véhicule et ses entretiens en une seule fois.
  deleteVehicle(id) {
    return writeTx(['vehicles', 'entretiens'], (t) => {
      t.objectStore('vehicles').delete(id);
      const estore = t.objectStore('entretiens');
      estore.index('vehicleId').getAllKeys(id).onsuccess = (e) => {
        e.target.result.forEach((k) => estore.delete(k));
      };
    });
  },

  async getVehicle(id) {
    const store = await tx('vehicles', 'readonly');
    return reqToPromise(store.get(id));
  },

  async getAllVehicles() {
    const store = await tx('vehicles', 'readonly');
    const all = await reqToPromise(store.getAll());
    return all.sort((a, b) => b.createdAt - a.createdAt);
  },

  // ---------- Entretiens ----------
  async addEntretien(entretien) {
    const record = { id: uid(), createdAt: Date.now(), ...entretien };
    await writeTx(['entretiens'], (t) => t.objectStore('entretiens').add(record));
    return record;
  },

  updateEntretien(id, patch) {
    return patchRecord('entretiens', id, patch, 'Entretien introuvable');
  },

  deleteEntretien(id) {
    return writeTx(['entretiens'], (t) => t.objectStore('entretiens').delete(id));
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

  async getAllEntretiens() {
    const store = await tx('entretiens', 'readonly');
    return reqToPromise(store.getAll());
  },

  // ---------- Export / Import (sauvegarde manuelle) ----------
  async exportAll() {
    const [vehicles, entretiens] = await Promise.all([this.getAllVehicles(), this.getAllEntretiens()]);
    return {
      exportedAt: new Date().toISOString(),
      version: DB_VERSION,
      vehicles: await mapSeries(vehicles, async (v) => ({ ...v, photo: await blobToBase64(v.photo) })),
      entretiens: await mapSeries(entretiens, (e) => convertEntretienPhotos(e, blobToBase64)),
    };
  },

  // Remplace toutes les données. Tout est contrôlé et converti AVANT de toucher
  // à la base, puis effacé et réécrit dans une seule transaction : en cas
  // d'erreur, les données actuelles restent intactes.
  async importAll(data) {
    const checked = checkBackup(data);
    const vehicles = await mapSeries(checked.vehicles, async (v) => ({ ...v, photo: await base64ToBlob(v.photo) }));
    const entretiens = await mapSeries(checked.entretiens, (e) => convertEntretienPhotos(e, base64ToBlob));

    await writeTx(['vehicles', 'entretiens'], (t) => {
      const vstore = t.objectStore('vehicles');
      const estore = t.objectStore('entretiens');
      vstore.clear();
      estore.clear();
      vehicles.forEach((v) => vstore.put(v));
      entretiens.forEach((e) => estore.put(e));
    });
  },
};

window.DB = DB;
