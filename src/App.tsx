import React, { useEffect } from 'react';
import { Trophy } from 'lucide-react';
import { BattlefieldCanvas } from './components/BattlefieldCanvas';
import { BreachModal } from './components/BreachModal';
import { FactionStudioView } from './components/builder/FactionStudioView';
import { CardTray } from './components/CardTray';
import { CombatLog } from './components/CombatLog';
import { DefenseModal } from './components/DefenseModal';
import { ExportImportModal } from './components/export/ExportImportModal';
import { InstantSwapModal } from './components/InstantSwapModal';
import { MapMakerView } from './components/map/MapMakerView';
import { StartMenuModal } from './components/StartMenuModal';
import { TopBar } from './components/TopBar';
import { getFactionMeta } from './data/registry';
import { useGameStore } from './store/gameStore';

export const App: React.FC = () => {
  const { appView, gameState, toast, clearToast, cancelMode, resetGame } = useGameStore();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        cancelMode();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cancelMode]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(clearToast, 3200);
    return () => clearTimeout(t);
  }, [toast, clearToast]);

  const [fIdA, fIdB] = gameState.factionIds ?? ['VANGUARD', 'OUTRIDERS'];
  const metaA = getFactionMeta(gameState, fIdA);
  const metaB = getFactionMeta(gameState, fIdB);

  return (
    <div className="h-screen w-screen flex flex-col bg-slate-950 text-slate-100 overflow-hidden">
      <TopBar />

      {appView === 'SANDBOX' && (
        <>
          <div className="flex-1 min-h-0 flex relative">
            <BattlefieldCanvas />
            <CombatLog />
          </div>
          <CardTray />
          <DefenseModal />
          <BreachModal />
          <InstantSwapModal />
        </>
      )}

      {appView === 'FACTION_STUDIO' && <FactionStudioView />}

      {appView === 'MAP_MAKER' && <MapMakerView />}

      {/* Start Menu & Export / Import Modals */}
      <StartMenuModal />
      <ExportImportModal />

      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed top-14 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-lg border shadow-xl text-xs font-semibold transition-all ${
            toast.kind === 'error'
              ? 'bg-rose-950/95 border-rose-500 text-rose-100'
              : toast.kind === 'success'
              ? 'bg-emerald-950/95 border-emerald-500 text-emerald-100'
              : 'bg-slate-900/95 border-sky-500 text-sky-100'
          }`}
        >
          {toast.text}
        </div>
      )}

      {/* Victory Overlay */}
      {appView === 'SANDBOX' && gameState.winner && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-amber-400/70 p-6 text-center shadow-2xl space-y-4">
            <Trophy className="w-12 h-12 text-amber-400 mx-auto" />
            <div>
              <div className="text-xs font-bold uppercase tracking-widest text-amber-300">
                Skirmish Complete
              </div>
              <h2 className="text-2xl font-extrabold text-white mt-1">
                {getFactionMeta(gameState, gameState.winner).name} Wins!
              </h2>
              <p className="text-sm text-slate-300 mt-1">
                Final Score: {metaA.shortName} {gameState.vp[fIdA] ?? 0} VP —{' '}
                {metaB.shortName} {gameState.vp[fIdB] ?? 0} VP (Round {gameState.round})
              </p>
            </div>
            <div className="flex gap-3 pt-2">
              <button
                onClick={() => resetGame('STRICT')}
                className="flex-1 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-sm cursor-pointer"
              >
                Play Again (Strict)
              </button>
              <button
                onClick={() => resetGame('SANDBOX')}
                className="flex-1 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-bold text-sm cursor-pointer"
              >
                New Sandbox
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;
