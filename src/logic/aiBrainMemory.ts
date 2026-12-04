/**
 * A-to-Z Self-Learning AI Brain Memory Engine
 * Pre-trains empirically on ALL stored historical draws (2,697+ rounds)
 * and continuously records every live trade (Prediction, Pair, 9X Single Digit,
 * Outcome, Level, Pattern Regime, Learned Rule) so live LLM models (gpt-6.1-sol & Gemini)
 * command with full historical + live experience.
 */

export type AiSize = 'BIG' | 'SMALL';

export interface BrainTradeRecord {
  period: string;
  gameMode: string;
  level: number;
  regime: string;
  predictedSize: AiSize;
  predictedPair?: [number, number];
  predictedDigit?: number;
  actualNumber: number;
  actualSize: AiSize;
  outcome: 'WIN' | 'JACKPOT' | 'LOSS';
  modelUsed: string;
  confidence: number;
  lesson: string;
  memoryRuleLearned?: string;
  timestamp: number;
}

export interface GramStat {
  pattern: string;
  bigNext: number;
  smallNext: number;
  total: number;
  favored: AiSize;
  winRatePct: number;
}

export interface StreakEmpiricalStat {
  bucket: string; // '1x' | '2x' | '3x' | '4x' | '5x+'
  continueCount: number;
  cutCount: number;
  total: number;
  continuePct: number;
}

export interface RegimeTrackRecord {
  wins: number;
  jackpots: number;
  losses: number;
  total: number;
  winRatePct: number;
}

export interface ModeAiBrainState {
  mode: string;
  bootstrapDrawsCount: number;
  lastBootstrappedAt: number;
  streakStats: StreakEmpiricalStat[];
  topGrams: GramStat[];
  digitHotTransitions: Record<string, Array<{ digit: number; count: number; pct: number }>>;
  totalTrades: number;
  wins: number;
  losses: number;
  jackpots: number;
  l1Wins: number;
  l2Wins: number;
  l3Wins: number;
  l4Wins: number;
  l5Wins: number;
  lossesOverL3: number;
  gpt61Wins: number;
  gpt61Total: number;
  gpt61CallsAttempted?: number;
  gpt61CallsSucceeded?: number;
  gpt61TokensUsed?: number;
  gpt61LastLatencyMs?: number | null;
  gpt61LastHttpStatus?: number | null;
  gpt61LastError?: string | null;
  gpt61LastCallAt?: number | null;
  gpt61LastSuccessAt?: number | null;
  geminiWins: number;
  geminiTotal: number;
  geminiCallsAttempted?: number;
  geminiCallsSucceeded?: number;
  geminiLastModel?: string | null;
  geminiLastLatencyMs?: number | null;
  geminiLastError?: string | null;
  geminiLastCallAt?: number | null;
  geminiLastSuccessAt?: number | null;
  nvidiaWins?: number;
  nvidiaTotal?: number;
  nvidiaCallsAttempted?: number;
  nvidiaCallsSucceeded?: number;
  nvidiaTokensUsed?: number;
  nvidiaLastLatencyMs?: number | null;
  nvidiaLastHttpStatus?: number | null;
  nvidiaLastError?: string | null;
  nvidiaLastCallAt?: number | null;
  nvidiaLastSuccessAt?: number | null;
  byRegime: Record<string, RegimeTrackRecord>;
  learnedRules: string[];
  recentTrades: BrainTradeRecord[];
}

export function getSizeFromNum(num: number, isK3: boolean): AiSize {
  if (isK3) return num >= 11 ? 'BIG' : 'SMALL';
  return num >= 5 ? 'BIG' : 'SMALL';
}

export function createEmptyAiBrainState(mode: string): ModeAiBrainState {
  return {
    mode,
    bootstrapDrawsCount: 0,
    lastBootstrappedAt: 0,
    streakStats: [],
    topGrams: [],
    digitHotTransitions: {},
    totalTrades: 0,
    wins: 0,
    losses: 0,
    jackpots: 0,
    l1Wins: 0,
    l2Wins: 0,
    l3Wins: 0,
    l4Wins: 0,
    l5Wins: 0,
    lossesOverL3: 0,
    gpt61Wins: 0,
    gpt61Total: 0,
    gpt61CallsAttempted: 0,
    gpt61CallsSucceeded: 0,
    gpt61TokensUsed: 0,
    gpt61LastLatencyMs: null,
    gpt61LastHttpStatus: null,
    gpt61LastError: null,
    gpt61LastCallAt: null,
    gpt61LastSuccessAt: null,
    geminiWins: 0,
    geminiTotal: 0,
    geminiCallsAttempted: 0,
    geminiCallsSucceeded: 0,
    geminiLastModel: null,
    geminiLastLatencyMs: null,
    geminiLastError: null,
    geminiLastCallAt: null,
    geminiLastSuccessAt: null,
    nvidiaWins: 0,
    nvidiaTotal: 0,
    nvidiaCallsAttempted: 0,
    nvidiaCallsSucceeded: 0,
    nvidiaTokensUsed: 0,
    nvidiaLastLatencyMs: null,
    nvidiaLastHttpStatus: null,
    nvidiaLastError: null,
    nvidiaLastCallAt: null,
    nvidiaLastSuccessAt: null,
    byRegime: {},
    learnedRules: [
      'Always ride active 3x+ Dragons cleanly with streakSide — never bet opposite on an extended Dragon.',
      'After a 3+ streak breaks by 1 opposite draw (1-Cut), snap back to prior streak side (~54.1% continuation).',
      'Mirror-5 palindrome (AA-B-AA) strongly returns toward s0 (~59.7% empirical).',
      'Always select 9X singleJackpotDigit strictly from the predicted 2-number pair.',
    ],
    recentTrades: [],
  };
}

/**
 * Trains the AI Brain empirically across ALL available historical draws (newest-first descending order).
 * Preserves existing live trade ledger and learned rules while refreshing empirical pattern matrices.
 */
export function bootstrapAiBrainFromHistory(
  prevState: ModeAiBrainState,
  drawsDesc: Array<{ period?: string; issueNumber?: string; number: number | string }>,
  isK3: boolean
): ModeAiBrainState {
  if (!Array.isArray(drawsDesc) || drawsDesc.length < 20) {
    return prevState;
  }

  // Chronological oldest -> newest for causal transition counting
  const chron = [...drawsDesc]
    .reverse()
    .map((d) => Number(d.number))
    .filter((n) => !Number.isNaN(n));

  if (chron.length < 20) return prevState;
  const chronSizes: AiSize[] = chron.map((n) => getSizeFromNum(n, isK3));

  // 1. Empirical Streak Continuation Table
  const streakBuckets: Record<string, { cont: number; cut: number }> = {
    '1x': { cont: 0, cut: 0 },
    '2x': { cont: 0, cut: 0 },
    '3x': { cont: 0, cut: 0 },
    '4x': { cont: 0, cut: 0 },
    '5x+': { cont: 0, cut: 0 },
  };

  let curRun = 1;
  for (let i = 1; i < chronSizes.length; i++) {
    const bucket =
      curRun === 1
        ? '1x'
        : curRun === 2
        ? '2x'
        : curRun === 3
        ? '3x'
        : curRun === 4
        ? '4x'
        : '5x+';
    if (chronSizes[i] === chronSizes[i - 1]) {
      streakBuckets[bucket].cont += 1;
      curRun += 1;
    } else {
      streakBuckets[bucket].cut += 1;
      curRun = 1;
    }
  }

  const streakStats: StreakEmpiricalStat[] = (['1x', '2x', '3x', '4x', '5x+'] as const).map(
    (bucket) => {
      const b = streakBuckets[bucket];
      const total = b.cont + b.cut;
      return {
        bucket,
        continueCount: b.cont,
        cutCount: b.cut,
        total,
        continuePct: total > 0 ? Math.round((b.cont / total) * 1000) / 10 : 50,
      };
    }
  );

  // 2. 3-to-6 Gram Transition Motifs (newest-first pattern code, e.g. s0+s1+s2)
  const gramMap = new Map<string, { b: number; s: number }>();
  for (let i = 6; i < chronSizes.length; i++) {
    const nextSize = chronSizes[i];
    for (let len = 3; len <= 6; len++) {
      let code = '';
      for (let k = 1; k <= len; k++) {
        code += chronSizes[i - k] === 'BIG' ? 'B' : 'S';
      }
      const entry = gramMap.get(code) || { b: 0, s: 0 };
      if (nextSize === 'BIG') entry.b += 1;
      else entry.s += 1;
      gramMap.set(code, entry);
    }
  }

  const topGrams: GramStat[] = Array.from(gramMap.entries())
    .map(([pattern, c]) => {
      const total = c.b + c.s;
      const favored: AiSize = c.b >= c.s ? 'BIG' : 'SMALL';
      const winRatePct = total > 0 ? Math.round((Math.max(c.b, c.s) / total) * 1000) / 10 : 50;
      return {
        pattern,
        bigNext: c.b,
        smallNext: c.s,
        total,
        favored,
        winRatePct,
      };
    })
    .filter((g) => g.total >= 18 && g.winRatePct >= 53)
    .sort((a, b) => b.winRatePct * Math.log2(b.total + 2) - a.winRatePct * Math.log2(a.total + 2))
    .slice(0, 28);

  // 3. Digit-to-Digit Markov Transition Hotspots
  const transCounts: Record<string, Record<number, number>> = {};
  for (let i = 1; i < chron.length; i++) {
    const prevKey = String(chron[i - 1]);
    const nextDigit = chron[i];
    if (!transCounts[prevKey]) transCounts[prevKey] = {};
    transCounts[prevKey][nextDigit] = (transCounts[prevKey][nextDigit] || 0) + 1;
  }

  const digitHotTransitions: Record<string, Array<{ digit: number; count: number; pct: number }>> =
    {};
  for (const [prevKey, counts] of Object.entries(transCounts)) {
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    digitHotTransitions[prevKey] = Object.entries(counts)
      .map(([d, cnt]) => ({
        digit: Number(d),
        count: cnt,
        pct: total > 0 ? Math.round((cnt / total) * 1000) / 10 : 0,
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 4);
  }

  return {
    ...prevState,
    bootstrapDrawsCount: chron.length,
    lastBootstrappedAt: Date.now(),
    streakStats,
    topGrams,
    digitHotTransitions,
  };
}

/**
 * Records a resolved trade A-to-Z in the server AI Brain memory so the LLM remembers every win,
 * loss, jackpot, pattern performance, and discovered lesson forever.
 */
export function recordTradeInAiBrain(
  prevState: ModeAiBrainState,
  trade: Omit<BrainTradeRecord, 'timestamp'>
): ModeAiBrainState {
  // Deduplicate by period so repeated learn calls don't double-count
  const existingIdx = prevState.recentTrades.findIndex((t) => t.period === trade.period);
  const fullRecord: BrainTradeRecord = {
    ...trade,
    timestamp: Date.now(),
  };

  if (existingIdx !== -1) {
    const updatedTrades = [...prevState.recentTrades];
    updatedTrades[existingIdx] = fullRecord;
    return {
      ...prevState,
      recentTrades: updatedTrades,
    };
  }

  const won = trade.outcome === 'WIN' || trade.outcome === 'JACKPOT';
  const lvl = Math.min(5, Math.max(1, Number(trade.level) || 1));
  const regime = String(trade.regime || 'CHOPPY_MIXED');
  const prevReg = prevState.byRegime[regime] || {
    wins: 0,
    jackpots: 0,
    losses: 0,
    total: 0,
    winRatePct: 0,
  };
  const nextRegWins = prevReg.wins + (won ? 1 : 0);
  const nextRegTotal = prevReg.total + 1;

  const lowerModel = trade.modelUsed.toLowerCase();
  const isGpt61 = lowerModel.includes('gpt-6.1') || lowerModel.includes('xingchi');
  const isGemini = lowerModel.includes('gemini');
  const isNvidia =
    lowerModel.includes('nvidia') ||
    lowerModel.includes('llama') ||
    lowerModel.includes('nemotron') ||
    lowerModel.includes('deepseek') ||
    lowerModel.includes('qwen') ||
    lowerModel.includes('mistral') ||
    lowerModel.includes('gemma-3') ||
    lowerModel.includes('kimi') ||
    lowerModel.includes('minimax') ||
    lowerModel.includes('glm-') ||
    lowerModel.includes('step-');

  const nextRules = [...prevState.learnedRules];
  const candidateRule = trade.memoryRuleLearned?.trim();
  if (
    candidateRule &&
    candidateRule.length >= 12 &&
    !nextRules.some((r) => r.toLowerCase() === candidateRule.toLowerCase())
  ) {
    nextRules.unshift(candidateRule);
  } else if (!won && lvl >= 2 && trade.lesson) {
    const autoRule = `${regime} L${lvl} guard: ${trade.lesson}`.slice(0, 160);
    if (!nextRules.includes(autoRule)) {
      nextRules.unshift(autoRule);
    }
  }

  return {
    ...prevState,
    totalTrades: prevState.totalTrades + 1,
    wins: prevState.wins + (won ? 1 : 0),
    losses: prevState.losses + (won ? 0 : 1),
    jackpots: prevState.jackpots + (trade.outcome === 'JACKPOT' ? 1 : 0),
    l1Wins: prevState.l1Wins + (won && lvl === 1 ? 1 : 0),
    l2Wins: prevState.l2Wins + (won && lvl === 2 ? 1 : 0),
    l3Wins: prevState.l3Wins + (won && lvl === 3 ? 1 : 0),
    l4Wins: (prevState.l4Wins || 0) + (won && lvl === 4 ? 1 : 0),
    l5Wins: (prevState.l5Wins || 0) + (won && lvl >= 5 ? 1 : 0),
    lossesOverL3: prevState.lossesOverL3 + (!won && lvl >= 3 ? 1 : 0),
    gpt61Total: prevState.gpt61Total + (isGpt61 ? 1 : 0),
    gpt61Wins: prevState.gpt61Wins + (isGpt61 && won ? 1 : 0),
    geminiTotal: prevState.geminiTotal + (isGemini ? 1 : 0),
    geminiWins: prevState.geminiWins + (isGemini && won ? 1 : 0),
    nvidiaTotal: (prevState.nvidiaTotal || 0) + (isNvidia ? 1 : 0),
    nvidiaWins: (prevState.nvidiaWins || 0) + (isNvidia && won ? 1 : 0),
    byRegime: {
      ...prevState.byRegime,
      [regime]: {
        wins: nextRegWins,
        jackpots: prevReg.jackpots + (trade.outcome === 'JACKPOT' ? 1 : 0),
        losses: prevReg.losses + (won ? 0 : 1),
        total: nextRegTotal,
        winRatePct: Math.round((nextRegWins / nextRegTotal) * 1000) / 10,
      },
    },
    learnedRules: nextRules.slice(0, 24),
    recentTrades: [fullRecord, ...prevState.recentTrades].slice(0, 1500),
  };
}

/**
 * Formats complete A-to-Z memory into a structured briefing for gpt-6.1-sol / Gemini.
 */
export function buildAiBrainPromptContext(
  brain: ModeAiBrainState,
  lastDrawnNum: number
): string {
  const streakLine =
    brain.streakStats.length > 0
      ? brain.streakStats
          .map((s) => `${s.bucket}:Cont=${s.continuePct}% (${s.continueCount}/${s.total})`)
          .join(' | ')
      : '3x+:Follow s0';

  const topGramsText =
    brain.topGrams.length > 0
      ? brain.topGrams
          .slice(0, 12)
          .map((g) => `${g.pattern}->${g.favored}(${g.winRatePct}%,n=${g.total})`)
          .join(', ')
      : 'N/A';

  const digitTrans = brain.digitHotTransitions[String(lastDrawnNum)] || [];
  const digitText =
    digitTrans.length > 0
      ? digitTrans.map((d) => `${d.digit}(${d.pct}%)`).join(', ')
      : 'Uniform';

  const regimeLines = Object.entries(brain.byRegime)
    .filter(([, r]) => r.total > 0)
    .map(([reg, r]) => `${reg}: ${r.wins}/${r.total} (${r.winRatePct}%, 9X=${r.jackpots})`)
    .join(' | ');

  const settledCycles =
    brain.l1Wins + brain.l2Wins + brain.l3Wins + (brain.l4Wins || 0) + (brain.l5Wins || 0) + brain.lossesOverL3;
  const u2Pct =
    settledCycles > 0 ? Math.round(((brain.l1Wins + brain.l2Wins) / settledCycles) * 100) : 0;
  const u3Pct =
    settledCycles > 0
      ? Math.round(((brain.l1Wins + brain.l2Wins + brain.l3Wins) / settledCycles) * 100)
      : 0;

  const recentTradesText =
    brain.recentTrades.length > 0
      ? brain.recentTrades
          .slice(0, 20)
          .map(
            (t) =>
              `#${t.period.slice(-5)} [L${t.level} ${t.regime} ${t.modelUsed}] Call=${t.predictedSize}(9X:${t.predictedDigit ?? '-'}) -> Actual=${t.actualSize}(${t.actualNumber}) => ${t.outcome}`
          )
          .join('\n')
      : 'No live session trades settled yet — full historical bootstrap active.';

  const rulesText = brain.learnedRules.slice(0, 8).map((r, i) => `${i + 1}. ${r}`).join('\n');

  return `A-TO-Z AI BRAIN MEMORY (${brain.bootstrapDrawsCount} Historical Bootstrap Rounds + ${brain.totalTrades} Live Trades):
- Empirical Streak Continuation Matrix: ${streakLine}
- High-Confidence Historical N-Gram Edges: ${topGramsText}
- Last Digit [${lastDrawnNum}] Top Empirical Next Digits: ${digitText}
- Live Commander Track Record: Wins=${brain.wins}, Losses=${brain.losses}, 9X=${brain.jackpots}, U2=${u2Pct}%, U3=${u3Pct}%${
    (brain.nvidiaTotal || 0) > 0
      ? `, NVIDIA-NIM=${Math.round(((brain.nvidiaWins || 0) / (brain.nvidiaTotal || 1)) * 100)}% (${brain.nvidiaWins || 0}/${brain.nvidiaTotal})`
      : ''
  }${
    brain.geminiTotal > 0
      ? `, GEMINI=${Math.round((brain.geminiWins / brain.geminiTotal) * 100)}% (${brain.geminiWins}/${brain.geminiTotal})`
      : ''
  }${
    brain.gpt61Total > 0
      ? `, GPT-6.1-SOL=${Math.round((brain.gpt61Wins / brain.gpt61Total) * 100)}% (${brain.gpt61Wins}/${brain.gpt61Total})`
      : ''
  }
- Regime Performance Ledger: ${regimeLines || 'Calibrating'}
- Persistent Learned Strategic Rules:
${rulesText}
- Latest Settled Trade Ledger (Newest First):
${recentTradesText}`;
}

export function recordGpt61AttemptInAiBrain(
  prevState: ModeAiBrainState,
  attempt: {
    success: boolean;
    tokensUsed?: number;
    latencyMs?: number;
    httpStatus?: number | null;
    errorMessage?: string | null;
  }
): ModeAiBrainState {
  const now = Date.now();
  return {
    ...prevState,
    gpt61CallsAttempted: (prevState.gpt61CallsAttempted || 0) + 1,
    gpt61CallsSucceeded: (prevState.gpt61CallsSucceeded || 0) + (attempt.success ? 1 : 0),
    gpt61TokensUsed: (prevState.gpt61TokensUsed || 0) + Math.max(0, Number(attempt.tokensUsed) || 0),
    gpt61LastLatencyMs: typeof attempt.latencyMs === 'number' ? attempt.latencyMs : prevState.gpt61LastLatencyMs ?? null,
    gpt61LastHttpStatus: attempt.httpStatus !== undefined ? attempt.httpStatus : prevState.gpt61LastHttpStatus ?? null,
    gpt61LastError: attempt.success ? null : (attempt.errorMessage ? String(attempt.errorMessage).slice(0, 180) : prevState.gpt61LastError ?? null),
    gpt61LastCallAt: now,
    gpt61LastSuccessAt: attempt.success ? now : prevState.gpt61LastSuccessAt ?? null,
  };
}

export function recordNvidiaAttemptInAiBrain(
  prevState: ModeAiBrainState,
  attempt: {
    success: boolean;
    tokensUsed?: number;
    latencyMs?: number;
    httpStatus?: number | null;
    errorMessage?: string | null;
  }
): ModeAiBrainState {
  const now = Date.now();
  return {
    ...prevState,
    nvidiaCallsAttempted: (prevState.nvidiaCallsAttempted || 0) + 1,
    nvidiaCallsSucceeded: (prevState.nvidiaCallsSucceeded || 0) + (attempt.success ? 1 : 0),
    nvidiaTokensUsed: (prevState.nvidiaTokensUsed || 0) + Math.max(0, Number(attempt.tokensUsed) || 0),
    nvidiaLastLatencyMs:
      typeof attempt.latencyMs === 'number' ? attempt.latencyMs : prevState.nvidiaLastLatencyMs ?? null,
    nvidiaLastHttpStatus:
      attempt.httpStatus !== undefined ? attempt.httpStatus : prevState.nvidiaLastHttpStatus ?? null,
    nvidiaLastError: attempt.success
      ? null
      : attempt.errorMessage
      ? String(attempt.errorMessage).slice(0, 180)
      : prevState.nvidiaLastError ?? null,
    nvidiaLastCallAt: now,
    nvidiaLastSuccessAt: attempt.success ? now : prevState.nvidiaLastSuccessAt ?? null,
  };
}

export function recordGeminiAttemptInAiBrain(
  prevState: ModeAiBrainState,
  attempt: {
    success: boolean;
    modelUsed?: string | null;
    latencyMs?: number;
    errorMessage?: string | null;
  }
): ModeAiBrainState {
  const now = Date.now();
  return {
    ...prevState,
    geminiCallsAttempted: (prevState.geminiCallsAttempted || 0) + 1,
    geminiCallsSucceeded: (prevState.geminiCallsSucceeded || 0) + (attempt.success ? 1 : 0),
    geminiLastModel: attempt.modelUsed || prevState.geminiLastModel || 'gemini-4-hydrogen',
    geminiLastLatencyMs:
      typeof attempt.latencyMs === 'number' ? attempt.latencyMs : prevState.geminiLastLatencyMs ?? null,
    geminiLastError: attempt.success
      ? null
      : attempt.errorMessage
      ? String(attempt.errorMessage).slice(0, 180)
      : prevState.geminiLastError ?? null,
    geminiLastCallAt: now,
    geminiLastSuccessAt: attempt.success ? now : prevState.geminiLastSuccessAt ?? null,
  };
}

export function appendLearnedRulesToAiBrain(
  prevState: ModeAiBrainState,
  rules: string[]
): ModeAiBrainState {
  if (!Array.isArray(rules) || rules.length === 0) return prevState;
  const nextRules = [...prevState.learnedRules];
  for (const raw of rules) {
    const clean = String(raw || '').trim();
    if (clean.length >= 12 && !nextRules.some((r) => r.toLowerCase() === clean.toLowerCase())) {
      nextRules.unshift(clean.slice(0, 180));
    }
  }
  return {
    ...prevState,
    learnedRules: nextRules.slice(0, 28),
  };
}

