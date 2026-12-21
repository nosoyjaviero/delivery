from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.contrib.auth.hashers import make_password

from accounts.models import DemoAccount
from catalog.models import BusinessProfile, Product, Restaurant


DEMO_ACCOUNTS = (
    ("admin@fastfresh.com", "Admin@12345", "ADMIN", "SINGLE", "Single-vendor admin"),
    (
        "admin@multivendor.local",
        "Admin@12345",
        "ADMIN",
        "MULTI",
        "Multi-vendor admin",
    ),
    (
        "customer@fresh.com",
        "Customer@12345",
        "CUSTOMER",
        "SINGLE",
        "Single-vendor customer",
    ),
    (
        "demo-customer@enatega.com",
        "123123",
        "CUSTOMER",
        "MULTI",
        "Multi-vendor customer",
    ),
    (
        "FalafelTmeer@yopmail.com",
        "Yalla0014yalla0014@",
        "STORE",
        "MULTI",
        "Multi-vendor store",
    ),
    (
        "store@fastfresh.local",
        "Store@12345",
        "STORE",
        "SINGLE",
        "Single-vendor store",
    ),
    ("ryanabotreef", "Rider@123", "RIDER", "MULTI", "Multi-vendor rider"),
    (
        "enategaRider@gmail.com",
        "Enatega@123",
        "RIDER",
        "SINGLE",
        "Single-vendor rider",
    ),
)


class Command(BaseCommand):
    help = "Create local-only demo accounts used by the Enatega login clients."

    def handle(self, *args, **options):
        if not settings.DEBUG:
            raise CommandError("Demo accounts can only be seeded when DEBUG=true.")

        created = 0
        for identifier, password, role, mode, name in DEMO_ACCOUNTS:
            account, was_created = DemoAccount.objects.get_or_create(
                identifier=identifier.lower(),
                defaults={
                    "password_hash": make_password(password),
                    "role": role,
                    "mode": mode,
                    "name": name,
                    "email_is_verified": True,
                    "phone_is_verified": True,
                },
            )
            if was_created:
                created += 1
            elif role == DemoAccount.Role.CUSTOMER:
                account.email_is_verified = True
                account.phone_is_verified = True
                account.save(
                    update_fields=["email_is_verified", "phone_is_verified"]
                )
            if role == DemoAccount.Role.STORE:
                business = BusinessProfile.objects.filter(owner=account).first()
                if business is None and (
                    mode != DemoAccount.Mode.SINGLE
                    or not BusinessProfile.objects.filter(
                        mode=BusinessProfile.Mode.SINGLE
                    ).exists()
                ):
                    business_name = (
                        "FastFresh"
                        if mode == DemoAccount.Mode.SINGLE
                        else "Falafel Tmeer"
                    )
                    restaurant = None
                    if mode == DemoAccount.Mode.MULTI:
                        restaurant, _ = Restaurant.objects.get_or_create(
                            slug="falafel-tmeer",
                            defaults={
                                "name": business_name,
                                "shop_type": Restaurant.ShopType.RESTAURANT,
                            },
                        )
                    business = BusinessProfile.objects.create(
                        owner=account,
                        name=business_name,
                        mode=mode,
                        restaurant=restaurant,
                    )
                    if mode == DemoAccount.Mode.SINGLE:
                        Product.objects.filter(
                            business__isnull=True,
                            category__restaurant__isnull=True,
                        ).update(business=business)
                    elif restaurant:
                        Product.objects.filter(
                            business__isnull=True,
                            category__restaurant=restaurant,
                        ).update(business=business)

        self.stdout.write(
            self.style.SUCCESS(
                f"Demo account seeding complete ({created} created, "
                f"{len(DEMO_ACCOUNTS) - created} already existed)."
            )
        )
