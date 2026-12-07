import React from 'react';
import { AlertTriangle, Bus, CalendarDays, CheckCircle2, Clock } from 'lucide-react';
import { ScheduleKPIs } from '../services/scheduleEngine';

interface KPICardsProps {
  kpis: ScheduleKPIs;
  activeFilter?: string;
  onSelectFilter?: (filter: string) => void;
  onOpenDelayedDrawer?: () => void;
  operationalDate?: string;
}

export const KPICards: React.FC<KPICardsProps> = ({
  kpis,
  activeFilter = 'all',
  onSelectFilter,
  onOpenDelayedDrawer,
  operationalDate,
}) => {
  void operationalDate;

  const delayedCount = kpis.delayedConfirmedTrips + kpis.unconfirmedExceededTrips;
  const completedPct =
    kpis.totalTrips > 0 ? Math.round((kpis.completedTrips / kpis.totalTrips) * 100) : 0;
  const onRoadBuses = kpis.inProgressBusesCount ?? kpis.inProgressTrips;

  // Ordered from right to left in RTL grid: متأخرة، على الطريق، قادمة، مكتملة، رحلات اليوم
  const cards = [
    {
      id: 'delayed',
      title: 'متأخرة',
      value: delayedCount,
      subtitle: delayedCount === 0 ? 'لا توجد تأخيرات' : 'تأخير نشط · اضغط للعرض',
      subtitleAlert: delayedCount > 0,
      topStripClass: delayedCount === 0 ? 'border-t-[#1E9E63]' : 'border-t-[#D92D20]',
      Icon: delayedCount === 0 ? CheckCircle2 : AlertTriangle,
      iconWrapperClass:
        delayedCount === 0
          ? 'bg-[#1E9E63]/10 text-[#1E9E63] dark:bg-[#1E9E63]/20 dark:text-emerald-300'
          : 'bg-[#D92D20]/12 text-[#D92D20] dark:bg-[#D92D20]/25 dark:text-red-300',
    },
    {
      id: 'in_progress',
      title: 'على الطريق',
      value: kpis.inProgressTrips,
      subtitle: `${onRoadBuses} حافلة`,
      subtitleAlert: false,
      topStripClass: 'border-t-[#2E76C1]',
      Icon: Bus,
      iconWrapperClass:
        'bg-[#2E76C1]/10 text-[#2E76C1] dark:bg-[#2E76C1]/20 dark:text-blue-300',
    },
    {
      id: 'upcoming',
      title: 'قادمة',
      value: kpis.upcomingTrips,
      subtitle: kpis.upcomingTrips === 0 ? 'لا توجد رحلات قادمة' : 'بانتظار الانطلاق',
      subtitleAlert: false,
      topStripClass: 'border-t-[#9B84D6]',
      Icon: Clock,
      iconWrapperClass:
        'bg-[#F4F0FB] text-[#5B33B8] dark:bg-slate-700/70 dark:text-slate-300',
    },
    {
      id: 'completed',
      title: 'مكتملة',
      value: kpis.completedTrips,
      subtitle: `${kpis.completedTrips} من ${kpis.totalTrips} · ${completedPct}%`,
      subtitleAlert: false,
      topStripClass: 'border-t-[#1E9E63]',
      Icon: CheckCircle2,
      iconWrapperClass:
        'bg-[#1E9E63]/10 text-[#1E9E63] dark:bg-[#1E9E63]/20 dark:text-emerald-300',
    },
    {
      id: 'all',
      title: 'رحلات اليوم',
      value: kpis.totalTrips,
      subtitle:
        kpis.conflictCount > 0
          ? `منها ${kpis.conflictCount} متعارضة`
          : `${kpis.uniqueBusesCount} حافلة مجدولة`,
      subtitleAlert: kpis.conflictCount > 0,
      topStripClass: 'border-t-[#2D0184] dark:border-t-[#9B84D6]',
      Icon: CalendarDays,
      iconWrapperClass:
        'bg-[#2D0184]/10 text-[#2D0184] dark:bg-[#2D0184]/35 dark:text-[#E4DCF5]',
    },
  ];

  return (
    <div className="w-full grid grid-cols-5 gap-4 select-none items-stretch">
      {cards.map((card) => {
        const isSelected = activeFilter === card.id;
        const isDelayedCard = card.id === 'delayed';
        const hasDelays = isDelayedCard && delayedCount > 0;
        const IconComponent = card.Icon;

        const handleCardClick = () => {
          if (isDelayedCard && onOpenDelayedDrawer) {
            onOpenDelayedDrawer();
          } else if (onSelectFilter) {
            onSelectFilter(card.id);
          }
        };

        return (
          <button
            key={card.id}
            type="button"
            onClick={handleCardClick}
            className={`min-w-0 w-full rounded-2xl p-4 text-right flex flex-col justify-between gap-2.5 border-t-4 transition-all cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2D0184]/30 ${
              hasDelays
                ? 'bg-[#D92D20]/[0.07] dark:bg-[#D92D20]/15 border border-[#D92D20]/45 dark:border-[#D92D20]/60 card-delayed-pulse'
                : 'card-white hover:border-[#9B84D6]'
            } ${card.topStripClass} ${
              isSelected && !isDelayedCard ? 'ring-2 ring-[#2D0184]/35' : ''
            }`}
          >
            {/* Top row: Title + Small Status Icon */}
            <div className="flex items-center justify-between gap-2 w-full min-w-0">
              <span
                className={`text-[14px] font-bold leading-snug truncate ${
                  hasDelays
                    ? 'text-[#D92D20] dark:text-red-300'
                    : 'text-[#5B5670] dark:text-slate-200'
                }`}
              >
                {card.title}
              </span>
              <span
                className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${card.iconWrapperClass}`}
                aria-hidden="true"
              >
                <IconComponent className="w-4 h-4" />
              </span>
            </div>

            {/* Primary Value */}
            <div className="flex items-baseline justify-between gap-2 min-w-0">
              <span
                className={`text-[36px] font-extrabold font-mono tabular-nums leading-none ${
                  hasDelays
                    ? 'text-[#D92D20] dark:text-red-400'
                    : 'text-[#2D0184] dark:text-slate-100'
                }`}
              >
                {card.value}
              </span>
            </div>

            {/* 13px Subtitle Line */}
            <p
              className={`text-[13px] font-semibold leading-tight truncate tabular-nums ${
                card.subtitleAlert
                  ? 'text-[#D92D20] dark:text-red-300'
                  : 'text-[#5B5670] dark:text-slate-300'
              }`}
              title={card.subtitle}
            >
              {card.subtitle}
            </p>
          </button>
        );
      })}
    </div>
  );
};
