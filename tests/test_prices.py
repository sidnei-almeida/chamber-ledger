import json

import pytest

from pipeline import prices
from pipeline.prices import FIRST, factors


def series(*values):
    return [{"data": f"01/{i + 1:02}/2009", "valor": str(v)} for i, v in enumerate(values)]


def test_monthly_changes_are_chained_up_to_the_last_month():
    result = factors(series(5, 10, 20), level=False)
    # January's own change is already in January's prices.
    assert result == pytest.approx({FIRST: 1.32, FIRST + 1: 1.2, FIRST + 2: 1})


def test_a_level_is_divided_and_not_chained():
    assert factors(series(50, 80, 100), level=True) == pytest.approx({FIRST: 2, FIRST + 1: 1.25, FIRST + 2: 1})


def test_a_missing_month_stops_the_run():
    with pytest.raises(ValueError):
        factors([series(1, 1, 1)[0], series(1, 1, 1)[2]], level=False)


@pytest.fixture
def source(tmp_path, monkeypatch):
    """Stands in for the Central Bank: `answer` is what it sends, or the error it gives."""
    monkeypatch.setattr(prices, "RAW", tmp_path)

    def answer(content):
        def refresh(path, url):
            if isinstance(content, Exception):
                raise content
            path.write_text(content)
            return path
        monkeypatch.setattr(prices, "refresh", refresh)
    return answer


@pytest.mark.parametrize("broken", [OSError("offline"), "<html>error</html>", "[]", '{"erro": 1}', json.dumps(series(5))])
def test_a_failed_index_keeps_its_last_good_copy(source, tmp_path, broken):
    source(json.dumps(series(5, 10)))
    good = prices.read("ipca")
    source(broken)
    assert prices.read("ipca") == good
    assert json.loads((tmp_path / "ipca.json").read_text()) == series(5, 10)
    source(json.dumps(series(5, 10, 20)))
    assert len(prices.read("ipca")) == 3


@pytest.mark.parametrize("broken", [OSError("offline"), "[]"])
def test_without_a_copy_the_run_stops(source, broken):
    source(broken)
    with pytest.raises((OSError, ValueError)):
        prices.read("ipca")
