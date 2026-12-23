"""Federal travel, ministers and corporate cards by month, from the Transparency Portal.

It has a schedule of its own, because it reads 2 GB and none of it may stop the Chamber's update.

What the files do not tell on their own:
- Travel for 2011 to 2013 is published, but nearly empty. It starts in 2014.
- The armed forces and the foreign ministry joined the travel system between 2015 and 2021. With
  them the total would grow without anyone travelling more, so it leaves them out.
- A trip appears only after its accounts are settled. The longer it is, the longer it takes: trips
  of over 90 days are left out, and the last months are forecast. What is left out is added up apart.
- Agencies and ministries carry today's names, in old years too.
- Ministers have a role code of their own only since August 2019. Before it, see `pipeline.ministers`.
- A card file carries the month of the bill, usually the one after the purchases. January 2023's
  file is December 2022's spending, of another president. The purchase dates tell the real month.

The portal asks for proof of a human after some files in a row. So this asks for few, one at a time,
with a pause: what is older than about two years of travel and half a year of cards is added up in
`history/`. If it is refused, the run fails and the dashboard keeps what it had.

Usage: uv run python -m pipeline.executive [--local] [--history]
       --local    works with the files that are already here, without asking the portal
       --history  adds what has settled since to `history/`, twice a year. Without that folder, it
                  starts from the first year, with 180 files: use --local if they are here.
"""

import json
import sys
import time
import urllib.error
import zipfile
from datetime import date, timedelta
from pathlib import Path

import numpy as np
import polars as pl

from pipeline.clean import ROOT, TODAY, discreet, read_csv, refresh
from pipeline.export import OUT as SITE
from pipeline.export import WEEKLY
from pipeline.ministers import IN_OFFICE, KNOWN_AS, LED, MINISTRIES, WITHOUT, short_name

RAW = ROOT / "data" / "raw" / "executive"
OUT = SITE / WEEKLY
HISTORY = Path(__file__).with_name("history")
URL = "https://portaldatransparencia.gov.br/download-de-dados"

PAUSE = 8.0
FIRST = 2014 * 12
# The first bill. Its purchases are from the month before.
CARDS_FIRST = 2013 * 12
THIS_MONTH = TODAY.year * 12 + TODAY.month - 1
# In December 2026, August was the last month that had reached its usual number of trips.
DAYS_TO_COMPLETE = 110
MAX_DAYS = 90
# The portal writes the files again every week. Older ones than this mean that it has stopped.
MAX_AGE = 45
# In no month since 2014 did a card file have less than 37% of the lines of the year before.
MIN_LINES = 0.25
# The portal has refused the 14th file in a row, and three of them may be of travel.
MAX_BILLS = 10
JOINED_LATER = [
    "Comando da Aeronáutica", "Comando do Exército", "Comando da Marinha",
    "Ministério das Relações Exteriores - Unidades com vínculo direto",
]
MINISTER = "CNE-0001"
MINISTERS_FROM = 2019 * 12
PANDEMIC = range(2020 * 12 + 2, 2022 * 12)
FIRST_TEST = 2018 * 12

# Only these columns are used, and they are found by name.
TRIP = {
    "Situação": "status", "Nome do órgão superior": "top", "Código órgão solicitante": "code", "Nome órgão solicitante": "agency", "Nome": "name", "Função": "role",
    "Período - Data de início": "start", "Período - Data de fim": "end",
    "Valor diárias": "daily", "Valor passagens": "tickets", "Valor devolução": "returned", "Valor outros gastos": "other",
}
CARD = {"NOME ÓRGÃO SUPERIOR": "top", "NOME UNIDADE GESTORA": "unit", "NOME PORTADOR": "holder", "DATA TRANSAÇÃO": "date", "VALOR TRANSAÇÃO": "amount"}
AMOUNTS = ("daily", "tickets", "returned", "other", "amount")
CARD_UNITS = {
    "office": "SECRETARIA DE ADMINISTRACAO", "abin": "AGENCIA BRASILEIRA DE INTELIGENCIA",
    "security": "GABINETE DE SEGURANCA INSTITUCIONAL", "vice": "VICE-PRESIDENCIA",
}

# These have had purchases in every month since 2018.
EVERY_MONTH = ("office", "abin", "security")
EVERY_MONTH_FROM = 2018 * 12


def last_complete(day: date) -> int:
    after = day - timedelta(days=DAYS_TO_COMPLETE - 1)
    return after.year * 12 + after.month - 2


def number(column: str) -> pl.Expr:
    return pl.col(column).str.replace_all(".", "", literal=True).str.replace(",", ".").cast(pl.Float64)


def read(path: Path, member: str, columns: dict[str, str]) -> pl.DataFrame:
    with zipfile.ZipFile(path) as archive:
        name = next(n for n in archive.namelist() if n.endswith(member))
        text = archive.read(name).decode("latin-1").encode()
    data = read_csv(text, path.name)
    missing = set(columns) - set(data.columns)
    if missing:
        raise ValueError(f"{path.name}: without the columns {sorted(missing)}")
    data = data.select(pl.col(name).alias(short) for name, short in columns.items())
    # "1.234,56" is what `number` understands. "1234.56" would become a hundred times more.
    for column in set(AMOUNTS) & set(data.columns):
        if not data[column].str.contains(r"^-?[\d.]*\d,\d+$").all():
            raise ValueError(f"{path.name}: amounts in another format in {column}")
    return data


def made_on(path: Path) -> date:
    with zipfile.ZipFile(path) as archive:
        return date(*archive.infolist()[0].date_time[:3])


def download(kind: str, name: str) -> Path | None:
    """The file, or None if the portal does not have it."""
    path = RAW / kind / f"{name}.zip"
    if "--local" not in sys.argv:
        time.sleep(PAUSE)
        try:
            refresh(path, f"{URL}/{kind}/{name}")
        except urllib.error.HTTPError as error:
            if error.code not in (403, 404):
                raise
            return None
    return path if path.exists() else None


# The tables that `trips_of` makes, in `history/`. A trip is kept by the code of its agency, because the
# portal renames the ministries of every year when a government changes them.
TRAVEL = ("totals", "ministers", "left_out", "agencies")


def kept(name: str) -> pl.DataFrame | None:
    path = HISTORY / f"{name}.csv"
    types = {"t": pl.Int32, "n": pl.Int64, "lines": pl.Int32, "code": pl.String}
    return pl.read_csv(path, schema_overrides=types) if path.exists() else None


def travel_files(after: int, until: int) -> list[Path]:
    """The file of each year after one and until another."""
    files = []
    for year in range(after + 1, until + 1):
        path = download("viagens", str(year))
        if path:
            files.append(path)
        elif year < TODAY.year or TODAY.month > 1:
            raise FileNotFoundError(f"no travel file for {year}")
    return files


@discreet
def trips_of(path: Path) -> tuple[pl.DataFrame, ...]:
    """Totals per month and agency, the ministers' own trips, what the totals leave out, and the agencies' ministries."""
    data = (
        read(path, "_Viagem.csv", TRIP)
        .filter(pl.col("status") == "Realizada")
        .with_columns(pl.col("start", "end").str.to_date("%d/%m/%Y"))
        .select(
            "top", "code", "agency", "name", "role", "start",
            t=(pl.col("start").dt.year() * 12 + pl.col("start").dt.month() - 1).cast(pl.Int32),
            days=(pl.col("end") - pl.col("start")).dt.total_days() + 1,
            v=number("daily") + number("tickets") + number("other") - number("returned"),
        )
    )
    year = int(path.stem)
    # All of them have been there since 2021. One that is gone was renamed, and would enter the totals.
    renamed = set(JOINED_LATER) - set(data["agency"])
    if 2022 <= year < TODAY.year and renamed:
        raise ValueError(f"{path.name}: agencies to leave out were not found: {sorted(renamed)}")
    counted = ~pl.col("agency").is_in(JOINED_LATER) & (pl.col("days") <= MAX_DAYS)
    totals = data.filter(counted).group_by("t", "code").agg(pl.sum("v"), n=pl.len())
    left_out = data.filter(~counted).group_by("t").agg(pl.sum("v"))
    ministers = trips_of_ministers(data, year).group_by("name", "code", "t").agg(pl.sum("v"), n=pl.len())
    return totals, ministers, left_out, data.select("code", "top").unique("code").sort("code")


def trips_of_ministers(data: pl.DataFrame, year: int) -> pl.DataFrame:
    """By the role code, and by the dates of `IN_OFFICE` where the portal did not write it."""
    coded = data.filter(pl.col("role") == MINISTER)
    if year == 2019:
        # The code arrived in August. Who has it was a minister before it too.
        coded = data.join(coded.select("name", "top").unique(), on=["name", "top"], how="semi")
    dated = pl.DataFrame(
        [(name, *dates) for name, dates in IN_OFFICE.get(year, {}).items()],
        schema={"name": pl.String, "since": pl.Date, "until": pl.Date}, orient="row",
    )
    return pl.concat([
        coded.join(dated, on="name", how="anti"),
        data.join(dated, on="name").filter(pl.col("start").is_between("since", "until")).drop("since", "until"),
    ])


def without_farewells(people: pl.DataFrame, last: int) -> pl.DataFrame:
    """Drops the tickets home of ministers who left with a term, bought in the first month of the next one.

    They are known by one trip and never another, so this waits for three more months. Two trips or more
    are of someone who was still in office.
    """
    first_month = (pl.col("t") % 12 == 0) & ((pl.col("t") // 12 - 3) % 4 == 0) & (pl.col("t") + 3 <= last)
    begin, end = pl.col("t").min().over("name"), pl.col("t").max().over("name")
    once = pl.col("n").sum().over("name", "t") == 1
    return people.filter(~(first_month & once & (pl.col("t") == end) & (begin < end)))


def purchase_month(data: pl.DataFrame) -> int:
    """The month of most purchases. Secret ones have no date, but close with the others."""
    day = pl.col("date").str.to_date("%d/%m/%Y")
    return data.filter(pl.col("date") != "").select((day.dt.year() * 12 + day.dt.month() - 1).mode().min()).item()


@discreet
def purchases(path: Path) -> pl.DataFrame:
    """What each part of the Presidency spent in the month of a bill. `lines` counts every agency's."""
    data = read(path, "_CPGF.csv", CARD)
    unit = pl.lit("other")
    for key, text in CARD_UNITS.items():
        unit = pl.when(pl.col("unit").str.contains(text, literal=True)).then(pl.lit(key)).otherwise(unit)
    return (
        data.filter(pl.col("top").str.starts_with("Presid"))
        .select(unit=unit, v=number("amount"), secret=pl.col("holder").str.contains("(?i)sigilo"))
        .group_by("unit").agg(pl.sum("v").round(2), secret=pl.col("v").filter("secret").sum().round(2))
        .select(t=pl.lit(purchase_month(data)), unit="unit", v="v", secret="secret", lines=pl.lit(data.height))
        .sort("unit")
    )


def read_bills(bills: range, known: pl.DataFrame | None = None) -> pl.DataFrame:
    """The purchases of these bills, after those already known."""
    months = {} if known is None else {t: part for (t,), part in known.group_by("t", maintain_order=True)}
    for bill in bills:
        path = download("cpgf", f"{bill // 12}{bill % 12 + 1:02}")
        if path is None:
            continue
        part = purchases(path)
        t = part["t"][0]
        # The bill of October 2026 came with October's purchases. The right one for a month is the next month's.
        if t in months and t != bill - 1:
            print(f"::warning::{path.stem} repeats the card purchases of {t % 12 + 1}/{t // 12}")
            continue
        months[t] = part
    return pl.concat(months[t] for t in sorted(months))


def cards() -> pl.DataFrame:
    """The Presidency's cards per month of purchase, checked."""
    history = kept("cards")
    settled = CARDS_FIRST - 2 if history is None else history["t"].max()
    bills = range(settled + 2, THIS_MONTH + 1)
    if history is not None and len(bills) > MAX_BILLS:
        print(f"::warning::{len(bills)} bills to ask for. Run `python -m pipeline.executive --history` and commit it")
    data = read_bills(bills, history)
    lines = dict(data.group_by("t").agg(pl.max("lines")).rows())
    newest = max(lines)
    if newest < THIS_MONTH - 4:
        raise ValueError(f"no card purchases after {newest % 12 + 1}/{newest // 12}")
    missing = [f"{t % 12 + 1}/{t // 12}" for t in range(min(lines), newest) if t not in lines]
    if missing:
        print(f"::warning::no card purchases for {missing}")
    paid = set(data.filter(pl.col("v") > 0).select("t", "unit").rows())
    for t, count in lines.items():
        if t <= settled:
            continue
        absent = [unit for unit in EVERY_MONTH if (t, unit) not in paid and t >= EVERY_MONTH_FROM]
        if absent:
            raise ValueError(f"nothing from {absent} in {t % 12 + 1}/{t // 12}: a renamed unit would be counted with the others")
        if count < MIN_LINES * lines.get(t - 12, 0):
            raise ValueError(f"the card file for {t % 12 + 1}/{t // 12} is nearly empty")
    return data


def season(values: np.ndarray, target: int, known: int) -> float:
    """The usual size of a month within its year, from the last five full years without the pandemic."""
    shares = []
    for year in range((target + FIRST) // 12 - 1, FIRST // 12 - 1, -1):
        months = range(year * 12 - FIRST, year * 12 - FIRST + 12)
        if months[-1] > known or any(m + FIRST in PANDEMIC for m in months):
            continue
        shares.append(values[months[target % 12]] / values[list(months)].mean())
        if len(shares) == 5:
            break
    return float(np.mean(shares))


def predict(values: np.ndarray, target: int, known: int) -> float:
    """The pace of the last three months without their season, with the season of the target.

    Gradient boosting by ministry, ridge regression and growth over last year did worse in the same test.
    """
    pace = np.mean([values[m] / season(values, m, known) for m in range(known - 2, known + 1)])
    return pace * season(values, target, known)


def forecast(values: np.ndarray, received: np.ndarray) -> tuple[list[dict], list[dict]]:
    """The months that are still filling up, and how the method did on months that are complete.

    2022 is not tested either: repeating the year before would be repeating the pandemic.
    """
    last = len(values) - 1
    tested = [m for m in range(FIRST_TEST - FIRST, last + 1) if not {m + FIRST, m + FIRST - 12} & set(PANDEMIC)]
    future, accuracy = [], []
    for horizon in range(1, len(received) + 1):
        actual = values[tested]
        model = np.array([predict(values, m, m - horizon) for m in tested])
        low, high = np.quantile(actual / model, [0.1, 0.9])
        value, t = predict(values, last + horizon, last), FIRST + last + horizon
        future.append({
            "y": t // 12, "m": t % 12 + 1, "v": round(value), "lo": round(value * low), "hi": round(value * high),
            "received": round(received[horizon - 1]),
        })
        accuracy.append({
            "horizon": horizon,
            "naive": round(100 * float(np.abs(values[[m - 12 for m in tested]] - actual).sum() / actual.sum()), 1),
            "model": round(100 * float(np.abs(model - actual).sum() / actual.sum()), 1),
        })
    return future, accuracy


def series(data: pl.DataFrame, column: str, first: int, last: int) -> list[int]:
    found = dict(data.group_by("t").agg(pl.sum(column)).rows())
    return [round(found.get(t, 0)) for t in range(first, last + 1)]


def day_written(files: list[Path]) -> date:
    """The day that the oldest of these travel files was written. Months are settled by it, and not by today."""
    updated = min(TODAY, *(made_on(path) for path in files))
    if (TODAY - updated).days > MAX_AGE:
        raise ValueError(f"the portal's travel files are from {updated}")
    return updated


def together(parts: list[tuple[pl.DataFrame, ...]]) -> list[pl.DataFrame]:
    """The tables of some years, one after the other. Of an agency's ministries, only the last one."""
    *tables, agencies = (pl.concat(tables, how="vertical_relaxed") for tables in zip(*parts, strict=True))
    return [*tables, agencies.unique("code", keep="last", maintain_order=True)]


def write_history() -> None:
    HISTORY.mkdir(exist_ok=True)
    before = tuple(kept(name) for name in TRAVEL)
    known = before[0] is not None
    files = travel_files(before[0]["t"].max() // 12 if known else FIRST // 12 - 1, TODAY.year - 2)
    if files:
        day_written(files)
        tables = together([*([before] if known else []), *map(trips_of, files)])
        for name, data in zip(TRAVEL, tables, strict=True):
            amounts = [column for column in ("v", "n") if column in data.columns]
            data = data.with_columns(pl.col("v").round(2)) if amounts else data
            data.sort(pl.exclude(amounts) if amounts else "code").write_csv(HISTORY / f"{name}.csv")
    data = cards()
    # Half a year is enough for a bill to be right. Of one that is missing, a whole year.
    months = set(data["t"])
    missing = [t for t in range(THIS_MONTH - 12, THIS_MONTH - 6) if t not in months]
    data.filter(pl.col("t") < min([*missing, THIS_MONTH - 6])).write_csv(HISTORY / "cards.csv")


def main() -> None:
    history = tuple(kept(name) for name in TRAVEL)
    files = travel_files(history[0]["t"].max() // 12, TODAY.year)
    updated = day_written(files[-2:])
    last = last_complete(updated)
    totals, people, left_out, agencies = together([history, *map(trips_of, files)])
    totals, people = (data.join(agencies, on="code", how="left") for data in (totals, people))
    amounts = series(totals, "v", FIRST, THIS_MONTH)
    known = last - FIRST + 1
    if min(amounts[:known]) <= 0:
        raise ValueError("a month without any travel")
    unknown = set(totals["top"]) - set(MINISTRIES)
    if unknown:
        print(f"::warning::ministries without a short name: {sorted(unknown)}")
    future, accuracy = forecast(np.array(amounts[:known], float), np.array(amounts[known:], float))
    card = cards()
    card_first, card_last = card["t"].min(), card["t"].max()
    card_months = set(card["t"])

    def of_card(data: pl.DataFrame, column: str = "v") -> list[int | None]:
        values = series(data, column, card_first, card_last)
        return [v if card_first + i in card_months else None for i, v in enumerate(values)]

    ministries = [
        {"pt": short_name(top)[0], "en": short_name(top)[1], "values": series(group, "v", FIRST, last)}
        | ({"without": WITHOUT[top]} if top in WITHOUT else {})
        for (top,), group in totals.sort("top").group_by("top", maintain_order=True)
    ]
    # Once per term, so that who served two presidents has the ministry led under each of them.
    people = without_farewells(people, last).filter(pl.col("t").is_between(MINISTERS_FROM, last)).with_columns(term=(pl.col("t") // 12 - 3) // 4)
    ministers = []
    for (name, _), group in people.sort("name", "t").group_by("name", "term", maintain_order=True):
        # Some led more than one ministry. The one with most trips names them.
        main_one = group.group_by("top").agg(pl.sum("n")).sort("n", "top", descending=[True, False])["top"][0]
        pt, en = LED.get(name) or short_name(main_one)
        ministers.append({
            "n": KNOWN_AS.get(name) or name.title(), "pt": pt, "en": en,
            "trips": [[t - FIRST, round(v), n] for t, v, n in group.group_by("t").agg(pl.sum("v"), pl.sum("n")).sort("t").rows()],
        })
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({
        "updated": updated.isoformat(),
        "first": [FIRST // 12, 1], "lastComplete": [last // 12, last % 12 + 1],
        "travel": amounts[:known], "trips": series(totals, "n", FIRST, last),
        "leftOut": series(left_out, "v", FIRST, last),
        "forecast": future, "accuracy": accuracy,
        "ministries": ministries, "ministers": ministers,
        # A month that the portal has not published is null.
        "cards": {
            "first": [card_first // 12, card_first % 12 + 1],
            "secret": of_card(card, "secret"),
            "officeSecret": of_card(card.filter(pl.col("unit") == "office"), "secret"),
            **{key: of_card(card.filter(pl.col("unit") == key)) for key in (*CARD_UNITS, "other")},
        },
    }, ensure_ascii=False, separators=(",", ":")))
    print(f"Wrote {OUT.relative_to(ROOT)}: {len(ministers)} ministers, complete to {last % 12 + 1}/{last // 12}, accuracy {accuracy}")


if __name__ == "__main__":
    write_history() if "--history" in sys.argv else main()
