import type paper from 'paper';
import type { FontRegistry } from './fontLoader.js';
import { buildTextLineItems, serializeLineEntry } from './lineBuilder.js';
import { DEFAULT_NESTING_CONFIG, makeNestingPieceKey, packPiecesForCutting } from './nestingPacker.js';
import { createHeadlessPaperScope } from './paperScope.js';
import type {
  BoardDesignSpec,
  BoundingBoxMm,
  CompileBoardOptions,
  CompiledBoardResult,
  CompiledPathEntry,
  NestingConfig,
  NestingStats,
  TextLineSpec,
} from './types.js';

interface CachedSerializedLineEntry {
  wordIndex: number;
  pathData: string;
  averageTangentDeg: number;
}

const MAX_LINE_CACHE_ENTRIES = 120;
const lineCacheByRegistry = new WeakMap<FontRegistry, Map<string, CachedSerializedLineEntry[]>>();

function getRegistryLineCache(registry: FontRegistry): Map<string, CachedSerializedLineEntry[]> {
  let cache = lineCacheByRegistry.get(registry);
  if (!cache) {
    cache = new Map();
    lineCacheByRegistry.set(registry, cache);
  }
  return cache;
}

function buildLineCacheKey(line: TextLineSpec, boardWidthMm: number): string {
  return JSON.stringify([
    boardWidthMm,
    line.text,
    line.fontId,
    line.letterHeightCm,
    line.heightMetric ?? 'capHeight',
    line.targetWidthCm ?? null,
    line.letterSpacingMm,
    line.arcAngleDeg,
    line.joinMode,
    line.joinMode === 'bridge' ? line.bridge : null,
    line.outlineOffsetMm ?? 0,
    line.xMm,
    line.yMm,
    line.alignCenter,
  ]);
}

export function compileBoardGeometry(
  design: BoardDesignSpec,
  registry: FontRegistry,
  options: CompileBoardOptions = {}
): CompiledBoardResult {
  const boardWidthMm = Math.max(10, design.widthCm * 10);
  const boardHeightMm = Math.max(10, design.heightCm * 10);
  const shouldAutoAlign = options.applyAutoAlignOrigin ?? design.autoAlignOrigin;
  const marginMm = Math.max(0, design.originMarginMm ?? 10);

  const nestingConfig: NestingConfig = {
    ...DEFAULT_NESTING_CONFIG,
    ...(design.nesting ?? { enabled: false }),
  };
  const shouldNest = options.applyNesting ?? Boolean(design.nesting?.enabled);

  const scope = createHeadlessPaperScope();

  try {
    const rawItems: Array<{
      pieceKey?: string;
      lineId: string;
      wordIndex: number;
      item: paper.PathItem;
      averageTangentDeg: number;
      rotated90: boolean;
      sheetIndex: number;
    }> = [];

    const lineCache = getRegistryLineCache(registry);
    const partCounters = new Map<string, number>();
    const nextPieceKey = (lineId: string, wordIndex: number): string => {
      const counterKey = `${lineId}:${wordIndex}`;
      const idx = partCounters.get(counterKey) ?? 0;
      partCounters.set(counterKey, idx + 1);
      return makeNestingPieceKey(lineId, wordIndex, idx);
    };

    for (const line of design.lines) {
      const cacheKey = buildLineCacheKey(line, boardWidthMm);
      const cachedEntries = lineCache.get(cacheKey);
      if (cachedEntries) {
        // Refresh LRU order
        lineCache.delete(cacheKey);
        lineCache.set(cacheKey, cachedEntries);
        for (const cached of cachedEntries) {
          rawItems.push({
            pieceKey: nextPieceKey(line.id, cached.wordIndex),
            lineId: line.id,
            wordIndex: cached.wordIndex,
            item: new scope.CompoundPath(cached.pathData),
            averageTangentDeg: cached.averageTangentDeg,
            rotated90: false,
            sheetIndex: 0,
          });
        }
        continue;
      }

      const built = buildTextLineItems(scope, line, registry, boardWidthMm);
      const serializedForCache: CachedSerializedLineEntry[] = [];
      for (const entry of built.entries) {
        serializedForCache.push({
          wordIndex: entry.wordIndex,
          pathData: entry.item.pathData,
          averageTangentDeg: entry.averageTangentDeg,
        });
        rawItems.push({
          pieceKey: nextPieceKey(built.lineId, entry.wordIndex),
          lineId: built.lineId,
          wordIndex: entry.wordIndex,
          item: entry.item,
          averageTangentDeg: entry.averageTangentDeg,
          rotated90: false,
          sheetIndex: 0,
        });
      }

      if (lineCache.size >= MAX_LINE_CACHE_ENTRIES) {
        const oldestKey = lineCache.keys().next().value;
        if (oldestKey !== undefined) {
          lineCache.delete(oldestKey);
        }
      }
      lineCache.set(cacheKey, serializedForCache);
    }

    let finalItems = rawItems;
    let nestingStats: NestingStats | null = null;
    let appliedDx = 0;
    let appliedDy = 0;

    if (shouldNest && rawItems.length > 0) {
      const packedResult = packPiecesForCutting(scope, rawItems, {
        boardWidthMm,
        boardHeightMm,
        marginMm,
        config: {
          ...nestingConfig,
          enabled: true,
        },
      });
      finalItems = packedResult.packed;
      nestingStats = packedResult.stats;
    }

    let overallBounds: paper.Rectangle | null = null;
    for (const entry of finalItems) {
      if (shouldNest && entry.sheetIndex !== 0) continue;
      overallBounds = overallBounds ? overallBounds.unite(entry.item.bounds) : entry.item.bounds;
    }

    if (!shouldNest && shouldAutoAlign && overallBounds) {
      appliedDx = marginMm - overallBounds.left;
      appliedDy = marginMm - overallBounds.top;
      const offsetPoint = new scope.Point(appliedDx, appliedDy);

      overallBounds = null;
      for (const entry of finalItems) {
        entry.item.translate(offsetPoint);
        overallBounds = overallBounds ? overallBounds.unite(entry.item.bounds) : entry.item.bounds;
      }
    }

    const compiledPaths: CompiledPathEntry[] = finalItems.map((entry) =>
      serializeLineEntry(
        entry.lineId,
        entry.wordIndex,
        entry.item,
        entry.rotated90,
        entry.sheetIndex,
        entry.pieceKey
      )
    );

    const sheetCount = nestingStats ? nestingStats.sheetCount : 1;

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
      sheetCount,
      contentBoundsMm,
      autoAligned: Boolean((shouldNest || shouldAutoAlign) && overallBounds),
      nested: Boolean(shouldNest && rawItems.length > 0),
      nestingStats,
      appliedOffsetMm: { dx: appliedDx, dy: appliedDy },
      paths: compiledPaths,
    };
  } finally {
    scope.project.clear();
  }
}
