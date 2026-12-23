"""Public-data adapters (Polymarket Gamma + Data API).

Nothing in this module is required at request time. The CLI build script
fetches public data, caches the raw payloads under ``.cache/public`` and
writes a compact, committable research artifact to ``static/data/edge.json``.
"""
from __future__ import annotations

import json
import math
import os
import random
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterable

BASE_DIR = Path(__file__).resolve().parent.parent
CACHE_DIR = BASE_DIR / ".cache" / "public"

GAMMA_MARKETS_URL = "https://gamma-api.polymarket.com/markets"
PRICES_HISTORY_URL = "https://data-api.polymarket.com/v2/prices-history"

DEFAULT_MARKET_LIMIT = int(os.environ.get("EDGE_MARKET_LIMIT", "900"))
GAMMA_PAGE_SIZE = 100
MAX_GAMMA_PAGES = 36
MAX_MARKETS_PER_EVENT = 2
USER_AGENT = "PredictView-AlphaLab/1.0 (public research; contact: local)"


def _get_json(url: str, timeout: int = 30, retries: int = 3) -> Any:
    last_err: Exception | None = None
    for attempt in range(retries):
        try:
            req = urllib.request.Request(
                url,
                headers={
                    "User-Agent": USER_AGENT,
                    "Accept": "application/json",
                },
            )
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except Exception as exc:  # noqa: BLE001 - transient network errors
            last_err = exc
            time.sleep(0.6 * (attempt + 1))
    raise RuntimeError(f"GET {url} failed: {last_err}")


def _parse_list(value: Any) -> list[Any]:
    if isinstance(value, list):
        return value
    if isinstance(value, str):
        try:
            parsed = json.loads(value)
            return parsed if isinstance(parsed, list) else []
        except json.JSONDecodeError:
            return []
    return []


def _iso_to_epoch(value: str | None) -> int | None:
    if not value:
        return None
    try:
        cleaned = value.replace("Z", "+00:00")
        if " " in cleaned and "+" not in cleaned:
            cleaned = cleaned.replace(" ", "T") + "+00:00"
        if "+" not in cleaned and cleaned.endswith("00:00"):
            cleaned = cleaned + "+00:00"
        dt = datetime.fromisoformat(cleaned)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return int(dt.timestamp())
    except Exception:  # noqa: BLE001
        return None


def fetch_gamma_universe(limit: int = DEFAULT_MARKET_LIMIT) -> list[dict[str, Any]]:
    """Pull top closed binary markets from Gamma, then deterministically sample.

    We keep the highest-volume cohort plus a seeded spread across the rest of
    the top ~1,200 so the panel isn't only mega-elections / championship games.
    """
    candidates: list[dict[str, Any]] = []
    seen: set[str] = set()
    for page in range(MAX_GAMMA_PAGES):
        url = (
            f"{GAMMA_MARKETS_URL}?limit={GAMMA_PAGE_SIZE}&closed=true"
            f"&order=volumeNum&ascending=false&offset={page * GAMMA_PAGE_SIZE}"
        )
        try:
            rows = _get_json(url)
        except RuntimeError:
            break
        if not isinstance(rows, list) or not rows:
            break
        for m in rows:
            mid = str(m.get("id"))
            if mid in seen:
                continue
            outcomes = [str(x).strip().lower() for x in _parse_list(m.get("outcomes"))]
            prices = _parse_list(m.get("outcomePrices"))
            tokens = _parse_list(m.get("clobTokenIds"))
            if outcomes != ["yes", "no"] or len(tokens) < 1:
                continue
            if len(prices) != 2 or not all(str(p) in ("0", "0.0", "1", "1.0") for p in prices):
                continue
            end_ts = _iso_to_epoch(m.get("endDate"))
            if not end_ts or end_ts > time.time():
                continue
            try:
                volume = float(m.get("volumeNum") or m.get("volume") or 0)
            except (TypeError, ValueError):
                volume = 0.0
            if volume < 50_000:
                continue
            label = 1 if float(prices[0]) >= 0.5 else 0
            try:
                spread = float(m.get("spread") or 0.01)
            except (TypeError, ValueError):
                spread = 0.01
            events = m.get("events") or []
            event_id = str(events[0].get("id")) if events and isinstance(events[0], dict) else mid
            seen.add(mid)
            candidates.append(
                {
                    "id": mid,
                    "event_id": event_id,
                    "question": str(m.get("question") or "").strip(),
                    "slug": m.get("slug") or "",
                    "end_ts": end_ts,
                    "end_date": str(m.get("endDate") or "")[:10],
                    "start_ts": _iso_to_epoch(m.get("startDate")) or end_ts,
                    "volume": volume,
                    "spread": min(max(spread, 0.001), 0.15),
                    "label": label,
                    "yes_token": str(tokens[0]),
                    "source": "polymarket_gamma",
                }
            )
        if len(rows) < GAMMA_PAGE_SIZE:
            break

    if len(candidates) <= limit:
        selected = candidates
    else:
        # Collapse correlated multi-outcome ladders: keep at most 2 liquid
        # markets per event so one election doesn't dominate the panel.
        by_event: dict[str, list[dict[str, Any]]] = {}
        for cand in candidates:
            by_event.setdefault(cand["event_id"], []).append(cand)
        deduped: list[dict[str, Any]] = []
        for group in by_event.values():
            group.sort(key=lambda c: c["volume"], reverse=True)
            deduped.extend(group[:MAX_MARKETS_PER_EVENT])
        deduped.sort(key=lambda c: c["volume"], reverse=True)

        top_n = min(70, limit // 3)
        rng = random.Random(20260623)
        pool = [c for c in deduped[top_n:] if c["volume"] >= 100_000]
        sampled = rng.sample(pool, min(limit - top_n, len(pool)))
        selected = deduped[:top_n] + sampled
        selected.sort(key=lambda c: c["volume"], reverse=True)
        print(
            f"[sources] event-dedupe: {len(candidates)} → {len(deduped)} markets "
            f"across {len(by_event)} events"
        )

    print(f"[sources] Gamma universe: {len(candidates)} eligible, selected {len(selected)}")
    return selected


def _fetch_history(market: dict[str, Any]) -> dict[str, Any] | None:
    url = (
        f"{PRICES_HISTORY_URL}?tokenId={market['yes_token']}"
        "&interval=max&bucketSeconds=86400"
    )
    try:
        payload = _get_json(url, timeout=25)
    except RuntimeError:
        return None
    data = payload.get("data") if isinstance(payload, dict) else None
    if not isinstance(data, list) or len(data) < 5:
        return None
    history = []
    for point in data:
        try:
            ts = int(point["timestamp"])
            price = float(point["price"])
        except (KeyError, TypeError, ValueError):
            continue
        if not math.isfinite(price) or not (0.0 <= price <= 1.0):
            continue
        history.append(
            {
                "timestamp": ts,
                "price": round(price, 5),
                "resolution_seconds": int(point.get("resolution_seconds") or 0),
            }
        )
    history.sort(key=lambda p: p["timestamp"])
    if len(history) < 5:
        return None
    out = dict(market)
    out["price_history"] = history
    return out


def fetch_public_markets(
    limit: int = DEFAULT_MARKET_LIMIT,
    refresh: bool = False,
    cache_path: Path | None = None,
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """Return resolved markets + daily price history, using the on-disk cache."""
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    cache_path = cache_path or (CACHE_DIR / "polymarket_raw.json")
    if cache_path.exists() and not refresh:
        cached = json.loads(cache_path.read_text())
        markets = cached.get("markets", [])
        if markets:
            print(f"[sources] loaded {len(markets)} cached markets from {cache_path}")
            return markets, cached.get("provenance", {})

    universe = fetch_gamma_universe(limit)
    fetched: list[dict[str, Any]] = []
    errors = 0
    with ThreadPoolExecutor(max_workers=8) as pool:
        futures = {pool.submit(_fetch_history, m): m for m in universe}
        for i, fut in enumerate(as_completed(futures), 1):
            try:
                row = fut.result()
            except Exception:  # noqa: BLE001
                row = None
            if row:
                fetched.append(row)
            else:
                errors += 1
            if i % 50 == 0:
                print(f"[sources] price history {i}/{len(universe)} (kept {len(fetched)})")

    fetched.sort(key=lambda m: m["end_ts"])
    provenance = {
        "fetched_at_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "sources": [
            {
                "name": "Polymarket Gamma API",
                "endpoint": "https://gamma-api.polymarket.com/markets",
                "use": "Resolved binary market universe, final outcome, volume, spread",
            },
            {
                "name": "Polymarket Data API",
                "endpoint": "https://data-api.polymarket.com/v2/prices-history",
                "use": "Daily YES-token price history (public, unauthenticated)",
            },
        ],
        "filters": {
            "closed": True,
            "binary_outcomes": ["Yes", "No"],
            "min_volume_usd": 50_000,
            "history_min_points": 5,
            "eligible_universe": len(universe),
            "requested": limit,
            "kept": len(fetched),
            "errors": errors,
        },
    }
    cache_path.write_text(
        json.dumps({"markets": fetched, "provenance": provenance}, separators=(",", ":"))
    )
    print(f"[sources] cached {len(fetched)} markets → {cache_path}")
    return fetched, provenance
