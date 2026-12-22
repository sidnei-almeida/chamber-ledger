# Chamber Ledger

Where Brazil's federal deputies spend their public expense allowance, which expenses
look unusual, and what to expect next.

> **Status:** early. The data pipeline and the forecasting backtest work. The dashboard,
> the alerts and the question-answering agent are not built yet.

## Data

The [Chamber of Deputies](https://www.camara.leg.br/cota-parlamentar/) publishes every
expense since 2009: 5.3 million rows. The pipeline turns the yearly CSV files into clean
Parquet, and handles these problems in the source:

- **Signs are inverted.** Ordinary expenses are stored as negative numbers, and most air
  travel as positive ones. In the clean data, spending is positive and refunds are negative.
- **There is no unique key.** Thousands of rows have `0` as their document id.
- **Invoices arrive late,** so the most recent months are incomplete.

A load stops if row counts change or a category total turns negative.

## Forecasting

One month ahead, for 2019 to 2026. Each year is predicted by a model trained only on
earlier years. The error is WAPE, averaged over the eight years; lower is better.

| | Repeat last month | 3-month mean | Model |
|---|---|---|---|
| Chamber total | 12.5% | 15.5% | **9.3%** |
| Each deputy | 37.1% | 39.7% | **31.2%** |

Spending falls sharply before each general election and rebounds in October, which is
where the model gains most (2022 total: 7.5% against 17.8%).

Limitations:

- For the 2023 total, the first year of a new term, repeating last month was better
  (12.2% against 16.5%).
- The backtest assumes that the previous month is complete. Late invoices will make real
  forecasts worse.
- Values are nominal, not adjusted for inflation.
- The error per deputy is too high for a point forecast. It is meant for expected ranges.

## Run it

Requires [uv](https://docs.astral.sh/uv/).

```bash
uv run python -m pipeline.clean      # download and clean all years (about 170 MB)
uv run python -m pipeline.backtest   # reproduce the table above
uv run pytest
```

## Reading the results

An unusual expense is not evidence of wrongdoing. This project describes how spending
compares with similar cases, and links to the original invoice where one is published.
