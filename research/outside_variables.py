"""Does anything outside the expense data improve the forecast?

Six monthly series are tried as a small correction to the model's own error. Each one is
used only from the month in which it would have been published. As a ceiling for what they
could give, the same correction is also computed with their future values, which a real
forecast never has.

The first run downloads about 500 MB to `data/outside`.

Usage: uv run python -m research.outside_variables
"""

import json
import multiprocessing
import urllib.request
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from pathlib import Path

import numpy as np
import polars as pl

from pipeline.clean import ROOT, YEARS
from pipeline.forecast import LAST_COMPLETE, TEST_YEARS, fit_predict, monthly_panel
from research.evaluation import yearly_error

RESULTS = Path(__file__).with_name("results")
OUTSIDE = ROOT / "data" / "outside"
CHAMBER = "https://dadosabertos.camara.leg.br/arquivos/{name}/csv/{name}-{year}.csv"
CENTRAL_BANK = (
    "https://api.bcb.gov.br/dados/serie/bcdata.sgs.{code}/dados"
    "?formato=json&dataInicial=01/01/2008&dataFinal=31/12/2026"
)
ANAC = (
    "https://sistemas.anac.gov.br/dadosabertos/Voos%20e%20opera%C3%A7%C3%B5es%20a%C3%A9reas/"
    "Dados%20Estat%C3%ADsticos%20do%20Transporte%20A%C3%A9reo/Dados_Estatisticos.csv"
)
FIRST = 2008 * 12
MONTHS = 2027 * 12 - FIRST
FIRST_CORRECTED = 2013  # the model needs a few years before its errors mean anything
# Months between the end of a month and the publication of its value.
DELAY = {"Events": 0, "Votes": 0, "Air passengers": 1, "Economic activity": 2, "Unemployment": 2, "Dollar": 0}


def fetch(name: str, url: str) -> Path:
    path = OUTSIDE / name
    if not path.exists():
        OUTSIDE.mkdir(parents=True, exist_ok=True)
        partial = path.with_suffix(".part")
        with urllib.request.urlopen(url, timeout=120) as response, partial.open("wb") as file:
            while chunk := response.read(1 << 20):
                file.write(chunk)
        partial.rename(path)
    return path


def series(rows) -> np.ndarray:
    """(month, value) pairs as an array with one position per month since 2008."""
    values = np.full(MONTHS, np.nan)
    for t, value in rows:
        if value is not None and 0 <= t - FIRST < MONTHS:
            values[t - FIRST] = value
    return values


def chamber(name: str, date: str) -> np.ndarray:
    """How many events or votes the Chamber held in each month."""
    with ThreadPoolExecutor(6) as pool:
        paths = list(pool.map(lambda y: fetch(f"{name}-{y}.csv", CHAMBER.format(name=name, year=y)), YEARS))
    dates = pl.concat([
        pl.read_csv(path, separator=";", infer_schema=False, truncate_ragged_lines=True).select(date) for path in paths
    ])[date]
    month = dates.str.head(4).cast(pl.Int32, strict=False) * 12 + dates.str.slice(5, 2).cast(pl.Int32, strict=False) - 1
    values = series(month.drop_nulls().value_counts().rows())
    known = slice(2009 * 12 - FIRST, LAST_COMPLETE + 1 - FIRST)
    values[known] = np.nan_to_num(values[known])  # a month without rows had none
    return values


def central_bank(code: int) -> np.ndarray:
    rows = json.loads(fetch(f"sgs-{code}.json", CENTRAL_BANK.format(code=code)).read_text())
    return series((int(r["data"][6:]) * 12 + int(r["data"][3:5]) - 1, float(r["valor"])) for r in rows)


def air_passengers() -> np.ndarray:
    flights = (
        pl.scan_csv(fetch("anac.csv", ANAC), separator=";", skip_rows=1, infer_schema=False, truncate_ragged_lines=True)
        .filter(pl.col("NATUREZA").str.starts_with("DOM"))
        .group_by(t=pl.col("ANO").cast(pl.Int32) * 12 + pl.col("MES").cast(pl.Int32) - 1)
        .agg(pl.col("PASSAGEIROS_PAGOS").cast(pl.Float64, strict=False).sum())
    )
    return series(flights.collect().rows())


def yearly_change(values: np.ndarray) -> np.ndarray:
    return values / np.concatenate([np.full(12, np.nan), values[:-12]])


def variables() -> dict[str, np.ndarray]:
    return {
        # The constants keep the ratio stable in January, when the Chamber barely meets.
        "Events": yearly_change(chamber("eventos", "dataHoraInicio") + 5),
        "Votes": yearly_change(chamber("votacoes", "data") + 20),
        "Air passengers": yearly_change(air_passengers()),
        "Economic activity": yearly_change(central_bank(24363)),
        "Unemployment": central_bank(24369),
        "Dollar": yearly_change(central_bank(3698)),
    }


def model_totals(horizon: int) -> pl.DataFrame:
    """The model's out-of-sample totals, from the first corrected year."""
    panel = monthly_panel(horizon).filter(pl.col("y").is_not_null())
    parts = []
    for year in range(FIRST_CORRECTED, TEST_YEARS.stop):
        test = panel.filter(pl.col("year") == year)
        predicted = fit_predict(panel.filter(pl.col("year") < year), test)
        parts.append(test.select("year", "t", "y").with_columns(model=pl.Series(predicted)))
    return pl.concat(parts).group_by("year", "t").agg(pl.sum("y", "model")).sort("t")


def corrected(totals: pl.DataFrame, outside: list[np.ndarray], horizon: int, penalty: float = 5.0) -> np.ndarray:
    """Ridge regression of the model's past errors on the outside variables."""
    t, model = totals["t"].to_numpy(), totals["model"].to_numpy()
    error = np.log(totals["y"].to_numpy() / model)
    x = np.column_stack(outside)
    result = model.copy()
    for i in np.where(t >= TEST_YEARS.start * 12)[0]:
        past = t <= t[i] - horizon  # errors already known when the forecast is made
        mean, spread = x[past].mean(0), x[past].std(0) + 1e-6
        z = np.clip((x[past] - mean) / spread, -3, 3)
        weights = np.linalg.solve(z.T @ z + penalty * np.eye(z.shape[1]), z.T @ (error[past] - error[past].mean()))
        now = np.clip((x[i] - mean) / spread, -3, 3)
        result[i] = model[i] * np.exp(np.clip(now @ weights, -0.5, 0.5))
    return result


def experiment(horizon: int, outside: dict[str, np.ndarray]) -> tuple[pl.DataFrame, pl.DataFrame]:
    """The table of errors, and the monthly totals behind it."""
    totals = model_totals(horizon)
    t, year = totals["t"].to_numpy(), totals["year"].to_numpy()

    def column(name: str, future: bool) -> np.ndarray:
        shift = 0 if future else horizon + DELAY[name]
        values = np.log(np.clip(outside[name][t - FIRST - shift], 0.02, None))
        return np.nan_to_num(values - np.nanmedian(values[year < TEST_YEARS.start]))

    for name in outside:
        totals = totals.with_columns(
            pl.Series(name, corrected(totals, [column(name, False)], horizon)),
            pl.Series(f"{name}, future", corrected(totals, [column(name, True)], horizon)),
        )
    totals = totals.with_columns(
        pl.Series("All six", corrected(totals, [column(n, False) for n in outside], horizon)),
        pl.Series("All six, future", corrected(totals, [column(n, True) for n in outside], horizon)),
    ).filter(pl.col("year") >= TEST_YEARS.start)

    names = [*outside, "All six"]
    errors = yearly_error(totals, "model", *names, *(f"{n}, future" for n in names)).mean()
    rows = [{"variable": "None (the model)", "error": errors["model"][0], "error_knowing_future": None}]
    rows += [{"variable": n, "error": errors[n][0], "error_knowing_future": errors[f"{n}, future"][0]} for n in names]
    horizons = pl.lit(horizon).alias("horizon")
    return (
        pl.DataFrame(rows).select(horizons, "variable", pl.col("error", "error_knowing_future").round(2)),
        totals.select(horizons, "year", "t", pl.col("y", "model", *names).round(2)),
    )


if __name__ == "__main__":
    outside = variables()
    # Fresh processes: Polars threads do not survive a fork.
    with ProcessPoolExecutor(2, mp_context=multiprocessing.get_context("spawn")) as pool:
        tables, totals = zip(*pool.map(experiment, (1, 3), (outside, outside)))
    RESULTS.mkdir(exist_ok=True)
    pl.concat(tables).write_csv(RESULTS / "outside_variables.csv")
    pl.concat(totals).write_csv(RESULTS / "outside_variables_totals.csv")
    with pl.Config(tbl_rows=-1):
        print(pl.concat(tables))
