"""Does a model beat simple guesses at next month's spending?

Rolling origin: each test year is predicted by a model trained only on earlier
years, one month ahead. Air tickets bought by the Chamber are left out.

Usage: uv run python -m pipeline.backtest
"""

import numpy as np
import polars as pl
from sklearn.ensemble import HistGradientBoostingRegressor

from pipeline.clean import CLEAN, POSITIVE_IN_SOURCE

TEST_YEARS = range(2019, 2027)
# Invoices arrive up to three months late, so the newest months are incomplete.
LAST_COMPLETE = 2026 * 12 + 8  # September 2026, as year * 12 + (month - 1)
FEATURES = [
    "lag1", "lag2", "lag3", "lag12", "mean3", "mean6", "mean12", "peers1",
    "month", "election_year", "months_to_election", "term_month",
]


def monthly_panel() -> pl.DataFrame:
    """One row per deputy and month, with zeros for months without spending."""
    spend = (
        pl.scan_parquet(CLEAN / "*.parquet")
        .filter(pl.col("is_person") & ~pl.col("category").str.contains(POSITIVE_IN_SOURCE))
        .with_columns(t=pl.col("year").cast(pl.Int32) * 12 + pl.col("month") - 1)
        .filter(pl.col("t") <= LAST_COMPLETE)
        .group_by("deputy_id", "t")
        .agg(y=pl.sum("amount"))
        .collect()
    )
    months = pl.DataFrame({"t": range(spend["t"].min(), spend["t"].max() + 1)}, schema={"t": pl.Int32})
    panel = (
        spend.select("deputy_id").unique().join(months, how="cross")
        .join(spend, on=["deputy_id", "t"], how="left")
        .with_columns(pl.col("y").fill_null(0))
        .sort("deputy_id", "t")
    )
    lag = lambda n: pl.col("y").shift(n).over("deputy_id")
    mean = lambda n: pl.col("y").shift(1).rolling_mean(n).over("deputy_id")
    year, month = pl.col("t") // 12, pl.col("t") % 12 + 1
    return (
        panel.with_columns(
            lag1=lag(1), lag2=lag(2), lag3=lag(3), lag12=lag(12),
            mean3=mean(3), mean6=mean(6), mean12=mean(12),
            year=year, month=month,
            election_year=(year % 4 == 2).cast(pl.Int8),
            months_to_election=(2026 * 12 + 9 - pl.col("t")) % 48,
            term_month=(pl.col("t") - (2011 * 12 + 1)) % 48,
        )
        # Only deputies known to be active, judged from past months alone.
        .filter(pl.col("mean3") > 0)
        .with_columns(peers1=pl.col("lag1").mean().over("t"))
    )


def wape(actual: np.ndarray, predicted: np.ndarray) -> float:
    return 100 * np.abs(actual - predicted).sum() / np.abs(actual).sum()


def main() -> None:
    panel = monthly_panel()
    rows = []
    for year in TEST_YEARS:
        train, test = panel.filter(pl.col("year") < year), panel.filter(pl.col("year") == year)
        model = HistGradientBoostingRegressor(max_iter=250, learning_rate=0.05, min_samples_leaf=60, random_state=0)
        model.fit(train[FEATURES].to_numpy(), train["y"].to_numpy())
        predictions = {
            "last_month": test["lag1"].to_numpy(),
            "mean_3m": test["mean3"].to_numpy(),
            "model": model.predict(test[FEATURES].to_numpy()),
        }
        row = {"year": year}
        for name, predicted in predictions.items():
            total = (
                test.select("t", "y").with_columns(p=pl.Series(predicted))
                .group_by("t").agg(pl.sum("y"), pl.sum("p"))
            )
            row[f"total_{name}"] = round(wape(total["y"].to_numpy(), total["p"].to_numpy()), 1)
            row[f"deputy_{name}"] = round(wape(test["y"].to_numpy(), predicted), 1)
        rows.append(row)

    result = pl.DataFrame(rows)
    with pl.Config(tbl_cols=-1, tbl_width_chars=160, tbl_hide_dataframe_shape=True):
        print("Error (WAPE, %): Chamber total per month")
        print(result.select("year", pl.col("^total_.*$")))
        print("Error (WAPE, %): each deputy per month")
        print(result.select("year", pl.col("^deputy_.*$")))
        print(result.select(pl.exclude("year").mean().round(1)))


if __name__ == "__main__":
    main()
