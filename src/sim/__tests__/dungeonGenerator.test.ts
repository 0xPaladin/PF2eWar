import { describe, expect, it } from 'vitest';
import { createInitialGameState } from '../engine';
import {
  DungeonArchetype,
  DungeonGrid,
  DungeonLayoutOptions,
  generateDungeonLayout,
} from '../dungeonGenerator';
import {
  getUnitCenterPositions,
  isValidPosition,
  minDistanceToPolygon,
  pointInPolygon,
} from '../geometry';
import { generateProceduralScenario, MapArchetype } from '../mapGenerator';

const DUNGEON_ARCHETYPES: DungeonArchetype[] = [
  'DUNGEON_ROOMS',
  'DUNGEON_CAVERNS',
  'DUNGEON_WARREN',
  'DUNGEON_MAZE',
];

function everyFloorCellSupports2x2(floor: boolean[][]): boolean {
  const rows = floor.length;
  const cols = floor[0]?.length ?? 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (!floor[r][c]) continue;
      let inBlock = false;
      for (const [dr, dc] of [
        [0, 0],
        [0, -1],
        [-1, 0],
        [-1, -1],
      ]) {
        const r0 = r + dr;
        const c0 = c + dc;
        if (
          r0 >= 0 &&
          c0 >= 0 &&
          r0 + 1 < rows &&
          c0 + 1 < cols &&
          floor[r0][c0] &&
          floor[r0][c0 + 1] &&
          floor[r0 + 1][c0] &&
          floor[r0 + 1][c0 + 1]
        ) {
          inBlock = true;
          break;
        }
      }
      if (!inBlock) return false;
    }
  }
  return true;
}

function isConnected(floor: boolean[][]): boolean {
  const rows = floor.length;
  const cols = floor[0]?.length ?? 0;
  let total = 0;
  let start: { x: number; y: number } | null = null;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (floor[r][c]) {
        total++;
        if (!start) start = { x: c, y: r };
      }
    }
  }
  if (total === 0 || !start) return false;

  const visited = Array.from({ length: rows }, () => Array.from({ length: cols }, () => false));
  const stack = [start];
  visited[start.y][start.x] = true;
  let seen = 0;
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  while (stack.length > 0) {
    const cur = stack.pop()!;
    seen++;
    for (const [dx, dy] of dirs) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      if (!floor[ny][nx] || visited[ny][nx]) continue;
      visited[ny][nx] = true;
      stack.push({ x: nx, y: ny });
    }
  }
  return seen === total;
}

function assertDungeonInvariants(layout: ReturnType<typeof generateDungeonLayout>, count: number) {
  expect(layout.terrain.length).toBeGreaterThan(0);
  expect(layout.objectives.length).toBe(count);

  for (const poly of layout.terrain) {
    expect(poly.type).toBe('BLOCKING');
    expect(poly.points.length).toBe(4);
  }

  for (const obj of layout.objectives) {
    for (const poly of layout.terrain) {
      expect(pointInPolygon(obj.pos, poly.points)).toBe(false);
      expect(minDistanceToPolygon(obj.pos, poly.points)).toBeGreaterThanOrEqual(obj.radiusIn);
    }
  }
}

describe('Dungeon, Cavern, Warren & Maze Map Generators', () => {
  it('is deterministic per seed and distinct across seeds for all dungeon archetypes', () => {
    for (const archetype of DUNGEON_ARCHETYPES) {
      const a1 = generateProceduralScenario({
        seed: 'dungeon-seed-01',
        archetype,
        density: 'STANDARD',
        symmetry: 'ASYMMETRIC',
        objectiveCount: 3,
        deployZoneWidthIn: null,
      });
      const a2 = generateProceduralScenario({
        seed: 'dungeon-seed-01',
        archetype,
        density: 'STANDARD',
        symmetry: 'ASYMMETRIC',
        objectiveCount: 3,
        deployZoneWidthIn: null,
      });
      const b = generateProceduralScenario({
        seed: 'dungeon-seed-99',
        archetype,
        density: 'STANDARD',
        symmetry: 'ASYMMETRIC',
        objectiveCount: 3,
        deployZoneWidthIn: null,
      });

      expect(a1).toEqual(a2);
      expect(a1.terrain).not.toEqual(b.terrain);
    }
  });

  it('produces connected 3-inch-wide floor grids with valid objective clearance for all densities/counts', () => {
    const densities: DungeonLayoutOptions['density'][] = ['SPARSE', 'STANDARD', 'DENSE'];
    const counts: Array<1 | 3 | 5> = [1, 3, 5];

    for (const archetype of DUNGEON_ARCHETYPES) {
      for (const density of densities) {
        for (const objectiveCount of counts) {
          const seed = `${archetype}-${density}-${objectiveCount}`;
          const layout = generateDungeonLayout({
            archetype,
            seed,
            density,
            objectiveCount,
            widthIn: 36,
            heightIn: 24,
            deployZoneWidthIn: null,
          });

          assertDungeonInvariants(layout, objectiveCount);
          expect(isConnected(layout.grid.floor)).toBe(true);
          expect(everyFloorCellSupports2x2(layout.grid.floor)).toBe(true);

          const floorCount = layout.grid.floor.reduce(
            (sum, row) => sum + row.filter(Boolean).length,
            0
          );
          expect(floorCount).toBeGreaterThan(20);
        }
      }
    }
  });

  it('keeps all dungeon terrain inside deployment zones when enabled and allows them when disabled', () => {
    for (const archetype of DUNGEON_ARCHETYPES) {
      const withZones = generateProceduralScenario({
        seed: `zones-${archetype}`,
        archetype,
        density: 'STANDARD',
        symmetry: 'ASYMMETRIC',
        objectiveCount: 3,
        deployZoneWidthIn: 7,
      });
      expect(withZones.deployZoneWidthIn).toBe(7);
      for (const poly of withZones.terrain) {
        for (const pt of poly.points) {
          expect(pt.x).toBeGreaterThanOrEqual(7);
          expect(pt.x).toBeLessThanOrEqual(29);
          expect(pt.y).toBeGreaterThanOrEqual(0);
          expect(pt.y).toBeLessThanOrEqual(24);
        }
      }

      const noZones = generateProceduralScenario({
        seed: `zones-${archetype}`,
        archetype,
        density: 'STANDARD',
        symmetry: 'ASYMMETRIC',
        objectiveCount: 3,
        deployZoneWidthIn: null,
      });
      expect('deployZoneWidthIn' in noZones).toBe(false);
      expect(noZones.terrain.some((poly) => poly.points.some((pt) => pt.x < 7))).toBe(true);
    }
  });

  it('does not regress open-arena archetypes after adding dungeon archetypes', () => {
    const openArchetypes: MapArchetype[] = [
      'CROSSFIRE_OVERPASS',
      'SHATTERED_RUINS',
      'FORTIFIED_CENTER',
      'CORRIDOR_MAZE',
    ];
    for (const archetype of openArchetypes) {
      const scenario = generateProceduralScenario({
        seed: `open-${archetype}`,
        archetype,
        density: 'STANDARD',
        symmetry: 'ROTATIONAL_180',
        objectiveCount: 3,
      });
      expect(scenario.terrain.length).toBeGreaterThan(0);
      expect(scenario.objectives.length).toBe(3);
      expect(scenario.deployZoneWidthIn).toBe(7);
    }
  });

  it('relocates starting units to open floor on dungeon maps without deployment zones', () => {
    for (const archetype of DUNGEON_ARCHETYPES) {
      const scenario = generateProceduralScenario({
        seed: `spawn-${archetype}`,
        archetype,
        density: 'STANDARD',
        symmetry: 'ASYMMETRIC',
        objectiveCount: 3,
        deployZoneWidthIn: null,
      });
      const state = createInitialGameState({
        turnMode: 'SANDBOX',
        shuffleDecks: false,
        scenario,
      });

      for (const unit of Object.values(state.units)) {
        for (const pt of getUnitCenterPositions(unit)) {
          const check = isValidPosition(pt.pos, unit.size, unit.id, state);
          expect(check.valid, `${unit.name} at (${pt.pos.x}, ${pt.pos.y}): ${check.reason}`).toBe(
            true
          );
        }
      }
    }
  });

  it('exports a ScenarioDef grid helper shape that stays serializable', () => {
    const layout = generateDungeonLayout({
      archetype: 'DUNGEON_ROOMS',
      seed: 'serialize-check',
      density: 'STANDARD',
      objectiveCount: 3,
      widthIn: 36,
      heightIn: 24,
      deployZoneWidthIn: null,
    });
    const grid: DungeonGrid = layout.grid;
    expect(grid.cols).toBeGreaterThan(0);
    expect(grid.rows).toBeGreaterThan(0);
    expect(grid.floor.length).toBe(grid.rows);
    expect(grid.floor[0].length).toBe(grid.cols);
  });
});
