"""Storage layer — MongoDB Atlas/local with $facet analytics + seamless memory fallback."""

from __future__ import annotations

import threading
import uuid
from collections import OrderedDict
from datetime import datetime, timedelta, timezone
from typing import Any

from ..algo.generator import DEMO_CORRIDORS
from .config import load_settings
from .connection import ensure_schema, get_database

_LOCK = threading.Lock()
_MEM_CORRIDORS: dict[str, dict[str, Any]] = {}
_MEM_POS: dict[str, tuple[list[int], list[str]]] = {}
_MEM_RUNS: list[dict[str, Any]] = []
_LRU_POS: OrderedDict[tuple[str, str], tuple[list[int], list[str]]] = OrderedDict()
_LRU_CAP = 12
_LAST_DB_WARNING: str | None = None


def get_storage_warning() -> str | None:
    return _LAST_DB_WARNING


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _seed_memory() -> None:
    with _LOCK:
        if _MEM_CORRIDORS:
            return
        for item in DEMO_CORRIDORS:
            cid = item["corridor_id"]
            pos = list(item["positions"])
            _MEM_CORRIDORS[cid] = {
                "corridor_id": cid,
                "name": item["name"],
                "category": item["category"],
                "infra_type": item.get("infra_type", "EV Chargers"),
                "description": item["description"],
                "unit": item.get("unit", "km"),
                "k_units": item["k_units"],
                "lo": item.get("lo"),
                "hi": item.get("hi"),
                "candidate_count": len(pos),
                "min_pos": min(pos) if pos else 0,
                "max_pos": max(pos) if pos else 0,
                "span": (max(pos) - min(pos)) if len(pos) >= 2 else 0,
                "source": "demo",
                "created_at": _now_iso(),
            }
            _MEM_POS[cid] = (pos, list(item.get("labels", [])))


_seed_memory()


def _try_db():
    global _LAST_DB_WARNING
    settings = load_settings()
    try:
        db = get_database()
        ensure_schema(db)
        _LAST_DB_WARNING = None
        return db
    except Exception as exc:  # noqa: BLE001
        _LAST_DB_WARNING = (
            f"MongoDB configured but unreachable — using temporary memory fallback: {str(exc)[:140]}"
            if settings.mongodb_uri
            else None
        )
        return None


def list_corridors() -> tuple[list[dict[str, Any]], str]:
    db = _try_db()
    if db is not None:
        docs = list(db["corridors"].find({}, {"_id": 0}).sort("created_at", -1))
        if not docs:
            seed_demo_corridors()
            docs = list(db["corridors"].find({}, {"_id": 0}).sort("created_at", -1))
        return docs, "mongo"
    _seed_memory()
    with _LOCK:
        return list(_MEM_CORRIDORS.values()), "memory"


def get_corridor(corridor_id: str) -> tuple[dict[str, Any] | None, list[int], list[str]]:
    db = _try_db()
    if db is not None:
        meta = db["corridors"].find_one({"corridor_id": corridor_id}, {"_id": 0})
        if meta:
            key = (db.name, corridor_id)
            with _LOCK:
                if key in _LRU_POS:
                    _LRU_POS.move_to_end(key)
                    return meta, _LRU_POS[key][0], _LRU_POS[key][1]
            rows = list(db["positions"].find({"corridor_id": corridor_id}, {"_id": 0, "coord": 1, "label": 1}).sort("seq", 1))
            pos = [int(r["coord"]) for r in rows]
            lbls = [str(r.get("label") or f"km {pos[i]}") for i, r in enumerate(rows)]
            with _LOCK:
                _LRU_POS[key] = (pos, lbls)
                if len(_LRU_POS) > _LRU_CAP:
                    _LRU_POS.popitem(last=False)
            return meta, pos, lbls
    _seed_memory()
    with _LOCK:
        meta = _MEM_CORRIDORS.get(corridor_id)
        if not meta:
            return None, [], []
        pos, lbls = _MEM_POS[corridor_id]
        return meta, list(pos), list(lbls)


def save_corridor(
    *,
    name: str,
    positions: list[int],
    k_units: int,
    labels: list[str] | None = None,
    category: str = "Custom",
    infra_type: str = "EV Chargers",
    description: str = "",
    unit: str = "km",
    lo: int | None = None,
    hi: int | None = None,
    source: str = "inline",
    corridor_id: str | None = None,
) -> tuple[dict[str, Any], str]:
    cid = corridor_id or f"cr-{uuid.uuid4().hex[:8]}"
    lbls = list(labels) if labels else [f"{unit} {p}" for p in positions]
    meta = {
        "corridor_id": cid,
        "name": name,
        "category": category,
        "infra_type": infra_type,
        "description": description,
        "unit": unit,
        "k_units": int(k_units),
        "lo": lo,
        "hi": hi,
        "candidate_count": len(positions),
        "min_pos": min(positions) if positions else 0,
        "max_pos": max(positions) if positions else 0,
        "span": (max(positions) - min(positions)) if len(positions) >= 2 else 0,
        "source": source,
        "created_at": _now_iso(),
    }
    db = _try_db()
    if db is not None:
        db["corridors"].replace_one({"corridor_id": cid}, meta, upsert=True)
        db["positions"].delete_many({"corridor_id": cid})
        chunk = 5000
        for start in range(0, len(positions), chunk):
            batch = [
                {"corridor_id": cid, "seq": i, "coord": int(positions[i]), "label": lbls[i] if i < len(lbls) else f"Stop #{i + 1}"}
                for i in range(start, min(len(positions), start + chunk))
            ]
            if batch:
                db["positions"].insert_many(batch)
        with _LOCK:
            _LRU_POS.pop((db.name, cid), None)
        return meta, "mongo"
    with _LOCK:
        _MEM_CORRIDORS[cid] = meta
        _MEM_POS[cid] = (list(positions), lbls)
    return meta, "memory"


def seed_demo_corridors() -> tuple[int, str]:
    db = _try_db()
    if db is not None:
        ensure_schema(db, force=True)
        for item in DEMO_CORRIDORS:
            save_corridor(
                corridor_id=item["corridor_id"],
                name=item["name"],
                positions=list(item["positions"]),
                k_units=item["k_units"],
                labels=list(item.get("labels", [])),
                category=item["category"],
                infra_type=item.get("infra_type", "EV Chargers"),
                description=item["description"],
                unit=item.get("unit", "km"),
                lo=item.get("lo"),
                hi=item.get("hi"),
                source="demo",
            )
        return len(DEMO_CORRIDORS), "mongo"
    _seed_memory()
    return len(DEMO_CORRIDORS), "memory"


def delete_corridor(corridor_id: str) -> bool:
    db = _try_db()
    if db is not None:
        res = db["corridors"].delete_one({"corridor_id": corridor_id})
        db["positions"].delete_many({"corridor_id": corridor_id})
        with _LOCK:
            _LRU_POS.pop((db.name, corridor_id), None)
        return res.deleted_count > 0
    with _LOCK:
        existed = corridor_id in _MEM_CORRIDORS
        _MEM_CORRIDORS.pop(corridor_id, None)
        _MEM_POS.pop(corridor_id, None)
        return existed


def save_run(name: str, result_dict: dict[str, Any]) -> dict[str, Any]:
    run_id = f"run-{uuid.uuid4().hex[:8]}"
    solve = result_dict.get("solve") or {}
    lin = result_dict.get("linear_compare") or {}
    pl = result_dict.get("placement") or {}
    opt_calls = solve.get("feasible_calls", 0) or 0
    lin_calls = lin.get("feasible_calls") if lin else None
    cut_pct = (
        round(((lin_calls - opt_calls) / lin_calls) * 100.0, 2)
        if (lin_calls and lin_calls > 0 and opt_calls >= 0 and lin.get("status") != "CAPPED" and solve.get("algorithm") != "linear_max")
        else None
    )
    doc = {
        "run_id": run_id,
        "name": name,
        "algorithm": result_dict.get("algorithm"),
        "status": result_dict.get("status"),
        "unit": result_dict.get("unit", "km"),
        "candidate_count": result_dict.get("candidate_count"),
        "k_units": result_dict.get("k_units"),
        "span": result_dict.get("span"),
        "optimal_spacing": result_dict.get("optimal_spacing"),
        "naive_equal_spacing": result_dict.get("naive_equal_spacing"),
        "coverage_pct": pl.get("span_coverage_pct"),
        "feasible_calls": opt_calls,
        "total_solve_ms": solve.get("total_solve_ms", 0.0),
        "p95_check_ms": solve.get("p95_check_ms", 0.0),
        "min_check_ms": solve.get("min_check_ms", 0.0),
        "max_check_ms": solve.get("max_check_ms", 0.0),
        "solves_per_sec": solve.get("solves_per_sec", 0.0),
        "peak_mem_kb": solve.get("peak_mem_kb"),
        "check_reduction_pct": cut_pct,
        "linear_calls": lin_calls,
        "linear_status": lin.get("status") if lin else None,
        "created_at": _now_iso(),
        "result": result_dict,
    }
    db = _try_db()
    if db is not None:
        db["optimization_runs"].insert_one({**doc})
    else:
        with _LOCK:
            _MEM_RUNS.insert(0, doc)
            if len(_MEM_RUNS) > 100:
                _MEM_RUNS.pop()
    return {k: v for k, v in doc.items() if k != "result"}


def list_runs(limit: int = 50) -> tuple[list[dict[str, Any]], str]:
    db = _try_db()
    if db is not None:
        docs = list(db["optimization_runs"].find({}, {"_id": 0, "result": 0}).sort("created_at", -1).limit(limit))
        return docs, "mongo"
    with _LOCK:
        return [{k: v for k, v in r.items() if k != "result"} for r in _MEM_RUNS[:limit]], "memory"


def get_run(run_id: str) -> dict[str, Any] | None:
    db = _try_db()
    if db is not None:
        return db["optimization_runs"].find_one({"run_id": run_id}, {"_id": 0})
    with _LOCK:
        return next((r for r in _MEM_RUNS if r["run_id"] == run_id), None)


def delete_run(run_id: str) -> bool:
    db = _try_db()
    if db is not None:
        return db["optimization_runs"].delete_one({"run_id": run_id}).deleted_count > 0
    with _LOCK:
        before = len(_MEM_RUNS)
        _MEM_RUNS[:] = [r for r in _MEM_RUNS if r["run_id"] != run_id]
        return len(_MEM_RUNS) < before


def get_analytics(*, range_filter: str = "all", status_filter: str = "all") -> dict[str, Any]:
    now = datetime.now(timezone.utc)
    db = _try_db()
    if db is not None:
        match: dict[str, Any] = {}
        if status_filter != "all":
            match["status"] = status_filter
        if range_filter in {"today", "7d", "30d"}:
            days = 1 if range_filter == "today" else 7 if range_filter == "7d" else 30
            match["created_at"] = {"$gte": (now - timedelta(days=days)).isoformat()}
        pipeline = [
            {"$match": match},
            {
                "$facet": {
                    "summary": [
                        {
                            "$group": {
                                "_id": None,
                                "total_runs": {"$sum": 1},
                                "optimal_runs": {"$sum": {"$cond": [{"$eq": ["$status", "OPTIMAL"]}, 1, 0]}},
                                "infeasible_runs": {"$sum": {"$cond": [{"$eq": ["$status", "INFEASIBLE"]}, 1, 0]}},
                                "avg_checks": {"$avg": "$feasible_calls"},
                                "avg_solve_ms": {"$avg": "$total_solve_ms"},
                                "avg_p95_ms": {"$avg": "$p95_check_ms"},
                                "avg_peak_mem_kb": {"$avg": "$peak_mem_kb"},
                                "avg_check_reduction_pct": {"$avg": "$check_reduction_pct"},
                                "avg_coverage_pct": {"$avg": {"$cond": [{"$eq": ["$status", "OPTIMAL"]}, "$coverage_pct", None]}},
                            }
                        }
                    ],
                    "by_algorithm": [
                        {
                            "$group": {
                                "_id": "$algorithm",
                                "count": {"$sum": 1},
                                "avg_checks": {"$avg": "$feasible_calls"},
                                "avg_ms": {"$avg": "$total_solve_ms"},
                                "avg_p95_ms": {"$avg": "$p95_check_ms"},
                                "avg_peak_mem_kb": {"$avg": "$peak_mem_kb"},
                            }
                        },
                        {"$sort": {"count": -1}},
                    ],
                    "outcomes": [{"$group": {"_id": "$status", "count": {"$sum": 1}}}],
                    "size_buckets": [
                        {
                            "$bucket": {
                                "groupBy": "$candidate_count",
                                "boundaries": [0, 11, 51, 501],
                                "default": ">500",
                                "output": {"count": {"$sum": 1}},
                            }
                        }
                    ],
                    "runs": [{"$sort": {"created_at": -1}}, {"$limit": 100}, {"$project": {"_id": 0, "result": 0}}],
                }
            },
        ]
        facet = next(iter(db["optimization_runs"].aggregate(pipeline)), {})
        s = (facet.get("summary") or [{}])[0]
        outcomes = {row["_id"] or "OTHER": row["count"] for row in (facet.get("outcomes") or [])}
        bucket_map = {"<=10": 0, "11-50": 0, "51-500": 0, ">500": 0}
        for b in facet.get("size_buckets") or []:
            bid = b["_id"]
            key = "<=10" if bid == 0 else "11-50" if bid == 11 else "51-500" if bid == 51 else ">500"
            bucket_map[key] += b["count"]
        by_algo = [
            {
                "algorithm": row["_id"] or "unknown",
                "count": int(row["count"]),
                "avg_checks": round(float(row.get("avg_checks") or 0.0), 2),
                "avg_ms": round(float(row.get("avg_ms") or 0.0), 3),
                "avg_p95_ms": round(float(row.get("avg_p95_ms") or 0.0), 4),
                "avg_peak_mem_kb": round(float(row["avg_peak_mem_kb"]), 2) if row.get("avg_peak_mem_kb") is not None else None,
            }
            for row in (facet.get("by_algorithm") or [])
        ]
        return {
            "storage_mode": "mongo",
            "total_runs": int(s.get("total_runs") or 0),
            "optimal_runs": int(s.get("optimal_runs") or 0),
            "infeasible_runs": int(s.get("infeasible_runs") or 0),
            "avg_checks": round(float(s.get("avg_checks") or 0.0), 2),
            "avg_solve_ms": round(float(s.get("avg_solve_ms") or 0.0), 2),
            "avg_p95_ms": round(float(s.get("avg_p95_ms") or 0.0), 4),
            "avg_peak_mem_kb": round(float(s["avg_peak_mem_kb"]), 2) if s.get("avg_peak_mem_kb") is not None else None,
            "avg_check_reduction_pct": round(float(s["avg_check_reduction_pct"]), 2) if s.get("avg_check_reduction_pct") is not None else None,
            "avg_coverage_pct": round(float(s.get("avg_coverage_pct") or 0.0), 1),
            "by_algorithm": by_algo,
            "outcomes": outcomes,
            "size_buckets": bucket_map,
            "runs": facet.get("runs") or [],
        }

    runs, mode = list_runs(limit=500)
    filtered = []
    for r in runs:
        if status_filter != "all" and r.get("status") != status_filter:
            continue
        if range_filter in {"today", "7d", "30d"} and r.get("created_at"):
            try:
                days_ago = (now - datetime.fromisoformat(r["created_at"].replace("Z", "+00:00"))).total_seconds() / 86400.0
                if (range_filter == "today" and days_ago > 1) or (range_filter == "7d" and days_ago > 7) or (range_filter == "30d" and days_ago > 30):
                    continue
            except ValueError:
                pass
        filtered.append(r)
    buckets = {"<=10": 0, "11-50": 0, "51-500": 0, ">500": 0}
    outcomes: dict[str, int] = {}
    for r in filtered:
        c = int(r.get("candidate_count") or 0)
        buckets["<=10" if c <= 10 else "11-50" if c <= 50 else "51-500" if c <= 500 else ">500"] += 1
        st = r.get("status") or "OTHER"
        outcomes[st] = outcomes.get(st, 0) + 1
    total = len(filtered)
    opt_runs = [r for r in filtered if r["status"] == "OPTIMAL"]
    covs = [r["coverage_pct"] for r in opt_runs if r.get("coverage_pct") is not None]
    mems = [r["peak_mem_kb"] for r in filtered if r.get("peak_mem_kb") is not None]
    cuts = [r["check_reduction_pct"] for r in filtered if r.get("check_reduction_pct") is not None]
    algo_groups: dict[str, list[dict[str, Any]]] = {}
    for r in filtered:
        algo_groups.setdefault(r.get("algorithm") or "unknown", []).append(r)
    by_algo = []
    for a_name, grp in sorted(algo_groups.items(), key=lambda kv: -len(kv[1])):
        g_mems = [x["peak_mem_kb"] for x in grp if x.get("peak_mem_kb") is not None]
        by_algo.append(
            {
                "algorithm": a_name,
                "count": len(grp),
                "avg_checks": round(sum(x.get("feasible_calls", 0) for x in grp) / len(grp), 2),
                "avg_ms": round(sum(x.get("total_solve_ms", 0.0) for x in grp) / len(grp), 3),
                "avg_p95_ms": round(sum(x.get("p95_check_ms", 0.0) for x in grp) / len(grp), 4),
                "avg_peak_mem_kb": round(sum(g_mems) / len(g_mems), 2) if g_mems else None,
            }
        )
    return {
        "storage_mode": mode,
        "total_runs": total,
        "optimal_runs": len(opt_runs),
        "infeasible_runs": sum(1 for r in filtered if r["status"] == "INFEASIBLE"),
        "avg_checks": round(sum(r.get("feasible_calls", 0) for r in filtered) / total, 2) if total else 0.0,
        "avg_solve_ms": round(sum(r.get("total_solve_ms", 0.0) for r in filtered) / total, 2) if total else 0.0,
        "avg_p95_ms": round(sum(r.get("p95_check_ms", 0.0) for r in filtered) / total, 4) if total else 0.0,
        "avg_peak_mem_kb": round(sum(mems) / len(mems), 2) if mems else None,
        "avg_check_reduction_pct": round(sum(cuts) / len(cuts), 2) if cuts else None,
        "avg_coverage_pct": round(sum(covs) / len(covs), 1) if covs else 0.0,
        "by_algorithm": by_algo,
        "outcomes": outcomes,
        "size_buckets": buckets,
        "runs": filtered,
    }
