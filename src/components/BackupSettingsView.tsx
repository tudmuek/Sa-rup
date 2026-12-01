import React, { useRef, useState } from 'react';
import { Download, Upload, FileSpreadsheet, ShieldCheck, Check } from 'lucide-react';
import {
  BuildingSettings,
  DatabaseStorageStats,
  MonthlyRecord,
} from '../types/records';
import { buildBackupJSON, buildCSVReport, parseBackupJSON } from '../db/localDatabase';

interface BackupSettingsViewProps {
  records: MonthlyRecord[];
  settings: BuildingSettings;
  storageStats: DatabaseStorageStats;
  onRestoreBackup: (records: MonthlyRecord[], settings: BuildingSettings) => Promise<void>;
}

export const BackupSettingsView: React.FC<BackupSettingsViewProps> = ({
  records,
  settings,
  storageStats,
  onRestoreBackup,
}) => {
  const [pendingRestore, setPendingRestore] = useState<{
    records: MonthlyRecord[];
    settings: BuildingSettings;
    checksumVerified: boolean;
  } | null>(null);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [restoreSuccess, setRestoreSuccess] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const triggerDownload = (content: string, filename: string, mimeType: string) => {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleExportJSON = () => {
    const dateStamp = new Date().toISOString().slice(0, 10);
    const json = buildBackupJSON(records, settings);
    triggerDownload(json, `backup-rooms-electric-${dateStamp}.json`, 'application/json;charset=utf-8');
  };

  const handleExportCSV = () => {
    const dateStamp = new Date().toISOString().slice(0, 10);
    const csv = buildCSVReport(records, settings);
    triggerDownload(csv, `report-rooms-electric-${dateStamp}.csv`, 'text/csv;charset=utf-8');
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setRestoreError(null);
    setRestoreSuccess(null);
    try {
      const text = await file.text();
      const parsed = parseBackupJSON(text);
      setPendingRestore(parsed);
    } catch (err) {
      setRestoreError(err instanceof Error ? err.message : 'ไม่สามารถอ่านไฟล์สำรองข้อมูลได้');
    } finally {
      e.target.value = '';
    }
  };

  const confirmRestore = async () => {
    if (!pendingRestore) return;
    await onRestoreBackup(pendingRestore.records, pendingRestore.settings);
    setRestoreSuccess(`นำเข้าข้อมูลสำเร็จ จำนวน ${pendingRestore.records.length} เดือน`);
    setPendingRestore(null);
  };

  const formattedLastUpdated = storageStats.lastUpdatedAt
    ? new Date(storageStats.lastUpdatedAt).toLocaleString('th-TH', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : 'ยังไม่มีการบันทึก';

  return (
    <div className="space-y-6">
      {/* Local Database Status & Integrity */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex items-start gap-3">
          <ShieldCheck className="w-6 h-6 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              ฐานข้อมูลภายในเครื่องและความปลอดภัยของข้อมูล
            </h2>
            <p className="text-sm text-slate-600 mt-0.5">
              ข้อมูลทั้งหมดถูกบันทึกไว้ในเครื่องของคุณโดยตรง (IndexedDB พร้อมระบบสำรองตรวจสอบความถูกต้อง)
              แม้ปิดเบราว์เซอร์หรือเปิดแอปใหม่ข้อมูลจะยังคงอยู่ครบถ้วน
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-slate-100 text-sm">
          <div>
            <div className="text-xs text-slate-500">ระบบจัดเก็บข้อมูล</div>
            <div className="font-medium text-slate-900 mt-0.5">
              {storageStats.engine === 'IndexedDB + LocalMirror'
                ? 'IndexedDB + สำรองตรวจสอบอัตโนมัติ'
                : 'Local Storage (โหมดสำรอง)'}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">จำนวนข้อมูลที่บันทึกไว้</div>
            <div className="font-medium text-slate-900 tabular-nums mt-0.5">
              {storageStats.recordCount} เดือน
              <span className="text-slate-400"> · </span>
              <span className={storageStats.checksumValid ? 'text-emerald-700' : 'text-amber-700'}>
                {storageStats.checksumValid ? 'ตรวจสอบข้อมูลปกติ' : 'กำลังซิงค์ข้อมูล'}
              </span>
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">อัปเดตล่าสุด</div>
            <div className="font-medium text-slate-900 tabular-nums mt-0.5">
              {formattedLastUpdated}
            </div>
          </div>
        </div>
      </section>

      {/* Export & Restore */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">สำรองข้อมูลและส่งออกรายงาน</h2>
          <p className="text-sm text-slate-500 mt-0.5">
            ส่งออกเป็นไฟล์ Excel (CSV) สำหรับจัดทำบัญชี หรือสำรองเป็นไฟล์ JSON เพื่อย้ายไปเปิดบนแท็บเล็ตเครื่องอื่น
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            disabled={records.length === 0}
            onClick={handleExportCSV}
            className="px-4 py-2.5 inline-flex items-center gap-2 text-sm font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap min-h-[44px] disabled:opacity-50"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-700" aria-hidden="true" />
            <span>ส่งออกตาราง Excel (.csv)</span>
          </button>

          <button
            type="button"
            disabled={records.length === 0}
            onClick={handleExportJSON}
            className="px-4 py-2.5 inline-flex items-center gap-2 text-sm font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap min-h-[44px] disabled:opacity-50"
          >
            <Download className="w-4 h-4 text-blue-700" aria-hidden="true" />
            <span>สำรองข้อมูลทั้งหมด (.json)</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="px-4 py-2.5 inline-flex items-center gap-2 text-sm font-medium text-blue-800 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap min-h-[44px]"
          >
            <Upload className="w-4 h-4" aria-hidden="true" />
            <span>กู้คืนข้อมูลจากไฟล์ (.json)</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleFileChange}
            className="hidden"
          />
        </div>

        {restoreError && (
          <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
            {restoreError}
          </div>
        )}

        {restoreSuccess && (
          <div className="flex items-center gap-2 text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-4 py-3">
            <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{restoreSuccess}</span>
          </div>
        )}
      </section>

      {/* Restore Confirmation Dialog */}
      {pendingRestore && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4 shadow-lg">
            <h3 className="text-lg font-semibold text-slate-900">ยืนยันการกู้คืนข้อมูล</h3>
            <p className="text-sm text-slate-600">
              พบข้อมูลในไฟล์สำรองทั้งหมด{' '}
              <strong className="text-slate-900">{pendingRestore.records.length} เดือน</strong>
              {pendingRestore.checksumVerified
                ? ' (ตรวจสอบความถูกต้องของไฟล์ผ่านแล้ว)'
                : ' (คำเตือน: ไฟล์อาจถูกแก้ไขจากภายนอก)'}
              <br />
              หากดำเนินการต่อ ข้อมูลปัจจุบันในเครื่องจะถูกแทนที่ด้วยข้อมูลจากไฟล์นี้
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setPendingRestore(null)}
                className="px-4 py-2.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer min-h-[42px]"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={confirmRestore}
                className="px-4 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer min-h-[42px]"
              >
                ยืนยันกู้คืนข้อมูล
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
