import { describe, expect, it } from 'vitest';
import {
  calculateChassisPointCost,
  calculateModulePointCost,
  getGearBenchmarkPreset,
  getHeroBenchmarkPreset,
  getMinionBenchmarkPreset,
  PF2E_AC_TABLE,
} from '../pf2eBenchmarks';

describe('PF2e Benchmark Tables & Deterministic Point Costs', () => {
  it('computes Section 13.1 Unit Chassis Base Cost accurately', () => {
    // Lv.7 4-slot Hero without Extreme = (7 * 5) + (4 * 3) + 5 = 52
    expect(
      calculateChassisPointCost({ level: 7, slotCount: 4, tier: 'HERO', hasExtremeAptitude: false })
    ).toBe(52);
    // Lv.9 3-slot Apex Hero with Extreme = (9 * 5) + (3 * 3) + 8 = 62
    expect(
      calculateChassisPointCost({ level: 9, slotCount: 3, tier: 'HERO', hasExtremeAptitude: true })
    ).toBe(62);
    // Lv.7 3-slot Elite = (7 * 5) + (3 * 3) - 12 = 32
    expect(calculateChassisPointCost({ level: 7, slotCount: 3, tier: 'ELITE' })).toBe(32);
    // Lv.3 Minion Group = (3 * 6) + 2 = 20
    expect(calculateChassisPointCost({ level: 3, slotCount: 0, tier: 'MINION' })).toBe(20);
  });

  it('computes Section 13.2 Wargear & Module Cost accurately', () => {
    // Lv.6 1-pip standard = (6 - 2) * 3 + 0 = 12
    expect(calculateModulePointCost({ itemLevel: 6, pips: 1 })).toBe(12);
    // Lv.7 3-pip Heavy Plate = (7 - 2) * 3 + 4 = 19
    expect(calculateModulePointCost({ itemLevel: 7, pips: 3 })).toBe(19);
    // Lv.6 3-pip Triple Focus = (6 - 2) * 3 + 4 + 4 = 20
    expect(calculateModulePointCost({ itemLevel: 6, pips: 3, isTripleFocus: true })).toBe(20);
  });

  it('generates valid Hero, Minion, and Gear benchmark presets across Levels 2–10', () => {
    const heroPreset = getHeroBenchmarkPreset(8, 'Extreme', 'High', 'Moderate', 4);
    expect(heroPreset.pf2eAc).toBe(PF2E_AC_TABLE[8].Extreme);
    expect(heroPreset.baseDef).toBeGreaterThanOrEqual(12);
    expect(heroPreset.maxCoreHp).toBeGreaterThanOrEqual(10);
    expect(heroPreset.pointCost).toBe(60);

    const minionPreset = getMinionBenchmarkPreset(3, 4);
    expect(minionPreset.hpPerModel).toBeGreaterThanOrEqual(5);
    expect(minionPreset.pointCost).toBe(20);

    const weaponPreset = getGearBenchmarkPreset(7, 'Offense', 'At-Will');
    expect(weaponPreset.dmg).toBeGreaterThanOrEqual(3);
    expect(weaponPreset.rangeIn).toBe(10);

    const armorPreset = getGearBenchmarkPreset(7, 'Defense', 'At-Will');
    expect(armorPreset.defBonus).toBe(3);
  });
});
