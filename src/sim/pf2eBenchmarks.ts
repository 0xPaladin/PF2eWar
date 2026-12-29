import { FrequencyTag, SlotShape } from './types';

export type Pf2eAptitude = 'Low' | 'Moderate' | 'High' | 'Extreme';
export type UnitTierKind = 'MINION' | 'ELITE' | 'HERO';

export const PF2E_AC_TABLE: Record<number, Record<Pf2eAptitude, number>> = {
  2: { Low: 15, Moderate: 17, High: 18, Extreme: 21 },
  3: { Low: 16, Moderate: 18, High: 19, Extreme: 22 },
  4: { Low: 18, Moderate: 20, High: 21, Extreme: 24 },
  5: { Low: 19, Moderate: 21, High: 22, Extreme: 25 },
  6: { Low: 21, Moderate: 23, High: 24, Extreme: 27 },
  7: { Low: 22, Moderate: 24, High: 25, Extreme: 28 },
  8: { Low: 24, Moderate: 26, High: 27, Extreme: 30 },
  9: { Low: 25, Moderate: 27, High: 28, Extreme: 31 },
  10: { Low: 27, Moderate: 29, High: 30, Extreme: 33 },
};

export const PF2E_HP_TABLE: Record<number, Record<'Low' | 'Moderate' | 'High', number>> = {
  2: { Low: 23, Moderate: 30, High: 38 },
  3: { Low: 34, Moderate: 45, High: 56 },
  4: { Low: 45, Moderate: 60, High: 75 },
  5: { Low: 56, Moderate: 75, High: 94 },
  6: { Low: 71, Moderate: 95, High: 119 },
  7: { Low: 86, Moderate: 115, High: 144 },
  8: { Low: 101, Moderate: 135, High: 169 },
  9: { Low: 116, Moderate: 155, High: 194 },
  10: { Low: 131, Moderate: 175, High: 219 },
};

export const PF2E_ATTACK_TABLE: Record<number, Record<Pf2eAptitude, number>> = {
  2: { Low: 7, Moderate: 9, High: 11, Extreme: 13 },
  3: { Low: 8, Moderate: 10, High: 12, Extreme: 14 },
  4: { Low: 9, Moderate: 12, High: 14, Extreme: 16 },
  5: { Low: 11, Moderate: 13, High: 15, Extreme: 17 },
  6: { Low: 12, Moderate: 15, High: 17, Extreme: 19 },
  7: { Low: 13, Moderate: 16, High: 18, Extreme: 20 },
  8: { Low: 15, Moderate: 18, High: 20, Extreme: 22 },
  9: { Low: 16, Moderate: 19, High: 21, Extreme: 23 },
  10: { Low: 17, Moderate: 21, High: 23, Extreme: 25 },
};

export const PF2E_DAMAGE_AVG_TABLE: Record<number, Record<Pf2eAptitude, number>> = {
  2: { Low: 6, Moderate: 8, High: 9, Extreme: 11 },
  3: { Low: 8, Moderate: 10, High: 12, Extreme: 15 },
  4: { Low: 9, Moderate: 12, High: 14, Extreme: 18 },
  5: { Low: 11, Moderate: 13, High: 16, Extreme: 20 },
  6: { Low: 12, Moderate: 15, High: 18, Extreme: 23 },
  7: { Low: 13, Moderate: 17, High: 20, Extreme: 25 },
  8: { Low: 15, Moderate: 18, High: 22, Extreme: 28 },
  9: { Low: 16, Moderate: 20, High: 24, Extreme: 30 },
  10: { Low: 17, Moderate: 22, High: 26, Extreme: 33 },
};

function clampLevel(level: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(level)));
}

/**
 * Deterministic Unit Chassis Base Cost (docs/DESIGN.md Section 13.1).
 */
export function calculateChassisPointCost(params: {
  level: number;
  slotCount: number;
  tier: UnitTierKind;
  hasExtremeAptitude?: boolean;
}): number {
  const { level, slotCount, tier, hasExtremeAptitude } = params;
  if (tier === 'MINION') {
    return level * 6 + 2;
  }
  const tierMod = tier === 'HERO' ? (hasExtremeAptitude ? 8 : 5) : -12;
  return level * 5 + slotCount * 3 + tierMod;
}

/**
 * Deterministic Wargear & Module Point Cost (docs/DESIGN.md Section 13.2).
 */
export function calculateModulePointCost(params: {
  itemLevel: number;
  pips?: 1 | 2 | 3;
  isTripleFocus?: boolean;
  variantMod?: number;
}): number {
  const { itemLevel, pips = 1, isTripleFocus = false, variantMod = 0 } = params;
  const pipMod = pips === 3 ? 4 : pips === 2 ? 2 : 0;
  return (itemLevel - 2) * 3 + pipMod + (isTripleFocus ? 4 : 0) + variantMod;
}

export function getHeroBenchmarkPreset(
  level: number,
  defApt: Pf2eAptitude,
  atkApt: Pf2eAptitude,
  hpApt: 'Low' | 'Moderate' | 'High',
  slotCount = 4
): {
  maxCoreHp: number;
  baseDef: number;
  baseAcc: number;
  baseSpeedIn: number;
  pointCost: number;
  pf2eAc: number;
  pf2eAttackBonus: number;
  pf2eCoreHp: number;
} {
  const lv = clampLevel(level, 6, 10);
  const pf2eAc = PF2E_AC_TABLE[lv][defApt];
  const pf2eAttackBonus = PF2E_ATTACK_TABLE[lv][atkApt];
  const pf2eCoreHp = Math.round(PF2E_HP_TABLE[lv][hpApt] * 0.45);

  const defTierShift =
    defApt === 'Extreme' ? 3 : defApt === 'High' ? 2 : defApt === 'Moderate' ? 1 : 0;
  const atkTierShift =
    atkApt === 'Extreme' ? 2 : atkApt === 'High' ? 1 : atkApt === 'Moderate' ? 1 : 0;

  const baseDef = 10 + defTierShift + Math.floor((lv - 6) / 2);
  const baseAcc = 1 + atkTierShift + Math.floor((lv - 6) / 2);
  const maxCoreHp = Math.max(10, Math.round(pf2eCoreHp / 3.2));
  const baseSpeedIn = defApt === 'Extreme' || atkApt === 'Extreme' ? 6 : 5;
  const hasExtremeAptitude = defApt === 'Extreme' || atkApt === 'Extreme';

  return {
    maxCoreHp,
    baseDef,
    baseAcc,
    baseSpeedIn,
    pointCost: calculateChassisPointCost({
      level: lv,
      slotCount,
      tier: 'HERO',
      hasExtremeAptitude,
    }),
    pf2eAc,
    pf2eAttackBonus,
    pf2eCoreHp,
  };
}

export function getMinionBenchmarkPreset(
  level: number,
  modelCount: number
): {
  hpPerModel: number;
  baseDef: number;
  baseAcc: number;
  dmgPerModel: number;
  baseSpeedIn: number;
  pointCost: number;
} {
  const lv = clampLevel(level, 2, 4);
  const count = Math.max(2, Math.min(6, Math.round(modelCount)));
  const totalPf2eHp = PF2E_HP_TABLE[lv].High;

  return {
    hpPerModel: Math.max(5, Math.round(totalPf2eHp / (count * 1.8))),
    baseDef: 10 + (lv - 2),
    baseAcc: lv >= 4 ? 1 : 0,
    dmgPerModel: lv >= 4 ? 3 : 2,
    baseSpeedIn: lv <= 2 ? 6 : 5,
    pointCost: calculateChassisPointCost({ level: lv, slotCount: 0, tier: 'MINION' }),
  };
}

export function getGearBenchmarkPreset(
  itemLevel: number,
  slotShape: SlotShape,
  frequency: FrequencyTag
): {
  dmg: number;
  accMod: number;
  defBonus: number;
  speedBonus: number;
  rangeIn: number;
  pointCost: number;
} {
  const lv = clampLevel(itemLevel, 4, 10);
  const avgDmg = PF2E_DAMAGE_AVG_TABLE[lv].High;
  const cooldownBonus = frequency === 'Cooldown' ? 1 : 0;

  let dmg = 0;
  let accMod = 0;
  let defBonus = 0;
  let speedBonus = 0;
  let rangeIn = 6;

  if (slotShape === 'Offense') {
    dmg = Math.max(2, Math.round(avgDmg / 4.5) + cooldownBonus);
    accMod = lv >= 7 ? 2 : 1;
    rangeIn = lv >= 7 ? 10 : 6;
  } else if (slotShape === 'Defense') {
    defBonus = lv >= 7 ? 3 : 2;
    speedBonus = lv <= 5 ? 1 : 0;
    rangeIn = 0;
  } else if (slotShape === 'Mobility') {
    speedBonus = 1;
    rangeIn = lv >= 7 ? 5 : 4;
  } else {
    // Core
    dmg = lv >= 7 ? 3 : 0;
    accMod = lv >= 7 ? 1 : 0;
    rangeIn = 9;
  }

  return {
    dmg,
    accMod,
    defBonus,
    speedBonus,
    rangeIn,
    pointCost: calculateModulePointCost({
      itemLevel: lv,
      pips: slotShape === 'Defense' && lv >= 7 ? 2 : 1,
    }),
  };
}
