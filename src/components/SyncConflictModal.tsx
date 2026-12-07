import React, { useState, useEffect } from 'react';
import { AlertTriangle, Cloud, HardDrive, GitMerge, CheckCircle2 } from 'lucide-react';
import { Trip, DataSourceType } from '../types';
import { formatUnifiedDateTime } from '../services/dateTimeUtils';
import { ConflictingTripItem } from '../services/syncEngine';

export interface SyncConflictData {
  local: {
    trips: Trip[];
    source: DataSourceType;
    updatedAtMs: number;
    storageOrigin: 'indexeddb' | 'localstorage';
  };
  cloud: {
    trips: Trip[];
    source: DataSourceType;
    updatedAtMs: number;
    updatedByName: string;
  };
  recommended: 'local' | 'cloud';
  conflictingTrips: ConflictingTripItem[];
  diffStats: {
    onlyInLocal: number;
    onlyInCloud: number;
    modified: number;
    timeDiffMinutes: number;
  };
}

interface SyncConflictModalProps {
  conflict: SyncConflictData | null;
  timeZone?: string;
  isApplying?: boolean;
  onChooseCloud: () => void;
  onChooseLocal: () => void;
  onMergeBoth: (perTripChoices: Record<string, 'local' | 'cloud'>) => void;
}

export const SyncConflictModal: React.FC<SyncConflictModalProps> = ({
  conflict,
  timeZone = 'Asia/Riyadh',
  isApplying = false,
  onChooseCloud,
  onChooseLocal,
  onMergeBoth,
}) => {
  const [perTripChoices, setPerTripChoices] = useState<Record<string, 'local' | 'cloud'>>({});

  useEffect(() => {
    if (!conflict) {
      setPerTripChoices({});
      return;
    }
    const defaults: Record<string, 'local' | 'cloud'> = {};
    for (const item of conflict.conflictingTrips) {
      defaults[item.tripId] = item.defaultChoice;
    }
    setPerTripChoices(defaults);
  }, [conflict]);

  if (!conflict) return null;

  const { local, cloud, recommended, diffStats, conflictingTrips } = conflict;
  const activeLocalCount = local.trips.filter((t) => t.deleted !== true).length;
  const activeCloudCount = cloud.trips.filter((t) => t.deleted !== true).length;

  const localTimeText =
    local.updatedAtMs > 0
      ? formatUnifiedDateTime(new Date(local.updatedAtMs), timeZone)
      : 'غير محدد';
  const cloudTimeText =
    cloud.updatedAtMs > 0
      ? formatUnifiedDateTime(new Date(cloud.updatedAtMs), timeZone)
      : 'غير محدد';

  const localOriginLabel = local.storageOrigin === 'indexeddb' ? 'IndexedDB' : 'localStorage';

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-[#2D0184]/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sync-conflict-title"
    >
      <div className="w-full max-w-2xl bg-white dark:bg-[#131C31] border border-[#DDD6EE] dark:border-slate-700 rounded-2xl shadow-2xl overflow-hidden text-[#5B5670] dark:text-slate-200 max-h-[92vh] flex flex-col">
        {/* Modal Header */}
        <div className="p-5 border-b border-[#E8E3F3] dark:border-slate-700 bg-[#F6F3FB] dark:bg-slate-800/80 flex items-start gap-3 shrink-0">
          <div className="w-10 h-10 rounded-xl bg-[#E5A100]/15 border border-[#E5A100]/40 text-[#855C00] flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5 text-[#E5A100]" />
          </div>
          <div className="min-w-0 flex-1 text-right">
            <h2
              id="sync-conflict-title"
              className="text-base font-black text-[#2D0184] dark:text-slate-100"
            >
              تعارض تعديلات على نفس الرحلات
            </h2>
            <p className="text-xs text-[#5B5670] dark:text-slate-300 mt-1 leading-relaxed">
              تم تعديل نفس الرحلة بقيم مختلفة في النسخة المحلية ونسخة Firestore السحابية. اختر
              القيمة الصحيحة لكل رحلة متعارضة أدناه أو اعتمد الدمج التلقائي.
            </p>
          </div>
        </div>

        {/* Comparison Cards & Conflicting Trips Diffs */}
        <div className="p-5 space-y-4 overflow-y-auto flex-1">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {/* Local Version Card */}
            <div
              className={`p-4 rounded-2xl border transition-colors ${
                recommended === 'local'
                  ? 'bg-[#F6F3FB] dark:bg-slate-800/90 border-[#2E76C1]'
                  : 'bg-white dark:bg-slate-900/60 border-[#DDD6EE] dark:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#E8E3F3] dark:border-slate-700">
                <div className="flex items-center gap-2">
                  <HardDrive className="w-4 h-4 text-[#2E76C1]" />
                  <h3 className="text-sm font-black text-[#2D0184] dark:text-slate-100">
                    النسخة المحلية
                  </h3>
                </div>
                {recommended === 'local' && (
                  <span className="text-xs font-black text-[#1E9E63] flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>الأحدث زمنياً</span>
                  </span>
                )}
              </div>

              <div className="mt-3 space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[#5B5670] dark:text-slate-400">عدد الرحلات</span>
                  <span className="font-mono tabular-nums font-black text-[#1F1840] dark:text-slate-100">
                    {activeLocalCount} رحلة
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#5B5670] dark:text-slate-400">آخر تحديث</span>
                  <span className="font-mono tabular-nums font-bold text-[#1F1840] dark:text-[#9B84D6]">
                    {localTimeText}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#5B5670] dark:text-slate-400">مصدر التخزين</span>
                  <span className="font-mono font-semibold text-[#2E76C1]">{localOriginLabel}</span>
                </div>
              </div>
            </div>

            {/* Cloud Version Card */}
            <div
              className={`p-4 rounded-2xl border transition-colors ${
                recommended === 'cloud'
                  ? 'bg-[#F6F3FB] dark:bg-slate-800/90 border-[#2E76C1]'
                  : 'bg-white dark:bg-slate-900/60 border-[#DDD6EE] dark:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#E8E3F3] dark:border-slate-700">
                <div className="flex items-center gap-2">
                  <Cloud className="w-4 h-4 text-[#2D0184] dark:text-[#9B84D6]" />
                  <h3 className="text-sm font-black text-[#2D0184] dark:text-slate-100">
                    النسخة السحابية (Firestore)
                  </h3>
                </div>
                {recommended === 'cloud' && (
                  <span className="text-xs font-black text-[#1E9E63] flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>الأحدث زمنياً</span>
                  </span>
                )}
              </div>

              <div className="mt-3 space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[#5B5670] dark:text-slate-400">عدد الرحلات</span>
                  <span className="font-mono tabular-nums font-black text-[#1F1840] dark:text-slate-100">
                    {activeCloudCount} رحلة
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#5B5670] dark:text-slate-400">آخر تحديث</span>
                  <span className="font-mono tabular-nums font-bold text-[#1F1840] dark:text-[#9B84D6]">
                    {cloudTimeText}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#5B5670] dark:text-slate-400">آخر تعديل بواسطة</span>
                  <span className="font-semibold text-[#1F1840] dark:text-slate-200 truncate max-w-[160px]">
                    {cloud.updatedByName}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Discrepancy Summary Line */}
          <div className="text-xs text-[#5B5670] dark:text-slate-300 flex flex-wrap items-center gap-x-2 gap-y-1 pt-1 border-t border-[#E8E3F3] dark:border-slate-800">
            <span className="font-bold text-[#2D0184] dark:text-slate-100">ملخص الاختلاف:</span>
            <span className="font-mono tabular-nums">
              فارق زمني {diffStats.timeDiffMinutes} د
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              رحلات متعارضة: {conflictingTrips.length}
            </span>
            {diffStats.onlyInLocal > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  محلية إضافية: {diffStats.onlyInLocal}
                </span>
              </>
            )}
            {diffStats.onlyInCloud > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  سحابية إضافية: {diffStats.onlyInCloud}
                </span>
              </>
            )}
          </div>

          {/* Per-Trip Conflict Selection (ONLY conflicting trips) */}
          {conflictingTrips.length > 0 && (
            <div className="space-y-2.5">
              <div className="text-xs font-black text-[#2D0184] dark:text-slate-100">
                الرحلات المتعارضة فقط (اختر النسخة المعتمدة لكل رحلة):
              </div>
              <div className="space-y-2.5 max-h-[240px] overflow-y-auto pr-0.5">
                {conflictingTrips.map((item) => {
                  const chosen = perTripChoices[item.tripId] ?? item.defaultChoice;
                  return (
                    <div
                      key={item.tripId}
                      className="p-3 rounded-xl bg-[#F6F3FB] dark:bg-slate-800/70 border border-[#DDD6EE] dark:border-slate-700 space-y-2 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#E8E3F3] dark:border-slate-700">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-black text-[#2D0184] dark:text-white">
                            رحلة {item.tripNumber}
                          </span>
                          <span className="font-mono font-bold text-[#2E76C1]">
                            حافلة {item.busId}
                          </span>
                          <span className="text-[#5B5670] dark:text-slate-300 font-medium">
                            ({item.routeLabel})
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setPerTripChoices((prev) => ({ ...prev, [item.tripId]: 'cloud' }))
                            }
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                              chosen === 'cloud'
                                ? 'bg-[#2D0184] text-white border-[#2D0184]'
                                : 'bg-white dark:bg-slate-900 text-[#5B5670] dark:text-slate-300 border-[#DDD6EE] dark:border-slate-700'
                            }`}
                          >
                            السحابية {item.defaultChoice === 'cloud' ? '(الأحدث)' : ''}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setPerTripChoices((prev) => ({ ...prev, [item.tripId]: 'local' }))
                            }
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                              chosen === 'local'
                                ? 'bg-[#2E76C1] text-white border-[#2E76C1]'
                                : 'bg-white dark:bg-slate-900 text-[#5B5670] dark:text-slate-300 border-[#DDD6EE] dark:border-slate-700'
                            }`}
                          >
                            المحلية {item.defaultChoice === 'local' ? '(الأحدث)' : ''}
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-1.5">
                        {item.changedFields.map((diff) => (
                          <div
                            key={diff.field}
                            className="grid grid-cols-[110px_1fr_1fr] gap-2 items-center text-[11px] bg-white/80 dark:bg-slate-900/60 px-2.5 py-1.5 rounded-lg border border-[#E8E3F3] dark:border-slate-700/70"
                          >
                            <span className="font-bold text-[#1F1840] dark:text-slate-200">
                              {diff.label}
                            </span>
                            <span
                              className={`truncate ${
                                chosen === 'cloud'
                                  ? 'font-bold text-[#2D0184] dark:text-[#9B84D6]'
                                  : 'text-[#5B5670]/70 line-through'
                              }`}
                              title={`قبل (السحابية): ${diff.cloudValue}`}
                            >
                              قبل (السحابة): {diff.cloudValue}
                            </span>
                            <span
                              className={`truncate ${
                                chosen === 'local'
                                  ? 'font-bold text-[#2E76C1]'
                                  : 'text-[#5B5670]/70'
                              }`}
                              title={`بعد (المحلية): ${diff.localValue}`}
                            >
                              بعد (المحلية): {diff.localValue}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Modal Actions */}
        <div className="p-4 border-t border-[#E8E3F3] dark:border-slate-700 bg-[#F6F3FB] dark:bg-slate-800/80 flex flex-wrap items-start justify-between gap-3 shrink-0">
          {/* Primary & Default Merge Button */}
          <div className="flex flex-col items-start gap-1">
            <button
              type="button"
              autoFocus
              disabled={isApplying}
              onClick={() => onMergeBoth(perTripChoices)}
              className="min-h-10 px-5 py-2 rounded-xl bg-[#E85D04] hover:bg-[#D45500] disabled:opacity-50 text-white text-[17px] font-bold flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2E76C1]"
            >
              <GitMerge className="w-4 h-4" />
              <span>دمج النسختين</span>
            </button>
            <p className="text-[11px] font-semibold text-[#5B5670] dark:text-[#9B84D6]">
              يحتفظ بكل الرحلات ويأخذ أحدث تعديل لكل رحلة
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isApplying}
              onClick={onChooseCloud}
              className="min-h-10 px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 hover:bg-[#F4F0FB] dark:hover:bg-slate-800 disabled:opacity-50 text-[#2D0184] dark:text-slate-100 border border-[#DDD6EE] dark:border-slate-700 text-xs font-bold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2E76C1]"
            >
              اعتماد السحابية بالكامل
            </button>
            <button
              type="button"
              disabled={isApplying}
              onClick={onChooseLocal}
              className="min-h-10 px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 hover:bg-[#F4F0FB] dark:hover:bg-slate-800 disabled:opacity-50 text-[#2D0184] dark:text-slate-100 border border-[#DDD6EE] dark:border-slate-700 text-xs font-bold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2E76C1]"
            >
              اعتماد المحلية بالكامل
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
