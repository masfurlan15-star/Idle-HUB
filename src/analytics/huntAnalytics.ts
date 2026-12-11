import type {
  HuntAggregate,
  HuntObjective,
  HuntRecommendation,
  HuntSession,
  HuntSessionMetrics
} from '../types/hub';

export function computeSessionMetrics(session: Pick<
  HuntSession,
  'durationSec' | 'xpGain' | 'currencyGain' | 'supplyCost' | 'dropValue' | 'kills' | 'rareDropsCount'
>): HuntSessionMetrics {
  const safeDuration = Math.max(0, session.durationSec);
  const hours = safeDuration / 3600;
  const netProfit = session.currencyGain + session.dropValue - session.supplyCost;

  if (hours <= 0) {
    return {
      hours: 0,
      xpPerHour: 0,
      grossCurrencyPerHour: 0,
      costPerHour: 0,
      netProfit,
      netProfitPerHour: 0,
      killsPerHour: 0,
      xpPerKill: session.kills > 0 ? session.xpGain / session.kills : 0,
      dropsPerHour: 0
    };
  }

  return {
    hours,
    xpPerHour: session.xpGain / hours,
    grossCurrencyPerHour: (session.currencyGain + session.dropValue) / hours,
    costPerHour: session.supplyCost / hours,
    netProfit,
    netProfitPerHour: netProfit / hours,
    killsPerHour: session.kills / hours,
    xpPerKill: session.kills > 0 ? session.xpGain / session.kills : 0,
    dropsPerHour: session.rareDropsCount / hours
  };
}

export function calculateSnapshotDelta(startValue: number, endValue: number): number {
  if (!Number.isFinite(startValue) || !Number.isFinite(endValue)) return 0;
  return Math.max(0, endValue - startValue);
}

function computeConsistency(values: number[]): number {
  if (values.length <= 1) return 100;
  const mean = values.reduce((acc, v) => acc + v, 0) / values.length;
  if (mean <= 0) return 100;
  const variance = values.reduce((acc, v) => acc + (v - mean) ** 2, 0) / values.length;
  const cv = Math.sqrt(variance) / mean;
  return Math.max(0, Math.min(100, Math.round((1 - Math.min(cv, 1)) * 100)));
}

export function aggregateHunts(sessions: HuntSession[]): HuntAggregate[] {
  const grouped = new Map<string, HuntSession[]>();

  for (const session of sessions) {
    if (session.durationSec <= 0) continue;
    const key = `${session.gameId}::${session.huntName.trim().toLowerCase()}`;
    const bucket = grouped.get(key) ?? [];
    bucket.push(session);
    grouped.set(key, bucket);
  }

  const aggregates: HuntAggregate[] = [];

  for (const bucket of grouped.values()) {
    let totalDurationSec = 0;
    let totalXp = 0;
    let totalGross = 0;
    let totalCost = 0;
    let totalNet = 0;
    let totalKills = 0;
    let totalDrops = 0;
    let bestXpPerHour = 0;
    let bestNetProfitPerHour = -Infinity;
    let lastPlayedAt = '';
    const xpRates: number[] = [];
    const buildCounts = new Map<string, number>();

    for (const s of bucket) {
      const m = computeSessionMetrics(s);
      totalDurationSec += s.durationSec;
      totalXp += s.xpGain;
      totalGross += s.currencyGain + s.dropValue;
      totalCost += s.supplyCost;
      totalNet += m.netProfit;
      totalKills += s.kills;
      totalDrops += s.rareDropsCount;
      if (m.xpPerHour > bestXpPerHour) bestXpPerHour = m.xpPerHour;
      if (m.netProfitPerHour > bestNetProfitPerHour) bestNetProfitPerHour = m.netProfitPerHour;
      if (s.startedAt > lastPlayedAt) lastPlayedAt = s.startedAt;
      xpRates.push(m.xpPerHour);
      const tag = s.buildTag.trim() || 'Padrão';
      buildCounts.set(tag, (buildCounts.get(tag) ?? 0) + 1);
    }

    const totalHours = totalDurationSec / 3600;
    const topBuildTag =
      [...buildCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'Padrão';

    aggregates.push({
      huntName: bucket[0].huntName,
      gameId: bucket[0].gameId,
      sessionsCount: bucket.length,
      totalDurationSec,
      avgXpPerHour: totalHours > 0 ? totalXp / totalHours : 0,
      avgGrossPerHour: totalHours > 0 ? totalGross / totalHours : 0,
      avgCostPerHour: totalHours > 0 ? totalCost / totalHours : 0,
      avgNetProfitPerHour: totalHours > 0 ? totalNet / totalHours : 0,
      avgKillsPerHour: totalHours > 0 ? totalKills / totalHours : 0,
      avgXpPerKill: totalKills > 0 ? totalXp / totalKills : 0,
      avgDropsPerHour: totalHours > 0 ? totalDrops / totalHours : 0,
      bestXpPerHour,
      bestNetProfitPerHour: Number.isFinite(bestNetProfitPerHour) ? bestNetProfitPerHour : 0,
      consistencyScore: computeConsistency(xpRates),
      lastPlayedAt,
      topBuildTag
    });
  }

  return aggregates;
}

const OBJECTIVE_WEIGHTS: Record<
  HuntObjective,
  { xp: number; profit: number; kills: number; consistency: number }
> = {
  balanced: { xp: 0.42, profit: 0.42, kills: 0.1, consistency: 0.06 },
  xp: { xp: 0.78, profit: 0.12, kills: 0.05, consistency: 0.05 },
  profit: { xp: 0.12, profit: 0.78, kills: 0.04, consistency: 0.06 },
  kills: { xp: 0.15, profit: 0.15, kills: 0.64, consistency: 0.06 }
};

function normalizeValue(value: number, min: number, max: number): number {
  if (max === min) return value > 0 ? 1 : 0.5;
  return (value - min) / (max - min);
}

function pctDiff(value: number, baseline: number): number {
  if (baseline === 0) return value > 0 ? 100 : 0;
  return Math.round(((value - baseline) / Math.abs(baseline)) * 100);
}

export function recommendHunts(
  sessions: HuntSession[],
  objective: HuntObjective,
  gameId?: string
): HuntRecommendation[] {
  const scoped = gameId ? sessions.filter((s) => s.gameId === gameId) : sessions;
  const aggregates = aggregateHunts(scoped);
  if (aggregates.length === 0) return [];

  const avgGameXp =
    aggregates.reduce((acc, a) => acc + a.avgXpPerHour, 0) / aggregates.length;
  const avgGameProfit =
    aggregates.reduce((acc, a) => acc + a.avgNetProfitPerHour, 0) / aggregates.length;
  const avgGameKills =
    aggregates.reduce((acc, a) => acc + a.avgKillsPerHour, 0) / aggregates.length;

  const xpValues = aggregates.map((a) => a.avgXpPerHour);
  const profitValues = aggregates.map((a) => a.avgNetProfitPerHour);
  const killValues = aggregates.map((a) => a.avgKillsPerHour);

  const xpMin = Math.min(...xpValues);
  const xpMax = Math.max(...xpValues);
  const profitMin = Math.min(...profitValues);
  const profitMax = Math.max(...profitValues);
  const killMin = Math.min(...killValues);
  const killMax = Math.max(...killValues);

  const weights = OBJECTIVE_WEIGHTS[objective];

  const scored = aggregates.map((agg) => {
    const nXp = normalizeValue(agg.avgXpPerHour, xpMin, xpMax);
    const nProfit = normalizeValue(agg.avgNetProfitPerHour, profitMin, profitMax);
    const nKills = normalizeValue(agg.avgKillsPerHour, killMin, killMax);
    const nConsistency = agg.consistencyScore / 100;

    // Penaliza hunts com prejuízo líquido quando o objetivo valoriza lucro
    const lossPenalty = agg.avgNetProfitPerHour < 0 ? (objective === 'profit' ? 0.25 : 0.08) : 0;

    const rawScore =
      (nXp * weights.xp +
        nProfit * weights.profit +
        nKills * weights.kills +
        nConsistency * weights.consistency -
        lossPenalty) *
      100;

    const score = Math.max(0, Math.min(100, Math.round(rawScore)));
    const xpDelta = pctDiff(agg.avgXpPerHour, avgGameXp);
    const profitDelta = pctDiff(agg.avgNetProfitPerHour, avgGameProfit);
    const killsDelta = pctDiff(agg.avgKillsPerHour, avgGameKills);

    const reasons: string[] = [];
    if (objective === 'xp' && xpDelta >= 0) {
      reasons.push(`Líder em XP/h (${xpDelta >= 0 ? '+' : ''}${xpDelta}% vs média)`);
    } else if (objective === 'profit' && profitDelta >= 0) {
      reasons.push(`Maior lucro líquido/h (${profitDelta >= 0 ? '+' : ''}${profitDelta}% vs média)`);
    } else if (objective === 'kills' && killsDelta >= 0) {
      reasons.push(`Maior ritmo de abates/h (${killsDelta >= 0 ? '+' : ''}${killsDelta}% vs média)`);
    } else {
      reasons.push(
        `XP/h ${xpDelta >= 0 ? '+' : ''}${xpDelta}% e lucro/h ${profitDelta >= 0 ? '+' : ''}${profitDelta}% vs média`
      );
    }

    if (agg.avgNetProfitPerHour < 0) {
      reasons.push('Atenção: gera prejuízo em suprimentos');
    } else if (agg.consistencyScore >= 85 && agg.sessionsCount >= 2) {
      reasons.push(`Estável (${agg.consistencyScore}% consistência)`);
    }

    return {
      rank: 0,
      aggregate: agg,
      score,
      xpDeltaPctVsGameAvg: xpDelta,
      profitDeltaPctVsGameAvg: profitDelta,
      killsDeltaPctVsGameAvg: killsDelta,
      rationale: reasons.join(' · ')
    };
  });

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (objective === 'xp') return b.aggregate.avgXpPerHour - a.aggregate.avgXpPerHour;
    if (objective === 'profit') return b.aggregate.avgNetProfitPerHour - a.aggregate.avgNetProfitPerHour;
    if (objective === 'kills') return b.aggregate.avgKillsPerHour - a.aggregate.avgKillsPerHour;
    return b.aggregate.avgXpPerHour + b.aggregate.avgNetProfitPerHour - (a.aggregate.avgXpPerHour + a.aggregate.avgNetProfitPerHour);
  });

  return scored.map((item, idx) => ({ ...item, rank: idx + 1 }));
}

export function estimateHoursToGoal(remainingAmount: number, ratePerHour: number): number | null {
  if (remainingAmount <= 0) return 0;
  if (ratePerHour <= 0 || !Number.isFinite(ratePerHour)) return null;
  return remainingAmount / ratePerHour;
}

export function formatCompactNumber(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1_000_000_000) return `${sign}${(abs / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}${(abs / 1_000).toFixed(1)}k`;
  return `${sign}${Math.round(abs).toLocaleString('pt-BR')}`;
}

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
  if (m > 0) return `${m}m ${String(s).padStart(2, '0')}s`;
  return `${s}s`;
}

export function formatClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function exportSessionsToCsv(sessions: HuntSession[]): string {
  const header = [
    'id',
    'gameId',
    'accountId',
    'huntName',
    'buildTag',
    'startedAt',
    'durationSec',
    'xpGain',
    'xpPerHour',
    'currencyGain',
    'dropValue',
    'supplyCost',
    'netProfitPerHour',
    'kills',
    'killsPerHour',
    'rareDropsCount',
    'notes'
  ];

  const escapeCsv = (val: string | number): string => {
    const str = String(val);
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = sessions.map((session) => {
    const m = computeSessionMetrics(session);
    return [
      session.id,
      session.gameId,
      session.accountId,
      session.huntName,
      session.buildTag,
      session.startedAt,
      session.durationSec,
      session.xpGain,
      Math.round(m.xpPerHour),
      session.currencyGain,
      session.dropValue,
      session.supplyCost,
      Math.round(m.netProfitPerHour),
      session.kills,
      Math.round(m.killsPerHour),
      session.rareDropsCount,
      session.notes
    ]
      .map(escapeCsv)
      .join(',');
  });

  return [header.join(','), ...rows].join('\n');
}
