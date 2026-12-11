import React from 'react';
import {
  Activity,
  BarChart3,
  Bell,
  Gamepad2,
  LayoutGrid,
  Monitor,
  Pause,
  Play,
  Smartphone,
  Volume2,
  VolumeX
} from 'lucide-react';
import { useHub } from '../context/HubContext';
import { formatClock } from '../analytics/huntAnalytics';
import type { NavView } from '../types/hub';

export const Sidebar: React.FC = () => {
  const {
    state,
    desktopStatus,
    liveTrackerElapsedSec,
    setActiveView,
    toggleGlobalSound,
    toggleHuntTrackerPause
  } = useHub();

  const runningAlerts = state.alerts.filter((a) => a.running).length;
  const pendingRoutines = state.routines.filter((r) => !r.completed).length;

  const navItems: Array<{
    id: NavView;
    label: string;
    icon: React.ReactNode;
    badge?: string;
    badgeTone?: 'cyan' | 'emerald' | 'amber' | 'violet';
  }> = [
    {
      id: 'deck',
      label: 'Deck de Jogos',
      icon: <LayoutGrid size={16} />,
      badge: String(state.deckSlots.length),
      badgeTone: 'cyan'
    },
    {
      id: 'reports',
      label: 'Relatórios & Hunts',
      icon: <BarChart3 size={16} />,
      badge: String(state.sessions.length),
      badgeTone: 'emerald'
    },
    {
      id: 'catalog',
      label: 'Catálogo & Contas',
      icon: <Gamepad2 size={16} />,
      badge: String(state.games.length),
      badgeTone: 'violet'
    },
    {
      id: 'alerts',
      label: 'Alertas & Rotinas',
      icon: <Bell size={16} />,
      badge: runningAlerts > 0 ? `${runningAlerts} ativos` : pendingRoutines > 0 ? `${pendingRoutines}` : undefined,
      badgeTone: runningAlerts > 0 ? 'amber' : undefined
    },
    {
      id: 'companion',
      label: 'Companion & Guias',
      icon: <Smartphone size={16} />
    }
  ];

  const trackedGame = state.activeTracker
    ? state.games.find((g) => g.id === state.activeTracker?.gameId)
    : null;

  return (
    <aside className="sidebar" aria-label="Navegação principal">
      <div className="brand">
        <div className="brand-mark">
          <Activity size={19} />
        </div>
        <div>
          <div className="brand-title">Idle HUB</div>
          <div className="brand-sub">Command Center</div>
        </div>
      </div>

      <nav className="nav-list">
        {navItems.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`nav-btn ${state.activeView === item.id ? 'active' : ''}`}
            onClick={() => setActiveView(item.id)}
          >
            <span className="nav-btn-left">
              {item.icon}
              <span>{item.label}</span>
            </span>
            {item.badge && (
              <span className={`badge-pill ${item.badgeTone ?? ''}`}>{item.badge}</span>
            )}
          </button>
        ))}
      </nav>

      {state.activeTracker && (
        <div className="tracker-mini">
          <div className="tracker-mini-header">
            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span className="pulse-dot" />
              {state.activeTracker.running ? 'HUNT AO VIVO' : 'HUNT PAUSADA'}
            </span>
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              style={{ width: 24, height: 24 }}
              onClick={toggleHuntTrackerPause}
              title={state.activeTracker.running ? 'Pausar cronômetro' : 'Retomar cronômetro'}
            >
              {state.activeTracker.running ? <Pause size={13} /> : <Play size={13} />}
            </button>
          </div>
          <div style={{ fontSize: 13, fontWeight: 600 }}>{state.activeTracker.huntName}</div>
          <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
            {trackedGame?.name ?? 'Jogo'}
          </div>
          <div className="mono" style={{ fontSize: 18, fontWeight: 700, color: '#f8fafc' }}>
            {formatClock(liveTrackerElapsedSec)}
          </div>
          <button
            type="button"
            className="btn btn-emerald btn-sm"
            onClick={() => setActiveView('reports')}
          >
            Finalizar & Registrar
          </button>
        </div>
      )}

      <div className="sidebar-footer">
        <div className="runtime-chip">
          <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Monitor size={14} />
            {desktopStatus.isTauri ? 'Desktop WebView2' : 'Modo Web / PWA'}
          </span>
          <span className={`badge-pill ${desktopStatus.isTauri ? 'emerald' : 'cyan'}`}>
            {desktopStatus.isTauri ? 'Isolado' : 'Local'}
          </span>
        </div>

        <button type="button" className="btn btn-sm" onClick={toggleGlobalSound}>
          {state.soundMuted ? <VolumeX size={14} /> : <Volume2 size={14} />}
          {state.soundMuted ? 'Alertas silenciados' : 'Som de alertas ligado'}
        </button>
      </div>
    </aside>
  );
};
