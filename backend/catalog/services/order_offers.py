from datetime import timedelta

from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from catalog.models import (
    BusinessProfile,
    MultiVendorOrder,
    RiderOrderOffer,
    SingleVendorOrder,
)
from catalog.services.business_notifications import queue_business_event
from catalog.services.rider_dispatch import (
    INITIAL_SEARCH_RADIUS_KM,
    PickupLocationRequired,
    ranked_available_riders,
)
from catalog.services.rider_notifications import queue_rider_event

OFFER_TIMEOUT = timedelta(seconds=30)
_DISPATCHABLE_STATUSES = {
    "CONFIRMED",
    "PREPARING",
    "READY_FOR_PICKUP",
    "OUT_FOR_DELIVERY",
}


def _order_reference(order):
    if isinstance(order, MultiVendorOrder):
        return {"multi_vendor_order": order}
    if isinstance(order, SingleVendorOrder):
        return {"single_vendor_order": order}
    raise TypeError("Unsupported order type.")


def _offer_queryset(order):
    return RiderOrderOffer.objects.filter(**_order_reference(order))


def _order_business(order, fallback_business=None):
    if getattr(order, "business_id", None):
        return order.business
    if fallback_business is not None:
        return fallback_business
    return BusinessProfile.objects.filter(
        mode=BusinessProfile.Mode.SINGLE
    ).first()


def _queue_no_rider_event(business, order):
    queue_business_event(
        business,
        "dispatch_unavailable",
        "Buscando repartidor",
        f"Aún no hay repartidores disponibles para el pedido {order.order_id}.",
        {"orderId": order.order_id, "screen": "orders"},
    )


def create_rider_offer(order, business, rider_id=None):
    order_model = type(order)
    order = order_model.objects.select_for_update().get(pk=order.pk)
    if order.status not in _DISPATCHABLE_STATUSES:
        raise ValueError("El negocio debe aceptar el pedido antes de solicitar un repartidor.")
    if order.is_picked_up:
        raise ValueError("Este pedido es para retiro en tienda y no necesita repartidor.")

    active_offer = _offer_queryset(order).filter(
        status=RiderOrderOffer.Status.PENDING
    ).select_related("rider__account").first()
    now = timezone.now()
    if active_offer and active_offer.expires_at > now:
        if rider_id and str(active_offer.rider_id) != str(rider_id):
            raise ValueError("Ya hay una solicitud pendiente para este pedido.")
        return active_offer
    if active_offer:
        active_offer.status = RiderOrderOffer.Status.EXPIRED
        active_offer.responded_at = now
        active_offer.save(update_fields=["status", "responded_at"])
        if order.assigned_rider_id == active_offer.rider_id:
            order.assigned_rider = None
            order.save(update_fields=["assigned_rider"])

    previously_offered = set(
        _offer_queryset(order).values_list("rider__account_id", flat=True)
    )
    ranked, profiles_by_id, _profiles, pickup_location = ranked_available_riders(
        business,
        excluded_rider_ids=() if rider_id else previously_offered,
        lock_profiles=True,
    )
    if pickup_location[0] is None:
        raise PickupLocationRequired(
            "Guarda la ubicación de recogida del negocio antes de solicitar repartidores."
        )
    if rider_id:
        rider = profiles_by_id.get(str(rider_id))
        if rider is None:
            raise LookupError(
                "El repartidor ya no está disponible o no tiene ubicación válida."
            )
    elif ranked:
        vehicle_priority = {"bicycle": 0, "motorbike": 1, "car": 2}
        ordered_candidates = sorted(
            ranked,
            key=lambda candidate: (
                candidate.distance_km > INITIAL_SEARCH_RADIUS_KM,
                vehicle_priority.get(candidate.vehicle_type, 3),
                candidate.eta_minutes,
                candidate.distance_km,
                candidate.rider_id.casefold(),
            ),
        )
        rider = profiles_by_id[ordered_candidates[0].rider_id]
    else:
        order.assigned_rider = None
        order.save(update_fields=["assigned_rider"])
        _queue_no_rider_event(business, order)
        return None

    order.assigned_rider = rider
    order.save(update_fields=["assigned_rider"])
    offer = RiderOrderOffer.objects.create(
        **_order_reference(order),
        rider=rider,
        expires_at=now + OFFER_TIMEOUT,
    )
    queue_rider_event(
        rider.account,
        "rider_order_offer",
        "Nueva solicitud de entrega",
        f"Acepta o rechaza el pedido {order.order_id} en los próximos 30 segundos.",
        {"orderId": order.order_id, "screen": "orders"},
    )
    queue_business_event(
        business,
        "rider_assignment",
        "Solicitud enviada",
        f"Se envió el pedido {order.order_id} a {rider.account.name}.",
        {"orderId": order.order_id, "screen": "orders"},
    )
    return offer


def process_expired_rider_offers(*, business=None, rider=None, order_id=None):
    now = timezone.now()
    offers = RiderOrderOffer.objects.filter(
        status=RiderOrderOffer.Status.PENDING,
        expires_at__lte=now,
    )
    if rider is not None:
        offers = offers.filter(rider=rider)
    if order_id is not None:
        offers = offers.filter(
            Q(multi_vendor_order__order_id=order_id)
            | Q(single_vendor_order__order_id=order_id)
        )
    if business is not None:
        business_scope = Q(multi_vendor_order__business=business) | Q(
            single_vendor_order__business=business
        )
        if business.mode == BusinessProfile.Mode.SINGLE:
            business_scope |= Q(single_vendor_order__business__isnull=True)
        offers = offers.filter(business_scope)

    for offer_id in list(offers.values_list("pk", flat=True)[:100]):
        with transaction.atomic():
            offer = (
                RiderOrderOffer.objects.select_for_update(of=("self",))
                .select_related("rider__account", "multi_vendor_order", "single_vendor_order")
                .filter(pk=offer_id, status=RiderOrderOffer.Status.PENDING)
                .first()
            )
            if offer is None or offer.expires_at > timezone.now():
                continue
            order = offer.multi_vendor_order or offer.single_vendor_order
            if order is None:
                offer.status = RiderOrderOffer.Status.CANCELLED
                offer.responded_at = timezone.now()
                offer.save(update_fields=["status", "responded_at"])
                continue
            order = type(order).objects.select_for_update().get(pk=order.pk)
            if order.status in {"DELIVERED", "CANCELLED"} or order.is_picked_up:
                offer.status = RiderOrderOffer.Status.CANCELLED
                offer.responded_at = timezone.now()
                offer.save(update_fields=["status", "responded_at"])
                continue

            offer.status = RiderOrderOffer.Status.EXPIRED
            offer.responded_at = timezone.now()
            offer.save(update_fields=["status", "responded_at"])
            if order.assigned_rider_id == offer.rider_id:
                order.assigned_rider = None
                order.save(update_fields=["assigned_rider"])

            order_business = _order_business(order, business)
            if order_business is not None:
                create_rider_offer(order, order_business)


def cancel_pending_rider_offer(order):
    now = timezone.now()
    active = _offer_queryset(order).filter(status=RiderOrderOffer.Status.PENDING)
    active.update(status=RiderOrderOffer.Status.CANCELLED, responded_at=now)
    if order.assigned_rider_id:
        order.assigned_rider = None
        order.save(update_fields=["assigned_rider"])


def current_assignment_status(order, *, has_pending_offer=None):
    if order.status in {"DELIVERED", "CANCELLED"}:
        return "CLOSED"
    if order.assigned_rider_id:
        if has_pending_offer is None:
            has_pending_offer = _offer_queryset(order).filter(
                rider_id=order.assigned_rider_id,
                status=RiderOrderOffer.Status.PENDING,
            ).exists()
        if has_pending_offer:
            return "OFFERED"
        return "ASSIGNED"
    if order.status == "PENDING":
        return "NOT_STARTED"
    return "SEARCHING"


def respond_to_rider_offer(rider, order_id, accept):
    process_expired_rider_offers(rider=rider, order_id=order_id)
    with transaction.atomic():
        offer = (
            RiderOrderOffer.objects.select_for_update(of=("self",))
            .filter(
                rider=rider,
                status=RiderOrderOffer.Status.PENDING,
            )
            .filter(
                Q(multi_vendor_order__order_id=order_id)
                | Q(single_vendor_order__order_id=order_id)
            )
            .select_related("multi_vendor_order", "single_vendor_order")
            .first()
        )
        if offer is None:
            raise ValueError("La solicitud ya venció o dejó de estar disponible.")
        order = offer.multi_vendor_order or offer.single_vendor_order
        order = type(order).objects.select_for_update().get(pk=order.pk)
        if (
            offer.expires_at <= timezone.now()
            or order.assigned_rider_id != rider.pk
            or order.status in {"DELIVERED", "CANCELLED"}
        ):
            raise ValueError("La solicitud ya venció o dejó de estar disponible.")

        offer.status = (
            RiderOrderOffer.Status.ACCEPTED
            if accept
            else RiderOrderOffer.Status.DECLINED
        )
        offer.responded_at = timezone.now()
        offer.save(update_fields=["status", "responded_at"])

        business = _order_business(order)
        if accept:
            rider.is_available = False
            rider.save(update_fields=["is_available", "updated_at"])
            queue_business_event(
                business,
                "rider_assignment",
                "Repartidor confirmó",
                f"{rider.account.name} aceptó el pedido {order.order_id}.",
                {"orderId": order.order_id, "screen": "orders"},
            )
            if order.status == "READY_FOR_PICKUP":
                queue_rider_event(
                    rider.account,
                    "order_ready_for_pickup",
                    "Pedido listo para recoger",
                    f"El pedido {order.order_id} está listo en el negocio.",
                    {"orderId": order.order_id, "screen": "orders"},
                )
        else:
            order.assigned_rider = None
            order.save(update_fields=["assigned_rider"])
            queue_business_event(
                business,
                "rider_assignment",
                "Solicitud rechazada",
                f"{rider.account.name} rechazó el pedido {order.order_id}; se buscará otro repartidor.",
                {"orderId": order.order_id, "screen": "orders"},
            )
            if business is not None:
                create_rider_offer(order, business)

        return {
            "success": True,
            "offer_status": offer.status,
            "assignment_status": current_assignment_status(order),
            "order_id": order.order_id,
            "order_status": order.status,
            "rider": rider,
        }
