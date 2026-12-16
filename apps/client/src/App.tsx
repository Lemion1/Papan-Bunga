import { useCallback, useEffect, useState, type MouseEvent } from 'react';
import {
  DEFAULT_NESTING_CONFIG,
  type AppUpdateInfoDto,
  type BoardDesignSpec,
  type JobDto,
  type NestingConfig,
  type TextLineSpec,
} from '@styro/vector-engine';
import {
  PIN_REQUIRED_EVENT,
  applyAppUpdate,
  clearWorkshopToken,
  fetchAppUpdateInfo,
  fetchAuthStatus,
  isAppUpdateAvailable,
  isNativeCapacitorApp,
  resolveApiUrl,
} from './api/clientApi';
import { BoardSettingsBar } from './components/BoardSettingsBar';
import { LineControlPanel } from './components/LineControlPanel';
import { LiveVectorPreview } from './components/LiveVectorPreview';
import { PcStationView } from './components/PcStationView';
import { PinLockScreen } from './components/PinLockScreen';
import { SettingsView, type SettingsSubTab } from './components/SettingsView';
import { SubmitJobPanel, type EditingJobMeta } from './components/SubmitJobPanel';
import { createDefaultLine, createEmptyBoardDesign } from './data/boardTemplates';
import { useWorkshopFonts } from './hooks/useWorkshopFonts';

type ThemeMode = 'light' | 'dark';
type ActiveRoute = 'editor' | 'pc-station' | 'settings';

const THEME_STORAGE_KEY = 'styro_theme_mode';
const TEXT_DRAFT_STORAGE_KEY = 'styro_draft_texts_v1';

const ROUTE_PATHS: Record<ActiveRoute, string> = {
  editor: '/',
  'pc-station': '/pc-station',
  settings: '/settings',
};

const ROUTE_TITLES: Record<ActiveRoute, string> = {
  editor: 'Editor Papan Bunga | Styro Board Studio',
  'pc-station': 'Stasiun PC Produksi | Styro Board Studio',
  settings: 'Pengaturan Workshop | Styro Board Studio',
};

function getInitialTheme(): ThemeMode {
  if (typeof window === 'undefined') {
    return 'light';
  }
  const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
  return saved === 'dark' ? 'dark' : 'light';
}

function parseRouteFromPathname(pathname: string): {
  route: ActiveRoute;
  subTab?: SettingsSubTab;
} {
  const normalized = pathname.replace(/\/+$/, '') || '/';
  if (normalized === '/pc-station') return { route: 'pc-station' };
  if (normalized === '/fonts') return { route: 'settings', subTab: 'fonts' };
  if (normalized === '/health') return { route: 'settings', subTab: 'server' };
  if (normalized === '/settings') return { route: 'settings' };
  return { route: 'editor' };
}

function loadSavedDraftTexts(): string[] {
  if (typeof window === 'undefined') {
    return [];
  }
  try {
    const raw = window.localStorage.getItem(TEXT_DRAFT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.map((item) => (typeof item === 'string' ? item : ''));
  } catch {
    return [];
  }
}

function saveDraftTexts(lines: TextLineSpec[]): void {
  if (typeof window === 'undefined') {
    return;
  }
  const texts = lines.map((l) => l.text);
  const hasContent = texts.some((t) => t.trim().length > 0);
  if (hasContent) {
    window.localStorage.setItem(TEXT_DRAFT_STORAGE_KEY, JSON.stringify(texts));
  } else {
    window.localStorage.removeItem(TEXT_DRAFT_STORAGE_KEY);
  }
}

function clearSavedDraftTexts(): void {
  if (typeof window === 'undefined') {
    return;
  }
  window.localStorage.removeItem(TEXT_DRAFT_STORAGE_KEY);
}

function buildInitialBoardWithTextDraft(): BoardDesignSpec {
  const base = createEmptyBoardDesign([], 100, 50);
  const savedTexts = loadSavedDraftTexts();
  if (savedTexts.length === 0) {
    return base;
  }

  const defaultFontId = base.lines[0]?.fontId ?? 'builtin-playbill';
  const lines: TextLineSpec[] = [];
  for (let idx = 0; idx < savedTexts.length; idx++) {
    const txt = savedTexts[idx]!;
    if (idx === 0 && base.lines[0]) {
      lines.push({ ...base.lines[0], text: txt });
      continue;
    }
    const prev = lines[lines.length - 1]!;
    const nextYMm = Math.min(
      Math.max(40, base.heightCm * 10 - 110),
      prev.yMm + prev.letterHeightCm * 10 + 30
    );
    lines.push(
      createDefaultLine(idx + 1, defaultFontId, {
        text: txt,
        yMm: nextYMm,
      })
    );
  }
  return {
    ...base,
    lines,
  };
}

export function App() {
  const [theme, setTheme] = useState<ThemeMode>(getInitialTheme);
  const [initialLocation] = useState(() =>
    typeof window === 'undefined'
      ? { route: 'editor' as ActiveRoute, subTab: 'fonts' as SettingsSubTab }
      : parseRouteFromPathname(window.location.pathname)
  );
  const [activeRoute, setActiveRoute] = useState<ActiveRoute>(initialLocation.route);
  const [settingsSubTab, setSettingsSubTab] = useState<SettingsSubTab>(
    initialLocation.subTab ?? 'fonts'
  );
  const [design, setDesign] = useState<BoardDesignSpec>(buildInitialBoardWithTextDraft);
  const [selectedLineId, setSelectedLineId] = useState<string | null>(
    () => design.lines[0]?.id ?? 'baris-1'
  );
  const [editingJob, setEditingJob] = useState<EditingJobMeta | null>(null);
  const [prefillCustomerName, setPrefillCustomerName] = useState<string | null>(null);
  const [pinLocked, setPinLocked] = useState<boolean>(false);
  const [updateInfo, setUpdateInfo] = useState<AppUpdateInfoDto | null>(null);
  const [dismissedUpdateBanner, setDismissedUpdateBanner] = useState<boolean>(false);

  const {
    fonts,
    registry,
    registryVersion,
    status: fontsStatus,
    errorMessage: fontsError,
    reloadFonts,
  } = useWorkshopFonts();

  const checkAppUpdate = useCallback(async () => {
    try {
      const info = await fetchAppUpdateInfo();
      setUpdateInfo(info);
    } catch {
      // Abaikan diam-diam saat server belum terjangkau; status koneksi tampil di banner font/diagnostik.
    }
  }, []);

  const checkAuthLock = useCallback(async () => {
    try {
      const auth = await fetchAuthStatus();
      setPinLocked(auth.pinEnabled && !auth.authenticated);
    } catch {
      // Abaikan bila server belum terjangkau agar pengguna tetap bisa membuka tab Pengaturan > Server.
    }
  }, []);

  useEffect(() => {
    void checkAppUpdate();
    void checkAuthLock();
  }, [checkAppUpdate, checkAuthLock]);

  useEffect(() => {
    const onPinRequired = () => {
      setPinLocked(true);
    };
    window.addEventListener(PIN_REQUIRED_EVENT, onPinRequired);
    return () => window.removeEventListener(PIN_REQUIRED_EVENT, onPinRequired);
  }, []);

  // Auto-save draft HANYA menyimpan string ketikan tiap baris (bukan ukuran papan, font, atau layout).
  useEffect(() => {
    if (editingJob) return;
    saveDraftTexts(design.lines);
  }, [design.lines, editingJob]);

  const showUpdateBanner =
    !dismissedUpdateBanner &&
    isAppUpdateAvailable(updateInfo) &&
    updateInfo !== null &&
    (!isNativeCapacitorApp() || updateInfo.apkAvailable);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  }, [theme]);

  useEffect(() => {
    document.title = ROUTE_TITLES[activeRoute];
  }, [activeRoute]);

  useEffect(() => {
    const onPopState = () => {
      const parsed = parseRouteFromPathname(window.location.pathname);
      setActiveRoute(parsed.route);
      if (parsed.subTab) {
        setSettingsSubTab(parsed.subTab);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigateTo = useCallback((route: ActiveRoute, subTab?: SettingsSubTab) => {
    const targetPath = ROUTE_PATHS[route];
    if (window.location.pathname !== targetPath) {
      window.history.pushState(null, '', targetPath);
    }
    if (subTab) {
      setSettingsSubTab(subTab);
    }
    setActiveRoute(route);
  }, []);

  const handleNavClick = (route: ActiveRoute) => (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    event.preventDefault();
    navigateTo(route);
  };

  useEffect(() => {
    if (fonts.length === 0) return;
    const validIds = new Set(fonts.map((f) => f.id));
    setDesign((prev) => {
      const needsFix = prev.lines.some((l) => !validIds.has(l.fontId));
      if (!needsFix) return prev;
      return {
        ...prev,
        lines: prev.lines.map((l) =>
          validIds.has(l.fontId) ? l : { ...l, fontId: fonts[0]!.id }
        ),
      };
    });
  }, [fonts]);

  const handleStartEditJob = useCallback(
    (job: JobDto) => {
      const clonedLines = job.design.lines.map((line) => ({
        ...line,
        bridge: { ...line.bridge },
      }));
      const clonedDesign: BoardDesignSpec = {
        ...job.design,
        nesting: job.design.nesting ? { ...job.design.nesting } : undefined,
        lines: clonedLines,
      };
      setDesign(clonedDesign);
      setSelectedLineId(clonedLines[0]?.id ?? null);
      setPrefillCustomerName(null);
      setEditingJob({
        id: job.id,
        customerName: job.customerName,
        eventDate: job.eventDate,
        templateKey: job.templateKey,
      });
      navigateTo('editor');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [navigateTo]
  );

  const handleDuplicateJob = useCallback(
    (job: JobDto) => {
      const stamp = Date.now();
      const clonedLines = job.design.lines.map((line, idx) => ({
        ...line,
        id: `baris-${stamp}-${idx + 1}`,
        bridge: { ...line.bridge },
      }));
      const clonedDesign: BoardDesignSpec = {
        ...job.design,
        nesting: job.design.nesting ? { ...job.design.nesting } : undefined,
        lines: clonedLines,
      };
      setEditingJob(null);
      setPrefillCustomerName(`${job.customerName} (Salinan)`);
      setDesign(clonedDesign);
      setSelectedLineId(clonedLines[0]?.id ?? null);
      navigateTo('editor');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [navigateTo]
  );

  const handleCancelEditJob = useCallback(() => {
    setEditingJob(null);
    setPrefillCustomerName(null);
    clearSavedDraftTexts();
    const fresh = createEmptyBoardDesign(fonts, design.widthCm, design.heightCm);
    setDesign({
      ...fresh,
      dpiMode: design.dpiMode,
      autoAlignOrigin: design.autoAlignOrigin,
      originMarginMm: design.originMarginMm,
      nesting: design.nesting ? { ...design.nesting } : fresh.nesting,
    });
    setSelectedLineId(fresh.lines[0]?.id ?? null);
  }, [fonts, design.widthCm, design.heightCm, design.dpiMode, design.autoAlignOrigin, design.originMarginMm, design.nesting]);

  const handleResetCanvas = () => {
    clearSavedDraftTexts();
    setPrefillCustomerName(null);
    const nextDesign = createEmptyBoardDesign(fonts, design.widthCm, design.heightCm);
    setDesign({
      ...nextDesign,
      dpiMode: design.dpiMode,
      autoAlignOrigin: design.autoAlignOrigin,
      originMarginMm: design.originMarginMm,
      nesting: design.nesting ? { ...design.nesting } : nextDesign.nesting,
    });
    setSelectedLineId(nextDesign.lines[0]?.id ?? null);
  };

  const handleUpdateBoard = (patch: Partial<BoardDesignSpec>) => {
    setDesign((prev) => ({ ...prev, ...patch }));
  };

  const handleUpdateNesting = useCallback((patch: Partial<NestingConfig>) => {
    setDesign((prev) => ({
      ...prev,
      nesting: {
        ...DEFAULT_NESTING_CONFIG,
        ...(prev.nesting ?? {}),
        ...patch,
      },
    }));
  }, []);

  const handleUpdateLine = (lineId: string, patch: Partial<TextLineSpec>) => {
    setDesign((prev) => ({
      ...prev,
      lines: prev.lines.map((line) => (line.id === lineId ? { ...line, ...patch } : line)),
    }));
  };

  const handleDragLinePosition = (lineId: string, nextXMm: number, nextYMm: number) => {
    setDesign((prev) => ({
      ...prev,
      lines: prev.lines.map((line) =>
        line.id === lineId ? { ...line, xMm: nextXMm, yMm: nextYMm } : line
      ),
    }));
  };

  const handleAddLine = () => {
    const defaultFontId = fonts[0]?.id ?? 'builtin-playbill';
    const lastLine = design.lines[design.lines.length - 1];
    const nextYMm = lastLine
      ? Math.min(
          Math.max(40, design.heightCm * 10 - 110),
          lastLine.yMm + lastLine.letterHeightCm * 10 + 30
        )
      : 50;
    const nextLine = createDefaultLine(design.lines.length + 1, defaultFontId, {
      yMm: nextYMm,
    });
    setDesign((prev) => ({
      ...prev,
      lines: [...prev.lines, nextLine],
    }));
    setSelectedLineId(nextLine.id);
  };

  const handleDuplicateLine = (lineId: string) => {
    const source = design.lines.find((l) => l.id === lineId);
    if (!source) return;
    const copy: TextLineSpec = {
      ...source,
      bridge: { ...source.bridge },
      id: `baris-${Date.now()}`,
      yMm: source.yMm + 80,
    };
    setDesign((prev) => ({
      ...prev,
      lines: [...prev.lines, copy],
    }));
    setSelectedLineId(copy.id);
  };

  const handleRemoveLine = (lineId: string) => {
    if (design.lines.length <= 1) return;
    setDesign((prev) => {
      const remaining = prev.lines.filter((l) => l.id !== lineId);
      if (selectedLineId === lineId) {
        setSelectedLineId(remaining[0]?.id ?? null);
      }
      return { ...prev, lines: remaining };
    });
  };

  const handleMoveLineOrder = (lineId: string, direction: -1 | 1) => {
    setDesign((prev) => {
      const idx = prev.lines.findIndex((l) => l.id === lineId);
      const targetIdx = idx + direction;
      if (idx < 0 || targetIdx < 0 || targetIdx >= prev.lines.length) {
        return prev;
      }
      const nextLines = [...prev.lines];
      const [moved] = nextLines.splice(idx, 1);
      nextLines.splice(targetIdx, 0, moved!);
      return { ...prev, lines: nextLines };
    });
  };

  if (pinLocked) {
    return (
      <PinLockScreen
        updateInfo={updateInfo}
        onUnlocked={() => {
          setPinLocked(false);
          void reloadFonts();
          void checkAppUpdate();
        }}
        onServerUrlUpdated={() => {
          void checkAuthLock();
          void reloadFonts();
          void checkAppUpdate();
        }}
      />
    );
  }

  return (
    <div className="min-h-screen flex flex-col">
      <header className="glass-header sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-3 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="brand-badge" aria-hidden="true">
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <rect x="3" y="4" width="18" height="14" rx="2.5" />
                <path d="M7 13L10 9l2.5 3.5L15 9l2 4" />
                <path d="M8 21h8" />
              </svg>
            </span>
            <div>
              <h1 className="text-lg sm:text-xl font-bold tracking-tight">Styro Board Studio</h1>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Perangkai huruf sterofoam papan bunga Jakarta &amp; stasiun CNC
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <nav aria-label="Navigasi utama" className="glass-nav-tray flex flex-wrap items-center gap-1">
              <a
                href={ROUTE_PATHS.editor}
                onClick={handleNavClick('editor')}
                aria-current={activeRoute === 'editor' ? 'page' : undefined}
                aria-pressed={activeRoute === 'editor'}
                className="segment-btn inline-flex items-center px-3 py-2 text-xs sm:text-sm no-underline"
              >
                Editor
              </a>
              <a
                href={ROUTE_PATHS['pc-station']}
                onClick={handleNavClick('pc-station')}
                aria-current={activeRoute === 'pc-station' ? 'page' : undefined}
                aria-pressed={activeRoute === 'pc-station'}
                className="segment-btn inline-flex items-center px-3 py-2 text-xs sm:text-sm no-underline"
              >
                Antrean PC
              </a>
              <a
                href={ROUTE_PATHS.settings}
                onClick={handleNavClick('settings')}
                aria-current={activeRoute === 'settings' ? 'page' : undefined}
                aria-pressed={activeRoute === 'settings'}
                className="segment-btn inline-flex items-center px-3 py-2 text-xs sm:text-sm no-underline"
              >
                Pengaturan{fonts.length > 0 ? ` (${fonts.length})` : ''}
              </a>
            </nav>

            {!isNativeCapacitorApp() && updateInfo?.apkAvailable && updateInfo.downloadApkUrl && (
              <a
                href={resolveApiUrl(updateInfo.downloadApkUrl)}
                download={updateInfo.apkFilename ?? 'styro-board-studio.apk'}
                title={`Unduh Aplikasi Android v${updateInfo.latestVersion}`}
                className="btn-primary inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-bold no-underline"
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M12 3v12" />
                  <path d="m7 10 5 5 5-5" />
                  <path d="M5 20h14" />
                </svg>
                <span>Download APK</span>
              </a>
            )}

            <button
              type="button"
              onClick={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
              aria-pressed={theme === 'dark'}
              className="btn-secondary px-3 py-2 text-xs sm:text-sm font-semibold"
            >
              {theme === 'light' ? 'Tema Gelap' : 'Tema Terang'}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-5 py-4 sm:py-6">
        {showUpdateBanner && updateInfo && (
          <div
            role="status"
            aria-live="polite"
            className="mb-4 rounded-xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3"
            style={{
              backgroundColor: 'var(--status-warn-bg)',
              color: 'var(--status-warn-text)',
              borderColor: 'var(--status-warn-border)',
            }}
          >
            <div className="space-y-0.5 text-sm">
              <p className="font-bold">
                Update Aplikasi Tersedia: v{updateInfo.latestVersion}
                {updateInfo.apkSizeBytes
                  ? ` (${(updateInfo.apkSizeBytes / (1024 * 1024)).toFixed(2)} MB)`
                  : ''}
              </p>
              <p className="text-xs">{updateInfo.releaseNotes}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => applyAppUpdate(updateInfo)}
                className="btn-primary px-4 py-2 text-xs sm:text-sm font-bold"
              >
                Update Aplikasi
              </button>
              <button
                type="button"
                onClick={() => setDismissedUpdateBanner(true)}
                className="btn-secondary px-3 py-2 text-xs font-semibold"
              >
                Nanti
              </button>
            </div>
          </div>
        )}

        {activeRoute === 'editor' && (
          <div className="space-y-4">
            {editingJob && (
              <div
                role="status"
                aria-live="polite"
                className="rounded-xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm"
                style={{
                  backgroundColor: 'var(--status-warn-bg)',
                  color: 'var(--status-warn-text)',
                  borderColor: 'var(--status-warn-border)',
                }}
              >
                <div>
                  <p className="font-bold">
                    Mode Edit Antrean PC: {editingJob.customerName} ({editingJob.eventDate})
                  </p>
                  <p className="text-xs mt-0.5">
                    Ubah teks, ukuran, atau susunan lalu tekan <strong>Simpan Perubahan ke Antrean PC</strong> di bawah.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => navigateTo('pc-station')}
                    className="btn-secondary px-3 py-1.5 text-xs font-semibold"
                  >
                    Kembali ke Stasiun PC
                  </button>
                  <button
                    type="button"
                    onClick={handleCancelEditJob}
                    className="btn-secondary px-3 py-1.5 text-xs font-semibold"
                  >
                    Batal Edit
                  </button>
                </div>
              </div>
            )}

            {fontsStatus === 'error' && (
              <div
                role="alert"
                className="rounded-xl border p-4 flex flex-wrap items-center justify-between gap-3 text-sm"
                style={{
                  backgroundColor: 'var(--status-err-bg)',
                  color: 'var(--status-err-text)',
                  borderColor: 'var(--status-err-border)',
                }}
              >
                <div>
                  <p className="font-bold">Gagal memuat koleksi font workshop ({fontsError})</p>
                  <p className="text-xs mt-0.5">
                    Pastikan server API berjalan di port 3001 atau atur alamat IP LAN server bila
                    membuka dari HP Android.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => navigateTo('settings', 'server')}
                    className="btn-secondary px-3.5 py-2 text-xs font-semibold"
                  >
                    Atur URL Server
                  </button>
                  <button
                    type="button"
                    onClick={() => void reloadFonts()}
                    className="btn-secondary px-3.5 py-2 text-xs font-semibold"
                  >
                    Muat Ulang Font
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <div className="lg:col-span-7 lg:sticky lg:top-24 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto lg:pr-1">
                <LiveVectorPreview
                  design={design}
                  registry={registry}
                  registryVersion={registryVersion}
                  fontsReady={fontsStatus === 'ready'}
                  selectedLineId={selectedLineId}
                  onSelectLine={setSelectedLineId}
                  onDragLinePosition={handleDragLinePosition}
                  onUpdateNesting={handleUpdateNesting}
                />
              </div>

              <div className="lg:col-span-5 space-y-5">
                <LineControlPanel
                  lines={design.lines}
                  selectedLineId={selectedLineId}
                  fonts={fonts}
                  nestingEnabled={Boolean(design.nesting?.enabled)}
                  onSelectLine={setSelectedLineId}
                  onAddLine={handleAddLine}
                  onDuplicateLine={handleDuplicateLine}
                  onRemoveLine={handleRemoveLine}
                  onMoveLineOrder={handleMoveLineOrder}
                  onUpdateLine={handleUpdateLine}
                />

                <BoardSettingsBar
                  design={design}
                  onUpdateBoard={handleUpdateBoard}
                  onResetCanvas={handleResetCanvas}
                />

                <SubmitJobPanel
                  design={design}
                  templateKey={editingJob?.templateKey ?? 'custom'}
                  editingJob={editingJob}
                  prefillCustomerName={prefillCustomerName}
                  onJobCreated={() => {
                    clearSavedDraftTexts();
                    setPrefillCustomerName(null);
                  }}
                  onJobUpdated={(updated) => {
                    setEditingJob({
                      id: updated.id,
                      customerName: updated.customerName,
                      eventDate: updated.eventDate,
                      templateKey: updated.templateKey,
                    });
                  }}
                  onCancelEdit={handleCancelEditJob}
                  onOpenPcStation={() => navigateTo('pc-station')}
                />
              </div>
            </div>
          </div>
        )}

        {activeRoute === 'pc-station' && (
          <PcStationView
            onNavigateToEditor={() => navigateTo('editor')}
            onEditJob={handleStartEditJob}
            onDuplicateJob={handleDuplicateJob}
          />
        )}

        {activeRoute === 'settings' && (
          <SettingsView
            initialSubTab={settingsSubTab}
            fonts={fonts}
            fontsStatus={fontsStatus}
            fontsError={fontsError}
            onRefreshFonts={reloadFonts}
            updateInfo={updateInfo}
            onUpdateInfoRefreshed={(info) => {
              setUpdateInfo(info);
              setDismissedUpdateBanner(false);
            }}
            onServerUrlChanged={() => {
              void checkAuthLock();
              void reloadFonts();
              void checkAppUpdate();
            }}
            onLockNow={() => {
              clearWorkshopToken();
              setPinLocked(true);
            }}
          />
        )}
      </main>

      <footer className="glass-footer py-3 px-4 text-xs">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <span>Styro Board Studio | Export SVG 1:1 mm (Inkscape 90 &amp; 96 DPI) &amp; .tap Beta</span>
          <span className="font-mono">
            Rute aktif: {ROUTE_PATHS[activeRoute]}
          </span>
        </div>
      </footer>
    </div>
  );
}
