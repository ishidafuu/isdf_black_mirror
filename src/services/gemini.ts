import type { AiBeanReport, AnalyzedBrewDraft, Bean, BrewLog } from '../types/brew';
import { sanitizeAndValidateDraft } from './validation';

const GEMINI_BASE = 'https://generativelanguage.googleapis.com';

function safeParseJson<T>(rawText: string): T {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    throw new Error('Gemini からの応答データの解析（JSON変換）に失敗しました。再度お試しください。');
  }
}

export interface AnalysisProgress {
  stage: 'uploading' | 'processing' | 'analyzing' | 'cleaning';
  message: string;
}

async function uploadToGeminiFilesApi(
  apiKey: string,
  blob: Blob,
  displayName: string
): Promise<{ name: string; uri: string; mimeType: string }> {
  // MediaRecorderの "video/webm;codecs=vp9,opus" 等からベースMIMEタイプのみ抽出
  const mimeType = (blob.type || 'video/webm').split(';')[0].trim() || 'video/webm';

  // 1. Start resumable upload session
  const startRes = await fetch(
    `${GEMINI_BASE}/upload/v1beta/files?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: {
        'X-Goog-Upload-Protocol': 'resumable',
        'X-Goog-Upload-Command': 'start',
        'X-Goog-Upload-Header-Content-Length': String(blob.size),
        'X-Goog-Upload-Header-Content-Type': mimeType,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        file: { display_name: displayName },
      }),
    }
  );

  if (!startRes.ok) {
    const errText = await startRes.text();
    throw new Error(`Geminiへの動画アップロード開始に失敗しました (${startRes.status}): ${errText}`);
  }

  const uploadUrl = startRes.headers.get('x-goog-upload-url');
  if (!uploadUrl) {
    throw new Error('アップロードURLの取得に失敗しました。');
  }

  // 2. Upload video bytes
  const uploadRes = await fetch(uploadUrl, {
    method: 'POST',
    headers: {
      'X-Goog-Upload-Offset': '0',
      'X-Goog-Upload-Command': 'upload, finalize',
    },
    body: blob,
  });

  if (!uploadRes.ok) {
    const errText = await uploadRes.text();
    throw new Error(`動画の送信に失敗しました (${uploadRes.status}): ${errText}`);
  }

  const data = await uploadRes.json();
  const fileInfo = data.file;
  if (!fileInfo?.name || !fileInfo?.uri) {
    throw new Error('アップロード結果の解析に失敗しました。');
  }

  return {
    name: fileInfo.name,
    uri: fileInfo.uri,
    mimeType: fileInfo.mimeType || mimeType,
  };
}

async function waitForFileActive(apiKey: string, fileName: string): Promise<void> {
  const maxAttempts = 45;
  for (let i = 0; i < maxAttempts; i++) {
    const res = await fetch(
      `${GEMINI_BASE}/v1beta/${fileName}?key=${encodeURIComponent(apiKey)}`
    );
    if (!res.ok) {
      throw new Error(`動画ファイルの処理状態確認に失敗しました (${res.status})`);
    }
    const info = await res.json();
    if (info.state === 'ACTIVE') {
      return;
    }
    if (info.state === 'FAILED') {
      throw new Error('Gemini側での動画処理に失敗しました。別の形式または短い動画でお試しください。');
    }
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  throw new Error('動画処理がタイムアウトしました。');
}

async function deleteGeminiFile(apiKey: string, fileName: string): Promise<void> {
  try {
    await fetch(
      `${GEMINI_BASE}/v1beta/${fileName}?key=${encodeURIComponent(apiKey)}`,
      { method: 'DELETE' }
    );
  } catch {
    // 48時間で自動削除されるため、削除失敗はユーザー体験を阻害しない
  }
}

export async function testGeminiConnection(
  apiKey: string,
  model: string
): Promise<{ ok: boolean; message: string }> {
  if (!apiKey.trim()) {
    return { ok: false, message: 'API キーを入力してください。' };
  }
  try {
    const res = await fetch(
      `${GEMINI_BASE}/v1beta/models/${encodeURIComponent(model)}?key=${encodeURIComponent(apiKey.trim())}`
    );
    if (!res.ok) {
      const errText = await res.text();
      return {
        ok: false,
        message: `接続エラー (${res.status}): キーまたはモデル設定を確認してください (${errText.slice(0, 120)})`,
      };
    }
    const info = await res.json();
    return {
      ok: true,
      message: `接続成功！（${info.displayName || model} が利用可能です）`,
    };
  } catch (err) {
    return {
      ok: false,
      message: `通信エラー: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

function summarizeLogForPrompt(log: BrewLog | null | undefined): string {
  if (!log) return 'なし';
  return JSON.stringify({
    date: log.brewedAt.slice(0, 10),
    beanName: log.beanName,
    grindSize: log.grindSize,
    waterTempC: log.waterTempC,
    doseG: log.doseG,
    totalWaterG: log.totalWaterG,
    totalTimeSec: log.totalTimeSec,
    ratio: log.ratio,
    avgFlowRateGps: log.avgFlowRateGps,
    phases: log.phases,
    rating: log.rating,
    isCleanHit: log.isCleanHit,
    tastingNote: log.tastingNote,
    aiObservation: log.aiObservation,
  });
}

export async function analyzeBrewVideo(params: {
  apiKey: string;
  model: string;
  videoBlob: Blob;
  existingBeans: Bean[];
  lastBeanName: string | null;
  lastGrindSize: string;
  previousLog1Cup?: BrewLog | null;
  previousLog2Cup?: BrewLog | null;
  onProgress?: (p: AnalysisProgress) => void;
}): Promise<AnalyzedBrewDraft> {
  const {
    apiKey,
    model,
    videoBlob,
    existingBeans,
    lastBeanName,
    lastGrindSize,
    previousLog1Cup,
    previousLog2Cup,
    onProgress,
  } = params;

  if (!apiKey.trim()) {
    throw new Error('Gemini API キーが設定されていません。設定画面から入力してください。');
  }

  onProgress?.({ stage: 'uploading', message: '動画を Gemini へ送信中...' });
  const uploaded = await uploadToGeminiFilesApi(
    apiKey,
    videoBlob,
    `brew_${Date.now()}.webm`
  );

  try {
    onProgress?.({ stage: 'processing', message: '動画と音声を準備中...' });
    await waitForFileActive(apiKey, uploaded.name);

    onProgress?.({ stage: 'analyzing', message: 'スケール数値・湯温・音声・前回差分を解析中...' });

    const beanListText =
      existingBeans.length > 0
        ? existingBeans.map((b) => `- ${b.name}${b.roastLevel ? ` (${b.roastLevel})` : ''}`).join('\n')
        : '(まだ登録なし)';

    const prompt = `あなたはスペシャルティコーヒーの抽出記録アシスタントです。
この動画（映像と音声）は、TIMEMORE BLACK MIRROR Basic 3 コーヒースケールを使ったハンドドリップ抽出の様子です。
映像（スケールのLED表示、温度計、豆の袋、注湯の様子）と音声（撮影者の発言）の両方を総合的に解析し、指定のJSON形式で正確に抽出してください。

【登録済みの豆リスト】
${beanListText}

【前回の設定（言及や映り込みがない場合の参考）】
- 前回の豆: ${lastBeanName ?? 'なし'}
- 前回の挽きの粗さ: ${lastGrindSize || '中細挽き'}

【直近の前回ログ（比較用：1人用と2人用は厳密に分けて比較すること）】
- 直近の1人用ログ（粉量15.5g未満・10g付近）: ${summarizeLogForPrompt(previousLog1Cup)}
- 直近の2人用ログ（粉量15.5g以上・20g付近）: ${summarizeLogForPrompt(previousLog2Cup)}

【読み取りルール】
1. 豆の銘柄 (beanName): 撮影者の音声または豆の袋のラベルから読み取る。登録済みの豆リストに近い銘柄があれば表記を統一して一致させる。動画内に言及も映り込みもなければ null を返す。
2. 挽きの粗さ (grindSize): 音声で「20クリック」「中細挽き」「少し細かめ」などの言及があれば記録する。言及がなければ null を返す。
3. 湯温 (waterTempC): 音声（例：「91度」「90.5度」）またはデジタル温度計の映像から数値(℃)を読み取る。不明なら null。
4. 粉量 (doseG): タイマー開始前（00:00）にドリッパーへ粉を入れた際の安定重量(g)を映像または音声から読み取る。
5. 抽出サマリー: スケールのLED表示から、最終的な総湯量(totalWaterG)、総抽出時間(totalTimeSec、秒数)、最終ブリューレシオ(ratio、1:16.0なら16.0)、平均流速(avgFlowRateGps)を抽出する。
   ※動画内にアプリの自動読み上げガイド音声（「1投目、〇〇グラムまで、流速〇〇で注いでください」「目標時間に到達しました」等の合成音声）が混入している場合があるが、それは目標値であり実測値ではないため、数値は必ずスケールのLED表示を優先して読み取ること。
6. 注湯フェーズ (phases): 蒸らし、1投目、2投目…のように各注湯の開始秒・終了秒・到達湯量(g)を自動検出する。
7. 時系列データ (timeSeries): **必ず抽出開始(0秒)から終了まで、5〜10秒刻みで最低8〜20点以上**の {sec, weightG, flowRateGps, ratio} を記録する（グラフ描画に使うため空配列にしないこと。流速表示が読みづらい瞬間は直前ポイントからの増加量÷秒数で算出してよい）。
8. 音声メモ (voiceNotes): 撮影者（バリスタ）のコーヒーに関する肉声発言（条件の読み上げ、抽出中の気づき、感想など）をタイムスタンプ(秒)付きで書き起こす。テレビやBGM、およびアプリの自動読み上げガイド（合成音声）は無視して除外する。
9. 観察メモ (aiObservation): 映像から読み取れる注ぎ方の特徴（勢い、円の描き方、粉の膨らみ、水位など）を日本語で簡潔に1〜2文でまとめる。
10. 前回との比較コメント (comparisonNote): 今回の粉量が15.5g未満（1人用）なら「直近の1人用ログ」と、15.5g以上（2人用）なら「直近の2人用ログ」とだけ比較すること（1人用と2人用を混ぜて比較しない）。該当サイズの前回ログがある場合、今回と前回で変わった要素（湯温・蒸らし・流速・総時間・注ぎ方の勢いなど）と、それが味（甘み・酸味・苦味・コク・後味）にどう影響しそうかを日本語で2〜3文でまとめる。該当サイズの前回ログが「なし」の場合は空文字 "" を返す。
11. 味・評価: 動画内で撮影者が一口飲んで感想や「クリーンヒット」「美味しい」「渋い」等を発言していれば、detectedRating ("good" | "normal" | "bad" | null)、detectedCleanHit (boolean)、detectedTastingNote (string) に反映する。発言がなければ detectedRating=null, detectedCleanHit=false, detectedTastingNote="" とする。`;

    const responseSchema = {
      type: 'OBJECT',
      properties: {
        beanName: { type: 'STRING', nullable: true },
        grindSize: { type: 'STRING', nullable: true },
        waterTempC: { type: 'NUMBER', nullable: true },
        doseG: { type: 'NUMBER', nullable: true },
        totalWaterG: { type: 'NUMBER', nullable: true },
        totalTimeSec: { type: 'INTEGER', nullable: true },
        ratio: { type: 'NUMBER', nullable: true },
        avgFlowRateGps: { type: 'NUMBER', nullable: true },
        phases: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: {
              name: { type: 'STRING' },
              startSec: { type: 'INTEGER' },
              endSec: { type: 'INTEGER' },
              targetWeightG: { type: 'NUMBER' },
            },
            required: ['name', 'startSec', 'endSec', 'targetWeightG'],
          },
        },
        timeSeries: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: {
              sec: { type: 'INTEGER' },
              weightG: { type: 'NUMBER' },
              flowRateGps: { type: 'NUMBER' },
              ratio: { type: 'NUMBER' },
            },
            required: ['sec', 'weightG', 'flowRateGps', 'ratio'],
          },
        },
        voiceNotes: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: {
              sec: { type: 'INTEGER' },
              text: { type: 'STRING' },
            },
            required: ['sec', 'text'],
          },
        },
        aiObservation: { type: 'STRING' },
        comparisonNote: { type: 'STRING' },
        detectedRating: {
          type: 'STRING',
          enum: ['good', 'normal', 'bad'],
          nullable: true,
        },
        detectedCleanHit: { type: 'BOOLEAN' },
        detectedTastingNote: { type: 'STRING' },
        warnings: {
          type: 'ARRAY',
          items: { type: 'STRING' },
        },
      },
      required: [
        'phases',
        'timeSeries',
        'voiceNotes',
        'aiObservation',
        'comparisonNote',
        'detectedCleanHit',
        'detectedTastingNote',
        'warnings',
      ],
    };

    const genRes = await fetch(
      `${GEMINI_BASE}/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                {
                  fileData: {
                    mimeType: uploaded.mimeType,
                    fileUri: uploaded.uri,
                  },
                },
                { text: prompt },
              ],
            },
          ],
          generationConfig: {
            responseMimeType: 'application/json',
            responseSchema,
          },
        }),
      }
    );

    if (!genRes.ok) {
      const errText = await genRes.text();
      throw new Error(`Gemini 動画解析エラー (${genRes.status}): ${errText}`);
    }

    const genJson = await genRes.json();
    const rawText = genJson?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) {
      throw new Error('Gemini から解析結果を取得できませんでした。');
    }

    const parsed = safeParseJson<AnalyzedBrewDraft>(rawText);
    return sanitizeAndValidateDraft(parsed, lastBeanName, lastGrindSize);
  } finally {
    onProgress?.({ stage: 'cleaning', message: '一時ファイルを削除中...' });
    await deleteGeminiFile(apiKey, uploaded.name);
  }
}

export async function analyzeBeanBestConditions(params: {
  apiKey: string;
  model: string;
  beanId: string;
  beanName: string;
  logs: BrewLog[];
}): Promise<AiBeanReport> {
  const { apiKey, model, beanId, beanName, logs } = params;

  if (!apiKey.trim()) {
    throw new Error('Gemini API キーが設定されていません。設定画面から入力してください。');
  }
  if (logs.length === 0) {
    throw new Error('分析対象のログがありません。');
  }

  const compactLogs = logs.map((l) => ({
    date: l.brewedAt.slice(0, 10),
    servingSize:
      (l.servingSize ?? (l.doseG != null ? (l.doseG < 15.5 ? '1cup' : '2cup') : null)) === '2cup'
        ? '2人用（約20g）'
        : '1人用（約10g）',
    grindSize: l.grindSize,
    waterTempC: l.waterTempC,
    doseG: l.doseG,
    totalWaterG: l.totalWaterG,
    totalTimeSec: l.totalTimeSec,
    ratio: l.ratio,
    avgFlowRateGps: l.avgFlowRateGps,
    phases: l.phases,
    voiceNotes: l.voiceNotes,
    aiObservation: l.aiObservation,
    rating: l.rating,
    isCleanHit: l.isCleanHit,
    tastingNote: l.tastingNote,
  }));

  const prompt = `あなたはスペシャルティコーヒーの抽出データアナリストです。
以下は「${beanName}」の過去の抽出ログ一覧（${logs.length}回分）です。
抽出器具は「1人用（粉量10g付近）」と「2人用（粉量20g付近）」の2種類があります。
これらのデータと感想・評価（特に isCleanHit=true や rating="good"）を比較分析し、1人用・2人用の違いも踏まえてベストな抽出条件を日本語でわかりやすくまとめてください。

【抽出ログデータ】
${JSON.stringify(compactLogs, null, 2)}

【出力してほしい内容】
1. bestConditionsSummary: 高評価・クリーンヒット回の共通点（おすすめ湯温、挽きの粗さ、総時間、注湯ペースの傾向）を具体的に。
2. negativePatternsSummary: イマイチ・普通だった回に見られる原因傾向（温度が高すぎ/低すぎ、流速のブレなど）。データが少ない場合はその旨を簡潔に記載。
3. nextSuggestion: 次回試すとさらに良くなりそうな「1ポイント調整案」。
4. recommendedRecipe: 導き出したベストレシピ案（各項目を簡潔な日本語文字列で）。`;

  const responseSchema = {
    type: 'OBJECT',
    properties: {
      bestConditionsSummary: { type: 'STRING' },
      negativePatternsSummary: { type: 'STRING' },
      nextSuggestion: { type: 'STRING' },
      recommendedRecipe: {
        type: 'OBJECT',
        properties: {
          waterTempC: { type: 'STRING' },
          grindSize: { type: 'STRING' },
          doseG: { type: 'STRING' },
          totalWaterG: { type: 'STRING' },
          totalTimeSec: { type: 'STRING' },
          keyTips: { type: 'STRING' },
        },
        required: [
          'waterTempC',
          'grindSize',
          'doseG',
          'totalWaterG',
          'totalTimeSec',
          'keyTips',
        ],
      },
    },
    required: [
      'bestConditionsSummary',
      'negativePatternsSummary',
      'nextSuggestion',
      'recommendedRecipe',
    ],
  };

  const res = await fetch(
    `${GEMINI_BASE}/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema,
        },
      }),
    }
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gemini ベスト条件分析エラー (${res.status}): ${errText}`);
  }

  const json = await res.json();
  const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawText) {
    throw new Error('Gemini から分析レポートを取得できませんでした。');
  }

  const parsed = safeParseJson<{
    bestConditionsSummary: string;
    negativePatternsSummary: string;
    nextSuggestion: string;
    recommendedRecipe: AiBeanReport['recommendedRecipe'];
  }>(rawText);
  return {
    id: `report_${beanId}_${Date.now()}`,
    beanId,
    beanName,
    analyzedLogCount: logs.length,
    generatedAt: new Date().toISOString(),
    bestConditionsSummary: parsed.bestConditionsSummary,
    negativePatternsSummary: parsed.negativePatternsSummary,
    nextSuggestion: parsed.nextSuggestion,
    recommendedRecipe: parsed.recommendedRecipe,
  };
}
