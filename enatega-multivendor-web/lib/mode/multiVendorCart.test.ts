import { describe, expect, it } from "vitest";
import type { CartItem } from "@/lib/context/User/User.context";
import { hydrateMultiVendorCart, updateMultiVendorQuantity } from "./multiVendorCart";

const item: CartItem = {
  key: "line",
  _id: "food",
  image: "",
  quantity: 1,
  variation: { _id: "regular" },
  addons: [],
};
const catalog = {
  categories: [{
    _id: "category",
    title: "Meals",
    foods: [{
      _id: "food",
      title: "Falafel",
      image: "",
      description: "",
      subCategory: "",
      restaurant: "restaurant",
      variations: [{ _id: "regular", title: "Regular", price: 5343.24, addons: [] }],
    }],
  }],
};

describe("multivendor cart", () => {
  it("hydrates a persisted or new item even when the catalog has no addons", () => {
    const [hydrated] = hydrateMultiVendorCart([item], catalog);
    expect(hydrated.foodTitle).toBe("Falafel");
    expect(hydrated.price).toBe("5343.24");
    const [increased] = updateMultiVendorQuantity([hydrated], "line", 1);
    expect(Number(increased.price) * increased.quantity).toBe(10686.48);
    expect(hydrated.quantity).toBe(1);
    expect(updateMultiVendorQuantity([hydrated], "line", -1)).toEqual([]);
  });

  it("uses the discounted price and preserves selections when addon data is unavailable", () => {
    const discounted = {
      categories: [{
        ...catalog.categories[0],
        foods: [{
          ...catalog.categories[0].foods[0],
          variations: [{ ...catalog.categories[0].foods[0].variations[0], discountedUnitPrice: 4000 }],
        }],
      }],
    };
    expect(hydrateMultiVendorCart([item], discounted)[0].price).toBe("4000.00");
    const withAddon = { ...item, addons: [{ _id: "sauce", options: [{ _id: "spicy" }] }] };
    expect(hydrateMultiVendorCart([withAddon], catalog)[0]).toEqual(withAddon);
    expect(hydrateMultiVendorCart([withAddon], {
      ...catalog,
      addons: [{ _id: "sauce", options: [] }],
      options: [{ _id: "spicy", title: "Spicy", description: "", price: 100 }],
    })[0].price).toBe("5443.24");
  });
});
