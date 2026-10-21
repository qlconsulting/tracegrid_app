'use client';
import type { GridAsset } from './contracts';
const DATABASE = 'tracegrid-grid-library';
function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => { const store = request.result.createObjectStore('assets', { keyPath: 'key' }); store.createIndex('owner', 'owner'); };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error('Browser storage is unavailable. Allow site storage to save media and notes.'));
  });
}
export async function readGridLocal(owner: string): Promise<GridAsset[]> {
  const db = await open();
  try { return await new Promise((resolve, reject) => { const request = db.transaction('assets', 'readonly').objectStore('assets').index('owner').getAll(owner); request.onsuccess = () => resolve(request.result.map(row => row.asset)); request.onerror = () => reject(new Error('Saved studio media could not be read.')); }); }
  finally { db.close(); }
}
export async function writeGridLocal(owner: string, asset: GridAsset, remove = false) {
  const db = await open();
  try { await new Promise<void>((resolve, reject) => { const tx = db.transaction('assets', 'readwrite'), store = tx.objectStore('assets'), key = `${owner}:${asset.id}`; if (remove) store.delete(key); else store.put({ key, owner, asset }); tx.oncomplete = () => resolve(); tx.onerror = () => reject(new Error('Media could not be saved. Browser storage may be full. Export your notes before leaving.')); tx.onabort = () => reject(new Error('Saving media was interrupted.')); }); }
  finally { db.close(); }
}
