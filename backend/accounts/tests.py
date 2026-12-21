from unittest.mock import ANY, patch

from django.contrib.auth.hashers import is_password_usable, make_password
from django.core.management import call_command
from django.test import override_settings
from graphene_django.utils.testing import GraphQLTestCase

from catalog.models import Restaurant, RiderProfile, StoreConfiguration
from .models import CustomerAddress, DemoAccount


class DemoAuthenticationTests(GraphQLTestCase):
    GRAPHQL_URL = "/graphql"

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        with override_settings(DEBUG=True):
            call_command("seed_demo_users")
        for account in DemoAccount.objects.filter(role=DemoAccount.Role.RIDER):
            RiderProfile.objects.get_or_create(account=account, defaults={"vehicle_type": "motorbike"})

    def test_rider_login_reports_missing_profile(self):
        account = DemoAccount.objects.get(identifier="ryanabotreef")
        account.rider_profile.delete()
        response = self.query(
            'mutation { riderLogin(username: "ryanabotreef", password: "Rider@123", timeZone: "UTC") { token } }'
        ).json()
        self.assertIsNone(response["data"]["riderLogin"])
        self.assertEqual(response["errors"][0]["extensions"]["code"], "RIDER_PROFILE_MISSING")

    def test_seeded_demo_credentials_authenticate(self):
        cases = (
            (
                "mutation { ownerLogin(email: \"admin@fastfresh.com\", password: \"Admin@12345\") { userId token tokenExpiration refreshToken refreshTokenExpiration email userType restaurants { _id orderId name image address } permissions userTypeId image name } }",
                "ownerLogin",
            ),
            (
                "mutation { ownerLogin(email: \"admin@multivendor.local\", password: \"Admin@12345\") { userId token tokenExpiration refreshToken refreshTokenExpiration email userType restaurants { _id orderId name image address } permissions userTypeId image name } }",
                "ownerLogin",
            ),
            (
                "mutation { login(email: \"customer@fresh.com\", password: \"Customer@12345\", type: \"default\") { userId token email isActive } }",
                "login",
            ),
            (
                "mutation { login(email: \"demo-customer@enatega.com\", password: \"123123\", type: \"default\") { userId token email isActive } }",
                "login",
            ),
            (
                "mutation { restaurantLogin(username: \"FalafelTmeer@yopmail.com\", password: \"Yalla0014yalla0014@\") { token restaurantId } }",
                "restaurantLogin",
            ),
            (
                "mutation { restaurantLogin(username: \"store@fastfresh.local\", password: \"Store@12345\") { token restaurantId } }",
                "restaurantLogin",
            ),
            (
                "mutation { riderLogin(username: \"ryanabotreef\", password: \"Rider@123\", timeZone: \"UTC\") { token userId } }",
                "riderLogin",
            ),
            (
                "mutation { riderLogin(username: \"enategaRider@gmail.com\", password: \"Enatega@123\", timeZone: \"UTC\") { token userId } }",
                "riderLogin",
            ),
        )

        for query, field in cases:
            with self.subTest(field=field, query=query):
                response = self.query(query)
                self.assertResponseNoErrors(response)
                result = response.json()["data"][field]
                self.assertTrue(result["token"])
                self.assertTrue(result.get("userId") or result.get("restaurantId"))

    def test_admin_login_preflight_allows_frontend_platform_header(self):
        with override_settings(CORS_ALLOW_ALL_ORIGINS=True):
            response = self.client.options(
                self.GRAPHQL_URL,
                HTTP_ORIGIN="http://localhost:3001",
                HTTP_ACCESS_CONTROL_REQUEST_METHOD="POST",
                HTTP_ACCESS_CONTROL_REQUEST_HEADERS="content-type,x-platform,nonce",
            )

        self.assertEqual(response.status_code, 200)
        self.assertIn(
            "x-platform", response["Access-Control-Allow-Headers"].lower()
        )

    def test_admin_session_requires_and_accepts_login_token(self):
        login = self.query(
            'mutation { ownerLogin(email: "admin@fastfresh.com", password: "Admin@12345") { token } }'
        ).json()["data"]["ownerLogin"]
        response = self.query(
            "{ ownerSession { userId email userType isActive } }",
            headers={"Authorization": f"Bearer {login['token']}"},
        )
        self.assertResponseNoErrors(response)
        self.assertEqual(response.json()["data"]["ownerSession"]["userType"], "ADMIN")

    def test_customer_lists_require_admin_authentication(self):
        customer = self.query(
            'mutation { login(email: "customer@fresh.com", password: "Customer@12345", type: "default") { userId token } }'
        ).json()["data"]["login"]
        admin = self.query(
            'mutation { ownerLogin(email: "admin@fastfresh.com", password: "Admin@12345") { token } }'
        ).json()["data"]["ownerLogin"]
        queries = (
            "{ users { _id email addresses { _id } } }",
            f'{{ user(id: "{customer["userId"]}") {{ _id email addresses {{ _id }} }} }}',
            "{ usersPaginated { data { _id email addresses { _id } } } }",
        )

        for query in queries:
            with self.subTest(query=query):
                for headers, expected_code in (
                    ({}, "UNAUTHENTICATED"),
                    (
                        {"Authorization": f'Bearer {customer["token"]}'},
                        "FORBIDDEN",
                    ),
                ):
                    response = self.query(query, headers=headers)
                    self.assertIn("errors", response.json())
                    self.assertEqual(
                        response.json()["errors"][0]["extensions"]["code"],
                        expected_code,
                    )

        response = self.query(
            queries[0],
            headers={"Authorization": f'Bearer {admin["token"]}'},
        )
        self.assertResponseNoErrors(response)

    def test_customer_favorites_persist_and_toggle(self):
        restaurant = Restaurant.objects.create(
            name="Favorite test",
            slug="favorite-test",
        )
        login = self.query(
            'mutation { login(email: "customer@fresh.com", password: "Customer@12345", type: "default") { token } }'
        ).json()["data"]["login"]
        headers = {"Authorization": f'Bearer {login["token"]}'}
        mutation = """
          mutation AddFavourite($id: String!) {
            addFavourite(id: $id) { _id favourite }
          }
        """

        added = self.query(
            mutation,
            variables={"id": str(restaurant.pk)},
            headers=headers,
        )
        self.assertResponseNoErrors(added)
        self.assertEqual(
            added.json()["data"]["addFavourite"]["favourite"],
            [str(restaurant.pk)],
        )

        favorites = self.query(
            """
            {
              userFavourite {
                _id name isActive image logo slug shopType
                location { coordinates }
                deliveryTime minimumOrder isAvailable reviewCount reviewAverage
                categories { _id title }
              }
            }
            """,
            headers=headers,
        )
        self.assertResponseNoErrors(favorites)
        self.assertEqual(
            favorites.json()["data"]["userFavourite"][0]["_id"],
            str(restaurant.pk),
        )

        removed = self.query(
            mutation,
            variables={"id": str(restaurant.pk)},
            headers=headers,
        )
        self.assertResponseNoErrors(removed)
        self.assertEqual(
            removed.json()["data"]["addFavourite"]["favourite"],
            [],
        )

    def test_invalid_password_is_rejected(self):
        response = self.query(
            'mutation { login(email: "customer@fresh.com", password: "wrong", type: "default") { token } }'
        )
        self.assertIn("errors", response.json())

    def test_customer_login_and_profile_match_web_contract(self):
        response = self.query(
            """
            mutation Login(
              $type: String!, $email: String, $password: String,
              $appleId: String, $idToken: String, $name: String,
              $notificationToken: String, $isActive: Boolean
            ) {
              login(
                type: $type, email: $email, password: $password,
                appleId: $appleId, idToken: $idToken, name: $name,
                notificationToken: $notificationToken, isActive: $isActive
              ) {
                userId token tokenExpiration name phone phoneIsVerified
                email emailIsVerified picture isNewUser userTypeId isActive
                addresses {
                  location { coordinates }
                  deliveryAddress
                }
              }
            }
            """,
            variables={
                "type": "default",
                "email": "demo-customer@enatega.com",
                "password": "123123",
            },
        )

        self.assertResponseNoErrors(response)
        login = response.json()["data"]["login"]
        self.assertTrue(login["token"])
        self.assertEqual(login["email"], "demo-customer@enatega.com")
        self.assertTrue(login["emailIsVerified"])
        self.assertTrue(login["phoneIsVerified"])
        self.assertEqual(login["addresses"], [])

        profile_response = self.query(
            """
            query {
              profile {
                _id name phone phoneIsVerified email emailIsVerified
                notificationToken isOrderNotification isOfferNotification
                addresses {
                  _id label deliveryAddress details
                  location { coordinates }
                  selected
                }
                favourite
              }
            }
            """,
            headers={"Authorization": f"Bearer {login['token']}"},
        )

        self.assertResponseNoErrors(profile_response)
        profile = profile_response.json()["data"]["profile"]
        self.assertEqual(profile["_id"], login["userId"])
        self.assertEqual(profile["email"], "demo-customer@enatega.com")
        self.assertEqual(profile["addresses"], [])

    def test_create_user_registers_customer_and_checks_phone(self):
        response = self.query(
            """
            mutation CreateUser(
              $phone: String, $email: String, $password: String,
              $name: String, $notificationToken: String, $appleId: String,
              $emailIsVerified: Boolean, $phoneIsVerified: Boolean,
              $isPhoneExists: Boolean, $mode: String
            ) {
              createUser(userInput: {
                phone: $phone
                email: $email
                password: $password
                name: $name
                notificationToken: $notificationToken
                appleId: $appleId
                emailIsVerified: $emailIsVerified
                phoneIsVerified: $phoneIsVerified
                isPhoneExists: $isPhoneExists
                mode: $mode
              }) {
                userId token email emailIsVerified phone phoneIsVerified isNewUser
              }
            }
            """,
            variables={
                "email": "new-customer@example.com",
                "password": "Prueba.123456",
                "name": "New Customer",
                "phone": "+15551234567",
                "mode": "MULTI",
            },
        )

        self.assertResponseNoErrors(response)
        user = response.json()["data"]["createUser"]
        self.assertTrue(user["token"])
        self.assertTrue(user["emailIsVerified"])
        self.assertTrue(user["phoneIsVerified"])
        self.assertTrue(user["isNewUser"])
        account = DemoAccount.objects.get(pk=user["userId"])
        self.assertEqual(account.mode, DemoAccount.Mode.MULTI)
        self.assertNotEqual(account.password_hash, "Prueba.123456")

        admin_login = self.query(
            'mutation { ownerLogin(email: "admin@fastfresh.com", password: "Admin@12345") { token } }'
        ).json()["data"]["ownerLogin"]
        users_response = self.query(
            """
            query {
              usersPaginated(page: 1, limit: 10, search: "new-customer") {
                data { _id email name }
                totalCount
                currentPage
                totalPages
              }
              user(id: "%s") { _id email name }
            }
            """ % user["userId"],
            headers={"Authorization": f'Bearer {admin_login["token"]}'},
        )
        self.assertResponseNoErrors(users_response)
        users_data = users_response.json()["data"]
        self.assertEqual(users_data["usersPaginated"]["totalCount"], 1)
        self.assertEqual(
            users_data["usersPaginated"]["data"][0]["_id"], user["userId"]
        )
        self.assertEqual(users_data["user"]["_id"], user["userId"])

        phone_response = self.query(
            'mutation { phoneExist(phone: "+15551234567") { _id } }'
        )
        self.assertResponseNoErrors(phone_response)
        self.assertEqual(
            phone_response.json()["data"]["phoneExist"]["_id"], user["userId"]
        )

        login_response = self.query(
            'mutation { login(type: "default", email: "new-customer@example.com", password: "Prueba.123456") { userId token } }'
        )
        self.assertResponseNoErrors(login_response)
        self.assertEqual(
            login_response.json()["data"]["login"]["userId"], user["userId"]
        )

    def test_create_user_rejects_duplicate_email_and_weak_password(self):
        duplicate = self.query(
            """
            mutation {
              createUser(userInput: {
                email: "demo-customer@enatega.com"
                password: "Different@123"
                name: "Duplicate Customer"
                mode: "MULTI"
              }) {
                userId
              }
            }
            """
        )
        self.assertEqual(
            duplicate.json()["errors"][0]["extensions"]["code"], "ACCOUNT_EXISTS"
        )

        weak_password = self.query(
            """
            mutation {
              createUser(userInput: {
                email: "weak-password@example.com"
                password: "password"
                name: "Weak Password"
                mode: "MULTI"
              }) {
                userId
              }
            }
            """
        )
        self.assertEqual(
            weak_password.json()["errors"][0]["extensions"]["code"],
            "BAD_USER_INPUT",
        )

    def test_customer_registration_allows_email_used_by_a_rider(self):
        DemoAccount.objects.create(
            identifier="shared-account@example.test",
            role=DemoAccount.Role.RIDER,
            mode=DemoAccount.Mode.MULTI,
            password_hash=make_password("Rider@123"),
            name="Rider",
        )

        response = self.query(
            """
            mutation {
              createUser(userInput: {
                email: "shared-account@example.test"
                password: "Customer@123"
                name: "Customer"
                mode: "MULTI"
              }) {
                userId email
              }
            }
            """
        )

        self.assertResponseNoErrors(response)
        customer_id = response.json()["data"]["createUser"]["userId"]
        customer = DemoAccount.objects.get(pk=customer_id)
        rider = DemoAccount.objects.get(
            identifier="shared-account@example.test",
            role=DemoAccount.Role.RIDER,
        )
        self.assertEqual(customer.role, DemoAccount.Role.CUSTOMER)
        self.assertNotEqual(customer.pk, rider.pk)

    @override_settings(GOOGLE_CLIENT_ID="test-client.apps.googleusercontent.com")
    @patch("accounts.schema.google_id_token.verify_oauth2_token")
    def test_google_login_verifies_token_and_creates_customer(self, verify_token):
        verify_token.return_value = {
            "sub": "google-user-123",
            "email": "Google.Customer@example.com",
            "email_verified": True,
            "name": "Google Customer",
            "picture": "https://example.com/avatar.png",
        }
        response = self.query(
            """
            mutation {
              login(
                type: "google"
                idToken: "signed-google-token"
              ) {
                userId token email emailIsVerified phoneIsVerified
                name picture isNewUser
              }
            }
            """,
            headers={"X-App-Mode": "SINGLE"},
        )

        self.assertResponseNoErrors(response)
        result = response.json()["data"]["login"]
        account = DemoAccount.objects.get(pk=result["userId"])
        verify_token.assert_called_once_with(
            "signed-google-token",
            ANY,
            "test-client.apps.googleusercontent.com",
        )
        self.assertEqual(account.identifier, "google.customer@example.com")
        self.assertEqual(account.mode, DemoAccount.Mode.SINGLE)
        self.assertTrue(account.email_is_verified)
        self.assertFalse(is_password_usable(account.password_hash))
        self.assertTrue(result["isNewUser"])
        self.assertTrue(result["token"])

    @override_settings(GOOGLE_CLIENT_ID="test-client.apps.googleusercontent.com")
    @patch("accounts.schema.google_id_token.verify_oauth2_token")
    def test_google_login_rejects_unverified_email(self, verify_token):
        verify_token.return_value = {
            "sub": "google-user-unverified",
            "email": "unverified@example.com",
            "email_verified": False,
        }
        response = self.query(
            """
            mutation {
              login(type: "google", idToken: "signed-google-token") {
                userId
              }
            }
            """
        )

        self.assertEqual(
            response.json()["errors"][0]["extensions"]["code"], "UNAUTHENTICATED"
        )
        self.assertFalse(
            DemoAccount.objects.filter(
                identifier="unverified@example.com"
            ).exists()
        )

    @override_settings(GOOGLE_CLIENT_ID="")
    def test_google_login_reports_missing_server_configuration(self):
        StoreConfiguration.objects.all().delete()
        response = self.query(
            """
            mutation {
              login(type: "google", idToken: "signed-google-token") {
                userId
              }
            }
            """
        )

        self.assertEqual(
            response.json()["errors"][0]["extensions"]["code"],
            "SOCIAL_LOGIN_NOT_CONFIGURED",
        )

    def test_email_exist_only_reports_seeded_customers(self):
        response = self.query(
            'mutation { emailExist(email: "demo-customer@enatega.com") { _id } }'
        )
        self.assertResponseNoErrors(response)
        self.assertTrue(response.json()["data"]["emailExist"]["_id"])

    def test_profile_requires_a_valid_customer_token(self):
        response = self.query("query { profile { _id email } }")

        self.assertIn("errors", response.json())
        self.assertEqual(
            response.json()["errors"][0]["extensions"]["code"], "UNAUTHENTICATED"
        )

    @override_settings(GOOGLE_CLIENT_ID="test-client.apps.googleusercontent.com")
    def test_public_configuration_exposes_google_client_id(self):
        response = self.query("{ configuration { webClientID } }")

        self.assertResponseNoErrors(response)
        self.assertEqual(
            response.json()["data"]["configuration"]["webClientID"],
            "test-client.apps.googleusercontent.com",
        )


class CustomerAddressTests(GraphQLTestCase):
    GRAPHQL_URL = "/graphql"

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        with override_settings(DEBUG=True):
            call_command("seed_demo_users")

    def customer_headers(self):
        response = self.query(
            """
            mutation {
              login(
                email: "demo-customer@enatega.com"
                password: "123123"
                type: "default"
              ) {
                token
              }
            }
            """
        )
        self.assertResponseNoErrors(response)
        token = response.json()["data"]["login"]["token"]
        return {"Authorization": f"Bearer {token}"}

    def address_mutation(self, field, address_input=None, address_id=None):
        if field == "deleteAddress":
            query = """
            mutation DeleteAddress($id: ID!) {
              deleteAddress(id: $id) {
                addresses { _id label selected }
              }
            }
            """
            variables = {"id": address_id}
        else:
            query = """
            mutation SaveAddress($addressInput: AddressInput!) {
              createAddress(addressInput: $addressInput) {
                savedAddress { _id deliveryAddress selected location { coordinates } }
                addresses {
                  _id label deliveryAddress details selected
                  location { coordinates }
                }
              }
            }
            """
            variables = {"addressInput": address_input}
        if field == "editAddress":
            query = query.replace("createAddress", "editAddress")
        elif field == "selectAddress":
            query = """
            mutation SelectAddress($id: String!) {
              selectAddress(id: $id) {
                addresses { _id label selected }
              }
            }
            """
            variables = {"id": address_id}
        return self.query(query, variables=variables, headers=self.customer_headers())

    def test_customer_can_create_select_edit_and_delete_addresses(self):
        first = self.address_mutation(
            "createAddress",
            {
                "label": "Home",
                "deliveryAddress": "1 Main Street",
                "details": "Apartment 2",
                "longitude": "-73.9857",
                "latitude": "40.7484",
            },
        )
        self.assertResponseNoErrors(first)
        first_address = first.json()["data"]["createAddress"]["addresses"][0]
        self.assertTrue(first_address["selected"])
        self.assertEqual(first_address["location"]["coordinates"], [-73.9857, 40.7484])

        second = self.address_mutation(
            "createAddress",
            {
                "label": "Work",
                "deliveryAddress": "2 Market Street",
                "details": "Suite 5",
                "longitude": "-73.98",
                "latitude": "40.75",
            },
        )
        self.assertResponseNoErrors(second)
        addresses = second.json()["data"]["createAddress"]["addresses"]
        first_id = first_address["_id"]
        second_address = next(item for item in addresses if item["label"] == "Work")
        second_id = second_address["_id"]
        self.assertFalse(second_address["selected"])
        self.assertEqual(second.json()["data"]["createAddress"]["savedAddress"]["_id"], second_id)

        selected = self.address_mutation("selectAddress", address_id=second_id)
        self.assertResponseNoErrors(selected)
        selected_addresses = selected.json()["data"]["selectAddress"]["addresses"]
        self.assertEqual(
            [item["_id"] for item in selected_addresses if item["selected"]],
            [second_id],
        )

        edited = self.address_mutation(
            "editAddress",
            {
                "_id": first_id,
                "label": "Home",
                "deliveryAddress": "3 Main Street",
                "details": "Apartment 8",
                "longitude": "-73.97",
                "latitude": "40.76",
            },
        )
        self.assertResponseNoErrors(edited)
        edited_address = next(
            item
            for item in edited.json()["data"]["editAddress"]["addresses"]
            if item["_id"] == first_id
        )
        self.assertEqual(edited_address["deliveryAddress"], "3 Main Street")
        self.assertFalse(edited_address["selected"])
        self.assertEqual(edited.json()["data"]["editAddress"]["savedAddress"]["_id"], first_id)

        deleted = self.address_mutation("deleteAddress", address_id=second_id)
        self.assertResponseNoErrors(deleted)
        remaining = deleted.json()["data"]["deleteAddress"]["addresses"]
        self.assertEqual(len(remaining), 1)
        self.assertEqual(remaining[0]["_id"], first_id)
        self.assertTrue(remaining[0]["selected"])

        profile = self.query(
            "{ profile { addresses { _id deliveryAddress selected } } }",
            headers=self.customer_headers(),
        )
        self.assertResponseNoErrors(profile)
        self.assertEqual(
            profile.json()["data"]["profile"]["addresses"][0]["deliveryAddress"],
            "3 Main Street",
        )

    def test_address_mutations_require_customer_authentication(self):
        response = self.query(
            """
            mutation {
              createAddress(addressInput: {
                label: "Home"
                deliveryAddress: "1 Main Street"
                longitude: "-73"
                latitude: "40"
              }) {
                _id
              }
            }
            """
        )
        self.assertEqual(
            response.json()["errors"][0]["extensions"]["code"], "UNAUTHENTICATED"
        )

    def test_address_coordinates_are_validated(self):
        response = self.address_mutation(
            "createAddress",
            {
                "label": "Home",
                "deliveryAddress": "1 Main Street",
                "longitude": "181",
                "latitude": "40",
            },
        )
        self.assertEqual(
            response.json()["errors"][0]["extensions"]["code"], "BAD_USER_INPUT"
        )
        self.assertEqual(CustomerAddress.objects.count(), 0)

    def test_address_ids_and_field_lengths_are_validated(self):
        invalid_id = self.address_mutation("deleteAddress", address_id="not-a-uuid")
        self.assertEqual(
            invalid_id.json()["errors"][0]["extensions"]["code"], "BAD_USER_INPUT"
        )

        too_long = self.address_mutation(
            "createAddress",
            {
                "label": "H" * 33,
                "deliveryAddress": "1 Main Street",
                "longitude": "-73",
                "latitude": "40",
            },
        )
        self.assertEqual(
            too_long.json()["errors"][0]["extensions"]["code"], "BAD_USER_INPUT"
        )
        self.assertEqual(CustomerAddress.objects.count(), 0)

    def test_customer_cannot_delete_another_accounts_address(self):
        other_account = DemoAccount.objects.create(
            identifier="other-customer@example.test",
            role=DemoAccount.Role.CUSTOMER,
            mode=DemoAccount.Mode.MULTI,
            password_hash=make_password("Other@12345"),
            name="Other Customer",
        )
        other_address = CustomerAddress.objects.create(
            user=other_account,
            label="Home",
            delivery_address="Private address",
            longitude="-73",
            latitude="40",
            selected=True,
        )

        response = self.address_mutation(
            "deleteAddress", address_id=str(other_address.pk)
        )
        self.assertEqual(response.json()["errors"][0]["extensions"]["code"], "NOT_FOUND")
        self.assertTrue(CustomerAddress.objects.filter(pk=other_address.pk).exists())
