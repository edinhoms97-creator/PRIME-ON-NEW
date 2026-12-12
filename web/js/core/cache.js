// A chave não inclui a senha. O login explícito sempre autentica antes de ler
// o catálogo da conta; só uma sessão já autenticada pode reabrir sem rede.
export function scopeFor(session) {
  if (!session) return '';
  return session.demo ? 'demo' : JSON.stringify([session.url, session.username]);
}

const TABLE = 'entries';
let database;
function openDatabase() {
  if (!database) {
    database = new Promise((resolve, reject) => {
      const req = indexedDB.open('primeon.playlists', 1);
      req.onupgradeneeded = () => req.result.createObjectStore(TABLE);
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => { db.close(); database = null; };
        resolve(db);
      };
      req.onblocked = () => reject(new Error());
      req.onerror = () => reject(req.error);
    }).catch(() => null); // armazenamento privado/desativado
  }
  return database;
}

function transact(db, mode, apply) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(TABLE, mode);
    const req = apply(tx.objectStore(TABLE));
    tx.oncomplete = () => resolve(req.result);
    tx.onabort = tx.onerror = () => reject(tx.error);
  });
}

export const DAY = 24 * 60 * 60 * 1000;
export const CATALOG_TTL = 3 * DAY;
export const EPG_TTL = 5 * 60 * 1000;
export const EPG_WINDOW = 3 * DAY;

export function fresh(timestamp, ttl, now = Date.now()) {
  return Number.isFinite(timestamp) && timestamp <= now && now - timestamp < ttl;
}

/** Um único put transacional substitui a playlist; a última boa sobrevive a falhas de quota. */
export class PlaylistCache {
  constructor(session) {
    this.prefix = `primeon.v2.cache.${scopeFor(session)}:`;
  }

  async read(key) {
    const id = this.prefix + key;
    try {
      const db = await openDatabase();
      const entry = db
        ? await transact(db, 'readonly', table => table.get(id))
        : JSON.parse(localStorage.getItem(id));
      if (Number.isFinite(entry?.time) && entry.data != null) return entry;
    } catch { /* cache ausente ou corrompido: buscar na rede */ }
    return null;
  }

  async write(key, data, time = Date.now(), revision) {
    const id = this.prefix + key;
    const entry = { time, data };
    if (revision) entry.revision = revision;
    try {
      const db = await openDatabase();
      if (db) await transact(db, 'readwrite', table => table.put(entry, id));
      else localStorage.setItem(id, JSON.stringify(entry));
      return true;
    } catch { return false; }
  }

  async clear() {
    try {
      const db = await openDatabase();
      if (db) {
        const range = IDBKeyRange.bound(this.prefix, this.prefix + '\uffff');
        await transact(db, 'readwrite', table => table.delete(range));
      } else {
        for (const id of Object.keys(localStorage)) {
          if (id.startsWith(this.prefix)) localStorage.removeItem(id);
        }
      }
    } catch { /* não bloquear a saída em armazenamento restrito */ }
  }
}
