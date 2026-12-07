import { Trip, AppSettings, DataSourceType, RouteSegment, RouteMetaState } from '../types';
import { STATISTICS_CONFIG } from '../config/statisticsConfig';
import {
  DEFAULT_CATEGORIES,
  DEFAULT_CLASSIFICATION_RULES,
  migrateRouteMetaToSplitUmrah,
} from './routeClassifier';

const STORAGE_KEYS = {
  TRIPS: 'smart_bus_fleet_trips_v1',
  SETTINGS: 'smart_bus_fleet_settings_v1',
  DATA_SOURCE: 'smart_bus_fleet_datasource_v1',
  LAST_IMPORT: 'smart_bus_fleet_last_import_v1',
  LAST_MUTATION_MS: 'smart_bus_fleet_last_mutation_ms_v1',
  LAST_CLEAR_MS: 'smart_bus_fleet_last_clear_ms_v1',
  ACK_ALERTS: 'smart_bus_fleet_ack_alerts_v1',
  ARCHIVED_TODAY: 'dmtc_archived_today_v1',
  RESTORED_TRIP_IDS: 'dmtc_restored_trip_ids_v1',
  PENDING_CLOUD_SYNC: 'dmtc_pending_cloud_sync_v1',
  ROUTE_SEGMENTS: 'dmtc_route_segments_cache_v1',
  ROUTE_META: 'dmtc_route_meta_v1',
};

export const DEFAULT_SETTINGS: AppSettings = {
  companyName: 'درة المنورة لنقل الحجاج والمعتمرين',
  dashboardTitle: 'مركز مراقبة وتشغيل الحافلات',
  timeZone: 'Asia/Riyadh',
  language: 'ar',
  tvRotationInterval: 20,
  activeBusLimit: 8,
  simulationSpeed: 1,
  simulationMode: false,
  autoRotateTV: true,
  enabledTVScreens: ['overview', 'movement', 'departures', 'timeline', 'analytics'],
  departureWarningMinutes: 30,
  departureConfirmDeadlineMinutes: 5,
  peakDayThreshold: 35,
  tripTypeColors: {},
  overnightInference: true,
  departureSoundEnabled: false,
};

const IDB_NAME = 'dmtc_fleet_persistence_db';
const IDB_VERSION = 1;
const IDB_STORE = 'schedule_snapshots';
const IDB_ACTIVE_KEY = 'active_schedule';
const IDB_ROUTE_SEGMENTS_KEY = 'active_route_segments';

export function createDefaultRouteMeta(): RouteMetaState {
  return {
    lastImportAt: '',
    lastImportBy: '',
    lastImportFileName: '',
    planningDaysCount: STATISTICS_CONFIG.DEFAULT_PLANNING_DAYS,
    peakSegmentThreshold: STATISTICS_CONFIG.DEFAULT_PEAK_SEGMENT_THRESHOLD,
    categories: DEFAULT_CATEGORIES.map((c) => ({ ...c })),
    classificationRules: DEFAULT_CLASSIFICATION_RULES.map((r) => ({ ...r })),
    importLogs: [],
  };
}

export interface LocalScheduleSnapshot {
  trips: Trip[];
  source: DataSourceType;
  lastMutationMs: number;
  storageOrigin: 'indexeddb' | 'localstorage';
}

function openPersistenceDB(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(IDB_NAME, IDB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveTripsToIndexedDB(
  trips: Trip[],
  source: DataSourceType,
  mutationMs: number
): Promise<void> {
  const db = await openPersistenceDB();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.put(
        {
          trips,
          source,
          lastMutationMs: mutationMs,
        },
        IDB_ACTIVE_KEY
      );
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
      tx.onabort = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function loadTripsFromIndexedDB(): Promise<LocalScheduleSnapshot | null> {
  const db = await openPersistenceDB();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(IDB_ACTIVE_KEY);
      req.onsuccess = () => {
        const val = req.result as
          | { trips?: unknown; source?: DataSourceType; lastMutationMs?: number }
          | undefined;
        db.close();
        if (val && Array.isArray(val.trips)) {
          resolve({
            trips: val.trips as Trip[],
            source: val.source === 'demo' ? 'demo' : 'scheduled',
            lastMutationMs: typeof val.lastMutationMs === 'number' ? val.lastMutationMs : 0,
            storageOrigin: 'indexeddb',
          });
        } else {
          resolve(null);
        }
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

export async function clearTripsFromIndexedDB(): Promise<void> {
  const db = await openPersistenceDB();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(IDB_ACTIVE_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export function saveTripsToStorage(
  trips: Trip[],
  source: DataSourceType,
  options?: { mutationMs?: number }
): void {
  const mutationMs = options?.mutationMs ?? Date.now();
  try {
    // Keep full dataset in IndexedDB always; cap localStorage fallback safely if > 1500 rows
    const lsTrips = trips.length > 1500 ? trips.slice(0, 1500) : trips;
    localStorage.setItem(STORAGE_KEYS.TRIPS, JSON.stringify(lsTrips));
    localStorage.setItem(STORAGE_KEYS.DATA_SOURCE, source);
    localStorage.setItem(STORAGE_KEYS.LAST_IMPORT, new Date(mutationMs).toISOString());
    localStorage.setItem(STORAGE_KEYS.LAST_MUTATION_MS, String(mutationMs));
    if (trips.length > 0) {
      localStorage.removeItem(STORAGE_KEYS.LAST_CLEAR_MS);
    }
  } catch (err) {
    console.warn('localStorage quota fallback to IndexedDB:', err);
  }
  void saveTripsToIndexedDB(trips, source, mutationMs);
}

export async function loadBestLocalSnapshot(): Promise<LocalScheduleSnapshot | null> {
  const ls = loadTripsFromStorage();
  const idb = await loadTripsFromIndexedDB();

  const lsSnapshot: LocalScheduleSnapshot | null =
    ls.trips !== null
      ? {
          trips: ls.trips,
          source: ls.source,
          lastMutationMs: ls.lastMutationMs,
          storageOrigin: 'localstorage',
        }
      : null;

  if (idb && lsSnapshot) {
    // Prefer IndexedDB if it has a newer/equal timestamp with more trips or holds trips when localStorage is empty
    if (idb.lastMutationMs > lsSnapshot.lastMutationMs) {
      return idb;
    }
    if (idb.lastMutationMs === lsSnapshot.lastMutationMs && idb.trips.length >= lsSnapshot.trips.length) {
      return idb;
    }
    if (lsSnapshot.trips.length === 0 && idb.trips.length > 0 && getExplicitClearMsFromStorage() === 0) {
      return idb;
    }
    return lsSnapshot;
  }

  return idb || lsSnapshot;
}

export function loadTripsFromStorage(): {
  trips: Trip[] | null;
  source: DataSourceType;
  lastImport: string | null;
  lastMutationMs: number;
} {
  try {
    const rawTrips = localStorage.getItem(STORAGE_KEYS.TRIPS);
    const source = (localStorage.getItem(STORAGE_KEYS.DATA_SOURCE) as DataSourceType) || 'scheduled';
    const lastImport = localStorage.getItem(STORAGE_KEYS.LAST_IMPORT);
    const rawMutationMs = localStorage.getItem(STORAGE_KEYS.LAST_MUTATION_MS);
    const lastMutationMs = rawMutationMs ? Number(rawMutationMs) || 0 : 0;

    if (rawTrips) {
      const parsed: unknown = JSON.parse(rawTrips);
      if (Array.isArray(parsed)) {
        return { trips: parsed as Trip[], source, lastImport, lastMutationMs };
      }
    }
  } catch (err) {
    console.error('Failed to load trips from localStorage:', err);
  }

  return { trips: null, source: 'scheduled', lastImport: null, lastMutationMs: 0 };
}

export function saveArchivedTodayToStorage(dateStr: string, trips: Trip[]): void {
  try {
    localStorage.setItem(STORAGE_KEYS.ARCHIVED_TODAY, JSON.stringify({ dateStr, trips }));
  } catch (err) {
    console.error('Failed to save archived today trips:', err);
  }
}

export function loadArchivedTodayFromStorage(expectedDateStr: string): Trip[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.ARCHIVED_TODAY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (parsed && parsed.dateStr === expectedDateStr && Array.isArray(parsed.trips)) {
      return parsed.trips as Trip[];
    }
  } catch {
    // ignore storage errors
  }
  return [];
}

export function saveRestoredTripIdsToStorage(ids: string[]): void {
  try {
    localStorage.setItem(STORAGE_KEYS.RESTORED_TRIP_IDS, JSON.stringify(ids));
  } catch {
    // ignore storage errors
  }
}

export function loadRestoredTripIdsFromStorage(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.RESTORED_TRIP_IDS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function saveSettingsToStorage(settings: AppSettings): void {
  try {
    localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(settings));
  } catch (err) {
    console.error('Failed to save settings:', err);
  }
}

export function loadSettingsFromStorage(): AppSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.SETTINGS);
    if (raw) {
      return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
    }
  } catch (err) {
    console.error('Failed to load settings:', err);
  }
  return DEFAULT_SETTINGS;
}

export function saveAcknowledgedAlerts(alertIds: string[]): void {
  try {
    localStorage.setItem(STORAGE_KEYS.ACK_ALERTS, JSON.stringify(alertIds));
  } catch (err) {
    console.error('Failed to save alerts:', err);
  }
}

export function loadAcknowledgedAlerts(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.ACK_ALERTS);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function markExplicitClearInStorage(clearMs: number = Date.now()): void {
  try {
    localStorage.setItem(STORAGE_KEYS.LAST_CLEAR_MS, String(clearMs));
  } catch {
    // ignore storage errors
  }
}

export function getExplicitClearMsFromStorage(): number {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.LAST_CLEAR_MS);
    return raw ? Number(raw) || 0 : 0;
  } catch {
    return 0;
  }
}

export function setPendingCloudSyncFlag(pending: boolean): void {
  try {
    if (pending) {
      localStorage.setItem(STORAGE_KEYS.PENDING_CLOUD_SYNC, String(Date.now()));
    } else {
      localStorage.removeItem(STORAGE_KEYS.PENDING_CLOUD_SYNC);
    }
  } catch {
    // ignore storage errors
  }
}

export function hasPendingCloudSyncFlag(): boolean {
  try {
    return Boolean(localStorage.getItem(STORAGE_KEYS.PENDING_CLOUD_SYNC));
  } catch {
    return false;
  }
}

export function clearSavedData(): void {
  try {
    localStorage.removeItem(STORAGE_KEYS.TRIPS);
    localStorage.removeItem(STORAGE_KEYS.DATA_SOURCE);
    localStorage.removeItem(STORAGE_KEYS.LAST_IMPORT);
    localStorage.removeItem(STORAGE_KEYS.LAST_MUTATION_MS);
    localStorage.removeItem(STORAGE_KEYS.ACK_ALERTS);
    localStorage.removeItem(STORAGE_KEYS.ARCHIVED_TODAY);
    localStorage.removeItem(STORAGE_KEYS.RESTORED_TRIP_IDS);
    localStorage.removeItem(STORAGE_KEYS.PENDING_CLOUD_SYNC);
  } catch (err) {
    console.error('Failed to clear trips:', err);
  }
  void clearTripsFromIndexedDB();
}

/**
 * Exports current trips to CSV with Arabic UTF-8 BOM so Excel opens it cleanly
 */
export function exportTripsToCSV(trips: Trip[], filename: string = 'bus_schedule_export.csv'): void {
  const headers = [
    'رقم الرحلة',
    'رقم الحافلة',
    'اسم السائق',
    'نقطة الانطلاق',
    'الوجهة',
    'تاريخ الرحلة',
    'وقت الانطلاق',
    'وقت الوصول',
    'المسار',
    'عدد الركاب',
    'الحالة',
    'ملاحظات',
  ];

  const rows = trips.map(t => [
    `"${t.tripNumber || ''}"`,
    `"${t.busId || ''}"`,
    `"${t.driverName || ''}"`,
    `"${t.origin || ''}"`,
    `"${t.destination || ''}"`,
    `"${t.tripDate || ''}"`,
    `"${t.departureTime || ''}"`,
    `"${t.arrivalTime || ''}"`,
    `"${t.route || ''}"`,
    t.passengerCount || 0,
    `"${t.status}"`,
    `"${(t.notes || '').replace(/"/g, '""')}"`,
  ]);

  const csvContent = '\uFEFF' + [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export async function saveRouteSegmentsToLocal(segments: RouteSegment[]): Promise<void> {
  try {
    // Cache up to 1500 segments synchronously in localStorage for instant paint; full list goes into IndexedDB
    const lsSlice = segments.length > 1500 ? segments.slice(0, 1500) : segments;
    localStorage.setItem(STORAGE_KEYS.ROUTE_SEGMENTS, JSON.stringify(lsSlice));
  } catch (err) {
    console.warn('localStorage route_segments cache fallback to IndexedDB:', err);
  }

  const db = await openPersistenceDB();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put({ segments }, IDB_ROUTE_SEGMENTS_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
      tx.onabort = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function loadRouteSegmentsFromLocal(): Promise<RouteSegment[]> {
  const db = await openPersistenceDB();
  if (db) {
    const idbList = await new Promise<RouteSegment[] | null>((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const req = tx.objectStore(IDB_STORE).get(IDB_ROUTE_SEGMENTS_KEY);
        req.onsuccess = () => {
          const val = req.result as { segments?: unknown } | undefined;
          db.close();
          if (val && Array.isArray(val.segments)) {
            resolve(val.segments as RouteSegment[]);
          } else {
            resolve(null);
          }
        };
        req.onerror = () => {
          db.close();
          resolve(null);
        };
      } catch {
        db.close();
        resolve(null);
      }
    });
    if (idbList) return idbList;
  }

  try {
    const raw = localStorage.getItem(STORAGE_KEYS.ROUTE_SEGMENTS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed as RouteSegment[];
    }
  } catch {
    // ignore storage read errors
  }
  return [];
}

export function saveRouteMetaToStorage(meta: RouteMetaState): void {
  try {
    localStorage.setItem(STORAGE_KEYS.ROUTE_META, JSON.stringify(meta));
  } catch (err) {
    console.warn('Failed to save route_meta to localStorage:', err);
  }
}

export function loadRouteMetaFromStorage(): RouteMetaState {
  const defaults = createDefaultRouteMeta();
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.ROUTE_META);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<RouteMetaState>;
      const loaded: RouteMetaState = {
        ...defaults,
        ...parsed,
        categories:
          Array.isArray(parsed.categories) && parsed.categories.length > 0
            ? parsed.categories
            : defaults.categories,
        classificationRules:
          Array.isArray(parsed.classificationRules) && parsed.classificationRules.length > 0
            ? parsed.classificationRules
            : defaults.classificationRules,
        importLogs: Array.isArray(parsed.importLogs) ? parsed.importLogs : [],
      };
      const { meta: migratedMeta, migrated } = migrateRouteMetaToSplitUmrah(loaded);
      if (migrated) {
        saveRouteMetaToStorage(migratedMeta);
      }
      return migratedMeta;
    }
  } catch (err) {
    console.warn('Failed to load route_meta from localStorage:', err);
  }
  return defaults;
}

