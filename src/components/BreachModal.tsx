import React from 'react';
import { Flame, Skull, Swords } from 'lucide-react';
import { getGearCardMap } from '../data/registry';
import { getHeroDegradeBurstParams } from '../sim/combat';
import { getHeroById, getMinionById } from '../sim/derivedStats';
import { useGameStore } from '../store/gameStore';

export const BreachModal: React.FC = () => {
  const { gameState, submitBreachTarget } = useGameStore();
  const pending = gameState.pendingBreach;
  if (!pending) return null;

  const attacker = gameState.units[pending.attackerId];
  if (!attacker) return null;

  const gearMap = getGearCardMap(gameState);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4">
      <div className="w-full max-w-xl rounded-2xl bg-slate-900 border border-rose-500/70 shadow-2xl overflow-hidden">
        <div className="px-5 py-3.5 bg-rose-950/80 border-b border-rose-500/60 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Flame className="w-5 h-5 text-rose-400" />
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-rose-200">
                BREACH CRIT! · {attacker.name}
              </div>
              <h3 className="text-base font-extrabold text-white">
                {pending.defenderKind === 'HERO'
                  ? `Select Enemy Slot to Force-Degrade (+ ${pending.roll.finalDamage} DMG!)`
                  : `Select Minion Token to Eliminate (${pending.roll.finalDamage} DMG)`}
              </h3>
            </div>
          </div>
          <div className="text-xs font-mono text-rose-200 bg-slate-950/70 px-2.5 py-1 rounded border border-rose-500/40">
            [{pending.roll.d1}+{pending.roll.d2}] +{pending.roll.attackMod} = {pending.roll.totalRoll}
          </div>
        </div>

        <div className="p-5">
          {pending.defenderKind === 'HERO' ? (
            (() => {
              const defender = getHeroById(gameState, pending.defenderId);
              if (!defender) return null;
              return (
                <div className="grid grid-cols-2 gap-2.5">
                  {pending.eligibleSlotIds.map((slotId) => {
                    const slot = defender.slots.find((s) => s.slotId === slotId);
                    if (!slot || !slot.card) return null;
                    const def = gearMap[slot.card.defId];
                    const nextCond =
                      slot.card.condition === 'INTACT' ? 'DAMAGED' : 'SHATTERED';
                    const burst = getHeroDegradeBurstParams(
                      defender,
                      slot.card.defId,
                      gameState.factions,
                      gearMap
                    );

                    return (
                      <button
                        key={slotId}
                        onClick={() => submitBreachTarget(slotId)}
                        className="text-left p-3 rounded-xl bg-slate-800 hover:bg-rose-950/60 border border-rose-500/60 transition cursor-pointer"
                      >
                        <div className="flex items-center justify-between text-[10px] font-bold uppercase text-slate-400">
                          <span>{slot.label}</span>
                          <span
                            className={
                              nextCond === 'DAMAGED' ? 'text-amber-300' : 'text-rose-400'
                            }
                          >
                            {slot.card.condition} -&gt; {nextCond}
                          </span>
                        </div>
                        <div className="text-sm font-bold text-white mt-0.5 flex items-center gap-1.5">
                          <Swords className="w-3.5 h-3.5 text-rose-400" />
                          <span>{def?.name}</span>
                        </div>
                        <div className="text-[11px] text-slate-300 mt-1">
                          {def?.description}
                        </div>
                        {burst && (
                          <div className="text-[10px] text-emerald-300 mt-1">
                            Warning: Triggers {burst.label} ({burst.dmg} DMG in{' '}
                            {burst.radiusIn}&quot;)
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              );
            })()
          ) : (
            (() => {
              const squad = getMinionById(gameState, pending.defenderId);
              if (!squad) return null;
              return (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {squad.models
                    .filter((m) => m.alive)
                    .map((m, idx) => (
                      <button
                        key={m.tokenId}
                        onClick={() => submitBreachTarget(m.tokenId)}
                        className="p-3 rounded-xl bg-slate-800 hover:bg-rose-950/60 border border-rose-500/60 text-center transition cursor-pointer"
                      >
                        <Skull className="w-5 h-5 text-rose-400 mx-auto mb-1" />
                        <div className="text-xs font-bold text-white">Model #{idx + 1}</div>
                        <div className="text-[10px] text-slate-400 font-mono">
                          ({m.pos.x.toFixed(1)}, {m.pos.y.toFixed(1)})
                        </div>
                      </button>
                    ))}
                </div>
              );
            })()
          )}
        </div>
      </div>
    </div>
  );
};
