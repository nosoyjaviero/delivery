from django.conf import settings
from django.conf.urls.static import static
from django.urls import path
from graphene_django.views import GraphQLView
from django.views.decorators.csrf import csrf_exempt

from catalog.map_views import (
    demo_dispatch,
    map_config,
    map_reverse_geocode,
    map_route,
    map_search,
)
from catalog.business_notification_views import business_push_devices
from catalog.currency_views import exchange_rate
from catalog.portal_views import (
    portal_auth,
    portal_offer_detail,
    portal_offers,
    portal_order_detail,
    portal_order_available_riders,
    portal_orders,
    portal_product_detail,
    portal_products,
    portal_rider_detail,
    portal_riders,
    portal_session,
    portal_settings,
    portal_restaurant_status,
)
from catalog.visual_editor_views import (
    editor_appearance, editor_collection, editor_item, editor_upload, public_appearance,
)

urlpatterns = [
    path("graphql", csrf_exempt(GraphQLView.as_view(graphiql=False))),
    path("graphql/", csrf_exempt(GraphQLView.as_view(graphiql=False))),
    path("api/visual-editor", editor_collection, name="visual-editor"),
    path("api/visual-editor/appearance", editor_appearance, name="visual-editor-appearance"),
    path("api/multivendor/appearance", public_appearance, name="multivendor-appearance"),
    path("api/visual-editor/upload", editor_upload, name="visual-editor-upload"),
    path("api/visual-editor/<str:kind>/<int:pk>", editor_item, name="visual-editor-item"),
    path("api/maps/config", map_config, name="map-config"),
    path("api/exchange-rate", exchange_rate, name="exchange-rate"),
    path("api/maps/search", map_search, name="map-search"),
    path("api/maps/reverse-geocode", map_reverse_geocode, name="map-reverse-geocode"),
    path("api/maps/route", map_route, name="map-route"),
    path("api/maps/demo-dispatch", demo_dispatch, name="map-demo-dispatch"),
    path("api/portal/auth/<str:action>", portal_auth, name="portal-auth"),
    path("api/portal/session", portal_session, name="portal-session"),
    path("api/portal/products", portal_products, name="portal-products"),
    path(
        "api/portal/products/<int:product_id>",
        portal_product_detail,
        name="portal-product-detail",
    ),
    path("api/portal/offers", portal_offers, name="portal-offers"),
    path(
        "api/portal/offers/<int:offer_id>",
        portal_offer_detail,
        name="portal-offer-detail",
    ),
    path("api/portal/orders", portal_orders, name="portal-orders"),
    path(
        "api/portal/orders/<str:order_id>/available-riders",
        portal_order_available_riders,
        name="portal-order-available-riders",
    ),
    path(
        "api/portal/orders/<str:order_id>/assign-best-rider",
        portal_order_detail,
        {"action": "assign-best-rider"},
        name="portal-assign-best-rider",
    ),
    path(
        "api/portal/orders/<str:order_id>/assign-rider",
        portal_order_detail,
        {"action": "assign-rider"},
        name="portal-assign-rider",
    ),
    path(
        "api/portal/orders/<str:order_id>",
        portal_order_detail,
        name="portal-order-detail",
    ),
    path("api/portal/riders", portal_riders, name="portal-riders"),
    path(
        "api/portal/riders/<uuid:rider_id>",
        portal_rider_detail,
        name="portal-rider-detail",
    ),
    path("api/portal/settings", portal_settings, name="portal-settings"),
    path("api/portal/restaurant-status", portal_restaurant_status, name="portal-restaurant-status"),
    path(
        "api/portal/notifications/devices",
        business_push_devices,
        name="portal-push-devices",
    ),
]

if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)