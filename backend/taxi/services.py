import math
import secrets
from datetime import timedelta
from decimal import ROUND_HALF_UP, Decimal

from django.db import IntegrityError, transaction
from django.db.models import Case, F, IntegerField, Q, Sum, When
from django.utils import timezone
from django.utils.crypto import constant_time_compare

from . import geometry
from .models import TaxiConfiguration, TaxiDriver, TaxiFare, TaxiOffer, TaxiPlace, TaxiRoadSegment, TaxiTrip

SEARCH_TTL = timedelta(minutes=10)
MIN_TRIP_KM = 0.05


class TaxiError(Exception):
    def __init__(self, message, code="TAXI_ERROR"):
        super().__init__(message)
        self.code = code


def distance_km(lat1, lon1, lat2, lon2):
    lat1, lon1, lat2, lon2 = (math.radians(float(value)) for value in (lat1, lon1, lat2, lon2))
    delta_lat, delta_lon = lat2 - lat1, lon2 - lon1
    haversine = (
        math.sin(delta_lat / 2) ** 2
        + math.cos(lat1) * math.cos(lat2) * math.sin(delta_lon / 2) ** 2
    )
    return 2 * 6371 * math.asin(math.sqrt(haversine))


def coordinate(value, label, limit):
    try:
        number = Decimal(str(value).strip())
    except Exception:
        raise TaxiError(f"{label} no es una coordenada válida.", "BAD_USER_INPUT") from None
    if not number.is_finite() or abs(number) > limit:
        raise TaxiError(f"{label} está fuera de rango.", "BAD_USER_INPUT")
    return number.quantize(Decimal("0.000001"), rounding=ROUND_HALF_UP)


def point(latitude, longitude, label):
    lat = coordinate(latitude, f"La latitud de {label}", 90)
    lon = coordinate(longitude, f"La longitud de {label}", 180)
    if lat == 0 and lon == 0:
        raise TaxiError(f"La ubicación de {label} no es válida.", "BAD_USER_INPUT")
    return lat, lon


def resolve_place(latitude, longitude):
    best, best_distance = None, None
    for place in TaxiPlace.objects.filter(is_active=True):
        gap = distance_km(latitude, longitude, place.latitude, place.longitude)
        if gap <= float(place.radius_km) and (best is None or gap < best_distance):
            best, best_distance = place, gap
    return best


def quote_fare(pickup, dropoff, passengers, configuration=None):
    configuration = configuration or TaxiConfiguration.load()
    if not 1 <= passengers <= configuration.max_passengers:
        raise TaxiError(
            f"Puedes viajar de 1 a {configuration.max_passengers} pasajeros.", "BAD_USER_INPUT"
        )
    gap = distance_km(*pickup, *dropoff)
    if gap < MIN_TRIP_KM:
        raise TaxiError("El destino es igual al punto de recogida.", "BAD_USER_INPUT")
    if gap > float(configuration.max_trip_km):
        raise TaxiError(
            f"El destino queda a más de {configuration.max_trip_km.normalize():f} km; está fuera del servicio.",
            "OUT_OF_SERVICE",
        )
    matching = [
        segment for segment in TaxiRoadSegment.objects.filter(is_active=True)
        if geometry.contains(segment.corridor, *pickup) and geometry.contains(segment.corridor, *dropoff)
    ]
    if len(matching) > 1:
        raise TaxiError("El viaje coincide con varios tramos. Contacta al negocio para confirmar la tarifa.", "FARE_CONFIRMATION_REQUIRED")
    segment_price = None
    if matching:
        segment = matching[0]
        start = geometry.position_on_path(segment.path, *pickup)
        end = geometry.position_on_path(segment.path, *dropoff)
        if start is None or end is None or abs(start - end) <= 1 / 111_195:
            raise TaxiError("No se pudo determinar el sentido del tramo. Contacta al negocio para confirmar la tarifa.", "FARE_CONFIRMATION_REQUIRED")
        segment_price = segment.forward_price if start < end else segment.reverse_price
        if segment_price is None:
            raise TaxiError("La tarifa para este sentido no está configurada. Contacta al negocio para confirmarla.", "FARE_CONFIRMATION_REQUIRED")
    origin = resolve_place(*pickup)
    destination = resolve_place(*dropoff)
    route = None
    if origin and destination and origin.pk != destination.pk:
        route = TaxiFare.objects.filter(origin=origin, destination=destination, is_active=True).first()
    has_center = configuration.base_center_latitude is not None and configuration.base_center_longitude is not None
    within_base = (
        all(distance_km(configuration.base_center_latitude, configuration.base_center_longitude, *point) <= float(configuration.base_radius_km)
            for point in (pickup, dropoff))
        if has_center else gap <= float(configuration.base_radius_km)
    )
    if segment_price is not None:
        per_passenger, source, estimated = segment_price, TaxiTrip.FareSource.ROUTE, False
    elif route:
        per_passenger, source, estimated = route.price, TaxiTrip.FareSource.ROUTE, False
    elif within_base:
        per_passenger, source, estimated = configuration.base_fare, TaxiTrip.FareSource.BASE, False
    else:
        per_passenger, source, estimated = configuration.far_fare, TaxiTrip.FareSource.FAR, True
    return {
        "fare_per_passenger": per_passenger,
        "total_fare": per_passenger * passengers,
        "passengers": passengers,
        "source": source,
        "is_estimated": estimated,
        "origin_place": origin.name if origin else "",
        "destination_place": destination.name if destination else "",
        "distance_km": Decimal(str(round(gap, 2))),
    }


def available_drivers(configuration, latitude, longitude, passengers=1, exclude=(), now=None,
                      vehicle_type_id=None, wheelchair_accessible=False, ride_mode=TaxiTrip.RideMode.SHARED):
    """Taxis online, with free seats and a fresh location, nearest first."""
    now = now or timezone.now()
    queryset = TaxiDriver.objects.select_related("rider__account").filter(
        rider__is_available=True,
        rider__account__is_active=True,
        rider__latitude__isnull=False,
        rider__longitude__isnull=False,
        rider__updated_at__gte=now - timedelta(minutes=configuration.location_max_age_minutes),
        seats_free__gte=passengers,
    )
    if vehicle_type_id is not None:
        queryset = queryset.filter(vehicle_type_id=vehicle_type_id)
    if wheelchair_accessible:
        queryset = queryset.filter(wheelchair_accessible=True)
    active = (TaxiTrip.Status.ACCEPTED, TaxiTrip.Status.PICKED_UP)
    if ride_mode == TaxiTrip.RideMode.PRIVATE:
        queryset = queryset.filter(offers_private=True).exclude(trips__status__in=active)
    else:
        private_drivers = TaxiTrip.objects.filter(
            status__in=active, ride_mode=TaxiTrip.RideMode.PRIVATE, driver_id__isnull=False
        ).values("driver_id")
        queryset = queryset.exclude(pk__in=private_drivers)
        if ride_mode == TaxiTrip.RideMode.SHARED:
            queryset = queryset.filter(offers_shared=True)
        else:
            queryset = queryset.filter(Q(offers_shared=True) | Q(offers_private=True))
    if exclude:
        queryset = queryset.exclude(pk__in=exclude)
    ranked = []
    for driver in queryset:
        gap = distance_km(latitude, longitude, driver.rider.latitude, driver.rider.longitude)
        if gap <= float(configuration.search_radius_km):
            ranked.append((gap, driver))
    ranked.sort(key=lambda item: (item[0], item[1].pk))
    return ranked


def _offer_next_driver(trip, configuration, now):
    offered = list(trip.offers.values_list("driver_id", flat=True))
    busy = list(
        TaxiOffer.objects.filter(status=TaxiOffer.Status.PENDING, expires_at__gt=now)
        .exclude(trip=trip)
        .values_list("driver_id", flat=True)
    )
    ranked_all = available_drivers(
        configuration, trip.pickup_latitude, trip.pickup_longitude,
        trip.passengers, exclude=set(offered), now=now,
        vehicle_type_id=trip.vehicle_type_id,
        wheelchair_accessible=trip.wheelchair_accessible, ride_mode=trip.ride_mode,
    )
    ranked = [item for item in ranked_all if item[1].pk not in busy]
    if not ranked_all:
        trip.status = TaxiTrip.Status.NO_DRIVERS
        trip.finished_at = now
        trip.save(update_fields=["status", "finished_at"])
        return None
    if not ranked:
        # Every nearby taxi is deciding on another request; try again on the next poll.
        return None
    gap, driver = ranked[0]
    return TaxiOffer.objects.create(
        trip=trip,
        driver=driver,
        distance_km=Decimal(str(round(gap, 2))),
        expires_at=now + timedelta(seconds=configuration.offer_timeout_seconds),
    )


def _cancel_pending_offers(trip, now, status=TaxiOffer.Status.CANCELLED):
    trip.offers.filter(status=TaxiOffer.Status.PENDING).update(status=status, responded_at=now)


def _restore_seats(trip):
    if trip.driver_id:
        driver = TaxiDriver.objects.select_for_update().get(pk=trip.driver_id)
        driver.seats_free = min(driver.seats_total, driver.seats_free + (trip.seats_reserved or trip.passengers))
        driver.save(update_fields=["seats_free"])


def advance_trip(trip_id):
    """Moves a searching trip to the next taxi when the current offer has expired."""
    with transaction.atomic():
        trip = TaxiTrip.objects.select_for_update().get(pk=trip_id)
        if trip.status != TaxiTrip.Status.SEARCHING:
            return trip
        now = timezone.now()
        if trip.created_at < now - SEARCH_TTL:
            _cancel_pending_offers(trip, now)
            trip.status = TaxiTrip.Status.CANCELLED
            trip.finished_at = now
            trip.save(update_fields=["status", "finished_at"])
            return trip
        pending = trip.offers.filter(status=TaxiOffer.Status.PENDING).first()
        if pending:
            if pending.expires_at > now:
                return trip
            pending.status = TaxiOffer.Status.EXPIRED
            pending.responded_at = now
            pending.save(update_fields=["status", "responded_at"])
        _offer_next_driver(trip, TaxiConfiguration.load(), now)
        return trip


def request_trip(customer, pickup, dropoff, passengers, payment_method, pickup_address="",
                 dropoff_address="", notes="", vehicle_type=None, wheelchair_accessible=False,
                 ride_mode=TaxiTrip.RideMode.SHARED):
    configuration = TaxiConfiguration.load()
    if payment_method not in TaxiTrip.PaymentMethod.values:
        raise TaxiError("Método de pago no válido.", "BAD_USER_INPUT")
    if payment_method == TaxiTrip.PaymentMethod.ONLINE:
        raise TaxiError("El pago en línea aún no está disponible. Paga en efectivo al taxista.", "PAYMENT_UNAVAILABLE")
    if ride_mode not in TaxiTrip.RideMode.values:
        raise TaxiError("La modalidad de viaje no es válida.", "BAD_USER_INPUT")
    quote = quote_fare(pickup, dropoff, passengers, configuration)

    existing = TaxiTrip.objects.filter(customer=customer, status__in=TaxiTrip.ACTIVE_STATUSES).first()
    if existing:
        existing = advance_trip(existing.pk)
        if existing.status in TaxiTrip.ACTIVE_STATUSES:
            raise TaxiError("Ya tienes un viaje de taxi en curso.", "TRIP_IN_PROGRESS")

    try:
        with transaction.atomic():
            now = timezone.now()
            trip = TaxiTrip.objects.create(
                customer=customer,
                passengers=passengers,
                vehicle_type=vehicle_type, wheelchair_accessible=wheelchair_accessible,
                ride_mode=ride_mode,
                pickup_latitude=pickup[0], pickup_longitude=pickup[1],
                pickup_address=(pickup_address or "").strip()[:255],
                dropoff_latitude=dropoff[0], dropoff_longitude=dropoff[1],
                dropoff_address=(dropoff_address or "").strip()[:255],
                origin_place=quote["origin_place"], destination_place=quote["destination_place"],
                distance_km=quote["distance_km"],
                fare_per_passenger=quote["fare_per_passenger"], total_fare=quote["total_fare"],
                fare_source=quote["source"], is_estimated=quote["is_estimated"],
                payment_method=payment_method, notes=(notes or "").strip()[:255],
            )
            _offer_next_driver(trip, configuration, now)
    except IntegrityError:
        raise TaxiError("Ya tienes un viaje de taxi en curso.", "TRIP_IN_PROGRESS") from None
    return trip


def _driver_trip(driver, trip_id, lock=True):
    queryset = TaxiTrip.objects.select_for_update() if lock else TaxiTrip.objects
    trip = queryset.filter(pk=trip_id, driver=driver).first()
    if trip is None:
        raise TaxiError("Viaje no encontrado.", "NOT_FOUND")
    return trip


def respond_offer(driver, trip_id, accept):
    failure = None
    with transaction.atomic():
        trip = TaxiTrip.objects.select_for_update().filter(pk=trip_id).first()
        locked = TaxiDriver.objects.select_for_update().get(pk=driver.pk)
        offer = (
            TaxiOffer.objects.select_for_update()
            .filter(trip_id=trip_id, driver=locked, status=TaxiOffer.Status.PENDING)
            .first()
        )
        now = timezone.now()
        if trip is None or offer is None:
            raise TaxiError("La solicitud ya no está disponible.", "OFFER_NOT_FOUND")
        if offer.expires_at <= now:
            offer.status, offer.responded_at = TaxiOffer.Status.EXPIRED, now
            offer.save(update_fields=["status", "responded_at"])
            failure = TaxiError("La solicitud expiró.", "OFFER_EXPIRED")
        elif trip.status != TaxiTrip.Status.SEARCHING:
            offer.status, offer.responded_at = TaxiOffer.Status.CANCELLED, now
            offer.save(update_fields=["status", "responded_at"])
            failure = TaxiError("El pasajero ya no necesita este viaje.", "TRIP_UNAVAILABLE")
        elif not accept:
            offer.status, offer.responded_at = TaxiOffer.Status.REJECTED, now
            offer.save(update_fields=["status", "responded_at"])
            _offer_next_driver(trip, TaxiConfiguration.load(), now)
        elif (
            locked.seats_free < trip.passengers
            or (trip.vehicle_type_id is not None and locked.vehicle_type_id != trip.vehicle_type_id)
            or (trip.wheelchair_accessible and not locked.wheelchair_accessible)
            or (trip.ride_mode == TaxiTrip.RideMode.PRIVATE and (
                not locked.offers_private or locked.trips.filter(
                    status__in=[TaxiTrip.Status.ACCEPTED, TaxiTrip.Status.PICKED_UP]
                ).exists()
            ))
            or (trip.ride_mode == TaxiTrip.RideMode.SHARED and (
                not locked.offers_shared or locked.trips.filter(
                    status__in=[TaxiTrip.Status.ACCEPTED, TaxiTrip.Status.PICKED_UP],
                    ride_mode=TaxiTrip.RideMode.PRIVATE,
                ).exists()
            ))
        ):
            offer.status, offer.responded_at = TaxiOffer.Status.CANCELLED, now
            offer.save(update_fields=["status", "responded_at"])
            _offer_next_driver(trip, TaxiConfiguration.load(), now)
            failure = TaxiError("El vehículo ya no está disponible para esta solicitud.", "NO_SEATS")
        else:
            trip.seats_reserved = locked.seats_free if trip.ride_mode == TaxiTrip.RideMode.PRIVATE else trip.passengers
            locked.seats_free -= trip.seats_reserved
            locked.save(update_fields=["seats_free"])
            offer.status, offer.responded_at = TaxiOffer.Status.ACCEPTED, now
            offer.save(update_fields=["status", "responded_at"])
            _cancel_pending_offers(trip, now)
            trip.driver, trip.status, trip.accepted_at = locked, TaxiTrip.Status.ACCEPTED, now
            trip.pickup_pin = f"{secrets.randbelow(1000000):06d}"
            trip.pin_failures, trip.pin_locked_until = 0, None
            trip.save(update_fields=["driver", "status", "accepted_at", "seats_reserved",
                                     "pickup_pin", "pin_failures", "pin_locked_until"])
    if failure:
        raise failure
    return trip


def mark_picked_up(driver, trip_id, pin):
    failure = None
    with transaction.atomic():
        trip = _driver_trip(driver, trip_id)
        if trip.status != TaxiTrip.Status.ACCEPTED:
            raise TaxiError("Este viaje no está listo para recoger.", "INVALID_STATUS")
        now = timezone.now()
        if trip.pin_locked_until and trip.pin_locked_until > now:
            raise TaxiError("Demasiados intentos. Espera cinco minutos.", "PIN_LOCKED")
        if trip.pin_locked_until:
            trip.pin_failures, trip.pin_locked_until = 0, None
        if not trip.pickup_pin or not constant_time_compare(trip.pickup_pin, pin):
            trip.pin_failures += 1
            if trip.pin_failures >= 5:
                trip.pin_locked_until = now + timedelta(minutes=5)
                trip.pin_failures = 0
            trip.save(update_fields=["pin_failures", "pin_locked_until"])
            failure = TaxiError("El PIN no es correcto.", "INVALID_PIN")
        else:
            trip.status, trip.picked_up_at = TaxiTrip.Status.PICKED_UP, now
            trip.pickup_pin = ""
            trip.pin_failures, trip.pin_locked_until = 0, None
            trip.save(update_fields=["status", "picked_up_at", "pickup_pin", "pin_failures", "pin_locked_until"])
    if failure:
        raise failure
    return trip


def mark_arrived(driver, trip_id):
    with transaction.atomic():
        trip = _driver_trip(driver, trip_id)
        if trip.status != TaxiTrip.Status.ACCEPTED:
            raise TaxiError("El viaje ya no está esperando al pasajero.", "INVALID_STATUS")
        if trip.arrived_at is None:
            trip.arrived_at = timezone.now()
            trip.save(update_fields=["arrived_at"])
    return trip


def _request_started_cancellation(trip, requester, reason=""):
    if trip.cancellation_requested_by:
        raise TaxiError("Ya hay una solicitud de cancelación pendiente.", "CANCELLATION_PENDING")
    trip.cancellation_requested_by = requester
    trip.cancellation_reason = reason
    trip.save(update_fields=["cancellation_requested_by", "cancellation_reason"])


def respond_cancellation(trip, responder, accept):
    if trip.status != TaxiTrip.Status.PICKED_UP or not trip.cancellation_requested_by:
        raise TaxiError("No hay una cancelación pendiente.", "INVALID_STATUS")
    if trip.cancellation_requested_by == responder:
        raise TaxiError("La otra persona debe responder la solicitud.", "FORBIDDEN")
    trip.cancellation_requested_by = ""
    if accept:
        _restore_seats(trip)
        trip.status, trip.finished_at = TaxiTrip.Status.CANCELLED, timezone.now()
        trip.save(update_fields=["status", "finished_at", "cancellation_requested_by"])
    else:
        trip.cancellation_reason = ""
        trip.save(update_fields=["cancellation_requested_by", "cancellation_reason"])


def customer_respond_cancellation(customer, trip_id, accept):
    with transaction.atomic():
        trip = TaxiTrip.objects.select_for_update().filter(pk=trip_id, customer=customer).first()
        if trip is None:
            raise TaxiError("Viaje no encontrado.", "NOT_FOUND")
        respond_cancellation(trip, "CUSTOMER", accept)
    return trip


def driver_respond_cancellation(driver, trip_id, accept):
    with transaction.atomic():
        trip = _driver_trip(driver, trip_id)
        respond_cancellation(trip, "DRIVER", accept)
    return trip


def complete_trip(driver, trip_id):
    with transaction.atomic():
        trip = _driver_trip(driver, trip_id)
        if trip.status != TaxiTrip.Status.PICKED_UP:
            raise TaxiError("Primero marca que recogiste al pasajero.", "INVALID_STATUS")
        _restore_seats(trip)
        trip.status, trip.finished_at = TaxiTrip.Status.COMPLETED, timezone.now()
        trip.cancellation_requested_by = ""
        trip.save(update_fields=["status", "finished_at", "cancellation_requested_by"])
    return trip


def release_trip(driver, trip_id, reason):
    """Release an unstarted trip or request mutual cancellation after pickup."""
    reason = (reason or "").strip()
    if not reason or len(reason) > 255:
        raise TaxiError("Indica el motivo de la cancelación (máximo 255 caracteres).", "BAD_USER_INPUT")
    with transaction.atomic():
        trip = _driver_trip(driver, trip_id)
        if trip.status not in (TaxiTrip.Status.ACCEPTED, TaxiTrip.Status.PICKED_UP):
            raise TaxiError("Este viaje ya no se puede cancelar.", "INVALID_STATUS")
        if trip.status == TaxiTrip.Status.PICKED_UP:
            _request_started_cancellation(trip, "DRIVER", reason)
            return trip
        _restore_seats(trip)
        now = timezone.now()
        trip.cancellation_reason = reason
        trip.offers.filter(driver=driver).update(status=TaxiOffer.Status.CANCELLED, responded_at=now)
        trip.driver, trip.status, trip.accepted_at = None, TaxiTrip.Status.SEARCHING, None
        trip.pickup_pin = ""
        trip.arrived_at = None
        trip.seats_reserved = 0
        trip.save(update_fields=["driver", "status", "accepted_at", "arrived_at", "pickup_pin", "seats_reserved",
                                 "cancellation_reason"])
        _offer_next_driver(trip, TaxiConfiguration.load(), now)
    return trip


def cancel_trip(customer, trip_id):
    with transaction.atomic():
        trip = TaxiTrip.objects.select_for_update().filter(pk=trip_id, customer=customer).first()
        if trip is None:
            raise TaxiError("Viaje no encontrado.", "NOT_FOUND")
        if trip.status == TaxiTrip.Status.PICKED_UP:
            _request_started_cancellation(trip, "CUSTOMER")
            return trip
        if trip.status not in (TaxiTrip.Status.SEARCHING, TaxiTrip.Status.ACCEPTED):
            return trip
        now = timezone.now()
        if trip.status == TaxiTrip.Status.ACCEPTED:
            _restore_seats(trip)
        _cancel_pending_offers(trip, now)
        trip.status, trip.finished_at = TaxiTrip.Status.CANCELLED, now
        trip.save(update_fields=["status", "finished_at"])
    return trip


def set_seats_free(driver, seats):
    with transaction.atomic():
        locked = TaxiDriver.objects.select_for_update().get(pk=driver.pk)
        if locked.trips.filter(
            status__in=[TaxiTrip.Status.ACCEPTED, TaxiTrip.Status.PICKED_UP],
            ride_mode=TaxiTrip.RideMode.PRIVATE,
        ).exists():
            raise TaxiError("No puedes cambiar los asientos durante un viaje privado.", "PRIVATE_TRIP_ACTIVE")
        if not 0 <= seats <= locked.seats_total:
            raise TaxiError(f"Los asientos libres deben estar entre 0 y {locked.seats_total}.", "BAD_USER_INPUT")
        reserved = locked.trips.filter(
            status__in=[TaxiTrip.Status.ACCEPTED, TaxiTrip.Status.PICKED_UP]
        ).aggregate(total=Sum(Case(
            When(seats_reserved=0, then=F("passengers")),
            default=F("seats_reserved"), output_field=IntegerField(),
        )))["total"] or 0
        if seats > locked.seats_total - reserved:
            raise TaxiError("No puedes liberar asientos de viajes activos.", "SEATS_RESERVED")
        locked.seats_free = seats
        locked.save(update_fields=["seats_free"])
    return locked
