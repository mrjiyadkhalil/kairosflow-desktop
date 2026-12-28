import { CustomTrackMeta } from '../types';

const DB_NAME = 'KairosFlowCustomTracksDB';
const DB_VERSION = 1;
const STORE_NAME = 'tracks';

interface StoredTrack extends CustomTrackMeta {
  blob: Blob;
}

function openTracksDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveCustomTrack(file: File): Promise<CustomTrackMeta> {
  const db = await openTracksDb();
  const track: StoredTrack = {
    id: `track_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    name: file.name.replace(/\.[^/.]+$/, ''),
    mimeType: file.type || 'audio/mpeg',
    size: file.size,
    addedAt: new Date().toISOString(),
    blob: file,
  };

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(track);
    tx.oncomplete = () => {
      const { blob: _ignored, ...meta } = track;
      resolve(meta);
    };
    tx.onerror = () => reject(tx.error);
  });
}

export async function listCustomTracks(): Promise<CustomTrackMeta[]> {
  const db = await openTracksDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => {
      const items = (req.result as StoredTrack[]).map(({ blob: _b, ...meta }) => meta);
      items.sort((a, b) => new Date(b.addedAt).getTime() - new Date(a.addedAt).getTime());
      resolve(items);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function getCustomTrackBlob(id: string): Promise<Blob | null> {
  const db = await openTracksDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(id);
    req.onsuccess = () => {
      const rec = req.result as StoredTrack | undefined;
      resolve(rec ? rec.blob : null);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function deleteCustomTrack(id: string): Promise<void> {
  const db = await openTracksDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
