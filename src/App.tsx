import { useCallback, useEffect, useState } from 'react';
import { Coffee } from 'lucide-react';
import type { AnalyzedBrewDraft, AppSettings, Bean, BrewLog } from './types/brew';
import {
  DEFAULT_SETTINGS,
  db,
  getSettings,
  saveBrewLogWithVideo,
  seedSampleData,
  updateSettings,
  upsertBeanByName,
} from './db/database';
import { BottomNav, type TabKey } from './components/BottomNav';
import { RecorderView } from './components/RecorderView';
import { ReviewModal } from './components/ReviewModal';
import { LogListView } from './components/LogListView';
import { LogDetailView } from './components/LogDetailView';
import { AnalyticsView } from './components/AnalyticsView';
import { SettingsView } from './components/SettingsView';

export function App() {
  const [activeTab, setActiveTab] = useState<TabKey>('record');
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [beans, setBeans] = useState<Bean[]>([]);
  const [logs, setLogs] = useState<BrewLog[]>([]);
  const [selectedLogId, setSelectedLogId] = useState<string | null>(null);

  const [reviewDraft, setReviewDraft] = useState<AnalyzedBrewDraft | null>(null);
  const [reviewVideoBlob, setReviewVideoBlob] = useState<Blob | null>(null);

  const refreshAll = useCallback(async () => {
    const [s, b, l] = await Promise.all([
      getSettings(),
      db.beans.orderBy('lastUsedAt').reverse().toArray(),
      db.brewLogs.orderBy('brewedAt').reverse().toArray(),
    ]);
    setSettings(s);
    setBeans(b);
    setLogs(l);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const init = async () => {
      const [s, b, l] = await Promise.all([
        getSettings(),
        db.beans.orderBy('lastUsedAt').reverse().toArray(),
        db.brewLogs.orderBy('brewedAt').reverse().toArray(),
      ]);
      if (cancelled) return;
      setSettings(s);
      setBeans(b);
      setLogs(l);
    };
    void init();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleUpdateSettings = async (patch: Partial<Omit<AppSettings, 'id'>>) => {
    const next = await updateSettings(patch);
    setSettings(next);
  };

  const handleAnalyzed = (draft: AnalyzedBrewDraft, videoBlob: Blob | null) => {
    setReviewDraft(draft);
    setReviewVideoBlob(videoBlob);
  };

  const handleSaveReviewedLog = async (log: BrewLog, videoBlob: Blob | null) => {
    const bean = await upsertBeanByName(log.beanName);
    await saveBrewLogWithVideo({ ...log, beanId: bean.id, beanName: bean.name }, videoBlob);
    setReviewDraft(null);
    setReviewVideoBlob(null);
    await refreshAll();
    setSelectedLogId(log.id);
    setActiveTab('logs');
  };

  const handleLoadSampleData = async () => {
    await seedSampleData();
    await refreshAll();
  };

  const selectedLog = selectedLogId ? logs.find((l) => l.id === selectedLogId) ?? null : null;

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand-mark">
          <div className="brand-logo" aria-hidden="true">
            <Coffee size={17} />
          </div>
          <div>
            <h1 className="brand-title">Black Mirror Brew Log</h1>
            <div className="brand-subtitle">TIMEMORE BASIC 3 • GEMINI ANALYZER</div>
          </div>
        </div>
        <div className="mono" style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
          {logs.length} brews
        </div>
      </header>

      <main className="main-content">
        {reviewDraft ? (
          <ReviewModal
            draft={reviewDraft}
            videoBlob={reviewVideoBlob}
            beans={beans}
            onSave={handleSaveReviewedLog}
            onCancel={() => {
              setReviewDraft(null);
              setReviewVideoBlob(null);
            }}
          />
        ) : activeTab === 'record' ? (
          <RecorderView
            settings={settings}
            beans={beans}
            onAnalyzed={handleAnalyzed}
            onOpenSettings={() => setActiveTab('settings')}
          />
        ) : activeTab === 'logs' ? (
          selectedLog ? (
            <LogDetailView
              key={selectedLog.id}
              log={selectedLog}
              onBack={() => setSelectedLogId(null)}
              onChanged={refreshAll}
            />
          ) : (
            <LogListView
              logs={logs}
              beans={beans}
              onSelectLog={(l) => setSelectedLogId(l.id)}
              onLoadSampleData={handleLoadSampleData}
            />
          )
        ) : activeTab === 'analytics' ? (
          <AnalyticsView
            logs={logs}
            beans={beans}
            settings={settings}
            onOpenSettings={() => setActiveTab('settings')}
          />
        ) : (
          <SettingsView
            settings={settings}
            beans={beans}
            logCount={logs.length}
            onUpdateSettings={handleUpdateSettings}
            onRefreshAll={refreshAll}
            onLoadSampleData={handleLoadSampleData}
          />
        )}
      </main>

      {!reviewDraft && (
        <BottomNav
          activeTab={activeTab}
          onChange={(tab) => {
            setActiveTab(tab);
            if (tab !== 'logs') setSelectedLogId(null);
          }}
        />
      )}
    </div>
  );
}

export default App;
