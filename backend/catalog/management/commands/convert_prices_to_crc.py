from decimal import Decimal, InvalidOperation, ROUND_HALF_UP

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from catalog.models import (
    BusinessProfile,
    ProductDeal,
    ProductVariation,
    Restaurant,
    StoreConfiguration,
)
from catalog.services.exchange_rate import ExchangeRateUnavailable, get_exchange_rate


_CENT = Decimal("0.01")


def _convert_amount(value, rate):
    return (Decimal(value) * rate).quantize(_CENT, rounding=ROUND_HALF_UP)


class Command(BaseCommand):
    help = "Convert the current USD catalog and delivery amounts to CRC once."

    def handle(self, *args, **options):
        configuration = StoreConfiguration.objects.filter(pk=1).first()
        if configuration is None:
            self.stdout.write("No existe configuración USD que convertir.")
            return
        if configuration.currency == "CRC":
            self.stdout.write("Los importes vigentes ya están configurados en CRC.")
            return
        if configuration.currency != "USD":
            raise CommandError(
                f"No se puede convertir la moneda base {configuration.currency!r}."
            )

        try:
            rate, is_stale = get_exchange_rate(refresh=True)
        except ExchangeRateUnavailable as error:
            raise CommandError(str(error)) from error
        if is_stale:
            raise CommandError(
                "Hacienda no está disponible; no se convertirán importes usando una tasa desactualizada."
            )

        businesses = list(BusinessProfile.objects.all())
        delivery_settings = []
        for business in businesses:
            settings_data = business.delivery_settings.copy()
            raw_rate = settings_data.get("deliveryRate")
            if raw_rate is None:
                continue
            try:
                settings_data["deliveryRate"] = str(
                    _convert_amount(raw_rate, rate.sell_rate)
                )
            except (InvalidOperation, TypeError, ValueError) as error:
                raise CommandError(
                    f"La tarifa de entrega del negocio {business.pk} no es válida."
                ) from error
            delivery_settings.append((business.pk, settings_data))

        with transaction.atomic():
            configuration = StoreConfiguration.objects.select_for_update().get(pk=1)
            if configuration.currency != "USD":
                raise CommandError(
                    "La moneda base cambió mientras se preparaba la conversión."
                )

            variations = list(ProductVariation.objects.all())
            for variation in variations:
                variation.price = _convert_amount(variation.price, rate.sell_rate)
            ProductVariation.objects.bulk_update(variations, ["price"], batch_size=500)

            fixed_deals = list(
                ProductDeal.objects.filter(
                    discount_type=ProductDeal.DiscountType.FIXED
                )
            )
            for deal in fixed_deals:
                deal.discount_value = _convert_amount(
                    deal.discount_value, rate.sell_rate
                )
            ProductDeal.objects.bulk_update(
                fixed_deals, ["discount_value"], batch_size=500
            )

            restaurants = list(Restaurant.objects.all())
            for restaurant in restaurants:
                restaurant.minimum_order = _convert_amount(
                    restaurant.minimum_order, rate.sell_rate
                )
            Restaurant.objects.bulk_update(
                restaurants, ["minimum_order"], batch_size=500
            )

            for business_id, settings_data in delivery_settings:
                BusinessProfile.objects.filter(pk=business_id).update(
                    delivery_settings=settings_data
                )

            StoreConfiguration.objects.filter(pk=1).update(
                delivery_rate=_convert_amount(
                    configuration.delivery_rate, rate.sell_rate
                ),
                currency="CRC",
                currency_symbol="₡",
            )

        self.stdout.write(
            self.style.SUCCESS(
                "Importes vigentes convertidos a CRC con la tasa venta de Hacienda "
                f"({rate.sell_rate} CRC/USD, fecha {rate.effective_date}). "
                "Los pedidos históricos conservaron su moneda y montos."
            )
        )
