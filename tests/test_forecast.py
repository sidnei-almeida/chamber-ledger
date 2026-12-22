import random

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
