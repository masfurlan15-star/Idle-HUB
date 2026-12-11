import { describe, expect, it } from 'vitest';
import { createSeedState } from '../storage/hubStorage';
import {
  applyAddHuntSession,
  applyOpenGameInDeck,
  applyQuickConnectCustomGame,
  applyRemoveAccountFromGame,
  applyRemoveGame,
  applySetAllSlotsPowerMode,
  tickAlertTimers
} from './HubContext';
import type { ActiveHuntTracker, HuntSession } from '../types/hub';

function makeTracker(gameId: string, accountId: string): ActiveHuntTracker {
  return {
    id: 'trk-test',
    gameId,
    accountId,
    huntName: 'Cerulean Cave B1F',
    buildTag: 'Gengar Sweep',
    startedAtMs: 1_700_000_000_000,
    accumulatedSec: 300,
    running: true,
    initialXp: 0,
    initialCurrency: 0,
    initialKills: 0
  };
}

function makeSession(gameId: string, accountId: string): HuntSession {
  return {
    id: 'sess-manual-1',
    gameId,
    accountId,
    huntName: 'Volcanic Cave (Dungeon)',
    buildTag: 'Mage',
    startedAt: '2026-12-11T12:00:00.000Z',
    durationSec: 3600,
    xpGain: 250000,
    currencyGain: 80000,
    supplyCost: 10000,
    dropValue: 15000,
    kills: 400,
    rareDropsCount: 1,
    rareDropsNote: 'Ring',
    notes: ''
  };
}

function getVisibleDeckSlots(state: ReturnType<typeof createSeedState>, maxVisible: number) {
  return [...state.deckSlots]
    .sort((a, b) => Number(b.pinned) - Number(a.pinned))
    .slice(0, maxVisible);
}

describe('HubContext state transitions', () => {
  it('preserva activeTracker ao salvar sessão manual e limpa quando clearActiveTracker=true', () => {
    const seed = createSeedState();
    const stateWithTracker = {
      ...seed,
      activeTracker: makeTracker('pokeidle', 'poke-main')
    };

    const afterManual = applyAddHuntSession(
      stateWithTracker,
      makeSession('melvor-idle', 'melvor-main'),
      false
    );
    expect(afterManual.activeTracker).toEqual(stateWithTracker.activeTracker);
    expect(afterManual.sessions[0].id).toBe('sess-manual-1');

    const afterTrackerFinish = applyAddHuntSession(
      stateWithTracker,
      makeSession('pokeidle', 'poke-main'),
      true
    );
    expect(afterTrackerFinish.activeTracker).toBeNull();
  });

  it('garante que openGameInDeck torne visível slot existente e novo mesmo com slots fixados', () => {
    const seed = createSeedState(); // deckLayout: '2x1', slot-1 pinned, slot-3 milkyway-idle
    const afterExisting = applyOpenGameInDeck(seed, 'milkyway-idle');
    expect(afterExisting.activeView).toBe('deck');
    const visible2x1 = getVisibleDeckSlots(afterExisting, 2);
    expect(visible2x1.some((s) => s.gameId === 'milkyway-idle')).toBe(true);

    // Com 2 slots já fixados em 2x1, abrir um jogo novo deve fixá-lo no topo para ficar visível
    const allPinned = {
      ...seed,
      deckSlots: seed.deckSlots.map((s, idx) => (idx < 2 ? { ...s, pinned: true } : s))
    };
    const afterNew = applyOpenGameInDeck(allPinned, 'idlemmo');
    const visibleAfterNew = getVisibleDeckSlots(afterNew, 2);
    expect(visibleAfterNew[0].gameId).toBe('idlemmo');
  });

  it('limpa activeTracker ao remover o jogo do tracker, mas preserva tracker de outro jogo', () => {
    const seed = createSeedState();
    const withIdlemmoTracker = {
      ...seed,
      activeTracker: makeTracker('idlemmo', 'immo-main')
    };

    const afterRemovingTracked = applyRemoveGame(withIdlemmoTracker, 'idlemmo');
    expect(afterRemovingTracked.activeTracker).toBeNull();

    const afterRemovingOther = applyRemoveGame(withIdlemmoTracker, 'pokeclicker');
    expect(afterRemovingOther.activeTracker).toEqual(withIdlemmoTracker.activeTracker);
  });

  it('tickAlertTimers é puro e retorna alertas disparados sem efeitos colaterais', () => {
    const seed = createSeedState();
    const alerts = [
      {
        ...seed.alerts[0],
        running: true,
        remainingSec: 1,
        intervalSec: 600,
        triggeredCount: 2,
        soundEnabled: true
      }
    ];
    const nowIso = '2026-12-11T12:00:00.000Z';
    const first = tickAlertTimers(alerts, nowIso);
    const second = tickAlertTimers(alerts, nowIso);

    expect(first).toEqual(second);
    expect(first.changed).toBe(true);
    expect(first.shouldBeep).toBe(true);
    expect(first.triggeredTitles).toEqual([alerts[0].title]);
    expect(first.nextAlerts[0].remainingSec).toBe(600);
    expect(first.nextAlerts[0].triggeredCount).toBe(3);
    expect(first.nextAlerts[0].lastTriggeredAt).toBe(nowIso);
  });

  it('applySetAllSlotsPowerMode aplica modo economia/hibernação e silencia slots automaticamente', () => {
    const seed = createSeedState();
    const afterEco = applySetAllSlotsPowerMode(seed, 'eco');
    expect(afterEco.deckSlots.every((s) => s.powerMode === 'eco')).toBe(true);
    expect(afterEco.deckSlots.every((s) => s.muted === true)).toBe(true);

    const afterHibernated = applySetAllSlotsPowerMode(afterEco, 'hibernated');
    expect(afterHibernated.deckSlots.every((s) => s.powerMode === 'hibernated')).toBe(true);
  });

  it('applyOpenGameInDeck sai do modo list para focus e conecta o slot selecionado', () => {
    const seed = { ...createSeedState(), deckLayout: 'list' as const };
    const afterOpen = applyOpenGameInDeck(seed, 'milkyway-idle');
    expect(afterOpen.deckLayout).toBe('focus');
    expect(afterOpen.activeView).toBe('deck');
    expect(afterOpen.deckSlots[0].gameId).toBe('milkyway-idle');
    expect(afterOpen.deckSlots[0].connected).toBe(true);
    expect(afterOpen.deckSlots[0].mode).toBe('embed');
    expect(afterOpen.focusedSlotId).toBe(afterOpen.deckSlots[0].id);
  });

  it('applyQuickConnectCustomGame fixa o novo slot quando todos os espaços visíveis já estão fixados e sai de list', () => {
    const seed = createSeedState();
    const allPinned = {
      ...seed,
      deckLayout: '2x1' as const,
      deckSlots: seed.deckSlots.map((s, idx) => (idx < 2 ? { ...s, pinned: true } : s))
    };

    const afterConnect = applyQuickConnectCustomGame(allPinned, {
      slotId: 'slot-custom-1',
      nowSuffix: 'abc',
      cleanName: 'IdleOn Real',
      normalizedUrl: 'https://www.legendsofidleon.com/',
      cleanAccount: 'Conta Principal',
      isolationMode: 'isolated',
      powerMode: 'eco'
    });

    const visible2x1 = getVisibleDeckSlots(afterConnect, 2);
    expect(visible2x1[0].id).toBe('slot-custom-1');
    expect(visible2x1[0].pinned).toBe(true);
    expect(visible2x1[0].connected).toBe(true);
    expect(visible2x1[0].muted).toBe(true);

    const fromList = applyQuickConnectCustomGame(
      { ...seed, deckLayout: 'list' as const },
      {
        slotId: 'slot-custom-2',
        nowSuffix: 'def',
        cleanName: 'PokeIdle',
        normalizedUrl: 'https://pokeidle.net/',
        cleanAccount: 'Alt Farm',
        isolationMode: 'isolated',
        powerMode: 'normal'
      }
    );
    expect(fromList.deckLayout).toBe('focus');
    expect(fromList.focusedSlotId).toBe('slot-custom-2');
    expect(fromList.deckSlots[0].muted).toBe(false);
  });

  it('applyRemoveGame e applyRemoveAccountFromGame desconectam e limpam slots afetados', () => {
    const seed = createSeedState();
    const withConnectedSlot = {
      ...seed,
      deckSlots: seed.deckSlots.map((s, idx) =>
        idx === 0
          ? {
              ...s,
              gameId: 'pokeidle',
              accountId: 'poke-alt',
              connected: true,
              mode: 'embed' as const,
              currentUrl: 'https://pokeidle.net/route-1',
              isolationMode: 'isolated' as const
            }
          : s
      )
    };

    const afterRemoveAcc = applyRemoveAccountFromGame(withConnectedSlot, 'pokeidle', 'poke-alt');
    expect(afterRemoveAcc.deckSlots[0].accountId).toBe('poke-main');
    expect(afterRemoveAcc.deckSlots[0].connected).toBe(false);
    expect(afterRemoveAcc.deckSlots[0].mode).toBe('monitor');
    expect(afterRemoveAcc.deckSlots[0].isolationMode).toBeUndefined();

    const afterRemoveGame = applyRemoveGame(withConnectedSlot, 'pokeidle');
    const fallbackGame = afterRemoveGame.games[0];
    expect(afterRemoveGame.deckSlots[0].gameId).toBe(fallbackGame.id);
    expect(afterRemoveGame.deckSlots[0].currentUrl).toBe(fallbackGame.url);
    expect(afterRemoveGame.deckSlots[0].connected).toBe(false);
    expect(afterRemoveGame.deckSlots[0].mode).toBe('monitor');
    expect(afterRemoveGame.deckSlots[0].isolationMode).toBeUndefined();
  });
});
