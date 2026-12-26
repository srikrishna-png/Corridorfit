import React, { useState } from "react";
import { BookOpen, Code2, ExternalLink, Play, Terminal } from "lucide-react";
import { apiFetch } from "../api/client.js";

const PLAYGROUND_ENDPOINTS = [
  { id: "health", label: "GET /api/health", method: "GET", path: "/api/health", body: "" },
  { id: "corridors", label: "GET /api/corridors", method: "GET", path: "/api/corridors", body: "" },
  {
    id: "optimize",
    label: "POST /api/optimize",
    method: "POST",
    path: "/api/optimize",
    body: JSON.stringify({ positions: [0, 2, 5, 9, 14, 20], k_units: 3, algorithm: "binary_max", compare_linear: true, persist_run: false }, null, 2),
  },
  {
    id: "what-if",
    label: "POST /api/what-if",
    method: "POST",
    path: "/api/what-if",
    body: JSON.stringify({ positions: [0, 2, 5, 9, 14, 20], k_units: 3, spacing: 9 }, null, 2),
  },
  {
    id: "sensitivity",
    label: "POST /api/sensitivity",
    method: "POST",
    path: "/api/sensitivity",
    body: JSON.stringify({ positions: [0, 2, 5, 9, 14, 20], max_k: 6 }, null, 2),
  },
  {
    id: "edge-cases",
    label: "POST /api/edge-cases/run",
    method: "POST",
    path: "/api/edge-cases/run",
    body: "",
  },
];

export default function DocsTab() {
  const [selected, setSelected] = useState("optimize");
  const [bodyText, setBodyText] = useState(PLAYGROUND_ENDPOINTS[2].body);
  const [resp, setResp] = useState(null);
  const [status, setStatus] = useState("");
  const [latency, setLatency] = useState("");
  const [loading, setLoading] = useState(false);

  const ep = PLAYGROUND_ENDPOINTS.find((e) => e.id === selected) || PLAYGROUND_ENDPOINTS[0];

  const pickEndpoint = (id) => {
    const next = PLAYGROUND_ENDPOINTS.find((e) => e.id === id);
    setSelected(id);
    setBodyText(next?.body || "");
    setResp(null); setStatus(""); setLatency("");
  };

  const sendRequest = async () => {
    setLoading(true); setResp(null); setStatus(""); setLatency("");
    try {
      let parsedBody;
      if (ep.method === "POST" && bodyText.trim()) {
        try { parsedBody = JSON.parse(bodyText); }
        catch (parseErr) { setStatus("JSON ERROR"); setResp(`Invalid JSON body: ${parseErr.message}`); setLoading(false); return; }
      }
      const { data, clientMs, serverTiming } = await apiFetch(ep.path, { method: ep.method, body: parsedBody });
      setStatus("200 OK");
      setLatency(`${clientMs} ms${serverTiming ? ` · ${serverTiming}` : ""}`);
      setResp(JSON.stringify(data, null, 2));
    } catch (err) {
      setStatus("ERROR");
      setResp(err.message);
    } finally { setLoading(false); }
  };

  return (
    <div className="space-y-4">
      {/* 4 Core Concept Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="card p-5 space-y-2">
          <h3 className="text-sm font-bold flex items-center gap-2"><BookOpen size={15} className="text-emerald-500" /> 1. Greedy Exchange Proof</h3>
          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
            For a candidate gap <code>d</code>, sort positions and place the first unit at <code>pos[0]</code>. Each next unit goes at the earliest coordinate <code>≥ last + d</code>.
            If any valid placement of <code>K</code> units exists, replacing its first unit with <code>pos[0]</code> and shifting each subsequent unit left never shrinks any remaining gap — so greedy is provably exact in <code>O(M)</code>!
          </p>
        </div>

        <div className="card p-5 space-y-2">
          <h3 className="text-sm font-bold flex items-center gap-2"><Code2 size={15} className="text-cyan-500" /> 2. Why ceil-mid Avoids Infinite Loops</h3>
          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
            Flipped monotonicity runs <code>TRUE, TRUE, ..., TRUE, FALSE, FALSE</code>. Because we keep <code>lo = mid</code> when feasible, using floor-mid when <code>hi = lo + 1</code> gives <code>mid = lo</code> and loops forever.
            Using <code>mid = lo + (hi - lo + 1) // 2</code> guarantees progress on every iteration until <code>lo == hi == x*</code>.
          </p>
        </div>

        <div className="card p-5 space-y-2">
          <h3 className="text-sm font-bold">3. Spec Exercise Trap: [0, 2, 5, 9, 14, 20], K = 3</h3>
          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
            Naive equal division predicts <code>floor(20 / (3 - 1)) = 10</code>. Checking <code>feasible(10)</code> greedily places <code>0</code>, then <code>14</code>, then runs out of corridor (only <code>2 &lt; 3</code> units)!
            True optimum is <strong><code>x* = 9</code></strong> placed at <code>[0, 9, 20]</code> with actual gaps <code>[9, 11]</code>.
          </p>
        </div>

        <div className="card p-5 space-y-2">
          <h3 className="text-sm font-bold">4. Min-Feasible vs Max-Feasible (The Trifecta)</h3>
          <table className="w-full text-[11px] font-mono">
            <thead>
              <tr className="text-left text-[var(--text-secondary)] border-b border-[var(--border-color)] font-sans">
                <th className="py-1">App</th><th className="py-1">Strip</th><th className="py-1">Mid</th><th className="py-1">True</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-color)]/40">
              <tr><td className="py-1 font-sans font-semibold"><a href="https://thresholdfit.vercel.app" target="_blank" rel="noreferrer" className="underline text-indigo-500">ThresholdFit</a></td><td>F…F,T…T</td><td>floor</td><td>hi = mid</td></tr>
              <tr><td className="py-1 font-sans font-semibold"><a href="https://queuefit-seven.vercel.app" target="_blank" rel="noreferrer" className="underline text-cyan-500">QueueFit</a></td><td>F…F,T…T</td><td>floor</td><td>hi = mid</td></tr>
              <tr className="text-emerald-600 dark:text-emerald-400 font-bold"><td className="py-1 font-sans">CorridorFit</td><td>T…T,F…F</td><td>ceil</td><td>lo = mid</td></tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* 3 Interview Q&As */}
      <div className="card p-5 space-y-3">
        <h3 className="text-sm font-bold">Technical Interview Q&amp;A</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          {[
            ["Why Binary Search on Answer over DP?", "Maximizing minimum spacing has a monotonic O(M) greedy feasibility oracle. Binary search solves [1, 10⁶] in ≤ 21 calls — O(M log R) time and O(1) extra space."],
            ["What if candidate stops arrive unsorted?", "The greedy check assumes monotonic order. CorridorFit auto-sorts inputs (preserving stop labels) and flags was_sorted_automatically in the certificate."],
            ["What if duplicate coordinates exist with LO ≥ 1?", "Two units at the same coordinate have gap 0 < 1, so only one unit can sit there. If unique coordinates < K, feasible(1) is FALSE → INFEASIBLE."],
          ].map(([q, a]) => (
            <div key={q} className="rounded-xl surface-subtle p-3.5 border border-[var(--border-color)]/60 space-y-1.5">
              <div className="font-bold text-[var(--text-primary)]">{q}</div>
              <p className="text-[var(--text-secondary)] leading-relaxed">{a}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Live API Playground */}
      <div className="card p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold flex items-center gap-2"><Terminal size={15} className="text-indigo-400" /> Interactive API Playground</h3>
            <p className="text-xs text-[var(--text-secondary)]">Execute live requests against the FastAPI solver right inside the app.</p>
          </div>
          <a href="/docs" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl surface-subtle border border-[var(--border-color)] text-xs font-semibold text-cyan-600 dark:text-cyan-400 hover:opacity-85">
            Swagger /docs <ExternalLink size={12} />
          </a>
        </div>

        <div className="flex flex-wrap gap-2">
          {PLAYGROUND_ENDPOINTS.map((item) => (
            <button key={item.id} type="button" onClick={() => pickEndpoint(item.id)} className={`px-3 py-1.5 rounded-xl text-[11px] font-mono font-semibold border transition ${selected === item.id ? "cf-gradient text-white border-transparent" : "surface-subtle border-[var(--border-color)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"}`}>
              {item.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[var(--text-secondary)]">Request Body ({ep.method} {ep.path})</span>
              <button type="button" disabled={loading} onClick={sendRequest} className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl cf-gradient text-white text-xs font-bold disabled:opacity-60">
                <Play size={12} fill="currentColor" /> {loading ? "Sending…" : "Send Request"}
              </button>
            </div>
            <textarea value={ep.method === "GET" ? "// GET request has no body" : bodyText} onChange={(e) => setBodyText(e.target.value)} readOnly={ep.method === "GET"} rows={9} className="w-full cf-input p-3 text-xs font-mono resize-y" />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[var(--text-secondary)]">Response</span>
              <div className="flex items-center gap-2 font-mono text-[11px]">
                {status && <span className={`px-2 py-0.5 rounded-full font-bold ${status === "200 OK" ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" : "bg-rose-500/15 text-rose-600 dark:text-rose-300"}`}>{status}</span>}
                {latency && <span className="text-[var(--text-secondary)]">{latency}</span>}
              </div>
            </div>
            <pre className="w-full h-[196px] overflow-auto cf-input p-3 text-[11px] font-mono leading-relaxed">{resp ?? "// Click Send Request to inspect live JSON response"}</pre>
          </div>
        </div>
      </div>
    </div>
  );
}
