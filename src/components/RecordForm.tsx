import React, { useEffect, useMemo, useState } from 'react';
import { Minus, Plus, Check, AlertCircle } from 'lucide-react';
import {
  BuildingSettings,
  formatCurrency,
  formatNumber,
  formatThaiMonthYear,
  makeRecordId,
  MonthlyRecord,
  MonthlyRecordInput,
  THAI_MONTHS_SHORT,
  toBuddhistYear,
} from '../types/records';

interface RecordFormProps {
  records: MonthlyRecord[];
  settings: BuildingSettings;
  editingRecord: MonthlyRecord | null;
  onSave: (input: MonthlyRecordInput, moveToNextMonth: boolean) => Promise<void>;
  onCancelEdit?: () => void;
}

export const RecordForm: React.FC<RecordFormProps> = ({
  records,
  settings,
  editingRecord,
  onSave,
  onCancelEdit,
}) => {
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;

  const [year, setYear] = useState<number>(editingRecord?.year ?? currentYear);
  const [month, setMonth] = useState<number>(editingRecord?.month ?? currentMonth);
  const [roomsA, setRoomsA] = useState<string>(
    editingRecord ? String(editingRecord.roomsA) : '0',
  );
  const [roomsB, setRoomsB] = useState<string>(
    editingRecord ? String(editingRecord.roomsB) : '0',
  );
  const [electricA, setElectricA] = useState<string>(
    editingRecord && editingRecord.electricMode === 'split'
      ? String(editingRecord.electricA)
      : editingRecord
        ? String(editingRecord.electricTotal)
        : '',
  );
  const [electricB, setElectricB] = useState<string>(
    editingRecord && editingRecord.electricMode === 'split' ? String(editingRecord.electricB) : '',
  );
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedSuccessText, setSavedSuccessText] = useState<string | null>(null);

  const recordMap = useMemo(() => {
    const map = new Map<string, MonthlyRecord>();
    for (const r of records) map.set(r.id, r);
    return map;
  }, [records]);

  const selectedId = makeRecordId(year, month);
  const existingForSelected = recordMap.get(selectedId) ?? null;

  // Sync form when editingRecord changes externally
  useEffect(() => {
    if (editingRecord) {
      setYear(editingRecord.year);
      setMonth(editingRecord.month);
      setRoomsA(String(editingRecord.roomsA));
      setRoomsB(String(editingRecord.roomsB));
      setElectricA(
        editingRecord.electricMode === 'split'
          ? String(editingRecord.electricA)
          : String(editingRecord.electricTotal),
      );
      setElectricB(
        editingRecord.electricMode === 'split' ? String(editingRecord.electricB) : '',
      );
      setErrorMsg(null);
      setSavedSuccessText(null);
    }
  }, [editingRecord]);

  const loadMonthData = (targetYear: number, targetMonth: number) => {
    setYear(targetYear);
    setMonth(targetMonth);
    setErrorMsg(null);
    setSavedSuccessText(null);
    const found = recordMap.get(makeRecordId(targetYear, targetMonth));
    if (found) {
      setRoomsA(String(found.roomsA));
      setRoomsB(String(found.roomsB));
      setElectricA(
        found.electricMode === 'split' ? String(found.electricA) : String(found.electricTotal),
      );
      setElectricB(found.electricMode === 'split' ? String(found.electricB) : '');
    } else {
      setRoomsA('0');
      setRoomsB('0');
      setElectricA('');
      setElectricB('');
    }
  };

  const yearOptions = useMemo(() => {
    const set = new Set<number>();
    for (let y = currentYear - 5; y <= currentYear + 1; y++) {
      set.add(y);
    }
    for (const r of records) {
      set.add(r.year);
    }
    return Array.from(set).sort((a, b) => b - a);
  }, [currentYear, records]);

  const parsedRoomsA = Math.max(0, Math.round(Number(roomsA) || 0));
  const parsedRoomsB = Math.max(0, Math.round(Number(roomsB) || 0));
  const totalRooms = parsedRoomsA + parsedRoomsB;

  const parsedElecA = Math.max(0, Number(electricA) || 0);
  const parsedElecB = Math.max(0, Number(electricB) || 0);

  const computedElectricTotal = Math.round((parsedElecA + parsedElecB) * 100) / 100;

  const stepRoom = (setter: React.Dispatch<React.SetStateAction<string>>, delta: number) => {
    setter((prev) => {
      const next = Math.max(0, Math.round(Number(prev) || 0) + delta);
      return String(next);
    });
  };

  const handleSubmit = async (e: React.FormEvent, moveToNextMonth: boolean) => {
    e.preventDefault();
    setErrorMsg(null);
    setSavedSuccessText(null);

    if (totalRooms === 0 && computedElectricTotal === 0) {
      setErrorMsg('กรุณากรอกจำนวนห้องพักหรือค่าไฟอย่างน้อย 1 ช่องก่อนบันทึก');
      return;
    }

    setSaving(true);
    try {
      const label = formatThaiMonthYear(year, month);
      await onSave(
        {
          year,
          month,
          roomsA: parsedRoomsA,
          roomsB: parsedRoomsB,
          electricMode: 'split',
          electricA: parsedElecA,
          electricB: parsedElecB,
          electricTotal: computedElectricTotal,
          note: '',
        },
        moveToNextMonth,
      );

      if (moveToNextMonth) {
        const nextMonth = month === 12 ? 1 : month + 1;
        const nextYear = month === 12 ? year + 1 : year;
        loadMonthData(nextYear, nextMonth);
        setSavedSuccessText(
          `บันทึกข้อมูล ${label} แล้ว — พร้อมกรอก ${formatThaiMonthYear(nextYear, nextMonth)} ต่อได้เลย`,
        );
      } else {
        setSavedSuccessText(`บันทึกข้อมูล ${label} ลงฐานข้อมูลในเครื่องเรียบร้อยแล้ว`);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ไม่สามารถบันทึกข้อมูลได้');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={(e) => handleSubmit(e, false)}
      className="bg-white border border-slate-200 rounded-xl p-5 sm:p-7 space-y-6"
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">
            {existingForSelected ? 'แก้ไขข้อมูลประจำเดือน' : 'บันทึกข้อมูลห้องพักและค่าไฟ'}
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            เลือกปี พ.ศ. และเดือนที่ต้องการบันทึก ข้อมูลจะถูกจัดเก็บในเครื่องโดยอัตโนมัติ
          </p>
        </div>

        {onCancelEdit && editingRecord && (
          <button
            type="button"
            onClick={onCancelEdit}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap self-start sm:self-auto min-h-[42px]"
          >
            กลับไปหน้าภาพรวม
          </button>
        )}
      </div>

      {/* Year & Month Selection (Tablet-friendly 12-month grid) */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label htmlFor="select-year" className="text-sm font-medium text-slate-800">
            1. เลือกปี (พ.ศ.) และเดือน
          </label>
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-500">ปี พ.ศ.</span>
            <select
              id="select-year"
              value={year}
              onChange={(e) => loadMonthData(Number(e.target.value), month)}
              className="h-11 px-3.5 bg-white border border-slate-300 rounded-lg text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 cursor-pointer"
            >
              {yearOptions.map((y) => (
                <option key={y} value={y}>
                  พ.ศ. {toBuddhistYear(y)}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-4 sm:grid-cols-6 lg:grid-cols-12 gap-2">
          {THAI_MONTHS_SHORT.map((mLabel, index) => {
            const mNum = index + 1;
            const isSelected = month === mNum;
            const hasSaved = recordMap.has(makeRecordId(year, mNum));
            return (
              <button
                key={mNum}
                type="button"
                onClick={() => loadMonthData(year, mNum)}
                className={`relative min-h-[44px] px-2 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer flex flex-col items-center justify-center border ${
                  isSelected
                    ? 'bg-blue-700 text-white border-blue-700 shadow-xs'
                    : hasSaved
                      ? 'bg-slate-50 text-slate-900 border-slate-300 hover:bg-slate-100'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <span className="whitespace-nowrap">{mLabel}</span>
                <span
                  className={`text-[10px] leading-none mt-1 ${
                    isSelected
                      ? 'text-blue-100'
                      : hasSaved
                        ? 'text-emerald-700 font-medium'
                        : 'text-transparent'
                  }`}
                >
                  {hasSaved ? 'มีข้อมูล' : '.'}
                </span>
              </button>
            );
          })}
        </div>

        {existingForSelected && (
          <div className="flex items-center gap-2 text-xs sm:text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3.5 py-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 text-amber-700" aria-hidden="true" />
            <span>
              เดือน <strong>{formatThaiMonthYear(year, month)}</strong> มีข้อมูลบันทึกไว้แล้ว
              หากกดบันทึกจะอัปเดตข้อมูลของเดือนนี้
            </span>
          </div>
        )}
      </div>

      {/* Section Header */}
      <div className="pt-2">
        <span className="text-sm font-medium text-slate-800">
          2. กรอกจำนวนห้องพักและค่าไฟ ({formatThaiMonthYear(year, month)})
        </span>
      </div>

      {/* Two Building Columns with Clear Color Separation */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Building A (Blue Theme) */}
        <div className="border border-blue-300 rounded-xl p-4 sm:p-5 bg-blue-50/80 space-y-4">
          <div className="flex items-center justify-between pb-2 border-b border-blue-200/80">
            <div className="flex items-center gap-2.5">
              <span className="w-3 h-3 rounded-xs bg-blue-600 inline-block" aria-hidden="true" />
              <h3 className="text-base font-bold text-blue-950">{settings.buildingAName}</h3>
            </div>
            {settings.capacityA && (
              <span className="text-xs text-blue-800 tabular-nums">
                ทั้งหมด {formatNumber(settings.capacityA)} ห้อง (
                {Math.round((parsedRoomsA / settings.capacityA) * 100)}%)
              </span>
            )}
          </div>

          <div>
            <label htmlFor="rooms-a" className="block text-sm font-medium text-blue-950 mb-1.5">
              จำนวนห้องพัก (ห้อง)
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => stepRoom(setRoomsA, -1)}
                aria-label={`ลดจำนวนห้อง ${settings.buildingAName}`}
                className="w-11 h-11 shrink-0 flex items-center justify-center bg-white border border-blue-200 rounded-lg text-blue-800 hover:bg-blue-100 active:bg-blue-200 cursor-pointer"
              >
                <Minus className="w-4 h-4" />
              </button>
              <input
                id="rooms-a"
                type="number"
                inputMode="numeric"
                min={0}
                step={1}
                value={roomsA}
                onChange={(e) => setRoomsA(e.target.value)}
                onFocus={(e) => e.target.select()}
                className="w-full h-11 px-3 bg-white border border-blue-300 rounded-lg text-center text-lg font-semibold font-mono tabular-nums text-blue-950 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <button
                type="button"
                onClick={() => stepRoom(setRoomsA, 1)}
                aria-label={`เพิ่มจำนวนห้อง ${settings.buildingAName}`}
                className="w-11 h-11 shrink-0 flex items-center justify-center bg-white border border-blue-200 rounded-lg text-blue-800 hover:bg-blue-100 active:bg-blue-200 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="elec-a" className="block text-sm font-medium text-blue-950 mb-1.5">
              ค่าไฟ {settings.buildingAName} (บาท)
            </label>
            <input
              id="elec-a"
              type="number"
              inputMode="decimal"
              min={0}
              step="0.01"
              placeholder="0.00"
              value={electricA}
              onChange={(e) => setElectricA(e.target.value)}
              className="w-full h-11 px-3.5 bg-white border border-blue-300 rounded-lg text-right text-base font-semibold font-mono tabular-nums text-blue-950 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>

        {/* Building B (Emerald Theme) */}
        <div className="border border-emerald-300 rounded-xl p-4 sm:p-5 bg-emerald-50/80 space-y-4">
          <div className="flex items-center justify-between pb-2 border-b border-emerald-200/80">
            <div className="flex items-center gap-2.5">
              <span className="w-3 h-3 rounded-xs bg-emerald-600 inline-block" aria-hidden="true" />
              <h3 className="text-base font-bold text-emerald-950">{settings.buildingBName}</h3>
            </div>
            {settings.capacityB && (
              <span className="text-xs text-emerald-800 tabular-nums">
                ทั้งหมด {formatNumber(settings.capacityB)} ห้อง (
                {Math.round((parsedRoomsB / settings.capacityB) * 100)}%)
              </span>
            )}
          </div>

          <div>
            <label htmlFor="rooms-b" className="block text-sm font-medium text-emerald-950 mb-1.5">
              จำนวนห้องพัก (ห้อง)
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => stepRoom(setRoomsB, -1)}
                aria-label={`ลดจำนวนห้อง ${settings.buildingBName}`}
                className="w-11 h-11 shrink-0 flex items-center justify-center bg-white border border-emerald-200 rounded-lg text-emerald-800 hover:bg-emerald-100 active:bg-emerald-200 cursor-pointer"
              >
                <Minus className="w-4 h-4" />
              </button>
              <input
                id="rooms-b"
                type="number"
                inputMode="numeric"
                min={0}
                step={1}
                value={roomsB}
                onChange={(e) => setRoomsB(e.target.value)}
                onFocus={(e) => e.target.select()}
                className="w-full h-11 px-3 bg-white border border-emerald-300 rounded-lg text-center text-lg font-semibold font-mono tabular-nums text-emerald-950 focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
              <button
                type="button"
                onClick={() => stepRoom(setRoomsB, 1)}
                aria-label={`เพิ่มจำนวนห้อง ${settings.buildingBName}`}
                className="w-11 h-11 shrink-0 flex items-center justify-center bg-white border border-emerald-200 rounded-lg text-emerald-800 hover:bg-emerald-100 active:bg-emerald-200 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="elec-b" className="block text-sm font-medium text-emerald-950 mb-1.5">
              ค่าไฟ {settings.buildingBName} (บาท)
            </label>
            <input
              id="elec-b"
              type="number"
              inputMode="decimal"
              min={0}
              step="0.01"
              placeholder="0.00"
              value={electricB}
              onChange={(e) => setElectricB(e.target.value)}
              className="w-full h-11 px-3.5 bg-white border border-emerald-300 rounded-lg text-right text-base font-semibold font-mono tabular-nums text-emerald-950 focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>
        </div>
      </div>

      {/* Live Preview Summary */}
      <div className="border-t border-b border-slate-200 py-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <div className="text-xs text-slate-500">รวมห้องพักทั้ง 2 ตึก</div>
          <div className="text-xl font-bold text-slate-900 tabular-nums mt-0.5">
            {formatNumber(totalRooms)} ห้อง
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-500">ยอดค่าไฟรวมประจำเดือน</div>
          <div className="text-xl font-bold text-amber-700 tabular-nums mt-0.5">
            {formatCurrency(computedElectricTotal, 2)} บาท
          </div>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-3"
        >
          {errorMsg}
        </div>
      )}

      {savedSuccessText && (
        <div
          role="status"
          className="flex items-center gap-2 text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-4 py-3"
        >
          <Check className="w-4 h-4 shrink-0 text-emerald-700" aria-hidden="true" />
          <span>{savedSuccessText}</span>
        </div>
      )}

      {/* Action Buttons */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-3 pt-1">
        <button
          type="button"
          disabled={saving}
          onClick={(e) => handleSubmit(e, true)}
          className="px-5 py-3 text-sm font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap min-h-[46px] disabled:opacity-50"
        >
          บันทึกและไปเดือนถัดไป
        </button>
        <button
          type="submit"
          disabled={saving}
          className="px-6 py-3 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap min-h-[46px] disabled:opacity-50"
        >
          {saving
            ? 'กำลังบันทึก...'
            : existingForSelected
              ? 'อัปเดตข้อมูลเดือนนี้'
              : 'บันทึกข้อมูลเดือนนี้'}
        </button>
      </div>
    </form>
  );
};
