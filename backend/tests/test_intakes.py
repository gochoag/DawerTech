from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import pytest

from dawertech import create_app
from dawertech.modules.intakes.application.intake_service import (
    compute_intake_totals,
    deliver_intake,
    format_device_label,
    purge_expired_sensitive_data,
    reject_intake_repair,
)
from dawertech.shared.domain.exceptions import ApiProblem
from dawertech.shared.infrastructure.crypto import ENC_PREFIX, decrypt_sensitive, encrypt_sensitive


def test_compute_totals_repair_mode_never_adds_review_fee():
    totals = compute_intake_totals(
        billing_mode="repair",
        labor_cents=1500,
        review_fee_cents=500,
        advance_cents=1000,
        parts_total_cents=2500,
    )
    assert totals == {
        "parts_total_cents": 2500,
        "total_cents": 4000,
        "balance_due_cents": 3000,
        "refund_due_cents": 0,
    }


def test_compute_totals_review_only_charges_review_and_calculates_refund_when_advance_exceeds():
    totals = compute_intake_totals(
        billing_mode="review_only",
        labor_cents=2000,
        review_fee_cents=500,
        advance_cents=1000,
        parts_total_cents=3500,
    )
    assert totals == {
        "parts_total_cents": 3500,
        "total_cents": 500,
        "balance_due_cents": 0,
        "refund_due_cents": 500,
    }


def test_reject_intake_releases_active_parts_and_switches_to_review_only(monkeypatch):
    returned_calls = []

    def fake_register_movement(session, **kwargs):
        returned_calls.append(kwargs)
        return SimpleNamespace(id=77 + len(returned_calls)), 5

    monkeypatch.setattr(
        "dawertech.modules.intakes.application.intake_service.register_movement",
        fake_register_movement,
    )

    active_item = SimpleNamespace(
        id=1,
        part_id=10,
        quantity=2,
        unit_price_cents=1200,
        released_at=None,
        return_movement_id=None,
        part=SimpleNamespace(purchase_cents=800),
    )
    already_released = SimpleNamespace(
        id=2,
        part_id=11,
        quantity=1,
        unit_price_cents=500,
        released_at=datetime.now(timezone.utc),
        return_movement_id=44,
        part=SimpleNamespace(purchase_cents=300),
    )
    intake = SimpleNamespace(
        code="ING-0005",
        billing_mode="repair",
        review_fee_cents=500,
        technical_notes="",
        status="in_review",
        delivered_at=None,
        updated_at=None,
        parts=[active_item, already_released],
    )
    session = SimpleNamespace(flush=lambda: None)

    released = reject_intake_repair(session, intake, user_id=1, review_fee_cents=600)

    assert released == 1
    assert intake.billing_mode == "review_only"
    assert intake.review_fee_cents == 600
    assert intake.status == "ready"
    assert intake.delivered_at is None
    assert active_item.released_at is not None
    assert active_item.return_movement_id == 78
    assert len(returned_calls) == 1
    assert returned_calls[0]["kind"] == "entry"
    assert returned_calls[0]["quantity"] == 2
    assert "ING-0005" in returned_calls[0]["reason"]


def test_deliver_intake_sets_third_party_default_note_and_delivered_timestamp():
    intake = SimpleNamespace(
        code="ING-0009",
        billing_mode="repair",
        labor_cents=1500,
        review_fee_cents=500,
        advance_cents=0,
        customer_name="",
        customer_id_number="",
        pickup_by_third_party=False,
        pickup_person_name="",
        pickup_notes="",
        status="ready",
        delivered_at=None,
        updated_at=None,
        parts=[],
    )
    session = SimpleNamespace(flush=lambda: None)

    deliver_intake(
        session,
        intake,
        user_id=1,
        pickup_by_third_party=True,
        pickup_person_name="Carlos Perez",
    )

    assert intake.status == "delivered"
    assert intake.delivered_at is not None
    assert intake.pickup_by_third_party is True
    assert intake.pickup_person_name == "Carlos Perez"
    assert "cédula" in intake.pickup_notes.lower()


def test_deliver_intake_rejects_invalid_billing_mode():
    intake = SimpleNamespace(
        code="ING-0010",
        billing_mode="repair",
        parts=[],
    )
    session = SimpleNamespace(flush=lambda: None)
    with pytest.raises(ApiProblem):
        deliver_intake(session, intake, user_id=1, billing_mode="gratis")


def test_intake_routes_are_registered(monkeypatch, tmp_path):
    def fake_install(app):
        app.extensions["dawertech_engine"] = None
        app.extensions["dawertech_session_factory"] = None

    monkeypatch.setattr("dawertech.install_database", fake_install)
    app = create_app(
        {
            "DATABASE_URL": "postgresql+psycopg://user:pass@localhost:5432/dawer-bd",
            "MEDIA_DIR": str(tmp_path),
            "SECRET_KEY": "x" * 32,
            "CORS_ORIGINS": "http://localhost:4200",
        }
    )
    rules = {rule.rule: rule.methods for rule in app.url_map.iter_rules()}
    assert "/api/v1/intakes" in rules
    assert "POST" in rules["/api/v1/intakes"]
    assert "/api/v1/intakes/<int:intake_id>/deliver" in rules
    assert "/api/v1/intakes/<int:intake_id>/reject" in rules
    assert "/api/v1/intakes/<int:intake_id>/parts" in rules
    assert "/api/v1/intakes/<int:intake_id>/photos" in rules
    assert "/api/v1/workshop/settings" in rules
    assert "/api/v1/workshop/presets" in rules


def test_format_device_label_avoids_duplicate_brand_prefix():
    assert format_device_label("Infinix", "Infinix HOT 30i") == "Infinix HOT 30i"
    assert format_device_label("infinix", "Infinix Note 30") == "Infinix Note 30"
    assert format_device_label("Samsung", "Galaxy A54 5G") == "Samsung Galaxy A54 5G"
    assert format_device_label("", "iPhone 13") == "iPhone 13"


def test_passcode_encryption_roundtrip_and_legacy_plaintext():
    secret = "a-very-long-secret-key-for-unit-testing-only-32chars"
    cipher = encrypt_sensitive("PATRON:1-5-3-8", secret_override=secret)
    assert cipher.startswith(ENC_PREFIX)
    assert "PATRON" not in cipher
    assert decrypt_sensitive(cipher, secret_override=secret) == "PATRON:1-5-3-8"
    assert decrypt_sensitive("1234", secret_override=secret) == "1234"
    assert encrypt_sensitive("", secret_override=secret) == ""


def test_purge_expired_sensitive_data_cleans_only_id_cards_and_passcodes(monkeypatch):
    id_photo = SimpleNamespace(id=1, kind="id_card", image_name="cedula.webp")
    evidence_photo = SimpleNamespace(id=2, kind="evidence", image_name="evidencia.webp")
    old_intake = SimpleNamespace(
        status="delivered",
        delivered_at=datetime.now(timezone.utc) - timedelta(days=95),
        device_passcode="enc:v1:abc",
        photos=[id_photo, evidence_photo],
    )
    deleted_rows = []
    deleted_files = []

    class FakeSession:
        def delete(self, obj):
            deleted_rows.append(obj)

        def flush(self):
            pass

    class FakeStorage:
        def get_image_path(self, _name):
            return None

        def delete_image(self, name):
            deleted_files.append(name)

    monkeypatch.setattr(
        "dawertech.modules.intakes.application.intake_service._expired_delivered_intakes",
        lambda _s, retention_days=90: [old_intake],
    )

    result = purge_expired_sensitive_data(FakeSession(), FakeStorage(), retention_days=90, dry_run=False)
    assert result["affected_intakes"] == 1
    assert result["expired_id_photos"] == 1
    assert result["expired_passcodes"] == 1
    assert deleted_rows == [id_photo]
    assert deleted_files == ["cedula.webp"]
    assert old_intake.device_passcode == ""


def test_intake_photo_rejects_query_string_token(monkeypatch, tmp_path):
    def fake_install(app):
        app.extensions["dawertech_engine"] = None
        app.extensions["dawertech_session_factory"] = None

    monkeypatch.setattr("dawertech.install_database", fake_install)
    app = create_app(
        {
            "DATABASE_URL": "postgresql+psycopg://user:pass@localhost:5432/dawer-bd",
            "MEDIA_DIR": str(tmp_path),
            "SECRET_KEY": "x" * 32,
            "CORS_ORIGINS": "http://localhost:4200",
        }
    )
    client = app.test_client()
    response = client.get("/api/v1/intakes/1/photos/1?token=fake-jwt-in-url")
    assert response.status_code == 401
