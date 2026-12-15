import { useEffect, useState } from 'react';
import type { BoardDesignSpec, TemplateKey, TextLineSpec } from '@styro/vector-engine';
import { BoardSettingsBar } from './components/BoardSettingsBar';
import { FontManagerView } from './components/FontManagerView';
import { LineControlPanel } from './components/LineControlPanel';
import { LiveVectorPreview } from './components/LiveVectorPreview';
import { SubmitJobPanel } from './components/SubmitJobPanel';
import { SystemHealthView } from './components/SystemHealthView';
import { buildTemplateDesign, createDefaultLine } from './data/boardTemplates';
import { useWorkshopFonts } from './hooks/useWorkshopFonts';

type ThemeMode = 'light' | 'dark';
type ActiveView = 'editor' | 'fonts' | 'health';

const THEME_STORAGE_KEY = 'styro_theme_mode';

function getInitialTheme(): ThemeMode {
  if (typeof window === 'undefined') {
    return 'light';
  }
  const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
  return saved === 'dark' ? 'dark' : 'light';
}

export function App() {
  const [theme, setTheme] = useState<ThemeMode>(getInitialTheme);
  const [activeView, setActiveView] = useState<ActiveView>('editor');
  const [activeTemplate, setActiveTemplate] = useState<TemplateKey>('duka_cita');
  const [design, setDesign] = useState<BoardDesignSpec>(() =>
    buildTemplateDesign('duka_cita', [], 200, 100)
  );
  const [selectedLineId, setSelectedLineId] = useState<string | null>('baris-1');

  const { fonts, registry, registryVersion, status: fontsStatus, errorMessage: fontsError, reloadFonts } =
    useWorkshopFonts();

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  }, [theme]);

  // Pastikan setiap baris memakai ID font yang valid jika font server berbeda dari default awal.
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

  const handleSelectTemplate = (templateKey: TemplateKey) => {
    setActiveTemplate(templateKey);
    const nextDesign = buildTemplateDesign(templateKey, fonts, design.widthCm, design.heightCm);
    setDesign({
      ...nextDesign,
      dpiMode: design.dpiMode,
      autoAlignOrigin: design.autoAlignOrigin,
      originMarginMm: design.originMarginMm,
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
    const defaultFontId = fonts[0]?.id ?? 'builtin-anton';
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
              Perangkai huruf sterofoam papan bunga Jakarta &amp; generator CNC
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <nav aria-label="Navigasi utama" className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setActiveView('editor')}
                aria-current={activeView === 'editor' ? 'page' : undefined}
                aria-pressed={activeView === 'editor'}
                className="segment-btn px-3 py-2 text-xs sm:text-sm"
              >
                Editor Papan
              </button>
              <button
                type="button"
                onClick={() => setActiveView('fonts')}
                aria-current={activeView === 'fonts' ? 'page' : undefined}
                aria-pressed={activeView === 'fonts'}
                className="segment-btn px-3 py-2 text-xs sm:text-sm"
              >
                Koleksi Font{fonts.length > 0 ? ` (${fonts.length})` : ''}
              </button>
              <button
                type="button"
                onClick={() => setActiveView('health')}
                aria-current={activeView === 'health' ? 'page' : undefined}
                aria-pressed={activeView === 'health'}
                className="segment-btn px-3 py-2 text-xs sm:text-sm"
              >
                Diagnostik
              </button>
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
        {activeView === 'editor' && (
          <div className="space-y-4">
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
                    Pastikan server API berjalan di port 3001 agar pratinjau vektor dan kirim PC
                    aktif.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void reloadFonts()}
                  className="btn-secondary px-3.5 py-2 text-xs font-semibold"
                >
                  Muat Ulang Font
                </button>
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
                  activeTemplate={activeTemplate}
                  onSelectTemplate={handleSelectTemplate}
                  onUpdateBoard={handleUpdateBoard}
                />

                <SubmitJobPanel design={design} templateKey={activeTemplate} />
              </div>
            </div>
          </div>
        )}

        {activeView === 'fonts' && (
          <FontManagerView
            fonts={fonts}
            status={fontsStatus}
            errorMessage={fontsError}
            onRefreshFonts={reloadFonts}
          />
        )}

        {activeView === 'health' && <SystemHealthView />}
      </main>

      <footer
        className="border-t py-3 px-4 text-xs"
        style={{
          borderColor: 'var(--border-panel)',
          color: 'var(--text-muted)',
        }}
      >
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <span>Styro Board Studio | Export SVG 1:1 mm (Inkscape 90 &amp; 96 DPI)</span>
          <span className="font-mono">
            Aktif: {design.widthCm} x {design.heightCm} cm |{' '}
            {design.dpiMode === 'inkscape_90' ? '90 DPI' : '96 DPI'}
          </span>
        </div>
      </footer>
    </div>
  );
}
