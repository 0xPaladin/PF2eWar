import React, { useState } from 'react';
import { ArrowLeftRight, X } from 'lucide-react';
import { getGearCardMap, getInstantCardMap } from '../data/registry';
import { isUnitAlive } from '../sim/derivedStats';
import { HeroUnit } from '../sim/types';
import { useGameStore } from '../store/gameStore';

export const InstantSwapModal: React.FC = () => {
  const {
    gameState,
    uiMode,
    pendingInstantId,
    pendingInstantFaction,
    executeInstantSwap,
    cancelMode,
  } = useGameStore();

  const [heroId, setHeroId] = useState<string>('');
  const [bpIdx, setBpIdx] = useState<number | null>(null);

  if (uiMode !== 'INSTANT_SWAP' || !pendingInstantId || !pendingInstantFaction) {
    return null;
  }

  const gearMap = getGearCardMap(gameState);
  const instantMap = getInstantCardMap(gameState);

  const inst = instantMap[pendingInstantId];
  const heroes = Object.values(gameState.units).filter(
    (u): u is HeroUnit =>
      u.kind === 'HERO' && u.faction === pendingInstantFaction && isUnitAlive(u)
  );
  const activeHero = heroes.find((h) => h.id === heroId) ?? heroes[0] ?? null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4">
      <div className="w-full max-w-lg rounded-2xl bg-slate-900 border border-cyan-500/60 shadow-2xl overflow-hidden">
        <div className="px-5 py-3 bg-cyan-950/60 border-b border-cyan-500/40 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ArrowLeftRight className="w-4 h-4 text-cyan-300" />
            <h3 className="text-sm font-bold text-white">
              {inst?.name} — Instant Free Field Swap
            </h3>
          </div>
          <button
            onClick={cancelMode}
            className="p-1 rounded hover:bg-slate-800 text-slate-300 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          <div>
            <div className="text-[11px] font-bold uppercase text-slate-400 mb-1.5">
              1. Select Friendly Hero
            </div>
            <div className="flex gap-2">
              {heroes.map((h) => (
                <button
                  key={h.id}
                  onClick={() => {
                    setHeroId(h.id);
                    setBpIdx(null);
                  }}
                  className={`flex-1 py-2 px-3 rounded-lg border text-xs font-bold cursor-pointer ${
                    activeHero?.id === h.id
                      ? 'bg-cyan-500/20 border-cyan-400 text-white'
                      : 'bg-slate-800 border-slate-700 text-slate-300'
                  }`}
                >
                  {h.name}
                </button>
              ))}
            </div>
          </div>

          {activeHero && (
            <>
              <div>
                <div className="text-[11px] font-bold uppercase text-slate-400 mb-1.5">
                  2. Select Backpack Reserve Card
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {activeHero.backpack.map((bp, idx) => {
                    if (!bp) return null;
                    const def = gearMap[bp.defId];
                    return (
                      <button
                        key={bp.instanceId}
                        onClick={() => setBpIdx(idx)}
                        className={`text-left p-2 rounded-lg border text-xs cursor-pointer ${
                          bpIdx === idx
                            ? 'bg-cyan-500 text-slate-950 border-cyan-300 font-bold'
                            : 'bg-slate-800 text-slate-200 border-slate-700'
                        }`}
                      >
                        <div>{def?.name}</div>
                        <div className="text-[10px] opacity-80">{def?.slotShape}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {bpIdx !== null && activeHero.backpack[bpIdx] && (
                <div>
                  <div className="text-[11px] font-bold uppercase text-slate-400 mb-1.5">
                    3. Click Compatible Equipped Slot to Complete Swap
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {activeHero.slots
                      .filter((s) => {
                        const def = gearMap[activeHero.backpack[bpIdx]!.defId];
                        return s.isGraftWild || def?.slotShape === s.shape;
                      })
                      .map((slot) => (
                        <button
                          key={slot.slotId}
                          onClick={() => executeInstantSwap(activeHero.id, slot.slotId, bpIdx)}
                          className="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
                        >
                          Equip into {slot.label}
                        </button>
                      ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
