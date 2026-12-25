# CorridorFit — Corridor Infrastructure Spacing (ThresholdFit Option 3)

A full-stack, zero-Docker capacity planner powered by **Flipped Binary Search on Answer (`ceil-mid`) + Greedy Max-Min Placement**, completing the **ThresholdFit Trifecta** (Options 1, 2, and 3) with the exact **9-tab UI**, MongoDB Atlas Free M0 support, and crisp Light/Dark modes.

## Problem Statement
Given `M` candidate coordinates along a corridor and `K` infrastructure units (EV chargers, 5G towers, streetlights, flood sensors), find the **maximum possible minimum spacing `x*`** between any two adjacent placed units.

- **Flipped monotonicity (`T, T, …, T, F, F, …, F`):** if `K` units fit at spacing `d`, they also fit at every smaller spacing `d' < d`.
- **Binary Search Max (`ceil-mid`):** `mid = lo + (hi - lo + 1) // 2`; set `lo = mid` on `True`, `hi = mid - 1` on `False` (`O(M log(HI - LO))`).
- **Exponential Search Max:** gallops up from `LO` (`+1, +2, +4, …`) to first `False`, then binary-searches inside the bracket — faster than binary search when `x*` sits near `LO`.
- **Built-in Spec Exercise (Default):** `[0, 2, 5, 9, 14, 20]`, `K = 3` → **`x* = 9`** (placed at **`0, 9, 20`**, gaps `[9, 11]`; naive equal spacing `floor(20 / 2) = 10` fails because no stop exists at km `10`!).

## Architecture

```mermaid
flowchart LR
  UI["React + Vite + Tailwind (9 Tabs)"] -->|"/api/*"| API["FastAPI (GZip + Server-Timing)"]
  API --> ALGO["Pure Python Solver (stdlib only)"]
  API --> REPO["Repository + LRU Cache"]
  REPO -->|"MONGODB_URI set"| DB["MongoDB Atlas / Local ($jsonSchema + $facet)"]
  REPO -->|"no URI / offline"| MEM["In-Memory Fallback"]
  API --> BENCH["benchmarks/results.json + 3 PNGs"]
```

## The 9 Tabs
| Group | Tab | Purpose |
|---|---|---|
| **MAIN** | **Optimizer** | Preset strip (`+ Add Preset`, `Clone & Tweak`), manual input, `x*` hero + boundary proof, deployment budget, recent runs, 1D corridor preview |
| **MAIN** | **Corridor Map** | Zero-API-call interactive `Gap d` + `Units K` sliders, hoverable SVG highway map, CSV export, `x* vs K` sensitivity curve |
| **MAIN** | **Algorithm Trace** | Step-by-step `ceil-mid` debugger (`Space`, `←`, `→`, `R`), live `[LO, HI]` range bar, flipped `T → F` monotonicity strip, Binary vs Linear comparison |
| **MAIN** | **Benchmarks** | `M = 50,000`, `R = [1, 1,000,000]` exact `1% / 50% / 99%` results, Chart.js + Matplotlib PNG toggle, Complexity Playground, safe live mini-benchmark |
| **MAIN** | **Edge Case Lab** | 10 deterministic edge-case presets + configurable randomized differential fuzz tester checking flipped `T → F` monotonicity |
| **DATA & ANALYSIS** | **Dataset Studio** | Create/edit/delete corridors, CSV/JSON upload (≤ 4.5 MB), synthetic & exact-gap generator, IQR/MAD anomaly detector, 60-row preview table |
| **DATA & ANALYSIS** | **Run Comparison** | Latest Binary vs Linear check bar + side-by-side comparison of 2–4 saved runs with winner badge |
| **DATA & ANALYSIS** | **History & Analytics** | Date/status filters, MongoDB `$facet` analytics (4 KPIs, Outcome Donut, Size Buckets Bar), Replay, JSON/CSV exports, print PDF report |
| **LEARN** | **Docs & API** | Greedy Exchange proof, `ceil-mid` explanation, Spec Exercise trap, Trifecta comparison, 3 interview Q&As, live API Playground + `/docs` |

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
```

### Tests & Reproducible Benchmarks
```powershell
.\.venv\Scripts\python.exe -m pytest -v
.\.venv\Scripts\python.exe benchmarks\run_benchmarks.py
```

## Deploy to Vercel + MongoDB Atlas Free M0
1. Import this repo in Vercel (**Framework Preset: `Other`**, Root Directory blank — `vercel.json` builds `frontend/dist` and routes `/api/*` + `/docs` to `api/index.py`, bundling `benchmarks/**`).
2. Add **MongoDB Atlas (Free Plan)** from Vercel Marketplace Storage (`MONGODB_URI` is injected automatically), optionally set `MONGODB_DB=corridorfit`, and **Redeploy** once.
