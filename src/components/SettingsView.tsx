import { useRef, useState } from 'react';
import {
  CheckCircle2,
  Coffee,
  Database,
  Download,
  ExternalLink,
  KeyRound,
  Plus,
  Save,
  Trash2,
  Upload,
  Wifi,
  XCircle,
} from 'lucide-react';
import type { AppSettings, Bean } from '../types/brew';
import {
  db,
  exportAllLogsCsv,
  exportAllLogsJson,
  importAllLogsJson,
  upsertBeanByName,
} from '../db/database';
import { testGeminiConnection } from '../services/gemini';

interface SettingsViewProps {
  settings: AppSettings;
  beans: Bean[];
  logCount: number;
  onUpdateSettings: (patch: Partial<Omit<AppSettings, 'id'>>) => Promise<void>;
  onRefreshAll: () => Promise<void>;
  onLoadSampleData: () => Promise<void>;
}

const MODEL_OPTIONS = [
  { value: 'gemini-3.5-flash-lite', label: 'gemini-3.5-flash-lite（推奨・高速・低コスト）' },
  { value: 'gemini-3.8-flash', label: 'gemini-3.8-flash（高精度 Flash・バランス型）' },
  { value: 'gemini-4-hydrogen', label: 'gemini-4-hydrogen（Gemini 4 汎用・高品質）' },
  { value: 'gemini-4-neon', label: 'gemini-4-neon（Gemini 4 最上位分析向け）' },
];

export function SettingsView({
  settings,
  beans,
  logCount,
  onUpdateSettings,
  onRefreshAll,
  onLoadSampleData,
}: SettingsViewProps) {
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const [apiKey, setApiKey] = useState(settings.geminiApiKey);
  const [model, setModel] = useState(settings.geminiModel);
  const [equipment, setEquipment] = useState(settings.defaultEquipment);
  const [lastGrind, setLastGrind] = useState(settings.lastGrindSize);
  const [savedNotice, setSavedNotice] = useState(false);

  const [testingApi, setTestingApi] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);

  const [importStatus, setImportStatus] = useState<{ ok: boolean; message: string } | null>(null);

  const [newBeanName, setNewBeanName] = useState('');
  const [newBeanRoast, setNewBeanRoast] = useState('');

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    await onUpdateSettings({
      geminiApiKey: apiKey.trim(),
      geminiModel: model,
      defaultEquipment: equipment.trim(),
      lastGrindSize: lastGrind.trim() || '中細挽き',
    });
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 1800);
  };

  const handleTestConnection = async () => {
    setTestingApi(true);
    setTestResult(null);
    try {
      const res = await testGeminiConnection(apiKey, model);
      setTestResult(res);
    } finally {
      setTestingApi(false);
    }
  };

  const handleAddBean = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBeanName.trim()) return;
    await upsertBeanByName(newBeanName.trim(), newBeanRoast.trim());
    setNewBeanName('');
    setNewBeanRoast('');
    await onRefreshAll();
  };

  const handleDeleteBean = async (id: string) => {
    if (!window.confirm('この豆をリストから削除しますか？（既存の抽出ログは残ります）')) return;
    await db.beans.delete(id);
    await onRefreshAll();
  };

  const downloadTextFile = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportJson = async () => {
    const json = await exportAllLogsJson();
    downloadTextFile(
      json,
      `black_mirror_brew_logs_${new Date().toISOString().slice(0, 10)}.json`,
      'application/json'
    );
  };

  const handleExportCsv = async () => {
    const csv = await exportAllLogsCsv();
    downloadTextFile(
      csv,
      `black_mirror_brew_logs_${new Date().toISOString().slice(0, 10)}.csv`,
      'text/csv;charset=utf-8'
    );
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportStatus(null);
    try {
      const text = await file.text();
      const result = await importAllLogsJson(text);
      await onRefreshAll();
      setImportStatus({
        ok: true,
        message: `復元しました（ログ ${result.logsCount}件・豆 ${result.beansCount}件・AIレポート ${result.reportsCount}件）`,
      });
    } catch (err) {
      setImportStatus({
        ok: false,
        message: err instanceof Error ? err.message : 'JSONの読み込みに失敗しました。',
      });
    }
  };

  const handleClearAll = async () => {
    if (!window.confirm('すべての抽出ログ・豆・保存動画・一時保存動画を端末内から削除しますか？')) return;
    await Promise.all([
      db.brewLogs.clear(),
      db.videos.clear(),
      db.pendingVideos.clear(),
      db.beans.clear(),
      db.aiReports.clear(),
    ]);
    await onRefreshAll();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Gemini API 設定 */}
      <form
        onSubmit={handleSaveSettings}
        className="card"
        style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
      >
        <div className="section-heading" style={{ marginBottom: 0 }}>
          <KeyRound size={16} color="var(--accent-copper)" /> Gemini API ＆ 基本設定
        </div>

        <div className="field">
          <label className="field-label" htmlFor="setting-api-key">
            Gemini API キー（この端末内のみに保存）
          </label>
          <input
            id="setting-api-key"
            type="password"
            className="input mono"
            value={apiKey}
            onChange={(e) => {
              setApiKey(e.target.value);
              setTestResult(null);
            }}
            placeholder="AIza..."
            autoComplete="off"
          />
          <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: 2 }}>
            Google AI Pro / Ultra の月間 API クレジットを紐づけたキーが使えます。{' '}
            <a
              href="https://aistudio.google.com/apikey"
              target="_blank"
              rel="noreferrer"
              style={{ color: 'var(--accent-copper)', display: 'inline-flex', alignItems: 'center', gap: 3 }}
            >
              Google AI Studio <ExternalLink size={11} />
            </a>
          </div>
        </div>

        <div className="field">
          <label className="field-label" htmlFor="setting-model">
            解析に使用するモデル
          </label>
          <select
            id="setting-model"
            className="select"
            value={model}
            onChange={(e) => {
              setModel(e.target.value);
              setTestResult(null);
            }}
          >
            {MODEL_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        {testResult && (
          <div className={`alert ${testResult.ok ? 'alert-info' : 'alert-error'}`}>
            {testResult.ok ? (
              <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: 2 }} />
            ) : (
              <XCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
            )}
            <div>{testResult.message}</div>
          </div>
        )}

        <div className="field">
          <label className="field-label" htmlFor="setting-grind">
            デフォルト挽きの粗さ（指定がないときに自動引き継ぎ）
          </label>
          <input
            id="setting-grind"
            className="input"
            value={lastGrind}
            onChange={(e) => setLastGrind(e.target.value)}
            placeholder="例：中細挽き（22クリック）"
          />
        </div>

        <div className="field">
          <label className="field-label" htmlFor="setting-equipment">
            固定の抽出器具（メモ用）
          </label>
          <input
            id="setting-equipment"
            className="input"
            value={equipment}
            onChange={(e) => setEquipment(e.target.value)}
          />
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleTestConnection}
            disabled={testingApi || !apiKey.trim()}
          >
            <Wifi size={15} />
            {testingApi ? '確認中...' : '接続テスト'}
          </button>
          <button
            id="btn-save-settings"
            type="submit"
            className="btn btn-primary"
            style={{ flex: 1 }}
          >
            <Save size={16} />
            {savedNotice ? '設定を保存しました！' : '設定を保存'}
          </button>
        </div>
      </form>

      {/* 豆マスタ管理 */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="section-heading" style={{ marginBottom: 0 }}>
          <Coffee size={16} color="var(--accent-copper)" /> 登録済みの豆リスト（{beans.length}件）
        </div>
        <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
          ここに登録された豆は、Gemini が動画・音声から豆の銘柄を読み取る際の照合辞書として使われ、表記ゆれを防ぎます。
        </div>

        <form onSubmit={handleAddBean} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input
            className="input"
            style={{ flex: '2 1 180px' }}
            value={newBeanName}
            onChange={(e) => setNewBeanName(e.target.value)}
            placeholder="豆の銘柄を追加（例：ケニア AA）"
          />
          <input
            className="input"
            style={{ flex: '1 1 110px' }}
            value={newBeanRoast}
            onChange={(e) => setNewBeanRoast(e.target.value)}
            placeholder="焙煎度（任意）"
          />
          <button type="submit" className="btn btn-secondary">
            <Plus size={16} /> 追加
          </button>
        </form>

        {beans.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {beans.map((b) => (
              <div
                key={b.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '8px 12px',
                  background: 'var(--bg-elevated)',
                  borderRadius: 8,
                  fontSize: '0.88rem',
                }}
              >
                <div>
                  <strong>{b.name}</strong>
                  {b.roastLevel && (
                    <span style={{ color: 'var(--text-muted)', marginLeft: 8, fontSize: '0.78rem' }}>
                      {b.roastLevel}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => handleDeleteBean(b.id)}
                  aria-label={`${b.name}を削除`}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* バックアップ・データ管理 */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="section-heading" style={{ marginBottom: 0 }}>
          <Database size={16} /> バックアップ ＆ 復元（現在 {logCount} 件）
        </div>
        <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
          データはすべてスマホ内（IndexedDB）に保存されています。Google Drive 等へのバックアップや、機種変更時の復元にご利用ください。
        </div>

        <div className="form-grid-2">
          <button type="button" className="btn btn-secondary" onClick={handleExportJson}>
            <Download size={15} /> JSON 書き出し
          </button>
          <button type="button" className="btn btn-secondary" onClick={handleExportCsv}>
            <Download size={15} /> CSV 書き出し
          </button>
        </div>

        <button
          type="button"
          className="btn btn-secondary btn-full"
          onClick={() => importInputRef.current?.click()}
        >
          <Upload size={15} /> JSON バックアップから復元
        </button>
        <input
          ref={importInputRef}
          type="file"
          accept="application/json,.json"
          style={{ display: 'none' }}
          onChange={handleImportJson}
        />

        {importStatus && (
          <div className={`alert ${importStatus.ok ? 'alert-info' : 'alert-error'}`}>
            <div>{importStatus.message}</div>
          </div>
        )}

        <div
          style={{
            display: 'flex',
            gap: 10,
            paddingTop: 10,
            borderTop: '1px solid var(--border-subtle)',
            flexWrap: 'wrap',
          }}
        >
          <button
            id="btn-seed-samples-settings"
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onLoadSampleData}
          >
            サンプルログを追加
          </button>
          <button
            type="button"
            className="btn btn-danger btn-sm"
            onClick={handleClearAll}
          >
            <Trash2 size={14} /> 全データを初期化
          </button>
        </div>
      </div>
    </div>
  );
}
