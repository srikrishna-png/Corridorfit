"""Pure Python CorridorFit engine (Corridor Infrastructure Spacing — Option 3)."""

from .corridor import (
    CorridorResult,
    can_place_units,
    simulate_corridor,
    solve_corridor,
    validate_corridor_inputs,
)
from .edge_cases import EDGE_CASE_PRESETS, run_all_edge_cases, run_edge_case, run_fuzz_test
from .generator import DEMO_CORRIDORS, generate_corridor, generate_target_gap_corridor
from .solver import (
    ProbeStep,
    SolveResult,
    binary_search_max,
    compute_p95_ms,
    exponential_search_max,
    linear_scan_max,
)

__all__ = [
    "CorridorResult",
    "DEMO_CORRIDORS",
    "EDGE_CASE_PRESETS",
    "ProbeStep",
    "SolveResult",
    "binary_search_max",
    "can_place_units",
    "compute_p95_ms",
    "exponential_search_max",
    "generate_corridor",
    "generate_target_gap_corridor",
    "linear_scan_max",
    "run_all_edge_cases",
    "run_edge_case",
    "run_fuzz_test",
    "simulate_corridor",
    "solve_corridor",
    "validate_corridor_inputs",
]
