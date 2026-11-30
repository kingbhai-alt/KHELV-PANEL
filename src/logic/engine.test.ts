import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeWith500Dataset, calculateQuantumDriftAnalysis } from '../services/lotteryService';
import { runFull500RoundBacktest } from './backtestEngine';
import { jujutsu_high_winning_predictor, get_big_small } from './jujutsuEngine';
import {
  computeSelfLearningBoost,
  createInitialSelfLearningState,
  recordSelfLearningOutcome,
} from './aiSelfLearningEngine';
import {
  ALL_LENGTH_3_TO_10_PREFIX_COUNT,
  ALL_LENGTH_3_TO_10_TRANSITIONS_COUNT,
  evaluateAllGamePatternArchetypes,
  evaluateLength3To10PatternMatrix,
} from './patternCombinationEngine';
import { calculatePatternMomentumData } from './patternMomentumCalculator';
import { calculateMarketVolatilityMatrix } from './marketVolatilityCalculator';
import { LIVE_BATCH_20261129_MID } from '../data/liveBatch20261129Mid';

test('mergeWith500Dataset provides >= 2,097 unique historical draws including 10415..10814', () => {
  assert.equal(LIVE_BATCH_20261129_MID.length, 400);
  const byMidPeriod = new Map(LIVE_BATCH_20261129_MID.map((r) => [r.period, r]));
  assert.equal(byMidPeriod.get('20261129100010415')?.number, 0);
  assert.equal(byMidPeriod.get('20261129100010514')?.number, 8);
  assert.equal(byMidPeriod.get('20261129100010814')?.number, 9);

  const items = mergeWith500Dataset([], '1M');
  assert.ok(items.length >= 2097, `Expected >= 2097 items, got ${items.length}`);
  const uniquePeriods = new Set(items.map((it) => it.issueNumber));
  assert.equal(uniquePeriods.size, items.length, 'All periods must be deduplicated');
});

test('runFull500RoundBacktest evaluates 32 algorithms & builds windowAnalytics', () => {
  const items = mergeWith500Dataset([], '1M');
  const nums = items.map((it) => Number(it.number));
  const periods = items.map((it) => it.issueNumber);

  const summary = runFull500RoundBacktest('20261129100010413', nums, periods, 1, false, []);
  assert.equal(summary.strategyRankings.length, 32);
  assert.ok(summary.datasetSize >= 1697);
  assert.ok(summary.totalSimulatedRounds >= 1680);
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
    '20261127100011156',
    nums,
    null,
    1,
    nums[0],
    false,
    periods,
    []
  );
  const pred2 = jujutsu_high_winning_predictor(
    '20261127100011156',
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

test('evaluateAllGamePatternArchetypes handles 2-1-2, 1-Cut, 3-Run, 1-2-1, AA-BB & L2 Anti-Trap', () => {
  // 2-1-2 Wing Mirror (newest-first BB S BB) -> continues BIG
  const wing212 = evaluateAllGamePatternArchetypes(['BIG', 'BIG', 'SMALL', 'BIG', 'BIG', 'SMALL'], [], 1);
  assert.equal(wing212.recommendedSize, 'BIG');
  assert.ok(wing212.primaryArchetype.includes('2-1-2'));

  // 1-Cut Snap-Back after 3x Dragon (newest-first S B B B) -> snaps back to BIG
  const oneCut = evaluateAllGamePatternArchetypes(['SMALL', 'BIG', 'BIG', 'BIG', 'SMALL'], [], 1);
  assert.equal(oneCut.recommendedSize, 'BIG');
  assert.ok(oneCut.primaryArchetype.includes('1-Cut'));

  // 3x Dragon continuation (newest-first B B B S) -> continues BIG
  const dragon3 = evaluateAllGamePatternArchetypes(['BIG', 'BIG', 'BIG', 'SMALL', 'SMALL'], [], 1);
  assert.equal(dragon3.recommendedSize, 'BIG');

  // L2 Anti-Trap Trend Lock: if L1 called SMALL against an active 3x BIG streak -> pivots immediately to BIG
  const antiTrap = evaluateAllGamePatternArchetypes(['BIG', 'BIG', 'BIG', 'SMALL', 'BIG'], [], 2, false, 'SMALL');
  assert.equal(antiTrap.recoveryVote, 'BIG');
  assert.ok(antiTrap.matchedArchetypes.some((m) => m.includes('Anti-Trap Trend Lock')));
});

test('Screenshot #011051..#011058 6x-BIG Dragon regression recovers within Level 2 (never hits L3-L5 bust)', () => {
  const items = mergeWith500Dataset([], '1M');
  let curNums = items.map((it) => Number(it.number));
  let curPeriods = items.map((it) => it.issueNumber);
  let lvl: 1 | 2 | 3 | 4 | 5 = 1;
  let state = createInitialSelfLearningState('1M');
  let maxLevelReached = 1;

  // Exact chronological sequence from user screenshot (#011051..#011058)
  const seqChron = [9, 9, 6, 6, 8, 7, 4, 5];
  for (let i = 0; i < seqChron.length; i++) {
    const actual = seqChron[i];
    const targetP = String(BigInt('20261130100011051') + BigInt(i));
    const pred = jujutsu_high_winning_predictor(targetP, curNums, null, lvl, curNums[0], false, curPeriods, [], false);
    const boost = computeSelfLearningBoost(pred, curNums, lvl, false, state, false);
    const actualSize = get_big_small(actual, false);
    const won = boost.boostedPrediction === actualSize;
    if (lvl > maxLevelReached) maxLevelReached = lvl;

    state = recordSelfLearningOutcome(state, {
      period: targetP,
      regime: boost.patternFeatures.regime,
      level: lvl,
      basePred: pred.prediction,
      aiPred: boost.boostedPrediction,
      actualNumber: actual,
      actualSize,
      strategyRankings: pred.backtestSummary?.strategyRankings,
    });
    lvl = won ? 1 : (Math.min(5, lvl + 1) as 1 | 2 | 3 | 4 | 5);
    curNums = [actual, ...curNums];
    curPeriods = [targetP, ...curPeriods];
  }

  assert.ok(maxLevelReached <= 2, `Expected recovery <= Level 2, got Level ${maxLevelReached}`);
});




