"""Pruebas de /health y rutas de imagen sin crear bases de datos."""
from contextlib import contextmanager

import pytest
from flask import Flask

import dawertech
from dawertech import create_app


class _OkConnection:
    def __init__(self, queries: list[str]):
        self.queries = queries

    def execute(self, statement):
        self.queries.append(str(statement))
        return 1


class _FakeEngine:
    def __init__(self, *, fail: bool = False):
        self.fail = fail
        self.queries: list[str] = []

    @contextmanager
    def connect(self):
        if self.fail:
            raise RuntimeError("db down")
        yield _OkConnection(self.queries)


def _make_app(monkeypatch, tmp_path, *, fail_db: bool = False) -> tuple[Flask, _FakeEngine]:
    engine = _FakeEngine(fail=fail_db)

    def _fake_install(app):
        app.extensions["dawertech_engine"] = engine

    monkeypatch.setattr(dawertech, "install_database", _fake_install)
    app = create_app(
        {
            "DATABASE_URL": "postgresql://ignored",
            "MEDIA_DIR": str(tmp_path),
            "SECRET_KEY": "x" * 40,
            "CORS_ORIGINS": "",
        }
    )
    return app, engine


def test_live_returns_200_without_touching_database(monkeypatch, tmp_path):
    app, engine = _make_app(monkeypatch, tmp_path, fail_db=True)
    response = app.test_client().get("/live")
    assert response.status_code == 200
    assert response.get_json() == {"status": "ok"}
    assert engine.queries == []


def test_health_checks_database_and_returns_200(monkeypatch, tmp_path):
    app, engine = _make_app(monkeypatch, tmp_path, fail_db=False)
    response = app.test_client().get("/health")
    assert response.status_code == 200
    assert response.get_json() == {"status": "ok", "database": "ok"}
    assert engine.queries == ["SELECT 1"]


def test_health_returns_503_when_database_fails(monkeypatch, tmp_path):
    app, _engine = _make_app(monkeypatch, tmp_path, fail_db=True)
    response = app.test_client().get("/health")
    assert response.status_code == 503
    assert response.get_json() == {"status": "error", "database": "unavailable"}


def test_part_image_delete_route_is_registered(monkeypatch, tmp_path):
    app, _engine = _make_app(monkeypatch, tmp_path, fail_db=False)
    methods = set().union(
        *(
            rule.methods
            for rule in app.url_map.iter_rules()
            if rule.rule == "/api/v1/parts/<int:part_id>/image"
        )
    )
    assert {"GET", "POST", "DELETE"}.issubset(methods)


@pytest.mark.parametrize("bad_url", ["", "sqlite:///inventory.sqlite3"])
def test_create_app_rejects_missing_or_sqlite_database_url(monkeypatch, tmp_path, bad_url):
    monkeypatch.setattr(dawertech, "install_database", lambda _app: None)
    with pytest.raises(RuntimeError, match="DAWERTECH_DATABASE_URL"):
        create_app(
            {
                "DATABASE_URL": bad_url,
                "MEDIA_DIR": str(tmp_path),
                "SECRET_KEY": "x" * 40,
                "CORS_ORIGINS": "",
            }
        )
