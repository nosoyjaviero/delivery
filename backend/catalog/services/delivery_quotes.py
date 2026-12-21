from datetime import timedelta
from decimal import Decimal, InvalidOperation

from django.core import signing
from django.utils import timezone

from catalog.models import BusinessProfile, StoreConfiguration
from catalog.services.rider_dispatch import (
    MAX_SEARCH_RADIUS_KM,
    PickupLocationRequired,
    ranked_available_riders,
)

QUOTE_SALT = "catalog.multivendor.delivery-quote"
QUOTE_MAX_AGE_SECONDS = 10 * 60


def create_delivery_quote(customer, business):
    if business.mode != BusinessProfile.Mode.MULTI or not business.restaurant_id:
        raise ValueError("Este negocio no admite pedidos multivendedor.")

    candidates, _profiles, _all_profiles, pickup_location = ranked_available_riders(
        business
    )
    if pickup_location[0] is None:
        raise PickupLocationRequired(
            "El negocio todavía no tiene una ubicación de recogida configurada."
        )

    configuration, _created = StoreConfiguration.objects.get_or_create(pk=1)
    pricing_vehicle = (
        "bicycle"
        if any(candidate.vehicle_type == "bicycle" for candidate in candidates)
        else "motorbike"
    )
    rider_rate = Decimal(
        getattr(configuration, f"{pricing_vehicle}_rider_rate")
    ).quantize(Decimal("0.01"))
    delivery_charge = (
        Decimal("0.00") if business.restaurant.free_delivery else rider_rate
    )
    payload = {
        "customer": str(customer.pk),
        "business": str(business.pk),
        "pricingVehicle": pricing_vehicle,
        "riderRate": str(rider_rate),
        "deliveryCharges": str(delivery_charge),
        "searchRadiusKm": MAX_SEARCH_RADIUS_KM,
    }

    return {
        "quote_id": signing.dumps(payload, salt=QUOTE_SALT),
        "pricing_vehicle": pricing_vehicle,
        "rider_rate": rider_rate,
        "delivery_charges": delivery_charge,
        "expires_at": timezone.now() + timedelta(seconds=QUOTE_MAX_AGE_SECONDS),
    }


def load_delivery_quote(quote_id, customer, business):
    try:
        payload = signing.loads(
            quote_id,
            salt=QUOTE_SALT,
            max_age=QUOTE_MAX_AGE_SECONDS,
        )
        if (
            payload.get("customer") != str(customer.pk)
            or payload.get("business") != str(business.pk)
            or payload.get("pricingVehicle") not in {"bicycle", "motorbike"}
        ):
            raise ValueError
        rider_rate = Decimal(payload["riderRate"])
        delivery_charges = Decimal(payload["deliveryCharges"])
        if (
            not rider_rate.is_finite()
            or rider_rate < 0
            or not delivery_charges.is_finite()
            or delivery_charges < 0
            or delivery_charges > rider_rate
        ):
            raise ValueError
    except (
        signing.BadSignature,
        KeyError,
        InvalidOperation,
        TypeError,
        ValueError,
    ) as error:
        raise ValueError(
            "La cotización de entrega venció o no corresponde a este pedido. Actualiza el checkout."
        ) from error

    return {
        "pricing_vehicle": payload["pricingVehicle"],
        "rider_rate": rider_rate,
        "delivery_charges": delivery_charges,
    }
