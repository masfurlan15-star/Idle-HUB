import React, { useState } from 'react';
import {
  Bell,
  CheckSquare,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Square,
  Trash2
} from 'lucide-react';
import { useHub } from '../context/HubContext';
import { formatClock } from '../analytics/huntAnalytics';
import type { GameAlertTimer } from '../types/hub';

const CATEGORY_LABELS: Record<GameAlertTimer['category'], string> = {
  boss: 'Boss / Spawn',
  stamina: 'Energia / Suprimento',
  bag: 'Mochila / Loot',
  'hunt-check': 'Checagem de Hunt',
  event: 'Evento / Reset'
};

export const AlertsView: React.FC = () => {
  const {
    state,
    addAlertTimer,
    toggleAlertTimer,
    resetAlertTimer,
    deleteAlertTimer,
    addRoutineItem,
    toggleRoutineItem,
    resetAllRoutines,
    deleteRoutineItem
  } = useHub();

  const [alertGameId, setAlertGameId] = useState(state.games[0]?.id ?? '');
  const [alertTitle, setAlertTitle] = useState('');
  const [alertCategory, setAlertCategory] = useState<GameAlertTimer['category']>('hunt-check');
  const [alertMinutes, setAlertMinutes] = useState(30);

  const [routineGameId, setRoutineGameId] = useState(state.games[0]?.id ?? '');
  const [routineTitle, setRoutineTitle] = useState('');
  const [routineReset, setRoutineReset] = useState('Diário');

  const handleCreateAlert = (e: React.FormEvent) => {
    e.preventDefault();
    if (!alertGameId || !alertTitle.trim()) return;
    const game = state.games.find((g) => g.id === alertGameId);
    addAlertTimer({
      gameId: alertGameId,
      accountId: game?.accounts[0]?.id ?? 'default',
      title: alertTitle.trim(),
      category: alertCategory,
      intervalSec: Math.max(60, Math.round(alertMinutes * 60)),
      running: true,
      soundEnabled: true
    });
    setAlertTitle('');
  };

  const handleCreateRoutine = (e: React.FormEvent) => {
    e.preventDefault();
    if (!routineGameId || !routineTitle.trim()) return;
    addRoutineItem({
      gameId: routineGameId,
      title: routineTitle.trim(),
      resetLabel: routineReset.trim() || 'Diário'
    });
    setRoutineTitle('');
  };

  const completedCount = state.routines.filter((r) => r.completed).length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <header className="topbar">
        <div className="topbar-title-group">
          <h1>Alertas, Timers & Rotinas Diárias</h1>
          <p>
            Configure avisos de boss, recarga de suprimentos, mochila cheia e checklist por jogo
          </p>
        </div>

        <div className="topbar-actions">
          <button type="button" className="btn" onClick={resetAllRoutines}>
            <RotateCcw size={14} />
            Reiniciar Checklist Diário
          </button>
        </div>
      </header>

      <div className="content-scroll">
        <div className="grid-2">
          {/* Timers e Alertas */}
          <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="card-header" style={{ marginBottom: 0 }}>
              <h2 className="card-title">
                <Bell size={16} color="#f59e0b" />
                Timers & Triggers ({state.alerts.length})
              </h2>
            </div>

            <form
              onSubmit={handleCreateAlert}
              className="card"
              style={{ background: '#0a101d', padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}
            >
              <div className="form-grid-2">
                <select
                  className="select"
                  aria-label="Jogo do alerta"
                  value={alertGameId}
                  onChange={(e) => setAlertGameId(e.target.value)}
                >
                  {state.games.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>

                <select
                  className="select"
                  aria-label="Categoria do alerta"
                  value={alertCategory}
                  onChange={(e) =>
                    setAlertCategory(e.target.value as GameAlertTimer['category'])
                  }
                >
                  {Object.entries(CATEGORY_LABELS).map(([id, label]) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>

              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  className="input"
                  placeholder="Título do alerta (ex.: Checar mochila / Boss)"
                  value={alertTitle}
                  onChange={(e) => setAlertTitle(e.target.value)}
                  required
                />
                <input
                  type="number"
                  min={1}
                  max={720}
                  className="input mono"
                  style={{ width: 92 }}
                  value={alertMinutes}
                  onChange={(e) => setAlertMinutes(Math.max(1, Number(e.target.value)))}
                  title="Intervalo em minutos"
                />
                <button type="submit" className="btn btn-primary btn-sm">
                  <Plus size={14} />
                  Criar
                </button>
              </div>
            </form>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {state.alerts.map((alert) => {
                const game = state.games.find((g) => g.id === alert.gameId);
                const pct = Math.max(
                  0,
                  Math.min(100, Math.round(((alert.intervalSec - alert.remainingSec) / alert.intervalSec) * 100))
                );
                return (
                  <div
                    key={alert.id}
                    style={{
                      padding: 12,
                      borderRadius: 10,
                      background: '#0a101d',
                      border: `1px solid ${
                        alert.running ? 'rgba(245, 158, 11, 0.35)' : 'var(--border-subtle)'
                      }`,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <div>
                        <div style={{ fontWeight: 600, fontSize: 13.5 }}>{alert.title}</div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                          {game?.name ?? alert.gameId} · {CATEGORY_LABELS[alert.category]} · Disparos:{' '}
                          {alert.triggeredCount}
                        </div>
                      </div>
                      <div className="mono" style={{ fontSize: 17, fontWeight: 700, color: alert.running ? 'var(--accent-amber)' : 'var(--text-secondary)' }}>
                        {formatClock(alert.remainingSec)}
                      </div>
                    </div>

                    <div className="progress-track">
                      <div className="progress-fill" style={{ width: `${pct}%` }} />
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => toggleAlertTimer(alert.id)}
                      >
                        {alert.running ? <Pause size={12} /> : <Play size={12} />}
                        {alert.running ? 'Pausar' : 'Iniciar'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => resetAlertTimer(alert.id)}
                        title="Reiniciar tempo"
                      >
                        <RotateCcw size={12} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon"
                        onClick={() => deleteAlertTimer(alert.id)}
                        title="Excluir alerta"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Checklist Diário */}
          <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="card-header" style={{ marginBottom: 0 }}>
              <h2 className="card-title">
                <CheckSquare size={16} color="#10b981" />
                Checklist de Rotinas Idle ({completedCount}/{state.routines.length})
              </h2>
            </div>

            <form
              onSubmit={handleCreateRoutine}
              className="card"
              style={{ background: '#0a101d', padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}
            >
              <div className="form-grid-2">
                <select
                  className="select"
                  aria-label="Jogo da rotina"
                  value={routineGameId}
                  onChange={(e) => setRoutineGameId(e.target.value)}
                >
                  {state.games.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
                <input
                  className="input"
                  placeholder="Reset (ex.: 00:00 UTC, 4h)"
                  value={routineReset}
                  onChange={(e) => setRoutineReset(e.target.value)}
                />
              </div>

              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  className="input"
                  placeholder="Nova tarefa recorrente (ex.: Coletar farming, girar roleta)"
                  value={routineTitle}
                  onChange={(e) => setRoutineTitle(e.target.value)}
                  required
                />
                <button type="submit" className="btn btn-emerald btn-sm">
                  <Plus size={14} />
                  Add
                </button>
              </div>
            </form>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {state.routines.map((item) => {
                const game = state.games.find((g) => g.id === item.gameId);
                return (
                  <div
                    key={item.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      padding: '10px 12px',
                      borderRadius: 10,
                      background: '#0a101d',
                      border: '1px solid var(--border-subtle)',
                      opacity: item.completed ? 0.65 : 1
                    }}
                  >
                    <button
                      type="button"
                      className="btn-ghost"
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 10,
                        border: 'none',
                        cursor: 'pointer',
                        textAlign: 'left',
                        flex: 1,
                        padding: 0
                      }}
                      onClick={() => toggleRoutineItem(item.id)}
                    >
                      {item.completed ? (
                        <CheckSquare size={17} color="#10b981" />
                      ) : (
                        <Square size={17} color="#64748b" />
                      )}
                      <div>
                        <div
                          style={{
                            fontSize: 13,
                            fontWeight: 500,
                            textDecoration: item.completed ? 'line-through' : 'none'
                          }}
                        >
                          {item.title}
                        </div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                          {game?.name ?? item.gameId} · Reset: {item.resetLabel}
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      className="btn btn-ghost btn-icon"
                      onClick={() => deleteRoutineItem(item.id)}
                      title="Remover item"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
