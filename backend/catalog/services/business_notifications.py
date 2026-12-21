import json
import logging
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from django.db import transaction

from catalog.models import BusinessProfile, BusinessPushDevice


_EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send"
_logger = logging.getLogger(__name__)


def _post_expo_messages(messages):
    request = Request(
        _EXPO_PUSH_URL,
        data=json.dumps(messages).encode("utf-8"),
        headers={
            "Accept": "application/json",
            "Content-Type": "application/json",
        },
        method="POST",
    )
    with urlopen(request, timeout=5) as response:
        return json.loads(response.read())


def send_business_event(business_id, event, title, body, data=None):
    tokens = list(
        BusinessPushDevice.objects.filter(
            account__business_profile__id=business_id,
            is_active=True,
        ).values_list("expo_push_token", flat=True)
    )
    if not tokens:
        return

    messages = [
        {
            "to": token,
            "title": title,
            "body": body,
            "sound": "default",
            "data": {"event": event, **(data or {})},
        }
        for token in tokens
    ]
    try:
        result = _post_expo_messages(messages)
    except (HTTPError, URLError, TimeoutError, OSError, json.JSONDecodeError):
        _logger.exception(
            "Could not deliver %s push notification to business %s.",
            event,
            business_id,
        )
        return

    for ticket in result.get("data", []):
        if ticket.get("status") == "error":
            _logger.error(
                "Expo rejected a %s notification for business %s: %s",
                event,
                business_id,
                ticket.get("message", "Unknown push delivery error."),
            )


def queue_business_event(business, event, title, body, data=None):
    if business is None:
        return
    transaction.on_commit(
        lambda: send_business_event(
            business.pk,
            event,
            title,
            body,
            data,
        )
    )
