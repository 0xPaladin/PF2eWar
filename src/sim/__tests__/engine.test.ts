import { describe, expect, it } from 'vitest';
import { GEAR_CARD_MAP } from '../../data/registry';
import { getDerivedHeroStats } from '../derivedStats';
import {
  advanceRound,
  createInitialGameState,
  endActivation,
  initiateAttack,
  moveUnit,
  performFieldRepair,
  performFieldSwap,
  performMinionSacrificeRepair,
  resolveBreachTarget,
  resolveDefenseChoice,
} from '../engine';
import { HeroUnit, MinionSquadUnit } from '../types';

describe('Engine Mechanics: Swaps, Degradation, Faction Twists, Turns', () => {
  it('supports Vanguard free 1st Field Swap & 1-pip Field Repair with live DEF recalc', () => {
    const state = createInitialGameState({ turnMode: 'STRICT', shuffleDecks: false });
    const aegis = state.units['vanguard_bulwark'] as HeroUnit;

    // Simulate Aegis's Modular Armor Plate getting DAMAGED
    aegis.slots[1].card!.condition = 'DAMAGED';
    const damagedStats = getDerivedHeroStats(aegis, state, GEAR_CARD_MAP);
    expect(damagedStats.effectiveDef).toBe(12); // Base 12, +0 from DAMAGED plate

    // 1st swap per activation is FREE (0 pips)! Swap Reserve Armor Plate from Backpack idx 1 into Defense slot
    const swapRes = performFieldSwap(state, 'vanguard_bulwark', 'aegis_defense', 1);
    expect(swapRes.error).toBeUndefined();
    const swappedAegis = swapRes.state.units['vanguard_bulwark'] as HeroUnit;
    expect(swappedAegis.actionPips).toBe(3); // Still 3 pips!
    expect(swappedAegis.slots[1].card?.defId).toBe('vanguard_spare_plate');
    expect(swappedAegis.backpack[1]?.defId).toBe('vanguard_armor_plate');
    expect(swappedAegis.backpack[1]?.condition).toBe('DAMAGED');

    const restoredStats = getDerivedHeroStats(swappedAegis, swapRes.state, GEAR_CARD_MAP);
    expect(restoredStats.effectiveDef).toBe(15); // Back to 12 + 3 = 15 DEF!

    // Swap back to damaged plate (2nd swap costs 1 pip -> 2 pips left), then Field Repair for 1 pip!
    const swap2 = performFieldSwap(swapRes.state, 'vanguard_bulwark', 'aegis_defense', 1);
    expect((swap2.state.units['vanguard_bulwark'] as HeroUnit).actionPips).toBe(2);

    const repair = performFieldRepair(swap2.state, 'vanguard_bulwark', 'aegis_defense');
    expect(repair.error).toBeUndefined();
    const repairedAegis = repair.state.units['vanguard_bulwark'] as HeroUnit;
    expect(repairedAegis.actionPips).toBe(1); // Only cost 1 pip for Vanguard
    expect(repairedAegis.slots[1].card?.condition).toBe('INTACT');
  });

  it('executes Outrider Volatile Shed on card degradation & Minion Sacrifice Repair consuming a tethered minion', () => {
    const state = createInitialGameState({ turnMode: 'SANDBOX', shuffleDecks: false });
    const aegis = state.units['vanguard_bulwark'] as HeroUnit;
    const krag = state.units['outrider_juggernaut'] as HeroUnit;
    const pack = state.units['outrider_pack'] as MinionSquadUnit;

    // Position Aegis within 3" of Krag to test Volatile Shed
    aegis.pos = { x: 20, y: 12 };
    krag.pos = { x: 23.0, y: 12 }; // Edge distance ~ 3.0 - 0.885 - 0.885 = 1.23" <= 3"
    krag.coreHp = 15; // Damaged earlier
    // Position Pack within 4" tether of Krag (x=26.6 leaves >1.5" clearance for Push 1")
    pack.models.forEach((m, idx) => {
      m.pos = { x: 26.6, y: 9.8 + idx * 1.4 };
    });

    // Breach Crit Krag with Aegis's Carbine (10 + 10 = Nat 20!)
    const atk = initiateAttack(state, 'vanguard_bulwark', 'outrider_juggernaut', 'aegis_c_carbine', {
      diceOverride: { d1: 10, d2: 10 },
    });
    expect(atk.error).toBeUndefined();

    // If Krag has reaction instant in hand, proceed to breach
    let breachState = atk.state;
    if (breachState.pendingDefense) {
      breachState = resolveDefenseChoice(breachState, { type: 'PROCEED_BREACH' }).state;
    }
    expect(breachState.pendingBreach).not.toBeNull();

    // Attacker forces degradation on Reactive Thorn-Plate ('krag_defense')
    const afterBreach = resolveBreachTarget(breachState, 'krag_defense');
    expect(afterBreach.error).toBeUndefined();
    const postKrag = afterBreach.state.units['outrider_juggernaut'] as HeroUnit;
    const postAegis = afterBreach.state.units['vanguard_bulwark'] as HeroUnit;

    // Krag lost 1.5x (6 DMG) AND plate degraded to DAMAGED AND Volatile Shed dealt 3 DMG to Aegis!
    expect(postKrag.coreHp).toBe(9); // 15 - 6
    expect(postKrag.slots[1].card?.condition).toBe('DAMAGED');
    expect(postAegis.coreHp).toBe(15); // 18 - 3 from Krag's Volatile Shed (Siege Anchor +1)

    // Now Outriders use Minion Sacrifice Repair to consume 1 Pack model and restore Thorn-Plate + heal 2 HP
    const recycle = performMinionSacrificeRepair(afterBreach.state, 'outrider_juggernaut', 'krag_defense');
    expect(recycle.error).toBeUndefined();
    const recycledKrag = recycle.state.units['outrider_juggernaut'] as HeroUnit;
    const postPack = recycle.state.units['outrider_pack'] as MinionSquadUnit;
    expect(recycledKrag.slots[1].card?.condition).toBe('INTACT');
    expect(recycledKrag.coreHp).toBe(11); // 9 + 2
    expect(postPack.models.filter((m) => m.alive).length).toBe(3);
    expect(postPack.currentSquadHp).toBe(24);
  });

  it('handles unit movement, alternating activations, and objective scoring across rounds', () => {
    const state = createInitialGameState({ turnMode: 'STRICT', shuffleDecks: false });
    expect(state.activeFaction).toBe('VANGUARD');
    expect(state.activeUnitId).toBe('vanguard_bulwark');

    // Move Aegis within 5"
    const moveRes = moveUnit(state, 'vanguard_bulwark', { x: 8.5, y: 8.5 });
    expect(moveRes.error).toBeUndefined();
    expect((moveRes.state.units['vanguard_bulwark'] as HeroUnit).actionPips).toBe(2);

    // End activation -> alternates to OUTRIDERS
    const nextTurn = endActivation(moveRes.state);
    expect(nextTurn.activeFaction).toBe('OUTRIDERS');
    expect(nextTurn.units['vanguard_bulwark'].hasActivatedThisRound).toBe(true);

    // Place Kestrel on North Objective before advancing round
    const preRound = { ...nextTurn };
    (preRound.units['vanguard_striker'] as HeroUnit).pos = { x: 18, y: 4.5 };
    const r2 = advanceRound(preRound);
    expect(r2.round).toBe(2);
    expect(r2.vp.VANGUARD).toBe(1);
    expect(r2.momentum.VANGUARD).toBe(3); // 1 start + 1 round + 1 objective
    expect(r2.momentum.OUTRIDERS).toBe(2); // 1 start + 1 round
  });
});
