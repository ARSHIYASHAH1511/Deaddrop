// Owner: keep
// IndexedDB wrapper. Four stores: identity, roster, incidents, audit.

const DB_NAME = 'deaddrop';
const DB_VERSION = 1;

let _db = null;

export function openDB() {
  if (_db) return Promise.resolve(_db);
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      // One identity record per device
      if (!db.objectStoreNames.contains('identity')) {
        db.createObjectStore('identity', { keyPath: 'id' });
      }
      // Known public keys: keyed by fingerprint
      if (!db.objectStoreNames.contains('roster')) {
        db.createObjectStore('roster', { keyPath: 'fingerprint' });
      }
      // Incidents: keyed by incidentId
      if (!db.objectStoreNames.contains('incidents')) {
        const s = db.createObjectStore('incidents', { keyPath: 'incidentId' });
        s.createIndex('status', 'status');
        s.createIndex('createdAt', 'createdAt');
      }
      // Audit log: auto-increment key
      if (!db.objectStoreNames.contains('audit')) {
        db.createObjectStore('audit', { keyPath: 'seq', autoIncrement: true });
      }
    };
    req.onsuccess = (e) => { _db = e.target.result; resolve(_db); };
    req.onerror   = () => reject(req.error);
  });
}

function tx(storeName, mode = 'readonly') {
  return _db.transaction(storeName, mode).objectStore(storeName);
}

function wrap(req) {
  return new Promise((res, rej) => {
    req.onsuccess = () => res(req.result);
    req.onerror   = () => rej(req.error);
  });
}

export const db = {
  // identity
  getIdentity:  ()      => openDB().then(() => wrap(tx('identity').get('self'))),
  saveIdentity: (ident) => openDB().then(() => wrap(tx('identity', 'readwrite').put({ id: 'self', ...ident }))),

  // roster
  getRoster:        ()      => openDB().then(() => wrap(tx('roster').getAll())),
  addToRoster:      (entry) => openDB().then(() => wrap(tx('roster', 'readwrite').put(entry))),
  getByFingerprint: (fp)    => openDB().then(() => wrap(tx('roster').get(fp))),

  // incidents
  getIncidents:   ()    => openDB().then(() => wrap(tx('incidents').getAll())),
  getIncident:    (id)  => openDB().then(() => wrap(tx('incidents').get(id))),
  saveIncident:   (inc) => openDB().then(() => wrap(tx('incidents', 'readwrite').put(inc))),

  // audit
  getAuditLog: ()      => openDB().then(() => wrap(tx('audit').getAll())),
  addAuditEntry: (e)   => openDB().then(() => wrap(tx('audit', 'readwrite').add(e))),
};
