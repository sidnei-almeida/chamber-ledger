import random
from datetime import date

import polars as pl

from pipeline import forecast


def test_deputies_leave_the_panel_after_they_stop_spending(tmp_path, monkeypatch):
    start = forecast.LAST_COMPLETE - 23
    months = [(start + i) for i in range(24)]
    rows = [{"deputy_id": 1, "t": t, "amount": 48123.37} for t in months]
    # Uneven amounts leave a rounding residue in rolling means after spending stops.
    amounts = random.Random(0)
    rows += [
        {"deputy_id": deputy, "t": t, "amount": round(amounts.uniform(1, 90_000), 2)}
        for deputy in range(2, 40) for t in months[:8]
    ]
    data = pl.DataFrame(rows).select(
        "deputy_id", "amount", year=pl.col("t") // 12, month=pl.col("t") % 12 + 1, is_person=True, state=pl.lit("SP")
    )
    data.write_parquet(tmp_path / "data.parquet")
    monkeypatch.setattr(forecast, "CLEAN", tmp_path)

    panel = forecast.monthly_panel(1).filter(pl.col("deputy_id") > 1)
    assert panel["t"].max() == months[7] + 3


def test_a_month_is_complete_80_days_after_it_ends():
    def month(day):
        return divmod(forecast.last_complete(date.fromisoformat(day)), 12)

    assert month("2026-12-18") == (2026, 7)  # 79 days after September
    assert month("2026-12-19") == (2026, 8)
    assert month("2026-12-22") == (2026, 8)
    assert month("2027-01-05") == (2026, 8)
    assert month("2027-04-21") == (2027, 0)


def test_newcomers_are_estimated_from_the_same_moment_of_earlier_terms():
    outside = pl.DataFrame({
        "t": [1, 2, 3, 4, 5], "year": [2015, 2015, 2019, 2019, 2023], "moment": [0, -1, 0, -1, 0],
        "share": [200.0, 4.0, 240.0, 6.0, 999.0], "ceiling": [10.0] * 5, "chamber": [1.0] * 5,
    })
    estimate = forecast.add_newcomers(outside, 2023)
    assert estimate["newcomers"].to_list() == [2200.0]  # 2023 itself is never used
    # A moment that never happened before falls back to an ordinary month.
    unseen = outside.with_columns(moment=pl.when(pl.col("year") == 2023).then(2).otherwise("moment"))
    assert forecast.add_newcomers(unseen, 2023)["newcomers"].to_list() == [50.0]
