import { useCallback, useEffect, useState } from 'react';
import { Coffee } from 'lucide-react';
import type {
  AnalyzedBrewDraft,
  AppSettings,
  Bean,
  BrewLog,
  PendingVideo,
} from './types/brew';
import {
  DEFAULT_SETTINGS,
  db,
  deletePendingVideo,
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
  const [pendingVideos, setPendingVideos] = useState<PendingVideo[]>([]);
  const [selectedLogId, setSelectedLogId] = useState<string | null>(null);

  const [reviewDraft, setReviewDraft] = useState<AnalyzedBrewDraft | null>(null);
  const [reviewVideoBlob, setReviewVideoBlob] = useState<Blob | null>(null);
  const [reviewPendingVideoId, setReviewPendingVideoId] = useState<string | null>(null);
  const [busyLabel, setBusyLabel] = useState<string | null>(null);
  const [selectedGuideId, setSelectedGuideId] = useState<string | null>(null);
  const [guideEnabled, setGuideEnabled] = useState<boolean>(false);

  const handleStartGuideWithId = (guideId: string) => {
    setSelectedGuideId(guideId);
    setGuideEnabled(true);
    setSelectedLogId(null);
    setActiveTab('record');
  };

  const refreshAll = useCallback(async () => {
    const [s, b, l, p] = await Promise.all([
      getSettings(),
      db.beans.orderBy('lastUsedAt').reverse().toArray(),
      db.brewLogs.orderBy('brewedAt').reverse().toArray(),
      db.pendingVideos.orderBy('createdAt').reverse().toArray(),
    ]);
    setSettings(s);
    setBeans(b);
    setLogs(l);
    setPendingVideos(p);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const init = async () => {
      const [s, b, l, p] = await Promise.all([
        getSettings(),
        db.beans.orderBy('lastUsedAt').reverse().toArray(),
        db.brewLogs.orderBy('brewedAt').reverse().toArray(),
        db.pendingVideos.orderBy('createdAt').reverse().toArray(),
      ]);
      if (cancelled) return;
      setSettings(s);
      setBeans(b);
      setLogs(l);
      setPendingVideos(p);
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

  const handleAnalyzed = (
    draft: AnalyzedBrewDraft,
    videoBlob: Blob | null,
    pendingVideoId: string | null
  ) => {
    setReviewDraft(draft);
    setReviewVideoBlob(videoBlob);
    setReviewPendingVideoId(pendingVideoId);
  };

  const handleSaveReviewedLog = async (log: BrewLog, videoBlob: Blob | null) => {
    const bean = await upsertBeanByName(log.beanName);
    await saveBrewLogWithVideo({ ...log, beanId: bean.id, beanName: bean.name }, videoBlob);
    if (reviewPendingVideoId) {
      await deletePendingVideo(reviewPendingVideoId);
    }
    setReviewDraft(null);
    setReviewVideoBlob(null);
    setReviewPendingVideoId(null);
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
            hasPendingVideo={Boolean(reviewPendingVideoId)}
            beans={beans}
            previousLogs={logs}
            onSave={handleSaveReviewedLog}
            onCancel={() => {
              setReviewDraft(null);
              setReviewVideoBlob(null);
              setReviewPendingVideoId(null);
            }}
          />
        ) : activeTab === 'record' ? (
          <RecorderView
            settings={settings}
            beans={beans}
            logs={logs}
            pendingVideos={pendingVideos}
            guideEnabled={guideEnabled}
            selectedGuideId={selectedGuideId}
            onToggleGuideEnabled={setGuideEnabled}
            onSelectGuideId={setSelectedGuideId}
            onPendingChanged={refreshAll}
            onBusyChange={setBusyLabel}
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
              onUseAsGuide={() => handleStartGuideWithId(`log_${selectedLog.id}`)}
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
            onStartOptimalGuide={(beanKey) => handleStartGuideWithId(`optimal_${beanKey}`)}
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
          pendingCount={pendingVideos.length}
          busyLabel={busyLabel}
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
