import type paper from 'paper';
import type { HeadlessPaperScope } from './paperScope.js';

const MIN_CONTOUR_AREA_MM2 = 1e-4;

function extractClosedSubPaths(scope: HeadlessPaperScope, rawPathData: string): paper.Path[] {
  const compound = new scope.CompoundPath(rawPathData);
  const rawChildren = compound.children
    ? ([...compound.children] as paper.Path[])
    : ([compound] as unknown as paper.Path[]);

  const validPaths: paper.Path[] = [];
  for (const child of rawChildren) {
    if (!child.segments || child.segments.length < 2) {
      continue;
    }
    const clone = child.clone({ insert: false });
    clone.closed = true;
    if (Math.abs(clone.area) <= MIN_CONTOUR_AREA_MM2) {
      continue;
    }
    if (!clone.clockwise) {
      clone.reverse();
    }
    validPaths.push(clone);
  }

  compound.remove();
  return validPaths;
}

function sampleInteriorTestPoints(path: paper.Path): paper.Point[] {
  const totalLen = path.length;
  if (totalLen <= 1e-5) {
    return path.firstSegment ? [path.firstSegment.point] : [];
  }
  const ratios = [0.13, 0.47, 0.81];
  const pts: paper.Point[] = [];
  for (const r of ratios) {
    const pt = path.getPointAt(totalLen * r);
    if (pt) {
      pts.push(pt);
    }
  }
  return pts.length > 0 ? pts : [path.firstSegment.point];
}

function isStrictlyContainedIn(inner: paper.Path, outer: paper.Path): boolean {
  if (!outer.bounds.expand(0.05).contains(inner.bounds)) {
    return false;
  }
  if (outer.getCrossings(inner).length > 0) {
    return false;
  }
  const samples = sampleInteriorTestPoints(inner);
  let insideVotes = 0;
  for (const pt of samples) {
    if (outer.contains(pt)) {
      insideVotes++;
    }
  }
  return insideVotes >= Math.ceil(samples.length / 2);
}

// Menormalkan arah winding lubang dalam huruf (A, B, D, O, 8, dll.) sekaligus menyatukan
// stroke internal yang saling bertumpuk pada satu glyph tanpa melubangi area persilangan.
export function normalizeGlyphSvgPath(
  scope: HeadlessPaperScope,
  rawPathData: string
): paper.PathItem | null {
  if (!rawPathData || rawPathData.trim().length === 0) {
    return null;
  }

  const paths = extractClosedSubPaths(scope, rawPathData);
  if (paths.length === 0) {
    return null;
  }

  if (paths.length === 1) {
    const single = paths[0]!;
    return single.unite(single, { insert: false });
  }

  paths.sort((a, b) => Math.abs(b.area) - Math.abs(a.area));

  const depths = paths.map((candidate, idx) => {
    let depth = 0;
    for (let i = 0; i < idx; i++) {
      if (isStrictlyContainedIn(candidate, paths[i]!)) {
        depth++;
      }
    }
    return depth;
  });

  const maxDepth = Math.max(...depths);
  let accumulated: paper.PathItem | null = null;

  for (let level = 0; level <= maxDepth; level++) {
    for (let i = 0; i < paths.length; i++) {
      if (depths[i] !== level) {
        continue;
      }
      const current = paths[i]!;
      if (level % 2 === 0) {
        accumulated = accumulated
          ? accumulated.unite(current, { insert: false })
          : current.unite(current, { insert: false });
      } else if (accumulated) {
        accumulated = accumulated.subtract(current, { insert: false });
      }
    }
  }

  return accumulated;
}

export function countContoursAndHoles(item: paper.PathItem): {
  outerContours: number;
  innerHoles: number;
} {
  if (item.className === 'Path') {
    const single = item as paper.Path;
    return Math.abs(single.area) > MIN_CONTOUR_AREA_MM2
      ? { outerContours: 1, innerHoles: 0 }
      : { outerContours: 0, innerHoles: 0 };
  }

  const compound = item as paper.CompoundPath;
  const children = (compound.children ?? []) as paper.Path[];
  let outerContours = 0;
  let innerHoles = 0;

  for (const child of children) {
    if (Math.abs(child.area) <= MIN_CONTOUR_AREA_MM2) {
      continue;
    }
    if (child.area > 0) {
      outerContours++;
    } else {
      innerHoles++;
    }
  }

  // Bila seluruh CompoundPath memiliki orientasi terbalik, tukar hitungan berdasarkan mayoritas luas.
  if (outerContours === 0 && innerHoles > 0) {
    return { outerContours: innerHoles, innerHoles: 0 };
  }

  return { outerContours, innerHoles };
}
