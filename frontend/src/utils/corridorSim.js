/** Pure JS mirror of greedy corridor placement for 0-API-call What-If dragging. */
export function simulateCorridorJS(positions, kUnits, minDist, labels = []) {
  const m = positions.length;
  if (m === 0 || kUnits <= 0) {
    return { feasible: false, placedPositions: [], placedLabels: [], gaps: [], minGap: null, maxGap: null, avgGap: null, coveragePct: 0, unused: m };
  }
  const pairs = positions.map((p, i) => ({ p, l: labels[i] || `Stop #${i + 1}` })).sort((a, b) => a.p - b.p);
  const placedPositions = [pairs[0].p];
  const placedLabels = [pairs[0].l];
  let last = pairs[0].p;

  for (let i = 1; i < pairs.length && placedPositions.length < kUnits; i++) {
    if (pairs[i].p - last >= minDist) {
      placedPositions.push(pairs[i].p);
      placedLabels.push(pairs[i].l);
      last = pairs[i].p;
    }
  }

  const gaps = [];
  for (let i = 1; i < placedPositions.length; i++) gaps.push(placedPositions[i] - placedPositions[i - 1]);
  const span = pairs[pairs.length - 1].p - pairs[0].p;
  const covered = placedPositions.length >= 2 ? placedPositions[placedPositions.length - 1] - placedPositions[0] : 0;

  return {
    feasible: placedPositions.length >= kUnits,
    placedPositions,
    placedLabels,
    gaps,
    minGap: gaps.length ? Math.min(...gaps) : null,
    maxGap: gaps.length ? Math.max(...gaps) : null,
    avgGap: gaps.length ? Math.round((gaps.reduce((a, b) => a + b, 0) / gaps.length) * 100) / 100 : null,
    coveragePct: span > 0 ? Math.round((covered / span) * 1000) / 10 : 0,
    unused: m - placedPositions.length,
  };
}
