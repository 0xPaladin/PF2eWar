import React, { useState } from 'react';
import { AlertTriangle, Heart, ShieldAlert, ShieldCheck, Sparkles, Users } from 'lucide-react';
import { getFactionMeta, getGearCardMap, getInstantCardMap } from '../data/registry';
import { getHeroDegradeBurstParams } from '../sim/combat';
import { getHeroById, getMinionById } from '../sim/derivedStats';
import { useGameStore } from '../store/gameStore';

export const DefenseModal: React.FC = () => {
  const { gameState, submitDefenseChoice } = useGameStore();
  const [snapSwapOpen, setSnapSwapOpen] = useState(false);
  const [snapBpIdx, setSnapBpIdx] = useState<number | null>(null);

  const pending = gameState.pendingDefense;
  if (!pending) return null;

  const attacker = gameState.units[pending.attackerId];
  const defender = getHeroById(gameState, pending.defenderId);
  if (!attacker || !defender) return null;

  const gearMap = getGearCardMap(gameState);
  const instantMap = getInstantCardMap(gameState);
  const defMeta = getFactionMeta(gameState, defender.faction);

  const isBreach = pending.roll.tier === 'BREACH_CRIT';
  const bodyguardSquad = pending.bodyguardSquadId
    ? getMinionById(gameState, pending.bodyguardSquadId)
    : null;

  const reactionInstants = defender.reactionAvailable
    ? (gameState.decks[defender.faction]?.hand ?? [])
        .map((id) => instantMap[id])
        .filter(
          (inst) =>
            inst &&
            inst.timing === 'REACTION' &&
            (gameState.momentum[defender.faction] ?? 0) >= inst.momentumCost
        )
    : [];

  const snapInst = reactionInstants.find((i) => i.effectKey === 'SNAP_SWAP');
  const sacCards = defender.slots.filter((s) => s.card && s.card.condition !== 'SHATTERED');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4">
      <div className="w-full max-w-2xl rounded-2xl bg-slate-900 border border-slate-600 shadow-2xl overflow-hidden">
        <div
          className={`px-5 py-3.5 border-b flex items-center justify-between ${
            isBreach
              ? 'bg-rose-950/70 border-rose-500/60'
              : 'bg-amber-950/60 border-amber-500/60'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <ShieldAlert
              className={`w-5 h-5 ${isBreach ? 'text-rose-400' : 'text-amber-400'}`}
            />
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-slate-300">
                {defMeta.shortName} Defense Resolution · {defender.name}
              </div>
              <h3 className="text-base font-extrabold text-white">
                {isBreach
                  ? `BREACH CRIT INCOMING! (${pending.roll.finalDamage} DMG + Forced Degrade)`
                  : `SOLID HIT! Choose How to Absorb ${pending.roll.finalDamage} Damage`}
              </h3>
            </div>
          </div>

          <div className="text-right font-mono text-xs bg-slate-950/70 px-3 py-1.5 rounded-lg border border-slate-700">
            <div className="text-slate-300">
              2d10: <span className="text-amber-300 font-bold">[{pending.roll.d1}+{pending.roll.d2}]</span>{' '}
              {pending.roll.attackMod - pending.reactionPenaltyAcc >= 0 ? '+' : ''}
              {pending.roll.attackMod - pending.reactionPenaltyAcc} ={' '}
              <span className="text-white font-bold">{pending.roll.totalRoll}</span>
            </div>
            <div className="text-[10px] text-slate-400">
              vs DEF {pending.roll.targetDef} ({pending.roll.cover}) · {pending.roll.cardName}
            </div>
          </div>
        </div>

        <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
          {reactionInstants.length > 0 && (
            <div className="rounded-xl bg-cyan-950/30 border border-cyan-500/40 p-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-cyan-300 mb-2">
                ↺ Reaction Instants Available ({gameState.momentum[defender.faction] ?? 0} M ·{' '}
                {defender.reactionAvailable ? '1 ↺ Ready' : 'Used'})
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {reactionInstants.map((inst) => (
                  <button
                    key={inst.id}
                    onClick={() => {
                      if (inst.effectKey === 'SNAP_SWAP') {
                        setSnapSwapOpen((o) => !o);
                      } else {
                        submitDefenseChoice({ type: 'REACTION_INSTANT', instantId: inst.id });
                      }
                    }}
                    className="text-left p-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-cyan-500/40 transition cursor-pointer"
                  >
                    <div className="flex items-center justify-between text-xs font-bold text-white">
                      <span>{inst.name}</span>
                      <span className="text-amber-300 font-mono">{inst.momentumCost} M</span>
                    </div>
                    <div className="text-[11px] text-slate-300 mt-0.5">{inst.description}</div>
                  </button>
                ))}
              </div>

              {snapSwapOpen && snapInst && (
                <div className="mt-3 p-2.5 rounded-lg bg-slate-900 border border-cyan-400/60 space-y-2">
                  <div className="text-xs font-semibold text-cyan-200">
                    Snap Swap: Pick Backpack card, then click compatible Equipped Slot:
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {defender.backpack.map((bp, idx) => {
                      if (!bp) return null;
                      const def = gearMap[bp.defId];
                      return (
                        <button
                          key={bp.instanceId}
                          onClick={() => setSnapBpIdx(idx)}
                          className={`px-2 py-1 rounded text-xs border cursor-pointer ${
                            snapBpIdx === idx
                              ? 'bg-cyan-500 text-slate-950 border-cyan-300 font-bold'
                              : 'bg-slate-800 text-slate-200 border-slate-600'
                          }`}
                        >
                          {def?.name} ({def?.slotShape})
                        </button>
                      );
                    })}
                  </div>
                  {snapBpIdx !== null && defender.backpack[snapBpIdx] && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {defender.slots
                        .filter((s) => {
                          const bpDef = gearMap[defender.backpack[snapBpIdx]!.defId];
                          return s.isGraftWild || bpDef?.slotShape === s.shape;
                        })
                        .map((slot) => (
                          <button
                            key={slot.slotId}
                            onClick={() => {
                              submitDefenseChoice({
                                type: 'REACTION_INSTANT',
                                instantId: snapInst.id,
                                swapSlotId: slot.slotId,
                                swapBackpackIndex: snapBpIdx,
                              });
                              setSnapSwapOpen(false);
                              setSnapBpIdx(null);
                            }}
                            className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
                          >
                            Swap into {slot.label}
                          </button>
                        ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {isBreach ? (
            <div className="text-center space-y-3 py-2">
              <p className="text-sm text-slate-300">
                The attack exceeds DEF by 5+ (or rolled Nat 19–20). Trigger a ↺ Reaction above to try downgrading it, or proceed to Attacker Breach Resolution.
              </p>
              <button
                onClick={() => submitDefenseChoice({ type: 'PROCEED_BREACH' })}
                className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-sm cursor-pointer"
              >
                Proceed to Breach Resolution -&gt;
              </button>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  onClick={() => submitDefenseChoice({ type: 'CORE_HP' })}
                  className="flex items-start gap-3 p-3.5 rounded-xl bg-slate-800 hover:bg-slate-700/90 border border-slate-600 text-left transition cursor-pointer"
                >
                  <Heart className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
                  <div>
                    <div className="text-sm font-bold text-white">
                      1. Lose {pending.roll.finalDamage} Core HP
                    </div>
                    <div className="text-xs text-slate-300 mt-0.5">
                      HP drops from {defender.coreHp} -&gt;{' '}
                      <span className="font-bold text-rose-300">
                        {Math.max(0, defender.coreHp - pending.roll.finalDamage)}
                      </span>
                      . Keep all cards INTACT.
                    </div>
                  </div>
                </button>

                <button
                  onClick={() => submitDefenseChoice({ type: 'BODYGUARD' })}
                  disabled={!pending.bodyguardEligible}
                  className="flex items-start gap-3 p-3.5 rounded-xl bg-slate-800 hover:bg-slate-700/90 disabled:opacity-40 border border-slate-600 text-left transition cursor-pointer disabled:cursor-not-allowed"
                >
                  <Users className="w-5 h-5 text-sky-400 shrink-0 mt-0.5" />
                  <div>
                    <div className="text-sm font-bold text-white">
                      3. Bodyguard Intercept
                    </div>
                    <div className="text-xs text-slate-300 mt-0.5">
                      {pending.bodyguardEligible && bodyguardSquad
                        ? `Redirect ${pending.roll.finalDamage} DMG to ${bodyguardSquad.name} (${pending.bodyguardDistanceIn?.toFixed(1)}" away · ${bodyguardSquad.currentSquadHp} HP).`
                        : 'Unavailable (no tethered Minion squad within 4").'}
                    </div>
                  </div>
                </button>
              </div>

              <div className="rounded-xl bg-amber-950/20 border border-amber-500/40 p-3.5">
                <div className="flex items-center justify-between mb-2.5">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-amber-400" />
                    <span className="text-sm font-bold text-amber-200">
                      2. Sacrifice an Equipped Card (Absorb All {pending.roll.finalDamage} DMG + Gain 1 M)
                    </span>
                  </div>
                </div>

                {sacCards.length === 0 ? (
                  <div className="text-xs text-rose-300">
                    All equipped cards are already SHATTERED!
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {sacCards.map((slot) => {
                      const card = slot.card!;
                      const def = gearMap[card.defId];
                      const nextCond = card.condition === 'INTACT' ? 'DAMAGED' : 'SHATTERED';
                      const burst = getHeroDegradeBurstParams(
                        defender,
                        card.defId,
                        gameState.factions,
                        gearMap
                      );

                      return (
                        <button
                          key={slot.slotId}
                          onClick={() =>
                            submitDefenseChoice({ type: 'DEGRADE_CARD', slotId: slot.slotId })
                          }
                          className={`text-left p-2.5 rounded-lg border transition cursor-pointer ${
                            card.condition === 'INTACT'
                              ? 'bg-slate-800 hover:bg-amber-950/60 border-amber-500/60'
                              : 'bg-rose-950/40 hover:bg-rose-900/60 border-rose-500/70'
                          }`}
                        >
                          <div className="text-[10px] font-bold uppercase text-slate-400">
                            {slot.label}
                          </div>
                          <div className="text-xs font-bold text-white leading-tight mt-0.5">
                            {def?.name}
                          </div>
                          <div className="mt-1.5 flex items-center gap-1 text-[10px] font-mono">
                            <AlertTriangle className="w-3 h-3 text-amber-400 shrink-0" />
                            <span
                              className={
                                nextCond === 'DAMAGED' ? 'text-amber-300' : 'text-rose-300 font-bold'
                              }
                            >
                              {card.condition} -&gt; {nextCond}
                            </span>
                          </div>
                          {burst && (
                            <div className="mt-1 inline-flex items-center gap-1 text-[10px] text-emerald-300">
                              <Sparkles className="w-3 h-3" />
                              {burst.label}: {burst.dmg} DMG in {burst.radiusIn}&quot;
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
