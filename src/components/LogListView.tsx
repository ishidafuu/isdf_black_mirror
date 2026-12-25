import { useMemo, useState } from 'react';
import {
  Coffee,
  Database,
  Film,
  Meh,
  Star,
  Thermometer,
  ThumbsDown,
  ThumbsUp,
} from 'lucide-react';
import type { Bean, BrewLog, BrewRating, ServingSize } from '../types/brew';
import { formatServingSize, formatTimeSec, inferServingSize } from '../services/validation';
import { MiniBrewSparkline } from './BrewChart';

interface LogListViewProps {
  logs: BrewLog[];
  beans: Bean[];
  onSelectLog: (log: BrewLog) => void;
  onLoadSampleData: () => Promise<void>;
}

export function LogListView({
  logs,
  beans,
  onSelectLog,
  onLoadSampleData,
}: LogListViewProps) {
  const [selectedBeanId, setSelectedBeanId] = useState<string>('all');
  const [ratingFilter, setRatingFilter] = useState<'all' | Exclude<BrewRating, null>>('all');
  const [servingFilter, setServingFilter] = useState<'all' | Exclude<ServingSize, null>>('all');
  const [cleanHitOnly, setCleanHitOnly] = useState(false);

  const filtered = useMemo(() => {
    return logs.filter((log) => {
      if (selectedBeanId !== 'all' && log.beanId !== selectedBeanId) return false;
      if (ratingFilter !== 'all' && log.rating !== ratingFilter) return false;
      if (cleanHitOnly && !log.isCleanHit) return false;
      if (servingFilter !== 'all') {
        const resolved = log.servingSize ?? inferServingSize(log.doseG);
        if (resolved !== servingFilter) return false;
      }
      return true;
    });
  }, [logs, selectedBeanId, ratingFilter, servingFilter, cleanHitOnly]);

  const renderRatingBadge = (rating: BrewRating) => {
    if (rating === 'good') {
      return (
        <span className="badge badge-good">
          <ThumbsUp size={11} /> 良い
        </span>
      );
    }
    if (rating === 'normal') {
      return (
        <span className="badge badge-normal">
          <Meh size={11} /> 普通
        </span>
      );
    }
    if (rating === 'bad') {
      return (
        <span className="badge badge-bad">
          <ThumbsDown size={11} /> イマイチ
        </span>
      );
    }
    return null;
  };

  if (logs.length === 0) {
    return (
      <div className="card" style={{ textAlign: 'center', padding: '32px 20px' }}>
        <Coffee size={36} color="var(--accent-copper)" style={{ marginBottom: 10 }} />
        <h2 style={{ margin: '0 0 6px', fontSize: '1.05rem' }}>
          まだ抽出ログがありません
        </h2>
        <p style={{ margin: '0 0 18px', fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
          「記録」タブから動画を撮って解析するか、まずはサンプルログを読み込んでグラフや比較機能を試せます。
        </p>
        <button
          id="btn-seed-samples-empty"
          type="button"
          className="btn btn-secondary"
          onClick={onLoadSampleData}
        >
          <Database size={16} /> サンプルログ（4回分）を読み込む
        </button>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* フィルタエリア */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 14 }}>
        <select
          id="filter-bean"
          className="select"
          value={selectedBeanId}
          onChange={(e) => setSelectedBeanId(e.target.value)}
          aria-label="豆で絞り込み"
        >
          <option value="all">すべての豆（{logs.length}件）</option>
          {beans.map((b) => {
            const count = logs.filter((l) => l.beanId === b.id).length;
            return (
              <option key={b.id} value={b.id}>
                {b.name}（{count}件）
              </option>
            );
          })}
        </select>

        <div className="chip-row">
          <button
            type="button"
            className={`chip ${cleanHitOnly ? 'gold-active' : ''}`}
            onClick={() => setCleanHitOnly((v) => !v)}
          >
            <Star size={13} fill={cleanHitOnly ? 'currentColor' : 'none'} />
            クリーンヒットのみ
          </button>
          <button
            type="button"
            className={`chip ${ratingFilter === 'good' ? 'active' : ''}`}
            onClick={() => setRatingFilter(ratingFilter === 'good' ? 'all' : 'good')}
          >
            👍 良い
          </button>
          <button
            type="button"
            className={`chip ${ratingFilter === 'normal' ? 'active' : ''}`}
            onClick={() => setRatingFilter(ratingFilter === 'normal' ? 'all' : 'normal')}
          >
            😐 普通
          </button>
          <button
            type="button"
            className={`chip ${ratingFilter === 'bad' ? 'active' : ''}`}
            onClick={() => setRatingFilter(ratingFilter === 'bad' ? 'all' : 'bad')}
          >
            👎 イマイチ
          </button>
          <button
            type="button"
            className={`chip ${servingFilter === '1cup' ? 'active' : ''}`}
            onClick={() => setServingFilter(servingFilter === '1cup' ? 'all' : '1cup')}
          >
            1人用
          </button>
          <button
            type="button"
            className={`chip ${servingFilter === '2cup' ? 'active' : ''}`}
            onClick={() => setServingFilter(servingFilter === '2cup' ? 'all' : '2cup')}
          >
            2人用
          </button>
        </div>
      </div>

      {/* ログカード一覧 */}
      {filtered.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 28 }}>
          条件に一致するログがありません
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {filtered.map((log) => {
            const servingLabel = formatServingSize(log.servingSize, log.doseG);
            return (
            <button
              key={log.id}
              type="button"
              className="card card-interactive"
              style={{ textAlign: 'left', width: '100%' }}
              onClick={() => onSelectLog(log)}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'flex-start',
                  gap: 8,
                  marginBottom: 8,
                }}
              >
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.96rem' }}>
                    {log.beanName}
                  </div>
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: 2 }}>
                    {new Date(log.brewedAt).toLocaleString('ja-JP', {
                      month: 'numeric',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                    {servingLabel ? ` ・ ${servingLabel}` : ''}
                    {log.grindSize ? ` ・ ${log.grindSize}` : ''}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                  {log.isCleanHit && (
                    <span className="badge badge-clean">
                      <Star size={11} fill="currentColor" /> クリーンヒット
                    </span>
                  )}
                  {renderRatingBadge(log.rating)}
                </div>
              </div>

              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 10,
                  marginBottom: log.tastingNote ? 8 : 0,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: 10,
                    fontSize: '0.84rem',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <span className="mono" style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                    <Thermometer size={13} color="var(--accent-copper)" />
                    {log.waterTempC != null ? `${log.waterTempC}℃` : '--℃'}
                  </span>
                  <span className="mono">
                    {log.doseG ?? '--'}g → {log.totalWaterG ?? '--'}g
                  </span>
                  <span className="mono">
                    {formatTimeSec(log.totalTimeSec)}
                  </span>
                  {log.ratio != null && <span className="mono">1:{log.ratio}</span>}
                  {log.videoBlobId && (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, color: 'var(--accent-gold)' }}>
                      <Film size={13} /> 動画あり
                    </span>
                  )}
                </div>

                <MiniBrewSparkline
                  timeSeries={log.timeSeries}
                  phases={log.phases}
                  doseG={log.doseG}
                  totalWaterG={log.totalWaterG}
                  totalTimeSec={log.totalTimeSec}
                />
              </div>

              {log.tastingNote && (
                <div
                  style={{
                    fontSize: '0.84rem',
                    color: 'var(--text-primary)',
                    opacity: 0.9,
                    borderTop: '1px solid var(--border-subtle)',
                    paddingTop: 8,
                  }}
                >
                  {log.tastingNote}
                </div>
              )}
            </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
