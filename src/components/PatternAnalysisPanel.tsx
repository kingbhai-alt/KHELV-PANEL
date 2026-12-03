import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import { DrawItem, WinGoMode, isK3Game } from '../services/lotteryService';
import { ClusterVote, get_big_small, UserCalculationDetail, DynamicTrendRecognitionResult } from '../logic/jujutsuEngine';
import { BacktestSummary } from '../logic/backtestEngine';
import { PatternMomentumWidget } from './PatternMomentumWidget';
import { MarketVolatilityHeatmap } from './MarketVolatilityHeatmap';
import { GameBall3D } from './GameBall3D';

interface PatternAnalysisPanelProps {
  gameMode: WinGoMode;
  drawItems: DrawItem[];
  clusterVotes?: ClusterVote[];
  consensusRate?: number;
  userCalcDetail?: UserCalculationDetail;
  backtestSummary?: BacktestSummary;
  dtrAnalysis?: DynamicTrendRecognitionResult;
  currentPrediction?: {
    period: string;
    prediction: 'BIG' | 'SMALL' | '---';
    predictedNumbers?: [number, number];
  };
}

export const PatternAnalysisPanel: React.FC<PatternAnalysisPanelProps> = ({
  gameMode,
  drawItems,
  clusterVotes = [],
  consensusRate = 95,
  userCalcDetail,
  backtestSummary,
  dtrAnalysis,
  currentPrediction,
}) => {
  const heatmapRef = useRef<SVGSVGElement | null>(null);
  const streakBarRef = useRef<SVGSVGElement | null>(null);
  const [selectedCell, setSelectedCell] = useState<{
    period: string;
    number: number;
    size: 'BIG' | 'SMALL';
    pattern: string;
    streakLen: number;
  } | null>(null);

  // Legacy D3 heatmap widgets preserved in codebase without deletion, hidden from active UI
  const SHOW_LEGACY_HEATMAPS = false;

  const isK3 = isK3Game(gameMode);

  const outcomes = useMemo(() => {
    return (drawItems || []).slice(0, 50).map((item, idx, arr) => {
      const num = Number(item.number) || 0;
      const size = get_big_small(num, isK3);
      const shortPeriod =
        item.issueNumber.length > 4 ? item.issueNumber.slice(-4) : item.issueNumber;

      let streakLen = 1;
      for (let j = idx + 1; j < arr.length; j++) {
        if (get_big_small(Number(arr[j].number), isK3) === size) {
          streakLen++;
        } else {
          break;
        }
      }

      let pattern = 'Single Step';
      if (streakLen >= 4) pattern = `Super Dragon (${streakLen}x)`;
      else if (streakLen >= 2) pattern = `Streak (${streakLen}x)`;
      else if (idx < arr.length - 1 && get_big_small(Number(arr[idx + 1].number), isK3) !== size) {
        pattern = 'ZigZag Alternation';
      }

      return {
        period: item.issueNumber,
        shortPeriod,
        number: num,
        size,
        streakLen,
        pattern,
      };
    });
  }, [drawItems, isK3]);

  const streakCounts = useMemo(() => {
    const counts = { '1x': 0, '2x': 0, '3x': 0, '4x+': 0 };
    let currentRun = 1;
    for (let i = 0; i < outcomes.length; i++) {
      if (i < outcomes.length - 1 && outcomes[i].size === outcomes[i + 1].size) {
        currentRun++;
      } else {
        if (currentRun === 1) counts['1x']++;
        else if (currentRun === 2) counts['2x']++;
        else if (currentRun === 3) counts['3x']++;
        else counts['4x+']++;
        currentRun = 1;
      }
    }
    return counts;
  }, [outcomes]);

  const bigCount = outcomes.filter((o) => o.size === 'BIG').length;
  const smallCount = outcomes.length - bigCount;
  const bigPercent = outcomes.length > 0 ? Math.round((bigCount / outcomes.length) * 100) : 50;

  // D3.JS TREND HEATMAP MATRIX (Last 50 Outcomes — Neo-Brutalist Cream Palette)
  useEffect(() => {
    if (!heatmapRef.current || outcomes.length === 0) return;

    const svg = d3.select(heatmapRef.current);
    svg.selectAll('*').remove();

    const cols = 10;
    const rows = 5;
    const cellWidth = 34;
    const cellHeight = 34;
    const gap = 4;
    const width = cols * (cellWidth + gap);
    const height = rows * (cellHeight + gap);

    svg.attr('viewBox', `0 0 ${width} ${height}`).attr('width', '100%').attr('height', '100%');

    const g = svg.append('g');

    outcomes.slice(0, 50).forEach((d, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = col * (cellWidth + gap);
      const y = row * (cellHeight + gap);

      const cellGroup = g
        .append('g')
        .attr('transform', `translate(${x}, ${y})`)
        .attr('class', 'cursor-pointer')
        .on('click', () => {
          setSelectedCell(d);
        });

      const isBig = d.size === 'BIG';
      const isJackpot = d.number === 0 || d.number === 5;

      cellGroup
        .append('rect')
        .attr('width', cellWidth)
        .attr('height', cellHeight)
        .attr('rx', 6)
        .attr('fill', isJackpot ? '#F3E8FF' : isBig ? '#FEF3C7' : '#E0F2FE')
        .attr('stroke', '#111318')
        .attr('stroke-width', isJackpot ? 2.2 : 1.5);

      cellGroup
        .append('text')
        .attr('x', cellWidth / 2)
        .attr('y', 10)
        .attr('text-anchor', 'middle')
        .attr('font-size', '7.5px')
        .attr('font-weight', '700')
        .attr('font-family', 'monospace')
        .attr('fill', '#475569')
        .text(d.shortPeriod);

      cellGroup
        .append('text')
        .attr('x', cellWidth / 2)
        .attr('y', 23)
        .attr('text-anchor', 'middle')
        .attr('font-size', '12px')
        .attr('font-weight', '900')
        .attr('font-family', 'monospace')
        .attr('fill', '#111318')
        .text(d.number);

      cellGroup
        .append('text')
        .attr('x', cellWidth - 3)
        .attr('y', cellHeight - 3)
        .attr('text-anchor', 'end')
        .attr('font-size', '7px')
        .attr('font-weight', '900')
        .attr('fill', isBig ? '#B45309' : '#0369A1')
        .text(isBig ? 'B' : 'S');
    });
  }, [outcomes]);

  // D3.JS STREAK FREQUENCY BAR CHART (Neo-Brutalist Ink & Tactile Bars)
  useEffect(() => {
    if (!streakBarRef.current) return;

    const svg = d3.select(streakBarRef.current);
    svg.selectAll('*').remove();

    const data = [
      { label: '1x ZigZag', count: streakCounts['1x'], color: '#38BDF8' },
      { label: '2x Pair', count: streakCounts['2x'], color: '#D8B4FE' },
      { label: '3x Tri', count: streakCounts['3x'], color: '#F8CE3B' },
      { label: '4x+ Dragon', count: streakCounts['4x+'], color: '#4ADE80' },
    ];

    const margin = { top: 15, right: 15, bottom: 25, left: 25 };
    const width = 360 - margin.left - margin.right;
    const height = 120 - margin.top - margin.bottom;

    svg.attr('viewBox', `0 0 360 120`).attr('width', '100%').attr('height', '100%');

    const g = svg
      .append('g')
      .attr('transform', `translate(${margin.left}, ${margin.top})`);

    const x = d3
      .scaleBand()
      .range([0, width])
      .domain(data.map((d) => d.label))
      .padding(0.3);

    const maxCount = Math.max(...data.map((d) => d.count), 5);
    const y = d3.scaleLinear().range([height, 0]).domain([0, maxCount]);

    g.append('g')
      .attr('stroke', '#CBD5E1')
      .attr('stroke-dasharray', '2,2')
      .call(d3.axisLeft(y).ticks(3).tickSize(-width).tickFormat(() => ''));

    g.selectAll('.bar')
      .data(data)
      .enter()
      .append('rect')
      .attr('x', (d) => x(d.label) || 0)
      .attr('width', x.bandwidth())
      .attr('y', (d) => y(d.count))
      .attr('height', (d) => height - y(d.count))
      .attr('rx', 5)
      .attr('fill', (d) => d.color)
      .attr('stroke', '#111318')
      .attr('stroke-width', 1.8);

    g.selectAll('.val-text')
      .data(data)
      .enter()
      .append('text')
      .attr('x', (d) => (x(d.label) || 0) + x.bandwidth() / 2)
      .attr('y', (d) => y(d.count) - 4)
      .attr('text-anchor', 'middle')
      .attr('font-size', '10px')
      .attr('font-weight', '900')
      .attr('font-family', 'monospace')
      .attr('fill', '#111318')
      .text((d) => `${d.count}`);

    g.append('g')
      .attr('transform', `translate(0, ${height})`)
      .call(d3.axisBottom(x).tickSize(0))
      .selectAll('text')
      .attr('fill', '#111318')
      .attr('font-weight', '700')
      .attr('font-size', '9px')
      .attr('font-family', 'sans-serif')
      .attr('dy', '8px');

    g.select('.domain').remove();
  }, [streakCounts]);

  return (
    <main className="flex-1 p-3 sm:p-5 space-y-4 text-[#111318]">
      {/* Header Summary Card */}
      <div className="rounded-[24px] bg-white border-2 border-[#111318] shadow-[4px_4px_0px_#111318] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
          <h2 className="font-display font-black text-sm sm:text-base text-[#111318] tracking-wide uppercase">
            KHELV GAME PENEL · 34-ALGO BACKTEST &amp; D3 PATTERN LAB
          </h2>
          <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-[#4ADE80] text-[#111318] font-mono font-black border-2 border-[#111318]">
            {gameMode} · {backtestSummary?.datasetSize ?? drawItems.length} ROUNDS TESTED
          </span>
        </div>
        <p className="text-xs text-[#111318]/80 font-medium">
          Full historical dataset backtesting across 34 quantitative algorithms (Length 3–10 Matrix + Mirror, Dragon, ZigZag &amp; Staircase Shield), 12 chronological market regime blocks, 170,000 differentiated calculations, and 20 consensus clusters.
        </p>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-3 font-mono tabular-nums">
          <div className="p-2.5 rounded-xl bg-[#FAF8F2] border-2 border-[#111318] text-center">
            <div className="text-[10px] text-[#64748B] font-bold uppercase">Window Sample</div>
            <div className="text-sm font-black text-[#0369A1]">{outcomes.length}/50</div>
          </div>
          <div className="p-2.5 rounded-xl bg-[#FEF3C7] border-2 border-[#111318] text-center">
            <div className="text-[10px] text-[#111318] font-bold uppercase">Big Ratio</div>
            <div className="text-sm font-black text-[#111318]">{bigPercent}% ({bigCount})</div>
          </div>
          <div className="p-2.5 rounded-xl bg-[#E0F2FE] border-2 border-[#111318] text-center">
            <div className="text-[10px] text-[#111318] font-bold uppercase">Small Ratio</div>
            <div className="text-sm font-black text-[#111318]">{100 - bigPercent}% ({smallCount})</div>
          </div>
          <div className="p-2.5 rounded-xl bg-[#DCFCE7] border-2 border-[#111318] text-center">
            <div className="text-[10px] text-[#111318] font-bold uppercase">Node Consensus</div>
            <div className="text-sm font-black text-[#111318]">{consensusRate}%</div>
          </div>
        </div>
      </div>

      {/* Legacy D3 Heatmaps preserved in codebase without deletion, hidden cleanly from UI */}
      {SHOW_LEGACY_HEATMAPS && (
        <>
          <PatternMomentumWidget
            drawItems={drawItems}
            gameMode={gameMode}
            dtrAnalysis={dtrAnalysis}
            backtestSummary={backtestSummary}
            clusterVotes={clusterVotes}
            className="w-full shadow-2xl"
            defaultExpanded={true}
          />
          <MarketVolatilityHeatmap
            drawItems={drawItems}
            gameMode={gameMode}
            dtrAnalysis={dtrAnalysis}
            backtestSummary={backtestSummary}
            className="w-full shadow-2xl"
            defaultExpanded={true}
          />
        </>
      )}

      {/* Responsive 2-Column Analytical Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
        {/* LEFT: 34-Algo Backtest Leaderboard + 12-Window Chronological Matrix */}
        <div className="space-y-4">
          {backtestSummary && (
            <div className="rounded-[24px] bg-white border-2 border-[#111318] shadow-[4px_4px_0px_#111318] p-4">
              <div className="flex items-center justify-between mb-3 gap-2">
                <h3 className="font-display font-black text-sm text-[#111318] uppercase">
                  34-Algorithm Full Backtest Leaderboard
                </h3>
                <span className="text-[10px] px-2.5 py-0.5 rounded-full bg-[#38BDF8] text-[#111318] font-mono font-black border border-[#111318] tabular-nums shrink-0">
                  {backtestSummary.totalSimulatedRounds} Sim · {backtestSummary.executionTimeMs}ms
                </span>
              </div>

              <div className="grid grid-cols-4 gap-2 mb-3 text-center font-mono tabular-nums">
                <div className="p-2 rounded-xl bg-[#DCFCE7] border-2 border-[#111318]">
                  <div className="text-[10px] font-bold text-[#111318]">U2 Fix</div>
                  <div className="text-sm font-black text-[#111318]">{backtestSummary.bestUnder2FixRate}%</div>
                </div>
                <div className="p-2 rounded-xl bg-[#DCFCE7] border-2 border-[#111318]">
                  <div className="text-[10px] font-bold text-[#111318]">U3 Fix</div>
                  <div className="text-sm font-black text-[#111318]">{backtestSummary.bestUnder3FixRate}%</div>
                </div>
                <div className="p-2 rounded-xl bg-[#E0F2FE] border-2 border-[#111318]">
                  <div className="text-[10px] font-bold text-[#111318]">U5 Shield</div>
                  <div className="text-sm font-black text-[#111318]">{backtestSummary.bestUnder5FixRate}%</div>
                </div>
                <div className="p-2 rounded-xl bg-[#FEF3C7] border-2 border-[#111318]">
                  <div className="text-[10px] font-bold text-[#111318]">L1 / MaxL</div>
                  <div className="text-sm font-black text-[#111318]">{backtestSummary.bestLevel1Accuracy}% / {backtestSummary.maxLossStreak}</div>
                </div>
              </div>

              <div className="space-y-1.5 max-h-72 overflow-y-auto scrollbar-thin pr-1">
                {backtestSummary.strategyRankings.map((st, idx) => (
                  <div
                    key={st.id}
                    className={`p-2 rounded-xl border-2 border-[#111318] text-xs flex items-center justify-between tabular-nums ${
                      idx === 0 ? 'bg-[#FEF3C7]' : 'bg-[#FAF8F2]'
                    }`}
                  >
                    <div className="pr-2 min-w-0 flex-1">
                      <div className="font-black text-[#111318] text-[11px] truncate">
                        #{idx + 1} {st.name}
                      </div>
                      <div className="text-[10px] text-[#475569] font-mono font-bold truncate">
                        L1:{st.level1Accuracy}% · U2:{st.under2FixRate}% · L2:{st.l2RecoveryRate}% · L3:{st.l3RecoveryRate}% · MaxL:{st.maxLossStreak}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 font-mono">
                      <span className="text-[10px] font-black text-[#15803D]">
                        {st.under3FixRate}% U3
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full font-black text-[10px] border border-[#111318] text-[#111318] ${
                          st.nextVote === 'BIG' ? 'bg-[#F8CE3B]' : 'bg-[#38BDF8]'
                        }`}
                      >
                        {st.nextVote}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 12-WINDOW CHRONOLOGICAL REGIME & ACCURACY TIMETABLE */}
          {backtestSummary?.windowAnalytics && backtestSummary.windowAnalytics.length > 0 && (
            <div className="rounded-[24px] bg-white border-2 border-[#111318] shadow-[4px_4px_0px_#111318] p-4">
              <div className="flex items-center justify-between mb-2.5">
                <h3 className="font-display font-black text-sm text-[#111318] uppercase">
                  12-Block Chronological Stability &amp; Regime Matrix
                </h3>
                <span className="text-[10px] font-mono font-bold text-[#64748B]">
                  Across {backtestSummary.totalSimulatedRounds} Sim Rounds
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 font-mono text-[10px] tabular-nums">
                {backtestSummary.windowAnalytics.map((blk) => (
                  <div
                    key={blk.blockIndex}
                    className="p-2 rounded-xl bg-[#FAF8F2] border-2 border-[#111318] space-y-1"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[#111318] font-black">B{blk.blockIndex} ({blk.label})</span>
                      <span
                        className={`px-1.5 py-0.2 rounded-full border border-[#111318] text-[9px] font-black text-[#111318] ${
                          blk.regimeTag === 'DRAGON'
                            ? 'bg-[#4ADE80]'
                            : blk.regimeTag === 'ZIGZAG'
                            ? 'bg-[#F8CE3B]'
                            : 'bg-[#38BDF8]'
                        }`}
                      >
                        {blk.regimeTag}
                      </span>
                    </div>
                    <div className="flex justify-between text-[#475569] font-bold">
                      <span>Big {blk.bigPct}% · Flip {blk.flipPct}%</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#0369A1] font-bold">L1: {blk.l1Accuracy}%</span>
                      <span className="text-[#15803D] font-black">U3: {blk.under3FixRate}%</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* EXHAUSTIVE LENGTH 3-10 SIZE PATTERN ADAPTIVE MATRIX (4,080 TRANSITIONS) */}
          {backtestSummary?.patternMatrix3To10 && (
            <div
              data-testid="pattern-matrix-3-10-card"
              className="rounded-[24px] bg-white border-2 border-[#111318] shadow-[4px_4px_0px_#111318] p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                <h3 className="font-display font-black text-sm text-[#111318] uppercase">
                  Length 3–10 Adaptive Pattern Matrix ({backtestSummary.patternMatrix3To10.totalCatalogTransitions} Combos)
                </h3>
                <span className="text-[10px] px-2.5 py-0.5 rounded-full bg-[#D8B4FE] text-[#111318] font-mono font-black border border-[#111318]">
                  {backtestSummary.patternMatrix3To10.archetypeTag}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-3 text-center font-mono tabular-nums text-[10px]">
                <div className="p-2 rounded-xl bg-[#FAF8F2] border-2 border-[#111318]">
                  <div className="text-[#64748B] font-bold">DOMINANT LEN</div>
                  <div className="text-sm font-black text-[#111318]">
                    L{backtestSummary.patternMatrix3To10.dominantLength}
                  </div>
                </div>
                <div className="p-2 rounded-xl bg-[#DCFCE7] border-2 border-[#111318]">
                  <div className="text-[#111318] font-bold">MATRIX U2 / U3</div>
                  <div className="text-sm font-black text-[#111318]">
                    {backtestSummary.patternMatrix3To10.estimatedU2FixRate}% / {backtestSummary.patternMatrix3To10.estimatedU3FixRate}%
                  </div>
                </div>
                <div className="p-2 rounded-xl bg-[#FEF3C7] border-2 border-[#111318]">
                  <div className="text-[#111318] font-bold">VOLATILITY</div>
                  <div className="text-sm font-black text-[#111318]">
                    {backtestSummary.patternMatrix3To10.volatilityIndex}%
                  </div>
                </div>
                <div className="p-2 rounded-xl bg-[#E0F2FE] border-2 border-[#111318]">
                  <div className="text-[#111318] font-bold">REC SHIFT</div>
                  <div className="text-sm font-black text-[#111318]">
                    {backtestSummary.patternMatrix3To10.recoveryShiftSize}
                  </div>
                </div>
              </div>

              <div className="space-y-1.5 max-h-56 overflow-y-auto scrollbar-thin pr-1 font-mono text-[10px] tabular-nums">
                {backtestSummary.patternMatrix3To10.matchedByLength.map((m) => (
                  <div
                    key={m.length}
                    className={`p-2 rounded-xl border-2 border-[#111318] flex items-center justify-between gap-2 ${
                      m.length === backtestSummary.patternMatrix3To10?.dominantLength
                        ? 'bg-[#F3E8FF]'
                        : 'bg-[#FAF8F2]'
                    }`}
                  >
                    <div className="min-w-0">
                      <span className="text-[#0369A1] font-black">L{m.length}</span>{' '}
                      <span className="text-[#111318] font-black tracking-wider">{m.patternCode}</span>
                      <span className="text-[#64748B] font-bold ml-2">
                        ({m.totalCount}x: {m.nextBigCount}B / {m.nextSmallCount}S)
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[#15803D] font-black">
                        U2:{Math.max(m.u2BigFixRate, m.u2SmallFixRate)}% · U3:{Math.max(m.u3BigFixRate, m.u3SmallFixRate)}%
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full font-black border border-[#111318] text-[#111318] ${
                          m.recommendedSide === 'BIG' ? 'bg-[#F8CE3B]' : 'bg-[#38BDF8]'
                        }`}
                      >
                        {m.recommendedSide}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 170,000 Calcs + 3-Way User Formula */}
          {userCalcDetail && (
            <div className="rounded-[24px] bg-white border-2 border-[#111318] shadow-[4px_4px_0px_#111318] p-4">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-display font-black text-sm text-[#111318] uppercase">
                  User 3-Way Digital Root + 170K Calcs
                </h3>
                <span className="text-[10px] px-2.5 py-0.5 rounded-full bg-[#F8CE3B] text-[#111318] font-mono font-black border border-[#111318]">
                  170,000 CALCS
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center text-xs font-mono tabular-nums mb-3">
                <div className="p-2.5 rounded-xl bg-[#FAF8F2] border-2 border-[#111318]">
                  <div className="text-[10px] text-[#64748B] font-bold">1st: Index 0+2</div>
                  <div className="text-[#111318] font-black mt-0.5">
                    {userCalcDetail.calc1.index0}+{userCalcDetail.calc1.index2}={userCalcDetail.calc1.sum}
                  </div>
                  <div className="text-[10px] text-[#475569] font-bold">Root {userCalcDetail.calc1.root}</div>
                  <span
                    className={`inline-block mt-1 px-2 py-0.2 rounded-full border border-[#111318] text-[10px] font-black text-[#111318] ${
                      userCalcDetail.calc1.vote === 'BIG' ? 'bg-[#F8CE3B]' : 'bg-[#38BDF8]'
                    }`}
                  >
                    {userCalcDetail.calc1.vote}
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-[#FAF8F2] border-2 border-[#111318]">
                  <div className="text-[10px] text-[#64748B] font-bold">2nd: Index 7+9</div>
                  <div className="text-[#111318] font-black mt-0.5">
                    {userCalcDetail.calc2.index7}+{userCalcDetail.calc2.index9}={userCalcDetail.calc2.sum}
                  </div>
                  <div className="text-[10px] text-[#475569] font-bold">Root {userCalcDetail.calc2.root}</div>
                  <span
                    className={`inline-block mt-1 px-2 py-0.2 rounded-full border border-[#111318] text-[10px] font-black text-[#111318] ${
                      userCalcDetail.calc2.vote === 'BIG' ? 'bg-[#F8CE3B]' : 'bg-[#38BDF8]'
                    }`}
                  >
                    {userCalcDetail.calc2.vote}
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-[#FAF8F2] border-2 border-[#111318]">
                  <div className="text-[10px] text-[#64748B] font-bold">3rd: Period Last3</div>
                  <div className="text-[#111318] font-black mt-0.5">
                    {userCalcDetail.calc3.digit1}+{userCalcDetail.calc3.digit3}={userCalcDetail.calc3.sum}
                  </div>
                  <div className="text-[10px] text-[#475569] font-bold">Root {userCalcDetail.calc3.root}</div>
                  <span
                    className={`inline-block mt-1 px-2 py-0.2 rounded-full border border-[#111318] text-[10px] font-black text-[#111318] ${
                      userCalcDetail.calc3.vote === 'BIG' ? 'bg-[#F8CE3B]' : 'bg-[#38BDF8]'
                    }`}
                  >
                    {userCalcDetail.calc3.vote}
                  </span>
                </div>
              </div>

              {userCalcDetail.total170kCalculations?.families && (
                <div className="grid grid-cols-2 gap-1.5 text-[10px] font-mono">
                  {userCalcDetail.total170kCalculations.families.map((fam) => (
                    <div
                      key={fam.id}
                      className="p-2 rounded-xl bg-[#FAF8F2] border border-[#111318] flex items-center justify-between"
                    >
                      <span className="text-[#111318] font-bold truncate pr-1">#{fam.id} {fam.familyName}</span>
                      <span
                        className={`px-2 py-0.2 rounded-full font-black border border-[#111318] text-[#111318] ${
                          fam.winningVote === 'BIG' ? 'bg-[#F8CE3B]' : 'bg-[#38BDF8]'
                        }`}
                      >
                        {fam.winningVote}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* RIGHT: D3 Heatmap + Streak Chart + Empirical Digit Matrix + 20 Clusters */}
        <div className="space-y-4">
          <div className="rounded-[24px] bg-white border-2 border-[#111318] shadow-[4px_4px_0px_#111318] p-4">
            <div className="flex items-center justify-between mb-2.5">
              <h3 className="font-display font-black text-sm text-[#111318] uppercase">
                50-Round Trend Heatmap (D3.js)
              </h3>
              <div className="flex items-center gap-2 text-[10px] font-mono font-bold">
                <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-[#F8CE3B] border border-[#111318]" /> Big</span>
                <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-[#38BDF8] border border-[#111318]" /> Small</span>
                <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-[#D8B4FE] border border-[#111318]" /> 0/5</span>
              </div>
            </div>
            <div className="w-full flex justify-center py-1">
              <svg ref={heatmapRef} className="max-w-[400px] w-full" />
            </div>
            {selectedCell && (
              <div className="mt-2.5 p-2.5 rounded-xl bg-[#FEF3C7] border-2 border-[#111318] flex items-center justify-between text-xs font-mono">
                <div>
                  <span className="text-[#475569] font-bold">Period </span>
                  <span className="text-[#111318] font-black">{selectedCell.period}</span>
                  <span className="mx-2 text-[#111318]">|</span>
                  <span className="text-[#111318] font-black">{selectedCell.number} ({selectedCell.size})</span>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-white border border-[#111318] text-[#111318] font-black text-[10px]">
                  {selectedCell.pattern}
                </span>
              </div>
            )}
          </div>

          <div className="rounded-[24px] bg-white border-2 border-[#111318] shadow-[4px_4px_0px_#111318] p-4">
            <h3 className="font-display font-black text-sm text-[#111318] uppercase mb-1">
              Streak &amp; Switch Distribution
            </h3>
            <p className="text-[11px] text-[#64748B] font-semibold mb-2">
              Distribution of 1x ZigZags, 2x Pairs, 3x Runs, and 4x+ Dragons in recent rounds.
            </p>
            <div className="w-full flex justify-center">
              <svg ref={streakBarRef} className="max-w-[400px] w-full h-[120px]" />
            </div>
          </div>

          {backtestSummary?.digitProbabilities && (
            <div className="rounded-[24px] bg-white border-2 border-[#111318] shadow-[4px_4px_0px_#111318] p-4">
              <h3 className="font-display font-black text-sm text-[#111318] uppercase mb-2.5">
                Single Digit Transition Probabilities
              </h3>
              <div className="grid grid-cols-5 gap-2 font-mono text-center tabular-nums">
                {backtestSummary.digitProbabilities.slice(0, 5).map((dp, idx) => (
                  <div
                    key={dp.digit}
                    className={`p-2 rounded-xl border-2 border-[#111318] flex flex-col items-center gap-1.5 ${
                      idx === 0 ? 'bg-[#F8CE3B]' : 'bg-[#FAF8F2]'
                    }`}
                  >
                    <GameBall3D
                      value={dp.digit}
                      size="sm"
                      isK3={isK3}
                      jackpotGlow={idx === 0}
                    />
                    <div className="text-[10px] text-[#111318] font-black">{dp.probability}%</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 20-Cluster Consensus */}
          <div className="rounded-[24px] bg-white border-2 border-[#111318] shadow-[4px_4px_0px_#111318] p-4">
            <div className="flex items-center justify-between mb-2.5">
              <h3 className="font-display font-black text-sm text-[#111318] uppercase">
                20-Cluster Consensus Voting Matrix
              </h3>
              <span className="px-2 py-0.5 rounded-full bg-[#4ADE80] border border-[#111318] text-[10px] text-[#111318] font-mono font-black">
                3,136,000+ Nodes
              </span>
            </div>
            <div className="space-y-1.5 max-h-64 overflow-y-auto scrollbar-thin pr-1">
              {clusterVotes.map((vote, idx) => {
                const isBig = vote.voteSize === 'BIG';
                return (
                  <div
                    key={idx}
                    className="p-2 rounded-xl bg-[#FAF8F2] border-2 border-[#111318] flex items-center justify-between text-xs tabular-nums"
                  >
                    <div className="flex-1 pr-2 min-w-0">
                      <div className="font-black text-[#111318] text-[11px] truncate">
                        {vote.clusterName}
                      </div>
                      <div className="text-[10px] text-[#64748B] font-semibold truncate">
                        {vote.strategy}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 font-mono">
                      <span
                        className={`px-2.5 py-0.5 rounded-full font-black text-[10px] border border-[#111318] text-[#111318] ${
                          isBig ? 'bg-[#F8CE3B]' : 'bg-[#38BDF8]'
                        }`}
                      >
                        {vote.voteSize}
                      </span>
                      <span className="text-[10px] text-[#111318] font-black min-w-[30px] text-right">
                        {vote.confidence}%
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {currentPrediction && (
              <div className="mt-3 p-3 rounded-xl bg-[#111318] border-2 border-[#111318] flex items-center justify-between font-mono tabular-nums text-[#FAF8F2]">
                <div>
                  <div className="text-[10px] font-black text-[#F8CE3B] uppercase">Consensus Locked</div>
                  <div className="text-xs font-bold text-white">
                    {currentPrediction.prediction} · Pair {currentPrediction.predictedNumbers?.join(' , ') || '6 , 7'}
                  </div>
                </div>
                <div className="text-sm font-black text-[#4ADE80]">{consensusRate}%</div>
              </div>
            )}
          </div>
        </div>
      </div>
    </main>
  );
};
