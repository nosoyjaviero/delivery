from django.db import models
from django.utils import timezone
from django.db.models.functions import Lower
from django.core.exceptions import ValidationError
from django.core.validators import DomainNameValidator


class Category(models.Model):
    restaurant = models.ForeignKey(
        "Restaurant",
        related_name="categories",
        null=True,
        blank=True,
        on_delete=models.CASCADE,
    )
    name = models.CharField(max_length=120)
    slug = models.SlugField(max_length=120)
    description = models.TextField(blank=True)
    icon = models.URLField(blank=True)
    image = models.URLField(blank=True)
    view_type = models.CharField(max_length=32, default="GRID")
    sort_order = models.PositiveIntegerField(default=0)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["sort_order", "name"]
        verbose_name_plural = "categories"
        constraints = [
            models.UniqueConstraint(
                fields=["restaurant", "slug"],
                name="catalog_unique_category_slug_per_restaurant",
            )
        ]

    def __str__(self):
        return self.name


class Cuisine(models.Model):
    class ShopType(models.TextChoices):
        RESTAURANT = "restaurant", "Restaurant"
        GROCERY = "grocery", "Grocery"

    name = models.CharField(max_length=120)
    slug = models.SlugField(max_length=120, unique=True)
    description = models.TextField(blank=True)
    image = models.URLField(blank=True)
    shop_type = models.CharField(
        max_length=24, choices=ShopType.choices, default=ShopType.RESTAURANT
    )
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name


class ShopType(models.Model):
    name = models.CharField(max_length=80)
    slug = models.SlugField(max_length=80, unique=True)
    image = models.URLField(blank=True)
    sort_order = models.PositiveIntegerField(default=0)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["sort_order", "name"]

    def __str__(self):
        return self.name


class DeliveryZone(models.Model):
    title = models.CharField(max_length=120)
    description = models.TextField(blank=True)
    location = models.JSONField(default=dict, blank=True)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["title"]

    def __str__(self):
        return self.title


class Restaurant(models.Model):
    class ShopType(models.TextChoices):
        RESTAURANT = "restaurant", "Restaurant"
        GROCERY = "grocery", "Grocery"

    name = models.CharField(max_length=160)
    slug = models.SlugField(max_length=180, unique=True)
    image = models.URLField(blank=True)
    logo = models.URLField(blank=True)
    shop_type = models.CharField(
        max_length=24, choices=ShopType.choices, default=ShopType.RESTAURANT
    )
    address = models.CharField(max_length=255, blank=True)
    location = models.JSONField(default=dict, blank=True)
    delivery_time = models.PositiveSmallIntegerField(default=30)
    minimum_order = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    rating = models.DecimalField(max_digits=3, decimal_places=2, default=0)
    review_average = models.DecimalField(max_digits=3, decimal_places=2, default=0)
    review_count = models.PositiveIntegerField(default=0)
    commission_rate = models.DecimalField(max_digits=5, decimal_places=2, default=0)
    tax = models.DecimalField(max_digits=5, decimal_places=2, default=0)
    order_count = models.PositiveIntegerField(default=0)
    order_id = models.PositiveIntegerField(default=1000)
    order_prefix = models.CharField(max_length=12, blank=True)
    cuisines = models.ManyToManyField(Cuisine, related_name="restaurants", blank=True)
    discovery_shop_types = models.ManyToManyField(
        "catalog.ShopType", related_name="discovery_restaurants", blank=True
    )
    opening_times = models.JSONField(default=list, blank=True)
    is_active = models.BooleanField(default=True)
    is_available = models.BooleanField(default=True)
    opening_override = models.BooleanField(null=True, blank=True)
    opening_override_until = models.DateTimeField(null=True, blank=True)
    free_delivery = models.BooleanField(default=False)
    accept_vouchers = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name


class Product(models.Model):
    category = models.ForeignKey(
        Category, related_name="products", on_delete=models.PROTECT
    )
    business = models.ForeignKey(
        "BusinessProfile",
        related_name="products",
        null=True,
        blank=True,
        on_delete=models.CASCADE,
    )
    title = models.CharField(max_length=160)
    slug = models.SlugField(max_length=180, unique=True)
    description = models.TextField(blank=True)
    image = models.URLField(blank=True)
    is_out_of_stock = models.BooleanField(default=False)
    sort_order = models.PositiveIntegerField(default=0)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["sort_order", "title"]

    def __str__(self):
        return self.title


class ProductVariation(models.Model):
    product = models.ForeignKey(
        Product, related_name="variations", on_delete=models.CASCADE
    )
    title = models.CharField(max_length=120)
    price = models.DecimalField(max_digits=10, decimal_places=2)
    is_out_of_stock = models.BooleanField(default=False)
    sort_order = models.PositiveIntegerField(default=0)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["sort_order", "id"]
        constraints = [
            models.UniqueConstraint(
                fields=["product", "title"], name="catalog_unique_variation_title"
            )
        ]

    def __str__(self):
        return f"{self.product}: {self.title}"


class ProductDeal(models.Model):
    class Section(models.TextChoices):
        LIMITED_TIME = "LIMITED_TIME", "Limited time"
        WEEKLY = "WEEKLY", "Weekly"
        NEW_OFFERS = "NEW_OFFERS", "New offers"

    class DiscountType(models.TextChoices):
        PERCENTAGE = "PERCENTAGE", "Percentage"
        FIXED = "FIXED", "Fixed amount"

    variation = models.OneToOneField(
        ProductVariation, related_name="deal", on_delete=models.CASCADE
    )
    title = models.CharField(max_length=120, blank=True)
    section = models.CharField(max_length=20, choices=Section.choices)
    discount_type = models.CharField(
        max_length=16,
        choices=DiscountType.choices,
        default=DiscountType.PERCENTAGE,
    )
    discount_value = models.DecimalField(max_digits=8, decimal_places=2)
    is_active = models.BooleanField(default=True)
    starts_at = models.DateTimeField(null=True, blank=True)
    ends_at = models.DateTimeField(null=True, blank=True)

    def __str__(self):
        return self.title or f"{self.variation} deal"

    def is_live(self, now=None):
        now = now or timezone.now()
        return (
            self.is_active
            and (self.starts_at is None or self.starts_at <= now)
            and (self.ends_at is None or now < self.ends_at)
        )

    def status(self, now=None):
        now = now or timezone.now()
        if not self.is_active:
            return "paused"
        if self.starts_at is not None and self.starts_at > now:
            return "scheduled"
        if self.ends_at is not None and self.ends_at <= now:
            return "expired"
        return "live"

    @staticmethod
    def live_filter(prefix="", now=None):
        now = now or timezone.now()
        return (
            models.Q(**{f"{prefix}is_active": True})
            & (
                models.Q(**{f"{prefix}starts_at__isnull": True})
                | models.Q(**{f"{prefix}starts_at__lte": now})
            )
            & (
                models.Q(**{f"{prefix}ends_at__isnull": True})
                | models.Q(**{f"{prefix}ends_at__gt": now})
            )
        )


class Banner(models.Model):
    class Storefront(models.TextChoices):
        SINGLE = "single", "Single vendor"
        MULTI = "multi", "Multivendor"

    title = models.CharField(max_length=160, blank=True)
    description = models.TextField(blank=True)
    action = models.CharField(max_length=64, blank=True)
    screen = models.CharField(max_length=64, blank=True)
    file = models.URLField(blank=True)
    parameters = models.JSONField(default=dict, blank=True)
    button_text = models.CharField(max_length=80, blank=True)
    slug = models.SlugField(max_length=180, blank=True)
    shop_type = models.CharField(max_length=24, blank=True)
    sort_order = models.PositiveIntegerField(default=0)
    is_active = models.BooleanField(default=True)
    storefront = models.CharField(
        max_length=6, choices=Storefront.choices, default=Storefront.MULTI
    )

    class Meta:
        ordering = ["sort_order", "id"]

    def __str__(self):
        return self.title or f"Banner {self.pk}"


class MultiVendorAppearance(models.Model):
    id = models.PositiveSmallIntegerField(primary_key=True, default=1, editable=False)
    name = models.CharField(max_length=100)
    logo = models.URLField(blank=True)
    footer_sections = models.JSONField(null=True, blank=True, default=None)


class StoreConfiguration(models.Model):
    id = models.PositiveSmallIntegerField(primary_key=True, default=1, editable=False)
    catalog_version = models.CharField(max_length=32, default="1")
    currency = models.CharField(max_length=8, default="CRC")
    currency_symbol = models.CharField(max_length=8, default="₡")
    delivery_rate = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    bicycle_rider_rate = models.DecimalField(max_digits=10, decimal_places=2, default=700)
    motorbike_rider_rate = models.DecimalField(max_digits=10, decimal_places=2, default=1000)
    car_rider_rate = models.DecimalField(max_digits=10, decimal_places=2, default=1000)
    twilio_enabled = models.BooleanField(default=False)
    publishable_key = models.CharField(max_length=255, blank=True)
    web_client_id = models.CharField(max_length=255, blank=True)
    web_amplitude_api_key = models.CharField(max_length=255, blank=True)
    google_map_libraries = models.CharField(
        max_length=255, default="places,drawing,geometry"
    )
    google_color = models.CharField(max_length=32, default="#75D04B")
    web_sentry_url = models.URLField(blank=True)
    client_id = models.CharField(max_length=255, blank=True)
    app_amplitude_api_key = models.CharField(max_length=255, blank=True)
    customer_app_sentry_url = models.URLField(blank=True)
    firebase_key = models.CharField(max_length=255, blank=True)
    firebase_vapid_key = models.CharField(max_length=255, blank=True)
    auth_domain = models.CharField(max_length=255, blank=True)
    project_id = models.CharField(max_length=255, blank=True)
    storage_bucket = models.CharField(max_length=255, blank=True)
    msg_sender_id = models.CharField(max_length=255, blank=True)
    app_id = models.CharField(max_length=255, blank=True)
    measurement_id = models.CharField(max_length=255, blank=True)
    terms_and_conditions = models.TextField(blank=True)
    privacy_policy = models.TextField(blank=True)
    skip_mobile_verification = models.BooleanField(default=True)
    skip_email_verification = models.BooleanField(default=True)
    cost_type = models.CharField(max_length=32, default="perKM")

    class Meta:
        verbose_name = "store configuration"
        verbose_name_plural = "store configuration"

    def save(self, *args, **kwargs):
        self.pk = 1
        super().save(*args, **kwargs)

    def __str__(self):
        return "Single-vendor configuration"


class ExchangeRate(models.Model):
    id = models.PositiveSmallIntegerField(primary_key=True, default=1, editable=False)
    buy_rate = models.DecimalField(max_digits=10, decimal_places=4)
    sell_rate = models.DecimalField(max_digits=10, decimal_places=4)
    effective_date = models.DateField()
    fetched_at = models.DateTimeField(auto_now=True)

    def save(self, *args, **kwargs):
        self.pk = 1
        super().save(*args, **kwargs)


class SingleVendorCart(models.Model):
    customer = models.OneToOneField(
        "accounts.DemoAccount",
        related_name="single_vendor_cart",
        on_delete=models.CASCADE,
    )
    items = models.JSONField(default=list, blank=True)
    revision = models.PositiveIntegerField(default=0)
    updated_at = models.DateTimeField(auto_now=True)


class SingleVendorOrder(models.Model):
    customer = models.ForeignKey(
        "accounts.DemoAccount",
        related_name="single_vendor_orders",
        on_delete=models.CASCADE,
    )
    order_id = models.CharField(max_length=40, unique=True)
    idempotency_key = models.CharField(max_length=100, blank=True)
    status = models.CharField(max_length=24, default="PENDING")
    business = models.ForeignKey(
        "BusinessProfile",
        related_name="single_vendor_orders",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
    )
    assigned_rider = models.ForeignKey(
        "RiderProfile",
        related_name="single_vendor_orders",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
    )
    payment_method = models.CharField(max_length=24, default="COD")
    payment_status = models.CharField(max_length=16, default="PENDING")
    currency = models.CharField(max_length=3, default="CRC")
    exchange_rate_to_usd = models.DecimalField(
        max_digits=10, decimal_places=4, null=True, blank=True
    )
    order_amount = models.DecimalField(max_digits=10, decimal_places=2)
    delivery_charges = models.DecimalField(max_digits=10, decimal_places=2)
    tipping = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    taxation_amount = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    is_picked_up = models.BooleanField(default=False)
    order_date = models.DateTimeField()
    address = models.JSONField(default=dict, blank=True)
    items = models.JSONField(default=list, blank=True)
    instructions = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["customer", "idempotency_key"],
                condition=~models.Q(idempotency_key=""),
                name="catalog_single_order_idempotency_per_customer",
            )
        ]


class RiderOrderOffer(models.Model):
    class Status(models.TextChoices):
        PENDING = "PENDING", "Pending"
        ACCEPTED = "ACCEPTED", "Accepted"
        DECLINED = "DECLINED", "Declined"
        EXPIRED = "EXPIRED", "Expired"
        CANCELLED = "CANCELLED", "Cancelled"

    multi_vendor_order = models.ForeignKey(
        "catalog.MultiVendorOrder",
        related_name="rider_offers",
        null=True,
        blank=True,
        on_delete=models.CASCADE,
    )
    single_vendor_order = models.ForeignKey(
        "catalog.SingleVendorOrder",
        related_name="rider_offers",
        null=True,
        blank=True,
        on_delete=models.CASCADE,
    )
    rider = models.ForeignKey(
        "catalog.RiderProfile",
        related_name="order_offers",
        on_delete=models.CASCADE,
    )
    status = models.CharField(
        max_length=12, choices=Status.choices, default=Status.PENDING
    )
    expires_at = models.DateTimeField()
    responded_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.CheckConstraint(
                condition=(
                    models.Q(
                        multi_vendor_order__isnull=False,
                        single_vendor_order__isnull=True,
                    )
                    | models.Q(
                        multi_vendor_order__isnull=True,
                        single_vendor_order__isnull=False,
                    )
                ),
                name="catalog_rider_offer_exactly_one_order",
            ),
            models.UniqueConstraint(
                fields=["multi_vendor_order"],
                condition=models.Q(
                    status="PENDING", multi_vendor_order__isnull=False
                ),
                name="catalog_one_pending_multi_rider_offer",
            ),
            models.UniqueConstraint(
                fields=["single_vendor_order"],
                condition=models.Q(
                    status="PENDING", single_vendor_order__isnull=False
                ),
                name="catalog_one_pending_single_rider_offer",
            ),
        ]


class BusinessProfile(models.Model):
    class Mode(models.TextChoices):
        SINGLE = "SINGLE", "Single-vendor"
        MULTI = "MULTI", "Multi-vendor"

    owner = models.OneToOneField(
        "accounts.DemoAccount",
        related_name="business_profile",
        on_delete=models.CASCADE,
    )
    name = models.CharField(max_length=160)
    mode = models.CharField(max_length=8, choices=Mode.choices)
    restaurant = models.OneToOneField(
        Restaurant,
        related_name="business_profile",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
    )
    delivery_zone = models.ForeignKey(
        DeliveryZone,
        related_name="businesses",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
    )
    delivery_settings = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name


class BusinessStorefrontDomain(models.Model):
    business = models.ForeignKey(
        BusinessProfile,
        related_name="storefront_domains",
        on_delete=models.CASCADE,
    )
    hostname = models.CharField(max_length=253)
    is_active = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                Lower("hostname"),
                name="catalog_unique_storefront_hostname",
            ),
        ]
        ordering = ["hostname"]

    def clean(self):
        super().clean()
        self.hostname = (self.hostname or "").strip().lower().rstrip(".")
        if self.hostname != "localhost":
            try:
                DomainNameValidator()(self.hostname)
            except ValidationError as error:
                raise ValidationError({"hostname": "Enter a valid hostname without a port or URL."}) from error

    def save(self, *args, **kwargs):
        self.full_clean()
        super().save(*args, **kwargs)

    def __str__(self):
        return self.hostname


class RiderProfile(models.Model):
    class VehicleType(models.TextChoices):
        BICYCLE = "bicycle", "Bicycle"
        MOTORBIKE = "motorbike", "Motorbike"
        CAR = "car", "Car"

    account = models.OneToOneField(
        "accounts.DemoAccount",
        related_name="rider_profile",
        on_delete=models.CASCADE,
    )
    business = models.ForeignKey(
        BusinessProfile,
        related_name="riders",
        null=True,
        blank=True,
        on_delete=models.CASCADE,
    )
    zone = models.ForeignKey(
        DeliveryZone,
        related_name="riders",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
    )
    vehicle_type = models.CharField(max_length=16, choices=VehicleType.choices)
    is_available = models.BooleanField(default=False)
    platform_delivery_approved = models.BooleanField(default=False)
    encrypted_bank_details = models.BinaryField(null=True, blank=True)
    latitude = models.DecimalField(
        max_digits=9, decimal_places=6, null=True, blank=True
    )
    longitude = models.DecimalField(
        max_digits=10, decimal_places=6, null=True, blank=True
    )
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["account__name"]


class BusinessPushDevice(models.Model):
    account = models.ForeignKey(
        "accounts.DemoAccount",
        related_name="business_push_devices",
        on_delete=models.CASCADE,
    )
    expo_push_token = models.CharField(max_length=255, unique=True)
    platform = models.CharField(max_length=16, blank=True)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)


class MultiVendorOrder(models.Model):
    class Status(models.TextChoices):
        PENDING = "PENDING", "Pending"
        CONFIRMED = "CONFIRMED", "Confirmed"
        PREPARING = "PREPARING", "Preparing"
        READY_FOR_PICKUP = "READY_FOR_PICKUP", "Ready for pickup"
        OUT_FOR_DELIVERY = "OUT_FOR_DELIVERY", "Out for delivery"
        DELIVERED = "DELIVERED", "Delivered"
        CANCELLED = "CANCELLED", "Cancelled"

    customer = models.ForeignKey(
        "accounts.DemoAccount",
        related_name="multi_vendor_orders",
        on_delete=models.CASCADE,
    )
    business = models.ForeignKey(
        BusinessProfile,
        related_name="multi_vendor_orders",
        on_delete=models.CASCADE,
    )
    assigned_rider = models.ForeignKey(
        RiderProfile,
        related_name="multi_vendor_orders",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
    )
    order_id = models.CharField(max_length=40, unique=True)
    idempotency_key = models.CharField(max_length=100, blank=True)
    status = models.CharField(
        max_length=24, choices=Status.choices, default=Status.PENDING
    )
    payment_method = models.CharField(max_length=24, default="COD")
    payment_status = models.CharField(max_length=16, default="PENDING")
    currency = models.CharField(max_length=3, default="CRC")
    exchange_rate_to_usd = models.DecimalField(
        max_digits=10, decimal_places=4, null=True, blank=True
    )
    order_amount = models.DecimalField(max_digits=10, decimal_places=2)
    delivery_charges = models.DecimalField(max_digits=10, decimal_places=2)
    requested_vehicle = models.CharField(
        max_length=16, choices=RiderProfile.VehicleType.choices, blank=True
    )
    rider_rate = models.DecimalField(
        max_digits=10, decimal_places=2, null=True, blank=True
    )
    tipping = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    taxation_amount = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    is_picked_up = models.BooleanField(default=False)
    order_date = models.DateTimeField()
    address = models.JSONField(default=dict, blank=True)
    items = models.JSONField(default=list, blank=True)
    instructions = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["customer", "idempotency_key"],
                condition=~models.Q(idempotency_key=""),
                name="catalog_multi_order_idempotency_per_customer",
            )
        ]
