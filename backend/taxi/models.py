import uuid

from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models


class TaxiConfiguration(models.Model):
    id = models.PositiveSmallIntegerField(primary_key=True, default=1, editable=False)
    base_fare = models.DecimalField(max_digits=8, decimal_places=2, default=1000)
    base_radius_km = models.DecimalField(max_digits=5, decimal_places=2, default=5)
    base_center_latitude = models.DecimalField(max_digits=9, decimal_places=6, null=True, blank=True)
    base_center_longitude = models.DecimalField(max_digits=10, decimal_places=6, null=True, blank=True)
    far_fare = models.DecimalField(max_digits=8, decimal_places=2, default=1500)
    max_trip_km = models.DecimalField(max_digits=5, decimal_places=2, default=40)
    max_passengers = models.PositiveSmallIntegerField(default=4)
    search_radius_km = models.DecimalField(max_digits=5, decimal_places=2, default=15)
    offer_timeout_seconds = models.PositiveSmallIntegerField(default=30)
    location_max_age_minutes = models.PositiveSmallIntegerField(default=10)

    @classmethod
    def load(cls):
        configuration, _ = cls.objects.get_or_create(pk=1)
        return configuration


class TaxiPlace(models.Model):
    name = models.CharField(max_length=120, unique=True)
    latitude = models.DecimalField(max_digits=9, decimal_places=6)
    longitude = models.DecimalField(max_digits=10, decimal_places=6)
    radius_km = models.DecimalField(max_digits=5, decimal_places=2, default=2)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name


class TaxiFare(models.Model):
    origin = models.ForeignKey(TaxiPlace, related_name="fares_from", on_delete=models.CASCADE)
    destination = models.ForeignKey(TaxiPlace, related_name="fares_to", on_delete=models.CASCADE)
    price = models.DecimalField(max_digits=8, decimal_places=2)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["origin__name", "destination__name"]
        constraints = [
            models.UniqueConstraint(fields=["origin", "destination"], name="taxi_unique_route"),
            models.CheckConstraint(
                condition=~models.Q(origin=models.F("destination")), name="taxi_route_has_two_places"
            ),
        ]


class TaxiRoadSegment(models.Model):
    name = models.CharField(max_length=120)
    path = models.JSONField()
    corridor = models.JSONField()
    forward_price = models.DecimalField(max_digits=8, decimal_places=2, null=True, blank=True)
    reverse_price = models.DecimalField(max_digits=8, decimal_places=2, null=True, blank=True)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["name", "pk"]


class TaxiVehicleType(models.Model):
    name = models.CharField(max_length=80, unique=True)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["name"]


class TaxiDriver(models.Model):
    rider = models.OneToOneField(
        "catalog.RiderProfile", related_name="taxi_driver", on_delete=models.CASCADE
    )
    vehicle_plate = models.CharField(max_length=16, blank=True)
    vehicle_description = models.CharField(max_length=80, blank=True)
    vehicle_type = models.ForeignKey(
        TaxiVehicleType, null=True, blank=True, on_delete=models.PROTECT,
        related_name="drivers",
    )
    wheelchair_accessible = models.BooleanField(default=False)
    offers_shared = models.BooleanField(default=True)
    offers_private = models.BooleanField(default=False)
    seats_total = models.PositiveSmallIntegerField(
        default=4, validators=[MinValueValidator(1), MaxValueValidator(12)]
    )
    seats_free = models.PositiveSmallIntegerField(default=4)

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=models.Q(seats_free__lte=models.F("seats_total")),
                name="taxi_seats_free_within_total",
            )
        ]


class DriverApplication(models.Model):
    class Service(models.TextChoices):
        DELIVERY = "DELIVERY", "Delivery"
        TAXI = "TAXI", "Taxi"

    class Status(models.TextChoices):
        PENDING = "PENDING", "Pending"
        APPROVED = "APPROVED", "Approved"
        REJECTED = "REJECTED", "Rejected"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    account = models.ForeignKey("accounts.DemoAccount", on_delete=models.PROTECT, related_name="driver_applications")
    created_account = models.BooleanField(default=False)
    service = models.CharField(max_length=8, choices=Service.choices)
    status = models.CharField(max_length=8, choices=Status.choices, default=Status.PENDING)
    vehicle_type = models.CharField(max_length=16)
    vehicle_plate = models.CharField(max_length=16, blank=True)
    vehicle_description = models.CharField(max_length=80, blank=True)
    taxi_vehicle_type = models.ForeignKey(TaxiVehicleType, null=True, blank=True, on_delete=models.PROTECT)
    wheelchair_accessible = models.BooleanField(default=False)
    offers_shared = models.BooleanField(default=True)
    offers_private = models.BooleanField(default=False)
    seats_total = models.PositiveSmallIntegerField(default=1)
    created_at = models.DateTimeField(auto_now_add=True)
    reviewed_at = models.DateTimeField(null=True, blank=True)
    reviewed_by = models.ForeignKey(
        "accounts.DemoAccount", null=True, blank=True, on_delete=models.SET_NULL,
        related_name="reviewed_driver_applications",
    )
    delete_documents_after = models.DateTimeField()
    documents_deleted_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(fields=["account", "service"], condition=models.Q(status="PENDING"),
                                    name="one_pending_driver_application_per_service")
        ]


class DriverApplicationDocument(models.Model):
    application = models.ForeignKey(DriverApplication, related_name="documents", on_delete=models.CASCADE)
    kind = models.CharField(max_length=16)
    mime_type = models.CharField(max_length=16)
    image = models.BinaryField()

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["application", "kind"], name="driver_application_document_kind")
        ]


class TaxiTrip(models.Model):
    class RideMode(models.TextChoices):
        SHARED = "SHARED", "Shared"
        PRIVATE = "PRIVATE", "Private"

    class Status(models.TextChoices):
        SEARCHING = "SEARCHING", "Searching"
        ACCEPTED = "ACCEPTED", "Accepted"
        PICKED_UP = "PICKED_UP", "Picked up"
        COMPLETED = "COMPLETED", "Completed"
        CANCELLED = "CANCELLED", "Cancelled"
        NO_DRIVERS = "NO_DRIVERS", "No drivers"

    class PaymentMethod(models.TextChoices):
        CASH = "CASH", "Cash"
        ONLINE = "ONLINE", "Online"

    class FareSource(models.TextChoices):
        ROUTE = "ROUTE", "Route"
        BASE = "BASE", "Base radius"
        FAR = "FAR", "Far trip"

    ACTIVE_STATUSES = ("SEARCHING", "ACCEPTED", "PICKED_UP")

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    customer = models.ForeignKey(
        "accounts.DemoAccount", related_name="taxi_trips", on_delete=models.CASCADE
    )
    driver = models.ForeignKey(
        TaxiDriver, related_name="trips", null=True, blank=True, on_delete=models.SET_NULL
    )
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.SEARCHING)
    passengers = models.PositiveSmallIntegerField(default=1)
    vehicle_type = models.ForeignKey(
        TaxiVehicleType, null=True, blank=True, on_delete=models.PROTECT,
        related_name="trips",
    )
    wheelchair_accessible = models.BooleanField(default=False)
    ride_mode = models.CharField(max_length=8, choices=RideMode.choices, default=RideMode.SHARED)
    seats_reserved = models.PositiveSmallIntegerField(default=0)
    pickup_pin = models.CharField(max_length=6, blank=True)
    pin_failures = models.PositiveSmallIntegerField(default=0)
    pin_locked_until = models.DateTimeField(null=True, blank=True)
    cancellation_reason = models.CharField(max_length=255, blank=True)
    cancellation_requested_by = models.CharField(max_length=8, blank=True)
    pickup_latitude = models.DecimalField(max_digits=9, decimal_places=6)
    pickup_longitude = models.DecimalField(max_digits=10, decimal_places=6)
    pickup_address = models.CharField(max_length=255, blank=True)
    dropoff_latitude = models.DecimalField(max_digits=9, decimal_places=6)
    dropoff_longitude = models.DecimalField(max_digits=10, decimal_places=6)
    dropoff_address = models.CharField(max_length=255, blank=True)
    origin_place = models.CharField(max_length=120, blank=True)
    destination_place = models.CharField(max_length=120, blank=True)
    distance_km = models.DecimalField(max_digits=6, decimal_places=2, default=0)
    fare_per_passenger = models.DecimalField(max_digits=8, decimal_places=2)
    total_fare = models.DecimalField(max_digits=9, decimal_places=2)
    fare_source = models.CharField(max_length=8, choices=FareSource.choices)
    is_estimated = models.BooleanField(default=False)
    payment_method = models.CharField(
        max_length=8, choices=PaymentMethod.choices, default=PaymentMethod.CASH
    )
    notes = models.CharField(max_length=255, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    accepted_at = models.DateTimeField(null=True, blank=True)
    arrived_at = models.DateTimeField(null=True, blank=True)
    picked_up_at = models.DateTimeField(null=True, blank=True)
    finished_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["customer"],
                condition=models.Q(status__in=["SEARCHING", "ACCEPTED", "PICKED_UP"]),
                name="taxi_one_active_trip_per_customer",
            )
        ]


class TaxiOffer(models.Model):
    class Status(models.TextChoices):
        PENDING = "PENDING", "Pending"
        ACCEPTED = "ACCEPTED", "Accepted"
        REJECTED = "REJECTED", "Rejected"
        EXPIRED = "EXPIRED", "Expired"
        CANCELLED = "CANCELLED", "Cancelled"

    trip = models.ForeignKey(TaxiTrip, related_name="offers", on_delete=models.CASCADE)
    driver = models.ForeignKey(TaxiDriver, related_name="offers", on_delete=models.CASCADE)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PENDING)
    distance_km = models.DecimalField(max_digits=6, decimal_places=2, default=0)
    offered_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField()
    responded_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["offered_at"]
        constraints = [
            models.UniqueConstraint(fields=["trip", "driver"], name="taxi_one_offer_per_driver")
        ]
