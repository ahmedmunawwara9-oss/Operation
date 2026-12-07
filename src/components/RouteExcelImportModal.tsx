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
} from 'lucide-react';
import { ClassificationRule, RouteSegment } from '../types';
import {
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
type PreviewSubTab = 'updated' | 'new' | 'errors';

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
  const [parseError, setParseError] = useState<string | null>(null);
  const [isReading, setIsReading] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [previewTab, setPreviewTab] = useState<PreviewSubTab>('updated');
  const [completedSummary, setCompletedSummary] = useState<{
    added: number;
    updated: number;
    unchanged: number;
    errors: number;
  } | null>(null);

  const upsertPreview = useMemo<UpsertPreviewResult | null>(() => {
    if (!workbook || !mapping || !mapping.routeCode || !mapping.routeStart) return null;
    return analyzeRouteExcelUpsert({
      rawRows: workbook.rawRows,
      mapping,
      existingSegments,
      rules,
      updatedByUid: currentUserUid,
    });
  }, [workbook, mapping, existingSegments, rules, currentUserUid]);

  if (!isOpen) return null;

  const resetModal = () => {
    setStep('upload');
    setWorkbook(null);
    setMapping(null);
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
      setStep('preview');

      const preview = analyzeRouteExcelUpsert({
        rawRows: parsed.rawRows,
        mapping: parsed.mapping,
        existingSegments,
        rules,
        updatedByUid: currentUserUid,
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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#31037F]/45 dark:bg-slate-950/75 backdrop-blur-xs">
      <div className="w-full max-w-4xl bg-white dark:bg-[#131C31] border border-[#D9D3E8] dark:border-slate-700 rounded-2xl shadow-xl flex flex-col max-h-[90vh] overflow-hidden text-[#1E293B] dark:text-slate-100">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#D9D3E8] dark:border-slate-700 bg-[#FAF9FD] dark:bg-slate-900/70">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#31037F] text-white flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-black text-[#31037F] dark:text-white">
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
            className="p-2 rounded-xl text-[#5B5670] dark:text-slate-300 hover:bg-[#31037F]/10 dark:hover:bg-slate-800 transition-colors cursor-pointer"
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
                className="border-2 border-dashed border-[#D9D3E8] dark:border-slate-600 hover:border-[#31037F] dark:hover:border-[#A9DDF5] rounded-2xl p-10 text-center bg-[#FAF9FD] dark:bg-slate-900/40 transition-colors cursor-pointer space-y-4"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleFileChange}
                  className="hidden"
                />

                <div className="w-16 h-16 rounded-2xl bg-[#31037F]/10 dark:bg-[#31037F]/35 text-[#31037F] dark:text-[#A9DDF5] flex items-center justify-center mx-auto">
                  {isReading ? (
                    <Loader2 className="w-8 h-8 animate-spin" />
                  ) : (
                    <Upload className="w-8 h-8" />
                  )}
                </div>

                <div className="space-y-1.5">
                  <div className="text-base font-black text-[#31037F] dark:text-white">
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

              <div className="flex items-center justify-between gap-3 pt-2 border-t border-[#D9D3E8]/70 dark:border-slate-700/70">
                <div className="text-xs text-[#5B5670] dark:text-slate-400 font-medium">
                  يتم الاحتفاظ بجميع المقاطع السابقة التي لم ترد في الملف الجديد كما هي دون حذف.
                </div>
                <button
                  type="button"
                  onClick={downloadSampleRouteExcelTemplate}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#D9D3E8] dark:border-slate-600 text-xs font-bold text-[#31037F] dark:text-slate-200 hover:bg-[#FAF9FD] dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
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
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs pb-3 border-b border-[#D9D3E8] dark:border-slate-700">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-[#31037F] dark:text-white">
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
                  className="text-[#31037F] dark:text-[#A9DDF5] font-bold hover:underline cursor-pointer"
                >
                  اختيار ملف آخر
                </button>
              </div>

              {/* Preview Summary Cards */}
              <div className="grid grid-cols-5 gap-3">
                <div className="bg-[#FAF9FD] dark:bg-slate-800/70 border border-[#D9D3E8] dark:border-slate-700 border-t-4 border-t-[#22A06B] rounded-xl p-3">
                  <div className="flex items-center justify-between text-xs font-bold text-[#5B5670] dark:text-slate-300">
                    <span>جديد</span>
                    <PlusCircle className="w-4 h-4 text-[#22A06B]" />
                  </div>
                  <div className="text-xl font-black font-mono tabular-nums text-[#22A06B] mt-1">
                    {upsertPreview.newSegments.length}
                  </div>
                </div>

                <div className="bg-[#FAF9FD] dark:bg-slate-800/70 border border-[#D9D3E8] dark:border-slate-700 border-t-4 border-t-[#2E7CF6] rounded-xl p-3">
                  <div className="flex items-center justify-between text-xs font-bold text-[#5B5670] dark:text-slate-300">
                    <span>محدّث</span>
                    <RefreshCw className="w-4 h-4 text-[#2E7CF6]" />
                  </div>
                  <div className="text-xl font-black font-mono tabular-nums text-[#2E7CF6] mt-1">
                    {upsertPreview.updatedItems.length}
                  </div>
                </div>

                <div className="bg-[#FAF9FD] dark:bg-slate-800/70 border border-[#D9D3E8] dark:border-slate-700 border-t-4 border-t-[#64748B] rounded-xl p-3">
                  <div className="flex items-center justify-between text-xs font-bold text-[#5B5670] dark:text-slate-300">
                    <span>بلا تغيير</span>
                    <CheckCircle2 className="w-4 h-4 text-[#64748B]" />
                  </div>
                  <div className="text-xl font-black font-mono tabular-nums text-[#1E293B] dark:text-white mt-1">
                    {upsertPreview.unchangedSegments.length}
                  </div>
                </div>

                <div className="bg-[#FAF9FD] dark:bg-slate-800/70 border border-[#D9D3E8] dark:border-slate-700 border-t-4 border-t-[#D92D20] rounded-xl p-3">
                  <div className="flex items-center justify-between text-xs font-bold text-[#5B5670] dark:text-slate-300">
                    <span>أخطاء</span>
                    <Ban className="w-4 h-4 text-[#D92D20]" />
                  </div>
                  <div className="text-xl font-black font-mono tabular-nums text-[#D92D20] mt-1">
                    {upsertPreview.errorRows.length}
                  </div>
                </div>

                <div className="bg-[#FAF9FD] dark:bg-slate-800/70 border border-[#D9D3E8] dark:border-slate-700 border-t-4 border-t-[#7C3AED] rounded-xl p-3">
                  <div className="flex items-center justify-between text-xs font-bold text-[#5B5670] dark:text-slate-300">
                    <span>بلا تاريخ</span>
                    <CalendarX className="w-4 h-4 text-[#7C3AED]" />
                  </div>
                  <div className="text-xl font-black font-mono tabular-nums text-[#7C3AED] mt-1">
                    {upsertPreview.noDateCount}
                  </div>
                </div>
              </div>

              {/* Tabs to inspect changes, new rows, and errors */}
              <div className="flex items-center gap-2 border-b border-[#D9D3E8] dark:border-slate-700">
                <button
                  type="button"
                  onClick={() => setPreviewTab('updated')}
                  className={`px-3.5 py-2 text-xs font-bold border-b-2 transition-colors cursor-pointer ${
                    previewTab === 'updated'
                      ? 'border-[#31037F] text-[#31037F] dark:text-white'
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
                      ? 'border-[#31037F] text-[#31037F] dark:text-white'
                      : 'border-transparent text-[#5B5670] dark:text-slate-400'
                  }`}
                >
                  المقاطع الجديدة ({upsertPreview.newSegments.length})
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
              <div className="border border-[#D9D3E8] dark:border-slate-700 rounded-xl overflow-hidden max-h-[280px] overflow-y-auto bg-white dark:bg-slate-900/40">
                {previewTab === 'updated' && (
                  <>
                    {upsertPreview.updatedItems.length === 0 ? (
                      <div className="p-6 text-center text-xs text-[#5B5670] dark:text-slate-400">
                        لا توجد مقاطع تغيّرت حقولها مقارنةً بالبيانات المحفوظة.
                      </div>
                    ) : (
                      <div className="divide-y divide-[#E7E2F2] dark:divide-slate-700/70">
                        {upsertPreview.updatedItems.slice(0, 120).map((item) => (
                          <div key={item.segment.routeCode} className="p-3 text-xs space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono font-black text-[#31037F] dark:text-[#A9DDF5]" dir="ltr">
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
                                  <ArrowLeft className="w-3 h-3 text-[#2E7CF6]" />
                                  <span className="font-bold text-[#2E7CF6] dark:text-[#A9DDF5]">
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
                        <thead className="sticky top-0 bg-[#FAF9FD] dark:bg-slate-800 border-b border-[#D9D3E8] dark:border-slate-700 text-[#31037F] dark:text-slate-200">
                          <tr>
                            <th className="py-2 px-3 font-bold">المسار</th>
                            <th className="py-2 px-3 font-bold">العنوان</th>
                            <th className="py-2 px-3 font-bold">الفئة</th>
                            <th className="py-2 px-3 font-bold">بداية المسار</th>
                            <th className="py-2 px-3 font-bold">الحافلة</th>
                            <th className="py-2 px-3 font-bold">الحالة</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E7E2F2] dark:divide-slate-700/70">
                          {upsertPreview.newSegments.slice(0, 120).map((seg) => (
                            <tr key={seg.routeCode}>
                              <td className="py-2 px-3 font-mono font-bold text-[#31037F] dark:text-[#A9DDF5]" dir="ltr">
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

                {previewTab === 'errors' && (
                  <>
                    {upsertPreview.errorRows.length === 0 ? (
                      <div className="p-6 text-center text-xs text-[#22A06B] font-bold">
                        لا توجد أخطاء في صفوف الملف.
                      </div>
                    ) : (
                      <table className="w-full text-right text-xs border-collapse">
                        <thead className="sticky top-0 bg-[#FAF9FD] dark:bg-slate-800 border-b border-[#D9D3E8] dark:border-slate-700">
                          <tr>
                            <th className="py-2 px-3 font-bold">رقم الصف</th>
                            <th className="py-2 px-3 font-bold">المسار</th>
                            <th className="py-2 px-3 font-bold">بداية المسار</th>
                            <th className="py-2 px-3 font-bold">السبب</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E7E2F2] dark:divide-slate-700/70">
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
              <div className="w-16 h-16 rounded-2xl bg-[#22A06B]/15 text-[#22A06B] flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-9 h-9" />
              </div>
              <div className="space-y-2">
                <h3 className="text-xl font-black text-[#31037F] dark:text-white">
                  تم استيراد البيانات وتحديثها بنجاح
                </h3>
                <p className="text-base font-bold font-mono tabular-nums text-[#1E293B] dark:text-slate-200">
                  جديد {completedSummary.added} · محدّث {completedSummary.updated} · بلا تغيير {completedSummary.unchanged}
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
        <div className="flex items-center justify-between px-6 py-4 border-t border-[#D9D3E8] dark:border-slate-700 bg-[#FAF9FD] dark:bg-slate-900/70">
          {step === 'upload' && (
            <button
              type="button"
              onClick={handleClose}
              className="px-4 py-2 rounded-xl border border-[#D9D3E8] dark:border-slate-600 text-xs font-bold text-[#5B5670] dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 cursor-pointer"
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
                className="px-4 py-2 rounded-xl border border-[#D9D3E8] dark:border-slate-600 text-xs font-bold text-[#5B5670] dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 cursor-pointer"
              >
                رجوع
              </button>

              <button
                type="button"
                disabled={
                  isSaving ||
                  (upsertPreview.newSegments.length === 0 &&
                    upsertPreview.updatedItems.length === 0 &&
                    upsertPreview.unchangedSegments.length === 0)
                }
                onClick={() => void handleConfirm()}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-[#DB6420] hover:bg-[#c1561a] disabled:opacity-50 text-white text-xs font-bold transition-colors cursor-pointer"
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
                className="px-8 py-2.5 rounded-xl bg-[#DB6420] hover:bg-[#c1561a] text-white text-xs font-bold transition-colors cursor-pointer"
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
