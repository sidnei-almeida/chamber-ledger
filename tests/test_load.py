from pipeline import load
from tests.test_clean import frame


def test_personal_ids_and_the_weekly_file_stay_out_of_the_daily_load(tmp_path, monkeypatch):
    from pipeline.clean import clean

    clean(frame(
        {"txtCNPJCPF": "00.000/0001-00"}, {"txtCNPJCPF": "12.345.678/0001-95"}, {"txtCNPJCPF": "12.345.678/0001-95"}, {"txtCNPJCPF": "123.456.789-09"},
        {"numAno": "2022", "txtCNPJCPF": "12.345.678/0001-95"},
    )).write_parquet(tmp_path / "all.parquet")
    for name in ("overview.json", load.WEEKLY):
        (tmp_path / name).write_text("{}")
    monkeypatch.setattr(load, "CLEAN", tmp_path)
    monkeypatch.setattr(load, "OUT", tmp_path)
    tables = load.tables()
    assert sorted(tables["expenses"]["supplier_cnpj"].to_list(), key=str) == ["12345678000195", "12345678000195", None, None]
    # Two equal expenses are two expenses.
    assert tables["expenses"]["key"].n_unique() == 4
    assert tables["site_files"]["path"].to_list() == ["overview.json"]
