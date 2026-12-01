import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BuildingSettings,
  formatCurrency,
  formatDecimal,
  formatNumber,
  formatThaiMonthYear,
  getCostPerRoom,
  getTotalRooms,
  MonthlyRecord,
} from '../types/records';

interface ComparisonChartsProps {
  records: MonthlyRecord[];
  settings: BuildingSettings;
  onEditRecord?: (record: MonthlyRecord) => void;
}

type RoomChartMode = 'split' | 'total';
type ElectricChartMode = 'cost' | 'correlation' | 'perRoom';

function useContainerWidth(ref: React.RefObject<HTMLDivElement | null>): number {
  const [width, setWidth] = useState(720);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const update = () => {
      const next = Math.floor(el.getBoundingClientRect().width);
      if (next > 0) setWidth(next);
    };
    update();

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => update());
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [ref]);

  return width;
}

function niceTicks(maxValue: number, count = 4): number[] {
  if (maxValue <= 0) return [0, 10, 20, 30, 40];
  const rawStep = maxValue / count;
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const normalized = rawStep / magnitude;
  let niceNormalized = 1;
  if (normalized <= 1) niceNormalized = 1;
  else if (normalized <= 2) niceNormalized = 2;
  else if (normalized <= 2.5) niceNormalized = 2.5;
  else if (normalized <= 5) niceNormalized = 5;
  else niceNormalized = 10;

  const step = niceNormalized * magnitude;
  const top = Math.ceil(maxValue / step) * step;
  const ticks: number[] = [];
  for (let v = 0; v <= top + step * 0.001; v += step) {
    ticks.push(Math.round(v * 100) / 100);
  }
  return ticks;
}

function formatCompactBaht(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 10_000) return `${Math.round(value / 1000)}k`;
  if (value >= 1_000) return `${(value / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  return String(Math.round(value));
}

export const ComparisonCharts: React.FC<ComparisonChartsProps> = ({
  records,
  settings,
  onEditRecord,
}) => {
  const [roomMode, setRoomMode] = useState<RoomChartMode>('split');
  const [electricMode, setElectricMode] = useState<ElectricChartMode>('cost');
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  const roomWrapRef = useRef<HTMLDivElement>(null);
  const electricWrapRef = useRef<HTMLDivElement>(null);

  const roomChartWidth = useContainerWidth(roomWrapRef);
  const electricChartWidth = useContainerWidth(electricWrapRef);

  const selectedIdx = useMemo(() => {
    if (records.length === 0) return null;
    if (activeIndex !== null && activeIndex >= 0 && activeIndex < records.length) {
      return activeIndex;
    }
    return records.length - 1;
  }, [activeIndex, records.length]);

  const selectedRecord = selectedIdx !== null ? records[selectedIdx] : null;
  const prevSelectedRecord =
    selectedIdx !== null && selectedIdx > 0 ? records[selectedIdx - 1] : null;

  if (records.length === 0) {
    return null;
  }

  // Geometry constants
  const chartHeight = 310;
  const padTop = 24;
  const padBottom = 42;
  const padLeft = 56;
  const padRight = electricMode === 'correlation' ? 62 : 24;

  // --- ROOM CHART CALCULATIONS ---
  const roomPlotWidth = Math.max(240, roomChartWidth - padLeft - 24);
  const roomPlotHeight = chartHeight - padTop - padBottom;
  const maxRoomVal = useMemo(() => {
    let max = 0;
    for (const r of records) {
      const val = roomMode === 'split' ? Math.max(r.roomsA, r.roomsB) : getTotalRooms(r);
      if (val > max) max = val;
    }
    return Math.max(max, 4);
  }, [records, roomMode]);
  const roomTicks = useMemo(() => niceTicks(maxRoomVal, 4), [maxRoomVal]);
  const roomTop = roomTicks[roomTicks.length - 1] || 10;

  // --- ELECTRIC CHART CALCULATIONS ---
  const elecPlotWidth = Math.max(240, electricChartWidth - padLeft - padRight);
  const elecPlotHeight = chartHeight - padTop - padBottom;

  const maxElecVal = useMemo(() => {
    let max = 0;
    for (const r of records) {
      const val = electricMode === 'perRoom' ? getCostPerRoom(r) : r.electricTotal;
      if (val > max) max = val;
    }
    return Math.max(max, 100);
  }, [records, electricMode]);

  const elecTicks = useMemo(() => niceTicks(maxElecVal, 4), [maxElecVal]);
  const elecTop = elecTicks[elecTicks.length - 1] || 1000;

  const maxTotalRoomsForCorr = useMemo(() => {
    let max = 0;
    for (const r of records) {
      const t = getTotalRooms(r);
      if (t > max) max = t;
    }
    return Math.max(max, 4);
  }, [records]);
  const corrRoomTicks = useMemo(() => niceTicks(maxTotalRoomsForCorr, 4), [maxTotalRoomsForCorr]);
  const corrRoomTop = corrRoomTicks[corrRoomTicks.length - 1] || 10;

  const labelEveryN = records.length > 18 ? 3 : records.length > 11 ? 2 : 1;

  const renderDeltaText = (curr: number, prev: number | null, unit: string, isCurrency = false) => {
    if (prev === null) return null;
    const diff = curr - prev;
    if (Math.abs(diff) < 0.01) {
      return <span className="text-slate-500">เท่าเดิมจากเดือนก่อน</span>;
    }
    const sign = diff > 0 ? '+' : '';
    const formatted = isCurrency ? formatCurrency(diff, 0) : formatNumber(diff);
    return (
      <span className={diff > 0 ? 'text-amber-700 font-medium' : 'text-emerald-700 font-medium'}>
        {sign}
        {formatted} {unit} จากเดือนก่อน
      </span>
    );
  };

  return (
    <div className="space-y-6">
      {/* Interactive Selected Month Inspector Bar (Crucial for Tablet Touch & Exact Reading) */}
      {selectedRecord && (
        <div className="bg-white border border-slate-200 rounded-xl px-5 py-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="text-xs font-medium text-slate-500">รายละเอียดเดือนที่เลือก</span>
            <h3 className="text-lg font-semibold text-slate-900">
              {formatThaiMonthYear(selectedRecord.year, selectedRecord.month)}
            </h3>
            {onEditRecord && (
              <button
                type="button"
                onClick={() => onEditRecord(selectedRecord)}
                className="text-sm font-medium text-blue-700 hover:text-blue-800 underline underline-offset-4 cursor-pointer min-h-[36px] inline-flex items-center"
              >
                แก้ไขเดือนนี้
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 lg:gap-8 text-sm">
            <div>
              <div className="text-xs text-slate-500">{settings.buildingAName}</div>
              <div className="font-semibold text-blue-700 tabular-nums mt-0.5">
                {formatNumber(selectedRecord.roomsA)} ห้อง
                {selectedRecord.electricMode === 'split' && (
                  <span className="text-slate-500 font-normal">
                    {' '}
                    · {formatCurrency(selectedRecord.electricA)} ฿
                  </span>
                )}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">{settings.buildingBName}</div>
              <div className="font-semibold text-emerald-700 tabular-nums mt-0.5">
                {formatNumber(selectedRecord.roomsB)} ห้อง
                {selectedRecord.electricMode === 'split' && (
                  <span className="text-slate-500 font-normal">
                    {' '}
                    · {formatCurrency(selectedRecord.electricB)} ฿
                  </span>
                )}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">รวมห้องพัก</div>
              <div className="font-semibold text-slate-900 tabular-nums mt-0.5">
                {formatNumber(getTotalRooms(selectedRecord))} ห้อง
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">ค่าไฟรวม / เฉลี่ยต่อห้อง</div>
              <div className="font-semibold text-amber-700 tabular-nums mt-0.5">
                {formatCurrency(selectedRecord.electricTotal)} ฿
                <span className="text-slate-500 font-normal">
                  {' '}
                  · {formatCurrency(getCostPerRoom(selectedRecord), 0)} ฿/ห้อง
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Chart 1: Room Occupancy Comparison (Building A vs Building B) */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-5">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              กราฟเปรียบเทียบจำนวนห้องพักรายเดือน
            </h2>
            <p className="text-sm text-slate-500 mt-0.5">
              เปรียบเทียบระหว่าง {settings.buildingAName} และ {settings.buildingBName} · แตะหรือชี้ที่แท่งกราฟเพื่อดูตัวเลขละเอียด
            </p>
          </div>

          <div
            className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start sm:self-auto"
            role="tablist"
            aria-label="มุมมองกราฟห้องพัก"
          >
            <button
              type="button"
              onClick={() => setRoomMode('split')}
              className={`px-3.5 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[40px] ${
                roomMode === 'split'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              เทียบ {settings.buildingAName} / {settings.buildingBName}
            </button>
            <button
              type="button"
              onClick={() => setRoomMode('total')}
              className={`px-3.5 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[40px] ${
                roomMode === 'total'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              ยอดรวมห้องพัก
            </button>
          </div>
        </div>

        {/* Legend */}
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs sm:text-sm text-slate-600 mb-3">
          {roomMode === 'split' ? (
            <>
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-xs bg-blue-600 inline-block" aria-hidden="true" />
                <span>{settings.buildingAName} (ห้อง)</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-xs bg-emerald-600 inline-block" aria-hidden="true" />
                <span>{settings.buildingBName} (ห้อง)</span>
              </div>
            </>
          ) : (
            <div className="flex items-center gap-2">
              <span className="w-3 h-3 rounded-xs bg-slate-800 inline-block" aria-hidden="true" />
              <span>รวมจำนวนห้องพักทั้งหมด (ห้อง)</span>
            </div>
          )}
        </div>

        <div ref={roomWrapRef} className="w-full overflow-hidden">
          <svg
            width={roomChartWidth}
            height={chartHeight}
            viewBox={`0 0 ${roomChartWidth} ${chartHeight}`}
            className="select-none"
            role="img"
            aria-label="กราฟเปรียบเทียบจำนวนห้องพักรายเดือน"
          >
            {/* Horizontal grid lines & Y axis */}
            {roomTicks.map((tick) => {
              const y = padTop + roomPlotHeight - (tick / roomTop) * roomPlotHeight;
              return (
                <g key={tick}>
                  <line
                    x1={padLeft}
                    y1={y}
                    x2={padLeft + roomPlotWidth}
                    y2={y}
                    stroke="#E2E8F0"
                    strokeWidth={1}
                    strokeDasharray={tick === 0 ? undefined : '3 3'}
                  />
                  <text
                    x={padLeft - 10}
                    y={y + 4}
                    textAnchor="end"
                    className="fill-slate-500 text-[11px] font-mono tabular-nums"
                  >
                    {formatNumber(tick)}
                  </text>
                </g>
              );
            })}

            {/* Bars */}
            {records.map((rec, idx) => {
              const slotW = roomPlotWidth / records.length;
              const slotX = padLeft + idx * slotW;
              const centerX = slotX + slotW / 2;
              const isSelected = selectedIdx === idx;

              const barAreaW = Math.min(48, Math.max(14, slotW * 0.68));
              const gap = roomMode === 'split' ? Math.max(2, Math.min(6, barAreaW * 0.12)) : 0;
              const singleBarW =
                roomMode === 'split' ? (barAreaW - gap) / 2 : Math.min(44, barAreaW);

              const yA = padTop + roomPlotHeight - (rec.roomsA / roomTop) * roomPlotHeight;
              const hA = (rec.roomsA / roomTop) * roomPlotHeight;

              const yB = padTop + roomPlotHeight - (rec.roomsB / roomTop) * roomPlotHeight;
              const hB = (rec.roomsB / roomTop) * roomPlotHeight;

              const totalR = getTotalRooms(rec);
              const yT = padTop + roomPlotHeight - (totalR / roomTop) * roomPlotHeight;
              const hT = (totalR / roomTop) * roomPlotHeight;

              const showXLabel = idx % labelEveryN === 0 || idx === records.length - 1;

              return (
                <g
                  key={rec.id}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => setActiveIndex(idx)}
                  className="cursor-pointer"
                >
                  {/* Hover/tap hit target */}
                  <rect
                    x={slotX}
                    y={padTop}
                    width={slotW}
                    height={roomPlotHeight}
                    fill={isSelected ? '#F1F5F9' : 'transparent'}
                    rx={6}
                  />

                  {roomMode === 'split' ? (
                    <>
                      <rect
                        x={centerX - singleBarW - gap / 2}
                        y={yA}
                        width={singleBarW}
                        height={Math.max(2, hA)}
                        rx={3}
                        fill={isSelected ? '#1D4ED8' : '#2563EB'}
                      />
                      <rect
                        x={centerX + gap / 2}
                        y={yB}
                        width={singleBarW}
                        height={Math.max(2, hB)}
                        rx={3}
                        fill={isSelected ? '#047857' : '#059669'}
                      />
                      {records.length <= 12 && slotW >= 44 && (
                        <>
                          <text
                            x={centerX - singleBarW / 2 - gap / 2}
                            y={Math.max(padTop + 10, yA - 5)}
                            textAnchor="middle"
                            className="fill-blue-800 text-[10px] font-mono font-medium tabular-nums"
                          >
                            {rec.roomsA}
                          </text>
                          <text
                            x={centerX + singleBarW / 2 + gap / 2}
                            y={Math.max(padTop + 10, yB - 5)}
                            textAnchor="middle"
                            className="fill-emerald-800 text-[10px] font-mono font-medium tabular-nums"
                          >
                            {rec.roomsB}
                          </text>
                        </>
                      )}
                    </>
                  ) : (
                    <>
                      <rect
                        x={centerX - singleBarW / 2}
                        y={yT}
                        width={singleBarW}
                        height={Math.max(2, hT)}
                        rx={4}
                        fill={isSelected ? '#0F172A' : '#334155'}
                      />
                      {records.length <= 14 && slotW >= 36 && (
                        <text
                          x={centerX}
                          y={Math.max(padTop + 10, yT - 5)}
                          textAnchor="middle"
                          className="fill-slate-800 text-[11px] font-mono font-semibold tabular-nums"
                        >
                          {totalR}
                        </text>
                      )}
                    </>
                  )}

                  {showXLabel && (
                    <text
                      x={centerX}
                      y={chartHeight - 14}
                      textAnchor="middle"
                      className={`text-[11px] tabular-nums ${
                        isSelected ? 'fill-slate-900 font-semibold' : 'fill-slate-500'
                      }`}
                    >
                      {formatThaiMonthYear(rec.year, rec.month, true)}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        </div>

        {selectedRecord && (
          <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <div>
              <span className="font-medium text-slate-800">
                {formatThaiMonthYear(selectedRecord.year, selectedRecord.month)}
              </span>
              <span aria-hidden="true"> · </span>
              <span className="tabular-nums">
                รวม {formatNumber(getTotalRooms(selectedRecord))} ห้อง (
                {settings.buildingAName} {formatNumber(selectedRecord.roomsA)} /{' '}
                {settings.buildingBName} {formatNumber(selectedRecord.roomsB)})
              </span>
            </div>
            <div className="tabular-nums">
              {renderDeltaText(
                getTotalRooms(selectedRecord),
                prevSelectedRecord ? getTotalRooms(prevSelectedRecord) : null,
                'ห้อง',
              )}
            </div>
          </div>
        )}
      </section>

      {/* Chart 2: Electricity Cost & Room Correlation */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 mb-5">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              กราฟเปรียบเทียบค่าไฟรายเดือน
            </h2>
            <p className="text-sm text-slate-500 mt-0.5">
              ติดตามยอดค่าไฟเทียบกับจำนวนห้องพัก เพื่อดูความสอดคล้องและค่าไฟเฉลี่ยต่อห้อง
            </p>
          </div>

          <div
            className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg self-start lg:self-auto"
            role="tablist"
            aria-label="มุมมองกราฟค่าไฟ"
          >
            <button
              type="button"
              onClick={() => setElectricMode('cost')}
              className={`px-3 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[40px] ${
                electricMode === 'cost'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              ยอดค่าไฟ (บาท)
            </button>
            <button
              type="button"
              onClick={() => setElectricMode('correlation')}
              className={`px-3 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[40px] ${
                electricMode === 'correlation'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              เทียบห้องพัก vs ค่าไฟ
            </button>
            <button
              type="button"
              onClick={() => setElectricMode('perRoom')}
              className={`px-3 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[40px] ${
                electricMode === 'perRoom'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              เฉลี่ยต่อห้อง (บาท/ห้อง)
            </button>
          </div>
        </div>

        {/* Legend */}
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs sm:text-sm text-slate-600 mb-3">
          {electricMode === 'cost' && (
            <>
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-xs bg-blue-600 inline-block" aria-hidden="true" />
                <span>ค่าไฟ {settings.buildingAName}</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-xs bg-emerald-600 inline-block" aria-hidden="true" />
                <span>ค่าไฟ {settings.buildingBName}</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-xs bg-amber-500 inline-block" aria-hidden="true" />
                <span>บิลรวม / เส้นแนวโน้มค่าไฟรวม</span>
              </div>
            </>
          )}
          {electricMode === 'correlation' && (
            <>
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-xs bg-slate-300 inline-block" aria-hidden="true" />
                <span>จำนวนห้องพักรวม (แกนซ้าย: ห้อง)</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-4 h-0.5 bg-amber-600 inline-block" aria-hidden="true" />
                <span>ค่าไฟรวม (แกนขวา: บาท)</span>
              </div>
            </>
          )}
          {electricMode === 'perRoom' && (
            <div className="flex items-center gap-2">
              <span className="w-4 h-0.5 bg-indigo-600 inline-block" aria-hidden="true" />
              <span>ค่าไฟเฉลี่ยต่อห้องพัก (บาท/ห้อง)</span>
            </div>
          )}
        </div>

        <div ref={electricWrapRef} className="w-full overflow-hidden">
          <svg
            width={electricChartWidth}
            height={chartHeight}
            viewBox={`0 0 ${electricChartWidth} ${chartHeight}`}
            className="select-none"
            role="img"
            aria-label="กราฟเปรียบเทียบค่าไฟรายเดือน"
          >
            {/* Gridlines */}
            {(electricMode === 'correlation' ? corrRoomTicks : elecTicks).map((tick, tIdx) => {
              const topVal = electricMode === 'correlation' ? corrRoomTop : elecTop;
              const y = padTop + elecPlotHeight - (tick / topVal) * elecPlotHeight;
              return (
                <g key={`${tick}-${tIdx}`}>
                  <line
                    x1={padLeft}
                    y1={y}
                    x2={padLeft + elecPlotWidth}
                    y2={y}
                    stroke="#E2E8F0"
                    strokeWidth={1}
                    strokeDasharray={tick === 0 ? undefined : '3 3'}
                  />
                  <text
                    x={padLeft - 10}
                    y={y + 4}
                    textAnchor="end"
                    className="fill-slate-500 text-[11px] font-mono tabular-nums"
                  >
                    {electricMode === 'correlation'
                      ? formatNumber(tick)
                      : formatCompactBaht(tick)}
                  </text>
                </g>
              );
            })}

            {/* Right Y Axis for Correlation Mode */}
            {electricMode === 'correlation' &&
              elecTicks.map((tick, tIdx) => {
                const y = padTop + elecPlotHeight - (tick / elecTop) * elecPlotHeight;
                return (
                  <text
                    key={`r-${tick}-${tIdx}`}
                    x={padLeft + elecPlotWidth + 10}
                    y={y + 4}
                    textAnchor="start"
                    className="fill-amber-700 text-[11px] font-mono tabular-nums"
                  >
                    {formatCompactBaht(tick)} ฿
                  </text>
                );
              })}

            {/* Mode: COST (Stacked A + B or Combined Bar) */}
            {electricMode === 'cost' &&
              records.map((rec, idx) => {
                const slotW = elecPlotWidth / records.length;
                const slotX = padLeft + idx * slotW;
                const centerX = slotX + slotW / 2;
                const barW = Math.min(40, Math.max(12, slotW * 0.54));
                const isSelected = selectedIdx === idx;
                const showXLabel = idx % labelEveryN === 0 || idx === records.length - 1;

                const hTotal = (rec.electricTotal / elecTop) * elecPlotHeight;
                const yTotal = padTop + elecPlotHeight - hTotal;

                const hB = (rec.electricB / elecTop) * elecPlotHeight;
                const hA = (rec.electricA / elecTop) * elecPlotHeight;
                const yB = padTop + elecPlotHeight - hB;
                const yA = yB - hA;

                return (
                  <g
                    key={rec.id}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => setActiveIndex(idx)}
                    className="cursor-pointer"
                  >
                    <rect
                      x={slotX}
                      y={padTop}
                      width={slotW}
                      height={elecPlotHeight}
                      fill={isSelected ? '#F1F5F9' : 'transparent'}
                      rx={6}
                    />
                    {rec.electricMode === 'split' ? (
                      <>
                        {rec.electricB > 0 && (
                          <rect
                            x={centerX - barW / 2}
                            y={yB}
                            width={barW}
                            height={Math.max(2, hB)}
                            rx={rec.electricA > 0 ? 0 : 3}
                            fill={isSelected ? '#047857' : '#059669'}
                          />
                        )}
                        {rec.electricA > 0 && (
                          <rect
                            x={centerX - barW / 2}
                            y={yA}
                            width={barW}
                            height={Math.max(2, hA)}
                            rx={3}
                            fill={isSelected ? '#1D4ED8' : '#2563EB'}
                          />
                        )}
                      </>
                    ) : (
                      <rect
                        x={centerX - barW / 2}
                        y={yTotal}
                        width={barW}
                        height={Math.max(2, hTotal)}
                        rx={3}
                        fill={isSelected ? '#D97706' : '#F59E0B'}
                      />
                    )}

                    {records.length <= 12 && slotW >= 42 && (
                      <text
                        x={centerX}
                        y={Math.max(padTop + 10, yTotal - 6)}
                        textAnchor="middle"
                        className="fill-slate-700 text-[10px] font-mono font-medium tabular-nums"
                      >
                        {formatCompactBaht(rec.electricTotal)}
                      </text>
                    )}

                    {showXLabel && (
                      <text
                        x={centerX}
                        y={chartHeight - 14}
                        textAnchor="middle"
                        className={`text-[11px] tabular-nums ${
                          isSelected ? 'fill-slate-900 font-semibold' : 'fill-slate-500'
                        }`}
                      >
                        {formatThaiMonthYear(rec.year, rec.month, true)}
                      </text>
                    )}
                  </g>
                );
              })}

            {/* Overlay trend line for COST mode */}
            {electricMode === 'cost' && records.length > 1 && (
              <path
                d={records
                  .map((rec, idx) => {
                    const slotW = elecPlotWidth / records.length;
                    const x = padLeft + idx * slotW + slotW / 2;
                    const y = padTop + elecPlotHeight - (rec.electricTotal / elecTop) * elecPlotHeight;
                    return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
                  })
                  .join(' ')}
                fill="none"
                stroke="#D97706"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
                className="pointer-events-none"
              />
            )}
            {electricMode === 'cost' &&
              records.map((rec, idx) => {
                const slotW = elecPlotWidth / records.length;
                const x = padLeft + idx * slotW + slotW / 2;
                const y = padTop + elecPlotHeight - (rec.electricTotal / elecTop) * elecPlotHeight;
                const isSelected = selectedIdx === idx;
                return (
                  <circle
                    key={`dot-${rec.id}`}
                    cx={x}
                    cy={y}
                    r={isSelected ? 4.5 : 3}
                    fill="#FFFFFF"
                    stroke="#D97706"
                    strokeWidth={2}
                    className="pointer-events-none"
                  />
                );
              })}

            {/* Mode: CORRELATION (Rooms bars + Electricity line) */}
            {electricMode === 'correlation' && (
              <>
                {records.map((rec, idx) => {
                  const slotW = elecPlotWidth / records.length;
                  const slotX = padLeft + idx * slotW;
                  const centerX = slotX + slotW / 2;
                  const barW = Math.min(36, Math.max(10, slotW * 0.48));
                  const totalR = getTotalRooms(rec);
                  const hR = (totalR / corrRoomTop) * elecPlotHeight;
                  const yR = padTop + elecPlotHeight - hR;
                  const isSelected = selectedIdx === idx;
                  const showXLabel = idx % labelEveryN === 0 || idx === records.length - 1;

                  return (
                    <g
                      key={rec.id}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => setActiveIndex(idx)}
                      className="cursor-pointer"
                    >
                      <rect
                        x={slotX}
                        y={padTop}
                        width={slotW}
                        height={elecPlotHeight}
                        fill={isSelected ? '#F8FAFC' : 'transparent'}
                        rx={6}
                      />
                      <rect
                        x={centerX - barW / 2}
                        y={yR}
                        width={barW}
                        height={Math.max(2, hR)}
                        rx={3}
                        fill={isSelected ? '#94A3B8' : '#CBD5E1'}
                      />
                      {showXLabel && (
                        <text
                          x={centerX}
                          y={chartHeight - 14}
                          textAnchor="middle"
                          className={`text-[11px] tabular-nums ${
                            isSelected ? 'fill-slate-900 font-semibold' : 'fill-slate-500'
                          }`}
                        >
                          {formatThaiMonthYear(rec.year, rec.month, true)}
                        </text>
                      )}
                    </g>
                  );
                })}
                {records.length > 1 && (
                  <path
                    d={records
                      .map((rec, idx) => {
                        const slotW = elecPlotWidth / records.length;
                        const x = padLeft + idx * slotW + slotW / 2;
                        const y =
                          padTop + elecPlotHeight - (rec.electricTotal / elecTop) * elecPlotHeight;
                        return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
                      })
                      .join(' ')}
                    fill="none"
                    stroke="#D97706"
                    strokeWidth={2.5}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="pointer-events-none"
                  />
                )}
                {records.map((rec, idx) => {
                  const slotW = elecPlotWidth / records.length;
                  const x = padLeft + idx * slotW + slotW / 2;
                  const y =
                    padTop + elecPlotHeight - (rec.electricTotal / elecTop) * elecPlotHeight;
                  const isSelected = selectedIdx === idx;
                  return (
                    <circle
                      key={`corr-dot-${rec.id}`}
                      cx={x}
                      cy={y}
                      r={isSelected ? 5.5 : 3.5}
                      fill="#FFFFFF"
                      stroke="#D97706"
                      strokeWidth={2.5}
                      className="pointer-events-none"
                    />
                  );
                })}
              </>
            )}

            {/* Mode: COST PER ROOM */}
            {electricMode === 'perRoom' && (
              <>
                {records.map((rec, idx) => {
                  const slotW = elecPlotWidth / records.length;
                  const slotX = padLeft + idx * slotW;
                  const centerX = slotX + slotW / 2;
                  const isSelected = selectedIdx === idx;
                  const showXLabel = idx % labelEveryN === 0 || idx === records.length - 1;

                  return (
                    <g
                      key={rec.id}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => setActiveIndex(idx)}
                      className="cursor-pointer"
                    >
                      <rect
                        x={slotX}
                        y={padTop}
                        width={slotW}
                        height={elecPlotHeight}
                        fill={isSelected ? '#F1F5F9' : 'transparent'}
                        rx={6}
                      />
                      {showXLabel && (
                        <text
                          x={centerX}
                          y={chartHeight - 14}
                          textAnchor="middle"
                          className={`text-[11px] tabular-nums ${
                            isSelected ? 'fill-slate-900 font-semibold' : 'fill-slate-500'
                          }`}
                        >
                          {formatThaiMonthYear(rec.year, rec.month, true)}
                        </text>
                      )}
                    </g>
                  );
                })}

                {records.length > 1 && (
                  <path
                    d={records
                      .map((rec, idx) => {
                        const slotW = elecPlotWidth / records.length;
                        const x = padLeft + idx * slotW + slotW / 2;
                        const val = getCostPerRoom(rec);
                        const y = padTop + elecPlotHeight - (val / elecTop) * elecPlotHeight;
                        return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
                      })
                      .join(' ')}
                    fill="none"
                    stroke="#4F46E5"
                    strokeWidth={2.5}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="pointer-events-none"
                  />
                )}

                {records.map((rec, idx) => {
                  const slotW = elecPlotWidth / records.length;
                  const x = padLeft + idx * slotW + slotW / 2;
                  const val = getCostPerRoom(rec);
                  const y = padTop + elecPlotHeight - (val / elecTop) * elecPlotHeight;
                  const isSelected = selectedIdx === idx;
                  return (
                    <g key={`pr-${rec.id}`} className="pointer-events-none">
                      <circle
                        cx={x}
                        cy={y}
                        r={isSelected ? 5.5 : 4}
                        fill="#FFFFFF"
                        stroke="#4F46E5"
                        strokeWidth={2.5}
                      />
                      {records.length <= 12 && slotW >= 42 && (
                        <text
                          x={x}
                          y={Math.max(padTop + 12, y - 9)}
                          textAnchor="middle"
                          className="fill-indigo-900 text-[10px] font-mono font-semibold tabular-nums"
                        >
                          {formatCurrency(val, 0)}
                        </text>
                      )}
                    </g>
                  );
                })}
              </>
            )}
          </svg>
        </div>

        {selectedRecord && (
          <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <div>
              <span className="font-medium text-slate-800">
                {formatThaiMonthYear(selectedRecord.year, selectedRecord.month)}
              </span>
              <span aria-hidden="true"> · </span>
              <span className="tabular-nums">
                ค่าไฟรวม {formatCurrency(selectedRecord.electricTotal, 2)} บาท · เฉลี่ย{' '}
                {formatDecimal(getCostPerRoom(selectedRecord), 1)} บาท/ห้อง
              </span>
            </div>
            <div className="tabular-nums">
              {renderDeltaText(
                selectedRecord.electricTotal,
                prevSelectedRecord ? prevSelectedRecord.electricTotal : null,
                'บาท',
                true,
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
