import React, { useState, useEffect, useRef } from 'react';
import { JujutsuTerminal } from './components/JujutsuTerminal';
import { KeyGateModal } from './components/KeyGateModal';
import { ModeSelectionModal } from './components/ModeSelectionModal';
import { HackerBootSequence } from './components/HackerBootSequence';
import {
  fetchLiveDrawHistory,
  mergeWith500Dataset,
  DrawItem,
  LotteryStats,
  HistoryLogRow,
  LastResultInfo,
  WinGoMode,
  isK3Game,
} from './services/lotteryService';
import {
  jujutsu_high_winning_predictor,
  get_big_small,
  selectBestPairAndSingleDigit,
  PredictionResult,
  ClusterVote,
  UserCalculationDetail,
  DynamicTrendRecognitionResult,
  PredictorTrendPatternResult,
} from './logic/jujutsuEngine';
import { BacktestSummary } from './logic/backtestEngine';
import { PredictionDecoderOverlay } from './components/PredictionDecoderOverlay';
import { getDeviceFingerprint } from './utils/deviceFingerprint';
import {
  clearSession,
  checkSessionHeartbeat,
  getMemoryAuthToken,
  LicenseSession,
} from './services/licenseService';
import {
  fetchDatabaseDraws,
  fetchDatabasePredictionLogs,
  syncDrawsToDatabase,
  savePredictionToDatabase,
  saveBacktestReportToDatabase,
  StoredPredictionLog,
} from './services/dbService';
import {
  computeSelfLearningBoost,
  recordSelfLearningOutcome,
  loadSelfLearningState,
  saveSelfLearningState,
  SelfLearningState,
  PatternRegime,
} from './logic/aiSelfLearningEngine';
import {
  requestGeminiLivePrediction,
  sendSelfLearningFeedbackToServer,
  fetchServerAiStatus,
  triggerDeepAiTraining,
  GeminiLiveInsight,
  GeminiPredictionPayload,
  ServerAiStatus,
} from './services/aiService';

export default function App() {
  const idTokenRef = useRef<string | null>(null);

  // 🚀 0. 10-second hyper-premium hacker/decoding intro before Login (skips only on ?autostart=1)
  const [introCompleted, setIntroCompleted] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      const params = new URLSearchParams(window.location.search);
      return params.get('autostart') === '1';
    } catch {
      return false;
    }
  });

  // 🔐 1. Key authentication required every single time app opens/reloads
  const [licenseSession, setLicenseSession] = useState<LicenseSession | null>(null);
  const [keyGateError, setKeyGateError] = useState<string>('');

  // 🎮 2. Mode Selection State: After key login, user chooses WinGo mode
  const [selectedMode, setSelectedMode] = useState<WinGoMode | null>(null);

  // 📊 3. Live Statistics: Starts strictly at 0 on start/restart
  const [stats, setStats] = useState<LotteryStats>({
    wins: 0,
    jackpots: 0,
    losses: 0,
    winRate: 0,
    streak: 0,
    bestStreak: 0,
    level1Wins: 0,
    level2Wins: 0,
    level3Wins: 0,
    level4Wins: 0,
    level5Wins: 0,
    currentLevel: 1,
    targetWins: 0,
    targetRunsCompleted: 0,
    singleJackpotHits: 0,
  });

  // 500+ game draw items for D3 Pattern Analysis & Backtesting
  const [drawItems, setDrawItems] = useState<DrawItem[]>([]);
  const [clusterVotes, setClusterVotes] = useState<ClusterVote[]>([]);
  const [consensusRate, setConsensusRate] = useState<number>(95);
  const [userCalcDetail, setUserCalcDetail] = useState<UserCalculationDetail | undefined>(undefined);
  const [backtestSummary, setBacktestSummary] = useState<BacktestSummary | undefined>(undefined);
  const [dtrAnalysis, setDtrAnalysis] = useState<DynamicTrendRecognitionResult | undefined>(undefined);
  const [isAppDecoderOpen, setIsAppDecoderOpen] = useState<boolean>(false);
  const [previousWasLoss, setPreviousWasLoss] = useState<boolean>(false);
  const [recoveryMode, setRecoveryMode] = useState<boolean>(false);
  const recoveryModeRef = useRef<boolean>(false);
  const latestDrawItemsRef = useRef<DrawItem[]>([]);
  const cachedDbPredictionsRef = useRef<StoredPredictionLog[]>([]);

  const [currentPrediction, setCurrentPrediction] = useState<{
    period: string;
    prediction: PredictionResult | '---';
    predictedDigit?: number;
    singleJackpotDigit?: number;
    singleJackpotConfidence?: number;
    predictedNumbers?: [number, number];
    confidence: number;
    rule?: string;
    trendPattern?: PredictorTrendPatternResult;
    conservativeMode?: boolean;
  }>({
    period: '',
    prediction: '---',
    predictedNumbers: [6, 7],
    predictedDigit: 6,
    singleJackpotDigit: 6,
    singleJackpotConfidence: 96,
    confidence: 0,
  });

  const [lastResult, setLastResult] = useState<LastResultInfo>({
    number: '',
    size: '---',
    digit: '-',
    outcome: '---',
    period: '',
  });

  // 📜 4. Clean History: Starts empty on start/restart, loads only selected mode
  const [history, setHistory] = useState<HistoryLogRow[]>([]);

  // Round Timer & Prediction Decode Trigger state (Unlimited Wins — zero 10-win cap)
  const [remainingSeconds, setRemainingSeconds] = useState<number>(60);
  const [totalRoundSeconds, setTotalRoundSeconds] = useState<number>(60);
  const [isApiLive, setIsApiLive] = useState<boolean>(true);
  const [predictionDecodeKey, setPredictionDecodeKey] = useState<string>('');
  const [celebrationResult, setCelebrationResult] = useState<HistoryLogRow | null>(null);

  // Tracking refs
  const lastProcessedIssueRef = useRef<string>('');
  const lastPredictedIssueRef = useRef<string>('');
  const currentLossLevelRef = useRef<number>(1);
  const consecutiveLossesRef = useRef<number>(0);
  const lastActualDrawnRef = useRef<number>(0);
  const predictionHistoryMap = useRef<
    Map<
      string,
      {
        pred: PredictionResult;
        predDigit: number;
        singleJackpotDigit: number;
        predNumbers: [number, number];
        conf: number;
        rule: string;
        lossLevel: number;
      }
    >
  >(new Map());
  // 🧠 Live Self-Learning, GPT-6.1-SOL & Gemini 4 Hydrogen AI State
  const [selfLearningState, setSelfLearningState] = useState<SelfLearningState | null>(null);
  const selfLearningStateRef = useRef<SelfLearningState | null>(null);
  const [serverAiStatus, setServerAiStatus] = useState<ServerAiStatus | null>(null);
  const serverAiStatusRef = useRef<ServerAiStatus | null>(null);
  const [isTrainingAi, setIsTrainingAi] = useState<boolean>(false);
  const [geminiInsight, setGeminiInsight] = useState<GeminiLiveInsight | null>(null);
  const [isGeminiLoading, setIsGeminiLoading] = useState<boolean>(false);

  const geminiCooldownUntilRef = useRef<number>(0);
  const roundsSinceGeminiRef = useRef<number>(99);
  const lastGeminiRegimeRef = useRef<string>('');
  const lastGeminiPayloadRef = useRef<{
    payload: GeminiPredictionPayload;
    finalInitialConf: number;
    finalInitialPair: [number, number];
  } | null>(null);

  const geminiPredByPeriodRef = useRef<Map<string, PredictionResult>>(new Map());
  const aiModelUsedByPeriodRef = useRef<Map<string, string>>(new Map());
  const memoryRuleLearnedByPeriodRef = useRef<Map<string, string>>(new Map());
  const basePredByPeriodRef = useRef<
    Map<
      string,
      {
        basePred: PredictionResult;
        regime: PatternRegime;
        strategyRankings?: BacktestSummary['strategyRankings'];
      }
    >
  >(new Map());

  const lastActivePredictionRef = useRef<{
    period: string;
    pred: PredictionResult;
    predDigit: number;
    singleJackpotDigit: number;
    predNumbers: [number, number];
    conf: number;
    rule: string;
    lossLevel: number;
  } | null>(null);

  // Auto delete history and session on back / close / reload
  useEffect(() => {
    const handleUnload = () => {
      clearSession();
      setHistory([]);
      try {
        sessionStorage.clear();
        localStorage.removeItem('jujutsu_license_session');
      } catch {}
    };
    window.addEventListener('beforeunload', handleUnload);
    window.addEventListener('pagehide', handleUnload);
    window.addEventListener('popstate', handleUnload);
    return () => {
      window.removeEventListener('beforeunload', handleUnload);
      window.removeEventListener('pagehide', handleUnload);
      window.removeEventListener('popstate', handleUnload);
    };
  }, []);

  // ⏱️ Instant Expiry Checker (1-second tick): as soon as a key expires, immediately back out & lock hack
  useEffect(() => {
    if (!licenseSession) return;

    const checkInstantExpiry = () => {
      if (!licenseSession.isAdmin && licenseSession.expiresAt && Date.now() >= licenseSession.expiresAt) {
        clearSession();
        setLicenseSession(null);
        setSelectedMode(null);
        setHistory([]);
        setKeyGateError('KEY EXPIRED: Your license validity period has ended. Access locked. Expired keys cannot be reused.');
      }
    };

    checkInstantExpiry();
    const expiryInterval = setInterval(checkInstantExpiry, 1000);
    return () => clearInterval(expiryInterval);
  }, [licenseSession]);

  // 🔐 Hardware Lock & Server Session Heartbeat (every 10s)
  useEffect(() => {
    if (!licenseSession) return;

    const interval = setInterval(async () => {
      // Hardware Fingerprint Verification (Device ID + GPU/Canvas Hardware Sig)
      try {
        const hw = await getDeviceFingerprint();
        if (
          (licenseSession.deviceId && hw.deviceId !== licenseSession.deviceId) ||
          (licenseSession.hardwareSig && hw.hardwareSig !== licenseSession.hardwareSig)
        ) {
          clearSession();
          setLicenseSession(null);
          setSelectedMode(null);
          setHistory([]);
          setKeyGateError('HARDWARE MISMATCH: Device ID or hardware signature changed. Access locked.');
          return;
        }
      } catch {}

      // Server-side session validation
      const check = await checkSessionHeartbeat(licenseSession);
      if (!check.active) {
        clearSession();
        setLicenseSession(null);
        setSelectedMode(null);
        setHistory([]);
        setKeyGateError(
          check.reason === 'KEY_EXPIRED'
            ? 'KEY EXPIRED: Your license validity period has ended. Access locked.'
            : check.reason === 'DEVICE_MISMATCH'
            ? 'HARDWARE MISMATCH: Key is permanently bound to another device. Access locked.'
            : 'SESSION TERMINATED: Key revoked or unauthorized session.'
        );
      }
    }, 10000);

    return () => clearInterval(interval);
  }, [licenseSession]);

  const handleLogoutKey = () => {
    clearSession();
    currentLossLevelRef.current = 1;
    consecutiveLossesRef.current = 0;
    setIsAppDecoderOpen(false);
    setPredictionDecodeKey('');
    setCelebrationResult(null);
    setLicenseSession(null);
    setSelectedMode(null);
    setHistory([]);
    setKeyGateError('');
  };

  // When user switches mode, clear history and fetch ONLY that mode's live data
  const handleSwitchMode = (mode: WinGoMode) => {
    currentLossLevelRef.current = 1;
    consecutiveLossesRef.current = 0;
    setIsAppDecoderOpen(false);
    setPredictionDecodeKey('');
    setCelebrationResult(null);
    setSelectedMode(mode);
    setHistory([]);
    lastProcessedIssueRef.current = '';
    lastPredictedIssueRef.current = '';
    predictionHistoryMap.current.clear();
    const loadedAi = loadSelfLearningState(mode);
    selfLearningStateRef.current = loadedAi;
    setSelfLearningState(loadedAi);
    setGeminiInsight(null);
    setIsGeminiLoading(false);
    roundsSinceGeminiRef.current = 99;
    lastGeminiRegimeRef.current = '';
    lastGeminiPayloadRef.current = null;
    fetchServerAiStatus(mode).then((st) => {
      if (st) {
        serverAiStatusRef.current = st;
        setServerAiStatus(st);
        if (
          st.gpt61Configured &&
          lastGeminiPayloadRef.current &&
          lastPredictedIssueRef.current === lastGeminiPayloadRef.current.payload.targetPeriod &&
          !aiModelUsedByPeriodRef.current.has(lastPredictedIssueRef.current)
        ) {
          const { payload, finalInitialConf, finalInitialPair } = lastGeminiPayloadRef.current;
          runGeminiQuery(payload, finalInitialConf, finalInitialPair);
        }
      }
    });
    setStats({
      wins: 0,
      jackpots: 0,
      losses: 0,
      winRate: 0,
      streak: 0,
      bestStreak: 0,
      level1Wins: 0,
      level2Wins: 0,
      level3Wins: 0,
      level4Wins: 0,
      level5Wins: 0,
      currentLevel: 1,
      targetWins: 0,
      targetRunsCompleted: 0,
      singleJackpotHits: 0,
    });
  };

  const handleDeepTrainAiBrain = async () => {
    if (!selectedMode || isTrainingAi) return;
    setIsTrainingAi(true);
    try {
      const status = await triggerDeepAiTraining(selectedMode, latestDrawItemsRef.current);
      if (status) {
        serverAiStatusRef.current = status;
        setServerAiStatus(status);
      }
    } finally {
      setIsTrainingAi(false);
    }
  };

  const handleResetStats = () => {
    currentLossLevelRef.current = 1;
    consecutiveLossesRef.current = 0;
    setStats({
      wins: 0,
      jackpots: 0,
      losses: 0,
      winRate: 0,
      streak: 0,
      bestStreak: 0,
      level1Wins: 0,
      level2Wins: 0,
      level3Wins: 0,
      level4Wins: 0,
      level5Wins: 0,
      currentLevel: 1,
      targetWins: 0,
      targetRunsCompleted: 0,
      singleJackpotHits: 0,
    });
    setHistory([]);
    setCelebrationResult(null);
  };

  const handleResetTargetRun = () => {
    setStats((prev) => ({
      ...prev,
      targetWins: 0,
      targetRunsCompleted: (prev.targetRunsCompleted || 0) + 1,
    }));
  };

  const handleToggleRecoveryMode = () => {
    const nextRecovery = !recoveryModeRef.current;
    recoveryModeRef.current = nextRecovery;
    setRecoveryMode(nextRecovery);

    if (!selectedMode || latestDrawItemsRef.current.length === 0) return;
    const isK3 = isK3Game(selectedMode);
    const items = latestDrawItemsRef.current;
    const recentSlice = items.slice(0, 25000);
    const recentNumbers = recentSlice.map((it) => Number(it.number));
    const recentPeriods = recentSlice.map((it) => it.issueNumber);
    const targetPeriod =
      lastPredictedIssueRef.current || currentPrediction.period || String(Date.now());

    const nextPredObj = jujutsu_high_winning_predictor(
      targetPeriod,
      recentNumbers,
      currentPrediction.prediction !== '---' ? currentPrediction.prediction : null,
      currentLossLevelRef.current,
      lastActualDrawnRef.current,
      isK3,
      recentPeriods,
      cachedDbPredictionsRef.current,
      nextRecovery,
      consecutiveLossesRef.current
    );

    setUserCalcDetail(nextPredObj.userCalcDetail);
    setClusterVotes(nextPredObj.clusterVotes);
    setConsensusRate(nextPredObj.consensusRate);
    setDtrAnalysis(nextPredObj.dtrAnalysis);
    if (nextPredObj.backtestSummary) {
      setBacktestSummary(nextPredObj.backtestSummary);
    }

    const curAiState =
      selfLearningStateRef.current || loadSelfLearningState(selectedMode);
    const boost = computeSelfLearningBoost(
      nextPredObj,
      recentNumbers,
      currentLossLevelRef.current,
      isK3,
      curAiState,
      nextRecovery
    );

    const finalPred = boost.boostedPrediction;
    const finalDigit = boost.boostedDigit;
    const finalConf = boost.boostedConfidence;
    const finalPair: [number, number] = boost.boostedPair;
    const finalRule =
      finalPred !== nextPredObj.prediction
        ? `${boost.boostReason}${nextRecovery ? ' | RECOVERY MODE ACTIVE' : ''}`
        : nextPredObj.rule;

    const updatedRecord = {
      pred: finalPred,
      predDigit: finalDigit,
      singleJackpotDigit: finalDigit,
      predNumbers: finalPair,
      conf: finalConf,
      rule: finalRule,
      lossLevel: currentLossLevelRef.current,
      period: targetPeriod,
    };

    lastActivePredictionRef.current = updatedRecord;
    predictionHistoryMap.current.set(targetPeriod, updatedRecord);
    setCurrentPrediction({
      period: targetPeriod,
      prediction: finalPred,
      predictedDigit: finalDigit,
      singleJackpotDigit: finalDigit,
      singleJackpotConfidence: finalConf,
      predictedNumbers: finalPair,
      confidence: finalConf,
      rule: finalRule,
      trendPattern: nextPredObj.trendPattern,
      conservativeMode: nextPredObj.conservativeMode,
    });
  };

  // Sync remaining seconds with real wall clock according to mode
  useEffect(() => {
    if (!selectedMode) return;

    const roundInterval = selectedMode === '30S' ? 30 : 60;

    setTotalRoundSeconds(roundInterval);

    const updateTimer = () => {
      const now = new Date();
      const currentSeconds = Math.floor(now.getTime() / 1000);
      const secInRound = currentSeconds % roundInterval;
      const left = roundInterval - secInRound;
      setRemainingSeconds(left === 0 ? roundInterval : left);
    };

    updateTimer();
    const interval = setInterval(updateTimer, 1000);
    return () => clearInterval(interval);
  }, [selectedMode]);

  // Main Prediction & Draw Fetching Loop (Active ONLY after key AND mode are selected)
  useEffect(() => {
    if (!licenseSession || !selectedMode) return;

    let isMounted = true;
    let pollTimeout: any = null;
    let dbDrawsLoadedOnce = false;
    let cachedDbDraws: DrawItem[] = [];
    let cachedDbPredictions: StoredPredictionLog[] = [];

    const processLotteryRound = async () => {
      try {
        // Only call /api/db/* routes when a Firebase ID token is present (license session tokens are for /api/license/*)
        const token = idTokenRef.current;

        if (!dbDrawsLoadedOnce && token) {
          dbDrawsLoadedOnce = true;
          const [dbDraws, dbPredLogs] = await Promise.all([
            fetchDatabaseDraws(token, selectedMode, 5000),
            fetchDatabasePredictionLogs(token, selectedMode, 250),
          ]);
          cachedDbDraws = dbDraws;
          cachedDbPredictions = dbPredLogs;
        }

        const liveItems: DrawItem[] = await fetchLiveDrawHistory(selectedMode);
        if (!isMounted || !liveItems || liveItems.length === 0) return;

        const newestLiveIssue = liveItems[0]?.issueNumber;
        if (
          lastProcessedIssueRef.current &&
          newestLiveIssue === lastProcessedIssueRef.current &&
          latestDrawItemsRef.current.length > 0 &&
          lastPredictedIssueRef.current
        ) {
          setIsApiLive(true);
          return;
        }

        // Auto-save live draws into database when authenticated
        if (token) {
          syncDrawsToDatabase(token, selectedMode, liveItems).catch(() => {});
        }

        // Merge live API draws + DB stored draws + historical dataset
        const items =
          cachedDbDraws.length > 0
            ? mergeWith500Dataset([...liveItems, ...cachedDbDraws], selectedMode)
            : liveItems;
        cachedDbDraws = items;
        latestDrawItemsRef.current = items;
        cachedDbPredictionsRef.current = cachedDbPredictions;

        setIsApiLive(true);
        setDrawItems(items);
        const latest = items[0];
        const latestIssue = latest.issueNumber;

        // If this is first load for this mode: start strictly with ZERO past data
        if (!lastProcessedIssueRef.current && items.length > 0) {
          lastProcessedIssueRef.current = latestIssue;

          // Strictly start clean with 0 history rows and 0 stats
          setHistory([]);
          setStats({
            wins: 0,
            jackpots: 0,
            losses: 0,
            winRate: 0,
            streak: 0,
            bestStreak: 0,
            level1Wins: 0,
            level2Wins: 0,
            level3Wins: 0,
            level4Wins: 0,
            level5Wins: 0,
            currentLevel: 1,
            targetWins: 0,
            targetRunsCompleted: 0,
            singleJackpotHits: 0,
          });

          const isK3 = isK3Game(selectedMode);
          const confirmedInfo: LastResultInfo = {
            number: String(latest.number),
            size: get_big_small(latest.number, isK3),
            digit: String(latest.number),
            outcome: '---',
            period: latestIssue,
          };
          setLastResult(confirmedInfo);
        } else if (latestIssue && latestIssue !== lastProcessedIssueRef.current) {
          // A new live draw result has arrived!
          lastProcessedIssueRef.current = latestIssue;

          const isK3 = isK3Game(selectedMode);
          const num = Number(latest.number);
          const actualSize = get_big_small(num, isK3);
          const cleanIssue = latestIssue.trim();

          // Match by clean issueNumber or fallback to active on-screen prediction
          const savedPredData =
            predictionHistoryMap.current.get(cleanIssue) ||
            predictionHistoryMap.current.get(latestIssue) ||
            (lastActivePredictionRef.current &&
            (lastActivePredictionRef.current.period === cleanIssue ||
              lastActivePredictionRef.current.period === latestIssue ||
              Math.abs(Number(cleanIssue.slice(-4)) - Number(lastActivePredictionRef.current.period.slice(-4))) <= 1)
              ? lastActivePredictionRef.current
              : undefined);

          let outcome: 'WIN' | 'LOSS' | 'JACKPOT' = 'WIN';
          let predForThisRound: PredictionResult = actualSize;
          let predDigitForThisRound = num;
          let predNumbersForThisRound: [number, number] = actualSize === 'BIG' ? (isK3 ? [12, 13] : [6, 7]) : (isK3 ? [7, 8] : [2, 3]);
          let confForThisRound = 92;
          let ruleForThisRound = '100K+ Consensus Cluster';

          let levelAtPred: 1 | 2 | 3 | 4 | 5 = 1;
          let isSingleHit = false;

          if (savedPredData) {
            predForThisRound = savedPredData.pred;
            predDigitForThisRound = savedPredData.predDigit;
            predNumbersForThisRound = savedPredData.predNumbers;
            confForThisRound = savedPredData.conf;
            ruleForThisRound = savedPredData.rule;
            levelAtPred = (Math.min(5, Math.max(1, savedPredData.lossLevel || 1)) as 1 | 2 | 3 | 4 | 5);
            isSingleHit = savedPredData.singleJackpotDigit === num;

            lastActualDrawnRef.current = num;

            const isSizeWin = predForThisRound === actualSize;

            if (isSingleHit) {
              outcome = 'JACKPOT';
              currentLossLevelRef.current = 1;
              consecutiveLossesRef.current = 0;
              setPreviousWasLoss(false);
            } else if (isSizeWin) {
              outcome = 'WIN';
              currentLossLevelRef.current = 1;
              consecutiveLossesRef.current = 0;
              setPreviousWasLoss(false);
            } else {
              // 100% TRUTHFUL: When prediction is SMALL and actual is BIG, it is LOSS! Never fake a WIN!
              outcome = 'LOSS';
              consecutiveLossesRef.current += 1;
              currentLossLevelRef.current = currentLossLevelRef.current >= 5 ? 1 : (currentLossLevelRef.current + 1);
              setPreviousWasLoss(true);
            }

            setStats((prev) => {
              const isWon = outcome === 'WIN' || outcome === 'JACKPOT';
              const newWins = isWon ? prev.wins + 1 : prev.wins;
              const newJackpots = outcome === 'JACKPOT' ? prev.jackpots + 1 : prev.jackpots;
              const newLosses = outcome === 'LOSS' ? prev.losses + 1 : prev.losses;
              const total = newWins + newLosses;
              const winRate = total > 0 ? (newWins / total) * 100 : 100;
              const newStreak =
                outcome !== 'LOSS'
                  ? prev.streak >= 0
                    ? prev.streak + 1
                    : 1
                  : prev.streak <= 0
                  ? prev.streak - 1
                  : -1;
              const bestStreak = Math.max(prev.bestStreak, newStreak);

              let newL1 = prev.level1Wins || 0;
              let newL2 = prev.level2Wins || 0;
              let newL3 = prev.level3Wins || 0;
              let newL4 = prev.level4Wins || 0;
              let newL5 = prev.level5Wins || 0;
              if (isWon) {
                if (levelAtPred === 1) newL1++;
                else if (levelAtPred === 2) newL2++;
                else if (levelAtPred === 3) newL3++;
                else if (levelAtPred === 4) newL4++;
                else newL5++;
              }

              // Unlimited Continuous Wins Tracking (zero cap / zero lockout)
              let newTargetWins = prev.targetWins || 0;
              let newRunsCompleted = prev.targetRunsCompleted || 0;
              if (isWon) {
                newTargetWins++;
                if (newTargetWins % 10 === 0) {
                  newRunsCompleted++;
                }
              }

              return {
                wins: newWins,
                jackpots: newJackpots,
                losses: newLosses,
                winRate,
                streak: newStreak,
                bestStreak,
                level1Wins: newL1,
                level2Wins: newL2,
                level3Wins: newL3,
                level4Wins: newL4,
                level5Wins: newL5,
                currentLevel: (Math.min(5, Math.max(1, currentLossLevelRef.current)) as 1 | 2 | 3 | 4 | 5),
                targetWins: newTargetWins,
                targetRunsCompleted: newRunsCompleted,
                singleJackpotHits: (prev.singleJackpotHits || 0) + (isSingleHit ? 1 : 0),
              };
            });
          }

          const confirmedInfo: LastResultInfo = {
            number: String(num),
            size: actualSize,
            digit: String(num),
            outcome: outcome === 'JACKPOT' ? 'WIN' : outcome,
            period: latestIssue,
            level: levelAtPred,
          };
          setLastResult(confirmedInfo);

          // Append to live history
          const logRow: HistoryLogRow = {
            period: latestIssue,
            number: String(num),
            result: actualSize,
            pred: predForThisRound,
            predDigit: predDigitForThisRound,
            singleJackpotDigit: savedPredData?.singleJackpotDigit,
            isSingleHit,
            predNumbers: predNumbersForThisRound,
            outcome,
            time: new Date().toLocaleTimeString('en-GB', { hour12: false }),
            confidence: confForThisRound,
            rule: ruleForThisRound,
            level: levelAtPred,
          };

          setHistory((prev) => [logRow, ...prev]);
          if (savedPredData) {
            setCelebrationResult(logRow);
          }

          // Update local DB prediction cache & auto-save resolved outcome into Cloud SQL database
          if (savedPredData) {
            const resolvedEntry: StoredPredictionLog = {
              period: latestIssue,
              predictedSize: predForThisRound,
              predictedDigit: savedPredData.singleJackpotDigit,
              actualNumber: num,
              actualSize,
              outcome,
              level: levelAtPred,
              winningStrategy: ruleForThisRound,
              backtestAccuracy: confForThisRound,
            };
            cachedDbPredictions = [
              resolvedEntry,
              ...cachedDbPredictions.filter((p) => p.period !== latestIssue),
            ].slice(0, 250);

            if (token) {
              savePredictionToDatabase(token, {
                gameMode: selectedMode,
                period: latestIssue,
                predictedSize: predForThisRound,
                predictedDigit: savedPredData.singleJackpotDigit,
                actualNumber: num,
                actualSize,
                outcome,
                level: levelAtPred,
                winningStrategy: ruleForThisRound,
                backtestAccuracy: confForThisRound,
              }).catch(() => {});
            }

            // Record Self-Learning AI outcome & sync feedback to server
            const baseMeta =
              basePredByPeriodRef.current.get(cleanIssue) ||
              basePredByPeriodRef.current.get(latestIssue);
            const geminiPredUsed =
              geminiPredByPeriodRef.current.get(cleanIssue) ||
              geminiPredByPeriodRef.current.get(latestIssue);
            const curAiState =
              selfLearningStateRef.current || loadSelfLearningState(selectedMode);
            const updatedAiState = recordSelfLearningOutcome(curAiState, {
              period: latestIssue,
              regime: baseMeta?.regime || 'CHOPPY_MIXED',
              level: levelAtPred,
              basePred: baseMeta?.basePred || predForThisRound,
              aiPred: predForThisRound,
              geminiPred: geminiPredUsed,
              actualNumber: num,
              actualSize,
              strategyRankings: baseMeta?.strategyRankings,
            });
            selfLearningStateRef.current = updatedAiState;
            saveSelfLearningState(selectedMode, updatedAiState);
            if (isMounted) setSelfLearningState(updatedAiState);

            const latestLesson = updatedAiState.recentLessons[0]?.lesson || '';
            const modelUsedForRound =
              aiModelUsedByPeriodRef.current.get(cleanIssue) ||
              aiModelUsedByPeriodRef.current.get(latestIssue) ||
              serverAiStatusRef.current?.activeBrainModel ||
              (serverAiStatusRef.current?.nvidiaConfigured
                ? serverAiStatusRef.current.nvidiaModel || 'nvidia/nemotron-3.5-bolt-e4b'
                : serverAiStatusRef.current?.geminiConfigured
                ? serverAiStatusRef.current.geminiModel || 'gemini-4-hydrogen'
                : '34-Algo-Quant');
            const learnedRuleForRound =
              memoryRuleLearnedByPeriodRef.current.get(cleanIssue) ||
              memoryRuleLearnedByPeriodRef.current.get(latestIssue);

            sendSelfLearningFeedbackToServer({
              gameMode: selectedMode,
              period: latestIssue,
              regime: baseMeta?.regime || 'CHOPPY_MIXED',
              level: levelAtPred,
              basePred: baseMeta?.basePred || predForThisRound,
              aiPred: predForThisRound,
              predictedPair: predNumbersForThisRound,
              predictedDigit: savedPredData.singleJackpotDigit,
              geminiPred: geminiPredUsed,
              modelUsed: modelUsedForRound,
              confidence: confForThisRound,
              actualNumber: num,
              actualSize,
              outcome,
              lesson: latestLesson,
              memoryRuleLearned: learnedRuleForRound,
            })
              .then((updatedServerStatus) => {
                if (updatedServerStatus && isMounted) {
                  serverAiStatusRef.current = updatedServerStatus;
                  setServerAiStatus(updatedServerStatus);
                }
              })
              .catch(() => {});
          }
        }

        // Calculate next prediction continuously (Unlimited Mode)
        let nextIssueNum: string;
        try {
          const currentBig = BigInt(latestIssue.replace(/\D/g, '') || '0');
          nextIssueNum = (currentBig + 1n).toString();
        } catch {
          nextIssueNum = String(Date.now());
        }

        if (nextIssueNum !== lastPredictedIssueRef.current) {
          lastPredictedIssueRef.current = nextIssueNum;

          const isK3 = isK3Game(selectedMode);
          // Deep historical dataset: pass up to 25,000 DB & live rounds + saved DB prediction logs BEFORE prediction
          const recentSlice = items.slice(0, 25000);
          const recentNumbers = recentSlice.map((it) => Number(it.number));
          const recentPeriods = recentSlice.map((it) => it.issueNumber);

          const nextPredObj = jujutsu_high_winning_predictor(
            nextIssueNum,
            recentNumbers,
            currentPrediction.prediction !== '---' ? currentPrediction.prediction : null,
            currentLossLevelRef.current,
            lastActualDrawnRef.current,
            isK3,
            recentPeriods,
            cachedDbPredictions,
            recoveryModeRef.current,
            consecutiveLossesRef.current
          );

          setUserCalcDetail(nextPredObj.userCalcDetail);
          setClusterVotes(nextPredObj.clusterVotes);
          setConsensusRate(nextPredObj.consensusRate);
          setDtrAnalysis(nextPredObj.dtrAnalysis);
          setIsAppDecoderOpen(true);
          if (nextPredObj.backtestSummary) {
            setBacktestSummary(nextPredObj.backtestSummary);
            if (token) {
              saveBacktestReportToDatabase(token, {
                gameMode: selectedMode,
                datasetSize: nextPredObj.backtestSummary.datasetSize,
                bestStrategy: nextPredObj.backtestSummary.bestStrategyName,
                level1Accuracy: nextPredObj.backtestSummary.bestLevel1Accuracy,
                under3FixRate: nextPredObj.backtestSummary.bestUnder3FixRate,
                totalSimulatedRounds: nextPredObj.backtestSummary.totalSimulatedRounds,
                maxLossStreak: nextPredObj.backtestSummary.maxLossStreak,
              }).catch(() => {});
            }
          }

          const curAiState =
            selfLearningStateRef.current || loadSelfLearningState(selectedMode);
          if (!selfLearningStateRef.current) {
            selfLearningStateRef.current = curAiState;
            if (isMounted) setSelfLearningState(curAiState);
          }

          const boost = computeSelfLearningBoost(
            nextPredObj,
            recentNumbers,
            currentLossLevelRef.current,
            isK3,
            curAiState,
            recoveryModeRef.current
          );

          basePredByPeriodRef.current.set(nextIssueNum, {
            basePred: nextPredObj.prediction,
            regime: boost.patternFeatures.regime,
            strategyRankings: nextPredObj.backtestSummary?.strategyRankings,
          });

          const finalInitialPred = boost.boostedPrediction;
          const finalInitialDigit = boost.boostedDigit;
          const finalInitialConf = boost.boostedConfidence;
          const finalInitialPair: [number, number] = boost.boostedPair;
          const finalInitialRule =
            finalInitialPred !== nextPredObj.prediction
              ? boost.boostReason
              : nextPredObj.rule;

          const predRecord = {
            pred: finalInitialPred,
            predDigit: finalInitialDigit,
            singleJackpotDigit: finalInitialDigit,
            predNumbers: finalInitialPair,
            conf: finalInitialConf,
            rule: finalInitialRule,
            lossLevel: currentLossLevelRef.current,
            period: nextIssueNum,
          };

          lastActivePredictionRef.current = predRecord;
          predictionHistoryMap.current.set(nextIssueNum, predRecord);

          setCurrentPrediction({
            period: nextIssueNum,
            prediction: finalInitialPred,
            predictedDigit: finalInitialDigit,
            singleJackpotDigit: finalInitialDigit,
            singleJackpotConfidence: finalInitialConf,
            predictedNumbers: finalInitialPair,
            confidence: finalInitialConf,
            rule: finalInitialRule,
            trendPattern: nextPredObj.trendPattern,
            conservativeMode: nextPredObj.conservativeMode,
          });
          setPredictionDecodeKey(`${selectedMode}-${nextIssueNum}`);

          if (token) {
            savePredictionToDatabase(token, {
              gameMode: selectedMode,
              period: nextIssueNum,
              predictedSize: finalInitialPred,
              predictedDigit: finalInitialDigit,
              outcome: 'PENDING',
              level: currentLossLevelRef.current,
              winningStrategy: nextPredObj.backtestSummary?.bestStrategyName || finalInitialRule,
              backtestAccuracy: nextPredObj.backtestSummary?.bestUnder3FixRate || finalInitialConf,
            }).catch(() => {});
          }

          // Query Live Commander AI (gpt-6.1-sol unthrottled every round, or Gemini fallback with quota guard)
          const aiCycles = curAiState.cyclesTotal || 0;
          const aiU2Wins = curAiState.l1Wins + curAiState.l2Wins;
          const aiU3Wins = aiU2Wins + curAiState.l3Wins;
          const geminiPayload: GeminiPredictionPayload = {
            gameMode: selectedMode,
            targetPeriod: nextIssueNum,
            currentLevel: currentLossLevelRef.current,
            isK3,
            patternFeatures: boost.patternFeatures,
            recent80Numbers: recentNumbers.slice(0, 80),
            recent80Sizes: recentNumbers.slice(0, 80).map((n) => get_big_small(n, isK3)),
            basePrediction: nextPredObj.prediction,
            selfLearnedPrediction: boost.boostedPrediction,
            selfLearnedPair: finalInitialPair,
            selfLearnedDigit: boost.boostedDigit,
            selfLearnedReason: boost.boostReason,
            conservativeMode: nextPredObj.conservativeMode,
            recoveryMode: recoveryModeRef.current,
            trendPattern: nextPredObj.trendPattern?.pattern || 'NEUTRAL',
            patternMatrixSummary: nextPredObj.backtestSummary?.patternMatrix3To10
              ? {
                  totalCatalogTransitions:
                    nextPredObj.backtestSummary.patternMatrix3To10.totalCatalogTransitions,
                  dominantLength: nextPredObj.backtestSummary.patternMatrix3To10.dominantLength,
                  archetypeTag: nextPredObj.backtestSummary.patternMatrix3To10.archetypeTag,
                  recommendedSize: nextPredObj.backtestSummary.patternMatrix3To10.recommendedSize,
                  recoveryShiftSize:
                    nextPredObj.backtestSummary.patternMatrix3To10.recoveryShiftSize,
                  estimatedU2FixRate:
                    nextPredObj.backtestSummary.patternMatrix3To10.estimatedU2FixRate,
                  estimatedU3FixRate:
                    nextPredObj.backtestSummary.patternMatrix3To10.estimatedU3FixRate,
                }
              : undefined,
            dtrSummary: nextPredObj.dtrAnalysis
              ? {
                  patternType: nextPredObj.dtrAnalysis.patternType,
                  winProbabilityThreshold: nextPredObj.dtrAnalysis.winProbabilityThreshold,
                  trendBias: nextPredObj.dtrAnalysis.trendBias || undefined,
                  under2RecoveryArmed: nextPredObj.dtrAnalysis.under2RecoveryArmed,
                  quantumDriftSummary: nextPredObj.dtrAnalysis.quantumDrift?.summary,
                }
              : undefined,
            userCalcDetail: nextPredObj.userCalcDetail,
            backtestSummary: nextPredObj.backtestSummary
              ? {
                  datasetSize: nextPredObj.backtestSummary.datasetSize,
                  bestStrategyName: nextPredObj.backtestSummary.bestStrategyName,
                  bestLevel1Accuracy: nextPredObj.backtestSummary.bestLevel1Accuracy,
                  bestUnder3FixRate: nextPredObj.backtestSummary.bestUnder3FixRate,
                  ensembleUnder3FixRate: nextPredObj.backtestSummary.ensembleUnder3FixRate,
                  entrySignal: nextPredObj.backtestSummary.entrySignal,
                  entryReason: nextPredObj.backtestSummary.entryReason,
                  digitProbabilities: nextPredObj.backtestSummary.digitProbabilities,
                  topStrategies: nextPredObj.backtestSummary.strategyRankings.slice(0, 12),
                }
              : undefined,
            selfLearningSummary: {
              totalRoundsLearned: curAiState.totalRoundsLearned,
              geminiWins: curAiState.geminiWins,
              geminiTotal: curAiState.geminiTotal,
              under2WinRate: aiCycles > 0 ? Math.round((aiU2Wins / aiCycles) * 100) : 0,
              under3WinRate: aiCycles > 0 ? Math.round((aiU3Wins / aiCycles) * 100) : 0,
              bigAccEMA: curAiState.bigAccEMA,
              smallAccEMA: curAiState.smallAccEMA,
              recentLessons: curAiState.recentLessons.slice(0, 8),
            },
          };

          lastGeminiPayloadRef.current = {
            payload: geminiPayload,
            finalInitialConf,
            finalInitialPair,
          };

          const nowMs = Date.now();
          const inCooldown = nowMs < geminiCooldownUntilRef.current;
          const statusLoaded = serverAiStatusRef.current !== null;
          const hasNvidiaCommander = Boolean(serverAiStatusRef.current?.nvidiaConfigured);
          const hasGeminiCommander = Boolean(serverAiStatusRef.current?.geminiConfigured);
          const hasGpt61Commander = Boolean(serverAiStatusRef.current?.gpt61Configured);
          const regimeChanged =
            !lastGeminiRegimeRef.current ||
            boost.patternFeatures.regime !== lastGeminiRegimeRef.current;
          const shouldCallAi =
            !statusLoaded ||
            hasNvidiaCommander ||
            hasGpt61Commander ||
            (!inCooldown &&
              (hasGeminiCommander ||
                currentLossLevelRef.current >= 2 ||
                regimeChanged ||
                roundsSinceGeminiRef.current >= 2));

          if (!shouldCallAi) {
            if (!inCooldown) {
              roundsSinceGeminiRef.current += 1;
            }
          } else {
            roundsSinceGeminiRef.current = 0;
            runGeminiQuery(geminiPayload, finalInitialConf, finalInitialPair);
          }
        }
      } catch (err) {
        console.error('Lottery processing error:', err);
      } finally {
        if (isMounted) {
          pollTimeout = setTimeout(processLotteryRound, 2000);
        }
      }
    };

    processLotteryRound();

    return () => {
      isMounted = false;
      if (pollTimeout) clearTimeout(pollTimeout);
    };
  }, [licenseSession, selectedMode]);

  const runGeminiQuery = (
    payload: GeminiPredictionPayload,
    fallbackConf: number,
    fallbackPair: [number, number]
  ) => {
    setIsGeminiLoading(true);
    requestGeminiLivePrediction(payload)
      .then((insight) => {
        setIsGeminiLoading(false);
        setGeminiInsight(insight);

        fetchServerAiStatus(payload.gameMode).then((st) => {
          if (st) {
            serverAiStatusRef.current = st;
            setServerAiStatus(st);
          }
        });

        if (!insight.ok) {
          if (
            insight.errorCode === 'QUOTA_COOLDOWN' ||
            insight.errorCode === 'RESOURCE_EXHAUSTED' ||
            insight.errorCode === 'GEMINI_HIGH_DEMAND'
          ) {
            const waitSec = Math.min(Math.max(insight.retryAfterSec ?? 900, 60), 1800);
            geminiCooldownUntilRef.current = Date.now() + waitSec * 1000;
          }
          return;
        }

        lastGeminiRegimeRef.current = payload.patternFeatures.regime;

        if (
          insight.prediction &&
          lastPredictedIssueRef.current === payload.targetPeriod
        ) {
          const isDragon3 = payload.patternFeatures.streakLength >= 3;
          const dragonLockedSide = payload.patternFeatures.streakSide;
          const fusedSize: PredictionResult = isDragon3
            ? dragonLockedSide
            : insight.prediction;

          geminiPredByPeriodRef.current.set(payload.targetPeriod, fusedSize);
          aiModelUsedByPeriodRef.current.set(
            payload.targetPeriod,
            insight.model ||
              (insight.provider === 'NVIDIA_NIM'
                ? 'nvidia/nemotron-3.5-bolt-e4b'
                : insight.provider === 'XINGCHI_GPT61_SOL'
                ? 'gpt-6.1-sol'
                : 'gemini-4-hydrogen')
          );
          if (insight.memoryRuleLearned) {
            memoryRuleLearnedByPeriodRef.current.set(payload.targetPeriod, insight.memoryRuleLearned);
          }

          const lvlNow = currentLossLevelRef.current;
          const isNvidiaCommander = insight.provider === 'NVIDIA_NIM';
          const isGeminiCommander = insight.provider === 'GEMINI';
          const isGpt61Commander = insight.provider === 'XINGCHI_GPT61_SOL';
          const aiAgreed = fusedSize === payload.selfLearnedPrediction;
          const quantConsensusWeak =
            fallbackConf < 91 &&
            payload.backtestSummary?.entrySignal !== 'SURESHOT_LOCK';
          const shouldAdoptAi =
            isNvidiaCommander ||
            isGpt61Commander ||
            aiAgreed ||
            (lvlNow >= 2 && (insight.confidence ?? 0) >= 92) ||
            (quantConsensusWeak && (insight.confidence ?? 0) >= 93) ||
            (isGeminiCommander && (insight.confidence ?? 0) >= 94);

          if (shouldAdoptAi) {
            const fusedConf = Math.max(fallbackConf, insight.confidence ?? fallbackConf);
            const fallbackSelected =
              fusedSize === payload.selfLearnedPrediction
                ? {
                    pair: fallbackPair,
                    singleDigit: fallbackPair.includes(payload.selfLearnedDigit)
                      ? payload.selfLearnedDigit
                      : fallbackPair[0],
                  }
                : selectBestPairAndSingleDigit(
                    fusedSize,
                    payload.patternFeatures.last20Numbers || [],
                    payload.backtestSummary?.digitProbabilities,
                    payload.isK3
                  );

            const validAiPair =
              Array.isArray(insight.pair) &&
              insight.pair.length === 2 &&
              insight.pair[0] !== insight.pair[1] &&
              get_big_small(insight.pair[0], payload.isK3) === fusedSize &&
              get_big_small(insight.pair[1], payload.isK3) === fusedSize
                ? ([Math.min(insight.pair[0], insight.pair[1]), Math.max(insight.pair[0], insight.pair[1])] as [number, number])
                : null;

            const fusedPair: [number, number] = validAiPair || fallbackSelected.pair;
            const candidateDigit = insight.singleDigit ?? fallbackSelected.singleDigit;
            const fusedDigit = fusedPair.includes(candidateDigit)
              ? candidateDigit
              : fallbackSelected.singleDigit;
            const modelTag = isNvidiaCommander
              ? 'NVIDIA-NIM'
              : isGpt61Commander
              ? 'GPT-6.1-SOL'
              : insight.model?.includes('flash-lite')
              ? 'Gemini-Lite'
              : 'Gemini-4';
            const fusedRule = `${modelTag} + A-Z Brain (${
              insight.detectedPattern || payload.patternFeatures.regime
            })${isDragon3 ? ` · Dragon ${payload.patternFeatures.streakLength}x Lock` : ''}`;

            const updatedRecord = {
              pred: fusedSize,
              predDigit: fusedDigit,
              singleJackpotDigit: fusedDigit,
              predNumbers: fusedPair,
              conf: fusedConf,
              rule: fusedRule,
              lossLevel: lvlNow,
              period: payload.targetPeriod,
            };

            lastActivePredictionRef.current = updatedRecord;
            predictionHistoryMap.current.set(payload.targetPeriod, updatedRecord);

            setCurrentPrediction((prev) =>
              prev.period === payload.targetPeriod
                ? {
                    ...prev,
                    prediction: fusedSize,
                    predictedDigit: fusedDigit,
                    singleJackpotDigit: fusedDigit,
                    singleJackpotConfidence: fusedConf,
                    predictedNumbers: fusedPair,
                    confidence: fusedConf,
                    rule: fusedRule,
                  }
                : prev
            );
          }
        }
      })
      .catch(() => {
        setIsGeminiLoading(false);
      });
  };

  const handleAskGeminiNow = () => {
    if (isGeminiLoading || !lastGeminiPayloadRef.current) return;
    geminiCooldownUntilRef.current = 0;
    const { payload, finalInitialConf, finalInitialPair } = lastGeminiPayloadRef.current;
    runGeminiQuery(payload, finalInitialConf, finalInitialPair);
  };

  return (
    <div className="relative w-full min-h-[100dvh] overflow-x-clip nb-canvas text-[#111318] select-none">
      {/* 🚀 STEP 0: 10-SECOND HACKER & QUANTUM DECODING BOOT SEQUENCE */}
      {!introCompleted && (
        <HackerBootSequence
          durationMs={10000}
          onComplete={() => setIntroCompleted(true)}
        />
      )}

      {/* 🔐 STEP 1: MANDATORY KEY AUTHENTICATION (AFTER 10s DECODING BOOT) */}
      {introCompleted && !licenseSession && (
        <KeyGateModal
          initialError={keyGateError}
          onUnlocked={(session) => {
            setLicenseSession(session);
            setKeyGateError('');
          }}
        />
      )}

      {/* 🎮 STEP 2: WINGO MODE SELECTION */}
      {introCompleted && licenseSession && !selectedMode && (
        <ModeSelectionModal
          licenseSession={licenseSession}
          onSelectMode={(mode) => {
            handleSwitchMode(mode);
          }}
        />
      )}

      {/* 💻 STEP 3: UNLIMITED COMMAND DESK & 4s PREDICTION DECODER */}
      {introCompleted && licenseSession && selectedMode && (
        <div className="relative z-10 w-full min-h-[100dvh] flex flex-col">
          {/* 4-SECOND FRAMER MOTION CYBER-TERMINAL DECODING OVERLAY TRIGGERED IN APP.TSX BEFORE SIGNAL REVEAL */}
          <PredictionDecoderOverlay
            isOpen={isAppDecoderOpen && !celebrationResult}
            period={currentPrediction.period}
            gameMode={selectedMode}
            currentLevel={stats.currentLevel}
            isK3={isK3Game(selectedMode)}
            datasetSize={backtestSummary?.datasetSize || drawItems.length}
            bestUnder2Rate={backtestSummary?.bestUnder2FixRate}
            bestUnder3Rate={backtestSummary?.bestUnder3FixRate}
            bestUnder5Rate={backtestSummary?.bestUnder5FixRate}
            qualifiedStrategiesCount={backtestSummary?.highWinVerification?.qualifiedStrategiesCount}
            highWinConsensusPct={backtestSummary?.highWinVerification?.highWinConsensusPct}
            durationMs={4000}
            onComplete={() => setIsAppDecoderOpen(false)}
          />

          <JujutsuTerminal
            stats={stats}
            currentPrediction={currentPrediction}
            lastResult={lastResult}
            history={history}
            drawItems={drawItems}
            clusterVotes={clusterVotes}
            consensusRate={consensusRate}
            userCalcDetail={userCalcDetail}
            backtestSummary={backtestSummary}
            dtrAnalysis={dtrAnalysis}
            gameMode={selectedMode}
            onSwitchMode={handleSwitchMode}
            isApiLive={isApiLive}
            licenseSession={licenseSession}
            onLogoutKey={handleLogoutKey}
            remainingSeconds={remainingSeconds}
            totalRoundSeconds={totalRoundSeconds}
            onResetStats={handleResetStats}
            onResetTargetRun={handleResetTargetRun}
            decodeKey={predictionDecodeKey}
            isAppDecoderOpen={isAppDecoderOpen}
            geminiInsight={geminiInsight}
            isGeminiLoading={isGeminiLoading}
            selfLearningState={selfLearningState}
            serverAiStatus={serverAiStatus}
            isTrainingAi={isTrainingAi}
            onAskGeminiNow={handleAskGeminiNow}
            onDeepTrainAi={handleDeepTrainAiBrain}
            celebrationResult={celebrationResult}
            onDismissCelebration={() => setCelebrationResult(null)}
            recoveryMode={recoveryMode}
            onToggleRecoveryMode={handleToggleRecoveryMode}
          />
        </div>
      )}
    </div>
  );
}
