import json
import urllib.error
import zipfile
from datetime import date

import numpy as np
import polars as pl
import pytest

from pipeline import executive, export, load
from pipeline.executive import (
    CARD,
    FIRST,
    JOINED_LATER,
    PANDEMIC,
    TRIP,
    cards,
    download,
    forecast,
    last_complete,
    ministers_of_2019,
    predict,
    purchase_month,
    read,
    season,
    travel_files,
    trips_of,
    without_farewells,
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


def test_the_range_holds_the_forecast():
    future, accuracy = forecast(VALUES * rng.uniform(0.8, 1.2, MONTHS), np.zeros(4))
    assert [(f["y"], f["m"]) for f in future] == [(2026, 9), (2026, 10), (2026, 11), (2026, 12)]
    assert all(f["lo"] < f["v"] < f["hi"] for f in future)
    assert len(accuracy) == 4


def test_the_simple_method_is_not_judged_by_repeating_the_pandemic():
    changed = VALUES.copy()
    changed[[t - FIRST for t in PANDEMIC]] *= 0.1
    assert forecast(changed, np.zeros(1))[1] == [{"horizon": 1, "naive": 0, "model": 0}]


def zipped(path, member, columns, rows):
    path.parent.mkdir(parents=True, exist_ok=True)
    text = "\n".join(";".join(f'"{v}"' for v in row) for row in [columns, *rows])
    with zipfile.ZipFile(path, "w") as archive:
        archive.writestr(f"{path.stem}{member}", text.encode("latin-1"))
    return path


def test_columns_are_found_by_name(tmp_path):
    path = zipped(tmp_path / "2020.zip", "_Viagem.csv", ["Valor diárias", "x", "Nome"], [["1.234,56", "", "Zoé"]])
    assert read(path, "_Viagem.csv", {"Nome": "name", "Valor diárias": "daily"}).rows() == [("Zoé", "1.234,56")]
    with pytest.raises(ValueError, match="Função"):
        read(path, "_Viagem.csv", {"Função": "role"})


def test_amounts_in_another_format_stop_the_run(tmp_path):
    path = zipped(tmp_path / "2020.zip", "_Viagem.csv", ["Valor diárias"], [["1234.56"]])
    with pytest.raises(ValueError, match="format"):
        read(path, "_Viagem.csv", {"Valor diárias": "daily"})


def trip(**changes):
    row = {"status": "Realizada", "top": "Ministério da Saúde", "agency": "Fiocruz", "name": "ANA", "role": "-1", "start": "10/03/2022",
           "end": "12/03/2022", "daily": "100,00", "tickets": "50,00", "returned": "10,00", "other": "0,00"} | changes
    return [row[short] for short in TRIP.values()]


def test_an_agency_to_leave_out_cannot_disappear(tmp_path):
    later = [trip(agency=name) for name in JOINED_LATER]
    totals, _ = trips_of(zipped(tmp_path / "2022.zip", "_Viagem.csv", TRIP, [trip(), *later]))
    assert totals.rows() == [(2022 * 12 + 2, "Ministério da Saúde", 140.0, 1)]
    with pytest.raises(ValueError, match="Marinha"):
        trips_of(zipped(tmp_path / "2022.zip", "_Viagem.csv", TRIP, [trip(), *[row for row in later if "Comando da Marinha" not in row]]))


def test_who_was_a_minister_in_2019():
    house, school = "Presidência da República", "Ministério da Educação"
    data = pl.DataFrame([
        ("WEINTRAUB", school, "-1", date(2019, 5, 17)), ("WEINTRAUB", school, "CNE-0001", date(2019, 9, 1)),
        ("RICARDO VELEZ RODRIGUEZ", school, "-1", date(2019, 1, 17)), ("RICARDO VELEZ RODRIGUEZ", school, "-1", date(2019, 6, 2)),
        ("JORGE ANTONIO DE OLIVEIRA FRANCISCO", house, "-1", date(2019, 1, 31)), ("JORGE ANTONIO DE OLIVEIRA FRANCISCO", house, "CNE-0001", date(2019, 9, 2)),
        ("SOMEONE", house, "-1", date(2019, 3, 1)),
    ], schema=["name", "top", "role", "start"], orient="row")
    assert sorted((name.split()[0], start.month) for name, _, _, start in ministers_of_2019(data).rows()) == [
        ("JORGE", 9), ("RICARDO", 1), ("WEINTRAUB", 5), ("WEINTRAUB", 9),
    ]


def test_ministers_of_a_reelected_president_stay():
    people = pl.DataFrame({"name": ["STAYED", "STAYED"], "t": [2026 * 12 + 9, 2027 * 12]})
    assert without_farewells(people).equals(people)


def test_a_ticket_home_does_not_make_a_minister_of_the_next_president():
    january = 2023 * 12
    people = pl.DataFrame({"name": ["LEFT", "LEFT", "STAYED", "STAYED", "STAYED", "NEW"], "t": [january - 3, january, january - 3, january, january + 1, january]})
    assert without_farewells(people).rows() == [("LEFT", january - 3), ("STAYED", january - 3), ("STAYED", january), ("STAYED", january + 1), ("NEW", january)]


@pytest.fixture
def portal(tmp_path, monkeypatch):
    """Stands in for the portal: a dict of files, or the error code it answers with."""
    files = {}

    def refresh(path, url):
        content = files.get(f"{path.parent.name}/{path.stem}", 404)
        if isinstance(content, int):
            raise urllib.error.HTTPError(url, content, "", None, None)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(content)

    monkeypatch.setattr(executive, "RAW", tmp_path / "raw")
    monkeypatch.setattr(executive, "PAUSE", 0)
    monkeypatch.setattr(executive, "refresh", refresh)
    monkeypatch.setattr(executive.sys, "argv", ["executive"])
    return files


def test_a_page_instead_of_a_file_is_not_kept(portal, tmp_path):
    portal["viagens/2026"] = b"<html>Human Verification</html>"
    with pytest.raises(ValueError):
        download("viagens", "2026")
    assert not list(tmp_path.rglob("*.zip"))
    portal["viagens/2026"] = 405
    with pytest.raises(urllib.error.HTTPError):
        download("viagens", "2026")


def test_the_new_year_has_until_february_to_appear(portal, monkeypatch, tmp_path):
    good = zipped(tmp_path / "a.zip", "_Viagem.csv", ["x"], [["1"]]).read_bytes()
    portal |= {f"viagens/{year}": good for year in range(2014, 2027)}
    monkeypatch.setattr(executive, "TODAY", date(2027, 1, 4))
    assert len(travel_files()) == 13
    monkeypatch.setattr(executive, "TODAY", date(2027, 2, 1))
    with pytest.raises(FileNotFoundError):
        travel_files()


def bill(tmp_path, day, lines=4, unit="SECRETARIA DE ADMINISTRACAO/PR", amount="10,00"):
    row = {"top": "Presidência da República", "unit": unit, "holder": "Sigiloso", "date": day, "amount": amount}
    return zipped(tmp_path / "bill.zip", "_CPGF.csv", CARD, [[row[short] for short in CARD.values()]] * lines).read_bytes()


@pytest.fixture
def card_portal(portal, monkeypatch, tmp_path):
    """Three months in the history, up to October 2026, and today is in January 2027."""
    history = tmp_path / "history.csv"
    lines = [f"{2026 * 12 + m},office,40.0,40.0,4" for m in (7, 8, 9)] + [f"{2025 * 12 + 10},office,40.0,40.0,40"]
    history.write_text("t,unit,v,secret,lines\n" + "\n".join(sorted(lines)) + "\n")
    monkeypatch.setattr(executive, "HISTORY", history)
    monkeypatch.setattr(executive, "THIS_MONTH", 2027 * 12)
    return portal


def test_a_card_month_that_never_comes_is_a_hole_and_not_the_end(card_portal, tmp_path):
    card_portal["cpgf/202701"] = bill(tmp_path, "10/12/2026")
    assert cards().filter(pl.col("t") > 2026 * 12)["t"].to_list() == [2026 * 12 + m for m in (7, 8, 9, 11)]


def test_two_bills_of_one_month_are_added_but_a_repeated_one_is_not(card_portal, tmp_path):
    card_portal["cpgf/202612"] = card_portal["cpgf/202701"] = bill(tmp_path, "10/12/2026")
    assert cards()["v"].to_list()[-1] == 40
    card_portal["cpgf/202701"] = bill(tmp_path, "11/12/2026", lines=5)
    assert cards()["v"].to_list()[-1] == 90


@pytest.mark.parametrize("broken, message", [
    ({"unit": "SECRETARIA-GERAL"}, "renamed"), ({"day": "10/11/2026"}, "nearly empty"),
])
def test_a_broken_card_file_stops_the_run(card_portal, tmp_path, broken, message):
    card_portal["cpgf/202612"] = bill(tmp_path, **{"day": "10/12/2026"} | broken)
    with pytest.raises(ValueError, match=message):
        cards()


def test_card_months_come_from_the_purchases():
    data = pl.DataFrame({"date": ["", "", "", "28/11/2022", "02/12/2022", "20/12/2022"]})
    assert purchase_month(data) == 2022 * 12 + 11


def weekly():
    cards = {key: [1] * 24 for key in ("secret", "office", "abin")} | {"first": [2025, 1]}
    forecast = [{"y": 2027, "m": m, "received": 90} for m in (1, 2)]
    return {"first": [2025, 1], "travel": [100] * 24, "trips": [10] * 24, "forecast": forecast, "cards": cards}


def test_past_spending_cannot_shrink():
    assert load.shrunk(weekly(), weekly()) == []
    later = weekly()
    # January is now settled, and got a little more.
    later["travel"].append(95)
    later["trips"].append(10)
    later["forecast"] = [{"y": 2027, "m": 2, "received": 91}, {"y": 2027, "m": 3, "received": 5}]
    assert load.shrunk(weekly(), later) == []


@pytest.mark.parametrize("path, value, lost", [
    (["travel", 3], 0, ["travel in 2025", "recent travel in 2025"]), (["trips", 20], 0, ["trips in 2026"]),
    (["cards", "office", 23], None, []), (["cards", "office"], [1] * 20 + [None] * 4, ["cards in 2026"]), (["forecast", 0, "received"], 60, ["recent travel in 2027"]),
])
def test_what_shrank_is_named(path, value, lost):
    new = json.loads(json.dumps(weekly()))
    place = new
    for key in path[:-1]:
        place = place[key]
    place[path[-1]] = value
    assert load.shrunk(weekly(), new) == lost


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
