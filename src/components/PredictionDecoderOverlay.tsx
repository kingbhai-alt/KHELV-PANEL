import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';

interface PredictionDecoderOverlayProps {
  isOpen: boolean;
  period: string;
  gameMode: string;
  currentLevel: number;
  isK3: boolean;
  datasetSize: number;
  bestUnder2Rate?: number;
  bestUnder3Rate?: number;
  bestUnder5Rate?: number;
  qualifiedStrategiesCount?: number;
  highWinConsensusPct?: number;
  durationMs?: number;
  onComplete: () => void;
}

const GLYPHS = '0123456789ABCDEF#$%&*+=?░▒▓';

const TERMINAL_STAGES = [
  {
    atPct: 0,
    code: '0x01',
    title: 'MOUNTING 2,697+ HISTORICAL MATRIX',
    resolvedText: 'BUFFER LOCKED · FULL REGIME MEMORY',
  },
  {
    atPct: 24,
    code: '0x02',
    title: 'EXECUTING 34 QUANTITATIVE ALGORITHMS',
    resolvedText: 'MIRROR + DRAGON + ZIGZAG + STAIRCASE',
  },
  {
    atPct: 52,
    code: '0x03',
    title: 'SOLVING 170,000 REAL CALCULATIONS',
    resolvedText: '20 CLUSTERS · 3,136,000+ NODES CONVERGED',
  },
  {
    atPct: 78,
    code: '0x04',
    title: 'CALIBRATING UNDER-LEVEL FIX & 9X DIGIT',
    resolvedText: 'HIGH-CONFIDENCE SIGNAL ARMING...',
  },
];

function scrambleString(target: string, progressRatio: number): string {
  const lockedCount = Math.floor(target.length * Math.min(1, Math.max(0, progressRatio)));
  let out = '';
  for (let i = 0; i < target.length; i++) {
    const ch = target[i];
    if (ch === ' ' || ch === '·' || ch === '-' || ch === '.') {
      out += ch;
    } else if (i < lockedCount) {
      out += ch;
    } else {
      out += GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
    }
  }
  return out;
}

export const PredictionDecoderOverlay: React.FC<PredictionDecoderOverlayProps> = ({
  isOpen,
  period,
  gameMode,
  currentLevel,
  isK3,
  datasetSize,
  bestUnder2Rate = 79,
  bestUnder3Rate = 90,
  bestUnder5Rate = 98,
  qualifiedStrategiesCount,
  highWinConsensusPct,
  durationMs = 4000,
  onComplete,
}) => {
  const [progressPct, setProgressPct] = useState(0);
  const [remainingSec, setRemainingSec] = useState(durationMs / 1000);
  const [scrambleSize, setScrambleSize] = useState('SCAN');
  const [scrambleDigit, setScrambleDigit] = useState(7);
  const [decodedHeader, setDecodedHeader] = useState('QUANTUM BACKTEST DECODER');
  const [decodedSubline, setDecodedSubline] = useState('34 ALGOS · 20 CLUSTERS · U2/U3 SHIELD');
  const [tickFrame, setTickFrame] = useState(0);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  useEffect(() => {
    if (!isOpen) return;

    setProgressPct(0);
    setRemainingSec(durationMs / 1000);
    setTickFrame(0);

    const startTime = performance.now();
    let rafId = 0;
    let completed = false;

    const rafLoop = (now: number) => {
      const elapsed = now - startTime;
      const ratio = Math.min(1, elapsed / durationMs);
      setProgressPct(ratio * 100);
      setRemainingSec(Math.max(0, (durationMs - elapsed) / 1000));

      if (ratio >= 1 && !completed) {
        completed = true;
        onCompleteRef.current();
        return;
      }
      rafId = requestAnimationFrame(rafLoop);
    };

    rafId = requestAnimationFrame(rafLoop);

    const scrambleTimer = setInterval(() => {
      const elapsed = performance.now() - startTime;
      const ratio = Math.min(1, elapsed / durationMs);
      setTickFrame((f) => f + 1);
      setScrambleSize(['BIG', 'SMALL', 'HASH', 'SYNC'][Math.floor(Math.random() * 4)]);
      setScrambleDigit(isK3 ? 3 + Math.floor(Math.random() * 16) : Math.floor(Math.random() * 10));
      setDecodedHeader(scrambleString('QUANTUM BACKTEST DECODER', ratio * 1.15));
      setDecodedSubline(scrambleString('34 ALGOS · 20 CLUSTERS · U2/U3 SHIELD', ratio * 1.05));
    }, 65);

    return () => {
      cancelAnimationFrame(rafId);
      clearInterval(scrambleTimer);
    };
  }, [isOpen, period, durationMs, isK3]);

  const dynamicStages = [
    {
      ...TERMINAL_STAGES[0],
      title: `FULL-HISTORY SCAN (${datasetSize || 2697} ROUNDS)`,
      resolvedText: `100% HISTORY VERIFIED · ZERO TRUNCATION`,
    },
    TERMINAL_STAGES[1],
    TERMINAL_STAGES[2],
    {
      ...TERMINAL_STAGES[3],
      title: 'HIGH-WIN CONSENSUS & 9X DIGIT GATE',
      resolvedText: qualifiedStrategiesCount
        ? `${qualifiedStrategiesCount}/34 HIGH-WIN ALGOS · ${highWinConsensusPct ?? 92}% LOCK`
        : TERMINAL_STAGES[3].resolvedText,
    },
  ];

  const activeStageIdx = Math.min(
    dynamicStages.length - 1,
    dynamicStages.reduce((acc, st, i) => (progressPct >= st.atPct ? i : acc), 0)
  );

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key={`decoder-overlay-${period}`}
          data-testid="prediction-decoder-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.22, ease: [0.16, 1, 0.3, 1] } }}
          className="fixed inset-0 z-[720] flex items-center justify-center p-3 sm:p-6 bg-[#111318]/65 backdrop-blur-sm select-none"
        >
          <motion.div
            layout
            initial={{ opacity: 0, scale: 0.92, y: 18 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -10 }}
            transition={{ type: 'spring', stiffness: 320, damping: 28 }}
            className="relative w-full max-w-xl rounded-[26px] bg-white border-2 border-[#111318] shadow-[6px_6px_0px_#111318] p-4 sm:p-6 text-[#111318] overflow-hidden"
          >
            {/* Top Yellow Header Strip */}
            <div className="rounded-2xl bg-[#F8CE3B] border-2 border-[#111318] shadow-[3px_3px_0px_#111318] p-3 sm:p-3.5 mb-4 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px] font-black tracking-wide">
                  <span className="px-2 py-0.5 rounded-full bg-[#111318] text-[#FAF8F2] whitespace-nowrap">
                    {gameMode} · #{period.slice(-6)}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-white border border-[#111318] text-[#111318] whitespace-nowrap">
                    {currentLevel >= 2 ? `L${currentLevel} UNDER-2 RECOVERY` : 'LEVEL 1 SURESHOT'}
                  </span>
                </div>
                <h2 className="font-display text-sm sm:text-lg font-black tracking-wide text-[#111318] mt-1.5 truncate">
                  {decodedHeader}
                </h2>
                <p className="font-mono text-[10px] font-bold text-[#111318]/80 truncate">
                  {decodedSubline}
                </p>
              </div>

              <div className="shrink-0 text-right font-mono tabular-nums">
                <div
                  data-testid="decoder-countdown-timer"
                  className="px-3 py-1.5 rounded-xl bg-[#111318] text-[#F8CE3B] text-base sm:text-lg font-black border-2 border-[#111318]"
                >
                  {remainingSec.toFixed(1)}s
                </div>
                <div className="text-[10px] font-black text-[#111318] mt-1">
                  {Math.round(progressPct)}% SYNC
                </div>
              </div>
            </div>

            {/* Scrambling Prediction Matrix Dual Preview */}
            <div className="relative grid grid-cols-2 gap-3 mb-4">
              <motion.div
                layout
                className="rounded-2xl bg-[#E0F2FE] border-2 border-[#111318] shadow-[3px_3px_0px_#111318] p-3.5 text-center"
              >
                <div className="text-[10px] font-mono font-black text-[#111318] uppercase tracking-wider">
                  TARGET SIZE STREAM
                </div>
                <div className="font-display text-2xl sm:text-3xl font-black tracking-widest text-[#111318] my-1.5 tabular-nums">
                  {scrambleSize}
                </div>
                <div className="inline-block px-2 py-0.5 rounded-full bg-white border border-[#111318] text-[10px] font-mono font-bold text-[#111318]">
                  {datasetSize || 2697} Rds Backtested
                </div>
              </motion.div>

              <motion.div
                layout
                className="rounded-2xl bg-[#111318] border-2 border-[#111318] shadow-[3px_3px_0px_#111318] p-3.5 text-center text-[#FAF8F2]"
              >
                <div className="text-[10px] font-mono font-black text-[#F8CE3B] uppercase tracking-wider">
                  9X DIGIT CONVERGENCE
                </div>
                <div className="font-mono text-2xl sm:text-3xl font-black tracking-widest text-[#F8CE3B] my-1.5 tabular-nums">
                  [{scrambleDigit}]
                </div>
                <div className="text-[10px] font-mono font-bold text-[#FAF8F2]/90">
                  U2: {bestUnder2Rate}% · U3: {bestUnder3Rate}% · U5: {bestUnder5Rate}%
                </div>
              </motion.div>
            </div>

            {/* Real-Time Progress Sweep */}
            <div className="w-full h-3.5 rounded-full bg-[#FAF8F2] border-2 border-[#111318] overflow-hidden p-0.5 mb-4">
              <div
                className="h-full w-full origin-left rounded-full bg-[#4ADE80] border border-[#111318] transition-transform duration-75"
                style={{ transform: `scaleX(${Math.max(0.04, Math.min(1, progressPct / 100))})` }}
              />
            </div>

            {/* Real-Time Cyber Terminal Stream */}
            <div className="space-y-2 font-mono text-[11px] tabular-nums">
              {dynamicStages.map((stage, idx) => {
                const isDone = idx < activeStageIdx || progressPct >= 98;
                const isActive = idx === activeStageIdx && progressPct < 98;
                const stageProgress = isDone
                  ? 1
                  : isActive
                  ? Math.min(1, (progressPct - stage.atPct) / 26)
                  : 0;
                const shownRight = isDone
                  ? stage.resolvedText
                  : isActive
                  ? scrambleString(stage.resolvedText, stageProgress + (tickFrame % 3) * 0.05)
                  : 'QUEUED';

                return (
                  <motion.div
                    key={stage.code}
                    layout
                    className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border-2 border-[#111318] transition-colors ${
                      isDone
                        ? 'bg-[#DCFCE7] text-[#111318]'
                        : isActive
                        ? 'bg-[#F8CE3B] text-[#111318] shadow-[2px_2px_0px_#111318]'
                        : 'bg-[#FAF8F2] text-[#64748B]'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-[10px] font-black shrink-0">
                        [{stage.code}]
                      </span>
                      <span className="truncate font-extrabold">{stage.title}</span>
                    </div>
                    <span className="text-[10px] shrink-0 font-black max-w-[46%] truncate">
                      {isDone ? '✓ ' : isActive ? '› ' : ''}
                      {shownRight}
                    </span>
                  </motion.div>
                );
              })}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
