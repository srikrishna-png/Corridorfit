"""FastAPI entrypoint for CorridorFit (zero Docker, GZip, CORS dev support)."""

from __future__ import annotations

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware

from .api.routes import router


def create_app() -> FastAPI:
    app = FastAPI(
        title="CorridorFit API — Corridor Infrastructure Spacing",
        description="ThresholdFit Option 3: Flipped Binary Search on Answer (max-min greedy placement).",
        version="1.0.0",
    )
    app.add_middleware(GZipMiddleware, minimum_size=500)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["http://127.0.0.1:5173", "http://localhost:5173"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    app.include_router(router)
    return app


app = create_app()
