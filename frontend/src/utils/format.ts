import type { GuildKind } from '../types';

export const KIND_META: Record<
  GuildKind,
  { label: string; short: string; color: string; glow: string; shape: string }
> = {
  herbivore: { label: '植食者', short: '植食', color: '#4ade80', glow: 'rgba(74,222,128,0.45)', shape: '圆形' },
  predator: { label: '捕食者', short: '捕食', color: '#fb7185', glow: 'rgba(251,113,133,0.45)', shape: '菱形' },
  scavenger: { label: '腐食者', short: '腐食', color: '#fbbf24', glow: 'rgba(251,191,36,0.45)', shape: '六边形' },
};

export const STATE_LABELS: Record<string, string> = {
  graze: '啃食中',
  forage: '觅食中',
  flee: '逃逸中',
  hunt: '追捕中',
  prowl: '巡猎中',
  scavenge: '取食腐肉',
  wander: '游荡探索',
  newborn: '初生幼体',
};

export const GENE_META: Record<string, { label: string; unit: string; hint: string }> = {
  speed: { label: '移动速度', unit: '', hint: '基础巡航与冲刺速度基准' },
  vision: { label: '感知视野', unit: 'px', hint: '局部邻居与资源感知半径' },
  size: { label: '体型大小', unit: '', hint: '影响体型半径、能量容量与代谢成本' },
  metabolism: { label: '代谢效率', unit: '×', hint: '越低越节省能量，过高消耗更快' },
  reproduction_threshold: { label: '繁殖阈值', unit: '', hint: '能量占最大能量比例达到该值方可繁殖' },
  aggression: { label: '攻击倾向', unit: '', hint: '影响捕猎成功率与腐食者攻击弱体概率' },
  sociability: { label: '群居倾向', unit: '', hint: '个体向同类聚集的倾向强度' },
  exploration: { label: '探索倾向', unit: '', hint: '无目标时转向扰动与巡游强度' },
  longevity: { label: '寿命潜力', unit: '×', hint: '基础寿限的倍率' },
  mutation_rate: { label: '自身突变率', unit: '', hint: '基因组变异的步长尺度，可随演化改变' },
};

export function lineageColor(id: number): string {
  const hue = (id * 137.508 + 38) % 360;
  return `hsl(${hue.toFixed(0)}, 78%, 63%)`;
}

export function lineageHue(id: number): number {
  return (id * 137.508 + 38) % 360;
}

export function compactNumber(value: number): string {
  if (value >= 10000) return `${(value / 1000).toFixed(1)}k`;
  return Math.round(value).toLocaleString('zh-CN');
}

export function weatherLabel(kind: string): string {
  return { normal: '气候平稳', rain: '降雨增湿', drought: '干旱胁迫', heatwave: '热浪高温' }[kind] || kind;
}
