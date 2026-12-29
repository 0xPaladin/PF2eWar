import React, { useState } from 'react';
import {
  Dices,
  Flame,
  Hammer,
  Map as MapIcon,
  Package,
  Play,
  RotateCcw,
  Settings2,
  Shield,
  SkipForward,
  Sliders,
  Sparkles,
  Swords,
} from 'lucide-react';
import { getFactionMeta } from '../data/registry';
import { VP_TO_WIN } from '../sim/types';
import { useContentStore } from '../store/contentStore';
import { useGameStore } from '../store/gameStore';

export const TopBar: React.FC = () => {
  const {
    appView,
    setAppView,
    setStartMenuOpen,
    setExportModalOpen,
    launchCustomMatch,
    gameState,
    diceOverride,
    setDiceOverride,
    toggleTurnMode,
    triggerEndActivation,
    resetGame,
  } = useGameStore();

  const {
    factions,
    scenarios,
    matchFactionAId,
    matchFactionBId,
    matchScenarioId,
    setMatchSetup,
  } = useContentStore();

  const [diceMenuOpen, setDiceMenuOpen] = useState(false);
  const [matchMenuOpen, setMatchMenuOpen] = useState(false);

  const [fIdA, fIdB] = gameState.factionIds ?? ['VANGUARD', 'OUTRIDERS'];
  const metaA = getFactionMeta(gameState, fIdA);
  const metaB = getFactionMeta(gameState, fIdB);
  const isTurnA = gameState.activeFaction === fIdA;

  const handleLaunchMatch = () => {
    const packA = factions.find((f) => f.meta.id === matchFactionAId) ?? factions[0];
    const packB = factions.find((f) => f.meta.id === matchFactionBId) ?? factions[1] ?? factions[0];
    const scenario = scenarios.find((s) => s.id === matchScenarioId) ?? scenarios[0];
    launchCustomMatch({ factionA: packA, factionB: packB, scenario });
    setMatchMenuOpen(false);
  };

  return (
    <header className="relative z-30 flex items-center justify-between gap-2 px-3 py-2 bg-slate-900/95 border-b border-slate-700/80 backdrop-blur-md">
      {/* Left: Brand & Suite Navigation */}
      <div className="flex items-center gap-3">
        <button
          onClick={() => setStartMenuOpen(true)}
          className="flex items-center gap-2 text-left rounded-lg px-1.5 py-0.5 hover:bg-slate-800/80 transition cursor-pointer"
          title="Open Start Menu"
        >
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-sky-500/30 to-emerald-500/30 border border-slate-600 flex items-center justify-center">
            <Swords className="w-4 h-4 text-sky-300" />
          </div>
          <div className="hidden sm:block">
            <div className="text-xs font-bold tracking-wider uppercase text-slate-200 leading-none">
              PF2eWar Engine
            </div>
            <div className="text-[10px] text-slate-400 truncate max-w-[140px]">
              {gameState.scenarioName}
            </div>
          </div>
        </button>

        {/* Navigation Switcher */}
        <div className="flex items-center gap-1 bg-slate-950/80 p-1 rounded-lg border border-slate-800 text-[11px]">
          <button
            onClick={() => setAppView('SANDBOX')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-semibold transition cursor-pointer ${
              appView === 'SANDBOX'
                ? 'bg-sky-600 text-white shadow'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Swords className="w-3.5 h-3.5" />
            <span>Sandbox</span>
          </button>
          <button
            onClick={() => setAppView('FACTION_STUDIO')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-semibold transition cursor-pointer ${
              appView === 'FACTION_STUDIO'
                ? 'bg-amber-600 text-white shadow'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Hammer className="w-3.5 h-3.5" />
            <span>Force Builder</span>
          </button>
          <button
            onClick={() => setAppView('MAP_MAKER')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-semibold transition cursor-pointer ${
              appView === 'MAP_MAKER'
                ? 'bg-emerald-600 text-white shadow'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <MapIcon className="w-3.5 h-3.5" />
            <span>Map Editor</span>
          </button>
          <button
            onClick={() => setExportModalOpen(true)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-semibold text-slate-300 hover:text-white hover:bg-slate-800 transition cursor-pointer"
          >
            <Package className="w-3.5 h-3.5 text-cyan-400" />
            <span>Export / Import</span>
          </button>
        </div>
      </div>

      {/* Center: Sandbox Match HUD (only shown in SANDBOX view) */}
      {appView === 'SANDBOX' && (
        <div className="flex items-center gap-2">
          {/* Faction A Panel */}
          <div
            className={`flex items-center gap-2.5 px-2.5 py-1 rounded-lg border transition-colors ${
              isTurnA
                ? 'bg-sky-950/60 border-sky-400/70 shadow-[0_0_12px_rgba(56,189,248,0.2)]'
                : 'bg-slate-800/60 border-slate-700'
            }`}
          >
            <div className="flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5" style={{ color: metaA.colorHex ?? '#38bdf8' }} />
              <span className="text-xs font-bold uppercase" style={{ color: metaA.colorHex ?? '#7dd3fc' }}>
                {metaA.shortName}
              </span>
            </div>
            <div className="text-xs font-mono text-slate-200">
              VP <span className="font-bold text-white">{gameState.vp[fIdA] ?? 0}</span>/{VP_TO_WIN}
            </div>
            <div className="flex items-center gap-1 text-xs font-mono text-amber-300">
              <Flame className="w-3.5 h-3.5" />
              <span>{gameState.momentum[fIdA] ?? 0} M</span>
            </div>
          </div>

          <div className="px-2.5 py-1 rounded-full bg-slate-800 border border-slate-600 text-xs font-semibold text-slate-200">
            R<span className="text-white font-bold">{gameState.round}</span>
          </div>

          <div
            className={`hidden xl:block px-2.5 py-1 rounded-full border text-[11px] font-bold tracking-wide uppercase ${
              isTurnA
                ? 'bg-sky-500/20 border-sky-400/60 text-sky-200'
                : 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
            }`}
          >
            {gameState.turnMode === 'SANDBOX'
              ? 'SANDBOX: ANY UNIT'
              : `${getFactionMeta(gameState, gameState.activeFaction).shortName} TURN`}
          </div>

          {/* Faction B Panel */}
          <div
            className={`flex items-center gap-2.5 px-2.5 py-1 rounded-lg border transition-colors ${
              !isTurnA
                ? 'bg-emerald-950/60 border-emerald-400/70 shadow-[0_0_12px_rgba(52,211,153,0.2)]'
                : 'bg-slate-800/60 border-slate-700'
            }`}
          >
            <div className="flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" style={{ color: metaB.colorHex ?? '#34d399' }} />
              <span className="text-xs font-bold uppercase" style={{ color: metaB.colorHex ?? '#6ee7b7' }}>
                {metaB.shortName}
              </span>
            </div>
            <div className="text-xs font-mono text-slate-200">
              VP <span className="font-bold text-white">{gameState.vp[fIdB] ?? 0}</span>/{VP_TO_WIN}
            </div>
            <div className="flex items-center gap-1 text-xs font-mono text-lime-300">
              <Flame className="w-3.5 h-3.5" />
              <span>{gameState.momentum[fIdB] ?? 0} M</span>
            </div>
          </div>
        </div>
      )}

      {/* Right: Match Setup, Mode Toggle, 2d10 Tester, End Activation, Reset */}
      {appView === 'SANDBOX' ? (
        <div className="flex items-center gap-1.5">
          {/* Custom Match Launcher Popover */}
          <div className="relative">
            <button
              onClick={() => setMatchMenuOpen((o) => !o)}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-medium text-slate-200 cursor-pointer"
              title="Choose Factions & Map for Sandbox Match"
            >
              <Settings2 className="w-3.5 h-3.5 text-sky-300" />
              <span className="hidden md:inline">Match Setup</span>
            </button>

            {matchMenuOpen && (
              <div className="absolute right-0 mt-2 w-72 rounded-xl bg-slate-900 border border-slate-600 shadow-2xl p-3 z-50 space-y-2.5 text-xs">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                  Launch Custom Skirmish
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">West Side (Faction A)</label>
                  <select
                    value={matchFactionAId}
                    onChange={(e) => setMatchSetup({ factionAId: e.target.value })}
                    className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-white"
                  >
                    {factions.map((f) => (
                      <option key={f.meta.id} value={f.meta.id}>{f.meta.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">East Side (Faction B)</label>
                  <select
                    value={matchFactionBId}
                    onChange={(e) => setMatchSetup({ factionBId: e.target.value })}
                    className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-white"
                  >
                    {factions.map((f) => (
                      <option key={f.meta.id} value={f.meta.id}>{f.meta.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">Battlefield Map</label>
                  <select
                    value={matchScenarioId}
                    onChange={(e) => setMatchSetup({ scenarioId: e.target.value })}
                    className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-white"
                  >
                    {scenarios.map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                </div>
                <button
                  onClick={handleLaunchMatch}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" /> Launch Match
                </button>
              </div>
            )}
          </div>

          {/* Strict vs Sandbox */}
          <div className="flex rounded-lg bg-slate-800 p-0.5 border border-slate-700 text-[11px]">
            <button
              onClick={() => toggleTurnMode('STRICT')}
              className={`px-2 py-1 rounded-md font-medium transition cursor-pointer ${
                gameState.turnMode === 'STRICT'
                  ? 'bg-sky-600 text-white shadow'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
              title="Strict alternating activations & pip budgets"
            >
              Strict
            </button>
            <button
              onClick={() => toggleTurnMode('SANDBOX')}
              className={`px-2 py-1 rounded-md font-medium transition cursor-pointer ${
                gameState.turnMode === 'SANDBOX'
                  ? 'bg-amber-600 text-white shadow'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
              title="Move, roll, sacrifice & swap any unit freely"
            >
              Sandbox
            </button>
          </div>

          {/* 2d10 Dice Override Popover Trigger */}
          <div className="relative">
            <button
              onClick={() => setDiceMenuOpen((o) => !o)}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition cursor-pointer ${
                diceOverride.enabled
                  ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                  : 'bg-slate-800 border-slate-600 text-slate-200 hover:bg-slate-700'
              }`}
              title="Configure 2d10 roll randomness or force exact dice for testing"
            >
              <Dices className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">
                {diceOverride.enabled
                  ? `2d10: ${diceOverride.d1}+${diceOverride.d2}`
                  : '2d10'}
              </span>
              <Sliders className="w-3 h-3 opacity-70" />
            </button>

            {diceMenuOpen && (
              <div className="absolute right-0 mt-2 w-72 rounded-xl bg-slate-900 border border-slate-600 shadow-2xl p-3 z-50">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
                    2d10 Roll Tester
                  </span>
                  <label className="flex items-center gap-1.5 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={diceOverride.enabled}
                      onChange={(e) => setDiceOverride({ enabled: e.target.checked })}
                      className="rounded border-slate-500 accent-amber-500"
                    />
                    <span className="text-slate-200">Manual Override</span>
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-2 mb-2.5">
                  <div className="bg-slate-800/80 rounded-lg p-2 border border-slate-700">
                    <div className="text-[10px] text-slate-400 mb-1">Die 1 (1–10)</div>
                    <input
                      type="range"
                      min={1}
                      max={10}
                      value={diceOverride.d1}
                      onChange={(e) =>
                        setDiceOverride({ enabled: true, d1: Number(e.target.value) })
                      }
                      className="w-full accent-amber-400"
                    />
                    <div className="text-center font-mono text-sm font-bold text-amber-300">
                      {diceOverride.d1}
                    </div>
                  </div>
                  <div className="bg-slate-800/80 rounded-lg p-2 border border-slate-700">
                    <div className="text-[10px] text-slate-400 mb-1">Die 2 (1–10)</div>
                    <input
                      type="range"
                      min={1}
                      max={10}
                      value={diceOverride.d2}
                      onChange={(e) =>
                        setDiceOverride({ enabled: true, d2: Number(e.target.value) })
                      }
                      className="w-full accent-amber-400"
                    />
                    <div className="text-center font-mono text-sm font-bold text-amber-300">
                      {diceOverride.d2}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-1.5 mb-2">
                  <button
                    onClick={() => setDiceOverride({ enabled: true, d1: 2, d2: 2 })}
                    className="flex-1 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-[11px] text-rose-300 cursor-pointer"
                  >
                    Miss (2+2)
                  </button>
                  <button
                    onClick={() => setDiceOverride({ enabled: true, d1: 6, d2: 6 })}
                    className="flex-1 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-[11px] text-sky-300 cursor-pointer"
                  >
                    Solid (6+6)
                  </button>
                  <button
                    onClick={() => setDiceOverride({ enabled: true, d1: 10, d2: 10 })}
                    className="flex-1 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-[11px] text-amber-300 cursor-pointer"
                  >
                    Nat 20
                  </button>
                </div>

                <button
                  onClick={() => {
                    setDiceOverride({ enabled: false });
                    setDiceMenuOpen(false);
                  }}
                  className="w-full py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-xs text-slate-300 border border-slate-700 cursor-pointer"
                >
                  Use Fair Random 2d10
                </button>
              </div>
            )}
          </div>

          <button
            onClick={triggerEndActivation}
            disabled={Boolean(gameState.pendingDefense || gameState.pendingBreach || gameState.winner)}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-xs font-semibold transition cursor-pointer"
          >
            <SkipForward className="w-3.5 h-3.5" />
            <span>End Turn</span>
          </button>

          <button
            onClick={() => resetGame()}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-300 transition cursor-pointer"
            title="Reset Skirmish"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>
      ) : (
        <div className="text-xs text-slate-400 pr-2 hidden md:block">
          {appView === 'FACTION_STUDIO'
            ? 'Build Factions, Heroes, Minions, Gear & Instants'
            : 'Draw Terrain, Generate Maps & Test Line-of-Sight'}
        </div>
      )}
    </header>
  );
};
