import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  Cpu,
  ExternalLink,
  Eye,
  Globe,
  LayoutGrid,
  Leaf,
  List,
  Maximize2,
  Moon,
  PanelLeft,
  Pin,
  PinOff,
  Play,
  Plus,
  Power,
  PowerOff,
  RefreshCw,
  Shield,
  Trash2,
  TrendingUp,
  UserPlus,
  Volume2,
  VolumeX,
  Zap,
  ZoomIn,
  ZoomOut
} from 'lucide-react';
import { useHub } from '../context/HubContext';
import { getAdapterById } from '../adapters/registry';
import { formatCompactNumber, recommendHunts } from '../analytics/huntAnalytics';
import {
  connectEmbeddedSlot,
  disconnectEmbeddedSlot,
  getDesktopRuntimeMetrics,
  hideAllEmbeddedSlots,
  launchGameWindow,
  navigateEmbeddedSlot,
  normalizeSlotUrl,
  resolveDefaultIsolationMode,
  runSlotBrowserAction,
  setSlotAudioMuteNative,
  setSlotPowerModeNative,
  setSlotZoomNative,
  syncEmbeddedSlots,
  type RuntimeMetricsResponse,
  type SlotBoundsSync
} from '../services/desktopBridge';
import type {
  DeckLayoutMode,
  DeckSlot,
  GameDefinition,
  SlotIsolationMode,
  SlotPowerMode
} from '../types/hub';

interface LayoutOption {
  id: DeckLayoutMode;
  label: string;
  maxVisible: number;
  shortLabel: string;
}

function waitNextPaint(timeoutMs = 50): Promise<void> {
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      window.clearTimeout(timer);
      resolve();
    };
    const timer = window.setTimeout(finish, timeoutMs);
    window.requestAnimationFrame(finish);
  });
}

function scheduleNextPaint(fn: () => void, timeoutMs = 40): () => void {
  let done = false;
  const run = () => {
    if (done) return;
    done = true;
    window.clearTimeout(timer);
    fn();
  };
  const timer = window.setTimeout(run, timeoutMs);
  const rafId = window.requestAnimationFrame(run);
  return () => {
    done = true;
    window.clearTimeout(timer);
    window.cancelAnimationFrame(rafId);
  };
}

const LAYOUT_OPTIONS: LayoutOption[] = [
  { id: '1x1', label: '1x1 Foco', shortLabel: '1x1', maxVisible: 1 },
  { id: '2x1', label: '2x1 Split', shortLabel: '2x1', maxVisible: 2 },
  { id: '2x2', label: '2x2 Grade', shortLabel: '2x2', maxVisible: 4 },
  { id: '3col', label: '3x2 Grade', shortLabel: '3x2', maxVisible: 6 },
  { id: 'focus', label: 'Foco + Lista', shortLabel: 'Foco+Lista', maxVisible: 1 },
  { id: 'list', label: 'Lista Eco', shortLabel: 'Lista', maxVisible: 0 }
];

const POWER_META: Record<
  SlotPowerMode,
  { label: string; short: string; fpsHint: string; badgeClass: string }
> = {
  normal: {
    label: 'Normal (60 FPS)',
    short: 'Normal',
    fpsHint: '60 FPS · Render completo',
    badgeClass: 'cyan'
  },
  eco: {
    label: 'Eco (~5 FPS · Baixa RAM)',
    short: 'Eco',
    fpsHint: '~5 FPS · Farm ativo · Low RAM',
    badgeClass: 'emerald'
  },
  'ultra-eco': {
    label: 'Ultra Eco (~1 FPS · Mín. GPU)',
    short: 'Ultra Eco',
    fpsHint: '~1 FPS · Farm em 2º plano',
    badgeClass: 'amber'
  },
  hibernated: {
    label: 'Hibernado (0% CPU)',
    short: 'Hibernado',
    fpsHint: 'Suspenso nativamente · 0% CPU',
    badgeClass: 'violet'
  }
};

export const DeckView: React.FC = () => {
  const {
    state,
    desktopStatus,
    notify,
    setDeckLayout,
    setAutoEcoBackground,
    setFocusedSlotId,
    setActiveView,
    updateDeckSlot,
    addDeckSlot,
    removeDeckSlot,
    reloadDeckSlot,
    setAllSlotsPowerMode,
    quickConnectCustomGame,
    addAccountToGame,
    startHuntTracker
  } = useHub();

  const [urlDrafts, setUrlDrafts] = useState<Record<string, string>>({});
  const [metrics, setMetrics] = useState<RuntimeMetricsResponse | null>(null);
  const [connectingSlots, setConnectingSlots] = useState<Record<string, boolean>>({});
  const [showConnectModal, setShowConnectModal] = useState(false);
  const [quickAccountModalGameId, setQuickAccountModalGameId] = useState<string | null>(null);

  // Formulário "Conectar Jogo / Conta Real"
  const [customName, setCustomName] = useState('');
  const [customUrl, setCustomUrl] = useState('');
  const [customAccount, setCustomAccount] = useState('Conta Main');
  const [customIsolation, setCustomIsolation] = useState<SlotIsolationMode>('shared');
  const [customPower, setCustomPower] = useState<SlotPowerMode>('eco');

  // Formulário "+ Conta rápida"
  const [newAccName, setNewAccName] = useState('');
  const [newAccTag, setNewAccTag] = useState('Alt');
  const [newAccServer, setNewAccServer] = useState('');

  const stageRef = useRef<HTMLDivElement | null>(null);
  const viewportRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const nativeConnectedRef = useRef<Set<string>>(new Set());
  const connectingRef = useRef<Set<string>>(new Set());
  const syncAllNativeBoundsRef = useRef<() => void>(() => {});
  const [runtimeSynced, setRuntimeSynced] = useState(false);

  const autoEcoBg = state.autoEcoBackground ?? true;
  const isModalOpen = showConnectModal || quickAccountModalGameId !== null;

  const currentLayout = useMemo(
    () => LAYOUT_OPTIONS.find((l) => l.id === state.deckLayout) ?? LAYOUT_OPTIONS[1],
    [state.deckLayout]
  );

  const orderedSlots = useMemo(
    () => [...state.deckSlots].sort((a, b) => Number(b.pinned) - Number(a.pinned)),
    [state.deckSlots]
  );

  const focusedSlot = useMemo(() => {
    if (orderedSlots.length === 0) return null;
    return (
      orderedSlots.find((s) => s.id === state.focusedSlotId) ??
      orderedSlots[0] ??
      null
    );
  }, [orderedSlots, state.focusedSlotId]);

  const visibleGridSlots = useMemo(() => {
    if (state.deckLayout === 'list') return [];
    if (state.deckLayout === 'focus') {
      return focusedSlot ? [focusedSlot] : [];
    }
    return orderedSlots.slice(0, currentLayout.maxVisible);
  }, [state.deckLayout, focusedSlot, orderedSlots, currentLayout.maxVisible]);

  const visibleSlotIdSet = useMemo(
    () => new Set(visibleGridSlots.map((s) => s.id)),
    [visibleGridSlots]
  );

  const runtimeBySlotId = useMemo(() => {
    const map = new Map<string, RuntimeMetricsResponse['slots'][number]>();
    metrics?.slots.forEach((info) => map.set(info.slotId, info));
    return map;
  }, [metrics]);

  const getSlotUrl = useCallback(
    (slot: DeckSlot, game?: GameDefinition): string => {
      return slot.currentUrl || game?.url || 'https://pokeidle.net/';
    },
    []
  );

  const measureSlotBounds = useCallback((slotId: string): SlotBoundsSync => {
    const el = viewportRefs.current.get(slotId);
    const stageEl = stageRef.current;
    if (!el || !stageEl) {
      return { slotId, x: 0, y: 0, width: 0, height: 0, visible: false };
    }
    const rect = el.getBoundingClientRect();
    const stageRect = stageEl.getBoundingClientRect();

    // Interseção com a área útil do Deck para nunca sobrepor topbar ou sidebar
    const left = Math.max(rect.left, stageRect.left);
    const top = Math.max(rect.top, stageRect.top);
    const right = Math.min(rect.right, stageRect.right);
    const bottom = Math.min(rect.bottom, stageRect.bottom);
    const width = Math.max(0, Math.round(right - left));
    const height = Math.max(0, Math.round(bottom - top));
    const visible = width >= 80 && height >= 80;

    return {
      slotId,
      x: Math.round(left),
      y: Math.round(top),
      width,
      height,
      visible
    };
  }, []);

  const syncAllNativeBounds = useCallback(() => {
    if (!desktopStatus.embeddedSlotsSupported) return;
    if (isModalOpen || state.activeView !== 'deck') {
      void hideAllEmbeddedSlots(autoEcoBg);
      return;
    }

    const items: SlotBoundsSync[] = [];
    for (const slot of state.deckSlots) {
      const isVisibleHere =
        Boolean(slot.connected) &&
        slot.mode === 'embed' &&
        (slot.powerMode ?? 'eco') !== 'hibernated' &&
        visibleSlotIdSet.has(slot.id);

      if (isVisibleHere) {
        items.push(measureSlotBounds(slot.id));
      } else {
        items.push({ slotId: slot.id, x: 0, y: 0, width: 0, height: 0, visible: false });
      }
    }

    void syncEmbeddedSlots(items, autoEcoBg);
  }, [
    desktopStatus.embeddedSlotsSupported,
    isModalOpen,
    state.activeView,
    state.deckSlots,
    visibleSlotIdSet,
    measureSlotBounds,
    autoEcoBg
  ]);

  syncAllNativeBoundsRef.current = syncAllNativeBounds;
  const handleConnectSlot = useCallback(
    async (slot: DeckSlot, overridePower?: SlotPowerMode, overrideUrl?: string) => {
      const game = state.games.find((g) => g.id === slot.gameId);
      if (!game) return;
      const targetUrl = normalizeSlotUrl(overrideUrl ?? getSlotUrl(slot, game));
      if (!targetUrl) {
        notify('URL inválida para este slot. Informe um endereço http(s).', 'warn');
        return;
      }

      const nextPower = overridePower ?? slot.powerMode ?? 'eco';
      const nextMuted = nextPower !== 'normal' ? true : slot.muted;
      const nextZoom = slot.zoom ?? 0.9;
      const isolation = resolveDefaultIsolationMode(slot, state.deckSlots, state.games);

      updateDeckSlot(slot.id, {
        mode: 'embed',
        connected: true,
        currentUrl: targetUrl,
        powerMode: nextPower,
        muted: nextMuted,
        zoom: nextZoom,
        isolationMode: isolation
      });

      if (!desktopStatus.embeddedSlotsSupported) {
        notify(
          `${game.name} conectado no modo web. No app Desktop (idle-hub.exe), abre sem bloqueio de iframe e com perfil isolado.`,
          'info'
        );
        return;
      }

      if (connectingRef.current.has(slot.id)) return;
      connectingRef.current.add(slot.id);
      setConnectingSlots((prev) => ({ ...prev, [slot.id]: true }));

      try {
        // Aguarda o próximo frame (com fallback se a janela estiver em 2º plano) antes de medir
        await waitNextPaint();
        const measured = measureSlotBounds(slot.id);
        const shouldShow =
          !isModalOpen &&
          state.deckLayout !== 'list' &&
          nextPower !== 'hibernated' &&
          measured.visible;

        const res = await connectEmbeddedSlot({
          slotId: slot.id,
          gameId: game.id,
          accountId: slot.accountId,
          url: targetUrl,
          isolationMode: isolation,
          powerMode: nextPower,
          muted: nextMuted,
          zoom: nextZoom,
          x: measured.x || 260,
          y: measured.y || 160,
          width: measured.width || 640,
          height: measured.height || 480,
          visible: shouldShow
        });

        if (!res.ok) {
          notify(res.error ?? 'Falha ao conectar instância do jogo.', 'warn');
          updateDeckSlot(slot.id, { connected: false });
          return;
        }

        nativeConnectedRef.current.add(slot.id);
        setUrlDrafts((prev) => ({ ...prev, [slot.id]: targetUrl }));
        scheduleNextPaint(() => syncAllNativeBoundsRef.current());
        void getDesktopRuntimeMetrics().then((m) => {
          if (m) setMetrics(m);
        });
      } finally {
        connectingRef.current.delete(slot.id);
        setConnectingSlots((prev) => ({ ...prev, [slot.id]: false }));
      }
    },
    [
      state.games,
      state.deckSlots,
      state.deckLayout,
      getSlotUrl,
      notify,
      updateDeckSlot,
      desktopStatus.embeddedSlotsSupported,
      measureSlotBounds,
      isModalOpen
    ]
  );
  const handleDisconnectSlot = useCallback(
    async (slotId: string) => {
      nativeConnectedRef.current.delete(slotId);
      if (desktopStatus.embeddedSlotsSupported) {
        await disconnectEmbeddedSlot(slotId);
      }
      updateDeckSlot(slotId, { connected: false, mode: 'monitor' });
      void getDesktopRuntimeMetrics().then((m) => {
        if (m) setMetrics(m);
      });
      notify('Instância desconectada e memória liberada.', 'info');
    },
    [desktopStatus.embeddedSlotsSupported, updateDeckSlot, notify]
  );

  const handleChangePowerMode = useCallback(
    async (slot: DeckSlot, nextPower: SlotPowerMode) => {
      const nextMuted = nextPower !== 'normal' ? true : slot.muted;
      updateDeckSlot(slot.id, { powerMode: nextPower, muted: nextMuted });

      if (desktopStatus.embeddedSlotsSupported && slot.connected) {
        const shouldShow =
          !isModalOpen &&
          slot.mode === 'embed' &&
          visibleSlotIdSet.has(slot.id) &&
          nextPower !== 'hibernated';
        await setSlotPowerModeNative(slot.id, nextPower, shouldShow, nextMuted);
        if (shouldShow) {
          scheduleNextPaint(() => syncAllNativeBoundsRef.current());
        }
        void getDesktopRuntimeMetrics().then((m) => {
          if (m) setMetrics(m);
        });
      }
    },
    [
      updateDeckSlot,
      desktopStatus.embeddedSlotsSupported,
      isModalOpen,
      visibleSlotIdSet
    ]
  );

  const handleGlobalPower = useCallback(
    async (nextPower: SlotPowerMode) => {
      setAllSlotsPowerMode(nextPower);
      if (desktopStatus.embeddedSlotsSupported) {
        await Promise.all(
          state.deckSlots
            .filter((s) => s.connected)
            .map((s) => {
              const shouldShow =
                !isModalOpen &&
                s.mode === 'embed' &&
                visibleSlotIdSet.has(s.id) &&
                nextPower !== 'hibernated';
              const nextMuted = nextPower === 'normal' ? s.muted : true;
              return setSlotPowerModeNative(s.id, nextPower, shouldShow, nextMuted);
            })
        );
        scheduleNextPaint(() => syncAllNativeBoundsRef.current());
        void getDesktopRuntimeMetrics().then((m) => {
          if (m) setMetrics(m);
        });
      }
    },
    [
      setAllSlotsPowerMode,
      desktopStatus.embeddedSlotsSupported,
      state.deckSlots,
      isModalOpen,
      visibleSlotIdSet
    ]
  );

  const handleToggleMute = useCallback(
    async (slot: DeckSlot) => {
      const nextMuted = !slot.muted;
      updateDeckSlot(slot.id, { muted: nextMuted });
      if (desktopStatus.embeddedSlotsSupported && slot.connected) {
        await setSlotAudioMuteNative(slot.id, nextMuted);
      }
    },
    [updateDeckSlot, desktopStatus.embeddedSlotsSupported]
  );

  const handleAdjustZoom = useCallback(
    async (slot: DeckSlot, delta: number) => {
      const current = slot.zoom ?? 0.9;
      const nextZoom = Math.round(Math.min(1.4, Math.max(0.5, current + delta)) * 100) / 100;
      updateDeckSlot(slot.id, { zoom: nextZoom });
      if (desktopStatus.embeddedSlotsSupported && slot.connected) {
        await setSlotZoomNative(slot.id, nextZoom);
      }
    },
    [updateDeckSlot, desktopStatus.embeddedSlotsSupported]
  );

  const handleNavigateSlot = useCallback(
    async (slot: DeckSlot, rawUrl: string) => {
      const normalized = normalizeSlotUrl(rawUrl);
      if (!normalized) {
        notify('Digite uma URL válida (ex.: https://pokeidle.net).', 'warn');
        return;
      }
      setUrlDrafts((prev) => ({ ...prev, [slot.id]: normalized }));
      const wasHibernated = (slot.powerMode ?? 'eco') === 'hibernated';
      updateDeckSlot(
        slot.id,
        wasHibernated
          ? { currentUrl: normalized, powerMode: 'eco', mode: 'embed', muted: true }
          : { currentUrl: normalized }
      );

      if (!slot.connected) {
        await handleConnectSlot(slot, wasHibernated ? 'eco' : (slot.powerMode ?? 'eco'), normalized);
        return;
      }

      if (desktopStatus.embeddedSlotsSupported) {
        const res = await navigateEmbeddedSlot(slot.id, normalized);
        if (!res.ok) {
          notify(res.error ?? 'Erro ao navegar para a URL.', 'warn');
        } else if (wasHibernated) {
          scheduleNextPaint(() => syncAllNativeBoundsRef.current());
        }
      } else {
        reloadDeckSlot(slot.id);
      }
    },
    [notify, updateDeckSlot, handleConnectSlot, desktopStatus.embeddedSlotsSupported, reloadDeckSlot]
  );

  const handleBrowserAction = useCallback(
    async (slot: DeckSlot, action: 'back' | 'forward' | 'reload') => {
      if (desktopStatus.embeddedSlotsSupported && slot.connected) {
        await runSlotBrowserAction(slot.id, action);
      } else if (action === 'reload') {
        reloadDeckSlot(slot.id);
      }
    },
    [desktopStatus.embeddedSlotsSupported, reloadDeckSlot]
  );

  const handleOpenExternal = useCallback(
    async (slot: DeckSlot) => {
      const game = state.games.find((g) => g.id === slot.gameId);
      if (!game) return;
      const account = game.accounts.find((a) => a.id === slot.accountId) ?? game.accounts[0];
      const isolation = resolveDefaultIsolationMode(slot, state.deckSlots, state.games);
      const url = getSlotUrl(slot, game);

      const result = await launchGameWindow({
        gameId: game.id,
        accountId: account?.id ?? 'default',
        title: `${game.name} — ${account?.name ?? 'Main'}`,
        url,
        isolationMode: isolation,
        slotId: slot.connected ? slot.id : undefined
      });

      if (result.error) {
        notify(result.error, 'warn');
      } else if (result.mode === 'tauri-isolated') {
        if (slot.connected) {
          nativeConnectedRef.current.delete(slot.id);
          updateDeckSlot(slot.id, { connected: false, mode: 'monitor' });
        }
        notify(
          `Destacado ${game.name} (${account?.name ?? 'Main'}) em janela separada com a mesma sessão.`,
          'success'
        );
      } else {
        notify(`Aberto ${game.name} em aba dedicada do navegador.`, 'info');
      }
    },
    [state.games, state.deckSlots, getSlotUrl, notify, updateDeckSlot]
  );

  const handleFocusSlot = useCallback(
    (slot: DeckSlot, targetLayout: DeckLayoutMode = 'focus') => {
      setFocusedSlotId(slot.id);
      if (state.deckLayout === 'list' || targetLayout === '1x1') {
        setDeckLayout(targetLayout);
      }
      if (slot.connected && slot.mode !== 'embed') {
        updateDeckSlot(slot.id, { mode: 'embed' });
      }
    },
    [setFocusedSlotId, state.deckLayout, setDeckLayout, updateDeckSlot]
  );

  const handleConnectAllVisible = useCallback(async () => {
    const targets = state.deckLayout === 'list' ? orderedSlots : visibleGridSlots;
    const toConnect = targets.filter((s) => !s.connected);
    if (toConnect.length === 0) {
      notify('Todos os slots visíveis já estão conectados.', 'info');
      return;
    }
    for (const slot of toConnect) {
      await handleConnectSlot(slot, 'eco');
    }
  }, [state.deckLayout, orderedSlots, visibleGridSlots, notify, handleConnectSlot]);

  // Auto-conecta um slot recém-criado via "Conectar Jogo / URL" ou "Abrir no Deck"
  // Só dispara após sincronizar com os slots já vivos no backend para não recarregar ao voltar de outra aba
  useEffect(() => {
    if (!desktopStatus.embeddedSlotsSupported || !runtimeSynced) return;
    for (const slot of state.deckSlots) {
      if (
        slot.connected &&
        !nativeConnectedRef.current.has(slot.id) &&
        !connectingRef.current.has(slot.id)
      ) {
        void handleConnectSlot(slot, slot.powerMode ?? 'eco', slot.currentUrl);
      }
    }
  }, [
    desktopStatus.embeddedSlotsSupported,
    runtimeSynced,
    state.deckSlots,
    handleConnectSlot
  ]);
  // Sincroniza bounds sempre que layout, slots, modais ou tamanho da janela mudarem
  useEffect(() => {
    if (!desktopStatus.embeddedSlotsSupported) return;
    let cancelScheduled: (() => void) | null = null;
    const scheduleSync = () => {
      cancelScheduled?.();
      cancelScheduled = scheduleNextPaint(() => {
        syncAllNativeBounds();
      });
    };

    scheduleSync();
    const ro = new ResizeObserver(scheduleSync);
    if (stageRef.current) ro.observe(stageRef.current);
    viewportRefs.current.forEach((el) => ro.observe(el));

    window.addEventListener('resize', scheduleSync);
    const stageNode = stageRef.current;
    stageNode?.addEventListener('scroll', scheduleSync, { passive: true });

    return () => {
      cancelScheduled?.();
      ro.disconnect();
      window.removeEventListener('resize', scheduleSync);
      stageNode?.removeEventListener('scroll', scheduleSync);
    };
  }, [desktopStatus.embeddedSlotsSupported, syncAllNativeBounds, visibleGridSlots]);

  // Oculta WebViews ao desmontar DeckView
  useEffect(() => {
    return () => {
      if (desktopStatus.embeddedSlotsSupported) {
        void hideAllEmbeddedSlots(autoEcoBg);
      }
    };
  }, [desktopStatus.embeddedSlotsSupported, autoEcoBg]);

  // Polling leve de telemetria real de RAM/URL no Desktop
  useEffect(() => {
    if (!desktopStatus.embeddedSlotsSupported) return;
    let cancelled = false;

    const refreshMetrics = async () => {
      const res = await getDesktopRuntimeMetrics();
      if (!cancelled) {
        if (res) {
          setMetrics(res);
          res.slots.forEach((info) => {
            nativeConnectedRef.current.add(info.slotId);
          });
        }
        setRuntimeSynced(true);
      }
    };

    void refreshMetrics();
    const timer = window.setInterval(() => {
      void refreshMetrics();
    }, 3000);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [desktopStatus.embeddedSlotsSupported]);

  const connectedCount = state.deckSlots.filter((s) => s.connected).length;
  const ecoSlotsCount = state.deckSlots.filter(
    (s) => s.connected && ((s.powerMode ?? 'eco') === 'eco' || s.powerMode === 'ultra-eco')
  ).length;
  const hibernatedCount = state.deckSlots.filter(
    (s) => s.connected && s.powerMode === 'hibernated'
  ).length;

  const handleSubmitQuickConnect = (e: React.FormEvent) => {
    e.preventDefault();
    const res = quickConnectCustomGame({
      name: customName,
      url: customUrl,
      accountName: customAccount,
      isolationMode: customIsolation,
      powerMode: customPower
    });
    if (!res.ok) {
      notify(res.error ?? 'Verifique os dados informados.', 'warn');
      return;
    }
    setCustomName('');
    setCustomUrl('');
    setCustomAccount('Conta Main');
    setShowConnectModal(false);
    if (state.deckLayout === 'list') {
      setDeckLayout('focus');
    }
  };

  const handleSubmitQuickAccount = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickAccountModalGameId || !newAccName.trim()) {
      notify('Informe o nome da nova conta.', 'warn');
      return;
    }
    addAccountToGame(quickAccountModalGameId, {
      name: newAccName.trim(),
      tag: newAccTag.trim() || 'Alt',
      server: newAccServer.trim() || undefined
    });
    setNewAccName('');
    setNewAccTag('Alt');
    setNewAccServer('');
    setQuickAccountModalGameId(null);
  };

  const renderSlotCard = (slot: DeckSlot) => {
    const game = state.games.find((g) => g.id === slot.gameId) ?? state.games[0];
    if (!game) return null;
    const account = game.accounts.find((a) => a.id === slot.accountId) ?? game.accounts[0];
    const adapter = getAdapterById(game.adapterId);
    const recs = recommendHunts(state.sessions, 'balanced', game.id);
    const bestHunt = recs[0];
    const gameAlerts = state.alerts.filter((a) => a.gameId === game.id && a.running);
    const powerMode: SlotPowerMode = slot.powerMode ?? 'eco';
    const powerInfo = POWER_META[powerMode];
    const isolation = resolveDefaultIsolationMode(slot, state.deckSlots, state.games);
    const runtime = runtimeBySlotId.get(slot.id);
    const committedUrl = getSlotUrl(slot, game);
    const activeUrl = urlDrafts[slot.id] ?? runtime?.currentUrl ?? committedUrl;
    const zoomPct = Math.round((slot.zoom ?? 0.9) * 100);
    const isConnecting = Boolean(connectingSlots[slot.id]);

    return (
      <section
        key={slot.id}
        className={`deck-slot ${slot.pinned ? 'pinned' : ''} power-${powerMode}`}
        aria-label={`Slot ${game.name}`}
      >
        {/* Barra 1: Jogo, Conta, Perfil e Energia */}
        <div className="deck-slot-bar">
          <div className="deck-slot-selectors">
            <span
              className={`slot-status-dot ${
                slot.connected ? `connected-${powerMode}` : 'offline'
              }`}
              title={slot.connected ? `Conectado · ${powerInfo.label}` : 'Desconectado'}
            />
            <span className="accent-dot" style={{ background: game.accentColor }} />

            <select
              className="select"
              aria-label="Selecionar jogo do slot"
              value={game.id}
              onChange={(e) => {
                const nextGame = state.games.find((g) => g.id === e.target.value);
                if (!nextGame) return;
                const nextAcc = nextGame.accounts[0]?.id ?? 'default';
                const nextIso = resolveDefaultIsolationMode(
                  { ...slot, gameId: nextGame.id, accountId: nextAcc, isolationMode: undefined },
                  state.deckSlots,
                  state.games
                );
                setUrlDrafts((prev) => ({ ...prev, [slot.id]: nextGame.url }));
                updateDeckSlot(slot.id, {
                  gameId: nextGame.id,
                  accountId: nextAcc,
                  currentUrl: nextGame.url,
                  isolationMode: nextIso
                });
                if (slot.connected && desktopStatus.embeddedSlotsSupported) {
                  void handleConnectSlot(
                    {
                      ...slot,
                      gameId: nextGame.id,
                      accountId: nextAcc,
                      currentUrl: nextGame.url,
                      isolationMode: nextIso
                    },
                    powerMode,
                    nextGame.url
                  );
                }
              }}
            >
              {state.games.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>

            <select
              className="select"
              aria-label="Selecionar conta do slot"
              value={account?.id ?? ''}
              onChange={(e) => {
                const nextAccountId = e.target.value;
                const nextIso = resolveDefaultIsolationMode(
                  { ...slot, accountId: nextAccountId, isolationMode: undefined },
                  state.deckSlots,
                  state.games
                );
                updateDeckSlot(slot.id, { accountId: nextAccountId, isolationMode: nextIso });
                if (slot.connected && desktopStatus.embeddedSlotsSupported) {
                  void handleConnectSlot(
                    { ...slot, accountId: nextAccountId, isolationMode: nextIso },
                    powerMode
                  );
                }
              }}
            >
              {game.accounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name} ({acc.tag})
                </option>
              ))}
            </select>

            <button
              type="button"
              className="btn btn-ghost btn-icon"
              style={{ width: 24, height: 24 }}
              onClick={() => setQuickAccountModalGameId(game.id)}
              title="Adicionar nova conta real neste jogo"
            >
              <UserPlus size={13} />
            </button>

            <button
              type="button"
              className={`profile-chip ${isolation}`}
              onClick={() => {
                const nextIso: SlotIsolationMode = isolation === 'shared' ? 'isolated' : 'shared';
                updateDeckSlot(slot.id, { isolationMode: nextIso });
                if (slot.connected && desktopStatus.embeddedSlotsSupported) {
                  void handleConnectSlot({ ...slot, isolationMode: nextIso }, powerMode);
                }
                notify(
                  nextIso === 'isolated'
                    ? 'Perfil isolado exclusivo: cookies separados para multi-conta.'
                    : 'Perfil compartilhado: economiza RAM entre jogos diferentes.',
                  'info'
                );
              }}
              title={
                isolation === 'isolated'
                  ? 'Sessão isolada exclusiva (multi-conta do mesmo jogo). Clique para alternar.'
                  : 'Sessão compartilhada (economiza RAM entre jogos de domínios diferentes). Clique para isolar.'
              }
            >
              <Shield size={11} />
              {isolation === 'isolated' ? 'Isolado' : 'Eco RAM'}
            </button>
          </div>

          <div className="deck-slot-actions">
            <select
              className={`select power-select power-${powerMode}`}
              aria-label="Modo de energia do slot"
              value={powerMode}
              onChange={(e) => void handleChangePowerMode(slot, e.target.value as SlotPowerMode)}
              title="Escolha o nível de consumo de CPU e RAM desta conta"
            >
              <option value="normal">Normal (60 FPS)</option>
              <option value="eco">Eco (~5 FPS)</option>
              <option value="ultra-eco">Ultra Eco (1 FPS)</option>
              <option value="hibernated">Hibernar (0% CPU)</option>
            </select>

            <button
              type="button"
              className="btn btn-sm"
              onClick={() =>
                updateDeckSlot(slot.id, {
                  mode: slot.mode === 'embed' ? 'monitor' : 'embed'
                })
              }
              title={
                slot.mode === 'embed'
                  ? 'Ver cartão de telemetria e melhor Hunt (mantém jogo rodando em 2º plano)'
                  : 'Voltar para o navegador do jogo'
              }
            >
              {slot.mode === 'embed' ? <Eye size={13} /> : <Globe size={13} />}
              {slot.mode === 'embed' ? 'HUD' : 'Jogo'}
            </button>

            <button
              type="button"
              className="btn btn-emerald btn-sm"
              onClick={() => {
                startHuntTracker({
                  gameId: game.id,
                  accountId: account?.id ?? 'default',
                  huntName: bestHunt?.aggregate.huntName ?? game.knownHunts[0] ?? 'Hunt Principal'
                });
              }}
              title="Iniciar cronômetro de hunt para este jogo e conta"
            >
              <Play size={12} />
              Caçar
            </button>

            <button
              type="button"
              className="btn btn-ghost btn-icon"
              onClick={() => void handleOpenExternal(slot)}
              title="Destacar em janela separada mantendo o mesmo login/cookies"
            >
              <ExternalLink size={13} />
            </button>

            <button
              type="button"
              className="btn btn-ghost btn-icon"
              onClick={() => updateDeckSlot(slot.id, { pinned: !slot.pinned })}
              title={slot.pinned ? 'Desafixar slot' : 'Fixar slot no topo'}
            >
              {slot.pinned ? <PinOff size={13} /> : <Pin size={13} />}
            </button>

            {state.deckSlots.length > 1 && (
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                onClick={() => {
                  nativeConnectedRef.current.delete(slot.id);
                  removeDeckSlot(slot.id);
                }}
                title="Remover slot"
              >
                <Trash2 size={13} />
              </button>
            )}
          </div>
        </div>

        {/* Barra 2: Controles de Navegador Real (URL, Voltar/Avançar, Zoom, Mudo, Conectar/RAM) */}
        <div className="deck-browser-bar">
          <div className="browser-nav-btns">
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              style={{ width: 24, height: 24 }}
              disabled={!slot.connected}
              onClick={() => void handleBrowserAction(slot, 'back')}
              title="Voltar"
            >
              <ArrowLeft size={13} />
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              style={{ width: 24, height: 24 }}
              disabled={!slot.connected}
              onClick={() => void handleBrowserAction(slot, 'forward')}
              title="Avançar"
            >
              <ArrowRight size={13} />
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              style={{ width: 24, height: 24 }}
              onClick={() => void handleBrowserAction(slot, 'reload')}
              title="Recarregar página"
            >
              <RefreshCw size={12} />
            </button>
          </div>

          <form
            className="browser-url-form"
            onSubmit={(e) => {
              e.preventDefault();
              void handleNavigateSlot(slot, activeUrl);
            }}
          >
            <input
              type="text"
              className="browser-url-input mono"
              aria-label={`URL do slot ${game.name}`}
              value={activeUrl}
              onChange={(e) => setUrlDrafts((prev) => ({ ...prev, [slot.id]: e.target.value }))}
              placeholder="https://seu-jogo-idle.com"
            />
          </form>

          <div className="browser-right-controls">
            <div className="zoom-control" title="Zoom do jogo no slot">
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                style={{ width: 22, height: 22 }}
                onClick={() => void handleAdjustZoom(slot, -0.1)}
                aria-label="Diminuir zoom"
              >
                <ZoomOut size={12} />
              </button>
              <span className="mono zoom-label">{zoomPct}%</span>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                style={{ width: 22, height: 22 }}
                onClick={() => void handleAdjustZoom(slot, 0.1)}
                aria-label="Aumentar zoom"
              >
                <ZoomIn size={12} />
              </button>
            </div>

            <button
              type="button"
              className={`btn btn-ghost btn-icon ${slot.muted ? 'muted-active' : ''}`}
              style={{ width: 24, height: 24 }}
              onClick={() => void handleToggleMute(slot)}
              title={slot.muted ? 'Ativar som deste slot' : 'Mutar áudio deste slot'}
            >
              {slot.muted ? <VolumeX size={13} /> : <Volume2 size={13} />}
            </button>

            {runtime && runtime.ramMb > 0 && (
              <span className="ram-chip mono" title="RAM estimada do processo WebView2 deste slot">
                {Math.round(runtime.ramMb)} MB
              </span>
            )}

            {slot.connected ? (
              <button
                type="button"
                className="btn btn-danger btn-xs"
                onClick={() => void handleDisconnectSlot(slot.id)}
                title="Fechar navegador deste slot e liberar 100% da RAM"
              >
                <PowerOff size={12} />
                Desconectar
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary btn-xs"
                disabled={isConnecting}
                onClick={() => void handleConnectSlot(slot)}
                title="Conectar no jogo dentro deste slot"
              >
                <Power size={12} />
                {isConnecting ? 'Abrindo...' : 'Conectar'}
              </button>
            )}
          </div>
        </div>

        {/* Corpo do Slot */}
        <div className="deck-slot-body">
          {slot.connected && slot.mode === 'embed' ? (
            powerMode === 'hibernated' ? (
              <div className="slot-hibernated-state">
                <Moon size={30} color="var(--accent-violet)" />
                <h3>Instância Hibernada (0% CPU)</h3>
                <p>
                  <strong>{game.name}</strong> ({account?.name}) está suspensa nativamente mantendo
                  sua sessão salva. Clique abaixo para retomar instantaneamente.
                </p>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
                  <button
                    type="button"
                    className="btn btn-emerald"
                    onClick={() => void handleChangePowerMode(slot, 'eco')}
                  >
                    <Leaf size={14} />
                    Acordar em Eco (~5 FPS)
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => void handleChangePowerMode(slot, 'normal')}
                  >
                    <Zap size={14} />
                    Acordar Normal (60 FPS)
                  </button>
                </div>
              </div>
            ) : desktopStatus.embeddedSlotsSupported ? (
              <div
                ref={(el) => {
                  if (el) viewportRefs.current.set(slot.id, el);
                  else viewportRefs.current.delete(slot.id);
                }}
                className="native-webview-host"
              >
                <div className="native-webview-placeholder">
                  <Globe size={22} color="var(--accent-cyan)" />
                  <div style={{ fontWeight: 600 }}>
                    {isConnecting ? 'Iniciando WebView2 isolada...' : `${game.name} conectado`}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    Perfil {isolation === 'isolated' ? `Isolado (${account?.name})` : 'Compartilhado (Eco RAM)'} ·{' '}
                    {powerInfo.fpsHint}
                  </div>
                </div>
              </div>
            ) : (
              <>
                <div className="web-iframe-wrap">
                  <iframe
                    key={`${slot.id}-${game.id}-${slot.reloadNonce}-${committedUrl}`}
                    src={committedUrl}
                    title={`${game.name} — ${account?.name ?? 'Main'}`}
                    className="deck-iframe"
                    style={{
                      width: `${100 / (slot.zoom ?? 0.9)}%`,
                      height: `${100 / (slot.zoom ?? 0.9)}%`,
                      transform: `scale(${slot.zoom ?? 0.9})`,
                      transformOrigin: 'top left'
                    }}
                    sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
                  />
                </div>
                <div className="slot-footer-strip">
                  <span>
                    {adapter.capabilities.supportsIframeEmbed
                      ? `${powerInfo.fpsHint} · Perfil: ${account?.name ?? 'Main'}`
                      : 'No navegador web alguns jogos bloqueiam iframe — abra pelo app Desktop (idle-hub.exe) para WebView2 real sem bloqueio.'}
                  </span>
                  <button
                    type="button"
                    className="btn btn-xs"
                    onClick={() => void handleOpenExternal(slot)}
                  >
                    <ExternalLink size={11} />
                    Abrir Janela
                  </button>
                </div>
              </>
            )
          ) : (
            <div className="deck-monitor">
              <div>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    marginBottom: 12
                  }}
                >
                  <div>
                    <div style={{ fontSize: 17, fontWeight: 700 }}>{game.name}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                      {game.category} · Perfil <strong>{account?.name}</strong> (
                      {isolation === 'isolated' ? 'Cookies isolados' : 'Sessão Eco RAM'})
                    </div>
                  </div>
                  <span className={`badge-pill ${slot.connected ? powerInfo.badgeClass : 'cyan'}`}>
                    {slot.connected ? `Rodando · ${powerInfo.short}` : 'Pronto para conectar'}
                  </span>
                </div>

                {/* Call to action principal de conexão real */}
                <div className="connect-hero-box">
                  <div className="connect-hero-copy">
                    <strong>
                      {slot.connected
                        ? 'Conta rodando em 2º plano enquanto você vê o HUD'
                        : 'Conecte sua conta real direto neste slot'}
                    </strong>
                    <span>
                      {slot.connected
                        ? 'Seu jogo segue farmando sem recarregar. Volte para a tela do jogo quando quiser.'
                        : desktopStatus.embeddedSlotsSupported
                        ? 'Abre um navegador WebView2 real aqui dentro com login salvo em disco, zoom e controle de CPU/RAM.'
                        : 'Carrega o jogo no slot ou em janela dedicada. No app Desktop (idle-hub.exe), qualquer site abre com multi-conta real.'}
                    </span>
                  </div>
                  <div className="connect-hero-actions">
                    {slot.connected ? (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => updateDeckSlot(slot.id, { mode: 'embed' })}
                      >
                        <Globe size={13} />
                        Voltar para Tela do Jogo
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => void handleConnectSlot(slot, 'normal')}
                        >
                          <Power size={13} />
                          Conectar (Normal)
                        </button>
                        <button
                          type="button"
                          className="btn btn-emerald btn-sm"
                          onClick={() => void handleConnectSlot(slot, 'eco')}
                        >
                          <Leaf size={13} />
                          Conectar em Eco (~5 FPS)
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {bestHunt ? (
                  <div
                    className="card"
                    style={{
                      background:
                        'linear-gradient(145deg, rgba(16, 185, 129, 0.12), rgba(10, 16, 29, 0.95))',
                      borderColor: 'rgba(16, 185, 129, 0.32)',
                      marginBottom: 12
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        marginBottom: 6
                      }}
                    >
                      <span
                        style={{
                          fontSize: 11.5,
                          fontWeight: 600,
                          color: 'var(--accent-emerald)',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 5
                        }}
                      >
                        <TrendingUp size={13} />
                        MELHOR HUNT RECOMENDADA
                      </span>
                      <span className="badge-pill emerald">Score {bestHunt.score}</span>
                    </div>
                    <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 8 }}>
                      {bestHunt.aggregate.huntName}
                    </div>
                    <div className="form-grid-3" style={{ gap: 8 }}>
                      <div>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>XP/hora</div>
                        <div className="mono" style={{ fontSize: 13.5, fontWeight: 700 }}>
                          {formatCompactNumber(bestHunt.aggregate.avgXpPerHour)}
                        </div>
                      </div>
                      <div>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                          Lucro/{game.currencyLabel}
                        </div>
                        <div
                          className={`mono ${
                            bestHunt.aggregate.avgNetProfitPerHour >= 0 ? 'positive' : 'negative'
                          }`}
                          style={{ fontSize: 13.5, fontWeight: 700 }}
                        >
                          {formatCompactNumber(bestHunt.aggregate.avgNetProfitPerHour)}/h
                        </div>
                      </div>
                      <div>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                          {game.killUnitLabel}/h
                        </div>
                        <div className="mono" style={{ fontSize: 13.5, fontWeight: 700 }}>
                          {formatCompactNumber(bestHunt.aggregate.avgKillsPerHour)}
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="empty-state" style={{ padding: 14, marginBottom: 10 }}>
                    Nenhuma sessão de hunt registrada ainda para {game.name}.
                  </div>
                )}
              </div>

              <div className="deck-monitor-footer">
                <span
                  style={{
                    fontSize: 12,
                    color: 'var(--text-muted)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6
                  }}
                >
                  <Activity size={13} />
                  {gameAlerts.length > 0
                    ? `${gameAlerts.length} alerta(s) ativo(s)`
                    : 'Sem alertas rodando'}
                </span>

                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setActiveView('reports')}
                  >
                    Ver Relatório
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void handleOpenExternal(slot)}
                  >
                    <ExternalLink size={12} />
                    Janela Separada
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </section>
    );
  };

  const renderListRow = (slot: DeckSlot, compact = false) => {
    const game = state.games.find((g) => g.id === slot.gameId) ?? state.games[0];
    if (!game) return null;
    const account = game.accounts.find((a) => a.id === slot.accountId) ?? game.accounts[0];
    const powerMode: SlotPowerMode = slot.powerMode ?? 'eco';
    const powerInfo = POWER_META[powerMode];
    const isolation = resolveDefaultIsolationMode(slot, state.deckSlots, state.games);
    const runtime = runtimeBySlotId.get(slot.id);
    const isFocused = focusedSlot?.id === slot.id && state.deckLayout === 'focus';
    const recs = recommendHunts(state.sessions, 'balanced', game.id);
    const bestHunt = recs[0];

    return (
      <div
        key={slot.id}
        className={`deck-list-row ${isFocused ? 'focused' : ''} ${compact ? 'compact' : ''}`}
      >
        <div className="deck-list-main" onClick={() => handleFocusSlot(slot, 'focus')}>
          <span
            className={`slot-status-dot ${
              slot.connected ? `connected-${powerMode}` : 'offline'
            }`}
          />
          <span className="accent-dot" style={{ background: game.accentColor }} />
          <div className="deck-list-identity">
            <div className="deck-list-title">
              <strong>{game.name}</strong>
              <span className="deck-list-account">{account?.name ?? 'Main'}</span>
              <span className={`profile-chip ${isolation}`}>
                {isolation === 'isolated' ? 'Isolado' : 'Eco RAM'}
              </span>
              {slot.connected && (
                <span className={`badge-pill ${powerInfo.badgeClass}`}>{powerInfo.short}</span>
              )}
            </div>
            <div className="deck-list-sub">
              <span className="mono">{runtime?.currentUrl ?? getSlotUrl(slot, game)}</span>
              {!compact && bestHunt && (
                <span>
                  · Melhor Hunt: <strong>{bestHunt.aggregate.huntName}</strong> (
                  {formatCompactNumber(bestHunt.aggregate.avgXpPerHour)} XP/h)
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="deck-list-controls">
          {runtime && runtime.ramMb > 0 && (
            <span className="ram-chip mono">{Math.round(runtime.ramMb)} MB</span>
          )}

          <select
            className={`select power-select power-${powerMode}`}
            aria-label={`Energia ${game.name}`}
            value={powerMode}
            onChange={(e) => void handleChangePowerMode(slot, e.target.value as SlotPowerMode)}
          >
            <option value="normal">Normal</option>
            <option value="eco">Eco</option>
            <option value="ultra-eco">Ultra Eco</option>
            <option value="hibernated">Hibernar</option>
          </select>

          <button
            type="button"
            className={`btn btn-ghost btn-icon ${slot.muted ? 'muted-active' : ''}`}
            style={{ width: 26, height: 26 }}
            onClick={() => void handleToggleMute(slot)}
            title={slot.muted ? 'Ativar som' : 'Mutar'}
          >
            {slot.muted ? <VolumeX size={13} /> : <Volume2 size={13} />}
          </button>

          {slot.connected ? (
            <button
              type="button"
              className="btn btn-xs btn-danger"
              onClick={() => void handleDisconnectSlot(slot.id)}
              title="Desconectar e liberar RAM"
            >
              <PowerOff size={12} />
              {!compact && 'Desconectar'}
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-xs btn-emerald"
              onClick={() => void handleConnectSlot(slot, 'eco')}
              title="Conectar em Modo Economia"
            >
              <Power size={12} />
              {!compact && 'Conectar Eco'}
            </button>
          )}

          <button
            type="button"
            className="btn btn-xs btn-primary"
            onClick={() => handleFocusSlot(slot, 'focus')}
            title="Focar este jogo na tela principal"
          >
            <Maximize2 size={12} />
            Focar
          </button>
        </div>
      </div>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <header className="topbar">
        <div className="topbar-title-group">
          <h1>Deck Multi-Jogos</h1>
          <p>
            Conecte contas reais direto nos slots, alterne Grade/Lista e economize CPU e RAM
          </p>
        </div>

        <div className="topbar-actions">
          <div className="segmented" role="group" aria-label="Layout do Deck">
            {LAYOUT_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={state.deckLayout === opt.id ? 'active' : ''}
                onClick={() => setDeckLayout(opt.id)}
                title={opt.label}
              >
                {opt.id === 'list' ? (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <List size={12} />
                    {opt.shortLabel}
                  </span>
                ) : opt.id === 'focus' ? (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <PanelLeft size={12} />
                    {opt.shortLabel}
                  </span>
                ) : (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <LayoutGrid size={12} />
                    {opt.shortLabel}
                  </span>
                )}
              </button>
            ))}
          </div>

          <button
            type="button"
            className="btn btn-emerald"
            onClick={() => setShowConnectModal(true)}
          >
            <Globe size={14} />
            Conectar Jogo / URL
          </button>

          <button type="button" className="btn btn-primary" onClick={() => addDeckSlot()}>
            <Plus size={14} />
            Novo Slot
          </button>
        </div>
      </header>

      {/* Barra de Economia de CPU / RAM e Controle Global */}
      <div className="eco-command-bar">
        <div className="eco-metrics-group">
          <span className="eco-stat-pill">
            <Cpu size={13} color="var(--accent-cyan)" />
            {metrics ? (
              <>
                RAM Real: <strong className="mono">{Math.round(metrics.totalRamMb)} MB</strong>
                <span className="eco-stat-sub">
                  (Hub {Math.round(metrics.hubRamMb)} · Jogos {Math.round(metrics.gamesRamMb)} MB)
                </span>
              </>
            ) : (
              <>
                Runtime:{' '}
                <strong>
                  {desktopStatus.isTauri ? 'Desktop WebView2' : 'Modo Web (Preview)'}
                </strong>
              </>
            )}
          </span>

          <span className="eco-stat-pill">
            <strong>{connectedCount}</strong>/{state.deckSlots.length} conectada(s)
            {ecoSlotsCount > 0 && <span className="eco-dot-label emerald">· {ecoSlotsCount} Eco</span>}
            {hibernatedCount > 0 && (
              <span className="eco-dot-label violet">· {hibernatedCount} Hibernada(s)</span>
            )}
          </span>
        </div>

        <div className="eco-controls-group">
          <button
            type="button"
            className="btn btn-xs btn-emerald"
            onClick={() => void handleGlobalPower('eco')}
            title="Ativa Modo Economia (~5 FPS + Low RAM + Mudo) em todos os slots mantendo o farm ativo"
          >
            <Leaf size={12} />
            Eco Todos
          </button>

          <button
            type="button"
            className="btn btn-xs"
            onClick={() => void handleGlobalPower('ultra-eco')}
            title="Ativa Ultra Economia (~1 FPS + GPU mínima) em todos os slots"
          >
            <Zap size={12} />
            Ultra Eco
          </button>

          <button
            type="button"
            className="btn btn-xs"
            onClick={() => void handleGlobalPower('hibernated')}
            title="Hiberna todas as instâncias (0% CPU) preservando login"
          >
            <Moon size={12} />
            Hibernar Todos
          </button>

          <button
            type="button"
            className="btn btn-xs"
            onClick={() => void handleGlobalPower('normal')}
            title="Volta todos os slots para 60 FPS normal"
          >
            Normal
          </button>

          <button
            type="button"
            className="btn btn-xs btn-primary"
            onClick={() => void handleConnectAllVisible()}
            title="Conecta todos os slots visíveis já em Modo Economia"
          >
            <Power size={12} />
            Conectar Todos (Eco)
          </button>

          <label className="auto-eco-toggle" title="Quando um slot sai da tela (Lista ou outra aba), entra automaticamente em Eco (~5 FPS + Low RAM) e volta ao normal ao ser focado">
            <input
              type="checkbox"
              checked={autoEcoBg}
              onChange={(e) => setAutoEcoBackground(e.target.checked)}
            />
            <span>Auto-Eco 2º plano</span>
          </label>
        </div>
      </div>

      {/* Palco principal do Deck */}
      <div className="content-scroll deck-stage" ref={stageRef}>
        {state.deckLayout === 'list' ? (
          <div className="deck-list-container">
            <div className="deck-list-banner">
              <div>
                <strong>Modo Lista (Economia Máxima de GPU e CPU)</strong>
                <span>
                  As contas conectadas continuam farmando em 2º plano sem renderizar janelas na
                  tela. Clique em <strong>Focar</strong> em qualquer conta para abrir o jogo
                  instantaneamente.
                </span>
              </div>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() => setDeckLayout('2x2')}
              >
                <LayoutGrid size={13} />
                Voltar para Grade
              </button>
            </div>

            <div className="deck-list-rows">
              {orderedSlots.map((slot) => renderListRow(slot, false))}
            </div>
          </div>
        ) : state.deckLayout === 'focus' ? (
          <div className="deck-focus-split">
            <div className="deck-focus-stage">
              {focusedSlot ? renderSlotCard(focusedSlot) : null}
            </div>
            <aside className="deck-focus-sidebar" aria-label="Contas em segundo plano">
              <div className="deck-focus-sidebar-header">
                <span>Contas no Deck ({orderedSlots.length})</span>
                <button
                  type="button"
                  className="btn btn-xs"
                  onClick={() => setDeckLayout('list')}
                >
                  Ver Lista
                </button>
              </div>
              <div className="deck-focus-sidebar-list">
                {orderedSlots.map((slot) => renderListRow(slot, true))}
              </div>
            </aside>
          </div>
        ) : (
          <>
            <div className={`deck-grid layout-${state.deckLayout}`}>
              {visibleGridSlots.map((slot) => renderSlotCard(slot))}
            </div>

            {orderedSlots.length > currentLayout.maxVisible && (
              <div className="deck-overflow-bar">
                <span>
                  Mostrando {visibleGridSlots.length} de {orderedSlots.length} slots no layout{' '}
                  <strong>{currentLayout.label}</strong> (os outros slots conectados seguem
                  farmando em 2º plano).
                </span>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setDeckLayout('focus')}
                  >
                    Foco + Lista
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setDeckLayout('list')}
                  >
                    Ver Todos em Lista
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() => setDeckLayout('2x2')}
                  >
                    Grade 2x2
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Modal: Conectar qualquer Jogo / URL Real */}
      {showConnectModal && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Conectar jogo real">
          <div className="modal-card">
            <div className="card-header" style={{ marginBottom: 14 }}>
              <h2 className="card-title">
                <Globe size={16} color="var(--accent-cyan)" />
                Conectar Jogo / Conta Real em Novo Slot
              </h2>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setShowConnectModal(false)}
              >
                Fechar
              </button>
            </div>

            <form onSubmit={handleSubmitQuickConnect} className="stack-md">
              <div className="field-group">
                <label className="field-label" htmlFor="quick-game-url">
                  URL do Jogo (qualquer jogo web/idle)
                </label>
                <input
                  id="quick-game-url"
                  className="input mono"
                  placeholder="https://pokeidle.net ou https://www.milkywayidle.com"
                  value={customUrl}
                  onChange={(e) => setCustomUrl(e.target.value)}
                  required
                  autoFocus
                />
              </div>

              <div className="form-grid-2">
                <div className="field-group">
                  <label className="field-label" htmlFor="quick-game-name">
                    Nome do Jogo (opcional)
                  </label>
                  <input
                    id="quick-game-name"
                    className="input"
                    placeholder="Ex.: PokeIdle, IdleOn, Melvor..."
                    value={customName}
                    onChange={(e) => setCustomName(e.target.value)}
                  />
                </div>

                <div className="field-group">
                  <label className="field-label" htmlFor="quick-acc-name">
                    Nome da Conta / Perfil
                  </label>
                  <input
                    id="quick-acc-name"
                    className="input"
                    placeholder="Ex.: Conta Main, Alt #2"
                    value={customAccount}
                    onChange={(e) => setCustomAccount(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="form-grid-2">
                <div className="field-group">
                  <label className="field-label" htmlFor="quick-isolation">
                    Perfil de Sessão (RAM vs Multi-Conta)
                  </label>
                  <select
                    id="quick-isolation"
                    className="select"
                    value={customIsolation}
                    onChange={(e) => setCustomIsolation(e.target.value as SlotIsolationMode)}
                  >
                    <option value="shared">
                      Compartilhado (Economiza RAM entre jogos diferentes)
                    </option>
                    <option value="isolated">
                      Isolado Exclusivo (Cookies 100% separados p/ multi-conta)
                    </option>
                  </select>
                </div>

                <div className="field-group">
                  <label className="field-label" htmlFor="quick-power">
                    Modo de Energia Inicial
                  </label>
                  <select
                    id="quick-power"
                    className="select"
                    value={customPower}
                    onChange={(e) => setCustomPower(e.target.value as SlotPowerMode)}
                  >
                    <option value="normal">Normal (60 FPS)</option>
                    <option value="eco">Eco (~5 FPS · Recomendado p/ vários idles)</option>
                    <option value="ultra-eco">Ultra Eco (~1 FPS · Mín. GPU)</option>
                  </select>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
                <button
                  type="button"
                  className="btn"
                  onClick={() => setShowConnectModal(false)}
                >
                  Cancelar
                </button>
                <button type="submit" className="btn btn-primary">
                  <Power size={14} />
                  Criar e Conectar no Slot
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Nova Conta Rápida em Jogo Existente */}
      {quickAccountModalGameId && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Nova conta">
          <div className="modal-card" style={{ maxWidth: 440 }}>
            <div className="card-header" style={{ marginBottom: 12 }}>
              <h2 className="card-title">
                <UserPlus size={16} color="var(--accent-emerald)" />
                Nova Conta Isolada
              </h2>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setQuickAccountModalGameId(null)}
              >
                Fechar
              </button>
            </div>
            <form onSubmit={handleSubmitQuickAccount} className="stack-md">
              <div className="field-group">
                <label className="field-label" htmlFor="quick-new-acc-name">
                  Nome da Conta
                </label>
                <input
                  id="quick-new-acc-name"
                  className="input"
                  placeholder="Ex.: Alt Shiny Farm"
                  value={newAccName}
                  onChange={(e) => setNewAccName(e.target.value)}
                  required
                  autoFocus
                />
              </div>
              <div className="form-grid-2">
                <div className="field-group">
                  <label className="field-label" htmlFor="quick-new-acc-tag">
                    Tag
                  </label>
                  <input
                    id="quick-new-acc-tag"
                    className="input"
                    placeholder="Alt #2"
                    value={newAccTag}
                    onChange={(e) => setNewAccTag(e.target.value)}
                  />
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="quick-new-acc-server">
                    Servidor (opcional)
                  </label>
                  <input
                    id="quick-new-acc-server"
                    className="input"
                    placeholder="Global / BR1"
                    value={newAccServer}
                    onChange={(e) => setNewAccServer(e.target.value)}
                  />
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button
                  type="button"
                  className="btn"
                  onClick={() => setQuickAccountModalGameId(null)}
                >
                  Cancelar
                </button>
                <button type="submit" className="btn btn-emerald">
                  Salvar Conta
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
