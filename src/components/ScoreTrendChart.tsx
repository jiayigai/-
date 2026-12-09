import React from 'react';
import type { HabitScoreState } from '../types/workbench';
import { addDays, calcDayScore, today } from '../utils/defaults';

interface ScoreTrendChartProps {
  habitScore: HabitScoreState;
  days?: number;
  height?: number;
}

export const ScoreTrendChart: React.FC<ScoreTrendChartProps> = ({
  habitScore,
  days = 14,
  height = 176,
}) => {
  const t = today();
  const series = Array.from({ length: days }, (_, idx) => {
    const date = addDays(t, -(days - 1 - idx));
    const rec = habitScore.records[date];
    const snap = rec
      ? rec.scoreSnapshot || calcDayScore(rec, habitScore.rules.weights, habitScore.rules, date, habitScore.records)
      : null;
    return {
      date,
      label: date.slice(5),
      hasRecord: Boolean(rec),
      net: snap ? snap.net : 0,
    };
  });

  const hasAny = series.some((s) => s.hasRecord);
  const values = series.map((s) => s.net);
  const maxVal = Math.max(20, ...values);
  const minVal = Math.min(0, ...values);
  const span = Math.max(1, maxVal - minVal);

  const width = 640;
  const padL = 34;
  const padR = 16;
  const padT = 18;
  const padB = 28;
  const chartW = width - padL - padR;
  const chartH = height - padT - padB;

  const xOf = (i: number) => padL + (i / Math.max(1, days - 1)) * chartW;
  const yOf = (v: number) => padT + ((maxVal - v) / span) * chartH;
  const zeroY = yOf(0);

  const points = series.map((s, i) => ({ ...s, x: xOf(i), y: yOf(s.net) }));
  const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const areaPath = `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${zeroY.toFixed(1)} L ${points[0].x.toFixed(1)} ${zeroY.toFixed(1)} Z`;

  const gridTicks = [maxVal, Math.round((maxVal + minVal) / 2), minVal];

  if (!hasAny) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[var(--line)] bg-[var(--surface)] py-10 text-center">
        <p className="text-sm text-[var(--soft-ink)]">近 {days} 天暂无习惯打分记录</p>
        <p className="mt-1 text-xs text-[var(--muted)]">在「习惯打分」页完成今日打卡后，净得分趋势会自动绘制于此</p>
      </div>
    );
  }

  return (
    <div className="w-full overflow-x-auto">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full min-w-[460px] h-auto select-none"
        role="img"
        aria-label={`近 ${days} 天习惯净得分趋势图`}
      >
        <defs>
          <linearGradient id="scoreTrendFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--accent-secondary)" stopOpacity="0.26" />
            <stop offset="100%" stopColor="var(--accent-secondary)" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {/* Grid lines */}
        {gridTicks.map((tick, idx) => {
          const y = yOf(tick);
          return (
            <g key={idx}>
              <line
                x1={padL}
                y1={y}
                x2={width - padR}
                y2={y}
                stroke="var(--line)"
                strokeDasharray={tick === 0 ? undefined : '3 4'}
              />
              <text
                x={padL - 8}
                y={y + 3.5}
                textAnchor="end"
                fontSize="10"
                fill="var(--muted)"
                className="font-mono-num"
              >
                {tick}
              </text>
            </g>
          );
        })}

        {/* Area & Polyline */}
        <path d={areaPath} fill="url(#scoreTrendFill)" />
        <path
          d={linePath}
          fill="none"
          stroke="var(--accent-secondary)"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Points & Labels */}
        {points.map((p, idx) => {
          const showLabel = idx === 0 || idx === points.length - 1 || idx % 3 === 0;
          return (
            <g key={p.date}>
              <circle
                cx={p.x}
                cy={p.y}
                r={p.hasRecord ? 3.8 : 2.2}
                fill={p.hasRecord ? (p.net < 0 ? 'var(--danger)' : 'var(--accent-secondary)') : 'var(--surface-strong)'}
                stroke={p.hasRecord ? 'var(--surface-strong)' : 'var(--line-strong)'}
                strokeWidth="1.5"
              >
                <title>
                  {p.date}：{p.hasRecord ? `净得分 ${p.net > 0 ? `+${p.net}` : p.net}` : '未记录'}
                </title>
              </circle>
              {p.hasRecord && p.net !== 0 && (
                <text
                  x={p.x}
                  y={p.y - 8}
                  textAnchor="middle"
                  fontSize="9.5"
                  fill={p.net < 0 ? 'var(--danger)' : 'var(--soft-ink)'}
                  className="font-mono-num"
                >
                  {p.net > 0 ? `+${p.net}` : p.net}
                </text>
              )}
              {showLabel && (
                <text
                  x={p.x}
                  y={height - 8}
                  textAnchor="middle"
                  fontSize="10"
                  fill="var(--muted)"
                  className="font-mono-num"
                >
                  {p.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
};
