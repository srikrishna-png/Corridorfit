import React from "react";
import { MapPin } from "lucide-react";

/** Interactive 1D Corridor Highway Map with placed unit pins, unused candidates, and gap arcs. */
export function CorridorMap({ positions = [], labels = [], placedPositions = [], feasible = true, unit = "km" }) {
  if (!positions.length) {
    return (
      <div className="surface-subtle rounded-xl p-6 text-center text-xs text-[var(--text-secondary)]">
        No candidate coordinates to draw (renders for corridors ≤ 300 positions).
      </div>
    );
  }

  const sorted = [...positions].sort((a, b) => a - b);
  const minP = sorted[0];
  const maxP = sorted[sorted.length - 1];
  const span = Math.max(1, maxP - minP);
  const placedSet = new Set(placedPositions);
  const pct = (val) => ((val - minP) / span) * 100;

  return (
    <div className="overflow-x-auto pb-2">
      <div className="min-w-[460px] pt-8 pb-7 px-5">
        <div className="relative h-14">
          {/* Gap arcs between consecutive placed units */}
          {placedPositions.slice(1).map((pos, idx) => {
            const prev = placedPositions[idx];
            const gap = pos - prev;
            const left = pct(prev);
            const width = Math.max(2, pct(pos) - left);
            return (
              <div
                key={`${prev}-${pos}-${idx}`}
                style={{ left: `${left}%`, width: `${width}%` }}
                className={`absolute -top-6 h-5 border-t-2 border-x rounded-t-lg flex items-start justify-center ${
                  feasible ? "border-emerald-500/70" : "border-rose-500/70"
                }`}
              >
                <span className={`-mt-2.5 px-1.5 rounded bg-[var(--bg-surface)] text-[10px] font-mono font-bold whitespace-nowrap ${
                  feasible ? "text-emerald-700 dark:text-emerald-300" : "text-rose-600 dark:text-rose-400"
                }`}>
                  {gap} {unit}
                </span>
              </div>
            );
          })}

          {/* Corridor road line */}
          <div className="absolute left-0 right-0 top-6 h-2 rounded-full bg-slate-500/20 border border-[var(--border-color)]" />
          <div
            className={`absolute top-6 h-2 rounded-full transition-all duration-300 ${feasible ? "bg-gradient-to-r from-cyan-500/50 to-emerald-500/50" : "bg-rose-500/40"}`}
            style={{
              left: `${pct(placedPositions[0] ?? minP)}%`,
              width: `${placedPositions.length >= 2 ? pct(placedPositions[placedPositions.length - 1]) - pct(placedPositions[0]) : 0}%`,
            }}
          />

          {/* Unused candidate dots */}
          {sorted.map((p, i) => {
            const isPlaced = placedSet.has(p);
            if (isPlaced) return null;
            return (
              <div
                key={`cand-${i}-${p}`}
                title={`Unused candidate: ${labels[i] || `${unit} ${p}`} (${p} ${unit})`}
                style={{ left: `${pct(p)}%` }}
                className="absolute top-[22px] -ml-1.5 w-3 h-3 rounded-full bg-slate-400/60 dark:bg-slate-600 border border-[var(--bg-surface)]"
              />
            );
          })}

          {/* Placed infrastructure pins */}
          {placedPositions.map((p, i) => (
            <div
              key={`pin-${i}-${p}`}
              title={`Placed Unit #${i + 1} at ${p} ${unit}`}
              style={{ left: `${pct(p)}%` }}
              className="absolute top-0 -ml-3 flex flex-col items-center z-10 transition-all duration-200"
            >
              <div
                className={`w-6 h-6 rounded-full flex items-center justify-center text-white shadow-lg ${
                  feasible
                    ? "bg-emerald-600 dark:bg-emerald-500 shadow-emerald-500/40"
                    : "bg-rose-600 shadow-rose-500/40"
                }`}
              >
                <MapPin size={13} strokeWidth={2.5} />
              </div>
              <span className="mt-2.5 px-1.5 py-0.5 rounded surface-subtle border border-[var(--border-color)] text-[10px] font-mono font-bold text-[var(--text-primary)] whitespace-nowrap">
                {p}
              </span>
            </div>
          ))}
        </div>

        <div className="flex justify-between text-[10px] font-mono text-[var(--text-secondary)] mt-1">
          <span>Start: {minP} {unit}</span>
          <span className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-emerald-500" /> Placed ({placedPositions.length})</span>
            <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-slate-400" /> Unused ({Math.max(0, sorted.length - placedPositions.length)})</span>
          </span>
          <span>End: {maxP} {unit}</span>
        </div>
      </div>
    </div>
  );
}
