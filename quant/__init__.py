"""Alpha research engine for prediction-market mispricing.

Pure NumPy/public-data pipeline: ingests resolved Polymarket markets and
daily price history, engineers a point-in-time feature panel, trains a
stacked ensemble (L2 logistic, gradient-boosted trees, MLP), and produces
a walk-forward out-of-sample backtest with risk/statistical diagnostics.
"""

__all__ = ["sources", "features", "models", "backtest", "pipeline"]
