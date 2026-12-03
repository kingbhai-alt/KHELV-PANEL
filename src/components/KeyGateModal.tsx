import React, { useState, useEffect, useRef } from 'react';
import { BrandLogo } from './BrandLogo';
import { getDeviceFingerprint } from '../utils/deviceFingerprint';
import { verifyLicenseKey, LicenseSession } from '../services/licenseService';
import { sfx } from '../utils/audio';

interface KeyGateModalProps {
  onUnlocked: (session: LicenseSession) => void;
  initialError?: string;
}

export const KeyGateModal: React.FC<KeyGateModalProps> = ({
  onUnlocked,
  initialError,
}) => {
  const [keyInput, setKeyInput] = useState('');
  const [deviceInfo, setDeviceInfo] = useState<{
    deviceId: string;
    shortId: string;
    deviceLabel: string;
  } | null>(null);

  const [isLoading, setIsLoading] = useState(false);
  const [statusStep, setStatusStep] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>(initialError || '');
  const [copiedHw, setCopiedHw] = useState(false);
  const [showBindingInfo, setShowBindingInfo] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (initialError) {
      setErrorMsg(initialError);
    }
  }, [initialError]);

  useEffect(() => {
    getDeviceFingerprint().then((info) => {
      setDeviceInfo(info);
    });
  }, []);

  const handleCopyHwId = () => {
    if (!deviceInfo) return;
    navigator.clipboard.writeText(deviceInfo.deviceId);
    setCopiedHw(true);
    sfx.click();
    setTimeout(() => setCopiedHw(false), 2000);
  };

  const handleAuthenticate = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const clean = keyInput.trim();
    if (!clean) {
      setErrorMsg('Please paste or enter your encrypted license key.');
      inputRef.current?.focus();
      sfx.error();
      return;
    }

    setErrorMsg('');
    setIsLoading(true);
    sfx.click();

    setStatusStep('1/3 Decrypting license signature...');
    await new Promise((r) => setTimeout(r, 260));

    setStatusStep('2/3 Mounting 2,697+ round historical backtest engine...');
    await new Promise((r) => setTimeout(r, 260));

    setStatusStep('3/3 Binding hardware device fingerprint...');
    await new Promise((r) => setTimeout(r, 240));

    const result = await verifyLicenseKey(clean);

    if (result.valid && result.session) {
      setStatusStep('ACCESS GRANTED · Launching KHELV GAME PENEL...');
      sfx.win();
      setTimeout(() => {
        onUnlocked(result.session!);
      }, 320);
    } else {
      setIsLoading(false);
      setStatusStep('');
      setErrorMsg(result.message || 'Key verification failed. Access denied.');
      sfx.error();
    }
  };

  return (
    <div
      data-testid="key-gate-modal"
      className="fixed inset-0 z-[1000] flex items-start sm:items-center justify-center p-3 sm:p-5 nb-canvas overflow-y-auto animate-fade-up"
    >
      <div className="relative w-full max-w-md my-auto space-y-3 py-1">
        {/* 1. TOP YELLOW VIP ACCESS BANNER */}
        <div className="rounded-[22px] bg-[#F8CE3B] border-2 border-[#111318] shadow-[4px_4px_0px_#111318] px-3.5 py-2.5 flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-11 h-11 rounded-full border-2 border-[#111318] bg-[#111318] overflow-hidden shrink-0">
              <BrandLogo alt="KHELV GAME PENEL" className="w-full h-full rounded-full" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-sm sm:text-base font-black tracking-tight text-[#111318] uppercase truncate">
                KHELV GAME PENEL · VIP ACCESS
              </h2>
              <span className="inline-flex items-center gap-1 mt-0.5 px-2.5 py-0.5 rounded-full bg-[#111318] text-[#FAF8F2] font-mono text-[9px] font-extrabold tracking-wider">
                🔒 SECURE GATE
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              sfx.click();
              setErrorMsg('');
              setShowBindingInfo((v) => !v);
            }}
            title="Device Security Info"
            aria-label="Toggle Device Security Info"
            className="w-10 h-10 rounded-full bg-[#FF7597] hover:bg-[#ff5f87] border-2 border-[#111318] shadow-[2px_2px_0px_#111318] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none flex items-center justify-center text-[#111318] font-black text-base cursor-pointer shrink-0 transition-all"
          >
            {showBindingInfo ? '×' : '?'}
          </button>
        </div>

        {/* Optional Security Info Notice when ? button clicked */}
        {showBindingInfo && (
          <div className="rounded-2xl bg-[#38BDF8] border-2 border-[#111318] shadow-[3px_3px_0px_#111318] px-3.5 py-2.5 text-[11px] font-mono font-bold text-[#111318]">
            Hardware Policy: Every regular KHELV license key locks permanently to this Device Hardware ID upon first activation and enforces exact expiry.
          </div>
        )}

        {/* 2. SPLIT ANGLED BLACK + GOLDEN HERO CARD */}
        <div className="rounded-[22px] border-2 border-[#111318] shadow-[4px_4px_0px_#111318] overflow-hidden bg-[#F8CE3B] flex items-stretch min-h-[116px]">
          <div
            className="w-[41%] bg-[#111318] p-3.5 flex items-center justify-center gap-1.5 shrink-0 relative"
            style={{ clipPath: 'polygon(0 0, 86% 0, 100% 50%, 86% 100%, 0 100%)' }}
          >
            <div className="relative flex items-center">
              <div className="w-13 h-13 rounded-full border-2 border-[#F8CE3B] overflow-hidden bg-[#111318] shadow-[0_0_0_2px_#111318]">
                <BrandLogo alt="KHELV GAME PENEL" className="w-full h-full rounded-full" />
              </div>
              <div className="-ml-3 mt-4 w-8 h-9 rounded-lg bg-[#111318] border-2 border-[#F8CE3B] flex items-center justify-center text-[#F8CE3B] shadow-md">
                <svg viewBox="0 0 24 24" className="w-4.5 h-4.5" fill="none" stroke="currentColor" strokeWidth="2.4">
                  <path d="M12 2L4 5v6c0 5.5 3.4 10.6 8 12 4.6-1.4 8-6.5 8-12V5l-8-3z" />
                  <circle cx="12" cy="11" r="2" />
                  <path d="M12 13v3" />
                </svg>
              </div>
            </div>
          </div>

          <div className="flex-1 px-3.5 py-3.5 flex flex-col justify-center">
            <div className="font-display text-2xl sm:text-[26px] font-black tracking-tight text-[#111318] leading-none">
              UNLOCK
            </div>
            <div className="font-display text-sm sm:text-base font-black text-[#111318] mt-0.5 tracking-tight">
              AI PREDICTIONS
            </div>
            <div className="h-[2px] w-full bg-[#111318] my-2" />
            <div className="font-mono text-[10px] font-black text-[#111318] uppercase leading-tight tracking-wide">
              ENCRYPTED SERVER ACCESS REQUIRED
            </div>
          </div>
        </div>

        {/* 3. WHITE HARDWARE ID & LICENSE INPUT CARD */}
        <div className="rounded-[24px] bg-white border-2 border-[#111318] shadow-[4px_4px_0px_#111318] p-3.5 sm:p-4 space-y-3">
          {/* Device Hardware ID Sub-Card */}
          <div className="rounded-2xl bg-[#FAF8F2] border-2 border-[#111318] p-3">
            <div className="font-mono text-sm sm:text-base font-black text-[#111318] tracking-wide tabular-nums break-all">
              {deviceInfo ? deviceInfo.deviceId : 'SCANNING HARDWARE...'}
            </div>
            <div className="mt-2 flex items-center justify-between gap-2 flex-wrap">
              <span className="px-2.5 py-1 rounded-full bg-white border-[1.5px] border-[#111318] font-mono text-[10px] font-extrabold text-[#111318] uppercase">
                STATUS: LOCKED · {deviceInfo?.shortId || 'HW BOUND'}
              </span>
              <button
                onClick={handleCopyHwId}
                type="button"
                className="px-3 py-1 rounded-xl bg-[#F8CE3B] hover:bg-[#f2c324] nb-btn font-mono text-[11px] font-black text-[#111318] uppercase cursor-pointer"
              >
                {copiedHw ? 'COPIED ✓' : 'COPY ID'}
              </button>
            </div>
          </div>

          <p className="text-center font-mono text-[10px] font-extrabold text-[#111318]/80 uppercase tracking-wide">
            ENTER YOUR ENCRYPTED KEY OR LICENSE TO UNLOCK
          </p>

          {/* Primary Form */}
          <form onSubmit={handleAuthenticate} className="space-y-2.5">
            <button
              type="submit"
              data-testid="unlock-panel-btn"
              disabled={isLoading}
              className="w-full min-h-[48px] py-3 rounded-xl bg-[#4ADE80] hover:bg-[#3BD070] nb-btn text-[#111318] font-display font-black text-sm uppercase tracking-wider cursor-pointer disabled:opacity-55"
            >
              {isLoading ? 'VERIFYING ACCESS...' : 'CHECK ACCESS & ENTER →'}
            </button>

            <div className="flex items-stretch gap-2">
              <input
                ref={inputRef}
                id="license-key-input"
                data-testid="license-key-input"
                type="text"
                value={keyInput}
                onChange={(e) => setKeyInput(e.target.value)}
                placeholder="PASTE LICENSE KEY..."
                disabled={isLoading}
                className="flex-1 min-w-0 min-h-[44px] bg-white border-2 border-[#111318] focus:bg-[#FAF8F2] focus:outline-none rounded-xl px-3 py-2 text-xs font-mono font-bold text-[#111318] placeholder-[#64748B] uppercase tracking-wide"
              />
              <button
                type="button"
                onClick={() => handleAuthenticate()}
                disabled={isLoading}
                className="px-3 min-h-[44px] rounded-xl bg-[#F8CE3B] hover:bg-[#f2c324] nb-btn font-display font-black text-[11px] text-[#111318] uppercase whitespace-nowrap cursor-pointer disabled:opacity-55 shrink-0"
              >
                ACTIVATE →
              </button>
            </div>
          </form>

          {errorMsg && (
            <div className="p-3 rounded-xl bg-[#FFE4EA] border-2 border-[#111318] text-[#111318] text-xs font-mono leading-relaxed">
              <div className="font-black text-[#BE123C] uppercase mb-0.5">Authentication Rejected</div>
              <div className="font-semibold">{errorMsg}</div>
            </div>
          )}

          {isLoading && (
            <div className="p-3 rounded-xl bg-[#E0F2FE] border-2 border-[#111318] text-[#111318] text-xs font-mono font-bold">
              {statusStep}
            </div>
          )}
        </div>

        {/* 4. DARK CAPABILITIES CONTAINER (LAVENDER + SKY + CREAM TILES) */}
        <div className="rounded-[24px] bg-[#111318] border-2 border-[#111318] shadow-[4px_4px_0px_#111318] p-3.5 space-y-2.5">
          <div className="text-center font-display text-[11px] font-black tracking-widest text-[#F8CE3B] uppercase">
            ★ KHELV ENGINE CAPABILITIES ★
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-2xl bg-[#D8B4FE] border-2 border-[#FAF8F2]/25 p-3 text-center text-[#111318] flex flex-col justify-between gap-2">
              <div className="font-mono text-[10px] font-black uppercase">
                👑 UNLIMITED ENGINE
              </div>
              <div className="h-[1.5px] bg-[#111318]/25 w-full" />
              <div className="font-display text-lg font-black leading-none">
                34 ALGOS
              </div>
              <span className="inline-block px-2 py-0.5 rounded-full bg-[#111318] text-white font-mono text-[9px] font-bold uppercase">
                ZERO WIN CAP
              </span>
            </div>

            <div className="rounded-2xl bg-[#38BDF8] border-2 border-[#FAF8F2]/25 p-3 text-center text-[#111318] flex flex-col justify-between gap-2">
              <div className="font-mono text-[10px] font-black uppercase">
                ⚡ 4S DECODER
              </div>
              <div className="h-[1.5px] bg-[#111318]/25 w-full" />
              <div className="font-display text-lg font-black leading-none">
                2,697+ RDS
              </div>
              <span className="inline-block px-2 py-0.5 rounded-full bg-[#111318] text-white font-mono text-[9px] font-bold uppercase">
                20 CLUSTERS LIVE
              </span>
            </div>
          </div>

          <div className="rounded-xl bg-[#FEF9C3] border-2 border-[#FAF8F2]/20 py-2 px-3 text-center font-display text-[11px] font-black text-[#111318] uppercase tracking-wide">
            4,080 LENGTH 3–10 MATRIX + UNDER-2/3 RECOVERY
          </div>
        </div>

        {/* 5. BOTTOM SKY & YELLOW STATUS STRIPS */}
        <div className="rounded-2xl bg-[#38BDF8] border-2 border-[#111318] shadow-[3px_3px_0px_#111318] py-2.5 px-4 text-center font-display text-xs font-black text-[#111318] uppercase tracking-wide">
          🔐 HARDWARE DEVICE BINDING · 1-KEY = 1-DEVICE
        </div>
        <div className="rounded-2xl bg-[#F8CE3B] border-2 border-[#111318] shadow-[3px_3px_0px_#111318] py-2.5 px-4 text-center font-display text-xs font-black text-[#111318] uppercase tracking-wide">
          🛡️ KHELV GAME PENEL • ENCRYPTED SERVER GUARD ACTIVE
        </div>
      </div>
    </div>
  );
};
