"""Monthly spending forecasts, one to three months ahead.

One model per horizon predicts each deputy's month; the Chamber total is their sum.
The backtest is rolling-origin: each year is predicted by models trained only on
earlier years. Its errors also give the forecast range.

Usage: uv run python -m pipeline.forecast
"""

import numpy as np
import polars as pl
from sklearn.ensemble import HistGradientBoostingRegressor

from pipeline.ceiling import monthly_ceilings
from pipeline.clean import CLEAN

TEST_YEARS = range(2019, 2027)
HORIZONS = (1, 2, 3)
# Invoices arrive up to three months late, so the newest months are incomplete.
LAST_COMPLETE = 2026 * 12 + 8  # September 2026, as year * 12 + (month - 1)
LEVELS = ["lag1", "lag2", "lag3", "same_month", "mean3", "mean6", "mean12", "peers"]
CALENDAR = ["month", "election_year", "months_to_election", "term_month"]
# Unspent money adds up during the year and is lost on 31 December.
ALLOWANCE = ["ceiling_known", "balance", "room", "room_per_month"]
# Keeps ratios stable for deputies who spend close to nothing.
MIN_SCALE = 2000


def monthly_panel(horizon: int) -> pl.DataFrame:
    """One row per active deputy and month, with features known `horizon` months before.

    Runs `horizon` months past the last complete one; `y` is null there.
    """
    people = (
        pl.scan_parquet(CLEAN / "*.parquet")
        .filter(pl.col("is_person"))
        .with_columns(t=pl.col("year").cast(pl.Int32) * 12 + pl.col("month") - 1)
        .filter(pl.col("t") <= LAST_COMPLETE)
    )
    spend = people.group_by("deputy_id", "t").agg(y=pl.sum("amount").round(2)).collect()
    states = people.drop_nulls("state").sort("t").group_by("deputy_id").agg(pl.last("state")).collect()
    months = pl.DataFrame({"t": range(spend["t"].min(), LAST_COMPLETE + horizon + 1)}, schema={"t": pl.Int32})
    panel = (
        spend.select("deputy_id").unique().join(months, how="cross")
        .join(spend, on=["deputy_id", "t"], how="left")
        .join(states, on="deputy_id", how="left")
        .join(monthly_ceilings(months["t"].min(), months["t"].max()), on=["state", "t"], how="left")
        .with_columns(
            pl.col("ceiling").fill_null(pl.col("ceiling").mean().over("t")),
            y=pl.when(pl.col("t") <= LAST_COMPLETE).then(pl.col("y").fill_null(0)),
        )
        .sort("deputy_id", "t")
    )

    def lag(n: int) -> pl.Expr:
        return pl.col("y").shift(n).over("deputy_id")

    def mean(n: int) -> pl.Expr:
        return pl.col("y").shift(horizon).rolling_mean(n).over("deputy_id")

    year, month = pl.col("t") // 12, pl.col("t") % 12 + 1
    in_year = ["deputy_id", year]
    in_office = (pl.col("y").fill_null(0) > 0).cum_sum().over(in_year) > 0
    earned = pl.when(in_office).then("ceiling").otherwise(0).cum_sum().over(in_year)
    same_year = month > horizon
    return (
        panel.with_columns(left=earned - pl.col("y").fill_null(0).cum_sum().over(in_year))
        .with_columns(
            ceiling_known=pl.col("ceiling").shift(horizon).over("deputy_id"),
            balance=pl.when(same_year).then(pl.col("left").shift(horizon).over("deputy_id")).otherwise(0),
        )
        .with_columns(room=pl.col("balance") + pl.col("ceiling_known") * pl.min_horizontal(month, horizon))
        .with_columns(room_per_month=pl.col("room") / (13 - month))
        .with_columns(
            lag1=lag(horizon), lag2=lag(horizon + 1), lag3=lag(horizon + 2), same_month=lag(12),
            mean3=mean(3), mean6=mean(6), mean12=mean(12),
            year=year, month=month,
            election_year=(year % 4 == 2).cast(pl.Int8),
            months_to_election=(2026 * 12 + 9 - pl.col("t")) % 48,
            term_month=(pl.col("t") - (2011 * 12 + 1)) % 48,
        )
        # Active deputies only, judged from the months known at forecast time.
        # Rolling means leave tiny residues after spending stops, hence one cent and not zero.
        .filter(pl.col("mean3") > 0.01)
        .with_columns(
            peers=pl.col("lag1").mean().over("t").round(2),
            scale=pl.max_horizontal("mean3", "mean12", pl.lit(MIN_SCALE)),
        )
    )


def inputs(panel: pl.DataFrame) -> np.ndarray:
    """Spending relative to the deputy's own recent level, so that price growth does not matter."""
    levels = panel.select((pl.col(c) / pl.col("scale")).clip(-1, 5) for c in LEVELS)
    allowance = panel.select((pl.col(c) / pl.col("scale")).clip(-3, 20) for c in ALLOWANCE)
    return levels.hstack(allowance).hstack(panel.select(*CALENDAR, "scale")).to_numpy()


def fit_predict(train: pl.DataFrame, test: pl.DataFrame) -> np.ndarray:
    model = HistGradientBoostingRegressor(
        max_iter=250, learning_rate=0.05, min_samples_leaf=60, random_state=0
    )
    ratio = (train["y"] / train["scale"]).clip(-1, 5)
    model.fit(inputs(train), ratio.to_numpy(), sample_weight=train["scale"].to_numpy())
    return model.predict(inputs(test)) * test["scale"].to_numpy()


def wape(actual: pl.Series, predicted: pl.Series) -> float:
    return float(100 * (actual - predicted).abs().sum() / actual.abs().sum())


def backtest(horizon: int) -> pl.DataFrame:
    """Out-of-sample predictions for every deputy and month in the test years."""
    panel = monthly_panel(horizon).filter(pl.col("y").is_not_null())
    parts = []
    for year in TEST_YEARS:
        test = panel.filter(pl.col("year") == year)
        predicted = fit_predict(panel.filter(pl.col("year") < year), test)
        parts.append(
            test.select("deputy_id", "t", "year", "y", naive="lag1", mean3="mean3").with_columns(
                model=pl.Series(predicted)
            )
        )
    return pl.concat(parts)


def scores(result: pl.DataFrame) -> pl.DataFrame:
    totals = result.group_by("year", "t").agg(pl.sum("y", "naive", "mean3", "model"))
    rows = []
    for level, data in (("total", totals), ("deputy", result)):
        for (year,), group in data.group_by("year", maintain_order=True):
            rows.append({"level": level, "year": year} | {
                name: round(wape(group["y"], group[name]), 1) for name in ("naive", "mean3", "model")
            })
    return pl.DataFrame(rows).sort("level", "year")


def forecast_total(horizon: int, history: pl.DataFrame) -> dict:
    """Forecast for `horizon` months after the last complete one, with an 80% range."""
    panel = monthly_panel(horizon)
    future = panel.filter(pl.col("t") == LAST_COMPLETE + horizon)
    value = float(fit_predict(panel.filter(pl.col("y").is_not_null()), future).sum())

    totals = history.group_by("t").agg(pl.sum("y", "model"))
    ratio = (totals["y"] / totals["model"]).to_numpy()
    low, high = np.quantile(ratio, [0.1, 0.9])
    t = LAST_COMPLETE + horizon
    return {"year": t // 12, "month": t % 12 + 1, "value": value, "low": value * low, "high": value * high}


if __name__ == "__main__":
    for horizon in HORIZONS:
        result = backtest(horizon)
        table = scores(result)
        print(f"\n{horizon} month(s) ahead, WAPE %")
        with pl.Config(tbl_rows=-1, tbl_hide_dataframe_shape=True, tbl_hide_column_data_types=True):
            print(table if horizon == 1 else table.group_by("level").agg(pl.mean("naive", "mean3", "model").round(1)))
            if horizon == 1:
                print(table.group_by("level").agg(pl.mean("naive", "mean3", "model").round(1)))
        print({k: round(v / 1e6, 1) if v > 9999 else v for k, v in forecast_total(horizon, result).items()})
