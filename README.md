<div align="center">

<img src="docs/banner.webp" alt="The upturned dome of Brazil's Chamber of Deputies, drawn as the hanging bars of a chart, with one bar lit in amber" width="100%">

<br><br>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="brand/logo.svg">
  <img src="brand/logo-on-light.svg" alt="Chamber Ledger" width="280">
</picture>

**5.3 million public expenses of Brazil's federal deputies, cleaned, explained and forecast.**

[![Dashboard](https://img.shields.io/badge/dashboard-live-cf8a26?style=flat-square&labelColor=0c0e10)](https://chamber-ledger.vercel.app)
[![Tests](https://img.shields.io/github/actions/workflow/status/sidnei-almeida/chamber-ledger/tests.yml?style=flat-square&label=tests&labelColor=0c0e10&color=cf8a26)](https://github.com/sidnei-almeida/chamber-ledger/actions/workflows/tests.yml)
[![Python](https://img.shields.io/badge/python-3.12+-cf8a26?style=flat-square&labelColor=0c0e10)](pyproject.toml)
[![Next.js](https://img.shields.io/badge/next.js-16-cf8a26?style=flat-square&labelColor=0c0e10)](web)
[![License](https://img.shields.io/badge/license-MIT-cf8a26?style=flat-square&labelColor=0c0e10)](LICENSE)

[**Open the dashboard**](https://chamber-ledger.vercel.app) · [Findings](#findings) · [Forecast](#forecast) · [Notebooks](#notebooks) · [How it works](#how-it-works) · [Run it](#run-it)

</div>

---

Every month, Brazil's 513 federal deputies are refunded for flights, fuel, offices and publicity. The Chamber of Deputies publishes each expense, but as raw files with inverted signs and no unique key. Chamber Ledger turns them into answers: where the money goes, what makes it rise and fall, and what to expect in the next three months.

| R$ 3.7 billion | 17 years | 7.0% | 99.4% |
|:---:|:---:|:---:|:---:|
| spent since 2009 | of monthly history | error when forecasting the next month, against 13.0% for repeating the last one | of the yearly ceiling used by the typical deputy in 2025 |

<a href="https://chamber-ledger.vercel.app"><img src="docs/overview.png" alt="The dashboard: total spending since 2009, the share of each category, and the forecast for the next months" width="100%"></a>

## Findings

- **Elections empty the publicity budget.** Candidates cannot spend the allowance on publicity in the 120 days before the vote. It falls by more than 95% in every general election since 2010, and total spending falls by a third to a half.
- **December is a deadline.** Unspent money is lost on 31 December. Deputies who reach it with one to three months of ceiling left spend about twice as much that month as those with almost nothing left.
- **The pandemic cut spending by about 22%.** From March to December 2020, deputies spent some R$ 40 million less than a model that knew nothing after February expected. In ordinary years the same method misses by up to about 10%.

<img src="docs/publicity.webp" alt="In general election years, publicity falls to almost zero from July to September, while everything else falls much less" width="100%">

## Forecast

One gradient boosting model per horizon predicts each deputy's month. The Chamber's total is the sum, plus an estimate for deputies who are not in office yet. Each year from 2019 to 2026 is predicted by models trained **only on earlier years**.

| Error of the monthly total (WAPE) | Next month | Two months ahead | Three months ahead |
|:--|:--:|:--:|:--:|
| Repeat the last known month | 13.0% | 18.5% | 21.7% |
| Transformer | 9.1% | 9.5% | 10.2% |
| GRU | 8.2% | 8.8% | 9.5% |
| Gradient boosting | 8.0% | 9.3% | 9.6% |
| **Gradient boosting + spending ceiling** | **7.0%** | **8.2%** | **8.7%** |

<img src="docs/forecast.webp" alt="Actual and predicted monthly totals from 2019 to 2026. The two lines are close, except in 2020" width="100%">

**What was tried, and what stayed**

| Experiment | Result | Decision |
|:--|:--|:--|
| The state's ceiling and the money each deputy has left | Next-month error from 8.0% to 7.0%, and in December from 16% to 9% | Kept |
| An estimate for deputies with no history yet | In the first months of a new term, the error falls from 31–40% to 7–8% | Kept |
| Transformer and GRU, trained on five years of history | The GRU ties with trees that have the same information; the Transformer is no better | Dropped: a GPU and 25 minutes of training for no clear gain |
| Votes, events, flights, economy, unemployment and the dollar | At best 0.4 points, and no gain clearly above chance | Dropped |

<details>
<summary><b>Limits of the forecast</b></summary>
<br>

- In 2020, the first year of the pandemic, the model loses to repeating the last month. A new kind of crisis would surprise it again.
- It is good for the total, not for one person: by deputy, the next-month error is 28%.
- The ceiling's gain falls just short of 95% confidence. It stays because it appears where the rule says it should, in December.
- Only two new terms, 2019 and 2023, fall in the test years, so the estimate for new deputies is barely tested.
- The 80% range shown on the dashboard held about 75% of the months in a fair test.
- The test assumes that the last known month is complete. Late invoices will make real errors larger.
- Amounts are nominal, not adjusted for inflation.

</details>

## Today's money

There is no single inflation, so the reader chooses the measure. All six are public series from the Central Bank ([`pipeline/prices.py`](pipeline/prices.py)). IPCA is the default.

| Measure | By | What it follows |
|:--|:--|:--|
| IPCA | IBGE | Cost of living, families earning 1 to 40 minimum wages. The official index |
| INPC | IBGE | Cost of living, families earning 1 to 5 minimum wages |
| IPC-Fipe | Fipe | Cost of living in the city of São Paulo |
| IPC-Br | FGV | Cost of living in large state capitals |
| IGP-M | FGV | Mostly wholesale prices |
| M2 | Central Bank | Not prices, but the amount of money that exists. It also rises when the economy grows |

The spending ceiling always follows IPCA, because the Chamber's own rule does.

## Notebooks

All of them are saved with their results, so they can be read here on GitHub.

| | Notebook | Question |
|:-:|:--|:--|
| 1 | [Cleaning the data](notebooks/01_cleaning_the_data.ipynb) | What is wrong with the official files, and how is it fixed? |
| 2 | [What moves the spending](notebooks/02_what_moves_spending.ipynb) | Why does it collapse before elections and jump in December? |
| 3 | [Forecasting](notebooks/03_forecasting.ipynb) | How good is the model, year by year, and what does it look at? |
| 4 | [Neural networks](notebooks/04_neural_networks.ipynb) | Would a Transformer or a GRU do better? |
| 5 | [Outside variables](notebooks/05_outside_variables.ipynb) | Do the economy or the voting calendar help? |
| 6 | [The pandemic](notebooks/06_the_pandemic.ipynb) | How much did it really change? |

## How it works

```mermaid
flowchart LR
    A[Chamber of Deputies<br>yearly CSV files] -->|every morning| B[clean.py<br>fix signs, remove personal ids,<br>validate]
    B --> C[(Parquet<br>5.3M rows)]
    C --> D[forecast.py<br>3 models, tested<br>year by year]
    C --> G[export.py]
    D --> G
    C --> E[load.py<br>only what changed]
    G --> E
    E --> F[(Postgres<br>on Neon)]
    F --> H[Next.js dashboard]
    F --> I[Question agent]
    I --> H
```

### Fresh every morning

The Chamber updates its files daily, old years included. A [scheduled job](.github/workflows/update-data.yml) downloads them, cleans and validates them, trains the forecast again and loads the database in a single transaction. The dashboard reads from the database and renews itself every hour, with no new deploy. If a step fails, the last good data stays online.

### Data that stops when it is wrong

- **Signs are inverted in the source,** except in most air travel. In the clean data, spending is positive and refunds are negative.
- **There is no unique key.** Thousands of rows have `0` as their id, so no row is dropped as a "duplicate".
- **A load stops** if the row count changes, a category total turns negative, or more than 5% of the expenses would disappear from the database.
- **Personal ids are removed.** The source publishes the CPF of sole traders inside their business names.

### Questions in plain language

On the dashboard, a reader asks in Portuguese or English and gets the numbers, a chart and the query behind them.

- **The language model never writes SQL.** It fills in a form, and the code turns it into a parameterised, read-only query with a time limit.
- **Every amount is checked.** An answer with an amount in reais that is not in the query's results is refused, and the next model tries.
- **It works without the AI.** Twelve suggested questions have fixed sentences around numbers from the database.

The agent is the part still in progress: in its last partial evaluation, before the latest fixes, 11 of 15 questions passed.

### Fair comparisons between governments

The "Presidents" view compares two terms in today's money, using only the months that both have and one name for each kind of expense. It is **not the president's spending**: the money is spent by deputies of every party, and the term only marks the period.

### What each government spends

The same view has a second side, with the president's own government: travel, ministers and the Presidency's cards, from the [Transparency Portal](https://portaldatransparencia.gov.br) ([`pipeline/executive.py`](pipeline/executive.py)). A [weekly job](.github/workflows/update-executive.yml) asks for its newest files. It runs apart from the daily one, so a failure there never stops the Chamber's data.

- **Only what can be compared.** The armed forces and the foreign ministry joined the travel system between 2015 and 2021. With them, the total would grow without anyone travelling more, so it leaves them out. Trips of over 90 days are left out too, because they take long to appear. The dashboard says how much all of it adds up to.
- **Today's names.** The portal files old trips under the ministries of today. The ministers of 2019 to 2022 have the names that their ministries had.
- **Months are not all alike.** January costs less than half of an average month. The averages are plain ones, so they favour a president who governed for more Januaries, and the dashboard says so.
- **Travel starts in 2014.** Earlier files exist, but are nearly empty. Ministers have a role code of their own only since August 2019. Before it, they are those who had it later that year, and five who had left or changed place, by their dates in office. So are four whose first or last trips have no code ([`pipeline/ministers.py`](pipeline/ministers.py)).
- **Cards follow the purchase, not the bill.** January 2023's file holds December 2022's spending, of another president.
- **Not included:** Air Force flights, which have no published price, and trips that the portal marks as not taken, even when part of them was paid (about 2%).
- **Stops rather than publish a broken file.** The portal's files must be recent, keep their columns and agencies, and never show clearly less past spending than the last time (5% in a year, or 25% in a month).
- **Asks little of the portal.** It wants proof of a human after a few files in a row, so settled years are kept added up in [`pipeline/history`](pipeline/history) and each run asks only for the newest: eight today, and one more each month. Twice a year, `python -m pipeline.executive --history` adds what has settled since. The job warns when it is time.
- **Needs a sign of life.** GitHub turns off the schedules of a public repository after 60 days without a commit, and sends an email about it. One click under Actions turns them on again.

A trip is published only after its accounts are settled, so the last months are a forecast: the recent pace, with the season taken out and put back. Months from 2018 to 2026, predicted from earlier ones only. The pandemic is left out, and so is 2022, when repeating the year before would repeat it:

| Error of the monthly total (WAPE) | 1 month | 2 months | 3 months | 4 months |
|:--|:--:|:--:|:--:|:--:|
| Repeat the same month of the year before | 19.1% | 19.1% | 19.1% | 19.1% |
| **Recent pace and season** | **11.4%** | **13.0%** | **14.1%** | **14.9%** |

Gradient boosting by ministry and ridge regression were tried on a first version of the series, and each did worse than this simpler method. The average of all three gained one to two points, too little to keep two more models.

## Run it

Requires [uv](https://docs.astral.sh/uv/) and Node.js 22 or later.

```bash
uv run python -m pipeline.clean      # download and clean every year (about 170 MB)
uv run python -m pipeline.forecast   # reproduce the forecast
uv run python -m pipeline.export     # write the dashboard's data files
uv run python -m pipeline.executive  # the federal government
uv run pytest

cd web && npm install && npm run dev # http://localhost:3000
```

Without a database, the dashboard shows the files that `pipeline.export` and `pipeline.executive` wrote on your computer.

<details>
<summary><b>Notebooks, experiments, database and agent</b></summary>
<br>

```bash
# Notebooks
uv run --group notebooks jupyter nbconvert --to notebook --execute --inplace notebooks/*.ipynb

# Outside variables: the first run downloads about 500 MB
uv run python -m research.outside_variables

# Neural networks: needs PyTorch for your GPU, polars and scikit-learn
python -m research.sequence_models transformer
python -m research.sequence_models gru

# Database: copy .env.example to .env and set NEON_URL
uv run --env-file .env python -m pipeline.load
uv run --env-file .env python -m pipeline.load executive
```

The agent reads `NEON_URL` and `GROQ_API_KEY` from `web/.env.local`. Without `GROQ_API_KEY`, or with `AI_OFF=1`, the suggested questions still work. In `web`, `npm test` checks the queries against the database, and `npm run eval` tests the agent's answers.

</details>

<details>
<summary><b>Repository map</b></summary>
<br>

| Folder | What is in it |
|:--|:--|
| [`pipeline/`](pipeline) | Cleaning, ceilings, forecast, pandemic estimate, federal government, database load and export |
| [`notebooks/`](notebooks) | The analysis, step by step |
| [`research/`](research) | Experiments that did not make it into the model, with their results |
| [`web/`](web) | The dashboard and the question agent |
| [`tests/`](tests) | Tests of the pipeline |
| [`brand/`](brand) | Logo and visual identity |

</details>

## Source and license

The data comes from the [open data of the Chamber of Deputies](https://www.camara.leg.br/cota-parlamentar/) and from the federal government's [Transparency Portal](https://portaldatransparencia.gov.br/download-de-dados). This is an independent project, not affiliated with either. High spending is not evidence of wrongdoing.

The code is available under the [MIT License](LICENSE).

<div align="center">
<br>

Made by [Sidnei Almeida](https://sidnei-almeida.github.io)

</div>
