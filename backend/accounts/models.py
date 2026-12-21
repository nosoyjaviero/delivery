import uuid

from django.db import models
from django.utils import timezone


class DemoAccount(models.Model):
    class Role(models.TextChoices):
        ADMIN = "ADMIN", "Admin"
        CUSTOMER = "CUSTOMER", "Customer"
        STORE = "STORE", "Store"
        RIDER = "RIDER", "Rider"

    class Mode(models.TextChoices):
        MULTI = "MULTI", "Multi-vendor"
        SINGLE = "SINGLE", "Single-vendor"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    identifier = models.CharField(max_length=254)
    role = models.CharField(max_length=16, choices=Role.choices)
    mode = models.CharField(max_length=8, choices=Mode.choices)
    password_hash = models.CharField(max_length=128)
    name = models.CharField(max_length=120)
    phone = models.CharField(max_length=32, blank=True)
    email_is_verified = models.BooleanField(default=False)
    phone_is_verified = models.BooleanField(default=False)
    picture = models.URLField(blank=True)
    notification_token = models.CharField(max_length=255, blank=True)
    is_order_notification = models.BooleanField(default=True)
    is_offer_notification = models.BooleanField(default=True)
    favorite_restaurants = models.JSONField(default=list, blank=True)
    favorite_products = models.JSONField(default=list, blank=True)
    restaurant_id = models.UUIDField(default=uuid.uuid4, editable=False)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(default=timezone.now, editable=False)

    class Meta:
        ordering = ["role", "mode", "identifier"]
        constraints = [
            models.UniqueConstraint(
                fields=["identifier", "role"],
                name="accounts_unique_identifier_per_role",
            ),
        ]

    def save(self, *args, **kwargs):
        self.identifier = self.identifier.strip().lower()
        super().save(*args, **kwargs)


class CustomerAddress(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        DemoAccount,
        related_name="addresses",
        on_delete=models.CASCADE,
    )
    label = models.CharField(max_length=32)
    delivery_address = models.CharField(max_length=500)
    details = models.CharField(max_length=255, blank=True)
    longitude = models.DecimalField(max_digits=10, decimal_places=7)
    latitude = models.DecimalField(max_digits=9, decimal_places=7)
    selected = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-selected", "-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["user"],
                condition=models.Q(selected=True),
                name="accounts_one_selected_address_per_user",
            ),
            models.CheckConstraint(
                condition=models.Q(latitude__gte=-90, latitude__lte=90),
                name="accounts_customer_address_latitude_range",
            ),
            models.CheckConstraint(
                condition=models.Q(longitude__gte=-180, longitude__lte=180),
                name="accounts_customer_address_longitude_range",
            ),
        ]

    def __str__(self):
        return f"{self.label}: {self.delivery_address}"
