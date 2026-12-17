import type paper from 'paper';
import type { HeadlessPaperScope } from './paperScope.js';
import type { BoundingBoxMm, NestingConfig, NestingStartCorner, NestingStats } from './types.js';

export const DEFAULT_NESTING_CONFIG: NestingConfig = {
  enabled: true,
  partGapMm: 6,
  allowRotation: true,
  straightenArcPieces: true,
  startCorner: 'bottom-left',
  startOffsetXCm: 0,
  startOffsetYCm: 0,
};

export function makeNestingPieceKey(lineId: string, wordIndex: number, partIndex = 0): string {
  return `${lineId}:w${wordIndex}:${partIndex}`;
}

export interface NestablePiece {
  pieceKey?: string;
  lineId: string;
  wordIndex: number;
  item: paper.PathItem;
  averageTangentDeg: number;
}

export interface PackedPiece extends NestablePiece {
  rotated90: boolean;
  sheetIndex: number;
}

interface FreeRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface SheetBin {
  sheetIndex: number;
  regionLeft: number;
  regionRight: number;
  regionTop: number;
  regionBottom: number;
  usableWidthMm: number;
  usableHeightMm: number;
  freeRects: FreeRect[];
}

interface CandidatePlacement {
  x: number;
  y: number;
  paddedW: number;
  paddedH: number;
  rotated90: boolean;
  bottomEdge: number;
}

function rectsIntersect(a: FreeRect, b: FreeRect): boolean {
  return (
    a.x < b.x + b.width - 1e-6 &&
    a.x + a.width > b.x + 1e-6 &&
    a.y < b.y + b.height - 1e-6 &&
    a.y + a.height > b.y + 1e-6
  );
}

function rectContains(outer: FreeRect, inner: FreeRect): boolean {
  return (
    inner.x >= outer.x - 1e-6 &&
    inner.y >= outer.y - 1e-6 &&
    inner.x + inner.width <= outer.x + outer.width + 1e-6 &&
    inner.y + inner.height <= outer.y + outer.height + 1e-6
  );
}

function splitFreeRects(freeRects: FreeRect[], used: FreeRect): FreeRect[] {
  const next: FreeRect[] = [];

  for (const free of freeRects) {
    if (!rectsIntersect(free, used)) {
      next.push(free);
      continue;
    }

    if (used.x > free.x + 0.2) {
      next.push({
        x: free.x,
        y: free.y,
        width: used.x - free.x,
        height: free.height,
      });
    }

    const usedRight = used.x + used.width;
    const freeRight = free.x + free.width;
    if (usedRight < freeRight - 0.2) {
      next.push({
        x: usedRight,
        y: free.y,
        width: freeRight - usedRight,
        height: free.height,
      });
    }

    if (used.y > free.y + 0.2) {
      next.push({
        x: free.x,
        y: free.y,
        width: free.width,
        height: used.y - free.y,
      });
    }

    const usedBottom = used.y + used.height;
    const freeBottom = free.y + free.height;
    if (usedBottom < freeBottom - 0.2) {
      next.push({
        x: free.x,
        y: usedBottom,
        width: free.width,
        height: freeBottom - usedBottom,
      });
    }
  }

  const pruned: FreeRect[] = [];
  for (let i = 0; i < next.length; i++) {
    const candidate = next[i]!;
    let redundant = false;
    for (let j = 0; j < next.length; j++) {
      if (i === j) continue;
      if (rectContains(next[j]!, candidate)) {
        redundant = true;
        break;
      }
    }
    if (!redundant) {
      pruned.push(candidate);
    }
  }

  return pruned;
}

function computeCombinedBoundsMm(pieces: Array<{ item: paper.PathItem }>): BoundingBoxMm | null {
  let rect: paper.Rectangle | null = null;
  for (const p of pieces) {
    rect = rect ? rect.unite(p.item.bounds) : p.item.bounds;
  }
  if (!rect) return null;
  return {
    x: rect.x,
    y: rect.y,
    width: rect.width,
    height: rect.height,
  };
}

function findPlacementInSheet(
  freeRects: FreeRect[],
  w: number,
  h: number,
  gapMm: number,
  allowRotation: boolean
): CandidatePlacement | null {
  const paddedW = w + gapMm;
  const paddedH = h + gapMm;
  let best: CandidatePlacement | null = null;

  const consider = (
    x: number,
    y: number,
    candPaddedW: number,
    candPaddedH: number,
    candActualH: number,
    rotated90: boolean
  ) => {
    const bottomEdge = y + candActualH;
    if (!best) {
      best = { x, y, paddedW: candPaddedW, paddedH: candPaddedH, rotated90, bottomEdge };
      return;
    }

    if (bottomEdge < best.bottomEdge - 0.5) {
      best = { x, y, paddedW: candPaddedW, paddedH: candPaddedH, rotated90, bottomEdge };
    } else if (Math.abs(bottomEdge - best.bottomEdge) <= 0.5) {
      if (
        y < best.y - 0.5 ||
        (Math.abs(y - best.y) <= 0.5 && x < best.x - 0.5) ||
        (Math.abs(y - best.y) <= 0.5 &&
          Math.abs(x - best.x) <= 0.5 &&
          !rotated90 &&
          best.rotated90)
      ) {
        best = { x, y, paddedW: candPaddedW, paddedH: candPaddedH, rotated90, bottomEdge };
      }
    }
  };

  for (const free of freeRects) {
    if (paddedW <= free.width + 1e-4 && paddedH <= free.height + 1e-4) {
      consider(free.x, free.y, paddedW, paddedH, h, false);
    }

    if (
      allowRotation &&
      Math.abs(w - h) > 1 &&
      paddedH <= free.width + 1e-4 &&
      paddedW <= free.height + 1e-4
    ) {
      consider(free.x, free.y, paddedH, paddedW, w, true);
    }
  }

  return best;
}

// Menata ulang seluruh potongan huruf/kata secara rapat (Multi-Sheet 2D MaxRects)
// mulai dari sudut & offset yang dipilih user (agar cocok untuk sterofoam utuh maupun sisaan),
// dan otomatis memindahkan potongan berlebih ke Lembar 2, Lembar 3, dst. agar tidak pernah terpotong.
export function packPiecesForCutting(
  scope: HeadlessPaperScope,
  pieces: NestablePiece[],
  params: {
    boardWidthMm: number;
    boardHeightMm: number;
    marginMm: number;
    config: NestingConfig;
  }
): {
  packed: PackedPiece[];
  stats: NestingStats;
} {
  const designBoundsMm = computeCombinedBoundsMm(pieces);
  if (pieces.length === 0) {
    return {
      packed: [],
      stats: {
        designBoundsMm: null,
        nestedBoundsMm: null,
        savedAreaPercent: 0,
        savedHeightPercent: 0,
        fitsInSheet: true,
        sheetCount: 1,
        rotatedPiecesCount: 0,
      },
    };
  }

  const marginMm = Math.max(0, params.marginMm);
  const gapMm = Math.max(1, params.config.partGapMm);
  const fullUsableWidthMm = Math.max(20, params.boardWidthMm - marginMm * 2);
  const fullUsableHeightMm = Math.max(20, params.boardHeightMm - marginMm * 2);

  const startCorner: NestingStartCorner = params.config.startCorner ?? 'top-left';
  const isRight = startCorner === 'top-right' || startCorner === 'bottom-right';
  const isBottom = startCorner === 'bottom-left' || startCorner === 'bottom-right';

  const rawSkipXMm = Math.max(0, Number(params.config.startOffsetXCm ?? 0) * 10);
  const rawSkipYMm = Math.max(0, Number(params.config.startOffsetYCm ?? 0) * 10);
  const skipXMm = Number.isFinite(rawSkipXMm)
    ? Math.min(rawSkipXMm, Math.max(0, fullUsableWidthMm - 20))
    : 0;
  const skipYMm = Number.isFinite(rawSkipYMm)
    ? Math.min(rawSkipYMm, Math.max(0, fullUsableHeightMm - 20))
    : 0;

  const makeFreshSheet = (sheetIndex: number): SheetBin => {
    // Offset sisaan hanya diterapkan pada Lembar 1; Lembar 2+ menggunakan area utuh standar.
    const binSkipX = sheetIndex === 0 ? skipXMm : 0;
    const binSkipY = sheetIndex === 0 ? skipYMm : 0;
    const regionLeft = marginMm + (isRight ? 0 : binSkipX);
    const regionRight = params.boardWidthMm - marginMm - (isRight ? binSkipX : 0);
    const regionTop = marginMm + (isBottom ? 0 : binSkipY);
    const regionBottom = params.boardHeightMm - marginMm - (isBottom ? binSkipY : 0);
    const binUsableW = Math.max(20, regionRight - regionLeft);
    const binUsableH = Math.max(20, regionBottom - regionTop);

    return {
      sheetIndex,
      regionLeft,
      regionRight,
      regionTop,
      regionBottom,
      usableWidthMm: binUsableW,
      usableHeightMm: binUsableH,
      freeRects: [
        {
          x: 0,
          y: 0,
          width: binUsableW + gapMm,
          height: binUsableH + gapMm,
        },
      ],
    };
  };

  if (params.config.straightenArcPieces) {
    for (const piece of pieces) {
      if (Math.abs(piece.averageTangentDeg) > 1.5) {
        piece.item.rotate(-piece.averageTangentDeg, piece.item.bounds.center);
      }
    }
  }

  const ordered = [...pieces].sort((a, b) => {
    const maxDimA = Math.max(a.item.bounds.width, a.item.bounds.height);
    const maxDimB = Math.max(b.item.bounds.width, b.item.bounds.height);
    if (Math.abs(maxDimB - maxDimA) > 2) {
      return maxDimB - maxDimA;
    }
    const areaA = a.item.bounds.width * a.item.bounds.height;
    const areaB = b.item.bounds.width * b.item.bounds.height;
    return areaB - areaA;
  });

  const sheets: SheetBin[] = [makeFreshSheet(0)];
  const packed: PackedPiece[] = [];
  let rotatedPiecesCount = 0;
  let allPiecesFitSheetDimensions = true;

  for (const piece of ordered) {
    const w = piece.item.bounds.width;
    const h = piece.item.bounds.height;

    let chosenSheet: SheetBin | null = null;
    let chosenPlacement: CandidatePlacement | null = null;

    // Coba tempatkan di lembar yang sudah ada dulu (First-Fit) agar sela kosong tetap termanfaatkan.
    for (const bin of sheets) {
      const candidate = findPlacementInSheet(
        bin.freeRects,
        w,
        h,
        gapMm,
        params.config.allowRotation
      );
      if (candidate) {
        chosenSheet = bin;
        chosenPlacement = candidate;
        break;
      }
    }

    // Jika lembar yang ada sudah penuh, buka lembar sterofoam baru (Lembar 2, 3, dst.).
    if (!chosenSheet || !chosenPlacement) {
      const nextBin = makeFreshSheet(sheets.length);
      const candidate = findPlacementInSheet(
        nextBin.freeRects,
        w,
        h,
        gapMm,
        params.config.allowRotation
      );

      if (candidate) {
        sheets.push(nextBin);
        chosenSheet = nextBin;
        chosenPlacement = candidate;
      } else {
        // Satu potongan tunggal memang lebih besar dari ukuran 1 lembaran: tempatkan sendiri di lembar baru tanpa menimpa lembar lain.
        allPiecesFitSheetDimensions = false;
        const oversizedBin =
          sheets[sheets.length - 1]!.freeRects.length === 1 &&
          packed.every((p) => p.sheetIndex !== sheets[sheets.length - 1]!.sheetIndex)
            ? sheets[sheets.length - 1]!
            : (() => {
                const b = makeFreshSheet(sheets.length);
                sheets.push(b);
                return b;
              })();

        const shouldRotateToFitWidth =
          params.config.allowRotation &&
          w > oversizedBin.usableWidthMm &&
          h <= oversizedBin.usableWidthMm;

        chosenSheet = oversizedBin;
        chosenPlacement = {
          x: 0,
          y: 0,
          paddedW: (shouldRotateToFitWidth ? h : w) + gapMm,
          paddedH: (shouldRotateToFitWidth ? w : h) + gapMm,
          rotated90: shouldRotateToFitWidth,
          bottomEdge: shouldRotateToFitWidth ? w : h,
        };
      }
    }

    if (chosenPlacement.rotated90) {
      piece.item.rotate(90, piece.item.bounds.center);
      rotatedPiecesCount++;
    }

    const pieceW = piece.item.bounds.width;
    const pieceH = piece.item.bounds.height;
    const finalX = isRight
      ? chosenSheet.regionRight - chosenPlacement.x - pieceW
      : chosenSheet.regionLeft + chosenPlacement.x;
    const finalY = isBottom
      ? chosenSheet.regionBottom - chosenPlacement.y - pieceH
      : chosenSheet.regionTop + chosenPlacement.y;

    const dx = finalX - piece.item.bounds.left;
    const dy = finalY - piece.item.bounds.top;
    piece.item.translate(new scope.Point(dx, dy));

    chosenSheet.freeRects = splitFreeRects(chosenSheet.freeRects, {
      x: chosenPlacement.x,
      y: chosenPlacement.y,
      width: chosenPlacement.paddedW,
      height: chosenPlacement.paddedH,
    });

    packed.push({
      ...piece,
      rotated90: chosenPlacement.rotated90,
      sheetIndex: chosenSheet.sheetIndex,
    });
  }

  const pieceOffsets = params.config.pieceOffsets;
  if (pieceOffsets) {
    for (const p of packed) {
      if (!p.pieceKey) continue;
      const delta = pieceOffsets[p.pieceKey];
      if (
        delta &&
        Number.isFinite(delta.dxMm) &&
        Number.isFinite(delta.dyMm) &&
        (Math.abs(delta.dxMm) > 0.01 || Math.abs(delta.dyMm) > 0.01)
      ) {
        p.item.translate(new scope.Point(delta.dxMm, delta.dyMm));
      }
    }
  }

  const firstSheetPieces = packed.filter((p) => p.sheetIndex === 0);
  const firstSheetBoundsMm = computeCombinedBoundsMm(firstSheetPieces);
  const designArea = designBoundsMm ? designBoundsMm.width * designBoundsMm.height : 0;
  const firstSheetArea = firstSheetBoundsMm
    ? firstSheetBoundsMm.width * firstSheetBoundsMm.height
    : 0;

  const savedAreaPercent =
    sheets.length === 1 && designArea > 1
      ? Math.max(0, Math.round((1 - firstSheetArea / designArea) * 100))
      : 0;
  const savedHeightPercent =
    sheets.length === 1 && designBoundsMm && designBoundsMm.height > 1 && firstSheetBoundsMm
      ? Math.max(0, Math.round((1 - firstSheetBoundsMm.height / designBoundsMm.height) * 100))
      : 0;

  const fitsInSheet =
    allPiecesFitSheetDimensions &&
    packed.every((p) => {
      const b = p.item.bounds;
      return (
        b.left >= marginMm - 0.5 &&
        b.top >= marginMm - 0.5 &&
        b.right <= params.boardWidthMm - marginMm + 0.5 &&
        b.bottom <= params.boardHeightMm - marginMm + 0.5
      );
    });

  return {
    packed,
    stats: {
      designBoundsMm,
      nestedBoundsMm: firstSheetBoundsMm,
      savedAreaPercent,
      savedHeightPercent,
      fitsInSheet,
      sheetCount: sheets.length,
      rotatedPiecesCount,
    },
  };
}
