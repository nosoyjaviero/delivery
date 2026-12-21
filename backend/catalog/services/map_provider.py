import hashlib
import json
import math
import threading
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from django.conf import settings
from django.core.cache import cache


MAP_STYLE_URL = "https://tiles.openfreemap.org/styles/liberty"
MAP_ATTRIBUTION = "© OpenStreetMap contributors · © OpenMapTiles"
SUPPORTED_VEHICLES = frozenset({"bicycle", "motorbike", "car"})
_NOMINATIM_LOCK = threading.Lock()
_LAST_NOMINATIM_REQUEST = 0.0
_USER_AGENT = "EnategaDeliveryPrototype/1.0 (+https://enatega.com)"
_MOCK_PLACES = (
    {
        "label": "Parque Central, San José, Costa Rica",
        "latitude": 9.9325,
        "longitude": -84.0796,
    },
    {
        "label": "Parque Central, Heredia, Costa Rica",
        "latitude": 9.9982,
        "longitude": -84.1165,
    },
    {
        "label": "Parque Central, Cartago, Costa Rica",
        "latitude": 9.8644,
        "longitude": -83.9194,
    },
)
_MOCK_VEHICLE_SPEED_KMH = {
    "bicycle": 15.0,
    "motorbike": 32.0,
    "car": 24.0,
}


class MapProviderError(RuntimeError):
    pass


def _cache_key(prefix, value):
    digest = hashlib.sha256(value.encode("utf-8")).hexdigest()
    return f"map-provider:{prefix}:{digest}"


def _fetch_json(url):
    request = Request(url, headers={"User-Agent": _USER_AGENT})
    try:
        with urlopen(request, timeout=8) as response:
            payload = response.read(1_000_001)
    except (HTTPError, URLError, TimeoutError) as error:
        raise MapProviderError("The public map service could not be reached.") from error

    if len(payload) > 1_000_000:
        raise MapProviderError("The public map service response was too large.")

    try:
        return json.loads(payload)
    except (json.JSONDecodeError, UnicodeDecodeError) as error:
        raise MapProviderError("The public map service returned invalid data.") from error


def _wait_for_nominatim():
    global _LAST_NOMINATIM_REQUEST

    with _NOMINATIM_LOCK:
        now = time.monotonic()
        delay = 1.0 - (now - _LAST_NOMINATIM_REQUEST)
        if delay > 0:
            time.sleep(delay)
        _LAST_NOMINATIM_REQUEST = time.monotonic()


def _validated_point(latitude, longitude):
    try:
        latitude = float(latitude)
        longitude = float(longitude)
    except (TypeError, ValueError) as error:
        raise ValueError("Coordinates must be numbers.") from error

    if (
        not math.isfinite(latitude)
        or not math.isfinite(longitude)
        or not -90 <= latitude <= 90
        or not -180 <= longitude <= 180
    ):
        raise ValueError("Coordinates are outside valid latitude/longitude ranges.")

    return latitude, longitude


def _haversine_km(start, end):
    start_latitude, start_longitude = map(math.radians, start)
    end_latitude, end_longitude = map(math.radians, end)
    latitude_delta = end_latitude - start_latitude
    longitude_delta = end_longitude - start_longitude
    distance = (
        math.sin(latitude_delta / 2) ** 2
        + math.cos(start_latitude)
        * math.cos(end_latitude)
        * math.sin(longitude_delta / 2) ** 2
    )
    return 6371.0 * 2 * math.asin(math.sqrt(distance))


def get_map_config():
    return {
        "mode": settings.MAPS_MODE,
        "styleUrl": MAP_STYLE_URL,
        "attribution": MAP_ATTRIBUTION,
    }


def search_places(query):
    query = query.strip()
    if not 3 <= len(query) <= 200:
        raise ValueError("Search text must contain between 3 and 200 characters.")

    if settings.MAPS_MODE == "mock":
        normalized_query = query.casefold()
        results = [
            place
            for place in _MOCK_PLACES
            if normalized_query in place["label"].casefold()
            or any(
                token in place["label"].casefold()
                for token in normalized_query.split()
                if len(token) >= 3
            )
        ]
        return {"source": "mock", "results": results}

    cache_key = _cache_key("search", query.casefold())
    cached = cache.get(cache_key)
    if cached is not None:
        return cached

    _wait_for_nominatim()
    url = "https://nominatim.openstreetmap.org/search?" + urlencode(
        {"q": query, "format": "jsonv2", "limit": 5, "addressdetails": 1}
    )
    response = _fetch_json(url)
    if not isinstance(response, list):
        raise MapProviderError("The public geocoder returned an unexpected response.")

    results = []
    for item in response:
        try:
            latitude, longitude = _validated_point(item.get("lat"), item.get("lon"))
        except ValueError:
            continue
        label = item.get("display_name")
        if isinstance(label, str) and label:
            results.append(
                {
                    "label": label,
                    "latitude": latitude,
                    "longitude": longitude,
                }
            )

    result = {"source": "public", "results": results}
    cache.set(cache_key, result, timeout=86_400)
    return result


def reverse_geocode(latitude, longitude, language="en"):
    latitude, longitude = _validated_point(latitude, longitude)
    language = (language or "en").strip()
    if not 2 <= len(language) <= 35:
        raise ValueError("Language must contain between 2 and 35 characters.")

    if settings.MAPS_MODE == "mock":
        return {
            "status": "ZERO_RESULTS",
            "errorMessage": None,
            "formattedAddress": None,
            "city": None,
        }

    cache_key = _cache_key(
        "reverse",
        f"{latitude:.6f}:{longitude:.6f}:{language.casefold()}",
    )
    cached = cache.get(cache_key)
    if cached is not None:
        return cached

    _wait_for_nominatim()
    url = "https://nominatim.openstreetmap.org/reverse?" + urlencode(
        {
            "lat": latitude,
            "lon": longitude,
            "format": "jsonv2",
            "addressdetails": 1,
            "zoom": 18,
            "accept-language": language,
        }
    )
    response = _fetch_json(url)
    if not isinstance(response, dict):
        raise MapProviderError("The public geocoder returned an unexpected response.")

    address = response.get("address")
    if not isinstance(address, dict):
        address = {}
    city = next(
        (
            address.get(key)
            for key in ("city", "town", "village", "municipality", "county")
            if isinstance(address.get(key), str) and address.get(key)
        ),
        None,
    )
    road = next(
        (
            address.get(key)
            for key in ("road", "pedestrian", "footway", "residential", "path")
            if isinstance(address.get(key), str) and address.get(key)
        ),
        None,
    )
    house_number = address.get("house_number")
    street = " ".join(
        part
        for part in (road, house_number)
        if isinstance(part, str) and part.strip()
    )
    localities = []
    seen_localities = set()
    for key in (
        "neighbourhood",
        "quarter",
        "suburb",
        "city_district",
        "hamlet",
        "isolated_dwelling",
        "locality",
        "borough",
    ):
        value = address.get(key)
        if isinstance(value, str) and value.strip():
            locality = value.strip()
            normalized_locality = locality.casefold()
            if normalized_locality not in seen_localities:
                localities.append(locality)
                seen_localities.add(normalized_locality)
    region = next(
        (
            address.get(key)
            for key in ("state", "region")
            if isinstance(address.get(key), str) and address.get(key)
        ),
        None,
    )
    parts = []
    for part in (street, *localities, city, region, address.get("country")):
        if isinstance(part, str) and part.strip() and part.strip() not in parts:
            parts.append(part.strip())
    formatted_address = ", ".join(parts)
    if not formatted_address:
        formatted_address = response.get("display_name")
        if not isinstance(formatted_address, str) or not formatted_address:
            formatted_address = None
    result = {
        "status": "OK" if formatted_address else "ZERO_RESULTS",
        "errorMessage": None,
        "formattedAddress": formatted_address or None,
        "city": city,
    }
    cache.set(cache_key, result, timeout=86_400)
    return result


def _mock_route(start, end, vehicle_type):
    straight_distance_km = _haversine_km(start, end)
    route_distance_m = straight_distance_km * 1.25 * 1000
    duration_seconds = (
        route_distance_m / 1000 / _MOCK_VEHICLE_SPEED_KMH[vehicle_type] * 3600
    )
    route_coordinates = []
    for step in range(6):
        fraction = step / 5
        bend = math.sin(math.pi * fraction) * 0.001
        latitude = start[0] + (end[0] - start[0]) * fraction + bend
        longitude = start[1] + (end[1] - start[1]) * fraction - bend
        route_coordinates.append([longitude, latitude])

    return {
        "source": "mock",
        "vehicleType": vehicle_type,
        "distanceMeters": round(route_distance_m),
        "durationSeconds": round(duration_seconds),
        "coordinates": route_coordinates,
        "roadNames": [],
        "instructions": [],
    }


def get_route(start_latitude, start_longitude, end_latitude, end_longitude, vehicle_type):
    start = _validated_point(start_latitude, start_longitude)
    end = _validated_point(end_latitude, end_longitude)
    vehicle_type = (vehicle_type or "").strip().lower()
    if vehicle_type not in SUPPORTED_VEHICLES:
        raise ValueError("Vehicle type must be bicycle, motorbike, or car.")

    if settings.MAPS_MODE == "mock":
        return _mock_route(start, end, vehicle_type)

    coordinate_path = (
        f"{start[1]:.6f},{start[0]:.6f};{end[1]:.6f},{end[0]:.6f}"
    )
    profile = "routed-bike" if vehicle_type == "bicycle" else "routed-car"
    url = (
        f"https://routing.openstreetmap.de/{profile}/route/v1/driving/"
        f"{coordinate_path}?"
        + urlencode({"overview": "full", "geometries": "geojson", "steps": "true"})
    )
    cache_key = _cache_key(
        "route",
        f"{vehicle_type}:{start[0]:.6f}:{start[1]:.6f}:{end[0]:.6f}:{end[1]:.6f}",
    )
    cached = cache.get(cache_key)
    if cached is not None:
        return cached

    response = _fetch_json(url)
    if not isinstance(response, dict):
        raise MapProviderError("The public router returned an unexpected response.")
    routes = response.get("routes")
    if response.get("code") != "Ok" or not routes:
        raise MapProviderError("The public router could not find a route.")

    route = routes[0]
    geometry = route.get("geometry") or {}
    coordinates = geometry.get("coordinates")
    legs = route.get("legs")
    raw_steps = legs[0].get("steps", []) if isinstance(legs, list) and legs else []
    try:
        distance_meters = float(route["distance"])
        duration_seconds = float(route["duration"])
    except (KeyError, TypeError, ValueError) as error:
        raise MapProviderError("The public router returned an invalid route.") from error

    if (
        not isinstance(coordinates, list)
        or len(coordinates) < 2
        or not math.isfinite(distance_meters)
        or not math.isfinite(duration_seconds)
        or distance_meters < 0
        or duration_seconds < 0
    ):
        raise MapProviderError("The public router returned an invalid route.")

    road_names = []
    instructions = []
    for step in raw_steps if isinstance(raw_steps, list) else []:
        if not isinstance(step, dict):
            continue
        name = step.get("name")
        if isinstance(name, str) and name.strip() and name.strip() not in road_names:
            road_names.append(name.strip())
        maneuver = step.get("maneuver")
        if not isinstance(maneuver, dict) or not isinstance(maneuver.get("type"), str):
            continue
        try:
            step_distance = float(step.get("distance", 0))
            step_duration = float(step.get("duration", 0))
        except (TypeError, ValueError):
            continue
        if (
            not math.isfinite(step_distance)
            or not math.isfinite(step_duration)
            or step_distance < 0
            or step_duration < 0
        ):
            continue
        modifier = maneuver.get("modifier")
        instructions.append(
            {
                "type": maneuver["type"],
                "modifier": modifier if isinstance(modifier, str) else "",
                "name": name.strip() if isinstance(name, str) else "",
                "distanceMeters": round(step_distance),
                "durationSeconds": round(step_duration),
            }
        )

    result = {
        "source": "public",
        "vehicleType": vehicle_type,
        "distanceMeters": round(distance_meters),
        "durationSeconds": round(duration_seconds),
        "coordinates": coordinates,
        "roadNames": road_names,
        "instructions": instructions,
    }
    cache.set(cache_key, result, timeout=3_600)
    return result
