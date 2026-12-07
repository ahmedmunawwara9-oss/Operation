import React, { useState, useRef, useMemo, useEffect } from 'react';
import {
  Upload,
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  X,
  FileText,
  Layers,
  ArrowRight,
  ArrowLeft,
  Check,
  Calendar,
  Download,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import {
  readExcelFile,
  extractSheetData,
  autoDetectColumnMapping,
  validateAndParseRows,
  classifyImportedTripStatus,
  applyImportedTripClassification,
  mergeTrips,
  downloadSampleExcelTemplate,
  MergeTripsMode,
  MergeTripsResult,
} from '../services/excelParser';
import { getTodayDateString } from '../services/dateTimeUtils';
import { ColumnMapping, ImportedRowPreview, Trip } from '../types';

interface ExcelImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirmImport: (
    trips: Trip[],
    mappingUsed: ColumnMapping,
    mode?: MergeTripsMode
  ) => MergeTripsResult | void;
  existingTrips?: Trip[];
  onLoadDemoData?: () => void;
  defaultOperationDate?: string;
}

export const ExcelImportModal: React.FC<ExcelImportModalProps> = ({
  isOpen,
  onClose,
  onConfirmImport,
  existingTrips = [],
  defaultOperationDate,
}) => {
  const [step, setStep] = useState<'upload' | 'mapping' | 'preview'>('upload');
  const [fileName, setFileName] = useState<string>('');
  const [workbook, setWorkbook] = useState<XLSX.WorkBook | null>(null);
  const [sheetNames, setSheetNames] = useState<string[]>([]);
  const [selectedSheet, setSelectedSheet] = useState<string>('');
  const [headers, setHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<Record<string, any>[]>([]);
  const [mapping, setMapping] = useState<ColumnMapping>({
    tripNumber: '',
    busId: '',
    driverName: '',
    origin: '',
    destination: '',
    departureTime: '',
    arrivalTime: '',
    tripDate: '',
    tripType: '',
    route: '',
    passengerCount: '',
    plateNumber: '',
    notes: '',
    actualDepartureTime: '',
    actualArrivalTime: '',
    actualStatus: '',
    delayMinutes: '',
  });
  const [previews, setPreviews] = useState<ImportedRowPreview[]>([]);
  const [previewNowMs, setPreviewNowMs] = useState<number>(() => Date.now());
  const [operationDate, setOperationDate] = useState<string>(
    () => defaultOperationDate || getTodayDateString()
  );
  const [afterMidnightNextDay, setAfterMidnightNextDay] = useState<boolean>(false);
  const [mergeMode, setMergeMode] = useState<MergeTripsMode>('skip');
  const [importSummary, setImportSummary] = useState<Pick<
    MergeTripsResult,
    'added' | 'skipped' | 'updated' | 'replacedCount' | 'duplicatesInFile'
  > | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen && step === 'upload' && defaultOperationDate) {
      setOperationDate(defaultOperationDate);
    }
  }, [isOpen, step, defaultOperationDate]);

  useEffect(() => {
    if (!isOpen || step !== 'preview') return;
    setPreviewNowMs(Date.now());
    const id = window.setInterval(() => {
      setPreviewNowMs(Date.now());
    }, 15000);
    return () => window.clearInterval(id);
  }, [isOpen, step]);

  const hasExistingTrips = existingTrips.length > 0;

  const previewValidTrips = useMemo(() => {
    return previews
      .filter((p) => !p.isExcluded && p.isValid && p.parsed)
      .map((p) => p.parsed as Trip);
  }, [previews]);

  const dryRunMerge = useMemo(() => {
    if (!hasExistingTrips || previewValidTrips.length === 0) return null;
    return mergeTrips(existingTrips, previewValidTrips, mergeMode);
  }, [hasExistingTrips, existingTrips, previewValidTrips, mergeMode]);

  if (!isOpen) return null;

  const handleClose = () => {
    setStep('upload');
    setFileName('');
    setWorkbook(null);
    setSheetNames([]);
    setSelectedSheet('');
    setHeaders([]);
    setRawRows([]);
    setPreviews([]);
    setMergeMode('skip');
    setImportSummary(null);
    setErrorMsg(null);
    onClose();
  };

  const handleFileUpload = async (file: File) => {
    try {
      setIsProcessing(true);
      setErrorMsg(null);
      setFileName(file.name);

      const info = await readExcelFile(file);
      setWorkbook(info.workbook);
      setSheetNames(info.sheetNames);

      const firstSheet = info.sheetNames[0] || '';
      setSelectedSheet(firstSheet);

      const { headers: extractedHeaders, rawRows: extractedRows } = extractSheetData(
        info.workbook,
        firstSheet
      );

      if (extractedHeaders.length === 0 || extractedRows.length === 0) {
        setErrorMsg('لم يتم العثور على بيانات صالحة في ورقة العمل المحددة.');
        setIsProcessing(false);
        return;
      }

      setHeaders(extractedHeaders);
      setRawRows(extractedRows);

      const detectedMapping = autoDetectColumnMapping(extractedHeaders);
      setMapping(detectedMapping);

      setStep('mapping');
    } catch (err: any) {
      console.error(err);
      setErrorMsg(`حدث خطأ أثناء قراءة الملف: ${err.message || 'تأكد من صيغة الملف'}`);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleSheetChange = (sheetName: string) => {
    if (!workbook) return;
    setSelectedSheet(sheetName);
    const { headers: extractedHeaders, rawRows: extractedRows } = extractSheetData(
      workbook,
      sheetName
    );
    setHeaders(extractedHeaders);
    setRawRows(extractedRows);
    const detected = autoDetectColumnMapping(extractedHeaders);
    setMapping(detected);
  };

  const handleProceedToPreview = () => {
    if (!mapping.departureTime) {
      setErrorMsg('يجب تعيين عمود الوقت (وقت الانطلاق) على الأقل للمتابعة.');
      return;
    }
    setErrorMsg(null);
    setPreviewNowMs(Date.now());

    const parsed = validateAndParseRows(
      rawRows,
      mapping,
      operationDate || defaultOperationDate || getTodayDateString(),
      afterMidnightNextDay
    );
    setPreviews(parsed);
    setStep('preview');
  };

  const handleUpdatePreviewDateSettings = (nextDate: string, nextAfterMidnight: boolean) => {
    setOperationDate(nextDate);
    setAfterMidnightNextDay(nextAfterMidnight);
    if (step === 'preview' && rawRows.length > 0) {
      setPreviewNowMs(Date.now());
      const reparsed = validateAndParseRows(
        rawRows,
        mapping,
        nextDate || defaultOperationDate || getTodayDateString(),
        nextAfterMidnight
      );
      setPreviews((prev) => {
        const excludedSet = new Set(prev.filter((r) => r.isExcluded).map((r) => r.rowIndex));
        return reparsed.map((r) => ({
          ...r,
          isExcluded: prev.length > 0 ? excludedSet.has(r.rowIndex) : r.isExcluded,
        }));
      });
    }
  };

  const handleToggleRowExclusion = (rowIndex: number) => {
    setPreviews((prev) =>
      prev.map((row) => (row.rowIndex === rowIndex ? { ...row, isExcluded: !row.isExcluded } : row))
    );
  };

  const handleFinalImport = () => {
    const confirmNowMs = Date.now();
    const validTrips = previews
      .filter((p) => !p.isExcluded && p.isValid && p.parsed)
      .map((p) => applyImportedTripClassification(p.parsed as Trip, confirmNowMs));

    if (validTrips.length === 0) {
      setErrorMsg('لا توجد سجلات صالحة للاستيراد بعد الاستبعاد.');
      return;
    }

    if (!hasExistingTrips) {
      onConfirmImport(validTrips, mapping, 'skip');
      handleClose();
      return;
    }

    const summary = onConfirmImport(validTrips, mapping, mergeMode);
    if (summary) {
      setImportSummary({
        added: summary.added,
        skipped: summary.skipped,
        updated: summary.updated,
        replacedCount: summary.replacedCount,
        duplicatesInFile: summary.duplicatesInFile,
      });
    } else {
      handleClose();
    }
  };

  const previewClassifications = new Map<
    number,
    ReturnType<typeof classifyImportedTripStatus>
  >();
  let autoCompletedCount = 0;
  let inProgressCount = 0;
  let upcomingCount = 0;

  for (const row of previews) {
    if (row.isValid && row.parsed) {
      const cls = classifyImportedTripStatus(row.parsed, previewNowMs);
      previewClassifications.set(row.rowIndex, cls);
      if (!row.isExcluded && row.parsed.actualStatus !== 'cancelled') {
        if (cls.computedStatus === 'auto_completed') autoCompletedCount++;
        else if (cls.computedStatus === 'in_progress') inProgressCount++;
        else upcomingCount++;
      }
    }
  }

  const validCount = previews.filter((p) => !p.isExcluded && p.isValid).length;
  const invalidCount = previews.filter((p) => !p.isValid).length;
  const missingDateCount = previews.filter((p) =>
    p.errors.some((e) => e.includes('التاريخ'))
  ).length;
  const emptyTypeCount = previews.filter((p) =>
    p.errors.some((e) => e.includes('نوع المقطع'))
  ).length;
  const dateWarningCount = previews.filter((p) =>
    p.warnings.includes('تعذّر قراءة تاريخ هذا الصف، تم استخدام تاريخ التشغيل')
  ).length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#2D0184]/45 dark:bg-slate-950/75 backdrop-blur-xs animate-fadeIn">
      <div className="w-full max-w-4xl bg-white dark:bg-[#131C31] border border-[#DDD6EE] dark:border-slate-700 rounded-2xl shadow-lg flex flex-col max-h-[90vh] overflow-hidden text-[#1F1840] dark:text-slate-200">
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-[#DDD6EE] dark:border-slate-700 bg-[#F6F3FB] dark:bg-slate-900/60">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#2D0184] flex items-center justify-center text-white shadow-sm">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-black text-[#2D0184] dark:text-white">
                استيراد جدول الرحلات من ملف Excel / CSV
              </h2>
              <p className="text-xs text-[#5B5670] dark:text-slate-300 font-medium">
                معالجة ذكية ومطابقة تلقائية لأسطول درة المنورة للنقليات
              </p>
            </div>
          </div>
          <button
            onClick={handleClose}
            className="p-2 rounded-xl text-[#5B5670] dark:text-slate-300 hover:text-[#2D0184] dark:hover:text-white hover:bg-[#F4F0FB] dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Steps */}
        <div className="flex items-center justify-center gap-6 py-3 bg-white dark:bg-[#131C31] border-b border-[#E8E3F3] dark:border-slate-700 text-xs font-bold">
          <div
            className={`flex items-center gap-1.5 ${
              step === 'upload' ? 'text-[#2D0184] dark:text-[#E4DCF5]' : 'text-[#1E9E63] dark:text-emerald-400'
            }`}
          >
            <span className="w-6 h-6 rounded-full bg-[#F6F3FB] dark:bg-slate-800 flex items-center justify-center font-mono text-xs border border-current">
              1
            </span>
            <span>اختيار الملف</span>
          </div>
          <span className="text-[#9B84D6] dark:text-slate-600">←</span>
          <div
            className={`flex items-center gap-1.5 ${
              step === 'mapping'
                ? 'text-[#2D0184] dark:text-[#E4DCF5]'
                : step === 'preview'
                ? 'text-[#1E9E63] dark:text-emerald-400'
                : 'text-[#5B5670] dark:text-slate-400'
            }`}
          >
            <span className="w-6 h-6 rounded-full bg-[#F6F3FB] dark:bg-slate-800 flex items-center justify-center font-mono text-xs border border-current">
              2
            </span>
            <span>مطابقة الأعمدة</span>
          </div>
          <span className="text-[#9B84D6] dark:text-slate-600">←</span>
          <div
            className={`flex items-center gap-1.5 ${
              step === 'preview' ? 'text-[#2D0184] dark:text-[#E4DCF5]' : 'text-[#5B5670] dark:text-slate-400'
            }`}
          >
            <span className="w-6 h-6 rounded-full bg-[#F6F3FB] dark:bg-slate-800 flex items-center justify-center font-mono text-xs border border-current">
              3
            </span>
            <span>المعاينة والاعتماد</span>
          </div>
        </div>

        {/* Errors */}
        {errorMsg && (
          <div className="mx-6 mt-4 p-3 rounded-xl bg-[#D92D20]/10 dark:bg-[#D92D20]/15 border border-[#D92D20]/35 flex items-center gap-2 text-xs font-semibold text-[#D92D20] dark:text-red-400">
            <AlertTriangle className="w-4 h-4 shrink-0 text-[#D92D20] dark:text-red-400" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Content */}
        <div className="p-6 overflow-y-auto flex-1">
          {importSummary ? (
            <div className="py-10 px-6 text-center space-y-4">
              <div className="w-16 h-16 rounded-2xl bg-[#1E9E63]/15 dark:bg-emerald-950/60 text-[#1E9E63] dark:text-emerald-400 flex items-center justify-center mx-auto border border-[#1E9E63]/30">
                <CheckCircle2 className="w-9 h-9" />
              </div>
              <h3 className="text-lg font-black text-[#2D0184] dark:text-white">
                تم استيراد ودمج جدول الرحلات بنجاح
              </h3>
              <p className="text-sm font-bold text-[#1E9E63] dark:text-emerald-400 bg-[#1E9E63]/10 dark:bg-emerald-950/40 border border-[#1E9E63]/30 rounded-2xl py-3 px-5 inline-block">
                تمت إضافة {importSummary.added} رحلة
                {importSummary.replacedCount > 0 ? `، واستبدال ${importSummary.replacedCount} سجل ضمن الفترة` : ''}
                {importSummary.skipped > 0 ? `، وتخطي ${importSummary.skipped} مكررة` : ''}
                {importSummary.updated > 0 ? `، وتحديث ${importSummary.updated}` : ''}
              </p>
              {importSummary.duplicatesInFile > 0 && (
                <p className="text-xs text-[#5B5670] dark:text-slate-300 font-semibold">
                  كما تم تجاهل {importSummary.duplicatesInFile} رحلة مكررة داخل نفس الملف والاحتفاظ بأول سجل لها.
                </p>
              )}
            </div>
          ) : (
            <>
          {step === 'upload' && (
            <div className="space-y-5">
              <div
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  if (e.dataTransfer.files && e.dataTransfer.files[0]) {
                    handleFileUpload(e.dataTransfer.files[0]);
                  }
                }}
                className="border-2 border-dashed border-[#2E76C1]/60 dark:border-slate-600 hover:border-[#2D0184] rounded-2xl p-10 text-center bg-[#F6F3FB] dark:bg-slate-800/60 hover:bg-[#F4F0FB] dark:hover:bg-slate-800 transition-all cursor-pointer group"
              >
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={(e) => {
                    if (e.target.files && e.target.files[0]) {
                      handleFileUpload(e.target.files[0]);
                    }
                  }}
                  accept=".xlsx,.xls,.csv"
                  className="hidden"
                />

                <div className="w-16 h-16 rounded-2xl bg-[#E4DCF5] dark:bg-slate-700/70 text-[#2D0184] dark:text-[#E4DCF5] flex items-center justify-center mx-auto mb-4 group-hover:scale-110 transition-transform">
                  <Upload className="w-8 h-8" />
                </div>

                <h3 className="text-base font-black text-[#2D0184] dark:text-white mb-1">
                  اسحب وأفلت ملف إكسل هنا أو انقر لتصفح الجهاز
                </h3>
                <p className="text-xs text-[#5B5670] dark:text-slate-300 mb-4 font-medium">
                  يدعم صيغ .xlsx و .xls و .csv مع كشف فوري لأسماء الأعمدة باللغة العربية والإنجليزية
                </p>

                <div className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white dark:bg-[#131C31] text-xs font-bold text-[#2D0184] dark:text-slate-100 border border-[#DDD6EE] dark:border-slate-700 shadow-sm">
                  <FileText className="w-4 h-4 text-[#FC6801]" />
                  <span>تحديد ملف جدول الرحلات</span>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-[#F4F0FB] dark:bg-slate-800/70 border border-[#DDD6EE] dark:border-slate-700 text-xs">
                <span className="font-bold text-[#2D0184] dark:text-slate-200">
                  تحتاج إلى ملف جاهز للتعبئة؟ يتضمن النموذج: التاريخ، نوع المقطع، رقم الرحلة، الوقت، الحافلة، السائق، المسار.
                </span>
                <button
                  type="button"
                  onClick={downloadSampleExcelTemplate}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#2D0184] hover:bg-[#5B33B8] text-white font-bold shrink-0 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>تحميل نموذج Excel</span>
                </button>
              </div>
            </div>
          )}

          {step === 'mapping' && (
            <div className="space-y-4">
              {sheetNames.length > 1 && (
                <div className="flex items-center gap-3 p-3.5 rounded-2xl bg-[#F6F3FB] dark:bg-slate-800/70 border border-[#DDD6EE] dark:border-slate-700">
                  <Layers className="w-4 h-4 text-[#2E76C1]" />
                  <span className="text-xs font-bold text-[#2D0184] dark:text-slate-100">ورقة العمل (Sheet):</span>
                  <select
                    value={selectedSheet}
                    onChange={(e) => handleSheetChange(e.target.value)}
                    className="bg-white dark:bg-[#131C31] text-xs font-bold text-[#1F1840] dark:text-slate-100 px-3 py-1.5 rounded-lg border border-[#DDD6EE] dark:border-slate-700 outline-none"
                  >
                    {sheetNames.map((sheet) => (
                      <option key={sheet} value={sheet}>
                        {sheet}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="flex items-center justify-between text-xs text-[#5B5670] dark:text-slate-300 font-semibold">
                <p>الملف: <strong className="text-[#2D0184] dark:text-white">{fileName}</strong> ({rawRows.length} صف)</p>
                <p>تأكد من مطابقة حقول الرحلات الأساسية</p>
              </div>

              {/* Operation Date & 00:00-24:00 Day Rule */}
              <div className="p-3.5 rounded-2xl bg-[#F6F3FB] dark:bg-slate-800/70 border border-[#DDD6EE] dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <Calendar className="w-4 h-4 text-[#2E76C1] shrink-0" />
                  <label htmlFor="excel-operation-date" className="text-xs font-bold text-[#2D0184] dark:text-slate-100 whitespace-nowrap">
                    تاريخ التشغيل:
                  </label>
                  <input
                    id="excel-operation-date"
                    type="date"
                    value={operationDate}
                    onChange={(e) => setOperationDate(e.target.value)}
                    className="bg-white dark:bg-[#131C31] text-xs font-bold font-mono text-[#1F1840] dark:text-slate-100 px-3 py-1.5 rounded-xl border border-[#DDD6EE] dark:border-slate-700 outline-none focus:border-[#2E76C1]"
                  />
                  <span className="text-xs font-semibold text-[#2E76C1] dark:text-[#9B84D6]">
                    (اليوم: 12:00 ص – 00:00 ليلاً)
                  </span>
                </div>

                <label className="flex items-center gap-2 text-xs font-semibold text-[#5B5670] dark:text-slate-200 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={afterMidnightNextDay}
                    onChange={(e) => setAfterMidnightNextDay(e.target.checked)}
                    className="rounded accent-[#2D0184] cursor-pointer"
                  />
                  <span>ترحيل رحلات ما قبل 06:00 ص لليوم التالي</span>
                </label>
              </div>

              {/* Mapping Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {[
                  { key: 'tripDate', label: 'التاريخ (التاريخ)', required: false },
                  { key: 'tripType', label: 'نوع المقطع (مثل: مزارات المدينة)', required: false },
                  { key: 'tripNumber', label: 'رقم الرحلة', required: false },
                  { key: 'departureTime', label: 'الوقت / وقت الانطلاق *', required: true },
                  { key: 'busId', label: 'الحافلة', required: false },
                  { key: 'driverName', label: 'السائق', required: false },
                  { key: 'route', label: 'المسار / الخط', required: false },
                  { key: 'arrivalTime', label: 'وقت الوصول (اختياري)', required: false },
                  { key: 'origin', label: 'نقطة الانطلاق', required: false },
                  { key: 'destination', label: 'الوجهة', required: false },
                  { key: 'actualArrivalTime', label: 'وقت الوصول الفعلي (أولوية على المجدول)', required: false },
                  { key: 'actualDepartureTime', label: 'وقت الانطلاق الفعلي', required: false },
                  { key: 'passengerCount', label: 'عدد الركاب', required: false },
                  { key: 'plateNumber', label: 'رقم اللوحة', required: false },
                  { key: 'notes', label: 'ملاحظات', required: false },
                ].map((field) => (
                  <div
                    key={field.key}
                    className="p-3.5 rounded-2xl bg-[#F6F3FB] dark:bg-slate-800/70 border border-[#DDD6EE] dark:border-slate-700 flex items-center justify-between gap-3"
                  >
                    <div>
                      <span className="text-xs font-bold text-[#2D0184] dark:text-slate-100 block">{field.label}</span>
                      <span className="text-xs text-[#5B5670] dark:text-slate-400">
                        {field.required ? 'حقل رئيسي' : 'حقل اختياري'}
                      </span>
                    </div>

                    <select
                      value={mapping[field.key as keyof ColumnMapping] || ''}
                      onChange={(e) =>
                        setMapping({ ...mapping, [field.key]: e.target.value })
                      }
                      className={`text-xs text-[#1F1840] dark:text-slate-100 font-semibold px-2.5 py-1.5 rounded-xl border outline-none bg-white dark:bg-[#131C31] max-w-[180px] ${
                        field.required && !mapping[field.key as keyof ColumnMapping]
                          ? 'border-[#E5A100]'
                          : 'border-[#DDD6EE] dark:border-slate-700'
                      }`}
                    >
                      <option value="">-- غير محدد --</option>
                      {headers.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            </div>
          )}

          {step === 'preview' && (
            <div className="space-y-4">
              {/* Operation Date & 00:00-24:00 Controls in Preview */}
              <div className="p-3.5 rounded-2xl bg-[#F6F3FB] dark:bg-slate-800/70 border border-[#DDD6EE] dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <Calendar className="w-4 h-4 text-[#2E76C1] shrink-0" />
                  <label htmlFor="excel-preview-operation-date" className="text-xs font-bold text-[#2D0184] dark:text-slate-100 whitespace-nowrap">
                    تاريخ التشغيل:
                  </label>
                  <input
                    id="excel-preview-operation-date"
                    type="date"
                    value={operationDate}
                    onChange={(e) => handleUpdatePreviewDateSettings(e.target.value, afterMidnightNextDay)}
                    className="bg-white dark:bg-[#131C31] text-xs font-bold font-mono text-[#1F1840] dark:text-slate-100 px-3 py-1.5 rounded-xl border border-[#DDD6EE] dark:border-slate-700 outline-none focus:border-[#2E76C1]"
                  />
                  <span className="text-xs font-semibold text-[#2E76C1] dark:text-[#9B84D6]">
                    (اليوم: 12:00 ص – 00:00 ليلاً)
                  </span>
                </div>

                <label className="flex items-center gap-2 text-xs font-semibold text-[#5B5670] dark:text-slate-200 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={afterMidnightNextDay}
                    onChange={(e) => handleUpdatePreviewDateSettings(operationDate, e.target.checked)}
                    className="rounded accent-[#2D0184] cursor-pointer"
                  />
                  <span>ترحيل رحلات ما قبل 06:00 ص لليوم التالي</span>
                </label>
              </div>

              {/* Pre-import Status Summary Breakdown */}
              <div className="p-3.5 rounded-2xl bg-[#F6F3FB] dark:bg-slate-800/70 border border-[#DDD6EE] dark:border-slate-700 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="flex items-center gap-1.5 text-[#2D0184] dark:text-white font-black">
                      <CheckCircle2 className="w-4 h-4 text-[#1E9E63]" />
                      <span>معاينة حالات الرحلات عند الاستيراد ({validCount} صالحة)</span>
                    </div>
                    {dateWarningCount > 0 && (
                      <div className="flex items-center gap-1 text-[#855C00] dark:text-amber-400 font-bold">
                        <AlertTriangle className="w-3.5 h-3.5 text-[#E5A100]" />
                        <span>{dateWarningCount} صف بتحذير تاريخ</span>
                      </div>
                    )}
                  </div>
                  <p className="text-xs text-[#5B5670] dark:text-slate-300">
                    يمكنك استبعاد أي صف بإلغاء التحديد أمامه
                  </p>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div
                    className="p-2.5 rounded-xl bg-[#1E9E63]/10 dark:bg-emerald-950/40 border border-[#1E9E63]/30 flex items-center justify-between gap-2"
                    title="حُسبت من الجدول المستورد"
                  >
                    <span className="font-bold text-[#1E9E63] dark:text-emerald-300">منجزة تلقائياً</span>
                    <span className="font-mono font-black text-base text-[#1E9E63] dark:text-emerald-300">
                      {autoCompletedCount}
                    </span>
                  </div>

                  <div className="p-2.5 rounded-xl bg-[#2E76C1]/10 dark:bg-blue-950/40 border border-[#2E76C1]/30 flex items-center justify-between gap-2">
                    <span className="font-bold text-[#2E76C1] dark:text-blue-300">على الطريق</span>
                    <span className="font-mono font-black text-base text-[#2E76C1] dark:text-blue-300">
                      {inProgressCount}
                    </span>
                  </div>

                  <div className="p-2.5 rounded-xl bg-white dark:bg-[#131C31] border border-[#DDD6EE] dark:border-slate-600 flex items-center justify-between gap-2">
                    <span className="font-bold text-[#2D0184] dark:text-[#E4DCF5]">قادمة</span>
                    <span className="font-mono font-black text-base text-[#2D0184] dark:text-white">
                      {upcomingCount}
                    </span>
                  </div>

                  <div
                    className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 ${
                      invalidCount > 0
                        ? 'bg-[#D92D20]/10 dark:bg-red-950/40 border-[#D92D20]/35'
                        : 'bg-white dark:bg-[#131C31] border-[#DDD6EE] dark:border-slate-700'
                    }`}
                  >
                    <span
                      className={`font-bold ${
                        invalidCount > 0
                          ? 'text-[#D92D20] dark:text-red-300'
                          : 'text-[#5B5670] dark:text-slate-300'
                      }`}
                    >
                      صفوف بها أخطاء
                    </span>
                    <span
                      className={`font-mono font-black text-base ${
                        invalidCount > 0
                          ? 'text-[#D92D20] dark:text-red-300'
                          : 'text-[#5B5670] dark:text-slate-300'
                      }`}
                    >
                      {invalidCount}
                    </span>
                  </div>
                </div>
                {invalidCount > 0 && (
                  <div className="p-2.5 rounded-xl bg-[#D92D20]/10 dark:bg-red-950/50 border border-[#D92D20]/35 flex flex-wrap items-center gap-3 text-xs font-bold text-[#D92D20] dark:text-red-300">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>
                      يوجد {invalidCount} صف يحتوي على أخطاء وسيتم استبعاده تلقائياً:
                      {missingDateCount > 0 ? ` (${missingDateCount} تاريخ مفقود/غير صالح)` : ''}
                      {emptyTypeCount > 0 ? ` (${emptyTypeCount} نوع مقطع فارغ)` : ''}
                    </span>
                  </div>
                )}
              </div>

              {/* Merge Summary & Mode Options (shown only when existing trips exist) */}
              {hasExistingTrips && dryRunMerge && (
                <div className="p-3.5 rounded-2xl bg-[#F6F3FB] dark:bg-slate-800/70 border border-[#DDD6EE] dark:border-slate-700 space-y-2.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-bold text-[#2D0184] dark:text-[#E4DCF5]">
                      {mergeMode === 'replace_period'
                        ? `سيتم استبدال ${dryRunMerge.replacedCount} رحلة ضمن نطاق التواريخ المستورد وإضافة ${dryRunMerge.added} رحلة`
                        : `سيتم إضافة ${dryRunMerge.added} رحلة جديدة، و${dryRunMerge.skipped + dryRunMerge.updated} رحلة مكررة موجودة مسبقاً`}
                    </p>
                    {dryRunMerge.duplicatesInFile > 0 && (
                      <span className="text-xs font-semibold text-[#855C00] dark:text-amber-400">
                        ({dryRunMerge.duplicatesInFile} مكررة داخل الملف)
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-4 pt-1">
                    <label className="flex items-center gap-2 font-semibold text-[#5B5670] dark:text-slate-200 cursor-pointer">
                      <input
                        type="radio"
                        name="excel-merge-mode"
                        value="skip"
                        checked={mergeMode === 'skip'}
                        onChange={() => setMergeMode('skip')}
                        className="accent-[#2D0184] cursor-pointer"
                      />
                      <span>إضافة إلى الموجود (دون تكرار)</span>
                    </label>

                    <label className="flex items-center gap-2 font-semibold text-[#5B5670] dark:text-slate-200 cursor-pointer">
                      <input
                        type="radio"
                        name="excel-merge-mode"
                        value="update"
                        checked={mergeMode === 'update'}
                        onChange={() => setMergeMode('update')}
                        className="accent-[#2D0184] cursor-pointer"
                      />
                      <span>إضافة وتحديث المكرر</span>
                    </label>

                    <label className="flex items-center gap-2 font-semibold text-[#5B5670] dark:text-slate-200 cursor-pointer">
                      <input
                        type="radio"
                        name="excel-merge-mode"
                        value="replace_period"
                        checked={mergeMode === 'replace_period'}
                        onChange={() => setMergeMode('replace_period')}
                        className="accent-[#2D0184] cursor-pointer"
                      />
                      <span>استبدال الفترة المستوردة</span>
                    </label>
                  </div>
                </div>
              )}

              <div className="border border-[#DDD6EE] dark:border-slate-700 rounded-2xl overflow-x-auto max-h-[360px]">
                <table className="w-full text-right text-xs">
                  <thead className="bg-[#F4F0FB] dark:bg-slate-800 sticky top-0 z-10 text-[#2D0184] dark:text-slate-100 font-bold border-b border-[#DDD6EE] dark:border-slate-700">
                    <tr>
                      <th className="py-2.5 px-3 text-center">تضمين</th>
                      <th className="py-2.5 px-3">رقم الصف</th>
                      <th className="py-2.5 px-3">نوع المقطع</th>
                      <th className="py-2.5 px-3">رقم الرحلة</th>
                      <th className="py-2.5 px-3">الحافلة</th>
                      <th className="py-2.5 px-3">السائق</th>
                      <th className="py-2.5 px-3">المحطات / المسار</th>
                      <th className="py-2.5 px-3 text-center">التاريخ</th>
                      <th className="py-2.5 px-3 text-center">المواعيد</th>
                      <th className="py-2.5 px-3">الحالة / التحقق</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8E3F3] dark:divide-slate-700/70">
                    {previews.map((row) => {
                      const dateWarning = row.warnings.find((w) =>
                        w.includes('تعذّر قراءة تاريخ هذا الصف')
                      );
                      const rowCls = previewClassifications.get(row.rowIndex);
                      return (
                        <tr
                          key={row.rowIndex}
                          className={`transition-colors ${
                            row.isExcluded
                              ? 'opacity-40 bg-slate-50 dark:bg-slate-800/40'
                              : !row.isValid
                              ? 'bg-[#D92D20]/[0.06] dark:bg-[#D92D20]/15'
                              : dateWarning
                              ? 'bg-[#E5A100]/[0.07] dark:bg-[#E5A100]/10'
                              : 'hover:bg-[#F6F3FB] dark:hover:bg-slate-800/60'
                          }`}
                        >
                          <td className="py-2 px-3 text-center">
                            <input
                              type="checkbox"
                              checked={!row.isExcluded}
                              onChange={() => handleToggleRowExclusion(row.rowIndex)}
                              className="rounded accent-[#2D0184] cursor-pointer"
                            />
                          </td>
                          <td className="py-2 px-3 font-mono text-[#5B5670] dark:text-slate-400">{row.rowIndex}</td>
                          <td className="py-2 px-3 font-bold text-[#2D0184] dark:text-[#E4DCF5] whitespace-nowrap">
                            {row.parsed?.tripType || '-'}
                          </td>
                          <td className="py-2 px-3 font-mono font-bold text-[#1F1840] dark:text-slate-100">
                            {row.parsed?.tripNumber || '-'}
                          </td>
                          <td className="py-2 px-3 font-mono text-[#2E76C1] font-bold">
                            {row.parsed?.busId || '-'}
                          </td>
                          <td className="py-2 px-3 text-[#1F1840] dark:text-slate-200 font-medium">
                            {row.parsed?.driverName || '-'}
                          </td>
                          <td className="py-2 px-3 text-[#5B5670] dark:text-slate-300">
                            {row.parsed?.route || `${row.parsed?.origin || '-'} ← ${row.parsed?.destination || '-'}`}
                          </td>
                          <td className="py-2 px-3 text-center font-mono font-bold text-[#2D0184] dark:text-[#E4DCF5] whitespace-nowrap">
                            {row.parsed?.tripDate || '-'}
                          </td>
                          <td className="py-2 px-3 text-center font-mono font-semibold text-[#1F1840] dark:text-slate-100 whitespace-nowrap">
                            <div>{row.parsed?.departureTime} - {row.parsed?.arrivalTime}</div>
                            {row.parsed?.actualArrivalTime && (
                              <div className="text-[11px] text-[#1E9E63] dark:text-emerald-400">
                                وصول فعلي: {row.parsed.actualArrivalTime}
                              </div>
                            )}
                          </td>
                          <td className="py-2 px-3">
                            {!row.isValid ? (
                              <span
                                className="text-xs text-[#D92D20] dark:text-red-400 font-bold flex items-center gap-1 truncate max-w-[180px]"
                                title={row.errors.join('، ')}
                              >
                                <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-[#D92D20] dark:text-red-400" />
                                {row.errors[0]}
                              </span>
                            ) : (
                              <div className="flex flex-wrap items-center gap-1.5">
                                {rowCls?.computedStatus === 'auto_completed' ? (
                                  <span
                                    title="حُسبت من الجدول المستورد"
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold bg-[#1E9E63]/10 text-[#1E9E63] dark:text-emerald-300 border border-[#1E9E63]/30 cursor-help"
                                  >
                                    <CheckCircle2 className="w-3 h-3 shrink-0" />
                                    <span>منجزة تلقائياً</span>
                                  </span>
                                ) : rowCls?.computedStatus === 'in_progress' ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold bg-[#2E76C1]/10 text-[#2E76C1] dark:text-blue-300 border border-[#2E76C1]/30">
                                    <span>على الطريق</span>
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold bg-[#F4F0FB] dark:bg-slate-800 text-[#2D0184] dark:text-[#E4DCF5] border border-[#DDD6EE] dark:border-slate-600">
                                    <span>قادمة</span>
                                  </span>
                                )}
                                {dateWarning && (
                                  <span
                                    className="text-xs text-[#855C00] dark:text-amber-400 font-bold inline-flex items-center gap-1"
                                    title={row.warnings.join('، ')}
                                  >
                                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-[#E5A100]" />
                                  </span>
                                )}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between p-4 border-t border-[#DDD6EE] dark:border-slate-700 bg-[#F6F3FB] dark:bg-slate-900/60">
          {importSummary ? (
            <button
              onClick={handleClose}
              className="mr-auto flex items-center gap-1.5 px-6 py-2.5 rounded-xl text-[17px] font-bold bg-[#E85D04] hover:bg-[#D45500] text-white transition-all shadow-sm cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>إغلاق</span>
            </button>
          ) : (
            <>
              {step === 'upload' ? (
                <button
                  onClick={handleClose}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-[#5B5670] dark:text-slate-300 hover:text-[#2D0184] dark:hover:text-white cursor-pointer"
                >
                  إلغاء
                </button>
              ) : (
                <button
                  onClick={() => setStep(step === 'preview' ? 'mapping' : 'upload')}
                  className="flex items-center gap-1 px-4 py-2 rounded-xl text-xs font-bold text-[#2D0184] dark:text-[#E4DCF5] hover:underline cursor-pointer"
                >
                  <ArrowRight className="w-3.5 h-3.5" />
                  <span>الخطوة السابقة</span>
                </button>
              )}

              {step === 'mapping' && (
                <button
                  onClick={handleProceedToPreview}
                  className="flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-[17px] font-bold bg-[#E85D04] hover:bg-[#D45500] text-white transition-all shadow-sm cursor-pointer"
                >
                  <span>معاينة البيانات ({rawRows.length} صف)</span>
                  <ArrowLeft className="w-4 h-4" />
                </button>
              )}

              {step === 'preview' && (
                <button
                  onClick={handleFinalImport}
                  disabled={validCount === 0}
                  className="flex items-center gap-1.5 px-6 py-2.5 rounded-xl text-[17px] font-bold bg-[#E85D04] hover:bg-[#D45500] text-white transition-all shadow-sm disabled:opacity-40 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>تأكيد الاستيراد ({validCount} رحلة)</span>
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
