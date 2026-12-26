import React, { useEffect, useState } from "react";
import { Award, Download, GitCompare, RefreshCw } from "lucide-react";
import { apiFetch, csvSafe, downloadTextFile } from "../api/client.js";
import { ErrorBanner, StatusPill } from "../components/Shared.jsx";

export default function RunComparisonTab({ lastResult }) {
  const [runs, setRuns] = useState([]);
  const [selectedIds, setSelectedIds] = useState([]);
  const [error, setError] = useState("");

  const loadRuns = async () => {
    setError("");
    try {
      const { data } = await apiFetch("/api/runs");
      const list = data.runs || [];
      setRuns(list);
      setSelectedIds((prev) => {
        const valid = prev.filter((id) => list.some((r) => r.run_id === id));
        return valid.length >= 2 ? valid : list.slice(0, Math.min(3, list.length)).map((r) => r.run_id);
      });
    } catch (err) { setError(err.message); }
  };

  useEffect(() => { loadRuns(); }, []);

  const toggle = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < 4 ? [...prev, id] : [...prev.slice(1), id]));
  };

  const chosen = runs.filter((r) => selectedIds.includes(r.run_id));
  const maxChecks = Math.max(1, ...chosen.map((r) => Number(r.feasible_calls || 0)));
  const maxGap = Math.max(1, ...chosen.map((r) => Number(r.optimal_spacing || 0)));
  const maxMs = Math.max(0.01, ...chosen.map((r) => Number(r.total_solve_ms || 0)));
  const optChosen = chosen.filter((r) => r.status === "OPTIMAL");
  const winnerId = optChosen.length
    ? optChosen.reduce((best, r) => (Number(r.feasible_calls || 999999) < Number(best.feasible_calls || 999999) ? r : best), optChosen[0]).run_id
    : null;

  const linCmp = lastResult?.linear_compare;
  const binCmp = lastResult?.solve;
  const liveSpeedup = linCmp && binCmp?.feasible_calls ? (linCmp.feasible_calls / binCmp.feasible_calls).toFixed(1) : null;

  const exportCsv = () => {
    if (!chosen.length) return;
    const hdr = "run_id,name,algorithm,status,candidate_count,k_units,optimal_spacing,coverage_pct,feasible_calls,total_solve_ms,p95_check_ms,solves_per_sec,peak_mem_kb\n";
    const rows = chosen.map((r) => [r.run_id, r.name, r.algorithm, r.status, r.candidate_count, r.k_units, r.optimal_spacing, r.coverage_pct, r.feasible_calls, r.total_solve_ms, r.p95_check_ms, r.solves_per_sec, r.peak_mem_kb].map(csvSafe).join(",")).join("\n");
    downloadTextFile("corridorfit_run_comparison.csv", hdr + rows, "text/csv");
  };

  return (
    <div className="space-y-4">
      <ErrorBanner message={error} onDismiss={() => setError("")} />

      {/* Live Binary vs Linear Card from latest Optimizer Run */}
      {binCmp && linCmp && (
        <div className="card p-5 space-y-3 border border-indigo-500/35">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold flex items-center gap-2"><GitCompare size={16} className="text-indigo-400" /> Latest Run: Binary Max vs Linear Scan</h2>
              <p className="text-xs text-[var(--text-secondary)]">{lastResult.name} · K={lastResult.k_units} · Range [{lastResult.lo}, {lastResult.hi}]</p>
            </div>
            {liveSpeedup && (
              <span className="px-3 py-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/35 text-xs font-mono font-bold">
                {liveSpeedup}× fewer checks{linCmp.status === "CAPPED" ? "+" : ""}
              </span>
            )}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            {[
              { label: "Binary / Selected Search", calls: binCmp.feasible_calls, ms: binCmp.total_solve_ms, tone: "bg-cyan-500", status: binCmp.status },
              { label: "Linear Scan (Naive)", calls: linCmp.feasible_calls, ms: linCmp.total_solve_ms, tone: "bg-rose-500", status: linCmp.status },
            ].map((row) => {
              const denom = Math.max(1, binCmp.feasible_calls, linCmp.feasible_calls);
              const pct = Math.max(4, (row.calls / denom) * 100);
              const exportCsv = () => {
    if (!chosen.length) return;
    const hdr = "run_id,name,algorithm,status,candidate_count,k_units,optimal_spacing,coverage_pct,feasible_calls,total_solve_ms,p95_check_ms,solves_per_sec,peak_mem_kb\n";
    const rows = chosen.map((r) => [r.run_id, r.name, r.algorithm, r.status, r.candidate_count, r.k_units, r.optimal_spacing, r.coverage_pct, r.feasible_calls, r.total_solve_ms, r.p95_check_ms, r.solves_per_sec, r.peak_mem_kb].map(csvSafe).join(",")).join("\n");
    downloadTextFile("corridorfit_run_comparison.csv", hdr + rows, "text/csv");
  };

  return (
                <div key={row.label} className="rounded-xl surface-subtle p-3.5 space-y-2 border border-[var(--border-color)]/70">
                  <div className="flex items-center justify-between">
                    <span className="font-bold">{row.label}</span>
                    <StatusPill status={row.status} />
                  </div>
                  <div className="h-3 rounded-full bg-slate-500/15 overflow-hidden">
                    <div className={`h-full rounded-full ${row.tone}`} style={{ width: `${pct}%` }} />
                  </div>
                  <div className="flex justify-between font-mono text-[11px] text-[var(--text-secondary)]">
                    <span><strong className="text-[var(--text-primary)]">{row.calls.toLocaleString()}</strong> calls</span>
                    <span>{Number(row.ms).toFixed(3)} ms</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Multi-Run Selector */}
      <div className="card p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold">Compare Saved Runs (pick 2–4)</h3>
            <p className="text-xs text-[var(--text-secondary)]">Select runs from Optimizer executions to inspect deltas in checks, optimal spacing, coverage, and time.</p>
          </div>
          <div className="flex items-center gap-2">
            {chosen.length > 0 && (
              <button type="button" onClick={exportCsv} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl surface-subtle border border-[var(--border-color)] text-xs font-semibold hover:opacity-85"><Download size={12} /> CSV</button>
            )}
            <button type="button" onClick={loadRuns} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl surface-subtle border border-[var(--border-color)] text-xs font-semibold hover:opacity-85"><RefreshCw size={12} /> Refresh</button>
          </div>
        </div>

        {runs.length === 0 ? (
          <div className="text-xs text-[var(--text-secondary)] py-4">No persisted runs yet. Click <strong>Maximize Min Gap</strong> in Optimizer to record runs for comparison.</div>
        ) : (
          <div className="flex flex-wrap gap-2">
            {runs.slice(0, 20).map((r) => {
              const active = selectedIds.includes(r.run_id);
              const exportCsv = () => {
    if (!chosen.length) return;
    const hdr = "run_id,name,algorithm,status,candidate_count,k_units,optimal_spacing,coverage_pct,feasible_calls,total_solve_ms,p95_check_ms,solves_per_sec,peak_mem_kb\n";
    const rows = chosen.map((r) => [r.run_id, r.name, r.algorithm, r.status, r.candidate_count, r.k_units, r.optimal_spacing, r.coverage_pct, r.feasible_calls, r.total_solve_ms, r.p95_check_ms, r.solves_per_sec, r.peak_mem_kb].map(csvSafe).join(",")).join("\n");
    downloadTextFile("corridorfit_run_comparison.csv", hdr + rows, "text/csv");
  };

  return (
                <button key={r.run_id} type="button" onClick={() => toggle(r.run_id)} className={`px-3 py-1.5 rounded-xl text-xs border font-medium transition ${active ? "cf-gradient text-white border-transparent shadow-md" : "surface-subtle border-[var(--border-color)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"}`}>
                  {r.name} <span className="font-mono opacity-80">(K={r.k_units} · {r.feasible_calls}c)</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Side-by-Side Comparison Matrix */}
      {chosen.length > 0 && (
        <div className="card p-5 space-y-4">
          <div className="overflow-x-auto">
            <table className="w-full text-[11px]">
              <thead>
                <tr className="text-left text-[var(--text-secondary)] border-b border-[var(--border-color)] whitespace-nowrap">
                  <th className="py-2 pr-2">Run</th>
                  <th className="py-2 px-2">Algo</th>
                  <th className="py-2 px-2">Status</th>
                  <th className="py-2 px-2 text-right">M / K</th>
                  <th className="py-2 px-2 text-right">x*</th>
                  <th className="py-2 px-1.5 text-right">Cov</th>
                  <th className="py-2 px-1.5 w-24">Checks</th>
                  <th className="py-2 px-1.5 text-right">p95</th>
                  <th className="py-2 px-1.5 text-right">s/s</th>
                  <th className="py-2 px-1.5 text-right">KB</th>
                  <th className="py-2 pl-1.5 text-right w-24">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-color)]/50">
                {chosen.map((r) => {
                  const isWin = r.run_id === winnerId && chosen.length > 1;
                  const exportCsv = () => {
    if (!chosen.length) return;
    const hdr = "run_id,name,algorithm,status,candidate_count,k_units,optimal_spacing,coverage_pct,feasible_calls,total_solve_ms,p95_check_ms,solves_per_sec,peak_mem_kb\n";
    const rows = chosen.map((r) => [r.run_id, r.name, r.algorithm, r.status, r.candidate_count, r.k_units, r.optimal_spacing, r.coverage_pct, r.feasible_calls, r.total_solve_ms, r.p95_check_ms, r.solves_per_sec, r.peak_mem_kb].map(csvSafe).join(",")).join("\n");
    downloadTextFile("corridorfit_run_comparison.csv", hdr + rows, "text/csv");
  };

  return (
                    <tr key={r.run_id} className={isWin ? "bg-emerald-500/8" : ""}>
                      <td className="py-2 pr-2 max-w-[220px]">
                        <div className="font-semibold flex items-center gap-1.5 flex-wrap">
                          <span className="truncate">{r.name}</span>
                          {isWin && <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-[9px] font-bold shrink-0"><Award size={10} /> Winner</span>}
                        </div>
                        <div className="text-[10px] font-mono text-[var(--text-secondary)]">{r.run_id}</div>
                      </td>
                      <td className="py-2 px-2 font-mono whitespace-nowrap">{r.algorithm}</td>
                      <td className="py-2 px-2 whitespace-nowrap"><StatusPill status={r.status} /></td>
                      <td className="py-2 px-2 text-right font-mono whitespace-nowrap">{r.candidate_count} / {r.k_units}</td>
                      <td className="py-2 px-2 text-right whitespace-nowrap">
                        <div className="font-mono font-bold text-emerald-600 dark:text-emerald-400">{r.optimal_spacing ?? "INF"}</div>
                        {r.optimal_spacing != null && <div className="h-1.5 rounded-full bg-slate-500/15 mt-1 overflow-hidden"><div className="h-full bg-emerald-500" style={{ width: `${Math.max(4, (r.optimal_spacing / maxGap) * 100)}%` }} /></div>}
                      </td>
                      <td className="py-2 px-2 text-right font-mono whitespace-nowrap">{r.coverage_pct != null ? `${r.coverage_pct}%` : "–"}</td>
                      <td className="py-2 px-1.5">
                        <div className="flex items-center gap-1">
                          <div className="flex-1 h-2 rounded-full bg-slate-500/15 overflow-hidden"><div className="h-full bg-cyan-500" style={{ width: `${Math.max(5, (Number(r.feasible_calls || 0) / maxChecks) * 100)}%` }} /></div>
                          <span className="font-mono font-bold w-6 text-right">{r.feasible_calls}</span>
                        </div>
                      </td>
                      <td className="py-2 px-1.5 text-right font-mono whitespace-nowrap">{r.p95_check_ms != null ? Number(r.p95_check_ms).toFixed(4) : "–"}</td>
                      <td className="py-2 px-1.5 text-right font-mono whitespace-nowrap">{r.solves_per_sec ?? "–"}</td>
                      <td className="py-2 px-1.5 text-right font-mono whitespace-nowrap">{r.peak_mem_kb != null ? Number(r.peak_mem_kb).toFixed(2) : "–"}</td>
                      <td className="py-2 pl-1.5 text-right whitespace-nowrap">
                        <div className="font-mono">{Number(r.total_solve_ms || 0).toFixed(2)} ms</div>
                        <div className="h-1.5 rounded-full bg-slate-500/15 mt-1 overflow-hidden"><div className="h-full bg-indigo-500" style={{ width: `${Math.max(4, (Number(r.total_solve_ms || 0) / maxMs) * 100)}%` }} /></div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
