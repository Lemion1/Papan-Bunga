import { useEffect, useRef, useState } from 'react';
import type {
  BridgeVerticalPosition,
  FontDto,
  JoinMode,
  TextLineSpec,
} from '@styro/vector-engine';
import { NumberField } from './NumberField';

type TextCaseMode = 'none' | 'upper' | 'lower';

const TEXT_CASE_OPTIONS: Array<{ value: TextCaseMode; label: string }> = [
  { value: 'none', label: 'Sesuai Ketikan' },
  { value: 'upper', label: 'Auto HURUF BESAR' },
  { value: 'lower', label: 'Auto huruf kecil' },
];

function applyTextCase(text: string, mode: TextCaseMode): string {
  if (mode === 'upper') return text.toUpperCase();
  if (mode === 'lower') return text.toLowerCase();
  return text;
}

interface LineControlPanelProps {
  lines: TextLineSpec[];
  selectedLineId: string | null;
  fonts: FontDto[];
  nestingEnabled: boolean;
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
  nestingEnabled,
  onSelectLine,
  onAddLine,
  onDuplicateLine,
  onRemoveLine,
  onMoveLineOrder,
  onUpdateLine,
}: LineControlPanelProps) {
  const [caseModeByLine, setCaseModeByLine] = useState<Record<string, TextCaseMode>>({});
  const [showPositionControls, setShowPositionControls] = useState<boolean>(false);

  const activeIndex = Math.max(
    0,
    lines.findIndex((line) => line.id === selectedLineId)
  );
  const activeLine = lines[activeIndex] ?? lines[0];

  const activeLineId = activeLine?.id ?? null;
  const activeLineText = activeLine?.text ?? '';
  const activeCaseMode: TextCaseMode = activeLineId
    ? (caseModeByLine[activeLineId] ?? 'none')
    : 'none';

  const [draftText, setDraftText] = useState<string>(activeLineText);
  const isComposingRef = useRef<boolean>(false);
  const commitTimerRef = useRef<number | null>(null);
  const latestDraftRef = useRef<{ lineId: string | null; text: string; mode: TextCaseMode }>({
    lineId: activeLineId,
    text: activeLineText,
    mode: activeCaseMode,
  });

  const clearPendingCommit = () => {
    if (commitTimerRef.current !== null) {
      window.clearTimeout(commitTimerRef.current);
      commitTimerRef.current = null;
    }
  };

  const flushDraftNow = () => {
    clearPendingCommit();
    const { lineId, text, mode } = latestDraftRef.current;
    if (!lineId) return;
    const normalized = applyTextCase(text, mode);
    const currentLine = lines.find((l) => l.id === lineId);
    if (currentLine && currentLine.text !== normalized) {
      onUpdateLine(lineId, { text: normalized });
    }
  };

  useEffect(() => {
    clearPendingCommit();
    isComposingRef.current = false;
    setDraftText(activeLineText);
    latestDraftRef.current = {
      lineId: activeLineId,
      text: activeLineText,
      mode: activeCaseMode,
    };
  }, [activeLineId]);

  useEffect(() => {
    if (commitTimerRef.current === null && !isComposingRef.current) {
      setDraftText(activeLineText);
      latestDraftRef.current = {
        lineId: activeLineId,
        text: activeLineText,
        mode: activeCaseMode,
      };
    }
  }, [activeLineText, activeLineId, activeCaseMode]);

  useEffect(() => {
    return () => {
      clearPendingCommit();
    };
  }, []);

  const scheduleCommitText = (lineId: string, rawText: string, mode: TextCaseMode) => {
    latestDraftRef.current = { lineId, text: rawText, mode };
    clearPendingCommit();
    commitTimerRef.current = window.setTimeout(() => {
      commitTimerRef.current = null;
      const normalized = applyTextCase(rawText, mode);
      onUpdateLine(lineId, { text: normalized });
    }, 220);
  };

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
              onClick={() => {
                flushDraftNow();
                onSelectLine(line.id);
              }}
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
        <div className="space-y-2">
          <label htmlFor="line-text-input" className="block text-sm font-semibold">
            Isi Teks Baris {activeIndex + 1}
          </label>
          <input
            id="line-text-input"
            type="text"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize={activeCaseMode === 'upper' ? 'characters' : 'none'}
            spellCheck={false}
            value={draftText}
            style={
              activeCaseMode === 'upper'
                ? { textTransform: 'uppercase' }
                : activeCaseMode === 'lower'
                  ? { textTransform: 'lowercase' }
                  : undefined
            }
            onCompositionStart={() => {
              isComposingRef.current = true;
              clearPendingCommit();
            }}
            onCompositionEnd={(e) => {
              isComposingRef.current = false;
              const rawValue = e.currentTarget.value;
              setDraftText(rawValue);
              scheduleCommitText(activeLine.id, rawValue, activeCaseMode);
            }}
            onChange={(e) => {
              const rawValue = e.target.value;
              setDraftText(rawValue);
              latestDraftRef.current = {
                lineId: activeLine.id,
                text: rawValue,
                mode: activeCaseMode,
              };
              if (!isComposingRef.current) {
                scheduleCommitText(activeLine.id, rawValue, activeCaseMode);
              }
            }}
            onBlur={() => {
              isComposingRef.current = false;
              const normalized = applyTextCase(draftText, activeCaseMode);
              setDraftText(normalized);
              latestDraftRef.current = {
                lineId: activeLine.id,
                text: normalized,
                mode: activeCaseMode,
              };
              flushDraftNow();
            }}
            placeholder="Ketik teks untuk baris ini"
            className="field-input"
          />
          <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Mode huruf besar atau kecil otomatis">
            {TEXT_CASE_OPTIONS.map((opt) => {
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={activeCaseMode === opt.value}
                  onClick={() => {
                    setCaseModeByLine((prev) => ({ ...prev, [activeLine.id]: opt.value }));
                    if (opt.value !== 'none' && draftText.length > 0) {
                      const transformed = applyTextCase(draftText, opt.value);
                      clearPendingCommit();
                      setDraftText(transformed);
                      latestDraftRef.current = {
                        lineId: activeLine.id,
                        text: transformed,
                        mode: opt.value,
                      };
                      onUpdateLine(activeLine.id, {
                        text: transformed,
                      });
                    }
                  }}
                  className="segment-btn px-2 py-1.5 text-xs font-semibold min-h-[40px]"
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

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

        <div
          className="rounded-lg p-3 space-y-3"
          style={{ backgroundColor: 'var(--bg-subtle)' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="block text-sm font-semibold">Ukuran Per Kalimat (cm)</span>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Contoh: Tinggi 10 cm x Lebar 150 cm untuk satu baris kalimat penuh.
              </p>
            </div>
            <label
              htmlFor="line-lock-width"
              className="flex items-center gap-2 min-h-[44px] text-xs sm:text-sm font-medium"
            >
              <input
                id="line-lock-width"
                type="checkbox"
                checked={activeLine.targetWidthCm !== undefined}
                onChange={(e) =>
                  onUpdateLine(activeLine.id, {
                    targetWidthCm: e.target.checked ? 150 : undefined,
                  })
                }
                className="w-5 h-5"
              />
              <span>Atur Lebar Kalimat</span>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="line-height-cm" className="block text-xs font-semibold mb-1">
                Tinggi / Panjang Vertikal (cm)
              </label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  aria-label="Kurangi tinggi kalimat 1 cm"
                  onClick={() =>
                    onUpdateLine(activeLine.id, {
                      letterHeightCm: Math.max(1, Number((activeLine.letterHeightCm - 1).toFixed(1))),
                    })
                  }
                  className="btn-secondary min-w-[44px] font-bold text-base"
                >
                  -
                </button>
                <NumberField
                  id="line-height-cm"
                  min={1}
                  max={200}
                  value={activeLine.letterHeightCm}
                  onValueChange={(val) => onUpdateLine(activeLine.id, { letterHeightCm: val })}
                  className="field-input font-mono"
                />
                <button
                  type="button"
                  aria-label="Tambah tinggi kalimat 1 cm"
                  onClick={() =>
                    onUpdateLine(activeLine.id, {
                      letterHeightCm: Math.min(200, Number((activeLine.letterHeightCm + 1).toFixed(1))),
                    })
                  }
                  className="btn-secondary min-w-[44px] font-bold text-base"
                >
                  +
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="line-width-cm" className="block text-xs font-semibold mb-1">
                Lebar Kalimat Horizontal (cm)
              </label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  aria-label="Kurangi lebar kalimat 5 cm"
                  disabled={activeLine.targetWidthCm === undefined}
                  onClick={() =>
                    onUpdateLine(activeLine.id, {
                      targetWidthCm: Math.max(
                        5,
                        Number(((activeLine.targetWidthCm ?? 150) - 5).toFixed(1))
                      ),
                    })
                  }
                  className="btn-secondary min-w-[44px] font-bold text-base"
                >
                  -
                </button>
                <NumberField
                  id="line-width-cm"
                  min={5}
                  max={1000}
                  disabled={activeLine.targetWidthCm === undefined}
                  value={activeLine.targetWidthCm}
                  placeholder="Proporsional"
                  onValueChange={(val) => onUpdateLine(activeLine.id, { targetWidthCm: val })}
                  className="field-input font-mono"
                />
                <button
                  type="button"
                  aria-label="Tambah lebar kalimat 5 cm"
                  disabled={activeLine.targetWidthCm === undefined}
                  onClick={() =>
                    onUpdateLine(activeLine.id, {
                      targetWidthCm: Math.min(
                        1000,
                        Number(((activeLine.targetWidthCm ?? 150) + 5).toFixed(1))
                      ),
                    })
                  }
                  className="btn-secondary min-w-[44px] font-bold text-base"
                >
                  +
                </button>
              </div>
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
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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
                    <label htmlFor="bridge-length-mm" className="text-xs font-semibold">
                      Panjang Bridge (mm)
                    </label>
                    <span className="font-mono text-xs font-bold">
                      {activeLine.bridge.lengthMm && activeLine.bridge.lengthMm > 0
                        ? `${activeLine.bridge.lengthMm.toFixed(1)} mm`
                        : 'Otomatis'}
                    </span>
                  </div>
                  <input
                    id="bridge-length-mm"
                    type="range"
                    min={0}
                    max={40}
                    step={1}
                    value={activeLine.bridge.lengthMm ?? 0}
                    onChange={(e) => updateBridge({ lengthMm: Number(e.target.value) })}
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

        <div className="space-y-1.5 pt-2 border-t" style={{ borderColor: 'var(--border-panel)' }}>
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="line-outline-offset-mm" className="text-sm font-semibold">
              Tebalkan Outline / Kompensasi Kawat (mm)
            </label>
            <span className="font-mono text-sm font-bold">
              {(activeLine.outlineOffsetMm ?? 0) > 0.01
                ? `+${(activeLine.outlineOffsetMm ?? 0).toFixed(1)} mm`
                : '0.0 mm (Asli)'}
            </span>
          </div>
          <input
            id="line-outline-offset-mm"
            type="range"
            min={0}
            max={2.0}
            step={0.1}
            value={activeLine.outlineOffsetMm ?? 0}
            onChange={(e) =>
              onUpdateLine(activeLine.id, { outlineOffsetMm: Number(e.target.value) })
            }
            className="studio-slider w-full"
          />
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Tambahkan 0.3 s/d 1.0 mm bila hasil potong kawat/router terasa terlalu kurus pada huruf kecil.
          </p>
        </div>

        <div className="space-y-2 pt-2 border-t" style={{ borderColor: 'var(--border-panel)' }}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="block text-sm font-semibold">Posisi Baris di Papan</span>
              {nestingEnabled && !showPositionControls && (
                <span className="block text-xs" style={{ color: 'var(--text-muted)' }}>
                  Mode Hemat Bahan aktif: posisi disusun otomatis saat potong.
                </span>
              )}
            </div>
            {nestingEnabled ? (
              <button
                type="button"
                aria-expanded={showPositionControls}
                onClick={() => setShowPositionControls((prev) => !prev)}
                className="btn-secondary px-3 py-1.5 text-xs font-semibold"
              >
                {showPositionControls
                  ? 'Tutup Posisi Desain'
                  : 'Atur Posisi Desain Papan (Opsional)'}
              </button>
            ) : (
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
            )}
          </div>

          {(!nestingEnabled || showPositionControls) && (
            <div className="space-y-2">
              {nestingEnabled && (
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
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="line-pos-x"
                    className="block text-xs font-semibold mb-1"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    Posisi X (mm)
                  </label>
                  <NumberField
                    id="line-pos-x"
                    allowNegative
                    disabled={activeLine.alignCenter}
                    value={activeLine.xMm}
                    onValueChange={(val) => onUpdateLine(activeLine.id, { xMm: val })}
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
                    <NumberField
                      id="line-pos-y"
                      allowNegative
                      value={activeLine.yMm}
                      onValueChange={(val) => onUpdateLine(activeLine.id, { yMm: val })}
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
          )}
        </div>
      </div>
    </section>
  );
}
