import type paper from 'paper';
import type { HeadlessPaperScope } from './paperScope.js';

export interface HotwirePoint {
  x: number;
  y: number;
}

export interface PlanHotwireOptions {
  toleranceMm: number;
  flipY: boolean;
  boardHeightMm: number;
  returnToOrigin: boolean;
}

interface PolyBBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

interface ContourNode {
  id: number;
  shapeIndex: number;
  points: HotwirePoint[];
  bbox: PolyBBox;
  absArea: number;
  isOuter: boolean;
  parentId: number | null;
  childrenByVertex: Map<number, ChildBridgeLink[]>;
}

interface ChildBridgeLink {
  childNode: ContourNode;
  childEntryIdx: number;
}

interface BridgeCandidate {
  fromIdx: number;
  toIdx: number;
  distSq: number;
}

function computePolygonAbsArea(points: HotwirePoint[]): number {
  let sum = 0;
  const n = points.length;
  for (let i = 0; i < n; i++) {
    const a = points[i]!;
    const b = points[(i + 1) % n]!;
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) * 0.5;
}

function computeBBox(points: HotwirePoint[]): PolyBBox {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY };
}

function pointInBBox(pt: HotwirePoint, bbox: PolyBBox, pad = 1e-4): boolean {
  return (
    pt.x >= bbox.minX - pad &&
    pt.x <= bbox.maxX + pad &&
    pt.y >= bbox.minY - pad &&
    pt.y <= bbox.maxY + pad
  );
}

function pointInPolygon(pt: HotwirePoint, poly: HotwirePoint[], bbox?: PolyBBox): boolean {
  if (bbox && !pointInBBox(pt, bbox)) {
    return false;
  }
  let inside = false;
  const n = poly.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = poly[i]!.x;
    const yi = poly[i]!.y;
    const xj = poly[j]!.x;
    const yj = poly[j]!.y;
    const intersects =
      yi > pt.y !== yj > pt.y &&
      pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersects) {
      inside = !inside;
    }
  }
  return inside;
}

function orient2D(ax: number, ay: number, bx: number, by: number, cx: number, cy: number): number {
  return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
}

function onSegment(px: number, py: number, qx: number, qy: number, rx: number, ry: number): boolean {
  return (
    rx <= Math.max(px, qx) + 1e-6 &&
    rx >= Math.min(px, qx) - 1e-6 &&
    ry <= Math.max(py, qy) + 1e-6 &&
    ry >= Math.min(py, qy) - 1e-6
  );
}

function segmentsIntersect(a: HotwirePoint, b: HotwirePoint, c: HotwirePoint, d: HotwirePoint): boolean {
  if (
    Math.max(a.x, b.x) < Math.min(c.x, d.x) - 1e-6 ||
    Math.min(a.x, b.x) > Math.max(c.x, d.x) + 1e-6 ||
    Math.max(a.y, b.y) < Math.min(c.y, d.y) - 1e-6 ||
    Math.min(a.y, b.y) > Math.max(c.y, d.y) + 1e-6
  ) {
    return false;
  }

  const o1 = orient2D(a.x, a.y, b.x, b.y, c.x, c.y);
  const o2 = orient2D(a.x, a.y, b.x, b.y, d.x, d.y);
  const o3 = orient2D(c.x, c.y, d.x, d.y, a.x, a.y);
  const o4 = orient2D(c.x, c.y, d.x, d.y, b.x, b.y);

  const eps = 1e-6;
  if (((o1 > eps && o2 < -eps) || (o1 < -eps && o2 > eps)) &&
      ((o3 > eps && o4 < -eps) || (o3 < -eps && o4 > eps))) {
    return true;
  }
  if (Math.abs(o1) <= eps && onSegment(a.x, a.y, b.x, b.y, c.x, c.y)) return true;
  if (Math.abs(o2) <= eps && onSegment(a.x, a.y, b.x, b.y, d.x, d.y)) return true;
  if (Math.abs(o3) <= eps && onSegment(c.x, c.y, d.x, d.y, a.x, a.y)) return true;
  if (Math.abs(o4) <= eps && onSegment(c.x, c.y, d.x, d.y, b.x, b.y)) return true;
  return false;
}

function bridgeCrossesAnyContour(
  p: HotwirePoint,
  q: HotwirePoint,
  nodeA: ContourNode,
  idxA: number,
  nodeB: ContourNode,
  idxB: number,
  obstacles: ContourNode[]
): boolean {
  const segMinX = Math.min(p.x, q.x) - 1e-4;
  const segMaxX = Math.max(p.x, q.x) + 1e-4;
  const segMinY = Math.min(p.y, q.y) - 1e-4;
  const segMaxY = Math.max(p.y, q.y) + 1e-4;

  for (const obs of obstacles) {
    if (
      obs.bbox.maxX < segMinX ||
      obs.bbox.minX > segMaxX ||
      obs.bbox.maxY < segMinY ||
      obs.bbox.minY > segMaxY
    ) {
      continue;
    }

    const pts = obs.points;
    const n = pts.length;
    for (let m = 0; m < n; m++) {
      const mNext = (m + 1) % n;
      if (obs.id === nodeA.id && (m === idxA || mNext === idxA)) continue;
      if (obs.id === nodeB.id && (m === idxB || mNext === idxB)) continue;
      if (segmentsIntersect(p, q, pts[m]!, pts[mNext]!)) {
        return true;
      }
    }
  }
  return false;
}

function sampleIndices(length: number, maxSamples = 64): number[] {
  if (length <= maxSamples) {
    return Array.from({ length }, (_, idx) => idx);
  }
  const indices: number[] = [];
  const step = length / maxSamples;
  for (let s = 0; s < maxSamples; s++) {
    const idx = Math.min(length - 1, Math.floor(s * step));
    if (indices.length === 0 || indices[indices.length - 1] !== idx) {
      indices.push(idx);
    }
  }
  return indices;
}

function bboxMinDistSq(a: PolyBBox, b: PolyBBox): number {
  const dx = a.maxX < b.minX ? b.minX - a.maxX : b.maxX < a.minX ? a.minX - b.maxX : 0;
  const dy = a.maxY < b.minY ? b.minY - a.maxY : b.maxY < a.minY ? a.minY - b.maxY : 0;
  return dx * dx + dy * dy;
}

function findBestBridgeBetween(
  nodeA: ContourNode,
  nodeB: ContourNode,
  obstacles: ContourNode[],
  mode: 'intra-wall' | 'inter-island',
  groupOuter?: ContourNode,
  groupHoles?: ContourNode[]
): BridgeCandidate {
  const idxA = sampleIndices(nodeA.points.length, 64);
  const idxB = sampleIndices(nodeB.points.length, 64);

  let bestValid: BridgeCandidate | null = null;
  let bestUnobstructed: BridgeCandidate | null = null;
  let bestAny: BridgeCandidate = { fromIdx: 0, toIdx: 0, distSq: Infinity };

  for (const i of idxA) {
    const p = nodeA.points[i]!;
    for (const j of idxB) {
      const q = nodeB.points[j]!;
      const dx = p.x - q.x;
      const dy = p.y - q.y;
      const distSq = dx * dx + dy * dy;

      if (distSq < bestAny.distSq) {
        bestAny = { fromIdx: i, toIdx: j, distSq };
      }
      if (bestValid && distSq >= bestValid.distSq) {
        continue;
      }

      if (bridgeCrossesAnyContour(p, q, nodeA, i, nodeB, j, obstacles)) {
        continue;
      }

      if (!bestUnobstructed || distSq < bestUnobstructed.distSq) {
        bestUnobstructed = { fromIdx: i, toIdx: j, distSq };
      }

      if (distSq < 1e-4) {
        bestValid = { fromIdx: i, toIdx: j, distSq };
        continue;
      }

      const mid = { x: (p.x + q.x) * 0.5, y: (p.y + q.y) * 0.5 };
      if (mode === 'intra-wall') {
        const insideOuter = groupOuter ? pointInPolygon(mid, groupOuter.points, groupOuter.bbox) : true;
        const outsideHoles = groupHoles
          ? groupHoles.every((h) => !pointInPolygon(mid, h.points, h.bbox))
          : true;
        if (insideOuter && outsideHoles) {
          bestValid = { fromIdx: i, toIdx: j, distSq };
        }
      } else {
        const outsideBoth =
          !pointInPolygon(mid, nodeA.points, nodeA.bbox) &&
          !pointInPolygon(mid, nodeB.points, nodeB.bbox);
        if (outsideBoth) {
          bestValid = { fromIdx: i, toIdx: j, distSq };
        }
      }
    }
  }

  return bestValid ?? bestUnobstructed ?? bestAny;
}

function connectNodesWithPrimMst(
  nodes: ContourNode[],
  rootNode: ContourNode,
  obstacles: ContourNode[],
  mode: 'intra-wall' | 'inter-island',
  groupOuter?: ContourNode,
  groupHoles?: ContourNode[]
): void {
  if (nodes.length <= 1) return;

  const connected = new Set<number>([rootNode.id]);
  const remaining = new Map<number, ContourNode>();
  for (const n of nodes) {
    if (n.id !== rootNode.id) {
      remaining.set(n.id, n);
    }
  }

  while (remaining.size > 0) {
    let bestFrom: ContourNode | null = null;
    let bestTo: ContourNode | null = null;
    let bestBridge: BridgeCandidate | null = null;

    for (const fromNode of nodes) {
      if (!connected.has(fromNode.id)) continue;
      for (const toNode of remaining.values()) {
        const lbDistSq = bboxMinDistSq(fromNode.bbox, toNode.bbox);
        if (bestBridge && lbDistSq >= bestBridge.distSq) {
          continue;
        }
        const cand = findBestBridgeBetween(
          fromNode,
          toNode,
          obstacles,
          mode,
          groupOuter,
          groupHoles
        );
        if (!bestBridge || cand.distSq < bestBridge.distSq) {
          bestBridge = cand;
          bestFrom = fromNode;
          bestTo = toNode;
        }
      }
    }

    if (!bestFrom || !bestTo || !bestBridge) break;

    const links = bestFrom.childrenByVertex.get(bestBridge.fromIdx) ?? [];
    links.push({
      childNode: bestTo,
      childEntryIdx: bestBridge.toIdx,
    });
    bestFrom.childrenByVertex.set(bestBridge.fromIdx, links);

    connected.add(bestTo.id);
    remaining.delete(bestTo.id);
  }
}

function walkComponentEulerian(
  node: ContourNode,
  entryIdx: number,
  out: HotwirePoint[]
): void {
  const pts = node.points;
  const n = pts.length;
  if (n === 0) return;

  const emitVertexAndChildren = (vertexIdx: number) => {
    const vertexPt = pts[vertexIdx]!;
    out.push({ x: vertexPt.x, y: vertexPt.y });

    const children = node.childrenByVertex.get(vertexIdx);
    if (children && children.length > 0) {
      for (const link of children) {
        walkComponentEulerian(link.childNode, link.childEntryIdx, out);
        // Keluar kembali menyusuri jalur jembatan yang sama tepat ke titik induk.
        out.push({ x: vertexPt.x, y: vertexPt.y });
      }
    }
  };

  emitVertexAndChildren(entryIdx);
  for (let step = 1; step < n; step++) {
    emitVertexAndChildren((entryIdx + step) % n);
  }
  const closePt = pts[entryIdx]!;
  out.push({ x: closePt.x, y: closePt.y });
}

function deduplicatePoints(points: HotwirePoint[], minDistMm = 0.02): HotwirePoint[] {
  const result: HotwirePoint[] = [];
  const minDistSq = minDistMm * minDistMm;
  for (const pt of points) {
    const prev = result[result.length - 1];
    if (!prev || (pt.x - prev.x) * (pt.x - prev.x) + (pt.y - prev.y) * (pt.y - prev.y) >= minDistSq) {
      result.push(pt);
    }
  }
  return result;
}

export function planHotwireContinuousPath(
  scope: HeadlessPaperScope,
  svgPathDataListMm: string[],
  options: PlanHotwireOptions
): HotwirePoint[] {
  const tolerance = Math.max(0.02, options.toleranceMm || 0.2);
  const allNodes: ContourNode[] = [];
  const nodesByShape = new Map<number, ContourNode[]>();
  let nextId = 1;

  for (let shapeIdx = 0; shapeIdx < svgPathDataListMm.length; shapeIdx++) {
    const pathDataMm = svgPathDataListMm[shapeIdx];
    if (!pathDataMm || pathDataMm.trim().length === 0) continue;

    const compound = new scope.CompoundPath(pathDataMm);
    const rawContours = compound.children
      ? ([...compound.children] as paper.Path[])
      : ([compound] as unknown as paper.Path[]);

    const shapeNodes: ContourNode[] = [];
    for (const c of rawContours) {
      if (!c.segments || c.segments.length < 2 || c.length <= 0.05) continue;
      const cloned = c.clone({ insert: false });
      cloned.flatten(tolerance);

      const rawPts = cloned.segments.map((s) => ({
        x: s.point.x,
        y: options.flipY ? options.boardHeightMm - s.point.y : s.point.y,
      }));
      const cleanPts = deduplicatePoints(rawPts, 0.05);
      if (cleanPts.length > 2) {
        const first = cleanPts[0]!;
        const last = cleanPts[cleanPts.length - 1]!;
        if (Math.hypot(first.x - last.x, first.y - last.y) < 0.05) {
          cleanPts.pop();
        }
      }
      if (cleanPts.length < 3) continue;

      const node: ContourNode = {
        id: nextId++,
        shapeIndex: shapeIdx,
        points: cleanPts,
        bbox: computeBBox(cleanPts),
        absArea: computePolygonAbsArea(cleanPts),
        isOuter: true,
        parentId: null,
        childrenByVertex: new Map(),
      };
      shapeNodes.push(node);
    }

    if (shapeNodes.length === 0) continue;

    // Urutkan dari luas terbesar agar parent luar selalu berada sebelum lubang dalamnya.
    shapeNodes.sort((a, b) => b.absArea - a.absArea);
    for (let i = 0; i < shapeNodes.length; i++) {
      const child = shapeNodes[i]!;
      const probe = child.points[0]!;
      let depth = 0;
      let outerAnchorId: number | null = null;
      for (let j = 0; j < i; j++) {
        const candidateParent = shapeNodes[j]!;
        if (pointInPolygon(probe, candidateParent.points, candidateParent.bbox)) {
          depth++;
          if (candidateParent.isOuter) {
            outerAnchorId = candidateParent.id;
          }
        }
      }
      child.isOuter = depth % 2 === 0;
      child.parentId = child.isOuter ? null : outerAnchorId;
    }

    for (const n of shapeNodes) {
      allNodes.push(n);
    }
    nodesByShape.set(shapeIdx, shapeNodes);
  }

  if (allNodes.length === 0) {
    return [];
  }

  // 1. Hubungkan setiap kontur luar dengan lubang-lubang dalamnya via MST bebas tabrakan.
  const outerNodes: ContourNode[] = [];
  for (const shapeNodes of nodesByShape.values()) {
    const outersInShape = shapeNodes.filter((n) => n.isOuter);
    for (const outer of outersInShape) {
      outerNodes.push(outer);
      const holes = shapeNodes.filter((n) => !n.isOuter && n.parentId === outer.id);
      if (holes.length > 0) {
        const groupNodes = [outer, ...holes];
        connectNodesWithPrimMst(groupNodes, outer, groupNodes, 'intra-wall', outer, holes);
      }
    }

    // Pengaman bila ada kontur bertingkat tanpa outer langsung
    const orphanHoles = shapeNodes.filter(
      (n) => !n.isOuter && (n.parentId === null || !outersInShape.some((o) => o.id === n.parentId))
    );
    if (orphanHoles.length > 0 && outersInShape.length > 0) {
      const fallbackOuter = outersInShape[0]!;
      connectNodesWithPrimMst(
        [fallbackOuter, ...orphanHoles],
        fallbackOuter,
        shapeNodes,
        'intra-wall',
        fallbackOuter,
        orphanHoles
      );
    }
  }

  if (outerNodes.length === 0) {
    return [];
  }

  // 2. Pilih titik awal paling dekat ke origin Kiri Bawah (0, 0).
  let rootOuter = outerNodes[0]!;
  let rootStartIdx = 0;
  let bestOriginDistSq = Infinity;
  for (const outer of outerNodes) {
    for (let i = 0; i < outer.points.length; i++) {
      const pt = outer.points[i]!;
      const dSq = pt.x * pt.x + pt.y * pt.y;
      if (dSq < bestOriginDistSq) {
        bestOriginDistSq = dSq;
        rootOuter = outer;
        rootStartIdx = i;
      }
    }
  }

  // 3. Hubungkan antar kata / pulau (outerContours) menggunakan Prim's MST lewat celah kosong.
  if (outerNodes.length > 1) {
    connectNodesWithPrimMst(outerNodes, rootOuter, outerNodes, 'inter-island');
  }

  // 4. Telusuri seluruh lintasan kontinu tunggal DFS Eulerian.
  const plannedPoints: HotwirePoint[] = [];
  walkComponentEulerian(rootOuter, rootStartIdx, plannedPoints);

  if (options.returnToOrigin) {
    plannedPoints.push({ x: 0, y: 0 });
  }

  return deduplicatePoints(plannedPoints, 0.02);
}
