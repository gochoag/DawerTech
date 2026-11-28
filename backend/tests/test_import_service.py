"""Pruebas unitarias en memoria del servicio de importación CSV/Excel (sin base de datos)."""
import pytest

from dawertech.modules.inventory.application.import_service import (
    CSV_COLUMNS,
    build_csv_template_bytes,
    build_excel_template_bytes,
    parse_import_file,
    price_cents,
    whole_number,
)
from dawertech.shared.domain.exceptions import ApiProblem


def test_price_cents_and_whole_number_validation():
    assert price_cents("25.50") == 2550
    assert price_cents("0") == 0
    assert whole_number(5) == 5
    assert whole_number("12") == 12

    for bad_price in ("-1", "10.123", "abc", "NaN"):
        with pytest.raises(ValueError):
            price_cents(bad_price)

    for bad_qty in (-1, "3.5", True, "abc"):
        with pytest.raises(ValueError):
            whole_number(bad_qty)


def test_csv_template_round_trips_through_parser():
    raw = build_csv_template_bytes().getvalue()
    rows = parse_import_file(raw, filename="plantilla_repuestos.csv", mimetype="text/csv")
    assert len(rows) == 1
    assert list(rows[0].keys()) == CSV_COLUMNS
    assert rows[0]["name"] == "Display OLED"
    assert rows[0]["purchase_usd"] == "25.50"


def test_excel_template_round_trips_through_parser():
    raw = build_excel_template_bytes().getvalue()
    rows = parse_import_file(
        raw,
        filename="plantilla_repuestos_dawertech.xlsx",
        mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    )
    assert len(rows) == 3
    assert rows[0]["name"] == "Pantalla OLED Incell"
    assert rows[2]["category"] == "Pines de carga"


def test_parser_rejects_bad_encoding_and_columns():
    with pytest.raises(ApiProblem) as exc_enc:
        parse_import_file(b"\xff\xfe", filename="datos.csv", mimetype="text/csv")
    assert exc_enc.value.code == "invalid_encoding"

    with pytest.raises(ApiProblem) as exc_cols:
        parse_import_file(b"otra,columna\n1,2\n", filename="datos.csv", mimetype="text/csv")
    assert exc_cols.value.code == "invalid_columns"
