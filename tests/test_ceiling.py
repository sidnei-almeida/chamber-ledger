from pipeline.ceiling import monthly_ceilings


def test_every_state_has_the_ceiling_in_force_each_month():
    table = monthly_ceilings(2009 * 12, 2026 * 12 + 11)
    assert table["ceiling"].null_count() == 0
    assert table.height == 27 * 18 * 12

    value = {(s, t): c for s, t, c in table.select("state", "t", "ceiling").rows()}
    assert value["RR", 2023 * 12] == 45612.53  # January 2023, before the new table
    assert value["RR", 2023 * 12 + 1] == 51406.33
    assert value["DF", 2025 * 12 + 11] == 36582.46
