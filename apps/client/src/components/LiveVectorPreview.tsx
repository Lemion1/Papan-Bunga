import { useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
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
  const [wireframeMode, setWireframeMode] = useState<boolean>(false);
  const [previewAutoAlign, setPreviewAutoAlign] = useState<boolean>(false);
  const [zoom, setZoom] = useState<number>(1);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragRef = useRef<DragSession | null>(null);

  const compilation = useMemo<{
    result: CompiledBoardResult | null;
    error: string | null;
  }>(() => {
    if (!fontsReady) {
      return { result: null, error: null };
    }
    const missingFont = design.lines.find(
      (line) => line.text.trim().length > 0 && !registry.has(line.fontId)
    );
    if (missingFont) {
      return {
        result: null,
        error: `Font "${missingFont.fontId}" belum selesai dimuat di browser.`,
      };
    }

    try {
      const result = compileBoardGeometry(design, registry, {
        applyAutoAlignOrigin: previewAutoAlign,
      });
      return { result, error: null };
    } catch (err) {
      return {
        result: null,
        error: err instanceof Error ? err.message : 'Gagal menyusun pratinjau vektor.',
      };
    }
  }, [design, registry, registryVersion, fontsReady, previewAutoAlign]);

  const boardWidthMm = Math.max(10, design.widthCm * 10);
  const boardHeightMm = Math.max(10, design.heightCm * 10);

  const lineBoundsMap = useMemo(() => {
    const map = new Map<string, { minX: number; minY: number; maxX: number; maxY: number }>();
    if (!compilation.result) {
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
  }, [compilation.result]);

  const isOutOfBounds = useMemo(() => {
    const bounds = compilation.result?.contentBoundsMm;
    if (!bounds) return false;
    return (
      bounds.x < 0 ||
      bounds.y < 0 ||
      bounds.x + bounds.width > boardWidthMm ||
      bounds.y + bounds.height > boardHeightMm
    );
  }, [compilation.result, boardWidthMm, boardHeightMm]);

  const handleLinePointerDown = (
    event: ReactPointerEvent<SVGGElement>,
    lineId: string
  ) => {
    onSelectLine(lineId);
    if (previewAutoAlign) {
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

  const wireframeStrokeWidth = Math.max(0.8, (boardWidthMm / 950) / zoom);

  return (
    <section
      aria-labelledby="heading-live-preview"
      className="surface-card p-3 sm:p-4 space-y-3"
      style={{ boxShadow: 'var(--canvas-shadow)' }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="heading-live-preview" className="text-base font-bold">
            Pratinjau Vektor Live ({design.widthCm} x {design.heightCm} cm)
          </h2>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            {previewAutoAlign
              ? `Pratinjau posisi rapatan pojok (margin ${design.originMarginMm} mm)`
              : 'Sentuh atau seret baris teks langsung pada papan untuk menggeser posisi'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setWireframeMode((prev) => !prev)}
            aria-pressed={wireframeMode}
            className="segment-btn px-3 py-2 text-xs sm:text-sm font-semibold"
          >
            {wireframeMode ? 'Mode Garis Potong (Aktif)' : 'Mode Garis Potong (Wireframe)'}
          </button>

          <button
            type="button"
            onClick={() => setPreviewAutoAlign((prev) => !prev)}
            aria-pressed={previewAutoAlign}
            className="segment-btn px-3 py-2 text-xs sm:text-sm font-semibold"
          >
            {previewAutoAlign ? 'Origin Pojok: Aktif' : 'Cek Origin Pojok'}
          </button>
        </div>
      </div>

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
            {compilation.result.paths.length} path potong
            {compilation.result.contentBoundsMm && (
              <>
                {' '}
                | Area teks: {(compilation.result.contentBoundsMm.width / 10).toFixed(1)} x{' '}
                {(compilation.result.contentBoundsMm.height / 10).toFixed(1)} cm
              </>
            )}
          </div>
        )}
      </div>

      {isOutOfBounds && (
        <div
          role="alert"
          className="rounded-lg border px-3 py-2 text-xs font-medium"
          style={{
            backgroundColor: 'var(--status-warn-bg)',
            color: 'var(--status-warn-text)',
            borderColor: 'var(--status-warn-border)',
          }}
        >
          Peringatan batas lembaran: Sebagian huruf keluar dari area {design.widthCm} x{' '}
          {design.heightCm} cm. Perkecil tinggi huruf atau geser posisi Y.
        </div>
      )}

      <div
        className="w-full overflow-auto rounded-lg border"
        style={{
          borderColor: 'var(--border-strong)',
          backgroundColor: wireframeMode ? '#E2E8F0' : '#0F172A',
          maxHeight: '52vh',
        }}
      >
        {!fontsReady && (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center justify-center py-16 px-4 text-sm font-medium"
            style={{ color: '#F8FAFC' }}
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
              className="w-full h-auto block select-none touch-none rounded"
              role="img"
              aria-label={`Pratinjau papan sterofoam ukuran ${design.widthCm} kali ${design.heightCm} sentimeter`}
              style={{
                backgroundColor: wireframeMode ? '#FFFFFF' : '#1E293B',
                border: wireframeMode ? '1.5px solid #0F172A' : '1.5px solid #475569',
              }}
            >
              {previewAutoAlign && (
                <rect
                  x={design.originMarginMm}
                  y={design.originMarginMm}
                  width={Math.max(1, boardWidthMm - design.originMarginMm * 2)}
                  height={Math.max(1, boardHeightMm - design.originMarginMm * 2)}
                  fill="none"
                  stroke={wireframeMode ? '#047857' : '#34D399'}
                  strokeWidth={Math.max(1.5, boardWidthMm / 800)}
                  strokeDasharray={`${boardWidthMm / 120} ${boardWidthMm / 120}`}
                />
              )}

              {compilation.result.paths.length === 0 && (
                <text
                  x={boardWidthMm / 2}
                  y={boardHeightMm / 2}
                  textAnchor="middle"
                  fill={wireframeMode ? '#475569' : '#CBD5E1'}
                  fontSize={Math.max(28, boardHeightMm / 18)}
                >
                  Ketik teks pada panel baris untuk melihat hasil vektor
                </text>
              )}

              {design.lines.map((line) => {
                const linePaths = compilation.result!.paths.filter((p) => p.lineId === line.id);
                if (linePaths.length === 0) return null;
                const isSelected = line.id === selectedLineId;
                const box = lineBoundsMap.get(line.id);

                return (
                  <g
                    key={line.id}
                    onPointerDown={(e) => handleLinePointerDown(e, line.id)}
                    onPointerMove={handleLinePointerMove}
                    onPointerUp={handleLinePointerUp}
                    style={{ cursor: previewAutoAlign ? 'pointer' : 'grab' }}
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
                            ? wireframeMode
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
                        fill={wireframeMode ? 'none' : '#F8FAFC'}
                        stroke={wireframeMode ? '#000000' : isSelected ? '#34D399' : '#94A3B8'}
                        strokeWidth={
                          wireframeMode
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
