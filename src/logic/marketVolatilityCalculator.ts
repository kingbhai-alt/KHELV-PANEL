import { DrawItem, WinGoMode, isK3Game, calculateQuantumDriftAnalysis } from '../services/lotteryService';
import { DynamicTrendRecognitionResult, get_big_small, PredictionResult } from './jujutsuEngine';
import { BacktestSummary } from './backtestEngine';

export type ClusterCategoryTag = 'DRAGON' | 'MIRROR' | 'ZIGZAG' | 'QUANTUM' | 'EQUILIBRIUM';
export type StabilityClassification = 'STABLE_LOCK' | 'TREND_SURGE' | 'VOLATILE_CHOP';

export interface VolatilityRoundCell {
  index: number; // 0 (latest) .. 49 (oldest in 50R window)
  row: number; // 0..4
  col: number; // 0..9
  period: string;
  shortPeriod: string;
  number: number;
  size: PredictionResult;
  sizeVelocity: number; // Signed [-1..+1]: + favors BIG, - favors SMALL
  digitVelocity: number; // Signed [-1..+1] for drawn number's frequency surge
  velocityMagnitude: number; // 0..100%
  acceleration: number; // Second derivative delta
  volatilityIndex: number; // 0..100% (higher = sharper churn / switching)
  clusterProbability: number; // 0..99%
  stabilityIndex: number; // 0..100%
  dominantCluster: ClusterCategoryTag;
  isHighClusterZone: boolean;
  zoneId: string | null;
  stabilityClass: StabilityClassification;
  rationale: string;
}

export interface HighClusterZoneSpan {
  zoneId: string;
  startIdx: number;
  endIdx: number;
  roundCount: number;
  startPeriod: string;
  endPeriod: string;
  avgClusterProb: number;
  avgVelocityPct: number;
  dominantCluster: ClusterCategoryTag;
  stabilityClass: StabilityClassification;
}

export interface DigitVelocityBucket {
  bucketIndex: number; // 0..4 (R1-10 .. R41-50)
  label: string;
  frequency: number;
  velocity: number; // Delta vs prior window
  velocityPct: number; // -100..+100
  isSurgeZone: boolean;
}

export interface DigitVelocityRow {
  digit: number;
  sizeLabel: PredictionResult;
  totalCount50R: number;
  currentVelocity: number;
  currentAccel: number;
  isQuantumSurge: boolean;
  buckets: DigitVelocityBucket[];
}

export interface MarketVolatilityData {
  gameMode: WinGoMode;
  totalRoundsAnalyzed: number;
  cells: VolatilityRoundCell[];
  highClusterZones: HighClusterZoneSpan[];
  digitVelocityRows: DigitVelocityRow[];
  bucketLabels: string[];
  avgVelocityPct: number;
  peakClusterProb: number;
  highClusterZoneRatio: number; // % of 50 rounds inside a High Cluster Prob Zone
  overallVolatilityIndex: number; // 0..100%
  trendStabilityLabel: StabilityClassification;
  quantumSummary: string;
}

/**
 * Computes the 50-Round Frequency Velocity & High Cluster Probability Matrix
 * for D3 Market Volatility Heatmap rendering.
 */
export function calculateMarketVolatilityMatrix(
  drawItems: DrawItem[],
  gameMode: WinGoMode,
  dtrAnalysis?: DynamicTrendRecognitionResult,
  backtestSummary?: BacktestSummary
): MarketVolatilityData {
  const isK3 = isK3Game(gameMode);
  const safeDraws = Array.isArray(drawItems) ? drawItems : [];
  const totalWindow = Math.min(50, safeDraws.length);

  if (totalWindow === 0) {
    return {
      gameMode,
      totalRoundsAnalyzed: 0,
      cells: [],
      highClusterZones: [],
      digitVelocityRows: [],
      bucketLabels: ['R1-10', 'R11-20', 'R21-30', 'R31-40', 'R41-50'],
      avgVelocityPct: 0,
      peakClusterProb: 0,
      highClusterZoneRatio: 0,
      overallVolatilityIndex: 0,
      trendStabilityLabel: 'VOLATILE_CHOP',
      quantumSummary: 'Awaiting draw stream...',
    };
  }

  // Pull up to 65 rounds so trailing velocity windows around index 49 stay populated
  const buffer = safeDraws.slice(0, Math.min(65, safeDraws.length));
  const nums = buffer.map((d) => Number(d.number) || 0);
  const sizes: PredictionResult[] = nums.map((n) => get_big_small(n, isK3));
  const periods = buffer.map((d) => String(d.issueNumber || ''));

  const qdGlobal = calculateQuantumDriftAnalysis(nums.slice(0, 50), isK3);
  const rawCells: VolatilityRoundCell[] = [];

  for (let i = 0; i < totalWindow; i++) {
    const num = nums[i];
    const size = sizes[i];
    const period = periods[i] || `T-${i}`;
    const shortPeriod = period.length > 4 ? period.slice(-4) : period;

    // 1. Short (5R) vs Prior (5R) Size Frequency Velocity
    const wShort = sizes.slice(i, Math.min(i + 5, sizes.length));
    const wPrev = sizes.slice(i + 5, Math.min(i + 10, sizes.length));
    const fBigShort = wShort.length > 0 ? wShort.filter((s) => s === 'BIG').length / wShort.length : 0.5;
    const fBigPrev = wPrev.length > 0 ? wPrev.filter((s) => s === 'BIG').length / wPrev.length : fBigShort;
    const sizeVelocity = Math.round((fBigShort - fBigPrev) * 1000) / 1000;

    // 2. Prior-shifted velocity for local acceleration estimate
    const wOlder = sizes.slice(i + 10, Math.min(i + 15, sizes.length));
    const fBigOlder = wOlder.length > 0 ? wOlder.filter((s) => s === 'BIG').length / wOlder.length : fBigPrev;
    const prevVelocity = fBigPrev - fBigOlder;
    const acceleration = Math.round((sizeVelocity - prevVelocity) * 1000) / 1000;

    // 3. Digit Frequency Velocity (10R recent vs 10R prior)
    const dShort = nums.slice(i, Math.min(i + 10, nums.length));
    const dPrev = nums.slice(i + 10, Math.min(i + 20, nums.length));
    const fDigShort = dShort.length > 0 ? dShort.filter((x) => x === num).length / dShort.length : 0;
    const fDigPrev = dPrev.length > 0 ? dPrev.filter((x) => x === num).length / dPrev.length : fDigShort;
    const digitVelocity = Math.round((fDigShort - fDigPrev) * 1000) / 1000;

    // 4. Local Volatility Index (alternation churn + acceleration swing)
    const local8 = sizes.slice(i, Math.min(i + 8, sizes.length));
    let flips = 0;
    for (let k = 0; k < local8.length - 1; k++) {
      if (local8[k] !== local8[k + 1]) flips++;
    }
    const flipRate = local8.length > 1 ? flips / (local8.length - 1) : 0.5;
    // Extreme chop sits near 0.45..0.65 irregular switching; pure zigzag (>=0.85) or dragon (<=0.25) has structured predictability
    const chopDisorder = 1 - Math.abs(flipRate - 0.5) * 2; // 1 = noisy 50/50 switching, 0 = clean trend/oscillator
    const accelChurn = Math.min(1, Math.abs(acceleration) * 1.15);
    const volatilityIndex = Math.round(
      Math.min(99, Math.max(8, chopDisorder * 62 + accelChurn * 32 + (1 - Math.abs(sizeVelocity)) * 6))
    );

    // 5. Pattern Cluster Recognition at round i (Dragon / Mirror / ZigZag / Quantum)
    let streakLen = 1;
    for (let k = i + 1; k < Math.min(i + 12, sizes.length); k++) {
      if (sizes[k] === size) streakLen++;
      else break;
    }

    const sub6 = sizes.slice(i, i + 6);
    const isMirror6 = sub6.length >= 6 && sub6[0] === sub6[5] && sub6[1] === sub6[4] && sub6[2] === sub6[3];
    const isMirror5 = sub6.length >= 5 && sub6[0] === sub6[4] && sub6[1] === sub6[3];
    const isMirror4 = sub6.length >= 4 && sub6[0] === sub6[3] && sub6[1] === sub6[2] && sub6[0] !== sub6[1];

    let altStreak = 1;
    for (let k = 1; k < sub6.length; k++) {
      if (sub6[k] !== sub6[k - 1]) altStreak++;
      else break;
    }

    let dominantCluster: ClusterCategoryTag = 'EQUILIBRIUM';
    let clusterScore = 54;
    let rationale = 'Balanced drift window';

    const velocityPct = Math.round(Math.min(100, Math.abs(sizeVelocity) * 145 + Math.abs(digitVelocity) * 110));

    if (streakLen >= 3) {
      dominantCluster = 'DRAGON';
      clusterScore = Math.min(98, 82 + streakLen * 4 + Math.round(Math.abs(sizeVelocity) * 12));
      rationale = `${streakLen}x ${size} Dragon run · Vel ${sizeVelocity >= 0 ? '+' : ''}${sizeVelocity.toFixed(2)}`;
    } else if (isMirror6 || isMirror5 || isMirror4) {
      dominantCluster = 'MIRROR';
      clusterScore = isMirror6 ? 95 : isMirror5 ? 89 : 84;
      rationale = isMirror6
        ? '6R Mirror Symmetry (ABC-CBA)'
        : isMirror5
        ? '5R Palindrome Echo'
        : '4R Pair Mirror (A-BB-A)';
    } else if (altStreak >= 4 || flipRate >= 0.85) {
      dominantCluster = 'ZIGZAG';
      clusterScore = Math.min(96, 80 + altStreak * 3);
      rationale = `Clean ${altStreak}x ZigZag oscillator (${Math.round(flipRate * 100)}% flip)`;
    } else if (Math.abs(sizeVelocity) >= 0.25 || Math.abs(digitVelocity) >= 0.14) {
      dominantCluster = 'QUANTUM';
      clusterScore = Math.min(94, 74 + Math.round(Math.abs(sizeVelocity) * 38));
      rationale = `Quantum velocity surge Δ=${sizeVelocity >= 0 ? '+' : ''}${sizeVelocity.toFixed(2)}`;
    } else {
      clusterScore = Math.max(40, Math.round(72 - volatilityIndex * 0.25 + (backtestSummary?.bestUnder2FixRate ? 4 : 0)));
      rationale = `Mixed chop · Volatility ${volatilityIndex}%`;
    }

    // Feed live Quantum Drift boost on the front wave (first 3 rounds)
    if (i < 3 && dtrAnalysis?.under2RecoveryArmed) {
      clusterScore = Math.min(99, clusterScore + 4);
    }

    const stabilityIndex = Math.round(Math.min(99, Math.max(15, clusterScore * 0.72 + (100 - volatilityIndex) * 0.28)));
    const isHighClusterZone = clusterScore >= 78;

    let stabilityClass: StabilityClassification = 'VOLATILE_CHOP';
    if (clusterScore >= 82 && volatilityIndex <= 62) {
      stabilityClass = 'STABLE_LOCK';
    } else if (isHighClusterZone || Math.abs(sizeVelocity) >= 0.25) {
      stabilityClass = 'TREND_SURGE';
    }

    rawCells.push({
      index: i,
      row: Math.floor(i / 10),
      col: i % 10,
      period,
      shortPeriod,
      number: num,
      size,
      sizeVelocity,
      digitVelocity,
      velocityMagnitude: velocityPct,
      acceleration,
      volatilityIndex,
      clusterProbability: clusterScore,
      stabilityIndex,
      dominantCluster,
      isHighClusterZone,
      zoneId: null,
      stabilityClass,
      rationale,
    });
  }

  // Group contiguous High Cluster Probability Zones across the 50 rounds
  const highClusterZones: HighClusterZoneSpan[] = [];
  let zoneStart: number | null = null;

  const flushZone = (endIdx: number) => {
    if (zoneStart === null) return;
    const span = rawCells.slice(zoneStart, endIdx + 1);
    const avgProb = Math.round(span.reduce((acc, c) => acc + c.clusterProbability, 0) / span.length);
    const avgVel = Math.round(span.reduce((acc, c) => acc + c.velocityMagnitude, 0) / span.length);
    const counts = new Map<ClusterCategoryTag, number>();
    for (const c of span) {
      counts.set(c.dominantCluster, (counts.get(c.dominantCluster) || 0) + 1);
    }
    let topCluster: ClusterCategoryTag = span[0].dominantCluster;
    let maxHits = -1;
    for (const [tag, cnt] of counts.entries()) {
      if (cnt > maxHits) {
        maxHits = cnt;
        topCluster = tag;
      }
    }
    const zoneId = `HZ-${highClusterZones.length + 1}`;
    for (let idx = zoneStart; idx <= endIdx; idx++) {
      rawCells[idx].zoneId = zoneId;
    }
    highClusterZones.push({
      zoneId,
      startIdx: zoneStart,
      endIdx,
      roundCount: span.length,
      startPeriod: span[0].shortPeriod,
      endPeriod: span[span.length - 1].shortPeriod,
      avgClusterProb: avgProb,
      avgVelocityPct: avgVel,
      dominantCluster: topCluster,
      stabilityClass: avgProb >= 85 ? 'STABLE_LOCK' : 'TREND_SURGE',
    });
    zoneStart = null;
  };

  for (let i = 0; i < rawCells.length; i++) {
    if (rawCells[i].isHighClusterZone) {
      if (zoneStart === null) zoneStart = i;
    } else if (zoneStart !== null) {
      flushZone(i - 1);
    }
  }
  if (zoneStart !== null) {
    flushZone(rawCells.length - 1);
  }

  // Build 50-Round Digit Velocity Rows (10 rows for digits 0..9, or top 10 active K3 sums 6..15, across 5 buckets of 10 rounds)
  const bucketLabels = ['R1-10', 'R11-20', 'R21-30', 'R31-40', 'R41-50'];
  const digitsList = isK3
    ? [6, 7, 8, 9, 10, 11, 12, 13, 14, 15]
    : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

  const window50 = nums.slice(0, 50);
  const digitVelocityRows: DigitVelocityRow[] = digitsList.map((digit) => {
    const totalCount50R = window50.filter((n) => n === digit).length;
    const buckets: DigitVelocityBucket[] = bucketLabels.map((label, bIdx) => {
      const start = bIdx * 10;
      const curSlice = nums.slice(start, Math.min(start + 10, nums.length));
      const prevSlice = nums.slice(start + 10, Math.min(start + 20, nums.length));
      const curFreq = curSlice.length > 0 ? curSlice.filter((n) => n === digit).length / curSlice.length : 0;
      const prevFreq = prevSlice.length > 0 ? prevSlice.filter((n) => n === digit).length / prevSlice.length : curFreq;
      const vel = Math.round((curFreq - prevFreq) * 1000) / 1000;
      const velPct = Math.max(-100, Math.min(100, Math.round(vel * 350)));
      return {
        bucketIndex: bIdx,
        label,
        frequency: curSlice.filter((n) => n === digit).length,
        velocity: vel,
        velocityPct: velPct,
        isSurgeZone: Math.abs(vel) >= 0.15 || curFreq >= 0.25,
      };
    });

    return {
      digit,
      sizeLabel: get_big_small(digit, isK3),
      totalCount50R,
      currentVelocity: qdGlobal.digitVelocities[digit] ?? buckets[0]?.velocity ?? 0,
      currentAccel: qdGlobal.digitAccelerations[digit] ?? 0,
      isQuantumSurge: qdGlobal.quantumSurgeDigits.includes(digit),
      buckets,
    };
  });

  const avgVelocityPct = Math.round(
    rawCells.reduce((acc, c) => acc + c.velocityMagnitude, 0) / rawCells.length
  );
  const peakClusterProb = Math.max(...rawCells.map((c) => c.clusterProbability));
  const highZoneCount = rawCells.filter((c) => c.isHighClusterZone).length;
  const highClusterZoneRatio = Math.round((highZoneCount / rawCells.length) * 100);
  const overallVolatilityIndex = Math.round(
    rawCells.reduce((acc, c) => acc + c.volatilityIndex, 0) / rawCells.length
  );

  const trendStabilityLabel: StabilityClassification =
    highClusterZoneRatio >= 50 && overallVolatilityIndex <= 55
      ? 'STABLE_LOCK'
      : highClusterZoneRatio >= 28
      ? 'TREND_SURGE'
      : 'VOLATILE_CHOP';

  return {
    gameMode,
    totalRoundsAnalyzed: rawCells.length,
    cells: rawCells,
    highClusterZones,
    digitVelocityRows,
    bucketLabels,
    avgVelocityPct,
    peakClusterProb,
    highClusterZoneRatio,
    overallVolatilityIndex,
    trendStabilityLabel,
    quantumSummary: qdGlobal.summary,
  };
}
