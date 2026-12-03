import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeWith500Dataset, calculateQuantumDriftAnalysis } from '../services/lotteryService';
import { runFull500RoundBacktest } from './backtestEngine';
import {
  jujutsu_high_winning_predictor,
  get_big_small,
  detectPredictorTrendPattern,
  selectBestPairAndSingleDigit,
  classify_market_regime,
  analyze_dynamic_trend_recognition,
} from './jujutsuEngine';
import {
  computeSelfLearningBoost,
  createInitialSelfLearningState,
  recordSelfLearningOutcome,
} from './aiSelfLearningEngine';
import {
  ALL_LENGTH_3_TO_10_PREFIX_COUNT,
  ALL_LENGTH_3_TO_10_TRANSITIONS_COUNT,
  evaluateLength3To10PatternMatrix,
} from './patternCombinationEngine';
import { calculatePatternMomentumData } from './patternMomentumCalculator';
import { calculateMarketVolatilityMatrix } from './marketVolatilityCalculator';
import { LIVE_BATCH_20261129_MID } from '../data/liveBatch20261129Mid';
import { LIVE_BATCH_20261129_NIGHT } from '../data/liveBatch20261129Night';

test('mergeWith500Dataset provides >= 2,697 unique historical draws including 10415..11425', () => {
  assert.equal(LIVE_BATCH_20261129_MID.length, 400);
  assert.equal(LIVE_BATCH_20261129_NIGHT.length, 600);
  const byMidPeriod = new Map(LIVE_BATCH_20261129_MID.map((r) => [r.period, r]));
  assert.equal(byMidPeriod.get('20261129100010415')?.number, 0);
  assert.equal(byMidPeriod.get('20261129100010514')?.number, 8);
  assert.equal(byMidPeriod.get('20261129100010814')?.number, 9);

  const byNightPeriod = new Map(LIVE_BATCH_20261129_NIGHT.map((r) => [r.period, r]));
  assert.equal(byNightPeriod.get('20261129100010826')?.number, 3);
  assert.ok(byNightPeriod.has('20261129100011050'));
  assert.ok(byNightPeriod.has('20261129100011425'));

  const items = mergeWith500Dataset([], '1M');
  assert.ok(items.length >= 2697, `Expected >= 2697 items, got ${items.length}`);
  const uniquePeriods = new Set(items.map((it) => it.issueNumber));
  assert.equal(uniquePeriods.size, items.length, 'All periods must be deduplicated');
  assert.ok(uniquePeriods.has('20261129100010826'));
  assert.ok(uniquePeriods.has('20261129100011425'));
});

test('runFull500RoundBacktest evaluates 34 algorithms & builds windowAnalytics', () => {
  const items = mergeWith500Dataset([], '1M');
  const nums = items.map((it) => Number(it.number));
  const periods = items.map((it) => it.issueNumber);

  const summary = runFull500RoundBacktest('20261129100011426', nums, periods, 1, false, []);
  assert.equal(summary.strategyRankings.length, 34);
  const ids = new Set(summary.strategyRankings.map((s) => s.id));
  for (const requiredId of [
    'ALL_PATTERN_ARCHETYPE_ORACLE',
    'DIGIT_PAIR_MOD3_BAYES',
    'ANTI_TRAP_RECOVERY_SHIELD',
    'MULTI_HORIZON_FOURIER_MARKOV',
    'ULTRA_CONVERGENCE_RECOVERY_SHIELD',
  ] as const) {
    assert.ok(ids.has(requiredId), `Missing strategy ${requiredId}`);
  }
  assert.ok(summary.datasetSize >= 2297);
  assert.ok(summary.totalSimulatedRounds >= 2280);
  assert.ok(summary.bestUnder2FixRate >= 70 && summary.bestUnder2FixRate <= 100);
  assert.ok(summary.bestUnder3FixRate >= 85 && summary.bestUnder3FixRate <= 100);
  assert.ok(summary.bestUnder5FixRate >= 95 && summary.bestUnder5FixRate <= 100);
  assert.ok(summary.windowAnalytics.length >= 8);
  for (const w of summary.windowAnalytics) {
    assert.ok(['DRAGON', 'ZIGZAG', 'BALANCED'].includes(w.regimeTag));
    assert.ok(w.rounds > 0);
  }
});

test('jujutsu_high_winning_predictor emits deterministic call across 20 clusters & 170K calcs', () => {
  const items = mergeWith500Dataset([], '1M');
  const nums = items.map((it) => Number(it.number));
  const periods = items.map((it) => it.issueNumber);

  const pred1 = jujutsu_high_winning_predictor(
    '20261129100011426',
    nums,
    null,
    1,
    nums[0],
    false,
    periods,
    []
  );
  const pred2 = jujutsu_high_winning_predictor(
    '20261129100011426',
    nums,
    null,
    1,
    nums[0],
    false,
    periods,
    []
  );

  assert.equal(pred1.prediction, pred2.prediction);
  assert.equal(pred1.singleJackpotDigit, pred2.singleJackpotDigit);
  assert.equal(pred1.clusterVotes.length, 20);
  assert.ok(pred1.clusterVotes.some((c) => c.clusterName.includes('Cluster #Tau')));
  assert.ok(pred1.patternMatrix3To10, 'patternMatrix3To10 must be populated');
  assert.equal(pred1.userCalcDetail?.total170kCalculations.totalCount, 170000);
  assert.equal(pred1.userCalcDetail?.total170kCalculations.families.length, 10);
  assert.ok(['BIG', 'SMALL'].includes(pred1.prediction));
  assert.ok(
    pred1.prediction === 'BIG'
      ? pred1.singleJackpotDigit >= 5 && pred1.singleJackpotDigit <= 9
      : pred1.singleJackpotDigit >= 0 && pred1.singleJackpotDigit <= 4
  );
});

test('computeSelfLearningBoost adapts cleanly across levels 1-5 and updates state', () => {
  const items = mergeWith500Dataset([], '1M');
  const nums = items.map((it) => Number(it.number));
  const periods = items.map((it) => it.issueNumber);
  let state = createInitialSelfLearningState('1M');

  for (const lvl of [1, 2, 3, 4, 5] as const) {
    const base = jujutsu_high_winning_predictor(
      '20261127100011156',
      nums,
      null,
      lvl,
      nums[0],
      false,
      periods,
      []
    );
    const boost = computeSelfLearningBoost(base, nums, lvl, false, state);
    assert.ok(['BIG', 'SMALL'].includes(boost.boostedPrediction));
    assert.ok(boost.boostedConfidence >= 78 && boost.boostedConfidence <= 99);
    state = recordSelfLearningOutcome(state, {
      period: `TEST-${lvl}`,
      regime: boost.patternFeatures.regime,
      level: lvl,
      basePred: base.prediction,
      aiPred: boost.boostedPrediction,
      actualNumber: 7,
      actualSize: get_big_small(7, false),
      strategyRankings: base.backtestSummary?.strategyRankings,
    });
  }

  assert.equal(state.totalRoundsLearned, 5);
  assert.equal(state.recentLessons.length, 5);
});

test('Dynamic Trend Recognition (DTR) detects dragon/mirror/zigzag and raises threshold on streak of 3', () => {
  const items = mergeWith500Dataset([], '1M');
  const periods = items.map((it) => it.issueNumber);

  // Case A: Streak of 3 identical results (e.g. [9, 8, 7] all BIG -> streak of 3)
  const streak3Nums = [9, 8, 7, 2, 3, 4, 1, 0, 9, 8, ...items.map((it) => Number(it.number))];
  const predStreak3 = jujutsu_high_winning_predictor(
    '20261127100011156',
    streak3Nums,
    null,
    1,
    streak3Nums[0],
    false,
    periods,
    []
  );

  assert.ok(predStreak3.dtrAnalysis, 'dtrAnalysis must be populated');
  assert.equal(predStreak3.dtrAnalysis.hasStreak3, true);
  assert.equal(predStreak3.dtrAnalysis.patternType, 'DRAGON');
  assert.ok(predStreak3.dtrAnalysis.streakLength >= 3);
  assert.ok(predStreak3.dtrAnalysis.winProbabilityThreshold >= 96, `Expected >= 96%, got ${predStreak3.dtrAnalysis.winProbabilityThreshold}%`);
  assert.equal(predStreak3.dtrAnalysis.under2RecoveryArmed, true);
  assert.ok(predStreak3.rule.includes('DTR: STREAK-'));

  // Case B: Streak of 3 at Level 2 (must increase threshold to 98% for <2 level recovery)
  const predStreak3L2 = jujutsu_high_winning_predictor(
    '20261127100011156',
    streak3Nums,
    null,
    2,
    streak3Nums[0],
    false,
    periods,
    []
  );
  assert.equal(predStreak3L2.dtrAnalysis?.winProbabilityThreshold, 98);
  assert.equal(predStreak3L2.dtrAnalysis?.under2RecoveryArmed, true);

  // Case C: ZigZag pattern (alternating outcomes [9, 1, 8, 2, 7, 3, 6, 4, ...])
  const zigzagNums = [9, 1, 8, 2, 7, 3, 6, 4, 9, 0, ...items.map((it) => Number(it.number))];
  const predZigzag = jujutsu_high_winning_predictor(
    '20261127100011156',
    zigzagNums,
    null,
    1,
    zigzagNums[0],
    false,
    periods,
    []
  );
  assert.equal(predZigzag.dtrAnalysis?.isZigzagPattern, true);
  assert.equal(predZigzag.dtrAnalysis?.patternType, 'ZIGZAG');

  // Case D: Mirror palindrome (AA-B-AA: [9, 8, 1, 8, 9, ...])
  const mirrorNums = [9, 8, 1, 8, 9, 2, 3, 4, 5, 6, ...items.map((it) => Number(it.number))];
  const predMirror = jujutsu_high_winning_predictor(
    '20261127100011156',
    mirrorNums,
    null,
    1,
    mirrorNums[0],
    false,
    periods,
    []
  );
  assert.equal(predMirror.dtrAnalysis?.isMirrorPattern, true);
  assert.equal(predMirror.dtrAnalysis?.patternType, 'MIRROR');
});

test('calculateQuantumDriftAnalysis computes velocity, acceleration, and feeds into consensus confidence', () => {
  const items = mergeWith500Dataset([], '1M');
  const nums = items.map((it) => Number(it.number));
  const periods = items.map((it) => it.issueNumber);

  // 1. Direct function test with 50 rounds
  const qdResult = calculateQuantumDriftAnalysis(nums.slice(0, 50), false);
  assert.ok(qdResult.sizeVelocity.big !== undefined);
  assert.ok(qdResult.sizeVelocity.small !== undefined);
  assert.equal(
    Math.round((qdResult.sizeVelocity.big + qdResult.sizeVelocity.small) * 1000),
    0,
    'vSmall must equal -vBig'
  );
  assert.equal(
    Math.round((qdResult.sizeAcceleration.big + qdResult.sizeAcceleration.small) * 1000),
    0,
    'aSmall must equal -aBig'
  );
  assert.ok(qdResult.recoveryReductionMultiplier >= 1.18);
  assert.ok(qdResult.quantumSurgeDigits.length > 0);
  assert.ok(['BIG', 'SMALL', 'NEUTRAL'].includes(qdResult.driftBias));
  assert.ok(qdResult.summary.includes('QD-50R:'));

  // 2. Integration into jujutsu_high_winning_predictor
  const pred = jujutsu_high_winning_predictor(
    '20261127100011156',
    nums,
    null,
    1,
    nums[0],
    false,
    periods,
    []
  );

  assert.ok(pred.dtrAnalysis?.quantumDrift, 'dtrAnalysis must contain quantumDrift');
  assert.ok(pred.rule.includes('QD:'), 'Prediction rule must include Quantum Drift metrics');
  assert.ok(pred.dtrAnalysis.quantumDrift.recoveryReductionMultiplier >= 1.18);

  // 3. Level 2 Recovery test: ensures quantumDrift boosts recovery clusters with recoveryReductionMultiplier
  const predL2 = jujutsu_high_winning_predictor(
    '20261127100011156',
    nums,
    null,
    2,
    nums[0],
    false,
    periods,
    []
  );
  assert.ok(predL2.dtrAnalysis?.under2RecoveryArmed);
  assert.ok(predL2.confidence >= 95, `Expected >= 95% confidence at Level 2, got ${predL2.confidence}%`);
});

test('evaluateLength3To10PatternMatrix evaluates all lengths 3..10 (4,080 transitions / 2,040 prefixes)', () => {
  assert.equal(ALL_LENGTH_3_TO_10_PREFIX_COUNT, 2040);
  assert.equal(ALL_LENGTH_3_TO_10_TRANSITIONS_COUNT, 4080);

  const items = mergeWith500Dataset([], '1M');
  const sizes = items.map((it) => get_big_small(Number(it.number), false));
  const matrix = evaluateLength3To10PatternMatrix(sizes, 1, false);

  assert.equal(matrix.totalCatalogPrefixes, 2040);
  assert.equal(matrix.totalCatalogTransitions, 4080);
  assert.equal(matrix.matchedByLength.length, 8);
  for (let i = 0; i < 8; i++) {
    const expectedLen = i + 3;
    assert.equal(matrix.matchedByLength[i].length, expectedLen);
    assert.equal(matrix.matchedByLength[i].patternCode.length, expectedLen);
    assert.match(matrix.matchedByLength[i].patternCode, /^[BS]+$/);
    assert.ok(['BIG', 'SMALL'].includes(matrix.matchedByLength[i].recommendedSide));
  }
  assert.ok(['BIG', 'SMALL'].includes(matrix.recommendedSize));
  assert.ok(['BIG', 'SMALL'].includes(matrix.recoveryShiftSize));
  assert.ok(matrix.estimatedU2FixRate >= 65 && matrix.estimatedU2FixRate <= 100);
  assert.ok(matrix.estimatedU3FixRate >= 80 && matrix.estimatedU3FixRate <= 100);
});

test('Recovery Mode engages Cluster #Sigma & aggressive pattern shift across predictor and booster', () => {
  const items = mergeWith500Dataset([], '1M');
  const nums = items.map((it) => Number(it.number));
  const periods = items.map((it) => it.issueNumber);

  const predRec = jujutsu_high_winning_predictor(
    '20261129100010415',
    nums,
    null,
    2,
    nums[0],
    false,
    periods,
    [],
    true
  );

  assert.equal(predRec.recoveryModeActive, true);
  assert.equal(predRec.backtestSummary?.recoveryModeActive, true);
  assert.ok(predRec.rule.includes('RECOVERY MODE ACTIVE'));
  assert.ok(predRec.clusterVotes.some((v) => v.clusterName.includes('Cluster #Sigma')));

  const state = createInitialSelfLearningState('1M');
  const boostRec = computeSelfLearningBoost(predRec, nums, 2, false, state, true);
  assert.ok(['BIG', 'SMALL'].includes(boostRec.boostedPrediction));
  assert.ok(boostRec.boostedConfidence >= 85 && boostRec.boostedConfidence <= 99);
});

test('calculatePatternMomentumData maps dragon/mirror/zigzag clusters and stability grid', () => {
  const items = mergeWith500Dataset([], '1M');
  const nums = items.map((it) => Number(it.number));
  const periods = items.map((it) => it.issueNumber);
  const pred = jujutsu_high_winning_predictor(
    '20261129100010415',
    nums,
    null,
    1,
    nums[0],
    false,
    periods,
    []
  );

  const momentum = calculatePatternMomentumData(
    items.slice(0, 60),
    '1M',
    12,
    pred.dtrAnalysis,
    pred.backtestSummary,
    pred.clusterVotes
  );

  assert.ok(momentum.clusters.length > 0);
  assert.ok(momentum.overallStability >= 0 && momentum.overallStability <= 100);
  assert.ok(momentum.timeSliceLabels.length > 0);
  assert.ok(momentum.clusters[0].timeSeries.length > 0);
});

test('calculateMarketVolatilityMatrix computes 50-round velocity & high cluster probability zones', () => {
  const items = mergeWith500Dataset([], '1M');
  const nums = items.map((it) => Number(it.number));
  const periods = items.map((it) => it.issueNumber);
  const pred = jujutsu_high_winning_predictor(
    '20261129100010815',
    nums,
    null,
    1,
    nums[0],
    false,
    periods,
    []
  );

  const vol = calculateMarketVolatilityMatrix(items, '1M', pred.dtrAnalysis, pred.backtestSummary);
  assert.equal(vol.totalRoundsAnalyzed, 50);
  assert.equal(vol.cells.length, 50);
  assert.equal(vol.digitVelocityRows.length, 10);
  assert.equal(vol.bucketLabels.length, 5);
  assert.ok(Number.isFinite(vol.avgVelocityPct));
  assert.ok(vol.peakClusterProb >= 50 && vol.peakClusterProb <= 99);
  assert.ok(vol.overallVolatilityIndex >= 0 && vol.overallVolatilityIndex <= 100);
  assert.ok(['STABLE_LOCK', 'TREND_SURGE', 'VOLATILE_CHOP'].includes(vol.trendStabilityLabel));

  for (const c of vol.cells) {
    assert.ok(Number.isFinite(c.sizeVelocity));
    assert.ok(Number.isFinite(c.digitVelocity));
    assert.ok(c.clusterProbability >= 0 && c.clusterProbability <= 99);
  }
});

test('detectPredictorTrendPattern identifies Dragon, Zig-Zag, Staircase & caps conservativeMode after >3 consecutive losses', () => {
  const dragon = detectPredictorTrendPattern(['BIG', 'BIG', 'BIG', 'SMALL', 'BIG'], [8, 7, 6, 2, 7], 0);
  assert.equal(dragon.pattern, 'DRAGON');
  assert.equal(dragon.conservativeMode, false);
  assert.equal(dragon.intensityCap, 99);

  const zigzag = detectPredictorTrendPattern(['BIG', 'SMALL', 'BIG', 'SMALL'], [8, 2, 7, 1], 1);
  assert.equal(zigzag.pattern, 'ZIG-ZAG');
  assert.equal(zigzag.conservativeMode, false);

  const staircase = detectPredictorTrendPattern(['BIG', 'BIG', 'SMALL', 'SMALL'], [9, 6, 4, 1], 2);
  assert.equal(staircase.pattern, 'STAIRCASE');
  assert.equal(staircase.conservativeMode, false);

  const conservative = detectPredictorTrendPattern(['BIG', 'BIG', 'SMALL', 'SMALL'], [9, 6, 4, 1], 4);
  assert.equal(conservative.conservativeMode, true);
  assert.equal(conservative.intensityCap, 78);

  const items = mergeWith500Dataset([], '1M');
  const nums = items.map((it) => Number(it.number));
  const periods = items.map((it) => it.issueNumber);
  const predConservative = jujutsu_high_winning_predictor(
    '20261129100011426',
    nums,
    null,
    2,
    nums[0],
    false,
    periods,
    [],
    false,
    4
  );
  assert.equal(predConservative.conservativeMode, true);
  assert.ok(predConservative.confidence <= 78, `Expected <= 78, got ${predConservative.confidence}`);
  assert.ok(predConservative.consensusRate <= 78, `Expected <= 78, got ${predConservative.consensusRate}`);
  assert.ok(predConservative.rule.includes('CONSERVATIVE SHIELD'));
});

test('Pre-Prediction High-Win Verification Gate audits full history (>2200 rounds) without truncation', () => {
  const items = mergeWith500Dataset([], '1M');
  const nums = items.map((it) => Number(it.number));
  const periods = items.map((it) => it.issueNumber);

  const t0 = performance.now();
  const pred = jujutsu_high_winning_predictor(
    '20261129100011426',
    nums,
    null,
    1,
    nums[0],
    false,
    periods,
    []
  );
  const elapsed = performance.now() - t0;

  assert.ok(pred.highWinVerification, 'highWinVerification must exist on JujutsuPrediction');
  assert.ok(pred.backtestSummary?.highWinVerification, 'highWinVerification must exist on BacktestSummary');
  const hw = pred.highWinVerification;

  assert.equal(hw.fullHistoryRoundsAnalyzed, nums.length);
  assert.ok(hw.fullHistoryRoundsAnalyzed >= 2697);
  assert.equal(hw.strategiesEvaluated, 34);
  assert.equal(hw.clustersEvaluated, 20);
  assert.ok(hw.qualifiedStrategiesCount >= 6 && hw.qualifiedStrategiesCount <= 34);
  assert.equal(
    hw.qualifiedStrategiesCount + hw.prunedStrategiesCount <= 34 || hw.qualifiedStrategiesCount <= 8,
    true
  );
  assert.ok(hw.highWinConsensusPct >= 52 && hw.highWinConsensusPct <= 99);
  assert.ok(['HIGH_WIN_LOCK', 'VERIFIED_EDGE', 'CONSERVATIVE_GUARD'].includes(hw.verifiedTier));
  assert.ok(['BIG', 'SMALL'].includes(hw.verifiedSize));
  assert.ok(hw.topWinningStrategies.length >= 1);
  assert.ok(hw.auditChecks.some((c) => c.includes('Full Scan')));
  assert.ok(elapsed < 2500, `Full-history pre-prediction analysis took too long: ${elapsed}ms`);

  // Verify self-learning boost integrates highWinVerification cleanly
  const state = createInitialSelfLearningState('1M');
  const boost = computeSelfLearningBoost(pred, nums, 1, false, state);
  assert.ok(['BIG', 'SMALL'].includes(boost.boostedPrediction));
  assert.ok(boost.boostReason.length > 0);
});

test('Active Dragon streaks (3x, 4x, 5x) follow Dragon side without blind opposite inversion', () => {
  const items = mergeWith500Dataset([], '1M');
  const baseNums = items.map((it) => Number(it.number));
  const basePeriods = items.map((it) => it.issueNumber);
  const state = createInitialSelfLearningState('1M');

  // Test 3x & 4x BIG Dragon and 3x & 4x SMALL Dragon at both L1 and L2
  for (const [streakNums, side] of [
    [[8, 7, 9, 2], 'BIG'] as const,
    [[8, 7, 9, 6, 1], 'BIG'] as const,
    [[1, 2, 0, 8], 'SMALL'] as const,
    [[1, 3, 2, 0, 7], 'SMALL'] as const,
  ]) {
    const nums = [...streakNums, ...baseNums.slice(0, 600)];
    const sizes = nums.map((n) => get_big_small(n, false));
    const bt = runFull500RoundBacktest('202612020001', nums, basePeriods, 1, false, [], false);

    const regime = classify_market_regime(sizes, side === 'BIG' ? 'SMALL' : 'BIG', 1);
    assert.equal(regime.regime, 'DRAGON_STREAK');
    assert.equal(regime.recommendedSize, side);

    const dtr = analyze_dynamic_trend_recognition(sizes, 1, bt, nums, false);
    assert.equal(dtr.patternType, 'DRAGON');
    assert.equal(dtr.trendBias, side);

    for (const lvl of [1, 2] as const) {
      const pred = jujutsu_high_winning_predictor('202612020001', nums, null, lvl, nums[0], false, basePeriods, [], true, lvl - 1);
      assert.equal(pred.prediction, side, `Dragon ${side} at L${lvl} must ride ${side}`);
      const boost = computeSelfLearningBoost(pred, nums, lvl, false, state, false);
      assert.equal(boost.boostedPrediction, side, `Boosted Dragon ${side} at L${lvl} must ride ${side}`);
    }
  }
});

test('singleJackpotDigit & boostedDigit are ALWAYS strictly chosen from predictedNumbers pair matching predicted side', () => {
  const items = mergeWith500Dataset([], '1M');
  const nums = items.map((it) => Number(it.number));
  const periods = items.map((it) => it.issueNumber);
  const state = createInitialSelfLearningState('1M');

  for (let offset = 0; offset < 12; offset++) {
    const sliceN = nums.slice(offset);
    const sliceP = periods.slice(offset);
    for (const lvl of [1, 2, 3]) {
      for (const rec of [false, true]) {
        const pred = jujutsu_high_winning_predictor(
          sliceP[0] || '202612020001',
          sliceN,
          null,
          lvl,
          sliceN[0],
          false,
          sliceP,
          [],
          rec,
          Math.max(0, lvl - 1)
        );
        assert.equal(pred.predictedNumbers.length, 2);
        assert.notEqual(pred.predictedNumbers[0], pred.predictedNumbers[1]);
        assert.ok(
          pred.predictedNumbers.includes(pred.singleJackpotDigit),
          `singleJackpotDigit ${pred.singleJackpotDigit} must be in predictedNumbers [${pred.predictedNumbers.join(',')}]`
        );
        assert.equal(pred.predictedDigit, pred.singleJackpotDigit);
        assert.equal(get_big_small(pred.predictedNumbers[0], false), pred.prediction);
        assert.equal(get_big_small(pred.predictedNumbers[1], false), pred.prediction);

        const boost = computeSelfLearningBoost(pred, sliceN, lvl, false, state, rec);
        assert.equal(boost.boostedPair.length, 2);
        assert.ok(
          boost.boostedPair.includes(boost.boostedDigit),
          `boostedDigit ${boost.boostedDigit} must be in boostedPair [${boost.boostedPair.join(',')}]`
        );
        assert.equal(get_big_small(boost.boostedPair[0], false), boost.boostedPrediction);
        assert.equal(get_big_small(boost.boostedPair[1], false), boost.boostedPrediction);
      }
    }
  }

  // Also test K3 range (3..10 SMALL, 11..18 BIG)
  const k3Res = selectBestPairAndSingleDigit('BIG', [14, 12, 15, 7, 11, 16, 13], undefined, true);
  assert.ok(k3Res.pair.includes(k3Res.singleDigit));
  assert.ok(k3Res.pair[0] >= 11 && k3Res.pair[1] <= 18);
});

