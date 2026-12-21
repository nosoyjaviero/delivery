import re

from django.db import IntegrityError
from django.http import JsonResponse
from django.views.decorators.http import require_http_methods

from catalog.models import BusinessPushDevice
from catalog.portal_views import _business_account, _json_body, _response_error


_EXPO_TOKEN = re.compile(r"^(?:Expo|Exponent)PushToken\[[^\]]+\]$")


@require_http_methods(["POST", "DELETE"])
def business_push_devices(request):
    auth, error = _business_account(request)
    if error:
        return error
    account, _business = auth
    try:
        body = _json_body(request)
    except ValueError as error:
        return _response_error(str(error))

    token = body.get("expoPushToken")
    if not isinstance(token, str) or not _EXPO_TOKEN.fullmatch(token):
        return _response_error("El token de notificaciones no es válido.")

    if request.method == "DELETE":
        deleted, _details = BusinessPushDevice.objects.filter(
            account=account,
            expo_push_token=token,
        ).delete()
        return JsonResponse({"deleted": deleted > 0})

    platform = body.get("platform", "")
    if platform not in {"", "android", "ios"}:
        return _response_error("La plataforma debe ser Android o iOS.")
    try:
        device, _created = BusinessPushDevice.objects.update_or_create(
            expo_push_token=token,
            defaults={
                "account": account,
                "platform": platform,
                "is_active": True,
            },
        )
    except IntegrityError:
        return _response_error(
            "No se pudo registrar este dispositivo.", 409, "DEVICE_CONFLICT"
        )
    return JsonResponse({"registered": True, "deviceId": device.pk}, status=201)
