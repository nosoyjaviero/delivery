import json
import re
from datetime import date, datetime, timedelta, timezone as datetime_timezone
from decimal import Decimal
from io import BytesIO, StringIO
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import patch

from django.core import signing
from django.core.exceptions import ValidationError
from django.core.management import call_command
from django.core.files.uploadedfile import SimpleUploadedFile
from django.contrib.auth.hashers import make_password
from django.utils import timezone
from django.test import SimpleTestCase, TestCase, override_settings
from graphene_django.utils.testing import GraphQLTestCase
from PIL import Image

from accounts.models import CustomerAddress, DemoAccount
from .models import (
    Banner,
    BusinessProfile,
    BusinessStorefrontDomain,
    Category,
    Cuisine,
    DeliveryZone,
    ExchangeRate,
    BusinessPushDevice,
    MultiVendorOrder,
    MultiVendorAppearance,
    Product,
    ProductDeal,
    ProductVariation,
    Restaurant,
    RiderProfile,
    RiderOrderOffer,
    ShopType,
    SingleVendorOrder,
    StoreConfiguration,
)
from .services.rider_dispatch import RiderCandidate, rank_rider_candidates
from .services.exchange_rate import ExchangeRateUnavailable
from .services.opening_hours import next_schedule_transition, restaurant_is_open


class BusinessStorefrontDomainTests(TestCase):
    def setUp(self):
        owner = DemoAccount.objects.create(
            identifier="storefront-owner@example.test",
            role=DemoAccount.Role.STORE,
            mode=DemoAccount.Mode.MULTI,
            password_hash=make_password("test-password"),
            name="Owner",
        )
        self.business = BusinessProfile.objects.create(
            owner=owner, name="Test business", mode=BusinessProfile.Mode.MULTI
        )

    def test_domain_is_normalized_and_disabled_by_default(self):
        domain = BusinessStorefrontDomain.objects.create(
            business=self.business, hostname="  STORE.Example.COM. "
        )
        self.assertEqual(domain.hostname, "store.example.com")
        self.assertFalse(domain.is_active)

    def test_domain_must_be_a_unique_hostname(self):
        BusinessStorefrontDomain.objects.create(
            business=self.business, hostname="localhost"
        )
        for hostname in ("LOCALHOST", "https://example.com", "example.com:3000"):
            with self.subTest(hostname=hostname), self.assertRaises(ValidationError):
                BusinessStorefrontDomain.objects.create(
                    business=self.business, hostname=hostname
                )

    def test_command_registers_domain_without_activating_storefront(self):
        output = StringIO()
        call_command(
            "configure_storefront_domain",
            business_id=self.business.pk,
            hostname="local.example.test",
            stdout=output,
        )
        domain = BusinessStorefrontDomain.objects.get(hostname="local.example.test")
        self.assertEqual(domain.business, self.business)
        self.assertFalse(domain.is_active)
        self.assertIn("activation is not yet available", output.getvalue())


@override_settings(DEBUG=True)
class DemoBannerSeedTests(TestCase):
    def test_seed_commands_preserve_separate_existing_banners_on_repeat(self):
        single = Banner.objects.create(
            title="Welcome to Enatega", storefront=Banner.Storefront.SINGLE,
            description="Single vendor banner",
        )
        multi = Banner.objects.create(
            title="Welcome to Enatega", storefront=Banner.Storefront.MULTI,
            description="Multivendor banner",
        )
        for _ in range(2):
            call_command("seed_single_vendor_demo", stdout=StringIO())
            call_command("seed_multivendor_demo", stdout=StringIO())
        self.assertEqual(Banner.objects.count(), 2)
        single.refresh_from_db()
        multi.refresh_from_db()
        self.assertEqual(single.description, "Single vendor banner")
        self.assertEqual(multi.description, "Multivendor banner")

    def test_fresh_demo_has_a_banner_for_each_storefront(self):
        call_command("seed_single_vendor_demo", stdout=StringIO())
        call_command("seed_multivendor_demo", stdout=StringIO())
        self.assertEqual(
            set(Banner.objects.values_list("storefront", flat=True)),
            {Banner.Storefront.SINGLE, Banner.Storefront.MULTI},
        )


class VisualEditorTests(TestCase):
    def setUp(self):
        admin = DemoAccount.objects.create(
            identifier="editor-admin@example.test", role=DemoAccount.Role.ADMIN,
            mode=DemoAccount.Mode.MULTI, password_hash=make_password("test"), name="Admin",
        )
        customer = DemoAccount.objects.create(
            identifier="editor-customer@example.test", role=DemoAccount.Role.CUSTOMER,
            mode=DemoAccount.Mode.MULTI, password_hash=make_password("test"), name="Customer",
        )
        self.admin = {"HTTP_AUTHORIZATION": f"Bearer {signing.dumps(str(admin.pk), salt='enatega.local.access')}"}
        self.customer = {"HTTP_AUTHORIZATION": f"Bearer {signing.dumps(str(customer.pk), salt='enatega.local.access')}"}
        self.restaurant = Restaurant.objects.create(name="Farmacia", slug="farmacia", shop_type="grocery")

    def request_json(self, method, path, data, headers=None):
        return getattr(self.client, method)(
            path, data=json.dumps(data), content_type="application/json", **(headers or self.admin)
        )

    def test_only_admin_can_read_write_and_upload(self):
        self.assertEqual(self.client.get("/api/visual-editor").status_code, 401)
        self.assertEqual(self.client.get("/api/visual-editor", **self.customer).status_code, 403)
        self.assertEqual(
            self.request_json("post", "/api/visual-editor", {"kind": "types"}, self.customer).status_code, 403
        )
        self.assertEqual(self.client.post("/api/visual-editor/upload", **self.customer).status_code, 403)

    def test_types_and_categories_are_assigned_to_businesses_and_visible_in_discovery(self):
        type_data = {"kind": "types", "name": "Farmacias", "image": "", "isActive": True}
        type_id = self.request_json("post", "/api/visual-editor", type_data).json()["id"]
        second_type = self.request_json(
            "post", "/api/visual-editor", {**type_data, "name": "Bienestar"}
        ).json()["id"]
        category_data = {"kind": "categories", "name": "Salud", "image": "", "description": "",
                         "isActive": True, "baseType": "grocery"}
        category_id = self.request_json("post", "/api/visual-editor", category_data).json()["id"]
        response = self.request_json("put", f"/api/visual-editor/businesses/{self.restaurant.pk}",
                                     {"typeIds": [type_id, second_type], "categoryIds": [category_id]})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.restaurant.discovery_shop_types.count(), 2)
        response = self.request_json(
            "put", f"/api/visual-editor/businesses/{self.restaurant.pk}",
            {"typeIds": [type_id], "categoryIds": [999999]},
        )
        self.assertEqual(response.status_code, 400)
        self.assertEqual(self.restaurant.discovery_shop_types.count(), 2)
        response = self.client.post("/graphql", data=json.dumps({"query": """
          { fetchAllShopTypes { data { slug } }
            nearByRestaurantsPreview(shopType: "farmacias") { restaurants { name } }
            nearByRestaurantsCuisines(shopType: "farmacias") { name }
          }
        """}), content_type="application/json")
        result = response.json()
        self.assertNotIn("errors", result)
        self.assertEqual(result["data"]["nearByRestaurantsPreview"]["restaurants"][0]["name"], "Farmacia")
        self.assertEqual(result["data"]["nearByRestaurantsCuisines"][0]["name"], "Salud")
        category_data["isActive"] = False
        self.request_json("put", f"/api/visual-editor/categories/{category_id}", category_data)
        response = self.client.post("/graphql", data=json.dumps({"query":
            '{ nearByRestaurantsCuisines(shopType: "farmacias") { name } }'
        }), content_type="application/json")
        self.assertEqual(response.json()["data"]["nearByRestaurantsCuisines"], [])

    def test_banner_changes_do_not_affect_single_vendor(self):
        Banner.objects.create(title="Single", storefront=Banner.Storefront.SINGLE)
        data = {"kind": "banners", "title": "Multi", "description": "", "image": "",
                "isActive": True, "action": "", "screen": "", "shopType": "", "slug": ""}
        self.assertEqual(self.request_json("post", "/api/visual-editor", data).status_code, 201)
        response = self.client.post("/graphql", data=json.dumps({"query": """
          { banners { title } singleVendorDiscovery { banners { title } } }
        """}), content_type="application/json")
        self.assertEqual(response.json()["data"]["banners"], [{"title": "Multi"}])
        self.assertEqual(response.json()["data"]["singleVendorDiscovery"]["banners"], [{"title": "Single"}])

    def test_single_vendor_business_cannot_be_modified(self):
        owner = DemoAccount.objects.create(
            identifier="single-editor-test@example.test", role=DemoAccount.Role.STORE,
            mode=DemoAccount.Mode.SINGLE, password_hash=make_password("test"), name="Owner",
        )
        single = Restaurant.objects.create(name="Single", slug="single-editor", shop_type="restaurant")
        BusinessProfile.objects.create(
            owner=owner, name="Single", mode=BusinessProfile.Mode.SINGLE, restaurant=single,
        )
        businesses = self.client.get("/api/visual-editor", **self.admin).json()["businesses"]
        self.assertNotIn(single.pk, [business["id"] for business in businesses])
        response = self.request_json(
            "put", f"/api/visual-editor/businesses/{single.pk}",
            {"typeIds": [], "categoryIds": []},
        )
        self.assertEqual(response.status_code, 404)

    def test_upload_validates_and_stores_image_locally(self):
        image = BytesIO()
        Image.new("RGB", (4, 4), "red").save(image, format="PNG")
        with TemporaryDirectory() as directory, override_settings(MEDIA_ROOT=directory):
            upload = SimpleUploadedFile("image.png", image.getvalue(), content_type="image/png")
            response = self.client.post(
                "/api/visual-editor/upload", {"image": upload},
                HTTP_HOST="localhost", **self.admin,
            )
            self.assertEqual(response.status_code, 201)
            self.assertIn("/media/visual-editor/", response.json()["url"])
            result = self.client.post("/graphql", data=json.dumps({
                "query": """mutation($input: BannerInput!) {
                    createBanner(bannerInput: $input) { _id file }
                }""",
                "variables": {"input": {"title": "Uploaded", "file": response.json()["url"]}},
            }), content_type="application/json", **self.admin).json()
            self.assertNotIn("errors", result)
            self.assertEqual(
                Banner.objects.get(pk=result["data"]["createBanner"]["_id"]).file,
                response.json()["url"],
            )
            bad = SimpleUploadedFile("bad.png", b"not an image", content_type="image/png")
            self.assertEqual(self.client.post("/api/visual-editor/upload", {"image": bad}, **self.admin).status_code, 400)

    def test_brand_and_footer_are_public_but_only_admin_can_modify(self):
        self.assertIsNone(self.client.get("/api/multivendor/appearance").json()["appearance"])
        data = {
            "name": "Mi plataforma", "logo": "http://localhost:8000/media/visual-editor/logo.png",
            "footerSections": [{"title": "Empresa", "links": [{"label": "Contacto", "url": "/contact"}]}],
        }
        self.assertEqual(self.request_json("put", "/api/visual-editor/appearance", data, self.customer).status_code, 403)
        self.assertEqual(self.request_json("put", "/api/visual-editor/appearance", data).status_code, 200)
        self.assertEqual(self.client.get("/api/multivendor/appearance").json()["appearance"], data)
        for unsafe in ("javascript:alert(1)", "//other.example", "/\\other.example", "/\n/other.example"):
            with self.subTest(unsafe=unsafe):
                bad = {**data, "footerSections": [{"title": "Empresa", "links": [{"label": "Link", "url": unsafe}]}]}
                self.assertEqual(self.request_json("put", "/api/visual-editor/appearance", bad).status_code, 400)
        self.assertEqual(MultiVendorAppearance.objects.get(pk=1).footer_sections, data["footerSections"])


class AdminScreensTests(GraphQLTestCase):
    GRAPHQL_URL = "/graphql"

    def setUp(self):
        admin = DemoAccount.objects.create(
            identifier="screens-admin@example.test", role=DemoAccount.Role.ADMIN,
            mode=DemoAccount.Mode.MULTI, password_hash=make_password("test"), name="Admin",
        )
        self.customer = DemoAccount.objects.create(
            identifier="screens-customer@example.test", role=DemoAccount.Role.CUSTOMER,
            mode=DemoAccount.Mode.MULTI, password_hash=make_password("test"), name="Customer",
        )
        owner = DemoAccount.objects.create(
            identifier="screens-owner@example.test", role=DemoAccount.Role.STORE,
            mode=DemoAccount.Mode.MULTI, password_hash=make_password("test"), name="Owner",
        )
        self.headers = {"Authorization": f"Bearer {signing.dumps(str(admin.pk), salt='enatega.local.access')}"}
        self.customer_headers = {"Authorization": f"Bearer {signing.dumps(str(self.customer.pk), salt='enatega.local.access')}"}
        self.zone = DeliveryZone.objects.create(title="Central", location={"coordinates": [[[1, 2]]]})
        restaurant = Restaurant.objects.create(name="Cafe", slug="screens-cafe")
        self.business = BusinessProfile.objects.create(
            owner=owner, name="Cafe", mode=BusinessProfile.Mode.MULTI,
            restaurant=restaurant, delivery_zone=self.zone,
        )

    def test_paginated_zones_are_filtered_and_admin_only(self):
        DeliveryZone.objects.create(title="North", is_active=False)
        query = """query($search: String, $active: Boolean) {
          zonesPaginated(page: 1, limit: 1, search: $search, isActive: $active) {
            data { _id title location { coordinates } } totalCount currentPage totalPages
          }
        }"""
        response = self.query(query, variables={"search": "cent", "active": True}, headers=self.headers)
        self.assertResponseNoErrors(response)
        result = response.json()["data"]["zonesPaginated"]
        self.assertEqual(result["totalCount"], 1)
        self.assertEqual(result["data"][0]["location"]["coordinates"], [[[1, 2]]])
        response = self.query(query, headers=self.customer_headers)
        self.assertEqual(response.json()["errors"][0]["extensions"]["code"], "FORBIDDEN")

    def test_create_and_edit_zones_require_admin_and_validate_geometry(self):
        create = """mutation($zone: ZoneInput!) {
          createZone(zone: $zone) { _id title location { coordinates } }
        }"""
        edit = """mutation($zone: ZoneInput!) {
          editZone(zone: $zone) { _id title description location { coordinates } isActive }
        }"""
        coordinates = [[[-84.1, 9.9], [-84.0, 9.9], [-84.0, 10.0], [-84.1, 9.9]]]
        data = {"title": "Nueva zona", "description": "Centro", "coordinates": coordinates}
        denied = self.query(create, variables={"zone": data}, headers=self.customer_headers)
        self.assertEqual(denied.json()["errors"][0]["extensions"]["code"], "FORBIDDEN")
        for invalid in ([[[200, 1], [200, 1]]], [[[0, 0], [1, 1]]], [[[True, 1], [True, 1]]]):
            response = self.query(create, variables={"zone": {**data, "coordinates": invalid}}, headers=self.headers)
            self.assertEqual(response.json()["errors"][0]["extensions"]["code"], "BAD_USER_INPUT")
        response = self.query(create, variables={"zone": data}, headers=self.headers)
        self.assertResponseNoErrors(response)
        zone_id = response.json()["data"]["createZone"]["_id"]
        response = self.query(edit, variables={"zone": {**data, "_id": zone_id, "title": "Editada"}}, headers=self.headers)
        self.assertResponseNoErrors(response)
        self.assertEqual(response.json()["data"]["editZone"]["location"]["coordinates"], coordinates)
        self.assertEqual(DeliveryZone.objects.get(pk=zone_id).title, "Editada")
        point = [[[-84.1, 9.9], [-84.1, 9.9]]]
        response = self.query(edit, variables={"zone": {**data, "_id": zone_id, "coordinates": point}}, headers=self.headers)
        self.assertResponseNoErrors(response)
        self.assertEqual(DeliveryZone.objects.get(pk=zone_id).location["coordinates"], point)
        response = self.query(edit, variables={"zone": {**data, "_id": "missing"}}, headers=self.headers)
        self.assertEqual(response.json()["errors"][0]["extensions"]["code"], "BAD_USER_INPUT")

    def test_dispatch_returns_only_multi_orders_and_honors_filters(self):
        for order_id, status in (("ACTIVE-1", "PENDING"), ("FINISHED-1", "DELIVERED")):
            MultiVendorOrder.objects.create(
                customer=self.customer, business=self.business, order_id=order_id,
                status=status, order_amount="100", delivery_charges="0", order_date=timezone.now(),
            )
        SingleVendorOrder.objects.create(
            customer=self.customer, order_id="SINGLE-1", status="PENDING",
            order_amount="100", delivery_charges="0", order_date=timezone.now(),
        )
        query = """query($actions: [String], $search: String) {
          getActiveOrders(page: 1, rowsPerPage: 10, actions: $actions, search: $search) {
            totalCount orders { orderId zone { _id } user { name } restaurant { name } }
          }
        }"""
        response = self.query(query, headers=self.headers)
        self.assertResponseNoErrors(response)
        result = response.json()["data"]["getActiveOrders"]
        self.assertEqual(result["totalCount"], 1)
        self.assertEqual(result["orders"][0]["orderId"], "ACTIVE-1")
        self.assertEqual(result["orders"][0]["zone"]["_id"], str(self.zone.pk))
        response = self.query(query, variables={"actions": ["DELIVERED"], "search": "finished"}, headers=self.headers)
        self.assertResponseNoErrors(response)
        self.assertEqual(response.json()["data"]["getActiveOrders"]["totalCount"], 1)
        response = self.query(query, headers=self.customer_headers)
        self.assertEqual(response.json()["errors"][0]["extensions"]["code"], "FORBIDDEN")

    def test_dispatch_operation_used_by_admin_executes(self):
        source = (Path(__file__).resolve().parents[2] / "enatega-multivendor-admin"
                  / "lib" / "api" / "graphql" / "queries" / "orders" / "index.ts")
        query = re.search(
            r"export const GET_ACTIVE_ORDERS = gql`(.*?)`",
            source.read_text(encoding="utf-8"), re.DOTALL,
        ).group(1)
        MultiVendorOrder.objects.create(
            customer=self.customer, business=self.business, order_id="FULL-1",
            order_amount="100", delivery_charges="0", order_date=timezone.now(),
        )
        response = self.query(query, headers=self.headers)
        self.assertResponseNoErrors(response)
        self.assertEqual(response.json()["data"]["getActiveOrders"]["orders"][0]["orderId"], "FULL-1")

    def test_admin_banner_create_and_edit_preserve_other_storefront(self):
        single = Banner.objects.create(title="Single", storefront=Banner.Storefront.SINGLE)
        mutation = """mutation($input: BannerInput!) {
          createBanner(bannerInput: $input) { _id title file }
        }"""
        data = {"title": "Multi", "file": "http://localhost:8000/media/visual-editor/image.png"}
        response = self.query(mutation, variables={"input": data}, headers=self.customer_headers)
        self.assertEqual(response.json()["errors"][0]["extensions"]["code"], "FORBIDDEN")
        response = self.query(mutation, variables={"input": data}, headers=self.headers)
        self.assertResponseNoErrors(response)
        banner_id = response.json()["data"]["createBanner"]["_id"]
        edit = """mutation($input: BannerInput!) {
          editBanner(bannerInput: $input) { _id title file }
        }"""
        response = self.query(edit, variables={"input": {**data, "_id": str(single.pk)}}, headers=self.headers)
        self.assertIn("errors", response.json())
        response = self.query(edit, variables={"input": {**data, "_id": banner_id, "title": "Updated"}}, headers=self.headers)
        self.assertResponseNoErrors(response)
        self.assertEqual(Banner.objects.get(pk=banner_id).title, "Updated")
        single.refresh_from_db()
        self.assertEqual(single.title, "Single")

    def test_banner_business_destination_uses_selected_business_metadata(self):
        mutation = """mutation($input: BannerInput!) {
          createBanner(bannerInput: $input) { _id title }
        }"""
        response = self.query(mutation, variables={"input": {
            "title": "Destination", "action": "Navigate Specific Restaurant",
            "screen": str(self.business.restaurant_id),
        }}, headers=self.headers)
        self.assertResponseNoErrors(response)
        banner = Banner.objects.get(pk=response.json()["data"]["createBanner"]["_id"])
        self.assertEqual(banner.slug, self.business.restaurant.slug)
        self.assertEqual(banner.shop_type, self.business.restaurant.shop_type)

    def test_user_details_and_order_history_use_real_multi_data(self):
        address = CustomerAddress.objects.create(
            user=self.customer, label="Casa", delivery_address="Main Street",
            latitude="9.9", longitude="-84.1", selected=True,
        )
        MultiVendorOrder.objects.create(
            customer=self.customer, business=self.business, order_id="USER-MULTI",
            order_amount="100", delivery_charges="0", order_date=timezone.now(),
        )
        SingleVendorOrder.objects.create(
            customer=self.customer, order_id="USER-SINGLE",
            order_amount="100", delivery_charges="0", order_date=timezone.now(),
        )
        root = Path(__file__).resolve().parents[2] / "enatega-multivendor-admin" / "lib" / "api" / "graphql" / "queries"
        def operation(path, name):
            return re.search(
                rf"export const {name} = gql`(.*?)`",
                (root / path).read_text(encoding="utf-8"), re.DOTALL,
            ).group(1)
        user_query = operation("user/index.ts", "GET_USER_BY_ID")
        orders_query = operation("order.ts", "GET_ORDERS_BY_USER")
        variables = {"userId": str(self.customer.pk)}
        response = self.query(user_query, variables=variables, headers=self.headers)
        self.assertResponseNoErrors(response)
        user = response.json()["data"]["user"]
        self.assertEqual(user["addresses"][0]["_id"], str(address.pk))
        self.assertTrue(user["addresses"][0]["selected"])
        self.assertTrue(user["createdAt"])
        response = self.query(orders_query, variables=variables, headers=self.headers)
        self.assertResponseNoErrors(response)
        orders = response.json()["data"]["ordersByUser"]
        self.assertEqual(orders["totalCount"], 1)
        self.assertEqual(orders["orders"][0]["orderId"], "USER-MULTI")
        self.assertEqual(orders["orders"][0]["user"]["name"], self.customer.name)
        response = self.query(orders_query, variables=variables, headers=self.customer_headers)
        self.assertEqual(response.json()["errors"][0]["extensions"]["code"], "FORBIDDEN")

    def test_rider_pagination_excludes_single_business_and_filters(self):
        rider_account = DemoAccount.objects.create(
            identifier="rider-screen@example.test", role=DemoAccount.Role.RIDER,
            mode=DemoAccount.Mode.MULTI, password_hash=make_password("test"), name="Rider",
        )
        rider = RiderProfile.objects.create(
            account=rider_account, business=self.business, zone=self.zone,
            vehicle_type="bicycle", is_available=True,
        )
        MultiVendorOrder.objects.create(
            customer=self.customer, business=self.business, assigned_rider=rider,
            order_id="RIDER-ORDER", order_amount="100", delivery_charges="0",
            order_date=timezone.now(),
        )
        owner = DemoAccount.objects.create(
            identifier="single-owner-screen@example.test", role=DemoAccount.Role.STORE,
            mode=DemoAccount.Mode.SINGLE, password_hash=make_password("test"), name="Single Owner",
        )
        single = BusinessProfile.objects.create(owner=owner, name="Single", mode=BusinessProfile.Mode.SINGLE)
        single_account = DemoAccount.objects.create(
            identifier="single-rider-screen@example.test", role=DemoAccount.Role.RIDER,
            mode=DemoAccount.Mode.SINGLE, password_hash=make_password("test"), name="Single Rider",
        )
        RiderProfile.objects.create(account=single_account, business=single, vehicle_type="car")
        query = """query($available: Boolean, $search: String) {
          ridersPaginated(page: 1, limit: 1, available: $available, search: $search) {
            totalCount data { _id name assigned zone { _id } }
          }
        }"""
        response = self.query(query, variables={"available": True, "search": "rider"}, headers=self.headers)
        self.assertResponseNoErrors(response)
        result = response.json()["data"]["ridersPaginated"]
        self.assertEqual(result["totalCount"], 1)
        self.assertEqual(result["data"][0]["_id"], str(rider_account.pk))
        self.assertTrue(result["data"][0]["assigned"])
        response = self.query(query, headers=self.customer_headers)
        self.assertEqual(response.json()["errors"][0]["extensions"]["code"], "FORBIDDEN")

    def test_staff_reports_unsupported_instead_of_faking_empty_data(self):
        response = self.query("{ staffsPaginated { data { _id } } }", headers=self.headers)
        self.assertEqual(response.json()["errors"][0]["extensions"]["code"], "NOT_IMPLEMENTED")

    def test_admin_can_edit_and_delete_platform_rider_without_history(self):
        account = DemoAccount.objects.create(
            identifier="platform-rider@example.test", role=DemoAccount.Role.RIDER,
            mode=DemoAccount.Mode.MULTI, password_hash=make_password("old-password"),
            name="Rider", phone="+50600123456", email_is_verified=True,
        )
        RiderProfile.objects.create(account=account, vehicle_type="car", platform_delivery_approved=True)
        rider_id = str(account.pk)
        query = """query($id: String!) { rider(id: $id) { _id name phone } }"""
        response = self.query(query, variables={"id": rider_id}, headers=self.headers)
        self.assertResponseNoErrors(response)
        self.assertEqual(response.json()["data"]["rider"]["phone"], "+50600123456")
        mutation = """mutation($input: RiderInput!) {
          editRider(riderInput: $input) { _id name username phone vehicleType zone { _id } }
        }"""
        values = {"input": {"_id": rider_id, "name": "New Name", "username": "new@example.test",
                            "phone": "+50600123456", "vehicleType": "bicycle"}}
        response = self.query(mutation, variables=values, headers=self.customer_headers)
        self.assertEqual(response.json()["errors"][0]["extensions"]["code"], "FORBIDDEN")
        response = self.query(mutation, variables=values, headers=self.headers)
        self.assertResponseNoErrors(response)
        account.refresh_from_db()
        self.assertEqual(account.name, "New Name")
        self.assertFalse(account.email_is_verified)
        self.assertTrue(account.password_hash.startswith("pbkdf2_"))
        self.assertEqual(account.rider_profile.vehicle_type, "bicycle")
        delete = "mutation($id: String!) { deleteRider(id: $id) { _id } }"
        response = self.query(delete, variables={"id": rider_id}, headers=self.headers)
        self.assertResponseNoErrors(response)
        self.assertFalse(DemoAccount.objects.filter(pk=rider_id).exists())

    def test_admin_cannot_delete_rider_with_order_history(self):
        account = DemoAccount.objects.create(
            identifier="history-rider@example.test", role=DemoAccount.Role.RIDER,
            mode=DemoAccount.Mode.MULTI, password_hash=make_password("test"), name="Rider",
        )
        profile = RiderProfile.objects.create(account=account, business=self.business, vehicle_type="car")
        order = MultiVendorOrder.objects.create(
            customer=self.customer, business=self.business, assigned_rider=profile,
            order_id="RIDER-HISTORY", order_amount="100", delivery_charges="0",
            order_date=timezone.now(), status="DELIVERED",
        )
        delete = "mutation($id: String!) { deleteRider(id: $id) { _id } }"
        response = self.query(delete, variables={"id": str(account.pk)}, headers=self.headers)
        self.assertEqual(response.json()["errors"][0]["extensions"]["code"], "RIDER_HAS_HISTORY")
        order.refresh_from_db()
        self.assertEqual(order.assigned_rider_id, profile.pk)


class RiderRatesConfigurationTests(GraphQLTestCase):
    GRAPHQL_URL = "/graphql"
    mutation = """
      mutation($bicycle: Decimal!, $motorbike: Decimal!, $car: Decimal!) {
        saveRiderRates(bicycle: $bicycle, motorbike: $motorbike, car: $car) {
          bicycle motorbike car
        }
      }
    """

    def setUp(self):
        admin = DemoAccount.objects.create(
            identifier="rates-admin@example.test",
            role=DemoAccount.Role.ADMIN,
            mode=DemoAccount.Mode.MULTI,
            password_hash=make_password("test-password"),
            name="Admin",
        )
        customer = DemoAccount.objects.create(
            identifier="rates-customer@example.test",
            role=DemoAccount.Role.CUSTOMER,
            mode=DemoAccount.Mode.MULTI,
            password_hash=make_password("test-password"),
            name="Customer",
        )
        self.admin_headers = {
            "Authorization": f"Bearer {signing.dumps(str(admin.pk), salt='enatega.local.access')}"
        }
        self.customer_headers = {
            "Authorization": f"Bearer {signing.dumps(str(customer.pk), salt='enatega.local.access')}"
        }

    def test_rates_are_admin_only_and_persist_without_changing_delivery_fee(self):
        query = "{ riderRates { bicycle motorbike car } }"
        for headers, code in (({}, "UNAUTHENTICATED"), (self.customer_headers, "FORBIDDEN")):
            response = self.query(query, headers=headers)
            self.assertEqual(response.json()["errors"][0]["extensions"]["code"], code)
            response = self.query(
                self.mutation,
                variables={"bicycle": "500", "motorbike": "900", "car": "900"},
                headers=headers,
            )
            self.assertEqual(response.json()["errors"][0]["extensions"]["code"], code)

        response = self.query(query, headers=self.admin_headers)
        self.assertResponseNoErrors(response)
        self.assertEqual(response.json()["data"]["riderRates"], {
            "bicycle": "700", "motorbike": "1000", "car": "1000",
        })
        StoreConfiguration.objects.create(delivery_rate="125.00")
        response = self.query(
            self.mutation,
            variables={"bicycle": "750.10", "motorbike": "1100", "car": "1200"},
            headers=self.admin_headers,
        )
        self.assertResponseNoErrors(response)
        configuration = StoreConfiguration.objects.get(pk=1)
        self.assertEqual(configuration.bicycle_rider_rate, Decimal("750.10"))
        self.assertEqual(configuration.motorbike_rider_rate, Decimal("1100"))
        self.assertEqual(configuration.car_rider_rate, Decimal("1200"))
        self.assertEqual(configuration.delivery_rate, Decimal("125.00"))
        response = self.query(query, headers=self.admin_headers)
        self.assertResponseNoErrors(response)
        self.assertEqual(response.json()["data"]["riderRates"]["bicycle"], "750.10")

    def test_invalid_rate_does_not_change_any_amount(self):
        StoreConfiguration.objects.create()
        for value in ("-1", "1.001", "100000000", "NaN"):
            with self.subTest(value=value):
                response = self.query(
                    self.mutation,
                    variables={"bicycle": value, "motorbike": "1500", "car": "1500"},
                    headers=self.admin_headers,
                )
                self.assertIn("errors", response.json())
                configuration = StoreConfiguration.objects.get(pk=1)
                self.assertEqual(configuration.bicycle_rider_rate, Decimal("700"))
                self.assertEqual(configuration.motorbike_rider_rate, Decimal("1000"))
                self.assertEqual(configuration.car_rider_rate, Decimal("1000"))


class RestaurantOpeningHoursTests(SimpleTestCase):
    def test_costa_rica_time_overnight_and_availability(self):
        restaurant = SimpleNamespace(
            is_active=True,
            is_available=True,
            opening_override=None,
            opening_override_until=None,
            opening_times=[{
                "day": "Thursday",
                "times": [{"startTime": ["22", "00"], "endTime": ["02", "00"]}],
            }],
        )
        self.assertTrue(restaurant_is_open(
            restaurant, datetime(2026, 12, 18, 7, 30, tzinfo=datetime_timezone.utc),
        ))
        self.assertFalse(restaurant_is_open(
            restaurant, datetime(2026, 12, 18, 8, 0, tzinfo=datetime_timezone.utc),
        ))
        restaurant.is_available = False
        self.assertFalse(restaurant_is_open(
            restaurant, datetime(2026, 12, 18, 7, 30, tzinfo=datetime_timezone.utc),
        ))

    def test_next_transition_handles_overnight_and_overlaps(self):
        hours = [
            {"day": "THU", "times": [{"startTime": ["22", "00"], "endTime": ["02", "00"]}]},
            {"day": "FRI", "times": [{"startTime": ["01", "00"], "endTime": ["03", "00"]}]},
        ]
        now = datetime(2026, 12, 18, 7, 30, tzinfo=datetime_timezone.utc)
        self.assertEqual(next_schedule_transition(hours, now), datetime(2026, 12, 18, 9, 0, tzinfo=datetime_timezone.utc))
        self.assertIsNone(next_schedule_transition([], now))

    def test_override_expires_and_never_opens_inactive_restaurant(self):
        now = datetime(2026, 12, 18, 15, 0, tzinfo=datetime_timezone.utc)
        restaurant = SimpleNamespace(
            is_active=True, is_available=True, opening_times=[],
            opening_override=True, opening_override_until=now + timedelta(minutes=1),
        )
        self.assertTrue(restaurant_is_open(restaurant, now))
        self.assertFalse(restaurant_is_open(restaurant, now + timedelta(minutes=1)))
        restaurant.is_active = False
        self.assertFalse(restaurant_is_open(restaurant, now))


class ExchangeRateApiTests(TestCase):
    @patch(
        "catalog.services.exchange_rate._fetch_hacienda_rate",
        return_value=(Decimal("439.8500"), Decimal("445.2700"), date(2026, 12, 17)),
    )
    def test_exchange_rate_endpoint_returns_official_buy_sell_and_date(self, fetch):
        response = self.client.get("/api/exchange-rate")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["baseCurrency"], "CRC")
        self.assertEqual(response.json()["quoteCurrency"], "USD")
        self.assertEqual(response.json()["sellRate"], "445.2700")
        self.assertEqual(response.json()["rateType"], "venta")
        self.assertEqual(response.json()["effectiveDate"], "2026-12-17")
        self.assertFalse(response.json()["isStale"])
        fetch.assert_called_once_with()

    @patch(
        "catalog.services.exchange_rate._fetch_hacienda_rate",
        side_effect=ExchangeRateUnavailable("Hacienda unavailable."),
    )
    def test_exchange_rate_endpoint_marks_last_good_value_as_stale(self, _fetch):
        rate = ExchangeRate.objects.create(
            buy_rate="439.8500",
            sell_rate="445.2700",
            effective_date=date(2026, 12, 16),
        )
        ExchangeRate.objects.filter(pk=rate.pk).update(
            fetched_at=timezone.now() - timedelta(days=1)
        )

        response = self.client.get("/api/exchange-rate")

        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json()["isStale"])
        self.assertEqual(response.json()["sellRate"], "445.2700")

    @patch(
        "catalog.services.exchange_rate._fetch_hacienda_rate",
        side_effect=ExchangeRateUnavailable("Hacienda unavailable."),
    )
    def test_exchange_rate_endpoint_returns_error_without_a_cached_rate(self, _fetch):
        response = self.client.get("/api/exchange-rate")

        self.assertEqual(response.status_code, 503)
        self.assertEqual(
            response.json()["error"]["code"], "EXCHANGE_RATE_UNAVAILABLE"
        )


class CurrencyConversionCommandTests(TestCase):
    def test_command_converts_current_catalog_and_rates_once(self):
        StoreConfiguration.objects.create(
            currency="USD",
            currency_symbol="$",
            delivery_rate="2.50",
        )
        owner = DemoAccount.objects.create(
            identifier="currency-owner@example.test",
            role=DemoAccount.Role.STORE,
            mode=DemoAccount.Mode.MULTI,
            password_hash="unused",
            name="Currency Owner",
        )
        restaurant = Restaurant.objects.create(
            name="Currency Kitchen",
            slug="currency-kitchen",
            minimum_order="10.00",
        )
        business = BusinessProfile.objects.create(
            owner=owner,
            name=restaurant.name,
            mode=BusinessProfile.Mode.MULTI,
            restaurant=restaurant,
            delivery_settings={"deliveryRate": "1.25"},
        )
        category = Category.objects.create(
            restaurant=restaurant,
            name="Meals",
            slug="currency-meals",
        )
        product = Product.objects.create(
            business=business,
            category=category,
            title="Currency Meal",
            slug="currency-meal",
        )
        variation = ProductVariation.objects.create(
            product=product,
            title="Regular",
            price="5.00",
        )
        fixed_deal = ProductDeal.objects.create(
            variation=variation,
            section=ProductDeal.Section.WEEKLY,
            discount_type=ProductDeal.DiscountType.FIXED,
            discount_value="1.00",
        )
        percentage_product = Product.objects.create(
            business=business,
            category=category,
            title="Percentage Meal",
            slug="percentage-meal",
        )
        percentage_variation = ProductVariation.objects.create(
            product=percentage_product,
            title="Regular",
            price="8.00",
        )
        percentage_deal = ProductDeal.objects.create(
            variation=percentage_variation,
            section=ProductDeal.Section.NEW_OFFERS,
            discount_type=ProductDeal.DiscountType.PERCENTAGE,
            discount_value="10.00",
        )
        rate = SimpleNamespace(
            sell_rate=Decimal("500.0000"),
            effective_date=date(2026, 12, 17),
        )

        with patch(
            "catalog.management.commands.convert_prices_to_crc.get_exchange_rate",
            return_value=(rate, False),
        ):
            call_command("convert_prices_to_crc", stdout=StringIO())

        configuration = StoreConfiguration.objects.get(pk=1)
        configuration.refresh_from_db()
        variation.refresh_from_db()
        fixed_deal.refresh_from_db()
        percentage_deal.refresh_from_db()
        restaurant.refresh_from_db()
        business.refresh_from_db()
        self.assertEqual(configuration.currency, "CRC")
        self.assertEqual(configuration.currency_symbol, "₡")
        self.assertEqual(configuration.delivery_rate, Decimal("1250.00"))
        self.assertEqual(variation.price, Decimal("2500.00"))
        self.assertEqual(fixed_deal.discount_value, Decimal("500.00"))
        self.assertEqual(percentage_deal.discount_value, Decimal("10.00"))
        self.assertEqual(restaurant.minimum_order, Decimal("5000.00"))
        self.assertEqual(business.delivery_settings["deliveryRate"], "625.00")

        with patch(
            "catalog.management.commands.convert_prices_to_crc.get_exchange_rate"
        ) as fetch:
            call_command("convert_prices_to_crc", stdout=StringIO())
        fetch.assert_not_called()


class MapApiTests(SimpleTestCase):
    @override_settings(MAPS_MODE="mock")
    def test_map_config_uses_free_style_and_mock_mode_by_default(self):
        response = self.client.get("/api/maps/config")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["mode"], "mock")
        self.assertEqual(
            response.json()["styleUrl"],
            "https://tiles.openfreemap.org/styles/liberty",
        )
        self.assertIn("OpenStreetMap", response.json()["attribution"])

    @override_settings(MAPS_MODE="mock")
    def test_mock_search_returns_fictional_costa_rica_locations(self):
        response = self.client.get("/api/maps/search", {"q": "Heredia"})

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["source"], "mock")
        self.assertEqual(
            response.json()["results"][0]["label"],
            "Parque Central, Heredia, Costa Rica",
        )

    @override_settings(MAPS_MODE="mock")
    def test_mock_reverse_geocode_does_not_mislabel_coordinates_as_an_address(self):
        response = self.client.get(
            "/api/maps/reverse-geocode",
            {"latitude": "8.6295", "longitude": "-83.1576"},
        )

        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json()["success"])
        self.assertEqual(response.json()["data"]["status"], "ZERO_RESULTS")
        self.assertIsNone(response.json()["data"]["formattedAddress"])
        self.assertIsNone(response.json()["data"]["city"])

    @override_settings(MAPS_MODE="mock")
    def test_reverse_geocode_rejects_invalid_coordinates(self):
        response = self.client.get(
            "/api/maps/reverse-geocode",
            {"latitude": "91", "longitude": "0"},
        )

        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()["error"]["code"], "INVALID_COORDINATES")

    @override_settings(MAPS_MODE="public")
    @patch(
        "catalog.services.map_provider._fetch_json",
        return_value={
            "display_name": "San José, Costa Rica",
            "address": {
                "road": "Avenida Central",
                "house_number": "101",
                "neighbourhood": "Catedral",
                "city": "San José",
                "state": "San José",
                "country": "Costa Rica",
            },
        },
    )
    def test_public_reverse_geocode_returns_address_and_city(self, fetch):
        response = self.client.get(
            "/api/maps/reverse-geocode",
            {
                "latitude": "9.9325",
                "longitude": "-84.0796",
                "language": "es",
            },
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.json()["data"]["formattedAddress"],
            "Avenida Central 101, Catedral, San José, Costa Rica",
        )
        self.assertEqual(response.json()["data"]["city"], "San José")
        self.assertIn("accept-language=es", fetch.call_args.args[0])
        self.assertIn("zoom=18", fetch.call_args.args[0])

    @override_settings(MAPS_MODE="public")
    @patch(
        "catalog.services.map_provider._fetch_json",
        return_value={
            "display_name": "Filómetro 1, Tercera Fila, Golfito, Puntarenas, Costa Rica",
            "address": {
                "road": "Filómetro 1",
                "neighbourhood": "Tercera Fila",
                "village": "Golfito",
                "county": "Golfito",
                "state": "Puntarenas",
                "country": "Costa Rica",
            },
        },
    )
    def test_reverse_geocode_includes_rural_road_and_locality_names(self, _fetch):
        response = self.client.get(
            "/api/maps/reverse-geocode",
            {
                "latitude": "8.6390",
                "longitude": "-83.1660",
                "language": "es",
            },
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.json()["data"]["formattedAddress"],
            "Filómetro 1, Tercera Fila, Golfito, Puntarenas, Costa Rica",
        )

    @override_settings(MAPS_MODE="mock")
    def test_mock_route_supports_each_vehicle_and_returns_geojson_order(self):
        routes = []
        for vehicle_type in ("bicycle", "motorbike", "car"):
            response = self.client.get(
                "/api/maps/route",
                {
                    "startLat": "9.9325",
                    "startLon": "-84.0796",
                    "endLat": "9.9982",
                    "endLon": "-84.1165",
                    "vehicleType": vehicle_type,
                },
            )
            self.assertEqual(response.status_code, 200)
            route = response.json()
            self.assertEqual(route["source"], "mock")
            self.assertEqual(route["vehicleType"], vehicle_type)
            self.assertEqual(route["coordinates"][0], [-84.0796, 9.9325])
            self.assertEqual(route["coordinates"][-1], [-84.1165, 9.9982])
            routes.append(route)

        self.assertGreater(
            routes[0]["durationSeconds"], routes[2]["durationSeconds"]
        )
        self.assertGreater(
            routes[2]["durationSeconds"], routes[1]["durationSeconds"]
        )

    @override_settings(MAPS_MODE="mock")
    def test_route_rejects_invalid_coordinates_or_vehicle_types(self):
        response = self.client.get(
            "/api/maps/route",
            {
                "startLat": "91",
                "startLon": "0",
                "endLat": "10",
                "endLon": "0",
                "vehicleType": "car",
            },
        )
        self.assertEqual(response.status_code, 400)

        response = self.client.get(
            "/api/maps/route",
            {
                "startLat": "10",
                "startLon": "0",
                "endLat": "10.1",
                "endLon": "0.1",
                "vehicleType": "truck",
            },
        )
        self.assertEqual(response.status_code, 400)

    @override_settings(MAPS_MODE="public")
    @patch(
        "catalog.services.map_provider._fetch_json",
        return_value=[
            {
                "display_name": "San José, Costa Rica",
                "lat": "9.9325",
                "lon": "-84.0796",
            }
        ],
    )
    def test_public_search_uses_nominatim_without_leaking_provider_urls(self, fetch):
        response = self.client.get("/api/maps/search", {"q": "San Jose centro"})

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["source"], "public")
        self.assertEqual(
            response.json()["results"][0]["latitude"],
            9.9325,
        )
        self.assertIn("nominatim.openstreetmap.org", fetch.call_args.args[0])

    @override_settings(MAPS_MODE="public")
    @patch(
        "catalog.services.map_provider._fetch_json",
        return_value={
            "code": "Ok",
            "routes": [
                {
                    "distance": 1234.5,
                    "duration": 600,
                    "geometry": {
                        "coordinates": [[-84.0796, 9.9325], [-84.1165, 9.9982]]
                    },
                    "legs": [
                        {
                            "steps": [
                                {
                                    "name": "Avenida Central",
                                    "distance": 120,
                                    "duration": 30,
                                    "maneuver": {
                                        "type": "turn",
                                        "modifier": "right",
                                    },
                                },
                                {"name": ""},
                                {"name": "Ruta Nacional 2"},
                                {"name": "Avenida Central"},
                            ]
                        }
                    ],
                }
            ],
        },
    )
    def test_public_route_parses_osrm_geojson_for_selected_vehicle(self, fetch):
        response = self.client.get(
            "/api/maps/route",
            {
                "startLat": "9.9325",
                "startLon": "-84.0796",
                "endLat": "9.9982",
                "endLon": "-84.1165",
                "vehicleType": "bicycle",
            },
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["distanceMeters"], 1234)
        self.assertEqual(response.json()["durationSeconds"], 600)
        self.assertEqual(
            response.json()["roadNames"],
            ["Avenida Central", "Ruta Nacional 2"],
        )
        self.assertEqual(
            response.json()["instructions"],
            [
                {
                    "type": "turn",
                    "modifier": "right",
                    "name": "Avenida Central",
                    "distanceMeters": 120,
                    "durationSeconds": 30,
                }
            ],
        )
        self.assertEqual(response.json()["source"], "public")
        self.assertIn("routed-bike", fetch.call_args.args[0])
        self.assertIn("steps=true", fetch.call_args.args[0])

    @override_settings(MAPS_MODE="mock", DEBUG=True)
    def test_demo_dispatch_ranks_only_available_riders_and_does_not_assign(self):
        response = self.client.get("/api/maps/demo-dispatch")

        self.assertEqual(response.status_code, 200)
        result = response.json()
        self.assertFalse(result["assigned"])
        self.assertEqual(
            [rider["vehicleType"] for rider in result["riders"]],
            ["motorbike", "car", "bicycle", "car"],
        )
        self.assertEqual(result["riders"][0]["id"], "demo-motorbike-near")
        self.assertEqual(result["riders"][-1]["id"], "demo-car-far-fast")

    @override_settings(MAPS_MODE="mock", DEBUG=False)
    def test_demo_dispatch_is_disabled_outside_debug(self):
        response = self.client.get("/api/maps/demo-dispatch")

        self.assertEqual(response.status_code, 404)


class RiderDispatchRankingTests(SimpleTestCase):
    def test_available_vehicle_types_rank_by_eta_inside_initial_radius(self):
        candidates = [
            RiderCandidate("bike", "bicycle", 2.0, 12, "central"),
            RiderCandidate("moto", "motorbike", 4.5, 8, "central"),
            RiderCandidate("car", "car", 1.0, 20, "central"),
            RiderCandidate("far-fast", "car", 6.0, 2, "central"),
            RiderCandidate("offline", "motorbike", 1.0, 1, "central", True, False),
            RiderCandidate("other-zone", "bicycle", 1.0, 1, "north"),
            RiderCandidate("truck", "pickup_truck", 1.0, 1, "central"),
        ]

        ranked = rank_rider_candidates(candidates, zone_id="central")

        self.assertEqual(
            [candidate.rider_id for candidate in ranked],
            ["moto", "bike", "car", "far-fast"],
        )

    def test_search_expands_to_fifteen_km_only_when_initial_radius_is_empty(self):
        candidates = [
            RiderCandidate("far-slow", "bicycle", 14.0, 35, "central"),
            RiderCandidate("far-fast", "car", 8.0, 12, "central"),
            RiderCandidate("too-far", "motorbike", 15.1, 5, "central"),
        ]

        ranked = rank_rider_candidates(candidates, zone_id="central")

        self.assertEqual(
            [candidate.rider_id for candidate in ranked],
            ["far-fast", "far-slow"],
        )

    def test_no_candidate_is_returned_when_all_riders_are_outside_maximum_radius(self):
        candidates = [
            RiderCandidate("outside", "car", 15.01, 1, "central"),
        ]

        self.assertEqual(
            rank_rider_candidates(candidates, zone_id="central"),
            [],
        )

    def test_invalid_radius_configuration_is_rejected(self):
        with self.assertRaises(ValueError):
            rank_rider_candidates(
                [],
                zone_id="central",
                initial_radius_km=16,
                maximum_radius_km=15,
            )


class SingleVendorDiscoveryTests(GraphQLTestCase):
    GRAPHQL_URL = "/graphql"

    @classmethod
    def setUpTestData(cls):
        cls.category = Category.objects.create(
            name="Burgers",
            slug="burgers",
            description="Burgers made to order.",
        )
        cls.product = Product.objects.create(
            category=cls.category,
            title="Classic Burger",
            slug="classic-burger",
            description="A house favorite.",
        )
        cls.variation = ProductVariation.objects.create(
            product=cls.product,
            title="Regular",
            price="9.50",
        )
        ProductDeal.objects.create(
            variation=cls.variation,
            title="Weekly offer",
            section=ProductDeal.Section.WEEKLY,
            discount_type=ProductDeal.DiscountType.PERCENTAGE,
            discount_value="10.00",
        )
        Banner.objects.create(
            title="Welcome",
            file="https://example.com/banner.png",
            storefront=Banner.Storefront.SINGLE,
        )
        StoreConfiguration.objects.create(
            currency="CRC",
            currency_symbol="₡",
            delivery_rate="2.50",
        )
        restaurant = Restaurant.objects.create(
            name="Multi-vendor restaurant",
            slug="multi-vendor-restaurant",
        )
        Category.objects.create(
            restaurant=restaurant,
            name="Restaurant menu",
            slug="restaurant-menu",
        )

    def test_discovery_returns_categories_products_deals_and_banners(self):
        response = self.query(
            """
            query {
              singleVendorDiscovery(previewLimit: 1, dealLimit: 1) {
                catalogVersion
                banners { _id title file }
                categories {
                  id name itemCount
                  pagination { totalItems hasMore }
                  items {
                    id title categoryId
                    variations {
                      id title price isOutOfStock
                      deal { id discountType discountValue isActive }
                    }
                  }
                }
                deals {
                  limitedTime { totalCount hasMore }
                  weekly {
                    totalCount hasMore
                    items { id title categoryId }
                  }
                  newOffers { totalCount hasMore }
                }
              }
            }
            """
        )

        self.assertResponseNoErrors(response)
        discovery = response.json()["data"]["singleVendorDiscovery"]
        category = discovery["categories"][0]
        self.assertEqual(category["name"], "Burgers")
        self.assertEqual(category["items"][0]["title"], "Classic Burger")
        self.assertEqual(category["pagination"]["totalItems"], 1)
        self.assertFalse(category["pagination"]["hasMore"])
        self.assertEqual(
            category["items"][0]["variations"][0]["deal"]["discountType"],
            "PERCENTAGE",
        )
        self.assertEqual(
            discovery["deals"]["weekly"]["items"][0]["title"], "Classic Burger"
        )
        self.assertEqual(discovery["banners"][0]["title"], "Welcome")

    def test_scheduled_deal_is_hidden_from_discovery_until_it_starts(self):
        ProductDeal.objects.filter(variation=self.variation).update(
            starts_at=timezone.now() + timedelta(days=1)
        )
        response = self.query(
            """
            query {
              singleVendorDiscovery {
                deals { weekly { totalCount } }
                categories { items { variations { deal { id } } } }
              }
            }
            """
        )
        self.assertResponseNoErrors(response)
        discovery = response.json()["data"]["singleVendorDiscovery"]
        self.assertEqual(discovery["deals"]["weekly"]["totalCount"], 0)
        self.assertIsNone(discovery["categories"][0]["items"][0]["variations"][0]["deal"])

    def test_discovery_excludes_restaurant_categories(self):
        response = self.query(
            """
            query {
              singleVendorDiscovery {
                categories { name }
              }
            }
            """
        )

        self.assertResponseNoErrors(response)
        categories = response.json()["data"]["singleVendorDiscovery"]["categories"]
        self.assertEqual([category["name"] for category in categories], ["Burgers"])

    def test_public_configuration_returns_firebase_web_push_values(self):
        StoreConfiguration.objects.update_or_create(
            pk=1,
            defaults={
                "firebase_vapid_key": "public-vapid-key",
                "measurement_id": "G-EXAMPLE",
            },
        )

        response = self.query(
            """
            query {
              configuration {
                vapidKey
                measurementId
              }
            }
            """
        )

        self.assertResponseNoErrors(response)
        configuration = response.json()["data"]["configuration"]
        self.assertEqual(configuration["vapidKey"], "public-vapid-key")
        self.assertEqual(configuration["measurementId"], "G-EXAMPLE")

    def test_category_items_match_web_query_and_support_pagination(self):
        Product.objects.create(
            category=self.category,
            title="Veggie Burger",
            slug="veggie-burger",
            description="A plant-based burger.",
        )
        query = """
            query CategoryItems(
              $categoryId: ID!, $skip: Int, $limit: Int, $search: String
            ) {
              getCategoryItemsSingleVendor(
                categoryId: $categoryId
                skip: $skip
                limit: $limit
                search: $search
              ) {
                categoryId
                categoryName
                items { id title image isOutOfStock }
                pagination { currentPage totalPages totalItems hasMore }
              }
            }
        """

        first_page = self.query(
            query,
            variables={
                "categoryId": str(self.category.pk),
                "skip": 0,
                "limit": 1,
            },
        )
        self.assertResponseNoErrors(first_page)
        first_result = first_page.json()["data"]["getCategoryItemsSingleVendor"]
        self.assertEqual(first_result["categoryName"], "Burgers")
        self.assertEqual(first_result["items"][0]["title"], "Classic Burger")
        self.assertEqual(first_result["pagination"]["totalItems"], 2)
        self.assertTrue(first_result["pagination"]["hasMore"])

        second_page = self.query(
            query,
            variables={
                "categoryId": str(self.category.pk),
                "skip": 1,
                "limit": 1,
            },
        )
        self.assertResponseNoErrors(second_page)
        second_result = second_page.json()["data"]["getCategoryItemsSingleVendor"]
        self.assertEqual(second_result["items"][0]["title"], "Veggie Burger")
        self.assertEqual(second_result["pagination"]["currentPage"], 2)
        self.assertEqual(second_result["pagination"]["totalPages"], 2)
        self.assertFalse(second_result["pagination"]["hasMore"])

        search_result = self.query(
            query,
            variables={
                "categoryId": str(self.category.pk),
                "skip": 0,
                "limit": 24,
                "search": "veggie",
            },
        )
        self.assertResponseNoErrors(search_result)
        search_items = search_result.json()["data"]["getCategoryItemsSingleVendor"][
            "items"
        ]
        self.assertEqual([item["title"] for item in search_items], ["Veggie Burger"])

    def test_public_configuration_returns_local_store_defaults(self):
        response = self.query(
            """
            query {
              configuration: publicConfiguration {
                _id currency currencySymbol deliveryRate
                twilioEnabled publishableKey appAmplitudeApiKey
                customerAppSentryUrl termsAndConditions privacyPolicy
                skipMobileVerification skipEmailVerification costType
              }
              shared: configuration {
                _id webClientID webAmplitudeApiKey googleMapLibraries
                googleColor webSentryUrl clientId firebaseKey authDomain
                projectId storageBucket msgSenderId appId
              }
            }
            """
        )

        self.assertResponseNoErrors(response)
        configuration = response.json()["data"]["configuration"]
        self.assertEqual(configuration["currency"], "CRC")
        self.assertEqual(configuration["currencySymbol"], "₡")
        self.assertEqual(configuration["deliveryRate"], 2.5)
        shared = response.json()["data"]["shared"]
        self.assertEqual(shared["_id"], configuration["_id"])
        self.assertEqual(shared["googleMapLibraries"], "places,drawing,geometry")


class SingleVendorCartCheckoutTests(GraphQLTestCase):
    GRAPHQL_URL = "/graphql"

    @classmethod
    def setUpTestData(cls):
        cls.account = DemoAccount.objects.create(
            identifier="cart-customer@example.test",
            role=DemoAccount.Role.CUSTOMER,
            mode=DemoAccount.Mode.SINGLE,
            password_hash="unused",
            name="Cart Customer",
        )
        cls.category = Category.objects.create(name="Burgers", slug="cart-burgers")
        cls.product = Product.objects.create(
            category=cls.category,
            title="Classic Burger",
            slug="cart-classic-burger",
        )
        cls.variation = ProductVariation.objects.create(
            product=cls.product,
            title="Regular",
            price="9.50",
        )
        cls.token = signing.dumps(str(cls.account.pk), salt="enatega.local.access")
        StoreConfiguration.objects.create(delivery_rate="2.50")

    @property
    def auth_headers(self):
        return {"Authorization": f"Bearer {self.token}"}

    def test_cart_schedule_checkout_and_order_history_match_web_documents(self):
        add_to_cart = self.query(
            """
            mutation UserCartData($input: CartInput!) {
              userCartData(input: $input) {
                success
                foods {
                  foodId foodTitle
                  variations {
                    _id variationId quantity unitPrice actualItemTotal itemTotal
                  }
                }
                discountedGrandTotal
              }
            }
            """,
            variables={
                "input": {
                    "food": [
                        {
                            "_id": str(self.product.pk),
                            "categoryId": str(self.category.pk),
                            "variation": {"_id": str(self.variation.pk), "count": 2},
                        }
                    ]
                }
            },
            headers=self.auth_headers,
        )
        self.assertResponseNoErrors(add_to_cart)
        cart = add_to_cart.json()["data"]["userCartData"]
        self.assertTrue(cart["success"])
        self.assertEqual(cart["foods"][0]["variations"][0]["quantity"], 2)
        self.assertEqual(cart["discountedGrandTotal"], 19)

        quantity_update = self.query(
            """
            mutation UpdateUserCartCount($input: UpdateCartCountInput!) {
              updateUserCartCount(input: $input) {
                success quantity itemTotal foodTotal grandTotal
              }
            }
            """,
            variables={
                "input": {
                    "variation_id": f"{self.product.pk}-{self.variation.pk}",
                    "foodId": str(self.product.pk),
                    "categoryId": str(self.category.pk),
                    "variationId": str(self.variation.pk),
                    "action": "decrease",
                    "count": 2,
                }
            },
            headers=self.auth_headers,
        )
        self.assertResponseNoErrors(quantity_update)
        self.assertEqual(
            quantity_update.json()["data"]["updateUserCartCount"]["grandTotal"],
            19,
        )

        checkout = self.query(
            """
            query CalculateCheckout($isPickup: Boolean) {
              calculateCheckout(isPickup: $isPickup) {
                success subtotal deliveryCharges grandTotal checkoutQuoteId
                items { foodId foodTitle quantity unitPrice itemTotal }
              }
              getScheduleByDay { date day dayId timings { id times { id startTime endTime maxOrder } } }
            }
            """,
            variables={"isPickup": True},
            headers=self.auth_headers,
        )
        self.assertResponseNoErrors(checkout)
        checkout_data = checkout.json()["data"]["calculateCheckout"]
        self.assertEqual(checkout_data["subtotal"], 19)
        self.assertEqual(checkout_data["grandTotal"], 19)
        self.assertTrue(checkout_data["checkoutQuoteId"])

        placed = self.query(
            """
            mutation PlaceOrder(
              $address: AddressInput!, $orderDate: String!, $checkoutQuoteId: String!
            ) {
              placeOrder(
                paymentMethod: "COD", address: $address, tipping: 0,
                orderDate: $orderDate, isPickedUp: true,
                checkoutQuoteId: $checkoutQuoteId, idempotencyKey: "cart-test-order"
              ) {
                _id orderId orderStatus orderDate expectedTime isPickedUp
              }
            }
            """,
            variables={
                "address": {
                    "label": "Pickup",
                    "deliveryAddress": "",
                    "details": "",
                    "longitude": "0",
                    "latitude": "0",
                },
                "orderDate": timezone.now().isoformat(),
                "checkoutQuoteId": checkout_data["checkoutQuoteId"],
            },
            headers=self.auth_headers,
        )
        self.assertResponseNoErrors(placed)
        order = placed.json()["data"]["placeOrder"]
        self.assertTrue(order["orderId"].startswith("SV-"))
        self.assertEqual(order["orderStatus"], "PENDING")
        self.assertTrue(order["isPickedUp"])

        history = self.query(
            """
            query SingleVendorActiveOrders($limit: Int, $page: Int) {
              getUsersActiveOrders(limit: $limit, page: $page) {
                _id orderId orderStatus createdAt orderDate expectedTime
                restaurant { name image }
              }
            }
            """,
            variables={"limit": 10, "page": 1},
            headers=self.auth_headers,
        )
        self.assertResponseNoErrors(history)
        self.assertEqual(
            history.json()["data"]["getUsersActiveOrders"][0]["orderId"],
            order["orderId"],
        )

        recent = self.query(
            """
            query SingleVendorRecentActiveOrder {
              recentActiveOrder {
                success
                rawOrder {
                  _id orderId orderStatus orderState orderAmount createdAt
                  expectedTime completionTime isPickedUp
                  restaurant { _id name image address }
                  deliveryAddress { deliveryAddress }
                  items { _id title quantity }
                  eta { phase estimatedArrivalAt windowStartAt windowEndAt }
                }
              }
            }
            """,
            headers=self.auth_headers,
        )
        self.assertResponseNoErrors(recent)
        self.assertEqual(
            recent.json()["data"]["recentActiveOrder"]["rawOrder"]["orderId"],
            order["orderId"],
        )

        details = self.query(
            """
            query OrderDetailsAndTracking($orderId: String!, $id: ID!) {
              orderDetailsPage(orderId: $orderId) {
                success
                rawOrder {
                  _id orderId orderStatus orderState paymentMethod paidAmount
                  orderAmount tipping taxationAmount createdAt orderDate
                  expectedTime isPickedUp deliveryType deliveryCharges
                  instructions
                  restaurant { name address location { coordinates } }
                  deliveryAddress { deliveryAddress details label location { coordinates } }
                  items {
                    _id food title description quantity variationTitle
                    variation { _id title price discounted }
                  }
                }
                data {
                  _id orderId orderStatus paymentStatus orderAmount
                  deliveryCharges deliveryDiscount couponDiscount tipping
                  taxationAmount itemsSubTotal isPickedUp
                  deliveryAddress { deliveryAddress details label }
                  items { _id food title image quantity foodTitle foodQuantity variationTotal }
                }
              }
              orderTracking(id: $id) { orderId status riderLocation { latitude longitude } }
            }
            """,
            variables={"orderId": order["orderId"], "id": order["_id"]},
            headers=self.auth_headers,
        )
        self.assertResponseNoErrors(details)
        details_data = details.json()["data"]
        self.assertTrue(details_data["orderDetailsPage"]["success"])
        self.assertEqual(
            details_data["orderDetailsPage"]["rawOrder"]["items"][0]["title"],
            "Classic Burger",
        )
        self.assertEqual(
            details_data["orderDetailsPage"]["data"]["items"][0]["quantity"],
            2,
        )
        self.assertIsNotNone(details_data["orderTracking"], details_data)
        self.assertEqual(details_data["orderTracking"]["orderId"], order["orderId"])

        cleared = self.query(
            "{ getUserCart { success foods { foodId } discountedGrandTotal } }",
            headers=self.auth_headers,
        )
        self.assertResponseNoErrors(cleared)
        self.assertEqual(cleared.json()["data"]["getUserCart"]["foods"], [])

    def test_support_ticket_listing_accepts_customer_web_selection(self):
        profile = self.query(
            """
            query SingleVendorProfile {
              profile {
                _id name phone phoneIsVerified email emailIsVerified
                notificationToken userType isActive stripe_plan_id
                isOrderNotification isOfferNotification
                addresses { _id label deliveryAddress details selected }
                favourite
              }
            }
            """,
            headers=self.auth_headers,
        )
        self.assertResponseNoErrors(profile)

        response = self.query(
            """
            query GetSingleUserSupportTickets($input: SingleUserSupportTicketsInput!) {
              getSingleUserSupportTickets(input: $input) {
                tickets {
                  _id title description status category orderId otherDetails
                  createdAt updatedAt user { _id name email phone }
                }
                docsCount totalPages currentPage
              }
            }
            """,
            variables={
                "input": {
                    "userId": str(self.account.pk),
                    "filters": {"page": 1, "limit": 10},
                }
            },
            headers=self.auth_headers,
        )
        self.assertResponseNoErrors(response)
        self.assertEqual(
            response.json()["data"]["getSingleUserSupportTickets"]["docsCount"],
            0,
        )

    def test_favorite_food_toggle_and_single_vendor_account_queries(self):
        toggled = self.query(
            """
            mutation ToggleFavoriteFood($id: ID!) {
              toggleFavoriteFoodSingleVendor(id: $id) {
                success message isFavorite
              }
            }
            """,
            variables={"id": str(self.product.pk)},
            headers=self.auth_headers,
        )
        self.assertResponseNoErrors(toggled)
        self.assertTrue(toggled.json()["data"]["toggleFavoriteFoodSingleVendor"]["isFavorite"])

        favorites = self.query(
            """
            query {
              getFavoriteFoodsSingleVendor(limit: 10, skip: 0) {
                success data { _id title image categoryId isFavourite variations { _id title price discounted } }
              }
              couponsbyRestaurant { _id title discount enabled couponType }
              getAllUserCredits { credits }
              getAllSubscriptionPlans {
                plans { id amount interval intervalCount productName productId discountPercent }
              }
            }
            """,
            headers=self.auth_headers,
        )
        self.assertResponseNoErrors(favorites)
        result = favorites.json()["data"]
        self.assertEqual(result["getFavoriteFoodsSingleVendor"]["data"][0]["_id"], str(self.product.pk))
        self.assertEqual(result["getAllUserCredits"]["credits"], 0)
        self.assertEqual(result["couponsbyRestaurant"], [])
        self.assertEqual(result["getAllSubscriptionPlans"]["plans"], [])

        removed = self.query(
            """
            mutation ToggleFavoriteFood($id: ID!) {
              toggleFavoriteFoodSingleVendor(id: $id) { success isFavorite }
            }
            """,
            variables={"id": str(self.product.pk)},
            headers=self.auth_headers,
        )
        self.assertResponseNoErrors(removed)
        self.assertFalse(removed.json()["data"]["toggleFavoriteFoodSingleVendor"]["isFavorite"])

    def test_customer_mode_does_not_block_single_vendor_storefront(self):
        self.account.mode = DemoAccount.Mode.MULTI
        self.account.save(update_fields=["mode"])

        response = self.query(
            """
            query {
              getUserCart { success foods { foodId } }
              calculateCheckout { success subtotal grandTotal }
              getUsersPastOrders(limit: 10, page: 1) { orderId }
              getUsersActiveOrders(limit: 10, page: 1) { orderId }
            }
            """,
            headers=self.auth_headers,
        )

        self.assertResponseNoErrors(response)
        data = response.json()["data"]
        self.assertTrue(data["getUserCart"]["success"])
        self.assertTrue(data["calculateCheckout"]["success"])
        self.assertEqual(data["getUsersPastOrders"], [])
        self.assertEqual(data["getUsersActiveOrders"], [])

    def test_product_detail_and_similar_foods_match_single_vendor_documents(self):
        similar_product = Product.objects.create(
            category=self.category,
            title="Veggie Burger",
            slug="cart-veggie-burger",
        )
        ProductVariation.objects.create(
            product=similar_product,
            title="Regular",
            price="8.00",
        )

        response = self.query(
            """
            query ProductDetails($foodId: ID!, $categoryId: ID) {
              getFoodDetails(foodId: $foodId, categoryId: $categoryId) {
                id title description image isPopular isOutOfStock cartQuantity
                usage ingredients nutritionDetail categoryId
                nutritions { name quantity }
                variations {
                  id title price isOutOfStock cartQuantity isSelected
                  actualUnitPrice discountedUnitPrice
                  deal { id discountType discountValue isActive }
                  addons {
                    id title description isSelected quantityMinimum quantityMaximum
                    options { id title description price isSelected }
                  }
                }
              }
              getSimilarFoods(foodId: $foodId, skip: 0, limit: 5) {
                items {
                  id title description image categoryId isOutOfStock
                  variations {
                    id title price isOutOfStock
                    deal { id discountType discountValue isActive }
                  }
                }
                pagination { totalItems hasMore }
              }
            }
            """,
            variables={
                "foodId": str(self.product.pk),
                "categoryId": str(self.category.pk),
            },
        )

        self.assertResponseNoErrors(response)
        data = response.json()["data"]
        self.assertEqual(data["getFoodDetails"]["id"], str(self.product.pk))
        self.assertEqual(data["getFoodDetails"]["variations"][0]["price"], 9.5)
        self.assertEqual(
            data["getSimilarFoods"]["items"][0]["id"],
            str(similar_product.pk),
        )
        self.assertEqual(
            data["getSimilarFoods"]["pagination"]["totalItems"],
            1,
        )

        wrong_category = Category.objects.create(
            name="Drinks",
            slug="cart-drinks",
        )
        mismatch = self.query(
            """
            query ProductByWrongCategory($foodId: ID!, $categoryId: ID) {
              getFoodDetails(foodId: $foodId, categoryId: $categoryId) { id }
            }
            """,
            variables={
                "foodId": str(self.product.pk),
                "categoryId": str(wrong_category.pk),
            },
        )
        self.assertResponseNoErrors(mismatch)
        self.assertIsNone(mismatch.json()["data"]["getFoodDetails"])


class MultiVendorDiscoveryTests(GraphQLTestCase):
    GRAPHQL_URL = "/graphql"

    @classmethod
    def setUpTestData(cls):
        cuisine = Cuisine.objects.create(
            name="Burgers",
            slug="burgers",
            description="Burgers and grills.",
            shop_type=Cuisine.ShopType.RESTAURANT,
        )
        cls.restaurant = Restaurant.objects.create(
            name="Enatega Grill",
            slug="enatega-grill",
            shop_type=Restaurant.ShopType.RESTAURANT,
            location={"coordinates": [-73.9, 40.7]},
            review_average="4.80",
            opening_times=[
                {
                    "day": "Monday",
                    "times": [
                        {"startTime": ["9", "00"], "endTime": ["21", "00"]}
                    ],
                }
            ],
        )
        cls.restaurant.cuisines.add(cuisine)
        cls.category = Category.objects.create(
            restaurant=cls.restaurant,
            name="Burgers",
            slug="burgers",
        )
        cls.product = Product.objects.create(
            category=cls.category,
            title="Classic Burger",
            slug="classic-burger",
            description="A house favorite.",
            image="https://example.com/burger.png",
        )
        ProductVariation.objects.create(
            product=cls.product,
            title="Regular",
            price="9.50",
        )
        ShopType.objects.create(name="Restaurants", slug="restaurant")
        cls.zone = DeliveryZone.objects.create(
            title="Central",
            description="Local delivery area.",
            location={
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
        )
        Banner.objects.create(
            title="Welcome",
            slug="welcome",
            shop_type="restaurant",
            file="https://example.com/banner.png",
        )

    def test_multivendor_home_queries_return_restaurants_cuisines_and_shop_types(self):
        response = self.query(
            """
            query {
              banners { _id title slug shopType }
              attachedCuisines { _id name shopType }
              nearByRestaurantsCuisines(shopType: "restaurant") {
                _id name shopType
              }
              nearByRestaurantsPreview(
                latitude: 40.7, longitude: -73.9, page: 1, limit: 6
              ) {
                restaurants {
                  _id name shopType minimumOrder deliveryTime reviewAverage
                  location { coordinates }
                  cuisines
                  openingTimes { day times { startTime endTime } }
                  isAvailable isActive
                }
              }
              mostOrderedRestaurantsPreview(
                latitude: 40.7, longitude: -73.9, page: 1, limit: 6
              ) { _id name }
              topRatedVendorsPreview(latitude: 40.7, longitude: -73.9) {
                _id name reviewAverage
              }
              fetchAllShopTypes {
                data { _id image name slug }
              }
            }
            """
        )

        self.assertResponseNoErrors(response)
        data = response.json()["data"]
        self.assertEqual(data["banners"][0]["slug"], "welcome")
        self.assertEqual(data["attachedCuisines"][0]["name"], "Burgers")
        restaurant = data["nearByRestaurantsPreview"]["restaurants"][0]
        self.assertEqual(restaurant["name"], "Enatega Grill")
        self.assertEqual(restaurant["location"]["coordinates"], [-73.9, 40.7])
        self.assertEqual(restaurant["openingTimes"][0]["day"], "Monday")
        self.assertEqual(
            data["nearByRestaurantsCuisines"][0]["shopType"], "restaurant"
        )
        self.assertEqual(data["fetchAllShopTypes"]["data"][0]["slug"], "restaurant")

    def test_restaurant_detail_returns_categories_with_menu_products(self):
        response = self.query(
            """
            query RestaurantMenu($id: ID!) {
              restaurant(id: $id) {
                _id
                categories {
                  _id
                  title
                  foods {
                    _id
                    title
                    description
                    image
                    variations { _id title price }
                  }
                }
              }
            }
            """,
            variables={"id": str(self.restaurant.id)},
        )

        self.assertResponseNoErrors(response)
        categories = response.json()["data"]["restaurant"]["categories"]
        self.assertEqual(categories[0]["title"], "Burgers")
        self.assertEqual(categories[0]["foods"][0]["title"], "Classic Burger")
        self.assertEqual(
            categories[0]["foods"][0]["variations"][0]["price"],
            9.5,
        )

    def test_zones_query_returns_delivery_zone_geometry(self):
        response = self.query(
            """
            query {
              zones {
                _id title description isActive
                location { coordinates }
              }
            }
            """
        )

        self.assertResponseNoErrors(response)
        zones = response.json()["data"]["zones"]
        self.assertEqual(len(zones), 1)
        self.assertEqual(zones[0]["_id"], str(self.zone.pk))
        self.assertTrue(zones[0]["isActive"])
        self.assertEqual(
            zones[0]["location"]["coordinates"],
            self.zone.location["coordinates"],
        )


class BusinessPortalApiTests(TestCase):
    def setUp(self):
        self.zone = DeliveryZone.objects.create(title="Downtown")
        self.owner = DemoAccount.objects.create(
            identifier="owner@example.test",
            role=DemoAccount.Role.STORE,
            mode=DemoAccount.Mode.MULTI,
            password_hash=make_password("owner-password"),
            name="Store Owner",
        )
        self.restaurant = Restaurant.objects.create(
            name="Portal Kitchen",
            slug="portal-kitchen",
            location={"coordinates": [-84.0, 9.0]},
            tax="5.00",
            opening_times=[
                {"day": day, "times": [
                    {"startTime": ["00", "00"], "endTime": ["12", "00"]},
                    {"startTime": ["12", "00"], "endTime": ["00", "00"]},
                ]}
                for day in ("MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN")
            ],
        )
        StoreConfiguration.objects.create(delivery_rate="2.00")
        self.business = BusinessProfile.objects.create(
            owner=self.owner,
            name=self.restaurant.name,
            mode=BusinessProfile.Mode.MULTI,
            restaurant=self.restaurant,
            delivery_zone=self.zone,
        )
        self.customer = DemoAccount.objects.create(
            identifier="customer@example.test",
            role=DemoAccount.Role.CUSTOMER,
            mode=DemoAccount.Mode.MULTI,
            password_hash=make_password("customer-password"),
            name="Portal Customer",
        )
        self.category = Category.objects.create(
            restaurant=self.restaurant,
            name="Meals",
            slug="meals",
        )
        self.product = Product.objects.create(
            business=self.business,
            category=self.category,
            title="Rice Bowl",
            slug="portal-rice-bowl",
        )
        self.variation = ProductVariation.objects.create(
            product=self.product,
            title="Regular",
            price="5.00",
        )
        self.owner_token = signing.dumps(
            str(self.owner.pk), salt="enatega.local.access"
        )
        self.customer_token = signing.dumps(
            str(self.customer.pk), salt="enatega.local.access"
        )

    def _api(self, path, method="get", data=None, token=None):
        request = getattr(self.client, method)
        kwargs = {}
        if token:
            kwargs["HTTP_AUTHORIZATION"] = f"Bearer {token}"
        if data is not None:
            kwargs.update(
                data=json.dumps(data),
                content_type="application/json",
            )
        return request(path, **kwargs)

    def test_single_vendor_preparation_and_dispatch_guard(self):
        order = SingleVendorOrder.objects.create(
            customer=self.customer, business=self.business, order_id="SV-PREP-TEST",
            order_amount="5.00", delivery_charges="0.00", order_date=timezone.now(),
        )
        url = f"/api/portal/orders/{order.order_id}"
        dispatch = self._api(f"{url}/assign-best-rider", "post", {}, self.owner_token)
        self.assertEqual(dispatch.status_code, 409)
        self.assertIn("aceptar", dispatch.json()["error"]["message"])
        preparing = self._api(url, "patch", {"status": "PREPARING"}, self.owner_token)
        self.assertEqual(preparing.status_code, 409, preparing.content)
        confirmed = self._api(url, "patch", {"status": "CONFIRMED"}, self.owner_token)
        self.assertEqual(confirmed.status_code, 200, confirmed.content)
        order.refresh_from_db()
        self.assertEqual(order.status, "CONFIRMED")
        dispatch = self._api(f"{url}/assign-best-rider", "post", {}, self.owner_token)
        self.assertEqual(dispatch.json()["error"]["code"], "NO_RIDER_AVAILABLE")
        preparing = self._api(url, "patch", {"status": "PREPARING"}, self.owner_token)
        self.assertEqual(preparing.status_code, 200, preparing.content)
        ready = self._api(url, "patch", {"status": "READY_FOR_PICKUP"}, self.owner_token)
        self.assertEqual(ready.status_code, 200, ready.content)
        order.refresh_from_db()
        self.assertEqual(order.status, "READY_FOR_PICKUP")
        dispatch = self._api(f"{url}/assign-best-rider", "post", {}, self.owner_token)
        self.assertEqual(dispatch.json()["error"]["code"], "NO_RIDER_AVAILABLE")

    def test_single_vendor_search_includes_approved_taxi_but_not_unapproved(self):
        from taxi.models import TaxiDriver

        def make_taxi(identifier, approved, latitude):
            account = DemoAccount.objects.create(
                identifier=identifier, role=DemoAccount.Role.RIDER, mode=DemoAccount.Mode.MULTI,
                password_hash=make_password("test-password"), name="Taxi rider",
            )
            profile = RiderProfile.objects.create(
                account=account, vehicle_type="car", platform_delivery_approved=approved,
                is_available=True, latitude=latitude, longitude="-84.0",
            )
            TaxiDriver.objects.create(rider=profile)
            return account, profile

        unapproved, _ = make_taxi("unapproved@example.test", False, "9.00001")
        approved, profile = make_taxi("approved@example.test", True, "9.001")
        order = SingleVendorOrder.objects.create(
            customer=self.customer, business=self.business, order_id="SV-TAXI-DELIVERY",
            status="READY_FOR_PICKUP", order_amount="5.00", delivery_charges="0.00",
            order_date=timezone.now(),
        )
        response = self._api(
            f"/api/portal/orders/{order.order_id}/assign-best-rider", "post", {}, self.owner_token,
        )
        self.assertEqual(response.status_code, 200, response.content)
        order.refresh_from_db()
        self.assertEqual(order.assigned_rider_id, profile.pk)
        token = signing.dumps(str(approved.pk), salt="enatega.local.access")
        result = self._api("/graphql", "post", {"query": "{ riderOrders { orderId } }"}, token).json()
        self.assertEqual(result["data"]["riderOrders"][0]["orderId"], order.order_id)
        token = signing.dumps(str(unapproved.pk), salt="enatega.local.access")
        result = self._api("/graphql", "post", {"query": "{ riderOrders { orderId } }"}, token).json()
        self.assertEqual(result["data"]["riderOrders"], [])

    def test_pickup_location_is_validated_scoped_and_exposed_to_assigned_rider(self):
        pickup = {"address": "Frente al parque", "latitude": 9.9325, "longitude": -84.0796}
        response = self._api("/api/portal/settings", "put", {"pickupLocation": pickup}, self.owner_token)
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json()["settings"]["pickupLocation"], pickup)
        reloaded = self._api("/api/portal/settings", token=self.owner_token)
        self.assertEqual(reloaded.json()["settings"]["pickupLocation"], pickup)
        self.restaurant.refresh_from_db()
        self.assertEqual(self.restaurant.location["coordinates"], [-84.0796, 9.9325])
        for invalid in (
            {**pickup, "latitude": 91},
            {**pickup, "longitude": True},
            {**pickup, "address": ""},
            {**pickup, "latitude": 0, "longitude": 0},
        ):
            response = self._api("/api/portal/settings", "put", {
                "businessName": "No guardar", "pickupLocation": invalid,
            }, self.owner_token)
            self.assertEqual(response.status_code, 400, response.content)
            self.business.refresh_from_db()
            self.assertEqual(self.business.name, "Portal Kitchen")
        denied = self._api("/api/portal/settings", "put", {"pickupLocation": pickup}, self.customer_token)
        self.assertEqual(denied.status_code, 403)

        rider_account = DemoAccount.objects.create(
            identifier="pickup-rider@example.test", role=DemoAccount.Role.RIDER,
            mode=DemoAccount.Mode.MULTI, password_hash=make_password("test"),
        )
        rider = RiderProfile.objects.create(
            account=rider_account, business=self.business, zone=self.zone,
            vehicle_type=RiderProfile.VehicleType.BICYCLE,
        )
        order = MultiVendorOrder.objects.create(
            customer=self.customer, business=self.business, assigned_rider=rider,
            order_id="MV-PICKUP", status="READY_FOR_PICKUP",
            order_amount="5.00", delivery_charges="0", order_date=timezone.now(),
        )
        token = signing.dumps(str(rider_account.pk), salt="enatega.local.access")
        query = """query($id: String!) {
          rider(id: $id) { _id zone { _id } }
          riderOrders { orderId orderStatus user { name } restaurant { address location { coordinates } } }
        }"""
        response = self._api("/graphql", "post", {"query": query, "variables": {"id": str(rider_account.pk)}}, token)
        self.assertNotIn("errors", response.json())
        result = response.json()["data"]["riderOrders"]
        self.assertEqual(result[0]["orderId"], order.order_id)
        self.assertEqual(result[0]["orderStatus"], "ASSIGNED")
        self.assertEqual(result[0]["restaurant"]["address"], pickup["address"])
        self.assertEqual(result[0]["restaurant"]["location"]["coordinates"], [-84.0796, 9.9325])
        denied = self._api("/graphql", "post", {"query": query, "variables": {"id": str(rider_account.pk)}}, self.customer_token)
        self.assertEqual(denied.json()["errors"][0]["extensions"]["code"], "UNAUTHENTICATED")
        other_account = DemoAccount.objects.create(
            identifier="other-pickup-rider@example.test", role=DemoAccount.Role.RIDER,
            mode=DemoAccount.Mode.MULTI, password_hash=make_password("test"),
        )
        RiderProfile.objects.create(
            account=other_account, business=self.business, zone=self.zone,
            vehicle_type=RiderProfile.VehicleType.BICYCLE,
        )
        other_token = signing.dumps(str(other_account.pk), salt="enatega.local.access")
        response = self._api("/graphql", "post", {"query": "{ riderOrders { orderId } }"}, other_token)
        self.assertEqual(response.json()["data"]["riderOrders"], [])
        denied = self._api("/graphql", "post", {"query": query, "variables": {"id": str(rider_account.pk)}}, other_token)
        self.assertEqual(denied.json()["errors"][0]["extensions"]["code"], "FORBIDDEN")

    def test_single_business_pickup_location_does_not_change_other_business(self):
        owner = DemoAccount.objects.create(
            identifier="single-pickup-owner@example.test", role=DemoAccount.Role.STORE,
            mode=DemoAccount.Mode.SINGLE, password_hash=make_password("test"),
        )
        business = BusinessProfile.objects.create(owner=owner, name="Tienda propia", mode=BusinessProfile.Mode.SINGLE)
        token = signing.dumps(str(owner.pk), salt="enatega.local.access")
        pickup = {"address": "Entrada norte", "latitude": 10.1, "longitude": -84.2}
        response = self._api("/api/portal/settings", "put", {"pickupLocation": pickup}, token)
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json()["settings"]["pickupLocation"], pickup)
        reloaded = self._api("/api/portal/settings", token=token)
        self.assertEqual(reloaded.json()["settings"]["pickupLocation"], pickup)
        response = self._api("/api/portal/settings", "put", {"deliverySettings": {"other": True}}, token)
        self.assertEqual(response.json()["settings"]["pickupLocation"], pickup)
        self.restaurant.refresh_from_db()
        self.assertEqual(self.restaurant.location["coordinates"], [-84.0, 9.0])
        rider_account = DemoAccount.objects.create(
            identifier="single-pickup-rider@example.test", role=DemoAccount.Role.RIDER,
            mode=DemoAccount.Mode.SINGLE, password_hash=make_password("test"),
        )
        rider = RiderProfile.objects.create(
            account=rider_account, business=business, vehicle_type=RiderProfile.VehicleType.CAR,
        )
        SingleVendorOrder.objects.create(
            customer=self.customer, business=business, assigned_rider=rider,
            order_id="SV-PICKUP", status="READY_FOR_PICKUP",
            order_amount="5", delivery_charges="0", order_date=timezone.now(),
        )
        rider_token = signing.dumps(str(rider_account.pk), salt="enatega.local.access")
        query = "{ riderOrders { orderId orderState restaurant { name address location { coordinates } } } }"
        response = self._api("/graphql", "post", {"query": query}, rider_token)
        self.assertNotIn("errors", response.json())
        restaurant = response.json()["data"]["riderOrders"][0]["restaurant"]
        self.assertEqual(restaurant["name"], "Tienda propia")
        self.assertEqual(restaurant["address"], "Entrada norte")
        self.assertEqual(restaurant["location"]["coordinates"], [-84.2, 10.1])

    def test_single_business_with_restaurant_saves_pickup_to_its_restaurant(self):
        owner = DemoAccount.objects.create(
            identifier="single-linked-owner@example.test", role=DemoAccount.Role.STORE,
            mode=DemoAccount.Mode.SINGLE, password_hash=make_password("test"),
        )
        restaurant = Restaurant.objects.create(name="Local", slug="single-linked")
        BusinessProfile.objects.create(
            owner=owner, name="Local", mode=BusinessProfile.Mode.SINGLE, restaurant=restaurant,
        )
        token = signing.dumps(str(owner.pk), salt="enatega.local.access")
        pickup = {"address": "Entrada", "latitude": 10.0, "longitude": -84.0}
        response = self._api("/api/portal/settings", "put", {"pickupLocation": pickup}, token)
        self.assertEqual(response.status_code, 200, response.content)
        restaurant.refresh_from_db()
        self.assertEqual(restaurant.address, "Entrada")
        self.assertEqual(restaurant.location["coordinates"], [-84.0, 10.0])

    def test_product_visibility_can_be_changed_without_changing_other_fields(self):
        for active in (False, True):
            response = self._api(
                f"/api/portal/products/{self.product.pk}",
                "put", {"isActive": active}, self.owner_token,
            )
            self.assertEqual(response.status_code, 200, response.content)
            self.assertEqual(response.json()["product"]["isActive"], active)
            self.product.refresh_from_db()
            self.variation.refresh_from_db()
            self.assertEqual(self.product.title, "Rice Bowl")
            self.assertEqual(self.variation.price, Decimal("5.00"))

    def test_assignment_uses_saved_pickup_location_without_delivery_zone(self):
        self.business.delivery_zone = None
        self.business.save(update_fields=["delivery_zone"])
        self.restaurant.location = {}
        self.restaurant.save(update_fields=["location"])
        rider_account = DemoAccount.objects.create(
            identifier="zone-rider@example.test", role=DemoAccount.Role.RIDER,
            mode=DemoAccount.Mode.MULTI, password_hash=make_password("test-password"),
            name="Rider",
        )
        rider = RiderProfile.objects.create(
            account=rider_account, business=self.business, zone=None,
            vehicle_type=RiderProfile.VehicleType.BICYCLE, is_available=True,
            latitude="9.001", longitude="-84.001",
        )
        order = MultiVendorOrder.objects.create(
            customer=self.customer, business=self.business, order_id="MV-ZONE",
            status="CONFIRMED",
            order_amount="5.00", delivery_charges="0.00",
            order_date=timezone.now(), address={"latitude": "50.0", "longitude": "10.0"},
        )
        path = f"/api/portal/orders/{order.order_id}/assign-best-rider"
        response = self._api(path, "post", {}, self.owner_token)
        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.json()["error"]["code"], "PICKUP_LOCATION_REQUIRED")
        order.refresh_from_db()
        self.assertIsNone(order.assigned_rider_id)

        pickup = {"address": "Local", "latitude": 9.0, "longitude": -84.0}
        response = self._api(
            "/api/portal/settings", "put", {"pickupLocation": pickup}, self.owner_token,
        )
        self.assertEqual(response.status_code, 200, response.content)
        response = self._api(path, "post", {}, self.owner_token)
        self.assertEqual(response.status_code, 200, response.content)
        order.refresh_from_db()
        self.assertEqual(order.assigned_rider_id, rider.pk)

    def test_platform_delivery_rider_receives_orders_without_exposing_other_businesses(self):
        account = DemoAccount.objects.create(
            identifier="platform-rider@example.test", role=DemoAccount.Role.RIDER,
            mode=DemoAccount.Mode.MULTI, password_hash=make_password("test-password"), name="Rider",
        )
        rider = RiderProfile.objects.create(
            account=account, vehicle_type="motorbike", platform_delivery_approved=True,
            is_available=True, latitude="9.001", longitude="-84.001",
        )
        taxi_account = DemoAccount.objects.create(
            identifier="taxi-only@example.test", role=DemoAccount.Role.RIDER,
            mode=DemoAccount.Mode.MULTI, password_hash=make_password("test-password"), name="Taxi",
        )
        RiderProfile.objects.create(
            account=taxi_account, vehicle_type="car", is_available=True,
            latitude="9.000", longitude="-84.000",
        )
        order = MultiVendorOrder.objects.create(
            customer=self.customer, business=self.business, order_id="MV-PLATFORM",
            status="CONFIRMED",
            order_amount="5.00", delivery_charges="0.00", order_date=timezone.now(), address={},
        )
        response = self._api(
            f"/api/portal/orders/{order.order_id}/assign-best-rider", "post", {}, self.owner_token,
        )
        self.assertEqual(response.status_code, 200, response.content)
        order.refresh_from_db()
        self.assertEqual(order.assigned_rider_id, rider.pk)
        token = signing.dumps(str(account.pk), salt="enatega.local.access")
        result = self._api("/graphql", "post", {"query": "{ riderOrders { orderId } }"}, token).json()
        self.assertEqual(result["data"]["riderOrders"][0]["orderId"], "MV-PLATFORM")
        taxi_token = signing.dumps(str(taxi_account.pk), salt="enatega.local.access")
        other = self._api("/graphql", "post", {"query": "{ riderOrders { orderId } }"}, taxi_token).json()
        self.assertEqual(other["data"]["riderOrders"], [])

    def test_selected_vehicle_rates_are_saved_and_stale_quotes_are_rejected(self):
        query = """
          mutation($restaurant: String!, $items: [OrderInput!]!, $address: AddressInput!,
                   $date: String!, $vehicle: String, $rate: Decimal, $delivery: Float!) {
            placeOrder(
              restaurant: $restaurant, orderInput: $items, paymentMethod: "COD",
              tipping: 0, taxationAmount: 0, deliveryCharges: $delivery, address: $address,
              orderDate: $date, isPickedUp: false, requestedVehicle: $vehicle,
              quotedRiderRate: $rate
            ) {
              orderId orderAmount deliveryCharges taxationAmount requestedVehicle riderRate
            }
          }
        """
        variables = {
            "restaurant": str(self.restaurant.pk),
            "items": [{
                "food": str(self.product.pk), "variation": str(self.variation.pk),
                "quantity": 1, "addons": [],
            }],
            "address": {
                "label": "Home", "deliveryAddress": "Main Street", "details": "",
                "longitude": "-84", "latitude": "9",
            },
            "date": timezone.now().isoformat(),
        }
        public_rates = self._api(
            "/graphql", "post",
            {"query": "{ publicRiderRates { bicycle motorbike car } }"},
        ).json()
        self.assertNotIn("errors", public_rates, public_rates)
        self.assertEqual(Decimal(public_rates["data"]["publicRiderRates"]["bicycle"]), Decimal("700"))
        for vehicle, rate in (("skateboard", "700"), ("bicycle", None)):
            response = self._api(
                "/graphql", "post",
                {"query": query, "variables": {**variables, "vehicle": vehicle, "rate": rate, "delivery": 700}},
                self.customer_token,
            )
            self.assertEqual(response.json()["errors"][0]["extensions"]["code"], "BAD_USER_INPUT")
        self.assertEqual(MultiVendorOrder.objects.count(), 0)
        for vehicle, rate in (("bicycle", "700"), ("motorbike", "1000"), ("car", "1000")):
            response = self._api(
                "/graphql", "post",
                {"query": query, "variables": {**variables, "vehicle": vehicle, "rate": rate, "delivery": float(rate)}},
                self.customer_token,
            )
            result = response.json()
            self.assertNotIn("errors", result, result)
            placed = result["data"]["placeOrder"]
            self.assertEqual(placed["requestedVehicle"], vehicle)
            self.assertEqual(Decimal(placed["riderRate"]), Decimal(rate))
            self.assertEqual(Decimal(str(placed["deliveryCharges"])), Decimal(rate))
            self.assertEqual(Decimal(str(placed["orderAmount"])), Decimal(rate) + Decimal("5.25"))

        configuration = StoreConfiguration.objects.get(pk=1)
        configuration.bicycle_rider_rate = Decimal("800")
        configuration.save(update_fields=["bicycle_rider_rate"])
        count = MultiVendorOrder.objects.count()
        response = self._api(
            "/graphql", "post",
            {"query": query, "variables": {**variables, "vehicle": "bicycle", "rate": "700", "delivery": 700}},
            self.customer_token,
        )
        self.assertEqual(response.json()["errors"][0]["extensions"]["code"], "RIDER_RATE_CHANGED")
        self.assertEqual(MultiVendorOrder.objects.count(), count)
        self.assertEqual(
            MultiVendorOrder.objects.get(requested_vehicle="bicycle").rider_rate,
            Decimal("700"),
        )

        self.restaurant.free_delivery = True
        self.restaurant.save(update_fields=["free_delivery"])
        response = self._api(
            "/graphql", "post",
            {"query": query, "variables": {**variables, "vehicle": "bicycle", "rate": "800", "delivery": 800}},
            self.customer_token,
        )
        self.assertEqual(response.json()["errors"][0]["extensions"]["code"], "DELIVERY_PRICE_CHANGED")
        self.assertEqual(MultiVendorOrder.objects.count(), count)
        response = self._api(
            "/graphql", "post",
            {"query": query, "variables": {**variables, "vehicle": "bicycle", "rate": "800", "delivery": 0}},
            self.customer_token,
        )
        result = response.json()
        self.assertNotIn("errors", result, result)
        self.assertEqual(result["data"]["placeOrder"]["deliveryCharges"], 0)
        self.assertEqual(Decimal(result["data"]["placeOrder"]["riderRate"]), Decimal("800"))

    def test_available_riders_lists_live_candidates_and_manual_assignment_checks_vehicle(self):
        order = MultiVendorOrder.objects.create(
            customer=self.customer,
            business=self.business,
            order_id="MV-LIVE-RIDERS",
            status="CONFIRMED",
            order_amount="705.00",
            delivery_charges="700.00",
            requested_vehicle="bicycle",
            rider_rate="700.00",
            order_date=timezone.now(),
        )
        riders = {}
        for vehicle, approved in (("bicycle", False), ("motorbike", True)):
            account = DemoAccount.objects.create(
                identifier=f"available-{vehicle}@example.test",
                role=DemoAccount.Role.RIDER,
                mode=DemoAccount.Mode.MULTI,
                password_hash=make_password("test-password"),
                name=f"Available {vehicle}",
            )
            riders[vehicle] = RiderProfile.objects.create(
                account=account,
                business=self.business if not approved else None,
                vehicle_type=vehicle,
                platform_delivery_approved=approved,
                is_available=True,
                latitude="9.001",
                longitude="-84.001",
            )

        with patch(
            "django.db.models.query.QuerySet.select_for_update",
            side_effect=AssertionError("Availability reads must not lock rows."),
        ):
            candidates = self._api(
                f"/api/portal/orders/{order.order_id}/available-riders",
                token=self.owner_token,
            )
        self.assertEqual(candidates.status_code, 200, candidates.content)
        listed = {rider["vehicleType"]: rider for rider in candidates.json()["riders"]}
        self.assertEqual(set(listed), {"bicycle", "motorbike"})
        self.assertTrue(listed["bicycle"]["matchesRequestedVehicle"])
        self.assertFalse(listed["motorbike"]["matchesRequestedVehicle"])
        self.assertGreaterEqual(listed["bicycle"]["distanceKm"], 0)
        self.assertAlmostEqual(listed["bicycle"]["latitude"], 9.001)
        self.assertAlmostEqual(listed["bicycle"]["longitude"], -84.001)
        self.assertNotIn("phone", listed["bicycle"])
        self.assertEqual(candidates.json()["pickupLocation"], {
            "latitude": 9.0,
            "longitude": -84.0,
        })

        offered = self._api(
            f"/api/portal/orders/{order.order_id}/assign-rider",
            "post",
            {"riderId": str(riders["motorbike"].account_id)},
            self.owner_token,
        )
        self.assertEqual(offered.status_code, 200, offered.content)
        order.refresh_from_db()
        riders["motorbike"].refresh_from_db()
        self.assertEqual(order.assigned_rider_id, riders["motorbike"].pk)
        self.assertTrue(riders["motorbike"].is_available)

        conflict = self._api(
            f"/api/portal/orders/{order.order_id}/assign-rider",
            "post",
            {"riderId": str(riders["bicycle"].account_id)},
            self.owner_token,
        )
        self.assertEqual(conflict.status_code, 409, conflict.content)

    def test_dispatch_cascades_through_vehicle_types(self):
        order = MultiVendorOrder.objects.create(
            customer=self.customer, business=self.business, order_id="MV-VEHICLE",
            status="CONFIRMED",
            order_amount="705.00", delivery_charges="700.00", requested_vehicle="bicycle",
            rider_rate="700.00", order_date=timezone.now(),
            address={"latitude": "9.0", "longitude": "-84.0"},
        )
        for vehicle in ("motorbike", "bicycle"):
            account = DemoAccount.objects.create(
                identifier=f"{vehicle}@example.test", role=DemoAccount.Role.RIDER,
                mode=DemoAccount.Mode.MULTI, password_hash=make_password("test-password"),
                name=vehicle,
            )
            RiderProfile.objects.create(
                account=account, business=self.business, zone=self.zone,
                vehicle_type=vehicle, is_available=True,
                latitude="9.001", longitude="-84.001",
            )
        response = self._api(
            f"/api/portal/orders/{order.order_id}/assign-best-rider",
            "post", {}, self.owner_token,
        )
        self.assertEqual(response.status_code, 200, response.content)
        order.refresh_from_db()
        self.assertEqual(order.assigned_rider.vehicle_type, "bicycle")
        self.assertTrue(order.assigned_rider.is_available)
        another_order = MultiVendorOrder.objects.create(
            customer=self.customer, business=self.business, order_id="MV-BICYCLE-2",
            status="CONFIRMED",
            order_amount="705.00", delivery_charges="700.00", requested_vehicle="bicycle",
            rider_rate="700.00", order_date=timezone.now(),
            address={"latitude": "9.0", "longitude": "-84.0"},
        )
        response = self._api(
            f"/api/portal/orders/{another_order.order_id}/assign-best-rider",
            "post", {}, self.owner_token,
        )
        self.assertEqual(response.status_code, 200, response.content)
        another_order.refresh_from_db()
        self.assertEqual(another_order.assigned_rider.vehicle_type, "motorbike")

    def test_customer_can_track_only_their_multivendor_order_by_id_or_number(self):
        order = MultiVendorOrder.objects.create(
            customer=self.customer,
            business=self.business,
            order_id="MV-TRACK-1",
            status="PREPARING",
            order_amount="12.00",
            delivery_charges="2.00",
            order_date=timezone.now(),
        )
        SingleVendorOrder.objects.create(
            pk=order.pk,
            customer=self.customer,
            order_id="SV-TRACK-1",
            order_amount="50.00",
            delivery_charges="0.00",
            order_date=timezone.now(),
        )
        query = """
          query($id: String!) {
            orderDetails(id: $id) {
              _id orderId orderStatus orderAmount
              restaurant { name shopType }
            }
          }
        """
        for order_id in (str(order.pk), order.order_id):
            response = self._api(
                "/graphql", "post",
                {"query": query, "variables": {"id": order_id}},
                self.customer_token,
            )
            result = response.json()
            self.assertNotIn("errors", result, result)
            self.assertEqual(result["data"]["orderDetails"]["orderId"], order.order_id)
            self.assertEqual(result["data"]["orderDetails"]["restaurant"]["name"], "Portal Kitchen")
            self.assertEqual(result["data"]["orderDetails"]["restaurant"]["shopType"], "restaurant")

        other_customer = DemoAccount.objects.create(
            identifier="other-customer@example.test",
            role=DemoAccount.Role.CUSTOMER,
            mode=DemoAccount.Mode.MULTI,
            password_hash=make_password("customer-password"),
            name="Other Customer",
        )
        other_token = signing.dumps(str(other_customer.pk), salt="enatega.local.access")
        for token in (None, other_token):
            response = self._api(
                "/graphql", "post",
                {"query": query, "variables": {"id": order.order_id}},
                token,
            )
            result = response.json()
            self.assertIsNone(result["data"]["orderDetails"])
            if token is None:
                self.assertEqual(result["errors"][0]["extensions"]["code"], "UNAUTHENTICATED")

    def test_offer_schedule_is_validated_and_controls_when_discount_applies(self):
        path = "/api/portal/offers"
        payload = {"variationId": self.variation.pk, "section": "WEEKLY", "discountValue": 10}
        now = timezone.now()
        start = (now + timedelta(days=1)).isoformat()
        end = (now + timedelta(days=2)).isoformat()

        reversed_dates = self._api(
            path, "post", {**payload, "startsAt": end, "endsAt": start}, self.owner_token,
        )
        self.assertEqual(reversed_dates.status_code, 400, reversed_dates.content)
        past_end = self._api(
            path, "post", {**payload, "endsAt": (now - timedelta(hours=1)).isoformat()},
            self.owner_token,
        )
        self.assertEqual(past_end.status_code, 400, past_end.content)

        created = self._api(
            path, "post", {**payload, "startsAt": start, "endsAt": end}, self.owner_token,
        )
        self.assertEqual(created.status_code, 201, created.content)
        offer = created.json()["offer"]
        self.assertEqual(offer["status"], "scheduled")
        deal = ProductDeal.objects.get(pk=offer["id"])
        self.assertFalse(deal.is_live())
        self.assertFalse(ProductDeal.objects.filter(ProductDeal.live_filter()).exists())

        deal.starts_at = now - timedelta(hours=1)
        deal.save(update_fields=["starts_at"])
        self.assertTrue(deal.is_live())
        self.assertEqual(deal.status(), "live")
        self.assertTrue(ProductDeal.objects.filter(ProductDeal.live_filter()).exists())

        deal.ends_at = now - timedelta(minutes=1)
        deal.save(update_fields=["ends_at"])
        self.assertEqual(deal.status(), "expired")
        self.assertFalse(ProductDeal.objects.filter(ProductDeal.live_filter()).exists())

        cleared = self._api(
            f"/api/portal/offers/{deal.pk}", "put", {"startsAt": None, "endsAt": ""},
            self.owner_token,
        )
        self.assertEqual(cleared.status_code, 200, cleared.content)
        self.assertEqual(cleared.json()["offer"]["status"], "live")
        self.assertIsNone(cleared.json()["offer"]["endsAt"])

    def test_rider_shares_location_goes_available_and_is_found_by_dispatch(self):
        account = DemoAccount.objects.create(
            identifier="findable-rider@example.test", role=DemoAccount.Role.RIDER,
            mode=DemoAccount.Mode.MULTI, password_hash=make_password("test"), name="Findable",
        )
        RiderProfile.objects.create(
            account=account, business=self.business,
            vehicle_type=RiderProfile.VehicleType.MOTORBIKE,
        )
        token = signing.dumps(str(account.pk), salt="enatega.local.access")
        toggle = {"query": "mutation($id: String!) { toggleAvailablity(id: $id) { _id available } }",
                  "variables": {"id": str(account.pk)}}
        located = lambda lat, lon: {  # noqa: E731
            "query": "mutation($lat: String!, $lon: String!) { updateRiderLocation(latitude: $lat, longitude: $lon) { _id location { coordinates } } }",
            "variables": {"lat": lat, "lon": lon},
        }

        order = MultiVendorOrder.objects.create(
            customer=self.customer, business=self.business, order_id="MV-FIND",
            status="CONFIRMED",
            order_amount="5.00", delivery_charges="0.00", order_date=timezone.now(),
        )
        path = f"/api/portal/orders/{order.order_id}/assign-best-rider"
        self.assertEqual(self._api(path, "post", {}, self.owner_token).status_code, 409)

        denied = self._api("/graphql", "post", toggle, token).json()
        self.assertEqual(denied["errors"][0]["extensions"]["code"], "LOCATION_REQUIRED")
        for bad in (located("999", "-84"), located("abc", "-84"), located("0", "0")):
            self.assertIn("errors", self._api("/graphql", "post", bad, token).json())

        saved = self._api("/graphql", "post", located("9.001", "-84.001"), token).json()
        self.assertNotIn("errors", saved, saved)
        self.assertEqual(saved["data"]["updateRiderLocation"]["location"]["coordinates"], [-84.001, 9.001])
        enabled = self._api("/graphql", "post", toggle, token).json()
        self.assertTrue(enabled["data"]["toggleAvailablity"]["available"])

        other = self._api("/graphql", "post", {**toggle, "variables": {"id": "999999"}}, token).json()
        self.assertEqual(other["errors"][0]["extensions"]["code"], "FORBIDDEN")
        anonymous = self._api("/graphql", "post", located("9", "-84"))
        self.assertEqual(anonymous.json()["errors"][0]["extensions"]["code"], "UNAUTHENTICATED")

        assigned = self._api(path, "post", {}, self.owner_token)
        self.assertEqual(assigned.status_code, 200, assigned.content)
        self.assertEqual(assigned.json()["assignedRider"]["id"], str(account.pk))

    def test_confirming_order_sends_offer_and_rider_can_accept_it(self):
        account = DemoAccount.objects.create(
            identifier="offer-rider@example.test",
            role=DemoAccount.Role.RIDER,
            mode=DemoAccount.Mode.MULTI,
            password_hash=make_password("rider-password"),
            name="Offer Rider",
        )
        profile = RiderProfile.objects.create(
            account=account,
            business=self.business,
            vehicle_type="bicycle",
            is_available=True,
            latitude="9.001",
            longitude="-84.001",
        )
        login = self._api(
            "/graphql",
            "post",
            {
                "query": """
                  mutation RiderLogin(
                    $username: String!, $password: String!,
                    $notificationToken: String!, $timeZone: String!
                  ) {
                    riderLogin(
                      username: $username, password: $password,
                      notificationToken: $notificationToken, timeZone: $timeZone
                    ) {
                      token userId
                    }
                  }
                """,
                "variables": {
                    "username": "offer-rider@example.test",
                    "password": "rider-password",
                    "notificationToken": "ExponentPushToken[test-rider]",
                    "timeZone": "America/Costa_Rica",
                },
            },
        ).json()
        self.assertNotIn("errors", login, login)
        account.refresh_from_db()
        self.assertEqual(
            account.notification_token, "ExponentPushToken[test-rider]"
        )
        order = MultiVendorOrder.objects.create(
            customer=self.customer,
            business=self.business,
            order_id="MV-OFFER-ACCEPT",
            order_amount="5.00",
            delivery_charges="0.00",
            order_date=timezone.now(),
        )

        with patch(
            "catalog.services.rider_notifications._post_expo_messages",
            return_value={"data": [{"status": "ok"}]},
        ) as send_rider_push:
            with self.captureOnCommitCallbacks(execute=True):
                confirmed = self._api(
                    f"/api/portal/orders/{order.order_id}",
                    "patch",
                    {"status": "CONFIRMED"},
                    self.owner_token,
                )
        self.assertEqual(confirmed.status_code, 200, confirmed.content)
        self.assertEqual(send_rider_push.call_count, 1)
        self.assertEqual(
            send_rider_push.call_args.args[0][0]["data"]["event"],
            "rider_order_offer",
        )
        order.refresh_from_db()
        self.assertEqual(order.assigned_rider_id, profile.pk)
        offer = RiderOrderOffer.objects.get(multi_vendor_order=order)
        self.assertEqual(offer.status, RiderOrderOffer.Status.PENDING)
        self.assertTrue(profile.is_available)
        self.assertEqual(confirmed.json()["order"]["assignmentStatus"], "OFFERED")

        rider_token = signing.dumps(str(account.pk), salt="enatega.local.access")
        listed = self._api(
            "/graphql",
            "post",
            {
                "query": """
                  { riderOrders {
                    orderId orderStatus orderState assignmentStatus offerExpiresAt
                  } }
                """,
            },
            rider_token,
        ).json()
        self.assertNotIn("errors", listed, listed)
        self.assertEqual(
            listed["data"]["riderOrders"][0]["assignmentStatus"], "OFFERED"
        )
        order.status = "READY_FOR_PICKUP"
        order.save(update_fields=["status"])
        early_pickup = self._api(
            "/graphql",
            "post",
            {
                "query": """
                  mutation UpdateRiderOrder($id: String!, $status: String!) {
                    updateOrderStatusRider(id: $id, status: $status) {
                      _id orderStatus orderState
                    }
                  }
                """,
                "variables": {"id": str(order.pk), "status": "PICKED"},
            },
            rider_token,
        ).json()
        self.assertEqual(
            early_pickup["errors"][0]["extensions"]["code"], "ORDER_NOT_ACCEPTED"
        )
        order.status = "CONFIRMED"
        order.save(update_fields=["status"])

        accepted = self._api(
            "/graphql",
            "post",
            {
                "query": """
                  mutation Respond($orderId: String!, $accept: Boolean!) {
                    respondRiderOrderOffer(orderId: $orderId, accept: $accept) {
                      success offerStatus assignmentStatus orderId orderStatus
                    }
                  }
                """,
                "variables": {"orderId": order.order_id, "accept": True},
            },
            rider_token,
        ).json()
        self.assertNotIn("errors", accepted, accepted)
        self.assertEqual(
            accepted["data"]["respondRiderOrderOffer"]["offerStatus"], "ACCEPTED"
        )
        offer.refresh_from_db()
        profile.refresh_from_db()
        self.assertEqual(offer.status, RiderOrderOffer.Status.ACCEPTED)
        self.assertFalse(profile.is_available)
        with patch("catalog.portal_views.queue_rider_event") as notify_rider:
            preparing = self._api(
                f"/api/portal/orders/{order.order_id}",
                "patch",
                {"status": "PREPARING"},
                self.owner_token,
            )
            self.assertEqual(preparing.status_code, 200, preparing.content)
            ready = self._api(
                f"/api/portal/orders/{order.order_id}",
                "patch",
                {"status": "READY_FOR_PICKUP"},
                self.owner_token,
            )
            self.assertEqual(ready.status_code, 200, ready.content)
        self.assertEqual(notify_rider.call_count, 1)
        self.assertEqual(
            notify_rider.call_args.args[1], "order_ready_for_pickup"
        )
        picked = self._api(
            "/graphql",
            "post",
            {
                "query": """
                  mutation UpdateRiderOrder($id: String!, $status: String!) {
                    updateOrderStatusRider(id: $id, status: $status) {
                      _id orderStatus orderState assignmentStatus
                    }
                  }
                """,
                "variables": {"id": str(order.pk), "status": "PICKED"},
            },
            rider_token,
        ).json()
        self.assertNotIn("errors", picked, picked)
        self.assertEqual(
            picked["data"]["updateOrderStatusRider"]["orderStatus"],
            "OUT_FOR_DELIVERY",
        )
        delivered = self._api(
            "/graphql",
            "post",
            {
                "query": """
                  mutation UpdateRiderOrder($id: String!, $status: String!) {
                    updateOrderStatusRider(id: $id, status: $status) {
                      _id orderStatus orderState assignmentStatus
                    }
                  }
                """,
                "variables": {"id": str(order.pk), "status": "DELIVERED"},
            },
            rider_token,
        ).json()
        self.assertNotIn("errors", delivered, delivered)
        self.assertEqual(
            delivered["data"]["updateOrderStatusRider"]["assignmentStatus"],
            "CLOSED",
        )
        profile.refresh_from_db()
        self.assertTrue(profile.is_available)

    def test_rejection_and_timeout_offer_the_next_vehicle_in_cascade(self):
        riders = {}
        for vehicle in ("bicycle", "motorbike", "car"):
            account = DemoAccount.objects.create(
                identifier=f"cascade-{vehicle}@example.test",
                role=DemoAccount.Role.RIDER,
                mode=DemoAccount.Mode.MULTI,
                password_hash=make_password("rider-password"),
                name=f"Cascade {vehicle}",
            )
            profile = RiderProfile.objects.create(
                account=account,
                business=self.business,
                vehicle_type=vehicle,
                is_available=True,
                latitude="9.001",
                longitude="-84.001",
            )
            riders[vehicle] = (account, profile)

        order = MultiVendorOrder.objects.create(
            customer=self.customer,
            business=self.business,
            order_id="MV-OFFER-CASCADE",
            status="CONFIRMED",
            order_amount="5.00",
            delivery_charges="0.00",
            order_date=timezone.now(),
        )
        sent = self._api(
            f"/api/portal/orders/{order.order_id}/assign-best-rider",
            "post",
            {},
            self.owner_token,
        )
        self.assertEqual(sent.status_code, 200, sent.content)
        self.assertEqual(sent.json()["assignedRider"]["id"], str(riders["bicycle"][0].pk))

        reject = self._api(
            "/graphql",
            "post",
            {
                "query": """
                  mutation Respond($orderId: String!, $accept: Boolean!) {
                    respondRiderOrderOffer(orderId: $orderId, accept: $accept) {
                      success offerStatus assignmentStatus
                    }
                  }
                """,
                "variables": {"orderId": order.order_id, "accept": False},
            },
            signing.dumps(
                str(riders["bicycle"][0].pk), salt="enatega.local.access"
            ),
        ).json()
        self.assertNotIn("errors", reject, reject)
        order.refresh_from_db()
        self.assertEqual(order.assigned_rider_id, riders["motorbike"][1].pk)

        expired_offer = RiderOrderOffer.objects.get(
            multi_vendor_order=order, rider=riders["motorbike"][1]
        )
        expired_offer.expires_at = timezone.now() - timedelta(seconds=1)
        expired_offer.save(update_fields=["expires_at"])
        refreshed = self._api("/api/portal/orders", token=self.owner_token)
        self.assertEqual(refreshed.status_code, 200, refreshed.content)
        order.refresh_from_db()
        self.assertEqual(order.assigned_rider_id, riders["car"][1].pk)
        statuses = dict(
            RiderOrderOffer.objects.filter(multi_vendor_order=order).values_list(
                "rider__vehicle_type", "status"
            )
        )
        self.assertEqual(statuses["bicycle"], RiderOrderOffer.Status.DECLINED)
        self.assertEqual(statuses["motorbike"], RiderOrderOffer.Status.EXPIRED)
        self.assertEqual(statuses["car"], RiderOrderOffer.Status.PENDING)

    def test_delivery_quote_uses_bicycle_availability_then_falls_back_to_motorbike(self):
        from catalog.services.delivery_quotes import load_delivery_quote

        configuration = StoreConfiguration.objects.get(pk=1)
        configuration.bicycle_rider_rate = Decimal("800.00")
        configuration.motorbike_rider_rate = Decimal("1200.00")
        configuration.save(
            update_fields=["bicycle_rider_rate", "motorbike_rider_rate"]
        )
        account = DemoAccount.objects.create(
            identifier="quote-bike@example.test",
            role=DemoAccount.Role.RIDER,
            mode=DemoAccount.Mode.MULTI,
            password_hash=make_password("rider-password"),
            name="Quote Bike",
        )
        profile = RiderProfile.objects.create(
            account=account,
            business=self.business,
            vehicle_type="bicycle",
            is_available=True,
            latitude="9.001",
            longitude="-84.001",
        )
        request = {
            "query": """
              query Quote($restaurantId: String!) {
                deliveryQuote(restaurantId: $restaurantId) {
                  quoteId pricingVehicle riderRate deliveryCharges expiresAt
                }
              }
            """,
            "variables": {"restaurantId": str(self.restaurant.pk)},
        }
        bicycle_quote = self._api(
            "/graphql", "post", request, self.customer_token
        ).json()
        self.assertNotIn("errors", bicycle_quote, bicycle_quote)
        bicycle_quote = bicycle_quote["data"]["deliveryQuote"]
        self.assertEqual(bicycle_quote["pricingVehicle"], "bicycle")
        self.assertEqual(Decimal(str(bicycle_quote["deliveryCharges"])), Decimal("800"))

        profile.is_available = False
        profile.save(update_fields=["is_available"])
        motorbike_quote = self._api(
            "/graphql", "post", request, self.customer_token
        ).json()
        self.assertNotIn("errors", motorbike_quote, motorbike_quote)
        motorbike_quote = motorbike_quote["data"]["deliveryQuote"]
        self.assertEqual(motorbike_quote["pricingVehicle"], "motorbike")
        self.assertEqual(
            Decimal(str(motorbike_quote["deliveryCharges"])), Decimal("1200")
        )
        frozen_quote = load_delivery_quote(
            bicycle_quote["quoteId"], self.customer, self.business
        )
        self.assertEqual(frozen_quote["pricing_vehicle"], "bicycle")
        self.assertEqual(frozen_quote["delivery_charges"], Decimal("800.00"))

    def test_registration_login_and_business_product_isolation(self):
        registered = self._api(
            "/api/portal/auth/register",
            "post",
            {
                "name": "First Owner",
                "businessName": "First Shop",
                "identifier": "first@example.test",
                "password": "secure-pass-123",
                "mode": "MULTI",
            },
        )
        self.assertEqual(registered.status_code, 201)
        token = registered.json()["token"]
        self.assertEqual(registered.json()["user"]["businessName"], "First Shop")

        product = self._api(
            "/api/portal/products",
            "post",
            {
                "title": "Fresh Juice",
                "categoryName": "Drinks",
                "price": "3.25",
            },
            token,
        )
        self.assertEqual(product.status_code, 201, product.content)
        self.assertEqual(product.json()["product"]["title"], "Fresh Juice")
        variation_id = product.json()["product"]["variations"][0]["id"]

        offer = self._api(
            "/api/portal/offers",
            "post",
            {
                "title": "Launch discount",
                "variationId": variation_id,
                "section": "NEW_OFFERS",
                "discountType": "PERCENTAGE",
                "discountValue": 10,
                "isActive": True,
            },
            token,
        )
        self.assertEqual(offer.status_code, 201, offer.content)
        offer_id = offer.json()["offer"]["id"]
        offers = self._api("/api/portal/offers", token=token)
        self.assertEqual(offers.json()["offers"][0]["title"], "Launch discount")
        updated_offer = self._api(
            f"/api/portal/offers/{offer_id}",
            "put",
            {"discountValue": 15, "isActive": False},
            token,
        )
        self.assertEqual(updated_offer.status_code, 200)
        self.assertFalse(updated_offer.json()["offer"]["isActive"])
        deleted_offer = self._api(
            f"/api/portal/offers/{offer_id}",
            "delete",
            token=token,
        )
        self.assertEqual(deleted_offer.status_code, 200)

        rider = self._api(
            "/api/portal/riders",
            "post",
            {
                "name": "New Rider",
                "identifier": "rider@example.test",
                "password": "rider-pass-123",
                "phone": "+506 5555",
                "vehicleType": "motorbike",
                "isAvailable": True,
                "latitude": 9,
                "longitude": -84,
            },
            token,
        )
        self.assertEqual(rider.status_code, 201, rider.content)
        rider_id = rider.json()["rider"]["id"]
        updated_rider = self._api(
            f"/api/portal/riders/{rider_id}",
            "put",
            {"isAvailable": False, "latitude": 9.1, "longitude": -84.1},
            token,
        )
        self.assertEqual(updated_rider.status_code, 200, updated_rider.content)
        self.assertFalse(updated_rider.json()["rider"]["isAvailable"])

        other = self._api(
            "/api/portal/auth/register",
            "post",
            {
                "name": "Second Owner",
                "businessName": "Second Shop",
                "identifier": "second@example.test",
                "password": "secure-pass-456",
                "mode": "MULTI",
            },
        )
        self.assertEqual(other.status_code, 201)
        other_products = self._api(
            "/api/portal/products",
            token=other.json()["token"],
        )
        self.assertEqual(other_products.status_code, 200)
        self.assertEqual(other_products.json()["products"], [])

        login = self._api(
            "/api/portal/auth/login",
            "post",
            {
                "identifier": "first@example.test",
                "password": "secure-pass-123",
            },
        )
        self.assertEqual(login.status_code, 200)
        denied = self._api("/api/portal/products")
        self.assertEqual(denied.status_code, 401)

    def test_delivery_settings_update_storefront_and_reject_invalid_values(self):
        response = self._api(
            "/api/portal/settings",
            "put",
            {
                "businessName": "Updated Kitchen",
                "minimumOrder": "15.00",
                "deliveryTime": 45,
                "freeDelivery": True,
            },
            self.owner_token,
        )
        self.assertEqual(response.status_code, 200, response.content)
        self.restaurant.refresh_from_db()
        self.assertEqual(self.restaurant.name, "Updated Kitchen")
        self.assertEqual(self.restaurant.minimum_order, 15)
        self.assertEqual(self.restaurant.delivery_time, 45)
        self.assertTrue(self.restaurant.free_delivery)

        invalid = self._api(
            "/api/portal/settings",
            "put",
            {"businessName": "Should Roll Back", "deliveryTime": 500},
            self.owner_token,
        )
        self.assertEqual(invalid.status_code, 400)
        self.business.refresh_from_db()
        self.assertEqual(self.business.name, "Updated Kitchen")

    def test_opening_hours_can_be_updated_and_invalid_hours_are_rejected(self):
        hours = [
            {"day": "FRI", "times": [
                {"startTime": ["9", "00"], "endTime": ["14", "00"]},
                {"startTime": ["18", "00"], "endTime": ["02", "00"]},
            ]},
            {"day": "SAT", "times": []},
        ]
        response = self._api(
            "/api/portal/settings", "put",
            {"openingTimes": hours, "isAvailable": True}, self.owner_token,
        )
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json()["settings"]["openingTimes"][0]["times"][0]["startTime"], ["09", "00"])
        self.restaurant.refresh_from_db()
        stored = self.restaurant.opening_times
        self.assertEqual(self._api("/api/portal/settings", token=self.owner_token).json()["settings"]["openingTimes"], stored)

        for invalid_hours in (
            [{"day": "FRI", "times": [{"startTime": ["25", "00"], "endTime": ["10", "00"]}]}],
            [{"day": "FRI", "times": []}, {"day": "FRI", "times": []}],
            [{"day": "FRI", "times": [{"startTime": ["10", "00"], "endTime": ["10", "00"]}]}],
        ):
            invalid = self._api(
                "/api/portal/settings", "put",
                {"openingTimes": invalid_hours, "isAvailable": False}, self.owner_token,
            )
            self.assertEqual(invalid.status_code, 400, invalid.content)
            self.restaurant.refresh_from_db()
            self.assertEqual(self.restaurant.opening_times, stored)
            self.assertTrue(self.restaurant.is_available)

    def test_manual_status_is_owned_temporary_and_independent_of_settings_form(self):
        unauthorized = self._api("/api/portal/restaurant-status", "post", {"action": "open"})
        self.assertEqual(unauthorized.status_code, 401)
        self.restaurant.opening_times = []
        self.restaurant.save(update_fields=["opening_times"])
        opened = self._api("/api/portal/restaurant-status", "post", {"action": "open"}, self.owner_token)
        self.assertEqual(opened.status_code, 200, opened.content)
        self.assertTrue(opened.json()["settings"]["isOpen"])
        self.assertIsNone(opened.json()["settings"]["openingOverrideUntil"])
        closed = self._api("/api/portal/restaurant-status", "post", {"action": "close"}, self.owner_token)
        self.assertFalse(closed.json()["settings"]["isOpen"])
        scheduled = self._api("/api/portal/restaurant-status", "post", {"action": "schedule"}, self.owner_token)
        self.assertIsNone(scheduled.json()["settings"]["openingOverride"])
        self.assertFalse(scheduled.json()["settings"]["isOpen"])
        self.restaurant.is_active = False
        self.restaurant.save(update_fields=["is_active"])
        denied = self._api("/api/portal/restaurant-status", "post", {"action": "open"}, self.owner_token)
        self.assertEqual(denied.status_code, 400)

    @patch("catalog.services.opening_hours.timezone.now")
    def test_manual_override_expires_at_the_next_schedule_transition(self, now):
        now.return_value = datetime(2026, 12, 18, 14, 0, tzinfo=datetime_timezone.utc)
        self.restaurant.opening_times = [
            {"day": "FRI", "times": [{"startTime": ["09", "00"], "endTime": ["17", "00"]}]},
        ]
        self.restaurant.save(update_fields=["opening_times"])
        response = self._api(
            "/api/portal/restaurant-status", "post", {"action": "open"}, self.owner_token,
        )
        self.assertEqual(response.status_code, 200, response.content)
        self.restaurant.refresh_from_db()
        self.assertEqual(self.restaurant.opening_override_until, datetime(2026, 12, 18, 15, 0, tzinfo=datetime_timezone.utc))
        self.assertTrue(restaurant_is_open(self.restaurant, now.return_value))
        self.assertTrue(restaurant_is_open(self.restaurant, self.restaurant.opening_override_until))
        response = self.client.post(
            "/graphql",
            data=json.dumps({"query": "query($id: ID) { restaurant(id: $id) { openingOverride openingOverrideUntil } }", "variables": {"id": str(self.restaurant.pk)}}),
            content_type="application/json",
        )
        self.assertNotIn("errors", response.json(), response.content)
        self.assertTrue(response.json()["data"]["restaurant"]["openingOverride"])

    def test_multivendor_checkout_uses_published_fee_and_rounded_unit_price(self):
        self.business.delivery_settings = {"deliveryRate": "625.20"}
        self.business.save(update_fields=["delivery_settings"])
        self.variation.price = Decimal("10.01")
        self.variation.save(update_fields=["price"])
        ProductDeal.objects.create(
            variation=self.variation,
            section=ProductDeal.Section.WEEKLY,
            discount_type=ProductDeal.DiscountType.PERCENTAGE,
            discount_value=50,
        )
        response = self.client.post(
            "/graphql",
            data=json.dumps({
                "query": """query($id: ID) {
                    restaurant(id: $id) {
                        deliveryRate freeDelivery tax
                        categories { foods { variations { discountedUnitPrice } } }
                    }
                }""",
                "variables": {"id": str(self.restaurant.pk)},
            }),
            content_type="application/json",
        )
        self.assertNotIn("errors", response.json(), response.content)
        restaurant = response.json()["data"]["restaurant"]
        self.assertEqual(restaurant["deliveryRate"], 625.2)
        self.assertFalse(restaurant["freeDelivery"])
        self.assertEqual(restaurant["categories"][0]["foods"][0]["variations"][0]["discountedUnitPrice"], 5.01)

        mutation = """mutation($restaurant: String!, $items: [OrderInput!]!, $date: String!, $address: AddressInput!) {
            placeOrder(restaurant: $restaurant, orderInput: $items, paymentMethod: "COD",
                tipping: 0, taxationAmount: 0, deliveryCharges: 0, address: $address,
                orderDate: $date, isPickedUp: false) { orderAmount }
        }"""
        variables = {
            "restaurant": str(self.restaurant.pk),
            "items": [{"food": str(self.product.pk), "variation": str(self.variation.pk), "quantity": 2, "addons": []}],
            "date": timezone.now().isoformat(),
            "address": {"label": "Home", "deliveryAddress": "Main Street", "longitude": "-84", "latitude": "9"},
        }
        response = self.client.post(
            "/graphql", data=json.dumps({"query": mutation, "variables": variables}),
            content_type="application/json", HTTP_AUTHORIZATION=f"Bearer {self.customer_token}",
        )
        self.assertNotIn("errors", response.json(), response.content)
        self.assertEqual(response.json()["data"]["placeOrder"]["orderAmount"], 635.72)

        self.restaurant.free_delivery = True
        self.restaurant.save(update_fields=["free_delivery"])
        free_delivery = self.client.post(
            "/graphql", data=json.dumps({"query": mutation, "variables": variables}),
            content_type="application/json", HTTP_AUTHORIZATION=f"Bearer {self.customer_token}",
        )
        self.assertNotIn("errors", free_delivery.json(), free_delivery.content)
        self.assertEqual(free_delivery.json()["data"]["placeOrder"]["orderAmount"], 10.52)

        variables["address"]["longitude"] = "0"
        variables["address"]["latitude"] = "0"
        invalid = self.client.post(
            "/graphql", data=json.dumps({"query": mutation, "variables": variables}),
            content_type="application/json", HTTP_AUTHORIZATION=f"Bearer {self.customer_token}",
        )
        self.assertEqual(invalid.json()["errors"][0]["extensions"]["code"], "BAD_USER_INPUT")

    def test_multivendor_checkout_is_listed_and_best_rider_is_assigned(self):
        near_rider = DemoAccount.objects.create(
            identifier="near-rider@example.test",
            role=DemoAccount.Role.RIDER,
            mode=DemoAccount.Mode.MULTI,
            password_hash=make_password("rider-password"),
            name="Near Rider",
        )
        far_rider = DemoAccount.objects.create(
            identifier="far-rider@example.test",
            role=DemoAccount.Role.RIDER,
            mode=DemoAccount.Mode.MULTI,
            password_hash=make_password("rider-password"),
            name="Far Rider",
        )
        RiderProfile.objects.create(
            account=near_rider,
            business=self.business,
            zone=self.zone,
            vehicle_type=RiderProfile.VehicleType.MOTORBIKE,
            is_available=True,
            latitude="9.001000",
            longitude="-84.001000",
        )
        RiderProfile.objects.create(
            account=far_rider,
            business=self.business,
            zone=self.zone,
            vehicle_type=RiderProfile.VehicleType.CAR,
            is_available=True,
            latitude="9.040000",
            longitude="-84.040000",
        )
        response = self.client.post(
            "/graphql",
            data=json.dumps(
                {
                    "query": """
                      mutation PlaceOrder(
                        $restaurant: String!, $orderInput: [OrderInput!]!,
                        $address: AddressInput!, $orderDate: String!
                      ) {
                        placeOrder(
                          restaurant: $restaurant, orderInput: $orderInput,
                          paymentMethod: "COD", tipping: 1, taxationAmount: 0.5,
                          address: $address, orderDate: $orderDate,
                          isPickedUp: false, deliveryCharges: 2
                        ) {
                          orderId orderStatus orderAmount
                          restaurant { name }
                          items { title quantity variation { price } }
                        }
                      }
                    """,
                    "variables": {
                        "restaurant": str(self.restaurant.pk),
                        "orderInput": [
                            {
                                "food": str(self.product.pk),
                                "variation": str(self.variation.pk),
                                "quantity": 2,
                                "addons": [],
                            }
                        ],
                        "address": {
                            "label": "Home",
                            "deliveryAddress": "Main Street",
                            "details": "",
                            "longitude": "-84.0",
                            "latitude": "9.0",
                        },
                        "orderDate": timezone.now().isoformat(),
                    },
                }
            ),
            content_type="application/json",
            HTTP_AUTHORIZATION=f"Bearer {self.customer_token}",
        )
        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertNotIn("errors", payload, payload)
        original_request = response.wsgi_request.body
        self.restaurant.opening_times = []
        self.restaurant.save(update_fields=["opening_times"])
        closed_response = self.client.post(
            "/graphql",
            data=original_request,
            content_type="application/json",
            HTTP_AUTHORIZATION=f"Bearer {self.customer_token}",
        )
        self.assertEqual(
            closed_response.json()["errors"][0]["extensions"]["code"],
            "RESTAURANT_UNAVAILABLE",
        )
        placed = payload["data"]["placeOrder"]
        self.assertEqual(placed["orderStatus"], "PENDING")
        self.assertEqual(placed["orderAmount"], 13.5)
        self.assertEqual(placed["items"][0]["variation"]["price"], 5)

        orders = self._api(
            "/api/portal/orders",
            token=self.owner_token,
        )
        self.assertEqual(orders.status_code, 200)
        self.assertEqual(orders.json()["orders"][0]["id"], placed["orderId"])

        transition = self._api(
            f"/api/portal/orders/{placed['orderId']}",
            "patch",
            {"status": "CONFIRMED"},
            self.owner_token,
        )
        self.assertEqual(transition.status_code, 200, transition.content)
        self.assertEqual(
            transition.json()["order"]["assignmentStatus"], "OFFERED"
        )
        assigned = self._api(
            f"/api/portal/orders/{placed['orderId']}/assign-best-rider",
            "post",
            {},
            self.owner_token,
        )
        self.assertEqual(assigned.status_code, 200, assigned.content)
        self.assertEqual(
            assigned.json()["assignedRider"]["id"], str(near_rider.pk)
        )
        near_rider_profile = RiderProfile.objects.get(account=near_rider)
        self.assertTrue(near_rider_profile.is_available)
        accepted = self._api(
            "/graphql",
            "post",
            {
                "query": """
                  mutation AcceptOrder($id: String!) {
                    assignOrder(id: $id) {
                      _id orderStatus orderState assignmentStatus
                      rider { _id }
                    }
                  }
                """,
                "variables": {
                    "id": str(MultiVendorOrder.objects.get(order_id=placed["orderId"]).pk)
                },
            },
            signing.dumps(str(near_rider.pk), salt="enatega.local.access"),
        ).json()
        self.assertNotIn("errors", accepted, accepted)
        near_rider_profile.refresh_from_db()
        self.assertFalse(near_rider_profile.is_available)
        tracking = self.client.post(
            "/graphql",
            data=json.dumps(
                {
                    "query": """
                      query TrackMultiOrder($orderId: String!, $id: ID!) {
                        getUsersActiveOrders(limit: 10, page: 1) {
                          orderId restaurant { name } items { title quantity }
                        }
                        orderDetailsPage(orderId: $orderId) {
                          success rawOrder {
                            orderId restaurant { name }
                            items { title variation { price discounted } }
                          }
                        }
                        orderTracking(id: $id) {
                          orderId status riderLocation { latitude longitude }
                        }
                      }
                    """,
                    "variables": {
                        "orderId": placed["orderId"],
                        "id": placed["orderId"],
                    },
                }
            ),
            content_type="application/json",
            HTTP_AUTHORIZATION=f"Bearer {self.customer_token}",
        )
        self.assertEqual(tracking.status_code, 200)
        tracking_data = tracking.json()
        self.assertNotIn("errors", tracking_data, tracking_data)
        tracked_order = tracking_data["data"]["orderDetailsPage"]["rawOrder"]
        self.assertEqual(tracked_order["restaurant"]["name"], "Portal Kitchen")
        self.assertEqual(tracked_order["items"][0]["variation"]["price"], 5)
        self.assertEqual(
            tracking_data["data"]["orderTracking"]["riderLocation"]["latitude"],
            9.001,
        )

        transition = self._api(
            f"/api/portal/orders/{placed['orderId']}",
            "patch",
            {"status": "PREPARING"},
            self.owner_token,
        )
        self.assertEqual(transition.status_code, 200)
        invalid_transition = self._api(
            f"/api/portal/orders/{placed['orderId']}",
            "patch",
            {"status": "DELIVERED"},
            self.owner_token,
        )
        self.assertEqual(invalid_transition.status_code, 409)

        device = self._api(
            "/api/portal/notifications/devices",
            "post",
            {
                "expoPushToken": "ExponentPushToken[test-device]",
                "platform": "android",
            },
            self.owner_token,
        )
        self.assertEqual(device.status_code, 201, device.content)
        with patch(
            "catalog.services.business_notifications._post_expo_messages",
            return_value={"data": [{"status": "ok"}]},
        ) as send_push:
            with self.captureOnCommitCallbacks(execute=True):
                payment_update = self._api(
                    f"/api/portal/orders/{placed['orderId']}",
                    "patch",
                    {"paymentStatus": "PAID"},
                    self.owner_token,
                )
            self.assertEqual(payment_update.status_code, 200)
            self.assertEqual(payment_update.json()["order"]["paymentStatus"], "PAID")
            self.assertEqual(send_push.call_count, 1)
            self.assertEqual(
                send_push.call_args.args[0][0]["data"]["event"], "payment"
            )

        removed = self._api(
            "/api/portal/notifications/devices",
            "delete",
            {"expoPushToken": "ExponentPushToken[test-device]"},
            self.owner_token,
        )
        self.assertEqual(removed.status_code, 200)
        self.assertTrue(removed.json()["deleted"])
