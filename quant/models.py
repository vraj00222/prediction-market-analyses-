"""Dependency-light statistical & ML models (NumPy only).

Everything here is implemented from first principles so the Vercel runtime
never needs scikit-learn/SciPy. Models are fit offline by the research
pipeline; the exported weights let the browser run exact inference for the
interactive simulator.
"""
from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Any

import numpy as np


# ── Metrics ────────────────────────────────────────────────────────────
def _clip_prob(p: np.ndarray) -> np.ndarray:
    return np.clip(np.asarray(p, dtype=float), 1e-7, 1.0 - 1e-7)


def log_loss(y: np.ndarray, p: np.ndarray) -> float:
    p = _clip_prob(p)
    y = np.asarray(y, dtype=float)
    return float(-np.mean(y * np.log(p) + (1.0 - y) * np.log(1.0 - p)))


def brier_score(y: np.ndarray, p: np.ndarray) -> float:
    return float(np.mean((np.asarray(p, dtype=float) - np.asarray(y, dtype=float)) ** 2))


def accuracy(y: np.ndarray, p: np.ndarray, threshold: float = 0.5) -> float:
    pred = (np.asarray(p, dtype=float) >= threshold).astype(float)
    return float(np.mean(pred == np.asarray(y, dtype=float)))


def auc_score(y: np.ndarray, p: np.ndarray) -> float:
    y = np.asarray(y, dtype=float)
    p = np.asarray(p, dtype=float)
    n_pos = float(np.sum(y == 1))
    n_neg = float(np.sum(y == 0))
    if n_pos == 0 or n_neg == 0:
        return 0.5
    order = np.argsort(p, kind="mergesort")
    sorted_p = p[order]
    ranks = np.empty(len(p), dtype=float)
    i = 0
    n = len(p)
    while i < n:
        j = i
        while j + 1 < n and sorted_p[j + 1] == sorted_p[i]:
            j += 1
        avg_rank = 0.5 * (i + j) + 1.0
        ranks[order[i:j + 1]] = avg_rank
        i = j + 1
    sum_pos_ranks = float(np.sum(ranks[y == 1]))
    return float((sum_pos_ranks - n_pos * (n_pos + 1) / 2.0) / (n_pos * n_neg))


def ece(y: np.ndarray, p: np.ndarray, n_bins: int = 12) -> float:
    y = np.asarray(y, dtype=float)
    p = np.asarray(p, dtype=float)
    bins = np.linspace(0.0, 1.0, n_bins + 1)
    total = len(p)
    err = 0.0
    for i in range(n_bins):
        mask = (p >= bins[i]) & (p < bins[i + 1] if i < n_bins - 1 else p <= bins[i + 1])
        if not np.any(mask):
            continue
        err += (np.sum(mask) / total) * abs(float(np.mean(p[mask])) - float(np.mean(y[mask])))
    return float(err)


def reliability_bins(y: np.ndarray, p: np.ndarray, n_bins: int = 10) -> list[dict[str, Any]]:
    y = np.asarray(y, dtype=float)
    p = np.asarray(p, dtype=float)
    edges = np.linspace(0.0, 1.0, n_bins + 1)
    out = []
    for i in range(n_bins):
        lo, hi = float(edges[i]), float(edges[i + 1])
        mask = (p >= lo) & (p < hi if i < n_bins - 1 else p <= hi)
        n = int(np.sum(mask))
        if n == 0:
            continue
        mean_p = float(np.mean(p[mask]))
        mean_y = float(np.mean(y[mask]))
        # Wilson 95% interval for empirical resolution frequency
        z = 1.96
        denom = 1.0 + z * z / n
        centre = (mean_y + z * z / (2 * n)) / denom
        half = z * math.sqrt(mean_y * (1 - mean_y) / n + z * z / (4 * n * n)) / denom
        out.append(
            {
                "bin": f"{int(lo * 100)}–{int(hi * 100)}%",
                "x": round(mean_p, 4),
                "y": round(mean_y, 4),
                "n": n,
                "lo": round(max(0.0, centre - half), 4),
                "hi": round(min(1.0, centre + half), 4),
                "gap": round(mean_y - mean_p, 4),
            }
        )
    return out


def binary_metrics(y: np.ndarray, p: np.ndarray) -> dict[str, float]:
    return {
        "brier": round(brier_score(y, p), 6),
        "log_loss": round(log_loss(y, p), 6),
        "auc": round(auc_score(y, p), 6),
        "accuracy": round(accuracy(y, p), 6),
        "ece": round(ece(y, p), 6),
    }


def sigmoid(x: np.ndarray | float) -> np.ndarray | float:
    x_arr = np.asarray(x, dtype=float)
    out = np.where(
        x_arr >= 0,
        1.0 / (1.0 + np.exp(-np.clip(x_arr, -60, 60))),
        np.exp(np.clip(x_arr, -60, 60)) / (1.0 + np.exp(np.clip(x_arr, -60, 60))),
    )
    return float(out) if np.ndim(x) == 0 else out


def logit(p: np.ndarray | float) -> np.ndarray | float:
    pc = np.clip(np.asarray(p, dtype=float), 1e-7, 1 - 1e-7)
    out = np.log(pc / (1 - pc))
    return float(out) if np.ndim(p) == 0 else out


# ── L2 Logistic Regression (Newton / IRLS) ─────────────────────────────
def market_logit(X: np.ndarray) -> np.ndarray:
    p = np.clip(np.asarray(X, dtype=float)[:, 0], 0.002, 0.998)
    return np.log(p / (1.0 - p))


class LogisticModel:
    """L2 logistic correction model anchored to the market-implied log-odds.

    logit(p) = logit(π_market) + βᵀz(x). The ridge penalty shrinks β toward 0,
    i.e. toward the efficient-market prior rather than toward 50/50.
    """

    def __init__(self, lam: float = 5.0, anchored: bool = True):
        self.lam = lam
        self.anchored = anchored
        self.mean_: np.ndarray | None = None
        self.std_: np.ndarray | None = None
        self.coef_: np.ndarray | None = None
        self.intercept_: float = 0.0

    def fit(self, X: np.ndarray, y: np.ndarray) -> "LogisticModel":
        X = np.asarray(X, dtype=float)
        y = np.asarray(y, dtype=float)
        self.mean_ = X.mean(axis=0)
        std = X.std(axis=0)
        self.std_ = np.where(std < 1e-9, 1.0, std)
        Z = (X - self.mean_) / self.std_
        Xb = np.column_stack([Z, np.ones(len(Z))])
        offset = market_logit(X) if self.anchored else np.zeros(len(X))
        w = np.zeros(Xb.shape[1])
        reg = np.eye(Xb.shape[1]) * self.lam
        reg[-1, -1] = 0.0

        def loss_fn(weights: np.ndarray) -> float:
            logits = np.clip(offset + Xb @ weights, -50, 50)
            bce = np.mean(np.logaddexp(0, logits) - y * logits)
            return float(bce + 0.5 * self.lam * float(weights[:-1] @ weights[:-1]))

        current = loss_fn(w)
        for _ in range(30):
            p = sigmoid(np.clip(offset + Xb @ w, -50, 50))
            g = (Xb.T @ (p - y)) / len(y) + reg @ w
            W = p * (1 - p)
            H = (Xb.T * W) @ Xb / len(y) + reg
            try:
                step = np.linalg.solve(H + np.eye(len(w)) * 1e-8, g)
            except np.linalg.LinAlgError:
                step = g
            alpha = 1.0
            improved = False
            for _ in range(12):
                cand = w - alpha * step
                cand_loss = loss_fn(cand)
                if cand_loss < current - 1e-10:
                    w = cand
                    current = cand_loss
                    improved = True
                    break
                alpha *= 0.5
            if not improved or float(np.linalg.norm(alpha * step)) < 1e-7:
                break
        self.coef_ = w[:-1].copy()
        self.intercept_ = float(w[-1])
        return self

    def predict_proba(self, X: np.ndarray) -> np.ndarray:
        X = np.asarray(X, dtype=float)
        Z = (X - self.mean_) / self.std_
        offset = market_logit(X) if self.anchored else 0.0
        return sigmoid(offset + Z @ self.coef_ + self.intercept_)

    def export(self, feature_names: list[str]) -> dict[str, Any]:
        return {
            "feature_names": feature_names,
            "anchored": self.anchored,
            "offset": "logit(market_price)" if self.anchored else None,
            "mean": [round(float(v), 8) for v in self.mean_],
            "std": [round(float(v), 8) for v in self.std_],
            "coef": [round(float(v), 8) for v in self.coef_],
            "intercept": round(float(self.intercept_), 8),
        }


# ── Gradient Boosted Decision Trees (logistic loss) ────────────────────
def _gbdt_leaf(g_sum: float, h_sum: float, l2: float) -> float:
    return float(g_sum / (h_sum + l2))


class GBDTModel:
    def __init__(
        self,
        n_estimators: int = 38,
        learning_rate: float = 0.055,
        max_depth: int = 2,
        min_samples_leaf: int = 32,
        l2: float = 4.0,
        lam: float = 1.0,
        n_thresholds: int = 9,
        anchored: bool = True,
    ):
        self.n_estimators = n_estimators
        self.learning_rate = learning_rate
        self.max_depth = max_depth
        self.min_samples_leaf = min_samples_leaf
        self.l2 = l2
        self.lam = lam
        self.n_thresholds = n_thresholds
        self.anchored = anchored
        self.trees_: list[dict[str, Any]] = []
        self.base_score_: float = 0.0
        self.feature_importance_: np.ndarray | None = None
        self._thresholds: list[np.ndarray] = []

    def _build_tree(
        self,
        X: np.ndarray,
        g: np.ndarray,
        h: np.ndarray,
        idx: np.ndarray,
        depth: int,
        importances: np.ndarray,
    ) -> dict[str, Any]:
        g_sum = float(np.sum(g[idx]))
        h_sum = float(np.sum(h[idx]))
        if depth >= self.max_depth or len(idx) < 2 * self.min_samples_leaf:
            return {"v": round(_gbdt_leaf(g_sum, h_sum, self.l2), 8)}

        parent_score = g_sum * g_sum / (h_sum + self.l2)
        best_gain = 1e-9
        best_feature = -1
        best_threshold = 0.0
        for j in range(X.shape[1]):
            col = X[idx, j]
            for thr in self._thresholds[j]:
                left = col <= thr
                n_left = int(np.sum(left))
                if n_left < self.min_samples_leaf or len(idx) - n_left < self.min_samples_leaf:
                    continue
                gl = float(np.sum(g[idx][left]))
                hl = float(np.sum(h[idx][left]))
                gr = g_sum - gl
                hr = h_sum - hl
                gain = gl * gl / (hl + self.l2) + gr * gr / (hr + self.l2) - parent_score
                if gain > best_gain:
                    best_gain = gain
                    best_feature = j
                    best_threshold = float(thr)
        if best_feature < 0:
            return {"v": round(_gbdt_leaf(g_sum, h_sum, self.l2), 8)}

        importances[best_feature] += best_gain
        mask = X[idx, best_feature] <= best_threshold
        left_idx = idx[mask]
        right_idx = idx[~mask]
        return {
            "f": int(best_feature),
            "t": round(best_threshold, 8),
            "l": self._build_tree(X, g, h, left_idx, depth + 1, importances),
            "r": self._build_tree(X, g, h, right_idx, depth + 1, importances),
        }

    def fit(self, X: np.ndarray, y: np.ndarray) -> "GBDTModel":
        X = np.asarray(X, dtype=float)
        y = np.asarray(y, dtype=float)
        n = len(y)
        prior = float(np.clip(np.mean(y), 0.01, 0.99))
        if self.anchored:
            F = market_logit(X)
        else:
            F = np.full(n, float(logit(prior)))
        self.base_score_ = float(logit(prior))
        self._thresholds = []
        for j in range(X.shape[1]):
            qs = np.linspace(0.08, 0.92, self.n_thresholds)
            vals = np.unique(np.quantile(X[:, j], qs))
            self._thresholds.append(vals.astype(float))

        self.trees_ = []
        importances = np.zeros(X.shape[1])
        for _ in range(self.n_estimators):
            p = sigmoid(F)
            g = y - p
            h = np.maximum(p * (1 - p), 1e-6)
            tree = self._build_tree(X, g, h, np.arange(n), 0, importances)
            self.trees_.append(tree)
            F += self.learning_rate * self._predict_tree_batch(tree, X)
        total = float(np.sum(importances))
        self.feature_importance_ = importances / total if total > 0 else importances
        return self

    @staticmethod
    def _predict_tree_row(tree: dict[str, Any], row: np.ndarray) -> float:
        node = tree
        while "v" not in node:
            node = node["l"] if row[node["f"]] <= node["t"] else node["r"]
        return float(node["v"])

    def _predict_tree_batch(self, tree: dict[str, Any], X: np.ndarray) -> np.ndarray:
        out = np.zeros(len(X), dtype=float)
        for i in range(len(X)):
            out[i] = self._predict_tree_row(tree, X[i])
        return out

    def predict_proba(self, X: np.ndarray) -> np.ndarray:
        X = np.asarray(X, dtype=float)
        if self.anchored:
            F = market_logit(X)
        else:
            F = np.full(len(X), self.base_score_)
        for tree in self.trees_:
            F += self.learning_rate * self._predict_tree_batch(tree, X)
        return sigmoid(F)

    def export(self, feature_names: list[str]) -> dict[str, Any]:
        return {
            "feature_names": feature_names,
            "anchored": self.anchored,
            "offset": "logit(market_price)" if self.anchored else None,
            "base_score": round(self.base_score_, 8),
            "learning_rate": self.learning_rate,
            "n_estimators": len(self.trees_),
            "max_depth": self.max_depth,
            "trees": self.trees_,
        }


# ── MLP classifier (2 hidden layers, tanh, Adam) ───────────────────────
class MLPModel:
    def __init__(
        self,
        hidden: tuple[int, int] = (8, 4),
        lr: float = 0.008,
        epochs: int = 120,
        l2: float = 6e-3,
        seed: int = 2026,
        anchored: bool = True,
    ):
        self.hidden = hidden
        self.lr = lr
        self.epochs = epochs
        self.l2 = l2
        self.seed = seed
        self.anchored = anchored
        self.mean_: np.ndarray | None = None
        self.std_: np.ndarray | None = None
        self.W1 = self.b1 = self.W2 = self.b2 = self.W3 = self.b3 = None

    def fit(self, X: np.ndarray, y: np.ndarray) -> "MLPModel":
        X = np.asarray(X, dtype=float)
        y = np.asarray(y, dtype=float).reshape(-1, 1)
        self.mean_ = X.mean(axis=0)
        std = X.std(axis=0)
        self.std_ = np.where(std < 1e-9, 1.0, std)
        Z = (X - self.mean_) / self.std_
        offset = market_logit(X).reshape(-1, 1) if self.anchored else np.zeros((len(X), 1))
        n, d = Z.shape
        h1, h2 = self.hidden
        rng = np.random.default_rng(self.seed)
        self.W1 = rng.normal(0, math.sqrt(1.0 / d), (d, h1))
        self.b1 = np.zeros((1, h1))
        self.W2 = rng.normal(0, math.sqrt(1.0 / h1), (h1, h2))
        self.b2 = np.zeros((1, h2))
        # small residual head: start very close to the market prior
        self.W3 = rng.normal(0, 0.01, (h2, 1))
        self.b3 = np.zeros((1, 1))

        params = [self.W1, self.b1, self.W2, self.b2, self.W3, self.b3]
        m = [np.zeros_like(p) for p in params]
        v = [np.zeros_like(p) for p in params]
        beta1, beta2, eps = 0.9, 0.999, 1e-8
        best_loss = float("inf")
        best = [p.copy() for p in params]

        for step in range(1, self.epochs + 1):
            a1 = np.tanh(Z @ self.W1 + self.b1)
            a2 = np.tanh(a1 @ self.W2 + self.b2)
            logits = offset + a2 @ self.W3 + self.b3
            logits_c = np.clip(logits, -50, 50)
            probs = sigmoid(logits_c)
            loss = float(np.mean(np.logaddexp(0, logits_c) - y * logits_c))
            loss += 0.5 * self.l2 * float(
                np.sum(self.W1 ** 2) + np.sum(self.W2 ** 2) + np.sum(self.W3 ** 2)
            )
            if loss < best_loss:
                best_loss = loss
                best = [p.copy() for p in params]

            dlogits = (probs - y) / n
            gW3 = a2.T @ dlogits + self.l2 * self.W3
            gb3 = np.sum(dlogits, axis=0, keepdims=True)
            da2 = (dlogits @ self.W3.T) * (1 - a2 ** 2)
            gW2 = a1.T @ da2 + self.l2 * self.W2
            gb2 = np.sum(da2, axis=0, keepdims=True)
            da1 = (da2 @ self.W2.T) * (1 - a1 ** 2)
            gW1 = Z.T @ da1 + self.l2 * self.W1
            gb1 = np.sum(da1, axis=0, keepdims=True)
            grads = [gW1, gb1, gW2, gb2, gW3, gb3]

            for i, (p, g) in enumerate(zip(params, grads)):
                m[i] = beta1 * m[i] + (1 - beta1) * g
                v[i] = beta2 * v[i] + (1 - beta2) * (g ** 2)
                mhat = m[i] / (1 - beta1 ** step)
                vhat = v[i] / (1 - beta2 ** step)
                p -= self.lr * mhat / (np.sqrt(vhat) + eps)

        self.W1, self.b1, self.W2, self.b2, self.W3, self.b3 = best
        return self

    def predict_proba(self, X: np.ndarray) -> np.ndarray:
        X = np.asarray(X, dtype=float)
        Z = (X - self.mean_) / self.std_
        offset = market_logit(X).reshape(-1, 1) if self.anchored else 0.0
        a1 = np.tanh(Z @ self.W1 + self.b1)
        a2 = np.tanh(a1 @ self.W2 + self.b2)
        return sigmoid(offset + a2 @ self.W3 + self.b3).ravel()

    def export(self, feature_names: list[str]) -> dict[str, Any]:
        return {
            "feature_names": feature_names,
            "anchored": self.anchored,
            "offset": "logit(market_price)" if self.anchored else None,
            "mean": [round(float(v), 8) for v in self.mean_],
            "std": [round(float(v), 8) for v in self.std_],
            "w1": [[round(float(v), 6) for v in row] for row in self.W1],
            "b1": [round(float(v), 6) for v in self.b1.ravel()],
            "w2": [[round(float(v), 6) for v in row] for row in self.W2],
            "b2": [round(float(v), 6) for v in self.b2.ravel()],
            "w3": [round(float(v), 6) for v in self.W3.ravel()],
            "b3": round(float(self.b3.ravel()[0]), 6),
            "hidden": list(self.hidden),
        }


# ── Anchored stacking meta-learner ─────────────────────────────────────
def fit_temperature(z: np.ndarray, y: np.ndarray, lam: float = 5.0) -> float:
    """1-D temperature calibration p = sigmoid(τ · z), shrunk toward τ=1."""
    z = np.asarray(z, dtype=float)
    y = np.asarray(y, dtype=float)
    if len(set(y.tolist())) < 2:
        return 1.0
    tau = 1.0

    def loss(t: float) -> float:
        logits = np.clip(t * z, -50, 50)
        return float(np.mean(np.logaddexp(0, logits) - y * logits) + 0.5 * lam * (t - 1.0) ** 2)

    current = loss(tau)
    for _ in range(20):
        p = sigmoid(np.clip(tau * z, -50, 50))
        w = np.maximum(p * (1 - p), 1e-8)
        g = float(np.mean((p - y) * z) + lam * (tau - 1.0))
        h = float(np.mean(w * z * z) + lam)
        if h <= 1e-12:
            break
        step = 1.0
        improved = False
        for _ in range(10):
            cand = float(np.clip(tau - step * g / h, 0.6, 1.4))
            if loss(cand) < current - 1e-10:
                tau, current = cand, loss(cand)
                improved = True
                break
            step *= 0.5
        if not improved or abs(step * g / h) < 1e-7:
            break
    return float(tau)


def grid_weights(
    probs: list[np.ndarray],
    y: np.ndarray,
    step: float = 0.05,
    max_overlay: float = 0.7,
    penalty: float = 0.01,
) -> list[float]:
    """Anchored stacking: market prior + ML overlay of bounded total weight.

    ``probs[0]`` is the market-implied probability. ML components may take at
    most ``max_overlay`` of total weight; a quadratic complexity penalty on
    overlay weight acts as a Bayesian shrinkage prior against noisy folds.
    """
    n_models = len(probs)
    assert n_models >= 2
    probs = [np.asarray(p, dtype=float) for p in probs]
    best_obj = float("inf")
    best_w = [1.0] + [0.0] * (n_models - 1)
    n_overlay = n_models - 1

    def eval_weights(ml: list[float]) -> None:
        nonlocal best_obj, best_w
        total_ml = sum(ml)
        if total_ml > max_overlay + 1e-9:
            return
        w = [round(1.0 - total_ml, 6)] + [round(v, 6) for v in ml]
        p = np.zeros_like(probs[0])
        for wi, pi in zip(w, probs):
            p += wi * pi
        obj = log_loss(y, p) + penalty * sum(v * v for v in ml)
        if obj < best_obj - 1e-12:
            best_obj = obj
            best_w = w

    def rec(prefix: list[float], remaining: int, left: float) -> None:
        if remaining == 0:
            eval_weights(prefix)
            return
        steps = int(round(left / step))
        for k in range(steps + 1):
            val = round(k * step, 6)
            rec(prefix + [val], remaining - 1, left - val)

    rec([], n_overlay, max_overlay)
    cleaned = [0.0 if abs(v) < 1e-9 else round(float(v), 6) for v in best_w]
    total = sum(cleaned)
    return [round(v / total, 6) for v in cleaned]


@dataclass
class EnsembleBundle:
    logistic: LogisticModel
    gbdt: GBDTModel
    mlp: MLPModel
    weights: list[float]
    temperature: float
    feature_names: list[str]

    def predict_components(self, X: np.ndarray) -> list[np.ndarray]:
        market = np.clip(np.asarray(X, dtype=float)[:, 0], 0.001, 0.999)
        return [
            market,
            self.logistic.predict_proba(X),
            self.gbdt.predict_proba(X),
            self.mlp.predict_proba(X),
        ]

    def predict_proba(self, X: np.ndarray) -> np.ndarray:
        comps = self.predict_components(X)
        raw = np.zeros(len(X), dtype=float)
        for w, p in zip(self.weights, comps):
            raw += w * p
        z = logit(raw)
        return sigmoid(self.temperature * np.asarray(z))

    def export(self) -> dict[str, Any]:
        return {
            "feature_names": self.feature_names,
            "component_order": ["market", "logistic", "gbdt", "mlp"],
            "weights": self.weights,
            "temperature": round(self.temperature, 8),
            "logistic": self.logistic.export(self.feature_names),
            "gbdt": self.gbdt.export(self.feature_names),
            "mlp": self.mlp.export(self.feature_names),
        }


def fit_base_learners(
    X: np.ndarray, y: np.ndarray
) -> tuple[LogisticModel, GBDTModel, MLPModel]:
    logistic = LogisticModel(lam=5.0).fit(X, y)
    gbdt = GBDTModel().fit(X, y)
    mlp = MLPModel().fit(X, y)
    return logistic, gbdt, mlp


def fit_ensemble_from_oof(
    X_full: np.ndarray,
    y_full: np.ndarray,
    oof_components: list[np.ndarray],
    y_oof: np.ndarray,
    feature_names: list[str],
    tune_weights: bool = True,
) -> EnsembleBundle:
    """Learn stacker on inner walk-forward OOF predictions, refit on full train."""
    weights = (
        grid_weights(oof_components, y_oof, step=0.05, max_overlay=0.7, penalty=0.01)
        if tune_weights
        else [0.5, 0.166667, 0.166667, 0.166666]
    )
    raw_oof = sum(w * p for w, p in zip(weights, oof_components))
    temperature = fit_temperature(logit(raw_oof), y_oof)
    logistic, gbdt, mlp = fit_base_learners(X_full, y_full)
    return EnsembleBundle(
        logistic=logistic,
        gbdt=gbdt,
        mlp=mlp,
        weights=weights,
        temperature=temperature,
        feature_names=feature_names,
    )


def export_ensemble_artifact(bundle: EnsembleBundle) -> dict[str, Any]:
    return bundle.export()
