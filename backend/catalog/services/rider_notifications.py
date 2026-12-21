import json
import logging
from urllib.error import HTTPError, URLError

from django.db import transaction

from accounts.models import DemoAccount
from catalog.services.business_notifications import _post_expo_messages

_logger = logging.getLogger(__name__)


def _send_rider_event(account_id, token, event, title, body, data):
    message = {
        "to": token,
        "title": title,
        "body": body,
        "sound": "default",
        "data": {"event": event, **(data or {})},
    }
    try:
        result = _post_expo_messages([message])
    except (HTTPError, URLError, TimeoutError, OSError, json.JSONDecodeError):
        _logger.exception(
            "Could not deliver %s push notification to rider %s.",
            event,
            account_id,
        )
        return

    for ticket in result.get("data", []):
        if ticket.get("status") == "error":
            _logger.error(
                "Expo rejected a %s notification for rider %s: %s",
                event,
                account_id,
                ticket.get("message", "Unknown push delivery error."),
            )


def queue_rider_event(account, event, title, body, data=None):
    if (
        account is None
        or account.role != DemoAccount.Role.RIDER
        or not account.is_order_notification
        or not account.notification_token
    ):
        return

    transaction.on_commit(
        lambda: _send_rider_event(
            account.pk,
            account.notification_token,
            event,
            title,
            body,
            data,
        )
    )
