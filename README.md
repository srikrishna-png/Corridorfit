# CorridorFit — Corridor Infrastructure Spacing (ThresholdFit Option 3)

[![Python](https://img.shields.io/badge/Backend-FastAPI_%2B_PyMongo-0891b2?style=flat-square)](https://fastapi.tiangolo.com)
[![React](https://img.shields.io/badge/Frontend-React_18_%2B_Vite_6-10b981?style=flat-square)](https://react.dev)

A full-stack, zero-Docker capacity planner powered by **Flipped Binary Search on Answer (`ceil-mid`) + Greedy Max-Min Placement**, completing the **ThresholdFit Trifecta** alongside [ThresholdFit](https://thresholdfit.vercel.app) (Option 1: Manifest Capacity) and [QueueFit](https://queuefit-seven.vercel.app) (Option 2: Worker Pool Sizing).

![CorridorFit Optimizer UI](docs/screenshots/optimizer_ui.png)

![CorridorFit Position Invariance](benchmarks/charts/position_invariance.png)

---

## Problem Statement
Given `M` candidate coordinates along a corridor and `K` infrastructure units (EV chargers, 5G towers, streetlights, flood sensors), find the **maximum possible minimum spacing `x*`** between any two adjacent placed units.

- **Flipped monotonicity (`T, T, …, T, F, F, …, F`):** if `K` units fit at spacing `d`, they also fit at every smaller spacing `d' < d`.
- **Binary Search Max (`ceil-mid`):** `mid = lo + (hi - lo + 1) // 2`; set `lo = mid` on `True`, `hi = mid - 1` on `False` (`O(M log(HI - LO))` time, `O(1)` auxiliary space).
- **Exponential Search Max:** gallops up from `LO` (`+1, +2, +4, …`) to first `False`, then binary-searches inside the tight bracket — faster when `x*` sits near `LO`.
- **Built-in Spec Exercise (Default):** `[0, 2, 5, 9, 14, 20]`, `K = 3` → **`x* = 9`** (placed at **`0, 9, 20`**, gaps `[9, 11]`; naive equal spacing `floor(20 / 2) = 10` fails because no stop exists at km `10`!).

### Manual Midpoint Trace (`[0, 2, 5, 9, 14, 20]`, `K = 3`, `[LO=1, HI=20]`)
| Step | Range `[LO, HI]` | `mid` (`ceil`) | Greedy Placement | Fits `K = 3`? | Update |
|---:|---|---:|---|---:|---|
| 1 | `[1, 20]` | `1` *(pre-check)* | `0, 2, 5` | **TRUE** | keep invariant |
| 2 | `[1, 20]` | `11` | `0, 14` | **FALSE** | `hi = 10` |
| 3 | `[1, 10]` | `6` | `0, 9, 20` | **TRUE** | `lo = 6` |
| 4 | `[6, 10]` | `8` | `0, 9, 20` | **TRUE** | `lo = 8` |
| 5 | `[8, 10]` | `9` | `0, 9, 20` | **TRUE** | `lo = 9` |
| 6 | `[9, 10]` | `10` | `0, 14` | **FALSE** | `hi = 9` → **`x* = 9`** |

*(Exact 6-call trace matches the live app `Optimizer` and `Algorithm Trace` tabs!)*

---

## Architecture

```mermaid
flowchart LR
  UI["React + Vite + Tailwind (9 Tabs)"] -->|"/api/*"| API["FastAPI (GZip + Server-Timing + Strict Validation)"]
  API --> ALGO["Pure Python Solver (stdlib only)"]
  API --> REPO["Repository + LRU Cache"]
  REPO -->|"MONGODB_URI set"| DB["MongoDB Atlas / Local ($jsonSchema + $facet + dbStats)"]
  REPO -->|"no URI / offline"| MEM["In-Memory Fallback"]
  API --> BENCH["benchmarks/results.json + 3 PNGs"]
```

## The 9 Tabs
| Group | Tab | Purpose |
|---|---|---|
| **MAIN** | **1. Optimizer** | Preset strip (`+ Add Preset`, `Clone & Tweak`), manual input, 5 KPIs (incl. **Peak Space (Run)** KB, `min/max` check ms, `Solves/s`), `x*` hero + boundary proof, deployment budget, recent runs, 1D corridor preview |
| **MAIN** | **2. Corridor Map** | Zero-API-call interactive `Gap d` (`min = 0`) + `Units K` sliders, hoverable SVG highway map with exact unit (`km`/`m`/`mi`), CSV export, `x* vs K` sensitivity curve |
| **MAIN** | **3. Algorithm Trace** | Step-by-step `ceil-mid` debugger (`Space`, `←`, `→`, `R`), **Peak Space KB** badge, live `[LO, HI]` range bar, flipped `T → F` monotonicity strip, Binary vs Linear comparison |
| **MAIN** | **4. Benchmarks** | `M = 50,000`, `R = [1, 1,000,000]` exact `1% / 50% / 99%` results (incl. `Aux KB`, `Min–Max ms`, `Speedup (C/T)`), Search-Range Sweep table, Candidate-Count Scaling & `O(1)` Space table + bar chart, PNG toggle, live mini-bench |
| **MAIN** | **5. Edge Case Lab** | `10/10` deterministic edge-case presets + configurable randomized differential fuzz tester checking flipped `T → F` monotonicity (`Cases` & `Seed` controls) |
| **DATA & ANALYSIS** | **6. Dataset Studio** | Create/edit/delete corridors, CSV/JSON upload (≤ `4.5 MB`, strict validation), synthetic & exact-gap generator, IQR/MAD anomaly detector, 60-row preview table |
| **DATA & ANALYSIS** | **7. Run Comparison** | Latest Binary vs Linear check bar + side-by-side comparison (`POST /api/runs/compare`) of 2–4 saved runs with `p95`, `s/s`, `KB`, and winner badge |
| **DATA & ANALYSIS** | **8. History & Analytics** | Date/status filters, MongoDB `$facet` analytics (`6` KPIs incl. `AVG CUT %`, `AVG p95 CHECK`, `AVG PEAK SPACE`), **Breakdown by Algorithm** table, Outcome Donut, Size Buckets Bar, Replay, formula-safe CSV/JSON exports, print PDF report |
| **LEARN** | **9. Docs & API** | Greedy Exchange proof, `ceil-mid` explanation, Spec Exercise trap, Trifecta comparison, 3 interview Q&As, live API Playground + `/docs` |

Top bar adds the **ThresholdFit Trifecta switcher** (`ThresholdFit` Live, `QueueFit` Live, `CorridorFit` Active), **MongoDB Atlas M0 `512 MB` storage quota bar**, and **Light/Dark theme toggle**.

---

## Verified Benchmarks (`M = 50,000`, `R = [1, 1,000,000]`, Python `3.14.0`)
1 warmup + **5 timed runs averaged**, `linear_cap = 5,000`, separate untimed `tracemalloc` pass (`record_trace=False`) for `O(1)` auxiliary space.

| Case (`M = 50,000`) | True `x*` | `K` | Bin Calls | Exp Calls | Bin Avg (`ms`) | Min–Max (`ms`) | `p95` (`ms`) | Solves/s | Aux KB | Linear Calls* | Linear Proj (`ms`)* | Check / Time Speedup* |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **1%** | `10,000` | `101` | **21** | `29` | `60.927` | `0.0067–7.9916` | `6.7577` | `16.41` | **`2.33`** | `10,001`* | `20,749.07`* | **476.2× / 340.56×** (`99.79%`) |
| **50%** | `500,000` | `3` | **21** | `39` | `41.187` | `0.0012–2.4649` | `2.2689` | `24.28` | **`2.25`** | `500,001`* | `110,550.22`* | **23,809.6× / 2,684.1×** (`99.9958%`) |
| **99%** | `990,000` | `2` | **21** | `41` | `43.386` | `0.0016–2.7799` | `2.4736` | `23.05` | **`2.25`** | `990,001`* | `134,343.14`* | **47,142.9× / 3,096.46×** (`99.9979%`) |

### Empirical `O(M)` Time & Flat `O(1)` Auxiliary Space (`R = [1, 1,000,000]`)
| Positions (`M`) | Binary Calls | Avg Solve (`ms`) | `p95` Check (`ms`) | Solves/s | Aux Space (`KB`) |
|---:|---:|---:|---:|---:|---:|
| `1,000` | `21` | `0.865` | `0.0491` | `1,155.48` | **`2.25`** |
| `10,000` | `21` | `10.759` | `0.8066` | `92.95` | **`2.25`** |
| `50,000` | `21` | `62.971` | `4.3716` | `15.88` | **`2.25`** |

> **Resume Bullet:** Built **CorridorFit**, a full-stack infrastructure-spacing optimizer (React, FastAPI, MongoDB Atlas) using **flipped binary search on answer (`ceil-mid`)** over an `O(M)` greedy placement check, cutting feasibility evaluations from **990,001 to 21** (**99.998% reduction**, **47,142.9×**) and solve time from **134,343 ms (lower bound) to 43.39 ms** (**3,096×**) with flat **2.25 KB** `O(1)` auxiliary space across **1,000–50,000** stops on `[1, 1,000,000]`.

> \* Linear scan was capped at `5,000` measured probes; extrapolated runtimes are conservative lower bounds.

## Design Trade-Offs
- **Flipped `ceil-mid` vs. Standard `floor-mid`:** Maximizing minimum distance requires `mid = lo + (hi - lo + 1) // 2` with `lo = mid` on `True` to avoid an infinite loop when `hi == lo + 1`.
- **Binary Search vs. Exponential Search:** Binary guarantees a flat `21` probes across `1%–99%`; Exponential adds galloping overhead near `99%` (`41` probes) but wins when `x*` sits right near `LO`.
- **Pre-sorted vs. Unsorted Inputs:** `can_place_units` assumes ascending coordinates (`O(M)` check). `solve_corridor` auto-sorts unsorted inputs (keeping stop labels aligned) and marks `was_sorted_automatically = true` in the certificate.
- **Exact `O(1)` Space (`2.25 KB`) vs. Atlas Persistence:** The greedy check stores only `count` and `last`, so peak memory stays literally flat at `2.25 KB` from `M = 1,000` to `50,000`. MongoDB Atlas M0 stores saved corridors and run traces (`$jsonSchema` + `$facet`), with automatic in-memory fallback offline.

Full report: [docs/BENCHMARK_REPORT.md](docs/BENCHMARK_REPORT.md) · Charts: `benchmarks/charts/`.

---

## Testing & Robustness
Run all **8 automated tests** (`7` standalone unit/API/hardening tests pass offline; `1` MongoDB `$jsonSchema` integration test runs when `MONGODB_URI` is set):
```powershell
.\.venv\Scripts\python.exe -m pytest -v
```
Verified hardening: raw `NaN`/`Infinity` JSON → `422`, `StrictInt` rejects bools/floats, negative `what-if`/`sensitivity` → `422`, mini-benchmark guards `num_positions > span + 1`, malformed JSON/CSV uploads → `422`, CSV formula-injection escaping (`_csv_safe`), `10/10` edge cases, and `1,000/1,000` differential fuzz cases (`0` non-monotonic).

## Interview Q&As
1. **How do you verify monotonicity for greedy placement?** By exchange argument: placing each unit as far left as allowed (`pos >= last + d`) leaves the largest possible remaining suffix for subsequent units, so feasibility transitions strictly once from `TRUE` to `FALSE`.
2. **Why does the loop update flip compared to Manifest/Worker Pool?** For max-feasible (`T…T, F…F`), we retain `lo = mid` on `True` and discard `hi = mid - 1` on `False`, requiring `ceil-mid` so the interval strictly shrinks when `hi == lo + 1`.
3. **Which edge cases return `INFEASIBLE` vs `INVALID_INPUT`?** `K > M`, duplicate/clustered points under `LO ≥ 1`, or custom `LO` above optimum return `INFEASIBLE` (`exact_match = true`). `K < 2` or negative coordinates return `INVALID_INPUT`.

---

## Local Development (Zero Docker)
```powershell
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt -r requirements-dev.txt -r benchmarks\requirements-bench.txt

# Start backend (:8000)
.\.venv\Scripts\python.exe -m uvicorn backend.main:app --reload --port 8000

# Start frontend (:5173)
cd frontend
npm install
npm run dev

# Benchmarks
.\.venv\Scripts\python.exe benchmarks\run_benchmarks.py
```

## Deploy to Vercel + MongoDB Atlas Free M0
1. Push this repo to GitHub and import it in Vercel (**Framework Preset: `Other`**, Root Directory blank — `vercel.json` builds `frontend/dist` and routes `/api/*` + `/docs` to `api/index.py`, bundling `benchmarks/**`).
2. Add **MongoDB Atlas (Free Plan)** from Vercel Marketplace Storage (`MONGODB_URI` is injected automatically), optionally set `MONGODB_DB=corridorfit`, and **Redeploy** once.
