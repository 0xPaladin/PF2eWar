import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  Crosshair,
  Dices,
  Flag,
  MousePointer,
  Package,
  PenTool,
  Play,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { evaluateLineOfSight, minDistanceToPolygon, pointInPolygon, vecDist } from '../../sim/geometry';
import {
  generateProceduralScenario,
  isDungeonMapArchetype,
  MapArchetype,
  MapDensity,
  MapSymmetry,
  mirrorPolygon,
} from '../../sim/mapGenerator';
import {
  BOARD_HEIGHT_IN,
  BOARD_WIDTH_IN,
  ObjectiveMarker,
  PIXELS_PER_INCH,
  ScenarioDef,
  TerrainPolygon,
  Vec2,
} from '../../sim/types';
import { useContentStore } from '../../store/contentStore';
import { useGameStore } from '../../store/gameStore';

type MapTool = 'SELECT' | 'BOX' | 'POLY' | 'OBJECTIVE' | 'LOS_TEST';

export const MapMakerView: React.FC = () => {
  const {
    factions,
    scenarios,
    activeScenarioId,
    matchFactionAId,
    matchFactionBId,
    setActiveScenario,
    upsertScenario,
    deleteScenario,
  } = useContentStore();
  const { launchCustomMatch, setExportModalOpen, showToast } = useGameStore();

  const scenario = scenarios.find((s) => s.id === activeScenarioId) ?? scenarios[0];

  const [tool, setTool] = useState<MapTool>('SELECT');
  const [drawTerrainType, setDrawTerrainType] = useState<TerrainPolygon['type']>('HEAVY');
  const [snapIn, setSnapIn] = useState<number>(0.5);
  const [symmetryLock, setSymmetryLock] = useState<MapSymmetry>('ROTATIONAL_180');

  const [selectedPolyId, setSelectedPolyId] = useState<string | null>(null);
  const [selectedObjId, setSelectedObjId] = useState<string | null>(null);

  // Drawing states
  const [boxStart, setBoxStart] = useState<Vec2 | null>(null);
  const [boxCurrent, setBoxCurrent] = useState<Vec2 | null>(null);
  const [polyDraft, setPolyDraft] = useState<Vec2[]>([]);
  const [hoverWorld, setHoverWorld] = useState<Vec2 | null>(null);

  // LoS Ray Tester states
  const [losAttacker, setLosAttacker] = useState<Vec2>({ x: 8, y: 12 });
  const [losDefender, setLosDefender] = useState<Vec2>({ x: 24, y: 12 });
  const [losDefSize, setLosDefSize] = useState<1 | 2 | 3>(2);

  // Procedural generator states
  const [procSeed, setProcSeed] = useState('sector-alpha-42');
  const [procArchetype, setProcArchetype] = useState<MapArchetype>('CROSSFIRE_OVERPASS');
  const [procDensity, setProcDensity] = useState<MapDensity>('STANDARD');
  const [procSymmetry, setProcSymmetry] = useState<MapSymmetry>('ROTATIONAL_180');
  const [procObjectives, setProcObjectives] = useState<1 | 3 | 5>(3);
  const [procDeployZones, setProcDeployZones] = useState(true);
  const [procDeployWidth, setProcDeployWidth] = useState(7);
  const isDungeonArchetype = isDungeonMapArchetype(procArchetype);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [viewScale, setViewScale] = useState<{ scale: number; ox: number; oy: number }>({
    scale: 1,
    ox: 20,
    oy: 20,
  });

  const dragRef = useRef<{
    kind: 'VERTEX' | 'POLY' | 'OBJ' | 'LOS_ATK' | 'LOS_DEF';
    id: string;
    vertexIdx?: number;
    lastWorld: Vec2;
  } | null>(null);

  const selectedPoly = scenario.terrain.find((t) => t.id === selectedPolyId) ?? null;
  const selectedObj = scenario.objectives.find((o) => o.id === selectedObjId) ?? null;

  const snapCoord = (v: number): number => {
    if (snapIn <= 0) return Number(v.toFixed(2));
    return Number((Math.round(v / snapIn) * snapIn).toFixed(2));
  };

  const snapVec = (v: Vec2): Vec2 => ({
    x: Math.max(0.5, Math.min(scenario.widthIn - 0.5, snapCoord(v.x))),
    y: Math.max(0.5, Math.min(scenario.heightIn - 0.5, snapCoord(v.y))),
  });

  const losPreview = useMemo(() => {
    if (tool !== 'LOS_TEST') return null;
    return evaluateLineOfSight(losAttacker, losDefender, losDefSize, scenario.terrain);
  }, [tool, losAttacker, losDefender, losDefSize, scenario.terrain]);

  // Fit board inside editor container
  useEffect(() => {
    const updateFit = () => {
      const el = containerRef.current;
      if (!el) return;
      const pad = 28;
      const boardW = scenario.widthIn * PIXELS_PER_INCH;
      const boardH = scenario.heightIn * PIXELS_PER_INCH;
      const sx = (el.clientWidth - pad * 2) / boardW;
      const sy = (el.clientHeight - pad * 2) / boardH;
      const scale = Math.max(0.45, Math.min(1.5, Math.min(sx, sy)));
      const ox = Math.round((el.clientWidth - boardW * scale) / 2);
      const oy = Math.round((el.clientHeight - boardH * scale) / 2);
      setViewScale({ scale, ox, oy });
    };
    updateFit();
    window.addEventListener('resize', updateFit);
    return () => window.removeEventListener('resize', updateFit);
  }, [scenario.widthIn, scenario.heightIn]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) {
        return;
      }
      const k = e.key.toLowerCase();
      if (k === 'v') setTool('SELECT');
      else if (k === 'r') setTool('BOX');
      else if (k === 'p') setTool('POLY');
      else if (k === 'o') setTool('OBJECTIVE');
      else if (k === 'l') setTool('LOS_TEST');
      else if (e.key === 'Escape') {
        setPolyDraft([]);
        setBoxStart(null);
        setBoxCurrent(null);
      } else if (e.key === 'Enter' && tool === 'POLY' && polyDraft.length >= 3) {
        commitPolygon(polyDraft);
        setPolyDraft([]);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const screenToWorld = (clientX: number, clientY: number): Vec2 => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: (clientX - rect.left - viewScale.ox) / (viewScale.scale * PIXELS_PER_INCH),
      y: (clientY - rect.top - viewScale.oy) / (viewScale.scale * PIXELS_PER_INCH),
    };
  };

  const commitPolygon = (points: Vec2[]) => {
    if (points.length < 3) return;
    const id = `poly_${Date.now().toString(36).slice(-5)}`;
    const newPoly: TerrainPolygon = {
      id,
      name: `${drawTerrainType === 'BLOCKING' ? 'Blocking Wall' : drawTerrainType === 'HEAVY' ? 'Heavy Cover' : 'Light Cover'}`,
      type: drawTerrainType,
      points,
    };
    const additions: TerrainPolygon[] = [newPoly];
    const mirrored = mirrorPolygon(newPoly, symmetryLock, scenario.widthIn, scenario.heightIn);
    if (mirrored) additions.push(mirrored);

    upsertScenario({
      ...scenario,
      terrain: [...scenario.terrain, ...additions],
    });
    setSelectedPolyId(newPoly.id);
    setSelectedObjId(null);
  };

  // Render editor canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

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

    ctx.translate(viewScale.ox, viewScale.oy);
    ctx.scale(viewScale.scale, viewScale.scale);

    const bw = scenario.widthIn * PIXELS_PER_INCH;
    const bh = scenario.heightIn * PIXELS_PER_INCH;

    ctx.fillStyle = '#111827';
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 2;
    ctx.fillRect(0, 0, bw, bh);
    ctx.strokeRect(0, 0, bw, bh);

    // Grid lines
    for (let x = 1; x < scenario.widthIn; x++) {
      ctx.beginPath();
      ctx.moveTo(x * PIXELS_PER_INCH, 0);
      ctx.lineTo(x * PIXELS_PER_INCH, bh);
      ctx.strokeStyle = x % 6 === 0 ? 'rgba(148,163,184,0.2)' : 'rgba(148,163,184,0.06)';
      ctx.lineWidth = x % 6 === 0 ? 1 : 0.75;
      ctx.stroke();
    }
    for (let y = 1; y < scenario.heightIn; y++) {
      ctx.beginPath();
      ctx.moveTo(0, y * PIXELS_PER_INCH);
      ctx.lineTo(bw, y * PIXELS_PER_INCH);
      ctx.strokeStyle = y % 6 === 0 ? 'rgba(148,163,184,0.2)' : 'rgba(148,163,184,0.06)';
      ctx.lineWidth = y % 6 === 0 ? 1 : 0.75;
      ctx.stroke();
    }

    // Deployment Zones (optional)
    if (scenario.deployZoneWidthIn && scenario.deployZoneWidthIn > 0) {
      const dzPx = scenario.deployZoneWidthIn * PIXELS_PER_INCH;
      ctx.fillStyle = 'rgba(56, 189, 248, 0.06)';
      ctx.fillRect(0, 0, dzPx, bh);
      ctx.fillStyle = 'rgba(34, 197, 94, 0.06)';
      ctx.fillRect(bw - dzPx, 0, dzPx, bh);
    }

    // Center symmetry guide
    ctx.beginPath();
    ctx.moveTo(bw / 2, 0);
    ctx.lineTo(bw / 2, bh);
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.12)';
    ctx.setLineDash([4, 6]);
    ctx.stroke();
    ctx.setLineDash([]);

    // Objectives
    for (const obj of scenario.objectives) {
      const cx = obj.pos.x * PIXELS_PER_INCH;
      const cy = obj.pos.y * PIXELS_PER_INCH;
      const r = obj.radiusIn * PIXELS_PER_INCH;
      const isSel = selectedObjId === obj.id;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = isSel ? 'rgba(250, 204, 21, 0.2)' : 'rgba(148, 163, 184, 0.1)';
      ctx.strokeStyle = isSel ? '#facc15' : '#94a3b8';
      ctx.lineWidth = isSel ? 2.5 : 1.8;
      ctx.setLineDash([5, 4]);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '700 9px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(obj.name.toUpperCase(), cx, cy + 3);
    }

    // Terrain Polygons
    for (const poly of scenario.terrain) {
      if (poly.points.length < 3) continue;
      const isSel = selectedPolyId === poly.id;
      ctx.beginPath();
      ctx.moveTo(poly.points[0].x * PIXELS_PER_INCH, poly.points[0].y * PIXELS_PER_INCH);
      for (let i = 1; i < poly.points.length; i++) {
        ctx.lineTo(poly.points[i].x * PIXELS_PER_INCH, poly.points[i].y * PIXELS_PER_INCH);
      }
      ctx.closePath();

      if (poly.type === 'BLOCKING') {
        ctx.fillStyle = '#1e293b';
        ctx.strokeStyle = isSel ? '#facc15' : '#64748b';
      } else if (poly.type === 'HEAVY') {
        ctx.fillStyle = 'rgba(217, 119, 6, 0.22)';
        ctx.strokeStyle = isSel ? '#facc15' : 'rgba(245, 158, 11, 0.85)';
      } else {
        ctx.fillStyle = 'rgba(148, 163, 184, 0.16)';
        ctx.strokeStyle = isSel ? '#facc15' : 'rgba(148, 163, 184, 0.7)';
      }
      ctx.lineWidth = isSel ? 2.8 : 1.8;
      ctx.fill();
      ctx.stroke();

      const cx = (poly.points.reduce((a, p) => a + p.x, 0) / poly.points.length) * PIXELS_PER_INCH;
      const cy = (poly.points.reduce((a, p) => a + p.y, 0) / poly.points.length) * PIXELS_PER_INCH;
      ctx.fillStyle = isSel ? '#fef08a' : '#cbd5e1';
      ctx.font = '700 9px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(poly.type, cx, cy + 3);

      if (isSel) {
        for (const pt of poly.points) {
          ctx.beginPath();
          ctx.arc(pt.x * PIXELS_PER_INCH, pt.y * PIXELS_PER_INCH, 5, 0, Math.PI * 2);
          ctx.fillStyle = '#facc15';
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 1.5;
          ctx.fill();
          ctx.stroke();
        }
      }
    }

    // Box drawing preview
    if (tool === 'BOX' && boxStart && boxCurrent) {
      const x1 = Math.min(boxStart.x, boxCurrent.x) * PIXELS_PER_INCH;
      const y1 = Math.min(boxStart.y, boxCurrent.y) * PIXELS_PER_INCH;
      const w = Math.abs(boxCurrent.x - boxStart.x) * PIXELS_PER_INCH;
      const h = Math.abs(boxCurrent.y - boxStart.y) * PIXELS_PER_INCH;
      ctx.fillStyle = 'rgba(56, 189, 248, 0.2)';
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2;
      ctx.fillRect(x1, y1, w, h);
      ctx.strokeRect(x1, y1, w, h);
    }

    // Draft polygon preview
    if (tool === 'POLY' && polyDraft.length > 0) {
      ctx.beginPath();
      ctx.moveTo(polyDraft[0].x * PIXELS_PER_INCH, polyDraft[0].y * PIXELS_PER_INCH);
      for (let i = 1; i < polyDraft.length; i++) {
        ctx.lineTo(polyDraft[i].x * PIXELS_PER_INCH, polyDraft[i].y * PIXELS_PER_INCH);
      }
      if (hoverWorld) {
        const s = snapVec(hoverWorld);
        ctx.lineTo(s.x * PIXELS_PER_INCH, s.y * PIXELS_PER_INCH);
      }
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2;
      ctx.stroke();
      for (const pt of polyDraft) {
        ctx.beginPath();
        ctx.arc(pt.x * PIXELS_PER_INCH, pt.y * PIXELS_PER_INCH, 4.5, 0, Math.PI * 2);
        ctx.fillStyle = '#38bdf8';
        ctx.fill();
      }
    }

    // LoS Tester Overlay
    if (tool === 'LOS_TEST' && losPreview) {
      for (const ray of losPreview.rays) {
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
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      // Draw Attacker token
      ctx.beginPath();
      ctx.arc(losAttacker.x * PIXELS_PER_INCH, losAttacker.y * PIXELS_PER_INCH, 14, 0, Math.PI * 2);
      ctx.fillStyle = '#0284c7';
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2.5;
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 9px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('ATK', losAttacker.x * PIXELS_PER_INCH, losAttacker.y * PIXELS_PER_INCH + 3);

      // Draw Defender token
      const defR = (losDefSize === 1 ? 0.63 : losDefSize === 2 ? 0.885 : 1.18) * PIXELS_PER_INCH;
      ctx.beginPath();
      ctx.arc(losDefender.x * PIXELS_PER_INCH, losDefender.y * PIXELS_PER_INCH, defR, 0, Math.PI * 2);
      ctx.fillStyle = '#b91c1c';
      ctx.strokeStyle = '#f87171';
      ctx.lineWidth = 2.5;
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.fillText('DEF', losDefender.x * PIXELS_PER_INCH, losDefender.y * PIXELS_PER_INCH + 3);

      const badgeText = losPreview.blocked
        ? 'BLOCKED LoS'
        : `${losPreview.cover} COVER (+${losPreview.coverDefBonus} DEF)`;
      ctx.fillStyle = 'rgba(2, 6, 23, 0.92)';
      ctx.fillRect(losDefender.x * PIXELS_PER_INCH - 65, losDefender.y * PIXELS_PER_INCH - defR - 24, 130, 18);
      ctx.fillStyle = losPreview.blocked ? '#fca5a5' : '#fef08a';
      ctx.fillText(badgeText, losDefender.x * PIXELS_PER_INCH, losDefender.y * PIXELS_PER_INCH - defR - 12);
    }

    ctx.restore();
  }, [
    scenario,
    viewScale,
    selectedPolyId,
    selectedObjId,
    tool,
    boxStart,
    boxCurrent,
    polyDraft,
    hoverWorld,
    losPreview,
    losAttacker,
    losDefender,
    losDefSize,
  ]);

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return;
    const raw = screenToWorld(e.clientX, e.clientY);
    const snapped = snapVec(raw);

    if (tool === 'LOS_TEST') {
      if (vecDist(raw, losAttacker) <= 1.2) {
        dragRef.current = { kind: 'LOS_ATK', id: 'atk', lastWorld: raw };
      } else if (vecDist(raw, losDefender) <= 1.4) {
        dragRef.current = { kind: 'LOS_DEF', id: 'def', lastWorld: raw };
      }
      return;
    }

    if (tool === 'BOX') {
      setBoxStart(snapped);
      setBoxCurrent(snapped);
      return;
    }

    if (tool === 'POLY') {
      if (polyDraft.length >= 3 && vecDist(snapped, polyDraft[0]) <= 0.7) {
        commitPolygon(polyDraft);
        setPolyDraft([]);
      } else {
        setPolyDraft((prev) => [...prev, snapped]);
      }
      return;
    }

    if (tool === 'OBJECTIVE') {
      const obj: ObjectiveMarker = {
        id: `obj_${Date.now().toString(36).slice(-5)}`,
        name: `Beacon ${scenario.objectives.length + 1}`,
        pos: snapped,
        radiusIn: 2.0,
        controlledBy: null,
      };
      upsertScenario({ ...scenario, objectives: [...scenario.objectives, obj] });
      setSelectedObjId(obj.id);
      setSelectedPolyId(null);
      return;
    }

    // SELECT mode
    if (selectedPoly) {
      for (let i = 0; i < selectedPoly.points.length; i++) {
        if (vecDist(raw, selectedPoly.points[i]) <= 0.55) {
          dragRef.current = {
            kind: 'VERTEX',
            id: selectedPoly.id,
            vertexIdx: i,
            lastWorld: raw,
          };
          return;
        }
      }
    }

    for (let i = scenario.objectives.length - 1; i >= 0; i--) {
      const o = scenario.objectives[i];
      if (vecDist(raw, o.pos) <= o.radiusIn) {
        setSelectedObjId(o.id);
        setSelectedPolyId(null);
        dragRef.current = { kind: 'OBJ', id: o.id, lastWorld: raw };
        return;
      }
    }

    for (let i = scenario.terrain.length - 1; i >= 0; i--) {
      const poly = scenario.terrain[i];
      if (pointInPolygon(raw, poly.points) || minDistanceToPolygon(raw, poly.points) < 0.35) {
        setSelectedPolyId(poly.id);
        setSelectedObjId(null);
        dragRef.current = { kind: 'POLY', id: poly.id, lastWorld: raw };
        return;
      }
    }

    setSelectedPolyId(null);
    setSelectedObjId(null);
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const raw = screenToWorld(e.clientX, e.clientY);
    const snapped = snapVec(raw);
    setHoverWorld(raw);

    if (tool === 'BOX' && boxStart) {
      setBoxCurrent(snapped);
      return;
    }

    const drag = dragRef.current;
    if (!drag) return;

    if (drag.kind === 'LOS_ATK') {
      setLosAttacker(snapped);
      return;
    }
    if (drag.kind === 'LOS_DEF') {
      setLosDefender(snapped);
      return;
    }

    if (drag.kind === 'VERTEX' && drag.vertexIdx !== undefined) {
      const nextTerrain = scenario.terrain.map((t) => {
        if (t.id !== drag.id) return t;
        const pts = t.points.map((p, idx) => (idx === drag.vertexIdx ? snapped : p));
        return { ...t, points: pts };
      });
      upsertScenario({ ...scenario, terrain: nextTerrain });
      return;
    }

    if (drag.kind === 'POLY') {
      const dx = snapped.x - snapVec(drag.lastWorld).x;
      const dy = snapped.y - snapVec(drag.lastWorld).y;
      if (Math.abs(dx) < 1e-4 && Math.abs(dy) < 1e-4) return;
      const nextTerrain = scenario.terrain.map((t) => {
        if (t.id !== drag.id) return t;
        return {
          ...t,
          points: t.points.map((p) => ({
            x: Number((p.x + dx).toFixed(2)),
            y: Number((p.y + dy).toFixed(2)),
          })),
        };
      });
      drag.lastWorld = raw;
      upsertScenario({ ...scenario, terrain: nextTerrain });
      return;
    }

    if (drag.kind === 'OBJ') {
      const nextObjs = scenario.objectives.map((o) =>
        o.id === drag.id ? { ...o, pos: snapped } : o
      );
      upsertScenario({ ...scenario, objectives: nextObjs });
    }
  };

  const handleMouseUp = () => {
    if (tool === 'BOX' && boxStart && boxCurrent) {
      const minX = Math.min(boxStart.x, boxCurrent.x);
      const maxX = Math.max(boxStart.x, boxCurrent.x);
      const minY = Math.min(boxStart.y, boxCurrent.y);
      const maxY = Math.max(boxStart.y, boxCurrent.y);
      if (maxX - minX >= 0.75 && maxY - minY >= 0.75) {
        commitPolygon([
          { x: minX, y: minY },
          { x: maxX, y: minY },
          { x: maxX, y: maxY },
          { x: minX, y: maxY },
        ]);
      }
      setBoxStart(null);
      setBoxCurrent(null);
    }
    dragRef.current = null;
  };

  const handleGenerateMap = () => {
    const generated = generateProceduralScenario({
      seed: procSeed,
      archetype: procArchetype,
      density: procDensity,
      symmetry: procSymmetry,
      objectiveCount: procObjectives,
      deployZoneWidthIn: procDeployZones ? procDeployWidth : null,
    });
    upsertScenario(generated);
    setSelectedPolyId(null);
    setSelectedObjId(null);
    showToast(`Generated "${generated.name}" (${generated.terrain.length} terrain blocks)`, 'success');
  };

  const setScenarioDeployZones = (enabled: boolean) => {
    const { deployZoneWidthIn: _current, ...rest } = scenario;
    if (enabled) {
      upsertScenario({ ...rest, deployZoneWidthIn: 7 });
    } else {
      upsertScenario(rest);
    }
  };

  const handleNewBlankMap = () => {
    const blank: ScenarioDef = {
      id: `map_${Date.now().toString(36).slice(-5)}`,
      name: `Custom Arena ${scenarios.length + 1}`,
      widthIn: BOARD_WIDTH_IN,
      heightIn: BOARD_HEIGHT_IN,
      deployZoneWidthIn: 7,
      terrain: [],
      objectives: [
        { id: 'obj_center', name: 'Central Objective', pos: { x: 18, y: 12 }, radiusIn: 2.0, controlledBy: null },
      ],
    };
    upsertScenario(blank);
    setSelectedPolyId(null);
    setSelectedObjId(null);
  };

  const handlePlaytestMap = () => {
    const factionA = factions.find((f) => f.meta.id === matchFactionAId) ?? factions[0];
    const factionB = factions.find((f) => f.meta.id === matchFactionBId) ?? factions[1] ?? factions[0];
    launchCustomMatch({ factionA, factionB, scenario });
  };

  return (
    <div className="flex-1 min-h-0 flex bg-slate-950 text-slate-100 overflow-hidden">
      {/* Left Panel: Scenario Manager, Generator, Inspector */}
      <aside className="w-80 shrink-0 bg-slate-900 border-r border-slate-800 flex flex-col overflow-y-auto p-3 space-y-4">
        {/* Scenario Switcher */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Maps ({scenarios.length})
            </span>
            <button
              onClick={handleNewBlankMap}
              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-bold cursor-pointer"
            >
              <Plus className="w-3 h-3" /> Blank Map
            </button>
          </div>
          <div className="flex gap-1.5">
            <select
              value={scenario.id}
              onChange={(e) => {
                setActiveScenario(e.target.value);
                setSelectedPolyId(null);
                setSelectedObjId(null);
              }}
              className="flex-1 min-w-0 px-2 py-1.5 rounded bg-slate-950 border border-slate-700 text-xs text-white"
            >
              {scenarios.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
            <button
              onClick={() => deleteScenario(scenario.id)}
              disabled={scenarios.length <= 1}
              className="p-1.5 rounded bg-slate-800 hover:bg-rose-950 text-rose-300 disabled:opacity-40 cursor-pointer"
              title="Delete Map"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
          <input
            type="text"
            value={scenario.name}
            onChange={(e) => upsertScenario({ ...scenario, name: e.target.value })}
            className="w-full px-2.5 py-1 rounded bg-slate-950 border border-slate-700 text-xs text-white"
            placeholder="Scenario Name"
          />
          <div className="flex items-center gap-2 text-[11px] text-slate-300">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(scenario.deployZoneWidthIn && scenario.deployZoneWidthIn > 0)}
                onChange={(e) => setScenarioDeployZones(e.target.checked)}
                className="accent-sky-500"
              />
              Deployment Zones
            </label>
            {scenario.deployZoneWidthIn && scenario.deployZoneWidthIn > 0 && (
              <input
                type="number"
                min={1}
                max={14}
                step={0.5}
                value={scenario.deployZoneWidthIn}
                onChange={(e) =>
                  upsertScenario({
                    ...scenario,
                    deployZoneWidthIn: Math.max(1, Math.min(14, Number(e.target.value) || 1)),
                  })
                }
                className="w-16 px-1.5 py-0.5 rounded bg-slate-950 border border-slate-700 text-xs text-white"
                title="Deployment zone width (inches)"
              />
            )}
            {scenario.deployZoneWidthIn && scenario.deployZoneWidthIn > 0 && (
              <span className="text-slate-500">in</span>
            )}
          </div>
        </div>

        {/* Procedural Generator */}
        <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 space-y-2.5">
          <div className="flex items-center gap-1.5 text-xs font-bold text-amber-300">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Procedural Map Generator</span>
          </div>
          <div className="flex gap-1.5">
            <input
              type="text"
              value={procSeed}
              onChange={(e) => setProcSeed(e.target.value)}
              className="flex-1 min-w-0 px-2 py-1 rounded bg-slate-900 border border-slate-700 text-xs font-mono text-white"
              placeholder="Seed..."
            />
            <button
              onClick={() =>
                setProcSeed(`arena-${Math.floor(Math.random() * 9000 + 1000)}`)
              }
              className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 cursor-pointer"
              title="Randomize Seed"
            >
              <Dices className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-1.5 text-[11px]">
            <select
              value={procArchetype}
              onChange={(e) => {
                const next = e.target.value as MapArchetype;
                const prevDungeon = isDungeonMapArchetype(procArchetype);
                const nextDungeon = isDungeonMapArchetype(next);
                setProcArchetype(next);
                if (prevDungeon !== nextDungeon) {
                  setProcDeployZones(!nextDungeon);
                }
              }}
              className="col-span-2 px-2 py-1 rounded bg-slate-900 border border-slate-700 text-white"
            >
              <option value="CROSSFIRE_OVERPASS">Archetype: Crossfire Overpass</option>
              <option value="SHATTERED_RUINS">Archetype: Shattered Ruins</option>
              <option value="FORTIFIED_CENTER">Archetype: Fortified Center</option>
              <option value="CORRIDOR_MAZE">Archetype: Corridor Maze</option>
              <option value="DUNGEON_ROOMS">Archetype: Dungeon Rooms</option>
              <option value="DUNGEON_CAVERNS">Archetype: Dungeon Caverns</option>
              <option value="DUNGEON_WARREN">Archetype: Dungeon Warren</option>
              <option value="DUNGEON_MAZE">Archetype: Dungeon Labyrinth</option>
            </select>
            <select
              value={procDensity}
              onChange={(e) => setProcDensity(e.target.value as MapDensity)}
              className="px-2 py-1 rounded bg-slate-900 border border-slate-700 text-white"
            >
              <option value="SPARSE">Density: Sparse</option>
              <option value="STANDARD">Density: Standard</option>
              <option value="DENSE">Density: Dense</option>
            </select>
            <select
              value={procObjectives}
              onChange={(e) => setProcObjectives(Number(e.target.value) as 1 | 3 | 5)}
              className="px-2 py-1 rounded bg-slate-900 border border-slate-700 text-white"
            >
              <option value={1}>1 Objective</option>
              <option value={3}>3 Objectives</option>
              <option value={5}>5 Objectives</option>
            </select>
            <select
              value={procSymmetry}
              onChange={(e) => setProcSymmetry(e.target.value as MapSymmetry)}
              disabled={isDungeonArchetype}
              className="col-span-2 px-2 py-1 rounded bg-slate-900 border border-slate-700 text-white disabled:opacity-50"
              title={isDungeonArchetype ? 'Dungeon archetypes are always asymmetric' : undefined}
            >
              <option value="ROTATIONAL_180">Symmetry: 180° Rotational</option>
              <option value="MIRROR_X">Symmetry: Horizontal Mirror</option>
              <option value="ASYMMETRIC">Symmetry: Asymmetric</option>
            </select>
            <label className="col-span-2 inline-flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={procDeployZones}
                onChange={(e) => setProcDeployZones(e.target.checked)}
                className="accent-sky-500"
              />
              Deployment Zones
            </label>
            {procDeployZones && (
              <input
                type="number"
                min={1}
                max={14}
                step={0.5}
                value={procDeployWidth}
                onChange={(e) =>
                  setProcDeployWidth(Math.max(1, Math.min(14, Number(e.target.value) || 1)))
                }
                className="col-span-2 px-2 py-1 rounded bg-slate-900 border border-slate-700 text-white"
                title="Generator deployment zone width (inches)"
              />
            )}
          </div>
          {isDungeonArchetype && (
            <p className="text-[10px] text-slate-500 leading-snug">
              Dungeon styles are generated asymmetric and are suitable for RPG or skirmish play.
            </p>
          )}
          <button
            onClick={handleGenerateMap}
            className="w-full py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold cursor-pointer"
          >
            Generate Procedural Map
          </button>
        </div>

        {/* Selected Element Inspector */}
        {selectedPoly && (
          <div className="bg-slate-950 border border-sky-500/40 rounded-xl p-3 space-y-2 text-xs">
            <div className="flex items-center justify-between font-bold text-sky-300">
              <span>Selected Terrain</span>
              <button
                onClick={() => {
                  upsertScenario({
                    ...scenario,
                    terrain: scenario.terrain.filter((t) => t.id !== selectedPoly.id),
                  });
                  setSelectedPolyId(null);
                }}
                className="text-rose-400 hover:text-rose-300 cursor-pointer"
              >
                Delete
              </button>
            </div>
            <input
              type="text"
              value={selectedPoly.name}
              onChange={(e) =>
                upsertScenario({
                  ...scenario,
                  terrain: scenario.terrain.map((t) =>
                    t.id === selectedPoly.id ? { ...t, name: e.target.value } : t
                  ),
                })
              }
              className="w-full px-2 py-1 rounded bg-slate-900 border border-slate-700 text-white"
            />
            <select
              value={selectedPoly.type}
              onChange={(e) =>
                upsertScenario({
                  ...scenario,
                  terrain: scenario.terrain.map((t) =>
                    t.id === selectedPoly.id
                      ? { ...t, type: e.target.value as TerrainPolygon['type'] }
                      : t
                  ),
                })
              }
              className="w-full px-2 py-1 rounded bg-slate-900 border border-slate-700 text-white"
            >
              <option value="BLOCKING">BLOCKING (Impassable / Blocks LoS)</option>
              <option value="HEAVY">HEAVY COVER (+4 DEF)</option>
              <option value="LIGHT">LIGHT COVER (+2 DEF)</option>
            </select>
          </div>
        )}

        {selectedObj && (
          <div className="bg-slate-950 border border-amber-500/40 rounded-xl p-3 space-y-2 text-xs">
            <div className="flex items-center justify-between font-bold text-amber-300">
              <span>Selected Objective</span>
              <button
                onClick={() => {
                  upsertScenario({
                    ...scenario,
                    objectives: scenario.objectives.filter((o) => o.id !== selectedObj.id),
                  });
                  setSelectedObjId(null);
                }}
                className="text-rose-400 hover:text-rose-300 cursor-pointer"
              >
                Delete
              </button>
            </div>
            <input
              type="text"
              value={selectedObj.name}
              onChange={(e) =>
                upsertScenario({
                  ...scenario,
                  objectives: scenario.objectives.map((o) =>
                    o.id === selectedObj.id ? { ...o, name: e.target.value } : o
                  ),
                })
              }
              className="w-full px-2 py-1 rounded bg-slate-900 border border-slate-700 text-white"
            />
            <div>
              <label className="block text-[10px] text-slate-400 mb-1">
                Capture Radius ({selectedObj.radiusIn}&quot;)
              </label>
              <input
                type="range"
                min={1.5}
                max={3.5}
                step={0.25}
                value={selectedObj.radiusIn}
                onChange={(e) =>
                  upsertScenario({
                    ...scenario,
                    objectives: scenario.objectives.map((o) =>
                      o.id === selectedObj.id ? { ...o, radiusIn: Number(e.target.value) } : o
                    ),
                  })
                }
                className="w-full accent-amber-400"
              />
            </div>
          </div>
        )}

        {tool === 'LOS_TEST' && (
          <div className="bg-slate-950 border border-cyan-500/40 rounded-xl p-3 space-y-2 text-xs">
            <div className="font-bold text-cyan-300">LoS Ray Tester Options</div>
            <div className="text-[11px] text-slate-400">
              Drag the blue ATK and red DEF circles on the map to inspect multi-ray cover.
            </div>
            <select
              value={losDefSize}
              onChange={(e) => setLosDefSize(Number(e.target.value) as 1 | 2 | 3)}
              className="w-full px-2 py-1 rounded bg-slate-900 border border-slate-700 text-white"
            >
              <option value={1}>Defender Base: Size 1 (32mm)</option>
              <option value={2}>Defender Base: Size 2 (45mm)</option>
              <option value={3}>Defender Base: Size 3 (60mm)</option>
            </select>
          </div>
        )}

        <div className="mt-auto pt-2 space-y-2 border-t border-slate-800">
          <button
            onClick={handlePlaytestMap}
            className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" /> Playtest Map in Sandbox
          </button>
          <button
            onClick={() => setExportModalOpen(true)}
            className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 cursor-pointer"
          >
            <Package className="w-3.5 h-3.5" /> Export Map (.json / .ts)
          </button>
        </div>
      </aside>

      {/* Main Map Canvas Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Editor Toolbar */}
        <div className="px-4 py-2 bg-slate-900/90 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5">
            {[
              { id: 'SELECT' as const, label: 'Select (V)', icon: MousePointer },
              { id: 'BOX' as const, label: 'Draw Box (R)', icon: Box },
              { id: 'POLY' as const, label: 'Draw Poly (P)', icon: PenTool },
              { id: 'OBJECTIVE' as const, label: 'Objective (O)', icon: Flag },
              { id: 'LOS_TEST' as const, label: 'LoS Tester (L)', icon: Crosshair },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    setTool(item.id);
                    setPolyDraft([]);
                  }}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border font-semibold cursor-pointer ${
                    tool === item.id
                      ? 'bg-sky-600 text-white border-sky-400'
                      : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{item.label}</span>
                </button>
              );
            })}

            {tool === 'POLY' && polyDraft.length >= 3 && (
              <button
                onClick={() => {
                  commitPolygon(polyDraft);
                  setPolyDraft([]);
                }}
                className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer"
              >
                Finish Polygon ({polyDraft.length} pts)
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <select
              value={drawTerrainType}
              onChange={(e) => setDrawTerrainType(e.target.value as TerrainPolygon['type'])}
              className="px-2 py-1 rounded bg-slate-800 border border-slate-700 text-white"
              title="New Terrain Type"
            >
              <option value="BLOCKING">Draw: BLOCKING</option>
              <option value="HEAVY">Draw: HEAVY (+4)</option>
              <option value="LIGHT">Draw: LIGHT (+2)</option>
            </select>
            <select
              value={snapIn}
              onChange={(e) => setSnapIn(Number(e.target.value))}
              className="px-2 py-1 rounded bg-slate-800 border border-slate-700 text-white"
              title="Grid Snap"
            >
              <option value={0}>Snap: Off</option>
              <option value={0.5}>Snap: 0.5&quot;</option>
              <option value={1}>Snap: 1.0&quot;</option>
            </select>
            <select
              value={symmetryLock}
              onChange={(e) => setSymmetryLock(e.target.value as MapSymmetry)}
              className="px-2 py-1 rounded bg-slate-800 border border-slate-700 text-white"
              title="Drawing Symmetry Lock"
            >
              <option value="ROTATIONAL_180">Symmetry: 180° Rot</option>
              <option value="MIRROR_X">Symmetry: Mirror X</option>
              <option value="ASYMMETRIC">Symmetry: Off</option>
            </select>
          </div>
        </div>

        {/* Canvas Container */}
        <div ref={containerRef} className="relative flex-1 overflow-hidden bg-slate-950">
          <canvas
            ref={canvasRef}
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            className={`w-full h-full block ${
              tool === 'SELECT' ? 'cursor-default' : 'cursor-crosshair'
            }`}
          />
          <div className="absolute bottom-2 left-3 px-2.5 py-1 rounded bg-slate-900/85 border border-slate-800 text-[10px] text-slate-400 pointer-events-none">
            {scenario.widthIn}&quot; × {scenario.heightIn}&quot; Arena · {scenario.terrain.length} Terrain ·{' '}
            {scenario.objectives.length} Objectives · Drag vertices in Select mode to reshape
          </div>
        </div>
      </div>
    </div>
  );
};
