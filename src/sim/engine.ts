import {
  createDefaultRoster,
  DEFAULT_OUTRIDERS_PACK,
  DEFAULT_VANGUARD_PACK,
  FACTION_META,
  GEAR_CARD_MAP,
  getFactionMeta,
  getGearCardMap,
  getInstantCardMap,
  INSTANT_CARD_MAP,
} from '../data/registry';
import { DEFAULT_SCENARIO } from '../data/scenario';
import {
  applyMinionDamage,
  classifyRoll,
  computeAttackPreview,
  getClosestAliveTokenTo,
  getHeroDegradeBurstParams,
  roll2d10,
} from './combat';
import {
  getDerivedHeroStats,
  getDerivedMinionStats,
  getHeroById,
  getMinionById,
  isMinionTethered,
  isUnitAlive,
} from './derivedStats';
import {
  computeForcedMovement,
  computeSquadMovePositions,
  edgeToEdgeDistance,
  getBaseRadiusIn,
  getUnitCenterPositions,
  getUnitPrimaryPos,
  isValidPosition,
  unitDistanceIn,
  vecDist,
} from './geometry';
import {
  AttackRollSummary,
  CardSpecialTag,
  COLLISION_DAMAGE,
  CombatLogEntry,
  CustomMatchConfig,
  FactionId,
  FactionMeta,
  FactionPack,
  GameState,
  GearCardDef,
  GearCardInstance,
  HeroSlot,
  HeroUnit,
  InstantCardDef,
  MinionSquadUnit,
  TurnMode,
  Unit,
  Vec2,
  VfxEvent,
  VP_TO_WIN,
} from './types';

let logCounter = 1;
let vfxCounter = 1;

function nextLogId(): string {
  return `log_${logCounter++}`;
}

function nextVfxId(): string {
  return `vfx_${vfxCounter++}`;
}

function makeLog(
  round: number,
  faction: FactionId | 'SYSTEM',
  type: CombatLogEntry['type'],
  message: string,
  detail?: string
): CombatLogEntry {
  return { id: nextLogId(), round, faction, type, message, detail };
}

function makeVfx(
  kind: VfxEvent['kind'],
  to: Vec2,
  color: string,
  extra?: Partial<VfxEvent>
): VfxEvent {
  return {
    id: nextVfxId(),
    kind,
    to,
    color,
    createdAt: Date.now(),
    ...extra,
  };
}

function shuffleIds(ids: string[]): string[] {
  const arr = [...ids];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function drawHandToSize(
  deck: { drawPile: string[]; hand: string[]; discardPile: string[] },
  targetSize = 4
): { drawPile: string[]; hand: string[]; discardPile: string[] } {
  let drawPile = [...deck.drawPile];
  const hand = [...deck.hand];
  let discardPile = [...deck.discardPile];

  while (hand.length < targetSize) {
    if (drawPile.length === 0) {
      if (discardPile.length === 0) break;
      drawPile = shuffleIds(discardPile);
      discardPile = [];
    }
    const top = drawPile.shift();
    if (top) hand.push(top);
  }
  return { drawPile, hand, discardPile };
}

function cloneAndOrientPack(
  rawPack: FactionPack,
  side: 'WEST' | 'EAST',
  boardWidthIn: number,
  forcedFactionId?: string,
  idSuffix = ''
): FactionPack {
  const pack = structuredClone(rawPack);
  const fId = forcedFactionId ?? pack.meta.id;
  pack.meta.id = fId;
  if (idSuffix) {
    pack.meta.shortName = `${pack.meta.shortName} (B)`;
    pack.meta.name = `${pack.meta.name} (East)`;
  }

  const mapUnitId = (id: string) => (idSuffix ? `${id}${idSuffix}` : id);
  const mapCardId = (id: string) => (idSuffix ? `${id}${idSuffix}` : id);

  pack.gearCards = pack.gearCards.map((c) => ({
    ...c,
    id: mapCardId(c.id),
    faction: fId,
  }));
  pack.instantCards = pack.instantCards.map((c) => ({
    ...c,
    id: mapCardId(c.id),
    faction: fId,
    heroSourceId: mapUnitId(c.heroSourceId),
  }));

  const midX = boardWidthIn / 2;

  pack.heroes = pack.heroes.map((h) => {
    const needsMirror =
      (side === 'WEST' && h.pos.x > midX) || (side === 'EAST' && h.pos.x < midX);
    const pos = needsMirror ? { x: Number((boardWidthIn - h.pos.x).toFixed(2)), y: h.pos.y } : { ...h.pos };
    return {
      ...h,
      id: mapUnitId(h.id),
      faction: fId,
      pos,
      bondedMinionId: h.bondedMinionId ? mapUnitId(h.bondedMinionId) : null,
      slots: h.slots.map((s) => ({
        ...s,
        slotId: mapUnitId(s.slotId),
        card: s.card
          ? { ...s.card, instanceId: mapUnitId(s.card.instanceId), defId: mapCardId(s.card.defId) }
          : null,
      })),
      backpack: h.backpack.map((b) =>
        b ? { ...b, instanceId: mapUnitId(b.instanceId), defId: mapCardId(b.defId) } : null
      ),
    };
  });

  pack.minions = pack.minions.map((m) => {
    const alive = m.models.filter((t) => t.alive);
    const avgX = alive.length > 0 ? alive.reduce((a, t) => a + t.pos.x, 0) / alive.length : 0;
    const needsMirror =
      (side === 'WEST' && avgX > midX) || (side === 'EAST' && avgX < midX);
    return {
      ...m,
      id: mapUnitId(m.id),
      faction: fId,
      bondedHeroId: mapUnitId(m.bondedHeroId),
      models: m.models.map((t) => ({
        ...t,
        tokenId: mapUnitId(t.tokenId),
        pos: needsMirror
          ? { x: Number((boardWidthIn - t.pos.x).toFixed(2)), y: t.pos.y }
          : { ...t.pos },
      })),
    };
  });

  return pack;
}

function findNearestSpawnPosition(
  state: GameState,
  start: Vec2,
  size: 1 | 2 | 3,
  ignoreUnitId: string,
  extraCheck?: (candidate: Vec2) => boolean
): Vec2 | null {
  const isOpen = (candidate: Vec2): boolean => {
    if (candidate.x < 0 || candidate.y < 0) return false;
    if (!isValidPosition(candidate, size, ignoreUnitId, state).valid) return false;
    return !extraCheck || extraCheck(candidate);
  };

  if (isOpen(start)) return null;

  for (let radius = 0.25; radius <= 16; radius += 0.25) {
    const samples = Math.max(8, Math.ceil((2 * Math.PI * radius) / 0.35));
    for (let i = 0; i < samples; i++) {
      const angle = (i / samples) * Math.PI * 2;
      const candidate = {
        x: Number((start.x + Math.cos(angle) * radius).toFixed(2)),
        y: Number((start.y + Math.sin(angle) * radius).toFixed(2)),
      };
      if (isOpen(candidate)) return candidate;
    }
  }
  return null;
}

/**
 * If a custom/dungeon scenario places walls over the default roster spawn
 * points, nudge affected heroes/tokens to the nearest valid open position.
 */
function relocateBlockedSpawns(state: GameState): void {
  for (const unit of Object.values(state.units)) {
    if (unit.kind === 'HERO') {
      const relocated = findNearestSpawnPosition(state, unit.pos, unit.size, unit.id);
      if (relocated) unit.pos = relocated;
    } else {
      const squad = unit;
      for (const model of squad.models) {
        if (!model.alive) continue;
        const checkSiblings = (candidate: Vec2): boolean => {
          const minGap = getBaseRadiusIn(squad.size) * 2 - 0.02;
          return squad.models.every(
            (other) =>
              !other.alive ||
              other.tokenId === model.tokenId ||
              vecDist(candidate, other.pos) >= minGap
          );
        };
        const currentValid =
          isValidPosition(model.pos, squad.size, squad.id, state).valid &&
          checkSiblings(model.pos);
        if (currentValid) continue;
        const relocated = findNearestSpawnPosition(
          state,
          model.pos,
          squad.size,
          squad.id,
          checkSiblings
        );
        if (relocated) model.pos = relocated;
      }
    }
  }
}

export function createInitialGameState(options?: CustomMatchConfig): GameState {
  const scenario = structuredClone(options?.scenario ?? DEFAULT_SCENARIO);
  const rawPackA = options?.factionA ?? DEFAULT_VANGUARD_PACK;
  const rawPackB = options?.factionB ?? DEFAULT_OUTRIDERS_PACK;

  const isMirror = rawPackA.meta.id === rawPackB.meta.id;
  const packA = cloneAndOrientPack(rawPackA, 'WEST', scenario.widthIn);
  const packB = cloneAndOrientPack(
    rawPackB,
    'EAST',
    scenario.widthIn,
    isMirror ? `${rawPackB.meta.id}_B` : rawPackB.meta.id,
    isMirror ? '_b' : ''
  );

  const fIdA = packA.meta.id;
  const fIdB = packB.meta.id;

  const units: Record<string, Unit> = {};
  if (!options?.factionA && !options?.factionB) {
    // Use default roster ordering cleanly
    Object.assign(units, createDefaultRoster());
  } else {
    for (const h of packA.heroes) units[h.id] = h;
    for (const m of packA.minions) units[m.id] = m;
    for (const h of packB.heroes) units[h.id] = h;
    for (const m of packB.minions) units[m.id] = m;
  }

  const factions: Record<FactionId, FactionMeta> = {
    [fIdA]: packA.meta,
    [fIdB]: packB.meta,
  };

  const gearCardMap: Record<string, GearCardDef> = { ...GEAR_CARD_MAP };
  for (const c of packA.gearCards) gearCardMap[c.id] = c;
  for (const c of packB.gearCards) gearCardMap[c.id] = c;
  for (const c of options?.extraGearCards ?? []) gearCardMap[c.id] = c;

  const instantCardMap: Record<string, InstantCardDef> = { ...INSTANT_CARD_MAP };
  for (const c of packA.instantCards) instantCardMap[c.id] = c;
  for (const c of packB.instantCards) instantCardMap[c.id] = c;

  const aInstantIds = packA.instantCards.map((c) => c.id);
  const bInstantIds = packB.instantCards.map((c) => c.id);

  const shouldShuffle = options?.shuffleDecks ?? true;
  const pileA = shouldShuffle ? shuffleIds(aInstantIds) : aInstantIds;
  const pileB = shouldShuffle ? shuffleIds(bInstantIds) : bInstantIds;

  const deckA = drawHandToSize({ drawPile: pileA, hand: [], discardPile: [] }, 4);
  const deckB = drawHandToSize({ drawPile: pileB, hand: [], discardPile: [] }, 4);

  const firstActive =
    Object.values(units).find((u) => u.faction === fIdA && u.kind === 'HERO')?.id ??
    Object.values(units).find((u) => u.faction === fIdA)?.id ??
    Object.values(units)[0]?.id ??
    null;

  const state: GameState = {
    round: 1,
    factionIds: [fIdA, fIdB],
    factions,
    gearCardMap,
    instantCardMap,
    scenarioId: scenario.id,
    scenarioName: scenario.name,
    activeFaction: fIdA,
    turnMode: options?.turnMode ?? 'STRICT',
    activeUnitId: firstActive,
    units,
    terrain: scenario.terrain.map((t) => ({ ...t, points: t.points.map((p) => ({ ...p })) })),
    objectives: scenario.objectives.map((o) => ({ ...o, pos: { ...o.pos }, controlledBy: null })),
    momentum: { [fIdA]: 1, [fIdB]: 1 },
    vp: { [fIdA]: 0, [fIdB]: 0 },
    decks: {
      [fIdA]: deckA,
      [fIdB]: deckB,
    },
    pendingDefense: null,
    pendingBreach: null,
    combatLog: [
      makeLog(
        1,
        'SYSTEM',
        'INFO',
        `Skirmish Initialized: ${packA.meta.name} vs. ${packB.meta.name} at ${scenario.name}.`,
        `Round 1 begins. ${packA.meta.shortName} activates first. Hold Objectives or eliminate enemy Heroes to win (${VP_TO_WIN} VP).`
      ),
    ],
    winner: null,
    vfxQueue: [],
  };

  relocateBlockedSpawns(state);
  return updateObjectiveControl(state);
}

export function cloneState(state: GameState): GameState {
  return structuredClone(state);
}

export function updateObjectiveControl(state: GameState): GameState {
  const next = cloneState(state);
  const [fA, fB] = next.factionIds ?? (['VANGUARD', 'OUTRIDERS'] as [FactionId, FactionId]);
  for (const obj of next.objectives) {
    let aPresent = false;
    let bPresent = false;
    for (const unit of Object.values(next.units)) {
      if (!isUnitAlive(unit)) continue;
      for (const pt of getUnitCenterPositions(unit)) {
        if (vecDist(pt.pos, obj.pos) <= obj.radiusIn + getBaseRadiusIn(pt.size)) {
          if (unit.faction === fA) aPresent = true;
          else if (unit.faction === fB) bPresent = true;
        }
      }
    }
    if (aPresent && !bPresent) obj.controlledBy = fA;
    else if (bPresent && !aPresent) obj.controlledBy = fB;
    else obj.controlledBy = null;
  }
  return next;
}

export function checkWinner(state: GameState): GameState {
  if (state.winner) return state;
  const [fA, fB] = state.factionIds ?? (['VANGUARD', 'OUTRIDERS'] as [FactionId, FactionId]);
  const aHeroesAlive = Object.values(state.units).some(
    (u) => u.kind === 'HERO' && u.faction === fA && u.coreHp > 0
  );
  const bHeroesAlive = Object.values(state.units).some(
    (u) => u.kind === 'HERO' && u.faction === fB && u.coreHp > 0
  );

  const vpA = state.vp[fA] ?? 0;
  const vpB = state.vp[fB] ?? 0;

  let winner: FactionId | null = null;
  if (!bHeroesAlive) winner = fA;
  else if (!aHeroesAlive) winner = fB;
  else if (vpA >= VP_TO_WIN && vpA > vpB) winner = fA;
  else if (vpB >= VP_TO_WIN && vpB > vpA) winner = fB;
  else if (vpA >= VP_TO_WIN) winner = fA;
  else if (vpB >= VP_TO_WIN) winner = fB;

  if (!winner) return state;
  const next = cloneState(state);
  next.winner = winner;
  next.combatLog.unshift(
    makeLog(
      next.round,
      winner,
      'INFO',
      `${getFactionMeta(next, winner).name} claims Victory!`
    )
  );
  return next;
}

export function setTurnMode(state: GameState, mode: TurnMode): GameState {
  const next = cloneState(state);
  next.turnMode = mode;
  next.combatLog.unshift(
    makeLog(
      next.round,
      'SYSTEM',
      'INFO',
      `Mode switched to ${mode === 'SANDBOX' ? 'Sandbox (Free Testing)' : 'Strict Alternating Activations'}.`
    )
  );
  return next;
}

export function activateUnit(
  state: GameState,
  unitId: string
): { state: GameState; error?: string } {
  if (state.pendingDefense || state.pendingBreach) {
    return { state, error: 'Resolve the pending combat prompt first.' };
  }
  const unit = state.units[unitId];
  if (!unit || !isUnitAlive(unit)) {
    return { state, error: 'Unit is eliminated or invalid.' };
  }

  if (state.turnMode === 'STRICT') {
    if (unit.faction !== state.activeFaction) {
      return {
        state,
        error: `It is ${getFactionMeta(state, state.activeFaction).shortName}'s turn to activate.`,
      };
    }
    if (unit.hasActivatedThisRound) {
      return { state, error: `${unit.name} has already activated this round.` };
    }
    const current = state.activeUnitId ? state.units[state.activeUnitId] : null;
    if (
      current &&
      current.id !== unitId &&
      current.faction === state.activeFaction &&
      !current.hasActivatedThisRound &&
      current.actionPips < current.maxActionPips
    ) {
      return {
        state,
        error: `Finish or End Activation for ${current.name} before switching units.`,
      };
    }
  }

  const next = cloneState(state);
  next.activeUnitId = unitId;
  const target = next.units[unitId];
  if (next.turnMode === 'SANDBOX') {
    next.activeFaction = target.faction;
    if (target.actionPips <= 0) {
      target.actionPips = target.maxActionPips;
      target.reactionAvailable = true;
      if (target.kind === 'HERO') {
        target.swapsUsedThisActivation = 0;
        target.minionSacrificeUsedThisActivation = false;
        for (const s of target.slots) {
          if (s.card) s.card.onCooldown = false;
        }
      } else {
        target.hasAttackedThisActivation = false;
      }
    }
  }
  return { state: next };
}

export function moveUnit(
  state: GameState,
  unitId: string,
  destination: Vec2,
  options?: { ignoreTerrain?: boolean; freeCost?: boolean; maxRangeOverride?: number }
): { state: GameState; error?: string } {
  if (state.pendingDefense || state.pendingBreach) {
    return { state, error: 'Resolve pending combat prompt first.' };
  }
  const unit = state.units[unitId];
  if (!unit || !isUnitAlive(unit)) {
    return { state, error: 'Unit not available.' };
  }

  const pipCost = options?.freeCost ? 0 : 1;
  if (unit.actionPips < pipCost) {
    return { state, error: 'Not enough Action Pips (◆).' };
  }
  if (state.turnMode === 'STRICT' && unit.faction !== state.activeFaction) {
    return { state, error: `Not ${getFactionMeta(state, unit.faction).shortName}'s turn.` };
  }
  if (state.turnMode === 'STRICT' && unit.hasActivatedThisRound) {
    return { state, error: `${unit.name} already activated this round.` };
  }

  const next = cloneState(state);
  const nextUnit = next.units[unitId];
  const cardMap = getGearCardMap(next);

  if (nextUnit.kind === 'HERO') {
    const derived = getDerivedHeroStats(nextUnit, next, cardMap);
    const maxDist = options?.maxRangeOverride ?? derived.effectiveSpeedIn;
    const dist = vecDist(nextUnit.pos, destination);
    if (dist > maxDist + 0.05) {
      return {
        state,
        error: `Destination ${dist.toFixed(1)}" exceeds ${maxDist}" range.`,
      };
    }
    const validCheck = isValidPosition(
      destination,
      nextUnit.size,
      nextUnit.id,
      next,
      Boolean(options?.ignoreTerrain)
    );
    if (!validCheck.valid) {
      return { state, error: validCheck.reason ?? 'Invalid destination.' };
    }
    const prevPos = { ...nextUnit.pos };
    nextUnit.pos = { ...destination };
    nextUnit.actionPips = Math.max(0, nextUnit.actionPips - pipCost);
    next.activeUnitId = unitId;
    next.combatLog.unshift(
      makeLog(
        next.round,
        nextUnit.faction,
        'MOVE',
        `${nextUnit.name} moved ${dist.toFixed(1)}"`,
        `From (${prevPos.x.toFixed(1)}, ${prevPos.y.toFixed(1)}) to (${destination.x.toFixed(1)}, ${destination.y.toFixed(1)})`
      )
    );
  } else {
    const derived = getDerivedMinionStats(nextUnit, next);
    const maxDist = options?.maxRangeOverride ?? derived.effectiveSpeedIn;
    const centroid = getUnitPrimaryPos(nextUnit);
    const dist = vecDist(centroid, destination);
    if (dist > maxDist + 0.05) {
      return {
        state,
        error: `Destination ${dist.toFixed(1)}" exceeds ${maxDist}" squad speed.`,
      };
    }
    const placement = computeSquadMovePositions(nextUnit, destination, next);
    if (!placement.valid) {
      return { state, error: placement.reason ?? 'Invalid squad destination.' };
    }
    for (const model of nextUnit.models) {
      if (model.alive && placement.positions[model.tokenId]) {
        model.pos = placement.positions[model.tokenId];
      }
    }
    nextUnit.actionPips = Math.max(0, nextUnit.actionPips - pipCost);
    next.activeUnitId = unitId;
    next.combatLog.unshift(
      makeLog(
        next.round,
        nextUnit.faction,
        'MOVE',
        `${nextUnit.name} (${derived.aliveCount} models) moved ${dist.toFixed(1)}"`
      )
    );
  }

  return { state: updateObjectiveControl(next) };
}

export function performAim(
  state: GameState,
  unitId: string
): { state: GameState; error?: string } {
  if (state.pendingDefense || state.pendingBreach) {
    return { state, error: 'Resolve pending combat prompt first.' };
  }
  const unit = state.units[unitId];
  if (!unit || !isUnitAlive(unit)) return { state, error: 'Unit not alive.' };
  if (unit.actionPips < 1) return { state, error: 'Requires 1 Action Pip (◆).' };
  if (state.turnMode === 'STRICT' && unit.faction !== state.activeFaction) {
    return { state, error: 'Not active faction.' };
  }

  const next = cloneState(state);
  const u = next.units[unitId];
  u.actionPips -= 1;
  u.aimBonus = Math.min(4, u.aimBonus + 2);
  next.activeUnitId = unitId;
  next.combatLog.unshift(
    makeLog(
      next.round,
      u.faction,
      'INFO',
      `${u.name} takes Aim (+2 Accuracy on next attack, total Aim +${u.aimBonus}).`
    )
  );
  return { state: next };
}

function applyDamageToUnitDirect(
  state: GameState,
  targetId: string,
  dmg: number,
  sourcePos: Vec2,
  reasonLabel: string
): void {
  const target = state.units[targetId];
  if (!target || !isUnitAlive(target) || dmg <= 0) return;

  if (target.kind === 'HERO') {
    target.coreHp = Math.max(0, target.coreHp - dmg);
    state.vfxQueue.push(
      makeVfx('IMPACT', target.pos, '#f97316', { label: `-${dmg} HP (${reasonLabel})` })
    );
    state.combatLog.unshift(
      makeLog(
        state.round,
        target.faction,
        'DAMAGE',
        `${target.name} takes ${dmg} DMG (${reasonLabel}) -> ${target.coreHp}/${target.maxCoreHp} HP`
      )
    );
  } else {
    const res = applyMinionDamage(target, dmg, sourcePos);
    state.units[target.id] = res.updatedSquad;
    for (const pos of res.removedPositions) {
      state.vfxQueue.push(makeVfx('IMPACT', pos, '#ef4444', { label: 'Model Down' }));
    }
    state.combatLog.unshift(
      makeLog(
        state.round,
        target.faction,
        'DAMAGE',
        `${target.name} takes ${dmg} DMG (${reasonLabel}) — ${res.modelsLost} model(s) lost (${res.updatedSquad.currentSquadHp} HP left)`
      )
    );
    if (res.wasWiped) {
      state.momentum[target.faction] = (state.momentum[target.faction] ?? 0) + 1;
      state.combatLog.unshift(
        makeLog(
          state.round,
          target.faction,
          'INFO',
          `${target.name} wiped out! ${getFactionMeta(state, target.faction).shortName} gains +1 Momentum.`
        )
      );
    }
    handleAttritionOnMinionLoss(state, target, res.modelsLost);
  }
}

function handleAttritionOnMinionLoss(
  state: GameState,
  squad: MinionSquadUnit,
  modelsLost: number
): void {
  if (modelsLost <= 0) return;
  for (const unit of Object.values(state.units)) {
    if (unit.kind !== 'HERO' || unit.faction !== squad.faction || !isUnitAlive(unit)) continue;
    if (!unit.minionLossAccBonus) continue;
    const dist = unitDistanceIn(unit, squad);
    if (dist <= 4.01 || squad.bondedHeroId === unit.id) {
      const prev = unit.statuses.attritionAccStacks;
      unit.statuses.attritionAccStacks = Math.min(3, prev + modelsLost);
      if (unit.statuses.attritionAccStacks > prev) {
        state.combatLog.unshift(
          makeLog(
            state.round,
            unit.faction,
            'INFO',
            `${unit.name} gains ${unit.passiveName} (+${unit.statuses.attritionAccStacks} Acc).`
          )
        );
      }
    }
  }
}

function applyDegradationToSlot(
  state: GameState,
  hero: HeroUnit,
  slotId: string,
  reasonLabel: string
): void {
  const slot = hero.slots.find((s) => s.slotId === slotId);
  if (!slot || !slot.card || slot.card.condition === 'SHATTERED') return;

  const cardMap = getGearCardMap(state);
  const def = cardMap[slot.card.defId];
  const prevCond = slot.card.condition;
  slot.card.condition = prevCond === 'INTACT' ? 'DAMAGED' : 'SHATTERED';

  state.momentum[hero.faction] = (state.momentum[hero.faction] ?? 0) + 1;
  state.vfxQueue.push(
    makeVfx('SHATTER', hero.pos, slot.card.condition === 'SHATTERED' ? '#ef4444' : '#f59e0b', {
      label: `${def?.name ?? 'Card'} -> ${slot.card.condition}`,
    })
  );

  state.combatLog.unshift(
    makeLog(
      state.round,
      hero.faction,
      'DEGRADE',
      `${hero.name}'s ${def?.name ?? slot.label} degraded: ${prevCond} -> ${slot.card.condition} (${reasonLabel})`,
      `${getFactionMeta(state, hero.faction).shortName} gains +1 Momentum.`
    )
  );

  const burst = getHeroDegradeBurstParams(
    hero,
    slot.card.defId,
    state.factions ?? FACTION_META,
    cardMap
  );
  if (burst) {
    triggerAreaBurstFromHero(state, hero, burst.radiusIn, burst.dmg, burst.label);
  }
}

export function triggerAreaBurstFromHero(
  state: GameState,
  hero: HeroUnit,
  radiusIn: number,
  dmg: number,
  label: string
): void {
  const burstColor = getFactionMeta(state, hero.faction).colorHex ?? '#22c55e';
  state.vfxQueue.push(
    makeVfx('AREA_BURST', hero.pos, burstColor, {
      radiusIn,
      label: `${label} (${dmg} DMG)`,
    })
  );
  state.combatLog.unshift(
    makeLog(
      state.round,
      hero.faction,
      'DAMAGE',
      `${hero.name} unleashes ${label} (${radiusIn}" radius, ${dmg} DMG)!`
    )
  );

  for (const unit of Object.values(state.units)) {
    if (unit.faction === hero.faction || !isUnitAlive(unit)) continue;
    const dist = unitDistanceIn(hero, unit);
    if (dist <= radiusIn + 0.01) {
      applyDamageToUnitDirect(state, unit.id, dmg, hero.pos, label);
    }
  }
}

function applyForcedMoveAndCollisions(
  state: GameState,
  targetId: string,
  sourcePos: Vec2,
  forcedMove?: { type: 'PUSH' | 'PULL' | 'SLIDE'; distanceIn: number }
): void {
  if (!forcedMove) return;
  const target = state.units[targetId];
  if (!target || !isUnitAlive(target)) return;

  if (target.kind === 'HERO') {
    const reduction = target.forcedMoveReductionIn ?? 0;
    const res = computeForcedMovement(
      target.pos,
      target.size,
      sourcePos,
      forcedMove,
      target.id,
      state,
      reduction
    );
    target.pos = res.finalPos;
    if (res.movedDistanceIn > 0) {
      state.combatLog.unshift(
        makeLog(
          state.round,
          'SYSTEM',
          'MOVE',
          `${target.name} forced ${forcedMove.type} ${res.movedDistanceIn.toFixed(1)}"`
        )
      );
    }
    if (res.collided) {
      applyDamageToUnitDirect(
        state,
        target.id,
        COLLISION_DAMAGE,
        sourcePos,
        `Collision: ${res.collidedReason}`
      );
      if (res.collidedUnitId) {
        applyDamageToUnitDirect(
          state,
          res.collidedUnitId,
          COLLISION_DAMAGE,
          target.pos,
          'Slammed Into'
        );
      }
    }
  } else {
    const aliveModels = target.models.filter((m) => m.alive);
    if (aliveModels.length === 0) return;
    let totalCollisions = 0;
    for (const model of aliveModels) {
      const res = computeForcedMovement(
        model.pos,
        1,
        sourcePos,
        forcedMove,
        target.id,
        state,
        0
      );
      model.pos = res.finalPos;
      if (res.collided) totalCollisions++;
    }
    if (totalCollisions > 0) {
      applyDamageToUnitDirect(
        state,
        target.id,
        COLLISION_DAMAGE,
        sourcePos,
        'Squad Forced Collision'
      );
    }
  }
}

function applySecondarySpecialEffects(
  state: GameState,
  targetId: string,
  specialTag?: CardSpecialTag
): void {
  const target = state.units[targetId];
  if (!target || !isUnitAlive(target)) return;
  if (specialTag === 'WEAKEN_TARGET') {
    target.statuses.weakenedTurns = Math.max(target.statuses.weakenedTurns, 1);
    state.combatLog.unshift(
      makeLog(
        state.round,
        'SYSTEM',
        'INFO',
        `${target.name} is Weakened (-2 DEF until round end).`
      )
    );
  }
}

function applyAoeSplash(
  state: GameState,
  attacker: Unit,
  primaryTargetId: string,
  aoeCenter: Vec2,
  aoeRadiusIn: number,
  splashDmg: number,
  weaponName: string
): void {
  if (aoeRadiusIn <= 0 || splashDmg <= 0) return;
  for (const unit of Object.values(state.units)) {
    if (unit.id === primaryTargetId || unit.faction === attacker.faction || !isUnitAlive(unit)) {
      continue;
    }
    const closest = getClosestAliveTokenTo(unit, aoeCenter);
    const d = edgeToEdgeDistance(aoeCenter, 1, closest.pos, closest.size);
    if (d <= aoeRadiusIn + 0.01) {
      applyDamageToUnitDirect(state, unit.id, splashDmg, aoeCenter, `${weaponName} AoE Splash`);
    }
  }
}

export function initiateAttack(
  state: GameState,
  attackerId: string,
  targetId: string,
  weaponKey: string,
  options?: { diceOverride?: { d1: number; d2: number }; overclock?: boolean }
): { state: GameState; error?: string } {
  if (state.pendingDefense || state.pendingBreach) {
    return { state, error: 'Resolve pending combat modal first.' };
  }
  const attacker = state.units[attackerId];
  const target = state.units[targetId];
  if (!attacker || !target || !isUnitAlive(attacker) || !isUnitAlive(target)) {
    return { state, error: 'Invalid attacker or target.' };
  }
  if (attacker.faction === target.faction) {
    return { state, error: 'Cannot target friendly unit.' };
  }
  if (state.turnMode === 'STRICT' && attacker.faction !== state.activeFaction) {
    return { state, error: `Not ${getFactionMeta(state, attacker.faction).shortName}'s turn.` };
  }

  const next = cloneState(state);
  const nextAttacker = next.units[attackerId];
  const nextTarget = next.units[targetId];
  const cardMap = getGearCardMap(next);
  const instantMap = getInstantCardMap(next);

  let cardInstance: GearCardInstance | null = null;
  let pipCost = 1;
  let cardName = '';
  let forcedMove = nextAttacker.kind === 'MINION' ? nextAttacker.forcedMove : undefined;
  let specialTag: CardSpecialTag | undefined;
  let aoeRadiusIn = 0;

  if (nextAttacker.kind === 'HERO') {
    const slot = nextAttacker.slots.find((s) => s.card?.instanceId === weaponKey);
    if (!slot || !slot.card) {
      return { state, error: 'Selected weapon card is not equipped.' };
    }
    cardInstance = slot.card;
    if (cardInstance.condition !== 'INTACT') {
      return { state, error: 'Card is offline or shattered and cannot attack.' };
    }
    if (cardInstance.onCooldown) {
      return { state, error: 'Card is on cooldown until next round.' };
    }
    if (cardInstance.isExpended) {
      return { state, error: 'Burn card already expended this match.' };
    }
    const def = cardMap[cardInstance.defId];
    if (!def || (def.kind !== 'ATTACK' && def.kind !== 'HYBRID')) {
      return { state, error: 'Card is not an attack weapon.' };
    }
    pipCost = def.pipCost;
    cardName = def.name;
    forcedMove = def.forcedMove;
    specialTag = def.specialTag;
    aoeRadiusIn = def.aoeRadiusIn;
  } else {
    if (nextAttacker.hasAttackedThisActivation && next.turnMode === 'STRICT') {
      return { state, error: `${nextAttacker.name} already made their combined attack this activation.` };
    }
    cardName = nextAttacker.weaponName;
  }

  if (nextAttacker.actionPips < pipCost) {
    return { state, error: `Requires ${pipCost} Action Pip(s).` };
  }

  const overclock = Boolean(
    options?.overclock &&
      nextAttacker.kind === 'HERO' &&
      cardInstance &&
      cardMap[cardInstance.defId]?.overclockBonusDmg
  );

  const preview = computeAttackPreview(
    nextAttacker,
    nextTarget,
    cardInstance,
    next,
    cardMap,
    overclock
  );

  if (!preview.valid) {
    return { state, error: preview.reason ?? 'Invalid attack target.' };
  }

  // Consume pips, cooldowns, and one-shot buffs
  nextAttacker.actionPips -= pipCost;
  nextAttacker.aimBonus = 0;
  nextAttacker.statuses.precisionBuffActive = false;
  nextAttacker.statuses.overwatchPrecision = false;
  next.activeUnitId = attackerId;

  if (nextAttacker.kind === 'MINION') {
    nextAttacker.hasAttackedThisActivation = true;
  } else if (cardInstance) {
    const def = cardMap[cardInstance.defId];
    if (def?.frequency === 'Cooldown') cardInstance.onCooldown = true;
    if (def?.frequency === 'Burn') cardInstance.isExpended = true;
    if (overclock && nextAttacker.kind === 'HERO') {
      const slot = nextAttacker.slots.find((s) => s.card?.instanceId === cardInstance?.instanceId);
      if (slot) {
        applyDegradationToSlot(next, nextAttacker, slot.slotId, 'Overclock Burst');
      }
    }
  }

  const { d1, d2, naturalSum } = roll2d10(options?.diceOverride ?? null);
  const totalRoll = naturalSum + preview.attackMod;
  const tier = classifyRoll(
    d1,
    d2,
    preview.attackMod,
    preview.targetTotalDef,
    preview.breachThreshold
  );
  const finalDamage =
    tier === 'BREACH_CRIT'
      ? preview.breachDmg
      : tier === 'SOLID_HIT'
      ? preview.baseDmg
      : preview.grazeDmg;

  const rollSummary: AttackRollSummary = {
    d1,
    d2,
    naturalSum,
    attackMod: preview.attackMod,
    totalRoll,
    targetDef: preview.targetTotalDef,
    breachThreshold: preview.breachThreshold,
    tier,
    rawDamage: preview.baseDmg,
    finalDamage,
    grazeDamage: preview.grazeDmg,
    aoeRadiusIn,
    cover: preview.los.cover,
    coverDefBonus: preview.effectiveCoverDefBonus,
    cardInstanceId: cardInstance?.instanceId ?? null,
    cardName,
    forcedMove,
    specialTag,
    wasOverclocked: overclock,
  };

  const shotColor =
    getFactionMeta(next, nextAttacker.faction).colorHex ??
    (nextAttacker.faction === (next.factionIds?.[0] ?? 'VANGUARD') ? '#38bdf8' : '#4ade80');

  next.vfxQueue.push(
    makeVfx('SHOT', preview.targetPos, shotColor, {
      from: preview.attackerPos,
      label: `${d1}+${d2}${preview.attackMod >= 0 ? '+' : ''}${preview.attackMod} = ${totalRoll} vs DEF ${preview.targetTotalDef}`,
    })
  );

  const tierLabel =
    tier === 'BREACH_CRIT' ? 'BREACH CRIT!' : tier === 'SOLID_HIT' ? 'SOLID HIT' : 'MISS';

  next.combatLog.unshift(
    makeLog(
      next.round,
      nextAttacker.faction,
      'ROLL',
      `${nextAttacker.name} (${cardName}) -> ${nextTarget.name}: [${d1}+${d2}] ${preview.attackMod >= 0 ? '+' : ''}${preview.attackMod} = ${totalRoll} vs DEF ${preview.targetTotalDef} => ${tierLabel}`,
      `Cover: ${preview.los.cover} (+${preview.effectiveCoverDefBonus}) | Hit ${preview.anyHitPct}% / Breach ${preview.breachCritPct}%`
    )
  );

  // Resolve Miss
  if (tier === 'MISS') {
    if (preview.grazeDmg > 0) {
      applyDamageToUnitDirect(
        next,
        nextTarget.id,
        preview.grazeDmg,
        preview.attackerPos,
        `${cardName} Graze`
      );
      applyAoeSplash(
        next,
        nextAttacker,
        nextTarget.id,
        preview.targetPos,
        aoeRadiusIn,
        preview.grazeDmg,
        cardName
      );
    }
    return { state: checkWinner(updateObjectiveControl(next)) };
  }

  // Apply secondary AoE splash on hit
  if (aoeRadiusIn > 0) {
    applyAoeSplash(
      next,
      nextAttacker,
      nextTarget.id,
      preview.targetPos,
      aoeRadiusIn,
      Math.max(1, Math.floor(finalDamage / 2)),
      cardName
    );
  }

  // Minion Target Resolution
  if (nextTarget.kind === 'MINION') {
    if (tier === 'BREACH_CRIT') {
      const simRes = applyMinionDamage(nextTarget, finalDamage, preview.attackerPos);
      const remainingAfter = nextTarget.models.filter((m) => m.alive).length - simRes.modelsLost;
      if (simRes.modelsLost >= 1 && remainingAfter >= 1) {
        next.pendingBreach = {
          attackerId,
          defenderId: targetId,
          defenderKind: 'MINION',
          roll: rollSummary,
          eligibleSlotIds: [],
          eligibleTokenIds: nextTarget.models.filter((m) => m.alive).map((m) => m.tokenId),
        };
        return { state: next };
      }
    }

    applyDamageToUnitDirect(next, nextTarget.id, finalDamage, preview.attackerPos, cardName);
    applySecondarySpecialEffects(next, nextTarget.id, specialTag);
    applyForcedMoveAndCollisions(next, nextTarget.id, preview.attackerPos, forcedMove);
    return { state: checkWinner(updateObjectiveControl(next)) };
  }

  // Hero Target Resolution
  const bondedMinion = nextTarget.bondedMinionId
    ? getMinionById(next, nextTarget.bondedMinionId)
    : null;
  const bodyguardDist =
    bondedMinion && isUnitAlive(bondedMinion) ? unitDistanceIn(nextTarget, bondedMinion) : null;
  const bodyguardEligible =
    bodyguardDist !== null && bodyguardDist <= 4.01 && isMinionTethered(bondedMinion!, next);

  if (tier === 'SOLID_HIT') {
    next.pendingDefense = {
      attackerId,
      defenderId: targetId,
      roll: rollSummary,
      reactionBonusDef: 0,
      reactionPenaltyAcc: 0,
      bodyguardEligible,
      bodyguardSquadId: bodyguardEligible ? bondedMinion!.id : null,
      bodyguardDistanceIn: bodyguardDist,
    };
    return { state: next };
  }

  // BREACH CRIT on Hero
  const defenderDeck = next.decks[nextTarget.faction]?.hand ?? [];
  const defenderHasReaction =
    nextTarget.reactionAvailable &&
    defenderDeck.some((id) => {
      const inst = instantMap[id];
      return (
        inst &&
        inst.timing === 'REACTION' &&
        (next.momentum[nextTarget.faction] ?? 0) >= inst.momentumCost
      );
    });

  if (defenderHasReaction) {
    next.pendingDefense = {
      attackerId,
      defenderId: targetId,
      roll: rollSummary,
      reactionBonusDef: 0,
      reactionPenaltyAcc: 0,
      bodyguardEligible,
      bodyguardSquadId: bodyguardEligible ? bondedMinion!.id : null,
      bodyguardDistanceIn: bodyguardDist,
    };
    return { state: next };
  }

  return { state: transitionToHeroBreachOrResolve(next, attackerId, targetId, rollSummary) };
}

function transitionToHeroBreachOrResolve(
  state: GameState,
  attackerId: string,
  defenderId: string,
  roll: AttackRollSummary
): GameState {
  const defender = getHeroById(state, defenderId);
  const attacker = state.units[attackerId];
  if (!defender || !attacker) return state;

  const eligibleSlotIds = defender.slots
    .filter((s) => s.card && s.card.condition !== 'SHATTERED')
    .map((s) => s.slotId);

  if (eligibleSlotIds.length > 0) {
    state.pendingBreach = {
      attackerId,
      defenderId,
      defenderKind: 'HERO',
      roll,
      eligibleSlotIds,
      eligibleTokenIds: [],
    };
    return state;
  }

  // All cards already shattered — deal 1.5x Core HP damage directly
  const sourcePos = getUnitPrimaryPos(attacker);
  applyDamageToUnitDirect(state, defender.id, roll.finalDamage, sourcePos, `${roll.cardName} Breach`);
  applySecondarySpecialEffects(state, defender.id, roll.specialTag);
  applyForcedMoveAndCollisions(state, defender.id, sourcePos, roll.forcedMove);
  return checkWinner(updateObjectiveControl(state));
}

export type DefenseChoiceInput =
  | { type: 'CORE_HP' }
  | { type: 'DEGRADE_CARD'; slotId: string }
  | { type: 'BODYGUARD' }
  | { type: 'PROCEED_BREACH' }
  | {
      type: 'REACTION_INSTANT';
      instantId: string;
      swapSlotId?: string;
      swapBackpackIndex?: number;
    };

export function resolveDefenseChoice(
  state: GameState,
  choice: DefenseChoiceInput
): { state: GameState; error?: string } {
  const pending = state.pendingDefense;
  if (!pending) return { state, error: 'No pending defense prompt.' };

  const next = cloneState(state);
  const p = next.pendingDefense!;
  const attacker = next.units[p.attackerId];
  const defender = getHeroById(next, p.defenderId);
  if (!attacker || !defender) {
    next.pendingDefense = null;
    return { state: next };
  }

  const sourcePos = getUnitPrimaryPos(attacker);
  const cardMap = getGearCardMap(next);
  const instantMap = getInstantCardMap(next);

  if (choice.type === 'REACTION_INSTANT') {
    const inst = instantMap[choice.instantId];
    if (!inst || inst.faction !== defender.faction || inst.timing !== 'REACTION') {
      return { state, error: 'Invalid Reaction Instant.' };
    }
    if (!defender.reactionAvailable) {
      return { state, error: 'Defender has no Reaction (↺) available this round.' };
    }
    if ((next.momentum[defender.faction] ?? 0) < inst.momentumCost) {
      return { state, error: 'Insufficient Momentum (M).' };
    }
    const deck = next.decks[defender.faction];
    const handIdx = deck ? deck.hand.indexOf(inst.id) : -1;
    if (handIdx === -1 || !deck) {
      return { state, error: 'Instant card is not in hand.' };
    }

    next.momentum[defender.faction] -= inst.momentumCost;
    defender.reactionAvailable = false;
    deck.hand.splice(handIdx, 1);
    deck.discardPile.push(inst.id);

    next.combatLog.unshift(
      makeLog(
        next.round,
        defender.faction,
        'INSTANT',
        `${getFactionMeta(next, defender.faction).shortName} triggers Reaction ↺: ${inst.name} (-${inst.momentumCost} M)`,
        inst.description
      )
    );

    if (inst.effectKey === 'EMERGENCY_BRACE') {
      p.reactionBonusDef += 2;
      p.roll.targetDef += 2;
    } else if (inst.effectKey === 'REACTIVE_WARD') {
      p.reactionBonusDef += 3;
      p.roll.targetDef += 3;
    } else if (inst.effectKey === 'TACTICAL_DISENGAGE') {
      p.reactionPenaltyAcc += 3;
      p.roll.totalRoll -= 3;
      const slideRes = computeForcedMovement(
        defender.pos,
        defender.size,
        sourcePos,
        { type: 'SLIDE', distanceIn: 2 },
        defender.id,
        next
      );
      defender.pos = slideRes.finalPos;
    } else if (inst.effectKey === 'SNAP_SWAP') {
      if (choice.swapSlotId !== undefined && choice.swapBackpackIndex !== undefined) {
        const swapRes = executeSwapInPlace(next, defender, choice.swapSlotId, choice.swapBackpackIndex);
        if (!swapRes.ok) {
          return { state, error: swapRes.error };
        }
        const refreshedStats = getDerivedHeroStats(defender, next, cardMap);
        p.roll.targetDef = refreshedStats.effectiveDef + p.roll.coverDefBonus + p.reactionBonusDef;
      }
    } else if (inst.effectKey === 'THORN_BACKLASH') {
      applyDamageToUnitDirect(next, attacker.id, 2, defender.pos, inst.name);
      if (isUnitAlive(attacker)) {
        attacker.statuses.weakenedTurns = Math.max(attacker.statuses.weakenedTurns, 1);
      }
    }

    // Reclassify roll after Reaction modifiers
    const newTier = classifyRoll(
      p.roll.d1,
      p.roll.d2,
      p.roll.attackMod - p.reactionPenaltyAcc,
      p.roll.targetDef,
      p.roll.breachThreshold
    );
    p.roll.tier = newTier;
    p.roll.finalDamage =
      newTier === 'BREACH_CRIT'
        ? Math.round(p.roll.rawDamage * 1.5)
        : newTier === 'SOLID_HIT'
        ? p.roll.rawDamage
        : p.roll.grazeDamage;

    if (newTier === 'MISS') {
      next.combatLog.unshift(
        makeLog(
          next.round,
          defender.faction,
          'INFO',
          `Reaction downgraded attack to MISS (${p.roll.totalRoll} vs DEF ${p.roll.targetDef})!`
        )
      );
      next.pendingDefense = null;
      if (p.roll.grazeDamage > 0) {
        applyDamageToUnitDirect(next, defender.id, p.roll.grazeDamage, sourcePos, `${p.roll.cardName} Graze`);
      }
      return { state: checkWinner(updateObjectiveControl(next)) };
    }

    if (newTier === 'BREACH_CRIT') {
      next.pendingDefense = null;
      return { state: transitionToHeroBreachOrResolve(next, attacker.id, defender.id, p.roll) };
    }

    return { state: checkWinner(next) };
  }

  if (choice.type === 'PROCEED_BREACH') {
    next.pendingDefense = null;
    return { state: transitionToHeroBreachOrResolve(next, attacker.id, defender.id, p.roll) };
  }

  if (p.roll.tier === 'BREACH_CRIT') {
    return { state, error: 'Breach Crit must either trigger a Reaction or proceed to Breach resolution.' };
  }

  if (choice.type === 'CORE_HP') {
    next.pendingDefense = null;
    applyDamageToUnitDirect(next, defender.id, p.roll.finalDamage, sourcePos, p.roll.cardName);
    applySecondarySpecialEffects(next, defender.id, p.roll.specialTag);
    applyForcedMoveAndCollisions(next, defender.id, sourcePos, p.roll.forcedMove);
    return { state: checkWinner(updateObjectiveControl(next)) };
  }

  if (choice.type === 'DEGRADE_CARD') {
    const slot = defender.slots.find((s) => s.slotId === choice.slotId);
    if (!slot || !slot.card || slot.card.condition === 'SHATTERED') {
      return { state, error: 'Select an INTACT or DAMAGED equipped card to sacrifice.' };
    }
    next.pendingDefense = null;
    applyDegradationToSlot(next, defender, slot.slotId, `Absorbed ${p.roll.finalDamage} DMG from ${p.roll.cardName}`);
    applySecondarySpecialEffects(next, defender.id, p.roll.specialTag);
    applyForcedMoveAndCollisions(next, defender.id, sourcePos, p.roll.forcedMove);
    return { state: checkWinner(updateObjectiveControl(next)) };
  }

  if (choice.type === 'BODYGUARD') {
    if (!p.bodyguardEligible || !p.bodyguardSquadId) {
      return { state, error: 'No tethered Minion squad within 4" for Bodyguard intercept.' };
    }
    next.pendingDefense = null;
    applyDamageToUnitDirect(
      next,
      p.bodyguardSquadId,
      p.roll.finalDamage,
      sourcePos,
      `Bodyguard Intercept for ${defender.name}`
    );
    applySecondarySpecialEffects(next, defender.id, p.roll.specialTag);
    return { state: checkWinner(updateObjectiveControl(next)) };
  }

  return { state };
}

export function resolveBreachTarget(
  state: GameState,
  targetSlotOrTokenId: string
): { state: GameState; error?: string } {
  const pending = state.pendingBreach;
  if (!pending) return { state, error: 'No pending Breach Crit resolution.' };

  const next = cloneState(state);
  const p = next.pendingBreach!;
  const attacker = next.units[p.attackerId];
  const sourcePos = attacker ? getUnitPrimaryPos(attacker) : { x: 0, y: 0 };

  if (p.defenderKind === 'HERO') {
    if (!p.eligibleSlotIds.includes(targetSlotOrTokenId)) {
      return { state, error: 'Invalid slot selected for Breach degradation.' };
    }
    const defender = getHeroById(next, p.defenderId);
    if (!defender) {
      next.pendingBreach = null;
      return { state: next };
    }
    next.pendingBreach = null;
    applyDamageToUnitDirect(
      next,
      defender.id,
      p.roll.finalDamage,
      sourcePos,
      `${p.roll.cardName} Breach Crit (1.5x)`
    );
    applyDegradationToSlot(next, defender, targetSlotOrTokenId, 'Forced by Breach Crit');
    applySecondarySpecialEffects(next, defender.id, p.roll.specialTag);
    applyForcedMoveAndCollisions(next, defender.id, sourcePos, p.roll.forcedMove);
    return { state: checkWinner(updateObjectiveControl(next)) };
  }

  if (!p.eligibleTokenIds.includes(targetSlotOrTokenId)) {
    return { state, error: 'Invalid Minion token selected.' };
  }
  const squad = getMinionById(next, p.defenderId);
  if (!squad) {
    next.pendingBreach = null;
    return { state: next };
  }
  next.pendingBreach = null;

  const res = applyMinionDamage(squad, p.roll.finalDamage, sourcePos, targetSlotOrTokenId);
  next.units[squad.id] = res.updatedSquad;
  for (const pos of res.removedPositions) {
    next.vfxQueue.push(makeVfx('IMPACT', pos, '#ef4444', { label: 'Breach Kill' }));
  }
  next.combatLog.unshift(
    makeLog(
      next.round,
      squad.faction,
      'DAMAGE',
      `${squad.name} suffers ${p.roll.finalDamage} Breach DMG — ${res.modelsLost} model(s) killed (${res.updatedSquad.currentSquadHp} HP left)`
    )
  );
  if (res.wasWiped) {
    next.momentum[squad.faction] = (next.momentum[squad.faction] ?? 0) + 1;
  }
  handleAttritionOnMinionLoss(next, squad, res.modelsLost);
  applySecondarySpecialEffects(next, squad.id, p.roll.specialTag);
  applyForcedMoveAndCollisions(next, squad.id, sourcePos, p.roll.forcedMove);
  return { state: checkWinner(updateObjectiveControl(next)) };
}

function executeSwapInPlace(
  state: GameState,
  hero: HeroUnit,
  slotId: string,
  backpackIndex: number
): { ok: boolean; error?: string } {
  const cardMap = getGearCardMap(state);
  const slot: HeroSlot | undefined = hero.slots.find((s) => s.slotId === slotId);
  if (!slot) return { ok: false, error: 'Equipped slot not found.' };
  if (backpackIndex < 0 || backpackIndex >= hero.backpackCapacity) {
    return { ok: false, error: 'Invalid backpack slot index.' };
  }
  const bpCard = hero.backpack[backpackIndex];
  if (!bpCard) {
    return { ok: false, error: 'Selected backpack slot is empty.' };
  }
  const bpDef = cardMap[bpCard.defId];
  if (!bpDef) return { ok: false, error: 'Card definition missing.' };
  if (!slot.isGraftWild && bpDef.slotShape !== slot.shape) {
    return {
      ok: false,
      error: `${bpDef.name} (${bpDef.slotShape}) cannot fit into ${slot.shape} slot.`,
    };
  }

  const prevCard = slot.card;
  slot.card = bpCard;

  if (prevCard && prevCard.condition !== 'SHATTERED') {
    hero.backpack[backpackIndex] = prevCard;
  } else {
    hero.backpack[backpackIndex] = null;
  }

  state.vfxQueue.push(
    makeVfx('SWAP', hero.pos, '#38bdf8', { label: `Equipped ${bpDef.name}` })
  );
  state.combatLog.unshift(
    makeLog(
      state.round,
      hero.faction,
      'SWAP',
      `${hero.name} swapped ${bpDef.name} into ${slot.label} slot${
        prevCard
          ? prevCard.condition === 'SHATTERED'
            ? ` (discarded shattered ${cardMap[prevCard.defId]?.name})`
            : ` (stowed ${cardMap[prevCard.defId]?.name})`
          : ''
      }.`
    )
  );
  return { ok: true };
}

export function performFieldSwap(
  state: GameState,
  heroId: string,
  slotId: string,
  backpackIndex: number,
  options?: { freeCost?: boolean }
): { state: GameState; error?: string } {
  if (state.pendingDefense || state.pendingBreach) {
    return { state, error: 'Resolve pending combat modal first.' };
  }
  const hero = getHeroById(state, heroId);
  if (!hero || !isUnitAlive(hero)) return { state, error: 'Hero not available.' };
  const meta = getFactionMeta(state, hero.faction);
  if (state.turnMode === 'STRICT' && hero.faction !== state.activeFaction) {
    return { state, error: `Not ${meta.shortName}'s turn.` };
  }

  const isFreeFirstSwap = meta.freeFirstSwap && hero.swapsUsedThisActivation === 0;
  const pipCost = options?.freeCost || isFreeFirstSwap ? 0 : 1;

  if (hero.actionPips < pipCost) {
    return { state, error: 'Requires 1 Action Pip (◆) for Field Swap.' };
  }

  const next = cloneState(state);
  const nextHero = getHeroById(next, heroId)!;
  const res = executeSwapInPlace(next, nextHero, slotId, backpackIndex);
  if (!res.ok) return { state, error: res.error };

  nextHero.actionPips -= pipCost;
  nextHero.swapsUsedThisActivation += 1;
  next.activeUnitId = heroId;
  return { state: next };
}

export function performFieldRepair(
  state: GameState,
  heroId: string,
  slotId: string
): { state: GameState; error?: string } {
  if (state.pendingDefense || state.pendingBreach) {
    return { state, error: 'Resolve pending combat modal first.' };
  }
  const hero = getHeroById(state, heroId);
  if (!hero || !isUnitAlive(hero)) return { state, error: 'Hero not available.' };
  const meta = getFactionMeta(state, hero.faction);
  if (state.turnMode === 'STRICT' && hero.faction !== state.activeFaction) {
    return { state, error: `Not ${meta.shortName}'s turn.` };
  }

  const pipCost = meta.fieldRepairPipCost;
  if (hero.actionPips < pipCost) {
    return { state, error: `Field Repair requires ${pipCost} Action Pip(s).` };
  }

  const slot = hero.slots.find((s) => s.slotId === slotId);
  if (!slot || !slot.card || slot.card.condition !== 'DAMAGED') {
    return { state, error: 'Select a DAMAGED equipped card to repair.' };
  }

  const next = cloneState(state);
  const nextHero = getHeroById(next, heroId)!;
  const nextSlot = nextHero.slots.find((s) => s.slotId === slotId)!;
  nextSlot.card!.condition = 'INTACT';
  nextHero.actionPips -= pipCost;
  next.activeUnitId = heroId;

  const def = getGearCardMap(next)[nextSlot.card!.defId];
  next.vfxQueue.push(
    makeVfx('HEAL', nextHero.pos, '#10b981', { label: `Repaired ${def?.name}` })
  );
  next.combatLog.unshift(
    makeLog(
      next.round,
      nextHero.faction,
      'REPAIR',
      `${nextHero.name} Field-Repaired ${def?.name ?? 'card'} -> INTACT (-${pipCost} ◆).`
    )
  );
  return { state: next };
}

export function performMinionSacrificeRepair(
  state: GameState,
  heroId: string,
  slotId: string,
  options?: { freeCost?: boolean }
): { state: GameState; error?: string } {
  if (state.pendingDefense || state.pendingBreach) {
    return { state, error: 'Resolve pending combat modal first.' };
  }
  const hero = getHeroById(state, heroId);
  const meta = hero ? getFactionMeta(state, hero.faction) : null;
  if (!hero || !isUnitAlive(hero) || !meta?.canRecycleMinion) {
    return { state, error: 'Minion sacrifice repair is not available to this Faction.' };
  }
  if (state.turnMode === 'STRICT' && hero.faction !== state.activeFaction) {
    return { state, error: `Not ${meta.shortName}'s turn.` };
  }
  if (!options?.freeCost && hero.minionSacrificeUsedThisActivation) {
    return { state, error: 'Minion Sacrifice Repair can only be used once per activation.' };
  }
  const pipCost = options?.freeCost ? 0 : 1;
  if (hero.actionPips < pipCost) {
    return { state, error: 'Requires 1 Action Pip (◆).' };
  }

  const candidateSquads = Object.values(state.units).filter(
    (u): u is MinionSquadUnit =>
      u.kind === 'MINION' &&
      u.faction === hero.faction &&
      isUnitAlive(u) &&
      unitDistanceIn(hero, u) <= 4.01
  );
  candidateSquads.sort((a, b) => (a.bondedHeroId === hero.id ? -1 : b.bondedHeroId === hero.id ? 1 : 0));
  const donor = candidateSquads[0];
  if (!donor) {
    return { state, error: 'No friendly Minion squad within 4" to consume.' };
  }

  const slot = hero.slots.find((s) => s.slotId === slotId);
  if (!slot || !slot.card || slot.card.condition !== 'DAMAGED') {
    return { state, error: 'Select a DAMAGED equipped card to restore.' };
  }

  const next = cloneState(state);
  const nextHero = getHeroById(next, heroId)!;
  const nextDonor = getMinionById(next, donor.id)!;
  const nextSlot = nextHero.slots.find((s) => s.slotId === slotId)!;

  const aliveModels = nextDonor.models.filter((m) => m.alive);
  const victim = aliveModels[aliveModels.length - 1];
  victim.alive = false;
  nextDonor.currentSquadHp = Math.max(0, (aliveModels.length - 1) * nextDonor.hpPerModel);

  nextSlot.card!.condition = 'INTACT';
  nextHero.coreHp = Math.min(nextHero.maxCoreHp, nextHero.coreHp + 2);
  nextHero.actionPips -= pipCost;
  if (!options?.freeCost) {
    nextHero.minionSacrificeUsedThisActivation = true;
  }
  next.activeUnitId = heroId;

  handleAttritionOnMinionLoss(next, nextDonor, 1);

  const def = getGearCardMap(next)[nextSlot.card!.defId];
  next.vfxQueue.push(
    makeVfx('HEAL', nextHero.pos, '#22c55e', { label: `Restored ${def?.name} & +2 HP` })
  );
  next.combatLog.unshift(
    makeLog(
      next.round,
      nextHero.faction,
      'REPAIR',
      `${nextHero.name} consumed 1 ${nextDonor.name} model -> restored ${def?.name} to INTACT & healed +2 HP.`
    )
  );
  return { state: next };
}

export function useUtilityCard(
  state: GameState,
  heroId: string,
  cardInstanceId: string,
  target: { targetUnitId?: string; destination?: Vec2 }
): { state: GameState; error?: string } {
  if (state.pendingDefense || state.pendingBreach) {
    return { state, error: 'Resolve pending combat prompt first.' };
  }
  const hero = getHeroById(state, heroId);
  if (!hero || !isUnitAlive(hero)) return { state, error: 'Hero not available.' };
  if (state.turnMode === 'STRICT' && hero.faction !== state.activeFaction) {
    return { state, error: 'Not active faction.' };
  }

  const slot = hero.slots.find((s) => s.card?.instanceId === cardInstanceId);
  if (!slot || !slot.card || slot.card.condition !== 'INTACT') {
    return { state, error: 'Card must be INTACT to activate.' };
  }
  if (slot.card.onCooldown) return { state, error: 'Card is on cooldown.' };
  if (slot.card.isExpended) return { state, error: 'Burn card already expended.' };

  const cardMap = getGearCardMap(state);
  const def = cardMap[slot.card.defId];
  if (!def) return { state, error: 'Card def missing.' };
  if (hero.actionPips < def.pipCost) {
    return { state, error: `Requires ${def.pipCost} Action Pip(s).` };
  }

  const next = cloneState(state);
  const nextHero = getHeroById(next, heroId)!;
  const nextSlot = nextHero.slots.find((s) => s.slotId === slot.slotId)!;
  const nextCard = nextSlot.card!;

  if (
    def.specialTag === 'SURGE_MOVE' ||
    def.specialTag === 'JUMP_MOVE' ||
    def.specialTag === 'TUNNEL_MOVE'
  ) {
    if (!target.destination) {
      return { state, error: 'Click a destination on the board.' };
    }
    const moveRes = moveUnit(state, heroId, target.destination, {
      ignoreTerrain: def.specialTag !== 'SURGE_MOVE',
      freeCost: true,
      maxRangeOverride: def.rangeIn,
    });
    if (moveRes.error) return moveRes;

    const movedState = moveRes.state;
    const movedHero = getHeroById(movedState, heroId)!;
    movedHero.actionPips -= def.pipCost;
    const movedCard = movedHero.slots.find((s) => s.slotId === slot.slotId)?.card;
    if (movedCard && def.frequency === 'Cooldown') movedCard.onCooldown = true;

    if (def.dmg > 0 && def.aoeRadiusIn > 0) {
      movedState.vfxQueue.push(
        makeVfx('AREA_BURST', movedHero.pos, '#22c55e', {
          radiusIn: def.aoeRadiusIn,
          label: `${def.name} Impact`,
        })
      );
      for (const u of Object.values(movedState.units)) {
        if (
          u.faction !== movedHero.faction &&
          isUnitAlive(u) &&
          unitDistanceIn(movedHero, u) <= def.aoeRadiusIn + 0.01
        ) {
          applyDamageToUnitDirect(movedState, u.id, def.dmg, movedHero.pos, def.name);
        }
      }
    }
    return { state: checkWinner(updateObjectiveControl(movedState)) };
  }

  if (def.specialTag === 'PAINT_TARGET' || def.specialTag === 'SPOTTED') {
    if (!target.targetUnitId) return { state, error: 'Select an enemy unit.' };
    const enemy = next.units[target.targetUnitId];
    if (!enemy || enemy.faction === nextHero.faction || !isUnitAlive(enemy)) {
      return { state, error: 'Invalid enemy target.' };
    }
    const dist = unitDistanceIn(nextHero, enemy);
    if (dist > def.rangeIn + 0.01) {
      return { state, error: `Target out of range (${dist.toFixed(1)}" > ${def.rangeIn}").` };
    }
    if (def.specialTag === 'PAINT_TARGET') {
      enemy.statuses.paintedTurns = Math.max(enemy.statuses.paintedTurns, 1);
      next.combatLog.unshift(
        makeLog(next.round, nextHero.faction, 'INFO', `${nextHero.name} painted ${enemy.name} (-2 DEF)!`)
      );
    } else {
      enemy.statuses.spottedTurns = Math.max(enemy.statuses.spottedTurns, 1);
      const bondedSquad = nextHero.bondedMinionId
        ? getMinionById(next, nextHero.bondedMinionId)
        : null;
      if (bondedSquad && isUnitAlive(bondedSquad)) {
        bondedSquad.statuses.spotterUplinkBonus = true;
      }
      next.combatLog.unshift(
        makeLog(
          next.round,
          nextHero.faction,
          'INFO',
          `${nextHero.name} marked ${enemy.name} Spotted (-1 DEF)${
            bondedSquad && isUnitAlive(bondedSquad)
              ? ` & boosted ${bondedSquad.name} (+1 Acc)`
              : ''
          }!`
        )
      );
    }
    next.vfxQueue.push(
      makeVfx('SHOT', getUnitPrimaryPos(enemy), '#facc15', {
        from: nextHero.pos,
        label: def.specialTag === 'PAINT_TARGET' ? 'PAINTED -2 DEF' : 'SPOTTED -1 DEF',
      })
    );
  } else if (def.specialTag === 'SMOKE_COVER') {
    const radius = def.aoeRadiusIn > 0 ? def.aoeRadiusIn : 3;
    for (const u of Object.values(next.units)) {
      if (u.faction === nextHero.faction && isUnitAlive(u) && unitDistanceIn(nextHero, u) <= radius + 0.01) {
        u.statuses.smokeCoverTurns = Math.max(u.statuses.smokeCoverTurns, 1);
      }
    }
    next.vfxQueue.push(
      makeVfx('AREA_BURST', nextHero.pos, '#94a3b8', { radiusIn: radius, label: 'Smoke Cover +2 DEF' })
    );
    next.combatLog.unshift(
      makeLog(
        next.round,
        nextHero.faction,
        'INFO',
        `${nextHero.name} deployed ${def.name} (+2 DEF to allies within ${radius}").`
      )
    );
  } else if (def.specialTag === 'FIELD_REPAIR_KIT') {
    const allyId = target.targetUnitId ?? nextHero.id;
    const ally = getHeroById(next, allyId);
    if (!ally || ally.faction !== nextHero.faction || !isUnitAlive(ally)) {
      return { state, error: `Target must be a friendly Hero within ${def.rangeIn}".` };
    }
    if (unitDistanceIn(nextHero, ally) > def.rangeIn + 0.01) {
      return { state, error: `Friendly Hero must be within ${def.rangeIn}".` };
    }
    const damagedSlot = ally.slots.find((s) => s.card?.condition === 'DAMAGED');
    if (damagedSlot?.card) {
      damagedSlot.card.condition = 'INTACT';
    }
    ally.coreHp = Math.min(ally.maxCoreHp, ally.coreHp + 2);
    next.vfxQueue.push(
      makeVfx('HEAL', ally.pos, '#38bdf8', { label: `${def.name} +2 HP` })
    );
    next.combatLog.unshift(
      makeLog(
        next.round,
        nextHero.faction,
        'REPAIR',
        `${nextHero.name} used ${def.name} on ${ally.name} (+2 HP${
          damagedSlot?.card ? ` & repaired ${cardMap[damagedSlot.card.defId]?.name}` : ''
        }).`
      )
    );
  } else if (def.specialTag === 'SELF_RESTORE_BURST') {
    const damagedSlot = nextHero.slots.find((s) => s.card?.condition === 'DAMAGED');
    if (damagedSlot?.card) {
      damagedSlot.card.condition = 'INTACT';
    }
    nextHero.coreHp = Math.min(nextHero.maxCoreHp, nextHero.coreHp + 4);
    next.vfxQueue.push(
      makeVfx('HEAL', nextHero.pos, '#22c55e', { label: `${def.name} +4 HP` })
    );
    next.combatLog.unshift(
      makeLog(
        next.round,
        nextHero.faction,
        'REPAIR',
        `${nextHero.name} burned ${def.name} (+4 Core HP${
          damagedSlot?.card ? ' & repaired 1 DAMAGED card' : ''
        }).`
      )
    );
  } else {
    return { state, error: 'Unsupported utility action.' };
  }

  nextHero.actionPips -= def.pipCost;
  if (def.frequency === 'Cooldown') nextCard.onCooldown = true;
  if (def.frequency === 'Burn') nextCard.isExpended = true;
  next.activeUnitId = heroId;

  return { state: next };
}

export function useCorePower(
  state: GameState,
  heroId: string
): { state: GameState; error?: string } {
  if (state.pendingDefense || state.pendingBreach) {
    return { state, error: 'Resolve pending combat prompt first.' };
  }
  const hero = getHeroById(state, heroId);
  if (!hero || !isUnitAlive(hero)) return { state, error: 'Hero not available.' };
  if (hero.corePowerUsed) return { state, error: 'Core Power already used this match.' };
  if (hero.actionPips < 1) return { state, error: 'Requires 1 Action Pip (◆).' };
  if (state.turnMode === 'STRICT' && hero.faction !== state.activeFaction) {
    return { state, error: 'Not active faction.' };
  }

  const next = cloneState(state);
  const nextHero = getHeroById(next, heroId)!;
  nextHero.corePowerUsed = true;
  nextHero.actionPips -= 1;
  next.activeUnitId = heroId;

  switch (nextHero.corePowerKey) {
    case 'DEFENSE_PULSE': {
      for (const u of Object.values(next.units)) {
        if (!isUnitAlive(u)) continue;
        if (u.faction === nextHero.faction && unitDistanceIn(nextHero, u) <= 4.01) {
          u.statuses.smokeCoverTurns = Math.max(u.statuses.smokeCoverTurns, 1);
        } else if (u.faction !== nextHero.faction && unitDistanceIn(nextHero, u) <= 2.01) {
          applyForcedMoveAndCollisions(next, u.id, nextHero.pos, { type: 'PUSH', distanceIn: 2 });
        }
      }
      next.vfxQueue.push(
        makeVfx('AREA_BURST', nextHero.pos, '#38bdf8', {
          radiusIn: 4,
          label: nextHero.corePowerName,
        })
      );
      break;
    }
    case 'PRECISION_CALIBRATION': {
      nextHero.statuses.precisionBuffActive = true;
      next.vfxQueue.push(
        makeVfx('HEAL', nextHero.pos, '#facc15', {
          label: `${nextHero.corePowerName} (+3 Acc/+2 DMG)`,
        })
      );
      break;
    }
    case 'RUPTURE_PULL': {
      next.vfxQueue.push(
        makeVfx('AREA_BURST', nextHero.pos, '#22c55e', {
          radiusIn: 4,
          label: nextHero.corePowerName,
        })
      );
      for (const u of Object.values(next.units)) {
        if (u.faction !== nextHero.faction && isUnitAlive(u) && unitDistanceIn(nextHero, u) <= 4.01) {
          applyDamageToUnitDirect(next, u.id, 3, nextHero.pos, nextHero.corePowerName);
          applyForcedMoveAndCollisions(next, u.id, nextHero.pos, { type: 'PULL', distanceIn: 2 });
        }
      }
      break;
    }
    case 'CONTAGION_PULL': {
      next.vfxQueue.push(
        makeVfx('AREA_BURST', nextHero.pos, '#a855f7', {
          radiusIn: 5,
          label: nextHero.corePowerName,
        })
      );
      for (const u of Object.values(next.units)) {
        if (u.faction !== nextHero.faction && isUnitAlive(u) && unitDistanceIn(nextHero, u) <= 5.01) {
          u.statuses.weakenedTurns = Math.max(u.statuses.weakenedTurns, 1);
          applyForcedMoveAndCollisions(next, u.id, nextHero.pos, { type: 'PULL', distanceIn: 2 });
        }
      }
      break;
    }
  }

  next.combatLog.unshift(
    makeLog(
      next.round,
      nextHero.faction,
      'INSTANT',
      `${nextHero.name} unleashed Core Power: ${nextHero.corePowerName}!`,
      nextHero.corePowerDesc
    )
  );

  return { state: checkWinner(updateObjectiveControl(next)) };
}

function resolveFriendlyHeroForInstant(
  state: GameState,
  faction: FactionId,
  preferredUnitId: string | undefined,
  fallbackHeroId: string
): HeroUnit | null {
  if (preferredUnitId) {
    const candidate = getHeroById(state, preferredUnitId);
    if (candidate && candidate.faction === faction && isUnitAlive(candidate)) {
      return candidate;
    }
  }
  const sourceHero = getHeroById(state, fallbackHeroId);
  if (sourceHero && sourceHero.faction === faction && isUnitAlive(sourceHero)) {
    return sourceHero;
  }
  const anyHero = Object.values(state.units).find(
    (u): u is HeroUnit => u.kind === 'HERO' && u.faction === faction && isUnitAlive(u)
  );
  return anyHero ?? null;
}

export function playInstantCard(
  state: GameState,
  faction: FactionId,
  instantId: string,
  params?: { targetUnitId?: string; slotId?: string; backpackIndex?: number }
): { state: GameState; error?: string } {
  if (state.pendingDefense || state.pendingBreach) {
    return { state, error: 'Use Reaction buttons inside the Defense modal.' };
  }
  const instantMap = getInstantCardMap(state);
  const meta = getFactionMeta(state, faction);
  const def = instantMap[instantId];
  if (!def || def.faction !== faction) {
    return { state, error: 'Invalid Instant card.' };
  }
  if (def.timing === 'REACTION') {
    return { state, error: 'Reaction Instants can only be triggered when defending an attack.' };
  }
  if (state.turnMode === 'STRICT' && def.timing === 'YOUR_TURN' && state.activeFaction !== faction) {
    return { state, error: 'Can only be played during your turn.' };
  }
  if ((state.momentum[faction] ?? 0) < def.momentumCost) {
    return { state, error: `Requires ${def.momentumCost} Momentum (M).` };
  }
  const srcDeck = state.decks[faction];
  const handIdx = srcDeck ? srcDeck.hand.indexOf(instantId) : -1;
  if (handIdx === -1) return { state, error: 'Instant card not in hand.' };

  const next = cloneState(state);
  next.momentum[faction] -= def.momentumCost;
  next.decks[faction].hand.splice(handIdx, 1);
  next.decks[faction].discardPile.push(instantId);

  const target = params?.targetUnitId ? next.units[params.targetUnitId] : undefined;

  switch (def.effectKey) {
    case 'COVERING_FIRE': {
      const squad =
        (target?.kind === 'MINION' && target.faction === faction ? target : null) ??
        Object.values(next.units).find(
          (u): u is MinionSquadUnit => u.kind === 'MINION' && u.faction === faction && isUnitAlive(u)
        );
      if (!squad) return { state, error: `No alive ${meta.shortName} Minion squad.` };
      squad.aimBonus += 2;
      break;
    }
    case 'QUICK_SWAP':
    case 'RAPID_HARNESS_SWAP': {
      if (!target || target.kind !== 'HERO' || target.faction !== faction) {
        return { state, error: 'Select a friendly Hero, Slot, and Backpack card.' };
      }
      if (!params?.slotId || params.backpackIndex === undefined) {
        return { state, error: 'Choose an Equipped Slot and Backpack Card to swap.' };
      }
      const res = executeSwapInPlace(next, target, params.slotId, params.backpackIndex);
      if (!res.ok) return { state, error: res.error };
      break;
    }
    case 'SUPPRESSIVE_VOLLEY': {
      if (!target || target.faction === faction || !isUnitAlive(target)) {
        return { state, error: 'Select an alive enemy unit.' };
      }
      target.statuses.suppressedTurns = Math.max(target.statuses.suppressedTurns, 1);
      const sourceHero = getHeroById(next, def.heroSourceId);
      applyForcedMoveAndCollisions(
        next,
        target.id,
        sourceHero ? sourceHero.pos : { x: 0, y: 12 },
        { type: 'PUSH', distanceIn: 1 }
      );
      break;
    }
    case 'FIELD_TRIAGE': {
      const hero = resolveFriendlyHeroForInstant(next, faction, params?.targetUnitId, def.heroSourceId);
      if (!hero) return { state, error: `No alive ${meta.shortName} Hero.` };
      hero.coreHp = Math.min(hero.maxCoreHp, hero.coreHp + 4);
      next.vfxQueue.push(makeVfx('HEAL', hero.pos, '#38bdf8', { label: `${def.name} +4 HP` }));
      break;
    }
    case 'TARGET_LOCK': {
      if (!target || target.faction === faction || !isUnitAlive(target)) {
        return { state, error: 'Select an alive enemy unit.' };
      }
      target.statuses.paintedTurns = Math.max(target.statuses.paintedTurns, 1);
      break;
    }
    case 'CROSSFIRE_PROTOCOL': {
      const sourceHero = resolveFriendlyHeroForInstant(next, faction, undefined, def.heroSourceId);
      if (sourceHero) {
        sourceHero.statuses.crossfireActive = true;
        if (sourceHero.bondedMinionId) {
          const bonded = getMinionById(next, sourceHero.bondedMinionId);
          if (bonded && isUnitAlive(bonded)) {
            bonded.statuses.crossfireActive = true;
          }
        }
      }
      break;
    }
    case 'PRECISION_OVERRIDE': {
      const hero = resolveFriendlyHeroForInstant(next, faction, params?.targetUnitId, def.heroSourceId);
      if (!hero) return { state, error: `No alive ${meta.shortName} Hero.` };
      hero.statuses.overwatchPrecision = true;
      break;
    }
    case 'SIPHON_MINION': {
      if (!target || target.kind !== 'HERO' || target.faction !== faction) {
        return { state, error: `Select a ${meta.shortName} Hero.` };
      }
      const damaged = target.slots.find((s) => s.card?.condition === 'DAMAGED');
      if (!damaged) return { state, error: `${target.name} has no DAMAGED cards to restore.` };
      const res = performMinionSacrificeRepair(state, target.id, damaged.slotId, { freeCost: true });
      if (res.error) return res;
      res.state.momentum[faction] -= def.momentumCost;
      res.state.decks[faction].hand.splice(handIdx, 1);
      res.state.decks[faction].discardPile.push(instantId);
      res.state.combatLog.unshift(
        makeLog(
          res.state.round,
          faction,
          'INSTANT',
          `${meta.shortName} played Instant: ${def.name} (-${def.momentumCost} M)`,
          def.description
        )
      );
      return { state: res.state };
    }
    case 'VOLATILE_VENT': {
      const hero = resolveFriendlyHeroForInstant(next, faction, params?.targetUnitId, def.heroSourceId);
      if (!hero) return { state, error: `No alive ${meta.shortName} Hero.` };
      triggerAreaBurstFromHero(next, hero, 3, 3, def.name);
      break;
    }
    case 'SWARM_SURGE': {
      const squad =
        (target?.kind === 'MINION' && target.faction === faction ? target : null) ??
        Object.values(next.units).find(
          (u): u is MinionSquadUnit => u.kind === 'MINION' && u.faction === faction && isUnitAlive(u)
        );
      if (!squad) return { state, error: `No alive ${meta.shortName} Minion squad.` };
      squad.statuses.swarmSurgeActive = true;
      break;
    }
    case 'ATTRITION_BURST': {
      if (!target || target.faction === faction || !isUnitAlive(target)) {
        return { state, error: 'Select an alive enemy unit.' };
      }
      applyDamageToUnitDirect(next, target.id, 3, getUnitPrimaryPos(target), def.name);
      break;
    }
    case 'ADRENAL_SURGE': {
      const hero = resolveFriendlyHeroForInstant(next, faction, params?.targetUnitId, def.heroSourceId);
      if (!hero) return { state, error: `No alive ${meta.shortName} Hero.` };
      hero.actionPips += 1;
      break;
    }
    case 'KINETIC_PULL': {
      const sourceHero = resolveFriendlyHeroForInstant(next, faction, undefined, def.heroSourceId);
      if (!sourceHero) return { state, error: `${def.heroSourceName} must be alive.` };
      if (!target || target.faction === faction || !isUnitAlive(target)) {
        return { state, error: 'Select an alive enemy unit.' };
      }
      applyForcedMoveAndCollisions(next, target.id, sourceHero.pos, { type: 'PULL', distanceIn: 3 });
      break;
    }
    case 'EMERGENCY_MEND': {
      const hero = resolveFriendlyHeroForInstant(next, faction, params?.targetUnitId, def.heroSourceId);
      if (!hero) return { state, error: `No alive ${meta.shortName} Hero.` };
      const damaged = hero.slots.find((s) => s.card?.condition === 'DAMAGED');
      if (damaged?.card) damaged.card.condition = 'INTACT';
      hero.coreHp = Math.min(hero.maxCoreHp, hero.coreHp + 2);
      next.vfxQueue.push(makeVfx('HEAL', hero.pos, '#22c55e', { label: def.name }));
      break;
    }
    default:
      break;
  }

  next.combatLog.unshift(
    makeLog(
      next.round,
      faction,
      'INSTANT',
      `${meta.shortName} played Instant: ${def.name} (-${def.momentumCost} M)`,
      def.description
    )
  );

  return { state: checkWinner(updateObjectiveControl(next)) };
}

export function endActivation(state: GameState): GameState {
  if (state.pendingDefense || state.pendingBreach || state.winner) return state;
  const next = cloneState(state);

  if (next.activeUnitId && next.units[next.activeUnitId]) {
    const unit = next.units[next.activeUnitId];
    unit.hasActivatedThisRound = true;
    unit.aimBonus = 0;
    if (unit.kind === 'HERO') {
      unit.swapsUsedThisActivation = 0;
      unit.minionSacrificeUsedThisActivation = false;
    } else {
      unit.hasAttackedThisActivation = false;
    }
  }

  const [fA, fB] = next.factionIds ?? (['VANGUARD', 'OUTRIDERS'] as [FactionId, FactionId]);
  const otherFaction: FactionId = next.activeFaction === fA ? fB : fA;
  const otherUnactivated = Object.values(next.units).filter(
    (u) => u.faction === otherFaction && isUnitAlive(u) && !u.hasActivatedThisRound
  );
  const currentUnactivated = Object.values(next.units).filter(
    (u) => u.faction === next.activeFaction && isUnitAlive(u) && !u.hasActivatedThisRound
  );

  if (otherUnactivated.length > 0) {
    next.activeFaction = otherFaction;
    next.activeUnitId = otherUnactivated[0].id;
    return next;
  }
  if (currentUnactivated.length > 0) {
    next.activeUnitId = currentUnactivated[0].id;
    return next;
  }

  return advanceRound(next);
}

export function advanceRound(state: GameState): GameState {
  const next = updateObjectiveControl(state);
  next.round += 1;

  const [fA, fB] = next.factionIds ?? (['VANGUARD', 'OUTRIDERS'] as [FactionId, FactionId]);

  next.momentum[fA] = (next.momentum[fA] ?? 0) + 1;
  next.momentum[fB] = (next.momentum[fB] ?? 0) + 1;

  let aObj = 0;
  let bObj = 0;
  for (const obj of next.objectives) {
    if (obj.controlledBy === fA) {
      aObj++;
      next.vp[fA] = (next.vp[fA] ?? 0) + 1;
      next.momentum[fA] += 1;
    } else if (obj.controlledBy === fB) {
      bObj++;
      next.vp[fB] = (next.vp[fB] ?? 0) + 1;
      next.momentum[fB] += 1;
    }
  }

  for (const unit of Object.values(next.units)) {
    unit.hasActivatedThisRound = false;
    unit.actionPips = unit.maxActionPips;
    unit.reactionAvailable = true;
    unit.aimBonus = 0;
    unit.statuses.paintedTurns = 0;
    unit.statuses.spottedTurns = 0;
    unit.statuses.weakenedTurns = 0;
    unit.statuses.smokeCoverTurns = 0;
    unit.statuses.suppressedTurns = 0;
    unit.statuses.attritionAccStacks = 0;
    unit.statuses.precisionBuffActive = false;
    unit.statuses.crossfireActive = false;
    unit.statuses.spotterUplinkBonus = false;
    unit.statuses.swarmSurgeActive = false;
    unit.statuses.overwatchPrecision = false;

    if (unit.kind === 'HERO') {
      unit.swapsUsedThisActivation = 0;
      unit.minionSacrificeUsedThisActivation = false;
      for (const s of unit.slots) {
        if (s.card) s.card.onCooldown = false;
      }
    } else {
      unit.hasAttackedThisActivation = false;
    }
  }

  if (next.decks[fA]) next.decks[fA] = drawHandToSize(next.decks[fA], 4);
  if (next.decks[fB]) next.decks[fB] = drawHandToSize(next.decks[fB], 4);

  const firstAliveA = Object.values(next.units).find(
    (u) => u.faction === fA && isUnitAlive(u)
  );
  const firstAliveB = Object.values(next.units).find(
    (u) => u.faction === fB && isUnitAlive(u)
  );
  next.activeFaction = firstAliveA ? fA : fB;
  next.activeUnitId = firstAliveA?.id ?? firstAliveB?.id ?? null;

  const metaA = getFactionMeta(next, fA);
  const metaB = getFactionMeta(next, fB);

  next.combatLog.unshift(
    makeLog(
      next.round,
      'SYSTEM',
      'INFO',
      `Round ${next.round} Begins! +1 Momentum each. Objectives scored: ${metaA.shortName} +${aObj} VP, ${metaB.shortName} +${bObj} VP.`
    )
  );

  return checkWinner(next);
}
