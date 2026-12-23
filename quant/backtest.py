"""Out-of-sample execution simulation, risk metrics and statistical tests."""
from __future__ import annotations

import math
from statistics import NormalDist
from typing import Any

import numpy as np

NORMAL = NormalDist()


def _clip(value: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, value))


def simulate_trades(
    rows: list[dict[str, Any]],
    probs: np.ndarray,
    min_edge: float = 0.05,
    kelly_fraction: float = 0.25,
    max_stake: float = 0.05,
    slippage: float = 0.005,
    min_price: float = 0.03,
    max_price: float = 0.97,
) -> list[dict[str, Any]]:
    """Simulate binary-contract trades with half-spread + slippage costs.

    The edge threshold is evaluated against the market mid; net edge vs the
    all-in executable cost must also be positive. Sizing is capped fractional
    Kelly on the executable cost.
    """
    order = sorted(range(len(rows)), key=lambda i: (rows[i]["end_ts"], rows[i]["market_id"]))
    trades: list[dict[str, Any]] = []
    for i in order:
        row = rows[i]
        p_mkt = float(row["market_price"])
        if not (min_price <= p_mkt <= max_price):
            continue
        p_model = _clip(float(probs[i]), 0.001, 0.999)
        edge_yes = p_model - p_mkt
        if abs(edge_yes) < min_edge:
            continue
        half_cost = float(row.get("spread", 0.01)) / 2.0 + slippage
        if edge_yes > 0:
            side = "YES"
            cost = p_mkt + half_cost
            fair_p = p_model
            win = int(row["label"]) == 1
        else:
            side = "NO"
            cost = (1.0 - p_mkt) + half_cost
            fair_p = 1.0 - p_model
            win = int(row["label"]) == 0
        if cost >= 0.98 or cost <= 0.005:
            continue
        net_edge = fair_p - cost
        if net_edge <= 0:
            continue
        kelly_full = net_edge / max(1.0 - cost, 1e-6)
        stake = min(max_stake, max(0.0, kelly_fraction * kelly_full))
        if stake <= 0:
            continue
        payout = 1.0 if win else 0.0
        stake_return = payout / cost - 1.0
        bankroll_return = stake * stake_return
        trades.append(
            {
                "date": row["end_date"],
                "end_ts": int(row["end_ts"]),
                "market_id": row["market_id"],
                "question": row["question"],
                "category": row["category"],
                "side": side,
                "market_price": round(p_mkt, 4),
                "cost": round(cost, 4),
                "model_prob": round(p_model, 4),
                "fair_prob": round(fair_p, 4),
                "edge": round(net_edge, 4),
                "kelly_full": round(kelly_full, 4),
                "stake": round(stake, 5),
                "win": bool(win),
                "stake_return": round(stake_return, 5),
                "bankroll_return": round(bankroll_return, 6),
            }
        )
    return trades


def _equity_curve(trades: list[dict[str, Any]]) -> list[dict[str, Any]]:
    equity = 1.0
    peak = 1.0
    curve = []
    for tr in trades:
        equity *= 1.0 + float(tr["bankroll_return"])
        peak = max(peak, equity)
        drawdown = 0.0 if peak <= 0 else equity / peak - 1.0
        curve.append(
            {
                "date": tr["date"],
                "equity": round(equity, 5),
                "drawdown": round(drawdown, 5),
                "pnl": round(float(tr["bankroll_return"]), 5),
            }
        )
    return curve


def _skew_kurtosis(x: np.ndarray) -> tuple[float, float]:
    x = np.asarray(x, dtype=float)
    if len(x) < 4:
        return 0.0, 3.0
    mu = float(np.mean(x))
    sd = float(np.std(x))
    if sd < 1e-12:
        return 0.0, 3.0
    z = (x - mu) / sd
    skew = float(np.mean(z ** 3))
    kurt = float(np.mean(z ** 4))  # raw kurtosis, normal = 3
    return skew, kurt


def summarize_trades(trades: list[dict[str, Any]]) -> dict[str, Any]:
    n = len(trades)
    if n == 0:
        return {
            "n_trades": 0,
            "hit_rate": 0.0,
            "total_return": 0.0,
            "final_equity": 1.0,
            "sharpe": 0.0,
            "sortino": 0.0,
            "max_drawdown": 0.0,
            "profit_factor": 0.0,
            "avg_edge": 0.0,
            "avg_stake": 0.0,
            "avg_trade_return": 0.0,
            "years": 0.0,
            "cagr": 0.0,
            "equity_curve": [],
            "trades": [],
        }
    equity_curve = _equity_curve(trades)
    br = np.asarray([t["bankroll_return"] for t in trades], dtype=float)
    sr = np.asarray([t["stake_return"] for t in trades], dtype=float)
    wins = [t for t in trades if t["win"]]
    losses = [t for t in trades if not t["win"]]
    gross_win = float(sum(t["bankroll_return"] for t in wins))
    gross_loss = float(-sum(t["bankroll_return"] for t in losses))
    span_days = max(
        (max(t["end_ts"] for t in trades) - min(t["end_ts"] for t in trades)) / 86400.0,
        30.0,
    )
    years = span_days / 365.25
    trades_per_year = n / max(years, 0.05)
    std = float(np.std(br, ddof=1)) if n > 1 else 0.0
    mean = float(np.mean(br))
    sharpe = (mean / std) * math.sqrt(trades_per_year) if std > 1e-12 else 0.0
    downside = br[br < 0]
    down_std = float(np.std(downside, ddof=1)) if len(downside) > 1 else float(np.sqrt(np.mean(np.minimum(br, 0) ** 2)))
    sortino = (mean / down_std) * math.sqrt(trades_per_year) if down_std > 1e-12 else 0.0
    max_dd = max(0.0, -min(c["drawdown"] for c in equity_curve))
    final_equity = float(equity_curve[-1]["equity"])
    total_return = final_equity - 1.0
    cagr = final_equity ** (1.0 / max(years, 0.05)) - 1.0 if final_equity > 0 else -1.0
    return {
        "n_trades": n,
        "n_wins": len(wins),
        "n_losses": len(losses),
        "hit_rate": round(len(wins) / n, 4),
        "total_return": round(total_return, 4),
        "final_equity": round(final_equity, 4),
        "cagr": round(cagr, 4),
        "sharpe": round(sharpe, 3),
        "sortino": round(sortino, 3),
        "max_drawdown": round(max_dd, 4),
        "profit_factor": round(gross_win / gross_loss, 3) if gross_loss > 1e-12 else 999.0,
        "avg_edge": round(float(np.mean([t["edge"] for t in trades])), 4),
        "avg_stake": round(float(np.mean([t["stake"] for t in trades])), 4),
        "avg_trade_return": round(float(np.mean(sr)), 4),
        "median_trade_return": round(float(np.median(sr)), 4),
        "avg_bankroll_return": round(mean, 5),
        "years": round(years, 2),
        "trades_per_year": round(trades_per_year, 1),
        "equity_curve": equity_curve,
        "trades": trades,
    }


def bootstrap_returns(
    trades: list[dict[str, Any]], n_boot: int = 2000, seed: int = 42
) -> dict[str, Any]:
    """Non-parametric bootstrap of trade ROI and annualized Sharpe."""
    if not trades:
        return {
            "n_boot": n_boot,
            "mean_roi_ci": [0.0, 0.0],
            "sharpe_ci": [0.0, 0.0],
            "p_value_mean": 1.0,
            "hist": {"centers": [], "counts": []},
        }
    sr = np.asarray([t["stake_return"] for t in trades], dtype=float)
    br = np.asarray([t["bankroll_return"] for t in trades], dtype=float)
    rng = np.random.default_rng(seed)
    n = len(sr)
    idx = rng.integers(0, n, size=(n_boot, n))
    samples_sr = sr[idx]
    samples_br = br[idx]
    boot_roi = samples_sr.mean(axis=1)
    boot_std = samples_br.std(axis=1, ddof=1)
    boot_mean = samples_br.mean(axis=1)
    span_days = max(
        (max(t["end_ts"] for t in trades) - min(t["end_ts"] for t in trades)) / 86400.0, 30.0
    )
    tpy = n / max(span_days / 365.25, 0.05)
    boot_sharpe = np.where(boot_std > 1e-12, boot_mean / boot_std * math.sqrt(tpy), 0.0)
    hist, edges = np.histogram(boot_roi, bins=26)
    centers = [round(float((edges[i] + edges[i + 1]) / 2), 4) for i in range(len(hist))]
    total = int(np.sum(boot_roi <= 0))
    return {
        "n_boot": n_boot,
        "mean_roi_ci": [
            round(float(np.percentile(boot_roi, 2.5)), 4),
            round(float(np.percentile(boot_roi, 97.5)), 4),
        ],
        "sharpe_ci": [
            round(float(np.percentile(boot_sharpe, 2.5)), 3),
            round(float(np.percentile(boot_sharpe, 97.5)), 3),
        ],
        "p_value_mean": round((total + 1) / (n_boot + 1), 4),
        "prob_positive": round(float(np.mean(boot_roi > 0)), 4),
        "hist": {"centers": centers, "counts": [int(c) for c in hist]},
    }


def deflated_sharpe_ratio(
    trades: list[dict[str, Any]], trial_sharpes: list[float]
) -> dict[str, Any]:
    """Bailey & López de Prado deflated Sharpe ratio (probabilistic Sharpe)."""
    if len(trades) < 4:
        return {"dsr": 0.0, "sr0": 0.0, "sr_trade": 0.0, "n_trials": len(trial_sharpes)}
    br = np.asarray([t["bankroll_return"] for t in trades], dtype=float)
    sd = float(np.std(br, ddof=1))
    sr_trade = float(np.mean(br) / sd) if sd > 1e-12 else 0.0
    trials = [float(x) for x in trial_sharpes if math.isfinite(x)]
    n_trials = max(len(trials), 1)
    v_trials = float(np.var(trials, ddof=1)) if len(trials) > 1 else 0.01
    v_trials = max(v_trials, 1e-6)
    gamma = 0.5772156649  # Euler–Mascheroni
    if n_trials > 1:
        inv_n = NORMAL.inv_cdf(1.0 - 1.0 / n_trials)
        inv_ne = NORMAL.inv_cdf(1.0 - 1.0 / (n_trials * math.e))
        sr0 = math.sqrt(v_trials) * ((1.0 - gamma) * inv_n + gamma * inv_ne)
    else:
        sr0 = 0.0
    skew, kurt = _skew_kurtosis(br)
    t_n = len(br)
    denom = 1.0 - skew * sr_trade + ((kurt - 1.0) / 4.0) * sr_trade * sr_trade
    denom = max(denom, 1e-6)
    stat = (sr_trade - sr0) * math.sqrt(t_n - 1.0) / math.sqrt(denom)
    dsr = NORMAL.cdf(stat)
    return {
        "dsr": round(float(dsr), 4),
        "sr0": round(float(sr0), 4),
        "sr_trade": round(sr_trade, 4),
        "n_trials": n_trials,
        "skew": round(skew, 3),
        "kurtosis": round(kurt, 3),
    }


def strategy_sweep(
    rows: list[dict[str, Any]],
    probs: np.ndarray,
    thresholds: list[float] | None = None,
    kelly_fractions: list[float] | None = None,
    base_min_edge: float = 0.03,
    base_kelly: float = 0.25,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]], dict[str, Any]]:
    thresholds = thresholds or [0.0, 0.01, 0.02, 0.03, 0.04, 0.05, 0.06, 0.08]
    kelly_fractions = kelly_fractions or [0.1, 0.25, 0.5, 0.75, 1.0]

    sweep = []
    trial_sharpes: list[float] = []
    for thr in thresholds:
        trades = simulate_trades(rows, probs, min_edge=thr, kelly_fraction=base_kelly)
        summ = summarize_trades(trades)
        if summ["n_trades"] > 2:
            br = np.asarray([t["bankroll_return"] for t in trades], dtype=float)
            sd = float(np.std(br, ddof=1))
            trial_sharpes.append(float(np.mean(br) / sd) if sd > 1e-12 else 0.0)
        sweep.append(
            {
                "min_edge": thr,
                "n_trades": summ["n_trades"],
                "hit_rate": summ["hit_rate"],
                "total_return": summ["total_return"],
                "sharpe": summ["sharpe"],
                "max_drawdown": summ["max_drawdown"],
                "avg_edge": summ["avg_edge"],
                "profit_factor": summ["profit_factor"],
            }
        )

    kelly_curve = []
    for frac in kelly_fractions:
        trades = simulate_trades(rows, probs, min_edge=base_min_edge, kelly_fraction=frac)
        summ = summarize_trades(trades)
        kelly_curve.append(
            {
                "kelly_fraction": frac,
                "n_trades": summ["n_trades"],
                "total_return": summ["total_return"],
                "max_drawdown": summ["max_drawdown"],
                "sharpe": summ["sharpe"],
                "hit_rate": summ["hit_rate"],
            }
        )

    # select baseline configuration and compute deflated Sharpe across trials
    base_trades = simulate_trades(rows, probs, min_edge=base_min_edge, kelly_fraction=base_kelly)
    dsr = deflated_sharpe_ratio(base_trades, trial_sharpes)
    return sweep, kelly_curve, dsr


def fold_consistency(
    fold_summaries: list[dict[str, Any]],
) -> dict[str, Any]:
    valid = [f for f in fold_summaries if f.get("n_trades", 0) > 0]
    if not valid:
        return {"folds_traded": 0, "folds_positive": 0, "consistency": 0.0}
    positive = [f for f in valid if f.get("total_return", 0.0) > 0]
    return {
        "folds_traded": len(valid),
        "folds_positive": len(positive),
        "consistency": round(len(positive) / len(valid), 3),
    }
