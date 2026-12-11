import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type {
  ActiveHuntTracker,
  DailyRoutineItem,
  DeckLayoutMode,
  DeckSlot,
  GameAccount,
  GameAlertTimer,
  GameDefinition,
  GameResourceLink,
  HubState,
  HuntSession,
  NavView,
  SlotIsolationMode,
  SlotPowerMode
} from '../types/hub';
import { createSeedState, loadHubState, parseImportedBackup, saveHubState } from '../storage/hubStorage';
import {
  disconnectEmbeddedSlot,
  getDesktopRuntimeStatus,
  normalizeSlotUrl,
  type DesktopRuntimeStatus
} from '../services/desktopBridge';
import { playAlertChime } from '../services/sound';

interface ToastNotice {
  id: string;
  message: string;
  tone: 'info' | 'success' | 'warn';
}

interface HubContextValue {
  state: HubState;
  desktopStatus: DesktopRuntimeStatus;
  toasts: ToastNotice[];
  liveTrackerElapsedSec: number;
  dismissToast: (id: string) => void;
  notify: (message: string, tone?: ToastNotice['tone']) => void;
  setActiveView: (view: NavView) => void;
  setDeckLayout: (layout: DeckLayoutMode) => void;
  setAutoEcoBackground: (enabled: boolean) => void;
  setFocusedSlotId: (slotId: string | null) => void;
  toggleGlobalSound: () => void;
  // Deck
  updateDeckSlot: (slotId: string, patch: Partial<DeckSlot>) => void;
  addDeckSlot: (gameId?: string, accountId?: string) => void;
  removeDeckSlot: (slotId: string) => void;
  reloadDeckSlot: (slotId: string) => void;
  openGameInDeck: (gameId: string, accountId?: string) => void;
  setAllSlotsPowerMode: (powerMode: SlotPowerMode) => void;
  quickConnectCustomGame: (params: {
    name: string;
    url: string;
    accountName: string;
    isolationMode: SlotIsolationMode;
    powerMode: SlotPowerMode;
  }) => { ok: boolean; slotId?: string; error?: string };
  // Games & Accounts
  addGame: (game: GameDefinition) => void;
  updateGameStatus: (gameId: string, status: GameDefinition['status']) => void;
  toggleFavoriteGame: (gameId: string) => void;
  removeGame: (gameId: string) => void;
  addAccountToGame: (gameId: string, account: Omit<GameAccount, 'id'>) => void;
  removeAccountFromGame: (gameId: string, accountId: string) => void;
  // Hunts & Tracker
  startHuntTracker: (params: {
    gameId: string;
    accountId: string;
    huntName: string;
    buildTag?: string;
    initialXp?: number;
    initialCurrency?: number;
    initialKills?: number;
  }) => void;
  toggleHuntTrackerPause: () => void;
  cancelHuntTracker: () => void;
  addHuntSession: (session: Omit<HuntSession, 'id'>, options?: { clearActiveTracker?: boolean }) => void;
  deleteHuntSession: (sessionId: string) => void;
  // Alerts & Routines
  addAlertTimer: (alert: Omit<GameAlertTimer, 'id' | 'remainingSec' | 'triggeredCount'>) => void;
  toggleAlertTimer: (alertId: string) => void;
  resetAlertTimer: (alertId: string) => void;
  deleteAlertTimer: (alertId: string) => void;
  addRoutineItem: (item: Omit<DailyRoutineItem, 'id' | 'completed'>) => void;
  toggleRoutineItem: (id: string) => void;
  resetAllRoutines: () => void;
  deleteRoutineItem: (id: string) => void;
  // Resources & Backup
  addResourceLink: (resource: Omit<GameResourceLink, 'id'>) => void;
  deleteResourceLink: (id: string) => void;
  exportBackupJson: () => string;
  importBackupJson: (rawJson: string) => { ok: boolean; error?: string };
  resetToDemoData: () => void;
  clearSessionsOnly: () => void;
}

const HubContext = createContext<HubContextValue | null>(null);

function resolveInitialView(): NavView | null {
  if (typeof window === 'undefined') return null;
  const view = new URLSearchParams(window.location.search).get('view');
  if (view === 'deck' || view === 'reports' || view === 'catalog' || view === 'alerts' || view === 'companion') {
    return view;
  }
  return null;
}

const DECK_MAX_VISIBLE: Record<DeckLayoutMode, number> = {
  '1x1': 1,
  '2x1': 2,
  '2x2': 4,
  '3col': 6,
  focus: 1,
  list: 0
};

export interface AlertTickResult {
  nextAlerts: GameAlertTimer[];
  triggeredTitles: string[];
  shouldBeep: boolean;
  changed: boolean;
}

export function tickAlertTimers(alerts: GameAlertTimer[], nowIso: string): AlertTickResult {
  const hasRunningAlert = alerts.some((a) => a.running);
  if (!hasRunningAlert) {
    return { nextAlerts: alerts, triggeredTitles: [], shouldBeep: false, changed: false };
  }

  const triggeredTitles: string[] = [];
  let shouldBeep = false;

  const nextAlerts = alerts.map((alert) => {
    if (!alert.running) return alert;
    if (alert.remainingSec <= 1) {
      triggeredTitles.push(alert.title);
      if (alert.soundEnabled) shouldBeep = true;
      return {
        ...alert,
        remainingSec: alert.intervalSec,
        triggeredCount: alert.triggeredCount + 1,
        lastTriggeredAt: nowIso
      };
    }
    return { ...alert, remainingSec: alert.remainingSec - 1 };
  });

  return { nextAlerts, triggeredTitles, shouldBeep, changed: true };
}

export function applyOpenGameInDeck(prev: HubState, gameId: string, accountId?: string): HubState {
  const game = prev.games.find((g) => g.id === gameId);
  if (!game) return prev;
  const resolvedAccountId = accountId ?? game.accounts[0]?.id ?? 'default';
  const existing = prev.deckSlots.find(
    (s) => s.gameId === gameId && s.accountId === resolvedAccountId
  );
  const nextLayout: DeckLayoutMode = prev.deckLayout === 'list' ? 'focus' : prev.deckLayout;
  const maxVisible = Math.max(1, DECK_MAX_VISIBLE[nextLayout] ?? 2);
  const otherSlots = existing
    ? prev.deckSlots.filter((s) => s.id !== existing.id)
    : prev.deckSlots;
  const pinnedOthersCount = otherSlots.filter((s) => s.pinned).length;
  const mustPinToBeVisible = pinnedOthersCount >= maxVisible;

  if (existing) {
    const targetSlot: DeckSlot = {
      ...existing,
      mode: 'embed',
      connected: true,
      pinned: mustPinToBeVisible ? true : existing.pinned
    };
    return {
      ...prev,
      activeView: 'deck',
      deckLayout: nextLayout,
      focusedSlotId: targetSlot.id,
      deckSlots: [targetSlot, ...otherSlots]
    };
  }

  const nextSlot: DeckSlot = {
    id: `slot-${Date.now().toString(36)}`,
    gameId,
    accountId: resolvedAccountId,
    mode: 'embed',
    muted: true,
    pinned: mustPinToBeVisible,
    reloadNonce: 0,
    currentUrl: game.url,
    powerMode: 'eco',
    zoom: 0.9,
    connected: true
  };
  return {
    ...prev,
    activeView: 'deck',
    deckLayout: nextLayout,
    focusedSlotId: nextSlot.id,
    deckSlots: [nextSlot, ...otherSlots]
  };
}

export function applyQuickConnectCustomGame(
  prev: HubState,
  params: {
    slotId: string;
    nowSuffix: string;
    cleanName: string;
    normalizedUrl: string;
    cleanAccount: string;
    isolationMode: SlotIsolationMode;
    powerMode: SlotPowerMode;
  }
): HubState {
  const existingGame = prev.games.find(
    (g) =>
      g.url.replace(/\/+$/, '').toLowerCase() ===
        params.normalizedUrl.replace(/\/+$/, '').toLowerCase() ||
      g.name.toLowerCase() === params.cleanName.toLowerCase()
  );

  let targetGameId: string;
  let targetAccountId: string;
  let nextGames = prev.games;

  if (existingGame) {
    targetGameId = existingGame.id;
    const existingAcc = existingGame.accounts.find(
      (a) => a.name.toLowerCase() === params.cleanAccount.toLowerCase()
    );
    if (existingAcc) {
      targetAccountId = existingAcc.id;
    } else {
      targetAccountId = `${existingGame.id}-acc-${params.nowSuffix}`;
      nextGames = prev.games.map((g) =>
        g.id === existingGame.id
          ? {
              ...g,
              accounts: [
                ...g.accounts,
                {
                  id: targetAccountId,
                  name: params.cleanAccount,
                  tag: g.accounts.length === 0 ? 'Main' : `Alt #${g.accounts.length}`
                }
              ]
            }
          : g
      );
    }
  } else {
    targetGameId = `custom-${params.nowSuffix}`;
    targetAccountId = `${targetGameId}-acc-main`;
    const palette = ['#22d3ee', '#10b981', '#8b5cf6', '#f59e0b', '#ec4899', '#38bdf8'];
    const accentColor = palette[prev.games.length % palette.length];
    const newGame: GameDefinition = {
      id: targetGameId,
      name: params.cleanName,
      url: params.normalizedUrl,
      category: 'Idle RPG',
      adapterId: 'generic',
      accentColor,
      currencyLabel: 'Gold',
      killUnitLabel: 'Abates',
      status: 'playing',
      favorite: true,
      notes: `Conectado diretamente pelo Deck (${params.normalizedUrl}).`,
      accounts: [{ id: targetAccountId, name: params.cleanAccount, tag: 'Main' }],
      knownHunts: ['Hunt Principal']
    };
    nextGames = [newGame, ...prev.games];
  }

  const nextLayout: DeckLayoutMode = prev.deckLayout === 'list' ? 'focus' : prev.deckLayout;
  const maxVisible = Math.max(1, DECK_MAX_VISIBLE[nextLayout] ?? 2);
  const pinnedOthersCount = prev.deckSlots.filter((s) => s.pinned).length;
  const mustPinToBeVisible = pinnedOthersCount >= maxVisible;

  const newSlot: DeckSlot = {
    id: params.slotId,
    gameId: targetGameId,
    accountId: targetAccountId,
    mode: 'embed',
    muted: params.powerMode !== 'normal',
    pinned: mustPinToBeVisible,
    reloadNonce: 0,
    currentUrl: params.normalizedUrl,
    powerMode: params.powerMode,
    zoom: 0.9,
    isolationMode: params.isolationMode,
    connected: true
  };

  return {
    ...prev,
    activeView: 'deck',
    deckLayout: nextLayout,
    focusedSlotId: params.slotId,
    games: nextGames,
    deckSlots: [newSlot, ...prev.deckSlots]
  };
}

export function applySetAllSlotsPowerMode(prev: HubState, powerMode: SlotPowerMode): HubState {
  return {
    ...prev,
    deckSlots: prev.deckSlots.map((slot) => ({
      ...slot,
      powerMode,
      muted: powerMode === 'normal' ? slot.muted : true
    }))
  };
}

export function applyRemoveGame(prev: HubState, gameId: string): HubState {
  const remainingGames = prev.games.filter((g) => g.id !== gameId);
  if (remainingGames.length === 0) return prev;
  const fallbackGame = remainingGames[0];
  return {
    ...prev,
    games: remainingGames,
    deckSlots: prev.deckSlots.map((slot) =>
      slot.gameId === gameId
        ? {
            ...slot,
            gameId: fallbackGame.id,
            accountId: fallbackGame.accounts[0]?.id ?? 'default',
            currentUrl: fallbackGame.url,
            connected: false,
            mode: 'monitor',
            isolationMode: undefined
          }
        : slot
    ),
    sessions: prev.sessions.filter((s) => s.gameId !== gameId),
    alerts: prev.alerts.filter((a) => a.gameId !== gameId),
    routines: prev.routines.filter((r) => r.gameId !== gameId),
    resources: prev.resources.filter((r) => r.gameId !== gameId),
    activeTracker: prev.activeTracker?.gameId === gameId ? null : prev.activeTracker
  };
}

export function applyRemoveAccountFromGame(
  prev: HubState,
  gameId: string,
  accountId: string
): HubState {
  const targetGame = prev.games.find((g) => g.id === gameId);
  if (!targetGame || targetGame.accounts.length <= 1) return prev;
  const nextAccounts = targetGame.accounts.filter((a) => a.id !== accountId);
  if (nextAccounts.length === targetGame.accounts.length) return prev;
  const fallbackAccountId = nextAccounts[0].id;

  return {
    ...prev,
    games: prev.games.map((g) => (g.id === gameId ? { ...g, accounts: nextAccounts } : g)),
    deckSlots: prev.deckSlots.map((slot) =>
      slot.gameId === gameId && slot.accountId === accountId
        ? {
            ...slot,
            accountId: fallbackAccountId,
            connected: false,
            mode: 'monitor',
            isolationMode: undefined
          }
        : slot
    )
  };
}
export function applyAddHuntSession(
  prev: HubState,
  created: HuntSession,
  clearActiveTracker = false
): HubState {
  const updatedGames = prev.games.map((g) => {
    if (g.id !== created.gameId) return g;
    const exists = g.knownHunts.some(
      (h) => h.toLowerCase() === created.huntName.trim().toLowerCase()
    );
    if (exists) return g;
    return { ...g, knownHunts: [created.huntName.trim(), ...g.knownHunts] };
  });
  return {
    ...prev,
    games: updatedGames,
    sessions: [created, ...prev.sessions],
    activeTracker: clearActiveTracker ? null : prev.activeTracker
  };
}

export const HubProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<HubState>(() => {
    const loaded = loadHubState();
    const urlView = resolveInitialView();
    return urlView ? { ...loaded, activeView: urlView } : loaded;
  });

  const [desktopStatus, setDesktopStatus] = useState<DesktopRuntimeStatus>({
    isTauri: false,
    runtime: 'web-browser-pwa',
    isolatedProfilesSupported: false,
    embeddedSlotsSupported: false,
    openGameWindows: [],
    connectedSlots: []
  });

  const [toasts, setToasts] = useState<ToastNotice[]>([]);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const notify = useCallback((message: string, tone: ToastNotice['tone'] = 'info') => {
    const id = `toast-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const stateRef = useRef<HubState>(state);

  useEffect(() => {
    stateRef.current = state;
    saveHubState(state);
  }, [state]);

  useEffect(() => {
    void getDesktopRuntimeStatus().then(setDesktopStatus);
  }, []);

  // Tick de 1 segundo para cronômetro ativo e timers de alerta
  useEffect(() => {
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
      const current = stateRef.current;
      const nowIso = new Date().toISOString();
      const preview = tickAlertTimers(current.alerts, nowIso);
      if (!preview.changed) return;

      setState((prev) => {
        const next = tickAlertTimers(prev.alerts, nowIso);
        return next.changed ? { ...prev, alerts: next.nextAlerts } : prev;
      });

      if (preview.triggeredTitles.length > 0) {
        if (preview.shouldBeep) playAlertChime(current.soundMuted);
        preview.triggeredTitles.forEach((title) => {
          notify(`Alerta disparado: ${title}`, 'warn');
        });
      }
    }, 1000);

    return () => window.clearInterval(interval);
  }, [notify]);

  const liveTrackerElapsedSec = useMemo(() => {
    const tracker = state.activeTracker;
    if (!tracker) return 0;
    if (!tracker.running) return tracker.accumulatedSec;
    const runningDelta = Math.max(0, Math.floor((nowMs - tracker.startedAtMs) / 1000));
    return tracker.accumulatedSec + runningDelta;
  }, [state.activeTracker, nowMs]);

  const setActiveView = useCallback((view: NavView) => {
    setState((prev) => ({ ...prev, activeView: view }));
  }, []);

  const setDeckLayout = useCallback((layout: DeckLayoutMode) => {
    setState((prev) => ({ ...prev, deckLayout: layout }));
  }, []);

  const setAutoEcoBackground = useCallback((enabled: boolean) => {
    setState((prev) => ({ ...prev, autoEcoBackground: enabled }));
  }, []);

  const setFocusedSlotId = useCallback((slotId: string | null) => {
    setState((prev) => ({ ...prev, focusedSlotId: slotId }));
  }, []);

  const toggleGlobalSound = useCallback(() => {
    setState((prev) => ({ ...prev, soundMuted: !prev.soundMuted }));
  }, []);

  const updateDeckSlot = useCallback((slotId: string, patch: Partial<DeckSlot>) => {
    setState((prev) => ({
      ...prev,
      deckSlots: prev.deckSlots.map((slot) => (slot.id === slotId ? { ...slot, ...patch } : slot))
    }));
  }, []);

  const addDeckSlot = useCallback((gameId?: string, accountId?: string) => {
    setState((prev) => {
      const targetGame = prev.games.find((g) => g.id === gameId) ?? prev.games[0];
      if (!targetGame) return prev;
      const targetAccount =
        targetGame.accounts.find((a) => a.id === accountId) ?? targetGame.accounts[0];
      const newSlot: DeckSlot = {
        id: `slot-${Date.now().toString(36)}`,
        gameId: targetGame.id,
        accountId: targetAccount?.id ?? 'default',
        mode: 'monitor',
        muted: false,
        pinned: false,
        reloadNonce: 0,
        powerMode: 'eco',
        zoom: 0.85,
        connected: false
      };
      return {
        ...prev,
        focusedSlotId: newSlot.id,
        deckSlots: [...prev.deckSlots, newSlot]
      };
    });
  }, []);

  const removeDeckSlot = useCallback((slotId: string) => {
    void disconnectEmbeddedSlot(slotId);
    setState((prev) => {
      if (prev.deckSlots.length <= 1) return prev;
      const nextSlots = prev.deckSlots.filter((s) => s.id !== slotId);
      const nextFocused =
        prev.focusedSlotId === slotId ? (nextSlots[0]?.id ?? null) : prev.focusedSlotId;
      return {
        ...prev,
        focusedSlotId: nextFocused,
        deckSlots: nextSlots
      };
    });
  }, []);

  const reloadDeckSlot = useCallback((slotId: string) => {
    setState((prev) => ({
      ...prev,
      deckSlots: prev.deckSlots.map((s) =>
        s.id === slotId ? { ...s, reloadNonce: s.reloadNonce + 1 } : s
      )
    }));
  }, []);

  const openGameInDeck = useCallback((gameId: string, accountId?: string) => {
    setState((prev) => applyOpenGameInDeck(prev, gameId, accountId));
  }, []);

  const setAllSlotsPowerMode = useCallback(
    (powerMode: SlotPowerMode) => {
      setState((prev) => applySetAllSlotsPowerMode(prev, powerMode));
      const labelMap: Record<SlotPowerMode, string> = {
        normal: 'Normal (60 FPS)',
        eco: 'Modo Economia (~5 FPS)',
        'ultra-eco': 'Ultra Economia (~1 FPS)',
        hibernated: 'Hibernado (0% CPU)'
      };
      notify(`Todos os slots definidos para ${labelMap[powerMode]}.`, 'info');
    },
    [notify]
  );

  const quickConnectCustomGame = useCallback(
    (params: {
      name: string;
      url: string;
      accountName: string;
      isolationMode: SlotIsolationMode;
      powerMode: SlotPowerMode;
    }): { ok: boolean; slotId?: string; error?: string } => {
      const normalizedUrl = normalizeSlotUrl(params.url);
      if (!normalizedUrl) {
        return { ok: false, error: 'Informe uma URL válida (ex.: https://pokeidle.net).' };
      }

      const cleanAccount = params.accountName.trim() || 'Minha Conta';
      const nowSuffix = Date.now().toString(36);
      const slotId = `slot-${nowSuffix}`;

      let hostFallback = 'Meu Jogo Idle';
      try {
        hostFallback = new URL(normalizedUrl).hostname.replace(/^www\./, '');
      } catch {
        // fallback padrão
      }
      const cleanName = params.name.trim() || hostFallback;

      setState((prev) =>
        applyQuickConnectCustomGame(prev, {
          slotId,
          nowSuffix,
          cleanName,
          normalizedUrl,
          cleanAccount,
          isolationMode: params.isolationMode,
          powerMode: params.powerMode
        })
      );

      notify(`Conectando ${cleanName} (${cleanAccount}) no novo slot.`, 'success');
      return { ok: true, slotId };
    },
    [notify]
  );

  const addGame = useCallback(
    (game: GameDefinition) => {
      setState((prev) => ({
        ...prev,
        games: [game, ...prev.games]
      }));
      notify(`${game.name} adicionado ao catálogo do Idle HUB.`, 'success');
    },
    [notify]
  );

  const updateGameStatus = useCallback((gameId: string, status: GameDefinition['status']) => {
    setState((prev) => ({
      ...prev,
      games: prev.games.map((g) => (g.id === gameId ? { ...g, status } : g))
    }));
  }, []);

  const toggleFavoriteGame = useCallback((gameId: string) => {
    setState((prev) => ({
      ...prev,
      games: prev.games.map((g) => (g.id === gameId ? { ...g, favorite: !g.favorite } : g))
    }));
  }, []);

  const removeGame = useCallback(
    (gameId: string) => {
      const current = stateRef.current;
      if (current.games.length <= 1) return;
      current.deckSlots
        .filter((s) => s.gameId === gameId && s.connected)
        .forEach((s) => {
          void disconnectEmbeddedSlot(s.id);
        });
      setState((prev) => applyRemoveGame(prev, gameId));
      notify('Jogo removido do catálogo.', 'info');
    },
    [notify]
  );

  const addAccountToGame = useCallback(
    (gameId: string, account: Omit<GameAccount, 'id'>) => {
      setState((prev) => ({
        ...prev,
        games: prev.games.map((g) => {
          if (g.id !== gameId) return g;
          const nextAccount: GameAccount = {
            ...account,
            id: `${gameId}-acc-${Date.now().toString(36)}`
          };
          return { ...g, accounts: [...g.accounts, nextAccount] };
        })
      }));
      notify(`Perfil "${account.name}" criado.`, 'success');
    },
    [notify]
  );

  const removeAccountFromGame = useCallback((gameId: string, accountId: string) => {
    const current = stateRef.current;
    const game = current.games.find((g) => g.id === gameId);
    if (!game || game.accounts.length <= 1) return;
    current.deckSlots
      .filter((s) => s.gameId === gameId && s.accountId === accountId && s.connected)
      .forEach((s) => {
        void disconnectEmbeddedSlot(s.id);
      });
    setState((prev) => applyRemoveAccountFromGame(prev, gameId, accountId));
  }, []);

  const startHuntTracker = useCallback(
    (params: {
      gameId: string;
      accountId: string;
      huntName: string;
      buildTag?: string;
      initialXp?: number;
      initialCurrency?: number;
      initialKills?: number;
    }) => {
      const tracker: ActiveHuntTracker = {
        id: `trk-${Date.now().toString(36)}`,
        gameId: params.gameId,
        accountId: params.accountId,
        huntName: params.huntName.trim() || 'Hunt Sem Nome',
        buildTag: params.buildTag?.trim() || 'Padrão',
        startedAtMs: Date.now(),
        accumulatedSec: 0,
        running: true,
        initialXp: params.initialXp ?? 0,
        initialCurrency: params.initialCurrency ?? 0,
        initialKills: params.initialKills ?? 0
      };
      setState((prev) => ({ ...prev, activeTracker: tracker }));
      notify(`Tracker iniciado: ${tracker.huntName}`, 'success');
    },
    [notify]
  );

  const toggleHuntTrackerPause = useCallback(() => {
    setState((prev) => {
      const trk = prev.activeTracker;
      if (!trk) return prev;
      if (trk.running) {
        const delta = Math.max(0, Math.floor((Date.now() - trk.startedAtMs) / 1000));
        return {
          ...prev,
          activeTracker: {
            ...trk,
            running: false,
            accumulatedSec: trk.accumulatedSec + delta
          }
        };
      }
      return {
        ...prev,
        activeTracker: {
          ...trk,
          running: true,
          startedAtMs: Date.now()
        }
      };
    });
  }, []);

  const cancelHuntTracker = useCallback(() => {
    setState((prev) => ({ ...prev, activeTracker: null }));
    notify('Tracker descartado.', 'info');
  }, [notify]);

  const addHuntSession = useCallback(
    (session: Omit<HuntSession, 'id'>, options?: { clearActiveTracker?: boolean }) => {
      const created: HuntSession = {
        ...session,
        id: `sess-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`
      };
      setState((prev) => applyAddHuntSession(prev, created, Boolean(options?.clearActiveTracker)));
      notify(`Sessão registrada em "${session.huntName}"!`, 'success');
    },
    [notify]
  );

  const deleteHuntSession = useCallback((sessionId: string) => {
    setState((prev) => ({
      ...prev,
      sessions: prev.sessions.filter((s) => s.id !== sessionId)
    }));
  }, []);

  const addAlertTimer = useCallback(
    (alert: Omit<GameAlertTimer, 'id' | 'remainingSec' | 'triggeredCount'>) => {
      const created: GameAlertTimer = {
        ...alert,
        id: `alert-${Date.now().toString(36)}`,
        remainingSec: alert.intervalSec,
        triggeredCount: 0
      };
      setState((prev) => ({ ...prev, alerts: [created, ...prev.alerts] }));
      notify(`Alerta "${alert.title}" criado.`, 'success');
    },
    [notify]
  );

  const toggleAlertTimer = useCallback((alertId: string) => {
    setState((prev) => ({
      ...prev,
      alerts: prev.alerts.map((a) => (a.id === alertId ? { ...a, running: !a.running } : a))
    }));
  }, []);

  const resetAlertTimer = useCallback((alertId: string) => {
    setState((prev) => ({
      ...prev,
      alerts: prev.alerts.map((a) => (a.id === alertId ? { ...a, remainingSec: a.intervalSec } : a))
    }));
  }, []);

  const deleteAlertTimer = useCallback((alertId: string) => {
    setState((prev) => ({
      ...prev,
      alerts: prev.alerts.filter((a) => a.id !== alertId)
    }));
  }, []);

  const addRoutineItem = useCallback((item: Omit<DailyRoutineItem, 'id' | 'completed'>) => {
    setState((prev) => ({
      ...prev,
      routines: [
        { ...item, id: `rt-${Date.now().toString(36)}`, completed: false },
        ...prev.routines
      ]
    }));
  }, []);

  const toggleRoutineItem = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      routines: prev.routines.map((r) => (r.id === id ? { ...r, completed: !r.completed } : r))
    }));
  }, []);

  const resetAllRoutines = useCallback(() => {
    setState((prev) => ({
      ...prev,
      routines: prev.routines.map((r) => ({ ...r, completed: false }))
    }));
    notify('Checklist diário reiniciado.', 'info');
  }, [notify]);

  const deleteRoutineItem = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      routines: prev.routines.filter((r) => r.id !== id)
    }));
  }, []);

  const addResourceLink = useCallback(
    (resource: Omit<GameResourceLink, 'id'>) => {
      setState((prev) => ({
        ...prev,
        resources: [{ ...resource, id: `res-${Date.now().toString(36)}` }, ...prev.resources]
      }));
      notify('Link salvo nos recursos do jogo.', 'success');
    },
    [notify]
  );

  const deleteResourceLink = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      resources: prev.resources.filter((r) => r.id !== id)
    }));
  }, []);

  const exportBackupJson = useCallback(() => JSON.stringify(state, null, 2), [state]);

  const importBackupJson = useCallback(
    (rawJson: string) => {
      const parsed = parseImportedBackup(rawJson);
      if (parsed.error || !parsed.state) {
        return { ok: false, error: parsed.error ?? 'Backup inválido.' };
      }
      stateRef.current.deckSlots
        .filter((s) => s.connected)
        .forEach((s) => {
          void disconnectEmbeddedSlot(s.id);
        });
      setState(parsed.state);
      notify('Backup restaurado com sucesso!', 'success');
      return { ok: true };
    },
    [notify]
  );

  const resetToDemoData = useCallback(() => {
    stateRef.current.deckSlots
      .filter((s) => s.connected)
      .forEach((s) => {
        void disconnectEmbeddedSlot(s.id);
      });
    setState(createSeedState());
    notify('Dados de demonstração restaurados.', 'info');
  }, [notify]);

  const clearSessionsOnly = useCallback(() => {
    setState((prev) => ({ ...prev, sessions: [], activeTracker: null }));
    notify('Histórico de sessões zerado. Pronto para suas métricas reais!', 'info');
  }, [notify]);

  const value: HubContextValue = {
    state,
    desktopStatus,
    toasts,
    liveTrackerElapsedSec,
    dismissToast,
    notify,
    setActiveView,
    setDeckLayout,
    setAutoEcoBackground,
    setFocusedSlotId,
    toggleGlobalSound,
    updateDeckSlot,
    addDeckSlot,
    removeDeckSlot,
    reloadDeckSlot,
    openGameInDeck,
    setAllSlotsPowerMode,
    quickConnectCustomGame,
    addGame,
    updateGameStatus,
    toggleFavoriteGame,
    removeGame,
    addAccountToGame,
    removeAccountFromGame,
    startHuntTracker,
    toggleHuntTrackerPause,
    cancelHuntTracker,
    addHuntSession,
    deleteHuntSession,
    addAlertTimer,
    toggleAlertTimer,
    resetAlertTimer,
    deleteAlertTimer,
    addRoutineItem,
    toggleRoutineItem,
    resetAllRoutines,
    deleteRoutineItem,
    addResourceLink,
    deleteResourceLink,
    exportBackupJson,
    importBackupJson,
    resetToDemoData,
    clearSessionsOnly
  };

  return <HubContext.Provider value={value}>{children}</HubContext.Provider>;
};

export function useHub(): HubContextValue {
  const ctx = useContext(HubContext);
  if (!ctx) throw new Error('useHub precisa estar dentro de HubProvider');
  return ctx;
}
