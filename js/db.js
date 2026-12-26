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
    req.onerror = (e) => reject(e.target.error);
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

const DB = {
  uid,

  // ---------- Véhicules ----------
  async addVehicle(vehicle) {
    const store = await tx('vehicles', 'readwrite');
    const record = { id: uid(), createdAt: Date.now(), ...vehicle };
    await reqToPromise(store.add(record));
    return record;
  },

  async updateVehicle(id, patch) {
    const store = await tx('vehicles', 'readwrite');
    const existing = await reqToPromise(store.get(id));
    if (!existing) throw new Error('Véhicule introuvable');
    const updated = { ...existing, ...patch };
    await reqToPromise(store.put(updated));
    return updated;
  },

  async deleteVehicle(id) {
    const vstore = await tx('vehicles', 'readwrite');
    await reqToPromise(vstore.delete(id));
    // Supprime aussi tous les entretiens liés
    const estore = await tx('entretiens', 'readwrite');
    const idx = estore.index('vehicleId');
    const keys = await reqToPromise(idx.getAllKeys(id));
    for (const k of keys) {
      await reqToPromise(estore.delete(k));
    }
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
    const store = await tx('entretiens', 'readwrite');
    const record = { id: uid(), createdAt: Date.now(), ...entretien };
    await reqToPromise(store.add(record));
    return record;
  },

  async updateEntretien(id, patch) {
    const store = await tx('entretiens', 'readwrite');
    const existing = await reqToPromise(store.get(id));
    if (!existing) throw new Error('Entretien introuvable');
    const updated = { ...existing, ...patch };
    await reqToPromise(store.put(updated));
    return updated;
  },

  async deleteEntretien(id) {
    const store = await tx('entretiens', 'readwrite');
    await reqToPromise(store.delete(id));
  },

  async getEntretien(id) {
    const store = await tx('entretiens', 'readonly');
    return reqToPromise(store.get(id));
  },

  async getEntretiensForVehicle(vehicleId) {
    const store = await tx('entretiens', 'readonly');
    const idx = store.index('vehicleId');
    const all = await reqToPromise(idx.getAll(vehicleId));
    return all.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  },

  async getAllEntretiens() {
    const store = await tx('entretiens', 'readonly');
    return reqToPromise(store.getAll());
  },

  // ---------- Export / Import (sauvegarde manuelle) ----------
  async exportAll() {
    const [vehicles, entretiens] = await Promise.all([this.getAllVehicles(), this.getAllEntretiens()]);
    const blobToBase64 = (blob) =>
      new Promise((resolve) => {
        if (!blob) return resolve(null);
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result);
        reader.readAsDataURL(blob);
      });

    const vehiclesOut = [];
    for (const v of vehicles) {
      vehiclesOut.push({ ...v, photo: await blobToBase64(v.photo) });
    }
    const entretiensOut = [];
    for (const e of entretiens) {
      const photos = e.photos ? await Promise.all(e.photos.map(blobToBase64)) : [];
      entretiensOut.push({ ...e, photos });
    }
    return {
      exportedAt: new Date().toISOString(),
      version: DB_VERSION,
      vehicles: vehiclesOut,
      entretiens: entretiensOut,
    };
  },

  async importAll(data, { replace = false } = {}) {
    const base64ToBlob = async (dataUrl) => {
      if (!dataUrl) return null;
      const res = await fetch(dataUrl);
      return res.blob();
    };

    if (replace) {
      const vstore = await tx('vehicles', 'readwrite');
      await reqToPromise(vstore.clear());
      const estore = await tx('entretiens', 'readwrite');
      await reqToPromise(estore.clear());
    }

    const vstore = await tx('vehicles', 'readwrite');
    for (const v of data.vehicles || []) {
      const photo = await base64ToBlob(v.photo);
      await reqToPromise(vstore.put({ ...v, photo }));
    }

    const estore = await tx('entretiens', 'readwrite');
    for (const e of data.entretiens || []) {
      const photos = e.photos ? await Promise.all(e.photos.map(base64ToBlob)) : [];
      await reqToPromise(estore.put({ ...e, photos }));
    }
  },
};

window.DB = DB;
