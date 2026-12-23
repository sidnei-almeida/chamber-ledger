"""Do neural networks forecast better than the trees?

A Transformer and a GRU read five years of each deputy's spending, by category, and predict
the next three months together. The test is the one in `pipeline.forecast`: each year is
predicted by networks trained only on earlier years. The number of epochs was fixed
beforehand, so no test year was used to tune anything.

Needs PyTorch, and a GPU to finish in minutes (about 12 per model on an Intel Arc B580).

Usage: python -m research.sequence_models transformer|gru
"""

import sys
import time
from pathlib import Path

import numpy as np
import polars as pl
import torch
from torch import nn

from pipeline.clean import CLEAN
from pipeline.forecast import HORIZONS, LAST_COMPLETE, MIN_SCALE, TEST_YEARS

RESULTS = Path(__file__).with_name("results")
CONTEXT = 60  # months of history
STEPS = len(HORIZONS)
EPOCHS = 15
SEEDS = 2  # networks averaged for each test year
BATCH = 2048
# Everything that matches none of these is the last group.
GROUPS = ["AÉREA", "DIVULGA", "VEÍCULOS", "ESCRITÓRIO DE APOIO", "COMBUST"]
N_GROUPS = len(GROUPS) + 1
DEVICE = "xpu" if torch.xpu.is_available() else "cuda" if torch.cuda.is_available() else "cpu"


def calendar(t: np.ndarray) -> np.ndarray:
    """Month, month in a general election year, and position in the four-year term."""
    month = np.eye(12)[t % 12]
    election = (t // 12 % 4 == 2).astype(float)[:, None]
    term = ((t - (2011 * 12 + 1)) % 48 / 48)[:, None]
    return np.concatenate([month, month * election, term], 1).astype(np.float32)


N_CALENDAR = 25
N_INPUTS = N_GROUPS + 3 + N_CALENDAR
N_FUTURE = N_CALENDAR + 1


class Samples:
    """One sample per deputy and month in which the deputy was active."""

    def __init__(self) -> None:
        group = pl.lit(N_GROUPS - 1)
        for i, text in reversed(list(enumerate(GROUPS))):
            group = pl.when(pl.col("category").str.contains(text)).then(i).otherwise(group)
        rows = (
            pl.scan_parquet(CLEAN / "*.parquet")
            .filter("is_person")
            .with_columns(t=pl.col("year").cast(pl.Int32) * 12 + pl.col("month") - 1, group=group)
            .filter(pl.col("t") <= LAST_COMPLETE)
            .group_by("deputy_id", "t", "group").agg(pl.sum("amount"))
            .sort("deputy_id", "t", "group").collect()
        )
        ids = rows["deputy_id"].unique().sort()
        self.ids, self.start = ids.to_numpy(), rows["t"].min()
        months = LAST_COMPLETE - self.start + 1
        spend = np.zeros((len(ids), months, N_GROUPS), np.float32)
        spend[ids.search_sorted(rows["deputy_id"]), rows["t"] - self.start, rows["group"]] = rows["amount"]
        self.total = spend.sum(2)

        # The origin is the last month that the forecast may know.
        active = [np.where(self.total[:, o - 2:o + 1].mean(1) > 0)[0] for o in range(2, months)]
        self.deputy = np.concatenate(active)
        self.origin = np.concatenate([np.full(len(a), o) for o, a in enumerate(active, start=2)])

        # Amounts are relative to the deputy's own recent level, as in the tree model.
        padded = np.concatenate([np.full((len(ids), 12), np.nan, np.float32), self.total], 1)
        last12 = np.stack([padded[self.deputy, self.origin + 12 - k] for k in range(12)], 1)
        level = np.maximum(last12[:, :3].mean(1), MIN_SCALE)
        self.scale = np.maximum(np.nanmean(last12, 1), level).astype(np.float32)

        self.target = np.full((len(self.deputy), STEPS), np.nan, np.float32)
        for step in range(STEPS):
            known = self.origin + step + 1 < months
            self.target[known, step] = self.total[self.deputy[known], self.origin[known] + step + 1]
        self.month = self.origin[:, None] + self.start + np.arange(1, STEPS + 1)

        peers = np.zeros(CONTEXT + months, np.float32)
        for o, a in enumerate(active, start=2):
            peers[CONTEXT + o] = self.total[a, o].mean()

        def tensor(a: np.ndarray) -> torch.Tensor:
            return torch.tensor(a, device=DEVICE)

        self._spend = tensor(np.concatenate([np.zeros((len(ids), CONTEXT, N_GROUPS), np.float32), spend], 1))
        self._peers = tensor(peers)
        self._known = tensor(np.concatenate([np.zeros(CONTEXT), np.ones(months)]).astype(np.float32))
        self._past = tensor(calendar(np.arange(self.start - CONTEXT, self.start + months)))
        self._future = tensor(calendar(np.arange(self.start, self.start + months + STEPS)))
        self._deputy, self._origin, self._scale = tensor(self.deputy), tensor(self.origin), tensor(self.scale)
        self._ratio = (tensor(np.nan_to_num(self.target)) / self._scale[:, None]).clamp(-1, 5)
        self._window = torch.arange(1, CONTEXT + 1, device=DEVICE)

    def inputs(self, i: torch.Tensor) -> tuple[torch.Tensor, torch.Tensor]:
        """The history up to the origin month, and the calendar of the months to predict."""
        position = self._origin[i][:, None] + self._window  # the last position is the origin
        spend = (self._spend[self._deputy[i][:, None], position] / self._scale[i][:, None, None]).clamp(-1, 6)
        peers = self._peers[position]
        peers = (peers / peers[:, -1:].clamp(min=1)).clamp(0, 4)
        past = torch.cat(
            [spend, spend.sum(2, keepdim=True), peers[..., None], self._known[position][..., None], self._past[position]], 2
        )
        future = torch.stack([self._future[self._origin[i] + step] for step in range(1, STEPS + 1)], 1)
        size = (torch.log(self._scale[i]) / 10)[:, None, None].expand(-1, STEPS, 1)
        return past, torch.cat([future, size], 2)


class Network(nn.Module):
    """Predicts the change against the deputy's mean of the last 12 months."""

    def __init__(self, kind: str, width: int = 96) -> None:
        super().__init__()
        self.kind = kind
        self.embed = nn.Linear(N_INPUTS, width)
        if kind == "gru":
            self.encoder = nn.GRU(width, width, 2, batch_first=True, dropout=0.2)
        else:
            self.position = nn.Parameter(torch.randn(CONTEXT, width) * 0.02)
            layer = nn.TransformerEncoderLayer(
                width, 4, 2 * width, 0.2, "gelu", batch_first=True, norm_first=True
            )
            self.encoder = nn.TransformerEncoder(layer, 3, enable_nested_tensor=False)
            # Each month to predict looks for the past months that matter to it.
            self.query = nn.Linear(N_FUTURE, width)
            self.attention = nn.MultiheadAttention(width, 4, batch_first=True)
        self.head = nn.Sequential(nn.Linear(width + N_FUTURE, width), nn.GELU(), nn.Dropout(0.2), nn.Linear(width, 1))

    def forward(self, past: torch.Tensor, future: torch.Tensor) -> torch.Tensor:
        recent = past[:, -12:, N_GROUPS].mean(1, keepdim=True)
        hidden = self.embed(past)
        if self.kind == "gru":
            context = self.encoder(hidden)[0][:, -1:].expand(-1, STEPS, -1)
        else:
            hidden = self.encoder(hidden + self.position)
            context = self.attention(self.query(future), hidden, hidden, need_weights=False)[0]
        return recent + self.head(torch.cat([context, future], 2))[..., 0]


def train(kind: str, data: Samples, mask: np.ndarray, seed: int) -> Network:
    """Fits on the (sample, step) pairs in `mask`. Errors weigh in reais, as in the tree model."""
    torch.manual_seed(seed)
    model = Network(kind).to(DEVICE)
    rows = torch.tensor(np.where(mask.any(1))[0], device=DEVICE)
    use = torch.tensor(mask.astype(np.float32), device=DEVICE)
    optimizer = torch.optim.AdamW(model.parameters(), weight_decay=1e-2)
    schedule = torch.optim.lr_scheduler.OneCycleLR(optimizer, 3e-3, EPOCHS * (len(rows) // BATCH + 1))
    model.train()
    for _ in range(EPOCHS):
        for i in rows[torch.randperm(len(rows), device=DEVICE)].split(BATCH):
            weight = use[i] * data._scale[i][:, None]
            with torch.autocast(DEVICE, torch.bfloat16):
                predicted = model(*data.inputs(i))
            loss = (weight * (predicted.float() - data._ratio[i]) ** 2).sum() / weight.sum()
            optimizer.zero_grad()
            loss.backward()
            nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            optimizer.step()
            schedule.step()
    return model


@torch.no_grad()
def predict(model: Network, data: Samples, rows: np.ndarray) -> np.ndarray:
    model.eval()
    parts = torch.tensor(rows, device=DEVICE).split(4096)
    return torch.cat([model(*data.inputs(i)) * data._scale[i][:, None] for i in parts]).cpu().numpy()


def check_no_leak(data: Samples) -> None:
    """Overwrites everything after an origin month: the inputs must not change."""
    for origin in (60, 120, 200):
        rows = torch.tensor(np.where(data.origin == origin)[0], device=DEVICE)
        before = data.inputs(rows)
        saved = data._spend.clone(), data._peers.clone()
        data._spend[:, origin + CONTEXT + 1:] = 1e9
        data._peers[origin + CONTEXT + 1:] = 1e9
        after = data.inputs(rows)
        data._spend, data._peers = saved
        if not all(torch.equal(a, b) for a, b in zip(before, after)):
            raise AssertionError(f"the inputs of month {origin} use later months")


def backtest(kind: str) -> pl.DataFrame:
    data = Samples()
    check_no_leak(data)
    has_target, year = ~np.isnan(data.target), data.month // 12
    parts, start = [], time.time()
    for test_year in TEST_YEARS:
        test = has_target & (year == test_year)
        rows = np.where(test.any(1))[0]
        models = [train(kind, data, has_target & (year < test_year), seed) for seed in range(SEEDS)]
        predicted = np.mean([predict(model, data, rows) for model in models], 0)
        for step, horizon in enumerate(HORIZONS):
            use = test[rows, step]
            i = rows[use]
            parts.append(pl.DataFrame({
                "horizon": horizon, "deputy_id": data.ids[data.deputy[i]], "t": data.month[i, step],
                "year": test_year, "y": data.target[i, step], kind: predicted[use, step],
            }))
        print(f"{test_year}: {time.time() - start:.0f}s", flush=True)
    return pl.concat(parts)


if __name__ == "__main__":
    kind = sys.argv[1]
    RESULTS.mkdir(exist_ok=True)
    result = backtest(kind)
    # Monthly totals for the Chamber, and the error by deputy, are all that the notebook needs.
    result.group_by("horizon", "year", "t").agg(pl.sum("y", kind).round(2)).sort("horizon", "t").write_csv(
        RESULTS / f"{kind}.csv"
    )
    result.group_by("horizon", "year").agg(
        wape=(100 * (pl.col("y") - pl.col(kind)).abs().sum() / pl.col("y").abs().sum()).round(2)
    ).sort("horizon", "year").write_csv(RESULTS / f"{kind}_by_deputy.csv")
