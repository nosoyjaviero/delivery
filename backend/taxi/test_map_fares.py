from . import geometry
from .models import TaxiConfiguration, TaxiFare, TaxiRoadSegment, TaxiTrip
from .tests import TaxiTestCase


class TaxiMapFareTests(TaxiTestCase):
    def setUp(self):
        super().setUp()
        TaxiFare.objects.update(is_active=False)
        self.path = [
            {"lat": 8.630, "lng": -83.165},
            {"lat": 8.670, "lng": -83.165},
        ]
        self.corridor = [
            {"lat": 8.625, "lng": -83.170},
            {"lat": 8.675, "lng": -83.170},
            {"lat": 8.675, "lng": -83.160},
            {"lat": 8.625, "lng": -83.160},
        ]

    def test_fixed_base_circle_requires_both_points_inside(self):
        config = TaxiConfiguration.load()
        config.base_center_latitude = 8.63
        config.base_center_longitude = -83.165
        config.save()
        inside = self.quote((8.59, -83.165), (8.67, -83.165))["data"]["taxiQuote"]
        outside = self.quote((8.6755, -83.165), (8.68, -83.165))["data"]["taxiQuote"]
        self.assertEqual((inside["source"], inside["farePerPassenger"]), ("BASE", 1000))
        self.assertEqual((outside["source"], outside["isEstimated"]), ("FAR", True))

    def test_segment_prices_depend_on_direction_and_both_points_in_corridor(self):
        TaxiRoadSegment.objects.create(
            name="Tramo de prueba", path=self.path, corridor=self.corridor,
            forward_price=1500, reverse_price=2000,
        )
        start, end = (8.632, -83.165), (8.668, -83.165)
        forward = self.quote(start, end, passengers=2)["data"]["taxiQuote"]
        reverse = self.quote(end, start)["data"]["taxiQuote"]
        self.assertEqual((forward["farePerPassenger"], forward["totalFare"]), (1500, 3000))
        self.assertEqual(reverse["farePerPassenger"], 2000)
        outside = self.quote(start, (8.668, -83.158))["data"]["taxiQuote"]
        self.assertEqual(outside["source"], "BASE")

    def test_overlapping_segments_and_missing_direction_require_confirmation(self):
        segment = TaxiRoadSegment.objects.create(
            name="Uno", path=self.path, corridor=self.corridor, forward_price=1500,
        )
        start, end = (8.632, -83.165), (8.668, -83.165)
        self.assertEqual(self.quote(end, start)["errors"][0]["extensions"]["code"], "FARE_CONFIRMATION_REQUIRED")
        TaxiRoadSegment.objects.create(
            name="Dos", path=segment.path, corridor=segment.corridor, forward_price=2000,
        )
        self.assertEqual(self.quote(start, end)["errors"][0]["extensions"]["code"], "FARE_CONFIRMATION_REQUIRED")
        requested = self.gql(
            """mutation { requestTaxi(pickupLatitude: 8.632, pickupLongitude: -83.165,
                dropoffLatitude: 8.668, dropoffLongitude: -83.165) { id } }""",
            account=self.customer,
        )
        self.assertEqual(requested["errors"][0]["extensions"]["code"], "FARE_CONFIRMATION_REQUIRED")
        self.assertFalse(TaxiTrip.objects.exists())

    def test_admin_can_save_segment_and_invalid_geometry_is_rejected(self):
        mutation = """mutation($name: String!, $path: [TaxiMapPointInput!]!, $area: [TaxiMapPointInput!]!) {
          saveTaxiRoadSegment(name: $name, path: $path, corridor: $area, forwardPrice: 1500) {
            roadSegments { name forwardPrice path { lat lng } }
          }
        }"""
        variables = {"name": "Prueba", "path": self.path, "area": self.corridor}
        self.assertIn("errors", self.gql(mutation, variables, self.customer))
        result = self.gql(mutation, variables, self.admin)
        self.assertEqual(result["data"]["saveTaxiRoadSegment"]["roadSegments"][0]["forwardPrice"], 1500)
        variables["area"] = [self.corridor[i] for i in (0, 2, 1, 3)]
        self.assertIn("errors", self.gql(mutation, variables, self.admin))
        self.assertEqual(TaxiRoadSegment.objects.count(), 1)

    def test_saving_center_requires_admin_and_preserves_existing_center_on_invalid_input(self):
        mutation = """mutation($lat: Float, $lng: Float) {
          saveTaxiBaseCenter(latitude: $lat, longitude: $lng) {
            configuration { baseCenterLatitude baseCenterLongitude }
          }
        }"""
        values = {"lat": 8.63, "lng": -83.165}
        self.assertIn("errors", self.gql(mutation, values, self.customer))
        result = self.gql(mutation, values, self.admin)
        center = result["data"]["saveTaxiBaseCenter"]["configuration"]
        self.assertEqual((center["baseCenterLatitude"], center["baseCenterLongitude"]), (8.63, -83.165))
        self.assertIn("errors", self.gql(mutation, {"lat": 8.63, "lng": None}, self.admin))
        self.assertEqual(float(TaxiConfiguration.load().base_center_longitude), -83.165)

    def test_corridor_must_cover_the_whole_road_not_just_vertices(self):
        area = [
            {"lat": 0, "lng": 0}, {"lat": 0, "lng": 4},
            {"lat": 4, "lng": 4}, {"lat": 4, "lng": 3},
            {"lat": 1, "lng": 3}, {"lat": 1, "lng": 1},
            {"lat": 4, "lng": 1}, {"lat": 4, "lng": 0},
        ]
        road = [{"lat": 3, "lng": 0.5}, {"lat": 3, "lng": 3.5}]
        self.assertTrue(all(geometry.contains(area, p["lat"], p["lng"]) for p in road))
        self.assertFalse(geometry.covers_path(area, road))

    def test_ambiguous_nearest_point_does_not_guess_direction(self):
        path = [
            {"lat": 8.630, "lng": -83.166},
            {"lat": 8.670, "lng": -83.166},
            {"lat": 8.670, "lng": -83.164},
            {"lat": 8.630, "lng": -83.164},
        ]
        TaxiRoadSegment.objects.create(
            name="Curva", path=path, corridor=self.corridor, forward_price=1000, reverse_price=1500,
        )
        result = self.quote((8.64, -83.165), (8.66, -83.166))
        self.assertEqual(result["errors"][0]["extensions"]["code"], "FARE_CONFIRMATION_REQUIRED")
