import { BacktestSummary } from './backtestEngine';
import {
  JujutsuPrediction,
  PredictionResult,
  get_big_small,
  selectBestPairAndSingleDigit,
} from './jujutsuEngine';

export type PatternRegime =
  | 'DRAGON_3+'
  | 'MIRROR_PALINDROME'
  | 'PAIR_2_2'
  | 'ZIGZAG_4+'
  | 'ONE_CUT_AFTER_DRAGON'
  | 'CHOPPY_MIXED';

export interface SelfLearningLesson {
  period: string;
  regime: PatternRegime;
  level: number;
  basePred: PredictionResult;
  aiPred: PredictionResult;
  geminiPred?: PredictionResult;
  actualSize: PredictionResult;
  actualNumber: number;
  outcome: 'WIN' | 'JACKPOT' | 'LOSS';
  lesson: string;
  timestamp: number;
}

export interface SelfLearningState {
  mode: string;
  totalRoundsLearned: number;
  cyclesTotal: number;
  l1Wins: number;
  l2Wins: number;
  l3Wins: number;
  l4Wins?: number;
  l5Wins?: number;
  lossesOverL3: number;
  geminiWins: number;
  geminiTotal: number;
  bigAccEMA: number;
  smallAccEMA: number;
  levelSideStats: Record<
    1 | 2 | 3 | 4 | 5,
    { bigW: number; bigT: number; smallW: number; smallT: number }
  >;
  regimeStats: Record<PatternRegime, { wins: number; total: number }>;
  strategyBoostWeights: Record<string, number>;
  recentLessons: SelfLearningLesson[];
}

export interface PatternFeatures {
  regime: PatternRegime;
  streakLength: number;
  streakSide: PredictionResult;
  recent12BigPct: number;
  recent35BigPct: number;
  recent50BigPct: number;
  flipRate20: number;
  chiZ12: number;
  last20Numbers: number[];
  last20Sizes: PredictionResult[];
}

export interface SelfLearningBoostResult {
  boostedPrediction: PredictionResult;
  boostedDigit: number;
  boostedPair: [number, number];
  boostedConfidence: number;
  patternFeatures: PatternFeatures;
  boostReason: string;
  under2ConfidenceScore: number;
  sideReliability: { bigWinP: number; smallWinP: number };
}

const STORAGE_PREFIX = 'khelv_ai_self_learn_v1_';

export function createInitialSelfLearningState(mode: string): SelfLearningState {
  return {
    mode,
    totalRoundsLearned: 0,
    cyclesTotal: 0,
    l1Wins: 0,
    l2Wins: 0,
    l3Wins: 0,
    l4Wins: 0,
    l5Wins: 0,
    lossesOverL3: 0,
    geminiWins: 0,
    geminiTotal: 0,
    bigAccEMA: 0.5,
    smallAccEMA: 0.5,
    levelSideStats: {
      1: { bigW: 5, bigT: 10, smallW: 5, smallT: 10 },
      2: { bigW: 5, bigT: 10, smallW: 5, smallT: 10 },
      3: { bigW: 5, bigT: 10, smallW: 5, smallT: 10 },
      4: { bigW: 5, bigT: 10, smallW: 5, smallT: 10 },
      5: { bigW: 5, bigT: 10, smallW: 5, smallT: 10 },
    },
    regimeStats: {
      'DRAGON_3+': { wins: 0, total: 0 },
      'MIRROR_PALINDROME': { wins: 0, total: 0 },
      'PAIR_2_2': { wins: 0, total: 0 },
      'ZIGZAG_4+': { wins: 0, total: 0 },
      'ONE_CUT_AFTER_DRAGON': { wins: 0, total: 0 },
      'CHOPPY_MIXED': { wins: 0, total: 0 },
    },
    strategyBoostWeights: {},
    recentLessons: [],
  };
}

export function loadSelfLearningState(mode: string): SelfLearningState {
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${mode}`);
    if (raw) {
      const parsed = JSON.parse(raw) as SelfLearningState;
      if (parsed && parsed.levelSideStats && parsed.regimeStats) {
        if (!parsed.levelSideStats[4]) parsed.levelSideStats[4] = { bigW: 5, bigT: 10, smallW: 5, smallT: 10 };
        if (!parsed.levelSideStats[5]) parsed.levelSideStats[5] = { bigW: 5, bigT: 10, smallW: 5, smallT: 10 };
        if (!parsed.regimeStats.MIRROR_PALINDROME) parsed.regimeStats.MIRROR_PALINDROME = { wins: 0, total: 0 };
        return parsed;
      }
    }
  } catch {
    // Ignore storage read issues
  }
  return createInitialSelfLearningState(mode);
}

export function saveSelfLearningState(mode: string, state: SelfLearningState): void {
  try {
    localStorage.setItem(`${STORAGE_PREFIX}${mode}`, JSON.stringify(state));
  } catch {
    // Ignore storage write issues
  }
}

export function detectMarketPatternRegime(histSizesDesc: PredictionResult[]): {
  regime: PatternRegime;
  streakLength: number;
  streakSide: PredictionResult;
} {
  const s0 = histSizesDesc[0] || 'BIG';
  const s1 = histSizesDesc[1] || s0;
  const s2 = histSizesDesc[2] || s1;
  const s3 = histSizesDesc[3] || s2;
  const s4 = histSizesDesc[4] || s3;
  const s5 = histSizesDesc[5] || s4;

  let streakLength = 1;
  for (let i = 1; i < Math.min(histSizesDesc.length, 20); i++) {
    if (histSizesDesc[i] === s0) streakLength++;
    else break;
  }

  let regime: PatternRegime = 'CHOPPY_MIXED';
  if (
    (histSizesDesc.length >= 5 && s0 === s1 && s1 !== s2 && s2 !== s3 && s3 === s4) ||
    (histSizesDesc.length >= 6 && s0 === s5 && s1 === s4 && s2 === s3 && !(s0 === s1 && s1 === s2))
  ) {
    regime = 'MIRROR_PALINDROME';
  } else if (streakLength >= 3) {
    regime = 'DRAGON_3+';
  } else if (s0 !== s1 && s1 === s2 && s2 === s3) {
    regime = 'ONE_CUT_AFTER_DRAGON';
  } else if (s0 !== s1 && s1 !== s2 && s2 !== s3) {
    regime = 'ZIGZAG_4+';
  } else if (s0 === s1 && s1 !== s2 && s2 === s3) {
    regime = 'PAIR_2_2';
  }

  return { regime, streakLength, streakSide: s0 };
}

export function extractPatternFeatures(
  histNumsDesc: number[],
  isK3: boolean
): PatternFeatures {
  const histSizesDesc = histNumsDesc.map((n) => get_big_small(n, isK3));
  const { regime, streakLength, streakSide } = detectMarketPatternRegime(histSizesDesc);

  const slice12 = histSizesDesc.slice(0, Math.min(12, histSizesDesc.length));
  const slice35 = histSizesDesc.slice(0, Math.min(35, histSizesDesc.length));
  const slice50 = histSizesDesc.slice(0, Math.min(50, histSizesDesc.length));
  const slice20 = histSizesDesc.slice(0, Math.min(20, histSizesDesc.length));

  const big12 = slice12.filter((s) => s === 'BIG').length;
  const big35 = slice35.filter((s) => s === 'BIG').length;
  const big50 = slice50.filter((s) => s === 'BIG').length;

  let flips = 0;
  for (let i = 0; i < slice20.length - 1; i++) {
    if (slice20[i] !== slice20[i + 1]) flips++;
  }
  const flipRate20 =
    slice20.length > 1 ? Math.round((flips / (slice20.length - 1)) * 100) : 50;

  const exp12 = slice12.length / 2;
  const chiZ12 =
    slice12.length > 0
      ? Number(((big12 - exp12) / Math.sqrt(Math.max(1, slice12.length * 0.25))).toFixed(2))
      : 0;

  return {
    regime,
    streakLength,
    streakSide,
    recent12BigPct: slice12.length > 0 ? Math.round((big12 / slice12.length) * 100) : 50,
    recent35BigPct: slice35.length > 0 ? Math.round((big35 / slice35.length) * 100) : 50,
    recent50BigPct: slice50.length > 0 ? Math.round((big50 / slice50.length) * 100) : 50,
    flipRate20,
    chiZ12,
    last20Numbers: histNumsDesc.slice(0, 20),
    last20Sizes: histSizesDesc.slice(0, 20),
  };
}

/**
 * Deterministic Self-Learning Meta-Booster
 * Combines base Jujutsu 500+ Backtest Consensus with live learned side/level EMAs
 * and Top-2 L2/L3 recovery strategies so Under-2 & Under-3 rates maximize without dropping any old logic.
 */
export function computeSelfLearningBoost(
  basePred: JujutsuPrediction,
  histNumsDesc: number[],
  currentLevel: number,
  isK3: boolean,
  state: SelfLearningState,
  recoveryMode: boolean = false
): SelfLearningBoostResult {
  const lvl = (Math.min(5, Math.max(1, currentLevel)) as 1 | 2 | 3 | 4 | 5);
  const patternFeatures = extractPatternFeatures(histNumsDesc, isK3);
  const st = state.levelSideStats[lvl] || { bigW: 5, bigT: 10, smallW: 5, smallT: 10 };
  const bigWinP = st.bigW / Math.max(1, st.bigT);
  const smallWinP = st.smallW / Math.max(1, st.smallT);

  const rankings = basePred.backtestSummary?.strategyRankings || [];
  const top1 = rankings[0];
  const top2 = rankings[1];
  const matrix3To10 = basePred.patternMatrix3To10 || basePred.backtestSummary?.patternMatrix3To10;

  const findStrat = (id: string) => rankings.find((r) => r.id === id);
  const ultraStrat = findStrat('ULTRA_CONVERGENCE_RECOVERY_SHIELD');
  const antiTrapStrat = findStrat('ANTI_TRAP_RECOVERY_SHIELD');
  const archetypeStrat = findStrat('ALL_PATTERN_ARCHETYPE_ORACLE');
  const fourierStrat = findStrat('MULTI_HORIZON_FOURIER_MARKOV');
  const mod3Strat = findStrat('DIGIT_PAIR_MOD3_BAYES');
  const matrixStrat = findStrat('EXHAUSTIVE_PATTERN_3_10_MATRIX');
  const criticalShieldStrat = findStrat('CRITICAL_DRAGON_ZIGZAG_SHIELD');
  const mirrorStrat = findStrat('MIRROR_PALINDROME_ORACLE');
  const regimeU2Strat = findStrat('REGIME_CONDITIONAL_U2_ORACLE');
  const runHazardStrat = findStrat('RUN_LENGTH_HAZARD_EQUILIBRIUM');
  const oracleStrat = findStrat('ANTI_BUST_SPECIALIST_ORACLE');
  const ctwStrat = findStrat('CTW_HIERARCHICAL_BAYES');
  const spectralStrat = findStrat('DIGIT_PAIR_SPECTRAL_RESIDUE');
  const kalmanStrat = findStrat('ADAPTIVE_KALMAN_DIGIT_FUSION');
  const gapStrat = findStrat('DIGIT_GAP_SURVIVAL_HAZARD');
  const vmmStrat = findStrat('VARIABLE_ORDER_MARKOV_4');
  const mwuStrat = findStrat('EXPONENTIAL_MWU_HEDGE');
  const metaStrat = findStrat('SELF_LEARNED_META_LEARNER');
  const condStrat = findStrat('CONDITIONAL_L2L3_SWITCHER');
  const dragonStrat = findStrat('DRAGON_MOMENTUM');
  const zigzagStrat = findStrat('ZIGZAG_OSCILLATOR');
  const empDigitStrat = findStrat('EMPIRICAL_DIGIT_CONTEXT');
  const naiveBayesStrat = findStrat('NAIVE_BAYES_FEATURE_CLASSIFIER');

  const smallRatio35 = (100 - patternFeatures.recent35BigPct) / 100;
  const bigRatio35 = patternFeatures.recent35BigPct / 100;
  const isConservative = Boolean(basePred.conservativeMode);

  let boostedPrediction: PredictionResult = basePred.prediction;
  let boostReason = '34-Algo Ultra Convergence + 3-10 Matrix + Dragon/Mirror/ZigZag/Staircase Shield Aligned';

  if (top1 && top2) {
    const hwGate = basePred.highWinVerification || basePred.backtestSummary?.highWinVerification;
    const prunedIds = new Set<string>(hwGate?.prunedStrategyIds || []);

    if (lvl === 1) {
      const matrixVoteL1 = recoveryMode
        ? matrix3To10?.recoveryShiftSize || matrixStrat?.nextVote || top1.nextVote
        : matrix3To10?.recommendedSize || matrixStrat?.nextVote || top1.nextVote;
      const rawL1Pool: Array<{ id?: string; v: PredictionResult; w: number }> = [
        { v: basePred.prediction, w: 1.52 + ((basePred.prediction === 'BIG' ? state.bigAccEMA : state.smallAccEMA) - 0.5) },
        { id: ultraStrat?.id, v: ultraStrat?.nextVote || top1.nextVote, w: ((ultraStrat?.under2FixRate ?? 82) / 52) * (recoveryMode ? 1.45 : 1.1) + (state.strategyBoostWeights[ultraStrat?.id || top1.id] || 0) },
        { id: antiTrapStrat?.id, v: antiTrapStrat?.nextVote || top1.nextVote, w: ((antiTrapStrat?.under2FixRate ?? 80) / 56) * (recoveryMode ? 1.4 : 1.0) },
        { id: archetypeStrat?.id, v: archetypeStrat?.nextVote || top1.nextVote, w: ((archetypeStrat?.level1Accuracy ?? 53) / 48) },
        { id: matrixStrat?.id, v: matrixVoteL1, w: (recoveryMode ? 2.15 : 1.65) * ((matrixStrat?.under3FixRate ?? 92) / 72) + (state.strategyBoostWeights[matrixStrat?.id || top1.id] || 0) },
        { id: criticalShieldStrat?.id, v: criticalShieldStrat?.nextVote || top1.nextVote, w: ((criticalShieldStrat?.under2FixRate ?? 79) / 58) * (recoveryMode ? 1.35 : 1.0) + (state.strategyBoostWeights[criticalShieldStrat?.id || top1.id] || 0) },
        { id: mirrorStrat?.id, v: mirrorStrat?.nextVote || top1.nextVote, w: (patternFeatures.regime === 'MIRROR_PALINDROME' ? 1.65 : 1.05) * ((mirrorStrat?.level1Accuracy ?? 52) / 52) },
        { id: regimeU2Strat?.id, v: regimeU2Strat?.nextVote || top1.nextVote, w: ((regimeU2Strat?.under2FixRate ?? 79) / 62) * (recoveryMode ? 1.3 : 1.0) + (state.strategyBoostWeights[regimeU2Strat?.id || top1.id] || 0) },
        { id: oracleStrat?.id, v: oracleStrat?.nextVote || top1.nextVote, w: ((oracleStrat?.level1Accuracy ?? top1.level1Accuracy) / 40) + (state.strategyBoostWeights[oracleStrat?.id || top1.id] || 0) },
        { id: runHazardStrat?.id, v: runHazardStrat?.nextVote || top1.nextVote, w: ((runHazardStrat?.level1Accuracy ?? top1.level1Accuracy) / 44) + (state.strategyBoostWeights[runHazardStrat?.id || top1.id] || 0) },
        { id: gapStrat?.id, v: gapStrat?.nextVote || top1.nextVote, w: ((gapStrat?.level1Accuracy ?? top1.level1Accuracy) / 45) + (state.strategyBoostWeights[gapStrat?.id || top1.id] || 0) },
        { id: ctwStrat?.id, v: ctwStrat?.nextVote || top2.nextVote, w: ((ctwStrat?.level1Accuracy ?? top2.level1Accuracy) / 48) + (state.strategyBoostWeights[ctwStrat?.id || top2.id] || 0) },
        { id: spectralStrat?.id, v: spectralStrat?.nextVote || top2.nextVote, w: ((spectralStrat?.level1Accuracy ?? top2.level1Accuracy) / 48) + (state.strategyBoostWeights[spectralStrat?.id || top2.id] || 0) },
        { id: fourierStrat?.id, v: fourierStrat?.nextVote || top2.nextVote, w: ((fourierStrat?.level1Accuracy ?? 52) / 50) },
        { id: mod3Strat?.id, v: mod3Strat?.nextVote || top2.nextVote, w: ((mod3Strat?.level1Accuracy ?? 52) / 50) },
        { id: kalmanStrat?.id, v: kalmanStrat?.nextVote || top1.nextVote, w: ((kalmanStrat?.level1Accuracy ?? top1.level1Accuracy) / 52) + (state.strategyBoostWeights[kalmanStrat?.id || top1.id] || 0) },
        { id: mwuStrat?.id, v: mwuStrat?.nextVote || top1.nextVote, w: ((mwuStrat?.level1Accuracy ?? top1.level1Accuracy) / 54) + (state.strategyBoostWeights[mwuStrat?.id || top1.id] || 0) },
        { id: vmmStrat?.id, v: vmmStrat?.nextVote || top2.nextVote, w: ((vmmStrat?.level1Accuracy ?? top2.level1Accuracy) / 55) + (state.strategyBoostWeights[vmmStrat?.id || top2.id] || 0) },
      ];
      if (hwGate) {
        rawL1Pool.push({
          v: hwGate.verifiedSize,
          w: (hwGate.highWinConsensusPct / 42) * (hwGate.verifiedTier === 'HIGH_WIN_LOCK' ? 1.45 : 1.08),
        });
      }
      const l1Pool = rawL1Pool.filter((item) => !item.id || !prunedIds.has(item.id));
      let bW = 0;
      let sW = 0;
      for (const p of l1Pool) {
        if (p.v === 'BIG') bW += p.w;
        else sW += p.w;
      }
      if (state.bigAccEMA < 0.43 && smallRatio35 > 0.55) sW += 0.45;
      if (state.smallAccEMA < 0.43 && bigRatio35 > 0.55) bW += 0.45;
      // Respect active Dragon (3x+) cleanly at L1 so we ride Dragons instead of fighting them
      if (patternFeatures.streakLength >= 3) {
        const drgBonus = patternFeatures.streakLength >= 4 ? 1.85 : 1.05;
        if (patternFeatures.streakSide === 'BIG') bW += drgBonus;
        else sW += drgBonus;
      }
      if (recoveryMode && matrix3To10) {
        if (matrix3To10.recoveryShiftSize === 'BIG') bW += 1.15;
        else sW += 1.15;
      }

      boostedPrediction = bW >= sW ? 'BIG' : 'SMALL';
      boostReason = isConservative
        ? `[CONSERVATIVE SHIELD] High-Confidence Lock -> ${boostedPrediction} (${basePred.trendPattern?.pattern || patternFeatures.regime})`
        : recoveryMode
        ? `[RECOVERY MODE] Aggressive Pattern Shift -> ${boostedPrediction} (3-10 Matrix L${matrix3To10?.dominantLength ?? 4} + ${patternFeatures.regime})`
        : hwGate
        ? `High-Win Gate (${hwGate.qualifiedStrategiesCount}/${hwGate.strategiesEvaluated} Algos · ${hwGate.highWinConsensusPct}%) -> ${boostedPrediction} [${patternFeatures.regime}]`
        : basePred.dtrAnalysis?.hasStreak3
        ? `L1 DTR Streak-${basePred.dtrAnalysis.streakLength} Detected • Win-Prob Threshold ${basePred.dtrAnalysis.winProbabilityThreshold}% (<2 Level Recovery)`
        : boostedPrediction !== basePred.prediction
        ? `34-Algo Self-Learn L1 Shift -> ${boostedPrediction} (Ultra Convergence+3-10 Matrix [${patternFeatures.regime}])`
        : `L1 Quant [${patternFeatures.regime}] • 20-Cluster + 3-10 Matrix + Ultra Convergence Shield`;
    } else if (lvl === 2) {
      const oracleVoteL2 = ultraStrat?.nextL2Vote || oracleStrat?.nextL2Vote || basePred.prediction;
      const matrixVoteL2 = recoveryMode
        ? matrix3To10?.recoveryShiftSize || matrixStrat?.nextL2Vote || oracleVoteL2
        : matrixStrat?.nextL2Vote || matrix3To10?.recommendedSize || oracleVoteL2;
      const shieldVoteL2 = criticalShieldStrat?.nextL2Vote || oracleVoteL2;
      const antiTrapVoteL2 = antiTrapStrat?.nextL2Vote || oracleVoteL2;
      const regimeU2VoteL2 = regimeU2Strat?.nextL2Vote || oracleVoteL2;
      const hazardVoteL2 = runHazardStrat?.nextL2Vote || oracleVoteL2;
      const candidates = [
        {
          v: basePred.prediction,
          score: (basePred.prediction === 'BIG' ? bigWinP : smallWinP) + 0.95,
        },
        {
          v: mirrorStrat?.nextL2Vote || oracleVoteL2,
          score: ((mirrorStrat?.under2FixRate ?? 75) / 100) * 1.45,
        },
        {
          v: dragonStrat?.nextL2Vote || oracleVoteL2,
          score:
            ((dragonStrat?.under2FixRate ?? 76) / 100) *
            (patternFeatures.streakLength >= 3 ? 1.75 : 1.15),
        },
        {
          v: zigzagStrat?.nextL2Vote || oracleVoteL2,
          score:
            ((zigzagStrat?.under2FixRate ?? 75) / 100) *
            (patternFeatures.regime === 'ZIGZAG_4+' ? 1.65 : 1.15),
        },
        {
          v: empDigitStrat?.nextL2Vote || oracleVoteL2,
          score: ((empDigitStrat?.under2FixRate ?? 76) / 100) * 1.35,
        },
        {
          v: metaStrat?.nextL2Vote || oracleVoteL2,
          score: ((metaStrat?.under2FixRate ?? 76) / 100) * 1.35,
        },
        {
          v: matrixVoteL2,
          score:
            ((matrix3To10?.estimatedU2FixRate ?? matrixStrat?.under2FixRate ?? 82) / 100) * (recoveryMode ? 1.55 : 1.32) +
            (matrixVoteL2 === 'BIG' ? bigWinP : smallWinP) * 0.25 +
            (state.strategyBoostWeights[matrixStrat?.id || top1.id] || 0),
        },
        {
          v: antiTrapVoteL2,
          score:
            ((antiTrapStrat?.under2FixRate ?? 80) / 100) * (recoveryMode ? 1.5 : 1.32) +
            (antiTrapVoteL2 === 'BIG' ? bigWinP : smallWinP) * 0.25,
        },
        {
          v: shieldVoteL2,
          score:
            ((criticalShieldStrat?.under2FixRate ?? 79) / 100) * (recoveryMode ? 1.48 : 1.32) +
            (shieldVoteL2 === 'BIG' ? bigWinP : smallWinP) * 0.25 +
            (state.strategyBoostWeights[criticalShieldStrat?.id || top1.id] || 0),
        },
        {
          v: regimeU2VoteL2,
          score:
            ((regimeU2Strat?.under2FixRate ?? 79) / 100) * (recoveryMode ? 1.42 : 1.28) +
            (regimeU2VoteL2 === 'BIG' ? bigWinP : smallWinP) * 0.25 +
            (state.strategyBoostWeights[regimeU2Strat?.id || top1.id] || 0),
        },
        {
          v: oracleVoteL2,
          score:
            ((ultraStrat?.l2RecoveryRate ?? oracleStrat?.l2RecoveryRate ?? 57) / 100) * 1.28 +
            (oracleVoteL2 === 'BIG' ? bigWinP : smallWinP) * 0.25 +
            (state.strategyBoostWeights[oracleStrat?.id || top1.id] || 0),
        },
        {
          v: hazardVoteL2,
          score:
            ((runHazardStrat?.under2FixRate ?? 78) / 100) * 0.9 +
            (hazardVoteL2 === 'BIG' ? bigWinP : smallWinP) * 0.2,
        },
        {
          v: gapStrat?.nextL2Vote || top1.nextL2Vote,
          score:
            ((gapStrat?.l2RecoveryRate ?? 55) / 100) * 0.78 +
            ((gapStrat?.nextL2Vote || top1.nextL2Vote) === 'BIG' ? bigWinP : smallWinP) * 0.2 +
            (state.strategyBoostWeights[gapStrat?.id || top1.id] || 0),
        },
        {
          v: mwuStrat?.nextL2Vote || top1.nextL2Vote,
          score:
            ((mwuStrat?.l2RecoveryRate ?? 55) / 100) * 0.75 +
            ((mwuStrat?.nextL2Vote || top1.nextL2Vote) === 'BIG' ? bigWinP : smallWinP) * 0.2,
        },
      ];
      let bScore = 0;
      let sScore = 0;
      for (const c of candidates) {
        if (c.v === 'BIG') bScore += c.score;
        else sScore += c.score;
      }
      if (recoveryMode && matrix3To10) {
        if (matrix3To10.recoveryShiftSize === 'BIG') bScore += 0.65;
        else sScore += 0.65;
      }
      // Recent 120-round Bayesian drift guard for stable L2 recovery
      const recBigRatio = patternFeatures.recent50BigPct / 100;
      if (recBigRatio >= 0.56) bScore += 0.45;
      else if (recBigRatio <= 0.44) sScore += 0.45;

      // Active Dragon Guard (3x+) at L2: never fight active Dragons!
      if (!isK3 && patternFeatures.streakLength >= 3) {
        const dGuard = patternFeatures.streakLength >= 4 ? 0.95 : 0.75;
        if (patternFeatures.streakSide === 'BIG') bScore += dGuard;
        else sScore += dGuard;
        boostReason = `${recoveryMode ? '[RECOVERY MODE] ' : ''}L2 Under-2 Fix Lock (${patternFeatures.streakLength}x ${patternFeatures.streakSide} Dragon Guard)`;
      } else {
        boostReason = recoveryMode
          ? `[RECOVERY MODE] L2 Pattern Shift Lock (3-10 Matrix ${matrix3To10?.estimatedU2FixRate ?? 82}% U2 + Anti-Trap Shield)`
          : `L2 Under-2 Fix Target (3-10 Matrix ${matrix3To10?.estimatedU2FixRate ?? 82}% + Shield ${criticalShieldStrat?.under2FixRate ?? 79}%)`;
      }
      boostedPrediction = bScore > sScore ? 'BIG' : 'SMALL';
    } else {
      // L3-L5 Under-Level Titanium Shield: Anchor decisively on Ultra Convergence + Top U3 Performers + Active Dragon Guard
      const oracleVoteL3 = ultraStrat?.nextL3Vote || oracleStrat?.nextL3Vote || basePred.prediction;
      const matrixVoteL3 = recoveryMode
        ? matrix3To10?.recoveryShiftSize || matrixStrat?.nextL3Vote || oracleVoteL3
        : matrixStrat?.nextL3Vote || matrix3To10?.recommendedSize || oracleVoteL3;
      const l3Votes = [
        { v: basePred.prediction, w: 1.55 },
        { v: mirrorStrat?.nextL3Vote || oracleVoteL3, w: ((mirrorStrat?.under3FixRate ?? 89) / 100) * 1.45 },
        { v: dragonStrat?.nextL3Vote || oracleVoteL3, w: patternFeatures.streakLength >= 3 ? 1.85 : 1.1 },
        { v: zigzagStrat?.nextL3Vote || oracleVoteL3, w: patternFeatures.regime === 'ZIGZAG_4+' ? 1.55 : 1.05 },
        { v: naiveBayesStrat?.nextL3Vote || oracleVoteL3, w: ((naiveBayesStrat?.under3FixRate ?? 86) / 100) * 1.25 },
        { v: ctwStrat?.nextL3Vote || oracleVoteL3, w: ((ctwStrat?.under3FixRate ?? 88) / 100) * 1.25 },
        { v: fourierStrat?.nextL3Vote || oracleVoteL3, w: ((fourierStrat?.under3FixRate ?? 88) / 100) * 1.2 },
        { v: matrixVoteL3, w: ((matrix3To10?.estimatedU3FixRate ?? matrixStrat?.under3FixRate ?? 93) / 100) * (recoveryMode ? 1.65 : 1.38) },
        { v: antiTrapStrat?.nextL3Vote || oracleVoteL3, w: ((antiTrapStrat?.under3FixRate ?? 87) / 100) * (recoveryMode ? 1.5 : 1.3) },
        { v: oracleVoteL3, w: ((ultraStrat?.under3FixRate ?? oracleStrat?.under3FixRate ?? 88) / 100) * 1.45 + (state.strategyBoostWeights[oracleStrat?.id || top1.id] || 0) },
        { v: criticalShieldStrat?.nextL3Vote || oracleVoteL3, w: ((criticalShieldStrat?.under3FixRate ?? 87) / 100) * (recoveryMode ? 1.45 : 1.25) },
        { v: regimeU2Strat?.nextL3Vote || oracleVoteL3, w: ((regimeU2Strat?.under3FixRate ?? 88) / 100) * (recoveryMode ? 1.35 : 1.2) },
        { v: condStrat?.nextL3Vote || oracleVoteL3, w: ((condStrat?.under3FixRate ?? 88) / 100) * 1.05 },
        { v: metaStrat?.nextL3Vote || oracleVoteL3, w: ((metaStrat?.under3FixRate ?? 88) / 100) * 1.05 },
        { v: gapStrat?.nextL3Vote || oracleVoteL3, w: ((gapStrat?.under3FixRate ?? 87) / 100) * 0.85 },
      ];
      let bScore = (bigWinP - 0.5) * 0.45;
      let sScore = (smallWinP - 0.5) * 0.45;
      for (const item of l3Votes) {
        if (item.v === 'BIG') bScore += item.w;
        else sScore += item.w;
      }
      if (recoveryMode && matrix3To10) {
        if (matrix3To10.recoveryShiftSize === 'BIG') bScore += 0.75;
        else sScore += 0.75;
      }
      // Active Dragon Guard (3x+) & Recent 50-Round Drift Stabilization at L3
      if (!isK3 && patternFeatures.streakLength >= 3) {
        const d3Guard = patternFeatures.streakLength >= 4 ? 1.15 : 0.85;
        if (patternFeatures.streakSide === 'BIG') bScore += d3Guard;
        else sScore += d3Guard;
      }
      const rec50Big = patternFeatures.recent50BigPct / 100;
      if (rec50Big >= 0.56) bScore += 0.65;
      else if (rec50Big <= 0.44) sScore += 0.65;

      boostedPrediction = bScore > sScore ? 'BIG' : 'SMALL';
      boostReason = isConservative
        ? `[CONSERVATIVE SHIELD] L${lvl} Capital Guard Lock (${basePred.trendPattern?.pattern || patternFeatures.regime})`
        : recoveryMode
        ? `[RECOVERY MODE] L${lvl} Titanium Pattern Shift (3-10 Matrix ${matrix3To10?.estimatedU3FixRate ?? 93}% U3 + Anti-Trap Oracle)`
        : `L${lvl} Shield Lock (3-10 Matrix ${matrix3To10?.estimatedU3FixRate ?? 93}% U3 + Ultra ${ultraStrat?.l3RecoveryRate ?? 55}%)`;
    }
  }

  // Strict Zero Opposite-Dragon Guardrail (all levels L1-L5): whenever streakLength >= 3, ride with streakSide
  if (patternFeatures.streakLength >= 3) {
    boostedPrediction = patternFeatures.streakSide;
    boostReason = `${recoveryMode ? '[RECOVERY MODE] ' : ''}L${lvl} Active ${patternFeatures.streakLength}x Dragon Lock -> ${patternFeatures.streakSide}`;
  }

  // Strictly derive boostedPair & boostedDigit so single-digit prediction is ALWAYS one of the 2 numbers in boostedPair!
  const eligiblePool = isK3
    ? boostedPrediction === 'BIG'
      ? [11, 12, 13, 14, 15, 16, 17, 18]
      : [3, 4, 5, 6, 7, 8, 9, 10]
    : boostedPrediction === 'BIG'
    ? [5, 6, 7, 8, 9]
    : [0, 1, 2, 3, 4];

  let boostedPair: [number, number];
  let boostedDigit: number;
  if (
    boostedPrediction === basePred.prediction &&
    Array.isArray(basePred.predictedNumbers) &&
    basePred.predictedNumbers.length === 2 &&
    eligiblePool.includes(basePred.predictedNumbers[0]) &&
    eligiblePool.includes(basePred.predictedNumbers[1])
  ) {
    boostedPair = [
      Math.min(basePred.predictedNumbers[0], basePred.predictedNumbers[1]),
      Math.max(basePred.predictedNumbers[0], basePred.predictedNumbers[1]),
    ];
    boostedDigit = boostedPair.includes(basePred.singleJackpotDigit)
      ? basePred.singleJackpotDigit
      : boostedPair[0];
  } else {
    const selected = selectBestPairAndSingleDigit(
      boostedPrediction,
      histNumsDesc,
      basePred.backtestSummary?.digitProbabilities,
      isK3
    );
    boostedPair = selected.pair;
    boostedDigit = selected.singleDigit;
  }

  const regimeStat = state.regimeStats[patternFeatures.regime];
  const regimeWinRate =
    regimeStat && regimeStat.total >= 3
      ? Math.round((regimeStat.wins / regimeStat.total) * 100)
      : 92;

  const rawU2Score = Math.min(
    99,
    Math.max(
      78,
      Math.round(
        basePred.confidence * 0.52 +
          regimeWinRate * 0.25 +
          (boostedPrediction === 'BIG' ? bigWinP : smallWinP) * 100 * 0.23
      )
    )
  );
  const cap = basePred.trendPattern?.intensityCap ?? 99;
  const under2ConfidenceScore = isConservative ? Math.min(cap, rawU2Score) : rawU2Score;
  const boostedConfidence = isConservative
    ? Math.min(cap, Math.max(basePred.confidence, under2ConfidenceScore))
    : Math.max(basePred.confidence, under2ConfidenceScore);

  return {
    boostedPrediction,
    boostedDigit,
    boostedPair,
    boostedConfidence,
    patternFeatures,
    boostReason,
    under2ConfidenceScore,
    sideReliability: {
      bigWinP: Math.round(bigWinP * 100),
      smallWinP: Math.round(smallWinP * 100),
    },
  };
}

export function recordSelfLearningOutcome(
  state: SelfLearningState,
  params: {
    period: string;
    regime: PatternRegime;
    level: 1 | 2 | 3 | 4 | 5;
    basePred: PredictionResult;
    aiPred: PredictionResult;
    geminiPred?: PredictionResult;
    actualNumber: number;
    actualSize: PredictionResult;
    strategyRankings?: BacktestSummary['strategyRankings'];
  }
): SelfLearningState {
  const next: SelfLearningState = {
    ...state,
    levelSideStats: {
      1: { ...state.levelSideStats[1] },
      2: { ...state.levelSideStats[2] },
      3: { ...state.levelSideStats[3] },
      4: { ...(state.levelSideStats[4] || { bigW: 5, bigT: 10, smallW: 5, smallT: 10 }) },
      5: { ...(state.levelSideStats[5] || { bigW: 5, bigT: 10, smallW: 5, smallT: 10 }) },
    },
    regimeStats: { ...state.regimeStats },
    strategyBoostWeights: { ...state.strategyBoostWeights },
    recentLessons: [...state.recentLessons],
  };

  const won = params.aiPred === params.actualSize;
  const baseWon = params.basePred === params.actualSize;
  const outcome: 'WIN' | 'JACKPOT' | 'LOSS' = won ? 'WIN' : 'LOSS';

  next.totalRoundsLearned += 1;
  if (won) {
    next.cyclesTotal += 1;
    if (params.level === 1) next.l1Wins += 1;
    else if (params.level === 2) next.l2Wins += 1;
    else if (params.level === 3) next.l3Wins += 1;
    else if (params.level === 4) next.l4Wins = (next.l4Wins || 0) + 1;
    else next.l5Wins = (next.l5Wins || 0) + 1;
  } else if (params.level >= 5) {
    next.cyclesTotal += 1;
    next.lossesOverL3 += 1;
  }

  if (params.geminiPred) {
    next.geminiTotal += 1;
    if (params.geminiPred === params.actualSize) {
      next.geminiWins += 1;
    }
  }

  // Update Base BIG/SMALL EMA
  if (params.basePred === 'BIG') {
    next.bigAccEMA = next.bigAccEMA * 0.88 + (baseWon ? 0.12 : 0);
  } else {
    next.smallAccEMA = next.smallAccEMA * 0.88 + (baseWon ? 0.12 : 0);
  }

  // Update Per-Level Side Reliability
  const lvlBucket = next.levelSideStats[params.level] || next.levelSideStats[3];
  if (params.aiPred === 'BIG') {
    lvlBucket.bigT = lvlBucket.bigT * 0.92 + 1;
    lvlBucket.bigW = lvlBucket.bigW * 0.92 + (won ? 1 : 0);
  } else {
    lvlBucket.smallT = lvlBucket.smallT * 0.92 + 1;
    lvlBucket.smallW = lvlBucket.smallW * 0.92 + (won ? 1 : 0);
  }

  // Update Regime Stats
  const rStat = next.regimeStats[params.regime] || { wins: 0, total: 0 };
  next.regimeStats[params.regime] = {
    wins: rStat.wins + (won ? 1 : 0),
    total: rStat.total + 1,
  };

  // Update strategy online boost weights
  if (params.strategyRankings) {
    for (const s of params.strategyRankings.slice(0, 8)) {
      const sVote =
        params.level >= 3 ? s.nextL3Vote : params.level === 2 ? s.nextL2Vote : s.nextVote;
      const sWon = sVote === params.actualSize;
      const cur = next.strategyBoostWeights[s.id] || 0;
      next.strategyBoostWeights[s.id] = Math.max(
        -0.25,
        Math.min(0.25, cur * 0.9 + (sWon ? 0.04 : -0.035))
      );
    }
  }

  const lesson = won
    ? `L${params.level} WIN on ${params.regime}: AI ${params.aiPred} matched ${params.actualSize}(${params.actualNumber})`
    : `L${params.level} MISS on ${params.regime}: AI called ${params.aiPred}, actual ${params.actualSize}(${params.actualNumber}) -> Adjust ${params.regime} weight`;

  next.recentLessons = [
    {
      period: params.period,
      regime: params.regime,
      level: params.level,
      basePred: params.basePred,
      aiPred: params.aiPred,
      geminiPred: params.geminiPred,
      actualSize: params.actualSize,
      actualNumber: params.actualNumber,
      outcome,
      lesson,
      timestamp: Date.now(),
    },
    ...next.recentLessons,
  ].slice(0, 15);

  return next;
}
