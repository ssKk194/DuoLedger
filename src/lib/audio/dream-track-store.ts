/**
 * Lightweight IndexedDB store for user-attached original songs (MP3/M4A/WAV/OGG)
 * so Dream Place plays real original tracks across reloads without server uploads.
 */

export interface StoredAudioTrack {
  id: string;
  fileName: string;
  mimeType: string;
  blob: Blob;
  customTitle?: string;
  customSubtitle?: string;
  updatedAt: number;
}

const DB_NAME = "duoledger_dream_audio";
const STORE_NAME = "tracks";
const DB_VERSION = 1;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !("indexedDB" in window)) {
      reject(new Error("IndexedDB not available"));
      return;
    }
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Failed to open IndexedDB"));
  });
}

export async function saveStoredAudioTrack(
  record: StoredAudioTrack
): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error("Failed to save audio track"));
    };
  });
}

export async function getAllStoredAudioTracks(): Promise<StoredAudioTrack[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => {
      db.close();
      resolve((req.result as StoredAudioTrack[]) ?? []);
    };
    req.onerror = () => {
      db.close();
      reject(req.error ?? new Error("Failed to load audio tracks"));
    };
  });
}

export async function deleteStoredAudioTrack(id: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error("Failed to delete audio track"));
    };
  });
}
