import React, { useEffect, useState } from "react";
import { AlertTriangle, BookmarkPlus, CheckCircle2, Clock, Cpu, History, MapPin, Play, ShieldAlert, XCircle } from "lucide-react";
import { apiFetch } from "../api/client.js";
import { CorridorMap } from "../components/CorridorMap.jsx";
import { DonutRing } from "../components/DonutRing.jsx";
import { ErrorBanner, KpiCard, StatusPill } from "../components/Shared.jsx";

export default function OptimizerTab({
  corridors,
  selectedId,
  onSelectCorridor,
  onRefreshCorridors,
  lastResult,
  onSolved,
  onJumpToMap,
  onJumpToTrace,
  onJumpToHistory,
}) {
  const [mode, setMode] = useState("preset");
  const [positionsText, setPositionsText] = useState("0, 2, 5, 9, 14, 20");
  const [labelsText, setLabelsText] = useState("");
  const [kUnits, setKUnits] = useState(3);
  const [lo, setLo] = useState("1");
  const [hi, setHi] = useState("20");
  const [algorithm, setAlgorithm] = useState("binary_max");
  const [compareLinear, setCompareLinear] = useState(true);
  const [measureMem, setMeasureMem] = useState(true);
  const [costPerUnit, setCostPerUnit] = useState(45000);
  const [recentRuns, setRecentRuns] = useState([]);
  const [loading, setLoading] = useState(false);
  const [showSaveForm, setShowSaveForm] = useState(false);
  const [presetName, setPresetName] = useState("");
  const [presetUnit, setPresetUnit] = useState("km");
  const [presetInfra, setPresetInfra] = useState("EV Chargers");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [timing, setTiming] = useState("");

  const activePreset = corridors.find((c) => c.corridor_id === selectedId) || null;
  const loadRecent = () => apiFetch("/api/runs").then(({ data }) => setRecentRuns((data.runs || []).slice(0, 5))).catch(() => {});
  useEffect(() => { loadRecent(); }, []);

  const parseManual = () => {
    const tokens = positionsText.split(/[\s,;]+/).map((s) => s.trim()).filter(Boolean);
    if (tokens.length < 2) throw new Error("Enter at least 2 integer coordinates (e.g. 0, 2, 5, 9, 14, 20).");
    const pos = [];
    for (let i = 0; i < tokens.length; i += 1) {
      if (!/^\d+$/.test(tokens[i])) throw new Error(`Invalid coordinate "${tokens[i]}" at position ${i + 1}. Use non-negative integers.`);
      const n = Number(tokens[i]);
      if (!Number.isSafeInteger(n)) throw new Error(`Coordinate "${tokens[i]}" is out of range.`);
      pos.push(n);
    }
    const lbls = labelsText.split(",").map((s) => s.trim()).filter(Boolean);
    return { pos, lbls: lbls.length ? lbls : undefined };
  };

  const runOptimize = async (opts = {}) => {
    setError("");
    if (!opts.preserveNotice) setNotice("");
    const useMode = opts.mode ?? mode;
    const useId = opts.corridorId ?? selectedId;
    const useK = Number(opts.kUnits ?? kUnits);
    const useLo = (opts.lo ?? lo) === "" ? null : Number(opts.lo ?? lo);
    const useHi = (opts.hi ?? hi) === "" ? null : Number(opts.hi ?? hi);
    if (!Number.isInteger(useK) || useK < 2) { setError("Units to Place (K) must be an integer ≥ 2."); return; }
    if (useLo !== null && (!Number.isInteger(useLo) || useLo < 0)) { setError("Search LO must be a non-negative integer."); return; }
    if (useHi !== null && (!Number.isInteger(useHi) || useHi < 0)) { setError("Search HI must be a non-negative integer."); return; }
    if (useLo !== null && useHi !== null && useLo > useHi) { setError(`Search LO (${useLo}) cannot exceed Search HI (${useHi}).`); return; }
    setLoading(true);
    const body = {
      algorithm: opts.algorithm ?? algorithm,
      k_units: useK,
      lo: useLo,
      hi: useHi,
      compare_linear: compareLinear,
      measure_memory: measureMem,
      unit: useMode === "preset" && activePreset ? activePreset.unit || "km" : presetUnit,
      persist_run: opts.persist !== false,
    };
    try {
      if (useMode === "preset" && useId) body.corridor_id = useId;
      else {
        const { pos, lbls } = parseManual();
        body.positions = pos;
        body.labels = lbls;
        body.name = presetName.trim() || "Manual Corridor";
      }
      const { data, clientMs, serverTiming } = await apiFetch("/api/optimize", { method: "POST", body });
      onSolved(data);
      setTiming(`${clientMs} ms${serverTiming ? ` · ${serverTiming}` : ""}`);
      if (opts.persist !== false) loadRecent();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (mode === "preset" && activePreset) {
      setKUnits(activePreset.k_units);
      setLo(activePreset.lo ?? "1");
      setHi(activePreset.hi ?? String(activePreset.span || 20));
    }
    if (!lastResult && selectedId && activePreset) {
      runOptimize({ mode: "preset", corridorId: selectedId, kUnits: activePreset.k_units, lo: activePreset.lo ?? 1, hi: activePreset.hi ?? activePreset.span, persist: false });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, activePreset, mode]);

  const pickPreset = (cr) => {
    setMode("preset"); setShowSaveForm(false); onSelectCorridor(cr.corridor_id);
    setKUnits(cr.k_units); setLo(cr.lo ?? "1"); setHi(cr.hi ?? String(cr.span));
    runOptimize({ mode: "preset", corridorId: cr.corridor_id, kUnits: cr.k_units, lo: cr.lo ?? 1, hi: cr.hi ?? cr.span });
  };

  const handleClone = async () => {
    if (!activePreset) return;
    try {
      const { data } = await apiFetch(`/api/corridors/${activePreset.corridor_id}`);
      const pos = data.positions || data.positions_preview || [];
      setPositionsText(pos.join(", "));
      setLabelsText((data.labels_preview || []).slice(0, pos.length).join(", "));
      setKUnits(activePreset.k_units); setLo(activePreset.lo ?? "1"); setHi(activePreset.hi ?? String(activePreset.span));
      setPresetName(`${activePreset.name} (Copy)`);
      setPresetUnit(activePreset.unit || "km");
      setPresetInfra(activePreset.infra_type || "EV Chargers");
      setMode("manual"); setShowSaveForm(true);
    } catch (err) { setError(err.message); }
  };

  const handleSavePreset = async (e) => {
    e.preventDefault(); setError("");
    if (!presetName.trim()) { setError("Enter a preset name."); return; }
    try {
      const { pos, lbls } = parseManual();
      const { data } = await apiFetch("/api/corridors", {
        method: "POST",
        body: { name: presetName.trim(), positions: pos, labels: lbls, k_units: Number(kUnits), lo: lo === "" ? null : Number(lo), hi: hi === "" ? null : Number(hi), unit: presetUnit, infra_type: presetInfra, description: `Custom ${presetInfra} corridor (${pos.length} stops, K=${kUnits}).` },
      });
      await onRefreshCorridors();
      const cid = data.corridor.corridor_id;
      onSelectCorridor(cid); setMode("preset"); setShowSaveForm(false);
      setNotice(`Saved "${data.corridor.name}" to your presets!`); setPresetName("");
      runOptimize({ mode: "preset", corridorId: cid, kUnits: Number(kUnits), lo: lo === "" ? null : Number(lo), hi: hi === "" ? null : Number(hi), preserveNotice: true });
    } catch (err) { setError(err.message); }
  };

  const unit = mode === "preset" && activePreset ? activePreset.unit || "km" : presetUnit;
  const infra = mode === "preset" && activePreset ? activePreset.infra_type || "Units" : presetInfra;
  const pl = lastResult?.placement;
  const optCalls = lastResult?.solve?.feasible_calls;
  const linCalls = lastResult?.linear_compare?.feasible_calls;

  return (
    <div className="space-y-4">
      <ErrorBanner message={error} onDismiss={() => setError("")} />
      {notice && <div className="rounded-xl bg-emerald-500/12 border border-emerald-500/35 px-4 py-2 text-xs text-emerald-700 dark:text-emerald-300 font-medium">{notice}</div>}

      {/* Preset Strip */}
      <div className="card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-bold">Saved Corridors ({corridors.length})</div>
          <div className="inline-flex p-1 rounded-xl surface-subtle text-xs font-semibold">
            <button type="button" onClick={() => { setMode("preset"); setShowSaveForm(false); }} className={`px-3 py-1 rounded-lg transition whitespace-nowrap ${mode === "preset" ? "cf-gradient text-white" : "text-[var(--text-secondary)]"}`}>Preset Corridor</button>
            <button type="button" onClick={() => setMode("manual")} className={`px-3 py-1 rounded-lg transition whitespace-nowrap ${mode === "manual" ? "cf-gradient text-white" : "text-[var(--text-secondary)]"}`}>Manual Input</button>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {corridors.map((cr) => {
            const active = mode === "preset" && selectedId === cr.corridor_id;
            return (
              <button key={cr.corridor_id} type="button" onClick={() => pickPreset(cr)} className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${active ? "cf-gradient text-white border-transparent shadow-[0_0_16px_rgba(99,102,241,0.45)]" : "surface-subtle text-[var(--text-secondary)] border-[var(--border-color)] hover:text-[var(--text-primary)]"}`}>
                {cr.name}
              </button>
            );
          })}
          <button type="button" onClick={() => { setMode("manual"); setShowSaveForm(true); }} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-dashed border-cyan-500/50 text-cyan-700 dark:text-cyan-300 text-xs font-semibold hover:bg-cyan-500/10">
            <BookmarkPlus size={13} /> + Add Preset
          </button>
          {mode === "preset" && activePreset && (
            <button type="button" onClick={handleClone} className="px-3 py-1.5 rounded-xl surface-subtle border border-[var(--border-color)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] text-xs font-semibold">Clone &amp; Tweak</button>
          )}
        </div>
        <p className="text-xs text-[var(--text-secondary)]">{mode === "preset" && activePreset ? activePreset.description : "Enter candidate coordinates (even unsorted — auto-sorted!) and save as a reusable preset."}</p>
      </div>

      {/* Config Form */}
      <div className="card p-5 space-y-4">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h2 className="text-sm font-bold">Corridor Configuration</h2>
          {timing && <span className="text-[11px] font-mono text-[var(--text-secondary)]">{timing}</span>}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
          {mode === "manual" && (
            <>
              <label className="space-y-1 md:col-span-2 lg:col-span-3">
                <span className="font-semibold text-[var(--text-secondary)]">Candidate Positions ({unit}, comma-separated)</span>
                <input value={positionsText} onChange={(e) => setPositionsText(e.target.value)} className="w-full cf-input px-3 py-2 text-sm font-mono" placeholder="0, 2, 5, 9, 14, 20" />
              </label>
              <label className="space-y-1 md:col-span-2">
                <span className="font-semibold text-[var(--text-secondary)]">Optional Stop Names</span>
                <input value={labelsText} onChange={(e) => setLabelsText(e.target.value)} className="w-full cf-input px-3 py-2 text-sm" placeholder="Entry, Plaza A, Hub..." />
              </label>
            </>
          )}
          <label className="space-y-1">
            <span className="font-semibold text-[var(--text-secondary)]">Units to Place (K)</span>
            <input type="number" min="2" value={kUnits} onChange={(e) => setKUnits(e.target.value)} className="w-full cf-input px-3 py-2 text-sm font-mono" />
          </label>
          <label className="space-y-1">
            <span className="font-semibold text-[var(--text-secondary)]">Search LO ({unit})</span>
            <input type="number" min="0" value={lo} onChange={(e) => setLo(e.target.value)} placeholder="auto" className="w-full cf-input px-3 py-2 text-sm font-mono" />
          </label>
          <label className="space-y-1">
            <span className="font-semibold text-[var(--text-secondary)]">Search HI ({unit})</span>
            <input type="number" min="0" value={hi} onChange={(e) => setHi(e.target.value)} placeholder="auto" className="w-full cf-input px-3 py-2 text-sm font-mono" />
          </label>
          <label className="space-y-1">
            <span className="font-semibold text-[var(--text-secondary)]">Algorithm (Max)</span>
            <select value={algorithm} onChange={(e) => setAlgorithm(e.target.value)} className="w-full cf-input px-3 py-2 text-sm">
              <option value="binary_max">Binary (ceil-mid)</option>
              <option value="exponential_max">Exponential (max)</option>
              <option value="linear_max">Linear (Naive)</option>
            </select>
          </label>
          <div className="flex items-end">
            <button type="button" disabled={loading} onClick={() => runOptimize()} className="w-full inline-flex items-center justify-center gap-2 rounded-xl cf-gradient text-white px-4 py-2 text-sm font-bold disabled:opacity-60">
              <Play size={14} fill="currentColor" /> {loading ? "Solving…" : "Maximize Min Gap"}
            </button>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--text-secondary)]">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={compareLinear} onChange={(e) => setCompareLinear(e.target.checked)} className="accent-indigo-500" />
            Compare against naive Linear Scan (cap 5,000)
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={measureMem} onChange={(e) => setMeasureMem(e.target.checked)} className="accent-cyan-500" />
            Measure run space (KB)
          </label>
        </div>

        {mode === "manual" && showSaveForm && (
          <form onSubmit={handleSavePreset} className="rounded-xl surface-subtle border border-cyan-500/35 p-3.5 grid grid-cols-1 sm:grid-cols-4 gap-2.5 text-xs">
            <input value={presetName} onChange={(e) => setPresetName(e.target.value)} placeholder="Preset name (e.g. Airport Loop)" className="cf-input px-3 py-2 sm:col-span-2" required />
            <select value={presetUnit} onChange={(e) => setPresetUnit(e.target.value)} className="cf-input px-3 py-2"><option value="km">km</option><option value="m">m</option><option value="mi">mi</option></select>
            <div className="flex gap-2">
              <button type="submit" className="flex-1 cf-gradient text-white rounded-xl px-3 py-2 font-bold">Save</button>
              <button type="button" onClick={() => setShowSaveForm(false)} className="px-2.5 rounded-xl border border-[var(--border-color)]">✕</button>
            </div>
            <input value={presetInfra} onChange={(e) => setPresetInfra(e.target.value)} placeholder="Unit type (EV Chargers, 5G Towers...)" className="cf-input px-3 py-1.5 sm:col-span-2 text-[11px]" />
          </form>
        )}
      </div>

      {/* 5 KPI Cards (incl. Peak Space Run) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <KpiCard label="Max Min Spacing (x*)" value={!lastResult ? "–" : lastResult.status === "OPTIMAL" ? `${lastResult.optimal_spacing} ${unit}` : "INFEASIBLE"} sub={lastResult ? `Naive equal: ${lastResult.naive_equal_spacing} ${unit}${lastResult.naive_overestimates ? " (OVER!)" : ""}` : "ceil-mid search"} icon={MapPin} tone={lastResult?.status === "OPTIMAL" ? "green" : "red"} />
        <KpiCard label="Feasibility Checks" value={optCalls ?? "–"} sub={linCalls != null ? `vs Linear: ${linCalls}${lastResult.linear_compare.status === "CAPPED" ? "+" : ""}${lastResult.linear_compare.status !== "CAPPED" && linCalls > 0 && optCalls != null ? ` (${(((linCalls - optCalls) / linCalls) * 100).toFixed(1)}% cut)` : ""}` : "O(log(HI - LO))"} icon={Cpu} tone="cyan" />
        <KpiCard label="Corridor Coverage" value={pl ? `${pl.span_coverage_pct}%` : "–"} sub={pl ? `Gaps: ${pl.actual_min_gap}–${pl.actual_max_gap} ${unit}` : `Span = ${lastResult?.span ?? "–"}`} icon={CheckCircle2} tone="blue" />
        <KpiCard label="Solve Time" value={lastResult?.solve ? `${lastResult.solve.total_solve_ms.toFixed(2)} ms` : "–"} sub={lastResult?.solve ? `p95 ${lastResult.solve.p95_check_ms.toFixed(4)} · ${lastResult.solve.solves_per_sec} s/s` : "Pure Python greedy"} icon={Clock} tone="amber" />
        <KpiCard label="Peak Space (Run)" value={lastResult?.solve?.peak_mem_kb != null ? `${lastResult.solve.peak_mem_kb.toFixed(2)} KB` : "–"} sub={lastResult?.solve ? `${lastResult.solve.min_check_ms.toFixed(3)}–${lastResult.solve.max_check_ms.toFixed(3)} ms` : "tracemalloc peak"} icon={Cpu} tone="cyan" />
      </div>

      {/* Hero + Donut + Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className={`card p-5 lg:col-span-8 flex flex-col justify-between gap-3 border ${lastResult?.status === "OPTIMAL" ? "border-emerald-500/40" : lastResult?.status === "INFEASIBLE" ? "border-rose-500/45" : "border-[var(--border-color)]"}`}>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1.5 flex-1 min-w-0">
              <div className="flex items-center gap-2">
                {lastResult?.status === "OPTIMAL" ? <CheckCircle2 className="text-emerald-500 shrink-0" size={20} /> : lastResult?.status === "INFEASIBLE" ? <XCircle className="text-rose-500 shrink-0" size={20} /> : <AlertTriangle className="text-amber-500 shrink-0" size={20} />}
                <StatusPill status={lastResult?.status || "READY"} />
                {lastResult?.was_sorted_automatically && <span className="text-[10px] px-2 py-0.5 rounded-full bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border border-cyan-500/30 font-semibold">Auto-Sorted</span>}
              </div>
              <h2 className="text-xl font-bold tracking-tight">
                {!lastResult ? "Ready to Optimize" : lastResult.status === "OPTIMAL" ? `Best Minimum Gap: ${lastResult.optimal_spacing} ${unit} (${lastResult.k_units} ${infra})` : "INFEASIBLE Placement"}
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                {lastResult?.reason || (pl ? `Placed at [${pl.placed_positions.join(", ")}] ${unit} · gaps [${pl.gaps.join(", ")}] ${unit} · ${pl.unused_candidates} unused spots.` : "")}
              </p>
            </div>
            {pl && <DonutRing pct={pl.span_coverage_pct} feasible={lastResult?.status === "OPTIMAL"} label="Span Covered" sub={`${lastResult.k_units}/${lastResult.candidate_count} used`} />}
          </div>

          {lastResult?.naive_overestimates && lastResult.status === "OPTIMAL" && (
            <div className="rounded-xl bg-amber-500/12 border border-amber-500/35 px-4 py-2.5 text-xs flex items-start gap-2.5 text-amber-800 dark:text-amber-200">
              <ShieldAlert size={16} className="shrink-0 mt-0.5 text-amber-500" />
              <span><strong>Why naive equal spacing fails:</strong> <code>floor({lastResult.span} / {lastResult.k_units - 1}) = {lastResult.naive_equal_spacing} {unit}</code> assumes you can place units anywhere — no valid combination of candidate stops supports that gap. Exact optimum is <strong>{lastResult.optimal_spacing} {unit}</strong>.</span>
            </div>
          )}

          {lastResult?.proof && lastResult.status === "OPTIMAL" && (
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono pt-1 border-t border-[var(--border-color)]/60">
              <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">feasible({lastResult.proof.x_star}) = TRUE</span>
              {lastResult.proof.x_plus_1 !== null && (
                <span className="px-2.5 py-1 rounded-lg bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30">feasible({lastResult.proof.x_plus_1}) = FALSE</span>
              )}
              <button type="button" onClick={onJumpToTrace} className="ml-auto font-sans text-cyan-600 dark:text-cyan-400 font-semibold hover:underline">Open Ceil-Mid Trace →</button>
            </div>
          )}
        </div>

        {/* CapEx + Recent Activity */}
        <div className="card p-5 lg:col-span-4 flex flex-col justify-between gap-3">
          <div className="space-y-1.5 border-b border-[var(--border-color)]/60 pb-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold">Deployment Budget</span>
              <label className="font-mono text-[11px] text-[var(--text-secondary)]">
                $<input type="number" min="0" value={costPerUnit} onChange={(e) => setCostPerUnit(e.target.value)} className="w-20 cf-input px-1.5 py-0.5 ml-1 text-xs" />/unit
              </label>
            </div>
            <div className="font-mono text-lg font-bold text-emerald-600 dark:text-emerald-400">
              ${((lastResult?.k_units || Number(kUnits)) * Number(costPerUnit || 0)).toLocaleString()}
              <span className="text-[10px] font-sans font-normal text-[var(--text-secondary)] ml-1.5">
                ({lastResult?.k_units || kUnits} vs {lastResult?.candidate_count || "–"} full build)
              </span>
            </div>
          </div>

          <div className="space-y-1 flex-1">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold flex items-center gap-1.5"><History size={13} className="text-indigo-400" /> Recent Activity</h3>
              <button type="button" onClick={onJumpToHistory} className="text-[11px] font-semibold text-cyan-600 dark:text-cyan-400 hover:underline">View All →</button>
            </div>
            <div className="divide-y divide-[var(--border-color)]/50 text-xs">
              {recentRuns.length ? recentRuns.map((r) => (
                <div key={r.run_id} className="py-1.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold truncate">{r.name}</div>
                    <div className="text-[10px] font-mono text-[var(--text-secondary)]">K={r.k_units} · {r.feasible_calls} checks</div>
                  </div>
                  <span className={`font-mono font-bold shrink-0 ${r.status === "OPTIMAL" ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>{r.optimal_spacing ?? "INF"}</span>
                </div>
              )) : <div className="py-2 text-[var(--text-secondary)]">No saved runs yet.</div>}
            </div>
          </div>
        </div>
      </div>

      {/* Live 1D Corridor Highway Map */}
      {lastResult?.slider_positions && pl && (
        <div className="card p-5 space-y-2">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div>
              <h3 className="text-sm font-bold flex items-center gap-2"><MapPin size={15} className="text-emerald-500" /> 1D Corridor Placement Preview</h3>
              <p className="text-xs text-[var(--text-secondary)]">Hover any pin or unused stop for details. Arcs show actual adjacent gaps.</p>
            </div>
            <button type="button" onClick={onJumpToMap} className="text-xs font-semibold text-cyan-600 dark:text-cyan-400 hover:underline">Open Interactive Map &amp; Sliders →</button>
          </div>
          <CorridorMap positions={lastResult.slider_positions} labels={lastResult.slider_labels} placedPositions={pl.placed_positions} feasible={true} unit={unit} />
        </div>
      )}
    </div>
  );
}
