"""Executable edge-case presets (incl. Spec EV Exercise) & randomized differential fuzzing."""

from __future__ import annotations

import random
import time
from typing import Any

from .corridor import can_place_units, solve_corridor
from .solver import binary_search_max, exponential_search_max, linear_scan_max

EDGE_CASE_PRESETS: list[dict[str, Any]] = [
    {
        "id": "spec_ev_exercise",
        "title": "Spec Exercise — [0,2,5,9,14,20], K=3",
        "description": "Naive equal spacing 20/2=10 fails because no candidate stop sits at km 10; exact answer is x*=9.",
        "positions": [0, 2, 5, 9, 14, 20],
        "k_units": 3,
        "lo": 1,
        "hi": 20,
        "expected_status": "OPTIMAL",
        "expected_optimal": 9,
    },
    {
        "id": "unsorted_input",
        "title": "Unsorted Candidate Positions",
        "description": "Input [20, 0, 14, 5, 9, 2] must auto-sort before greedy placement and still return x*=9.",
        "positions": [20, 0, 14, 5, 9, 2],
        "k_units": 3,
        "lo": 1,
        "hi": 20,
        "expected_status": "OPTIMAL",
        "expected_optimal": 9,
    },
    {
        "id": "k_equals_2_endpoints",
        "title": "K = 2 (Endpoint Placement)",
        "description": "Only 2 units needed — always placed at the extreme ends: gap = max - min.",
        "positions": [10, 25, 40, 100],
        "k_units": 2,
        "lo": 1,
        "hi": 100,
        "expected_status": "OPTIMAL",
        "expected_optimal": 90,
    },
    {
        "id": "k_equals_m",
        "title": "K = M (Every Spot Used)",
        "description": "Must occupy every position; answer is the smallest adjacent gap (4 - 1 = 3).",
        "positions": [1, 4, 10, 20],
        "k_units": 4,
        "lo": 1,
        "hi": 20,
        "expected_status": "OPTIMAL",
        "expected_optimal": 3,
    },
    {
        "id": "k_exceeds_m",
        "title": "K > Candidate Positions (INFEASIBLE)",
        "description": "Cannot place 5 units into only 3 candidate spots.",
        "positions": [0, 10, 20],
        "k_units": 5,
        "lo": 1,
        "hi": 20,
        "expected_status": "INFEASIBLE",
        "expected_optimal": None,
    },
    {
        "id": "duplicate_spots_infeasible",
        "title": "Duplicate Spots With LO = 1",
        "description": "Positions [5, 5, 5], K=2 at LO=1 cannot achieve positive gap >= 1.",
        "positions": [5, 5, 5],
        "k_units": 2,
        "lo": 1,
        "hi": 10,
        "expected_status": "INFEASIBLE",
        "expected_optimal": None,
    },
    {
        "id": "duplicate_spots_zero_span",
        "title": "Duplicate Spots Auto Bounds (x* = 0)",
        "description": "When span=0 and bounds are automatic, returns exact optimal spacing 0.",
        "positions": [5, 5, 5],
        "k_units": 2,
        "lo": None,
        "hi": None,
        "expected_status": "OPTIMAL",
        "expected_optimal": 0,
    },
    {
        "id": "lo_too_high",
        "title": "Custom LO Too High (INFEASIBLE)",
        "description": "Forcing LO=15 on [0, 10, 20], K=3 is impossible (true optimum is 10).",
        "positions": [0, 10, 20],
        "k_units": 3,
        "lo": 15,
        "hi": 20,
        "expected_status": "INFEASIBLE",
        "expected_optimal": None,
    },
    {
        "id": "invalid_k_1",
        "title": "K = 1 Rejected (No Adjacent Pair)",
        "description": "Spacing requires at least 2 units; K=1 returns INVALID_INPUT cleanly.",
        "positions": [0, 10, 20],
        "k_units": 1,
        "lo": None,
        "hi": None,
        "expected_status": "INVALID_INPUT",
        "expected_optimal": None,
    },
    {
        "id": "invalid_negative_pos",
        "title": "Negative Coordinate Rejected",
        "description": "Strict validator rejects negative corridor markers instead of silently shifting.",
        "positions": [-5, 10, 20],
        "k_units": 2,
        "lo": None,
        "hi": None,
        "expected_status": "INVALID_INPUT",
        "expected_optimal": None,
    },
]


def run_edge_case(preset_id: str) -> dict[str, Any]:
    preset = next((p for p in EDGE_CASE_PRESETS if p["id"] == preset_id), None)
    if preset is None:
        raise KeyError(f"Unknown preset: {preset_id!r}")
    res = solve_corridor(
        preset["positions"],
        preset["k_units"],
        lo=preset["lo"],
        hi=preset["hi"],
        algorithm="binary_max",
        include_trace=True,
        include_strip=True,
    )
    passed = (res.status == preset["expected_status"]) and (res.optimal_spacing == preset["expected_optimal"])
    return {
        **preset,
        "actual_status": res.status,
        "actual_optimal": res.optimal_spacing,
        "naive_equal_spacing": res.naive_equal_spacing,
        "naive_overestimates": res.naive_overestimates,
        "reason": res.reason,
        "passed": passed,
        "checks": res.solve.feasible_calls if res.solve else 0,
    }


def run_all_edge_cases() -> dict[str, Any]:
    results = [run_edge_case(p["id"]) for p in EDGE_CASE_PRESETS]
    passed = sum(1 for r in results if r["passed"])
    return {"total": len(results), "passed": passed, "failed": len(results) - passed, "cases": results}


def run_fuzz_test(*, num_cases: int = 500, seed: int = 42, max_positions: int = 25) -> dict[str, Any]:
    """Differential fuzz suite verifying Binary Max == Exponential Max == Linear Max AND T->F monotonicity."""
    t0 = time.perf_counter()
    rng = random.Random(seed)
    n_cases = max(1, min(5_000, int(num_cases)))

    passed = 0
    non_monotonic = 0
    failures: list[dict[str, Any]] = []
    bin_calls = 0
    exp_calls = 0
    lin_calls = 0

    for i in range(n_cases):
        m = rng.randint(2, max(3, int(max_positions)))
        pos = sorted(rng.randint(0, 120) for _ in range(m))
        k = rng.randint(2, m)
        span = max(1, pos[-1] - pos[0])
        lo = rng.randint(0, max(1, span // 3))
        hi = rng.randint(lo, span + 5)

        def fn(d: int) -> bool:
            return can_place_units(pos, k, d)

        # Flipped monotonicity check: once False is seen, True must NEVER reappear!
        seen_false = False
        mono_ok = True
        for d in range(lo, hi + 1):
            ok = fn(d)
            if not ok:
                seen_false = True
            elif seen_false:
                mono_ok = False
                break
        if not mono_ok:
            non_monotonic += 1
            failures.append({"case": i, "reason": "non_monotonic", "pos": pos, "k": k, "lo": lo, "hi": hi})
            continue

        b = binary_search_max(lo, hi, fn, record_trace=False)
        e = exponential_search_max(lo, hi, fn, record_trace=False)
        l = linear_scan_max(lo, hi, fn, max_probes=hi - lo + 1, record_trace=False)
        bin_calls += b.feasible_calls
        exp_calls += e.feasible_calls
        lin_calls += l.feasible_calls

        if b.status == e.status == l.status and b.optimal == e.optimal == l.optimal:
            passed += 1
        else:
            failures.append(
                {
                    "case": i,
                    "pos": pos,
                    "k": k,
                    "lo": lo,
                    "hi": hi,
                    "binary": (b.status, b.optimal),
                    "exponential": (e.status, e.optimal),
                    "linear": (l.status, l.optimal),
                }
            )

    reduction_pct = ((lin_calls - bin_calls) / lin_calls * 100.0) if lin_calls > 0 else 0.0
    return {
        "total": n_cases,
        "seed": seed,
        "passed": passed,
        "failed": len(failures),
        "non_monotonic": non_monotonic,
        "avg_binary_calls": round(bin_calls / n_cases, 2),
        "avg_exponential_calls": round(exp_calls / n_cases, 2),
        "avg_linear_calls": round(lin_calls / n_cases, 2),
        "check_reduction_pct": round(reduction_pct, 2),
        "elapsed_ms": round((time.perf_counter() - t0) * 1000.0, 2),
        "failures": failures[:10],
    }
