"""Raw yearly CSVs -> clean Parquet.

The source changes every day, for old years too. Each run asks it for the files that are newer
than the local ones.

Usage: uv run python -m pipeline.clean [year ...]
"""

import functools
import http.client
import io
import os
import sys
import time
import urllib.error
import urllib.request
import zipfile
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor, wait
from datetime import date
from email.utils import formatdate, parsedate_to_datetime
from pathlib import Path

import polars as pl

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw"
CLEAN = ROOT / "data" / "clean"
URL = "https://www.camara.leg.br/cotas/Ano-{year}.csv.zip"
# AS_OF=2026-12-22 runs the pipeline as if it were that day.
TODAY = date.fromisoformat(os.environ.get("AS_OF") or date.today().isoformat())
YEARS = range(2009, TODAY.year + 1)
PATIENCE = 10 * 60

# The source stores ordinary expenses as negative numbers, but these categories as
# positive ones. In the clean data, spending is always positive and refunds negative.
POSITIVE_IN_SOURCE = r"^(PASSAGEM AÉREA - (SIGEPA|RPA|MISSÃO OFICIAL)|COMPLEMENTAÇÃO DO AUXÍLIO-MORADIA)"

# Sole traders often have their owner's CPF, a personal id, in the business name.
# Many are glued to the name, miss a digit or are padded with zeros, so any run of 9 to 13
# digits goes. Company numbers have 14 and stay.
CPF = r"(^|\D)(?:\d{3}\.?\d{3}\.?\d{3}[-.]?\d{2}|\d{9,13}|000\d{11})(\D|$)"


def discreet[**P, T](function: Callable[P, T]) -> Callable[P, T]:
    """Keeps the source's rows out of the job's log, which is public.

    Polars puts what it cannot read in its errors, and one broken line can bring the rest of the
    file along, with the names and personal ids in it.
    """
    @functools.wraps(function)
    def call(*args: P.args, **kwargs: P.kwargs) -> T:
        try:
            return function(*args, **kwargs)
        except pl.exceptions.PolarsError as error:
            raise ValueError(f"{function.__name__}({args[0]}): {type(error).__name__}") from None
    return call


def refresh(path: Path, url: str, attempts: int = 4) -> Path:
    """Downloads `url`, unless the local copy is already the latest one."""
    request = urllib.request.Request(url)
    if path.exists():
        request.add_header("If-Modified-Since", formatdate(path.stat().st_mtime, usegmt=True))
    for attempt in range(1, attempts + 1):
        try:
            with urllib.request.urlopen(request, timeout=120) as response:
                content, modified = response.read(), response.headers["Last-Modified"]
            break
        except urllib.error.HTTPError as error:
            if error.code == 304:
                return path
            if error.code < 500 or attempt == attempts:
                raise
        # The second one is a download cut halfway.
        except (OSError, http.client.HTTPException):
            if attempt == attempts:
                raise
        time.sleep(5 * 2**attempt)
    if path.suffix == ".zip" and not zipfile.is_zipfile(io.BytesIO(content)):
        # A page instead of the file. Written, it would take the place of a good copy.
        raise ValueError(f"{url} did not answer with a zip file")
    path.parent.mkdir(parents=True, exist_ok=True)
    partial = path.with_name(path.name + ".part")
    partial.write_bytes(content)
    if modified:
        stamp = parsedate_to_datetime(modified).timestamp()
        os.utime(partial, (stamp, stamp))
    partial.replace(path)
    return path


def read_csv(content: bytes, name: str) -> pl.DataFrame:
    data = pl.read_csv(io.BytesIO(content), separator=";", infer_schema=False)
    # Every line starts with a quote. One quote too many would take the lines after it into the same
    # value, with no error. A quote and a semicolon only end a value that has a line break.
    lines = content.count(b'\n"') - content.count(b'\n";')
    if data.height != lines:
        raise ValueError(f"{name}: {lines} lines, but {data.height} were read")
    return data


def read_raw(path: Path) -> pl.DataFrame:
    with zipfile.ZipFile(path) as archive:
        return read_csv(archive.read(archive.namelist()[0]), path.name)


def _text(column: str) -> pl.Expr:
    value = pl.col(column).str.strip_chars()
    return pl.when(value != "").then(value)


def _without_cpf(column: str) -> pl.Expr:
    value = pl.col(column).str.strip_chars()
    # Twice: a match takes the character after it, which a second CPF right there also needs.
    cleaned = value.str.replace_all(CPF, "${1}${2}").str.replace_all(CPF, "${1}${2}").str.strip_chars(" -–/.,:()")
    value = pl.when(value.str.contains(CPF)).then(cleaned).otherwise(value)
    return pl.when(value != "").then(value)


def _number(column: str) -> pl.Expr:
    return pl.col(column).str.replace(",", ".").cast(pl.Float64, strict=False).fill_null(0)


def clean(raw: pl.DataFrame) -> pl.DataFrame:
    sign = pl.when(pl.col("category").str.contains(POSITIVE_IN_SOURCE)).then(1).otherwise(-1)
    return (
        raw.select(
            year=pl.col("numAno").cast(pl.Int16),
            month=pl.col("numMes").cast(pl.Int8),
            deputy_id=_text("nuDeputadoId").cast(pl.Int32),
            # The id used by the open-data API and by the official photos.
            registry_id=_text("ideCadastro").cast(pl.Int32, strict=False),
            name=_text("txNomeParlamentar"),
            party=_text("sgPartido"),
            state=_text("sgUF").replace("NA", None),
            # Party leaderships spend too, but have no person behind them.
            is_person=_text("cpf").is_not_null(),
            category=_text("txtDescricao").str.strip_chars_end("."),
            supplier=_without_cpf("txtFornecedor"),
            supplier_id=_text("txtCNPJCPF").str.replace_all(r"\D", ""),
            issued_on=_text("datEmissao").str.head(10).str.to_date(strict=False),
            net=_number("vlrLiquido"),
            disallowed=_number("vlrGlosa").abs(),
            # "0" means that the source has no document id.
            document_id=_text("ideDocumento").replace("0", None),
            document_number=_text("txtNumero"),
            passenger=_text("txtPassageiro"),
            route=_text("txtTrecho"),
            document_url=_text("urlDocumento"),
        )
        .with_columns(amount=(pl.col("net") * sign).round(2))
        .drop("net")
    )


def validate(raw: pl.DataFrame, data: pl.DataFrame, year: int) -> None:
    """Stops the load when the source changed in a way the cleaning does not expect."""
    problems = []
    if data.height != raw.height:
        problems.append(f"row count changed from {raw.height} to {data.height}")
    if (data["year"] != year).any():
        problems.append("rows from another year")
    if not data["month"].is_between(1, 12).all():
        problems.append("invalid months")
    for column in ("deputy_id", "category"):
        if missing := data[column].null_count():
            problems.append(f"{missing} rows without {column}")

    totals = data.group_by("category").agg(pl.sum("amount"))
    # In the first days of a year, one refund may be more than the few expenses of its category.
    early = year == TODAY.year and TODAY.month == 1
    if not early and (negative := totals.filter(pl.col("amount") < 0)).height:
        problems.append(f"negative category totals: {negative['category'].to_list()}")
    if problems:
        raise ValueError(f"{year}: " + "; ".join(problems))


@discreet
def run(year: int) -> str:
    try:
        raw = read_raw(refresh(RAW / f"{year}.zip", URL.format(year=year)))
    except urllib.error.HTTPError as error:
        # In the first days of January the new year has no file yet.
        if error.code == 404 and year == TODAY.year and TODAY.month == 1:
            return f"{year}: not published yet"
        raise
    if raw.is_empty() and year == TODAY.year:
        return f"{year}: no expenses yet"
    data = clean(raw)
    validate(raw, data, year)
    CLEAN.mkdir(parents=True, exist_ok=True)
    data.write_parquet(CLEAN / f"{year}.parquet", compression="zstd")
    return f"{year}: {data.height:,} rows, R$ {data['amount'].sum():,.0f}"


if __name__ == "__main__":
    years = [int(y) for y in sys.argv[1:]] or YEARS
    pool, failed = ThreadPoolExecutor(4), False
    jobs = {year: pool.submit(run, year) for year in years}
    # A run takes less than a minute. A server that does not answer could hold it for almost an hour.
    late = wait(jobs.values(), timeout=PATIENCE).not_done
    for year, job in jobs.items():
        try:
            print(f"FAILED {year}: not done after {PATIENCE // 60} minutes" if job in late else job.result())
        except Exception as error:
            failed = True
            print(f"FAILED {year}: {error}")
    sys.stdout.flush()
    # Not `sys.exit`, which would wait for the ones that are stuck.
    os._exit(failed or bool(late))
