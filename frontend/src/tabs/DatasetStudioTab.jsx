import React, { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Database, Download, Edit3, Eye, Plus, RefreshCw, Search, Sparkles, Trash2, Upload } from "lucide-react";
import { apiFetch, downloadTextFile } from "../api/client.js";
import { ErrorBanner } from "../components/Shared.jsx";
import { detectGapAnomalies } from "../utils/anomaly.js";

const SAMPLE_CORRIDOR_CSV = `label,position\nEntry Gate,0\nRest Area A,2\nSolar Plaza,5\nTransit Hub,9\nNorth Overlook,14\nTerminal B,20\n`;

export default function DatasetStudioTab({ corridors, selectedId, onSelectCorridor, onRefreshCorridors, onUseInOptimizer, onDeletedActive }) {
  const [preview, setPreview] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [name, setName] = useState("");
  const [positionsText, setPositionsText] = useState("0, 10, 25, 40, 65, 90, 120");
  const [labelsText, setLabelsText] = useState("");
  const [kUnits, setKUnits] = useState(3);
  const [unit, setUnit] = useState("km");
  const [infraType, setInfraType] = useState("EV Chargers");
  const [category, setCategory] = useState("Custom");

  const [genName, setGenName] = useState("Synthetic Highway 500");
  const [genCount, setGenCount] = useState(40);
  const [genDist, setGenDist] = useState("uniform");
  const [genMaxPos, setGenMaxPos] = useState(1000);
  const [genK, setGenK] = useState(5);
  const [genTargetGap, setGenTargetGap] = useState(500);
  const [genSeed, setGenSeed] = useState(42);

  const [uploadK, setUploadK] = useState(3);
  const [uploadName, setUploadName] = useState("");
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const filteredCorridors = search.trim()
    ? corridors.filter((c) => {
        const q = search.trim().toLowerCase();
        return c.name?.toLowerCase().includes(q) || c.infra_type?.toLowerCase().includes(q) || c.corridor_id?.toLowerCase().includes(q);
      })
    : corridors;

  const loadPreview = async (cid) => {
    if (!cid) return;
    setError("");
    try {
      const { data } = await apiFetch(`/api/corridors/${cid}`);
      setPreview(data);
    } catch (err) { setError(err.message); }
  };

  useEffect(() => {
    if (selectedId) loadPreview(selectedId);
    else if (corridors.length) loadPreview(corridors[0].corridor_id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, corridors.length]);

  const startCreate = () => {
    setEditingId(null); setName(""); setPositionsText("0, 10, 25, 40, 65, 90, 120"); setLabelsText("");
    setKUnits(3); setUnit("km"); setInfraType("EV Chargers"); setCategory("Custom"); setShowForm(true);
  };

  const startEdit = async (cid) => {
    setError("");
    try {
      const { data } = await apiFetch(`/api/corridors/${cid}`);
      const pos = data.positions || data.positions_preview || [];
      setEditingId(cid); setName(data.name || "");
      setPositionsText(pos.join(", "));
      setLabelsText((data.labels_preview || []).slice(0, pos.length).join(", "));
      setKUnits(data.k_units || 3); setUnit(data.unit || "km");
      setInfraType(data.infra_type || "EV Chargers"); setCategory(data.category || "Custom");
      setShowForm(true);
    } catch (err) { setError(err.message); }
  };

  const handleSave = async (e) => {
    e.preventDefault(); setError(""); setNotice(""); setBusy(true);
    try {
      const pos = positionsText.split(/[\s,;]+/).map((s) => s.trim()).filter(Boolean).map(Number);
      if (pos.length < 2 || pos.some((n) => !Number.isInteger(n) || n < 0)) {
        throw new Error("Enter at least 2 non-negative whole integer coordinates.");
      }
      const lbls = labelsText.split(",").map((s) => s.trim()).filter(Boolean);
      const body = { name: name.trim(), positions: pos, labels: lbls.length ? lbls : null, k_units: Number(kUnits), unit, infra_type: infraType, category, description: `${infraType} corridor (${pos.length} stops, K=${kUnits}).` };
      const { data } = editingId
        ? await apiFetch(`/api/corridors/${editingId}`, { method: "PUT", body })
        : await apiFetch("/api/corridors", { method: "POST", body });
      await onRefreshCorridors();
      const cid = data.corridor.corridor_id;
      onSelectCorridor(cid);
      await loadPreview(cid);
      setShowForm(false);
      setNotice(editingId ? `Updated "${data.corridor.name}".` : `Created "${data.corridor.name}".`);
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  };

  const handleDelete = async (cr) => {
    setError(""); setNotice("");
    try {
      await apiFetch(`/api/corridors/${cr.corridor_id}`, { method: "DELETE" });
      await onRefreshCorridors();
      if (cr.corridor_id === selectedId) onDeletedActive?.(cr.corridor_id);
      if (preview?.corridor_id === cr.corridor_id) setPreview(null);
      setNotice(`Deleted "${cr.name}".`);
    } catch (err) { setError(err.message); }
  };

  const handleGenerate = async (e) => {
    e.preventDefault(); setError(""); setNotice(""); setBusy(true);
    try {
      const body = {
        name: genName.trim() || "Generated Corridor",
        num_positions: Number(genCount),
        distribution: genDist,
        max_pos: Number(genMaxPos),
        k_units: Number(genK),
        target_gap: genDist === "exact_gap" ? Number(genTargetGap) : null,
        seed: Number(genSeed),
        save: true,
      };
      const { data } = await apiFetch("/api/corridors/generate", { method: "POST", body });
      await onRefreshCorridors();
      const cid = data.corridor.corridor_id;
      onSelectCorridor(cid);
      await loadPreview(cid);
      setNotice(`Generated "${data.corridor.name}" (${data.candidate_count.toLocaleString()} stops, K=${data.k_units}).`);
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  };

  const handleUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(""); setNotice(""); setBusy(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const q = new URLSearchParams({ k_units: String(uploadK) });
      if (uploadName.trim()) q.set("name", uploadName.trim());
      const { data } = await apiFetch(`/api/corridors/upload?${q.toString()}`, { method: "POST", body: fd, isForm: true });
      await onRefreshCorridors();
      const cid = data.corridor.corridor_id;
      onSelectCorridor(cid);
      await loadPreview(cid);
      setUploadName("");
      setNotice(`Uploaded "${data.corridor.name}" (${data.corridor.candidate_count.toLocaleString()} stops).`);
    } catch (err) { setError(err.message); } finally { setBusy(false); e.target.value = ""; }
  };

  const handleSeed = async () => {
    setError(""); setNotice(""); setBusy(true);
    try {
      const { data } = await apiFetch("/api/corridors/seed", { method: "POST" });
      await onRefreshCorridors();
      setNotice(`Seeded ${data.seeded} demo corridors into ${data.storage_mode}.`);
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  };

  const previewPos = preview?.positions || preview?.positions_preview || [];
  const previewLabels = preview?.labels_preview || [];
  const sortedPreview = [...previewPos].map((p, i) => ({ p, l: previewLabels[i] || `Stop #${i + 1}` })).sort((a, b) => a.p - b.p);
  const anomaly = detectGapAnomalies(previewPos);

  return (
    <div className="space-y-4">
      <ErrorBanner message={error} onDismiss={() => setError("")} />
      {notice && <div className="rounded-xl bg-emerald-500/12 border border-emerald-500/35 px-4 py-2 text-xs text-emerald-700 dark:text-emerald-300 font-medium">{notice}</div>}

      {/* Header Actions */}
      <div className="card p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold flex items-center gap-2"><Database size={16} className="text-cyan-500" /> Corridor Dataset Studio</h2>
          <p className="text-xs text-[var(--text-secondary)]">Create, edit, upload CSV/JSON, generate exact-gap stress datasets, and inspect IQR/MAD anomalies.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={startCreate} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl cf-gradient text-white text-xs font-bold"><Plus size={13} /> New Corridor</button>
          <button type="button" disabled={busy} onClick={handleSeed} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl surface-subtle border border-[var(--border-color)] text-xs font-semibold hover:opacity-85"><RefreshCw size={13} /> Seed Demo Corridors</button>
        </div>
      </div>

      {/* Inline Create/Edit Form */}
      {showForm && (
        <form onSubmit={handleSave} className="card p-5 space-y-3 border border-indigo-500/40 text-xs">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold">{editingId ? "Edit Saved Corridor" : "Create New Corridor"}</h3>
            <button type="button" onClick={() => setShowForm(false)} className="text-[var(--text-secondary)] hover:underline">Cancel</button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <label className="space-y-1 md:col-span-2">
              <span className="font-semibold text-[var(--text-secondary)]">Corridor Name</span>
              <input value={name} onChange={(e) => setName(e.target.value)} required className="w-full cf-input px-3 py-2 text-sm" placeholder="e.g. Coastal Wind Relay Line" />
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-[var(--text-secondary)]">Units (K)</span>
              <input type="number" min="2" value={kUnits} onChange={(e) => setKUnits(e.target.value)} className="w-full cf-input px-3 py-2 text-sm font-mono" />
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-[var(--text-secondary)]">Unit</span>
              <select value={unit} onChange={(e) => setUnit(e.target.value)} className="w-full cf-input px-3 py-2 text-sm"><option value="km">km</option><option value="m">m</option><option value="mi">mi</option></select>
            </label>
            <label className="space-y-1 md:col-span-3">
              <span className="font-semibold text-[var(--text-secondary)]">Candidate Coordinates (unsorted ok, non-negative integers)</span>
              <input value={positionsText} onChange={(e) => setPositionsText(e.target.value)} className="w-full cf-input px-3 py-2 text-sm font-mono" />
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-[var(--text-secondary)]">Infrastructure Type</span>
              <input value={infraType} onChange={(e) => setInfraType(e.target.value)} className="w-full cf-input px-3 py-2 text-sm" />
            </label>
            <label className="space-y-1 md:col-span-3">
              <span className="font-semibold text-[var(--text-secondary)]">Optional Labels (comma-separated)</span>
              <input value={labelsText} onChange={(e) => setLabelsText(e.target.value)} className="w-full cf-input px-3 py-2 text-sm" placeholder="Gate, Rest A, Hub B..." />
            </label>
            <div className="flex items-end">
              <button type="submit" disabled={busy} className="w-full cf-gradient text-white rounded-xl py-2 font-bold text-sm">{editingId ? "Update Corridor" : "Save Corridor"}</button>
            </div>
          </div>
        </form>
      )}

      {/* Generator + Upload Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <form onSubmit={handleGenerate} className="card p-5 lg:col-span-8 space-y-3 text-xs">
          <h3 className="text-sm font-bold flex items-center gap-1.5"><Sparkles size={14} className="text-indigo-400" /> Synthetic Corridor Generator</h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <label className="space-y-1 col-span-2 sm:col-span-2">
              <span className="font-semibold text-[var(--text-secondary)]">Dataset Name</span>
              <input value={genName} onChange={(e) => setGenName(e.target.value)} className="w-full cf-input px-3 py-2" />
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-[var(--text-secondary)]">Distribution</span>
              <select value={genDist} onChange={(e) => setGenDist(e.target.value)} className="w-full cf-input px-3 py-2">
                <option value="uniform">Uniform random</option>
                <option value="clustered">Clustered hubs</option>
                <option value="even">Evenly spaced</option>
                <option value="unsorted">Unsorted random</option>
                <option value="exact_gap">Exact target x*</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-[var(--text-secondary)]">Stops (M ≤ 50,000)</span>
              <input type="number" min="2" max="50000" value={genCount} onChange={(e) => setGenCount(e.target.value)} className="w-full cf-input px-3 py-2 font-mono" />
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-[var(--text-secondary)]">Span Max (≤ 1,000,000)</span>
              <input type="number" min="10" max="1000000" value={genMaxPos} onChange={(e) => setGenMaxPos(e.target.value)} className="w-full cf-input px-3 py-2 font-mono" />
            </label>
            {genDist === "exact_gap" ? (
              <label className="space-y-1">
                <span className="font-semibold text-[var(--text-secondary)]">Target Gap x*</span>
                <input type="number" min="1" max={genMaxPos} value={genTargetGap} onChange={(e) => setGenTargetGap(e.target.value)} className="w-full cf-input px-3 py-2 font-mono" />
              </label>
            ) : (
              <label className="space-y-1">
                <span className="font-semibold text-[var(--text-secondary)]">Units (K)</span>
                <input type="number" min="2" value={genK} onChange={(e) => setGenK(e.target.value)} className="w-full cf-input px-3 py-2 font-mono" />
              </label>
            )}
            <label className="space-y-1">
              <span className="font-semibold text-[var(--text-secondary)]">Seed</span>
              <input type="number" value={genSeed} onChange={(e) => setGenSeed(e.target.value)} className="w-full cf-input px-3 py-2 font-mono" />
            </label>
            {genDist === "exact_gap" && (
              <div className="flex items-end gap-1.5">
                {[1, 50, 99].map((p) => (
                  <button key={p} type="button" onClick={() => setGenTargetGap(Math.max(1, Math.round((Number(genMaxPos) * p) / 100)))} className="px-2 py-2 rounded-lg surface-subtle border border-[var(--border-color)] font-mono text-[10px] hover:border-indigo-400">{p}%</button>
                ))}
              </div>
            )}
            <div className="flex items-end">
              <button type="submit" disabled={busy} className="w-full cf-gradient text-white rounded-xl py-2 font-bold">Generate &amp; Save</button>
            </div>
          </div>
        </form>

        <div className="card p-5 lg:col-span-4 space-y-3 text-xs flex flex-col justify-between">
          <div className="space-y-2.5">
            <h3 className="text-sm font-bold flex items-center gap-1.5"><Upload size={14} className="text-cyan-500" /> Upload CSV / JSON</h3>
            <p className="text-[var(--text-secondary)]">Single column of integers, <code>label,position</code> CSV, or JSON array (≤ 4.5 MB).</p>
            <label className="block space-y-1">
              <span className="font-semibold text-[var(--text-secondary)]">Preset Name (optional)</span>
              <input value={uploadName} onChange={(e) => setUploadName(e.target.value)} placeholder="Uses filename if blank" className="w-full cf-input px-3 py-2" />
            </label>
            <label className="flex items-center justify-between gap-2">
              <span className="font-semibold text-[var(--text-secondary)]">Units (K)</span>
              <input type="number" min="2" value={uploadK} onChange={(e) => setUploadK(e.target.value)} className="w-20 cf-input px-2.5 py-1.5 font-mono" />
            </label>
          </div>
          <div className="space-y-2">
            <button type="button" onClick={() => downloadTextFile("sample_corridor.csv", SAMPLE_CORRIDOR_CSV, "text/csv")} className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl surface-subtle border border-[var(--border-color)] py-2 font-semibold hover:opacity-85">
              <Download size={13} /> Download Sample CSV
            </button>
            <label className="w-full cursor-pointer inline-flex items-center justify-center gap-2 rounded-xl border border-dashed border-cyan-500/50 bg-cyan-500/5 py-3 font-semibold text-cyan-700 dark:text-cyan-300 hover:bg-cyan-500/10">
              <Upload size={14} /> Choose CSV or JSON File
              <input type="file" accept=".csv,.json,.txt" onChange={handleUpload} className="hidden" />
            </label>
          </div>
        </div>
      </div>

      {/* Saved Corridors Table */}
      <div className="card p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold">Saved Corridors ({filteredCorridors.length})</h3>
          <div className="relative">
            <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-secondary)]" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search corridors…" className="cf-input pl-8 pr-3 py-1.5 text-xs w-52" />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-[var(--text-secondary)] border-b border-[var(--border-color)]">
                <th className="py-2 pr-3">Name</th>
                <th className="py-2 pr-3">Type</th>
                <th className="py-2 pr-3 text-right">Stops</th>
                <th className="py-2 pr-3 text-right">K</th>
                <th className="py-2 pr-3 text-right">Span</th>
                <th className="py-2 pr-3">Source</th>
                <th className="py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-color)]/50">
              {filteredCorridors.map((cr) => (
                <tr key={cr.corridor_id} className={preview?.corridor_id === cr.corridor_id ? "bg-indigo-500/10" : ""}>
                  <td className="py-2 pr-3 font-semibold">{cr.name}</td>
                  <td className="py-2 pr-3 text-[var(--text-secondary)]">{cr.infra_type}</td>
                  <td className="py-2 pr-3 text-right font-mono">{Number(cr.candidate_count || 0).toLocaleString()}</td>
                  <td className="py-2 pr-3 text-right font-mono">{cr.k_units}</td>
                  <td className="py-2 pr-3 text-right font-mono">{Number(cr.span || 0).toLocaleString()} {cr.unit || "km"}</td>
                  <td className="py-2 pr-3 font-mono text-[11px]">{cr.source}</td>
                  <td className="py-2 text-right whitespace-nowrap space-x-1">
                    <button type="button" onClick={() => loadPreview(cr.corridor_id)} aria-label={`Preview ${cr.name}`} title="Preview" className="px-2 py-1 rounded-lg surface-subtle border border-[var(--border-color)] hover:opacity-80"><Eye size={12} /></button>
                    <button type="button" onClick={() => startEdit(cr.corridor_id)} aria-label={`Edit ${cr.name}`} title="Edit" className="px-2 py-1 rounded-lg surface-subtle border border-[var(--border-color)] hover:opacity-80"><Edit3 size={12} /></button>
                    <button type="button" onClick={() => onUseInOptimizer?.(cr.corridor_id)} className="px-2.5 py-1 rounded-lg bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 font-semibold hover:bg-indigo-500/25">Use</button>
                    <button type="button" onClick={() => handleDelete(cr)} aria-label={`Delete ${cr.name}`} title="Delete" className="px-2 py-1 rounded-lg text-rose-500 hover:bg-rose-500/15"><Trash2 size={12} /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Anomaly Detector + Preview Table */}
      {preview && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="card p-5 lg:col-span-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold flex items-center gap-1.5">
                {anomaly.status === "CLEAN" ? <CheckCircle2 size={15} className="text-emerald-500" /> : <AlertTriangle size={15} className="text-amber-500" />}
                Gap Anomaly Detector (IQR)
              </h3>
              <span className={`text-[10px] font-bold font-mono px-2.5 py-0.5 rounded-full border ${anomaly.status === "CLEAN" ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35" : "bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/40"}`}>
                {anomaly.status === "CLEAN" ? "CLEAN" : `${anomaly.flags.length} FLAG(S)`}
              </span>
            </div>
            {anomaly.stats && (
              <div className="grid grid-cols-3 gap-2 text-xs">
                {[
                  ["Min Coord", anomaly.stats.minPos],
                  ["Max Coord", anomaly.stats.maxPos],
                  ["Duplicates", anomaly.stats.dups],
                  ["Min Gap", anomaly.stats.minGap],
                  ["Median Gap", anomaly.stats.medGap],
                  ["Max Gap", anomaly.stats.maxGap],
                ].map(([k, v]) => (
                  <div key={k} className="rounded-xl surface-subtle p-2.5 border border-[var(--border-color)]/60">
                    <div className="text-[10px] text-[var(--text-secondary)]">{k}</div>
                    <div className="font-mono font-bold text-sm">{Number(v).toLocaleString()}</div>
                  </div>
                ))}
              </div>
            )}
            {anomaly.flags.length > 0 ? (
              <ul className="space-y-1.5 text-xs text-amber-800 dark:text-amber-200">
                {anomaly.flags.map((f, i) => <li key={i} className="rounded-lg bg-amber-500/12 border border-amber-500/30 px-3 py-2">{f}</li>)}
              </ul>
            ) : (
              <p className="text-xs text-[var(--text-secondary)]">No duplicate coordinates or extreme IQR gap outliers detected in previewed points.</p>
            )}
          </div>

          <div className="card p-5 lg:col-span-7 space-y-2">
            <h3 className="text-sm font-bold">Preview: {preview.name} <span className="text-xs font-normal text-[var(--text-secondary)]">(first {Math.min(60, sortedPreview.length)} of {Number(preview.candidate_count || sortedPreview.length).toLocaleString()} sorted)</span></h3>
            <div className="overflow-auto max-h-64">
              <table className="w-full text-xs font-mono">
                <thead className="sticky top-0 bg-[var(--bg-surface)]">
                  <tr className="text-left text-[var(--text-secondary)] border-b border-[var(--border-color)] font-sans">
                    <th className="py-1.5 pr-3">#</th>
                    <th className="py-1.5 pr-3">Label</th>
                    <th className="py-1.5 pr-3 text-right">Position ({preview.unit || "km"})</th>
                    <th className="py-1.5 pr-3 text-right">Step Gap</th>
                    <th className="py-1.5">Flag</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-color)]/40">
                  {sortedPreview.slice(0, 60).map((row, idx) => {
                    const prev = idx > 0 ? sortedPreview[idx - 1].p : null;
                    const gap = prev === null ? null : row.p - prev;
                    const isDup = gap === 0;
                    return (
                      <tr key={idx} className={isDup ? "bg-rose-500/10" : ""}>
                        <td className="py-1 pr-3 text-[var(--text-secondary)]">{idx + 1}</td>
                        <td className="py-1 pr-3 font-sans">{row.l}</td>
                        <td className="py-1 pr-3 text-right">{row.p.toLocaleString()}</td>
                        <td className="py-1 pr-3 text-right">{gap === null ? "–" : `+${gap.toLocaleString()}`}</td>
                        <td className="py-1">{isDup ? <span className="text-rose-500 font-bold">DUP</span> : "–"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
