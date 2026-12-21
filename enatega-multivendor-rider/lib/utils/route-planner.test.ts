import { orderStopsByProximity } from "./route-planner";

const stops = [
  { id: "far", latitude: 9.1, longitude: -84, label: "Far" },
  { id: "near", latitude: 9.001, longitude: -84, label: "Near" },
  { id: "next", latitude: 9.002, longitude: -84, label: "Next" },
];

describe("orderStopsByProximity", () => {
  it("chooses each nearest next stop from the previous stop", () => {
    expect(
      orderStopsByProximity({ latitude: 9, longitude: -84 }, stops).map(
        ({ id }) => id,
      ),
    ).toEqual(["near", "next", "far"]);
  });

  it("preserves the given sequence if the driver location is unavailable", () => {
    expect(orderStopsByProximity(null, stops)).toEqual(stops);
  });
});
