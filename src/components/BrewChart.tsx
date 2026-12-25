import { useId, useState } from 'react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { BrewPhase, TimeSeriesPoint } from '../types/brew';
import { formatTimeSec, resolveBrewTimeSeries } from '../services/validation';

type ChartMode = 'both' | 'weight' | 'flow' | 'ratio';

interface BrewChartProps {
  timeSeries: TimeSeriesPoint[];
  phases?: BrewPhase[];
  doseG?: number | null;
  totalWaterG?: number | null;
  totalTimeSec?: number | null;
  height?: number;
  showControls?: boolean;
}

const PHASE_COLORS = ['#d98a4e', '#58a69e', '#e6b450', '#8fa8d6', '#b88ec4'];

export function BrewChart({
  timeSeries,
  phases = [],
  doseG,
  totalWaterG,
  totalTimeSec,
  height = 240,
  showControls = true,
}: BrewChartProps) {
  const [mode, setMode] = useState<ChartMode>('both');

  const { points, isEstimated } = resolveBrewTimeSeries({
    timeSeries,
    phases,
    doseG,
    totalWaterG,
    totalTimeSec,
  });

  if (points.length === 0) {
    return (
      <div
        style={{
          height: Math.min(height, 140),
          display: 'grid',
          placeItems: 'center',
          color: 'var(--text-muted)',
          fontSize: '0.85rem',
        }}
      >
        グラフ表示に必要な抽出データがありません
      </div>
    );
  }

  const maxSec = Math.max(
    totalTimeSec ?? 0,
    points[points.length - 1]?.sec ?? 0,
    ...phases.map((p) => p.endSec)
  );

  const hasRatio = points.some((p) => p.ratio > 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {showControls && (
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 8,
          }}
        >
          <div className="chip-row">
            <button
              type="button"
              className={`chip ${mode === 'both' ? 'active' : ''}`}
              onClick={() => setMode('both')}
            >
              湯量＋流速
            </button>
            <button
              type="button"
              className={`chip ${mode === 'weight' ? 'active' : ''}`}
              onClick={() => setMode('weight')}
            >
              湯量 (g)
            </button>
            <button
              type="button"
              className={`chip ${mode === 'flow' ? 'active' : ''}`}
              onClick={() => setMode('flow')}
            >
              流速 (g/s)
            </button>
            {hasRatio && (
              <button
                type="button"
                className={`chip ${mode === 'ratio' ? 'active' : ''}`}
                onClick={() => setMode('ratio')}
              >
                比率 (1:X)
              </button>
            )}
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              fontSize: '0.72rem',
              color: 'var(--text-muted)',
            }}
          >
            {(mode === 'both' || mode === 'weight') && (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <span
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: 2,
                    background: '#d98a4e',
                  }}
                />
                総湯量
              </span>
            )}
            {(mode === 'both' || mode === 'flow') && (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <span
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: 2,
                    background: '#58a69e',
                  }}
                />
                流速
              </span>
            )}
            {mode === 'ratio' && (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <span
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: 2,
                    background: '#e6b450',
                  }}
                />
                ブリューレシオ
              </span>
            )}
          </div>
        </div>
      )}

      <div style={{ width: '100%', height }}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={points} margin={{ top: 24, right: 12, left: -12, bottom: 0 }}>
            <defs>
              <linearGradient id="weightFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#d98a4e" stopOpacity={0.32} />
                <stop offset="95%" stopColor="#d98a4e" stopOpacity={0.02} />
              </linearGradient>
              <linearGradient id="flowFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#58a69e" stopOpacity={0.28} />
                <stop offset="95%" stopColor="#58a69e" stopOpacity={0.02} />
              </linearGradient>
              <linearGradient id="ratioFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#e6b450" stopOpacity={0.28} />
                <stop offset="95%" stopColor="#e6b450" stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke="rgba(245, 238, 228, 0.07)" strokeDasharray="3 3" />
            <XAxis
              dataKey="sec"
              type="number"
              domain={[0, 'dataMax']}
              tickFormatter={(v) => formatTimeSec(Number(v))}
              stroke="#766e66"
              fontSize={11}
              tickMargin={6}
            />
            {(mode === 'both' || mode === 'weight') && (
              <YAxis yAxisId="weight" stroke="#d98a4e" fontSize={11} unit="g" />
            )}
            {(mode === 'both' || mode === 'flow') && (
              <YAxis
                yAxisId="flow"
                orientation={mode === 'both' ? 'right' : 'left'}
                stroke="#58a69e"
                fontSize={11}
                unit="g/s"
              />
            )}
            {mode === 'ratio' && (
              <YAxis
                yAxisId="ratio"
                stroke="#e6b450"
                fontSize={11}
                tickFormatter={(v) => `1:${v}`}
              />
            )}
            <Tooltip
              contentStyle={{
                backgroundColor: '#191715',
                border: '1px solid rgba(245, 238, 228, 0.16)',
                borderRadius: 10,
                fontSize: 12,
                color: '#f5efe6',
              }}
              labelFormatter={(label) => `経過時間: ${formatTimeSec(Number(label))}`}
              formatter={(value, name) => {
                if (name === 'weightG') return [`${value} g`, '総湯量'];
                if (name === 'flowRateGps') return [`${value} g/s`, '流速'];
                if (name === 'ratio') return [`1:${value}`, '比率'];
                return [String(value), String(name)];
              }}
            />
            {phases.map((ph, idx) => (
              <ReferenceLine
                key={`${ph.name}-${idx}`}
                x={ph.startSec}
                yAxisId={mode === 'flow' ? 'flow' : mode === 'ratio' ? 'ratio' : 'weight'}
                stroke="rgba(245, 239, 230, 0.25)"
                strokeDasharray="4 4"
                label={{
                  value: ph.name,
                  position: 'top',
                  fill: '#aba298',
                  fontSize: 10,
                }}
              />
            ))}
            {(mode === 'both' || mode === 'weight') && (
              <Area
                yAxisId="weight"
                type="monotone"
                dataKey="weightG"
                stroke="#d98a4e"
                strokeWidth={2.2}
                fill="url(#weightFill)"
                dot={{ r: 2.5, fill: '#d98a4e' }}
                activeDot={{ r: 4.5 }}
              />
            )}
            {mode === 'both' && (
              <Line
                yAxisId="flow"
                type="monotone"
                dataKey="flowRateGps"
                stroke="#58a69e"
                strokeWidth={1.8}
                dot={false}
                activeDot={{ r: 4 }}
              />
            )}
            {mode === 'flow' && (
              <Area
                yAxisId="flow"
                type="monotone"
                dataKey="flowRateGps"
                stroke="#58a69e"
                strokeWidth={2.2}
                fill="url(#flowFill)"
                dot={{ r: 2.5, fill: '#58a69e' }}
                activeDot={{ r: 4.5 }}
              />
            )}
            {mode === 'ratio' && (
              <Area
                yAxisId="ratio"
                type="monotone"
                dataKey="ratio"
                stroke="#e6b450"
                strokeWidth={2.2}
                fill="url(#ratioFill)"
                dot={{ r: 2.5, fill: '#e6b450' }}
                activeDot={{ r: 4.5 }}
              />
            )}
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      {/* 注湯フェーズのタイムライン帯 */}
      {phases.length > 0 && maxSec > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          <div
            style={{
              position: 'relative',
              height: 10,
              borderRadius: 999,
              background: 'var(--bg-elevated)',
              overflow: 'hidden',
            }}
            aria-label="注湯フェーズのタイムライン"
          >
            {phases.map((ph, idx) => {
              const leftPct = Math.min(100, (ph.startSec / maxSec) * 100);
              const widthPct = Math.max(
                3,
                Math.min(100 - leftPct, ((ph.endSec - ph.startSec) / maxSec) * 100)
              );
              return (
                <div
                  key={`${ph.name}-${idx}`}
                  title={`${ph.name}: ${formatTimeSec(ph.startSec)}〜${formatTimeSec(ph.endSec)} (${ph.targetWeightG}g)`}
                  style={{
                    position: 'absolute',
                    left: `${leftPct}%`,
                    width: `${widthPct}%`,
                    top: 0,
                    bottom: 0,
                    background: PHASE_COLORS[idx % PHASE_COLORS.length],
                    opacity: 0.85,
                    borderRight: '1px solid var(--bg-base)',
                  }}
                />
              );
            })}
          </div>
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 10,
              fontSize: '0.72rem',
              color: 'var(--text-muted)',
            }}
          >
            {phases.map((ph, idx) => (
              <span
                key={`${ph.name}-${idx}`}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
              >
                <span
                  style={{
                    width: 7,
                    height: 7,
                    borderRadius: '50%',
                    background: PHASE_COLORS[idx % PHASE_COLORS.length],
                  }}
                />
                {ph.name} ({ph.targetWeightG}g)
              </span>
            ))}
          </div>
        </div>
      )}

      {isEstimated && (
        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
          ※ 時系列ポイントが少ないため、各投フェーズ・総湯量から推移カーブを推定表示しています。
        </div>
      )}
    </div>
  );
}

interface MiniBrewSparklineProps {
  timeSeries: TimeSeriesPoint[];
  phases?: BrewPhase[];
  doseG?: number | null;
  totalWaterG?: number | null;
  totalTimeSec?: number | null;
}

/** ログ一覧カード用の軽量ミニドリップカーブ（湯量＋流速） */
export function MiniBrewSparkline({
  timeSeries,
  phases,
  doseG,
  totalWaterG,
  totalTimeSec,
}: MiniBrewSparklineProps) {
  const { points } = resolveBrewTimeSeries({
    timeSeries,
    phases,
    doseG,
    totalWaterG,
    totalTimeSec,
  });

  if (points.length < 2) return null;

  const w = 128;
  const h = 38;
  const padX = 3;
  const padY = 4;
  const maxSec = Math.max(1, points[points.length - 1].sec);
  const maxWeight = Math.max(1, ...points.map((p) => p.weightG));
  const maxFlow = Math.max(0.1, ...points.map((p) => p.flowRateGps));

  const toX = (sec: number) => padX + (sec / maxSec) * (w - padX * 2);
  const toWeightY = (wg: number) => h - padY - (wg / maxWeight) * (h - padY * 2);
  const toFlowY = (fl: number) => h - padY - (fl / maxFlow) * (h - padY * 2);

  const weightPath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${toX(p.sec).toFixed(1)},${toWeightY(p.weightG).toFixed(1)}`)
    .join(' ');
  const areaPath = `${weightPath} L${toX(points[points.length - 1].sec).toFixed(1)},${h - padY} L${toX(points[0].sec).toFixed(1)},${h - padY} Z`;

  const hasFlow = points.some((p) => p.flowRateGps > 0);
  const flowPath = hasFlow
    ? points
        .map((p, i) => `${i === 0 ? 'M' : 'L'}${toX(p.sec).toFixed(1)},${toFlowY(p.flowRateGps).toFixed(1)}`)
        .join(' ')
    : '';

  return (
    <svg
      width={w}
      height={h}
      viewBox={`0 0 ${w} ${h}`}
      aria-label="ドリップ推移ミニグラフ"
      style={{
        flexShrink: 0,
        background: '#0d0c0b',
        borderRadius: 8,
        border: '1px solid var(--border-subtle)',
      }}
    >
      <path d={areaPath} fill="rgba(217, 138, 78, 0.16)" />
      {flowPath && (
        <path
          d={flowPath}
          fill="none"
          stroke="rgba(88, 166, 158, 0.75)"
          strokeWidth="1.2"
        />
      )}
      <path
        d={weightPath}
        fill="none"
        stroke="#d98a4e"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

interface LiveGuideChartProps {
  timeSeries?: TimeSeriesPoint[];
  phases: BrewPhase[];
  doseG?: number | null;
  totalWaterG?: number | null;
  totalTimeSec: number;
  currentSec: number;
  isRunning: boolean;
}

/** 録画中のライブガイド用・現在地リアルタイム追従グラフ（軽量SVG） */
export function LiveGuideChart({
  timeSeries,
  phases,
  doseG,
  totalWaterG,
  totalTimeSec,
  currentSec,
  isRunning,
}: LiveGuideChartProps) {
  const clipId = useId();
  const { points } = resolveBrewTimeSeries({
    timeSeries,
    phases,
    doseG,
    totalWaterG,
    totalTimeSec,
  });

  if (points.length < 2) return null;

  const w = 360;
  const h = 132;
  const padL = 32;
  const padR = 12;
  const padT = 18;
  const padB = 22;
  const innerW = w - padL - padR;
  const innerH = h - padT - padB;

  const maxSec = Math.max(1, totalTimeSec, points[points.length - 1].sec);
  const maxWeight = Math.max(1, totalWaterG ?? 0, ...points.map((p) => p.weightG));
  const maxFlow = Math.max(0.5, ...points.map((p) => p.flowRateGps));

  const toX = (sec: number) => padL + (Math.min(maxSec, Math.max(0, sec)) / maxSec) * innerW;
  const toWeightY = (wg: number) => padT + innerH - (wg / maxWeight) * innerH;
  const toFlowY = (fl: number) => padT + innerH - (fl / maxFlow) * innerH;

  // 現在秒における目標湯量を線形補間
  const interpolateWeight = (sec: number): number => {
    if (sec <= points[0].sec) return points[0].weightG;
    if (sec >= points[points.length - 1].sec) return points[points.length - 1].weightG;
    for (let i = 1; i < points.length; i++) {
      const p0 = points[i - 1];
      const p1 = points[i];
      if (sec <= p1.sec) {
        const dt = Math.max(1, p1.sec - p0.sec);
        const t = (sec - p0.sec) / dt;
        return p0.weightG + (p1.weightG - p0.weightG) * t;
      }
    }
    return points[points.length - 1].weightG;
  };

  const weightPath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${toX(p.sec).toFixed(1)},${toWeightY(p.weightG).toFixed(1)}`)
    .join(' ');
  const areaPath = `${weightPath} L${toX(points[points.length - 1].sec).toFixed(1)},${(padT + innerH).toFixed(1)} L${toX(points[0].sec).toFixed(1)},${(padT + innerH).toFixed(1)} Z`;

  const hasFlow = points.some((p) => p.flowRateGps > 0);
  const flowPath = hasFlow
    ? points
        .map((p, i) => `${i === 0 ? 'M' : 'L'}${toX(p.sec).toFixed(1)},${toFlowY(p.flowRateGps).toFixed(1)}`)
        .join(' ')
    : '';

  const curX = toX(currentSec);
  const curWeight = interpolateWeight(currentSec);
  const curY = toWeightY(curWeight);

  return (
    <div style={{ width: '100%' }}>
      <svg
        viewBox={`0 0 ${w} ${h}`}
        style={{
          width: '100%',
          height: 'auto',
          display: 'block',
          background: '#0b0a09',
          borderRadius: 10,
          border: '1px solid var(--border-subtle)',
        }}
        aria-label="ライブ抽出ガイドグラフ"
      >
        <defs>
          <clipPath id={clipId}>
            <rect x={padL} y={0} width={Math.max(0, curX - padL)} height={h} />
          </clipPath>
        </defs>

        {/* 横ガイド線（0%, 50%, 100%） */}
        {[0, 0.5, 1].map((frac) => {
          const y = padT + innerH * (1 - frac);
          const labelVal = Math.round(maxWeight * frac);
          return (
            <g key={frac}>
              <line
                x1={padL}
                y1={y}
                x2={w - padR}
                y2={y}
                stroke="rgba(245, 238, 228, 0.08)"
                strokeDasharray="3 3"
              />
              <text
                x={padL - 4}
                y={y + 3}
                textAnchor="end"
                fill="#766e66"
                fontSize="8.5"
                fontFamily="var(--font-mono)"
              >
                {labelVal}g
              </text>
            </g>
          );
        })}

        {/* フェーズ縦線＆ラベル */}
        {phases.map((ph, idx) => {
          const x = toX(ph.startSec);
          const labelX = Math.min(w - padR - 26, x + 2);
          return (
            <g key={`${ph.name}-${idx}`}>
              <line
                x1={x}
                y1={padT}
                x2={x}
                y2={padT + innerH}
                stroke="rgba(245, 238, 228, 0.2)"
                strokeDasharray="3 3"
              />
              <text
                x={labelX}
                y={12}
                fill="#aba298"
                fontSize="8.5"
              >
                {ph.name}
              </text>
            </g>
          );
        })}

        {/* 全体の理想カーブ（ベース） */}
        <path d={areaPath} fill="rgba(217, 138, 78, 0.1)" />
        {flowPath && (
          <path
            d={flowPath}
            fill="none"
            stroke="rgba(88, 166, 158, 0.55)"
            strokeWidth="1.3"
            strokeDasharray="3 2"
          />
        )}
        <path
          d={weightPath}
          fill="none"
          stroke="rgba(217, 138, 78, 0.5)"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* 経過済みハイライト（ガイド進行中） */}
        {isRunning && (
          <g clipPath={`url(#${clipId})`}>
            <path d={areaPath} fill="rgba(217, 138, 78, 0.28)" />
            <path
              d={weightPath}
              fill="none"
              stroke="#e6b450"
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        )}

        {/* 現在位置の縦ライン＆ドット */}
        {isRunning && (
          <g>
            <line
              x1={curX}
              y1={padT}
              x2={curX}
              y2={padT + innerH}
              stroke="#e6b450"
              strokeWidth="1.5"
            />
            <circle cx={curX} cy={curY} r="4.5" fill="#e6b450" stroke="#100f0e" strokeWidth="1.5" />
          </g>
        )}

        {/* X軸タイムラベル */}
        {[0, 0.5, 1].map((frac) => {
          const sec = Math.round(maxSec * frac);
          const x = toX(sec);
          return (
            <text
              key={frac}
              x={x}
              y={h - 6}
              textAnchor={frac === 0 ? 'start' : frac === 1 ? 'end' : 'middle'}
              fill="#766e66"
              fontSize="8.5"
              fontFamily="var(--font-mono)"
            >
              {formatTimeSec(sec)}
            </text>
          );
        })}
      </svg>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          fontSize: '0.7rem',
          color: 'var(--text-muted)',
          marginTop: 4,
          padding: '0 2px',
        }}
      >
        <span>オレンジ：目標湯量カーブ ／ 点線：推奨流速</span>
        {isRunning && <span style={{ color: 'var(--accent-gold)' }}>● 現在地</span>}
      </div>
    </div>
  );
}
