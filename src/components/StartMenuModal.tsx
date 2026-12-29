import React from 'react';
import { Hammer, Map as MapIcon, Swords } from 'lucide-react';
import { useGameStore } from '../store/gameStore';

export const StartMenuModal: React.FC = () => {
  const { startMenuOpen, setAppView } = useGameStore();

  if (!startMenuOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/90 backdrop-blur-md p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="start-menu-title"
    >
      <div className="w-full max-w-2xl rounded-2xl bg-slate-900 border border-slate-700/80 shadow-2xl overflow-hidden">
        <div className="px-6 py-5 bg-gradient-to-r from-slate-950 via-slate-900 to-slate-950 border-b border-slate-800 text-center">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-sky-500/10 border border-sky-400/30 text-[11px] font-bold uppercase tracking-widest text-sky-300 mb-2">
            <Swords className="w-3.5 h-3.5" />
            <span>PF2eWar Engine</span>
          </div>
          <h1 id="start-menu-title" className="text-2xl font-extrabold text-white tracking-tight">
            Select Workspace
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Launch a 2D tactical skirmish, build factions and units, or author battlefield maps.
          </p>
        </div>

        <div className="p-6 grid grid-cols-1 sm:grid-cols-3 gap-4">
          <button
            onClick={() => setAppView('SANDBOX')}
            className="group flex flex-col items-center text-center p-5 rounded-xl bg-slate-950/80 hover:bg-sky-950/50 border border-slate-800 hover:border-sky-400/70 transition cursor-pointer"
          >
            <div className="w-12 h-12 rounded-xl bg-sky-500/15 border border-sky-400/40 flex items-center justify-center mb-3 group-hover:scale-105 transition-transform">
              <Swords className="w-6 h-6 text-sky-300" />
            </div>
            <span className="text-base font-bold text-white">Sandbox</span>
            <span className="text-[11px] text-slate-400 mt-1.5 leading-snug">
              Playtest skirmishes on the 2D tabletop with LoS rays, 2d10 math, and card degradation.
            </span>
          </button>

          <button
            onClick={() => setAppView('FACTION_STUDIO')}
            className="group flex flex-col items-center text-center p-5 rounded-xl bg-slate-950/80 hover:bg-amber-950/40 border border-slate-800 hover:border-amber-400/70 transition cursor-pointer"
          >
            <div className="w-12 h-12 rounded-xl bg-amber-500/15 border border-amber-400/40 flex items-center justify-center mb-3 group-hover:scale-105 transition-transform">
              <Hammer className="w-6 h-6 text-amber-300" />
            </div>
            <span className="text-base font-bold text-white">Force Builder</span>
            <span className="text-[11px] text-slate-400 mt-1.5 leading-snug">
              Design Factions, Hero Chassis, Slot &amp; Backpack loadouts, Minions, Gear, and Instants.
            </span>
          </button>

          <button
            onClick={() => setAppView('MAP_MAKER')}
            className="group flex flex-col items-center text-center p-5 rounded-xl bg-slate-950/80 hover:bg-emerald-950/40 border border-slate-800 hover:border-emerald-400/70 transition cursor-pointer"
          >
            <div className="w-12 h-12 rounded-xl bg-emerald-500/15 border border-emerald-400/40 flex items-center justify-center mb-3 group-hover:scale-105 transition-transform">
              <MapIcon className="w-6 h-6 text-emerald-300" />
            </div>
            <span className="text-base font-bold text-white">Map Editor</span>
            <span className="text-[11px] text-slate-400 mt-1.5 leading-snug">
              Draw cover polygons, place objectives, inspect LoS rays, or generate seeded arenas.
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
