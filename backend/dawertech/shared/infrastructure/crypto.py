import base64
import hashlib
import os

from cryptography.fernet import Fernet, InvalidToken
from flask import current_app, has_app_context

ENC_PREFIX = "enc:v1:"


def _derive_fernet_key(secret: str) -> bytes:
    digest = hashlib.sha256(f"dawertech-passcode-v1:{secret}".encode("utf-8")).digest()
    return base64.urlsafe_b64encode(digest)


def _get_fernet(secret_override: str | None = None) -> Fernet:
    raw_key = secret_override
    if not raw_key:
        raw_key = os.getenv("DAWERTECH_DATA_KEY", "").strip()
    if not raw_key and has_app_context():
        raw_key = str(current_app.config.get("DATA_KEY") or current_app.config.get("SECRET_KEY") or "").strip()
    if not raw_key:
        raw_key = os.getenv("DAWERTECH_SECRET_KEY", "").strip()
    if not raw_key:
        raise RuntimeError("No hay clave configurada para cifrar datos sensibles")
    return Fernet(_derive_fernet_key(raw_key))


def encrypt_sensitive(value: str, *, secret_override: str | None = None) -> str:
    clean = (value or "").strip()
    if not clean:
        return ""
    if clean.startswith(ENC_PREFIX):
        return clean
    token = _get_fernet(secret_override).encrypt(clean.encode("utf-8")).decode("ascii")
    return f"{ENC_PREFIX}{token}"


def decrypt_sensitive(value: str | None, *, secret_override: str | None = None) -> str:
    raw = (value or "").strip()
    if not raw:
        return ""
    if not raw.startswith(ENC_PREFIX):
        # Compatibilidad con valores previos en texto plano (se cifran al volver a guardar).
        return raw
    token = raw[len(ENC_PREFIX):].encode("ascii")
    try:
        return _get_fernet(secret_override).decrypt(token).decode("utf-8")
    except InvalidToken:
        return ""
