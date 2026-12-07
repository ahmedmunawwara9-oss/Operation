import { Trip } from '../types';

export interface TripFieldDiff {
  field: string;
  label: string;
  cloudValue: string;
  localValue: string;
}

export interface ConflictingTripItem {
  tripId: string;
  tripNumber: string;
  busId: string;
  tripDate: string;
  routeLabel: string;
  localTrip: Trip;
  cloudTrip: Trip;
  localUpdatedAt: number;
  cloudUpdatedAt: number;
  defaultChoice: 'local' | 'cloud';
  changedFields: TripFieldDiff[];
}

export interface ScheduleReconcileAnalysis {
  mergedTrips: Trip[];
  conflictingTrips: ConflictingTripItem[];
  onlyInLocal: number;
  onlyInCloud: number;
  modified: number;
  timeDiffMinutes: number;
  shouldShowConflictModal: boolean;
  recommended: 'local' | 'cloud';
  needsCloudPush: boolean;
}

export function getCanonicalTripKey(t: Partial<Trip>): string {
  const num = String(t.tripNumber || '').trim().toUpperCase();
  const date = String(t.tripDate || '').trim();
  const dep = String(t.departureTime || '').trim();
  const bus = String(t.busId || '').trim();
  if (num) {
    return `${date}|${num}|${dep}`;
  }
  return `${date}|BUS:${bus}|${dep}`;
}

export function filterActiveTrips(trips: Trip[]): Trip[] {
  return trips.filter((t) => t.deleted !== true);
}

export function stampTripMetadata(
  trip: Trip,
  options: {
    nowMs?: number;
    updatedBy?: string;
    deleted?: boolean;
    deletedAt?: number;
  }
): Trip {
  const nowMs = options.nowMs ?? Date.now();
  const next: Trip = {
    ...trip,
    id: trip.id || `trip-${nowMs}-${Math.random().toString(36).slice(2, 7)}`,
    updatedAt: nowMs,
    updatedBy: options.updatedBy || trip.updatedBy || 'local',
    deleted: options.deleted === true ? true : false,
  };

  if (options.deleted === true) {
    next.deletedAt = options.deletedAt ?? nowMs;
  } else {
    delete next.deletedAt;
  }

  return next;
}

export function stampTripsMetadata(
  trips: Trip[],
  options: {
    nowMs?: number;
    updatedBy?: string;
    deleted?: boolean;
    deletedAt?: number;
  }
): Trip[] {
  const nowMs = options.nowMs ?? Date.now();
  return trips.map((t) => stampTripMetadata(t, { ...options, nowMs }));
}

export function softDeleteTrips(
  trips: Trip[],
  options: {
    nowMs?: number;
    updatedBy?: string;
    targetIds?: Set<string>;
  }
): Trip[] {
  const nowMs = options.nowMs ?? Date.now();
  return trips.map((t) => {
    if (options.targetIds && !options.targetIds.has(t.id)) {
      return t;
    }
    if (t.deleted === true) {
      return t;
    }
    return {
      ...t,
      deleted: true,
      deletedAt: nowMs,
      updatedAt: nowMs,
      updatedBy: options.updatedBy || t.updatedBy || 'local',
    };
  });
}

/**
 * Ensures Firestore arrays stay within the 500-item rule limit while preserving all active trips
 * first and keeping the most recent soft-deleted tombstones to prevent stale cache resurrection.
 */
export function capTripsForCloudStorage(trips: Trip[], maxCount: number = 10000): Trip[] {
  const active = trips.filter((t) => t.deleted !== true);
  if (active.length >= maxCount) {
    return active.slice(0, maxCount);
  }
  const remainingSlots = maxCount - active.length;
  const tombstones = trips
    .filter((t) => t.deleted === true)
    .sort((a, b) => (b.deletedAt || b.updatedAt || 0) - (a.deletedAt || a.updatedAt || 0))
    .slice(0, remainingSlots);
  return [...active, ...tombstones];
}

function getTripTimestampMs(trip: Trip, fallbackMs: number): number {
  if (typeof trip.updatedAt === 'number' && Number.isFinite(trip.updatedAt) && trip.updatedAt > 0) {
    return trip.updatedAt;
  }
  if (typeof trip.deletedAt === 'number' && Number.isFinite(trip.deletedAt) && trip.deletedAt > 0) {
    return trip.deletedAt;
  }
  return fallbackMs;
}

function getMaxTripsTimestampMs(trips: Trip[]): number {
  let maxMs = 0;
  for (const t of trips) {
    const ts = getTripTimestampMs(t, 0);
    if (ts > maxMs) maxMs = ts;
  }
  return maxMs;
}

function formatActualStatusLabel(status?: Trip['actualStatus']): string {
  switch (status) {
    case 'started':
      return 'بدأت فعلياً';
    case 'completed':
      return 'مكتملة فعلياً';
    case 'delayed':
      return 'تأخير مؤكد';
    case 'cancelled':
      return 'ملغاة';
    default:
      return 'مجدولة';
  }
}

function normalizeStr(val: unknown): string {
  return String(val ?? '').trim();
}

function normalizeNum(val: unknown): number {
  return typeof val === 'number' && Number.isFinite(val) ? val : 0;
}

export function diffTripOperationalFields(cloudTrip: Trip, localTrip: Trip): TripFieldDiff[] {
  const diffs: TripFieldDiff[] = [];

  const checkString = (field: keyof Trip, label: string) => {
    const cVal = normalizeStr(cloudTrip[field]);
    const lVal = normalizeStr(localTrip[field]);
    if (cVal !== lVal) {
      diffs.push({
        field: String(field),
        label,
        cloudValue: cVal || '—',
        localValue: lVal || '—',
      });
    }
  };

  checkString('busId', 'رقم الحافلة');
  checkString('driverName', 'اسم السائق');
  checkString('origin', 'نقطة الانطلاق');
  checkString('destination', 'الوجهة');
  checkString('departureTime', 'وقت الانطلاق');
  checkString('arrivalTime', 'وقت الوصول');
  checkString('actualDepartureTime', 'الانطلاق الفعلي');
  checkString('actualArrivalTime', 'الوصول الفعلي');

  if ((cloudTrip.actualStatus || '') !== (localTrip.actualStatus || '')) {
    diffs.push({
      field: 'actualStatus',
      label: 'الحالة الفعلية',
      cloudValue: formatActualStatusLabel(cloudTrip.actualStatus),
      localValue: formatActualStatusLabel(localTrip.actualStatus),
    });
  }

  const cDelay = normalizeNum(cloudTrip.delayMinutes);
  const lDelay = normalizeNum(localTrip.delayMinutes);
  if (cDelay !== lDelay) {
    diffs.push({
      field: 'delayMinutes',
      label: 'التأخير (دقائق)',
      cloudValue: `${cDelay} د`,
      localValue: `${lDelay} د`,
    });
  }

  const cPax = normalizeNum(cloudTrip.passengerCount);
  const lPax = normalizeNum(localTrip.passengerCount);
  if (cPax !== lPax) {
    diffs.push({
      field: 'passengerCount',
      label: 'عدد الركاب',
      cloudValue: cPax > 0 ? String(cPax) : '—',
      localValue: lPax > 0 ? String(lPax) : '—',
    });
  }

  checkString('tripType', 'نوع المقطع');
  checkString('notes', 'ملاحظات');

  return diffs;
}

export function buildFullTripsSignature(trips: Trip[]): string {
  return trips
    .map((t) =>
      [
        t.id,
        t.tripNumber,
        t.tripType || '',
        t.busId,
        t.driverName,
        t.origin,
        t.destination,
        t.tripDate,
        t.departureTime,
        t.arrivalTime,
        t.actualStatus || '',
        t.actualDepartureTime || '',
        t.actualArrivalTime || '',
        t.confirmedDepartureAt || '',
        t.confirmedDepartureBy || '',
        t.delayMinutes || 0,
        t.notes || '',
        t.deleted ? '1' : '0',
        t.deletedAt || 0,
      ].join('|')
    )
    .sort()
    .join(';');
}

/**
 * Performs per-trip reconciliation and merging between local cache and Firestore (single source of truth).
 *
 * Rules:
 * - Soft-deleted trips (`deleted: true`) always remain deleted and never resurrect.
 * - Per-trip newer `updatedAt` wins automatically (tie goes to Cloud).
 * - Suppresses conflict prompt when:
 *   1. Local has zero active trips (e.g. 0 local vs 5 cloud).
 *   2. Time gap < 5 minutes.
 *   3. Zero same-trip conflicting value edits (`conflictingTrips.length === 0`).
 */
export function analyzeAndMergePerTrip(params: {
  localTrips: Trip[];
  cloudTrips: Trip[];
  localDocMs: number;
  cloudDocMs: number;
  resolutions?: Record<string, 'local' | 'cloud'>;
}): ScheduleReconcileAnalysis {
  const { localTrips, cloudTrips, localDocMs, cloudDocMs, resolutions } = params;

  const effectiveLocalDocMs = localDocMs > 0 ? localDocMs : getMaxTripsTimestampMs(localTrips);
  const effectiveCloudDocMs = cloudDocMs > 0 ? cloudDocMs : getMaxTripsTimestampMs(cloudTrips);

  const cloudById = new Map<string, Trip>();
  const cloudByCanonical = new Map<string, Trip>();
  for (const ct of cloudTrips) {
    if (ct.id) cloudById.set(ct.id, ct);
    const ck = getCanonicalTripKey(ct);
    if (ck !== '|||' && !cloudByCanonical.has(ck)) {
      cloudByCanonical.set(ck, ct);
    }
  }

  const matchedCloudIds = new Set<string>();
  const mergedTrips: Trip[] = [];
  const conflictingTrips: ConflictingTripItem[] = [];

  let onlyInLocal = 0;
  let onlyInCloud = 0;
  let modified = 0;

  for (const lt of localTrips) {
    let ct: Trip | undefined = lt.id ? cloudById.get(lt.id) : undefined;
    if (!ct) {
      const ck = getCanonicalTripKey(lt);
      const canonicalMatch = ck !== '|||' ? cloudByCanonical.get(ck) : undefined;
      if (canonicalMatch && !matchedCloudIds.has(canonicalMatch.id)) {
        ct = canonicalMatch;
      }
    }

    if (!ct) {
      if (lt.deleted !== true) {
        onlyInLocal++;
      }
      mergedTrips.push(lt);
      continue;
    }

    matchedCloudIds.add(ct.id);
    // Align ID to Cloud's authoritative ID
    const normalizedLocal: Trip = lt.id === ct.id ? lt : { ...lt, id: ct.id };
    const localUpdatedAt = getTripTimestampMs(normalizedLocal, effectiveLocalDocMs);
    const cloudUpdatedAt = getTripTimestampMs(ct, effectiveCloudDocMs);

    // Soft-deleted trips stay soft-deleted and never come back
    if (ct.deleted === true || normalizedLocal.deleted === true) {
      const latestDeletedAt = Math.max(
        ct.deletedAt || 0,
        normalizedLocal.deletedAt || 0,
        ct.deleted ? cloudUpdatedAt : 0,
        normalizedLocal.deleted ? localUpdatedAt : 0
      );
      const latestUpdatedAt = Math.max(localUpdatedAt, cloudUpdatedAt, latestDeletedAt);
      const tombstoneBase = normalizedLocal.deleted && localUpdatedAt > cloudUpdatedAt ? normalizedLocal : ct;
      mergedTrips.push({
        ...tombstoneBase,
        id: ct.id,
        deleted: true,
        deletedAt: latestDeletedAt || Date.now(),
        updatedAt: latestUpdatedAt || Date.now(),
      });
      continue;
    }

    const changedFields = diffTripOperationalFields(ct, normalizedLocal);
    if (changedFields.length === 0) {
      mergedTrips.push(localUpdatedAt > cloudUpdatedAt ? normalizedLocal : ct);
      continue;
    }

    modified++;
    const defaultChoice: 'local' | 'cloud' =
      localUpdatedAt > cloudUpdatedAt ? 'local' : 'cloud';
    const explicitChoice = resolutions?.[ct.id] ?? defaultChoice;

    conflictingTrips.push({
      tripId: ct.id,
      tripNumber: ct.tripNumber || normalizedLocal.tripNumber || '',
      busId: ct.busId || normalizedLocal.busId || '',
      tripDate: ct.tripDate || normalizedLocal.tripDate || '',
      routeLabel: `${ct.origin || normalizedLocal.origin} ← ${ct.destination || normalizedLocal.destination}`,
      localTrip: normalizedLocal,
      cloudTrip: ct,
      localUpdatedAt,
      cloudUpdatedAt,
      defaultChoice,
      changedFields,
    });

    mergedTrips.push(explicitChoice === 'local' ? normalizedLocal : ct);
  }

  for (const ct of cloudTrips) {
    if (matchedCloudIds.has(ct.id)) continue;
    if (ct.deleted !== true) {
      onlyInCloud++;
    }
    mergedTrips.push(ct);
  }

  const timeDiffMs =
    effectiveLocalDocMs > 0 && effectiveCloudDocMs > 0
      ? Math.abs(effectiveLocalDocMs - effectiveCloudDocMs)
      : 0;
  const timeDiffMinutes = Math.round(timeDiffMs / 60000);
  const activeLocalCount = filterActiveTrips(localTrips).length;

  const shouldShowConflictModal =
    activeLocalCount > 0 &&
    timeDiffMinutes >= 5 &&
    conflictingTrips.length > 0;

  const recommended: 'local' | 'cloud' =
    effectiveLocalDocMs > effectiveCloudDocMs ? 'local' : 'cloud';

  const cappedMerged = capTripsForCloudStorage(mergedTrips, 10000);
  const needsCloudPush =
    buildFullTripsSignature(cappedMerged) !== buildFullTripsSignature(cloudTrips);

  return {
    mergedTrips: cappedMerged,
    conflictingTrips,
    onlyInLocal,
    onlyInCloud,
    modified,
    timeDiffMinutes,
    shouldShowConflictModal,
    recommended,
    needsCloudPush,
  };
}
