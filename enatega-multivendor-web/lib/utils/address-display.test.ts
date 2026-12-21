import { describe, expect, it } from "vitest";
import {
  getAddressDisplayName,
  isCoordinateAddress,
} from "./address-display";

describe("address display labels", () => {
  it("recognizes coordinate-only values without matching street addresses", () => {
    expect(isCoordinateAddress("8.630024, -83.156721")).toBe(true);
    expect(isCoordinateAddress("[8.630024; -83.156721]")).toBe(true);
    expect(isCoordinateAddress("Avenida Central 101, San Jose")).toBe(false);
  });

  it("shows a resolved address or saved label instead of coordinates", () => {
    const address = {
      deliveryAddress: "8.630024, -83.156721",
      details: "",
      label: "House",
    };

    expect(getAddressDisplayName(address, "Calle Central, Costa Rica")).toBe(
      "Calle Central, Costa Rica",
    );
    expect(getAddressDisplayName(address)).toBe("House");
  });
});
