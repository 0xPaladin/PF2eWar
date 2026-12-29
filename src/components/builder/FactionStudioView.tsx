import React, { useMemo, useState } from 'react';
import {
  Copy,
  Layers,
  Package,
  Play,
  Plus,
  RotateCcw,
  Shield,
  Sparkles,
  Swords,
  Trash2,
  Users,
  Wand2,
} from 'lucide-react';
import { createEmptyStatuses } from '../../data/factions/vanguard';
import {
  calculateChassisPointCost,
  calculateModulePointCost,
  getGearBenchmarkPreset,
  getHeroBenchmarkPreset,
  getMinionBenchmarkPreset,
  Pf2eAptitude,
} from '../../sim/pf2eBenchmarks';
import {
  CardSpecialTag,
  FactionPack,
  FrequencyTag,
  GearCardDef,
  HeroCorePowerKey,
  HeroSlot,
  HeroUnit,
  InstantCardDef,
  InstantEffectKey,
  MinionSquadUnit,
  OriginTag,
  SlotShape,
  TacticalRole,
} from '../../sim/types';
import { useContentStore } from '../../store/contentStore';
import { useGameStore } from '../../store/gameStore';

type StudioTab = 'DOCTRINE' | 'GEAR' | 'HEROES' | 'MINIONS_INSTANTS';

const THEME_COLORS = ['#38bdf8', '#34d399', '#f59e0b', '#a855f7', '#f43f5e', '#ec4899'];

const SPECIAL_TAGS: { value: '' | CardSpecialTag; label: string }[] = [
  { value: '', label: 'None' },
  { value: 'PAINT_TARGET', label: 'Paint Target (-2 DEF)' },
  { value: 'SPOTTED', label: 'Spotted (-1 DEF & Bonded +1 Acc)' },
  { value: 'ARMOR_PIERCING', label: 'Armor-Piercing (Tag)' },
  { value: 'SMOKE_COVER', label: 'Smoke Cover (+2 DEF Aura)' },
  { value: 'FIELD_REPAIR_KIT', label: 'Field Repair Kit (Repair +2 HP)' },
  { value: 'SURGE_MOVE', label: 'Surge Move (Ground)' },
  { value: 'JUMP_MOVE', label: 'Jump Move (Ignore Blocking)' },
  { value: 'TUNNEL_MOVE', label: 'Tunnel Move (Ignore Blocking)' },
  { value: 'OVERCLOCK_BURST', label: 'Overclock Burst' },
  { value: 'WEAKEN_TARGET', label: 'Weaken Target (-2 DEF on Hit)' },
  { value: 'BURST_RETALIATION', label: 'Burst Retaliation (+Degrade Radius)' },
  { value: 'SELF_RESTORE_BURST', label: 'Self Restore (+4 HP & Repair 1)' },
];

const INSTANT_EFFECT_KEYS: { key: InstantEffectKey; label: string }[] = [
  { key: 'EMERGENCY_BRACE', label: 'Reaction: +2 DEF vs incoming attack' },
  { key: 'REACTIVE_WARD', label: 'Reaction: +3 DEF vs incoming attack' },
  { key: 'TACTICAL_DISENGAGE', label: 'Reaction: -3 Attacker Acc & Slide 2"' },
  { key: 'SNAP_SWAP', label: 'Reaction: Instant Backpack Swap before hit' },
  { key: 'THORN_BACKLASH', label: 'Reaction: 2 DMG to attacker & Weaken (-2 DEF)' },
  { key: 'COVERING_FIRE', label: 'Your Turn: Minion squad +2 Acc' },
  { key: 'QUICK_SWAP', label: 'Any: Free Field Swap on Hero' },
  { key: 'RAPID_HARNESS_SWAP', label: 'Any: Free Rapid Harness Swap on Hero' },
  { key: 'SUPPRESSIVE_VOLLEY', label: 'Your Turn: Suppress enemy (-2 Acc) & Push 1"' },
  { key: 'FIELD_TRIAGE', label: 'Any: Heal Hero +4 Core HP' },
  { key: 'TARGET_LOCK', label: 'Your Turn: Paint enemy (-2 DEF)' },
  { key: 'CROSSFIRE_PROTOCOL', label: 'Your Turn: Source Hero & Bonded Squad +2 Acc' },
  { key: 'PRECISION_OVERRIDE', label: 'Your Turn: Lower Breach Crit threshold by 1' },
  { key: 'SIPHON_MINION', label: 'Your Turn: Free Minion Sacrifice Repair' },
  { key: 'VOLATILE_VENT', label: 'Any: 3" Burst dealing 3 DMG around Hero' },
  { key: 'SWARM_SURGE', label: 'Your Turn: Minion squad +2" Speed & +2 Acc' },
  { key: 'ATTRITION_BURST', label: 'Your Turn: 3 DMG burst to target enemy' },
  { key: 'ADRENAL_SURGE', label: 'Your Turn: Target Hero +1 Action Pip (◆)' },
  { key: 'KINETIC_PULL', label: 'Your Turn: Pull enemy 3" toward Source Hero' },
  { key: 'EMERGENCY_MEND', label: 'Any: Repair 1 DAMAGED card & heal +2 HP' },
];

export const FactionStudioView: React.FC = () => {
  const {
    factions,
    scenarios,
    activeFactionId,
    matchScenarioId,
    setActiveFaction,
    createFaction,
    duplicateFaction,
    updateFactionMeta,
    deleteFaction,
    upsertGearCard,
    deleteGearCard,
    upsertHero,
    deleteHero,
    upsertMinion,
    deleteMinion,
    upsertInstantCard,
    deleteInstantCard,
    resetToBuiltInDefaults,
  } = useContentStore();

  const { launchCustomMatch, setExportModalOpen, showToast } = useGameStore();

  const pack: FactionPack =
    factions.find((f) => f.meta.id === activeFactionId) ?? factions[0];

  const [tab, setTab] = useState<StudioTab>('DOCTRINE');
  const [newFactionOpen, setNewFactionOpen] = useState(false);
  const [newFactionName, setNewFactionName] = useState('');
  const [newFactionShort, setNewFactionShort] = useState('');
  const [newFactionColor, setNewFactionColor] = useState('#f59e0b');

  // Selection IDs inside sub-tabs
  const [selGearId, setSelGearId] = useState<string>(pack.gearCards[0]?.id ?? '');
  const [selHeroId, setSelHeroId] = useState<string>(pack.heroes[0]?.id ?? '');
  const [selMinionId, setSelMinionId] = useState<string>(pack.minions[0]?.id ?? '');
  const [selInstantId, setSelInstantId] = useState<string>(pack.instantCards[0]?.id ?? '');

  // Benchmark assistant states
  const [gearBenchLv, setGearBenchLv] = useState(6);
  const [heroBenchLv, setHeroBenchLv] = useState(7);
  const [heroBenchDef, setHeroBenchDef] = useState<Pf2eAptitude>('High');
  const [heroBenchAtk, setHeroBenchAtk] = useState<Pf2eAptitude>('High');
  const [heroBenchHp, setHeroBenchHp] = useState<'Low' | 'Moderate' | 'High'>('Moderate');
  const [minionBenchLv, setMinionBenchLv] = useState(3);

  const selectedGear =
    pack.gearCards.find((g) => g.id === selGearId) ?? pack.gearCards[0] ?? null;
  const selectedHero =
    pack.heroes.find((h) => h.id === selHeroId) ?? pack.heroes[0] ?? null;
  const selectedMinion =
    pack.minions.find((m) => m.id === selMinionId) ?? pack.minions[0] ?? null;
  const selectedInstant =
    pack.instantCards.find((i) => i.id === selInstantId) ?? pack.instantCards[0] ?? null;

  const estimatedTotalPoints = useMemo(() => {
    const heroPts = pack.heroes.reduce(
      (sum, h) =>
        sum +
        calculateChassisPointCost({
          level: 7,
          slotCount: h.slots.length,
          tier: 'HERO',
          hasExtremeAptitude: h.baseAcc >= 3 || h.baseDef >= 13,
        }),
      0
    );
    const minionPts =
      pack.minions.length *
      calculateChassisPointCost({ level: 3, slotCount: 0, tier: 'MINION' });
    const gearPts = pack.gearCards.reduce(
      (sum, g) =>
        sum +
        calculateModulePointCost({
          itemLevel: g.dmg >= 5 || g.defBonus >= 3 ? 7 : 6,
          pips: g.defBonus >= 3 ? 2 : 1,
        }),
      0
    );
    return heroPts + minionPts + gearPts;
  }, [pack]);

  const handlePlaytestFaction = () => {
    const opponent =
      factions.find((f) => f.meta.id !== pack.meta.id) ?? factions[0];
    const scenario =
      scenarios.find((s) => s.id === matchScenarioId) ?? scenarios[0];
    launchCustomMatch({
      factionA: pack,
      factionB: opponent,
      scenario,
    });
  };

  const handleCreateFaction = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFactionName.trim()) return;
    const created = createFaction(
      newFactionName.trim(),
      newFactionShort.trim() || newFactionName.trim().slice(0, 10),
      newFactionColor
    );
    setNewFactionOpen(false);
    setNewFactionName('');
    setNewFactionShort('');
    setSelGearId(created.gearCards[0]?.id ?? '');
    setSelHeroId(created.heroes[0]?.id ?? '');
    setSelMinionId(created.minions[0]?.id ?? '');
    setSelInstantId(created.instantCards[0]?.id ?? '');
    showToast(`Created faction "${created.meta.name}"`, 'success');
  };

  const handleAddGear = () => {
    const idx = pack.gearCards.length + 1;
    const newId = `${pack.meta.id.toLowerCase()}_gear_${Date.now().toString(36).slice(-4)}_${idx}`;
    const card: GearCardDef = {
      id: newId,
      name: `Custom Module ${idx}`,
      faction: pack.meta.id,
      originTag: 'Tech',
      slotShape: 'Offense',
      frequency: 'At-Will',
      kind: 'ATTACK',
      pipCost: 1,
      rangeIn: 8,
      accMod: 1,
      dmg: 4,
      grazeDmg: 0,
      aoeRadiusIn: 0,
      defBonus: 0,
      speedBonus: 0,
      description: 'Range 8", +1 Acc, 4 DMG.',
    };
    upsertGearCard(pack.meta.id, card);
    setSelGearId(card.id);
  };

  const handleAddHero = () => {
    const idx = pack.heroes.length + 1;
    const lower = pack.meta.id.toLowerCase();
    const id = `${lower}_hero_${Date.now().toString(36).slice(-4)}_${idx}`;
    const hero: HeroUnit = {
      kind: 'HERO',
      id,
      name: `${pack.meta.shortName} Hero ${idx}`,
      callsign: `H${idx}`,
      title: 'Strike Officer',
      chassisName: 'Modular 4-Slot Frame',
      faction: pack.meta.id,
      role: 'Striker',
      size: 1,
      pos: { x: 4.5, y: Math.min(20, 6 + idx * 4) },
      maxCoreHp: 16,
      coreHp: 16,
      baseDef: 12,
      baseSpeedIn: 6,
      baseAcc: 2,
      passiveName: 'Field Adaptation',
      passiveDesc: 'Custom hero passive.',
      corePowerId: `${id}_core`,
      corePowerKey: 'PRECISION_CALIBRATION',
      corePowerName: 'Focus Calibration',
      corePowerDesc: '1/Match (◆): Gain +3 Acc and +2 DMG on next attack.',
      corePowerUsed: false,
      slots: [
        { slotId: `${id}_offense`, label: 'Offense', shape: 'Offense', isGraftWild: false, card: null },
        { slotId: `${id}_defense`, label: 'Defense', shape: 'Defense', isGraftWild: false, card: null },
        { slotId: `${id}_mobility`, label: 'Mobility', shape: 'Mobility', isGraftWild: false, card: null },
        { slotId: `${id}_core`, label: 'Core', shape: 'Core', isGraftWild: false, card: null },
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
      bondedMinionId: pack.minions[0]?.id ?? null,
    };
    upsertHero(pack.meta.id, hero);
    setSelHeroId(hero.id);
  };

  const handleAddMinion = () => {
    const idx = pack.minions.length + 1;
    const lower = pack.meta.id.toLowerCase();
    const id = `${lower}_squad_${Date.now().toString(36).slice(-4)}_${idx}`;
    const minion: MinionSquadUnit = {
      kind: 'MINION',
      id,
      name: `${pack.meta.shortName} Squad ${idx}`,
      callsignPrefix: String.fromCharCode(64 + idx),
      faction: pack.meta.id,
      bondedHeroId: pack.heroes[0]?.id ?? '',
      size: 1,
      models: [
        { tokenId: `${id}_1`, pos: { x: 6.0, y: 7.5 }, alive: true },
        { tokenId: `${id}_2`, pos: { x: 6.0, y: 9.5 }, alive: true },
        { tokenId: `${id}_3`, pos: { x: 4.5, y: 8.5 }, alive: true },
      ],
      maxModels: 3,
      hpPerModel: 7,
      currentSquadHp: 21,
      baseDef: 11,
      baseSpeedIn: 5,
      baseAcc: 0,
      dmgPerModel: 2,
      weaponName: 'Squad Weapon',
      rangeIn: 8,
      actionPips: 3,
      maxActionPips: 3,
      hasAttackedThisActivation: false,
      reactionAvailable: true,
      hasActivatedThisRound: false,
      aimBonus: 0,
      statuses: createEmptyStatuses(),
    };
    upsertMinion(pack.meta.id, minion);
    setSelMinionId(minion.id);
  };

  const handleAddInstant = () => {
    const idx = pack.instantCards.length + 1;
    const lower = pack.meta.id.toLowerCase();
    const id = `${lower}_inst_${Date.now().toString(36).slice(-4)}_${idx}`;
    const sourceHero = pack.heroes[0];
    const card: InstantCardDef = {
      id,
      name: `Tactical Card ${idx}`,
      faction: pack.meta.id,
      heroSourceId: sourceHero?.id ?? '',
      heroSourceName: sourceHero?.name ?? pack.meta.shortName,
      momentumCost: 1,
      timing: 'YOUR_TURN',
      effectKey: 'TARGET_LOCK',
      description: 'Target enemy becomes Painted (-2 DEF until round end).',
    };
    upsertInstantCard(pack.meta.id, card);
    setSelInstantId(card.id);
  };

  const updateHeroSlotCard = (hero: HeroUnit, slotIndex: number, defId: string) => {
    const nextHero = structuredClone(hero);
    const slot = nextHero.slots[slotIndex];
    if (!slot) return;
    slot.card = defId
      ? {
          instanceId: `${hero.id}_slot_${slotIndex}_${defId}`,
          defId,
          condition: 'INTACT',
          isExpended: false,
          onCooldown: false,
        }
      : null;
    upsertHero(pack.meta.id, nextHero);
  };

  const updateHeroBackpackCard = (hero: HeroUnit, bpIndex: number, defId: string) => {
    const nextHero = structuredClone(hero);
    nextHero.backpack[bpIndex] = defId
      ? {
          instanceId: `${hero.id}_bp_${bpIndex}_${defId}`,
          defId,
          condition: 'INTACT',
          isExpended: false,
          onCooldown: false,
        }
      : null;
    upsertHero(pack.meta.id, nextHero);
  };

  const resizeHeroSlots = (hero: HeroUnit, count: number) => {
    const clamped = Math.max(3, Math.min(5, count));
    const nextHero = structuredClone(hero);
    const shapes: SlotShape[] = ['Offense', 'Defense', 'Mobility', 'Core', 'Core'];
    while (nextHero.slots.length < clamped) {
      const idx = nextHero.slots.length;
      const shape = shapes[idx] ?? 'Core';
      const newSlot: HeroSlot = {
        slotId: `${hero.id}_slot_${idx + 1}`,
        label: idx === 4 ? 'Utility' : shape,
        shape,
        isGraftWild: idx === 4,
        card: null,
      };
      nextHero.slots.push(newSlot);
    }
    while (nextHero.slots.length > clamped) {
      nextHero.slots.pop();
    }
    upsertHero(pack.meta.id, nextHero);
  };

  const resizeHeroBackpack = (hero: HeroUnit, capacity: number) => {
    const clamped = Math.max(1, Math.min(4, capacity));
    const nextHero = structuredClone(hero);
    nextHero.backpackCapacity = clamped;
    while (nextHero.backpack.length < clamped) nextHero.backpack.push(null);
    while (nextHero.backpack.length > clamped) nextHero.backpack.pop();
    upsertHero(pack.meta.id, nextHero);
  };

  const updateMinionModelCount = (squad: MinionSquadUnit, count: number, centerX?: number, centerY?: number) => {
    const clamped = Math.max(2, Math.min(6, count));
    const cx =
      centerX ??
      (squad.models.length > 0
        ? squad.models.reduce((s, m) => s + m.pos.x, 0) / squad.models.length
        : 6);
    const cy =
      centerY ??
      (squad.models.length > 0
        ? squad.models.reduce((s, m) => s + m.pos.y, 0) / squad.models.length
        : 12);

    const models = Array.from({ length: clamped }).map((_, i) => {
      const ang = (i / clamped) * Math.PI * 2;
      const r = 1.4;
      return {
        tokenId: `${squad.id}_m${i + 1}`,
        pos: {
          x: Number(Math.max(1, Math.min(35, cx + Math.cos(ang) * r)).toFixed(2)),
          y: Number(Math.max(1, Math.min(23, cy + Math.sin(ang) * r)).toFixed(2)),
        },
        alive: true,
      };
    });
    upsertMinion(pack.meta.id, {
      ...squad,
      maxModels: clamped,
      models,
      currentSquadHp: clamped * squad.hpPerModel,
    });
  };

  return (
    <div className="flex-1 min-h-0 flex bg-slate-950 text-slate-100 overflow-hidden">
      {/* Left Sidebar: Faction Switcher & Sub-Tabs */}
      <aside className="w-72 shrink-0 bg-slate-900 border-r border-slate-800 flex flex-col">
        <div className="p-3 border-b border-slate-800 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Faction Registry ({factions.length})
            </span>
            <button
              onClick={() => setNewFactionOpen((o) => !o)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-semibold cursor-pointer"
            >
              <Plus className="w-3 h-3" /> New
            </button>
          </div>

          {newFactionOpen && (
            <form onSubmit={handleCreateFaction} className="p-2.5 rounded-lg bg-slate-800/90 border border-slate-700 space-y-2">
              <input
                type="text"
                placeholder="Faction Full Name"
                value={newFactionName}
                onChange={(e) => setNewFactionName(e.target.value)}
                className="w-full px-2 py-1 rounded bg-slate-900 border border-slate-700 text-xs text-white"
              />
              <div className="flex gap-1.5">
                <input
                  type="text"
                  placeholder="Short Name"
                  value={newFactionShort}
                  onChange={(e) => setNewFactionShort(e.target.value)}
                  className="flex-1 px-2 py-1 rounded bg-slate-900 border border-slate-700 text-xs text-white"
                />
                <input
                  type="color"
                  value={newFactionColor}
                  onChange={(e) => setNewFactionColor(e.target.value)}
                  className="w-8 h-7 rounded bg-slate-900 border border-slate-700 cursor-pointer"
                />
              </div>
              <button
                type="submit"
                className="w-full py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
              >
                Create Faction Pack
              </button>
            </form>
          )}

          <div className="space-y-1 max-h-40 overflow-y-auto pr-1">
            {factions.map((f) => {
              const isActive = f.meta.id === pack.meta.id;
              return (
                <button
                  key={f.meta.id}
                  onClick={() => setActiveFaction(f.meta.id)}
                  className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg border text-left text-xs transition cursor-pointer ${
                    isActive
                      ? 'bg-slate-800 border-sky-400/80 text-white font-semibold'
                      : 'bg-slate-900/60 border-slate-800 text-slate-300 hover:bg-slate-800/60'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: f.meta.colorHex ?? '#38bdf8' }}
                    />
                    <span className="truncate">{f.meta.name}</span>
                  </div>
                  <span className="text-[10px] font-mono text-slate-400 shrink-0">
                    {f.heroes.length}H/{f.minions.length}M
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex gap-1.5">
            <button
              onClick={() => duplicateFaction(pack.meta.id)}
              className="flex-1 inline-flex items-center justify-center gap-1 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] text-slate-200 cursor-pointer"
            >
              <Copy className="w-3 h-3" /> Duplicate
            </button>
            <button
              onClick={() => deleteFaction(pack.meta.id)}
              disabled={factions.length <= 1}
              className="inline-flex items-center justify-center gap-1 px-2.5 py-1 rounded bg-slate-800 hover:bg-rose-950 border border-slate-700 text-[11px] text-rose-300 disabled:opacity-40 cursor-pointer"
              title="Delete Faction"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        </div>

        {/* Studio Sub-Navigation */}
        <nav className="p-2.5 space-y-1 flex-1">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 px-2 pb-1">
            Authoring Tabs
          </div>
          {[
            { id: 'DOCTRINE' as const, label: '1. Doctrine & Twist', icon: Shield, badge: pack.meta.shortName },
            { id: 'GEAR' as const, label: '2. Gear & Modules', icon: Swords, badge: `${pack.gearCards.length}` },
            { id: 'HEROES' as const, label: '3. Hero Chassis', icon: Sparkles, badge: `${pack.heroes.length}` },
            {
              id: 'MINIONS_INSTANTS' as const,
              label: '4. Minions & Instants',
              icon: Users,
              badge: `${pack.minions.length}/${pack.instantCards.length}`,
            },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition cursor-pointer ${
                  active
                    ? 'bg-sky-600/20 border border-sky-500/60 text-sky-200'
                    : 'text-slate-300 hover:bg-slate-800/70 border border-transparent'
                }`}
              >
                <span className="inline-flex items-center gap-2">
                  <Icon className="w-3.5 h-3.5" />
                  {item.label}
                </span>
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                  {item.badge}
                </span>
              </button>
            );
          })}
        </nav>

        {/* Footer Actions */}
        <div className="p-3 border-t border-slate-800 space-y-2">
          <button
            onClick={handlePlaytestFaction}
            className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer shadow"
          >
            <Play className="w-3.5 h-3.5" /> Playtest Faction in Sandbox
          </button>
          <div className="flex gap-1.5">
            <button
              onClick={() => setExportModalOpen(true)}
              className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-semibold text-slate-200 cursor-pointer"
            >
              <Package className="w-3.5 h-3.5" /> Export JSON / .ts
            </button>
            <button
              onClick={() => {
                resetToBuiltInDefaults();
                showToast('Restored built-in Vanguard & Outriders defaults.', 'info');
              }}
              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 cursor-pointer"
              title="Reset Built-In Defaults"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Editor Workspace */}
      <main className="flex-1 min-w-0 overflow-y-auto p-5">
        {tab === 'DOCTRINE' && (
          <div className="max-w-3xl space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h1 className="text-lg font-extrabold text-white">
                  Faction Identity &amp; Degradation Doctrine
                </h1>
                <p className="text-xs text-slate-400">
                  Configure faction metadata, Field Swap/Repair economy, and universal Degradation Twist rules.
                </p>
              </div>
              <div className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs font-mono text-amber-300">
                Est. Roster Value: {estimatedTotalPoints} pts
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-900 border border-slate-800 rounded-xl p-4">
              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-400 mb-1">
                  Faction Display Name
                </label>
                <input
                  type="text"
                  value={pack.meta.name}
                  onChange={(e) => updateFactionMeta(pack.meta.id, { name: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-400 mb-1">
                  Short Name (HUD Badge)
                </label>
                <input
                  type="text"
                  value={pack.meta.shortName}
                  onChange={(e) => updateFactionMeta(pack.meta.id, { shortName: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-400 mb-1">
                  Faction ID Key
                </label>
                <input
                  type="text"
                  value={pack.meta.id}
                  onChange={(e) => updateFactionMeta(pack.meta.id, { id: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-sm font-mono text-sky-300"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-400 mb-1">
                  Accent Color
                </label>
                <div className="flex items-center gap-2">
                  {THEME_COLORS.map((hex) => (
                    <button
                      key={hex}
                      onClick={() => updateFactionMeta(pack.meta.id, { colorHex: hex })}
                      className={`w-7 h-7 rounded-full border-2 cursor-pointer ${
                        pack.meta.colorHex === hex ? 'border-white scale-110' : 'border-transparent'
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                  <input
                    type="color"
                    value={pack.meta.colorHex ?? '#38bdf8'}
                    onChange={(e) => updateFactionMeta(pack.meta.id, { colorHex: e.target.value })}
                    className="w-8 h-7 rounded bg-slate-950 border border-slate-700 cursor-pointer"
                  />
                </div>
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-4">
              <h2 className="text-sm font-bold text-white">Engine Twist &amp; Logistics Mechanics</h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="flex items-start gap-2.5 p-3 rounded-lg bg-slate-950 border border-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pack.meta.freeFirstSwap}
                    onChange={(e) =>
                      updateFactionMeta(pack.meta.id, { freeFirstSwap: e.target.checked })
                    }
                    className="mt-1 accent-sky-500"
                  />
                  <div>
                    <div className="text-xs font-bold text-white">Free 1st Field Swap (0 ◆)</div>
                    <div className="text-[11px] text-slate-400">
                      First Backpack swap per activation costs 0 Action Pips.
                    </div>
                  </div>
                </label>

                <div className="p-3 rounded-lg bg-slate-950 border border-slate-800">
                  <div className="text-xs font-bold text-white mb-1">Field Repair Cost</div>
                  <select
                    value={pack.meta.fieldRepairPipCost}
                    onChange={(e) =>
                      updateFactionMeta(pack.meta.id, {
                        fieldRepairPipCost: Number(e.target.value),
                      })
                    }
                    className="w-full px-2 py-1 rounded bg-slate-900 border border-slate-700 text-xs text-white"
                  >
                    <option value={1}>1 Pip (1 ◆ Quick Repair)</option>
                    <option value={2}>2 Pips (2 ◆◆ Standard)</option>
                  </select>
                </div>

                <label className="flex items-start gap-2.5 p-3 rounded-lg bg-slate-950 border border-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pack.meta.canRecycleMinion}
                    onChange={(e) =>
                      updateFactionMeta(pack.meta.id, { canRecycleMinion: e.target.checked })
                    }
                    className="mt-1 accent-emerald-500"
                  />
                  <div>
                    <div className="text-xs font-bold text-white">Minion Sacrifice Repair</div>
                    <div className="text-[11px] text-slate-400">
                      Consume 1 tethered Minion model (◆) to repair 1 card &amp; heal +2 HP.
                    </div>
                  </div>
                </label>
              </div>

              <div className="p-3.5 rounded-lg bg-slate-950 border border-slate-800 space-y-3">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(pack.meta.degradeBurst)}
                    onChange={(e) =>
                      updateFactionMeta(pack.meta.id, {
                        degradeBurst: e.target.checked
                          ? { baseRadiusIn: 3, baseDmg: 2, label: 'Volatile Shed' }
                          : undefined,
                      })
                    }
                    className="accent-emerald-500"
                  />
                  <span className="text-xs font-bold text-white">
                    Volatile Degradation Burst (Rule 9.5 Template 3)
                  </span>
                </label>

                {pack.meta.degradeBurst && (
                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[10px] text-slate-400 mb-1">Burst Label</label>
                      <input
                        type="text"
                        value={pack.meta.degradeBurst.label}
                        onChange={(e) =>
                          updateFactionMeta(pack.meta.id, {
                            degradeBurst: { ...pack.meta.degradeBurst!, label: e.target.value },
                          })
                        }
                        className="w-full px-2 py-1 rounded bg-slate-900 border border-slate-700 text-xs text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-400 mb-1">Base Radius (")</label>
                      <input
                        type="number"
                        min={1}
                        max={6}
                        step={0.5}
                        value={pack.meta.degradeBurst.baseRadiusIn}
                        onChange={(e) =>
                          updateFactionMeta(pack.meta.id, {
                            degradeBurst: {
                              ...pack.meta.degradeBurst!,
                              baseRadiusIn: Number(e.target.value),
                            },
                          })
                        }
                        className="w-full px-2 py-1 rounded bg-slate-900 border border-slate-700 text-xs text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-400 mb-1">Base DMG</label>
                      <input
                        type="number"
                        min={1}
                        max={8}
                        value={pack.meta.degradeBurst.baseDmg}
                        onChange={(e) =>
                          updateFactionMeta(pack.meta.id, {
                            degradeBurst: {
                              ...pack.meta.degradeBurst!,
                              baseDmg: Number(e.target.value),
                            },
                          })
                        }
                        className="w-full px-2 py-1 rounded bg-slate-900 border border-slate-700 text-xs text-white"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {tab === 'GEAR' && (
          <div className="flex gap-5 h-full">
            <div className="w-64 shrink-0 bg-slate-900 border border-slate-800 rounded-xl p-3 flex flex-col">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold text-slate-300">
                  Gear Library ({pack.gearCards.length})
                </span>
                <button
                  onClick={handleAddGear}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-bold cursor-pointer"
                >
                  <Plus className="w-3 h-3" /> Add
                </button>
              </div>
              <div className="space-y-1.5 overflow-y-auto flex-1 pr-1">
                {pack.gearCards.map((g) => (
                  <button
                    key={g.id}
                    onClick={() => setSelGearId(g.id)}
                    className={`w-full text-left px-2.5 py-2 rounded-lg border text-xs cursor-pointer ${
                      selectedGear?.id === g.id
                        ? 'bg-sky-950/60 border-sky-400 text-white'
                        : 'bg-slate-950/70 border-slate-800 text-slate-300 hover:bg-slate-800/70'
                    }`}
                  >
                    <div className="font-bold truncate">{g.name}</div>
                    <div className="text-[10px] text-slate-400">
                      {g.slotShape} · {g.frequency} · {g.kind}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {selectedGear ? (
              <div className="flex-1 max-w-3xl space-y-4">
                <div className="flex items-center justify-between bg-slate-900 border border-slate-800 rounded-xl p-3">
                  <div className="flex items-center gap-3">
                    <Wand2 className="w-4 h-4 text-amber-300" />
                    <span className="text-xs font-bold text-slate-200">
                      PF2e Gear Level Preset:
                    </span>
                    <select
                      value={gearBenchLv}
                      onChange={(e) => setGearBenchLv(Number(e.target.value))}
                      className="px-2 py-1 rounded bg-slate-950 border border-slate-700 text-xs text-white"
                    >
                      {[4, 5, 6, 7, 8, 9, 10].map((lv) => (
                        <option key={lv} value={lv}>
                          Item Lv.{lv}
                        </option>
                      ))}
                    </select>
                    <button
                      onClick={() => {
                        const preset = getGearBenchmarkPreset(
                          gearBenchLv,
                          selectedGear.slotShape,
                          selectedGear.frequency
                        );
                        upsertGearCard(pack.meta.id, {
                          ...selectedGear,
                          dmg: preset.dmg,
                          accMod: preset.accMod,
                          defBonus: preset.defBonus,
                          speedBonus: preset.speedBonus,
                          rangeIn: preset.rangeIn,
                        });
                        showToast(`Applied PF2e Lv.${gearBenchLv} benchmark (${preset.pointCost} pts)`, 'info');
                      }}
                      className="px-2.5 py-1 rounded bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold cursor-pointer"
                    >
                      Apply Benchmark
                    </button>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono text-amber-300">
                      {calculateModulePointCost({
                        itemLevel: gearBenchLv,
                        pips: selectedGear.defBonus >= 3 ? 2 : 1,
                      })}{' '}
                      pts
                    </span>
                    <button
                      onClick={() => deleteGearCard(pack.meta.id, selectedGear.id)}
                      className="p-1.5 rounded bg-slate-800 hover:bg-rose-950 text-rose-300 cursor-pointer"
                      title="Delete Gear Card"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                  <div className="col-span-2">
                    <label className="block text-[10px] uppercase text-slate-400 mb-1">Card Name</label>
                    <input
                      type="text"
                      value={selectedGear.name}
                      onChange={(e) =>
                        upsertGearCard(pack.meta.id, { ...selectedGear, name: e.target.value })
                      }
                      className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] uppercase text-slate-400 mb-1">Slot Shape</label>
                    <select
                      value={selectedGear.slotShape}
                      onChange={(e) =>
                        upsertGearCard(pack.meta.id, {
                          ...selectedGear,
                          slotShape: e.target.value as SlotShape,
                        })
                      }
                      className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-white"
                    >
                      {(['Offense', 'Defense', 'Mobility', 'Core'] as SlotShape[]).map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] uppercase text-slate-400 mb-1">Origin Tag</label>
                    <select
                      value={selectedGear.originTag}
                      onChange={(e) =>
                        upsertGearCard(pack.meta.id, {
                          ...selectedGear,
                          originTag: e.target.value as OriginTag,
                        })
                      }
                      className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-white"
                    >
                      {(['Tech', 'Steam', 'Flux', 'Bio', 'Myco'] as OriginTag[]).map((o) => (
                        <option key={o} value={o}>{o}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] uppercase text-slate-400 mb-1">Frequency</label>
                    <select
                      value={selectedGear.frequency}
                      onChange={(e) =>
                        upsertGearCard(pack.meta.id, {
                          ...selectedGear,
                          frequency: e.target.value as FrequencyTag,
                        })
                      }
                      className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-white"
                    >
                      {(['At-Will', 'Cooldown', 'Burn'] as FrequencyTag[]).map((f) => (
                        <option key={f} value={f}>{f}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] uppercase text-slate-400 mb-1">Card Kind</label>
                    <select
                      value={selectedGear.kind}
                      onChange={(e) =>
                        upsertGearCard(pack.meta.id, {
                          ...selectedGear,
                          kind: e.target.value as GearCardDef['kind'],
                        })
                      }
                      className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-white"
                    >
                      <option value="ATTACK">ATTACK</option>
                      <option value="PASSIVE_DEFENSE">PASSIVE_DEFENSE</option>
                      <option value="UTILITY">UTILITY</option>
                      <option value="HYBRID">HYBRID</option>
                    </select>
                  </div>

                  {[
                    { key: 'pipCost', label: 'Pip Cost (◆)' },
                    { key: 'rangeIn', label: 'Range (")' },
                    { key: 'accMod', label: 'Acc Mod' },
                    { key: 'dmg', label: 'Base DMG' },
                    { key: 'grazeDmg', label: 'Graze DMG' },
                    { key: 'aoeRadiusIn', label: 'AoE Radius (")' },
                    { key: 'defBonus', label: 'Passive DEF Bonus' },
                    { key: 'speedBonus', label: 'Passive Speed Bonus' },
                  ].map((field) => (
                    <div key={field.key}>
                      <label className="block text-[10px] uppercase text-slate-400 mb-1">
                        {field.label}
                      </label>
                      <input
                        type="number"
                        step={field.key === 'aoeRadiusIn' ? 0.5 : 1}
                        value={Number(selectedGear[field.key as keyof GearCardDef] ?? 0)}
                        onChange={(e) =>
                          upsertGearCard(pack.meta.id, {
                            ...selectedGear,
                            [field.key]: Number(e.target.value),
                          })
                        }
                        className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-white"
                      />
                    </div>
                  ))}

                  <div>
                    <label className="block text-[10px] uppercase text-slate-400 mb-1">
                      Overclock Bonus DMG
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={6}
                      value={selectedGear.overclockBonusDmg ?? 0}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        upsertGearCard(pack.meta.id, {
                          ...selectedGear,
                          overclockBonusDmg: val > 0 ? val : undefined,
                        });
                      }}
                      className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] uppercase text-slate-400 mb-1">
                      Forced Move Type
                    </label>
                    <select
                      value={selectedGear.forcedMove?.type ?? ''}
                      onChange={(e) => {
                        const t = e.target.value as '' | 'PUSH' | 'PULL' | 'SLIDE';
                        upsertGearCard(pack.meta.id, {
                          ...selectedGear,
                          forcedMove: t
                            ? { type: t, distanceIn: selectedGear.forcedMove?.distanceIn ?? 1 }
                            : undefined,
                        });
                      }}
                      className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-white"
                    >
                      <option value="">None</option>
                      <option value="PUSH">PUSH</option>
                      <option value="PULL">PULL</option>
                      <option value="SLIDE">SLIDE</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] uppercase text-slate-400 mb-1">
                      Forced Move Dist (")
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={6}
                      disabled={!selectedGear.forcedMove}
                      value={selectedGear.forcedMove?.distanceIn ?? 0}
                      onChange={(e) =>
                        selectedGear.forcedMove &&
                        upsertGearCard(pack.meta.id, {
                          ...selectedGear,
                          forcedMove: {
                            ...selectedGear.forcedMove,
                            distanceIn: Number(e.target.value),
                          },
                        })
                      }
                      className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-white disabled:opacity-40"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] uppercase text-slate-400 mb-1">
                      Engine Special Tag
                    </label>
                    <select
                      value={selectedGear.specialTag ?? ''}
                      onChange={(e) =>
                        upsertGearCard(pack.meta.id, {
                          ...selectedGear,
                          specialTag: (e.target.value || undefined) as CardSpecialTag | undefined,
                        })
                      }
                      className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-white"
                    >
                      {SPECIAL_TAGS.map((st) => (
                        <option key={st.label} value={st.value}>{st.label}</option>
                      ))}
                    </select>
                  </div>

                  <div className="col-span-3">
                    <label className="block text-[10px] uppercase text-slate-400 mb-1">
                      Card Rules Description
                    </label>
                    <textarea
                      rows={2}
                      value={selectedGear.description}
                      onChange={(e) =>
                        upsertGearCard(pack.meta.id, { ...selectedGear, description: e.target.value })
                      }
                      className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-white"
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div className="text-sm text-slate-400">Add a gear card to begin editing.</div>
            )}
          </div>
        )}

        {tab === 'HEROES' && (
          <div className="flex gap-5 h-full">
            <div className="w-60 shrink-0 bg-slate-900 border border-slate-800 rounded-xl p-3 flex flex-col">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold text-slate-300">
                  Heroes ({pack.heroes.length})
                </span>
                <button
                  onClick={handleAddHero}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-bold cursor-pointer"
                >
                  <Plus className="w-3 h-3" /> Add
                </button>
              </div>
              <div className="space-y-1.5 overflow-y-auto flex-1 pr-1">
                {pack.heroes.map((h) => (
                  <button
                    key={h.id}
                    onClick={() => setSelHeroId(h.id)}
                    className={`w-full text-left px-2.5 py-2 rounded-lg border text-xs cursor-pointer ${
                      selectedHero?.id === h.id
                        ? 'bg-sky-950/60 border-sky-400 text-white'
                        : 'bg-slate-950/70 border-slate-800 text-slate-300 hover:bg-slate-800/70'
                    }`}
                  >
                    <div className="font-bold truncate">{h.name}</div>
                    <div className="text-[10px] text-slate-400">
                      {h.role} · Size {h.size} · {h.maxCoreHp} HP
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {selectedHero ? (
              <div className="flex-1 max-w-4xl space-y-4">
                {/* PF2e Hero Benchmark Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900 border border-slate-800 rounded-xl p-3 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <Wand2 className="w-4 h-4 text-amber-300" />
                    <span className="font-bold text-slate-200">PF2e Chassis Preset:</span>
                    <select
                      value={heroBenchLv}
                      onChange={(e) => setHeroBenchLv(Number(e.target.value))}
                      className="px-2 py-1 rounded bg-slate-950 border border-slate-700 text-white"
                    >
                      {[6, 7, 8, 9, 10].map((lv) => (
                        <option key={lv} value={lv}>Lv.{lv}</option>
                      ))}
                    </select>
                    <select
                      value={heroBenchDef}
                      onChange={(e) => setHeroBenchDef(e.target.value as Pf2eAptitude)}
                      className="px-2 py-1 rounded bg-slate-950 border border-slate-700 text-white"
                    >
                      {(['Low', 'Moderate', 'High', 'Extreme'] as Pf2eAptitude[]).map((a) => (
                        <option key={a} value={a}>DEF: {a}</option>
                      ))}
                    </select>
                    <select
                      value={heroBenchAtk}
                      onChange={(e) => setHeroBenchAtk(e.target.value as Pf2eAptitude)}
                      className="px-2 py-1 rounded bg-slate-950 border border-slate-700 text-white"
                    >
                      {(['Low', 'Moderate', 'High', 'Extreme'] as Pf2eAptitude[]).map((a) => (
                        <option key={a} value={a}>ATK: {a}</option>
                      ))}
                    </select>
                    <select
                      value={heroBenchHp}
                      onChange={(e) => setHeroBenchHp(e.target.value as 'Low' | 'Moderate' | 'High')}
                      className="px-2 py-1 rounded bg-slate-950 border border-slate-700 text-white"
                    >
                      {(['Low', 'Moderate', 'High'] as const).map((a) => (
                        <option key={a} value={a}>HP: {a}</option>
                      ))}
                    </select>
                    <button
                      onClick={() => {
                        const preset = getHeroBenchmarkPreset(
                          heroBenchLv,
                          heroBenchDef,
                          heroBenchAtk,
                          heroBenchHp,
                          selectedHero.slots.length
                        );
                        upsertHero(pack.meta.id, {
                          ...selectedHero,
                          maxCoreHp: preset.maxCoreHp,
                          coreHp: preset.maxCoreHp,
                          baseDef: preset.baseDef,
                          baseAcc: preset.baseAcc,
                          baseSpeedIn: preset.baseSpeedIn,
                        });
                        showToast(
                          `Applied PF2e Lv.${heroBenchLv} Hero Preset (${preset.pointCost} pts)`,
                          'info'
                        );
                      }}
                      className="px-2.5 py-1 rounded bg-amber-600 hover:bg-amber-500 text-white font-bold cursor-pointer"
                    >
                      Apply Preset
                    </button>
                  </div>
                  <button
                    onClick={() => deleteHero(pack.meta.id, selectedHero.id)}
                    disabled={pack.heroes.length <= 1}
                    className="p-1.5 rounded bg-slate-800 hover:bg-rose-950 text-rose-300 disabled:opacity-40 cursor-pointer"
                    title="Delete Hero"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Core Hero Stats */}
                <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className="col-span-2">
                    <label className="block text-[10px] uppercase text-slate-400 mb-1">Hero Name</label>
                    <input
                      type="text"
                      value={selectedHero.name}
                      onChange={(e) =>
                        upsertHero(pack.meta.id, { ...selectedHero, name: e.target.value })
                      }
                      className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] uppercase text-slate-400 mb-1">Token Callsign</label>
                    <input
                      type="text"
                      value={selectedHero.callsign}
                      onChange={(e) =>
                        upsertHero(pack.meta.id, {
                          ...selectedHero,
                          callsign: e.target.value.toUpperCase(),
                        })
                      }
                      className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] uppercase text-slate-400 mb-1">Tactical Role</label>
                    <select
                      value={selectedHero.role}
                      onChange={(e) =>
                        upsertHero(pack.meta.id, {
                          ...selectedHero,
                          role: e.target.value as TacticalRole,
                        })
                      }
                      className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-white"
                    >
                      {(['Bulwark', 'Striker', 'Controller', 'Leader', 'Artillery'] as TacticalRole[]).map(
                        (r) => <option key={r} value={r}>{r}</option>
                      )}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] uppercase text-slate-400 mb-1">Base Size</label>
                    <select
                      value={selectedHero.size}
                      onChange={(e) =>
                        upsertHero(pack.meta.id, {
                          ...selectedHero,
                          size: Number(e.target.value) as 1 | 2 | 3,
                        })
                      }
                      className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-white"
                    >
                      <option value={1}>Size 1 (32mm)</option>
                      <option value={2}>Size 2 (45mm)</option>
                      <option value={3}>Size 3 (60mm)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] uppercase text-slate-400 mb-1">Core HP</label>
                    <input
                      type="number"
                      min={6}
                      max={40}
                      value={selectedHero.maxCoreHp}
                      onChange={(e) => {
                        const hp = Number(e.target.value);
                        upsertHero(pack.meta.id, { ...selectedHero, maxCoreHp: hp, coreHp: hp });
                      }}
                      className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] uppercase text-slate-400 mb-1">Base DEF</label>
                    <input
                      type="number"
                      min={8}
                      max={20}
                      value={selectedHero.baseDef}
                      onChange={(e) =>
                        upsertHero(pack.meta.id, { ...selectedHero, baseDef: Number(e.target.value) })
                      }
                      className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] uppercase text-slate-400 mb-1">Speed (") / Acc</label>
                    <div className="flex gap-1.5">
                      <input
                        type="number"
                        min={2}
                        max={10}
                        value={selectedHero.baseSpeedIn}
                        onChange={(e) =>
                          upsertHero(pack.meta.id, {
                            ...selectedHero,
                            baseSpeedIn: Number(e.target.value),
                          })
                        }
                        className="w-1/2 px-2 py-1.5 rounded bg-slate-950 border border-slate-700 text-white"
                      />
                      <input
                        type="number"
                        min={-2}
                        max={8}
                        value={selectedHero.baseAcc}
                        onChange={(e) =>
                          upsertHero(pack.meta.id, {
                            ...selectedHero,
                            baseAcc: Number(e.target.value),
                          })
                        }
                        className="w-1/2 px-2 py-1.5 rounded bg-slate-950 border border-slate-700 text-white"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[10px] uppercase text-slate-400 mb-1">Core Power Key</label>
                    <select
                      value={selectedHero.corePowerKey}
                      onChange={(e) =>
                        upsertHero(pack.meta.id, {
                          ...selectedHero,
                          corePowerKey: e.target.value as HeroCorePowerKey,
                        })
                      }
                      className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-white"
                    >
                      <option value="DEFENSE_PULSE">DEFENSE_PULSE (4" Cover + Push)</option>
                      <option value="PRECISION_CALIBRATION">PRECISION_CALIBRATION (+3 Acc/+2 DMG)</option>
                      <option value="RUPTURE_PULL">RUPTURE_PULL (4" 3 DMG + Pull)</option>
                      <option value="CONTAGION_PULL">CONTAGION_PULL (5" Weaken + Pull)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] uppercase text-slate-400 mb-1">Core Power Name</label>
                    <input
                      type="text"
                      value={selectedHero.corePowerName}
                      onChange={(e) =>
                        upsertHero(pack.meta.id, { ...selectedHero, corePowerName: e.target.value })
                      }
                      className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] uppercase text-slate-400 mb-1">Bonded Minion</label>
                    <select
                      value={selectedHero.bondedMinionId ?? ''}
                      onChange={(e) =>
                        upsertHero(pack.meta.id, {
                          ...selectedHero,
                          bondedMinionId: e.target.value || null,
                        })
                      }
                      className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-white"
                    >
                      <option value="">None</option>
                      {pack.minions.map((m) => (
                        <option key={m.id} value={m.id}>{m.name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="flex items-end gap-3 pb-1">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(selectedHero.ignoresLightCover)}
                        onChange={(e) =>
                          upsertHero(pack.meta.id, {
                            ...selectedHero,
                            ignoresLightCover: e.target.checked,
                          })
                        }
                        className="accent-sky-500"
                      />
                      <span className="text-[11px] text-slate-200">Ignore Light Cover</span>
                    </label>
                  </div>
                </div>

                {/* Slot & Backpack Matrix */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-white">
                        <Layers className="w-3.5 h-3.5 text-sky-400" />
                        Equipped Slots ({selectedHero.slots.length})
                      </span>
                      <select
                        value={selectedHero.slots.length}
                        onChange={(e) => resizeHeroSlots(selectedHero, Number(e.target.value))}
                        className="px-2 py-0.5 rounded bg-slate-950 border border-slate-700 text-xs text-white"
                      >
                        <option value={3}>3 Slots</option>
                        <option value={4}>4 Slots</option>
                        <option value={5}>5 Slots</option>
                      </select>
                    </div>
                    <div className="space-y-2">
                      {selectedHero.slots.map((slot, idx) => (
                        <div
                          key={slot.slotId}
                          className="p-2 rounded-lg bg-slate-950 border border-slate-800 flex items-center gap-2 text-xs"
                        >
                          <select
                            value={slot.shape}
                            onChange={(e) => {
                              const next = structuredClone(selectedHero);
                              next.slots[idx].shape = e.target.value as SlotShape;
                              next.slots[idx].label = e.target.value;
                              upsertHero(pack.meta.id, next);
                            }}
                            className="px-1.5 py-1 rounded bg-slate-900 border border-slate-700 text-white"
                          >
                            {(['Offense', 'Defense', 'Mobility', 'Core'] as SlotShape[]).map((s) => (
                              <option key={s} value={s}>{s}</option>
                            ))}
                          </select>
                          <label className="inline-flex items-center gap-1 text-[10px] text-amber-300 shrink-0 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={slot.isGraftWild}
                              onChange={(e) => {
                                const next = structuredClone(selectedHero);
                                next.slots[idx].isGraftWild = e.target.checked;
                                upsertHero(pack.meta.id, next);
                              }}
                              className="accent-amber-400"
                            />
                            WILD
                          </label>
                          <select
                            value={slot.card?.defId ?? ''}
                            onChange={(e) => updateHeroSlotCard(selectedHero, idx, e.target.value)}
                            className="flex-1 min-w-0 px-2 py-1 rounded bg-slate-900 border border-slate-700 text-white"
                          >
                            <option value="">(Empty Slot)</option>
                            {pack.gearCards
                              .filter((g) => slot.isGraftWild || g.slotShape === slot.shape)
                              .map((g) => (
                                <option key={g.id} value={g.id}>{g.name}</option>
                              ))}
                          </select>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-white">
                        <Package className="w-3.5 h-3.5 text-cyan-400" />
                        Backpack Reserve ({selectedHero.backpackCapacity} Slots)
                      </span>
                      <select
                        value={selectedHero.backpackCapacity}
                        onChange={(e) => resizeHeroBackpack(selectedHero, Number(e.target.value))}
                        className="px-2 py-0.5 rounded bg-slate-950 border border-slate-700 text-xs text-white"
                      >
                        {[1, 2, 3, 4].map((n) => (
                          <option key={n} value={n}>{n} Slots</option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-2">
                      {selectedHero.backpack.map((bp, idx) => (
                        <div
                          key={idx}
                          className="p-2 rounded-lg bg-slate-950 border border-slate-800 flex items-center gap-2 text-xs"
                        >
                          <span className="text-[10px] font-mono text-slate-400 w-8">BP #{idx + 1}</span>
                          <select
                            value={bp?.defId ?? ''}
                            onChange={(e) => updateHeroBackpackCard(selectedHero, idx, e.target.value)}
                            className="flex-1 min-w-0 px-2 py-1 rounded bg-slate-900 border border-slate-700 text-white"
                          >
                            <option value="">(Empty Reserve)</option>
                            {pack.gearCards.map((g) => (
                              <option key={g.id} value={g.id}>
                                {g.name} ({g.slotShape})
                              </option>
                            ))}
                          </select>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="text-sm text-slate-400">Add a Hero chassis to configure stats and loadouts.</div>
            )}
          </div>
        )}

        {tab === 'MINIONS_INSTANTS' && (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            {/* Minion Squads Panel */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-white">
                  Minion Support Teams ({pack.minions.length})
                </h2>
                <button
                  onClick={handleAddMinion}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Squad
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {pack.minions.map((m) => (
                  <button
                    key={m.id}
                    onClick={() => setSelMinionId(m.id)}
                    className={`px-2.5 py-1 rounded-lg border text-xs cursor-pointer ${
                      selectedMinion?.id === m.id
                        ? 'bg-sky-950/60 border-sky-400 text-white font-bold'
                        : 'bg-slate-950 border-slate-800 text-slate-300'
                    }`}
                  >
                    {m.name} ({m.maxModels})
                  </button>
                ))}
              </div>

              {selectedMinion && (
                <div className="space-y-3 pt-2 border-t border-slate-800 text-xs">
                  <div className="flex items-center justify-between bg-slate-950 p-2 rounded-lg border border-slate-800">
                    <div className="flex items-center gap-2">
                      <span className="text-slate-300 font-semibold">PF2e Troop Preset:</span>
                      <select
                        value={minionBenchLv}
                        onChange={(e) => setMinionBenchLv(Number(e.target.value))}
                        className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-white"
                      >
                        {[2, 3, 4].map((lv) => (
                          <option key={lv} value={lv}>Lv.{lv}</option>
                        ))}
                      </select>
                      <button
                        onClick={() => {
                          const p = getMinionBenchmarkPreset(minionBenchLv, selectedMinion.maxModels);
                          upsertMinion(pack.meta.id, {
                            ...selectedMinion,
                            hpPerModel: p.hpPerModel,
                            currentSquadHp: p.hpPerModel * selectedMinion.maxModels,
                            baseDef: p.baseDef,
                            baseAcc: p.baseAcc,
                            dmgPerModel: p.dmgPerModel,
                            baseSpeedIn: p.baseSpeedIn,
                          });
                          showToast(`Applied Lv.${minionBenchLv} Troop preset (${p.pointCost} pts)`, 'info');
                        }}
                        className="px-2 py-0.5 rounded bg-amber-600 hover:bg-amber-500 text-white font-bold cursor-pointer"
                      >
                        Apply
                      </button>
                    </div>
                    <button
                      onClick={() => deleteMinion(pack.meta.id, selectedMinion.id)}
                      className="p-1 text-rose-300 hover:bg-rose-950 rounded cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    <div className="col-span-2">
                      <label className="block text-[10px] uppercase text-slate-400 mb-1">Squad Name</label>
                      <input
                        type="text"
                        value={selectedMinion.name}
                        onChange={(e) =>
                          upsertMinion(pack.meta.id, { ...selectedMinion, name: e.target.value })
                        }
                        className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] uppercase text-slate-400 mb-1">Token Prefix</label>
                      <input
                        type="text"
                        maxLength={2}
                        value={selectedMinion.callsignPrefix}
                        onChange={(e) =>
                          upsertMinion(pack.meta.id, {
                            ...selectedMinion,
                            callsignPrefix: e.target.value.toUpperCase(),
                          })
                        }
                        className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] uppercase text-slate-400 mb-1">Models (2–6)</label>
                      <input
                        type="number"
                        min={2}
                        max={6}
                        value={selectedMinion.maxModels}
                        onChange={(e) =>
                          updateMinionModelCount(selectedMinion, Number(e.target.value))
                        }
                        className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] uppercase text-slate-400 mb-1">HP / Model</label>
                      <input
                        type="number"
                        min={3}
                        max={20}
                        value={selectedMinion.hpPerModel}
                        onChange={(e) => {
                          const hp = Number(e.target.value);
                          upsertMinion(pack.meta.id, {
                            ...selectedMinion,
                            hpPerModel: hp,
                            currentSquadHp: hp * selectedMinion.maxModels,
                          });
                        }}
                        className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] uppercase text-slate-400 mb-1">Base DEF</label>
                      <input
                        type="number"
                        min={8}
                        max={18}
                        value={selectedMinion.baseDef}
                        onChange={(e) =>
                          upsertMinion(pack.meta.id, {
                            ...selectedMinion,
                            baseDef: Number(e.target.value),
                          })
                        }
                        className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] uppercase text-slate-400 mb-1">Speed (")</label>
                      <input
                        type="number"
                        min={2}
                        max={10}
                        value={selectedMinion.baseSpeedIn}
                        onChange={(e) =>
                          upsertMinion(pack.meta.id, {
                            ...selectedMinion,
                            baseSpeedIn: Number(e.target.value),
                          })
                        }
                        className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] uppercase text-slate-400 mb-1">DMG / Model</label>
                      <input
                        type="number"
                        min={1}
                        max={5}
                        value={selectedMinion.dmgPerModel}
                        onChange={(e) =>
                          upsertMinion(pack.meta.id, {
                            ...selectedMinion,
                            dmgPerModel: Number(e.target.value),
                          })
                        }
                        className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] uppercase text-slate-400 mb-1">Range (")</label>
                      <input
                        type="number"
                        min={1}
                        max={16}
                        value={selectedMinion.rangeIn}
                        onChange={(e) =>
                          upsertMinion(pack.meta.id, {
                            ...selectedMinion,
                            rangeIn: Number(e.target.value),
                          })
                        }
                        className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-white"
                      />
                    </div>
                    <div className="col-span-2">
                      <label className="block text-[10px] uppercase text-slate-400 mb-1">Weapon Name</label>
                      <input
                        type="text"
                        value={selectedMinion.weaponName}
                        onChange={(e) =>
                          upsertMinion(pack.meta.id, {
                            ...selectedMinion,
                            weaponName: e.target.value,
                          })
                        }
                        className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] uppercase text-slate-400 mb-1">Bonded Hero</label>
                      <select
                        value={selectedMinion.bondedHeroId}
                        onChange={(e) =>
                          upsertMinion(pack.meta.id, {
                            ...selectedMinion,
                            bondedHeroId: e.target.value,
                          })
                        }
                        className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-white"
                      >
                        {pack.heroes.map((h) => (
                          <option key={h.id} value={h.id}>{h.name}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Segmented Pool Preview */}
                  <div className="pt-1">
                    <div className="text-[10px] text-slate-400 mb-1">
                      Segmented Shared HP Pool ({selectedMinion.maxModels * selectedMinion.hpPerModel} HP):
                    </div>
                    <div className="flex gap-1">
                      {Array.from({ length: selectedMinion.maxModels }).map((_, i) => (
                        <div
                          key={i}
                          className="flex-1 py-1 text-center rounded bg-sky-950/60 border border-sky-500/40 text-[10px] font-mono text-sky-200"
                        >
                          {selectedMinion.hpPerModel}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Instant Command Deck Panel */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-white">
                  Tactical Instant Command Deck ({pack.instantCards.length})
                </h2>
                <button
                  onClick={handleAddInstant}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Instant
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                {pack.instantCards.map((inst) => (
                  <button
                    key={inst.id}
                    onClick={() => setSelInstantId(inst.id)}
                    className={`px-2.5 py-1 rounded-lg border text-xs cursor-pointer ${
                      selectedInstant?.id === inst.id
                        ? 'bg-amber-950/60 border-amber-400 text-white font-bold'
                        : 'bg-slate-950 border-slate-800 text-slate-300'
                    }`}
                  >
                    {inst.name} ({inst.momentumCost}M)
                  </button>
                ))}
              </div>

              {selectedInstant && (
                <div className="space-y-2.5 pt-2 border-t border-slate-800 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400 font-mono text-[11px]">{selectedInstant.id}</span>
                    <button
                      onClick={() => deleteInstantCard(pack.meta.id, selectedInstant.id)}
                      className="p-1 text-rose-300 hover:bg-rose-950 rounded cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[10px] uppercase text-slate-400 mb-1">Instant Name</label>
                      <input
                        type="text"
                        value={selectedInstant.name}
                        onChange={(e) =>
                          upsertInstantCard(pack.meta.id, {
                            ...selectedInstant,
                            name: e.target.value,
                          })
                        }
                        className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] uppercase text-slate-400 mb-1">Source Hero</label>
                      <select
                        value={selectedInstant.heroSourceId}
                        onChange={(e) => {
                          const h = pack.heroes.find((x) => x.id === e.target.value);
                          upsertInstantCard(pack.meta.id, {
                            ...selectedInstant,
                            heroSourceId: e.target.value,
                            heroSourceName: h?.name ?? pack.meta.shortName,
                          });
                        }}
                        className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-white"
                      >
                        {pack.heroes.map((h) => (
                          <option key={h.id} value={h.id}>{h.name}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] uppercase text-slate-400 mb-1">Momentum Cost</label>
                      <select
                        value={selectedInstant.momentumCost}
                        onChange={(e) =>
                          upsertInstantCard(pack.meta.id, {
                            ...selectedInstant,
                            momentumCost: Number(e.target.value),
                          })
                        }
                        className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-white"
                      >
                        {[1, 2, 3].map((m) => (
                          <option key={m} value={m}>{m} M</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] uppercase text-slate-400 mb-1">Timing</label>
                      <select
                        value={selectedInstant.timing}
                        onChange={(e) =>
                          upsertInstantCard(pack.meta.id, {
                            ...selectedInstant,
                            timing: e.target.value as InstantCardDef['timing'],
                          })
                        }
                        className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-white"
                      >
                        <option value="YOUR_TURN">YOUR_TURN</option>
                        <option value="REACTION">REACTION (↺)</option>
                        <option value="ANY">ANY</option>
                      </select>
                    </div>
                    <div className="col-span-2">
                      <label className="block text-[10px] uppercase text-slate-400 mb-1">Engine Effect Key</label>
                      <select
                        value={selectedInstant.effectKey}
                        onChange={(e) =>
                          upsertInstantCard(pack.meta.id, {
                            ...selectedInstant,
                            effectKey: e.target.value as InstantEffectKey,
                          })
                        }
                        className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-white"
                      >
                        {INSTANT_EFFECT_KEYS.map((ef) => (
                          <option key={ef.key} value={ef.key}>
                            {ef.key} — {ef.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="col-span-2">
                      <label className="block text-[10px] uppercase text-slate-400 mb-1">Description</label>
                      <textarea
                        rows={2}
                        value={selectedInstant.description}
                        onChange={(e) =>
                          upsertInstantCard(pack.meta.id, {
                            ...selectedInstant,
                            description: e.target.value,
                          })
                        }
                        className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-white"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
