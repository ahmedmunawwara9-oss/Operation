import * as XLSX from 'xlsx';
import {
  ClassificationRule,
  RouteSegment,
  SegmentStatus,
} from '../types';
import {
  cleanSegmentTitle,
  classifySegmentTitle,
  normalizeRouteSegmentId,
} from './routeClassifier';
import { STATISTICS_CONFIG } from '../config/statisticsConfig';
import { getOperationalDateString, normalizeToWesternDigits } from './dateTimeUtils';

export const MISSING_FROM_LATEST_FILE_REASON = 'غير موجود في آخر ملف';

export function isRouteSegmentSoftDeleted(seg: RouteSegment): boolean {
  return seg.deleted === true || seg.missingFromLatestImport === true;
}

export interface RouteExcelColumns {
  routeCode: string;      // المسار
  title: string;          // العنوان
  tripName: string;       // الرحلة
  clientName: string;     // العميل
  nationality: string;    // الجنسية
  clientCode: string;     // كود العميل
  fromLocation: string;   // من
  toLocation: string;     // إلى
  routeStart: string;     // بداية المسار
  busNumber: string;      // رقم الحافلة
  status: string;         // الحالة
}

export interface RouteColumnMapping {
  routeCode: string;
  title?: string;
  tripName?: string;
  clientName?: string;
  nationality?: string;
  clientCode?: string;
  fromLocation?: string;
  toLocation?: string;
  routeStart: string;
  busNumber?: string;
  status?: string;
}

export interface ParsedRouteErrorRow {
  rowNumber: number;
  routeCode: string;
  rawTitle: string;
  routeStartRaw: string;
  reason: string;
}

export interface SegmentFieldDiff {
  field: string;
  label: string;
  before: string;
  after: string;
}

export interface UpsertUpdatedItem {
  segment: RouteSegment;
  previous: RouteSegment;
  changes: SegmentFieldDiff[];
}

export interface UpsertPreviewResult {
  newSegments: RouteSegment[];
  updatedItems: UpsertUpdatedItem[];
  unchangedSegments: RouteSegment[];
  errorRows: ParsedRouteErrorRow[];
  unknownColumns: string[];
  newlyDiscoveredColumns: string[];
  missingFutureCandidates: RouteSegment[];
  missingFutureToSoftDelete: RouteSegment[];
  noDateCount: number;
  inFileDuplicatesRemoved: number;
  totalProcessedRows: number;
}

export interface ParsedRouteWorkbook {
  fileName: string;
  headers: string[];
  rawRows: Record<string, unknown>[];
  mapping: RouteColumnMapping;
  missingRequiredHeaders: string[];
}

const COMPACT_HEADER_SYNONYMS: Record<keyof RouteColumnMapping, string[]> = {
  routeCode: ['المسار', 'كودالمسار', 'رقمالمسار', 'routecode'],
  title: ['العنوان', 'عنوانالمسار', 'نوعالمقطع', 'المقطع', 'title'],
  tripName: ['الرحلة', 'رقمالرحلة', 'trip', 'tripname'],
  clientName: ['العميل', 'اسمالعميل', 'الشركة', 'الوكيل', 'client'],
  nationality: ['الجنسية', 'جنسية', 'nationality'],
  clientCode: ['كودالعميل', 'رمزالعميل', 'clientcode'],
  fromLocation: ['من', 'نقطةالانطلاق', 'المغادرةمن', 'from'],
  toLocation: ['إلى', 'الى', 'الوجهة', 'to'],
  routeStart: ['بدايةالمسار', 'تاريخالمسار', 'تاريخوبدايةالمسار', 'موعدالانطلاق', 'routestart'],
  busNumber: ['رقمالاسطول', 'رقمالأسطول', 'رقمالسيارة', 'رقمالحافلة', 'الحافلة', 'bus'],
  status: ['الحالة', 'حالةالمسار', 'status'],
};

function normalizeWhitespaceAndMarks(val: unknown): string {
  if (val === undefined || val === null) return '';
  return String(val)
    .normalize('NFC')
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060\uFEFF]/g, '')
    .replace(/\u00A0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function compactHeader(text: string): string {
  return normalizeToWesternDigits(normalizeWhitespaceAndMarks(text))
    .replace(/\s+/g, '')
    .replace(/[إأآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .toLowerCase()
    .trim();
}

export function getUnknownRouteColumns(
  headers: string[],
  mapping: RouteColumnMapping
): string[] {
  const mappedHeaders = new Set(
    Object.values(mapping)
      .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
      .map((v) => v.trim())
  );
  const seen = new Set<string>();
  const unknown: string[] = [];
  for (const h of headers) {
    const trimmed = h.trim();
    if (!trimmed || mappedHeaders.has(trimmed) || seen.has(trimmed)) continue;
    seen.add(trimmed);
    unknown.push(trimmed);
  }
  return unknown;
}

export function autoDetectRouteColumns(headers: string[]): {
  mapping: RouteColumnMapping;
  missingRequiredHeaders: string[];
} {
  const mapping: Partial<RouteColumnMapping> = {};
  const compactPairs = headers.map((h) => ({ raw: h, compact: compactHeader(h) }));

  (Object.keys(COMPACT_HEADER_SYNONYMS) as (keyof RouteColumnMapping)[]).forEach((field) => {
    const synonyms = COMPACT_HEADER_SYNONYMS[field].map(compactHeader);
    // Exact compact match first
    const exactMatch = compactPairs.find((p) => synonyms.includes(p.compact));
    if (exactMatch) {
      mapping[field] = exactMatch.raw;
    }
  });

  const missingRequiredHeaders: string[] = [];
  if (!mapping.routeCode) missingRequiredHeaders.push('المسار');
  if (!mapping.routeStart) missingRequiredHeaders.push('بداية المسار');

  return {
    mapping: {
      routeCode: mapping.routeCode || '',
      title: mapping.title,
      tripName: mapping.tripName,
      clientName: mapping.clientName,
      nationality: mapping.nationality,
      clientCode: mapping.clientCode,
      fromLocation: mapping.fromLocation,
      toLocation: mapping.toLocation,
      routeStart: mapping.routeStart || '',
      busNumber: mapping.busNumber,
      status: mapping.status,
    },
    missingRequiredHeaders,
  };
}

export async function readRouteExcelFile(file: File): Promise<ParsedRouteWorkbook> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array', cellDates: false });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    throw new Error('الملف فارغ ولا يحتوي على أي ورقة عمل.');
  }
  const sheet = workbook.Sheets[firstSheetName];
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });
  if (!matrix || matrix.length === 0) {
    throw new Error('الملف لا يحتوي على صفوف بيانات.');
  }

  // Find header row (prefer first row containing المسار or >= 2 non-empty cells)
  let headerRowIdx = 0;
  for (let i = 0; i < Math.min(10, matrix.length); i++) {
    const row = Array.isArray(matrix[i]) ? matrix[i] : [];
    const compacted = row.map((c) => compactHeader(String(c ?? '')));
    if (compacted.includes('المسار') || compacted.includes('بدايةالمسار')) {
      headerRowIdx = i;
      break;
    }
    const nonEmptyCount = compacted.filter(Boolean).length;
    if (nonEmptyCount >= 3 && headerRowIdx === 0) {
      headerRowIdx = i;
    }
  }

  const rawHeaders = (matrix[headerRowIdx] as unknown[]).map((c) =>
    normalizeWhitespaceAndMarks(c)
  );
  const headers: string[] = [];
  const seenHeaderSet = new Set<string>();
  for (const h of rawHeaders) {
    if (h.length > 0 && !seenHeaderSet.has(h)) {
      seenHeaderSet.add(h);
      headers.push(h);
    }
  }
  const rawRows: Record<string, unknown>[] = [];

  for (let r = headerRowIdx + 1; r < matrix.length; r++) {
    const rowArr = Array.isArray(matrix[r]) ? matrix[r] : [];
    const rowObj: Record<string, unknown> = {};
    let hasValue = false;
    rawHeaders.forEach((headerName, colIdx) => {
      if (!headerName) return;
      const cell = rowArr[colIdx];
      if (cell !== undefined && cell !== null && normalizeWhitespaceAndMarks(cell) !== '') {
        hasValue = true;
      }
      if (!(headerName in rowObj) || rowObj[headerName] === '') {
        rowObj[headerName] = cell ?? '';
      }
    });
    if (hasValue) {
      rawRows.push(rowObj);
    }
  }

  const { mapping, missingRequiredHeaders } = autoDetectRouteColumns(headers);

  return {
    fileName: file.name,
    headers,
    rawRows,
    mapping,
    missingRequiredHeaders,
  };
}

function formatSaudiPartsFromUtcEpoch(utcMs: number): { date: string; time: string } {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: STATISTICS_CONFIG.SAUDI_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = formatter.formatToParts(new Date(utcMs));
  const get = (type: string) => parts.find((p) => p.type === type)?.value || '';
  const y = get('year');
  const m = get('month');
  const d = get('day');
  let hh = get('hour');
  if (hh === '24') hh = '00';
  const mm = get('minute');
  return {
    date: `${y}-${m}-${d}`,
    time: `${hh}:${mm}`,
  };
}

function isValidCalendarDate(y: number, m: number, d: number): boolean {
  if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const check = new Date(Date.UTC(y, m - 1, d));
  return (
    check.getUTCFullYear() === y &&
    check.getUTCMonth() === m - 1 &&
    check.getUTCDate() === d
  );
}

/**
 * Parses "بداية المسار" into Saudi UTC+3 date (YYYY-MM-DD) & time (HH:mm).
 * Empty -> { isEmpty: true, date: '', time: '', raw: '' }.
 * Invalid -> { isEmpty: false, isValid: false }.
 */
export function parseRouteStartDateTime(rawValue: unknown): {
  isEmpty: boolean;
  isValid: boolean;
  date: string;
  time: string;
  raw: string;
} {
  if (rawValue === undefined || rawValue === null) {
    return { isEmpty: true, isValid: true, date: '', time: '', raw: '' };
  }

  if (typeof rawValue === 'number' && Number.isFinite(rawValue)) {
    // Excel serial date (days since 1899-12-30; values in spreadsheets represent wall-clock Saudi time)
    if (rawValue <= 0 || rawValue > 100000) {
      return {
        isEmpty: false,
        isValid: false,
        date: '',
        time: '',
        raw: String(rawValue),
      };
    }
    let wholeDays = Math.floor(rawValue);
    const fracDay = rawValue - wholeDays;
    const hasTimeFraction = fracDay >= 1e-6;
    const totalMinutes = hasTimeFraction ? Math.round(fracDay * 1440) : 0;
    if (totalMinutes >= 1440) {
      wholeDays += Math.floor(totalMinutes / 1440);
    }
    const minsOfDay = totalMinutes % 1440;
    const hh = Math.floor(minsOfDay / 60) % 24;
    const mm = minsOfDay % 60;
    const excelEpochUtc = Date.UTC(1899, 11, 30);
    const targetUtc = new Date(excelEpochUtc + wholeDays * 86400000);
    const y = targetUtc.getUTCFullYear();
    const m = String(targetUtc.getUTCMonth() + 1).padStart(2, '0');
    const d = String(targetUtc.getUTCDate()).padStart(2, '0');
    const dateStr = `${y}-${m}-${d}`;
    const timeStr = hasTimeFraction
      ? `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
      : '';
    return {
      isEmpty: false,
      isValid: true,
      date: dateStr,
      time: timeStr,
      raw: timeStr ? `${dateStr} ${timeStr}` : dateStr,
    };
  }

  if (rawValue instanceof Date) {
    if (Number.isNaN(rawValue.getTime())) {
      return { isEmpty: false, isValid: false, date: '', time: '', raw: '' };
    }
    const saudi = formatSaudiPartsFromUtcEpoch(rawValue.getTime());
    return {
      isEmpty: false,
      isValid: true,
      date: saudi.date,
      time: saudi.time,
      raw: `${saudi.date} ${saudi.time}`,
    };
  }

  const trimmed = normalizeToWesternDigits(normalizeWhitespaceAndMarks(rawValue));
  if (!trimmed) {
    return { isEmpty: true, isValid: true, date: '', time: '', raw: '' };
  }

  // Numeric string Excel serial
  if (/^\d{5}(\.\d+)?$/.test(trimmed)) {
    return parseRouteStartDateTime(Number(trimmed));
  }

  // ISO with explicit timezone (Z or +HH:MM / -HH:MM) -> convert cleanly to Asia/Riyadh (UTC+3)
  if (/^\d{4}-\d{2}-\d{2}[T\s]\d{2}:\d{2}(:\d{2})?(\.\d+)?(Z|[+-]\d{2}:?\d{2})$/i.test(trimmed)) {
    const parsedMs = Date.parse(trimmed);
    if (!Number.isNaN(parsedMs)) {
      const saudi = formatSaudiPartsFromUtcEpoch(parsedMs);
      return {
        isEmpty: false,
        isValid: true,
        date: saudi.date,
        time: saudi.time,
        raw: trimmed.slice(0, 64),
      };
    }
  }

  // Standard YYYY-MM-DD or YYYY/MM/DD with optional HH:mm(:ss.sss) (and AM/PM / ص / م / صباحاً / مساءً)
  const ymdMatch = trimmed.match(
    /^(\d{4})\s*[\/\-\.]\s*(\d{1,2})\s*[\/\-\.]\s*(\d{1,2})(?:[T\s]+(\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?\s*(AM|PM|am|pm|صباحاً|صباحا|مساءً|مساءا|ص|م)?)?$/
  );
  if (ymdMatch) {
    const y = Number(ymdMatch[1]);
    const m = Number(ymdMatch[2]);
    const d = Number(ymdMatch[3]);
    if (!isValidCalendarDate(y, m, d)) {
      return { isEmpty: false, isValid: false, date: '', time: '', raw: trimmed };
    }
    let hh = ymdMatch[4] !== undefined ? Number(ymdMatch[4]) : 0;
    const mm = ymdMatch[5] !== undefined ? Number(ymdMatch[5]) : 0;
    const meridiem = (ymdMatch[7] || '').toLowerCase();
    if (mm > 59 || hh > 23) {
      return { isEmpty: false, isValid: false, date: '', time: '', raw: trimmed };
    }
    if ((meridiem === 'pm' || meridiem === 'م' || meridiem === 'مساءً' || meridiem === 'مساءا') && hh < 12) hh += 12;
    if ((meridiem === 'am' || meridiem === 'ص' || meridiem === 'صباحاً' || meridiem === 'صباحا') && hh === 12) hh = 0;

    return {
      isEmpty: false,
      isValid: true,
      date: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
      time: ymdMatch[4] !== undefined ? `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}` : '',
      raw: trimmed.slice(0, 64),
    };
  }

  // DD/MM/YYYY or DD-MM-YYYY with optional time
  const dmyMatch = trimmed.match(
    /^(\d{1,2})\s*[\/\-\.]\s*(\d{1,2})\s*[\/\-\.]\s*(\d{4})(?:[T\s]+(\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?\s*(AM|PM|am|pm|صباحاً|صباحا|مساءً|مساءا|ص|م)?)?$/
  );
  if (dmyMatch) {
    const p1 = Number(dmyMatch[1]);
    const p2 = Number(dmyMatch[2]);
    const y = Number(dmyMatch[3]);
    // Standard in Saudi/Odoo exports is DD/MM/YYYY unless middle > 12 (MM/DD/YYYY)
    let d = p1;
    let m = p2;
    if (p2 > 12 && p1 <= 12) {
      m = p1;
      d = p2;
    }
    if (!isValidCalendarDate(y, m, d)) {
      return { isEmpty: false, isValid: false, date: '', time: '', raw: trimmed };
    }
    let hh = dmyMatch[4] !== undefined ? Number(dmyMatch[4]) : 0;
    const mm = dmyMatch[5] !== undefined ? Number(dmyMatch[5]) : 0;
    const meridiem = (dmyMatch[7] || '').toLowerCase();
    if (mm > 59 || hh > 23) {
      return { isEmpty: false, isValid: false, date: '', time: '', raw: trimmed };
    }
    if ((meridiem === 'pm' || meridiem === 'م' || meridiem === 'مساءً' || meridiem === 'مساءا') && hh < 12) hh += 12;
    if ((meridiem === 'am' || meridiem === 'ص' || meridiem === 'صباحاً' || meridiem === 'صباحا') && hh === 12) hh = 0;

    return {
      isEmpty: false,
      isValid: true,
      date: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
      time: dmyMatch[4] !== undefined ? `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}` : '',
      raw: trimmed.slice(0, 64),
    };
  }

  // Fallback JS Date.parse
  const fallbackMs = Date.parse(trimmed);
  if (!Number.isNaN(fallbackMs)) {
    const saudi = formatSaudiPartsFromUtcEpoch(fallbackMs);
    return {
      isEmpty: false,
      isValid: true,
      date: saudi.date,
      time: saudi.time,
      raw: trimmed.slice(0, 64),
    };
  }

  return { isEmpty: false, isValid: false, date: '', time: '', raw: trimmed.slice(0, 64) };
}

function normalizeTimeString(rawTime: string): string {
  const clean = normalizeToWesternDigits(normalizeWhitespaceAndMarks(rawTime));
  if (!clean) return '';
  const m = clean.match(
    /^(\d{1,2}):(\d{1,2})(?::\d{2}(?:\.\d+)?)?\s*(AM|PM|am|pm|صباحاً|صباحا|مساءً|مساءا|ص|م)?$/
  );
  if (!m) return clean;
  let hh = Number(m[1]);
  const mm = Number(m[2]);
  const meridiem = (m[3] || '').toLowerCase();
  if (hh > 23 || mm > 59) return clean;
  if ((meridiem === 'pm' || meridiem === 'م' || meridiem === 'مساءً' || meridiem === 'مساءا') && hh < 12) hh += 12;
  if ((meridiem === 'am' || meridiem === 'ص' || meridiem === 'صباحاً' || meridiem === 'صباحا') && hh === 12) hh = 0;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function normalizeStoredRouteDateTime(
  dateVal: unknown,
  timeVal: unknown,
  rawVal?: unknown
): { date: string; time: string } {
  const dateStr = normalizeToWesternDigits(normalizeWhitespaceAndMarks(dateVal));
  const timeStr = normalizeToWesternDigits(normalizeWhitespaceAndMarks(timeVal));

  if (dateStr) {
    const combined = timeStr ? `${dateStr} ${timeStr}` : dateStr;
    const parsed = parseRouteStartDateTime(combined);
    if (!parsed.isEmpty && parsed.isValid) {
      return { date: parsed.date, time: parsed.time };
    }
    const parsedDateOnly = parseRouteStartDateTime(dateStr);
    if (!parsedDateOnly.isEmpty && parsedDateOnly.isValid) {
      return {
        date: parsedDateOnly.date,
        time: timeStr ? normalizeTimeString(timeStr) : parsedDateOnly.time,
      };
    }
  }

  if (rawVal !== undefined && rawVal !== null && normalizeWhitespaceAndMarks(rawVal)) {
    const parsedRaw = parseRouteStartDateTime(rawVal);
    if (!parsedRaw.isEmpty && parsedRaw.isValid) {
      return { date: parsedRaw.date, time: parsedRaw.time };
    }
  }

  return {
    date: dateStr,
    time: timeStr ? normalizeTimeString(timeStr) : '',
  };
}

function normalizeSegmentStatus(raw: unknown): SegmentStatus {
  const s = normalizeToWesternDigits(normalizeWhitespaceAndMarks(raw));
  const lower = s.toLowerCase();
  if (s === 'ملغي' || s === 'ملغى' || lower === 'cancelled' || lower === 'canceled') {
    return 'ملغي';
  }
  if (s === 'مغلق' || s === 'مكتمل' || lower === 'closed' || lower === 'done' || lower === 'completed') {
    return 'مغلق';
  }
  return 'جديد';
}

function normalizeBusNumberValue(raw: unknown): string {
  const clean = normalizeToWesternDigits(normalizeWhitespaceAndMarks(raw));
  if (!clean) return '';
  // Strip trailing ".0" from numeric Excel integer reads like "104.0"
  if (/^\d+\.0+$/.test(clean)) {
    return clean.replace(/\.0+$/, '');
  }
  return clean;
}

function cellStr(row: Record<string, unknown>, col: string | undefined, maxLen: number): string {
  if (!col) return '';
  const val = row[col];
  if (val === undefined || val === null) return '';
  return normalizeWhitespaceAndMarks(val).slice(0, maxLen);
}

function formatExtraCellValue(cell: unknown): string {
  if (cell === undefined || cell === null) return '';
  if (cell instanceof Date && !Number.isNaN(cell.getTime())) {
    const saudi = formatSaudiPartsFromUtcEpoch(cell.getTime());
    return `${saudi.date} ${saudi.time}`.slice(0, 500);
  }
  if (typeof cell === 'number' && Number.isFinite(cell)) {
    return String(cell).slice(0, 500);
  }
  return normalizeWhitespaceAndMarks(cell).slice(0, 500);
}

function normalizeCompareText(val: unknown): string {
  return normalizeToWesternDigits(normalizeWhitespaceAndMarks(val)).replace(
    /[\u2013\u2014\u2212]/g,
    '-'
  );
}

function normalizeTitleCompare(val: unknown): string {
  return normalizeCompareText(val).replace(/\s*#\s*/g, ' # ');
}

function normalizeExtraForComparison(val: unknown): string {
  const clean = normalizeCompareText(val);
  if (!clean) return '';
  // If value represents a full date/datetime string, normalize its canonical format before comparing
  if (
    /^\d{4}[\/\-\.]\d{1,2}[\/\-\.]\d{1,2}/.test(clean) ||
    /^\d{1,2}[\/\-\.]\d{1,2}[\/\-\.]\d{4}/.test(clean)
  ) {
    const parsed = parseRouteStartDateTime(clean);
    if (!parsed.isEmpty && parsed.isValid) {
      return parsed.time ? `${parsed.date} ${parsed.time}` : parsed.date;
    }
  }
  if (/^\d{1,2}:\d{2}(:\d{2})?/.test(clean)) {
    return normalizeTimeString(clean);
  }
  return clean;
}

const COMPARABLE_FIELDS: { key: keyof RouteSegment; label: string }[] = [
  { key: 'rawTitle', label: 'العنوان' },
  { key: 'category', label: 'الفئة' },
  { key: 'tripName', label: 'الرحلة' },
  { key: 'clientName', label: 'العميل' },
  { key: 'nationality', label: 'الجنسية' },
  { key: 'clientCode', label: 'كود العميل' },
  { key: 'fromLocation', label: 'من' },
  { key: 'toLocation', label: 'إلى' },
  { key: 'routeStartDate', label: 'تاريخ بداية المسار' },
  { key: 'routeStartTime', label: 'وقت بداية المسار' },
  { key: 'busNumber', label: 'رقم الحافلة' },
  { key: 'status', label: 'الحالة' },
];

function getNormalizedComparableFieldValue(seg: RouteSegment, key: keyof RouteSegment): string {
  switch (key) {
    case 'rawTitle':
      return normalizeTitleCompare(seg.rawTitle);
    case 'category':
      return normalizeCompareText(seg.category);
    case 'busNumber':
      return normalizeBusNumberValue(seg.busNumber);
    case 'status':
      return normalizeSegmentStatus(seg.status);
    case 'routeStartDate':
      return normalizeStoredRouteDateTime(seg.routeStartDate, seg.routeStartTime, seg.routeStartRaw).date;
    case 'routeStartTime':
      return normalizeStoredRouteDateTime(seg.routeStartDate, seg.routeStartTime, seg.routeStartRaw).time;
    default:
      return normalizeCompareText(seg[key]);
  }
}

function getSaudiNowParts(referenceNow: Date): { date: string; time: string } {
  return formatSaudiPartsFromUtcEpoch(referenceNow.getTime());
}

export function analyzeRouteExcelUpsert(params: {
  rawRows: Record<string, unknown>[];
  headers?: string[];
  mapping: RouteColumnMapping;
  existingSegments: RouteSegment[];
  rules: ClassificationRule[];
  updatedByUid: string;
  treatAsFullFutureSnapshot?: boolean;
  referenceNow?: Date;
}): UpsertPreviewResult {
  const {
    rawRows,
    headers = [],
    mapping,
    existingSegments,
    rules,
    updatedByUid,
    treatAsFullFutureSnapshot = false,
    referenceNow = new Date(),
  } = params;
  const nowMs = Date.now();
  const errorRows: ParsedRouteErrorRow[] = [];

  const unknownColumns = getUnknownRouteColumns(
    headers.length > 0
      ? headers
      : rawRows.length > 0
      ? Object.keys(rawRows[0])
      : [],
    mapping
  ).slice(0, 40);

  const existingExtraKeys = new Set<string>();
  for (const seg of existingSegments) {
    if (seg.extra && typeof seg.extra === 'object') {
      for (const k of Object.keys(seg.extra)) {
        existingExtraKeys.add(k);
      }
    }
  }
  const newlyDiscoveredColumns = unknownColumns.filter((col) => !existingExtraKeys.has(col));

  // Deduplicate rows within the same file by normalized segmentId, keeping the LAST occurrence
  const dedupedMap = new Map<string, { rowNumber: number; segment: RouteSegment }>();
  const allFileSegmentIds = new Set<string>();
  let duplicateKeyCount = 0;

  rawRows.forEach((row, idx) => {
    const rowNumber = idx + 2; // 1-indexed + header row
    const routeCode = normalizeToWesternDigits(cellStr(row, mapping.routeCode, 128));
    const rawTitle = cellStr(row, mapping.title, 300);
    const rawStartCell = mapping.routeStart ? row[mapping.routeStart] : '';

    if (!routeCode) {
      errorRows.push({
        rowNumber,
        routeCode: '',
        rawTitle,
        routeStartRaw: String(rawStartCell ?? '').slice(0, 64),
        reason: 'عمود "المسار" فارغ',
      });
      return;
    }

    const segmentId = normalizeRouteSegmentId(routeCode);
    allFileSegmentIds.add(segmentId);

    const parsedDate = parseRouteStartDateTime(rawStartCell);
    if (!parsedDate.isEmpty && !parsedDate.isValid) {
      errorRows.push({
        rowNumber,
        routeCode,
        rawTitle,
        routeStartRaw: parsedDate.raw,
        reason: 'صيغة تاريخ "بداية المسار" غير صالحة',
      });
      return;
    }

    const cleanedTitle = cleanSegmentTitle(rawTitle).slice(0, 300);
    const category = classifySegmentTitle(cleanedTitle, rules).slice(0, 80);

    let extraMap: Record<string, string> | undefined;
    if (unknownColumns.length > 0) {
      const built: Record<string, string> = {};
      for (const colName of unknownColumns) {
        const safeKey = colName.slice(0, 80);
        if (!safeKey) continue;
        built[safeKey] = formatExtraCellValue(row[colName]);
      }
      if (Object.keys(built).length > 0) {
        extraMap = built;
      }
    }

    const segment: RouteSegment = {
      segmentId,
      routeCode,
      rawTitle,
      cleanedTitle,
      category,
      tripName: normalizeToWesternDigits(cellStr(row, mapping.tripName, 128)),
      clientName: cellStr(row, mapping.clientName, 160),
      nationality: cellStr(row, mapping.nationality, 80),
      clientCode: normalizeToWesternDigits(cellStr(row, mapping.clientCode, 80)),
      fromLocation: cellStr(row, mapping.fromLocation, 160),
      toLocation: cellStr(row, mapping.toLocation, 160),
      routeStartRaw: parsedDate.raw.slice(0, 64),
      routeStartDate: parsedDate.date.slice(0, 16),
      routeStartTime: parsedDate.time.slice(0, 16),
      busNumber: normalizeBusNumberValue(cellStr(row, mapping.busNumber, 64)),
      status: normalizeSegmentStatus(mapping.status ? row[mapping.status] : 'جديد'),
      ...(extraMap ? { extra: extraMap } : {}),
      deleted: false,
      missingFromLatestImport: false,
      updatedAt: nowMs,
      updatedBy: updatedByUid || 'local',
    };

    if (dedupedMap.has(segmentId)) {
      duplicateKeyCount++;
    }
    dedupedMap.set(segmentId, { rowNumber, segment });
  });

  const existingBySegmentId = new Map<string, RouteSegment>();
  for (const seg of existingSegments) {
    const id = seg.segmentId || normalizeRouteSegmentId(seg.routeCode);
    existingBySegmentId.set(id, seg);
  }

  const newSegments: RouteSegment[] = [];
  const updatedItems: UpsertUpdatedItem[] = [];
  const unchangedSegments: RouteSegment[] = [];
  let noDateCount = 0;

  dedupedMap.forEach(({ segment }) => {
    if (!segment.routeStartDate) noDateCount++;

    const prev = existingBySegmentId.get(segment.segmentId);
    if (!prev) {
      newSegments.push(segment);
      return;
    }

    const changes: SegmentFieldDiff[] = [];

    if (isRouteSegmentSoftDeleted(prev)) {
      changes.push({
        field: '__restored__',
        label: 'حالة السجل',
        before: prev.deletionReason || MISSING_FROM_LATEST_FILE_REASON,
        after: 'مستعاد في الملف',
      });
    }

    for (const f of COMPARABLE_FIELDS) {
      const beforeNorm = getNormalizedComparableFieldValue(prev, f.key);
      const afterNorm = getNormalizedComparableFieldValue(segment, f.key);
      if (beforeNorm !== afterNorm) {
        changes.push({
          field: f.key,
          label: f.label,
          before: String(prev[f.key] ?? '') || 'فارغ',
          after: String(segment[f.key] ?? '') || 'فارغ',
        });
      }
    }

    // Compare unknown (extra) columns present in this file using normalized comparison
    if (segment.extra) {
      for (const colKey of Object.keys(segment.extra)) {
        const beforeRaw = prev.extra?.[colKey] ?? '';
        const afterRaw = segment.extra[colKey] ?? '';
        if (normalizeExtraForComparison(beforeRaw) !== normalizeExtraForComparison(afterRaw)) {
          changes.push({
            field: `extra:${colKey}`,
            label: colKey,
            before: beforeRaw || 'فارغ',
            after: afterRaw || 'فارغ',
          });
        }
      }
    }

    const mergedExtra: Record<string, string> | undefined =
      prev.extra || segment.extra
        ? Object.fromEntries(
            Object.entries({ ...(prev.extra || {}), ...(segment.extra || {}) }).slice(0, 40)
          )
        : undefined;

    if (changes.length > 0) {
      updatedItems.push({
        segment: {
          ...segment,
          segmentId: prev.segmentId || segment.segmentId,
          ...(mergedExtra ? { extra: mergedExtra } : {}),
          deleted: false,
          missingFromLatestImport: false,
          deletionReason: undefined,
          deletedAt: undefined,
        },
        previous: prev,
        changes,
      });
    } else {
      unchangedSegments.push(prev);
    }
  });

  // Identify existing active future segments not present in the imported file
  const saudiNow = getSaudiNowParts(referenceNow);
  const missingFutureCandidates: RouteSegment[] = [];
  for (const seg of existingSegments) {
    if (isRouteSegmentSoftDeleted(seg)) continue;
    const id = seg.segmentId || normalizeRouteSegmentId(seg.routeCode);
    if (allFileSegmentIds.has(id)) continue;

    const normDt = normalizeStoredRouteDateTime(
      seg.routeStartDate,
      seg.routeStartTime,
      seg.routeStartRaw
    );
    if (!normDt.date) continue;
    const isFuture =
      normDt.date > saudiNow.date ||
      (normDt.date === saudiNow.date && (!normDt.time || normDt.time >= saudiNow.time));
    if (isFuture) {
      missingFutureCandidates.push(seg);
    }
  }

  missingFutureCandidates.sort((a, b) =>
    `${a.routeStartDate}${a.routeStartTime}`.localeCompare(`${b.routeStartDate}${b.routeStartTime}`)
  );

  const missingFutureToSoftDelete: RouteSegment[] = treatAsFullFutureSnapshot
    ? missingFutureCandidates.map((seg) => ({
        ...seg,
        deleted: true,
        deletedAt: nowMs,
        missingFromLatestImport: true,
        deletionReason: MISSING_FROM_LATEST_FILE_REASON,
        updatedAt: nowMs,
        updatedBy: updatedByUid || 'local',
      }))
    : [];

  return {
    newSegments,
    updatedItems,
    unchangedSegments,
    errorRows,
    unknownColumns,
    newlyDiscoveredColumns,
    missingFutureCandidates,
    missingFutureToSoftDelete,
    noDateCount,
    inFileDuplicatesRemoved: duplicateKeyCount,
    totalProcessedRows: rawRows.length,
  };
}

export function downloadSampleRouteExcelTemplate(): void {
  const sampleRows = [
    {
      'المسار': 'ROUTE/2026/12/01577',
      'العنوان': 'NY046 # مكة - مزارات مكة الداخلية',
      'الرحلة': 'TR-2026-881',
      'العميل': 'شركة الفردوس للحج والعمرة',
      'الجنسية': 'سوريا',
      'كود العميل': 'CL-402',
      'من': 'فندق أنجم مكة',
      'إلى': 'جبل ثور وعرفات',
      'بداية المسار': '2026-12-07 08:30',
      'رقم الحافلة': '104',
      'الحالة': 'جديد',
    },
    {
      'المسار': 'ROUTE/2026/12/01578',
      'العنوان': 'W002 # مطار الملك عبدالعزيز - مكة المكرمة',
      'الرحلة': 'TR-2026-882',
      'العميل': 'حملة النور',
      'الجنسية': 'إندونيسيا',
      'كود العميل': 'CL-118',
      'من': 'مطار جدة',
      'إلى': 'فندق أجياد مكة',
      'بداية المسار': '2026-12-08 14:00',
      'رقم الحافلة': '',
      'الحالة': 'جديد',
    },
    {
      'المسار': 'ROUTE/2026/12/01579',
      'العنوان': '617 # المدينة - مزارات المدينة (قباء وأحد)',
      'الرحلة': 'TR-2026-883',
      'العميل': 'مؤسسة دار السلام',
      'الجنسية': 'تركيا',
      'كود العميل': 'CL-209',
      'من': 'المركزية المدينة',
      'إلى': 'مسجد قباء',
      'بداية المسار': '2026-12-09 07:15',
      'رقم الحافلة': '208',
      'الحالة': 'مغلق',
    },
  ];

  const ws = XLSX.utils.json_to_sheet(sampleRows);
  ws['!views'] = [{ rightToLeft: true }];
  ws['!cols'] = [
    { wch: 22 },
    { wch: 36 },
    { wch: 15 },
    { wch: 24 },
    { wch: 14 },
    { wch: 14 },
    { wch: 18 },
    { wch: 20 },
    { wch: 18 },
    { wch: 14 },
    { wch: 10 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'المقاطع');
  XLSX.writeFile(wb, 'نموذج_استيراد_المقاطع_DMTC.xlsx');
}
