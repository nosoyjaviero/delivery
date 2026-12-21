from datetime import timedelta
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from math import isfinite
import re
from uuid import UUID, uuid4

import graphene
from graphene.types.generic import GenericScalar
from google.auth.exceptions import GoogleAuthError
from google.auth.transport.requests import Request as GoogleAuthRequest
from google.oauth2 import id_token as google_id_token
from django.conf import settings
from django.contrib.auth.hashers import check_password, make_password
from django.core import signing
from django.core.exceptions import ValidationError
from django.core.validators import validate_email
from django.db import IntegrityError, transaction
from django.db.models import Q
from django.utils.dateparse import parse_datetime
from django.utils import timezone
from graphql import GraphQLError

from catalog.models import (
    BusinessProfile,
    DeliveryZone,
    ExchangeRate,
    MultiVendorOrder,
    Product,
    ProductDeal,
    ProductVariation,
    Restaurant,
    RiderProfile,
    SingleVendorOrder,
    StoreConfiguration,
)
from catalog.services.business_notifications import queue_business_event
from catalog.services.opening_hours import restaurant_is_open
from catalog.services.delivery_pricing import delivery_rate
from catalog.services.delivery_quotes import create_delivery_quote, load_delivery_quote
from catalog.services.rider_dispatch import PickupLocationRequired
from catalog.schema import (
    BannerType,
    CatalogQuery,
    DeliveryZoneType,
    OrderStubType,
    RestaurantPreviewType,
    ScheduleDataInput,
    UpdateSingleVendorCart,
    UpdateSingleVendorCartCount,
    ClearSingleVendorCart,
    ToggleFavoriteFoodSingleVendor,
    ToggleRiderAvailability,
    UpdateRiderLocation,
    AssignOrder,
    RespondRiderOrderOffer,
    UpdateOrderStatusRider,
    SaveRiderBankDetails,
    EditRider,
    DeleteRider,
    _require_admin,
)
from taxi.schema import (
    CancelTaxiTrip,
    CustomerRespondTaxiCancellation,
    DriverRespondTaxiCancellation,
    DeleteTaxiFare,
    DeleteTaxiPlace,
    DeleteTaxiRoadSegment,
    RequestTaxi,
    SaveTaxiConfiguration,
    SaveTaxiBaseCenter,
    SaveTaxiDriver,
    SaveTaxiFare,
    SaveTaxiPlace,
    SaveTaxiRoadSegment,
    SaveTaxiVehicleType,
    TaxiCompleteTrip,
    TaxiMarkPickedUp,
    TaxiMarkArrived,
    TaxiQuery,
    TaxiReleaseTrip,
    TaxiRespondOffer,
    TaxiSetSeats,
    TaxiUpdatePreferences,
)
from taxi.applications import ApplicationQuery, SubmitDriverApplication, ReviewDriverApplication

from .models import CustomerAddress, DemoAccount

ACCESS_TOKEN_SALT = "enatega.local.access"
REFRESH_TOKEN_SALT = "enatega.local.refresh"
PUBLIC_TOKEN_SALT = "enatega.local.public"


class RestaurantType(graphene.ObjectType):
    id = graphene.ID(name="_id")
    order_id = graphene.String(name="orderId")
    name = graphene.String()
    image = graphene.String()
    address = graphene.String()


class LoginPayload(graphene.ObjectType):
    user_id = graphene.ID(name="userId")
    token = graphene.String()
    token_expiration = graphene.DateTime(name="tokenExpiration")
    refresh_token = graphene.String(name="refreshToken")
    refresh_token_expiration = graphene.DateTime(name="refreshTokenExpiration")
    email = graphene.String()
    email_is_verified = graphene.Boolean(name="emailIsVerified")
    phone_is_verified = graphene.Boolean(name="phoneIsVerified")
    user_type = graphene.String(name="userType")
    user_type_id = graphene.ID(name="userTypeId")
    permissions = graphene.List(graphene.String)
    restaurants = graphene.List(RestaurantType)
    image = graphene.String()
    picture = graphene.String()
    name = graphene.String()
    phone = graphene.String()
    addresses = graphene.List(lambda: CustomerAddressType)
    is_active = graphene.Boolean(name="isActive")
    is_new_user = graphene.Boolean(name="isNewUser")


class CustomerAddressLocationType(graphene.ObjectType):
    coordinates = graphene.List(graphene.Float)


class CustomerAddressType(graphene.ObjectType):
    id = graphene.ID(name="_id")
    label = graphene.String()
    details = graphene.String()
    selected = graphene.Boolean()
    location = graphene.Field(CustomerAddressLocationType)
    delivery_address = graphene.String(name="deliveryAddress")


class CustomerProfileAddressType(CustomerAddressType):
    id = graphene.ID(name="_id")
    label = graphene.String()
    details = graphene.String()
    selected = graphene.Boolean()


class CustomerProfileType(graphene.ObjectType):
    id = graphene.ID(name="_id")
    name = graphene.String()
    phone = graphene.String()
    phone_is_verified = graphene.Boolean(name="phoneIsVerified")
    email = graphene.String()
    email_is_verified = graphene.Boolean(name="emailIsVerified")
    notification_token = graphene.String(name="notificationToken")
    is_order_notification = graphene.Boolean(name="isOrderNotification")
    is_offer_notification = graphene.Boolean(name="isOfferNotification")
    user_type = graphene.String(name="userType")
    is_active = graphene.Boolean(name="isActive")
    stripe_plan_id = graphene.String(name="stripe_plan_id")
    addresses = graphene.List(CustomerProfileAddressType)
    saved_address = graphene.Field(CustomerProfileAddressType, name="savedAddress")
    favourite = graphene.List(graphene.ID)


class StoreLoginPayload(graphene.ObjectType):
    token = graphene.String()
    restaurant_id = graphene.ID(name="restaurantId")


class RiderLoginPayload(graphene.ObjectType):
    token = graphene.String()
    user_id = graphene.ID(name="userId")


class EmailExistPayload(graphene.ObjectType):
    id = graphene.ID(name="_id")


class MetricsPayload(graphene.ObjectType):
    excellence = graphene.String()
    topgun = graphene.String()
    experience = graphene.String()
    skydiver = graphene.String()
    rider = graphene.String()
    haha = graphene.String()
    hehe = graphene.DateTime()
    huhu = graphene.String()
    yoyo = graphene.String()
    turu = graphene.String()


def _tokens(account):
    now = timezone.now()
    token_expiration = now + timedelta(seconds=settings.ACCESS_TOKEN_MAX_AGE)
    refresh_expiration = now + timedelta(seconds=settings.REFRESH_TOKEN_MAX_AGE)
    token = signing.dumps(str(account.pk), salt=ACCESS_TOKEN_SALT)
    refresh_token = signing.dumps(str(account.pk), salt=REFRESH_TOKEN_SALT)
    return token, token_expiration, refresh_token, refresh_expiration


def _address_payload(address):
    return {
        "id": str(address.pk),
        "label": address.label,
        "details": address.details,
        "delivery_address": address.delivery_address,
        "location": {
            "coordinates": [
                float(address.longitude),
                float(address.latitude),
            ]
        },
        "selected": address.selected,
    }


def _customer_addresses(account):
    return [
        _address_payload(address)
        for address in account.addresses.all()
    ]


def _login_payload(account):
    token, token_expiration, refresh_token, refresh_expiration = _tokens(account)
    return {
        "user_id": str(account.pk),
        "token": token,
        "token_expiration": token_expiration,
        "refresh_token": refresh_token,
        "refresh_token_expiration": refresh_expiration,
        "email": account.identifier if "@" in account.identifier else "",
        "email_is_verified": account.email_is_verified,
        "phone_is_verified": account.phone_is_verified,
        "user_type": "ADMIN" if account.role == DemoAccount.Role.ADMIN else account.role,
        "user_type_id": str(account.restaurant_id)
        if account.role == DemoAccount.Role.STORE
        else None,
        "permissions": [],
        "restaurants": [],
        "image": account.picture,
        "picture": account.picture,
        "name": account.name,
        "phone": account.phone,
        "addresses": _customer_addresses(account)
        if account.role == DemoAccount.Role.CUSTOMER
        else [],
        "is_active": account.is_active,
        "is_new_user": False,
    }


def _authenticate(identifier, password, role):
    if not identifier or not password:
        raise GraphQLError(
            "Invalid credentials", extensions={"code": "UNAUTHENTICATED"}
        )
    account = (
        DemoAccount.objects.filter(
            identifier__iexact=identifier.strip(),
            role=role,
            is_active=True,
        )
        .first()
    )
    if account is None or not check_password(password, account.password_hash):
        raise GraphQLError(
            "Invalid credentials", extensions={"code": "UNAUTHENTICATED"}
        )
    return account


def _google_login(id_token, mode, notification_token):
    client_id = settings.GOOGLE_CLIENT_ID or (
        StoreConfiguration.objects.filter(pk=1)
        .values_list("web_client_id", flat=True)
        .first()
        or ""
    )
    if not client_id:
        raise GraphQLError(
            "Google login is not configured. Set GOOGLE_CLIENT_ID in backend/.env.",
            extensions={"code": "SOCIAL_LOGIN_NOT_CONFIGURED"},
        )
    if not id_token:
        raise GraphQLError(
            "A Google identity token is required.",
            extensions={"code": "BAD_USER_INPUT"},
        )

    mode = (mode or DemoAccount.Mode.MULTI).upper()
    if mode not in DemoAccount.Mode.values:
        raise GraphQLError(
            "Unsupported account mode.", extensions={"code": "BAD_USER_INPUT"}
        )

    try:
        claims = google_id_token.verify_oauth2_token(
            id_token, GoogleAuthRequest(), client_id
        )
    except (GoogleAuthError, ValueError) as error:
        raise GraphQLError(
            "Invalid or expired Google identity token.",
            extensions={"code": "UNAUTHENTICATED"},
        ) from error

    email = (claims.get("email") or "").strip().lower()
    email_verified = claims.get("email_verified") in (True, "true")
    if not claims.get("sub") or not email or not email_verified:
        raise GraphQLError(
            "Google must provide a verified email address.",
            extensions={"code": "UNAUTHENTICATED"},
        )

    configuration = StoreConfiguration.objects.filter(pk=1).first()
    if configuration is None:
        configuration = StoreConfiguration()
    google_name = (claims.get("name") or "").strip()[:120]
    google_picture = claims.get("picture") or ""
    if not google_picture.startswith("https://") or len(google_picture) > 200:
        google_picture = ""

    try:
        with transaction.atomic():
            account = DemoAccount.objects.filter(
                identifier__iexact=email,
                role=DemoAccount.Role.CUSTOMER,
            ).first()
            is_new_user = account is None
            if account is not None:
                if account.role != DemoAccount.Role.CUSTOMER or not account.is_active:
                    raise GraphQLError(
                        "This email cannot be used for customer sign-in.",
                        extensions={"code": "ACCOUNT_EXISTS"},
                    )
                update_fields = []
                if not account.email_is_verified:
                    account.email_is_verified = True
                    update_fields.append("email_is_verified")
                if not account.name and google_name:
                    account.name = google_name
                    update_fields.append("name")
                if not account.picture and google_picture:
                    account.picture = google_picture
                    update_fields.append("picture")
                if notification_token and not account.notification_token:
                    account.notification_token = notification_token
                    update_fields.append("notification_token")
                if update_fields:
                    account.save(update_fields=update_fields)
            else:
                account = DemoAccount.objects.create(
                    identifier=email,
                    role=DemoAccount.Role.CUSTOMER,
                    mode=mode,
                    password_hash=make_password(None),
                    name=google_name or email.split("@", 1)[0],
                    notification_token=notification_token or "",
                    email_is_verified=True,
                    phone_is_verified=configuration.skip_mobile_verification,
                    picture=google_picture,
                )
    except IntegrityError as error:
        account = DemoAccount.objects.filter(
            identifier__iexact=email,
            role=DemoAccount.Role.CUSTOMER,
        ).first()
        if (
            account is None
            or account.role != DemoAccount.Role.CUSTOMER
            or not account.is_active
        ):
            raise GraphQLError(
                "This email cannot be used for customer sign-in.",
                extensions={"code": "ACCOUNT_EXISTS"},
            ) from error
        is_new_user = False

    payload = _login_payload(account)
    payload["is_new_user"] = is_new_user
    return payload


def _account_from_request(request):
    authorization = request.headers.get("Authorization", "")
    scheme, _, token = authorization.partition(" ")
    if scheme.lower() != "bearer" or not token:
        return None
    try:
        account_id = signing.loads(
            token,
            salt=ACCESS_TOKEN_SALT,
            max_age=settings.ACCESS_TOKEN_MAX_AGE,
        )
    except signing.BadSignature:
        return None
    try:
        return DemoAccount.objects.get(pk=account_id, is_active=True)
    except (DemoAccount.DoesNotExist, ValueError):
        return None


class RiderRatesType(graphene.ObjectType):
    bicycle = graphene.Decimal(required=True)
    motorbike = graphene.Decimal(required=True)
    car = graphene.Decimal(required=True)


class DeliveryQuoteType(graphene.ObjectType):
    quote_id = graphene.String(name="quoteId")
    pricing_vehicle = graphene.String(name="pricingVehicle")
    rider_rate = graphene.Decimal(name="riderRate")
    delivery_charges = graphene.Decimal(name="deliveryCharges")
    expires_at = graphene.String(name="expiresAt")


def _rider_rates_payload(configuration):
    return {
        "bicycle": Decimal(configuration.bicycle_rider_rate),
        "motorbike": Decimal(configuration.motorbike_rider_rate),
        "car": Decimal(configuration.car_rider_rate),
    }


class Query(CatalogQuery, TaxiQuery, ApplicationQuery, graphene.ObjectType):
    owner_session = graphene.Field(LoginPayload)
    profile = graphene.Field(CustomerProfileType)
    rider_rates = graphene.Field(RiderRatesType, required=True, name="riderRates")
    public_rider_rates = graphene.Field(RiderRatesType, required=True, name="publicRiderRates")
    delivery_quote = graphene.Field(
        DeliveryQuoteType,
        restaurant_id=graphene.String(required=True, name="restaurantId"),
        name="deliveryQuote",
    )
    user_favourite = graphene.List(
        RestaurantPreviewType,
        latitude=graphene.Float(),
        longitude=graphene.Float(),
    )

    @staticmethod
    def resolve_owner_session(_root, info):
        account = _account_from_request(info.context)
        if not account or account.role != DemoAccount.Role.ADMIN:
            raise GraphQLError(
                "Authentication required", extensions={"code": "UNAUTHENTICATED"}
            )
        return _login_payload(account)

    @staticmethod
    def resolve_rider_rates(_root, info):
        _require_admin(info)
        configuration = StoreConfiguration.objects.filter(pk=1).first()
        return _rider_rates_payload(configuration or StoreConfiguration())

    @staticmethod
    def resolve_public_rider_rates(_root, _info):
        configuration = StoreConfiguration.objects.filter(pk=1).first()
        return _rider_rates_payload(configuration or StoreConfiguration())

    @staticmethod
    def resolve_delivery_quote(_root, info, restaurant_id):
        account = _account_from_request(info.context)
        if not account or account.role != DemoAccount.Role.CUSTOMER:
            raise GraphQLError(
                "Customer authentication required.",
                extensions={"code": "UNAUTHENTICATED"},
            )
        try:
            restaurant_pk = int(restaurant_id)
        except (TypeError, ValueError):
            restaurant_pk = None
        restaurant_query = Restaurant.objects.filter(slug=restaurant_id)
        if restaurant_pk is not None:
            restaurant_query = Restaurant.objects.filter(
                Q(slug=restaurant_id) | Q(pk=restaurant_pk)
            )
        restaurant = restaurant_query.first()
        business = (
            BusinessProfile.objects.filter(
                restaurant=restaurant,
                mode=BusinessProfile.Mode.MULTI,
                owner__is_active=True,
            ).first()
            if restaurant
            else None
        )
        if business is None:
            raise GraphQLError(
                "This restaurant is not registered to receive local orders.",
                extensions={"code": "BUSINESS_NOT_FOUND"},
            )
        try:
            return create_delivery_quote(account, business)
        except PickupLocationRequired as error:
            raise GraphQLError(
                str(error),
                extensions={"code": "PICKUP_LOCATION_REQUIRED"},
            ) from error
        except ValueError as error:
            raise GraphQLError(
                str(error),
                extensions={"code": "INVALID_DELIVERY_QUOTE"},
            ) from error

    @staticmethod
    def resolve_profile(_root, info):
        account = _account_from_request(info.context)
        if not account or account.role != DemoAccount.Role.CUSTOMER:
            raise GraphQLError(
                "Authentication required", extensions={"code": "UNAUTHENTICATED"}
            )
        return _profile_payload(account)

    @staticmethod
    def resolve_user_favourite(_root, info, latitude=None, longitude=None):
        account = _customer_for_address_mutation(info)
        favorite_ids = [str(value) for value in account.favorite_restaurants]
        restaurants = Restaurant.objects.filter(
            pk__in=favorite_ids,
            is_active=True,
        ).prefetch_related("cuisines", "categories")
        restaurants_by_id = {str(restaurant.pk): restaurant for restaurant in restaurants}
        return [
            restaurants_by_id[restaurant_id]
            for restaurant_id in favorite_ids
            if restaurant_id in restaurants_by_id
        ]


class AddressInput(graphene.InputObjectType):
    id = graphene.ID(name="_id")
    label = graphene.String(required=True)
    delivery_address = graphene.String(required=True, name="deliveryAddress")
    details = graphene.String()
    longitude = graphene.String(required=True)
    latitude = graphene.String(required=True)


class OrderAddonInput(graphene.InputObjectType):
    id = graphene.ID(required=True, name="_id")
    options = graphene.List(graphene.ID, required=True)


class OrderInput(graphene.InputObjectType):
    food = graphene.ID(required=True)
    quantity = graphene.Int(required=True)
    variation = graphene.ID(required=True)
    addons = graphene.List(OrderAddonInput)
    special_instructions = graphene.String(name="specialInstructions")


def _customer_for_address_mutation(info):
    account = _account_from_request(info.context)
    if not account or account.role != DemoAccount.Role.CUSTOMER:
        raise GraphQLError(
            "Authentication required",
            extensions={"code": "UNAUTHENTICATED"},
        )
    return account


def _address_coordinates(address_input):
    try:
        longitude = Decimal(address_input.longitude)
        latitude = Decimal(address_input.latitude)
    except (InvalidOperation, TypeError, ValueError) as error:
        raise GraphQLError(
            "Address coordinates must be valid numbers.",
            extensions={"code": "BAD_USER_INPUT"},
        ) from error

    if (
        not longitude.is_finite()
        or not latitude.is_finite()
        or not -180 <= longitude <= 180
        or not -90 <= latitude <= 90
    ):
        raise GraphQLError(
            "Address coordinates are outside the valid range.",
            extensions={"code": "BAD_USER_INPUT"},
        )
    return longitude, latitude


def _address_id(value):
    try:
        return UUID(str(value))
    except (AttributeError, TypeError, ValueError) as error:
        raise GraphQLError(
            "Address ID must be a valid UUID.",
            extensions={"code": "BAD_USER_INPUT"},
        ) from error


def _address_fields(address_input):
    label = (address_input.label or "").strip()
    delivery_address = (address_input.delivery_address or "").strip()
    details = (address_input.details or "").strip()
    if not label or not delivery_address:
        raise GraphQLError(
            "Address label and delivery address are required.",
            extensions={"code": "BAD_USER_INPUT"},
        )
    if len(label) > 32 or len(delivery_address) > 500 or len(details) > 255:
        raise GraphQLError(
            "Address fields exceed their maximum allowed length.",
            extensions={"code": "BAD_USER_INPUT"},
        )
    return label, delivery_address, details


def _profile_payload(account):
    return {
        "id": str(account.pk),
        "name": account.name,
        "phone": account.phone,
        "phone_is_verified": account.phone_is_verified,
        "email": account.identifier if "@" in account.identifier else "",
        "email_is_verified": account.email_is_verified,
        "notification_token": account.notification_token,
        "is_order_notification": account.is_order_notification,
        "is_offer_notification": account.is_offer_notification,
        "user_type": account.role,
        "is_active": account.is_active,
        "stripe_plan_id": None,
        "addresses": _customer_addresses(account),
        "favourite": account.favorite_restaurants,
    }


class AddFavourite(graphene.Mutation):
    class Arguments:
        id = graphene.String(required=True)

    Output = CustomerProfileType

    @staticmethod
    def mutate(_root, info, id):
        account = _customer_for_address_mutation(info)
        try:
            restaurant_id = str(int(id))
        except (TypeError, ValueError) as error:
            raise GraphQLError(
                "Restaurant ID must be a valid integer.",
                extensions={"code": "BAD_USER_INPUT"},
            ) from error

        if not Restaurant.objects.filter(pk=restaurant_id, is_active=True).exists():
            raise GraphQLError(
                "Restaurant not found.",
                extensions={"code": "NOT_FOUND"},
            )

        with transaction.atomic():
            account = DemoAccount.objects.select_for_update().get(pk=account.pk)
            favorites = list(account.favorite_restaurants)
            if restaurant_id in favorites:
                favorites.remove(restaurant_id)
            else:
                favorites.append(restaurant_id)
            account.favorite_restaurants = favorites
            account.save(update_fields=["favorite_restaurants"])
        return _profile_payload(account)


class CreateAddress(graphene.Mutation):
    class Arguments:
        address_input = AddressInput(required=True, name="addressInput")

    Output = CustomerProfileType

    @staticmethod
    def mutate(_root, info, address_input):
        account = _customer_for_address_mutation(info)
        longitude, latitude = _address_coordinates(address_input)
        label, delivery_address, details = _address_fields(address_input)

        with transaction.atomic():
            account = DemoAccount.objects.select_for_update().get(pk=account.pk)
            has_selected_address = account.addresses.filter(selected=True).exists()
            address = CustomerAddress.objects.create(
                user=account,
                label=label,
                delivery_address=delivery_address,
                details=details,
                longitude=longitude,
                latitude=latitude,
                selected=not has_selected_address,
            )
        return {**_profile_payload(account), "saved_address": _address_payload(address)}


class EditAddress(graphene.Mutation):
    class Arguments:
        address_input = AddressInput(required=True, name="addressInput")

    Output = CustomerProfileType

    @staticmethod
    def mutate(_root, info, address_input):
        account = _customer_for_address_mutation(info)
        address_id = address_input.id
        if not address_id:
            raise GraphQLError(
                "Address ID is required.",
                extensions={"code": "BAD_USER_INPUT"},
            )
        address_id = _address_id(address_id)
        longitude, latitude = _address_coordinates(address_input)
        label, delivery_address, details = _address_fields(address_input)

        with transaction.atomic():
            account = DemoAccount.objects.select_for_update().get(pk=account.pk)
            address = (
                CustomerAddress.objects.select_for_update()
                .filter(pk=address_id, user=account)
                .first()
            )
            if address is None:
                raise GraphQLError(
                    "Address not found.",
                    extensions={"code": "NOT_FOUND"},
                )
            address.label = label
            address.delivery_address = delivery_address
            address.details = details
            address.longitude = longitude
            address.latitude = latitude
            address.save(
                update_fields=[
                    "label",
                    "delivery_address",
                    "details",
                    "longitude",
                    "latitude",
                    "updated_at",
                ]
            )
        return {**_profile_payload(account), "saved_address": _address_payload(address)}


class DeleteAddress(graphene.Mutation):
    class Arguments:
        id = graphene.ID(required=True)

    Output = CustomerProfileType

    @staticmethod
    def mutate(_root, info, id):
        account = _customer_for_address_mutation(info)
        address_id = _address_id(id)
        with transaction.atomic():
            account = DemoAccount.objects.select_for_update().get(pk=account.pk)
            address = (
                CustomerAddress.objects.select_for_update()
                .filter(pk=address_id, user=account)
                .first()
            )
            if address is None:
                raise GraphQLError(
                    "Address not found.",
                    extensions={"code": "NOT_FOUND"},
                )
            was_selected = address.selected
            address.delete()
            if was_selected:
                replacement = account.addresses.order_by("-created_at").first()
                if replacement:
                    replacement.selected = True
                    replacement.save(update_fields=["selected", "updated_at"])
        return _profile_payload(account)


class SelectAddress(graphene.Mutation):
    class Arguments:
        id = graphene.String(required=True)

    Output = CustomerProfileType

    @staticmethod
    def mutate(_root, info, id):
        account = _customer_for_address_mutation(info)
        address_id = _address_id(id)
        with transaction.atomic():
            account = DemoAccount.objects.select_for_update().get(pk=account.pk)
            address = (
                CustomerAddress.objects.select_for_update()
                .filter(pk=address_id, user=account)
                .first()
            )
            if address is None:
                raise GraphQLError(
                    "Address not found.",
                    extensions={"code": "NOT_FOUND"},
                )
            account.addresses.filter(selected=True).exclude(pk=address.pk).update(
                selected=False
            )
            if not address.selected:
                address.selected = True
                address.save(update_fields=["selected", "updated_at"])
        return _profile_payload(account)


class PlaceSingleVendorOrder(graphene.Mutation):
    class Arguments:
        payment_method = graphene.String(required=True, name="paymentMethod")
        address = AddressInput(required=True)
        tipping = graphene.Float(required=True)
        order_date = graphene.String(required=True, name="orderDate")
        is_picked_up = graphene.Boolean(required=True, name="isPickedUp")
        special_instructions = graphene.String(name="specialInstructions")
        coupon_code = graphene.String(name="couponCode")
        instructions = graphene.String()
        schedule_data = ScheduleDataInput(name="scheduleData")
        is_priority = graphene.Boolean(name="isPriority")
        idempotency_key = graphene.String(name="idempotencyKey")
        checkout_quote_id = graphene.String(name="checkoutQuoteId")

    Output = OrderStubType

    @staticmethod
    @transaction.atomic
    def mutate(
        _root,
        info,
        payment_method,
        address,
        tipping,
        order_date,
        is_picked_up,
        special_instructions=None,
        coupon_code=None,
        instructions=None,
        schedule_data=None,
        is_priority=False,
        idempotency_key=None,
        checkout_quote_id=None,
    ):
        from catalog import schema as catalog_schema

        account = catalog_schema._single_vendor_customer(info)
        account = DemoAccount.objects.select_for_update().get(pk=account.pk)
        if idempotency_key and len(idempotency_key) > 100:
            raise GraphQLError(
                "Idempotency key is too long.",
                extensions={"code": "BAD_USER_INPUT"},
            )
        if idempotency_key:
            existing = SingleVendorOrder.objects.filter(
                customer=account,
                idempotency_key=idempotency_key,
            ).first()
            if existing:
                return catalog_schema._order_payload(existing)

        if payment_method.upper() != "COD":
            raise GraphQLError(
                "Only cash on delivery or pickup is enabled in the local backend.",
                extensions={"code": "PAYMENT_METHOD_UNAVAILABLE"},
            )
        if coupon_code:
            raise GraphQLError(
                "Coupons are not configured in the local backend.",
                extensions={"code": "COUPON_UNAVAILABLE"},
            )
        if is_priority:
            raise GraphQLError(
                "Priority delivery is not configured in the local backend.",
                extensions={"code": "OPTION_UNAVAILABLE"},
            )
        if schedule_data and schedule_data.is_scheduled:
            raise GraphQLError(
                "Scheduled ordering is not configured for this store.",
                extensions={"code": "SCHEDULE_UNAVAILABLE"},
            )
        if not checkout_quote_id:
            raise GraphQLError(
                "Refresh checkout before placing the order.",
                extensions={"code": "CHECKOUT_QUOTE_REQUIRED"},
            )

        try:
            quote = signing.loads(
                checkout_quote_id,
                salt="enatega.single-vendor.checkout",
                max_age=600,
            )
        except signing.BadSignature as error:
            raise GraphQLError(
                "Checkout quote is invalid or expired. Refresh checkout.",
                extensions={"code": "CHECKOUT_QUOTE_INVALID"},
            ) from error

        cart_data = catalog_schema._single_vendor_cart_data(account)
        if (
            quote.get("customer") != str(account.pk)
            or quote.get("cartRevision") != cart_data["cart"].revision
            or quote.get("isPickup") != bool(is_picked_up)
            or Decimal(quote.get("subtotal", "-1"))
            != cart_data["discounted_total"]
        ):
            raise GraphQLError(
                "Your cart changed. Refresh checkout before placing the order.",
                extensions={"code": "CHECKOUT_QUOTE_STALE"},
            )
        if not cart_data["foods"]:
            raise GraphQLError(
                "Your cart is empty.",
                extensions={"code": "EMPTY_CART"},
            )

        try:
            tip_amount = Decimal(str(tipping))
            parsed_order_date = parse_datetime(order_date)
        except (ValueError, TypeError, ArithmeticError) as error:
            raise GraphQLError(
                "Order date or tip is invalid.",
                extensions={"code": "BAD_USER_INPUT"},
            ) from error
        if (
            not tip_amount.is_finite()
            or tip_amount < 0
            or tip_amount > Decimal("1000")
            or parsed_order_date is None
        ):
            raise GraphQLError(
                "Order date or tip is invalid.",
                extensions={"code": "BAD_USER_INPUT"},
            )
        if timezone.is_naive(parsed_order_date):
            parsed_order_date = timezone.make_aware(parsed_order_date)

        try:
            latitude = Decimal(address.latitude)
            longitude = Decimal(address.longitude)
        except (ValueError, TypeError, ArithmeticError) as error:
            raise GraphQLError(
                "Delivery coordinates are invalid.",
                extensions={"code": "BAD_USER_INPUT"},
            ) from error
        if (
            not is_picked_up
            and (
                not address.delivery_address.strip()
                or not Decimal("-90") <= latitude <= Decimal("90")
                or not Decimal("-180") <= longitude <= Decimal("180")
            )
        ):
            raise GraphQLError(
                "A valid delivery address is required.",
                extensions={"code": "BAD_USER_INPUT"},
            )

        delivery_charges = Decimal(quote.get("deliveryCharges", "0"))
        order_amount = (
            cart_data["discounted_total"] + delivery_charges + tip_amount
        )
        items = [
            {
                "foodId": food["food_id"],
                "title": food["food_title"],
                "image": food["food_image"],
                "quantity": variation["quantity"],
                "variationId": variation["variation_id"],
                "variationTitle": variation["variation_title"],
                "price": str(variation["discounted_unit_price"]),
            }
            for food in cart_data["foods"]
            for variation in food["variations"]
        ]
        order = SingleVendorOrder.objects.create(
            customer=account,
            business=BusinessProfile.objects.filter(
                mode=BusinessProfile.Mode.SINGLE
            ).first(),
            order_id=f"SV-{uuid4().hex[:12].upper()}",
            idempotency_key=idempotency_key or "",
            status="PENDING",
            payment_method="COD",
            payment_status="PENDING",
            currency="CRC",
            exchange_rate_to_usd=ExchangeRate.objects.filter(pk=1)
            .values_list("sell_rate", flat=True)
            .first(),
            order_amount=order_amount,
            delivery_charges=delivery_charges,
            tipping=tip_amount,
            is_picked_up=is_picked_up,
            order_date=parsed_order_date,
            address={
                "label": address.label,
                "deliveryAddress": address.delivery_address,
                "details": address.details or "",
                "latitude": str(latitude),
                "longitude": str(longitude),
            },
            items=items,
            instructions=(instructions or special_instructions or "").strip(),
        )
        queue_business_event(
            order.business,
            "new_order",
            "Nuevo pedido",
            f"Pedido {order.order_id} recibido.",
            {"orderId": order.order_id, "screen": "orders"},
        )
        cart = cart_data["cart"]
        cart.items = []
        cart.revision += 1
        cart.save(update_fields=["items", "revision", "updated_at"])
        return catalog_schema._order_payload(order)


class PlaceOrder(graphene.Mutation):
    class Arguments:
        payment_method = graphene.String(required=True, name="paymentMethod")
        address = AddressInput(required=True)
        tipping = graphene.Float(required=True)
        order_date = graphene.String(required=True, name="orderDate")
        is_picked_up = graphene.Boolean(required=True, name="isPickedUp")
        special_instructions = graphene.String(name="specialInstructions")
        coupon_code = graphene.String(name="couponCode")
        instructions = graphene.String()
        schedule_data = ScheduleDataInput(name="scheduleData")
        is_priority = graphene.Boolean(name="isPriority")
        idempotency_key = graphene.String(name="idempotencyKey")
        checkout_quote_id = graphene.String(name="checkoutQuoteId")
        restaurant = graphene.String()
        order_input = graphene.List(OrderInput, name="orderInput")
        taxation_amount = graphene.Float(name="taxationAmount")
        delivery_charges = graphene.Float(name="deliveryCharges")
        requested_vehicle = graphene.String(name="requestedVehicle")
        quoted_rider_rate = graphene.Decimal(name="quotedRiderRate")
        delivery_quote_id = graphene.String(name="deliveryQuoteId")

    Output = OrderStubType

    @staticmethod
    @transaction.atomic
    def mutate(
        _root,
        info,
        payment_method,
        address,
        tipping,
        order_date,
        is_picked_up,
        restaurant=None,
        order_input=None,
        taxation_amount=0,
        delivery_charges=0,
        coupon_code=None,
        instructions=None,
        requested_vehicle=None,
        quoted_rider_rate=None,
        delivery_quote_id=None,
        **kwargs,
    ):
        if not restaurant:
            if (
                requested_vehicle is not None
                or quoted_rider_rate is not None
                or delivery_quote_id is not None
            ):
                raise GraphQLError(
                    "La selección de vehículo no está disponible para este pedido.",
                    extensions={"code": "BAD_USER_INPUT"},
                )
            return PlaceSingleVendorOrder.mutate(
                _root,
                info,
                payment_method=payment_method,
                address=address,
                tipping=tipping,
                order_date=order_date,
                is_picked_up=is_picked_up,
                coupon_code=coupon_code,
                instructions=instructions,
                **{
                    key: value
                    for key, value in kwargs.items()
                    if key
                    in {
                        "special_instructions",
                        "schedule_data",
                        "is_priority",
                        "idempotency_key",
                        "checkout_quote_id",
                    }
                },
            )

        account = _account_from_request(info.context)
        if not account or account.role != DemoAccount.Role.CUSTOMER:
            raise GraphQLError(
                "Customer authentication required.",
                extensions={"code": "UNAUTHENTICATED"},
            )
        if payment_method.upper() != "COD":
            raise GraphQLError(
                "Only cash on delivery is enabled in the local backend.",
                extensions={"code": "PAYMENT_METHOD_UNAVAILABLE"},
            )
        if coupon_code:
            raise GraphQLError(
                "Coupons are not configured in the local backend.",
                extensions={"code": "COUPON_UNAVAILABLE"},
            )
        if requested_vehicle is not None:
            if (
                is_picked_up
                or requested_vehicle not in RiderProfile.VehicleType.values
                or quoted_rider_rate is None
                or not quoted_rider_rate.is_finite()
                or quoted_rider_rate < 0
            ):
                raise GraphQLError(
                    "Selecciona un vehículo y una tarifa válidos para la entrega.",
                    extensions={"code": "BAD_USER_INPUT"},
                )
        elif quoted_rider_rate is not None:
            raise GraphQLError(
                "Selecciona un vehículo para la tarifa indicada.",
                extensions={"code": "BAD_USER_INPUT"},
            )
        if delivery_quote_id and (
            requested_vehicle is not None
            or quoted_rider_rate is not None
            or is_picked_up
        ):
            raise GraphQLError(
                "La cotización automática no admite vehículo manual ni retiro en tienda.",
                extensions={"code": "BAD_USER_INPUT"},
            )
        if not order_input:
            raise GraphQLError(
                "The order must contain at least one product.",
                extensions={"code": "BAD_USER_INPUT"},
            )

        try:
            tip_amount = Decimal(str(tipping))
            tax_amount = Decimal(str(taxation_amount or 0))
            delivery_amount = Decimal(str(delivery_charges or 0))
            latitude = Decimal(address.latitude)
            longitude = Decimal(address.longitude)
            parsed_order_date = parse_datetime(order_date)
        except (InvalidOperation, TypeError, ValueError, ArithmeticError) as error:
            raise GraphQLError(
                "Order totals, address, or date are invalid.",
                extensions={"code": "BAD_USER_INPUT"},
            ) from error
        if (
            not tip_amount.is_finite()
            or not tax_amount.is_finite()
            or not delivery_amount.is_finite()
            or min(tip_amount, tax_amount, delivery_amount) < 0
            or tip_amount > Decimal("10000")
            or parsed_order_date is None
            or not latitude.is_finite()
            or not longitude.is_finite()
            or not Decimal("-90") <= latitude <= Decimal("90")
            or not Decimal("-180") <= longitude <= Decimal("180")
            or (not is_picked_up and latitude == 0 and longitude == 0)
            or (not is_picked_up and not address.delivery_address.strip())
        ):
            raise GraphQLError(
                "Order totals, address, or date are invalid.",
                extensions={"code": "BAD_USER_INPUT"},
            )
        if timezone.is_naive(parsed_order_date):
            parsed_order_date = timezone.make_aware(parsed_order_date)

        try:
            restaurant_id = int(restaurant)
        except (TypeError, ValueError):
            restaurant_id = None
        restaurant_query = Restaurant.objects.filter(slug=restaurant)
        if restaurant_id is not None:
            restaurant_query = Restaurant.objects.filter(
                Q(slug=restaurant) | Q(pk=restaurant_id)
            )
        restaurant_obj = restaurant_query.select_for_update().first()
        business = (
            BusinessProfile.objects.filter(
                restaurant=restaurant_obj,
                mode=BusinessProfile.Mode.MULTI,
                owner__is_active=True,
            ).first()
            if restaurant_obj
            else None
        )
        if business is None:
            raise GraphQLError(
                "This restaurant is not registered to receive local orders.",
                extensions={"code": "BUSINESS_NOT_FOUND"},
            )
        if not restaurant_is_open(restaurant_obj):
            raise GraphQLError(
                "This restaurant is closed or not accepting orders.",
                extensions={"code": "RESTAURANT_UNAVAILABLE"},
            )
        delivery_quote = None
        if delivery_quote_id:
            try:
                delivery_quote = load_delivery_quote(
                    delivery_quote_id,
                    account,
                    business,
                )
            except ValueError as error:
                raise GraphQLError(
                    str(error),
                    extensions={"code": "DELIVERY_QUOTE_INVALID"},
                ) from error

        items = []
        subtotal = Decimal("0")
        for item_input in order_input:
            quantity = item_input.quantity
            if quantity is None or quantity < 1 or quantity > 99:
                raise GraphQLError(
                    "Product quantities must be between 1 and 99.",
                    extensions={"code": "BAD_USER_INPUT"},
                )
            if item_input.addons:
                raise GraphQLError(
                    "Product add-ons are not configured in the local backend.",
                    extensions={"code": "ADDONS_UNAVAILABLE"},
                )
            product = Product.objects.filter(
                pk=item_input.food,
                business=business,
                is_active=True,
                is_out_of_stock=False,
            ).first()
            variation = ProductVariation.objects.filter(
                pk=item_input.variation,
                product=product,
                is_active=True,
                is_out_of_stock=False,
            ).first() if product else None
            if product is None or variation is None:
                raise GraphQLError(
                    "A product in this order is unavailable.",
                    extensions={"code": "PRODUCT_UNAVAILABLE"},
                )
            unit_price = variation.price
            deal = ProductDeal.objects.filter(
                ProductDeal.live_filter(), variation=variation
            ).first()
            if deal:
                if deal.discount_type == ProductDeal.DiscountType.PERCENTAGE:
                    unit_price *= Decimal("1") - deal.discount_value / Decimal("100")
                else:
                    unit_price = max(
                        Decimal("0"), unit_price - deal.discount_value
                    )
            unit_price = unit_price.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
            line_total = unit_price * quantity
            subtotal += line_total
            items.append(
                {
                    "id": str(uuid4()),
                    "foodId": str(product.pk),
                    "food": str(product.pk),
                    "title": product.title,
                    "description": product.description,
                    "image": product.image,
                    "quantity": quantity,
                    "variationId": str(variation.pk),
                    "variationTitle": variation.title,
                    "variationPrice": str(variation.price),
                    "price": str(unit_price),
                    "unitPrice": str(unit_price),
                    "itemTotal": str(line_total),
                    "specialInstructions": item_input.special_instructions or "",
                }
            )

        if subtotal < restaurant_obj.minimum_order:
            raise GraphQLError(
                "The order does not meet the restaurant's minimum order amount.",
                extensions={"code": "MINIMUM_ORDER_NOT_MET"},
            )
        try:
            tax_rate = Decimal(str(restaurant_obj.tax))
            server_delivery_amount = (
                delivery_quote["rider_rate"]
                if delivery_quote
                else (
                    Decimal("0")
                    if requested_vehicle
                    else delivery_rate(business)
                )
            )
        except (InvalidOperation, TypeError, ValueError) as error:
            raise GraphQLError(
                "The restaurant delivery settings are invalid.",
                extensions={"code": "INVALID_DELIVERY_SETTINGS"},
            ) from error
        if (
            not tax_rate.is_finite()
            or tax_rate < 0
            or tax_rate > 100
            or not server_delivery_amount.is_finite()
            or server_delivery_amount < 0
        ):
            raise GraphQLError(
                "The restaurant delivery settings are invalid.",
                extensions={"code": "INVALID_DELIVERY_SETTINGS"},
            )
        tax_amount = (subtotal * tax_rate / Decimal("100")).quantize(
            Decimal("0.01"), rounding=ROUND_HALF_UP
        )
        rider_rate = None
        if requested_vehicle:
            configuration, _created = StoreConfiguration.objects.select_for_update().get_or_create(pk=1)
            rider_rate = getattr(configuration, f"{requested_vehicle}_rider_rate")
            if rider_rate != quoted_rider_rate:
                raise GraphQLError(
                    "La tarifa de entrega cambió. Revisa las tarifas y selecciona de nuevo el vehículo.",
                    extensions={"code": "RIDER_RATE_CHANGED"},
                )
            server_delivery_amount = rider_rate
        elif delivery_quote:
            rider_rate = delivery_quote["rider_rate"]
        quoted_delivery_amount = delivery_amount
        delivery_amount = (
            delivery_quote["delivery_charges"]
            if delivery_quote
            else (
                Decimal("0")
                if is_picked_up or restaurant_obj.free_delivery
                else server_delivery_amount
            )
        )
        if (requested_vehicle or delivery_quote) and quoted_delivery_amount != delivery_amount:
            raise GraphQLError(
                "El costo de entrega cambió. Revisa el pedido y selecciona de nuevo el vehículo.",
                extensions={"code": "DELIVERY_PRICE_CHANGED"},
            )
        if not is_picked_up and (
            not Decimal("-90") <= latitude <= Decimal("90")
            or not Decimal("-180") <= longitude <= Decimal("180")
        ):
            raise GraphQLError(
                "A valid delivery address is required.",
                extensions={"code": "BAD_USER_INPUT"},
            )
        total_amount = subtotal + delivery_amount + tip_amount + tax_amount
        if total_amount > Decimal("99999999.99"):
            raise GraphQLError(
                "El total del pedido supera el límite permitido.",
                extensions={"code": "BAD_USER_INPUT"},
            )
        order = MultiVendorOrder.objects.create(
            customer=account,
            business=business,
            order_id=f"MV-{uuid4().hex[:12].upper()}",
            status="PENDING",
            payment_method="COD",
            payment_status="PENDING",
            currency="CRC",
            exchange_rate_to_usd=ExchangeRate.objects.filter(pk=1)
            .values_list("sell_rate", flat=True)
            .first(),
            order_amount=total_amount,
            delivery_charges=delivery_amount,
            requested_vehicle=requested_vehicle or "",
            rider_rate=rider_rate,
            tipping=tip_amount,
            taxation_amount=tax_amount,
            is_picked_up=is_picked_up,
            order_date=parsed_order_date,
            address={
                "label": address.label,
                "deliveryAddress": address.delivery_address,
                "details": address.details or "",
                "latitude": str(latitude),
                "longitude": str(longitude),
            },
            items=items,
            instructions=(instructions or "").strip(),
        )
        queue_business_event(
            business,
            "new_order",
            "Nuevo pedido",
            f"Pedido {order.order_id} recibido.",
            {"orderId": order.order_id, "screen": "orders"},
        )
        expected_time = timezone.now() + timedelta(
            minutes=business.restaurant.delivery_time
        )
        return {
            "id": str(order.pk),
            "order_id": order.order_id,
            "order_status": order.status,
            "status": order.status,
            "payment_method": order.payment_method,
            "payment_status": order.payment_status,
            "currency": order.currency,
            "exchange_rate_to_usd": (
                float(order.exchange_rate_to_usd)
                if order.exchange_rate_to_usd is not None
                else None
            ),
            "order_amount": float(order.order_amount),
            "paid_amount": 0,
            "delivery_charges": float(order.delivery_charges),
            "requested_vehicle": order.requested_vehicle or None,
            "rider_rate": order.rider_rate,
            "order_date": order.order_date.isoformat(),
            "expected_time": expected_time.isoformat(),
            "tipping": float(tip_amount),
            "taxation_amount": float(tax_amount),
            "created_at": order.created_at.isoformat(),
            "is_picked_up": is_picked_up,
            "instructions": order.instructions,
            "restaurant": {
                "id": str(restaurant_obj.pk),
                "name": restaurant_obj.name,
                "slug": restaurant_obj.slug,
                "image": restaurant_obj.image,
                "logo": restaurant_obj.logo,
                "address": restaurant_obj.address,
                "location": restaurant_obj.location,
            },
            "delivery_address": {
                "deliveryAddress": address.delivery_address,
                "details": address.details or "",
                "label": address.label,
                "latitude": str(latitude),
                "longitude": str(longitude),
            },
            "items": [
                {
                    "id": item["id"],
                    "food": item["food"],
                    "title": item["title"],
                    "description": item["description"],
                    "image": item["image"],
                    "quantity": item["quantity"],
                    "variation_title": item["variationTitle"],
                    "variation": {
                        "id": item["variationId"],
                        "title": item["variationTitle"],
                        "price": float(item["variationPrice"]),
                        "discounted": float(item["unitPrice"]),
                    },
                    "special_instructions": item["specialInstructions"],
                }
                for item in items
            ],
            "user": {
                "id": str(account.pk),
                "name": account.name,
                "email": account.identifier,
                "phone": account.phone,
            },
            "rider": None,
        }


class OwnerLogin(graphene.Mutation):
    class Arguments:
        email = graphene.String(required=True)
        password = graphene.String(required=True)

    Output = LoginPayload

    @staticmethod
    def mutate(_root, _info, email, password):
        return _login_payload(
            _authenticate(email, password, DemoAccount.Role.ADMIN)
        )


class CustomerLogin(graphene.Mutation):
    class Arguments:
        email = graphene.String()
        password = graphene.String()
        type = graphene.String(required=True)
        apple_id = graphene.String(name="appleId")
        id_token = graphene.String(name="idToken")
        name = graphene.String()
        notification_token = graphene.String(name="notificationToken")
        is_active = graphene.Boolean(name="isActive")

    Output = LoginPayload

    @staticmethod
    def mutate(
        _root,
        _info,
        email=None,
        password=None,
        type="default",
        id_token=None,
        notification_token=None,
        **_kwargs,
    ):
        if type.lower() == "google":
            mode = _info.context.headers.get(
                "X-App-Mode", DemoAccount.Mode.MULTI
            ).upper()
            return _google_login(id_token, mode, notification_token)
        if type.lower() not in ("default", "email", "password"):
            raise GraphQLError(
                "This social login provider is not supported.",
                extensions={"code": "SOCIAL_LOGIN_NOT_CONFIGURED"},
            )
        return _login_payload(
            _authenticate(email, password, DemoAccount.Role.CUSTOMER)
        )


class CreateUserInput(graphene.InputObjectType):
    phone = graphene.String()
    email = graphene.String()
    password = graphene.String()
    name = graphene.String()
    notification_token = graphene.String(name="notificationToken")
    apple_id = graphene.String(name="appleId")
    email_is_verified = graphene.Boolean(name="emailIsVerified")
    phone_is_verified = graphene.Boolean(name="phoneIsVerified")
    is_phone_exists = graphene.Boolean(name="isPhoneExists")
    mode = graphene.String()


class CreateUser(graphene.Mutation):
    class Arguments:
        user_input = CreateUserInput(required=True, name="userInput")

    Output = LoginPayload

    @staticmethod
    def mutate(_root, _info, user_input):
        email = (user_input.email or "").strip().lower()
        password = user_input.password or ""
        name = (user_input.name or "").strip()
        phone = (user_input.phone or "").strip()
        mode = (user_input.mode or DemoAccount.Mode.MULTI).upper()

        if not email or not password or not name:
            raise GraphQLError(
                "Name, email, and password are required.",
                extensions={"code": "BAD_USER_INPUT"},
            )
        try:
            validate_email(email)
        except ValidationError as error:
            raise GraphQLError(
                "Enter a valid email address.",
                extensions={"code": "BAD_USER_INPUT"},
            ) from error
        if not re.fullmatch(
            r"(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[.@$!%*?&])[A-Za-z\d.@$!%*?&]{6,}",
            password,
        ):
            raise GraphQLError(
                "Password must contain uppercase, lowercase, a number, a special character, and at least 6 characters.",
                extensions={"code": "BAD_USER_INPUT"},
            )
        if mode not in DemoAccount.Mode.values:
            raise GraphQLError(
                "Unsupported account mode.", extensions={"code": "BAD_USER_INPUT"}
            )

        configuration = StoreConfiguration.objects.filter(pk=1).first()
        if configuration is None:
            configuration = StoreConfiguration()
        email_is_verified = bool(
            user_input.email_is_verified or configuration.skip_email_verification
        )
        phone_is_verified = bool(
            user_input.phone_is_verified or configuration.skip_mobile_verification
        )

        try:
            with transaction.atomic():
                account = DemoAccount.objects.filter(
                    identifier__iexact=email,
                    role=DemoAccount.Role.CUSTOMER,
                ).first()
                is_new_user = account is None
                phone_owner = (
                    DemoAccount.objects.filter(
                        phone=phone,
                        role=DemoAccount.Role.CUSTOMER,
                        is_active=True,
                    )
                    .exclude(pk=account.pk if account else None)
                    .first()
                    if phone
                    else None
                )
                if phone_owner and not user_input.is_phone_exists:
                    raise GraphQLError(
                        "Phone number is already registered.",
                        extensions={"code": "PHONE_EXISTS"},
                    )
                if account is None:
                    account = DemoAccount.objects.create(
                        identifier=email,
                        role=DemoAccount.Role.CUSTOMER,
                        mode=mode,
                        password_hash=make_password(password),
                        name=name,
                        phone=phone,
                        notification_token=user_input.notification_token or "",
                        email_is_verified=email_is_verified,
                        phone_is_verified=phone_is_verified,
                    )
                else:
                    if (
                        account.role != DemoAccount.Role.CUSTOMER
                        or not account.is_active
                        or not check_password(password, account.password_hash)
                    ):
                        raise GraphQLError(
                            "Email is already registered.",
                            extensions={"code": "ACCOUNT_EXISTS"},
                        )
                    account.name = name
                    account.phone = phone or account.phone
                    account.notification_token = (
                        user_input.notification_token or account.notification_token
                    )
                    account.email_is_verified = (
                        account.email_is_verified or email_is_verified
                    )
                    account.phone_is_verified = (
                        account.phone_is_verified or phone_is_verified
                    )
                    account.save(
                        update_fields=[
                            "name",
                            "phone",
                            "notification_token",
                            "email_is_verified",
                            "phone_is_verified",
                        ]
                    )
        except IntegrityError as error:
            raise GraphQLError(
                "Email is already registered.",
                extensions={"code": "ACCOUNT_EXISTS"},
            ) from error

        payload = _login_payload(account)
        payload["is_new_user"] = is_new_user
        return payload


class RestaurantLogin(graphene.Mutation):
    class Arguments:
        username = graphene.String(required=True)
        password = graphene.String(required=True)
        notification_token = graphene.String(name="notificationToken")

    Output = StoreLoginPayload

    @staticmethod
    def mutate(_root, _info, username, password, **_kwargs):
        account = _authenticate(username, password, DemoAccount.Role.STORE)
        token, _, _, _ = _tokens(account)
        return {"token": token, "restaurant_id": str(account.restaurant_id)}


class RiderLogin(graphene.Mutation):
    class Arguments:
        username = graphene.String()
        password = graphene.String()
        notification_token = graphene.String(name="notificationToken")
        time_zone = graphene.String(required=True, name="timeZone")

    Output = RiderLoginPayload

    @staticmethod
    def mutate(
        _root,
        _info,
        username=None,
        password=None,
        notification_token=None,
        **_kwargs,
    ):
        account = _authenticate(username, password, DemoAccount.Role.RIDER)
        if not hasattr(account, "rider_profile"):
            raise GraphQLError(
                "La cuenta no tiene un perfil de repartidor. Contacta al administrador.",
                extensions={"code": "RIDER_PROFILE_MISSING"},
            )
        notification_token = (
            notification_token.strip()
            if isinstance(notification_token, str)
            else ""
        )
        if notification_token and len(notification_token) > 255:
            raise GraphQLError(
                "El token de notificaciones no es válido.",
                extensions={"code": "BAD_USER_INPUT"},
            )
        if notification_token:
            account.notification_token = notification_token
            account.save(update_fields=["notification_token"])
        token, _, _, _ = _tokens(account)
        return {"token": token, "user_id": str(account.pk)}


class EmailExist(graphene.Mutation):
    class Arguments:
        email = graphene.String(required=True)

    Output = EmailExistPayload

    @staticmethod
    def mutate(_root, _info, email):
        account = DemoAccount.objects.filter(
            identifier__iexact=email.strip(),
            role=DemoAccount.Role.CUSTOMER,
            is_active=True,
        ).first()
        return {"id": str(account.pk)} if account else None


class PhoneExist(graphene.Mutation):
    class Arguments:
        phone = graphene.String(required=True)

    Output = EmailExistPayload

    @staticmethod
    def mutate(_root, _info, phone):
        account = DemoAccount.objects.filter(
            phone=phone.strip(),
            role=DemoAccount.Role.CUSTOMER,
            is_active=True,
        ).first()
        return {"id": str(account.pk)} if account else None


class MetricsGeneral(graphene.Mutation):
    Output = MetricsPayload

    @staticmethod
    def mutate(_root, _info):
        expires_at = timezone.now() + timedelta(minutes=30)
        token = signing.dumps(
            {"public": True}, salt=PUBLIC_TOKEN_SALT
        )
        return {
            "excellence": token,
            "topgun": token,
            "experience": token,
            "skydiver": token,
            "rider": token,
            "haha": token,
            "hehe": expires_at,
            "huhu": token,
            "yoyo": token,
            "turu": token,
        }


class SaveRiderRates(graphene.Mutation):
    class Arguments:
        bicycle = graphene.Decimal(required=True)
        motorbike = graphene.Decimal(required=True)
        car = graphene.Decimal(required=True)

    Output = RiderRatesType

    @staticmethod
    def mutate(_root, info, bicycle, motorbike, car):
        _require_admin(info)
        rates = {"bicycle": bicycle, "motorbike": motorbike, "car": car}
        for value in rates.values():
            if (
                not value.is_finite()
                or value < 0
                or value > Decimal("99999999.99")
                or value.as_tuple().exponent < -2
            ):
                raise GraphQLError(
                    "Las tarifas deben ser montos válidos no negativos con hasta dos decimales.",
                    extensions={"code": "BAD_USER_INPUT"},
                )
        with transaction.atomic():
            configuration, _created = StoreConfiguration.objects.select_for_update().get_or_create(pk=1)
            configuration.bicycle_rider_rate = bicycle
            configuration.motorbike_rider_rate = motorbike
            configuration.car_rider_rate = car
            configuration.save(update_fields=["bicycle_rider_rate", "motorbike_rider_rate", "car_rider_rate"])
        return _rider_rates_payload(configuration)


class BannerInput(graphene.InputObjectType):
    id = graphene.ID(name="_id")
    title = graphene.String(required=True)
    description = graphene.String()
    file = graphene.String()
    action = graphene.String()
    screen = graphene.String()


class CreateBanner(graphene.Mutation):
    class Arguments:
        banner_input = BannerInput(required=True, name="bannerInput")

    Output = BannerType

    @staticmethod
    def mutate(_root, info, banner_input):
        return _save_admin_banner(info, banner_input)


class EditBanner(graphene.Mutation):
    class Arguments:
        banner_input = BannerInput(required=True, name="bannerInput")

    Output = CreateBanner.Output

    @staticmethod
    def mutate(_root, info, banner_input):
        return _save_admin_banner(info, banner_input, edit=True)


class ZoneInput(graphene.InputObjectType):
    id = graphene.ID(name="_id")
    title = graphene.String(required=True)
    description = graphene.String()
    coordinates = GenericScalar(required=True)


def _save_admin_zone(info, zone, edit=False):
    _require_admin(info)
    title = zone.title.strip()
    description = (zone.get("description") or "").strip()
    coordinates = zone.coordinates
    valid_ring = (
        isinstance(coordinates, list)
        and len(coordinates) == 1
        and isinstance(coordinates[0], list)
        and 2 <= len(coordinates[0]) <= 501
    )
    if valid_ring:
        ring = coordinates[0]
        valid_ring = all(
            isinstance(point, list)
            and len(point) == 2
            and all(
                not isinstance(value, bool)
                and (isinstance(value, int) or (isinstance(value, float) and isfinite(value)))
                for value in point
            )
            and -180 <= point[0] <= 180
            and -90 <= point[1] <= 90
            for point in ring
        ) and ring[0] == ring[-1] and (len(ring) == 2 or len(ring) >= 4)
    if not title or len(title) > 35 or len(description) > 100 or not valid_ring:
        raise GraphQLError("Introduce un nombre y coordenadas de zona válidos.", extensions={"code": "BAD_USER_INPUT"})

    item = None
    if edit:
        zone_id = str(zone.get("id") or "")
        if zone_id.isdigit():
            item = DeliveryZone.objects.filter(pk=int(zone_id)).first()
        if item is None:
            raise GraphQLError("Zona no encontrada.", extensions={"code": "BAD_USER_INPUT"})
    else:
        item = DeliveryZone()
    item.title = title
    item.description = description
    item.location = {"coordinates": coordinates}
    item.save()
    return item


class CreateZone(graphene.Mutation):
    class Arguments:
        zone = ZoneInput(required=True)

    Output = DeliveryZoneType

    @staticmethod
    def mutate(_root, info, zone):
        return _save_admin_zone(info, zone)


class EditZone(graphene.Mutation):
    class Arguments:
        zone = ZoneInput(required=True)

    Output = DeliveryZoneType

    @staticmethod
    def mutate(_root, info, zone):
        return _save_admin_zone(info, zone, edit=True)


def _save_admin_banner(info, banner_input, edit=False):
    from catalog.models import Banner
    from catalog.visual_editor_views import _save

    _require_admin(info)
    item = None
    if edit:
        item = Banner.objects.filter(
            pk=banner_input.get("id"), storefront=Banner.Storefront.MULTI
        ).first()
        if item is None:
            raise GraphQLError("Banner no encontrado.")
    data = {
        "title": banner_input.title,
        "description": banner_input.get("description") or "",
        "image": banner_input.get("file") or "",
        "action": banner_input.get("action") or "",
        "screen": banner_input.get("screen") or "",
        "isActive": item.is_active if item else True,
        "shopType": item.shop_type if item else "",
        "slug": item.slug if item else "",
    }
    if data["action"] == "Navigate Specific Restaurant" and data["screen"]:
        if not data["screen"].isdigit():
            raise GraphQLError("El negocio seleccionado no es válido.")
        restaurant = Restaurant.objects.filter(
            Q(business_profile__isnull=True) | Q(business_profile__mode=BusinessProfile.Mode.MULTI),
            pk=int(data["screen"]),
        ).first()
        if restaurant is None:
            raise GraphQLError("El negocio seleccionado no está disponible.")
        data["slug"], data["shopType"] = restaurant.slug, restaurant.shop_type
    elif not item or item.action != data["action"] or item.screen != data["screen"]:
        data["slug"], data["shopType"] = "", ""
    try:
        return _save("banners", data, item)
    except ValueError as error:
        raise GraphQLError(str(error)) from error


class Mutation(graphene.ObjectType):
    submit_driver_application = SubmitDriverApplication.Field()
    review_driver_application = ReviewDriverApplication.Field()
    owner_login = OwnerLogin.Field()
    login = CustomerLogin.Field()
    create_user = CreateUser.Field()
    restaurant_login = RestaurantLogin.Field()
    rider_login = RiderLogin.Field()
    assign_order = AssignOrder.Field()
    respond_rider_order_offer = RespondRiderOrderOffer.Field()
    update_order_status_rider = UpdateOrderStatusRider.Field()
    update_rider_location = UpdateRiderLocation.Field()
    save_rider_bank_details = SaveRiderBankDetails.Field()
    edit_rider = EditRider.Field()
    delete_rider = DeleteRider.Field()
    toggle_availablity = ToggleRiderAvailability.Field()
    email_exist = EmailExist.Field()
    phone_exist = PhoneExist.Field()
    metrics_general = MetricsGeneral.Field()
    add_favourite = AddFavourite.Field()
    create_address = CreateAddress.Field()
    edit_address = EditAddress.Field()
    delete_address = DeleteAddress.Field()
    select_address = SelectAddress.Field()
    user_cart_data = UpdateSingleVendorCart.Field()
    update_user_cart_count = UpdateSingleVendorCartCount.Field()
    clear_cart = ClearSingleVendorCart.Field()
    toggle_favorite_food_single_vendor = ToggleFavoriteFoodSingleVendor.Field()
    place_order = PlaceOrder.Field()
    save_rider_rates = SaveRiderRates.Field()
    create_banner = CreateBanner.Field()
    edit_banner = EditBanner.Field()
    create_zone = CreateZone.Field()
    edit_zone = EditZone.Field()
    request_taxi = RequestTaxi.Field()
    cancel_taxi_trip = CancelTaxiTrip.Field()
    customer_respond_taxi_cancellation = CustomerRespondTaxiCancellation.Field()
    driver_respond_taxi_cancellation = DriverRespondTaxiCancellation.Field()
    taxi_respond_offer = TaxiRespondOffer.Field()
    taxi_mark_picked_up = TaxiMarkPickedUp.Field()
    taxi_mark_arrived = TaxiMarkArrived.Field()
    taxi_complete_trip = TaxiCompleteTrip.Field()
    taxi_release_trip = TaxiReleaseTrip.Field()
    taxi_set_seats = TaxiSetSeats.Field()
    taxi_update_preferences = TaxiUpdatePreferences.Field()
    save_taxi_configuration = SaveTaxiConfiguration.Field()
    save_taxi_base_center = SaveTaxiBaseCenter.Field()
    save_taxi_road_segment = SaveTaxiRoadSegment.Field()
    delete_taxi_road_segment = DeleteTaxiRoadSegment.Field()
    save_taxi_place = SaveTaxiPlace.Field()
    delete_taxi_place = DeleteTaxiPlace.Field()
    save_taxi_fare = SaveTaxiFare.Field()
    delete_taxi_fare = DeleteTaxiFare.Field()
    save_taxi_driver = SaveTaxiDriver.Field()
    save_taxi_vehicle_type = SaveTaxiVehicleType.Field()


schema = graphene.Schema(query=Query, mutation=Mutation)
