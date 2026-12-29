import { createSeededRng, randInt, shuffleWithRng } from './random';
import { ObjectiveMarker, TerrainPolygon, Vec2 } from './types';

/**
 * Dungeon/cavern grid generators.
 *
 * The room-and-corridor graph and cellular-automaton cave rules are adapted
 * from rot.js (https://github.com/ondras/rot.js), Copyright (c) 2012-now()
 * Ondrej Zara, distributed under the BSD-3-Clause license. See
 * THIRD_PARTY_NOTICES.md for the full license text.
 *
 * Unlike rot.js, these generators use the engine's injected deterministic RNG
 * instead of a global RNG/time limit, and emit inch-space TerrainPolygons that
 * preserve PF2eWar's 2-wide-cell (3") minimum passage width for miniature bases.
 */

export type DungeonArchetype = 'DUNGEON_ROOMS' | 'DUNGEON_CAVERNS';
export type DungeonDensity = 'SPARSE' | 'STANDARD' | 'DENSE';

export const DUNGEON_CELL_IN = 1.5;
const MIN_PASSAGE_CELLS = 2;
const CAVERN_BORN = [5, 6, 7, 8];
const CAVERN_SURVIVE = [4, 5, 6, 7, 8];

export interface DungeonGrid {
  cols: number;
  rows: number;
  cellIn: number;
  originX: number;
  originY: number;
  /** floor[row][col] — true means walkable floor, false means blocking rock/wall. */
  floor: boolean[][];
}

export interface DungeonRoom {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface DungeonLayoutOptions {
  archetype: DungeonArchetype;
  seed: string;
  density: DungeonDensity;
  objectiveCount: 1 | 3 | 5;
  widthIn: number;
  heightIn: number;
  deployZoneWidthIn?: number | null;
}

export interface DungeonLayout {
  grid: DungeonGrid;
  terrain: TerrainPolygon[];
  objectives: ObjectiveMarker[];
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

interface GridFrame {
  cols: number;
  rows: number;
  cellIn: number;
  originX: number;
  originY: number;
}

function computeGridFrame(
  widthIn: number,
  heightIn: number,
  deployZoneWidthIn: number | null | undefined,
  cellIn: number
): GridFrame {
  const hasDeployZones =
    deployZoneWidthIn !== null && deployZoneWidthIn !== undefined && deployZoneWidthIn > 0;
  const dz = hasDeployZones ? deployZoneWidthIn : 0;
  const availableWidth = Math.max(cellIn * 8, widthIn - 2 * dz);
  const cols = Math.max(8, Math.floor(availableWidth / cellIn));
  const rows = Math.max(6, Math.floor(heightIn / cellIn));
  const originX = hasDeployZones
    ? dz + (availableWidth - cols * cellIn) / 2
    : (widthIn - cols * cellIn) / 2;
  const originY = (heightIn - rows * cellIn) / 2;

  return {
    cols,
    rows,
    cellIn,
    originX: round2(originX),
    originY: round2(originY),
  };
}

function emptyFloor(rows: number, cols: number): boolean[][] {
  return Array.from({ length: rows }, () => Array.from({ length: cols }, () => false));
}

interface RoomWithCenter extends DungeonRoom {
  cx: number;
  cy: number;
}

function carveHorizontal(
  floor: boolean[][],
  frame: GridFrame,
  xAnchorA: number,
  xAnchorB: number,
  yAnchor: number
): void {
  const { cols, rows } = frame;
  const y = clamp(yAnchor, 1, rows - 1 - MIN_PASSAGE_CELLS);
  const x1 = clamp(Math.min(xAnchorA, xAnchorB), 1, cols - 2);
  const x2 = clamp(Math.max(xAnchorA, xAnchorB), 1, cols - 2);
  for (let x = x1; x <= x2; x++) {
    floor[y][x] = true;
    floor[y + 1][x] = true;
  }
}

function carveVertical(
  floor: boolean[][],
  frame: GridFrame,
  xAnchor: number,
  yAnchorA: number,
  yAnchorB: number
): void {
  const { cols, rows } = frame;
  const x = clamp(xAnchor, 1, cols - 1 - MIN_PASSAGE_CELLS);
  const y1 = clamp(Math.min(yAnchorA, yAnchorB), 1, rows - 2);
  const y2 = clamp(Math.max(yAnchorA, yAnchorB), 1, rows - 2);
  for (let y = y1; y <= y2; y++) {
    floor[y][x] = true;
    floor[y][x + 1] = true;
  }
}

function carveRoomConnection(
  floor: boolean[][],
  frame: GridFrame,
  a: RoomWithCenter,
  b: RoomWithCenter,
  rng: () => number
): void {
  const ax = clamp(Math.floor(a.cx - 0.5), 1, frame.cols - 1 - MIN_PASSAGE_CELLS);
  const ay = clamp(Math.floor(a.cy - 0.5), 1, frame.rows - 1 - MIN_PASSAGE_CELLS);
  const bx = clamp(Math.floor(b.cx - 0.5), 1, frame.cols - 1 - MIN_PASSAGE_CELLS);
  const by = clamp(Math.floor(b.cy - 0.5), 1, frame.rows - 1 - MIN_PASSAGE_CELLS);

  if (rng() < 0.5) {
    carveHorizontal(floor, frame, ax, bx, ay);
    carveVertical(floor, frame, bx, ay, by);
  } else {
    carveVertical(floor, frame, ax, ay, by);
    carveHorizontal(floor, frame, ax, bx, by);
  }
}

function find(parent: number[], i: number): number {
  let cur = i;
  while (parent[cur] !== cur) {
    parent[cur] = parent[parent[cur]];
    cur = parent[cur];
  }
  return cur;
}

function generateRoomsGrid(
  frame: GridFrame,
  rng: () => number,
  density: DungeonDensity,
  objectiveCount: number
): boolean[][] {
  const { cols, rows } = frame;
  const floor = emptyFloor(rows, cols);

  const target =
    density === 'SPARSE'
      ? { cols: 2, rows: 2 }
      : density === 'STANDARD'
      ? { cols: 3, rows: 2 }
      : { cols: 3, rows: 3 };

  const maxCols = Math.max(1, Math.floor(cols / 6));
  const maxRows = Math.max(1, Math.floor(rows / 4));
  let layoutCols = Math.max(1, Math.min(target.cols, maxCols));
  let layoutRows = Math.max(1, Math.min(target.rows, maxRows));

  // Ensure enough layout cells for the requested objective count.
  while (layoutCols * layoutRows < objectiveCount) {
    if (layoutRows < maxRows) {
      layoutRows++;
    } else if (layoutCols < maxCols) {
      layoutCols++;
    } else {
      break;
    }
  }

  const cellX = (idx: number) => Math.floor((idx * cols) / layoutCols);
  const cellY = (idx: number) => Math.floor((idx * rows) / layoutRows);

  const rooms: RoomWithCenter[] = [];
  for (let ly = 0; ly < layoutRows; ly++) {
    for (let lx = 0; lx < layoutCols; lx++) {
      const regionStartX = cellX(lx) + 1;
      const regionEndX = cellX(lx + 1) - 1;
      const regionStartY = cellY(ly) + 1;
      const regionEndY = cellY(ly + 1) - 1;
      const availW = regionEndX - regionStartX;
      const availH = regionEndY - regionStartY;
      if (availW < 2 || availH < 2) continue;

      const minW = Math.min(3, availW);
      const minH = Math.min(3, availH);
      const w = randInt(rng, minW, availW);
      const h = randInt(rng, minH, availH);
      const x = regionStartX + randInt(rng, 0, availW - w);
      const y = regionStartY + randInt(rng, 0, availH - h);
      rooms.push({ x, y, w, h, cx: x + w / 2, cy: y + h / 2 });
    }
  }

  for (const room of rooms) {
    for (let ry = room.y; ry < room.y + room.h; ry++) {
      for (let rx = room.x; rx < room.x + room.w; rx++) {
        floor[ry][rx] = true;
      }
    }
  }

  // Build a randomized spanning tree over the room grid, with optional loops.
  interface Edge {
    a: number;
    b: number;
  }
  const edges: Edge[] = [];
  for (let ly = 0; ly < layoutRows; ly++) {
    for (let lx = 0; lx < layoutCols; lx++) {
      const idx = ly * layoutCols + lx;
      if (lx + 1 < layoutCols) edges.push({ a: idx, b: idx + 1 });
      if (ly + 1 < layoutRows) edges.push({ a: idx, b: idx + layoutCols });
    }
  }

  const parent = Array.from({ length: layoutCols * layoutRows }, (_, i) => i);
  const loopChance = density === 'DENSE' ? 0.35 : density === 'STANDARD' ? 0.2 : 0.1;
  for (const edge of shuffleWithRng(rng, edges)) {
    const ra = find(parent, edge.a);
    const rb = find(parent, edge.b);
    const roomA = rooms[edge.a];
    const roomB = rooms[edge.b];
    if (!roomA || !roomB) continue;

    if (ra !== rb) {
      parent[ra] = rb;
      carveRoomConnection(floor, frame, roomA, roomB, rng);
    } else if (rng() < loopChance) {
      carveRoomConnection(floor, frame, roomA, roomB, rng);
    }
  }

  return floor;
}

function largestFloorComponent(floor: boolean[][]): {
  floor: boolean[][];
  size: number;
} {
  const rows = floor.length;
  const cols = floor[0].length;
  const visited = Array.from({ length: rows }, () => Array.from({ length: cols }, () => false));
  let best: Vec2[] = [];
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (!floor[r][c] || visited[r][c]) continue;
      const component: Vec2[] = [];
      const stack: Vec2[] = [{ x: c, y: r }];
      visited[r][c] = true;
      while (stack.length > 0) {
        const cur = stack.pop()!;
        component.push(cur);
        for (const [dx, dy] of dirs) {
          const nx = cur.x + dx;
          const ny = cur.y + dy;
          if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
          if (!floor[ny][nx] || visited[ny][nx]) continue;
          visited[ny][nx] = true;
          stack.push({ x: nx, y: ny });
        }
      }
      if (component.length > best.length) best = component;
    }
  }

  const result = emptyFloor(rows, cols);
  for (const cell of best) result[cell.y][cell.x] = true;
  return { floor: result, size: best.length };
}

function generateCavernGrid(
  frame: GridFrame,
  rng: () => number,
  density: DungeonDensity
): boolean[][] {
  const { cols, rows } = frame;
  const wallProb = density === 'SPARSE' ? 0.41 : density === 'STANDARD' ? 0.45 : 0.48;
  const minFloor = Math.max(24, Math.floor(cols * rows * 0.18));

  let bestFloor: boolean[][] | null = null;
  let bestSize = 0;

  for (let attempt = 0; attempt < 12; attempt++) {
    let wall = Array.from({ length: rows }, (_, r) =>
      Array.from({ length: cols }, (_, c) => {
        if (r === 0 || c === 0 || r === rows - 1 || c === cols - 1) return true;
        return rng() < wallProb;
      })
    );

    for (let iter = 0; iter < 4; iter++) {
      const next = Array.from({ length: rows }, () => Array.from({ length: cols }, () => true));
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (r === 0 || c === 0 || r === rows - 1 || c === cols - 1) {
            next[r][c] = true;
            continue;
          }
          let count = 0;
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              if (dx === 0 && dy === 0) continue;
              if (wall[r + dy][c + dx]) count++;
            }
          }
          const alive = wall[r][c];
          next[r][c] = alive
            ? CAVERN_SURVIVE.includes(count)
            : CAVERN_BORN.includes(count);
        }
      }
      wall = next;
    }

    // Keep only floor cells that belong to a 2x2 all-floor block so every
    // passage is at least 3" wide (2 grid cells), fitting 60mm bases.
    const kept = emptyFloor(rows, cols);
    for (let r = 0; r < rows - 1; r++) {
      for (let c = 0; c < cols - 1; c++) {
        if (!wall[r][c] && !wall[r][c + 1] && !wall[r + 1][c] && !wall[r + 1][c + 1]) {
          kept[r][c] = true;
          kept[r][c + 1] = true;
          kept[r + 1][c] = true;
          kept[r + 1][c + 1] = true;
        }
      }
    }

    const component = largestFloorComponent(kept);
    if (component.size > bestSize) {
      bestSize = component.size;
      bestFloor = component.floor;
    }
    if (component.size >= minFloor) {
      return component.floor;
    }
  }

  return bestFloor ?? emptyFloor(rows, cols);
}

interface ObjectiveCandidate {
  pos: Vec2;
  radiusIn: number;
}

function collectObjectiveCandidates(grid: DungeonGrid): ObjectiveCandidate[] {
  const { cols, rows, cellIn, originX, originY, floor } = grid;
  const cellCenter = (c: number, r: number): Vec2 => ({
    x: round2(originX + (c + 0.5) * cellIn),
    y: round2(originY + (r + 0.5) * cellIn),
  });

  const isFloor = (c: number, r: number): boolean =>
    c >= 0 && r >= 0 && c < cols && r < rows && floor[r][c];

  const wideCandidates: ObjectiveCandidate[] = [];
  for (let r = 1; r < rows - 1; r++) {
    for (let c = 1; c < cols - 1; c++) {
      if (!floor[r][c]) continue;
      let clear = true;
      for (let dy = -1; dy <= 1 && clear; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!isFloor(c + dx, r + dy)) {
            clear = false;
            break;
          }
        }
      }
      if (clear) wideCandidates.push({ pos: cellCenter(c, r), radiusIn: 1.5 });
    }
  }

  const mediumCandidates: ObjectiveCandidate[] = [];
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      if (floor[r][c] && floor[r][c + 1] && floor[r + 1][c] && floor[r + 1][c + 1]) {
        mediumCandidates.push({
          pos: {
            x: round2(originX + (c + 1) * cellIn),
            y: round2(originY + (r + 1) * cellIn),
          },
          radiusIn: 1.25,
        });
      }
    }
  }

  const narrowCandidates: ObjectiveCandidate[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (floor[r][c]) narrowCandidates.push({ pos: cellCenter(c, r), radiusIn: 0.5 });
    }
  }

  return [...wideCandidates, ...mediumCandidates, ...narrowCandidates];
}

function pickObjectiveCandidates(
  allCandidates: ObjectiveCandidate[],
  count: number,
  boardCenter: Vec2
): ObjectiveCandidate[] {
  if (allCandidates.length === 0) return [];

  const byTier = [
    allCandidates.filter((c) => c.radiusIn === 1.5),
    allCandidates.filter((c) => c.radiusIn === 1.25),
    allCandidates.filter((c) => c.radiusIn === 0.5),
  ];

  let pool: ObjectiveCandidate[] = [];
  for (const tier of byTier) {
    pool = [...pool, ...tier];
    if (pool.length >= count) break;
  }
  if (pool.length === 0) pool = allCandidates;

  const dist2 = (a: Vec2, b: Vec2) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
  const selected: ObjectiveCandidate[] = [];

  // Start with the candidate closest to the board center.
  let first = pool[0];
  let firstDist = Infinity;
  for (const cand of pool) {
    const d = dist2(cand.pos, boardCenter);
    if (d < firstDist) {
      firstDist = d;
      first = cand;
    }
  }
  selected.push(first);

  while (selected.length < count && selected.length < pool.length) {
    let next = pool[0];
    let bestMinDist = -1;
    for (const cand of pool) {
      if (selected.some((s) => s.pos.x === cand.pos.x && s.pos.y === cand.pos.y)) continue;
      const minDist = Math.min(...selected.map((s) => dist2(cand.pos, s.pos)));
      if (minDist > bestMinDist) {
        bestMinDist = minDist;
        next = cand;
      }
    }
    selected.push(next);
  }

  return selected;
}

function buildObjectives(grid: DungeonGrid, count: 1 | 3 | 5, boardCenter: Vec2): ObjectiveMarker[] {
  const all = collectObjectiveCandidates(grid);
  const selected = pickObjectiveCandidates(all, count, boardCenter);
  return selected
    .slice()
    .sort((a, b) => a.pos.y - b.pos.y || a.pos.x - b.pos.x)
    .map((cand, idx) => ({
      id: `obj_${idx + 1}`,
      name: count === 1 ? 'Central Objective' : `Objective ${idx + 1}`,
      pos: cand.pos,
      radiusIn: cand.radiusIn,
      controlledBy: null,
    }));
}

/**
 * Converts wall cells (floor=false) into greedy merged BLOCKING rectangles.
 * Greedy maximal rectangles keep raycast/LoS polygon counts manageable.
 */
export function wallGridToTerrain(grid: DungeonGrid, namePrefix = 'Dungeon Wall'): TerrainPolygon[] {
  const { cols, rows, cellIn, originX, originY, floor } = grid;
  const used = Array.from({ length: rows }, () => Array.from({ length: cols }, () => false));
  const polygons: TerrainPolygon[] = [];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (floor[r][c] || used[r][c]) continue;

      let c2 = c;
      while (c2 < cols && !floor[r][c2] && !used[r][c2]) c2++;

      let r2 = r + 1;
      while (r2 < rows) {
        let rowFree = true;
        for (let x = c; x < c2; x++) {
          if (floor[r2][x] || used[r2][x]) {
            rowFree = false;
            break;
          }
        }
        if (!rowFree) break;
        r2++;
      }

      for (let ry = r; ry < r2; ry++) {
        for (let rx = c; rx < c2; rx++) {
          used[ry][rx] = true;
        }
      }

      const x1 = round2(originX + c * cellIn);
      const y1 = round2(originY + r * cellIn);
      const x2 = round2(originX + c2 * cellIn);
      const y2 = round2(originY + r2 * cellIn);
      const index = polygons.length + 1;
      polygons.push({
        id: `wall_${index}`,
        name: `${namePrefix} ${index}`,
        type: 'BLOCKING',
        points: [
          { x: x1, y: y1 },
          { x: x2, y: y1 },
          { x: x2, y: y2 },
          { x: x1, y: y2 },
        ],
      });
    }
  }

  return polygons;
}

export function generateDungeonLayout(options: DungeonLayoutOptions): DungeonLayout {
  const rng = createSeededRng(options.seed);
  const frame = computeGridFrame(
    options.widthIn,
    options.heightIn,
    options.deployZoneWidthIn,
    DUNGEON_CELL_IN
  );

  const floor =
    options.archetype === 'DUNGEON_ROOMS'
      ? generateRoomsGrid(frame, rng, options.density, options.objectiveCount)
      : generateCavernGrid(frame, rng, options.density);

  const grid: DungeonGrid = { ...frame, floor };
  const terrain = wallGridToTerrain(grid);
  const objectives = buildObjectives(
    grid,
    options.objectiveCount,
    { x: options.widthIn / 2, y: options.heightIn / 2 }
  );

  return { grid, terrain, objectives };
}
