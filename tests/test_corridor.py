"""Unit, Spec Exercise, Flipped Monotonicity, and Benchmark-Generator tests for CorridorFit."""

from __future__ import annotations

from backend.algo import (
    binary_search_max,
    can_place_units,
    exponential_search_max,
    generate_target_gap_corridor,
    run_all_edge_cases,
    run_fuzz_test,
    simulate_corridor,
    solve_corridor,
)


def test_spec_ev_exercise_exact():
    res = solve_corridor([0, 2, 5, 9, 14, 20], 3, lo=1, hi=20, compare_linear=True)
    assert res.status == "OPTIMAL"
    assert res.optimal_spacing == 9
    assert res.naive_equal_spacing == 10
    assert res.naive_overestimates is True
    assert res.proof is not None and res.proof["verified"] is True
    assert res.placement["placed_positions"] == [0, 9, 20]
    assert res.placement["gaps"] == [9, 11]
    assert res.linear_compare is not None and res.linear_compare.optimal == 9


def test_exact_target_gap_generator_1_50_99():
    for target in (10_000, 500_000, 990_000):
        pos, k = generate_target_gap_corridor(50_000, target, span=1_000_000)
        assert len(pos) == 50_000
        b = binary_search_max(1, 1_000_000, lambda d: can_place_units(pos, k, d), record_trace=False)
        e = exponential_search_max(1, 1_000_000, lambda d: can_place_units(pos, k, d), record_trace=False)
        assert b.status == e.status == "OPTIMAL"
        assert b.optimal == e.optimal == target
        assert b.feasible_calls == 21


def test_exponential_beats_binary_near_lo():
    pos, k = generate_target_gap_corridor(1_000, 20, span=100_000)
    b = binary_search_max(1, 100_000, lambda d: can_place_units(pos, k, d), record_trace=False)
    e = exponential_search_max(1, 100_000, lambda d: can_place_units(pos, k, d), record_trace=False)
    assert b.optimal == e.optimal == 20
    assert e.feasible_calls < b.feasible_calls


def test_all_edge_cases_and_fuzz():
    ec = run_all_edge_cases()
    assert ec["failed"] == 0
    assert ec["passed"] == 10

    fz = run_fuzz_test(num_cases=500, seed=77, max_positions=25)
    assert fz["failed"] == 0
    assert fz["non_monotonic"] == 0
    assert fz["passed"] == 500
    assert simulate_corridor([0, 2, 5, 9, 14, 20], 3, 9).actual_min_gap == 9


def test_memory_latency_and_exact_match():
    res = solve_corridor([0, 2, 5, 9, 14, 20], 3, lo=1, hi=20, measure_memory=True)
    assert res.status == "OPTIMAL"
    assert res.solve is not None
    assert res.solve.peak_mem_kb is not None and res.solve.peak_mem_kb > 0
    assert res.solve.min_check_ms <= res.solve.avg_check_ms <= res.solve.max_check_ms

    inf = solve_corridor([5, 5, 5], 2, lo=1, hi=10, measure_memory=True)
    assert inf.status == "INFEASIBLE"
    assert inf.proof is not None and inf.proof["exact_match"] is True
