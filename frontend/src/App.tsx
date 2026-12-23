import { useEffect, useState } from 'react';
import {
  ChevronsLeft,
  ChevronsRight,
  HelpCircle,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
  Sparkles,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useSimulationStore } from './store/simulationStore';
import { SimulationCanvas } from './components/SimulationCanvas';
import { LeftSidebar } from './components/LeftSidebar';
import { RightSidebar } from './components/RightSidebar';
import { HelpModal } from './components/HelpModal';

export function App() {
  const snapshot = useSimulationStore((s) => s.snapshot);
  const presets = useSimulationStore((s) => s.presets);
  const loading = useSimulationStore((s) => s.loading);
  const connected = useSimulationStore((s) => s.connected);
  const busyAction = useSimulationStore((s) => s.busyAction);
  const notice = useSimulationStore((s) => s.notice);

  const [helpOpen, setHelpOpen] = useState(false);
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [seedEditing, setSeedEditing] = useState(false);
  const [seedValue, setSeedValue] = useState('42');

  useEffect(() => {
    void useSimulationStore.getState().bootstrap();
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName)) return;
      if (event.code === 'Space') {
        event.preventDefault();
        void useSimulationStore.getState().toggleRunning();
      } else if (event.key === 's' || event.key === 'S') {
        void useSimulationStore.getState().step(1);
      } else if (event.key === 'r' || event.key === 'R') {
        void useSimulationStore.getState().reset();
      } else if (event.key === 'f' || event.key === 'F') {
        if (useSimulationStore.getState().selectedId !== null) {
          useSimulationStore.getState().setFollowAgent(!useSimulationStore.getState().followAgent);
        }
      } else if (event.key === '?') {
        setHelpOpen(true);
      } else if (event.key === 'Escape') {
        setHelpOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const changeSpeed = (multiplier: number) => {
    void useSimulationStore.getState().updateConfig({ speed_multiplier: multiplier });
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand-block">
          <div className="brand-mark">
            <svg viewBox="0 0 32 32" fill="none">
              <circle cx="16" cy="16" r="12" stroke="#4ade80" strokeWidth="1.5" strokeOpacity="0.45" />
              <path d="M8 19c4-10 13-12 17-4-4 8-12 9-17 4Z" fill="#4ade80" fillOpacity="0.22" stroke="#4ade80" strokeWidth="1.5" />
              <circle cx="21" cy="10" r="2.3" fill="#38bdf8" />
            </svg>
          </div>
          <div>
            <div className="brand-title">ECO<span>·</span>EMERGE</div>
            <div className="brand-subtitle">多智能体生态涌现模拟器</div>
          </div>
        </div>

        <div className="top-scenario">
          <label>场景</label>
          <select
            value={snapshot?.preset_id || 'balanced'}
            onChange={(e) => void useSimulationStore.getState().reset(e.target.value, snapshot?.config.seed)}
            disabled={busyAction === 'reset'}
          >
            {presets.map((preset) => (
              <option key={preset.id} value={preset.id}>{preset.name} · {preset.subtitle}</option>
            ))}
          </select>
          <div className="seed-chip" onClick={() => { setSeedValue(String(snapshot?.config.seed ?? 42)); setSeedEditing(true); }}>
            <Sparkles size={11} /> SEED {snapshot?.config.seed ?? 42}
          </div>
          {seedEditing && (
            <form
              className="seed-popover"
              onSubmit={(e) => {
                e.preventDefault();
                const parsed = Math.max(0, Math.min(2147483647, Number(seedValue) || 0));
                setSeedEditing(false);
                void useSimulationStore.getState().reset(snapshot?.preset_id, parsed);
              }}
            >
              <label>自定义随机种子（确定性可复现）</label>
              <div>
                <input autoFocus type="number" min={0} max={2147483647} value={seedValue} onChange={(e) => setSeedValue(e.target.value)} />
                <button type="submit">应用</button>
                <button type="button" className="icon-button" onClick={() => setSeedEditing(false)}><X size={14} /></button>
              </div>
            </form>
          )}
        </div>

        <div className="transport-bar">
          <button
            className={`play-button ${snapshot?.running ? 'running' : ''}`}
            onClick={() => void useSimulationStore.getState().toggleRunning()}
            title="开始 / 暂停（Space）"
            disabled={!snapshot}
          >
            {snapshot?.running ? <Pause size={15} /> : <Play size={15} />}
            {snapshot?.running ? '运行中' : '已暂停'}
          </button>
          <button className="transport-icon" onClick={() => void useSimulationStore.getState().step(1)} title="单步 +1（S）">
            <SkipForward size={15} />
          </button>
          <button className="transport-step10" onClick={() => void useSimulationStore.getState().step(10)} title="快进 10 tick">+10</button>
          <button className="transport-icon" onClick={() => void useSimulationStore.getState().reset()} title="按当前种子重置（R）">
            <RotateCcw size={14} />
          </button>
          <div className="speed-buttons">
            {[0.5, 1, 2, 5].map((speed) => (
              <button
                key={speed}
                className={snapshot?.config.speed_multiplier === speed ? 'active' : ''}
                onClick={() => changeSpeed(speed)}
              >
                {speed}×
              </button>
            ))}
          </div>
        </div>

        <div className="top-status">
          <div className="tick-readout">
            <span>TICK</span>
            <strong>{String(snapshot?.tick ?? 0).padStart(6, '0')}</strong>
          </div>
          <div className={`connection-badge ${connected ? 'online' : 'offline'}`} title={connected ? 'WebSocket 实时连接正常' : 'WebSocket 重连中'}>
            {connected ? <Wifi size={13} /> : <WifiOff size={13} />}
          </div>
          <button className="icon-button" onClick={() => setHelpOpen(true)} title="使用指南与快捷键"><HelpCircle size={17} /></button>
          <button className="icon-button sidebar-toggle left-toggle" onClick={() => setLeftOpen(!leftOpen)} title="切换左侧面板"><ChevronsLeft size={16} /></button>
          <button className="icon-button sidebar-toggle right-toggle" onClick={() => setRightOpen(!rightOpen)} title="切换右侧面板"><ChevronsRight size={16} /></button>
        </div>
      </header>

      <main className={`workspace ${!leftOpen ? 'left-collapsed' : ''} ${!rightOpen ? 'right-collapsed' : ''}`}>
        {leftOpen && <LeftSidebar />}
        <section className="center-stage">
          {snapshot ? (
            <SimulationCanvas />
          ) : (
            <div className="boot-screen">
              <div className="boot-orbit"><i /><i /><i /></div>
              <h2>{loading ? '正在孕育第一座生态舱…' : '正在尝试重新连接仿真后端'}</h2>
              <p>确认 FastAPI 服务已在 127.0.0.1:8010 启动</p>
            </div>
          )}
        </section>
        {rightOpen && <RightSidebar />}
      </main>

      {notice && (
        <div className={`toast-notice toast-${notice.tone}`} role="status">
          <span>{notice.text}</span>
          <button onClick={() => useSimulationStore.setState({ notice: null })}><X size={13} /></button>
        </div>
      )}

      {helpOpen && <HelpModal onClose={() => setHelpOpen(false)} />}
    </div>
  );
}
