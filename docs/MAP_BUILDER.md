# Map Builder & Generator Guide

The **Map Editor (Map Maker)** workspace lets you draw terrain and objectives by hand, test Line-of-Sight, or generate reproducible seeded maps, including dungeon and cavern layouts. Every map is a `ScenarioDef` stored in your browser's `localStorage` and can be playtested in the Sandbox or exported.

> **Quick links:** [Main README](../README.md) · [Design Document](DESIGN.md)

---

## Quick Start

1. Start the app with `npm run dev` from the repository root.
2. From the Start Menu, choose **Map Editor (Map Maker)**.
3. Pick an existing map from the **Maps** dropdown, or click **Blank Map** to start from scratch.
4. Edit manually with the drawing tools, or configure the **Procedural Map Generator** and click **Generate Procedural Map**.
5. Click **Playtest Map in Sandbox** to jump straight into a match, or **Export Map (.json / .ts)** to share it.

The board is a `36" × 24"` arena rendered at `1" = 24px`. All edits are saved automatically as you work.

---

## Editor Layout

- **Left sidebar**
  - **Maps**: switch maps, create a blank map, rename or delete the active map, and toggle/configure deployment zones.
  - **Procedural Map Generator**: seed, archetype, density, objectives, symmetry, and deployment-zone options.
  - **Inspector**: appears when a terrain polygon or objective is selected; edit names, terrain type, capture radius, or delete.
  - **Playtest / Export**: launch a Sandbox match with the current map or open the export dialog.
- **Canvas toolbar**
  - Drawing tools with keyboard shortcuts, new-terrain type, grid snap, and drawing symmetry lock.
- **Canvas footer**
  - Shows board dimensions, terrain count, objective count, and a reminder that selected terrain vertices can be dragged in Select mode.

---

## Manual Map Building

### Managing maps and deployment zones

- **Blank Map** creates a new `36" × 24"` scenario with no terrain and one central objective.
- The **Deployment Zones** checkbox controls whether the scenario has left/right deployment strips. When enabled, set the width in inches (`1`–`14`, `0.5` step; defaults to `7"`).
- Deployment zones are optional. Turn them off for traditional turn-based RPG encounters or dungeon crawls. Disabling them removes `deployZoneWidthIn` from the scenario; the generated map remains fully playable.
- Deployment strips are drawn as subtle blue (west) and green (east) overlays on the canvas.
- The last remaining map cannot be deleted.
- Manual drawing tools do **not** prevent you from placing terrain inside deployment strips. If deployment zones are enabled and you want a clean staging area, draw terrain between them. The procedural generator enforces this boundary automatically.

### Tools and shortcuts

| Tool | Shortcut | Behavior |
| --- | --- | --- |
| **Select** | `V` | Select and edit terrain or objectives. |
| **Draw Box** | `R` | Click-drag a rectangular terrain piece (minimum `0.75"` per side). |
| **Draw Poly** | `P` | Click to place vertices; finish with `Enter`, the **Finish Polygon** button, or by clicking the first vertex again once you have at least 3 points. |
| **Objective** | `O` | Click to place a new objective marker. |
| **LoS Tester** | `L` | Drag attacker and defender tokens to inspect cover and blocking. |

Press `Esc` to cancel an in-progress box or polygon draft.

#### Terrain types

New terrain drawn with **Draw Box** or **Draw Poly** uses the **Draw** dropdown value, and can be changed later in the inspector:

| Type | Gameplay effect |
| --- | --- |
| **BLOCKING** | Impassable and blocks Line-of-Sight. |
| **HEAVY** | Provides Heavy Cover (`+4 DEF`). |
| **LIGHT** | Provides Light Cover (`+2 DEF`). |

#### Grid snap

Choose **Snap: Off**, **0.5"**, or **1.0"** on the toolbar. New points and edits snap to the selected increment. Coordinates are clamped to the board interior.

#### Drawing symmetry lock

The **Symmetry** toolbar dropdown applies when a new box or polygon is committed:

- **180° Rot** — also creates a copy rotated 180° around the board center.
- **Mirror X** — also creates a mirror copy across the vertical centerline.
- **Off** — draws only the original shape.

Symmetry lock applies to newly drawn terrain polygons only; it does not auto-mirror objectives or later vertex/position edits.

#### Selecting, moving, and resizing

In **Select** mode:

- Click a terrain polygon to select it. Drag its body to move it, or drag any yellow vertex handle to reshape it.
- Change its name or type (`BLOCKING`, `HEAVY`, `LIGHT`) in the inspector, or delete it.
- Click an objective to select it and drag it to reposition it. The inspector lets you rename it, adjust its capture radius (`1.5"`–`3.5"` in `0.25"` steps), or delete it.

### Line-of-Sight Tester

Select the **LoS Tester** tool (`L`) to show the ray preview against the current map:

- Drag the blue **ATK** circle and red **DEF** circle to reposition them.
- Use **LoS Ray Tester Options** to set the defender base size: Size 1 (`32mm`), Size 2 (`45mm`), or Size 3 (`60mm`).
- Ray colors indicate the result of each sampled line: green for clear, yellow for Light cover, orange for Heavy cover, and red for Blocked.
- A badge above the defender reports `BLOCKED LoS` or the cover result and DEF bonus (`+2 DEF` / `+4 DEF`).

The preview updates live whenever you move a token or edit terrain.

---

## Procedural Map Generator

The generator builds a complete `ScenarioDef` from a seed and a small set of controls, then adds it to your Maps list.

### Generator settings

| Setting | Options | Notes |
| --- | --- | --- |
| **Seed** | Any text | Same seed + same settings produces the same map. The dice button fills a random `arena-####` seed. |
| **Archetype** | 4 open-arena and 4 dungeon styles | See the archetype table below. |
| **Density** | `Sparse`, `Standard`, `Dense` | Controls terrain/room density depending on archetype. |
| **Objectives** | `1`, `3`, or `5` | Map layouts reserve space for every objective. |
| **Symmetry** | `180° Rot`, `Mirror X`, `Asymmetric` | Used by open-arena archetypes. Disabled for dungeon styles, which are always asymmetric. |
| **Deployment Zones** | Checkbox + width | Same optional `1"`–`14"` (`0.5"` step) deployment strips as manual maps. |

#### Seed behavior

- Generated scenarios receive an id derived from the seed (`proc_<sanitized-seed>`) and default names such as `Dungeon Warren [my-seed]`.
- Clicking **Generate Procedural Map** again with the same seed and archetype updates that generated map in place; changing the seed creates a new map, leaving the previous one in your library.
- You can rename a generated map afterward in the scenario name field.
- Exact reproducibility is guaranteed for the same seed, archetype, density, objective count, symmetry, deployment-zone settings, and board dimensions.

#### Deployment zones in the generator

- With deployment zones enabled, generated terrain is confined to the central playable area between the strips.
- Switching from an open-arena archetype to a dungeon archetype automatically unchecks generator deployment zones (recommended for RPG-style maps). Switching back re-enables them. You can still manually check the box for a dungeon if you want a wargame-style staging area.
- With deployment zones disabled, the generated scenario omits `deployZoneWidthIn` and uses the full `36" × 24"` board.

### Archetypes

#### Open-arena styles

Open-arena generators place movable terrain pieces (blocking structures, heavy bastions, and light scatter) with clearance around objectives. Sparse, Standard, and Dense target roughly 4, 6, and 8 terrain pieces respectively; symmetric modes place half the pieces and mirror the rest.

| Archetype | Style |
| --- | --- |
| **Crossfire Overpass** | Open arena with a rotating mix of blocking, heavy, and light cover pieces. |
| **Shattered Ruins** | Scattered ruins with a mix of blocking walls, heavy debris, and light cover. |
| **Fortified Center** | Heavy central fortification surrounded by mixed outer cover. |
| **Corridor Sector** (`CORRIDOR_MAZE`) | Long walls and lane-forming pieces that create firing corridors. |

#### Dungeon styles

Dungeon archetypes generate a grid-based floor plan, convert unwalkable cells into merged `BLOCKING` wall polygons, and place objectives in reachable open floor cells.

All dungeon styles enforce a **2-cell (`3"`) minimum passage width**, so Size 3 (`60mm`) bases can traverse the map, and every generated floor cell belongs to a `3"`-wide passage or chamber. Dungeon layouts are always asymmetric and ignore the symmetry dropdown.

| Archetype | Generation style | Density effect |
| --- | --- | --- |
| **Dungeon Rooms** | Rectangular chambers connected by corridors using a randomized spanning tree with optional loops. | Sparse / Standard / Dense changes the chamber grid and corridor/loop frequency. |
| **Dungeon Caverns** | Cellular-automaton caves filtered to `3"`-wide passages and reduced to the largest connected cavern. | Higher density produces tighter, more winding cave systems. |
| **Dungeon Warren** | Starts from a central chamber and grows additional rooms outward through short corridors. | Sparse / Standard / Dense targets roughly 5 / 7 / 10 rooms, capped by available area. |
| **Dungeon Labyrinth** | A grid of `2×2`-cell chambers with `3"` openings forming a braided maze. | Sparse adds more loops; Dense stays closer to a classic labyrinth. |

Objectives in dungeon maps are selected from reachable floor candidates with room for their capture radius, and are sorted north-to-south for predictable naming (`Objective 1`, `Objective 2`, …). Single-objective maps place the objective closest to the board center.

### Recommended workflows

**RPG encounter / dungeon crawl**

1. Pick **Dungeon Warren**, **Dungeon Rooms**, **Dungeon Caverns**, or **Dungeon Labyrinth**.
2. Keep a seed you like and choose **Standard** or **Dense**.
3. Set objectives to `1`, `3`, or `5`.
4. Leave generator **Deployment Zones** unchecked.
5. Click **Generate Procedural Map**, inspect the layout, and tweak it with **Select** if desired.
6. Click **Playtest Map in Sandbox**.

**Wargame skirmish arena**

1. Pick an open-arena archetype such as **Crossfire Overpass**.
2. Choose seed, density, `3` objectives, and symmetry (`180° Rot` or `Mirror X`).
3. Keep generator **Deployment Zones** enabled at `7"` (or adjust the width).
4. Click **Generate Procedural Map**, then **Playtest Map in Sandbox**.

---

## Playtesting, Saving, Exporting & Importing

- **Playtest Map in Sandbox** launches a custom match using the current map and the currently selected match factions.
- On dungeon maps without deployment zones, walls may cover default starting positions. When a match starts, any blocked unit (Hero or Minion model) is automatically relocated to the nearest valid open floor space so the match remains playable.
- Maps are saved automatically in `localStorage` under `pf2ewar_authoring_v1`.
- **Export Map (.json / .ts)** opens the Export & Import dialog:
  - **Export JSON → Single Map / Scenario** produces a validated `.map.json` file.
  - **Export JSON → Full Engine Bundle** includes all factions and maps.
  - **Export TypeScript → Scenario Module** generates a ready-to-use `src/data/scenario.ts` module. When deployment zones are disabled, the generated code omits the `deployZoneWidthIn` field.
  - **Import JSON** validates pasted or uploaded `.map.json` content before merging it into your library.

### Scenario data shape

Maps are plain serializable `ScenarioDef` objects, measured in inches:

```ts
interface ScenarioDef {
  id: string;
  name: string;
  widthIn: number;
  heightIn: number;
  deployZoneWidthIn?: number; // omitted or disabled = no deployment zones
  terrain: Array<{
    id: string;
    name: string;
    type: 'BLOCKING' | 'HEAVY' | 'LIGHT';
    points: Array<{ x: number; y: number }>;
  }>;
  objectives: Array<{
    id: string;
    name: string;
    pos: { x: number; y: number };
    radiusIn: number;
    controlledBy: string | null;
  }>;
  seed?: string;
}
```

---

## Implementation Reference

- `src/components/map/MapMakerView.tsx` — editor UI, canvas interactions, LoS tester, generator controls.
- `src/sim/mapGenerator.ts` — open-arena generator, archetype dispatch, symmetry helpers.
- `src/sim/dungeonGenerator.ts` — dungeon room, cavern, warren, and labyrinth generators plus grid-to-terrain conversion and objective placement.
- `src/sim/random.ts` — deterministic seeded RNG helpers.
- `src/sim/__tests__/mapGenerator.test.ts` and `src/sim/__tests__/dungeonGenerator.test.ts` — determinism, connectivity, deployment-zone, clearance, and playability tests.
- `THIRD_PARTY_NOTICES.md` — rot.js attribution for adapted dungeon-generation concepts.

Run the map tests with:

```bash
npm test
```

---

## Related Documentation

- [Main README](../README.md)
- [PF2eWar Design Document](DESIGN.md)
