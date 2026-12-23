import { create } from 'zustand';
import { api } from '../api';
import type {
  AgentDetail,
  ColorMode,
  GuildKind,
  HistoryPoint,
  Overlays,
  PresetMeta,
  RightTab,
  SimulationConfig,
  Snapshot,
} from '../types';

interface Notice {
  id: number;
  text: string;
  tone: 'info' | 'success' | 'warning' | 'danger';
}

interface SimulationState {
  snapshot: Snapshot | null;
  history: HistoryPoint[];
  presets: PresetMeta[];
  connected: boolean;
  loading: boolean;
  busyAction: string | null;
  selectedId: number | null;
  agentDetail: AgentDetail | null;
  detailMissing: boolean;
  followAgent: boolean;
  highlightLineage: number | null;
  colorMode: ColorMode;
  rightTab: RightTab;
  overlays: Overlays;
  visibleKinds: Record<GuildKind, boolean>;
  notice: Notice | null;

  bootstrap: () => Promise<void>;
  toggleRunning: () => Promise<void>;
  step: (steps?: number) => Promise<void>;
  reset: (presetId?: string, seed?: number) => Promise<void>;
  updateConfig: (changes: Partial<SimulationConfig>) => Promise<void>;
  intervene: (action: string, intensity?: number) => Promise<void>;
  selectAgent: (id: number | null, openTab?: boolean) => Promise<void>;
  refreshSelectedDetail: () => Promise<void>;
  setFollowAgent: (value: boolean) => void;
  setHighlightLineage: (id: number | null) => void;
  setColorMode: (mode: ColorMode) => void;
  setRightTab: (tab: RightTab) => void;
  toggleOverlay: (key: keyof Overlays) => void;
  toggleVisibleKind: (kind: GuildKind) => void;
  pushNotice: (text: string, tone?: Notice['tone']) => void;
}

let socket: WebSocket | null = null;
let reconnectTimer: number | null = null;
let bootstrapped = false;
let noticeSeq = 1;
let configSeq = 0;

function toHistoryPoint(snapshot: Snapshot): HistoryPoint {
  const m = snapshot.metrics;
  return {
    tick: snapshot.tick,
    herbivore: m.populations.herbivore,
    predator: m.populations.predator,
    scavenger: m.populations.scavenger,
    total: m.populations.total,
    vegetation: m.vegetation_biomass,
    species: m.species_count,
    shannon: m.shannon_diversity,
    genetic_diversity: m.genetic_diversity,
    speed_trait: m.mean_speed_trait,
    vision_trait: m.mean_vision_trait,
    generation: m.mean_generation,
  };
}

export const useSimulationStore = create<SimulationState>((set, get) => {
  const applySnapshot = (incoming: Snapshot, replaceHistory = false) => {
    const current = get();
    const previous = current.snapshot;
    let nextHistory = current.history;

    if (replaceHistory || incoming.history || !previous || incoming.tick < previous.tick) {
      nextHistory = incoming.history ? [...incoming.history] : [toHistoryPoint(incoming)];
    } else if (incoming.tick !== previous.tick) {
      const last = nextHistory[nextHistory.length - 1];
      if (!last || incoming.tick - last.tick >= 5) {
        nextHistory = [...nextHistory, toHistoryPoint(incoming)].slice(-900);
      }
    }

    const selectedStillAlive =
      current.selectedId === null || incoming.agents.some((agent) => agent.id === current.selectedId);
    set({
      snapshot: { ...incoming, history: nextHistory },
      history: nextHistory,
      connected: true,
      loading: false,
      ...(selectedStillAlive
        ? {}
        : { selectedId: null, agentDetail: null, followAgent: false, detailMissing: false }),
    });
  };

  const runAction = async (label: string, work: () => Promise<Snapshot>) => {
    set({ busyAction: label });
    try {
      const result = await work();
      applySnapshot(result, Boolean(result.history));
      if (!result.history) {
        const full = await api.snapshot();
        applySnapshot(full, true);
      }
      void get().refreshSelectedDetail();
    } catch (error) {
      get().pushNotice(error instanceof Error ? error.message : '操作失败', 'danger');
    } finally {
      set({ busyAction: null });
    }
  };

  const connectSocket = () => {
    if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) return;
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    socket = new WebSocket(`${protocol}//${window.location.host}/ws/simulation`);
    socket.onopen = () => set({ connected: true });
    socket.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data) as Snapshot;
        if (data.type === 'snapshot') applySnapshot(data, Boolean(data.history));
      } catch {
        // Ignore malformed frames without interrupting the stream.
      }
    };
    socket.onclose = () => {
      set({ connected: false });
      socket = null;
      if (reconnectTimer === null) {
        reconnectTimer = window.setTimeout(() => {
          reconnectTimer = null;
          connectSocket();
        }, 1500);
      }
    };
    socket.onerror = () => {
      socket?.close();
    };
  };

  return {
    snapshot: null,
    history: [],
    presets: [],
    connected: false,
    loading: true,
    busyAction: null,
    selectedId: null,
    agentDetail: null,
    detailMissing: false,
    followAgent: false,
    highlightLineage: null,
    colorMode: 'guild',
    rightTab: 'overview',
    overlays: { vegetation: true, nutrients: false, vision: true, trails: false },
    visibleKinds: { herbivore: true, predator: true, scavenger: true },
    notice: null,

    bootstrap: async () => {
      if (bootstrapped) return;
      bootstrapped = true;
      try {
        const [presets, initial] = await Promise.all([api.presets(), api.snapshot()]);
        set({ presets });
        applySnapshot(initial, true);
        connectSocket();
      } catch (error) {
        set({ loading: false });
        get().pushNotice(`无法连接仿真服务：${error instanceof Error ? error.message : '未知错误'}`, 'danger');
        window.setTimeout(() => {
          bootstrapped = false;
          void get().bootstrap();
        }, 3000);
      }
    },

    toggleRunning: async () => {
      const snap = get().snapshot;
      if (!snap) return;
      await runAction(snap.running ? 'pause' : 'start', snap.running ? api.pause : api.start);
    },

    step: async (steps = 1) => runAction('step', () => api.step(steps)),

    reset: async (presetId, seed) => {
      const current = get().snapshot;
      const targetPreset = presetId || current?.preset_id || 'balanced';
      const targetSeed = seed ?? (current ? current.config.seed : 42);
      set({
        highlightLineage: null,
        selectedId: null,
        agentDetail: null,
        followAgent: false,
        detailMissing: false,
      });
      await runAction('reset', () => api.reset(targetPreset, targetSeed));
      get().pushNotice(`场景已重置 · 种子 ${targetSeed}`, 'success');
    },

    updateConfig: async (changes) => {
      const seq = ++configSeq;
      const current = get().snapshot;
      if (current) {
        const optimistic = { ...current, config: { ...current.config, ...changes } };
        set({ snapshot: optimistic });
      }
      try {
        const result = await api.updateConfig(changes);
        if (seq === configSeq) applySnapshot(result);
      } catch (error) {
        if (seq === configSeq) {
          const restored = await api.snapshot();
          applySnapshot(restored, true);
          get().pushNotice(error instanceof Error ? error.message : '参数更新失败', 'danger');
        }
      }
    },

    intervene: async (action, intensity = 1) => {
      await runAction(`intervention:${action}`, () => api.intervene(action, intensity));
    },

    selectAgent: async (id, openTab = true) => {
      set({ selectedId: id, detailMissing: false, agentDetail: id === get().selectedId ? get().agentDetail : null });
      if (id === null) {
        set({ agentDetail: null, followAgent: false });
        return;
      }
      if (openTab) set({ rightTab: 'agent' });
      try {
        const detail = await api.agent(id);
        if (get().selectedId === id) {
          set({ agentDetail: detail, detailMissing: false });
        }
      } catch {
        if (get().selectedId === id) {
          set({ selectedId: null, agentDetail: null, followAgent: false, detailMissing: false });
          get().pushNotice('该个体已死亡或已被重置，已退出观察', 'info');
        }
      }
    },

    refreshSelectedDetail: async () => {
      const { selectedId: id, detailMissing } = get();
      if (id === null || detailMissing) return;
      try {
        const detail = await api.agent(id);
        if (get().selectedId === id) set({ agentDetail: detail, detailMissing: false });
      } catch {
        if (get().selectedId === id) {
          set({ selectedId: null, agentDetail: null, followAgent: false, detailMissing: false });
          get().pushNotice('该个体已死亡或已被重置，已退出观察', 'info');
        }
      }
    },

    setFollowAgent: (value) => set({ followAgent: value }),
    setHighlightLineage: (id) => set({ highlightLineage: id }),
    setColorMode: (mode) => set({ colorMode: mode }),
    setRightTab: (tab) => set({ rightTab: tab }),
    toggleOverlay: (key) => set((state) => ({ overlays: { ...state.overlays, [key]: !state.overlays[key] } })),
    toggleVisibleKind: (kind) =>
      set((state) => ({ visibleKinds: { ...state.visibleKinds, [kind]: !state.visibleKinds[kind] } })),
    pushNotice: (text, tone = 'info') => {
      const id = noticeSeq++;
      set({ notice: { id, text, tone } });
      window.setTimeout(() => {
        if (get().notice?.id === id) set({ notice: null });
      }, 3600);
    },
  };
});
