import zipfile
from datetime import date

import numpy as np
import polars as pl
import pytest

from pipeline import executive, export, load
from pipeline.executive import (
    FIRST,
    PANDEMIC,
    forecast,
    last_complete,
    predict,
    purchase_month,
    read,
    season,
)

rng = np.random.default_rng(0)
SHAPE = np.array([5, 7, 10, 10, 12, 11, 9, 12, 12, 13, 14, 8]) / 10.25
MONTHS = 152
VALUES = np.tile(SHAPE, 13)[:MONTHS] * 100


@pytest.mark.parametrize("today, expected", [
    (date(2026, 12, 23), (2026, 8)), (date(2026, 12, 19), (2026, 8)), (date(2026, 12, 18), (2026, 7)), (date(2027, 1, 18), (2026, 9)),
])
def test_a_month_is_complete_110_days_after_it_ends(today, expected):
    last = last_complete(today)
    assert (last // 12, last % 12 + 1) == expected


def test_the_forecast_follows_the_season():
    for target in range(MONTHS - 12, MONTHS):
        assert predict(VALUES, target, target - 3) == pytest.approx(VALUES[target])


def test_the_forecast_does_not_look_ahead():
    known = 120
    changed = VALUES.copy()
    changed[known + 1:] = 9e9
    for horizon in (1, 2, 3, 4):
        assert predict(changed, known + horizon, known) == predict(VALUES, known + horizon, known)


def test_the_pandemic_does_not_change_the_season():
    changed = VALUES.copy()
    changed[[t - FIRST for t in PANDEMIC]] *= rng.uniform(0.1, 0.5, len(PANDEMIC))
    assert season(changed, MONTHS - 1, MONTHS - 4) == pytest.approx(season(VALUES, MONTHS - 1, MONTHS - 4))


def test_the_range_holds_the_forecast(monkeypatch):
    monkeypatch.setattr(executive, "LAST", FIRST + MONTHS - 1)
    monkeypatch.setattr(executive, "THIS_MONTH", FIRST + MONTHS + 3)
    future, accuracy = forecast(VALUES * rng.uniform(0.8, 1.2, MONTHS), np.zeros(4))
    assert [(f["y"], f["m"]) for f in future] == [(2026, 9), (2026, 10), (2026, 11), (2026, 12)]
    assert all(f["lo"] < f["v"] < f["hi"] for f in future)
    assert len(accuracy) == 4


def test_a_file_with_other_columns_stops_the_run(tmp_path):
    path = tmp_path / "2020.zip"
    with zipfile.ZipFile(path, "w") as archive:
        archive.writestr("2020_Viagem.csv", "a;b\n1;ação\n".encode("latin-1"))
    assert read(path, "_Viagem.csv", ["x", "y"])["y"].to_list() == ["ação"]
    with pytest.raises(ValueError):
        read(path, "_Viagem.csv", ["x", "y", "z"])


def test_card_months_come_from_the_purchases():
    data = pl.DataFrame({"date": ["", "", "", "28/11/2022", "02/12/2022", "20/12/2022"]})
    assert purchase_month(data) == 2022 * 12 + 11


def test_settled_months_cannot_shrink():
    old = {"travel": [100] * 24}
    assert not load.shrunk(old, {"travel": [100] * 12 + [10] * 13})
    assert load.shrunk(old, {"travel": [80] * 12 + [100] * 13})


class Cursor:
    rowcount = 0

    def execute(self, query):
        self.query = query


def test_the_daily_update_keeps_the_weekly_file():
    cursor = Cursor()
    load.delete_missing(cursor, "site_files")
    assert f"path <> '{export.WEEKLY}'" in cursor.query
    load.delete_missing(cursor, "expenses")
    assert export.WEEKLY not in cursor.query
