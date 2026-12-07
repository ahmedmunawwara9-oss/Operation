import React, { useState, useRef, useMemo } from 'react';
import {
  X,
  Upload,
  FileSpreadsheet,
  AlertTriangle,
  CheckCircle2,
  Download,
  RefreshCw,
  ArrowLeft,
  Loader2,
  PlusCircle,
  Ban,
  CalendarX,
  Columns3,
  EyeOff,
  Info,
} from 'lucide-react';
import { ClassificationRule, RouteSegment } from '../types';
import {
  MISSING_FROM_LATEST_FILE_REASON,
  ParsedRouteWorkbook,
  RouteColumnMapping,
  UpsertPreviewResult,
  analyzeRouteExcelUpsert,
  downloadSampleRouteExcelTemplate,
  readRouteExcelFile,
} from '../services/routeExcelParser';

interface RouteExcelImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  existingSegments: RouteSegment[];
  rules: ClassificationRule[];
  currentUserUid: string;
  onConfirmUpsert: (params: {
    fileName: string;
    result: UpsertPreviewResult;
  }) => Promise<void>;
}

type ModalStep = 'upload' | 'preview' | 'done';
type PreviewSubTab = 'updated' | 'new' | 'missing' | 'errors';

export const RouteExcelImportModal: React.FC<RouteExcelImportModalProps> = ({
  isOpen,
  onClose,
  existingSegments,
  rules,
  currentUserUid,
  onConfirmUpsert,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<ModalStep>('upload');
  const [workbook, setWorkbook] = useState<ParsedRouteWorkbook | null>(null);
  const [mapping, setMapping] = useState<RouteColumnMapping | null>(null);
  const [treatAsFullFutureSnapshot, setTreatAsFullFutureSnapshot] = useState<boolean>(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [isReading, setIsReading] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [previewTab, setPreviewTab] = useState<PreviewSubTab>('updated');
  const [completedSummary, setCompletedSummary] = useState<{
    added: number;
    updated: number;
    unchanged: number;
    softDeleted: number;
    errors: number;
  } | null>(null);

  const upsertPreview = useMemo<UpsertPreviewResult | null>(() => {
    if (!workbook || !mapping || !mapping.routeCode || !mapping.routeStart) return null;
    return analyzeRouteExcelUpsert({
      rawRows: workbook.rawRows,
      headers: workbook.headers,
      mapping,
      existingSegments,
      rules,
      updatedByUid: currentUserUid,
      treatAsFullFutureSnapshot,
    });
  }, [workbook, mapping, existingSegments, rules, currentUserUid, treatAsFullFutureSnapshot]);

  if (!isOpen) return null;

  const resetModal = () => {
    setStep('upload');
    setWorkbook(null);
    setMapping(null);
    setTreatAsFullFutureSnapshot(false);
    setParseError(null);
    setIsReading(false);
    setIsSaving(false);
    setSaveError(null);
    setCompletedSummary(null);
  };

  const handleClose = () => {
    if (isSaving) return;
    resetModal();
    onClose();
  };

  const processFile = async (file: File) => {
    setIsReading(true);
    setParseError(null);
    setSaveError(null);
    try {
      const parsed = await readRouteExcelFile(file);
      if (parsed.missingRequiredHeaders.length > 0) {
        setWorkbook(null);
        setMapping(null);
        setParseError(
          `الملف لا يحتوي على الأعمدة الإلزامية المطلوبة: (${parsed.missingRequiredHeaders.join('، ')}). يرجى التأكد من أن الصف الأول يتضمن عمودي "المسار" و"بداية المسار".`
        );
        return;
      }
      if (parsed.rawRows.length === 0) {
        setParseError('الملف لا يحتوي على أي صفوف بيانات صالحة للاستيراد.');
        return;
      }

      setWorkbook(parsed);
      setMapping(parsed.mapping);
      setTreatAsFullFutureSnapshot(false);
      setStep('preview');

      const preview = analyzeRouteExcelUpsert({
        rawRows: parsed.rawRows,
        headers: parsed.headers,
        mapping: parsed.mapping,
        existingSegments,
        rules,
        updatedByUid: currentUserUid,
        treatAsFullFutureSnapshot: false,
      });
      if (preview.updatedItems.length > 0) setPreviewTab('updated');
      else if (preview.newSegments.length > 0) setPreviewTab('new');
      else setPreviewTab('errors');
    } catch (err) {
      setParseError(
        err instanceof Error ? err.message : 'تعذّر قراءة ملف الإكسل. تأكد من صحة تنسيق الملف.'
      );
    } finally {
      setIsReading(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) void processFile(file);
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (file) void processFile(file);
  };

  const handleConfirm = async () => {
    if (!workbook || !upsertPreview || isSaving) return;
    setIsSaving(true);
    setSaveError(null);
    try {
      await onConfirmUpsert({
        fileName: workbook.fileName,
        result: upsertPreview,
      });
      setCompletedSummary({
        added: upsertPreview.newSegments.length,
        updated: upsertPreview.updatedItems.length,
        unchanged: upsertPreview.unchangedSegments.length,
        softDeleted: upsertPreview.missingFutureToSoftDelete.length,
        errors: upsertPreview.errorRows.length,
      });
      setStep('done');
    } catch (err) {
      setSaveError(
        err instanceof Error ? err.message : 'حدث خطأ أثناء حفظ البيانات. يرجى المحاولة مرة أخرى.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#2D0184]/45 dark:bg-slate-950/75 backdrop-blur-xs">
      <div className="w-full max-w-4xl bg-white dark:bg-[#131C31] border border-[#DDD6EE] dark:border-slate-700 rounded-2xl shadow-xl flex flex-col max-h-[90vh] overflow-hidden text-[#1F1840] dark:text-slate-100">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#DDD6EE] dark:border-slate-700 bg-[#F6F3FB] dark:bg-slate-900/70">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#2D0184] text-white flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-black text-[#2D0184] dark:text-white">
                استيراد وتحديث جدول المقاطع (Excel)
              </h2>
              <p className="text-xs text-[#5B5670] dark:text-slate-300 font-medium">
                مقارنة ذكية حسب معرّف «المسار»: إضافة الجديد وتحديث المتغيّر فقط دون تكرار
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            disabled={isSaving}
            className="p-2 rounded-xl text-[#5B5670] dark:text-slate-300 hover:bg-[#2D0184]/10 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {step === 'upload' && (
            <>
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className="border-2 border-dashed border-[#DDD6EE] dark:border-slate-600 hover:border-[#2D0184] dark:hover:border-[#9B84D6] rounded-2xl p-10 text-center bg-[#F6F3FB] dark:bg-slate-900/40 transition-colors cursor-pointer space-y-4"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleFileChange}
                  className="hidden"
                />

                <div className="w-16 h-16 rounded-2xl bg-[#2D0184]/10 dark:bg-[#2D0184]/35 text-[#2D0184] dark:text-[#E4DCF5] flex items-center justify-center mx-auto">
                  {isReading ? (
                    <Loader2 className="w-8 h-8 animate-spin" />
                  ) : (
                    <Upload className="w-8 h-8" />
                  )}
                </div>

                <div className="space-y-1.5">
                  <div className="text-base font-black text-[#2D0184] dark:text-white">
                    {isReading
                      ? 'جارٍ قراءة وتحليل ملف الإكسل...'
                      : 'اسحب ملف Excel هنا أو انقر للاختيار'}
                  </div>
                  <p className="text-xs text-[#5B5670] dark:text-slate-300">
                    يدعم صيغ .xlsx و .xls و .csv — الأعمدة المعتمدة: المسار، العنوان، الرحلة، العميل، الجنسية، كود العميل، من، إلى، بداية المسار، رقم الحافلة، الحالة
                  </p>
                </div>
              </div>

              {parseError && (
                <div
                  role="alert"
                  className="p-4 rounded-xl bg-[#D92D20]/10 border border-[#D92D20]/30 text-[#D92D20] dark:text-red-400 flex items-start gap-2.5 text-xs font-bold"
                >
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{parseError}</span>
                </div>
              )}

              <div className="flex items-center justify-between gap-3 pt-2 border-t border-[#E8E3F3] dark:border-slate-700/70">
                <div className="text-xs text-[#5B5670] dark:text-slate-400 font-medium">
                  يتم الاحتفاظ بجميع المقاطع السابقة التي لم ترد في الملف الجديد كما هي دون حذف.
                </div>
                <button
                  type="button"
                  onClick={downloadSampleRouteExcelTemplate}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#DDD6EE] dark:border-slate-600 text-xs font-bold text-[#2D0184] dark:text-slate-200 hover:bg-[#F6F3FB] dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>تحميل نموذج ملف Excel</span>
                </button>
              </div>
            </>
          )}

          {step === 'preview' && workbook && upsertPreview && (
            <div className="space-y-4">
              {/* File info bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs pb-3 border-b border-[#DDD6EE] dark:border-slate-700">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-[#2D0184] dark:text-white">
                    الملف: {workbook.fileName}
                  </span>
                  <span className="text-[#5B5670] dark:text-slate-400">
                    ({upsertPreview.totalProcessedRows} صف مقروء
                    {upsertPreview.inFileDuplicatesRemoved > 0
                      ? ` · تم دمج ${upsertPreview.inFileDuplicatesRemoved} تكرار داخل الملف بأخذ الصف الأخير`
                      : ''}
                    )
                  </span>
                </div>
                <button
                  type="button"
                  onClick={resetModal}
                  className="text-[#2D0184] dark:text-[#E4DCF5] font-bold hover:underline cursor-pointer"
                >
                  اختيار ملف آخر
                </button>
              </div>

              {/* Preview Summary Cards */}
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
                <div className="bg-[#F6F3FB] dark:bg-slate-800/70 border border-[#DDD6EE] dark:border-slate-700 border-t-4 border-t-[#1E9E63] rounded-xl p-3">
                  <div className="flex items-center justify-between text-xs font-bold text-[#5B5670] dark:text-slate-300">
                    <span>جديد</span>
                    <PlusCircle className="w-4 h-4 text-[#1E9E63]" />
                  </div>
                  <div className="text-xl font-black font-mono tabular-nums text-[#1E9E63] mt-1">
                    {upsertPreview.newSegments.length}
                  </div>
                </div>

                <div className="bg-[#F6F3FB] dark:bg-slate-800/70 border border-[#DDD6EE] dark:border-slate-700 border-t-4 border-t-[#2E76C1] rounded-xl p-3">
                  <div className="flex items-center justify-between text-xs font-bold text-[#5B5670] dark:text-slate-300">
                    <span>محدّث</span>
                    <RefreshCw className="w-4 h-4 text-[#2E76C1]" />
                  </div>
                  <div className="text-xl font-black font-mono tabular-nums text-[#2E76C1] mt-1">
                    {upsertPreview.updatedItems.length}
                  </div>
                </div>

                <div className="bg-[#F6F3FB] dark:bg-slate-800/70 border border-[#DDD6EE] dark:border-slate-700 border-t-4 border-t-[#5B5670] rounded-xl p-3">
                  <div className="flex items-center justify-between text-xs font-bold text-[#5B5670] dark:text-slate-300">
                    <span>بلا تغيير</span>
                    <CheckCircle2 className="w-4 h-4 text-[#5B5670]" />
                  </div>
                  <div className="text-xl font-black font-mono tabular-nums text-[#1F1840] dark:text-white mt-1">
                    {upsertPreview.unchangedSegments.length}
                  </div>
                </div>

                <div className="bg-[#F6F3FB] dark:bg-slate-800/70 border border-[#DDD6EE] dark:border-slate-700 border-t-4 border-t-[#E5A100] rounded-xl p-3">
                  <div className="flex items-center justify-between text-[11px] font-bold text-[#5B5670] dark:text-slate-300 gap-1">
                    <span className="truncate">{MISSING_FROM_LATEST_FILE_REASON}</span>
                    <EyeOff className="w-4 h-4 text-[#855C00] dark:text-[#E5A100] shrink-0" />
                  </div>
                  <div className="text-xl font-black font-mono tabular-nums text-[#855C00] dark:text-[#E5A100] mt-1">
                    {upsertPreview.missingFutureToSoftDelete.length}
                  </div>
                </div>

                <div className="bg-[#F6F3FB] dark:bg-slate-800/70 border border-[#DDD6EE] dark:border-slate-700 border-t-4 border-t-[#D92D20] rounded-xl p-3">
                  <div className="flex items-center justify-between text-xs font-bold text-[#5B5670] dark:text-slate-300">
                    <span>أخطاء</span>
                    <Ban className="w-4 h-4 text-[#D92D20]" />
                  </div>
                  <div className="text-xl font-black font-mono tabular-nums text-[#D92D20] mt-1">
                    {upsertPreview.errorRows.length}
                  </div>
                </div>

                <div className="bg-[#F6F3FB] dark:bg-slate-800/70 border border-[#DDD6EE] dark:border-slate-700 border-t-4 border-t-[#5B33B8] rounded-xl p-3">
                  <div className="flex items-center justify-between text-xs font-bold text-[#5B5670] dark:text-slate-300">
                    <span>بلا تاريخ</span>
                    <CalendarX className="w-4 h-4 text-[#5B33B8]" />
                  </div>
                  <div className="text-xl font-black font-mono tabular-nums text-[#5B33B8] mt-1">
                    {upsertPreview.noDateCount}
                  </div>
                </div>
              </div>

              {/* Newly discovered / unknown columns preserved in extra */}
              {upsertPreview.unknownColumns.length > 0 && (
                <div className="p-3.5 rounded-xl bg-[#EAF2FF] dark:bg-slate-800/80 border border-[#2E76C1]/30 space-y-2 text-xs">
                  <div className="flex items-center gap-2 font-bold text-[#2D0184] dark:text-white">
                    <Columns3 className="w-4 h-4 text-[#2E76C1] shrink-0" />
                    <span>
                      {upsertPreview.newlyDiscoveredColumns.length > 0
                        ? `تم اكتشاف ${upsertPreview.unknownColumns.length} عموداً إضافياً (${upsertPreview.newlyDiscoveredColumns.length} جديد) سيتم حفظ قيمها في الحقل extra لكل مقطع:`
                        : `أعمدة إضافية في الملف (${upsertPreview.unknownColumns.length}) يتم حفظ قيمها في الحقل extra لكل مقطع:`}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {upsertPreview.unknownColumns.map((col) => {
                      const isNewlyDiscovered = upsertPreview.newlyDiscoveredColumns.includes(col);
                      return (
                        <span
                          key={col}
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md font-semibold border ${
                            isNewlyDiscovered
                              ? 'bg-white dark:bg-slate-900 border-[#2E76C1] text-[#2D0184] dark:text-[#9B84D6]'
                              : 'bg-white/75 dark:bg-slate-900/60 border-[#DDD6EE] dark:border-slate-700 text-[#5B5670] dark:text-slate-300'
                          }`}
                        >
                          <span>{col}</span>
                          {isNewlyDiscovered && (
                            <span className="text-[10px] font-bold text-[#2E76C1]">(جديد)</span>
                          )}
                        </span>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Full Future Snapshot Option (unchecked by default) */}
              <label className="flex items-start gap-3 p-3.5 rounded-xl border border-[#DDD6EE] dark:border-slate-700 bg-[#F6F3FB] dark:bg-slate-800/60 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={treatAsFullFutureSnapshot}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setTreatAsFullFutureSnapshot(checked);
                    if (checked && upsertPreview.missingFutureCandidates.length > 0 && upsertPreview.updatedItems.length === 0 && upsertPreview.newSegments.length === 0) {
                      setPreviewTab('missing');
                    } else if (!checked && previewTab === 'missing') {
                      setPreviewTab(upsertPreview.updatedItems.length > 0 ? 'updated' : 'new');
                    }
                  }}
                  className="mt-0.5 w-4 h-4 accent-[#2D0184] cursor-pointer shrink-0"
                />
                <div className="space-y-1 text-xs">
                  <div className="font-bold text-[#2D0184] dark:text-white flex items-center gap-2">
                    <span>اعتبر الملف نسخة كاملة للأيام القادمة</span>
                    {upsertPreview.missingFutureCandidates.length > 0 && (
                      <span className="font-mono tabular-nums px-2 py-0.5 rounded bg-[#E5A100]/15 text-[#855C00] dark:text-[#E5A100] text-[11px]">
                        {upsertPreview.missingFutureCandidates.length} مقطع مستقبلي غير وارد في الملف
                      </span>
                    )}
                  </div>
                  <p className="text-[#5B5670] dark:text-slate-300 leading-relaxed">
                    عند التفعيل، تُعلَّم المقاطع المستقبلية الموجودة مسبقاً وغير الواردة في هذا الملف بحالة «{MISSING_FROM_LATEST_FILE_REASON}» (حذف ناعم دون حذفها نهائياً، مع استبعادها من الإحصائيات وإمكانية استرجاعها لاحقاً).
                  </p>
                </div>
              </label>

              {/* Tabs to inspect changes, new rows, missing future rows, and errors */}
              <div className="flex flex-wrap items-center gap-2 border-b border-[#DDD6EE] dark:border-slate-700">
                <button
                  type="button"
                  onClick={() => setPreviewTab('updated')}
                  className={`px-3.5 py-2 text-xs font-bold border-b-2 transition-colors cursor-pointer ${
                    previewTab === 'updated'
                      ? 'border-[#2D0184] text-[#2D0184] dark:text-white'
                      : 'border-transparent text-[#5B5670] dark:text-slate-400'
                  }`}
                >
                  المقاطع المحدّثة ({upsertPreview.updatedItems.length})
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewTab('new')}
                  className={`px-3.5 py-2 text-xs font-bold border-b-2 transition-colors cursor-pointer ${
                    previewTab === 'new'
                      ? 'border-[#2D0184] text-[#2D0184] dark:text-white'
                      : 'border-transparent text-[#5B5670] dark:text-slate-400'
                  }`}
                >
                  المقاطع الجديدة ({upsertPreview.newSegments.length})
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewTab('missing')}
                  className={`px-3.5 py-2 text-xs font-bold border-b-2 transition-colors cursor-pointer ${
                    previewTab === 'missing'
                      ? 'border-[#E5A100] text-[#855C00] dark:text-[#E5A100]'
                      : 'border-transparent text-[#5B5670] dark:text-slate-400'
                  }`}
                >
                  {MISSING_FROM_LATEST_FILE_REASON} ({upsertPreview.missingFutureToSoftDelete.length})
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewTab('errors')}
                  className={`px-3.5 py-2 text-xs font-bold border-b-2 transition-colors cursor-pointer ${
                    previewTab === 'errors'
                      ? 'border-[#D92D20] text-[#D92D20]'
                      : 'border-transparent text-[#5B5670] dark:text-slate-400'
                  }`}
                >
                  صفوف مستبعدة بأخطاء ({upsertPreview.errorRows.length})
                </button>
              </div>

              {/* Detail View */}
              <div className="border border-[#DDD6EE] dark:border-slate-700 rounded-xl overflow-hidden max-h-[280px] overflow-y-auto bg-white dark:bg-slate-900/40">
                {previewTab === 'updated' && (
                  <>
                    {upsertPreview.updatedItems.length === 0 ? (
                      <div className="p-6 text-center text-xs text-[#5B5670] dark:text-slate-400">
                        لا توجد مقاطع تغيّرت حقولها مقارنةً بالبيانات المحفوظة.
                      </div>
                    ) : (
                      <div className="divide-y divide-[#E8E3F3] dark:divide-slate-700/70">
                        {upsertPreview.updatedItems.slice(0, 120).map((item) => (
                          <div key={item.segment.routeCode} className="p-3 text-xs space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono font-black text-[#2D0184] dark:text-[#E4DCF5]" dir="ltr">
                                {item.segment.routeCode}
                              </span>
                              <span className="text-[#5B5670] dark:text-slate-400 truncate">
                                {item.segment.cleanedTitle || item.segment.rawTitle}
                              </span>
                            </div>
                            <div className="flex flex-wrap gap-x-4 gap-y-1">
                              {item.changes.map((c) => (
                                <div key={c.field} className="inline-flex items-center gap-1.5 text-[11px]">
                                  <span className="font-bold text-[#5B5670] dark:text-slate-300">
                                    {c.label}:
                                  </span>
                                  <span className="line-through text-slate-400">{c.before}</span>
                                  <ArrowLeft className="w-3 h-3 text-[#2E76C1]" />
                                  <span className="font-bold text-[#2E76C1] dark:text-[#9B84D6]">
                                    {c.after}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                )}

                {previewTab === 'new' && (
                  <>
                    {upsertPreview.newSegments.length === 0 ? (
                      <div className="p-6 text-center text-xs text-[#5B5670] dark:text-slate-400">
                        لا توجد مقاطع جديدة في هذا الملف.
                      </div>
                    ) : (
                      <table className="w-full text-right text-xs border-collapse">
                        <thead className="sticky top-0 bg-[#F6F3FB] dark:bg-slate-800 border-b border-[#DDD6EE] dark:border-slate-700 text-[#2D0184] dark:text-slate-200">
                          <tr>
                            <th className="py-2 px-3 font-bold">المسار</th>
                            <th className="py-2 px-3 font-bold">العنوان</th>
                            <th className="py-2 px-3 font-bold">الفئة</th>
                            <th className="py-2 px-3 font-bold">بداية المسار</th>
                            <th className="py-2 px-3 font-bold">الحافلة</th>
                            <th className="py-2 px-3 font-bold">الحالة</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E8E3F3] dark:divide-slate-700/70">
                          {upsertPreview.newSegments.slice(0, 120).map((seg) => (
                            <tr key={seg.routeCode}>
                              <td className="py-2 px-3 font-mono font-bold text-[#2D0184] dark:text-[#E4DCF5]" dir="ltr">
                                {seg.routeCode}
                              </td>
                              <td className="py-2 px-3 max-w-[200px] truncate">
                                {seg.cleanedTitle || seg.rawTitle || '—'}
                              </td>
                              <td className="py-2 px-3 font-semibold">{seg.category}</td>
                              <td className="py-2 px-3 font-mono tabular-nums" dir="ltr">
                                {seg.routeStartDate
                                  ? `${seg.routeStartDate}${seg.routeStartTime ? ` ${seg.routeStartTime}` : ''}`
                                  : 'بلا تاريخ'}
                              </td>
                              <td className="py-2 px-3 font-mono">{seg.busNumber || '—'}</td>
                              <td className="py-2 px-3">{seg.status}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </>
                )}

                {previewTab === 'missing' && (
                  <>
                    {!treatAsFullFutureSnapshot ? (
                      <div className="p-6 text-center space-y-2 text-xs text-[#5B5670] dark:text-slate-300">
                        <div className="inline-flex items-center gap-1.5 font-bold text-[#2D0184] dark:text-white">
                          <Info className="w-4 h-4 text-[#2E76C1]" />
                          <span>الخيار «اعتبر الملف نسخة كاملة للأيام القادمة» غير مفعّل حالياً.</span>
                        </div>
                        <p>
                          {upsertPreview.missingFutureCandidates.length > 0
                            ? `يوجد ${upsertPreview.missingFutureCandidates.length} مقطع مستقبلي غير وارد في هذا الملف، ولن تتغير حالتها إلا عند تفعيل الخيار أعلاه.`
                            : 'لا توجد مقاطع مستقبلية محفوظة غائبة عن هذا الملف.'}
                        </p>
                      </div>
                    ) : upsertPreview.missingFutureToSoftDelete.length === 0 ? (
                      <div className="p-6 text-center text-xs text-[#1E9E63] font-bold">
                        جميع المقاطع المستقبلية المحفوظة موجودة ضمن هذا الملف.
                      </div>
                    ) : (
                      <table className="w-full text-right text-xs border-collapse">
                        <thead className="sticky top-0 bg-[#F6F3FB] dark:bg-slate-800 border-b border-[#DDD6EE] dark:border-slate-700 text-[#2D0184] dark:text-slate-200">
                          <tr>
                            <th className="py-2 px-3 font-bold">المسار</th>
                            <th className="py-2 px-3 font-bold">العنوان</th>
                            <th className="py-2 px-3 font-bold">الفئة</th>
                            <th className="py-2 px-3 font-bold">بداية المسار</th>
                            <th className="py-2 px-3 font-bold">الإجراء</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E8E3F3] dark:divide-slate-700/70">
                          {upsertPreview.missingFutureToSoftDelete.slice(0, 120).map((seg) => (
                            <tr key={seg.segmentId || seg.routeCode}>
                              <td className="py-2 px-3 font-mono font-bold text-[#2D0184] dark:text-[#E4DCF5]" dir="ltr">
                                {seg.routeCode}
                              </td>
                              <td className="py-2 px-3 max-w-[200px] truncate">
                                {seg.cleanedTitle || seg.rawTitle || '—'}
                              </td>
                              <td className="py-2 px-3 font-semibold">{seg.category}</td>
                              <td className="py-2 px-3 font-mono tabular-nums" dir="ltr">
                                {seg.routeStartDate
                                  ? `${seg.routeStartDate}${seg.routeStartTime ? ` ${seg.routeStartTime}` : ''}`
                                  : 'بلا تاريخ'}
                              </td>
                              <td className="py-2 px-3 font-bold text-[#855C00] dark:text-[#E5A100]">
                                {MISSING_FROM_LATEST_FILE_REASON}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </>
                )}

                {previewTab === 'errors' && (
                  <>
                    {upsertPreview.errorRows.length === 0 ? (
                      <div className="p-6 text-center text-xs text-[#1E9E63] font-bold">
                        لا توجد أخطاء في صفوف الملف.
                      </div>
                    ) : (
                      <table className="w-full text-right text-xs border-collapse">
                        <thead className="sticky top-0 bg-[#F6F3FB] dark:bg-slate-800 border-b border-[#DDD6EE] dark:border-slate-700 text-[#2D0184] dark:text-slate-200">
                          <tr>
                            <th className="py-2 px-3 font-bold">رقم الصف</th>
                            <th className="py-2 px-3 font-bold">المسار</th>
                            <th className="py-2 px-3 font-bold">بداية المسار</th>
                            <th className="py-2 px-3 font-bold">السبب</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E8E3F3] dark:divide-slate-700/70">
                          {upsertPreview.errorRows.map((err) => (
                            <tr key={`${err.rowNumber}-${err.routeCode}`}>
                              <td className="py-2 px-3 font-mono font-bold">{err.rowNumber}</td>
                              <td className="py-2 px-3 font-mono" dir="ltr">{err.routeCode || '—'}</td>
                              <td className="py-2 px-3 font-mono" dir="ltr">{err.routeStartRaw || '—'}</td>
                              <td className="py-2 px-3 text-[#D92D20] font-bold">{err.reason}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </>
                )}
              </div>

              {saveError && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-[#D92D20]/10 border border-[#D92D20]/30 text-[#D92D20] text-xs font-bold"
                >
                  {saveError}
                </div>
              )}
            </div>
          )}

          {step === 'done' && completedSummary && (
            <div className="py-10 text-center space-y-5">
              <div className="w-16 h-16 rounded-2xl bg-[#1E9E63]/15 text-[#1E9E63] flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-9 h-9" />
              </div>
              <div className="space-y-2">
                <h3 className="text-xl font-black text-[#2D0184] dark:text-white">
                  تم استيراد البيانات وتحديثها بنجاح
                </h3>
                <p className="text-base font-bold font-mono tabular-nums text-[#1F1840] dark:text-slate-200">
                  جديد {completedSummary.added} · محدّث {completedSummary.updated} · بلا تغيير {completedSummary.unchanged}
                  {completedSummary.softDeleted > 0
                    ? ` · ${MISSING_FROM_LATEST_FILE_REASON} ${completedSummary.softDeleted}`
                    : ''}
                </p>
                {completedSummary.errors > 0 && (
                  <p className="text-xs text-[#5B5670] dark:text-slate-400">
                    تم تجاهل {completedSummary.errors} صف غير صالح.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-[#DDD6EE] dark:border-slate-700 bg-[#F6F3FB] dark:bg-slate-900/70">
          {step === 'upload' && (
            <button
              type="button"
              onClick={handleClose}
              className="px-4 py-2 rounded-xl border border-[#DDD6EE] dark:border-slate-600 text-xs font-bold text-[#5B5670] dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 cursor-pointer"
            >
              إغلاق
            </button>
          )}

          {step === 'preview' && upsertPreview && (
            <>
              <button
                type="button"
                onClick={resetModal}
                disabled={isSaving}
                className="px-4 py-2 rounded-xl border border-[#DDD6EE] dark:border-slate-600 text-xs font-bold text-[#5B5670] dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 cursor-pointer"
              >
                رجوع
              </button>

              <button
                type="button"
                disabled={
                  isSaving ||
                  (upsertPreview.newSegments.length === 0 &&
                    upsertPreview.updatedItems.length === 0 &&
                    upsertPreview.unchangedSegments.length === 0 &&
                    upsertPreview.missingFutureToSoftDelete.length === 0)
                }
                onClick={() => void handleConfirm()}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-[#E85D04] hover:bg-[#D45500] disabled:opacity-50 text-white text-[17px] font-bold transition-colors cursor-pointer"
              >
                {isSaving && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{isSaving ? 'جارٍ الحفظ والمزامنة...' : 'تأكيد الاستيراد'}</span>
              </button>
            </>
          )}

          {step === 'done' && (
            <div className="w-full flex justify-center">
              <button
                type="button"
                onClick={handleClose}
                className="px-8 py-2.5 rounded-xl bg-[#E85D04] hover:bg-[#D45500] text-white text-[17px] font-bold transition-colors cursor-pointer"
              >
                عرض الإحصائيات
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
