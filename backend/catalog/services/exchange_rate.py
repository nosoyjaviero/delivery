import json
import logging
from datetime import timedelta
from decimal import Decimal, InvalidOperation
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from django.utils import timezone
from django.utils.dateparse import parse_date

from catalog.models import ExchangeRate


_HACIENDA_URL = "https://api.hacienda.go.cr/indicadores/tc/dolar"
_RATE_MAX_AGE = timedelta(hours=12)
_logger = logging.getLogger(__name__)


class ExchangeRateUnavailable(Exception):
    pass


def _decimal_rate(value, name):
    try:
        rate = Decimal(str(value))
    except (InvalidOperation, TypeError, ValueError):
        raise ExchangeRateUnavailable(f"Hacienda returned an invalid {name} rate.") from None
    if not rate.is_finite() or rate <= 0:
        raise ExchangeRateUnavailable(f"Hacienda returned an invalid {name} rate.")
    return rate


def _fetch_hacienda_rate():
    request = Request(
        _HACIENDA_URL,
        headers={"Accept": "application/json", "User-Agent": "Enatega/1.0"},
    )
    try:
        with urlopen(request, timeout=5) as response:
            data = json.loads(response.read())
    except (HTTPError, URLError, TimeoutError, OSError, json.JSONDecodeError) as error:
        raise ExchangeRateUnavailable("No se pudo consultar el tipo de cambio de Hacienda.") from error

    try:
        buy_rate = _decimal_rate(data["compra"]["valor"], "buy")
        sell_rate = _decimal_rate(data["venta"]["valor"], "sell")
        effective_date = parse_date(data["venta"]["fecha"])
    except (KeyError, TypeError) as error:
        raise ExchangeRateUnavailable("La respuesta de Hacienda no tiene el formato esperado.") from error
    if effective_date is None:
        raise ExchangeRateUnavailable("Hacienda devolvió una fecha de tipo de cambio inválida.")
    return buy_rate, sell_rate, effective_date


def get_exchange_rate(*, refresh=False):
    cached = ExchangeRate.objects.filter(pk=1).first()
    if (
        not refresh
        and cached
        and timezone.now() - cached.fetched_at < _RATE_MAX_AGE
    ):
        return cached, False

    try:
        buy_rate, sell_rate, effective_date = _fetch_hacienda_rate()
    except ExchangeRateUnavailable:
        if cached is None:
            raise
        _logger.warning(
            "Hacienda exchange-rate request failed; serving the last stored rate from %s.",
            cached.effective_date,
            exc_info=True,
        )
        return cached, True

    rate, _ = ExchangeRate.objects.update_or_create(
        pk=1,
        defaults={
            "buy_rate": buy_rate,
            "sell_rate": sell_rate,
            "effective_date": effective_date,
        },
    )
    return rate, False
