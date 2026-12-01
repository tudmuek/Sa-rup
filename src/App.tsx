import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Printer, Plus } from 'lucide-react';
import {
  BuildingSettings,
  DatabaseStorageStats,
  DEFAULT_SETTINGS,
  formatCurrency,
  formatDecimal,
  formatNumber,
  formatThaiMonthYear,
  getCostPerRoom,
  getTotalRooms,
  MonthlyRecord,
  MonthlyRecordInput,
  toBuddhistYear,
} from './types/records';
import { localDb } from './db/localDatabase';
import { ComparisonCharts } from './components/ComparisonCharts';
import { RecordForm } from './components/RecordForm';
import { HistoryTable } from './components/HistoryTable';
import { BackupSettingsView } from './components/BackupSettingsView';

type ActiveTab = 'overview' | 'entry' | 'history' | 'backup';
type TimeRangeFilter = '6m' | '12m' | 'all';

export default function App() {
  const [loading, setLoading] = useState(true);
  const [records, setRecords] = useState<MonthlyRecord[]>([]);
  const [settings, setSettings] = useState<BuildingSettings>(DEFAULT_SETTINGS);
  const [storageStats, setStorageStats] = useState<DatabaseStorageStats>({
    engine: 'IndexedDB + LocalMirror',
    persistentGranted: false,
    recordCount: 0,
    lastUpdatedAt: null,
    checksumValid: true,
  });

  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [editingRecord, setEditingRecord] = useState<MonthlyRecord | null>(null);
  const [rangeFilter, setRangeFilter] = useState<TimeRangeFilter>('12m');
  const [yearFilter, setYearFilter] = useState<string>('all');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await localDb.initialize();
        if (cancelled) return;
        setRecords(res.records);
        setSettings(res.settings);
        setStorageStats(res.stats);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const refreshStats = useCallback((nextRecords: MonthlyRecord[]) => {
    setStorageStats(localDb.getStorageStats(nextRecords));
  }, []);

  const handleSaveRecord = useCallback(
    async (input: MonthlyRecordInput, moveToNextMonth: boolean) => {
      const updated = await localDb.upsertRecord(input, records, settings);
      setRecords(updated);
      refreshStats(updated);
      if (!moveToNextMonth) {
        setEditingRecord(null);
      }
    },
    [records, settings, refreshStats],
  );

  const handleDeleteRecord = useCallback(
    async (id: string) => {
      const updated = await localDb.deleteRecord(id, records, settings);
      setRecords(updated);
      refreshStats(updated);
    },
    [records, settings, refreshStats],
  );

  const handleRestoreBackup = useCallback(
    async (nextRecords: MonthlyRecord[], nextSettings: BuildingSettings) => {
      const res = await localDb.replaceAllData(nextRecords, nextSettings);
      setRecords(res.records);
      setSettings(res.settings);
      refreshStats(res.records);
    },
    [refreshStats],
  );

  const handleOpenNewEntry = () => {
    setEditingRecord(null);
    setActiveTab('entry');
  };

  const handleEditRecord = (rec: MonthlyRecord) => {
    setEditingRecord(rec);
    setActiveTab('entry');
  };

  const availableYears = useMemo(() => {
    return Array.from(new Set(records.map((r) => r.year))).sort((a, b) => b - a);
  }, [records]);

  const filteredChartRecords = useMemo(() => {
    const byYear =
      yearFilter === 'all'
        ? records
        : records.filter((r) => String(r.year) === yearFilter);

    if (yearFilter !== 'all') {
      return byYear;
    }

    if (rangeFilter === '6m') return byYear.slice(-6);
    if (rangeFilter === '12m') return byYear.slice(-12);
    return byYear;
  }, [records, yearFilter, rangeFilter]);

  const kpiSummary = useMemo(() => {
    if (filteredChartRecords.length === 0) {
      return null;
    }
    const latest = filteredChartRecords[filteredChartRecords.length - 1];
    const prev =
      filteredChartRecords.length > 1
        ? filteredChartRecords[filteredChartRecords.length - 2]
        : null;

    const latestRooms = getTotalRooms(latest);
    const prevRooms = prev ? getTotalRooms(prev) : null;
    const roomDelta = prevRooms !== null ? latestRooms - prevRooms : null;

    const elecDelta = prev ? latest.electricTotal - prev.electricTotal : null;
    const latestPerRoom = getCostPerRoom(latest);

    let totalRoomsSum = 0;
    let totalRoomsA = 0;
    let totalRoomsB = 0;
    let totalElecSum = 0;
    for (const r of filteredChartRecords) {
      totalRoomsA += r.roomsA;
      totalRoomsB += r.roomsB;
      totalRoomsSum += getTotalRooms(r);
      totalElecSum += r.electricTotal;
    }

    const count = filteredChartRecords.length;
    const avgRoomsA = totalRoomsA / count;
    const avgRoomsB = totalRoomsB / count;
    const avgElecPerMonth = totalElecSum / count;
    const avgPerRoomPeriod = totalRoomsSum > 0 ? totalElecSum / totalRoomsSum : 0;

    return {
      latest,
      latestRooms,
      roomDelta,
      elecDelta,
      latestPerRoom,
      avgRoomsA,
      avgRoomsB,
      avgElecPerMonth,
      avgPerRoomPeriod,
      count,
    };
  }, [filteredChartRecords]);

  const navItems: { id: ActiveTab; label: string }[] = [
    { id: 'overview', label: 'ภาพรวมและกราฟ' },
    { id: 'entry', label: 'บันทึกข้อมูล' },
    { id: 'history', label: 'ประวัติย้อนหลัง' },
    { id: 'backup', label: 'สำรองข้อมูล' },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Top Bar (3-zone contract) */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30 no-print">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Brand wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className="text-base sm:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer text-left"
          >
            บันทึกห้องพักและค่าไฟ
          </button>

          {/* Zone 2: 4 single-line text nav links (visible on tablet landscape & desktop) */}
          <nav
            className="hidden md:flex items-center gap-6 text-sm font-medium"
            aria-label="เมนูหลัก"
          >
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (item.id !== 'entry') setEditingRecord(null);
                    setActiveTab(item.id);
                  }}
                  className={`py-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'border-blue-700 text-slate-900 font-semibold'
                      : 'border-transparent text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary CTA */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={handleOpenNewEntry}
              className="px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer min-h-[40px]"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>บันทึกเดือนใหม่</span>
            </button>
          </div>
        </div>

        {/* Compact single-row tab strip for mobile / tablet portrait (< md) */}
        <nav
          className="md:hidden border-t border-slate-100 bg-white px-2 flex items-center justify-around overflow-x-auto"
          aria-label="เมนูหลักมือถือ"
        >
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.id !== 'entry') setEditingRecord(null);
                  setActiveTab(item.id);
                }}
                className={`px-3 py-2.5 text-xs font-medium border-b-2 whitespace-nowrap shrink-0 cursor-pointer min-h-[42px] ${
                  active
                    ? 'border-blue-700 text-blue-800 font-semibold'
                    : 'border-transparent text-slate-600'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        {loading ? (
          <div className="space-y-6" aria-busy="true" aria-label="กำลังโหลดข้อมูล">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {[0, 1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="bg-white border border-slate-200 rounded-xl p-5 h-28 animate-pulse"
                />
              ))}
            </div>
            <div className="bg-white border border-slate-200 rounded-xl h-80 animate-pulse" />
          </div>
        ) : (
          <>
            {/* TAB 1: OVERVIEW & COMPARISON CHARTS */}
            {activeTab === 'overview' && (
              <div className="space-y-6">
                {records.length === 0 ? (
                  <div className="bg-white border border-slate-200 rounded-xl p-8 sm:p-12 text-center space-y-5">
                    <div className="max-w-lg mx-auto space-y-2.5">
                      <h1 className="text-2xl font-bold text-slate-900 text-balance">
                        เริ่มต้นบันทึกจำนวนห้องพักและค่าไฟรายเดือน
                      </h1>
                      <p className="text-sm sm:text-base text-slate-600">
                        บันทึกจำนวนห้องพักของ {settings.buildingAName} และ {settings.buildingBName}{' '}
                        พร้อมยอดค่าไฟแต่ละเดือน เพื่อดูกราฟเปรียบเทียบและตรวจสอบสถิติย้อนหลังได้ทันที
                        ข้อมูลทั้งหมดจะเก็บไว้อย่างปลอดภัยภายในเครื่องของคุณ
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                      <button
                        type="button"
                        onClick={handleOpenNewEntry}
                        className="px-6 py-3 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors cursor-pointer min-h-[46px]"
                      >
                        บันทึกข้อมูลเดือนแรก
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveTab('backup')}
                        className="px-5 py-3 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer min-h-[46px]"
                      >
                        กู้คืนจากไฟล์สำรอง
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    {/* Workspace Filter Toolbar */}
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                      <div>
                        <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
                          สรุปจำนวนห้องพักและค่าไฟโรงแรมภัคสินา
                        </h1>
                        <p className="text-sm text-slate-500 mt-0.5">
                          {settings.buildingAName} และ {settings.buildingBName}
                          <span aria-hidden="true"> · </span>
                          บันทึกทั้งหมด {records.length} เดือน
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5 no-print">
                        {/* Year selector */}
                        <select
                          aria-label="กรองตามปี พ.ศ."
                          value={yearFilter}
                          onChange={(e) => setYearFilter(e.target.value)}
                          className="h-10 px-3 bg-white border border-slate-300 rounded-lg text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600 cursor-pointer"
                        >
                          <option value="all">ทุกปี (ตามช่วงเวลา)</option>
                          {availableYears.map((y) => (
                            <option key={y} value={String(y)}>
                              เฉพาะปี พ.ศ. {toBuddhistYear(y)}
                            </option>
                          ))}
                        </select>

                        {/* Range segmented buttons (active when yearFilter === 'all') */}
                        {yearFilter === 'all' && (
                          <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
                            {(
                              [
                                { id: '6m', label: '6 เดือน' },
                                { id: '12m', label: '12 เดือน' },
                                { id: 'all', label: 'ทั้งหมด' },
                              ] as const
                            ).map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => setRangeFilter(opt.id)}
                                className={`px-3 py-1.5 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer min-h-[34px] ${
                                  rangeFilter === opt.id
                                    ? 'bg-white text-slate-900 shadow-xs'
                                    : 'text-slate-600 hover:text-slate-900'
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        )}

                        <button
                          type="button"
                          onClick={() => window.print()}
                          className="h-10 px-3.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-sm font-medium rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                        >
                          <Printer className="w-4 h-4" aria-hidden="true" />
                          <span>พิมพ์รายงาน</span>
                        </button>
                      </div>
                    </div>

                    {/* 3-Column KPI Strip */}
                    {kpiSummary && (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <div className="bg-white border border-slate-200 rounded-xl p-5">
                          <div className="text-xs text-slate-500">
                            ห้องพักล่าสุด ({formatThaiMonthYear(kpiSummary.latest.year, kpiSummary.latest.month, true)})
                          </div>
                          <div className="text-2xl font-bold text-slate-900 tabular-nums mt-1">
                            {formatNumber(kpiSummary.latestRooms)} ห้อง
                          </div>
                          <div className="text-xs text-slate-600 tabular-nums mt-1.5">
                            {settings.buildingAName} {formatNumber(kpiSummary.latest.roomsA)} ·{' '}
                            {settings.buildingBName} {formatNumber(kpiSummary.latest.roomsB)}
                            {kpiSummary.roomDelta !== null && kpiSummary.roomDelta !== 0 && (
                              <span
                                className={
                                  kpiSummary.roomDelta > 0
                                    ? ' text-emerald-700 font-medium'
                                    : ' text-amber-700 font-medium'
                                }
                              >
                                {' '}
                                ({kpiSummary.roomDelta > 0 ? '+' : ''}
                                {kpiSummary.roomDelta})
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="bg-white border border-slate-200 rounded-xl p-5">
                          <div className="text-xs text-slate-500">
                            ค่าไฟล่าสุด ({formatThaiMonthYear(kpiSummary.latest.year, kpiSummary.latest.month, true)})
                          </div>
                          <div className="text-2xl font-bold text-amber-700 tabular-nums mt-1">
                            {formatCurrency(kpiSummary.latest.electricTotal, 0)} บาท
                          </div>
                          <div className="text-xs text-slate-600 tabular-nums mt-1.5">
                            {kpiSummary.elecDelta === null
                              ? 'เดือนแรกในช่วงที่เลือก'
                              : kpiSummary.elecDelta === 0
                                ? 'เท่ากับเดือนก่อนหน้า'
                                : `${kpiSummary.elecDelta > 0 ? 'เพิ่มขึ้น +' : 'ลดลง '}${formatCurrency(kpiSummary.elecDelta, 0)} บาท จากเดือนก่อน`}
                          </div>
                        </div>

                        <div className="bg-white border border-slate-200 rounded-xl p-5">
                          <div className="text-xs text-slate-500">
                            เฉลี่ยต่อเดือน ({kpiSummary.count} เดือนที่แสดง)
                          </div>
                          <div className="text-2xl font-bold text-slate-900 tabular-nums mt-1">
                            {formatCurrency(kpiSummary.avgElecPerMonth, 0)} บาท
                          </div>
                          <div className="text-xs text-slate-600 tabular-nums mt-1.5">
                            เฉลี่ย {settings.buildingAName} {formatDecimal(kpiSummary.avgRoomsA, 1)} ·{' '}
                            {settings.buildingBName} {formatDecimal(kpiSummary.avgRoomsB, 1)} ห้อง
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Comparison Charts */}
                    <ComparisonCharts
                      records={filteredChartRecords}
                      settings={settings}
                      onEditRecord={handleEditRecord}
                    />
                  </>
                )}
              </div>
            )}

            {/* TAB 2: ENTRY FORM */}
            {activeTab === 'entry' && (
              <div className="max-w-4xl mx-auto">
                <RecordForm
                  records={records}
                  settings={settings}
                  editingRecord={editingRecord}
                  onSave={handleSaveRecord}
                  onCancelEdit={
                    editingRecord
                      ? () => {
                          setEditingRecord(null);
                          setActiveTab('overview');
                        }
                      : undefined
                  }
                />
              </div>
            )}

            {/* TAB 3: HISTORY TABLE */}
            {activeTab === 'history' && (
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div>
                    <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
                      ประวัติข้อมูลห้องพักและค่าไฟย้อนหลัง
                    </h1>
                    <p className="text-sm text-slate-500 mt-0.5">
                      ค้นหา กรองตามปี พ.ศ. หรือกดแก้ไขข้อมูลรายเดือนได้ทันที
                    </p>
                  </div>
                </div>
                <HistoryTable
                  records={records}
                  settings={settings}
                  onEdit={handleEditRecord}
                  onDelete={handleDeleteRecord}
                  onGoToEntry={handleOpenNewEntry}
                />
              </div>
            )}

            {/* TAB 4: BACKUP */}
            {activeTab === 'backup' && (
              <div className="max-w-4xl mx-auto space-y-4">
                <div>
                  <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
                    การสำรองข้อมูลและส่งออกรายงาน
                  </h1>
                  <p className="text-sm text-slate-500 mt-0.5">
                    ตรวจสอบสถานะฐานข้อมูลในเครื่อง ส่งออกตาราง Excel และสำรองหรือกู้คืนข้อมูล
                  </p>
                </div>
                <BackupSettingsView
                  records={records}
                  settings={settings}
                  storageStats={storageStats}
                  onRestoreBackup={handleRestoreBackup}
                />
              </div>
            )}
          </>
        )}
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200 bg-white py-4 px-4 sm:px-6 lg:px-8 text-xs text-slate-500 no-print">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2">
          <span>
            ข้อมูลถูกจัดเก็บในฐานข้อมูลภายในเครื่อง ({records.length} เดือน)
          </span>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className="hover:text-slate-800 cursor-pointer"
            >
              ดูประวัติย้อนหลัง
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('backup')}
              className="hover:text-slate-800 cursor-pointer"
            >
              สำรองข้อมูล
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
