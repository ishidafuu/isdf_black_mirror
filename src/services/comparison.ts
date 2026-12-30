import type { BrewLog, BrewPhase, ServingSize } from '../types/brew';
import { formatTimeSec, inferServingSize } from './validation';

export interface DiffRow {
  label: string;
  prevDisplay: string;
  currDisplay: string;
  deltaText: string;
  changed: boolean;
}

export interface BrewComparisonSummary {
  rows: DiffRow[];
  tasteImpactHints: string[];
}

export interface ComparableBrewInput {
  beanName: string;
  grindSize: string;
  waterTempC: number | null;
  doseG: number | null;
  totalWaterG: number | null;
  totalTimeSec: number | null;
  ratio: number | null;
  avgFlowRateGps: number | null;
  phases: BrewPhase[];
}

export function resolveLogServingSize(log: Pick<BrewLog, 'servingSize' | 'doseG'>): ServingSize {
  return log.servingSize ?? inferServingSize(log.doseG);
}

/**
 * 同じ抽出器具サイズ（1人用 / 2人用）に限定して比較対象となる前回ログを選定する。
 * 優先順位：同じ豆＆同じサイズ ＞ 同じサイズ（別の豆） ＞ なければ null（異サイズとは混ぜない）
 */
export function findBestPreviousLog(
  logs: BrewLog[],
  currentBeanName: string | null | undefined,
  currentServingSize?: ServingSize
): { log: BrewLog; sameBean: boolean } | null {
  if (logs.length === 0) return null;

  const candidates = currentServingSize
    ? logs.filter((l) => resolveLogServingSize(l) === currentServingSize)
    : logs;

  if (candidates.length === 0) return null;

  const normalized = (currentBeanName ?? '').trim().toLowerCase();
  if (normalized) {
    const sameBeanLog = candidates.find(
      (l) => l.beanName.trim().toLowerCase() === normalized
    );
    if (sameBeanLog) return { log: sameBeanLog, sameBean: true };
  }
  return { log: candidates[0], sameBean: false };
}

function fmtSigned(diff: number, digits: number, unit: string): string {
  const rounded = Number(diff.toFixed(digits));
  if (rounded === 0) return '変化なし';
  const sign = rounded > 0 ? '+' : '';
  return `${sign}${rounded}${unit}`;
}

export function buildBrewComparison(
  prev: BrewLog,
  curr: ComparableBrewInput
): BrewComparisonSummary {
  const rows: DiffRow[] = [];
  const hints: string[] = [];

  // 1. 湯温
  if (prev.waterTempC != null || curr.waterTempC != null) {
    const diff =
      prev.waterTempC != null && curr.waterTempC != null
        ? curr.waterTempC - prev.waterTempC
        : null;
    rows.push({
      label: '湯温',
      prevDisplay: prev.waterTempC != null ? `${prev.waterTempC}℃` : '--',
      currDisplay: curr.waterTempC != null ? `${curr.waterTempC}℃` : '--',
      deltaText: diff != null ? fmtSigned(diff, 1, '℃') : '--',
      changed: diff != null && Math.abs(diff) >= 0.5,
    });
    if (diff != null && diff >= 1.0) {
      hints.push(`湯温が +${diff.toFixed(1)}℃ 高い：抽出が進みやすく、香り・コク・苦味（高めすぎると渋み）が出やすい傾向`);
    } else if (diff != null && diff <= -1.0) {
      hints.push(`湯温が ${diff.toFixed(1)}℃ 低い：雑味・苦味が抑えられ、まろやか・甘みや柔らかな酸味が出やすい傾向`);
    }
  }

  // 2. 挽きの粗さ
  const prevGrind = (prev.grindSize || '').trim();
  const currGrind = (curr.grindSize || '').trim();
  if (prevGrind || currGrind) {
    const same = prevGrind === currGrind;
    rows.push({
      label: '挽き目',
      prevDisplay: prevGrind || '--',
      currDisplay: currGrind || '--',
      deltaText: same ? '同じ' : '変更あり',
      changed: !same,
    });
    if (!same && prevGrind && currGrind) {
      hints.push(`挽き目が「${prevGrind}」→「${currGrind}」に変更：細かめなら濃く・コク増、粗めなら軽やか・スッキリ方向に変化`);
    }
  }

  // 3. 粉量
  if (prev.doseG != null || curr.doseG != null) {
    const diff =
      prev.doseG != null && curr.doseG != null ? curr.doseG - prev.doseG : null;
    rows.push({
      label: '粉量',
      prevDisplay: prev.doseG != null ? `${prev.doseG}g` : '--',
      currDisplay: curr.doseG != null ? `${curr.doseG}g` : '--',
      deltaText: diff != null ? fmtSigned(diff, 1, 'g') : '--',
      changed: diff != null && Math.abs(diff) >= 0.3,
    });
  }

  // 4. 総湯量
  if (prev.totalWaterG != null || curr.totalWaterG != null) {
    const diff =
      prev.totalWaterG != null && curr.totalWaterG != null
        ? curr.totalWaterG - prev.totalWaterG
        : null;
    rows.push({
      label: '総湯量',
      prevDisplay: prev.totalWaterG != null ? `${prev.totalWaterG}g` : '--',
      currDisplay: curr.totalWaterG != null ? `${curr.totalWaterG}g` : '--',
      deltaText: diff != null ? fmtSigned(diff, 1, 'g') : '--',
      changed: diff != null && Math.abs(diff) >= 3,
    });
  }

  // 5. 比率（ブリューレシオ）
  if (prev.ratio != null || curr.ratio != null) {
    const diff =
      prev.ratio != null && curr.ratio != null ? curr.ratio - prev.ratio : null;
    rows.push({
      label: '比率',
      prevDisplay: prev.ratio != null ? `1:${prev.ratio}` : '--',
      currDisplay: curr.ratio != null ? `1:${curr.ratio}` : '--',
      deltaText: diff != null ? fmtSigned(diff, 1, '') : '--',
      changed: diff != null && Math.abs(diff) >= 0.5,
    });
    if (diff != null && diff >= 0.8) {
      hints.push(`比率が 1:${prev.ratio} → 1:${curr.ratio}（お湯多め）：濃度が軽くなり、スッキリ・クリアな口当たり寄り`);
    } else if (diff != null && diff <= -0.8) {
      hints.push(`比率が 1:${prev.ratio} → 1:${curr.ratio}（粉比率高め）：ボディ感・濃度がしっかり出やすい傾向`);
    }
  }

  // 6. 総時間
  if (prev.totalTimeSec != null || curr.totalTimeSec != null) {
    const diff =
      prev.totalTimeSec != null && curr.totalTimeSec != null
        ? curr.totalTimeSec - prev.totalTimeSec
        : null;
    rows.push({
      label: '総時間',
      prevDisplay: formatTimeSec(prev.totalTimeSec),
      currDisplay: formatTimeSec(curr.totalTimeSec),
      deltaText: diff != null ? fmtSigned(diff, 0, '秒') : '--',
      changed: diff != null && Math.abs(diff) >= 5,
    });
    if (diff != null && diff >= 10) {
      hints.push(`総時間が +${diff}秒 長い：お湯との接触時間が長く、甘み・コクが増す一方、長すぎると後半の雑味・渋みにつながりやすい`);
    } else if (diff != null && diff <= -10) {
      hints.push(`総時間が ${diff}秒 短い：軽やかで爽やかな酸味が出やすい一方、短すぎると薄め・未抽出気味になることも`);
    }
  }

  // 7. 平均流速
  if (prev.avgFlowRateGps != null || curr.avgFlowRateGps != null) {
    const diff =
      prev.avgFlowRateGps != null && curr.avgFlowRateGps != null
        ? curr.avgFlowRateGps - prev.avgFlowRateGps
        : null;
    rows.push({
      label: '平均流速',
      prevDisplay: prev.avgFlowRateGps != null ? `${prev.avgFlowRateGps} g/s` : '--',
      currDisplay: curr.avgFlowRateGps != null ? `${curr.avgFlowRateGps} g/s` : '--',
      deltaText: diff != null ? fmtSigned(diff, 2, ' g/s') : '--',
      changed: diff != null && Math.abs(diff) >= 0.15,
    });
    if (diff != null && diff >= 0.2) {
      hints.push(`平均流速が速め（+${diff.toFixed(2)} g/s）：攪拌が強まり、明るさやキレが出やすい（強すぎると雑味の原因）`);
    } else if (diff != null && diff <= -0.2) {
      hints.push(`平均流速がゆっくり（${diff.toFixed(2)} g/s）：落ち着いた抽出で、甘みや丸みが出やすい傾向`);
    }
  }

  // 8. 蒸らし（最初のフェーズ）
  const prevBloom = prev.phases?.[0];
  const currBloom = curr.phases?.[0];
  if (prevBloom && currBloom) {
    const prevSec = Math.max(0, prevBloom.endSec - prevBloom.startSec);
    const currSec = Math.max(0, currBloom.endSec - currBloom.startSec);
    const diffSec = currSec - prevSec;
    const diffW = currBloom.targetWeightG - prevBloom.targetWeightG;
    rows.push({
      label: '蒸らし',
      prevDisplay: `${prevSec}秒 / ${prevBloom.targetWeightG}g`,
      currDisplay: `${currSec}秒 / ${currBloom.targetWeightG}g`,
      deltaText:
        diffSec === 0 && Math.abs(diffW) < 1
          ? 'ほぼ同じ'
          : `${fmtSigned(diffSec, 0, '秒')} / ${fmtSigned(diffW, 0, 'g')}`,
      changed: Math.abs(diffSec) >= 5 || Math.abs(diffW) >= 4,
    });
  }

  // 9. 投数（フェーズ数）
  if ((prev.phases?.length ?? 0) > 0 || (curr.phases?.length ?? 0) > 0) {
    const pLen = prev.phases?.length ?? 0;
    const cLen = curr.phases?.length ?? 0;
    rows.push({
      label: 'フェーズ数',
      prevDisplay: `${pLen}段階`,
      currDisplay: `${cLen}段階`,
      deltaText: pLen === cLen ? '同じ' : fmtSigned(cLen - pLen, 0, '段階'),
      changed: pLen !== cLen,
    });
  }

  if (hints.length === 0) {
    hints.push('前回とほぼ同じ条件で安定して抽出できています！味の微差（豆のエイジングや注ぎの細かさなど）をメモしておくと発見があります。');
  }

  return { rows, tasteImpactHints: hints };
}
