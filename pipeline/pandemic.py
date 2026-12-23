"""What would 2020 have looked like without the pandemic?

The forecast model has no pandemic variable: before 2020 it would always be zero, so
nothing could be learned from it. Instead, models that know nothing after February
predict March to December, and the pandemic shows as the gap to the actual spending.
The same exercise in ordinary years tells how far off the method usually is.

Usage: uv run python -m pipeline.pandemic
"""

import polars as pl

from pipeline.clean import CLEAN
from pipeline.forecast import add_newcomers, fit_predict, monthly_panel, newcomers

PANDEMIC_YEAR = 2020
# No general election, no new term, and no recovery from the pandemic.
ORDINARY_YEARS = (2017, 2019, 2024, 2025)
FEBRUARY = 1


def expected_months(years: tuple[int, ...]) -> dict[int, dict[int, float]]:
    """Expected Chamber total for March to December, as seen in February of each year."""
    result: dict[int, dict[int, float]] = {year: {} for year in years}
    for horizon in range(1, 11):
        panel = monthly_panel(horizon)
        outside = newcomers(panel, horizon)
        for year in years:
            target = panel.filter(pl.col("t") == year * 12 + FEBRUARY + horizon)
            train = panel.filter(pl.col("year") < year)
            others = add_newcomers(outside, year).filter(pl.col("t") == year * 12 + FEBRUARY + horizon)
            result[year][FEBRUARY + horizon + 1] = float(fit_predict(train, target).sum()) + others["newcomers"].item()
    return result


def summary() -> dict:
    actual = {
        (year, month): amount
        for year, month, amount in pl.scan_parquet(CLEAN / "*.parquet")
        .filter(pl.col("is_person")).group_by("year", "month").agg(pl.sum("amount")).collect().rows()
    }
    expected = expected_months((PANDEMIC_YEAR, *ORDINARY_YEARS))

    def gap(year: int) -> tuple[float, float]:
        total = sum(expected[year].values())
        difference = sum(actual[year, month] for month in expected[year]) - total
        return difference, 100 * difference / total

    amount, percent = gap(PANDEMIC_YEAR)
    ordinary = [gap(year)[1] for year in ORDINARY_YEARS]
    months = expected[PANDEMIC_YEAR]
    return {
        "year": PANDEMIC_YEAR,
        "months": [
            {"m": m, "v": round(actual[PANDEMIC_YEAR, m]), "expected": round(months[m]) if m in months else None}
            for m in range(1, 13)
        ],
        "gap": round(amount),
        "gapPercent": round(percent, 1),
        "ordinary": [round(min(ordinary), 1), round(max(ordinary), 1)],
    }


if __name__ == "__main__":
    print(summary())
