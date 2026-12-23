import io
import traceback
import zipfile
from datetime import date
from email.message import EmailMessage

import polars as pl
import pytest

from pipeline import clean as source
from pipeline.clean import clean, validate

BASE = {
    "numAno": "2025", "numMes": "1", "nuDeputadoId": "10", "ideCadastro": "99", "txNomeParlamentar": "Fulano",
    "sgPartido": "X", "sgUF": "SP", "cpf": "1", "txtDescricao": "TELEFONIA",
    "txtFornecedor": "Loja", "txtCNPJCPF": "00.000/0001-00", "datEmissao": "2025-01-06T16:24:33",
    "vlrLiquido": "-250.0", "vlrGlosa": "0", "ideDocumento": "7", "txtNumero": "1",
    "txtPassageiro": "", "txtTrecho": "", "urlDocumento": "",
}


def frame(*changes):
    return pl.DataFrame([{**BASE, **c} for c in changes])


def test_spending_is_positive_and_refunds_negative_in_every_category():
    data = clean(frame(
        {},
        {"vlrLiquido": "30.0"},
        {"txtDescricao": "PASSAGEM AÉREA - SIGEPA", "vlrLiquido": "900.0"},
        {"txtDescricao": "PASSAGEM AÉREA - SIGEPA", "vlrLiquido": "-100.0"},
        {"txtDescricao": "PASSAGEM AÉREA - REEMBOLSO", "vlrLiquido": "-80.0"},
    ))
    assert data["amount"].to_list() == [250.0, -30.0, 900.0, -100.0, 80.0]


def test_placeholders_become_null():
    row = clean(frame({"ideDocumento": "0", "sgUF": "NA", "datEmissao": "", "cpf": ""})).row(0, named=True)
    assert row["document_id"] is None and row["state"] is None and row["issued_on"] is None
    assert row["is_person"] is False


def test_load_stops_if_the_source_flips_its_signs():
    raw = frame({"vlrLiquido": "250.0"})
    with pytest.raises(ValueError, match="negative category totals"):
        validate(raw, clean(raw), 2025)


def test_a_refund_in_the_first_days_of_a_year_is_not_a_flipped_sign(monkeypatch):
    raw = frame({"txtDescricao": "PASSAGEM AÉREA - RPA", "vlrLiquido": "-100.0"})
    monkeypatch.setattr(source, "TODAY", date(2025, 1, 3))
    validate(raw, clean(raw), 2025)
    monkeypatch.setattr(source, "TODAY", date(2025, 2, 3))
    with pytest.raises(ValueError, match="negative category totals"):
        validate(raw, clean(raw), 2025)


def test_personal_ids_are_removed_from_supplier_names():
    names = ["JOAO DA SILVA 12345678901", "123.456.789-01 - MARIA", "12.345.678 ANA SOUZA", "POSTO 2000 S.A.",
             "JOSE LIMA12345678901", "ANA REIS 012345678901", "RUI 00012345678901", "LIA 12345678901/98765432100 11122233344", "BAR LTDA:12345678000199"]
    data = clean(frame(*({"txtFornecedor": n} for n in names)))
    assert data["supplier"].to_list() == ["JOAO DA SILVA", "MARIA", "12.345.678 ANA SOUZA", "POSTO 2000 S.A.",
                                          "JOSE LIMA", "ANA REIS", "RUI", "LIA", "BAR LTDA:12345678000199"]


def archive(path, *changes):
    rows = [BASE.keys(), *({**BASE, **c}.values() for c in changes)]
    with zipfile.ZipFile(path, "w") as file:
        file.writestr("Ano-2025.csv", "\n".join(";".join(f'"{v}"' for v in row) for row in rows) + "\n")
    return path


def test_a_broken_file_does_not_put_its_rows_in_the_log(tmp_path, monkeypatch):
    path = archive(tmp_path / "2025.zip", {}, {"numMes": "JOSE 123.456.789-09"})
    monkeypatch.setattr(source, "refresh", lambda *_: path)
    monkeypatch.setattr(source, "CLEAN", tmp_path / "clean")
    with pytest.raises(ValueError, match="run") as error:
        source.run(2025)
    assert "JOSE" not in "".join(traceback.format_exception(error.value))


def test_a_stray_quote_does_not_swallow_the_lines_after_it(tmp_path):
    many = [{}] * 1500
    # A line break inside a value is fine, even at its end.
    assert source.read_raw(archive(tmp_path / "a.zip", *many, {"txtTrecho": "GRU\nBSB\n"}, *many)).height == 3001
    for name in ('JO"SE', '"JOSE', 'JOSE"'):
        with pytest.raises((ValueError, pl.exceptions.PolarsError)):
            source.read_raw(archive(tmp_path / "b.zip", *many, {"txtFornecedor": name}, *many))


def test_only_zip_files_must_be_zip_files(tmp_path, monkeypatch):
    class Answer(io.BytesIO):
        headers = EmailMessage()

    monkeypatch.setattr(source.urllib.request, "urlopen", lambda *_, **__: Answer(b"[]"))
    assert source.refresh(tmp_path / "ipca.json", "https://example.org/ipca").read_bytes() == b"[]"
    with pytest.raises(ValueError, match="zip"):
        source.refresh(tmp_path / "2025.zip", "https://example.org/2025")
