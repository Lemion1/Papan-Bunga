import type paper from 'paper';
import type { HeadlessPaperScope } from './paperScope.js';

const MIN_OFFSET_MM = 0.01;
const MIN_AREA_MM2 = 1e-2;
const FLATTEN_TOLERANCE_MM = 0.35;

function unitOutwardNormal(scope: HeadlessPaperScope, edge: paper.Point): paper.Point {
  // Pada koordinat Paper.js (Y ke bawah), normal kanan (e.y, -e.x) mengarah keluar untuk kontur CW
  // dan mengarah ke dalam untuk lubang CCW.
  return new scope.Point(edge.y, -edge.x);
}

function resolveSelfCrossings(path: paper.Path): paper.PathItem {
  const withHelper = path as unknown as { resolveCrossings?: () => paper.PathItem };
  if (typeof withHelper.resolveCrossings === 'function') {
    return withHelper.resolveCrossings();
  }
  return path.unite(path, { insert: false });
}

function extractClosedSubPaths(item: paper.PathItem): paper.Path[] {
  const result: paper.Path[] = [];
  if (item.className === 'Path') {
    const p = item as paper.Path;
    if (p.segments && p.segments.length >= 3 && Math.abs(p.area) > MIN_AREA_MM2) {
      const clone = p.clone({ insert: false });
      clone.closed = true;
      result.push(clone);
    }
    return result;
  }

  const compound = item as paper.CompoundPath;
  const children = (compound.children ?? []) as paper.Path[];
  for (const child of children) {
    if (child.segments && child.segments.length >= 3 && Math.abs(child.area) > MIN_AREA_MM2) {
      const clone = child.clone({ insert: false });
      clone.closed = true;
      result.push(clone);
    }
  }
  return result;
}

function deduplicateClosedPoints(points: paper.Point[]): paper.Point[] {
  const cleaned: paper.Point[] = [];
  for (const pt of points) {
    if (cleaned.length === 0 || pt.getDistance(cleaned[cleaned.length - 1]!) > 1e-4) {
      cleaned.push(pt);
    }
  }
  if (cleaned.length > 1 && cleaned[0]!.getDistance(cleaned[cleaned.length - 1]!) <= 1e-4) {
    cleaned.pop();
  }
  return cleaned;
}

function offsetClosedPolyline(
  scope: HeadlessPaperScope,
  sourcePath: paper.Path,
  offsetMm: number,
  expectClockwise: boolean
): paper.Path | null {
  const flat = sourcePath.clone({ insert: false });
  flat.closed = true;
  if (flat.clockwise !== expectClockwise) {
    flat.reverse();
  }
  flat.flatten(FLATTEN_TOLERANCE_MM);

  const pts = deduplicateClosedPoints(flat.segments.map((seg) => seg.point));
  if (pts.length < 3) {
    return null;
  }

  const outPoints: paper.Point[] = [];
  const count = pts.length;

  for (let i = 0; i < count; i++) {
    const prev = pts[(i - 1 + count) % count]!;
    const curr = pts[i]!;
    const next = pts[(i + 1) % count]!;

    const e1 = curr.subtract(prev);
    const e2 = next.subtract(curr);
    if (e1.length <= 1e-5 || e2.length <= 1e-5) {
      continue;
    }

    const u = e1.normalize();
    const v = e2.normalize();
    const n1 = unitOutwardNormal(scope, u);
    const n2 = unitOutwardNormal(scope, v);

    const bisectorSum = n1.add(n2);
    if (bisectorSum.length <= 1e-4) {
      outPoints.push(curr.add(n1.multiply(offsetMm)));
      outPoints.push(curr.add(n2.multiply(offsetMm)));
      continue;
    }

    const b = bisectorSum.normalize();
    const denom = b.dot(n1);
    if (denom < 0.5) {
      // Potong sudut lancip (bevel) agar huruf serif tidak menghasilkan jarum miter panjang.
      outPoints.push(curr.add(n1.multiply(offsetMm)));
      outPoints.push(curr.add(n2.multiply(offsetMm)));
    } else {
      outPoints.push(curr.add(b.multiply(offsetMm / denom)));
    }
  }

  if (outPoints.length < 3) {
    return null;
  }

  return new scope.Path({
    segments: outPoints,
    closed: true,
    insert: false,
  });
}

function collectResolvedPaths(item: paper.PathItem): paper.Path[] {
  if (item.className === 'Path') {
    const p = item as paper.Path;
    return p.segments && p.segments.length >= 3 && Math.abs(p.area) > MIN_AREA_MM2 ? [p] : [];
  }
  const compound = item as paper.CompoundPath;
  return ((compound.children ?? []) as paper.Path[]).filter(
    (child) => child.segments && child.segments.length >= 3 && Math.abs(child.area) > MIN_AREA_MM2
  );
}

function sampleHolePoints(hole: paper.Path): paper.Point[] {
  const pts: paper.Point[] = [];
  if (hole.interiorPoint) {
    pts.push(hole.interiorPoint);
  }
  const len = hole.length;
  for (const ratio of [0.15, 0.5, 0.85]) {
    const p = hole.getPointAt(len * ratio);
    if (p) {
      pts.push(p);
    }
  }
  return pts;
}

function isValidShrunkHole(
  candidate: paper.Path,
  originalHolePositive: paper.Path,
  offsetMm: number
): boolean {
  if (candidate.area >= -MIN_AREA_MM2) {
    return false;
  }

  const samples = sampleHolePoints(candidate);
  if (samples.length === 0) {
    return false;
  }

  for (const pt of samples) {
    if (!originalHolePositive.contains(pt)) {
      return false;
    }
    const nearest = originalHolePositive.getNearestPoint(pt);
    if (nearest && nearest.getDistance(pt) < offsetMm * 0.7) {
      return false;
    }
  }

  return true;
}

export function offsetPathItemOutward(
  scope: HeadlessPaperScope,
  item: paper.PathItem,
  offsetMm: number
): paper.PathItem {
  if (!Number.isFinite(offsetMm) || offsetMm <= MIN_OFFSET_MM) {
    return item;
  }

  const subPaths = extractClosedSubPaths(item);
  if (subPaths.length === 0) {
    return item;
  }

  const outerContours: paper.Path[] = [];
  const innerHoles: paper.Path[] = [];

  for (const sp of subPaths) {
    if (sp.area > 0) {
      outerContours.push(sp);
    } else {
      innerHoles.push(sp);
    }
  }

  if (outerContours.length === 0) {
    return item;
  }

  let expandedOuter: paper.PathItem | null = null;
  for (const origOuter of outerContours) {
    const baseOuter = origOuter.clone({ insert: false });
    if (!baseOuter.clockwise) {
      baseOuter.reverse();
    }

    const offsetPoly = offsetClosedPolyline(scope, baseOuter, offsetMm, true);
    let combinedOuter: paper.PathItem = baseOuter;

    if (offsetPoly) {
      const resolved = resolveSelfCrossings(offsetPoly);
      const parts = collectResolvedPaths(resolved);
      for (const part of parts) {
        if (part.area > MIN_AREA_MM2) {
          const partClone = part.clone({ insert: false });
          if (!partClone.clockwise) {
            partClone.reverse();
          }
          combinedOuter = combinedOuter.unite(partClone, { insert: false });
        }
      }
    }

    expandedOuter = expandedOuter
      ? expandedOuter.unite(combinedOuter, { insert: false })
      : combinedOuter;
  }

  if (!expandedOuter) {
    return item;
  }

  for (const origHole of innerHoles) {
    const origHolePositive = origHole.clone({ insert: false });
    if (!origHolePositive.clockwise) {
      origHolePositive.reverse();
    }

    const shrunkPoly = offsetClosedPolyline(scope, origHole, offsetMm, false);
    if (!shrunkPoly) {
      continue;
    }

    const resolved = resolveSelfCrossings(shrunkPoly);
    const parts = collectResolvedPaths(resolved);
    for (const part of parts) {
      if (!isValidShrunkHole(part, origHolePositive, offsetMm)) {
        continue;
      }
      const holeForSubtract = part.clone({ insert: false });
      if (!holeForSubtract.clockwise) {
        holeForSubtract.reverse();
      }
      expandedOuter = expandedOuter.subtract(holeForSubtract, { insert: false });
    }
  }

  return expandedOuter;
}
