export type VaultKind = 'monthly' | 'daily';
export type VaultCardSide = 'front' | 'back';

export interface VaultEditablePhoto {
  id: string;
  name: string;
  origBlob: Blob;
  croppedBlob?: Blob;
  cropRect?: { x: number; y: number; w: number; h: number } | null;
  origWidth: number;
  origHeight: number;
  width: number;
  height: number;
  mimeType: string;
  transform: {
    x: number;
    y: number;
    scale: number;
    rotation: number;
  };
}

export interface VaultEditableCardData {
  side: VaultCardSide;
  kind: VaultKind;
  year: number;
  month: number;
  day: number;
  isCover: boolean;
  sizePresetId: string;
  monthlySize: { w: number; h: number };
  customRatioW: number;
  customRatioH: number;
  isCustomSize: boolean;
  style: Record<string, any>;
  defaultTransform: {
    x: number;
    y: number;
    scale: number;
    rotation: number;
  };
  photo?: VaultEditablePhoto;
  collagePhotos?: VaultEditablePhoto[];
}

export interface VaultItem {
  id: string;
  kind: VaultKind;
  side?: VaultCardSide;
  year: number;
  month: number; // 1..12, 0 for cover
  day?: number; // 1..31 for daily
  isCover?: boolean;
  sortOrder?: number;
  dateKey: string; // 'YYYY-MM', 'YYYY-00-封面', or 'YYYY-MM-DD' (+ optional '-背面')
  ext: 'jpg' | 'png';
  width: number;
  height: number;
  createdAt: number;
  blob: Blob;
  thumbDataUrl: string;
  editable?: VaultEditableCardData;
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

export const getVaultItemSide = (item: VaultItem): VaultCardSide => {
  if (item.side === 'front' || item.side === 'back') return item.side;
  if (item.editable?.side === 'front' || item.editable?.side === 'back') return item.editable.side;
  return item.dateKey.endsWith('-背面') ? 'back' : 'front';
};

export const compareVaultItemsChronologically = (a: VaultItem, b: VaultItem): number => {
  if (a.year !== b.year) return a.year - b.year;
  const ma = a.isCover ? 0 : a.month;
  const mb = b.isCover ? 0 : b.month;
  if (ma !== mb) return ma - mb;
  const da = a.day ?? 0;
  const db = b.day ?? 0;
  if (da !== db) return da - db;
  const sa = getVaultItemSide(a) === 'back' ? 1 : 0;
  const sb = getVaultItemSide(b) === 'back' ? 1 : 0;
  if (sa !== sb) return sa - sb;
  if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
  return a.dateKey.localeCompare(b.dateKey);
};

export const sortVaultItems = (items: VaultItem[]): VaultItem[] => {
  return [...items].sort((a, b) => {
    const aHasOrder = typeof a.sortOrder === 'number' && Number.isFinite(a.sortOrder);
    const bHasOrder = typeof b.sortOrder === 'number' && Number.isFinite(b.sortOrder);
    if (aHasOrder && bHasOrder && a.sortOrder !== b.sortOrder) {
      return (a.sortOrder as number) - (b.sortOrder as number);
    }
    if (aHasOrder !== bHasOrder) {
      return aHasOrder ? -1 : 1;
    }
    return compareVaultItemsChronologically(a, b);
  });
};

export const saveVaultItem = async (item: VaultItem): Promise<void> => {
  const db = await openVaultDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const getReq = store.get(item.id);
    getReq.onsuccess = () => {
      const existing = getReq.result as VaultItem | undefined;
      const toPut: VaultItem =
        item.sortOrder === undefined && existing && typeof existing.sortOrder === 'number'
          ? { ...item, sortOrder: existing.sortOrder }
          : item;
      store.put(toPut);
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
};

export const updateVaultSortOrders = async (
  updates: Array<{ id: string; sortOrder: number | undefined }>
): Promise<void> => {
  if (updates.length === 0) return;
  const db = await openVaultDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    updates.forEach(({ id, sortOrder }) => {
      const getReq = store.get(id);
      getReq.onsuccess = () => {
        const existing = getReq.result as VaultItem | undefined;
        if (!existing) return;
        const next: VaultItem = { ...existing };
        if (sortOrder === undefined) {
          delete next.sortOrder;
        } else {
          next.sortOrder = sortOrder;
        }
        store.put(next);
      };
    });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
};

export const resetVaultSortOrderByKind = async (kind: VaultKind): Promise<void> => {
  const db = await openVaultDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.getAll();
    req.onsuccess = () => {
      const all = (req.result as VaultItem[]) || [];
      all.forEach((item) => {
        if (item.kind === kind && item.sortOrder !== undefined) {
          const next = { ...item };
          delete next.sortOrder;
          store.put(next);
        }
      });
    };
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
