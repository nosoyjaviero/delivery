from django.core.exceptions import ValidationError
from django.core.management.base import BaseCommand, CommandError

from catalog.models import BusinessProfile, BusinessStorefrontDomain


class Command(BaseCommand):
    help = "Register a disabled domain for a business storefront."

    def add_arguments(self, parser):
        parser.add_argument("--business-id", type=int, required=True)
        parser.add_argument("--hostname", required=True)

    def handle(self, *args, **options):
        business = BusinessProfile.objects.filter(pk=options["business_id"]).first()
        if business is None:
            raise CommandError("Business not found.")

        domain = BusinessStorefrontDomain(
            business=business,
            hostname=options["hostname"],
        )
        try:
            domain.save()
        except ValidationError as error:
            raise CommandError("; ".join(error.messages)) from error

        self.stdout.write(
            self.style.SUCCESS(
                f"Domain {domain.hostname} registered for business {business.pk}; "
                "storefront activation is not yet available."
            )
        )
