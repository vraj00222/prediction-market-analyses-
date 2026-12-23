"""Alpha research pipeline: public data → panel → walk-forward ensemble → artifact."""
from __future__ import annotations

import json
import math
import time
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import numpy as np

from . import backtest as bt
from . import features as feat
from . import models as mdl
from .sources import DEFAULT_MARKET_LIMIT, fetch_public_markets

BASE_DIR = Path(__file__).resolve().parent.parent
ARTIFACT_PATH = BASE_DIR / "static" / "data" / "edge.json"

N_FOLDS = 5
MIN_EDGE = 0.03
KELLY_FRACTION = 0.25


def _round_list(values: Any, digits: int = 4) -> list[Any]:
    return [round(float(v), digits) for v in values]


def assign_time_folds(rows: list[dict[str, Any]], n_folds: int = N_FOLDS) -> dict[str, int]:
    """Group markets into chronological folds (same end date stays together)."""
    counts: dict[int, int] = defaultdict(int)
    market_end: dict[str, int] = {}
    for r in rows:
        market_end[r["market_id"]] = int(r["end_ts"])
    for ts in market_end.values():
        counts[ts] += 1
    total_markets = len(market_end)
    dates = sorted(counts)
    fold_of_ts: dict[int, int] = {}
    fold = 0
    cum = 0
    for ts in dates:
        threshold = (fold + 1) * total_markets / n_folds
        if cum >= threshold and fold < n_folds - 1:
            fold += 1
        fold_of_ts[ts] = fold
        cum += counts[ts]
    return {mid: fold_of_ts[ts] for mid, ts in market_end.items()}


def _inner_oof_components(
    rows: list[dict[str, Any]], feature_names: list[str], n_groups: int = 4
) -> tuple[list[np.ndarray], np.ndarray]:
    """Expanding-window inner OOF predictions for stacking (no future leakage)."""
    market_end = {}
    for r in rows:
        market_end[r["market_id"]] = int(r["end_ts"])
    ordered = sorted(market_end, key=lambda mid: (market_end[mid], mid))
    n = len(ordered)
    group_of = {mid: min(n_groups - 1, int(i * n_groups / max(n, 1))) for i, mid in enumerate(ordered)}
    comp_chunks: list[list[np.ndarray]] = [[], [], [], []]
    y_chunks: list[np.ndarray] = []

    for k in range(1, n_groups):
        train = [r for r in rows if group_of[r["market_id"]] < k]
        test = [r for r in rows if group_of[r["market_id"]] == k]
        if len(train) < 40 or len(test) < 5:
            continue
        X = feat.matrix_from_rows(train)
        y = feat.labels_from_rows(train)
        Xt = feat.matrix_from_rows(test)
        lin, gb, ml = mdl.fit_base_learners(X, y)
        p_market = np.clip(Xt[:, 0], 0.001, 0.999)
        chunk = [p_market, lin.predict_proba(Xt), gb.predict_proba(Xt), ml.predict_proba(Xt)]
        for j in range(4):
            comp_chunks[j].append(chunk[j])
        y_chunks.append(feat.labels_from_rows(test))

    if not y_chunks:
        # extremely small fold fallback: market prior only
        p_mkt = np.asarray([np.clip(float(r["market_price"]), 0.001, 0.999) for r in rows])
        return [p_mkt, p_mkt, p_mkt, p_mkt], feat.labels_from_rows(rows)
    return [np.concatenate(c) for c in comp_chunks], np.concatenate(y_chunks)


def _fit_fold_ensemble(rows: list[dict[str, Any]], feature_names: list[str]) -> mdl.EnsembleBundle:
    X = feat.matrix_from_rows(rows)
    y = feat.labels_from_rows(rows)
    oof_components, y_oof = _inner_oof_components(rows, feature_names)
    return mdl.fit_ensemble_from_oof(X, y, oof_components, y_oof, feature_names)


def _dedupe_latest(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """One executable decision per market: the snapshot closest to resolution."""
    best: dict[str, dict[str, Any]] = {}
    for r in rows:
        mid = r["market_id"]
        if mid not in best or int(r["horizon"]) < int(best[mid]["horizon"]):
            best[mid] = r
    out = sorted(best.values(), key=lambda r: (r["end_ts"], r["market_id"]))
    return out


def _price_bucket(p: float) -> str:
    if p < 0.10:
        return "0–10¢"
    if p < 0.25:
        return "10–25¢"
    if p < 0.50:
        return "25–50¢"
    if p < 0.75:
        return "50–75¢"
    if p < 0.90:
        return "75–90¢"
    return "90–100¢"


def _price_bucket_order() -> list[str]:
    return ["0–10¢", "10–25¢", "25–50¢", "50–75¢", "75–90¢", "90–100¢"]


def run_walk_forward(
    rows: list[dict[str, Any]],
    feature_names: list[str],
) -> tuple[list[dict[str, Any]], list[dict[str, Any]], dict[str, Any]]:
    fold_map = assign_time_folds(rows, N_FOLDS)
    for r in rows:
        r["_fold"] = fold_map[r["market_id"]]

    oof_rows: list[dict[str, Any]] = []
    fold_metrics: list[dict[str, Any]] = []

    for fold in range(1, N_FOLDS):
        train_rows = [r for r in rows if r["_fold"] < fold]
        test_rows = [r for r in rows if r["_fold"] == fold]
        if len(train_rows) < 60 or len(test_rows) < 5:
            continue
        t0 = time.time()
        bundle = _fit_fold_ensemble(train_rows, feature_names)
        X_test = feat.matrix_from_rows(test_rows)
        p_ens = bundle.predict_proba(X_test)
        comps = bundle.predict_components(X_test)
        y_test = feat.labels_from_rows(test_rows)
        p_mkt = np.asarray([float(r["market_price"]) for r in test_rows])

        for i, r in enumerate(test_rows):
            enriched = dict(r)
            enriched["pred_ensemble"] = round(float(p_ens[i]), 6)
            enriched["pred_logistic"] = round(float(comps[1][i]), 6)
            enriched["pred_gbdt"] = round(float(comps[2][i]), 6)
            enriched["pred_mlp"] = round(float(comps[3][i]), 6)
            enriched["pred_market"] = round(float(p_mkt[i]), 6)
            oof_rows.append(enriched)

        ensemble_metrics = mdl.binary_metrics(y_test, p_ens)
        market_metrics = mdl.binary_metrics(y_test, p_mkt)
        fold_metrics.append(
            {
                "fold": fold,
                "label": f"F{fold}",
                "date_start": min(r["end_date"] for r in test_rows),
                "date_end": max(r["end_date"] for r in test_rows),
                "train_markets": len({r["market_id"] for r in train_rows}),
                "test_markets": len({r["market_id"] for r in test_rows}),
                "train_obs": len(train_rows),
                "test_obs": len(test_rows),
                "weights": [round(w, 3) for w in bundle.weights],
                "market_brier": market_metrics["brier"],
                "model_brier": ensemble_metrics["brier"],
                "brier_skill": round(1.0 - ensemble_metrics["brier"] / max(market_metrics["brier"], 1e-9), 4),
                "auc": ensemble_metrics["auc"],
                "log_loss": ensemble_metrics["log_loss"],
                "ece": ensemble_metrics["ece"],
                "fit_seconds": round(time.time() - t0, 2),
            }
        )
        print(
            f"[pipeline] fold {fold}: train={len(train_rows)} test={len(test_rows)} "
            f"brier {market_metrics['brier']:.4f}→{ensemble_metrics['brier']:.4f} "
            f"auc={ensemble_metrics['auc']:.3f} ({time.time() - t0:.1f}s)"
        )

    if not oof_rows:
        raise RuntimeError("Walk-forward produced no out-of-sample predictions")
    return oof_rows, fold_metrics, fold_map


def _component_metrics(oof_rows: list[dict[str, Any]]) -> dict[str, dict[str, Any]]:
    y = np.asarray([r["label"] for r in oof_rows], dtype=float)
    specs = [
        ("market", "Market-Implied Baseline", "pred_market", "p_mkt = π_t (efficient-market prior)"),
        ("logistic", "Market-Anchored Ridge Logit", "pred_logistic", "logit(p)=logit(π)+βᵀz(x), ridge λ=5"),
        ("gbdt", "Residual Gradient-Boosted Trees", "pred_gbdt", "F_m = logit(π)+ν·Σ h_m(x), depth 2"),
        ("mlp", "Residual Deep MLP (8→4→1)", "pred_mlp", "logit(p)=logit(π)+MLP(z), Adam + L2"),
        ("ensemble", "Stacked Meta-Ensemble", "pred_ensemble", "σ(τ·logit(Σ w_k f_k))"),
    ]
    out: dict[str, dict[str, Any]] = {}
    for key, name, field, formula in specs:
        p = np.asarray([r[field] for r in oof_rows], dtype=float)
        metrics = mdl.binary_metrics(y, p)
        metrics["name"] = name
        metrics["formula"] = formula
        metrics["n_obs"] = len(oof_rows)
        out[key] = metrics
    return out


def build_artifact(
    refresh: bool = False,
    market_limit: int | None = None,
    artifact_path: Path | None = None,
) -> dict[str, Any]:
    started = time.time()
    markets, provenance = fetch_public_markets(
        limit=market_limit or DEFAULT_MARKET_LIMIT,
        refresh=refresh,
    )
    rows, dataset_summary = feat.build_panel(markets)
    feature_names = feat.FEATURE_NAMES
    print(
        f"[pipeline] panel: {dataset_summary['n_markets']} markets, "
        f"{dataset_summary['n_observations']} point-in-time snapshots, "
        f"{dataset_summary['date_start']} → {dataset_summary['date_end']}"
    )

    oof_rows, fold_metrics, _ = run_walk_forward(rows, feature_names)
    y_oof = np.asarray([r["label"] for r in oof_rows], dtype=float)
    p_oof = np.asarray([r["pred_ensemble"] for r in oof_rows], dtype=float)
    p_mkt_oof = np.asarray([r["pred_market"] for r in oof_rows], dtype=float)

    component_metrics = _component_metrics(oof_rows)
    ensemble_metrics = component_metrics["ensemble"]
    market_metrics = component_metrics["market"]
    brier_skill = 1.0 - ensemble_metrics["brier"] / max(market_metrics["brier"], 1e-9)
    log_loss_skill = 1.0 - ensemble_metrics["log_loss"] / max(market_metrics["log_loss"], 1e-9)

    # ── Reliability curves (all OOS snapshots) ─────────────────────────
    reliability = {
        "ensemble": mdl.reliability_bins(y_oof, p_oof, n_bins=10),
        "market": mdl.reliability_bins(y_oof, p_mkt_oof, n_bins=10),
    }

    # ── Horizon term structure ─────────────────────────────────────────
    horizon_rows = []
    for h in feat.HORIZONS:
        sub = [r for r in oof_rows if int(r["horizon"]) == h]
        if not sub:
            continue
        yh = np.asarray([r["label"] for r in sub], dtype=float)
        pe = np.asarray([r["pred_ensemble"] for r in sub], dtype=float)
        pm = np.asarray([r["pred_market"] for r in sub], dtype=float)
        horizon_rows.append(
            {
                "horizon": h,
                "n": len(sub),
                "market_brier": round(mdl.brier_score(yh, pm), 6),
                "model_brier": round(mdl.brier_score(yh, pe), 6),
                "brier_skill": round(1.0 - mdl.brier_score(yh, pe) / max(mdl.brier_score(yh, pm), 1e-9), 4),
                "auc": round(mdl.auc_score(yh, pe), 4),
                "avg_edge": round(float(np.mean(pe - pm)), 4),
            }
        )

    # ── Deployed model trained on all point-in-time observations ───────
    deployed = _fit_fold_ensemble(rows, feature_names)

    # ── Feature attribution (model-agnostic composite) ─────────────────
    logit_coef = deployed.logistic.coef_
    logit_norm = np.abs(logit_coef) / max(np.sum(np.abs(logit_coef)), 1e-9)
    gbdt_gain = deployed.gbdt.feature_importance_
    gbdt_gain = gbdt_gain / max(np.sum(gbdt_gain), 1e-9)
    w1 = deployed.mlp.W1
    mlp_norm = np.linalg.norm(w1, axis=1)
    mlp_norm = mlp_norm / max(np.sum(mlp_norm), 1e-9)
    ml_weights = np.asarray(deployed.weights[1:], dtype=float)
    if float(np.sum(ml_weights)) < 1e-8:
        ml_weights = np.full(3, 1.0 / 3.0)
    else:
        ml_weights = ml_weights / float(np.sum(ml_weights))
    composite = ml_weights[0] * logit_norm + ml_weights[1] * gbdt_gain + ml_weights[2] * mlp_norm
    composite = composite / max(float(np.sum(composite)), 1e-9)
    feature_importance = []
    for i, name in enumerate(feature_names):
        feature_importance.append(
            {
                "name": name,
                "label": feat.FEATURE_LABELS.get(name, name),
                "importance": round(float(composite[i]), 4),
                "logistic_abs": round(float(logit_norm[i]), 4),
                "logistic_coef": round(float(logit_coef[i]), 4),
                "gbdt_gain": round(float(gbdt_gain[i]), 4),
                "mlp_norm": round(float(mlp_norm[i]), 4),
            }
        )
    feature_importance.sort(key=lambda d: d["importance"], reverse=True)

    # ── Execution backtest on deduped OOS decision rows ────────────────
    oof_dedup = _dedupe_latest(oof_rows)
    # map predictions: oof_dedup rows are copies from oof_rows dicts, so fields exist
    p_dedup = np.asarray([r["pred_ensemble"] for r in oof_dedup], dtype=float)
    base_trades = bt.simulate_trades(
        oof_dedup, p_dedup, min_edge=MIN_EDGE, kelly_fraction=KELLY_FRACTION
    )
    base_summary = bt.summarize_trades(base_trades)
    bootstrap = bt.bootstrap_returns(base_trades)
    sweep, kelly_curve, dsr = bt.strategy_sweep(
        oof_dedup,
        p_dedup,
        base_min_edge=MIN_EDGE,
        base_kelly=KELLY_FRACTION,
    )
    # fold-level strategy summaries for consistency diagnostics
    fold_trade_summaries = []
    for fm in fold_metrics:
        fold = fm["fold"]
        fold_rows = [r for r in oof_dedup if r["_fold"] == fold]
        if not fold_rows:
            continue
        fp = np.asarray([r["pred_ensemble"] for r in fold_rows], dtype=float)
        ftr = bt.simulate_trades(fold_rows, fp, min_edge=MIN_EDGE, kelly_fraction=KELLY_FRACTION)
        fs = bt.summarize_trades(ftr)
        fold_trade_summaries.append(
            {
                "fold": fold,
                "n_trades": fs["n_trades"],
                "total_return": fs["total_return"],
                "sharpe": fs["sharpe"],
                "hit_rate": fs["hit_rate"],
                "max_drawdown": fs["max_drawdown"],
            }
        )
    consistency = bt.fold_consistency(fold_trade_summaries)

    # ── Category slices ────────────────────────────────────────────────
    by_cat: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for r in oof_dedup:
        by_cat[r["category"]].append(r)
    cat_trades: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for t in base_trades:
        cat_trades[t["category"]].append(t)
    category_perf = []
    for cat, sub in sorted(by_cat.items(), key=lambda kv: len(kv[1]), reverse=True):
        yc = np.asarray([r["label"] for r in sub], dtype=float)
        pm = np.asarray([r["pred_market"] for r in sub], dtype=float)
        pe = np.asarray([r["pred_ensemble"] for r in sub], dtype=float)
        trs = cat_trades.get(cat, [])
        cat_summary = bt.summarize_trades(trs) if trs else None
        category_perf.append(
            {
                "category": cat,
                "n_markets": len(sub),
                "avg_price": round(float(np.mean(pm)), 4),
                "win_rate": round(float(np.mean(yc)), 4),
                "market_brier": round(mdl.brier_score(yc, pm), 4),
                "model_brier": round(mdl.brier_score(yc, pe), 4),
                "brier_skill": round(1.0 - mdl.brier_score(yc, pe) / max(mdl.brier_score(yc, pm), 1e-9), 4),
                "avg_edge": round(float(np.mean(pe - pm)), 4),
                "strategy_trades": len(trs),
                "strategy_return": round(cat_summary["total_return"], 4) if cat_summary else 0.0,
                "strategy_hit_rate": round(cat_summary["hit_rate"], 4) if cat_summary else 0.0,
            }
        )

    # ── Price-bucket edge map ──────────────────────────────────────────
    buckets: dict[str, list[dict[str, Any]]] = {b: [] for b in _price_bucket_order()}
    for r in oof_dedup:
        buckets[_price_bucket(float(r["market_price"]))].append(r)
    edge_map = []
    for name in _price_bucket_order():
        sub = buckets.get(name, [])
        if not sub:
            continue
        yb = np.asarray([r["label"] for r in sub], dtype=float)
        pm = np.asarray([r["pred_market"] for r in sub], dtype=float)
        pe = np.asarray([r["pred_ensemble"] for r in sub], dtype=float)
        edge_map.append(
            {
                "bucket": name,
                "n": len(sub),
                "market_implied": round(float(np.mean(pm)) * 100, 2),
                "win_rate": round(float(np.mean(yb)) * 100, 2),
                "model_prob": round(float(np.mean(pe)) * 100, 2),
                "avg_edge": round(float(np.mean(pe - pm)) * 100, 2),
                "market_brier": round(mdl.brier_score(yb, pm), 4),
                "model_brier": round(mdl.brier_score(yb, pe), 4),
            }
        )

    # edge distribution histogram
    edges = np.asarray([r["pred_ensemble"] - r["pred_market"] for r in oof_dedup], dtype=float)
    hist_counts, hist_edges = np.histogram(edges, bins=25, range=(-0.25, 0.25))
    edge_hist = {
        "centers": [round(float((hist_edges[i] + hist_edges[i + 1]) / 2), 4) for i in range(len(hist_counts))],
        "counts": [int(c) for c in hist_counts],
    }

    # signal tape: highest-conviction realized OOS trades (latest first)
    signal_tape = sorted(
        base_summary["trades"], key=lambda t: (-abs(t["edge"]), t["date"]), reverse=False
    )[:24]

    # ── Trim equity curve to keep artifact compact ─────────────────────
    equity_curve = base_summary["equity_curve"]
    if len(equity_curve) > 180:
        idx = np.linspace(0, len(equity_curve) - 1, 180).round().astype(int)
        equity_slim = [equity_curve[i] for i in sorted(set(idx.tolist()))]
    else:
        equity_slim = equity_curve

    # model fitted metadata for math panel
    feature_stats = {
        "price_mean": round(float(np.mean([r["market_price"] for r in oof_dedup])), 4),
        "price_median": round(float(np.median([r["market_price"] for r in oof_dedup])), 4),
        "label_mean": round(float(np.mean([r["label"] for r in oof_dedup])), 4),
    }

    artifact: dict[str, Any] = {
        "meta": {
            "generated_at_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "pipeline_seconds": round(time.time() - started, 2),
            "n_markets": dataset_summary["n_markets"],
            "n_observations": dataset_summary["n_observations"],
            "n_oos_observations": len(oof_rows),
            "n_oos_markets": len(oof_dedup),
            "n_oos_trades": base_summary["n_trades"],
            "n_folds": len(fold_metrics),
            "date_start": dataset_summary["date_start"],
            "date_end": dataset_summary["date_end"],
            "feature_names": feature_names,
            "feature_labels": [feat.FEATURE_LABELS[n] for n in feature_names],
            "horizons": list(feat.HORIZONS),
            "config": {
                "min_edge": MIN_EDGE,
                "kelly_fraction": KELLY_FRACTION,
                "max_stake": 0.05,
                "slippage": 0.005,
                "logistic_lambda": 5.0,
                "gbdt_trees": deployed.gbdt.n_estimators,
                "gbdt_depth": deployed.gbdt.max_depth,
                "gbdt_learning_rate": deployed.gbdt.learning_rate,
                "mlp_hidden": list(deployed.mlp.hidden),
                "ensemble_weights": [round(w, 4) for w in deployed.weights],
                "temperature": round(deployed.temperature, 5),
            },
            "feature_stats": feature_stats,
            "hypothesis": (
                "Prediction-market prices embed a behavioural longshot premium and "
                "under-react to momentum/volatility states. A point-in-time ensemble "
                "trained only on prior resolutions can recover a calibrated probability "
                "edge that survives spread, slippage and walk-forward validation."
            ),
        },
        "provenance": provenance,
        "dataset": dataset_summary,
        "headline": {
            "brier_market": market_metrics["brier"],
            "brier_model": ensemble_metrics["brier"],
            "brier_skill": round(brier_skill, 4),
            "log_loss_market": market_metrics["log_loss"],
            "log_loss_model": ensemble_metrics["log_loss"],
            "log_loss_skill": round(log_loss_skill, 4),
            "auc_market": market_metrics["auc"],
            "auc_model": ensemble_metrics["auc"],
            "ece_market": market_metrics["ece"],
            "ece_model": ensemble_metrics["ece"],
            "total_return": base_summary["total_return"],
            "sharpe": base_summary["sharpe"],
            "max_drawdown": base_summary["max_drawdown"],
            "dsr": dsr["dsr"],
            "hit_rate": base_summary["hit_rate"],
            "n_trades": base_summary["n_trades"],
            "bootstrap_p": bootstrap["p_value_mean"],
            "bootstrap_ci": bootstrap["mean_roi_ci"],
            "ece_reduction": round(1.0 - ensemble_metrics["ece"] / max(market_metrics["ece"], 1e-9), 4),
            "n_features": len(feature_names),
        },
        "models": component_metrics,
        "model_order": ["market", "logistic", "gbdt", "mlp", "ensemble"],
        "reliability": reliability,
        "edge_map": edge_map,
        "edge_histogram": edge_hist,
        "horizon_term_structure": horizon_rows,
        "fold_metrics": fold_metrics,
        "fold_strategy": fold_trade_summaries,
        "fold_consistency": consistency,
        "feature_importance": feature_importance,
        "category_performance": category_perf,
        "backtest": {
            "summary": {k: v for k, v in base_summary.items() if k not in ("equity_curve", "trades")},
            "equity_curve": equity_slim,
            "trades": base_summary["trades"],
            "signal_tape": signal_tape,
            "bootstrap": bootstrap,
            "sweep": sweep,
            "kelly_curve": kelly_curve,
            "dsr": dsr,
            "fold_consistency": consistency,
        },
        "inference": {
            "model": mdl.export_ensemble_artifact(deployed),
            "defaults": {
                "price": round(float(np.median([r["market_price"] for r in oof_dedup])), 3),
                "days_to_close": 7.0,
                "momentum_7d": 0.0,
                "momentum_30d": 0.0,
                "volatility_14d": 0.03,
                "range_14d": 0.08,
            },
            "exported_from": "deployed full-panel fit (all point-in-time snapshots)",
        },
    }
    path = artifact_path or ARTIFACT_PATH
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(artifact, separators=(",", ":")))
    print(
        f"[pipeline] artifact → {path} ({path.stat().st_size/1024:.1f} KB) in "
        f"{time.time() - started:.1f}s"
    )
    return artifact
