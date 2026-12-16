import { useState } from 'react';
import {
  DEFAULT_GCODE_CONFIG,
  type CuttingMachineMode,
  type GCodeExporterConfig,
} from '@styro/vector-engine';
import { NumberField } from './NumberField';

export const GCODE_STORAGE_KEY = 'styro_gcode_settings_v3';

export function loadSavedGCodeConfig(): GCodeExporterConfig {
  if (typeof window === 'undefined') {
    return { ...DEFAULT_GCODE_CONFIG };
  }
  try {
    const raw = window.localStorage.getItem(GCODE_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_GCODE_CONFIG };
    const parsed = JSON.parse(raw) as Partial<GCodeExporterConfig>;
    return {
      ...DEFAULT_GCODE_CONFIG,
      ...parsed,
      header: Array.isArray(parsed.header) ? parsed.header : [...DEFAULT_GCODE_CONFIG.header],
      footer: Array.isArray(parsed.footer) ? parsed.footer : [...DEFAULT_GCODE_CONFIG.footer],
    };
  } catch {
    return { ...DEFAULT_GCODE_CONFIG };
  }
}

export function saveGCodeConfig(config: GCodeExporterConfig): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(GCODE_STORAGE_KEY, JSON.stringify(config));
}

interface GCodeSettingsPanelProps {
  config: GCodeExporterConfig;
  onChange: (next: GCodeExporterConfig) => void;
}

export function GCodeSettingsPanel({ config, onChange }: GCodeSettingsPanelProps) {
  const [expanded, setExpanded] = useState<boolean>(false);

  const updateField = <K extends keyof GCodeExporterConfig>(
    key: K,
    value: GCodeExporterConfig[K]
  ) => {
    const next = { ...config, [key]: value };
    onChange(next);
  };

  const setMachineMode = (mode: CuttingMachineMode) => {
    if (mode === 'hotwire') {
      const nextPower = Math.round(config.hotwirePower ?? 300);
      const isRouterDefaultHeader = config.header.join(',') === 'G21,G90,G17';
      const isRouterDefaultFooter = config.footer.join(',') === 'M5,M30';
      onChange({
        ...config,
        mode,
        feedRate: config.feedRate === 1200 ? 500 : config.feedRate,
        header: isRouterDefaultHeader ? [`M3 S${nextPower}`] : config.header,
        footer: isRouterDefaultFooter ? ['(EOF)'] : config.footer,
        hotwirePower: nextPower,
        returnToOrigin: config.returnToOrigin ?? true,
        useLineNumbers: config.useLineNumbers ?? true,
      });
      return;
    }

    const isHotwireDefaultHeader =
      config.header.length === 1 && /^M3\s+S\d+$/i.test(config.header[0] ?? '');
    const isHotwireDefaultFooter = config.footer.join(',') === '(EOF)';
    onChange({
      ...config,
      mode,
      feedRate: config.feedRate === 500 ? 1200 : config.feedRate,
      header: isHotwireDefaultHeader ? ['G21', 'G90', 'G17'] : config.header,
      footer: isHotwireDefaultFooter ? ['M5', 'M30'] : config.footer,
    });
  };

  const handleHotwirePowerChange = (val: number) => {
    const rounded = Math.max(0, Math.min(1000, Math.round(val)));
    const isHotwireDefaultHeader =
      config.header.length === 1 && /^M3\s+S\d+$/i.test(config.header[0] ?? '');
    onChange({
      ...config,
      hotwirePower: rounded,
      header: isHotwireDefaultHeader ? [`M3 S${rounded}`] : config.header,
    });
  };

  const handleLinesTextChange = (key: 'header' | 'footer', rawText: string) => {
    const lines = rawText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
    updateField(key, lines);
  };

  const handleReset = () => {
    onChange({
      ...DEFAULT_GCODE_CONFIG,
      header: [...DEFAULT_GCODE_CONFIG.header],
      footer: [...DEFAULT_GCODE_CONFIG.footer],
    });
  };

  return (
    <section aria-labelledby="heading-gcode-settings" className="surface-card p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="heading-gcode-settings" className="text-base font-bold">
            Pengaturan Export .tap (Docado CNC)
          </h2>
          <p className="text-xs mt-0.5 font-mono" style={{ color: 'var(--text-muted)' }}>
            Mode: {config.mode === 'router' ? 'Docado PathEdit (Siap Edit)' : 'Kawat Panas FCNC (1 Jalur)'} | Feed:{' '}
            {config.feedRate} mm/mnt | Presisi: {config.flattenToleranceMm} mm
            {config.mode === 'hotwire'
              ? ` | Daya: S${Math.round(config.hotwirePower ?? 300)}`
              : ` | Z: ${config.zSafe} / ${config.zCut} mm`}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          aria-controls="gcode-settings-form"
          className="btn-secondary px-3.5 py-2 text-xs sm:text-sm font-semibold"
        >
          {expanded ? 'Tutup Pengaturan G-Code' : 'Ubah Pengaturan G-Code'}
        </button>
      </div>

      {expanded && (
        <div
          id="gcode-settings-form"
          className="pt-3 border-t space-y-4"
          style={{ borderColor: 'var(--border-panel)' }}
        >
          <div className="space-y-1.5">
            <span className="block text-sm font-semibold">Tipe Mesin Potong CNC</span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setMachineMode('router')}
                aria-pressed={config.mode === 'router'}
                className="segment-btn px-3 py-2 text-sm"
              >
                Docado PathEdit (Bisa Edit, Mirror H &amp; Auto Join)
              </button>
              <button
                type="button"
                onClick={() => setMachineMode('hotwire')}
                aria-pressed={config.mode === 'hotwire'}
                className="segment-btn px-3 py-2 text-sm"
              >
                Kawat Panas Langsung FCNC (1 Jalur, Tanpa Edit)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
            <div>
              <label htmlFor="gcode-feed-rate" className="block text-xs font-semibold mb-1">
                Feed Rate (mm/mnt)
              </label>
              <NumberField
                id="gcode-feed-rate"
                min={50}
                max={10000}
                value={config.feedRate}
                onValueChange={(val) => updateField('feedRate', val)}
                className="field-input font-mono"
              />
            </div>

            <div>
              <label htmlFor="gcode-plunge-rate" className="block text-xs font-semibold mb-1">
                Plunge Z (mm/mnt)
              </label>
              <NumberField
                id="gcode-plunge-rate"
                min={50}
                max={5000}
                disabled={config.mode === 'hotwire'}
                value={config.plungeRate ?? 400}
                onValueChange={(val) => updateField('plungeRate', val)}
                className="field-input font-mono"
              />
            </div>

            <div>
              <label htmlFor="gcode-z-safe" className="block text-xs font-semibold mb-1">
                Z Aman (mm)
              </label>
              <NumberField
                id="gcode-z-safe"
                allowNegative
                disabled={config.mode === 'hotwire'}
                value={config.zSafe}
                onValueChange={(val) => updateField('zSafe', val)}
                className="field-input font-mono"
              />
            </div>

            <div>
              <label htmlFor="gcode-z-cut" className="block text-xs font-semibold mb-1">
                Z Potong (mm)
              </label>
              <NumberField
                id="gcode-z-cut"
                allowNegative
                disabled={config.mode === 'hotwire'}
                value={config.zCut}
                onValueChange={(val) => updateField('zCut', val)}
                className="field-input font-mono"
              />
            </div>

            <div>
              <label htmlFor="gcode-hotwire-power" className="block text-xs font-semibold mb-1">
                Daya Kawat (S)
              </label>
              <NumberField
                id="gcode-hotwire-power"
                min={0}
                max={1000}
                disabled={config.mode !== 'hotwire'}
                value={config.hotwirePower ?? 300}
                onValueChange={handleHotwirePowerChange}
                className="field-input font-mono"
              />
            </div>

            <div>
              <label htmlFor="gcode-flatten-mm" className="block text-xs font-semibold mb-1">
                Presisi Kurva (mm)
              </label>
              <NumberField
                id="gcode-flatten-mm"
                min={0.05}
                max={2}
                value={config.flattenToleranceMm}
                onValueChange={(val) => updateField('flattenToleranceMm', val)}
                className="field-input font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label htmlFor="gcode-header-lines" className="block text-xs font-semibold mb-1">
                Header G-Code (1 perintah per baris)
              </label>
              <textarea
                id="gcode-header-lines"
                rows={3}
                value={config.header.join('\n')}
                onChange={(e) => handleLinesTextChange('header', e.target.value)}
                className="field-input font-mono text-xs"
              />
            </div>

            <div>
              <label htmlFor="gcode-footer-lines" className="block text-xs font-semibold mb-1">
                Footer G-Code (1 perintah per baris)
              </label>
              <textarea
                id="gcode-footer-lines"
                rows={3}
                value={config.footer.join('\n')}
                onChange={(e) => handleLinesTextChange('footer', e.target.value)}
                className="field-input font-mono text-xs"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-4">
              <label
                htmlFor="gcode-flip-y"
                className="flex items-center gap-2 min-h-[44px] text-sm font-medium"
              >
                <input
                  id="gcode-flip-y"
                  type="checkbox"
                  checked={config.flipY ?? true}
                  onChange={(e) => updateField('flipY', e.target.checked)}
                  className="w-5 h-5"
                />
                <span>Origin Kiri-Bawah (X0 Y0)</span>
              </label>

              <label
                htmlFor="gcode-return-origin"
                className="flex items-center gap-2 min-h-[44px] text-sm font-medium"
              >
                <input
                  id="gcode-return-origin"
                  type="checkbox"
                  checked={config.returnToOrigin ?? true}
                  onChange={(e) => updateField('returnToOrigin', e.target.checked)}
                  className="w-5 h-5"
                />
                <span>Kembali ke Kiri-Bawah (X0 Y0) setelah selesai</span>
              </label>
            </div>

            <button
              type="button"
              onClick={handleReset}
              className="btn-secondary px-3.5 py-2 text-xs font-semibold"
            >
              Reset Default G-Code
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
