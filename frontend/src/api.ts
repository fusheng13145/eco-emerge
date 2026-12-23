import type { AgentDetail, PresetMeta, SimulationConfig, Snapshot } from './types';

const API_PREFIX = import.meta.env.VITE_API_PREFIX || '/api';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_PREFIX}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });
  if (!response.ok) {
    let message = `请求失败 (${response.status})`;
    try {
      const body = await response.json();
      if (typeof body.detail === 'string') message = body.detail;
    } catch {
      // Keep default status message when response body is not JSON.
    }
    throw new Error(message);
  }
  return response.json() as Promise<T>;
}

export const api = {
  presets: () => request<PresetMeta[]>('/presets'),
  snapshot: () => request<Snapshot>('/simulation/snapshot?include_history=true'),
  start: () => request<Snapshot>('/simulation/start', { method: 'POST', body: '{}' }),
  pause: () => request<Snapshot>('/simulation/pause', { method: 'POST', body: '{}' }),
  step: (steps = 1) =>
    request<Snapshot>('/simulation/step', { method: 'POST', body: JSON.stringify({ steps }) }),
  reset: (presetId: string, seed: number, overrides?: Partial<SimulationConfig>) =>
    request<Snapshot>('/simulation/reset', {
      method: 'POST',
      body: JSON.stringify({ preset_id: presetId, seed, overrides, autoplay: true }),
    }),
  updateConfig: (changes: Partial<SimulationConfig>) =>
    request<Snapshot>('/simulation/config', { method: 'POST', body: JSON.stringify({ changes }) }),
  intervene: (action: string, intensity = 1) =>
    request<Snapshot>('/simulation/interventions', {
      method: 'POST',
      body: JSON.stringify({ action, intensity }),
    }),
  agent: (id: number) => request<AgentDetail>(`/simulation/agents/${id}`),
};
