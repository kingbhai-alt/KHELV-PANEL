import React, { useState } from 'react';
import { WinGoMode } from '../services/lotteryService';
import { LicenseSession } from '../services/licenseService';
import { GeminiLiveInsight, ServerAiStatus } from '../services/aiService';
import { PredictorTrendPatternResult } from '../logic/jujutsuEngine';
import { BrandLogo } from './BrandLogo';

interface SidebarControlRailProps {
  activeTab: 'hack' | 'pattern' | 'my';
  onSelectTab: (tab: 'hack' | 'pattern' | 'my') => void;
  gameMode: WinGoMode;
  availableModes: WinGoMode[];
  formatModeTitle: (m: WinGoMode) => string;
  onSwitchMode: (mode: WinGoMode) => void;
  isApiLive: boolean;
  currentPeriod: string;
  remainingSeconds: number;
  roundProgressPct: number;
  formatTimer: (sec: number) => string;
  currentLevel: number;
  sessionWins: number;
  sessionBestStreak: number;
  trendPattern?: PredictorTrendPatternResult;
  conservativeMode?: boolean;
  recoveryMode: boolean;
  onToggleRecoveryMode?: () => void;
  signalMode: 'UNLIMITED' | 'SURESHOT_FILTER';
  onToggleSignalMode: () => void;
  serverAiStatus: ServerAiStatus | null;
  geminiInsight: GeminiLiveInsight | null;
  isGeminiLoading: boolean;
  isTrainingAi: boolean;
  onAskGeminiNow?: () => void;
  onDeepTrainAi?: () => void;
  datasetCount: number;
  isMutedState: boolean;
  isVoiceOn: boolean;
  onToggleMute: () => void;
  onToggleVoice: () => void;
  licenseSession: LicenseSession | null;
  remainingTimeStr: string;
  onLogoutKey: () => void;
  isDrawer?: boolean;
  onCloseDrawer?: () => void;
}

export const SidebarControlRail: React.FC<SidebarControlRailProps> = ({
  activeTab,
  onSelectTab,
  gameMode,
  availableModes,
  formatModeTitle,
  onSwitchMode,
  isApiLive,
  currentPeriod,
  remainingSeconds,
  roundProgressPct,
  formatTimer,
  currentLevel,
  sessionWins,
  sessionBestStreak,
  trendPattern,
  conservativeMode = false,
  recoveryMode,
  onToggleRecoveryMode,
  signalMode,
  onToggleSignalMode,
  serverAiStatus,
  geminiInsight,
  isGeminiLoading,
  isTrainingAi,
  onAskGeminiNow,
  onDeepTrainAi,
  datasetCount,
  isMutedState,
  isVoiceOn,
  onToggleMute,
  onToggleVoice,
  licenseSession,
  remainingTimeStr,
  onLogoutKey,
  isDrawer = false,
  onCloseDrawer,
}) => {
  const [showModeList, setShowModeList] = useState(false);
  const [showDeviceInfo, setShowDeviceInfo] = useState(false);

  const nvidiaConfigured = Boolean(serverAiStatus?.nvidiaConfigured);
  const nvidiaAttempts = serverAiStatus?.nvidiaCallsAttempted ?? 0;
  const nvidiaSucceeded = serverAiStatus?.nvidiaCallsSucceeded ?? 0;
  const nvidiaTokens = serverAiStatus?.nvidiaTokensUsed ?? 0;
  const nvidiaError = serverAiStatus?.nvidiaLastError;

  const geminiConfigured = Boolean(serverAiStatus?.geminiConfigured);
  const geminiAttempts = serverAiStatus?.geminiCallsAttempted ?? 0;
  const geminiSucceeded = serverAiStatus?.geminiCallsSucceeded ?? 0;
  const geminiError = serverAiStatus?.geminiLastError;

  const gpt61Configured = Boolean(serverAiStatus?.gpt61Configured);
  const gpt61Succeeded = serverAiStatus?.gpt61CallsSucceeded ?? 0;
  const gpt61Error = serverAiStatus?.gpt61LastError;

  const isNvidiaVerifiedLive =
    geminiInsight?.provider === 'NVIDIA_NIM' ||
    (nvidiaConfigured && nvidiaSucceeded > 0 && !nvidiaError);
  const isGeminiVerifiedLive =
    (geminiInsight?.provider === 'GEMINI' && geminiInsight.ok) ||
    (geminiConfigured && geminiSucceeded > 0 && !geminiError);
  const isGpt61VerifiedLive =
    geminiInsight?.provider === 'XINGCHI_GPT61_SOL' ||
    (gpt61Configured && gpt61Succeeded > 0 && !gpt61Error);

  const aiStatusChip = isGeminiLoading
    ? { label: 'AI THINKING...', bg: 'bg-[#F8CE3B]' }
    : isNvidiaVerifiedLive
    ? {
        label: `NVIDIA LIVE${
          geminiInsight?.latencyMs
            ? ` · ${geminiInsight.latencyMs}ms`
            : serverAiStatus?.nvidiaLastLatencyMs
            ? ` · ${serverAiStatus.nvidiaLastLatencyMs}ms`
            : ''
        }`,
        bg: 'bg-[#4ADE80]',
      }
    : isGeminiVerifiedLive
    ? {
        label: `GEMINI 4 FREE${
          geminiInsight?.latencyMs
            ? ` · ${geminiInsight.latencyMs}ms`
            : serverAiStatus?.geminiLastLatencyMs
            ? ` · ${serverAiStatus.geminiLastLatencyMs}ms`
            : ''
        }`,
        bg: 'bg-[#4ADE80]',
      }
    : nvidiaConfigured && !nvidiaError
    ? { label: 'NVIDIA ARMED', bg: 'bg-[#38BDF8]' }
    : geminiConfigured
    ? { label: 'GEMINI 4 READY', bg: 'bg-[#38BDF8]' }
    : isGpt61VerifiedLive
    ? { label: 'GPT-6.1 LIVE', bg: 'bg-[#4ADE80]' }
    : { label: '34-ALGO QUANT', bg: 'bg-[#38BDF8]' };

  const activeCallsLabel = nvidiaConfigured ? 'NVIDIA CALLS' : 'GEMINI CALLS';
  const activeCallsText = nvidiaConfigured
    ? `${nvidiaSucceeded}/${nvidiaAttempts} OK`
    : `${geminiSucceeded}/${geminiAttempts} OK`;
  const activeRightLabel = nvidiaConfigured ? 'TOKENS / NIM' : 'ENGINE';
  const activeRightValue = nvidiaConfigured
    ? nvidiaTokens > 0
      ? `${nvidiaTokens.toLocaleString()} tok`
      : 'NIM READY'
    : geminiConfigured
    ? 'GEMINI-4 FREE'
    : '34-ALGO CORE';
  const activeDiagnosticError =
    nvidiaConfigured && nvidiaError && !isGeminiVerifiedLive
      ? `NVIDIA: ${nvidiaError}`
      : !nvidiaConfigured && geminiConfigured && geminiError && !isGeminiVerifiedLive
      ? `Gemini: ${geminiError}`
      : null;

  const bootstrapCount = serverAiStatus?.totalBootstrapDraws || datasetCount;
  const tradesLearned = serverAiStatus?.totalTradesLearned ?? 0;

  return (
    <div className="flex flex-col gap-2 text-[#111318]">
      {/* Brand + Close (mobile drawer) */}
      <div className="flex items-center justify-between gap-2 pb-1.5 border-b-2 border-[#111318]">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-8 h-8 rounded-full border-2 border-[#111318] bg-[#111318] overflow-hidden shrink-0 shadow-[2px_2px_0px_#111318]">
            <BrandLogo alt="KHELV GAME PENEL" className="w-full h-full rounded-full" />
          </div>
          <div className="min-w-0">
            <div className="font-display font-black text-sm tracking-tight uppercase truncate">
              KHELV GAME PENEL
            </div>
            <div className="flex items-center gap-1.5 text-[10px] font-mono font-bold">
              <span className="inline-flex items-center gap-1 text-[#15803D]">
                <span className="w-2 h-2 rounded-full bg-[#4ADE80] border border-[#111318]" />
                {isApiLive ? 'LIVE SYNC' : 'BUFFER'}
              </span>
              <span className="px-1.5 py-0.2 rounded-full bg-[#F8CE3B] border border-[#111318] text-[9px] font-black">
                UNLIMITED
              </span>
            </div>
          </div>
        </div>
        {isDrawer && onCloseDrawer && (
          <button
            type="button"
            onClick={onCloseDrawer}
            aria-label="Close sidebar drawer"
            className="w-8 h-8 rounded-xl bg-[#FAF8F2] border-2 border-[#111318] font-black text-sm flex items-center justify-center cursor-pointer"
          >
            ×
          </button>
        )}
      </div>

      {/* Primary Workspace Navigation */}
      <nav aria-label={isDrawer ? 'Mobile workspace sections' : 'Primary workspace sections'} className="space-y-1">
        <div className="text-[10px] font-mono font-black uppercase tracking-wider text-[#64748B] px-1">
          Workspace
        </div>
        {[
          { id: 'hack' as const, label: 'Command Desk', activeBg: 'bg-[#F8CE3B]', testId: isDrawer ? 'drawer-tab-command' : 'tab-command-desk' },
          { id: 'pattern' as const, label: 'Pattern & AI Lab', activeBg: 'bg-[#38BDF8]', testId: isDrawer ? 'drawer-tab-pattern' : 'tab-pattern-lab' },
          { id: 'my' as const, label: 'System & AI Memory', activeBg: 'bg-[#4ADE80]', testId: isDrawer ? 'drawer-tab-system' : 'tab-system-ai' },
        ].map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              data-testid={item.testId}
              onClick={() => {
                onSelectTab(item.id);
                onCloseDrawer?.();
              }}
              className={`w-full text-left px-3 py-1.5 rounded-xl font-display font-black text-xs flex items-center justify-between transition-all cursor-pointer border-2 ${
                isActive
                  ? `${item.activeBg} text-[#111318] border-[#111318] shadow-[3px_3px_0px_#111318]`
                  : 'bg-[#FAF8F2] text-[#111318]/80 border-[#111318]/20 hover:border-[#111318] hover:bg-white'
              }`}
            >
              <span>{item.label}</span>
              <span className="font-mono text-[10px] font-black">{isActive ? '●' : '→'}</span>
            </button>
          );
        })}
      </nav>

      {/* Active Mode Switcher */}
      <div className="relative">
        <div className="text-[10px] font-mono font-black uppercase tracking-wider text-[#64748B] px-1 mb-1">
          Game Stream
        </div>
        <button
          type="button"
          data-testid={isDrawer ? 'drawer-mode-switcher-btn' : 'mode-switcher-btn'}
          onClick={() => setShowModeList(!showModeList)}
          className="w-full min-h-[34px] px-3 py-1.5 rounded-xl bg-[#F8CE3B] hover:bg-[#f2c324] nb-btn font-mono text-xs font-black flex items-center justify-between cursor-pointer"
        >
          <span>{formatModeTitle(gameMode)}</span>
          <span className="text-[10px]">{showModeList ? '▲' : '▼'}</span>
        </button>

        {showModeList && (
          <div className="mt-1.5 bg-white border-2 border-[#111318] shadow-[3px_3px_0px_#111318] rounded-xl p-1 space-y-1">
            {availableModes.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                  onSwitchMode(m);
                  setShowModeList(false);
                  onCloseDrawer?.();
                }}
                className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-mono font-black cursor-pointer ${
                  gameMode === m
                    ? 'bg-[#F8CE3B] text-[#111318] border border-[#111318]'
                    : 'text-[#111318] hover:bg-[#FAF8F2]'
                }`}
              >
                {formatModeTitle(m)}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* High-Level System Status Indicators */}
      <section className="rounded-2xl bg-[#FAF8F2] border-2 border-[#111318] p-2 space-y-1.5 font-mono text-[11px] tabular-nums">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-black uppercase text-[#64748B]">System Status</span>
          <span className="px-2 py-0.5 rounded bg-[#F8CE3B] border border-[#111318] font-black text-[10px]">
            {formatTimer(remainingSeconds)}
          </span>
        </div>

        <div className="flex items-center justify-between text-[11px]">
          <span className="text-[#64748B] font-bold">Period</span>
          <span className="font-black text-[#111318]">#{currentPeriod?.slice(-6) || '------'}</span>
        </div>

        <div className="h-2 w-full rounded-full bg-white border border-[#111318] overflow-hidden">
          <div
            className="h-full bg-[#4ADE80] transition-[width] duration-300"
            style={{ width: `${roundProgressPct}%` }}
          />
        </div>

        <div className="grid grid-cols-2 gap-1.5 pt-0.5 text-[10px]">
          <div className="p-1.5 rounded-lg bg-white border border-[#111318]">
            <div className="text-[#64748B] font-bold text-[9px]">SESSION WINS</div>
            <div className="font-black text-[#15803D]">
              {sessionWins} <span className="text-[#64748B] font-bold">· Strk {sessionBestStreak}</span>
            </div>
          </div>
          <div className="p-1.5 rounded-lg bg-white border border-[#111318]">
            <div className="text-[#64748B] font-bold text-[9px]">LEVEL / TREND</div>
            <div className="font-black text-[#111318] truncate">
              L{currentLevel} · {trendPattern?.pattern || 'NEUTRAL'}
            </div>
          </div>
        </div>

        {conservativeMode && (
          <div className="px-2 py-1 rounded-lg bg-[#FEF3C7] border border-[#111318] text-[10px] font-black text-[#111318]">
            CONSERVATIVE SHIELD ARMED
          </div>
        )}
      </section>

      {/* Commander AI Telemetry & Training Buttons */}
      <section className="rounded-2xl bg-[#F3E8FF] border-2 border-[#111318] p-2 space-y-1.5 font-mono text-[10px] tabular-nums">
        <div className="flex items-center justify-between gap-1.5">
          <span className="font-display font-black text-xs uppercase text-[#111318]">
            AI Commander
          </span>
          <span
            data-testid={isDrawer ? 'drawer-ai-status-badge' : 'sidebar-ai-status-badge'}
            className={`px-2 py-0.5 rounded-full border border-[#111318] font-black text-[9px] whitespace-nowrap ${aiStatusChip.bg}`}
          >
            {aiStatusChip.label}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <div className="p-1.5 rounded-lg bg-white border border-[#111318]">
            <span className="text-[#64748B] font-bold block text-[9px]">BOOTSTRAP</span>
            <strong className="font-black text-[#111318]">{bootstrapCount} Rds</strong>
          </div>
          <div className="p-1.5 rounded-lg bg-white border border-[#111318]">
            <span className="text-[#64748B] font-bold block text-[9px]">LEARNED</span>
            <strong className="font-black text-[#7E22CE]">{tradesLearned} Trades</strong>
          </div>
          <div className="p-1.5 rounded-lg bg-white border border-[#111318]">
            <span className="text-[#64748B] font-bold block text-[9px]">{activeCallsLabel}</span>
            <strong className="font-black text-[#111318]">{activeCallsText}</strong>
          </div>
          <div className="p-1.5 rounded-lg bg-white border border-[#111318]">
            <span className="text-[#64748B] font-bold block text-[9px]">{activeRightLabel}</span>
            <strong className="font-black text-[#0369A1] truncate block">{activeRightValue}</strong>
          </div>
        </div>

        <div className="flex items-center justify-between gap-1 px-2 py-1 rounded-lg bg-white border border-[#111318] text-[9px] font-bold">
          <span className="text-[#64748B]">NVIDIA NIM</span>
          <span className={nvidiaConfigured ? 'text-[#15803D] font-black' : 'text-[#0369A1] font-black'}>
            {nvidiaConfigured ? 'ARMED (SECRET SET)' : 'READY FOR SECRET'}
          </span>
        </div>

        {activeDiagnosticError && (
          <div
            data-testid="ai-error-diagnostic"
            className="p-1.5 rounded-lg bg-[#FFE4EA] border border-[#111318] text-[#BE123C] text-[9px] font-bold leading-snug break-words"
          >
            {activeDiagnosticError}
          </div>
        )}

        {/* Persistent AI Training & Control Actions */}
        <div className="space-y-1.5 pt-0.5">
          {onDeepTrainAi && (
            <button
              type="button"
              data-testid={isDrawer ? 'drawer-deep-train-btn' : 'sidebar-deep-train-btn'}
              disabled={isTrainingAi}
              onClick={onDeepTrainAi}
              className="w-full min-h-[34px] px-3 py-1 rounded-xl bg-[#111318] hover:bg-[#272B36] text-[#F8CE3B] border-2 border-[#111318] font-display font-black text-xs uppercase cursor-pointer disabled:opacity-60"
            >
              {isTrainingAi ? 'Training A-Z...' : 'Deep Train A-Z'}
            </button>
          )}

          {onAskGeminiNow && (
            <button
              type="button"
              data-testid={isDrawer ? 'drawer-sync-ai-btn' : 'sidebar-sync-ai-btn'}
              disabled={isGeminiLoading}
              onClick={onAskGeminiNow}
              className="w-full min-h-[32px] px-3 py-1 rounded-xl bg-white hover:bg-[#F8CE3B] nb-btn text-[#111318] font-display font-black text-xs uppercase cursor-pointer disabled:opacity-60"
            >
              {isGeminiLoading ? 'Syncing Live AI...' : 'Sync Live AI Now'}
            </button>
          )}

          {onToggleRecoveryMode && (
            <button
              type="button"
              data-testid={isDrawer ? 'drawer-recovery-toggle' : 'recovery-mode-toggle'}
              aria-pressed={Boolean(recoveryMode)}
              onClick={onToggleRecoveryMode}
              className={`w-full min-h-[32px] px-3 py-1 rounded-xl border-2 border-[#111318] font-mono font-black text-[10px] cursor-pointer transition-colors ${
                recoveryMode
                  ? 'bg-[#FF7597] text-[#111318] shadow-[2px_2px_0px_#111318]'
                  : 'bg-white text-[#111318] hover:bg-[#FEF3C7]'
              }`}
            >
              {recoveryMode ? 'Recovery Mode: ON (Shift)' : 'Recovery Mode: OFF'}
            </button>
          )}

          <button
            type="button"
            data-testid={isDrawer ? 'drawer-signal-mode-toggle' : 'sidebar-signal-mode-toggle'}
            onClick={onToggleSignalMode}
            className={`w-full min-h-[32px] px-3 py-1 rounded-xl border-2 border-[#111318] font-mono font-black text-[10px] cursor-pointer transition-colors ${
              signalMode === 'UNLIMITED'
                ? 'bg-[#38BDF8] text-[#111318]'
                : 'bg-[#F8CE3B] text-[#111318]'
            }`}
          >
            {signalMode === 'UNLIMITED' ? 'Signal: Unlimited Stream' : 'Signal: Sureshot >=4/5'}
          </button>
        </div>
      </section>

      {/* Audio + License Footer */}
      <div className="pt-0.5 space-y-1.5 font-mono text-[10px]">
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={onToggleMute}
            className="min-h-[30px] px-2 py-1 rounded-xl bg-white hover:bg-[#FAF8F2] nb-btn font-black cursor-pointer"
          >
            {isMutedState ? 'SFX OFF' : 'SFX ON'}
          </button>
          <button
            type="button"
            onClick={onToggleVoice}
            className="min-h-[30px] px-2 py-1 rounded-xl bg-white hover:bg-[#FAF8F2] nb-btn font-black cursor-pointer"
          >
            {isVoiceOn ? 'VOICE ON' : 'VOICE OFF'}
          </button>
        </div>

        <div className="p-2 rounded-xl bg-[#FAF8F2] border-2 border-[#111318] space-y-1">
          <div className="flex items-center justify-between gap-1">
            <span className="font-black text-[#111318] truncate">
              {licenseSession?.tier || 'VIP'} · {remainingTimeStr || 'ACTIVE'}
            </span>
            <button
              type="button"
              onClick={() => setShowDeviceInfo(!showDeviceInfo)}
              className="underline font-black text-[9px] cursor-pointer shrink-0"
            >
              {showDeviceInfo ? 'Hide' : 'Key'}
            </button>
          </div>
          {showDeviceInfo && (
            <div className="pt-1 border-t border-[#111318]/20 space-y-1.5">
              <div className="text-[9px] text-[#64748B] font-bold break-all">
                HW: {licenseSession?.deviceId}
              </div>
              <button
                type="button"
                onClick={onLogoutKey}
                className="w-full py-1.5 rounded-lg bg-[#FF7597] hover:bg-[#ff5f87] border border-[#111318] font-black text-[10px] text-[#111318] cursor-pointer"
              >
                Change Key
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
