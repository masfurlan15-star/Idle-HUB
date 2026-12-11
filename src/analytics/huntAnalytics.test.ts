import { describe, expect, it } from 'vitest';
import {
  aggregateHunts,
  calculateSnapshotDelta,
  computeSessionMetrics,
  estimateHoursToGoal,
  exportSessionsToCsv,
  formatCompactNumber,
  formatDuration,
  recommendHunts
} from './huntAnalytics';
import type { HuntSession } from '../types/hub';

const sampleSessions: HuntSession[] = [
  {
    id: 's1',
    gameId: 'pokeidle',
    accountId: 'acc-1',
    huntName: 'Cerulean Cave',
    buildTag: 'Gengar',
    startedAt: '2026-12-10T10:00:00.000Z',
    durationSec: 3600,
    xpGain: 200_000,
    currencyGain: 80_000,
    supplyCost: 10_000,
    dropValue: 30_000,
    kills: 600,
    rareDropsCount: 2,
    rareDropsNote: 'Shiny',
    notes: ''
  },
  {
    id: 's2',
    gameId: 'pokeidle',
    accountId: 'acc-1',
    huntName: 'Mt. Silver',
    buildTag: 'Tank',
    startedAt: '2026-12-10T12:00:00.000Z',
    durationSec: 3600,
    xpGain: 320_000,
    currencyGain: 25_000,
    supplyCost: 45_000,
    dropValue: 5_000,
    kills: 350,
    rareDropsCount: 0,
    rareDropsNote: '',
    notes: ''
  },
  {
    id: 's3',
    gameId: 'pokeidle',
    accountId: 'acc-1',
    huntName: 'Victory Road',
    buildTag: 'AoE',
    startedAt: '2026-12-10T14:00:00.000Z',
    durationSec: 1800,
    xpGain: 75_000,
    currencyGain: 40_000,
    supplyCost: 2_000,
    dropValue: 12_000,
    kills: 700,
    rareDropsCount: 1,
    rareDropsNote: 'Stone',
    notes: 'Rota rápida, "teste"'
  }
];

describe('huntAnalytics', () => {
  it('calcula métricas por hora e lucro líquido corretamente', () => {
    const metrics = computeSessionMetrics(sampleSessions[0]);
    expect(metrics.hours).toBe(1);
    expect(metrics.xpPerHour).toBe(200_000);
    expect(metrics.netProfit).toBe(100_000);
    expect(metrics.netProfitPerHour).toBe(100_000);
    expect(metrics.killsPerHour).toBe(600);
    expect(metrics.xpPerKill).toBeCloseTo(333.33, 1);
  });

  it('trata duração zero sem dividir por zero', () => {
    const metrics = computeSessionMetrics({
      durationSec: 0,
      xpGain: 500,
      currencyGain: 100,
      supplyCost: 50,
      dropValue: 0,
      kills: 10,
      rareDropsCount: 0
    });
    expect(metrics.xpPerHour).toBe(0);
    expect(metrics.netProfitPerHour).toBe(0);
    expect(metrics.netProfit).toBe(50);
    expect(metrics.xpPerKill).toBe(50);
  });

  it('calcula delta entre snapshot inicial e final com piso zero', () => {
    expect(calculateSnapshotDelta(120_000, 195_500)).toBe(75_500);
    expect(calculateSnapshotDelta(500, 200)).toBe(0);
  });

  it('ranqueia corretamente conforme objetivo escolhido (xp, profit, kills, balanced)', () => {
    const byXp = recommendHunts(sampleSessions, 'xp', 'pokeidle');
    expect(byXp[0].aggregate.huntName).toBe('Mt. Silver');

    const byProfit = recommendHunts(sampleSessions, 'profit', 'pokeidle');
    expect(byProfit[0].aggregate.huntName).toBe('Cerulean Cave');
    expect(byProfit[byProfit.length - 1].aggregate.huntName).toBe('Mt. Silver');
    expect(byProfit[byProfit.length - 1].rationale).toContain('prejuízo');

    const byKills = recommendHunts(sampleSessions, 'kills', 'pokeidle');
    expect(byKills[0].aggregate.huntName).toBe('Victory Road');
    expect(byKills[0].aggregate.avgKillsPerHour).toBe(1400);

    const balanced = recommendHunts(sampleSessions, 'balanced', 'pokeidle');
    expect(balanced[0].rank).toBe(1);
    expect(balanced[0].aggregate.huntName).toBe('Cerulean Cave');
  });

  it('agrega múltiplas sessões da mesma hunt ponderando pela duração real', () => {
    const extra: HuntSession = {
      ...sampleSessions[0],
      id: 's1b',
      durationSec: 7200,
      xpGain: 460_000,
      currencyGain: 160_000,
      supplyCost: 20_000,
      dropValue: 60_000,
      kills: 1200
    };
    const aggs = aggregateHunts([sampleSessions[0], extra]);
    expect(aggs).toHaveLength(1);
    expect(aggs[0].sessionsCount).toBe(2);
    expect(aggs[0].totalDurationSec).toBe(10_800);
    expect(aggs[0].avgXpPerHour).toBeCloseTo(220_000, 0);
  });

  it('projeta tempo até meta e trata taxa inválida', () => {
    expect(estimateHoursToGoal(500_000, 250_000)).toBe(2);
    expect(estimateHoursToGoal(0, 100_000)).toBe(0);
    expect(estimateHoursToGoal(100_000, 0)).toBeNull();
    expect(estimateHoursToGoal(100_000, -50)).toBeNull();
  });

  it('formata números, durações e exporta CSV com escape de aspas', () => {
    expect(formatCompactNumber(1_250_000)).toBe('1.25M');
    expect(formatCompactNumber(42_500)).toBe('42.5k');
    expect(formatDuration(5400)).toBe('1h 30m');

    const csv = exportSessionsToCsv(sampleSessions);
    const lines = csv.split('\n');
    expect(lines).toHaveLength(4);
    expect(lines[0]).toContain('netProfitPerHour');
    expect(lines[3]).toContain('"Rota rápida, ""teste"""');
  });
});
