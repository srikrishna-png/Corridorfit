import React, { useEffect, useState } from "react";
import { ArcElement, BarElement, CategoryScale, Chart as ChartJS, Legend, LinearScale, Tooltip } from "chart.js";
import { Bar, Doughnut } from "react-chartjs-2";
import { CheckCircle2, Clock, Download, History, Play, Printer, Trash2, TrendingUp } from "lucide-react";
import { apiFetch } from "../api/client.js";
import { ErrorBanner, KpiCard, StatusPill } from "../components/Shared.jsx";

ChartJS.register(ArcElement, BarElement, CategoryScale, LinearScale, Tooltip, Legend);

export default function HistoryAnalyticsTab({ dark = true, onReplay }) {
  const [rangeFilter, setRangeFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [data, setData] = useState(null);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");

  const load = async (r = rangeFilter, s = statusFilter) => {
    setError("");
    try {
      const { data: res } = await apiFetch(`/api/analytics?range=${encodeURIComponent(r)}&status=${encodeURIComponent(s)}`);
      setData(res);
    } catch (err) { setError(err.message); }
  };

  useEffect(() => { load(rangeFilter, statusFilter); }, [rangeFilter, statusFilter]);

  const handleReplay = async (runId) => {
    setError(""); setBusyId(runId);
    try {
      const { data: doc } = await apiFetch(`/api/runs/${runId}`);
      if (doc?.result) onReplay?.(doc.result);
    } catch (err) { setError(err.message); } finally { setBusyId(""); }
  };

  const handleDelete = async (runId) => {
    setError("");
    try {
      await apiFetch(`/api/runs/${runId}`, { method: "DELETE" });
      await load();
    } catch (err) { setError(err.message); }
  };

  const tickColor = dark ? "#94a3b8" : "#475569";
  const gridColor = dark ? "rgba(148,163,184,0.12)" : "rgba(71,85,105,0.12)";
  const legendColor = dark ? "#cbd5e1" : "#1e293b";

  const outcomes = data?.outcomes || {};
  const outcomeData = {
    labels: ["OPTIMAL", "INFEASIBLE"],
    datasets: [{ data: [outcomes.OPTIMAL || 0, outcomes.INFEASIBLE || 0], backgroundColor: ["#10b981", "#f43f5e"], borderWidth: 0 }],
  };

  const buckets = data?.size_buckets || { "<=10": 0, "11-50": 0, "51-500": 0, ">500": 0 };
  const bucketData = {
    labels: Object.keys(buckets),
    datasets: [{ label: "Runs", data: Object.values(buckets), backgroundColor: "#6366f1", borderRadius: 8 }],
  };

  const runs = data?.runs || [];

  return (
    <div className="space-y-4">
      <ErrorBanner message={error} onDismiss={() => setError("")} />
      <div className="hidden print:block pb-3 border-b border-slate-300">
        <h1 className="text-2xl font-bold">CorridorFit — Corridor Spacing Optimization Report</h1>
        <p className="text-xs text-slate-600">Option 3: Flipped Binary Search on Answer (ceil-mid) · Filter: {rangeFilter} / {statusFilter} · Generated {new Date().toLocaleString()}</p>
      </div>

      {/* Filters & Print */}
      <div className="card p-4 flex flex-wrap items-center justify-between gap-3 no-print">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <History size={15} className="text-indigo-400" />
          <span className="font-bold mr-1">Filter:</span>
          {[["all", "All Time"], ["today", "Today"], ["7d", "Last 7 Days"], ["30d", "Last 30 Days"]].map(([val, lbl]) => (
            <button key={val} type="button" onClick={() => setRangeFilter(val)} className={`px-3 py-1 rounded-lg font-semibold ${rangeFilter === val ? "cf-gradient text-white" : "surface-subtle text-[var(--text-secondary)]"}`}>{lbl}</button>
          ))}
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="cf-input px-2.5 py-1 text-xs ml-1">
            <option value="all">All Statuses</option>
            <option value="OPTIMAL">OPTIMAL</option>
            <option value="INFEASIBLE">INFEASIBLE</option>
          </select>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <span className="px-2.5 py-1 rounded-full surface-subtle border border-[var(--border-color)] font-mono text-[11px]">{data?.storage_mode === "mongo" ? "MongoDB $facet" : "Memory Store"}</span>
          <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl surface-subtle border border-[var(--border-color)] font-semibold hover:opacity-85"><Printer size={13} /> Print Report</button>
        </div>
      </div>

      {/* 6 KPI Tiles */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          ["TOTAL RUNS", data?.total_runs ?? "–"],
          ["AVG CHECKS", data?.avg_checks ?? "–"],
          ["AVG CUT %", data?.avg_check_reduction_pct != null ? `${data.avg_check_reduction_pct}%` : "–"],
          ["AVG p95 CHECK", `${data?.avg_p95_ms ?? 0} ms`],
          ["AVG PEAK SPACE", data?.avg_peak_mem_kb != null ? `${data.avg_peak_mem_kb} KB` : "–"],
          ["AVG COVERAGE", data ? `${data.avg_coverage_pct}%` : "–"],
        ].map(([lbl, val]) => (
          <div key={lbl} className="card p-4 space-y-1">
            <div className="text-[10px] font-bold tracking-wider text-indigo-400">{lbl}</div>
            <div className="text-xl font-bold font-mono tabular-nums">{val}</div>
          </div>
        ))}
      </div>

      {data?.by_algorithm?.length > 0 && (
        <div className="card p-4 overflow-x-auto space-y-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">Breakdown by Algorithm</h3>
          <table className="w-full text-xs min-w-[460px] font-mono">
            <thead>
              <tr className="text-left text-[10px] uppercase text-[var(--text-secondary)] border-b border-[var(--border-color)]">
                <th className="py-1.5">Algorithm</th><th className="py-1.5 text-right">Runs</th><th className="py-1.5 text-right">Avg Checks</th><th className="py-1.5 text-right">Avg ms</th><th className="py-1.5 text-right">Avg p95 ms</th><th className="py-1.5 text-right">Avg Space (KB)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-color)]/40">
              {data.by_algorithm.map((a) => (
                <tr key={a.algorithm}>
                  <td className="py-1.5 font-semibold">{a.algorithm}</td>
                  <td className="py-1.5 text-right">{a.count}</td>
                  <td className="py-1.5 text-right text-cyan-600 dark:text-cyan-400">{a.avg_checks}</td>
                  <td className="py-1.5 text-right">{a.avg_ms}</td>
                  <td className="py-1.5 text-right">{a.avg_p95_ms}</td>
                  <td className="py-1.5 text-right">{a.avg_peak_mem_kb ?? "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="card p-5 lg:col-span-5">
          <h3 className="text-sm font-bold mb-3">Outcome Breakdown</h3>
          <div className="h-56 flex items-center justify-center">
            {(outcomes.OPTIMAL || outcomes.INFEASIBLE) ? (
              <Doughnut data={outcomeData} options={{ responsive: true, maintainAspectRatio: false, plugins: { legend: { position: "bottom", labels: { color: legendColor } } } }} />
            ) : <div className="text-xs text-[var(--text-secondary)]">No saved runs in this range yet.</div>}
          </div>
        </div>
        <div className="card p-5 lg:col-span-7">
          <h3 className="text-sm font-bold mb-3">Dataset Size Buckets (Candidate Stops)</h3>
          <div className="h-56">
            <Bar data={bucketData} options={{ responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { ticks: { color: tickColor }, grid: { color: gridColor } }, y: { beginAtZero: true, ticks: { color: tickColor, precision: 0 }, grid: { color: gridColor } } } }} />
          </div>
        </div>
      </div>

      {/* History Table */}
      <div className="card p-5 space-y-3">
        <h3 className="text-sm font-bold">Saved Optimization Runs ({runs.length})</h3>
        {runs.length === 0 ? (
          <div className="text-xs text-[var(--text-secondary)] py-3">Run an optimization in <strong>Optimizer</strong> to populate MongoDB/memory history and unlock JSON/CSV exports.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[11px]">
              <thead>
                <tr className="text-left text-[var(--text-secondary)] border-b border-[var(--border-color)] whitespace-nowrap">
                  <th className="py-2 pr-2">Corridor</th>
                  <th className="py-2 px-1.5">Status</th>
                  <th className="py-2 px-1.5 text-right">M / K</th>
                  <th className="py-2 px-1.5 text-right">x*</th>
                  <th className="py-2 px-1.5 text-right">Cov</th>
                  <th className="py-2 px-1.5 text-right">Checks</th>
                  <th className="py-2 px-1.5 text-right">Time</th>
                  <th className="py-2 px-1.5 text-right">p95</th>
                  <th className="py-2 px-1.5 text-right">s/s</th>
                  <th className="py-2 px-1.5 text-right">KB</th>
                  <th className="py-2 pl-1.5 text-right no-print">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-color)]/50">
                {runs.map((r) => (
                  <tr key={r.run_id}>
                    <td className="py-2 pr-2 max-w-[180px]">
                      <div className="font-semibold truncate">{r.name}</div>
                      <div className="text-[10px] font-mono text-[var(--text-secondary)] truncate">{r.run_id} · {r.algorithm}</div>
                    </td>
                    <td className="py-2 px-1.5 whitespace-nowrap"><StatusPill status={r.status} /></td>
                    <td className="py-2 px-1.5 text-right font-mono whitespace-nowrap">{r.candidate_count} / {r.k_units}</td>
                    <td className="py-2 px-1.5 text-right font-mono font-bold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">{r.optimal_spacing ?? "INF"}</td>
                    <td className="py-2 px-1.5 text-right font-mono whitespace-nowrap">{r.coverage_pct != null ? `${r.coverage_pct}%` : "–"}</td>
                    <td className="py-2 px-1.5 text-right font-mono whitespace-nowrap">{r.feasible_calls}</td>
                    <td className="py-2 px-1.5 text-right font-mono whitespace-nowrap">{Number(r.total_solve_ms || 0).toFixed(2)} ms</td>
                    <td className="py-2 px-1.5 text-right font-mono whitespace-nowrap">{r.p95_check_ms != null ? Number(r.p95_check_ms).toFixed(4) : "–"}</td>
                    <td className="py-2 px-1.5 text-right font-mono whitespace-nowrap">{r.solves_per_sec ?? "–"}</td>
                    <td className="py-2 px-1.5 text-right font-mono whitespace-nowrap">{r.peak_mem_kb != null ? Number(r.peak_mem_kb).toFixed(2) : "–"}</td>
                    <td className="py-2 pl-1.5 text-right whitespace-nowrap space-x-1 no-print">
                      <button type="button" disabled={busyId === r.run_id} onClick={() => handleReplay(r.run_id)} aria-label={`Replay ${r.name}`} className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 font-semibold hover:bg-indigo-500/25"><Play size={10} /> Replay</button>
                      <a href={`/api/runs/${r.run_id}/export?format=json`} className="inline-flex items-center gap-1 px-1.5 py-1 rounded-lg surface-subtle border border-[var(--border-color)] hover:opacity-80"><Download size={10} /> JSON</a>
                      <a href={`/api/runs/${r.run_id}/export?format=csv`} className="inline-flex items-center gap-1 px-1.5 py-1 rounded-lg surface-subtle border border-[var(--border-color)] hover:opacity-80"><Download size={10} /> CSV</a>
                      <button type="button" onClick={() => handleDelete(r.run_id)} aria-label={`Delete ${r.name}`} title="Delete run" className="px-1.5 py-1 rounded-lg text-rose-500 hover:bg-rose-500/15"><Trash2 size={11} /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
