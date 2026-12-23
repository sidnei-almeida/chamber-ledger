"""Clean Parquet -> the JSON files behind the dashboard, which `pipeline.load` publishes.

Usage: uv run python -m pipeline.export
"""

import json
import re
import shutil
from collections import defaultdict

import polars as pl

from pipeline.ceiling import summary as ceiling_summary
from pipeline.clean import CLEAN, ROOT, TODAY
from pipeline.forecast import (
    HORIZONS,
    LAST_COMPLETE,
    backtest,
    chamber_totals,
    forecast_total,
    scores,
)
from pipeline.pandemic import summary as pandemic_summary
from pipeline.prices import DEFAULT, FIRST, SERIES, price_factors

OUT = ROOT / "data" / "site"
# Written by pipeline.executive once a week. The daily run must leave it where it is.
WEEKLY = "executive.json"
# 2009 is left out: deputies only started to use the allowance as we know it during that year.
# A year enters with its third complete month: averages over fewer say little.
DETAIL_YEARS = range(2010, (LAST_COMPLETE - 2) // 12 + 1)
# First year of each presidential term with complete data.
TERMS = range(2011, LAST_COMPLETE // 12 + 1, 4)
# Amounts come adjusted by the default index. For the others, the dashboard recalculates them.
OTHER_INDEXES = [key for key in SERIES if key != DEFAULT]

CATEGORIES = {
    "DIVULGAÇÃO DA ATIVIDADE PARLAMENTAR": ("publicity", "Divulgação do mandato", "Publicity"),
    "LOCAÇÃO OU FRETAMENTO DE VEÍCULOS AUTOMOTORES": ("cars", "Aluguel de veículos", "Vehicle rental"),
    # Until 2013 vehicles shared this category with boats.
    "LOCAÇÃO DE VEÍCULOS AUTOMOTORES OU FRETAMENTO DE EMBARCAÇÕES": ("cars", "Aluguel de veículos", "Vehicle rental"),
    "MANUTENÇÃO DE ESCRITÓRIO DE APOIO À ATIVIDADE PARLAMENTAR": ("office", "Escritório de apoio", "Local office"),
    "COMBUSTÍVEIS E LUBRIFICANTES": ("fuel", "Combustível", "Fuel"),
    "HOSPEDAGEM ,EXCETO DO PARLAMENTAR NO DISTRITO FEDERAL": ("hotels", "Hospedagem", "Hotels"),
    "TELEFONIA": ("phone", "Telefonia", "Phone"),
    "LOCAÇÃO OU FRETAMENTO DE AERONAVES": ("aircraft", "Fretamento de aeronaves", "Aircraft charter"),
    "SERVIÇO DE SEGURANÇA PRESTADO POR EMPRESA ESPECIALIZADA": ("security", "Segurança", "Security"),
    "FORNECIMENTO DE ALIMENTAÇÃO DO PARLAMENTAR": ("meals", "Alimentação", "Meals"),
    "CONSULTORIAS, PESQUISAS E TRABALHOS TÉCNICOS": ("consulting", "Consultorias", "Consulting"),
    "SERVIÇOS POSTAIS": ("postage", "Correios", "Postage"),
}
AIR = ("air", "Passagens aéreas", "Air tickets")
OTHER = ("other", "Outras", "Other")


def proper(name: str) -> str:
    """Older files have names in capitals."""
    if not name.isupper():
        return "JHC" if name == "Jhc" else name
    small = {"da", "das", "de", "do", "dos", "e"}
    words = [w if i and w in small else re.sub(r"[^\W\d_]+", lambda part: part[0].capitalize(), w) for i, w in enumerate(name.lower().split())]
    return " ".join(w.upper() if w == "Acm" else w for w in words)


def load() -> pl.DataFrame:
    def label(position: int) -> pl.Expr:
        return (
            pl.when(pl.col("category").str.starts_with("PASSAGEM AÉREA")).then(pl.lit(AIR[position]))
            .otherwise(pl.col("category").replace_strict(
                {k: v[position] for k, v in CATEGORIES.items()}, default=OTHER[position], return_dtype=pl.String
            ))
        )

    return (
        pl.read_parquet(CLEAN / "*.parquet")
        .with_columns(
            t=pl.col("year").cast(pl.Int32) * 12 + pl.col("month") - 1, cat=label(0),
            # The source marks a party that changed its name with asterisks.
            party=pl.col("party").str.strip_chars("*"),
        )
        .join(price_factors(), on="t", how="left")
        .with_columns(real=pl.col("amount") * pl.col(DEFAULT))
    )


def monthly(data: pl.DataFrame) -> list[dict]:
    totals = data.group_by("year", "month").agg(v=pl.sum("amount").round(0), r=pl.sum("real").round(0))
    return totals.sort("year", "month").rename({"year": "y", "month": "m"}).to_dicts()


def categories(data: pl.DataFrame) -> list[dict]:
    names = {k: (pt, en) for k, pt, en in [*CATEGORIES.values(), AIR, OTHER]}
    by_year = data.group_by("cat", "year").agg(v=pl.sum("amount").round(0), r=pl.sum("real").round(0))
    result = [
        {
            "key": key, "pt": names[key][0], "en": names[key][1],
            "years": {str(row["year"]): [row["v"], row["r"]] for row in group.to_dicts()},
        }
        for (key,), group in by_year.group_by("cat")
    ]
    return sorted(result, key=lambda c: -sum(v for v, _ in c["years"].values()))


def deputies(data: pl.DataFrame) -> dict[str, list[dict]]:
    """Per year. `a` is the average month, over complete months with spending."""
    people = data.filter(pl.col("is_person"))
    months = (
        people.filter(pl.col("t") <= LAST_COMPLETE)
        .group_by("deputy_id", "year", "t").agg(pl.sum("amount", "real"), pl.first(OTHER_INDEXES))
        .filter(pl.col("amount") > 0)
        .group_by("deputy_id", "year")
        .agg(
            a=pl.mean("amount").round(0), ar=pl.mean("real").round(0), m=pl.len(),
            others=pl.concat_list([(pl.col("amount") * pl.col(key)).mean().round(0).cast(pl.Int64) for key in OTHER_INDEXES]),
        )
    )
    table = (
        people.sort("t").group_by("deputy_id", "year")
        .agg(
            rid=pl.last("registry_id"), n=pl.last("name"), p=pl.last("party"), uf=pl.last("state"),
            v=pl.sum("amount").round(0), r=pl.sum("real").round(0),
        )
        .join(months, on=["deputy_id", "year"])
        .rename({"deputy_id": "id"})
        .with_columns(pl.col("n").map_elements(proper, return_dtype=pl.String))
        .sort("v", "id", descending=[True, False])
    )
    return {str(y): table.filter(pl.col("year") == y).drop("year").to_dicts() for y in DETAIL_YEARS}


def terms(data: pl.DataFrame) -> dict[str, dict[str, list[int]]]:
    """Spending per category in each month of a presidential term, at today's prices."""
    result: dict = {str(first): defaultdict(lambda: [0] * 48) for first in TERMS}
    rows = data.filter((pl.col("year") >= TERMS[0]) & (pl.col("t") <= LAST_COMPLETE))
    for row in rows.group_by("cat", "t").agg(pl.sum("real")).sort("cat", "t").to_dicts():
        position = row["t"] - TERMS[0] * 12
        result[str(TERMS[position // 48])][row["cat"]][position % 48] = round(row["real"])
    return result


def prices() -> list[dict]:
    """The multipliers of each index, by month since January 2009."""
    table = price_factors().filter(pl.col("t") <= TODAY.year * 12 + TODAY.month - 1)
    return [{"key": key, "factors": [round(value, 5) for value in table[key]]} for key in SERIES]


def spending(data: pl.DataFrame) -> dict[str, list[int]]:
    """Spending per category in each month since January 2009, at the prices of the time."""
    result: dict = defaultdict(lambda: [0] * (TODAY.year * 12 + TODAY.month - FIRST))
    for row in data.group_by("cat", "t").agg(pl.sum("amount")).to_dicts():
        result[row["cat"]][row["t"] - FIRST] = round(row["amount"])
    return result


def state_medians(data: pl.DataFrame) -> dict[str, dict[str, list]]:
    """Median spending per year, state and month, among deputies who spent that month."""
    medians = (
        data.filter(pl.col("is_person"))
        .group_by("state", "year", "month", "deputy_id").agg(pl.sum("amount"))
        .filter(pl.col("amount") > 0)
        .group_by("state", "year", "month").agg(pl.median("amount").round(0))
    )
    result: dict = defaultdict(lambda: defaultdict(lambda: [None] * 12))
    for row in medians.drop_nulls("state").to_dicts():
        result[str(row["year"])][row["state"]][row["month"] - 1] = row["amount"]
    return result


def write(path: str, content) -> None:
    file = OUT / path
    file.parent.mkdir(parents=True, exist_ok=True)
    file.write_text(json.dumps(content, ensure_ascii=False, separators=(",", ":"), sort_keys=True))


def write_details(data: pl.DataFrame) -> int:
    """One file per deputy, loaded when the reader opens a profile."""
    people = data.filter(pl.col("is_person"))
    files: dict = defaultdict(lambda: defaultdict(dict))

    for row in people.group_by("deputy_id", "year", "month").agg(pl.sum("amount").round(0)).to_dicts():
        year = files[row["deputy_id"]][str(row["year"])]
        year.setdefault("months", [0] * 12)[row["month"] - 1] = row["amount"]

    for row in people.group_by("deputy_id", "year", "cat").agg(pl.sum("amount").round(0)).to_dicts():
        files[row["deputy_id"]][str(row["year"])].setdefault("cats", {})[row["cat"]] = row["amount"]

    # The same company is written in many ways, so its most common name is shown.
    # Supplier ids are left out: some are the CPF of private individuals.
    suppliers = (
        people.group_by("deputy_id", "year", "supplier_id")
        .agg(pl.col("supplier").drop_nulls().mode().min(), v=pl.sum("amount").round(0), n=pl.len())
        .sort("v", "supplier_id", descending=[True, False]).group_by("deputy_id", "year", maintain_order=True).head(5)
    )
    for row in suppliers.to_dicts():
        files[row["deputy_id"]][str(row["year"])].setdefault("suppliers", []).append(
            [row["supplier"], row["v"], row["n"]]
        )

    largest = (
        people.sort("amount", "issued_on", "document_url", descending=[True, False, False]).group_by("deputy_id", "year", maintain_order=True).head(5)
    )
    for row in largest.to_dicts():
        files[row["deputy_id"]][str(row["year"])].setdefault("top", []).append({
            "d": row["issued_on"].isoformat() if row["issued_on"] else None,
            "c": row["cat"], "s": row["supplier"], "v": row["amount"], "u": row["document_url"],
        })

    for deputy_id, years in files.items():
        write(f"deputies/{deputy_id}.json", years)
    return len(files)


def forecasts(data: pl.DataFrame) -> tuple[list[dict], list[dict]]:
    received = {
        (row["year"], row["month"]): row["amount"]
        for row in data.filter(pl.col("is_person")).group_by("year", "month").agg(pl.sum("amount")).to_dicts()
    }
    future, accuracy = [], []
    for horizon in HORIZONS:
        history = backtest(horizon)
        totals = chamber_totals(history, horizon, "model")
        item = forecast_total(horizon, totals)
        future.append({
            "y": item["year"], "m": item["month"], "v": round(item["value"]),
            "lo": round(item["low"]), "hi": round(item["high"]),
            "received": round(received.get((item["year"], item["month"]), 0)),
        })
        table = scores(history, totals).filter(pl.col("level") == "total")
        accuracy.append({
            "horizon": horizon,
            **{name: round(table[name].mean(), 1) for name in ("naive", "model")},
            "years": table.select("year", "naive", "model").to_dicts() if horizon == 1 else [],
        })
    return future, accuracy


def main() -> None:
    for path in OUT.glob("*"):
        if path.is_dir():
            shutil.rmtree(path)
        elif path.name != WEEKLY:
            path.unlink()
    data = load()
    recent = data.filter(pl.col("year").is_in(list(DETAIL_YEARS)))
    future, accuracy = forecasts(data)
    people, medians = deputies(recent), state_medians(recent)
    for year, list_ in people.items():
        write(f"years/{year}.json", {"deputies": list_, "stateMedians": medians[year]})
    write("overview.json", {
        "generated": TODAY.isoformat(),
        "lastComplete": [LAST_COMPLETE // 12, LAST_COMPLETE % 12 + 1],
        "rows": data.height,
        "monthly": monthly(data),
        "forecast": future,
        "accuracy": accuracy,
        "pandemic": pandemic_summary(),
        "ceiling": ceiling_summary(LAST_COMPLETE // 12 - 1),
        "categories": categories(recent),
        "terms": terms(data),
        "prices": prices(),
        "spending": spending(data),
        # The other years are loaded when the reader picks one.
        "deputies": {year: people[year] for year in list(people)[-2:]},
        "stateMedians": {year: medians[year] for year in list(people)[-2:]},
        "linked": {
            str(row["year"]): round(row["linked"], 3)
            for row in recent.group_by("year").agg(linked=pl.col("document_url").is_not_null().mean()).to_dicts()
        },
    })
    print(f"Wrote overview.json and {write_details(recent)} deputy files to {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
