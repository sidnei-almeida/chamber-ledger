import pytest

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
