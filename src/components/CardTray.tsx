import React from 'react';
import {
  ArrowLeftRight,
  Backpack,
  Crosshair,
  Footprints,
  HeartPulse,
  Recycle,
  Shield,
  Sparkles,
  Swords,
  Wrench,
  Zap,
} from 'lucide-react';
import { getFactionMeta, getGearCardMap, getInstantCardMap } from '../data/registry';
import { getDerivedHeroStats, getDerivedMinionStats, isUnitAlive } from '../sim/derivedStats';
import { GearCardDef, SlotShape } from '../sim/types';
import { useGameStore } from '../store/gameStore';

function SlotShapeBadge({ shape }: { shape: SlotShape }) {
  if (shape === 'Offense') {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase text-rose-300">
        <Swords className="w-3 h-3" /> Offense
      </span>
    );
  }
  if (shape === 'Defense') {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase text-sky-300">
        <Shield className="w-3 h-3" /> Defense
      </span>
    );
  }
  if (shape === 'Mobility') {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase text-amber-300">
        <Zap className="w-3 h-3" /> Mobility
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase text-purple-300">
      <Sparkles className="w-3 h-3" /> Core
    </span>
  );
}

export const CardTray: React.FC = () => {
  const {
    gameState,
    uiMode,
    selectedUnitId,
    selectedBackpackIndex,
    enterMoveMode,
    enterAttackMode,
    enterUtilityMode,
    enterSwapMode,
    enterMinionSacrificeMode,
    executeSwapIntoSlot,
    executeMinionSacrificeOnSlot,
    executeRepairSlot,
    executeAim,
    executeCorePower,
    startInstantPlay,
    cancelMode,
  } = useGameStore();

  const unit = selectedUnitId ? gameState.units[selectedUnitId] : null;
  const gearMap = getGearCardMap(gameState);
  const instantMap = getInstantCardMap(gameState);

  if (!unit) {
    return (
      <div className="h-56 bg-slate-900/95 border-t border-slate-700/80 flex items-center justify-center text-sm text-slate-400">
        Click any unit on the battlefield or Roster to inspect cards and take actions.
      </div>
    );
  }

  const alive = isUnitAlive(unit);
  const isSideA = unit.faction === (gameState.factionIds?.[0] ?? 'VANGUARD');
  const factionMeta = getFactionMeta(gameState, unit.faction);
  const handFaction = unit.faction;
  const handIds = gameState.decks[handFaction]?.hand ?? [];
  const handMomentum = gameState.momentum[handFaction] ?? 0;

  const handleUtilityTrigger = (instanceId: string, def: GearCardDef) => {
    if (
      def.specialTag === 'SURGE_MOVE' ||
      def.specialTag === 'JUMP_MOVE' ||
      def.specialTag === 'TUNNEL_MOVE'
    ) {
      enterUtilityMode(instanceId, 'MOVE_UTILITY', {
        maxRangeIn: def.rangeIn,
        ignoreTerrain: def.specialTag !== 'SURGE_MOVE',
      });
    } else if (def.specialTag === 'SMOKE_COVER' || def.specialTag === 'SELF_RESTORE_BURST') {
      enterUtilityMode(instanceId, 'SELF_CAST');
    } else {
      enterUtilityMode(instanceId, 'UNIT_TARGET');
    }
  };

  const selectedBpDef =
    unit.kind === 'HERO' && selectedBackpackIndex !== null && unit.backpack[selectedBackpackIndex]
      ? gearMap[unit.backpack[selectedBackpackIndex]!.defId]
      : null;

  const isSwapFree =
    unit.kind === 'HERO' && factionMeta.freeFirstSwap && unit.swapsUsedThisActivation === 0;
  const repairPipLabel =
    factionMeta.fieldRepairPipCost === 1 ? '1◆' : `${factionMeta.fieldRepairPipCost}◆◆`;

  return (
    <section className="relative z-20 h-60 shrink-0 bg-slate-900/95 border-t border-slate-700/80 backdrop-blur-md flex divide-x divide-slate-800 overflow-hidden">
      {/* 1. Unit Chassis / Datasheet Summary */}
      <div className="w-64 shrink-0 p-3 flex flex-col justify-between bg-slate-900">
        <div>
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                {unit.kind === 'HERO'
                  ? `${factionMeta.shortName} · ${unit.role}`
                  : `${factionMeta.shortName} Minion Squad`}
              </div>
              <h2 className="text-sm font-bold text-white leading-tight">{unit.name}</h2>
              {unit.kind === 'HERO' && (
                <div className="text-[11px] text-slate-400">{unit.chassisName}</div>
              )}
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {Array.from({ length: unit.maxActionPips }).map((_, idx) => (
                <span
                  key={idx}
                  className={`text-xs ${
                    idx < unit.actionPips ? 'text-amber-400' : 'text-slate-700'
                  }`}
                  title="Action Pip (◆)"
                >
                  ◆
                </span>
              ))}
              <span
                className={`ml-1 text-xs font-bold ${
                  unit.reactionAvailable ? 'text-cyan-400' : 'text-slate-700'
                }`}
                title="Reaction (↺)"
              >
                ↺
              </span>
            </div>
          </div>

          {unit.kind === 'HERO' ? (
            (() => {
              const d = getDerivedHeroStats(unit, gameState, gearMap);
              const hpPct = Math.max(0, (unit.coreHp / unit.maxCoreHp) * 100);
              return (
                <div className="mt-2 space-y-1.5">
                  <div>
                    <div className="flex justify-between text-[11px] font-mono mb-0.5">
                      <span className="text-slate-400">CORE HP</span>
                      <span className="font-bold text-white">
                        {unit.coreHp}/{unit.maxCoreHp}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-800 overflow-hidden border border-slate-700">
                      <div
                        className={`h-full transition-all ${
                          isSideA ? 'bg-sky-500' : 'bg-emerald-500'
                        }`}
                        style={{ width: `${hpPct}%` }}
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-1 text-center">
                    <div className="bg-slate-800/80 rounded px-1.5 py-1 border border-slate-700/70">
                      <div className="text-[9px] text-slate-400">DEF</div>
                      <div className="text-xs font-bold font-mono text-white">
                        {d.effectiveDef}
                        {d.armorDefBonus > 0 && (
                          <span className="text-[9px] text-emerald-400 ml-0.5">
                            (+{d.armorDefBonus})
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="bg-slate-800/80 rounded px-1.5 py-1 border border-slate-700/70">
                      <div className="text-[9px] text-slate-400">SPEED</div>
                      <div className="text-xs font-bold font-mono text-white">
                        {d.effectiveSpeedIn}&quot;
                      </div>
                    </div>
                    <div className="bg-slate-800/80 rounded px-1.5 py-1 border border-slate-700/70">
                      <div className="text-[9px] text-slate-400">ACC</div>
                      <div className="text-xs font-bold font-mono text-white">
                        +{d.effectiveAcc}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })()
          ) : (
            (() => {
              const d = getDerivedMinionStats(unit, gameState);
              return (
                <div className="mt-2 space-y-1.5">
                  <div className="flex justify-between text-[11px] font-mono">
                    <span className="text-slate-400">SQUAD POOL</span>
                    <span className="font-bold text-white">
                      {unit.currentSquadHp}/{unit.maxModels * unit.hpPerModel} ({d.aliveCount}/
                      {unit.maxModels})
                    </span>
                  </div>
                  <div className="flex gap-1">
                    {Array.from({ length: unit.maxModels }).map((_, i) => {
                      const segHp = Math.max(
                        0,
                        Math.min(unit.hpPerModel, unit.currentSquadHp - i * unit.hpPerModel)
                      );
                      return (
                        <div
                          key={i}
                          className="flex-1 h-2.5 bg-slate-800 rounded-xs overflow-hidden border border-slate-700"
                        >
                          <div
                            className={`h-full ${isSideA ? 'bg-sky-500' : 'bg-emerald-500'}`}
                            style={{ width: `${(segHp / unit.hpPerModel) * 100}%` }}
                          />
                        </div>
                      );
                    })}
                  </div>
                  <div className="grid grid-cols-3 gap-1 text-center">
                    <div className="bg-slate-800/80 rounded px-1.5 py-1 border border-slate-700/70">
                      <div className="text-[9px] text-slate-400">DEF</div>
                      <div className="text-xs font-bold font-mono text-white">
                        {d.effectiveDef}
                      </div>
                    </div>
                    <div className="bg-slate-800/80 rounded px-1.5 py-1 border border-slate-700/70">
                      <div className="text-[9px] text-slate-400">SPEED</div>
                      <div className="text-xs font-bold font-mono text-white">
                        {d.effectiveSpeedIn}&quot;
                      </div>
                    </div>
                    <div className="bg-slate-800/80 rounded px-1.5 py-1 border border-slate-700/70">
                      <div className="text-[9px] text-slate-400">VOLLEY</div>
                      <div className="text-xs font-bold font-mono text-amber-300">
                        +{d.effectiveAcc} / {d.effectiveDmg}d
                      </div>
                    </div>
                  </div>
                </div>
              );
            })()
          )}
        </div>

        {/* Action Buttons */}
        <div className="grid grid-cols-2 gap-1.5 pt-2">
          <button
            onClick={() => (uiMode === 'MOVE' ? cancelMode() : enterMoveMode())}
            disabled={!alive || unit.actionPips < 1}
            className={`flex items-center justify-center gap-1 py-1.5 rounded-md text-xs font-semibold border transition cursor-pointer disabled:opacity-40 ${
              uiMode === 'MOVE'
                ? 'bg-sky-500 text-slate-950 border-sky-300'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-100 border-slate-600'
            }`}
          >
            <Footprints className="w-3.5 h-3.5" />
            <span>Move ◆</span>
          </button>

          <button
            onClick={executeAim}
            disabled={!alive || unit.actionPips < 1}
            className="flex items-center justify-center gap-1 py-1.5 rounded-md text-xs font-semibold bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-100 border border-slate-600 transition cursor-pointer"
            title="Gain +2 Accuracy on next attack this activation"
          >
            <Crosshair className="w-3.5 h-3.5 text-amber-300" />
            <span>Aim +2 ◆</span>
          </button>

          {unit.kind === 'HERO' ? (
            <>
              <button
                onClick={executeCorePower}
                disabled={!alive || unit.corePowerUsed || unit.actionPips < 1}
                className="col-span-1 flex items-center justify-center gap-1 py-1 rounded-md text-[11px] font-semibold bg-purple-950/60 hover:bg-purple-900/80 disabled:opacity-40 text-purple-200 border border-purple-500/50 transition cursor-pointer"
                title={unit.corePowerDesc}
              >
                <Sparkles className="w-3 h-3" />
                <span>{unit.corePowerUsed ? 'Core Used' : 'Core Ult ◆'}</span>
              </button>

              {factionMeta.canRecycleMinion ? (
                <button
                  onClick={() =>
                    uiMode === 'MINION_SACRIFICE' ? cancelMode() : enterMinionSacrificeMode()
                  }
                  disabled={!alive || unit.actionPips < 1 || unit.minionSacrificeUsedThisActivation}
                  className={`col-span-1 flex items-center justify-center gap-1 py-1 rounded-md text-[11px] font-semibold border transition cursor-pointer disabled:opacity-40 ${
                    uiMode === 'MINION_SACRIFICE'
                      ? 'bg-emerald-500 text-slate-950 border-emerald-300'
                      : 'bg-emerald-950/60 hover:bg-emerald-900/70 text-emerald-200 border-emerald-500/50'
                  }`}
                  title="Consume 1 tethered Minion model to restore a DAMAGED card & heal +2 HP"
                >
                  <Recycle className="w-3 h-3" />
                  <span>Sacrifice ◆</span>
                </button>
              ) : (
                <div
                  className="col-span-1 flex items-center justify-center px-1.5 py-1 rounded-md bg-sky-950/40 border border-sky-700/40 text-[10px] text-sky-300 text-center leading-tight"
                  title={unit.passiveDesc}
                >
                  {isSwapFree ? '1st Swap FREE' : `Repair: ${repairPipLabel}`}
                </div>
              )}
            </>
          ) : (
            <button
              onClick={() => enterAttackMode('MINION_ATTACK')}
              disabled={!alive || unit.actionPips < 1 || unit.hasAttackedThisActivation}
              className={`col-span-2 flex items-center justify-center gap-1.5 py-1.5 rounded-md text-xs font-bold border transition cursor-pointer disabled:opacity-40 ${
                uiMode === 'ATTACK'
                  ? 'bg-rose-500 text-white border-rose-300'
                  : 'bg-rose-950/70 hover:bg-rose-900/80 text-rose-200 border-rose-500/60'
              }`}
            >
              <Swords className="w-3.5 h-3.5" />
              <span>Combined Volley ({unit.weaponName}) ◆</span>
            </button>
          )}
        </div>
      </div>

      {/* 2. Equipped Cards */}
      <div className="flex-1 min-w-0 p-3 overflow-x-auto">
        {unit.kind === 'HERO' ? (
          <div className="h-full flex flex-col">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Equipped Slots (Active &amp; Vulnerable) ·{' '}
                <span className="text-slate-300">{unit.passiveName}:</span>{' '}
                <span className="font-normal text-slate-400">{unit.passiveDesc}</span>
              </span>
            </div>

            <div className="grid grid-cols-4 gap-2 flex-1 min-h-0">
              {unit.slots.map((slot) => {
                const card = slot.card;
                const def = card ? gearMap[card.defId] : null;
                const cond = card?.condition ?? 'SHATTERED';
                const canAcceptSwap =
                  uiMode === 'SWAP' &&
                  selectedBpDef &&
                  (slot.isGraftWild || selectedBpDef.slotShape === slot.shape);
                const canRecycle =
                  uiMode === 'MINION_SACRIFICE' && card?.condition === 'DAMAGED';

                const borderCls = canAcceptSwap
                  ? 'border-cyan-400 ring-2 ring-cyan-400/50 bg-cyan-950/40'
                  : canRecycle
                  ? 'border-emerald-400 ring-2 ring-emerald-400/50 bg-emerald-950/40'
                  : !card
                  ? 'border-slate-700 bg-slate-800/30'
                  : cond === 'INTACT'
                  ? 'border-emerald-500/60 bg-slate-800/80'
                  : cond === 'DAMAGED'
                  ? 'border-amber-500/80 bg-amber-950/25'
                  : 'border-rose-600/80 bg-rose-950/30 opacity-75';

                return (
                  <div
                    key={slot.slotId}
                    onClick={() => {
                      if (canAcceptSwap) executeSwapIntoSlot(slot.slotId);
                      else if (canRecycle) executeMinionSacrificeOnSlot(slot.slotId);
                    }}
                    className={`rounded-lg border p-2 flex flex-col justify-between transition ${borderCls} ${
                      canAcceptSwap || canRecycle ? 'cursor-pointer' : ''
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-1 mb-1">
                        <SlotShapeBadge shape={slot.shape} />
                        {card && (
                          <span
                            className={`text-[9px] font-bold px-1.5 py-0.5 rounded uppercase ${
                              cond === 'INTACT'
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : cond === 'DAMAGED'
                                ? 'bg-amber-500/25 text-amber-300'
                                : 'bg-rose-500/25 text-rose-300'
                            }`}
                          >
                            {cond}
                          </span>
                        )}
                      </div>

                      <div className="text-xs font-bold text-white leading-tight truncate">
                        {def?.name ?? 'Empty Slot'}
                      </div>
                      <div className="text-[10px] text-slate-300 mt-1 line-clamp-3 leading-snug">
                        {def?.description}
                      </div>
                    </div>

                    <div className="pt-1.5 flex items-center gap-1">
                      {canAcceptSwap ? (
                        <div className="w-full text-center py-1 rounded bg-cyan-500 text-slate-950 text-[10px] font-bold">
                          Swap Here ({isSwapFree ? 'FREE' : '1◆'})
                        </div>
                      ) : canRecycle ? (
                        <div className="w-full text-center py-1 rounded bg-emerald-500 text-slate-950 text-[10px] font-bold">
                          Consume Minion -&gt; INTACT
                        </div>
                      ) : card && def && cond === 'INTACT' ? (
                        <>
                          {(def.kind === 'ATTACK' || def.kind === 'HYBRID') && (
                            <button
                              onClick={() => enterAttackMode(card.instanceId, false)}
                              disabled={
                                !alive ||
                                card.onCooldown ||
                                card.isExpended ||
                                unit.actionPips < def.pipCost
                              }
                              className="flex-1 py-1 rounded bg-rose-600/80 hover:bg-rose-500 disabled:opacity-40 text-white text-[10px] font-bold cursor-pointer"
                            >
                              {card.onCooldown
                                ? 'Cooldown'
                                : card.isExpended
                                ? 'Expended'
                                : `Attack (${def.pipCost}◆)`}
                            </button>
                          )}
                          {(def.kind === 'UTILITY' || def.kind === 'HYBRID') && (
                            <button
                              onClick={() => handleUtilityTrigger(card.instanceId, def)}
                              disabled={
                                !alive ||
                                card.onCooldown ||
                                card.isExpended ||
                                unit.actionPips < def.pipCost
                              }
                              className="flex-1 py-1 rounded bg-sky-600/80 hover:bg-sky-500 disabled:opacity-40 text-white text-[10px] font-bold cursor-pointer"
                            >
                              {card.onCooldown
                                ? 'Cooldown'
                                : card.isExpended
                                ? 'Expended'
                                : `Use (${def.pipCost}◆)`}
                            </button>
                          )}
                          {Boolean(def.overclockBonusDmg) && (
                            <button
                              onClick={() => enterAttackMode(card.instanceId, true)}
                              disabled={!alive || unit.actionPips < def.pipCost}
                              className="px-1.5 py-1 rounded bg-amber-600/80 hover:bg-amber-500 disabled:opacity-40 text-white text-[10px] font-bold cursor-pointer"
                              title={
                                def.overclockDesc ??
                                `Overclock: Degrade card to DAMAGED for +${def.overclockBonusDmg} DMG`
                              }
                            >
                              OC
                            </button>
                          )}
                          {def.kind === 'PASSIVE_DEFENSE' && (
                            <span className="text-[10px] text-sky-300 font-medium">
                              Passive Active (+{def.defBonus} DEF
                              {def.speedBonus > 0 ? `, +${def.speedBonus}"` : ''})
                            </span>
                          )}
                        </>
                      ) : card && cond === 'DAMAGED' ? (
                        <button
                          onClick={() => executeRepairSlot(slot.slotId)}
                          disabled={!alive || unit.actionPips < factionMeta.fieldRepairPipCost}
                          className="w-full flex items-center justify-center gap-1 py-1 rounded bg-amber-600/80 hover:bg-amber-500 disabled:opacity-40 text-white text-[10px] font-bold cursor-pointer"
                        >
                          <Wrench className="w-3 h-3" />
                          <span>Repair ({repairPipLabel})</span>
                        </button>
                      ) : (
                        <span className="text-[10px] text-rose-400 font-semibold">
                          SHATTERED — Swap from Backpack
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="h-full flex flex-col justify-between bg-slate-800/40 rounded-xl border border-slate-700/70 p-3">
            <div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
                  Minion Support Team Datasheet (Non-Degradable)
                </span>
                <span className="text-xs text-slate-400">
                  Bonded Hero: <strong className="text-white">{gameState.units[unit.bondedHeroId]?.name}</strong>
                </span>
              </div>
              <p className="text-xs text-slate-300 mt-2 leading-relaxed">
                <strong>Single Combined Activation:</strong> Surviving models move together (◆) and fire one combined volley (◆) adding{' '}
                <span className="text-amber-300 font-semibold">+1 Accuracy</span> and{' '}
                <span className="text-amber-300 font-semibold">+{unit.dmgPerModel} DMG</span> per survivor.
                {unit.forcedMove && ` Weapon applies ${unit.forcedMove.type} ${unit.forcedMove.distanceIn}".`}
              </p>
              <p className="text-xs text-sky-300 mt-1.5">
                <strong>Hero Tether (4&quot;):</strong>{' '}
                {getDerivedMinionStats(unit, gameState).tetherAuraText ??
                  'Move within 4" of bonded Hero to intercept Solid Hits (Bodyguard) & receive Role Aura.'}
              </p>
            </div>
            <div className="text-[11px] text-slate-400">
              Crossing each {unit.hpPerModel} HP threshold immediately removes 1 physical model token from the 2D battlefield.
            </div>
          </div>
        )}
      </div>

      {/* 3. Protected Backpack Slots */}
      {unit.kind === 'HERO' && (
        <div className="w-64 shrink-0 p-3 flex flex-col bg-slate-900/90">
          <div className="flex items-center justify-between mb-1.5">
            <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-cyan-300">
              <Backpack className="w-3.5 h-3.5" /> Backpack ({unit.backpackCapacity} Slots)
            </span>
            <span className="text-[9px] text-slate-400">SAFE RESERVE</span>
          </div>

          <div className="space-y-1.5 overflow-y-auto flex-1 pr-0.5">
            {unit.backpack.map((bpCard, idx) => {
              const def = bpCard ? gearMap[bpCard.defId] : null;
              const isSelected = uiMode === 'SWAP' && selectedBackpackIndex === idx;

              if (!bpCard || !def) {
                return (
                  <div
                    key={idx}
                    className="px-2 py-2 rounded-md border border-dashed border-slate-700 text-[10px] text-slate-500 text-center"
                  >
                    Empty Backpack Slot
                  </div>
                );
              }

              return (
                <button
                  key={bpCard.instanceId}
                  onClick={() => (isSelected ? cancelMode() : enterSwapMode(idx))}
                  disabled={!alive}
                  className={`w-full text-left px-2 py-1.5 rounded-md border transition cursor-pointer disabled:opacity-40 ${
                    isSelected
                      ? 'bg-cyan-950/70 border-cyan-400 ring-1 ring-cyan-400'
                      : 'bg-slate-800/70 hover:bg-slate-800 border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[11px] font-bold text-white truncate">{def.name}</span>
                    <span className="inline-flex items-center gap-0.5 text-[9px] font-semibold text-cyan-300 shrink-0">
                      <ArrowLeftRight className="w-2.5 h-2.5" />
                      {bpCard.condition === 'DAMAGED' ? 'DMG' : def.slotShape}
                    </span>
                  </div>
                  <div className="text-[10px] text-slate-400 truncate">{def.description}</div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* 4. Tactical Instant Hand */}
      <div className="w-64 shrink-0 p-3 flex flex-col bg-slate-900">
        <div className="flex items-center justify-between mb-1.5">
          <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-amber-300">
            <HeartPulse className="w-3.5 h-3.5" /> {factionMeta.shortName} Instants
          </span>
          <span className="text-[10px] font-mono text-amber-300 font-bold">
            {handMomentum} M
          </span>
        </div>

        <div className="space-y-1.5 overflow-y-auto flex-1 pr-0.5">
          {handIds.map((instId) => {
            const inst = instantMap[instId];
            if (!inst) return null;
            const affordable = handMomentum >= inst.momentumCost;
            const isReaction = inst.timing === 'REACTION';
            return (
              <button
                key={inst.id}
                onClick={() => startInstantPlay(handFaction, inst.id)}
                disabled={isReaction || !affordable}
                className={`w-full text-left px-2 py-1.5 rounded-md border transition ${
                  isReaction
                    ? 'bg-slate-800/40 border-slate-700/60 opacity-80 cursor-default'
                    : affordable
                    ? 'bg-amber-950/30 hover:bg-amber-950/60 border-amber-500/50 cursor-pointer'
                    : 'bg-slate-800/40 border-slate-700/60 opacity-50 cursor-not-allowed'
                }`}
                title={inst.description}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] font-bold text-slate-100 truncate">
                    {inst.name}
                  </span>
                  <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 shrink-0">
                    {inst.momentumCost}M · {isReaction ? '↺' : 'ACT'}
                  </span>
                </div>
                <div className="text-[10px] text-slate-400 line-clamp-2 leading-tight mt-0.5">
                  {inst.description}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
};
