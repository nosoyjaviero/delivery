import json

from cryptography.fernet import Fernet, InvalidToken
from django.conf import settings
from graphql import GraphQLError


def _cipher():
    try:
        return Fernet(settings.RIDER_BANK_ENCRYPTION_KEY.encode("ascii"))
    except (ValueError, UnicodeEncodeError):
        raise GraphQLError(
            "La gestión bancaria no está configurada en el servidor.",
            extensions={"code": "BANK_ENCRYPTION_NOT_CONFIGURED"},
        ) from None


def encrypt_details(profile, details):
    payload = {"rider": str(profile.account_id), "details": details}
    return _cipher().encrypt(json.dumps(payload).encode("utf-8"))


def decrypt_details(profile):
    if not profile.encrypted_bank_details:
        return None
    try:
        data = json.loads(_cipher().decrypt(bytes(profile.encrypted_bank_details)))
        if data.get("rider") != str(profile.account_id) or not isinstance(data.get("details"), dict):
            raise ValueError("Invalid bank details")
        return data["details"]
    except (InvalidToken, ValueError, UnicodeDecodeError, AttributeError):
        raise GraphQLError(
            "No se pudieron leer los datos bancarios. Contacta al administrador.",
            extensions={"code": "BANK_DETAILS_UNAVAILABLE"},
        ) from None
