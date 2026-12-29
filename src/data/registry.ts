import {
  FactionId,
  FactionMeta,
  FactionPack,
  GameState,
  GearCardDef,
  InstantCardDef,
  Unit,
} from '../sim/types';
import {
  createVanguardRoster,
  VANGUARD_GEAR_DEFS,
  VANGUARD_INSTANT_DEFS,
} from './factions/vanguard';
import {
  createOutridersRoster,
  OUTRIDER_GEAR_DEFS,
  OUTRIDER_INSTANT_DEFS,
} from './factions/outriders';

export const FACTION_META: Record<FactionId, FactionMeta> = {
  VANGUARD: {
    id: 'VANGUARD',
    name: 'Vanguard Strike Force',
    shortName: 'Vanguard',
    colorHex: '#38bdf8',
    freeFirstSwap: true,
    fieldRepairPipCost: 1,
    canRecycleMinion: false,
  },
  OUTRIDERS: {
    id: 'OUTRIDERS',
    name: 'Outrider Host',
    shortName: 'Outriders',
    colorHex: '#34d399',
    freeFirstSwap: false,
    fieldRepairPipCost: 2,
    canRecycleMinion: true,
    degradeBurst: {
      baseRadiusIn: 3,
      baseDmg: 2,
      label: 'Volatile Shed',
    },
  },
};

export const ALL_GEAR_DEFS: GearCardDef[] = [...VANGUARD_GEAR_DEFS, ...OUTRIDER_GEAR_DEFS];
export const ALL_INSTANT_DEFS: InstantCardDef[] = [
  ...VANGUARD_INSTANT_DEFS,
  ...OUTRIDER_INSTANT_DEFS,
];

export const GEAR_CARD_MAP: Record<string, GearCardDef> = Object.fromEntries(
  ALL_GEAR_DEFS.map((c) => [c.id, c])
);

export const INSTANT_CARD_MAP: Record<string, InstantCardDef> = Object.fromEntries(
  ALL_INSTANT_DEFS.map((c) => [c.id, c])
);

const vanguardStarter = createVanguardRoster();
export const DEFAULT_VANGUARD_PACK: FactionPack = {
  meta: FACTION_META.VANGUARD,
  heroes: [vanguardStarter.bulwark, vanguardStarter.striker],
  minions: [vanguardStarter.alpha, vanguardStarter.bravo],
  gearCards: VANGUARD_GEAR_DEFS,
  instantCards: VANGUARD_INSTANT_DEFS,
};

const outridersStarter = createOutridersRoster();
export const DEFAULT_OUTRIDERS_PACK: FactionPack = {
  meta: FACTION_META.OUTRIDERS,
  heroes: [outridersStarter.juggernaut, outridersStarter.controller],
  minions: [outridersStarter.pack, outridersStarter.runners],
  gearCards: OUTRIDER_GEAR_DEFS,
  instantCards: OUTRIDER_INSTANT_DEFS,
};

export function createDefaultRoster(): Record<string, Unit> {
  const vanguard = createVanguardRoster();
  const outriders = createOutridersRoster();

  return {
    [vanguard.bulwark.id]: vanguard.bulwark,
    [vanguard.striker.id]: vanguard.striker,
    [vanguard.alpha.id]: vanguard.alpha,
    [vanguard.bravo.id]: vanguard.bravo,
    [outriders.juggernaut.id]: outriders.juggernaut,
    [outriders.controller.id]: outriders.controller,
    [outriders.pack.id]: outriders.pack,
    [outriders.runners.id]: outriders.runners,
  };
}

export function getFactionMeta(state: GameState, factionId: FactionId): FactionMeta {
  return (
    state.factions?.[factionId] ??
    FACTION_META[factionId] ?? {
      id: factionId,
      name: factionId,
      shortName: factionId,
      colorHex: '#94a3b8',
      freeFirstSwap: false,
      fieldRepairPipCost: 2,
      canRecycleMinion: false,
    }
  );
}

export function getGearCardMap(state: GameState): Record<string, GearCardDef> {
  return state.gearCardMap ?? GEAR_CARD_MAP;
}

export function getInstantCardMap(state: GameState): Record<string, InstantCardDef> {
  return state.instantCardMap ?? INSTANT_CARD_MAP;
}
