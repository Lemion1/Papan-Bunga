import { compileBoardGeometry } from './boardCompiler.js';
import type { FontRegistry } from './fontLoader.js';
import { createHeadlessPaperScope } from './paperScope.js';
import type {
  BoardDesignSpec,
  CompiledBoardResult,
  DpiMode,
  SvgExportOptions,
} from './types.js';

// Faktor konversi resmi milimeter ke user-unit piksel untuk Inkscape lama (<= 0.91) dan baru (>= 0.92).
export const DPI_PX_PER_MM: Record<DpiMode, number> = {
  inkscape_90: 3.543307,
  inkscape_96: 3.779528,
};

export function mmToPx(mm: number, dpiMode: DpiMode = 'inkscape_90'): number {
  return mm * DPI_PX_PER_MM[dpiMode];
}

export function pxToMm(px: number, dpiMode: DpiMode = 'inkscape_90'): number {
  return px / DPI_PX_PER_MM[dpiMode];
}

export function cmToMm(cm: number): number {
  return cm * 10;
}

function formatNumber(value: number, decimals = 4): string {
  const fixed = value.toFixed(decimals);
  return fixed.replace(/\.?0+$/, '');
}

export function exportCompiledBoardToSvg(
  compiled: CompiledBoardResult,
  options: SvgExportOptions = {}
): string {
  const dpiMode: DpiMode = options.dpiMode ?? 'inkscape_90';
  const pxPerMm = DPI_PX_PER_MM[dpiMode];
  const strokeColor = options.strokeColor ?? '#000000';
  const strokeWidthMm = options.strokeWidthMm ?? 0.2;
  const precision = options.precision ?? 4;

  const widthMmStr = formatNumber(compiled.boardWidthMm, 3);
  const heightMmStr = formatNumber(compiled.boardHeightMm, 3);
  const viewBoxWidthStr = formatNumber(compiled.boardWidthMm * pxPerMm, 4);
  const viewBoxHeightStr = formatNumber(compiled.boardHeightMm * pxPerMm, 4);
  const strokeWidthStr = `${formatNumber(strokeWidthMm, 3)}mm`;

  const scope = createHeadlessPaperScope();
  scope.settings.precision = precision;

  try {
    const origin = new scope.Point(0, 0);
    const pathElements: string[] = [];

    const targetSheetIndex = options.sheetIndex ?? 0;

    for (const entry of compiled.paths) {
      if (entry.sheetIndex !== targetSheetIndex) {
        continue;
      }
      if (!entry.pathDataMm || entry.pathDataMm.trim().length === 0) {
        continue;
      }
      const item = new scope.CompoundPath(entry.pathDataMm);
      item.scale(pxPerMm, origin);
      const scaledPathData = item.pathData;
      if (scaledPathData && scaledPathData.length > 0) {
        pathElements.push(
          `  <path d="${scaledPathData}" fill="none" stroke="${strokeColor}" stroke-width="${strokeWidthStr}" />`
        );
      }
    }

    const lines = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      `<svg xmlns="http://www.w3.org/2000/svg" width="${widthMmStr}mm" height="${heightMmStr}mm" viewBox="0 0 ${viewBoxWidthStr} ${viewBoxHeightStr}">`,
      ...pathElements,
      '</svg>',
      '',
    ];

    return lines.join('\n');
  } finally {
    scope.project.clear();
  }
}

export function exportBoardToSvg(
  design: BoardDesignSpec,
  registry: FontRegistry,
  options: SvgExportOptions = {}
): string {
  const applyAutoAlignOrigin = options.applyAutoAlignOrigin ?? design.autoAlignOrigin;
  const compiled = compileBoardGeometry(design, registry, {
    applyAutoAlignOrigin,
    applyNesting: options.applyNesting,
  });

  return exportCompiledBoardToSvg(compiled, {
    ...options,
    dpiMode: options.dpiMode ?? design.dpiMode,
  });
}
