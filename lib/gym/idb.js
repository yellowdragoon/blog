// A small promise wrapper over IndexedDB: one database per person, two stores.
//   records  { id, v, t, value, dirty }  your data, keyed by record id
//   meta     { key, value }              sync position and the like
const VERSION = 1

const done = (req) =>
  new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })

export async function openDb(name) {
  const req = indexedDB.open(name, VERSION)
  req.onupgradeneeded = () => {
    const db = req.result
    if (!db.objectStoreNames.contains('records')) db.createObjectStore('records', { keyPath: 'id' })
    if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' })
  }
  const db = await done(req)
  const tx = (store, mode = 'readonly') => db.transaction(store, mode).objectStore(store)
  return {
    all: (store) => done(tx(store).getAll()),
    get: (store, key) => done(tx(store).get(key)),
    put: (store, value) => done(tx(store, 'readwrite').put(value)),
    /** Write many in one transaction. */
    putMany(store, values) {
      if (!values.length) return Promise.resolve()
      const t = db.transaction(store, 'readwrite')
      values.forEach((v) => t.objectStore(store).put(v))
      return new Promise((resolve, reject) => {
        t.oncomplete = () => resolve()
        t.onerror = () => reject(t.error)
      })
    },
    clear: (store) => done(tx(store, 'readwrite').clear()),
    close: () => db.close(),
  }
}
