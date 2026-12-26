"""FastAPI REST API for CorridorFit (Option 3: Corridor Infrastructure Spacing)."""

from __future__ import annotations

import json
import time
from pathlib import Path
from typing import Any, Literal

from fastapi import APIRouter, File, HTTPException, Response, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field, StrictInt

from ..algo import (
    EDGE_CASE_PRESETS,
    generate_corridor,
    generate_target_gap_corridor,
    run_all_edge_cases,
    run_edge_case,
    run_fuzz_test,
    simulate_corridor,
    solve_corridor,
)
from ..db.config import load_settings
from ..db.connection import ping_database
from ..db.repositories import (
    delete_corridor,
    delete_run,
    get_analytics,
    get_corridor,
    get_run,
    get_storage_warning,
    list_corridors,
    list_runs,
    save_corridor,
    save_run,
    seed_demo_corridors,
)

ROOT = Path(__file__).resolve().parent.parent.parent
RESULTS_PATH = ROOT / "benchmarks" / "results.json"
CHARTS_DIR = ROOT / "benchmarks" / "charts"

router = APIRouter(prefix="/api", tags=["corridorfit"])


def _csv_safe(value: Any) -> str:
    """Prevent spreadsheet formula injection in exported CSV cells."""
    s = str(value if value is not None else "")
    if s and s[0] in ("=", "+", "-", "@", "\t", "\r"):
        s = "'" + s
    return '"' + s.replace('"', '""') + '"'


class OptimizeRequest(BaseModel):
    corridor_id: str | None = None
    name: str | None = None
    positions: list[StrictInt] | None = None
    labels: list[str] | None = None
    k_units: StrictInt = Field(default=3)
    lo: StrictInt | None = None
    hi: StrictInt | None = None
    unit: str = "km"
    algorithm: Literal["binary_max", "exponential_max", "linear_max"] = "binary_max"
    compare_linear: bool = True
    persist_run: bool = True
    measure_memory: bool = True


class WhatIfRequest(BaseModel):
    positions: list[StrictInt]
    labels: list[str] | None = None
    k_units: StrictInt
    spacing: StrictInt


class SensitivityRequest(BaseModel):
    positions: list[StrictInt]
    max_k: StrictInt = Field(default=8, ge=2, le=20)


class SaveCorridorRequest(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    positions: list[StrictInt]
    labels: list[str] | None = None
    k_units: StrictInt = Field(ge=2)
    lo: StrictInt | None = None
    hi: StrictInt | None = None
    category: str = "Custom"
    infra_type: str = "EV Chargers"
    description: str = ""
    unit: str = "km"


class GenerateRequest(BaseModel):
    name: str = "Generated Corridor"
    num_positions: StrictInt = Field(default=40, ge=2, le=50_000)
    distribution: Literal["uniform", "clustered", "even", "unsorted", "exact_gap"] = "uniform"
    max_pos: StrictInt = Field(default=1_000, ge=10, le=1_000_000)
    k_units: StrictInt = Field(default=5, ge=2)
    target_gap: StrictInt | None = Field(default=None, ge=1)
    seed: StrictInt = 42
    save: bool = True


class CompareRunsRequest(BaseModel):
    run_ids: list[str] = Field(min_length=2)


class MiniBenchmarkRequest(BaseModel):
    num_positions: StrictInt = Field(default=5_000, ge=10, le=50_000)
    span: StrictInt = Field(default=1_000_000, ge=100, le=1_000_000)
    target_gap: StrictInt = Field(default=500_000, ge=1, le=1_000_000)


class FuzzRequest(BaseModel):
    num_cases: StrictInt = Field(default=300, ge=10, le=2_000)
    seed: StrictInt = 77
    max_positions: StrictInt = Field(default=25, ge=3, le=60)


def _compute_sensitivity(positions: list[int], max_k: int) -> list[dict[str, Any]]:
    sorted_pos = sorted(positions)
    if len(sorted_pos) < 2:
        return []
    upper = min(len(sorted_pos), max_k)
    pts = []
    for k in range(2, upper + 1):
        r = solve_corridor(sorted_pos, k, include_trace=False, include_strip=False, measure_memory=False)
        pts.append(
            {
                "k_units": k,
                "spacing": r.optimal_spacing,
                "naive": r.naive_equal_spacing,
                "coverage_pct": r.placement["span_coverage_pct"] if r.placement else 0.0,
            }
        )
    return pts


@router.get("/health")
def health() -> dict[str, Any]:
    settings = load_settings()
    db = ping_database()
    items, storage_mode = list_corridors()
    return {
        "status": "ok",
        "project": "CorridorFit (Option 3: Corridor Infrastructure Spacing)",
        "storage_mode": "mongo" if db["connected"] else storage_mode,
        "storage_warning": get_storage_warning(),
        "db": db,
        "corridor_count": len(items),
        "max_linear_probes": settings.max_linear_probes,
    }


@router.post("/optimize")
def optimize(req: OptimizeRequest, response: Response) -> dict[str, Any]:
    settings = load_settings()
    t_db = time.perf_counter()
    labels = req.labels
    run_name = req.name or "Custom Corridor"
    positions = req.positions
    unit = req.unit or "km"

    if req.corridor_id:
        meta, loaded_pos, loaded_lbls = get_corridor(req.corridor_id)
        if meta is None:
            raise HTTPException(status_code=404, detail=f"Corridor {req.corridor_id!r} not found.")
        positions = loaded_pos
        labels = loaded_lbls
        run_name = req.name or meta["name"]
        unit = meta.get("unit") or unit
    elif positions is None:
        raise HTTPException(status_code=422, detail="Provide corridor_id or positions.")

    db_ms = (time.perf_counter() - t_db) * 1000.0
    if len(positions) > settings.max_live_positions:
        raise HTTPException(status_code=413, detail=f"Maximum live corridor size is {settings.max_live_positions:,} stops.")

    res = solve_corridor(
        positions,
        req.k_units,
        lo=req.lo,
        hi=req.hi,
        labels=labels,
        algorithm=req.algorithm,
        compare_linear=req.compare_linear,
        max_linear_probes=settings.max_linear_probes,
        include_trace=True,
        include_strip=True,
        measure_memory=req.measure_memory,
    )
    payload = res.to_dict(include_trace=True)
    payload["name"] = run_name
    payload["unit"] = unit
    payload["corridor_id"] = req.corridor_id
    payload["db_load_ms"] = round(db_ms, 2)
    payload["storage_warning"] = get_storage_warning()

    if len(positions) <= 300:
        pairs = sorted([(p, labels[i] if (labels and i < len(labels)) else f"Stop #{i + 1}") for i, p in enumerate(positions)], key=lambda x: x[0])
        payload["slider_positions"] = [p for p, _ in pairs]
        payload["slider_labels"] = [l for _, l in pairs]
        payload["sensitivity_points"] = _compute_sensitivity([p for p, _ in pairs], min(len(pairs), max(8, req.k_units + 3)))

    if req.persist_run and res.status in {"OPTIMAL", "INFEASIBLE"}:
        saved = save_run(run_name, payload)
        payload["run_id"] = saved["run_id"]

    response.headers["Server-Timing"] = f"db;dur={db_ms:.2f}, algo;dur={res.total_compute_ms:.2f}"
    return payload


@router.post("/what-if")
def what_if(req: WhatIfRequest) -> dict[str, Any]:
    if req.k_units < 1 or req.spacing < 0:
        raise HTTPException(status_code=422, detail="k_units must be >= 1 and spacing must be >= 0.")
    if any(p < 0 for p in req.positions):
        raise HTTPException(status_code=422, detail="Coordinates cannot be negative.")
    pairs = sorted(
        [(p, req.labels[i] if (req.labels and i < len(req.labels)) else f"km {p}") for i, p in enumerate(req.positions)],
        key=lambda x: x[0],
    )
    sorted_pos = [p for p, _ in pairs]
    sorted_lbls = [l for _, l in pairs]
    sim = simulate_corridor(sorted_pos, req.k_units, req.spacing, labels=sorted_lbls)
    return {
        "feasible": sim.feasible,
        "spacing": sim.spacing,
        "placed_count": sim.placed_count,
        "requested_k": sim.requested_k,
        "placed_positions": sim.placed_positions,
        "placed_labels": sim.placed_labels,
        "gaps": sim.gaps,
        "actual_min_gap": sim.actual_min_gap,
        "actual_max_gap": sim.actual_max_gap,
        "avg_gap": sim.avg_gap,
        "span_coverage_pct": sim.span_coverage_pct,
    }


@router.post("/sensitivity")
def api_sensitivity(req: SensitivityRequest) -> dict[str, Any]:
    if any(p < 0 for p in req.positions):
        raise HTTPException(status_code=422, detail="Coordinates cannot be negative.")
    return {"points": _compute_sensitivity(req.positions, req.max_k)}


@router.get("/corridors")
def api_list_corridors() -> dict[str, Any]:
    items, mode = list_corridors()
    return {"storage_mode": mode, "storage_warning": get_storage_warning(), "corridors": items}


@router.get("/corridors/{corridor_id}")
def api_get_corridor(corridor_id: str) -> dict[str, Any]:
    meta, pos, lbls = get_corridor(corridor_id)
    if meta is None:
        raise HTTPException(status_code=404, detail="Corridor not found.")
    return {**meta, "positions_preview": pos[:200], "labels_preview": lbls[:200], "positions": pos if len(pos) <= 500 else None}


@router.post("/corridors")
def api_create_corridor(req: SaveCorridorRequest) -> dict[str, Any]:
    if any(p < 0 for p in req.positions):
        raise HTTPException(status_code=422, detail="Coordinates cannot be negative.")
    meta, mode = save_corridor(
        name=req.name,
        positions=req.positions,
        k_units=req.k_units,
        labels=req.labels,
        lo=req.lo,
        hi=req.hi,
        category=req.category,
        infra_type=req.infra_type,
        description=req.description,
        unit=req.unit,
        source="inline",
    )
    return {"storage_mode": mode, "storage_warning": get_storage_warning(), "corridor": meta}


@router.put("/corridors/{corridor_id}")
def api_update_corridor(corridor_id: str, req: SaveCorridorRequest) -> dict[str, Any]:
    existing, _, _ = get_corridor(corridor_id)
    if existing is None:
        raise HTTPException(status_code=404, detail="Corridor not found.")
    if any(p < 0 for p in req.positions):
        raise HTTPException(status_code=422, detail="Coordinates cannot be negative.")
    meta, mode = save_corridor(
        corridor_id=corridor_id,
        name=req.name,
        positions=req.positions,
        k_units=req.k_units,
        labels=req.labels,
        lo=req.lo,
        hi=req.hi,
        category=req.category,
        infra_type=req.infra_type,
        description=req.description,
        unit=req.unit,
        source=existing.get("source", "inline"),
    )
    return {"storage_mode": mode, "storage_warning": get_storage_warning(), "corridor": meta}


@router.post("/corridors/generate")
def api_generate_corridor(req: GenerateRequest) -> dict[str, Any]:
    if req.distribution == "exact_gap":
        target = min(req.max_pos, req.target_gap or max(1, req.max_pos // 2))
        pos, k = generate_target_gap_corridor(req.num_positions, target, span=req.max_pos)
    else:
        pos = generate_corridor(req.num_positions, distribution=req.distribution, max_pos=req.max_pos, seed=req.seed)
        k = min(len(pos), req.k_units)
    meta = None
    mode = "memory"
    if req.save:
        meta, mode = save_corridor(
            name=req.name,
            positions=pos,
            k_units=k,
            category=f"Generated ({req.distribution})",
            description=f"{len(pos):,} synthetic candidate stops, K={k}.",
            source="generated",
        )
    return {"storage_mode": mode, "corridor": meta, "k_units": k, "candidate_count": len(pos), "positions_preview": pos[:100]}


@router.post("/corridors/upload")
async def api_upload_corridor(file: UploadFile = File(...), k_units: int = 3, name: str | None = None) -> dict[str, Any]:
    raw = await file.read()
    if len(raw) > 4_718_592:
        raise HTTPException(status_code=413, detail="Upload exceeds 4.5 MB limit.")
    text = raw.decode("utf-8", errors="ignore").strip()
    if not text:
        raise HTTPException(status_code=422, detail="Uploaded file is empty.")
    pos: list[int] = []
    lbls: list[str] = []
    if text.startswith("[") or text.startswith("{"):
        try:
            parsed = json.loads(text)
            arr = parsed.get("positions", []) if isinstance(parsed, dict) else parsed
            if not isinstance(arr, list):
                raise ValueError("Expected JSON array of integer positions.")
            for i, v in enumerate(arr):
                if isinstance(v, dict):
                    raw_p = v["coord"]
                    if isinstance(raw_p, bool) or not isinstance(raw_p, int):
                        raise ValueError(f"Item #{i + 1} coord must be an integer.")
                    pos.append(raw_p)
                    lbls.append(str(v.get("label") or f"Stop #{i + 1}"))
                else:
                    if isinstance(v, bool) or not isinstance(v, int):
                        raise ValueError(f"Item #{i + 1} position must be an integer.")
                    pos.append(v)
                    lbls.append(f"Stop #{i + 1}")
        except (json.JSONDecodeError, ValueError, TypeError, KeyError) as exc:
            raise HTTPException(status_code=422, detail=f"Invalid JSON corridor file: {exc}") from exc
    else:
        for i, line in enumerate(text.splitlines()):
            parts = [p.strip() for p in line.replace(";", ",").split(",") if p.strip()]
            if not parts:
                continue
            if i == 0 and any(tok.isalpha() for tok in parts[0]) and len(parts) > 1 and not parts[-1].lstrip("-").isdigit():
                continue
            if len(parts) == 1 and parts[0].lstrip("-").isdigit():
                pos.append(int(parts[0]))
                lbls.append(f"Stop #{len(pos)}")
            elif len(parts) >= 2 and parts[-1].lstrip("-").isdigit():
                lbls.append(parts[0])
                pos.append(int(parts[-1]))
    if len(pos) < 2:
        raise HTTPException(status_code=422, detail="Provide at least 2 integer coordinates.")
    if any(p < 0 for p in pos):
        raise HTTPException(status_code=422, detail="Coordinates cannot be negative.")
    meta, mode = save_corridor(
        name=name or (file.filename or "Uploaded Corridor"),
        positions=pos,
        k_units=max(2, int(k_units)),
        labels=lbls,
        category="Uploaded",
        source="upload",
    )
    return {"storage_mode": mode, "storage_warning": get_storage_warning(), "corridor": meta}


@router.post("/corridors/seed")
def api_seed_corridors() -> dict[str, Any]:
    count, mode = seed_demo_corridors()
    return {"seeded": count, "storage_mode": mode}


@router.delete("/corridors/{corridor_id}")
def api_delete_corridor(corridor_id: str) -> dict[str, Any]:
    if not delete_corridor(corridor_id):
        raise HTTPException(status_code=404, detail="Corridor not found.")
    return {"deleted": True, "corridor_id": corridor_id}


@router.get("/runs")
def api_list_runs() -> dict[str, Any]:
    runs, mode = list_runs(limit=100)
    return {"storage_mode": mode, "runs": runs, "analytics": get_analytics()}


@router.get("/analytics")
def api_analytics(range: str = "all", status: str = "all") -> dict[str, Any]:
    return get_analytics(range_filter=range, status_filter=status)


@router.get("/runs/{run_id}/export")
def api_export_run(run_id: str, format: Literal["json", "csv"] = "json"):
    doc = get_run(run_id)
    if doc is None:
        raise HTTPException(status_code=404, detail="Run not found.")
    if format == "csv":
        res = doc.get("result") or {}
        lines = ["step,lo,mid,hi,feasible,check_ms,note"]
        for s in (res.get("solve") or {}).get("trace") or []:
            lines.append(f'{s["step"]},{s["lo"]},{s["mid"]},{s["hi"]},{s["feasible"]},{s["check_ms"]},{_csv_safe(s.get("note", ""))}')
        return Response(content="\n".join(lines), media_type="text/csv", headers={"Content-Disposition": f'attachment; filename="{run_id}.csv"'})
    return Response(content=json.dumps(doc, indent=2), media_type="application/json", headers={"Content-Disposition": f'attachment; filename="{run_id}.json"'})


@router.get("/runs/{run_id}")
def api_get_run(run_id: str) -> dict[str, Any]:
    doc = get_run(run_id)
    if doc is None:
        raise HTTPException(status_code=404, detail="Run not found.")
    return doc


@router.post("/runs/compare")
def api_compare_runs(req: CompareRunsRequest) -> dict[str, Any]:
    docs = []
    for rid in req.run_ids:
        d = get_run(rid)
        if d:
            docs.append({k: v for k, v in d.items() if k != "result"})
    if len(docs) < 2:
        raise HTTPException(status_code=404, detail="Need at least 2 existing runs to compare.")
    fastest = min(docs, key=lambda r: r.get("feasible_calls", 10**9))
    return {"runs": docs, "winner_run_id": fastest["run_id"]}


@router.delete("/runs/{run_id}")
def api_delete_run(run_id: str) -> dict[str, Any]:
    if not delete_run(run_id):
        raise HTTPException(status_code=404, detail="Run not found.")
    return {"deleted": True}


@router.get("/benchmarks/latest")
def api_benchmarks_latest() -> dict[str, Any]:
    if not RESULTS_PATH.exists():
        raise HTTPException(status_code=404, detail="Benchmark results not generated yet.")
    return json.loads(RESULTS_PATH.read_text(encoding="utf-8"))


@router.get("/benchmarks/charts/{name}")
def api_benchmark_chart(name: str):
    if name not in {"calls_vs_range.png", "time_vs_range.png", "position_invariance.png"}:
        raise HTTPException(status_code=404, detail="Unknown chart.")
    path = CHARTS_DIR / name
    if not path.exists():
        raise HTTPException(status_code=404, detail="Chart file missing.")
    return FileResponse(path, media_type="image/png")


@router.post("/benchmarks/run")
def api_run_mini_benchmark(req: MiniBenchmarkRequest) -> dict[str, Any]:
    if req.num_positions > req.span + 1:
        raise HTTPException(status_code=422, detail="num_positions cannot exceed span + 1.")
    target = min(req.target_gap, req.span - 1)
    if target > req.span // 2 and (req.num_positions - 2) >= target:
        raise HTTPException(status_code=422, detail="target_gap is too small to fit num_positions cleanly above span/2.")
    try:
        pos, k = generate_target_gap_corridor(req.num_positions, target, span=req.span)
    except AssertionError as exc:
        raise HTTPException(status_code=422, detail=f"Invalid mini-benchmark parameters: {exc}") from exc
    b = solve_corridor(pos, k, lo=1, hi=req.span, algorithm="binary_max", compare_linear=True, max_linear_probes=1_000, include_trace=False, include_strip=False, measure_memory=True)
    e = solve_corridor(pos, k, lo=1, hi=req.span, algorithm="exponential_max", compare_linear=False, include_trace=False, include_strip=False, measure_memory=True)
    return {
        "num_positions": req.num_positions,
        "span": req.span,
        "k_units": k,
        "target_gap": target,
        "binary": b.solve.to_dict(include_trace=False) if b.solve else None,
        "exponential": e.solve.to_dict(include_trace=False) if e.solve else None,
        "linear": b.linear_compare.to_dict(include_trace=False) if b.linear_compare else None,
        "linear_true_calls": target + 1,
    }


@router.get("/edge-cases")
def api_list_edge_cases() -> dict[str, Any]:
    return {"presets": EDGE_CASE_PRESETS}


@router.post("/edge-cases/run")
def api_run_edge_cases(preset_id: str | None = None) -> dict[str, Any]:
    if preset_id:
        try:
            return run_edge_case(preset_id)
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
    return run_all_edge_cases()


@router.post("/edge-cases/fuzz")
def api_run_fuzz(req: FuzzRequest) -> dict[str, Any]:
    return run_fuzz_test(num_cases=req.num_cases, seed=req.seed, max_positions=req.max_positions)
