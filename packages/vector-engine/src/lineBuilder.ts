import type opentype from 'opentype.js';
import type paper from 'paper';
import {
  resolveFontSizeMm,
  type FontRegistry,
  type LoadedWorkshopFont,
} from './fontLoader.js';
import { countContoursAndHoles, normalizeGlyphSvgPath } from './glyphNormalizer.js';
import type { HeadlessPaperScope } from './paperScope.js';
import type { BoundingBoxMm, BridgeConfig, CompiledPathEntry, TextLineSpec } from './types.js';

interface PlacedGlyphRecord {
  item: paper.PathItem;
  wordIndex: number;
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

function createBridgeBetweenPair(
  scope: HeadlessPaperScope,
  leftRecord: PlacedGlyphRecord,
  rightRecord: PlacedGlyphRecord,
  bridgeConfig: BridgeConfig
): paper.PathItem | null {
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
  const targetRatio = resolveBridgeRatio(bridgeConfig);

  const yMinCenter = sharedTop + effThickness * 0.5;
  const yMaxCenter = sharedBottom - effThickness * 0.5;
  const spanY = Math.max(0, yMaxCenter - yMinCenter);
  const preferredY = yMaxCenter - targetRatio * spanY;

  // Geser ke arah batang bawah bila posisi pilihan jatuh di celah kosong (mis. titik huruf i/j).
  const candidateShifts = [0, 0.12, -0.12, 0.25, 0.4, 0.55, 0.7, -0.25];
  let chosenY = preferredY;
  let chosenHits: ScanBandHits | null = null;

  for (const shift of candidateShifts) {
    const candidateY = clamp(preferredY + shift * spanY, yMinCenter, yMaxCenter);
    const hits = measureBandIntersections(scope, leftLocal, rightLocal, candidateY, effThickness);
    if (hits) {
      chosenY = candidateY;
      chosenHits = hits;
      break;
    }
  }

  const rawStartX = chosenHits
    ? chosenHits.minRightHitOnLeft - overlapMm
    : leftLocal.bounds.right - overlapMm;
  const rawEndX = chosenHits
    ? chosenHits.maxLeftHitOnRight + overlapMm
    : rightLocal.bounds.left + overlapMm;

  const xStart = Math.max(leftLocal.bounds.left + 0.15, rawStartX);
  const xEnd = Math.min(rightLocal.bounds.right - 0.15, rawEndX);

  if (xEnd - xStart <= 0.1) {
    return null;
  }

  const bridgeRect = new scope.Path.Rectangle({
    from: [xStart, chosenY - effThickness * 0.5],
    to: [xEnd, chosenY + effThickness * 0.5],
    insert: false,
  });

  if (Math.abs(midAngleDeg) > 1e-4) {
    bridgeRect.rotate(midAngleDeg, pivot);
  }

  return bridgeRect;
}

export interface BuiltLineItems {
  lineId: string;
  entries: Array<{
    wordIndex: number;
    item: paper.PathItem;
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
      const spaceGlyph = loadedFont.font.charToGlyph(' ');
      const spaceAdvMm = ((spaceGlyph.advanceWidth || loadedFont.unitsPerEm * 0.32) * unitScale);
      // Pertahankan lebar spasi antar kata meskipun letterSpacing bernilai negatif pada mode Weld Script.
      const effectiveSpaceMm = Math.max(
        spaceAdvMm * 0.55,
        spaceAdvMm + Math.max(0, lineSpec.letterSpacingMm * 0.5)
      );
      cursorX += effectiveSpaceMm;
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

    if (glyphItem && glyphItem.bounds.width > 0 && glyphItem.bounds.height > 0) {
      glyphItem.translate(new scope.Point(cursorX, 0));
      const centerX = glyphItem.bounds.center.x;
      placedGlyphs.push({
        item: glyphItem,
        wordIndex,
        centerX,
        arcAnchor: new scope.Point(centerX, 0),
        tangentAngleDeg: 0,
      });
      hasGlyphInCurrentWord = true;
    }

    const stepMm = Math.max(rawAdvanceMm * 0.12, rawAdvanceMm + lineSpec.letterSpacingMm);
    cursorX += stepMm;
    prevGlyph = glyph;
  }

  if (placedGlyphs.length === 0) {
    return { lineId: lineSpec.id, entries: [] };
  }

  let minLeft = Infinity;
  let maxRight = -Infinity;
  let minTop = Infinity;
  for (const rec of placedGlyphs) {
    if (rec.item.bounds.left < minLeft) minLeft = rec.item.bounds.left;
    if (rec.item.bounds.right > maxRight) maxRight = rec.item.bounds.right;
    if (rec.item.bounds.top < minTop) minTop = rec.item.bounds.top;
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

  const finalEntries: Array<{ wordIndex: number; item: paper.PathItem }> = [];

  for (const [wIdx, wordGlyphs] of wordsMap.entries()) {
    if (lineSpec.joinMode === 'normal') {
      for (const rec of wordGlyphs) {
        finalEntries.push({ wordIndex: wIdx, item: rec.item });
      }
      continue;
    }

    if (lineSpec.joinMode === 'weld') {
      let welded = wordGlyphs[0]!.item;
      for (let i = 1; i < wordGlyphs.length; i++) {
        welded = welded.unite(wordGlyphs[i]!.item, { insert: false });
      }
      finalEntries.push({ wordIndex: wIdx, item: welded });
      continue;
    }

    // Mode 'bridge' (Auto-Bridge A-k-u): buat balok penghubung per pasangan huruf bersebelahan dalam satu kata, lalu Boolean Union.
    let bridgedWord = wordGlyphs[0]!.item;
    for (let i = 0; i < wordGlyphs.length - 1; i++) {
      const leftRec = wordGlyphs[i]!;
      const rightRec = wordGlyphs[i + 1]!;
      const bridgeRect = createBridgeBetweenPair(scope, leftRec, rightRec, lineSpec.bridge);
      if (bridgeRect) {
        bridgedWord = bridgedWord.unite(bridgeRect, { insert: false });
      }
      bridgedWord = bridgedWord.unite(rightRec.item, { insert: false });
    }
    finalEntries.push({ wordIndex: wIdx, item: bridgedWord });
  }

  let combinedBounds: paper.Rectangle | null = null;
  for (const entry of finalEntries) {
    combinedBounds = combinedBounds ? combinedBounds.unite(entry.item.bounds) : entry.item.bounds;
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
  item: paper.PathItem
): CompiledPathEntry {
  const { outerContours, innerHoles } = countContoursAndHoles(item);
  return {
    lineId,
    wordIndex,
    pathDataMm: item.pathData,
    boundsMm: toBoundingBoxMm(item.bounds),
    outerContours,
    innerHoles,
  };
}
