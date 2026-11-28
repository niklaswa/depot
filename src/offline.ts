// Local copy of the last portfolio state, so the app opens instantly and works without a connection.
const DB = 'depot', STORE = 'kv';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  try {
    const db = await open();
    return await new Promise<T>((resolve, reject) => {
      const req = fn(db.transaction(STORE, mode).objectStore(STORE));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  } catch {
    // Private windows may refuse storage, the app then simply works online only.
    return undefined;
  }
}

export const cacheGet = <T,>(key: string) => run<T>('readonly', s => s.get(key));
export const cacheSet = (key: string, value: unknown) => run('readwrite', s => s.put(value, key));

/** Removes everything personal from this device: the stored state and the logo cache. */
export async function cacheClear() {
  await run('readwrite', s => s.clear());
  navigator.serviceWorker?.controller?.postMessage('clear-private');
}

export const isNetworkError = (e: unknown) => e instanceof TypeError || !navigator.onLine;

/** Registers the service worker and reports when a newer version of the app took over. */
export function registerServiceWorker(onUpdate: () => void) {
  if (!('serviceWorker' in navigator)) return;
  const had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('/sw.js').catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) onUpdate(); });
}
