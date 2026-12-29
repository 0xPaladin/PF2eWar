import { generateDungeonLayout, type DungeonArchetype } from './dungeonGenerator';
import { minDistanceToPolygon, pointInPolygon, vecDist } from './geometry';
import { createSeededRng } from './random';
import {
  BOARD_HEIGHT_IN,
  BOARD_WIDTH_IN,
  ObjectiveMarker,
  ScenarioDef,
  TerrainPolygon,
  Vec2,
} from './types';

export { createSeededRng } from './random';

export type MapArchetype =
  | 'CROSSFIRE_OVERPASS'
  | 'SHATTERED_RUINS'
  | 'FORTIFIED_CENTER'
  | 'CORRIDOR_MAZE'
  | 'DUNGEON_ROOMS'
  | 'DUNGEON_CAVERNS'
  | 'DUNGEON_WARREN'
  | 'DUNGEON_MAZE';
export type MapDensity = 'SPARSE' | 'STANDARD' | 'DENSE';
export type MapSymmetry = 'ROTATIONAL_180' | 'MIRROR_X' | 'ASYMMETRIC';

export interface MapGeneratorOptions {
  seed: string;
  name?: string;
  archetype: MapArchetype;
  density: MapDensity;
  symmetry: MapSymmetry;
  objectiveCount: 1 | 3 | 5;
  widthIn?: number;
  heightIn?: number;
  /** `null` or `0` disables deployment zones; omitted defaults to 7". */
  deployZoneWidthIn?: number | null;
}

function roundCoord(val: number): number {
  return Math.round(val * 4) / 4;
}

function makeRectPoints(cx: number, cy: number, w: number, h: number): Vec2[] {
  const hw = w / 2;
  const hh = h / 2;
  return [
    { x: roundCoord(cx - hw), y: roundCoord(cy - hh) },
    { x: roundCoord(cx + hw), y: roundCoord(cy - hh) },
    { x: roundCoord(cx + hw), y: roundCoord(cy + hh) },
    { x: roundCoord(cx - hw), y: roundCoord(cy + hh) },
  ];
}

export function mirrorPolygon(
  poly: TerrainPolygon,
  symmetry: MapSymmetry,
  widthIn = BOARD_WIDTH_IN,
  heightIn = BOARD_HEIGHT_IN
): TerrainPolygon | null {
  if (symmetry === 'ASYMMETRIC') return null;

  const mirroredPoints = poly.points.map((p) => {
    if (symmetry === 'MIRROR_X') {
      return { x: roundCoord(widthIn - p.x), y: roundCoord(p.y) };
    }
    return { x: roundCoord(widthIn - p.x), y: roundCoord(heightIn - p.y) };
  });

  // Preserve clockwise/counter-clockwise winding consistency on MIRROR_X
  if (symmetry === 'MIRROR_X') {
    mirroredPoints.reverse();
  }

  return {
    id: `${poly.id}_mirror`,
    name: `${poly.name} (Mirror)`,
    type: poly.type,
    points: mirroredPoints,
  };
}

function polygonBounds(points: Vec2[]): { minX: number; maxX: number; minY: number; maxY: number } {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, maxX, minY, maxY };
}

function minPolygonToPolygonDist(a: Vec2[], b: Vec2[]): number {
  let minD = Infinity;
  for (const p of a) {
    if (pointInPolygon(p, b)) return 0;
    const d = minDistanceToPolygon(p, b);
    if (d < minD) minD = d;
  }
  for (const p of b) {
    if (pointInPolygon(p, a)) return 0;
    const d = minDistanceToPolygon(p, a);
    if (d < minD) minD = d;
  }
  return minD;
}

function buildObjectives(
  count: 1 | 3 | 5,
  widthIn: number,
  heightIn: number
): ObjectiveMarker[] {
  const cx = roundCoord(widthIn / 2);
  const cy = roundCoord(heightIn / 2);

  if (count === 1) {
    return [
      { id: 'obj_center', name: 'Central Objective', pos: { x: cx, y: cy }, radiusIn: 2.5, controlledBy: null },
    ];
  }

  if (count === 3) {
    return [
      { id: 'obj_north', name: 'North Beacon', pos: { x: cx, y: roundCoord(heightIn * 0.2) }, radiusIn: 2.0, controlledBy: null },
      { id: 'obj_center', name: 'Central Objective', pos: { x: cx, y: cy }, radiusIn: 2.0, controlledBy: null },
      { id: 'obj_south', name: 'South Beacon', pos: { x: cx, y: roundCoord(heightIn * 0.8) }, radiusIn: 2.0, controlledBy: null },
    ];
  }

  return [
    { id: 'obj_center', name: 'Central Objective', pos: { x: cx, y: cy }, radiusIn: 2.0, controlledBy: null },
    { id: 'obj_nw', name: 'North-West Relay', pos: { x: roundCoord(widthIn * 0.34), y: roundCoord(heightIn * 0.22) }, radiusIn: 1.8, controlledBy: null },
    { id: 'obj_se', name: 'South-East Relay', pos: { x: roundCoord(widthIn * 0.66), y: roundCoord(heightIn * 0.78) }, radiusIn: 1.8, controlledBy: null },
    { id: 'obj_sw', name: 'South-West Relay', pos: { x: roundCoord(widthIn * 0.34), y: roundCoord(heightIn * 0.78) }, radiusIn: 1.8, controlledBy: null },
    { id: 'obj_ne', name: 'North-East Relay', pos: { x: roundCoord(widthIn * 0.66), y: roundCoord(heightIn * 0.22) }, radiusIn: 1.8, controlledBy: null },
  ];
}

function canPlacePolygon(
  candidate: TerrainPolygon,
  existing: TerrainPolygon[],
  objectives: ObjectiveMarker[],
  widthIn: number,
  heightIn: number,
  deployZoneWidthIn: number,
  minClearance = 2.2
): boolean {
  const b = polygonBounds(candidate.points);
  if (
    b.minX < deployZoneWidthIn + 0.75 ||
    b.maxX > widthIn - deployZoneWidthIn - 0.75 ||
    b.minY < 0.75 ||
    b.maxY > heightIn - 0.75
  ) {
    return false;
  }

  for (const obj of objectives) {
    const d = minDistanceToPolygon(obj.pos, candidate.points);
    const reqDist = candidate.type === 'BLOCKING' ? obj.radiusIn + 0.75 : obj.radiusIn * 0.6;
    if (d < reqDist) return false;
  }

  for (const other of existing) {
    if (minPolygonToPolygonDist(candidate.points, other.points) < minClearance) {
      return false;
    }
  }

  return true;
}

const ARCHETYPE_NAMES: Record<MapArchetype, string> = {
  CROSSFIRE_OVERPASS: 'Crossfire Overpass',
  SHATTERED_RUINS: 'Shattered Ruins',
  FORTIFIED_CENTER: 'Fortified Compound',
  CORRIDOR_MAZE: 'Corridor Sector',
  DUNGEON_ROOMS: 'Dungeon Chambers',
  DUNGEON_CAVERNS: 'Cavern Network',
  DUNGEON_WARREN: 'Dungeon Warren',
  DUNGEON_MAZE: 'Dungeon Labyrinth',
};

const DUNGEON_ARCHETYPES: ReadonlySet<MapArchetype> = new Set<MapArchetype>([
  'DUNGEON_ROOMS',
  'DUNGEON_CAVERNS',
  'DUNGEON_WARREN',
  'DUNGEON_MAZE',
]);

export function isDungeonMapArchetype(archetype: MapArchetype): archetype is DungeonArchetype {
  return DUNGEON_ARCHETYPES.has(archetype);
}

export function generateProceduralScenario(options: MapGeneratorOptions): ScenarioDef {
  const widthIn = options.widthIn ?? BOARD_WIDTH_IN;
  const heightIn = options.heightIn ?? BOARD_HEIGHT_IN;
  const requestedDeploy = options.deployZoneWidthIn;
  const hasDeployZones =
    requestedDeploy !== null && (requestedDeploy === undefined || requestedDeploy > 0);
  const deployZoneWidthIn = hasDeployZones ? requestedDeploy ?? 7 : 0;
  const sanitizedSeed = options.seed.trim() || 'arena';
  const scenarioId = `proc_${sanitizedSeed.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;
  const scenarioName =
    options.name?.trim() || `${ARCHETYPE_NAMES[options.archetype]} [${sanitizedSeed}]`;

  if (isDungeonMapArchetype(options.archetype)) {
    const layout = generateDungeonLayout({
      archetype: options.archetype,
      seed: options.seed,
      density: options.density,
      objectiveCount: options.objectiveCount,
      widthIn,
      heightIn,
      deployZoneWidthIn: hasDeployZones ? deployZoneWidthIn : null,
    });
    return {
      id: scenarioId,
      name: scenarioName,
      widthIn,
      heightIn,
      ...(hasDeployZones ? { deployZoneWidthIn } : {}),
      terrain: layout.terrain,
      objectives: layout.objectives,
      seed: sanitizedSeed,
    };
  }

  const rng = createSeededRng(options.seed);

  const objectives = buildObjectives(options.objectiveCount, widthIn, heightIn);
  const terrain: TerrainPolygon[] = [];

  const targetCount =
    options.density === 'SPARSE' ? 4 : options.density === 'STANDARD' ? 6 : 8;
  const isSymmetric = options.symmetry !== 'ASYMMETRIC';
  const primarySlots = isSymmetric ? Math.ceil(targetCount / 2) : targetCount;

  const playMinX = deployZoneWidthIn + 1.8;
  const playMaxX = isSymmetric ? widthIn / 2 - 1.4 : widthIn - deployZoneWidthIn - 1.8;

  const chooseType = (idx: number): TerrainPolygon['type'] => {
    const r = rng();
    if (options.archetype === 'CORRIDOR_MAZE') {
      return r < 0.55 ? 'BLOCKING' : r < 0.8 ? 'HEAVY' : 'LIGHT';
    }
    if (options.archetype === 'FORTIFIED_CENTER') {
      return idx === 0 ? 'HEAVY' : r < 0.35 ? 'BLOCKING' : r < 0.75 ? 'HEAVY' : 'LIGHT';
    }
    if (options.archetype === 'SHATTERED_RUINS') {
      return r < 0.25 ? 'BLOCKING' : r < 0.65 ? 'HEAVY' : 'LIGHT';
    }
    // CROSSFIRE_OVERPASS
    return idx % 3 === 0 ? 'BLOCKING' : idx % 3 === 1 ? 'HEAVY' : 'LIGHT';
  };

  const labelFor = (type: TerrainPolygon['type'], idx: number): string => {
    if (type === 'BLOCKING') return `Blocking Structure ${idx + 1}`;
    if (type === 'HEAVY') return `Heavy Bastion ${idx + 1}`;
    return `Light Scatter ${idx + 1}`;
  };

  let placedPrimary = 0;
  let attempts = 0;

  while (placedPrimary < primarySlots && attempts < 180) {
    attempts++;
    const type = chooseType(placedPrimary);

    let w = 1.6 + rng() * 1.4;
    let h = 2.0 + rng() * 2.2;
    if (options.archetype === 'CORRIDOR_MAZE') {
      if (rng() < 0.5) {
        w = 3.2 + rng() * 1.6;
        h = 1.2 + rng() * 0.6;
      } else {
        w = 1.2 + rng() * 0.6;
        h = 3.2 + rng() * 1.6;
      }
    } else if (type === 'LIGHT') {
      w = 2.2 + rng() * 1.6;
      h = 1.2 + rng() * 0.8;
    }

    const cx = playMinX + rng() * Math.max(1, playMaxX - playMinX);
    const cy = 2.2 + rng() * (heightIn - 4.4);

    // Ensure symmetric halves don't cross center line awkwardly
    if (isSymmetric && cx + w / 2 > widthIn / 2 - 0.6) {
      continue;
    }

    const poly: TerrainPolygon = {
      id: `proc_${placedPrimary + 1}`,
      name: labelFor(type, placedPrimary),
      type,
      points: makeRectPoints(cx, cy, w, h),
    };

    if (!canPlacePolygon(poly, terrain, objectives, widthIn, heightIn, deployZoneWidthIn)) {
      continue;
    }

    const mirrored = mirrorPolygon(poly, options.symmetry, widthIn, heightIn);
    if (mirrored) {
      if (
        !canPlacePolygon(mirrored, [...terrain, poly], objectives, widthIn, heightIn, deployZoneWidthIn, 1.8)
      ) {
        continue;
      }
      terrain.push(poly, mirrored);
    } else {
      terrain.push(poly);
    }
    placedPrimary++;
  }

  // Ensure objectives don't accidentally overlap each other in distance checks
  const validObjectives = objectives.filter(
    (o, idx) => objectives.findIndex((other) => vecDist(o.pos, other.pos) < 0.1) === idx
  );

  return {
    id: scenarioId,
    name: scenarioName,
    widthIn,
    heightIn,
    ...(hasDeployZones ? { deployZoneWidthIn } : {}),
    terrain,
    objectives: validObjectives,
    seed: sanitizedSeed,
  };
}
