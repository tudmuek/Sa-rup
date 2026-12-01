export type ElectricMode = 'split' | 'combined';

export interface MonthlyRecord {
  id: string; // Format: "YYYY-MM" (Christian Era for deterministic sorting)
  year: number; // Christian Era e.g. 2026
  month: number; // 1 to 12
  roomsA: number;
  roomsB: number;
  electricMode: ElectricMode;
  electricA: number;
  electricB: number;
  electricTotal: number;
  note: string;
  createdAt: string;
  updatedAt: string;
}

export interface MonthlyRecordInput {
  year: number;
  month: number;
  roomsA: number;
  roomsB: number;
  electricMode: ElectricMode;
  electricA: number;
  electricB: number;
  electricTotal: number;
  note?: string;
}

export interface BuildingSettings {
  buildingAName: string;
  buildingBName: string;
  capacityA: number | null;
  capacityB: number | null;
  defaultElectricMode: ElectricMode;
}

export interface DatabaseStorageStats {
  engine: 'IndexedDB + LocalMirror' | 'LocalStorageFallback';
  persistentGranted: boolean;
  recordCount: number;
  lastUpdatedAt: string | null;
  checksumValid: boolean;
}

export const DEFAULT_SETTINGS: BuildingSettings = {
  buildingAName: 'ตึก A',
  buildingBName: 'ตึก B',
  capacityA: null,
  capacityB: null,
  defaultElectricMode: 'split',
};

export const THAI_MONTHS = [
  'มกราคม',
  'กุมภาพันธ์',
  'มีนาคม',
  'เมษายน',
  'พฤษภาคม',
  'มิถุนายน',
  'กรกฎาคม',
  'สิงหาคม',
  'กันยายน',
  'ตุลาคม',
  'พฤศจิกายน',
  'ธันวาคม',
] as const;

export const THAI_MONTHS_SHORT = [
  'ม.ค.',
  'ก.พ.',
  'มี.ค.',
  'เม.ย.',
  'พ.ค.',
  'มิ.ย.',
  'ก.ค.',
  'ส.ค.',
  'ก.ย.',
  'ต.ค.',
  'พ.ย.',
  'ธ.ค.',
] as const;

export function toBuddhistYear(ceYear: number): number {
  return ceYear + 543;
}

export function makeRecordId(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}`;
}

export function formatThaiMonthYear(year: number, month: number, short = false): string {
  const monthName = short
    ? THAI_MONTHS_SHORT[month - 1] ?? ''
    : THAI_MONTHS[month - 1] ?? '';
  const beYear = toBuddhistYear(year);
  if (short) {
    return `${monthName} ${String(beYear).slice(-2)}`;
  }
  return `${monthName} ${beYear}`;
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat('th-TH', {
    maximumFractionDigits: 0,
  }).format(value);
}

export function formatCurrency(value: number, decimals = 0): string {
  return new Intl.NumberFormat('th-TH', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value);
}

export function formatDecimal(value: number, decimals = 1): string {
  return new Intl.NumberFormat('th-TH', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value);
}

export function getTotalRooms(record: Pick<MonthlyRecord, 'roomsA' | 'roomsB'>): number {
  return record.roomsA + record.roomsB;
}

export function getCostPerRoom(record: MonthlyRecord): number {
  const totalRooms = getTotalRooms(record);
  if (totalRooms <= 0) return 0;
  return record.electricTotal / totalRooms;
}
