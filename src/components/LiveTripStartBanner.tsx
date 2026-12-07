import React, { useMemo } from 'react';
import { Bus, Users, Navigation, ArrowLeft, X, Play } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { Trip } from '../types';
import { formatShortDriverName } from '../services/dateTimeUtils';

interface LiveTripStartBannerProps {
  trips: Trip[];
  currentTime: Date;
  newlyStartedIds: Set<string>;
  dismissedIds: Set<string>;
  onSelectTrip: (trip: Trip) => void;
  onDismissTrip: (tripId: string) => void;
}

const LAUNCH_WINDOW_MS = 5 * 60 * 1000;

export const LiveTripStartBanner: React.FC<LiveTripStartBannerProps> = ({
  trips,
  currentTime,
  newlyStartedIds,
  dismissedIds,
  onSelectTrip,
  onDismissTrip,
}) => {
  const currentMs = currentTime.getTime();

  const startedTrips = useMemo(() => {
    return trips
      .filter((trip) => {
        if (dismissedIds.has(trip.id)) return false;
        if (trip.status === 'cancelled' || trip.actualStatus === 'cancelled') return false;
        const isActive =
          trip.status === 'in_progress_scheduled' || trip.status === 'started_actual';
        if (!isActive) return false;

        const depMs = new Date(trip.departureDateTime).getTime();
        const elapsedMs = currentMs - depMs;
        const inRecentWindow = elapsedMs >= 0 && elapsedMs <= LAUNCH_WINDOW_MS;
        return inRecentWindow || newlyStartedIds.has(trip.id);
      })
      .sort(
        (a, b) =>
          new Date(b.departureDateTime).getTime() - new Date(a.departureDateTime).getTime()
      );
  }, [trips, currentMs, newlyStartedIds, dismissedIds]);

  if (startedTrips.length === 0) return null;

  return (
    <section
      aria-live="polite"
      aria-label="إشعارات بدء الرحلات المباشرة"
      className="space-y-2.5"
    >
      <AnimatePresence initial={false}>
        {startedTrips.map((trip) => {
          const depMs = new Date(trip.departureDateTime).getTime();
          const elapsedSec = Math.max(0, Math.floor((currentMs - depMs) / 1000));
          const elapsedMin = Math.floor(elapsedSec / 60);
          const timingLabel =
            elapsedMin === 0 ? 'بدأت للتو' : `بدأت منذ ${elapsedMin} دقيقة`;
          const progressPercent = Math.round(trip.progress * 100);

          return (
            <motion.div
              key={trip.id}
              initial={{ opacity: 0, y: -12, scale: 0.99 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.99 }}
              transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
              className="w-full rounded-2xl bg-white dark:bg-[#131C31] border border-[#1E9E63] dark:border-emerald-500/60 p-3.5 sm:p-4 shadow-sm flex flex-col lg:flex-row items-start lg:items-center justify-between gap-3"
            >
              {/* Live Launch Info */}
              <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                <div className="w-10 h-10 rounded-xl bg-[#1E9E63] text-white flex items-center justify-center shrink-0 shadow-sm">
                  <Play className="w-4 h-4 fill-current" />
                </div>

                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-black text-[#1E9E63] dark:text-emerald-400">
                      <span className="relative flex h-2 w-2 shrink-0">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#1E9E63] opacity-75" />
                        <span className="relative inline-flex rounded-full h-2 w-2 bg-[#1E9E63]" />
                      </span>
                      <span>بدأت الرحلة الآن</span>
                    </span>
                    <span aria-hidden="true" className="text-[#DDD6EE] dark:text-slate-600">
                      ·
                    </span>
                    <span className="font-mono font-black text-sm text-[#2D0184] dark:text-white">
                      رحلة {trip.tripNumber}
                    </span>
                    <span aria-hidden="true" className="text-[#DDD6EE] dark:text-slate-600">
                      ·
                    </span>
                    <span className="font-mono tabular-nums font-bold text-[#2E76C1]">
                      انطلقت {trip.departureTime} ({timingLabel})
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#5B5670] dark:text-slate-300 font-semibold">
                    <span className="inline-flex items-center gap-1 font-bold text-[#1F1840] dark:text-slate-100">
                      <Navigation className="w-3.5 h-3.5 text-[#FC6801] shrink-0" />
                      <span>
                        {trip.origin} ← {trip.destination}
                      </span>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 font-mono font-bold text-[#2D0184] dark:text-[#9B84D6]">
                      <Bus className="w-3.5 h-3.5 text-[#2E76C1] shrink-0" />
                      <span>{trip.busId}</span>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>الكابتن: {formatShortDriverName(trip.driverName)}</span>
                    {trip.passengerCount !== undefined && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 font-mono tabular-nums font-bold">
                          <Users className="w-3.5 h-3.5 text-[#2E76C1]" />
                          <span>{trip.passengerCount} راكب</span>
                        </span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums font-bold text-[#1E9E63] dark:text-emerald-400">
                      التقدم {progressPercent}%
                    </span>
                  </div>
                </div>
              </div>

              {/* Interactive Controls */}
              <div className="flex items-center gap-2 shrink-0 w-full lg:w-auto justify-end">
                <button
                  type="button"
                  onClick={() => onSelectTrip(trip)}
                  className="min-h-10 px-4 py-2 rounded-xl bg-[#2D0184] hover:bg-[#5B33B8] text-white text-xs font-black flex items-center gap-1.5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2E76C1]"
                >
                  <span>متابعة الحافلة والركاب</span>
                  <ArrowLeft className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  onClick={() => onDismissTrip(trip.id)}
                  aria-label={`إخفاء إشعار بدء رحلة ${trip.tripNumber}`}
                  className="min-w-10 min-h-10 p-2 rounded-xl bg-[#F6F3FB] dark:bg-slate-800 hover:bg-[#F4F0FB] dark:hover:bg-slate-700 text-[#5B5670] dark:text-slate-300 border border-[#DDD6EE] dark:border-slate-700 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2E76C1]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </section>
  );
};
