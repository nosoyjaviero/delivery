from decimal import Decimal, InvalidOperation, ROUND_HALF_UP

from graphql import GraphQLError

from catalog.models import StoreConfiguration


def delivery_rate(business):
    configured_rate = business.delivery_settings.get("deliveryRate")
    if configured_rate is None:
        configuration = StoreConfiguration.objects.filter(pk=1).first()
        if configuration is None:
            raise GraphQLError(
                "The restaurant delivery settings are missing.",
                extensions={"code": "INVALID_DELIVERY_SETTINGS"},
            )
        configured_rate = configuration.delivery_rate
    try:
        amount = Decimal(str(configured_rate))
        if not amount.is_finite() or amount < 0:
            raise ValueError("Invalid delivery rate")
        return amount.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    except (InvalidOperation, TypeError, ValueError) as error:
        raise GraphQLError(
            "The restaurant delivery settings are invalid.",
            extensions={"code": "INVALID_DELIVERY_SETTINGS"},
        ) from error
