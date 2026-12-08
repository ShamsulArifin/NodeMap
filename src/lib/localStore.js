const DB_NAME = 'nodemap-local';
const DB_VERSION = 1;

let dbPromise = null;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('projects')) db.createObjectStore('projects', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('files')) db.createObjectStore('files');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return dbPromise;
}

function transaction(storeName, mode, work) {
  return openDb().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    let result;
    try {
      result = work(store);
    } catch (error) {
      reject(error);
      return;
    }
    tx.oncomplete = () => resolve(result && result.result !== undefined ? result.result : result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  }));
}

export async function saveProjectLocal(project) {
  await transaction('projects', 'readwrite', (store) => store.put(structuredClone(project)));
  return project;
}

export async function getProjectLocal(id) {
  return transaction('projects', 'readonly', (store) => store.get(id));
}

export async function listProjectsLocal() {
  const projects = await transaction('projects', 'readonly', (store) => store.getAll());
  return (projects || [])
    .map((project) => ({
      id: project.id,
      name: project.name || 'Untitled project',
      updatedAt: project.updatedAt || null,
      createdAt: project.createdAt || null,
      sourceCount: (project.sources || []).length,
      nodeCount: project.root ? countLocalNodes(project.root) : 0,
    }))
    .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
}

function countLocalNodes(node) {
  if (!node) return 0;
  return 1 + (node.children || []).reduce((sum, child) => sum + countLocalNodes(child), 0);
}

export async function deleteProjectLocal(id) {
  await transaction('projects', 'readwrite', (store) => store.delete(id));
}

export async function saveFileLocal(id, blob, name) {
  await transaction('files', 'readwrite', (store) => store.put({ blob, name }, id));
}

export async function getFileLocal(id) {
  const record = await transaction('files', 'readonly', (store) => store.get(id));
  return record || null;
}

export async function deleteFileLocal(id) {
  await transaction('files', 'readwrite', (store) => store.delete(id));
}
