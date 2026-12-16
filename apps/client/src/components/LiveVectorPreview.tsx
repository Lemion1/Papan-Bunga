import { useDeferredValue, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  compileBoardGeometry,
  type BoardDesignSpec,
  type CompiledBoardResult,
  type FontRegistry,
} from '@styro/vector-engine';

interface LiveVectorPreviewProps {
  design: BoardDesignSpec;
  registry: FontRegistry;
  registryVersion: number;
  fontsReady: boolean;
  selectedLineId: string | null;
  onSelectLine: (lineId: string) => void;
  onDragLinePosition: (lineId: string, nextXMm: number, nextYMm: number) => void;
}

type PreviewPerspective = 'design' | 'cutting';

const ZOOM_LEVELS = [1, 1.5, 2, 3] as const;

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

export function LiveVectorPreview({
  design,
  registry,
  registryVersion,
  fontsReady,
  selectedLineId,
  onSelectLine,
  onDragLinePosition,
}: LiveVectorPreviewProps) {
  const [perspective, setPerspective] = useState<PreviewPerspective>('design');
  const [wireframeMode, setWireframeMode] = useState<boolean>(false);
  const [zoom, setZoom] = useState<number>(1);
  const [activeSheetIndex, setActiveSheetIndex] = useState<number>(0);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragRef = useRef<DragSession | null>(null);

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
      pxPerMmX: rect.width / boardWidthMm,
      pxPerMmY: rect.height / boardHeightMm,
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

  const showLightCuttingSheet = wireframeMode || isCuttingView;
  const wireframeStrokeWidth = Math.max(0.8, (boardWidthMm / 950) / zoom);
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

  const usedBottomY = activeSheetBounds ? activeSheetBounds.y + activeSheetBounds.height : 0;
  const remainingHeightCm = Math.max(0, (boardHeightMm - usedBottomY) / 10);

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
              : `Pratinjau Desain Papan (${design.widthCm} x ${design.heightCm} cm)`}
          </h2>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            {isCuttingView
              ? nestingEnabled
                ? `Auto-Nesting aktif: celah pahat ${design.nesting?.partGapMm ?? 6} mm, identik 100% dengan file .svg/.tap`
                : `Pola potong mengikuti posisi desain dengan margin ${design.originMarginMm} mm`
              : 'Sentuh atau seret baris teks untuk menyusun komposisi papan bunga'}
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
              Sisa bawah utuh: ~{remainingHeightCm.toFixed(1)} cm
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
          role="alert"
          className="rounded-lg border px-3 py-2.5 text-xs font-medium flex flex-wrap items-center justify-between gap-2"
          style={{
            backgroundColor: 'var(--status-warn-bg)',
            color: 'var(--status-warn-text)',
            borderColor: 'var(--status-warn-border)',
          }}
        >
          <span>
            {!isCuttingView && nestingEnabled
              ? `Potongan melebihi 1 lembaran (${design.widthCm} x ${design.heightCm} cm). Buka Pola Potong (Hemat Bahan) untuk melihat pembagian Lembar 1, Lembar 2, dst.`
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
              viewBox={`0 0 ${boardWidthMm} ${boardHeightMm}`}
              className="w-full h-auto block select-none touch-auto rounded"
              role="img"
              aria-label={`Pratinjau papan sterofoam ukuran ${design.widthCm} kali ${design.heightCm} sentimeter`}
              style={{
                backgroundColor: showLightCuttingSheet ? '#FFFFFF' : '#1E293B',
                border: showLightCuttingSheet ? '1.5px solid #0F172A' : '1.5px solid #475569',
              }}
            >
              {isCuttingView && usedBottomY > 0 && usedBottomY < boardHeightMm - 15 && (
                <>
                  <rect
                    x={0}
                    y={usedBottomY + (design.nesting?.partGapMm ?? 6)}
                    width={boardWidthMm}
                    height={Math.max(
                      0,
                      boardHeightMm - usedBottomY - (design.nesting?.partGapMm ?? 6)
                    )}
                    fill="#ECFDF5"
                    opacity={0.75}
                  />
                  <line
                    x1={0}
                    y1={usedBottomY + (design.nesting?.partGapMm ?? 6)}
                    x2={boardWidthMm}
                    y2={usedBottomY + (design.nesting?.partGapMm ?? 6)}
                    stroke="#047857"
                    strokeWidth={Math.max(2, boardWidthMm / 650)}
                    strokeDasharray={`${boardWidthMm / 90} ${boardWidthMm / 120}`}
                  />
                </>
              )}

              {compilation.result.paths.length === 0 && (
                <text
                  x={boardWidthMm / 2}
                  y={boardHeightMm / 2}
                  textAnchor="middle"
                  fill={showLightCuttingSheet ? '#475569' : '#CBD5E1'}
                  fontSize={Math.max(28, boardHeightMm / 18)}
                >
                  Ketik teks pada panel baris untuk melihat hasil vektor
                </text>
              )}

              {design.lines.map((line) => {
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
                      cursor: isCuttingView ? 'pointer' : 'grab',
                      touchAction: isCuttingView ? 'auto' : 'none',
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
                        strokeWidth={Math.max(2, boardWidthMm / 650)}
                        strokeDasharray={`${boardWidthMm / 150} ${boardWidthMm / 200}`}
                      />
                    )}
                    {linePaths.map((entry, idx) => (
                      <path
                        key={`${entry.lineId}-${entry.wordIndex}-${idx}`}
                        d={entry.pathDataMm}
                        fill={
                          wireframeMode
                            ? 'none'
                            : isCuttingView
                              ? isSelected
                                ? '#D1FAE5'
                                : '#E2E8F0'
                              : '#F8FAFC'
                        }
                        stroke={
                          wireframeMode
                            ? '#000000'
                            : isCuttingView
                              ? isSelected
                                ? '#047857'
                                : '#0F172A'
                              : isSelected
                                ? '#34D399'
                                : '#94A3B8'
                        }
                        strokeWidth={
                          wireframeMode || isCuttingView
                            ? wireframeStrokeWidth
                            : Math.max(1, boardWidthMm / 1100)
                        }
                      />
                    ))}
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
