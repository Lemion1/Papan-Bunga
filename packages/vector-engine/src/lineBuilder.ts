import type opentype from 'opentype.js';
import type paper from 'paper';
import {
  resolveFontSizeMm,
  type FontRegistry,
  type LoadedWorkshopFont,
} from './fontLoader.js';
import { countContoursAndHoles, normalizeGlyphSvgPath } from './glyphNormalizer.js';
import { offsetPathItemOutward } from './pathOffset.js';
import type { HeadlessPaperScope } from './paperScope.js';
import type { BoundingBoxMm, BridgeConfig, CompiledPathEntry, TextLineSpec } from './types.js';

const IS_ALPHANUMERIC_CHAR = /[\p{L}\p{N}]/u;
const DESCENDER_LETTERS = new Set(['g', 'j', 'p', 'q', 'y', 'J', 'Q']);

interface PlacedGlyphRecord {
  char: string;
  item: paper.PathItem;
  wordIndex: number;
  advanceStepMm: number;
  centerX: number;
  arcAnchor: paper.Point;
  tangentAngleDeg: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function toBoundingBoxMm(rect: paper.Rectangle): BoundingBoxMm {
  return {
    x: rect.x,
    y: rect.y,
    width: rect.width,
    height: rect.height,
  };
}

function getNormalizedGlyphItem(
  scope: HeadlessPaperScope,
  registry: FontRegistry,
  loadedFont: LoadedWorkshopFont,
  glyph: opentype.Glyph,
  fontSizeMm: number
): paper.PathItem | null {
  const cacheKey = `${loadedFont.id}:${glyph.index}:${fontSizeMm.toFixed(4)}`;
  const cachedPathData = registry.getCachedGlyphPathData(cacheKey);

  if (cachedPathData !== undefined) {
    if (cachedPathData.length === 0) {
      return null;
    }
    return new scope.CompoundPath(cachedPathData);
  }

  const rawOtpPath = glyph.getPath(0, 0, fontSizeMm);
  const rawSvgPathData = rawOtpPath.toPathData(5);
  const normalized = normalizeGlyphSvgPath(scope, rawSvgPathData);

  if (!normalized) {
    registry.setCachedGlyphPathData(cacheKey, '');
    return null;
  }

  registry.setCachedGlyphPathData(cacheKey, normalized.pathData);
  return normalized;
}

function resolveBridgeRatio(bridge: BridgeConfig): number {
  if (bridge.positionMode === 'bottom') {
    return 0.08;
  }
  if (bridge.positionMode === 'middle') {
    return 0.5;
  }
  return clamp(bridge.verticalRatioPercent, 0, 100) / 100;
}

interface ScanBandHits {
  minRightHitOnLeft: number;
  maxLeftHitOnRight: number;
}

function measureBandIntersections(
  scope: HeadlessPaperScope,
  leftItem: paper.PathItem,
  rightItem: paper.PathItem,
  yCenter: number,
  thicknessMm: number
): ScanBandHits | null {
  const minX = Math.min(leftItem.bounds.left, rightItem.bounds.left) - 10;
  const maxX = Math.max(leftItem.bounds.right, rightItem.bounds.right) + 10;
  const sampleOffsets = [-0.42, -0.21, 0, 0.21, 0.42];

  const leftRightmostHits: number[] = [];
  const rightLeftmostHits: number[] = [];

  for (const offset of sampleOffsets) {
    const y = yCenter + offset * thicknessMm;
    const ray = new scope.Path.Line({
      from: [minX, y],
      to: [maxX, y],
      insert: false,
    });

    const leftHits = leftItem.getIntersections(ray);
    if (leftHits.length > 0) {
      let rightmost = -Infinity;
      for (const hit of leftHits) {
        if (hit.point.x > rightmost) {
          rightmost = hit.point.x;
        }
      }
      if (Number.isFinite(rightmost)) {
        leftRightmostHits.push(rightmost);
      }
    }

    const rightHits = rightItem.getIntersections(ray);
    if (rightHits.length > 0) {
      let leftmost = Infinity;
      for (const hit of rightHits) {
        if (hit.point.x < leftmost) {
          leftmost = hit.point.x;
        }
      }
      if (Number.isFinite(leftmost)) {
        rightLeftmostHits.push(leftmost);
      }
    }
  }

  // Minimal 3 dari 5 garis pindai harus mengenai batang kedua huruf agar bridge menyatu kokoh.
  if (leftRightmostHits.length < 3 || rightLeftmostHits.length < 3) {
    return null;
  }

  return {
    minRightHitOnLeft: Math.min(...leftRightmostHits),
    maxLeftHitOnRight: Math.max(...rightLeftmostHits),
  };
}

interface BridgeSampleCandidate {
  candidateY: number;
  ratioFromBottom: number;
  gapMm: number;
  hits: ScanBandHits;
}

interface PairBridgeAnalysis {
  leftLocal: paper.PathItem;
  rightLocal: paper.PathItem;
  pivot: paper.Point;
  midAngleDeg: number;
  effThickness: number;
  overlapMm: number;
  sharedTop: number;
  sharedBottom: number;
  sharedHeight: number;
  yMinCenter: number;
  yMaxCenter: number;
  spanY: number;
  nearOptimalSamples: BridgeSampleCandidate[];
  fallbackY: number;
  fallbackHits: ScanBandHits | null;
}

function analyzePairBridgeCandidates(
  scope: HeadlessPaperScope,
  leftRecord: PlacedGlyphRecord,
  rightRecord: PlacedGlyphRecord,
  bridgeConfig: BridgeConfig
): PairBridgeAnalysis | null {
  const pivot = leftRecord.arcAnchor.add(rightRecord.arcAnchor).multiply(0.5);
  const midAngleDeg = (leftRecord.tangentAngleDeg + rightRecord.tangentAngleDeg) * 0.5;

  const leftLocal = leftRecord.item.clone({ insert: false });
  const rightLocal = rightRecord.item.clone({ insert: false });

  if (Math.abs(midAngleDeg) > 1e-4) {
    leftLocal.rotate(-midAngleDeg, pivot);
    rightLocal.rotate(-midAngleDeg, pivot);
  }

  const sharedTop = Math.max(leftLocal.bounds.top, rightLocal.bounds.top);
  const sharedBottom = Math.min(leftLocal.bounds.bottom, rightLocal.bounds.bottom);
  const sharedHeight = sharedBottom - sharedTop;

  if (sharedHeight <= 0.6) {
    return null;
  }

  const requestedThickness = Math.max(0.8, bridgeConfig.thicknessMm || 4);
  const effThickness = Math.min(requestedThickness, sharedHeight * 0.85);
  const overlapMm = Math.max(0.2, bridgeConfig.overlapMm ?? 1.0);

  const yMinCenter = sharedTop + effThickness * 0.5;
  const yMaxCenter = sharedBottom - effThickness * 0.5;
  const spanY = Math.max(0, yMaxCenter - yMinCenter);

  const scanRange = (lowY: number, highY: number, steps: number): BridgeSampleCandidate[] => {
    const out: BridgeSampleCandidate[] = [];
    const rangeSpan = Math.max(0, highY - lowY);
    const totalSteps = rangeSpan < 0.2 ? 0 : steps;
    for (let step = 0; step <= totalSteps; step++) {
      const candidateY = totalSteps === 0 ? (lowY + highY) * 0.5 : lowY + (step / totalSteps) * rangeSpan;
      const hits = measureBandIntersections(scope, leftLocal, rightLocal, candidateY, effThickness);
      if (!hits) continue;
      out.push({
        candidateY,
        ratioFromBottom: clamp((sharedBottom - candidateY) / Math.max(0.1, sharedHeight), 0, 1),
        gapMm: Math.max(0, hits.maxLeftHitOnRight - hits.minRightHitOnLeft),
        hits,
      });
    }
    return out;
  };

  let nearOptimalSamples: BridgeSampleCandidate[] = [];
  let fallbackY = yMaxCenter - 0.25 * spanY;
  let fallbackHits: ScanBandHits | null = null;

  if (bridgeConfig.positionMode === 'auto') {
    // Sisakan jarak aman dari tepi bawah mutlak agar bridge tidak menempel mentok di dasar huruf.
    const bottomClearanceMm = Math.min(Math.max(effThickness * 1.2, sharedHeight * 0.16), sharedHeight * 0.35);
    const topClearanceMm = Math.min(sharedHeight * 0.08, effThickness * 1.0);
    const safeYMinCenter = Math.min(yMaxCenter, sharedTop + topClearanceMm + effThickness * 0.5);
    const safeYMaxCenter = Math.max(safeYMinCenter, sharedBottom - bottomClearanceMm - effThickness * 0.5);

    let samples = scanRange(safeYMinCenter, safeYMaxCenter, 20);
    if (samples.length === 0) {
      samples = scanRange(yMinCenter, yMaxCenter, 20);
    }

    if (samples.length > 0) {
      const minGapMm = Math.min(...samples.map((s) => s.gapMm));
      nearOptimalSamples = samples.filter((s) => s.gapMm <= minGapMm + 1.0);
    }
  }

  if (nearOptimalSamples.length === 0) {
    const fallbackRatio = bridgeConfig.positionMode === 'auto' ? 0.25 : resolveBridgeRatio(bridgeConfig);
    const preferredY = yMaxCenter - fallbackRatio * spanY;
    const candidateShifts =
      bridgeConfig.positionMode === 'auto'
        ? [0, -0.15, 0.15, -0.3, 0.3, -0.45]
        : [0, 0.12, -0.12, 0.25, 0.4, 0.55, 0.7, -0.25];
    fallbackY = clamp(preferredY, yMinCenter, yMaxCenter);

    for (const shift of candidateShifts) {
      const candidateY = clamp(preferredY + shift * spanY, yMinCenter, yMaxCenter);
      const hits = measureBandIntersections(scope, leftLocal, rightLocal, candidateY, effThickness);
      if (hits) {
        fallbackY = candidateY;
        fallbackHits = hits;
        break;
      }
    }
  }

  return {
    leftLocal,
    rightLocal,
    pivot,
    midAngleDeg,
    effThickness,
    overlapMm,
    sharedTop,
    sharedBottom,
    sharedHeight,
    yMinCenter,
    yMaxCenter,
    spanY,
    nearOptimalSamples,
    fallbackY,
    fallbackHits,
  };
}

function chooseWordLevelBridgeRatio(analyses: Array<PairBridgeAnalysis | null>): number {
  const validGroups = analyses.filter(
    (a): a is PairBridgeAnalysis => Boolean(a && a.nearOptimalSamples.length > 0)
  );
  if (validGroups.length === 0) {
    return 0.38;
  }

  const candidateRatios: number[] = [];
  for (let pct = 20; pct <= 85; pct += 5) {
    candidateRatios.push(pct / 100);
  }
  for (const group of validGroups) {
    for (const sample of group.nearOptimalSamples) {
      candidateRatios.push(sample.ratioFromBottom);
    }
  }

  let bestRatio = 0.38;
  let bestScore = Infinity;

  for (const r of candidateRatios) {
    let deviationSum = 0;
    for (const group of validGroups) {
      let minDist = Infinity;
      for (const sample of group.nearOptimalSamples) {
        const d = Math.abs(sample.ratioFromBottom - r);
        if (d < minDist) {
          minDist = d;
        }
      }
      deviationSum += minDist;
    }

    // Prioritas 1: tetap di celah terdekat (nearOptimalSamples),
    // Prioritas 2: samakan ketinggian antar pasangan,
    // Tie-breaker: sedikit di bawah tengah (0.38) agar rapi & jauh dari bawah mentok.
    const score = deviationSum + 0.12 * Math.abs(r - 0.38);
    if (score < bestScore) {
      bestScore = score;
      bestRatio = r;
    }
  }

  return bestRatio;
}

function buildBridgeRectFromAnalysis(
  scope: HeadlessPaperScope,
  analysis: PairBridgeAnalysis,
  bridgeConfig: BridgeConfig,
  targetWordRatio?: number
): paper.PathItem | null {
  let chosenY = analysis.fallbackY;
  let chosenHits = analysis.fallbackHits;

  if (bridgeConfig.positionMode === 'auto' && analysis.nearOptimalSamples.length > 0) {
    const goalRatio = targetWordRatio ?? 0.38;
    let bestSample = analysis.nearOptimalSamples[0]!;
    let bestDist = Math.abs(bestSample.ratioFromBottom - goalRatio);

    for (let i = 1; i < analysis.nearOptimalSamples.length; i++) {
      const cand = analysis.nearOptimalSamples[i]!;
      const dist = Math.abs(cand.ratioFromBottom - goalRatio);
      if (
        dist < bestDist - 0.015 ||
        (Math.abs(dist - bestDist) <= 0.015 &&
          (cand.gapMm < bestSample.gapMm - 0.2 ||
            (Math.abs(cand.gapMm - bestSample.gapMm) <= 0.2 && cand.candidateY < bestSample.candidateY)))
      ) {
        bestSample = cand;
        bestDist = dist;
      }
    }

    chosenY = bestSample.candidateY;
    chosenHits = bestSample.hits;
  }

  const rawStartX = chosenHits
    ? chosenHits.minRightHitOnLeft - analysis.overlapMm
    : analysis.leftLocal.bounds.right - analysis.overlapMm;
  const rawEndX = chosenHits
    ? chosenHits.maxLeftHitOnRight + analysis.overlapMm
    : analysis.rightLocal.bounds.left + analysis.overlapMm;

  let desiredStartX = rawStartX;
  let desiredEndX = rawEndX;
  const requestedLen =
    typeof bridgeConfig.lengthMm === 'number' && Number.isFinite(bridgeConfig.lengthMm)
      ? bridgeConfig.lengthMm
      : 0;

  if (requestedLen > 0) {
    const currentSpan = rawEndX - rawStartX;
    const targetSpan = Math.max(currentSpan, requestedLen + analysis.overlapMm * 2);
    const midX = (rawStartX + rawEndX) * 0.5;
    desiredStartX = midX - targetSpan * 0.5;
    desiredEndX = midX + targetSpan * 0.5;
  }

  const xStart = Math.max(analysis.leftLocal.bounds.left + 0.15, desiredStartX);
  const xEnd = Math.min(analysis.rightLocal.bounds.right - 0.15, desiredEndX);

  if (xEnd - xStart <= 0.1) {
    return null;
  }

  const bridgeRect = new scope.Path.Rectangle({
    from: [xStart, chosenY - analysis.effThickness * 0.5],
    to: [xEnd, chosenY + analysis.effThickness * 0.5],
    insert: false,
  });

  if (Math.abs(analysis.midAngleDeg) > 1e-4) {
    bridgeRect.rotate(analysis.midAngleDeg, analysis.pivot);
  }

  return bridgeRect;
}

function uniteItemsBalanced(items: paper.PathItem[]): paper.PathItem {
  if (items.length === 1) {
    return items[0]!;
  }
  let current = items;
  while (current.length > 1) {
    const next: paper.PathItem[] = [];
    for (let i = 0; i < current.length; i += 2) {
      if (i + 1 < current.length) {
        next.push(current[i]!.unite(current[i + 1]!, { insert: false }));
      } else {
        next.push(current[i]!);
      }
    }
    current = next;
  }
  return current[0]!;
}

interface DetachedPairSample {
  pD: paper.Point;
  pA: paper.Point;
  dist: number;
}

function samplePathPairDistances(
  detached: paper.Path,
  anchor: paper.Path,
  sampleCount = 32
): { minDist: number; samples: DetachedPairSample[] } {
  const len = detached.length;
  if (len <= 1e-4) {
    const pt = detached.bounds.center;
    const pA = anchor.getNearestPoint(pt);
    const dist = pt.getDistance(pA);
    return { minDist: dist, samples: [{ pD: pt, pA, dist }] };
  }

  const samples: DetachedPairSample[] = [];
  let minDist = Infinity;
  for (let k = 0; k < sampleCount; k++) {
    const pD = detached.getPointAt((k / sampleCount) * len);
    if (!pD) {
      continue;
    }
    const pA = anchor.getNearestPoint(pD);
    const dist = pD.getDistance(pA);
    samples.push({ pD, pA, dist });
    if (dist < minDist) {
      minDist = dist;
    }
  }

  return { minDist, samples };
}

function bridgeDetachedLetterParts(
  scope: HeadlessPaperScope,
  glyphItem: paper.PathItem,
  bridgeConfig: BridgeConfig
): paper.PathItem {
  if (glyphItem.className !== 'CompoundPath') {
    return glyphItem;
  }

  const children = ((glyphItem as paper.CompoundPath).children ?? []) as paper.Path[];
  const validChildren = children.filter((c) => Math.abs(c.area) > 1e-4);
  let outerPaths = validChildren.filter((c) => c.area > 0);
  if (outerPaths.length === 0 && validChildren.length > 0) {
    outerPaths = validChildren;
  }
  if (outerPaths.length < 2) {
    return glyphItem;
  }

  const sortedOuters = [...outerPaths].sort((a, b) => Math.abs(b.area) - Math.abs(a.area));
  const connected: paper.Path[] = [sortedOuters[0]!];
  const remaining: paper.Path[] = sortedOuters.slice(1);
  const dotBridges: paper.PathItem[] = [];

  while (remaining.length > 0) {
    let bestRemIdx = 0;
    let bestAnchor = connected[0]!;
    let bestMinDist = Infinity;
    let bestSamples: DetachedPairSample[] = [];

    for (let r = 0; r < remaining.length; r++) {
      const candidate = remaining[r]!;
      for (const anchor of connected) {
        const measured = samplePathPairDistances(candidate, anchor, 32);
        if (measured.minDist < bestMinDist) {
          bestMinDist = measured.minDist;
          bestRemIdx = r;
          bestAnchor = anchor;
          bestSamples = measured.samples;
        }
      }
    }

    const detached = remaining.splice(bestRemIdx, 1)[0]!;
    const minPartWidth = Math.min(detached.bounds.width, bestAnchor.bounds.width);
    const minSafeWidth = Math.min(1.2, Math.max(0.6, minPartWidth * 0.35));
    const dotBridgeWidthMm = clamp(
      Math.min(bridgeConfig.thicknessMm * 0.5, minPartWidth * 0.4),
      minSafeWidth,
      3.0
    );

    const overlapLeft = Math.max(detached.bounds.left, bestAnchor.bounds.left);
    const overlapRight = Math.min(detached.bounds.right, bestAnchor.bounds.right);
    const overlapWidth = overlapRight - overlapLeft;
    const detachedAbove = detached.bounds.bottom <= bestAnchor.bounds.top + 0.2;
    const detachedBelow = bestAnchor.bounds.bottom <= detached.bounds.top + 0.2;

    let bridgeRect: paper.PathItem | null = null;

    if ((detachedAbove || detachedBelow) && overlapWidth >= 0.8) {
      const cx = (overlapLeft + overlapRight) * 0.5;
      const minY = Math.min(detached.bounds.top, bestAnchor.bounds.top) - 5;
      const maxY = Math.max(detached.bounds.bottom, bestAnchor.bounds.bottom) + 5;
      const ray = new scope.Path.Line({
        from: [cx, minY],
        to: [cx, maxY],
        insert: false,
      });

      const dHits = detached.getIntersections(ray);
      const aHits = bestAnchor.getIntersections(ray);

      if (dHits.length > 0 && aHits.length > 0) {
        const upperHits = detachedAbove ? dHits : aHits;
        const lowerHits = detachedAbove ? aHits : dHits;

        let yUpperMax = -Infinity;
        let yUpperMin = Infinity;
        for (const hit of upperHits) {
          if (hit.point.y > yUpperMax) yUpperMax = hit.point.y;
          if (hit.point.y < yUpperMin) yUpperMin = hit.point.y;
        }

        let yLowerMin = Infinity;
        let yLowerMax = -Infinity;
        for (const hit of lowerHits) {
          if (hit.point.y < yLowerMin) yLowerMin = hit.point.y;
          if (hit.point.y > yLowerMax) yLowerMax = hit.point.y;
        }

        const upperSpan = Math.max(0.4, yUpperMax - yUpperMin);
        const lowerSpan = Math.max(0.4, yLowerMax - yLowerMin);
        const penUpper = Math.min(Math.max(0.8, bridgeConfig.overlapMm), upperSpan * 0.45);
        const penLower = Math.min(Math.max(0.8, bridgeConfig.overlapMm), lowerSpan * 0.45);

        const yStart = yUpperMax - penUpper;
        const yEnd = yLowerMin + penLower;
        bridgeRect = new scope.Path.Rectangle({
          point: [cx - dotBridgeWidthMm * 0.5, yStart],
          size: [dotBridgeWidthMm, Math.max(0.5, yEnd - yStart)],
          insert: false,
        });
      }
    }

    if (!bridgeRect && bestSamples.length > 0) {
      const nearBest = bestSamples.filter((s) => s.dist <= bestMinDist + 0.35);
      const chosen = nearBest[Math.floor(nearBest.length / 2)] ?? bestSamples[0]!;
      const pStart = detached.getNearestPoint(chosen.pA);
      const pEnd = bestAnchor.getNearestPoint(pStart);
      const segLen = pStart.getDistance(pEnd);
      const minDim = Math.min(
        detached.bounds.width,
        detached.bounds.height,
        bestAnchor.bounds.width,
        bestAnchor.bounds.height
      );
      const pen = Math.min(Math.max(0.8, bridgeConfig.overlapMm), Math.max(0.3, minDim * 0.35));
      const totalLen = Math.max(0.8, segLen + pen * 2);
      const midX = (pStart.x + pEnd.x) * 0.5;
      const midY = (pStart.y + pEnd.y) * 0.5;

      const rect = new scope.Path.Rectangle({
        point: [midX - totalLen * 0.5, midY - dotBridgeWidthMm * 0.5],
        size: [totalLen, dotBridgeWidthMm],
        insert: false,
      });
      if (segLen > 1e-4) {
        const angleDeg = Math.atan2(pEnd.y - pStart.y, pEnd.x - pStart.x) * (180 / Math.PI);
        rect.rotate(angleDeg, new scope.Point(midX, midY));
      }
      bridgeRect = rect;
    }

    if (bridgeRect) {
      dotBridges.push(bridgeRect);
    }
    connected.push(detached);
  }

  if (dotBridges.length === 0) {
    return glyphItem;
  }

  return uniteItemsBalanced([glyphItem, ...dotBridges]);
}

export interface BuiltLineItems {
  lineId: string;
  entries: Array<{
    wordIndex: number;
    item: paper.PathItem;
    averageTangentDeg: number;
  }>;
}

export function buildTextLineItems(
  scope: HeadlessPaperScope,
  lineSpec: TextLineSpec,
  registry: FontRegistry,
  boardWidthMm: number
): BuiltLineItems {
  const trimmed = lineSpec.text.replace(/[\r\n]+/g, ' ').trim();
  if (trimmed.length === 0) {
    return { lineId: lineSpec.id, entries: [] };
  }

  const loadedFont = registry.get(lineSpec.fontId);
  if (!loadedFont) {
    throw new Error(`Font dengan ID "${lineSpec.fontId}" belum terdaftar di FontRegistry`);
  }

  const fontSizeMm = resolveFontSizeMm(
    loadedFont,
    lineSpec.letterHeightCm,
    lineSpec.heightMetric ?? 'capHeight'
  );
  const unitScale = fontSizeMm / loadedFont.unitsPerEm;

  const chars = Array.from(trimmed);
  const placedGlyphs: PlacedGlyphRecord[] = [];

  let cursorX = 0;
  let wordIndex = 0;
  let hasGlyphInCurrentWord = false;
  let prevGlyph: opentype.Glyph | null = null;

  for (const ch of chars) {
    if (/\s/.test(ch)) {
      // Spasi hanya memisahkan wordIndex (tanpa balok bridge antar kata),
      // namun jarak visual tetap rapat sejajar huruf (tidak menyisipkan celah spasi lebar).
      if (lineSpec.joinMode === 'weld' && lineSpec.letterSpacingMm < 0 && hasGlyphInCurrentWord) {
        cursorX += Math.max(2, Math.abs(lineSpec.letterSpacingMm) + 2);
      }
      prevGlyph = null;
      if (hasGlyphInCurrentWord) {
        wordIndex++;
        hasGlyphInCurrentWord = false;
      }
      continue;
    }

    const glyph = loadedFont.font.charToGlyph(ch);
    if (prevGlyph) {
      const kerningMm = loadedFont.font.getKerningValue(prevGlyph, glyph) * unitScale;
      cursorX += kerningMm;
    }

    const glyphItem = getNormalizedGlyphItem(scope, registry, loadedFont, glyph, fontSizeMm);
    const rawAdvanceMm = (glyph.advanceWidth || loadedFont.unitsPerEm * 0.5) * unitScale;

    const effectiveBridgeGapMm =
      lineSpec.joinMode === 'bridge' &&
      typeof lineSpec.bridge.lengthMm === 'number' &&
      Number.isFinite(lineSpec.bridge.lengthMm) &&
      lineSpec.bridge.lengthMm > 0
        ? lineSpec.bridge.lengthMm
        : lineSpec.letterSpacingMm;

    const stepMm = Math.max(rawAdvanceMm * 0.12, rawAdvanceMm + effectiveBridgeGapMm);

    if (glyphItem && glyphItem.bounds.width > 0 && glyphItem.bounds.height > 0) {
      glyphItem.translate(new scope.Point(cursorX, 0));
      const centerX = glyphItem.bounds.center.x;
      placedGlyphs.push({
        char: ch,
        item: glyphItem,
        wordIndex,
        advanceStepMm: stepMm,
        centerX,
        arcAnchor: new scope.Point(centerX, 0),
        tangentAngleDeg: 0,
      });
      hasGlyphInCurrentWord = true;
    }

    cursorX += stepMm;
    prevGlyph = glyph;
  }

  if (placedGlyphs.length === 0) {
    return { lineId: lineSpec.id, entries: [] };
  }

  let minLeft = Infinity;
  let maxRight = -Infinity;
  let minTop = Infinity;
  let maxBottom = -Infinity;
  let metricMinTop = Infinity;
  let metricMaxBottom = -Infinity;
  const metricGlyphs: PlacedGlyphRecord[] = [];
  let symbolAdvanceTotalMm = 0;

  for (const rec of placedGlyphs) {
    if (rec.item.bounds.left < minLeft) minLeft = rec.item.bounds.left;
    if (rec.item.bounds.right > maxRight) maxRight = rec.item.bounds.right;
    if (rec.item.bounds.top < minTop) minTop = rec.item.bounds.top;
    if (rec.item.bounds.bottom > maxBottom) maxBottom = rec.item.bounds.bottom;
    if (IS_ALPHANUMERIC_CHAR.test(rec.char)) {
      metricGlyphs.push(rec);
      const effectiveBottom = DESCENDER_LETTERS.has(rec.char)
        ? Math.min(0, rec.item.bounds.bottom)
        : rec.item.bounds.bottom;
      if (rec.item.bounds.top < metricMinTop) metricMinTop = rec.item.bounds.top;
      if (effectiveBottom > metricMaxBottom) metricMaxBottom = effectiveBottom;
    } else {
      symbolAdvanceTotalMm += rec.advanceStepMm;
    }
  }
  const hasMetricGlyphs =
    metricGlyphs.length > 0 && Number.isFinite(metricMinTop) && Number.isFinite(metricMaxBottom);
  const metricRawH = hasMetricGlyphs ? Math.max(0.1, metricMaxBottom - metricMinTop) : null;

  const targetWidthMm =
    typeof lineSpec.targetWidthCm === 'number' &&
    Number.isFinite(lineSpec.targetWidthCm) &&
    lineSpec.targetWidthCm > 0
      ? lineSpec.targetWidthCm * 10
      : null;
  const targetHeightMm = Math.max(10, lineSpec.letterHeightCm * 10);

  const customBridgeLengthMm =
    lineSpec.joinMode === 'bridge' &&
    typeof lineSpec.bridge.lengthMm === 'number' &&
    Number.isFinite(lineSpec.bridge.lengthMm) &&
    lineSpec.bridge.lengthMm > 0
      ? Math.max(0.5, lineSpec.bridge.lengthMm)
      : null;

  if (customBridgeLengthMm !== null) {
    const scaleY = targetWidthMm !== null && metricRawH !== null ? targetHeightMm / metricRawH : 1;

    const widthRefGlyphs = hasMetricGlyphs ? metricGlyphs : placedGlyphs;
    const refGapCount = Math.max(0, widthRefGlyphs.length - 1);
    let sumRefWidths = 0;
    for (const rec of widthRefGlyphs) {
      sumRefWidths += rec.item.bounds.width;
    }

    let effectiveGapMm = customBridgeLengthMm;
    let letterScaleX = 1;

    if (targetWidthMm !== null) {
      const maxBridgeBudget = targetWidthMm * 0.8;
      const requestedGapTotal = refGapCount * effectiveGapMm;
      if (refGapCount > 0 && requestedGapTotal > maxBridgeBudget) {
        effectiveGapMm = maxBridgeBudget / refGapCount;
      }
      const remainingForLetters = targetWidthMm - refGapCount * effectiveGapMm;
      letterScaleX = remainingForLetters / Math.max(0.1, sumRefWidths);
    }

    let xCursor = 0;
    minLeft = Infinity;
    maxRight = -Infinity;
    minTop = Infinity;
    maxBottom = -Infinity;

    for (let i = 0; i < placedGlyphs.length; i++) {
      const rec = placedGlyphs[i]!;
      const isAlnum = IS_ALPHANUMERIC_CHAR.test(rec.char);
      const itemScaleX = hasMetricGlyphs && !isAlnum ? scaleY : letterScaleX;
      if (itemScaleX !== 1 || scaleY !== 1) {
        rec.item.scale(itemScaleX, scaleY, new scope.Point(rec.item.bounds.left, 0));
      }

      if (i > 0) {
        xCursor += effectiveGapMm;
      }

      const dx = xCursor - rec.item.bounds.left;
      rec.item.translate(new scope.Point(dx, 0));
      xCursor = rec.item.bounds.right;

      rec.centerX = rec.item.bounds.center.x;
      rec.arcAnchor = new scope.Point(rec.centerX, 0);
      if (rec.item.bounds.left < minLeft) minLeft = rec.item.bounds.left;
      if (rec.item.bounds.right > maxRight) maxRight = rec.item.bounds.right;
      if (rec.item.bounds.top < minTop) minTop = rec.item.bounds.top;
      if (rec.item.bounds.bottom > maxBottom) maxBottom = rec.item.bounds.bottom;
    }
  } else if (targetWidthMm !== null && lineSpec.joinMode !== 'weld') {
    // Untuk mode Normal & Bridge otomatis, skalakan glyph sebelum bridge agar tebal bridge tetap presisi (mis. 4 mm)
    // dan kecualikan simbol dari perhitungan lebar maupun tinggi referensi huruf.
    const origGapsMm: number[] = [0];
    for (let i = 1; i < placedGlyphs.length; i++) {
      origGapsMm.push(placedGlyphs[i]!.item.bounds.left - placedGlyphs[i - 1]!.item.bounds.right);
    }

    const rawW = Math.max(0.1, maxRight - minLeft);
    let metricRawW = rawW;
    if (hasMetricGlyphs) {
      if (metricGlyphs.length === 1) {
        metricRawW = Math.max(0.1, metricGlyphs[0]!.item.bounds.width);
      } else if (rawW > symbolAdvanceTotalMm + 0.5) {
        metricRawW = rawW - symbolAdvanceTotalMm;
      }
    }

    const scaleX = targetWidthMm / metricRawW;
    const scaleY = metricRawH !== null ? targetHeightMm / metricRawH : 1;

    let xCursor = minLeft * scaleX;
    minLeft = Infinity;
    maxRight = -Infinity;
    minTop = Infinity;
    maxBottom = -Infinity;

    for (let i = 0; i < placedGlyphs.length; i++) {
      const rec = placedGlyphs[i]!;
      const isAlnum = IS_ALPHANUMERIC_CHAR.test(rec.char);
      const itemScaleX = hasMetricGlyphs && !isAlnum ? scaleY : scaleX;
      rec.item.scale(itemScaleX, scaleY, new scope.Point(rec.item.bounds.left, 0));

      if (i > 0) {
        xCursor += origGapsMm[i]! * scaleX;
      }

      const dx = xCursor - rec.item.bounds.left;
      rec.item.translate(new scope.Point(dx, 0));
      xCursor = rec.item.bounds.right;

      rec.centerX = rec.item.bounds.center.x;
      rec.arcAnchor = new scope.Point(rec.centerX, 0);
      if (rec.item.bounds.left < minLeft) minLeft = rec.item.bounds.left;
      if (rec.item.bounds.right > maxRight) maxRight = rec.item.bounds.right;
      if (rec.item.bounds.top < minTop) minTop = rec.item.bounds.top;
      if (rec.item.bounds.bottom > maxBottom) maxBottom = rec.item.bounds.bottom;
    }
  }

  if (lineSpec.joinMode !== 'normal') {
    minLeft = Infinity;
    maxRight = -Infinity;
    minTop = Infinity;
    maxBottom = -Infinity;
    for (const rec of placedGlyphs) {
      if (IS_ALPHANUMERIC_CHAR.test(rec.char)) {
        rec.item = bridgeDetachedLetterParts(scope, rec.item, lineSpec.bridge);
      }
      if (rec.item.bounds.left < minLeft) minLeft = rec.item.bounds.left;
      if (rec.item.bounds.right > maxRight) maxRight = rec.item.bounds.right;
      if (rec.item.bounds.top < minTop) minTop = rec.item.bounds.top;
      if (rec.item.bounds.bottom > maxBottom) maxBottom = rec.item.bounds.bottom;
    }
  }

  const lineSpanMm = Math.max(0.1, maxRight - minLeft);
  const lineMidX = (minLeft + maxRight) * 0.5;
  const heightAboveBaselineMm = Math.max(0, -minTop);

  for (const rec of placedGlyphs) {
    rec.item.translate(new scope.Point(-lineMidX, 0));
    rec.centerX -= lineMidX;
    rec.arcAnchor = new scope.Point(rec.centerX, 0);
  }

  const clampedArcDeg = clamp(lineSpec.arcAngleDeg, -90, 90);
  if (Math.abs(clampedArcDeg) >= 0.05 && lineSpanMm > 0.5) {
    const thetaRad = (Math.abs(clampedArcDeg) * Math.PI) / 180;
    const innerRadiusMm = lineSpanMm / thetaRad;
    const isTopRainbowArch = clampedArcDeg > 0;
    // Pada lengkung senyum (negatif), jaga jarak busur pada sisi dalam (puncak huruf) agar atap huruf tidak saling bertabrakan.
    const baselineRadiusMm = isTopRainbowArch
      ? innerRadiusMm
      : innerRadiusMm + heightAboveBaselineMm;

    for (const rec of placedGlyphs) {
      const s = rec.centerX;
      const alphaRad = s / innerRadiusMm;
      const alphaDeg = (alphaRad * 180) / Math.PI;

      rec.item.translate(new scope.Point(-s, 0));

      if (isTopRainbowArch) {
        const xArc = baselineRadiusMm * Math.sin(alphaRad);
        const yArc = baselineRadiusMm * (1 - Math.cos(alphaRad));
        rec.item.rotate(alphaDeg, new scope.Point(0, 0));
        rec.item.translate(new scope.Point(xArc, yArc));
        rec.arcAnchor = new scope.Point(xArc, yArc);
        rec.tangentAngleDeg = alphaDeg;
      } else {
        const xArc = baselineRadiusMm * Math.sin(alphaRad);
        const yArc = -baselineRadiusMm * (1 - Math.cos(alphaRad));
        rec.item.rotate(-alphaDeg, new scope.Point(0, 0));
        rec.item.translate(new scope.Point(xArc, yArc));
        rec.arcAnchor = new scope.Point(xArc, yArc);
        rec.tangentAngleDeg = -alphaDeg;
      }
    }
  }

  const wordsMap = new Map<number, PlacedGlyphRecord[]>();
  for (const rec of placedGlyphs) {
    const group = wordsMap.get(rec.wordIndex);
    if (group) {
      group.push(rec);
    } else {
      wordsMap.set(rec.wordIndex, [rec]);
    }
  }

  const finalEntries: Array<{
    wordIndex: number;
    item: paper.PathItem;
    averageTangentDeg: number;
  }> = [];

  for (const [wIdx, wordGlyphs] of wordsMap.entries()) {
    const avgWordTangentDeg =
      wordGlyphs.reduce((sum, rec) => sum + rec.tangentAngleDeg, 0) / wordGlyphs.length;

    if (lineSpec.joinMode === 'normal') {
      for (const rec of wordGlyphs) {
        finalEntries.push({
          wordIndex: wIdx,
          item: rec.item,
          averageTangentDeg: rec.tangentAngleDeg,
        });
      }
      continue;
    }

    if (lineSpec.joinMode === 'weld') {
      const welded = uniteItemsBalanced(wordGlyphs.map((rec) => rec.item));
      finalEntries.push({
        wordIndex: wIdx,
        item: welded,
        averageTangentDeg: avgWordTangentDeg,
      });
      continue;
    }

    // Mode 'bridge' (Auto-Bridge A-k-u): simbol/tanda baca dibiarkan mandiri tanpa bridge,
    // sedangkan huruf/angka berurutan dianalisis untuk mendapat tinggi sejajar yang terdekat.
    const flushAlnumRun = (run: PlacedGlyphRecord[]): void => {
      if (run.length === 0) {
        return;
      }
      if (run.length === 1) {
        finalEntries.push({
          wordIndex: wIdx,
          item: run[0]!.item,
          averageTangentDeg: run[0]!.tangentAngleDeg,
        });
        return;
      }

      const analyses: Array<PairBridgeAnalysis | null> = [];
      for (let i = 0; i < run.length - 1; i++) {
        analyses.push(
          analyzePairBridgeCandidates(scope, run[i]!, run[i + 1]!, lineSpec.bridge)
        );
      }

      const wordTargetRatio =
        lineSpec.bridge.positionMode === 'auto'
          ? chooseWordLevelBridgeRatio(analyses)
          : undefined;

      const wordParts: paper.PathItem[] = [run[0]!.item];
      for (let i = 0; i < run.length - 1; i++) {
        const analysis = analyses[i];
        const bridgeRect = analysis
          ? buildBridgeRectFromAnalysis(scope, analysis, lineSpec.bridge, wordTargetRatio)
          : null;
        if (bridgeRect) {
          wordParts.push(bridgeRect);
        }
        wordParts.push(run[i + 1]!.item);
      }
      const bridgedRun = uniteItemsBalanced(wordParts);
      const avgRunTangentDeg =
        run.reduce((sum, rec) => sum + rec.tangentAngleDeg, 0) / run.length;
      finalEntries.push({
        wordIndex: wIdx,
        item: bridgedRun,
        averageTangentDeg: avgRunTangentDeg,
      });
    };

    let currentRun: PlacedGlyphRecord[] = [];
    for (const rec of wordGlyphs) {
      if (IS_ALPHANUMERIC_CHAR.test(rec.char)) {
        currentRun.push(rec);
      } else {
        flushAlnumRun(currentRun);
        currentRun = [];
        finalEntries.push({
          wordIndex: wIdx,
          item: rec.item,
          averageTangentDeg: rec.tangentAngleDeg,
        });
      }
    }
    flushAlnumRun(currentRun);
  }

  let combinedBounds: paper.Rectangle | null = null;
  for (const entry of finalEntries) {
    combinedBounds = combinedBounds ? combinedBounds.unite(entry.item.bounds) : entry.item.bounds;
  }

  // Pada mode Weld Script, penskalaan targetWidthCm diterapkan sesudah Boolean Union agar sambungan ekor huruf tidak terputus.
  if (targetWidthMm !== null && lineSpec.joinMode === 'weld' && combinedBounds) {
    const rawW = Math.max(0.1, combinedBounds.width);
    const weldRefW =
      hasMetricGlyphs && rawW > symbolAdvanceTotalMm + 5 ? rawW - symbolAdvanceTotalMm : rawW;
    const weldRefH = metricRawH ?? Math.max(0.1, combinedBounds.height);
    const scaleX = targetWidthMm / weldRefW;
    const scaleY = Math.abs(clampedArcDeg) < 0.05 ? targetHeightMm / weldRefH : scaleX;
    const pivot = combinedBounds.topLeft;

    combinedBounds = null;
    for (const entry of finalEntries) {
      entry.item.scale(scaleX, scaleY, pivot);
      combinedBounds = combinedBounds ? combinedBounds.unite(entry.item.bounds) : entry.item.bounds;
    }
  }

  const offsetMm =
    typeof lineSpec.outlineOffsetMm === 'number' && Number.isFinite(lineSpec.outlineOffsetMm)
      ? clamp(lineSpec.outlineOffsetMm, 0, 2.5)
      : 0;

  if (offsetMm > 0.01 && finalEntries.length > 0) {
    combinedBounds = null;
    for (const entry of finalEntries) {
      entry.item = offsetPathItemOutward(scope, entry.item, offsetMm);
      combinedBounds = combinedBounds ? combinedBounds.unite(entry.item.bounds) : entry.item.bounds;
    }
  }

  if (combinedBounds) {
    const dx = lineSpec.alignCenter
      ? boardWidthMm * 0.5 - combinedBounds.center.x
      : lineSpec.xMm - combinedBounds.left;
    const dy = lineSpec.yMm - combinedBounds.top;
    const delta = new scope.Point(dx, dy);

    for (const entry of finalEntries) {
      entry.item.translate(delta);
    }
  }

  return {
    lineId: lineSpec.id,
    entries: finalEntries,
  };
}

export function serializeLineEntry(
  lineId: string,
  wordIndex: number,
  item: paper.PathItem,
  rotated90 = false,
  sheetIndex = 0,
  pieceKey?: string
): CompiledPathEntry {
  const { outerContours, innerHoles } = countContoursAndHoles(item);
  return {
    pieceKey,
    lineId,
    wordIndex,
    sheetIndex,
    pathDataMm: item.pathData,
    boundsMm: toBoundingBoxMm(item.bounds),
    outerContours,
    innerHoles,
    rotated90,
  };
}
