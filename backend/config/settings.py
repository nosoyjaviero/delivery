import os
from datetime import timedelta
from pathlib import Path

import dj_database_url
from corsheaders.defaults import default_headers
from django.core.exceptions import ImproperlyConfigured
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")

STATIC_URL = "/static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
MEDIA_URL = "/media/"
MEDIA_ROOT = Path(os.getenv("DJANGO_MEDIA_ROOT", str(BASE_DIR / "media")))

DEBUG = os.getenv("DJANGO_DEBUG", "true").lower() == "true"
DRIVER_REGISTRATION_TEST_MODE = DEBUG and os.getenv("DRIVER_REGISTRATION_TEST_MODE", "false").lower() == "true"
RIDER_BANK_ENCRYPTION_KEY = os.getenv("RIDER_BANK_ENCRYPTION_KEY", "").strip()
MAPS_MODE = os.getenv("MAPS_MODE", "public").strip().lower()
if MAPS_MODE not in {"mock", "public"}:
    raise ImproperlyConfigured("MAPS_MODE must be either 'mock' or 'public'.")
SECRET_KEY = os.getenv("DJANGO_SECRET_KEY")
if not SECRET_KEY and not DEBUG:
    raise ImproperlyConfigured("DJANGO_SECRET_KEY must be configured when DEBUG=false.")
SECRET_KEY = SECRET_KEY or "local-development-key-change-before-deploy"
ALLOWED_HOSTS = [
    host.strip()
    for host in os.getenv("DJANGO_ALLOWED_HOSTS", "localhost,127.0.0.1").split(",")
    if host.strip()
]

INSTALLED_APPS = [
    "daphne",
    "channels",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.staticfiles",
    "corsheaders",
    "graphene_django",
    "accounts",
    "catalog",
    "taxi",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "django.middleware.common.CommonMiddleware",
]

ROOT_URLCONF = "config.urls"
TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.debug",
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]
WSGI_APPLICATION = "config.wsgi.application"
ASGI_APPLICATION = "config.asgi.application"

DATABASES = {
    "default": dj_database_url.config(
        default=os.getenv(
            "DATABASE_URL",
            "postgresql://enatega:enatega-local@127.0.0.1:5432/enatega_dev",
        ),
        conn_max_age=60,
    )
}

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"
USE_TZ = True
TIME_ZONE = "UTC"
LANGUAGE_CODE = "en-us"

CORS_ALLOW_ALL_ORIGINS = DEBUG
CORS_ALLOWED_ORIGINS = [
    origin.strip()
    for origin in os.getenv("DJANGO_CORS_ALLOWED_ORIGINS", "").split(",")
    if origin.strip()
]
CORS_ALLOW_HEADERS = (
    *default_headers,
    "nonce",
    "bop-auth",
    "userid",
    "isauth",
    "x-platform",
    "x-client-type",
    "x-app-mode",
)
GRAPHENE = {"SCHEMA": "accounts.schema.schema"}
ACCESS_TOKEN_MAX_AGE = int(os.getenv("ACCESS_TOKEN_MAX_AGE", str(60 * 60 * 24)))
REFRESH_TOKEN_MAX_AGE = int(
    os.getenv("REFRESH_TOKEN_MAX_AGE", str(60 * 60 * 24 * 30))
)
GOOGLE_CLIENT_ID = os.getenv("GOOGLE_CLIENT_ID", "").strip()
