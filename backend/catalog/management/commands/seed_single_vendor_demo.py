from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from catalog.models import (
    Banner,
    BusinessProfile,
    Category,
    Product,
    ProductDeal,
    ProductVariation,
    StoreConfiguration,
)


class Command(BaseCommand):
    help = "Create missing sample catalog data for the local single-vendor store."

    def handle(self, *args, **options):
        if not settings.DEBUG:
            raise CommandError("Demo catalog data can only be seeded with DEBUG=true.")

        StoreConfiguration.objects.get_or_create(
            pk=1,
            defaults={
                "currency": "USD",
                "currency_symbol": "$",
                "delivery_rate": "2.50",
            },
        )
        business = BusinessProfile.objects.filter(
            mode=BusinessProfile.Mode.SINGLE
        ).first()

        categories = {}
        for sort_order, name, slug in (
            (1, "Burgers", "burgers"),
            (2, "Pizza", "pizza"),
            (3, "Drinks", "drinks"),
        ):
            categories[slug], _ = Category.objects.get_or_create(
                slug=slug,
                defaults={
                    "name": name,
                    "description": f"Fresh {name.lower()} made to order.",
                    "image": f"https://placehold.co/320x200/png?text={name}",
                    "sort_order": sort_order,
                },
            )

        products = (
            (
                "classic-burger",
                "Classic Burger",
                "A grilled beef patty with lettuce, tomato, and house sauce.",
                "burgers",
                "9.50",
                None,
            ),
            (
                "crispy-chicken-burger",
                "Crispy Chicken Burger",
                "Crispy chicken, fresh lettuce, and creamy sauce.",
                "burgers",
                "10.00",
                None,
            ),
            (
                "garden-pizza",
                "Garden Pizza",
                "Tomato, mozzarella, mushrooms, and fresh basil.",
                "pizza",
                "13.00",
                ProductDeal.Section.WEEKLY,
            ),
            (
                "pepperoni-pizza",
                "Pepperoni Pizza",
                "Classic pepperoni with mozzarella and tomato sauce.",
                "pizza",
                "14.00",
                ProductDeal.Section.LIMITED_TIME,
            ),
            (
                "fresh-lemonade",
                "Fresh Lemonade",
                "Freshly squeezed lemons with a hint of mint.",
                "drinks",
                "4.00",
                ProductDeal.Section.NEW_OFFERS,
            ),
            (
                "iced-tea",
                "Iced Tea",
                "Chilled black tea with lemon.",
                "drinks",
                "3.50",
                None,
            ),
        )

        for sort_order, (
            slug,
            title,
            description,
            category_slug,
            price,
            deal_section,
        ) in enumerate(products, start=1):
            product, _ = Product.objects.get_or_create(
                slug=slug,
                defaults={
                    "business": business,
                    "category": categories[category_slug],
                    "title": title,
                    "description": description,
                    "image": f"https://placehold.co/600x400/png?text={title.replace(' ', '+')}",
                    "sort_order": sort_order,
                },
            )
            if business and product.business_id is None:
                product.business = business
                product.save(update_fields=["business"])
            variation, _ = ProductVariation.objects.get_or_create(
                product=product,
                title="Regular",
                defaults={"price": price},
            )
            if deal_section:
                ProductDeal.objects.get_or_create(
                    variation=variation,
                    defaults={
                        "title": f"{title} offer",
                        "section": deal_section,
                        "discount_type": ProductDeal.DiscountType.PERCENTAGE,
                        "discount_value": "10.00",
                    },
                )

        Banner.objects.get_or_create(
            title="Welcome to Enatega",
            storefront=Banner.Storefront.SINGLE,
            defaults={
                "description": "Fresh food, made for you.",
                "file": "https://placehold.co/1600x420/png?text=Fresh+food,+made+for+you",
                "sort_order": 1,
            },
        )

        self.stdout.write(self.style.SUCCESS("Single-vendor demo catalog is ready."))
