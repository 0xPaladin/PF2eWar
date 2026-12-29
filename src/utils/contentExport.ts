import { FactionPack, ScenarioDef } from '../sim/types';

export interface EngineBundleExport {
  format: 'pf2ewar-bundle';
  version: 1;
  factions: FactionPack[];
  scenarios: ScenarioDef[];
}

export interface FactionPackExport {
  format: 'pf2ewar-faction';
  version: 1;
  faction: FactionPack;
}

export interface ScenarioExport {
  format: 'pf2ewar-scenario';
  version: 1;
  scenario: ScenarioDef;
}

export function exportFactionPackToJson(pack: FactionPack): string {
  const payload: FactionPackExport = {
    format: 'pf2ewar-faction',
    version: 1,
    faction: pack,
  };
  return JSON.stringify(payload, null, 2);
}

export function exportScenarioToJson(scenario: ScenarioDef): string {
  const payload: ScenarioExport = {
    format: 'pf2ewar-scenario',
    version: 1,
    scenario,
  };
  return JSON.stringify(payload, null, 2);
}

export function exportEngineBundleToJson(
  factions: FactionPack[],
  scenarios: ScenarioDef[]
): string {
  const payload: EngineBundleExport = {
    format: 'pf2ewar-bundle',
    version: 1,
    factions,
    scenarios,
  };
  return JSON.stringify(payload, null, 2);
}

function toPascalIdentifier(raw: string): string {
  const cleaned = raw
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join('');
  return cleaned || 'CustomFaction';
}

function toUpperConstIdentifier(raw: string): string {
  return (
    raw
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'CUSTOM_FACTION'
  );
}

export function generateFactionTypeScriptCode(pack: FactionPack): string {
  const constPrefix = toUpperConstIdentifier(pack.meta.id);
  const pascalName = toPascalIdentifier(pack.meta.id);

  const rosterReturnKeys = [
    ...pack.heroes.map((_, i) => `hero_${i + 1}`),
    ...pack.minions.map((_, i) => `minion_${i + 1}`),
  ];

  const heroTypes = pack.heroes.map((_, i) => `  hero_${i + 1}: HeroUnit;`);
  const minionTypes = pack.minions.map((_, i) => `  minion_${i + 1}: MinionSquadUnit;`);

  const heroBlocks = pack.heroes
    .map((h, i) => `  const hero_${i + 1}: HeroUnit = ${JSON.stringify(h, null, 4)};`)
    .join('\n\n');
  const minionBlocks = pack.minions
    .map((m, i) => `  const minion_${i + 1}: MinionSquadUnit = ${JSON.stringify(m, null, 4)};`)
    .join('\n\n');

  const rosterBody = [heroBlocks, minionBlocks].filter(Boolean).join('\n\n');

  return `import {
  FactionMeta,
  GearCardDef,
  HeroUnit,
  InstantCardDef,
  MinionSquadUnit,
} from '../../sim/types';

export const ${constPrefix}_FACTION_META: FactionMeta = ${JSON.stringify(pack.meta, null, 2)};

export const ${constPrefix}_GEAR_DEFS: GearCardDef[] = ${JSON.stringify(pack.gearCards, null, 2)};

export const ${constPrefix}_INSTANT_DEFS: InstantCardDef[] = ${JSON.stringify(pack.instantCards, null, 2)};

export function create${pascalName}Roster(): {
${[...heroTypes, ...minionTypes].join('\n')}
} {
${rosterBody}

  return { ${rosterReturnKeys.join(', ')} };
}
`;
}

export function generateScenarioTypeScriptCode(scenario: ScenarioDef): string {
  const deployLine =
    scenario.deployZoneWidthIn && scenario.deployZoneWidthIn > 0
      ? `  deployZoneWidthIn: ${scenario.deployZoneWidthIn},`
      : '';
  return `import { ObjectiveMarker, ScenarioDef, TerrainPolygon } from '../sim/types';

export const SCENARIO_NAME = ${JSON.stringify(scenario.name)};

export const SCENARIO_TERRAIN: TerrainPolygon[] = ${JSON.stringify(scenario.terrain, null, 2)};

export const SCENARIO_OBJECTIVES: ObjectiveMarker[] = ${JSON.stringify(scenario.objectives, null, 2)};

export const DEFAULT_SCENARIO: ScenarioDef = {
  id: ${JSON.stringify(scenario.id)},
  name: SCENARIO_NAME,
  widthIn: ${scenario.widthIn},
  heightIn: ${scenario.heightIn},
${deployLine}
  terrain: SCENARIO_TERRAIN,
  objectives: SCENARIO_OBJECTIVES,
  ${scenario.seed ? `seed: ${JSON.stringify(scenario.seed)},` : ''}
};
`;
}

function isRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function validateFactionPack(raw: unknown): string | null {
  if (!isRecord(raw)) return 'Faction pack must be an object.';
  if (!isRecord(raw.meta) || typeof raw.meta.id !== 'string' || typeof raw.meta.name !== 'string') {
    return 'Faction pack is missing valid meta (id, name).';
  }
  if (!Array.isArray(raw.heroes) || !Array.isArray(raw.minions)) {
    return 'Faction pack must contain heroes and minions arrays.';
  }
  if (!Array.isArray(raw.gearCards) || !Array.isArray(raw.instantCards)) {
    return 'Faction pack must contain gearCards and instantCards arrays.';
  }
  for (const h of raw.heroes) {
    if (!isRecord(h) || h.kind !== 'HERO' || typeof h.id !== 'string' || !Array.isArray(h.slots)) {
      return 'Invalid HeroUnit inside faction pack.';
    }
  }
  for (const m of raw.minions) {
    if (!isRecord(m) || m.kind !== 'MINION' || typeof m.id !== 'string' || !Array.isArray(m.models)) {
      return 'Invalid MinionSquadUnit inside faction pack.';
    }
  }
  return null;
}

function validateScenarioDef(raw: unknown): string | null {
  if (!isRecord(raw)) return 'Scenario must be an object.';
  if (typeof raw.id !== 'string' || typeof raw.name !== 'string') {
    return 'Scenario is missing id or name.';
  }
  if (typeof raw.widthIn !== 'number' || typeof raw.heightIn !== 'number') {
    return 'Scenario must define numeric widthIn and heightIn.';
  }
  if (!Array.isArray(raw.terrain) || !Array.isArray(raw.objectives)) {
    return 'Scenario must contain terrain and objectives arrays.';
  }
  for (const t of raw.terrain) {
    if (!isRecord(t) || typeof t.id !== 'string' || !Array.isArray(t.points) || t.points.length < 3) {
      return 'Invalid TerrainPolygon in scenario (needs >= 3 points).';
    }
  }
  for (const o of raw.objectives) {
    if (!isRecord(o) || typeof o.id !== 'string' || !isRecord(o.pos)) {
      return 'Invalid ObjectiveMarker in scenario.';
    }
  }
  return null;
}

export function parseAndValidateImportedJson(
  rawJson: string
):
  | { ok: true; kind: 'FACTION' | 'SCENARIO' | 'BUNDLE'; factions: FactionPack[]; scenarios: ScenarioDef[] }
  | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch (err) {
    return {
      ok: false,
      error: `Invalid JSON syntax: ${err instanceof Error ? err.message : String(err)}`,
    };
  }

  if (!isRecord(parsed)) {
    return { ok: false, error: 'Root JSON value must be an object.' };
  }

  // Case 1: FactionPackExport
  if (parsed.format === 'pf2ewar-faction' || isRecord(parsed.faction)) {
    const err = validateFactionPack(parsed.faction);
    if (err) return { ok: false, error: err };
    return {
      ok: true,
      kind: 'FACTION',
      factions: [parsed.faction as FactionPack],
      scenarios: [],
    };
  }

  // Case 2: ScenarioExport
  if (parsed.format === 'pf2ewar-scenario' || isRecord(parsed.scenario)) {
    const err = validateScenarioDef(parsed.scenario);
    if (err) return { ok: false, error: err };
    return {
      ok: true,
      kind: 'SCENARIO',
      factions: [],
      scenarios: [parsed.scenario as ScenarioDef],
    };
  }

  // Case 3: BundleExport or raw { factions, scenarios }
  if (
    parsed.format === 'pf2ewar-bundle' ||
    Array.isArray(parsed.factions) ||
    Array.isArray(parsed.scenarios)
  ) {
    const factionsRaw = Array.isArray(parsed.factions) ? parsed.factions : [];
    const scenariosRaw = Array.isArray(parsed.scenarios) ? parsed.scenarios : [];
    for (const f of factionsRaw) {
      const err = validateFactionPack(f);
      if (err) return { ok: false, error: err };
    }
    for (const s of scenariosRaw) {
      const err = validateScenarioDef(s);
      if (err) return { ok: false, error: err };
    }
    if (factionsRaw.length === 0 && scenariosRaw.length === 0) {
      return { ok: false, error: 'Bundle contains no factions or scenarios.' };
    }
    return {
      ok: true,
      kind: 'BUNDLE',
      factions: factionsRaw as FactionPack[],
      scenarios: scenariosRaw as ScenarioDef[],
    };
  }

  // Case 4: Direct FactionPack or ScenarioDef without envelope
  if (isRecord(parsed.meta) && Array.isArray(parsed.heroes)) {
    const err = validateFactionPack(parsed);
    if (err) return { ok: false, error: err };
    return { ok: true, kind: 'FACTION', factions: [parsed as unknown as FactionPack], scenarios: [] };
  }

  if (Array.isArray(parsed.terrain) && Array.isArray(parsed.objectives)) {
    const err = validateScenarioDef(parsed);
    if (err) return { ok: false, error: err };
    return { ok: true, kind: 'SCENARIO', factions: [], scenarios: [parsed as unknown as ScenarioDef] };
  }

  return {
    ok: false,
    error: 'Unrecognized JSON format. Expected PF2eWar Faction, Scenario, or Bundle JSON.',
  };
}
