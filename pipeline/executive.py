"""Federal travel, ministers and corporate cards by month, from the Transparency Portal.

It has a schedule of its own, because it reads 2 GB and none of it may stop the Chamber's update.

What the files do not tell on their own:
- Travel for 2011 to 2013 is published, but nearly empty. It starts in 2014.
- The armed forces and the foreign ministry joined the travel system between 2015 and 2021. With
  them the total would grow without anyone travelling more, so it leaves them out.
- A trip appears only after its accounts are settled. The longer it is, the longer it takes: trips
  of over 90 days, 10% to 15% of the money, are left out, and the last months are forecast.
- Agencies carry today's names, in old years too.
- Ministers have a role code of their own only since August 2019.
- A card file carries the month of the bill, usually the one after the purchases. January 2023's
  file is December 2022's spending, of another president. The purchase dates tell the real month.

The portal asks for proof of a human after many requests in a row. So this asks for one file at a
time, with a pause, and never again for card months that are old. If it is refused, the run fails
and the dashboard keeps what it had.

Usage: uv run python -m pipeline.executive [--local]
       --local works with the files that are already here, without asking the portal
"""

import io
import json
import sys
import time
import urllib.error
import zipfile
from datetime import date, timedelta
from pathlib import Path

import numpy as np
import polars as pl

from pipeline.clean import ROOT, TODAY, refresh
from pipeline.export import OUT as SITE
from pipeline.export import WEEKLY
from pipeline.ministers import KNOWN_AS, MINISTRIES, short_name

RAW = ROOT / "data" / "raw" / "executive"
OUT = SITE / WEEKLY
URL = "https://portaldatransparencia.gov.br/download-de-dados"

PAUSE = 3.0
FIRST = 2014 * 12
# The first bill. Its purchases are from the month before.
CARDS_FIRST = 2013 * 12
THIS_MONTH = TODAY.year * 12 + TODAY.month - 1
# In December 2026, August was the last month that had reached its usual number of trips.
DAYS_TO_COMPLETE = 110
MAX_DAYS = 90
JOINED_LATER = [
    "Comando da Aeronáutica", "Comando do Exército", "Comando da Marinha",
    "Ministério das Relações Exteriores - Unidades com vínculo direto",
]
MINISTER = "CNE-0001"
MINISTERS_FROM = 2019 * 12
PANDEMIC = range(2020 * 12 + 2, 2022 * 12)
FIRST_TEST = 2018 * 12

TRIP = ["id", "proposal", "status", "urgent", "reason", "top_id", "top", "agency_id", "agency", "cpf", "name", "job", "role", "role_name", "start", "end", "places", "purpose", "daily", "tickets", "returned", "other"]
CARD = ["top_id", "top", "agency_id", "agency", "unit_id", "unit", "year", "month", "cpf", "holder", "supplier_id", "supplier", "kind", "date", "amount"]
CARD_UNITS = {
    "office": "SECRETARIA DE ADMINISTRACAO", "abin": "AGENCIA BRASILEIRA DE INTELIGENCIA",
    "security": "GABINETE DE SEGURANCA INSTITUCIONAL", "vice": "VICE-PRESIDENCIA",
}


def last_complete(today: date) -> int:
    day = today - timedelta(days=DAYS_TO_COMPLETE)
    after = day + timedelta(days=1)
    return after.year * 12 + after.month - 2


LAST = last_complete(TODAY)


def number(column: str) -> pl.Expr:
    return pl.col(column).str.replace_all(".", "", literal=True).str.replace(",", ".").cast(pl.Float64)


def read(path: Path, member: str, columns: list[str]) -> pl.DataFrame:
    with zipfile.ZipFile(path) as archive:
        name = next(n for n in archive.namelist() if n.endswith(member))
        text = archive.read(name).decode("latin-1").encode()
    data = pl.read_csv(io.BytesIO(text), separator=";", infer_schema=False)
    if data.width != len(columns):
        raise ValueError(f"{path.name}: {data.width} columns instead of {len(columns)}")
    data.columns = columns
    return data


def download(kind: str, name: str) -> Path:
    path = RAW / kind / f"{name}.zip"
    if "--local" in sys.argv:
        return path
    time.sleep(PAUSE)
    return refresh(path, f"{URL}/{kind}/{name}")


def trips_of(path: Path) -> tuple[pl.DataFrame, pl.DataFrame]:
    """Totals per month and ministry, and the ministers' own trips."""
    start = pl.col("start").str.to_date("%d/%m/%Y")
    data = (
        read(path, "_Viagem.csv", TRIP)
        .filter(pl.col("status") == "Realizada")
        .select(
            "top", "agency", "name", "role",
            t=(start.dt.year() * 12 + start.dt.month() - 1).cast(pl.Int32),
            days=(pl.col("end").str.to_date("%d/%m/%Y") - start).dt.total_days() + 1,
            v=number("daily") + number("tickets") + number("other") - number("returned"),
        )
    )
    totals = (
        data.filter(~pl.col("agency").is_in(JOINED_LATER), pl.col("days") <= MAX_DAYS)
        .group_by("t", "top").agg(pl.sum("v"), n=pl.len())
    )
    ministers = data.filter(pl.col("role") == MINISTER)
    if path.stem == "2019":
        # The code arrived in August. The same people in the same ministry were ministers before it.
        ministers = data.join(ministers.select("name", "top").unique(), on=["name", "top"], how="semi")
    return totals, ministers.group_by("name", "top", "t").agg(pl.sum("v"), n=pl.len())


def purchase_month(data: pl.DataFrame) -> int:
    """The month of most purchases. Secret ones have no date, but close with the others."""
    day = pl.col("date").str.to_date("%d/%m/%Y")
    return data.filter(pl.col("date") != "").select((day.dt.year() * 12 + day.dt.month() - 1).mode().min()).item()


def cards() -> pl.DataFrame:
    """What the Presidency's units spent on cards, per month of purchase."""
    unit = pl.lit(None)
    for key, text in CARD_UNITS.items():
        unit = pl.when(pl.col("unit").str.contains(text, literal=True)).then(pl.lit(key)).otherwise(unit)
    months = {}
    for bill in range(CARDS_FIRST, THIS_MONTH + 1):
        name = f"{bill // 12}{bill % 12 + 1:02}"
        path = RAW / "cpgf" / f"{name}.zip"
        if bill > THIS_MONTH - 12 or not path.exists():
            try:
                download("cpgf", name)
            except urllib.error.HTTPError as error:
                # The latest ones may not be out yet. A hole before them, or a refusal, is an error.
                if error.code not in (403, 404) or bill < THIS_MONTH - 3:
                    raise
        if not path.exists():
            continue
        data = read(path, "_CPGF.csv", CARD)
        t = purchase_month(data)
        months[t] = (
            data.filter(pl.col("top").str.starts_with("Presid"))
            .select(t=pl.lit(t), unit=unit, v=number("amount"), secret=pl.col("holder").str.contains("(?i)sigilo"))
            .drop_nulls("unit").group_by("t", "unit").agg(pl.sum("v"), secret=pl.col("v").filter("secret").sum())
        )
    missing = [f"{t % 12 + 1}/{t // 12}" for t in range(min(months), max(months)) if t not in months]
    if missing:
        print(f"::warning::no card purchases for {missing}")
    return pl.concat(months.values())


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
    """The months that are still filling up, and how the method did on months that are complete."""
    last = len(values) - 1
    tested = [m for m in range(FIRST_TEST - FIRST, last + 1) if m + FIRST not in PANDEMIC]
    future, accuracy = [], []
    for horizon in range(1, THIS_MONTH - LAST + 1):
        actual = values[tested]
        model = np.array([predict(values, m, m - horizon) for m in tested])
        low, high = np.quantile(actual / model, [0.1, 0.9])
        value, t = predict(values, last + horizon, last), LAST + horizon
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


def main() -> None:
    parts = [trips_of(download("viagens", str(year))) for year in range(FIRST // 12, TODAY.year + 1)]
    totals, people = (pl.concat(tables) for tables in zip(*parts))
    amounts = series(totals, "v", FIRST, THIS_MONTH)
    known = LAST - FIRST + 1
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
        {"pt": short_name(top)[0], "en": short_name(top)[1], "values": series(group, "v", FIRST, LAST)}
        for (top,), group in totals.sort("top").group_by("top", maintain_order=True)
    ]
    people = people.filter(pl.col("t").is_between(MINISTERS_FROM, LAST))
    ministers = []
    for (name,), group in people.sort("name", "t").group_by("name", maintain_order=True):
        # Some led more than one ministry. The one with most trips names them.
        main_one = group.group_by("top").agg(pl.sum("n")).sort("n", "top", descending=[True, False])["top"][0]
        ministers.append({
            "n": KNOWN_AS.get(name) or name.title(), "pt": short_name(main_one)[0], "en": short_name(main_one)[1],
            "trips": [[t - FIRST, round(v), n] for t, v, n in group.group_by("t").agg(pl.sum("v"), pl.sum("n")).sort("t").rows()],
        })
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({
        "generated": TODAY.isoformat(),
        "first": [FIRST // 12, 1], "lastComplete": [LAST // 12, LAST % 12 + 1],
        "travel": amounts[:known], "trips": series(totals, "n", FIRST, LAST),
        "forecast": future, "accuracy": accuracy,
        "ministries": ministries, "ministers": ministers,
        # A month that the portal has not published is null.
        "cards": {
            "first": [card_first // 12, card_first % 12 + 1],
            "secret": of_card(card, "secret"),
            **{key: of_card(card.filter(pl.col("unit") == key)) for key in CARD_UNITS},
        },
    }, ensure_ascii=False, separators=(",", ":")))
    print(f"Wrote {OUT.relative_to(ROOT)}: {len(ministers)} ministers, complete to {LAST % 12 + 1}/{LAST // 12}, accuracy {accuracy}")


if __name__ == "__main__":
    main()
