import type {
  BridgeVerticalPosition,
  FontDto,
  JoinMode,
  TextLineSpec,
} from '@styro/vector-engine';

interface LineControlPanelProps {
  lines: TextLineSpec[];
  selectedLineId: string | null;
  fonts: FontDto[];
  onSelectLine: (lineId: string) => void;
  onAddLine: () => void;
  onDuplicateLine: (lineId: string) => void;
  onRemoveLine: (lineId: string) => void;
  onMoveLineOrder: (lineId: string, direction: -1 | 1) => void;
  onUpdateLine: (lineId: string, patch: Partial<TextLineSpec>) => void;
}

const JOIN_MODE_OPTIONS: Array<{ value: JoinMode; label: string; hint: string }> = [
  { value: 'normal', label: 'Normal', hint: 'Huruf terpisah sesuai jarak' },
  { value: 'bridge', label: 'Bridge A-k-u', hint: 'Sambung balok otomatis per kata' },
  { value: 'weld', label: 'Weld Script', hint: 'Gabung huruf sambung tanpa garis tumpuk' },
];

const BRIDGE_POS_OPTIONS: Array<{ value: BridgeVerticalPosition; label: string }> = [
  { value: 'bottom', label: 'Bawah' },
  { value: 'middle', label: 'Tengah' },
  { value: 'custom', label: 'Slider %' },
];

export function LineControlPanel({
  lines,
  selectedLineId,
  fonts,
  onSelectLine,
  onAddLine,
  onDuplicateLine,
  onRemoveLine,
  onMoveLineOrder,
  onUpdateLine,
}: LineControlPanelProps) {
  const activeIndex = Math.max(
    0,
    lines.findIndex((line) => line.id === selectedLineId)
  );
  const activeLine = lines[activeIndex] ?? lines[0];

  if (!activeLine) {
    return (
      <section className="surface-card p-4 space-y-3">
        <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
          Belum ada baris teks pada papan ini. Tambahkan baris pertama untuk mulai menyusun huruf.
        </p>
        <button type="button" onClick={onAddLine} className="btn-primary px-4 py-2 text-sm font-bold">
          Tambah Baris Teks
        </button>
      </section>
    );
  }

  const updateBridge = (patch: Partial<TextLineSpec['bridge']>) => {
    onUpdateLine(activeLine.id, {
      bridge: {
        ...activeLine.bridge,
        ...patch,
      },
    });
  };

  return (
    <section
      aria-labelledby="heading-kontrol-baris"
      className="surface-card p-4 space-y-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="heading-kontrol-baris" className="text-base font-bold">
          Susunan Baris Teks ({lines.length} Baris)
        </h2>
        <button
          type="button"
          onClick={onAddLine}
          className="btn-secondary px-3.5 py-2 text-sm font-semibold"
        >
          + Tambah Baris
        </button>
      </div>

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Pilih baris teks aktif">
        {lines.map((line, idx) => {
          const isSelected = line.id === activeLine.id;
          const previewSnippet = line.text.trim()
            ? line.text.trim().slice(0, 18)
            : '(Kosong)';
          return (
            <button
              key={line.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => onSelectLine(line.id)}
              className="segment-btn px-3 py-2 text-xs sm:text-sm text-left max-w-full"
            >
              <span className="font-mono font-bold">B{idx + 1}:</span> {previewSnippet}
            </button>
          );
        })}
      </div>

      <div
        className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t"
        style={{ borderColor: 'var(--border-panel)' }}
      >
        <span className="text-sm font-bold">Pengaturan Baris {activeIndex + 1}</span>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onMoveLineOrder(activeLine.id, -1)}
            disabled={activeIndex === 0}
            className="btn-secondary px-3 py-1.5 text-xs font-semibold"
          >
            Naik
          </button>
          <button
            type="button"
            onClick={() => onMoveLineOrder(activeLine.id, 1)}
            disabled={activeIndex >= lines.length - 1}
            className="btn-secondary px-3 py-1.5 text-xs font-semibold"
          >
            Turun
          </button>
          <button
            type="button"
            onClick={() => onDuplicateLine(activeLine.id)}
            className="btn-secondary px-3 py-1.5 text-xs font-semibold"
          >
            Duplikat
          </button>
          <button
            type="button"
            onClick={() => onRemoveLine(activeLine.id)}
            disabled={lines.length <= 1}
            className="btn-danger px-3 py-1.5 text-xs font-semibold"
          >
            Hapus
          </button>
        </div>
      </div>

      <div className="space-y-4">
        <div>
          <label htmlFor="line-text-input" className="block text-sm font-semibold mb-1">
            Isi Teks Baris {activeIndex + 1}
          </label>
          <input
            id="line-text-input"
            type="text"
            value={activeLine.text}
            onChange={(e) => onUpdateLine(activeLine.id, { text: e.target.value })}
            placeholder="Ketik teks untuk baris ini"
            className="field-input"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="line-font-select" className="block text-sm font-semibold mb-1">
              Font Workshop
            </label>
            <select
              id="line-font-select"
              value={activeLine.fontId}
              onChange={(e) => onUpdateLine(activeLine.id, { fontId: e.target.value })}
              className="field-input"
            >
              {fonts.length === 0 && <option value={activeLine.fontId}>Memuat daftar font...</option>}
              {fonts.map((font) => (
                <option key={font.id} value={font.id}>
                  {font.name} ({font.format.toUpperCase()})
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label htmlFor="line-height-cm" className="text-sm font-semibold">
                Tinggi Huruf Real (cm)
              </label>
              <span className="font-mono text-sm font-bold">
                {activeLine.letterHeightCm.toFixed(1)} cm
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label="Kurangi tinggi huruf 0.5 cm"
                onClick={() =>
                  onUpdateLine(activeLine.id, {
                    letterHeightCm: Math.max(2, Number((activeLine.letterHeightCm - 0.5).toFixed(1))),
                  })
                }
                className="btn-secondary min-w-[44px] font-bold text-base"
              >
                -
              </button>
              <input
                id="line-height-cm"
                type="range"
                min={2}
                max={35}
                step={0.5}
                value={activeLine.letterHeightCm}
                onChange={(e) =>
                  onUpdateLine(activeLine.id, { letterHeightCm: Number(e.target.value) })
                }
                className="studio-slider flex-1"
              />
              <button
                type="button"
                aria-label="Tambah tinggi huruf 0.5 cm"
                onClick={() =>
                  onUpdateLine(activeLine.id, {
                    letterHeightCm: Math.min(40, Number((activeLine.letterHeightCm + 0.5).toFixed(1))),
                  })
                }
                className="btn-secondary min-w-[44px] font-bold text-base"
              >
                +
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label htmlFor="line-spacing-mm" className="text-sm font-semibold">
                Jarak Huruf / Spacing (mm)
              </label>
              <span className="font-mono text-sm font-bold">
                {activeLine.letterSpacingMm > 0 ? `+${activeLine.letterSpacingMm}` : activeLine.letterSpacingMm} mm
              </span>
            </div>
            <input
              id="line-spacing-mm"
              type="range"
              min={-10}
              max={20}
              step={0.5}
              value={activeLine.letterSpacingMm}
              onChange={(e) =>
                onUpdateLine(activeLine.id, { letterSpacingMm: Number(e.target.value) })
              }
              className="studio-slider w-full"
            />
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              {activeLine.joinMode === 'weld'
                ? 'Pakai nilai negatif (mis. -1 s/d -3 mm) agar huruf script saling menyatu.'
                : 'Atur celah antar huruf sebelum proses potong atau sambung.'}
            </p>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="line-arc-deg" className="text-sm font-semibold">
                Lengkungan Teks / Arc
              </label>
              <span className="font-mono text-sm font-bold">
                {activeLine.arcAngleDeg > 0 ? `+${activeLine.arcAngleDeg}` : activeLine.arcAngleDeg}°
              </span>
            </div>
            <input
              id="line-arc-deg"
              type="range"
              min={-90}
              max={90}
              step={1}
              value={activeLine.arcAngleDeg}
              onChange={(e) =>
                onUpdateLine(activeLine.id, { arcAngleDeg: Number(e.target.value) })
              }
              className="studio-slider w-full"
            />
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => onUpdateLine(activeLine.id, { arcAngleDeg: -30 })}
                className="segment-btn text-xs py-1"
                aria-pressed={activeLine.arcAngleDeg === -30}
              >
                -30° Bawah
              </button>
              <button
                type="button"
                onClick={() => onUpdateLine(activeLine.id, { arcAngleDeg: 0 })}
                className="segment-btn text-xs py-1"
                aria-pressed={activeLine.arcAngleDeg === 0}
              >
                0° Lurus
              </button>
              <button
                type="button"
                onClick={() => onUpdateLine(activeLine.id, { arcAngleDeg: 30 })}
                className="segment-btn text-xs py-1"
                aria-pressed={activeLine.arcAngleDeg === 30}
              >
                +30° Atas
              </button>
            </div>
          </div>
        </div>

        <div className="space-y-2 pt-2 border-t" style={{ borderColor: 'var(--border-panel)' }}>
          <span className="block text-sm font-semibold">Mode Sambung Huruf</span>
          <div className="grid grid-cols-3 gap-2">
            {JOIN_MODE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => onUpdateLine(activeLine.id, { joinMode: opt.value })}
                aria-pressed={activeLine.joinMode === opt.value}
                title={opt.hint}
                className="segment-btn px-2 py-2 text-xs sm:text-sm"
              >
                {opt.label}
              </button>
            ))}
          </div>

          {activeLine.joinMode === 'bridge' && (
            <div
              className="rounded-lg p-3 space-y-3 mt-2"
              style={{ backgroundColor: 'var(--bg-subtle)' }}
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label htmlFor="bridge-thickness-mm" className="text-xs font-semibold">
                      Tebal Bridge (mm)
                    </label>
                    <span className="font-mono text-xs font-bold">
                      {activeLine.bridge.thicknessMm.toFixed(1)} mm
                    </span>
                  </div>
                  <input
                    id="bridge-thickness-mm"
                    type="range"
                    min={1.5}
                    max={12}
                    step={0.5}
                    value={activeLine.bridge.thicknessMm}
                    onChange={(e) => updateBridge({ thicknessMm: Number(e.target.value) })}
                    className="studio-slider w-full"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label htmlFor="bridge-overlap-mm" className="text-xs font-semibold">
                      Penetrasi Overlap (mm)
                    </label>
                    <span className="font-mono text-xs font-bold">
                      {activeLine.bridge.overlapMm.toFixed(1)} mm
                    </span>
                  </div>
                  <input
                    id="bridge-overlap-mm"
                    type="range"
                    min={0.5}
                    max={3}
                    step={0.1}
                    value={activeLine.bridge.overlapMm}
                    onChange={(e) => updateBridge({ overlapMm: Number(e.target.value) })}
                    className="studio-slider w-full"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <span className="block text-xs font-semibold">Posisi Vertikal Bridge</span>
                <div className="grid grid-cols-3 gap-2">
                  {BRIDGE_POS_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => updateBridge({ positionMode: opt.value })}
                      aria-pressed={activeLine.bridge.positionMode === opt.value}
                      className="segment-btn text-xs py-1.5"
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {activeLine.bridge.positionMode === 'custom' && (
                  <div className="pt-1">
                    <div className="flex items-center justify-between mb-1">
                      <label htmlFor="bridge-ratio-pct" className="text-xs font-semibold">
                        Tinggi Posisi Bridge (0% Bawah s/d 100% Atas)
                      </label>
                      <span className="font-mono text-xs font-bold">
                        {activeLine.bridge.verticalRatioPercent}%
                      </span>
                    </div>
                    <input
                      id="bridge-ratio-pct"
                      type="range"
                      min={0}
                      max={100}
                      step={2}
                      value={activeLine.bridge.verticalRatioPercent}
                      onChange={(e) =>
                        updateBridge({ verticalRatioPercent: Number(e.target.value) })
                      }
                      className="studio-slider w-full"
                    />
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="space-y-2 pt-2 border-t" style={{ borderColor: 'var(--border-panel)' }}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-semibold">Posisi Baris di Papan</span>
            <label
              htmlFor="line-align-center"
              className="flex items-center gap-2 min-h-[44px] text-sm font-medium"
            >
              <input
                id="line-align-center"
                type="checkbox"
                checked={activeLine.alignCenter}
                onChange={(e) => onUpdateLine(activeLine.id, { alignCenter: e.target.checked })}
                className="w-5 h-5"
              />
              <span>Rata Tengah Otomatis</span>
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="line-pos-x"
                className="block text-xs font-semibold mb-1"
                style={{ color: 'var(--text-muted)' }}
              >
                Posisi X (mm)
              </label>
              <input
                id="line-pos-x"
                type="number"
                step={10}
                disabled={activeLine.alignCenter}
                value={activeLine.xMm}
                onChange={(e) => onUpdateLine(activeLine.id, { xMm: Number(e.target.value) })}
                className="field-input font-mono"
              />
            </div>

            <div>
              <label
                htmlFor="line-pos-y"
                className="block text-xs font-semibold mb-1"
                style={{ color: 'var(--text-muted)' }}
              >
                Posisi Y dari Atas (mm)
              </label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  aria-label="Geser baris ke atas 10 mm"
                  onClick={() => onUpdateLine(activeLine.id, { yMm: activeLine.yMm - 10 })}
                  className="btn-secondary min-w-[44px] font-bold"
                >
                  -
                </button>
                <input
                  id="line-pos-y"
                  type="number"
                  step={10}
                  value={activeLine.yMm}
                  onChange={(e) => onUpdateLine(activeLine.id, { yMm: Number(e.target.value) })}
                  className="field-input font-mono"
                />
                <button
                  type="button"
                  aria-label="Geser baris ke bawah 10 mm"
                  onClick={() => onUpdateLine(activeLine.id, { yMm: activeLine.yMm + 10 })}
                  className="btn-secondary min-w-[44px] font-bold"
                >
                  +
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
