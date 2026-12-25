/** Deterministic IQR / MAD gap outlier detector for corridor candidate positions. */
export function detectGapAnomalies(positions) {
  if (!Array.isArray(positions) || positions.length < 3) {
    return { status: "CLEAN", flags: [], stats: null };
  }
  const sorted = [...positions].sort((a, b) => a - b);
  const dups = sorted.reduce((acc, v, i) => (i > 0 && v === sorted[i - 1] ? acc + 1 : acc), 0);
  const adjGaps = [];
  for (let i = 1; i < sorted.length; i++) adjGaps.push(sorted[i] - sorted[i - 1]);
  const gSorted = [...adjGaps].sort((a, b) => a - b);
  const q = (p) => {
    const pos = (gSorted.length - 1) * p;
    const base = Math.floor(pos);
    return gSorted[base] + (gSorted[Math.min(gSorted.length - 1, base + 1)] - gSorted[base]) * (pos - base);
  };
  const q1 = q(0.25);
  const med = q(0.5);
  const q3 = q(0.75);
  const iqr = q3 - q1;
  const upper = q3 + 1.5 * iqr;
  const flags = [];
  if (dups > 0) flags.push(`${dups} duplicate coordinate(s) found — forcing LO ≥ 1 may become INFEASIBLE.`);
  const big = adjGaps.filter((g) => iqr > 0 && g > upper);
  if (big.length) flags.push(`${big.length} unusually wide corridor gap(s) above ${upper.toFixed(1)} (e.g. ${big.slice(0, 3).join(", ")}).`);
  return {
    status: flags.length ? "FLAGGED" : "CLEAN",
    flags,
    stats: { minPos: sorted[0], maxPos: sorted.at(-1), minGap: gSorted[0], medGap: Math.round(med * 10) / 10, maxGap: gSorted.at(-1), dups },
  };
}
