from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from catalog.models import (
    Banner,
    Category,
    Cuisine,
    DeliveryZone,
    BusinessProfile,
    Product,
    ProductVariation,
    Restaurant,
)
from catalog.models import ShopType as StoreShopType


OPENING_TIMES = [
    {
        "day": day,
        "times": [{"startTime": ["9", "00"], "endTime": ["21", "00"]}],
    }
    for day in (
        "Monday",
        "Tuesday",
        "Wednesday",
        "Thursday",
        "Friday",
        "Saturday",
        "Sunday",
    )
]


class Command(BaseCommand):
    help = "Create missing sample restaurants for the local multivendor web app."

    def handle(self, *args, **options):
        if not settings.DEBUG:
            raise CommandError("Demo restaurant data can only be seeded with DEBUG=true.")

        shop_types = {}
        for sort_order, name, slug in (
            (1, "Restaurants", "restaurant"),
            (2, "Groceries", "grocery"),
        ):
            shop_types[slug], _ = StoreShopType.objects.get_or_create(
                slug=slug,
                defaults={
                    "name": name,
                    "image": f"https://placehold.co/240x160/png?text={name}",
                    "sort_order": sort_order,
                },
            )

        DeliveryZone.objects.get_or_create(
            title="Local Demo Zone",
            defaults={
                "description": "Local development delivery area.",
                "location": {
                    "coordinates": [
                        [
                            [-1, -1],
                            [1, -1],
                            [1, 1],
                            [-1, 1],
                            [-1, -1],
                        ]
                    ]
                },
                "is_active": True,
            },
        )

        cuisines = {}
        for name, slug, shop_type in (
            ("Burgers", "burgers", Cuisine.ShopType.RESTAURANT),
            ("Pizza", "pizza", Cuisine.ShopType.RESTAURANT),
            ("Coffee", "coffee", Cuisine.ShopType.RESTAURANT),
            ("Fresh groceries", "fresh-groceries", Cuisine.ShopType.GROCERY),
        ):
            cuisines[slug], _ = Cuisine.objects.get_or_create(
                slug=slug,
                defaults={
                    "name": name,
                    "description": f"Browse {name.lower()}.",
                    "image": f"https://placehold.co/320x200/png?text={name.replace(' ', '+')}",
                    "shop_type": shop_type,
                },
            )

        restaurants = (
            (
                "falafel-tmeer",
                "Falafel Tmeer",
                Restaurant.ShopType.RESTAURANT,
                "Burgers",
                "burgers",
                4.7,
                82,
            ),
            (
                "enatega-grill",
                "Enatega Grill",
                Restaurant.ShopType.RESTAURANT,
                "Burgers",
                "burgers",
                4.8,
                127,
            ),
            (
                "enatega-pizza",
                "Enatega Pizza",
                Restaurant.ShopType.RESTAURANT,
                "Pizza",
                "pizza",
                4.6,
                94,
            ),
            (
                "enatega-market",
                "Enatega Market",
                Restaurant.ShopType.GROCERY,
                "Fresh groceries",
                "fresh-groceries",
                4.7,
                63,
            ),
        )

        for sort_order, (
            slug,
            name,
            shop_type,
            category_name,
            cuisine_slug,
            review_average,
            order_count,
        ) in enumerate(restaurants, start=1):
            restaurant, _ = Restaurant.objects.get_or_create(
                slug=slug,
                defaults={
                    "name": name,
                    "shop_type": shop_type,
                    "image": f"https://placehold.co/640x400/png?text={name.replace(' ', '+')}",
                    "logo": f"https://placehold.co/160x160/png?text={name.replace(' ', '+')}",
                    "address": "Local demo address",
                    "location": {"coordinates": [0, 0]},
                    "delivery_time": 30 + sort_order * 5,
                    "minimum_order": "10.00",
                    "rating": review_average,
                    "review_average": review_average,
                    "review_count": order_count,
                    "order_count": order_count,
                    "order_id": 1000 + sort_order,
                    "order_prefix": f"E{sort_order}",
                    "opening_times": OPENING_TIMES,
                    "is_available": True,
                },
            )
            restaurant.cuisines.add(cuisines[cuisine_slug])
            business = BusinessProfile.objects.filter(
                restaurant=restaurant
            ).first()

            category, _ = Category.objects.get_or_create(
                restaurant=restaurant,
                slug=f"{slug}-menu",
                defaults={
                    "name": category_name,
                    "description": f"Popular items from {name}.",
                    "image": restaurant.image,
                    "sort_order": 1,
                },
            )
            product, _ = Product.objects.get_or_create(
                slug=f"{slug}-special",
                defaults={
                    "business": business,
                    "category": category,
                    "title": f"{name} special",
                    "description": f"A local favorite from {name}.",
                    "image": f"https://placehold.co/600x400/png?text={name.replace(' ', '+')}+special",
                    "sort_order": 1,
                },
            )
            if business and product.business_id is None:
                product.business = business
                product.save(update_fields=["business"])
            ProductVariation.objects.get_or_create(
                product=product,
                title="Regular",
                defaults={"price": "12.00"},
            )

        if not Banner.objects.filter(storefront=Banner.Storefront.MULTI).exists():
            Banner.objects.create(
                title="Welcome to Enatega",
                storefront=Banner.Storefront.MULTI,
                description="Fresh food, made for you.",
                file="https://placehold.co/1600x420/png?text=Fresh+food,+made+for+you",
                sort_order=1,
            )

        self.stdout.write(self.style.SUCCESS("Multivendor demo restaurants are ready."))
