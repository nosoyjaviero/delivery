from dataclasses import dataclass
import math
from math import isfinite
from typing import Iterable

from django.db.models import Exists, OuterRef, Q

from catalog.models import RiderOrderOffer, RiderProfile


class PickupLocationRequired(ValueError):
    pass


SUPPORTED_VEHICLE_TYPES = frozenset({"bicycle", "motorbike", "car"})
INITIAL_SEARCH_RADIUS_KM = 5.0
MAX_SEARCH_RADIUS_KM = 15.0


@dataclass(frozen=True)
class RiderCandidate:
    rider_id: str
    vehicle_type: str
    distance_km: float
    eta_minutes: float
    zone_id: str
    is_active: bool = True
    is_available: bool = True


def rank_rider_candidates(
    candidates: Iterable[RiderCandidate],
    *,
    zone_id: str | None = None,
    initial_radius_km: float = INITIAL_SEARCH_RADIUS_KM,
    maximum_radius_km: float = MAX_SEARCH_RADIUS_KM,
) -> list[RiderCandidate]:
    if (
        not isfinite(initial_radius_km)
        or not isfinite(maximum_radius_km)
        or initial_radius_km < 0
        or maximum_radius_km < initial_radius_km
    ):
        raise ValueError("Search radii must be finite and ordered.")

    eligible = [
        rider
        for rider in candidates
        if rider.is_active
        and rider.is_available
        and (zone_id is None or rider.zone_id == zone_id)
        and rider.vehicle_type in SUPPORTED_VEHICLE_TYPES
        and isfinite(rider.distance_km)
        and isfinite(rider.eta_minutes)
        and 0 <= rider.distance_km <= maximum_radius_km
        and rider.eta_minutes >= 0
    ]

    def rank_key(rider: RiderCandidate) -> tuple[float, float, str]:
        return (
            rider.eta_minutes,
            rider.distance_km,
            rider.rider_id.casefold(),
        )

    nearby = sorted(
        (rider for rider in eligible if rider.distance_km <= initial_radius_km),
        key=rank_key,
    )
    expanded = sorted(
        (rider for rider in eligible if rider.distance_km > initial_radius_km),
        key=rank_key,
    )
    return nearby + expanded


def dispatch_origin(business):
    candidates = []
    if business.restaurant_id:
        coordinates = (business.restaurant.location or {}).get("coordinates")
        if isinstance(coordinates, (list, tuple)) and len(coordinates) >= 2:
            candidates.append((coordinates[1], coordinates[0]))
    configured = business.delivery_settings.get("pickupCoordinates")
    if isinstance(configured, dict):
        candidates.append((configured.get("latitude"), configured.get("longitude")))
    elif isinstance(configured, (list, tuple)) and len(configured) >= 2:
        candidates.append((configured[1], configured[0]))

    for latitude, longitude in candidates:
        try:
            latitude, longitude = float(latitude), float(longitude)
        except (TypeError, ValueError):
            continue
        if (
            isfinite(latitude)
            and isfinite(longitude)
            and -90 <= latitude <= 90
            and -180 <= longitude <= 180
            and (latitude != 0 or longitude != 0)
        ):
            return latitude, longitude
    return None, None


def distance_km(lat1, lon1, lat2, lon2):
    earth_radius_km = 6371
    lat1, lon1, lat2, lon2 = map(math.radians, (lat1, lon1, lat2, lon2))
    delta_lat = lat2 - lat1
    delta_lon = lon2 - lon1
    haversine = (
        math.sin(delta_lat / 2) ** 2
        + math.cos(lat1) * math.cos(lat2) * math.sin(delta_lon / 2) ** 2
    )
    return 2 * earth_radius_km * math.asin(math.sqrt(haversine))


def ranked_available_riders(
    business,
    *,
    requested_vehicle="",
    filter_requested_vehicle=False,
    excluded_rider_ids=(),
    lock_profiles=False,
):
    latitude, longitude = dispatch_origin(business)
    if latitude is None or longitude is None:
        return [], {}, [], (None, None)

    scope = Q(business=business) | Q(platform_delivery_approved=True)
    pending_offers = RiderOrderOffer.objects.filter(
        rider_id=OuterRef("pk"),
        status=RiderOrderOffer.Status.PENDING,
    )
    profiles_query = RiderProfile.objects.select_related("account", "zone").annotate(
        has_pending_offer=Exists(pending_offers)
    )
    if lock_profiles:
        profiles_query = profiles_query.select_for_update(of=("self",))
    profiles_query = (
        profiles_query.filter(
            scope,
            account__is_active=True,
            is_available=True,
            has_pending_offer=False,
        )
        .exclude(taxi_driver__isnull=False, platform_delivery_approved=False)
        .exclude(account_id__in=excluded_rider_ids)
    )
    if requested_vehicle and filter_requested_vehicle:
        profiles_query = profiles_query.filter(vehicle_type=requested_vehicle)

    profiles = list(profiles_query)
    candidates = []
    profiles_by_id = {}
    for profile in profiles:
        if profile.latitude is None or profile.longitude is None:
            continue
        distance = distance_km(
            latitude,
            longitude,
            float(profile.latitude),
            float(profile.longitude),
        )
        speed_kmh = {"bicycle": 12, "motorbike": 25, "car": 30}.get(
            profile.vehicle_type, 0
        )
        if not speed_kmh:
            continue
        candidate = RiderCandidate(
            rider_id=str(profile.account_id),
            vehicle_type=profile.vehicle_type,
            distance_km=distance,
            eta_minutes=distance / speed_kmh * 60,
            zone_id=str(profile.zone_id),
        )
        candidates.append(candidate)
        profiles_by_id[candidate.rider_id] = profile

    ranked = rank_rider_candidates(candidates)
    rank_index = {candidate.rider_id: index for index, candidate in enumerate(ranked)}
    vehicle_priority = {"bicycle": 0, "motorbike": 1, "car": 2}
    ranked.sort(
        key=lambda candidate: (
            vehicle_priority[candidate.vehicle_type],
            rank_index[candidate.rider_id],
        )
    )
    return ranked, profiles_by_id, profiles, (latitude, longitude)
