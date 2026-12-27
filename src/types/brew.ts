export type BrewRating = 'good' | 'normal' | 'bad' | null;
export type ServingSize = '1cup' | '2cup' | null;

export interface Bean {
  id: string;
  name: string;
  roastLevel?: string;
  notes?: string;
  createdAt: string;
  lastUsedAt: string;
}

export interface BrewPhase {
  name: string;
  startSec: number;
  endSec: number;
  targetWeightG: number;
}

export interface TimeSeriesPoint {
  sec: number;
  weightG: number;
  flowRateGps: number;
  ratio: number;
}

export interface VoiceNote {
  sec: number;
  text: string;
}

export interface BrewLog {
  id: string;
  brewedAt: string;
  beanId: string;
  beanName: string;
  grindSize: string;
  servingSize?: ServingSize;
  waterTempC: number | null;
  doseG: number | null;
  totalWaterG: number | null;
  totalTimeSec: number | null;
  ratio: number | null;
  avgFlowRateGps: number | null;
  phases: BrewPhase[];
  timeSeries: TimeSeriesPoint[];
  voiceNotes: VoiceNote[];
  aiObservation: string;
  comparisonNote?: string;
  rating: BrewRating;
  isCleanHit: boolean;
  tastingNote: string;
  videoBlobId: string | null;
}

export interface VideoRecord {
  id: string;
  brewLogId: string;
  blob: Blob;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
}

export interface PendingVideo {
  id: string;
  blob: Blob;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
  durationSec?: number;
  lastError?: string | null;
}

export interface AiBeanReport {
  id: string;
  beanId: string;
  beanName: string;
  analyzedLogCount: number;
  generatedAt: string;
  bestConditionsSummary: string;
  negativePatternsSummary: string;
  nextSuggestion: string;
  recommendedRecipe: {
    waterTempC: string;
    grindSize: string;
    doseG: string;
    totalWaterG: string;
    totalTimeSec: string;
    keyTips: string;
  };
}

export interface GuideRecipe {
  id: string;
  label: string;
  beanId?: string;
  beanName: string;
  source: 'optimal' | 'log';
  waterTempC: number | null;
  grindSize: string;
  doseG: number | null;
  totalWaterG: number | null;
  totalTimeSec: number;
  phases: BrewPhase[];
  timeSeries?: TimeSeriesPoint[];
  notes?: string;
}

export interface AppSettings {
  id: 'default';
  geminiApiKey: string;
  geminiModel: string;
  defaultEquipment: string;
  lastBeanId: string | null;
  lastGrindSize: string;
}

export interface AnalyzedBrewDraft {
  beanName: string | null;
  grindSize: string | null;
  servingSize?: ServingSize;
  waterTempC: number | null;
  doseG: number | null;
  totalWaterG: number | null;
  totalTimeSec: number | null;
  ratio: number | null;
  avgFlowRateGps: number | null;
  phases: BrewPhase[];
  timeSeries: TimeSeriesPoint[];
  voiceNotes: VoiceNote[];
  aiObservation: string;
  comparisonNote?: string;
  detectedRating: BrewRating;
  detectedCleanHit: boolean;
  detectedTastingNote: string;
  warnings: string[];
}
