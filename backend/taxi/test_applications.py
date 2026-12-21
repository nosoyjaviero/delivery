import base64
from datetime import timedelta
from io import BytesIO, StringIO

from django.core.management import call_command
from django.test import override_settings
from django.utils import timezone
from PIL import Image

from accounts.models import DemoAccount
from catalog.models import BusinessProfile, RiderProfile
from .models import DriverApplication, TaxiDriver, TaxiVehicleType
from .tests import TaxiTestCase


@override_settings(DRIVER_REGISTRATION_TEST_MODE=True)
class DriverApplicationTests(TaxiTestCase):
    MUTATION = """mutation($input: DriverApplicationInput!) {
      submitDriverApplication(input: $input) { id status }
    }"""
    REVIEW = """mutation($id: UUID!, $approve: Boolean!) {
      reviewDriverApplication(id: $id, approve: $approve) { id status }
    }"""

    def setUp(self):
        super().setUp()
        image = BytesIO()
        Image.new("RGB", (4, 4), "red").save(image, format="PNG")
        encoded = base64.b64encode(image.getvalue()).decode("ascii")
        self.input = {
            "service": "DELIVERY", "name": "Persona Ficticia", "email": "new@example.test",
            "phone": "80000000", "password": "test-password", "vehicleType": "motorbike",
            "vehiclePlate": "FAKE", "vehicleDescription": "Prueba",
            "identityDocument": encoded, "licenseDocument": encoded, "vehicleDocument": encoded,
            "syntheticDataConfirmed": True,
        }

    def submit(self, account=None):
        return self.gql(self.MUTATION, {"input": self.input}, account)

    def test_registration_is_test_only_and_rejects_bad_documents(self):
        with override_settings(DRIVER_REGISTRATION_TEST_MODE=False):
            self.assertEqual(self.submit()["errors"][0]["extensions"]["code"], "REGISTRATION_DISABLED")
        self.input["identityDocument"] = base64.b64encode(b"not an image").decode("ascii")
        self.assertIn("errors", self.submit())
        self.assertFalse(DemoAccount.objects.filter(identifier="new@example.test").exists())

    def test_delivery_requires_admin_approval_and_documents_are_private(self):
        application_id = self.submit()["data"]["submitDriverApplication"]["id"]
        account = DemoAccount.objects.get(identifier="new@example.test")
        self.assertFalse(account.is_active)
        self.assertFalse(RiderProfile.objects.filter(account=account).exists())
        query = """query($id: UUID!) {
          driverApplication(id: $id) { documents { kind mimeType data } }
        }"""
        self.assertIn("errors", self.gql(query, {"id": application_id}, self.customer))
        documents = self.gql(query, {"id": application_id}, self.admin)["data"]["driverApplication"]["documents"]
        self.assertEqual({document["kind"] for document in documents}, {"IDENTITY", "LICENSE", "VEHICLE"})
        self.assertIn("errors", self.gql(self.REVIEW, {"id": application_id, "approve": True}, self.customer))
        self.assertEqual(self.gql(self.REVIEW, {"id": application_id, "approve": True}, self.admin)["data"]["reviewDriverApplication"]["status"], "APPROVED")
        account.refresh_from_db()
        self.assertTrue(account.is_active)
        self.assertTrue(account.rider_profile.platform_delivery_approved)
        self.assertFalse(TaxiDriver.objects.filter(rider=account.rider_profile).exists())
        self.assertIn("errors", self.gql(self.REVIEW, {"id": application_id, "approve": True}, self.admin))

    def test_driver_registration_allows_email_used_by_a_customer_account(self):
        customer = DemoAccount.objects.create(
            identifier="shared@example.test",
            role=DemoAccount.Role.CUSTOMER,
            mode=DemoAccount.Mode.MULTI,
            password_hash="customer-password-hash",
            name="Customer",
        )
        self.input["email"] = customer.identifier

        result = self.submit()

        self.assertNotIn("errors", result)
        rider = DemoAccount.objects.get(
            identifier=customer.identifier,
            role=DemoAccount.Role.RIDER,
        )
        self.assertNotEqual(rider.pk, customer.pk)
        customer.refresh_from_db()
        self.assertEqual(customer.name, "Customer")

    def test_existing_rider_can_apply_for_taxi_without_changing_delivery_access(self):
        account = self.account("linked@example.test", DemoAccount.Role.RIDER)
        profile = RiderProfile.objects.create(
            account=account, vehicle_type="motorbike", platform_delivery_approved=True,
        )
        self.input.update({
            "service": "TAXI", "vehicleType": "car",
            "taxiVehicleTypeId": str(TaxiVehicleType.objects.get(name="Carro amplio").pk),
            "seatsTotal": 3, "wheelchairAccessible": True,
            "offersShared": True, "offersPrivate": True,
        })
        application_id = self.submit(account)["data"]["submitDriverApplication"]["id"]
        self.assertFalse(TaxiDriver.objects.filter(rider=profile).exists())
        self.gql(self.REVIEW, {"id": application_id, "approve": True}, self.admin)
        driver = TaxiDriver.objects.get(rider=profile)
        self.assertTrue(driver.offers_private)
        self.assertTrue(driver.wheelchair_accessible)
        profile.refresh_from_db()
        self.assertTrue(profile.platform_delivery_approved)
        self.assertEqual(profile.vehicle_type, "motorbike")

    def test_existing_taxi_driver_can_apply_for_delivery_with_different_vehicle(self):
        account = self.taxi("taxi@example.test", (8.63, -83.165))
        profile = account.rider_profile
        driver = TaxiDriver.objects.get(rider=profile)
        application_id = self.submit(account)["data"]["submitDriverApplication"]["id"]
        result = self.gql(self.REVIEW, {"id": application_id, "approve": True}, self.admin)
        self.assertEqual(result["data"]["reviewDriverApplication"]["status"], "APPROVED")
        profile.refresh_from_db()
        driver.refresh_from_db()
        self.assertTrue(profile.platform_delivery_approved)
        self.assertEqual(profile.vehicle_type, "motorbike")
        self.assertEqual(driver.vehicle_plate, "TAX-123")

    def test_delivery_application_does_not_change_business_rider_vehicle(self):
        owner = self.account("owner@example.test", DemoAccount.Role.STORE)
        business = BusinessProfile.objects.create(owner=owner, name="Prueba", mode=BusinessProfile.Mode.MULTI)
        account = self.account("business-rider@example.test", DemoAccount.Role.RIDER)
        profile = RiderProfile.objects.create(account=account, business=business, vehicle_type="car")
        self.assertIn("errors", self.submit(account))
        profile.refresh_from_db()
        self.assertEqual(profile.vehicle_type, "car")
        self.assertFalse(profile.platform_delivery_approved)

    def test_review_is_disabled_outside_test_mode(self):
        application_id = self.submit()["data"]["submitDriverApplication"]["id"]
        with override_settings(DRIVER_REGISTRATION_TEST_MODE=False):
            result = self.gql(self.REVIEW, {"id": application_id, "approve": True}, self.admin)
        self.assertEqual(result["errors"][0]["extensions"]["code"], "REGISTRATION_DISABLED")
        application = DriverApplication.objects.get(pk=application_id)
        self.assertEqual(application.status, DriverApplication.Status.PENDING)
        self.assertFalse(application.account.is_active)

    def test_rejection_and_expired_document_purge(self):
        application_id = self.submit()["data"]["submitDriverApplication"]["id"]
        result = self.gql(self.REVIEW, {"id": application_id, "approve": False}, self.admin)
        self.assertEqual(result["data"]["reviewDriverApplication"]["status"], "REJECTED")
        application = DriverApplication.objects.get(pk=application_id)
        self.assertFalse(application.account.is_active)
        application.delete_documents_after = timezone.now() - timedelta(seconds=1)
        application.save(update_fields=["delete_documents_after"])
        call_command("purge_driver_application_documents", stdout=StringIO())
        application.refresh_from_db()
        self.assertEqual(application.documents.count(), 0)
        self.assertIsNotNone(application.documents_deleted_at)
