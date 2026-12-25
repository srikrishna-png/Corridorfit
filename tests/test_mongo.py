"""Isolated MongoDB test for CorridorFit (auto-skips if MONGODB_URI is unset)."""

from __future__ import annotations

import pytest
from pymongo.errors import WriteError
from backend.db.connection import ensure_schema, get_database, ping_database


def test_mongo_corridor_schema_if_configured():
    if not ping_database()["connected"]:
        pytest.skip("MongoDB not configured/reachable in this environment.")
    db = get_database(db_name="corridorfit_test_isolated")
    try:
        ensure_schema(db, force=True)
        with pytest.raises(WriteError):
            db["positions"].insert_one({"corridor_id": "bad", "seq": 0, "coord": -10})
        db["positions"].insert_one({"corridor_id": "ok", "seq": 0, "coord": 20, "label": "km 20"})
        assert db["positions"].count_documents({"corridor_id": "ok"}) == 1
    finally:
        db.client.drop_database("corridorfit_test_isolated")
