import { describe, expect, it } from 'vitest';
import {
  buildGameDefinition,
  getAdapterById,
  parseGenericTelemetryText,
  validateGameUrl
} from './registry';

describe('adapters registry', () => {
  it('faz parse de logs em texto compacto com sufixos k/m', () => {
    const parsed = parseGenericTelemetryText(
      'xp: 185.5k | gold: 42k | kills: 640 | cost: 6k | loot: 18k | shiny: 2'
    );
    expect(parsed).toEqual({
      xpGain: 185_500,
      currencyGain: 42_000,
      kills: 640,
      supplyCost: 6_000,
      dropValue: 18_000,
      rareDropsCount: 2
    });
  });

  it('faz parse de JSON de telemetria', () => {
    const parsed = parseGenericTelemetryText('{"xp": 90000, "coins": 12000, "kills": 300}');
    expect(parsed).toEqual({
      xpGain: 90_000,
      currencyGain: 12_000,
      kills: 300
    });
  });

  it('retorna null para texto inválido ou vazio', () => {
    expect(parseGenericTelemetryText('')).toBeNull();
    expect(parseGenericTelemetryText('texto qualquer sem métricas')).toBeNull();
  });

  it('valida e normaliza URLs de jogos com segurança', () => {
    expect(validateGameUrl('pokeidle.net').normalizedUrl).toBe('https://pokeidle.net/');
    expect(validateGameUrl('javascript:alert(1)').valid).toBe(false);
    expect(validateGameUrl('').valid).toBe(false);
  });

  it('cria definição de jogo customizado com fallback de adaptador genérico', () => {
    const res = buildGameDefinition({
      name: 'FarmRPG',
      url: 'farmrpg.com',
      category: 'Incremental',
      adapterId: 'nao-existe',
      accentColor: '#38bdf8',
      currencyLabel: 'Silver',
      killUnitLabel: 'Explores',
      status: 'testing',
      accountName: 'Conta Principal',
      knownHuntsText: 'Whispering Creek, Ember Lagoon',
      notes: 'Testando farm de stamina'
    });

    expect(res.error).toBeUndefined();
    expect(res.game?.adapterId).toBe('generic');
    expect(res.game?.url).toBe('https://farmrpg.com/');
    expect(res.game?.knownHunts).toEqual(['Whispering Creek', 'Ember Lagoon']);
    expect(getAdapterById('pokeidle').name).toContain('PokeIdle');
  });
});
