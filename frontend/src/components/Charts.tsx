import { useMemo, useState } from 'react';
import type { HistoryPoint } from '../types';

interface SeriesDef {
  key: keyof HistoryPoint;
  label: string;
  color: string;
}

const POP_SERIES: SeriesDef[] = [
  { key: 'herbivore', label: '植食者', color: '#4ade80' },
  { key: 'predator', label: '捕食者', color: '#fb7185' },
  { key: 'scavenger', label: '腐食者', color: '#fbbf24' },
];

const EVOLUTION_SERIES: SeriesDef[] = [
  { key: 'species', label: '活跃谱系', color: '#c084fc' },
  { key: 'shannon', label: 'Shannon ×50', color: '#38bdf8' },
  { key: 'generation', label: '平均世代 ×10', color: '#f59e0b' },
];

function buildPath(values: number[], width: number, height: number, padX: number, padY: number, maxValue: number): string {
  if (!values.length) return '';
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;
  return values
    .map((value, index) => {
      const x = padX + (values.length === 1 ? 0 : (index / (values.length - 1)) * innerW);
      const y = height - padY - (Math.max(0, value) / maxValue) * innerH;
      return `${index === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
}

export function PopulationChart({ history }: { history: HistoryPoint[] }) {
  const [mode, setMode] = useState<'population' | 'evolution'>('population');
  const [hidden, setHidden] = useState<Record<string, boolean>>({});
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  const width = 326;
  const height = 176;
  const padX = 30;
  const padY = 18;
  const series = mode === 'population' ? POP_SERIES : EVOLUTION_SERIES;

  const { paths, maxValue, activePoints } = useMemo(() => {
    const stride = Math.max(1, Math.ceil(history.length / 220));
    const points = history.filter((_, index) => index % stride === 0 || index === history.length - 1);
    const maxValue =
      mode === 'population'
        ? Math.max(50, ...points.map((p) => Math.max(p.herbivore, p.predator, p.scavenger))) * 1.12
        : Math.max(20, ...points.flatMap((p) => [p.species, p.shannon * 50, p.generation * 10])) * 1.15;
    const lines = series
      .filter((s) => !hidden[s.key])
      .map((s) => {
        const raw = s.key === 'shannon' ? points.map((p) => p.shannon * 50) : s.key === 'generation' ? points.map((p) => p.generation * 10) : points.map((p) => Number(p[s.key]));
        return { ...s, d: buildPath(raw, width, height, padX, padY, maxValue) };
      });
    return { paths: lines, maxValue, activePoints: points };
  }, [history, hidden, mode, series]);

  const hovered = hoverIndex !== null ? activePoints[hoverIndex] : null;
  const hoverX = hovered ? padX + (activePoints.length <= 1 ? 0 : (hoverIndex! / (activePoints.length - 1)) * (width - padX * 2)) : 0;

  return (
    <div className="chart-card">
      <div className="chart-header">
        <div className="segmented mini">
          <button className={mode === 'population' ? 'active' : ''} onClick={() => setMode('population')}>种群动态</button>
          <button className={mode === 'evolution' ? 'active' : ''} onClick={() => setMode('evolution')}>演化分化</button>
        </div>
        <span className="chart-span">
          {history.length > 0 ? `${history[0].tick} → ${history[history.length - 1].tick}` : '0'}
        </span>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="line-chart"
        onMouseMove={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          const x = ((event.clientX - rect.left) / rect.width) * width;
          const ratio = Math.max(0, Math.min(1, (x - padX) / (width - padX * 2)));
          setHoverIndex(activePoints.length ? Math.round(ratio * (activePoints.length - 1)) : null);
        }}
        onMouseLeave={() => setHoverIndex(null)}
      >
        <defs>
          <linearGradient id="popFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#4ade80" stopOpacity="0.12" />
            <stop offset="100%" stopColor="#4ade80" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
          const y = height - padY - ratio * (height - padY * 2);
          return (
            <g key={ratio}>
              <line x1={padX} x2={width - padX} y1={y} y2={y} stroke="rgba(148,163,184,0.1)" strokeDasharray={ratio === 0 ? undefined : '3 4'} />
              <text x={2} y={y + 3} fill="#64748b" fontSize="8.5">{Math.round(maxValue * ratio)}</text>
            </g>
          );
        })}
        {paths.map((line) => (
          <path key={line.key} d={line.d} fill="none" stroke={line.color} strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" />
        ))}
        {hovered && (
          <line x1={hoverX} x2={hoverX} y1={padY - 4} y2={height - padY} stroke="rgba(226,232,240,0.4)" strokeDasharray="2 3" />
        )}
        {history.length === 0 && <text x={width / 2 - 35} y={height / 2} fill="#64748b" fontSize="11">等待历史采样…</text>}
      </svg>

      {hovered && (
        <div className="chart-tooltip-inline">
          <span>T-{hovered.tick}</span>
          {mode === 'population' ? (
            <>
              <b style={{ color: '#4ade80' }}>植 {hovered.herbivore}</b>
              <b style={{ color: '#fb7185' }}>捕 {hovered.predator}</b>
              <b style={{ color: '#fbbf24' }}>腐 {hovered.scavenger}</b>
            </>
          ) : (
            <>
              <b style={{ color: '#c084fc' }}>谱系 {hovered.species}</b>
              <b style={{ color: '#38bdf8' }}>多样性 {hovered.shannon.toFixed(2)}</b>
            </>
          )}
        </div>
      )}

      <div className="chart-legend">
        {series.map((item) => (
          <button
            key={item.key}
            className={hidden[item.key] ? 'muted' : ''}
            onClick={() => setHidden((prev) => ({ ...prev, [item.key]: !prev[item.key] }))}
          >
            <i style={{ background: item.color, boxShadow: `0 0 8px ${item.color}` }} />
            {item.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function Sparkline({ values, color, suffix = '', label }: { values: number[]; color: string; suffix?: string; label: string }) {
  const sample = values.slice(-60);
  const current = sample[sample.length - 1] ?? 0;
  const min = Math.min(...sample, 0);
  const max = Math.max(...sample, 0.01);
  const span = Math.max(0.0001, max - min);
  const d = buildPath(sample.map((v) => v - min), 110, 32, 2, 3, span * (span === max ? 1.1 : 1.15));

  return (
    <div className="spark-card">
      <div className="spark-label">{label}</div>
      <div className="spark-value" style={{ color }}>{current.toFixed(suffix === '%' ? 0 : 2)}{suffix}</div>
      <svg viewBox="0 0 110 32" preserveAspectRatio="none">
        <path d={d} fill="none" stroke={color} strokeWidth="1.6" />
      </svg>
    </div>
  );
}
