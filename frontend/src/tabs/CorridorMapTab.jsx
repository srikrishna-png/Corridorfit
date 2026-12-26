import React, { useEffect, useMemo, useState } from "react";
import { CategoryScale, Chart as ChartJS, Legend, LinearScale, LineElement, PointElement, Tooltip } from "chart.js";
import { Line } from "react-chartjs-2";
import { CheckCircle2, Download, Sliders, XCircle } from "lucide-react";
import { csvSafe, downloadTextFile } from "../api/client.js";
import { CorridorMap } from "../components/CorridorMap.jsx";
import { DonutRing } from "../components/DonutRing.jsx";
import { simulateCorridorJS } from "../utils/corridorSim.js";

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Tooltip, Legend);

export default function CorridorMapTab({ lastResult, dark = true }) {
  const positions = lastResult?.slider_positions || null;
  const labels = lastResult?.slider_labels || [];
  const unit = lastResult?.unit || "km";
  const baseK = lastResult?.k_units || 3;
  const baseGap = lastResult?.optimal_spacing ?? 0;
  const sensPoints = lastResult?.sensitivity_points || [];

  const [gap, setGap] = useState(Math.max(0, baseGap));
  const [kUnits, setKUnits] = useState(baseK);

  useEffect(() => {
    setGap(Math.max(0, lastResult?.optimal_spacing ?? 0));
    setKUnits(lastResult?.k_units || 3);
  }, [lastResult]);

  const sim = useMemo(() => {
    if (!positions) return null;
    return simulateCorridorJS(positions, kUnits, gap, labels);
  }, [positions, kUnits, gap, labels]);

  const exportCsv = () => {
    if (!sim?.placedPositions?.length) return;
    const hdr = `unit_no,position_${unit},label,gap_from_prev_${unit}\n`;
    const rows = sim.placedPositions.map((p, i) => [i + 1, p, sim.placedLabels[i] || "", i === 0 ? 0 : sim.gaps[i - 1]].map(csvSafe).join(",")).join("\n");
    downloadTextFile("corridorfit_placement.csv", hdr + rows, "text/csv");
  };

  if (!lastResult || !positions) {
    return <div className="card p-6 text-sm text-[var(--text-secondary)]">Solve a corridor of ≤ 300 candidate spots in <strong>Optimizer</strong> first to drag live spacing &amp; unit-count sliders.</div>;
  }

  const maxSpan = Math.max(1, lastResult.span || 20);
  const tickColor = dark ? "#94a3b8" : "#475569";
  const gridColor = dark ? "rgba(148,163,184,0.12)" : "rgba(71,85,105,0.12)";
  const legendColor = dark ? "#cbd5e1" : "#1e293b";

  const sensChart = sensPoints.length ? {
    labels: sensPoints.map((p) => `K=${p.k_units}`),
    datasets: [
      { label: "Exact Max Min Gap (x*)", data: sensPoints.map((p) => p.spacing), borderColor: dark ? "#22d3ee" : "#0284c7", backgroundColor: dark ? "#22d3ee" : "#0284c7", tension: 0.25 },
      { label: "Naive Equal (span/(K-1))", data: sensPoints.map((p) => p.naive), borderColor: "#f59e0b", backgroundColor: "#f59e0b", borderDash: [5, 4], tension: 0.25 },
    ],
  } : null;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="card p-5 lg:col-span-8 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold flex items-center gap-2"><Sliders size={16} className="text-cyan-500" /> Dual What-If Corridor Simulator</h2>
              <p className="text-xs text-[var(--text-secondary)]">Drag both <strong>Minimum Gap (d)</strong> and <strong>Units (K)</strong> live (0 API calls).</p>
            </div>
            <div className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-bold ${sim?.feasible ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35" : "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/35"}`}>
              {sim?.feasible ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
              {sim?.feasible ? `FITS ${sim.placedPositions.length}/${kUnits}` : `ONLY ${sim?.placedPositions.length}/${kUnits} FIT`}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="space-y-1.5 block">
              <div className="flex justify-between text-xs font-mono">
                <span className="text-[var(--text-secondary)]">Candidate Gap (d)</span>
                <strong className="text-cyan-600 dark:text-cyan-400">{gap} {gap === lastResult.optimal_spacing && kUnits === baseK ? "← x*" : ""}</strong>
              </div>
              <input type="range" min="0" max={maxSpan} value={gap} onChange={(e) => setGap(Number(e.target.value))} className="w-full accent-cyan-400" />
            </label>
            <label className="space-y-1.5 block">
              <div className="flex justify-between text-xs font-mono">
                <span className="text-[var(--text-secondary)]">Units (K)</span>
                <strong className="text-indigo-500 dark:text-indigo-400">{kUnits}</strong>
              </div>
              <input type="range" min="2" max={Math.max(2, positions.length)} value={kUnits} onChange={(e) => setKUnits(Number(e.target.value))} className="w-full accent-indigo-500" />
            </label>
          </div>

          <div className="grid grid-cols-3 gap-2 text-xs font-mono text-center">
            <div className="surface-subtle rounded-xl p-2"><div className="text-[10px] text-[var(--text-secondary)]">Min Gap</div><strong>{sim?.minGap != null ? `${sim.minGap} ${unit}` : "–"}</strong></div>
            <div className="surface-subtle rounded-xl p-2"><div className="text-[10px] text-[var(--text-secondary)]">Max Gap</div><strong>{sim?.maxGap != null ? `${sim.maxGap} ${unit}` : "–"}</strong></div>
            <div className="surface-subtle rounded-xl p-2"><div className="text-[10px] text-[var(--text-secondary)]">Avg Gap</div><strong>{sim?.avgGap != null ? `${sim.avgGap} ${unit}` : "–"}</strong></div>
          </div>
        </div>

        <div className="card p-5 lg:col-span-4 flex flex-col items-center justify-center gap-2">
          <DonutRing pct={sim?.coveragePct ?? 0} feasible={!!sim?.feasible} label="Span Covered" sub={`${sim?.unused ?? 0} unused spots`} size={136} />
        </div>
      </div>

      <div className="card p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold">Interactive Highway / Corridor Pin Map</h3>
          <button type="button" onClick={exportCsv} disabled={!sim?.placedPositions?.length} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl surface-subtle border border-[var(--border-color)] text-xs font-semibold">
            <Download size={13} /> Download Placement CSV
          </button>
        </div>
        <CorridorMap positions={positions} labels={labels} placedPositions={sim?.placedPositions || []} feasible={!!sim?.feasible} unit={unit} />
      </div>

      {sensChart && (
        <div className="card p-5 space-y-2">
          <h3 className="text-sm font-bold">Sensitivity Trade-Off Curve (x* vs Units K)</h3>
          <p className="text-xs text-[var(--text-secondary)]">Shows maximum minimum spacing shrinking as you add more units along the corridor.</p>
          <div className="relative h-64">
            <Line data={sensChart} options={{ responsive: true, maintainAspectRatio: false, scales: { y: { beginAtZero: true, grid: { color: gridColor }, ticks: { color: tickColor } }, x: { grid: { color: gridColor }, ticks: { color: tickColor } } }, plugins: { legend: { labels: { color: legendColor } } } }} />
          </div>
        </div>
      )}
    </div>
  );
}
