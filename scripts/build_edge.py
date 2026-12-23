#!/usr/bin/env python3
"""Build the public-data alpha research artifact (static/data/edge.json).

Usage:
    uv run python scripts/build_edge.py            # use cached raw panel
    uv run python scripts/build_edge.py --refresh  # re-fetch public APIs
    uv run python scripts/build_edge.py --limit 200 --refresh

Public endpoints (no keys): Polymarket Gamma API + Data API prices-history.
Only NumPy is used for modelling; the Flask runtime only serves the JSON.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from quant.pipeline import ARTIFACT_PATH, build_artifact  # noqa: E402


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--refresh", action="store_true", help="Re-fetch public market data")
    parser.add_argument("--limit", type=int, default=None, help="Max resolved markets to ingest")
    parser.add_argument("--output", type=Path, default=ARTIFACT_PATH, help="Artifact output path")
    args = parser.parse_args()

    artifact = build_artifact(refresh=args.refresh, market_limit=args.limit, artifact_path=args.output)
    meta = artifact["meta"]
    head = artifact["headline"]
    print("\n── Alpha Engine summary ──")
    print(f"Markets: {meta['n_markets']}  |  Point-in-time obs: {meta['n_observations']}  |  OOS obs: {meta['n_oos_observations']}")
    print(f"Brier: market {head['brier_market']:.4f} → model {head['brier_model']:.4f} (skill {head['brier_skill']:+.2%})")
    print(f"AUC: {head['auc_model']:.3f}  |  ECE: {head['ece_model']:.3f}  |  DSR: {head['dsr']:.3f}")
    print(f"OOS strategy: {head['total_return']:+.2%} over {head['n_trades']} trades, Sharpe {head['sharpe']}, MaxDD {head['max_drawdown']:.2%}")
    print(f"Artifact: {args.output}")


if __name__ == "__main__":
    main()
