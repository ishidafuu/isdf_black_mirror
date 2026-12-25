import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Compass,
  GitCompare,
  Sparkles,
  Star,
} from 'lucide-react';
import type { AiBeanReport, AppSettings, Bean, BrewLog } from '../types/brew';
import { db } from '../db/database';
import { analyzeBeanBestConditions } from '../services/gemini';
import { formatTimeSec } from '../services/validation';
import { CompareChart } from './CompareChart';

interface AnalyticsViewProps {
  logs: BrewLog[];
  beans: Bean[];
  settings: AppSettings;
  onOpenSettings: () => void;
  onStartOptimalGuide?: (beanKey: string) => void;
}

export function AnalyticsView({
  logs,
  beans,
  settings,
  onOpenSettings,
  onStartOptimalGuide,
}: AnalyticsViewProps) {
  const beansWithLogs = useMemo(
    () =>
      beans
        .filter((b) => logs.some((l) => l.beanId === b.id))
        .sort(
          (a, b) =>
            logs.filter((l) => l.beanId === b.id).length -
            logs.filter((l) => l.beanId === a.id).length
        ),
    [beans, logs]
  );

  const [selectedBeanIdRaw, setSelectedBeanId] = useState<string>('');
  const [baseLogIdRaw, setBaseLogId] = useState<string>('');
  const [targetLogIdRaw, setTargetLogId] = useState<string>('');
  const [metric, setMetric] = useState<'weightG' | 'flowRateGps'>('weightG');

  const [report, setReport] = useState<AiBeanReport | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const selectedBeanId = beansWithLogs.some((b) => b.id === selectedBeanIdRaw)
    ? selectedBeanIdRaw
    : (beansWithLogs[0]?.id ?? '');

  const beanLogs = useMemo(
    () => logs.filter((l) => l.beanId === selectedBeanId),
    [logs, selectedBeanId]
  );

  const defaultBaseLog = beanLogs.find((l) => l.isCleanHit) ?? beanLogs[0] ?? null;
  const defaultTargetLog =
    beanLogs.find((l) => l.id !== defaultBaseLog?.id) ?? defaultBaseLog;

  const baseLogId = beanLogs.some((l) => l.id === baseLogIdRaw)
    ? baseLogIdRaw
    : (defaultBaseLog?.id ?? '');
  const targetLogId = beanLogs.some((l) => l.id === targetLogIdRaw)
    ? targetLogIdRaw
    : (defaultTargetLog?.id ?? '');

  // 選択中の豆に紐づく最新の保存済みAIレポートを読み込む
  useEffect(() => {
    let cancelled = false;
    const loadReport = async () => {
      if (!selectedBeanId) {
        if (!cancelled) setReport(null);
        return;
      }
      const list = await db.aiReports
        .where('beanId')
        .equals(selectedBeanId)
        .toArray();
      list.sort((a, b) => b.generatedAt.localeCompare(a.generatedAt));
      if (!cancelled) setReport(list[0] ?? null);
    };
    void loadReport();
    return () => {
      cancelled = true;
    };
  }, [selectedBeanId]);

  const baseLog = beanLogs.find((l) => l.id === baseLogId) ?? null;
  const targetLog = beanLogs.find((l) => l.id === targetLogId) ?? null;
  const selectedBean = beansWithLogs.find((b) => b.id === selectedBeanId) ?? null;

  const handleRunAiAnalysis = async () => {
    if (!selectedBean || beanLogs.length === 0) return;
    setErrorMsg(null);
    setAnalyzing(true);
    try {
      const newReport = await analyzeBeanBestConditions({
        apiKey: settings.geminiApiKey,
        model: settings.geminiModel,
        beanId: selectedBean.id,
        beanName: selectedBean.name,
        logs: beanLogs,
      });
      await db.aiReports.put(newReport);
      setReport(newReport);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setAnalyzing(false);
    }
  };

  if (beansWithLogs.length === 0) {
    return (
      <div className="card" style={{ textAlign: 'center', padding: 30, color: 'var(--text-secondary)' }}>
        抽出ログが溜まると、ここでグラフの重ね合わせ比較や Gemini によるベスト条件分析ができます。
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* 対象の豆を選択 */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <label className="field-label" htmlFor="analytics-bean">
          分析する豆を選択
        </label>
        <select
          id="analytics-bean"
          className="select"
          value={selectedBeanId}
          onChange={(e) => setSelectedBeanId(e.target.value)}
        >
          {beansWithLogs.map((b) => {
            const c = logs.filter((l) => l.beanId === b.id).length;
            const stars = logs.filter((l) => l.beanId === b.id && l.isCleanHit).length;
            return (
              <option key={b.id} value={b.id}>
                {b.name}（{c}回{stars > 0 ? ` / ⭐${stars}` : ''}）
              </option>
            );
          })}
        </select>

        {onStartOptimalGuide && selectedBean && (
          <button
            type="button"
            className="btn btn-secondary btn-sm btn-full"
            onClick={() => onStartOptimalGuide(selectedBean.id || selectedBean.name)}
          >
            <Compass size={15} color="var(--accent-copper)" />
            この豆の最適ドリップでガイド付き録画する
          </button>
        )}
      </div>

      {/* Gemini ベスト条件分析 */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <div className="section-heading" style={{ marginBottom: 0 }}>
            <Sparkles size={16} color="var(--accent-copper)" /> Gemini ベスト条件分析
          </div>
          <button
            id="btn-run-ai-bean-analysis"
            type="button"
            className="btn btn-primary btn-sm"
            onClick={handleRunAiAnalysis}
            disabled={analyzing || !settings.geminiApiKey}
          >
            <Sparkles size={14} />
            {analyzing ? '分析中...' : report ? '最新ログで再分析' : 'AIで分析する'}
          </button>
        </div>

        {!settings.geminiApiKey && (
          <div className="alert alert-warn">
            <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              Gemini API キーを設定すると、溜まった {beanLogs.length} 回分のログからベストな湯温・挽き目・注ぎ方を自動要約できます。
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ marginLeft: 8 }}
                onClick={onOpenSettings}
              >
                設定へ
              </button>
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="alert alert-error">
            <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
            <div>{errorMsg}</div>
          </div>
        )}

        {report ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, fontSize: '0.88rem' }}>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
              {report.analyzedLogCount}回分のログから生成（
              {new Date(report.generatedAt).toLocaleString('ja-JP')}）
            </div>

            <div className="led-strip" style={{ gridTemplateColumns: 'repeat(2, 1fr)', rowGap: 10 }}>
              <div className="led-cell">
                <span className="led-label">RECOMMENDED TEMP</span>
                <span className="led-value accent">{report.recommendedRecipe.waterTempC}</span>
              </div>
              <div className="led-cell">
                <span className="led-label">GRIND SIZE</span>
                <span className="led-value" style={{ fontSize: '0.92rem' }}>
                  {report.recommendedRecipe.grindSize}
                </span>
              </div>
              <div className="led-cell">
                <span className="led-label">DOSE / WATER</span>
                <span className="led-value" style={{ fontSize: '0.92rem' }}>
                  {report.recommendedRecipe.doseG} → {report.recommendedRecipe.totalWaterG}
                </span>
              </div>
              <div className="led-cell">
                <span className="led-label">TARGET TIME</span>
                <span className="led-value">{report.recommendedRecipe.totalTimeSec}</span>
              </div>
            </div>

            <div>
              <div className="field-label" style={{ color: 'var(--accent-gold)', marginBottom: 4 }}>
                ⭐ 高評価・クリーンヒットの共通点
              </div>
              <div>{report.bestConditionsSummary}</div>
            </div>

            <div>
              <div className="field-label" style={{ color: 'var(--status-bad)', marginBottom: 4 }}>
                イマイチ回の原因傾向
              </div>
              <div style={{ color: 'var(--text-secondary)' }}>{report.negativePatternsSummary}</div>
            </div>

            <div
              style={{
                background: 'var(--accent-copper-dim)',
                border: '1px solid rgba(217, 138, 78, 0.28)',
                borderRadius: 10,
                padding: '10px 12px',
              }}
            >
              <div className="field-label" style={{ color: 'var(--accent-copper)', marginBottom: 3 }}>
                次回試す1ポイント提案
              </div>
              <div>{report.nextSuggestion}</div>
            </div>
          </div>
        ) : (
          <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
            「AIで分析する」を押すと、この豆の過去 {beanLogs.length} 回分のログ（湯温・挽き目・流速・感想）を軽量テキストで Gemini に送り、ベスト条件と次回提案をまとめます。
          </div>
        )}
      </div>

      {/* グラフの重ね合わせ比較 */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="section-heading" style={{ marginBottom: 0 }}>
          <GitCompare size={16} color="var(--accent-gold)" /> 2回の抽出を重ねて比較
        </div>

        {beanLogs.length < 2 ? (
          <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
            同じ豆のログが2回以上溜まると、グラフの重ね合わせ比較ができます。
          </div>
        ) : (
          <>
            <div className="form-grid-2">
              <div className="field">
                <label className="field-label" style={{ color: 'var(--accent-gold)' }}>
                  基準回（実線・ゴールド）
                </label>
                <select
                  className="select"
                  value={baseLogId}
                  onChange={(e) => setBaseLogId(e.target.value)}
                >
                  {beanLogs.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.isCleanHit ? '⭐ ' : ''}
                      {l.brewedAt.slice(5, 10)} / {l.waterTempC ?? '?'}℃ /{' '}
                      {formatTimeSec(l.totalTimeSec)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label className="field-label" style={{ color: 'var(--accent-teal)' }}>
                  比較回（破線・ティール）
                </label>
                <select
                  className="select"
                  value={targetLogId}
                  onChange={(e) => setTargetLogId(e.target.value)}
                >
                  {beanLogs.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.isCleanHit ? '⭐ ' : ''}
                      {l.brewedAt.slice(5, 10)} / {l.waterTempC ?? '?'}℃ /{' '}
                      {formatTimeSec(l.totalTimeSec)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="chip-row">
              <button
                type="button"
                className={`chip ${metric === 'weightG' ? 'active' : ''}`}
                onClick={() => setMetric('weightG')}
              >
                総湯量カーブ (g)
              </button>
              <button
                type="button"
                className={`chip ${metric === 'flowRateGps' ? 'active' : ''}`}
                onClick={() => setMetric('flowRateGps')}
              >
                流速カーブ (g/s)
              </button>
            </div>

            {baseLog && targetLog && (
              <>
                <CompareChart baseLog={baseLog} targetLog={targetLog} metric={metric} />

                {/* 数値差分テーブル */}
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '90px 1fr 1fr',
                    gap: 8,
                    fontSize: '0.82rem',
                    paddingTop: 8,
                    borderTop: '1px solid var(--border-subtle)',
                  }}
                >
                  <div style={{ color: 'var(--text-muted)' }}>項目</div>
                  <div style={{ color: 'var(--accent-gold)', fontWeight: 600 }}>
                    {baseLog.isCleanHit && <Star size={11} fill="currentColor" />} 基準回
                  </div>
                  <div style={{ color: 'var(--accent-teal)', fontWeight: 600 }}>比較回</div>

                  <div style={{ color: 'var(--text-muted)' }}>湯温</div>
                  <div className="mono">{baseLog.waterTempC ?? '--'}℃</div>
                  <div className="mono">{targetLog.waterTempC ?? '--'}℃</div>

                  <div style={{ color: 'var(--text-muted)' }}>挽き目</div>
                  <div>{baseLog.grindSize || '--'}</div>
                  <div>{targetLog.grindSize || '--'}</div>

                  <div style={{ color: 'var(--text-muted)' }}>粉 / 湯量</div>
                  <div className="mono">
                    {baseLog.doseG ?? '--'}g / {baseLog.totalWaterG ?? '--'}g
                  </div>
                  <div className="mono">
                    {targetLog.doseG ?? '--'}g / {targetLog.totalWaterG ?? '--'}g
                  </div>

                  <div style={{ color: 'var(--text-muted)' }}>総時間</div>
                  <div className="mono">{formatTimeSec(baseLog.totalTimeSec)}</div>
                  <div className="mono">{formatTimeSec(targetLog.totalTimeSec)}</div>

                  <div style={{ color: 'var(--text-muted)' }}>感想</div>
                  <div style={{ color: 'var(--text-secondary)' }}>{baseLog.tastingNote || '-'}</div>
                  <div style={{ color: 'var(--text-secondary)' }}>{targetLog.tastingNote || '-'}</div>
                </div>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
