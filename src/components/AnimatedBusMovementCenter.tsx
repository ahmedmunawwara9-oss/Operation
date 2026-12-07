import React, { useState, useMemo } from 'react';
import { Bus, FileSpreadsheet, AlertTriangle, List, Map as MapIcon } from 'lucide-react';
import { motion } from 'motion/react';
import { Trip } from '../types';
import { formatShortDriverName } from '../services/dateTimeUtils';
import { hasTripDeparted, isAwaitingArrivalConfirmation } from '../services/scheduleEngine';
import { computeTripDelayMinutes } from './DelayedTripsDrawer';

interface AnimatedBusMovementCenterProps {
  trips: Trip[];
  currentTime: Date;
  onSelectTrip?: (trip: Trip) => void;
  onOpenImport?: () => void;
  pageSize?: number;
  isTVMode?: boolean;
  enableDashboardFeatures?: boolean;
  viewMode?: 'list' | 'map';
  onChangeViewMode?: (mode: 'list' | 'map') => void;
  mapContent?: React.ReactNode;
}

function getOperationTypeLabel(trip: Trip): string {
  if (trip.shift && trip.shift.trim()) return trip.shift.trim();
  if (trip.route && trip.route.trim()) return trip.route.trim();
  return `${trip.origin} ← ${trip.destination}`;
}

function formatEtaRemaining(remainingMinutes: number): string {
  if (remainingMinutes <= 0) return 'وصول الآن';
  if (remainingMinutes < 60) return `${remainingMinutes} د`;
  const h = Math.floor(remainingMinutes / 60);
  const m = remainingMinutes % 60;
  return m === 0 ? `${h} س` : `${h} س ${m} د`;
}

export const AnimatedBusMovementCenter: React.FC<AnimatedBusMovementCenterProps> = ({
  trips,
  currentTime,
  onSelectTrip,
  onOpenImport,
  pageSize,
  isTVMode,
  enableDashboardFeatures = false,
  viewMode = 'list',
  onChangeViewMode,
  mapContent,
}) => {
  void pageSize;
  void isTVMode;

  const [operationTypeFilter, setOperationTypeFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  const operationTypes = useMemo(() => {
    const set = new Set<string>();
    trips.forEach((t) => {
      if (t.status !== 'cancelled' && t.actualStatus !== 'cancelled') {
        set.add(getOperationTypeLabel(t));
      }
    });
    return Array.from(set);
  }, [trips]);

  // All active trips currently on the road (excluding cancelled)
  const activeTrips = useMemo(
    () =>
      trips.filter(
        (t) =>
          t.status !== 'cancelled' &&
          t.actualStatus !== 'cancelled' &&
          (t.status === 'in_progress_scheduled' || t.status === 'started_actual')
      ),
    [trips]
  );

  const nonCancelledTrips = useMemo(
    () => trips.filter((t) => t.status !== 'cancelled' && t.actualStatus !== 'cancelled'),
    [trips]
  );

  // Counts respecting the currently selected operationTypeFilter
  const filterCounts = useMemo(() => {
    const opPool =
      operationTypeFilter === 'all'
        ? nonCancelledTrips
        : nonCancelledTrips.filter((t) => getOperationTypeLabel(t) === operationTypeFilter);
    const opActive =
      operationTypeFilter === 'all'
        ? activeTrips
        : activeTrips.filter((t) => getOperationTypeLabel(t) === operationTypeFilter);

    const allCount =
      operationTypeFilter === 'all'
        ? opActive.length > 0
          ? opActive.length
          : opPool.length
        : opPool.length;

    let onTime = 0;
    let delayed = 0;

    for (const t of opPool) {
      const delayMin = computeTripDelayMinutes(t, currentTime);
      if (delayMin > 0 || t.status === 'delayed_confirmed') {
        delayed++;
      } else if (t.status === 'in_progress_scheduled' || t.status === 'started_actual') {
        onTime++;
      }
    }

    return {
      all: allCount,
      on_time: onTime,
      delayed,
    };
  }, [nonCancelledTrips, activeTrips, operationTypeFilter, currentTime]);

  // Base trips to display (prioritize active trips, with just-started trips floating to the top)
  const displayTrips = useMemo(() => {
    const currentMs = currentTime.getTime();
    let list: Trip[];

    if (!enableDashboardFeatures) {
      list = activeTrips.length > 0 ? activeTrips : nonCancelledTrips;
    } else {
      const hasActiveFilters = operationTypeFilter !== 'all' || statusFilter !== 'all';
      const base = hasActiveFilters
        ? nonCancelledTrips
        : activeTrips.length > 0
        ? activeTrips
        : nonCancelledTrips;

      list = base.filter((t) => {
        if (operationTypeFilter !== 'all' && getOperationTypeLabel(t) !== operationTypeFilter) {
          return false;
        }

        if (statusFilter !== 'all') {
          const delayMin = computeTripDelayMinutes(t, currentTime);
          const isCompleted = t.status === 'completed_actual' || t.status === 'completed_scheduled';
          const isUpcoming = t.status === 'scheduled_upcoming';

          if (statusFilter === 'on_time') {
            return (
              delayMin === 0 &&
              (t.status === 'in_progress_scheduled' || t.status === 'started_actual')
            );
          }
          if (statusFilter === 'delayed') {
            return delayMin > 0 || t.status === 'delayed_confirmed';
          }
          if (statusFilter === 'minor_delay') {
            return delayMin > 0 && delayMin < 15;
          }
          if (statusFilter === 'major_delay') {
            return delayMin >= 15 || t.status === 'delayed_confirmed';
          }
          if (statusFilter === 'upcoming') {
            return isUpcoming;
          }
          if (statusFilter === 'completed') {
            return isCompleted;
          }
        }

        return true;
      });
    }

    return [...list].sort((a, b) => {
      const depA = new Date(a.departureDateTime).getTime();
      const depB = new Date(b.departureDateTime).getTime();
      const aActive = a.status === 'in_progress_scheduled' || a.status === 'started_actual';
      const bActive = b.status === 'in_progress_scheduled' || b.status === 'started_actual';
      const aJustStarted = aActive && currentMs >= depA && currentMs - depA <= 5 * 60 * 1000;
      const bJustStarted = bActive && currentMs >= depB && currentMs - depB <= 5 * 60 * 1000;
      if (aJustStarted !== bJustStarted) return aJustStarted ? -1 : 1;
      return depA - depB;
    });
  }, [
    enableDashboardFeatures,
    nonCancelledTrips,
    activeTrips,
    operationTypeFilter,
    statusFilter,
    currentTime,
  ]);

  const filterChips = [
    { id: 'all', label: 'الكل', count: filterCounts.all },
    { id: 'on_time', label: 'في الموعد', count: filterCounts.on_time },
    { id: 'delayed', label: 'متأخرة', count: filterCounts.delayed },
  ];

  return (
    <section className="w-full card-white rounded-2xl p-4 sm:p-5 select-none flex flex-col gap-3.5">
      {/* Header: Title + Segmented Tabs (قائمة | خريطة) + Operation Type & Status Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 flex-wrap">
          <h2 className="text-[18px] font-bold text-[#2D0184] dark:text-slate-100">
            حركة الحافلات
          </h2>

          {onChangeViewMode && (
            <div
              role="tablist"
              aria-label="طريقة عرض حركة الحافلات"
              className="inline-flex items-center p-0.5 rounded-xl bg-[#F4F0FB] dark:bg-slate-800 border border-[#DDD6EE] dark:border-slate-700"
            >
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'list'}
                onClick={() => onChangeViewMode('list')}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-[13px] font-bold transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2D0184]/30 ${
                  viewMode === 'list'
                    ? 'bg-[#2D0184] text-white shadow-2xs'
                    : 'text-[#5B5670] dark:text-slate-300 hover:bg-white/60 hover:text-[#2D0184] dark:hover:bg-slate-700/60'
                }`}
              >
                <List className="w-3.5 h-3.5 shrink-0" />
                <span>قائمة</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'map'}
                onClick={() => onChangeViewMode('map')}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-[13px] font-bold transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2D0184]/30 ${
                  viewMode === 'map'
                    ? 'bg-[#2D0184] text-white shadow-2xs'
                    : 'text-[#5B5670] dark:text-slate-300 hover:bg-white/60 hover:text-[#2D0184] dark:hover:bg-slate-700/60'
                }`}
              >
                <MapIcon className="w-3.5 h-3.5 shrink-0" />
                <span>خريطة</span>
              </button>
            </div>
          )}
        </div>

        {viewMode === 'list' && enableDashboardFeatures && trips.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            {/* Operation Type Filter */}
            {operationTypes.length > 0 && (
              <select
                value={operationTypeFilter}
                onChange={(e) => setOperationTypeFilter(e.target.value)}
                aria-label="تصفية حسب نوع العملية"
                className="h-8 px-2.5 rounded-xl bg-[#F6F3FB] dark:bg-slate-800 border border-[#DDD6EE] dark:border-slate-700 text-[12px] font-bold text-[#2D0184] dark:text-slate-200 focus:outline-none focus:border-[#2D0184] dark:focus:border-[#2E76C1] cursor-pointer max-w-[180px]"
              >
                <option value="all">نوع العملية: الكل</option>
                {operationTypes.map((op) => (
                  <option key={op} value={op}>
                    {op}
                  </option>
                ))}
              </select>
            )}

            {/* Status Filter Chips with Counts */}
            <div className="flex items-center gap-1.5" role="group" aria-label="تصفية حالة الحافلات">
              {filterChips.map((chip) => {
                const isActive = statusFilter === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => setStatusFilter(chip.id)}
                    aria-pressed={isActive}
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[13px] font-bold transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2D0184]/30 ${
                      isActive
                        ? 'bg-[#2D0184] text-white shadow-2xs'
                        : 'bg-[#F6F3FB] dark:bg-slate-800 text-[#5B5670] dark:text-slate-300 border border-[#DDD6EE] dark:border-slate-700 hover:border-[#9B84D6]'
                    }`}
                  >
                    <span>{chip.label}</span>
                    <span className="font-mono tabular-nums text-[12px] opacity-90">
                      ({chip.count})
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* View Body: Either Map Tab Content or Compact Bus List */}
      {viewMode === 'map' && mapContent ? (
        <div className="w-full min-w-0">{mapContent}</div>
      ) : (
        <div className="flex flex-col gap-2 max-h-[600px] overflow-y-auto pl-0.5">
          {trips.length === 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-3 py-3 px-4 rounded-xl bg-[#F6F3FB] dark:bg-slate-800/60 border border-[#DDD6EE] dark:border-slate-700">
              <div className="flex items-center gap-2.5 text-[13px] font-semibold text-[#5B5670] dark:text-slate-300">
                <Bus className="w-4 h-4 text-[#2E76C1] shrink-0" aria-hidden="true" />
                <span>لا توجد رحلات مجدولة للعرض حالياً</span>
              </div>
              {onOpenImport && (
                <button
                  type="button"
                  onClick={onOpenImport}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#E85D04] hover:bg-[#D45500] text-white text-[17px] font-bold cursor-pointer transition-colors"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  <span>استيراد جدول</span>
                </button>
              )}
            </div>
          ) : displayTrips.length === 0 ? (
            <div className="flex items-center gap-2.5 py-3 px-4 rounded-xl bg-[#F6F3FB] dark:bg-slate-800/60 border border-[#DDD6EE] dark:border-slate-700 text-[13px] font-semibold text-[#5B5670] dark:text-slate-300">
              <Bus className="w-4 h-4 text-[#2E76C1] shrink-0" aria-hidden="true" />
              <span>لا توجد حافلات مطابقة للتصفية الحالية</span>
            </div>
          ) : (
            displayTrips.map((trip) => {
              const progressPercent = Math.max(0, Math.min(100, Math.round(trip.progress * 100)));
              const shortDriver = formatShortDriverName(trip.driverName);
              const delayMinutes = computeTripDelayMinutes(trip, currentTime);
              const hasConflict = Boolean(trip.conflicts && trip.conflicts.length > 0);
              const awaitingArrival = isAwaitingArrivalConfirmation(trip, currentTime);
              const isCompleted =
                trip.status === 'completed_actual' || trip.status === 'completed_scheduled';
              const isUpcoming = trip.status === 'scheduled_upcoming';
              const notDeparted =
                isUpcoming || (progressPercent === 0 && !isCompleted && !hasTripDeparted(trip));

              const routeLabel = `${trip.origin} ← ${trip.destination}`;

              const isMajorDelay = delayMinutes >= 15 || trip.status === 'delayed_confirmed';
              const isNearDelay = !isMajorDelay && delayMinutes > 0;
              const isDelayedException = isMajorDelay || isNearDelay;

              let statusColor = '#1E9E63';
              let timingBadgeClasses =
                'bg-[#1E9E63]/10 text-[#1E9E63] dark:text-emerald-300 border border-[#1E9E63]/30';
              let timingLabel = 'في الموعد';

              if (isMajorDelay) {
                statusColor = '#D92D20';
                timingBadgeClasses =
                  'bg-[#D92D20]/12 text-[#D92D20] dark:text-red-300 border border-[#D92D20]/35';
                timingLabel = delayMinutes > 0 ? `متأخر ${delayMinutes} د` : 'متأخر';
              } else if (isNearDelay) {
                statusColor = '#E5A100';
                timingBadgeClasses =
                  'bg-[#E5A100]/12 text-[#855C00] dark:text-amber-300 border border-[#E5A100]/45';
                timingLabel = `متأخر ${delayMinutes} د`;
              }

              const effectiveProgress = notDeparted ? 0 : progressPercent;

              return (
                <button
                  key={trip.id}
                  type="button"
                  onClick={() => onSelectTrip && onSelectTrip(trip)}
                  className="w-full text-right px-3.5 py-2 rounded-xl bg-[#F6F3FB] dark:bg-slate-800/70 hover:bg-white dark:hover:bg-slate-800 border border-[#DDD6EE] dark:border-slate-700 hover:border-[#9B84D6] transition-colors flex flex-col gap-1 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2D0184]/25"
                >
                  {/* Line 1: Primary Bus Badge + Route + Explicit Timing Status & Exception Badges */}
                  <div className="flex items-center justify-between gap-2.5 min-w-0 w-full">
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <span className="px-2 py-0.5 rounded-lg bg-[#2D0184] text-white font-mono text-[12px] font-bold shrink-0">
                        {trip.busId || '—'}
                      </span>
                      {!isDelayedException && (
                        <span
                          className="w-2 h-2 rounded-full bg-[#1E9E63] shrink-0 ring-2 ring-[#1E9E63]/20"
                          aria-hidden="true"
                        />
                      )}
                      <span
                        className="text-[13.5px] font-bold text-[#2D0184] dark:text-slate-100 truncate min-w-0"
                        title={routeLabel}
                      >
                        {routeLabel}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
                      {awaitingArrival && (
                        <span className="px-2 py-0.5 rounded-full text-[11.5px] font-bold shrink-0 whitespace-nowrap bg-[#E5A100]/12 text-[#855C00] dark:text-amber-300 border border-[#E5A100]/40">
                          بانتظار تأكيد الوصول
                        </span>
                      )}
                      {hasConflict && (
                        <span
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11.5px] font-bold shrink-0 whitespace-nowrap bg-[#D92D20]/10 text-[#D92D20] dark:text-red-300 border border-[#D92D20]/30"
                          title="يوجد تعارض مجدول في هذه الرحلة"
                        >
                          <AlertTriangle className="w-3 h-3 shrink-0" />
                          <span>تعارض</span>
                        </span>
                      )}
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11.5px] font-bold shrink-0 whitespace-nowrap tabular-nums ${timingBadgeClasses}`}
                      >
                        {timingLabel}
                      </span>
                    </div>
                  </div>

                  {/* Line 2: Driver (First+Last w/ Full Name Tooltip) + Time Range + 10px Progress Bar + ETA + Progress/Not Departed */}
                  <div className="flex items-center gap-3 min-w-0 w-full">
                    <div className="flex items-center gap-2.5 min-w-0 shrink-0">
                      <span
                        className="text-[13px] font-semibold text-[#1F1840] dark:text-slate-100 truncate w-[124px] text-right shrink-0"
                        title={trip.driverName || 'غير محدد'}
                      >
                        {shortDriver}
                      </span>

                      <span
                        dir="ltr"
                        className="font-mono tabular-nums text-[13px] font-bold text-[#2D0184] dark:text-slate-100 whitespace-nowrap shrink-0"
                      >
                        {trip.departureTime} – {trip.arrivalTime}
                      </span>
                    </div>

                    <div className="flex items-center gap-2.5 flex-1 min-w-0 py-0.5">
                      {/* 10px Progress Bar (#E4DCF5 Track) with Compact Side-View DMTC Bus SVG */}
                      <div className="relative flex-1 min-w-[70px] h-2.5 rounded-full bg-[#E4DCF5] dark:bg-slate-700 mx-8">
                        <motion.div
                          className="h-full rounded-full"
                          style={{ backgroundColor: statusColor }}
                          initial={{ width: 0 }}
                          animate={{ width: `${effectiveProgress}%` }}
                          transition={{ duration: 0.7, ease: [0.25, 1, 0.5, 1] }}
                        />
                        <motion.div
                          className="absolute top-1/2 pointer-events-none"
                          style={{
                            transform: 'translate(-50%, -50%)',
                            filter: 'drop-shadow(0 1px 2px rgba(0,0,0,.22))',
                          }}
                          initial={{ left: '100%' }}
                          animate={{ left: `${100 - effectiveProgress}%` }}
                          transition={{ duration: 0.7, ease: [0.25, 1, 0.5, 1] }}
                          aria-hidden="true"
                        >
                          <svg
                            viewBox="0 0 120 56"
                            width={74}
                            height={35}
                            xmlns="http://www.w3.org/2000/svg"
                            className="block"
                          >
                            <path
                              d="M 14 3 H 110 Q 116 3 116 9 V 37 Q 116 43 110 43 H 10 Q 4 43 4 37 V 17.5 Q 5 5 14 3 Z"
                              fill="#1fa36b"
                            />
                            <path
                              d="M 16 4.5 H 108"
                              stroke="#4fd199"
                              strokeWidth="1.2"
                              strokeLinecap="round"
                              opacity="0.55"
                            />
                            <path
                              d="M 7.5 17 Q 8.5 8 15.5 7 H 22 V 17.5 H 7.5 Z"
                              fill="#dff3ff"
                            />
                            <g fill="#dff3ff">
                              <rect x="25.5" y="7" width="14" height="9" rx="2" />
                              <rect x="42.5" y="7" width="14" height="9" rx="2" />
                              <rect x="59.5" y="7" width="14" height="9" rx="2" />
                              <rect x="76.5" y="7" width="14" height="9" rx="2" />
                              <rect x="93.5" y="7" width="15.5" height="9" rx="2" />
                            </g>
                            <text
                              x="64"
                              y="30"
                              textAnchor="middle"
                              fontFamily="Tajawal, Cairo, sans-serif"
                              fontSize="13.5"
                              fontWeight="800"
                              fill="#ffffff"
                            >
                              درة المنورة
                            </text>
                            <text
                              x="64"
                              y="40.5"
                              textAnchor="middle"
                              fontFamily="Arial, sans-serif"
                              fontSize="9.5"
                              fontWeight="800"
                              letterSpacing="1.8"
                              fill="#ffffff"
                            >
                              DMTC
                            </text>
                            <rect x="2" y="29" width="4.5" height="5" rx="1.2" fill="#ffd54a" />
                            <rect x="114.5" y="29" width="2.5" height="5" rx="1" fill="#ff7675" />
                            <circle cx="28" cy="43.5" r="8.2" fill="#157a4f" />
                            <circle cx="92" cy="43.5" r="8.2" fill="#157a4f" />
                            <circle cx="28" cy="44.5" r="7" fill="#2b2b2b" />
                            <circle cx="28" cy="44.5" r="3" fill="#cfd8dc" />
                            <circle cx="92" cy="44.5" r="7" fill="#2b2b2b" />
                            <circle cx="92" cy="44.5" r="3" fill="#cfd8dc" />
                          </svg>
                        </motion.div>
                      </div>

                      {/* ETA + Progress Percentage or "لم تنطلق" */}
                      <div className="flex items-center gap-2 shrink-0">
                        {isCompleted ? (
                          <span className="text-[12px] font-bold text-[#1E9E63] whitespace-nowrap">
                            وصلت
                          </span>
                        ) : notDeparted ? (
                          <span
                            className="text-[12px] font-semibold text-[#5B5670] dark:text-slate-300 font-mono tabular-nums whitespace-nowrap"
                            title={`موعد الوصول المتوقع: ${trip.arrivalTime}`}
                          >
                            ETA {trip.arrivalTime}
                          </span>
                        ) : (
                          <span
                            className="text-[12px] font-bold text-[#2D0184] dark:text-[#9B84D6] font-mono tabular-nums whitespace-nowrap"
                            title={`الوصول المتوقع: ${trip.arrivalTime}`}
                          >
                            متبقي {formatEtaRemaining(trip.remainingMinutes)}
                          </span>
                        )}

                        {notDeparted ? (
                          <span className="px-2 py-0.5 rounded-md bg-[#E4DCF5]/70 dark:bg-slate-700 text-[#5B5670] dark:text-slate-200 text-[12px] font-bold whitespace-nowrap">
                            لم تنطلق
                          </span>
                        ) : (
                          <span className="font-mono tabular-nums text-[14px] font-extrabold text-[#2D0184] dark:text-white whitespace-nowrap min-w-[38px] text-left">
                            {progressPercent}%
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      )}
    </section>
  );
};
