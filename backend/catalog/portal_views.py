import json
import math
import secrets
from decimal import Decimal, InvalidOperation
from zoneinfo import ZoneInfo

from django.conf import settings
from django.contrib.auth.hashers import check_password, make_password
from django.core import signing
from django.core.exceptions import ValidationError
from django.core.validators import validate_email
from django.db import IntegrityError, transaction
from django.db.models import Q
from django.http import JsonResponse
from django.utils import timezone
from django.utils.dateparse import parse_datetime
from django.utils.text import slugify
from django.views.decorators.http import require_http_methods
from google.auth.exceptions import GoogleAuthError
from google.auth.transport.requests import Request as GoogleAuthRequest
from google.oauth2 import id_token as google_id_token

from accounts.models import DemoAccount
from accounts.schema import ACCESS_TOKEN_SALT, _account_from_request
from catalog.models import (
    BusinessProfile,
    Category,
    DeliveryZone,
    MultiVendorOrder,
    Product,
    ProductDeal,
    ProductVariation,
    Restaurant,
    RiderProfile,
    RiderOrderOffer,
    SingleVendorOrder,
    StoreConfiguration,
)
from catalog.services.rider_dispatch import (
    PickupLocationRequired,
    dispatch_origin as _dispatch_origin,
    distance_km as _distance_km,
    ranked_available_riders,
)
from catalog.services.business_notifications import queue_business_event
from catalog.services.order_offers import (
    cancel_pending_rider_offer,
    create_rider_offer,
    current_assignment_status,
    process_expired_rider_offers,
)
from catalog.services.rider_notifications import queue_rider_event
from catalog.services.opening_hours import next_schedule_transition, restaurant_is_open

_COSTA_RICA = ZoneInfo("America/Costa_Rica")


_ACTIVE_ORDER_STATUSES = {
    "PENDING",
    "CONFIRMED",
    "PREPARING",
    "READY_FOR_PICKUP",
    "OUT_FOR_DELIVERY",
}
_STATUS_TRANSITIONS = {
    "PENDING": {"CONFIRMED", "CANCELLED"},
    "CONFIRMED": {"PREPARING", "CANCELLED"},
    "PREPARING": {"READY_FOR_PICKUP", "CANCELLED"},
    "READY_FOR_PICKUP": {"OUT_FOR_DELIVERY", "CANCELLED"},
    "OUT_FOR_DELIVERY": {"DELIVERED", "CANCELLED"},
    "DELIVERED": set(),
    "CANCELLED": set(),
}


def _response_error(message, status=400, code="BAD_REQUEST"):
    return JsonResponse({"error": {"code": code, "message": message}}, status=status)


def _json_body(request):
    try:
        body = json.loads(request.body or b"{}")
    except (json.JSONDecodeError, UnicodeDecodeError):
        raise ValueError("Request body must be valid JSON.") from None
    if not isinstance(body, dict):
        raise ValueError("Request body must be a JSON object.")
    return body


def _account_payload(account):
    profile = getattr(account, "business_profile", None)
    return {
        "token": signing.dumps(str(account.pk), salt=ACCESS_TOKEN_SALT),
        "user": {
            "name": account.name,
            "role": account.role,
            "businessName": profile.name if profile else "",
        },
    }


def _business_account(request):
    account = _account_from_request(request)
    if account is None:
        return None, _response_error(
            "Inicia sesión para continuar.", 401, "UNAUTHENTICATED"
        )
    if account.role != DemoAccount.Role.STORE:
        return None, _response_error(
            "Esta cuenta no tiene permisos de negocio.", 403, "FORBIDDEN"
        )
    try:
        return (account, account.business_profile), None
    except BusinessProfile.DoesNotExist:
        return None, _response_error(
            "La cuenta no tiene un negocio configurado.", 403, "BUSINESS_REQUIRED"
        )


def _decimal(value, name):
    try:
        result = Decimal(str(value))
    except (InvalidOperation, TypeError, ValueError):
        raise ValueError(f"{name} debe ser un número válido.") from None
    if not result.is_finite() or result < 0:
        raise ValueError(f"{name} debe ser un número no negativo.")
    return result


def _boolean(value, name):
    if not isinstance(value, bool):
        raise ValueError(f"{name} debe ser verdadero o falso.")
    return value


def _opening_times(value):
    days = {"MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"}
    if not isinstance(value, list):
        raise ValueError("El horario debe ser una lista de días.")
    seen = set()
    result = []
    for entry in value:
        if not isinstance(entry, dict) or not isinstance(entry.get("day"), str):
            raise ValueError("Cada horario debe tener un día válido.")
        day = entry["day"].strip().upper()
        if day not in days or day in seen:
            raise ValueError("El horario contiene un día inválido o repetido.")
        seen.add(day)
        slots = entry.get("times")
        if not isinstance(slots, list):
            raise ValueError("Los intervalos de horario deben ser una lista.")
        normalized_slots = []
        for slot in slots:
            if not isinstance(slot, dict):
                raise ValueError("El intervalo de horario es inválido.")
            times = []
            for key in ("startTime", "endTime"):
                time = slot.get(key)
                if (
                    not isinstance(time, list)
                    or len(time) != 2
                    or not all(isinstance(part, str) and part.isascii() and part.isdigit() for part in time)
                ):
                    raise ValueError("Las horas deben tener formato válido.")
                hour, minute = map(int, time)
                if hour > 23 or minute > 59:
                    raise ValueError("Las horas deben estar entre 00:00 y 23:59.")
                times.append([f"{hour:02d}", f"{minute:02d}"])
            if times[0] == times[1]:
                raise ValueError("La apertura y el cierre no pueden ser iguales.")
            normalized_slots.append({"startTime": times[0], "endTime": times[1]})
        result.append({"day": day, "times": normalized_slots})
    return result


def _slug_for(model, value):
    base = slugify(value)[:160] or "item"
    slug = base
    while model.objects.filter(slug=slug).exists():
        slug = f"{base}-{secrets.token_hex(3)}"
    return slug


def _serialize_product(product):
    variations = list(product.variations.all())
    return {
        "id": product.pk,
        "title": product.title,
        "description": product.description,
        "image": product.image,
        "categoryId": product.category_id,
        "categoryName": product.category.name,
        "isActive": product.is_active,
        "isOutOfStock": product.is_out_of_stock,
        "price": str(variations[0].price) if variations else "0",
        "variations": [
            {
                "id": variation.pk,
                "title": variation.title,
                "price": str(variation.price),
                "isActive": variation.is_active,
                "isOutOfStock": variation.is_out_of_stock,
            }
            for variation in variations
        ],
    }


def _serialize_offer(deal):
    variation = deal.variation
    product = variation.product
    return {
        "id": deal.pk,
        "title": deal.title,
        "productId": product.pk,
        "productName": product.title,
        "variationId": variation.pk,
        "variationName": variation.title,
        "section": deal.section,
        "discountType": deal.discount_type,
        "discountValue": str(deal.discount_value),
        "isActive": deal.is_active,
        "startsAt": deal.starts_at.isoformat() if deal.starts_at else None,
        "endsAt": deal.ends_at.isoformat() if deal.ends_at else None,
        "status": deal.status(),
    }


def _deal_datetime(value, label):
    if value in (None, ""):
        return None
    if not isinstance(value, str):
        raise ValueError(f"{label} no es una fecha válida.")
    try:
        parsed = parse_datetime(value.strip())
    except ValueError:
        parsed = None
    if parsed is None:
        raise ValueError(f"{label} no es una fecha válida.")
    if timezone.is_naive(parsed):
        parsed = parsed.replace(tzinfo=_COSTA_RICA)
    return parsed


def _check_deal_schedule(starts_at, ends_at, ends_changed):
    if starts_at and ends_at and ends_at <= starts_at:
        raise ValueError("La fecha de fin debe ser posterior a la de inicio.")
    if ends_changed and ends_at and ends_at <= timezone.now():
        raise ValueError("La fecha de fin ya pasó. Elige una fecha futura.")


def _order_source(order_id, business, lock=False):
    single_queryset = SingleVendorOrder.objects.filter(order_id=order_id)
    if lock:
        single_queryset = single_queryset.select_for_update()
    single = single_queryset.first()
    if single is not None:
        if single.business_id == business.pk or (
            business.mode == BusinessProfile.Mode.SINGLE
            and single.business_id is None
        ):
            return "single", single
        return None, None
    multi_queryset = MultiVendorOrder.objects.filter(
        order_id=order_id, business=business
    )
    if lock:
        multi_queryset = multi_queryset.select_for_update()
    multi = multi_queryset.first()
    return ("multi", multi) if multi else (None, None)


def _serialize_order(order, source):
    rider = order.assigned_rider.account if order.assigned_rider_id else None
    offer_filter = (
        {"single_vendor_order": order}
        if source == "single"
        else {"multi_vendor_order": order}
    )
    pending_offer = RiderOrderOffer.objects.filter(
        **offer_filter,
        status=RiderOrderOffer.Status.PENDING,
    ).first()
    return {
        "id": order.order_id,
        "source": source,
        "status": order.status,
        "assignmentStatus": current_assignment_status(
            order, has_pending_offer=bool(pending_offer)
        ),
        "offerExpiresAt": (
            pending_offer.expires_at.isoformat() if pending_offer else None
        ),
        "customerName": order.customer.name,
        "customerEmail": order.customer.identifier,
        "amount": str(order.order_amount),
        "deliveryCharges": str(order.delivery_charges),
        "requestedVehicle": getattr(order, "requested_vehicle", "") or None,
        "riderRate": (
            str(order.rider_rate)
            if isinstance(order, MultiVendorOrder) and order.rider_rate is not None
            else None
        ),
        "tipping": str(order.tipping),
        "taxationAmount": str(order.taxation_amount),
        "paymentStatus": order.payment_status,
        "currency": order.currency,
        "exchangeRateToUsd": (
            str(order.exchange_rate_to_usd)
            if order.exchange_rate_to_usd is not None
            else None
        ),
        "isPickedUp": order.is_picked_up,
        "paymentMethod": order.payment_method,
        "address": order.address,
        "items": order.items,
        "instructions": order.instructions,
        "createdAt": order.created_at.isoformat(),
        "rider": (
            {"id": str(rider.pk), "name": rider.name, "phone": rider.phone}
            if rider
            else None
        ),
    }


def _serialize_rider(profile):
    account = profile.account
    return {
        "id": str(account.pk),
        "name": account.name,
        "identifier": account.identifier,
        "phone": account.phone,
        "zoneId": profile.zone_id,
        "zoneName": profile.zone.title if profile.zone_id else "",
        "vehicleType": profile.vehicle_type,
        "isAvailable": profile.is_available,
        "latitude": float(profile.latitude) if profile.latitude is not None else None,
        "longitude": float(profile.longitude) if profile.longitude is not None else None,
    }


def _input_coordinate(body, key):
    value = body.get(key)
    if value in (None, ""):
        return None
    try:
        coordinate = Decimal(str(value))
    except (InvalidOperation, TypeError, ValueError):
        raise ValueError(f"{key} debe ser una coordenada válida.") from None
    maximum = Decimal("90") if key == "latitude" else Decimal("180")
    if not coordinate.is_finite() or not -maximum <= coordinate <= maximum:
        raise ValueError(f"{key} está fuera de rango.")
    return coordinate


def _ranked_available_riders(
    order,
    business,
    *,
    filter_requested_vehicle=True,
    lock_profiles=False,
):
    ranked, profiles_by_id, profiles, pickup_location = ranked_available_riders(
        business,
        requested_vehicle=getattr(order, "requested_vehicle", ""),
        filter_requested_vehicle=filter_requested_vehicle,
        lock_profiles=lock_profiles,
    )
    if pickup_location[0] is None:
        raise PickupLocationRequired(
            "Guarda la ubicación de recogida del negocio en Configuración antes de asignar repartidores."
        )
    return ranked, profiles_by_id, profiles, pickup_location


def _google_business_account(id_token):
    client_id = settings.GOOGLE_CLIENT_ID
    if not client_id:
        raise ValueError(
            "Google login no está configurado. Define GOOGLE_CLIENT_ID en backend/.env."
        )
    try:
        claims = google_id_token.verify_oauth2_token(
            id_token, GoogleAuthRequest(), client_id
        )
    except (GoogleAuthError, ValueError) as error:
        raise PermissionError("El token de Google no es válido o expiró.") from error
    email = (claims.get("email") or "").strip().lower()
    if (
        not claims.get("sub")
        or not email
        or claims.get("email_verified") not in (True, "true")
    ):
        raise PermissionError("Google debe proporcionar un correo verificado.")
    account = DemoAccount.objects.filter(
        identifier__iexact=email,
        role=DemoAccount.Role.STORE,
        is_active=True,
    ).first()
    if account is None:
        raise PermissionError(
            "No existe un negocio asociado a esta cuenta de Google."
        )
    return account


@require_http_methods(["POST"])
def portal_auth(request, action):
    try:
        body = _json_body(request)
        if action == "login":
            identifier = (body.get("identifier") or "").strip().lower()
            password = body.get("password") or ""
            account = DemoAccount.objects.filter(
                identifier__iexact=identifier,
                role=DemoAccount.Role.STORE,
                is_active=True,
            ).first()
            if account is None or not check_password(
                password, account.password_hash
            ):
                return _response_error(
                    "Correo o contraseña incorrectos.", 401, "UNAUTHENTICATED"
                )
            if not hasattr(account, "business_profile"):
                return _response_error(
                    "Esta cuenta aún no tiene un negocio configurado.",
                    403,
                    "BUSINESS_REQUIRED",
                )
            return JsonResponse(_account_payload(account))

        if action == "register":
            identifier = (body.get("identifier") or "").strip().lower()
            name = (body.get("name") or "").strip()[:120]
            business_name = (body.get("businessName") or "").strip()[:160]
            password = body.get("password") or ""
            mode = (body.get("mode") or "").upper()
            if mode not in BusinessProfile.Mode.values:
                raise ValueError("Selecciona el modo monovendedor o multivendedor.")
            if not name or not business_name:
                raise ValueError("El nombre de la persona y del negocio son obligatorios.")
            try:
                validate_email(identifier)
            except ValidationError:
                raise ValueError("Ingresa un correo electrónico válido.") from None
            if len(password) < 8:
                raise ValueError("La contraseña debe tener al menos 8 caracteres.")
            with transaction.atomic():
                if DemoAccount.objects.filter(identifier__iexact=identifier).exists():
                    return _response_error(
                        "Ya existe una cuenta con ese correo.", 409, "ACCOUNT_EXISTS"
                    )
                if (
                    mode == BusinessProfile.Mode.SINGLE
                    and BusinessProfile.objects.filter(mode=mode).exists()
                ):
                    return _response_error(
                        "Ya hay un negocio monovendedor configurado.",
                        409,
                        "SINGLE_BUSINESS_EXISTS",
                    )
                account = DemoAccount.objects.create(
                    identifier=identifier,
                    role=DemoAccount.Role.STORE,
                    mode=mode,
                    password_hash=make_password(password),
                    name=name,
                )
                restaurant = None
                if mode == BusinessProfile.Mode.MULTI:
                    restaurant = Restaurant.objects.create(
                        name=business_name,
                        slug=_slug_for(Restaurant, business_name),
                    )
                business = BusinessProfile.objects.create(
                    owner=account,
                    name=business_name,
                    mode=mode,
                    restaurant=restaurant,
                )
                if mode == BusinessProfile.Mode.SINGLE:
                    Product.objects.filter(
                        business__isnull=True,
                        category__restaurant__isnull=True,
                    ).update(business=business)
            return JsonResponse(_account_payload(account), status=201)

        if action == "google":
            account = _google_business_account(body.get("idToken") or "")
            return JsonResponse(_account_payload(account))
        return _response_error("Ruta de autenticación desconocida.", 404, "NOT_FOUND")
    except ValueError as error:
        return _response_error(str(error))
    except IntegrityError:
        return _response_error(
            "No se pudo registrar la cuenta; revisa si el correo ya está en uso.",
            409,
            "ACCOUNT_EXISTS",
        )


@require_http_methods(["GET"])
def portal_session(request):
    account = _account_from_request(request)
    if account is None or account.role != DemoAccount.Role.STORE:
        return _response_error("Inicia sesión para continuar.", 401, "UNAUTHENTICATED")
    if not hasattr(account, "business_profile"):
        return _response_error("Negocio no configurado.", 403, "BUSINESS_REQUIRED")
    return JsonResponse(_account_payload(account))


def _product_queryset(business):
    return (
        Product.objects.select_related("category")
        .prefetch_related("variations")
        .filter(business=business)
        .order_by("sort_order", "title")
    )


@require_http_methods(["GET", "POST"])
def portal_products(request):
    auth, error = _business_account(request)
    if error:
        return error
    _, business = auth
    if request.method == "GET":
        return JsonResponse({"products": [_serialize_product(p) for p in _product_queryset(business)]})
    try:
        body = _json_body(request)
        title = (body.get("title") or "").strip()[:160]
        category_name = (body.get("categoryName") or "").strip()[:120]
        if not title or not category_name:
            raise ValueError("El producto y su categoría son obligatorios.")
        price = _decimal(body.get("price"), "El precio")
        if price == 0:
            raise ValueError("El precio debe ser mayor que cero.")
        with transaction.atomic():
            if business.mode == BusinessProfile.Mode.MULTI:
                category, _ = Category.objects.get_or_create(
                    restaurant=business.restaurant,
                    slug=slugify(category_name)[:120],
                    defaults={"name": category_name},
                )
            else:
                category, _ = Category.objects.get_or_create(
                    restaurant=None,
                    slug=slugify(category_name)[:120],
                    defaults={"name": category_name},
                )
            product = Product.objects.create(
                business=business,
                category=category,
                title=title,
                slug=_slug_for(Product, title),
                description=(body.get("description") or "").strip(),
                image=(body.get("image") or "").strip(),
            )
            ProductVariation.objects.create(
                product=product,
                title=(body.get("variationName") or "Regular").strip()[:120],
                price=price,
            )
        queue_business_event(
            business,
            "catalog",
            "Catálogo actualizado",
            f"Se agregó el producto {product.title}.",
            {"productId": product.pk, "screen": "products"},
        )
        return JsonResponse({"product": _serialize_product(product)}, status=201)
    except ValueError as error:
        return _response_error(str(error))
    except IntegrityError:
        return _response_error(
            "No se pudo guardar el producto; revisa el nombre de la categoría.",
            409,
            "PRODUCT_CONFLICT",
        )


@require_http_methods(["GET", "PUT", "DELETE"])
def portal_product_detail(request, product_id):
    auth, error = _business_account(request)
    if error:
        return error
    _, business = auth
    product = _product_queryset(business).filter(pk=product_id).first()
    if product is None:
        return _response_error("Producto no encontrado.", 404, "NOT_FOUND")
    if request.method == "GET":
        return JsonResponse({"product": _serialize_product(product)})
    if request.method == "DELETE":
        product_title = product.title
        product.delete()
        queue_business_event(
            business,
            "catalog",
            "Catálogo actualizado",
            f"Se eliminó el producto {product_title}.",
            {"productId": product_id, "screen": "products"},
        )
        return JsonResponse({"deleted": True})
    try:
        body = _json_body(request)
        price = _decimal(body["price"], "El precio") if "price" in body else None
        if price == 0:
            raise ValueError("El precio debe ser mayor que cero.")
        if "title" in body:
            title = (body["title"] or "").strip()[:160]
            if not title:
                raise ValueError("El nombre del producto no puede estar vacío.")
            product.title = title
            product.slug = _slug_for(Product, title)
        for field, attr in (
            ("description", "description"),
            ("image", "image"),
        ):
            if field in body:
                setattr(product, attr, body[field])
        if "isActive" in body:
            product.is_active = _boolean(body["isActive"], "isActive")
        if "isOutOfStock" in body:
            product.is_out_of_stock = _boolean(
                body["isOutOfStock"], "isOutOfStock"
            )
        product.save()
        if price is not None:
            variation = product.variations.first()
            if variation is None:
                ProductVariation.objects.create(
                    product=product, title="Regular", price=price
                )
            else:
                variation.price = price
                variation.save(update_fields=["price"])
        queue_business_event(
            business,
            "catalog",
            "Catálogo actualizado",
            f"Se actualizó el producto {product.title}.",
            {"productId": product.pk, "screen": "products"},
        )
        return JsonResponse({"product": _serialize_product(product)})
    except ValueError as error:
        return _response_error(str(error))


@require_http_methods(["GET", "POST"])
def portal_offers(request):
    auth, error = _business_account(request)
    if error:
        return error
    _, business = auth
    if request.method == "GET":
        deals = ProductDeal.objects.select_related(
            "variation__product"
        ).filter(variation__product__business=business)
        return JsonResponse({"offers": [_serialize_offer(deal) for deal in deals]})
    try:
        body = _json_body(request)
        variation = ProductVariation.objects.select_related("product").filter(
            pk=body.get("variationId"), product__business=business
        ).first()
        if variation is None:
            raise ValueError("Selecciona una variación válida de tu catálogo.")
        discount_type = body.get("discountType", ProductDeal.DiscountType.PERCENTAGE)
        if discount_type not in ProductDeal.DiscountType.values:
            raise ValueError("Tipo de descuento no válido.")
        section = body.get("section", ProductDeal.Section.NEW_OFFERS)
        if section not in ProductDeal.Section.values:
            raise ValueError("Sección de oferta no válida.")
        discount_value = _decimal(body.get("discountValue"), "El descuento")
        if discount_value <= 0:
            raise ValueError("El descuento debe ser mayor que cero.")
        if (
            discount_type == ProductDeal.DiscountType.PERCENTAGE
            and discount_value > 100
        ):
            raise ValueError("El descuento porcentual no puede superar el 100%.")
        starts_at = _deal_datetime(body.get("startsAt"), "La fecha de inicio")
        ends_at = _deal_datetime(body.get("endsAt"), "La fecha de fin")
        _check_deal_schedule(starts_at, ends_at, ends_changed=True)
        deal = ProductDeal.objects.update_or_create(
            variation=variation,
            defaults={
                "title": (body.get("title") or "").strip()[:120],
                "section": section,
                "discount_type": discount_type,
                "discount_value": discount_value,
                "is_active": _boolean(body.get("isActive", True), "isActive"),
                "starts_at": starts_at,
                "ends_at": ends_at,
            },
        )[0]
        queue_business_event(
            business,
            "catalog",
            "Oferta actualizada",
            f"Se actualizó la oferta de {variation.product.title}.",
            {"productId": variation.product_id, "screen": "offers"},
        )
        return JsonResponse({"offer": _serialize_offer(deal)}, status=201)
    except ValueError as error:
        return _response_error(str(error))


@require_http_methods(["PUT", "DELETE"])
def portal_offer_detail(request, offer_id):
    auth, error = _business_account(request)
    if error:
        return error
    _, business = auth
    deal = ProductDeal.objects.filter(
        pk=offer_id, variation__product__business=business
    ).first()
    if deal is None:
        return _response_error("Oferta no encontrada.", 404, "NOT_FOUND")
    if request.method == "DELETE":
        product = deal.variation.product
        deal.delete()
        queue_business_event(
            business,
            "catalog",
            "Oferta actualizada",
            f"Se eliminó la oferta de {product.title}.",
            {"productId": product.pk, "screen": "offers"},
        )
        return JsonResponse({"deleted": True})
    try:
        body = _json_body(request)
        if "title" in body:
            deal.title = (body["title"] or "").strip()[:120]
        if "section" in body:
            if body["section"] not in ProductDeal.Section.values:
                raise ValueError("Sección de oferta no válida.")
            deal.section = body["section"]
        if "discountType" in body:
            if body["discountType"] not in ProductDeal.DiscountType.values:
                raise ValueError("Tipo de descuento no válido.")
            deal.discount_type = body["discountType"]
        if "discountValue" in body:
            value = _decimal(body["discountValue"], "El descuento")
            if value <= 0:
                raise ValueError("El descuento debe ser mayor que cero.")
            deal.discount_value = value
        if "isActive" in body:
            deal.is_active = _boolean(body["isActive"], "isActive")
        if "startsAt" in body:
            deal.starts_at = _deal_datetime(body["startsAt"], "La fecha de inicio")
        if "endsAt" in body:
            deal.ends_at = _deal_datetime(body["endsAt"], "La fecha de fin")
        _check_deal_schedule(deal.starts_at, deal.ends_at, ends_changed="endsAt" in body)
        if (
            deal.discount_type == ProductDeal.DiscountType.PERCENTAGE
            and deal.discount_value > 100
        ):
            raise ValueError("El descuento porcentual no puede superar el 100%.")
        deal.save()
        queue_business_event(
            business,
            "catalog",
            "Oferta actualizada",
            f"Se actualizó la oferta de {deal.variation.product.title}.",
            {"productId": deal.variation.product_id, "screen": "offers"},
        )
        return JsonResponse({"offer": _serialize_offer(deal)})
    except ValueError as error:
        return _response_error(str(error))


@require_http_methods(["GET"])
def portal_orders(request):
    auth, error = _business_account(request)
    if error:
        return error
    _, business = auth
    process_expired_rider_offers(business=business)
    single_orders = SingleVendorOrder.objects.select_related(
        "customer", "assigned_rider__account"
    ).filter(business=business)
    if business.mode == BusinessProfile.Mode.SINGLE:
        single_orders = SingleVendorOrder.objects.select_related(
            "customer", "assigned_rider__account"
        ).filter(Q(business=business) | Q(business__isnull=True))
    orders = [
        _serialize_order(order, "single")
        for order in single_orders
    ]
    if business.mode == BusinessProfile.Mode.MULTI:
        orders.extend(
            _serialize_order(order, "multi")
            for order in MultiVendorOrder.objects.select_related(
                "customer", "assigned_rider__account"
            ).filter(business=business)
        )
    orders.sort(key=lambda order: order["createdAt"], reverse=True)
    return JsonResponse({"orders": orders})


@require_http_methods(["GET"])
def portal_order_available_riders(request, order_id):
    auth, error = _business_account(request)
    if error:
        return error
    _, business = auth
    source, order = _order_source(order_id, business)
    if order is None:
        return _response_error("Pedido no encontrado.", 404, "NOT_FOUND")
    if order.status in {"DELIVERED", "CANCELLED"}:
        return _response_error("El pedido ya finalizó.", 409, "INVALID_STATUS")
    if order.status not in {"CONFIRMED", "PREPARING", "READY_FOR_PICKUP"}:
        return _response_error(
            "El negocio debe aceptar el pedido antes de solicitar un repartidor.",
            409,
            "DISPATCH_UNAVAILABLE",
        )
    if order.is_picked_up:
        return _response_error(
            "Este pedido es para retiro en tienda y no necesita repartidor.",
            409,
            "DISPATCH_UNAVAILABLE",
        )
    try:
        ranked, profiles_by_id, _, pickup_location = _ranked_available_riders(
            order, business, filter_requested_vehicle=False
        )
    except PickupLocationRequired as error:
        return _response_error(str(error), 409, "PICKUP_LOCATION_REQUIRED")

    requested_vehicle = getattr(order, "requested_vehicle", "")
    return JsonResponse({
        "riders": [
            {
                "id": candidate.rider_id,
                "name": profiles_by_id[candidate.rider_id].account.name,
                "vehicleType": candidate.vehicle_type,
                "latitude": float(profiles_by_id[candidate.rider_id].latitude),
                "longitude": float(profiles_by_id[candidate.rider_id].longitude),
                "distanceKm": candidate.distance_km,
                "etaMinutes": candidate.eta_minutes,
                "matchesRequestedVehicle": (
                    not requested_vehicle
                    or candidate.vehicle_type == requested_vehicle
                ),
            }
            for candidate in ranked
        ],
        "pickupLocation": {
            "latitude": pickup_location[0],
            "longitude": pickup_location[1],
        },
        "source": source,
    })


@require_http_methods(["PATCH", "POST"])
def portal_order_detail(request, order_id, action=None):
    auth, error = _business_account(request)
    if error:
        return error
    _, business = auth
    process_expired_rider_offers(business=business, order_id=order_id)
    source, order = _order_source(order_id, business)
    if order is None:
        return _response_error("Pedido no encontrado.", 404, "NOT_FOUND")
    if action in {"assign-best-rider", "assign-rider"}:
        process_expired_rider_offers(business=business, order_id=order_id)
        if order.status in {"DELIVERED", "CANCELLED"}:
            return _response_error("El pedido ya finalizó.", 409, "INVALID_STATUS")
        if order.status not in {"CONFIRMED", "PREPARING", "READY_FOR_PICKUP"}:
            return _response_error(
                "El negocio debe aceptar el pedido antes de solicitar un repartidor.",
                409,
                "DISPATCH_UNAVAILABLE",
            )
        if order.is_picked_up:
            return _response_error(
                "Este pedido es para retiro en tienda y no necesita repartidor.",
                409,
                "DISPATCH_UNAVAILABLE",
            )
        try:
            rider_id = None
            if action == "assign-rider":
                rider_id = _json_body(request).get("riderId")
                if not isinstance(rider_id, str) or not rider_id:
                    raise ValueError("Selecciona un repartidor válido.")
            with transaction.atomic():
                offer = create_rider_offer(order, business, rider_id)
                if offer is None:
                    return _response_error(
                        "No hay repartidores disponibles en este momento.",
                        409,
                        "NO_RIDER_AVAILABLE",
                    )
                order.refresh_from_db()
                rider = offer.rider
            return JsonResponse(
                {
                    "order": _serialize_order(order, source),
                    "assignedRider": _serialize_rider(rider),
                    "assignmentStatus": "OFFERED",
                    "offerExpiresAt": offer.expires_at.isoformat(),
                }
            )
        except PickupLocationRequired as error:
            return _response_error(str(error), 409, "PICKUP_LOCATION_REQUIRED")
        except ValueError as error:
            return _response_error(str(error), 409, "DISPATCH_UNAVAILABLE")
        except LookupError as error:
            return _response_error(str(error), 409, "NO_RIDER_AVAILABLE")

    if request.method != "PATCH":
        return _response_error("Método no permitido.", 405, "METHOD_NOT_ALLOWED")
    try:
        body = _json_body(request)
        status_value = body.get("status")
        status = status_value.upper() if isinstance(status_value, str) else None
        payment_value = body.get("paymentStatus")
        payment_status = (
            payment_value.upper() if isinstance(payment_value, str) else None
        )
        if status is None and payment_status is None:
            raise ValueError("Indica un estado de pedido o de pago.")
        if status is not None and status not in _STATUS_TRANSITIONS:
            raise ValueError("Estado de pedido no válido.")
        if payment_status is not None and payment_status not in {"PAID", "FAILED"}:
            raise ValueError("Estado de pago no válido.")
        dispatch_error = None
        with transaction.atomic():
            source, order = _order_source(order_id, business, lock=True)
            if order is None:
                return _response_error("Pedido no encontrado.", 404, "NOT_FOUND")
            updated_fields = []
            if status is not None:
                if status not in _STATUS_TRANSITIONS.get(order.status, set()):
                    return _response_error(
                        f"No se puede cambiar de {order.status} a {status}.",
                        409,
                        "INVALID_STATUS_TRANSITION",
                    )
                order.status = status
                updated_fields.append("status")
            if payment_status is not None:
                if order.payment_status != "PENDING":
                    return _response_error(
                        "El pago ya fue registrado.",
                        409,
                        "PAYMENT_ALREADY_RECORDED",
                    )
                order.payment_status = payment_status
                updated_fields.append("payment_status")
            if updated_fields:
                order.save(update_fields=updated_fields)
            if status == "CONFIRMED" and not order.is_picked_up:
                try:
                    create_rider_offer(order, business)
                    order.refresh_from_db()
                except PickupLocationRequired as error:
                    dispatch_error = str(error)
            if status == "READY_FOR_PICKUP" and current_assignment_status(order) == "ASSIGNED":
                queue_rider_event(
                    order.assigned_rider.account,
                    "order_ready_for_pickup",
                    "Pedido listo para recoger",
                    f"El pedido {order.order_id} está listo en el negocio.",
                    {"orderId": order.order_id, "screen": "orders"},
                )
            if status in {"DELIVERED", "CANCELLED"} and order.assigned_rider_id:
                rider = RiderProfile.objects.select_for_update().get(
                    pk=order.assigned_rider_id
                )
                rider.is_available = True
                rider.save(update_fields=["is_available", "updated_at"])
                if status == "CANCELLED":
                    cancel_pending_rider_offer(order)
        if status is not None:
            queue_business_event(
                business,
                "order_status",
                "Pedido actualizado",
                f"El pedido {order.order_id} cambió a {status}.",
                {"orderId": order.order_id, "status": status, "screen": "orders"},
            )
        if payment_status is not None:
            queue_business_event(
                business,
                "payment",
                "Pago actualizado",
                f"El pago del pedido {order.order_id} figura como {payment_status.lower()}.",
                {
                    "orderId": order.order_id,
                    "paymentStatus": payment_status,
                    "screen": "orders",
                },
            )
        response = {"order": _serialize_order(order, source)}
        if dispatch_error:
            response["dispatchError"] = dispatch_error
        return JsonResponse(response)
    except ValueError as error:
        return _response_error(str(error))


@require_http_methods(["GET", "POST"])
def portal_riders(request):
    auth, error = _business_account(request)
    if error:
        return error
    _, business = auth
    if request.method == "GET":
        profiles = RiderProfile.objects.select_related(
            "account", "zone"
        ).filter(business=business)
        return JsonResponse({"riders": [_serialize_rider(profile) for profile in profiles]})
    try:
        body = _json_body(request)
        name = (body.get("name") or "").strip()[:120]
        identifier = (body.get("identifier") or "").strip().lower()
        password = body.get("password") or ""
        vehicle_type = body.get("vehicleType") or ""
        if not name or not identifier:
            raise ValueError("Nombre y correo del repartidor son obligatorios.")
        try:
            validate_email(identifier)
        except ValidationError:
            raise ValueError("Ingresa un correo válido para el repartidor.") from None
        if len(password) < 8:
            raise ValueError("La contraseña debe tener al menos 8 caracteres.")
        if vehicle_type not in RiderProfile.VehicleType.values:
            raise ValueError("Selecciona una bicicleta, motocicleta o automóvil.")
        is_available = _boolean(body.get("isAvailable", False), "isAvailable")
        latitude = _input_coordinate(body, "latitude")
        longitude = _input_coordinate(body, "longitude")
        if is_available and (latitude is None or longitude is None):
            raise ValueError(
                "Un repartidor disponible debe tener latitud y longitud configuradas."
            )
        zone = business.delivery_zone
        with transaction.atomic():
            account = DemoAccount.objects.create(
                identifier=identifier,
                role=DemoAccount.Role.RIDER,
                mode=business.owner.mode,
                password_hash=make_password(password),
                name=name,
                phone=(body.get("phone") or "").strip()[:32],
            )
            profile = RiderProfile.objects.create(
                account=account,
                business=business,
                zone=zone,
                vehicle_type=vehicle_type,
                is_available=is_available,
                latitude=latitude,
                longitude=longitude,
            )
        return JsonResponse({"rider": _serialize_rider(profile)}, status=201)
    except ValueError as error:
        return _response_error(str(error))
    except IntegrityError:
        return _response_error(
            "Ya existe una cuenta con ese correo.", 409, "ACCOUNT_EXISTS"
        )


@require_http_methods(["PUT"])
def portal_rider_detail(request, rider_id):
    auth, error = _business_account(request)
    if error:
        return error
    _, business = auth
    profile = RiderProfile.objects.select_related("account", "zone").filter(
        account_id=rider_id, business=business
    ).first()
    if profile is None:
        return _response_error("Repartidor no encontrado.", 404, "NOT_FOUND")
    try:
        body = _json_body(request)
        name = (body.get("name") or "").strip()[:120] if "name" in body else None
        phone = (body.get("phone") or "").strip()[:32] if "phone" in body else None
        vehicle_type = body.get("vehicleType")
        if vehicle_type is not None:
            if vehicle_type not in RiderProfile.VehicleType.values:
                raise ValueError("Tipo de vehículo no válido.")
        available = (
            _boolean(body["isAvailable"], "isAvailable")
            if "isAvailable" in body
            else None
        )
        coordinates = {
            field: _input_coordinate(body, field)
            for field in ("latitude", "longitude")
            if field in body
        }
        with transaction.atomic():
            if available:
                has_active_order = (
                    SingleVendorOrder.objects.filter(
                        assigned_rider=profile,
                        status__in=_ACTIVE_ORDER_STATUSES,
                    ).exists()
                    or MultiVendorOrder.objects.filter(
                        assigned_rider=profile,
                        status__in=_ACTIVE_ORDER_STATUSES,
                    ).exists()
                )
                if has_active_order:
                    raise ValueError("El repartidor tiene un pedido activo asignado.")
            if name is not None:
                profile.account.name = name
            if phone is not None:
                profile.account.phone = phone
            if name is not None or phone is not None:
                profile.account.save(update_fields=["name", "phone"])
            if vehicle_type is not None:
                profile.vehicle_type = vehicle_type
            if available is not None:
                profile.is_available = available
            for field, value in coordinates.items():
                setattr(profile, field, value)
            profile.save()
        return JsonResponse({"rider": _serialize_rider(profile)})
    except ValueError as error:
        return _response_error(str(error))


def _settings_payload(business):
    pickup_address = ""
    pickup_coordinates = None
    if business.restaurant_id:
        pickup_address = business.restaurant.address
        pickup_coordinates = (business.restaurant.location or {}).get("coordinates")
    else:
        pickup_address = business.delivery_settings.get("pickupAddress", "")
        pickup_coordinates = business.delivery_settings.get("pickupCoordinates")
        if isinstance(pickup_coordinates, dict):
            pickup_coordinates = [
                pickup_coordinates.get("longitude"), pickup_coordinates.get("latitude")
            ]
    pickup_location = None
    if (
        isinstance(pickup_address, str)
        and isinstance(pickup_coordinates, (list, tuple))
        and len(pickup_coordinates) == 2
    ):
        try:
            longitude, latitude = (float(value) for value in pickup_coordinates)
            if (
                math.isfinite(latitude) and math.isfinite(longitude)
                and -90 <= latitude <= 90 and -180 <= longitude <= 180
                and (latitude != 0 or longitude != 0)
            ):
                pickup_location = {
                    "address": pickup_address,
                    "latitude": latitude,
                    "longitude": longitude,
                }
        except (TypeError, ValueError, OverflowError):
            pass
    settings_data = {
        "businessName": business.name,
        "mode": business.mode,
        "deliveryZoneId": business.delivery_zone_id,
        "deliveryZoneName": business.delivery_zone.title if business.delivery_zone_id else "",
        "deliverySettings": business.delivery_settings,
        "hasRestaurant": bool(business.restaurant_id),
        "pickupLocation": pickup_location,
    }
    if business.mode == BusinessProfile.Mode.SINGLE:
        configuration = StoreConfiguration.objects.filter(pk=1).first()
        if configuration:
            settings_data.update(
                {
                    "currency": "CRC",
                    "currencySymbol": "₡",
                    "deliveryRate": str(configuration.delivery_rate),
                }
            )
    elif business.restaurant_id:
        configuration = StoreConfiguration.objects.filter(pk=1).first()
        configured_rate = business.delivery_settings.get("deliveryRate")
        if configured_rate is not None:
            delivery_rate = configured_rate
        elif configuration:
            delivery_rate = configuration.delivery_rate
        else:
            delivery_rate = 0
        settings_data.update(
            {
                "minimumOrder": str(business.restaurant.minimum_order),
                "deliveryTime": business.restaurant.delivery_time,
                "freeDelivery": business.restaurant.free_delivery,
                "isAvailable": business.restaurant.is_available,
                "isActive": business.restaurant.is_active,
                "openingTimes": business.restaurant.opening_times,
                "openingOverride": business.restaurant.opening_override,
                "openingOverrideUntil": business.restaurant.opening_override_until,
                "isOpen": restaurant_is_open(business.restaurant),
                "deliveryRate": str(delivery_rate),
            }
        )
    return settings_data


@require_http_methods(["GET", "PUT"])
def portal_settings(request):
    auth, error = _business_account(request)
    if error:
        return error
    _, business = auth
    if request.method == "GET":
        return JsonResponse(
            {
                "settings": _settings_payload(business),
                "zones": list(
                    DeliveryZone.objects.filter(is_active=True).values("id", "title")
                ),
            }
        )
    try:
        body = _json_body(request)
        with transaction.atomic():
            if "businessName" in body:
                name = (body["businessName"] or "").strip()[:160]
                if not name:
                    raise ValueError("El nombre del negocio no puede estar vacío.")
                business.name = name
                if business.restaurant_id:
                    business.restaurant.name = name
            if "deliveryZoneId" in body:
                zone_id = body["deliveryZoneId"]
                if zone_id in ("", None):
                    business.delivery_zone = None
                else:
                    business.delivery_zone = DeliveryZone.objects.filter(
                        pk=zone_id, is_active=True
                    ).first()
                    if business.delivery_zone is None:
                        raise ValueError("La zona de entrega seleccionada no existe.")
            if "deliverySettings" in body:
                if not isinstance(body["deliverySettings"], dict):
                    raise ValueError("Los ajustes de entrega deben ser un objeto.")
                delivery_settings = body["deliverySettings"].copy()
                if business.mode == BusinessProfile.Mode.SINGLE:
                    for field in ("pickupAddress", "pickupCoordinates"):
                        if field not in delivery_settings and field in business.delivery_settings:
                            delivery_settings[field] = business.delivery_settings[field]
                business.delivery_settings = delivery_settings

            configuration = None
            restaurant = business.restaurant if business.restaurant_id else None
            if business.mode == BusinessProfile.Mode.MULTI and restaurant is None:
                raise ValueError("Este negocio no tiene un restaurante asociado.")
            if "pickupLocation" in body:
                pickup = body["pickupLocation"]
                if not isinstance(pickup, dict):
                    raise ValueError("Configura una dirección y ubicación de recogida válidas.")
                address = pickup.get("address")
                if not isinstance(address, str) or not address.strip() or len(address.strip()) > 255:
                    raise ValueError("La dirección de recogida debe tener entre 1 y 255 caracteres.")
                for field in ("latitude", "longitude"):
                    if isinstance(pickup.get(field), bool):
                        raise ValueError("Las coordenadas de recogida deben ser números válidos.")
                latitude = _input_coordinate(pickup, "latitude")
                longitude = _input_coordinate(pickup, "longitude")
                if latitude is None or longitude is None or (latitude == 0 and longitude == 0):
                    raise ValueError("Selecciona una ubicación de recogida válida en el mapa.")
                if restaurant:
                    restaurant.address = address.strip()
                    restaurant.location = {
                        **(restaurant.location or {}),
                        "coordinates": [float(longitude), float(latitude)],
                    }
                else:
                    business.delivery_settings = {
                        **business.delivery_settings,
                        "pickupAddress": address.strip(),
                        "pickupCoordinates": {
                            "latitude": float(latitude),
                            "longitude": float(longitude),
                        },
                    }
            if business.mode == BusinessProfile.Mode.SINGLE:
                configuration, _ = StoreConfiguration.objects.get_or_create(pk=1)
                if "deliveryRate" in body:
                    configuration.delivery_rate = _decimal(
                        body["deliveryRate"], "La tarifa de entrega"
                    )
                if "currency" in body:
                    currency = (body["currency"] or "").strip().upper()
                    if currency != "CRC":
                        raise ValueError(
                            "La moneda base de los pedidos es CRC; USD es solo una moneda de visualización."
                        )
                    configuration.currency = "CRC"
                if "currencySymbol" in body:
                    symbol = (body["currencySymbol"] or "").strip()
                    if symbol != "₡":
                        raise ValueError("El símbolo de la moneda base es ₡.")
                    configuration.currency_symbol = "₡"
                configuration.save()
                if restaurant and ("pickupLocation" in body or "businessName" in body):
                    restaurant.save(update_fields=["name", "address", "location"])
            elif restaurant:
                delivery_settings = business.delivery_settings.copy()
                if "deliveryRate" in body:
                    delivery_settings["deliveryRate"] = str(
                        _decimal(body["deliveryRate"], "La tarifa de entrega")
                    )
                    business.delivery_settings = delivery_settings
                if "minimumOrder" in body:
                    restaurant.minimum_order = _decimal(
                        body["minimumOrder"], "El pedido mínimo"
                    )
                if "deliveryTime" in body:
                    try:
                        delivery_time = int(body["deliveryTime"])
                    except (TypeError, ValueError):
                        raise ValueError(
                            "El tiempo de entrega debe ser un entero."
                        ) from None
                    if not 5 <= delivery_time <= 240:
                        raise ValueError(
                            "El tiempo de entrega debe estar entre 5 y 240 minutos."
                        )
                    restaurant.delivery_time = delivery_time
                if "freeDelivery" in body:
                    restaurant.free_delivery = _boolean(
                        body["freeDelivery"], "freeDelivery"
                    )
                if "isAvailable" in body:
                    restaurant.is_available = _boolean(
                        body["isAvailable"], "isAvailable"
                    )
                if "openingTimes" in body:
                    opening_times = _opening_times(body["openingTimes"])
                    if opening_times != restaurant.opening_times:
                        restaurant.opening_override = None
                        restaurant.opening_override_until = None
                    restaurant.opening_times = opening_times
                restaurant.save()

            business.save()
            if "deliveryZoneId" in body:
                RiderProfile.objects.filter(business=business).update(
                    zone=business.delivery_zone
                )
            return JsonResponse({"settings": _settings_payload(business)})
    except ValueError as error:
        return _response_error(str(error))


@require_http_methods(["POST"])
def portal_restaurant_status(request):
    auth, error = _business_account(request)
    if error:
        return error
    _, business = auth
    if business.mode != BusinessProfile.Mode.MULTI or not business.restaurant_id:
        return _response_error("Este negocio no tiene un restaurante multivendedor asociado.")
    try:
        action = _json_body(request).get("action")
        if action not in ("open", "close", "schedule"):
            raise ValueError("Selecciona abrir, cerrar o seguir el horario.")
        with transaction.atomic():
            restaurant = Restaurant.objects.select_for_update().get(pk=business.restaurant_id)
            if action == "open" and not restaurant.is_active:
                raise ValueError("El restaurante está desactivado por la administración.")
            restaurant.is_available = True
            restaurant.opening_override = None if action == "schedule" else action == "open"
            restaurant.opening_override_until = (
                None if action == "schedule"
                else next_schedule_transition(restaurant.opening_times)
            )
            restaurant.save(update_fields=["is_available", "opening_override", "opening_override_until"])
            business.restaurant = restaurant
        return JsonResponse({"settings": _settings_payload(business)})
    except ValueError as error:
        return _response_error(str(error))
