"""Measures that bring old amounts to today's money, from the Central Bank's public API (SGS).

There is no single inflation. Each index answers a different question, so the dashboard lets the
reader choose. IPCA is the default. M2 is not a price index: it is the amount of money that exists.
"""

import json
import os
from concurrent.futures import ThreadPoolExecutor
from http.client import HTTPException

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


def read(key: str) -> dict[int, float]:
    """The latest factors. If the download fails or is broken, those of the last good copy."""
    path, level = RAW / f"{key}.json", key in LEVELS
    kept = (path.read_bytes(), path.stat().st_mtime) if path.exists() else None
    before = factors(json.loads(kept[0]), level) if kept else {}
    try:
        table = factors(json.loads(refresh(path, URL.format(code=SERIES[key])).read_text()), level)
        if len(table) < max(1, len(before)):
            raise ValueError("the index lost months")
        return table
    except (OSError, HTTPException, ValueError, KeyError, TypeError) as error:
        if not kept:
            raise
        path.write_bytes(kept[0])
        os.utime(path, (kept[1], kept[1]))
        print(f"::warning::{key}: using the last good copy, because the new one failed ({error!r})")
        return before


def price_factors() -> pl.DataFrame:
    """One row per month (`t`) and one column per index."""
    # All at once, so that a slow answer from the Central Bank does not use up the job's time.
    with ThreadPoolExecutor(len(SERIES)) as pool:
        tables = dict(zip(SERIES, pool.map(read, SERIES)))
    # Months without a published value yet are already at current prices.
    last = max(max(table) for table in tables.values()) + 12
    return pl.DataFrame({
        "t": pl.Series(range(FIRST, last + 1), dtype=pl.Int32),
        **{key: [table.get(t, 1.0) for t in range(FIRST, last + 1)] for key, table in tables.items()},
    })
