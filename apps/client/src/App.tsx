import { useCallback, useEffect, useState, type MouseEvent } from 'react';
import type { AppUpdateInfoDto, BoardDesignSpec, JobDto, TextLineSpec } from '@styro/vector-engine';
import {
  applyAppUpdate,
  fetchAppUpdateInfo,
  isAppUpdateAvailable,
  isNativeCapacitorApp,
} from './api/clientApi';
import { BoardSettingsBar } from './components/BoardSettingsBar';
import { FontManagerView } from './components/FontManagerView';
import { LineControlPanel } from './components/LineControlPanel';
import { LiveVectorPreview } from './components/LiveVectorPreview';
import { PcStationView } from './components/PcStationView';
import { SubmitJobPanel, type EditingJobMeta } from './components/SubmitJobPanel';
import { SystemHealthView } from './components/SystemHealthView';
import { createDefaultLine, createEmptyBoardDesign } from './data/boardTemplates';
import { useWorkshopFonts } from './hooks/useWorkshopFonts';

type ThemeMode = 'light' | 'dark';
type ActiveRoute = 'editor' | 'pc-station' | 'fonts' | 'health';

const THEME_STORAGE_KEY = 'styro_theme_mode';

const ROUTE_PATHS: Record<ActiveRoute, string> = {
  editor: '/',
  'pc-station': '/pc-station',
  fonts: '/fonts',
  health: '/health',
};

const ROUTE_TITLES: Record<ActiveRoute, string> = {
  editor: 'Editor Papan Bunga | Styro Board Studio',
  'pc-station': 'Stasiun PC Produksi | Styro Board Studio',
  fonts: 'Koleksi Font Workshop | Styro Board Studio',
  health: 'Diagnostik Sistem | Styro Board Studio',
};

function getInitialTheme(): ThemeMode {
  if (typeof window === 'undefined') {
    return 'light';
  }
  const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
  return saved === 'dark' ? 'dark' : 'light';
}

function parseRouteFromPathname(pathname: string): ActiveRoute {
  const normalized = pathname.replace(/\/+$/, '') || '/';
  if (normalized === '/pc-station') return 'pc-station';
  if (normalized === '/fonts') return 'fonts';
  if (normalized === '/health') return 'health';
  return 'editor';
}

export function App() {
  const [theme, setTheme] = useState<ThemeMode>(getInitialTheme);
  const [activeRoute, setActiveRoute] = useState<ActiveRoute>(() =>
    typeof window === 'undefined' ? 'editor' : parseRouteFromPathname(window.location.pathname)
  );
  const [design, setDesign] = useState<BoardDesignSpec>(() =>
    createEmptyBoardDesign([], 100, 50)
  );
  const [selectedLineId, setSelectedLineId] = useState<string | null>('baris-1');
  const [editingJob, setEditingJob] = useState<EditingJobMeta | null>(null);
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

  useEffect(() => {
    void checkAppUpdate();
  }, [checkAppUpdate]);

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
      setActiveRoute(parseRouteFromPathname(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigateTo = useCallback((route: ActiveRoute) => {
    const targetPath = ROUTE_PATHS[route];
    if (window.location.pathname !== targetPath) {
      window.history.pushState(null, '', targetPath);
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

  const handleCancelEditJob = useCallback(() => {
    setEditingJob(null);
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
    const nextLine = createDefaultLine(design.lines.length + 1, defaultFontId, {
      yMm: Math.min(design.heightCm * 10 - 120, 80 + design.lines.length * 130),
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

  return (
    <div className="min-h-screen flex flex-col">
      <header
        className="border-b sticky top-0 z-20"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-panel)',
        }}
      >
        <div className="max-w-7xl mx-auto px-3 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg sm:text-xl font-bold tracking-tight">Styro Board Studio</h1>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Perangkai huruf sterofoam papan bunga Jakarta &amp; stasiun CNC
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <nav aria-label="Navigasi utama" className="flex flex-wrap items-center gap-1.5">
              <a
                href={ROUTE_PATHS.editor}
                onClick={handleNavClick('editor')}
                aria-current={activeRoute === 'editor' ? 'page' : undefined}
                className="segment-btn inline-flex items-center px-3 py-2 text-xs sm:text-sm no-underline"
                style={
                  activeRoute === 'editor'
                    ? {
                        backgroundColor: 'var(--accent-bg)',
                        color: 'var(--accent-text)',
                        borderColor: 'var(--accent-bg)',
                        fontWeight: 700,
                      }
                    : undefined
                }
              >
                Editor Papan
              </a>
              <a
                href={ROUTE_PATHS['pc-station']}
                onClick={handleNavClick('pc-station')}
                aria-current={activeRoute === 'pc-station' ? 'page' : undefined}
                className="segment-btn inline-flex items-center px-3 py-2 text-xs sm:text-sm no-underline"
                style={
                  activeRoute === 'pc-station'
                    ? {
                        backgroundColor: 'var(--accent-bg)',
                        color: 'var(--accent-text)',
                        borderColor: 'var(--accent-bg)',
                        fontWeight: 700,
                      }
                    : undefined
                }
              >
                Stasiun PC
              </a>
              <a
                href={ROUTE_PATHS.fonts}
                onClick={handleNavClick('fonts')}
                aria-current={activeRoute === 'fonts' ? 'page' : undefined}
                className="segment-btn inline-flex items-center px-3 py-2 text-xs sm:text-sm no-underline"
                style={
                  activeRoute === 'fonts'
                    ? {
                        backgroundColor: 'var(--accent-bg)',
                        color: 'var(--accent-text)',
                        borderColor: 'var(--accent-bg)',
                        fontWeight: 700,
                      }
                    : undefined
                }
              >
                Koleksi Font{fonts.length > 0 ? ` (${fonts.length})` : ''}
              </a>
              <a
                href={ROUTE_PATHS.health}
                onClick={handleNavClick('health')}
                aria-current={activeRoute === 'health' ? 'page' : undefined}
                className="segment-btn inline-flex items-center px-3 py-2 text-xs sm:text-sm no-underline"
                style={
                  activeRoute === 'health'
                    ? {
                        backgroundColor: 'var(--accent-bg)',
                        color: 'var(--accent-text)',
                        borderColor: 'var(--accent-bg)',
                        fontWeight: 700,
                      }
                    : undefined
                }
              >
                Server &amp; Diagnostik
              </a>
            </nav>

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
                    onClick={() => navigateTo('health')}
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
              <div className="lg:col-span-7 lg:sticky lg:top-24">
                <LiveVectorPreview
                  design={design}
                  registry={registry}
                  registryVersion={registryVersion}
                  fontsReady={fontsStatus === 'ready'}
                  selectedLineId={selectedLineId}
                  onSelectLine={setSelectedLineId}
                  onDragLinePosition={handleDragLinePosition}
                />
              </div>

              <div className="lg:col-span-5 space-y-5">
                <LineControlPanel
                  lines={design.lines}
                  selectedLineId={selectedLineId}
                  fonts={fonts}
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
          />
        )}

        {activeRoute === 'fonts' && (
          <FontManagerView
            fonts={fonts}
            status={fontsStatus}
            errorMessage={fontsError}
            onRefreshFonts={reloadFonts}
          />
        )}

        {activeRoute === 'health' && (
          <SystemHealthView
            updateInfo={updateInfo}
            onUpdateInfoRefreshed={(info) => {
              setUpdateInfo(info);
              setDismissedUpdateBanner(false);
            }}
            onServerUrlChanged={() => {
              void reloadFonts();
              void checkAppUpdate();
            }}
          />
        )}
      </main>

      <footer
        className="border-t py-3 px-4 text-xs"
        style={{
          borderColor: 'var(--border-panel)',
          color: 'var(--text-muted)',
        }}
      >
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
