import React, { useEffect, useState } from "react";
import { BarChart3, Clock, Cpu, Download, Play, Zap } from "lucide-react";
import { BarElement, CategoryScale, Chart as ChartJS, Legend, LinearScale, LineElement, LogarithmicScale, PointElement, Tooltip } from "chart.js";
import { Bar, Line } from "react-chartjs-2";
import { apiFetch, csvSafe, downloadTextFile } from "../api/client.js";
import { ErrorBanner, KpiCard } from "../components/Shared.jsx";

ChartJS.register(BarElement, CategoryScale, LinearScale, LogarithmicScale, PointElement, LineElement, Tooltip, Legend);

export default function BenchmarksTab({ dark = true }) {
  const [data, setData] = useState(null);
  const [viewMode, setViewMode] = useState("chartjs");
  const [compR, setCompR] = useState(1000000);
  const [compM, setCompM] = useState(50000);
  const [miniPos, setMiniPos] = useState(5000);
  const [miniGap, setMiniGap] = useState(500000);
  const [miniRes, setMiniRes] = useState(null);
  const [running, setRunning] = useState(false);
  const [imgStatus, setImgStatus] = useState({});
  const [error, setError] = useState("");

  useEffect(() => { apiFetch("/api/benchmarks/latest").then(({ data: d }) => setData(d)).catch((e) => setError(e.message)); }, []);

  const runMini = async () => {
    setError(""); setRunning(true);
    try {
      const { data: res } = await apiFetch("/api/benchmarks/run", { method: "POST", body: { num_positions: Number(miniPos), span: 1000000, target_gap: Number(miniGap) } });
      setMiniRes(res);
    } catch (err) { setError(err.message); } finally { setRunning(false); }
  };

  const exportCsv = () => {
    if (!data) return;
    const hdr = "case,true_x_star,k_units,binary_calls,exp_calls,binary_avg_ms,p95_check_ms,linear_calls,check_speedup\n";
    const body = data.position_cases.map((c) => [c.case, c.true_x_star, c.k_units, c.binary.calls, c.exponential.calls, c.binary.avg_ms, c.binary.p95_check_ms, c.linear.true_calls_needed, c.check_speedup].map(csvSafe).join(",")).join("\n");
    downloadTextFile("corridorfit_benchmarks.csv", hdr + body, "text/csv");
  };

  const pos99 = data?.position_cases?.find((c) => c.case === "99%");
  const tickColor = dark ? "#94a3b8" : "#475569";
  const gridColor = dark ? "rgba(148,163,184,0.12)" : "rgba(71,85,105,0.12)";
  const legendColor = dark ? "#cbd5e1" : "#1e293b";
  const binUpper = Math.ceil(Math.log2(Math.max(2, Number(compR)))) + 1;
  const linAvg = Math.round(Number(compR) * 0.5);

  const callsChart = data && {
    labels: data.range_sweep.map((r) => r.range_hi.toLocaleString()),
    datasets: [
      { label: "Linear Scan", data: data.range_sweep.map((r) => r.linear.true_calls_needed), borderColor: "#f43f5e", backgroundColor: "#f43f5e", tension: 0.2 },
      { label: "Binary Search Max", data: data.range_sweep.map((r) => r.binary.calls), borderColor: dark ? "#22d3ee" : "#0284c7", backgroundColor: dark ? "#22d3ee" : "#0284c7", tension: 0.2 },
      { label: "Exponential + Binary Max", data: data.range_sweep.map((r) => r.exponential.calls), borderColor: dark ? "#a78bfa" : "#7c3aed", backgroundColor: dark ? "#a78bfa" : "#7c3aed", tension: 0.2, borderDash: [5, 4] },
    ],
  };

  return (
    <div className="space-y-4">
      <ErrorBanner message={error} onDismiss={() => setError("")} />
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <KpiCard label="Positions (M)" value={data ? data.m_main.toLocaleString() : "–"} sub="Full [1, 1,000,000] range" icon={BarChart3} tone="blue" />
        <KpiCard label="Binary Calls (99%)" value={pos99 ? pos99.binary.calls : "–"} sub="Exact ceil(log2 1M) + 1" icon={Cpu} tone="cyan" />
        <KpiCard label="99% Avg Solve" value={pos99 ? `${pos99.binary.avg_ms} ms` : "–"} sub={pos99 ? `p95 check ${pos99.binary.p95_check_ms} ms` : "5 runs avg"} icon={Clock} tone="green" />
        <KpiCard label="Peak Check Speedup" value={pos99 ? `${pos99.check_speedup.toLocaleString()}×` : "–"} sub={pos99 ? `${pos99.check_reduction_pct}% fewer checks` : "vs Linear"} icon={Zap} tone="amber" />
      </div>

      <div className="card p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold">Feasibility Checks vs Search Range (up to 1,000,000)</h2>
          <div className="flex items-center gap-2">
            <div className="inline-flex p-1 rounded-xl surface-subtle text-xs font-semibold">
              <button type="button" onClick={() => setViewMode("chartjs")} className={`px-3 py-1 rounded-lg ${viewMode === "chartjs" ? "cf-gradient text-white" : "text-[var(--text-secondary)]"}`}>Interactive</button>
              <button type="button" onClick={() => setViewMode("png")} className={`px-3 py-1 rounded-lg ${viewMode === "png" ? "cf-gradient text-white" : "text-[var(--text-secondary)]"}`}>PNG Charts</button>
            </div>
            <button type="button" onClick={exportCsv} disabled={!data} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl surface-subtle border border-[var(--border-color)] text-xs font-semibold"><Download size={12} /> CSV</button>
          </div>
        </div>
        {viewMode === "chartjs" && callsChart ? (
          <div className="relative h-64"><Line data={callsChart} options={{ responsive: true, maintainAspectRatio: false, scales: { y: { type: "logarithmic", grid: { color: gridColor }, ticks: { color: tickColor } }, x: { grid: { color: gridColor }, ticks: { color: tickColor } } }, plugins: { legend: { labels: { color: legendColor } } } }} /></div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {["calls_vs_range.png", "time_vs_range.png", "position_invariance.png"].map((img) => {
              const st = imgStatus[img];
              return (
                <div key={img} className="rounded-xl border border-[var(--border-color)] overflow-hidden surface-subtle">
                  {st === "error" ? (
                    <div className="h-44 flex items-center justify-center text-xs text-rose-500">Chart unavailable</div>
                  ) : (
                    <>
                      {st !== "loaded" && <div className="h-44 flex items-center justify-center text-xs text-[var(--text-secondary)]">Loading chart…</div>}
                      <img src={`/api/benchmarks/charts/${img}`} alt={img} onLoad={() => setImgStatus((m) => ({ ...m, [img]: "loaded" }))} onError={() => setImgStatus((m) => ({ ...m, [img]: "error" }))} className={`w-full ${st === "loaded" ? "" : "hidden"}`} />
                    </>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {data && (
        <div className="card p-5 space-y-2 overflow-x-auto">
          <h3 className="text-sm font-bold">Required Benchmark Table (M = 50,000, R = [1, 1,000,000], 5 Runs Avg)</h3>
          <table className="w-full text-[11px]">
            <thead><tr className="text-left text-[10px] uppercase text-[var(--text-secondary)] border-b border-[var(--border-color)]">
              <th className="py-2 pr-1.5">Case</th><th className="py-2 px-1.5 text-right">x*</th><th className="py-2 px-1.5 text-right">K</th><th className="py-2 px-1.5 text-right">Bin</th><th className="py-2 px-1.5 text-right">Exp</th><th className="py-2 px-1.5 text-right">Avg ms</th><th className="py-2 px-1.5 text-right">Min–Max</th><th className="py-2 px-1.5 text-right">p95</th><th className="py-2 px-1.5 text-right">s/s</th><th className="py-2 px-1.5 text-right">KB</th><th className="py-2 px-1.5 text-right">Linear*</th><th className="py-2 pl-1.5 text-right">Speedup (C/T)</th>
            </tr></thead>
            <tbody className="divide-y divide-[var(--border-color)]/50 font-mono">
              {data.position_cases.map((c) => (
                <tr key={c.case}>
                  <td className="py-2 pr-1.5 font-sans font-semibold">{c.case}</td>
                  <td className="py-2 px-1.5 text-right">{c.true_x_star.toLocaleString()}</td>
                  <td className="py-2 px-1.5 text-right">{c.k_units}</td>
                  <td className="py-2 px-1.5 text-right text-cyan-700 dark:text-cyan-400 font-bold">{c.binary.calls}</td>
                  <td className="py-2 px-1.5 text-right text-violet-600 dark:text-violet-400">{c.exponential.calls}</td>
                  <td className="py-2 px-1.5 text-right">{c.binary.avg_ms}</td>
                  <td className="py-2 px-1.5 text-right text-[var(--text-secondary)] whitespace-nowrap">{c.binary.min_check_ms ?? "–"}–{c.binary.max_check_ms ?? "–"}</td>
                  <td className="py-2 px-1.5 text-right">{c.binary.p95_check_ms}</td>
                  <td className="py-2 px-1.5 text-right">{c.binary.solves_per_sec}</td>
                  <td className="py-2 px-1.5 text-right">{c.binary.aux_space_kb ?? "–"}</td>
                  <td className="py-2 px-1.5 text-right text-rose-600 dark:text-rose-400">{c.linear.true_calls_needed.toLocaleString()}*</td>
                  <td className="py-2 pl-1.5 text-right text-emerald-600 dark:text-emerald-400 font-bold whitespace-nowrap">{c.check_speedup.toLocaleString()}× / {c.time_speedup?.toLocaleString() ?? "–"}×</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {data?.range_sweep?.length > 0 && (
        <div className="card p-5 space-y-2 overflow-x-auto">
          <h3 className="text-sm font-bold">Search-Range Scaling Sweep (up to [1, 1,000,000])</h3>
          <table className="w-full text-xs min-w-[660px]">
            <thead><tr className="text-left text-[10px] uppercase text-[var(--text-secondary)] border-b border-[var(--border-color)]">
              <th className="py-2 pr-2">Range [1, HI]</th><th className="py-2 px-2 text-right">Target x*</th><th className="py-2 px-2 text-right">Bin / Max</th><th className="py-2 px-2 text-right">Exp</th><th className="py-2 px-2 text-right">Avg ms</th><th className="py-2 px-2 text-right">Aux KB</th><th className="py-2 px-2 text-right">Linear*</th><th className="py-2 pl-2 text-right">Speedup</th>
            </tr></thead>
            <tbody className="divide-y divide-[var(--border-color)]/50 font-mono">
              {data.range_sweep.map((r) => (
                <tr key={r.range_hi}>
                  <td className="py-2 pr-2 font-semibold">{r.range_hi.toLocaleString()}</td>
                  <td className="py-2 px-2 text-right">{r.target_x_star.toLocaleString()}</td>
                  <td className="py-2 px-2 text-right text-cyan-700 dark:text-cyan-400 font-bold">{r.binary.calls} / {r.theoretical_max_binary}</td>
                  <td className="py-2 px-2 text-right text-violet-600 dark:text-violet-400">{r.exponential.calls}</td>
                  <td className="py-2 px-2 text-right">{r.binary.avg_ms}</td>
                  <td className="py-2 px-2 text-right">{r.binary.aux_space_kb ?? "–"}</td>
                  <td className="py-2 px-2 text-right text-rose-600 dark:text-rose-400">{r.linear.true_calls_needed.toLocaleString()}*</td>
                  <td className="py-2 pl-2 text-right text-emerald-600 dark:text-emerald-400 font-bold">{r.check_speedup.toLocaleString()}×</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {data?.item_sweep?.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="card p-5 lg:col-span-7 overflow-x-auto space-y-2">
            <h3 className="text-sm font-bold">Candidate-Count Scaling &amp; Empirical O(1) Space (R = [1, 1,000,000])</h3>
            <table className="w-full text-xs font-mono">
              <thead><tr className="text-left text-[10px] uppercase text-[var(--text-secondary)] border-b border-[var(--border-color)]">
                <th className="py-2 pr-2">Positions (M)</th><th className="py-2 px-2 text-right">Bin</th><th className="py-2 px-2 text-right">Avg ms</th><th className="py-2 px-2 text-right">p95 ms</th><th className="py-2 pl-2 text-right">Aux KB</th>
              </tr></thead>
              <tbody className="divide-y divide-[var(--border-color)]/50">
                {data.item_sweep.map((r) => (
                  <tr key={r.m_positions}>
                    <td className="py-2 pr-2 font-semibold">{r.m_positions.toLocaleString()}</td>
                    <td className="py-2 px-2 text-right text-cyan-700 dark:text-cyan-400 font-bold">{r.binary.calls}</td>
                    <td className="py-2 px-2 text-right">{r.binary.avg_ms}</td>
                    <td className="py-2 px-2 text-right">{r.binary.p95_check_ms}</td>
                    <td className="py-2 pl-2 text-right text-emerald-600 dark:text-emerald-400 font-bold">{r.binary.aux_space_kb ?? "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="card p-5 lg:col-span-5 space-y-2">
            <h3 className="text-sm font-bold">Solve Time by Stops Count (ms)</h3>
            <div className="relative h-56">
              <Bar
                data={{
                  labels: data.item_sweep.map((r) => r.m_positions.toLocaleString()),
                  datasets: [{ label: "Binary Avg ms", data: data.item_sweep.map((r) => r.binary.avg_ms), backgroundColor: "#22d3ee", borderRadius: 6 }],
                }}
                options={{
                  responsive: true,
                  maintainAspectRatio: false,
                  scales: { y: { beginAtZero: true, grid: { color: gridColor }, ticks: { color: tickColor } }, x: { grid: { display: false }, ticks: { color: tickColor } } },
                  plugins: { legend: { display: false } },
                }}
              />
            </div>
          </div>
        </div>
      )}

      <div className="card p-5 space-y-3">
        <h3 className="text-sm font-bold">Complexity Playground &amp; Forecast</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <label className="space-y-1"><div className="flex justify-between font-mono"><span>Range (R)</span><strong>{Number(compR).toLocaleString()}</strong></div><input type="range" min="100" max="10000000" step="1000" value={compR} onChange={(e) => setCompR(e.target.value)} className="w-full accent-cyan-400" /></label>
          <label className="space-y-1"><div className="flex justify-between font-mono"><span>Positions (M)</span><strong>{Number(compM).toLocaleString()}</strong></div><input type="range" min="100" max="200000" step="500" value={compM} onChange={(e) => setCompM(e.target.value)} className="w-full accent-indigo-500" /></label>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 font-mono text-xs">
          <div className="surface-subtle rounded-xl p-3 border border-cyan-500/30"><div className="text-[10px] text-[var(--text-secondary)]">BINARY UPPER BOUND</div><div className="text-2xl font-bold text-cyan-700 dark:text-cyan-400">{binUpper} checks</div></div>
          <div className="surface-subtle rounded-xl p-3 border border-rose-500/30"><div className="text-[10px] text-[var(--text-secondary)]">LINEAR AVG (50%)</div><div className="text-2xl font-bold text-rose-600 dark:text-rose-400">{linAvg.toLocaleString()} checks</div></div>
        </div>
        <div className="surface-subtle rounded-xl px-3.5 py-2 text-[11px] text-[var(--text-secondary)]">
          <strong>Auxiliary Memory Contrast:</strong> CorridorFit greedy check uses flat <strong>O(1)</strong> aux space (two scalars), matching <strong>ThresholdFit</strong>; by contrast, Worker Pool (<strong>QueueFit</strong>) maintains a min-heap scaling as <strong>O(K)</strong>.
        </div>
      </div>

      <div className="card p-5 space-y-3">
        <h3 className="text-sm font-bold">Safe Live Mini-Benchmark</h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <label className="space-y-1"><span className="text-[var(--text-secondary)]">Positions (M)</span><input type="number" min="10" max="50000" value={miniPos} onChange={(e) => setMiniPos(e.target.value)} className="w-full cf-input px-3 py-2 font-mono" /></label>
          <label className="space-y-1"><span className="text-[var(--text-secondary)]">Target Gap x*</span><input type="number" min="1" max="999999" value={miniGap} onChange={(e) => setMiniGap(e.target.value)} className="w-full cf-input px-3 py-2 font-mono" /></label>
          <div className="flex items-end"><button type="button" disabled={running} onClick={runMini} className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl cf-gradient text-white px-4 py-2 font-bold"><Play size={13} fill="currentColor" /> {running ? "Running…" : "Run Live"}</button></div>
        </div>
        {miniRes && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 font-mono text-xs">
            <div className="surface-subtle rounded-xl p-3">Binary Max: <strong className="text-cyan-700 dark:text-cyan-400">{miniRes.binary.feasible_calls}</strong> ({miniRes.binary.total_solve_ms} ms · {miniRes.binary.peak_mem_kb ?? "–"} KB)</div>
            <div className="surface-subtle rounded-xl p-3">Exp Max: <strong className="text-violet-600 dark:text-violet-400">{miniRes.exponential.feasible_calls}</strong> ({miniRes.exponential.total_solve_ms} ms · {miniRes.exponential.peak_mem_kb ?? "–"} KB)</div>
            <div className="surface-subtle rounded-xl p-3">Linear needed: <strong className="text-rose-600 dark:text-rose-400">{miniRes.linear_true_calls.toLocaleString()}</strong></div>
          </div>
        )}
      </div>
    </div>
  );
}
