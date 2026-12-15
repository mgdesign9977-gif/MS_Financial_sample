import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { User } from 'firebase/auth';
import {
  RefreshCw,
  ExternalLink,
  RotateCcw,
  Search,
  Database,
  LogOut,
  Link2,
  ArrowRight,
  FileSpreadsheet,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import {
  initAuth,
  googleSignIn,
  logout,
  invalidateAccessToken,
} from './services/googleAuth';
import {
  DriveFileSummary,
  SpreadsheetMetadata,
  extractSpreadsheetOrFileId,
  listDriveSpreadsheets,
  getDriveFileMeta,
  getSpreadsheetMetadata,
  getSheetValues,
  getDriveCsvRows,
  fetchPublicGoogleSheetCsv,
  fetchAttachedSampleRows,
  WorkspaceApiError,
} from './services/googleSheets';
import { parseSheetGrid, ParsedDataset } from './utils/sheetParser';
import {
  DashboardFilters,
  INITIAL_FILTERS,
  computeDashboardAnalytics,
  formatCurrency,
  formatNumber,
} from './utils/analytics';
import { SignedOutConnect } from './components/SignedOutConnect';
import { SourceModal } from './components/SourceModal';
import { KpiScorecardStrip } from './components/KpiScorecardStrip';
import {
  SalesProfitTimeChart,
  SegmentBreakdownChart,
  CountryDonutChart,
  GrossToNetBridge,
  DiscountImpactChart,
  CountrySegmentMatrix,
  CountryTrendLines,
} from './components/Charts';
import { DataExplorer } from './components/DataExplorer';

type ReportPage = 'overview' | 'products' | 'geography' | 'explorer';
type SyncIntervalSec = 3 | 10 | 30 | 0; // 0 = manual only

interface ConnectedSource {
  kind: 'google_sheet' | 'drive_csv' | 'public_sheet' | 'attached_sample';
  id: string;
  gid?: number;
  name: string;
  webViewLink?: string;
  spreadsheetMeta?: SpreadsheetMetadata;
  activeTabTitle?: string;
  modifiedTime?: string;
}

const SAVED_SOURCE_KEY = 'sheetlens_last_source_v1';

export default function App() {
  // Auth State
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  // Navigation & Modal State
  const [activePage, setActivePage] = useState<ReportPage>('overview');
  const [isSourceModalOpen, setIsSourceModalOpen] = useState(false);

  // Data Source & Live Sync State
  const [source, setSource] = useState<ConnectedSource | null>(null);
  const [dataset, setDataset] = useState<ParsedDataset | null>(null);
  const [isLoadingData, setIsLoadingData] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncIntervalSec, setSyncIntervalSec] = useState<SyncIntervalSec>(3);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);
  const [syncBanner, setSyncBanner] = useState<string | null>(null);
  const [dataError, setDataError] = useState<string | null>(null);
  const [changedFingerprints, setChangedFingerprints] = useState<Set<string>>(
    new Set()
  );

  // Empty-state Drive list & link input
  const [quickLinkInput, setQuickLinkInput] = useState('');
  const [quickDriveFiles, setQuickDriveFiles] = useState<DriveFileSummary[]>([]);
  const [isLoadingQuickFiles, setIsLoadingQuickFiles] = useState(false);

  // Looker Studio Filters
  const [filters, setFilters] = useState<DashboardFilters>(INITIAL_FILTERS);

  const sourceRef = useRef<ConnectedSource | null>(null);
  const datasetRef = useRef<ParsedDataset | null>(null);
  sourceRef.current = source;
  datasetRef.current = dataset;

  const handleAuthExpired = useCallback(() => {
    invalidateAccessToken();
    setToken(null);
    setNeedsAuth(true);
    setAuthNotice('Your Google session expired. Sign in again to resume live sheet sync.');
  }, []);

  useEffect(() => {
    const unsubscribe = initAuth(
      (signedInUser, accessToken) => {
        setUser(signedInUser);
        setToken(accessToken);
        setNeedsAuth(false);
        setIsCheckingAuth(false);
      },
      () => {
        setUser(null);
        setToken(null);
        setNeedsAuth(true);
        setIsCheckingAuth(false);
      }
    );
    return unsubscribe;
  }, []);

  const applyParsedDataset = useCallback(
    (nextParsed: ParsedDataset, isBackgroundRefresh: boolean) => {
      const prev = datasetRef.current;
      if (prev && prev.gridHash === nextParsed.gridHash) {
        setLastSyncedAt(new Date());
        return false;
      }

      if (prev && isBackgroundRefresh) {
        const diff = new Set<string>();
        nextParsed.rowFingerprints.forEach((fp) => {
          if (!prev.rowFingerprints.has(fp)) diff.add(fp);
        });
        setChangedFingerprints(diff);
        const nowStr = new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        });
        setSyncBanner(
          diff.size > 0
            ? `Sheet updated at ${nowStr} (${diff.size} updated/new row${diff.size === 1 ? '' : 's'})`
            : `Sheet updated at ${nowStr}`
        );
      } else {
        setChangedFingerprints(new Set());
        setSyncBanner(null);
      }

      setDataset(nextParsed);
      setLastSyncedAt(new Date());
      return true;
    },
    []
  );

  const connectGoogleFile = useCallback(
    async (fileId: string, preferredGid?: number, preferredTabTitle?: string) => {
      if (!token) return;
      setIsLoadingData(true);
      setDataError(null);

      try {
        const fileMeta = await getDriveFileMeta(token, fileId);
        const isCsv =
          fileMeta.mimeType === 'text/csv' ||
          fileMeta.name.toLowerCase().endsWith('.csv');

        if (isCsv) {
          const grid = await getDriveCsvRows(token, fileId);
          const parsed = parseSheetGrid(grid);
          const nextSource: ConnectedSource = {
            kind: 'drive_csv',
            id: fileId,
            name: fileMeta.name,
            webViewLink: fileMeta.webViewLink,
            modifiedTime: fileMeta.modifiedTime,
          };
          setSource(nextSource);
          setFilters(INITIAL_FILTERS);
          applyParsedDataset(parsed, false);
          localStorage.setItem(
            SAVED_SOURCE_KEY,
            JSON.stringify({ id: fileId })
          );
          return;
        }

        const spreadsheetMeta = await getSpreadsheetMetadata(token, fileId);
        const tabs = spreadsheetMeta.sheets;
        let selectedTab = tabs[0]?.title || 'Sheet1';

        if (preferredTabTitle && tabs.some((t) => t.title === preferredTabTitle)) {
          selectedTab = preferredTabTitle;
        } else if (preferredGid !== undefined) {
          const match = tabs.find((t) => t.sheetId === preferredGid);
          if (match) selectedTab = match.title;
        }

        const grid = await getSheetValues(token, fileId, selectedTab);
        const parsed = parseSheetGrid(grid);

        const nextSource: ConnectedSource = {
          kind: 'google_sheet',
          id: fileId,
          name: spreadsheetMeta.title || fileMeta.name,
          webViewLink: spreadsheetMeta.spreadsheetUrl || fileMeta.webViewLink,
          spreadsheetMeta,
          activeTabTitle: selectedTab,
          modifiedTime: fileMeta.modifiedTime,
        };

        setSource(nextSource);
        setFilters(INITIAL_FILTERS);
        applyParsedDataset(parsed, false);
        localStorage.setItem(
          SAVED_SOURCE_KEY,
          JSON.stringify({ id: fileId, tabTitle: selectedTab })
        );
      } catch (err: any) {
        if (err instanceof WorkspaceApiError && err.status === 401) {
          handleAuthExpired();
          return;
        }
        setDataError(
          err?.message ||
            'Unable to read that Google Sheet. Verify the link and sharing permissions.'
        );
        throw err;
      } finally {
        setIsLoadingData(false);
      }
    },
    [token, applyParsedDataset, handleAuthExpired]
  );

  const loadAttachedSample = useCallback(async () => {
    setIsLoadingData(true);
    setDataError(null);
    try {
      const grid = await fetchAttachedSampleRows();
      const parsed = parseSheetGrid(grid);
      setSource({
        kind: 'attached_sample',
        id: 'attached_financial_sample',
        name: 'Financial_Sample (Attached CSV)',
      });
      setFilters(INITIAL_FILTERS);
      applyParsedDataset(parsed, false);
      setNeedsAuth(false);
    } catch (err: any) {
      setDataError(err?.message || 'Unable to load attached Financial_Sample CSV.');
    } finally {
      setIsLoadingData(false);
    }
  }, [applyParsedDataset]);

  const connectPublicSheet = useCallback(
    async (rawUrl: string) => {
      const parsedRef = extractSpreadsheetOrFileId(rawUrl);
      if (!parsedRef) {
        throw new Error(
          'Please paste a valid Google Sheets URL (e.g. https://docs.google.com/spreadsheets/d/...).'
        );
      }
      setIsLoadingData(true);
      setDataError(null);
      try {
        const grid = await fetchPublicGoogleSheetCsv(
          parsedRef.fileId,
          parsedRef.gid
        );
        const parsed = parseSheetGrid(grid);
        setSource({
          kind: 'public_sheet',
          id: parsedRef.fileId,
          gid: parsedRef.gid,
          name: `Public Sheet (${parsedRef.fileId.slice(0, 8)}...)`,
          webViewLink: `https://docs.google.com/spreadsheets/d/${parsedRef.fileId}/edit`,
        });
        setFilters(INITIAL_FILTERS);
        applyParsedDataset(parsed, false);
        setNeedsAuth(false);
      } finally {
        setIsLoadingData(false);
      }
    },
    [applyParsedDataset]
  );

  const switchSheetTab = async (newTabTitle: string) => {
    if (!token || !source || source.kind !== 'google_sheet') return;
    setIsLoadingData(true);
    setDataError(null);
    try {
      const grid = await getSheetValues(token, source.id, newTabTitle);
      const parsed = parseSheetGrid(grid);
      setSource((prev) =>
        prev ? { ...prev, activeTabTitle: newTabTitle } : prev
      );
      setFilters(INITIAL_FILTERS);
      applyParsedDataset(parsed, false);
      localStorage.setItem(
        SAVED_SOURCE_KEY,
        JSON.stringify({ id: source.id, tabTitle: newTabTitle })
      );
    } catch (err: any) {
      if (err instanceof WorkspaceApiError && err.status === 401) {
        handleAuthExpired();
        return;
      }
      setDataError(err?.message || 'Failed to switch sheet tab.');
    } finally {
      setIsLoadingData(false);
    }
  };

  // Sync / Poll function
  const syncNow = useCallback(
    async (isBackground = false) => {
      const currentSource = sourceRef.current;
      if (!currentSource) return;

      if (currentSource.kind === 'attached_sample') {
        if (!isBackground) {
          await loadAttachedSample();
        }
        return;
      }

      if (currentSource.kind === 'public_sheet') {
        if (!isBackground) setIsSyncing(true);
        try {
          const grid = await fetchPublicGoogleSheetCsv(
            currentSource.id,
            currentSource.gid
          );
          const parsed = parseSheetGrid(grid);
          applyParsedDataset(parsed, isBackground);
          setDataError(null);
        } catch (err: any) {
          if (!isBackground) {
            setDataError(err?.message || 'Sync failed.');
          }
        } finally {
          if (!isBackground) setIsSyncing(false);
        }
        return;
      }

      if (!token) return;
      if (!isBackground) setIsSyncing(true);

      try {
        if (currentSource.kind === 'drive_csv') {
          const meta = await getDriveFileMeta(token, currentSource.id);
          if (
            !isBackground ||
            meta.modifiedTime !== currentSource.modifiedTime
          ) {
            const grid = await getDriveCsvRows(token, currentSource.id);
            const parsed = parseSheetGrid(grid);
            setSource((prev) =>
              prev ? { ...prev, modifiedTime: meta.modifiedTime, name: meta.name } : prev
            );
            applyParsedDataset(parsed, isBackground);
          } else {
            setLastSyncedAt(new Date());
          }
        } else if (
          currentSource.kind === 'google_sheet' &&
          currentSource.activeTabTitle
        ) {
          // Fetch sheet values directly so cell edits are detected immediately without Drive metadata lag
          const grid = await getSheetValues(
            token,
            currentSource.id,
            currentSource.activeTabTitle
          );
          const parsed = parseSheetGrid(grid);
          applyParsedDataset(parsed, isBackground);
        }
        setDataError(null);
      } catch (err: any) {
        if (err instanceof WorkspaceApiError && err.status === 401) {
          handleAuthExpired();
          return;
        }
        if (!isBackground) {
          setDataError(err?.message || 'Sync failed.');
        }
      } finally {
        if (!isBackground) setIsSyncing(false);
      }
    },
    [token, applyParsedDataset, handleAuthExpired, loadAttachedSample]
  );

  // Automatic polling + tab-focus instant sync
  useEffect(() => {
    if (!source || source.kind === 'attached_sample') return;
    if (source.kind !== 'public_sheet' && !token) return;
    if (syncIntervalSec === 0) return;

    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        syncNow(true);
      }
    }, syncIntervalSec * 1000);

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        syncNow(true);
      }
    };

    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, [token, source, syncIntervalSec, syncNow]);

  // After sign-in: restore last saved Google Sheet if present, and load Drive files for quick selection
  useEffect(() => {
    if (!token || needsAuth) return;

    const loadInitial = async () => {
      const savedRaw = localStorage.getItem(SAVED_SOURCE_KEY);
      if (savedRaw && !sourceRef.current) {
        try {
          const saved = JSON.parse(savedRaw);
          if (saved?.id) {
            await connectGoogleFile(saved.id, undefined, saved.tabTitle);
            return;
          }
        } catch {
          localStorage.removeItem(SAVED_SOURCE_KEY);
        }
      }

      // Load user's Drive spreadsheets for the source-picker view
      if (!sourceRef.current) {
        setIsLoadingQuickFiles(true);
        try {
          const files = await listDriveSpreadsheets(token);
          setQuickDriveFiles(files);
        } catch (err: any) {
          if (err instanceof WorkspaceApiError && err.status === 401) {
            handleAuthExpired();
          }
        } finally {
          setIsLoadingQuickFiles(false);
        }
      }
    };

    loadInitial();
  }, [token, needsAuth, connectGoogleFile, handleAuthExpired]);

  const handleLogin = async () => {
    setIsLoggingIn(true);
    setAuthNotice(null);
    try {
      const result = await googleSignIn();
      if (result) {
        setToken(result.accessToken);
        setUser(result.user);
        setNeedsAuth(false);
      }
    } catch (err: any) {
      const code = err?.code || '';
      if (code === 'auth/unauthorized-domain') {
        setAuthNotice(
          `Add "${window.location.hostname}" to Firebase Authentication -> Settings -> Authorized domains to enable Google Sign-In on this host, or load a public sheet link / attached CSV below.`
        );
      } else {
        setAuthNotice(
          err?.message?.includes('popup')
            ? 'Sign-in pop-up was closed or blocked. Please allow pop-ups and try again.'
            : 'Could not complete Google Sign-In. Please try again.'
        );
      }
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleSignOut = async () => {
    await logout();
    setSource(null);
    setDataset(null);
    setToken(null);
    setUser(null);
    setNeedsAuth(true);
  };

  const handleQuickLinkSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setDataError(null);
    const parsed = extractSpreadsheetOrFileId(quickLinkInput);
    if (!parsed) {
      setDataError(
        'Please paste a valid Google Sheets URL, Drive file link, or Spreadsheet ID.'
      );
      return;
    }
    try {
      await connectGoogleFile(parsed.fileId, parsed.gid);
      setQuickLinkInput('');
    } catch {
      // handled in connectGoogleFile
    }
  };

  const analytics = useMemo(() => {
    return computeDashboardAnalytics(dataset?.rows ?? [], filters);
  }, [dataset, filters]);

  const hasActiveFilters =
    filters.year !== 'ALL' ||
    filters.segment !== 'ALL' ||
    filters.country !== 'ALL' ||
    filters.product !== 'ALL' ||
    filters.discountBand !== 'ALL' ||
    filters.monthKey !== 'ALL' ||
    filters.searchQuery.trim() !== '';

  if (isCheckingAuth) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center">
        <div className="flex items-center gap-3 text-sm text-slate-600">
          <RefreshCw className="w-4 h-4 animate-spin text-blue-600" />
          <span>Checking Google Workspace session...</span>
        </div>
      </div>
    );
  }

  if (needsAuth) {
    return (
      <SignedOutConnect
        onSignIn={handleLogin}
        isSigningIn={isLoggingIn}
        notice={authNotice}
        onOpenPublicSheet={connectPublicSheet}
        onOpenAttachedSample={loadAttachedSample}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 flex flex-col">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single-element brand wordmark */}
        <button
          type="button"
          onClick={() => setActivePage('overview')}
          className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 text-left"
        >
          SheetLens Studio
        </button>

        {/* Zone 2: 4 single-line report page links */}
        <nav
          aria-label="Report Pages"
          className="hidden md:flex items-center gap-6 text-sm font-medium"
        >
          {(
            [
              { id: 'overview', label: 'Overview' },
              { id: 'products', label: 'Products & Margins' },
              { id: 'geography', label: 'Geography & Segments' },
              { id: 'explorer', label: 'Data Explorer' },
            ] as const
          ).map((item) => {
            const active = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActivePage(item.id)}
                className={`h-16 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-blue-600 text-blue-700 font-semibold'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="flex items-center gap-3 shrink-0">
          {token ? (
            <button
              type="button"
              onClick={() => setIsSourceModalOpen(true)}
              className="h-9 px-4 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-2"
            >
              <Database className="w-3.5 h-3.5" />
              <span>{source ? 'Change Sheet' : 'Connect Sheet'}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleLogin}
              disabled={isLoggingIn}
              className="h-9 px-4 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {isLoggingIn ? 'Connecting...' : 'Sign in with Google'}
            </button>
          )}
        </div>
      </header>

      {/* Mobile Nav Tabs */}
      <div className="md:hidden bg-white border-b border-slate-200 px-4 py-2 flex items-center gap-2 overflow-x-auto">
        {(
          [
            { id: 'overview', label: 'Overview' },
            { id: 'products', label: 'Products' },
            { id: 'geography', label: 'Geography' },
            { id: 'explorer', label: 'Explorer' },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setActivePage(item.id)}
            className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 ${
              activePage === item.id
                ? 'bg-blue-50 text-blue-700 font-semibold'
                : 'text-slate-600'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {/* Source & Live Sync Control Strip */}
        <section className="bg-white border border-slate-200 rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
              <span className="text-sm font-semibold text-slate-900 truncate max-w-[260px] sm:max-w-sm">
                {source ? source.name : 'No spreadsheet connected yet'}
              </span>
            </div>

            {source?.kind === 'google_sheet' &&
              source.spreadsheetMeta &&
              source.spreadsheetMeta.sheets.length > 0 && (
                <div className="flex items-center gap-1.5 text-xs text-slate-600">
                  <span className="text-slate-400">/</span>
                  <label htmlFor="tab-select" className="sr-only">
                    Sheet Tab
                  </label>
                  <select
                    id="tab-select"
                    value={source.activeTabTitle || ''}
                    onChange={(e) => switchSheetTab(e.target.value)}
                    className="h-8 px-2 bg-slate-50 border border-slate-200 rounded-md text-xs font-medium text-slate-800 focus:outline-none focus:border-blue-600"
                  >
                    {source.spreadsheetMeta.sheets.map((tab) => (
                      <option key={tab.sheetId} value={tab.title}>
                        {tab.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}

            {source?.webViewLink && (
              <a
                href={source.webViewLink}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs font-medium text-blue-600 hover:text-blue-800 inline-flex items-center gap-1 whitespace-nowrap"
              >
                <span>Open Sheet</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            {source && source.kind !== 'attached_sample' && (
              <>
                <div className="flex items-center gap-2 text-slate-600">
                  {syncIntervalSec > 0 && (
                    <span
                      className="w-2 h-2 rounded-full bg-emerald-500"
                      aria-hidden="true"
                    />
                  )}
                  <label htmlFor="sync-interval" className="text-slate-500">
                    Auto-sync
                  </label>
                  <select
                    id="sync-interval"
                    value={syncIntervalSec}
                    onChange={(e) =>
                      setSyncIntervalSec(Number(e.target.value) as SyncIntervalSec)
                    }
                    className="h-8 px-2 bg-slate-50 border border-slate-200 rounded-md text-xs font-medium text-slate-800 focus:outline-none focus:border-blue-600"
                  >
                    <option value={3}>Instant (3s)</option>
                    <option value={10}>Every 10s</option>
                    <option value={30}>Every 30s</option>
                    <option value={0}>Manual only</option>
                  </select>
                </div>

                <button
                  type="button"
                  onClick={() => syncNow(false)}
                  disabled={isSyncing || isLoadingData}
                  className="h-8 px-3 border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-medium rounded-md inline-flex items-center gap-1.5 transition-colors"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`}
                  />
                  <span>Sync Now</span>
                </button>
              </>
            )}

            {lastSyncedAt && (
              <span className="text-slate-500 font-mono-nums">
                Synced{' '}
                {lastSyncedAt.toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                })}
              </span>
            )}

            <span className="text-slate-300 hidden sm:inline">|</span>

            <div className="flex items-center gap-2 text-slate-600">
              <span className="hidden sm:inline truncate max-w-[160px]">
                {user?.email}
              </span>
              <button
                type="button"
                onClick={handleSignOut}
                className="h-8 px-2.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md inline-flex items-center gap-1.5 transition-colors"
                title="Sign out"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Sign out</span>
              </button>
            </div>
          </div>
        </section>

        {/* Real Sync Notification or Error Banner */}
        {syncBanner && (
          <div className="px-4 py-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{syncBanner}</span>
            </div>
            <button
              type="button"
              onClick={() => setSyncBanner(null)}
              className="text-emerald-700 hover:text-emerald-900 font-medium"
            >
              Dismiss
            </button>
          </div>
        )}

        {dataError && (
          <div
            role="alert"
            className="px-4 py-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-900 flex flex-wrap items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
              <span>{dataError}</span>
            </div>
            {source && (
              <button
                type="button"
                onClick={() => syncNow(false)}
                className="px-3 py-1 bg-white border border-red-200 rounded text-red-800 font-medium hover:bg-red-100"
              >
                Retry
              </button>
            )}
          </div>
        )}

        {/* Loading Skeleton */}
        {isLoadingData && !dataset && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <div
                  key={n}
                  className="h-28 bg-white border border-slate-200 rounded-xl p-4 animate-pulse"
                />
              ))}
            </div>
            <div className="h-80 bg-white border border-slate-200 rounded-xl animate-pulse" />
          </div>
        )}

        {/* First-time Connected Empty State: Paste Sheet Link or Pick from Drive */}
        {!source && !isLoadingData && (
          <section className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
            <div className="max-w-2xl space-y-2">
              <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
                Paste your Google Sheet link or pick a spreadsheet from Drive
              </h1>
              <p className="text-sm text-slate-600">
                Once connected, this Looker Studio dashboard automatically checks
                for changes every 3 seconds and whenever you switch back to this
                tab.
              </p>
            </div>

            <form
              onSubmit={handleQuickLinkSubmit}
              className="flex flex-col sm:flex-row gap-3 max-w-2xl"
            >
              <div className="relative flex-1">
                <Link2 className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={quickLinkInput}
                  onChange={(e) => setQuickLinkInput(e.target.value)}
                  placeholder="https://docs.google.com/spreadsheets/d/your-sheet-id/edit"
                  className="w-full h-11 pl-10 pr-4 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>
              <button
                type="submit"
                disabled={!quickLinkInput.trim()}
                className="h-11 px-5 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-sm font-semibold rounded-lg transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
              >
                <span>Load Live Dashboard</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>

            <div className="pt-4 border-t border-slate-100 grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-8 space-y-3">
                <h2 className="text-xs font-semibold text-slate-700">
                  Recent Google Drive Spreadsheets
                </h2>
                {isLoadingQuickFiles ? (
                  <div className="space-y-2">
                    {[1, 2, 3].map((n) => (
                      <div
                        key={n}
                        className="h-12 bg-slate-100 rounded-lg animate-pulse"
                      />
                    ))}
                  </div>
                ) : quickDriveFiles.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4">
                    No Google Sheets or CSV files appeared in your recent Drive
                    list. Paste your sheet link above to connect directly.
                  </p>
                ) : (
                  <div className="border border-slate-200 rounded-lg divide-y divide-slate-100 max-h-72 overflow-y-auto">
                    {quickDriveFiles.slice(0, 10).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => connectGoogleFile(f.id)}
                        className="w-full px-4 py-3 text-left flex items-center justify-between gap-4 hover:bg-slate-50 transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-slate-900 truncate">
                              {f.name}
                            </p>
                            <p className="text-xs text-slate-500 truncate">
                              Modified{' '}
                              {new Date(f.modifiedTime).toLocaleDateString()}
                              {f.ownerName ? ` · ${f.ownerName}` : ''}
                            </p>
                          </div>
                        </div>
                        <span className="text-xs font-semibold text-blue-600 whitespace-nowrap shrink-0">
                          Connect
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="lg:col-span-4 bg-slate-50 border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <h2 className="text-sm font-semibold text-slate-900">
                    Attached CSV Sample
                  </h2>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Want to explore the dashboard immediately using the
                    Financial_Sample file you attached while preparing your
                    Google Sheet link?
                  </p>
                </div>
                <button
                  type="button"
                  onClick={loadAttachedSample}
                  className="h-10 px-4 bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 text-xs font-semibold rounded-lg transition-colors"
                >
                  Open Attached Financial_Sample
                </button>
              </div>
            </div>
          </section>
        )}

        {/* Active Dashboard Canvas */}
        {source && dataset && (
          <>
            {/* Looker Studio Interactive Filter Control Bar */}
            <section
              aria-label="Report Filters"
              className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-end gap-3"
            >
              <div className="flex flex-col gap-1 min-w-[110px]">
                <label
                  htmlFor="filter-year"
                  className="text-[11px] font-medium text-slate-500"
                >
                  Year
                </label>
                <select
                  id="filter-year"
                  value={filters.year}
                  onChange={(e) =>
                    setFilters((f) => ({ ...f, year: e.target.value, monthKey: 'ALL' }))
                  }
                  className="h-9 px-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-800 focus:outline-none focus:border-blue-600"
                >
                  <option value="ALL">All Years</option>
                  {analytics.filterOptions.years.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-1 min-w-[140px]">
                <label
                  htmlFor="filter-segment"
                  className="text-[11px] font-medium text-slate-500"
                >
                  Segment
                </label>
                <select
                  id="filter-segment"
                  value={filters.segment}
                  onChange={(e) =>
                    setFilters((f) => ({ ...f, segment: e.target.value }))
                  }
                  className="h-9 px-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-800 focus:outline-none focus:border-blue-600"
                >
                  <option value="ALL">All Segments</option>
                  {analytics.filterOptions.segments.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-1 min-w-[155px]">
                <label
                  htmlFor="filter-country"
                  className="text-[11px] font-medium text-slate-500"
                >
                  Country
                </label>
                <select
                  id="filter-country"
                  value={filters.country}
                  onChange={(e) =>
                    setFilters((f) => ({ ...f, country: e.target.value }))
                  }
                  className="h-9 px-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-800 focus:outline-none focus:border-blue-600"
                >
                  <option value="ALL">All Countries</option>
                  {analytics.filterOptions.countries.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-1 min-w-[130px]">
                <label
                  htmlFor="filter-product"
                  className="text-[11px] font-medium text-slate-500"
                >
                  Product
                </label>
                <select
                  id="filter-product"
                  value={filters.product}
                  onChange={(e) =>
                    setFilters((f) => ({ ...f, product: e.target.value }))
                  }
                  className="h-9 px-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-800 focus:outline-none focus:border-blue-600"
                >
                  <option value="ALL">All Products</option>
                  {analytics.filterOptions.products.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-1 min-w-[130px]">
                <label
                  htmlFor="filter-discount"
                  className="text-[11px] font-medium text-slate-500"
                >
                  Discount Band
                </label>
                <select
                  id="filter-discount"
                  value={filters.discountBand}
                  onChange={(e) =>
                    setFilters((f) => ({ ...f, discountBand: e.target.value }))
                  }
                  className="h-9 px-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-800 focus:outline-none focus:border-blue-600"
                >
                  <option value="ALL">All Bands</option>
                  {analytics.filterOptions.discountBands.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-1 flex-1 min-w-[180px]">
                <label
                  htmlFor="filter-search"
                  className="text-[11px] font-medium text-slate-500"
                >
                  Search Records
                </label>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="filter-search"
                    type="text"
                    value={filters.searchQuery}
                    onChange={(e) =>
                      setFilters((f) => ({ ...f, searchQuery: e.target.value }))
                    }
                    placeholder="Filter by product, country, segment..."
                    className="w-full h-9 pl-8 pr-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800 focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={() => setFilters(INITIAL_FILTERS)}
                  className="h-9 px-3 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset</span>
                </button>
              )}
            </section>

            {/* Scorecard Strip (always visible on Overview, Products, Geography) */}
            {activePage !== 'explorer' && (
              <KpiScorecardStrip
                kpis={analytics.kpis}
                timeSeries={analytics.timeSeries}
              />
            )}

            {/* Page 1: Overview */}
            {activePage === 'overview' && (
              <div className="space-y-6">
                <section className="bg-white border border-slate-200 rounded-xl p-5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
                    <div>
                      <h2 className="font-display text-base font-semibold text-slate-900">
                        Sales, COGS &amp; Profit Over Time
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Monthly performance across {analytics.timeSeries.length}{' '}
                        periods · Click any month bar to cross-filter
                      </p>
                    </div>
                  </div>
                  <SalesProfitTimeChart
                    data={analytics.timeSeries}
                    selectedMonthKey={filters.monthKey}
                    onSelectMonth={(mk) =>
                      setFilters((f) => ({ ...f, monthKey: mk }))
                    }
                  />
                </section>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
                  <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
                    <div className="mb-4">
                      <h2 className="font-display text-base font-semibold text-slate-900">
                        Revenue &amp; Margin by Segment
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Net sales compared against profit contribution
                      </p>
                    </div>
                    <SegmentBreakdownChart
                      data={analytics.bySegment}
                      selectedSegment={filters.segment}
                      onSelectSegment={(seg) =>
                        setFilters((f) => ({ ...f, segment: seg }))
                      }
                    />
                  </section>

                  <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
                    <div className="mb-4">
                      <h2 className="font-display text-base font-semibold text-slate-900">
                        Net Sales Share by Country
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Click a country slice or row to cross-filter the report
                      </p>
                    </div>
                    <CountryDonutChart
                      data={analytics.byCountry}
                      selectedCountry={filters.country}
                      onSelectCountry={(country) =>
                        setFilters((f) => ({ ...f, country }))
                      }
                    />
                  </section>
                </div>

                {/* Product Summary Table */}
                <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
                    <div>
                      <h2 className="font-display text-base font-semibold text-slate-900">
                        Product Performance Summary
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Click any product row to filter the entire dashboard
                      </p>
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs border-collapse">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                          <th className="text-left py-2.5 px-4 font-semibold">
                            Product
                          </th>
                          <th className="text-right py-2.5 px-4 font-semibold">
                            Deals
                          </th>
                          <th className="text-right py-2.5 px-4 font-semibold">
                            Units Sold
                          </th>
                          <th className="text-right py-2.5 px-4 font-semibold">
                            Gross Sales
                          </th>
                          <th className="text-right py-2.5 px-4 font-semibold">
                            Discounts
                          </th>
                          <th className="text-right py-2.5 px-4 font-semibold">
                            Net Sales
                          </th>
                          <th className="text-right py-2.5 px-4 font-semibold">
                            COGS
                          </th>
                          <th className="text-right py-2.5 px-4 font-semibold">
                            Profit
                          </th>
                          <th className="text-right py-2.5 px-4 font-semibold">
                            Margin
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {analytics.byProduct.map((p) => {
                          const isSelected = filters.product === p.name;
                          return (
                            <tr
                              key={p.name}
                              onClick={() =>
                                setFilters((f) => ({
                                  ...f,
                                  product:
                                    f.product === p.name ? 'ALL' : p.name,
                                }))
                              }
                              className={`h-10 cursor-pointer transition-colors hover:bg-slate-50 ${
                                isSelected ? 'bg-blue-50/70' : ''
                              }`}
                            >
                              <td className="px-4 font-semibold text-slate-900">
                                {p.name}
                              </td>
                              <td className="px-4 text-right font-mono-nums text-slate-600">
                                {p.dealCount}
                              </td>
                              <td className="px-4 text-right font-mono-nums text-slate-700">
                                {formatNumber(p.units)}
                              </td>
                              <td className="px-4 text-right font-mono-nums text-slate-600">
                                {formatCurrency(p.grossSales)}
                              </td>
                              <td className="px-4 text-right font-mono-nums text-amber-700">
                                {formatCurrency(p.discounts)}
                              </td>
                              <td className="px-4 text-right font-mono-nums font-medium text-slate-900">
                                {formatCurrency(p.sales)}
                              </td>
                              <td className="px-4 text-right font-mono-nums text-slate-600">
                                {formatCurrency(p.cogs)}
                              </td>
                              <td
                                className={`px-4 text-right font-mono-nums font-semibold ${
                                  p.profit >= 0
                                    ? 'text-emerald-700'
                                    : 'text-red-600'
                                }`}
                              >
                                {formatCurrency(p.profit)}
                              </td>
                              <td className="px-4 text-right font-mono-nums text-slate-700">
                                {p.marginPct.toFixed(1)}%
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </section>
              </div>
            )}

            {/* Page 2: Products & Margins */}
            {activePage === 'products' && (
              <div className="space-y-6">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
                  <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                    <div>
                      <h2 className="font-display text-base font-semibold text-slate-900">
                        Gross-to-Net Profit Bridge
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        How discounts and COGS compress gross revenue into net
                        profit
                      </p>
                    </div>
                    <GrossToNetBridge kpis={analytics.kpis} />
                  </section>

                  <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                    <div>
                      <h2 className="font-display text-base font-semibold text-slate-900">
                        Discount Band Impact on Margins
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Click a discount band to isolate its deals across the
                        report
                      </p>
                    </div>
                    <DiscountImpactChart
                      data={analytics.byDiscountBand}
                      selectedBand={filters.discountBand}
                      onSelectBand={(band) =>
                        setFilters((f) => ({ ...f, discountBand: band }))
                      }
                    />
                  </section>
                </div>

                <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-200">
                    <h2 className="font-display text-base font-semibold text-slate-900">
                      Product Unit Economics
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Average manufacturing cost vs sale price and net profit
                      share
                    </p>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs border-collapse">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                          <th className="text-left py-2.5 px-4 font-semibold">
                            Product
                          </th>
                          <th className="text-right py-2.5 px-4 font-semibold">
                            Avg Mfg Price
                          </th>
                          <th className="text-right py-2.5 px-4 font-semibold">
                            Avg Sale Price
                          </th>
                          <th className="text-right py-2.5 px-4 font-semibold">
                            Units Sold
                          </th>
                          <th className="text-right py-2.5 px-4 font-semibold">
                            Net Sales
                          </th>
                          <th className="text-right py-2.5 px-4 font-semibold">
                            Net Profit
                          </th>
                          <th className="text-right py-2.5 px-4 font-semibold">
                            Margin %
                          </th>
                          <th className="text-right py-2.5 px-4 font-semibold">
                            Sales Share
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {analytics.byProduct.map((p) => (
                          <tr
                            key={p.name}
                            className="h-10 hover:bg-slate-50 transition-colors"
                          >
                            <td className="px-4 font-semibold text-slate-900">
                              {p.name}
                            </td>
                            <td className="px-4 text-right font-mono-nums text-slate-600">
                              {formatCurrency(p.avgMfgPrice)}
                            </td>
                            <td className="px-4 text-right font-mono-nums text-slate-600">
                              {formatCurrency(p.avgSalePrice)}
                            </td>
                            <td className="px-4 text-right font-mono-nums text-slate-700">
                              {formatNumber(p.units)}
                            </td>
                            <td className="px-4 text-right font-mono-nums font-medium text-slate-900">
                              {formatCurrency(p.sales)}
                            </td>
                            <td
                              className={`px-4 text-right font-mono-nums font-semibold ${
                                p.profit >= 0
                                  ? 'text-emerald-700'
                                  : 'text-red-600'
                              }`}
                            >
                              {formatCurrency(p.profit)}
                            </td>
                            <td className="px-4 text-right font-mono-nums text-slate-700">
                              {p.marginPct.toFixed(1)}%
                            </td>
                            <td className="px-4 text-right font-mono-nums text-slate-600">
                              {p.sharePct.toFixed(1)}%
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              </div>
            )}

            {/* Page 3: Geography & Segments */}
            {activePage === 'geography' && (
              <div className="space-y-6">
                <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                  <div>
                    <h2 className="font-display text-base font-semibold text-slate-900">
                      Country × Segment Performance Matrix
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Cross-tabulated financial performance across regions and
                      customer segments
                    </p>
                  </div>
                  <CountrySegmentMatrix
                    countries={analytics.matrix.countries}
                    segments={analytics.matrix.segments}
                    cells={analytics.matrix.cells}
                    maxSales={analytics.matrix.maxSales}
                    maxProfit={analytics.matrix.maxProfit}
                    onCellClick={(country, segment) =>
                      setFilters((f) => ({ ...f, country, segment }))
                    }
                  />
                </section>

                <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                  <div>
                    <h2 className="font-display text-base font-semibold text-slate-900">
                      Country Net Sales Trajectory
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Monthly revenue trend comparison across regional markets
                    </p>
                  </div>
                  <CountryTrendLines series={analytics.countryTrends} />
                </section>
              </div>
            )}

            {/* Page 4: Data Explorer */}
            {activePage === 'explorer' && (
              <DataExplorer
                rows={analytics.filteredRows}
                headers={dataset.headers}
                changedFingerprints={changedFingerprints}
                sourceName={source.name}
              />
            )}
          </>
        )}
      </main>

      {token && (
        <SourceModal
          isOpen={isSourceModalOpen}
          onClose={() => setIsSourceModalOpen(false)}
          token={token}
          onSelectLinkOrId={(id, gid) => connectGoogleFile(id, gid)}
          onLoadAttachedSample={loadAttachedSample}
          onAuthExpired={handleAuthExpired}
          activeSourceId={source?.id}
          canClose={true}
        />
      )}
    </div>
  );
}
