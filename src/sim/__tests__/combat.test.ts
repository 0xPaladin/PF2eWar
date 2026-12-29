import { describe, expect, it } from 'vitest';
import { GEAR_CARD_MAP } from '../../data/registry';
import {
  applyMinionDamage,
  calculateAttackProbabilities,
  classifyRoll,
  computeAttackPreview,
} from '../combat';
import { getDerivedMinionStats } from '../derivedStats';
import { createInitialGameState, initiateAttack, resolveDefenseChoice } from '../engine';
import { HeroUnit, MinionSquadUnit } from '../types';

describe('2d10 Combat Math & Card Degradation', () => {
  it('ensures all 100 2d10 combinations sum to 100% probability', () => {
    for (let mod = -2; mod <= 10; mod++) {
      for (let def = 10; def <= 20; def++) {
        const p = calculateAttackProbabilities(mod, def, 5);
        expect(p.missPct + p.solidHitPct + p.breachCritPct).toBe(100);
        expect(p.anyHitPct).toBe(p.solidHitPct + p.breachCritPct);
        expect(p.breachCritPct).toBeGreaterThanOrEqual(3); // Nat 19-20 is always at least 3%
      }
    }
  });

  it('classifies Miss, Solid Hit, DEF+5 Breach, and Nat 19-20 Breach correctly', () => {
    expect(classifyRoll(4, 5, 2, 14, 5)).toBe('MISS'); // 11 < 14
    expect(classifyRoll(6, 6, 2, 14, 5)).toBe('SOLID_HIT'); // 14 >= 14, < 19
    expect(classifyRoll(8, 8, 2, 14, 5)).toBe('SOLID_HIT'); // 18 < 19
    expect(classifyRoll(8, 9, 2, 14, 5)).toBe('BREACH_CRIT'); // 19 >= 14 + 5
    expect(classifyRoll(9, 10, 0, 25, 5)).toBe('BREACH_CRIT'); // Nat 19 beats high DEF
  });

  it('applies ignoresLightCover passive in attack preview', () => {
    const state = createInitialGameState({ turnMode: 'SANDBOX', shuffleDecks: false });
    const kestrel = state.units['vanguard_striker'] as HeroUnit;
    const nyx = state.units['outrider_controller'] as HeroUnit;
    // Place Kestrel north of light_north_median and Nyx south of it
    kestrel.pos = { x: 18, y: 7.0 };
    nyx.pos = { x: 18, y: 12.2 };
    const rifle = kestrel.slots[0].card!;
    const preview = computeAttackPreview(kestrel, nyx, rifle, state, GEAR_CARD_MAP);
    expect(preview.los.cover).toBe('LIGHT');
    expect(preview.effectiveCoverDefBonus).toBe(0);
  });

  it('removes exact Minion tokens per HP threshold and degrades combined attack stats', () => {
    const state = createInitialGameState({ turnMode: 'SANDBOX', shuffleDecks: false });
    const alpha = state.units['vanguard_alpha'] as MinionSquadUnit;
    expect(getDerivedMinionStats(alpha, state).effectiveAcc).toBe(4); // 0 + 4 models
    expect(getDerivedMinionStats(alpha, state).effectiveDmg).toBe(8); // 2 * 4 models

    // 10 DMG against 32 HP (8 HP/model) leaves 22 HP -> ceil(22/8) = 3 surviving models
    const res = applyMinionDamage(alpha, 10, { x: 20, y: 8 });
    expect(res.modelsLost).toBe(1);
    expect(res.updatedSquad.currentSquadHp).toBe(22);

    const updatedState = { ...state, units: { ...state.units, vanguard_alpha: res.updatedSquad } };
    const afterStats = getDerivedMinionStats(res.updatedSquad, updatedState);
    expect(afterStats.aliveCount).toBe(3);
    expect(afterStats.effectiveAcc).toBe(3);
    expect(afterStats.effectiveDmg).toBe(6);
  });

  it('lets Hero defender choose Core HP, Card Sacrifice, or Bodyguard on Solid Hit', () => {
    const state = createInitialGameState({ turnMode: 'SANDBOX', shuffleDecks: false });
    const aegis = state.units['vanguard_bulwark'] as HeroUnit;
    const krag = state.units['outrider_juggernaut'] as HeroUnit;
    aegis.pos = { x: 15, y: 12 };
    krag.pos = { x: 22, y: 12 }; // 7" apart, within Heavy Coil-Carbine 10" range, clear LoS

    // Force a Solid Hit: Aegis Base Acc 2 + Carbine 1 = +3. Krag DEF = 11 + 3 = 14.
    // Roll 6 + 6 = 12 + 3 = 15 (Solid Hit!)
    const atk = initiateAttack(state, 'vanguard_bulwark', 'outrider_juggernaut', 'aegis_c_carbine', {
      diceOverride: { d1: 6, d2: 6 },
    });
    expect(atk.error).toBeUndefined();
    expect(atk.state.pendingDefense).not.toBeNull();
    expect(atk.state.pendingDefense?.roll.tier).toBe('SOLID_HIT');

    // Choice 1: Core HP
    const coreHpRes = resolveDefenseChoice(atk.state, { type: 'CORE_HP' });
    expect((coreHpRes.state.units['outrider_juggernaut'] as HeroUnit).coreHp).toBe(16); // 20 - 4

    // Choice 2: Sacrifice Reactive Thorn-Plate -> DAMAGED, Krag retains 20 HP, DEF drops 14 -> 11, +1 M, + Volatile Shed!
    const degradeRes = resolveDefenseChoice(atk.state, {
      type: 'DEGRADE_CARD',
      slotId: 'krag_defense',
    });
    const degradedKrag = degradeRes.state.units['outrider_juggernaut'] as HeroUnit;
    expect(degradedKrag.coreHp).toBe(20);
    expect(degradedKrag.slots[1].card?.condition).toBe('DAMAGED');
    expect(degradeRes.state.momentum.OUTRIDERS).toBe(2); // Started 1, +1 on degrade

    // Choice 3: Bodyguard redirect if Pack is within 4"
    const pack = atk.state.units['outrider_pack'] as MinionSquadUnit;
    pack.models.forEach((m, idx) => {
      m.pos = { x: 23.5, y: 11 + idx * 1.4 };
    });
    const stateWithBg = {
      ...state,
      units: {
        ...state.units,
        outrider_pack: pack,
      },
    };
    const atkBg = initiateAttack(stateWithBg, 'vanguard_bulwark', 'outrider_juggernaut', 'aegis_c_carbine', {
      diceOverride: { d1: 6, d2: 6 },
    });
    expect(atkBg.state.pendingDefense?.bodyguardEligible).toBe(true);
    const bgRes = resolveDefenseChoice(atkBg.state, { type: 'BODYGUARD' });
    expect((bgRes.state.units['outrider_juggernaut'] as HeroUnit).coreHp).toBe(20);
    expect((bgRes.state.units['outrider_pack'] as MinionSquadUnit).currentSquadHp).toBe(28);
  });
});
