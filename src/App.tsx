import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  Trip,
  TripStatus,
  AppSettings,
  DataSourceType,
  OperationalAlert,
  ColumnMapping,
  RouteSegment,
  RouteMetaState,
  ImportLogEntry,
} from './types';
import {
  saveTripsToStorage,
  loadTripsFromStorage,
  loadBestLocalSnapshot,
  loadSettingsFromStorage,
  saveSettingsToStorage,
  clearSavedData,
  DEFAULT_SETTINGS,
  loadAcknowledgedAlerts,
  saveAcknowledgedAlerts,
  saveArchivedTodayToStorage,
  loadArchivedTodayFromStorage,
  saveRestoredTripIdsToStorage,
  loadRestoredTripIdsFromStorage,
  markExplicitClearInStorage,
  getExplicitClearMsFromStorage,
  setPendingCloudSyncFlag,
  hasPendingCloudSyncFlag,
  saveRouteSegmentsToLocal,
  loadRouteSegmentsFromLocal,
  saveRouteMetaToStorage,
  loadRouteMetaFromStorage,
} from './services/storageService';
import { reclassifySegments, normalizeRouteSegmentId } from './services/routeClassifier';
import { UpsertPreviewResult } from './services/routeExcelParser';
import {
  analyzeAndMergePerTrip,
  buildFullTripsSignature,
  capTripsForCloudStorage,
  filterActiveTrips,
  softDeleteTrips,
  stampTripsMetadata,
} from './services/syncEngine';
import {
  computeAllTripsRuntime,
  calculateFleetKPIs,
  hasTripDeparted,
} from './services/scheduleEngine';
import { detectConflictsAndGenerateAlerts } from './services/conflictDetector';
import { mergeTrips, MergeTripsMode, MergeTripsResult } from './services/excelParser';
import { Header } from './components/Header';
import { Sidebar } from './components/Sidebar';
import { KPICards } from './components/KPICards';
import { AnimatedBusMovementCenter } from './components/AnimatedBusMovementCenter';
import { UpcomingDeparturesBoard } from './components/UpcomingDeparturesBoard';
import { BottomPanels, TodayStatusCard } from './components/BottomPanels';
import { CityRouteMap } from './components/CityRouteMap';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  X,
} from 'lucide-react';
import { DailyTripTimeline } from './components/DailyTripTimeline';
import { OperationalAnalytics } from './components/OperationalAnalytics';
import { AlertCenter } from './components/AlertCenter';
import { ExcelImportModal } from './components/ExcelImportModal';
import { RouteExcelImportModal } from './components/RouteExcelImportModal';
import { SettingsModal, SettingsTabId } from './components/SettingsModal';
import { TripDetailDrawer } from './components/TripDetailDrawer';
import { generateDemoTrips } from './services/demoData';
import { LoginPage } from './components/LoginPage';
import { UserManagementPanel } from './components/UserManagementPanel';
import { DelayedTripsDrawer } from './components/DelayedTripsDrawer';
import { LiveTripStartBanner } from './components/LiveTripStartBanner';
import { DashboardAlertsStrip } from './components/DashboardAlertsStrip';
import { DepartureDueBanner } from './components/DepartureDueBanner';
import { StatisticsDashboard } from './components/StatisticsDashboard';
import { SyncConflictModal, SyncConflictData } from './components/SyncConflictModal';
import { DepartureToast, DepartureToastItem } from './components/DepartureToast';
import { DEPARTURE_LIFECYCLE_CONFIG } from './config/departuresConfig';
import { playSoftDepartureChime } from './services/soundService';
import {
  formatUnifiedTime,
  getOperationalDateString,
  buildTripDateTimes,
} from './services/dateTimeUtils';
import {
  AppUser,
  BOOTSTRAPPED_GM_EMAIL,
  fetchOrBootstrapUserProfile,
  logoutUser,
  isAuthTransitionInProgress,
  archiveFinishedTripsAuto,
  saveActiveScheduleToCloud,
  subscribeToActiveSchedule,
  fetchCloudActiveSchedule,
  fetchTodayAutoArchivedTrips,
  savePreReplaceBackupToCloud,
  fetchLatestBackupSnapshotFromCloud,
  fetchTeamSettingsFromCloud,
  saveTeamSettingsToCloud,
  upsertRouteSegmentsToCloud,
  fetchRouteSegmentsFromCloud,
  fetchRouteMetaFromCloud,
  saveRouteMetaToCloud,
  subscribeToRouteMeta,
  auth,
  db,
} from './services/firebase';
import { onAuthStateChanged } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';

export default function App() {
  // 1. Settings state
  const [settings, setSettings] = useState<AppSettings>(() => {
    const loaded = loadSettingsFromStorage();
    return {
      ...loaded,
      companyName: 'درة المنورة لنقل الحجاج والمعتمرين',
      dashboardTitle: 'مكتب التشغيل والعمليات',
    };
  });

  // 2. Trips data: restore from localStorage on page reload / reopen
  const initialStorageRef = useRef<ReturnType<typeof loadTripsFromStorage> | null>(null);
  if (initialStorageRef.current === null) {
    initialStorageRef.current = loadTripsFromStorage();
  }

  const [rawTrips, setRawTrips] = useState<Trip[]>(() => initialStorageRef.current?.trips ?? []);
  const [dataSource, setDataSource] = useState<DataSourceType>(
    () => initialStorageRef.current?.source ?? 'scheduled'
  );
  const lastLocalMutationMsRef = useRef<number>(initialStorageRef.current?.lastMutationMs ?? 0);
  const rawTripsRef = useRef<Trip[]>(rawTrips);
  rawTripsRef.current = rawTrips;
  const dataSourceRef = useRef<DataSourceType>(dataSource);
  dataSourceRef.current = dataSource;

  const [ackAlertIds, setAckAlertIds] = useState<string[]>(() => loadAcknowledgedAlerts());
  const [archivedTodayDate, setArchivedTodayDate] = useState<string>(() =>
    getOperationalDateString(new Date(), loadedSettingsTimeZone())
  );
  const [archivedTodayTrips, setArchivedTodayTrips] = useState<Trip[]>(() =>
    loadArchivedTodayFromStorage(getOperationalDateString(new Date(), loadedSettingsTimeZone()))
  );
  const archivedTodayTripsRef = useRef<Trip[]>(archivedTodayTrips);
  archivedTodayTripsRef.current = archivedTodayTrips;
  const [autoArchiveNotice, setAutoArchiveNotice] = useState<{
    count: number;
    timestamp: number;
  } | null>(null);
  const restoredTripIdsRef = useRef<Set<string>>(new Set(loadRestoredTripIdsFromStorage()));
  const isAutoArchivingRef = useRef<boolean>(false);
  const [syncConflict, setSyncConflict] = useState<SyncConflictData | null>(null);
  const [isApplyingSyncChoice, setIsApplyingSyncChoice] = useState<boolean>(false);
  const syncConflictRef = useRef<SyncConflictData | null>(syncConflict);
  syncConflictRef.current = syncConflict;
  const startupReconcileDoneRef = useRef<boolean>(false);

  function loadedSettingsTimeZone(): string {
    return settings.timeZone || 'Asia/Riyadh';
  }

  // 3. Live Clock (ticks every second + immediate refresh on focus/visibility)
  const [currentTime, setCurrentTime] = useState<Date>(new Date());

  // 3b. Route Segments & Meta State for Statistics & Planning Dashboard
  const [routeSegments, setRouteSegments] = useState<RouteSegment[]>([]);
  const routeSegmentsRef = useRef<RouteSegment[]>(routeSegments);
  routeSegmentsRef.current = routeSegments;
  const [routeMeta, setRouteMeta] = useState<RouteMetaState>(() => loadRouteMetaFromStorage());
  const routeMetaRef = useRef<RouteMetaState>(routeMeta);
  routeMetaRef.current = routeMeta;

  // 0. User Authentication via Firebase Auth & Firestore
  const [currentUser, setCurrentUser] = useState<AppUser | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [authError, setAuthError] = useState<string | null>(null);

  // Dark / Light mode toggle state persisted in localStorage
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem('dmtc_theme_mode') === 'dark';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', isDark);
    root.classList.toggle('light', !isDark);
    try {
      localStorage.setItem('dmtc_theme_mode', isDark ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }, [isDark]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (isAuthTransitionInProgress()) {
        return;
      }

      if (!fbUser) {
        setCurrentUser(null);
        setAuthLoading(false);
        return;
      }

      try {
        const profile = await fetchOrBootstrapUserProfile(fbUser);
        if (profile) {
          setCurrentUser(profile);
          setAuthError(null);
        } else {
          setCurrentUser(null);
          setAuthError('هذا الحساب غير مفعل أو تم حذفه من قبل المدير العام.');
        }
      } catch (err) {
        console.error('Auth profile error:', err);
        setCurrentUser(null);
      } finally {
        setAuthLoading(false);
      }
    });
    return () => unsubscribe();
  }, []);

  // Monitor current user's live Firestore profile for deactivation, deletion, or role changes
  useEffect(() => {
    if (!currentUser?.uid) return;

    const isBootstrappedGM =
      (currentUser.email || '').toLowerCase() === BOOTSTRAPPED_GM_EMAIL.toLowerCase() &&
      auth.currentUser?.emailVerified === true;
    if (isBootstrappedGM) {
      return;
    }

    const unsubscribe = onSnapshot(
      doc(db, 'users', currentUser.uid),
      (snap) => {
        if (snap.metadata.fromCache || snap.metadata.hasPendingWrites) {
          return;
        }

        if (!snap.exists()) {
          console.warn('User session terminated: Firestore user profile document does not exist.', {
            uid: currentUser.uid,
          });
          logoutUser();
          clearSavedData();
          restoredTripIdsRef.current.clear();
          setRawTrips([]);
          setArchivedTodayTrips([]);
          setAutoArchiveNotice(null);
          setAckAlertIds([]);
          setCurrentUser(null);
          setActiveTab('statistics');
          setAuthError('تم تعطيل حسابك أو حذفه، أو تغيّرت صلاحياتك. يرجى تسجيل الدخول مجددًا.');
          return;
        }

        const data = snap.data();
        const isDeactivated = data.isActive === false;
        const isRoleChanged = typeof data.role === 'string' && data.role !== currentUser.role;

        if (isDeactivated || isRoleChanged) {
          console.warn(
            isDeactivated
              ? 'User session terminated: account isActive is false.'
              : 'User session terminated: user role changed in Firestore.',
            {
              uid: currentUser.uid,
              isActive: data.isActive,
              firestoreRole: data.role,
              currentRole: currentUser.role,
            }
          );
          logoutUser();
          clearSavedData();
          restoredTripIdsRef.current.clear();
          setRawTrips([]);
          setArchivedTodayTrips([]);
          setAutoArchiveNotice(null);
          setAckAlertIds([]);
          setCurrentUser(null);
          setActiveTab('statistics');
          setAuthError('تم تعطيل حسابك أو تغيير صلاحياتك. يرجى تسجيل الدخول مجددًا.');
        }
      },
      (error) => {
        console.warn('User profile listener warning:', error);
      }
    );
    return () => unsubscribe();
  }, [currentUser?.uid, currentUser?.email, currentUser?.role]);

  // 4. Navigation & Modals
  const [activeTab, setActiveTab] = useState<string>('statistics');
  const [isImportModalOpen, setIsImportModalOpen] = useState<boolean>(false);
  const [isRouteImportModalOpen, setIsRouteImportModalOpen] = useState<boolean>(false);
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState<boolean>(false);
  const [settingsInitialTab, setSettingsInitialTab] = useState<SettingsTabId>('general');
  const [isDelayedDrawerOpen, setIsDelayedDrawerOpen] = useState<boolean>(false);
  const [selectedTrip, setSelectedTrip] = useState<Trip | null>(null);
  const [showMoreDashboard, setShowMoreDashboard] = useState<boolean>(false);
  const [dashboardMovementView, setDashboardMovementView] = useState<'list' | 'map'>('list');
  const [isMapExpanded, setIsMapExpanded] = useState<boolean>(false);
  const [dataSyncError, setDataSyncError] = useState<string | null>(null);
  const [isRetryingSync, setIsRetryingSync] = useState<boolean>(false);

  // Live Clock loop + immediate sync on window focus / tab visibility
  useEffect(() => {
    const tick = () => setCurrentTime(new Date());
    const timer = setInterval(tick, 1000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') tick();
    };
    window.addEventListener('focus', tick);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', tick);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  // Hydrate RouteSegments from IndexedDB / localStorage on mount and reclassify with latest rules
  useEffect(() => {
    void loadRouteSegmentsFromLocal().then((localList) => {
      if (localList.length > 0 && routeSegmentsRef.current.length === 0) {
        const { nextSegments, changedSegments } = reclassifySegments(
          localList,
          routeMetaRef.current.classificationRules
        );
        setRouteSegments(nextSegments);
        if (changedSegments.length > 0) {
          void saveRouteSegmentsToLocal(nextSegments);
        }
      }
    });
  }, []);

  // Active (non soft-deleted) trips displayed in the UI
  const activeRawTrips = useMemo(() => filterActiveTrips(rawTrips), [rawTrips]);

  // Conflict Detection and Alert Generation (only on non-deleted active trips)
  const { tripsWithConflicts, alerts: rawAlerts } = useMemo(() => {
    return detectConflictsAndGenerateAlerts(
      activeRawTrips,
      currentTime,
      settings.departureWarningMinutes,
      settings.departureConfirmDeadlineMinutes ?? 5
    );
  }, [
    activeRawTrips,
    currentTime,
    settings.departureWarningMinutes,
    settings.departureConfirmDeadlineMinutes,
  ]);

  const alerts: OperationalAlert[] = useMemo(() => {
    return rawAlerts.map((a) => ({
      ...a,
      acknowledged: ackAlertIds.includes(a.id),
    }));
  }, [rawAlerts, ackAlertIds]);

  // Operational date string (00:00 AM to 00:00 midnight)
  const currentOperationalDate = useMemo(
    () => getOperationalDateString(currentTime, settings.timeZone),
    [currentTime, settings.timeZone]
  );

  const persistActiveTrips = useCallback(
    (
      nextTrips: Trip[],
      source: DataSourceType,
      options?: { syncCloud?: boolean; mutationMs?: number }
    ) => {
      const nowMs = options?.mutationMs ?? Date.now();
      const capped = capTripsForCloudStorage(nextTrips, 10000);
      lastLocalMutationMsRef.current = nowMs;
      saveTripsToStorage(capped, source, { mutationMs: nowMs });
      if (options?.syncCloud === false || !currentUser?.uid) return;

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setPendingCloudSyncFlag(true);
        return;
      }

      setPendingCloudSyncFlag(true);
      void saveActiveScheduleToCloud({
        trips: capped,
        dataSource: source,
        updatedByName: currentUser.displayName,
        onError: () => {
          setPendingCloudSyncFlag(true);
          setDataSyncError('تم حفظ التعديلات محلياً — تعذر الاتصال بالسحابة، ستُدمج تلقائياً عند عودة الاتصال.');
        },
      }).then((ok) => {
        if (ok) {
          setPendingCloudSyncFlag(false);
          setDataSyncError(null);
        }
      });
    },
    [currentUser?.uid, currentUser?.displayName]
  );

  const handleRetryDataSync = useCallback(async () => {
    if (isRetryingSync || !currentUser?.uid) return;
    setIsRetryingSync(true);
    let hadFetchError = false;
    try {
      const cloudSnapshot = await fetchCloudActiveSchedule({
        onError: () => {
          hadFetchError = true;
        },
      });
      if (hadFetchError) {
        setDataSyncError('تعذر تحديث البيانات، إعادة المحاولة...');
        return;
      }
      setDataSyncError(null);

      const localTrips = rawTripsRef.current;
      const localMs = lastLocalMutationMsRef.current;

      if (!cloudSnapshot) {
        if (localTrips.length > 0) {
          const ok = await saveActiveScheduleToCloud({
            trips: localTrips,
            dataSource: dataSourceRef.current,
            updatedByName: currentUser.displayName,
          });
          if (ok) setPendingCloudSyncFlag(false);
        }
        return;
      }

      if (cloudSnapshot.fromCache) return;

      const analysis = analyzeAndMergePerTrip({
        localTrips,
        cloudTrips: cloudSnapshot.trips,
        localDocMs: localMs,
        cloudDocMs: cloudSnapshot.updatedAtMs,
      });

      if (hasPendingCloudSyncFlag() && analysis.shouldShowConflictModal) {
        setSyncConflict({
          local: {
            trips: localTrips,
            source: dataSourceRef.current,
            updatedAtMs: localMs,
            storageOrigin: 'localstorage',
          },
          cloud: {
            trips: cloudSnapshot.trips,
            source: cloudSnapshot.dataSource,
            updatedAtMs: cloudSnapshot.updatedAtMs,
            updatedByName: cloudSnapshot.updatedByName,
          },
          recommended: analysis.recommended,
          conflictingTrips: analysis.conflictingTrips,
          diffStats: {
            onlyInLocal: analysis.onlyInLocal,
            onlyInCloud: analysis.onlyInCloud,
            modified: analysis.modified,
            timeDiffMinutes: analysis.timeDiffMinutes,
          },
        });
        return;
      }

      const resolvedSource: DataSourceType =
        filterActiveTrips(localTrips).length === 0 && filterActiveTrips(cloudSnapshot.trips).length > 0
          ? cloudSnapshot.dataSource
          : analysis.recommended === 'local'
          ? dataSourceRef.current
          : cloudSnapshot.dataSource;

      const nextMs = Math.max(localMs, cloudSnapshot.updatedAtMs) || Date.now();
      lastLocalMutationMsRef.current = nextMs;
      saveTripsToStorage(analysis.mergedTrips, resolvedSource, { mutationMs: nextMs });
      setDataSource(resolvedSource);
      setRawTrips(analysis.mergedTrips);

      if (analysis.needsCloudPush) {
        const ok = await saveActiveScheduleToCloud({
          trips: analysis.mergedTrips,
          dataSource: resolvedSource,
          updatedByName: currentUser.displayName,
        });
        if (ok) setPendingCloudSyncFlag(false);
      } else {
        setPendingCloudSyncFlag(false);
      }
    } finally {
      setIsRetryingSync(false);
    }
  }, [currentUser?.uid, currentUser?.displayName, isRetryingSync]);

  // Automatic merge & push when browser returns online
  useEffect(() => {
    const handleOnlineReconnect = () => {
      if (currentUser?.uid) {
        void handleRetryDataSync();
      }
    };
    window.addEventListener('online', handleOnlineReconnect);
    return () => window.removeEventListener('online', handleOnlineReconnect);
  }, [currentUser?.uid, handleRetryDataSync]);

  // Startup reconciliation (Firestore as single source of truth) + real-time onSnapshot sync
  useEffect(() => {
    if (!currentUser?.uid) {
      startupReconcileDoneRef.current = false;
      setSyncConflict(null);
      return;
    }

    let isCancelled = false;
    startupReconcileDoneRef.current = false;

    void fetchTeamSettingsFromCloud().then((cloudSettings) => {
      if (isCancelled || !cloudSettings) return;
      setSettings((prev) => {
        const next: AppSettings = {
          ...prev,
          peakDayThreshold: cloudSettings.peakDayThreshold,
          departureConfirmDeadlineMinutes: cloudSettings.departureConfirmDeadlineMinutes,
          tripTypeColors: {
            ...(prev.tripTypeColors || {}),
            ...(cloudSettings.tripTypeColors || {}),
          },
        };
        saveSettingsToStorage(next);
        return next;
      });
    });

    // Hydrate RouteMeta + RouteSegments from Firestore and automatically reclassify stored segments
    void Promise.all([fetchRouteMetaFromCloud(), fetchRouteSegmentsFromCloud()])
      .then(([cloudMeta, cloudSegments]) => {
        if (isCancelled) return;
        const effectiveMeta = cloudMeta || routeMetaRef.current;
        if (cloudMeta) {
          setRouteMeta(cloudMeta);
          saveRouteMetaToStorage(cloudMeta);
        }

        if (cloudSegments.length > 0) {
          const { nextSegments, changedSegments } = reclassifySegments(
            cloudSegments,
            effectiveMeta.classificationRules
          );
          setRouteSegments(nextSegments);
          void saveRouteSegmentsToLocal(nextSegments);
          if (changedSegments.length > 0) {
            void upsertRouteSegmentsToCloud(changedSegments).catch((err) => {
              console.warn('Auto-reclassify cloud sync warning:', err);
            });
          }
        } else if (routeSegmentsRef.current.length > 0) {
          const { nextSegments, changedSegments } = reclassifySegments(
            routeSegmentsRef.current,
            effectiveMeta.classificationRules
          );
          if (changedSegments.length > 0) {
            setRouteSegments(nextSegments);
            void saveRouteSegmentsToLocal(nextSegments);
          }
        }
      })
      .catch((err) => {
        console.warn('Route segments cloud fetch warning:', err);
      });

    const unsubscribeRouteMeta = subscribeToRouteMeta(
      (cloudMeta) => {
        if (isCancelled) return;
        const prevImportAt = routeMetaRef.current.lastImportAt;
        setRouteMeta(cloudMeta);
        saveRouteMetaToStorage(cloudMeta);
        if (cloudMeta.lastImportAt && cloudMeta.lastImportAt !== prevImportAt) {
          void fetchRouteSegmentsFromCloud()
            .then((latest) => {
              if (!isCancelled && latest.length > 0) {
                const { nextSegments, changedSegments } = reclassifySegments(
                  latest,
                  cloudMeta.classificationRules
                );
                setRouteSegments(nextSegments);
                void saveRouteSegmentsToLocal(nextSegments);
                if (changedSegments.length > 0) {
                  void upsertRouteSegmentsToCloud(changedSegments).catch(() => {});
                }
              }
            })
            .catch(() => {});
        } else if (routeSegmentsRef.current.length > 0) {
          const { nextSegments, changedSegments } = reclassifySegments(
            routeSegmentsRef.current,
            cloudMeta.classificationRules
          );
          if (changedSegments.length > 0) {
            setRouteSegments(nextSegments);
            void saveRouteSegmentsToLocal(nextSegments);
          }
        }
      },
      (err) => {
        console.warn('Route meta listener warning:', err);
      }
    );

    void fetchTodayAutoArchivedTrips(currentOperationalDate).then((cloudArchived) => {
      if (isCancelled || cloudArchived.length === 0) return;
      setArchivedTodayTrips((prev) => {
        const seen = new Set(
          prev.map((x) => `${x.tripNumber}|${x.tripDate}|${x.departureTime}|${x.busId}`)
        );
        const additions = cloudArchived.filter(
          (x) => !seen.has(`${x.tripNumber}|${x.tripDate}|${x.departureTime}|${x.busId}`)
        );
        if (additions.length === 0) return prev;
        const next = [...prev, ...additions];
        saveArchivedTodayToStorage(currentOperationalDate, next);
        return next;
      });
    });

    const runStartupReconciliation = async () => {
      let cloudFetchFailed = false;
      const [bestLocal, cloudSnapshot] = await Promise.all([
        loadBestLocalSnapshot(),
        fetchCloudActiveSchedule({
          onError: () => {
            cloudFetchFailed = true;
          },
        }),
      ]);
      if (isCancelled) return;

      if (cloudFetchFailed) {
        setDataSyncError('تعذر الاتصال بالخادم، تم تحميل النسخة المحلية المؤقتة.');
      } else {
        setDataSyncError(null);
      }

      // Hydrate from IndexedDB immediately if IndexedDB holds newer local cache
      if (
        bestLocal &&
        bestLocal.storageOrigin === 'indexeddb' &&
        (bestLocal.lastMutationMs > lastLocalMutationMsRef.current ||
          (rawTripsRef.current.length === 0 && bestLocal.trips.length > 0))
      ) {
        lastLocalMutationMsRef.current = bestLocal.lastMutationMs || Date.now();
        saveTripsToStorage(bestLocal.trips, bestLocal.source, {
          mutationMs: lastLocalMutationMsRef.current,
        });
        setDataSource(bestLocal.source);
        setRawTrips(bestLocal.trips);
      }

      const explicitClearMs = getExplicitClearMsFromStorage();
      const localTrips = bestLocal?.trips ?? [];
      const localMs = bestLocal?.lastMutationMs ?? 0;
      const localSource = bestLocal?.source ?? dataSourceRef.current;
      const localOrigin = bestLocal?.storageOrigin ?? 'localstorage';
      const activeLocalCount = filterActiveTrips(localTrips).length;
      const hasPendingOffline = hasPendingCloudSyncFlag();

      // Case 1: No cloud document exists yet
      if (!cloudSnapshot) {
        if (localTrips.length > 0) {
          const stampedLocal = stampTripsMetadata(localTrips, {
            nowMs: localMs || Date.now(),
            updatedBy: currentUser.uid,
          });
          setRawTrips(stampedLocal);
          saveTripsToStorage(stampedLocal, localSource, {
            mutationMs: localMs || Date.now(),
          });
          void saveActiveScheduleToCloud({
            trips: stampedLocal,
            dataSource: localSource,
            updatedByName: currentUser.displayName,
          }).then((ok) => {
            if (ok) setPendingCloudSyncFlag(false);
          });
        }
        startupReconcileDoneRef.current = true;
        return;
      }

      // Case 2: Both empty
      if (localTrips.length === 0 && cloudSnapshot.trips.length === 0) {
        setPendingCloudSyncFlag(false);
        startupReconcileDoneRef.current = true;
        return;
      }

      // Case 3: Remote user explicitly cleared an empty schedule later (legacy empty doc check)
      if (
        cloudSnapshot.trips.length === 0 &&
        activeLocalCount > 0 &&
        !hasPendingOffline &&
        cloudSnapshot.updatedAtMs > localMs + 5000 &&
        cloudSnapshot.updatedBy !== currentUser.uid
      ) {
        lastLocalMutationMsRef.current = cloudSnapshot.updatedAtMs;
        saveTripsToStorage([], cloudSnapshot.dataSource, {
          mutationMs: cloudSnapshot.updatedAtMs,
        });
        setDataSource(cloudSnapshot.dataSource);
        setRawTrips([]);
        startupReconcileDoneRef.current = true;
        return;
      }

      // Case 4: Per-trip reconciliation (Firestore is single source of truth; suppress modal for 0 local, <5 min, or no field conflicts)
      const analysis = analyzeAndMergePerTrip({
        localTrips,
        cloudTrips: cloudSnapshot.trips,
        localDocMs: explicitClearMs > localMs ? explicitClearMs : localMs,
        cloudDocMs: cloudSnapshot.updatedAtMs,
      });

      if (analysis.shouldShowConflictModal) {
        setSyncConflict({
          local: {
            trips: localTrips,
            source: localSource,
            updatedAtMs: localMs,
            storageOrigin: localOrigin,
          },
          cloud: {
            trips: cloudSnapshot.trips,
            source: cloudSnapshot.dataSource,
            updatedAtMs: cloudSnapshot.updatedAtMs,
            updatedByName: cloudSnapshot.updatedByName,
          },
          recommended: analysis.recommended,
          conflictingTrips: analysis.conflictingTrips,
          diffStats: {
            onlyInLocal: analysis.onlyInLocal,
            onlyInCloud: analysis.onlyInCloud,
            modified: analysis.modified,
            timeDiffMinutes: analysis.timeDiffMinutes,
          },
        });
        return;
      }

      // Auto-apply merged result cleanly (no modal)
      const resolvedSource: DataSourceType =
        activeLocalCount === 0 && filterActiveTrips(cloudSnapshot.trips).length > 0
          ? cloudSnapshot.dataSource
          : analysis.recommended === 'local'
          ? localSource
          : cloudSnapshot.dataSource;

      const resolvedMs =
        activeLocalCount === 0
          ? cloudSnapshot.updatedAtMs || Date.now()
          : Math.max(localMs, cloudSnapshot.updatedAtMs) || Date.now();

      lastLocalMutationMsRef.current = resolvedMs;
      saveTripsToStorage(analysis.mergedTrips, resolvedSource, {
        mutationMs: resolvedMs,
      });
      setDataSource(resolvedSource);
      setRawTrips(analysis.mergedTrips);

      if (analysis.needsCloudPush && !cloudSnapshot.fromCache) {
        void saveActiveScheduleToCloud({
          trips: analysis.mergedTrips,
          dataSource: resolvedSource,
          updatedByName: currentUser.displayName,
        }).then((ok) => {
          if (ok) setPendingCloudSyncFlag(false);
        });
      } else if (!cloudSnapshot.fromCache) {
        setPendingCloudSyncFlag(false);
      }

      startupReconcileDoneRef.current = true;
    };

    void runStartupReconciliation();

    const unsubscribe = subscribeToActiveSchedule(
      (cloudData) => {
        if (isCancelled || !startupReconcileDoneRef.current || syncConflictRef.current) {
          return;
        }
        if (!cloudData) {
          if (rawTripsRef.current.length > 0 && hasPendingCloudSyncFlag()) {
            void saveActiveScheduleToCloud({
              trips: rawTripsRef.current,
              dataSource: dataSourceRef.current,
              updatedByName: currentUser.displayName,
            }).then((ok) => {
              if (ok) setPendingCloudSyncFlag(false);
            });
          }
          return;
        }

        // Ignore cached snapshots while we already have local data
        if (cloudData.fromCache && rawTripsRef.current.length > 0) {
          return;
        }

        if (!cloudData.fromCache) {
          setDataSyncError(null);
        }

        const localTrips = rawTripsRef.current;
        const localMs = lastLocalMutationMsRef.current;
        const activeLocalCount = filterActiveTrips(localTrips).length;
        const hasPendingOffline = hasPendingCloudSyncFlag();

        // If another user cleared an empty legacy cloud schedule after local cache
        if (
          cloudData.trips.length === 0 &&
          activeLocalCount > 0 &&
          !hasPendingOffline &&
          cloudData.updatedAtMs > localMs + 5000 &&
          cloudData.updatedBy !== currentUser.uid
        ) {
          lastLocalMutationMsRef.current = cloudData.updatedAtMs;
          saveTripsToStorage([], cloudData.dataSource, { mutationMs: cloudData.updatedAtMs });
          setDataSource(cloudData.dataSource);
          setRawTrips([]);
          return;
        }

        const analysis = analyzeAndMergePerTrip({
          localTrips,
          cloudTrips: cloudData.trips,
          localDocMs: localMs,
          cloudDocMs: cloudData.updatedAtMs,
        });

        // If offline changes collide on the same trip(s) after >= 5 minutes, ask user per-trip
        if (hasPendingOffline && !cloudData.fromCache && analysis.shouldShowConflictModal) {
          setSyncConflict({
            local: {
              trips: localTrips,
              source: dataSourceRef.current,
              updatedAtMs: localMs,
              storageOrigin: 'localstorage',
            },
            cloud: {
              trips: cloudData.trips,
              source: cloudData.dataSource,
              updatedAtMs: cloudData.updatedAtMs,
              updatedByName: cloudData.updatedByName,
            },
            recommended: analysis.recommended,
            conflictingTrips: analysis.conflictingTrips,
            diffStats: {
              onlyInLocal: analysis.onlyInLocal,
              onlyInCloud: analysis.onlyInCloud,
              modified: analysis.modified,
              timeDiffMinutes: analysis.timeDiffMinutes,
            },
          });
          return;
        }

        const nextSource: DataSourceType =
          activeLocalCount === 0 && filterActiveTrips(cloudData.trips).length > 0
            ? cloudData.dataSource
            : hasPendingOffline && analysis.recommended === 'local'
            ? dataSourceRef.current
            : cloudData.dataSource;

        const currentSig = buildFullTripsSignature(localTrips);
        const mergedSig = buildFullTripsSignature(analysis.mergedTrips);

        if (mergedSig !== currentSig || nextSource !== dataSourceRef.current) {
          const nextMs = Math.max(localMs, cloudData.updatedAtMs) || Date.now();
          lastLocalMutationMsRef.current = nextMs;
          saveTripsToStorage(analysis.mergedTrips, nextSource, { mutationMs: nextMs });
          setDataSource(nextSource);
          setRawTrips(analysis.mergedTrips);
        }

        if (hasPendingOffline && !cloudData.fromCache) {
          if (analysis.needsCloudPush) {
            void saveActiveScheduleToCloud({
              trips: analysis.mergedTrips,
              dataSource: nextSource,
              updatedByName: currentUser.displayName,
            }).then((ok) => {
              if (ok) setPendingCloudSyncFlag(false);
            });
          } else {
            setPendingCloudSyncFlag(false);
          }
        }
      },
      (err) => {
        console.warn('Active schedule subscription warning:', err);
        setDataSyncError('تعذر تحديث البيانات، إعادة المحاولة...');
      }
    );

    return () => {
      isCancelled = true;
      unsubscribe();
      unsubscribeRouteMeta();
    };
  }, [currentUser?.uid, currentUser?.displayName]);

  // Flush active trips & today's archived counters to localStorage before page unload/hide
  useEffect(() => {
    const flushToStorage = () => {
      if (rawTripsRef.current.length > 0) {
        saveTripsToStorage(rawTripsRef.current, dataSourceRef.current, {
          mutationMs: lastLocalMutationMsRef.current || Date.now(),
        });
      }
      if (archivedTodayTripsRef.current.length > 0) {
        saveArchivedTodayToStorage(currentOperationalDate, archivedTodayTripsRef.current);
      }
    };

    window.addEventListener('beforeunload', flushToStorage);
    window.addEventListener('pagehide', flushToStorage);
    return () => {
      window.removeEventListener('beforeunload', flushToStorage);
      window.removeEventListener('pagehide', flushToStorage);
    };
  }, [currentOperationalDate]);

  // Reset daily completed-archive KPI counter strictly at 00:00 midnight rollover
  useEffect(() => {
    if (archivedTodayDate !== currentOperationalDate) {
      setArchivedTodayDate(currentOperationalDate);
      setArchivedTodayTrips([]);
      saveArchivedTodayToStorage(currentOperationalDate, []);
    }
  }, [currentOperationalDate, archivedTodayDate]);

  // Compute runtime statuses (progress %, elapsed, remaining)
  const computedTrips = useMemo(() => {
    return computeAllTripsRuntime(tripsWithConflicts, currentTime, dataSource);
  }, [tripsWithConflicts, currentTime, dataSource]);

  const activeSelectedTrip = useMemo(() => {
    if (!selectedTrip) return null;
    return computedTrips.find((t) => t.id === selectedTrip.id) ?? selectedTrip;
  }, [selectedTrip, computedTrips]);

  const previousTripStatusesRef = useRef<Map<string, TripStatus>>(new Map());
  const [newlyStartedIds, setNewlyStartedIds] = useState<Set<string>>(() => new Set());
  const [dismissedLaunchIds, setDismissedLaunchIds] = useState<Set<string>>(() => new Set());
  const [departureToasts, setDepartureToasts] = useState<DepartureToastItem[]>([]);
  const notifiedDueDepartureKeysRef = useRef<Set<string>>(new Set());

  // Detect live transitions from scheduled_upcoming -> in_progress / started_actual
  useEffect(() => {
    const prevMap = previousTripStatusesRef.current;
    const nextMap = new Map<string, TripStatus>();
    const justTransitioned: string[] = [];
    const inactiveToRemove: string[] = [];

    for (const t of computedTrips) {
      nextMap.set(t.id, t.status);
      const prevStatus = prevMap.get(t.id);
      const isActiveNow =
        t.status === 'in_progress_scheduled' || t.status === 'started_actual';

      if (prevStatus === 'scheduled_upcoming' && isActiveNow) {
        justTransitioned.push(t.id);
      } else if (!isActiveNow) {
        inactiveToRemove.push(t.id);
      }
    }

    previousTripStatusesRef.current = nextMap;

    if (justTransitioned.length > 0 || inactiveToRemove.length > 0) {
      setNewlyStartedIds((prev) => {
        let changed = false;
        const next = new Set(prev);
        for (const id of justTransitioned) {
          if (!next.has(id)) {
            next.add(id);
            changed = true;
          }
        }
        for (const id of inactiveToRemove) {
          if (next.delete(id)) changed = true;
        }
        return changed ? next : prev;
      });
    }
  }, [computedTrips]);

  // Trigger top visual Toast (+ optional soft sound) when a trip hits its departure time
  useEffect(() => {
    const nowMs = currentTime.getTime();
    const graceMs = DEPARTURE_LIFECYCLE_CONFIG.DEPARTURE_GRACE_MINUTES * 60000;
    const toastTtlMs = DEPARTURE_LIFECYCLE_CONFIG.TOAST_DISPLAY_SECONDS * 1000;
    const newlyDue: DepartureToastItem[] = [];

    for (const trip of computedTrips) {
      if (
        trip.status === 'cancelled' ||
        trip.actualStatus === 'cancelled' ||
        trip.status === 'completed_actual' ||
        trip.status === 'completed_scheduled'
      ) {
        continue;
      }
      const depMs = new Date(trip.departureDateTime).getTime();
      if (Number.isNaN(depMs)) continue;

      const elapsedMs = nowMs - depMs;
      if (elapsedMs >= 0 && elapsedMs < graceMs) {
        const notifyKey = `${trip.id}|${trip.departureDateTime}`;
        if (!notifiedDueDepartureKeysRef.current.has(notifyKey)) {
          notifiedDueDepartureKeysRef.current.add(notifyKey);
          newlyDue.push({
            id: `${notifyKey}-${nowMs}`,
            trip,
            triggeredAtMs: Date.now(),
          });
        }
      }
    }

    if (newlyDue.length > 0 && settings.departureSoundEnabled) {
      playSoftDepartureChime();
    }

    setDepartureToasts((prev) => {
      const wallNow = Date.now();
      const activePrev = prev.filter((item) => wallNow - item.triggeredAtMs < toastTtlMs);
      if (newlyDue.length === 0 && activePrev.length === prev.length) {
        return prev;
      }
      return [...newlyDue, ...activePrev].slice(0, 3);
    });
  }, [computedTrips, currentTime, settings.departureSoundEnabled]);

  // Auto-escalate overdue unconfirmed departures to delayed after editable confirmation deadline
  useEffect(() => {
    const deadlineMs = Math.max(1, settings.departureConfirmDeadlineMinutes ?? 5) * 60000;
    const nowMs = currentTime.getTime();
    const overdueIds = new Set<string>();
    for (const t of computedTrips) {
      if (
        t.deleted === true ||
        t.actualStatus === 'cancelled' ||
        t.status === 'cancelled' ||
        t.status === 'completed_actual' ||
        t.status === 'completed_scheduled' ||
        t.isElapsedAtImport ||
        t.actualStatus === 'delayed' ||
        hasTripDeparted(t)
      ) {
        continue;
      }
      const depMs = new Date(t.departureDateTime).getTime();
      if (Number.isNaN(depMs)) continue;
      const elapsedMs = nowMs - depMs;
      if (elapsedMs >= deadlineMs && elapsedMs <= 12 * 3600000) {
        overdueIds.add(t.id);
      }
    }

    if (overdueIds.size > 0) {
      const mutationMs = Date.now();
      const editor = currentUser?.uid || 'system';
      const updatedTrips = rawTripsRef.current.map((t) =>
        overdueIds.has(t.id)
          ? {
              ...t,
              actualStatus: 'delayed' as const,
              updatedAt: mutationMs,
              updatedBy: editor,
            }
          : t
      );
      setRawTrips(updatedTrips);
      persistActiveTrips(updatedTrips, dataSourceRef.current, { mutationMs });
    }
  }, [
    computedTrips,
    currentTime,
    settings.departureConfirmDeadlineMinutes,
    currentUser?.uid,
    persistActiveTrips,
  ]);

  // Automatically move today's finished trips to the Archive (preserve past/future planning days)
  useEffect(() => {
    if (isAutoArchivingRef.current || syncConflict !== null || computedTrips.length === 0) return;

    const finishedTrips = computedTrips.filter(
      (t) =>
        (!t.tripDate || t.tripDate === currentOperationalDate) &&
        (t.status === 'completed_actual' ||
          (t.status === 'completed_scheduled' && Boolean(t.isElapsedAtImport))) &&
        !restoredTripIdsRef.current.has(t.id)
    );

    if (finishedTrips.length === 0) return;

    isAutoArchivingRef.current = true;
    const finishedIdSet = new Set(finishedTrips.map((t) => t.id));

    // Soft-delete finished trips from active live board (prevents resurrection from stale caches)
    const nowArchiveMs = Date.now();
    const remaining = softDeleteTrips(rawTripsRef.current, {
      nowMs: nowArchiveMs,
      updatedBy: 'auto_archive',
      targetIds: finishedIdSet,
    });
    setRawTrips(remaining);
    persistActiveTrips(remaining, dataSource, { mutationMs: nowArchiveMs });

    // Keep today's finished trips counted in today's KPIs (00:00 - 24:00)
    const finishedToday = finishedTrips.filter(
      (t) => !t.tripDate || t.tripDate === currentOperationalDate
    );
    if (finishedToday.length > 0) {
      setArchivedTodayTrips((prev) => {
        const seen = new Set(
          prev.map((x) => `${x.tripNumber}|${x.tripDate}|${x.departureTime}|${x.busId}`)
        );
        const additions = finishedToday.filter(
          (x) => !seen.has(`${x.tripNumber}|${x.tripDate}|${x.departureTime}|${x.busId}`)
        );
        if (additions.length === 0) return prev;
        const next = [...prev, ...additions];
        saveArchivedTodayToStorage(currentOperationalDate, next);
        return next;
      });
    }

    // Group finished trips by their operational tripDate and persist to Archive
    const byDate = new Map<string, Trip[]>();
    for (const trip of finishedTrips) {
      const dateKey = trip.tripDate || currentOperationalDate;
      const list = byDate.get(dateKey) || [];
      list.push(trip);
      byDate.set(dateKey, list);
    }

    const creatorName = currentUser?.displayName || 'النظام الآلي';
    Promise.all(
      Array.from(byDate.entries()).map(([scheduleDate, dateTrips]) =>
        archiveFinishedTripsAuto({
          scheduleDate,
          trips: dateTrips,
          createdByName: creatorName,
        })
      )
    )
      .then(() => {
        setAutoArchiveNotice({
          count: finishedTrips.length,
          timestamp: Date.now(),
        });
      })
      .catch((err) => {
        console.warn('Auto-archive batch error:', err);
      })
      .finally(() => {
        isAutoArchivingRef.current = false;
      });
  }, [computedTrips, currentOperationalDate, currentUser?.displayName, dataSource, syncConflict, persistActiveTrips]);

  // Combine active trips with today's auto-archived completed trips so multi-day statistics stay 100% accurate
  const statisticsTrips = useMemo(() => {
    if (archivedTodayTrips.length === 0) return computedTrips;
    const seenIds = new Set(computedTrips.map((t) => t.id));
    const extras = archivedTodayTrips.filter((t) => t.deleted !== true && !seenIds.has(t.id));
    return extras.length > 0 ? [...computedTrips, ...extras] : computedTrips;
  }, [computedTrips, archivedTodayTrips]);

  // Calculate fleet KPIs strictly for today's operational date (active today trips + today's auto-archived completed trips)
  const kpis = useMemo(() => {
    return calculateFleetKPIs(
      computedTrips,
      archivedTodayTrips,
      currentOperationalDate,
      settings.timeZone,
      currentTime
    );
  }, [computedTrips, archivedTodayTrips, currentOperationalDate, settings.timeZone, currentTime]);

  const backupCurrentActiveSchedule = useCallback(
    (reason: string, tripsOverride?: Trip[], sourceOverride?: DataSourceType) => {
      const targetTrips = filterActiveTrips(tripsOverride ?? rawTripsRef.current);
      if (targetTrips.length === 0) return;
      void savePreReplaceBackupToCloud({
        trips: targetTrips,
        dataSource: sourceOverride ?? dataSourceRef.current,
        reason,
        createdByName: currentUser?.displayName || 'مستخدم النظام',
      });
    },
    [currentUser?.displayName]
  );

  const handleConfirmRouteUpsert = useCallback(
    async ({ fileName, result }: { fileName: string; result: UpsertPreviewResult }) => {
      const uid = currentUser?.uid || 'local';
      const userName = currentUser?.displayName || 'مستخدم النظام';
      const nowIso = new Date().toISOString();

      const mergedById = new Map<string, RouteSegment>();
      for (const existing of routeSegmentsRef.current) {
        const id = existing.segmentId || normalizeRouteSegmentId(existing.routeCode);
        mergedById.set(id, existing);
      }

      const toWriteCloud: RouteSegment[] = [];
      for (const item of result.updatedItems) {
        const id = item.segment.segmentId || normalizeRouteSegmentId(item.segment.routeCode);
        mergedById.set(id, item.segment);
        toWriteCloud.push(item.segment);
      }
      for (const added of result.newSegments) {
        const id = added.segmentId || normalizeRouteSegmentId(added.routeCode);
        mergedById.set(id, added);
        toWriteCloud.push(added);
      }
      for (const missingSeg of result.missingFutureToSoftDelete) {
        const id = missingSeg.segmentId || normalizeRouteSegmentId(missingSeg.routeCode);
        mergedById.set(id, missingSeg);
        toWriteCloud.push(missingSeg);
      }

      const nextAll = Array.from(mergedById.values());
      const newLog: ImportLogEntry = {
        id: `imp_${Date.now()}`,
        timestamp: nowIso,
        fileName,
        addedCount: result.newSegments.length,
        updatedCount: result.updatedItems.length,
        unchangedCount: result.unchangedSegments.length,
        missingSoftDeletedCount: result.missingFutureToSoftDelete.length,
        errorCount: result.errorRows.length,
        noDateCount: result.noDateCount,
        importedBy: userName,
      };

      const nextMeta: RouteMetaState = {
        ...routeMetaRef.current,
        lastImportAt: nowIso,
        lastImportBy: userName,
        lastImportFileName: fileName,
        importLogs: [newLog, ...(routeMetaRef.current.importLogs || [])].slice(0, 30),
      };

      setRouteSegments(nextAll);
      setRouteMeta(nextMeta);
      await saveRouteSegmentsToLocal(nextAll);
      saveRouteMetaToStorage(nextMeta);

      if (uid !== 'local') {
        await upsertRouteSegmentsToCloud(toWriteCloud);
        await saveRouteMetaToCloud(nextMeta);
      }
    },
    [currentUser?.uid, currentUser?.displayName]
  );

  const handleRestoreRouteSegments = useCallback(
    async (segmentIds: string[]) => {
      if (segmentIds.length === 0) return;
      const targetSet = new Set(segmentIds);
      const nowMs = Date.now();
      const uid = currentUser?.uid || 'local';
      const restoredForCloud: RouteSegment[] = [];

      const nextAll = routeSegmentsRef.current.map((seg) => {
        const id = seg.segmentId || normalizeRouteSegmentId(seg.routeCode);
        if (!targetSet.has(id) && !targetSet.has(seg.routeCode)) return seg;
        const restored: RouteSegment = {
          ...seg,
          segmentId: id,
          deleted: false,
          missingFromLatestImport: false,
          deletionReason: undefined,
          deletedAt: undefined,
          updatedAt: nowMs,
          updatedBy: uid,
        };
        restoredForCloud.push(restored);
        return restored;
      });

      if (restoredForCloud.length === 0) return;

      setRouteSegments(nextAll);
      await saveRouteSegmentsToLocal(nextAll);
      if (uid !== 'local') {
        await upsertRouteSegmentsToCloud(restoredForCloud);
      }
    },
    [currentUser?.uid]
  );

  const handleSaveRouteMeta = useCallback(
    async (nextMeta: RouteMetaState, options?: { reclassifyAll?: boolean }) => {
      setRouteMeta(nextMeta);
      saveRouteMetaToStorage(nextMeta);

      let changedForCloud: RouteSegment[] = [];
      if (options?.reclassifyAll && routeSegmentsRef.current.length > 0) {
        const { nextSegments, changedSegments } = reclassifySegments(
          routeSegmentsRef.current,
          nextMeta.classificationRules
        );
        if (changedSegments.length > 0) {
          changedForCloud = changedSegments;
          setRouteSegments(nextSegments);
          await saveRouteSegmentsToLocal(nextSegments);
        }
      }

      if (currentUser?.uid) {
        if (changedForCloud.length > 0) {
          await upsertRouteSegmentsToCloud(changedForCloud);
        }
        await saveRouteMetaToCloud(nextMeta);
      }
    },
    [currentUser?.uid]
  );

  // Action Handlers
  const handleConfirmImport = useCallback(
    (
      newTrips: Trip[],
      _mappingUsed: ColumnMapping,
      mode: MergeTripsMode = 'skip'
    ): MergeTripsResult => {
      const nowMs = Date.now();
      const editor = currentUser?.uid || 'local';
      newTrips.forEach((t) => restoredTripIdsRef.current.delete(t.id));
      saveRestoredTripIdsToStorage(Array.from(restoredTripIdsRef.current));

      const stampedIncoming = stampTripsMetadata(newTrips, {
        nowMs,
        updatedBy: editor,
        deleted: false,
      });
      const currentActive = filterActiveTrips(rawTripsRef.current);
      if (mode === 'update' && currentActive.length > 0) {
        backupCurrentActiveSchedule('before_import_update', currentActive, dataSourceRef.current);
      }

      const summaryResult = mergeTrips(currentActive, stampedIncoming, mode);
      const mergedIds = new Set(summaryResult.merged.map((t) => t.id));
      const preservedTombstones = rawTripsRef.current.filter(
        (t) => t.deleted === true && !mergedIds.has(t.id)
      );
      const nextAllTrips = capTripsForCloudStorage(
        [...summaryResult.merged, ...preservedTombstones],
        10000
      );

      setRawTrips(nextAllTrips);
      setDataSource('scheduled');
      persistActiveTrips(nextAllTrips, 'scheduled', { mutationMs: nowMs });
      return summaryResult;
    },
    [persistActiveTrips, currentUser?.uid, backupCurrentActiveSchedule]
  );

  const handleLoadDemoData = useCallback(() => {
    const nowMs = Date.now();
    const editor = currentUser?.uid || 'local';
    backupCurrentActiveSchedule('before_load_demo');

    restoredTripIdsRef.current.clear();
    saveRestoredTripIdsToStorage([]);

    const demo = stampTripsMetadata(
      generateDemoTrips(currentOperationalDate, currentTime),
      { nowMs, updatedBy: editor, deleted: false }
    );
    const demoIds = new Set(demo.map((t) => t.id));
    const softDeletedOld = softDeleteTrips(
      rawTripsRef.current.filter((t) => !demoIds.has(t.id)),
      { nowMs, updatedBy: editor }
    );
    const nextAllTrips = capTripsForCloudStorage([...demo, ...softDeletedOld], 10000);

    setRawTrips(nextAllTrips);
    setDataSource('demo');
    persistActiveTrips(nextAllTrips, 'demo', { mutationMs: nowMs });
  }, [currentOperationalDate, currentTime, persistActiveTrips, currentUser?.uid, backupCurrentActiveSchedule]);

  const handleClearAllData = useCallback(() => {
    const nowMs = Date.now();
    const editor = currentUser?.uid || 'local';
    backupCurrentActiveSchedule('before_clear_schedule');

    // Never hard-delete trips from Firestore; mark all existing trips as soft-deleted tombstones
    const tombstones = softDeleteTrips(rawTripsRef.current, {
      nowMs,
      updatedBy: editor,
    });

    clearSavedData();
    saveRestoredTripIdsToStorage([]);
    markExplicitClearInStorage(nowMs);
    restoredTripIdsRef.current.clear();
    rawTripsRef.current = tombstones;
    archivedTodayTripsRef.current = [];
    previousTripStatusesRef.current = new Map();
    notifiedDueDepartureKeysRef.current.clear();
    setRawTrips(tombstones);
    setArchivedTodayTrips([]);
    setAutoArchiveNotice(null);
    setAckAlertIds([]);
    setSelectedTrip(null);
    setNewlyStartedIds(new Set());
    setDismissedLaunchIds(new Set());
    setDepartureToasts([]);
    persistActiveTrips(tombstones, 'scheduled', { mutationMs: nowMs });
  }, [persistActiveTrips, currentUser?.uid, backupCurrentActiveSchedule]);

  const handleRestoreLatestBackup = useCallback(async (): Promise<{
    restoredCount: number;
    backupDate?: string;
  } | null> => {
    const backup = await fetchLatestBackupSnapshotFromCloud();
    if (!backup || !backup.trips || backup.trips.length === 0) {
      return null;
    }

    const nowMs = Date.now();
    const editor = currentUser?.uid || 'local';
    backupCurrentActiveSchedule('before_restore_backup');

    const restoredStamped = stampTripsMetadata(backup.trips, {
      nowMs,
      updatedBy: editor,
      deleted: false,
    });
    const restoredIds = new Set(restoredStamped.map((t) => t.id));
    const softDeletedCurrent = softDeleteTrips(
      rawTripsRef.current.filter((t) => !restoredIds.has(t.id)),
      { nowMs, updatedBy: editor }
    );
    const nextAllTrips = capTripsForCloudStorage(
      [...restoredStamped, ...softDeletedCurrent],
      10000
    );

    setRawTrips(nextAllTrips);
    setDataSource(backup.dataSource);
    persistActiveTrips(nextAllTrips, backup.dataSource, { mutationMs: nowMs });

    return {
      restoredCount: restoredStamped.length,
      backupDate: backup.createdAt,
    };
  }, [currentUser?.uid, backupCurrentActiveSchedule, persistActiveTrips]);

  const handleAcknowledgeAlert = useCallback((alertId: string) => {
    setAckAlertIds((prev) => {
      const next = [...prev, alertId];
      saveAcknowledgedAlerts(next);
      return next;
    });
  }, []);

  const handleAcknowledgeAll = useCallback(() => {
    const allIds = rawAlerts.map((a) => a.id);
    setAckAlertIds(allIds);
    saveAcknowledgedAlerts(allIds);
  }, [rawAlerts]);

  const handleConfirmActualDeparture = useCallback(
    (tripId: string) => {
      const nowMs = Date.now();
      const confirmedIso = new Date().toISOString();
      const editor = currentUser?.uid || 'local';
      const confirmerName = currentUser?.displayName || 'مستخدم النظام';
      const nowStr = formatUnifiedTime(currentTime, settings.timeZone);
      const nextTrips = rawTripsRef.current.map((t) => {
        if (t.id === tripId) {
          return {
            ...t,
            actualDepartureTime: nowStr,
            actualStatus: 'started' as const,
            confirmedDepartureAt: confirmedIso,
            confirmedDepartureBy: confirmerName,
            updatedAt: nowMs,
            updatedBy: editor,
            deleted: false,
          };
        }
        return t;
      });
      setRawTrips(nextTrips);
      persistActiveTrips(nextTrips, dataSourceRef.current, { mutationMs: nowMs });
    },
    [currentTime, settings.timeZone, persistActiveTrips, currentUser?.uid, currentUser?.displayName]
  );

  const handleConfirmActualArrival = useCallback((tripId: string) => {
    const nowMs = Date.now();
    const editor = currentUser?.uid || 'local';
    restoredTripIdsRef.current.delete(tripId);
    saveRestoredTripIdsToStorage(Array.from(restoredTripIdsRef.current));
    const nowStr = formatUnifiedTime(currentTime, settings.timeZone);
    const nextTrips = rawTripsRef.current.map((t) => {
      if (t.id === tripId) {
        return {
          ...t,
          actualArrivalTime: nowStr,
          actualStatus: 'completed' as const,
          updatedAt: nowMs,
          updatedBy: editor,
          deleted: false,
        };
      }
      return t;
    });
    setRawTrips(nextTrips);
    persistActiveTrips(nextTrips, dataSourceRef.current, { mutationMs: nowMs });
  }, [currentTime, settings.timeZone, persistActiveTrips, currentUser?.uid]);

  const handleUpdateTripTimes = useCallback(
    (tripId: string, updates: { departureTime: string; arrivalTime: string }) => {
      const nowMs = Date.now();
      const editor = currentUser?.uid || 'local';
      const nextTrips = rawTripsRef.current.map((t) => {
        if (t.id !== tripId) return t;
        const timing = buildTripDateTimes(
          t.tripDate || currentOperationalDate,
          updates.departureTime,
          updates.arrivalTime,
          settings.overnightInference
        );
        const newArrMs = new Date(timing.arrivalDateTime).getTime();
        const isStillElapsed = Boolean(t.isElapsedAtImport) && !Number.isNaN(newArrMs) && newArrMs <= nowMs;
        return {
          ...t,
          departureTime: updates.departureTime,
          arrivalTime: updates.arrivalTime,
          departureDateTime: timing.departureDateTime,
          arrivalDateTime: timing.arrivalDateTime,
          isOvernight: timing.isOvernight,
          durationMinutes: timing.durationMinutes,
          isElapsedAtImport: isStillElapsed,
          updatedAt: nowMs,
          updatedBy: editor,
          deleted: false,
        };
      });
      setRawTrips(nextTrips);
      persistActiveTrips(nextTrips, dataSourceRef.current, { mutationMs: nowMs });
      setDismissedLaunchIds((prev) => {
        if (!prev.has(tripId)) return prev;
        const next = new Set(prev);
        next.delete(tripId);
        return next;
      });
    },
    [currentOperationalDate, settings.overnightInference, persistActiveTrips, currentUser?.uid]
  );

  const handleCancelTrip = useCallback(
    (tripId: string) => {
      const nowMs = Date.now();
      const editor = currentUser?.uid || 'local';
      const nextTrips = rawTripsRef.current.map((t) =>
        t.id === tripId
          ? {
              ...t,
              actualStatus: 'cancelled' as const,
              updatedAt: nowMs,
              updatedBy: editor,
              deleted: false,
            }
          : t
      );
      setRawTrips(nextTrips);
      persistActiveTrips(nextTrips, dataSourceRef.current, { mutationMs: nowMs });
    },
    [persistActiveTrips, currentUser?.uid]
  );

  const handleRestoreTrip = useCallback(
    (tripId: string) => {
      const nowMs = Date.now();
      const editor = currentUser?.uid || 'local';
      const nextTrips = rawTripsRef.current.map((t) => {
        if (t.id !== tripId) return t;
        const { actualStatus: _ignored, ...rest } = t;
        return {
          ...rest,
          updatedAt: nowMs,
          updatedBy: editor,
          deleted: false,
        };
      });
      setRawTrips(nextTrips);
      persistActiveTrips(nextTrips, dataSourceRef.current, { mutationMs: nowMs });
    },
    [persistActiveTrips, currentUser?.uid]
  );

  const activeAlertsCount = alerts.filter(
    (a) => (a.severity === 'critical' || a.severity === 'warning') && !a.acknowledged
  ).length;

  // Loading skeleton while checking Firebase Auth session
  if (authLoading) {
    return (
      <div className="min-h-screen w-full bg-[#F6F3FB] dark:from-[#0B1120] dark:via-[#0F172A] dark:to-[#0B1120] dark:bg-gradient-to-br px-6 py-4 flex flex-col gap-3.5 font-sans select-none">
        {/* Header Skeleton */}
        <div className="w-full h-20 rounded-2xl bg-white/95 dark:bg-[#131C31]/90 border border-[#DDD6EE] dark:border-slate-700 shadow-sm p-4 flex items-center justify-between animate-pulse">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-[#E4DCF5] dark:bg-slate-700" />
            <div className="space-y-2">
              <div className="w-36 h-4 rounded-lg bg-[#E4DCF5] dark:bg-slate-700" />
              <div className="w-24 h-3 rounded-lg bg-[#F4F0FB] dark:bg-slate-800" />
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div className="hidden sm:block w-36 h-11 rounded-xl bg-[#F4F0FB] dark:bg-slate-800" />
            <div className="w-40 h-11 rounded-xl bg-[#E4DCF5] dark:bg-slate-700" />
          </div>
        </div>

        {/* Main Shell Skeleton */}
        <div className="flex-1 flex gap-3.5">
          {/* Sidebar Skeleton */}
          <div className="hidden md:flex w-28 flex-col gap-2.5 bg-white/95 dark:bg-[#131C31]/90 border border-[#DDD6EE] dark:border-slate-700 rounded-2xl p-2.5 shadow-sm animate-pulse">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="w-full h-16 rounded-xl bg-[#F4F0FB] dark:bg-slate-800" />
            ))}
          </div>

          <div className="flex-1 flex flex-col gap-3.5">
            {/* KPI Strip Skeleton */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5 animate-pulse">
              {[1, 2, 3, 4, 5, 6].map((i) => (
                <div
                  key={i}
                  className="h-32 rounded-2xl bg-white/95 dark:bg-[#131C31]/90 border border-[#DDD6EE] dark:border-slate-700 shadow-sm p-4 flex flex-col justify-between"
                >
                  <div className="flex justify-between items-start">
                    <div className="w-24 h-3.5 rounded bg-[#E4DCF5] dark:bg-slate-700" />
                    <div className="w-8 h-8 rounded-xl bg-[#2D0184]/10 dark:bg-slate-700" />
                  </div>
                  <div className="w-16 h-8 rounded-lg bg-[#E4DCF5] dark:bg-slate-800" />
                </div>
              ))}
            </div>

            {/* Content Cards Skeleton */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 flex-1 animate-pulse">
              <div className="lg:col-span-8 min-h-[300px] rounded-2xl bg-white/95 dark:bg-[#131C31]/90 border border-[#DDD6EE] dark:border-slate-700 shadow-sm p-5 space-y-4">
                <div className="w-48 h-5 rounded-lg bg-[#E4DCF5] dark:bg-slate-700" />
                <div className="w-full h-36 rounded-2xl bg-[#F4F0FB] dark:bg-slate-800" />
              </div>
              <div className="lg:col-span-4 min-h-[300px] rounded-2xl bg-white/95 dark:bg-[#131C31]/90 border border-[#DDD6EE] dark:border-slate-700 shadow-sm p-5 space-y-3">
                <div className="w-36 h-5 rounded-lg bg-[#E4DCF5] dark:bg-slate-700" />
                {[1, 2, 3, 4].map((r) => (
                  <div key={r} className="w-full h-10 rounded-xl bg-[#F4F0FB] dark:bg-slate-800" />
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // If user is not logged in, show the Login Page
  if (!currentUser) {
    return (
      <LoginPage
        initialError={authError}
        onLoginSuccess={(user) => {
          setAuthError(null);
          setCurrentUser(user);
        }}
      />
    );
  }

  const isGeneralManager = currentUser.role === 'general_manager';

  return (
    <div className="min-h-screen w-full overflow-x-hidden bg-[#F6F3FB] dark:from-[#0B1120] dark:via-[#0F172A] dark:to-[#0B1120] dark:bg-gradient-to-br text-[#1F1840] dark:text-slate-200 px-6 py-4 pb-5 flex flex-col font-sans select-none antialiased transition-colors box-border">
      {/* Top Visual Departure Toast (Works smoothly inside Fullscreen mode) */}
      <DepartureToast
        toasts={departureToasts}
        onDismiss={(toastId) =>
          setDepartureToasts((prev) => prev.filter((item) => item.id !== toastId))
        }
        onSelectTrip={(t) => setSelectedTrip(t)}
      />

      {/* 1. Header with DMTC Brand & Official Logo + Export Dropdown + Settings + Fullscreen */}
      <Header
        currentTime={currentTime}
        timeZone={settings.timeZone}
        currentUser={currentUser}
        isDark={isDark}
        onToggleDark={() => setIsDark((prev) => !prev)}
        onOpenSettings={() => {
          setSettingsInitialTab(activeTab === 'statistics' ? 'classification' : 'general');
          setIsSettingsModalOpen(true);
        }}
        trips={computedTrips}
        kpis={kpis}
        companyName={settings.companyName}
        onLogout={async () => {
          await logoutUser();
          setCurrentUser(null);
          setActiveTab('statistics');
          setDashboardMovementView('list');
          setIsMapExpanded(false);
        }}
      />

      {/* 2. Main Container with Sidebar + Main Content */}
      <div className="flex-1 flex flex-col md:flex-row gap-3.5 min-w-0">
        {/* Left Sidebar Navigation (Temporarily hidden when map is expanded on dashboard) */}
        {!(activeTab === 'dashboard' && isMapExpanded) && (
          <Sidebar
            activeTab={activeTab}
            onSelectTab={(tabId) => setActiveTab(tabId)}
            onOpenImport={() => {
              if (activeTab === 'statistics') {
                setIsRouteImportModalOpen(true);
              } else {
                setIsImportModalOpen(true);
              }
            }}
            alertCount={activeAlertsCount}
            isGeneralManager={isGeneralManager}
          />
        )}

        {/* Right Main Content */}
        <div className="flex-1 min-w-0 flex flex-col gap-4 sm:gap-5">
          {/* Compact Inline Live API Sync Failure Notice (keeps last successful data displayed) */}
          {dataSyncError && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-white dark:bg-[#131C31] border border-[#D92D20]/40 shadow-2xs text-[13px]"
            >
              <div className="flex items-center gap-2 text-[#D92D20] dark:text-red-400 font-bold min-w-0">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{dataSyncError}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0 mr-auto sm:mr-0">
                <button
                  type="button"
                  disabled={isRetryingSync}
                  onClick={() => void handleRetryDataSync()}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#2D0184] hover:bg-[#5B33B8] disabled:opacity-60 text-white text-[12px] font-bold transition-colors cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isRetryingSync ? 'animate-spin' : ''}`} />
                  <span>{isRetryingSync ? 'جارٍ المحاولة...' : 'إعادة المحاولة'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDataSyncError(null)}
                  aria-label="إغلاق رسالة الخطأ"
                  className="p-1 rounded-lg text-[#5B5670] hover:text-[#2D0184] dark:hover:text-white transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* Due Departure Alert Bar directly below Header inside التشغيل اليومي */}
          {activeTab === 'dashboard' && (
            <>
              <DepartureDueBanner
                trips={computedTrips}
                currentTime={currentTime}
                confirmDeadlineMinutes={settings.departureConfirmDeadlineMinutes ?? 5}
                onConfirmDeparture={handleConfirmActualDeparture}
                onViewTripDetails={(t) => setSelectedTrip(t)}
              />
              <DashboardAlertsStrip
                alerts={alerts}
                onAcknowledgeAlert={handleAcknowledgeAlert}
                onOpenAllAlerts={() => setActiveTab('alerts')}
              />
            </>
          )}

          {/* Operational KPI Cards (hidden on Statistics & Users views) */}
          {activeTab !== 'statistics' && activeTab !== 'users' && (
            <KPICards
              kpis={kpis}
              operationalDate={currentOperationalDate}
              onOpenDelayedDrawer={() => setIsDelayedDrawerOpen(true)}
            />
          )}

          {/* Main Tab: الإحصائيات والتخطيط */}
          {activeTab === 'statistics' && (
            <StatisticsDashboard
              segments={routeSegments}
              routeMeta={routeMeta}
              currentTime={currentTime}
              settings={settings}
              exportedBy={currentUser.displayName}
              onOpenImport={() => setIsRouteImportModalOpen(true)}
              onOpenClassificationSettings={() => {
                setSettingsInitialTab('classification');
                setIsSettingsModalOpen(true);
              }}
              onRestoreSegments={handleRestoreRouteSegments}
            />
          )}

          {/* Operational Tabs */}
          {activeTab === 'dashboard' && (
            <div className="flex-1 flex flex-col gap-4 sm:gap-5 min-w-0">
              {isMapExpanded ? (
                <div className="flex-1 flex flex-col min-w-0 w-full">
                  <CityRouteMap
                    trips={computedTrips}
                    currentTime={currentTime}
                    onSelectTrip={(t) => setSelectedTrip(t)}
                    isExpanded={true}
                    onToggleExpand={() => setIsMapExpanded(false)}
                  />
                </div>
              ) : (
                <>
                  {/* Main Area: Two Columns (Wide Movement/Map Card + 340px Narrow Column) */}
                  <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_340px] gap-4 sm:gap-5 items-start">
                    <div className="min-w-0 w-full">
                      <AnimatedBusMovementCenter
                        trips={computedTrips}
                        currentTime={currentTime}
                        onSelectTrip={(t) => setSelectedTrip(t)}
                        onOpenImport={() => setIsImportModalOpen(true)}
                        enableDashboardFeatures={true}
                        viewMode={dashboardMovementView}
                        onChangeViewMode={setDashboardMovementView}
                        mapContent={
                          <CityRouteMap
                            trips={computedTrips}
                            currentTime={currentTime}
                            onSelectTrip={(t) => setSelectedTrip(t)}
                            isExpanded={false}
                            onToggleExpand={() => setIsMapExpanded(true)}
                            embedded={true}
                          />
                        }
                      />
                    </div>

                    <div className="w-full flex flex-col gap-4 min-w-0">
                      <UpcomingDeparturesBoard
                        trips={computedTrips}
                        currentTime={currentTime}
                        onSelectTrip={(t) => setSelectedTrip(t)}
                        operationalDate={currentOperationalDate}
                        timeZone={settings.timeZone}
                      />
                      <TodayStatusCard trips={computedTrips} kpis={kpis} currentTime={currentTime} />
                    </div>
                  </div>

                  {/* Collapsible Secondary Widgets ("المزيد") */}
                  <div className="flex flex-col gap-3">
                    <div className="flex justify-start">
                      <button
                        type="button"
                        onClick={() => setShowMoreDashboard((prev) => !prev)}
                        aria-expanded={showMoreDashboard}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl card-white hover:border-[#9B84D6] text-[13px] font-bold text-[#2D0184] dark:text-slate-100 transition-colors cursor-pointer"
                      >
                        <span>المزيد</span>
                        {showMoreDashboard ? (
                          <ChevronUp className="w-4 h-4 text-[#2E76C1]" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-[#2E76C1]" />
                        )}
                      </button>
                    </div>

                    {showMoreDashboard && (
                      <div className="flex flex-col gap-4">
                        <LiveTripStartBanner
                          trips={computedTrips}
                          currentTime={currentTime}
                          newlyStartedIds={newlyStartedIds}
                          dismissedIds={dismissedLaunchIds}
                          onSelectTrip={(t) => setSelectedTrip(t)}
                          onDismissTrip={(id) =>
                            setDismissedLaunchIds((prev) => {
                              const next = new Set(prev);
                              next.add(id);
                              return next;
                            })
                          }
                        />
                        <BottomPanels
                          trips={computedTrips}
                          alerts={alerts}
                          hideAlertsPanel={true}
                        />
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          )}

          {activeTab === 'movement' && (
            <div className="flex-1 flex flex-col gap-4">
              <CityRouteMap
                trips={computedTrips}
                currentTime={currentTime}
                onSelectTrip={(t) => setSelectedTrip(t)}
              />
              <AnimatedBusMovementCenter
                trips={computedTrips}
                currentTime={currentTime}
                onSelectTrip={(t) => setSelectedTrip(t)}
                onOpenImport={() => setIsImportModalOpen(true)}
              />
            </div>
          )}

          {activeTab === 'schedule' && (
            <div className="flex-1 flex flex-col gap-3.5">
              <DailyTripTimeline
                trips={computedTrips}
                currentTime={currentTime}
                selectedTripId={activeSelectedTrip?.id ?? null}
                onSelectTrip={(t) => setSelectedTrip(t)}
                enableArchive={true}
                currentUser={currentUser}
                onDeleteCurrentSchedule={handleClearAllData}
                autoArchiveNotice={autoArchiveNotice}
                onDismissAutoArchiveNotice={() => setAutoArchiveNotice(null)}
                onRestoreArchive={(restoredTrips) => {
                  const nowMs = Date.now();
                  const editor = currentUser?.uid || 'local';
                  backupCurrentActiveSchedule('before_restore_archive');

                  const normalized = restoredTrips.map((t, idx) => {
                    const id = t.id || `restored-${idx}-${nowMs}`;
                    restoredTripIdsRef.current.add(id);
                    const cleaned: Trip = {
                      ...t,
                      id,
                      isElapsedAtImport:
                        t.status === 'completed_scheduled' ? true : t.isElapsedAtImport,
                      updatedAt: nowMs,
                      updatedBy: editor,
                      deleted: false,
                    };
                    delete cleaned.deletedAt;
                    return cleaned;
                  });
                  const restoredIds = new Set(normalized.map((t) => t.id));
                  const softDeletedOld = softDeleteTrips(
                    rawTripsRef.current.filter((t) => !restoredIds.has(t.id)),
                    { nowMs, updatedBy: editor }
                  );
                  const nextAllTrips = capTripsForCloudStorage(
                    [...normalized, ...softDeletedOld],
                    10000
                  );

                  saveRestoredTripIdsToStorage(Array.from(restoredTripIdsRef.current));
                  setRawTrips(nextAllTrips);
                  setDataSource('scheduled');
                  persistActiveTrips(nextAllTrips, 'scheduled', { mutationMs: nowMs });
                }}
              />
            </div>
          )}

          {activeTab === 'alerts' && (
            <div className="flex-1 flex flex-col gap-3.5">
              <AlertCenter
                alerts={alerts}
                onAcknowledgeAlert={handleAcknowledgeAlert}
                onAcknowledgeAll={handleAcknowledgeAll}
              />
            </div>
          )}

          {activeTab === 'analytics' && (
            <div className="flex-1 flex flex-col gap-3.5">
              <OperationalAnalytics trips={computedTrips} />
            </div>
          )}

          {activeTab === 'users' && isGeneralManager && (
            <UserManagementPanel currentUser={currentUser} />
          )}
        </div>
      </div>

      {/* Modals */}
      <ExcelImportModal
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
        onConfirmImport={handleConfirmImport}
        existingTrips={activeRawTrips}
        onLoadDemoData={handleLoadDemoData}
        defaultOperationDate={currentOperationalDate}
      />

      <RouteExcelImportModal
        isOpen={isRouteImportModalOpen}
        onClose={() => setIsRouteImportModalOpen(false)}
        existingSegments={routeSegments}
        rules={routeMeta.classificationRules}
        currentUserUid={currentUser.uid}
        onConfirmUpsert={handleConfirmRouteUpsert}
      />

      <SettingsModal
        isOpen={isSettingsModalOpen}
        onClose={() => setIsSettingsModalOpen(false)}
        initialTab={settingsInitialTab}
        settings={settings}
        onSaveSettings={(newSettings) => {
          setSettings(newSettings);
          saveSettingsToStorage(newSettings);
          void saveTeamSettingsToCloud({
            peakDayThreshold: newSettings.peakDayThreshold ?? 35,
            departureConfirmDeadlineMinutes: newSettings.departureConfirmDeadlineMinutes ?? 5,
            tripTypeColors: newSettings.tripTypeColors ?? {},
          });
        }}
        onResetToDefaults={() => {
          setSettings(DEFAULT_SETTINGS);
          saveSettingsToStorage(DEFAULT_SETTINGS);
          void saveTeamSettingsToCloud({
            peakDayThreshold: DEFAULT_SETTINGS.peakDayThreshold ?? 35,
            departureConfirmDeadlineMinutes:
              DEFAULT_SETTINGS.departureConfirmDeadlineMinutes ?? 5,
            tripTypeColors: DEFAULT_SETTINGS.tripTypeColors ?? {},
          });
        }}
        onLoadDemoData={handleLoadDemoData}
        onClearAllData={handleClearAllData}
        onRestoreLatestBackup={handleRestoreLatestBackup}
        trips={statisticsTrips}
        routeMeta={routeMeta}
        routeSegments={routeSegments}
        onSaveRouteMeta={handleSaveRouteMeta}
      />

      <TripDetailDrawer
        trip={activeSelectedTrip}
        allTrips={computedTrips}
        onClose={() => setSelectedTrip(null)}
        onSelectTrip={(t) => setSelectedTrip(t)}
        onConfirmActualDeparture={handleConfirmActualDeparture}
        onConfirmActualArrival={handleConfirmActualArrival}
        onUpdateTripTimes={handleUpdateTripTimes}
        onCancelTrip={handleCancelTrip}
        onRestoreTrip={handleRestoreTrip}
      />

      <DelayedTripsDrawer
        isOpen={isDelayedDrawerOpen}
        onClose={() => setIsDelayedDrawerOpen(false)}
        trips={computedTrips}
        currentTime={currentTime}
        onSelectTrip={(t) => setSelectedTrip(t)}
      />

      <SyncConflictModal
        conflict={syncConflict}
        timeZone={settings.timeZone}
        isApplying={isApplyingSyncChoice}
        onChooseCloud={async () => {
          if (!syncConflict || !currentUser) return;
          setIsApplyingSyncChoice(true);
          try {
            const { local, cloud } = syncConflict;
            backupCurrentActiveSchedule('before_replace_with_cloud', local.trips, local.source);
            const mutationMs = cloud.updatedAtMs || Date.now();
            lastLocalMutationMsRef.current = mutationMs;
            setPendingCloudSyncFlag(false);
            saveTripsToStorage(cloud.trips, cloud.source, { mutationMs });
            setDataSource(cloud.source);
            setRawTrips(cloud.trips);
            startupReconcileDoneRef.current = true;
            setSyncConflict(null);
          } finally {
            setIsApplyingSyncChoice(false);
          }
        }}
        onChooseLocal={async () => {
          if (!syncConflict || !currentUser) return;
          setIsApplyingSyncChoice(true);
          try {
            const { local, cloud } = syncConflict;
            backupCurrentActiveSchedule('before_replace_with_local', cloud.trips, cloud.source);
            const nowMs = Date.now();
            const stampedLocal = stampTripsMetadata(local.trips, {
              nowMs,
              updatedBy: currentUser.uid,
            });
            lastLocalMutationMsRef.current = nowMs;
            saveTripsToStorage(stampedLocal, local.source, { mutationMs: nowMs });
            setDataSource(local.source);
            setRawTrips(stampedLocal);
            const ok = await saveActiveScheduleToCloud({
              trips: stampedLocal,
              dataSource: local.source,
              updatedByName: currentUser.displayName,
            });
            if (ok) setPendingCloudSyncFlag(false);
            startupReconcileDoneRef.current = true;
            setSyncConflict(null);
          } finally {
            setIsApplyingSyncChoice(false);
          }
        }}
        onMergeBoth={async (perTripChoices) => {
          if (!syncConflict || !currentUser) return;
          setIsApplyingSyncChoice(true);
          try {
            const { local, cloud, recommended } = syncConflict;
            const nowMs = Date.now();
            const analysis = analyzeAndMergePerTrip({
              localTrips: local.trips,
              cloudTrips: cloud.trips,
              localDocMs: local.updatedAtMs,
              cloudDocMs: cloud.updatedAtMs,
              resolutions: perTripChoices,
            });
            // Stamp resolved conflicting trips so the resolution becomes authoritative
            const conflictIdSet = new Set(Object.keys(perTripChoices));
            const merged = analysis.mergedTrips.map((t) =>
              conflictIdSet.has(t.id)
                ? { ...t, updatedAt: nowMs, updatedBy: currentUser.uid }
                : t
            );
            const mergedSource: DataSourceType =
              recommended === 'local' ? local.source : cloud.source;
            lastLocalMutationMsRef.current = nowMs;
            saveTripsToStorage(merged, mergedSource, { mutationMs: nowMs });
            setDataSource(mergedSource);
            setRawTrips(merged);
            const ok = await saveActiveScheduleToCloud({
              trips: merged,
              dataSource: mergedSource,
              updatedByName: currentUser.displayName,
            });
            if (ok) setPendingCloudSyncFlag(false);
            startupReconcileDoneRef.current = true;
            setSyncConflict(null);
          } finally {
            setIsApplyingSyncChoice(false);
          }
        }}
      />
    </div>
  );
}
