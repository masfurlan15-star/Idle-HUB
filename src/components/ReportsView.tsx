import React, { useMemo, useState } from 'react';
import {
  Award,
  Clock,
  Coins,
  Download,
  Pause,
  Play,
  Plus,
  Sparkles,
  Target,
  Trash2,
  TrendingUp,
  Zap
} from 'lucide-react';
import { useHub } from '../context/HubContext';
import { getAdapterById } from '../adapters/registry';
import {
  calculateSnapshotDelta,
  computeSessionMetrics,
  estimateHoursToGoal,
  exportSessionsToCsv,
  formatClock,
  formatCompactNumber,
  formatDuration,
  recommendHunts
} from '../analytics/huntAnalytics';
import { HuntComparisonChart, SessionTrendChart } from './HuntCharts';
import type { HuntObjective } from '../types/hub';

const OBJECTIVE_OPTIONS: Array<{ id: HuntObjective; label: string }> = [
  { id: 'balanced', label: 'Equilibrado' },
  { id: 'xp', label: 'Rush XP' },
  { id: 'profit', label: 'Farm Lucro' },
  { id: 'kills', label: 'Abates / Drops' }
];

export const ReportsView: React.FC = () => {
  const {
    state,
    liveTrackerElapsedSec,
    notify,
    startHuntTracker,
    toggleHuntTrackerPause,
    cancelHuntTracker,
    addHuntSession,
    deleteHuntSession,
    openGameInDeck
  } = useHub();

  const [selectedGameId, setSelectedGameId] = useState<string>(state.games[0]?.id ?? 'all');
  const [selectedAccountId, setSelectedAccountId] = useState<string>('all');
  const [objective, setObjective] = useState<HuntObjective>('balanced');
  const [goalMetric, setGoalMetric] = useState<'xp' | 'profit'>('xp');
  const [goalAmount, setGoalAmount] = useState<number>(1_000_000);
  const [showModal, setShowModal] = useState<boolean>(false);
  const [modalFromTracker, setModalFromTracker] = useState<boolean>(false);

  // Estado do formulário de registro de sessão
  const [formGameId, setFormGameId] = useState<string>(state.games[0]?.id ?? '');
  const [formAccountId, setFormAccountId] = useState<string>(
    state.games[0]?.accounts[0]?.id ?? ''
  );
  const [formHuntName, setFormHuntName] = useState<string>(
    state.games[0]?.knownHunts[0] ?? 'Hunt Principal'
  );
  const [formBuildTag, setFormBuildTag] = useState<string>('Build Principal');
  const [formDurationMin, setFormDurationMin] = useState<number>(60);
  const [entryMode, setEntryMode] = useState<'direct' | 'snapshot'>('direct');
  const [formXp, setFormXp] = useState<number>(180000);
  const [formCurrency, setFormCurrency] = useState<number>(65000);
  const [formCost, setFormCost] = useState<number>(10000);
  const [formDropValue, setFormDropValue] = useState<number>(25000);
  const [formKills, setFormKills] = useState<number>(520);
  const [formRareCount, setFormRareCount] = useState<number>(1);
  const [formRareNote, setFormRareNote] = useState<string>('');
  const [formNotes, setFormNotes] = useState<string>('');
  // Snapshot inicial -> final
  const [snapStartXp, setSnapStartXp] = useState<number>(0);
  const [snapEndXp, setSnapEndXp] = useState<number>(0);
  const [snapStartCur, setSnapStartCur] = useState<number>(0);
  const [snapEndCur, setSnapEndCur] = useState<number>(0);
  const [snapStartKills, setSnapStartKills] = useState<number>(0);
  const [snapEndKills, setSnapEndKills] = useState<number>(0);
  const [rawLogSnippet, setRawLogSnippet] = useState<string>('');

  const selectedGame = state.games.find((g) => g.id === selectedGameId) ?? null;
  const currencyLabel = selectedGame?.currencyLabel ?? 'Moeda';
  const killUnitLabel = selectedGame?.killUnitLabel ?? 'Abates';

  const filteredSessions = useMemo(() => {
    return state.sessions.filter((s) => {
      if (selectedGameId !== 'all' && s.gameId !== selectedGameId) return false;
      if (selectedAccountId !== 'all' && s.accountId !== selectedAccountId) return false;
      return true;
    });
  }, [state.sessions, selectedGameId, selectedAccountId]);

  const recommendations = useMemo(() => {
    return recommendHunts(
      filteredSessions,
      objective,
      selectedGameId === 'all' ? undefined : selectedGameId
    );
  }, [filteredSessions, objective, selectedGameId]);

  const summaryKpis = useMemo(() => {
    let totalSec = 0;
    let totalXp = 0;
    let totalNet = 0;
    let totalKills = 0;
    for (const s of filteredSessions) {
      totalSec += s.durationSec;
      totalXp += s.xpGain;
      totalNet += s.currencyGain + s.dropValue - s.supplyCost;
      totalKills += s.kills;
    }
    const totalHours = totalSec / 3600;
    return {
      totalSec,
      avgXpPerHour: totalHours > 0 ? totalXp / totalHours : 0,
      avgNetPerHour: totalHours > 0 ? totalNet / totalHours : 0,
      avgKillsPerHour: totalHours > 0 ? totalKills / totalHours : 0
    };
  }, [filteredSessions]);

  const topRec = recommendations[0];
  const secondRec = recommendations[1];

  const topGoalHours = topRec
    ? estimateHoursToGoal(
        goalAmount,
        goalMetric === 'xp' ? topRec.aggregate.avgXpPerHour : topRec.aggregate.avgNetProfitPerHour
      )
    : null;
  const secondGoalHours = secondRec
    ? estimateHoursToGoal(
        goalAmount,
        goalMetric === 'xp'
          ? secondRec.aggregate.avgXpPerHour
          : secondRec.aggregate.avgNetProfitPerHour
      )
    : null;

  const openNewSessionModal = (fromTracker: boolean) => {
    const isFromTracker = Boolean(fromTracker && state.activeTracker);
    setModalFromTracker(isFromTracker);
    if (isFromTracker && state.activeTracker) {
      const trk = state.activeTracker;
      setFormGameId(trk.gameId);
      setFormAccountId(trk.accountId);
      setFormHuntName(trk.huntName);
      setFormBuildTag(trk.buildTag);
      setFormDurationMin(Math.max(1, Math.round(liveTrackerElapsedSec / 60)));
      if (trk.initialXp > 0 || trk.initialCurrency > 0 || trk.initialKills > 0) {
        setEntryMode('snapshot');
        setSnapStartXp(trk.initialXp);
        setSnapEndXp(trk.initialXp);
        setSnapStartCur(trk.initialCurrency);
        setSnapEndCur(trk.initialCurrency);
        setSnapStartKills(trk.initialKills);
        setSnapEndKills(trk.initialKills);
      } else {
        setEntryMode('direct');
      }
    } else {
      const targetGame = selectedGame ?? state.games[0];
      if (targetGame) {
        setFormGameId(targetGame.id);
        setFormAccountId(targetGame.accounts[0]?.id ?? 'default');
        setFormHuntName(targetGame.knownHunts[0] ?? 'Hunt Principal');
      }
      setEntryMode('direct');
      setFormDurationMin(60);
    }
    setRawLogSnippet('');
    setShowModal(true);
  };

  const handleApplyAdapterSnippet = () => {
    const game = state.games.find((g) => g.id === formGameId);
    const adapter = getAdapterById(game?.adapterId ?? 'generic');
    const parsed = adapter.parseTelemetrySnippet(rawLogSnippet);
    if (!parsed) {
      notify('Não foi possível extrair métricas desse texto. Use ex.: xp: 150k | gold: 40k | kills: 500', 'warn');
      return;
    }
    setEntryMode('direct');
    if (parsed.xpGain !== undefined) setFormXp(parsed.xpGain);
    if (parsed.currencyGain !== undefined) setFormCurrency(parsed.currencyGain);
    if (parsed.supplyCost !== undefined) setFormCost(parsed.supplyCost);
    if (parsed.dropValue !== undefined) setFormDropValue(parsed.dropValue);
    if (parsed.kills !== undefined) setFormKills(parsed.kills);
    if (parsed.rareDropsCount !== undefined) setFormRareCount(parsed.rareDropsCount);
    notify(`Métricas preenchidas pelo ${adapter.name}!`, 'success');
  };

  const handleSaveSession = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formGameId || !formHuntName.trim()) {
      notify('Escolha o jogo e o nome da hunt.', 'warn');
      return;
    }

    const durationSec = Math.max(60, Math.round(formDurationMin * 60));
    const xpGain =
      entryMode === 'snapshot' ? calculateSnapshotDelta(snapStartXp, snapEndXp) : Math.max(0, formXp);
    const currencyGain =
      entryMode === 'snapshot'
        ? calculateSnapshotDelta(snapStartCur, snapEndCur)
        : Math.max(0, formCurrency);
    const kills =
      entryMode === 'snapshot'
        ? calculateSnapshotDelta(snapStartKills, snapEndKills)
        : Math.max(0, formKills);

    addHuntSession(
      {
        gameId: formGameId,
        accountId: formAccountId || 'default',
        huntName: formHuntName.trim(),
        buildTag: formBuildTag.trim() || 'Padrão',
        startedAt: new Date().toISOString(),
        durationSec,
        xpGain,
        currencyGain,
        supplyCost: Math.max(0, formCost),
        dropValue: Math.max(0, formDropValue),
        kills,
        rareDropsCount: Math.max(0, formRareCount),
        rareDropsNote: formRareNote.trim(),
        notes: formNotes.trim()
      },
      { clearActiveTracker: modalFromTracker }
    );
    setModalFromTracker(false);
    setShowModal(false);
  };

  const handleExportCsv = () => {
    const csv = exportSessionsToCsv(filteredSessions);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `idle-hub-hunts-${selectedGameId}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    notify('Relatório CSV exportado.', 'success');
  };

  const formGame = state.games.find((g) => g.id === formGameId);
  const formAdapter = getAdapterById(formGame?.adapterId ?? 'generic');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <header className="topbar">
        <div className="topbar-title-group">
          <h1>Relatórios de Desempenho & Hunts</h1>
          <p>Compare XP/h, lucro líquido/h e descubra exatamente onde caçar em cada jogo</p>
        </div>

        <div className="topbar-actions">
          <button type="button" className="btn" onClick={handleExportCsv} disabled={filteredSessions.length === 0}>
            <Download size={14} />
            Exportar CSV
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => openNewSessionModal(false)}
          >
            <Plus size={15} />
            Registrar Sessão
          </button>
        </div>
      </header>

      <div className="content-scroll">
        {/* Barra de Filtros + Objetivo */}
        <div
          className="card"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            flexWrap: 'wrap',
            marginBottom: 16,
            padding: '12px 16px'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span className="field-label">Jogo:</span>
              <select
                className="select"
                aria-label="Filtrar relatório por jogo"
                style={{ width: 190 }}
                value={selectedGameId}
                onChange={(e) => {
                  setSelectedGameId(e.target.value);
                  setSelectedAccountId('all');
                }}
              >
                <option value="all">Todos os Jogos</option>
                {state.games.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </div>

            {selectedGame && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span className="field-label">Conta:</span>
                <select
                  className="select"
                  aria-label="Filtrar relatório por conta"
                  style={{ width: 165 }}
                  value={selectedAccountId}
                  onChange={(e) => setSelectedAccountId(e.target.value)}
                >
                  <option value="all">Todas as contas</option>
                  {selectedGame.accounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span className="field-label">Objetivo da recomendação:</span>
            <div className="segmented" role="group" aria-label="Objetivo da hunt">
              {OBJECTIVE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={objective === opt.id ? 'active' : ''}
                  onClick={() => setObjective(opt.id)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Banner do Tracker Ao Vivo */}
        {state.activeTracker && (
          <div
            className="card"
            style={{
              marginBottom: 16,
              background:
                'linear-gradient(120deg, rgba(16, 185, 129, 0.16), rgba(14, 21, 37, 0.96) 60%)',
              borderColor: 'rgba(16, 185, 129, 0.45)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              flexWrap: 'wrap'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <span className="pulse-dot" />
              <div>
                <div style={{ fontSize: 12, color: 'var(--accent-emerald)', fontWeight: 600 }}>
                  TRACKER DE HUNT EM ANDAMENTO
                </div>
                <div style={{ fontSize: 15, fontWeight: 700 }}>
                  {state.activeTracker.huntName}{' '}
                  <span style={{ fontWeight: 400, color: 'var(--text-secondary)', fontSize: 13 }}>
                    ({state.games.find((g) => g.id === state.activeTracker?.gameId)?.name ?? 'Jogo'})
                  </span>
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span className="mono" style={{ fontSize: 22, fontWeight: 700 }}>
                {formatClock(liveTrackerElapsedSec)}
              </span>
              <button type="button" className="btn btn-sm" onClick={toggleHuntTrackerPause}>
                {state.activeTracker.running ? <Pause size={14} /> : <Play size={14} />}
                {state.activeTracker.running ? 'Pausar' : 'Retomar'}
              </button>
              <button
                type="button"
                className="btn btn-emerald btn-sm"
                onClick={() => openNewSessionModal(true)}
              >
                Encerrar & Salvar
              </button>
              <button type="button" className="btn btn-danger btn-sm" onClick={cancelHuntTracker}>
                Descartar
              </button>
            </div>
          </div>
        )}

        {/* KPIs */}
        <div className="kpi-grid">
          <div className="kpi-card">
            <div className="kpi-label">
              <span>Hunt Recomendada #1</span>
              <Award size={15} color="#10b981" />
            </div>
            <div className="kpi-value" style={{ fontSize: 18 }}>
              {topRec ? topRec.aggregate.huntName : 'Sem dados'}
            </div>
            <div className="kpi-sub">
              {topRec
                ? `Score ${topRec.score}/100 · ${topRec.aggregate.sessionsCount} sessão(ões)`
                : 'Registre sua primeira hunt'}
            </div>
          </div>

          <div className="kpi-card">
            <div className="kpi-label">
              <span>XP / hora Médio</span>
              <Zap size={15} color="#22d3ee" />
            </div>
            <div className="kpi-value mono" style={{ color: 'var(--accent-cyan)' }}>
              {formatCompactNumber(summaryKpis.avgXpPerHour)}
            </div>
            <div className="kpi-sub">
              {topRec
                ? `Melhor hunt: ${formatCompactNumber(topRec.aggregate.avgXpPerHour)} XP/h`
                : 'Baseado nas sessões filtradas'}
            </div>
          </div>

          <div className="kpi-card">
            <div className="kpi-label">
              <span>Lucro Líquido / hora</span>
              <Coins size={15} color="#10b981" />
            </div>
            <div
              className={`kpi-value mono ${summaryKpis.avgNetPerHour >= 0 ? 'positive' : 'negative'}`}
            >
              {formatCompactNumber(summaryKpis.avgNetPerHour)} {currencyLabel}
            </div>
            <div className="kpi-sub">Moeda + valor de drops − suprimentos</div>
          </div>

          <div className="kpi-card">
            <div className="kpi-label">
              <span>Tempo Monitorado</span>
              <Clock size={15} color="#8b5cf6" />
            </div>
            <div className="kpi-value mono">{formatDuration(summaryKpis.totalSec)}</div>
            <div className="kpi-sub">
              {filteredSessions.length} sessões · {formatCompactNumber(summaryKpis.avgKillsPerHour)}{' '}
              {killUnitLabel}/h
            </div>
          </div>
        </div>

        {/* Recomendador "Onde Caçar Agora" */}
        <div className="card-header" style={{ marginTop: 6 }}>
          <h2 className="card-title">
            <Sparkles size={16} color="#10b981" />
            Onde Caçar Agora — Ranking Inteligente
          </h2>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            Ordenado pelo objetivo: <strong>{OBJECTIVE_OPTIONS.find((o) => o.id === objective)?.label}</strong>
          </span>
        </div>

        {recommendations.length > 0 ? (
          <div className="rec-grid">
            {recommendations.slice(0, 3).map((rec) => {
              const recGame = state.games.find((g) => g.id === rec.aggregate.gameId);
              const recCurrency = recGame?.currencyLabel ?? currencyLabel;
              const recKills = recGame?.killUnitLabel ?? killUnitLabel;
              return (
                <article
                  key={`${rec.aggregate.gameId}-${rec.aggregate.huntName}`}
                  className={`rec-card ${rec.rank === 1 ? 'winner' : ''}`}
                >
                  <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 3 }}>
                        <span className={`badge-pill ${rec.rank === 1 ? 'emerald' : 'cyan'}`}>
                          #{rec.rank} {rec.rank === 1 ? 'MELHOR ESCOLHA' : 'ALTERNATIVA'}
                        </span>
                        {selectedGameId === 'all' && recGame && (
                          <span className="badge-pill violet">{recGame.name}</span>
                        )}
                      </div>
                      <h3 style={{ margin: '4px 0 0', fontSize: 16 }}>{rec.aggregate.huntName}</h3>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        Build destaque: {rec.aggregate.topBuildTag} · {rec.aggregate.sessionsCount}{' '}
                        sessão(ões)
                      </div>
                    </div>
                    <span className="rec-score-ring">{rec.score}</span>
                  </div>

                  <div className="form-grid-3" style={{ gap: 8 }}>
                    <div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>XP/h</div>
                      <div className="mono" style={{ fontSize: 14, fontWeight: 700 }}>
                        {formatCompactNumber(rec.aggregate.avgXpPerHour)}
                      </div>
                      <div
                        style={{
                          fontSize: 11,
                          color: rec.xpDeltaPctVsGameAvg >= 0 ? 'var(--accent-emerald)' : 'var(--text-muted)'
                        }}
                      >
                        {rec.xpDeltaPctVsGameAvg >= 0 ? '+' : ''}
                        {rec.xpDeltaPctVsGameAvg}% vs média
                      </div>
                    </div>

                    <div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                        Lucro/h ({recCurrency})
                      </div>
                      <div
                        className={`mono ${
                          rec.aggregate.avgNetProfitPerHour >= 0 ? 'positive' : 'negative'
                        }`}
                        style={{ fontSize: 14, fontWeight: 700 }}
                      >
                        {formatCompactNumber(rec.aggregate.avgNetProfitPerHour)}
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                        Custo: {formatCompactNumber(rec.aggregate.avgCostPerHour)}/h
                      </div>
                    </div>

                    <div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{recKills}/h</div>
                      <div className="mono" style={{ fontSize: 14, fontWeight: 700 }}>
                        {formatCompactNumber(rec.aggregate.avgKillsPerHour)}
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                        {Math.round(rec.aggregate.avgXpPerKill)} XP/kill
                      </div>
                    </div>
                  </div>

                  <div
                    style={{
                      fontSize: 12,
                      color: 'var(--text-secondary)',
                      paddingTop: 8,
                      borderTop: '1px solid var(--border-subtle)'
                    }}
                  >
                    {rec.rationale}
                  </div>

                  <div style={{ display: 'flex', gap: 8, marginTop: 'auto' }}>
                    <button
                      type="button"
                      className="btn btn-emerald btn-sm"
                      style={{ flex: 1 }}
                      onClick={() => {
                        startHuntTracker({
                          gameId: rec.aggregate.gameId,
                          accountId: recGame?.accounts[0]?.id ?? 'default',
                          huntName: rec.aggregate.huntName,
                          buildTag: rec.aggregate.topBuildTag
                        });
                      }}
                    >
                      <Play size={13} />
                      Iniciar Tracker
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => openGameInDeck(rec.aggregate.gameId)}
                    >
                      Abrir no Deck
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="empty-state" style={{ marginBottom: 16 }}>
            Nenhuma sessão encontrada para esse filtro. Clique em <strong>Registrar Sessão</strong> para começar a comparar hunts.
          </div>
        )}

        {/* Gráficos + Calculadora de Meta */}
        <div className="grid-2" style={{ marginBottom: 16 }}>
          <section className="card">
            <div className="card-header">
              <h2 className="card-title">
                <TrendingUp size={16} color="#22d3ee" />
                Comparativo XP/h vs Lucro Líquido/h por Hunt
              </h2>
            </div>
            <HuntComparisonChart recommendations={recommendations} currencyLabel={currencyLabel} />
          </section>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <section className="card">
              <div className="card-header">
                <h2 className="card-title">
                  <Target size={16} color="#8b5cf6" />
                  Simulador de Tempo até Meta
                </h2>
                <div className="segmented">
                  <button
                    type="button"
                    className={goalMetric === 'xp' ? 'active' : ''}
                    onClick={() => setGoalMetric('xp')}
                  >
                    Meta de XP
                  </button>
                  <button
                    type="button"
                    className={goalMetric === 'profit' ? 'active' : ''}
                    onClick={() => setGoalMetric('profit')}
                  >
                    Meta de {currencyLabel}
                  </button>
                </div>
              </div>

              <div className="form-grid-2" style={{ alignItems: 'end', marginBottom: 12 }}>
                <div className="field-group">
                  <label className="field-label" htmlFor="goal-amount-input">
                    Quanto falta para sua meta ({goalMetric === 'xp' ? 'XP' : currencyLabel})
                  </label>
                  <input
                    id="goal-amount-input"
                    type="number"
                    min={1000}
                    step={50000}
                    className="input mono"
                    value={goalAmount}
                    onChange={(e) => setGoalAmount(Math.max(0, Number(e.target.value)))}
                  />
                </div>

                <div className="card" style={{ padding: '10px 12px', background: '#0a101d' }}>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    Na melhor hunt ({topRec?.aggregate.huntName ?? '—'})
                  </div>
                  <div className="mono" style={{ fontSize: 18, fontWeight: 700, color: 'var(--accent-emerald)' }}>
                    {topGoalHours !== null ? `${topGoalHours.toFixed(1)} horas` : 'Inviável'}
                  </div>
                  {topGoalHours !== null && secondGoalHours !== null && secondGoalHours > topGoalHours && (
                    <div style={{ fontSize: 11.5, color: 'var(--accent-cyan)' }}>
                      Economiza {(secondGoalHours - topGoalHours).toFixed(1)}h vs #{2}{' '}
                      {secondRec?.aggregate.huntName}
                    </div>
                  )}
                </div>
              </div>
            </section>

            <section className="card">
              <div className="card-header">
                <h2 className="card-title">Evolução de XP/h nas Últimas Sessões</h2>
              </div>
              <SessionTrendChart sessions={filteredSessions} />
            </section>
          </div>
        </div>

        {/* Tabela de Sessões */}
        <section className="card">
          <div className="card-header">
            <h2 className="card-title">Histórico Detalhado de Sessões ({filteredSessions.length})</h2>
          </div>

          {filteredSessions.length > 0 ? (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Jogo / Conta</th>
                    <th>Hunt & Build</th>
                    <th>Duração</th>
                    <th>XP/h</th>
                    <th>Bruto/h</th>
                    <th>Custo/h</th>
                    <th>Lucro Líq./h</th>
                    <th>{killUnitLabel}/h</th>
                    <th>Drops / Obs</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {filteredSessions.map((session) => {
                    const m = computeSessionMetrics(session);
                    const g = state.games.find((item) => item.id === session.gameId);
                    const acc = g?.accounts.find((a) => a.id === session.accountId);
                    return (
                      <tr key={session.id}>
                        <td>
                          <div style={{ fontWeight: 600 }}>{g?.name ?? session.gameId}</div>
                          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                            {acc?.name ?? session.accountId}
                          </div>
                        </td>
                        <td>
                          <div style={{ fontWeight: 600 }}>{session.huntName}</div>
                          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                            {session.buildTag}
                          </div>
                        </td>
                        <td className="mono">{formatDuration(session.durationSec)}</td>
                        <td className="mono" style={{ color: 'var(--accent-cyan)', fontWeight: 600 }}>
                          {formatCompactNumber(m.xpPerHour)}
                        </td>
                        <td className="mono">{formatCompactNumber(m.grossCurrencyPerHour)}</td>
                        <td className="mono" style={{ color: 'var(--text-secondary)' }}>
                          {formatCompactNumber(m.costPerHour)}
                        </td>
                        <td
                          className={`mono ${m.netProfitPerHour >= 0 ? 'positive' : 'negative'}`}
                          style={{ fontWeight: 700 }}
                        >
                          {formatCompactNumber(m.netProfitPerHour)}
                        </td>
                        <td className="mono">{formatCompactNumber(m.killsPerHour)}</td>
                        <td style={{ maxWidth: 220, fontSize: 11.5, color: 'var(--text-secondary)' }}>
                          {session.rareDropsNote || session.notes || '—'}
                        </td>
                        <td>
                          <button
                            type="button"
                            className="btn btn-ghost btn-icon"
                            onClick={() => deleteHuntSession(session.id)}
                            title="Excluir sessão"
                          >
                            <Trash2 size={14} />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="empty-state">Nenhuma sessão registrada ainda.</div>
          )}
        </section>
      </div>

      {/* Modal de Registro de Sessão */}
      {showModal && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Registrar sessão de hunt">
          <div className="modal-panel">
            <div className="card-header">
              <h2 className="card-title">Registrar Sessão de Hunt</h2>
              <button type="button" className="btn btn-sm" onClick={() => setShowModal(false)}>
                Fechar
              </button>
            </div>

            <form onSubmit={handleSaveSession} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="form-grid-2">
                <div className="field-group">
                  <label className="field-label" htmlFor="sess-game">
                    Jogo
                  </label>
                  <select
                    id="sess-game"
                    className="select"
                    value={formGameId}
                    onChange={(e) => {
                      const next = state.games.find((g) => g.id === e.target.value);
                      setFormGameId(e.target.value);
                      if (next) {
                        setFormAccountId(next.accounts[0]?.id ?? 'default');
                        setFormHuntName(next.knownHunts[0] ?? 'Hunt Principal');
                      }
                    }}
                  >
                    {state.games.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field-group">
                  <label className="field-label" htmlFor="sess-account">
                    Conta / Perfil
                  </label>
                  <select
                    id="sess-account"
                    className="select"
                    value={formAccountId}
                    onChange={(e) => setFormAccountId(e.target.value)}
                  >
                    {(formGame?.accounts ?? []).map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name} ({acc.tag})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="form-grid-3">
                <div className="field-group">
                  <label className="field-label" htmlFor="sess-hunt">
                    Hunt / Rota / Dungeon
                  </label>
                  <input
                    id="sess-hunt"
                    className="input"
                    list="known-hunts-datalist"
                    required
                    value={formHuntName}
                    onChange={(e) => setFormHuntName(e.target.value)}
                    placeholder="Ex.: Cerulean Cave B1F"
                  />
                  <datalist id="known-hunts-datalist">
                    {(formGame?.knownHunts ?? []).map((hunt) => (
                      <option key={hunt} value={hunt} />
                    ))}
                  </datalist>
                </div>

                <div className="field-group">
                  <label className="field-label" htmlFor="sess-build">
                    Build / Equipe
                  </label>
                  <input
                    id="sess-build"
                    className="input"
                    value={formBuildTag}
                    onChange={(e) => setFormBuildTag(e.target.value)}
                    placeholder="Ex.: Gengar Sweep"
                  />
                </div>

                <div className="field-group">
                  <label className="field-label" htmlFor="sess-duration">
                    Duração (minutos)
                  </label>
                  <input
                    id="sess-duration"
                    type="number"
                    min={1}
                    required
                    className="input mono"
                    value={formDurationMin}
                    onChange={(e) => setFormDurationMin(Math.max(1, Number(e.target.value)))}
                  />
                </div>
              </div>

              {/* Parser rápido do adaptador */}
              <div className="card" style={{ background: '#0a101d', padding: 12 }}>
                <div className="field-label" style={{ marginBottom: 6 }}>
                  Importação rápida via {formAdapter.name} (cole log ou JSON)
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    className="input mono"
                    value={rawLogSnippet}
                    onChange={(e) => setRawLogSnippet(e.target.value)}
                    placeholder={formAdapter.snapshotPlaceholder}
                  />
                  <button type="button" className="btn btn-sm" onClick={handleApplyAdapterSnippet}>
                    Extrair
                  </button>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span className="field-label">Modo de lançamento das métricas</span>
                <div className="segmented">
                  <button
                    type="button"
                    className={entryMode === 'direct' ? 'active' : ''}
                    onClick={() => setEntryMode('direct')}
                  >
                    Totais ganhos
                  </button>
                  <button
                    type="button"
                    className={entryMode === 'snapshot' ? 'active' : ''}
                    onClick={() => setEntryMode('snapshot')}
                  >
                    Snapshot Inicial → Final
                  </button>
                </div>
              </div>

              {entryMode === 'direct' ? (
                <div className="form-grid-3">
                  <div className="field-group">
                    <label className="field-label" htmlFor="sess-xp">
                      XP Ganho
                    </label>
                    <input
                      id="sess-xp"
                      type="number"
                      min={0}
                      className="input mono"
                      value={formXp}
                      onChange={(e) => setFormXp(Number(e.target.value))}
                    />
                  </div>

                  <div className="field-group">
                    <label className="field-label" htmlFor="sess-cur">
                      {formGame?.currencyLabel ?? 'Moeda'} Ganho
                    </label>
                    <input
                      id="sess-cur"
                      type="number"
                      min={0}
                      className="input mono"
                      value={formCurrency}
                      onChange={(e) => setFormCurrency(Number(e.target.value))}
                    />
                  </div>

                  <div className="field-group">
                    <label className="field-label" htmlFor="sess-kills">
                      {formGame?.killUnitLabel ?? 'Abates'}
                    </label>
                    <input
                      id="sess-kills"
                      type="number"
                      min={0}
                      className="input mono"
                      value={formKills}
                      onChange={(e) => setFormKills(Number(e.target.value))}
                    />
                  </div>
                </div>
              ) : (
                <div className="form-grid-2">
                  <div className="field-group">
                    <label className="field-label">XP Inicial → Final</label>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <input
                        type="number"
                        className="input mono"
                        placeholder="Inicial"
                        value={snapStartXp}
                        onChange={(e) => setSnapStartXp(Number(e.target.value))}
                      />
                      <input
                        type="number"
                        className="input mono"
                        placeholder="Final"
                        value={snapEndXp}
                        onChange={(e) => setSnapEndXp(Number(e.target.value))}
                      />
                    </div>
                  </div>
                  <div className="field-group">
                    <label className="field-label">
                      {formGame?.currencyLabel ?? 'Moeda'} Inicial → Final
                    </label>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <input
                        type="number"
                        className="input mono"
                        placeholder="Inicial"
                        value={snapStartCur}
                        onChange={(e) => setSnapStartCur(Number(e.target.value))}
                      />
                      <input
                        type="number"
                        className="input mono"
                        placeholder="Final"
                        value={snapEndCur}
                        onChange={(e) => setSnapEndCur(Number(e.target.value))}
                      />
                    </div>
                  </div>
                  <div className="field-group">
                    <label className="field-label">
                      {formGame?.killUnitLabel ?? 'Abates'} Inicial → Final
                    </label>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <input
                        type="number"
                        className="input mono"
                        placeholder="Inicial"
                        value={snapStartKills}
                        onChange={(e) => setSnapStartKills(Number(e.target.value))}
                      />
                      <input
                        type="number"
                        className="input mono"
                        placeholder="Final"
                        value={snapEndKills}
                        onChange={(e) => setSnapEndKills(Number(e.target.value))}
                      />
                    </div>
                  </div>
                </div>
              )}

              <div className="form-grid-3">
                <div className="field-group">
                  <label className="field-label" htmlFor="sess-cost">
                    Custo de Suprimentos
                  </label>
                  <input
                    id="sess-cost"
                    type="number"
                    min={0}
                    className="input mono"
                    value={formCost}
                    onChange={(e) => setFormCost(Number(e.target.value))}
                  />
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="sess-drops-val">
                    Valor Estimado de Drops
                  </label>
                  <input
                    id="sess-drops-val"
                    type="number"
                    min={0}
                    className="input mono"
                    value={formDropValue}
                    onChange={(e) => setFormDropValue(Number(e.target.value))}
                  />
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="sess-rare-count">
                    Qtd. Drops Raros / Shinies
                  </label>
                  <input
                    id="sess-rare-count"
                    type="number"
                    min={0}
                    className="input mono"
                    value={formRareCount}
                    onChange={(e) => setFormRareCount(Number(e.target.value))}
                  />
                </div>
              </div>

              <div className="form-grid-2">
                <div className="field-group">
                  <label className="field-label" htmlFor="sess-rare-note">
                    Drops Raros Obtidos
                  </label>
                  <input
                    id="sess-rare-note"
                    className="input"
                    value={formRareNote}
                    onChange={(e) => setFormRareNote(e.target.value)}
                    placeholder="Ex.: 1x Shiny, 2x Pedra"
                  />
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="sess-notes">
                    Observações da Hunt
                  </label>
                  <input
                    id="sess-notes"
                    className="input"
                    value={formNotes}
                    onChange={(e) => setFormNotes(e.target.value)}
                    placeholder="Ex.: Sem morrer, bom para deixar AFK"
                  />
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
                <button type="button" className="btn" onClick={() => setShowModal(false)}>
                  Cancelar
                </button>
                <button type="submit" className="btn btn-emerald">
                  Salvar Sessão no Relatório
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
