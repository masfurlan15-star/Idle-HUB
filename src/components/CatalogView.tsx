import React, { useState } from 'react';
import {
  Cpu,
  ExternalLink,
  LayoutGrid,
  Plus,
  Star,
  Trash2,
  UserPlus,
  Users
} from 'lucide-react';
import { useHub } from '../context/HubContext';
import {
  BUILT_IN_ADAPTERS,
  buildGameDefinition,
  getAdapterById
} from '../adapters/registry';
import { launchGameWindow } from '../services/desktopBridge';
import type { GameCategory } from '../types/hub';

const CATEGORIES: GameCategory[] = [
  'Monster Taming',
  'Idle RPG',
  'Skilling / MMO',
  'Incremental',
  'Outro'
];

export const CatalogView: React.FC = () => {
  const {
    state,
    notify,
    addGame,
    updateGameStatus,
    toggleFavoriteGame,
    removeGame,
    addAccountToGame,
    removeAccountFromGame,
    openGameInDeck
  } = useHub();

  const [statusFilter, setStatusFilter] = useState<'all' | 'playing' | 'testing' | 'paused'>('all');
  const [showAddForm, setShowAddForm] = useState<boolean>(false);
  const [accountDrafts, setAccountDrafts] = useState<Record<string, { name: string; tag: string }>>({});

  // Novo jogo
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [category, setCategory] = useState<GameCategory>('Idle RPG');
  const [adapterId, setAdapterId] = useState('generic');
  const [accentColor, setAccentColor] = useState('#22d3ee');
  const [currencyLabel, setCurrencyLabel] = useState('Gold');
  const [killUnitLabel, setKillUnitLabel] = useState('Kills');
  const [status, setStatus] = useState<'playing' | 'testing' | 'paused'>('testing');
  const [accountName, setAccountName] = useState('Conta Principal');
  const [knownHuntsText, setKnownHuntsText] = useState('');
  const [notes, setNotes] = useState('');

  const visibleGames = state.games.filter(
    (g) => statusFilter === 'all' || g.status === statusFilter
  );

  const handleCreateGame = (e: React.FormEvent) => {
    e.preventDefault();
    const res = buildGameDefinition({
      name,
      url,
      category,
      adapterId,
      accentColor,
      currencyLabel,
      killUnitLabel,
      status,
      accountName,
      knownHuntsText,
      notes
    });

    if (res.error || !res.game) {
      notify(res.error ?? 'Verifique os campos do jogo.', 'warn');
      return;
    }

    addGame(res.game);
    setName('');
    setUrl('');
    setKnownHuntsText('');
    setNotes('');
    setShowAddForm(false);
  };

  const handleAddAccount = (gameId: string) => {
    const draft = accountDrafts[gameId];
    if (!draft?.name.trim()) {
      notify('Digite o nome da nova conta/perfil.', 'warn');
      return;
    }
    addAccountToGame(gameId, {
      name: draft.name.trim(),
      tag: draft.tag.trim() || 'Alt'
    });
    setAccountDrafts((prev) => ({ ...prev, [gameId]: { name: '', tag: '' } }));
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <header className="topbar">
        <div className="topbar-title-group">
          <h1>Catálogo de Jogos, Contas & Adaptadores</h1>
          <p>
            Adicione qualquer jogo idle que estiver jogando ou testando e gerencie perfis isolados
          </p>
        </div>

        <div className="topbar-actions">
          <div className="segmented" role="group" aria-label="Filtrar jogos por status">
            {[
              { id: 'all', label: 'Todos' },
              { id: 'playing', label: 'Jogando' },
              { id: 'testing', label: 'Testando' },
              { id: 'paused', label: 'Pausados' }
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                className={statusFilter === item.id ? 'active' : ''}
                onClick={() => setStatusFilter(item.id as typeof statusFilter)}
              >
                {item.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setShowAddForm((prev) => !prev)}
          >
            <Plus size={15} />
            Adicionar Jogo Idle
          </button>
        </div>
      </header>

      <div className="content-scroll">
        {showAddForm && (
          <section className="card" style={{ marginBottom: 18, borderColor: 'rgba(34, 211, 238, 0.4)' }}>
            <div className="card-header">
              <h2 className="card-title">Cadastrar Novo Jogo Idle</h2>
              <button type="button" className="btn btn-sm" onClick={() => setShowAddForm(false)}>
                Cancelar
              </button>
            </div>

            <form onSubmit={handleCreateGame} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="form-grid-3">
                <div className="field-group">
                  <label className="field-label" htmlFor="new-game-name">
                    Nome do Jogo
                  </label>
                  <input
                    id="new-game-name"
                    className="input"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ex.: FarmRPG, Idlescape, NGU Idle"
                  />
                </div>

                <div className="field-group">
                  <label className="field-label" htmlFor="new-game-url">
                    URL do Jogo
                  </label>
                  <input
                    id="new-game-url"
                    className="input"
                    required
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    placeholder="https://..."
                  />
                </div>

                <div className="field-group">
                  <label className="field-label" htmlFor="new-game-adapter">
                    Adaptador (SDK)
                  </label>
                  <select
                    id="new-game-adapter"
                    className="select"
                    value={adapterId}
                    onChange={(e) => setAdapterId(e.target.value)}
                  >
                    {BUILT_IN_ADAPTERS.map((ad) => (
                      <option key={ad.id} value={ad.id}>
                        {ad.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="form-grid-3">
                <div className="field-group">
                  <label className="field-label" htmlFor="new-game-cat">
                    Categoria
                  </label>
                  <select
                    id="new-game-cat"
                    className="select"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as GameCategory)}
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field-group">
                  <label className="field-label" htmlFor="new-game-currency">
                    Moeda Principal
                  </label>
                  <input
                    id="new-game-currency"
                    className="input"
                    value={currencyLabel}
                    onChange={(e) => setCurrencyLabel(e.target.value)}
                    placeholder="Gold, GP, Coins, Poké$"
                  />
                </div>

                <div className="field-group">
                  <label className="field-label" htmlFor="new-game-kills">
                    Unidade de Ação/Abate
                  </label>
                  <input
                    id="new-game-kills"
                    className="input"
                    value={killUnitLabel}
                    onChange={(e) => setKillUnitLabel(e.target.value)}
                    placeholder="Kills, Batalhas, Ciclos"
                  />
                </div>
              </div>

              <div className="form-grid-3">
                <div className="field-group">
                  <label className="field-label" htmlFor="new-game-acc">
                    Nome da 1ª Conta
                  </label>
                  <input
                    id="new-game-acc"
                    className="input"
                    value={accountName}
                    onChange={(e) => setAccountName(e.target.value)}
                  />
                </div>

                <div className="field-group">
                  <label className="field-label" htmlFor="new-game-status">
                    Status Inicial
                  </label>
                  <select
                    id="new-game-status"
                    className="select"
                    value={status}
                    onChange={(e) => setStatus(e.target.value as 'playing' | 'testing' | 'paused')}
                  >
                    <option value="playing">Jogando</option>
                    <option value="testing">Testando</option>
                    <option value="paused">Pausado</option>
                  </select>
                </div>

                <div className="field-group">
                  <label className="field-label" htmlFor="new-game-color">
                    Cor de Destaque
                  </label>
                  <input
                    id="new-game-color"
                    type="color"
                    className="input"
                    style={{ height: 37, padding: 4 }}
                    value={accentColor}
                    onChange={(e) => setAccentColor(e.target.value)}
                  />
                </div>
              </div>

              <div className="form-grid-2">
                <div className="field-group">
                  <label className="field-label" htmlFor="new-game-hunts">
                    Hunts / Rotas conhecidas (separadas por vírgula)
                  </label>
                  <input
                    id="new-game-hunts"
                    className="input"
                    value={knownHuntsText}
                    onChange={(e) => setKnownHuntsText(e.target.value)}
                    placeholder="Ex.: Caverna Sul, Boss Diário, Floresta Sombria"
                  />
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="new-game-notes">
                    Notas de estratégia
                  </label>
                  <input
                    id="new-game-notes"
                    className="input"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="O que você está testando nesse jogo?"
                  />
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button type="submit" className="btn btn-emerald">
                  Salvar Jogo no Catálogo
                </button>
              </div>
            </form>
          </section>
        )}

        {/* Cards dos jogos */}
        <div className="grid-2" style={{ marginBottom: 22 }}>
          {visibleGames.map((game) => {
            const adapter = getAdapterById(game.adapterId);
            const sessionsCount = state.sessions.filter((s) => s.gameId === game.id).length;
            const draft = accountDrafts[game.id] ?? { name: '', tag: '' };

            return (
              <article key={game.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span
                      className="accent-dot"
                      style={{ width: 12, height: 12, background: game.accentColor }}
                    />
                    <div>
                      <div style={{ fontSize: 16, fontWeight: 700 }}>{game.name}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                        {game.category} · {adapter.name} · {sessionsCount} sessão(ões)
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <select
                      className="select"
                      aria-label={`Status de ${game.name}`}
                      style={{ width: 'auto', padding: '4px 8px', fontSize: 12 }}
                      value={game.status}
                      onChange={(e) =>
                        updateGameStatus(game.id, e.target.value as typeof game.status)
                      }
                    >
                      <option value="playing">Jogando</option>
                      <option value="testing">Testando</option>
                      <option value="paused">Pausado</option>
                    </select>

                    <button
                      type="button"
                      className="btn btn-ghost btn-icon"
                      onClick={() => toggleFavoriteGame(game.id)}
                      title="Favoritar"
                    >
                      <Star
                        size={15}
                        color={game.favorite ? '#f59e0b' : '#64748b'}
                        fill={game.favorite ? '#f59e0b' : 'none'}
                      />
                    </button>

                    {state.games.length > 1 && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon"
                        onClick={() => removeGame(game.id)}
                        title="Remover jogo"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </div>

                <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                  {game.notes || 'Sem anotações ainda.'}
                </div>

                {/* Contas Isoladas */}
                <div className="card" style={{ background: '#0a101d', padding: 12 }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      marginBottom: 8
                    }}
                  >
                    <span style={{ fontSize: 12, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
                      <Users size={13} color="#22d3ee" />
                      Contas / Perfis Isolados ({game.accounts.length})
                    </span>
                    <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                      WebView2 perfil próprio no Desktop
                    </span>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 10 }}>
                    {game.accounts.map((acc) => (
                      <div
                        key={acc.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                          padding: '6px 9px',
                          borderRadius: 8,
                          background: 'rgba(255,255,255,0.03)'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span style={{ fontSize: 13, fontWeight: 500 }}>{acc.name}</span>
                          <span className="badge-pill">{acc.tag}</span>
                        </div>
                        <div style={{ display: 'flex', gap: 5 }}>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => openGameInDeck(game.id, acc.id)}
                          >
                            <LayoutGrid size={12} />
                            Deck
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() =>
                              void launchGameWindow({
                                gameId: game.id,
                                accountId: acc.id,
                                title: `${game.name} — ${acc.name}`,
                                url: game.url
                              })
                            }
                            title="Abrir janela isolada desta conta"
                          >
                            <ExternalLink size={12} />
                          </button>
                          {game.accounts.length > 1 && (
                            <button
                              type="button"
                              className="btn btn-ghost btn-icon"
                              style={{ width: 26, height: 26 }}
                              onClick={() => removeAccountFromGame(game.id, acc.id)}
                              title="Remover conta"
                            >
                              <Trash2 size={12} />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div style={{ display: 'flex', gap: 6 }}>
                    <input
                      className="input"
                      style={{ padding: '6px 9px', fontSize: 12 }}
                      placeholder="Nova conta (ex.: Alt Farm)"
                      value={draft.name}
                      onChange={(e) =>
                        setAccountDrafts((prev) => ({
                          ...prev,
                          [game.id]: { ...draft, name: e.target.value }
                        }))
                      }
                    />
                    <input
                      className="input"
                      style={{ width: 92, padding: '6px 9px', fontSize: 12 }}
                      placeholder="Tag"
                      value={draft.tag}
                      onChange={(e) =>
                        setAccountDrafts((prev) => ({
                          ...prev,
                          [game.id]: { ...draft, tag: e.target.value }
                        }))
                      }
                    />
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => handleAddAccount(game.id)}
                    >
                      <UserPlus size={13} />
                      Add
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>

        {/* SDK de Adaptadores */}
        <section className="card">
          <div className="card-header">
            <h2 className="card-title">
              <Cpu size={16} color="#8b5cf6" />
              SDK de Adaptadores Integrados ({BUILT_IN_ADAPTERS.length})
            </h2>
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Arquitetura extensível para qualquer jogo idle
            </span>
          </div>

          <div className="grid-3">
            {BUILT_IN_ADAPTERS.map((adapter) => (
              <div
                key={adapter.id}
                style={{
                  padding: 12,
                  borderRadius: 10,
                  background: '#0a101d',
                  border: '1px solid var(--border-subtle)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong style={{ fontSize: 13.5 }}>{adapter.name}</strong>
                  <span className="badge-pill violet">{adapter.id}</span>
                </div>
                <p style={{ margin: 0, fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                  {adapter.description}
                </p>
                <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginTop: 4 }}>
                  <span className="badge-pill emerald">Perfil Isolado</span>
                  <span className="badge-pill cyan">Parser Telemetria</span>
                  {adapter.capabilities.supportsIframeEmbed && (
                    <span className="badge-pill">Embed Direto</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};
