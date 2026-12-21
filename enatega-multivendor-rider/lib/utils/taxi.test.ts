import {
  clampSeats,
  formatColones,
  formatCountdown,
  formatDistanceKm,
  getFirstName,
  getSecondsRemaining,
  getTaxiErrorInfo,
  getTripActions,
  resolveOfferDeadline,
} from "./taxi";

describe("taxi offer countdown", () => {
  it("prefers the server secondsLeft over the device clock", () => {
    const deadline = resolveOfferDeadline("2000-01-01T00:00:00Z", 30, 1_000_000);
    expect(deadline).toBe(1_030_000);
  });

  it("falls back to expiresAt when secondsLeft is missing", () => {
    const expiresAt = "2030-01-01T00:00:30.000Z";
    const deadline = resolveOfferDeadline(expiresAt, null, 0);
    expect(deadline).toBe(Date.parse(expiresAt));
  });

  it("never goes below zero and rounds partial seconds up", () => {
    expect(getSecondsRemaining(10_500, 10_000)).toBe(1);
    expect(getSecondsRemaining(10_000, 12_000)).toBe(0);
  });

  it("formats mm:ss", () => {
    expect(formatCountdown(5)).toBe("0:05");
    expect(formatCountdown(75)).toBe("1:15");
    expect(formatCountdown(-3)).toBe("0:00");
  });
});

describe("taxi formatting", () => {
  it("formats colones without decimals", () => {
    expect(formatColones(1000).replace(/\s/g, "")).toBe("₡1000");
    expect(formatColones(2500.4).replace(/\D/g, "")).toBe("2500");
    expect(formatColones(undefined)).toBe("₡0");
  });

  it("formats short distances in meters and long ones in km", () => {
    expect(formatDistanceKm(0.34)).toBe("300 m");
    expect(formatDistanceKm(2.46)).toBe("2,5 km");
    expect(formatDistanceKm(null)).toBe("");
  });

  it("extracts the customer first name", () => {
    expect(getFirstName("  Ana María Pérez")).toBe("Ana");
    expect(getFirstName(null)).toBe("");
  });
});

describe("taxi trip actions", () => {
  it("maps statuses to the driver actions", () => {
    expect(getTripActions("ACCEPTED")).toEqual([
      "markPickedUp",
      "navigatePickup",
      "release",
    ]);
    expect(getTripActions("PICKED_UP")).toEqual([
      "navigateDestination",
      "complete",
      "release",
    ]);
    expect(getTripActions("COMPLETED")).toEqual([]);
  });

  it("keeps seats within bounds", () => {
    expect(clampSeats(-1, 4)).toBe(0);
    expect(clampSeats(9, 4)).toBe(4);
  });

  it("reads the backend error code and message", () => {
    const error = {
      graphQLErrors: [
        { message: "La oferta expiró", extensions: { code: "OFFER_EXPIRED" } },
      ],
    };
    expect(getTaxiErrorInfo(error)).toEqual({
      code: "OFFER_EXPIRED",
      message: "La oferta expiró",
    });
    expect(getTaxiErrorInfo(new Error("x"))).toEqual({
      code: null,
      message: null,
    });
  });
});
