#!/usr/bin/env python3
"""Compile and run the C++ PAVA isotonic calibration audit on OOS predictions.

Reads the cached public panel, rebuilds deterministic walk-forward OOS
predictions, pipes (p_ensemble, label) into the C++ binary, and commits the
result to static/data/cpp_assessment.json for the research terminal.
"""
from __future__ import annotations

import json
import shutil
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from quant import features as feat  # noqa: E402
from quant import pipeline  # noqa: E402
from quant.sources import fetch_public_markets  # noqa: E402

CPP = ROOT / "quant" / "cpp" / "isotonic_pava.cpp"
BIN = ROOT / ".cache" / "bin" / "isotonic_pava"
OUT = ROOT / "static" / "data" / "cpp_assessment.json"


def main() -> None:
    BIN.parent.mkdir(parents=True, exist_ok=True)
    compiler = shutil.which("g++") or shutil.which("clang++")
    if not compiler:
        raise RuntimeError("C++ compiler (g++ or clang++) required")
    subprocess.run(
        [compiler, "-O3", "-std=c++17", "-Wall", "-Wextra", str(CPP), "-o", str(BIN)],
        check=True,
    )

    markets, _ = fetch_public_markets(refresh=False)
    rows, _ = feat.build_panel(markets)
    oof_rows, _, _ = pipeline.run_walk_forward(rows, feat.FEATURE_NAMES)
    payload = "".join(f"{r['pred_ensemble']},{r['label']}\n" for r in oof_rows)

    proc = subprocess.run(
        [str(BIN)], input=payload, text=True, capture_output=True, check=True,
    )
    result = json.loads(proc.stdout.strip())
    edge = json.loads((ROOT / "static" / "data" / "edge.json").read_text())
    brier_mkt = edge["headline"]["brier_market"]
    brier_ens = edge["headline"]["brier_model"]

    result.update({
        "algorithm": "PAVA Isotonic Regression (C++17)",
        "source": "quant/cpp/isotonic_pava.cpp",
        "objective": "min Σ(f_i − y_i)² s.t. f_1 ≤ … ≤ f_n",
        "brier_market": brier_mkt,
        "brier_ensemble": brier_ens,
        "brier_skill_vs_market": round(1.0 - result["brier_iso"] / brier_mkt, 6),
        "ece_reduction": round(1.0 - result["ece_iso"] / max(result["ece_raw"], 1e-9), 6),
        "compiler": subprocess.run([compiler, "--version"], text=True, capture_output=True).stdout.splitlines()[0],
        "generated_at_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
    })
    OUT.write_text(json.dumps(result, separators=(",", ":")))
    print(
        f"[cpp] PAVA: {result['n_obs']} OOS obs → {result['n_pools']} monotone pools "
        f"({result['n_merges']} merges) · Brier {result['brier_raw']:.4f} → {result['brier_iso']:.4f} "
        f"· ECE {result['ece_raw']:.4f} → {result['ece_iso']:.4f} · artifact {OUT}"
    )


if __name__ == "__main__":
    main()
