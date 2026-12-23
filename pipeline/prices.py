"""Measures that bring old amounts to today's money, from the Central Bank's public API (SGS).

There is no single inflation. Each index answers a different question, so the dashboard lets the
reader choose. IPCA is the default. M2 is not a price index: it is the amount of money that exists.
"""

import json

import polars as pl

from pipeline.clean import RAW, refresh

URL = "https://api.bcb.gov.br/dados/serie/bcdata.sgs.{code}/dados?formato=json&dataInicial=01/01/2009"
DEFAULT = "ipca"
# M2 without its seasonal swing, or every December would look cheaper than it was.
SERIES = {"ipca": 433, "inpc": 188, "fipe": 193, "fgv": 191, "igpm": 189, "m2": 27842}
# This one is published as a level, and the others as monthly changes in percent.
LEVELS = {"m2"}
FIRST = 2009 * 12


def factors(items: list[dict], level: bool) -> dict[int, float]:
    """Month -> multiplier that brings it to the latest published month."""
    index, values = 1.0, {}
    for item in items:
        _, month, year = item["data"].split("/")
        value = float(item["valor"])
        index = value if level else index * (1 + value / 100)
        values[int(year) * 12 + int(month) - 1] = index
    if sorted(values) != list(range(FIRST, FIRST + len(values))):
        raise ValueError("the index has missing months")
    return {t: index / value for t, value in values.items()}


def price_factors() -> pl.DataFrame:
    """One row per month (`t`) and one column per index."""
    tables = {}
    for key, code in SERIES.items():
        path = refresh(RAW / f"{key}.json", URL.format(code=code))
        tables[key] = factors(json.loads(path.read_text()), key in LEVELS)
    # Months without a published value yet are already at current prices.
    last = max(max(table) for table in tables.values()) + 12
    return pl.DataFrame({
        "t": pl.Series(range(FIRST, last + 1), dtype=pl.Int32),
        **{key: [table.get(t, 1.0) for t in range(FIRST, last + 1)] for key, table in tables.items()},
    })
