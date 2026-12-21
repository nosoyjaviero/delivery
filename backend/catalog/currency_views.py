from django.http import JsonResponse
from django.views.decorators.http import require_http_methods

from catalog.services.exchange_rate import (
    ExchangeRateUnavailable,
    get_exchange_rate,
)


@require_http_methods(["GET"])
def exchange_rate(request):
    try:
        rate, is_stale = get_exchange_rate()
    except ExchangeRateUnavailable as error:
        return JsonResponse(
            {"error": {"code": "EXCHANGE_RATE_UNAVAILABLE", "message": str(error)}},
            status=503,
        )

    response = JsonResponse(
        {
            "baseCurrency": "CRC",
            "quoteCurrency": "USD",
            "buyRate": str(rate.buy_rate),
            "sellRate": str(rate.sell_rate),
            "rate": str(rate.sell_rate),
            "rateType": "venta",
            "effectiveDate": rate.effective_date.isoformat(),
            "fetchedAt": rate.fetched_at.isoformat(),
            "source": "Ministerio de Hacienda de Costa Rica",
            "isStale": is_stale,
        }
    )
    response["Cache-Control"] = "no-store"
    return response
