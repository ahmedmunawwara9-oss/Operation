import * as XLSX from 'xlsx';
import { ColumnMapping, ImportedRowPreview, Trip } from '../types';
import {
  parseExcelTimeOrDate,
  tryParseExcelDate,
  addDaysToDateString,
  buildTripDateTimes,
  getTodayDateString,
  getEffectiveArrivalInfo,
} from './dateTimeUtils';

// Standard column alias dictionary (Arabic & English)
const ALIASES: Record<keyof ColumnMapping, string[]> = {
  tripNumber: [
    'رقم الرحلة',
    'الرحلة',
    'كود الرحلة',
    'رمز الرحلة',
    'trip id',
    'trip number',
    'trip no',
    'trip',
    'id',
  ],
  busId: [
    'رقم الحافلة',
    'رقم الباص',
    'رقم المركبة',
    'الحافلة',
    'الباص',
    'المركبة',
    'bus id',
    'bus number',
    'bus no',
    'vehicle number',
    'vehicle id',
    'bus',
  ],
  driverName: [
    'السائق',
    'اسم السائق',
    'السائقين',
    'كابتن الرحلة',
    'قائد الحافلة',
    'driver name',
    'driver',
    'captain',
  ],
  origin: [
    'من',
    'الانطلاق',
    'نقطة الانطلاق',
    'محطة الانطلاق',
    'محطة المغادرة',
    'المغادرة من',
    'origin',
    'from',
    'departure point',
    'departure station',
  ],
  destination: [
    'إلى',
    'الى',
    'الوجهة',
    'نقطة الوصول',
    'محطة الوصول',
    'الوصول إلى',
    'destination',
    'to',
    'arrival point',
    'arrival station',
  ],
  departureTime: [
    'وقت الانطلاق',
    'موعد الانطلاق',
    'وقت المغادرة',
    'موعد المغادرة',
    'الوقت',
    'الانطلاق',
    'وقت البدء',
    'departure time',
    'start time',
    'departure',
    'dep time',
    'time',
  ],
  arrivalTime: [
    'وقت الوصول',
    'موعد الوصول',
    'الوصول',
    'وقت النهاية',
    'arrival time',
    'end time',
    'arrival',
    'arr time',
  ],
  tripDate: [
    'التاريخ',
    'تاريخ الرحلة',
    'تاريخ التشغيل',
    'يوم الرحلة',
    'date',
    'trip date',
    'operation date',
  ],
  tripType: [
    'نوع المقطع',
    'نوع الرحلة',
    'المقطع',
    'النوع',
    'فئة الرحلة',
    'segment type',
    'trip type',
    'category',
    'service type',
    'type',
  ],
  route: [
    'المسار',
    'خط السير',
    'الخط',
    'route',
    'route name',
    'line',
  ],
  passengerCount: [
    'عدد الركاب',
    'الركاب',
    'الحمولة',
    'passengers',
    'passenger count',
    'pax',
  ],
  plateNumber: [
    'رقم اللوحة',
    'اللوحة',
    'plate number',
    'plate',
    'license plate',
  ],
  notes: [
    'ملاحظات',
    'ملاحظة',
    'التفاصيل',
    'notes',
    'remarks',
    'comments',
  ],
  actualDepartureTime: [
    'الانطلاق الفعلي',
    'وقت الانطلاق الفعلي',
    'actual departure',
    'actual departure time',
  ],
  actualArrivalTime: [
    'الوصول الفعلي',
    'وقت الوصول الفعلي',
    'actual arrival',
    'actual arrival time',
  ],
  actualStatus: [
    'الحالة الفعلية',
    'حالة التشغيل',
    'actual status',
    'operation status',
  ],
  delayMinutes: [
    'دقائق التأخير',
    'التأخير بالدقائق',
    'التأخير',
    'delay minutes',
    'delay min',
  ],
};

export interface WorkbookInfo {
  sheetNames: string[];
  workbook: XLSX.WorkBook;
}

const MAX_EXCEL_FILE_SIZE_BYTES = 5 * 1024 * 1024;
const ALLOWED_EXCEL_EXTENSIONS = ['.xlsx', '.xls', '.csv'];

/**
 * Reads an uploaded Excel / CSV file into workbook representation
 */
export async function readExcelFile(file: File): Promise<WorkbookInfo> {
  const lowerName = (file.name || '').toLowerCase();
  const isAllowedExtension = ALLOWED_EXCEL_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
  if (!isAllowedExtension) {
    throw new Error('صيغة الملف غير مدعومة. يرجى اختيار ملف بصيغة .xlsx أو .xls أو .csv.');
  }
  if (file.size > MAX_EXCEL_FILE_SIZE_BYTES) {
    throw new Error('حجم الملف يتجاوز الحد الأقصى المسموح به (5 ميجابايت).');
  }

  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, {
    type: 'array',
    cellDates: false,
    sheetRows: 5010,
  });
  return {
    sheetNames: workbook.SheetNames,
    workbook,
  };
}

/**
 * Extracts raw JSON rows and column headers from chosen sheet
 */
export function extractSheetData(
  workbook: XLSX.WorkBook,
  sheetName: string
): {
  headers: string[];
  rawRows: Record<string, any>[];
} {
  const sheet = workbook.Sheets[sheetName];
  if (!sheet) {
    return { headers: [], rawRows: [] };
  }

  // Read as array of arrays to find header row reliably
  const data: any[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
  if (!data || data.length === 0) {
    return { headers: [], rawRows: [] };
  }

  // Find header row: row with the most non-empty string cells in first 5 rows
  let headerRowIndex = 0;
  let maxCols = 0;
  for (let i = 0; i < Math.min(data.length, 6); i++) {
    const nonEmpties = data[i].filter(cell => String(cell || '').trim().length > 0).length;
    if (nonEmpties > maxCols) {
      maxCols = nonEmpties;
      headerRowIndex = i;
    }
  }

  const rawHeaders = data[headerRowIndex].map(h => String(h || '').trim());
  const headers = rawHeaders.filter(h => h.length > 0);

  // Convert subsequent rows to objects
  const rawRows: Record<string, any>[] = [];
  for (let r = headerRowIndex + 1; r < data.length; r++) {
    const row = data[r];
    // skip completely blank lines
    if (!row || row.every((c: any) => String(c || '').trim() === '')) {
      continue;
    }

    const rowObj: Record<string, any> = {};
    headers.forEach((header, colIdx) => {
      rowObj[header] = row[colIdx] ?? '';
    });
    rawRows.push(rowObj);
  }

  return { headers, rawRows };
}

/**
 * Auto-detects the best column mapping for each field
 */
export function autoDetectColumnMapping(headers: string[]): ColumnMapping {
  const mapping: ColumnMapping = {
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
  };

  const normalizedHeaders = headers.map(h => ({
    original: h,
    cleaned: h.toLowerCase().trim().replace(/[_-\s]+/g, ' '),
  }));

  for (const field of Object.keys(ALIASES) as (keyof ColumnMapping)[]) {
    const aliases = ALIASES[field];
    for (const h of normalizedHeaders) {
      // Direct exact or includes check
      const matched = aliases.some(alias => {
        const cleanAlias = alias.toLowerCase().trim();
        return h.cleaned === cleanAlias || h.cleaned.includes(cleanAlias) || cleanAlias.includes(h.cleaned);
      });

      if (matched && !Object.values(mapping).includes(h.original)) {
        mapping[field] = h.original;
        break;
      }
    }
  }

  return mapping;
}

function normalizeExcelActualStatus(
  rawValue: unknown
): Trip['actualStatus'] | undefined {
  const str = String(rawValue || '').trim().toLowerCase();
  if (!str) return undefined;
  if (str.includes('delay') || str.includes('تأخر') || str.includes('تاخر') || str.includes('متأخر')) {
    return 'delayed';
  }
  if (str.includes('cancel') || str.includes('ملغ') || str.includes('الغ') || str.includes('إلغ')) {
    return 'cancelled';
  }
  if (str.includes('complet') || str.includes('مكتمل') || str.includes('منته') || str.includes('انته') || str.includes('وصل')) {
    return 'completed';
  }
  if (str.includes('start') || str.includes('بد') || str.includes('جار')) {
    return 'started';
  }
  return undefined;
}

export type ImportComputedTripStatus = 'auto_completed' | 'in_progress' | 'upcoming';

export interface ImportedTripStatusClassification {
  computedStatus: ImportComputedTripStatus;
  isElapsedAtImport: boolean;
  effectiveArrivalDateTime: string;
  effectiveArrivalMs: number;
  usedActualArrival: boolean;
}

/**
 * Compares the current import timestamp against departure and effective arrival times.
 * If an actualArrivalTime column is present and valid, it takes priority over scheduled arrivalTime.
 * - effectiveArrivalMs <= nowMs -> 'auto_completed' (منجزة تلقائياً)
 * - depMs <= nowMs < effectiveArrivalMs -> 'in_progress' (على الطريق)
 * - nowMs < depMs -> 'upcoming' (قادمة)
 */
export function classifyImportedTripStatus(
  trip: Partial<Trip>,
  nowMs: number = Date.now()
): ImportedTripStatusClassification {
  const depMs = trip.departureDateTime ? new Date(trip.departureDateTime).getTime() : Number.NaN;
  const { effectiveArrivalDateTime, effectiveArrivalMs, usedActualArrival } =
    getEffectiveArrivalInfo(trip);

  if (trip.actualStatus === 'cancelled') {
    return {
      computedStatus: 'upcoming',
      isElapsedAtImport: false,
      effectiveArrivalDateTime,
      effectiveArrivalMs,
      usedActualArrival,
    };
  }

  if (!Number.isNaN(effectiveArrivalMs) && nowMs >= effectiveArrivalMs) {
    return {
      computedStatus: 'auto_completed',
      isElapsedAtImport: true,
      effectiveArrivalDateTime,
      effectiveArrivalMs,
      usedActualArrival,
    };
  }

  if (!Number.isNaN(depMs) && nowMs >= depMs && (Number.isNaN(effectiveArrivalMs) || nowMs < effectiveArrivalMs)) {
    return {
      computedStatus: 'in_progress',
      isElapsedAtImport: false,
      effectiveArrivalDateTime,
      effectiveArrivalMs,
      usedActualArrival,
    };
  }

  return {
    computedStatus: 'upcoming',
    isElapsedAtImport: false,
    effectiveArrivalDateTime,
    effectiveArrivalMs,
    usedActualArrival,
  };
}

/**
 * Applies the import-time status classification onto a finalized Trip object before saving:
 * - auto_completed -> isElapsedAtImport: true (no delay alerts)
 * - in_progress -> actualStatus: 'started' (unless explicitly marked delayed/cancelled) so it enters live on-road tracking immediately
 * - upcoming -> leaves actualStatus untouched for normal live countdown and departure alerts
 */
export function applyImportedTripClassification(
  trip: Trip,
  nowMs: number = Date.now()
): Trip {
  if (trip.actualStatus === 'cancelled') {
    return { ...trip, isElapsedAtImport: false };
  }

  const classification = classifyImportedTripStatus(trip, nowMs);

  if (classification.computedStatus === 'auto_completed') {
    return {
      ...trip,
      isElapsedAtImport: true,
    };
  }

  if (classification.computedStatus === 'in_progress') {
    const hasDelayFlag =
      trip.actualStatus === 'delayed' || Boolean(trip.delayMinutes && trip.delayMinutes > 0);
    return {
      ...trip,
      isElapsedAtImport: false,
      actualStatus: hasDelayFlag ? trip.actualStatus : trip.actualStatus || 'started',
    };
  }

  return {
    ...trip,
    isElapsedAtImport: false,
  };
}

function addMinutesToTimeStr(timeStr: string, addMinutes: number): string {
  const [hStr, mStr] = (timeStr || '00:00').split(':');
  const h = parseInt(hStr || '0', 10) || 0;
  const m = parseInt(mStr || '0', 10) || 0;
  const total = ((h * 60 + m + addMinutes) % 1440 + 1440) % 1440;
  const nh = Math.floor(total / 60);
  const nm = total % 60;
  return `${String(nh).padStart(2, '0')}:${String(nm).padStart(2, '0')}`;
}

function splitRouteString(routeStr: string): { origin?: string; destination?: string } {
  const cleaned = (routeStr || '').trim();
  if (!cleaned) return {};
  const parts = cleaned.split(/\s*(?:←|→|—|–|-|\/|إلى|الى)\s*/).filter(Boolean);
  if (parts.length >= 2) {
    return { origin: parts[0].trim(), destination: parts.slice(1).join(' - ').trim() };
  }
  return {};
}

/**
 * Validates and converts raw rows into preview records with error and warning annotations
 */
export function validateAndParseRows(
  rawRows: Record<string, any>[],
  mapping: ColumnMapping,
  defaultDate?: string,
  afterMidnightNextDay: boolean = false
): ImportedRowPreview[] {
  const previews: ImportedRowPreview[] = [];
  const targetDate = defaultDate || getTodayDateString();
  const importNowMs = Date.now();

  rawRows.forEach((row, index) => {
    const errors: string[] = [];
    const warnings: string[] = [];

    const rawTripNum = mapping.tripNumber ? String(row[mapping.tripNumber] || '').trim() : '';
    const rawBusId = mapping.busId ? String(row[mapping.busId] || '').trim() : '';
    const rawDriver = mapping.driverName ? String(row[mapping.driverName] || '').trim() : '';
    const rawRoute = mapping.route ? String(row[mapping.route] || '').trim() : '';
    const splitRoute = rawRoute ? splitRouteString(rawRoute) : {};
    const rawOrigin =
      (mapping.origin ? String(row[mapping.origin] || '').trim() : '') || splitRoute.origin || '';
    const rawDest =
      (mapping.destination ? String(row[mapping.destination] || '').trim() : '') ||
      splitRoute.destination ||
      '';
    const hasTypeColumn = Boolean(mapping.tripType);
    const rawTripType = hasTypeColumn ? String(row[mapping.tripType!] || '').trim() : '';

    const rawDepTime = mapping.departureTime ? row[mapping.departureTime] : '';
    const hasArrivalColumn = Boolean(mapping.arrivalTime);
    const rawArrTime = hasArrivalColumn ? row[mapping.arrivalTime] : '';
    const hasDateColumn = Boolean(mapping.tripDate);
    const rawDateCell = hasDateColumn ? row[mapping.tripDate!] : undefined;
    const isDateCellNonEmpty =
      hasDateColumn &&
      rawDateCell !== null &&
      rawDateCell !== undefined &&
      String(rawDateCell).trim() !== '';

    // Cleaned times
    const departureTime = parseExcelTimeOrDate(rawDepTime);
    const arrivalTime = hasArrivalColumn
      ? parseExcelTimeOrDate(rawArrTime)
      : departureTime
      ? addMinutesToTimeStr(departureTime, 120)
      : '';

    let tripDate = targetDate;
    let hasRowDate = false;
    if (hasDateColumn) {
      if (!isDateCellNonEmpty) {
        errors.push('التاريخ مفقود');
      } else {
        const parsedDate = tryParseExcelDate(rawDateCell);
        if (parsedDate) {
          tripDate = parsedDate;
          hasRowDate = true;
        } else {
          errors.push('صيغة التاريخ غير صالحة');
        }
      }
    }

    if (hasTypeColumn && !rawTripType) {
      errors.push('نوع المقطع فارغ');
    }

    // Apply after-midnight next-day rule ONLY to rows without a date column
    if (!hasDateColumn && !hasRowDate && afterMidnightNextDay && departureTime) {
      const depHour = parseInt(departureTime.split(':')[0] || '', 10);
      if (!isNaN(depHour) && depHour < 6) {
        tripDate = addDaysToDateString(tripDate, 1);
      }
    }

    // Validation checks
    if (!departureTime) {
      errors.push('وقت الانطلاق غير صالح أو فارغ');
    }
    if (hasArrivalColumn && !arrivalTime) {
      errors.push('وقت الوصول غير صالح أو فارغ');
    }

    if (!rawOrigin && !rawRoute) {
      warnings.push('نقطة الانطلاق غير محددة');
    }
    if (!rawDest && !rawRoute) {
      warnings.push('نقطة الوصول غير محددة');
    }
    if (!rawBusId) {
      warnings.push('رقم الحافلة غير مسجل');
    }
    if (!rawDriver) {
      warnings.push('اسم السائق غير مسجل');
    }

    let parsedTrip: Partial<Trip> | undefined;

    if (departureTime && arrivalTime && errors.length === 0) {
      const { departureDateTime, arrivalDateTime, isOvernight, durationMinutes } =
        buildTripDateTimes(tripDate, departureTime, arrivalTime, true);

      if (hasArrivalColumn && durationMinutes === 0) {
        warnings.push('مدة الرحلة محسوبة بـ 0 دقيقة (وقت الوصول يطابق وقت الانطلاق)');
      }

      const parsedActualStatus = mapping.actualStatus
        ? normalizeExcelActualStatus(row[mapping.actualStatus])
        : undefined;
      const parsedDelayMinutes = mapping.delayMinutes
        ? parseInt(String(row[mapping.delayMinutes]), 10) || 0
        : 0;
      const parsedActualDepartureTime = mapping.actualDepartureTime
        ? parseExcelTimeOrDate(row[mapping.actualDepartureTime])
        : undefined;
      const parsedActualArrivalTime = mapping.actualArrivalTime
        ? parseExcelTimeOrDate(row[mapping.actualArrivalTime])
        : undefined;

      const candidateTrip: Partial<Trip> = {
        id: `imported-${index + 1}-${importNowMs}`,
        tripNumber: rawTripNum || `TRP-${100 + index + 1}`,
        busId: rawBusId || 'غير محدد',
        driverName: rawDriver || 'غير محدد',
        origin: rawOrigin || rawRoute || 'محطة الانطلاق',
        destination: rawDest || rawRoute || 'الوجهة المحددة',
        tripDate,
        departureTime,
        arrivalTime,
        departureDateTime,
        arrivalDateTime,
        isOvernight,
        durationMinutes,
        passengerCount: mapping.passengerCount ? parseInt(String(row[mapping.passengerCount]), 10) || 0 : undefined,
        route: rawRoute || (rawOrigin && rawDest ? `${rawOrigin} ← ${rawDest}` : undefined),
        tripType: rawTripType || undefined,
        plateNumber: mapping.plateNumber ? String(row[mapping.plateNumber] || '').trim() : undefined,
        notes: mapping.notes ? String(row[mapping.notes] || '').trim() : undefined,
        actualDepartureTime: parsedActualDepartureTime || undefined,
        actualArrivalTime: parsedActualArrivalTime || undefined,
        actualStatus: parsedActualStatus,
        delayMinutes: mapping.delayMinutes ? parsedDelayMinutes : undefined,
        updatedAt: importNowMs,
        deleted: false,
      };

      const classification = classifyImportedTripStatus(candidateTrip, importNowMs);
      parsedTrip = {
        ...candidateTrip,
        isElapsedAtImport: classification.isElapsedAtImport,
      };
    }

    previews.push({
      rowIndex: index + 1,
      raw: row,
      parsed: parsedTrip,
      isValid: errors.length === 0,
      errors,
      warnings,
      isExcluded: errors.length > 0, // exclude invalid rows by default, user can toggle
    });
  });

  return previews;
}

export type MergeTripsMode = 'skip' | 'update' | 'replace_period';

export interface MergeTripsResult {
  merged: Trip[];
  added: number;
  skipped: number;
  updated: number;
  replacedCount: number;
  duplicatesInFile: number;
}

/**
 * Composite deduplication key: Date + TripNumber + Time (falls back to busId if tripNumber is auto-generated).
 */
export function getTripMergeKey(trip: Trip): string {
  const date = (trip.tripDate || '').trim();
  const num = (trip.tripNumber || '').trim().toUpperCase();
  const dep = (trip.departureTime || '').trim();
  const isAutoGenerated = !num || /^TRP-\d+$/i.test(num);
  if (!isAutoGenerated) {
    return `${date}|${num}|${dep}`;
  }
  return `${date}|BUS:${(trip.busId || '').trim()}|${dep}`;
}

export function mergeTrips(
  existing: Trip[],
  incoming: Trip[],
  mode: MergeTripsMode
): MergeTripsResult {
  const mergeNowMs = Date.now();

  // Determine imported date period for 'replace_period' mode
  let periodMinDate = '';
  let periodMaxDate = '';
  if (mode === 'replace_period' && incoming.length > 0) {
    const dates = incoming.map((t) => (t.tripDate || '').trim()).filter(Boolean).sort();
    if (dates.length > 0) {
      periodMinDate = dates[0];
      periodMaxDate = dates[dates.length - 1];
    }
  }

  const baseExisting =
    mode === 'replace_period' && periodMinDate && periodMaxDate
      ? existing.filter((t) => {
          const d = (t.tripDate || '').trim();
          return !d || d < periodMinDate || d > periodMaxDate;
        })
      : existing;

  const replacedCount =
    mode === 'replace_period' ? Math.max(0, existing.length - baseExisting.length) : 0;

  const merged: Trip[] = [];
  const usedIds = new Set<string>();
  const existingIndexByKey = new Map<string, number>();

  for (const trip of baseExisting) {
    let uniqueId = trip.id || `trip-${merged.length + 1}`;
    if (usedIds.has(uniqueId)) {
      let suffix = 1;
      while (usedIds.has(`${uniqueId}-${suffix}`)) {
        suffix++;
      }
      uniqueId = `${uniqueId}-${suffix}`;
    }
    usedIds.add(uniqueId);
    const normalizedTrip = uniqueId === trip.id ? trip : { ...trip, id: uniqueId };
    const key = getTripMergeKey(normalizedTrip);
    if (!existingIndexByKey.has(key)) {
      existingIndexByKey.set(key, merged.length);
    }
    merged.push(normalizedTrip);
  }

  let added = 0;
  let skipped = 0;
  let updated = 0;
  let duplicatesInFile = 0;
  const seenIncomingKeys = new Set<string>();

  for (const incTrip of incoming) {
    const key = getTripMergeKey(incTrip);
    if (seenIncomingKeys.has(key)) {
      duplicatesInFile++;
      continue;
    }
    seenIncomingKeys.add(key);

    const existingIdx = existingIndexByKey.get(key);
    if (existingIdx === undefined) {
      let uniqueId = incTrip.id || `imported-${mergeNowMs}-${merged.length + 1}`;
      if (usedIds.has(uniqueId)) {
        let suffix = 1;
        while (usedIds.has(`${uniqueId}-${suffix}`)) {
          suffix++;
        }
        uniqueId = `${uniqueId}-${suffix}`;
      }
      usedIds.add(uniqueId);
      const tripToAdd: Trip = {
        ...incTrip,
        id: uniqueId,
        updatedAt: incTrip.updatedAt || mergeNowMs,
        deleted: false,
      };
      delete tripToAdd.deletedAt;
      existingIndexByKey.set(key, merged.length);
      merged.push(tripToAdd);
      added++;
    } else if (mode === 'skip') {
      skipped++;
    } else {
      const current = merged[existingIdx];
      const updatedTrip: Trip = {
        ...current,
        busId: incTrip.busId,
        driverName: incTrip.driverName,
        origin: incTrip.origin,
        destination: incTrip.destination,
        departureTime: incTrip.departureTime,
        arrivalTime: incTrip.arrivalTime,
        departureDateTime: incTrip.departureDateTime,
        arrivalDateTime: incTrip.arrivalDateTime,
        isOvernight: incTrip.isOvernight,
        durationMinutes: incTrip.durationMinutes,
        route: incTrip.route,
        tripType: incTrip.tripType ?? current.tripType,
        plateNumber: incTrip.plateNumber,
        passengerCount: incTrip.passengerCount,
        notes: incTrip.notes,
        id: current.id,
        actualDepartureTime: incTrip.actualDepartureTime ?? current.actualDepartureTime,
        actualArrivalTime: incTrip.actualArrivalTime ?? current.actualArrivalTime,
        actualStatus: incTrip.actualStatus ?? current.actualStatus,
        delayMinutes: incTrip.delayMinutes ?? current.delayMinutes,
        confirmedDepartureAt: current.confirmedDepartureAt,
        confirmedDepartureBy: current.confirmedDepartureBy,
        isElapsedAtImport: incTrip.isElapsedAtImport,
        updatedAt: mergeNowMs,
        updatedBy: incTrip.updatedBy || current.updatedBy,
        deleted: false,
      };
      delete updatedTrip.deletedAt;
      merged[existingIdx] = updatedTrip;
      updated++;
    }
  }

  return {
    merged,
    added,
    skipped,
    updated,
    replacedCount,
    duplicatesInFile,
  };
}

/**
 * Generates and downloads a clean Excel (.xlsx) planning template for DMTC schedules.
 */
export function downloadSampleExcelTemplate(): void {
  const today = getTodayDateString();
  const d1 = addDaysToDateString(today, 1);
  const d2 = addDaysToDateString(today, 2);

  const sampleRows = [
    {
      'التاريخ': today,
      'نوع المقطع': 'مزارات المدينة',
      'رقم الرحلة': 'DM-101',
      'الوقت': '08:00',
      'الحافلة': 'BUS-01',
      'السائق': 'خالد الحربي',
      'المسار': 'فندق أنوار المدينة - مسجد قباء',
    },
    {
      'التاريخ': today,
      'نوع المقطع': 'مزارات مكة',
      'رقم الرحلة': 'DM-102',
      'الوقت': '10:30',
      'الحافلة': 'BUS-04',
      'السائق': 'محمد العتيبي',
      'المسار': 'المسجد النبوي - مكة المكرمة',
    },
    {
      'التاريخ': today,
      'نوع المقطع': 'مغادرات سوريا',
      'رقم الرحلة': 'DM-103',
      'الوقت': '14:15',
      'الحافلة': 'BUS-07',
      'السائق': 'ياسر الشمري',
      'المسار': 'المدينة المنورة - منفذ الحديثة',
    },
    {
      'التاريخ': d1,
      'نوع المقطع': 'مزارات المدينة',
      'رقم الرحلة': 'DM-201',
      'الوقت': '07:30',
      'الحافلة': 'BUS-02',
      'السائق': 'عمر السبيعي',
      'المسار': 'المركزية - جبل أحد ومزارات المدينة',
    },
    {
      'التاريخ': d1,
      'نوع المقطع': 'مزارات مكة',
      'رقم الرحلة': 'DM-202',
      'الوقت': '13:00',
      'الحافلة': 'BUS-05',
      'السائق': 'سعيد الغامدي',
      'المسار': 'المدينة المنورة - المسجد الحرام',
    },
    {
      'التاريخ': d2,
      'نوع المقطع': 'مغادرات سوريا',
      'رقم الرحلة': 'DM-301',
      'الوقت': '16:00',
      'الحافلة': 'BUS-09',
      'السائق': 'فهد القحطاني',
      'المسار': 'المدينة المنورة - منفذ الحديثة',
    },
  ];

  const sheet = XLSX.utils.json_to_sheet(sampleRows);
  sheet['!views'] = [{ rightToLeft: true }];
  sheet['!cols'] = [
    { wch: 14 }, // التاريخ
    { wch: 20 }, // نوع المقطع
    { wch: 14 }, // رقم الرحلة
    { wch: 10 }, // الوقت
    { wch: 12 }, // الحافلة
    { wch: 22 }, // السائق
    { wch: 34 }, // المسار
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, sheet, 'جدول الرحلات');
  XLSX.writeFile(wb, 'نموذج_جدول_الرحلات_DMTC.xlsx');
}


