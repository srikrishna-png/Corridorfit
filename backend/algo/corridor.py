"""Corridor Infrastructure Spacing simulator & solver (Option 3: Greedy Max-Min).

Problem:
Given candidate positions P = [p_0, p_1, ..., p_{M-1}] along a corridor (sorted ascending)
and K units to place (EV chargers, 5G towers, streetlights, flood sensors), find the
MAXIMUM possible minimum distance d* between any two adjacent placed units.

Monotonicity Guarantee (FLIPPED: T, T, ..., T, F, F, ..., F):
By greedy exchange argument, placing each unit at the earliest position >= last + d
always maximizes the count of placeable units at spacing d. If K units fit at spacing d,
they also fit at every smaller spacing d' < d.
"""

from __future__ import annotations

import time
from dataclasses import dataclass
from typing import Any, Literal, Sequence

from .solver import SolveResult, binary_search_max, exponential_search_max, linear_scan_max

AlgoChoice = Literal["binary_max", "exponential_max", "linear_max"]


@dataclass(frozen=True)
class PlacementOutcome:
    feasible: bool
    spacing: int
    placed_count: int
    requested_k: int
    placed_positions: list[int]
    placed_labels: list[str]
    gaps: list[int]
    actual_min_gap: int | None
    actual_max_gap: int | None
    avg_gap: float | None
    span_coverage_pct: float


@dataclass
class CorridorResult:
    status: str  # OPTIMAL | INFEASIBLE | INVALID_INPUT | CAPPED
    algorithm: str
    optimal_spacing: int | None
    k_units: int
    candidate_count: int
    span: int
    naive_equal_spacing: int
    naive_overestimates: bool
    lo: int
    hi: int
    solve: SolveResult | None
    linear_compare: SolveResult | None
    proof: dict[str, Any] | None
    placement: dict[str, Any] | None
    monotonicity_strip: list[dict[str, Any]] | None
    was_sorted_automatically: bool
    duplicate_count: int
    reason: str | None
    total_compute_ms: float

    def to_dict(self, *, include_trace: bool = True) -> dict[str, Any]:
        return {
            "status": self.status,
            "algorithm": self.algorithm,
            "optimal_spacing": self.optimal_spacing,
            "k_units": self.k_units,
            "candidate_count": self.candidate_count,
            "span": self.span,
            "naive_equal_spacing": self.naive_equal_spacing,
            "naive_overestimates": self.naive_overestimates,
            "lo": self.lo,
            "hi": self.hi,
            "solve": self.solve.to_dict(include_trace=include_trace) if self.solve else None,
            "linear_compare": self.linear_compare.to_dict(include_trace=include_trace) if self.linear_compare else None,
            "proof": self.proof,
            "placement": self.placement,
            "monotonicity_strip": self.monotonicity_strip,
            "was_sorted_automatically": self.was_sorted_automatically,
            "duplicate_count": self.duplicate_count,
            "reason": self.reason,
            "total_compute_ms": round(self.total_compute_ms, 4),
        }


def validate_corridor_inputs(
    positions: Sequence[Any],
    k_units: Any,
    lo: Any | None = None,
    hi: Any | None = None,
    labels: Sequence[str] | None = None,
) -> tuple[list[int], list[str] | None, int, int | None, int | None, bool, int]:
    """Validate strictly and sort positions with labels intact."""
    if isinstance(k_units, bool) or not isinstance(k_units, int):
        raise ValueError("Unit count K must be an integer.")
    if k_units < 2:
        raise ValueError(f"Unit count K must be >= 2 to define spacing between adjacent units (got {k_units}).")

    clean_pairs: list[tuple[int, str | None]] = []
    for idx, p in enumerate(positions):
        if isinstance(p, bool) or not isinstance(p, int):
            raise ValueError(f"Position #{idx + 1} must be an integer (got {p!r}).")
        if p < 0:
            raise ValueError(f"Position #{idx + 1} cannot be negative (got {p}).")
        lbl = str(labels[idx]) if (labels and idx < len(labels)) else None
        clean_pairs.append((p, lbl))

    raw_pos = [p for p, _ in clean_pairs]
    was_unsorted = any(raw_pos[i] > raw_pos[i + 1] for i in range(len(raw_pos) - 1))
    clean_pairs.sort(key=lambda pair: pair[0])

    sorted_pos = [p for p, _ in clean_pairs]
    sorted_lbls = [l or f"Stop #{i + 1}" for i, (_, l) in enumerate(clean_pairs)] if labels else None
    dup_count = sum(1 for i in range(1, len(sorted_pos)) if sorted_pos[i] == sorted_pos[i - 1])

    if lo is not None and (isinstance(lo, bool) or not isinstance(lo, int) or lo < 0):
        raise ValueError(f"Lower bound LO must be a non-negative integer (got {lo!r}).")
    if hi is not None and (isinstance(hi, bool) or not isinstance(hi, int) or hi < 0):
        raise ValueError(f"Upper bound HI must be a non-negative integer (got {hi!r}).")
    if lo is not None and hi is not None and lo > hi:
        raise ValueError(f"Lower bound LO ({lo}) cannot exceed HI ({hi}).")

    return sorted_pos, sorted_lbls, k_units, lo, hi, was_unsorted, dup_count


def can_place_units(sorted_positions: Sequence[int], k_units: int, min_dist: int) -> bool:
    """Fast O(M) greedy check: can K units fit with every adjacent gap >= min_dist?"""
    m = len(sorted_positions)
    if k_units <= 0:
        return True
    if k_units > m:
        return False
    if k_units == 1:
        return True
    if min_dist <= 0:
        return True

    count = 1
    last = sorted_positions[0]
    for i in range(1, m):
        p = sorted_positions[i]
        if p - last >= min_dist:
            count += 1
            if count >= k_units:
                return True
            last = p
    return False


def simulate_corridor(
    sorted_positions: Sequence[int],
    k_units: int,
    min_dist: int,
    *,
    labels: Sequence[str] | None = None,
) -> PlacementOutcome:
    """Greedy placement returning exact placed positions, labels, gaps, and fairness stats."""
    m = len(sorted_positions)
    if m == 0 or k_units <= 0:
        return PlacementOutcome(False, min_dist, 0, k_units, [], [], [], None, None, None, 0.0)

    placed_pos = [sorted_positions[0]]
    placed_lbl = [labels[0] if (labels and len(labels) > 0) else f"km {sorted_positions[0]}"]
    last = sorted_positions[0]

    for i in range(1, m):
        if len(placed_pos) >= k_units:
            break
        p = sorted_positions[i]
        if p - last >= min_dist:
            placed_pos.append(p)
            placed_lbl.append(labels[i] if (labels and i < len(labels)) else f"km {p}")
            last = p

    gaps = [placed_pos[i] - placed_pos[i - 1] for i in range(1, len(placed_pos))]
    span = sorted_positions[-1] - sorted_positions[0]
    covered = (placed_pos[-1] - placed_pos[0]) if len(placed_pos) >= 2 else 0
    return PlacementOutcome(
        feasible=len(placed_pos) >= k_units,
        spacing=min_dist,
        placed_count=len(placed_pos),
        requested_k=k_units,
        placed_positions=placed_pos,
        placed_labels=placed_lbl,
        gaps=gaps,
        actual_min_gap=min(gaps) if gaps else None,
        actual_max_gap=max(gaps) if gaps else None,
        avg_gap=round(sum(gaps) / len(gaps), 2) if gaps else None,
        span_coverage_pct=round((covered / span) * 100.0, 1) if span > 0 else 0.0,
    )


def _build_note(sorted_pos: Sequence[int], k_units: int, dist: int, ok: bool) -> str:
    if len(sorted_pos) <= 500:
        sim = simulate_corridor(sorted_pos, k_units, dist)
        if ok:
            return f"gap={dist}: placed {sim.placed_count}/{k_units} ({', '.join(map(str, sim.placed_positions[:6]))}{'…' if len(sim.placed_positions) > 6 else ''}) — try LARGER"
        return f"gap={dist}: only {sim.placed_count}/{k_units} fit — try SMALLER"
    return f"gap={dist}: {'all K fit — search higher' if ok else 'fewer than K fit — search lower'}"


def solve_corridor(
    positions: Sequence[Any],
    k_units: Any,
    *,
    lo: int | None = None,
    hi: int | None = None,
    labels: Sequence[str] | None = None,
    algorithm: AlgoChoice = "binary_max",
    compare_linear: bool = False,
    max_linear_probes: int = 5_000,
    include_trace: bool = True,
    include_strip: bool = True,
    measure_memory: bool = True,
) -> CorridorResult:
    t0 = time.perf_counter()
    try:
        sorted_pos, sorted_lbls, k, user_lo, user_hi, was_unsorted, dup_count = validate_corridor_inputs(
            positions, k_units, lo, hi, labels
        )
    except ValueError as exc:
        return CorridorResult(
            status="INVALID_INPUT",
            algorithm=algorithm,
            optimal_spacing=None,
            k_units=int(k_units) if isinstance(k_units, int) and not isinstance(k_units, bool) else 0,
            candidate_count=len(positions) if isinstance(positions, Sequence) else 0,
            span=0,
            naive_equal_spacing=0,
            naive_overestimates=False,
            lo=lo if isinstance(lo, int) and not isinstance(lo, bool) else 0,
            hi=hi if isinstance(hi, int) and not isinstance(hi, bool) else 0,
            solve=None,
            linear_compare=None,
            proof=None,
            placement=None,
            monotonicity_strip=None,
            was_sorted_automatically=False,
            duplicate_count=0,
            reason=str(exc),
            total_compute_ms=(time.perf_counter() - t0) * 1000.0,
        )

    m = len(sorted_pos)
    if m < k:
        return CorridorResult(
            status="INFEASIBLE",
            algorithm=algorithm,
            optimal_spacing=None,
            k_units=k,
            candidate_count=m,
            span=(sorted_pos[-1] - sorted_pos[0]) if m >= 2 else 0,
            naive_equal_spacing=0,
            naive_overestimates=False,
            lo=0,
            hi=0,
            solve=None,
            linear_compare=None,
            proof={"note": f"Only {m} candidate positions available for K={k} units."},
            placement=None,
            monotonicity_strip=None,
            was_sorted_automatically=was_unsorted,
            duplicate_count=dup_count,
            reason=f"INFEASIBLE: cannot place K={k} units into only {m} candidate positions.",
            total_compute_ms=(time.perf_counter() - t0) * 1000.0,
        )

    span = sorted_pos[-1] - sorted_pos[0]
    naive_eq = span // (k - 1) if k > 1 else span
    eff_lo = user_lo if user_lo is not None else 1
    eff_hi = user_hi if user_hi is not None else max(1, span)

    # All identical spots with span == 0 and user didn't force lo=0 -> gap 1 infeasible, gap 0 optimal
    if span == 0 and user_lo is None:
        eff_lo = 0
        eff_hi = 0

    if eff_lo > eff_hi:
        return CorridorResult(
            status="INFEASIBLE",
            algorithm=algorithm,
            optimal_spacing=None,
            k_units=k,
            candidate_count=m,
            span=span,
            naive_equal_spacing=naive_eq,
            naive_overestimates=False,
            lo=eff_lo,
            hi=eff_hi,
            solve=None,
            linear_compare=None,
            proof={"lo_feasible": False},
            placement=None,
            monotonicity_strip=None,
            was_sorted_automatically=was_unsorted,
            duplicate_count=dup_count,
            reason=f"Invalid effective search bounds [{eff_lo}, {eff_hi}].",
            total_compute_ms=(time.perf_counter() - t0) * 1000.0,
        )

    def fn(d: int) -> bool:
        return can_place_units(sorted_pos, k, d)

    def note(d: int, ok: bool) -> str:
        return _build_note(sorted_pos, k, d, ok)

    if algorithm == "exponential_max":
        solve_res = exponential_search_max(eff_lo, eff_hi, fn, note_fn=note if include_trace else None, record_trace=include_trace, measure_memory=measure_memory)
    elif algorithm == "linear_max":
        solve_res = linear_scan_max(eff_lo, eff_hi, fn, max_probes=max_linear_probes, note_fn=note if include_trace else None, record_trace=include_trace, measure_memory=measure_memory)
    else:
        solve_res = binary_search_max(eff_lo, eff_hi, fn, note_fn=note if include_trace else None, record_trace=include_trace, measure_memory=measure_memory)

    linear_res: SolveResult | None = None
    if compare_linear:
        if algorithm == "linear_max":
            linear_res = solve_res
        else:
            linear_res = linear_scan_max(
                eff_lo,
                eff_hi,
                fn,
                max_probes=max_linear_probes,
                note_fn=note if include_trace and (eff_hi - eff_lo) <= 200 else None,
                record_trace=include_trace,
            )

    if solve_res.status == "INFEASIBLE":
        return CorridorResult(
            status="INFEASIBLE",
            algorithm=algorithm,
            optimal_spacing=None,
            k_units=k,
            candidate_count=m,
            span=span,
            naive_equal_spacing=naive_eq,
            naive_overestimates=True,
            lo=eff_lo,
            hi=eff_hi,
            solve=solve_res,
            linear_compare=linear_res,
            proof={
                "lo_feasible": False,
                "exact_match": True,
                "note": f"Cannot fit K={k} units with minimum spacing LO={eff_lo} (likely duplicate/clustered positions).",
            },
            placement=None,
            monotonicity_strip=[{"spacing": d, "feasible": fn(d), "is_optimal": False} for d in range(max(0, eff_lo - 1), min(eff_hi, eff_lo + 6) + 1)] if include_strip else None,
            was_sorted_automatically=was_unsorted,
            duplicate_count=dup_count,
            reason=f"INFEASIBLE: fewer than K={k} units fit even at minimum spacing LO={eff_lo}. Try LO=0 or fewer units.",
            total_compute_ms=(time.perf_counter() - t0) * 1000.0,
        )

    x_star = solve_res.optimal
    if x_star is None:
        return CorridorResult(
            status=solve_res.status,
            algorithm=algorithm,
            optimal_spacing=None,
            k_units=k,
            candidate_count=m,
            span=span,
            naive_equal_spacing=naive_eq,
            naive_overestimates=False,
            lo=eff_lo,
            hi=eff_hi,
            solve=solve_res,
            linear_compare=linear_res,
            proof=None,
            placement=None,
            monotonicity_strip=None,
            was_sorted_automatically=was_unsorted,
            duplicate_count=dup_count,
            reason=solve_res.reason,
            total_compute_ms=(time.perf_counter() - t0) * 1000.0,
        )

    at_ok = fn(x_star)
    next_ok = fn(x_star + 1) if x_star < eff_hi else None
    proof = {
        "x_star": x_star,
        "at_x_star_feasible": at_ok,
        "x_plus_1": x_star + 1 if x_star < eff_hi else None,
        "at_x_plus_1_feasible": next_ok,
        "at_upper_bound": x_star == eff_hi,
        "verified": at_ok and (next_ok is False or x_star == eff_hi),
    }

    pl = simulate_corridor(sorted_pos, k, x_star, labels=sorted_lbls)
    placement_dict = {
        "placed_positions": pl.placed_positions,
        "placed_labels": pl.placed_labels,
        "gaps": pl.gaps,
        "actual_min_gap": pl.actual_min_gap,
        "actual_max_gap": pl.actual_max_gap,
        "avg_gap": pl.avg_gap,
        "span_coverage_pct": pl.span_coverage_pct,
        "unused_candidates": m - pl.placed_count,
    }

    strip = None
    if include_strip and m <= 2_000:
        s_lo = max(0, x_star - 5)
        s_hi = min(max(eff_hi, x_star + 4), x_star + 6)
        strip = [{"spacing": d, "feasible": fn(d), "is_optimal": d == x_star} for d in range(s_lo, s_hi + 1)]

    return CorridorResult(
        status="OPTIMAL",
        algorithm=algorithm,
        optimal_spacing=x_star,
        k_units=k,
        candidate_count=m,
        span=span,
        naive_equal_spacing=naive_eq,
        naive_overestimates=(naive_eq > x_star),
        lo=eff_lo,
        hi=eff_hi,
        solve=solve_res,
        linear_compare=linear_res,
        proof=proof,
        placement=placement_dict,
        monotonicity_strip=strip,
        was_sorted_automatically=was_unsorted,
        duplicate_count=dup_count,
        reason=None,
        total_compute_ms=(time.perf_counter() - t0) * 1000.0,
    )
