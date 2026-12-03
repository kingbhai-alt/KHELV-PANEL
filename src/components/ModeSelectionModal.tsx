import React, { useState } from 'react';
import { WinGoMode } from '../services/lotteryService';
import { LicenseSession } from '../services/licenseService';
import { BrandLogo } from './BrandLogo';

interface ModeSelectionModalProps {
  licenseSession: LicenseSession;
  onSelectMode: (mode: WinGoMode) => void;
}

export const ModeSelectionModal: React.FC<ModeSelectionModalProps> = ({
  licenseSession,
  onSelectMode,
}) => {
  const [selected, setSelected] = useState<WinGoMode | null>(null);
  const [isConnecting, setIsConnecting] = useState(false);
  const [statusText, setStatusText] = useState('');

  const handleSelect = async (mode: WinGoMode) => {
    setSelected(mode);
    setIsConnecting(true);
    setStatusText(`Loading 2,697+ Round Historical DB for WinGo ${mode}...`);
    await new Promise((r) => setTimeout(r, 300));
    setStatusText(`Arming 34 Algorithms, 20 Clusters & Under-Level Shield Engine...`);
    await new Promise((r) => setTimeout(r, 260));
    onSelectMode(mode);
  };

  const modes: {
    id: WinGoMode;
    title: string;
    interval: string;
    tag: string;
    desc: string;
    cardBg: string;
    badgeBg: string;
  }[] = [
    {
      id: '1M',
      title: 'WinGo 1M',
      interval: '60s ROUND',
      tag: '2,697+ DB BACKTESTED',
      desc: '34-Algo Ultra Convergence + CTW-5 + 170K Calcs · Unlimited Continuous Flow',
      cardBg: 'bg-[#DCFCE7] hover:bg-[#bbf7d0]',
      badgeBg: 'bg-[#4ADE80]',
    },
    {
      id: 'TRX_1M',
      title: 'TRX WinGo 1M',
      interval: '60s BLOCK',
      tag: 'TRON BLOCKCHAIN',
      desc: 'TRX Hash Live Sync · 0-4 Small | 5-9 Big + 9X Single Jackpot',
      cardBg: 'bg-[#E0F2FE] hover:bg-[#bae6fd]',
      badgeBg: 'bg-[#38BDF8]',
    },
    {
      id: 'K3_1M',
      title: 'K3 WinGo 1M',
      interval: '60s DICE',
      tag: 'K3 SUM 3-18 LIVE',
      desc: '3-10 Small | 11-18 Big · Bell-Curve Sum & Single Jackpot Routing',
      cardBg: 'bg-[#FEF3C7] hover:bg-[#fde68a]',
      badgeBg: 'bg-[#F8CE3B]',
    },
    {
      id: '30S',
      title: 'WinGo 30S',
      interval: '30s RAPID',
      tag: 'HIGH FREQUENCY',
      desc: 'Rapid Scalping Mode · Real-Time 34-Algo + Length 3-10 Consensus',
      cardBg: 'bg-[#F3E8FF] hover:bg-[#e9d5ff]',
      badgeBg: 'bg-[#D8B4FE]',
    },
  ];

  return (
    <div
      data-testid="mode-selection-modal"
      className="fixed inset-0 z-[1000] flex items-start sm:items-center justify-center p-3 sm:p-6 nb-canvas overflow-y-auto animate-fade-up"
    >
      <div className="relative w-full max-w-2xl my-auto space-y-3.5 py-2">
        {/* Top Golden Banner */}
        <div className="rounded-[22px] bg-[#F8CE3B] border-2 border-[#111318] shadow-[4px_4px_0px_#111318] px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-12 h-12 rounded-full border-2 border-[#111318] bg-[#111318] overflow-hidden shrink-0">
              <BrandLogo alt="KHELV GAME PENEL" className="w-full h-full rounded-full" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-display text-base sm:text-xl font-black tracking-tight text-[#111318] uppercase">
                  KHELV GAME PENEL
                </h2>
                <span className="text-[10px] px-2.5 py-0.5 rounded-full bg-[#111318] text-[#F8CE3B] font-mono font-bold">
                  UNLIMITED ENGINE
                </span>
              </div>
              <p className="text-[11px] text-[#111318] font-mono font-bold mt-0.5 truncate">
                License: {licenseSession.tier} · Select Market Feed to Launch Command Desk
              </p>
            </div>
          </div>
        </div>

        {/* Main White Mode Grid Card */}
        <div className="rounded-[26px] bg-white border-2 border-[#111318] shadow-[5px_5px_0px_#111318] p-4 sm:p-6 text-[#111318]">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 mb-4">
            {modes.map((m) => {
              const isThisSelected = selected === m.id;
              return (
                <button
                  key={m.id}
                  data-testid={`mode-card-${m.id}`}
                  onClick={() => handleSelect(m.id)}
                  disabled={isConnecting}
                  className={`w-full p-4 rounded-2xl nb-btn text-left cursor-pointer flex flex-col justify-between gap-3 ${
                    m.cardBg
                  } ${isThisSelected ? 'ring-4 ring-[#111318]/25' : ''}`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="font-display text-base sm:text-lg font-black text-[#111318]">
                        {m.title}
                      </span>
                      <span
                        className={`text-[10px] font-mono px-2.5 py-0.5 rounded-full border-2 border-[#111318] font-black text-[#111318] tabular-nums ${m.badgeBg}`}
                      >
                        {m.interval}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#111318]/85 leading-relaxed font-mono font-semibold">
                      {m.desc}
                    </p>
                  </div>

                  <div className="flex items-center justify-between pt-2.5 border-t-2 border-dashed border-[#111318]/25 text-[10px] font-mono font-black text-[#111318]">
                    <span>{m.tag}</span>
                    <span className="px-2.5 py-0.5 rounded-full bg-[#111318] text-[#FAF8F2]">
                      LAUNCH &rarr;
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {isConnecting && (
            <div className="p-3.5 rounded-2xl bg-[#F8CE3B] border-2 border-[#111318] shadow-[2px_2px_0px_#111318] text-[#111318] text-xs font-mono font-black flex items-center gap-2.5 mb-3">
              <span className="w-2.5 h-2.5 rounded-full bg-[#111318] inline-block animate-ping" />
              <span>{statusText}</span>
            </div>
          )}

          <div className="rounded-xl bg-[#FAF8F2] border-2 border-[#111318] py-2 px-3 text-[11px] text-[#111318] font-mono font-bold text-center">
            Hardware Bound: {licenseSession.deviceId.slice(0, 18)}... · 34 Algorithms &amp; 20 Clusters Armed
          </div>
        </div>
      </div>
    </div>
  );
};
