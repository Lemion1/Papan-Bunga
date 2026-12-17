import { useDeferredValue, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  DEFAULT_NESTING_CONFIG,
  compileBoardGeometry,
  type BoardDesignSpec,
  type CompiledBoardResult,
  type FontRegistry,
  type NestingConfig,
  type NestingStartCorner,
} from '@styro/vector-engine';
import { NumberField } from './NumberField';

interface LiveVectorPreviewProps {
  design: BoardDesignSpec;
  registry: FontRegistry;
  registryVersion: number;
  fontsReady: boolean;
  selectedLineId: string | null;
  onSelectLine: (lineId: string) => void;
  onDragLinePosition: (lineId: string, nextXMm: number, nextYMm: number) => void;
  onUpdateNesting?: (patch: Partial<NestingConfig>) => void;
}

type PreviewPerspective = 'design' | 'cutting';

const ZOOM_LEVELS = [1, 1.5, 2, 3] as const;

const START_CORNER_OPTIONS: ReadonlyArray<{
  value: NestingStartCorner;
  label: string;
  arrow: string;
}> = [
  { value: 'top-left', label: 'Kiri Atas', arrow: '↖' },
  { value: 'top-right', label: 'Kanan Atas', arrow: '↗' },
  { value: 'bottom-left', label: 'Kiri Bawah', arrow: '↙' },
  { value: 'bottom-right', label: 'Kanan Bawah', arrow: '↘' },
];

interface DragSession {
  lineId: string;
  startClientX: number;
  startClientY: number;
  initialXMm: number;
  initialYMm: number;
  alignCenter: boolean;
  pxPerMmX: number;
  pxPerMmY: number;
}

interface PieceDragSession {
  pieceKey: string;
  startClientX: number;
  startClientY: number;
  initialDxMm: number;
  initialDyMm: number;
  minDeltaXMm: number;
  maxDeltaXMm: number;
  minDeltaYMm: number;
  maxDeltaYMm: number;
  pxPerMmX: number;
  pxPerMmY: number;
}

export function LiveVectorPreview({
  design,
  registry,
  registryVersion,
  fontsReady,
  selectedLineId,
  onSelectLine,
  onDragLinePosition,
  onUpdateNesting,
}: LiveVectorPreviewProps) {
  const [perspective, setPerspective] = useState<PreviewPerspective>('design');
  const [wireframeMode, setWireframeMode] = useState<boolean>(false);
  const [zoom, setZoom] = useState<number>(1);
  const [activeSheetIndex, setActiveSheetIndex] = useState<number>(0);
  const [selectedPieceKey, setSelectedPieceKey] = useState<string | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragRef = useRef<DragSession | null>(null);
  const pieceDragRef = useRef<PieceDragSession | null>(null);

  const isCuttingView = perspective === 'cutting';
  const deferredDesign = useDeferredValue(design);
  const nestingEnabled = deferredDesign.nesting?.enabled ?? true;

  const compilation = useMemo<{
    result: CompiledBoardResult | null;
    error: string | null;
  }>(() => {
    if (!fontsReady) {
      return { result: null, error: null };
    }
    const missingFont = deferredDesign.lines.find(
      (line) => line.text.trim().length > 0 && !registry.has(line.fontId)
    );
    if (missingFont) {
      return {
        result: null,
        error: `Font "${missingFont.fontId}" belum selesai dimuat di browser.`,
      };
    }

    try {
      const result = compileBoardGeometry(deferredDesign, registry, {
        applyAutoAlignOrigin: isCuttingView ? deferredDesign.autoAlignOrigin : false,
        applyNesting: isCuttingView ? nestingEnabled : false,
      });
      return { result, error: null };
    } catch (err) {
      return {
        result: null,
        error: err instanceof Error ? err.message : 'Gagal menyusun pratinjau vektor.',
      };
    }
  }, [deferredDesign, registry, registryVersion, fontsReady, isCuttingView, nestingEnabled]);

  const boardWidthMm = Math.max(10, design.widthCm * 10);
  const boardHeightMm = Math.max(10, design.heightCm * 10);

  const designViewport = useMemo(() => {
    const baseW = Math.max(boardWidthMm, 2000);
    const baseH = Math.max(boardHeightMm, 1200);
    const bounds = !isCuttingView ? compilation.result?.contentBoundsMm : null;
    if (!bounds) {
      return { minX: 0, minY: 0, width: baseW, height: baseH };
    }
    const padMm = 60;
    const minX = bounds.x < 0 ? bounds.x - padMm : 0;
    const minY = bounds.y < 0 ? bounds.y - padMm : 0;
    const maxX = Math.max(baseW, bounds.x + bounds.width + padMm);
    const maxY = Math.max(baseH, bounds.y + bounds.height + padMm);
    return {
      minX,
      minY,
      width: maxX - minX,
      height: maxY - minY,
    };
  }, [boardWidthMm, boardHeightMm, isCuttingView, compilation.result]);

  const viewMinX = isCuttingView ? 0 : designViewport.minX;
  const viewMinY = isCuttingView ? 0 : designViewport.minY;
  const viewWidthMm = isCuttingView ? boardWidthMm : designViewport.width;
  const viewHeightMm = isCuttingView ? boardHeightMm : designViewport.height;
  const foamGuideX = viewMinX + (viewWidthMm - boardWidthMm) / 2;
  const foamGuideY = viewMinY + (viewHeightMm - boardHeightMm) / 2;

  const lineBoundsMap = useMemo(() => {
    const map = new Map<string, { minX: number; minY: number; maxX: number; maxY: number }>();
    if (!compilation.result || isCuttingView) {
      return map;
    }
    for (const p of compilation.result.paths) {
      const prev = map.get(p.lineId);
      const b = p.boundsMm;
      if (!prev) {
        map.set(p.lineId, {
          minX: b.x,
          minY: b.y,
          maxX: b.x + b.width,
          maxY: b.y + b.height,
        });
      } else {
        prev.minX = Math.min(prev.minX, b.x);
        prev.minY = Math.min(prev.minY, b.y);
        prev.maxX = Math.max(prev.maxX, b.x + b.width);
        prev.maxY = Math.max(prev.maxY, b.y + b.height);
      }
    }
    return map;
  }, [compilation.result, isCuttingView]);

  const isOutOfBounds = useMemo(() => {
    const bounds = compilation.result?.contentBoundsMm;
    if (!bounds) return false;
    return (
      bounds.x < 0 ||
      bounds.y < 0 ||
      bounds.x + bounds.width > boardWidthMm + 0.5 ||
      bounds.y + bounds.height > boardHeightMm + 0.5
    );
  }, [compilation.result, boardWidthMm, boardHeightMm]);

  const handleLinePointerDown = (
    event: ReactPointerEvent<SVGGElement>,
    lineId: string
  ) => {
    onSelectLine(lineId);
    if (isCuttingView) {
      return;
    }
    const svgEl = svgRef.current;
    const lineSpec = design.lines.find((l) => l.id === lineId);
    if (!svgEl || !lineSpec) {
      return;
    }

    const rect = svgEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return;
    }

    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      lineId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      initialXMm: lineSpec.xMm,
      initialYMm: lineSpec.yMm,
      alignCenter: lineSpec.alignCenter,
      pxPerMmX: rect.width / viewWidthMm,
      pxPerMmY: rect.height / viewHeightMm,
    };
  };

  const handleLinePointerMove = (event: ReactPointerEvent<SVGGElement>) => {
    const session = dragRef.current;
    if (!session) {
      return;
    }
    const deltaXMm = (event.clientX - session.startClientX) / session.pxPerMmX;
    const deltaYMm = (event.clientY - session.startClientY) / session.pxPerMmY;

    const nextXMm = session.alignCenter
      ? session.initialXMm
      : Math.round(session.initialXMm + deltaXMm);
    const nextYMm = Math.round(session.initialYMm + deltaYMm);

    onDragLinePosition(session.lineId, nextXMm, nextYMm);
  };

  const handleLinePointerUp = (event: ReactPointerEvent<SVGGElement>) => {
    if (dragRef.current) {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
      dragRef.current = null;
    }
  };

  const handlePiecePointerDown = (
    event: ReactPointerEvent<SVGGElement>,
    entry: CompiledBoardResult['paths'][number]
  ) => {
    onSelectLine(entry.lineId);
    if (!isCuttingView || !nestingEnabled || !onUpdateNesting || !entry.pieceKey) {
      return;
    }
    setSelectedPieceKey(entry.pieceKey);

    const svgEl = svgRef.current;
    if (!svgEl) return;
    const rect = svgEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const currentDelta = design.nesting?.pieceOffsets?.[entry.pieceKey] ?? { dxMm: 0, dyMm: 0 };
    const baseLeft = entry.boundsMm.x - currentDelta.dxMm;
    const baseTop = entry.boundsMm.y - currentDelta.dyMm;
    const maxX = Math.max(0, boardWidthMm - entry.boundsMm.width);
    const maxY = Math.max(0, boardHeightMm - entry.boundsMm.height);

    event.currentTarget.setPointerCapture(event.pointerId);
    pieceDragRef.current = {
      pieceKey: entry.pieceKey,
      startClientX: event.clientX,
      startClientY: event.clientY,
      initialDxMm: currentDelta.dxMm,
      initialDyMm: currentDelta.dyMm,
      minDeltaXMm: -baseLeft,
      maxDeltaXMm: maxX - baseLeft,
      minDeltaYMm: -baseTop,
      maxDeltaYMm: maxY - baseTop,
      pxPerMmX: rect.width / viewWidthMm,
      pxPerMmY: rect.height / viewHeightMm,
    };
  };

  const handlePiecePointerMove = (event: ReactPointerEvent<SVGGElement>) => {
    const session = pieceDragRef.current;
    if (!session || !onUpdateNesting) return;

    const rawDx = session.initialDxMm + (event.clientX - session.startClientX) / session.pxPerMmX;
    const rawDy = session.initialDyMm + (event.clientY - session.startClientY) / session.pxPerMmY;
    const nextDxMm = Math.round(Math.max(session.minDeltaXMm, Math.min(session.maxDeltaXMm, rawDx)));
    const nextDyMm = Math.round(Math.max(session.minDeltaYMm, Math.min(session.maxDeltaYMm, rawDy)));

    onUpdateNesting({
      pieceOffsets: {
        ...(design.nesting?.pieceOffsets ?? {}),
        [session.pieceKey]: { dxMm: nextDxMm, dyMm: nextDyMm },
      },
    });
  };

  const handlePiecePointerUp = (event: ReactPointerEvent<SVGGElement>) => {
    if (pieceDragRef.current) {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
      pieceDragRef.current = null;
    }
  };

  const showLightCuttingSheet = wireframeMode || isCuttingView;
  const wireframeStrokeWidth = Math.max(0.8, (viewWidthMm / 950) / zoom);
  const nestingStats = compilation.result?.nestingStats;
  const sheetCount = isCuttingView ? (compilation.result?.sheetCount ?? 1) : 1;
  const safeSheetIndex = isCuttingView ? Math.min(activeSheetIndex, Math.max(0, sheetCount - 1)) : 0;

  const activeSheetPaths = useMemo(() => {
    if (!compilation.result) return [];
    if (!isCuttingView) return compilation.result.paths;
    return compilation.result.paths.filter((p) => p.sheetIndex === safeSheetIndex);
  }, [compilation.result, isCuttingView, safeSheetIndex]);

  const activeSheetBounds = useMemo(() => {
    if (activeSheetPaths.length === 0) return null;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of activeSheetPaths) {
      minX = Math.min(minX, p.boundsMm.x);
      minY = Math.min(minY, p.boundsMm.y);
      maxX = Math.max(maxX, p.boundsMm.x + p.boundsMm.width);
      maxY = Math.max(maxY, p.boundsMm.y + p.boundsMm.height);
    }
    return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
  }, [activeSheetPaths]);

  const startCorner: NestingStartCorner =
    design.nesting?.startCorner ?? DEFAULT_NESTING_CONFIG.startCorner ?? 'bottom-left';
  const startOffsetXCm = Math.max(0, Number(design.nesting?.startOffsetXCm ?? 0));
  const startOffsetYCm = Math.max(0, Number(design.nesting?.startOffsetYCm ?? 0));
  const isRightCorner = startCorner === 'top-right' || startCorner === 'bottom-right';
  const isBottomCorner = startCorner === 'bottom-left' || startCorner === 'bottom-right';
  const marginMm = Math.max(0, design.originMarginMm ?? 10);
  const maxOffsetXCm = Math.max(0, Math.floor((design.widthCm - 5) * 10) / 10);
  const maxOffsetYCm = Math.max(0, Math.floor((design.heightCm - 5) * 10) / 10);
  const skipXMm =
    safeSheetIndex === 0
      ? Math.min(startOffsetXCm * 10, Math.max(0, boardWidthMm - marginMm * 2 - 20))
      : 0;
  const skipYMm =
    safeSheetIndex === 0
      ? Math.min(startOffsetYCm * 10, Math.max(0, boardHeightMm - marginMm * 2 - 20))
      : 0;
  const partGapMm = design.nesting?.partGapMm ?? 6;
  const usedTopY = activeSheetBounds ? activeSheetBounds.y : 0;
  const usedBottomY = activeSheetBounds ? activeSheetBounds.y + activeSheetBounds.height : 0;
  const remainingHeightCm = isBottomCorner
    ? Math.max(0, (usedTopY - marginMm) / 10)
    : Math.max(0, (boardHeightMm - marginMm - usedBottomY) / 10);
  const remainingLabel = isBottomCorner ? 'Sisa atas utuh' : 'Sisa bawah utuh';
  const startAnchorX = isRightCorner ? boardWidthMm - marginMm - skipXMm : marginMm + skipXMm;
  const startAnchorY = isBottomCorner ? boardHeightMm - marginMm - skipYMm : marginMm + skipYMm;

  return (
    <section
      aria-labelledby="heading-live-preview"
      className="surface-card p-3 sm:p-4 space-y-3"
      style={{ boxShadow: 'var(--canvas-shadow)' }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="heading-live-preview" className="text-base font-bold">
            {isCuttingView
              ? `Pola Potong CNC (${design.widthCm} x ${design.heightCm} cm)`
              : `Pratinjau Desain Papan (${Math.round(viewWidthMm / 10)} x ${Math.round(viewHeightMm / 10)} cm)`}
          </h2>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            {isCuttingView
              ? nestingEnabled
                ? `Auto-Nesting aktif (celah ${design.nesting?.partGapMm ?? 6} mm). Seret potongan di kanvas untuk menyesuaikan bentuk busa sisaan.`
                : `Pola potong mengikuti posisi desain dengan margin ${design.originMarginMm} mm`
              : `Kanvas desain bebas (lebih luas dari busa ${design.widthCm} x ${design.heightCm} cm). Saat masuk Pola Potong otomatis disesuaikan ke ukuran busa.`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Mode tampilan pratinjau">
          <button
            type="button"
            onClick={() => setPerspective('design')}
            aria-pressed={!isCuttingView}
            className="segment-btn px-3 py-2 text-xs sm:text-sm font-semibold"
          >
            Desain Papan
          </button>
          <button
            type="button"
            onClick={() => setPerspective('cutting')}
            aria-pressed={isCuttingView}
            className="segment-btn px-3 py-2 text-xs sm:text-sm font-semibold"
          >
            Pola Potong (Hemat Bahan)
          </button>
          <button
            type="button"
            onClick={() => setWireframeMode((prev) => !prev)}
            aria-pressed={wireframeMode}
            className="segment-btn px-3 py-2 text-xs sm:text-sm font-semibold"
          >
            {wireframeMode ? 'Wireframe: Aktif' : 'Garis Potong (Wireframe)'}
          </button>
        </div>
      </div>

      {isCuttingView && activeSheetBounds && (
        <div
          role="status"
          className="rounded-lg border px-3 py-2 text-xs font-medium space-y-2"
          style={{
            backgroundColor: 'var(--status-ok-bg)',
            color: 'var(--status-ok-text)',
            borderColor: 'var(--status-ok-border)',
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              Lembar {safeSheetIndex + 1} dari {sheetCount}:{' '}
              <strong className="font-mono">
                {(activeSheetBounds.width / 10).toFixed(1)} x{' '}
                {(activeSheetBounds.height / 10).toFixed(1)} cm
              </strong>
              {sheetCount === 1 && nestingStats
                ? ` | Hemat tinggi ${nestingStats.savedHeightPercent}%`
                : ` | Terbagi otomatis ke ${sheetCount} lembaran tanpa huruf terpotong`}
            </span>
            <span className="font-mono">
              {remainingLabel}: ~{remainingHeightCm.toFixed(1)} cm
              {nestingStats && nestingStats.rotatedPiecesCount > 0
                ? ` | ${nestingStats.rotatedPiecesCount} diputar 90°`
                : ''}
            </span>
          </div>

          {sheetCount > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Pilih lembar potongan">
                {Array.from({ length: sheetCount }, (_, idx) => (
                  <button
                    key={idx}
                    type="button"
                    role="tab"
                    aria-selected={safeSheetIndex === idx}
                    onClick={() => setActiveSheetIndex(idx)}
                    className="segment-btn px-3 py-1 text-xs font-semibold min-h-[38px]"
                  >
                    Lembar {idx + 1}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safeSheetIndex <= 0}
                  onClick={() => setActiveSheetIndex(Math.max(0, safeSheetIndex - 1))}
                  className="btn-secondary px-2.5 py-1 text-xs font-semibold min-h-[38px]"
                >
                  ‹ Sebelumnya
                </button>
                <button
                  type="button"
                  disabled={safeSheetIndex >= sheetCount - 1}
                  onClick={() => setActiveSheetIndex(Math.min(sheetCount - 1, safeSheetIndex + 1))}
                  className="btn-secondary px-2.5 py-1 text-xs font-semibold min-h-[38px]"
                >
                  Berikutnya ›
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {isCuttingView && nestingEnabled && onUpdateNesting && (
        <div className="surface-card-soft rounded-xl p-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold" style={{ color: 'var(--text-primary)' }}>
                Titik Mulai Potong (Sesuaikan Sterofoam Sisaan)
              </p>
              <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Pilih sudut mulai, atur jarak geser, atau seret langsung tiap kata di kanvas untuk busa sisaan yang tidak rata.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {Object.keys(design.nesting?.pieceOffsets ?? {}).length > 0 && (
                <button
                  type="button"
                  onClick={() => onUpdateNesting({ pieceOffsets: undefined })}
                  className="btn-secondary px-2.5 py-1 text-[11px] font-semibold min-h-[34px]"
                >
                  Reset Geseran ({Object.keys(design.nesting?.pieceOffsets ?? {}).length})
                </button>
              )}
              {(startCorner !== 'bottom-left' ||
                startOffsetXCm > 0 ||
                startOffsetYCm > 0 ||
                Object.keys(design.nesting?.pieceOffsets ?? {}).length > 0) && (
                <button
                  type="button"
                  onClick={() =>
                    onUpdateNesting({
                      startCorner: 'bottom-left',
                      startOffsetXCm: 0,
                      startOffsetYCm: 0,
                      pieceOffsets: undefined,
                    })
                  }
                  className="btn-secondary px-2.5 py-1 text-[11px] font-semibold min-h-[34px]"
                >
                  Reset (0, 0)
                </button>
              )}
            </div>
          </div>

          <div
            className="grid grid-cols-2 sm:grid-cols-4 gap-1.5"
            role="group"
            aria-label="Sudut mulai pemotongan"
          >
            {START_CORNER_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                aria-pressed={startCorner === opt.value}
                onClick={() => onUpdateNesting({ startCorner: opt.value })}
                className="segment-btn px-2.5 py-1.5 text-xs font-semibold min-h-[38px] flex items-center justify-center gap-1"
              >
                <span>{opt.arrow}</span>
                <span>{opt.label}</span>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            <div className="space-y-1">
              <label
                htmlFor="nesting-offset-x"
                className="block font-semibold"
                style={{ color: 'var(--text-secondary)' }}
              >
                Geser dari {isRightCorner ? 'Kanan' : 'Kiri'} (cm)
              </label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateNesting({
                      startOffsetXCm: Math.max(0, Number((startOffsetXCm - 5).toFixed(1))),
                    })
                  }
                  className="btn-secondary px-2.5 py-1.5 text-xs font-bold min-h-[38px]"
                  aria-label="Kurangi offset horizontal 5 cm"
                >
                  -5
                </button>
                <NumberField
                  id="nesting-offset-x"
                  min={0}
                  max={maxOffsetXCm}
                  step={1}
                  value={startOffsetXCm}
                  onValueChange={(next) =>
                    onUpdateNesting({ startOffsetXCm: Math.max(0, Math.min(maxOffsetXCm, next)) })
                  }
                  className="field-input px-2.5 py-1.5 text-xs font-mono text-center min-h-[38px] w-full"
                />
                <button
                  type="button"
                  onClick={() =>
                    onUpdateNesting({
                      startOffsetXCm: Math.min(maxOffsetXCm, Number((startOffsetXCm + 5).toFixed(1))),
                    })
                  }
                  className="btn-secondary px-2.5 py-1.5 text-xs font-bold min-h-[38px]"
                  aria-label="Tambah offset horizontal 5 cm"
                >
                  +5
                </button>
              </div>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="nesting-offset-y"
                className="block font-semibold"
                style={{ color: 'var(--text-secondary)' }}
              >
                Geser dari {isBottomCorner ? 'Bawah' : 'Atas'} (cm)
              </label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateNesting({
                      startOffsetYCm: Math.max(0, Number((startOffsetYCm - 5).toFixed(1))),
                    })
                  }
                  className="btn-secondary px-2.5 py-1.5 text-xs font-bold min-h-[38px]"
                  aria-label="Kurangi offset vertikal 5 cm"
                >
                  -5
                </button>
                <NumberField
                  id="nesting-offset-y"
                  min={0}
                  max={maxOffsetYCm}
                  step={1}
                  value={startOffsetYCm}
                  onValueChange={(next) =>
                    onUpdateNesting({ startOffsetYCm: Math.max(0, Math.min(maxOffsetYCm, next)) })
                  }
                  className="field-input px-2.5 py-1.5 text-xs font-mono text-center min-h-[38px] w-full"
                />
                <button
                  type="button"
                  onClick={() =>
                    onUpdateNesting({
                      startOffsetYCm: Math.min(maxOffsetYCm, Number((startOffsetYCm + 5).toFixed(1))),
                    })
                  }
                  className="btn-secondary px-2.5 py-1.5 text-xs font-bold min-h-[38px]"
                  aria-label="Tambah offset vertikal 5 cm"
                >
                  +5
                </button>
              </div>
            </div>
          </div>

          {(skipXMm > 0 || skipYMm > 0) && (
            <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Area oranye adalah bagian terpakai/rusak di Lembar 1. Potongan berlebih otomatis
              lanjut ke Lembar 2 utuh.
            </p>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-1.5" role="group" aria-label="Pembesaran pratinjau">
          <span className="font-semibold" style={{ color: 'var(--text-muted)' }}>
            Zoom:
          </span>
          {ZOOM_LEVELS.map((level) => (
            <button
              key={level}
              type="button"
              onClick={() => setZoom(level)}
              aria-pressed={zoom === level}
              className="segment-btn px-2.5 py-1 text-xs font-mono min-h-[44px] min-w-[44px]"
            >
              {Math.round(level * 100)}%
            </button>
          ))}
        </div>

        {compilation.result && (
          <div className="font-mono" style={{ color: 'var(--text-muted)' }}>
            {compilation.result.paths.length} potongan
            {compilation.result.contentBoundsMm && (
              <>
                {' '}
                | Area: {(compilation.result.contentBoundsMm.width / 10).toFixed(1)} x{' '}
                {(compilation.result.contentBoundsMm.height / 10).toFixed(1)} cm
              </>
            )}
          </div>
        )}
      </div>

      {isOutOfBounds && (
        <div
          role={!isCuttingView && nestingEnabled ? 'status' : 'alert'}
          className="rounded-lg border px-3 py-2.5 text-xs font-medium flex flex-wrap items-center justify-between gap-2"
          style={
            !isCuttingView && nestingEnabled
              ? {
                  backgroundColor: 'var(--status-ok-bg)',
                  color: 'var(--status-ok-text)',
                  borderColor: 'var(--status-ok-border)',
                }
              : {
                  backgroundColor: 'var(--status-warn-bg)',
                  color: 'var(--status-warn-text)',
                  borderColor: 'var(--status-warn-border)',
                }
          }
        >
          <span>
            {!isCuttingView && nestingEnabled
              ? `Desain lebih besar dari 1 busa (${design.widthCm} x ${design.heightCm} cm). Saat masuk Pola Potong (Hemat Bahan), potongan otomatis ditata & dibagi sesuai ukuran busa.`
              : isCuttingView && !nestingEnabled
                ? `Sebagian potongan melebihi area ${design.widthCm} x ${design.heightCm} cm. Aktifkan "Hemat Bahan (Auto-Nesting)" di bawah agar otomatis dibagi ke beberapa lembar.`
                : `Peringatan batas lembaran: Sebagian potongan melebihi area ${design.widthCm} x ${design.heightCm} cm. Perkecil tinggi huruf atau perbesar ukuran lembaran.`}
          </span>
          {!isCuttingView && nestingEnabled && (
            <button
              type="button"
              onClick={() => {
                setPerspective('cutting');
                setActiveSheetIndex(0);
              }}
              className="btn-primary px-3 py-1.5 text-xs font-bold shrink-0"
            >
              Lihat Lembar 1, 2, dst.
            </button>
          )}
        </div>
      )}

      <div
        className="w-full overflow-auto rounded-lg border"
        style={{
          borderColor: 'var(--border-strong)',
          backgroundColor: showLightCuttingSheet ? '#E2E8F0' : '#0F172A',
          maxHeight: zoom > 1 ? '60vh' : undefined,
        }}
      >
        {!fontsReady && (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center justify-center py-16 px-4 text-sm font-medium"
            style={{ color: showLightCuttingSheet ? '#0F172A' : '#F8FAFC' }}
          >
            Memuat koleksi font workshop ke mesin vektor...
          </div>
        )}

        {fontsReady && compilation.error && (
          <div
            role="alert"
            className="m-4 rounded-lg border p-4 text-sm"
            style={{
              backgroundColor: 'var(--status-err-bg)',
              color: 'var(--status-err-text)',
              borderColor: 'var(--status-err-border)',
            }}
          >
            {compilation.error}
          </div>
        )}

        {fontsReady && !compilation.error && compilation.result && (
          <div
            className="p-2 sm:p-3 mx-auto"
            style={{
              width: `${Math.round(zoom * 100)}%`,
              minWidth: '100%',
            }}
          >
            <svg
              ref={svgRef}
              viewBox={`${viewMinX} ${viewMinY} ${viewWidthMm} ${viewHeightMm}`}
              className="w-full h-auto block select-none touch-auto rounded"
              role="img"
              aria-label={`Pratinjau papan sterofoam ukuran ${design.widthCm} kali ${design.heightCm} sentimeter`}
              style={{
                backgroundColor: showLightCuttingSheet ? '#FFFFFF' : '#1E293B',
                border: showLightCuttingSheet ? '1.5px solid #0F172A' : '1.5px solid #475569',
              }}
            >
              {!isCuttingView && (
                <g pointerEvents="none">
                  <rect
                    x={foamGuideX}
                    y={foamGuideY}
                    width={boardWidthMm}
                    height={boardHeightMm}
                    fill="none"
                    stroke={showLightCuttingSheet ? '#0F766E' : '#34D399'}
                    strokeOpacity={0.55}
                    strokeWidth={Math.max(1.5, viewWidthMm / 700)}
                    strokeDasharray={`${viewWidthMm / 95} ${viewWidthMm / 130}`}
                  />
                  <text
                    x={foamGuideX + boardWidthMm / 2}
                    y={foamGuideY + Math.max(32, viewHeightMm / 36)}
                    textAnchor="middle"
                    fill={showLightCuttingSheet ? '#0F766E' : '#6EE7B7'}
                    fillOpacity={0.85}
                    fontSize={Math.max(24, viewHeightMm / 40)}
                    fontFamily="monospace"
                  >
                    Batas 1 busa: {design.widthCm} x {design.heightCm} cm
                  </text>
                </g>
              )}
              {isCuttingView && !isBottomCorner && usedBottomY > 0 && usedBottomY + partGapMm < boardHeightMm - 15 && (
                <>
                  <rect
                    x={0}
                    y={usedBottomY + partGapMm}
                    width={boardWidthMm}
                    height={Math.max(0, boardHeightMm - usedBottomY - partGapMm)}
                    fill="#ECFDF5"
                    opacity={0.75}
                  />
                  <line
                    x1={0}
                    y1={usedBottomY + partGapMm}
                    x2={boardWidthMm}
                    y2={usedBottomY + partGapMm}
                    stroke="#047857"
                    strokeWidth={Math.max(2, boardWidthMm / 650)}
                    strokeDasharray={`${boardWidthMm / 90} ${boardWidthMm / 120}`}
                  />
                </>
              )}

              {isCuttingView && isBottomCorner && activeSheetBounds && usedTopY - partGapMm > 15 && (
                <>
                  <rect
                    x={0}
                    y={0}
                    width={boardWidthMm}
                    height={Math.max(0, usedTopY - partGapMm)}
                    fill="#ECFDF5"
                    opacity={0.75}
                  />
                  <line
                    x1={0}
                    y1={usedTopY - partGapMm}
                    x2={boardWidthMm}
                    y2={usedTopY - partGapMm}
                    stroke="#047857"
                    strokeWidth={Math.max(2, boardWidthMm / 650)}
                    strokeDasharray={`${boardWidthMm / 90} ${boardWidthMm / 120}`}
                  />
                </>
              )}

              {isCuttingView && safeSheetIndex === 0 && skipXMm > 0 && (
                <>
                  <rect
                    x={isRightCorner ? boardWidthMm - marginMm - skipXMm : 0}
                    y={0}
                    width={marginMm + skipXMm}
                    height={boardHeightMm}
                    fill="#F59E0B"
                    opacity={0.18}
                  />
                  <line
                    x1={isRightCorner ? boardWidthMm - marginMm - skipXMm : marginMm + skipXMm}
                    y1={0}
                    x2={isRightCorner ? boardWidthMm - marginMm - skipXMm : marginMm + skipXMm}
                    y2={boardHeightMm}
                    stroke="#D97706"
                    strokeWidth={Math.max(2, boardWidthMm / 650)}
                    strokeDasharray={`${boardWidthMm / 90} ${boardWidthMm / 120}`}
                  />
                </>
              )}

              {isCuttingView && safeSheetIndex === 0 && skipYMm > 0 && (
                <>
                  <rect
                    x={0}
                    y={isBottomCorner ? boardHeightMm - marginMm - skipYMm : 0}
                    width={boardWidthMm}
                    height={marginMm + skipYMm}
                    fill="#F59E0B"
                    opacity={0.18}
                  />
                  <line
                    x1={0}
                    y1={isBottomCorner ? boardHeightMm - marginMm - skipYMm : marginMm + skipYMm}
                    x2={boardWidthMm}
                    y2={isBottomCorner ? boardHeightMm - marginMm - skipYMm : marginMm + skipYMm}
                    stroke="#D97706"
                    strokeWidth={Math.max(2, boardWidthMm / 650)}
                    strokeDasharray={`${boardWidthMm / 90} ${boardWidthMm / 120}`}
                  />
                </>
              )}

              {isCuttingView && nestingEnabled && safeSheetIndex === 0 && (
                <circle
                  cx={startAnchorX}
                  cy={startAnchorY}
                  r={Math.max(4, boardWidthMm / 180)}
                  fill="#10B981"
                  stroke="#064E3B"
                  strokeWidth={Math.max(1.5, boardWidthMm / 700)}
                />
              )}

              {compilation.result.paths.length === 0 && (
                <text
                  x={viewMinX + viewWidthMm / 2}
                  y={viewMinY + viewHeightMm / 2}
                  textAnchor="middle"
                  fill={showLightCuttingSheet ? '#475569' : '#CBD5E1'}
                  fontSize={Math.max(28, viewHeightMm / 18)}
                >
                  Ketik teks pada panel baris untuk melihat hasil vektor
                </text>
              )}

              {!isCuttingView &&
                design.lines.map((line) => {
                  const linePaths = activeSheetPaths.filter((p) => p.lineId === line.id);
                  if (linePaths.length === 0) return null;
                  const isSelected = line.id === selectedLineId;
                  const box = lineBoundsMap.get(line.id);

                  return (
                    <g
                      key={line.id}
                      onPointerDown={(e) => handleLinePointerDown(e, line.id)}
                      onPointerMove={handleLinePointerMove}
                      onPointerUp={handleLinePointerUp}
                      style={{
                        cursor: 'grab',
                        touchAction: 'none',
                      }}
                    >
                      {box && (
                        <rect
                          x={box.minX - 6}
                          y={box.minY - 6}
                          width={box.maxX - box.minX + 12}
                          height={box.maxY - box.minY + 12}
                          fill="transparent"
                          stroke={
                            isSelected
                              ? showLightCuttingSheet
                                ? '#047857'
                                : '#34D399'
                              : 'transparent'
                          }
                          strokeWidth={Math.max(2, viewWidthMm / 650)}
                          strokeDasharray={`${viewWidthMm / 150} ${viewWidthMm / 200}`}
                        />
                      )}
                      {linePaths.map((entry, idx) => (
                        <path
                          key={`${entry.lineId}-${entry.wordIndex}-${idx}`}
                          d={entry.pathDataMm}
                          fill={wireframeMode ? 'none' : '#F8FAFC'}
                          stroke={
                            wireframeMode
                              ? '#000000'
                              : isSelected
                                ? '#34D399'
                                : '#94A3B8'
                          }
                          strokeWidth={
                            wireframeMode ? wireframeStrokeWidth : Math.max(1, viewWidthMm / 1100)
                          }
                        />
                      ))}
                    </g>
                  );
                })}

              {isCuttingView &&
                activeSheetPaths.map((entry, idx) => {
                  const pieceKey = entry.pieceKey ?? `${entry.lineId}-w${entry.wordIndex}-${idx}`;
                  const isPieceSelected = selectedPieceKey
                    ? pieceKey === selectedPieceKey
                    : entry.lineId === selectedLineId;
                  const canDragPiece = nestingEnabled && Boolean(onUpdateNesting && entry.pieceKey);

                  return (
                    <g
                      key={pieceKey}
                      onPointerDown={(e) => handlePiecePointerDown(e, entry)}
                      onPointerMove={handlePiecePointerMove}
                      onPointerUp={handlePiecePointerUp}
                      style={{
                        cursor: canDragPiece ? 'grab' : 'pointer',
                        touchAction: canDragPiece ? 'none' : 'auto',
                      }}
                    >
                      <rect
                        x={entry.boundsMm.x - 4}
                        y={entry.boundsMm.y - 4}
                        width={entry.boundsMm.width + 8}
                        height={entry.boundsMm.height + 8}
                        fill="transparent"
                        stroke={isPieceSelected ? '#047857' : 'transparent'}
                        strokeWidth={Math.max(2, viewWidthMm / 650)}
                        strokeDasharray={`${viewWidthMm / 150} ${viewWidthMm / 200}`}
                      />
                      <path
                        d={entry.pathDataMm}
                        fill={
                          wireframeMode
                            ? 'none'
                            : isPieceSelected
                              ? '#D1FAE5'
                              : '#E2E8F0'
                        }
                        stroke={
                          wireframeMode
                            ? '#000000'
                            : isPieceSelected
                              ? '#047857'
                              : '#0F172A'
                        }
                        strokeWidth={wireframeStrokeWidth}
                      />
                    </g>
                  );
                })}
            </svg>
          </div>
        )}
      </div>
    </section>
  );
}
