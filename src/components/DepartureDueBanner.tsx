import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Clock,
  ChevronRight,
  ChevronLeft,
  Check,
  Eye,
  X,
  AlertTriangle,
  BellRing,
} from 'lucide-react';
import { Trip } from '../types';
import { formatShortDriverName } from '../services/dateTimeUtils';
import { hasTripDeparted } from '../services/scheduleEngine';

export interface DepartureDueItem {
  trip: Trip;
  elapsedSeconds: number;
  isOverdue: boolean;
}

interface DepartureDueBannerProps {
  trips: Trip[];
  currentTime: Date;
  confirmDeadlineMinutes?: number;
  onConfirmDeparture: (tripId: string) => void;
  onViewTripDetails: (trip: Trip) => void;
}

function formatElapsedTimer(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `+${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const DepartureDueBanner: React.FC<DepartureDueBannerProps> = ({
  trips,
  currentTime,
  confirmDeadlineMinutes = 5,
  onConfirmDeparture,
  onViewTripDetails,
}) => {
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [dismissedKeys, setDismissedKeys] = useState<Set<string>>(() => new Set());
  const [isManuallyCollapsed, setIsManuallyCollapsed] = useState(false);

  const deadlineSec = Math.max(1, confirmDeadlineMinutes) * 60;
  const nowMs = currentTime.getTime();

  const dueItems: DepartureDueItem[] = useMemo(() => {
    const list: DepartureDueItem[] = [];
    for (const trip of trips) {
      if (
        trip.deleted === true ||
        trip.actualStatus === 'cancelled' ||
        trip.status === 'cancelled' ||
        trip.status === 'completed_actual' ||
        trip.status === 'completed_scheduled' ||
        trip.isElapsedAtImport ||
        hasTripDeparted(trip)
      ) {
        continue;
      }

      const depMs = new Date(trip.departureDateTime).getTime();
      if (Number.isNaN(depMs)) continue;

      const diffSec = Math.floor((nowMs - depMs) / 1000);
      if (diffSec < 0) continue;

      // Keep due/overdue trips visible within reasonable operational day (12h max after departure)
      if (diffSec > 12 * 3600) continue;

      const isOverdue = diffSec >= deadlineSec || trip.actualStatus === 'delayed';
      list.push({
        trip,
        elapsedSeconds: diffSec,
        isOverdue,
      });
    }

    // Prioritize overdue trips first, then most recently due
    list.sort((a, b) => {
      if (a.isOverdue !== b.isOverdue) return a.isOverdue ? -1 : 1;
      return b.elapsedSeconds - a.elapsedSeconds;
    });
    return list;
  }, [trips, nowMs, deadlineSec]);

  // Clear stale dismissed keys once trips are handled or resolved
  useEffect(() => {
    const activeKeySet = new Set(
      dueItems.map((item) => `${item.trip.id}|${item.trip.departureDateTime}`)
    );
    setDismissedKeys((prev) => {
      let changed = false;
      const next = new Set<string>();
      for (const k of prev) {
        if (activeKeySet.has(k)) {
          next.add(k);
        } else {
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [dueItems]);

  // Overdue items always remain visible until handled; non-overdue respect manual dismissal
  const visibleItems = useMemo(() => {
    if (isManuallyCollapsed) {
      return dueItems.filter((item) => item.isOverdue);
    }
    return dueItems.filter((item) => {
      if (item.isOverdue) return true;
      const key = `${item.trip.id}|${item.trip.departureDateTime}`;
      return !dismissedKeys.has(key);
    });
  }, [dueItems, dismissedKeys, isManuallyCollapsed]);

  const hiddenDueCount = dueItems.length - visibleItems.length;

  useEffect(() => {
    if (activeIndex >= visibleItems.length) {
      setActiveIndex(0);
    }
  }, [visibleItems.length, activeIndex]);

  // Auto-cycle every 6s when multiple due trips exist, pause on hover
  useEffect(() => {
    if (visibleItems.length <= 1 || isPaused) return;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % visibleItems.length);
    }, 6000);
    return () => window.clearInterval(timer);
  }, [visibleItems.length, isPaused]);

  if (dueItems.length === 0) {
    return null;
  }

  const currentItem = visibleItems[activeIndex] || visibleItems[0];

  const handleDismissCurrent = () => {
    if (!currentItem || currentItem.isOverdue) return;
    const key = `${currentItem.trip.id}|${currentItem.trip.departureDateTime}`;
    setDismissedKeys((prev) => {
      const next = new Set(prev);
      next.add(key);
      return next;
    });
  };

  const handleRestoreAll = () => {
    setDismissedKeys(new Set());
    setIsManuallyCollapsed(false);
    setActiveIndex(0);
  };

  return (
    <div className="w-full">
      <AnimatePresence initial={false}>
        {currentItem && (
          <motion.div
            key="departure-due-bar"
            initial={{ height: 0, opacity: 0, y: -12 }}
            animate={{ height: 'auto', opacity: 1, y: 0 }}
            exit={{ height: 0, opacity: 0, y: -12 }}
            transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
          >
            <div
              role="region"
              aria-live="polite"
              aria-label={currentItem.isOverdue ? 'تنبيه رحلة لم تنطلق في موعدها' : 'تنبيه حان وقت الانطلاق'}
              onMouseEnter={() => setIsPaused(true)}
              onMouseLeave={() => setIsPaused(false)}
              className={`w-full min-h-[64px] px-4 py-2.5 rounded-[8px] border border-r-4 flex items-center justify-between gap-3 transition-colors shadow-2xs ${
                currentItem.isOverdue
                  ? 'bg-[#D92D20]/8 dark:bg-[#3A1417] border-[#D92D20]/30 dark:border-red-800/70 border-r-[#D92D20]'
                  : 'bg-[#2E76C1]/8 dark:bg-[#102240] border-[#2E76C1]/25 dark:border-blue-800/70 border-r-[#2E76C1]'
              }`}
            >
              {/* Right Side (RTL start): Status icon, headline, trip details, elapsed counter */}
              <div className="flex items-center gap-3 min-w-0 flex-1 overflow-hidden">
                <div
                  className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                    currentItem.isOverdue
                      ? 'bg-[#D92D20]/15 text-[#D92D20] dark:text-red-300'
                      : 'bg-[#2E76C1]/15 text-[#2E76C1] dark:text-blue-300'
                  }`}
                >
                  {currentItem.isOverdue ? (
                    <AlertTriangle className="w-5 h-5" />
                  ) : (
                    <Clock className="w-5 h-5" />
                  )}
                </div>

                <span
                  className={`text-sm font-black whitespace-nowrap shrink-0 ${
                    currentItem.isOverdue
                      ? 'text-[#D92D20] dark:text-red-300'
                      : 'text-[#2D0184] dark:text-blue-100'
                  }`}
                >
                  {currentItem.isOverdue ? 'لم تنطلق في موعدها' : 'حان وقت الانطلاق'}
                </span>

                <span className="text-[#DDD6EE] dark:text-slate-600 shrink-0" aria-hidden="true">
                  |
                </span>

                <div className="flex items-center gap-2.5 min-w-0 flex-wrap text-xs sm:text-[13px]">
                  <span className="font-mono font-black px-2 py-0.5 rounded bg-white/85 dark:bg-slate-900/70 text-[#2D0184] dark:text-slate-100 border border-[#DDD6EE] dark:border-slate-700 shrink-0">
                    {currentItem.trip.tripNumber}
                  </span>

                  <span className="font-mono font-bold text-[#2E76C1] dark:text-blue-300 shrink-0">
                    حافلة {currentItem.trip.busId}
                  </span>

                  <span className="font-bold text-[#1F1840] dark:text-slate-200 truncate max-w-[260px]">
                    {currentItem.trip.origin} ← {currentItem.trip.destination}
                  </span>

                  <span
                    className="font-semibold text-[#5B5670] dark:text-slate-300 truncate max-w-[160px]"
                    title={currentItem.trip.driverName}
                  >
                    السائق: {formatShortDriverName(currentItem.trip.driverName)}
                  </span>

                  <span
                    dir="ltr"
                    className={`font-mono tabular-nums font-black px-2 py-0.5 rounded shrink-0 ${
                      currentItem.isOverdue
                        ? 'bg-[#D92D20] text-white'
                        : 'bg-[#2E76C1]/15 text-[#2E76C1] dark:text-blue-200'
                    }`}
                  >
                    {formatElapsedTimer(currentItem.elapsedSeconds)}
                  </span>
                </div>
              </div>

              {/* Left Side (RTL end): Pagination (if > 1) + Action buttons */}
              <div className="flex items-center gap-2 shrink-0">
                {visibleItems.length > 1 && (
                  <div className="flex items-center gap-1 bg-white/85 dark:bg-slate-900/70 border border-[#DDD6EE] dark:border-slate-700 rounded-lg px-1.5 py-1 text-xs font-bold text-[#2D0184] dark:text-slate-200">
                    <button
                      type="button"
                      onClick={() =>
                        setActiveIndex((prev) => (prev - 1 + visibleItems.length) % visibleItems.length)
                      }
                      aria-label="الرحلة السابقة"
                      className="p-0.5 rounded hover:bg-[#F4F0FB] dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                    <span className="px-1 font-mono tabular-nums whitespace-nowrap">
                      {activeIndex + 1} من {visibleItems.length}
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveIndex((prev) => (prev + 1) % visibleItems.length)}
                      aria-label="الرحلة التالية"
                      className="p-0.5 rounded hover:bg-[#F4F0FB] dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                  </div>
                )}

                {currentItem.isOverdue ? (
                  <button
                    type="button"
                    onClick={() => onViewTripDetails(currentItem.trip)}
                    className="h-9 inline-flex items-center gap-1.5 px-4 rounded-lg bg-[#D92D20] hover:bg-[#b92218] text-white text-xs font-black transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Eye className="w-4 h-4 shrink-0" />
                    <span>عرض</span>
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => onConfirmDeparture(currentItem.trip.id)}
                      className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-lg bg-[#2D0184] hover:bg-[#5B33B8] text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Check className="w-4 h-4 shrink-0" />
                      <span>تأكيد الانطلاق</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onViewTripDetails(currentItem.trip)}
                      className="h-9 inline-flex items-center gap-1.5 px-3 rounded-lg bg-white/85 dark:bg-slate-900/70 hover:bg-white dark:hover:bg-slate-800 border border-[#DDD6EE] dark:border-slate-600 text-[#2D0184] dark:text-slate-100 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <span>تفاصيل</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleDismissCurrent}
                      aria-label="إخفاء التنبيه مؤقتاً"
                      title="إخفاء التنبيه مؤقتاً"
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-[#5B5670] dark:text-slate-300 hover:bg-white/80 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Small Indicator when one or more due trips were manually closed */}
      {hiddenDueCount > 0 && (
        <div className="mt-1.5 flex justify-start">
          <button
            type="button"
            onClick={handleRestoreAll}
            className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-[#2E76C1]/10 dark:bg-[#102240] border border-[#2E76C1]/35 dark:border-blue-800/70 text-[#2D0184] dark:text-blue-200 text-xs font-bold hover:bg-[#2E76C1]/18 dark:hover:bg-blue-950 transition-colors cursor-pointer"
          >
            <BellRing className="w-3.5 h-3.5 text-[#2E76C1]" />
            <span>
              {hiddenDueCount} {hiddenDueCount === 1 ? 'رحلة حان وقت انطلاقها' : 'رحلات حان وقت انطلاقها'} بانتظار التأكيد (إظهار)
            </span>
          </button>
        </div>
      )}
    </div>
  );
};
