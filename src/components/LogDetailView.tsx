import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Download,
  Film,
  Meh,
  Mic,
  Save,
  Sparkles,
  Star,
  ThumbsDown,
  ThumbsUp,
  Trash2,
} from 'lucide-react';
import type { BrewLog, BrewRating } from '../types/brew';
import { db, deleteBrewLog, saveBrewLogWithVideo } from '../db/database';
import { formatBytes, formatServingSize, formatTimeSec } from '../services/validation';
import { BrewChart } from './BrewChart';

interface LogDetailViewProps {
  log: BrewLog;
  onBack: () => void;
  onChanged: () => Promise<void>;
}

export function LogDetailView({ log, onBack, onChanged }: LogDetailViewProps) {
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoSize, setVideoSize] = useState<number>(0);
  const [videoMimeType, setVideoMimeType] = useState<string>('video/webm');

  const [rating, setRating] = useState<BrewRating>(log.rating);
  const [isCleanHit, setIsCleanHit] = useState<boolean>(log.isCleanHit);
  const [tastingNote, setTastingNote] = useState<string>(log.tastingNote);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    let url: string | null = null;
    const loadVideo = async () => {
      if (!log.videoBlobId) {
        setVideoUrl(null);
        return;
      }
      const rec = await db.videos.get(log.videoBlobId);
      if (rec?.blob) {
        url = URL.createObjectURL(rec.blob);
        setVideoUrl(url);
        setVideoSize(rec.sizeBytes);
        setVideoMimeType(rec.mimeType || rec.blob.type || 'video/webm');
      }
    };
    void loadVideo();
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [log.videoBlobId]);

  const handleSaveEvaluation = async () => {
    setSaving(true);
    try {
      const existingVideo = log.videoBlobId ? await db.videos.get(log.videoBlobId) : null;
      await saveBrewLogWithVideo(
        {
          ...log,
          rating,
          isCleanHit,
          tastingNote: tastingNote.trim(),
        },
        existingVideo?.blob ?? null
      );
      await onChanged();
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 1800);
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadVideo = () => {
    if (!videoUrl) return;
    const ext = videoMimeType.includes('mp4') ? 'mp4' : 'webm';
    const a = document.createElement('a');
    a.href = videoUrl;
    a.download = `clean_hit_${log.brewedAt.slice(0, 10)}_${log.id}.${ext}`;
    a.click();
  };

  const handleDelete = async () => {
    if (!window.confirm('この抽出ログを削除しますか？（保存済みの動画も削除されます）')) return;
    await deleteBrewLog(log.id);
    await onChanged();
    onBack();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onBack}>
          <ArrowLeft size={16} /> ログ一覧に戻る
        </button>
        <button type="button" className="btn btn-danger btn-sm" onClick={handleDelete}>
          <Trash2 size={14} /> 削除
        </button>
      </div>

      {/* タイトル＆条件 */}
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: '1.12rem' }}>{log.beanName}</h2>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: 3 }}>
              {new Date(log.brewedAt).toLocaleString('ja-JP')}
            </div>
          </div>
          {isCleanHit && (
            <span className="badge badge-clean">
              <Star size={12} fill="currentColor" /> クリーンヒット
            </span>
          )}
        </div>

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 12,
            marginTop: 12,
            marginBottom: 14,
            fontSize: '0.86rem',
            color: 'var(--text-secondary)',
          }}
        >
          <span>
            湯温：<strong className="mono" style={{ color: 'var(--text-primary)' }}>{log.waterTempC ?? '--'}℃</strong>
          </span>
          <span>
            挽き目：<strong style={{ color: 'var(--text-primary)' }}>{log.grindSize || '--'}</strong>
          </span>
          <span>
            粉量：<strong className="mono" style={{ color: 'var(--text-primary)' }}>{log.doseG ?? '--'}g</strong>
            {formatServingSize(log.servingSize, log.doseG) && (
              <span style={{ marginLeft: 6, color: 'var(--accent-copper)', fontWeight: 600 }}>
                （{formatServingSize(log.servingSize, log.doseG)}）
              </span>
            )}
          </span>
        </div>

        <div className="led-strip">
          <div className="led-cell">
            <span className="led-label">TIME</span>
            <span className="led-value">{formatTimeSec(log.totalTimeSec)}</span>
          </div>
          <div className="led-cell">
            <span className="led-label">WATER</span>
            <span className="led-value accent">{log.totalWaterG != null ? `${log.totalWaterG}g` : '--'}</span>
          </div>
          <div className="led-cell">
            <span className="led-label">RATIO</span>
            <span className="led-value">{log.ratio != null ? `1:${log.ratio}` : '--'}</span>
          </div>
          <div className="led-cell">
            <span className="led-label">AVG FLOW</span>
            <span className="led-value">
              {log.avgFlowRateGps != null ? `${log.avgFlowRateGps}g/s` : '--'}
            </span>
          </div>
        </div>
      </div>

      {/* ⭐クリーンヒット動画再生 */}
      {videoUrl && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div className="section-heading" style={{ marginBottom: 0 }}>
              <Film size={15} color="var(--accent-gold)" /> ⭐ クリーンヒット動画（{formatBytes(videoSize)}）
            </div>
            <button type="button" className="btn btn-secondary btn-sm" onClick={handleDownloadVideo}>
              <Download size={14} /> 保存・共有
            </button>
          </div>
          <video
            src={videoUrl}
            controls
            playsInline
            style={{ width: '100%', borderRadius: 10, background: '#000', maxHeight: 340 }}
          />
        </div>
      )}

      {/* グラフ */}
      <div className="card">
        <div className="section-heading">抽出プロファイル（湯量 g ／ 流速 g/s）</div>
        <BrewChart timeSeries={log.timeSeries} phases={log.phases} />
      </div>

      {/* 注湯フェーズ */}
      {log.phases.length > 0 && (
        <div className="card">
          <div className="section-heading">注湯フェーズ</div>
          <div className="phase-list">
            {log.phases.map((ph, i) => (
              <div key={i} className="phase-row">
                <strong>{ph.name}</strong>
                <span className="mono" style={{ color: 'var(--text-secondary)' }}>
                  {formatTimeSec(ph.startSec)} 〜 {formatTimeSec(ph.endSec)}
                </span>
                <span className="mono" style={{ color: 'var(--accent-copper)', fontWeight: 600 }}>
                  → {ph.targetWeightG}g
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* AI観察＆音声メモ */}
      {(log.aiObservation || log.voiceNotes.length > 0) && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {log.aiObservation && (
            <div>
              <div className="section-heading">
                <Sparkles size={15} color="var(--accent-copper)" /> AI 観察メモ
              </div>
              <div style={{ fontSize: '0.88rem' }}>{log.aiObservation}</div>
            </div>
          )}
          {log.voiceNotes.length > 0 && (
            <div>
              <div className="section-heading">
                <Mic size={15} /> 音声メモ
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {log.voiceNotes.map((vn, i) => (
                  <div key={i} style={{ display: 'flex', gap: 10, fontSize: '0.86rem' }}>
                    <span className="mono" style={{ color: 'var(--accent-copper)' }}>
                      {formatTimeSec(vn.sec)}
                    </span>
                    <span style={{ color: 'var(--text-secondary)' }}>{vn.text}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 評価・感想の編集 */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="section-heading" style={{ marginBottom: 0 }}>
          感想 ＆ 評価
        </div>
        <div className="rating-group">
          <button
            type="button"
            className={`rating-btn ${rating === 'good' ? 'selected-good' : ''}`}
            onClick={() => setRating(rating === 'good' ? null : 'good')}
          >
            <ThumbsUp size={17} /> 良い
          </button>
          <button
            type="button"
            className={`rating-btn ${rating === 'normal' ? 'selected-normal' : ''}`}
            onClick={() => setRating(rating === 'normal' ? null : 'normal')}
          >
            <Meh size={17} /> 普通
          </button>
          <button
            type="button"
            className={`rating-btn ${rating === 'bad' ? 'selected-bad' : ''}`}
            onClick={() => setRating(rating === 'bad' ? null : 'bad')}
          >
            <ThumbsDown size={17} /> イマイチ
          </button>
        </div>

        <button
          type="button"
          className={`clean-hit-toggle ${isCleanHit ? 'active' : ''}`}
          onClick={() => setIsCleanHit((v) => !v)}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Star
              size={18}
              color={isCleanHit ? 'var(--accent-gold)' : 'var(--text-muted)'}
              fill={isCleanHit ? 'var(--accent-gold)' : 'none'}
            />
            <span style={{ fontWeight: 600, fontSize: '0.88rem' }}>
              クリーンヒット
            </span>
          </div>
          <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
            {isCleanHit ? 'ON' : 'OFF'}
          </span>
        </button>

        <textarea
          className="textarea"
          value={tastingNote}
          onChange={(e) => setTastingNote(e.target.value)}
          placeholder="飲んだ感想メモ..."
        />

        <button
          type="button"
          className="btn btn-primary btn-full"
          onClick={handleSaveEvaluation}
          disabled={saving}
        >
          <Save size={16} />
          {savedNotice ? '保存しました！' : saving ? '保存中...' : '評価・メモを更新'}
        </button>
      </div>
    </div>
  );
}
