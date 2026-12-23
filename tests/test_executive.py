import http.client
import io
import json
import traceback
import urllib.error
import zipfile
from datetime import UTC, date, datetime, timedelta

import numpy as np
import polars as pl
import pytest

from pipeline import clean, executive, export, load
from pipeline.executive import (
    CARD,
    CARD_UNITS,
    FIRST,
    JOINED_LATER,
    PANDEMIC,
    TRIP,
    cards,
    download,
    forecast,
    last_complete,
    predict,
    purchase_month,
    purchases,
    read,
    season,
    travel_files,
    trips_of,
    trips_of_ministers,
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
    # The last month known is in the middle of a year, which is not a full one yet.
    known = 117
    changed = VALUES * rng.uniform(0.8, 1.2, MONTHS)
    seen = changed.copy()
    changed[known + 1:] = 9e9
    for horizon in (1, 2, 3, 4):
        assert predict(changed, known + horizon, known) == predict(seen, known + horizon, known)


def test_the_season_comes_from_five_years():
    # For 2019 to 2026, without the pandemic: 2025, 2024, 2023, 2022 and 2019.
    before, changed = season(VALUES, MONTHS - 1, MONTHS - 1), VALUES.copy()
    changed[2018 * 12 + 7 - FIRST] *= 2
    assert season(changed, MONTHS - 1, MONTHS - 1) == before
    changed[2019 * 12 + 7 - FIRST] *= 2
    assert season(changed, MONTHS - 1, MONTHS - 1) > before


def test_the_pace_is_that_of_three_months():
    changed = VALUES.copy()
    changed[-3:] *= [1.3, 1, 1]
    assert predict(changed, MONTHS, MONTHS - 1) == pytest.approx(1.1 * predict(VALUES, MONTHS, MONTHS - 1))


def test_the_pandemic_does_not_change_the_season():
    changed = VALUES.copy()
    changed[[t - FIRST for t in PANDEMIC]] *= rng.uniform(0.1, 0.5, len(PANDEMIC))
    assert season(changed, MONTHS - 1, MONTHS - 4) == pytest.approx(season(VALUES, MONTHS - 1, MONTHS - 4))


def test_the_range_and_the_errors_are_those_of_the_past():
    values = VALUES * rng.uniform(0.7, 1.3, MONTHS)
    future, accuracy = forecast(values, np.array([1.4, 2, 3, 4]))
    assert [(f["y"], f["m"], f["received"]) for f in future] == [(2026, 9, 1), (2026, 10, 2), (2026, 11, 3), (2026, 12, 4)]
    # 2018, 2019, January and February 2020, and from 2023 on.
    tested = [*range(48, 74), *range(108, MONTHS)]
    for horizon, (ahead, error) in enumerate(zip(future, accuracy, strict=True), 1):
        guesses = [predict(values, m, m - horizon) for m in tested]
        ratios = [values[m] / guess for m, guess in zip(tested, guesses, strict=True)]
        middle = predict(values, MONTHS - 1 + horizon, MONTHS - 1)
        assert (ahead["v"], ahead["lo"], ahead["hi"]) == tuple(round(middle * k) for k in (1, *np.quantile(ratios, [0.1, 0.9])))
        missed = sum(abs(values[m] - guess) for m, guess in zip(tested, guesses, strict=True))
        repeated = sum(abs(values[m] - values[m - 12]) for m in tested)
        total = sum(values[m] for m in tested)
        assert error == {"horizon": horizon, "naive": round(100 * repeated / total, 1), "model": round(100 * missed / total, 1)}


def test_the_simple_method_is_not_judged_by_repeating_the_pandemic():
    changed = VALUES.copy()
    changed[[t - FIRST for t in PANDEMIC]] *= 0.1
    assert forecast(changed, np.zeros(1))[1] == [{"horizon": 1, "naive": 0, "model": 0}]


WRITTEN = (2026, 12, 20, 6, 0, 0)


def zipped(path, member, columns, rows):
    path.parent.mkdir(parents=True, exist_ok=True)
    text = "\n".join(";".join(f'"{v}"' for v in row) for row in [columns, *rows])
    with zipfile.ZipFile(path, "w") as archive:
        archive.writestr(zipfile.ZipInfo(f"{path.stem}{member}", WRITTEN), text.encode("latin-1"))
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
    row["code"] = f"{row['agency']}, {row['top']}"
    return [row[short] for short in TRIP.values()]


def test_an_agency_to_leave_out_cannot_disappear(tmp_path, monkeypatch):
    later = [trip(agency=name) for name in JOINED_LATER]
    totals, _, left_out, _ = trips_of(zipped(tmp_path / "2022.zip", "_Viagem.csv", TRIP, [trip(), *later]))
    assert totals.rows() == [(2022 * 12 + 2, "Fiocruz, Ministério da Saúde", 140.0, 1)]
    assert left_out.rows() == [(2022 * 12 + 2, 560.0)]
    # Last year's file is checked too, and that of the year that is filling up is not.
    monkeypatch.setattr(executive, "TODAY", date(2026, 1, 4))
    with pytest.raises(ValueError, match="Marinha"):
        trips_of(zipped(tmp_path / "2025.zip", "_Viagem.csv", TRIP, [trip()]))
    assert trips_of(zipped(tmp_path / "2026.zip", "_Viagem.csv", TRIP, [trip()]))[0].height == 1
    with pytest.raises(ValueError, match="Marinha"):
        trips_of(zipped(tmp_path / "2022.zip", "_Viagem.csv", TRIP, [trip(), *[row for row in later if "Comando da Marinha" not in row]]))


def test_which_trips_count(tmp_path):
    march = 2020 * 12 + 2
    totals, ministers, left_out, agencies = trips_of(zipped(tmp_path / "2020.zip", "_Viagem.csv", TRIP, [
        trip(start="31/03/2020", end="02/04/2020", other="1.000,00"),
        trip(status="Não realizada"),
        trip(start="01/03/2020", end="29/05/2020"), trip(start="01/03/2020", end="30/05/2020"),
        trip(name="BOSS", role="CNE-0001", start="02/03/2020", end="02/03/2020"),
        trip(name="BOSS", role="CNE-0001", start="05/03/2020", end="05/03/2020", daily="200,00"),
        trip(name="BOSS", role="CNE-0001", start="09/03/2020", end="09/09/2020"),
        trip(name="AIDE", role="CNE-0002", start="05/03/2020", end="05/03/2020"),
    ]))
    # 1,140 + 140 (90 days) + the minister's 140 and 240 + 140.
    assert totals.rows() == [(march, "Fiocruz, Ministério da Saúde", 1800.0, 5)]
    assert ministers.rows() == [("BOSS", "Fiocruz, Ministério da Saúde", march, 520.0, 3)]
    assert agencies.rows() == [("Fiocruz, Ministério da Saúde", "Ministério da Saúde")]
    assert left_out.rows() == [(march, 280.0)]


def test_who_was_a_minister_in_2019():
    house, school = "Presidência da República", "Ministério da Educação"
    data = pl.DataFrame([
        ("WEINTRAUB", school, "-1", date(2019, 5, 17)), ("WEINTRAUB", school, "CNE-0001", date(2019, 9, 1)),
        ("RICARDO VELEZ RODRIGUEZ", school, "-1", date(2019, 1, 17)), ("RICARDO VELEZ RODRIGUEZ", school, "-1", date(2019, 6, 2)),
        ("JORGE ANTONIO DE OLIVEIRA FRANCISCO", house, "-1", date(2019, 1, 31)), ("JORGE ANTONIO DE OLIVEIRA FRANCISCO", house, "CNE-0001", date(2019, 9, 2)),
        ("SOMEONE", house, "-1", date(2019, 3, 1)), ("WEINTRAUB", house, "-1", date(2019, 2, 1)),
    ], schema=["name", "top", "role", "start"], orient="row")
    assert sorted((name.split()[0], start.month) for name, _, _, start in trips_of_ministers(data, 2019).rows()) == [
        ("JORGE", 9), ("RICARDO", 1), ("WEINTRAUB", 5), ("WEINTRAUB", 9),
    ]


@pytest.mark.parametrize("name, days", [
    ("GUSTAVO BEBIANNO ROCHA", ["01/01", "18/02"]), ("RICARDO VELEZ RODRIGUEZ", ["01/01", "08/04"]), ("CARLOS ALBERTO DOS SANTOS CRUZ", ["01/01", "13/06"]),
    ("FLORIANO PEIXOTO VIEIRA NETO", ["18/02", "21/06"]), ("JORGE ANTONIO DE OLIVEIRA FRANCISCO", ["21/06", "31/12"]),
])
def test_the_first_and_last_days_of_ministers_in_2019(name, days):
    first, last = (datetime.strptime(f"{day}/2019", "%d/%m/%Y").date() for day in days)
    trips = [first - timedelta(1), first, last, last + timedelta(1)]
    data = pl.DataFrame({"name": name, "top": "Presidência da República", "role": "-1", "start": trips})
    assert trips_of_ministers(data, 2019)["start"].to_list() == [first, last]


def test_a_minister_without_the_code_counts_only_by_dates():
    name, top = "MAURO LUIZ IECKER VIEIRA", "Ministério das Relações Exteriores"
    data = pl.DataFrame([
        (name, top, "-1", date(2023, 1, 20)), (name, top, "CNE-0001", date(2023, 3, 8)), ("AIDE", top, "-1", date(2023, 2, 1)), ("BOSS", top, "CNE-0001", date(2023, 2, 1)),
    ], schema=["name", "top", "role", "start"], orient="row")
    assert sorted(trips_of_ministers(data, 2023)["name"]) == ["BOSS", name, name]
    assert sorted(trips_of_ministers(data, 2024)["name"]) == ["BOSS", name]


def test_a_ticket_home_does_not_make_a_minister_of_the_next_term():
    january = 2027 * 12
    people = pl.DataFrame({
        "name": ["LEFT", "LEFT", "STAYED", "STAYED", "STAYED", "NEW", "MID-TERM", "MID-TERM", "FEBRUARY", "FEBRUARY", "FEBRUARY"],
        "t": [january - 3, january, january - 3, january, january + 1, january, january - 15, january - 12, january - 3, january, january],
        "n": [1] * 11,
    })
    # Who left in February had more to do in January than go home.
    assert without_farewells(people, january + 3).equals(people[[0, *range(2, 11)]])
    # Until then, who is only waiting for the next trip cannot be told from who left.
    assert without_farewells(people, january + 2).equals(people)


class Answer(io.BytesIO):
    def __init__(self, content):
        super().__init__(content)
        self.headers = {"Last-Modified": "Sun, 20 Dec 2026 06:00:00 GMT"}


@pytest.fixture
def portal(tmp_path, monkeypatch):
    """Stands in for the portal: what it answers to each file, an error code, or a list with one answer per try."""
    files = {"asked": []}

    def urlopen(request, timeout):
        kind, name = request.full_url.split("/")[-2:]
        files["asked"].append((f"{kind}/{name}", request.has_header("If-modified-since")))
        content = files.get(f"{kind}/{name}", 404)
        if isinstance(content, list):
            content = content.pop(0)
        if isinstance(content, int):
            raise urllib.error.HTTPError(request.full_url, content, "", None, None)
        if isinstance(content, Exception):
            raise content
        return Answer(content)

    monkeypatch.setattr(executive, "RAW", tmp_path / "raw")
    monkeypatch.setattr(clean.urllib.request, "urlopen", urlopen)
    monkeypatch.setattr(clean.time, "sleep", lambda _: None)
    monkeypatch.setattr(executive.sys, "argv", ["executive"])
    return files


def test_a_page_instead_of_a_file_does_not_replace_a_good_copy(portal, tmp_path):
    good = zipped(tmp_path / "a.zip", "_Viagem.csv", ["x"], [["1"]]).read_bytes()
    portal["viagens/2026"] = [good, b"<html>Human Verification</html>", 405, 304]
    path = download("viagens", "2026")
    with pytest.raises(ValueError, match="zip"):
        download("viagens", "2026")
    with pytest.raises(urllib.error.HTTPError):
        download("viagens", "2026")
    assert download("viagens", "2026").read_bytes() == path.read_bytes() == good
    assert [again for _, again in portal["asked"]] == [False, True, True, True]


def test_a_download_is_tried_again(portal, tmp_path):
    good = zipped(tmp_path / "a.zip", "_Viagem.csv", ["x"], [["1"]]).read_bytes()
    portal["viagens/2026"] = [503, http.client.IncompleteRead(b""), OSError(), good]
    assert download("viagens", "2026").read_bytes() == good
    portal["viagens/2025"] = [503] * 9
    with pytest.raises(urllib.error.HTTPError):
        download("viagens", "2025")
    assert len(portal["asked"]) == 8
    portal["viagens/2024"] = [OSError()] * 9
    with pytest.raises(OSError):
        download("viagens", "2024")


def test_the_copy_keeps_the_portals_date(portal, tmp_path):
    portal["viagens/2026"] = zipped(tmp_path / "a.zip", "_Viagem.csv", ["x"], [["1"]]).read_bytes()
    assert datetime.fromtimestamp(download("viagens", "2026").stat().st_mtime, UTC) == datetime(*WRITTEN, tzinfo=UTC)


def test_a_broken_file_does_not_put_its_rows_in_the_log(tmp_path):
    many = [trip(name="JOSE DA SILVA 12345678909")] * 3000
    for rows in ([trip(name='ANA "SILVA'), *many[:3]], [*many, trip(name='ANA "SILVA'), *many], [trip(start="JOSE DA SILVA")]):
        with pytest.raises(ValueError) as error:
            trips_of(zipped(tmp_path / "2020.zip", "_Viagem.csv", TRIP, rows))
        shown = "".join(traceback.format_exception(error.value))
        assert "2020.zip" in shown and "SILVA" not in shown


def test_the_new_year_has_until_february_to_appear(portal, monkeypatch, tmp_path):
    good = zipped(tmp_path / "a.zip", "_Viagem.csv", ["x"], [["1"]]).read_bytes()
    portal |= {f"viagens/{year}": good for year in range(2014, 2027)}
    monkeypatch.setattr(executive, "TODAY", date(2027, 1, 4))
    assert len(travel_files(2013, 2027)) == 13
    without = portal.pop("viagens/2020")
    (tmp_path / "raw" / "viagens" / "2020.zip").unlink()
    with pytest.raises(FileNotFoundError, match="2020"):
        travel_files(2013, 2027)
    portal["viagens/2020"] = without
    monkeypatch.setattr(executive, "TODAY", date(2027, 2, 1))
    with pytest.raises(FileNotFoundError):
        travel_files(2013, 2027)


def line(day, unit="SECRETARIA DE ADMINISTRACAO/PR", amount="10,00", top="Presidência da República", holder="Sigiloso"):
    row = {"top": top, "unit": unit, "holder": holder, "date": day, "amount": amount}
    return [row[short] for short in CARD.values()]


def bill(tmp_path, day, times=1, without="", free="", extra=()):
    """One purchase of 10 for each unit of the Presidency."""
    lines = [line(day, unit, "0,00" if unit == free else "10,00") for unit in CARD_UNITS.values() if unit != without] * times
    return zipped(tmp_path / "bill.zip", "_CPGF.csv", CARD, [*lines, *extra]).read_bytes()


def test_only_the_presidencys_cards_count(tmp_path):
    day = "10/12/2026"
    path = tmp_path / "bill.zip"
    bill(tmp_path, day, extra=[
        line("", holder="Informações protegidas por sigilo", amount="5,00"), line(day, holder="JOSE", amount="1.000,50"),
        line(day, "IMPRENSA NACIONAL", holder="ANA", amount="7,00"), line(day, top="Ministério da Saúde", amount="9.999,00"),
    ])
    assert purchases(path).drop("t").rows() == [
        ("abin", 10, 10, 8), ("office", 1015.5, 15, 8), ("other", 7, 0, 8), ("security", 10, 10, 8), ("vice", 10, 10, 8),
    ]


@pytest.fixture
def card_portal(portal, monkeypatch, tmp_path):
    """Three months in the history, up to October 2026, and today is in January 2027."""
    history = tmp_path / "history"
    history.mkdir()
    lines = [f"{2026 * 12 + m},office,40.0,40.0,4" for m in (7, 8, 9)] + [f"{2025 * 12 + 10},office,40.0,40.0,40"]
    (history / "cards.csv").write_text("t,unit,v,secret,lines\n" + "\n".join(sorted(lines)) + "\n")
    monkeypatch.setattr(executive, "HISTORY", history)
    monkeypatch.setattr(executive, "THIS_MONTH", 2027 * 12)
    return portal


def test_a_card_month_that_never_comes_is_a_hole_and_not_the_end(card_portal, tmp_path):
    card_portal["cpgf/202701"] = bill(tmp_path, "10/12/2026")
    assert cards()["t"].unique().sort().to_list()[1:] == [2026 * 12 + m for m in (7, 8, 9, 11)]


def test_a_bill_in_the_wrong_month_gives_way_to_the_right_one(card_portal, tmp_path):
    def seen():
        return {t % 12 + 1: v for t, v in cards().filter(pl.col("t") > 2026 * 12 + 9, pl.col("unit") == "office").select("t", "v").rows()}

    # December's bill came with December's purchases, as October's did in 2026.
    card_portal["cpgf/202612"] = bill(tmp_path, "10/12/2026")
    assert seen() == {12: 10}
    card_portal["cpgf/202701"] = bill(tmp_path, "11/12/2026", times=2)
    assert seen() == {12: 20}
    card_portal["cpgf/202612"] = bill(tmp_path, "10/11/2026", times=8)
    assert seen() == {11: 80, 12: 20}


@pytest.mark.parametrize("broken, message", [
    ({"without": CARD_UNITS["office"]}, "office"), ({"without": CARD_UNITS["abin"]}, "abin"), ({"without": CARD_UNITS["security"]}, "security"),
    ({"free": CARD_UNITS["abin"]}, "abin"),
    ({"day": "10/11/2026"}, "nearly empty"),
])
def test_a_broken_card_file_stops_the_run(card_portal, tmp_path, broken, message):
    card_portal["cpgf/202612"] = bill(tmp_path, **{"day": "10/12/2026"} | broken)
    with pytest.raises(ValueError, match=message):
        cards()


def test_cards_that_stopped_are_noticed(card_portal, monkeypatch):
    assert cards()["t"].max() == 2026 * 12 + 9
    monkeypatch.setattr(executive, "THIS_MONTH", 2027 * 12 + 2)
    with pytest.raises(ValueError, match="no card purchases after 10/2026"):
        cards()


def test_card_months_come_from_the_purchases():
    data = pl.DataFrame({"date": ["", "", "", "28/11/2022", "02/12/2022", "20/12/2022"]})
    assert purchase_month(data) == 2022 * 12 + 11


def weekly():
    cards = {key: [1] * 24 for key in ("secret", "officeSecret", "office", "abin")} | {"first": [2025, 1]}
    forecast = [{"y": 2027, "m": m, "received": 90} for m in (1, 2)]
    ministers = [{"trips": [[i, 50, 2] for i in range(24)]}, {"trips": [[23, 50, 1]]}]
    return {"first": [2025, 1], "travel": [100] * 24, "trips": [10] * 24, "forecast": forecast, "cards": cards, "ministers": ministers}


def test_past_spending_cannot_shrink():
    assert load.shrunk(weekly(), weekly()) == []
    later = weekly()
    # January is now settled, and got a little more.
    later["travel"].append(95)
    later["trips"].append(10)
    later["forecast"] = [{"y": 2027, "m": 2, "received": 91}, {"y": 2027, "m": 3, "received": 5}]
    assert load.shrunk(weekly(), later) == []


@pytest.mark.parametrize("path, value, lost", [
    (["travel", 3], 70, ["travel in 4/2025"]), (["travel"], [94] * 12 + [100] * 12, ["travel in 2025"]), (["travel"], [96] * 24, []),
    (["trips", 20], 0, ["trips in 2026", "trips in 9/2026"]), (["trips"], [10] * 23, ["trips in 2026", "trips in 12/2026"]),
    (["cards", "office", 23], 0, ["cards in 12/2026"]), (["cards", "office"], [None] * 2 + [1] * 22, ["cards in 2025", "cards in 1/2025", "cards in 2/2025"]),
    # A recent bill that went away for a while, and what is not an amount of its own.
    (["cards", "office", 20], None, []), (["cards", "secret"], [0] * 24, []), (["cards", "officeSecret"], [0] * 24, []),
    (["forecast", 0, "received"], 60, ["travel in 2027"]),
    (["ministers"], [], ["ministers' trips in 2025", "ministers' trips in 2026"]), (["ministers", 1, "trips"], [], []),
])
def test_what_shrank_is_named(path, value, lost):
    new = json.loads(json.dumps(weekly()))
    place = new
    for key in path[:-1]:
        place = place[key]
    place[path[-1]] = value
    assert load.shrunk(weekly(), new) == lost


def test_the_newest_bill_may_go_away_for_a_while_too():
    def until(months):
        data = weekly()
        data["cards"] = {key: value if key == "first" else value[:months] for key, value in data["cards"].items()}
        return data

    assert load.shrunk(weekly(), until(23)) == []
    assert load.shrunk(weekly(), until(11)) == ["cards in 2025", "cards in 12/2025"]


class Database:
    """Holds the weekly file, and notes what was written over it."""
    def __init__(self, stored):
        self.stored, self.written = stored, None

    def __enter__(self):
        return self

    def __exit__(self, *_):
        pass

    def cursor(self):
        return self

    def execute(self, query, values):
        if query.startswith("insert"):
            self.written = values

    def fetchone(self):
        return self.stored and (json.dumps(self.stored),)


def test_a_file_with_less_is_not_loaded(tmp_path, monkeypatch):
    less = weekly() | {"travel": [50] * 24}
    (tmp_path / export.WEEKLY).write_text(json.dumps(less))
    monkeypatch.setattr(load, "OUT", tmp_path)
    monkeypatch.setenv("NEON_URL", "")
    for stored, force, passes in ((weekly(), False, False), (weekly(), True, True), (less, False, True), (None, False, True)):
        database = Database(stored)
        monkeypatch.setattr(load.psycopg, "connect", lambda _, database=database: database)
        if passes:
            load.load_executive(force)
            assert database.written == (export.WEEKLY, json.dumps(less))
        else:
            with pytest.raises(ValueError, match="travel in 2025"):
                load.load_executive(force)
            assert database.written is None


@pytest.mark.parametrize("words, started", [
    ([], "main"), (["executive"], "weekly"), (["executive", "--force"], "forced"), (["--force", "executive"], "forced"), (["--force"], None), (["Executive"], None),
])
def test_a_mistyped_word_loads_nothing(words, started, monkeypatch):
    calls = []
    monkeypatch.setattr(load, "main", lambda: calls.append("main"))
    monkeypatch.setattr(load, "load_executive", lambda force: calls.append("forced" if force else "weekly"))
    if started:
        load.command(words)
        assert calls == [started]
    else:
        with pytest.raises(SystemExit):
            load.command(words)
        assert not calls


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


@pytest.fixture
def world(portal, tmp_path, monkeypatch):
    """The whole portal on 23 December 2026, small enough to know every number in it."""
    monkeypatch.setattr(executive, "TODAY", date(2026, 12, 23))
    monkeypatch.setattr(executive, "THIS_MONTH", 2026 * 12 + 11)
    monkeypatch.setattr(executive, "OUT", tmp_path / "site" / "executive.json")
    monkeypatch.setattr(executive, "ROOT", tmp_path)
    minister = {"role": "CNE-0001", "daily": "30,00", "tickets": "0,00", "returned": "0,00"}
    rows = {year: [] for year in range(2014, 2027)}
    for t in range(FIRST, 2026 * 12 + 12):
        day = f"15/{t % 12 + 1:02}/{t // 12}"
        # January 2014 has 1,000 and each month has one more.
        rows[t // 12].append(trip(start=day, end=day, daily=f"{1000 + t - FIRST},00", tickets="0,00", returned="0,00"))
    for year in range(2022, 2027):
        rows[year] += [trip(agency=name, top="Ministério da Defesa", start=f"01/03/{year}", end=f"02/03/{year}") for name in JOINED_LATER]
    # Of Defence, only a school stays in the totals.
    rows[2020].append(trip(agency="Escola Superior de Guerra", top="Ministério da Defesa", start="01/03/2020", end="01/03/2020"))
    rows[2019].append(trip(name="GUSTAVO BEBIANNO ROCHA", top="Presidência da República", start="10/02/2019", end="10/02/2019", **minister | {"role": "-1"}))
    for name, top, *days in (
        ("PAULO ROBERTO NUNES GUEDES", "Ministério da Fazenda", "01/12/2022"),
        ("LEFT", "Ministério da Saúde", "01/12/2022", "05/01/2023"),
        ("STAYED", "Presidência da República", "01/12/2022", "05/01/2023"), ("STAYED", "Ministério da Saúde", "05/02/2023", "06/02/2023"),
        ("LATE", "Ministério da Saúde", "01/09/2026"),
    ):
        for day in days:
            rows[int(day[-4:])].append(trip(name=name, top=top, start=day, end=day, **minister))
    portal |= {f"viagens/{year}": zipped(tmp_path / "v.zip", "_Viagem.csv", TRIP, lines).read_bytes() for year, lines in rows.items()}
    history = tmp_path / "history"
    history.mkdir()
    (history / "cards.csv").write_text("t,unit,v,secret,lines\n" + "".join(f"{2025 * 12 + m},office,{m}.0,{m - 1}.0,4\n" for m in (9, 10)))
    monkeypatch.setattr(executive, "HISTORY", history)
    # The bill of a month has the purchases of the one before. May's was never published.
    portal |= {f"cpgf/2026{m:02}": bill(tmp_path, f"10/{(m - 2) % 12 + 1:02}/{2026 if m > 1 else 2025}") for m in range(1, 13) if m != 5}
    return portal


def test_the_whole_file(world, tmp_path):
    executive.write_history()
    # Only once a year. The second time there is nothing to add.
    before = {path.name: path.read_text() for path in executive.HISTORY.iterdir()}
    executive.write_history()
    assert {path.name: path.read_text() for path in executive.HISTORY.iterdir()} == before
    assert set(before) == {"totals.csv", "ministers.csv", "left_out.csv", "agencies.csv", "cards.csv"}
    old = len(world["asked"])
    executive.main()
    data = json.loads((tmp_path / "site" / "executive.json").read_text())
    assert (data["updated"], data["first"], data["lastComplete"]) == ("2026-12-20", [2014, 1], [2026, 8])
    assert len(data["travel"]) == len(data["trips"]) == len(data["leftOut"]) == 152
    assert (data["travel"][0], data["travel"][-1], data["trips"][0]) == (1000, 1151, 1)
    assert [i for i, v in enumerate(data["leftOut"]) if v] == [98, 110, 122, 134, 146]
    assert [(f["y"], f["m"]) for f in data["forecast"]] == [(2026, m) for m in (9, 10, 11, 12)]
    assert [f["received"] for f in data["forecast"]] == [1182, 1153, 1154, 1155]
    names = [(m["n"], m["pt"], m["trips"]) for m in data["ministers"]]
    assert names == [
        ("Gustavo Bebianno", "Presidência", [[61, 30, 1]]),
        ("Left", "Saúde", [[107, 30, 1]]), ("Paulo Guedes", "Economia", [[107, 30, 1]]),
        ("Stayed", "Presidência", [[107, 30, 1]]), ("Stayed", "Saúde", [[108, 30, 1], [109, 60, 2]]),
    ]
    assert [(m["pt"], m.get("without", [""])[0]) for m in data["ministries"]] == [("Defesa", "sem as Forças Armadas"), ("Fazenda", ""), ("Saúde", ""), ("Presidência", "")]
    assert [[i for i, v in enumerate(m["values"]) if v] for m in data["ministries"][:2]] == [[74], [107]]
    assert sum(sum(m["values"]) for m in data["ministries"]) == sum(data["travel"])
    cards = data["cards"]
    assert cards["first"] == [2025, 10]
    assert cards["office"] == [9, 10, *[10] * 4, None, *[10] * 7]
    assert cards["officeSecret"] == [8, 9, *[10] * 4, None, *[10] * 7]
    assert cards["secret"] == [8, 9, *[40] * 4, None, *[40] * 7]
    assert (cards["abin"][:3], cards["other"][:7]) == ([0, 0, 10], [0, 0, 0, 0, 0, 0, None])
    # The weekly run asks for two years of travel and the bills after the kept ones, none of them twice.
    assert [name for name, _ in world["asked"][old:]] == ["viagens/2025", "viagens/2026", *(f"cpgf/2026{m:02}" for m in range(5, 13))]


def test_months_settle_by_the_files_date_and_not_by_today(world, monkeypatch, tmp_path):
    executive.write_history()
    monkeypatch.setattr(executive, "TODAY", date(2027, 1, 20))
    monkeypatch.setattr(executive, "THIS_MONTH", 2027 * 12)
    executive.main()
    assert json.loads((tmp_path / "site" / "executive.json").read_text())["lastComplete"] == [2026, 8]
    monkeypatch.setattr(executive, "TODAY", date(2027, 2, 10))
    world["viagens/2027"] = world["viagens/2026"]
    with pytest.raises(ValueError, match="2026-12-20"):
        executive.main()


def test_a_renamed_ministry_stays_one_in_the_kept_years_too(world, tmp_path):
    executive.write_history()
    for year in (2025, 2026):
        (tmp_path / "raw" / "viagens" / f"{year}.zip").unlink(missing_ok=True)
        with zipfile.ZipFile(io.BytesIO(world[f"viagens/{year}"])) as archive:
            name = archive.namelist()[0]
            text = archive.read(name).decode("latin-1").replace('"Ministério da Saúde"', '"Ministério da Vida"')
        with zipfile.ZipFile(tmp_path / "v.zip", "w") as archive:
            archive.writestr(zipfile.ZipInfo(name, WRITTEN), text.encode("latin-1"))
        world[f"viagens/{year}"] = (tmp_path / "v.zip").read_bytes()
    executive.main()
    data = json.loads((tmp_path / "site" / "executive.json").read_text())
    assert sorted(m["pt"] for m in data["ministries"]) == ["Defesa", "Fazenda", "Presidência", "Vida"]
    assert sum(sum(m["values"]) for m in data["ministries"]) == sum(data["travel"])


def test_what_the_weekly_run_would_refuse_is_not_kept(world, tmp_path):
    executive.write_history()
    good = (executive.HISTORY / "cards.csv").read_text()
    (executive.HISTORY / "cards.csv").write_text("\n".join(good.splitlines()[:6]) + "\n")
    world["cpgf/202604"] = bill(tmp_path, "10/03/2026", without=CARD_UNITS["abin"])
    with pytest.raises(ValueError, match="abin"):
        executive.write_history()


def test_a_missing_bill_is_waited_for_before_the_ones_after_it_are_kept(world, monkeypatch, tmp_path):
    def last_kept(year, month):
        monkeypatch.setattr(executive, "THIS_MONTH", year * 12 + month - 1)
        executive.write_history()
        t = executive.kept("cards")["t"].max()
        return t // 12, t % 12 + 1

    # April has no purchases, because May's bill was never published. After a year it is given up.
    assert last_kept(2026, 12) == (2026, 3)
    world |= {f"cpgf/2027{m:02}": bill(tmp_path, f"10/{(m - 2) % 12 + 1:02}/{2027 if m > 1 else 2026}") for m in range(1, 6)}
    assert last_kept(2027, 4) == (2026, 3)
    assert last_kept(2027, 5) == (2026, 10)


def test_names_of_ministries_exist():
    assert set(executive.WITHOUT) <= set(executive.MINISTRIES)
    assert set(executive.LED) <= set(executive.KNOWN_AS)
    assert {name for year in executive.IN_OFFICE.values() for name in year} <= set(executive.KNOWN_AS)


def test_the_kept_years_are_whole():
    totals, ministers, left_out, agencies = (executive.kept(name) for name in executive.TRAVEL)
    assert set(totals["code"]) | set(ministers["code"]) <= set(agencies["code"])
    assert agencies["code"].is_unique().all()
    last = totals["t"].max()
    assert last % 12 == 11
    assert set(totals["t"]) == set(range(FIRST, last + 1)) >= set(left_out["t"])
    # Only ministers have their names in a public file. The page starts in 2019.
    assert set(ministers.filter(pl.col("t") >= executive.MINISTERS_FROM)["name"]) <= set(executive.KNOWN_AS)
    assert executive.kept("cards")["t"].min() == executive.CARDS_FIRST - 1
