"""Realistic named corridor presets & deterministic exact-gap generators."""

from __future__ import annotations

import random
from typing import Any

from .corridor import can_place_units

DEMO_CORRIDORS: list[dict[str, Any]] = [
    {
        "corridor_id": "spec_ev_exercise",
        "name": "Spec Exercise — EV Chargers (K=3)",
        "category": "Spec Exercise",
        "infra_type": "EV Chargers",
        "unit": "km",
        "description": "Candidate stops [0, 2, 5, 9, 14, 20] with K=3 chargers. Naive equal gap 20/2=10 fails because no stop sits at km 10 — true optimum is x*=9 (0, 9, 20).",
        "k_units": 3,
        "lo": 1,
        "hi": 20,
        "positions": [0, 2, 5, 9, 14, 20],
        "labels": ["Entry Gate", "Rest Stop A", "Fuel Plaza", "Midway Hub", "Overlook", "Exit Plaza"],
    },
    {
        "corridor_id": "ev_highway_nh48",
        "name": "Highway Fast-Charger Corridor",
        "category": "EV Mobility",
        "infra_type": "EV Chargers",
        "unit": "km",
        "description": "14 highway rest plazas along a 240 km expressway placing K=5 high-power EV charging stations.",
        "k_units": 5,
        "lo": 1,
        "hi": 240,
        "positions": [0, 12, 28, 41, 63, 79, 98, 118, 136, 159, 178, 196, 218, 240],
        "labels": [f"Plaza {i + 1}" for i in range(14)],
    },
    {
        "corridor_id": "telecom_5g_rail",
        "name": "Rail Line 5G Tower Spacing",
        "category": "Telecom",
        "infra_type": "5G Towers",
        "unit": "km",
        "description": "16 candidate signal poles along a 120 km railway corridor placing K=6 repeater towers.",
        "k_units": 6,
        "lo": 1,
        "hi": 120,
        "positions": [0, 7, 15, 22, 31, 39, 46, 58, 67, 74, 83, 92, 99, 108, 115, 120],
        "labels": [f"Pole-{i + 1:02d}" for i in range(16)],
    },
    {
        "corridor_id": "campus_wifi_poles",
        "name": "Campus Walkway Streetlights",
        "category": "Smart City",
        "infra_type": "Streetlights",
        "unit": "m",
        "description": "12 solar-pole spots across a 450 m pedestrian corridor placing K=4 smart LED lights.",
        "k_units": 4,
        "lo": 1,
        "hi": 450,
        "positions": [0, 35, 72, 118, 155, 198, 242, 290, 336, 378, 415, 450],
        "labels": [f"Spot {chr(65 + i)}" for i in range(12)],
    },
    {
        "corridor_id": "river_flood_sensors",
        "name": "Riverbank Flood Sensor Array",
        "category": "Disaster Ops",
        "infra_type": "Flood Sensors",
        "unit": "km",
        "description": "10 accessible gauge points (intentionally unsorted input!) placing K=4 river-level sensors.",
        "k_units": 4,
        "lo": 1,
        "hi": 90,
        "positions": [42, 0, 78, 15, 90, 29, 63, 8, 54, 71],
        "labels": ["Bridge E", "Dam Head", "Delta", "Weir B", "Estuary", "Bend C", "Sluice G", "Station A", "Town F", "Outpost H"],
    },
]


def generate_corridor(
    num_positions: int = 40,
    *,
    distribution: str = "uniform",
    max_pos: int = 1_000,
    seed: int = 42,
) -> list[int]:
    rng = random.Random(seed)
    n = max(2, int(num_positions))
    span = max(n, int(max_pos))
    if distribution == "uniform":
        return sorted(rng.sample(range(0, span + 1), min(n, span + 1)))
    if distribution == "clustered":
        pts = set()
        clusters = [int(span * 0.1), int(span * 0.5), int(span * 0.9)]
        while len(pts) < n:
            c = rng.choice(clusters)
            val = max(0, min(span, c + rng.randint(-span // 12, span // 12)))
            pts.add(val)
        return sorted(pts)
    if distribution == "even":
        step = max(1, span // max(1, n - 1))
        return [i * step for i in range(n)]
    # unsorted
    pts = rng.sample(range(0, span + 1), min(n, span + 1))
    return pts


def generate_target_gap_corridor(
    num_positions: int,
    target_gap: int,
    *,
    span: int = 1_000_000,
) -> tuple[list[int], int]:
    """Deterministically build M unique sorted positions in [0, span] whose EXACT optimum is target_gap.

    Construction for target_gap >= 1:
    - Choose K = 2 when target_gap > span // 2, else K = max(2, span // target_gap + 1) capped cleanly.
    - Better universal construction (works for ANY 1 <= target_gap <= span!):
      - For target_gap > 500_000 (e.g. 99% = 990_000): anchor [0, target_gap] with K=2, pack remaining M-2 points inside [1, M-2].
      - Otherwise: place anchor points at multiples of target_gap up to span (count K_anchor), pack remaining
        candidate positions tightly between 1 and target_gap-1 (cannot add an extra unit at spacing >= target_gap + 1!).
    """
    m = max(2, int(num_positions))
    d = max(1, min(int(span), int(target_gap)))

    if d > span // 2:
        # Exact K = 2: max possible distance between any two points is literally d!
        k = 2
        inner_count = m - 2
        assert inner_count < d, "Span too small for inner filler points."
        pos = [0] + list(range(1, inner_count + 1)) + [d]
        pos.sort()
    else:
        anchors = [i * d for i in range(0, (span // d) + 1)]
        if anchors[-1] > span:
            anchors.pop()
        k = len(anchors)
        needed = m - k
        anchor_set = set(anchors)
        upper = anchors[-1]
        extras: list[int] = []
        # Pack filler points inside [1, anchors[-1] - 1] skipping anchors.
        # Because max span stays (k - 1) * d < (k - 1) * (d + 1), no subset of
        # ANY size inside [0, anchors[-1]] can ever fit k units at gap d + 1!
        cur = 1
        while len(extras) < needed and cur < upper:
            if cur not in anchor_set:
                extras.append(cur)
            cur += 1
        # Only spill past anchors[-1] if [0, anchors[-1]] has fewer than m distinct integers
        if len(extras) < needed:
            cur = upper + 1
            while len(extras) < needed and cur <= span:
                if cur not in anchor_set:
                    extras.append(cur)
                cur += 1
        pos = sorted(anchors + extras[:needed])
        # Verify exactness; if extras widened span past last anchor allowing d+1, bump k cleanly
        while can_place_units(pos, k, d + 1):
            k += 1
            if k > len(pos):
                break

    assert can_place_units(pos, k, d), f"Failed to fit K={k} at target_gap={d}"
    assert not can_place_units(pos, k, d + 1), f"Incorrectly fit K={k} at target_gap+1={d + 1}"
    return pos, k
