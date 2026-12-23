export type GuildKind = 'herbivore' | 'predator' | 'scavenger';
export type RightTab = 'overview' | 'agent' | 'lineage' | 'events';
export type ColorMode = 'guild' | 'lineage';

export interface SimulationConfig {
  seed: number;
  world_width: number;
  world_height: number;
  grid_cols: number;
  grid_rows: number;
  topology: 'torus' | 'bounce';
  initial_herbivores: number;
  initial_predators: number;
  initial_scavengers: number;
  grass_regrowth: number;
  grass_diffusion: number;
  herbivore_bite: number;
  herbivore_energy_yield: number;
  herbivore_metabolism: number;
  predator_metabolism: number;
  scavenger_metabolism: number;
  offspring_energy_ratio: number;
  mutation_rate_scale: number;
  speciation_threshold: number;
  seasons_enabled: boolean;
  season_length: number;
  season_strength: number;
  baseline_moisture: number;
  max_agents: number;
  max_carcasses: number;
  ticks_per_second: number;
  speed_multiplier: number;
}

export interface Genome {
  speed: number;
  vision: number;
  size: number;
  metabolism: number;
  reproduction_threshold: number;
  aggression: number;
  sociability: number;
  exploration: number;
  longevity: number;
  mutation_rate: number;
}

export interface AgentSummary {
  id: number;
  kind: GuildKind;
  x: number;
  y: number;
  angle: number;
  energy: number;
  max_energy: number;
  size: number;
  generation: number;
  lineage_id: number;
  state: string;
  target_id?: number | null;
}

export interface AgentDetail extends AgentSummary {
  vx: number;
  vy: number;
  age: number;
  parent_id: number | null;
  children: number;
  target_id: number | null;
  last_intake: number;
  created_tick: number;
  genome: Genome;
  lineage_born_tick: number;
  lineage_total_births: number;
  kin_nearby: number;
}

export interface CarcassSummary {
  id: number;
  x: number;
  y: number;
  biomass: number;
}

export interface Metrics {
  tick: number;
  populations: Record<GuildKind | 'total', number>;
  births: number;
  deaths: number;
  death_breakdown: Record<'predation' | 'starvation' | 'old_age' | 'other', number>;
  species_count: number;
  shannon_diversity: number;
  genetic_diversity: number;
  mean_speed_trait: number;
  mean_vision_trait: number;
  mean_generation: number;
  max_generation: number;
  avg_energy_ratio: number;
  vegetation_biomass: number;
  soil_nutrients: number;
  carcass_count: number;
  carcass_biomass: number;
  behaviors: Record<string, number>;
}

export interface WorldInfo {
  width: number;
  height: number;
  cols: number;
  rows: number;
  topology: string;
  season_name: string;
  season_progress: number;
  sunlight: number;
  moisture: number;
  temperature: number;
  weather: string;
  weather_remaining: number;
}

export interface LineageSummary {
  id: number;
  kind: GuildKind;
  count: number;
  born_tick: number;
  births: number;
  mean_generation: number;
  mean_speed: number;
  mean_vision: number;
}

export interface EcoEvent {
  id: number;
  tick: number;
  kind: string;
  severity: 'info' | 'success' | 'warning' | 'danger' | string;
  title: string;
  description: string;
}

export interface HistoryPoint {
  tick: number;
  herbivore: number;
  predator: number;
  scavenger: number;
  total: number;
  vegetation: number;
  species: number;
  shannon: number;
  genetic_diversity: number;
  speed_trait: number;
  vision_trait: number;
  generation: number;
}

export interface Snapshot {
  type: 'snapshot';
  tick: number;
  running: boolean;
  preset_id: string;
  config: SimulationConfig;
  populations: Record<GuildKind | 'total', number>;
  world: WorldInfo;
  agents: AgentSummary[];
  carcasses: CarcassSummary[];
  vegetation: number[];
  nutrients: number[];
  metrics: Metrics;
  lineages: LineageSummary[];
  events: EcoEvent[];
  history?: HistoryPoint[];
}

export interface PresetMeta {
  id: string;
  name: string;
  en_name: string;
  subtitle: string;
  description: string;
  accent: string;
  tags: string[];
  config: SimulationConfig;
}

export interface Overlays {
  vegetation: boolean;
  nutrients: boolean;
  vision: boolean;
  trails: boolean;
}
