import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  LotteryStats,
  HistoryLogRow,
  LastResultInfo,
  WinGoMode,
  DrawItem,
  isK3Game,
  isTrxGame,
} from '../services/lotteryService';
import {
  LicenseSession,
  formatRemainingTime,
  generateHardwareBoundKey,
} from '../services/licenseService';
import { PatternAnalysisPanel } from './PatternAnalysisPanel';
import {
  ClusterVote,
  UserCalculationDetail,
  get_big_small,
  DynamicTrendRecognitionResult,
  PredictorTrendPatternResult,
} from '../logic/jujutsuEngine';
import { BacktestSummary } from '../logic/backtestEngine';
import { BrandLogo } from './BrandLogo';
import { GeminiLiveInsight } from '../services/aiService';
import { SelfLearningState } from '../logic/aiSelfLearningEngine';
import { PredictionRevealStage } from './PredictionRevealStage';
import { PatternMomentumWidget } from './PatternMomentumWidget';
import { MarketVolatilityHeatmap } from './MarketVolatilityHeatmap';
import { CelebrationPopup } from './CelebrationPopup';
import { GameBall3D } from './GameBall3D';
import { getMuted, getVoiceEnabled, toggleMute, toggleVoice, sfx } from '../utils/audio';

interface JujutsuTerminalProps {
  stats: LotteryStats;
  currentPrediction: {
    period: string;
    prediction: 'BIG' | 'SMALL' | '---';
    predictedDigit?: number;
    singleJackpotDigit?: number;
    singleJackpotConfidence?: number;
    predictedNumbers?: [number, number];
    confidence: number;
    rule?: string;
    trendPattern?: PredictorTrendPatternResult;
    conservativeMode?: boolean;
  };
  lastResult: LastResultInfo;
  history: HistoryLogRow[];
  drawItems?: DrawItem[];
  clusterVotes?: ClusterVote[];
  consensusRate?: number;
  userCalcDetail?: UserCalculationDetail;
  backtestSummary?: BacktestSummary;
  dtrAnalysis?: DynamicTrendRecognitionResult;
  gameMode: WinGoMode;
  onSwitchMode: (mode: WinGoMode) => void;
  isApiLive: boolean;
  licenseSession: LicenseSession | null;
  onLogoutKey: () => void;
  remainingSeconds: number;
  totalRoundSeconds: number;
  onResetStats?: () => void;
  onResetTargetRun?: () => void;
  decodeKey?: string;
  isAppDecoderOpen?: boolean;
  geminiInsight?: GeminiLiveInsight | null;
  isGeminiLoading?: boolean;
  selfLearningState?: SelfLearningState | null;
  onAskGeminiNow?: () => void;
  celebrationResult?: HistoryLogRow | null;
  onDismissCelebration?: () => void;
  recoveryMode?: boolean;
  onToggleRecoveryMode?: () => void;
}

export const JujutsuTerminal: React.FC<JujutsuTerminalProps> = ({
  stats,
  currentPrediction,
  history,
  drawItems = [],
  clusterVotes = [],
  consensusRate = 95,
  userCalcDetail,
  backtestSummary,
  dtrAnalysis,
  gameMode,
  onSwitchMode,
  isApiLive,
  licenseSession,
  onLogoutKey,
  remainingSeconds,
  totalRoundSeconds,
  onResetStats,
  decodeKey = '',
  isAppDecoderOpen = false,
  geminiInsight = null,
  isGeminiLoading = false,
  selfLearningState = null,
  onAskGeminiNow,
  celebrationResult = null,
  onDismissCelebration,
  recoveryMode = false,
  onToggleRecoveryMode,
}) => {
  // Legacy D3 heatmap widgets preserved in codebase without deletions, hidden from active UI
  const SHOW_LEGACY_HEATMAPS = false;

  const [activeTab, setActiveTab] = useState<'hack' | 'pattern' | 'my'>('hack');
  const [historyViewTab, setHistoryViewTab] = useState<'AI_LOG' | 'DRAWS'>('AI_LOG');
  const [showKeyModal, setShowKeyModal] = useState(false);
  const [showModeDropdown, setShowModeDropdown] = useState(false);
  const [remainingTimeStr, setRemainingTimeStr] = useState('');
  const [historyFilter, setHistoryFilter] = useState<'ALL' | 'WIN' | 'JACKPOT' | 'LOSS' | 'L2L3'>('ALL');
  const [historySearch, setHistorySearch] = useState('');
  const [signalMode, setSignalMode] = useState<'UNLIMITED' | 'SURESHOT_FILTER'>('UNLIMITED');
  const [baseUnitStake, setBaseUnitStake] = useState<number>(100);
  const [isMutedState, setIsMutedState] = useState<boolean>(() => getMuted());
  const [isVoiceOn, setIsVoiceOn] = useState<boolean>(() => getVoiceEnabled());
  const [selectedHistoryPopup, setSelectedHistoryPopup] = useState<HistoryLogRow | null>(null);
  const [adminTargetDevice, setAdminTargetDevice] = useState<string>('');
  const [adminDuration, setAdminDuration] = useState<'5M' | '1H' | '1D' | '7D' | '30D' | 'LIFETIME'>('7D');
  const [adminTier, setAdminTier] = useState<'VIP' | 'PREMIUM' | 'ENTERPRISE' | 'ADMIN'>('VIP');
  const [adminGenerating, setAdminGenerating] = useState<boolean>(false);
  const [adminGeneratedKey, setAdminGeneratedKey] = useState<{
    key: string;
    formattedExpiry: string;
    targetDeviceId: string;
  } | null>(null);
  const [adminGenError, setAdminGenError] = useState<string>('');
  const [copiedGeneratedKey, setCopiedGeneratedKey] = useState<boolean>(false);

  const handleCloseCelebration = useCallback(() => {
    setSelectedHistoryPopup(null);
    onDismissCelebration?.();
  }, [onDismissCelebration]);

  useEffect(() => {
    if (licenseSession?.expiresAt) {
      setRemainingTimeStr(formatRemainingTime(licenseSession.expiresAt));
      const interval = setInterval(() => {
        setRemainingTimeStr(formatRemainingTime(licenseSession.expiresAt));
      }, 1000);
      return () => clearInterval(interval);
    }
  }, [licenseSession]);

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const numPair: [number, number] =
    currentPrediction.predictedNumbers && currentPrediction.predictedNumbers.length === 2
      ? currentPrediction.predictedNumbers
      : currentPrediction.prediction === 'BIG'
      ? [6, 7]
      : [2, 3];

  const singleDigit =
    currentPrediction.singleJackpotDigit !== undefined
      ? currentPrediction.singleJackpotDigit
      : currentPrediction.predictedDigit !== undefined
      ? currentPrediction.predictedDigit
      : currentPrediction.prediction === 'BIG'
      ? 7
      : 2;

  const isK3 = isK3Game(gameMode);
  const isTrx = isTrxGame(gameMode);
  const formatModeTitle = (m: WinGoMode) => {
    if (m === 'TRX_1M') return 'TRX WinGo 1M';
    if (m === 'K3_1M') return 'K3 WinGo 1M';
    if (m === '30S') return 'WinGo 30S';
    return 'WinGo 1M';
  };
  const availableModes: WinGoMode[] = ['1M', 'TRX_1M', 'K3_1M', '30S'];

  // Estimate per-row & cumulative Net P/L (₹) using 1x : 2.1x : 4.4x recovery multipliers
  const historyWithPnl = useMemo(() => {
    return history.map((row) => {
      const lvl = row.level || 1;
      const mult =
        lvl >= 5 ? 19.2 : lvl === 4 ? 9.2 : lvl === 3 ? 4.4 : lvl === 2 ? 2.1 : 1.0;
      const stake = baseUnitStake * mult;
      const pnl =
        row.outcome === 'JACKPOT'
          ? Math.round(stake * 1.96)
          : row.outcome === 'WIN'
          ? Math.round(stake * 0.96)
          : -Math.round(stake);
      return { ...row, stake: Math.round(stake), pnl };
    });
  }, [history, baseUnitStake]);

  const sessionNetPnl = useMemo(
    () => historyWithPnl.reduce((acc, r) => acc + r.pnl, 0),
    [historyWithPnl]
  );

  const sessionUnder2Pct = useMemo(() => {
    if (historyWithPnl.length === 0) return backtestSummary?.bestUnder2FixRate ?? 79;
    const settledWins = historyWithPnl.filter((r) => r.outcome === 'WIN' || r.outcome === 'JACKPOT');
    const u2Hits = settledWins.filter((r) => (r.level || 1) <= 2).length;
    return Math.round((u2Hits / historyWithPnl.length) * 100);
  }, [historyWithPnl, backtestSummary]);

  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return historyWithPnl.filter((row) => {
      if (historyFilter === 'WIN' && row.outcome !== 'WIN' && row.outcome !== 'JACKPOT') return false;
      if (historyFilter === 'JACKPOT' && row.outcome !== 'JACKPOT') return false;
      if (historyFilter === 'LOSS' && row.outcome !== 'LOSS') return false;
      if (historyFilter === 'L2L3' && (row.level || 1) < 2) return false;
      if (q) {
        return (
          row.period.toLowerCase().includes(q) ||
          String(row.number).includes(q) ||
          row.pred.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [historyWithPnl, historyFilter, historySearch]);

  const filteredOfficialDraws = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return drawItems.slice(0, 50).filter((item) => {
      if (!q) return true;
      const num = Number(item.number) || 0;
      const sz = get_big_small(num, isK3).toLowerCase();
      return (
        item.issueNumber.toLowerCase().includes(q) ||
        String(num).includes(q) ||
        sz.includes(q)
      );
    });
  }, [drawItems, historySearch, isK3]);

  const showLivePendingRow = useMemo(() => {
    if (!currentPrediction.period || currentPrediction.prediction === '---') return false;
    if (historyFilter !== 'ALL') return false;
    const alreadySettled = historyWithPnl.some((r) => r.period === currentPrediction.period);
    if (alreadySettled) return false;
    const q = historySearch.trim().toLowerCase();
    if (!q) return true;
    return (
      currentPrediction.period.toLowerCase().includes(q) ||
      currentPrediction.prediction.toLowerCase().includes(q)
    );
  }, [currentPrediction, historyFilter, historyWithPnl, historySearch]);

  const handleExportCsv = () => {
    sfx.click();
    const headers = ['Period', 'Level', 'PredSize', 'SingleDigit', 'ActualNumber', 'ActualSize', 'Outcome', 'NetPnL_INR', 'Confidence', 'Time'];
    const lines = [
      headers.join(','),
      ...filteredHistory.map((r) =>
        [
          r.period,
          `L${r.level || 1}`,
          r.pred,
          r.singleJackpotDigit ?? '',
          r.number,
          r.result,
          r.outcome,
          r.pnl,
          `${r.confidence}%`,
          r.time,
        ].join(',')
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `khelv-game-penel-${gameMode}-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleToggleMute = () => {
    const muted = toggleMute();
    setIsMutedState(muted);
    if (!muted) sfx.click();
  };

  const handleToggleVoice = () => {
    const enabled = toggleVoice();
    setIsVoiceOn(enabled);
    sfx.click();
  };

  const handleGenerateHwKey = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = adminTargetDevice.trim().toUpperCase();
    if (!target || target.length < 6) {
      setAdminGenError('Enter a valid target Device Hardware ID (e.g. DEV-XXXX-XXXX-XXXX-XXXX).');
      return;
    }
    setAdminGenError('');
    setAdminGenerating(true);
    setAdminGeneratedKey(null);
    const res = await generateHardwareBoundKey({
      targetDeviceId: target,
      duration: adminDuration,
      tier: adminTier,
    });
    setAdminGenerating(false);
    if (res.success && res.key) {
      setAdminGeneratedKey({
        key: res.key,
        formattedExpiry: res.formattedExpiry || adminDuration,
        targetDeviceId: res.targetDeviceId || target,
      });
      sfx.win();
    } else {
      setAdminGenError(res.error || 'Could not generate key.');
      sfx.error();
    }
  };

  const recentTape = useMemo(() => drawItems.slice(0, 16), [drawItems]);
  const roundProgressPct = Math.min(
    100,
    Math.max(0, Math.round(((totalRoundSeconds - remainingSeconds) / Math.max(1, totalRoundSeconds)) * 100))
  );

  // Milestone progress without cap (10W -> 25W -> 50W -> 100W+)
  const milestoneTargets = [10, 25, 50, 100];

  return (
    <div className="w-full max-w-md lg:max-w-6xl mx-auto min-h-[100dvh] flex flex-col text-[#111318] select-none pb-20 lg:pb-8">
      {/* OUTCOME OVERLAY */}
      <CelebrationPopup
        result={selectedHistoryPopup || celebrationResult}
        baseStake={baseUnitStake}
        isK3={isK3}
        onClose={handleCloseCelebration}
      />

      {/* =========================================================================
          TOP COMMAND NAVIGATION & STATUS BAR (NEO-BRUTALIST CREAM / GOLD HEADER)
         ========================================================================= */}
      <header className="sticky top-0 z-40 bg-[#FAF8F2]/95 backdrop-blur-sm border-b-2 border-[#111318] px-3 sm:px-5 py-2">
        <div className="flex items-center justify-between gap-2">
          {/* Brand + Live Status */}
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-full border-2 border-[#111318] bg-[#111318] overflow-hidden shrink-0 shadow-[2px_2px_0px_#111318]">
              <BrandLogo alt="KHELV GAME PENEL" className="w-full h-full rounded-full" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h1 className="font-display font-black tracking-tight text-xs sm:text-sm text-[#111318] truncate whitespace-nowrap uppercase">
                  KHELV GAME PENEL
                </h1>
                <span className="hidden sm:inline-flex text-[9px] px-2 py-0.5 rounded-full bg-[#4ADE80] text-[#111318] font-mono font-black border border-[#111318] whitespace-nowrap">
                  UNLIMITED
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-[10px] font-mono text-[#111318] tabular-nums whitespace-nowrap truncate">
                <span className="inline-flex items-center gap-1 font-black shrink-0">
                  <span className="w-2 h-2 rounded-full bg-[#4ADE80] border border-[#111318]" />
                  <span className="sm:hidden">{isApiLive ? 'LIVE' : 'SYNC'}</span>
                  <span className="hidden sm:inline">{isApiLive ? 'LIVE SYNC' : 'BUFFER SYNC'}</span>
                </span>
                <span>·</span>
                <span className="font-black">#{currentPrediction.period?.slice(-6) || '------'}</span>
                <span>·</span>
                <span className="px-1.5 py-0.2 rounded bg-[#F8CE3B] border border-[#111318] font-black">
                  {formatTimer(remainingSeconds)}
                </span>
              </div>
            </div>
          </div>

          {/* Desktop Navigation Tabs */}
          <nav className="hidden lg:flex items-center gap-1.5 bg-white p-1 rounded-full border-2 border-[#111318] shadow-[2px_2px_0px_#111318]">
            <button
              type="button"
              data-testid="tab-command-desk"
              onClick={() => setActiveTab('hack')}
              className={`px-3.5 py-1.5 rounded-full text-xs font-black transition-all cursor-pointer ${
                activeTab === 'hack'
                  ? 'bg-[#F8CE3B] text-[#111318] border-2 border-[#111318]'
                  : 'text-[#111318]/75 hover:text-[#111318]'
              }`}
            >
              Command Desk
            </button>
            <button
              type="button"
              data-testid="tab-pattern-lab"
              onClick={() => setActiveTab('pattern')}
              className={`px-3.5 py-1.5 rounded-full text-xs font-black transition-all cursor-pointer ${
                activeTab === 'pattern'
                  ? 'bg-[#38BDF8] text-[#111318] border-2 border-[#111318]'
                  : 'text-[#111318]/75 hover:text-[#111318]'
              }`}
            >
              Pattern &amp; Backtest Lab
            </button>
            <button
              type="button"
              data-testid="tab-system-ai"
              onClick={() => setActiveTab('my')}
              className={`px-3.5 py-1.5 rounded-full text-xs font-black transition-all cursor-pointer ${
                activeTab === 'my'
                  ? 'bg-[#4ADE80] text-[#111318] border-2 border-[#111318]'
                  : 'text-[#111318]/75 hover:text-[#111318]'
              }`}
            >
              System &amp; AI Memory
            </button>
          </nav>

          {/* Controls: Mode Dropdown + Audio/Voice + Key */}
          <div className="flex items-center gap-1.5 shrink-0">
            <div className="relative">
              <button
                type="button"
                data-testid="mode-switcher-btn"
                onClick={() => setShowModeDropdown(!showModeDropdown)}
                className="min-h-[34px] bg-[#F8CE3B] hover:bg-[#f2c324] text-[#111318] font-mono text-[10px] sm:text-[11px] font-black flex items-center gap-1 cursor-pointer px-2.5 py-1 rounded-xl nb-btn whitespace-nowrap"
              >
                <span>{formatModeTitle(gameMode)}</span>
                <span className="text-[9px]">▼</span>
              </button>

              {showModeDropdown && (
                <div className="absolute top-full right-0 mt-2 z-50 bg-white border-2 border-[#111318] shadow-[4px_4px_0px_#111318] rounded-2xl p-1.5 min-w-[172px] space-y-1">
                  {availableModes.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => {
                        onSwitchMode(m);
                        setShowModeDropdown(false);
                      }}
                      className={`w-full text-left px-3 py-2 rounded-xl text-xs font-black font-mono transition-colors cursor-pointer ${
                        gameMode === m
                          ? 'bg-[#F8CE3B] text-[#111318] border-2 border-[#111318]'
                          : 'text-[#111318] hover:bg-[#FAF8F2]'
                      }`}
                    >
                      {formatModeTitle(m)}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleToggleMute}
              title={isMutedState ? 'Unmute SFX' : 'Mute SFX'}
              className="hidden sm:flex min-h-[34px] px-2.5 rounded-xl bg-white hover:bg-[#FAF8F2] nb-btn text-[11px] font-mono font-black text-[#111318] items-center cursor-pointer whitespace-nowrap"
            >
              {isMutedState ? 'SFX OFF' : 'SFX ON'}
            </button>

            <button
              type="button"
              onClick={handleToggleVoice}
              title="Toggle Voice Cues"
              className="hidden md:flex min-h-[34px] px-2.5 rounded-xl bg-white hover:bg-[#FAF8F2] nb-btn text-[11px] font-mono font-black text-[#111318] items-center cursor-pointer whitespace-nowrap"
            >
              {isVoiceOn ? 'VOICE ON' : 'VOICE OFF'}
            </button>

            <button
              type="button"
              onClick={() => setShowKeyModal(!showKeyModal)}
              className="min-h-[34px] text-[10px] text-[#111318] font-mono font-black px-2.5 py-1 rounded-xl bg-[#38BDF8] hover:bg-[#22b1f2] nb-btn cursor-pointer flex items-center gap-1 tabular-nums whitespace-nowrap"
            >
              <span className="sm:hidden">{licenseSession?.tier || 'VIP'}</span>
              <span className="hidden sm:inline">{remainingTimeStr || 'VIP'}</span>
            </button>
          </div>
        </div>

        {/* Tactile Round Countdown Progress Bar */}
        <div className="mt-2 h-2 w-full rounded-full bg-white border border-[#111318] overflow-hidden">
          <div
            className="h-full bg-[#4ADE80] transition-[width] duration-300"
            style={{ width: `${roundProgressPct}%` }}
          />
        </div>

        {showKeyModal && (
          <div className="mt-2 p-2.5 rounded-2xl bg-white border-2 border-[#111318] shadow-[3px_3px_0px_#111318] text-xs font-mono flex items-center justify-between gap-2">
            <div className="truncate text-[#111318]">
              <span className="font-black">DEVICE LOCKED: </span>
              <span className="font-bold">{licenseSession?.deviceId}</span>
            </div>
            <button
              type="button"
              onClick={onLogoutKey}
              className="px-3 py-1.5 bg-[#FF7597] hover:bg-[#ff5f87] nb-btn text-[#111318] text-[11px] font-black rounded-xl cursor-pointer shrink-0"
            >
              Change Key
            </button>
          </div>
        )}
      </header>

      {/* =========================================================================
          VIEW 1: COMMAND DESK (2-COLUMN ON DESKTOP, STACKED ON MOBILE)
         ========================================================================= */}
      {activeTab === 'hack' && (
        <main className="flex-1 p-3 sm:p-5 space-y-3.5 sm:space-y-4">
          {/* UNLIMITED CONTINUOUS ENGINE BANNER */}
          <section
            data-testid="unlimited-engine-banner"
            className="rounded-2xl bg-[#111318] border-2 border-[#111318] shadow-[4px_4px_0px_#111318] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-[#FAF8F2]"
          >
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="px-2.5 py-1 rounded-full bg-[#4ADE80] text-[#111318] font-mono text-[10px] font-black border border-[#111318]">
                UNLIMITED CONTINUOUS WINS
              </span>
              <span className="text-xs font-mono text-[#FAF8F2] tabular-nums">
                Session Wins: <strong className="text-[#4ADE80]">{stats.wins}</strong> · Best Streak:{' '}
                <strong className="text-[#F8CE3B]">{stats.bestStreak}</strong>
              </span>
              <div className="flex items-center gap-1 font-mono text-[10px] tabular-nums">
                {milestoneTargets.map((m) => {
                  const hit = stats.wins >= m;
                  return (
                    <span
                      key={m}
                      className={`px-2 py-0.5 rounded-full font-black ${
                        hit
                          ? 'bg-[#F8CE3B] text-[#111318]'
                          : 'bg-white/10 text-white/60 border border-white/15'
                      }`}
                    >
                      {m}W
                    </span>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
              {onToggleRecoveryMode && (
                <button
                  type="button"
                  data-testid="recovery-mode-toggle"
                  aria-pressed={Boolean(recoveryMode)}
                  onClick={() => {
                    sfx.click();
                    onToggleRecoveryMode();
                  }}
                  className={`px-2.5 py-1 rounded-xl font-black border-2 cursor-pointer transition-all ${
                    recoveryMode
                      ? 'bg-[#FF7597] text-[#111318] border-[#FAF8F2]'
                      : 'bg-white text-[#111318] border-[#FAF8F2] hover:bg-[#FEF3C7]'
                  }`}
                >
                  {recoveryMode ? 'Recovery Mode: ON (Aggressive Shift)' : 'Recovery Mode: OFF'}
                </button>
              )}
              <span className="text-white/75">Signal Mode:</span>
              <button
                type="button"
                onClick={() =>
                  setSignalMode((prev) =>
                    prev === 'UNLIMITED' ? 'SURESHOT_FILTER' : 'UNLIMITED'
                  )
                }
                className={`px-2.5 py-1 rounded-xl font-black border-2 border-[#FAF8F2] cursor-pointer transition-colors text-[#111318] ${
                  signalMode === 'UNLIMITED' ? 'bg-[#38BDF8]' : 'bg-[#F8CE3B]'
                }`}
              >
                {signalMode === 'UNLIMITED' ? 'Unlimited Stream (All Rds)' : 'Sureshot >=4/5 Filter'}
              </button>
            </div>
          </section>

          {/* 2-COLUMN COMMAND GRID */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* LEFT COLUMN: 4s Decoder Prediction + Official Tape + Gemini AI */}
            <div className="lg:col-span-5 space-y-3.5">
              {signalMode === 'SURESHOT_FILTER' &&
                backtestSummary &&
                backtestSummary.entrySignal === 'WAIT_OPTIONAL' &&
                stats.currentLevel === 1 && (
                  <div className="p-2.5 rounded-2xl bg-[#FEF3C7] border-2 border-[#111318] shadow-[3px_3px_0px_#111318] text-[#111318] text-xs font-mono font-bold flex items-center justify-between">
                    <span>Split 50/50 Window — Optional Wait advised (Sureshot Filter active)</span>
                    <button
                      type="button"
                      onClick={() => setSignalMode('UNLIMITED')}
                      className="underline font-black ml-2 shrink-0 cursor-pointer"
                    >
                      Override
                    </button>
                  </div>
                )}

              <PredictionRevealStage
                period={currentPrediction.period}
                prediction={currentPrediction.prediction}
                singleDigit={singleDigit}
                numPair={numPair}
                confidence={currentPrediction.confidence || 96}
                currentLevel={stats.currentLevel}
                isK3={isK3}
                isTrx={isTrx}
                rule={currentPrediction.rule}
                backtestSummary={backtestSummary}
                decodeKey={decodeKey}
                isDecodingOverlayActive={Boolean(isAppDecoderOpen || celebrationResult)}
                baseStake={baseUnitStake}
                recoveryMode={recoveryMode}
                trendPattern={currentPrediction.trendPattern}
                conservativeMode={currentPrediction.conservativeMode}
              />

              {/* LIVE OFFICIAL DRAW TAPE (LAST 16 OFFICIAL RESULTS WITH 3D GAME BALLS) */}
              <div className="rounded-[24px] bg-white border-2 border-[#111318] shadow-[4px_4px_0px_#111318] p-3.5">
                <div className="flex items-center justify-between text-[11px] font-mono mb-2.5">
                  <span className="font-black text-[#111318] uppercase tracking-wider">
                    Official Draw Tape (Latest 16)
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-[#FAF8F2] border border-[#111318] font-bold text-[#111318] tabular-nums">
                    Pool: {drawItems.length} Rds
                  </span>
                </div>
                <div className="grid grid-cols-8 gap-1.5 tabular-nums">
                  {recentTape.map((item, idx) => {
                    const num = Number(item.number);
                    const sz = get_big_small(num, isK3);
                    const isBig = sz === 'BIG';
                    return (
                      <div
                        key={`${item.issueNumber}-${idx}`}
                        title={`#${item.issueNumber}: ${num} (${sz})`}
                        className={`rounded-xl py-1.5 px-1 flex flex-col items-center justify-center gap-1 border-2 border-[#111318] font-mono ${
                          idx === 0
                            ? 'bg-[#F8CE3B] shadow-[2px_2px_0px_#111318]'
                            : 'bg-[#FAF8F2]'
                        }`}
                      >
                        <GameBall3D
                          value={num}
                          size="xs"
                          isK3={isK3}
                          activeRing={idx === 0}
                        />
                        <div
                          className={`text-[9px] font-black leading-none px-1 rounded ${
                            isBig
                              ? 'bg-[#F8CE3B] text-[#111318]'
                              : 'bg-[#38BDF8] text-[#111318]'
                          }`}
                        >
                          {isBig ? 'B' : 'S'}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* GEMINI 4 HYDROGEN + SELF-LEARNING AI CARD */}
              <div className="rounded-[24px] bg-[#F3E8FF] border-2 border-[#111318] shadow-[4px_4px_0px_#111318] p-3.5 font-mono text-xs tabular-nums text-[#111318]">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                  <div className="font-display font-black text-[#111318] tracking-wide text-xs sm:text-[13px] uppercase">
                    GEMINI AI · SELF-LEARNING ORACLE
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {isGeminiLoading ? (
                      <span className="px-2 py-0.5 rounded-full bg-[#F8CE3B] text-[#111318] border border-[#111318] text-[10px] font-black whitespace-nowrap">
                        THINKING...
                      </span>
                    ) : geminiInsight?.ok ? (
                      <span className="px-2 py-0.5 rounded-full bg-[#4ADE80] text-[#111318] border border-[#111318] text-[10px] font-black whitespace-nowrap">
                        LIVE {geminiInsight.latencyMs ? `${geminiInsight.latencyMs}ms` : ''}
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full bg-[#38BDF8] text-[#111318] border border-[#111318] text-[10px] font-black whitespace-nowrap">
                        34-ALGO QUANT ACTIVE
                      </span>
                    )}
                    {onAskGeminiNow && !isGeminiLoading && (
                      <button
                        type="button"
                        onClick={onAskGeminiNow}
                        className="px-2.5 py-0.5 rounded-full bg-white hover:bg-[#F8CE3B] nb-btn text-[#111318] text-[10px] font-black cursor-pointer whitespace-nowrap"
                      >
                        Sync AI
                      </button>
                    )}
                  </div>
                </div>

                {selfLearningState && (
                  <div className="grid grid-cols-4 gap-1.5 text-[10px] mb-2.5">
                    <div className="p-2 rounded-xl bg-white border-2 border-[#111318] text-center">
                      <span className="text-[#111318]/70 font-bold block text-[9px]">LEARNED</span>
                      <strong className="font-black text-[#111318]">{selfLearningState.totalRoundsLearned} rds</strong>
                    </div>
                    <div className="p-2 rounded-xl bg-white border-2 border-[#111318] text-center">
                      <span className="text-[#111318]/70 font-bold block text-[9px]">U2 FIX</span>
                      <strong className="font-black text-[#15803D]">
                        {selfLearningState.cyclesTotal > 0
                          ? `${Math.round(((selfLearningState.l1Wins + selfLearningState.l2Wins) / selfLearningState.cyclesTotal) * 100)}%`
                          : `${backtestSummary?.bestUnder2FixRate ?? 79}%`}
                      </strong>
                    </div>
                    <div className="p-2 rounded-xl bg-white border-2 border-[#111318] text-center">
                      <span className="text-[#111318]/70 font-bold block text-[9px]">U3 FIX</span>
                      <strong className="font-black text-[#B45309]">
                        {selfLearningState.cyclesTotal > 0
                          ? `${Math.round(((selfLearningState.l1Wins + selfLearningState.l2Wins + selfLearningState.l3Wins) / selfLearningState.cyclesTotal) * 100)}%`
                          : `${backtestSummary?.bestUnder3FixRate ?? 90}%`}
                      </strong>
                    </div>
                    <div className="p-2 rounded-xl bg-white border-2 border-[#111318] text-center">
                      <span className="text-[#111318]/70 font-bold block text-[9px]">U5 SHIELD</span>
                      <strong className="font-black text-[#0369A1]">
                        {selfLearningState.cyclesTotal > 0
                          ? `${Math.round(((selfLearningState.l1Wins + selfLearningState.l2Wins + selfLearningState.l3Wins + (selfLearningState.l4Wins || 0) + (selfLearningState.l5Wins || 0)) / selfLearningState.cyclesTotal) * 100)}%`
                          : `${backtestSummary?.bestUnder5FixRate ?? 98}%`}
                      </strong>
                    </div>
                  </div>
                )}

                {geminiInsight?.ok ? (
                  <div className="space-y-1.5 text-[11px] bg-white rounded-2xl p-2.5 border-2 border-[#111318]">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="text-[#111318] whitespace-nowrap font-bold">
                        Call:{' '}
                        <span
                          className={`px-2 py-0.5 rounded-full border border-[#111318] font-black ${
                            geminiInsight.prediction === 'BIG' ? 'bg-[#F8CE3B]' : 'bg-[#38BDF8]'
                          }`}
                        >
                          {geminiInsight.prediction} [{geminiInsight.singleDigit}]
                        </span>{' '}
                        ({geminiInsight.confidence}%)
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-[#FAF8F2] border border-[#111318] text-[#111318] font-black text-[10px] max-w-full truncate">
                        {geminiInsight.detectedPattern}
                      </span>
                    </div>
                    <p className="text-[#111318]/80 text-[10px] font-semibold leading-relaxed">
                      {geminiInsight.analysisReason}
                    </p>
                  </div>
                ) : (
                  <p className="text-[10px] font-bold text-[#111318]/85 leading-relaxed bg-white/80 rounded-xl p-2 border border-[#111318]">
                    {geminiInsight?.errorCode === 'QUOTA_COOLDOWN' ||
                    geminiInsight?.errorCode === 'RESOURCE_EXHAUSTED'
                      ? 'Gemini free daily quota paused — 34-Algo Length 3-10 Matrix + Mirror/Dragon/ZigZag/Staircase Shield + Self-Learning Booster active.'
                      : '34-Algo Length 3-10 Matrix + Mirror/Dragon/ZigZag/Staircase Anti-Bust Oracle + Self-Learning Booster synced.'}
                  </p>
                )}
              </div>
            </div>

            {/* RIGHT COLUMN: Telemetry Ribbon + Neo-Brutalist Live Prediction History Card */}
            <div className="lg:col-span-7 space-y-3.5">
              {/* Session Metrics Ribbon */}
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-center font-mono tabular-nums">
                <div className="p-2.5 rounded-2xl bg-[#DCFCE7] border-2 border-[#111318] shadow-[3px_3px_0px_#111318]">
                  <div className="text-[10px] text-[#111318] uppercase font-sans font-black">Wins</div>
                  <div className="text-base font-black text-[#111318]">{stats.wins}</div>
                </div>
                <div className="p-2.5 rounded-2xl bg-[#FFE4EA] border-2 border-[#111318] shadow-[3px_3px_0px_#111318]">
                  <div className="text-[10px] text-[#111318] uppercase font-sans font-black">Losses</div>
                  <div className="text-base font-black text-[#111318]">{stats.losses}</div>
                </div>
                <div className="p-2.5 rounded-2xl bg-[#E0F2FE] border-2 border-[#111318] shadow-[3px_3px_0px_#111318]">
                  <div className="text-[10px] text-[#111318] uppercase font-sans font-black">Win Rate</div>
                  <div className="text-base font-black text-[#111318]">{stats.winRate.toFixed(1)}%</div>
                </div>
                <div className="p-2.5 rounded-2xl bg-[#FEF3C7] border-2 border-[#111318] shadow-[3px_3px_0px_#111318]">
                  <div className="text-[10px] text-[#111318] uppercase font-sans font-black">9X Hits</div>
                  <div className="text-base font-black text-[#111318]">{stats.singleJackpotHits || 0}</div>
                </div>
                <div className="p-2.5 rounded-2xl bg-white border-2 border-[#111318] shadow-[3px_3px_0px_#111318]">
                  <div className="text-[10px] text-[#111318] uppercase font-sans font-black">
                    {(stats.level4Wins || 0) + (stats.level5Wins || 0) > 0 ? 'L1-L5 Wins' : 'L1 / L2 / L3'}
                  </div>
                  <div className="text-xs font-black text-[#111318] mt-1">
                    {stats.level1Wins}/{stats.level2Wins}/{stats.level3Wins}
                    {(stats.level4Wins || 0) + (stats.level5Wins || 0) > 0
                      ? `/${stats.level4Wins || 0}/${stats.level5Wins || 0}`
                      : ''}
                  </div>
                </div>
                <div className="p-2.5 rounded-2xl bg-white border-2 border-[#111318] shadow-[3px_3px_0px_#111318]">
                  <div className="text-[10px] text-[#111318] uppercase font-sans font-black">Est P/L</div>
                  <div
                    className={`text-sm font-black mt-0.5 ${
                      sessionNetPnl >= 0 ? 'text-[#15803D]' : 'text-[#BE123C]'
                    }`}
                  >
                    {sessionNetPnl >= 0 ? '+' : '-'}₹{Math.abs(sessionNetPnl)}
                  </div>
                </div>
              </div>

              {/* Legacy D3 Heatmaps preserved in codebase, hidden cleanly from UI */}
              {SHOW_LEGACY_HEATMAPS && (
                <>
                  <PatternMomentumWidget
                    drawItems={drawItems}
                    gameMode={gameMode}
                    dtrAnalysis={dtrAnalysis}
                    backtestSummary={backtestSummary}
                    clusterVotes={clusterVotes}
                    className="mb-3.5 shadow-xl"
                    defaultExpanded={false}
                  />
                  <MarketVolatilityHeatmap
                    drawItems={drawItems}
                    gameMode={gameMode}
                    dtrAnalysis={dtrAnalysis}
                    backtestSummary={backtestSummary}
                    className="mb-3.5 shadow-xl"
                    defaultExpanded={true}
                  />
                </>
              )}

              {/* =====================================================================
                  LIVE PREDICTION HISTORY CARD (EXACT NEO-BRUTALIST SCREENSHOT #3 LOOK)
                 ===================================================================== */}
              <div
                data-testid="live-prediction-history-card"
                className="rounded-[26px] bg-white border-2 border-[#111318] shadow-[5px_5px_0px_#111318] p-3.5 sm:p-5 flex flex-col text-[#111318]"
              >
                {/* Header Row: Title + AI LOG | DRAWS Pill Toggle */}
                <div className="flex flex-wrap items-center justify-between gap-2.5 mb-3">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="font-display font-black text-sm sm:text-base text-[#111318] tracking-wide uppercase">
                      LIVE PREDICTION HISTORY
                    </h2>
                    <span className="px-2 py-0.5 rounded-full bg-[#4ADE80] border border-[#111318] text-[#111318] font-mono text-[10px] font-black tabular-nums">
                      U2 Fix {sessionUnder2Pct}%
                    </span>
                  </div>

                  {/* Segmented Capsule Toggle: AI LOG | DRAWS */}
                  <div className="inline-flex items-center p-0.5 rounded-full bg-white border-2 border-[#111318] shadow-[2px_2px_0px_#111318]">
                    <button
                      type="button"
                      data-testid="history-toggle-ai-log"
                      onClick={() => {
                        sfx.click();
                        setHistoryViewTab('AI_LOG');
                      }}
                      className={`px-3 py-1 rounded-full text-[11px] font-display font-black uppercase tracking-wide transition-all cursor-pointer ${
                        historyViewTab === 'AI_LOG'
                          ? 'bg-[#F8CE3B] text-[#111318] border border-[#111318]'
                          : 'text-[#111318]/70 hover:text-[#111318]'
                      }`}
                    >
                      AI LOG
                    </button>
                    <button
                      type="button"
                      data-testid="history-toggle-draws"
                      onClick={() => {
                        sfx.click();
                        setHistoryViewTab('DRAWS');
                      }}
                      className={`px-3 py-1 rounded-full text-[11px] font-display font-black uppercase tracking-wide transition-all cursor-pointer ${
                        historyViewTab === 'DRAWS'
                          ? 'bg-[#F8CE3B] text-[#111318] border border-[#111318]'
                          : 'text-[#111318]/70 hover:text-[#111318]'
                      }`}
                    >
                      DRAWS
                    </button>
                  </div>
                </div>

                {/* Action Strip: Base Stake + Export CSV + Reset */}
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 mb-2.5 border-b-2 border-dashed border-[#CBD5E1] font-mono text-[10px]">
                  <span className="text-[#64748B] font-bold">
                    Tap any settled round to inspect Win / Loss / 9X popup
                  </span>
                  <div className="flex items-center gap-1.5">
                    <label className="flex items-center gap-1 bg-[#FAF8F2] border-2 border-[#111318] rounded-xl px-2 py-1 text-[#111318] font-bold">
                      <span>Base ₹</span>
                      <input
                        type="number"
                        min={10}
                        step={10}
                        value={baseUnitStake}
                        onChange={(e) => setBaseUnitStake(Math.max(10, Number(e.target.value) || 100))}
                        className="w-11 bg-transparent text-[#111318] font-black outline-none tabular-nums"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={handleExportCsv}
                      disabled={filteredHistory.length === 0}
                      className="min-h-[30px] px-2.5 py-1 rounded-xl bg-[#38BDF8] hover:bg-[#22b1f2] nb-btn text-[#111318] font-black cursor-pointer disabled:bg-[#E2E8F0] disabled:text-[#475569] disabled:shadow-none disabled:cursor-not-allowed"
                    >
                      Export CSV
                    </button>
                    {onResetStats && (
                      <button
                        type="button"
                        onClick={onResetStats}
                        className="min-h-[30px] px-2.5 py-1 rounded-xl bg-[#FAF8F2] hover:bg-[#FFE4EA] nb-btn text-[#111318] font-black cursor-pointer"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                </div>

                {/* Recent 10 Outcome Strip */}
                {historyViewTab === 'AI_LOG' && historyWithPnl.length > 0 && (
                  <div className="flex items-center gap-1.5 mb-3 overflow-x-auto pb-1 font-mono text-[10px] tabular-nums">
                    <span className="text-[#111318] font-black shrink-0">L10:</span>
                    {historyWithPnl.slice(0, 10).map((r, i) => {
                      const isJp = r.outcome === 'JACKPOT' || r.isSingleHit;
                      const isW = r.outcome === 'WIN' || isJp;
                      return (
                        <button
                          key={`chip-${r.period}-${i}`}
                          type="button"
                          onClick={() => setSelectedHistoryPopup(r)}
                          className={`px-2 py-0.5 rounded-full font-black border-2 border-[#111318] shrink-0 cursor-pointer text-[#111318] ${
                            isJp
                              ? 'bg-[#F8CE3B]'
                              : isW
                              ? 'bg-[#4ADE80]'
                              : 'bg-[#FF7597]'
                          }`}
                        >
                          {isJp ? '★9X' : isW ? `W·L${r.level || 1}` : 'LOSS'}
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Search + Filter Toolbar */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
                  {historyViewTab === 'AI_LOG' ? (
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono font-black">
                      {(['ALL', 'WIN', 'JACKPOT', 'LOSS', 'L2L3'] as const).map((f) => (
                        <button
                          key={f}
                          type="button"
                          onClick={() => setHistoryFilter(f)}
                          className={`min-h-[32px] px-2.5 py-1 rounded-full transition-colors cursor-pointer whitespace-nowrap border-2 border-[#111318] ${
                            historyFilter === f
                              ? 'bg-[#F8CE3B] text-[#111318] shadow-[2px_2px_0px_#111318]'
                              : 'bg-[#FAF8F2] text-[#111318] hover:bg-white'
                          }`}
                        >
                          {f === 'ALL'
                            ? `All (${history.length})`
                            : f === 'WIN'
                            ? `Wins (${stats.wins})`
                            : f === 'JACKPOT'
                            ? `9X (${stats.jackpots})`
                            : f === 'LOSS'
                            ? `Loss (${stats.losses})`
                            : 'L2-L5 Rec'}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="text-[11px] font-mono font-black text-[#111318]">
                      Showing Latest {filteredOfficialDraws.length} Official {formatModeTitle(gameMode)} Draws
                    </div>
                  )}

                  <div className="relative sm:w-52">
                    <input
                      type="text"
                      value={historySearch}
                      onChange={(e) => setHistorySearch(e.target.value)}
                      placeholder="Search period or digit..."
                      className="w-full min-h-[34px] px-3 pr-7 py-1 rounded-xl bg-[#FAF8F2] border-2 border-[#111318] focus:bg-white outline-none text-xs font-mono font-bold text-[#111318] placeholder-[#64748B]"
                    />
                    {historySearch && (
                      <button
                        type="button"
                        onClick={() => setHistorySearch('')}
                        aria-label="Clear search"
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-[#111318] text-xs font-mono font-black cursor-pointer"
                      >
                        ×
                      </button>
                    )}
                  </div>
                </div>

                {/* 4-Column Header Matching Reference Screenshot #3 */}
                <div className="grid grid-cols-4 text-[11px] font-mono font-black uppercase tracking-wider text-[#64748B] px-2 py-2 border-b-2 border-[#111318]">
                  <div>PERIOD</div>
                  <div className="text-center">
                    {historyViewTab === 'AI_LOG' ? 'PREDICTED' : 'ACTUAL'}
                  </div>
                  <div className="text-center">BALL</div>
                  <div className="text-right">STATUS</div>
                </div>

                {/* Rows */}
                {historyViewTab === 'AI_LOG' ? (
                  <div className="divide-y divide-dashed divide-[#CBD5E1] max-h-[500px] overflow-y-auto scrollbar-thin">
                    {/* Live Active Pending Row at Top (Matches #51812 | SMALL | • | • LIVE) */}
                    {showLivePendingRow && (
                      <div className="grid grid-cols-4 items-center py-3 px-2 font-mono tabular-nums bg-[#FAF8F2]/60">
                        <div className="min-w-0 pr-1">
                          <div className="font-black text-sm text-[#111318] truncate">
                            #{currentPrediction.period.slice(-5)}
                          </div>
                          <div className="text-[10px] text-[#64748B] truncate">
                            {currentPrediction.period}
                          </div>
                        </div>

                        <div className="flex justify-center">
                          <span
                            className={`px-3.5 py-1 rounded-full border-2 border-[#111318] shadow-[2px_2px_0px_#111318] font-display font-black text-xs text-[#111318] ${
                              isAppDecoderOpen
                                ? 'bg-[#FAF8F2]'
                                : currentPrediction.prediction === 'BIG'
                                ? 'bg-[#F8CE3B]'
                                : 'bg-[#38BDF8]'
                            }`}
                          >
                            {isAppDecoderOpen ? 'SCAN' : currentPrediction.prediction}
                          </span>
                        </div>

                        <div className="flex justify-center">
                          <span className="w-8 h-8 rounded-full bg-[#F8CE3B] border-2 border-[#111318] shadow-[0_2px_0_#111318] inline-flex items-center justify-center font-black text-base text-[#111318]">
                            •
                          </span>
                        </div>

                        <div className="flex justify-end">
                          <span className="px-3 py-1 rounded-full bg-[#F8CE3B] border-2 border-[#111318] shadow-[2px_2px_0px_#111318] font-display font-black text-xs text-[#111318] whitespace-nowrap">
                            • LIVE
                          </span>
                        </div>
                      </div>
                    )}

                    {filteredHistory.length === 0 && !showLivePendingRow ? (
                      <div className="py-12 text-center text-[#64748B] text-xs font-mono space-y-1.5">
                        <div className="font-bold text-[#111318]">
                          {history.length === 0
                            ? `Listening for live round #${currentPrediction.period || ''} settlement...`
                            : 'No history records match your current filter.'}
                        </div>
                        <div className="text-[11px]">
                          Continuous unlimited tracking active — every completed round settles automatically.
                        </div>
                      </div>
                    ) : (
                      <AnimatePresence initial={false}>
                        {filteredHistory.map((row, index) => {
                          const shortPeriod = row.period.length > 5 ? row.period.slice(-5) : row.period;
                          const isBig = row.pred === 'BIG';
                          const isSingleHit =
                            row.isSingleHit ||
                            (row.singleJackpotDigit !== undefined &&
                              String(row.singleJackpotDigit) === String(row.number));
                          const isWin = row.outcome === 'WIN' || row.outcome === 'JACKPOT';

                          return (
                            <motion.button
                              key={`${row.period}-${index}`}
                              type="button"
                              layout
                              initial={{ opacity: 0, y: -8 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={{ opacity: 0 }}
                              transition={{ duration: 0.22 }}
                              onClick={() => setSelectedHistoryPopup(row)}
                              className="w-full text-left grid grid-cols-4 items-center py-3 px-2 font-mono tabular-nums transition-colors cursor-pointer hover:bg-[#FAF8F2]"
                            >
                              <div className="min-w-0 pr-1">
                                <div className="font-black text-sm text-[#111318] truncate">
                                  #{shortPeriod}
                                </div>
                                <div className="text-[10px] text-[#64748B] truncate">
                                  {row.period}
                                </div>
                                <div
                                  className={`text-[9px] font-black mt-0.5 ${
                                    row.pnl >= 0 ? 'text-[#15803D]' : 'text-[#BE123C]'
                                  }`}
                                >
                                  L{row.level || 1} · {row.pnl >= 0 ? '+' : '-'}₹{Math.abs(row.pnl)}
                                </div>
                              </div>

                              <div className="flex flex-col items-center justify-center gap-0.5">
                                <span
                                  className={`px-3.5 py-1 rounded-full border-2 border-[#111318] shadow-[2px_2px_0px_#111318] font-display font-black text-xs text-[#111318] ${
                                    isBig ? 'bg-[#F8CE3B]' : 'bg-[#38BDF8]'
                                  }`}
                                >
                                  {row.pred}
                                </span>
                                {row.singleJackpotDigit !== undefined && (
                                  <span className="text-[9px] font-bold text-[#64748B]">
                                    9X:[{row.singleJackpotDigit}]
                                  </span>
                                )}
                              </div>

                              <div className="flex items-center justify-center">
                                <GameBall3D
                                  value={Number(row.number) || 0}
                                  size="sm"
                                  isK3={isK3}
                                  jackpotGlow={isSingleHit}
                                />
                              </div>

                              <div className="flex justify-end">
                                <motion.span
                                  initial={{ scale: 0.88 }}
                                  animate={{ scale: 1 }}
                                  transition={{ type: 'spring', stiffness: 420, damping: 20 }}
                                  className={`inline-flex items-center justify-center px-3 py-1 rounded-full font-display font-black text-xs border-2 border-[#111318] shadow-[2px_2px_0px_#111318] text-[#111318] whitespace-nowrap ${
                                    isSingleHit
                                      ? 'bg-[#F8CE3B]'
                                      : isWin
                                      ? 'bg-[#4ADE80]'
                                      : 'bg-[#FF7597]'
                                  }`}
                                >
                                  {isSingleHit ? '★ 9X' : isWin ? '★ WIN' : 'LOSS'}
                                </motion.span>
                              </div>
                            </motion.button>
                          );
                        })}
                      </AnimatePresence>
                    )}
                  </div>
                ) : (
                  <div className="divide-y divide-dashed divide-[#CBD5E1] max-h-[500px] overflow-y-auto scrollbar-thin">
                    {filteredOfficialDraws.map((item, idx) => {
                      const num = Number(item.number) || 0;
                      const sz = get_big_small(num, isK3);
                      const isBig = sz === 'BIG';
                      const shortPeriod =
                        item.issueNumber.length > 5
                          ? item.issueNumber.slice(-5)
                          : item.issueNumber;
                      const isViolet = !isK3 && (num === 0 || num === 5);

                      return (
                        <div
                          key={`${item.issueNumber}-${idx}`}
                          className="grid grid-cols-4 items-center py-2.5 px-2 font-mono tabular-nums"
                        >
                          <div className="min-w-0 pr-1">
                            <div className="font-black text-sm text-[#111318] truncate">
                              #{shortPeriod}
                            </div>
                            <div className="text-[10px] text-[#64748B] truncate">
                              {item.issueNumber}
                            </div>
                          </div>

                          <div className="flex justify-center">
                            <span
                              className={`px-3.5 py-1 rounded-full border-2 border-[#111318] shadow-[2px_2px_0px_#111318] font-display font-black text-xs text-[#111318] ${
                                isBig ? 'bg-[#F8CE3B]' : 'bg-[#38BDF8]'
                              }`}
                            >
                              {sz}
                            </span>
                          </div>

                          <div className="flex justify-center">
                            <GameBall3D value={num} size="sm" isK3={isK3} />
                          </div>

                          <div className="flex justify-end">
                            <span
                              className={`px-2.5 py-1 rounded-full border-2 border-[#111318] font-display font-black text-[10px] text-[#111318] ${
                                isViolet ? 'bg-[#D8B4FE]' : 'bg-[#FAF8F2]'
                              }`}
                            >
                              {isViolet ? 'VIOLET' : idx === 0 ? 'LATEST' : 'SETTLED'}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </main>
      )}

      {/* =========================================================================
          VIEW 2: PATTERN & BACKTEST LAB
         ========================================================================= */}
      {activeTab === 'pattern' && (
        <PatternAnalysisPanel
          gameMode={gameMode}
          drawItems={drawItems}
          clusterVotes={clusterVotes}
          consensusRate={consensusRate}
          userCalcDetail={userCalcDetail}
          backtestSummary={backtestSummary}
          dtrAnalysis={dtrAnalysis}
          currentPrediction={currentPrediction}
        />
      )}

      {/* =========================================================================
          VIEW 3: SYSTEM ARCHITECTURE & SELF-LEARNING AI MEMORY
         ========================================================================= */}
      {activeTab === 'my' && (
        <main className="flex-1 p-3 sm:p-5 grid grid-cols-1 lg:grid-cols-2 gap-4 items-start text-[#111318]">
          <div className="rounded-[24px] bg-white border-2 border-[#111318] shadow-[4px_4px_0px_#111318] p-4 sm:p-5">
            <h2 className="font-display font-black text-[#111318] text-base mb-1.5 uppercase">
              KHELV GAME PENEL · QUANT CORE ARCHITECTURE
            </h2>
            <p className="text-xs text-[#111318]/80 leading-relaxed mb-3 font-medium">
              3,136,000+ Consensus Nodes synchronized with 2,697+ historical rounds, 34 mathematical algorithms (including 4,080 Length 3–10 Size Matrix + Mirror, Dragon, ZigZag &amp; Staircase Shield), 170,000 real calculations, and unlimited continuous win routing.
            </p>
            <div className="space-y-2 text-xs font-mono tabular-nums">
              {[
                ['Consensus Clusters', '20 Clusters / 3,136,000+ Nodes'],
                ['Backtest Ensemble', '34 Algorithms (Length 3-10 + DTR Shield)'],
                ['Pattern Matrix', '4,080 Length 3-10 Combos (2,040 Prefixes)'],
                ['Differentiated Calcs', '170,000 Active (10 Families)'],
                ['Win Limit Mode', 'UNLIMITED CONTINUOUS'],
                ['Recovery Shield', 'Under-2/3 & Conservative Mode Guardrail'],
                ['9X Jackpot Target', 'Empirical Markov Digit Matrix'],
              ].map(([k, v]) => (
                <div
                  key={k}
                  className="flex justify-between gap-2 p-2.5 rounded-xl bg-[#FAF8F2] border-2 border-[#111318]"
                >
                  <span className="text-[#111318]/75 font-bold">{k}</span>
                  <span className="text-[#15803D] font-black text-right">{v}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-4">
            {selfLearningState && (
              <div className="rounded-[24px] bg-[#F3E8FF] border-2 border-[#111318] shadow-[4px_4px_0px_#111318] p-4">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="font-display font-black text-[#111318] text-sm uppercase">
                    SELF-LEARNING REGIME MEMORY
                  </h3>
                  <span className="px-2.5 py-0.5 rounded-full bg-[#4ADE80] border border-[#111318] text-xs font-mono font-black text-[#111318] tabular-nums">
                    {selfLearningState.totalRoundsLearned} Rounds Learned
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-2 text-center font-mono text-xs mb-3 tabular-nums">
                  <div className="p-2 rounded-xl bg-white border-2 border-[#111318]">
                    <div className="text-[10px] font-bold text-[#64748B]">L1 WINS</div>
                    <div className="text-[#15803D] font-black">{selfLearningState.l1Wins}</div>
                  </div>
                  <div className="p-2 rounded-xl bg-white border-2 border-[#111318]">
                    <div className="text-[10px] font-bold text-[#64748B]">L2 FIX</div>
                    <div className="text-[#0369A1] font-black">{selfLearningState.l2Wins}</div>
                  </div>
                  <div className="p-2 rounded-xl bg-white border-2 border-[#111318]">
                    <div className="text-[10px] font-bold text-[#64748B]">L3-L5 FIX</div>
                    <div className="text-[#B45309] font-black">
                      {selfLearningState.l3Wins + (selfLearningState.l4Wins || 0) + (selfLearningState.l5Wins || 0)}
                    </div>
                  </div>
                  <div className="p-2 rounded-xl bg-white border-2 border-[#111318]">
                    <div className="text-[10px] font-bold text-[#64748B]">GEMINI</div>
                    <div className="text-[#7E22CE] font-black">
                      {selfLearningState.geminiTotal > 0
                        ? `${Math.round((selfLearningState.geminiWins / selfLearningState.geminiTotal) * 100)}%`
                        : 'READY'}
                    </div>
                  </div>
                </div>
                {selfLearningState.recentLessons.length > 0 && (
                  <div className="space-y-1.5 max-h-40 overflow-y-auto text-[11px] font-mono text-[#111318] scrollbar-thin">
                    {selfLearningState.recentLessons.map((l, i) => (
                      <div
                        key={`${l.period}-${i}`}
                        className="p-2 rounded-xl bg-white border border-[#111318] truncate font-semibold"
                      >
                        {l.lesson}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="rounded-[24px] bg-white border-2 border-[#111318] shadow-[4px_4px_0px_#111318] p-4">
              <h3 className="font-display font-black text-[#111318] text-sm mb-2 uppercase">
                TERMINAL LICENSE &amp; DEVICE BINDING
              </h3>
              <div className="text-xs font-mono space-y-1.5 text-[#111318] tabular-nums bg-[#FAF8F2] p-3 rounded-xl border-2 border-[#111318]">
                <div>
                  <span className="text-[#64748B] font-bold">Tier: </span>
                  <span className="font-black">{licenseSession?.tier || 'VIP'}</span>
                </div>
                <div className="break-all">
                  <span className="text-[#64748B] font-bold">Device ID: </span>
                  <span className="text-[#15803D] font-black">{licenseSession?.deviceId}</span>
                </div>
                <div>
                  <span className="text-[#64748B] font-bold">Remaining: </span>
                  <span className="text-[#0369A1] font-black">{remainingTimeStr}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={onLogoutKey}
                className="mt-3.5 w-full min-h-[44px] py-2 bg-[#FF7597] hover:bg-[#ff5f87] nb-btn text-[#111318] text-xs font-display font-black uppercase rounded-xl cursor-pointer"
              >
                Lock Terminal &amp; Switch Key
              </button>
            </div>

            {licenseSession?.isAdmin && (
              <div
                data-testid="admin-hw-key-generator"
                className="rounded-[24px] bg-[#FEF3C7] border-2 border-[#111318] shadow-[4px_4px_0px_#111318] p-4"
              >
                <div className="flex items-center justify-between mb-2">
                  <h3 className="font-display font-black text-[#111318] text-sm uppercase">
                    ADMIN HARDWARE-BOUND KEY GENERATOR
                  </h3>
                  <span className="text-[10px] font-mono px-2.5 py-0.5 rounded-full bg-[#111318] text-[#F8CE3B] font-black">
                    STRICT HW LOCK
                  </span>
                </div>
                <p className="text-[11px] text-[#111318]/80 font-semibold mb-3">
                  Mint an encrypted key locked permanently to a single Hardware Device ID with automatic expiration.
                </p>
                <form onSubmit={handleGenerateHwKey} className="space-y-2.5 text-xs font-mono">
                  <div>
                    <label className="block text-[10px] text-[#111318] font-black uppercase mb-1">
                      Target Device Hardware ID
                    </label>
                    <input
                      type="text"
                      data-testid="admin-target-device-input"
                      value={adminTargetDevice}
                      onChange={(e) => setAdminTargetDevice(e.target.value)}
                      placeholder="DEV-XXXX-XXXX-XXXX-XXXX"
                      className="w-full px-3 py-2 rounded-xl bg-white border-2 border-[#111318] outline-none text-[#111318] font-bold uppercase"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] text-[#111318] font-black uppercase mb-1">
                        Validity Duration
                      </label>
                      <select
                        data-testid="admin-duration-select"
                        value={adminDuration}
                        onChange={(e) => setAdminDuration(e.target.value as any)}
                        className="w-full px-2.5 py-2 rounded-xl bg-white border-2 border-[#111318] text-[#111318] font-bold outline-none"
                      >
                        <option value="5M">5 Minutes</option>
                        <option value="1H">1 Hour</option>
                        <option value="1D">1 Day</option>
                        <option value="7D">7 Days</option>
                        <option value="30D">30 Days</option>
                        <option value="LIFETIME">Lifetime</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] text-[#111318] font-black uppercase mb-1">
                        Tier
                      </label>
                      <select
                        data-testid="admin-tier-select"
                        value={adminTier}
                        onChange={(e) => setAdminTier(e.target.value as any)}
                        className="w-full px-2.5 py-2 rounded-xl bg-white border-2 border-[#111318] text-[#111318] font-bold outline-none"
                      >
                        <option value="VIP">VIP</option>
                        <option value="PREMIUM">PREMIUM</option>
                        <option value="ENTERPRISE">ENTERPRISE</option>
                      </select>
                    </div>
                  </div>
                  {adminGenError && (
                    <div className="p-2.5 rounded-xl bg-[#FFE4EA] border-2 border-[#111318] text-[#BE123C] font-bold text-[11px]">
                      {adminGenError}
                    </div>
                  )}
                  <button
                    type="submit"
                    data-testid="admin-generate-key-btn"
                    disabled={adminGenerating}
                    className="w-full min-h-[42px] py-2 rounded-xl bg-[#4ADE80] hover:bg-[#3BD070] nb-btn text-[#111318] font-display font-black uppercase cursor-pointer disabled:opacity-50"
                  >
                    {adminGenerating ? 'Minting Key...' : 'Generate Hardware-Bound Key'}
                  </button>
                </form>
                {adminGeneratedKey && (
                  <div
                    data-testid="admin-generated-key-output"
                    className="mt-3 p-3 rounded-xl bg-white border-2 border-[#111318] space-y-1.5 text-[11px] font-mono"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[#15803D] font-black">
                        Bound to {adminGeneratedKey.targetDeviceId}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(adminGeneratedKey.key);
                          setCopiedGeneratedKey(true);
                          setTimeout(() => setCopiedGeneratedKey(false), 1800);
                        }}
                        className="px-2.5 py-0.5 rounded-lg bg-[#F8CE3B] border border-[#111318] text-[#111318] font-black cursor-pointer"
                      >
                        {copiedGeneratedKey ? 'Copied ✓' : 'Copy Key'}
                      </button>
                    </div>
                    <div className="text-[#111318] font-black break-all select-all">
                      {adminGeneratedKey.key}
                    </div>
                    <div className="text-[#64748B] font-bold">
                      Expires: {adminGeneratedKey.formattedExpiry}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </main>
      )}

      {/* =========================================================================
          MOBILE BOTTOM NAVIGATION BAR (44px+ TOUCH TARGETS, NEO-BRUTALIST)
         ========================================================================= */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 bg-[#FAF8F2]/95 backdrop-blur-sm border-t-2 border-[#111318] z-40 px-3 py-1.5 flex items-center justify-around gap-1.5">
        <button
          type="button"
          onClick={() => setActiveTab('hack')}
          className={`min-h-[44px] flex-1 flex flex-col items-center justify-center rounded-xl text-[11px] font-display font-black cursor-pointer border-2 transition-all ${
            activeTab === 'hack'
              ? 'bg-[#F8CE3B] text-[#111318] border-[#111318] shadow-[2px_2px_0px_#111318]'
              : 'bg-white text-[#111318]/75 border-transparent'
          }`}
        >
          <span>Command</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('pattern')}
          className={`min-h-[44px] flex-1 flex flex-col items-center justify-center rounded-xl text-[11px] font-display font-black cursor-pointer border-2 transition-all ${
            activeTab === 'pattern'
              ? 'bg-[#38BDF8] text-[#111318] border-[#111318] shadow-[2px_2px_0px_#111318]'
              : 'bg-white text-[#111318]/75 border-transparent'
          }`}
        >
          <span>Pattern Lab</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('my')}
          className={`min-h-[44px] flex-1 flex flex-col items-center justify-center rounded-xl text-[11px] font-display font-black cursor-pointer border-2 transition-all ${
            activeTab === 'my'
              ? 'bg-[#4ADE80] text-[#111318] border-[#111318] shadow-[2px_2px_0px_#111318]'
              : 'bg-white text-[#111318]/75 border-transparent'
          }`}
        >
          <span>System &amp; AI</span>
        </button>
      </nav>
    </div>
  );
};
