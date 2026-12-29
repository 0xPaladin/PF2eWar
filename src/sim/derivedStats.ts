import { unitDistanceIn } from './geometry';
import {
  GearCardDef,
  GameState,
  HeroUnit,
  MinionSquadUnit,
  TETHER_RANGE_IN,
  Unit,
} from './types';

export interface DerivedHeroStats {
  effectiveDef: number;
  effectiveSpeedIn: number;
  effectiveAcc: number;
  armorDefBonus: number;
  speedBonusIn: number;
  statusDefMod: number;
  statusAccMod: number;
  intactCount: number;
  damagedCount: number;
  shatteredCount: number;
  isTetheredToMinion: boolean;
}

export interface DerivedMinionStats {
  aliveCount: number;
  effectiveDef: number;
  effectiveSpeedIn: number;
  effectiveAcc: number;
  effectiveDmg: number;
  isTethered: boolean;
  tetherAuraText: string | null;
}

export function getHeroById(state: GameState, heroId: string): HeroUnit | null {
  const unit = state.units[heroId];
  return unit && unit.kind === 'HERO' ? unit : null;
}

export function getMinionById(state: GameState, minionId: string): MinionSquadUnit | null {
  const unit = state.units[minionId];
  return unit && unit.kind === 'MINION' ? unit : null;
}

export function isUnitAlive(unit: Unit): boolean {
  if (unit.kind === 'HERO') return unit.coreHp > 0;
  return unit.currentSquadHp > 0 && unit.models.some((m) => m.alive);
}

export function isMinionTethered(squad: MinionSquadUnit, state: GameState): boolean {
  const hero = getHeroById(state, squad.bondedHeroId);
  if (!hero || !isUnitAlive(hero) || !isUnitAlive(squad)) return false;
  return unitDistanceIn(hero, squad) <= TETHER_RANGE_IN + 0.001;
}

export function getDerivedHeroStats(
  hero: HeroUnit,
  state: GameState,
  cardDefs: Record<string, GearCardDef>
): DerivedHeroStats {
  let armorDefBonus = 0;
  let speedBonusIn = 0;
  let intactCount = 0;
  let damagedCount = 0;
  let shatteredCount = 0;

  for (const slot of hero.slots) {
    if (!slot.card) continue;
    if (slot.card.condition === 'INTACT') {
      intactCount++;
      const def = cardDefs[slot.card.defId];
      if (def) {
        armorDefBonus += def.defBonus;
        speedBonusIn += def.speedBonus;
      }
    } else if (slot.card.condition === 'DAMAGED') {
      damagedCount++;
    } else {
      shatteredCount++;
    }
  }

  let statusDefMod = 0;
  if (hero.statuses.smokeCoverTurns > 0) statusDefMod += 2;
  if (hero.statuses.paintedTurns > 0) statusDefMod -= 2;
  if (hero.statuses.spottedTurns > 0) statusDefMod -= 1;
  if (hero.statuses.weakenedTurns > 0) statusDefMod -= 2;

  let statusAccMod = hero.aimBonus;
  if (hero.statuses.suppressedTurns > 0) statusAccMod -= 2;
  if (hero.statuses.attritionAccStacks > 0) {
    statusAccMod += Math.min(3, hero.statuses.attritionAccStacks);
  }
  if (hero.statuses.precisionBuffActive) statusAccMod += 3;
  if (hero.statuses.crossfireActive) statusAccMod += 2;

  const bonded = hero.bondedMinionId ? getMinionById(state, hero.bondedMinionId) : null;
  const isTetheredToMinion = bonded ? isMinionTethered(bonded, state) : false;

  return {
    effectiveDef: Math.max(5, hero.baseDef + armorDefBonus + statusDefMod),
    effectiveSpeedIn: Math.max(1, hero.baseSpeedIn + speedBonusIn),
    effectiveAcc: hero.baseAcc + statusAccMod,
    armorDefBonus,
    speedBonusIn,
    statusDefMod,
    statusAccMod,
    intactCount,
    damagedCount,
    shatteredCount,
    isTetheredToMinion,
  };
}

export function getDerivedMinionStats(
  squad: MinionSquadUnit,
  state: GameState
): DerivedMinionStats {
  const aliveCount = squad.models.filter((m) => m.alive).length;
  const hero = getHeroById(state, squad.bondedHeroId);
  const isTethered = isMinionTethered(squad, state);

  let defMod = 0;
  let speedMod = 0;
  let accMod = squad.aimBonus;
  let tetherAuraText: string | null = null;

  if (squad.statuses.smokeCoverTurns > 0) defMod += 2;
  if (squad.statuses.paintedTurns > 0) defMod -= 2;
  if (squad.statuses.spottedTurns > 0) defMod -= 1;
  if (squad.statuses.weakenedTurns > 0) defMod -= 2;
  if (squad.statuses.suppressedTurns > 0) accMod -= 2;
  if (squad.statuses.spotterUplinkBonus) accMod += 1;
  if (squad.statuses.crossfireActive) accMod += 2;
  if (squad.statuses.swarmSurgeActive) {
    speedMod += 2;
    accMod += 2;
  }

  if (isTethered && hero) {
    if (hero.role === 'Bulwark') {
      defMod += 1;
      tetherAuraText = `${hero.name} Bulwark Aura (+1 DEF & Bodyguard)`;
    } else if (hero.role === 'Striker') {
      accMod += 1;
      tetherAuraText = `${hero.name} Striker Aura (+1 Acc & Bodyguard)`;
    } else if (hero.role === 'Controller') {
      speedMod += 1;
      tetherAuraText = `${hero.name} Controller Aura (+1" Speed & Bodyguard)`;
    }
  }

  return {
    aliveCount,
    effectiveDef: Math.max(5, squad.baseDef + defMod),
    effectiveSpeedIn: Math.max(1, squad.baseSpeedIn + speedMod),
    effectiveAcc: squad.baseAcc + aliveCount + accMod,
    effectiveDmg: squad.dmgPerModel * aliveCount,
    isTethered,
    tetherAuraText,
  };
}

export function getUnitEffectiveDef(
  unit: Unit,
  state: GameState,
  cardDefs: Record<string, GearCardDef>
): number {
  if (unit.kind === 'HERO') {
    return getDerivedHeroStats(unit, state, cardDefs).effectiveDef;
  }
  return getDerivedMinionStats(unit, state).effectiveDef;
}

export function getUnitEffectiveSpeedIn(
  unit: Unit,
  state: GameState,
  cardDefs: Record<string, GearCardDef>
): number {
  if (unit.kind === 'HERO') {
    return getDerivedHeroStats(unit, state, cardDefs).effectiveSpeedIn;
  }
  return getDerivedMinionStats(unit, state).effectiveSpeedIn;
}
