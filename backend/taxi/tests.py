import json
from datetime import timedelta
from decimal import Decimal

from django.contrib.auth.hashers import make_password
from django.core import signing
from django.test import TestCase
from django.test import override_settings
from django.utils import timezone

from accounts.models import DemoAccount
from catalog.models import RiderProfile

from .models import TaxiConfiguration, TaxiDriver, TaxiFare, TaxiOffer, TaxiPlace, TaxiTrip, TaxiVehicleType

CENTRO = (8.6300, -83.1650)
UREÑA = (8.6700, -83.1650)  # ~4.4 km north, outside the 2 km place radius of Centro
LA_MONA = (8.6300, -83.2600)  # ~10.4 km west
RIO_CLARO = (8.7000, -83.1000)
FAR_AWAY = (9.2000, -83.1650)  # ~63 km


def token_for(account):
    return signing.dumps(str(account.pk), salt="enatega.local.access")


class TaxiTestCase(TestCase):
    def gql(self, query, variables=None, account=None):
        headers = {"HTTP_AUTHORIZATION": f"Bearer {token_for(account)}"} if account else {}
        response = self.client.post(
            "/graphql",
            data=json.dumps({"query": query, "variables": variables or {}}),
            content_type="application/json",
            **headers,
        )
        return response.json()

    def account(self, identifier, role, name="Persona Prueba"):
        return DemoAccount.objects.create(
            identifier=identifier, role=role, mode=DemoAccount.Mode.MULTI,
            password_hash=make_password("password-123"), name=name, phone="8888-0000",
        )

    def taxi(self, identifier, location, seats=4, available=True, name=None):
        account = self.account(identifier, DemoAccount.Role.RIDER, name=name or identifier)
        profile = RiderProfile.objects.create(
            account=account, business=None, vehicle_type=RiderProfile.VehicleType.CAR,
            is_available=available, latitude=location[0], longitude=location[1],
        )
        TaxiDriver.objects.create(
            rider=profile, vehicle_plate="TAX-123", vehicle_description="Sedán blanco",
            seats_total=seats, seats_free=seats,
        )
        return account

    def setUp(self):
        self.customer = self.account("cliente@example.test", DemoAccount.Role.CUSTOMER, "Ana Pérez")
        self.admin = self.account("admin@example.test", DemoAccount.Role.ADMIN, "Admin")
        self.centro = TaxiPlace.objects.create(name="Centro de Golfito", latitude=CENTRO[0], longitude=CENTRO[1])
        self.urena = TaxiPlace.objects.create(name="Ureña", latitude=UREÑA[0], longitude=UREÑA[1], radius_km=1.5)
        self.mona = TaxiPlace.objects.create(name="La Mona", latitude=LA_MONA[0], longitude=LA_MONA[1], radius_km=1.5)
        TaxiFare.objects.create(origin=self.centro, destination=self.mona, price=2000)
        TaxiFare.objects.create(origin=self.mona, destination=self.centro, price=2000)
        TaxiFare.objects.create(origin=self.centro, destination=self.urena, price=1500)
        TaxiConfiguration.load()

    QUOTE = """query($a: Float!, $b: Float!, $c: Float!, $d: Float!, $p: Int) {
      taxiQuote(pickupLatitude: $a, pickupLongitude: $b, dropoffLatitude: $c, dropoffLongitude: $d, passengers: $p) {
        farePerPassenger totalFare source isEstimated originPlace destinationPlace distanceKm commission
      }
    }"""
    REQUEST = """mutation($dropLat: Float!, $dropLng: Float!, $p: Int, $pay: String) {
      requestTaxi(pickupLatitude: 8.6305, pickupLongitude: -83.1655, dropoffLatitude: $dropLat,
                  dropoffLongitude: $dropLng, passengers: $p, paymentMethod: $pay) {
        id status totalFare offerExpiresAt driver { name }
      }
    }"""
    TRIP = """query($id: ID!) { taxiTrip(id: $id) {
      id status passengers offerExpiresAt driver { name phone vehiclePlate latitude longitude }
    } }"""
    STATE = """{ taxiDriverState { isTaxiDriver available seatsFree seatsTotal
      offer { tripId secondsLeft distanceKm trip { passengers totalFare customerName customerPhone dropoffAddress } }
      activeTrips { id status customerName customerPhone }
    } }"""

    def quote(self, origin, destination, passengers=1):
        return self.gql(self.QUOTE, {"a": origin[0], "b": origin[1], "c": destination[0], "d": destination[1], "p": passengers})

    def request(self, drop=LA_MONA, passengers=1, customer=None, pay="CASH"):
        return self.gql(
            self.REQUEST, {"dropLat": drop[0], "dropLng": drop[1], "p": passengers, "pay": pay},
            customer or self.customer,
        )

    def respond(self, driver_account, trip_id, accept):
        return self.gql(
            "mutation($t: ID!, $a: Boolean!) { taxiRespondOffer(tripId: $t, accept: $a) { seatsFree activeTrips { id status } } }",
            {"t": trip_id, "a": accept}, driver_account,
        )


@override_settings(RIDER_BANK_ENCRYPTION_KEY="MDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDA=")
class RiderBankDetailsTests(TaxiTestCase):
    MUTATION = """mutation($input: RiderBankDetailsInput!) {
      saveRiderBankDetails(input: $input) { bankName accountNumber accountCode }
    }"""
    QUERY = "{ riderBankDetails { bankName accountName accountNumber accountCode } }"

    def test_details_are_encrypted_and_visible_only_to_owner(self):
        rider = self.taxi("bank@example.test", CENTRO)
        other = self.taxi("other-bank@example.test", CENTRO)
        details = {"bankName": "Banco", "accountName": "Titular",
                   "accountNumber": "00123456789012345678", "accountCode": "CR000001"}
        response = self.gql(self.MUTATION, {"input": details}, rider)
        self.assertEqual(response["data"]["saveRiderBankDetails"]["accountNumber"], details["accountNumber"])
        rider.rider_profile.refresh_from_db()
        self.assertNotIn(details["accountNumber"].encode(), bytes(rider.rider_profile.encrypted_bank_details))
        self.assertEqual(self.gql(self.QUERY, account=rider)["data"]["riderBankDetails"], details)
        self.assertIsNone(self.gql(self.QUERY, account=other)["data"]["riderBankDetails"])
        self.assertIn("errors", self.gql(self.QUERY, account=self.customer))
        self.assertIn("errors", self.gql(self.MUTATION, {"input": details}, self.admin))

    def test_missing_key_and_invalid_input_are_rejected(self):
        rider = self.taxi("bank-invalid@example.test", CENTRO)
        details = {"bankName": "Banco", "accountName": "Titular",
                   "accountNumber": "001", "accountCode": "CR001"}
        with override_settings(RIDER_BANK_ENCRYPTION_KEY=""):
            result = self.gql(self.MUTATION, {"input": details}, rider)
            self.assertEqual(result["errors"][0]["extensions"]["code"], "BANK_ENCRYPTION_NOT_CONFIGURED")
        details["accountName"] = " "
        self.assertIn("errors", self.gql(self.MUTATION, {"input": details}, rider))
        rider.rider_profile.refresh_from_db()
        self.assertIsNone(rider.rider_profile.encrypted_bank_details)


class TaxiPreferencesTests(TaxiTestCase):
    REQUEST_PREFERENCES = """mutation($type: ID, $wheelchair: Boolean, $mode: String) {
      requestTaxi(pickupLatitude: 8.6305, pickupLongitude: -83.1655,
        dropoffLatitude: 8.6300, dropoffLongitude: -83.2600,
        vehicleTypeId: $type, wheelchairAccessible: $wheelchair, rideMode: $mode) {
        id status vehicleTypeId wheelchairAccessible rideMode totalFare
      }
    }"""

    def test_selects_only_matching_accessible_driver_and_preserves_choice(self):
        normal = TaxiVehicleType.objects.get(name="Carro normal")
        large = TaxiVehicleType.objects.get(name="Carro amplio")
        self.taxi("near@example.test", CENTRO)
        accessible = self.taxi("accessible@example.test", (8.632, -83.165))
        TaxiDriver.objects.filter(rider__account=accessible).update(
            vehicle_type=large, wheelchair_accessible=True,
        )
        result = self.gql(self.REQUEST_PREFERENCES, {
            "type": str(large.pk), "wheelchair": True, "mode": "SHARED",
        }, self.customer)
        trip = result["data"]["requestTaxi"]
        self.assertEqual((trip["vehicleTypeId"], trip["wheelchairAccessible"]), (str(large.pk), True))
        self.assertEqual(TaxiOffer.objects.get(trip_id=trip["id"]).driver.rider.account, accessible)
        self.assertNotEqual(normal.pk, large.pk)

    def test_private_trip_reserves_all_available_seats_and_restores_them(self):
        driver_account = self.taxi("private@example.test", CENTRO)
        driver = TaxiDriver.objects.get(rider__account=driver_account)
        driver.offers_private = True
        driver.seats_free = 3
        driver.save()
        result = self.gql(self.REQUEST_PREFERENCES, {"mode": "PRIVATE"}, self.customer)
        trip = result["data"]["requestTaxi"]
        self.assertEqual((trip["rideMode"], trip["totalFare"]), ("PRIVATE", 2000))
        self.respond(driver_account, trip["id"], True)
        driver.refresh_from_db()
        self.assertEqual(driver.seats_free, 0)
        second = self.account("other@example.test", DemoAccount.Role.CUSTOMER)
        other_trip = self.gql(self.REQUEST_PREFERENCES, {"mode": "SHARED"}, second)
        self.assertEqual(other_trip["data"]["requestTaxi"]["status"], "NO_DRIVERS")
        seats = self.gql(
            "mutation { taxiSetSeats(seatsFree: 4) { seatsFree } }", account=driver_account,
        )
        self.assertEqual(seats["errors"][0]["extensions"]["code"], "PRIVATE_TRIP_ACTIVE")
        self.gql("mutation($id: ID!) { cancelTaxiTrip(id: $id) { status } }", {"id": trip["id"]}, self.customer)
        driver.refresh_from_db()
        self.assertEqual(driver.seats_free, 3)

    def test_inactive_vehicle_type_rejected_and_non_admin_cannot_edit(self):
        vehicle_type = TaxiVehicleType.objects.get(name="Carro normal")
        vehicle_type.is_active = False
        vehicle_type.save()
        result = self.gql(self.REQUEST_PREFERENCES, {"type": str(vehicle_type.pk)}, self.customer)
        self.assertEqual(result["errors"][0]["extensions"]["code"], "BAD_USER_INPUT")
        result = self.gql(
            'mutation { saveTaxiVehicleType(name: "Otro", isActive: true) { vehicleTypes { name } } }',
            account=self.customer,
        )
        self.assertEqual(result["errors"][0]["extensions"]["code"], "FORBIDDEN")

    def test_alternatives_preserve_accessibility_and_belong_to_requester(self):
        normal = TaxiVehicleType.objects.get(name="Carro normal")
        large = TaxiVehicleType.objects.get(name="Carro amplio")
        inaccessible = self.taxi("inaccessible@example.test", CENTRO)
        accessible = self.taxi("accessible-alt@example.test", (8.632, -83.165))
        TaxiDriver.objects.filter(rider__account=inaccessible).update(vehicle_type=normal)
        TaxiDriver.objects.filter(rider__account=accessible).update(
            vehicle_type=large, wheelchair_accessible=True,
        )
        trip = self.gql(self.REQUEST_PREFERENCES, {
            "type": str(normal.pk), "wheelchair": True, "mode": "SHARED",
        }, self.customer)["data"]["requestTaxi"]
        self.assertEqual(trip["status"], "NO_DRIVERS")
        query = """query($id: ID!) {
          taxiAlternatives(id: $id) { vehicleTypeId rideMode }
        }"""
        result = self.gql(query, {"id": trip["id"]}, self.customer)
        alternatives = result["data"]["taxiAlternatives"]
        self.assertIn({"vehicleTypeId": str(large.pk), "rideMode": "SHARED"}, alternatives)
        self.assertNotIn({"vehicleTypeId": str(normal.pk), "rideMode": "SHARED"}, alternatives)
        other = self.account("other-alt@example.test", DemoAccount.Role.CUSTOMER)
        self.assertEqual(
            self.gql(query, {"id": trip["id"]}, other)["errors"][0]["extensions"]["code"],
            "NOT_FOUND",
        )

    def test_driver_configures_preferences_only_for_own_profile(self):
        account = self.taxi("self@example.test", CENTRO)
        large = TaxiVehicleType.objects.get(name="Carro amplio")
        mutation = """mutation($type: ID!) {
          taxiUpdatePreferences(vehicleTypeId: $type, wheelchairAccessible: true,
            offersShared: false, offersPrivate: true) {
            vehicleTypeId wheelchairAccessible offersShared offersPrivate
          }
        }"""
        result = self.gql(mutation, {"type": str(large.pk)}, account)
        self.assertEqual(result["data"]["taxiUpdatePreferences"], {
            "vehicleTypeId": str(large.pk), "wheelchairAccessible": True,
            "offersShared": False, "offersPrivate": True,
        })
        self.assertTrue(TaxiDriver.objects.get(rider__account=account).offers_private)
        nearby = self.gql("{ taxiNearby(latitude: 8.63, longitude: -83.165) { id } }")
        self.assertEqual(len(nearby["data"]["taxiNearby"]), 1)

    def test_admin_can_create_and_disable_vehicle_types(self):
        create = self.gql(
            'mutation { saveTaxiVehicleType(name: "Van", isActive: true) { vehicleTypes { id name isActive } } }',
            account=self.admin,
        )
        van = next(item for item in create["data"]["saveTaxiVehicleType"]["vehicleTypes"] if item["name"] == "Van")
        result = self.gql(
            "mutation($id: ID!) { saveTaxiVehicleType(id: $id, name: \"Van\", isActive: false) { vehicleTypes { id isActive } } }",
            {"id": van["id"]}, self.admin,
        )
        self.assertFalse(next(item for item in result["data"]["saveTaxiVehicleType"]["vehicleTypes"] if item["id"] == van["id"])["isActive"])
        public = self.gql("{ taxiVehicleTypes { name } }")
        self.assertNotIn({"name": "Van"}, public["data"]["taxiVehicleTypes"])


class TaxiFareTests(TaxiTestCase):
    def test_route_fare_overrides_distance_and_is_charged_per_passenger(self):
        result = self.quote(CENTRO, LA_MONA, passengers=2)["data"]["taxiQuote"]
        self.assertEqual(result["source"], "ROUTE")
        self.assertEqual(result["farePerPassenger"], 2000)
        self.assertEqual(result["totalFare"], 4000)
        self.assertEqual(result["originPlace"], "Centro de Golfito")
        self.assertEqual(result["destinationPlace"], "La Mona")
        self.assertEqual(result["commission"], 0)
        self.assertFalse(result["isEstimated"])

    def test_fares_are_directional_so_unlisted_return_trips_fall_back_to_distance(self):
        to_urena = self.quote(CENTRO, UREÑA)["data"]["taxiQuote"]
        back = self.quote(UREÑA, CENTRO)["data"]["taxiQuote"]
        self.assertEqual((to_urena["source"], to_urena["farePerPassenger"]), ("ROUTE", 1500))
        self.assertEqual((back["source"], back["farePerPassenger"]), ("BASE", 1000))

    def test_short_trips_use_base_fare_and_far_trips_are_estimated(self):
        short = self.quote(CENTRO, (8.6400, -83.1650))["data"]["taxiQuote"]
        self.assertEqual((short["source"], short["farePerPassenger"]), ("BASE", 1000))
        far = self.quote(CENTRO, RIO_CLARO)["data"]["taxiQuote"]
        self.assertEqual((far["source"], far["farePerPassenger"], far["isEstimated"]), ("FAR", 1500, True))

    def test_invalid_trips_are_rejected(self):
        for origin, destination, passengers, code in (
            (CENTRO, CENTRO, 1, "BAD_USER_INPUT"),
            (CENTRO, FAR_AWAY, 1, "OUT_OF_SERVICE"),
            (CENTRO, LA_MONA, 9, "BAD_USER_INPUT"),
            ((95, 0), LA_MONA, 1, "BAD_USER_INPUT"),
        ):
            error = self.quote(origin, destination, passengers)["errors"][0]
            self.assertEqual(error["extensions"]["code"], code)

    def test_inactive_routes_are_ignored(self):
        TaxiFare.objects.filter(origin=self.centro, destination=self.mona).update(is_active=False)
        self.assertEqual(self.quote(CENTRO, LA_MONA)["data"]["taxiQuote"]["source"], "FAR")


class TaxiDispatchTests(TaxiTestCase):
    def test_nearby_uses_full_configured_search_radius_by_default(self):
        configuration = TaxiConfiguration.load()
        configuration.search_radius_km = 70
        configuration.save()
        self.taxi("far@example.test", FAR_AWAY)
        query = """query($radius: Float) {
            taxiNearby(latitude: 8.6300, longitude: -83.1650, radiusKm: $radius) { id }
        }"""
        self.assertEqual(len(self.gql(query)["data"]["taxiNearby"]), 1)
        self.assertEqual(self.gql(query, {"radius": 50})["data"]["taxiNearby"], [])

    def test_nearby_matches_ride_preferences_and_passenger_count(self):
        shared = self.taxi("shared@example.test", (8.6310, -83.1660), seats=4)
        private = self.taxi("private@example.test", (8.6310, -83.1660), seats=2)
        vehicle = TaxiVehicleType.objects.create(name="Accesible")
        TaxiDriver.objects.filter(rider__account=shared).update(vehicle_type=vehicle, wheelchair_accessible=True)
        TaxiDriver.objects.filter(rider__account=private).update(offers_shared=False, offers_private=True)
        query = """query($mode: String, $passengers: Int, $type: ID, $wheelchair: Boolean) {
            taxiNearby(latitude: 8.6305, longitude: -83.1655, rideMode: $mode,
                       passengers: $passengers, vehicleTypeId: $type, wheelchairAccessible: $wheelchair) { id }
        }"""
        def nearby(**variables):
            return self.gql(query, variables)["data"]["taxiNearby"]

        self.assertEqual(len(nearby()), 2)
        self.assertEqual(nearby(mode="SHARED"), [{"id": str(shared.rider_profile.taxi_driver.pk)}])
        self.assertEqual(nearby(mode="PRIVATE"), [{"id": str(private.rider_profile.taxi_driver.pk)}])
        self.assertEqual(nearby(mode="PRIVATE", passengers=3), [])
        self.assertEqual(nearby(type=str(vehicle.pk), wheelchair=True), [
            {"id": str(shared.rider_profile.taxi_driver.pk)}
        ])
        self.assertEqual(nearby(mode="PRIVATE", wheelchair=True), [])
        self.assertIn("errors", self.gql(query, {"mode": "INVALID"}))
        self.assertIn("errors", self.gql(query, {"passengers": 0}))

    def test_nearby_lists_only_available_taxis_with_free_seats_and_fresh_location(self):
        self.taxi("cerca@example.test", (8.6310, -83.1660))
        self.taxi("lleno@example.test", (8.6310, -83.1660), seats=1)
        TaxiDriver.objects.filter(rider__account__identifier="lleno@example.test").update(seats_free=0)
        self.taxi("offline@example.test", (8.6310, -83.1660), available=False)
        stale = self.taxi("viejo@example.test", (8.6310, -83.1660))
        RiderProfile.objects.filter(account=stale).update(updated_at=timezone.now() - timedelta(hours=1))
        self.taxi("lejos@example.test", (9.5, -83.1650))
        result = self.gql("{ taxiNearby(latitude: 8.6305, longitude: -83.1655) { seatsFree vehicleDescription distanceKm } }")
        self.assertEqual(len(result["data"]["taxiNearby"]), 1)
        self.assertEqual(result["data"]["taxiNearby"][0]["vehicleDescription"], "Sedán blanco")

    def test_request_is_offered_to_the_nearest_taxi_with_no_extra_commission(self):
        near = self.taxi("cerca@example.test", (8.6310, -83.1660))
        self.taxi("lejos@example.test", (8.6500, -83.1700))
        trip = self.request(passengers=2)["data"]["requestTaxi"]
        self.assertEqual(trip["status"], "SEARCHING")
        self.assertEqual(trip["totalFare"], 4000)
        self.assertIsNotNone(trip["offerExpiresAt"])
        offer = self.gql(self.STATE, account=near)["data"]["taxiDriverState"]["offer"]
        self.assertEqual(offer["tripId"], trip["id"])
        self.assertEqual(offer["trip"]["customerName"], "Ana")
        self.assertIsNone(offer["trip"]["customerPhone"])
        other = self.gql(self.STATE, account=DemoAccount.objects.get(identifier="lejos@example.test"))
        self.assertIsNone(other["data"]["taxiDriverState"]["offer"])

    def test_rejecting_or_ignoring_moves_to_the_next_nearest_taxi(self):
        first = self.taxi("uno@example.test", (8.6310, -83.1660))
        second = self.taxi("dos@example.test", (8.6400, -83.1650))
        third = self.taxi("tres@example.test", (8.6600, -83.1650))
        trip_id = self.request()["data"]["requestTaxi"]["id"]
        self.assertNotIn("errors", self.respond(first, trip_id, False))
        self.assertEqual(self.gql(self.STATE, account=second)["data"]["taxiDriverState"]["offer"]["tripId"], trip_id)
        TaxiOffer.objects.filter(driver__rider__account=second).update(expires_at=timezone.now() - timedelta(seconds=1))
        self.gql(self.TRIP, {"id": trip_id}, self.customer)
        self.assertIsNone(self.gql(self.STATE, account=second)["data"]["taxiDriverState"]["offer"])
        self.assertEqual(self.gql(self.STATE, account=third)["data"]["taxiDriverState"]["offer"]["tripId"], trip_id)
        late = self.respond(second, trip_id, True)
        self.assertEqual(late["errors"][0]["extensions"]["code"], "OFFER_NOT_FOUND")

    def test_trip_ends_without_drivers_when_everyone_declines(self):
        only = self.taxi("solo@example.test", (8.6310, -83.1660))
        trip_id = self.request()["data"]["requestTaxi"]["id"]
        self.respond(only, trip_id, False)
        trip = self.gql(self.TRIP, {"id": trip_id}, self.customer)["data"]["taxiTrip"]
        self.assertEqual(trip["status"], "NO_DRIVERS")
        self.assertNotIn("errors", self.request())

    def test_no_taxi_at_all_returns_no_drivers_immediately(self):
        self.assertEqual(self.request()["data"]["requestTaxi"]["status"], "NO_DRIVERS")

    def test_taxis_without_enough_free_seats_are_skipped(self):
        small = self.taxi("pocos@example.test", (8.6310, -83.1660), seats=2)
        roomy = self.taxi("amplio@example.test", (8.6500, -83.1650), seats=4)
        trip_id = self.request(passengers=3)["data"]["requestTaxi"]["id"]
        self.assertIsNone(self.gql(self.STATE, account=small)["data"]["taxiDriverState"]["offer"])
        self.assertEqual(self.gql(self.STATE, account=roomy)["data"]["taxiDriverState"]["offer"]["tripId"], trip_id)

    def test_accepting_takes_seats_and_a_full_taxi_stops_being_offered_trips(self):
        driver = self.taxi("colectivo@example.test", (8.6310, -83.1660), seats=4)
        trip_id = self.request(passengers=3)["data"]["requestTaxi"]["id"]
        accepted = self.respond(driver, trip_id, True)["data"]["taxiRespondOffer"]
        self.assertEqual(accepted["seatsFree"], 1)
        self.assertEqual(accepted["activeTrips"][0]["status"], "ACCEPTED")

        trip = self.gql(self.TRIP, {"id": trip_id}, self.customer)["data"]["taxiTrip"]
        self.assertEqual(trip["status"], "ACCEPTED")
        self.assertEqual(trip["driver"]["vehiclePlate"], "TAX-123")
        self.assertIsNotNone(trip["driver"]["latitude"])

        second_customer = self.account("otra@example.test", DemoAccount.Role.CUSTOMER)
        two = self.request(passengers=2, customer=second_customer)["data"]["requestTaxi"]
        self.assertEqual(two["status"], "NO_DRIVERS")
        one = self.request(passengers=1, customer=second_customer)["data"]["requestTaxi"]
        self.assertEqual(one["status"], "SEARCHING")

    def test_only_one_active_trip_per_customer_and_online_payment_is_not_available(self):
        self.taxi("uno@example.test", (8.6310, -83.1660))
        self.assertEqual(self.request(pay="ONLINE")["errors"][0]["extensions"]["code"], "PAYMENT_UNAVAILABLE")
        self.assertEqual(self.request()["data"]["requestTaxi"]["status"], "SEARCHING")
        self.assertEqual(self.request()["errors"][0]["extensions"]["code"], "TRIP_IN_PROGRESS")

    def test_customer_must_be_signed_in_and_cannot_read_other_trips(self):
        self.taxi("uno@example.test", (8.6310, -83.1660))
        self.assertEqual(self.gql(self.REQUEST, {"dropLat": 8.63, "dropLng": -83.26, "p": 1, "pay": "CASH"})["errors"][0]["extensions"]["code"], "UNAUTHENTICATED")
        trip_id = self.request()["data"]["requestTaxi"]["id"]
        stranger = self.account("intruso@example.test", DemoAccount.Role.CUSTOMER)
        self.assertEqual(self.gql(self.TRIP, {"id": trip_id}, stranger)["errors"][0]["extensions"]["code"], "NOT_FOUND")


class TaxiLifecycleTests(TaxiTestCase):
    def accepted_trip(self, passengers=2, seats=4):
        driver = self.taxi("colectivo@example.test", (8.6310, -83.1660), seats=seats)
        trip_id = self.request(passengers=passengers)["data"]["requestTaxi"]["id"]
        self.respond(driver, trip_id, True)
        return driver, trip_id

    def action(self, name, driver, trip_id):
        extra = ""
        if name == "taxiMarkPickedUp":
            extra = ', pin: "%s"' % TaxiTrip.objects.get(pk=trip_id).pickup_pin
        elif name == "taxiReleaseTrip":
            extra = ', reason: "No puedo continuar"'
        return self.gql(
            "mutation($t: ID!) { %s(tripId: $t%s) { seatsFree activeTrips { id status customerName customerPhone } } }" % (name, extra),
            {"t": trip_id}, driver,
        )

    def test_driver_sees_customer_phone_only_after_accepting_and_completes_to_free_seats(self):
        driver, trip_id = self.accepted_trip()
        active = self.gql(self.STATE, account=driver)["data"]["taxiDriverState"]
        self.assertEqual(active["activeTrips"][0]["customerPhone"], "8888-0000")
        self.assertEqual(self.action("taxiCompleteTrip", driver, trip_id)["errors"][0]["extensions"]["code"], "INVALID_STATUS")
        picked = self.action("taxiMarkPickedUp", driver, trip_id)["data"]["taxiMarkPickedUp"]
        self.assertEqual(picked["activeTrips"][0]["status"], "PICKED_UP")
        done = self.action("taxiCompleteTrip", driver, trip_id)["data"]["taxiCompleteTrip"]
        self.assertEqual(done["seatsFree"], 4)
        self.assertEqual(done["activeTrips"], [])
        self.assertEqual(TaxiTrip.objects.get(pk=trip_id).status, "COMPLETED")

    def test_another_driver_cannot_operate_the_trip(self):
        _, trip_id = self.accepted_trip()
        intruder = self.taxi("otro@example.test", (8.6320, -83.1660))
        self.assertEqual(self.action("taxiMarkPickedUp", intruder, trip_id)["errors"][0]["extensions"]["code"], "NOT_FOUND")

    def test_customer_cancelling_before_pickup_frees_the_seats(self):
        driver, trip_id = self.accepted_trip(passengers=3)
        self.assertEqual(TaxiDriver.objects.get().seats_free, 1)
        cancelled = self.gql("mutation($t: ID!) { cancelTaxiTrip(id: $t) { status } }", {"t": trip_id}, self.customer)
        self.assertEqual(cancelled["data"]["cancelTaxiTrip"]["status"], "CANCELLED")
        self.assertEqual(TaxiDriver.objects.get().seats_free, 4)
        self.assertEqual(self.request()["data"]["requestTaxi"]["status"], "SEARCHING")

    def test_driver_releasing_a_trip_offers_it_to_another_taxi(self):
        first, trip_id = self.accepted_trip()
        backup = self.taxi("respaldo@example.test", (8.6500, -83.1650))
        released = self.action("taxiReleaseTrip", first, trip_id)["data"]["taxiReleaseTrip"]
        self.assertEqual(released["seatsFree"], 4)
        self.assertEqual(self.gql(self.STATE, account=backup)["data"]["taxiDriverState"]["offer"]["tripId"], trip_id)
        self.assertIsNone(self.gql(self.STATE, account=first)["data"]["taxiDriverState"]["offer"])

    def test_driver_can_adjust_free_seats_within_capacity(self):
        driver = self.taxi("colectivo@example.test", (8.6310, -83.1660), seats=4)
        mutation = "mutation($s: Int!) { taxiSetSeats(seatsFree: $s) { seatsFree } }"
        self.assertEqual(self.gql(mutation, {"s": 2}, driver)["data"]["taxiSetSeats"]["seatsFree"], 2)
        self.assertIn("errors", self.gql(mutation, {"s": 5}, driver))
        self.assertIn("errors", self.gql(mutation, {"s": -1}, driver))

    def test_isolated_trip_pin_seats_receipts_and_earnings(self):
        driver, trip_id = self.accepted_trip()
        trip = TaxiTrip.objects.get(pk=trip_id)
        query = "query($t: ID!) { taxiTrip(id: $t) { pickupPin } }"
        pin = self.gql(query, {"t": trip_id}, self.customer)["data"]["taxiTrip"]["pickupPin"]
        self.assertEqual(len(pin), 6)
        active = self.gql("{ taxiDriverState { activeTrips { pickupPin seatsReserved } } }", account=driver)["data"]["taxiDriverState"]["activeTrips"][0]
        self.assertIsNone(active["pickupPin"])
        self.assertEqual(active["seatsReserved"], 2)
        seats = self.gql("mutation { taxiSetSeats(seatsFree: 4) { seatsFree } }", account=driver)
        self.assertEqual(seats["errors"][0]["extensions"]["code"], "SEATS_RESERVED")
        TaxiTrip.objects.filter(pk=trip_id).update(seats_reserved=0)
        seats = self.gql("mutation { taxiSetSeats(seatsFree: 4) { seatsFree } }", account=driver)
        self.assertEqual(seats["errors"][0]["extensions"]["code"], "SEATS_RESERVED")
        mutation = "mutation($t: ID!, $p: String!) { taxiMarkPickedUp(tripId: $t, pin: $p) { seatsFree } }"
        for _ in range(5):
            result = self.gql(mutation, {"t": trip_id, "p": "wrong"}, driver)
            self.assertEqual(result["errors"][0]["extensions"]["code"], "INVALID_PIN")
        result = self.gql(mutation, {"t": trip_id, "p": pin}, driver)
        self.assertEqual(result["errors"][0]["extensions"]["code"], "PIN_LOCKED")
        TaxiTrip.objects.filter(pk=trip_id).update(pin_locked_until=timezone.now() - timedelta(seconds=1))
        for _ in range(5):
            self.assertEqual(self.gql(mutation, {"t": trip_id, "p": "wrong"}, driver)["errors"][0]["extensions"]["code"], "INVALID_PIN")
        self.assertEqual(self.gql(mutation, {"t": trip_id, "p": pin}, driver)["errors"][0]["extensions"]["code"], "PIN_LOCKED")
        TaxiTrip.objects.filter(pk=trip_id).update(pin_locked_until=timezone.now() - timedelta(seconds=1))
        self.assertNotIn("errors", self.gql(mutation, {"t": trip_id, "p": pin}, driver))
        self.assertNotIn("errors", self.action("taxiCompleteTrip", driver, trip_id))
        self.assertIn("errors", self.action("taxiCompleteTrip", driver, trip_id))
        state = self.gql("{ taxiDriverState { taxiEarnings completedTrips { id pickupAddress pickedUpAt finishedAt totalFare } } }", account=driver)["data"]["taxiDriverState"]
        self.assertEqual(state["taxiEarnings"], float(trip.total_fare))
        self.assertEqual(state["completedTrips"][0]["id"], trip_id)
        self.assertIsNotNone(state["completedTrips"][0]["pickedUpAt"])
        history = self.gql("{ myTaxiHistory { id pickedUpAt finishedAt totalFare } }", account=self.customer)["data"]["myTaxiHistory"]
        self.assertEqual(history[0]["id"], trip_id)
        other = self.account("other-history@example.test", DemoAccount.Role.CUSTOMER)
        self.assertEqual(self.gql("{ myTaxiHistory { id } }", account=other)["data"]["myTaxiHistory"], [])

    def test_driver_cancellation_requires_customer_consent_and_can_be_rejected(self):
        driver, trip_id = self.accepted_trip()
        self.action("taxiMarkPickedUp", driver, trip_id)
        invalid = self.gql('mutation($t: ID!) { taxiReleaseTrip(tripId: $t, reason: " ") { seatsFree } }', {"t": trip_id}, driver)
        self.assertEqual(invalid["errors"][0]["extensions"]["code"], "BAD_USER_INPUT")
        self.assertEqual(self.action("taxiReleaseTrip", driver, trip_id)["data"]["taxiReleaseTrip"]["seatsFree"], 2)
        trip = TaxiTrip.objects.get(pk=trip_id)
        self.assertEqual(trip.status, "PICKED_UP")
        self.assertEqual(trip.cancellation_reason, "No puedo continuar")
        response = 'mutation($t: ID!, $a: Boolean!) { customerRespondTaxiCancellation(id: $t, accept: $a) { status cancellationRequestedBy } }'
        denied = self.gql(response, {"t": trip_id, "a": False}, self.customer)
        self.assertEqual(denied["data"]["customerRespondTaxiCancellation"]["status"], "PICKED_UP")
        self.assertIsNone(denied["data"]["customerRespondTaxiCancellation"]["cancellationRequestedBy"])
        self.action("taxiReleaseTrip", driver, trip_id)
        accepted = self.gql(response, {"t": trip_id, "a": True}, self.customer)
        self.assertEqual(accepted["data"]["customerRespondTaxiCancellation"]["status"], "CANCELLED")
        self.assertEqual(TaxiDriver.objects.get().seats_free, 4)

    def test_customer_cancellation_requires_driver_consent_and_arrival_is_visible(self):
        driver, trip_id = self.accepted_trip()
        intruder = self.taxi("other-arrival@example.test", CENTRO)
        refused = self.gql(
            "mutation($t: ID!) { taxiMarkArrived(tripId: $t) { isTaxiDriver } }",
            {"t": trip_id}, intruder,
        )
        self.assertEqual(refused["errors"][0]["extensions"]["code"], "NOT_FOUND")
        arrived = self.gql(
            "mutation($t: ID!) { taxiMarkArrived(tripId: $t) { activeTrips { arrivedAt } } }",
            {"t": trip_id}, driver,
        )
        self.assertIsNotNone(arrived["data"]["taxiMarkArrived"]["activeTrips"][0]["arrivedAt"])
        visible = self.gql("query($t: ID!) { taxiTrip(id: $t) { arrivedAt } }", {"t": trip_id}, self.customer)
        self.assertIsNotNone(visible["data"]["taxiTrip"]["arrivedAt"])
        self.action("taxiMarkPickedUp", driver, trip_id)
        requested = self.gql("mutation($t: ID!) { cancelTaxiTrip(id: $t) { status cancellationRequestedBy } }", {"t": trip_id}, self.customer)
        self.assertEqual(requested["data"]["cancelTaxiTrip"], {"status": "PICKED_UP", "cancellationRequestedBy": "CUSTOMER"})
        self.assertEqual(TaxiDriver.objects.get(rider__account=driver).seats_free, 2)
        customer_response = "mutation($t: ID!) { customerRespondTaxiCancellation(id: $t, accept: true) { status } }"
        same_actor = self.gql(customer_response, {"t": trip_id}, self.customer)
        self.assertEqual(same_actor["errors"][0]["extensions"]["code"], "FORBIDDEN")
        unauthorized = self.gql(
            "mutation($t: ID!) { driverRespondTaxiCancellation(tripId: $t, accept: true) { isTaxiDriver } }",
            {"t": trip_id}, intruder,
        )
        self.assertEqual(unauthorized["errors"][0]["extensions"]["code"], "NOT_FOUND")
        response = "mutation($t: ID!, $a: Boolean!) { driverRespondTaxiCancellation(tripId: $t, accept: $a) { seatsFree activeTrips { id } } }"
        result = self.gql(response, {"t": trip_id, "a": True}, driver)
        self.assertEqual(result["data"]["driverRespondTaxiCancellation"]["seatsFree"], 4)
        self.assertEqual(TaxiTrip.objects.get(pk=trip_id).status, "CANCELLED")

    def test_delivery_riders_are_not_taxi_drivers_and_taxi_drivers_have_no_delivery_orders(self):
        delivery = self.account("reparto@example.test", DemoAccount.Role.RIDER)
        self.assertIn("errors", self.gql(self.STATE, account=delivery))
        taxi = self.taxi("taxi@example.test", CENTRO)
        state = self.gql(self.STATE, account=taxi)["data"]["taxiDriverState"]
        self.assertTrue(state["isTaxiDriver"])
        orders = self.gql("{ riderOrders { orderId } }", account=taxi)
        self.assertEqual(orders["data"]["riderOrders"], [])
        profile = self.gql('query($id: String!) { rider(id: $id) { _id available } }', {"id": str(taxi.pk)}, taxi)
        self.assertEqual(profile["data"]["rider"]["_id"], str(taxi.pk))


class TaxiAdminTests(TaxiTestCase):
    OVERVIEW = "{ taxiAdminOverview { configuration { baseFare baseRadiusKm farFare } places { id name } fares { originName destinationName price } drivers { name vehiclePlate seatsTotal } } }"

    def test_only_admins_can_manage_taxi_settings(self):
        self.assertEqual(self.gql(self.OVERVIEW, account=self.customer)["errors"][0]["extensions"]["code"], "FORBIDDEN")
        overview = self.gql(self.OVERVIEW, account=self.admin)["data"]["taxiAdminOverview"]
        self.assertEqual(overview["configuration"]["baseFare"], 1000)
        self.assertEqual(len(overview["places"]), 3)

    def test_fare_can_be_saved_in_both_directions(self):
        rio = TaxiPlace.objects.create(name="Río Claro", latitude=RIO_CLARO[0], longitude=RIO_CLARO[1])
        mutation = """mutation($o: ID!, $d: ID!) { saveTaxiFare(originId: $o, destinationId: $d, price: 1500, bothDirections: true) {
          fares { originName destinationName price } } }"""
        result = self.gql(mutation, {"o": str(self.centro.pk), "d": str(rio.pk)}, self.admin)
        pairs = {(f["originName"], f["destinationName"]): f["price"] for f in result["data"]["saveTaxiFare"]["fares"]}
        self.assertEqual(pairs[("Centro de Golfito", "Río Claro")], 1500)
        self.assertEqual(pairs[("Río Claro", "Centro de Golfito")], 1500)
        self.assertEqual(self.quote(RIO_CLARO, CENTRO)["data"]["taxiQuote"]["source"], "ROUTE")
        same = self.gql(mutation, {"o": str(rio.pk), "d": str(rio.pk)}, self.admin)
        self.assertIn("errors", same)

    def test_configuration_changes_prices_and_validates_ranges(self):
        mutation = """mutation($i: TaxiConfigurationInput!) { saveTaxiConfiguration(input: $i) { configuration { baseFare farFare } } }"""
        values = {"baseFare": 1200, "baseRadiusKm": 5, "farFare": 1800, "maxTripKm": 40, "maxPassengers": 4,
                  "searchRadiusKm": 15, "offerTimeoutSeconds": 30, "locationMaxAgeMinutes": 10}
        self.assertEqual(self.gql(mutation, {"i": values}, self.admin)["data"]["saveTaxiConfiguration"]["configuration"]["baseFare"], 1200)
        self.assertEqual(self.quote(CENTRO, (8.6400, -83.1650))["data"]["taxiQuote"]["farePerPassenger"], 1200)
        self.assertIn("errors", self.gql(mutation, {"i": {**values, "offerTimeoutSeconds": 3}}, self.admin))
        for field in ("baseRadiusKm", "maxTripKm", "searchRadiusKm"):
            result = self.gql(mutation, {"i": {**values, field: 1000}}, self.admin)
            self.assertEqual(result["errors"][0]["extensions"]["code"], "BAD_USER_INPUT")
        self.assertIn("errors", self.gql(mutation, {"i": values}, self.customer))

    def test_admin_creates_a_taxi_driver_who_can_log_in_and_work(self):
        mutation = """mutation($i: TaxiDriverInput!) { saveTaxiDriver(input: $i) { drivers { name vehiclePlate seatsTotal } } }"""
        payload = {"name": "Don Carlos", "identifier": "Carlos@Example.test", "password": "taxi-pass-1",
                   "phone": "8000-1111", "vehiclePlate": "abc-123", "vehicleDescription": "Toyota gris", "seatsTotal": 4}
        result = self.gql(mutation, {"i": payload}, self.admin)
        self.assertEqual(result["data"]["saveTaxiDriver"]["drivers"][0]["vehiclePlate"], "ABC-123")
        self.assertIn("errors", self.gql(mutation, {"i": payload}, self.admin))

        login = self.gql('mutation { riderLogin(username: "carlos@example.test", password: "taxi-pass-1", timeZone: "UTC") { token userId } }')
        self.assertNotIn("errors", login)
        account = DemoAccount.objects.get(identifier="carlos@example.test")
        self.assertEqual(account.role, DemoAccount.Role.RIDER)
        profile = account.rider_profile
        self.assertIsNone(profile.business)
        self.gql("mutation { updateRiderLocation(latitude: \"8.6310\", longitude: \"-83.1660\") { _id } }", account=account)
        self.gql('mutation($id: String!) { toggleAvailablity(id: $id) { available } }', {"id": str(account.pk)}, account)
        nearby = self.gql("{ taxiNearby(latitude: 8.6305, longitude: -83.1655) { seatsFree vehicleDescription } }")
        self.assertEqual(nearby["data"]["taxiNearby"][0]["seatsFree"], 4)

    def test_places_are_public_for_destination_suggestions_but_inactive_ones_are_hidden(self):
        self.mona.is_active = False
        self.mona.save()
        names = [p["name"] for p in self.gql("{ taxiPlaces { name radiusKm } }")["data"]["taxiPlaces"]]
        self.assertEqual(sorted(names), ["Centro de Golfito", "Ureña"])
