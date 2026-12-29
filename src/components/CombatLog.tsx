import React, { useState } from 'react';
import { ChevronLeft, ChevronRight, ScrollText, Users } from 'lucide-react';
import { getFactionMeta, getGearCardMap } from '../data/registry';
import { getDerivedHeroStats, getDerivedMinionStats, isUnitAlive } from '../sim/derivedStats';
import { useGameStore } from '../store/gameStore';

export const CombatLog: React.FC = () => {
  const { gameState, selectedUnitId, selectUnit } = useGameStore();
  const [collapsed, setCollapsed] = useState(false);
  const [tab, setTab] = useState<'ROSTER' | 'LOG'>('ROSTER');

  if (collapsed) {
    return (
      <div className="relative z-20 flex flex-col items-center py-2 px-1 bg-slate-900/95 border-l border-slate-700/80">
        <button
          onClick={() => setCollapsed(false)}
          className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
          title="Expand Roster & Log"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
      </div>
    );
  }

  const [fIdA, fIdB] = gameState.factionIds ?? ['VANGUARD', 'OUTRIDERS'];
  const metaA = getFactionMeta(gameState, fIdA);
  const metaB = getFactionMeta(gameState, fIdB);
  const gearMap = getGearCardMap(gameState);

  const units = Object.values(gameState.units);
  const aUnits = units.filter((u) => u.faction === fIdA);
  const bUnits = units.filter((u) => u.faction === fIdB);

  const renderUnitRow = (u: (typeof units)[number]) => {
    const alive = isUnitAlive(u);
    const isSel = selectedUnitId === u.id;
    const isActive = gameState.activeUnitId === u.id;
    const isSideA = u.faction === fIdA;
    let rightBadge = '';
    if (u.kind === 'HERO') {
      const d = getDerivedHeroStats(u, gameState, gearMap);
      rightBadge = `${u.coreHp}/${u.maxCoreHp} HP · DEF ${d.effectiveDef}`;
    } else {
      const d = getDerivedMinionStats(u, gameState);
      rightBadge = `${d.aliveCount}/${u.maxModels} · ${u.currentSquadHp} HP`;
    }

    return (
      <button
        key={u.id}
        onClick={() => selectUnit(u.id)}
        className={`w-full text-left px-2.5 py-2 rounded-lg border transition cursor-pointer ${
          isSel
            ? isSideA
              ? 'bg-sky-950/70 border-sky-400/80'
              : 'bg-emerald-950/70 border-emerald-400/80'
            : 'bg-slate-800/50 border-slate-700/70 hover:bg-slate-800'
        } ${!alive ? 'opacity-40 line-through' : ''}`}
      >
        <div className="flex items-center justify-between gap-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                !alive
                  ? 'bg-slate-600'
                  : u.hasActivatedThisRound
                  ? 'bg-slate-500'
                  : isActive
                  ? 'bg-amber-400 animate-pulse'
                  : isSideA
                  ? 'bg-sky-400'
                  : 'bg-emerald-400'
              }`}
            />
            <span className="text-xs font-semibold text-slate-100 truncate">{u.name}</span>
          </div>
          <span className="text-[10px] font-mono text-slate-400 shrink-0">
            {u.actionPips}◆
          </span>
        </div>

        <div className="flex items-center justify-between mt-1">
          <span className="text-[10px] text-slate-400">{rightBadge}</span>
          {u.kind === 'HERO' && (
            <div className="flex items-center gap-1">
              {u.slots.map((s) => (
                <span
                  key={s.slotId}
                  className={`w-2 h-2 rounded-xs ${
                    !s.card
                      ? 'bg-slate-700'
                      : s.card.condition === 'INTACT'
                      ? 'bg-emerald-400'
                      : s.card.condition === 'DAMAGED'
                      ? 'bg-amber-400'
                      : 'bg-rose-500'
                  }`}
                  title={`${s.label}: ${s.card?.condition ?? 'Empty'}`}
                />
              ))}
            </div>
          )}
        </div>
      </button>
    );
  };

  return (
    <aside className="relative z-20 w-72 shrink-0 flex flex-col bg-slate-900/95 border-l border-slate-700/80">
      <div className="flex items-center justify-between px-2.5 py-2 border-b border-slate-700/80">
        <div className="flex gap-1">
          <button
            onClick={() => setTab('ROSTER')}
            className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer ${
              tab === 'ROSTER'
                ? 'bg-slate-700 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Roster</span>
          </button>
          <button
            onClick={() => setTab('LOG')}
            className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer ${
              tab === 'LOG'
                ? 'bg-slate-700 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <ScrollText className="w-3.5 h-3.5" />
            <span>Log ({gameState.combatLog.length})</span>
          </button>
        </div>
        <button
          onClick={() => setCollapsed(true)}
          className="p-1 rounded hover:bg-slate-800 text-slate-400 cursor-pointer"
          title="Collapse sidebar"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
        {tab === 'ROSTER' ? (
          <>
            <div className="text-[10px] font-bold uppercase tracking-wider text-sky-400 px-1">
              {metaA.name}
            </div>
            <div className="space-y-1.5">{aUnits.map(renderUnitRow)}</div>

            <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-400 px-1 pt-2">
              {metaB.name}
            </div>
            <div className="space-y-1.5">{bUnits.map(renderUnitRow)}</div>
          </>
        ) : (
          <div className="space-y-1.5">
            {gameState.combatLog.slice(0, 60).map((entry) => (
              <div
                key={entry.id}
                className={`p-2 rounded-lg border text-[11px] leading-snug ${
                  entry.type === 'ROLL'
                    ? 'bg-slate-800/80 border-amber-500/30 text-slate-100'
                    : entry.type === 'DEGRADE'
                    ? 'bg-rose-950/40 border-rose-500/40 text-rose-100'
                    : entry.type === 'SWAP' || entry.type === 'REPAIR'
                    ? 'bg-sky-950/40 border-sky-500/40 text-sky-100'
                    : entry.type === 'INSTANT'
                    ? 'bg-purple-950/40 border-purple-500/40 text-purple-100'
                    : 'bg-slate-800/40 border-slate-700/60 text-slate-300'
                }`}
              >
                <div className="flex items-center justify-between text-[9px] font-mono text-slate-400 mb-0.5">
                  <span>
                    R{entry.round} · {entry.faction}
                  </span>
                  <span>{entry.type}</span>
                </div>
                <div className="font-medium">{entry.message}</div>
                {entry.detail && (
                  <div className="text-[10px] text-slate-400 mt-0.5">{entry.detail}</div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
};
