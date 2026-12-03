import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { BrandLogo } from './BrandLogo';

interface HackerBootSequenceProps {
  durationMs?: number;
  onComplete: () => void;
}

const BOOT_STAGES = [
  'KHELV QUANTUM KERNEL ONLINE · VERIFYING MATRIX',
  'MOUNTING 2,697+ HISTORICAL DRAWS & 34 ALGORITHMS',
  'ARMING 4,080 LENGTH 3–10 PATTERNS & DTR SHIELD',
  '20 CONSENSUS CLUSTERS SYNCHRONIZED · ACCESS READY',
];

export const HackerBootSequence: React.FC<HackerBootSequenceProps> = ({
  durationMs = 10000,
  onComplete,
}) => {
  const completedRef = useRef(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const [progress, setProgress] = useState(0);
  const [remainingSec, setRemainingSec] = useState(durationMs / 1000);

  const handleEnterNow = () => {
    if (!completedRef.current) {
      completedRef.current = true;
      onCompleteRef.current();
    }
  };

  useEffect(() => {
    const startTime = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const pct = Math.min(100, (elapsed / durationMs) * 100);
      const rem = Math.max(0, (durationMs - elapsed) / 1000);
      setProgress(pct);
      setRemainingSec(rem);

      if (elapsed >= durationMs) {
        handleEnterNow();
        return;
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [durationMs]);

  const stageIdx = Math.min(
    BOOT_STAGES.length - 1,
    Math.floor((progress / 100) * BOOT_STAGES.length)
  );

  return (
    <div
      data-testid="hacker-boot-sequence"
      className="fixed inset-0 z-[1200] nb-canvas text-[#111318] flex items-center justify-center p-4 sm:p-6 overflow-y-auto select-none"
    >
      <motion.div
        initial={{ opacity: 0, y: 16, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 w-full max-w-md flex flex-col gap-3.5"
      >
        {/* Top Golden Yellow Banner */}
        <div className="rounded-[22px] bg-[#F8CE3B] border-2 border-[#111318] shadow-[4px_4px_0px_#111318] px-4 py-3 flex items-center gap-3">
          <div className="w-12 h-12 rounded-full border-2 border-[#111318] bg-[#111318] overflow-hidden shrink-0 flex items-center justify-center">
            <BrandLogo alt="KHELV GAME PENEL" className="w-full h-full rounded-full" />
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="font-display text-lg sm:text-xl font-black tracking-tight text-[#111318] leading-tight truncate">
              KHELV GAME PENEL
            </h1>
            <span className="inline-flex items-center gap-1.5 mt-1 px-2.5 py-0.5 rounded-full bg-[#111318] text-[#F8CE3B] font-mono text-[10px] font-extrabold tracking-wider">
              ⚡ QUANTUM CORE BOOT
            </span>
          </div>
        </div>

        {/* Split Black + Yellow Hero Boot Panel */}
        <div className="rounded-[22px] border-2 border-[#111318] shadow-[4px_4px_0px_#111318] overflow-hidden bg-[#F8CE3B] flex items-stretch">
          <div
            className="w-[40%] bg-[#111318] p-4 flex flex-col items-center justify-center shrink-0"
            style={{ clipPath: 'polygon(0 0, 86% 0, 100% 50%, 86% 100%, 0 100%)' }}
          >
            <div className="relative w-16 h-16 flex items-center justify-center">
              <div className="absolute inset-0 rounded-2xl border-2 border-[#F8CE3B]/70 animate-spin-slow" />
              <BrandLogo
                alt="KHELV GAME PENEL"
                className="relative w-12 h-12 rounded-xl border-2 border-[#F8CE3B]"
              />
            </div>
          </div>
          <div className="flex-1 p-4 flex flex-col justify-center">
            <div className="font-display text-xl font-black tracking-tight text-[#111318] leading-none">
              ARMING ENGINE
            </div>
            <div className="font-display text-xs font-extrabold text-[#111318] mt-1">
              34-ALGO HIGH-WIN MATRIX
            </div>
            <div className="h-[2px] w-full bg-[#111318] my-2" />
            <div className="font-mono text-[10px] font-black text-[#111318] uppercase tracking-wide">
              UNDER-2/3 RECOVERY ACTIVE
            </div>
          </div>
        </div>

        {/* White Progress Card */}
        <div className="w-full rounded-[24px] bg-white border-2 border-[#111318] shadow-[4px_4px_0px_#111318] p-4 sm:p-5 text-left space-y-3">
          <div className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
            <span className="text-[#111318] font-extrabold truncate">
              &gt;_ {BOOT_STAGES[stageIdx]}
            </span>
            <span
              data-testid="boot-countdown"
              className="px-2 py-0.5 rounded-full bg-[#F8CE3B] border-2 border-[#111318] text-[#111318] font-black shrink-0"
            >
              {Math.round(progress)}%
            </span>
          </div>

          <div className="w-full h-4 rounded-full bg-[#FAF8F2] border-2 border-[#111318] overflow-hidden p-0.5">
            <div
              className="h-full rounded-full bg-[#4ADE80] border border-[#111318] transition-[width] duration-75"
              style={{ width: `${Math.max(4, progress)}%` }}
            />
          </div>

          <div className="flex items-center justify-between text-[11px] font-mono pt-0.5 tabular-nums">
            <span className="px-2 py-0.5 rounded-md bg-[#FAF8F2] border border-[#111318] text-[#111318] font-black">
              2,697+ ROUNDS · 4,080 MATRIX
            </span>
            <span className="text-[#111318] font-black">
              AUTO IN {remainingSec.toFixed(1)}S
            </span>
          </div>
        </div>

        {/* Primary Enter System Button */}
        <button
          type="button"
          data-testid="enter-system-btn"
          onClick={handleEnterNow}
          className="w-full min-h-[52px] py-3.5 px-6 rounded-2xl bg-[#4ADE80] hover:bg-[#3BD070] nb-btn text-[#111318] font-display font-black text-sm tracking-[0.12em] uppercase cursor-pointer"
        >
          ENTER SYSTEM NOW &rarr;
        </button>
      </motion.div>
    </div>
  );
};
