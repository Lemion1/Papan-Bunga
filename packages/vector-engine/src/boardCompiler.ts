import type paper from 'paper';
import type { FontRegistry } from './fontLoader.js';
import { buildTextLineItems, serializeLineEntry } from './lineBuilder.js';
import { createHeadlessPaperScope } from './paperScope.js';
import type {
  BoardDesignSpec,
  BoundingBoxMm,
  CompileBoardOptions,
  CompiledBoardResult,
  CompiledPathEntry,
} from './types.js';

export function compileBoardGeometry(
  design: BoardDesignSpec,
  registry: FontRegistry,
  options: CompileBoardOptions = {}
): CompiledBoardResult {
  const boardWidthMm = Math.max(10, design.widthCm * 10);
  const boardHeightMm = Math.max(10, design.heightCm * 10);
  const shouldAutoAlign = options.applyAutoAlignOrigin ?? design.autoAlignOrigin;
  const marginMm = Math.max(0, design.originMarginMm ?? 10);

  const scope = createHeadlessPaperScope();

  try {
    const rawItems: Array<{
      lineId: string;
      wordIndex: number;
      item: paper.PathItem;
    }> = [];

    for (const line of design.lines) {
      const built = buildTextLineItems(scope, line, registry, boardWidthMm);
      for (const entry of built.entries) {
        rawItems.push({
          lineId: built.lineId,
          wordIndex: entry.wordIndex,
          item: entry.item,
        });
      }
    }

    let overallBounds: paper.Rectangle | null = null;
    for (const entry of rawItems) {
      overallBounds = overallBounds ? overallBounds.unite(entry.item.bounds) : entry.item.bounds;
    }

    let appliedDx = 0;
    let appliedDy = 0;

    if (shouldAutoAlign && overallBounds) {
      appliedDx = marginMm - overallBounds.left;
      appliedDy = marginMm - overallBounds.top;
      const offsetPoint = new scope.Point(appliedDx, appliedDy);

      overallBounds = null;
      for (const entry of rawItems) {
        entry.item.translate(offsetPoint);
        overallBounds = overallBounds ? overallBounds.unite(entry.item.bounds) : entry.item.bounds;
      }
    }

    const compiledPaths: CompiledPathEntry[] = rawItems.map((entry) =>
      serializeLineEntry(entry.lineId, entry.wordIndex, entry.item)
    );

    const contentBoundsMm: BoundingBoxMm | null = overallBounds
      ? {
          x: overallBounds.x,
          y: overallBounds.y,
          width: overallBounds.width,
          height: overallBounds.height,
        }
      : null;

    return {
      boardWidthMm,
      boardHeightMm,
      contentBoundsMm,
      autoAligned: Boolean(shouldAutoAlign && overallBounds),
      appliedOffsetMm: { dx: appliedDx, dy: appliedDy },
      paths: compiledPaths,
    };
  } finally {
    scope.project.clear();
  }
}
