import React, { useState, useEffect, useMemo } from 'react';
import {
  Settings,
  X,
  Check,
  RotateCcw,
  Download,
  Trash2,
  Sparkles,
  Sliders,
  Clock,
  Tv,
  Volume2,
  History,
  Flame,
  Palette,
  Tags,
  Plus,
  FileClock,
  RefreshCw,
} from 'lucide-react';
import {
  AppSettings,
  Trip,
  RouteMetaState,
  RouteSegment,
  RuleMatchPosition,
  ClassificationRule,
} from '../types';
import { exportTripsToCSV, createDefaultRouteMeta } from '../services/storageService';
import { fullAppReset } from '../services/pwaCleanup';
import { buildTripTypeColorMap, normalizeTripType } from '../services/tripTypeColors';
import { STATISTICS_CONFIG } from '../config/statisticsConfig';
import { isRouteSegmentSoftDeleted } from '../services/routeExcelParser';
import { ReportExportButtons } from './ReportExportButtons';

export type SettingsTabId = 'general' | 'classification' | 'import_logs';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: SettingsTabId;
  settings: AppSettings;
  onSaveSettings: (newSettings: AppSettings) => void;
  onResetToDefaults: () => void;
  onLoadDemoData: () => void;
  onClearAllData: () => void;
  onRestoreLatestBackup?: () => Promise<{ restoredCount: number; backupDate?: string } | null>;
  trips: Trip[];
  routeMeta?: RouteMetaState;
  routeSegments?: RouteSegment[];
  onSaveRouteMeta?: (nextMeta: RouteMetaState, options?: { reclassifyAll?: boolean }) => Promise<void> | void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  initialTab = 'general',
  settings,
  onSaveSettings,
  onResetToDefaults,
  onLoadDemoData,
  onClearAllData,
  onRestoreLatestBackup,
  trips,
  routeMeta,
  routeSegments = [],
  onSaveRouteMeta,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<SettingsTabId>(initialTab);
  const [form, setForm] = useState<AppSettings>(settings);
  const [metaForm, setMetaForm] = useState<RouteMetaState>(
    () => routeMeta || createDefaultRouteMeta()
  );
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmResetApp, setConfirmResetApp] = useState(false);
  const [isResettingApp, setIsResettingApp] = useState(false);
  const [isRestoringBackup, setIsRestoringBackup] = useState(false);
  const [isApplyingRules, setIsApplyingRules] = useState(false);
  const [rulesSavedMessage, setRulesSavedMessage] = useState<string | null>(null);
  const [backupFeedback, setBackupFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // New Category form state
  const [newCategoryName, setNewCategoryName] = useState('');
  const [newCategoryColor, setNewCategoryColor] = useState('#5B33B8');

  // New Rule form state
  const [newRuleKeyword, setNewRuleKeyword] = useState('');
  const [newRulePosition, setNewRulePosition] = useState<RuleMatchPosition>('contains');
  const [newRuleCategory, setNewRuleCategory] = useState('');
  const [newRulePriority, setNewRulePriority] = useState<number>(55);

  useEffect(() => {
    if (isOpen) {
      setActiveSubTab(initialTab);
      setForm(settings);
      setMetaForm(routeMeta || createDefaultRouteMeta());
      setConfirmClear(false);
      setConfirmResetApp(false);
      setIsResettingApp(false);
      setIsRestoringBackup(false);
      setIsApplyingRules(false);
      setRulesSavedMessage(null);
      setBackupFeedback(null);
      const firstNonOtherCat =
        (routeMeta?.categories || createDefaultRouteMeta().categories).find(
          (c) => c.name !== STATISTICS_CONFIG.OTHER_CATEGORY
        )?.name || 'مزارات مكة';
      setNewRuleCategory(firstNonOtherCat);
    }
  }, [isOpen, initialTab, settings, routeMeta]);

  const availableTripTypes = useMemo(() => {
    const set = new Set<string>();
    for (const t of trips) {
      if (t.deleted === true) continue;
      set.add(normalizeTripType(t.tripType));
    }
    if (form.tripTypeColors) {
      for (const k of Object.keys(form.tripTypeColors)) {
        if (k.trim()) set.add(k.trim());
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'ar'));
  }, [trips, form.tripTypeColors]);

  const effectiveTypeColors = useMemo(
    () => buildTripTypeColorMap(availableTripTypes, form.tripTypeColors),
    [availableTripTypes, form.tripTypeColors]
  );

  // Distinct cleaned titles currently categorized under "أخرى"
  const uncategorizedTitles = useMemo(() => {
    const counts = new Map<string, number>();
    for (const seg of routeSegments) {
      if (isRouteSegmentSoftDeleted(seg) || seg.status === 'ملغي') continue;
      if (seg.category === STATISTICS_CONFIG.OTHER_CATEGORY) {
        const key = (seg.cleanedTitle || seg.rawTitle || '').trim();
        if (!key) continue;
        counts.set(key, (counts.get(key) || 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .map(([title, count]) => ({ title, count }))
      .sort((a, b) => b.count - a.count || a.title.localeCompare(b.title, 'ar'));
  }, [routeSegments]);

  const selectableCategories = useMemo(
    () =>
      metaForm.categories.filter((c) => c.name !== STATISTICS_CONFIG.OTHER_CATEGORY),
    [metaForm.categories]
  );

  const sortedRules = useMemo(
    () => [...metaForm.classificationRules].sort((a, b) => a.priority - b.priority),
    [metaForm.classificationRules]
  );

  if (!isOpen) return null;

  const handleAssignTitleToCategory = async (title: string, targetCategory: string) => {
    if (!targetCategory || targetCategory === STATISTICS_CONFIG.OTHER_CATEGORY) return;
    const newRule: ClassificationRule = {
      id: `r-custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      keyword: title,
      matchPosition: 'contains',
      category: targetCategory,
      priority: 5, // High priority so exact manual assignments take precedence immediately
    };
    const nextMeta: RouteMetaState = {
      ...metaForm,
      classificationRules: [newRule, ...metaForm.classificationRules],
    };
    setMetaForm(nextMeta);
    if (onSaveRouteMeta) {
      setIsApplyingRules(true);
      try {
        await onSaveRouteMeta(nextMeta, { reclassifyAll: true });
        setRulesSavedMessage(`تم ربط «${title}» بفئة «${targetCategory}» وإعادة تصنيف المقاطع.`);
      } finally {
        setIsApplyingRules(false);
      }
    }
  };

  const handleAddCategory = () => {
    const cleanName = newCategoryName.trim();
    if (!cleanName) return;
    if (metaForm.categories.some((c) => c.name === cleanName)) return;
    const nextMeta: RouteMetaState = {
      ...metaForm,
      categories: [...metaForm.categories, { name: cleanName, color: newCategoryColor }],
    };
    setMetaForm(nextMeta);
    setNewCategoryName('');
  };

  const handleAddRule = () => {
    const cleanKw = newRuleKeyword.trim();
    if (!cleanKw || !newRuleCategory) return;
    const rule: ClassificationRule = {
      id: `r-user-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      keyword: cleanKw,
      matchPosition: newRulePosition,
      category: newRuleCategory,
      priority: Number.isFinite(newRulePriority) ? newRulePriority : 50,
    };
    setMetaForm({
      ...metaForm,
      classificationRules: [...metaForm.classificationRules, rule],
    });
    setNewRuleKeyword('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    onSaveSettings(form);
    if (onSaveRouteMeta) {
      await onSaveRouteMeta(metaForm, { reclassifyAll: true });
    }
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#2D0184]/45 dark:bg-slate-950/75 backdrop-blur-xs animate-fadeIn">
      <div className="w-full max-w-4xl bg-white dark:bg-[#131C31] border border-[#DDD6EE] dark:border-slate-700 rounded-2xl shadow-xl flex flex-col max-h-[90vh] overflow-hidden text-[#1F1840] dark:text-slate-200">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#DDD6EE] dark:border-slate-700 bg-[#F6F3FB] dark:bg-slate-900/60">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#2D0184] flex items-center justify-center text-white shadow-sm">
              <Settings className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-black text-[#2D0184] dark:text-white">
                إعدادات النظام وتصنيف المقاطع
              </h2>
              <p className="text-xs text-[#5B5670] dark:text-slate-300 font-medium">
                تخصيص قواعد التصنيف، حدود الذروة، سجل الاستيراد، وإعدادات التشغيل اليومي
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-[#5B5670] dark:text-slate-300 hover:text-[#2D0184] dark:hover:text-white hover:bg-[#2D0184]/10 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Sub-Tabs */}
        <div className="px-6 pt-2 border-b border-[#DDD6EE] dark:border-slate-700 bg-[#F6F3FB] dark:bg-slate-900/40 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveSubTab('classification')}
            className={`inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold border-b-2 transition-colors cursor-pointer ${
              activeSubTab === 'classification'
                ? 'border-[#2D0184] text-[#2D0184] dark:text-white'
                : 'border-transparent text-[#5B5670] dark:text-slate-400 hover:text-[#2D0184]'
            }`}
          >
            <Tags className="w-3.5 h-3.5" />
            <span>تصنيف المقاطع والإحصائيات</span>
            {uncategorizedTitles.length > 0 && (
              <span className="px-1.5 py-0.5 rounded bg-[#D92D20]/10 text-[#D92D20] font-mono text-[11px]">
                {uncategorizedTitles.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveSubTab('import_logs')}
            className={`inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold border-b-2 transition-colors cursor-pointer ${
              activeSubTab === 'import_logs'
                ? 'border-[#2D0184] text-[#2D0184] dark:text-white'
                : 'border-transparent text-[#5B5670] dark:text-slate-400 hover:text-[#2D0184]'
            }`}
          >
            <FileClock className="w-3.5 h-3.5" />
            <span>سجل الاستيراد</span>
            <span className="text-[11px] font-mono text-[#5B5670] dark:text-slate-400">
              ({metaForm.importLogs.length})
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSubTab('general')}
            className={`inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold border-b-2 transition-colors cursor-pointer ${
              activeSubTab === 'general'
                ? 'border-[#2D0184] text-[#2D0184] dark:text-white'
                : 'border-transparent text-[#5B5670] dark:text-slate-400 hover:text-[#2D0184]'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>التشغيل اليومي والعام</span>
          </button>
        </div>

        {/* Content Form */}
        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-6 flex-1 text-xs">
          {activeSubTab === 'classification' && (
            <div className="space-y-6">
              {rulesSavedMessage && (
                <div className="p-3 rounded-xl bg-[#1E9E63]/10 border border-[#1E9E63]/30 text-[#1E9E63] dark:text-emerald-300 font-bold flex items-center justify-between">
                  <span>{rulesSavedMessage}</span>
                  <button
                    type="button"
                    onClick={() => setRulesSavedMessage(null)}
                    className="text-xs underline cursor-pointer"
                  >
                    إخفاء
                  </button>
                </div>
              )}

              {/* Planning Window & Peak Alert Settings */}
              <div className="grid grid-cols-2 gap-4 bg-[#F6F3FB] dark:bg-slate-800/50 border border-[#DDD6EE] dark:border-slate-700 rounded-xl p-4">
                <div>
                  <label className="block text-[#2D0184] dark:text-slate-200 mb-1 font-bold">
                    عدد أيام نافذة التخطيط التلقائية
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={metaForm.planningDaysCount}
                    onChange={(e) =>
                      setMetaForm({
                        ...metaForm,
                        planningDaysCount: Math.max(1, Math.min(60, parseInt(e.target.value, 10) || 10)),
                      })
                    }
                    className="w-full bg-white dark:bg-slate-900 text-[#1F1840] dark:text-white font-mono font-bold px-3 py-2 rounded-lg border border-[#DDD6EE] dark:border-slate-600 outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[#2D0184] dark:text-slate-200 mb-1 font-bold">
                    حد تنبيه أيام الذروة (مقطع / يوم)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={5000}
                    value={metaForm.peakSegmentThreshold}
                    onChange={(e) =>
                      setMetaForm({
                        ...metaForm,
                        peakSegmentThreshold: Math.max(
                          1,
                          Math.min(5000, parseInt(e.target.value, 10) || 75)
                        ),
                      })
                    }
                    className="w-full bg-white dark:bg-slate-900 text-[#1F1840] dark:text-white font-mono font-bold px-3 py-2 rounded-lg border border-[#DDD6EE] dark:border-slate-600 outline-none"
                  />
                </div>
              </div>

              {/* 1-Click Uncategorized Titles Resolver */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="font-black text-[#2D0184] dark:text-white text-sm">
                    عناوين غير مصنّفة («أخرى») — تصنيف بنقرة واحدة
                  </h3>
                  <span className="text-[11px] font-bold text-[#5B5670] dark:text-slate-400">
                    يُنشئ قاعدة تلقائية ويُطبّقها على البيانات الحالية والمستقبلية
                  </span>
                </div>

                <div className="px-3 py-2 rounded-lg bg-[#F4F0FB] dark:bg-slate-800/60 border border-[#DDD6EE] dark:border-slate-700 text-[#2D0184] dark:text-slate-200 font-semibold text-xs">
                  ملاحظة: «حزرة» و«الميقات» تظهران في «أخرى» حتى تُحدَّد فئتهما.
                </div>

                {uncategorizedTitles.length === 0 ? (
                  <div className="p-4 rounded-xl bg-[#1E9E63]/10 border border-[#1E9E63]/30 text-[#1E9E63] dark:text-emerald-300 font-bold">
                    جميع العناوين الحالية مصنّفة ولا توجد عناوين تحت «أخرى».
                  </div>
                ) : (
                  <div className="border border-[#DDD6EE] dark:border-slate-700 rounded-xl divide-y divide-[#E8E3F3] dark:divide-slate-700 max-h-60 overflow-y-auto">
                    {uncategorizedTitles.map((item) => (
                      <div
                        key={item.title}
                        className="p-3 flex items-center justify-between gap-3 bg-white dark:bg-slate-900/40"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-[#1F1840] dark:text-slate-100 truncate">
                            {item.title}
                          </div>
                          <div className="text-[11px] text-[#5B5670] dark:text-slate-400 font-mono">
                            {item.count} مقطع
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <select
                            defaultValue=""
                            disabled={isApplyingRules}
                            onChange={(e) => {
                              if (e.target.value) {
                                void handleAssignTitleToCategory(item.title, e.target.value);
                                e.target.value = '';
                              }
                            }}
                            className="bg-[#F6F3FB] dark:bg-slate-800 border border-[#DDD6EE] dark:border-slate-600 rounded-lg px-2.5 py-1.5 text-xs font-bold text-[#2D0184] dark:text-white outline-none cursor-pointer"
                          >
                            <option value="" disabled>
                              اختر الفئة للتصنيف الفوري...
                            </option>
                            {selectableCategories.map((cat) => (
                              <option key={cat.name} value={cat.name}>
                                {cat.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Categories & Colors */}
              <div className="space-y-2.5">
                <h3 className="font-black text-[#2D0184] dark:text-white text-sm flex items-center gap-2">
                  <Palette className="w-4 h-4 text-[#FC6801]" />
                  <span>الفئات والألوان المعتمدة</span>
                </h3>

                <div className="grid grid-cols-3 gap-2.5">
                  {metaForm.categories.map((cat, idx) => (
                    <div
                      key={cat.name}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#F6F3FB] dark:bg-slate-800/70 border border-[#DDD6EE] dark:border-slate-700"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <input
                          type="color"
                          value={cat.color}
                          onChange={(e) => {
                            const updated = [...metaForm.categories];
                            updated[idx] = { ...cat, color: e.target.value };
                            setMetaForm({ ...metaForm, categories: updated });
                          }}
                          className="w-6 h-6 rounded border border-[#DDD6EE] bg-transparent cursor-pointer shrink-0"
                        />
                        <span className="font-bold text-[#1F1840] dark:text-slate-100 truncate">
                          {cat.name}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Add New Category */}
                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="text"
                    placeholder="إضافة فئة جديدة..."
                    value={newCategoryName}
                    onChange={(e) => setNewCategoryName(e.target.value)}
                    className="flex-1 bg-white dark:bg-slate-900 border border-[#DDD6EE] dark:border-slate-600 rounded-lg px-3 py-2 text-xs font-bold outline-none"
                  />
                  <input
                    type="color"
                    value={newCategoryColor}
                    onChange={(e) => setNewCategoryColor(e.target.value)}
                    className="w-9 h-9 rounded-lg border border-[#DDD6EE] dark:border-slate-600 cursor-pointer"
                  />
                  <button
                    type="button"
                    onClick={handleAddCategory}
                    className="inline-flex items-center gap-1 px-3.5 py-2 rounded-lg bg-[#2D0184] hover:bg-[#5B33B8] text-white font-bold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>إضافة فئة</span>
                  </button>
                </div>
              </div>

              {/* Keyword Classification Rules Table */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="font-black text-[#2D0184] dark:text-white text-sm">
                    قواعد التصنيف بالكلمات المفتاحية (مرتبة حسب الأولوية)
                  </h3>
                  {onSaveRouteMeta && (
                    <button
                      type="button"
                      disabled={isApplyingRules}
                      onClick={async () => {
                        setIsApplyingRules(true);
                        try {
                          await onSaveRouteMeta(metaForm, { reclassifyAll: true });
                          setRulesSavedMessage('تم حفظ القواعد وإعادة تصنيف جميع المقاطع بنجاح.');
                        } finally {
                          setIsApplyingRules(false);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#2D0184]/10 text-[#2D0184] dark:text-[#E4DCF5] font-bold hover:bg-[#2D0184]/15 cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isApplyingRules ? 'animate-spin' : ''}`} />
                      <span>تطبيق وإعادة تصنيف الكل الآن</span>
                    </button>
                  )}
                </div>

                {/* Add Rule Row */}
                <div className="grid grid-cols-12 gap-2 p-2.5 rounded-xl bg-[#F6F3FB] dark:bg-slate-800/60 border border-[#DDD6EE] dark:border-slate-700">
                  <input
                    type="text"
                    placeholder="الكلمة المفتاحية..."
                    value={newRuleKeyword}
                    onChange={(e) => setNewRuleKeyword(e.target.value)}
                    className="col-span-4 bg-white dark:bg-slate-900 border border-[#DDD6EE] dark:border-slate-600 rounded-lg px-2.5 py-1.5 font-bold outline-none"
                  />
                  <select
                    value={newRulePosition}
                    onChange={(e) => setNewRulePosition(e.target.value as RuleMatchPosition)}
                    className="col-span-3 bg-white dark:bg-slate-900 border border-[#DDD6EE] dark:border-slate-600 rounded-lg px-2 py-1.5 font-bold outline-none"
                  >
                    <option value="startsWith">يبدأ بـ</option>
                    <option value="contains">يحتوي</option>
                    <option value="endsWith">ينتهي بـ</option>
                  </select>
                  <select
                    value={newRuleCategory}
                    onChange={(e) => setNewRuleCategory(e.target.value)}
                    className="col-span-3 bg-white dark:bg-slate-900 border border-[#DDD6EE] dark:border-slate-600 rounded-lg px-2 py-1.5 font-bold outline-none"
                  >
                    {metaForm.categories.map((c) => (
                      <option key={c.name} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  <div className="col-span-2 flex items-center gap-1">
                    <input
                      type="number"
                      min={1}
                      max={999}
                      value={newRulePriority}
                      onChange={(e) => setNewRulePriority(parseInt(e.target.value, 10) || 50)}
                      className="w-14 bg-white dark:bg-slate-900 border border-[#DDD6EE] dark:border-slate-600 rounded-lg px-2 py-1.5 font-mono font-bold outline-none text-center"
                      title="الأولوية (الأصغر أولاً)"
                    />
                    <button
                      type="button"
                      onClick={handleAddRule}
                      className="flex-1 py-1.5 rounded-lg bg-[#2D0184] hover:bg-[#5B33B8] text-white font-bold cursor-pointer"
                    >
                      إضافة
                    </button>
                  </div>
                </div>

                {/* Rules List */}
                <div className="border border-[#DDD6EE] dark:border-slate-700 rounded-xl overflow-hidden max-h-64 overflow-y-auto">
                  <table className="w-full text-right border-collapse">
                    <thead className="sticky top-0 bg-[#F6F3FB] dark:bg-slate-800 border-b border-[#DDD6EE] dark:border-slate-700 text-[#2D0184] dark:text-slate-200">
                      <tr>
                        <th className="py-2 px-3 font-bold">الأولوية</th>
                        <th className="py-2 px-3 font-bold">الكلمة المفتاحية</th>
                        <th className="py-2 px-3 font-bold">الموضع</th>
                        <th className="py-2 px-3 font-bold">الفئة</th>
                        <th className="py-2 px-3 font-bold text-center">حذف</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E8E3F3] dark:divide-slate-700/70">
                      {sortedRules.map((rule) => (
                        <tr key={rule.id} className="hover:bg-[#F6F3FB]/70 dark:hover:bg-slate-800/40">
                          <td className="py-2 px-3 w-20">
                            <input
                              type="number"
                              min={1}
                              max={999}
                              value={rule.priority}
                              onChange={(e) => {
                                const val = parseInt(e.target.value, 10) || 100;
                                setMetaForm({
                                  ...metaForm,
                                  classificationRules: metaForm.classificationRules.map((r) =>
                                    r.id === rule.id ? { ...r, priority: val } : r
                                  ),
                                });
                              }}
                              className="w-16 bg-white dark:bg-slate-900 border border-[#DDD6EE] dark:border-slate-600 rounded px-2 py-1 font-mono font-bold text-center"
                            />
                          </td>
                          <td className="py-2 px-3">
                            <input
                              type="text"
                              value={rule.keyword}
                              onChange={(e) => {
                                setMetaForm({
                                  ...metaForm,
                                  classificationRules: metaForm.classificationRules.map((r) =>
                                    r.id === rule.id ? { ...r, keyword: e.target.value } : r
                                  ),
                                });
                              }}
                              className="w-full bg-white dark:bg-slate-900 border border-[#DDD6EE] dark:border-slate-600 rounded px-2 py-1 font-bold"
                            />
                          </td>
                          <td className="py-2 px-3">
                            <select
                              value={rule.matchPosition}
                              onChange={(e) => {
                                setMetaForm({
                                  ...metaForm,
                                  classificationRules: metaForm.classificationRules.map((r) =>
                                    r.id === rule.id
                                      ? { ...r, matchPosition: e.target.value as RuleMatchPosition }
                                      : r
                                  ),
                                });
                              }}
                              className="bg-white dark:bg-slate-900 border border-[#DDD6EE] dark:border-slate-600 rounded px-2 py-1 font-semibold"
                            >
                              <option value="startsWith">يبدأ بـ</option>
                              <option value="contains">يحتوي</option>
                              <option value="endsWith">ينتهي بـ</option>
                            </select>
                          </td>
                          <td className="py-2 px-3">
                            <select
                              value={rule.category}
                              onChange={(e) => {
                                setMetaForm({
                                  ...metaForm,
                                  classificationRules: metaForm.classificationRules.map((r) =>
                                    r.id === rule.id ? { ...r, category: e.target.value } : r
                                  ),
                                });
                              }}
                              className="bg-white dark:bg-slate-900 border border-[#DDD6EE] dark:border-slate-600 rounded px-2 py-1 font-bold text-[#2D0184] dark:text-slate-100"
                            >
                              {metaForm.categories.map((c) => (
                                <option key={c.name} value={c.name}>
                                  {c.name}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-2 px-3 text-center">
                            <button
                              type="button"
                              onClick={() =>
                                setMetaForm({
                                  ...metaForm,
                                  classificationRules: metaForm.classificationRules.filter(
                                    (r) => r.id !== rule.id
                                  ),
                                })
                              }
                              className="p-1 rounded text-[#D92D20] hover:bg-[#D92D20]/10 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {activeSubTab === 'import_logs' && (
            <div className="space-y-3">
              <h3 className="font-black text-[#2D0184] dark:text-white text-sm">
                سجل عمليات استيراد ملفات Excel
              </h3>
              {metaForm.importLogs.length === 0 ? (
                <div className="p-8 text-center text-[#5B5670] dark:text-slate-400 border border-[#DDD6EE] dark:border-slate-700 rounded-xl">
                  لم تُجرَ أي عملية استيراد ملفات مقاطع بعد.
                </div>
              ) : (
                <div className="border border-[#DDD6EE] dark:border-slate-700 rounded-xl overflow-hidden">
                  <table className="w-full text-right border-collapse">
                    <thead className="bg-[#F6F3FB] dark:bg-slate-800 border-b border-[#DDD6EE] dark:border-slate-700 text-[#2D0184] dark:text-slate-200">
                      <tr>
                        <th className="py-2.5 px-3 font-bold">التاريخ والوقت</th>
                        <th className="py-2.5 px-3 font-bold">اسم الملف</th>
                        <th className="py-2.5 px-3 font-bold text-center">جديد</th>
                        <th className="py-2.5 px-3 font-bold text-center">محدّث</th>
                        <th className="py-2.5 px-3 font-bold text-center">بلا تغيير</th>
                        <th className="py-2.5 px-3 font-bold text-center">غير موجود</th>
                        <th className="py-2.5 px-3 font-bold text-center">أخطاء</th>
                        <th className="py-2.5 px-3 font-bold">بواسطة</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E8E3F3] dark:divide-slate-700/70">
                      {metaForm.importLogs.map((log) => (
                        <tr key={log.id}>
                          <td className="py-2.5 px-3 font-mono tabular-nums" dir="ltr">
                            {new Date(log.timestamp).toLocaleString('ar-SA', {
                              timeZone: 'Asia/Riyadh',
                              year: 'numeric',
                              month: '2-digit',
                              day: '2-digit',
                              hour: '2-digit',
                              minute: '2-digit',
                              hour12: false,
                            })}
                          </td>
                          <td className="py-2.5 px-3 font-bold max-w-[200px] truncate">{log.fileName}</td>
                          <td className="py-2.5 px-3 text-center font-mono font-bold text-[#1E9E63]">
                            {log.addedCount}
                          </td>
                          <td className="py-2.5 px-3 text-center font-mono font-bold text-[#2E76C1]">
                            {log.updatedCount}
                          </td>
                          <td className="py-2.5 px-3 text-center font-mono text-[#5B5670] dark:text-slate-300">
                            {log.unchangedCount}
                          </td>
                          <td className="py-2.5 px-3 text-center font-mono font-bold text-[#855C00] dark:text-[#E5A100]">
                            {log.missingSoftDeletedCount ?? 0}
                          </td>
                          <td className="py-2.5 px-3 text-center font-mono text-[#D92D20]">
                            {log.errorCount}
                          </td>
                          <td className="py-2.5 px-3">{log.importedBy}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {activeSubTab === 'general' && (
            <div className="space-y-5">
              {/* Section 1: Branding */}
              <div className="space-y-3">
                <h3 className="font-bold text-[#2D0184] dark:text-slate-100 text-sm flex items-center gap-2">
                  <Sliders className="w-4 h-4 text-[#FC6801]" />
                  <span>هوية الشركة ولوحة العمليات</span>
                </h3>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-[#5B5670] dark:text-slate-300 mb-1 font-semibold">
                      اسم المنشأة / الشركة
                    </label>
                    <input
                      type="text"
                      value={form.companyName}
                      onChange={(e) => setForm({ ...form, companyName: e.target.value })}
                      className="w-full bg-[#F6F3FB] dark:bg-slate-800 text-[#1F1840] dark:text-white font-bold px-3 py-2 rounded-xl border border-[#DDD6EE] dark:border-slate-700 focus:border-[#2E76C1] outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[#5B5670] dark:text-slate-300 mb-1 font-semibold">
                      عنوان لوحة المراقبة
                    </label>
                    <input
                      type="text"
                      value={form.dashboardTitle}
                      onChange={(e) => setForm({ ...form, dashboardTitle: e.target.value })}
                      className="w-full bg-[#F6F3FB] dark:bg-slate-800 text-[#1F1840] dark:text-white font-bold px-3 py-2 rounded-xl border border-[#DDD6EE] dark:border-slate-700 focus:border-[#2E76C1] outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="w-full h-px bg-[#E8E3F3] dark:bg-slate-700/70" />

              {/* Section 2: Timezone & Operations */}
              <div className="space-y-3">
                <h3 className="font-bold text-[#2D0184] dark:text-slate-100 text-sm flex items-center gap-2">
                  <Clock className="w-4 h-4 text-[#2E76C1]" />
                  <span>المنطقة الزمنية والتشغيل</span>
                </h3>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-[#5B5670] dark:text-slate-300 mb-1 font-semibold">
                      المنطقة الزمنية المعتمدة
                    </label>
                    <select
                      value={form.timeZone}
                      onChange={(e) => setForm({ ...form, timeZone: e.target.value })}
                      className="w-full bg-[#F6F3FB] dark:bg-slate-800 text-[#1F1840] dark:text-white font-semibold px-3 py-2 rounded-xl border border-[#DDD6EE] dark:border-slate-700 focus:border-[#2E76C1] outline-none"
                    >
                      <option value="Asia/Riyadh">توقيت مكة والمدينة المنورة (GMT+3)</option>
                      <option value="Asia/Dubai">توقيت الخليج / دبي (GMT+4)</option>
                      <option value="Africa/Cairo">توقيت القاهرة (GMT+2)</option>
                      <option value="UTC">توقيت غرينتش العالمي (UTC)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[#5B5670] dark:text-slate-300 mb-1 font-semibold">
                      فترة التنبيه المسبق قبل المغادرة (دقائق)
                    </label>
                    <input
                      type="number"
                      min="5"
                      max="120"
                      value={form.departureWarningMinutes}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          departureWarningMinutes: parseInt(e.target.value, 10) || 30,
                        })
                      }
                      className="w-full bg-[#F6F3FB] dark:bg-slate-800 text-[#1F1840] dark:text-white font-bold px-3 py-2 rounded-xl border border-[#DDD6EE] dark:border-slate-700 focus:border-[#2E76C1] outline-none font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-[#5B5670] dark:text-slate-300 mb-1 font-semibold">
                      مهلة تأكيد الانطلاق قبل التحول لتأخير (دقائق)
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="60"
                      value={form.departureConfirmDeadlineMinutes ?? 5}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          departureConfirmDeadlineMinutes: Math.max(
                            1,
                            Math.min(60, parseInt(e.target.value, 10) || 5)
                          ),
                        })
                      }
                      className="w-full bg-[#F6F3FB] dark:bg-slate-800 text-[#1F1840] dark:text-white font-bold px-3 py-2 rounded-xl border border-[#DDD6EE] dark:border-slate-700 focus:border-[#2E76C1] outline-none font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-[#5B5670] dark:text-slate-300 mb-1 font-semibold">
                      حد الذروة اليومي للتشغيل اليومي (رحلة / يوم)
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="1000"
                      value={form.peakDayThreshold ?? 35}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          peakDayThreshold: Math.max(1, parseInt(e.target.value, 10) || 35),
                        })
                      }
                      className="w-full bg-[#F6F3FB] dark:bg-slate-800 text-[#2D0184] dark:text-white font-bold px-3 py-2 rounded-xl border border-[#DDD6EE] dark:border-slate-700 focus:border-[#2E76C1] outline-none font-mono"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="checkbox"
                    id="overnight"
                    checked={form.overnightInference}
                    onChange={(e) => setForm({ ...form, overnightInference: e.target.checked })}
                    className="rounded accent-[#2D0184] cursor-pointer"
                  />
                  <label
                    htmlFor="overnight"
                    className="text-[#5B5670] dark:text-slate-300 font-semibold cursor-pointer select-none"
                  >
                    معالجة الرحلات الليلية تلقائياً (إضافة يوم لتاريخ الوصول إذا كان وقت الوصول أقل من الانطلاق)
                  </label>
                </div>

                <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#F6F3FB] dark:bg-slate-800/70 border border-[#DDD6EE] dark:border-slate-700">
                  <label
                    htmlFor="departure-sound-toggle"
                    className="flex items-center gap-2 text-[#1F1840] dark:text-slate-100 font-bold cursor-pointer select-none"
                  >
                    <Volume2 className="w-4 h-4 text-[#2E76C1] shrink-0" />
                    <span>تشغيل صوت تنبيه خفيف عند حلول وقت انطلاق الرحلة (مغلق افتراضياً)</span>
                  </label>
                  <input
                    type="checkbox"
                    id="departure-sound-toggle"
                    checked={Boolean(form.departureSoundEnabled)}
                    onChange={(e) => setForm({ ...form, departureSoundEnabled: e.target.checked })}
                    className="w-4 h-4 rounded accent-[#2D0184] cursor-pointer shrink-0"
                  />
                </div>
              </div>

              <div className="w-full h-px bg-[#E8E3F3] dark:bg-slate-700/70" />

              {/* Section 3: TV Display */}
              <div className="space-y-3">
                <h3 className="font-bold text-[#2D0184] dark:text-slate-100 text-sm flex items-center gap-2">
                  <Tv className="w-4 h-4 text-[#FC6801]" />
                  <span>إعدادات وضع شاشات العرض TV</span>
                </h3>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-[#5B5670] dark:text-slate-300 mb-1 font-semibold">
                      فترة التدوير التلقائي للشاشات (ثوانٍ)
                    </label>
                    <input
                      type="number"
                      min="5"
                      max="120"
                      value={form.tvRotationInterval}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          tvRotationInterval: parseInt(e.target.value, 10) || 20,
                        })
                      }
                      className="w-full bg-[#F6F3FB] dark:bg-slate-800 text-[#1F1840] dark:text-white font-bold px-3 py-2 rounded-xl border border-[#DDD6EE] dark:border-slate-700 focus:border-[#2E76C1] outline-none font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-[#5B5670] dark:text-slate-300 mb-1 font-semibold">
                      الحد الأقصى للحافلات المعروضة في الصفحة الواحدة
                    </label>
                    <input
                      type="number"
                      min="4"
                      max="20"
                      value={form.activeBusLimit}
                      onChange={(e) =>
                        setForm({ ...form, activeBusLimit: parseInt(e.target.value, 10) || 8 })
                      }
                      className="w-full bg-[#F6F3FB] dark:bg-slate-800 text-[#1F1840] dark:text-white font-bold px-3 py-2 rounded-xl border border-[#DDD6EE] dark:border-slate-700 focus:border-[#2E76C1] outline-none font-mono"
                    />
                  </div>
                </div>
              </div>

              {availableTripTypes.length > 0 && (
                <>
                  <div className="w-full h-px bg-[#E8E3F3] dark:bg-slate-700/70" />
                  <div className="space-y-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-[#2D0184] dark:text-slate-200">
                      <Flame className="w-3.5 h-3.5 text-[#FC6801]" />
                      <span>ألوان أنواع رحلات التشغيل اليومي</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {availableTripTypes.map((typeName) => {
                        const currentColor = effectiveTypeColors[typeName] || '#2D0184';
                        return (
                          <div
                            key={typeName}
                            className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#F6F3FB] dark:bg-slate-800/70 border border-[#DDD6EE] dark:border-slate-700"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <input
                                type="color"
                                value={currentColor}
                                onChange={(e) =>
                                  setForm({
                                    ...form,
                                    tripTypeColors: {
                                      ...(form.tripTypeColors || {}),
                                      [typeName]: e.target.value,
                                    },
                                  })
                                }
                                className="w-7 h-7 rounded-lg border border-[#DDD6EE] dark:border-slate-600 bg-transparent cursor-pointer shrink-0"
                              />
                              <span className="font-bold text-[#2D0184] dark:text-slate-100 truncate">
                                {typeName}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}

              <div className="w-full h-px bg-[#E8E3F3] dark:bg-slate-700/70" />

              {/* Section 4: Data Management */}
              <div className="space-y-3">
                <h3 className="font-bold text-[#2D0184] dark:text-slate-100 text-sm flex items-center gap-2">
                  <Download className="w-4 h-4 text-[#2E76C1]" />
                  <span>إدارة وتصدير بيانات التشغيل اليومي</span>
                </h3>

                <div className="flex flex-wrap items-center gap-2.5">
                  <ReportExportButtons trips={trips} companyName={form.companyName} />

                  <button
                    type="button"
                    onClick={() => exportTripsToCSV(trips)}
                    disabled={trips.length === 0}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#F6F3FB] dark:bg-slate-800 hover:bg-[#F4F0FB] dark:hover:bg-slate-700 border border-[#DDD6EE] dark:border-slate-700 disabled:opacity-45 text-[#2D0184] dark:text-slate-100 font-bold transition-colors cursor-pointer"
                  >
                    <Download className="w-4 h-4 text-[#2E76C1]" />
                    <span>تصدير CSV</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onLoadDemoData();
                      onClose();
                    }}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#2D0184]/10 hover:bg-[#2D0184]/15 text-[#2D0184] dark:text-[#9B84D6] border border-[#2D0184]/30 font-bold transition-colors cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>تحميل بيانات تجريبية للتشغيل</span>
                  </button>

                  {!confirmClear ? (
                    <button
                      type="button"
                      onClick={() => setConfirmClear(true)}
                      className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#D92D20]/10 dark:bg-[#D92D20]/20 hover:bg-[#D92D20]/15 text-[#D92D20] dark:text-red-400 border border-[#D92D20]/35 font-bold transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>مسح جدول التشغيل اليومي</span>
                    </button>
                  ) : (
                    <div className="flex items-center gap-1.5 bg-[#D92D20]/10 border border-[#D92D20]/40 px-2.5 py-1.5 rounded-xl">
                      <span className="text-xs font-bold text-[#D92D20]">تأكيد المسح؟</span>
                      <button
                        type="button"
                        onClick={() => {
                          onClearAllData();
                          setConfirmClear(false);
                          onClose();
                        }}
                        className="px-2.5 py-1 rounded-lg bg-[#D92D20] text-white text-xs font-black cursor-pointer"
                      >
                        نعم
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmClear(false)}
                        className="px-2 py-1 rounded-lg bg-white dark:bg-slate-800 text-xs font-bold cursor-pointer"
                      >
                        إلغاء
                      </button>
                    </div>
                  )}

                  {onRestoreLatestBackup && (
                    <button
                      type="button"
                      disabled={isRestoringBackup}
                      onClick={async () => {
                        setIsRestoringBackup(true);
                        setBackupFeedback(null);
                        try {
                          const result = await onRestoreLatestBackup();
                          if (result && result.restoredCount > 0) {
                            setBackupFeedback({
                              type: 'success',
                              text: `تم استرجاع آخر نسخة احتياطية (${result.restoredCount} رحلة) بنجاح.`,
                            });
                          } else {
                            setBackupFeedback({
                              type: 'error',
                              text: 'لا توجد نسخة احتياطية محفوظة في Firestore حتى الآن.',
                            });
                          }
                        } catch {
                          setBackupFeedback({
                            type: 'error',
                            text: 'تعذّر استرجاع النسخة الاحتياطية.',
                          });
                        } finally {
                          setIsRestoringBackup(false);
                        }
                      }}
                      className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#2D0184]/10 text-[#2D0184] dark:text-[#9B84D6] border border-[#2D0184]/30 font-bold cursor-pointer disabled:opacity-50"
                    >
                      <History className="w-4 h-4" />
                      <span>
                        {isRestoringBackup ? 'جارٍ الاسترجاع...' : 'استرجاع آخر نسخة احتياطية'}
                      </span>
                    </button>
                  )}
                </div>

                {backupFeedback && (
                  <div
                    className={`p-2.5 rounded-xl border text-xs font-bold ${
                      backupFeedback.type === 'success'
                        ? 'bg-[#1E9E63]/10 border-[#1E9E63]/30 text-[#1E9E63]'
                        : 'bg-[#D92D20]/10 border-[#D92D20]/30 text-[#D92D20]'
                    }`}
                  >
                    {backupFeedback.text}
                  </div>
                )}
              </div>

              {/* App Cache Reset */}
              <div className="pt-2 border-t border-dashed border-[#E8E3F3] dark:border-slate-700/60 flex flex-wrap items-center justify-between gap-2">
                {!confirmResetApp ? (
                  <button
                    type="button"
                    onClick={() => setConfirmResetApp(true)}
                    className="text-[11px] font-medium text-[#5B5670] hover:text-[#D92D20] transition-colors cursor-pointer underline decoration-dotted underline-offset-4"
                  >
                    إعادة ضبط التطبيق (مسح الكاش والذاكرة المؤقتة)
                  </button>
                ) : (
                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    <span className="font-bold text-[#D92D20]">
                      سيتم مسح الـ Service Worker والكاش والتخزين المحلي وإعادة التحميل:
                    </span>
                    <button
                      type="button"
                      disabled={isResettingApp}
                      onClick={() => {
                        setIsResettingApp(true);
                        void fullAppReset();
                      }}
                      className="px-2.5 py-1 rounded-lg bg-[#D92D20] text-white font-bold cursor-pointer"
                    >
                      {isResettingApp ? 'جارٍ المسح...' : 'إعادة ضبط التطبيق'}
                    </button>
                    <button
                      type="button"
                      disabled={isResettingApp}
                      onClick={() => setConfirmResetApp(false)}
                      className="px-2 py-1 rounded-lg bg-white dark:bg-slate-800 border border-[#DDD6EE] font-semibold cursor-pointer"
                    >
                      إلغاء
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </form>

        {/* Footer */}
        <div className="flex items-center justify-between p-4 border-t border-[#E8E3F3] dark:border-slate-700 bg-[#F6F3FB] dark:bg-slate-900/60">
          <button
            type="button"
            onClick={onResetToDefaults}
            className="flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold text-[#5B5670] dark:text-slate-300 hover:text-[#2D0184] dark:hover:text-white cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>استعادة الافتراضيات</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-bold text-[#5B5670] dark:text-slate-300 hover:text-[#2D0184] dark:hover:text-white cursor-pointer"
            >
              إلغاء
            </button>
            <button
              type="button"
              onClick={(e) => void handleSubmit(e)}
              className="flex items-center gap-1.5 px-5 py-2 rounded-xl text-[17px] font-bold bg-[#E85D04] hover:bg-[#D45500] text-white transition-colors shadow-sm cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>حفظ الإعدادات</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
