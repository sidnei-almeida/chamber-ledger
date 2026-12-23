"""Federal travel and corporate cards by presidency, from the Transparency Portal. Not on the dashboard yet.

What the files do not tell on their own:
- Travel for 2011 to 2013 is published, but nearly empty. It starts in 2014.
- The armed forces and the foreign ministry joined the travel system between 2015 and 2021, so
  the raw total grows without anyone travelling more. The comparison leaves them out.
- Agencies carry today's names, also in old years.
- About 98% of what the Presidency spends on cards is secret: only the amount is known.
- Ministers have a code of their own (CNE-0001) only since August 2019.

Usage: uv run python -m research.executive   (downloads 2 GB on the first run)
"""

import io
import zipfile
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path

import polars as pl

from pipeline.clean import ROOT, refresh
from pipeline.prices import price_factors

OUT = ROOT / "data" / "outside" / "executivo"
URL = "https://portaldatransparencia.gov.br/download-de-dados"
# The last month with enough trips already settled.
END = date(2026, 11, 1)
JOINED_LATER = [
    "Comando da Aeronáutica", "Comando do Exército", "Comando da Marinha",
    "Ministério das Relações Exteriores - Unidades com vínculo direto",
]
PRESIDENTS = [("Dilma 1", date(2011, 1, 1)), ("Dilma 2", date(2015, 1, 1)), ("Temer", date(2016, 5, 12)), ("Bolsonaro", date(2019, 1, 1)), ("Lula 3", date(2023, 1, 1))]
PANDEMIC = (date(2020, 3, 1), date(2021, 12, 31))
TRIP = ["id", "proposal", "status", "urgent", "reason", "top_id", "top", "agency_id", "agency", "cpf", "name", "job", "role", "role_name", "start", "end", "places", "purpose", "daily", "tickets", "returned", "other"]
CARD = ["top_id", "top", "agency_id", "agency", "unit_id", "unit", "year", "month", "cpf", "name", "supplier_id", "supplier", "kind", "date", "amount"]


def number(column: str) -> pl.Expr:
    return pl.col(column).str.replace_all(".", "", literal=True).str.replace(",", ".").cast(pl.Float64)


def read(path: Path, member: str, columns: list[str]) -> pl.DataFrame:
    with zipfile.ZipFile(path) as archive:
        name = next(n for n in archive.namelist() if n.endswith(member))
        text = archive.read(name).decode("latin-1").encode()
    return pl.read_csv(io.BytesIO(text), separator=";", infer_schema=False, new_columns=columns)


def fetch(path: Path, url: str) -> Path:
    return path if path.exists() else refresh(path, url)


def president(day: pl.Expr) -> pl.Expr:
    result = pl.lit(PRESIDENTS[0][0])
    for name, start in PRESIDENTS[1:]:
        result = pl.when(day >= start).then(pl.lit(name)).otherwise(result)
    return result


def adjusted(data: pl.DataFrame, day: str) -> pl.DataFrame:
    month = (pl.col(day).dt.year() * 12 + pl.col(day).dt.month() - 1).cast(pl.Int32)
    prices = price_factors().select("t", factor="ipca")
    return data.with_columns(t=month, president=president(pl.col(day))).join(prices, on="t", how="left").with_columns(real=pl.col("amount") * pl.col("factor"))


def trips() -> pl.DataFrame:
    def year(y: int) -> pl.DataFrame:
        data = read(fetch(OUT / "viagens" / f"{y}.zip", f"{URL}/viagens/{y}"), "_Viagem.csv", TRIP)
        return data.filter(pl.col("status") == "Realizada").select(
            "top", "agency", "name", "role", "places", start=pl.col("start").str.to_date("%d/%m/%Y"),
            amount=number("daily") + number("tickets") + number("other") - number("returned"),
        )
    data = pl.concat(year(y) for y in range(2014, END.year + 1))
    return adjusted(data.filter(pl.col("start") < END), "start")


def cards() -> pl.DataFrame:
    months = [(y, m) for y in range(2013, END.year + 1) for m in range(1, 13) if date(y, m, 1) < END]
    with ThreadPoolExecutor(5) as pool:
        files = list(pool.map(lambda ym: fetch(OUT / "cartao" / f"{ym[0]}{ym[1]:02}.zip", f"{URL}/cpgf/{ym[0]}{ym[1]:02}"), months))
    data = pl.concat(read(file, "_CPGF.csv", CARD) for file in files)
    return adjusted(data.with_columns(amount=number("amount"), day=pl.date(pl.col("year").cast(pl.Int32), pl.col("month").cast(pl.Int32), 28)), "day")


def per_month(data: pl.DataFrame, day: str, first: date, skip: tuple[date, date] | None = None) -> pl.DataFrame:
    """Average month of each presidency, in R$ million of today."""
    days = pl.DataFrame({day: pl.date_range(first, END, closed="left", eager=True)})
    if skip:
        data, days = (table.filter(~pl.col(day).is_between(*skip)) for table in (data, days))
    length = days.group_by(president=president(pl.col(day))).agg(months=pl.len() / 30.44, since=pl.min(day))
    total = data.group_by("president").agg(real=pl.sum("real") / 1e6, count=pl.len())
    return total.join(length, on="president").sort("since").select(
        "president", pl.col("months").round(1), a_month=(pl.col("real") / pl.col("months")).round(2), thousand_a_month=(pl.col("count") / pl.col("months") / 1e3).round(1)
    )


def main() -> None:
    travel, card = trips(), cards()
    same = travel.filter(~pl.col("agency").is_in(JOINED_LATER))
    print("Travel, every agency", per_month(travel, "start", date(2014, 1, 1)))
    print("Travel, only agencies there from the start", per_month(same, "start", date(2014, 1, 1)))
    print("The same, without the pandemic", per_month(same, "start", date(2014, 1, 1), PANDEMIC))
    office = card.filter(pl.col("top").str.starts_with("Presid"), pl.col("unit").str.contains("SECRETARIA DE ADMINISTRACAO"))
    print("Cards of the president's own office", per_month(office, "day", date(2013, 1, 1)))
    presidency = card.filter(pl.col("top").str.starts_with("Presid"))
    secret = presidency.filter(pl.col("name").str.contains("(?i)sigilo"))["amount"].sum() / presidency["amount"].sum()
    print(f"Secret part of the Presidency's cards: {secret:.1%}")


if __name__ == "__main__":
    main()
