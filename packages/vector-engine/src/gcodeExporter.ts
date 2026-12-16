import type paper from 'paper';
import { compileBoardGeometry } from './boardCompiler.js';
import type { FontRegistry } from './fontLoader.js';
import { planHotwireContinuousPath } from './hotwirePathPlanner.js';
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
  boardHeightMm: 500,
  hotwirePower: 300,
  returnToOrigin: true,
  useLineNumbers: true,
};

function fmtCoord(val: number): string {
  return val.toFixed(3);
}

function fmtHotwireXY(x: number, y: number): string {
  const xStr = `X${x.toFixed(2)}`.padEnd(8, ' ');
  const yStr = `Y${y.toFixed(2)}`;
  return `G1 ${xStr} ${yStr}`;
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
    const boardHeightMm = config.boardHeightMm ?? 500;

    if (config.mode === 'hotwire') {
      return this.exportHotwireTap(svgPathDataListMm, partialConfig, config, {
        tolerance,
        feedRate,
        shouldFlipY,
        boardHeightMm,
      });
    }

    const routerHeader =
      partialConfig.header !== undefined ? partialConfig.header : ['G21', 'G90', 'G17'];
    const routerFooter =
      partialConfig.footer !== undefined ? partialConfig.footer : ['M5', 'M30'];

    const mapY = (yMm: number): number => (shouldFlipY ? boardHeightMm - yMm : yMm);

    const lines: string[] = [...routerHeader];
    lines.push(`G0 Z${fmtCoord(config.zSafe)}`);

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

          lines.push(`G0 Z${fmtCoord(config.zSafe)}`);
          lines.push(`G0 X${startX} Y${startY}`);
          lines.push(`G1 Z${fmtCoord(config.zCut)} F${plungeRate}`);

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

          lines.push(`G0 Z${fmtCoord(config.zSafe)}`);
        }
      }

      lines.push(`G0 Z${fmtCoord(config.zSafe)}`);
      lines.push('G0 X0.000 Y0.000');
      lines.push(...routerFooter);

      return `${lines.join('\n')}\n`;
    } finally {
      scope.project.clear();
    }
  }

  private exportHotwireTap(
    svgPathDataListMm: string[],
    partialConfig: Partial<GCodeExporterConfig>,
    config: GCodeExporterConfig,
    opts: {
      tolerance: number;
      feedRate: number;
      shouldFlipY: boolean;
      boardHeightMm: number;
    }
  ): string {
    const scope = createHeadlessPaperScope();

    try {
      const returnToOrigin = config.returnToOrigin ?? true;
      const useLineNumbers = config.useLineNumbers ?? true;
      const hotwirePower = Math.max(0, Math.round(config.hotwirePower ?? 300));

      const plannedPoints = planHotwireContinuousPath(scope, svgPathDataListMm, {
        toleranceMm: opts.tolerance,
        flipY: opts.shouldFlipY,
        boardHeightMm: opts.boardHeightMm,
        returnToOrigin,
      });

      const bodyLines: string[] = [];
      let lineNumber = 0;
      const pushNumbered = (cmd: string) => {
        if (useLineNumbers) {
          bodyLines.push(`N${String(lineNumber).padStart(5, '0')} ${cmd}`);
          lineNumber += 10;
        } else {
          bodyLines.push(cmd);
        }
      };

      const hotwireFeedRate =
        partialConfig.feedRate !== undefined ? opts.feedRate : 500;

      if (partialConfig.header !== undefined) {
        const hasFeed = partialConfig.header.some((l) => /\bF\d+/i.test(l));
        if (!hasFeed) {
          pushNumbered(`F${hotwireFeedRate}`);
        }
        for (const hLine of partialConfig.header) {
          const trimmed = hLine.trim();
          if (trimmed.length > 0) {
            pushNumbered(trimmed);
          }
        }
      } else {
        pushNumbered(`F${hotwireFeedRate}`);
        if (hotwirePower > 0) {
          pushNumbered(`M3 S${hotwirePower}`);
        }
      }

      bodyLines.push('');

      for (const pt of plannedPoints) {
        pushNumbered(fmtHotwireXY(pt.x, pt.y));
      }

      if (partialConfig.footer !== undefined) {
        for (const fLine of partialConfig.footer) {
          const trimmed = fLine.trim();
          if (trimmed.length === 0) continue;
          if (trimmed.startsWith('(')) {
            bodyLines.push(trimmed);
          } else {
            pushNumbered(trimmed);
          }
        }
      } else {
        bodyLines.push('(EOF)');
      }

      const safeTitle = (config.jobTitle ?? 'styro-board.tap').replace(/[()]/g, '');
      const headerComment = `('${safeTitle}'. ${bodyLines.length} lines of G-Code created by Styro Board Studio.)`;

      return `${[headerComment, '', ...bodyLines].join('\n')}\n`;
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
