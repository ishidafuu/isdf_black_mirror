import type {
  AnalyzedBrewDraft,
  BrewPhase,
  ServingSize,
  TimeSeriesPoint,
} from '../types/brew';

export function inferServingSize(doseG: number | null | undefined): ServingSize {
  if (doseG == null || !Number.isFinite(doseG) || doseG <= 0) return null;
  // 10g付近 = 1人用、20g付近 = 2人用（中間の15.5gを境界とする）
  return doseG < 15.5 ? '1cup' : '2cup';
}

export function formatServingSize(
  servingSize: ServingSize | undefined,
  doseG?: number | null
): string {
  const resolved = servingSize ?? inferServingSize(doseG);
  if (resolved === '1cup') return '1人用';
  if (resolved === '2cup') return '2人用';
  return '';
}

export function formatTimeSec(sec: number | null | undefined): string {
  if (sec == null || Number.isNaN(sec) || sec < 0) return '--:--';
  const total = Math.round(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * timeSeries が不足・欠損していても、phases や総湯量・総時間から
 * グラフ描画可能な時系列データ（湯量・流速・比率）を補完生成する。
 */
export function resolveBrewTimeSeries(params: {
  timeSeries?: TimeSeriesPoint[];
  phases?: BrewPhase[];
  doseG?: number | null;
  totalWaterG?: number | null;
  totalTimeSec?: number | null;
}): { points: TimeSeriesPoint[]; isEstimated: boolean } {
  const { timeSeries = [], phases = [], doseG, totalWaterG, totalTimeSec } = params;
  const safeDose = doseG && doseG > 0 ? doseG : null;

  if (timeSeries.length >= 2) {
    const hasAnyFlow = timeSeries.some((p) => p.flowRateGps > 0);
    const enriched = timeSeries.map((pt, idx) => {
      let flow = pt.flowRateGps;
      if (!hasAnyFlow && idx > 0) {
        const prev = timeSeries[idx - 1];
        const dt = pt.sec - prev.sec;
        const dw = Math.max(0, pt.weightG - prev.weightG);
        flow = dt > 0 ? Number((dw / dt).toFixed(1)) : 0;
      }
      const ratio =
        pt.ratio > 0
          ? pt.ratio
          : safeDose
            ? Number((pt.weightG / safeDose).toFixed(1))
            : 0;
      return { ...pt, flowRateGps: flow, ratio };
    });
    return { points: enriched, isEstimated: false };
  }

  // phases から時系列を合成
  if (phases.length > 0) {
    const sorted = [...phases].sort((a, b) => a.startSec - b.startSec);
    const pts: TimeSeriesPoint[] = [{ sec: 0, weightG: 0, flowRateGps: 0, ratio: 0 }];
    let prevWeight = 0;

    for (const ph of sorted) {
      if (ph.startSec > pts[pts.length - 1].sec) {
        pts.push({
          sec: ph.startSec,
          weightG: prevWeight,
          flowRateGps: 0,
          ratio: safeDose ? Number((prevWeight / safeDose).toFixed(1)) : 0,
        });
      }
      const duration = Math.max(1, ph.endSec - ph.startSec);
      const added = Math.max(0, ph.targetWeightG - prevWeight);
      const flow = Number((added / duration).toFixed(1));
      const endSec = Math.max(ph.startSec + 1, ph.endSec);
      pts.push({
        sec: endSec,
        weightG: ph.targetWeightG,
        flowRateGps: flow,
        ratio: safeDose ? Number((ph.targetWeightG / safeDose).toFixed(1)) : 0,
      });
      prevWeight = ph.targetWeightG;
    }

    const finalSec = totalTimeSec && totalTimeSec > pts[pts.length - 1].sec ? totalTimeSec : null;
    const finalWater = totalWaterG && totalWaterG > prevWeight ? totalWaterG : prevWeight;
    if (finalSec) {
      pts.push({
        sec: finalSec,
        weightG: finalWater,
        flowRateGps: 0,
        ratio: safeDose ? Number((finalWater / safeDose).toFixed(1)) : 0,
      });
    }
    return { points: pts, isEstimated: true };
  }

  // サマリーのみある場合の最小カーブ
  if (totalWaterG && totalWaterG > 0 && totalTimeSec && totalTimeSec > 0) {
    const avgFlow = Number((totalWaterG / totalTimeSec).toFixed(1));
    const midSec = Math.round(totalTimeSec * 0.5);
    const midWater = Number((totalWaterG * 0.55).toFixed(1));
    return {
      points: [
        { sec: 0, weightG: 0, flowRateGps: 0, ratio: 0 },
        {
          sec: midSec,
          weightG: midWater,
          flowRateGps: avgFlow,
          ratio: safeDose ? Number((midWater / safeDose).toFixed(1)) : 0,
        },
        {
          sec: totalTimeSec,
          weightG: totalWaterG,
          flowRateGps: 0,
          ratio: safeDose ? Number((totalWaterG / safeDose).toFixed(1)) : 0,
        },
      ],
      isEstimated: true,
    };
  }

  return { points: [], isEstimated: false };
}

export function sanitizeAndValidateDraft(
  raw: AnalyzedBrewDraft,
  fallbackBeanName: string | null,
  fallbackGrindSize: string
): AnalyzedBrewDraft {
  const warnings = [...(raw.warnings ?? [])];

  // 時系列データを秒でソートし、単調増加チェック
  const sortedSeries: TimeSeriesPoint[] = [...(raw.timeSeries ?? [])]
    .filter((p) => Number.isFinite(p.sec) && p.sec >= 0)
    .sort((a, b) => a.sec - b.sec);

  const cleanedSeries: TimeSeriesPoint[] = [];
  let maxWeightSoFar = 0;
  for (const pt of sortedSeries) {
    let weightG = Number.isFinite(pt.weightG) && pt.weightG >= 0 ? pt.weightG : maxWeightSoFar;
    if (weightG < maxWeightSoFar - 2) {
      // 明らかな誤読（総湯量が大きく減少）は直前値で補正
      weightG = maxWeightSoFar;
    } else if (weightG > maxWeightSoFar) {
      maxWeightSoFar = weightG;
    }
    const flowRateGps =
      Number.isFinite(pt.flowRateGps) && pt.flowRateGps >= 0 && pt.flowRateGps <= 30
        ? Number(pt.flowRateGps.toFixed(1))
        : 0;
    const ratio =
      Number.isFinite(pt.ratio) && pt.ratio >= 0 ? Number(pt.ratio.toFixed(1)) : 0;

    // 同じ秒の重複を除去
    if (cleanedSeries.length > 0 && cleanedSeries[cleanedSeries.length - 1].sec === Math.round(pt.sec)) {
      cleanedSeries[cleanedSeries.length - 1] = {
        sec: Math.round(pt.sec),
        weightG: Number(weightG.toFixed(1)),
        flowRateGps,
        ratio,
      };
    } else {
      cleanedSeries.push({
        sec: Math.round(pt.sec),
        weightG: Number(weightG.toFixed(1)),
        flowRateGps,
        ratio,
      });
    }
  }

  let doseG = raw.doseG != null && raw.doseG > 0 ? Number(raw.doseG.toFixed(1)) : null;
  let totalWaterG =
    raw.totalWaterG != null && raw.totalWaterG > 0
      ? Number(raw.totalWaterG.toFixed(1))
      : maxWeightSoFar > 0
        ? Number(maxWeightSoFar.toFixed(1))
        : null;
  let ratio = raw.ratio != null && raw.ratio > 0 ? Number(raw.ratio.toFixed(1)) : null;
  const totalTimeSec =
    raw.totalTimeSec != null && raw.totalTimeSec > 0
      ? Math.round(raw.totalTimeSec)
      : cleanedSeries.length > 0
        ? cleanedSeries[cleanedSeries.length - 1].sec
        : null;

  // 粉量・湯量・比率の相互検算と補完
  if (doseG == null && totalWaterG != null && ratio != null && ratio > 0) {
    doseG = Number((totalWaterG / ratio).toFixed(1));
    warnings.push(`粉量は総湯量と比率（1:${ratio}）から逆算しました（${doseG}g）`);
  }
  if (ratio == null && doseG != null && totalWaterG != null && doseG > 0) {
    ratio = Number((totalWaterG / doseG).toFixed(1));
  }
  if (doseG != null && totalWaterG != null && ratio != null && doseG > 0) {
    const calcRatio = totalWaterG / doseG;
    if (Math.abs(calcRatio - ratio) > 1.5) {
      warnings.push(
        `スケールの比率表示（1:${ratio}）と計算値（1:${calcRatio.toFixed(1)}）に差があります。粉量・湯量を確認してください。`
      );
    }
  }

  const avgFlowRateGps =
    raw.avgFlowRateGps != null && raw.avgFlowRateGps > 0
      ? Number(raw.avgFlowRateGps.toFixed(2))
      : totalWaterG != null && totalTimeSec != null && totalTimeSec > 0
        ? Number((totalWaterG / totalTimeSec).toFixed(2))
        : null;

  const phases: BrewPhase[] = [...(raw.phases ?? [])]
    .filter((ph) => ph.name && Number.isFinite(ph.startSec))
    .sort((a, b) => a.startSec - b.startSec)
    .map((ph) => ({
      name: ph.name,
      startSec: Math.max(0, Math.round(ph.startSec)),
      endSec: Math.max(Math.round(ph.startSec), Math.round(ph.endSec || ph.startSec)),
      targetWeightG: Number((ph.targetWeightG || 0).toFixed(1)),
    }));

  const beanName = raw.beanName?.trim() || fallbackBeanName || '名称未設定の豆';
  const grindSize = raw.grindSize?.trim() || fallbackGrindSize || '中細挽き';
  const servingSize = raw.servingSize ?? inferServingSize(doseG);

  return {
    ...raw,
    beanName,
    grindSize,
    servingSize,
    doseG,
    totalWaterG,
    totalTimeSec,
    ratio,
    avgFlowRateGps,
    phases,
    timeSeries: cleanedSeries,
    warnings,
  };
}
