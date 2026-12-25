# CorridorFit — Architecture & Proof Guide

## 1. Module Boundaries
- **`backend/algo/` (stdlib only, zero web/DB imports):**
  - `solver.py`: `binary_search_max` (`ceil-mid`), `exponential_search_max` (gallop up from `LO`), `linear_scan_max` (capped upward scan), `compute_p95_ms`.
  - `corridor.py`: `validate_corridor_inputs`, `can_place_units`, `simulate_corridor`, `solve_corridor` (auto-sort preserving labels, duplicate counting, naive equal-spacing trap check, boundary certificate, monotonicity strip).
  - `generator.py`: `DEMO_CORRIDORS` (5 realistic presets incl. Spec Exercise `[0, 2, 5, 9, 14, 20], K = 3` and unsorted `river_flood_sensors`), `generate_corridor`, `generate_target_gap_corridor` (exact `x*` construction for any `1 ≤ d ≤ span`).
  - `edge_cases.py`: 10 edge-case presets + differential fuzz test comparing `binary_search_max`, `exponential_search_max`, and `linear_scan_max` while asserting flipped monotonicity (`T…T, F…F`).
- **`backend/db/`:** `config.py`, `connection.py` (singleton pool, `$jsonSchema` validator on `positions`, unique `{corridor_id, seq}` index), `repositories.py` (auto-seed on empty DB, LRU cache, single `$facet` aggregation for analytics, automatic in-memory fallback with `storage_warning` surfacing).
- **`backend/api/routes.py` + `backend/main.py` + `api/index.py`:** FastAPI REST layer with `GZipMiddleware(500)`, `Server-Timing` headers, and Vercel serverless root-path shim.
- **`frontend/`:** React 18 + Vite 6 + Tailwind v4 + Chart.js 4 + Lucide icons, matching the exact 9-tab `ThresholdFit` / `QueueFit` collapsible-sidebar shell.

## 2. Greedy Exchange Proof (`can_place_units`)
Sort candidate stops `p_0 ≤ p_1 ≤ … ≤ p_{M-1}`. Suppose some valid placement of `K` units at spacing `d` chooses `q_0 < q_1 < … < q_{K-1}`.
- Replacing `q_0` with `p_0 ≤ q_0` preserves `q_1 - p_0 ≥ q_1 - q_0 ≥ d`.
- By induction, if the first `i` greedy picks satisfy `g_j ≤ q_j`, then `q_i` is still reachable (`q_i ≥ g_{i-1} + d`), so the earliest valid stop `g_i` satisfies `g_i ≤ q_i`.
- Therefore, greedy placement fits at least `K` units at spacing `d` **if and only if** some valid placement exists, running in `O(M)` time and `O(1)` extra space.

## 3. Why `ceil-mid` Is Required for Max Search
In maximization search (`T, T, …, T, F, F, …, F`), the update on `True` is `lo = mid`.
When `hi == lo + 1`:
- Floor-mid (`lo + (hi - lo) // 2`) picks `mid = lo`. If `feasible(lo)` is `True`, setting `lo = mid` leaves `[lo, hi]` unchanged forever (infinite loop!).
- **Ceil-mid (`lo + (hi - lo + 1) // 2`)** picks `mid = hi`. Either `lo` advances to `hi` (`True`) or `hi` shrinks to `lo` (`False`) — strictly reducing `hi - lo` on every step until `lo == hi == x*`.

## 4. Exact Target-Gap Construction (`generate_target_gap_corridor`)
For `M` unique positions in `[0, span]` with exact optimum `d`:
- If `d > span // 2` (e.g., `99%` = `990,000`): set `K = 2`, anchors `{0, d}`, and fill `M - 2` stops inside `[1, M - 2]`. Max achievable gap is literally `d`.
- Otherwise (e.g., `1%` = `10,000` or `50%` = `500,000`): place anchors `{0, d, 2d, …, (K - 1)d ≤ span}` (`K = floor(span / d) + 1`), and fill the remaining `M - K` stops inside `[1, (K - 1)d - 1]` skipping anchors.
  - Because `anchors ⊆ pos`, `can_place_units(pos, K, d) == True`.
  - Because max span stays `(K - 1)d < (K - 1)(d + 1)`, **no subset of any size inside `[0, (K - 1)d]` can ever fit `K` units at spacing `d + 1`**.

## 5. Trifecta Comparison
| Project | Option | Objective | Strip | Mid Formula | On `True` | Oracle |
|---|---|---|---|---|---|---|
| **ThresholdFit** | Option 1 | Min truck capacity | `F…F, T…T` | `floor-mid` | `hi = mid` | `O(M)` greedy pack |
| **QueueFit** | Option 2 | Min worker count | `F…F, T…T` | `floor-mid` | `hi = mid` | `O(M log C)` min-heap |
| **CorridorFit** | Option 3 | **Max min spacing** | **`T…T, F…F`** | **`ceil-mid`** | **`lo = mid`** | `O(M)` greedy place |
