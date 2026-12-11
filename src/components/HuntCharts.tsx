import React from 'react';
import { computeSessionMetrics, formatCompactNumber } from '../analytics/huntAnalytics';
import type { HuntRecommendation, HuntSession } from '../types/hub';

interface ComparisonChartProps {
  recommendations: HuntRecommendation[];
  currencyLabel: string;
}

export const HuntComparisonChart: React.FC<ComparisonChartProps> = ({
  recommendations,
  currencyLabel
}) => {
  if (recommendations.length === 0) {
    return <div className="empty-state">Registre sessões para comparar hunts graficamente.</div>;
  }

  const top = recommendations.slice(0, 6);
  const maxXp = Math.max(...top.map((r) => r.aggregate.avgXpPerHour), 1);
  const maxProfit = Math.max(...top.map((r) => Math.max(0, r.aggregate.avgNetProfitPerHour)), 1);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', gap: 16, fontSize: 12, color: 'var(--text-secondary)' }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <span
            style={{
              width: 10,
              height: 10,
              borderRadius: 3,
              background: 'var(--accent-cyan)',
              display: 'inline-block'
            }}
          />
          XP / hora
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <span
            style={{
              width: 10,
              height: 10,
              borderRadius: 3,
              background: 'var(--accent-emerald)',
              display: 'inline-block'
            }}
          />
          Lucro Líquido ({currencyLabel}/h)
        </span>
      </div>

      {top.map((rec) => {
        const xpPct = Math.max(4, Math.round((rec.aggregate.avgXpPerHour / maxXp) * 100));
        const profitPositive = rec.aggregate.avgNetProfitPerHour >= 0;
        const profitPct = profitPositive
          ? Math.max(4, Math.round((rec.aggregate.avgNetProfitPerHour / maxProfit) * 100))
          : 12;

        return (
          <div key={`${rec.aggregate.gameId}-${rec.aggregate.huntName}`} style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5 }}>
              <span style={{ fontWeight: 600 }}>
                #{rec.rank} {rec.aggregate.huntName}
              </span>
              <span className="mono" style={{ color: 'var(--text-secondary)', fontSize: 12 }}>
                Score {rec.score}
              </span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 86px', alignItems: 'center', gap: 10 }}>
              <div className="progress-track" style={{ height: 9 }}>
                <div
                  style={{
                    width: `${xpPct}%`,
                    height: '100%',
                    borderRadius: 999,
                    background: 'linear-gradient(90deg, #06b6d4, #22d3ee)'
                  }}
                />
              </div>
              <span className="mono" style={{ fontSize: 11.5, textAlign: 'right', color: '#67e8f9' }}>
                {formatCompactNumber(rec.aggregate.avgXpPerHour)} XP/h
              </span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 86px', alignItems: 'center', gap: 10 }}>
              <div className="progress-track" style={{ height: 9 }}>
                <div
                  style={{
                    width: `${profitPct}%`,
                    height: '100%',
                    borderRadius: 999,
                    background: profitPositive
                      ? 'linear-gradient(90deg, #059669, #10b981)'
                      : 'linear-gradient(90deg, #e11d48, #f43f5e)'
                  }}
                />
              </div>
              <span
                className={`mono ${profitPositive ? 'positive' : 'negative'}`}
                style={{ fontSize: 11.5, textAlign: 'right' }}
              >
                {formatCompactNumber(rec.aggregate.avgNetProfitPerHour)}/h
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
};

interface TrendChartProps {
  sessions: HuntSession[];
}

export const SessionTrendChart: React.FC<TrendChartProps> = ({ sessions }) => {
  const ordered = [...sessions]
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt))
    .slice(-10);

  if (ordered.length < 2) {
    return (
      <div className="empty-state">
        Adicione pelo menos 2 sessões neste filtro para visualizar a curva de evolução.
      </div>
    );
  }

  const points = ordered.map((s) => {
    const m = computeSessionMetrics(s);
    return {
      id: s.id,
      huntName: s.huntName,
      xpPerHour: m.xpPerHour,
      netPerHour: m.netProfitPerHour
    };
  });

  const width = 520;
  const height = 180;
  const padX = 24;
  const padY = 20;
  const maxXp = Math.max(...points.map((p) => p.xpPerHour), 1);

  const coords = points.map((p, idx) => {
    const x = padX + (idx / (points.length - 1)) * (width - padX * 2);
    const y = height - padY - (p.xpPerHour / maxXp) * (height - padY * 2);
    return { ...p, x, y };
  });

  const polyline = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
  const areaPath = `M ${coords[0].x.toFixed(1)},${height - padY} L ${coords
    .map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`)
    .join(' L ')} L ${coords[coords.length - 1].x.toFixed(1)},${height - padY} Z`;

  return (
    <div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        style={{ width: '100%', height: 190, display: 'block' }}
        role="img"
        aria-label="Evolução de XP por hora nas últimas sessões"
      >
        <defs>
          <linearGradient id="xpAreaGrad" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.32" />
            <stop offset="100%" stopColor="#22d3ee" stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {[0.25, 0.5, 0.75, 1].map((step) => {
          const y = height - padY - step * (height - padY * 2);
          return (
            <line
              key={step}
              x1={padX}
              x2={width - padX}
              y1={y}
              y2={y}
              stroke="rgba(148,163,184,0.12)"
              strokeDasharray="4 4"
            />
          );
        })}

        <path d={areaPath} fill="url(#xpAreaGrad)" />
        <polyline
          fill="none"
          stroke="#22d3ee"
          strokeWidth="2.5"
          strokeLinejoin="round"
          strokeLinecap="round"
          points={polyline}
        />

        {coords.map((c) => (
          <g key={c.id}>
            <circle cx={c.x} cy={c.y} r="4.5" fill="#090d16" stroke="#22d3ee" strokeWidth="2.2">
              <title>{`${c.huntName}: ${formatCompactNumber(c.xpPerHour)} XP/h`}</title>
            </circle>
          </g>
        ))}
      </svg>

      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          fontSize: 11.5,
          color: 'var(--text-muted)',
          marginTop: 4
        }}
      >
        <span>Mais antiga ({coords[0].huntName})</span>
        <span className="mono" style={{ color: 'var(--accent-cyan)' }}>
          Pico: {formatCompactNumber(maxXp)} XP/h
        </span>
        <span>Mais recente ({coords[coords.length - 1].huntName})</span>
      </div>
    </div>
  );
};
