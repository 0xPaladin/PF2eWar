# PF2eWar

An open-source, setting-agnostic 2D tactical skirmish wargame engine powered by behind-the-curtain Pathfinder 2e benchmark math, modular slot loadouts, and ablative gear degradation. **PF2eWar** serves as the core open-source simulation and tabletop sandbox engine behind projects such as *Untold Resurgence*.

---

## Core Features

- **Behind-the-Curtain PF2e Benchmark Math (`Levels 2–10`)**
  Unit stats, armor classes, weapon profiles, saving throws, and area effects are grounded in Pathfinder 2e `Table 2–2` through `Table 2–12` Row × Column scaling without exposing raw tabletop creation tables during gameplay.
- **Modular Hero Loadouts & 3-Stage Ablative Gear Degradation**
  Heroes equip modular cards across typed slots (`Offense`, `Defense`, `Mobility`, `Core`) alongside protected `Backpack` reserves. Every equipped card follows a `INTACT -> DAMAGED -> SHATTERED` lifecycle: Heroes can sacrifice gear durability to absorb hits, Overclock intact modules for burst output, Field-Swap reserves, or Field-Repair offline systems.
- **Asymmetric Unit Hierarchy (Heroes vs. Minion Support Teams)**
  Heroes track individual Core HP, degradable card stacks, and `4"` Tether Auras. Minion Support Teams operate on fixed single-card datasheets with shared segmented HP pools, losing physical board tokens and combined volley scaling as segments are depleted.
- **3-Action Economy (`◆ ◆ ◆`) + Reactions (`↺`) & Instant Command Deck**
  Round-based alternating activations with 3 action pips per unit, 1 reactive Reaction (`↺`) per round, and a shared Momentum (`M`) economy powering a Tactical Command Instant Deck.
- **Interactive 2D HTML5 Canvas Tabletop (`1" = 24px`)**
  Continuous free-measurement 2D arena (`36" × 24"`) with circular bases (`32mm / 45mm / 60mm`), multi-ray Line-of-Sight raycasting, directional Cover (`Light +2 DEF`, `Heavy +4 DEF`, `Blocking`), objective control zones, and kinetic Forced Movement (`Push`, `Pull`, `Slide`) with collision damage.
- **Strict & Sandbox Modes + `2d10` Roll Tester**
  Switch live between `Strict` alternating turns and `Sandbox` free-testing mode, or override `2d10` dice faces (`Miss`, `Solid Hit`, `Breach Crit`) in the top bar to test edge cases deterministically.
- **Faction Studio (Force Builder)**
  Author factions, Hero chassis, slot & backpack loadouts, Minion squads, Gear cards, and Instant cards directly in the browser. Custom content persists automatically in `localStorage`.
- **Map Maker & Seeded Procedural Arenas**
  Draw cover polygons and objectives with box/poly tooling, lock symmetry, test Line-of-Sight rays, or generate reproducible maps from a seed across open-arena and dungeon archetypes (`Rooms`, `Caverns`, `Warren`, `Labyrinth`), densities, symmetry modes, and optional deployment zones (disable them for RPG-style encounter maps). See the [Map Builder & Generator Guide](docs/MAP_BUILDER.md).
- **JSON / TypeScript Export & Import**
  Export individual factions, maps, or complete engine bundles as JSON, generate ready-to-commit TypeScript faction/scenario modules, and validate/import pasted JSON packs.

---

## Workspaces

The **Start Menu** (`StartMenuModal`) launches three workspaces:

1. **Sandbox** — the interactive 2D tabletop match with HUD, card tray, combat log, defense/breach/instant-swap modals, and victory overlay.
2. **Force Builder (Faction Studio)** — full CRUD for factions, Heroes, Minions, Gear cards, and Instant cards, with validation and a "Launch Custom Match" shortcut.
3. **Map Editor (Map Maker)** — terrain polygon and objective authoring, LoS testing against the authored arena, symmetry-assisted drawing, optional deployment zones, and seeded procedural map generation including **Dungeon Rooms**, **Dungeon Caverns**, **Dungeon Warren**, and **Dungeon Labyrinth** styles. See the [Map Builder & Generator Guide](docs/MAP_BUILDER.md) for the full workflow.

---

## Project Structure

```text
PF2eWar/
├── docs/
│   ├── DESIGN.md               # Authoritative engine rules, PF2e tables, & architecture spec
│   └── MAP_BUILDER.md          # Map Editor, generator, and LoS tester user guide
├── src/
│   ├── sim/                    # Pure TypeScript simulation core (zero UI dependencies)
│   │   ├── types.ts            # Domain models (FactionMeta, HeroUnit, MinionSquadUnit, GameState)
│   │   ├── geometry.ts         # 2D base distances, polygon LoS raycasting, forced movement sweeps
│   │   ├── derivedStats.ts     # Live DEF, Speed, Accuracy, tether, and minion volley calculation
│   │   ├── combat.ts           # 2d10 attack math, hit/breach probabilities, degradation bursts
│   │   ├── engine.ts           # Pure state transitions (move, attack, swap, repair, instants, turns)
│   │   ├── pf2eBenchmarks.ts   # PF2e benchmark lookup tables & scaling helpers
│   │   ├── mapGenerator.ts     # Seeded procedural arena generator (open + dungeon dispatch)
│   │   ├── dungeonGenerator.ts # Dungeon rooms, caverns, warren, and labyrinth generators (rot.js-adapted)
│   │   ├── random.ts           # Deterministic seeded RNG helpers
│   │   └── __tests__/          # Vitest unit suites for geometry, combat, engine, generation, export
│   ├── data/                   # Pluggable setting, scenario, and faction definitions
│   │   ├── registry.ts         # Default faction packs, FACTION_META helpers, and card/roster lookups
│   │   ├── scenario.ts         # Default arena terrain polygons and objective markers
│   │   └── factions/
│   │       ├── vanguard.ts     # Default modular field-kit archetype (Vanguard Strike Force)
│   │       └── outriders.ts    # Default attrition/volatile-shed archetype (Outrider Host)
│   ├── store/
│   │   ├── gameStore.ts        # Zustand turn state machine & UI mode coordinator
│   │   └── contentStore.ts     # Authoring store for custom factions/scenarios (localStorage)
│   ├── utils/
│   │   └── contentExport.ts    # JSON/TS generators, bundle export & import validation
│   └── components/             # React + Tailwind + HTML5 Canvas tabletop HUD and modals
│       ├── BattlefieldCanvas.tsx
│       ├── TopBar.tsx
│       ├── CardTray.tsx
│       ├── CombatLog.tsx
│       ├── DefenseModal.tsx
│       ├── BreachModal.tsx
│       ├── InstantSwapModal.tsx
│       ├── StartMenuModal.tsx
│       ├── builder/
│       │   └── FactionStudioView.tsx
│       ├── map/
│       │   └── MapMakerView.tsx
│       └── export/
│           └── ExportImportModal.tsx
├── index.html
├── package.json
├── tsconfig.json
├── vite.config.ts
├── THIRD_PARTY_NOTICES.md
└── LICENSE
```

---

## Getting Started

> **Prerequisites:** Node.js (v18+ recommended) and npm.

1. **Install dependencies locally** (only needed when running or building):
   ```bash
   npm install
   ```

2. **Start the dev server and choose a workspace (Sandbox, Force Builder, or Map Editor):**
   ```bash
   npm run dev
   ```

3. **Run the simulation unit tests (Vitest):**
   ```bash
   npm test
   ```

4. **Type-check and build for production:**
   ```bash
   npm run build
   ```

---

## Authoring Custom Settings & Factions

The simulation core (`src/sim/`) is decoupled from any specific setting or unit roster. To build a new game or faction pack on top of **PF2eWar**:

1. **Review the Rules & Benchmark Tables** in [`docs/DESIGN.md`](docs/DESIGN.md) to price Hero chassis, Minion groups, Wargear modules, and Faction traits cleanly within PF2e Level `2–10` bounds.
2. **Create a Faction Module** in `src/data/factions/` exporting:
   - `GearCardDef[]` definitions (Offense, Defense, Mobility, and Core cards, plus optional `overclockBonusDmg` or `degradeBurstRadiusBonusIn`).
   - `InstantCardDef[]` tactical deck definitions (`YOUR_TURN`, `REACTION`, or `ANY`).
   - Roster factory returning `HeroUnit` and `MinionSquadUnit` instances configured with data-driven passives (`forcedMoveReductionIn`, `ignoresLightCover`, `degradeBurstDmgBonus`, `minionLossAccBonus`, `corePowerKey`).
3. **Register Faction Rules** in [`src/data/registry.ts`](src/data/registry.ts) by adding your faction entry to `FACTION_META` (`freeFirstSwap`, `fieldRepairPipCost`, `canRecycleMinion`, `degradeBurst`) and merging your cards/rosters into `ALL_GEAR_DEFS`, `ALL_INSTANT_DEFS`, and `createDefaultRoster()`.
4. **Customize Arenas** in [`src/data/scenario.ts`](src/data/scenario.ts) with `BLOCKING`, `HEAVY`, and `LIGHT` `TerrainPolygon` shapes and `ObjectiveMarker` locations.

You can also do all of the above visually without touching code:

- Open **Force Builder** to create or edit factions, units, cards, and instants, then jump straight into a match with **Launch Custom Match**.
- Open **Map Editor** to draw terrain/objectives, test LoS, or generate a seeded arena, then play or export it. See the [Map Builder & Generator Guide](docs/MAP_BUILDER.md) for tool shortcuts, generator options, archetype behavior, and workflows.
- Use **Export / Import** to share content: exports support JSON (single faction, single scenario, or full bundle) and generated TypeScript modules; imports validate pasted JSON before merging it into your local content library.

---

## License

Released under the [MIT License](LICENSE).
