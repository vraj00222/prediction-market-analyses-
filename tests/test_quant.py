"""Unit and integration tests for the public-data alpha research engine."""
from __future__ import annotations

import json
import math
import shutil
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

import numpy as np

from app import app
from quant import backtest as bt
from quant import features as feat
from quant import models as mdl
from quant import pipeline

ARTIFACT = ROOT / "static" / "data" / "edge.json"
APP_JS = ROOT / "static" / "js" / "app.js"


def _sigmoid(z: float) -> float:
    z = max(-60.0, min(60.0, z))
    return 1.0 / (1.0 + math.exp(-z)) if z >= 0 else math.exp(z) / (1.0 + math.exp(z))


def _logit(p: float) -> float:
    p = max(1e-7, min(1.0 - 1e-7, p))
    return math.log(p / (1.0 - p))


def _market_logit(price: float) -> float:
    p = max(0.002, min(0.998, price))
    return math.log(p / (1.0 - p))


def _sim_features(inputs: dict[str, float]) -> dict[str, float]:
    price = max(0.001, min(0.999, float(inputs["price"])))
    days = max(0.25, float(inputs["days"]))
    m7 = float(inputs["momentum_7d"])
    m30 = float(inputs["momentum_30d"])
    vol = max(0.0, min(0.5, float(inputs["volatility_14d"])))
    rng = max(0.0, min(1.0, float(inputs["range_14d"])))
    lt = _market_logit(price)
    ld = math.log1p(days)
    longshot = 1.0 if price < 0.10 else 0.0
    favorite = 1.0 if price > 0.90 else 0.0
    return {
        "price": price,
        "logit_price": lt,
        "price_curvature": (price - 0.5) ** 2,
        "abs_deviation": abs(price - 0.5),
        "log_days": ld,
        "momentum_7d": m7,
        "momentum_30d": m30,
        "volatility_14d": vol,
        "range_14d": rng,
        "velocity_7d": m7 / 7.0,
        "longshot_flag": longshot,
        "favorite_flag": favorite,
        "price_x_logdays": lt * ld,
        "momentum_x_longshot": m7 * longshot,
    }


def _python_inference(model: dict, inputs: dict[str, float]) -> tuple[list[float], float]:
    f = _sim_features(inputs)
    X = [f[name] for name in model["feature_names"]]
    offset = _market_logit(X[0])
    z = [(v - mu) / sd for v, mu, sd in zip(X, model["logistic"]["mean"], model["logistic"]["std"])]
    pl = _sigmoid(offset + model["logistic"]["intercept"] + sum(a * b for a, b in zip(z, model["logistic"]["coef"])))

    gb = model["gbdt"]
    F = offset
    for tree in gb["trees"]:
        node = tree
        while "v" not in node:
            node = node["l"] if X[node["f"]] <= node["t"] else node["r"]
        F += gb["learning_rate"] * float(node["v"])
    pg = _sigmoid(F)

    ml = model["mlp"]
    a1 = [math.tanh(b + sum(z[i] * ml["w1"][i][j] for i in range(len(z)))) for j, b in enumerate(ml["b1"])]
    a2 = [math.tanh(b + sum(a1[i] * ml["w2"][i][j] for i in range(len(a1)))) for j, b in enumerate(ml["b2"])]
    pn = _sigmoid(offset + ml["b3"] + sum(a2[j] * ml["w3"][j] for j in range(len(a2))))

    comps = [max(0.001, min(0.999, X[0])), pl, pg, pn]
    raw = sum(w * p for w, p in zip(model["weights"], comps))
    return comps, _sigmoid(model["temperature"] * _logit(raw))


class FeatureTests(unittest.TestCase):
    def test_category_classifier(self):
        self.assertEqual(feat.classify_category("Will the Chiefs win the Super Bowl?"), "Sports")
        self.assertEqual(feat.classify_category("Will Bitcoin hit $150,000?"), "Crypto")
        self.assertEqual(feat.classify_category("Fed rate cut in December?"), "Macro & Policy")
        self.assertEqual(feat.classify_category("Will the President sign the bill?"), "Politics")
        self.assertEqual(feat.classify_category("Oscar for Best Picture?"), "Culture & Tech")
        self.assertEqual(feat.classify_category("Will the vending machine break?"), "Other")

    def test_snapshot_features_are_point_in_time(self):
        end_ts = 1_800_000_000
        ts = end_ts - 7 * 86400
        history = [
            {"timestamp": ts - 30 * 86400, "price": 0.20},
            {"timestamp": ts - 14 * 86400, "price": 0.24},
            {"timestamp": ts - 7 * 86400, "price": 0.30},
            {"timestamp": ts, "price": 0.40},
            {"timestamp": end_ts + 3600, "price": 1.0},  # post-close print
        ]
        market = {
            "id": "42", "question": "Will Bitcoin hit $150k?", "end_ts": end_ts,
            "label": 1, "volume": 250000, "spread": 0.02, "price_history": history,
        }
        row = feat.build_snapshot_row(market, history, 3, 7)
        self.assertIsNotNone(row)
        self.assertAlmostEqual(row["features"]["price"], 0.40)
        self.assertAlmostEqual(row["features"]["momentum_7d"], 0.10)
        self.assertAlmostEqual(row["features"]["logit_price"], _logit(0.40), places=6)
        self.assertAlmostEqual(row["features"]["price_curvature"], 0.01)
        self.assertAlmostEqual(row["features"]["abs_deviation"], 0.10)
        self.assertAlmostEqual(row["features"]["velocity_7d"], 0.10 / 7)
        self.assertEqual(row["features"]["longshot_flag"], 0.0)
        self.assertEqual(row["features"]["favorite_flag"], 0.0)
        self.assertEqual(row["category"], "Crypto")

        # Post-close price must never enter the panel.
        rows, summary = feat.build_panel([market])
        self.assertTrue(all(r["snapshot_ts"] <= end_ts - h * 86400 for r in rows for h in [r["horizon"]]) or not rows)
        self.assertEqual(summary["feature_names"], feat.FEATURE_NAMES)

    def test_matrix_and_labels(self):
        end_ts = 1_800_000_000
        history = [
            {"timestamp": end_ts - (d * 86400), "price": 0.1 + 0.01 * d}
            for d in range(40, 0, -2)
        ]
        market = {
            "id": "7", "question": "Test market?", "end_ts": end_ts, "label": 0,
            "price_history": history,
        }
        rows, _ = feat.build_panel([market])
        self.assertTrue(rows)
        X = feat.matrix_from_rows(rows)
        y = feat.labels_from_rows(rows)
        self.assertEqual(X.shape, (len(rows), len(feat.FEATURE_NAMES)))
        self.assertEqual(y.shape, (len(rows),))


class ModelTests(unittest.TestCase):
    def setUp(self):
        rng = np.random.default_rng(7)
        n = 240
        price = rng.uniform(0.08, 0.92, n)
        X = np.column_stack([
            price,
            _np_logit(price),
            (price - 0.5) ** 2,
            np.abs(price - 0.5),
            rng.uniform(0.5, 3.5, n),
            rng.normal(0, 0.08, n),
            rng.normal(0, 0.12, n),
            rng.uniform(0.005, 0.08, n),
            rng.uniform(0.02, 0.2, n),
            rng.normal(0, 0.01, n),
            (price < 0.10).astype(float),
            (price > 0.90).astype(float),
            np.zeros(n),
            np.zeros(n),
        ])
        signal = 1.4 * (_np_logit(price) - 0.1) + 0.6 * X[:, 5]
        y = (rng.uniform(0, 1, n) < mdl.sigmoid(signal)).astype(float)
        self.X, self.y = X, y
        self.names = feat.FEATURE_NAMES

    def test_anchored_models_and_metrics(self):
        logistic = mdl.LogisticModel(lam=5.0).fit(self.X, self.y)
        gbdt = mdl.GBDTModel(n_estimators=12).fit(self.X, self.y)
        mlp = mdl.MLPModel(epochs=30).fit(self.X, self.y)
        for m in (logistic, gbdt, mlp):
            p = m.predict_proba(self.X)
            self.assertEqual(p.shape, self.y.shape)
            self.assertTrue(np.all((p > 0) & (p < 1)))
            self.assertLess(mdl.log_loss(self.y, p), 0.75)
        metrics = mdl.binary_metrics(self.y, logistic.predict_proba(self.X))
        for key in ("brier", "log_loss", "auc", "accuracy", "ece"):
            self.assertIn(key, metrics)
        self.assertGreaterEqual(metrics["auc"], 0.55)
        self.assertGreaterEqual(metrics["ece"], 0.0)

    def test_anchored_stacking_and_temperature(self):
        m1 = mdl.LogisticModel(lam=5.0).fit(self.X, self.y)
        m2 = mdl.GBDTModel(n_estimators=12).fit(self.X, self.y)
        m3 = mdl.MLPModel(epochs=30).fit(self.X, self.y)
        comps = [np.clip(self.X[:, 0], 0.001, 0.999), m1.predict_proba(self.X),
                 m2.predict_proba(self.X), m3.predict_proba(self.X)]
        w = mdl.grid_weights(comps, self.y)
        self.assertAlmostEqual(sum(w), 1.0, places=5)
        self.assertGreaterEqual(w[0], 0.3)
        tau = mdl.fit_temperature(mdl.logit(sum(wi * pi for wi, pi in zip(w, comps))), self.y)
        self.assertGreater(tau, 0.6)
        self.assertLess(tau, 1.4)
        bundle = mdl.fit_ensemble_from_oof(self.X, self.y, comps, self.y, self.names)
        exported = bundle.export()
        self.assertEqual(exported["component_order"], ["market", "logistic", "gbdt", "mlp"])
        self.assertEqual(len(exported["gbdt"]["trees"]), exported["gbdt"]["n_estimators"])
        self.assertGreaterEqual(len(exported["gbdt"]["trees"]), 12)
        self.assertEqual(len(exported["logistic"]["coef"]), len(self.names))
        self.assertEqual(np.shape(exported["mlp"]["w1"]), (len(self.names), 8))


def _np_logit(p: np.ndarray) -> np.ndarray:
    pc = np.clip(p, 0.002, 0.998)
    return np.log(pc / (1.0 - pc))


class BacktestTests(unittest.TestCase):
    def _rows(self, n=30):
        return [
            {
                "end_ts": 1_700_000_000 + i * 86400,
                "end_date": "2025-01-01",
                "market_id": str(i),
                "question": f"Market {i}",
                "category": "Politics",
                "market_price": 0.25,
                "spread": 0.01,
                "label": 1 if i % 3 == 0 else 0,
            }
            for i in range(n)
        ]

    def test_execution_and_metrics(self):
        rows = self._rows()
        probs = np.full(len(rows), 0.55)
        trades = bt.simulate_trades(rows, probs, min_edge=0.03, kelly_fraction=0.25)
        self.assertGreater(len(trades), 0)
        self.assertTrue(all(t["net_edge"] if "net_edge" in t else t["edge"] > 0 for t in trades))
        self.assertTrue(all(0 < t["stake"] <= 0.05 for t in trades))
        summ = bt.summarize_trades(trades)
        self.assertEqual(summ["n_trades"], len(trades))
        self.assertGreaterEqual(summ["max_drawdown"], 0.0)
        boot = bt.bootstrap_returns(trades, n_boot=100)
        self.assertEqual(len(boot["mean_roi_ci"]), 2)
        self.assertGreaterEqual(boot["prob_positive"], 0.0)
        sweep, kelly, dsr = bt.strategy_sweep(rows, probs)
        self.assertTrue(sweep)
        self.assertTrue(kelly)
        for key in ("dsr", "sr0", "sr_trade", "n_trials"):
            self.assertIn(key, dsr)
        self.assertEqual(bt.fold_consistency([{"n_trades": 2, "total_return": 0.1}, {"n_trades": 2, "total_return": -0.1}])["consistency"], 0.5)

    def test_fold_assignment_and_dedupe(self):
        rows = []
        for i in range(20):
            for horizon in (30, 7, 1):
                rows.append({
                    "market_id": f"m{i}", "end_ts": 1_700_000_000 + i * 86400,
                    "end_date": "2025-01-01", "horizon": horizon,
                    "market_price": 0.4, "label": 1, "category": "Other", "spread": 0.01,
                })
        folds = pipeline.assign_time_folds(rows, 5)
        self.assertEqual(len(set(folds.values())), 5)
        # Same market never crosses folds.
        for mid, fold in folds.items():
            self.assertTrue(all(folds[r["market_id"]] == fold for r in rows if r["market_id"] == mid))
        dedup = pipeline._dedupe_latest(rows)
        self.assertEqual(len(dedup), 20)
        self.assertTrue(all(r["horizon"] == 1 for r in dedup))


class ArtifactAndAPITests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.artifact = json.loads(ARTIFACT.read_text())
        cls.client = app.test_client()

    def test_artifact_schema_and_headline(self):
        a = self.artifact
        for key in ("meta", "provenance", "dataset", "headline", "models", "reliability",
                    "edge_map", "edge_histogram", "horizon_term_structure", "fold_metrics",
                    "feature_importance", "category_performance", "backtest", "inference"):
            self.assertIn(key, a)
        self.assertEqual(a["model_order"], ["market", "logistic", "gbdt", "mlp", "ensemble"])
        self.assertGreater(a["meta"]["n_markets"], 100)
        self.assertGreater(a["meta"]["n_oos_observations"], 100)
        self.assertAlmostEqual(sum(a["meta"]["config"]["ensemble_weights"]), 1.0, places=4)
        self.assertGreaterEqual(a["meta"]["config"]["ensemble_weights"][0], 0.3)
        self.assertEqual(len(a["fold_metrics"]), a["meta"]["n_folds"])
        self.assertGreaterEqual(len(a["fold_metrics"]), 3)

    def test_flask_endpoints(self):
        c = self.client
        home = c.get("/")
        self.assertEqual(home.status_code, 200)
        self.assertIn(b"Quant Research Terminal", home.data)
        self.assertIn(b'id="algorithms"', home.data)
        self.assertIn(b"gsap.min.js", home.data)
        self.assertEqual(c.get("/api/edge").status_code, 200)
        self.assertEqual(c.get("/api/edge").get_json()["headline"]["n_features"], 14)
        self.assertEqual(c.get("/api/cpp-assessment").status_code, 200)
        self.assertIn(b'id="atlas"', home.data)
        self.assertEqual(c.get("/api/overview").status_code, 200)
        data = c.get("/api/data").get_json()
        self.assertEqual(len(data["analyses"]), 12)
        self.assertEqual(c.get("/api/analyses").status_code, 200)
        self.assertEqual(c.get("/api/analysis/12").status_code, 200)
        self.assertEqual(c.get("/api/analysis/999").status_code, 404)
        png = c.get("/charts/1_dataset_overview.png")
        self.assertEqual(png.status_code, 200)
        png.get_data()
        png.close()
        chart_json = c.get("/api/chart-data/1_dataset_overview.json")
        self.assertEqual(chart_json.status_code, 200)
        self.assertIn("months", chart_json.get_json())
        chart_json.close()

    def test_cpp_pava_assessment(self):
        cpp = json.loads((ROOT / "static" / "data" / "cpp_assessment.json").read_text())
        self.assertEqual(cpp["algorithm"], "PAVA Isotonic Regression (C++17)")
        self.assertGreater(cpp["n_obs"], 100)
        self.assertGreater(cpp["n_pools"], 0)
        self.assertLess(cpp["brier_iso"], cpp["brier_raw"])
        self.assertLess(cpp["ece_iso"], cpp["ece_raw"])
        self.assertEqual(len(cpp["bins"]), 10)

    @unittest.skipUnless(shutil.which("node"), "node required for JS inference parity check")
    def test_js_inference_matches_python_export(self):
        model = self.artifact["inference"]["model"]
        defaults = self.artifact["inference"]["defaults"]
        cases = [
            {"price": defaults["price"], "days": defaults["days_to_close"],
             "momentum_7d": defaults["momentum_7d"], "momentum_30d": defaults["momentum_30d"],
             "volatility_14d": defaults["volatility_14d"], "range_14d": defaults["range_14d"]},
            {"price": 0.08, "days": 14, "momentum_7d": 0.03, "momentum_30d": 0.05,
             "volatility_14d": 0.02, "range_14d": 0.06},
            {"price": 0.22, "days": 3, "momentum_7d": 0.11, "momentum_30d": 0.18,
             "volatility_14d": 0.05, "range_14d": 0.18},
            {"price": 0.92, "days": 7, "momentum_7d": -0.02, "momentum_30d": -0.03,
             "volatility_14d": 0.02, "range_14d": 0.05},
        ]
        node_code = """
        const fs=require('fs'), vm=require('vm');
        const E=JSON.parse(fs.readFileSync(process.argv[1],'utf8'));
        const cases=JSON.parse(process.argv[2]);
        const sb={document:{documentElement:{classList:{add(){}}},addEventListener(){}},window:{},console,Math,Number,String,Object,Array,JSON};
        vm.createContext(sb);
        vm.runInContext(fs.readFileSync(process.argv[3],'utf8'), sb);
        const out=cases.map(c=>{
            const f=sb.computeSimFeatures(c);
            const r=sb.computeModelProbs(E.inference.model, f);
            return {comps:r.comps, prob:r.prob};
        });
        console.log(JSON.stringify(out));
        """
        proc = subprocess.run(
            ["node", "-e", node_code, str(ARTIFACT), json.dumps(cases), str(APP_JS)],
            capture_output=True, text=True, check=True,
        )
        js_out = json.loads(proc.stdout)
        for case, js in zip(cases, js_out):
            py_comps, py_prob = _python_inference(model, case)
            for a, b in zip(py_comps, js["comps"]):
                self.assertAlmostEqual(a, b, places=9)
            self.assertAlmostEqual(py_prob, js["prob"], places=9)


if __name__ == "__main__":
    unittest.main()
