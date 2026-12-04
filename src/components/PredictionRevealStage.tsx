import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { BacktestSummary } from '../logic/backtestEngine';
import { PredictorTrendPatternResult } from '../logic/jujutsuEngine';
import { GameBall3D } from './GameBall3D';

interface PredictionRevealStageProps {
  period: string;
  prediction: 'BIG' | 'SMALL' | '---';
  singleDigit: number;
  numPair: [number, number];
  confidence: number;
  currentLevel: number;
  isK3: boolean;
  isTrx: boolean;
  rule?: string;
  backtestSummary?: BacktestSummary;
  decodeKey: string;
  isDecodingOverlayActive?: boolean;
  baseStake?: number;
  recoveryMode?: boolean;
  trendPattern?: PredictorTrendPatternResult;
  conservativeMode?: boolean;
  showDetailedTelemetry?: boolean;
  activeAiModelLabel?: string;
}

export const PredictionRevealStage: React.FC<PredictionRevealStageProps> = ({
  period,
  prediction,
  singleDigit,
  numPair,
  confidence,
  currentLevel,
  isK3,
  isTrx,
  rule,
  backtestSummary,
  isDecodingOverlayActive = false,
  baseStake = 100,
  recoveryMode = false,
  trendPattern,
  conservativeMode = false,
  showDetailedTelemetry = true,
  activeAiModelLabel,
}) => {
  const isMasked = isDecodingOverlayActive || prediction === '---';
  const mult =
    currentLevel >= 5
      ? 19.2
      : currentLevel === 4
      ? 9.2
      : currentLevel === 3
      ? 4.4
      : currentLevel === 2
      ? 2.1
      : 1.0;
  const recommendedStake = Math.round(baseStake * mult);

  return (
    <div
      data-testid="prediction-hero-card"
      className="relative rounded-[24px] bg-white border-2 border-[#111318] shadow-[5px_5px_0px_#111318] p-3.5 sm:p-4 overflow-hidden text-[#111318]"
    >
      {/* Header Row */}
      <div className="space-y-2 pb-2.5 mb-3 border-b-2 border-dashed border-[#111318]/20">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-sm sm:text-base font-black tracking-wide text-[#111318] uppercase whitespace-nowrap">
            {isMasked ? (
              <>
                <span className="sm:hidden">DECODING SIGNAL</span>
                <span className="hidden sm:inline">DECODING NEXT SIGNAL</span>
              </>
            ) : (
              <>
                <span className="sm:hidden">SURESHOT SIGNAL</span>
                <span className="hidden sm:inline">NEXT SURESHOT SIGNAL</span>
              </>
            )}
          </h2>

          <span
            className={`px-2.5 py-0.5 rounded-full font-mono text-[10px] font-black border-2 border-[#111318] whitespace-nowrap shrink-0 ${
              currentLevel >= 4
                ? 'bg-[#FF7597] text-[#111318]'
                : currentLevel === 3
                ? 'bg-[#FCA5A5] text-[#111318]'
                : currentLevel === 2
                ? 'bg-[#F8CE3B] text-[#111318]'
                : 'bg-[#4ADE80] text-[#111318]'
            }`}
          >
            {currentLevel >= 5
              ? 'L5 TITANIUM LOCK'
              : currentLevel === 4
              ? 'L4 ULTRA SHIELD'
              : currentLevel === 3
              ? 'L3 HARDLOCK'
              : currentLevel === 2
              ? 'L2 RECOVERY'
              : 'LEVEL 1'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          <span className="px-2.5 py-0.5 rounded-full bg-[#111318] text-[#F8CE3B] font-mono text-[10px] font-black whitespace-nowrap shrink-0">
            {activeAiModelLabel || (isK3 ? 'K3 LIVE' : isTrx ? 'TRX LIVE' : '34-ALGO ORACLE')}
          </span>
          {(recoveryMode || backtestSummary?.recoveryModeActive || rule?.includes('RECOVERY MODE')) && (
            <span
              data-testid="prediction-recovery-badge"
              className="px-2 py-0.5 rounded-full bg-[#FF7597] text-[#111318] font-mono text-[10px] font-black border border-[#111318] whitespace-nowrap shrink-0"
            >
              RECOVERY SHIFT
            </span>
          )}
          {(conservativeMode || rule?.includes('CONSERVATIVE SHIELD')) && (
            <span
              data-testid="prediction-conservative-badge"
              className="px-2 py-0.5 rounded-full bg-[#F8CE3B] text-[#111318] font-mono text-[10px] font-black border border-[#111318] whitespace-nowrap shrink-0"
            >
              CONSERVATIVE SHIELD
            </span>
          )}
          {trendPattern && trendPattern.pattern !== 'NEUTRAL' && (
            <span className="px-2 py-0.5 rounded-full bg-[#D8B4FE] text-[#111318] font-mono text-[10px] font-black border border-[#111318] whitespace-nowrap shrink-0">
              {trendPattern.pattern}
            </span>
          )}
          {backtestSummary?.highWinVerification && (
            <span
              data-testid="high-win-verified-badge"
              className={`px-2 py-0.5 rounded-full font-mono text-[10px] font-black border border-[#111318] whitespace-nowrap shrink-0 ${
                backtestSummary.highWinVerification.verifiedTier === 'HIGH_WIN_LOCK'
                  ? 'bg-[#4ADE80] text-[#111318]'
                  : backtestSummary.highWinVerification.verifiedTier === 'VERIFIED_EDGE'
                  ? 'bg-[#38BDF8] text-[#111318]'
                  : 'bg-[#F8CE3B] text-[#111318]'
              }`}
            >
              HIGH-WIN {backtestSummary.highWinVerification.highWinConsensusPct}%
            </span>
          )}
        </div>
      </div>

      {/* Masked vs Revealed Framer Motion Transition */}
      <AnimatePresence mode="wait">
        {isMasked ? (
          <motion.div
            key={`masked-${period || 'wait'}`}
            data-testid="prediction-decoding-stage"
            initial={{ opacity: 0.4, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.98, transition: { duration: 0.16 } }}
            className="rounded-2xl bg-[#FAF8F2] border-2 border-[#111318] p-4 text-center space-y-2.5"
          >
            <div className="text-[11px] font-mono text-[#111318] font-black tracking-wider uppercase">
              {prediction === '---'
                ? 'SYNCING LIVE DRAW STREAM...'
                : `DECODING PERIOD #${period.slice(-6)} · 4.0S CYBER TERMINAL ACTIVE`}
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-xl bg-[#E0F2FE] border-2 border-[#111318] p-3">
                <div className="text-[10px] font-mono font-bold text-[#111318]">TARGET SIZE</div>
                <div className="font-display text-2xl font-black text-[#111318] tracking-widest mt-1">
                  LOCKED
                </div>
              </div>
              <div className="rounded-xl bg-[#111318] border-2 border-[#111318] p-3 text-[#F8CE3B]">
                <div className="text-[10px] font-mono font-bold">9X SINGLE DIGIT</div>
                <div className="font-mono text-2xl font-black tracking-widest mt-1">
                  [?]
                </div>
              </div>
            </div>
          </motion.div>
        ) : (
          <motion.div
            key={`revealed-${period}-${prediction}-${singleDigit}`}
            data-testid="prediction-revealed-stage"
            initial={{ opacity: 0, y: 10, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          >
            <div className="grid grid-cols-2 gap-2.5">
              {/* Panel 1: BIG (Golden Yellow) / SMALL (Sky Cyan) + 3D Pair */}
              <div
                className={`rounded-2xl border-2 border-[#111318] shadow-[3px_3px_0px_#111318] p-3 text-center flex flex-col justify-between min-h-[126px] ${
                  prediction === 'BIG' ? 'bg-[#F8CE3B]' : 'bg-[#38BDF8]'
                }`}
              >
                <div className="flex items-center justify-between text-[10px] font-mono font-black text-[#111318]">
                  <span>{isK3 ? 'K3 SUM' : isTrx ? 'TRX SIZE' : 'PRED SIZE'}</span>
                  <span className="px-1.5 py-0.5 rounded bg-white/85 border border-[#111318] tabular-nums">
                    {isK3
                      ? prediction === 'BIG'
                        ? '11-18'
                        : '3-10'
                      : prediction === 'BIG'
                      ? '5,6,7,8,9'
                      : '0,1,2,3,4'}
                  </span>
                </div>

                <div
                  data-testid="prediction-size-value"
                  className="font-display text-3xl sm:text-4xl font-black tracking-tight my-1.5 text-[#111318]"
                >
                  {prediction}
                </div>

                <div className="flex flex-wrap items-center justify-center gap-1.5 text-[10px] font-mono font-bold text-[#111318] tabular-nums">
                  <span className="px-2 py-0.5 rounded-full bg-white border border-[#111318]">
                    Conf {confidence}%
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white border border-[#111318]">
                    <span>Pair</span>
                    <GameBall3D value={numPair[0]} size="xs" isK3={isK3} />
                    <GameBall3D value={numPair[1]} size="xs" isK3={isK3} />
                  </span>
                </div>
              </div>

              {/* Panel 2: SINGLE JACKPOT DIGIT (9X) WITH 3D GAME BALL */}
              <div className="relative rounded-2xl bg-[#111318] border-2 border-[#111318] shadow-[3px_3px_0px_#111318] p-3 text-center flex flex-col justify-between min-h-[126px] text-[#FAF8F2]">
                <div className="flex items-center justify-between text-[10px] font-mono">
                  <span className="text-[#F8CE3B] font-black uppercase">SINGLE JACKPOT</span>
                  <span className="px-2 py-0.5 rounded-full bg-[#F8CE3B] text-[#111318] font-black">
                    9X
                  </span>
                </div>

                <div
                  data-testid="prediction-single-digit"
                  className="flex items-center justify-center gap-2.5 my-1"
                >
                  <GameBall3D value={singleDigit} size="xl" isK3={isK3} jackpotGlow />
                  <span className="font-mono text-xl sm:text-2xl font-black text-[#F8CE3B] tabular-nums">
                    [{singleDigit}]
                  </span>
                </div>

                <div className="text-[10px] font-mono text-[#FAF8F2]/90 tabular-nums">
                  Suggested L{currentLevel} Stake: <strong className="text-[#4ADE80]">₹{recommendedStake}</strong>
                </div>
              </div>
            </div>

            {/* Concise Tab 1 Summary Strip vs Full Detailed Telemetry */}
            {backtestSummary && !showDetailedTelemetry && (
              <div className="mt-3 px-3 py-2 rounded-xl bg-[#FAF8F2] border-2 border-[#111318] flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] tabular-nums text-[#111318]">
                <span className="font-bold">
                  Pool <strong className="font-black">{backtestSummary.datasetSize} Rds</strong>
                </span>
                <span className="px-2 py-0.5 rounded-full bg-[#DCFCE7] border border-[#111318] font-black">
                  U2 Fix {backtestSummary.bestUnder2FixRate}%
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full border border-[#111318] font-black ${
                    backtestSummary.entrySignal === 'SURESHOT_LOCK'
                      ? 'bg-[#4ADE80]'
                      : backtestSummary.entrySignal === 'STRONG_ENTRY'
                      ? 'bg-[#38BDF8]'
                      : 'bg-[#F8CE3B]'
                  }`}
                >
                  {backtestSummary.entrySignal === 'SURESHOT_LOCK'
                    ? 'SURESHOT LOCK'
                    : backtestSummary.entrySignal === 'STRONG_ENTRY'
                    ? 'STRONG ENTRY'
                    : 'SPLIT WINDOW'}
                </span>
              </div>
            )}

            {backtestSummary && showDetailedTelemetry && (
              <div className="mt-3 space-y-2 font-mono text-[10px] tabular-nums">
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#FAF8F2] border-2 border-[#111318] text-[#111318] font-bold">
                  <span>
                    Pool: <strong className="font-black">{backtestSummary.datasetSize} Rds</strong>
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-[#DCFCE7] border border-[#111318]">
                    U2: <strong>{backtestSummary.bestUnder2FixRate}%</strong>
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-[#DCFCE7] border border-[#111318]">
                    U3: <strong>{backtestSummary.bestUnder3FixRate}%</strong>
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-[#E0F2FE] border border-[#111318]">
                    U5: <strong>{backtestSummary.bestUnder5FixRate}%</strong>
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-[#FEF3C7] border border-[#111318]">
                    L1: <strong>{backtestSummary.bestLevel1Accuracy}%</strong>
                  </span>
                </div>

                <div
                  className={`px-3 py-2 rounded-xl border-2 border-[#111318] flex items-center justify-between gap-2 text-[#111318] ${
                    backtestSummary.entrySignal === 'SURESHOT_LOCK'
                      ? 'bg-[#DCFCE7]'
                      : backtestSummary.entrySignal === 'STRONG_ENTRY'
                      ? 'bg-[#E0F2FE]'
                      : 'bg-[#FEF3C7]'
                  }`}
                >
                  <span className="font-black truncate">
                    {backtestSummary.entrySignal === 'SURESHOT_LOCK'
                      ? 'SURESHOT LOCK'
                      : backtestSummary.entrySignal === 'STRONG_ENTRY'
                      ? 'STRONG ENTRY'
                      : 'SPLIT WINDOW'}
                    <span className="font-semibold ml-1.5">· {backtestSummary.entryReason}</span>
                  </span>
                  <span className="shrink-0 font-black px-1.5 py-0.5 rounded bg-white border border-[#111318]">
                    {backtestSummary.executionTimeMs}ms
                  </span>
                </div>

                {backtestSummary.patternMatrix3To10 && (
                  <div className="px-3 py-2 rounded-xl bg-[#F3E8FF] border-2 border-[#111318] flex flex-wrap items-center justify-between gap-2 text-[10px] text-[#111318]">
                    <span>
                      Matrix 3–10 ({backtestSummary.patternMatrix3To10.totalCatalogTransitions} Combos):{' '}
                      <strong className="font-black">
                        L{backtestSummary.patternMatrix3To10.dominantLength} · {backtestSummary.patternMatrix3To10.archetypeTag}
                      </strong>
                    </span>
                    <span className="font-black px-2 py-0.5 rounded-full bg-white border border-[#111318]">
                      M-U2 {backtestSummary.patternMatrix3To10.estimatedU2FixRate}% · M-U3 {backtestSummary.patternMatrix3To10.estimatedU3FixRate}%
                    </span>
                  </div>
                )}

                {backtestSummary.highWinVerification && (
                  <div
                    data-testid="high-win-audit-strip"
                    className="px-3 py-2 rounded-xl bg-[#DCFCE7] border-2 border-[#111318] flex flex-wrap items-center justify-between gap-2 text-[10px] text-[#111318]"
                  >
                    <span>
                      Full Scan:{' '}
                      <strong className="font-black">
                        {backtestSummary.highWinVerification.fullHistoryRoundsAnalyzed} Rds
                      </strong>{' '}
                      ·{' '}
                      <strong className="font-black">
                        {backtestSummary.highWinVerification.qualifiedStrategiesCount}/
                        {backtestSummary.highWinVerification.strategiesEvaluated} Qualified
                      </strong>
                      {backtestSummary.highWinVerification.prunedStrategiesCount > 0 && (
                        <span className="font-semibold">
                          {' '}
                          ({backtestSummary.highWinVerification.prunedStrategiesCount} Pruned)
                        </span>
                      )}
                    </span>
                    <span className="font-black px-2 py-0.5 rounded-full bg-white border border-[#111318]">
                      {backtestSummary.highWinVerification.verifiedTier === 'HIGH_WIN_LOCK'
                        ? 'HIGH-WIN LOCK'
                        : backtestSummary.highWinVerification.verifiedTier === 'VERIFIED_EDGE'
                        ? 'VERIFIED EDGE'
                        : 'CONSERVATIVE GUARD'}{' '}
                      · {backtestSummary.highWinVerification.highWinConsensusPct}%
                    </span>
                  </div>
                )}

                {rule && (
                  <div className="flex flex-wrap items-center gap-1.5 px-2 py-1 text-[10px] text-[#111318]/80 font-bold">
                    <span className="shrink-0">Engine:</span>
                    <span className="text-[#111318] truncate">{rule}</span>
                    {rule.includes('DTR:') && (
                      <span className="shrink-0 px-1.5 py-0.5 rounded bg-[#D8B4FE] border border-[#111318] text-[#111318] font-black text-[9px] font-mono">
                        DTR ACTIVE
                      </span>
                    )}
                    {rule.includes('QD:') && (
                      <span className="shrink-0 px-1.5 py-0.5 rounded bg-[#38BDF8] border border-[#111318] text-[#111318] font-black text-[9px] font-mono">
                        QUANTUM DRIFT
                      </span>
                    )}
                    {(recoveryMode || rule.includes('RECOVERY MODE')) && (
                      <span className="shrink-0 px-1.5 py-0.5 rounded bg-[#FF7597] border border-[#111318] text-[#111318] font-black text-[9px] font-mono">
                        RECOVERY SHIFT
                      </span>
                    )}
                  </div>
                )}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
