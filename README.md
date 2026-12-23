# PredictView — Quantitative Research Terminal

**A full-stack machine learning and quantitative research platform for prediction market microstructure, probabilistic forecasting, and systematic strategy evaluation.**

[![Live Demo](https://img.shields.io/badge/Live_Demo-PredictView-00C853?style=for-the-badge)](https://prediction-market-analyses.vercel.app/)

![Python](https://img.shields.io/badge/Python-3776AB?style=flat-square&logo=python&logoColor=white)
![C++17](https://img.shields.io/badge/C++17-00599C?style=flat-square&logo=cplusplus&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=flat-square&logo=javascript&logoColor=black)
![Flask](https://img.shields.io/badge/Flask-000000?style=flat-square&logo=flask)
![DuckDB](https://img.shields.io/badge/DuckDB-FFF000?style=flat-square&logo=duckdb&logoColor=black)
![NumPy](https://img.shields.io/badge/NumPy-013243?style=flat-square&logo=numpy)
![Pandas](https://img.shields.io/badge/Pandas-150458?style=flat-square&logo=pandas)
![Plotly](https://img.shields.io/badge/Plotly-3F4F75?style=flat-square&logo=plotly)
![Vercel](https://img.shields.io/badge/Vercel-000000?style=flat-square&logo=vercel)
![License](https://img.shields.io/badge/License-MIT-blue?style=flat-square)

---

## Overview

PredictView brings quantitative research, machine learning, statistical inference, and interactive data visualization into a unified research terminal.

The platform combines twelve market microstructure studies spanning over 400 million Kalshi and Polymarket trades with a market-anchored machine learning ensemble trained and evaluated on publicly available resolved prediction markets.

Rather than treating prediction markets as conventional classification problems, PredictView uses prevailing market-implied probabilities as an information-rich prior and learns residual adjustments through complementary statistical and machine learning models.

The system spans the complete engineering lifecycle: data ingestion, feature engineering, model training, chronological validation, probability calibration, execution simulation, API development, browser-native inference, automated testing, and serverless deployment.

**[Explore the live research terminal →](https://prediction-market-analyses.vercel.app/)**

---

## Table of Contents

- [At a Glance](#at-a-glance)
- [Key Features](#key-features)
- [System Architecture](#system-architecture)
- [Machine Learning Methodology](#machine-learning-methodology)
- [Model Evaluation and Statistical Validation](#model-evaluation-and-statistical-validation)
- [Market Microstructure Research](#market-microstructure-research)
- [Execution Simulation](#execution-simulation)
- [Technology Stack](#technology-stack)
- [Repository Structure](#repository-structure)
- [Getting Started](#getting-started)
- [Reproducing the Research Pipeline](#reproducing-the-research-pipeline)
- [REST API Reference](#rest-api-reference)
- [Software Engineering and Testing](#software-engineering-and-testing)
- [Performance-Oriented Design](#performance-oriented-design)
- [Deployment](#deployment)
- [Data Sources and Attribution](#data-sources-and-attribution)
- [Research Limitations](#research-limitations)
- [License](#license)

---

## At a Glance

| Metric | Implementation |
|---|---|
| Historical trade coverage | 400M+ trades |
| Prediction market venues | Kalshi and Polymarket |
| Market microstructure studies | 12 |
| Predictive features | 14 |
| Forecast horizons | 30, 14, 7, 3 and 1 days |
| Predictive components | Market prior, Ridge Logistic Regression, GBDT, MLP |
| Ensemble optimization | Simplex-constrained stacking |
| Statistical resampling | 2,000 bootstrap resamples |
| Frontend rendering | 60 FPS Canvas-based visualization |
| Cross-runtime inference parity | Verified to 9 decimal places |
| Calibration implementation | C++17 Pool Adjacent Violators Algorithm |
| Deployment | Serverless Flask application on Vercel |

---

## Key Features

### 1. Market-Anchored Machine Learning Engine

A probabilistic forecasting pipeline that learns incremental predictive information beyond prevailing market-implied probabilities.

- Ridge-regularized logistic regression for interpretable linear adjustments.
- Gradient-boosted decision trees for nonlinear feature interactions.
- Multilayer perceptron for nonlinear residual probability estimation.
- Simplex-constrained ensemble stacking using chronological out-of-fold predictions.
- Temperature scaling for probability calibration.
- Point-in-time feature engineering designed to prevent look-ahead leakage.

### 2. Interactive Quantitative Research Terminal

A responsive frontend designed to make complex quantitative models and statistical diagnostics directly explorable.

- Interactive Plotly visualizations for market behavior and model performance.
- Canvas-based, 60 FPS rendering of out-of-sample equity, edge, and skill series.
- Real-time crosshair inspection and momentum indicators.
- GSAP-powered animations and scroll-driven algorithm walkthroughs.
- Floating navigation, kinetic venue marquees, magnetic buttons, and pointer spotlights.
- Responsive layouts, keyboard navigation, and platform-level filtering.
- Mathematical model specifications rendered with KaTeX.
- Geist and Geist Mono typography with a graphite-inspired visual design.

### 3. Browser-Native ML Inference

The Live Edge Simulator executes the exported machine learning ensemble directly in JavaScript.

The browser reproduces:

- Feature transformations.
- Market-anchored logistic regression.
- Gradient-boosted tree traversal.
- Neural network forward propagation.
- Ensemble weighting.
- Temperature calibration.

Interactive inference requires no additional server request or online model training.

Automated Python–JavaScript parity tests verify inference consistency to **nine decimal places**.

### 4. Quantitative Backtesting and Risk Analytics

An execution-aware simulation framework evaluates model-generated signals under explicit market friction assumptions.

- Fractional Kelly position sizing.
- Bid–ask spread and slippage modeling.
- Minimum predictive-edge constraints.
- Bootstrap confidence intervals for simulated returns.
- Deflated Sharpe ratio.
- Position sizing and decision-threshold sensitivity analysis.
- Chronological fold consistency and realized signal diagnostics.

### 5. Algorithm Atlas

An interactive technical reference documenting the mathematical foundations, learned parameters, and empirical outcomes of the platform's algorithms.

The atlas covers:

- Logistic regression and L2 regularization.
- Gradient-boosted decision trees.
- Multilayer perceptrons and Adam optimization.
- Constrained ensemble stacking.
- Temperature scaling.
- Isotonic regression and PAVA.
- Monte Carlo Kelly estimation.
- Lorenz curves and Gini coefficients.
- Maker–taker decomposition.
- Spread elasticity and market calibration.

Each algorithm is presented through an **ALGO / LEARNED / OUTCOME** framework, connecting mathematical specifications to learned parameters and empirical results.

---

## System Architecture

```mermaid
flowchart TD
    A[Historical Market Data] --> C[Data Processing]
    B[Public Polymarket APIs] --> C

    C --> D[Point-in-Time Feature Engineering]
    C --> E[Market Microstructure Analysis]

    D --> F[Market-Implied Prior]
    D --> G[Ridge Logistic Regression]
    D --> H[Gradient-Boosted Decision Trees]
    D --> I[Multilayer Perceptron]

    F --> J[Constrained Ensemble Stacking]
    G --> J
    H --> J
    I --> J

    J --> K[Temperature Calibration]
    K --> L[Walk-Forward Evaluation]

    L --> M[Execution Backtest]
    L --> N[C++17 Calibration Audit]

    M --> O[Versioned JSON Research Artifact]
    N --> O
    E --> P[Microstructure Chart Artifacts]

    O --> Q[Flask REST API]
    P --> Q

    Q --> R[Interactive Research Terminal]
    O --> S[Browser-Native ML Inference]
    S --> R
```

### Architectural Design Principles

| Principle | Implementation |
|---|---|
| Separation of concerns | Independent research, model, backtesting, API, and presentation modules |
| Reproducibility | Deterministic offline research artifacts and explicit model configurations |
| Performance | Precomputed research outputs and client-side inference |
| Scalability | Columnar analytical data processing using Apache Parquet and DuckDB |
| Reliability | Automated model, API, artifact, and cross-runtime consistency tests |
| Maintainability | Modular Python research pipeline and independent frontend components |
| Deployment efficiency | Serverless application serving precomputed artifacts without runtime training |

---

## Machine Learning Methodology

### Problem Formulation

Let $\pi$ represent the prevailing market-implied probability and $x$ represent the point-in-time feature vector.

Instead of estimating the outcome probability from an uninformed prior, each residual learner uses the market price as its starting point.

The general model formulation is:

$$
\operatorname{logit}(p)
=
\operatorname{logit}(\pi)+f_{\theta}(x)
$$

Here, the model learns an adjustment to the market's implied log-odds.

This architecture explicitly incorporates market information rather than requiring the model to reconstruct the market prior from scratch.

### Feature Engineering

Fourteen features capture complementary characteristics of market behavior:

- Market-implied probability.
- Log-odds and probability curvature.
- Time remaining until scheduled resolution.
- Historical price momentum.
- Realized volatility.
- Historical price range.
- Feature interactions.

Features are constructed at five forecast horizons:

$$
H = \{30,14,7,3,1\}
$$

Only observations satisfying the following probability bounds are included:

$$
0.01 < \pi < 0.99
$$

Post-close observations and resolution prints are excluded to reduce information leakage.

### Model 1 — Ridge Logistic Regression

A regularized linear residual model provides an interpretable adjustment to the market prior.

$$
\operatorname{logit}(p)
=
\operatorname{logit}(\pi)+\beta^{T}z(x)
$$

| Hyperparameter | Configuration |
|---|---|
| Regularization | L2 / Ridge |
| Regularization strength | 5 |
| Input | Standardized point-in-time features |
| Output | Residual log-odds adjustment |

### Model 2 — Residual Gradient Boosting

A gradient-boosted tree ensemble captures nonlinear relationships and feature interactions.

$$
F_M(x)
=
\operatorname{logit}(\pi)
+
\nu\sum_{m=1}^{M}h_m(x)
$$

| Hyperparameter | Configuration |
|---|---|
| Number of trees | 38 |
| Maximum depth | 2 |
| Learning rate | 0.055 |
| Initialization | Market log-odds |

### Model 3 — Residual Neural Network

A compact multilayer perceptron learns nonlinear residual adjustments.

$$
\operatorname{logit}(p)
=
\operatorname{logit}(\pi)+\operatorname{MLP}(z(x))
$$

```mermaid
flowchart LR
    A["Input Layer: 14 Features"] --> B["Hidden Layer: 8 Neurons"]
    B --> C["Hidden Layer: 4 Neurons"]
    C --> D["Output: 1 Residual Logit"]
    D --> E["Market-Anchored Probability"]
```

| Hyperparameter | Configuration |
|---|---|
| Architecture | 14 → 8 → 4 → 1 |
| Hidden activation | Tanh |
| Optimizer | Adam |
| Regularization | L2 |

### Model 4 — Constrained Ensemble Stacking

The ensemble combines the original market prior and the three residual learners.

Stacking weights are learned using expanding-window, out-of-fold predictions subject to non-negativity and simplex constraints.

$$
w_i\geq0,\qquad\sum_i w_i=1
$$

The market prior retains at least 30% of the ensemble weight:

$$
w_{\text{market}}\geq0.30
$$

A complexity penalty and subsequent shrunk temperature calibration provide additional controls against overfitting.

---

## Model Evaluation and Statistical Validation

### Chronological Walk-Forward Evaluation

Financial and market data are inherently time-dependent. Random train–test splits can therefore introduce unrealistic information leakage.

PredictView uses chronological expanding-window evaluation, ensuring that model estimation and ensemble optimization use observations preceding their evaluation periods.

```text
                     Chronological Time →

Fold 1: [ Training ] [ Evaluation ]
Fold 2: [      Training      ] [ Evaluation ]
Fold 3: [           Training           ] [ Evaluation ]
Fold 4: [                Training                ] [ Evaluation ]
```

### Evaluation Metrics

| Metric | Purpose |
|---|---|
| Brier Score | Measures probabilistic forecasting error |
| Log Loss | Penalizes inaccurate and overconfident predictions |
| Brier Skill Score | Compares predictive performance against a baseline |
| Expected Calibration Error | Measures probability calibration |
| Reliability Curves | Compares predicted and empirical probabilities |
| Wilson Intervals | Estimates uncertainty around observed proportions |
| Bootstrap Confidence Intervals | Quantifies uncertainty in simulated returns |
| Deflated Sharpe Ratio | Adjusts risk-adjusted performance for statistical biases |
| Horizon Term Structure | Evaluates predictive behavior across forecast horizons |
| Fold Consistency | Examines stability across chronological evaluation periods |

### Brier Score

$$
BS=\frac{1}{N}\sum_{i=1}^{N}(p_i-y_i)^2
$$

### Brier Skill Score

$$
BSS=1-\frac{BS_{\text{model}}}{BS_{\text{market}}}
$$

### Binary Log Loss

$$
LL=-\frac{1}{N}\sum_{i=1}^{N}
[y_i\log(p_i)+(1-y_i)\log(1-p_i)]
$$

### C++17 Isotonic Calibration Audit

The platform includes a native C++17 implementation of isotonic regression using the Pool Adjacent Violators Algorithm (PAVA).

The implementation provides an additional calibration assessment of out-of-sample probability predictions through monotonic block merging.

Source: [`quant/cpp/isotonic_pava.cpp`](quant/cpp/isotonic_pava.cpp)

---

## Market Microstructure Research

PredictView includes twelve original field studies covering historical activity across Kalshi and Polymarket.

The research explores market structure through statistical estimators, distributional analysis, calibration diagnostics, and interactive visualizations.

Analytical capabilities include:

- Liquidity and trading activity analysis.
- Market probability calibration.
- Maker–taker decomposition.
- Concentration analysis using Lorenz curves and Gini coefficients.
- Spread elasticity.
- Cross-venue market comparisons.
- Market behavior and trading-pattern diagnostics.

Historical data is processed using **Apache Parquet and DuckDB**, allowing analytical workloads to operate over columnar datasets.

---

## Execution Simulation

The backtesting engine translates probabilistic forecasts into hypothetical trading decisions under explicit execution constraints.

### Default Simulation Configuration

| Parameter | Configuration |
|---|---|
| Quoted spread | 1¢ |
| Slippage | 0.5¢ |
| Minimum predictive edge | 3¢ |
| Position sizing | Capped quarter-Kelly |
| Decision frequency | One executable decision per market |
| Uncertainty estimation | Bootstrap resampling |

### Kelly Criterion

For a binary position with estimated win probability $p$ and net payout odds $b$, the full Kelly fraction is:

$$
f^*=\frac{bp-(1-p)}{b}
$$

The execution simulator applies fractional sizing and position caps rather than unrestricted full-Kelly exposure.

Simulation results are research outputs and do not represent live trading performance.

---

## Technology Stack

| Layer | Technologies |
|---|---|
| Programming Languages | Python, C++17, JavaScript, HTML5, CSS3 |
| Frontend Engineering | Vanilla JavaScript, Canvas 2D, GSAP, ScrollTrigger, Plotly.js, KaTeX |
| Backend Engineering | Flask, REST APIs, Client–Server Architecture |
| Machine Learning | Ridge Logistic Regression, GBDT, MLP, Ensemble Learning, Isotonic Regression |
| Numerical Computing | NumPy, Pandas |
| Data Engineering | DuckDB, Apache Parquet, JSON, Public Data APIs |
| Quantitative Methods | Monte Carlo, Bootstrapping, Kelly Criterion, Statistical Calibration |
| Testing | Python unittest, Node.js, API Testing, Cross-Runtime Inference Validation |
| Deployment | Vercel, Serverless Architecture |
| Version Control | Git, GitHub |

---

## Repository Structure

```text
prediction-market-analyses/
├── app.py                    # Flask application and REST API
├── api/
│   └── index.py              # Vercel serverless entrypoint
├── vercel.json                # Deployment configuration
├── advanced_analysis.py       # Microstructure analysis orchestrator
├── analyses/                 # Modular market research studies
├── quant/
│   ├── sources.py             # Public API ingestion and caching
│   ├── features.py            # Point-in-time feature engineering
│   ├── models.py              # Predictive models and ensemble
│   ├── backtest.py            # Execution simulation and risk metrics
│   ├── pipeline.py            # Walk-forward research orchestration
│   └── cpp/
│       └── isotonic_pava.cpp  # Native C++17 calibration audit
├── scripts/
│   ├── build_edge.py          # Research artifact generation
│   └── run_cpp_assessment.py  # Native calibration evaluation
├── tests/
│   └── test_quant.py          # Automated integration and parity tests
├── static/
│   ├── css/
│   │   └── style.css          # Responsive frontend styles
│   ├── js/
│   │   └── app.js             # Visualization and browser inference
│   ├── charts/
│   └── data/
│       ├── analyses.json      # Microstructure study metadata
│       ├── edge.json          # Exported ML research artifact
│       └── charts/
├── templates/
│   └── index.html             # Research terminal interface
├── requirements.txt
├── pyproject.toml
└── README.md
```

---

## Getting Started

### Prerequisites

- Python
- pip
- Git
- Node.js for browser-inference parity testing
- A C++17-compatible compiler for the calibration audit

### Installation

```bash
git clone https://github.com/vraj00222/prediction-market-analyses-.git
cd prediction-market-analyses-

python -m venv .venv
source .venv/bin/activate

pip install -r requirements.txt
```

On Windows, activate the environment using:

```powershell
.venv\Scripts\activate
```

### Run Locally

```bash
python app.py
```

Open the application at:

```text
http://localhost:5050
```

The application reads committed research artifacts at runtime. No additional model training or external market API requests are required to serve the dashboard.

---

## Reproducing the Research Pipeline

### Rebuild the ML Research Artifact

```bash
# Rebuild using cached public market data
python scripts/build_edge.py

# Refresh public market data and rebuild
python scripts/build_edge.py --refresh

# Refresh with a specified market limit
python scripts/build_edge.py --refresh --limit 900
```

The pipeline retrieves resolved binary market metadata and historical YES-token prices, constructs point-in-time features, performs walk-forward model evaluation, and exports a deterministic research artifact.

Generated artifact:

```text
static/data/edge.json
```

Raw API responses are cached locally under `.cache/public/` and excluded from version control.

### Run the Native C++ Calibration Assessment

```bash
python scripts/run_cpp_assessment.py
```

### Regenerate Historical Microstructure Studies

```bash
MPLBACKEND=Agg uv run python advanced_analysis.py
```

Generated outputs:

- `output/rookie/`
- `static/charts/`
- `static/data/charts/`

---

## REST API Reference

| Method | Endpoint | Description |
|---|---|---|
| GET | `/` | Interactive research terminal |
| GET | `/api/edge` | Exported ML research artifact |
| GET | `/api/cpp-assessment` | Native C++ calibration assessment |
| GET | `/api/data` | Complete analysis dataset |
| GET | `/api/overview` | Aggregate market statistics |
| GET | `/api/analyses` | Microstructure study metadata |
| GET | `/api/analysis/<id>` | Individual study details |
| GET | `/charts/<filename>` | Historical chart image |
| GET | `/api/chart-data/<file>` | Plotly-com
