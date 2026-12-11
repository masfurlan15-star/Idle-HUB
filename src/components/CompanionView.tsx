import React, { useRef, useState } from 'react';
import {
  BookOpen,
  Download,
  ExternalLink,
  Plus,
  RotateCcw,
  Smartphone,
  Trash2,
  Upload
} from 'lucide-react';
import { useHub } from '../context/HubContext';
import { formatClock, formatCompactNumber, recommendHunts } from '../analytics/huntAnalytics';
import { validateGameUrl } from '../adapters/registry';
import type { GameResourceLink } from '../types/hub';

const KIND_LABELS: Record<GameResourceLink['kind'], string> = {
  wiki: 'Wiki',
  calculator: 'Calculadora',
  stream: 'Live / Stream',
  guide: 'Guia'
};

export const CompanionView: React.FC = () => {
  const {
    state,
    notify,
    addResourceLink,
    deleteResourceLink,
    exportBackupJson,
    importBackupJson,
    resetToDemoData,
    clearSessionsOnly
  } = useHub();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [resGameId, setResGameId] = useState(state.games[0]?.id ?? '');
  const [resTitle, setResTitle] = useState('');
  const [resUrl, setResUrl] = useState('');
  const [resKind, setResKind] = useState<GameResourceLink['kind']>('wiki');
  const [resNotes, setResNotes] = useState('');

  const handleAddResource = (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateGameUrl(resUrl);
    if (!check.valid) {
      notify(check.error ?? 'URL inválida.', 'warn');
      return;
    }
    addResourceLink({
      gameId: resGameId,
      title: resTitle.trim() || 'Recurso',
      url: check.normalizedUrl,
      kind: resKind,
      notes: resNotes.trim()
    });
    setResTitle('');
    setResUrl('');
    setResNotes('');
  };

  const handleDownloadBackup = () => {
    const json = exportBackupJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `idle-hub-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify('Backup JSON completo exportado.', 'success');
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const res = importBackupJson(text);
    if (!res.ok) {
      notify(res.error ?? 'Erro ao importar backup.', 'warn');
    }
    e.target.value = '';
  };

  const nextAlerts = [...state.alerts]
    .filter((a) => a.running)
    .sort((a, b) => a.remainingSec - b.remainingSec);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <header className="topbar">
        <div className="topbar-title-group">
          <h1>Companion PWA, Guias & Backup</h1>
          <p>
            Resumo compacto para acompanhar do celular, biblioteca de wikis/lives e backup local do Hub
          </p>
        </div>

        <div className="topbar-actions">
          <button type="button" className="btn" onClick={handleDownloadBackup}>
            <Download size={14} />
            Exportar Backup JSON
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload size={14} />
            Importar Backup
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json"
            style={{ display: 'none' }}
            onChange={(e) => void handleImportFile(e)}
          />
        </div>
      </header>

      <div className="content-scroll">
        <div className="grid-2" style={{ marginBottom: 16 }}>
          {/* Resumo Companion */}
          <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="card-header" style={{ marginBottom: 0 }}>
              <h2 className="card-title">
                <Smartphone size={16} color="#22d3ee" />
                Painel Companion (Resumo Rápido)
              </h2>
              <span className="badge-pill cyan">PWA Pronto</span>
            </div>

            <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
              Abra <span className="mono">/?view=companion</span> no navegador ou instale como PWA
              para acompanhar suas melhores hunts e próximos alertas em tela compacta.
            </div>

            <div>
              <div className="field-label" style={{ marginBottom: 6 }}>
                Top Hunt Atual por Jogo (Objetivo Equilibrado)
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {state.games.map((game) => {
                  const best = recommendHunts(state.sessions, 'balanced', game.id)[0];
                  return (
                    <div
                      key={game.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        padding: '9px 11px',
                        borderRadius: 9,
                        background: '#0a101d',
                        border: '1px solid var(--border-subtle)'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span className="accent-dot" style={{ background: game.accentColor }} />
                        <div>
                          <div style={{ fontSize: 13, fontWeight: 600 }}>{game.name}</div>
                          <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                            {best ? best.aggregate.huntName : 'Sem medições ainda'}
                          </div>
                        </div>
                      </div>

                      {best ? (
                        <div style={{ textAlign: 'right' }}>
                          <div className="mono" style={{ fontSize: 12.5, color: 'var(--accent-cyan)' }}>
                            {formatCompactNumber(best.aggregate.avgXpPerHour)} XP/h
                          </div>
                          <div className="mono positive" style={{ fontSize: 11.5 }}>
                            {formatCompactNumber(best.aggregate.avgNetProfitPerHour)}{' '}
                            {game.currencyLabel}/h
                          </div>
                        </div>
                      ) : (
                        <span className="badge-pill">—</span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="field-label" style={{ marginBottom: 6 }}>
                Próximos Alertas Ativos ({nextAlerts.length})
              </div>
              {nextAlerts.length > 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {nextAlerts.slice(0, 4).map((alert) => (
                    <div
                      key={alert.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        padding: '8px 10px',
                        borderRadius: 8,
                        background: '#0a101d',
                        fontSize: 12.5
                      }}
                    >
                      <span>{alert.title}</span>
                      <span className="mono" style={{ color: 'var(--accent-amber)', fontWeight: 600 }}>
                        {formatClock(alert.remainingSec)}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  Nenhum timer rodando no momento.
                </div>
              )}
            </div>
          </section>

          {/* Guias, Wikis, Calculadoras & Streams */}
          <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="card-header" style={{ marginBottom: 0 }}>
              <h2 className="card-title">
                <BookOpen size={16} color="#8b5cf6" />
                Wikis, Calculadoras & Lives ({state.resources.length})
              </h2>
            </div>

            <form
              onSubmit={handleAddResource}
              className="card"
              style={{ background: '#0a101d', padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}
            >
              <div className="form-grid-2">
                <select
                  className="select"
                  aria-label="Jogo do recurso"
                  value={resGameId}
                  onChange={(e) => setResGameId(e.target.value)}
                >
                  {state.games.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
                <select
                  className="select"
                  aria-label="Tipo de recurso"
                  value={resKind}
                  onChange={(e) => setResKind(e.target.value as GameResourceLink['kind'])}
                >
                  {Object.entries(KIND_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-grid-2">
                <input
                  className="input"
                  placeholder="Título (ex.: Combat Sim / Live)"
                  value={resTitle}
                  onChange={(e) => setResTitle(e.target.value)}
                  required
                />
                <input
                  className="input"
                  placeholder="https://..."
                  value={resUrl}
                  onChange={(e) => setResUrl(e.target.value)}
                  required
                />
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  className="input"
                  placeholder="Nota breve (opcional)"
                  value={resNotes}
                  onChange={(e) => setResNotes(e.target.value)}
                />
                <button type="submit" className="btn btn-primary btn-sm">
                  <Plus size={14} />
                  Salvar
                </button>
              </div>
            </form>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {state.resources.map((res) => {
                const game = state.games.find((g) => g.id === res.gameId);
                return (
                  <div
                    key={res.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      padding: '9px 11px',
                      borderRadius: 9,
                      background: '#0a101d',
                      border: '1px solid var(--border-subtle)'
                    }}
                  >
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <strong style={{ fontSize: 13 }}>{res.title}</strong>
                        <span className="badge-pill violet">{KIND_LABELS[res.kind]}</span>
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        {game?.name ?? res.gameId}
                        {res.notes ? ` · ${res.notes}` : ''}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 4 }}>
                      <a
                        href={res.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn btn-sm"
                      >
                        <ExternalLink size={12} />
                        Abrir
                      </a>
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon"
                        onClick={() => deleteResourceLink(res.id)}
                        title="Remover link"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        {/* Gerenciamento de Dados */}
        <section className="card">
          <div className="card-header">
            <h2 className="card-title">Gerenciamento de Dados Locais</h2>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
            <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
              Todos os seus jogos, contas e sessões ficam salvos localmente. Você pode zerar as
              sessões de demonstração quando quiser começar a gravar apenas suas medições reais.
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-sm" onClick={clearSessionsOnly}>
                Zerar Apenas Sessões
              </button>
              <button type="button" className="btn btn-sm" onClick={resetToDemoData}>
                <RotateCcw size={13} />
                Restaurar Dados de Exemplo
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
