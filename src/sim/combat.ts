import { FACTION_META, GEAR_CARD_MAP } from '../data/registry';
import {
  getDerivedHeroStats,
  getDerivedMinionStats,
  getUnitEffectiveDef,
  isUnitAlive,
} from './derivedStats';
import {
  edgeToEdgeDistance,
  evaluateLineOfSight,
  getUnitCenterPositions,
  getUnitPrimaryPos,
  LosResult,
  unitDistanceIn,
  vecDist,
} from './geometry';
import {
  DEFAULT_BREACH_THRESHOLD,
  FactionId,
  FactionMeta,
  GearCardDef,
  GearCardInstance,
  GameState,
  HeroUnit,
  MinionSquadUnit,
  RollTier,
  Unit,
  Vec2,
} from './types';

export interface AttackPreview {
  valid: boolean;
  reason?: string;
  attackerPos: Vec2;
  targetPos: Vec2;
  distanceIn: number;
  maxRangeIn: number;
  inRange: boolean;
  los: LosResult;
  effectiveCoverDefBonus: number;
  flankingBonus: number;
  attackMod: number;
  targetBaseDef: number;
  targetTotalDef: number;
  breachThreshold: number;
  baseDmg: number;
  breachDmg: number;
  grazeDmg: number;
  missPct: number;
  solidHitPct: number;
  breachCritPct: number;
  anyHitPct: number;
}

export function getClosestAliveTokenTo(
  unit: Unit,
  refPos: Vec2
): { pos: Vec2; size: 1 | 2 | 3 } {
  const pts = getUnitCenterPositions(unit);
  if (pts.length === 0) {
    return { pos: getUnitPrimaryPos(unit), size: unit.size };
  }
  let best = pts[0];
  let bestDist = vecDist(best.pos, refPos);
  for (let i = 1; i < pts.length; i++) {
    const d = vecDist(pts[i].pos, refPos);
    if (d < bestDist) {
      best = pts[i];
      bestDist = d;
    }
  }
  return { pos: best.pos, size: best.size };
}

export function roll2d10(override?: { d1: number; d2: number } | null): {
  d1: number;
  d2: number;
  naturalSum: number;
} {
  if (override) {
    const d1 = Math.max(1, Math.min(10, Math.round(override.d1)));
    const d2 = Math.max(1, Math.min(10, Math.round(override.d2)));
    return { d1, d2, naturalSum: d1 + d2 };
  }
  const d1 = Math.floor(Math.random() * 10) + 1;
  const d2 = Math.floor(Math.random() * 10) + 1;
  return { d1, d2, naturalSum: d1 + d2 };
}

export function classifyRoll(
  d1: number,
  d2: number,
  attackMod: number,
  targetDef: number,
  breachThreshold = DEFAULT_BREACH_THRESHOLD
): RollTier {
  const naturalSum = d1 + d2;
  const totalRoll = naturalSum + attackMod;
  if (naturalSum >= 19 || totalRoll >= targetDef + breachThreshold) {
    return 'BREACH_CRIT';
  }
  if (totalRoll >= targetDef) {
    return 'SOLID_HIT';
  }
  return 'MISS';
}

export function calculateAttackProbabilities(
  attackMod: number,
  targetDef: number,
  breachThreshold = DEFAULT_BREACH_THRESHOLD
): { missPct: number; solidHitPct: number; breachCritPct: number; anyHitPct: number } {
  let miss = 0;
  let solid = 0;
  let breach = 0;

  for (let d1 = 1; d1 <= 10; d1++) {
    for (let d2 = 1; d2 <= 10; d2++) {
      const tier = classifyRoll(d1, d2, attackMod, targetDef, breachThreshold);
      if (tier === 'MISS') miss++;
      else if (tier === 'SOLID_HIT') solid++;
      else breach++;
    }
  }

  return {
    missPct: miss,
    solidHitPct: solid,
    breachCritPct: breach,
    anyHitPct: solid + breach,
  };
}

/**
 * Grants +1 Flanking Accuracy if at least one other friendly unit is within 3" edge-to-edge of target.
 */
export function computeFlankingBonus(
  attacker: Unit,
  target: Unit,
  state: GameState
): number {
  for (const unit of Object.values(state.units)) {
    if (unit.id === attacker.id) continue;
    if (unit.faction !== attacker.faction) continue;
    if (!isUnitAlive(unit)) continue;
    if (unitDistanceIn(unit, target) <= 3.001) {
      return 1;
    }
  }
  return 0;
}

export function computeAttackPreview(
  attacker: Unit,
  target: Unit,
  cardInstance: GearCardInstance | null,
  state: GameState,
  cardDefs: Record<string, GearCardDef>,
  overclock = false
): AttackPreview {
  const targetSample = getClosestAliveTokenTo(target, getUnitPrimaryPos(attacker));
  const attackerSample = getClosestAliveTokenTo(attacker, targetSample.pos);
  const distanceIn = edgeToEdgeDistance(
    attackerSample.pos,
    attackerSample.size,
    targetSample.pos,
    targetSample.size
  );

  let maxRangeIn = 0;
  let baseAcc = 0;
  let baseDmg = 0;
  let grazeDmg = 0;
  let breachThreshold = DEFAULT_BREACH_THRESHOLD;

  if (attacker.kind === 'HERO') {
    const derived = getDerivedHeroStats(attacker, state, cardDefs);
    const def = cardInstance ? cardDefs[cardInstance.defId] : null;
    maxRangeIn = def ? def.rangeIn : 2;
    baseAcc = derived.effectiveAcc + (def ? def.accMod : 0);
    baseDmg = def ? def.dmg : 2;
    grazeDmg = def ? def.grazeDmg : 0;
    if (attacker.statuses.precisionBuffActive) {
      baseDmg += 2;
    }
    if (def?.breachThresholdMod) {
      breachThreshold += def.breachThresholdMod;
    }
    if (attacker.statuses.overwatchPrecision) {
      breachThreshold -= 1;
    }
    if (overclock && def?.overclockBonusDmg) {
      baseDmg += def.overclockBonusDmg;
    }
  } else {
    const derived = getDerivedMinionStats(attacker, state);
    maxRangeIn = attacker.rangeIn;
    baseAcc = derived.effectiveAcc;
    baseDmg = derived.effectiveDmg;
    grazeDmg = 0;
  }

  breachThreshold = Math.max(2, breachThreshold);

  const flankingBonus = computeFlankingBonus(attacker, target, state);
  const attackMod = baseAcc + flankingBonus;

  const los = evaluateLineOfSight(
    attackerSample.pos,
    targetSample.pos,
    targetSample.size,
    state.terrain
  );

  let effectiveCoverDefBonus = los.coverDefBonus;
  if (attacker.kind === 'HERO' && attacker.ignoresLightCover && los.cover === 'LIGHT') {
    effectiveCoverDefBonus = 0;
  }

  const targetBaseDef = getUnitEffectiveDef(target, state, cardDefs);
  const targetTotalDef = targetBaseDef + effectiveCoverDefBonus;
  const inRange = distanceIn <= maxRangeIn + 0.01;
  const probs = calculateAttackProbabilities(attackMod, targetTotalDef, breachThreshold);

  let valid = true;
  let reason: string | undefined;
  if (!isUnitAlive(attacker) || !isUnitAlive(target)) {
    valid = false;
    reason = 'Unit eliminated';
  } else if (attacker.faction === target.faction) {
    valid = false;
    reason = 'Cannot attack friendly unit';
  } else if (los.blocked) {
    valid = false;
    reason = 'Line of Sight blocked by terrain';
  } else if (!inRange) {
    valid = false;
    reason = `Out of range (${distanceIn.toFixed(1)}" > ${maxRangeIn}")`;
  }

  return {
    valid,
    reason,
    attackerPos: attackerSample.pos,
    targetPos: targetSample.pos,
    distanceIn,
    maxRangeIn,
    inRange,
    los,
    effectiveCoverDefBonus,
    flankingBonus,
    attackMod,
    targetBaseDef,
    targetTotalDef,
    breachThreshold,
    baseDmg,
    breachDmg: Math.round(baseDmg * 1.5),
    grazeDmg,
    ...probs,
  };
}

export function applyMinionDamage(
  squad: MinionSquadUnit,
  damage: number,
  attackerPos: Vec2,
  preferredTokenId?: string
): {
  updatedSquad: MinionSquadUnit;
  removedPositions: Vec2[];
  modelsLost: number;
  wasWiped: boolean;
} {
  const prevAliveCount = squad.models.filter((m) => m.alive).length;
  const newHp = Math.max(0, squad.currentSquadHp - Math.max(0, damage));
  const targetAliveCount = Math.min(
    prevAliveCount,
    Math.ceil(newHp / squad.hpPerModel)
  );
  const modelsToRemove = Math.max(0, prevAliveCount - targetAliveCount);

  const models = squad.models.map((m) => ({ ...m }));
  const removedPositions: Vec2[] = [];

  for (let i = 0; i < modelsToRemove; i++) {
    let victimIdx = -1;
    if (i === 0 && preferredTokenId) {
      victimIdx = models.findIndex((m) => m.alive && m.tokenId === preferredTokenId);
    }
    if (victimIdx === -1) {
      // Remove alive model closest to attacker
      let minD = Infinity;
      for (let j = 0; j < models.length; j++) {
        if (!models[j].alive) continue;
        const d = vecDist(models[j].pos, attackerPos);
        if (d < minD) {
          minD = d;
          victimIdx = j;
        }
      }
    }
    if (victimIdx !== -1) {
      models[victimIdx].alive = false;
      removedPositions.push({ ...models[victimIdx].pos });
    }
  }

  return {
    updatedSquad: {
      ...squad,
      currentSquadHp: newHp,
      models,
    },
    removedPositions,
    modelsLost: modelsToRemove,
    wasWiped: prevAliveCount > 0 && targetAliveCount === 0,
  };
}

export function getHeroDegradeBurstParams(
  hero: HeroUnit,
  degradedCardDefId?: string,
  factionMeta: Record<FactionId, FactionMeta> = FACTION_META,
  cardDefs: Record<string, GearCardDef> = GEAR_CARD_MAP
): { radiusIn: number; dmg: number; label: string } | null {
  const burst = factionMeta[hero.faction]?.degradeBurst;
  if (!burst) return null;

  const extraRadius = degradedCardDefId
    ? cardDefs[degradedCardDefId]?.degradeBurstRadiusBonusIn ?? 0
    : 0;
  const extraDmg = hero.degradeBurstDmgBonus ?? 0;

  return {
    radiusIn: burst.baseRadiusIn + extraRadius,
    dmg: burst.baseDmg + extraDmg,
    label: burst.label,
  };
}
