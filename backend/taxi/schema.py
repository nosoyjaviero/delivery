import graphene
from datetime import timedelta
from django.contrib.auth.hashers import make_password
from django.core.validators import validate_email
from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.db.models import Sum
from django.utils import timezone
from graphql import GraphQLError

from accounts.models import DemoAccount
from catalog.models import RiderProfile

from . import geometry, services
from .models import TaxiConfiguration, TaxiDriver, TaxiFare, TaxiOffer, TaxiPlace, TaxiRoadSegment, TaxiTrip, TaxiVehicleType

CURRENCY = "CRC"


def _fail(error):
    raise GraphQLError(str(error), extensions={"code": error.code}) from error


def _customer(info):
    from accounts.schema import _account_from_request

    account = _account_from_request(info.context)
    if not account or account.role != DemoAccount.Role.CUSTOMER:
        raise GraphQLError("Inicia sesión para pedir un taxi.", extensions={"code": "UNAUTHENTICATED"})
    return account


def _driver(info):
    from catalog.schema import _authenticated_rider

    profile = _authenticated_rider(info)
    driver = getattr(profile, "taxi_driver", None)
    if driver is None:
        raise GraphQLError("Esta cuenta no es de taxista.", extensions={"code": "FORBIDDEN"})
    return driver


def _admin(info):
    from catalog.schema import _require_admin

    return _require_admin(info)


def _float(value):
    return float(value) if value is not None else None


# --------------------------------------------------------------------------
# Types
# --------------------------------------------------------------------------

class TaxiPlaceType(graphene.ObjectType):
    id = graphene.ID()
    name = graphene.String()
    latitude = graphene.Float()
    longitude = graphene.Float()
    radius_km = graphene.Float(name="radiusKm")
    is_active = graphene.Boolean(name="isActive")

class TaxiVehicleTypeType(graphene.ObjectType):
    id = graphene.ID()
    name = graphene.String()
    is_active = graphene.Boolean(name="isActive")


class TaxiFareType(graphene.ObjectType):
    id = graphene.ID()
    origin_id = graphene.ID(name="originId")
    origin_name = graphene.String(name="originName")
    destination_id = graphene.ID(name="destinationId")
    destination_name = graphene.String(name="destinationName")
    price = graphene.Float()
    is_active = graphene.Boolean(name="isActive")


class TaxiConfigurationType(graphene.ObjectType):
    base_fare = graphene.Float(name="baseFare")
    base_radius_km = graphene.Float(name="baseRadiusKm")
    base_center_latitude = graphene.Float(name="baseCenterLatitude")
    base_center_longitude = graphene.Float(name="baseCenterLongitude")
    far_fare = graphene.Float(name="farFare")
    max_trip_km = graphene.Float(name="maxTripKm")
    max_passengers = graphene.Int(name="maxPassengers")
    search_radius_km = graphene.Float(name="searchRadiusKm")
    offer_timeout_seconds = graphene.Int(name="offerTimeoutSeconds")
    location_max_age_minutes = graphene.Int(name="locationMaxAgeMinutes")
    currency = graphene.String()

class TaxiMapPointType(graphene.ObjectType):
    lat = graphene.Float()
    lng = graphene.Float()


class TaxiRoadSegmentType(graphene.ObjectType):
    id = graphene.ID()
    name = graphene.String()
    path = graphene.List(TaxiMapPointType)
    corridor = graphene.List(TaxiMapPointType)
    forward_price = graphene.Float(name="forwardPrice")
    reverse_price = graphene.Float(name="reversePrice")
    is_active = graphene.Boolean(name="isActive")


class TaxiNearbyType(graphene.ObjectType):
    id = graphene.ID()
    latitude = graphene.Float()
    longitude = graphene.Float()
    seats_free = graphene.Int(name="seatsFree")
    vehicle_description = graphene.String(name="vehicleDescription")
    distance_km = graphene.Float(name="distanceKm")

class TaxiAlternativeType(graphene.ObjectType):
    vehicle_type_id = graphene.ID(name="vehicleTypeId")
    vehicle_type_name = graphene.String(name="vehicleTypeName")
    ride_mode = graphene.String(name="rideMode")


class TaxiQuoteType(graphene.ObjectType):
    fare_per_passenger = graphene.Float(name="farePerPassenger")
    total_fare = graphene.Float(name="totalFare")
    passengers = graphene.Int()
    source = graphene.String()
    is_estimated = graphene.Boolean(name="isEstimated")
    origin_place = graphene.String(name="originPlace")
    destination_place = graphene.String(name="destinationPlace")
    distance_km = graphene.Float(name="distanceKm")
    currency = graphene.String()
    commission = graphene.Float()


class TaxiTripDriverType(graphene.ObjectType):
    name = graphene.String()
    phone = graphene.String()
    vehicle_plate = graphene.String(name="vehiclePlate")
    vehicle_description = graphene.String(name="vehicleDescription")
    latitude = graphene.Float()
    longitude = graphene.Float()
    location_updated_at = graphene.String(name="locationUpdatedAt")


class TaxiTripType(graphene.ObjectType):
    id = graphene.ID()
    status = graphene.String()
    passengers = graphene.Int()
    ride_mode = graphene.String(name="rideMode")
    seats_reserved = graphene.Int(name="seatsReserved")
    wheelchair_accessible = graphene.Boolean(name="wheelchairAccessible")
    vehicle_type_id = graphene.ID(name="vehicleTypeId")
    pickup_latitude = graphene.Float(name="pickupLatitude")
    pickup_longitude = graphene.Float(name="pickupLongitude")
    pickup_address = graphene.String(name="pickupAddress")
    dropoff_latitude = graphene.Float(name="dropoffLatitude")
    dropoff_longitude = graphene.Float(name="dropoffLongitude")
    dropoff_address = graphene.String(name="dropoffAddress")
    origin_place = graphene.String(name="originPlace")
    destination_place = graphene.String(name="destinationPlace")
    distance_km = graphene.Float(name="distanceKm")
    fare_per_passenger = graphene.Float(name="farePerPassenger")
    total_fare = graphene.Float(name="totalFare")
    fare_source = graphene.String(name="fareSource")
    is_estimated = graphene.Boolean(name="isEstimated")
    payment_method = graphene.String(name="paymentMethod")
    commission = graphene.Float()
    currency = graphene.String()
    notes = graphene.String()
    created_at = graphene.String(name="createdAt")
    accepted_at = graphene.String(name="acceptedAt")
    arrived_at = graphene.String(name="arrivedAt")
    cancellation_requested_by = graphene.String(name="cancellationRequestedBy")
    cancellation_reason = graphene.String(name="cancellationReason")
    picked_up_at = graphene.String(name="pickedUpAt")
    finished_at = graphene.String(name="finishedAt")
    pickup_pin = graphene.String(name="pickupPin")
    offer_expires_at = graphene.String(name="offerExpiresAt")
    customer_name = graphene.String(name="customerName")
    customer_phone = graphene.String(name="customerPhone")
    driver = graphene.Field(TaxiTripDriverType)


class TaxiOfferType(graphene.ObjectType):
    trip_id = graphene.ID(name="tripId")
    expires_at = graphene.String(name="expiresAt")
    seconds_left = graphene.Int(name="secondsLeft")
    distance_km = graphene.Float(name="distanceKm")
    trip = graphene.Field(TaxiTripType)


class TaxiDriverStateType(graphene.ObjectType):
    is_taxi_driver = graphene.Boolean(name="isTaxiDriver")
    available = graphene.Boolean()
    seats_total = graphene.Int(name="seatsTotal")
    seats_free = graphene.Int(name="seatsFree")
    vehicle_plate = graphene.String(name="vehiclePlate")
    vehicle_description = graphene.String(name="vehicleDescription")
    vehicle_type_id = graphene.ID(name="vehicleTypeId")
    wheelchair_accessible = graphene.Boolean(name="wheelchairAccessible")
    offers_shared = graphene.Boolean(name="offersShared")
    offers_private = graphene.Boolean(name="offersPrivate")
    latitude = graphene.Float()
    longitude = graphene.Float()
    offer = graphene.Field(TaxiOfferType)
    active_trips = graphene.List(TaxiTripType, name="activeTrips")
    completed_trips = graphene.List(TaxiTripType, name="completedTrips")
    taxi_earnings = graphene.Float(name="taxiEarnings")


class TaxiDriverAdminType(graphene.ObjectType):
    id = graphene.ID()
    name = graphene.String()
    identifier = graphene.String()
    phone = graphene.String()
    is_active = graphene.Boolean(name="isActive")
    available = graphene.Boolean()
    vehicle_plate = graphene.String(name="vehiclePlate")
    vehicle_description = graphene.String(name="vehicleDescription")
    vehicle_type_id = graphene.ID(name="vehicleTypeId")
    wheelchair_accessible = graphene.Boolean(name="wheelchairAccessible")
    offers_shared = graphene.Boolean(name="offersShared")
    offers_private = graphene.Boolean(name="offersPrivate")
    seats_total = graphene.Int(name="seatsTotal")
    seats_free = graphene.Int(name="seatsFree")
    latitude = graphene.Float()
    longitude = graphene.Float()


class TaxiAdminOverviewType(graphene.ObjectType):
    configuration = graphene.Field(TaxiConfigurationType)
    places = graphene.List(TaxiPlaceType)
    fares = graphene.List(TaxiFareType)
    road_segments = graphene.List(TaxiRoadSegmentType, name="roadSegments")
    drivers = graphene.List(TaxiDriverAdminType)
    vehicle_types = graphene.List(TaxiVehicleTypeType, name="vehicleTypes")


# --------------------------------------------------------------------------
# Payloads
# --------------------------------------------------------------------------

def _iso(value):
    return value.isoformat() if value else None


def _place_payload(place):
    return {
        "id": str(place.pk), "name": place.name, "latitude": float(place.latitude),
        "longitude": float(place.longitude), "radius_km": float(place.radius_km),
        "is_active": place.is_active,
    }


def _fare_payload(fare):
    return {
        "id": str(fare.pk), "origin_id": str(fare.origin_id), "origin_name": fare.origin.name,
        "destination_id": str(fare.destination_id), "destination_name": fare.destination.name,
        "price": float(fare.price), "is_active": fare.is_active,
    }


def _configuration_payload(configuration):
    return {
        "base_fare": float(configuration.base_fare), "base_radius_km": float(configuration.base_radius_km),
        "base_center_latitude": _float(configuration.base_center_latitude),
        "base_center_longitude": _float(configuration.base_center_longitude),
        "far_fare": float(configuration.far_fare), "max_trip_km": float(configuration.max_trip_km),
        "max_passengers": configuration.max_passengers,
        "search_radius_km": float(configuration.search_radius_km),
        "offer_timeout_seconds": configuration.offer_timeout_seconds,
        "location_max_age_minutes": configuration.location_max_age_minutes,
        "currency": CURRENCY,
    }


def _driver_admin_payload(driver):
    rider = driver.rider
    return {
        "id": str(rider.account_id), "name": rider.account.name, "identifier": rider.account.identifier,
        "phone": rider.account.phone, "is_active": rider.account.is_active,
        "available": rider.is_available, "vehicle_plate": driver.vehicle_plate,
        "vehicle_description": driver.vehicle_description, "seats_total": driver.seats_total,
        "vehicle_type_id": str(driver.vehicle_type_id) if driver.vehicle_type_id else None,
        "wheelchair_accessible": driver.wheelchair_accessible,
        "offers_shared": driver.offers_shared, "offers_private": driver.offers_private,
        "seats_free": driver.seats_free, "latitude": _float(rider.latitude),
        "longitude": _float(rider.longitude),
    }


def _trip_payload(trip, viewer="customer", offer=None):
    """viewer: customer | offered (driver deciding) | assigned (driver) ."""
    payload = {
        "id": str(trip.pk), "status": trip.status, "passengers": trip.passengers,
        "seats_reserved": trip.seats_reserved or trip.passengers,
        "vehicle_type_id": str(trip.vehicle_type_id) if trip.vehicle_type_id else None,
        "wheelchair_accessible": trip.wheelchair_accessible, "ride_mode": trip.ride_mode,
        "pickup_latitude": float(trip.pickup_latitude), "pickup_longitude": float(trip.pickup_longitude),
        "pickup_address": trip.pickup_address,
        "dropoff_latitude": float(trip.dropoff_latitude), "dropoff_longitude": float(trip.dropoff_longitude),
        "dropoff_address": trip.dropoff_address, "origin_place": trip.origin_place,
        "destination_place": trip.destination_place, "distance_km": float(trip.distance_km),
        "fare_per_passenger": float(trip.fare_per_passenger), "total_fare": float(trip.total_fare),
        "fare_source": trip.fare_source, "is_estimated": trip.is_estimated,
        "payment_method": trip.payment_method, "commission": 0.0, "currency": CURRENCY,
        "notes": trip.notes, "created_at": _iso(trip.created_at), "accepted_at": _iso(trip.accepted_at),
        "arrived_at": _iso(trip.arrived_at),
        "cancellation_requested_by": trip.cancellation_requested_by or None,
        "cancellation_reason": trip.cancellation_reason if trip.cancellation_requested_by else None,
        "picked_up_at": _iso(trip.picked_up_at), "finished_at": _iso(trip.finished_at),
        "pickup_pin": trip.pickup_pin if viewer == "customer" and trip.status == TaxiTrip.Status.ACCEPTED else None,
        "offer_expires_at": _iso(offer.expires_at) if offer else None,
        "customer_name": None, "customer_phone": None, "driver": None,
    }
    if viewer == "offered":
        payload["customer_name"] = (trip.customer.name or "").split(" ")[0] or None
    elif viewer == "assigned":
        payload["customer_name"] = trip.customer.name
        payload["customer_phone"] = trip.customer.phone
    if viewer == "customer" and trip.driver_id and trip.status in (
        TaxiTrip.Status.ACCEPTED, TaxiTrip.Status.PICKED_UP, TaxiTrip.Status.COMPLETED
    ):
        driver = trip.driver
        rider = driver.rider
        payload["driver"] = {
            "name": rider.account.name, "phone": rider.account.phone,
            "vehicle_plate": driver.vehicle_plate, "vehicle_description": driver.vehicle_description,
            "latitude": _float(rider.latitude), "longitude": _float(rider.longitude),
            "location_updated_at": _iso(rider.updated_at),
        }
    if viewer == "customer" and trip.status == TaxiTrip.Status.SEARCHING:
        pending = trip.offers.filter(status=TaxiOffer.Status.PENDING).first()
        payload["offer_expires_at"] = _iso(pending.expires_at) if pending else None
    return payload


def _driver_state(driver):
    rider = driver.rider
    now = timezone.now()
    offer = (
        TaxiOffer.objects.select_related("trip__customer")
        .filter(driver=driver, status=TaxiOffer.Status.PENDING, expires_at__gt=now,
                trip__status=TaxiTrip.Status.SEARCHING)
        .first()
    )
    active = TaxiTrip.objects.select_related("customer").filter(
        driver=driver, status__in=(TaxiTrip.Status.ACCEPTED, TaxiTrip.Status.PICKED_UP)
    ).order_by("accepted_at")
    completed = TaxiTrip.objects.select_related("customer").filter(
        driver=driver, status=TaxiTrip.Status.COMPLETED
    ).order_by("-finished_at")
    return {
        "is_taxi_driver": True, "available": rider.is_available, "seats_total": driver.seats_total,
        "seats_free": driver.seats_free, "vehicle_plate": driver.vehicle_plate,
        "vehicle_description": driver.vehicle_description, "latitude": _float(rider.latitude),
        "vehicle_type_id": str(driver.vehicle_type_id) if driver.vehicle_type_id else None,
        "wheelchair_accessible": driver.wheelchair_accessible,
        "offers_shared": driver.offers_shared, "offers_private": driver.offers_private,
        "longitude": _float(rider.longitude),
        "offer": {
            "trip_id": str(offer.trip_id), "expires_at": _iso(offer.expires_at),
            "seconds_left": max(0, int((offer.expires_at - now).total_seconds())),
            "distance_km": float(offer.distance_km), "trip": _trip_payload(offer.trip, "offered", offer),
        } if offer else None,
        "active_trips": [_trip_payload(trip, "assigned") for trip in active],
        "completed_trips": [_trip_payload(trip, "assigned") for trip in completed[:50]],
        "taxi_earnings": float(completed.aggregate(total=Sum("total_fare"))["total"] or 0),
    }


def _admin_overview():
    return {
        "configuration": _configuration_payload(TaxiConfiguration.load()),
        "places": [_place_payload(place) for place in TaxiPlace.objects.all()],
        "fares": [_fare_payload(fare) for fare in TaxiFare.objects.select_related("origin", "destination")],
        "road_segments": list(TaxiRoadSegment.objects.all()),
        "drivers": [
            _driver_admin_payload(driver)
            for driver in TaxiDriver.objects.select_related("rider__account").order_by("rider__account__name")
        ],
        "vehicle_types": list(TaxiVehicleType.objects.values("id", "name", "is_active")),
    }


def _run(function, *args, **kwargs):
    try:
        return function(*args, **kwargs)
    except services.TaxiError as error:
        _fail(error)


# --------------------------------------------------------------------------
# Queries
# --------------------------------------------------------------------------

class TaxiQuery(graphene.ObjectType):
    taxi_vehicle_types = graphene.List(TaxiVehicleTypeType, name="taxiVehicleTypes")
    taxi_nearby = graphene.List(
        TaxiNearbyType, latitude=graphene.Float(required=True), longitude=graphene.Float(required=True),
        radius_km=graphene.Float(name="radiusKm"), passengers=graphene.Int(),
        vehicle_type_id=graphene.ID(name="vehicleTypeId"),
        wheelchair_accessible=graphene.Boolean(name="wheelchairAccessible"),
        ride_mode=graphene.String(name="rideMode"),
    )
    taxi_quote = graphene.Field(
        TaxiQuoteType,
        pickup_latitude=graphene.Float(required=True, name="pickupLatitude"),
        pickup_longitude=graphene.Float(required=True, name="pickupLongitude"),
        dropoff_latitude=graphene.Float(required=True, name="dropoffLatitude"),
        dropoff_longitude=graphene.Float(required=True, name="dropoffLongitude"),
        passengers=graphene.Int(),
    )
    taxi_places = graphene.List(TaxiPlaceType, name="taxiPlaces")
    taxi_configuration = graphene.Field(TaxiConfigurationType, name="taxiConfiguration")
    taxi_trip = graphene.Field(TaxiTripType, id=graphene.ID(required=True), name="taxiTrip")
    my_taxi_trip = graphene.Field(TaxiTripType, name="myTaxiTrip")
    my_taxi_history = graphene.List(TaxiTripType, name="myTaxiHistory")
    taxi_driver_state = graphene.Field(TaxiDriverStateType, name="taxiDriverState")
    taxi_admin_overview = graphene.Field(TaxiAdminOverviewType, name="taxiAdminOverview")
    taxi_alternatives = graphene.List(TaxiAlternativeType, id=graphene.ID(required=True), name="taxiAlternatives")

    @staticmethod
    def resolve_taxi_vehicle_types(_root, _info):
        return TaxiVehicleType.objects.filter(is_active=True)

    @staticmethod
    def resolve_taxi_alternatives(_root, info, id):
        customer = _customer(info)
        trip = TaxiTrip.objects.filter(pk=id, customer=customer, status=TaxiTrip.Status.NO_DRIVERS).first() if _is_uuid(id) else None
        if trip is None:
            raise GraphQLError("Viaje no encontrado.", extensions={"code": "NOT_FOUND"})
        configuration = TaxiConfiguration.load()
        alternatives = []
        types = [(None, None)] + list(TaxiVehicleType.objects.filter(is_active=True).values_list("pk", "name"))
        for type_id, name in types:
            for mode in TaxiTrip.RideMode.values:
                if type_id == trip.vehicle_type_id and mode == trip.ride_mode:
                    continue
                available = services.available_drivers(
                    configuration, trip.pickup_latitude, trip.pickup_longitude, trip.passengers,
                    vehicle_type_id=type_id, wheelchair_accessible=trip.wheelchair_accessible,
                    ride_mode=mode,
                )
                if available:
                    alternatives.append({"vehicle_type_id": type_id, "vehicle_type_name": name, "ride_mode": mode})
        return alternatives

    @staticmethod
    def resolve_taxi_nearby(_root, _info, latitude, longitude, radius_km=None, passengers=None,
                            vehicle_type_id=None, wheelchair_accessible=False, ride_mode=None):
        configuration = TaxiConfiguration.load()
        if passengers is None:
            passengers = 1
        if not 1 <= passengers <= configuration.max_passengers:
            _bad_input("Selecciona una cantidad válida de pasajeros.")
        if ride_mode is not None and ride_mode not in TaxiTrip.RideMode.values:
            _bad_input("La modalidad de viaje no es válida.")
        if vehicle_type_id is not None:
            if not str(vehicle_type_id).isdigit() or not TaxiVehicleType.objects.filter(
                pk=vehicle_type_id, is_active=True
            ).exists():
                _bad_input("Selecciona un tipo de vehículo válido.")
        radius = min(max(radius_km, 0.5), 50) if radius_km is not None else float(configuration.search_radius_km)
        configuration.search_radius_km = radius
        ranked = services.available_drivers(
            configuration, latitude, longitude, passengers=passengers,
            vehicle_type_id=vehicle_type_id, wheelchair_accessible=bool(wheelchair_accessible),
            ride_mode=ride_mode,
        )
        return [
            {
                "id": str(driver.pk), "latitude": float(driver.rider.latitude),
                "longitude": float(driver.rider.longitude), "seats_free": driver.seats_free,
                "vehicle_description": driver.vehicle_description, "distance_km": round(gap, 2),
            }
            for gap, driver in ranked
        ]

    @staticmethod
    def resolve_taxi_quote(_root, _info, pickup_latitude, pickup_longitude, dropoff_latitude,
                           dropoff_longitude, passengers=1):
        pickup = _run(services.point, pickup_latitude, pickup_longitude, "recogida")
        dropoff = _run(services.point, dropoff_latitude, dropoff_longitude, "destino")
        quote = _run(services.quote_fare, pickup, dropoff, passengers or 1)
        return {
            "fare_per_passenger": float(quote["fare_per_passenger"]), "total_fare": float(quote["total_fare"]),
            "passengers": quote["passengers"], "source": quote["source"], "is_estimated": quote["is_estimated"],
            "origin_place": quote["origin_place"], "destination_place": quote["destination_place"],
            "distance_km": float(quote["distance_km"]), "currency": CURRENCY, "commission": 0.0,
        }

    @staticmethod
    def resolve_taxi_places(_root, _info):
        return [_place_payload(place) for place in TaxiPlace.objects.filter(is_active=True)]

    @staticmethod
    def resolve_taxi_configuration(_root, _info):
        return _configuration_payload(TaxiConfiguration.load())

    @staticmethod
    def resolve_taxi_trip(_root, info, id):
        customer = _customer(info)
        trip = TaxiTrip.objects.filter(pk=id, customer=customer).first() if _is_uuid(id) else None
        if trip is None:
            raise GraphQLError("Viaje no encontrado.", extensions={"code": "NOT_FOUND"})
        trip = services.advance_trip(trip.pk)
        trip = TaxiTrip.objects.select_related("customer", "driver__rider__account").get(pk=trip.pk)
        return _trip_payload(trip)

    @staticmethod
    def resolve_my_taxi_trip(_root, info):
        customer = _customer(info)
        trip = TaxiTrip.objects.filter(customer=customer).first()
        if trip is None:
            return None
        trip = services.advance_trip(trip.pk)
        trip = TaxiTrip.objects.select_related("customer", "driver__rider__account").get(pk=trip.pk)
        recent = timezone.now() - timedelta(hours=1)
        if trip.status not in TaxiTrip.ACTIVE_STATUSES and (trip.finished_at or trip.created_at) < recent:
            return None
        return _trip_payload(trip)

    @staticmethod
    def resolve_my_taxi_history(_root, info):
        customer = _customer(info)
        trips = TaxiTrip.objects.select_related("customer", "driver__rider__account").filter(
            customer=customer, status=TaxiTrip.Status.COMPLETED
        ).order_by("-finished_at")[:50]
        return [_trip_payload(trip) for trip in trips]

    @staticmethod
    def resolve_taxi_driver_state(_root, info):
        from catalog.schema import _authenticated_rider

        profile = _authenticated_rider(info)
        driver = getattr(profile, "taxi_driver", None)
        if driver is None:
            return {"is_taxi_driver": False, "available": profile.is_available, "active_trips": []}
        return _driver_state(TaxiDriver.objects.select_related("rider__account").get(pk=driver.pk))

    @staticmethod
    def resolve_taxi_admin_overview(_root, info):
        _admin(info)
        return _admin_overview()


def _is_uuid(value):
    import uuid

    try:
        uuid.UUID(str(value))
        return True
    except ValueError:
        return False


# --------------------------------------------------------------------------
# Customer mutations
# --------------------------------------------------------------------------

class RequestTaxi(graphene.Mutation):
    class Arguments:
        pickup_latitude = graphene.Float(required=True, name="pickupLatitude")
        pickup_longitude = graphene.Float(required=True, name="pickupLongitude")
        pickup_address = graphene.String(name="pickupAddress")
        dropoff_latitude = graphene.Float(required=True, name="dropoffLatitude")
        dropoff_longitude = graphene.Float(required=True, name="dropoffLongitude")
        dropoff_address = graphene.String(name="dropoffAddress")
        passengers = graphene.Int()
        payment_method = graphene.String(name="paymentMethod")
        notes = graphene.String()
        vehicle_type_id = graphene.ID(name="vehicleTypeId")
        wheelchair_accessible = graphene.Boolean(name="wheelchairAccessible")
        ride_mode = graphene.String(name="rideMode")

    Output = TaxiTripType

    @staticmethod
    def mutate(_root, info, pickup_latitude, pickup_longitude, dropoff_latitude, dropoff_longitude,
               pickup_address="", dropoff_address="", passengers=1, payment_method="CASH", notes="",
               vehicle_type_id=None, wheelchair_accessible=False, ride_mode="SHARED"):
        customer = _customer(info)
        vehicle_type = None
        if vehicle_type_id is not None:
            if not str(vehicle_type_id).isdigit():
                _bad_input("Selecciona un tipo de vehículo válido.")
            vehicle_type = TaxiVehicleType.objects.filter(pk=vehicle_type_id, is_active=True).first()
            if vehicle_type is None:
                _bad_input("El tipo de vehículo ya no está disponible.")
        pickup = _run(services.point, pickup_latitude, pickup_longitude, "recogida")
        dropoff = _run(services.point, dropoff_latitude, dropoff_longitude, "destino")
        trip = _run(
            services.request_trip, customer, pickup, dropoff, passengers or 1,
            payment_method or "CASH", pickup_address, dropoff_address, notes,
            vehicle_type, bool(wheelchair_accessible), ride_mode or "SHARED",
        )
        trip = TaxiTrip.objects.select_related("customer", "driver__rider__account").get(pk=trip.pk)
        return _trip_payload(trip)


class CancelTaxiTrip(graphene.Mutation):
    class Arguments:
        id = graphene.ID(required=True)

    Output = TaxiTripType

    @staticmethod
    def mutate(_root, info, id):
        customer = _customer(info)
        if not _is_uuid(id):
            raise GraphQLError("Viaje no encontrado.", extensions={"code": "NOT_FOUND"})
        trip = _run(services.cancel_trip, customer, id)
        trip = TaxiTrip.objects.select_related("customer", "driver__rider__account").get(pk=trip.pk)
        return _trip_payload(trip)


class CustomerRespondTaxiCancellation(graphene.Mutation):
    class Arguments:
        id = graphene.ID(required=True)
        accept = graphene.Boolean(required=True)

    Output = TaxiTripType

    @staticmethod
    def mutate(_root, info, id, accept):
        customer = _customer(info)
        if not _is_uuid(id):
            raise GraphQLError("Viaje no encontrado.", extensions={"code": "NOT_FOUND"})
        trip = _run(services.customer_respond_cancellation, customer, id, accept)
        trip = TaxiTrip.objects.select_related("customer", "driver__rider__account").get(pk=trip.pk)
        return _trip_payload(trip)


# --------------------------------------------------------------------------
# Driver mutations
# --------------------------------------------------------------------------

def _driver_action(info, function, *args):
    driver = _driver(info)
    _run(function, driver, *args)
    return _driver_state(TaxiDriver.objects.select_related("rider__account").get(pk=driver.pk))


def _trip_id(value):
    if not _is_uuid(value):
        raise GraphQLError("Viaje no encontrado.", extensions={"code": "NOT_FOUND"})
    return value


class TaxiRespondOffer(graphene.Mutation):
    class Arguments:
        trip_id = graphene.ID(required=True, name="tripId")
        accept = graphene.Boolean(required=True)

    Output = TaxiDriverStateType

    @staticmethod
    def mutate(_root, info, trip_id, accept):
        return _driver_action(info, services.respond_offer, _trip_id(trip_id), accept)


class TaxiMarkPickedUp(graphene.Mutation):
    class Arguments:
        trip_id = graphene.ID(required=True, name="tripId")
        pin = graphene.String(required=True)

    Output = TaxiDriverStateType

    @staticmethod
    def mutate(_root, info, trip_id, pin):
        return _driver_action(info, services.mark_picked_up, _trip_id(trip_id), pin)


class TaxiMarkArrived(graphene.Mutation):
    class Arguments:
        trip_id = graphene.ID(required=True, name="tripId")

    Output = TaxiDriverStateType

    @staticmethod
    def mutate(_root, info, trip_id):
        return _driver_action(info, services.mark_arrived, _trip_id(trip_id))


class DriverRespondTaxiCancellation(graphene.Mutation):
    class Arguments:
        trip_id = graphene.ID(required=True, name="tripId")
        accept = graphene.Boolean(required=True)

    Output = TaxiDriverStateType

    @staticmethod
    def mutate(_root, info, trip_id, accept):
        return _driver_action(info, services.driver_respond_cancellation, _trip_id(trip_id), accept)


class TaxiCompleteTrip(graphene.Mutation):
    class Arguments:
        trip_id = graphene.ID(required=True, name="tripId")

    Output = TaxiDriverStateType

    @staticmethod
    def mutate(_root, info, trip_id):
        return _driver_action(info, services.complete_trip, _trip_id(trip_id))


class TaxiReleaseTrip(graphene.Mutation):
    class Arguments:
        trip_id = graphene.ID(required=True, name="tripId")
        reason = graphene.String(required=True)

    Output = TaxiDriverStateType

    @staticmethod
    def mutate(_root, info, trip_id, reason):
        return _driver_action(info, services.release_trip, _trip_id(trip_id), reason)


class TaxiSetSeats(graphene.Mutation):
    class Arguments:
        seats_free = graphene.Int(required=True, name="seatsFree")

    Output = TaxiDriverStateType

    @staticmethod
    def mutate(_root, info, seats_free):
        return _driver_action(info, services.set_seats_free, seats_free)


# --------------------------------------------------------------------------
# Admin mutations
# --------------------------------------------------------------------------

def _bad_input(message):
    raise GraphQLError(message, extensions={"code": "BAD_USER_INPUT"})


def _money(value, label, minimum=1, maximum=99999):
    from decimal import Decimal, InvalidOperation

    minimum = Decimal(str(minimum))
    maximum = Decimal(str(maximum))
    try:
        amount = Decimal(str(value))
    except (InvalidOperation, ValueError):
        _bad_input(f"{label} no es un monto válido.")
    if not amount.is_finite() or amount < minimum or amount > maximum:
        _bad_input(f"{label} debe estar entre {minimum.normalize():f} y {maximum.normalize():f}.")
    return amount.quantize(Decimal("0.01"))


class TaxiConfigurationInput(graphene.InputObjectType):
    base_fare = graphene.Float(required=True, name="baseFare")
    base_radius_km = graphene.Float(required=True, name="baseRadiusKm")
    far_fare = graphene.Float(required=True, name="farFare")
    max_trip_km = graphene.Float(required=True, name="maxTripKm")
    max_passengers = graphene.Int(required=True, name="maxPassengers")
    search_radius_km = graphene.Float(required=True, name="searchRadiusKm")
    offer_timeout_seconds = graphene.Int(required=True, name="offerTimeoutSeconds")
    location_max_age_minutes = graphene.Int(required=True, name="locationMaxAgeMinutes")


class SaveTaxiConfiguration(graphene.Mutation):
    class Arguments:
        input = TaxiConfigurationInput(required=True)

    Output = TaxiAdminOverviewType

    @staticmethod
    def mutate(_root, info, input):
        _admin(info)
        configuration = TaxiConfiguration.load()
        configuration.base_fare = _money(input.base_fare, "La tarifa base")
        configuration.far_fare = _money(input.far_fare, "La tarifa de viaje largo")
        configuration.base_radius_km = _money(input.base_radius_km, "El radio base", minimum="0.5", maximum="999.99")
        configuration.max_trip_km = _money(input.max_trip_km, "La distancia máxima", minimum="1", maximum="999.99")
        configuration.search_radius_km = _money(input.search_radius_km, "El radio de búsqueda", minimum="1", maximum="999.99")
        if not 1 <= input.max_passengers <= 12:
            _bad_input("Los pasajeros máximos deben estar entre 1 y 12.")
        if not 10 <= input.offer_timeout_seconds <= 120:
            _bad_input("El tiempo para aceptar debe estar entre 10 y 120 segundos.")
        if not 1 <= input.location_max_age_minutes <= 120:
            _bad_input("La antigüedad de ubicación debe estar entre 1 y 120 minutos.")
        configuration.max_passengers = input.max_passengers
        configuration.offer_timeout_seconds = input.offer_timeout_seconds
        configuration.location_max_age_minutes = input.location_max_age_minutes
        configuration.save()
        return _admin_overview()


class SaveTaxiBaseCenter(graphene.Mutation):
    class Arguments:
        latitude = graphene.Float()
        longitude = graphene.Float()

    Output = TaxiAdminOverviewType

    @staticmethod
    def mutate(_root, info, latitude=None, longitude=None):
        _admin(info)
        if (latitude is None) != (longitude is None):
            _bad_input("Selecciona el centro completo en el mapa.")
        if latitude is not None:
            latitude, longitude = _run(services.point, latitude, longitude, "el centro")
        configuration = TaxiConfiguration.load()
        configuration.base_center_latitude = latitude
        configuration.base_center_longitude = longitude
        configuration.save(update_fields=["base_center_latitude", "base_center_longitude"])
        return _admin_overview()


class TaxiMapPointInput(graphene.InputObjectType):
    lat = graphene.Float(required=True)
    lng = graphene.Float(required=True)


class SaveTaxiRoadSegment(graphene.Mutation):
    class Arguments:
        id = graphene.ID()
        name = graphene.String(required=True)
        path = graphene.List(graphene.NonNull(TaxiMapPointInput), required=True)
        corridor = graphene.List(graphene.NonNull(TaxiMapPointInput), required=True)
        forward_price = graphene.Float(name="forwardPrice")
        reverse_price = graphene.Float(name="reversePrice")
        is_active = graphene.Boolean(name="isActive")

    Output = TaxiAdminOverviewType

    @staticmethod
    def mutate(_root, info, name, path, corridor, id=None, forward_price=None, reverse_price=None, is_active=True):
        _admin(info)
        name = (name or "").strip()
        if not name or len(name) > 120:
            _bad_input("Escribe un nombre de hasta 120 caracteres.")
        try:
            road = geometry.validate_shape([dict(item) for item in path])
            area = geometry.validate_shape([dict(item) for item in corridor], polygon=True)
        except ValueError as error:
            _bad_input(str(error))
        if not geometry.covers_path(area, road):
            _bad_input("La zona dibujada debe rodear toda la carretera del tramo.")
        if forward_price is None and reverse_price is None:
            _bad_input("Configura la tarifa de al menos un sentido.")
        if id is not None and (not str(id).isdigit() or not TaxiRoadSegment.objects.filter(pk=id).exists()):
            raise GraphQLError("Tramo no encontrado.", extensions={"code": "NOT_FOUND"})
        segment = TaxiRoadSegment.objects.get(pk=id) if id is not None else TaxiRoadSegment()
        segment.name, segment.path, segment.corridor = name, road, area
        segment.forward_price = _money(forward_price, "La tarifa de ida") if forward_price is not None else None
        segment.reverse_price = _money(reverse_price, "La tarifa de vuelta") if reverse_price is not None else None
        segment.is_active = bool(is_active)
        segment.save()
        return _admin_overview()


class DeleteTaxiRoadSegment(graphene.Mutation):
    class Arguments:
        id = graphene.ID(required=True)

    Output = TaxiAdminOverviewType

    @staticmethod
    def mutate(_root, info, id):
        _admin(info)
        if not str(id).isdigit() or not TaxiRoadSegment.objects.filter(pk=id).exists():
            raise GraphQLError("Tramo no encontrado.", extensions={"code": "NOT_FOUND"})
        TaxiRoadSegment.objects.filter(pk=id).delete()
        return _admin_overview()


class SaveTaxiPlace(graphene.Mutation):
    class Arguments:
        id = graphene.ID()
        name = graphene.String(required=True)
        latitude = graphene.Float(required=True)
        longitude = graphene.Float(required=True)
        radius_km = graphene.Float(required=True, name="radiusKm")
        is_active = graphene.Boolean(name="isActive")

    Output = TaxiAdminOverviewType

    @staticmethod
    def mutate(_root, info, name, latitude, longitude, radius_km, id=None, is_active=True):
        _admin(info)
        name = (name or "").strip()[:120]
        if not name:
            _bad_input("El lugar necesita un nombre.")
        lat, lon = _run(services.point, latitude, longitude, "el lugar")
        radius = _money(radius_km, "El radio del lugar", minimum="0.1")
        try:
            with transaction.atomic():
                if id:
                    place = TaxiPlace.objects.filter(pk=id).first()
                    if place is None:
                        raise GraphQLError("Lugar no encontrado.", extensions={"code": "NOT_FOUND"})
                else:
                    place = TaxiPlace()
                place.name, place.latitude, place.longitude = name, lat, lon
                place.radius_km, place.is_active = radius, bool(is_active)
                place.save()
        except IntegrityError:
            _bad_input("Ya existe un lugar con ese nombre.")
        return _admin_overview()


class DeleteTaxiPlace(graphene.Mutation):
    class Arguments:
        id = graphene.ID(required=True)

    Output = TaxiAdminOverviewType

    @staticmethod
    def mutate(_root, info, id):
        _admin(info)
        TaxiPlace.objects.filter(pk=id).delete()
        return _admin_overview()


class SaveTaxiFare(graphene.Mutation):
    class Arguments:
        origin_id = graphene.ID(required=True, name="originId")
        destination_id = graphene.ID(required=True, name="destinationId")
        price = graphene.Float(required=True)
        is_active = graphene.Boolean(name="isActive")
        both_directions = graphene.Boolean(name="bothDirections")

    Output = TaxiAdminOverviewType

    @staticmethod
    def mutate(_root, info, origin_id, destination_id, price, is_active=True, both_directions=False):
        _admin(info)
        if str(origin_id) == str(destination_id):
            _bad_input("El origen y el destino deben ser distintos.")
        origin = TaxiPlace.objects.filter(pk=origin_id).first()
        destination = TaxiPlace.objects.filter(pk=destination_id).first()
        if origin is None or destination is None:
            _bad_input("Selecciona lugares válidos.")
        amount = _money(price, "La tarifa")
        pairs = [(origin, destination)] + ([(destination, origin)] if both_directions else [])
        with transaction.atomic():
            for start, end in pairs:
                TaxiFare.objects.update_or_create(
                    origin=start, destination=end,
                    defaults={"price": amount, "is_active": bool(is_active)},
                )
        return _admin_overview()


class DeleteTaxiFare(graphene.Mutation):
    class Arguments:
        id = graphene.ID(required=True)

    Output = TaxiAdminOverviewType

    @staticmethod
    def mutate(_root, info, id):
        _admin(info)
        TaxiFare.objects.filter(pk=id).delete()
        return _admin_overview()


class TaxiDriverInput(graphene.InputObjectType):
    name = graphene.String(required=True)
    identifier = graphene.String(required=True)
    password = graphene.String()
    phone = graphene.String()
    vehicle_plate = graphene.String(name="vehiclePlate")
    vehicle_description = graphene.String(name="vehicleDescription")
    seats_total = graphene.Int(required=True, name="seatsTotal")
    is_active = graphene.Boolean(name="isActive")
    vehicle_type_id = graphene.ID(name="vehicleTypeId")
    wheelchair_accessible = graphene.Boolean(name="wheelchairAccessible")
    offers_shared = graphene.Boolean(name="offersShared")
    offers_private = graphene.Boolean(name="offersPrivate")


def _update_driver_preferences(driver, vehicle_type_id, wheelchair_accessible, offers_shared, offers_private):
    if vehicle_type_id is not None:
        if not str(vehicle_type_id).isdigit():
            _bad_input("Selecciona un tipo de vehículo válido.")
        vehicle_type = TaxiVehicleType.objects.filter(pk=vehicle_type_id, is_active=True).first()
        if vehicle_type is None:
            _bad_input("El tipo de vehículo ya no está disponible.")
        driver.vehicle_type = vehicle_type
    if wheelchair_accessible is not None:
        driver.wheelchair_accessible = wheelchair_accessible
    if offers_shared is not None:
        driver.offers_shared = offers_shared
    if offers_private is not None:
        driver.offers_private = offers_private


class TaxiUpdatePreferences(graphene.Mutation):
    class Arguments:
        vehicle_type_id = graphene.ID(required=True, name="vehicleTypeId")
        wheelchair_accessible = graphene.Boolean(required=True, name="wheelchairAccessible")
        offers_shared = graphene.Boolean(required=True, name="offersShared")
        offers_private = graphene.Boolean(required=True, name="offersPrivate")

    Output = TaxiDriverStateType

    @staticmethod
    def mutate(_root, info, vehicle_type_id, wheelchair_accessible, offers_shared, offers_private):
        driver = _driver(info)
        with transaction.atomic():
            driver = TaxiDriver.objects.select_for_update().get(pk=driver.pk)
            _update_driver_preferences(driver, vehicle_type_id, wheelchair_accessible, offers_shared, offers_private)
            driver.save()
        return _driver_state(driver)


class SaveTaxiVehicleType(graphene.Mutation):
    class Arguments:
        id = graphene.ID()
        name = graphene.String(required=True)
        is_active = graphene.Boolean(required=True, name="isActive")

    Output = TaxiAdminOverviewType

    @staticmethod
    def mutate(_root, info, name, is_active, id=None):
        _admin(info)
        name = name.strip()
        if not name or len(name) > 80:
            _bad_input("Escribe un nombre de hasta 80 caracteres.")
        if id is not None and not str(id).isdigit():
            _bad_input("El tipo de vehículo no es válido.")
        try:
            with transaction.atomic():
                vehicle_type = TaxiVehicleType.objects.filter(pk=id).first() if id else TaxiVehicleType()
                if vehicle_type is None:
                    _bad_input("El tipo de vehículo no existe.")
                vehicle_type.name = name
                vehicle_type.is_active = is_active
                vehicle_type.save()
        except IntegrityError:
            _bad_input("Ya existe un tipo de vehículo con ese nombre.")
        return _admin_overview()


class SaveTaxiDriver(graphene.Mutation):
    class Arguments:
        id = graphene.ID()
        input = TaxiDriverInput(required=True)

    Output = TaxiAdminOverviewType

    @staticmethod
    def mutate(_root, info, input, id=None):
        _admin(info)
        name = (input.name or "").strip()[:120]
        identifier = (input.identifier or "").strip().lower()
        if not name:
            _bad_input("El taxista necesita un nombre.")
        try:
            validate_email(identifier)
        except ValidationError:
            _bad_input("Ingresa un correo válido para el taxista.")
        if not 1 <= input.seats_total <= 12:
            _bad_input("Los asientos deben estar entre 1 y 12.")
        password = input.password or ""
        try:
            with transaction.atomic():
                if id:
                    driver = (
                        TaxiDriver.objects.select_related("rider__account")
                        .filter(rider__account_id=id).first()
                    )
                    if driver is None:
                        raise GraphQLError("Taxista no encontrado.", extensions={"code": "NOT_FOUND"})
                    account = driver.rider.account
                    if password:
                        if len(password) < 8:
                            _bad_input("La contraseña debe tener al menos 8 caracteres.")
                        account.password_hash = make_password(password)
                else:
                    if len(password) < 8:
                        _bad_input("La contraseña debe tener al menos 8 caracteres.")
                    account = DemoAccount(
                        role=DemoAccount.Role.RIDER, mode=DemoAccount.Mode.MULTI,
                        password_hash=make_password(password),
                    )
                    driver = None
                account.identifier, account.name = identifier, name
                account.phone = (input.phone or "").strip()[:32]
                if input.is_active is not None:
                    account.is_active = input.is_active
                account.save()
                if driver is None:
                    profile = RiderProfile.objects.create(
                        account=account, business=None, vehicle_type=RiderProfile.VehicleType.CAR,
                    )
                    driver = TaxiDriver(rider=profile)
                driver.vehicle_plate = (input.vehicle_plate or "").strip().upper()[:16]
                driver.vehicle_description = (input.vehicle_description or "").strip()[:80]
                _update_driver_preferences(
                    driver, input.vehicle_type_id, input.wheelchair_accessible,
                    input.offers_shared, input.offers_private,
                )
                driver.seats_total = input.seats_total
                driver.seats_free = min(driver.seats_free if id else input.seats_total, input.seats_total)
                driver.save()
        except IntegrityError:
            _bad_input("Ya existe una cuenta con ese correo.")
        return _admin_overview()
