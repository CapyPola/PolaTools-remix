export type VaultKind = 'monthly' | 'daily';

export interface VaultItem {
  id: string;
  kind: VaultKind;
  year: number;
  month: number; // 1..12
  day?: number; // 1..31 for daily
  isCover?: boolean;
  dateKey: string; // 'YYYY-MM', 'YYYY-00-封面', or 'YYYY-MM-DD'
  ext: 'jpg' | 'png';
  width: number;
  height: number;
  createdAt: number;
  blob: Blob;
  thumbDataUrl: string;
}

const DB_NAME = 'capypola_calendar_vault';
const DB_VERSION = 1;
const STORE_NAME = 'cards';

const openVaultDB = (): Promise<IDBDatabase> => {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('kind', 'kind', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
};

export const formatDateKey = (
  kind: VaultKind,
  year: number,
  month: number,
  day?: number,
  isCover?: boolean
): string => {
  const y = String(year).padStart(4, '0');
  if (isCover && kind === 'monthly') {
    return `${y}-00-封面`;
  }
  const m = String(month).padStart(2, '0');
  if (kind === 'daily') {
    const d = String(day ?? 1).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return `${y}-${m}`;
};

export const sortVaultItems = (items: VaultItem[]): VaultItem[] => {
  return [...items].sort((a, b) => {
    if (a.year !== b.year) return a.year - b.year;
    const ma = a.isCover ? 0 : a.month;
    const mb = b.isCover ? 0 : b.month;
    if (ma !== mb) return ma - mb;
    const da = a.day ?? 0;
    const db = b.day ?? 0;
    if (da !== db) return da - db;
    return a.createdAt - b.createdAt;
  });
};

export const saveVaultItem = async (item: VaultItem): Promise<void> => {
  const db = await openVaultDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
};

export const getAllVaultItems = async (): Promise<VaultItem[]> => {
  const db = await openVaultDB();
  const items = await new Promise<VaultItem[]>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => resolve((req.result as VaultItem[]) || []);
    req.onerror = () => reject(req.error);
  });
  db.close();
  return sortVaultItems(items);
};

export const deleteVaultItem = async (id: string): Promise<void> => {
  const db = await openVaultDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
};

export const clearVaultByKind = async (kind: VaultKind): Promise<void> => {
  const all = await getAllVaultItems();
  const targets = all.filter(item => item.kind === kind);
  if (targets.length === 0) return;
  const db = await openVaultDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    targets.forEach(t => store.delete(t.id));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
};
