"""The monthly spending ceiling of each state, and how much of it gets used.

`ceilings.csv` comes from the tables in the Chamber's own acts, which amend Ato da Mesa
43/2009. The one exception is act 244/2026: it only says that the values follow inflation
(IPCA) from February 2023 to December 2025, so those rows are calculated.
"""

from pathlib import Path

import polars as pl

from pipeline.clean import CLEAN, TODAY

CEILINGS = Path(__file__).with_name("ceilings.csv")
PUBLICITY = pl.col("category") == "DIVULGAÇÃO DA ATIVIDADE PARLAMENTAR"
# An election year counts once its campaign months, July to September, are over.
GENERAL_ELECTIONS = [y for y in range(2010, TODAY.year + 1, 4) if (y, 10) <= (TODAY.year, TODAY.month)]


def monthly_ceilings(first: int, last: int) -> pl.DataFrame:
    """Ceiling in force in each state and month, with months as year * 12 + (month - 1)."""
    acts = (
        pl.read_csv(CEILINGS)
        .select("state", "ceiling", t=(pl.col("year") * 12 + pl.col("month") - 1).cast(pl.Int32))
        .sort("t")
    )
    months = pl.DataFrame({"t": range(first, last + 1)}, schema={"t": pl.Int32})
    return (
        acts.select("state").unique().join(months, how="cross").sort("t")
        .join_asof(acts, on="t", by="state", check_sortedness=False)
        .sort("state", "t")
        # The current allowance started in mid-2009; earlier months take its first value.
        .with_columns(pl.col("ceiling").fill_null(strategy="backward").over("state"))
    )


def summary(last_year: int) -> dict:
    """Use of the yearly ceiling, and what falls before general elections."""
    data = pl.read_parquet(CLEAN / "*.parquet").filter(pl.col("is_person"))
    ceilings = (
        monthly_ceilings(2010 * 12, last_year * 12 + 11)
        .group_by("state", year=(pl.col("t") // 12).cast(pl.Int16)).agg(pl.sum("ceiling"))
    )
    use = (
        data.group_by("deputy_id", "state", "year")
        .agg(pl.sum("amount"), months=pl.col("month").filter(pl.col("amount") > 0).n_unique())
        # Deputies in office for the whole year only.
        .filter(pl.col("months") >= 11)
        .join(ceilings, on=["state", "year"])
        .with_columns(use=100 * pl.col("amount") / pl.col("ceiling"))
        .group_by("year").agg(
            median=pl.median("use").round(1),
            low=pl.quantile("use", 0.25).round(1),
            high=pl.quantile("use", 0.75).round(1),
            above90=(100 * (pl.col("use") >= 90).mean()).round(0),
        )
        .sort("year").rename({"year": "y"})
    )

    def change(rows: pl.Expr) -> pl.Expr:
        def total(*months: int) -> pl.Expr:
            return pl.col("amount").filter(rows & pl.col("month").is_in(months)).sum()

        return (100 * (total(7, 8, 9) / total(3, 4, 5) - 1)).round(1)

    elections = (
        data.filter(pl.col("year").is_in(GENERAL_ELECTIONS))
        .group_by("year").agg(publicity=change(PUBLICITY), rest=change(~PUBLICITY))
        .sort("year").rename({"year": "y"})
    )
    return {"years": use.to_dicts(), "elections": elections.to_dicts()}
