import Dexie, { type Table } from 'dexie';
import type {
  AiBeanReport,
  AppSettings,
  Bean,
  BrewLog,
  PendingVideo,
  VideoRecord,
} from '../types/brew';

class BlackMirrorDB extends Dexie {
  beans!: Table<Bean, string>;
  brewLogs!: Table<BrewLog, string>;
  videos!: Table<VideoRecord, string>;
  pendingVideos!: Table<PendingVideo, string>;
  settings!: Table<AppSettings, string>;
  aiReports!: Table<AiBeanReport, string>;

  constructor() {
    super('BlackMirrorBrewLogDB');
    this.version(1).stores({
      beans: 'id, name, lastUsedAt',
      brewLogs: 'id, brewedAt, beanId, rating, isCleanHit',
      videos: 'id, brewLogId, createdAt',
      settings: 'id',
      aiReports: 'id, beanId, generatedAt',
    });
    this.version(2).stores({
      beans: 'id, name, lastUsedAt',
      brewLogs: 'id, brewedAt, beanId, rating, isCleanHit',
      videos: 'id, brewLogId, createdAt',
      pendingVideos: 'id, createdAt',
      settings: 'id',
      aiReports: 'id, beanId, generatedAt',
    });
  }
}

export const db = new BlackMirrorDB();

export async function savePendingVideo(
  blob: Blob,
  durationSec?: number
): Promise<PendingVideo> {
  const rec: PendingVideo = {
    id: `pending_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    blob,
    mimeType: blob.type || 'video/webm',
    sizeBytes: blob.size,
    createdAt: new Date().toISOString(),
    durationSec,
    lastError: null,
  };
  await db.pendingVideos.put(rec);
  return rec;
}

export async function updatePendingVideoError(
  id: string,
  lastError: string | null
): Promise<void> {
  await db.pendingVideos.update(id, { lastError });
}

export async function deletePendingVideo(id: string): Promise<void> {
  await db.pendingVideos.delete(id);
}

const DEPRECATED_MODELS = new Set([
  'gemini-2.5-flash',
  'gemini-2.5-pro',
  'gemini-2.0-flash',
]);

export const DEFAULT_SETTINGS: AppSettings = {
  id: 'default',
  geminiApiKey: '',
  geminiModel: 'gemini-3.5-flash-lite',
  defaultEquipment: 'HARIO V60 / ペーパーフィルター / TIMEMORE BLACK MIRROR Basic 3',
  lastBeanId: null,
  lastGrindSize: '中細挽き',
};

export async function getSettings(): Promise<AppSettings> {
  const existing = await db.settings.get('default');
  if (existing) {
    if (!existing.geminiModel || DEPRECATED_MODELS.has(existing.geminiModel)) {
      const migrated: AppSettings = {
        ...existing,
        geminiModel: DEFAULT_SETTINGS.geminiModel,
      };
      await db.settings.put(migrated);
      return migrated;
    }
    return existing;
  }
  await db.settings.put(DEFAULT_SETTINGS);
  return DEFAULT_SETTINGS;
}

export async function updateSettings(
  patch: Partial<Omit<AppSettings, 'id'>>
): Promise<AppSettings> {
  const current = await getSettings();
  const next: AppSettings = { ...current, ...patch, id: 'default' };
  await db.settings.put(next);
  return next;
}

export async function upsertBeanByName(
  name: string,
  roastLevel?: string,
  notes?: string
): Promise<Bean> {
  const trimmed = name.trim() || '名称未設定の豆';
  const all = await db.beans.toArray();
  const matched = all.find(
    (b) => b.name.toLowerCase() === trimmed.toLowerCase()
  );
  const now = new Date().toISOString();
  if (matched) {
    const updated: Bean = {
      ...matched,
      roastLevel: roastLevel ?? matched.roastLevel,
      notes: notes ?? matched.notes,
      lastUsedAt: now,
    };
    await db.beans.put(updated);
    return updated;
  }
  const created: Bean = {
    id: `bean_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: trimmed,
    roastLevel: roastLevel ?? '',
    notes: notes ?? '',
    createdAt: now,
    lastUsedAt: now,
  };
  await db.beans.put(created);
  return created;
}

export async function saveBrewLogWithVideo(
  log: BrewLog,
  videoBlob: Blob | null
): Promise<void> {
  let videoBlobId = log.videoBlobId;

  if (log.isCleanHit && videoBlob) {
    videoBlobId = videoBlobId ?? `video_${log.id}`;
    await db.videos.put({
      id: videoBlobId,
      brewLogId: log.id,
      blob: videoBlob,
      mimeType: videoBlob.type || 'video/webm',
      sizeBytes: videoBlob.size,
      createdAt: new Date().toISOString(),
    });
  } else if (!log.isCleanHit && videoBlobId) {
    await db.videos.delete(videoBlobId);
    videoBlobId = null;
  }

  await db.brewLogs.put({ ...log, videoBlobId });
  await updateSettings({
    lastBeanId: log.beanId,
    lastGrindSize: log.grindSize || DEFAULT_SETTINGS.lastGrindSize,
  });
}

export async function deleteBrewLog(id: string): Promise<void> {
  const existing = await db.brewLogs.get(id);
  if (existing?.videoBlobId) {
    await db.videos.delete(existing.videoBlobId);
  }
  await db.brewLogs.delete(id);
}

export async function exportAllLogsJson(): Promise<string> {
  const [beans, brewLogs, aiReports, settings] = await Promise.all([
    db.beans.toArray(),
    db.brewLogs.orderBy('brewedAt').reverse().toArray(),
    db.aiReports.toArray(),
    getSettings(),
  ]);
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      app: 'Black Mirror Brew Log',
      version: 1,
      defaultEquipment: settings.defaultEquipment,
      beans,
      brewLogs,
      aiReports,
    },
    null,
    2
  );
}

export async function importAllLogsJson(
  jsonText: string
): Promise<{ beansCount: number; logsCount: number; reportsCount: number }> {
  const parsed = JSON.parse(jsonText) as {
    beans?: Bean[];
    brewLogs?: BrewLog[];
    aiReports?: AiBeanReport[];
    defaultEquipment?: string;
  };
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.brewLogs)) {
    throw new Error('有効な Black Mirror Brew Log のバックアップJSONではありません。');
  }
  const beans = Array.isArray(parsed.beans) ? parsed.beans : [];
  const brewLogs = parsed.brewLogs;
  const aiReports = Array.isArray(parsed.aiReports) ? parsed.aiReports : [];

  await db.transaction('rw', [db.beans, db.brewLogs, db.aiReports], async () => {
    if (beans.length > 0) await db.beans.bulkPut(beans);
    if (brewLogs.length > 0) await db.brewLogs.bulkPut(brewLogs);
    if (aiReports.length > 0) await db.aiReports.bulkPut(aiReports);
  });

  if (parsed.defaultEquipment) {
    await updateSettings({ defaultEquipment: parsed.defaultEquipment });
  }

  return {
    beansCount: beans.length,
    logsCount: brewLogs.length,
    reportsCount: aiReports.length,
  };
}

export async function exportAllLogsCsv(): Promise<string> {
  const logs = await db.brewLogs.orderBy('brewedAt').reverse().toArray();
  const headers = [
    '日時',
    '豆の銘柄',
    '器具(1人用/2人用)',
    '挽きの粗さ',
    '湯温(℃)',
    '粉量(g)',
    '総湯量(g)',
    '総時間(秒)',
    '比率(1:X)',
    '平均流速(g/s)',
    '評価',
    'クリーンヒット',
    '感想メモ',
    'AI観察メモ',
  ];
  const escape = (val: unknown) => {
    const s = val == null ? '' : String(val);
    return `"${s.replace(/"/g, '""')}"`;
  };
  const ratingLabel = (r: BrewLog['rating']) =>
    r === 'good' ? '良い' : r === 'normal' ? '普通' : r === 'bad' ? 'イマイチ' : '';
  const servingLabel = (l: BrewLog) => {
    const s = l.servingSize ?? (l.doseG != null ? (l.doseG < 15.5 ? '1cup' : '2cup') : null);
    return s === '1cup' ? '1人用' : s === '2cup' ? '2人用' : '';
  };

  const rows = logs.map((l) =>
    [
      l.brewedAt,
      l.beanName,
      servingLabel(l),
      l.grindSize,
      l.waterTempC ?? '',
      l.doseG ?? '',
      l.totalWaterG ?? '',
      l.totalTimeSec ?? '',
      l.ratio ?? '',
      l.avgFlowRateGps ?? '',
      ratingLabel(l.rating),
      l.isCleanHit ? 'YES' : 'NO',
      l.tastingNote,
      l.aiObservation,
    ]
      .map(escape)
      .join(',')
  );

  return '\uFEFF' + [headers.join(','), ...rows].join('\n');
}

export async function seedSampleData(): Promise<void> {
  const bean = await upsertBeanByName(
    'エチオピア イルガチェフェ ウォッシュド',
    '中浅煎り',
    'ジャスミン・ピーチのような香り'
  );
  const bean2 = await upsertBeanByName(
    'グアテマラ アンティグア',
    '中深煎り',
    'チョコレート・ナッツの甘み'
  );

  const now = Date.now();
  const day = 24 * 60 * 60 * 1000;

  const sampleLogs: BrewLog[] = [
    {
      id: 'sample_brew_1',
      brewedAt: new Date(now - 3 * day).toISOString(),
      beanId: bean.id,
      beanName: bean.name,
      grindSize: '中細挽き（22クリック）',
      waterTempC: 94.0,
      doseG: 15.0,
      totalWaterG: 242.0,
      totalTimeSec: 175,
      ratio: 16.1,
      avgFlowRateGps: 1.38,
      phases: [
        { name: '蒸らし', startSec: 0, endSec: 40, targetWeightG: 36 },
        { name: '1投目', startSec: 40, endSec: 75, targetWeightG: 130 },
        { name: '2投目', startSec: 85, endSec: 130, targetWeightG: 242 },
      ],
      timeSeries: [
        { sec: 0, weightG: 0, flowRateGps: 0, ratio: 0 },
        { sec: 10, weightG: 36, flowRateGps: 3.6, ratio: 2.4 },
        { sec: 40, weightG: 36, flowRateGps: 0, ratio: 2.4 },
        { sec: 55, weightG: 90, flowRateGps: 3.6, ratio: 6.0 },
        { sec: 75, weightG: 130, flowRateGps: 2.0, ratio: 8.7 },
        { sec: 95, weightG: 175, flowRateGps: 4.5, ratio: 11.7 },
        { sec: 115, weightG: 225, flowRateGps: 2.5, ratio: 15.0 },
        { sec: 130, weightG: 242, flowRateGps: 1.1, ratio: 16.1 },
        { sec: 175, weightG: 242, flowRateGps: 0, ratio: 16.1 },
      ],
      voiceNotes: [
        { sec: 0, text: 'エチオピア、湯温94度、22クリック' },
        { sec: 96, text: '2投目の勢いが少し強かったかも' },
      ],
      aiObservation: '湯温が高く後半の落ち切りがやや遅め。2投目の流速ピークが4.5g/sまで上昇。',
      rating: 'bad',
      isCleanHit: false,
      tastingNote: '後半に少し渋みが出た。94度は少し高すぎるかも。',
      videoBlobId: null,
    },
    {
      id: 'sample_brew_2',
      brewedAt: new Date(now - 2 * day).toISOString(),
      beanId: bean.id,
      beanName: bean.name,
      grindSize: '中細挽き（22クリック）',
      waterTempC: 89.0,
      doseG: 15.0,
      totalWaterG: 238.0,
      totalTimeSec: 145,
      ratio: 15.9,
      avgFlowRateGps: 1.64,
      phases: [
        { name: '蒸らし', startSec: 0, endSec: 35, targetWeightG: 34 },
        { name: '1投目', startSec: 35, endSec: 70, targetWeightG: 120 },
        { name: '2投目', startSec: 80, endSec: 115, targetWeightG: 238 },
      ],
      timeSeries: [
        { sec: 0, weightG: 0, flowRateGps: 0, ratio: 0 },
        { sec: 10, weightG: 34, flowRateGps: 3.4, ratio: 2.3 },
        { sec: 35, weightG: 34, flowRateGps: 0, ratio: 2.3 },
        { sec: 55, weightG: 88, flowRateGps: 2.7, ratio: 5.9 },
        { sec: 70, weightG: 120, flowRateGps: 2.1, ratio: 8.0 },
        { sec: 95, weightG: 182, flowRateGps: 4.1, ratio: 12.1 },
        { sec: 115, weightG: 238, flowRateGps: 2.8, ratio: 15.9 },
        { sec: 145, weightG: 238, flowRateGps: 0, ratio: 15.9 },
      ],
      voiceNotes: [{ sec: 0, text: '今日は温度下げて89度で試す' }],
      aiObservation: '落ち切りは軽快で雑味が出にくいペース。蒸らし時間は35秒とやや短め。',
      rating: 'normal',
      isCleanHit: false,
      tastingNote: '渋みは消えて飲みやすいが、少し甘みとコクが物足りない。',
      videoBlobId: null,
    },
    {
      id: 'sample_brew_3',
      brewedAt: new Date(now - 1 * day).toISOString(),
      beanId: bean.id,
      beanName: bean.name,
      grindSize: '中細挽き（22クリック）',
      waterTempC: 91.0,
      doseG: 15.0,
      totalWaterG: 240.0,
      totalTimeSec: 155,
      ratio: 16.0,
      avgFlowRateGps: 1.55,
      phases: [
        { name: '蒸らし', startSec: 0, endSec: 40, targetWeightG: 35 },
        { name: '1投目', startSec: 40, endSec: 75, targetWeightG: 125 },
        { name: '2投目', startSec: 85, endSec: 120, targetWeightG: 240 },
      ],
      timeSeries: [
        { sec: 0, weightG: 0, flowRateGps: 0, ratio: 0 },
        { sec: 10, weightG: 35, flowRateGps: 3.5, ratio: 2.3 },
        { sec: 40, weightG: 35, flowRateGps: 0, ratio: 2.3 },
        { sec: 55, weightG: 80, flowRateGps: 3.0, ratio: 5.3 },
        { sec: 75, weightG: 125, flowRateGps: 2.3, ratio: 8.3 },
        { sec: 95, weightG: 165, flowRateGps: 4.0, ratio: 11.0 },
        { sec: 110, weightG: 215, flowRateGps: 3.3, ratio: 14.3 },
        { sec: 120, weightG: 240, flowRateGps: 2.5, ratio: 16.0 },
        { sec: 155, weightG: 240, flowRateGps: 0, ratio: 16.0 },
      ],
      voiceNotes: [
        { sec: 0, text: 'エチオピア、91度、挽き目は前回と同じ' },
        { sec: 42, text: '蒸らしの膨らみがすごく良い' },
      ],
      aiObservation: '蒸らし40秒で粉がよく膨らみ、1投目・2投目ともに安定した流速（2.5〜3.5g/s）で均一に注湯。',
      rating: 'good',
      isCleanHit: true,
      tastingNote: '華やかな香りとピーチのような甘みが爆発！後味も超クリーン。これがベストかも。',
      videoBlobId: null,
    },
    {
      id: 'sample_brew_4',
      brewedAt: new Date(now - 6 * 60 * 60 * 1000).toISOString(),
      beanId: bean2.id,
      beanName: bean2.name,
      grindSize: '中挽き（24クリック）',
      waterTempC: 88.5,
      doseG: 16.0,
      totalWaterG: 240.0,
      totalTimeSec: 150,
      ratio: 15.0,
      avgFlowRateGps: 1.6,
      phases: [
        { name: '蒸らし', startSec: 0, endSec: 40, targetWeightG: 40 },
        { name: '1投目', startSec: 40, endSec: 80, targetWeightG: 140 },
        { name: '2投目', startSec: 90, endSec: 120, targetWeightG: 240 },
      ],
      timeSeries: [
        { sec: 0, weightG: 0, flowRateGps: 0, ratio: 0 },
        { sec: 12, weightG: 40, flowRateGps: 3.3, ratio: 2.5 },
        { sec: 40, weightG: 40, flowRateGps: 0, ratio: 2.5 },
        { sec: 60, weightG: 95, flowRateGps: 2.8, ratio: 5.9 },
        { sec: 80, weightG: 140, flowRateGps: 2.3, ratio: 8.8 },
        { sec: 105, weightG: 195, flowRateGps: 3.7, ratio: 12.2 },
        { sec: 120, weightG: 240, flowRateGps: 3.0, ratio: 15.0 },
        { sec: 150, weightG: 240, flowRateGps: 0, ratio: 15.0 },
      ],
      voiceNotes: [{ sec: 0, text: 'グアテマラ、中深煎りなので88.5度、少し粗めの24クリック' }],
      aiObservation: '中深煎りに適した低め温度と太めの安定した注湯。',
      rating: 'good',
      isCleanHit: false,
      tastingNote: 'チョコのような甘みとまろやかなコク。朝の一杯にちょうどいい。',
      videoBlobId: null,
    },
  ];

  await db.brewLogs.bulkPut(sampleLogs);
  await updateSettings({
    lastBeanId: bean.id,
    lastGrindSize: '中細挽き（22クリック）',
  });
}
