import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Camera,
  Clock,
  Download,
  FileVideo,
  Film,
  Mic,
  MicOff,
  PenLine,
  Settings,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  AnalyzedBrewDraft,
  AppSettings,
  Bean,
  PendingVideo,
} from '../types/brew';
import {
  deletePendingVideo,
  savePendingVideo,
  updatePendingVideoError,
} from '../db/database';
import { analyzeBrewVideo, type AnalysisProgress } from '../services/gemini';
import { formatBytes, formatTimeSec } from '../services/validation';

interface RecorderViewProps {
  settings: AppSettings;
  beans: Bean[];
  pendingVideos: PendingVideo[];
  onPendingChanged: () => Promise<void>;
  onBusyChange?: (busyLabel: string | null) => void;
  onAnalyzed: (
    draft: AnalyzedBrewDraft,
    videoBlob: Blob | null,
    pendingVideoId: string | null
  ) => void;
  onOpenSettings: () => void;
}

function pickSupportedMimeType(): string {
  const candidates = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
    'video/mp4',
  ];
  for (const type of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(type)) {
      return type;
    }
  }
  return '';
}

export function RecorderView({
  settings,
  beans,
  pendingVideos,
  onPendingChanged,
  onBusyChange,
  onAnalyzed,
  onOpenSettings,
}: RecorderViewProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const elapsedRef = useRef<number>(0);

  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [micEnabled, setMicEnabled] = useState(true);
  const [isRecording, setIsRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);

  const [activePendingId, setActivePendingId] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [progress, setProgress] = useState<AnalysisProgress | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const lastBean = beans.find((b) => b.id === settings.lastBeanId) ?? beans[0] ?? null;
  const activePending =
    activePendingId ? pendingVideos.find((v) => v.id === activePendingId) ?? null : null;

  const pendingPreviewUrl = useMemo(
    () => (activePending?.blob ? URL.createObjectURL(activePending.blob) : null),
    [activePending]
  );

  // 録画中・解析中の誤操作ガード（親タブ移動警告＋ページ離脱警告）
  useEffect(() => {
    const label = isRecording ? '録画中' : analyzing ? 'Gemini解析中' : null;
    onBusyChange?.(label);
    if (!label) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [isRecording, analyzing, onBusyChange]);

  useEffect(() => {
    return () => {
      onBusyChange?.(null);
    };
  }, [onBusyChange]);

  const stopStream = () => {
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraReady(false);
  };

  const attachStreamToVideo = async (stream: MediaStream) => {
    const videoEl = videoRef.current;
    if (!videoEl) return;
    videoEl.srcObject = stream;
    videoEl.muted = true;
    await videoEl.play().catch(() => {});
  };

  const startCamera = async (withAudio: boolean) => {
    setCameraError(null);
    stopStream();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
          frameRate: { ideal: 24, max: 30 },
        },
        audio: withAudio
          ? {
              echoCancellation: true,
              noiseSuppression: true,
            }
          : false,
      });
      streamRef.current = stream;
      setCameraReady(true);
      await attachStreamToVideo(stream);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'カメラまたはマイクへのアクセスに失敗しました。';
      setCameraError(
        `カメラを起動できませんでした（${msg}）。既存の動画ファイルを選択して解析することもできます。`
      );
    }
  };

  useEffect(() => {
    if (cameraReady && streamRef.current) {
      void attachStreamToVideo(streamRef.current);
    }
  }, [cameraReady]);

  useEffect(() => {
    if (!pendingPreviewUrl) return;
    return () => {
      URL.revokeObjectURL(pendingPreviewUrl);
    };
  }, [pendingPreviewUrl]);

  useEffect(() => {
    return () => {
      stopStream();
    };
  }, []);

  useEffect(() => {
    if (!isRecording) return;
    const timer = window.setInterval(() => {
      setElapsedSec((prev) => {
        const next = prev + 1;
        elapsedRef.current = next;
        return next;
      });
    }, 1000);

    // 抽出中にスマホ画面が自動消灯して録画が止まるのを防ぐ
    let wakeLock: WakeLockSentinel | null = null;
    if ('wakeLock' in navigator && navigator.wakeLock) {
      navigator.wakeLock
        .request('screen')
        .then((sentinel) => {
          wakeLock = sentinel;
        })
        .catch(() => {});
    }

    return () => {
      window.clearInterval(timer);
      if (wakeLock) {
        void wakeLock.release().catch(() => {});
      }
    };
  }, [isRecording]);

  const toggleMic = async () => {
    if (isRecording) return;
    const next = !micEnabled;
    setMicEnabled(next);
    if (cameraReady) {
      await startCamera(next);
    }
  };

  const handleToggleRecording = async () => {
    setErrorMsg(null);
    if (!isRecording) {
      if (!streamRef.current) {
        await startCamera(micEnabled);
        if (!streamRef.current) return;
      }
      chunksRef.current = [];
      const mimeType = pickSupportedMimeType();
      try {
        const recorder = new MediaRecorder(streamRef.current, {
          ...(mimeType ? { mimeType } : {}),
          videoBitsPerSecond: 650_000,
          audioBitsPerSecond: 64_000,
        });
        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
        };
        recorder.onstop = async () => {
          const blob = new Blob(chunksRef.current, {
            type: recorder.mimeType || mimeType || 'video/webm',
          });
          stopStream();
          const saved = await savePendingVideo(blob, elapsedRef.current);
          await onPendingChanged();
          setActivePendingId(saved.id);
        };
        recorder.start(1000);
        recorderRef.current = recorder;
        elapsedRef.current = 0;
        setElapsedSec(0);
        setIsRecording(true);
      } catch (err) {
        setErrorMsg(
          `録画の開始に失敗しました: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    } else {
      recorderRef.current?.stop();
      setIsRecording(false);
    }
  };

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);
    stopStream();
    const saved = await savePendingVideo(file);
    await onPendingChanged();
    setActivePendingId(saved.id);
  };

  const handleRunAnalysis = async () => {
    if (!activePending) return;
    setErrorMsg(null);
    setAnalyzing(true);
    setProgress({ stage: 'uploading', message: '解析を開始しています...' });

    try {
      const draft = await analyzeBrewVideo({
        apiKey: settings.geminiApiKey,
        model: settings.geminiModel,
        videoBlob: activePending.blob,
        existingBeans: beans,
        lastBeanName: lastBean?.name ?? null,
        lastGrindSize: settings.lastGrindSize,
        onProgress: setProgress,
      });
      await updatePendingVideoError(activePending.id, null);
      await onPendingChanged();
      onAnalyzed(draft, activePending.blob, activePending.id);
      setActivePendingId(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMsg(msg);
      await updatePendingVideoError(activePending.id, msg);
      await onPendingChanged();
    } finally {
      setAnalyzing(false);
      setProgress(null);
    }
  };

  const handleManualDraft = () => {
    onAnalyzed(
      {
        beanName: lastBean?.name ?? '',
        grindSize: settings.lastGrindSize,
        waterTempC: 91,
        doseG: 15,
        totalWaterG: 240,
        totalTimeSec: 150,
        ratio: 16,
        avgFlowRateGps: 1.6,
        phases: [
          { name: '蒸らし', startSec: 0, endSec: 40, targetWeightG: 35 },
          { name: '1投目', startSec: 40, endSec: 80, targetWeightG: 130 },
          { name: '2投目', startSec: 90, endSec: 120, targetWeightG: 240 },
        ],
        timeSeries: [],
        voiceNotes: [],
        aiObservation: '',
        detectedRating: null,
        detectedCleanHit: false,
        detectedTastingNote: '',
        warnings: [],
      },
      activePending?.blob ?? null,
      activePending?.id ?? null
    );
  };

  const handleDeletePending = async (target: PendingVideo) => {
    const ok = window.confirm(
      `一時保存中の動画（${formatBytes(target.sizeBytes)}）を完全に削除しますか？\n削除すると元に戻せません。`
    );
    if (!ok) return;
    await deletePendingVideo(target.id);
    if (activePendingId === target.id) {
      setActivePendingId(null);
      setErrorMsg(null);
    }
    await onPendingChanged();
  };

  const handleDownloadPending = (target: PendingVideo) => {
    const url = URL.createObjectURL(target.blob);
    const ext = target.mimeType.includes('mp4') ? 'mp4' : 'webm';
    const a = document.createElement('a');
    a.href = url;
    a.download = `brew_video_${target.createdAt.slice(0, 16).replace(/[:T]/g, '-')}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {!settings.geminiApiKey && (
        <div className="alert alert-warn">
          <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
          <div style={{ flex: 1 }}>
            <strong>Gemini API キーが未設定です。</strong>
            <div style={{ fontSize: '0.8rem', opacity: 0.9, marginTop: 2 }}>
              動画・音声の自動解析を使うには、設定画面から API キーを登録してください（Google AI Pro / Ultra の月間クレジットが利用できます）。
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              style={{ marginTop: 8 }}
              onClick={onOpenSettings}
            >
              <Settings size={14} /> 設定を開く
            </button>
          </div>
        </div>
      )}

      {/* 前回条件の引き継ぎステータス */}
      <div className="card" style={{ padding: '12px 14px' }}>
        <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginBottom: 4 }}>
          声で指定しない場合の自動引き継ぎ条件
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, fontSize: '0.86rem' }}>
          <span>
            豆：<strong>{lastBean?.name ?? '未登録（声・袋で自動登録）'}</strong>
          </span>
          <span style={{ color: 'var(--text-muted)' }}>|</span>
          <span>
            挽き目：<strong>{settings.lastGrindSize || '中細挽き'}</strong>
          </span>
        </div>
      </div>

      {/* メイン撮影 / プレビューカード */}
      <div className="card">
        {!activePending ? (
          <>
            <div className="camera-stage">
              <video
                ref={videoRef}
                className="camera-video"
                style={{ display: cameraReady ? 'block' : 'none' }}
                playsInline
                muted
                autoPlay
              />
              {!cameraReady && (
                <div className="camera-placeholder">
                  <Camera size={34} color="var(--accent-copper)" />
                  <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                    BLACK MIRROR Basic 3 を映して録画
                  </div>
                  <div style={{ fontSize: '0.82rem', maxWidth: 320 }}>
                    録画スタート後に「豆は〇〇、お湯は91度」と声に出し、粉投入から抽出完了までそのまま録画してください。
                  </div>
                  {cameraError && (
                    <div className="alert alert-error" style={{ textAlign: 'left', marginTop: 6 }}>
                      {cameraError}
                    </div>
                  )}
                  <button
                    id="btn-start-camera"
                    type="button"
                    className="btn btn-primary"
                    style={{ marginTop: 6 }}
                    onClick={() => startCamera(micEnabled)}
                  >
                    <Camera size={17} /> カメラを起動する
                  </button>
                </div>
              )}

              {cameraReady && (
                <div className="camera-guide-overlay">
                  <div className="guide-top-bar">
                    <div className="rec-pill">
                      {isRecording ? (
                        <>
                          <span className="rec-dot" />
                          <span>REC {formatTimeSec(elapsedSec)}</span>
                        </>
                      ) : (
                        <span>待機中 • 720p</span>
                      )}
                    </div>
                    <div className="rec-pill">
                      {micEnabled ? (
                        <Mic size={14} color="#62b386" />
                      ) : (
                        <MicOff size={14} color="#d96b6b" />
                      )}
                      <span>{micEnabled ? '音声ON' : 'ミュート'}</span>
                    </div>
                  </div>

                  <div className="scale-guide-box">
                    <span className="scale-guide-label">
                      ここに BLACK MIRROR の LED 表示を合わせる
                    </span>
                    <span style={{ fontSize: '0.68rem', color: 'rgba(245,239,230,0.7)' }}>
                      少し斜めから撮ると照明の反射を防げます
                    </span>
                  </div>
                </div>
              )}
            </div>

            <div className="record-controls">
              <button
                id="btn-toggle-mic"
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={toggleMic}
                disabled={isRecording}
                title="マイクON/OFF"
              >
                {micEnabled ? <Mic size={16} /> : <MicOff size={16} />}
                <span>{micEnabled ? '音声ON' : 'ミュート'}</span>
              </button>

              <button
                id="btn-shutter"
                type="button"
                className="shutter-btn"
                onClick={handleToggleRecording}
                aria-label={isRecording ? '録画を停止' : '録画を開始'}
              >
                <span className={`shutter-inner ${isRecording ? 'recording' : ''}`} />
              </button>

              <button
                id="btn-pick-video"
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => fileInputRef.current?.click()}
                disabled={isRecording}
              >
                <FileVideo size={16} />
                <span>動画選択</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="video/*"
                style={{ display: 'none' }}
                onChange={handleFilePick}
              />
            </div>

            <div
              style={{
                marginTop: 14,
                paddingTop: 12,
                borderTop: '1px solid var(--border-subtle)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 8,
                fontSize: '0.8rem',
                color: 'var(--text-muted)',
              }}
            >
              <span>録画停止すると自動で端末に一時保存されます</span>
              <button
                id="btn-manual-entry"
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={handleManualDraft}
                style={{ whiteSpace: 'nowrap' }}
              >
                <PenLine size={14} /> 手動入力
              </button>
            </div>
          </>
        ) : (
          /* 録画完了・一時保存中動画のプレビュー＆解析ビュー */
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  setActivePendingId(null);
                  setErrorMsg(null);
                }}
                disabled={analyzing}
              >
                <ArrowLeft size={15} /> 一時保存したまま戻る
              </button>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={() => handleDeletePending(activePending)}
                disabled={analyzing}
              >
                <Trash2 size={14} /> 完全削除
              </button>
            </div>

            <div className="camera-stage" style={{ aspectRatio: '16 / 9' }}>
              {pendingPreviewUrl && (
                <video
                  src={pendingPreviewUrl}
                  controls
                  playsInline
                  className="camera-video"
                  style={{ objectFit: 'contain' }}
                />
              )}
            </div>

            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 8,
                fontSize: '0.84rem',
                color: 'var(--text-secondary)',
              }}
            >
              <span>
                端末に一時保存済み（
                <strong className="mono">{formatBytes(activePending.sizeBytes)}</strong>
                {activePending.durationSec != null
                  ? ` / ${formatTimeSec(activePending.durationSec)}`
                  : ''}
                ）
              </span>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => handleDownloadPending(activePending)}
              >
                <Download size={14} /> 端末に書き出し
              </button>
            </div>

            {analyzing && progress && (
              <div className="alert alert-info" style={{ alignItems: 'center' }}>
                <div className="spinner" style={{ flexShrink: 0 }} />
                <div>
                  <div style={{ fontWeight: 600 }}>{progress.message}</div>
                  <div style={{ fontSize: '0.78rem', opacity: 0.85 }}>
                    通信が失敗しても元の動画は端末に一時保存されたまま残ります
                  </div>
                </div>
              </div>
            )}

            {(errorMsg || activePending.lastError) && (
              <div className="alert alert-error">
                <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                <div>
                  <div>{errorMsg || activePending.lastError}</div>
                  <div style={{ fontSize: '0.76rem', marginTop: 4, opacity: 0.85 }}>
                    ※動画は消えずに一時保存されています。設定確認や通信回復後に何度でも再解析できます。
                  </div>
                </div>
              </div>
            )}

            <button
              id="btn-analyze-video"
              type="button"
              className="btn btn-primary btn-full"
              onClick={handleRunAnalysis}
              disabled={analyzing || !settings.geminiApiKey}
            >
              <Sparkles size={17} /> Gemini で動画・音声を解析
            </button>

            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={handleManualDraft}
              disabled={analyzing}
            >
              解析せず手動入力画面へ進む（この動画を⭐保存候補にする）
            </button>
          </div>
        )}
      </div>

      {/* 一時保存中の動画（未解析キュー） */}
      {!activePending && pendingVideos.length > 0 && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div className="section-heading" style={{ marginBottom: 0 }}>
            <Film size={16} color="var(--accent-copper)" />
            一時保存中の動画（未解析・{pendingVideos.length}件）
          </div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
            解析に失敗した動画や後回しにした動画はここに残ります。ログ保存完了後に自動で整理されます。
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {pendingVideos.map((pv) => (
              <div
                key={pv.id}
                style={{
                  padding: '10px 12px',
                  background: 'var(--bg-elevated)',
                  borderRadius: 10,
                  border: '1px solid var(--border-subtle)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 8,
                    fontSize: '0.84rem',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Clock size={14} color="var(--text-muted)" />
                    <strong>
                      {new Date(pv.createdAt).toLocaleString('ja-JP', {
                        month: 'numeric',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </strong>
                  </div>
                  <span className="mono" style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                    {pv.durationSec != null ? `${formatTimeSec(pv.durationSec)} / ` : ''}
                    {formatBytes(pv.sizeBytes)}
                  </span>
                </div>

                {pv.lastError && (
                  <div
                    style={{
                      fontSize: '0.76rem',
                      color: 'var(--status-bad)',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    前回エラー: {pv.lastError}
                  </div>
                )}

                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    style={{ flex: 1 }}
                    onClick={() => {
                      stopStream();
                      setErrorMsg(null);
                      setActivePendingId(pv.id);
                    }}
                  >
                    <Sparkles size={14} /> 開いて解析
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => handleDownloadPending(pv)}
                    title="端末に保存"
                  >
                    <Download size={14} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => handleDeletePending(pv)}
                    title="完全に削除"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
