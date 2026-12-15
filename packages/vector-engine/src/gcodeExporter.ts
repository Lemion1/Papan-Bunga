import type paper from 'paper';
import { compileBoardGeometry } from './boardCompiler.js';
import type { FontRegistry } from './fontLoader.js';
import { createHeadlessPaperScope } from './paperScope.js';
import type { BoardDesignSpec, GCodeExporter, GCodeExporterConfig } from './types.js';

export const DEFAULT_GCODE_CONFIG: GCodeExporterConfig = {
  header: ['G21', 'G90', 'G17'],
  footer: ['M5', 'M30'],
  feedRate: 1200,
  plungeRate: 400,
  zSafe: 5,
  zCut: -22,
  flattenToleranceMm: 0.2,
  mode: 'router',
  flipY: true,
  boardHeightMm: 1000,
};

function fmtCoord(val: number): string {
  return val.toFixed(3);
}

export class BasicTapGCodeExporter implements GCodeExporter {
  exportFromSvgPaths(
    svgPathDataListMm: string[],
    partialConfig: Partial<GCodeExporterConfig> = {}
  ): string {
    const config: GCodeExporterConfig = {
      ...DEFAULT_GCODE_CONFIG,
      ...partialConfig,
    };

    const tolerance = Math.max(0.02, config.flattenToleranceMm || 0.2);
    const feedRate = Math.max(10, Math.round(config.feedRate));
    const plungeRate = Math.max(10, Math.round(config.plungeRate ?? Math.min(config.feedRate, 400)));
    const shouldFlipY = Boolean(config.flipY && config.boardHeightMm && config.boardHeightMm > 0);
    const boardHeightMm = config.boardHeightMm ?? 1000;

    const mapY = (yMm: number): number => (shouldFlipY ? boardHeightMm - yMm : yMm);

    const lines: string[] = [...config.header];
    if (config.mode === 'router') {
      lines.push(`G0 Z${fmtCoord(config.zSafe)}`);
    }

    const scope = createHeadlessPaperScope();

    try {
      for (const pathDataMm of svgPathDataListMm) {
        if (!pathDataMm || pathDataMm.trim().length === 0) {
          continue;
        }

        const compound = new scope.CompoundPath(pathDataMm);
        const rawContours = compound.children
          ? ([...compound.children] as paper.Path[])
          : ([compound] as unknown as paper.Path[]);

        const validContours = rawContours
          .filter((c) => c.segments && c.segments.length >= 2 && c.length > 0.05)
          .map((c) => c.clone({ insert: false }));

        // Potong lubang dalam (luas lebih kecil) lebih dulu sebelum kontur luar agar huruf tidak bergeser.
        validContours.sort((a, b) => Math.abs(a.area) - Math.abs(b.area));

        for (const contour of validContours) {
          contour.flatten(tolerance);
          const segments = contour.segments;
          if (segments.length < 2) {
            continue;
          }

          const startPt = segments[0]!.point;
          const startX = fmtCoord(startPt.x);
          const startY = fmtCoord(mapY(startPt.y));

          if (config.mode === 'router') {
            lines.push(`G0 Z${fmtCoord(config.zSafe)}`);
            lines.push(`G0 X${startX} Y${startY}`);
            lines.push(`G1 Z${fmtCoord(config.zCut)} F${plungeRate}`);
          } else {
            lines.push(`G0 X${startX} Y${startY}`);
          }

          for (let i = 1; i < segments.length; i++) {
            const pt = segments[i]!.point;
            const xStr = fmtCoord(pt.x);
            const yStr = fmtCoord(mapY(pt.y));
            if (i === 1) {
              lines.push(`G1 X${xStr} Y${yStr} F${feedRate}`);
            } else {
              lines.push(`G1 X${xStr} Y${yStr}`);
            }
          }

          if (contour.closed) {
            lines.push(`G1 X${startX} Y${startY}`);
          }

          if (config.mode === 'router') {
            lines.push(`G0 Z${fmtCoord(config.zSafe)}`);
          }
        }
      }

      if (config.mode === 'router') {
        lines.push(`G0 Z${fmtCoord(config.zSafe)}`);
      }
      lines.push('G0 X0.000 Y0.000');
      lines.push(...config.footer);

      return `${lines.join('\n')}\n`;
    } finally {
      scope.project.clear();
    }
  }
}

export function exportBoardToGCode(
  design: BoardDesignSpec,
  registry: FontRegistry,
  partialConfig: Partial<GCodeExporterConfig> = {}
): string {
  const compiled = compileBoardGeometry(design, registry);
  const exporter = new BasicTapGCodeExporter();
  return exporter.exportFromSvgPaths(
    compiled.paths.map((p) => p.pathDataMm),
    {
      boardHeightMm: compiled.boardHeightMm,
      ...partialConfig,
    }
  );
}
