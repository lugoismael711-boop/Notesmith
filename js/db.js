// Storage: notes and photos live in IndexedDB on the device.
// Notes hold only photo ids; the photos themselves are Blobs in the `media` store.

const DB_NAME = 'notesmith';
let dbp = null;

function open() {
  if (!dbp) {
    dbp = new Promise((res, rej) => {
      const r = indexedDB.open(DB_NAME, 2);
      r.onupgradeneeded = () => {
        const db = r.result;
        if (!db.objectStoreNames.contains('notes')) db.createObjectStore('notes', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('media')) db.createObjectStore('media', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('sync')) db.createObjectStore('sync', { keyPath: 'key' });   // what was last synced, per file
      };
      r.onsuccess = () => { r.result.onversionchange = () => r.result.close(); res(r.result); };   // a newer version, in another window: let it upgrade
      r.onerror = () => rej(r.error);
    });
  }
  return dbp;
}

async function tx(store, mode, fn) {
  const db = await open();
  return new Promise((res, rej) => {
    const t = db.transaction(store, mode);
    const req = fn(t.objectStore(store));
    t.oncomplete = () => res(req && req.result);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error);
  });
}

export const notes = {
  all: () => tx('notes', 'readonly', (s) => s.getAll()),
  put: (note) => tx('notes', 'readwrite', (s) => s.put(note)),
  delete: (id) => tx('notes', 'readwrite', (s) => s.delete(id)),
};

/** Syncing: for each file in OneDrive, its version (eTag) and what it held when last synced. */
export const syncStore = {
  all: () => tx('sync', 'readonly', (s) => s.getAll()),
  put: (rec) => tx('sync', 'readwrite', (s) => s.put(rec)),
  delete: (key) => tx('sync', 'readwrite', (s) => s.delete(key)),
  clear: () => tx('sync', 'readwrite', (s) => s.clear()),
};

export const media = {
  mem: new Map(),
  pending: new Map(),

  fetcher: null,          // syncing: gets a photo or file that isn't here
  onput: null,            // syncing: one was put here, or changed
  put(rec) {
    this.mem.set(rec.id, rec);
    const { url, thumbUrl, ...data } = rec; // object URLs are not stored
    return tx('media', 'readwrite', (s) => s.put({ ...data, t: Date.now() })).then((r) => { if (this.onput) this.onput(rec.id); return r; });
  },

  load(id) {
    if (!id) return Promise.resolve(null);
    if (this.mem.has(id)) return Promise.resolve(this.mem.get(id));
    if (!this.pending.has(id)) {
      this.pending.set(id, tx('media', 'readonly', (s) => s.get(id)).then((r) => {
        if (r) this.mem.set(id, r);
        return r || (this.fetcher ? this.fetcher(id) : null);         // not on this device: from OneDrive, if it's there
      }).finally(() => this.pending.delete(id)));
    }
    return this.pending.get(id);
  },

  url(id) {
    const r = this.mem.get(id);
    return r ? (r.url ||= URL.createObjectURL(r.blob)) : null;
  },

  thumbUrl(id) {
    const r = this.mem.get(id);
    if (!r) return null;
    return r.thumb ? (r.thumbUrl ||= URL.createObjectURL(r.thumb)) : this.url(id);
  },

  async ids() {
    return tx('media', 'readonly', (s) => s.getAllKeys());
  },

  /** What's kept on this device of one, or undefined. */
  async meta(id) {
    return tx('media', 'readonly', (s) => s.get(id));
  },

  async delete(id) {
    const r = this.mem.get(id);
    if (r) {
      if (r.url) URL.revokeObjectURL(r.url);
      if (r.thumbUrl) URL.revokeObjectURL(r.thumbUrl);
      this.mem.delete(id);
    }
    return tx('media', 'readwrite', (s) => s.delete(id));
  },
};

/** Ask Safari to keep our data (less likely to be cleared when the app isn't used for a while). */
let persistAsked = false;
export function askPersist() {
  if (persistAsked) return;
  persistAsked = true;
  try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch {}
}

/** Delete stored photos that no note refers to, once they are more than 3 days old. */
export async function cleanMedia(referenced) {
  const MAX_AGE = 3 * 24 * 3600 * 1000;
  try {
    const ids = await media.ids();
    for (const id of ids) {
      if (referenced.has(id)) continue;
      const r = await media.meta(id);
      if (r && Date.now() - (r.t || 0) > MAX_AGE) await media.delete(id);
    }
  } catch (e) {
    console.warn('cleanup skipped', e);
  }
}
