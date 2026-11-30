import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import { DrawItem, WinGoMode } from '../services/lotteryService';
import { DynamicTrendRecognitionResult } from '../logic/jujutsuEngine';
import { BacktestSummary } from '../logic/backtestEngine';
import {
  calculateMarketVolatilityMatrix,
  DigitVelocityRow,
  MarketVolatilityData,
  StabilityClassification,
  VolatilityRoundCell,
} from '../logic/marketVolatilityCalculator';

interface MarketVolatilityHeatmapProps {
  drawItems: DrawItem[];
  gameMode: WinGoMode;
  dtrAnalysis?: DynamicTrendRecognitionResult;
  backtestSummary?: BacktestSummary;
  className?: string;
  defaultExpanded?: boolean;
}

type HeatmapViewMode = '50R_VELOCITY' | 'DIGIT_VELOCITY';

function formatStabilityLabel(cls: StabilityClassification): string {
  if (cls === 'STABLE_LOCK') return 'Stable Lock';
  if (cls === 'TREND_SURGE') return 'Trend Surge';
  return 'Volatile Chop';
}

export const MarketVolatilityHeatmap: React.FC<MarketVolatilityHeatmapProps> = ({
  drawItems,
  gameMode,
  dtrAnalysis,
  backtestSummary,
  className = '',
  defaultExpanded = true,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [isExpanded, setIsExpanded] = useState<boolean>(defaultExpanded);
  const [viewMode, setViewMode] = useState<HeatmapViewMode>('50R_VELOCITY');
  const [highlightHighZonesOnly, setHighlightHighZonesOnly] = useState<boolean>(false);
  const [selectedCell, setSelectedCell] = useState<VolatilityRoundCell | null>(null);
  const [selectedDigitRow, setSelectedDigitRow] = useState<DigitVelocityRow | null>(null);

  const data: MarketVolatilityData = useMemo(() => {
    return calculateMarketVolatilityMatrix(drawItems, gameMode, dtrAnalysis, backtestSummary);
  }, [drawItems, gameMode, dtrAnalysis, backtestSummary]);

  // Keep selected round synchronized cleanly when data updates
  useEffect(() => {
    if (data.cells.length === 0) {
      setSelectedCell(null);
      return;
    }
    setSelectedCell((prev) => {
      if (!prev) {
        const firstHighZone = data.cells.find((c) => c.isHighClusterZone);
        return firstHighZone || data.cells[0];
      }
      const matched = data.cells.find((c) => c.period === prev.period);
      return matched || data.cells[0];
    });
  }, [data.cells]);

  useEffect(() => {
    if (data.digitVelocityRows.length > 0) {
      setSelectedDigitRow((prev) => {
        if (!prev) {
          return (
            data.digitVelocityRows.find((r) => r.isQuantumSurge) || data.digitVelocityRows[0]
          );
        }
        return (
          data.digitVelocityRows.find((r) => r.digit === prev.digit) || data.digitVelocityRows[0]
        );
      });
    }
  }, [data.digitVelocityRows]);

  // D3 Rendering Effect
  useEffect(() => {
    if (!isExpanded || !svgRef.current) return;

    const svg = d3.select(svgRef.current);
    svg.selectAll('*').remove();

    if (data.cells.length === 0) return;

    if (viewMode === '50R_VELOCITY') {
      const cols = 10;
      const rows = Math.ceil(data.cells.length / cols);
      const labelLeft = 66;
      const cellW = 54;
      const cellH = 44;
      const gap = 6;
      const margin = { top: 26, right: 14, bottom: 14, left: labelLeft };
      const totalW = margin.left + cols * (cellW + gap) + margin.right;
      const totalH = margin.top + rows * (cellH + gap) + margin.bottom;

      svg
        .attr('viewBox', `0 0 ${totalW} ${totalH}`)
        .attr('width', '100%')
        .attr('height', '100%');

      const g = svg.append('g').attr('transform', `translate(${margin.left}, ${margin.top})`);

      // Top column index labels (Newest R1 -> Oldest R10 across each row)
      for (let c = 0; c < cols; c++) {
        g.append('text')
          .attr('x', c * (cellW + gap) + cellW / 2)
          .attr('y', -10)
          .attr('text-anchor', 'middle')
          .attr('font-size', '9px')
          .attr('font-family', 'monospace')
          .attr('fill', c === 0 ? '#38bdf8' : '#94a3b8')
          .attr('font-weight', c === 0 ? 'bold' : 'normal')
          .text(c === 0 ? 'Latest +0' : `+${c}`);
      }

      // Row horizon labels
      const rowLabels = ['R1–10', 'R11–20', 'R21–30', 'R31–40', 'R41–50'];
      for (let r = 0; r < rows; r++) {
        svg
          .append('text')
          .attr('x', margin.left - 10)
          .attr('y', margin.top + r * (cellH + gap) + cellH / 2 + 4)
          .attr('text-anchor', 'end')
          .attr('font-size', '10px')
          .attr('font-family', 'monospace')
          .attr('font-weight', '600')
          .attr('fill', r === 0 ? '#e2e8f0' : '#94a3b8')
          .text(rowLabels[r] || `Row ${r + 1}`);
      }

      // Draw contiguous High Cluster Probability Zone backplate highlights per row segment
      data.highClusterZones.forEach((zone) => {
        for (let r = Math.floor(zone.startIdx / cols); r <= Math.floor(zone.endIdx / cols); r++) {
          const segStartCol = r === Math.floor(zone.startIdx / cols) ? zone.startIdx % cols : 0;
          const segEndCol = r === Math.floor(zone.endIdx / cols) ? zone.endIdx % cols : cols - 1;
          const segX = segStartCol * (cellW + gap) - 2.5;
          const segY = r * (cellH + gap) - 2.5;
          const segW = (segEndCol - segStartCol + 1) * (cellW + gap) - gap + 5;
          const segH = cellH + 5;

          g.append('rect')
            .attr('x', segX)
            .attr('y', segY)
            .attr('width', segW)
            .attr('height', segH)
            .attr('rx', 8)
            .attr('fill', 'rgba(245, 158, 11, 0.08)')
            .attr('stroke', '#f59e0b')
            .attr('stroke-width', 1.2)
            .attr('stroke-dasharray', '3,2')
            .attr('stroke-opacity', 0.8);
        }
      });

      // Diverging Velocity Color Scales
      const bigVelScale = d3
        .scaleLinear<string>()
        .domain([0, 0.3, 0.7])
        .range(['#1e293b', '#881337', '#e11d48'])
        .clamp(true);

      const smallVelScale = d3
        .scaleLinear<string>()
        .domain([0, 0.3, 0.7])
        .range(['#1e293b', '#065f46', '#10b981'])
        .clamp(true);

      data.cells.forEach((cell) => {
        const x = cell.col * (cellW + gap);
        const y = cell.row * (cellH + gap);
        const isSelected = selectedCell?.period === cell.period;
        const dimmed = highlightHighZonesOnly && !cell.isHighClusterZone;

        const fill =
          Math.abs(cell.sizeVelocity) < 0.08
            ? '#131c31'
            : cell.sizeVelocity >= 0
            ? bigVelScale(Math.abs(cell.sizeVelocity))
            : smallVelScale(Math.abs(cell.sizeVelocity));

        const stroke = isSelected
          ? '#ffffff'
          : cell.isHighClusterZone
          ? '#fbbf24'
          : '#334155';

        const cellGroup = g
          .append('g')
          .attr('transform', `translate(${x}, ${y})`)
          .attr('class', 'cursor-pointer')
          .attr('opacity', dimmed ? 0.25 : 1)
          .on('click', () => setSelectedCell(cell));

        cellGroup
          .append('rect')
          .attr('width', cellW)
          .attr('height', cellH)
          .attr('rx', 6)
          .attr('fill', fill)
          .attr('stroke', stroke)
          .attr('stroke-width', isSelected ? 2 : cell.isHighClusterZone ? 1.5 : 1);

        // Top-left: short period
        cellGroup
          .append('text')
          .attr('x', 4)
          .attr('y', 11)
          .attr('font-size', '8px')
          .attr('font-family', 'monospace')
          .attr('fill', '#cbd5e1')
          .text(cell.shortPeriod);

        // Top-right: High Prob Cluster indicator
        if (cell.isHighClusterZone) {
          cellGroup
            .append('text')
            .attr('x', cellW - 4)
            .attr('y', 11)
            .attr('text-anchor', 'end')
            .attr('font-size', '8px')
            .attr('font-family', 'monospace')
            .attr('font-weight', 'bold')
            .attr('fill', '#fbbf24')
            .text(`${cell.clusterProbability}%`);
        }

        // Center: Digit + Size
        cellGroup
          .append('text')
          .attr('x', cellW / 2)
          .attr('y', 26)
          .attr('text-anchor', 'middle')
          .attr('font-size', '12px')
          .attr('font-family', 'monospace')
          .attr('font-weight', 'bold')
          .attr('fill', '#ffffff')
          .text(`${cell.number}${cell.size === 'BIG' ? 'B' : 'S'}`);

        // Bottom: signed frequency velocity
        const velSign = cell.sizeVelocity >= 0 ? '+' : '';
        cellGroup
          .append('text')
          .attr('x', cellW / 2)
          .attr('y', 38)
          .attr('text-anchor', 'middle')
          .attr('font-size', '8.5px')
          .attr('font-family', 'monospace')
          .attr('font-weight', 'bold')
          .attr(
            'fill',
            cell.sizeVelocity > 0.08
              ? '#fecdd3'
              : cell.sizeVelocity < -0.08
              ? '#a7f3d0'
              : '#94a3b8'
          )
          .text(`v ${velSign}${cell.sizeVelocity.toFixed(2)}`);
      });
    } else {
      // DIGIT VELOCITY VIEW (10 Digits x 5 Decile Windows across the 50 Rounds)
      const numCols = data.bucketLabels.length;
      const numRows = data.digitVelocityRows.length;
      const labelLeft = 94;
      const cellW = 84;
      const cellH = 26;
      const gap = 5;
      const margin = { top: 26, right: 16, bottom: 14, left: labelLeft };
      const totalW = margin.left + numCols * (cellW + gap) + margin.right;
      const totalH = margin.top + numRows * (cellH + gap) + margin.bottom;

      svg
        .attr('viewBox', `0 0 ${totalW} ${totalH}`)
        .attr('width', '100%')
        .attr('height', '100%');

      const g = svg.append('g').attr('transform', `translate(${margin.left}, ${margin.top})`);

      data.bucketLabels.forEach((lbl, cIdx) => {
        g.append('text')
          .attr('x', cIdx * (cellW + gap) + cellW / 2)
          .attr('y', -10)
          .attr('text-anchor', 'middle')
          .attr('font-size', '9.5px')
          .attr('font-family', 'monospace')
          .attr('font-weight', cIdx === 0 ? 'bold' : 'normal')
          .attr('fill', cIdx === 0 ? '#38bdf8' : '#94a3b8')
          .text(lbl);
      });

      const posScale = d3
        .scaleLinear<string>()
        .domain([0, 0.25])
        .range(['#131c31', '#059669'])
        .clamp(true);
      const negScale = d3
        .scaleLinear<string>()
        .domain([0, 0.25])
        .range(['#131c31', '#be123c'])
        .clamp(true);

      data.digitVelocityRows.forEach((row, rIdx) => {
        const y = rIdx * (cellH + gap);
        const isActiveRow = selectedDigitRow?.digit === row.digit;

        svg
          .append('text')
          .attr('x', margin.left - 10)
          .attr('y', margin.top + y + cellH / 2 + 4)
          .attr('text-anchor', 'end')
          .attr('font-size', '10px')
          .attr('font-family', 'monospace')
          .attr('font-weight', row.isQuantumSurge ? 'bold' : '600')
          .attr('fill', row.isQuantumSurge ? '#fbbf24' : '#e2e8f0')
          .text(`[${row.digit}] ${row.sizeLabel === 'BIG' ? 'B' : 'S'} (${row.totalCount50R})`);

        row.buckets.forEach((bucket, cIdx) => {
          const x = cIdx * (cellW + gap);
          const dimmed = highlightHighZonesOnly && !bucket.isSurgeZone;

          const fill =
            Math.abs(bucket.velocity) < 0.02
              ? '#131c31'
              : bucket.velocity >= 0
              ? posScale(Math.abs(bucket.velocity))
              : negScale(Math.abs(bucket.velocity));

          const cellG = g
            .append('g')
            .attr('transform', `translate(${x}, ${y})`)
            .attr('class', 'cursor-pointer')
            .attr('opacity', dimmed ? 0.25 : 1)
            .on('click', () => setSelectedDigitRow(row));

          cellG
            .append('rect')
            .attr('width', cellW)
            .attr('height', cellH)
            .attr('rx', 5)
            .attr('fill', fill)
            .attr(
              'stroke',
              isActiveRow ? '#ffffff' : bucket.isSurgeZone ? '#fbbf24' : '#334155'
            )
            .attr('stroke-width', isActiveRow ? 1.8 : bucket.isSurgeZone ? 1.4 : 1);

          const vSign = bucket.velocity >= 0 ? '+' : '';
          cellG
            .append('text')
            .attr('x', cellW / 2)
            .attr('y', cellH / 2 + 3.5)
            .attr('text-anchor', 'middle')
            .attr('font-size', '9.5px')
            .attr('font-family', 'monospace')
            .attr('font-weight', 'bold')
            .attr('fill', '#ffffff')
            .text(`${vSign}${bucket.velocity.toFixed(2)} · x${bucket.frequency}`);
        });
      });
    }
  }, [
    isExpanded,
    viewMode,
    highlightHighZonesOnly,
    data,
    selectedCell,
    selectedDigitRow,
  ]);

  return (
    <section
      data-testid="market-volatility-heatmap"
      className={`rounded-2xl bg-[#090e1d] border border-sky-500/30 p-4 shadow-xl ${className}`}
    >
      {/* Header Bar */}
      <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-800">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display font-extrabold text-sm sm:text-base text-white tracking-wide">
              Market Volatility Heatmap
            </h2>
            <span className="text-xs font-mono font-bold text-amber-300 tabular-nums">
              {formatStabilityLabel(data.trendStabilityLabel)}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono text-slate-400 mt-1 tabular-nums">
            <span>Last {data.totalRoundsAnalyzed} Rounds Velocity</span>
            <span aria-hidden="true">·</span>
            <span>Peak Cluster {data.peakClusterProb}%</span>
            <span aria-hidden="true">·</span>
            <span>High Zone {data.highClusterZoneRatio}%</span>
            <span aria-hidden="true">·</span>
            <span>Volatility {data.overallVolatilityIndex}%</span>
          </div>
        </div>

        <button
          type="button"
          data-testid="volatility-heatmap-collapse-btn"
          onClick={() => setIsExpanded((prev) => !prev)}
          className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-medium cursor-pointer transition-colors whitespace-nowrap shrink-0"
        >
          {isExpanded ? 'Collapse' : 'Expand Heatmap'}
        </button>
      </div>

      {isExpanded && (
        <div className="pt-3 space-y-3">
          {/* Interactive View Switch & High Cluster Zone Filter */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1 p-1 bg-[#050814] rounded-xl border border-slate-800">
              <button
                type="button"
                data-testid="volatility-view-50r"
                onClick={() => setViewMode('50R_VELOCITY')}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  viewMode === '50R_VELOCITY'
                    ? 'bg-sky-500/20 text-sky-300 border border-sky-400/40'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                50-Round Velocity
              </button>
              <button
                type="button"
                data-testid="volatility-view-digits"
                onClick={() => setViewMode('DIGIT_VELOCITY')}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  viewMode === 'DIGIT_VELOCITY'
                    ? 'bg-sky-500/20 text-sky-300 border border-sky-400/40'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Digit Velocity (0-9)
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 font-mono text-[10px]">
              <button
                type="button"
                data-testid="volatility-high-zone-filter"
                aria-pressed={highlightHighZonesOnly}
                onClick={() => setHighlightHighZonesOnly((prev) => !prev)}
                className={`px-3 py-1.5 rounded-lg font-bold border cursor-pointer transition-colors whitespace-nowrap ${
                  highlightHighZonesOnly
                    ? 'bg-amber-500/20 text-amber-200 border-amber-400/70'
                    : 'bg-[#050814] text-slate-300 border-slate-800 hover:border-amber-400/50'
                }`}
              >
                {highlightHighZonesOnly ? 'Showing High Prob Zones' : 'Isolate High Prob Zones'}
              </button>
            </div>
          </div>

          {/* Color Scale Legend */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono text-slate-400">
            <div className="flex flex-wrap items-center gap-3">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#e11d48] inline-block" />
                Big Surge (+)
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#10b981] inline-block" />
                Small Surge (-)
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm border border-amber-400 bg-amber-500/20 inline-block" />
                High Cluster Probability Zone (&ge;78%)
              </span>
            </div>
            <span className="text-slate-500 tabular-nums">
              {data.highClusterZones.length} active lock zones detected
            </span>
          </div>

          {/* D3 SVG Canvas */}
          <div className="w-full overflow-x-auto scrollbar-thin bg-[#050814] rounded-xl border border-slate-800 p-2.5">
            {data.cells.length === 0 ? (
              <div className="py-10 text-center text-xs font-mono text-slate-400">
                Waiting for 50-round draw telemetry to build Market Volatility Heatmap.
              </div>
            ) : (
              <div className="min-w-[560px]">
                <svg
                  ref={svgRef}
                  data-testid="market-volatility-svg"
                  className="w-full h-auto max-h-[340px]"
                  role="img"
                  aria-label="Market Volatility 50-Round Frequency Velocity D3 Heatmap"
                />
              </div>
            )}
          </div>

          {/* Detected High Cluster Probability Zone Quick Selectors */}
          {data.highClusterZones.length > 0 && viewMode === '50R_VELOCITY' && (
            <div className="flex items-center sm:flex-wrap gap-1.5 overflow-x-auto sm:overflow-visible pb-1 sm:pb-0 scrollbar-thin text-[10px] font-mono tabular-nums">
              <span className="text-slate-400 mr-1 shrink-0">High Prob Zones:</span>
              {data.highClusterZones.slice(0, 6).map((z) => {
                const isActive = selectedCell?.zoneId === z.zoneId;
                return (
                  <button
                    key={z.zoneId}
                    type="button"
                    onClick={() => {
                      const lead = data.cells[z.startIdx];
                      if (lead) setSelectedCell(lead);
                    }}
                    className={`px-2 py-1 rounded-md border cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                      isActive
                        ? 'bg-amber-500/20 border-amber-400/70 text-amber-200 font-bold'
                        : 'bg-[#050814] border-slate-800 text-slate-300 hover:border-amber-400/50'
                    }`}
                  >
                    {z.zoneId}: #{z.startPeriod}–#{z.endPeriod} ({z.roundCount}R · {z.avgClusterProb}%)
                  </button>
                );
              })}
            </div>
          )}

          {/* Selected Cell / Digit Inspector */}
          {viewMode === '50R_VELOCITY' && selectedCell && (
            <div
              data-testid="volatility-cell-inspector"
              className="p-3 rounded-xl bg-[#050814] border border-slate-800 flex flex-wrap items-center justify-between gap-2.5 text-xs font-mono tabular-nums"
            >
              <div className="space-y-0.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-white font-bold">Period #{selectedCell.period}</span>
                  <span className="text-slate-500">·</span>
                  <span
                    className={
                      selectedCell.size === 'BIG'
                        ? 'text-[#ff4d6d] font-bold'
                        : 'text-[#10b981] font-bold'
                    }
                  >
                    {selectedCell.number} ({selectedCell.size})
                  </span>
                  <span className="text-slate-500">·</span>
                  <span className="text-sky-300">{selectedCell.dominantCluster}</span>
                  {selectedCell.zoneId && (
                    <>
                      <span className="text-slate-500">·</span>
                      <span className="text-amber-300 font-bold">{selectedCell.zoneId}</span>
                    </>
                  )}
                </div>
                <div className="text-[11px] text-slate-400">{selectedCell.rationale}</div>
              </div>

              <div className="flex items-center gap-4 shrink-0 text-right">
                <div>
                  <div className="text-[10px] text-slate-400">Size Vel / Acc</div>
                  <div className="text-xs font-bold text-slate-200">
                    {selectedCell.sizeVelocity >= 0 ? '+' : ''}
                    {selectedCell.sizeVelocity.toFixed(2)} /{' '}
                    {selectedCell.acceleration >= 0 ? '+' : ''}
                    {selectedCell.acceleration.toFixed(2)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-400">Cluster Prob</div>
                  <div
                    className={`text-sm font-black ${
                      selectedCell.isHighClusterZone ? 'text-amber-300' : 'text-sky-300'
                    }`}
                  >
                    {selectedCell.clusterProbability}%
                  </div>
                </div>
              </div>
            </div>
          )}

          {viewMode === 'DIGIT_VELOCITY' && selectedDigitRow && (
            <div
              data-testid="volatility-digit-inspector"
              className="p-3 rounded-xl bg-[#050814] border border-slate-800 flex flex-wrap items-center justify-between gap-2.5 text-xs font-mono tabular-nums"
            >
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <span className="text-white font-bold">
                    Digit [{selectedDigitRow.digit}] ({selectedDigitRow.sizeLabel})
                  </span>
                  <span className="text-slate-500">·</span>
                  <span className="text-sky-300">
                    50-Round Hits: {selectedDigitRow.totalCount50R}
                  </span>
                  {selectedDigitRow.isQuantumSurge && (
                    <>
                      <span className="text-slate-500">·</span>
                      <span className="text-amber-300 font-bold">Quantum Surge Target</span>
                    </>
                  )}
                </div>
                <div className="text-[11px] text-slate-400">
                  Latest Velocity {selectedDigitRow.currentVelocity >= 0 ? '+' : ''}
                  {selectedDigitRow.currentVelocity.toFixed(3)} · Acceleration{' '}
                  {selectedDigitRow.currentAccel >= 0 ? '+' : ''}
                  {selectedDigitRow.currentAccel.toFixed(3)}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
