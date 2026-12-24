import {
  CartesianGrid,
  ComposedChart,
  Area,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { BrewPhase, TimeSeriesPoint } from '../types/brew';
import { formatTimeSec } from '../services/validation';

interface BrewChartProps {
  timeSeries: TimeSeriesPoint[];
  phases?: BrewPhase[];
  height?: number;
}

export function BrewChart({ timeSeries, phases = [], height = 240 }: BrewChartProps) {
  if (!timeSeries || timeSeries.length === 0) {
    return (
      <div
        style={{
          height,
          display: 'grid',
          placeItems: 'center',
          color: 'var(--text-muted)',
          fontSize: '0.85rem',
        }}
      >
        時系列データがありません
      </div>
    );
  }

  return (
    <div style={{ width: '100%', height }}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={timeSeries} margin={{ top: 20, right: 8, left: -14, bottom: 0 }}>
          <defs>
            <linearGradient id="weightFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#d98a4e" stopOpacity={0.32} />
              <stop offset="95%" stopColor="#d98a4e" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="rgba(245, 238, 228, 0.07)" strokeDasharray="3 3" />
          <XAxis
            dataKey="sec"
            tickFormatter={(v) => formatTimeSec(Number(v))}
            stroke="#766e66"
            fontSize={11}
            tickMargin={6}
          />
          <YAxis
            yAxisId="weight"
            stroke="#d98a4e"
            fontSize={11}
            unit="g"
          />
          <YAxis
            yAxisId="flow"
            orientation="right"
            stroke="#58a69e"
            fontSize={11}
            unit="g/s"
          />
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
              return [String(value), String(name)];
            }}
          />
          {phases.map((ph, idx) => (
            <ReferenceLine
              key={`${ph.name}-${idx}`}
              x={ph.startSec}
              yAxisId="weight"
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
          <Line
            yAxisId="flow"
            type="monotone"
            dataKey="flowRateGps"
            stroke="#58a69e"
            strokeWidth={1.8}
            dot={false}
            activeDot={{ r: 4 }}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
