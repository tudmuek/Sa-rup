import {
  BuildingSettings,
  DatabaseStorageStats,
  DEFAULT_SETTINGS,
  makeRecordId,
  MonthlyRecord,
  MonthlyRecordInput,
  THAI_MONTHS,
  toBuddhistYear,
} from '../types/records';

const DB_NAME = 'BuildingRoomElectricDB';
const DB_VERSION = 1;
const STORE_RECORDS = 'monthly_records';
const STORE_SETTINGS = 'app_settings';
const MIRROR_KEY = 'BuildingRoomElectricDB_mirror_v1';
const SETTINGS_KEY = 'building_settings_v1';

interface MirrorPayload {
  version: number;
  records: MonthlyRecord[];
  settings: BuildingSettings;
  updatedAt: string;
  checksum: string;
}

function computeChecksum(data: string): string {
  let hash = 2166136261;
  for (let i = 0; i < data.length; i++) {
    hash ^= data.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function sanitizeNumber(value: unknown, allowDecimals: boolean): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num) || num < 0) {
    return 0;
  }
  return allowDecimals ? Math.round(num * 100) / 100 : Math.round(num);
}

export function validateAndNormalizeRecord(
  input: MonthlyRecordInput,
  existingCreatedAt?: string,
): MonthlyRecord {
  const year = Math.trunc(Number(input.year));
  const month = Math.trunc(Number(input.month));

  if (!Number.isInteger(year) || year < 1950 || year > 2150) {
    throw new Error('ปีที่ระบุไม่ถูกต้อง');
  }
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    throw new Error('เดือนที่ระบุไม่ถูกต้อง (ต้องอยู่ระหว่าง 1-12)');
  }

  const roomsA = sanitizeNumber(input.roomsA, false);
  const roomsB = sanitizeNumber(input.roomsB, false);
  const electricMode = input.electricMode === 'combined' ? 'combined' : 'split';

  let electricA = sanitizeNumber(input.electricA, true);
  let electricB = sanitizeNumber(input.electricB, true);
  let electricTotal = sanitizeNumber(input.electricTotal, true);

  if (electricMode === 'split') {
    electricTotal = Math.round((electricA + electricB) * 100) / 100;
  } else {
    electricA = 0;
    electricB = 0;
  }

  const now = new Date().toISOString();

  return {
    id: makeRecordId(year, month),
    year,
    month,
    roomsA,
    roomsB,
    electricMode,
    electricA,
    electricB,
    electricTotal,
    note: (input.note ?? '').trim().slice(0, 300),
    createdAt: existingCreatedAt || now,
    updatedAt: now,
  };
}

function normalizeSettings(raw: Partial<BuildingSettings> | null | undefined): BuildingSettings {
  return {
    buildingAName: (raw?.buildingAName ?? DEFAULT_SETTINGS.buildingAName).trim() || DEFAULT_SETTINGS.buildingAName,
    buildingBName: (raw?.buildingBName ?? DEFAULT_SETTINGS.buildingBName).trim() || DEFAULT_SETTINGS.buildingBName,
    capacityA:
      raw?.capacityA !== null && raw?.capacityA !== undefined && Number(raw.capacityA) > 0
        ? Math.round(Number(raw.capacityA))
        : null,
    capacityB:
      raw?.capacityB !== null && raw?.capacityB !== undefined && Number(raw.capacityB) > 0
        ? Math.round(Number(raw.capacityB))
        : null,
    defaultElectricMode: raw?.defaultElectricMode === 'combined' ? 'combined' : 'split',
  };
}

function openIndexedDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB is unavailable'));
      return;
    }

    const request = window.indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_RECORDS)) {
        const recordStore = db.createObjectStore(STORE_RECORDS, { keyPath: 'id' });
        recordStore.createIndex('year', 'year', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_SETTINGS)) {
        db.createObjectStore(STORE_SETTINGS, { keyPath: 'key' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB'));
  });
}

function writeMirror(records: MonthlyRecord[], settings: BuildingSettings): void {
  try {
    const sorted = [...records].sort((a, b) => a.id.localeCompare(b.id));
    const core = JSON.stringify({ records: sorted, settings });
    const payload: MirrorPayload = {
      version: 1,
      records: sorted,
      settings,
      updatedAt: new Date().toISOString(),
      checksum: computeChecksum(core),
    };
    window.localStorage.setItem(MIRROR_KEY, JSON.stringify(payload));
  } catch {
    // Ignore quota errors in mirror; IndexedDB remains primary
  }
}

function readMirror(): { records: MonthlyRecord[]; settings: BuildingSettings; checksumValid: boolean } | null {
  try {
    const raw = window.localStorage.getItem(MIRROR_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as MirrorPayload;
    if (!Array.isArray(parsed.records)) return null;
    const settings = normalizeSettings(parsed.settings);
    const core = JSON.stringify({ records: parsed.records, settings });
    const expected = computeChecksum(core);
    return {
      records: parsed.records,
      settings,
      checksumValid: expected === parsed.checksum,
    };
  } catch {
    return null;
  }
}

class LocalDatabaseService {
  private dbPromise: Promise<IDBDatabase> | null = null;
  private usingFallback = false;
  private persistentGranted = false;

  private async getDB(): Promise<IDBDatabase | null> {
    if (this.usingFallback) return null;
    try {
      if (!this.dbPromise) {
        this.dbPromise = openIndexedDB();
      }
      return await this.dbPromise;
    } catch {
      this.usingFallback = true;
      return null;
    }
  }

  async initialize(): Promise<{
    records: MonthlyRecord[];
    settings: BuildingSettings;
    stats: DatabaseStorageStats;
  }> {
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      try {
        this.persistentGranted = await navigator.storage.persist();
      } catch {
        this.persistentGranted = false;
      }
    }

    const db = await this.getDB();
    const mirror = readMirror();

    if (!db) {
      const records = mirror?.records ?? [];
      const settings = mirror?.settings ?? DEFAULT_SETTINGS;
      return {
        records: [...records].sort((a, b) => a.id.localeCompare(b.id)),
        settings,
        stats: {
          engine: 'LocalStorageFallback',
          persistentGranted: false,
          recordCount: records.length,
          lastUpdatedAt: getLatestTimestamp(records),
          checksumValid: mirror ? mirror.checksumValid : true,
        },
      };
    }

    let records = await this.readAllFromIDB(db);
    let settings = await this.readSettingsFromIDB(db);

    // Auto-recover from verified mirror if IndexedDB was empty
    if (records.length === 0 && mirror && mirror.checksumValid && mirror.records.length > 0) {
      await this.replaceAllInIDB(db, mirror.records, mirror.settings);
      records = mirror.records;
      settings = mirror.settings;
    } else {
      writeMirror(records, settings);
    }

    const sorted = [...records].sort((a, b) => a.id.localeCompare(b.id));
    return {
      records: sorted,
      settings,
      stats: {
        engine: 'IndexedDB + LocalMirror',
        persistentGranted: this.persistentGranted,
        recordCount: sorted.length,
        lastUpdatedAt: getLatestTimestamp(sorted),
        checksumValid: true,
      },
    };
  }

  private readAllFromIDB(db: IDBDatabase): Promise<MonthlyRecord[]> {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_RECORDS, 'readonly');
      const store = tx.objectStore(STORE_RECORDS);
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as MonthlyRecord[]) ?? []);
      req.onerror = () => reject(req.error);
    });
  }

  private readSettingsFromIDB(db: IDBDatabase): Promise<BuildingSettings> {
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_SETTINGS, 'readonly');
      const store = tx.objectStore(STORE_SETTINGS);
      const req = store.get(SETTINGS_KEY);
      req.onsuccess = () => {
        const result = req.result as { key: string; value: BuildingSettings } | undefined;
        resolve(normalizeSettings(result?.value));
      };
      req.onerror = () => resolve(DEFAULT_SETTINGS);
    });
  }

  private replaceAllInIDB(
    db: IDBDatabase,
    records: MonthlyRecord[],
    settings: BuildingSettings,
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      const tx = db.transaction([STORE_RECORDS, STORE_SETTINGS], 'readwrite');
      const recordStore = tx.objectStore(STORE_RECORDS);
      const settingsStore = tx.objectStore(STORE_SETTINGS);
      recordStore.clear();
      for (const rec of records) {
        recordStore.put(rec);
      }
      settingsStore.put({ key: SETTINGS_KEY, value: settings });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async upsertRecord(
    input: MonthlyRecordInput,
    currentRecords: MonthlyRecord[],
    currentSettings: BuildingSettings,
  ): Promise<MonthlyRecord[]> {
    const id = makeRecordId(input.year, input.month);
    const existing = currentRecords.find((r) => r.id === id);
    const normalized = validateAndNormalizeRecord(input, existing?.createdAt);

    const db = await this.getDB();
    if (db) {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_RECORDS, 'readwrite');
        tx.objectStore(STORE_RECORDS).put(normalized);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    }

    const updated = [...currentRecords.filter((r) => r.id !== id), normalized].sort((a, b) =>
      a.id.localeCompare(b.id),
    );
    writeMirror(updated, currentSettings);
    return updated;
  }

  async deleteRecord(
    id: string,
    currentRecords: MonthlyRecord[],
    currentSettings: BuildingSettings,
  ): Promise<MonthlyRecord[]> {
    const db = await this.getDB();
    if (db) {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_RECORDS, 'readwrite');
        tx.objectStore(STORE_RECORDS).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    }

    const updated = currentRecords.filter((r) => r.id !== id);
    writeMirror(updated, currentSettings);
    return updated;
  }

  async saveSettings(
    settingsInput: BuildingSettings,
    currentRecords: MonthlyRecord[],
  ): Promise<BuildingSettings> {
    const normalized = normalizeSettings(settingsInput);
    const db = await this.getDB();
    if (db) {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_SETTINGS, 'readwrite');
        tx.objectStore(STORE_SETTINGS).put({ key: SETTINGS_KEY, value: normalized });
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    }
    writeMirror(currentRecords, normalized);
    return normalized;
  }

  async replaceAllData(
    records: MonthlyRecord[],
    settings: BuildingSettings,
  ): Promise<{ records: MonthlyRecord[]; settings: BuildingSettings }> {
    const normalizedSettings = normalizeSettings(settings);
    const normalizedRecords = records
      .map((r) => validateAndNormalizeRecord(r, r.createdAt))
      .sort((a, b) => a.id.localeCompare(b.id));

    const db = await this.getDB();
    if (db) {
      await this.replaceAllInIDB(db, normalizedRecords, normalizedSettings);
    }
    writeMirror(normalizedRecords, normalizedSettings);
    return { records: normalizedRecords, settings: normalizedSettings };
  }

  async clearAllRecords(currentSettings: BuildingSettings): Promise<MonthlyRecord[]> {
    const db = await this.getDB();
    if (db) {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_RECORDS, 'readwrite');
        tx.objectStore(STORE_RECORDS).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    }
    writeMirror([], currentSettings);
    return [];
  }

  getStorageStats(records: MonthlyRecord[]): DatabaseStorageStats {
    const mirror = readMirror();
    return {
      engine: this.usingFallback ? 'LocalStorageFallback' : 'IndexedDB + LocalMirror',
      persistentGranted: this.persistentGranted,
      recordCount: records.length,
      lastUpdatedAt: getLatestTimestamp(records),
      checksumValid: mirror ? mirror.checksumValid : true,
    };
  }
}

function getLatestTimestamp(records: MonthlyRecord[]): string | null {
  if (records.length === 0) return null;
  let latest = records[0].updatedAt;
  for (const r of records) {
    if (r.updatedAt > latest) latest = r.updatedAt;
  }
  return latest;
}

export const localDb = new LocalDatabaseService();

export interface ExportPackage {
  app: string;
  schemaVersion: number;
  exportedAt: string;
  checksum: string;
  settings: BuildingSettings;
  records: MonthlyRecord[];
}

export function buildBackupJSON(records: MonthlyRecord[], settings: BuildingSettings): string {
  const sorted = [...records].sort((a, b) => a.id.localeCompare(b.id));
  const core = JSON.stringify({ records: sorted, settings });
  const pkg: ExportPackage = {
    app: 'BuildingRoomElectricDB',
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    checksum: computeChecksum(core),
    settings,
    records: sorted,
  };
  return JSON.stringify(pkg, null, 2);
}

export function parseBackupJSON(jsonText: string): {
  records: MonthlyRecord[];
  settings: BuildingSettings;
  checksumVerified: boolean;
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error('ไฟล์สำรองข้อมูลไม่ใช่รูปแบบ JSON ที่ถูกต้อง');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('โครงสร้างไฟล์สำรองข้อมูลไม่ถูกต้อง');
  }

  const obj = parsed as Partial<ExportPackage>;
  if (!Array.isArray(obj.records)) {
    throw new Error('ไม่พบรายการข้อมูลรายเดือนในไฟล์นี้');
  }

  const settings = normalizeSettings(obj.settings);
  const core = JSON.stringify({ records: obj.records, settings });
  const checksumVerified = Boolean(obj.checksum && computeChecksum(core) === obj.checksum);

  const validRecords = obj.records.map((item) =>
    validateAndNormalizeRecord(
      {
        year: Number(item.year),
        month: Number(item.month),
        roomsA: Number(item.roomsA),
        roomsB: Number(item.roomsB),
        electricMode: item.electricMode === 'combined' ? 'combined' : 'split',
        electricA: Number(item.electricA),
        electricB: Number(item.electricB),
        electricTotal: Number(item.electricTotal),
        note: typeof item.note === 'string' ? item.note : '',
      },
      typeof item.createdAt === 'string' ? item.createdAt : undefined,
    ),
  );

  // Deduplicate by id keeping the latest entry
  const deduped = new Map<string, MonthlyRecord>();
  for (const r of validRecords) {
    deduped.set(r.id, r);
  }

  return {
    records: Array.from(deduped.values()).sort((a, b) => a.id.localeCompare(b.id)),
    settings,
    checksumVerified,
  };
}

export function buildCSVReport(records: MonthlyRecord[], settings: BuildingSettings): string {
  const headers = [
    'รหัสเดือน',
    'ปี พ.ศ.',
    'เดือน',
    `ห้องพัก ${settings.buildingAName} (ห้อง)`,
    `ห้องพัก ${settings.buildingBName} (ห้อง)`,
    'รวมห้องพัก (ห้อง)',
    'รูปแบบบิลค่าไฟ',
    `ค่าไฟ ${settings.buildingAName} (บาท)`,
    `ค่าไฟ ${settings.buildingBName} (บาท)`,
    'รวมค่าไฟ (บาท)',
    'ค่าไฟเฉลี่ยต่อห้อง (บาท/ห้อง)',
    'หมายเหตุ',
  ];

  const escapeCsv = (val: string | number) => {
    const str = String(val);
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = [...records]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((r) => {
      const totalRooms = r.roomsA + r.roomsB;
      const costPerRoom = totalRooms > 0 ? (r.electricTotal / totalRooms).toFixed(2) : '0.00';
      return [
        r.id,
        toBuddhistYear(r.year),
        THAI_MONTHS[r.month - 1] ?? r.month,
        r.roomsA,
        r.roomsB,
        totalRooms,
        r.electricMode === 'split' ? 'แยกตามตึก' : 'รวมบิลเดียว',
        r.electricMode === 'split' ? r.electricA.toFixed(2) : '-',
        r.electricMode === 'split' ? r.electricB.toFixed(2) : '-',
        r.electricTotal.toFixed(2),
        costPerRoom,
        r.note,
      ]
        .map(escapeCsv)
        .join(',');
    });

  // UTF-8 BOM for Microsoft Excel Thai compatibility
  return '\uFEFF' + [headers.map(escapeCsv).join(','), ...rows].join('\r\n');
}
