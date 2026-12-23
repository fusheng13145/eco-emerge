import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  CloudDrizzle,
  Dices,
  Flame,
  FlaskConical,
  Ghost,
  Leaf,
  Radiation,
  RotateCcw,
  Scissors,
  SlidersHorizontal,
  Sprout,
  SunMedium,
  Users,
  Wind,
} from 'lucide-react';
import type { SimulationConfig } from '../types';
import { useSimulationStore } from '../store/simulationStore';

type NumericKey =
  | 'grass_regrowth'
  | 'grass_diffusion'
  | 'baseline_moisture'
  | 'season_strength'
  | 'season_length'
  | 'herbivore_bite'
  | 'herbivore_energy_yield'
  | 'herbivore_metabolism'
  | 'predator_metabolism'
  | 'scavenger_metabolism'
  | 'mutation_rate_scale'
  | 'speciation_threshold'
  | 'offspring_energy_ratio'
  | 'max_agents'
  | 'ticks_per_second';

interface SliderSpec {
  key: NumericKey;
  label: string;
  min: number;
  max: number;
  step: number;
  unit?: string;
  decimals?: number;
  hint?: string;
}

const PARAM_GROUPS: Record<'climate' | 'metabolism' | 'evolution', SliderSpec[]> = {
  climate: [
    { key: 'grass_regrowth', label: '植被自然增长率', min: 0.01, max: 0.18, step: 0.005, decimals: 3, hint: '基础光照与湿度良好时的逻辑斯蒂增长速率' },
    { key: 'baseline_moisture', label: '基础土壤湿度', min: 0.3, max: 1.5, step: 0.05, decimals: 2, hint: '气候平衡湿度，干旱后逐渐回归该值' },
    { key: 'season_strength', label: '季节波动幅度', min: 0, max: 0.8, step: 0.05, decimals: 2, hint: '调节春夏秋冬光照与温度振幅' },
    { key: 'season_length', label: '四季周期长度', min: 300, max: 4800, step: 100, unit: ' tick', hint: '完整四季循环所需的仿真步数' },
  ],
  metabolism: [
    { key: 'herbivore_bite', label: '植食单次啃食量', min: 0.02, max: 0.2, step: 0.005, decimals: 3, hint: '单位时间对局部草场的最大消耗' },
    { key: 'herbivore_energy_yield', label: '植物能量转化', min: 50, max: 260, step: 5, hint: '单位植物生物量可转化的能量' },
    { key: 'herbivore_metabolism', label: '植食代谢倍率', min: 0.4, max: 2.5, step: 0.05, unit: '×', decimals: 2, hint: '提高后植食者饥饿死亡风险上升' },
    { key: 'predator_metabolism', label: '捕食代谢倍率', min: 0.4, max: 2.5, step: 0.05, unit: '×', decimals: 2, hint: '直接决定捕食者追捕与生存的能耗压力' },
    { key: 'scavenger_metabolism', label: '腐食代谢倍率', min: 0.4, max: 2.5, step: 0.05, unit: '×', decimals: 2 },
  ],
  evolution: [
    { key: 'mutation_rate_scale', label: '全局突变尺度', min: 0, max: 4, step: 0.1, unit: '×', decimals: 1, hint: '放大或关闭所有基因遗传时的变异幅度' },
    { key: 'speciation_threshold', label: '物种分化阈值', min: 0.04, max: 0.28, step: 0.005, decimals: 3, hint: '基因距离超过该阈值时建立新谱系，越小越易分化' },
    { key: 'offspring_energy_ratio', label: '子代能量投资', min: 0.15, max: 0.6, step: 0.01, decimals: 2, hint: '亲代繁殖时转移给后代的基础能量比例' },
    { key: 'max_agents', label: '种群生态位总配额', min: 150, max: 1200, step: 50, unit: ' 只', hint: '按植食74%、捕食10%、腐食16%分配软容量' },
    { key: 'ticks_per_second', label: '基础仿真速率', min: 5, max: 60, step: 5, unit: ' t/s', hint: '再乘顶部倍速得到目标每秒 tick 数' },
  ],
};

const INTERVENTIONS = [
  { action: 'rain', label: '人工降雨', desc: '150 tick 内快速增湿，促进植物爆发', icon: CloudDrizzle, color: '#38bdf8' },
  { action: 'drought', label: '持续干旱', desc: '湿度持续下降，检验食物瓶颈韧性', icon: Wind, color: '#fbbf24' },
  { action: 'heatwave', label: '极端热浪', desc: '全体代谢成本提升 32%，持续耗水', icon: SunMedium, color: '#fb7185' },
  { action: 'food_bloom', label: '植被爆发', desc: '随机多点注入高浓度生物量与养分', icon: Sprout, color: '#4ade80' },
  { action: 'add_herbivores', label: '投放植食者', desc: '引入外源种群，补充遗传多样性', icon: Leaf, color: '#4ade80' },
  { action: 'add_predators', label: '投放捕食者', desc: '施加顶级捕食压力，触发猎物释放链', icon: Activity, color: '#fb7185' },
  { action: 'add_scavengers', label: '投放腐食者', desc: '增强尸体与有机碎屑分解回收', icon: Users, color: '#fbbf24' },
  { action: 'gene_shock', label: '基因冲击', desc: '诱变群体基因组，加速性状重排筛选', icon: Radiation, color: '#c084fc' },
  { action: 'cull_predators', label: '清理捕食者', desc: '移除 45% 捕食者并转化为腐食资源', icon: Scissors, color: '#f97316' },
  { action: 'season_cycle', label: '切换环面拓扑', desc: '切换无缝环绕空间与边界反弹', icon: Ghost, color: '#94a3b8', special: true },
];

export function LeftSidebar() {
  const snapshot = useSimulationStore((s) => s.snapshot);
  const presets = useSimulationStore((s) => s.presets);
  const busyAction = useSimulationStore((s) => s.busyAction);
  const colorMode = useSimulationStore((s) => s.colorMode);
  const reset = useSimulationStore((s) => s.reset);
  const updateConfig = useSimulationStore((s) => s.updateConfig);
  const intervene = useSimulationStore((s) => s.intervene);

  const [openSections, setOpenSections] = useState({ presets: true, interventions: true, params: true });
  const [paramTab, setParamTab] = useState<'climate' | 'metabolism' | 'evolution'>('climate');
  const [intensity, setIntensity] = useState(1);
  const [drafts, setDrafts] = useState<Partial<Record<NumericKey, number>>>({});
  const timers = useRef(new Map<string, number>());

  useEffect(() => {
    setDrafts({});
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current.clear();
  }, [snapshot?.preset_id, snapshot?.config.seed]);

  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);

  if (!snapshot) return null;
  const config = snapshot.config;
  const preset = presets.find((p) => p.id === snapshot.preset_id);

  const toggleSection = (key: keyof typeof openSections) => setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));

  const handleSlider = (spec: SliderSpec, value: number) => {
    setDrafts((prev) => ({ ...prev, [spec.key]: value }));
    const existing = timers.current.get(spec.key);
    if (existing) window.clearTimeout(existing);
    timers.current.set(
      spec.key,
      window.setTimeout(() => {
        timers.current.delete(spec.key);
        setDrafts((prev) => {
          const next = { ...prev };
          delete next[spec.key];
          return next;
        });
        void updateConfig({ [spec.key]: value } as Partial<SimulationConfig>);
      }, 220),
    );
  };

  const resetGroupParams = () => {
    if (!preset) return;
    const keys = PARAM_GROUPS[paramTab].map((s) => s.key);
    const changes: Partial<SimulationConfig> = {};
    for (const key of keys) (changes as Record<string, number>)[key] = preset.config[key];
    setDrafts({});
    void updateConfig(changes);
  };

  return (
    <aside className="sidebar left-sidebar">
      <section className="panel-section">
        <button className="section-heading" onClick={() => toggleSection('presets')}>
          <span><FlaskConical size={14} />实验场景</span>
          <small>{openSections.presets ? '−' : '+'}</small>
        </button>
        {openSections.presets && (
          <div className="section-body preset-list">
            {presets.map((item) => {
              const active = item.id === snapshot.preset_id;
              return (
                <button
                  key={item.id}
                  className={`preset-card ${active ? 'active' : ''}`}
                  style={active ? { borderColor: `${item.accent}66`, background: `${item.accent}0d` } : undefined}
                  onClick={() => void reset(item.id, config.seed)}
                  disabled={busyAction === 'reset'}
                >
                  <div className="preset-card-top">
                    <span className="preset-dot" style={{ background: item.accent, boxShadow: `0 0 10px ${item.accent}80` }} />
                    <strong>{item.name}</strong>
                    <small>{item.en_name}</small>
                  </div>
                  <p>{item.subtitle}</p>
                  <div className="preset-tags">
                    {item.tags.map((tag) => <span key={tag}>{tag}</span>)}
                  </div>
                </button>
              );
            })}
            <div className="seed-row">
              <span>随机种子 <b>{config.seed}</b></span>
              <button onClick={() => void reset(snapshot.preset_id, Math.floor(Math.random() * 999999))} title="使用新随机种子重开当前场景">
                <Dices size={13} /> 换种子重开
              </button>
            </div>
            {preset && <p className="preset-description">{preset.description}</p>}
          </div>
        )}
      </section>

      <section className="panel-section">
        <div className="section-heading" onClick={() => toggleSection('interventions')}>
          <span><Flame size={14} />环境干预</span>
          <div className="intensity-picker" onClick={(e) => e.stopPropagation()}>
            {[0.5, 1, 2].map((v) => (
              <button key={v} className={intensity === v ? 'active' : ''} onClick={() => setIntensity(v)}>{v}×</button>
            ))}
          </div>
        </div>
        {openSections.interventions && (
          <div className="section-body">
            {snapshot.world.weather !== 'normal' && (
              <div className="active-weather-banner">
                <span>正在生效：{snapshot.world.weather === 'rain' ? '人工降雨' : snapshot.world.weather === 'drought' ? '持续干旱' : '极端热浪'}</span>
                <b>剩余 {snapshot.world.weather_remaining} tick</b>
                <div className="progress-track slim"><i style={{ width: `${Math.min(100, snapshot.world.weather_remaining / 2.4)}%` }} /></div>
              </div>
            )}
            <div className="intervention-grid">
              {INTERVENTIONS.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.action}
                    className="intervention-button"
                    title={`${item.desc}（强度 ${intensity}×）`}
                    disabled={busyAction === `intervention:${item.action}`}
                    onClick={() => {
                      if (item.special) {
                        void updateConfig({ topology: config.topology === 'torus' ? 'bounce' : 'torus' });
                      } else {
                        void intervene(item.action, intensity);
                      }
                    }}
                  >
                    <span className="intervention-icon" style={{ color: item.color, background: `${item.color}15` }}><Icon size={15} /></span>
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>

      <section className="panel-section">
        <button className="section-heading" onClick={() => toggleSection('params')}>
          <span><SlidersHorizontal size={14} />参数实验室</span>
          <small>{openSections.params ? '−' : '+'}</small>
        </button>
        {openSections.params && (
          <div className="section-body">
            <div className="param-tabs">
              {(
                [
                  ['climate', '生态环境'],
                  ['metabolism', '代谢能量'],
                  ['evolution', '遗传演化'],
                ] as const
              ).map(([key, label]) => (
                <button key={key} className={paramTab === key ? 'active' : ''} onClick={() => setParamTab(key)}>{label}</button>
              ))}
            </div>

            <label className="switch-row">
              <span>启用四季循环</span>
              <input
                type="checkbox"
                checked={config.seasons_enabled}
                onChange={(e) => void updateConfig({ seasons_enabled: e.target.checked })}
              />
              <i />
            </label>

            <div className="slider-list">
              {PARAM_GROUPS[paramTab].map((spec) => {
                const value = drafts[spec.key] ?? config[spec.key];
                return (
                  <div className="slider-control" key={spec.key} title={spec.hint}>
                    <div className="slider-label">
                      <span>{spec.label}</span>
                      <b>{spec.decimals !== undefined ? value.toFixed(spec.decimals) : value}{spec.unit || ''}</b>
                    </div>
                    <input
                      type="range"
                      min={spec.min}
                      max={spec.max}
                      step={spec.step}
                      value={value}
                      onChange={(e) => handleSlider(spec, Number(e.target.value))}
                    />
                  </div>
                );
              })}
            </div>

            <button className="text-button reset-params" onClick={resetGroupParams}>
              <RotateCcw size={12} /> 恢复当前组为场景默认值
            </button>
          </div>
        )}
      </section>

      <section className="panel-section compact-bottom-section">
        <div className="mini-control-row">
          <span>个体着色</span>
          <div className="segmented mini">
            <button className={colorMode === 'guild' ? 'active' : ''} onClick={() => useSimulationStore.getState().setColorMode('guild')}>营养级</button>
            <button className={colorMode === 'lineage' ? 'active' : ''} onClick={() => useSimulationStore.getState().setColorMode('lineage')}>谱系</button>
          </div>
        </div>
        <div className="mini-control-row">
          <span>空间边界</span>
          <div className="segmented mini">
            <button className={config.topology === 'torus' ? 'active' : ''} onClick={() => void updateConfig({ topology: 'torus' })}>无缝环面</button>
            <button className={config.topology === 'bounce' ? 'active' : ''} onClick={() => void updateConfig({ topology: 'bounce' })}>边界反弹</button>
          </div>
        </div>
      </section>
    </aside>
  );
}
