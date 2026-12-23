import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  Check,
  Copy,
  Crosshair,
  Dna,
  Eye,
  GitBranch,
  LocateFixed,
  MousePointerClick,
  Skull,
  Sparkles,
} from 'lucide-react';
import { useSimulationStore } from '../store/simulationStore';
import type { Genome, GuildKind, RightTab } from '../types';
import { GENE_META, KIND_META, STATE_LABELS, lineageColor } from '../utils/format';
import { PopulationChart, Sparkline } from './Charts';

const GENE_RANGES: Record<keyof Genome, [number, number]> = {
  speed: [1.0, 3.6],
  vision: [45, 170],
  size: [0.7, 1.65],
  metabolism: [0.65, 1.5],
  reproduction_threshold: [0.52, 0.9],
  aggression: [0.05, 1.0],
  sociability: [0, 1],
  exploration: [0, 1],
  longevity: [0.7, 1.4],
  mutation_rate: [0.01, 0.2],
};

export function RightSidebar() {
  const snapshot = useSimulationStore((s) => s.snapshot);
  const rightTab = useSimulationStore((s) => s.rightTab);
  const setRightTab = useSimulationStore((s) => s.setRightTab);
  const selectedId = useSimulationStore((s) => s.selectedId);

  useEffect(() => {
    if (!selectedId) return;
    const timer = window.setInterval(() => void useSimulationStore.getState().refreshSelectedDetail(), 1100);
    return () => window.clearInterval(timer);
  }, [selectedId]);

  const tabs: { id: RightTab; label: string; icon: typeof Activity; badge?: number }[] = [
    { id: 'overview', label: '态势', icon: BarChart3 },
    { id: 'agent', label: '个体', icon: Dna },
    { id: 'lineage', label: '谱系', icon: GitBranch, badge: snapshot?.metrics.species_count },
    { id: 'events', label: '事件', icon: Activity },
  ];

  return (
    <aside className="sidebar right-sidebar">
      <nav className="right-tabs">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          return (
            <button key={tab.id} className={rightTab === tab.id ? 'active' : ''} onClick={() => setRightTab(tab.id)}>
              <Icon size={14} />
              <span>{tab.label}</span>
              {tab.badge !== undefined && tab.badge > 0 && <i className="tab-badge">{tab.badge > 99 ? '99+' : tab.badge}</i>}
            </button>
          );
        })}
      </nav>
      <div className="right-tab-content">
        {snapshot && rightTab === 'overview' && <OverviewPanel />}
        {snapshot && rightTab === 'agent' && <AgentPanel />}
        {snapshot && rightTab === 'lineage' && <LineagePanel />}
        {snapshot && rightTab === 'events' && <EventPanel />}
      </div>
    </aside>
  );
}

function OverviewPanel() {
  const snapshot = useSimulationStore((s) => s.snapshot)!;
  const history = useSimulationStore((s) => s.history);
  const m = snapshot.metrics;
  const p = m.populations;
  const reference = history[Math.max(0, history.length - 16)];
  const delta = (key: GuildKind) => (reference ? p[key] - reference[key] : 0);
  const total = Math.max(1, p.total);
  const evenness = m.species_count > 1 ? m.shannon_diversity / Math.log(m.species_count) : 1;

  return (
    <div className="panel-stack">
      <div className="population-cards">
        {(['herbivore', 'predator', 'scavenger'] as GuildKind[]).map((kind) => {
          const change = delta(kind);
          return (
            <div key={kind} className={`pop-card pop-${kind}`}>
              <div className="pop-card-label"><i style={{ background: KIND_META[kind].color }} />{KIND_META[kind].short}</div>
              <strong>{p[kind]}</strong>
              <small className={change > 0 ? 'up' : change < 0 ? 'down' : ''}>
                {change > 0 ? `+${change}` : change} 近期
              </small>
            </div>
          );
        })}
      </div>

      <div className="trophic-bar-card">
        <div className="trophic-bar">
          <span style={{ width: `${(p.herbivore / total) * 100}%`, background: KIND_META.herbivore.color }} />
          <span style={{ width: `${(p.predator / total) * 100}%`, background: KIND_META.predator.color }} />
          <span style={{ width: `${(p.scavenger / total) * 100}%`, background: KIND_META.scavenger.color }} />
        </div>
        <div className="trophic-caption">
          <span>总个体 <b>{p.total}</b></span>
          <span>尸体/碎屑 <b>{m.carcass_count}</b></span>
          <span>出生/死亡 <b>{m.births}/{m.deaths}</b></span>
        </div>
      </div>

      <PopulationChart history={history} />

      <div className="block-card">
        <div className="block-title"><span>生境与能量流</span><small>闭环物质循环</small></div>
        <Meter label="植被生物量" value={m.vegetation_biomass} text={`${(m.vegetation_biomass * 100).toFixed(1)}%`} color="#4ade80" />
        <Meter label="土壤养分" value={m.soil_nutrients} text={`${(m.soil_nutrients * 100).toFixed(0)}%`} color="#38bdf8" />
        <Meter label="平均能量储备" value={m.avg_energy_ratio} text={`${(m.avg_energy_ratio * 100).toFixed(0)}%`} color="#fbbf24" />
      </div>

      <div className="block-card">
        <div className="block-title"><span>演化与多样性</span><small>熵与遗传离散度</small></div>
        <div className="metric-grid-2">
          <div className="metric-box"><span>活跃谱系</span><strong style={{ color: '#c084fc' }}>{m.species_count}</strong><small>最高第 {m.max_generation} 代</small></div>
          <div className="metric-box"><span>Shannon 多样性</span><strong style={{ color: '#38bdf8' }}>{m.shannon_diversity.toFixed(2)}</strong><small>均匀度 {(evenness * 100).toFixed(0)}%</small></div>
          <div className="metric-box"><span>遗传多样性</span><strong style={{ color: '#4ade80' }}>{(m.genetic_diversity * 100).toFixed(1)}%</strong><small>平均世代 {m.mean_generation.toFixed(1)}</small></div>
          <div className="metric-box"><span>平均速度基因</span><strong style={{ color: '#fbbf24' }}>{m.mean_speed_trait.toFixed(2)}</strong><small>视野均值 {m.mean_vision_trait.toFixed(0)}px</small></div>
        </div>
        <div className="spark-grid">
          <Sparkline label="速度性状漂移" values={history.map((h) => h.speed_trait)} color="#4ade80" />
          <Sparkline label="谱系数走势" values={history.map((h) => h.species)} color="#c084fc" />
        </div>
      </div>

      <div className="block-card">
        <div className="block-title"><span>行为生态位</span><small>当前状态分布</small></div>
        <div className="behavior-tags">
          {Object.entries(m.behaviors)
            .sort((a, b) => b[1] - a[1])
            .map(([state, count]) => (
              <span key={state}>{STATE_LABELS[state] || state}<b>{count}</b></span>
            ))}
        </div>
      </div>
    </div>
  );
}

function AgentPanel() {
  const snapshot = useSimulationStore((s) => s.snapshot)!;
  const selectedId = useSimulationStore((s) => s.selectedId);
  const agentDetail = useSimulationStore((s) => s.agentDetail);
  const detailMissing = useSimulationStore((s) => s.detailMissing);
  const followAgent = useSimulationStore((s) => s.followAgent);
  const selectAgent = useSimulationStore((s) => s.selectAgent);
  const [copied, setCopied] = useState(false);

  const summary = selectedId !== null ? snapshot.agents.find((a) => a.id === selectedId) : undefined;
  const detail = agentDetail?.id === selectedId ? agentDetail : null;

  const candidates = useMemo(() => {
    const agents = snapshot.agents;
    if (!agents.length) return [];
    const highestGen = agents.reduce((best, a) => (a.generation > best.generation ? a : best), agents[0]);
    const largest = agents.reduce((best, a) => (a.size > best.size ? a : best), agents[0]);
    const topLineage = snapshot.lineages[0];
    const lineageRep = topLineage ? agents.find((a) => a.lineage_id === topLineage.id) || agents[0] : agents[0];
    const random = agents[Math.floor(((snapshot.config.seed + 37) * 9301) % agents.length)];
    return [
      { label: `最高世代 · G${highestGen.generation}`, agent: highestGen },
      { label: `最大体型 · ${largest.size.toFixed(2)}`, agent: largest },
      { label: `优势谱系 L-${lineageRep.lineage_id}`, agent: lineageRep },
      { label: '随机邂逅一个新个体', agent: random },
    ];
  }, [snapshot.tick, snapshot.agents]);

  if (!summary) {
    return (
      <div className="agent-empty">
        <div className="empty-icon"><MousePointerClick size={26} /></div>
        <h3>{detailMissing && selectedId ? `个体 #${selectedId} 已死亡` : '点选画布中的生命体'}</h3>
        <p>{detailMissing && selectedId ? '每个生命都有生命周期。选择另一个个体，继续观察它的基因与谱系传承。' : '点击任意个体可查看完整基因组、亲缘与能量状态，并开启镜头跟随观察其猎食或逃逸过程。'}</p>
        {selectedId && (
          <button className="primary-outline-button" onClick={() => void selectAgent(null)}>关闭档案提示</button>
        )}
        <div className="candidate-section">
          <div className="block-title"><span>快速观察样本</span><small>精选代表性个体</small></div>
          {candidates.map((item) => (
            <button key={item.label} className="candidate-row" onClick={() => void selectAgent(item.agent.id)}>
              <span className="candidate-dot" style={{ background: lineageColor(item.agent.lineage_id) }} />
              <span>{item.label}</span>
              <b>#{item.agent.id}</b>
            </button>
          ))}
        </div>
      </div>
    );
  }

  const genome = detail?.genome;
  const energyRatio = summary.energy / summary.max_energy;

  return (
    <div className="panel-stack">
      {detailMissing && <div className="notice-banner danger">个体已于近期死亡，以下展示最后一次同步档案</div>}
      <div className="agent-profile-card">
        <div className="agent-profile-top">
          <span className={`guild-badge guild-${summary.kind}`}>{KIND_META[summary.kind].label}</span>
          <span className="lineage-pill" style={{ color: lineageColor(summary.lineage_id), borderColor: `${lineageColor(summary.lineage_id)}55` }}>
            L-{summary.lineage_id}
          </span>
          <strong>#{summary.id}</strong>
        </div>
        <div className="agent-subline">
          <span>{STATE_LABELS[summary.state] || summary.state}</span>
          <span>第 {summary.generation} 代</span>
          <span>{Math.round(summary.size * 100)}% 体型</span>
        </div>

        <div className="energy-gauge-block">
          <div className="slider-label"><span>能量储备</span><b>{summary.energy.toFixed(1)} / {summary.max_energy}</b></div>
          <div className="progress-track"><i style={{ width: `${Math.min(100, energyRatio * 100)}%`, background: energyRatio < 0.25 ? '#fb7185' : '#4ade80' }} /></div>
        </div>

        {detail && (
          <div className="detail-kv-grid">
            <div><span>存活时长</span><b>{detail.age} tick</b></div>
            <div><span>繁殖子代</span><b>{detail.children} 只</b></div>
            <div><span>最近摄入</span><b>{detail.last_intake.toFixed(1)}</b></div>
            <div><span>近邻同类</span><b>{detail.kin_nearby} 只</b></div>
            <div><span>坐标</span><b>{Math.round(detail.x)}, {Math.round(detail.y)}</b></div>
            <div><span>父母个体</span>
              {detail.parent_id ? (
                <button className="link-button" onClick={() => void selectAgent(detail.parent_id)}>#{detail.parent_id}</button>
              ) : <b>始祖/外源</b>}
            </div>
          </div>
        )}

        <div className="agent-action-row">
          <button className={`primary-outline-button ${followAgent ? 'active' : ''}`} onClick={() => useSimulationStore.getState().setFollowAgent(!followAgent)}>
            <Crosshair size={13} /> {followAgent ? '正在跟随（点击停止）' : '镜头跟随个体'}
          </button>
          {genome && (
            <button
              className="icon-action-button"
              title="复制基因组 JSON"
              onClick={() => {
                void navigator.clipboard?.writeText(JSON.stringify(genome, null, 2));
                setCopied(true);
                window.setTimeout(() => setCopied(false), 1400);
              }}
            >
              {copied ? <Check size={14} /> : <Copy size={14} />}
            </button>
          )}
        </div>
      </div>

      {genome ? (
        <div className="block-card">
          <div className="block-title"><span>基因组表达</span><small>10 个可遗传性状</small></div>
          <div className="genome-list">
            {(Object.keys(genome) as (keyof Genome)[]).map((key) => {
              const [low, high] = GENE_RANGES[key];
              const value = genome[key];
              const ratio = (value - low) / (high - low);
              const meta = GENE_META[key];
              return (
                <div className="gene-row" key={key} title={meta.hint}>
                  <div className="gene-row-top">
                    <span>{meta.label}</span>
                    <b>{value.toFixed(key === 'vision' ? 0 : key === 'mutation_rate' ? 3 : 2)}{meta.unit}</b>
                  </div>
                  <div className="gene-track">
                    <i style={{ width: `${Math.max(2, Math.min(100, ratio * 100))}%` }} />
                    <span className="species-baseline" style={{ left: `${baselinePercent(key)}%` }} title="该物种始祖典型值" />
                  </div>
                </div>
              );
            })}
          </div>
          <p className="gene-footnote"><i className="baseline-key" />竖线为始祖典型基因位置，可直观比较自然选择造成的偏移。</p>
        </div>
      ) : (
        <div className="loading-inline">正在同步个体完整基因组…</div>
      )}
    </div>
  );
}

function baselinePercent(key: keyof Genome): number {
  const baselines: Record<keyof Genome, number> = {
    speed: 2.1,
    vision: 92,
    size: 1.02,
    metabolism: 1.0,
    reproduction_threshold: 0.67,
    aggression: 0.25,
    sociability: 0.4,
    exploration: 0.45,
    longevity: 1.0,
    mutation_rate: 0.055,
  };
  const [low, high] = GENE_RANGES[key];
  return ((baselines[key] - low) / (high - low)) * 100;
}

function LineagePanel() {
  const snapshot = useSimulationStore((s) => s.snapshot)!;
  const colorMode = useSimulationStore((s) => s.colorMode);
  const highlightLineage = useSimulationStore((s) => s.highlightLineage);
  const maxCount = Math.max(1, ...snapshot.lineages.map((l) => l.count));
  const m = snapshot.metrics;

  return (
    <div className="panel-stack">
      <div className="block-card diversity-hero">
        <div className="diversity-number">
          <span>当前活跃谱系</span>
          <strong>{m.species_count}</strong>
          <small>最高演化至第 {m.max_generation} 代 · Shannon H′ = {m.shannon_diversity.toFixed(3)}</small>
        </div>
        <button
          className="primary-outline-button"
          onClick={() => useSimulationStore.getState().setColorMode(useSimulationStore.getState().colorMode === 'lineage' ? 'guild' : 'lineage')}
        >
          <Eye size={13} /> {colorMode === 'lineage' ? '切换营养级配色' : '用谱系色铺满画布'}
        </button>
      </div>

      <p className="section-explainer">后代与亲本谱系质心的平均归一化基因距离超过分化阈值时，会独立成新谱系。点击条目可在画布高亮该谱系。</p>

      <div className="lineage-list">
        {snapshot.lineages.map((lineage, index) => {
          const highlighted = highlightLineage === lineage.id;
          const color = lineageColor(lineage.id);
          return (
            <div
              key={lineage.id}
              className={`lineage-card ${highlighted ? 'highlighted' : ''}`}
              onClick={() => {
                const next = highlighted ? null : lineage.id;
                useSimulationStore.getState().setHighlightLineage(next);
                if (next !== null) useSimulationStore.getState().setColorMode('lineage');
              }}
            >
              <div className="lineage-card-head">
                <span className="rank-badge">#{index + 1}</span>
                <i className="lineage-swatch" style={{ background: color, boxShadow: `0 0 10px ${color}70` }} />
                <strong>L-{lineage.id}</strong>
                <span className={`mini-kind kind-${lineage.kind}`}>{KIND_META[lineage.kind].short}</span>
                <b className="lineage-count">{lineage.count} 只</b>
              </div>
              <div className="progress-track slim">
                <i style={{ width: `${(lineage.count / maxCount) * 100}%`, background: color }} />
              </div>
              <div className="lineage-meta">
                <span>均代 {lineage.mean_generation}</span>
                <span>速度 {lineage.mean_speed}</span>
                <span>视野 {lineage.mean_vision}</span>
                <span>累计出生 {lineage.births}</span>
                <button
                  className="link-button"
                  onClick={(e) => {
                    e.stopPropagation();
                    const member = snapshot.agents.find((a) => a.lineage_id === lineage.id);
                    if (member) void useSimulationStore.getState().selectAgent(member.id);
                  }}
                >
                  <LocateFixed size={11} /> 定位
                </button>
              </div>
            </div>
          );
        })}
        {snapshot.lineages.length === 0 && <div className="empty-small">当前无存活谱系，可重置场景或投放个体。</div>}
      </div>
    </div>
  );
}

function EventPanel() {
  const snapshot = useSimulationStore((s) => s.snapshot)!;
  const [filter, setFilter] = useState('all');
  const events = useMemo(() => {
    return [...snapshot.events]
      .reverse()
      .filter((e) => filter === 'all' || e.kind === filter || (filter === 'climate' && e.kind === 'environment'));
  }, [snapshot.events, filter]);

  return (
    <div className="panel-stack">
      <div className="event-filters">
        {[
          ['all', '全部'],
          ['speciation', '分化'],
          ['intervention', '干预'],
          ['climate', '气候'],
          ['extinction', '存亡'],
        ].map(([key, label]) => (
          <button key={key} className={filter === key ? 'active' : ''} onClick={() => setFilter(key)}>{label}</button>
        ))}
      </div>
      <div className="event-timeline">
        {events.map((event) => (
          <article key={event.id} className={`event-item severity-${event.severity}`}>
            <div className="event-dot" />
            <div className="event-body">
              <div className="event-top">
                <strong>{event.title}</strong>
                <span>T-{event.tick}</span>
              </div>
              <p>{event.description}</p>
            </div>
          </article>
        ))}
        {events.length === 0 && (
          <div className="empty-small"><Skull size={20} /><p>当前筛选条件下暂无事件</p></div>
        )}
      </div>
      <div className="event-hint-card">
        <Sparkles size={14} />
        <p>事件会自动记录新谱系诞生、极端种群崩溃、局部灭绝与生态位重建。尝试触发“持续干旱”后再观察系统恢复。</p>
      </div>
    </div>
  );
}

function Meter({ label, value, text, color }: { label: string; value: number; text: string; color: string }) {
  return (
    <div className="meter-row">
      <div className="slider-label"><span>{label}</span><b>{text}</b></div>
      <div className="progress-track slim"><i style={{ width: `${Math.max(0, Math.min(100, value * 100))}%`, background: color }} /></div>
    </div>
  );
}
