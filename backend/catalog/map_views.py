from django.conf import settings
from django.http import HttpResponseNotFound, JsonResponse
from django.views.decorators.http import require_GET

from .services.map_provider import (
    MapProviderError,
    get_map_config,
    get_route,
    reverse_geocode,
    search_places,
)
from .services.rider_dispatch import RiderCandidate, rank_rider_candidates


@require_GET
def map_config(_request):
    return JsonResponse(get_map_config())


@require_GET
def map_search(request):
    try:
        result = search_places(request.GET.get("q", ""))
    except ValueError as error:
        return JsonResponse({"error": str(error)}, status=400)
    except MapProviderError as error:
        return JsonResponse({"error": str(error)}, status=502)

    return JsonResponse(result)


@require_GET
def map_reverse_geocode(request):
    try:
        result = reverse_geocode(
            request.GET.get("latitude"),
            request.GET.get("longitude"),
            request.GET.get("language", "en"),
        )
    except ValueError as error:
        return JsonResponse(
            {
                "success": False,
                "error": {"code": "INVALID_COORDINATES", "message": str(error)},
                "data": None,
            },
            status=400,
        )
    except MapProviderError as error:
        return JsonResponse(
            {
                "success": False,
                "error": {"code": "GEOCODER_UNAVAILABLE", "message": str(error)},
                "data": None,
            },
            status=502,
        )

    return JsonResponse({"success": True, "error": None, "data": result})


@require_GET
def map_route(request):
    try:
        result = get_route(
            request.GET.get("startLat"),
            request.GET.get("startLon"),
            request.GET.get("endLat"),
            request.GET.get("endLon"),
            request.GET.get("vehicleType"),
        )
    except ValueError as error:
        return JsonResponse({"error": str(error)}, status=400)
    except MapProviderError as error:
        return JsonResponse({"error": str(error)}, status=502)

    return JsonResponse(result)


@require_GET
def demo_dispatch(request):
    if not settings.DEBUG or settings.MAPS_MODE != "mock":
        return HttpResponseNotFound()

    zone_id = request.GET.get("zone", "central").strip()
    if not zone_id or len(zone_id) > 80:
        return JsonResponse({"error": "Zone must contain 1 to 80 characters."}, status=400)

    candidates = [
        RiderCandidate("demo-bike-near", "bicycle", 2.4, 14, "central"),
        RiderCandidate("demo-motorbike-near", "motorbike", 4.5, 9, "central"),
        RiderCandidate("demo-car-near", "car", 1.5, 12, "central"),
        RiderCandidate("demo-car-far-fast", "car", 7.5, 7, "central"),
        RiderCandidate("demo-bike-offline", "bicycle", 1.0, 3, "central", True, False),
        RiderCandidate("demo-rider-other-zone", "motorbike", 1.0, 2, "north"),
    ]
    ranked = rank_rider_candidates(candidates, zone_id=zone_id)
    return JsonResponse(
        {
            "mode": "mock",
            "assigned": False,
            "message": "Simulation only; no order or rider assignment is persisted.",
            "riders": [
                {
                    "id": rider.rider_id,
                    "vehicleType": rider.vehicle_type,
                    "distanceKm": rider.distance_km,
                    "etaMinutes": rider.eta_minutes,
                    "zoneId": rider.zone_id,
                }
                for rider in ranked
            ],
        }
    )
