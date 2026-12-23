# Chamber Ledger

Where Brazil's federal deputies spend their public expense allowance, which expenses
look unusual, and what to expect next.

**[Open the dashboard](https://chamber-ledger.vercel.app)**

![The dashboard's overview](docs/overview.png)

> **Status:** in development. The pipeline, the database, the forecasts and the dashboard
> work. The question-answering agent works, but its last fixes have not been evaluated with
> the real models yet.

## Data

The [Chamber of Deputies](https://www.camara.leg.br/cota-parlamentar/) publishes every
expense since 2009: 5.3 million rows. The pipeline turns the yearly CSV files into clean
Parquet, and handles these problems in the source:

- **Signs are inverted.** Ordinary expenses are stored as negative numbers, and most air
  travel as positive ones. In the clean data, spending is positive and refunds are negative.
- **There is no unique key.** Thousands of rows have `0` as their document id.
- **Invoices arrive late,** so the most recent months are incomplete.

A load stops if row counts change or a category total turns negative.

## Comparing years and presidents

The dashboard covers every year since 2010 (in 2009 the allowance was still starting). The
"Presidents" view sets two terms side by side, month against month, under these rules:

- **Always in today's money.** Without that, inflation alone would make every later term look
  more expensive.
- **Only the months that both terms have.** An unfinished term is compared with the same
  months of the other one.
- **One name for each kind of expense.** The Chamber renamed vehicle rental in 2013; both
  names count as the same category.
- **It is not the president's spending.** The money is spent by the 513 deputies, from every
  party. The term only marks the period, and the chart marks the pandemic.

## Forecasting

The Chamber's monthly total, for 2019 to 2026. Each year is predicted by models trained
only on earlier years. The error is WAPE, averaged over the eight years; lower is better.

| | Repeat last known month | Model |
|---|---|---|
| Next month | 13.9% | **7.0%** |
| Three months ahead | 24.5% | **8.5%** |

Two rules in the Chamber's own regulation explain most of the calendar:

- **Candidates cannot spend the allowance on publicity in the 120 days before an
  election.** Publicity falls by 95% or more, and total spending by almost half.
- **Unspent money adds up during the year and is lost on 31 December.** Spending is close
  to the ceiling: in 2025 the median deputy used 99.4% of it.

So the model knows each state's ceiling and how much of the year's money each deputy has
left. This took the next-month error from 8.0% to 7.0%, and the December error from about
16% to 9%. A bootstrap over months puts the gain just short of 95% confidence.

The model is gradient boosting. Before adding the ceiling, we also trained a Transformer and
a GRU on five years of history per deputy. On the same test, they did no better than the
trees: 8.7% and 8.1% for the next month, against 8.0%. The simpler model stayed.

Limitations:

- One month ahead, the model loses to the simple guess in 2020, the first pandemic year.
- The backtest assumes that the last known month is complete. Late invoices will make real
  forecasts worse.
- Forecasts are nominal, not adjusted for inflation.

### The pandemic

2020 stays in both the training data and the backtest. Before adding the ceiling, we tested
two alternatives on 2021 to 2026, and neither changed the next-month error by much: 6.9% as it is, 6.7% without the
pandemic months, and 6.7% with a pandemic yes/no variable. That variable cannot help in
2020 either, because it is always zero before then.

Instead, the pandemic is a result. Models that know nothing after February 2020 predict the
rest of the year, and actual spending came in 20% lower, about R$ 36 million. In four
ordinary years, actual spending was between 8% below and 11% above the same kind of
estimate, so the size of the drop is approximate.
To reproduce it, run `uv run python -m pipeline.pandemic`.

### Outside variables

Before adding the ceiling, we tested six monthly series, each used only from the date it would have been published:
votes and events in the Chamber, domestic air passengers (ANAC), and economic activity,
unemployment and the dollar (Central Bank). As a correction to the model, the best one took
the next-month error from 8.0% to 7.9%, and all six together raised it to 8.4%. None is
used. This does not mean that they have no effect on spending, only that they do not
predict it better than past spending does.

The forecast therefore assumes no new shock. In a new crisis it would miss the first
months, as it did in 2020.

## Database

Postgres on [Neon](https://neon.com), about 375 MB: monthly totals since 2009 and single
expenses since 2023. Older expenses stay in Parquet, for training. A load writes only the
rows that changed, in one transaction, and stops if more than 5% of the expenses would
disappear. The CPF of private suppliers, a personal
id, is removed, including from business names.

## Ask the data

A reader asks in Portuguese or English, and an agent (Groq, through the AI SDK) answers with
the numbers, a chart and the query behind it.

- **The model never writes SQL.** It fills in a form (measure, grouping, period, filters), and
  the code turns it into a parameterised query. Queries run in a read-only transaction with a
  time limit.
- **Every amount is checked.** An answer with an amount in reais that is not in the query's
  results is refused, and the next model tries. We added this after a model copied
  R$ 492.050 as "R$ 492,05". It does not catch a correct number that answers another question.
- **The 12 suggested questions do not need the AI.** Their answers are fixed sentences around
  numbers queried from the database. When Groq is down or out of quota, the page says so and
  offers them.
- **Limits are explained.** Suppliers exist from 2023 only, recent months are marked as
  incomplete, and high spending is never described as wrongdoing.

`npm test` checks the queries against the database. `npm run eval` asks 19 questions whose
answers `pipeline/questions.py` works out separately. In the last partial run, before the
latest fixes and on the fallback models, 11 of the first 15 passed.

## Run it

Requires [uv](https://docs.astral.sh/uv/) and Node.js 22 or later.

```bash
uv run python -m pipeline.clean      # download and clean all years (about 170 MB)
uv run python -m pipeline.forecast   # reproduce the forecast table
uv run python -m pipeline.export     # write the dashboard's data files
uv run pytest

cd web && npm install && npm run dev # http://localhost:3000
```

To load the database, copy `.env.example` to `.env`, set `NEON_URL`, and run:

```bash
uv run --env-file .env python -m pipeline.load
```

The agent reads `NEON_URL` and `GROQ_API_KEY` from `web/.env.local`. Without
`GROQ_API_KEY`, or with `AI_OFF=1`, the page says that the AI is not available and the
suggested questions still work.

The visual identity is described at `/brand`, and its files are in [`brand/`](brand/).

## Reading the results

An unusual expense is not evidence of wrongdoing. This project describes how spending
compares with similar cases, and links to the original invoice where one is published.
