"""How the experiments are compared: yearly error, and whether a gain is more than luck."""

import numpy as np
import polars as pl

from pipeline.forecast import wape


def yearly_error(totals: pl.DataFrame, *models: str) -> pl.DataFrame:
    """WAPE of the Chamber's monthly total, one row per test year."""
    return pl.DataFrame([
        {"year": year} | {model: wape(group["y"], group[model]) for model in models}
        for (year,), group in totals.group_by("year", maintain_order=True)
    ])


def bootstrap_gain(
    totals: pl.DataFrame, old: str, new: str, block: int = 6, draws: int = 4000
) -> tuple[float, float, float]:
    """Error points that `new` saves over `old`, with a 95% interval.

    Resamples blocks of consecutive months, because the errors of neighbouring months are alike.
    """
    totals = totals.sort("t")
    y = totals["y"].to_numpy()
    gain = np.abs(y - totals[old].to_numpy()) - np.abs(y - totals[new].to_numpy())
    n = len(y)
    starts = np.random.default_rng(0).integers(0, n, (draws, n // block + 1))
    index = ((starts[:, :, None] + np.arange(block)) % n).reshape(draws, -1)[:, :n]
    samples = 100 * gain[index].sum(1) / y[index].sum(1)
    low, high = np.quantile(samples, [0.025, 0.975])
    return float(100 * gain.sum() / y.sum()), float(low), float(high)
