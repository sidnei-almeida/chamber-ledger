"""Clean Parquet and the dashboard's files -> Postgres, writing only the rows that changed.

Usage: uv run --env-file .env python -m pipeline.load            the Chamber, every day
       uv run --env-file .env python -m pipeline.load executive  the federal government, every week
"""

import hashlib
import json
import os
import sys
from pathlib import Path

import polars as pl
import psycopg

from pipeline.clean import CLEAN
from pipeline.export import OUT, WEEKLY

FIRST_DETAIL_YEAR = 2023
SCHEMA = Path(__file__).with_name("schema.sql")
# A bigger drop than this means that the source is broken, not corrected.
MAX_REMOVED = 0.05

TABLES = {
    "deputies": ["id"],
    "monthly_spending": ["deputy_id", "year", "month", "category"],
    "expenses": ["key"],
    "site_files": ["path"],
}


def with_keys(data: pl.DataFrame) -> pl.DataFrame:
    """Adds a stable key. Identical rows are numbered, so each one keeps its own."""
    columns = data.columns
    data = data.with_columns(copy=pl.int_range(pl.len()).over(columns))
    keys = [hashlib.md5(repr(row).encode()).hexdigest() for row in data.iter_rows()]
    return data.drop("copy").with_columns(key=pl.Series(keys))


def tables() -> dict[str, pl.DataFrame]:
    data = pl.read_parquet(CLEAN / "*.parquet")
    deputies = (
        data.sort("year", "month").group_by("deputy_id")
        .agg(pl.last("registry_id", "name", "party", "state"), pl.max("is_person"))
        .rename({"deputy_id": "id"})
    )
    monthly = data.group_by("deputy_id", "year", "month", "category").agg(
        pl.sum("amount").round(2), entries=pl.len()
    )
    expenses = with_keys(data.filter(pl.col("year") >= FIRST_DETAIL_YEAR)).select(
        "key", "deputy_id", "year", "month", "category", "supplier",
        # Eleven digits are a private person's CPF, which stays out of the database.
        supplier_cnpj=pl.when(pl.col("supplier_id").str.len_chars() == 14).then("supplier_id"),
        issued_on="issued_on", amount=pl.col("amount"), disallowed=pl.col("disallowed"),
        document_url="document_url",
    )
    # The dashboard reads these, so it changes together with the tables that the questions use.
    files = pl.DataFrame(
        [(str(path.relative_to(OUT)), path.read_text()) for path in sorted(OUT.rglob("*.json")) if path.name != WEEKLY],
        schema={"path": pl.String, "content": pl.String}, orient="row",
    )
    if files.filter(pl.col("path") == "overview.json").is_empty():
        raise FileNotFoundError("run pipeline.export first")
    return {"deputies": deputies, "monthly_spending": monthly, "expenses": expenses, "site_files": files}


def stage(cursor: psycopg.Cursor, table: str, data: pl.DataFrame) -> None:
    cursor.execute(f"create temp table new_{table} (like {table}) on commit drop")
    with cursor.copy(f"copy new_{table} ({', '.join(data.columns)}) from stdin (format csv)") as copy:
        for part in data.iter_slices(50_000):
            copy.write(part.write_csv(include_header=False))
    cursor.execute(f"analyze new_{table}")


def upsert(cursor: psycopg.Cursor, table: str, data: pl.DataFrame) -> int:
    keys = TABLES[table]
    values = [c for c in data.columns if c not in keys]
    cursor.execute(
        f"insert into {table} ({', '.join(data.columns)}) select {', '.join(data.columns)} from new_{table} "
        f"on conflict ({', '.join(keys)}) do update set {', '.join(f'{c} = excluded.{c}' for c in values)} "
        f"where ({', '.join(f'{table}.{c}' for c in values)}) "
        f"is distinct from ({', '.join(f'excluded.{c}' for c in values)})"
    )
    return cursor.rowcount


def delete_missing(cursor: psycopg.Cursor, table: str) -> int:
    same = " and ".join(f"n.{k} = {table}.{k}" for k in TABLES[table])
    kept = f"path <> '{WEEKLY}' and " if table == "site_files" else ""
    cursor.execute(f"delete from {table} where {kept}not exists (select from new_{table} n where {same})")
    return cursor.rowcount


def shrunk(old: dict, new: dict) -> bool:
    """Whether settled months lost money. Late accounts only add to them, so the source would be broken."""
    settled = len(old["travel"]) - 12
    return sum(new["travel"][:settled]) < sum(old["travel"][:settled]) * (1 - MAX_REMOVED)


def load_executive() -> None:
    content = (OUT / WEEKLY).read_text()
    with psycopg.connect(os.environ["NEON_URL"]) as connection, connection.cursor() as cursor:
        cursor.execute("select content from site_files where path = %s", (WEEKLY,))
        old = cursor.fetchone()
        if old and shrunk(json.loads(old[0]), json.loads(content)):
            raise ValueError("past months of federal travel would shrink; nothing was changed")
        cursor.execute(
            "insert into site_files (path, content) values (%s, %s) on conflict (path) do update set content = excluded.content",
            (WEEKLY, content),
        )
    print(f"written: {WEEKLY}")


def main() -> None:
    data = tables()
    # One transaction: readers see the old data or the new data, never a mix.
    with psycopg.connect(os.environ["NEON_URL"]) as connection, connection.cursor() as cursor:
        cursor.execute(SCHEMA.read_text())
        cursor.execute("select count(*) from expenses")
        before = cursor.fetchone()[0]
        for table, frame in data.items():
            stage(cursor, table, frame)
        changed = {table: upsert(cursor, table, frame) for table, frame in data.items()}
        removed = {table: delete_missing(cursor, table) for table in reversed(TABLES)}
        if removed["expenses"] > before * MAX_REMOVED:
            raise ValueError(f"{removed['expenses']} of {before} expenses would disappear; nothing was changed")
        cursor.execute(
            "insert into loads (added, removed, total) values (%s, %s, %s)",
            (changed["expenses"], removed["expenses"], data["expenses"].height),
        )
    print(f"written: {changed}\nremoved: {removed}")


if __name__ == "__main__":
    load_executive() if sys.argv[1:] == ["executive"] else main()
