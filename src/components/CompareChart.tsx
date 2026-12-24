import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { BrewLog } from '../types/brew';
import { formatTimeSec } from '../services/validation';

interface CompareChartProps {
  baseLog: BrewLog;
  targetLog: BrewLog;
  metric: 'weightG' | 'flowRateGps';
}

export function CompareChart({ baseLog, targetLog, metric }: CompareChartProps) {
  const allSecs = Array.from(
    new Set([
      ...baseLog.timeSeries.map((p) => p.sec),
      ...targetLog.timeSeries.map((p) => p.sec),
    ])
  ).sort((a, b) => a - b);

  const lookup = (series: BrewLog['timeSeries'], sec: number) => {
    const exact = series.find((p) => p.sec === sec);
    return exact ? exact[metric] : null;
  };

  const merged = allSecs.map((sec) => ({
    sec,
    baseVal: lookup(baseLog.timeSeries, sec),
    targetVal: lookup(targetLog.timeSeries, sec),
  }));

  const unit = metric === 'weightG' ? 'g' : 'g/s';
  const baseLabel = `${baseLog.isCleanHit ? '⭐ ' : ''}${baseLog.brewedAt.slice(5, 10)} (${baseLog.waterTempC ?? '?'}℃)`;
  const targetLabel = `${targetLog.isCleanHit ? '⭐ ' : ''}${targetLog.brewedAt.slice(5, 10)} (${targetLog.waterTempC ?? '?'}℃)`;

  return (
    <div style={{ width: '100%', height: 250 }}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={merged} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
          <CartesianGrid stroke="rgba(245, 238, 228, 0.07)" strokeDasharray="3 3" />
          <XAxis
            dataKey="sec"
            tickFormatter={(v) => formatTimeSec(Number(v))}
            stroke="#766e66"
            fontSize={11}
          />
          <YAxis stroke="#aba298" fontSize={11} unit={unit} />
          <Tooltip
            contentStyle={{
              backgroundColor: '#191715',
              border: '1px solid rgba(245, 238, 228, 0.16)',
              borderRadius: 10,
              fontSize: 12,
              color: '#f5efe6',
            }}
            labelFormatter={(label) => `経過時間: ${formatTimeSec(Number(label))}`}
            formatter={(value, name) => [
              value != null ? `${value} ${unit}` : '-',
              name === 'baseVal' ? baseLabel : targetLabel,
            ]}
          />
          <Legend
            wrapperStyle={{ fontSize: 12, paddingTop: 6 }}
            formatter={(value) => (value === 'baseVal' ? baseLabel : targetLabel)}
          />
          <Line
            type="monotone"
            dataKey="baseVal"
            stroke="#e6b450"
            strokeWidth={2.4}
            connectNulls
            dot={{ r: 3 }}
          />
          <Line
            type="monotone"
            dataKey="targetVal"
            stroke="#58a69e"
            strokeWidth={2}
            strokeDasharray="5 3"
            connectNulls
            dot={{ r: 2.5 }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
