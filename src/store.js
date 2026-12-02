// 브라우저 저장소 (IndexedDB). 서버 없이 문서 · 내 템플릿을 이 브라우저에만 저장합니다.
// IndexedDB를 쓸 수 없는 환경(일부 사생활 보호 모드)에서는 메모리에 임시 저장합니다.
const DB_NAME = 'portfolio-studio';
const VERSION = 1;
const STORES = ['docs', 'templates'];

let dbPromise;
let memory = null; // IndexedDB 실패 시 { docs: Map, templates: Map }

function open() {
  dbPromise ??= new Promise((resolve) => {
    let req;
    try { req = indexedDB.open(DB_NAME, VERSION); } catch { resolve(null); return; }
    req.onupgradeneeded = () => {
      for (const s of STORES) if (!req.result.objectStoreNames.contains(s)) req.result.createObjectStore(s, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
    req.onblocked = () => resolve(null);
  }).then((db) => {
    if (!db) memory = Object.fromEntries(STORES.map((s) => [s, new Map()]));
    return db;
  });
  return dbPromise;
}

async function run(store, mode, fn) {
  const db = await open();
  if (!db) return fn(memoryStore(store))?.result;
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const req = fn(tx.objectStore(store));
    tx.oncomplete = () => resolve(req?.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('저장소 트랜잭션이 취소되었습니다 (용량 초과일 수 있습니다)'));
  });
}

function memoryStore(name) {
  const m = memory[name];
  const clone = (v) => (v == null ? v : structuredClone(v));
  return {
    getAll: () => ({ result: [...m.values()].map(clone) }),
    get: (id) => ({ result: clone(m.get(id)) }),
    put: (v) => { m.set(v.id, clone(v)); return { result: v.id }; },
    delete: (id) => { m.delete(id); return { result: undefined }; },
  };
}

const table = (name) => ({
  all: () => run(name, 'readonly', (s) => s.getAll()).then((r) => r ?? []),
  get: (id) => run(name, 'readonly', (s) => s.get(id)),
  put: (v) => run(name, 'readwrite', (s) => s.put(v)),
  del: (id) => run(name, 'readwrite', (s) => s.delete(id)),
});

export const docs = table('docs');
export const templates = table('templates');
export const isPersistent = async () => Boolean(await open());
