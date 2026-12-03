import React, { useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { HistoryLogRow } from '../services/lotteryService';
import { GameBall3D } from './GameBall3D';

interface CelebrationPopupProps {
  result: HistoryLogRow | null;
  baseStake?: number;
  isK3?: boolean;
  onClose: () => void;
}

const AUTO_DISMISS_MS = 2800;

export const CelebrationPopup: React.FC<CelebrationPopupProps> = ({
  result,
  baseStake = 100,
  isK3 = false,
  onClose,
}) => {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const resultKey = result ? `${result.period}-${result.outcome}-${result.number}` : '';

  // Auto-dismiss reliably after 2.8s without tapping (unaffected by parent 500ms timer ticks)
  useEffect(() => {
    if (!resultKey) return;
    const timer = setTimeout(() => {
      onCloseRef.current();
    }, AUTO_DISMISS_MS);
    return () => clearTimeout(timer);
  }, [resultKey]);

  const isJackpot = result?.outcome === 'JACKPOT' || Boolean(result?.isSingleHit);
  const isWin = result?.outcome === 'WIN' || isJackpot;
  const lvl = result?.level || 1;
  const mult =
    lvl >= 5 ? 19.2 : lvl === 4 ? 9.2 : lvl === 3 ? 4.4 : lvl === 2 ? 2.1 : 1.0;
  const stake = Math.round(baseStake * mult);
  const estPnl = result
    ? isJackpot
      ? Math.round(stake * 1.96)
      : isWin
      ? Math.round(stake * 0.96)
      : -stake
    : 0;

  return (
    <AnimatePresence>
      {result && (
        <motion.div
          key={`outcome-${result.period}-${result.outcome}`}
          data-testid="outcome-celebration-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.25 } }}
          onClick={onClose}
          className="fixed inset-0 z-[780] flex items-center justify-center p-4 bg-[#111318]/65 backdrop-blur-sm cursor-pointer select-none overflow-hidden"
        >
          {/* Animated Shockwave Ring */}
          <motion.div
            initial={{ scale: 0.55, opacity: 0.85 }}
            animate={{ scale: 2.3, opacity: 0 }}
            transition={{ duration: 1.25, ease: [0.16, 1, 0.3, 1] }}
            className={`absolute w-56 h-56 rounded-full border-4 pointer-events-none ${
              isJackpot
                ? 'border-[#F8CE3B]'
                : isWin
                ? 'border-[#4ADE80]'
                : 'border-[#FF7597]'
            }`}
          />

          {/* Win & 9X Jackpot Confetti Shards */}
          {isWin && (
            <div className="absolute inset-0 overflow-hidden pointer-events-none">
              {Array.from({ length: isJackpot ? 32 : 20 }).map((_, i) => (
                <i
                  key={i}
                  className={`absolute rounded-sm border border-[#111318] ${
                    isJackpot
                      ? i % 2 === 0
                        ? 'w-3 h-5 bg-[#F8CE3B]'
                        : 'w-2.5 h-4 bg-[#38BDF8]'
                      : i % 2 === 0
                      ? 'w-2.5 h-4 bg-[#4ADE80]'
                      : 'w-2.5 h-3.5 bg-[#F8CE3B]'
                  }`}
                  style={{
                    left: `${(i * (isJackpot ? 3.1 : 4.8) + 2).toFixed(1)}%`,
                    top: '-6%',
                    animation: `particleFall 3s cubic-bezier(0.2, 0.7, 0.2, 1) both`,
                    animationDelay: `${((i % 7) * 0.1).toFixed(2)}s`,
                    ['--drift' as any]: `${((i % 2 === 0 ? 1 : -1) * 32).toFixed(0)}px`,
                  }}
                />
              ))}
            </div>
          )}

          {/* Neo-Brutalist Outcome Card */}
          <motion.div
            layout
            initial={{ opacity: 0, scale: 0.84, y: 26 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.92, y: -14 }}
            transition={{ type: 'spring', stiffness: 360, damping: 24 }}
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-sm p-6 sm:p-7 rounded-[28px] text-center bg-white border-2 border-[#111318] shadow-[6px_6px_0px_#111318] text-[#111318]"
          >
            {/* Floating Emblem */}
            <motion.div
              initial={{ scale: 0.5, rotate: -14 }}
              animate={{ scale: 1, rotate: 0 }}
              transition={{ type: 'spring', stiffness: 420, damping: 18, delay: 0.06 }}
              className={`w-20 h-20 mx-auto -mt-14 mb-4 rounded-3xl flex items-center justify-center font-display text-2xl sm:text-3xl font-black border-2 border-[#111318] shadow-[4px_4px_0px_#111318] text-[#111318] ${
                isJackpot
                  ? 'bg-[#F8CE3B]'
                  : isWin
                  ? 'bg-[#4ADE80]'
                  : 'bg-[#FF7597]'
              }`}
            >
              {isJackpot ? '9X' : isWin ? `L${lvl}` : 'FIX'}
            </motion.div>

            {/* Title */}
            <h2 className="font-display text-2xl sm:text-3xl font-black tracking-tight text-[#111318]">
              {isJackpot
                ? '9X JACKPOT HIT!'
                : isWin
                ? lvl <= 2
                  ? 'UNDER-2 WIN HIT!'
                  : lvl === 3
                  ? 'L3 FIX CONFIRMED!'
                  : `L${lvl} SHIELD SAVED!`
                : lvl >= 5
                ? 'SHIELD CYCLE RESET'
                : `ARMING L${lvl + 1} FIX`}
            </h2>

            <p className="mt-1.5 text-xs font-mono font-bold text-[#111318]/80 tabular-nums">
              Period <span className="font-black text-[#111318]">#{result.period.slice(-6)}</span> ·{' '}
              <span
                className={`px-2 py-0.5 rounded-full border border-[#111318] font-black ${
                  estPnl >= 0 ? 'bg-[#DCFCE7] text-[#111318]' : 'bg-[#FFE4EA] text-[#111318]'
                }`}
              >
                {estPnl >= 0 ? '+' : '-'}₹{Math.abs(estPnl)}
              </span>
            </p>

            {/* Comparison Grid */}
            <div className="grid grid-cols-2 gap-2.5 my-4 font-mono tabular-nums">
              <div className="bg-[#FAF8F2] p-3 rounded-2xl border-2 border-[#111318]">
                <div className="text-[10px] font-bold text-[#111318]/70 uppercase tracking-wider mb-1.5">
                  Predicted
                </div>
                <span
                  className={`inline-block px-3 py-1 rounded-full border-2 border-[#111318] text-sm font-black text-[#111318] ${
                    result.pred === 'BIG' ? 'bg-[#F8CE3B]' : 'bg-[#38BDF8]'
                  }`}
                >
                  {result.pred}
                  {result.singleJackpotDigit !== undefined ? ` [${result.singleJackpotDigit}]` : ''}
                </span>
              </div>

              <div className="bg-[#FAF8F2] p-3 rounded-2xl border-2 border-[#111318] flex flex-col items-center justify-center">
                <div className="text-[10px] font-bold text-[#111318]/70 uppercase tracking-wider mb-1">
                  Official Draw
                </div>
                <div className="flex items-center justify-center gap-2">
                  <GameBall3D
                    value={Number(result.number) || 0}
                    size="md"
                    isK3={isK3}
                    jackpotGlow={isJackpot}
                  />
                  <span className="text-sm font-black text-[#111318]">{result.result}</span>
                </div>
              </div>
            </div>

            <div
              className={`inline-block px-4 py-1.5 rounded-full font-mono font-black text-xs tracking-wider uppercase border-2 border-[#111318] text-[#111318] ${
                isJackpot
                  ? 'bg-[#F8CE3B]'
                  : isWin
                  ? 'bg-[#4ADE80]'
                  : 'bg-[#FF7597]'
              }`}
            >
              {isJackpot
                ? '9X SINGLE DIGIT + SIZE LOCK'
                : isWin
                ? `LEVEL ${lvl} UNDER-LIMIT WIN`
                : 'REGIME ORACLE RECALIBRATING'}
            </div>

            {/* Auto-dismiss countdown sweep bar */}
            <div className="mt-4 w-full h-2 rounded-full bg-[#FAF8F2] border border-[#111318] overflow-hidden">
              <motion.div
                key={`bar-${resultKey}`}
                initial={{ scaleX: 1 }}
                animate={{ scaleX: 0 }}
                transition={{ duration: AUTO_DISMISS_MS / 1000, ease: 'linear' }}
                className={`h-full w-full origin-left ${
                  isJackpot
                    ? 'bg-[#F8CE3B]'
                    : isWin
                    ? 'bg-[#4ADE80]'
                    : 'bg-[#FF7597]'
                }`}
              />
            </div>

            <button
              type="button"
              onClick={onClose}
              className="mt-3 w-full min-h-[42px] py-2.5 rounded-xl text-xs font-display font-black uppercase tracking-wider text-[#111318] bg-[#FAF8F2] hover:bg-[#F8CE3B] nb-btn cursor-pointer"
            >
              Auto-Closing · Tap to Skip
            </button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
