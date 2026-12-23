git clone git@github.com:vraj00222/prediction-market-analyses-.git
pip install -r requirements.txt

# Prediction Market Analysis — Quant Research Terminal

A research terminal for prediction markets: twelve microstructure field studies over 400M+ [Kalshi](https://kalshi.com) and [Polymarket](https://polymarket.com) trades, paired with a walk-forward, market-anchored ML ensemble built on public resolved Polymarket markets.

The original microstructure dataset is [Jon Becker's open dataset](https://github.com/Jon-Becker/prediction-market-analysis). The alpha engine uses unauthenticated public Polymarket APIs only.

---

## Features

- **Quant Research Terminal UI** — filmic graphite grading, Geist / Geist Mono typography, single phosphor accent, floating island nav, kinetic venue marquee, magnetic buttons, pointer spotlights, GSAP ScrollTrigger choreography, KaTeX specifications and Plotly diagnostics
- **Liveline-inspired OOS Tape** — one-canvas 60fps interpolated equity/edge/skill/fold series with 60fps value overlay, momentum arrows, floating order-flow labels and crosshair scrubbing, driven entirely by the committed artifact
- **Algorithm Atlas** — every model and statistical estimator in the codebase (ML stack, Monte Carlo Kelly, Lorenz/Gini, calibration surface, maker–taker decomposition, spread elasticity) plus a **C++17 PAVA isotonic calibration audit** (`quant/cpp/isotonic_pava.cpp`), each presented as ALGO / LEARNED / OUTCOME
- **Scroll-driven Algorithm Walkthrough** — pinned horizontal specification of all six model stages (market prior, ridge logit, residual GBDT, residual MLP, simplex stacking, Kelly execution) with animated SVG schematics, ALGO / LEARNED / OUTCOME triads and hyperparameters
- **Alpha Engine** — market-anchored ridge logit, residual GBDT and residual MLP, simplex-constrained stacking with temperature calibration
- **Live Edge Simulator** — runs the exported ensemble (all four components + tree traversal + stacking temperature) directly in the browser with no server call
- **Walk-Forward Audit** — expanding-window inner OOF stacking, chronological folds, reliability curves, Wilson intervals, ECE, Brier/log-loss skill, horizon term structure, feature attribution
- **Execution Backtest** — half-spread + slippage friction, fractional Kelly sizing, bootstrap ROI CI, threshold/Kelly sweeps, deflated Sharpe ratio, fold consistency, realised signal tape
- **12 Original Field Studies** — all existing analyses, descriptions, chart JSONs and PNGs preserved unchanged
- Platform switcher (All / Kalshi / Polymarket), keyboard navigation, responsive design

---

## Project Structure

```
├── app.py                  # Flask server (page + API routes)
├── api/index.py            # Vercel serverless entrypoint
├── vercel.json             # Vercel build/route config
├── advanced_analysis.py    # Orchestrates all original advanced analyses
├── analyses/               # Original modular analysis code
├── quant/                  # Public-data alpha research engine
│   ├── sources.py          # Polymarket Gamma + Data API fetch/cache
│   ├── features.py         # Point-in-time panel, 14 features, 5 horizons
│   ├── models.py           # Ridge logit, GBDT, MLP, anchored stacker, metrics
│   ├── backtest.py         # Execution sim, Kelly, bootstrap, deflated Sharpe
│   └── pipeline.py         # Walk-forward orchestration & artifact export
├── quant/cpp/
│   └── isotonic_pava.cpp   # C++17 isotonic calibration audit (PAVA)
├── scripts/
│   ├── build_edge.py       # Offline CLI to rebuild static/data/edge.json
│   └── run_cpp_assessment.py # Compile + run C++ PAVA on OOS predictions
├── tests/
│   └── test_quant.py       # Pipeline, artifact, API & JS inference parity
├── static/
│   ├── css/style.css
│   ├── js/app.js
│   ├── charts/             # Original committed chart PNGs
│   └── data/
│       ├── analyses.json   # Original 12-analysis metadata
│       ├── edge.json       # Committed alpha research artifact
│       └── charts/         # Original chart JSON data for Plotly
├── templates/index.html
├── requirements.txt / pyproject.toml
├── README.md
```

---

## Quick Start

```bash
git clone git@github.com:vraj00222/prediction-market-analyses-.git
cd prediction-market-analyses-
pip install -r requirements.txt
python app.py
# Open http://localhost:5050
```

The dashboard reads `static/data/edge.json` via `/api/edge` at runtime — no model training, external API calls or extra Python packages are needed to serve it.

---

## Rebuilding the Alpha Research Artifact

```bash
python scripts/build_edge.py                     # rebuild from cached raw panel
python scripts/build_edge.py --refresh           # re-fetch public APIs, then rebuild
python scripts/build_edge.py --refresh --limit 900
python scripts/run_cpp_assessment.py             # compile + run C++17 PAVA calibration audit
```

The script fetches closed binary markets from the Polymarket Gamma API and daily YES-token price history from the Data API, caches raw payloads under `.cache/public/` (gitignored), and writes a compact deterministic artifact to `static/data/edge.json`.

### Methodology in brief

For each resolved market, point-in-time snapshots are taken at 30, 14, 7, 3 and 1 days before scheduled close (`0.01 < price < 0.99`, no post-close or resolution prints). Fourteen features describe implied level, log-odds, curvature, horizon, momentum, realised volatility, range and interactions.

Three residual learners are anchored to the market log-odds so their priors start at the efficient-market price rather than 50/50:

- **Ridge logit:** `logit p = logit π + βᵀ z(x)`, λ = 5
- **Residual GBDT:** `F_M = logit π + ν Σ h_m(x)`, 38 trees, depth 2, ν = 0.055
- **Residual MLP:** `logit p = logit π + MLP(z)`, 14→8→4→1 tanh network, Adam + L2

A simplex-constrained stacker learns component weights from expanding-window inner out-of-fold predictions with a complexity penalty and at least 30% weight on the market prior, followed by shrunk temperature scaling. One executable decision per market (closest snapshot to resolution) is traded under 1¢ spread + 0.5¢ slippage, 3¢ minimum edge and capped ¼ Kelly. Performance is audited with Brier skill, ECE, Wilson intervals, bootstrapped ROI and deflated Sharpe.

---

## Running Original Analyses

To regenerate the original twelve analyses and chart artifacts:

```bash
MPLBACKEND=Agg uv run python advanced_analysis.py
```

- Output PNGs: `output/rookie/` and `static/charts/`
- Output JSONs: `static/data/charts/`

---

## Tests

```bash
python -m unittest discover -s tests -v
```

Covers feature construction, anchored models, execution/backtest metrics, walk-forward fold integrity, artifact schema, Flask endpoints and a Node-based parity check proving the browser simulator reproduces the exported Python ensemble to 9 decimal places.

---

## API Endpoints

| Endpoint                  | Description                                   |
|---------------------------|-----------------------------------------------|
| `/`                       | Research terminal page                        |
| `/api/edge`               | Alpha engine artifact (walk-forward ML research) |
| `/api/cpp-assessment`     | C++17 PAVA isotonic calibration audit            |
| `/api/data`               | Full dataset (overview + 12 analyses)         |
| `/api/overview`           | Top-level stats only                          |
| `/api/analyses`           | List of analyses (metadata)                   |
| `/api/analysis/<id>`      | Single analysis detail                        |
| `/charts/<filename>`      | Original chart image                          |
| `/api/chart-data/<file>`  | Original chart JSON for Plotly                |

---

## Deployment

`api/index.py` and `vercel.json` provide a Vercel serverless entrypoint for the Flask app, including the committed `templates/` and `static/` assets. The runtime only reads JSON; the offline research pipeline is never triggered by a request.

---

## Tech Stack

- **Backend:** Flask, NumPy, Pandas (offline research); Vercel Python runtime
- **Frontend:** Vanilla JS, GSAP + ScrollTrigger, Plotly.js, KaTeX, CSS custom properties, Canvas 2D
- **Data:** Apache Parquet via DuckDB (original analyses), public Polymarket JSON APIs (alpha engine)

---

## Disclaimer

Public resolved-market cohorts carry survivorship, volume-threshold and daily-candle limitations. All probabilities, signals and returns shown are research simulations, not investment advice.

---

## License

MIT
