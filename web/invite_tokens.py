from __future__ import annotations
import os, secrets
from typing import Any
from itsdangerous import BadSignature, SignatureExpired, URLSafeTimedSerializer

def _serializer() -> URLSafeTimedSerializer:
    secret = os.environ.get("SECRET_KEY") or "hnefatafl-dev-secret-change-me"
    return URLSafeTimedSerializer(secret_key=secret, salt="hnefatafl-invite")

def sign_invite(payload: dict[str, Any]) -> str:
    data = dict(payload)
    data.setdefault("jti", secrets.token_urlsafe(12))
    return _serializer().dumps(data)

def verify_invite(token: str, max_age_seconds: int = 86400) -> dict[str, Any]:
    try:
        data = _serializer().loads(token, max_age_seconds=max_age_seconds)
    except SignatureExpired as exc:
        raise ValueError("Invite link expired") from exc
    except BadSignature as exc:
        raise ValueError("Invalid invite link") from exc
    if not isinstance(data, dict):
        raise ValueError("Invalid invite payload")
    return data
