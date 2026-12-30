import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  GitCompare,
  Lightbulb,
  Meh,
  Mic,
  Save,
  Sparkles,
  Star,
  ThumbsDown,
  ThumbsUp,
  X,
} from 'lucide-react';
import type {
  AnalyzedBrewDraft,
  Bean,
  BrewLog,
  BrewRating,
  ServingSize,
} from '../types/brew';
import {
  buildBrewComparison,
  findBestPreviousLog,
  resolveLogServingSize,
} from '../services/comparison';
import {
  formatServingSize,
  formatTimeSec,
  inferServingSize,
} from '../services/validation';
import { BrewChart } from './BrewChart';
import { CompareChart } from './CompareChart';

interface ReviewModalProps {
  draft: AnalyzedBrewDraft;
  videoBlob: Blob | null;
  hasPendingVideo?: boolean;
  beans: Bean[];
  previousLogs?: BrewLog[];
  onSave: (log: BrewLog, videoBlob: Blob | null) => Promise<void>;
  onCancel: () => void;
}

const QUICK_COMPARE_TAGS = [
  '前回より甘い',
  '前回よりスッキリ',
  '前回より濃い・コクあり',
  '前回より酸味が立つ',
  '前回より苦味・渋みあり',
  '前回より香りが良い',
  '前回より美味しい！',
];

export function ReviewModal({
  draft,
  videoBlob,
  hasPendingVideo = false,
  beans,
  previousLogs = [],
  onSave,
  onCancel,
}: ReviewModalProps) {
  const [beanName, setBeanName] = useState(draft.beanName ?? '');
  const [grindSize, setGrindSize] = useState(draft.grindSize ?? '');
  const [waterTempC, setWaterTempC] = useState(
    draft.waterTempC != null ? String(draft.waterTempC) : ''
  );
  const [doseG, setDoseG] = useState(draft.doseG != null ? String(draft.doseG) : '');
  const [servingSizeOverride, setServingSizeOverride] = useState<ServingSize>(
    draft.servingSize ?? null
  );
  const [totalWaterG, setTotalWaterG] = useState(
    draft.totalWaterG != null ? String(draft.totalWaterG) : ''
  );
  const [totalTimeSec, setTotalTimeSec] = useState(
    draft.totalTimeSec != null ? String(draft.totalTimeSec) : ''
  );
  const [rating, setRating] = useState<BrewRating>(draft.detectedRating);
  const [isCleanHit, setIsCleanHit] = useState(draft.detectedCleanHit);
  const [tastingNote, setTastingNote] = useState(draft.detectedTastingNote);
  const [saving, setSaving] = useState(false);

  // 前回比較用ステート
  const [compareLogIdRaw, setCompareLogIdRaw] = useState<string>('');
  const [compareMetric, setCompareMetric] = useState<'weightG' | 'flowRateGps'>('weightG');

  const numDose = parseFloat(doseG);
  const numWater = parseFloat(totalWaterG);
  const numTime = parseInt(totalTimeSec, 10);
  const numTemp = parseFloat(waterTempC);

  const resolvedServingSize: ServingSize =
    servingSizeOverride ?? inferServingSize(Number.isFinite(numDose) ? numDose : null);

  const computedRatio =
    Number.isFinite(numDose) && numDose > 0 && Number.isFinite(numWater) && numWater > 0
      ? Number((numWater / numDose).toFixed(1))
      : draft.ratio;

  const computedAvgFlow =
    Number.isFinite(numWater) && numWater > 0 && Number.isFinite(numTime) && numTime > 0
      ? Number((numWater / numTime).toFixed(2))
      : draft.avgFlowRateGps;

  // 同じ抽出器具サイズ（1人用 / 2人用）の過去ログのみを比較候補にする
  const sameServingLogs = useMemo(() => {
    if (!resolvedServingSize) return previousLogs;
    return previousLogs.filter(
      (l) => resolveLogServingSize(l) === resolvedServingSize
    );
  }, [previousLogs, resolvedServingSize]);

  const servingLabel = formatServingSize(
    resolvedServingSize,
    Number.isFinite(numDose) ? numDose : null
  );

  // 比較対象の前回ログを自動解決（同じ豆＆同じサイズ ＞ 同じサイズ、手動切替も同サイズ内）
  const defaultPrevMatch = useMemo(
    () => findBestPreviousLog(sameServingLogs, beanName, resolvedServingSize),
    [sameServingLogs, beanName, resolvedServingSize]
  );

  const compareLog: BrewLog | null = useMemo(() => {
    if (sameServingLogs.length === 0) return null;
    if (compareLogIdRaw) {
      const picked = sameServingLogs.find((l) => l.id === compareLogIdRaw);
      if (picked) return picked;
    }
    return defaultPrevMatch?.log ?? sameServingLogs[0] ?? null;
  }, [sameServingLogs, compareLogIdRaw, defaultPrevMatch]);

  const isSameBeanCompare =
    compareLog != null &&
    beanName.trim().toLowerCase() === compareLog.beanName.trim().toLowerCase();

  const comparison = useMemo(() => {
    if (!compareLog) return null;
    return buildBrewComparison(compareLog, {
      beanName: beanName.trim() || '名称未設定の豆',
      grindSize: grindSize.trim() || '中細挽き',
      waterTempC: Number.isFinite(numTemp) ? numTemp : null,
      doseG: Number.isFinite(numDose) ? numDose : null,
      totalWaterG: Number.isFinite(numWater) ? numWater : null,
      totalTimeSec: Number.isFinite(numTime) ? numTime : null,
      ratio: computedRatio,
      avgFlowRateGps: computedAvgFlow,
      phases: draft.phases,
    });
  }, [
    compareLog,
    beanName,
    grindSize,
    numTemp,
    numDose,
    numWater,
    numTime,
    computedRatio,
    computedAvgFlow,
    draft.phases,
  ]);

  // 今回の仮 BrewLog（CompareChart 重ね合わせ用）
  const [previewTimestamp] = useState(() => new Date().toISOString());
  const currentPreviewLog: BrewLog = useMemo(
    () => ({
      id: 'current_draft',
      brewedAt: previewTimestamp,
      beanId: '',
      beanName: beanName.trim() || '今回',
      grindSize: grindSize.trim() || '中細挽き',
      servingSize: resolvedServingSize,
      waterTempC: Number.isFinite(numTemp) ? numTemp : null,
      doseG: Number.isFinite(numDose) ? numDose : null,
      totalWaterG: Number.isFinite(numWater) ? numWater : null,
      totalTimeSec: Number.isFinite(numTime) ? numTime : null,
      ratio: computedRatio,
      avgFlowRateGps: computedAvgFlow,
      phases: draft.phases,
      timeSeries: draft.timeSeries,
      voiceNotes: draft.voiceNotes,
      aiObservation: draft.aiObservation,
      rating,
      isCleanHit,
      tastingNote,
      videoBlobId: null,
    }),
    [
      previewTimestamp,
      beanName,
      grindSize,
      resolvedServingSize,
      numTemp,
      numDose,
      numWater,
      numTime,
      computedRatio,
      computedAvgFlow,
      draft.phases,
      draft.timeSeries,
      draft.voiceNotes,
      draft.aiObservation,
      rating,
      isCleanHit,
      tastingNote,
    ]
  );

  const appendQuickTag = (tag: string) => {
    setTastingNote((prev) => {
      const trimmed = prev.trim();
      if (!trimmed) return `${tag}。`;
      if (trimmed.includes(tag)) return prev;
      return `${trimmed} ${tag}。`;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const id = `brew_${Date.now()}`;
      const log: BrewLog = {
        id,
        brewedAt: new Date().toISOString(),
        beanId: '', // App側でupsertBeanByNameして確定
        beanName: beanName.trim() || '名称未設定の豆',
        grindSize: grindSize.trim() || '中細挽き',
        servingSize: resolvedServingSize,
        waterTempC: Number.isFinite(numTemp) ? numTemp : null,
        doseG: Number.isFinite(numDose) ? numDose : null,
        totalWaterG: Number.isFinite(numWater) ? numWater : null,
        totalTimeSec: Number.isFinite(numTime) ? numTime : null,
        ratio: computedRatio,
        avgFlowRateGps: computedAvgFlow,
        phases: draft.phases,
        timeSeries: draft.timeSeries,
        voiceNotes: draft.voiceNotes,
        aiObservation: draft.aiObservation,
        comparisonNote: draft.comparisonNote?.trim() || undefined,
        rating,
        isCleanHit,
        tastingNote: tastingNote.trim(),
        videoBlobId: null,
      };
      await onSave(log, videoBlob);
    } finally {
      setSaving(false);
    }
  };

  const ratingLabel = (r: BrewRating) =>
    r === 'good' ? '👍 良い' : r === 'normal' ? '😐 普通' : r === 'bad' ? '👎 イマイチ' : '未評価';

  return (
    <form
      onSubmit={handleSubmit}
      style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <h2 style={{ margin: 0, fontSize: '1.08rem' }}>解析結果の確認 ＆ 評価</h2>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => {
            const msg = hasPendingVideo
              ? 'この解析結果を破棄して戻りますか？\n※元の動画は「一時保存中の動画」に残るため、後から再解析できます。'
              : '入力・解析した内容を破棄して戻りますか？';
            if (window.confirm(msg)) {
              onCancel();
            }
          }}
        >
          <X size={16} /> 破棄
        </button>
      </div>

      {draft.warnings.length > 0 && (
        <div className="alert alert-warn">
          <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {draft.warnings.map((w, i) => (
              <div key={i}>{w}</div>
            ))}
          </div>
        </div>
      )}

      {/* LED風サマリー */}
      <div className="led-strip">
        <div className="led-cell">
          <span className="led-label">TIME</span>
          <span className="led-value">
            {formatTimeSec(Number.isFinite(numTime) ? numTime : null)}
          </span>
        </div>
        <div className="led-cell">
          <span className="led-label">WATER</span>
          <span className="led-value accent">
            {Number.isFinite(numWater) ? `${numWater}g` : '--'}
          </span>
        </div>
        <div className="led-cell">
          <span className="led-label">RATIO</span>
          <span className="led-value">
            {computedRatio != null ? `1:${computedRatio}` : '--'}
          </span>
        </div>
        <div className="led-cell">
          <span className="led-label">AVG FLOW</span>
          <span className="led-value">
            {computedAvgFlow != null ? `${computedAvgFlow}g/s` : '--'}
          </span>
        </div>
      </div>

      {/* 抽出条件（タップ修正可能） */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="section-heading" style={{ marginBottom: 0 }}>
          抽出条件（誤読があれば修正）
        </div>
        <div className="field">
          <label className="field-label" htmlFor="review-bean">
            豆の銘柄
          </label>
          <input
            id="review-bean"
            className="input"
            list="bean-suggestions"
            value={beanName}
            onChange={(e) => setBeanName(e.target.value)}
            placeholder="例：エチオピア イルガチェフェ"
          />
          <datalist id="bean-suggestions">
            {beans.map((b) => (
              <option key={b.id} value={b.name} />
            ))}
          </datalist>
        </div>

        <div className="form-grid-2">
          <div className="field">
            <label className="field-label" htmlFor="review-grind">
              挽きの粗さ
            </label>
            <input
              id="review-grind"
              className="input"
              value={grindSize}
              onChange={(e) => setGrindSize(e.target.value)}
              placeholder="例：中細挽き（22クリック）"
            />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="review-temp">
              湯温 (℃)
            </label>
            <input
              id="review-temp"
              type="number"
              step="0.5"
              className="input mono"
              value={waterTempC}
              onChange={(e) => setWaterTempC(e.target.value)}
              placeholder="91.0"
            />
          </div>
        </div>

        <div className="form-grid-3">
          <div className="field">
            <label className="field-label" htmlFor="review-dose">
              粉量 (g)
            </label>
            <input
              id="review-dose"
              type="number"
              step="0.1"
              className="input mono"
              value={doseG}
              onChange={(e) => {
                setDoseG(e.target.value);
                setServingSizeOverride(null);
              }}
            />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="review-water">
              総湯量 (g)
            </label>
            <input
              id="review-water"
              type="number"
              step="0.1"
              className="input mono"
              value={totalWaterG}
              onChange={(e) => setTotalWaterG(e.target.value)}
            />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="review-time">
              総時間 (秒)
            </label>
            <input
              id="review-time"
              type="number"
              className="input mono"
              value={totalTimeSec}
              onChange={(e) => setTotalTimeSec(e.target.value)}
            />
          </div>
        </div>

        <div className="field">
          <span className="field-label">
            抽出器具サイズ（粉量から自動判定：10g付近＝1人用 ／ 20g付近＝2人用）
          </span>
          <div className="chip-row">
            <button
              type="button"
              className={`chip ${resolvedServingSize === '1cup' ? 'active' : ''}`}
              onClick={() => setServingSizeOverride('1cup')}
            >
              1人用
            </button>
            <button
              type="button"
              className={`chip ${resolvedServingSize === '2cup' ? 'active' : ''}`}
              onClick={() => setServingSizeOverride('2cup')}
            >
              2人用
            </button>
          </div>
        </div>
      </div>

      {/* グラフ＆観察・音声メモ */}
      {(draft.timeSeries.length > 0 || draft.phases.length > 0 || Number.isFinite(numWater)) && (
        <div className="card">
          <div className="section-heading">ドリップ状況グラフ（湯量・流速・比率）</div>
          <BrewChart
            timeSeries={draft.timeSeries}
            phases={draft.phases}
            doseG={Number.isFinite(numDose) ? numDose : draft.doseG}
            totalWaterG={Number.isFinite(numWater) ? numWater : draft.totalWaterG}
            totalTimeSec={Number.isFinite(numTime) ? numTime : draft.totalTimeSec}
            height={210}
          />
        </div>
      )}

      {(draft.aiObservation || draft.voiceNotes.length > 0) && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {draft.aiObservation && (
            <div>
              <div className="field-label" style={{ marginBottom: 3 }}>
                AI 観察メモ
              </div>
              <div style={{ fontSize: '0.88rem', color: 'var(--text-primary)' }}>
                {draft.aiObservation}
              </div>
            </div>
          )}
          {draft.voiceNotes.length > 0 && (
            <div>
              <div className="field-label" style={{ marginBottom: 5, display: 'flex', alignItems: 'center', gap: 5 }}>
                <Mic size={13} /> 音声メモ
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                {draft.voiceNotes.map((vn, i) => (
                  <div
                    key={i}
                    style={{
                      fontSize: '0.84rem',
                      display: 'flex',
                      gap: 8,
                      color: 'var(--text-secondary)',
                    }}
                  >
                    <span className="mono" style={{ color: 'var(--accent-copper)' }}>
                      {formatTimeSec(vn.sec)}
                    </span>
                    <span>{vn.text}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ★ 前回との比較パネル（飲み比べ・感想入力の参考：1人用と2人用を分離） */}
      {compareLog && comparison ? (
        <div
          id="previous-comparison-card"
          className="card"
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
            borderColor: 'rgba(217, 138, 78, 0.35)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <div className="section-heading" style={{ marginBottom: 0 }}>
              <GitCompare size={16} color="var(--accent-copper)" />
              前回との比較（{servingLabel ? `${servingLabel}・` : ''}
              {isSameBeanCompare ? '同じ豆' : '直近の抽出'}）
            </div>
            <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
              違いを見ながら感想を記録
            </span>
          </div>

          {/* 比較対象の切替（同じサイズのみ） */}
          <select
            className="select"
            value={compareLog.id}
            onChange={(e) => setCompareLogIdRaw(e.target.value)}
            aria-label="比較する過去ログを選択"
          >
            {sameServingLogs.slice(0, 15).map((l) => (
              <option key={l.id} value={l.id}>
                {l.isCleanHit ? '⭐ ' : ''}
                {l.brewedAt.slice(5, 10)} {l.beanName}（{l.waterTempC ?? '?'}℃ /{' '}
                {formatTimeSec(l.totalTimeSec)}）
              </option>
            ))}
          </select>

          {/* 前回の評価・感想メモの再掲 */}
          <div
            style={{
              background: 'var(--bg-elevated)',
              borderRadius: 10,
              padding: '10px 12px',
              border: '1px solid var(--border-subtle)',
              fontSize: '0.84rem',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                前回の感想（{compareLog.brewedAt.slice(5, 10)}）
              </span>
              <div style={{ display: 'flex', gap: 6 }}>
                {compareLog.isCleanHit && (
                  <span className="badge badge-clean">
                    <Star size={10} fill="currentColor" /> クリーンヒット
                  </span>
                )}
                <span style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                  {ratingLabel(compareLog.rating)}
                </span>
              </div>
            </div>
            <div style={{ color: 'var(--text-primary)' }}>
              {compareLog.tastingNote || '（前回の感想メモは未入力です）'}
            </div>
          </div>

          {/* 多角的なパラメータ差分表 */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '76px 1fr 1fr 84px',
                gap: 6,
                fontSize: '0.72rem',
                color: 'var(--text-muted)',
                padding: '0 8px',
              }}
            >
              <span>要素</span>
              <span>前回</span>
              <span>今回</span>
              <span style={{ textAlign: 'right' }}>差分</span>
            </div>
            {comparison.rows.map((row) => (
              <div
                key={row.label}
                style={{
                  display: 'grid',
                  gridTemplateColumns: '76px 1fr 1fr 84px',
                  gap: 6,
                  alignItems: 'center',
                  padding: '7px 8px',
                  borderRadius: 8,
                  background: row.changed ? 'rgba(217, 138, 78, 0.1)' : 'var(--bg-elevated)',
                  border: row.changed
                    ? '1px solid rgba(217, 138, 78, 0.28)'
                    : '1px solid transparent',
                  fontSize: '0.8rem',
                }}
              >
                <span style={{ color: 'var(--text-secondary)', fontWeight: 500 }}>{row.label}</span>
                <span className="mono" style={{ color: 'var(--text-muted)' }}>{row.prevDisplay}</span>
                <span className="mono" style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{row.currDisplay}</span>
                <span
                  className="mono"
                  style={{
                    textAlign: 'right',
                    fontSize: '0.76rem',
                    fontWeight: row.changed ? 700 : 400,
                    color: row.changed ? 'var(--accent-copper)' : 'var(--text-muted)',
                  }}
                >
                  {row.deltaText}
                </span>
              </div>
            ))}
          </div>

          {/* 今回 vs 前回のカーブ重ね合わせ比較 */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <span className="field-label">カーブ比較（実線：前回 ／ 破線：今回）</span>
              <div className="chip-row" style={{ gap: 6 }}>
                <button
                  type="button"
                  className={`chip ${compareMetric === 'weightG' ? 'active' : ''}`}
                  style={{ padding: '4px 9px', fontSize: '0.72rem' }}
                  onClick={() => setCompareMetric('weightG')}
                >
                  湯量 (g)
                </button>
                <button
                  type="button"
                  className={`chip ${compareMetric === 'flowRateGps' ? 'active' : ''}`}
                  style={{ padding: '4px 9px', fontSize: '0.72rem' }}
                  onClick={() => setCompareMetric('flowRateGps')}
                >
                  流速 (g/s)
                </button>
              </div>
            </div>
            <CompareChart
              baseLog={compareLog}
              targetLog={currentPreviewLog}
              metric={compareMetric}
            />
          </div>

          {/* Gemini の前回比較コメント */}
          {draft.comparisonNote && (
            <div
              style={{
                background: 'var(--accent-copper-dim)',
                border: '1px solid rgba(217, 138, 78, 0.3)',
                borderRadius: 10,
                padding: '10px 12px',
                fontSize: '0.84rem',
              }}
            >
              <div
                className="field-label"
                style={{
                  color: 'var(--accent-copper)',
                  marginBottom: 4,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 5,
                }}
              >
                <Sparkles size={13} /> Gemini の前回比較コメント
              </div>
              <div>{draft.comparisonNote}</div>
            </div>
          )}

          {/* 味への影響ヒント */}
          {comparison.tasteImpactHints.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <div
                className="field-label"
                style={{ display: 'flex', alignItems: 'center', gap: 5, color: 'var(--accent-gold)' }}
              >
                <Lightbulb size={13} /> 今回と前回の違いが味に効きそうなポイント
              </div>
              <ul
                style={{
                  margin: 0,
                  paddingLeft: 18,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                  fontSize: '0.81rem',
                  color: 'var(--text-secondary)',
                }}
              >
                {comparison.tasteImpactHints.map((hint, idx) => (
                  <li key={idx}>{hint}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      ) : previousLogs.length > 0 && servingLabel ? (
        <div
          className="card"
          style={{
            fontSize: '0.82rem',
            color: 'var(--text-secondary)',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <GitCompare size={15} color="var(--text-muted)" style={{ flexShrink: 0 }} />
          <span>
            まだ <strong>{servingLabel}</strong> の過去ログがありません（1人用と2人用は分けて比較します）。次回から {servingLabel} 同士で自動比較されます。
          </span>
        </div>
      ) : null}

      {/* 飲んだ後の評価 */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="section-heading" style={{ marginBottom: 0 }}>
          飲んだ感想 ＆ 評価
        </div>

        <div className="rating-group">
          <button
            type="button"
            className={`rating-btn ${rating === 'good' ? 'selected-good' : ''}`}
            onClick={() => setRating(rating === 'good' ? null : 'good')}
          >
            <ThumbsUp size={18} />
            <span>良い</span>
          </button>
          <button
            type="button"
            className={`rating-btn ${rating === 'normal' ? 'selected-normal' : ''}`}
            onClick={() => setRating(rating === 'normal' ? null : 'normal')}
          >
            <Meh size={18} />
            <span>普通</span>
          </button>
          <button
            type="button"
            className={`rating-btn ${rating === 'bad' ? 'selected-bad' : ''}`}
            onClick={() => setRating(rating === 'bad' ? null : 'bad')}
          >
            <ThumbsDown size={18} />
            <span>イマイチ</span>
          </button>
        </div>

        <button
          id="btn-clean-hit-toggle"
          type="button"
          className={`clean-hit-toggle ${isCleanHit ? 'active' : ''}`}
          onClick={() => {
            const next = !isCleanHit;
            setIsCleanHit(next);
            if (next && rating !== 'good') setRating('good');
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Star
              size={20}
              color={isCleanHit ? 'var(--accent-gold)' : 'var(--text-muted)'}
              fill={isCleanHit ? 'var(--accent-gold)' : 'none'}
            />
            <div>
              <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>
                クリーンヒット（ベスト抽出）
              </div>
              <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                {videoBlob
                  ? isCleanHit
                    ? 'この回の元動画もスマホ内に保存します'
                    : 'OFFの場合は数値ログのみ保存し動画は破棄します'
                  : 'ベストな抽出としてマークします'}
              </div>
            </div>
          </div>
          {isCleanHit && <Check size={18} color="var(--accent-gold)" />}
        </button>

        {compareLog && (
          <div className="field">
            <span className="field-label">前回と比べた感想をワンタップ追記</span>
            <div className="chip-row" style={{ gap: 6 }}>
              {QUICK_COMPARE_TAGS.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  className="chip"
                  style={{ padding: '5px 10px', fontSize: '0.76rem' }}
                  onClick={() => appendQuickTag(tag)}
                >
                  ＋ {tag}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="field">
          <label className="field-label" htmlFor="review-note">
            一言感想メモ
          </label>
          <textarea
            id="review-note"
            className="textarea"
            value={tastingNote}
            onChange={(e) => setTastingNote(e.target.value)}
            placeholder="例：前回より湯温を1℃下げたら渋みが消えて甘みが増した！"
          />
        </div>
      </div>

      <button
        id="btn-save-brew-log"
        type="submit"
        className="btn btn-primary btn-full"
        disabled={saving}
      >
        <Save size={17} />
        {saving
          ? '保存中...'
          : isCleanHit && videoBlob
            ? 'ログと⭐動画を保存する'
            : 'この内容でログを保存する'}
      </button>
    </form>
  );
}
