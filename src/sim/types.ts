export const PIXELS_PER_INCH = 24;
export const BOARD_WIDTH_IN = 36;
export const BOARD_HEIGHT_IN = 24;
export const TETHER_RANGE_IN = 4;
export const COLLISION_DAMAGE = 3;
export const VP_TO_WIN = 6;
export const DEFAULT_BREACH_THRESHOLD = 5;

export type FactionId = string;
export type OriginTag = 'Tech' | 'Steam' | 'Flux' | 'Bio' | 'Myco';
export type SlotShape = 'Offense' | 'Defense' | 'Mobility' | 'Core';
export type CardCondition = 'INTACT' | 'DAMAGED' | 'SHATTERED';
export type FrequencyTag = 'At-Will' | 'Cooldown' | 'Burn';
export type TacticalRole = 'Bulwark' | 'Striker' | 'Controller' | 'Leader' | 'Artillery';
export type CoverLevel = 'NONE' | 'LIGHT' | 'HEAVY' | 'BLOCKED';
export type RollTier = 'MISS' | 'SOLID_HIT' | 'BREACH_CRIT';
export type TurnMode = 'STRICT' | 'SANDBOX';

export interface FactionMeta {
  id: FactionId;
  name: string;
  shortName: string;
  colorHex?: string;
  freeFirstSwap: boolean;
  fieldRepairPipCost: number;
  canRecycleMinion: boolean;
  degradeBurst?: {
    baseRadiusIn: number;
    baseDmg: number;
    label: string;
  };
}

export interface Vec2 {
  x: number;
  y: number;
}

export interface ForcedMoveSpec {
  type: 'PUSH' | 'PULL' | 'SLIDE';
  distanceIn: number;
}

export type CardSpecialTag =
  | 'PAINT_TARGET'
  | 'SPOTTED'
  | 'ARMOR_PIERCING'
  | 'SMOKE_COVER'
  | 'FIELD_REPAIR_KIT'
  | 'JUMP_MOVE'
  | 'TUNNEL_MOVE'
  | 'BURST_RETALIATION'
  | 'WEAKEN_TARGET'
  | 'OVERCLOCK_BURST'
  | 'SELF_RESTORE_BURST'
  | 'SURGE_MOVE';

export interface GearCardDef {
  id: string;
  name: string;
  faction: FactionId;
  originTag: OriginTag;
  slotShape: SlotShape;
  frequency: FrequencyTag;
  kind: 'ATTACK' | 'PASSIVE_DEFENSE' | 'UTILITY' | 'HYBRID';
  pipCost: number;
  rangeIn: number;
  accMod: number;
  dmg: number;
  grazeDmg: number;
  aoeRadiusIn: number;
  defBonus: number;
  speedBonus: number;
  breachThresholdMod?: number;
  overclockBonusDmg?: number;
  degradeBurstRadiusBonusIn?: number;
  forcedMove?: ForcedMoveSpec;
  specialTag?: CardSpecialTag;
  overclockDesc?: string;
  description: string;
}

export interface GearCardInstance {
  instanceId: string;
  defId: string;
  condition: CardCondition;
  isExpended: boolean;
  onCooldown: boolean;
}

export interface HeroSlot {
  slotId: string;
  label: string;
  shape: SlotShape;
  isGraftWild: boolean;
  card: GearCardInstance | null;
}

export interface UnitStatuses {
  paintedTurns: number; // -2 DEF
  spottedTurns: number; // -1 DEF
  weakenedTurns: number; // -2 DEF
  smokeCoverTurns: number; // +2 DEF
  suppressedTurns: number; // -2 Acc
  attritionAccStacks: number; // +1 Acc per stack (max 3)
  precisionBuffActive: boolean; // +3 Acc, +2 DMG next attack
  crossfireActive: boolean; // +2 Acc
  spotterUplinkBonus: boolean; // +1 Acc for bonded minion squad
  swarmSurgeActive: boolean; // +2" Speed, +2 Acc
  overwatchPrecision: boolean; // -1 Breach threshold next attack
}

export type HeroCorePowerKey =
  | 'DEFENSE_PULSE'
  | 'PRECISION_CALIBRATION'
  | 'RUPTURE_PULL'
  | 'CONTAGION_PULL';

export interface HeroUnit {
  kind: 'HERO';
  id: string;
  name: string;
  callsign: string;
  title: string;
  chassisName: string;
  faction: FactionId;
  role: TacticalRole;
  size: 1 | 2 | 3;
  pos: Vec2;
  maxCoreHp: number;
  coreHp: number;
  baseDef: number;
  baseSpeedIn: number;
  baseAcc: number;
  passiveName: string;
  passiveDesc: string;
  forcedMoveReductionIn?: number;
  ignoresLightCover?: boolean;
  degradeBurstDmgBonus?: number;
  minionLossAccBonus?: boolean;
  corePowerId: string;
  corePowerKey: HeroCorePowerKey;
  corePowerName: string;
  corePowerDesc: string;
  corePowerUsed: boolean;
  slots: HeroSlot[];
  backpack: (GearCardInstance | null)[];
  backpackCapacity: number;
  actionPips: number;
  maxActionPips: number;
  swapsUsedThisActivation: number;
  minionSacrificeUsedThisActivation: boolean;
  reactionAvailable: boolean;
  hasActivatedThisRound: boolean;
  aimBonus: number;
  statuses: UnitStatuses;
  bondedMinionId: string | null;
}

export interface MinionModelToken {
  tokenId: string;
  pos: Vec2;
  alive: boolean;
}

export interface MinionSquadUnit {
  kind: 'MINION';
  id: string;
  name: string;
  callsignPrefix: string;
  faction: FactionId;
  bondedHeroId: string;
  size: 1;
  models: MinionModelToken[];
  maxModels: number;
  hpPerModel: number;
  currentSquadHp: number;
  baseDef: number;
  baseSpeedIn: number;
  baseAcc: number;
  dmgPerModel: number;
  weaponName: string;
  rangeIn: number;
  forcedMove?: ForcedMoveSpec;
  actionPips: number;
  maxActionPips: number;
  hasAttackedThisActivation: boolean;
  reactionAvailable: boolean;
  hasActivatedThisRound: boolean;
  aimBonus: number;
  statuses: UnitStatuses;
}

export type Unit = HeroUnit | MinionSquadUnit;

export type InstantEffectKey =
  | 'EMERGENCY_BRACE'
  | 'COVERING_FIRE'
  | 'QUICK_SWAP'
  | 'SUPPRESSIVE_VOLLEY'
  | 'FIELD_TRIAGE'
  | 'TARGET_LOCK'
  | 'SNAP_SWAP'
  | 'CROSSFIRE_PROTOCOL'
  | 'TACTICAL_DISENGAGE'
  | 'PRECISION_OVERRIDE'
  | 'REACTIVE_WARD'
  | 'SIPHON_MINION'
  | 'VOLATILE_VENT'
  | 'SWARM_SURGE'
  | 'RAPID_HARNESS_SWAP'
  | 'ATTRITION_BURST'
  | 'ADRENAL_SURGE'
  | 'KINETIC_PULL'
  | 'THORN_BACKLASH'
  | 'EMERGENCY_MEND';

export interface InstantCardDef {
  id: string;
  name: string;
  faction: FactionId;
  heroSourceId: string;
  heroSourceName: string;
  momentumCost: number;
  timing: 'YOUR_TURN' | 'REACTION' | 'ANY';
  effectKey: InstantEffectKey;
  description: string;
}

export interface TerrainPolygon {
  id: string;
  name: string;
  type: 'BLOCKING' | 'HEAVY' | 'LIGHT';
  points: Vec2[];
}

export interface ObjectiveMarker {
  id: string;
  name: string;
  pos: Vec2;
  radiusIn: number;
  controlledBy: FactionId | null;
}

export interface ScenarioDef {
  id: string;
  name: string;
  widthIn: number;
  heightIn: number;
  /** Optional; omitted or <= 0 means the scenario has no deployment zones. */
  deployZoneWidthIn?: number;
  terrain: TerrainPolygon[];
  objectives: ObjectiveMarker[];
  seed?: string;
}

export interface FactionPack {
  meta: FactionMeta;
  heroes: HeroUnit[];
  minions: MinionSquadUnit[];
  gearCards: GearCardDef[];
  instantCards: InstantCardDef[];
}

export interface CustomMatchConfig {
  turnMode?: TurnMode;
  shuffleDecks?: boolean;
  factionA?: FactionPack;
  factionB?: FactionPack;
  extraGearCards?: GearCardDef[];
  scenario?: ScenarioDef;
}

export interface AttackRollSummary {
  d1: number;
  d2: number;
  naturalSum: number;
  attackMod: number;
  totalRoll: number;
  targetDef: number;
  breachThreshold: number;
  tier: RollTier;
  rawDamage: number;
  finalDamage: number;
  grazeDamage: number;
  aoeRadiusIn: number;
  cover: CoverLevel;
  coverDefBonus: number;
  cardInstanceId: string | null;
  cardName: string;
  forcedMove?: ForcedMoveSpec;
  specialTag?: CardSpecialTag;
  wasOverclocked: boolean;
}

export interface PendingDefenseChoice {
  attackerId: string;
  defenderId: string;
  roll: AttackRollSummary;
  reactionBonusDef: number;
  reactionPenaltyAcc: number;
  bodyguardEligible: boolean;
  bodyguardSquadId: string | null;
  bodyguardDistanceIn: number | null;
}

export interface PendingBreachTarget {
  attackerId: string;
  defenderId: string;
  defenderKind: 'HERO' | 'MINION';
  roll: AttackRollSummary;
  eligibleSlotIds: string[];
  eligibleTokenIds: string[];
}

export interface CombatLogEntry {
  id: string;
  round: number;
  faction: FactionId | 'SYSTEM';
  type: 'ROLL' | 'DAMAGE' | 'DEGRADE' | 'SWAP' | 'REPAIR' | 'INSTANT' | 'MOVE' | 'INFO';
  message: string;
  detail?: string;
}

export interface VfxEvent {
  id: string;
  kind: 'SHOT' | 'AREA_BURST' | 'SHATTER' | 'IMPACT' | 'SWAP' | 'HEAL';
  from?: Vec2;
  to: Vec2;
  radiusIn?: number;
  color: string;
  label?: string;
  createdAt: number;
}

export interface GameState {
  round: number;
  factionIds: [FactionId, FactionId];
  factions: Record<FactionId, FactionMeta>;
  gearCardMap: Record<string, GearCardDef>;
  instantCardMap: Record<string, InstantCardDef>;
  scenarioId: string;
  scenarioName: string;
  activeFaction: FactionId;
  turnMode: TurnMode;
  activeUnitId: string | null;
  units: Record<string, Unit>;
  terrain: TerrainPolygon[];
  objectives: ObjectiveMarker[];
  momentum: Record<FactionId, number>;
  vp: Record<FactionId, number>;
  decks: Record<
    FactionId,
    {
      drawPile: string[];
      hand: string[];
      discardPile: string[];
    }
  >;
  pendingDefense: PendingDefenseChoice | null;
  pendingBreach: PendingBreachTarget | null;
  combatLog: CombatLogEntry[];
  winner: FactionId | null;
  vfxQueue: VfxEvent[];
}
