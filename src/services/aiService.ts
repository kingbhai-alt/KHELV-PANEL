import { PredictionResult, UserCalculationDetail } from '../logic/jujutsuEngine';
import { BacktestSummary } from '../logic/backtestEngine';
import {
  PatternFeatures,
  SelfLearningState,
} from '../logic/aiSelfLearningEngine';

export interface GeminiPredictionPayload {
  gameMode: string;
  targetPeriod: string;
  currentLevel: number;
  isK3: boolean;
  patternFeatures: PatternFeatures;
  recent80Numbers?: number[];
  recent80Sizes?: PredictionResult[];
  basePrediction: PredictionResult;
  selfLearnedPrediction: PredictionResult;
  selfLearnedPair?: [number, number];
  selfLearnedDigit: number;
  selfLearnedReason: string;
  conservativeMode?: boolean;
  recoveryMode?: boolean;
  trendPattern?: string;
  patternMatrixSummary?: {
    totalCatalogTransitions?: number;
    dominantLength?: number;
    archetypeTag?: string;
    recommendedSize?: string;
    recoveryShiftSize?: string;
    estimatedU2FixRate?: number;
    estimatedU3FixRate?: number;
  };
  dtrSummary?: {
    patternType?: string;
    winProbabilityThreshold?: number;
    trendBias?: string;
    under2RecoveryArmed?: boolean;
    quantumDriftSummary?: string;
  };
  userCalcDetail?: UserCalculationDetail;
  backtestSummary?: Pick<
    BacktestSummary,
    | 'datasetSize'
    | 'bestStrategyName'
    | 'bestLevel1Accuracy'
    | 'bestUnder3FixRate'
    | 'ensembleUnder3FixRate'
    | 'entrySignal'
    | 'entryReason'
    | 'digitProbabilities'
  > & {
    topStrategies: Array<{
      id: string;
      name: string;
      level1Accuracy: number;
      l2RecoveryRate: number;
      l3RecoveryRate: number;
      under3FixRate: number;
      nextVote: PredictionResult;
      nextL2Vote: PredictionResult;
      nextL3Vote: PredictionResult;
    }>;
  };
  selfLearningSummary: {
    totalRoundsLearned: number;
    geminiWins: number;
    geminiTotal: number;
    under2WinRate: number;
    under3WinRate: number;
    bigAccEMA: number;
    smallAccEMA: number;
    recentLessons: SelfLearningState['recentLessons'];
  };
}

export interface GeminiLiveInsight {
  ok: boolean;
  model: string;
  provider?: 'NVIDIA_NIM' | 'GEMINI' | 'XINGCHI_GPT61_SOL' | 'QUANT';
  period: string;
  prediction?: PredictionResult;
  pair?: [number, number];
  singleDigit?: number;
  confidence?: number;
  detectedPattern?: string;
  analysisReason?: string;
  under2Priority?: 'HIGH_SURESHOT' | 'BALANCED' | 'CAUTION_WAIT';
  selfLearningNote?: string;
  memoryRuleLearned?: string;
  error?: string;
  errorCode?: string;
  retryAfterSec?: number;
  latencyMs?: number;
  tokensUsed?: number;
}

export interface ServerAiStatus {
  model: string;
  activeBrainModel?: string;
  activeProvider?: 'NVIDIA_NIM' | 'GEMINI' | 'XINGCHI_GPT61_SOL' | 'QUANT';
  nvidiaConfigured?: boolean;
  nvidiaModel?: string;
  nvidiaCallsAttempted?: number;
  nvidiaCallsSucceeded?: number;
  nvidiaTokensUsed?: number;
  nvidiaLastLatencyMs?: number | null;
  nvidiaLastHttpStatus?: number | null;
  nvidiaLastError?: string | null;
  nvidiaLastCallAt?: number | null;
  nvidiaLastSuccessAt?: number | null;
  nvidiaAccuracy?: number;
  gpt61Configured?: boolean;
  gpt61LegacyKeyPresent?: boolean;
  gpt61CallsAttempted?: number;
  gpt61CallsSucceeded?: number;
  gpt61TokensUsed?: number;
  gpt61LastLatencyMs?: number | null;
  gpt61LastHttpStatus?: number | null;
  gpt61LastError?: string | null;
  gpt61LastCallAt?: number | null;
  gpt61LastSuccessAt?: number | null;
  geminiConfigured: boolean;
  geminiModel?: string;
  geminiCallsAttempted?: number;
  geminiCallsSucceeded?: number;
  geminiLastLatencyMs?: number | null;
  geminiLastError?: string | null;
  geminiLastCallAt?: number | null;
  geminiLastSuccessAt?: number | null;
  totalBootstrapDraws?: number;
  totalTrainedRounds: number;
  totalTradesLearned?: number;
  wins?: number;
  losses?: number;
  jackpots?: number;
  l1Wins: number;
  l2Wins: number;
  l3Wins: number;
  l4Wins?: number;
  l5Wins?: number;
  lossesOverL3: number;
  under2Rate: number;
  under3Rate: number;
  geminiAccuracy: number;
  gpt61Accuracy?: number;
  learnedRules?: string[];
  byRegime?: Record<
    string,
    { wins: number; jackpots: number; losses: number; total: number; winRatePct: number }
  >;
  recentLessons: Array<{
    period: string;
    regime: string;
    level: number;
    aiPred: string;
    actualSize: string;
    outcome: string;
    lesson: string;
  }>;
}

export async function requestGeminiLivePrediction(
  payload: GeminiPredictionPayload
): Promise<GeminiLiveInsight> {
  try {
    const res = await fetch('/api/ai/predict', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return {
        ok: false,
        model: 'gemini-4-hydrogen',
        period: payload.targetPeriod,
        error: 'AI backend route unavailable in static hosting mode.',
        errorCode: 'STATIC_NO_BACKEND',
      };
    }

    const data = await res.json();
    if (!res.ok || data.ok === false || data.fallbackActive) {
      return {
        ok: false,
        model: data.model || 'gemini-4-hydrogen',
        provider: data.provider,
        period: payload.targetPeriod,
        error: data.error || `AI request failed (${res.status})`,
        errorCode: data.code || 'AI_ERROR',
        retryAfterSec: typeof data.retryAfterSec === 'number' ? data.retryAfterSec : undefined,
      };
    }

    const rawModel = String(data.model || 'gemini-4-hydrogen');
    const inferredProvider =
      data.provider ||
      (rawModel.includes('gpt-6.1')
        ? 'XINGCHI_GPT61_SOL'
        : rawModel.includes('gemini')
        ? 'GEMINI'
        : 'NVIDIA_NIM');

    return {
      ok: true,
      model: rawModel,
      provider: inferredProvider,
      period: payload.targetPeriod,
      prediction: data.prediction,
      pair: Array.isArray(data.pair) && data.pair.length === 2 ? [Number(data.pair[0]), Number(data.pair[1])] : undefined,
      singleDigit: data.singleDigit,
      confidence: data.confidence,
      detectedPattern: data.detectedPattern,
      analysisReason: data.analysisReason,
      under2Priority: data.under2Priority,
      selfLearningNote: data.selfLearningNote,
      memoryRuleLearned: data.memoryRuleLearned,
      latencyMs: data.latencyMs,
      tokensUsed: typeof data.tokensUsed === 'number' ? data.tokensUsed : undefined,
    };
  } catch (err: any) {
    return {
      ok: false,
      model: 'gemini-4-hydrogen',
      period: payload.targetPeriod,
      error: err?.message || 'Failed to connect to Commander AI endpoint',
      errorCode: 'NETWORK_ERROR',
    };
  }
}

export async function sendSelfLearningFeedbackToServer(feedback: {
  gameMode: string;
  period: string;
  regime: string;
  level: number;
  basePred: PredictionResult;
  aiPred: PredictionResult;
  predictedPair?: [number, number];
  predictedDigit?: number;
  geminiPred?: PredictionResult;
  modelUsed?: string;
  confidence?: number;
  actualNumber: number;
  actualSize: PredictionResult;
  outcome: 'WIN' | 'JACKPOT' | 'LOSS';
  lesson: string;
  memoryRuleLearned?: string;
}): Promise<ServerAiStatus | null> {
  try {
    const res = await fetch('/api/ai/learn', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(feedback),
    });
    if (!res.ok) return null;
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) return null;
    const json = await res.json();
    return json.status || null;
  } catch {
    return null;
  }
}

export async function fetchServerAiStatus(
  gameMode: string
): Promise<ServerAiStatus | null> {
  try {
    const res = await fetch(`/api/ai/status?mode=${encodeURIComponent(gameMode)}`);
    if (!res.ok) return null;
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function triggerDeepAiTraining(
  gameMode: string,
  draws?: Array<{ period?: string; issueNumber?: string; number: number | string }>
): Promise<ServerAiStatus | null> {
  try {
    const compactDraws = Array.isArray(draws)
      ? draws.slice(0, 600).map((d) => ({
          issueNumber: d.issueNumber || d.period || '',
          number: d.number,
        }))
      : undefined;
    const res = await fetch('/api/ai/train', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gameMode, draws: compactDraws }),
    });
    if (!res.ok) return null;
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) return null;
    const json = await res.json();
    return json.status || null;
  } catch {
    return null;
  }
}
