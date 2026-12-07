import React, { useMemo, useState, useRef, useEffect } from 'react';
import {
  Calendar,
  Download,
  FileSpreadsheet,
  Filter,
  Layers,
  TrendingUp,
  Activity,
  Tag,
  Upload,
  X,
  Check,
  Flame,
  Briefcase,
  Users,
  Globe,
  ShieldAlert,
  CalendarX,
  Bus,
  Tags,
  Clock,
  Navigation,
  ArrowLeft,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { RouteSegment, RouteMetaState, AppSettings } from '../types';
import { STATISTICS_CONFIG } from '../config/statisticsConfig';
import {
  addDaysToDateString,
  getOperationalDateString,
  normalizeToWesternDigits,
} from '../services/dateTimeUtils';
import { buildCategoryColorMap } from '../services/routeClassifier';
import { downloadSampleRouteExcelTemplate } from '../services/routeExcelParser';
import {
  exportRouteMatrixToExcel,
  exportRouteMatrixToPDF,
  MatrixDayColumn,
} from '../services/reportExporter';

interface StatisticsDashboardProps {
  segments: RouteSegment[];
  routeMeta: RouteMetaState;
  currentTime: Date;
  settings: AppSettings;
  exportedBy?: string;
  onOpenImport: () => void;
  onOpenClassificationSettings: () => void;
}

type DrawerMode =
  | {
      kind: 'cell';
      category: string | null;
      dateStr: string;
      weekdayLabel: string;
      shortDateLabel: string;
    }
  | {
      kind: 'no_date';
    }
  | {
      kind: 'unassigned_bus';
    };

function parseDateParts(dateStr: string): { y: number; m: number; d: number } | null {
  const parts = dateStr.split('-').map((n) => parseInt(n, 10));
  if (parts.length !== 3 || parts.some(isNaN)) return null;
  return { y: parts[0], m: parts[1], d: parts[2] };
}

function formatDayColumn(dateStr: string): MatrixDayColumn {
  const parts = parseDateParts(dateStr);
  if (!parts) {
    return { dateStr, weekdayLabel: '', shortDateLabel: dateStr };
  }
  const utcDate = new Date(Date.UTC(parts.y, parts.m - 1, parts.d, 12, 0, 0));
  let weekdayLabel = '';
  try {
    weekdayLabel = normalizeToWesternDigits(
      new Intl.DateTimeFormat('ar-SA', {
        weekday: 'short',
        timeZone: 'UTC',
      }).format(utcDate)
    );
  } catch {
    weekdayLabel = '';
  }
  const shortDateLabel = `${String(parts.d).padStart(2, '0')}/${String(parts.m).padStart(2, '0')}`;
  return { dateStr, weekdayLabel, shortDateLabel };
}

function isFridayDate(dateStr: string): boolean {
  const parts = parseDateParts(dateStr);
  if (!parts) return false;
  return new Date(Date.UTC(parts.y, parts.m - 1, parts.d, 12, 0, 0)).getUTCDay() === 5;
}

function getHeatmapCellColors(val: number, maxCellCount: number): {
  backgroundColor: string;
  color: string;
} {
  const ratio = maxCellCount > 0 ? val / maxCellCount : 0;
  const isDarkTier = ratio >= 0.6;
  // Blend #31037F (49, 3, 127) over white so contrast is >= 5.9:1 across all tiers
  const alpha = isDarkTier
    ? 0.72 + ((ratio - 0.6) / 0.4) * 0.22
    : 0.09 + (ratio / 0.6) * 0.25;
  const r = Math.round(255 - (255 - 49) * alpha);
  const g = Math.round(255 - (255 - 3) * alpha);
  const b = Math.round(255 - (255 - 127) * alpha);
  return {
    backgroundColor: `rgb(${r}, ${g}, ${b})`,
    color: isDarkTier ? '#FFFFFF' : '#31037F',
  };
}

function formatArabicMonthPeriodLabel(startStr: string, endStr: string): string {
  const s = parseDateParts(startStr);
  const e = parseDateParts(endStr);
  if (!s || !e) return `${startStr} – ${endStr}`;
  const sDate = new Date(Date.UTC(s.y, s.m - 1, s.d, 12, 0, 0));
  const eDate = new Date(Date.UTC(e.y, e.m - 1, e.d, 12, 0, 0));
  try {
    const fmt = new Intl.DateTimeFormat('ar-SA-u-nu-latn', {
      day: 'numeric',
      month: 'long',
      timeZone: 'UTC',
    });
    return `${normalizeToWesternDigits(fmt.format(sDate))} – ${normalizeToWesternDigits(fmt.format(eDate))}`;
  } catch {
    return `${startStr} – ${endStr}`;
  }
}

export const StatisticsDashboard: React.FC<StatisticsDashboardProps> = ({
  segments,
  routeMeta,
  currentTime,
  settings,
  exportedBy,
  onOpenImport,
  onOpenClassificationSettings,
}) => {
  const planningDaysCount = Math.max(
    1,
    Math.min(60, routeMeta.planningDaysCount || STATISTICS_CONFIG.DEFAULT_PLANNING_DAYS)
  );
  const peakThreshold = Math.max(
    1,
    routeMeta.peakSegmentThreshold || STATISTICS_CONFIG.DEFAULT_PEAK_SEGMENT_THRESHOLD
  );

  // Automatic 10-day window starting Today in Saudi time (Asia/Riyadh, UTC+3)
  const todayStr = useMemo(
    () => getOperationalDateString(currentTime, STATISTICS_CONFIG.SAUDI_TIMEZONE),
    [currentTime]
  );
  const tomorrowStr = useMemo(() => addDaysToDateString(todayStr, 1), [todayStr]);

  const days: MatrixDayColumn[] = useMemo(() => {
    const list: MatrixDayColumn[] = [];
    for (let i = 0; i < planningDaysCount; i++) {
      list.push(formatDayColumn(addDaysToDateString(todayStr, i)));
    }
    return list;
  }, [todayStr, planningDaysCount]);

  const periodTitle = useMemo(() => {
    const first = days[0]?.dateStr || todayStr;
    const last = days[days.length - 1]?.dateStr || todayStr;
    return formatArabicMonthPeriodLabel(first, last);
  }, [days, todayStr]);

  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [isCatFilterOpen, setIsCatFilterOpen] = useState<boolean>(false);
  const [drawerState, setDrawerState] = useState<DrawerMode | null>(null);
  const [isExportingPdf, setIsExportingPdf] = useState<boolean>(false);
  const catFilterRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (catFilterRef.current && !catFilterRef.current.contains(e.target as Node)) {
        setIsCatFilterOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (!drawerState) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerState(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerState]);

  // Separate cancelled, no-date, next-2-day unassigned bus, and uncategorized distinct titles
  const {
    activeSegments,
    allCategories,
    noDateSegments,
    unassignedBusNextTwoDays,
    uncategorizedDistinctTitlesCount,
  } = useMemo(() => {
    const active: RouteSegment[] = [];
    const noDate: RouteSegment[] = [];
    const unassigned2d: RouteSegment[] = [];
    const uncatTitles = new Set<string>();
    const catCounts = new Map<string, number>();

    for (const seg of segments) {
      if (seg.status === 'ملغي') continue;
      active.push(seg);

      const cat = seg.category || STATISTICS_CONFIG.OTHER_CATEGORY;
      catCounts.set(cat, (catCounts.get(cat) || 0) + 1);

      if (!seg.routeStartDate) {
        noDate.push(seg);
      } else if (
        (seg.routeStartDate === todayStr || seg.routeStartDate === tomorrowStr) &&
        !seg.busNumber.trim()
      ) {
        unassigned2d.push(seg);
      }

      if (cat === STATISTICS_CONFIG.OTHER_CATEGORY) {
        const cleanTitle = (seg.cleanedTitle || seg.rawTitle || '').trim();
        if (cleanTitle) uncatTitles.add(cleanTitle);
      }
    }

    const cats = Array.from(catCounts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ar'))
      .map(([name]) => name);

    return {
      activeSegments: active,
      allCategories: cats,
      noDateSegments: noDate,
      unassignedBusNextTwoDays: unassigned2d,
      uncategorizedDistinctTitlesCount: uncatTitles.size,
    };
  }, [segments, todayStr, tomorrowStr]);

  const categoryColorMap = useMemo(
    () => buildCategoryColorMap(allCategories, routeMeta.categories),
    [allCategories, routeMeta.categories]
  );

  const displayedCategories = useMemo(() => {
    if (selectedCategories.length === 0) return allCategories;
    const set = new Set(selectedCategories);
    return allCategories.filter((c) => set.has(c));
  }, [allCategories, selectedCategories]);

  // Single-pass aggregation across the 10-day window
  const analytics = useMemo(() => {
    const daySet = new Set(days.map((d) => d.dateStr));
    const catFilterSet = selectedCategories.length > 0 ? new Set(selectedCategories) : null;

    const countsByCategoryAndDay: Record<string, Record<string, number>> = {};
    const segmentsByCategoryAndDay: Record<string, Record<string, RouteSegment[]>> = {};
    const segmentsByDay: Record<string, RouteSegment[]> = {};
    const rowTotals: Record<string, number> = {};
    const colTotals: Record<string, number> = {};

    for (const d of days) {
      colTotals[d.dateStr] = 0;
      segmentsByDay[d.dateStr] = [];
    }
    for (const cat of displayedCategories) {
      countsByCategoryAndDay[cat] = {};
      segmentsByCategoryAndDay[cat] = {};
      rowTotals[cat] = 0;
    }

    const segmentsInPeriod: RouteSegment[] = [];
    const distinctTrips = new Set<string>();
    const distinctClients = new Set<string>();
    const nationalityCounts = new Map<string, number>();
    let cancelledInPeriod = 0;

    for (const seg of segments) {
      if (!seg.routeStartDate || !daySet.has(seg.routeStartDate)) continue;
      if (seg.status === 'ملغي') {
        cancelledInPeriod++;
        continue;
      }

      const cat = seg.category || STATISTICS_CONFIG.OTHER_CATEGORY;
      if (catFilterSet && !catFilterSet.has(cat)) continue;

      if (!countsByCategoryAndDay[cat]) {
        countsByCategoryAndDay[cat] = {};
        segmentsByCategoryAndDay[cat] = {};
        rowTotals[cat] = 0;
      }

      countsByCategoryAndDay[cat][seg.routeStartDate] =
        (countsByCategoryAndDay[cat][seg.routeStartDate] || 0) + 1;
      if (!segmentsByCategoryAndDay[cat][seg.routeStartDate]) {
        segmentsByCategoryAndDay[cat][seg.routeStartDate] = [];
      }
      segmentsByCategoryAndDay[cat][seg.routeStartDate].push(seg);
      segmentsByDay[seg.routeStartDate].push(seg);

      rowTotals[cat] = (rowTotals[cat] || 0) + 1;
      colTotals[seg.routeStartDate] = (colTotals[seg.routeStartDate] || 0) + 1;
      segmentsInPeriod.push(seg);

      const tripKey = seg.tripName.trim();
      if (tripKey) distinctTrips.add(tripKey);

      const clientKey = (seg.clientCode || seg.clientName).trim();
      if (clientKey) distinctClients.add(clientKey);

      const nat = seg.nationality.trim();
      if (nat) {
        nationalityCounts.set(nat, (nationalityCounts.get(nat) || 0) + 1);
      }
    }

    let maxCellCount = 0;
    for (const cat of displayedCategories) {
      for (const d of days) {
        const val = countsByCategoryAndDay[cat]?.[d.dateStr] || 0;
        if (val > maxCellCount) maxCellCount = val;
      }
    }

    const grandTotal = segmentsInPeriod.length;
    const activeDaysCount = days.filter((d) => (colTotals[d.dateStr] || 0) > 0).length;
    const avgPerDay = days.length > 0 ? Number((grandTotal / days.length).toFixed(1)) : 0;

    let busiestDay: (MatrixDayColumn & { count: number }) | null = null;
    for (const d of days) {
      const c = colTotals[d.dateStr] || 0;
      if (c > 0 && (!busiestDay || c > busiestDay.count)) {
        busiestDay = { ...d, count: c };
      }
    }

    let topCategory: { name: string; count: number } | null = null;
    for (const cat of displayedCategories) {
      const c = rowTotals[cat] || 0;
      if (c > 0 && (!topCategory || c > topCategory.count)) {
        topCategory = { name: cat, count: c };
      }
    }
    const topCategoryPct =
      topCategory && grandTotal > 0 ? Math.round((topCategory.count / grandTotal) * 100) : 0;

    const nonZeroDays = days
      .map((d) => ({ ...d, count: colTotals[d.dateStr] || 0 }))
      .filter((d) => d.count > 0)
      .sort((a, b) => b.count - a.count || a.dateStr.localeCompare(b.dateStr));

    const topPeakDays = nonZeroDays.slice(0, 3);
    const exceededPeakDays = nonZeroDays.filter((d) => d.count > peakThreshold);

    const topNationalities = Array.from(nationalityCounts.entries())
      .map(([name, count]) => ({
        name,
        count,
        pct: grandTotal > 0 ? Math.round((count / grandTotal) * 100) : 0,
      }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'ar'))
      .slice(0, 5);

    const barChartData = days.map((d) => {
      const row: Record<string, string | number> = {
        dateStr: d.dateStr,
        label: d.shortDateLabel,
        fullLabel: `${d.weekdayLabel} ${d.shortDateLabel}`,
      };
      for (const cat of displayedCategories) {
        row[cat] = countsByCategoryAndDay[cat]?.[d.dateStr] || 0;
      }
      return row;
    });

    const pieChartData = displayedCategories
      .map((cat) => ({
        name: cat,
        value: rowTotals[cat] || 0,
        color: categoryColorMap[cat] || '#31037F',
      }))
      .filter((item) => item.value > 0)
      .sort((a, b) => b.value - a.value);

    const sortedCategories = [...displayedCategories].sort(
      (a, b) => (rowTotals[b] || 0) - (rowTotals[a] || 0) || a.localeCompare(b, 'ar')
    );

    return {
      countsByCategoryAndDay,
      segmentsByCategoryAndDay,
      segmentsByDay,
      rowTotals,
      colTotals,
      maxCellCount,
      grandTotal,
      cancelledInPeriod,
      distinctTripsCount: distinctTrips.size,
      distinctClientsCount: distinctClients.size,
      activeDaysCount,
      avgPerDay,
      busiestDay,
      topCategory,
      topCategoryPct,
      topPeakDays,
      exceededPeakDays,
      topNationalities,
      barChartData,
      pieChartData,
      sortedCategories,
      segmentsInPeriod,
    };
  }, [segments, days, displayedCategories, selectedCategories, peakThreshold, categoryColorMap]);

  const drawerSegments = useMemo(() => {
    if (!drawerState) return [];
    let list: RouteSegment[] = [];
    if (drawerState.kind === 'cell') {
      list = drawerState.category
        ? analytics.segmentsByCategoryAndDay[drawerState.category]?.[drawerState.dateStr] || []
        : analytics.segmentsByDay[drawerState.dateStr] || [];
    } else if (drawerState.kind === 'no_date') {
      list = noDateSegments;
    } else if (drawerState.kind === 'unassigned_bus') {
      list = unassignedBusNextTwoDays;
    }
    return [...list].sort((a, b) =>
      `${a.routeStartDate}${a.routeStartTime}`.localeCompare(`${b.routeStartDate}${b.routeStartTime}`)
    );
  }, [
    drawerState,
    analytics.segmentsByCategoryAndDay,
    analytics.segmentsByDay,
    noDateSegments,
    unassignedBusNextTwoDays,
  ]);

  const formattedLastImport = useMemo(() => {
    if (!routeMeta.lastImportAt) return 'لم يُستورد ملف بعد';
    try {
      return normalizeToWesternDigits(
        new Date(routeMeta.lastImportAt).toLocaleString('ar-SA', {
          timeZone: STATISTICS_CONFIG.SAUDI_TIMEZONE,
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        })
      );
    } catch {
      return routeMeta.lastImportAt;
    }
  }, [routeMeta.lastImportAt]);

  const handleToggleCategory = (cat: string) => {
    setSelectedCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  const handleExportExcel = () => {
    exportRouteMatrixToExcel({
      days,
      categories: analytics.sortedCategories,
      countsByCategoryAndDay: analytics.countsByCategoryAndDay,
      rowTotals: analytics.rowTotals,
      colTotals: analytics.colTotals,
      grandTotal: analytics.grandTotal,
      cancelledCountInPeriod: analytics.cancelledInPeriod,
      periodLabel: periodTitle,
      segmentsInPeriod: analytics.segmentsInPeriod,
      companyName: settings.companyName,
      exportedBy,
      currentTime,
    });
  };

  const handleExportPdf = async () => {
    if (isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      await exportRouteMatrixToPDF({
        days,
        categories: analytics.sortedCategories,
        countsByCategoryAndDay: analytics.countsByCategoryAndDay,
        rowTotals: analytics.rowTotals,
        colTotals: analytics.colTotals,
        grandTotal: analytics.grandTotal,
        cancelledCountInPeriod: analytics.cancelledInPeriod,
        periodLabel: periodTitle,
        segmentsInPeriod: analytics.segmentsInPeriod,
        companyName: settings.companyName,
        exportedBy,
        currentTime,
      });
    } finally {
      setIsExportingPdf(false);
    }
  };

  // Empty State Welcome Card
  if (segments.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center py-10">
        <div className="w-full max-w-2xl bg-white dark:bg-[#131C31] border border-[#D9D3E8] dark:border-slate-700 rounded-2xl p-10 text-center shadow-sm space-y-6">
          <div className="w-20 h-20 rounded-2xl bg-[#31037F]/10 dark:bg-[#31037F]/35 border border-[#31037F]/20 dark:border-slate-600 flex items-center justify-center mx-auto text-[#31037F] dark:text-[#A9DDF5]">
            <FileSpreadsheet className="w-10 h-10" />
          </div>

          <div className="space-y-2">
            <h2 className="text-2xl font-black text-[#31037F] dark:text-white">
              لوحة الإحصائيات والتخطيط للأيام القادمة
            </h2>
            <p className="text-sm text-[#5B5670] dark:text-slate-300 leading-relaxed max-w-lg mx-auto">
              استورد ملف Excel الخاص بالمقاطع لعرض المصفوفة التفاعلية للـ {planningDaysCount} أيام القادمة، تحليل أيام الذروة، توزيع الجنسيات، ومراقبة جودة البيانات.
            </p>
          </div>

          <div className="flex items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={onOpenImport}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#DB6420] hover:bg-[#c1561a] text-white text-sm font-bold transition-colors shadow-sm cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              <span>استيراد ملف Excel</span>
            </button>

            <button
              type="button"
              onClick={downloadSampleRouteExcelTemplate}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#31037F] hover:bg-[#250261] text-white text-sm font-bold transition-colors shadow-sm cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>تحميل نموذج Excel</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col gap-4 min-w-0">
      {/* 1. Top Automatic Period Header Bar */}
      <div className="bg-white dark:bg-[#131C31] border border-[#D9D3E8] dark:border-slate-700 rounded-2xl px-5 py-3.5 shadow-2xs flex items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#31037F]/10 dark:bg-[#31037F]/35 text-[#31037F] dark:text-[#A9DDF5] flex items-center justify-center shrink-0">
              <Calendar className="w-4.5 h-4.5" />
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h2 className="text-base font-black text-[#31037F] dark:text-white whitespace-nowrap">
                  {periodTitle}
                </h2>
                <span className="text-xs font-bold text-[#5B5670] dark:text-slate-400">
                  ({planningDaysCount} أيام تلقائياً · بتوقيت السعودية)
                </span>
              </div>
              <div className="flex items-center gap-3 text-xs text-[#5B5670] dark:text-slate-400 mt-0.5">
                <span>
                  آخر تحديث:{' '}
                  <strong className="text-[#1E293B] dark:text-slate-200 font-semibold">
                    {formattedLastImport}
                  </strong>
                </span>
                {routeMeta.lastImportBy && (
                  <span>
                    بواسطة: <strong className="text-[#1E293B] dark:text-slate-200">{routeMeta.lastImportBy}</strong>
                  </span>
                )}
                {analytics.cancelledInPeriod > 0 && (
                  <span className="font-mono tabular-nums text-[#5B5670] dark:text-slate-400">
                    · ملغي في الفترة: <strong>{analytics.cancelledInPeriod}</strong>
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Category Filter + Export + Primary Import Button */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="relative" ref={catFilterRef}>
            <button
              type="button"
              onClick={() => setIsCatFilterOpen((prev) => !prev)}
              className={`h-9 inline-flex items-center gap-2 px-3.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                selectedCategories.length > 0
                  ? 'bg-[#31037F]/10 dark:bg-[#31037F]/35 border-[#31037F] text-[#31037F] dark:text-white'
                  : 'bg-[#FAF9FD] dark:bg-slate-800 border-[#D9D3E8] dark:border-slate-700 text-[#31037F] dark:text-slate-100 hover:border-[#31037F]'
              }`}
            >
              <Filter className="w-3.5 h-3.5" />
              <span>
                {selectedCategories.length === 0
                  ? 'كل الفئات'
                  : `${selectedCategories.length} فئة محددة`}
              </span>
            </button>

            {isCatFilterOpen && (
              <div className="absolute left-0 mt-2 w-64 bg-white dark:bg-[#131C31] border border-[#D9D3E8] dark:border-slate-700 rounded-2xl shadow-xl p-3 z-40 space-y-2">
                <div className="flex items-center justify-between pb-2 border-b border-[#D9D3E8]/60 dark:border-slate-700 text-xs">
                  <span className="font-black text-[#31037F] dark:text-white">تصفية الفئات</span>
                  {selectedCategories.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedCategories([])}
                      className="text-[#31037F] dark:text-[#A9DDF5] font-bold hover:underline cursor-pointer"
                    >
                      عرض الكل
                    </button>
                  )}
                </div>

                <div className="max-h-56 overflow-y-auto space-y-1">
                  {allCategories.map((cat) => {
                    const checked = selectedCategories.includes(cat);
                    const color = categoryColorMap[cat] || '#31037F';
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => handleToggleCategory(cat)}
                        className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl hover:bg-[#FAF9FD] dark:hover:bg-slate-800 text-xs font-semibold text-[#1E293B] dark:text-slate-200 cursor-pointer"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: color }}
                          />
                          <span className="truncate">{cat}</span>
                        </div>
                        <span
                          className={`w-4 h-4 rounded flex items-center justify-center border ${
                            checked
                              ? 'bg-[#31037F] border-[#31037F] text-white'
                              : 'border-slate-300 dark:border-slate-600'
                          }`}
                        >
                          {checked && <Check className="w-3 h-3" />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleExportExcel}
            className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-xl bg-[#31037F] hover:bg-[#250261] text-white text-xs font-bold transition-colors cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Excel</span>
          </button>

          <button
            type="button"
            disabled={isExportingPdf}
            onClick={() => void handleExportPdf()}
            className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-xl bg-white dark:bg-slate-800 hover:bg-[#FAF9FD] dark:hover:bg-slate-700 border border-[#D9D3E8] dark:border-slate-600 text-[#31037F] dark:text-slate-100 text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{isExportingPdf ? 'جارٍ التصدير...' : 'PDF'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenImport}
            className="h-9 inline-flex items-center gap-1.5 px-4 rounded-xl bg-[#DB6420] hover:bg-[#c1561a] text-white text-xs font-bold transition-colors cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>استيراد</span>
          </button>
        </div>
      </div>

      {/* 2. 6 KPI Cards (ZERO Orange) */}
      <div className="grid grid-cols-6 gap-3">
        {/* Card 1: Total Segments in Period */}
        <div className="bg-white dark:bg-[#131C31] border border-[#D9D3E8] dark:border-slate-700 border-t-4 border-t-[#31037F] rounded-2xl p-4 shadow-2xs flex flex-col justify-between gap-2 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#5B5670] dark:text-slate-300 truncate">
              إجمالي المقاطع في الفترة
            </span>
            <Layers className="w-4 h-4 text-[#31037F] dark:text-[#A9DDF5] shrink-0" />
          </div>
          <div className="text-2xl font-black font-mono tabular-nums text-[#31037F] dark:text-white">
            {analytics.grandTotal}
          </div>
          <div className="text-[12px] font-medium text-[#5B5670] dark:text-slate-400">
            من إجمالي {activeSegments.length} مقطع نشط
          </div>
        </div>

        {/* Card 2: Distinct Trips */}
        <div className="bg-white dark:bg-[#131C31] border border-[#D9D3E8] dark:border-slate-700 border-t-4 border-t-[#2E7CF6] rounded-2xl p-4 shadow-2xs flex flex-col justify-between gap-2 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#5B5670] dark:text-slate-300 truncate">
              عدد الرحلات
            </span>
            <Briefcase className="w-4 h-4 text-[#2E7CF6] shrink-0" />
          </div>
          <div className="text-2xl font-black font-mono tabular-nums text-[#1E293B] dark:text-white">
            {analytics.distinctTripsCount}
          </div>
          <div className="text-[12px] font-medium text-[#5B5670] dark:text-slate-400">
            رحلة فريدة في الفترة
          </div>
        </div>

        {/* Card 3: Distinct Clients */}
        <div className="bg-white dark:bg-[#131C31] border border-[#D9D3E8] dark:border-slate-700 border-t-4 border-t-[#0891B2] rounded-2xl p-4 shadow-2xs flex flex-col justify-between gap-2 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#5B5670] dark:text-slate-300 truncate">
              عدد العملاء
            </span>
            <Users className="w-4 h-4 text-[#0891B2] shrink-0" />
          </div>
          <div className="text-2xl font-black font-mono tabular-nums text-[#1E293B] dark:text-white">
            {analytics.distinctClientsCount}
          </div>
          <div className="text-[12px] font-medium text-[#5B5670] dark:text-slate-400">
            عميل في الأيام العشرة
          </div>
        </div>

        {/* Card 4: Daily Average */}
        <div className="bg-white dark:bg-[#131C31] border border-[#D9D3E8] dark:border-slate-700 border-t-4 border-t-[#4F46E5] rounded-2xl p-4 shadow-2xs flex flex-col justify-between gap-2 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#5B5670] dark:text-slate-300 truncate">
              متوسط المقاطع اليومي
            </span>
            <TrendingUp className="w-4 h-4 text-[#4F46E5] shrink-0" />
          </div>
          <div className="text-2xl font-black font-mono tabular-nums text-[#1E293B] dark:text-white">
            {analytics.avgPerDay}
          </div>
          <div className="text-[12px] font-medium text-[#5B5670] dark:text-slate-400">
            {analytics.activeDaysCount} يوم نشط من {days.length}
          </div>
        </div>

        {/* Card 5: Busiest Day */}
        <div
          className={`bg-white dark:bg-[#131C31] border border-[#D9D3E8] dark:border-slate-700 border-t-4 rounded-2xl p-4 shadow-2xs flex flex-col justify-between gap-2 min-w-0 ${
            analytics.busiestDay && analytics.busiestDay.count > peakThreshold
              ? 'border-t-[#D92D20]'
              : 'border-t-[#22A06B]'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#5B5670] dark:text-slate-300 truncate">
              أكثر يوم ازدحاماً
            </span>
            <Activity
              className={`w-4 h-4 shrink-0 ${
                analytics.busiestDay && analytics.busiestDay.count > peakThreshold
                  ? 'text-[#D92D20]'
                  : 'text-[#22A06B]'
              }`}
            />
          </div>
          <div className="text-2xl font-black font-mono tabular-nums text-[#1E293B] dark:text-white">
            {analytics.busiestDay ? analytics.busiestDay.count : 0}
          </div>
          <div className="text-[12px] font-medium text-[#5B5670] dark:text-slate-400 truncate">
            {analytics.busiestDay
              ? `${analytics.busiestDay.weekdayLabel} ${analytics.busiestDay.shortDateLabel}`
              : 'لا توجد مقاطع'}
          </div>
        </div>

        {/* Card 6: Most Frequent Category */}
        <div className="bg-white dark:bg-[#131C31] border border-[#D9D3E8] dark:border-slate-700 border-t-4 border-t-[#7C3AED] rounded-2xl p-4 shadow-2xs flex flex-col justify-between gap-2 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#5B5670] dark:text-slate-300 truncate">
              أكثر فئة
            </span>
            <Tag className="w-4 h-4 text-[#7C3AED] shrink-0" />
          </div>
          <div
            className="text-base font-black text-[#31037F] dark:text-white truncate"
            title={analytics.topCategory?.name || '—'}
          >
            {analytics.topCategory ? analytics.topCategory.name : '—'}
          </div>
          <div className="text-[12px] font-medium text-[#5B5670] dark:text-slate-400 font-mono tabular-nums">
            {analytics.topCategory
              ? `${analytics.topCategory.count} مقطع · ${analytics.topCategoryPct}%`
              : 'لا توجد بيانات'}
          </div>
        </div>
      </div>

      {/* 3. Matrix Heatmap Table (Categories × 10 Days) */}
      <section className="bg-white dark:bg-[#131C31] border border-[#D9D3E8] dark:border-slate-700 rounded-2xl shadow-2xs overflow-hidden flex flex-col">
        <div className="px-4 py-3 border-b border-[#D9D3E8] dark:border-slate-700 flex items-center justify-between gap-3 bg-[#FAF9FD] dark:bg-slate-900/50">
          <div className="flex items-center gap-2.5">
            <h3 className="text-sm font-black text-[#31037F] dark:text-white">
              مصفوفة توزيع المقاطع (الفئات × الأيام العشرة)
            </h3>
            <span className="text-xs font-semibold text-[#5B5670] dark:text-slate-400">
              · انقر على أي رقم لعرض تفاصيل المقاطع
            </span>
          </div>
          <span className="text-xs font-mono font-semibold text-[#5B5670] dark:text-slate-400">
            {analytics.sortedCategories.length} فئة × {days.length} أيام
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs text-right">
            <thead className="sticky top-0 z-20 bg-[#31037F] text-white">
              <tr>
                <th className="sticky right-0 z-30 bg-[#31037F] py-3 px-4 font-bold text-right min-w-[190px] border-l border-white/15">
                  الفئة / اليوم
                </th>
                {days.map((day) => {
                  const isToday = day.dateStr === todayStr;
                  const isFriday = isFridayDate(day.dateStr);
                  return (
                    <th
                      key={day.dateStr}
                      style={
                        isToday
                          ? {
                              boxShadow:
                                'inset 1.5px 0 0 #31037F, inset -1.5px 0 0 #31037F, inset 0 1.5px 0 #31037F',
                            }
                          : undefined
                      }
                      className={`py-2 px-2 text-center font-bold min-w-[78px] border-l border-white/15 whitespace-nowrap ${
                        isFriday ? 'bg-[#4A1F9E]' : 'bg-[#31037F]'
                      }`}
                    >
                      <div className="flex items-center justify-center gap-1">
                        <span>{day.weekdayLabel}</span>
                        {isToday && (
                          <span className="px-1.5 rounded bg-white text-[#31037F] text-[10px] font-bold">
                            اليوم
                          </span>
                        )}
                      </div>
                      <div className="font-mono tabular-nums text-[11px] opacity-90 mt-0.5">
                        {day.shortDateLabel}
                      </div>
                    </th>
                  );
                })}
                <th className="sticky left-0 z-30 py-3 px-4 text-center font-bold bg-[#24025E] min-w-[84px]">
                  الإجمالي
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-[#E7E2F2] dark:divide-slate-700/80">
              {analytics.sortedCategories.map((cat) => {
                const rowSum = analytics.rowTotals[cat] || 0;
                return (
                  <tr
                    key={cat}
                    className="hover:bg-[#FAF9FD] dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="sticky right-0 z-10 bg-[#FAF9FD] dark:bg-[#131C31] py-2.5 px-4 font-bold text-[#31037F] dark:text-slate-100 border-l border-[#E7E2F2] dark:border-slate-700 whitespace-nowrap">
                      <span>{cat}</span>
                    </td>

                    {days.map((day) => {
                      const val = analytics.countsByCategoryAndDay[cat]?.[day.dateStr] || 0;
                      const isToday = day.dateStr === todayStr;
                      const cellColors =
                        val > 0 ? getHeatmapCellColors(val, analytics.maxCellCount) : null;

                      return (
                        <td
                          key={day.dateStr}
                          style={
                            isToday
                              ? {
                                  boxShadow:
                                    'inset 1.5px 0 0 #31037F, inset -1.5px 0 0 #31037F',
                                }
                              : undefined
                          }
                          className="p-1 text-center border-l border-[#E7E2F2] dark:border-slate-700/80"
                        >
                          {val === 0 ? (
                            <span className="inline-flex items-center justify-center w-full h-9 text-slate-300 dark:text-slate-600 font-medium select-none">
                              —
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                setDrawerState({
                                  kind: 'cell',
                                  category: cat,
                                  dateStr: day.dateStr,
                                  weekdayLabel: day.weekdayLabel,
                                  shortDateLabel: day.shortDateLabel,
                                })
                              }
                              style={cellColors ?? undefined}
                              className="w-full h-9 rounded-lg font-mono tabular-nums font-bold text-[13px] transition-transform hover:scale-[1.03] cursor-pointer"
                              title={`${cat} · ${day.weekdayLabel} ${day.shortDateLabel}: ${val} مقطع`}
                            >
                              {val}
                            </button>
                          )}
                        </td>
                      );
                    })}

                    <td className="sticky left-0 z-10 py-2.5 px-4 text-center font-mono tabular-nums font-bold bg-[#F3EFFA] dark:bg-slate-800 text-[#31037F] dark:text-white border-r border-[#E7E2F2] dark:border-slate-700">
                      {rowSum}
                    </td>
                  </tr>
                );
              })}
            </tbody>

            <tfoot className="sticky bottom-0 z-20">
              <tr className="bg-[#EEE9F7] dark:bg-slate-800 font-bold border-t-2 border-[#31037F]/30">
                <td className="sticky right-0 z-30 bg-[#EEE9F7] dark:bg-slate-800 py-3 px-4 font-bold text-[#31037F] dark:text-white border-l border-[#D9D3E8] dark:border-slate-700 whitespace-nowrap">
                  المجموع اليومي
                </td>
                {days.map((day) => {
                  const total = analytics.colTotals[day.dateStr] || 0;
                  const exceedsPeak = total > peakThreshold;
                  const isToday = day.dateStr === todayStr;
                  return (
                    <td
                      key={day.dateStr}
                      style={
                        isToday
                          ? {
                              boxShadow:
                                'inset 1.5px 0 0 #31037F, inset -1.5px 0 0 #31037F, inset 0 -1.5px 0 #31037F',
                            }
                          : undefined
                      }
                      className="py-2.5 px-2 text-center font-mono tabular-nums font-bold bg-[#EEE9F7] dark:bg-slate-800 border-l border-[#D9D3E8] dark:border-slate-700"
                    >
                      {total > 0 ? (
                        <button
                          type="button"
                          onClick={() =>
                            setDrawerState({
                              kind: 'cell',
                              category: null,
                              dateStr: day.dateStr,
                              weekdayLabel: day.weekdayLabel,
                              shortDateLabel: day.shortDateLabel,
                            })
                          }
                          className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer transition-colors ${
                            exceedsPeak
                              ? 'bg-[#D92D20] text-white'
                              : 'text-[#31037F] dark:text-white hover:bg-[#31037F]/10'
                          }`}
                          title={
                            exceedsPeak
                              ? `تجاوز حد الذروة (${peakThreshold} مقطع/يوم)`
                              : 'انقر لعرض جميع مقاطع اليوم'
                          }
                        >
                          {total}
                        </button>
                      ) : (
                        <span className="text-slate-400 dark:text-slate-500">0</span>
                      )}
                    </td>
                  );
                })}
                <td className="sticky left-0 z-30 py-3 px-4 text-center font-mono tabular-nums font-bold bg-[#31037F] text-white">
                  {analytics.grandTotal}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      {/* 4. Charts Row: Stacked Bar Chart + Donut Chart */}
      <div className="grid grid-cols-12 gap-4 items-stretch">
        {/* Stacked Bar Chart */}
        <div className="col-span-7 bg-white dark:bg-[#131C31] border border-[#D9D3E8] dark:border-slate-700 rounded-2xl p-4 shadow-2xs flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h3 className="text-sm font-black text-[#31037F] dark:text-white">
              توزيع المقاطع اليومي حسب الفئة
            </h3>
            <span className="text-xs font-semibold text-[#5B5670] dark:text-slate-400">
              {days.length} أيام
            </span>
          </div>

          <div className="h-72 min-h-[18rem] w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics.barChartData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2DCF2" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: '#5B5670', fontSize: 11, fontWeight: 700 }}
                  axisLine={{ stroke: '#D9D3E8' }}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: '#5B5670', fontSize: 11, fontWeight: 700 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    borderRadius: '12px',
                    border: '1px solid #D9D3E8',
                    fontSize: '12px',
                    fontWeight: 700,
                    direction: 'rtl',
                  }}
                />
                {analytics.sortedCategories.map((cat) => (
                  <Bar
                    key={cat}
                    dataKey={cat}
                    stackId="segments"
                    fill={categoryColorMap[cat] || '#31037F'}
                    radius={[2, 2, 0, 0]}
                  />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Donut Chart */}
        <div className="col-span-5 bg-white dark:bg-[#131C31] border border-[#D9D3E8] dark:border-slate-700 rounded-2xl p-4 shadow-2xs flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h3 className="text-sm font-black text-[#31037F] dark:text-white">
              نسبة كل فئة خلال الفترة
            </h3>
            <span className="text-xs font-mono tabular-nums font-bold text-[#31037F] dark:text-[#A9DDF5]">
              {analytics.grandTotal} مقطع
            </span>
          </div>

          {analytics.pieChartData.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-xs text-[#5B5670] dark:text-slate-400">
              لا توجد مقاطع في الأيام العشرة القادمة
            </div>
          ) : (
            <div className="flex-1 flex items-center gap-3 min-h-[18rem]">
              <div className="w-1/2 h-64 min-w-[160px]">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={analytics.pieChartData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={52}
                      outerRadius={82}
                      paddingAngle={2}
                    >
                      {analytics.pieChartData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        borderRadius: '12px',
                        border: '1px solid #D9D3E8',
                        fontSize: '12px',
                        fontWeight: 700,
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              <div className="w-1/2 space-y-1.5 max-h-64 overflow-y-auto pl-1 text-xs">
                {analytics.pieChartData.map((item) => {
                  const pct =
                    analytics.grandTotal > 0
                      ? Math.round((item.value / analytics.grandTotal) * 100)
                      : 0;
                  return (
                    <div
                      key={item.name}
                      className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-[#FAF9FD] dark:bg-slate-800/70 border border-[#E7E2F2] dark:border-slate-700"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: item.color }}
                        />
                        <span className="font-bold text-[#1E293B] dark:text-slate-100 truncate">
                          {item.name}
                        </span>
                      </div>
                      <span className="font-mono tabular-nums font-black text-[#31037F] dark:text-[#A9DDF5] shrink-0">
                        {pct}% ({item.value})
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 5. Bottom Cards: Peak Days + Top 5 Nationalities + Data Quality */}
      <div className="grid grid-cols-12 gap-4 items-stretch">
        {/* Peak Days Card */}
        <div className="col-span-4 bg-white dark:bg-[#131C31] border border-[#D9D3E8] dark:border-slate-700 rounded-2xl p-4 shadow-2xs flex flex-col justify-between gap-3">
          <div>
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <Flame className="w-4 h-4 text-[#31037F] dark:text-[#A9DDF5]" />
                <h3 className="text-sm font-black text-[#31037F] dark:text-white">
                  أيام الذروة
                </h3>
              </div>
              <span className="text-xs font-mono text-[#5B5670] dark:text-slate-400">
                الحد: {peakThreshold} مقطع
              </span>
            </div>

            {analytics.topPeakDays.length === 0 ? (
              <div className="py-6 text-center text-xs text-[#5B5670] dark:text-slate-400">
                لا توجد أيام نشطة في الفترة
              </div>
            ) : (
              <div className="space-y-2">
                {analytics.topPeakDays.map((day, idx) => {
                  const exceeds = day.count > peakThreshold;
                  return (
                    <button
                      key={day.dateStr}
                      type="button"
                      onClick={() =>
                        setDrawerState({
                          kind: 'cell',
                          category: null,
                          dateStr: day.dateStr,
                          weekdayLabel: day.weekdayLabel,
                          shortDateLabel: day.shortDateLabel,
                        })
                      }
                      className={`w-full flex items-center justify-between gap-2 p-2.5 rounded-xl border text-xs transition-colors cursor-pointer ${
                        exceeds
                          ? 'bg-[#D92D20]/8 border-[#D92D20]/35 hover:bg-[#D92D20]/12'
                          : 'bg-[#FAF9FD] dark:bg-slate-800/70 border-[#E7E2F2] dark:border-slate-700 hover:border-[#31037F]/40'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`w-6 h-6 rounded-lg font-mono font-black flex items-center justify-center shrink-0 ${
                            exceeds
                              ? 'bg-[#D92D20] text-white'
                              : 'bg-[#31037F] text-white'
                          }`}
                        >
                          {idx + 1}
                        </span>
                        <div className="text-right truncate">
                          <div className="font-bold text-[#1E293B] dark:text-slate-100">
                            {day.weekdayLabel} {day.shortDateLabel}
                          </div>
                          <div className="text-[11px] font-mono text-[#5B5670] dark:text-slate-400">
                            {day.dateStr}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`font-mono tabular-nums font-black ${
                          exceeds ? 'text-[#D92D20]' : 'text-[#31037F] dark:text-[#A9DDF5]'
                        }`}
                      >
                        {day.count} مقطع
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {analytics.exceededPeakDays.length > 0 && (
            <div className="p-2.5 rounded-xl bg-[#D92D20]/10 border border-[#D92D20]/30 text-[#D92D20] dark:text-red-400 text-xs font-bold flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                تنبيه ذروة: {analytics.exceededPeakDays.length}{' '}
                {analytics.exceededPeakDays.length === 1 ? 'يوم تجاوز' : 'أيام تجاوزت'} الحد ({peakThreshold} مقطع/يوم).
              </span>
            </div>
          )}
        </div>

        {/* Top 5 Nationalities Distribution */}
        <div className="col-span-4 bg-white dark:bg-[#131C31] border border-[#D9D3E8] dark:border-slate-700 rounded-2xl p-4 shadow-2xs flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Globe className="w-4 h-4 text-[#31037F] dark:text-[#A9DDF5]" />
              <h3 className="text-sm font-black text-[#31037F] dark:text-white">
                توزيع حسب الجنسية (أعلى 5)
              </h3>
            </div>
            <span className="text-xs text-[#5B5670] dark:text-slate-400 font-semibold">
              في الفترة
            </span>
          </div>

          {analytics.topNationalities.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-xs text-[#5B5670] dark:text-slate-400">
              لا توجد جنسيات مسجلة في هذه الفترة
            </div>
          ) : (
            <div className="space-y-2.5 flex-1">
              {analytics.topNationalities.map((nat, idx) => {
                const maxNat = analytics.topNationalities[0]?.count || 1;
                const barWidth = Math.max(8, Math.round((nat.count / maxNat) * 100));
                return (
                  <div key={nat.name} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-[#1E293B] dark:text-slate-100 truncate">
                        {idx + 1}. {nat.name}
                      </span>
                      <span className="font-mono tabular-nums font-bold text-[#31037F] dark:text-[#A9DDF5] shrink-0">
                        {nat.count} ({nat.pct}%)
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-[#F1EEF7] dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#31037F]"
                        style={{ width: `${barWidth}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Data Quality Card */}
        <div className="col-span-4 bg-white dark:bg-[#131C31] border border-[#D9D3E8] dark:border-slate-700 rounded-2xl p-4 shadow-2xs flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-[#31037F] dark:text-[#A9DDF5]" />
              <h3 className="text-sm font-black text-[#31037F] dark:text-white">
                جودة البيانات
              </h3>
            </div>
            <span className="text-xs text-[#5B5670] dark:text-slate-400 font-semibold">
              فحص تلقائي
            </span>
          </div>

          <div className="space-y-2.5 flex-1">
            {/* Row 1: Missing Dates */}
            <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#FAF9FD] dark:bg-slate-800/70 border border-[#E7E2F2] dark:border-slate-700 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <CalendarX className="w-4 h-4 text-[#7C3AED] shrink-0" />
                <span className="font-bold text-[#1E293B] dark:text-slate-100 truncate">
                  مقاطع بلا تاريخ
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="font-mono tabular-nums font-black text-[#31037F] dark:text-[#A9DDF5]">
                  {noDateSegments.length}
                </span>
                {noDateSegments.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setDrawerState({ kind: 'no_date' })}
                    className="px-2.5 py-1 rounded-lg bg-[#31037F] text-white text-[11px] font-bold hover:bg-[#250261] cursor-pointer"
                  >
                    عرض
                  </button>
                )}
              </div>
            </div>

            {/* Row 2: Unassigned Bus in Next 2 Days */}
            <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#FAF9FD] dark:bg-slate-800/70 border border-[#E7E2F2] dark:border-slate-700 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <Bus className="w-4 h-4 text-[#D92D20] shrink-0" />
                <span className="font-bold text-[#1E293B] dark:text-slate-100 truncate">
                  بلا حافلة مسندة في اليومين القادمين
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span
                  className={`font-mono tabular-nums font-black ${
                    unassignedBusNextTwoDays.length > 0
                      ? 'text-[#D92D20]'
                      : 'text-[#22A06B]'
                  }`}
                >
                  {unassignedBusNextTwoDays.length}
                </span>
                {unassignedBusNextTwoDays.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setDrawerState({ kind: 'unassigned_bus' })}
                    className="px-2.5 py-1 rounded-lg bg-[#31037F] text-white text-[11px] font-bold hover:bg-[#250261] cursor-pointer"
                  >
                    عرض
                  </button>
                )}
              </div>
            </div>

            {/* Row 3: Uncategorized Titles */}
            <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#FAF9FD] dark:bg-slate-800/70 border border-[#E7E2F2] dark:border-slate-700 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <Tags className="w-4 h-4 text-[#0891B2] shrink-0" />
                <span className="font-bold text-[#1E293B] dark:text-slate-100 truncate">
                  عناوين غير مصنّفة («أخرى»)
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="font-mono tabular-nums font-black text-[#31037F] dark:text-[#A9DDF5]">
                  {uncategorizedDistinctTitlesCount}
                </span>
                {uncategorizedDistinctTitlesCount > 0 && (
                  <button
                    type="button"
                    onClick={onOpenClassificationSettings}
                    className="px-2.5 py-1 rounded-lg bg-[#31037F] text-white text-[11px] font-bold hover:bg-[#250261] cursor-pointer"
                  >
                    تصنيف
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 6. Side Drawer (Matrix Cell / Missing Dates / Unassigned Bus) */}
      {drawerState && (
        <div className="fixed inset-0 z-50 flex justify-end bg-[#31037F]/35 dark:bg-slate-950/65 backdrop-blur-xs">
          <div className="w-full max-w-2xl bg-white dark:bg-[#131C31] h-full shadow-2xl border-r border-[#D9D3E8] dark:border-slate-700 flex flex-col">
            <div className="px-5 py-4 border-b border-[#D9D3E8] dark:border-slate-700 bg-[#FAF9FD] dark:bg-slate-900/70 flex items-center justify-between gap-3">
              <div>
                <h4 className="text-base font-black text-[#31037F] dark:text-white">
                  {drawerState.kind === 'cell' &&
                    (drawerState.category
                      ? `${drawerState.category} — ${drawerState.weekdayLabel} ${drawerState.shortDateLabel}`
                      : `جميع مقاطع يوم ${drawerState.weekdayLabel} ${drawerState.shortDateLabel}`)}
                  {drawerState.kind === 'no_date' && 'مقاطع بلا تاريخ (بداية المسار فارغ)'}
                  {drawerState.kind === 'unassigned_bus' &&
                    'مقاطع بلا حافلة مسندة في اليومين القادمين'}
                </h4>
                <p className="text-xs text-[#5B5670] dark:text-slate-300 font-semibold mt-0.5 font-mono tabular-nums">
                  {drawerSegments.length} مقطع
                  {drawerState.kind === 'cell' ? ` · ${drawerState.dateStr}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerState(null)}
                className="p-2 rounded-xl text-[#5B5670] dark:text-slate-300 hover:bg-[#31037F]/10 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
              {drawerSegments.length === 0 ? (
                <div className="py-12 text-center text-xs text-[#5B5670] dark:text-slate-400">
                  لا توجد مقاطع مطابقة.
                </div>
              ) : (
                drawerSegments.map((seg) => (
                  <div
                    key={seg.routeCode}
                    className="rounded-xl border border-[#D9D3E8] dark:border-slate-700 bg-[#FAF9FD] dark:bg-slate-800/70 p-3.5 space-y-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          dir="ltr"
                          className="font-mono font-black text-[#31037F] dark:text-[#A9DDF5]"
                        >
                          {seg.routeCode}
                        </span>
                        {seg.tripName && (
                          <span className="text-[#5B5670] dark:text-slate-300 font-bold">
                            · رحلة: {seg.tripName}
                          </span>
                        )}
                      </div>
                      <span
                        className={`font-bold px-2 py-0.5 rounded text-[11px] ${
                          seg.status === 'مغلق'
                            ? 'bg-[#22A06B]/12 text-[#22A06B]'
                            : 'bg-[#31037F]/10 text-[#31037F] dark:text-[#A9DDF5]'
                        }`}
                      >
                        {seg.status}
                      </span>
                    </div>

                    <div className="font-bold text-[#1E293B] dark:text-white">
                      {seg.cleanedTitle || seg.rawTitle || seg.category}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[#5B5670] dark:text-slate-300">
                      <span className="inline-flex items-center gap-1 font-semibold">
                        <Navigation className="w-3.5 h-3.5 text-[#31037F] dark:text-[#A9DDF5]" />
                        <span>{seg.fromLocation || '—'}</span>
                        <ArrowLeft className="w-3 h-3" />
                        <span className="text-[#1E293B] dark:text-slate-100 font-bold">
                          {seg.toLocation || '—'}
                        </span>
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-[#E7E2F2] dark:border-slate-700/80 text-[11px] text-[#5B5670] dark:text-slate-300">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span>
                          العميل: <strong className="text-[#1E293B] dark:text-white">{seg.clientName || '—'}</strong>
                        </span>
                        <span>
                          الجنسية: <strong className="text-[#1E293B] dark:text-white">{seg.nationality || '—'}</strong>
                        </span>
                      </div>
                      <div className="flex items-center gap-3 font-mono tabular-nums">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {seg.routeStartDate
                            ? `${seg.routeStartDate} ${seg.routeStartTime || ''}`
                            : 'بلا تاريخ'}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 font-bold ${
                            seg.busNumber ? 'text-[#31037F] dark:text-[#A9DDF5]' : 'text-[#D92D20]'
                          }`}
                        >
                          <Bus className="w-3 h-3" />
                          {seg.busNumber || 'بلا حافلة'}
                        </span>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
