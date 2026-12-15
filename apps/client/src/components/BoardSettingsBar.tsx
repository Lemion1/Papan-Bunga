import {
  DEFAULT_NESTING_CONFIG,
  type BoardDesignSpec,
  type DpiMode,
  type NestingConfig,
} from '@styro/vector-engine';
import { BOARD_SIZE_PRESETS } from '../data/boardTemplates';

interface BoardSettingsBarProps {
  design: BoardDesignSpec;
  onUpdateBoard: (patch: Partial<BoardDesignSpec>) => void;
  onResetCanvas: () => void;
}

export function BoardSettingsBar({
  design,
  onUpdateBoard,
  onResetCanvas,
}: BoardSettingsBarProps) {
  const handleWidthChange = (raw: string) => {
    const val = Number(raw);
    if (Number.isFinite(val) && val >= 10 && val <= 1000) {
      onUpdateBoard({ widthCm: val });
    }
  };

  const handleHeightChange = (raw: string) => {
    const val = Number(raw);
    if (Number.isFinite(val) && val >= 10 && val <= 1000) {
      onUpdateBoard({ heightCm: val });
    }
  };

  const handleMarginChange = (raw: string) => {
    const val = Number(raw);
    if (Number.isFinite(val) && val >= 0 && val <= 200) {
      onUpdateBoard({ originMarginMm: val });
    }
  };

  const setDpiMode = (dpiMode: DpiMode) => {
    onUpdateBoard({ dpiMode });
  };

  const nesting: NestingConfig = {
    ...DEFAULT_NESTING_CONFIG,
    ...(design.nesting ?? {}),
  };

  const updateNesting = (patch: Partial<NestingConfig>) => {
    onUpdateBoard({
      nesting: {
        ...nesting,
        ...patch,
      },
    });
  };

  return (
    <section
      aria-labelledby="heading-pengaturan-papan"
      className="surface-card p-4 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="heading-pengaturan-papan" className="text-base font-bold">
          Ukuran Lembaran &amp; Pengaturan Potong
        </h2>
        <button
          type="button"
          onClick={onResetCanvas}
          className="btn-secondary px-3 py-1.5 text-xs font-semibold"
        >
          Kosongkan Canvas
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-2">
          <span className="block text-sm font-semibold">Ukuran Area Potong (cm)</span>
          <div className="flex flex-wrap gap-2">
            {BOARD_SIZE_PRESETS.map((preset) => {
              const isMatch =
                design.widthCm === preset.widthCm && design.heightCm === preset.heightCm;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() =>
                    onUpdateBoard({ widthCm: preset.widthCm, heightCm: preset.heightCm })
                  }
                  aria-pressed={isMatch}
                  className="segment-btn px-3 py-2 text-xs sm:text-sm font-mono"
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
          <div className="grid grid-cols-2 gap-2 pt-1">
            <div>
              <label
                htmlFor="board-width-cm"
                className="block text-xs font-semibold mb-1"
                style={{ color: 'var(--text-muted)' }}
              >
                Panjang (cm)
              </label>
              <input
                id="board-width-cm"
                type="number"
                min={10}
                max={1000}
                step={5}
                value={design.widthCm}
                onChange={(e) => handleWidthChange(e.target.value)}
                className="field-input font-mono"
              />
            </div>
            <div>
              <label
                htmlFor="board-height-cm"
                className="block text-xs font-semibold mb-1"
                style={{ color: 'var(--text-muted)' }}
              >
                Lebar (cm)
              </label>
              <input
                id="board-height-cm"
                type="number"
                min={10}
                max={1000}
                step={5}
                value={design.heightCm}
                onChange={(e) => handleHeightChange(e.target.value)}
                className="field-input font-mono"
              />
            </div>
          </div>
        </div>

        <div className="space-y-3">
          <div className="space-y-1.5">
            <span className="block text-sm font-semibold">Mode DPI Export Inkscape</span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setDpiMode('inkscape_90')}
                aria-pressed={design.dpiMode === 'inkscape_90'}
                className="segment-btn px-3 py-2 text-xs sm:text-sm"
              >
                Legacy 90 DPI
              </button>
              <button
                type="button"
                onClick={() => setDpiMode('inkscape_96')}
                aria-pressed={design.dpiMode === 'inkscape_96'}
                className="segment-btn px-3 py-2 text-xs sm:text-sm"
              >
                Modern 96 DPI
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <label
              htmlFor="auto-align-origin"
              className="flex items-center gap-2 min-h-[44px] text-sm font-medium"
            >
              <input
                id="auto-align-origin"
                type="checkbox"
                checked={design.autoAlignOrigin}
                onChange={(e) => onUpdateBoard({ autoAlignOrigin: e.target.checked })}
                className="w-5 h-5"
              />
              <span>Auto-Align Origin</span>
            </label>

            <div className="w-28">
              <label
                htmlFor="origin-margin-mm"
                className="block text-xs font-semibold mb-1"
                style={{ color: 'var(--text-muted)' }}
              >
                Margin (mm)
              </label>
              <input
                id="origin-margin-mm"
                type="number"
                min={0}
                max={200}
                step={1}
                disabled={!design.autoAlignOrigin && !nesting.enabled}
                value={design.originMarginMm}
                onChange={(e) => handleMarginChange(e.target.value)}
                className="field-input font-mono"
              />
            </div>
          </div>
        </div>
      </div>

      <div className="pt-3 border-t space-y-3" style={{ borderColor: 'var(--border-panel)' }}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="block text-sm font-semibold">
              Tata Letak Potong Hemat Sterofoam (Auto-Nesting)
            </span>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Merapatkan potongan kata/huruf ke pojok lembaran agar sisa sterofoam tetap lebar dan
              bisa dipakai ulang.
            </p>
          </div>
          <label
            htmlFor="nesting-enabled"
            className="flex items-center gap-2 min-h-[44px] text-sm font-semibold"
          >
            <input
              id="nesting-enabled"
              type="checkbox"
              checked={nesting.enabled}
              onChange={(e) => updateNesting({ enabled: e.target.checked })}
              className="w-5 h-5"
            />
            <span>Aktifkan Hemat Bahan</span>
          </label>
        </div>

        {nesting.enabled && (
          <div
            className="rounded-lg p-3 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end"
            style={{ backgroundColor: 'var(--bg-subtle)' }}
          >
            <div>
              <label htmlFor="nesting-gap-mm" className="block text-xs font-semibold mb-1">
                Celah Antar Potongan (mm)
              </label>
              <input
                id="nesting-gap-mm"
                type="number"
                min={2}
                max={30}
                step={1}
                value={nesting.partGapMm}
                onChange={(e) =>
                  updateNesting({ partGapMm: Math.max(2, Number(e.target.value) || 6) })
                }
                className="field-input font-mono"
              />
            </div>

            <label
              htmlFor="nesting-allow-rotate"
              className="flex items-center gap-2 min-h-[44px] text-xs sm:text-sm font-medium"
            >
              <input
                id="nesting-allow-rotate"
                type="checkbox"
                checked={nesting.allowRotation}
                onChange={(e) => updateNesting({ allowRotation: e.target.checked })}
                className="w-5 h-5"
              />
              <span>Rotasi 90° Otomatis</span>
            </label>

            <label
              htmlFor="nesting-straighten-arc"
              className="flex items-center gap-2 min-h-[44px] text-xs sm:text-sm font-medium"
            >
              <input
                id="nesting-straighten-arc"
                type="checkbox"
                checked={nesting.straightenArcPieces}
                onChange={(e) => updateNesting({ straightenArcPieces: e.target.checked })}
                className="w-5 h-5"
              />
              <span>Rebahkan Kata Lengkung</span>
            </label>
          </div>
        )}
      </div>
    </section>
  );
}
