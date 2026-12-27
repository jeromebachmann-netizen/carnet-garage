// sync.js — synchronisation facultative avec Firestore.
// La base de l'appareil (IndexedDB) reste utilisée seule ; ce module la
// rapproche du carnet en ligne. Pour chaque fiche, la modification la plus
// récente l'emporte. Sans connexion, rien n'est perdu : tout est comparé de
// nouveau à la synchronisation suivante.
(() => {
  const KINDS = ['vehicles', 'entretiens'];
  const MAX_PHOTO_BYTES = 1000000; // un document Firestore est limité à 1 Mio
  const TIMEOUT = 60000;

  const stamp = (r) => r.updatedAt || r.createdAt || 0;
  const byId = (records) => new Map(records.map((r) => [r.id, r]));

  async function hashOf(bytes) {
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  }
  const bytesOf = async (blob) => new Uint8Array(await blob.arrayBuffer());

  // Réduit une photo trop lourde pour un document.
  async function fitPhoto(blob) {
    let out = blob;
    for (const [size, quality] of [[1600, 0.8], [1280, 0.7], [960, 0.6]]) {
      if (out.size <= MAX_PHOTO_BYTES) return out;
      out = await resizeImage(blob, size, quality);
    }
    if (out.size > MAX_PHOTO_BYTES) throw new Error('Photo trop lourde pour la synchronisation');
    return out;
  }

  // Applique une transformation à toutes les photos d'une fiche.
  async function mapPhotos(kind, record, fn) {
    const each = async (items) => {
      const out = [];
      for (const item of items || []) out.push(await fn(item));
      return out;
    };
    if (kind === 'vehicles') return { ...record, photo: record.photo ? await fn(record.photo) : null };
    const steps = [];
    for (const step of record.steps || []) steps.push({ ...step, photos: await each(step.photos) });
    return { ...record, photos: await each(record.photos), steps };
  }

  // Fiche locale -> document en ligne. Les photos partent AVANT la fiche.
  async function toDoc(kind, record, cloud, known) {
    const photos = [];
    const body = await mapPhotos(kind, record, async (blob) => {
      const bytes = await bytesOf(await fitPhoto(blob));
      const hash = await hashOf(bytes);
      if (!known.has(hash)) {
        await cloud.putPhoto(hash, bytes);
        known.add(hash);
      }
      photos.push(hash);
      return hash;
    });
    return { updatedAt: stamp(record), deleted: false, json: JSON.stringify(body), photos };
  }

  const photoRef = (v) => {
    if (!v) return null;
    if (typeof v !== 'string' || !/^[0-9a-f]{64}$/.test(v)) throw new Error('Fiche en ligne invalide');
    return v;
  };

  // Document en ligne -> fiche locale, contrôlée comme un fichier importé.
  async function fromDoc(kind, doc, cloud, local) {
    const clean = kind === 'vehicles' ? DB.cleanVehicle : DB.cleanEntretien;
    const record = clean(JSON.parse(doc.json), photoRef);
    if (record.id !== doc.id) throw new Error('Fiche en ligne invalide');

    const cache = new Map(); // photos déjà présentes sur l'appareil
    if (local) {
      await mapPhotos(kind, local, async (blob) => {
        cache.set(await hashOf(await bytesOf(blob)), blob);
        return blob;
      });
    }
    const full = await mapPhotos(kind, record, async (hash) => {
      if (cache.has(hash)) return cache.get(hash);
      const bytes = await cloud.getPhoto(hash);
      if (!bytes) throw new Error('Photo pas encore disponible en ligne');
      const blob = new Blob([bytes], { type: 'image/jpeg' });
      cache.set(hash, blob);
      return blob;
    });
    return { ...full, updatedAt: Number(doc.updatedAt) || 0 };
  }

  async function listAll(cloud) {
    const remote = {};
    for (const kind of KINDS) remote[kind] = byId(await cloud.list(kind));
    return remote;
  }

  const referenced = (remote) =>
    new Set(KINDS.flatMap((kind) => [...remote[kind].values()].flatMap((d) => (d.deleted ? [] : d.photos || []))));

  // Rapproche l'appareil et le carnet en ligne. Une fiche en échec n'arrête pas les autres.
  async function reconcile(cloud, valid = () => true) {
    const remote = await listAll(cloud);
    const known = referenced(remote);
    const errors = [];
    const dropped = new Set(); // photos qu'une fiche a cessé d'utiliser
    let changed = false;
    let stale = false;         // le carnet en ligne a changé pendant l'envoi

    // Renvoie false si une version plus récente est arrivée en ligne entre-temps.
    async function push(kind, id, doc) {
      const old = remote[kind].get(id);
      if ((await cloud.put(kind, id, doc)) === false) { stale = true; return false; }
      remote[kind].set(id, { id, ...doc });
      for (const hash of (old && !old.deleted && old.photos) || []) dropped.add(hash);
      return true;
    }

    // Les véhicules d'abord : un entretien n'apparaît jamais avant son véhicule.
    for (const kind of KINDS) {
      const locals = byId(await DB.getRecords(kind));
      const tombs = byId((await DB.getTombstones()).filter((t) => t.kind === kind));
      const ids = new Set([...locals.keys(), ...remote[kind].keys(), ...tombs.keys()]);

      for (const id of ids) {
        if (!valid()) return { changed, stale: false, errors }; // déconnecté entre-temps
        const local = locals.get(id);
        const doc = remote[kind].get(id);
        const tomb = tombs.get(id);
        try {
          const pull = async () => {
            if (await DB.putRemote(kind, await fromDoc(kind, doc, cloud, local))) changed = true;
          };
          if (local) {
            if (!doc || stamp(local) > doc.updatedAt) await push(kind, id, await toDoc(kind, local, cloud, known));
            else if (doc.deleted) { if (await DB.deleteRemote(kind, id, doc.updatedAt)) changed = true; }
            else if (doc.updatedAt > stamp(local)) await pull();
            continue;
          }
          if (tomb && (!doc || tomb.at >= doc.updatedAt)) {
            const already = doc && doc.deleted && doc.updatedAt === tomb.at;
            if (!already && !(await push(kind, id, { updatedAt: tomb.at, deleted: true }))) continue;
          } else if (doc && !doc.deleted) {
            await pull();
          }
          if (tomb) await DB.removeTombstone(kind, id, tomb.at);
        } catch (err) {
          console.error(err);
          errors.push(err);
        }
      }
    }
    // Photos devenues inutiles : vérifiées sur une liste fraîche avant effacement.
    if (dropped.size && valid()) {
      try {
        const used = referenced(await listAll(cloud));
        for (const hash of dropped) if (!used.has(hash)) await cloud.deletePhoto(hash);
      } catch (err) {
        console.error(err); // sans gravité : la photo reste en ligne
      }
    }
    return { changed, stale, errors };
  }

  // Remplace le contenu de l'appareil. Tout est téléchargé AVANT de toucher à la base.
  async function replaceFromCloud(cloud) {
    const remote = await listAll(cloud);
    const out = {};
    for (const kind of KINDS) {
      const locals = byId(await DB.getRecords(kind));
      out[kind] = [];
      for (const doc of remote[kind].values()) {
        if (!doc.deleted) out[kind].push(await fromDoc(kind, doc, cloud, locals.get(doc.id)));
      }
    }
    await DB.replaceAll(out.vehicles, out.entretiens);
  }

  // ---------- Accès Firestore ----------
  const SDK = 'https://www.gstatic.com/firebasejs/10.12.2/';
  // Même projet que l'application "Notes de frais". Ces valeurs ne sont pas
  // secrètes : la protection repose sur la connexion Google et les règles.
  const CONFIG = {
    apiKey: 'AIzaSyBYhdoWfnVFwXvc2uXSH_9U1vD75_L-k4o',
    authDomain: 'notes-frais-fac8e.firebaseapp.com',
    projectId: 'notes-frais-fac8e',
    appId: '1:288469568165:web:ae2c1a6f19ebec8408db4c',
  };

  function withTimeout(promise) {
    let timer;
    const limit = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Délai dépassé')), TIMEOUT); });
    return Promise.race([promise, limit]).finally(() => clearTimeout(timer));
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = src;
      script.onload = resolve;
      script.onerror = () => { script.remove(); reject(new Error('Module de synchronisation indisponible')); };
      document.head.appendChild(script);
    });
  }

  async function loadFirebase() {
    for (const name of ['app', 'auth', 'firestore']) {
      if (name === 'app' ? !window.firebase : !window.firebase[name]) await loadScript(`${SDK}firebase-${name}-compat.js`);
    }
    // Nom propre : la connexion reste distincte de celle des autres applications du site.
    const app = window.firebase.apps.find((a) => a.name === 'carnet') || window.firebase.initializeApp(CONFIG, 'carnet');
    return { auth: app.auth(), db: app.firestore() };
  }

  function firestoreCloud(db, userId) {
    const base = db.collection('users').doc(userId);
    const col = (kind) => base.collection('garage_' + kind);
    const photo = (hash) => base.collection('garage_photos').doc(hash);
    const server = { source: 'server' }; // jamais une copie locale incomplète
    return {
      list: (kind) => withTimeout(col(kind).get(server)).then((s) => s.docs.map((d) => ({ ...d.data(), id: d.id }))),
      // Transaction : n'écrase jamais une version plus récente, et n'est pas
      // mise en file d'attente quand le réseau manque.
      put: (kind, id, doc) => withTimeout(db.runTransaction(async (t) => {
        const ref = col(kind).doc(id);
        const current = await t.get(ref);
        if (current.exists && Number(current.data().updatedAt) > doc.updatedAt) return false;
        t.set(ref, doc);
        return true;
      })),
      getPhoto: (hash) => withTimeout(photo(hash).get(server)).then((d) => (d.exists ? d.data().data.toUint8Array() : null)),
      putPhoto: (hash, bytes) => withTimeout(photo(hash).set({ data: window.firebase.firestore.Blob.fromUint8Array(bytes) })),
      deletePhoto: (hash) => withTimeout(photo(hash).delete()),
      watch(callback) {
        const stops = KINDS.map((kind) => col(kind).onSnapshot(
          (s) => { if (!s.metadata.fromCache && !s.metadata.hasPendingWrites) callback(); },
          (err) => console.error(err)
        ));
        return () => stops.forEach((stop) => stop());
      },
    };
  }

  // ---------- Pilotage ----------
  const USER_PREF = 'cg-sync-uid'; // compte avec lequel cet appareil est déjà synchronisé

  // status : loading, unavailable, signedout, preparing, choice, syncing, ok, error
  const state = { status: 'loading', email: '', detail: '', lastSync: null, choice: null };
  let auth = null;
  let cloud = null;
  let user = null;
  let stopWatch = null;
  let ready = false;   // première connexion réglée
  let running = false;
  let again = false;
  let timer = null;

  function set(patch) {
    Object.assign(state, patch);
    Sync.onStatus?.();
  }

  function explain(err) {
    if (!navigator.onLine || err?.code === 'unavailable') return 'Hors ligne : la synchronisation reprendra avec le réseau.';
    if (err?.code === 'permission-denied') return "Accès refusé par le service en ligne.";
    if (err?.code === 'resource-exhausted') return 'Quota gratuit du jour atteint, reprise demain.';
    return err?.message || 'Erreur de synchronisation';
  }

  async function run() {
    if (!ready || !cloud) return;
    if (running) { again = true; return; }
    running = true;
    const current = cloud;
    try {
      do {
        again = false;
        set({ status: 'syncing', detail: '' });
        const { changed, stale, errors } = await reconcile(current, () => current === cloud);
        if (current !== cloud) return; // déconnecté entre-temps
        if (stale) again = true;
        if (changed) Sync.onData?.();
        if (errors.length) set({ status: 'error', detail: explain(errors[0]) });
        else set({ status: 'ok', detail: '', lastSync: new Date() });
      } while (again);
    } catch (err) {
      console.error(err);
      if (current === cloud) set({ status: 'error', detail: explain(err) });
    } finally {
      running = false;
      if (again && current !== cloud) { again = false; request(0); } // autre connexion en attente
    }
  }

  function request(delay = 1500) {
    if (!ready) return;
    clearTimeout(timer);
    timer = setTimeout(run, delay);
  }

  function start() {
    ready = true;
    writePref(USER_PREF, user.uid);
    state.choice = null;
    stopWatch?.();
    stopWatch = cloud.watch?.(() => request(500)) || null;
    request(0);
  }

  // Première connexion de cet appareil : ne rien mélanger sans demander.
  async function firstConnection() {
    set({ status: 'preparing', detail: '' });
    const remote = await listAll(cloud);
    const locals = {};
    for (const kind of KINDS) locals[kind] = await DB.getRecords(kind);
    const alive = (kind) => [...remote[kind].values()].filter((d) => !d.deleted);
    const remoteCount = KINDS.reduce((n, kind) => n + alive(kind).length, 0);
    // Fiches absentes en ligne, supprimées, ou différentes.
    const onlyHere = (kind) => locals[kind].filter((r) => {
      const doc = remote[kind].get(r.id);
      return !doc || doc.deleted || doc.updatedAt !== stamp(r);
    }).length;
    const localOnly = onlyHere('vehicles') + onlyHere('entretiens');
    const choice = {
      type: remoteCount ? 'both' : 'upload',
      remoteVehicles: alive('vehicles').length,
      remoteEntretiens: alive('entretiens').length,
      vehicles: onlyHere('vehicles'),
      entretiens: onlyHere('entretiens'),
    };
    if (!localOnly) { await DB.clearTombstones(); start(); return; }
    set({ status: 'choice', choice });
    Sync.onChoice?.();
  }

  async function onUser(next) {
    stopWatch?.();
    stopWatch = null;
    ready = false;
    user = next;
    cloud = null;
    if (!user) { set({ status: 'signedout', email: '', choice: null, detail: '' }); return; }
    cloud = Sync.makeCloud(user.uid);
    state.email = user.email || '';
    try {
      if (readPref(USER_PREF) === user.uid) start();
      else await firstConnection();
    } catch (err) {
      console.error(err);
      set({ status: 'error', detail: explain(err) });
    }
  }

  let initializing = null;
  function init() {
    if (auth || initializing) return initializing;
    set({ status: 'loading' });
    initializing = loadFirebase().then((fb) => {
      auth = fb.auth;
      Sync.makeCloud = (userId) => firestoreCloud(fb.db, userId);
      auth.onAuthStateChanged(onUser);
    }).catch((err) => {
      console.error(err);
      set({ status: 'unavailable' });
    }).finally(() => { initializing = null; });
    return initializing;
  }

  const Sync = {
    state,
    init,
    onStatus: null, // l'affichage de l'état a changé
    onData: null,   // des données reçues ont modifié l'appareil
    onChoice: null, // un choix de première connexion attend
    makeCloud: null,
    reconcile,
    replaceFromCloud,

    get active() { return ready; },

    // Appelée directement depuis le clic, sinon le navigateur bloque la fenêtre Google.
    connect() {
      if (!auth) return Promise.resolve();
      return auth.signInWithPopup(new window.firebase.auth.GoogleAuthProvider()).catch((err) => {
        if (['auth/popup-closed-by-user', 'auth/cancelled-popup-request'].includes(err.code)) return;
        console.error(err);
        toast(`Connexion impossible (${err.code || 'erreur'})`);
      });
    },

    disconnect() {
      return auth ? auth.signOut() : onUser(null);
    },

    // mode : "upload" (premier envoi), "merge" (réunir) ou "replace" (garder le carnet en ligne)
    async choose(mode) {
      if (!cloud) return;
      const previous = state.choice;
      set({ status: 'preparing', choice: null });
      try {
        if (mode === 'replace') await replaceFromCloud(cloud);
        else await DB.clearTombstones(); // une première connexion n'efface jamais rien en ligne
        start();
        if (mode === 'replace') Sync.onData?.();
      } catch (err) {
        console.error(err);
        set({ status: 'choice', choice: previous, detail: explain(err) });
      }
    },

    retry() {
      if (!auth) return init();
      if (ready) return run();
      return user ? onUser(user) : undefined;
    },

    request,

    // Utilisé par les essais : branche un faux service en ligne.
    useCloud(fakeCloudFactory, fakeUser) {
      auth = { signOut: () => onUser(null) };
      Sync.makeCloud = fakeCloudFactory;
      return onUser(fakeUser);
    },
  };

  window.addEventListener('online', () => Sync.retry());
  document.addEventListener('visibilitychange', () => { if (!document.hidden) request(500); });

  window.Sync = Sync;
})();
