import { useEffect, useRef, useState } from 'react';
import { Crosshair, Layers3, Maximize2, Minus, Plus, Sparkles } from 'lucide-react';
import type { AgentSummary } from '../types';
import { useSimulationStore } from '../store/simulationStore';
import { KIND_META, lineageColor, weatherLabel } from '../utils/format';

interface Camera {
  scale: number;
  x: number;
  y: number;
}

interface Point {
  x: number;
  y: number;
}

function shortestDelta(from: number, to: number, span: number, torus: boolean): number {
  let d = to - from;
  if (torus) {
    if (d > span * 0.5) d -= span;
    else if (d < -span * 0.5) d += span;
  }
  return d;
}

export function SimulationCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const snapshot = useSimulationStore((s) => s.snapshot);
  const selectedId = useSimulationStore((s) => s.selectedId);
  const agentDetail = useSimulationStore((s) => s.agentDetail);
  const followAgent = useSimulationStore((s) => s.followAgent);
  const highlightLineage = useSimulationStore((s) => s.highlightLineage);
  const colorMode = useSimulationStore((s) => s.colorMode);
  const overlays = useSimulationStore((s) => s.overlays);
  const visibleKinds = useSimulationStore((s) => s.visibleKinds);

  const liveRef = useRef({ snapshot, selectedId, agentDetail, followAgent, highlightLineage, colorMode, overlays, visibleKinds });
  liveRef.current = { snapshot, selectedId, agentDetail, followAgent, highlightLineage, colorMode, overlays, visibleKinds };

  const cameraRef = useRef<Camera>({ scale: 0.7, x: 0, y: 0 });
  const fittedRef = useRef(false);
  const previousPositions = useRef(new Map<number, Point>());
  const renderPositions = useRef(new Map<number, Point>());
  const trailsRef = useRef(new Map<number, Point[]>());
  const lastFrameTick = useRef(0);
  const lastFrameTime = useRef(performance.now());
  const terrainRef = useRef<{ canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; cols: number; rows: number; lastUpdate: number } | null>(null);
  const dragRef = useRef<{ x: number; y: number; cx: number; cy: number; moved: boolean } | null>(null);
  const mouseRef = useRef<{ x: number; y: number } | null>(null);

  const [size, setSize] = useState({ width: 900, height: 700 });
  const [zoomPercent, setZoomPercent] = useState(100);
  const sizeRef = useRef(size);
  sizeRef.current = size;

  const fitCamera = () => {
    const snap = liveRef.current.snapshot;
    if (!snap) return;
    const { width: cw, height: ch } = sizeRef.current;
    const scale = Math.min((cw - 56) / snap.world.width, (ch - 116) / snap.world.height);
    cameraRef.current = {
      scale,
      x: (cw - snap.world.width * scale) * 0.5,
      y: (ch - snap.world.height * scale) * 0.5 + 14,
    };
    fittedRef.current = true;
    setZoomPercent(Math.round(scale * 100));
  };

  const zoomBy = (factor: number, centerX?: number, centerY?: number) => {
    const cam = cameraRef.current;
    const cx = centerX ?? sizeRef.current.width * 0.5;
    const cy = centerY ?? sizeRef.current.height * 0.5;
    const next = Math.max(0.22, Math.min(7, cam.scale * factor));
    const ratio = next / cam.scale;
    cam.x = cx - (cx - cam.x) * ratio;
    cam.y = cy - (cy - cam.y) * ratio;
    cam.scale = next;
    setZoomPercent(Math.round(next * 100));
  };

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0].contentRect;
      setSize({ width: Math.max(200, rect.width), height: Math.max(200, rect.height) });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (snapshot && !fittedRef.current) fitCamera();
  }, [snapshot?.world.width, snapshot?.world.height]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = canvas.getBoundingClientRect();
      zoomBy(Math.exp(-event.deltaY * 0.0012), event.clientX - rect.left, event.clientY - rect.top);
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, []);

  useEffect(() => {
    let raf = 0;
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      const canvas = canvasRef.current;
      const state = liveRef.current;
      const snap = state.snapshot;
      if (!canvas || !snap) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const dpr = window.devicePixelRatio || 1;
      const { width: cw, height: ch } = sizeRef.current;
      if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) {
        canvas.width = Math.round(cw * dpr);
        canvas.height = Math.round(ch * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cw, ch);

      if (snap.tick !== lastFrameTick.current) {
        const nextPrev = new Map<number, Point>();
        for (const a of snap.agents) {
          const rendered = renderPositions.current.get(a.id);
          nextPrev.set(a.id, rendered ? { x: rendered.x, y: rendered.y } : { x: a.x, y: a.y });
          const trail = trailsRef.current.get(a.id) || [];
          const last = trail[trail.length - 1];
          if (!last || Math.hypot(last.x - a.x, last.y - a.y) > 1.5) trail.push({ x: a.x, y: a.y });
          if (trail.length > 13) trail.shift();
          trailsRef.current.set(a.id, trail);
        }
        previousPositions.current = nextPrev;
        lastFrameTick.current = snap.tick;
        lastFrameTime.current = now;
      }

      const selected = state.selectedId !== null ? snap.agents.find((a) => a.id === state.selectedId) : undefined;
      const cam = cameraRef.current;
      if (state.followAgent && selected) {
        const sw = snap.world.width * cam.scale;
        const sh = snap.world.height * cam.scale;
        let targetX = cw * 0.5 - selected.x * cam.scale;
        let targetY = ch * 0.5 - selected.y * cam.scale;
        targetX = sw <= cw - 32 ? (cw - sw) * 0.5 : Math.max(cw - sw, Math.min(0, targetX));
        targetY = sh <= ch - 32 ? (ch - sh) * 0.5 : Math.max(ch - sh, Math.min(0, targetY));
        cam.x += (targetX - cam.x) * 0.12;
        cam.y += (targetY - cam.y) * 0.12;
      }

      // Subtle background star/grid dust.
      const bg = ctx.createRadialGradient(cw * 0.5, ch * 0.45, 10, cw * 0.5, ch * 0.5, Math.max(cw, ch) * 0.7);
      bg.addColorStop(0, '#0c1a21');
      bg.addColorStop(1, '#050b10');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, cw, ch);

      const worldW = snap.world.width;
      const worldH = snap.world.height;

      // Terrain offscreen canvas.
      let terrain = terrainRef.current;
      if (!terrain || terrain.cols !== snap.world.cols || terrain.rows !== snap.world.rows) {
        const off = document.createElement('canvas');
        off.width = snap.world.cols;
        off.height = snap.world.rows;
        terrain = { canvas: off, ctx: off.getContext('2d')!, cols: snap.world.cols, rows: snap.world.rows, lastUpdate: 0 };
        terrainRef.current = terrain;
      }
      if (now - terrain.lastUpdate > 130 || terrain.canvas.dataset.tick !== String(snap.tick)) {
        terrain.lastUpdate = now;
        terrain.canvas.dataset.tick = String(snap.tick);
        const image = terrain.ctx.createImageData(terrain.cols, terrain.rows);
        for (let i = 0; i < snap.vegetation.length; i++) {
          const v = Math.max(0, Math.min(1, snap.vegetation[i]));
          const n = snap.nutrients[i] ?? 0.5;
          let r = 10 + v * 26;
          let g = 28 + v * 68;
          let b = 27 + v * 24;
          if (state.overlays.vegetation) {
            r = 10 + Math.pow(v, 1.7) * 58;
            g = 25 + v * 122;
            b = 27 + v * 44;
          }
          if (state.overlays.nutrients) {
            r = r * 0.45 + n * 155;
            g = g * 0.45 + n * 96;
            b = b * 0.45 + n * 38;
          }
          const idx = i * 4;
          image.data[idx] = r;
          image.data[idx + 1] = g;
          image.data[idx + 2] = b;
          image.data[idx + 3] = 255;
        }
        terrain.ctx.putImageData(image, 0, 0);
      }

      ctx.save();
      ctx.translate(cam.x, cam.y);
      ctx.scale(cam.scale, cam.scale);

      ctx.fillStyle = '#0a171d';
      ctx.fillRect(0, 0, worldW, worldH);
      ctx.globalAlpha = state.overlays.nutrients ? 0.92 : state.overlays.vegetation ? 0.78 : 0.58;
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(terrain.canvas, 0, 0, worldW, worldH);
      ctx.globalAlpha = 1;

      // Grid lines in world coordinates.
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.045)';
      ctx.lineWidth = 1 / cam.scale;
      ctx.beginPath();
      for (let x = 0; x <= worldW; x += 100) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, worldH);
      }
      for (let y = 0; y <= worldH; y += 100) {
        ctx.moveTo(0, y);
        ctx.lineTo(worldW, y);
      }
      ctx.stroke();

      const torus = snap.world.topology === 'torus';
      const alpha = Math.min(1, (now - lastFrameTime.current) / 50);
      const positions = new Map<number, Point>();
      for (const a of snap.agents) {
        const prev = previousPositions.current.get(a.id) || a;
        const dx = shortestDelta(prev.x, a.x, worldW, torus);
        const dy = shortestDelta(prev.y, a.y, worldH, torus);
        let x = prev.x + dx * alpha;
        let y = prev.y + dy * alpha;
        if (torus) {
          x = ((x % worldW) + worldW) % worldW;
          y = ((y % worldH) + worldH) % worldH;
        }
        positions.set(a.id, { x, y });
      }
      renderPositions.current = positions;

      // Trails.
      if (state.overlays.trails) {
        ctx.lineWidth = 1.15 / cam.scale;
        for (const a of snap.agents) {
          if (!state.visibleKinds[a.kind]) continue;
          if (a.kind === 'herbivore' && a.id !== state.selectedId) continue;
          const trail = trailsRef.current.get(a.id);
          if (!trail || trail.length < 3) continue;
          ctx.strokeStyle = a.id === state.selectedId ? 'rgba(125,211,252,0.45)' : a.kind === 'predator' ? 'rgba(251,113,133,0.16)' : 'rgba(251,191,36,0.11)';
          ctx.beginPath();
          trail.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
          ctx.stroke();
        }
      }

      // Carrion / organic detritus.
      for (const c of snap.carcasses) {
        const r = Math.min(6.5, 1.7 + Math.sqrt(c.biomass) * 0.42);
        ctx.fillStyle = 'rgba(180, 125, 68, 0.55)';
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.45)';
        ctx.lineWidth = 0.9 / cam.scale;
        ctx.beginPath();
        ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      const agentMap = new Map<number, AgentSummary>();
      for (const a of snap.agents) agentMap.set(a.id, a);

      // Hunt network links for predators when vision overlay enabled.
      if (state.overlays.vision) {
        ctx.strokeStyle = 'rgba(251, 113, 133, 0.13)';
        ctx.lineWidth = 0.8 / cam.scale;
        ctx.beginPath();
        let links = 0;
        for (const a of snap.agents) {
          if (a.kind !== 'predator' || a.state !== 'hunt' || links > 28) continue;
          const target = a.target_id ? agentMap.get(a.target_id) : undefined;
          if (!target) continue;
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(target.x, target.y);
          links++;
        }
        ctx.stroke();
      }

      // Selected vision halo.
      if (selected) {
        const pos = positions.get(selected.id) || selected;
        const vision = state.agentDetail?.id === selected.id ? state.agentDetail.genome.vision : 95;
        ctx.save();
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.42)';
        ctx.fillStyle = 'rgba(56, 189, 248, 0.035)';
        ctx.setLineDash([5 / cam.scale, 5 / cam.scale]);
        ctx.lineWidth = 1.2 / cam.scale;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, vision, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();

        const targetId = state.agentDetail?.id === selected.id ? state.agentDetail.target_id : null;
        const target = targetId ? positions.get(targetId) : undefined;
        if (target) {
          ctx.strokeStyle = 'rgba(251, 191, 36, 0.7)';
          ctx.lineWidth = 1.5 / cam.scale;
          ctx.beginPath();
          ctx.moveTo(pos.x, pos.y);
          ctx.lineTo(target.x, target.y);
          ctx.stroke();
        }
      }

      const hovered = findNearestAgent(snap.agents, positions, state.visibleKinds, mouseRef.current, cam);
      const zoomScale = cam.scale;

      for (const a of snap.agents) {
        if (!state.visibleKinds[a.kind]) continue;
        const pos = positions.get(a.id);
        if (!pos) continue;
        if (pos.x < -30 || pos.x > worldW + 30 || pos.y < -30 || pos.y > worldH + 30) continue;

        const isSelected = a.id === state.selectedId;
        const isHovered = hovered?.id === a.id;
        const dimmed = state.highlightLineage !== null && a.lineage_id !== state.highlightLineage;
        const baseColor = state.colorMode === 'lineage' ? lineageColor(a.lineage_id) : KIND_META[a.kind].color;
        const r = (3.2 + a.size * 2.2) * (zoomScale < 0.6 ? 1.15 : 1);
        ctx.globalAlpha = dimmed ? 0.17 : 1;

        if (isSelected || isHovered || (state.highlightLineage !== null && a.lineage_id === state.highlightLineage)) {
          ctx.fillStyle = isSelected ? 'rgba(56, 189, 248, 0.2)' : `${baseColor}28`;
          ctx.beginPath();
          ctx.arc(pos.x, pos.y, r * 2.5, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.save();
        ctx.translate(pos.x, pos.y);
        ctx.rotate(a.angle);
        ctx.fillStyle = baseColor;
        ctx.strokeStyle = isSelected ? '#e0f2fe' : 'rgba(4, 12, 18, 0.85)';
        ctx.lineWidth = (isSelected ? 1.6 : 0.85) / zoomScale;

        ctx.beginPath();
        if (a.kind === 'herbivore') {
          ctx.arc(0, 0, r, 0, Math.PI * 2);
          ctx.moveTo(r * 0.55, 0);
          ctx.lineTo(r + 1.6, 0);
        } else if (a.kind === 'predator') {
          ctx.moveTo(r * 1.35, 0);
          ctx.lineTo(-r * 0.85, r * 0.9);
          ctx.lineTo(-r * 0.45, 0);
          ctx.lineTo(-r * 0.85, -r * 0.9);
          ctx.closePath();
        } else {
          for (let i = 0; i < 6; i++) {
            const ang = (i / 6) * Math.PI * 2;
            if (i === 0) ctx.moveTo(Math.cos(ang) * r, Math.sin(ang) * r);
            else ctx.lineTo(Math.cos(ang) * r, Math.sin(ang) * r);
          }
          ctx.closePath();
        }
        ctx.fill();
        ctx.stroke();

        // Facing direction dot.
        ctx.fillStyle = 'rgba(3, 12, 18, 0.72)';
        ctx.beginPath();
        ctx.arc(r * 0.42, 0, Math.max(0.9, r * 0.24), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        if (a.state === 'flee' && state.overlays.vision) {
          ctx.strokeStyle = 'rgba(125, 211, 252, 0.5)';
          ctx.lineWidth = 1 / zoomScale;
          ctx.beginPath();
          ctx.arc(pos.x, pos.y, r + 3, a.angle + 2.5, a.angle + 3.8);
          ctx.stroke();
        }

        if (isSelected) {
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 1.8 / zoomScale;
          ctx.beginPath();
          ctx.arc(pos.x, pos.y, r + 4, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * Math.min(1, a.energy / a.max_energy));
          ctx.stroke();

          const label = `#${a.id} · L-${a.lineage_id} · G${a.generation}`;
          ctx.font = `600 ${11 / zoomScale}px system-ui, sans-serif`;
          const tw = ctx.measureText(label).width;
          ctx.fillStyle = 'rgba(7, 18, 26, 0.92)';
          ctx.fillRect(pos.x - tw * 0.5 - 6 / zoomScale, pos.y - r - 25 / zoomScale, tw + 12 / zoomScale, 17 / zoomScale);
          ctx.fillStyle = '#e0f2fe';
          ctx.fillText(label, pos.x - tw * 0.5, pos.y - r - 12.5 / zoomScale);
        }
      }
      ctx.globalAlpha = 1;

      // Boundary frame.
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.2)';
      ctx.lineWidth = 1.2 / zoomScale;
      ctx.strokeRect(0, 0, worldW, worldH);
      ctx.restore();

      if (hovered && !dragRef.current) {
        const pos = positions.get(hovered.id);
        if (pos) {
          const sx = pos.x * cam.scale + cam.x;
          const sy = pos.y * cam.scale + cam.y;
          ctx.fillStyle = 'rgba(7, 17, 24, 0.92)';
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
          ctx.lineWidth = 1;
          const text = `#${hovered.id} ${KIND_META[hovered.kind].short} · E ${Math.round(hovered.energy)} · L-${hovered.lineage_id}`;
          ctx.font = '11px system-ui, sans-serif';
          const tw = ctx.measureText(text).width;
          ctx.beginPath();
          ctx.roundRect(Math.min(cw - tw - 28, sx + 12), Math.max(12, sy - 34), tw + 18, 25, 6);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#e2e8f0';
          ctx.fillText(text, Math.min(cw - tw - 28, sx + 12) + 9, Math.max(12, sy - 34) + 16.5);
        }
      }
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);

  const world = snapshot?.world;

  return (
    <div className="canvas-shell" ref={wrapRef}>
      <canvas
        ref={canvasRef}
        style={{ width: size.width, height: size.height, display: 'block' }}
        onPointerDown={(event) => {
          if (event.button !== 0 && event.button !== 1) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          const rect = event.currentTarget.getBoundingClientRect();
          dragRef.current = {
            x: event.clientX - rect.left,
            y: event.clientY - rect.top,
            cx: cameraRef.current.x,
            cy: cameraRef.current.y,
            moved: false,
          };
        }}
        onPointerMove={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          const mx = event.clientX - rect.left;
          const my = event.clientY - rect.top;
          mouseRef.current = { x: mx, y: my };
          const drag = dragRef.current;
          if (drag) {
            if (Math.hypot(mx - drag.x, my - drag.y) > 4) drag.moved = true;
            if (drag.moved) {
              cameraRef.current.x = drag.cx + (mx - drag.x);
              cameraRef.current.y = drag.cy + (my - drag.y);
              if (useSimulationStore.getState().followAgent) useSimulationStore.getState().setFollowAgent(false);
            }
          }
        }}
        onPointerUp={(event) => {
          const drag = dragRef.current;
          dragRef.current = null;
          if (!drag || drag.moved || !snapshot) return;
          const rect = event.currentTarget.getBoundingClientRect();
          const mx = event.clientX - rect.left;
          const my = event.clientY - rect.top;
          let best: AgentSummary | null = null;
          let bestDist = 20;
          for (const a of snapshot.agents) {
            if (!visibleKinds[a.kind]) continue;
            const sx = a.x * cameraRef.current.scale + cameraRef.current.x;
            const sy = a.y * cameraRef.current.scale + cameraRef.current.y;
            const d = Math.hypot(sx - mx, sy - my);
            if (d < bestDist) {
              bestDist = d;
              best = a;
            }
          }
          void useSimulationStore.getState().selectAgent(best ? best.id : null);
        }}
        onPointerLeave={() => {
          mouseRef.current = null;
          dragRef.current = null;
        }}
      />

      {world && (
        <>
          <div className="canvas-hud-top-left">
            <div className="world-badge season-badge">
              <Sparkles size={13} />
              <span>{world.season_name}</span>
            </div>
            <div className="world-badge">{world.temperature.toFixed(1)}°C</div>
            <div className="world-badge">湿度 {(world.moisture * 100).toFixed(0)}%</div>
            <div className="world-badge">光照 {(world.sunlight * 100).toFixed(0)}%</div>
            {world.weather !== 'normal' && (
              <div className={`world-badge weather-active weather-${world.weather}`}>
                {weatherLabel(world.weather)} · 剩余 {world.weather_remaining}
              </div>
            )}
          </div>

          <div className="canvas-hud-top-right">
            <Layers3 size={13} className="muted-icon" />
            {(
              [
                ['vegetation', '植被热力'],
                ['nutrients', '养分层'],
                ['vision', '行为标记'],
                ['trails', '运动轨迹'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                className={`hud-chip ${overlays[key] ? 'active' : ''}`}
                onClick={() => useSimulationStore.getState().toggleOverlay(key)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="canvas-legend">
            {(['herbivore', 'predator', 'scavenger'] as const).map((kind) => (
              <button
                key={kind}
                className={visibleKinds[kind] ? '' : 'dimmed'}
                onClick={() => useSimulationStore.getState().toggleVisibleKind(kind)}
                title={`点击${visibleKinds[kind] ? '隐藏' : '显示'}${KIND_META[kind].label}`}
              >
                <span className={`legend-shape shape-${kind}`} style={{ background: KIND_META[kind].color }} />
                <span>{KIND_META[kind].label}</span>
                <b>{snapshot?.populations[kind] ?? 0}</b>
              </button>
            ))}
            <div className="legend-sep" />
            <span className="legend-mode">
              <i className="color-wheel" />
              {colorMode === 'lineage' ? '按谱系色相' : '按营养级着色'}
            </span>
            {highlightLineage !== null && (
              <button className="clear-highlight" onClick={() => useSimulationStore.getState().setHighlightLineage(null)}>
                L-{highlightLineage} ×
              </button>
            )}
          </div>

          <div className="canvas-controls-right">
            {selectedId !== null && (
              <button
                className={followAgent ? 'active' : ''}
                onClick={() => useSimulationStore.getState().setFollowAgent(!followAgent)}
                title="镜头跟随选中个体"
              >
                <Crosshair size={15} />
              </button>
            )}
            <button onClick={() => zoomBy(1.25)} title="放大"><Plus size={15} /></button>
            <button className="zoom-label" onClick={fitCamera} title="适配画布">{zoomPercent}%</button>
            <button onClick={() => zoomBy(0.8)} title="缩小"><Minus size={15} /></button>
            <button onClick={fitCamera} title="全景适配"><Maximize2 size={14} /></button>
          </div>
        </>
      )}
    </div>
  );
}

function findNearestAgent(
  agents: AgentSummary[],
  positions: Map<number, Point>,
  visibleKinds: Record<string, boolean>,
  mouse: Point | null,
  cam: Camera,
): AgentSummary | null {
  if (!mouse) return null;
  let best: AgentSummary | null = null;
  let bestDist = 14;
  for (const a of agents) {
    if (!visibleKinds[a.kind]) continue;
    const p = positions.get(a.id);
    if (!p) continue;
    const d = Math.hypot(p.x * cam.scale + cam.x - mouse.x, p.y * cam.scale + cam.y - mouse.y);
    if (d < bestDist) {
      bestDist = d;
      best = a;
    }
  }
  return best;
}
