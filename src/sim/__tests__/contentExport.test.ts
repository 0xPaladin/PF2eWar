import { describe, expect, it } from 'vitest';
import { DEFAULT_OUTRIDERS_PACK, DEFAULT_VANGUARD_PACK } from '../../data/registry';
import {
  exportEngineBundleToJson,
  exportFactionPackToJson,
  exportScenarioToJson,
  generateFactionTypeScriptCode,
  generateScenarioTypeScriptCode,
  parseAndValidateImportedJson,
} from '../../utils/contentExport';
import { createInitialGameState, initiateAttack } from '../engine';
import { generateProceduralScenario } from '../mapGenerator';
import { HeroUnit } from '../types';

describe('JSON & TypeScript Content Export / Import & Custom Match Execution', () => {
  it('round-trips Faction Pack, Scenario, and Full Bundle JSON cleanly', () => {
    const scenario = generateProceduralScenario({
      seed: 'export-test-7',
      archetype: 'SHATTERED_RUINS',
      density: 'STANDARD',
      symmetry: 'MIRROR_X',
      objectiveCount: 3,
    });

    const factionJson = exportFactionPackToJson(DEFAULT_VANGUARD_PACK);
    const parsedFaction = parseAndValidateImportedJson(factionJson);
    expect(parsedFaction.ok).toBe(true);
    if (parsedFaction.ok) {
      expect(parsedFaction.kind).toBe('FACTION');
      expect(parsedFaction.factions[0].meta.id).toBe('VANGUARD');
      expect(parsedFaction.factions[0].heroes.length).toBe(2);
    }

    const scenarioJson = exportScenarioToJson(scenario);
    const parsedScenario = parseAndValidateImportedJson(scenarioJson);
    expect(parsedScenario.ok).toBe(true);
    if (parsedScenario.ok) {
      expect(parsedScenario.kind).toBe('SCENARIO');
      expect(parsedScenario.scenarios[0].terrain.length).toBe(scenario.terrain.length);
    }

    const bundleJson = exportEngineBundleToJson(
      [DEFAULT_VANGUARD_PACK, DEFAULT_OUTRIDERS_PACK],
      [scenario]
    );
    const parsedBundle = parseAndValidateImportedJson(bundleJson);
    expect(parsedBundle.ok).toBe(true);
    if (parsedBundle.ok) {
      expect(parsedBundle.kind).toBe('BUNDLE');
      expect(parsedBundle.factions.length).toBe(2);
      expect(parsedBundle.scenarios.length).toBe(1);
    }
  });

  it('rejects malformed or invalid JSON payloads with clear errors', () => {
    const badSyntax = parseAndValidateImportedJson('{ broken json');
    expect(badSyntax.ok).toBe(false);

    const badShape = parseAndValidateImportedJson('{"foo": "bar"}');
    expect(badShape.ok).toBe(false);
  });

  it('generates valid drop-in TypeScript modules for Factions and Scenarios', () => {
    const factionTs = generateFactionTypeScriptCode(DEFAULT_VANGUARD_PACK);
    expect(factionTs).toContain('export const VANGUARD_FACTION_META: FactionMeta');
    expect(factionTs).toContain('export const VANGUARD_GEAR_DEFS: GearCardDef[]');
    expect(factionTs).toContain('export const VANGUARD_INSTANT_DEFS: InstantCardDef[]');
    expect(factionTs).toContain('export function createVanguardRoster()');

    const scenario = generateProceduralScenario({
      seed: 'ts-gen-1',
      archetype: 'FORTIFIED_CENTER',
      density: 'SPARSE',
      symmetry: 'ROTATIONAL_180',
      objectiveCount: 1,
    });
    const scenarioTs = generateScenarioTypeScriptCode(scenario);
    expect(scenarioTs).toContain('export const SCENARIO_TERRAIN: TerrainPolygon[]');
    expect(scenarioTs).toContain('export const SCENARIO_OBJECTIVES: ObjectiveMarker[]');
    expect(scenarioTs).toContain('export const DEFAULT_SCENARIO: ScenarioDef');
    expect(scenarioTs).toContain('deployZoneWidthIn: 7');

    const dungeon = generateProceduralScenario({
      seed: 'ts-gen-dungeon',
      archetype: 'DUNGEON_CAVERNS',
      density: 'STANDARD',
      symmetry: 'ASYMMETRIC',
      objectiveCount: 3,
      deployZoneWidthIn: null,
    });
    const dungeonTs = generateScenarioTypeScriptCode(dungeon);
    expect(dungeonTs).not.toContain('deployZoneWidthIn:');
    const parsedDungeon = parseAndValidateImportedJson(exportScenarioToJson(dungeon));
    expect(parsedDungeon.ok).toBe(true);
    if (parsedDungeon.ok) {
      expect(parsedDungeon.scenarios[0].deployZoneWidthIn).toBeUndefined();
      expect(parsedDungeon.scenarios[0].terrain.length).toBe(dungeon.terrain.length);
    }
  });

  it('executes a full custom match using custom FactionPack and procedural ScenarioDef', () => {
    const customPack = structuredClone(DEFAULT_VANGUARD_PACK);
    customPack.meta.id = 'IRON_COVENANT';
    customPack.meta.name = 'Iron Covenant';
    customPack.meta.shortName = 'Covenant';
    customPack.gearCards = customPack.gearCards.map((g) => ({ ...g, faction: 'IRON_COVENANT' }));
    customPack.instantCards = customPack.instantCards.map((i) => ({ ...i, faction: 'IRON_COVENANT' }));
    customPack.heroes = customPack.heroes.map((h) => ({ ...h, faction: 'IRON_COVENANT' }));
    customPack.minions = customPack.minions.map((m) => ({ ...m, faction: 'IRON_COVENANT' }));

    const customScenario = generateProceduralScenario({
      seed: 'custom-playtest',
      archetype: 'CROSSFIRE_OVERPASS',
      density: 'SPARSE',
      symmetry: 'ROTATIONAL_180',
      objectiveCount: 3,
    });

    const state = createInitialGameState({
      turnMode: 'SANDBOX',
      shuffleDecks: false,
      factionA: customPack,
      factionB: DEFAULT_OUTRIDERS_PACK,
      scenario: customScenario,
    });

    expect(state.factionIds).toEqual(['IRON_COVENANT', 'OUTRIDERS']);
    expect(state.scenarioId).toBe(customScenario.id);

    const attacker = state.units['vanguard_bulwark'] as HeroUnit;
    const defender = state.units['outrider_juggernaut'] as HeroUnit;
    attacker.pos = { x: 15, y: 12 };
    defender.pos = { x: 22, y: 12 };
    // Clear terrain between test line of fire
    state.terrain = [];

    const atk = initiateAttack(state, attacker.id, defender.id, 'aegis_c_carbine', {
      diceOverride: { d1: 6, d2: 6 },
    });
    expect(atk.error).toBeUndefined();
    expect(atk.state.pendingDefense).not.toBeNull();
  });
});
