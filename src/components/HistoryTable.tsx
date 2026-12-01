import React, { useMemo, useState } from 'react';
import { Pencil, Trash2, Search, ArrowUpDown } from 'lucide-react';
import {
  BuildingSettings,
  formatCurrency,
  formatDecimal,
  formatNumber,
  formatThaiMonthYear,
  getCostPerRoom,
  getTotalRooms,
  MonthlyRecord,
  toBuddhistYear,
} from '../types/records';

interface HistoryTableProps {
  records: MonthlyRecord[];
  settings: BuildingSettings;
  onEdit: (record: MonthlyRecord) => void;
  onDelete: (id: string) => Promise<void>;
  onGoToEntry: () => void;
}

export const HistoryTable: React.FC<HistoryTableProps> = ({
  records,
  settings,
  onEdit,
  onDelete,
  onGoToEntry,
}) => {
  const [selectedYear, setSelectedYear] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortDesc, setSortDesc] = useState(true);
  const [confirmDeleteRecord, setConfirmDeleteRecord] = useState<MonthlyRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const availableYears = useMemo(() => {
    const years = Array.from(new Set(records.map((r) => r.year))).sort((a, b) => b - a);
    return years;
  }, [records]);

  const sortedChronological = useMemo(() => {
    return [...records].sort((a, b) => a.id.localeCompare(b.id));
  }, [records]);

  const prevMonthMap = useMemo(() => {
    const map = new Map<string, MonthlyRecord>();
    for (let i = 1; i < sortedChronological.length; i++) {
      map.set(sortedChronological[i].id, sortedChronological[i - 1]);
    }
    return map;
  }, [sortedChronological]);

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = sortedChronological.filter((rec) => {
      if (selectedYear !== 'all' && String(rec.year) !== selectedYear) {
        return false;
      }
      if (!q) return true;
      const monthLabel = formatThaiMonthYear(rec.year, rec.month).toLowerCase();
      return monthLabel.includes(q) || rec.note.toLowerCase().includes(q) || rec.id.includes(q);
    });

    return sortDesc ? [...list].reverse() : list;
  }, [sortedChronological, selectedYear, searchQuery, sortDesc]);

  const summary = useMemo(() => {
    if (filteredRecords.length === 0) {
      return {
        avgRoomsA: 0,
        avgRoomsB: 0,
        avgTotalRooms: 0,
        totalElectric: 0,
        avgElectric: 0,
        avgPerRoom: 0,
      };
    }
    let sumRoomsA = 0;
    let sumRoomsB = 0;
    let sumElec = 0;
    for (const r of filteredRecords) {
      sumRoomsA += r.roomsA;
      sumRoomsB += r.roomsB;
      sumElec += r.electricTotal;
    }
    const count = filteredRecords.length;
    const sumTotalRooms = sumRoomsA + sumRoomsB;
    return {
      avgRoomsA: sumRoomsA / count,
      avgRoomsB: sumRoomsB / count,
      avgTotalRooms: sumTotalRooms / count,
      totalElectric: sumElec,
      avgElectric: sumElec / count,
      avgPerRoom: sumTotalRooms > 0 ? sumElec / sumTotalRooms : 0,
    };
  }, [filteredRecords]);

  const handleConfirmDelete = async () => {
    if (!confirmDeleteRecord) return;
    setDeleting(true);
    try {
      await onDelete(confirmDeleteRecord.id);
      setConfirmDeleteRecord(null);
    } finally {
      setDeleting(false);
    }
  };

  if (records.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-4">
        <h2 className="text-lg font-semibold text-slate-900">ยังไม่มีข้อมูลย้อนหลัง</h2>
        <p className="text-sm text-slate-500 max-w-md mx-auto">
          เมื่อคุณบันทึกจำนวนห้องพักและค่าไฟรายเดือนแล้ว ข้อมูลทั้งหมดจะเรียงลำดับให้ตรวจสอบย้อนหลังได้ที่นี่
        </p>
        <button
          type="button"
          onClick={onGoToEntry}
          className="px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors cursor-pointer min-h-[44px]"
        >
          เริ่มบันทึกข้อมูลเดือนแรก
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Filter & Search Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <label htmlFor="history-year-filter" className="text-sm text-slate-600 whitespace-nowrap">
              ปี พ.ศ.
            </label>
            <select
              id="history-year-filter"
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
              className="h-11 px-3 bg-white border border-slate-300 rounded-lg text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 cursor-pointer"
            >
              <option value="all">ทุกปี ({records.length} เดือน)</option>
              {availableYears.map((y) => (
                <option key={y} value={String(y)}>
                  พ.ศ. {toBuddhistYear(y)}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => setSortDesc((v) => !v)}
            className="h-11 px-3.5 inline-flex items-center gap-2 bg-slate-100 hover:bg-slate-200 text-slate-800 text-sm font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <ArrowUpDown className="w-4 h-4 text-slate-600" aria-hidden="true" />
            <span>{sortDesc ? 'เรียง: ล่าสุดก่อน' : 'เรียง: เก่าสุดก่อน'}</span>
          </button>
        </div>

        <div className="relative w-full md:w-72">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="ค้นหาเดือน เช่น มกราคม 2569..."
            aria-label="ค้นหาเดือน"
            className="w-full h-11 pl-10 pr-3.5 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>
      </div>

      {/* Desktop & Tablet Table View */}
      <div className="hidden md:block bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-3.5 px-4 whitespace-nowrap">เดือน / ปี</th>
                <th className="py-3.5 px-4 text-right whitespace-nowrap text-blue-800">
                  {settings.buildingAName} (ห้อง)
                </th>
                <th className="py-3.5 px-4 text-right whitespace-nowrap text-emerald-800">
                  {settings.buildingBName} (ห้อง)
                </th>
                <th className="py-3.5 px-4 text-right whitespace-nowrap">รวมห้อง</th>
                <th className="py-3.5 px-4 text-right whitespace-nowrap text-blue-800">
                  ค่าไฟ {settings.buildingAName}
                </th>
                <th className="py-3.5 px-4 text-right whitespace-nowrap text-emerald-800">
                  ค่าไฟ {settings.buildingBName}
                </th>
                <th className="py-3.5 px-4 text-right whitespace-nowrap text-amber-800">
                  ค่าไฟรวม (บาท)
                </th>
                <th className="py-3.5 px-4 text-right whitespace-nowrap">เฉลี่ย/ห้อง</th>
                <th className="py-3.5 px-4 text-right whitespace-nowrap no-print">จัดการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredRecords.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-500">
                    ไม่พบรายการที่ตรงกับเงื่อนไขการค้นหา
                  </td>
                </tr>
              ) : (
                filteredRecords.map((rec) => {
                  const totalRooms = getTotalRooms(rec);
                  const costPerRoom = getCostPerRoom(rec);
                  const prev = prevMonthMap.get(rec.id);
                  const elecDiff = prev ? rec.electricTotal - prev.electricTotal : null;

                  return (
                    <tr key={rec.id} className="hover:bg-slate-50/90 transition-colors">
                      <td className="py-3.5 px-4 font-medium text-slate-900 whitespace-nowrap">
                        {formatThaiMonthYear(rec.year, rec.month)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-blue-700 font-medium">
                        {formatNumber(rec.roomsA)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-emerald-700 font-medium">
                        {formatNumber(rec.roomsB)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {formatNumber(totalRooms)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-blue-700">
                        {rec.electricMode === 'split' ? formatCurrency(rec.electricA, 0) : '-'}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-emerald-700">
                        {rec.electricMode === 'split' ? formatCurrency(rec.electricB, 0) : '-'}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-amber-800 whitespace-nowrap">
                        <div>{formatCurrency(rec.electricTotal, 2)}</div>
                        {elecDiff !== null && Math.abs(elecDiff) >= 1 && (
                          <div
                            className={`text-[11px] font-normal ${
                              elecDiff > 0 ? 'text-amber-700' : 'text-emerald-700'
                            }`}
                          >
                            {elecDiff > 0 ? '+' : ''}
                            {formatCurrency(elecDiff, 0)}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-700">
                        {totalRooms > 0 ? formatDecimal(costPerRoom, 0) : '-'}
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap no-print">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onEdit(rec)}
                            aria-label={`แก้ไข ${formatThaiMonthYear(rec.year, rec.month)}`}
                            className="p-2.5 text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteRecord(rec)}
                            aria-label={`ลบ ${formatThaiMonthYear(rec.year, rec.month)}`}
                            className="p-2.5 text-slate-600 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            {filteredRecords.length > 0 && (
              <tfoot>
                <tr className="border-t-2 border-slate-200 bg-slate-50 text-xs sm:text-sm font-semibold text-slate-800">
                  <td className="py-3.5 px-4 whitespace-nowrap">
                    เฉลี่ย / รวม ({filteredRecords.length} เดือน)
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums text-blue-800">
                    เฉลี่ย {formatDecimal(summary.avgRoomsA, 1)}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums text-emerald-800">
                    เฉลี่ย {formatDecimal(summary.avgRoomsB, 1)}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                    เฉลี่ย {formatDecimal(summary.avgTotalRooms, 1)}
                  </td>
                  <td className="py-3.5 px-4 text-right text-slate-500 font-normal" colSpan={2}>
                    ค่าไฟเฉลี่ย {formatCurrency(summary.avgElectric, 0)} ฿/เดือน
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums text-amber-800">
                    รวม {formatCurrency(summary.totalElectric, 0)}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                    {formatDecimal(summary.avgPerRoom, 0)}
                  </td>
                  <td />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* Mobile Card List View (< md) */}
      <div className="md:hidden space-y-3">
        {filteredRecords.map((rec) => {
          const totalRooms = getTotalRooms(rec);
          const costPerRoom = getCostPerRoom(rec);
          return (
            <div
              key={rec.id}
              className="bg-white border border-slate-200 rounded-xl p-4 space-y-3"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold text-slate-900">
                  {formatThaiMonthYear(rec.year, rec.month)}
                </h3>
                <div className="flex items-center gap-1 no-print">
                  <button
                    type="button"
                    onClick={() => onEdit(rec)}
                    aria-label={`แก้ไข ${formatThaiMonthYear(rec.year, rec.month)}`}
                    className="w-10 h-10 flex items-center justify-center text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded-lg"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteRecord(rec)}
                    aria-label={`ลบ ${formatThaiMonthYear(rec.year, rec.month)}`}
                    className="w-10 h-10 flex items-center justify-center text-slate-600 hover:text-red-700 hover:bg-red-50 rounded-lg"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 text-sm border-t border-slate-100 pt-3">
                <div>
                  <div className="text-xs text-slate-500">{settings.buildingAName}</div>
                  <div className="font-semibold text-blue-700 tabular-nums">
                    {formatNumber(rec.roomsA)} ห้อง
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">{settings.buildingBName}</div>
                  <div className="font-semibold text-emerald-700 tabular-nums">
                    {formatNumber(rec.roomsB)} ห้อง
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">รวมห้อง</div>
                  <div className="font-semibold text-slate-900 tabular-nums">
                    {formatNumber(totalRooms)} ห้อง
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between text-sm border-t border-slate-100 pt-3">
                <div>
                  <span className="text-xs text-slate-500">ค่าไฟรวม: </span>
                  <span className="font-semibold text-amber-800 tabular-nums">
                    {formatCurrency(rec.electricTotal, 2)} บาท
                  </span>
                </div>
                <div className="text-xs text-slate-600 tabular-nums">
                  {totalRooms > 0 ? `${formatDecimal(costPerRoom, 0)} บาท/ห้อง` : '-'}
                </div>
              </div>

              {rec.note && <div className="text-xs text-slate-500">หมายเหตุ: {rec.note}</div>}
            </div>
          );
        })}
      </div>

      {/* Safe In-App Delete Confirmation Dialog */}
      {confirmDeleteRecord && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-dialog-title"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4 shadow-lg">
            <h3 id="delete-dialog-title" className="text-lg font-semibold text-slate-900">
              ยืนยันการลบข้อมูลประจำเดือน
            </h3>
            <p className="text-sm text-slate-600">
              คุณต้องการลบข้อมูลเดือน{' '}
              <strong className="text-slate-900">
                {formatThaiMonthYear(confirmDeleteRecord.year, confirmDeleteRecord.month)}
              </strong>{' '}
              ออกจากฐานข้อมูลในเครื่องใช่หรือไม่? การลบนี้ไม่สามารถย้อนกลับได้
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setConfirmDeleteRecord(null)}
                className="px-4 py-2.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer min-h-[42px]"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="px-4 py-2.5 text-sm font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors cursor-pointer min-h-[42px] disabled:opacity-50"
              >
                {deleting ? 'กำลังลบ...' : 'ยืนยันลบข้อมูล'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
