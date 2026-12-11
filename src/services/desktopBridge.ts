import type { DeckSlot, GameDefinition, SlotIsolationMode, SlotPowerMode } from '../types/hub';

export interface DesktopRuntimeStatus {
  isTauri: boolean;
  runtime: string;
  isolatedProfilesSupported: boolean;
  embeddedSlotsSupported: boolean;
  openGameWindows: string[];
  connectedSlots: string[];
}

export interface SlotRuntimeInfo {
  slotId: string;
  label: string;
  profileKey: string;
  currentUrl: string;
  powerMode: SlotPowerMode;
  effectivePowerMode: SlotPowerMode;
  muted: boolean;
  zoom: number;
  visible: boolean;
  hibernated: boolean;
  browserPid: number;
  ramMb: number;
}

export interface RuntimeMetricsResponse {
  totalRamMb: number;
  hubRamMb: number;
  gamesRamMb: number;
  activeCount: number;
  ecoCount: number;
  hibernatedCount: number;
  slots: SlotRuntimeInfo[];
}

export interface SlotBoundsSync {
  slotId: string;
  x: number;
  y: number;
  width: number;
  height: number;
  visible: boolean;
}

export interface ConnectEmbeddedSlotParams {
  slotId: string;
  gameId: string;
  accountId: string;
  url: string;
  isolationMode: SlotIsolationMode;
  powerMode: SlotPowerMode;
  muted: boolean;
  zoom: number;
  x: number;
  y: number;
  width: number;
  height: number;
  visible: boolean;
}

interface TauriCore {
  invoke: <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
}

function getTauriInvoke(): TauriCore['invoke'] | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    __TAURI__?: { core?: TauriCore };
    __TAURI_INTERNALS__?: { invoke?: TauriCore['invoke'] };
  };
  if (win.__TAURI__?.core?.invoke) return win.__TAURI__.core.invoke;
  if (win.__TAURI_INTERNALS__?.invoke) return win.__TAURI_INTERNALS__.invoke;
  return null;
}

export function isTauriDesktop(): boolean {
  return getTauriInvoke() !== null;
}

export function normalizeSlotUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (!parsed.hostname || !parsed.hostname.includes('.')) {
      if (parsed.hostname !== 'localhost' && parsed.hostname !== '127.0.0.1') {
        return null;
      }
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Escolhe o perfil ideal para economizar RAM sem misturar multi-contas:
 * - 1ª conta de um jogo sem outro slot no mesmo jogo -> 'shared' (compartilha processo GPU/Network do WebView2)
 * - 2ª+ conta do mesmo jogo ou múltiplos slots no mesmo jogo -> 'isolated' (cookies 100% independentes)
 */
export function resolveDefaultIsolationMode(
  slot: Pick<DeckSlot, 'id' | 'gameId' | 'accountId' | 'isolationMode'>,
  allSlots: Array<Pick<DeckSlot, 'id' | 'gameId' | 'accountId'>>,
  games: GameDefinition[]
): SlotIsolationMode {
  if (slot.isolationMode === 'shared' || slot.isolationMode === 'isolated') {
    return slot.isolationMode;
  }
  const game = games.find((g) => g.id === slot.gameId);
  const isSecondaryAccount =
    game !== undefined && game.accounts.length > 0 && game.accounts[0].id !== slot.accountId;
  if (isSecondaryAccount) {
    return 'isolated';
  }
  const sameGameSlots = allSlots.filter((s) => s.gameId === slot.gameId);
  if (sameGameSlots.length > 1 && sameGameSlots[0]?.id !== slot.id) {
    return 'isolated';
  }
  return 'shared';
}

export async function getDesktopRuntimeStatus(): Promise<DesktopRuntimeStatus> {
  const invoke = getTauriInvoke();
  if (!invoke) {
    return {
      isTauri: false,
      runtime: 'web-browser-pwa',
      isolatedProfilesSupported: false,
      embeddedSlotsSupported: false,
      openGameWindows: [],
      connectedSlots: []
    };
  }

  try {
    const status = await invoke<{
      runtime: string;
      isolatedProfilesSupported: boolean;
      embeddedSlotsSupported?: boolean;
      openGameWindows: string[];
      connectedSlots?: string[];
    }>('get_desktop_status');
    return {
      isTauri: true,
      runtime: status.runtime,
      isolatedProfilesSupported: status.isolatedProfilesSupported,
      embeddedSlotsSupported: status.embeddedSlotsSupported ?? true,
      openGameWindows: status.openGameWindows ?? [],
      connectedSlots: status.connectedSlots ?? []
    };
  } catch {
    return {
      isTauri: true,
      runtime: 'tauri-v2-webview2',
      isolatedProfilesSupported: true,
      embeddedSlotsSupported: true,
      openGameWindows: [],
      connectedSlots: []
    };
  }
}

export async function connectEmbeddedSlot(
  params: ConnectEmbeddedSlotParams
): Promise<{ ok: boolean; info?: SlotRuntimeInfo; error?: string }> {
  const invoke = getTauriInvoke();
  if (!invoke) {
    return { ok: false, error: 'Navegador nativo embutido disponível apenas no app desktop.' };
  }
  try {
    const info = await invoke<SlotRuntimeInfo>('connect_embedded_slot', { payload: params });
    return { ok: true, info };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err)
    };
  }
}

export async function syncEmbeddedSlots(
  items: SlotBoundsSync[],
  autoEcoHidden: boolean
): Promise<void> {
  const invoke = getTauriInvoke();
  if (!invoke) return;
  try {
    await invoke('sync_embedded_slots', { items, autoEcoHidden });
  } catch {
    // Ignora falhas transitórias durante resize/unmount
  }
}

export async function hideAllEmbeddedSlots(autoEcoHidden: boolean): Promise<void> {
  const invoke = getTauriInvoke();
  if (!invoke) return;
  try {
    await invoke('hide_all_embedded_slots', { autoEcoHidden });
  } catch {
    // noop
  }
}

export async function navigateEmbeddedSlot(
  slotId: string,
  url: string
): Promise<{ ok: boolean; resolvedUrl?: string; error?: string }> {
  const invoke = getTauriInvoke();
  if (!invoke) return { ok: false, error: 'Disponível no app desktop.' };
  try {
    const resolvedUrl = await invoke<string>('navigate_embedded_slot', { slotId, url });
    return { ok: true, resolvedUrl };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function runSlotBrowserAction(
  slotId: string,
  action: 'back' | 'forward' | 'reload' | 'stop'
): Promise<boolean> {
  const invoke = getTauriInvoke();
  if (!invoke) return false;
  try {
    await invoke('slot_browser_action', { slotId, action });
    return true;
  } catch {
    return false;
  }
}

export async function setSlotPowerModeNative(
  slotId: string,
  powerMode: SlotPowerMode,
  shouldShow: boolean,
  muted?: boolean
): Promise<boolean> {
  const invoke = getTauriInvoke();
  if (!invoke) return false;
  try {
    await invoke('set_slot_power_mode', { slotId, powerMode, shouldShow, muted });
    return true;
  } catch {
    return false;
  }
}

export async function setSlotAudioMuteNative(slotId: string, muted: boolean): Promise<boolean> {
  const invoke = getTauriInvoke();
  if (!invoke) return false;
  try {
    await invoke('set_slot_audio_mute', { slotId, muted });
    return true;
  } catch {
    return false;
  }
}

export async function setSlotZoomNative(slotId: string, zoom: number): Promise<boolean> {
  const invoke = getTauriInvoke();
  if (!invoke) return false;
  try {
    await invoke('set_slot_zoom', { slotId, zoom });
    return true;
  } catch {
    return false;
  }
}

export async function disconnectEmbeddedSlot(slotId: string): Promise<boolean> {
  const invoke = getTauriInvoke();
  if (!invoke) return false;
  try {
    return await invoke<boolean>('disconnect_embedded_slot', { slotId });
  } catch {
    return false;
  }
}

export async function getDesktopRuntimeMetrics(): Promise<RuntimeMetricsResponse | null> {
  const invoke = getTauriInvoke();
  if (!invoke) return null;
  try {
    return await invoke<RuntimeMetricsResponse>('get_runtime_metrics');
  } catch {
    return null;
  }
}

export async function launchGameWindow(params: {
  gameId: string;
  accountId: string;
  title: string;
  url: string;
  isolationMode?: SlotIsolationMode;
  slotId?: string;
}): Promise<{ mode: 'tauri-isolated' | 'browser-tab'; windowLabel?: string; error?: string }> {
  const invoke = getTauriInvoke();
  if (invoke) {
    try {
      const label = await invoke<string>('open_isolated_game_window', {
        gameId: params.gameId,
        accountId: params.accountId,
        title: params.title,
        url: params.url,
        isolationMode: params.isolationMode ?? 'isolated',
        slotId: params.slotId ?? null
      });
      return { mode: 'tauri-isolated', windowLabel: label };
    } catch (err) {
      return {
        mode: 'tauri-isolated',
        error: err instanceof Error ? err.message : 'Falha ao abrir WebView isolada.'
      };
    }
  }

  if (typeof window !== 'undefined') {
    window.open(params.url, `idlehub-${params.gameId}-${params.accountId}`, 'noopener,noreferrer');
  }
  return { mode: 'browser-tab' };
}
