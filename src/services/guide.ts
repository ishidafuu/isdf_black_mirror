import type { BrewLog, BrewPhase, GuideRecipe } from '../types/brew';

export interface ActiveGuideStep {
  phaseName: string;
  isPouring: boolean;
  isWaitingNext: boolean;
  isFinished: boolean;
  targetWeightNowG: number;
  phaseEndWeightG: number;
  recommendedFlowGps: number;
  flowAdviceLabel: string;
  remainingSecInStep: number;
  nextPhaseLabel: string | null;
  progressPct: number;
}

export function describeFlowRate(gps: number): string {
  if (gps <= 0.1) return '注湯ストップ（蒸らし・待機）';
  if (gps < 2.2) return 'ごく細く・じっくり点滴気味';
  if (gps < 3.5) return '細く一定に・落ち着いた水流';
  if (gps < 5.0) return '中くらいの安定した水流';
  return '太め・しっかりめの水流';
}

function normalizePhasesFromLog(log: BrewLog): BrewPhase[] {
  if (log.phases && log.phases.length > 0) {
    return [...log.phases].sort((a, b) => a.startSec - b.startSec);
  }
  const totalWater = log.totalWaterG ?? 240;
  const totalTime = log.totalTimeSec ?? 150;
  return [
    { name: '蒸らし', startSec: 0, endSec: Math.min(40, Math.round(totalTime * 0.25)), targetWeightG: Math.round(totalWater * 0.15) },
    { name: '1投目', startSec: Math.min(40, Math.round(totalTime * 0.25)), endSec: Math.round(totalTime * 0.55), targetWeightG: Math.round(totalWater * 0.55) },
    { name: '2投目', startSec: Math.round(totalTime * 0.6), endSec: Math.round(totalTime * 0.8), targetWeightG: totalWater },
  ];
}

/** 特定の過去ログから再現用ガイドレシピを生成 */
export function buildGuideFromLog(log: BrewLog): GuideRecipe {
  const phases = normalizePhasesFromLog(log);
  const totalTimeSec = Math.max(
    log.totalTimeSec ?? 0,
    phases[phases.length - 1]?.endSec ?? 150
  );
  return {
    id: `log_${log.id}`,
    label: `${log.isCleanHit ? '⭐ ' : ''}${log.beanName}（${log.brewedAt.slice(5, 10)} / ${log.waterTempC ?? '?'}℃）`,
    beanId: log.beanId,
    beanName: log.beanName,
    source: 'log',
    waterTempC: log.waterTempC,
    grindSize: log.grindSize,
    doseG: log.doseG,
    totalWaterG: log.totalWaterG,
    totalTimeSec,
    phases,
    timeSeries: log.timeSeries,
    notes: log.tastingNote || log.aiObservation,
  };
}

/**
 * 溜まったログから豆ごとの「最適ドリップ」を割り出す。
 * 優先順位：⭐クリーンヒット回 ＞ 👍良い評価回 ＞ 全ログ
 */
export function computeOptimalGuides(logs: BrewLog[]): GuideRecipe[] {
  const byBean = new Map<string, BrewLog[]>();
  for (const log of logs) {
    const key = log.beanId || log.beanName;
    const arr = byBean.get(key) ?? [];
    arr.push(log);
    byBean.set(key, arr);
  }

  const results: GuideRecipe[] = [];

  for (const [, beanLogs] of byBean) {
    const cleanHits = beanLogs.filter((l) => l.isCleanHit);
    const goods = beanLogs.filter((l) => l.rating === 'good');
    const sourceLogs =
      cleanHits.length > 0 ? cleanHits : goods.length > 0 ? goods : beanLogs;

    if (sourceLogs.length === 0) continue;

    const avg = (vals: (number | null | undefined)[], digits = 1): number | null => {
      const valid = vals.filter((v): v is number => v != null && Number.isFinite(v));
      if (valid.length === 0) return null;
      const mean = valid.reduce((a, b) => a + b, 0) / valid.length;
      return Number(mean.toFixed(digits));
    };

    // フェーズ構造は最良の基準回（最新クリーンヒットまたは最新良い回）をベースに平均化
    const anchor = sourceLogs[0];
    const basePhases = normalizePhasesFromLog(anchor);

    const averagedPhases: BrewPhase[] = basePhases.map((bp, idx) => {
      const matched = sourceLogs
        .map((l) => l.phases?.[idx])
        .filter((p): p is BrewPhase => Boolean(p));
      if (matched.length === 0) return bp;
      const startSec = Math.round(
        matched.reduce((s, p) => s + p.startSec, 0) / matched.length
      );
      const endSec = Math.max(
        startSec + 5,
        Math.round(matched.reduce((s, p) => s + p.endSec, 0) / matched.length)
      );
      const targetWeightG = Number(
        (matched.reduce((s, p) => s + p.targetWeightG, 0) / matched.length).toFixed(0)
      );
      return { name: bp.name, startSec, endSec, targetWeightG };
    });

    const totalTimeSec = Math.round(
      avg(sourceLogs.map((l) => l.totalTimeSec), 0) ??
        averagedPhases[averagedPhases.length - 1]?.endSec ??
        150
    );

    const basisLabel =
      cleanHits.length > 0
        ? `⭐クリーンヒット${cleanHits.length}回から算出`
        : goods.length > 0
          ? `👍良い評価${goods.length}回から算出`
          : `${beanLogs.length}回のログから算出`;

    results.push({
      id: `optimal_${anchor.beanId || anchor.beanName}`,
      label: `🎯 最適ドリップ：${anchor.beanName}（${basisLabel}）`,
      beanId: anchor.beanId,
      beanName: anchor.beanName,
      source: 'optimal',
      waterTempC: avg(sourceLogs.map((l) => l.waterTempC), 1),
      grindSize: anchor.grindSize,
      doseG: avg(sourceLogs.map((l) => l.doseG), 1),
      totalWaterG: avg(sourceLogs.map((l) => l.totalWaterG), 0),
      totalTimeSec,
      phases: averagedPhases,
      notes: basisLabel,
    });
  }

  return results;
}

/** 現在の経過秒数に対するリアルタイムガイド（目標湯量・推奨流速・次フェーズカウントダウン）を計算 */
export function evaluateGuideAtSec(
  recipe: GuideRecipe,
  elapsedSec: number
): ActiveGuideStep {
  const phases = recipe.phases;
  const totalSec = Math.max(1, recipe.totalTimeSec);
  const progressPct = Math.min(100, Math.round((elapsedSec / totalSec) * 100));

  if (elapsedSec >= totalSec) {
    const finalW =
      recipe.totalWaterG ?? phases[phases.length - 1]?.targetWeightG ?? 0;
    return {
      phaseName: '抽出完了（目標時間到達）',
      isPouring: false,
      isWaitingNext: false,
      isFinished: true,
      targetWeightNowG: finalW,
      phaseEndWeightG: finalW,
      recommendedFlowGps: 0,
      flowAdviceLabel: 'サーバーからドリッパーを外してください',
      remainingSecInStep: 0,
      nextPhaseLabel: null,
      progressPct: 100,
    };
  }

  let prevEndWeight = 0;
  for (let i = 0; i < phases.length; i++) {
    const ph = phases[i];
    const nextPh = phases[i + 1] ?? null;

    // フェーズ間の待機時間（注湯インターバル）
    if (elapsedSec < ph.startSec) {
      return {
        phaseName: `${ph.name} 待機中`,
        isPouring: false,
        isWaitingNext: true,
        isFinished: false,
        targetWeightNowG: prevEndWeight,
        phaseEndWeightG: prevEndWeight,
        recommendedFlowGps: 0,
        flowAdviceLabel: describeFlowRate(0),
        remainingSecInStep: ph.startSec - elapsedSec,
        nextPhaseLabel: `${ph.name}（→ ${ph.targetWeightG}g）`,
        progressPct,
      };
    }

    // このフェーズの実行中
    if (elapsedSec >= ph.startSec && elapsedSec < ph.endSec) {
      const duration = Math.max(1, ph.endSec - ph.startSec);
      const addedWeight = Math.max(0, ph.targetWeightG - prevEndWeight);
      const isBloom = ph.name.includes('蒸らし');

      // 蒸らしは最初の約12秒で注ぎ切り、残りは蒸らし待機として案内
      if (isBloom && duration > 15) {
        const pourWindow = Math.min(12, Math.round(duration * 0.35));
        const inBloomSec = elapsedSec - ph.startSec;
        if (inBloomSec < pourWindow) {
          const gps = Number((addedWeight / pourWindow).toFixed(1));
          const nowWeight = Math.round(prevEndWeight + (addedWeight * inBloomSec) / pourWindow);
          return {
            phaseName: `${ph.name}（注湯）`,
            isPouring: true,
            isWaitingNext: false,
            isFinished: false,
            targetWeightNowG: nowWeight,
            phaseEndWeightG: ph.targetWeightG,
            recommendedFlowGps: gps,
            flowAdviceLabel: describeFlowRate(gps),
            remainingSecInStep: pourWindow - inBloomSec,
            nextPhaseLabel: `蒸らし待機（${ph.targetWeightG}gで止める）`,
            progressPct,
          };
        }
        return {
          phaseName: `${ph.name}（待機）`,
          isPouring: false,
          isWaitingNext: true,
          isFinished: false,
          targetWeightNowG: ph.targetWeightG,
          phaseEndWeightG: ph.targetWeightG,
          recommendedFlowGps: 0,
          flowAdviceLabel: '注がず蒸らし待機',
          remainingSecInStep: ph.endSec - elapsedSec,
          nextPhaseLabel: nextPh ? `${nextPh.name}（→ ${nextPh.targetWeightG}g）` : '落ち切り待ち',
          progressPct,
        };
      }

      const gps = Number((addedWeight / duration).toFixed(1));
      const fraction = (elapsedSec - ph.startSec) / duration;
      const nowWeight = Math.round(prevEndWeight + addedWeight * fraction);

      return {
        phaseName: ph.name,
        isPouring: true,
        isWaitingNext: false,
        isFinished: false,
        targetWeightNowG: nowWeight,
        phaseEndWeightG: ph.targetWeightG,
        recommendedFlowGps: gps,
        flowAdviceLabel: describeFlowRate(gps),
        remainingSecInStep: ph.endSec - elapsedSec,
        nextPhaseLabel: nextPh ? `${nextPh.name}（→ ${nextPh.targetWeightG}g）` : '落ち切り待ち',
        progressPct,
      };
    }

    prevEndWeight = ph.targetWeightG;
  }

  // 最終投の終了後〜落ち切り完了まで
  const finalW = recipe.totalWaterG ?? prevEndWeight;
  return {
    phaseName: '落ち切り待ち',
    isPouring: false,
    isWaitingNext: true,
    isFinished: false,
    targetWeightNowG: finalW,
    phaseEndWeightG: finalW,
    recommendedFlowGps: 0,
    flowAdviceLabel: '注湯終了・落ち切りを待つ',
    remainingSecInStep: Math.max(0, totalSec - elapsedSec),
    nextPhaseLabel: '抽出完了',
    progressPct,
  };
}
