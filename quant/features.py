"""Point-in-time feature engineering for resolved prediction markets."""
from __future__ import annotations

import bisect
import math
from datetime import datetime, timezone
from typing import Any

import numpy as np

FEATURE_NAMES: list[str] = [
    "price",
    "logit_price",
    "price_curvature",
    "abs_deviation",
    "log_days",
    "momentum_7d",
    "momentum_30d",
    "volatility_14d",
    "range_14d",
    "velocity_7d",
    "longshot_flag",
    "favorite_flag",
    "price_x_logdays",
    "momentum_x_longshot",
]

FEATURE_LABELS: dict[str, str] = {
    "price": "Market implied probability",
    "logit_price": "Log-odds transform ln(p/(1−p))",
    "price_curvature": "Price extremeness (p−0.5)²",
    "abs_deviation": "|p−0.5| absolute dislocation",
    "log_days": "log(1 + days to expiry)",
    "momentum_7d": "7-day price momentum",
    "momentum_30d": "30-day price momentum",
    "volatility_14d": "14-day realized volatility",
    "range_14d": "14-day price range",
    "velocity_7d": "7-day drift velocity",
    "longshot_flag": "Longshot indicator p < 0.10",
    "favorite_flag": "Heavy favorite indicator p > 0.90",
    "price_x_logdays": "Log-odds × horizon interaction",
    "momentum_x_longshot": "Momentum × longshot interaction",
}

# Target snapshot horizons (days before scheduled close). Each market yields up
# to five point-in-time rows; walk-forward folds are grouped by resolution date.
HORIZONS = (30, 14, 7, 3, 1)

CATEGORY_KEYWORDS: list[tuple[str, tuple[str, ...]]] = [
    (
        "Sports",
        (
            "nba", "nfl", "mlb", "nhl", "ufc", "boxing", "soccer", "football",
            "basketball", "baseball", "tennis", "golf", "olympic", "cup",
            "championship", "finals", "playoff", "match", "game", "league",
            "premier", "la liga", "serie a", "formula", "f1", "cricket",
            "world series", "super bowl", "stanley", "ballon", "mvp",
            "wimbledon", "us open", "french open", "australian open",
            "grand prix", "champions league", "europa league", "ipl",
            "lakers", "celtics", "yankees", "dodgers", "chiefs", "eagles",
            "cowboys", "arsenal", "chelsea", "liverpool", "barcelona",
            "real madrid", "bayern", "juventus", "psg", "inter milan",
            "ac milan", "aston villa", "manchester", "tottenham", "nascar",
            "pga", "world cup", "ballon d'or", "heisman", "draft",
        ),
    ),
    (
        "Crypto",
        (
            "bitcoin", "btc", "ethereum", "eth", "solana", "xrp", "doge",
            "crypto", "coin", "token", "binance", "stablecoin", "blockchain",
        ),
    ),
    (
        "Macro & Policy",
        (
            "fed ", "federal reserve", "interest rate", "rate cut", "rate hike",
            "cpi", "inflation", "gdp", "recession", "unemployment", "jobs",
            "payroll", "tariff", "treasury", "yield", "s&p", "nasdaq",
            "government shutdown", "debt ceiling", "recession", "powell",
        ),
    ),
    (
        "Politics",
        (
            "election", "president", "senate", "congress", "governor",
            "minister", "parliament", "trump", "biden", "harris", "republican",
            "democrat", "vote", "nominee", "impeach", "war", "ceasefire",
            "ukraine", "russia", "israel", "iran", "china", "zelensky",
            "putin", "netanyahu", "geopolit",
        ),
    ),
    (
        "Culture & Tech",
        (
            "oscar", "movie", "film", "album", "song", "grammy", "emmy",
            "celebrity", "tiktok", "youtube", "twitter", "instagram",
            "openai", "gpt", "spacex", "starship", "launch", "satellite",
            "hurricane", "weather", "temperature", "snow", "ai ", "box office",
            "nobel", "time person", "netflix", "stranger things", "tesla",
            "robotaxi", "apple", "google", "microsoft", "nvidia", "amazon",
            "meta ", "earnings", "ipo", "video game", "gta", "nintendo",
            "playstation", "xbox", "year in search", "most popular",
        ),
    ),
]


def classify_category(question: str) -> str:
    q = f" {question.lower()} "
    for label, keywords in CATEGORY_KEYWORDS:
        if any(k in q for k in keywords):
            return label
    return "Other"


def _clip(value: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, value))


def _sigmoid_odds(price: float) -> float:
    p = _clip(price, 0.002, 0.998)
    return math.log(p / (1.0 - p))


def build_snapshot_row(
    market: dict[str, Any],
    history: list[dict[str, Any]],
    snapshot_idx: int,
    horizon: int,
) -> dict[str, Any] | None:
    snap = history[snapshot_idx]
    ts = int(snap["timestamp"])
    end_ts = int(market["end_ts"])
    price = float(snap["price"])
    if not (0.01 < price < 0.99):
        return None
    days_to_close = max((end_ts - ts) / 86400.0, 0.25)

    def lag_price(days: float) -> float:
        cutoff = ts - int(days * 86400)
        idx = bisect.bisect_right([p["timestamp"] for p in history], cutoff) - 1
        if idx >= 0:
            return float(history[idx]["price"])
        return float(history[0]["price"])

    window_start = ts - 14 * 86400
    window = [float(p["price"]) for p in history if window_start <= p["timestamp"] <= ts]
    if len(window) >= 3:
        diffs = np.diff(np.asarray(window, dtype=float))
        vol = float(np.std(diffs))
        rng = float(np.max(window) - np.min(window))
    else:
        vol, rng = 0.02, 0.05

    p7 = lag_price(7)
    p30 = lag_price(30)
    mom7 = _clip(price - p7, -1.0, 1.0)
    mom30 = _clip(price - p30, -1.0, 1.0)
    logit = _sigmoid_odds(price)
    longshot = 1.0 if price < 0.10 else 0.0
    favorite = 1.0 if price > 0.90 else 0.0

    feats = {
        "price": price,
        "logit_price": logit,
        "price_curvature": (price - 0.5) ** 2,
        "abs_deviation": abs(price - 0.5),
        "log_days": math.log1p(days_to_close),
        "momentum_7d": mom7,
        "momentum_30d": mom30,
        "volatility_14d": _clip(vol, 0.0, 0.5),
        "range_14d": _clip(rng, 0.0, 1.0),
        "velocity_7d": mom7 / 7.0,
        "longshot_flag": longshot,
        "favorite_flag": favorite,
        "price_x_logdays": logit * math.log1p(days_to_close),
        "momentum_x_longshot": mom7 * longshot,
    }
    return {
        "market_id": str(market["id"]),
        "question": market["question"],
        "category": classify_category(market["question"]),
        "end_ts": end_ts,
        "end_date": market.get("end_date") or datetime.fromtimestamp(end_ts, timezone.utc).strftime("%Y-%m-%d"),
        "snapshot_ts": ts,
        "horizon": horizon,
        "label": int(market["label"]),
        "market_price": price,
        "volume": float(market.get("volume") or 0.0),
        "spread": float(market.get("spread") or 0.01),
        "features": feats,
    }


def _snapshot_index_for_horizon(
    history: list[dict[str, Any]], end_ts: int, horizon: int
) -> int | None:
    """Last observation at or before (close − horizon days), with no stale gap."""
    cutoff = end_ts - horizon * 86400
    timestamps = [p["timestamp"] for p in history]
    idx = bisect.bisect_right(timestamps, cutoff) - 1
    if idx < 0:
        return None
    if cutoff - int(history[idx]["timestamp"]) > 3 * 86400:
        return None
    # require at least one prior observation to form momentum/window features
    if idx < 1:
        return None
    # never use a resolution print (resolution_seconds == 0 at 0/1)
    if history[idx].get("resolution_seconds") == 0 and history[idx]["price"] in (0.0, 1.0):
        return None
    return idx


def build_panel(markets: list[dict[str, Any]]) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    skipped = 0
    for market in markets:
        end_ts = int(market["end_ts"])
        # Strict point-in-time cut: drop anything stamped after scheduled close
        # (some Gamma resolution prints extend beyond endDate).
        history = [
            p for p in market.get("price_history", [])
            if int(p["timestamp"]) <= end_ts and 0.0 <= float(p["price"]) <= 1.0
        ]
        history.sort(key=lambda p: int(p["timestamp"]))
        if len(history) < 4:
            skipped += 1
            continue
        added = 0
        for horizon in HORIZONS:
            idx = _snapshot_index_for_horizon(history, end_ts, horizon)
            if idx is None:
                continue
            row = build_snapshot_row(market, history, idx, horizon)
            if row is not None:
                rows.append(row)
                added += 1
        if added == 0:
            skipped += 1

    rows.sort(key=lambda r: (r["end_ts"], r["market_id"], r["horizon"]))
    dates = [r["end_date"] for r in rows]
    summary = {
        "n_markets_raw": len(markets),
        "n_markets": len({r["market_id"] for r in rows}),
        "n_observations": len(rows),
        "n_snapshots_per_market": round(len(rows) / max(len({r["market_id"] for r in rows}), 1), 2),
        "n_skipped": skipped,
        "date_start": min(dates) if dates else None,
        "date_end": max(dates) if dates else None,
        "feature_names": FEATURE_NAMES,
    }
    return rows, summary


def matrix_from_rows(rows: list[dict[str, Any]]) -> np.ndarray:
    return np.asarray(
        [[float(r["features"][name]) for name in FEATURE_NAMES] for r in rows],
        dtype=float,
    )


def labels_from_rows(rows: list[dict[str, Any]]) -> np.ndarray:
    return np.asarray([int(r["label"]) for r in rows], dtype=float)
