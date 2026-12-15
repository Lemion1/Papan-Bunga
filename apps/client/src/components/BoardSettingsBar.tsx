import type { BoardDesignSpec, DpiMode, TemplateKey } from '@styro/vector-engine';
import { BOARD_SIZE_PRESETS, JAKARTA_TEMPLATES } from '../data/boardTemplates';

interface BoardSettingsBarProps {
  design: BoardDesignSpec;
  activeTemplate: TemplateKey;
  onSelectTemplate: (templateKey: TemplateKey) => void;
  onUpdateBoard: (patch: Partial<BoardDesignSpec>) => void;
}

export function BoardSettingsBar({
  design,
  activeTemplate,
  onSelectTemplate,
  onUpdateBoard,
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

  return (
    <section
      aria-labelledby="heading-pengaturan-papan"
      className="surface-card p-4 space-y-4"
    >
      <h2 id="heading-pengaturan-papan" className="text-base font-bold">
        Template &amp; Ukuran Lembaran Sterofoam
      </h2>

      <div className="space-y-2">
        <span className="block text-sm font-semibold">Template Papan Bunga Jakarta</span>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {JAKARTA_TEMPLATES.map((tpl) => (
            <button
              key={tpl.key}
              type="button"
              onClick={() => onSelectTemplate(tpl.key)}
              aria-pressed={activeTemplate === tpl.key}
              className="segment-btn px-3 py-2 text-xs sm:text-sm text-center"
              title={tpl.summary}
            >
              {tpl.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t" style={{ borderColor: 'var(--border-panel)' }}>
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
              <label htmlFor="board-width-cm" className="block text-xs font-semibold mb-1" style={{ color: 'var(--text-muted)' }}>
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
              <label htmlFor="board-height-cm" className="block text-xs font-semibold mb-1" style={{ color: 'var(--text-muted)' }}>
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
                disabled={!design.autoAlignOrigin}
                value={design.originMarginMm}
                onChange={(e) => handleMarginChange(e.target.value)}
                className="field-input font-mono"
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
