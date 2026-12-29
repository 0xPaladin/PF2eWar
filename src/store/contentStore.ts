import { create } from 'zustand';
import { DEFAULT_OUTRIDERS_PACK, DEFAULT_VANGUARD_PACK } from '../data/registry';
import { DEFAULT_SCENARIO } from '../data/scenario';
import { createEmptyStatuses } from '../data/factions/vanguard';
import {
  FactionId,
  FactionMeta,
  FactionPack,
  GearCardDef,
  HeroUnit,
  InstantCardDef,
  MinionSquadUnit,
  ScenarioDef,
} from '../sim/types';

const STORAGE_KEY = 'pf2ewar_authoring_v1';

interface PersistedAuthoringData {
  factions: FactionPack[];
  scenarios: ScenarioDef[];
  activeFactionId: FactionId;
  activeScenarioId: string;
  matchFactionAId: FactionId;
  matchFactionBId: FactionId;
  matchScenarioId: string;
}

function defaultAuthoringData(): PersistedAuthoringData {
  return {
    factions: [structuredClone(DEFAULT_VANGUARD_PACK), structuredClone(DEFAULT_OUTRIDERS_PACK)],
    scenarios: [structuredClone(DEFAULT_SCENARIO)],
    activeFactionId: DEFAULT_VANGUARD_PACK.meta.id,
    activeScenarioId: DEFAULT_SCENARIO.id,
    matchFactionAId: DEFAULT_VANGUARD_PACK.meta.id,
    matchFactionBId: DEFAULT_OUTRIDERS_PACK.meta.id,
    matchScenarioId: DEFAULT_SCENARIO.id,
  };
}

function loadFromStorage(): PersistedAuthoringData {
  if (typeof window === 'undefined' || !window.localStorage) {
    return defaultAuthoringData();
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultAuthoringData();
    const parsed = JSON.parse(raw) as Partial<PersistedAuthoringData>;
    const defaults = defaultAuthoringData();
    const factions =
      Array.isArray(parsed.factions) && parsed.factions.length > 0
        ? parsed.factions
        : defaults.factions;
    const scenarios =
      Array.isArray(parsed.scenarios) && parsed.scenarios.length > 0
        ? parsed.scenarios
        : defaults.scenarios;
    return {
      factions,
      scenarios,
      activeFactionId:
        parsed.activeFactionId && factions.some((f) => f.meta.id === parsed.activeFactionId)
          ? parsed.activeFactionId
          : factions[0].meta.id,
      activeScenarioId:
        parsed.activeScenarioId && scenarios.some((s) => s.id === parsed.activeScenarioId)
          ? parsed.activeScenarioId
          : scenarios[0].id,
      matchFactionAId:
        parsed.matchFactionAId && factions.some((f) => f.meta.id === parsed.matchFactionAId)
          ? parsed.matchFactionAId
          : factions[0].meta.id,
      matchFactionBId:
        parsed.matchFactionBId && factions.some((f) => f.meta.id === parsed.matchFactionBId)
          ? parsed.matchFactionBId
          : (factions[1] ?? factions[0]).meta.id,
      matchScenarioId:
        parsed.matchScenarioId && scenarios.some((s) => s.id === parsed.matchScenarioId)
          ? parsed.matchScenarioId
          : scenarios[0].id,
    };
  } catch {
    return defaultAuthoringData();
  }
}

function saveToStorage(state: PersistedAuthoringData): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const payload: PersistedAuthoringData = {
      factions: state.factions,
      scenarios: state.scenarios,
      activeFactionId: state.activeFactionId,
      activeScenarioId: state.activeScenarioId,
      matchFactionAId: state.matchFactionAId,
      matchFactionBId: state.matchFactionBId,
      matchScenarioId: state.matchScenarioId,
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

function sanitizeId(raw: string): string {
  return (
    raw
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'CUSTOM'
  );
}

interface ContentStore extends PersistedAuthoringData {
  setActiveFaction: (id: FactionId) => void;
  setActiveScenario: (id: string) => void;
  setMatchSetup: (patch: { factionAId?: FactionId; factionBId?: FactionId; scenarioId?: string }) => void;

  createFaction: (name: string, shortName: string, colorHex?: string) => FactionPack;
  duplicateFaction: (sourceId: FactionId) => FactionPack | null;
  updateFactionMeta: (factionId: FactionId, patch: Partial<FactionMeta>) => void;
  deleteFaction: (factionId: FactionId) => void;

  upsertGearCard: (factionId: FactionId, card: GearCardDef) => void;
  deleteGearCard: (factionId: FactionId, cardId: string) => void;

  upsertInstantCard: (factionId: FactionId, card: InstantCardDef) => void;
  deleteInstantCard: (factionId: FactionId, cardId: string) => void;

  upsertHero: (factionId: FactionId, hero: HeroUnit) => void;
  deleteHero: (factionId: FactionId, heroId: string) => void;

  upsertMinion: (factionId: FactionId, minion: MinionSquadUnit) => void;
  deleteMinion: (factionId: FactionId, minionId: string) => void;

  upsertScenario: (scenario: ScenarioDef) => void;
  deleteScenario: (scenarioId: string) => void;

  importContent: (factions: FactionPack[], scenarios: ScenarioDef[]) => void;
  resetToBuiltInDefaults: () => void;
}

const initial = loadFromStorage();

export const useContentStore = create<ContentStore>((set, get) => {
  const commit = (updater: (prev: ContentStore) => Partial<PersistedAuthoringData>) => {
    set((prev) => {
      const nextSlice = updater(prev);
      const merged: PersistedAuthoringData = {
        factions: nextSlice.factions ?? prev.factions,
        scenarios: nextSlice.scenarios ?? prev.scenarios,
        activeFactionId: nextSlice.activeFactionId ?? prev.activeFactionId,
        activeScenarioId: nextSlice.activeScenarioId ?? prev.activeScenarioId,
        matchFactionAId: nextSlice.matchFactionAId ?? prev.matchFactionAId,
        matchFactionBId: nextSlice.matchFactionBId ?? prev.matchFactionBId,
        matchScenarioId: nextSlice.matchScenarioId ?? prev.matchScenarioId,
      };
      saveToStorage(merged);
      return merged;
    });
  };

  return {
    ...initial,

    setActiveFaction: (id) => commit(() => ({ activeFactionId: id })),
    setActiveScenario: (id) => commit(() => ({ activeScenarioId: id })),
    setMatchSetup: (patch) =>
      commit((prev) => ({
        matchFactionAId: patch.factionAId ?? prev.matchFactionAId,
        matchFactionBId: patch.factionBId ?? prev.matchFactionBId,
        matchScenarioId: patch.scenarioId ?? prev.matchScenarioId,
      })),

    createFaction: (name, shortName, colorHex = '#f59e0b') => {
      const existingIds = new Set(get().factions.map((f) => f.meta.id));
      const baseId = sanitizeId(shortName || name);
      let id = baseId;
      let counter = 2;
      while (existingIds.has(id)) {
        id = `${baseId}_${counter++}`;
      }
      const lower = id.toLowerCase();

      const starterWeapon: GearCardDef = {
        id: `${lower}_rifle`,
        name: `${shortName} Standard Rifle`,
        faction: id,
        originTag: 'Tech',
        slotShape: 'Offense',
        frequency: 'At-Will',
        kind: 'ATTACK',
        pipCost: 1,
        rangeIn: 9,
        accMod: 1,
        dmg: 4,
        grazeDmg: 0,
        aoeRadiusIn: 0,
        defBonus: 0,
        speedBonus: 0,
        description: 'Range 9", +1 Acc, 4 DMG. Standard faction firearm.',
      };

      const starterArmor: GearCardDef = {
        id: `${lower}_armor`,
        name: `${shortName} Tactical Plate`,
        faction: id,
        originTag: 'Tech',
        slotShape: 'Defense',
        frequency: 'At-Will',
        kind: 'PASSIVE_DEFENSE',
        pipCost: 0,
        rangeIn: 0,
        accMod: 0,
        dmg: 0,
        grazeDmg: 0,
        aoeRadiusIn: 0,
        defBonus: 2,
        speedBonus: 0,
        description: 'Passive: +2 DEF while INTACT.',
      };

      const starterHeroId = `${lower}_captain`;
      const starterMinionId = `${lower}_troops`;

      const starterHero: HeroUnit = {
        kind: 'HERO',
        id: starterHeroId,
        name: `${shortName} Captain`,
        callsign: shortName.slice(0, 8).toUpperCase() || 'HERO',
        title: 'Faction Commander',
        chassisName: 'Standard 4-Slot Chassis',
        faction: id,
        role: 'Bulwark',
        size: 2,
        pos: { x: 4.5, y: 12 },
        maxCoreHp: 18,
        coreHp: 18,
        baseDef: 12,
        baseSpeedIn: 5,
        baseAcc: 2,
        passiveName: 'Tactical Discipline',
        passiveDesc: 'Tether Aura (4"): Bonded Minions gain +1 DEF.',
        corePowerId: `${lower}_core_pulse`,
        corePowerKey: 'DEFENSE_PULSE',
        corePowerName: 'Defensive Pulse',
        corePowerDesc: '1/Match (◆): Friendly units within 4" gain Smoke Cover (+2 DEF).',
        corePowerUsed: false,
        slots: [
          {
            slotId: `${lower}_slot_offense`,
            label: 'Offense',
            shape: 'Offense',
            isGraftWild: false,
            card: {
              instanceId: `${lower}_inst_rifle`,
              defId: starterWeapon.id,
              condition: 'INTACT',
              isExpended: false,
              onCooldown: false,
            },
          },
          {
            slotId: `${lower}_slot_defense`,
            label: 'Defense',
            shape: 'Defense',
            isGraftWild: false,
            card: {
              instanceId: `${lower}_inst_armor`,
              defId: starterArmor.id,
              condition: 'INTACT',
              isExpended: false,
              onCooldown: false,
            },
          },
          {
            slotId: `${lower}_slot_mobility`,
            label: 'Mobility',
            shape: 'Mobility',
            isGraftWild: false,
            card: null,
          },
          {
            slotId: `${lower}_slot_core`,
            label: 'Core',
            shape: 'Core',
            isGraftWild: false,
            card: null,
          },
        ],
        backpack: [null, null],
        backpackCapacity: 2,
        actionPips: 3,
        maxActionPips: 3,
        swapsUsedThisActivation: 0,
        minionSacrificeUsedThisActivation: false,
        reactionAvailable: true,
        hasActivatedThisRound: false,
        aimBonus: 0,
        statuses: createEmptyStatuses(),
        bondedMinionId: starterMinionId,
      };

      const starterMinion: MinionSquadUnit = {
        kind: 'MINION',
        id: starterMinionId,
        name: `${shortName} Squad`,
        callsignPrefix: shortName.charAt(0).toUpperCase() || 'M',
        faction: id,
        bondedHeroId: starterHeroId,
        size: 1,
        models: [
          { tokenId: `${lower}_m1`, pos: { x: 6.2, y: 10.6 }, alive: true },
          { tokenId: `${lower}_m2`, pos: { x: 6.2, y: 13.4 }, alive: true },
          { tokenId: `${lower}_m3`, pos: { x: 4.5, y: 14.4 }, alive: true },
        ],
        maxModels: 3,
        hpPerModel: 7,
        currentSquadHp: 21,
        baseDef: 11,
        baseSpeedIn: 5,
        baseAcc: 0,
        dmgPerModel: 2,
        weaponName: 'Squad Carbines',
        rangeIn: 8,
        actionPips: 3,
        maxActionPips: 3,
        hasAttackedThisActivation: false,
        reactionAvailable: true,
        hasActivatedThisRound: false,
        aimBonus: 0,
        statuses: createEmptyStatuses(),
      };

      const starterInstant: InstantCardDef = {
        id: `${lower}_inst_brace`,
        name: 'Emergency Brace',
        faction: id,
        heroSourceId: starterHeroId,
        heroSourceName: starterHero.name,
        momentumCost: 1,
        timing: 'REACTION',
        effectKey: 'EMERGENCY_BRACE',
        description: '↺ Reaction: Defending Hero gains +2 DEF against the incoming attack.',
      };

      const newPack: FactionPack = {
        meta: {
          id,
          name: name.trim() || `${shortName} Faction`,
          shortName: shortName.trim() || id,
          colorHex,
          freeFirstSwap: false,
          fieldRepairPipCost: 2,
          canRecycleMinion: false,
        },
        heroes: [starterHero],
        minions: [starterMinion],
        gearCards: [starterWeapon, starterArmor],
        instantCards: [starterInstant],
      };

      commit((prev) => ({
        factions: [...prev.factions, newPack],
        activeFactionId: newPack.meta.id,
      }));

      return newPack;
    },

    duplicateFaction: (sourceId) => {
      const source = get().factions.find((f) => f.meta.id === sourceId);
      if (!source) return null;

      const existingIds = new Set(get().factions.map((f) => f.meta.id));
      let newId = `${source.meta.id}_COPY`;
      let counter = 2;
      while (existingIds.has(newId)) {
        newId = `${source.meta.id}_COPY_${counter++}`;
      }
      const suffix = `_${newId.toLowerCase()}`;
      const copy = structuredClone(source);
      copy.meta.id = newId;
      copy.meta.name = `${source.meta.name} (Copy)`;
      copy.meta.shortName = `${source.meta.shortName} Copy`;

      const gearIdMap: Record<string, string> = {};
      copy.gearCards = copy.gearCards.map((c) => {
        const nextId = `${c.id}${suffix}`;
        gearIdMap[c.id] = nextId;
        return { ...c, id: nextId, faction: newId };
      });

      const unitIdMap: Record<string, string> = {};
      for (const h of copy.heroes) unitIdMap[h.id] = `${h.id}${suffix}`;
      for (const m of copy.minions) unitIdMap[m.id] = `${m.id}${suffix}`;

      copy.heroes = copy.heroes.map((h) => ({
        ...h,
        id: unitIdMap[h.id],
        faction: newId,
        bondedMinionId: h.bondedMinionId ? (unitIdMap[h.bondedMinionId] ?? h.bondedMinionId) : null,
        slots: h.slots.map((s) => ({
          ...s,
          slotId: `${s.slotId}${suffix}`,
          card: s.card
            ? {
                ...s.card,
                instanceId: `${s.card.instanceId}${suffix}`,
                defId: gearIdMap[s.card.defId] ?? s.card.defId,
              }
            : null,
        })),
        backpack: h.backpack.map((b) =>
          b
            ? {
                ...b,
                instanceId: `${b.instanceId}${suffix}`,
                defId: gearIdMap[b.defId] ?? b.defId,
              }
            : null
        ),
      }));

      copy.minions = copy.minions.map((m) => ({
        ...m,
        id: unitIdMap[m.id],
        faction: newId,
        bondedHeroId: unitIdMap[m.bondedHeroId] ?? m.bondedHeroId,
        models: m.models.map((t) => ({ ...t, tokenId: `${t.tokenId}${suffix}` })),
      }));

      copy.instantCards = copy.instantCards.map((c) => ({
        ...c,
        id: `${c.id}${suffix}`,
        faction: newId,
        heroSourceId: unitIdMap[c.heroSourceId] ?? c.heroSourceId,
      }));

      commit((prev) => ({
        factions: [...prev.factions, copy],
        activeFactionId: copy.meta.id,
      }));

      return copy;
    },

    updateFactionMeta: (factionId, patch) => {
      commit((prev) => {
        const nextId = patch.id ? sanitizeId(patch.id) : factionId;
        const collision =
          nextId !== factionId && prev.factions.some((f) => f.meta.id === nextId);
        const resolvedId = collision ? factionId : nextId;

        const factions = prev.factions.map((pack) => {
          if (pack.meta.id !== factionId) return pack;
          return {
            ...pack,
            meta: { ...pack.meta, ...patch, id: resolvedId },
            heroes: pack.heroes.map((h) => ({ ...h, faction: resolvedId })),
            minions: pack.minions.map((m) => ({ ...m, faction: resolvedId })),
            gearCards: pack.gearCards.map((g) => ({ ...g, faction: resolvedId })),
            instantCards: pack.instantCards.map((i) => ({ ...i, faction: resolvedId })),
          };
        });

        return {
          factions,
          activeFactionId: prev.activeFactionId === factionId ? resolvedId : prev.activeFactionId,
          matchFactionAId: prev.matchFactionAId === factionId ? resolvedId : prev.matchFactionAId,
          matchFactionBId: prev.matchFactionBId === factionId ? resolvedId : prev.matchFactionBId,
        };
      });
    },

    deleteFaction: (factionId) => {
      commit((prev) => {
        if (prev.factions.length <= 1) return {};
        const factions = prev.factions.filter((f) => f.meta.id !== factionId);
        const fallbackId = factions[0].meta.id;
        return {
          factions,
          activeFactionId: prev.activeFactionId === factionId ? fallbackId : prev.activeFactionId,
          matchFactionAId: prev.matchFactionAId === factionId ? fallbackId : prev.matchFactionAId,
          matchFactionBId:
            prev.matchFactionBId === factionId
              ? (factions[1] ?? factions[0]).meta.id
              : prev.matchFactionBId,
        };
      });
    },

    upsertGearCard: (factionId, card) => {
      commit((prev) => ({
        factions: prev.factions.map((pack) => {
          if (pack.meta.id !== factionId) return pack;
          const idx = pack.gearCards.findIndex((c) => c.id === card.id);
          const nextCard = { ...card, faction: factionId };
          const gearCards =
            idx === -1
              ? [...pack.gearCards, nextCard]
              : pack.gearCards.map((c, i) => (i === idx ? nextCard : c));
          return { ...pack, gearCards };
        }),
      }));
    },

    deleteGearCard: (factionId, cardId) => {
      commit((prev) => ({
        factions: prev.factions.map((pack) => {
          if (pack.meta.id !== factionId) return pack;
          return {
            ...pack,
            gearCards: pack.gearCards.filter((c) => c.id !== cardId),
            heroes: pack.heroes.map((h) => ({
              ...h,
              slots: h.slots.map((s) =>
                s.card?.defId === cardId ? { ...s, card: null } : s
              ),
              backpack: h.backpack.map((b) => (b?.defId === cardId ? null : b)),
            })),
          };
        }),
      }));
    },

    upsertInstantCard: (factionId, card) => {
      commit((prev) => ({
        factions: prev.factions.map((pack) => {
          if (pack.meta.id !== factionId) return pack;
          const idx = pack.instantCards.findIndex((c) => c.id === card.id);
          const nextCard = { ...card, faction: factionId };
          const instantCards =
            idx === -1
              ? [...pack.instantCards, nextCard]
              : pack.instantCards.map((c, i) => (i === idx ? nextCard : c));
          return { ...pack, instantCards };
        }),
      }));
    },

    deleteInstantCard: (factionId, cardId) => {
      commit((prev) => ({
        factions: prev.factions.map((pack) =>
          pack.meta.id === factionId
            ? { ...pack, instantCards: pack.instantCards.filter((c) => c.id !== cardId) }
            : pack
        ),
      }));
    },

    upsertHero: (factionId, hero) => {
      commit((prev) => ({
        factions: prev.factions.map((pack) => {
          if (pack.meta.id !== factionId) return pack;
          const idx = pack.heroes.findIndex((h) => h.id === hero.id);
          const nextHero = { ...hero, faction: factionId };
          const heroes =
            idx === -1
              ? [...pack.heroes, nextHero]
              : pack.heroes.map((h, i) => (i === idx ? nextHero : h));
          return { ...pack, heroes };
        }),
      }));
    },

    deleteHero: (factionId, heroId) => {
      commit((prev) => ({
        factions: prev.factions.map((pack) =>
          pack.meta.id === factionId
            ? { ...pack, heroes: pack.heroes.filter((h) => h.id !== heroId) }
            : pack
        ),
      }));
    },

    upsertMinion: (factionId, minion) => {
      commit((prev) => ({
        factions: prev.factions.map((pack) => {
          if (pack.meta.id !== factionId) return pack;
          const idx = pack.minions.findIndex((m) => m.id === minion.id);
          const nextMinion = { ...minion, faction: factionId };
          const minions =
            idx === -1
              ? [...pack.minions, nextMinion]
              : pack.minions.map((m, i) => (i === idx ? nextMinion : m));
          return { ...pack, minions };
        }),
      }));
    },

    deleteMinion: (factionId, minionId) => {
      commit((prev) => ({
        factions: prev.factions.map((pack) =>
          pack.meta.id === factionId
            ? { ...pack, minions: pack.minions.filter((m) => m.id !== minionId) }
            : pack
        ),
      }));
    },

    upsertScenario: (scenario) => {
      commit((prev) => {
        const idx = prev.scenarios.findIndex((s) => s.id === scenario.id);
        const scenarios =
          idx === -1
            ? [...prev.scenarios, scenario]
            : prev.scenarios.map((s, i) => (i === idx ? scenario : s));
        return { scenarios, activeScenarioId: scenario.id };
      });
    },

    deleteScenario: (scenarioId) => {
      commit((prev) => {
        if (prev.scenarios.length <= 1) return {};
        const scenarios = prev.scenarios.filter((s) => s.id !== scenarioId);
        const fallback = scenarios[0].id;
        return {
          scenarios,
          activeScenarioId: prev.activeScenarioId === scenarioId ? fallback : prev.activeScenarioId,
          matchScenarioId: prev.matchScenarioId === scenarioId ? fallback : prev.matchScenarioId,
        };
      });
    },

    importContent: (importedFactions, importedScenarios) => {
      commit((prev) => {
        const nextFactions = [...prev.factions];
        for (const pack of importedFactions) {
          const idx = nextFactions.findIndex((f) => f.meta.id === pack.meta.id);
          if (idx === -1) nextFactions.push(structuredClone(pack));
          else nextFactions[idx] = structuredClone(pack);
        }
        const nextScenarios = [...prev.scenarios];
        for (const scen of importedScenarios) {
          const idx = nextScenarios.findIndex((s) => s.id === scen.id);
          if (idx === -1) nextScenarios.push(structuredClone(scen));
          else nextScenarios[idx] = structuredClone(scen);
        }
        return {
          factions: nextFactions,
          scenarios: nextScenarios,
          activeFactionId: importedFactions[0]?.meta.id ?? prev.activeFactionId,
          activeScenarioId: importedScenarios[0]?.id ?? prev.activeScenarioId,
        };
      });
    },

    resetToBuiltInDefaults: () => {
      const defaults = defaultAuthoringData();
      commit(() => defaults);
    },
  };
});
