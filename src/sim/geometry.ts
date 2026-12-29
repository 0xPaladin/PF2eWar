import {
  BOARD_HEIGHT_IN,
  BOARD_WIDTH_IN,
  CoverLevel,
  ForcedMoveSpec,
  GameState,
  MinionSquadUnit,
  TerrainPolygon,
  Unit,
  Vec2,
} from './types';

export function vecAdd(a: Vec2, b: Vec2): Vec2 {
  return { x: a.x + b.x, y: a.y + b.y };
}

export function vecSub(a: Vec2, b: Vec2): Vec2 {
  return { x: a.x - b.x, y: a.y - b.y };
}

export function vecScale(v: Vec2, s: number): Vec2 {
  return { x: v.x * s, y: v.y * s };
}

export function vecLen(v: Vec2): number {
  return Math.hypot(v.x, v.y);
}

export function vecDist(a: Vec2, b: Vec2): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function vecNorm(v: Vec2): Vec2 {
  const len = Math.hypot(v.x, v.y);
  if (len < 1e-9) return { x: 1, y: 0 };
  return { x: v.x / len, y: v.y / len };
}

export function getBaseDiameterIn(size: 1 | 2 | 3): number {
  if (size === 1) return 1.26; // 32mm
  if (size === 2) return 1.77; // 45mm
  return 2.36; // 60mm
}

export function getBaseRadiusIn(size: 1 | 2 | 3): number {
  return getBaseDiameterIn(size) / 2;
}

export function edgeToEdgeDistance(
  posA: Vec2,
  sizeA: 1 | 2 | 3,
  posB: Vec2,
  sizeB: 1 | 2 | 3
): number {
  return Math.max(0, vecDist(posA, posB) - getBaseRadiusIn(sizeA) - getBaseRadiusIn(sizeB));
}

export function getUnitCenterPositions(unit: Unit): { pos: Vec2; size: 1 | 2 | 3; tokenId?: string }[] {
  if (unit.kind === 'HERO') {
    if (unit.coreHp <= 0) return [];
    return [{ pos: unit.pos, size: unit.size }];
  }
  return unit.models
    .filter((m) => m.alive)
    .map((m) => ({ pos: m.pos, size: unit.size, tokenId: m.tokenId }));
}

export function unitDistanceIn(unitA: Unit, unitB: Unit): number {
  const ptsA = getUnitCenterPositions(unitA);
  const ptsB = getUnitCenterPositions(unitB);
  if (ptsA.length === 0 || ptsB.length === 0) return Infinity;
  let minD = Infinity;
  for (const a of ptsA) {
    for (const b of ptsB) {
      const d = edgeToEdgeDistance(a.pos, a.size, b.pos, b.size);
      if (d < minD) minD = d;
    }
  }
  return minD;
}

export function getUnitPrimaryPos(unit: Unit): Vec2 {
  if (unit.kind === 'HERO') return unit.pos;
  const alive = unit.models.filter((m) => m.alive);
  if (alive.length === 0) return unit.models[0]?.pos ?? { x: 0, y: 0 };
  const sum = alive.reduce((acc, m) => ({ x: acc.x + m.pos.x, y: acc.y + m.pos.y }), {
    x: 0,
    y: 0,
  });
  return { x: sum.x / alive.length, y: sum.y / alive.length };
}

export function pointInPolygon(pt: Vec2, poly: Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;

    const intersect =
      yi > pt.y !== yj > pt.y &&
      pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function pointToSegmentDistance(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-12) return vecDist(p, a);
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

export function minDistanceToPolygon(p: Vec2, poly: Vec2[]): number {
  if (pointInPolygon(p, poly)) return 0;
  let minD = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const d = pointToSegmentDistance(p, a, b);
    if (d < minD) minD = d;
  }
  return minD;
}

function orient(a: Vec2, b: Vec2, c: Vec2): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function onSegment(a: Vec2, b: Vec2, p: Vec2): boolean {
  return (
    Math.min(a.x, b.x) - 1e-9 <= p.x &&
    p.x <= Math.max(a.x, b.x) + 1e-9 &&
    Math.min(a.y, b.y) - 1e-9 <= p.y &&
    p.y <= Math.max(a.y, b.y) + 1e-9
  );
}

export function segmentsIntersect(a1: Vec2, a2: Vec2, b1: Vec2, b2: Vec2): boolean {
  const o1 = orient(a1, a2, b1);
  const o2 = orient(a1, a2, b2);
  const o3 = orient(b1, b2, a1);
  const o4 = orient(b1, b2, a2);

  if (((o1 > 0 && o2 < 0) || (o1 < 0 && o2 > 0)) && ((o3 > 0 && o4 < 0) || (o3 < 0 && o4 > 0))) {
    return true;
  }
  if (Math.abs(o1) < 1e-9 && onSegment(a1, a2, b1)) return true;
  if (Math.abs(o2) < 1e-9 && onSegment(a1, a2, b2)) return true;
  if (Math.abs(o3) < 1e-9 && onSegment(b1, b2, a1)) return true;
  if (Math.abs(o4) < 1e-9 && onSegment(b1, b2, a2)) return true;
  return false;
}

export function segmentIntersectsPolygon(a: Vec2, b: Vec2, poly: Vec2[]): boolean {
  if (pointInPolygon(a, poly) || pointInPolygon(b, poly)) return true;
  for (let i = 0; i < poly.length; i++) {
    const p1 = poly[i];
    const p2 = poly[(i + 1) % poly.length];
    if (segmentsIntersect(a, b, p1, p2)) return true;
  }
  return false;
}

export function circleIntersectsPolygon(center: Vec2, radius: number, poly: Vec2[]): boolean {
  if (pointInPolygon(center, poly)) return true;
  for (let i = 0; i < poly.length; i++) {
    const p1 = poly[i];
    const p2 = poly[(i + 1) % poly.length];
    if (pointToSegmentDistance(center, p1, p2) < radius - 1e-4) {
      return true;
    }
  }
  return false;
}

export interface LosRayResult {
  from: Vec2;
  to: Vec2;
  hit: CoverLevel;
}

export interface LosResult {
  blocked: boolean;
  cover: CoverLevel;
  coverDefBonus: number;
  rays: LosRayResult[];
}

export function evaluateLineOfSight(
  attackerPos: Vec2,
  defenderPos: Vec2,
  defenderSize: 1 | 2 | 3,
  terrain: TerrainPolygon[]
): LosResult {
  const dir = vecSub(defenderPos, attackerPos);
  const dist = vecLen(dir);
  if (dist < 1e-6) {
    return {
      blocked: false,
      cover: 'NONE',
      coverDefBonus: 0,
      rays: [{ from: attackerPos, to: defenderPos, hit: 'NONE' }],
    };
  }

  const unitDir = vecNorm(dir);
  const perp = { x: -unitDir.y, y: unitDir.x };
  const offsetDist = getBaseRadiusIn(defenderSize) * 0.6;

  const targets: Vec2[] = [
    defenderPos,
    vecAdd(defenderPos, vecScale(perp, offsetDist)),
    vecSub(defenderPos, vecScale(perp, offsetDist)),
  ];

  // Shooter can fire cleanly out of Light/Heavy cover within 1.5" of their base
  const activeTerrain = terrain.filter((poly) => {
    if (poly.type === 'BLOCKING') return true;
    return minDistanceToPolygon(attackerPos, poly.points) > 1.5;
  });

  const rays: LosRayResult[] = targets.map((targetPt) => {
    let hit: CoverLevel = 'NONE';
    for (const poly of activeTerrain) {
      if (segmentIntersectsPolygon(attackerPos, targetPt, poly.points)) {
        if (poly.type === 'BLOCKING') {
          hit = 'BLOCKED';
          break;
        }
        if (poly.type === 'HEAVY') {
          hit = 'HEAVY';
        } else if (poly.type === 'LIGHT' && hit === 'NONE') {
          hit = 'LIGHT';
        }
      }
    }
    return { from: attackerPos, to: targetPt, hit };
  });

  if (rays.every((r) => r.hit === 'BLOCKED')) {
    return { blocked: true, cover: 'BLOCKED', coverDefBonus: 0, rays };
  }

  const heavyOrBlockedCount = rays.filter(
    (r) => r.hit === 'HEAVY' || r.hit === 'BLOCKED'
  ).length;
  const anyLightOrWorse = rays.some((r) => r.hit !== 'NONE');

  if (rays[0].hit === 'HEAVY' || rays[0].hit === 'BLOCKED' || heavyOrBlockedCount >= 2) {
    return { blocked: false, cover: 'HEAVY', coverDefBonus: 4, rays };
  }
  if (anyLightOrWorse) {
    return { blocked: false, cover: 'LIGHT', coverDefBonus: 2, rays };
  }
  return { blocked: false, cover: 'NONE', coverDefBonus: 0, rays };
}

export function isWithinBoard(pos: Vec2, radius: number): boolean {
  return (
    pos.x - radius >= 0 &&
    pos.x + radius <= BOARD_WIDTH_IN &&
    pos.y - radius >= 0 &&
    pos.y + radius <= BOARD_HEIGHT_IN
  );
}

export function isValidPosition(
  pos: Vec2,
  size: 1 | 2 | 3,
  ignoreUnitId: string | null,
  state: GameState,
  ignoreBlockingTerrain = false
): { valid: boolean; reason?: string; collidedUnitId?: string } {
  const radius = getBaseRadiusIn(size);
  if (!isWithinBoard(pos, radius)) {
    return { valid: false, reason: 'Out of board bounds' };
  }

  if (!ignoreBlockingTerrain) {
    for (const poly of state.terrain) {
      if (poly.type === 'BLOCKING' && circleIntersectsPolygon(pos, radius, poly.points)) {
        return { valid: false, reason: `Blocked by ${poly.name}` };
      }
    }
  }

  for (const other of Object.values(state.units)) {
    if (other.id === ignoreUnitId) continue;
    const otherPts = getUnitCenterPositions(other);
    for (const pt of otherPts) {
      const minGap = radius + getBaseRadiusIn(pt.size);
      if (vecDist(pos, pt.pos) < minGap - 0.02) {
        return {
          valid: false,
          reason: `Overlaps ${other.name}`,
          collidedUnitId: other.id,
        };
      }
    }
  }

  return { valid: true };
}

export function computeForcedMovement(
  targetPos: Vec2,
  targetSize: 1 | 2 | 3,
  sourcePos: Vec2,
  spec: ForcedMoveSpec,
  targetUnitId: string,
  state: GameState,
  distanceReductionIn = 0
): {
  finalPos: Vec2;
  movedDistanceIn: number;
  collided: boolean;
  collidedReason?: string;
  collidedUnitId?: string;
} {
  const effectiveDist = Math.max(0, spec.distanceIn - distanceReductionIn);
  if (effectiveDist <= 0) {
    return { finalPos: targetPos, movedDistanceIn: 0, collided: false };
  }

  let dir: Vec2;
  if (spec.type === 'PUSH') {
    dir = vecNorm(vecSub(targetPos, sourcePos));
  } else if (spec.type === 'PULL') {
    dir = vecNorm(vecSub(sourcePos, targetPos));
  } else {
    // Default SLIDE perpendicular/away if not explicitly specified
    const away = vecNorm(vecSub(targetPos, sourcePos));
    dir = { x: -away.y, y: away.x };
  }

  const stepSize = 0.25;
  const steps = Math.round(effectiveDist / stepSize);
  let current = { ...targetPos };
  let moved = 0;

  for (let i = 0; i < steps; i++) {
    const next = vecAdd(current, vecScale(dir, stepSize));
    const check = isValidPosition(next, targetSize, targetUnitId, state, false);
    if (!check.valid) {
      return {
        finalPos: current,
        movedDistanceIn: moved,
        collided: true,
        collidedReason: check.reason,
        collidedUnitId: check.collidedUnitId,
      };
    }
    current = next;
    moved += stepSize;
  }

  return { finalPos: current, movedDistanceIn: moved, collided: false };
}

/**
 * Generates cohesive, non-overlapping positions for all surviving minion tokens
 * centered around `destination`.
 */
export function computeSquadMovePositions(
  squad: MinionSquadUnit,
  destination: Vec2,
  state: GameState
): { valid: boolean; positions: Record<string, Vec2>; reason?: string } {
  const alive = squad.models.filter((m) => m.alive);
  if (alive.length === 0) return { valid: false, positions: {}, reason: 'Squad eliminated' };

  const currentCenter = getUnitPrimaryPos(squad);
  const delta = vecSub(destination, currentCenter);

  // First try translating the existing formation directly
  const translated: Record<string, Vec2> = {};
  let allTranslatedValid = true;
  for (const m of alive) {
    const candidate = vecAdd(m.pos, delta);
    const check = isValidPosition(candidate, squad.size, squad.id, state);
    if (!check.valid) {
      allTranslatedValid = false;
      break;
    }
    translated[m.tokenId] = candidate;
  }
  if (allTranslatedValid) {
    return { valid: true, positions: translated };
  }

  // Fallback: pack models in rings around destination avoiding terrain and each other
  const placed: Vec2[] = [];
  const positions: Record<string, Vec2> = {};
  const spacing = getBaseDiameterIn(squad.size) + 0.3;

  const candidateOffsets: Vec2[] = [{ x: 0, y: 0 }];
  for (let ring = 1; ring <= 3; ring++) {
    const count = ring * 6;
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2;
      candidateOffsets.push({
        x: Math.cos(ang) * spacing * ring,
        y: Math.sin(ang) * spacing * ring,
      });
    }
  }

  for (const m of alive) {
    let found: Vec2 | null = null;
    for (const offset of candidateOffsets) {
      const cand = vecAdd(destination, offset);
      const check = isValidPosition(cand, squad.size, squad.id, state);
      if (!check.valid) continue;
      const overlapsPlaced = placed.some(
        (p) => vecDist(p, cand) < getBaseDiameterIn(squad.size) + 0.1
      );
      if (!overlapsPlaced) {
        found = cand;
        break;
      }
    }
    if (!found) {
      return { valid: false, positions: {}, reason: 'Insufficient space for squad formation' };
    }
    placed.push(found);
    positions[m.tokenId] = found;
  }

  return { valid: true, positions };
}
