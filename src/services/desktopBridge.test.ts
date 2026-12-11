import { describe, expect, it } from 'vitest';
import { createSeedState } from '../storage/hubStorage';
import { normalizeSlotUrl, resolveDefaultIsolationMode } from './desktopBridge';

describe('desktopBridge helpers', () => {
  it('normaliza URLs válidas e rejeita esquemas inseguros ou vazios', () => {
    expect(normalizeSlotUrl('pokeidle.net')).toBe('https://pokeidle.net/');
    expect(normalizeSlotUrl('https://www.milkywayidle.com/game')).toBe(
      'https://www.milkywayidle.com/game'
    );
    expect(normalizeSlotUrl('http://localhost:3000/play')).toBe('http://localhost:3000/play');
    expect(normalizeSlotUrl('')).toBeNull();
    expect(normalizeSlotUrl('javascript:alert(1)')).toBeNull();
    expect(normalizeSlotUrl('apenas-texto')).toBeNull();
  });

  it('usa perfil compartilhado para 1ª conta e isola automaticamente 2ª conta ou slot duplicado do mesmo jogo', () => {
    const seed = createSeedState();
    const pokeMainSlot = { id: 'slot-a', gameId: 'pokeidle', accountId: 'poke-main' };
    const pokeAltSlot = { id: 'slot-b', gameId: 'pokeidle', accountId: 'poke-alt' };
    const melvorMainSlot = { id: 'slot-c', gameId: 'melvor-idle', accountId: 'melvor-main' };

    // Jogos diferentes nas contas principais compartilham processo (economiza RAM)
    expect(
      resolveDefaultIsolationMode(pokeMainSlot, [pokeMainSlot, melvorMainSlot], seed.games)
    ).toBe('shared');
    expect(
      resolveDefaultIsolationMode(melvorMainSlot, [pokeMainSlot, melvorMainSlot], seed.games)
    ).toBe('shared');

    // Conta secundária do mesmo jogo isola automaticamente para não misturar cookies
    expect(
      resolveDefaultIsolationMode(pokeAltSlot, [pokeMainSlot, pokeAltSlot], seed.games)
    ).toBe('isolated');

    // Override manual sempre prevalece
    expect(
      resolveDefaultIsolationMode(
        { ...pokeMainSlot, isolationMode: 'isolated' },
        [pokeMainSlot],
        seed.games
      )
    ).toBe('isolated');
  });
});
