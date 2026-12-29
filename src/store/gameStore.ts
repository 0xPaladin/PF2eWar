import { create } from 'zustand';
import { getFactionMeta, getInstantCardMap } from '../data/registry';
import {
  activateUnit,
  createInitialGameState,
  DefenseChoiceInput,
  endActivation,
  initiateAttack,
  moveUnit,
  performAim,
  performFieldRepair,
  performFieldSwap,
  performMinionSacrificeRepair,
  playInstantCard,
  resolveBreachTarget,
  resolveDefenseChoice,
  setTurnMode,
  useCorePower,
  useUtilityCard,
} from '../sim/engine';
import { isUnitAlive } from '../sim/derivedStats';
import { CustomMatchConfig, FactionId, GameState, TurnMode, Vec2 } from '../sim/types';

export type AppView = 'SANDBOX' | 'FACTION_STUDIO' | 'MAP_MAKER';

export type UiMode =
  | 'IDLE'
  | 'MOVE'
  | 'ATTACK'
  | 'UTILITY_TARGET'
  | 'SWAP'
  | 'MINION_SACRIFICE'
  | 'INSTANT_TARGET'
  | 'INSTANT_SWAP';

export interface CameraState {
  x: number; // pixel offset of board (0,0)
  y: number;
  zoom: number;
}

export interface DiceOverrideState {
  enabled: boolean;
  d1: number;
  d2: number;
}

export interface ToastNotice {
  id: number;
  text: string;
  kind: 'error' | 'info' | 'success';
}

interface GameStore {
  startMenuOpen: boolean;
  appView: AppView;
  exportModalOpen: boolean;
  lastMatchConfig: CustomMatchConfig | null;
  gameState: GameState;
  uiMode: UiMode;
  selectedUnitId: string | null;
  activeWeaponKey: string | null; // card instanceId or 'MINION_ATTACK'
  overclockArmed: boolean;
  moveUtilityContext: {
    cardInstanceId: string;
    maxRangeIn: number;
    ignoreTerrain: boolean;
  } | null;
  selectedBackpackIndex: number | null;
  pendingInstantId: string | null;
  pendingInstantFaction: FactionId | null;
  diceOverride: DiceOverrideState;
  camera: CameraState;
  toast: ToastNotice | null;

  // Navigation & Custom Match Launching
  setStartMenuOpen: (open: boolean) => void;
  setAppView: (view: AppView) => void;
  setExportModalOpen: (open: boolean) => void;
  launchCustomMatch: (config: CustomMatchConfig) => void;

  // Actions
  setCamera: (updater: CameraState | ((prev: CameraState) => CameraState)) => void;
  resetCamera: (viewportW: number, viewportH: number) => void;
  setDiceOverride: (patch: Partial<DiceOverrideState>) => void;
  clearToast: () => void;
  showToast: (text: string, kind?: ToastNotice['kind']) => void;
  cancelMode: () => void;

  selectUnit: (unitId: string) => void;
  enterMoveMode: () => void;
  enterAttackMode: (weaponKey: string, overclock?: boolean) => void;
  enterUtilityMode: (
    cardInstanceId: string,
    mode: 'MOVE_UTILITY' | 'UNIT_TARGET' | 'SELF_CAST',
    moveMeta?: { maxRangeIn: number; ignoreTerrain: boolean }
  ) => void;
  enterSwapMode: (backpackIndex: number) => void;
  enterMinionSacrificeMode: () => void;
  startInstantPlay: (faction: FactionId, instantId: string) => void;

  executeMoveTo: (dest: Vec2) => void;
  executeAttackOn: (targetId: string) => void;
  executeUtilityOnUnit: (targetId: string) => void;
  executeSwapIntoSlot: (slotId: string) => void;
  executeMinionSacrificeOnSlot: (slotId: string) => void;
  executeRepairSlot: (slotId: string) => void;
  executeInstantOnUnit: (targetId: string) => void;
  executeInstantSwap: (heroId: string, slotId: string, backpackIndex: number) => void;
  executeAim: () => void;
  executeCorePower: () => void;
  submitDefenseChoice: (choice: DefenseChoiceInput) => void;
  submitBreachTarget: (slotOrTokenId: string) => void;

  toggleTurnMode: (mode: TurnMode) => void;
  triggerEndActivation: () => void;
  resetGame: (mode?: TurnMode) => void;
}

let toastSeq = 1;

const initialGame = createInitialGameState({ turnMode: 'STRICT', shuffleDecks: true });

export const useGameStore = create<GameStore>((set, get) => ({
  startMenuOpen: true,
  appView: 'SANDBOX',
  exportModalOpen: false,
  lastMatchConfig: null,
  gameState: initialGame,
  uiMode: 'IDLE',
  selectedUnitId: initialGame.activeUnitId,
  activeWeaponKey: null,
  overclockArmed: false,
  moveUtilityContext: null,
  selectedBackpackIndex: null,
  pendingInstantId: null,
  pendingInstantFaction: null,
  diceOverride: { enabled: false, d1: 6, d2: 6 },
  camera: { x: 40, y: 24, zoom: 1.0 },
  toast: null,

  setStartMenuOpen: (open) => set({ startMenuOpen: open }),
  setAppView: (view) => set({ appView: view, startMenuOpen: false }),
  setExportModalOpen: (open) => set({ exportModalOpen: open }),

  launchCustomMatch: (config) => {
    const turnMode = config.turnMode ?? get().gameState.turnMode;
    const nextState = createInitialGameState({
      ...config,
      turnMode,
      shuffleDecks: config.shuffleDecks ?? true,
    });
    set({
      startMenuOpen: false,
      appView: 'SANDBOX',
      lastMatchConfig: config,
      gameState: nextState,
      uiMode: 'IDLE',
      selectedUnitId: nextState.activeUnitId,
      activeWeaponKey: null,
      overclockArmed: false,
      moveUtilityContext: null,
      selectedBackpackIndex: null,
      pendingInstantId: null,
      pendingInstantFaction: null,
      toast: {
        id: toastSeq++,
        text: `Loaded ${nextState.factions[nextState.factionIds[0]]?.shortName} vs ${nextState.factions[nextState.factionIds[1]]?.shortName} on ${nextState.scenarioName}`,
        kind: 'success',
      },
    });
  },

  setCamera: (updater) =>
    set((s) => ({
      camera: typeof updater === 'function' ? updater(s.camera) : updater,
    })),

  resetCamera: (viewportW, viewportH) => {
    const boardPxW = 36 * 24;
    const boardPxH = 24 * 24;
    const pad = 36;
    const scaleX = (viewportW - pad * 2) / boardPxW;
    const scaleY = (viewportH - pad * 2) / boardPxH;
    const zoom = Math.max(0.55, Math.min(1.6, Math.min(scaleX, scaleY)));
    const x = Math.round((viewportW - boardPxW * zoom) / 2);
    const y = Math.round((viewportH - boardPxH * zoom) / 2);
    set({ camera: { x, y, zoom } });
  },

  setDiceOverride: (patch) =>
    set((s) => ({ diceOverride: { ...s.diceOverride, ...patch } })),

  clearToast: () => set({ toast: null }),

  showToast: (text, kind = 'info') =>
    set({ toast: { id: toastSeq++, text, kind } }),

  cancelMode: () =>
    set({
      uiMode: 'IDLE',
      activeWeaponKey: null,
      overclockArmed: false,
      moveUtilityContext: null,
      selectedBackpackIndex: null,
      pendingInstantId: null,
      pendingInstantFaction: null,
    }),

  selectUnit: (unitId) => {
    const { gameState, showToast } = get();
    const res = activateUnit(gameState, unitId);
    if (res.error) {
      set({
        selectedUnitId: unitId,
        uiMode: 'IDLE',
        activeWeaponKey: null,
        selectedBackpackIndex: null,
        moveUtilityContext: null,
      });
      showToast(res.error, 'info');
      return;
    }
    set({
      gameState: res.state,
      selectedUnitId: unitId,
      uiMode: 'IDLE',
      activeWeaponKey: null,
      overclockArmed: false,
      moveUtilityContext: null,
      selectedBackpackIndex: null,
      pendingInstantId: null,
    });
  },

  enterMoveMode: () => {
    const { gameState, selectedUnitId, showToast } = get();
    if (!selectedUnitId) return;
    const actRes = activateUnit(gameState, selectedUnitId);
    if (actRes.error) {
      showToast(actRes.error, 'error');
      return;
    }
    const unit = actRes.state.units[selectedUnitId];
    if (!unit || unit.actionPips < 1) {
      showToast('Not enough Action Pips (◆) to move.', 'error');
      return;
    }
    set({
      gameState: actRes.state,
      uiMode: 'MOVE',
      moveUtilityContext: null,
      activeWeaponKey: null,
      selectedBackpackIndex: null,
    });
  },

  enterAttackMode: (weaponKey, overclock = false) => {
    const { gameState, selectedUnitId, showToast } = get();
    if (!selectedUnitId) return;
    const actRes = activateUnit(gameState, selectedUnitId);
    if (actRes.error) {
      showToast(actRes.error, 'error');
      return;
    }
    set({
      gameState: actRes.state,
      uiMode: 'ATTACK',
      activeWeaponKey: weaponKey,
      overclockArmed: overclock,
      moveUtilityContext: null,
      selectedBackpackIndex: null,
    });
  },

  enterUtilityMode: (cardInstanceId, mode, moveMeta) => {
    const { gameState, selectedUnitId, showToast } = get();
    if (!selectedUnitId) return;
    const actRes = activateUnit(gameState, selectedUnitId);
    if (actRes.error) {
      showToast(actRes.error, 'error');
      return;
    }
    if (mode === 'SELF_CAST') {
      const res = useUtilityCard(actRes.state, selectedUnitId, cardInstanceId, {});
      if (res.error) {
        showToast(res.error, 'error');
        return;
      }
      set({ gameState: res.state, uiMode: 'IDLE' });
      return;
    }
    if (mode === 'MOVE_UTILITY' && moveMeta) {
      set({
        gameState: actRes.state,
        uiMode: 'MOVE',
        moveUtilityContext: { cardInstanceId, ...moveMeta },
        activeWeaponKey: null,
        selectedBackpackIndex: null,
      });
      return;
    }
    set({
      gameState: actRes.state,
      uiMode: 'UTILITY_TARGET',
      activeWeaponKey: cardInstanceId,
      moveUtilityContext: null,
      selectedBackpackIndex: null,
    });
  },

  enterSwapMode: (backpackIndex) => {
    const { gameState, selectedUnitId, showToast } = get();
    if (!selectedUnitId) return;
    const actRes = activateUnit(gameState, selectedUnitId);
    if (actRes.error) {
      showToast(actRes.error, 'error');
      return;
    }
    set({
      gameState: actRes.state,
      uiMode: 'SWAP',
      selectedBackpackIndex: backpackIndex,
      activeWeaponKey: null,
      moveUtilityContext: null,
    });
  },

  enterMinionSacrificeMode: () => {
    const { gameState, selectedUnitId, showToast } = get();
    if (!selectedUnitId) return;
    const actRes = activateUnit(gameState, selectedUnitId);
    if (actRes.error) {
      showToast(actRes.error, 'error');
      return;
    }
    const hero = actRes.state.units[selectedUnitId];
    if (!hero || hero.kind !== 'HERO' || !getFactionMeta(actRes.state, hero.faction).canRecycleMinion) {
      return;
    }
    const hasDamaged = hero.slots.some((s) => s.card?.condition === 'DAMAGED');
    if (!hasDamaged) {
      showToast('No DAMAGED cards on this Hero to restore.', 'info');
      return;
    }
    set({
      gameState: actRes.state,
      uiMode: 'MINION_SACRIFICE',
      selectedBackpackIndex: null,
      activeWeaponKey: null,
    });
  },

  startInstantPlay: (faction, instantId) => {
    const { gameState, showToast } = get();
    const def = getInstantCardMap(gameState)[instantId];
    if (!def) return;
    if (def.timing === 'REACTION') {
      showToast('Reaction (↺) Instants trigger inside the Defense Modal when attacked.', 'info');
      return;
    }
    if ((gameState.momentum[faction] ?? 0) < def.momentumCost) {
      showToast(`Requires ${def.momentumCost} Momentum (M).`, 'error');
      return;
    }
    if (gameState.turnMode === 'STRICT' && def.timing === 'YOUR_TURN' && gameState.activeFaction !== faction) {
      showToast(`${def.name} can only be played on ${getFactionMeta(gameState, faction).shortName}'s turn.`, 'error');
      return;
    }

    if (def.effectKey === 'QUICK_SWAP' || def.effectKey === 'RAPID_HARNESS_SWAP') {
      set({
        uiMode: 'INSTANT_SWAP',
        pendingInstantId: instantId,
        pendingInstantFaction: faction,
      });
      return;
    }

    const needsUnitTarget = [
      'COVERING_FIRE',
      'SUPPRESSIVE_VOLLEY',
      'FIELD_TRIAGE',
      'TARGET_LOCK',
      'PRECISION_OVERRIDE',
      'SIPHON_MINION',
      'VOLATILE_VENT',
      'SWARM_SURGE',
      'ATTRITION_BURST',
      'ADRENAL_SURGE',
      'KINETIC_PULL',
      'EMERGENCY_MEND',
    ].includes(def.effectKey);

    if (needsUnitTarget) {
      set({
        uiMode: 'INSTANT_TARGET',
        pendingInstantId: instantId,
        pendingInstantFaction: faction,
      });
      showToast(`Select target unit on the board for ${def.name}.`, 'info');
      return;
    }

    const res = playInstantCard(gameState, faction, instantId);
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    set({ gameState: res.state, uiMode: 'IDLE', pendingInstantId: null });
  },

  executeMoveTo: (dest) => {
    const { gameState, selectedUnitId, moveUtilityContext, showToast } = get();
    if (!selectedUnitId) return;

    if (moveUtilityContext) {
      const res = useUtilityCard(gameState, selectedUnitId, moveUtilityContext.cardInstanceId, {
        destination: dest,
      });
      if (res.error) {
        showToast(res.error, 'error');
        return;
      }
      set({ gameState: res.state, uiMode: 'IDLE', moveUtilityContext: null });
      return;
    }

    const res = moveUnit(gameState, selectedUnitId, dest);
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    set({ gameState: res.state, uiMode: 'IDLE' });
  },

  executeAttackOn: (targetId) => {
    const { gameState, selectedUnitId, activeWeaponKey, overclockArmed, diceOverride, showToast } =
      get();
    if (!selectedUnitId || !activeWeaponKey) return;

    const res = initiateAttack(gameState, selectedUnitId, targetId, activeWeaponKey, {
      diceOverride: diceOverride.enabled ? { d1: diceOverride.d1, d2: diceOverride.d2 } : undefined,
      overclock: overclockArmed,
    });
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    set({
      gameState: res.state,
      uiMode: 'IDLE',
      activeWeaponKey: null,
      overclockArmed: false,
    });
  },

  executeUtilityOnUnit: (targetId) => {
    const { gameState, selectedUnitId, activeWeaponKey, showToast } = get();
    if (!selectedUnitId || !activeWeaponKey) return;
    const res = useUtilityCard(gameState, selectedUnitId, activeWeaponKey, {
      targetUnitId: targetId,
    });
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    set({ gameState: res.state, uiMode: 'IDLE', activeWeaponKey: null });
  },

  executeSwapIntoSlot: (slotId) => {
    const { gameState, selectedUnitId, selectedBackpackIndex, showToast } = get();
    if (!selectedUnitId || selectedBackpackIndex === null) return;
    const res = performFieldSwap(gameState, selectedUnitId, slotId, selectedBackpackIndex);
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    set({
      gameState: res.state,
      uiMode: 'IDLE',
      selectedBackpackIndex: null,
    });
    showToast('Field Swap complete — stats updated!', 'success');
  },

  executeMinionSacrificeOnSlot: (slotId) => {
    const { gameState, selectedUnitId, showToast } = get();
    if (!selectedUnitId) return;
    const res = performMinionSacrificeRepair(gameState, selectedUnitId, slotId);
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    set({ gameState: res.state, uiMode: 'IDLE' });
    showToast('Minion Sacrificed: Card restored to INTACT & +2 HP!', 'success');
  },

  executeRepairSlot: (slotId) => {
    const { gameState, selectedUnitId, showToast } = get();
    if (!selectedUnitId) return;
    const actRes = activateUnit(gameState, selectedUnitId);
    if (actRes.error) {
      showToast(actRes.error, 'error');
      return;
    }
    const res = performFieldRepair(actRes.state, selectedUnitId, slotId);
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    set({ gameState: res.state, uiMode: 'IDLE' });
    showToast('Field Repair complete!', 'success');
  },

  executeInstantOnUnit: (targetId) => {
    const { gameState, pendingInstantId, pendingInstantFaction, showToast } = get();
    if (!pendingInstantId || !pendingInstantFaction) return;
    const res = playInstantCard(gameState, pendingInstantFaction, pendingInstantId, {
      targetUnitId: targetId,
    });
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    set({
      gameState: res.state,
      uiMode: 'IDLE',
      pendingInstantId: null,
      pendingInstantFaction: null,
    });
  },

  executeInstantSwap: (heroId, slotId, backpackIndex) => {
    const { gameState, pendingInstantId, pendingInstantFaction, showToast } = get();
    if (!pendingInstantId || !pendingInstantFaction) return;
    const res = playInstantCard(gameState, pendingInstantFaction, pendingInstantId, {
      targetUnitId: heroId,
      slotId,
      backpackIndex,
    });
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    set({
      gameState: res.state,
      uiMode: 'IDLE',
      pendingInstantId: null,
      pendingInstantFaction: null,
    });
  },

  executeAim: () => {
    const { gameState, selectedUnitId, showToast } = get();
    if (!selectedUnitId) return;
    const actRes = activateUnit(gameState, selectedUnitId);
    if (actRes.error) {
      showToast(actRes.error, 'error');
      return;
    }
    const res = performAim(actRes.state, selectedUnitId);
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    set({ gameState: res.state, uiMode: 'IDLE' });
  },

  executeCorePower: () => {
    const { gameState, selectedUnitId, showToast } = get();
    if (!selectedUnitId) return;
    const actRes = activateUnit(gameState, selectedUnitId);
    if (actRes.error) {
      showToast(actRes.error, 'error');
      return;
    }
    const res = useCorePower(actRes.state, selectedUnitId);
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    set({ gameState: res.state, uiMode: 'IDLE' });
  },

  submitDefenseChoice: (choice) => {
    const { gameState, showToast } = get();
    const res = resolveDefenseChoice(gameState, choice);
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    set({ gameState: res.state });
  },

  submitBreachTarget: (slotOrTokenId) => {
    const { gameState, showToast } = get();
    const res = resolveBreachTarget(gameState, slotOrTokenId);
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    set({ gameState: res.state });
  },

  toggleTurnMode: (mode) => {
    const { gameState } = get();
    set({ gameState: setTurnMode(gameState, mode), uiMode: 'IDLE' });
  },

  triggerEndActivation: () => {
    const { gameState } = get();
    const next = endActivation(gameState);
    const nextSel =
      next.activeUnitId && next.units[next.activeUnitId] && isUnitAlive(next.units[next.activeUnitId])
        ? next.activeUnitId
        : Object.values(next.units).find((u) => isUnitAlive(u))?.id ?? null;
    set({
      gameState: next,
      selectedUnitId: nextSel,
      uiMode: 'IDLE',
      activeWeaponKey: null,
      selectedBackpackIndex: null,
      moveUtilityContext: null,
    });
  },

  resetGame: (mode) => {
    const { gameState, lastMatchConfig } = get();
    const nextMode = mode ?? gameState.turnMode;
    const nextState = createInitialGameState({
      ...(lastMatchConfig ?? {}),
      turnMode: nextMode,
      shuffleDecks: true,
    });
    set({
      gameState: nextState,
      uiMode: 'IDLE',
      selectedUnitId: nextState.activeUnitId,
      activeWeaponKey: null,
      overclockArmed: false,
      moveUtilityContext: null,
      selectedBackpackIndex: null,
      pendingInstantId: null,
      pendingInstantFaction: null,
    });
  },
}));
