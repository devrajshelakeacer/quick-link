import type { HistoryRecord, RecentDeviceRecord, UserSettings } from '../../packages/shared/index.ts';
import { detectDefaultDeviceName } from './device.ts';

const DB_NAME = 'quicksync_local_v1';
const DB_VERSION = 1;
const STORE_HISTORY = 'history';
const STORE_DEVICES = 'devices';
const STORE_SETTINGS = 'settings';

export const DEFAULT_SETTINGS: UserSettings = {
  theme: 'system',
  deviceName: detectDefaultDeviceName(),
  transferPreference: 'auto',
  autoDeleteMinutes: 15,
  notificationsEnabled: false,
  autoAcceptSmallText: false,
};

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('IndexedDB unavailable'));
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_HISTORY)) {
        db.createObjectStore(STORE_HISTORY, { keyPath: 'id' }).createIndex('timestamp', 'timestamp', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_DEVICES)) {
        db.createObjectStore(STORE_DEVICES, { keyPath: 'id' }).createIndex('lastConnectedAt', 'lastConnectedAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_SETTINGS)) {
        db.createObjectStore(STORE_SETTINGS, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
    req.onblocked = () => reject(new Error('IndexedDB upgrade blocked'));
  });
}

async function withDb<T>(fn: (db: IDBDatabase) => Promise<T>): Promise<T> {
  const db = await openDb();
  try {
    return await fn(db);
  } finally {
    db.close();
  }
}

export async function loadSettings(): Promise<UserSettings> {
  try {
    return await withDb(
      (db) =>
        new Promise((resolve) => {
          const req = db.transaction(STORE_SETTINGS, 'readonly').objectStore(STORE_SETTINGS).get('user_settings');
          req.onsuccess = () => resolve({ ...DEFAULT_SETTINGS, ...(req.result?.value ?? {}) });
          req.onerror = () => resolve({ ...DEFAULT_SETTINGS });
        })
    );
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export async function saveSettings(settings: UserSettings): Promise<void> {
  try {
    await withDb(
      (db) =>
        new Promise<void>((resolve, reject) => {
          const tx = db.transaction(STORE_SETTINGS, 'readwrite');
          tx.objectStore(STORE_SETTINGS).put({ key: 'user_settings', value: settings });
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        })
    );
  } catch {
    // non-fatal
  }
}

export async function listHistory(): Promise<HistoryRecord[]> {
  try {
    return await withDb(
      (db) =>
        new Promise((resolve) => {
          const req = db.transaction(STORE_HISTORY, 'readonly').objectStore(STORE_HISTORY).getAll();
          req.onsuccess = () =>
            resolve(((req.result as HistoryRecord[]) ?? []).sort((a, b) => b.timestamp - a.timestamp).slice(0, 200));
          req.onerror = () => resolve([]);
        })
    );
  } catch {
    return [];
  }
}

export async function addHistoryRecord(record: HistoryRecord): Promise<void> {
  try {
    await withDb(
      (db) =>
        new Promise<void>((resolve, reject) => {
          const tx = db.transaction(STORE_HISTORY, 'readwrite');
          const store = tx.objectStore(STORE_HISTORY);
          store.put(record);
          const allReq = store.getAll();
          allReq.onsuccess = () => {
            const items = ((allReq.result as HistoryRecord[]) ?? []).sort((a, b) => b.timestamp - a.timestamp);
            for (const extra of items.slice(200)) store.delete(extra.id);
          };
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        })
    );
  } catch {
    // non-fatal
  }
}

export async function clearHistory(): Promise<void> {
  try {
    await withDb(
      (db) =>
        new Promise<void>((resolve, reject) => {
          const tx = db.transaction(STORE_HISTORY, 'readwrite');
          tx.objectStore(STORE_HISTORY).clear();
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        })
    );
  } catch {
    // non-fatal
  }
}

export async function listRecentDevices(): Promise<RecentDeviceRecord[]> {
  try {
    return await withDb(
      (db) =>
        new Promise((resolve) => {
          const req = db.transaction(STORE_DEVICES, 'readonly').objectStore(STORE_DEVICES).getAll();
          req.onsuccess = () =>
            resolve(((req.result as RecentDeviceRecord[]) ?? []).sort((a, b) => b.lastConnectedAt - a.lastConnectedAt).slice(0, 10));
          req.onerror = () => resolve([]);
        })
    );
  } catch {
    return [];
  }
}

export async function upsertRecentDevice(device: RecentDeviceRecord): Promise<void> {
  try {
    await withDb(
      (db) =>
        new Promise<void>((resolve, reject) => {
          const tx = db.transaction(STORE_DEVICES, 'readwrite');
          const store = tx.objectStore(STORE_DEVICES);
          store.put(device);
          const allReq = store.getAll();
          allReq.onsuccess = () => {
            const items = ((allReq.result as RecentDeviceRecord[]) ?? []).sort((a, b) => b.lastConnectedAt - a.lastConnectedAt);
            for (const extra of items.slice(10)) store.delete(extra.id);
          };
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        })
    );
  } catch {
    // non-fatal
  }
}

export async function clearAllLocalData(): Promise<void> {
  try {
    await withDb(
      (db) =>
        new Promise<void>((resolve, reject) => {
          const tx = db.transaction([STORE_HISTORY, STORE_DEVICES, STORE_SETTINGS], 'readwrite');
          tx.objectStore(STORE_HISTORY).clear();
          tx.objectStore(STORE_DEVICES).clear();
          tx.objectStore(STORE_SETTINGS).clear();
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        })
    );
  } catch {
    // non-fatal
  }
}
