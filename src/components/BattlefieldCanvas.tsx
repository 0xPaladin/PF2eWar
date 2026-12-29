import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Maximize2, ZoomIn, ZoomOut, X } from 'lucide-react';
import { getFactionMeta, getGearCardMap, getInstantCardMap } from '../data/registry';
import { computeAttackPreview, AttackPreview } from '../sim/combat';
import {
  getDerivedHeroStats,
  getDerivedMinionStats,
  isMinionTethered,
  isUnitAlive,
} from '../sim/derivedStats';
import {
  computeSquadMovePositions,
  getBaseRadiusIn,
  getUnitCenterPositions,
  getUnitPrimaryPos,
  isValidPosition,
  vecDist,
} from '../sim/geometry';
import { PIXELS_PER_INCH, BOARD_WIDTH_IN, BOARD_HEIGHT_IN, Unit, Vec2, VfxEvent } from '../sim/types';
import { useGameStore } from '../store/gameStore';

interface ActiveVfx extends VfxEvent {
  bornAt: number;
}

export const BattlefieldCanvas: React.FC = () => {
  const {
    gameState,
    uiMode,
    selectedUnitId,
    activeWeaponKey,
    overclockArmed,
    moveUtilityContext,
    pendingInstantId,
    camera,
    setCamera,
    resetCamera,
    selectUnit,
    executeMoveTo,
    executeAttackOn,
    executeUtilityOnUnit,
    executeInstantOnUnit,
    cancelMode,
  } = useGameStore();

  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [hoverWorld, setHoverWorld] = useState<Vec2 | null>(null);
  const [hoveredUnitId, setHoveredUnitId] = useState<string | null>(null);
  const panDragRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    origCamX: number;
    origCamY: number;
    moved: boolean;
  } | null>(null);

  const activeVfxRef = useRef<ActiveVfx[]>([]);
  const seenVfxIdsRef = useRef<Set<string>>(new Set());

  const gearMap = getGearCardMap(gameState);
  const instantMap = getInstantCardMap(gameState);
  const [fIdA, fIdB] = gameState.factionIds ?? ['VANGUARD', 'OUTRIDERS'];

  // Sync new VFX from simulation state
  useEffect(() => {
    const now = performance.now();
    for (const v of gameState.vfxQueue) {
      if (!seenVfxIdsRef.current.has(v.id)) {
        seenVfxIdsRef.current.add(v.id);
        activeVfxRef.current.push({ ...v, bornAt: now });
      }
    }
  }, [gameState.vfxQueue]);

  // Fit board nicely on initial mount
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    resetCamera(el.clientWidth, el.clientHeight);
  }, [resetCamera]);

  const selectedUnit = selectedUnitId ? gameState.units[selectedUnitId] : null;

  const hoverAttackPreview: AttackPreview | null = useMemo(() => {
    if (uiMode !== 'ATTACK' || !selectedUnit || !activeWeaponKey || !hoveredUnitId) return null;
    const target = gameState.units[hoveredUnitId];
    if (!target || target.faction === selectedUnit.faction || !isUnitAlive(target)) return null;
    const cardInstance =
      selectedUnit.kind === 'HERO'
        ? selectedUnit.slots.find((s) => s.card?.instanceId === activeWeaponKey)?.card ?? null
        : null;
    return computeAttackPreview(
      selectedUnit,
      target,
      cardInstance,
      gameState,
      gearMap,
      overclockArmed
    );
  }, [uiMode, selectedUnit, activeWeaponKey, hoveredUnitId, gameState, gearMap, overclockArmed]);

  const screenToWorldInches = (clientX: number, clientY: number): Vec2 => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: (clientX - rect.left - camera.x) / (camera.zoom * PIXELS_PER_INCH),
      y: (clientY - rect.top - camera.y) / (camera.zoom * PIXELS_PER_INCH),
    };
  };

  const findUnitAtWorldPos = (world: Vec2): Unit | null => {
    for (const unit of Object.values(gameState.units)) {
      if (!isUnitAlive(unit)) continue;
      for (const pt of getUnitCenterPositions(unit)) {
        const r = getBaseRadiusIn(pt.size) + 0.15;
        if (vecDist(world, pt.pos) <= r) {
          return unit;
        }
      }
    }
    return null;
  };

  // Main render loop
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    let animId = 0;

    const renderFrame = () => {
      const width = container.clientWidth;
      const height = container.clientHeight;
      const dpr = window.devicePixelRatio || 1;
      if (canvas.width !== Math.floor(width * dpr) || canvas.height !== Math.floor(height * dpr)) {
        canvas.width = Math.floor(width * dpr);
        canvas.height = Math.floor(height * dpr);
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.save();
      ctx.scale(dpr, dpr);

      ctx.fillStyle = '#070b14';
      ctx.fillRect(0, 0, width, height);

      ctx.translate(camera.x, camera.y);
      ctx.scale(camera.zoom, camera.zoom);

      const boardW = BOARD_WIDTH_IN * PIXELS_PER_INCH;
      const boardH = BOARD_HEIGHT_IN * PIXELS_PER_INCH;

      ctx.fillStyle = '#111827';
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 2;
      ctx.fillRect(0, 0, boardW, boardH);
      ctx.strokeRect(0, 0, boardW, boardH);

      for (let ix = 1; ix < BOARD_WIDTH_IN; ix++) {
        ctx.beginPath();
        ctx.moveTo(ix * PIXELS_PER_INCH, 0);
        ctx.lineTo(ix * PIXELS_PER_INCH, boardH);
        ctx.strokeStyle = ix % 6 === 0 ? 'rgba(148, 163, 184, 0.16)' : 'rgba(148, 163, 184, 0.055)';
        ctx.lineWidth = ix % 6 === 0 ? 1 : 0.75;
        ctx.stroke();
      }
      for (let iy = 1; iy < BOARD_HEIGHT_IN; iy++) {
        ctx.beginPath();
        ctx.moveTo(0, iy * PIXELS_PER_INCH);
        ctx.lineTo(boardW, iy * PIXELS_PER_INCH);
        ctx.strokeStyle = iy % 6 === 0 ? 'rgba(148, 163, 184, 0.16)' : 'rgba(148, 163, 184, 0.055)';
        ctx.lineWidth = iy % 6 === 0 ? 1 : 0.75;
        ctx.stroke();
      }

      ctx.fillStyle = 'rgba(56, 189, 248, 0.04)';
      ctx.fillRect(0, 0, 7 * PIXELS_PER_INCH, boardH);
      ctx.fillStyle = 'rgba(34, 197, 94, 0.04)';
      ctx.fillRect((BOARD_WIDTH_IN - 7) * PIXELS_PER_INCH, 0, 7 * PIXELS_PER_INCH, boardH);

      // Objectives
      for (const obj of gameState.objectives) {
        const cx = obj.pos.x * PIXELS_PER_INCH;
        const cy = obj.pos.y * PIXELS_PER_INCH;
        const r = obj.radiusIn * PIXELS_PER_INCH;

        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        if (obj.controlledBy === fIdA) {
          ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
          ctx.strokeStyle = getFactionMeta(gameState, fIdA).colorHex ?? 'rgba(56, 189, 248, 0.8)';
        } else if (obj.controlledBy === fIdB) {
          ctx.fillStyle = 'rgba(34, 197, 94, 0.14)';
          ctx.strokeStyle = getFactionMeta(gameState, fIdB).colorHex ?? 'rgba(34, 197, 94, 0.8)';
        } else {
          ctx.fillStyle = 'rgba(148, 163, 184, 0.08)';
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
        }
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 4]);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = '#cbd5e1';
        ctx.font = '600 9px Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(obj.name.toUpperCase(), cx, cy + r + 11);
      }

      // Terrain Polygons
      for (const poly of gameState.terrain) {
        if (poly.points.length < 3) continue;
        ctx.beginPath();
        ctx.moveTo(poly.points[0].x * PIXELS_PER_INCH, poly.points[0].y * PIXELS_PER_INCH);
        for (let i = 1; i < poly.points.length; i++) {
          ctx.lineTo(poly.points[i].x * PIXELS_PER_INCH, poly.points[i].y * PIXELS_PER_INCH);
        }
        ctx.closePath();

        if (poly.type === 'BLOCKING') {
          ctx.fillStyle = '#1e293b';
          ctx.strokeStyle = '#64748b';
          ctx.lineWidth = 2;
          ctx.fill();
          ctx.stroke();
        } else if (poly.type === 'HEAVY') {
          ctx.fillStyle = 'rgba(217, 119, 6, 0.18)';
          ctx.strokeStyle = 'rgba(245, 158, 11, 0.75)';
          ctx.lineWidth = 2;
          ctx.fill();
          ctx.stroke();
        } else {
          ctx.fillStyle = 'rgba(148, 163, 184, 0.14)';
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.65)';
          ctx.lineWidth = 1.5;
          ctx.setLineDash([5, 4]);
          ctx.fill();
          ctx.stroke();
          ctx.setLineDash([]);
        }

        const cx =
          (poly.points.reduce((a, p) => a + p.x, 0) / poly.points.length) * PIXELS_PER_INCH;
        const cy =
          (poly.points.reduce((a, p) => a + p.y, 0) / poly.points.length) * PIXELS_PER_INCH;
        ctx.fillStyle =
          poly.type === 'BLOCKING'
            ? '#94a3b8'
            : poly.type === 'HEAVY'
            ? '#fbbf24'
            : '#cbd5e1';
        ctx.font = '700 9px Inter, sans-serif';
        ctx.textAlign = 'center';
        const tag =
          poly.type === 'BLOCKING'
            ? 'BLOCKING'
            : poly.type === 'HEAVY'
            ? 'HEAVY +4'
            : 'LIGHT +2';
        ctx.fillText(tag, cx, cy + 3);
      }

      // Tether lines
      for (const unit of Object.values(gameState.units)) {
        if (unit.kind !== 'MINION' || !isUnitAlive(unit)) continue;
        const hero = gameState.units[unit.bondedHeroId];
        if (!hero || hero.kind !== 'HERO' || !isUnitAlive(hero)) continue;
        const tethered = isMinionTethered(unit, gameState);
        const centroid = getUnitPrimaryPos(unit);
        ctx.beginPath();
        ctx.moveTo(hero.pos.x * PIXELS_PER_INCH, hero.pos.y * PIXELS_PER_INCH);
        ctx.lineTo(centroid.x * PIXELS_PER_INCH, centroid.y * PIXELS_PER_INCH);
        ctx.strokeStyle = tethered
          ? unit.faction === fIdA
            ? 'rgba(56, 189, 248, 0.28)'
            : 'rgba(52, 211, 153, 0.28)'
          : 'rgba(100, 116, 139, 0.12)';
        ctx.lineWidth = tethered ? 1.5 : 1;
        ctx.setLineDash([4, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // MOVE MODE Overlay
      if (uiMode === 'MOVE' && selectedUnit && isUnitAlive(selectedUnit)) {
        const origin = getUnitPrimaryPos(selectedUnit);
        const maxDist = moveUtilityContext
          ? moveUtilityContext.maxRangeIn
          : selectedUnit.kind === 'HERO'
          ? getDerivedHeroStats(selectedUnit, gameState, gearMap).effectiveSpeedIn
          : getDerivedMinionStats(selectedUnit, gameState).effectiveSpeedIn;

        ctx.beginPath();
        ctx.arc(
          origin.x * PIXELS_PER_INCH,
          origin.y * PIXELS_PER_INCH,
          maxDist * PIXELS_PER_INCH,
          0,
          Math.PI * 2
        );
        ctx.fillStyle = 'rgba(56, 189, 248, 0.08)';
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.6)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([6, 4]);
        ctx.fill();
        ctx.stroke();
        ctx.setLineDash([]);

        if (hoverWorld) {
          const dist = vecDist(origin, hoverWorld);
          const inRange = dist <= maxDist + 0.05;
          let posValid = false;
          if (selectedUnit.kind === 'HERO') {
            posValid = isValidPosition(
              hoverWorld,
              selectedUnit.size,
              selectedUnit.id,
              gameState,
              Boolean(moveUtilityContext?.ignoreTerrain)
            ).valid;
          } else {
            posValid = computeSquadMovePositions(selectedUnit, hoverWorld, gameState).valid;
          }
          const ok = inRange && posValid;
          const ghostColor = ok ? '#38bdf8' : '#f43f5e';

          ctx.beginPath();
          ctx.moveTo(origin.x * PIXELS_PER_INCH, origin.y * PIXELS_PER_INCH);
          ctx.lineTo(hoverWorld.x * PIXELS_PER_INCH, hoverWorld.y * PIXELS_PER_INCH);
          ctx.strokeStyle = ghostColor;
          ctx.lineWidth = 2;
          ctx.stroke();

          const r = getBaseRadiusIn(selectedUnit.size) * PIXELS_PER_INCH;
          ctx.beginPath();
          ctx.arc(hoverWorld.x * PIXELS_PER_INCH, hoverWorld.y * PIXELS_PER_INCH, r, 0, Math.PI * 2);
          ctx.fillStyle = ok ? 'rgba(56, 189, 248, 0.22)' : 'rgba(244, 63, 94, 0.22)';
          ctx.strokeStyle = ghostColor;
          ctx.lineWidth = 2;
          ctx.fill();
          ctx.stroke();

          const label = ok ? `${dist.toFixed(1)}"` : `${dist.toFixed(1)}" INVALID`;
          ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
          ctx.fillRect(
            hoverWorld.x * PIXELS_PER_INCH - 34,
            hoverWorld.y * PIXELS_PER_INCH - r - 22,
            68,
            16
          );
          ctx.fillStyle = ghostColor;
          ctx.font = '700 10px monospace';
          ctx.textAlign = 'center';
          ctx.fillText(
            label,
            hoverWorld.x * PIXELS_PER_INCH,
            hoverWorld.y * PIXELS_PER_INCH - r - 11
          );
        }
      }

      // ATTACK / UTILITY RANGE Overlay
      if ((uiMode === 'ATTACK' || uiMode === 'UTILITY_TARGET') && selectedUnit && isUnitAlive(selectedUnit)) {
        const origin = getUnitPrimaryPos(selectedUnit);
        let rangeIn = 2;
        if (selectedUnit.kind === 'MINION') rangeIn = selectedUnit.rangeIn;
        else if (activeWeaponKey) {
          const card = selectedUnit.slots.find((s) => s.card?.instanceId === activeWeaponKey)?.card;
          const def = card ? gearMap[card.defId] : null;
          if (def) rangeIn = def.rangeIn;
        }

        ctx.beginPath();
        ctx.arc(
          origin.x * PIXELS_PER_INCH,
          origin.y * PIXELS_PER_INCH,
          rangeIn * PIXELS_PER_INCH,
          0,
          Math.PI * 2
        );
        ctx.fillStyle = 'rgba(244, 63, 94, 0.05)';
        ctx.strokeStyle = 'rgba(244, 63, 94, 0.55)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([6, 4]);
        ctx.fill();
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Draw all Minion Squads & Heroes
      for (const unit of Object.values(gameState.units)) {
        if (!isUnitAlive(unit)) continue;
        const isSel = selectedUnitId === unit.id;
        const isTurnUnit = gameState.activeUnitId === unit.id;
        const isSideA = unit.faction === fIdA;
        const baseFill = isSideA ? '#0c4a6e' : '#064e3b';
        const baseStroke =
          getFactionMeta(gameState, unit.faction).colorHex ?? (isSideA ? '#38bdf8' : '#34d399');

        if (unit.kind === 'MINION') {
          const alive = unit.models.filter((m) => m.alive);
          const r = getBaseRadiusIn(1) * PIXELS_PER_INCH;
          alive.forEach((m, idx) => {
            const mx = m.pos.x * PIXELS_PER_INCH;
            const my = m.pos.y * PIXELS_PER_INCH;
            if (isSel) {
              ctx.beginPath();
              ctx.arc(mx, my, r + 4, 0, Math.PI * 2);
              ctx.strokeStyle = '#facc15';
              ctx.lineWidth = 2;
              ctx.stroke();
            }
            ctx.beginPath();
            ctx.arc(mx, my, r, 0, Math.PI * 2);
            ctx.fillStyle = baseFill;
            ctx.strokeStyle = baseStroke;
            ctx.lineWidth = 2;
            ctx.fill();
            ctx.stroke();

            ctx.fillStyle = '#f8fafc';
            ctx.font = '700 9px monospace';
            ctx.textAlign = 'center';
            ctx.fillText(`${unit.callsignPrefix}${idx + 1}`, mx, my + 3);
          });

          const c = getUnitPrimaryPos(unit);
          const cx = c.x * PIXELS_PER_INCH;
          const cy = c.y * PIXELS_PER_INCH + r + 14;
          const segCount = unit.maxModels;
          const segW = 14;
          const totalW = segCount * segW + (segCount - 1) * 2;
          let sx = cx - totalW / 2;

          ctx.fillStyle = 'rgba(2, 6, 23, 0.85)';
          ctx.fillRect(sx - 2, cy - 2, totalW + 4, 9);

          for (let i = 0; i < segCount; i++) {
            const segMin = i * unit.hpPerModel;
            const segHp = Math.max(0, Math.min(unit.hpPerModel, unit.currentSquadHp - segMin));
            const ratio = segHp / unit.hpPerModel;
            ctx.fillStyle = '#1e293b';
            ctx.fillRect(sx, cy, segW, 5);
            if (ratio > 0) {
              ctx.fillStyle = baseStroke;
              ctx.fillRect(sx, cy, segW * ratio, 5);
            }
            sx += segW + 2;
          }
        } else {
          const hx = unit.pos.x * PIXELS_PER_INCH;
          const hy = unit.pos.y * PIXELS_PER_INCH;
          const r = getBaseRadiusIn(unit.size) * PIXELS_PER_INCH;

          if (isSel || isTurnUnit) {
            ctx.beginPath();
            ctx.arc(hx, hy, r + 5, 0, Math.PI * 2);
            ctx.strokeStyle = isSel ? '#facc15' : '#f59e0b';
            ctx.lineWidth = isSel ? 2.5 : 1.5;
            ctx.stroke();
          }

          ctx.beginPath();
          ctx.arc(hx, hy, r, 0, Math.PI * 2);
          ctx.fillStyle = baseFill;
          ctx.strokeStyle = baseStroke;
          ctx.lineWidth = 2.5;
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = '#f8fafc';
          ctx.font = '800 10px Inter, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(unit.callsign, hx, hy + 3);

          const barW = 40;
          const bx = hx - barW / 2;
          const by = hy + r + 5;
          ctx.fillStyle = 'rgba(2, 6, 23, 0.9)';
          ctx.fillRect(bx - 1, by - 1, barW + 2, 7);
          ctx.fillStyle = '#1e293b';
          ctx.fillRect(bx, by, barW, 5);
          const hpRatio = Math.max(0, unit.coreHp / unit.maxCoreHp);
          ctx.fillStyle = hpRatio > 0.5 ? baseStroke : hpRatio > 0.25 ? '#f59e0b' : '#ef4444';
          ctx.fillRect(bx, by, barW * hpRatio, 5);

          const pipSize = 7;
          const pipGap = 3;
          const pipsW = unit.slots.length * pipSize + (unit.slots.length - 1) * pipGap;
          let px = hx - pipsW / 2;
          const py = by + 8;
          for (const slot of unit.slots) {
            ctx.fillStyle = !slot.card
              ? '#334155'
              : slot.card.condition === 'INTACT'
              ? '#22c55e'
              : slot.card.condition === 'DAMAGED'
              ? '#f59e0b'
              : '#ef4444';
            ctx.fillRect(px, py, pipSize, 4);
            px += pipSize + pipGap;
          }
        }
      }

      if (hoverAttackPreview) {
        for (const ray of hoverAttackPreview.los.rays) {
          ctx.beginPath();
          ctx.moveTo(ray.from.x * PIXELS_PER_INCH, ray.from.y * PIXELS_PER_INCH);
          ctx.lineTo(ray.to.x * PIXELS_PER_INCH, ray.to.y * PIXELS_PER_INCH);
          ctx.strokeStyle =
            ray.hit === 'BLOCKED'
              ? '#ef4444'
              : ray.hit === 'HEAVY'
              ? '#f97316'
              : ray.hit === 'LIGHT'
              ? '#facc15'
              : '#22c55e';
          ctx.lineWidth = 1.6;
          ctx.stroke();
        }

        const tx = hoverAttackPreview.targetPos.x * PIXELS_PER_INCH;
        const ty = hoverAttackPreview.targetPos.y * PIXELS_PER_INCH - 38;
        const pillText = !hoverAttackPreview.valid
          ? hoverAttackPreview.reason ?? 'INVALID'
          : `+${hoverAttackPreview.attackMod} vs DEF ${hoverAttackPreview.targetTotalDef} (${hoverAttackPreview.los.cover}) · Hit ${hoverAttackPreview.anyHitPct}% · Crit ${hoverAttackPreview.breachCritPct}%`;
        ctx.font = '700 10px Inter, sans-serif';
        const tw = ctx.measureText(pillText).width + 14;
        ctx.fillStyle = 'rgba(2, 6, 23, 0.94)';
        ctx.strokeStyle = hoverAttackPreview.valid ? '#38bdf8' : '#ef4444';
        ctx.lineWidth = 1.5;
        ctx.fillRect(tx - tw / 2, ty - 14, tw, 20);
        ctx.strokeRect(tx - tw / 2, ty - 14, tw, 20);
        ctx.fillStyle = hoverAttackPreview.valid ? '#f8fafc' : '#fca5a5';
        ctx.textAlign = 'center';
        ctx.fillText(pillText, tx, ty - 1);
      }

      const now = performance.now();
      activeVfxRef.current = activeVfxRef.current.filter((v) => now - v.bornAt < 1100);
      for (const v of activeVfxRef.current) {
        const progress = (now - v.bornAt) / 1100;
        const alpha = 1 - progress;
        ctx.save();
        ctx.globalAlpha = alpha;
        if (v.kind === 'SHOT' && v.from) {
          ctx.beginPath();
          ctx.moveTo(v.from.x * PIXELS_PER_INCH, v.from.y * PIXELS_PER_INCH);
          ctx.lineTo(v.to.x * PIXELS_PER_INCH, v.to.y * PIXELS_PER_INCH);
          ctx.strokeStyle = v.color;
          ctx.lineWidth = 3 * (1 - progress * 0.5);
          ctx.stroke();
        } else if (v.kind === 'AREA_BURST') {
          const r = (v.radiusIn ?? 3) * PIXELS_PER_INCH * (0.4 + 0.6 * progress);
          ctx.beginPath();
          ctx.arc(v.to.x * PIXELS_PER_INCH, v.to.y * PIXELS_PER_INCH, r, 0, Math.PI * 2);
          ctx.strokeStyle = v.color;
          ctx.lineWidth = 2.5;
          ctx.stroke();
        }
        if (v.label) {
          ctx.font = '700 11px Inter, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillStyle = v.color;
          ctx.fillText(
            v.label,
            v.to.x * PIXELS_PER_INCH,
            v.to.y * PIXELS_PER_INCH - 22 - progress * 24
          );
        }
        ctx.restore();
      }

      ctx.restore();

      if (activeVfxRef.current.length > 0) {
        animId = requestAnimationFrame(renderFrame);
      }
    };

    renderFrame();
    return () => {
      if (animId) cancelAnimationFrame(animId);
    };
  }, [
    gameState,
    gearMap,
    fIdA,
    fIdB,
    uiMode,
    selectedUnitId,
    selectedUnit,
    activeWeaponKey,
    moveUtilityContext,
    camera,
    hoverWorld,
    hoverAttackPreview,
  ]);

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (e.button === 1 || e.button === 2 || uiMode === 'IDLE') {
      panDragRef.current = {
        active: true,
        startX: e.clientX,
        startY: e.clientY,
        origCamX: camera.x,
        origCamY: camera.y,
        moved: false,
      };
    }
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (panDragRef.current?.active) {
      const dx = e.clientX - panDragRef.current.startX;
      const dy = e.clientY - panDragRef.current.startY;
      if (Math.hypot(dx, dy) > 5) {
        panDragRef.current.moved = true;
        setCamera((prev) => ({
          ...prev,
          x: panDragRef.current!.origCamX + dx,
          y: panDragRef.current!.origCamY + dy,
        }));
      }
    }
    const world = screenToWorldInches(e.clientX, e.clientY);
    setHoverWorld(world);
    const hitUnit = findUnitAtWorldPos(world);
    setHoveredUnitId(hitUnit?.id ?? null);
  };

  const handleMouseUp = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const wasMovedPan = panDragRef.current?.moved ?? false;
    panDragRef.current = null;
    if (wasMovedPan || e.button !== 0) return;

    const world = screenToWorldInches(e.clientX, e.clientY);
    const hitUnit = findUnitAtWorldPos(world);

    if (uiMode === 'MOVE') {
      executeMoveTo(world);
      return;
    }
    if (uiMode === 'ATTACK') {
      if (hitUnit) executeAttackOn(hitUnit.id);
      return;
    }
    if (uiMode === 'UTILITY_TARGET') {
      if (hitUnit) executeUtilityOnUnit(hitUnit.id);
      return;
    }
    if (uiMode === 'INSTANT_TARGET') {
      if (hitUnit) executeInstantOnUnit(hitUnit.id);
      return;
    }

    if (hitUnit) {
      selectUnit(hitUnit.id);
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const factor = e.deltaY < 0 ? 1.12 : 0.89;

    setCamera((prev) => {
      const nextZoom = Math.max(0.45, Math.min(2.4, prev.zoom * factor));
      const scale = nextZoom / prev.zoom;
      return {
        zoom: nextZoom,
        x: mx - (mx - prev.x) * scale,
        y: my - (my - prev.y) * scale,
      };
    });
  };

  const modeBanner = useMemo(() => {
    if (uiMode === 'MOVE') {
      return moveUtilityContext
        ? 'SPECIAL MOVE: Click destination within glowing ring (Esc to cancel)'
        : 'MOVE MODE: Click within cyan circle to move (1 ◆) · Esc to cancel';
    }
    if (uiMode === 'ATTACK') {
      return 'ATTACK MODE: Hover enemy to inspect LoS & 2d10 Hit/Crit odds, click to fire';
    }
    if (uiMode === 'UTILITY_TARGET') {
      return 'UTILITY TARGETING: Click a valid unit on the board';
    }
    if (uiMode === 'SWAP') {
      return 'BACKPACK SWAP: Click a highlighted compatible Equipped Slot in the tray below';
    }
    if (uiMode === 'MINION_SACRIFICE') {
      return 'MINION SACRIFICE: Click a DAMAGED card in the tray below to consume 1 tethered Minion & restore it';
    }
    if (uiMode === 'INSTANT_TARGET' && pendingInstantId) {
      const def = instantMap[pendingInstantId];
      return `INSTANT TARGET (${def?.name}): Click target unit on the board`;
    }
    return null;
  }, [uiMode, moveUtilityContext, pendingInstantId, instantMap]);

  return (
    <div
      ref={containerRef}
      className="relative flex-1 overflow-hidden bg-slate-950"
      onContextMenu={(e) => e.preventDefault()}
    >
      <canvas
        ref={canvasRef}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onWheel={handleWheel}
        className={`w-full h-full block ${
          uiMode === 'MOVE' || uiMode === 'ATTACK' || uiMode === 'UTILITY_TARGET' || uiMode === 'INSTANT_TARGET'
            ? 'cursor-crosshair'
            : 'cursor-grab active:cursor-grabbing'
        }`}
      />

      {modeBanner && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-slate-900/95 border border-sky-400/70 shadow-lg text-xs font-semibold text-sky-100 z-10">
          <span>{modeBanner}</span>
          <button
            onClick={cancelMode}
            className="p-0.5 rounded-full hover:bg-slate-700 text-slate-300 cursor-pointer"
            title="Cancel (Esc)"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="absolute top-3 right-3 flex flex-col gap-1 z-10">
        <button
          onClick={() =>
            setCamera((p) => ({ ...p, zoom: Math.min(2.4, p.zoom * 1.15) }))
          }
          className="p-1.5 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-700 text-slate-200 cursor-pointer"
          title="Zoom In"
        >
          <ZoomIn className="w-4 h-4" />
        </button>
        <button
          onClick={() =>
            setCamera((p) => ({ ...p, zoom: Math.max(0.45, p.zoom * 0.87) }))
          }
          className="p-1.5 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-700 text-slate-200 cursor-pointer"
          title="Zoom Out"
        >
          <ZoomOut className="w-4 h-4" />
        </button>
        <button
          onClick={() => {
            if (containerRef.current) {
              resetCamera(containerRef.current.clientWidth, containerRef.current.clientHeight);
            }
          }}
          className="p-1.5 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-700 text-slate-200 cursor-pointer"
          title="Fit Battlefield"
        >
          <Maximize2 className="w-4 h-4" />
        </button>
      </div>

      <div className="absolute bottom-2 left-3 px-2.5 py-1 rounded bg-slate-900/80 border border-slate-800 text-[10px] text-slate-400 pointer-events-none">
        Click unit to select · Drag/Right-click to pan · Scroll to zoom · Scale: 1&quot; = 24px
      </div>
    </div>
  );
};
