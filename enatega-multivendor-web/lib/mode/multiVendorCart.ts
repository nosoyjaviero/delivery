import type { CartItem } from "@/lib/context/User/User.context";
import type { IRestaurant } from "@/lib/utils/interfaces";

type Catalog = Pick<IRestaurant, "categories"> &
  Partial<Pick<IRestaurant, "addons" | "options">>;

export function updateMultiVendorQuantity(cart: CartItem[], key: string, change: number): CartItem[] {
  const index = cart.findIndex((item) => item.key === key);
  if (index < 0 || change === 0) return cart;
  const quantity = cart[index].quantity + (change > 0 ? 1 : -1);
  if (quantity <= 0) return cart.filter((_, itemIndex) => itemIndex !== index);
  return cart.map((item, itemIndex) => itemIndex === index ? { ...item, quantity } : item);
}

export function hydrateMultiVendorCart(cart: CartItem[], catalog: Catalog): CartItem[] {
  const foods = (catalog.categories ?? []).flatMap((category) => category.foods ?? []);
  return cart.map((item) => {
    const food = foods.find((candidate) => candidate._id === item._id);
    const variation = food?.variations.find((candidate) => candidate._id === item.variation._id);
    if (!food || !variation) return item;

    let price = variation.discountedUnitPrice ?? variation.price;
    if (!Number.isFinite(price)) return item;
    const optionTitles: string[] = [];
    for (const addon of item.addons ?? []) {
      const addonInfo = catalog.addons?.find((candidate) => candidate._id === addon._id);
      if (!addonInfo) return item;
      for (const option of addon.options) {
        const info = catalog.options?.find((candidate) => candidate._id === option._id);
        if (!info || !Number.isFinite(info.price)) return item;
        price += info.price;
        if (info.title) optionTitles.push(info.title);
      }
    }

    return {
      ...item,
      foodTitle: food.title,
      variationTitle: variation.title,
      title: `${food.title}(${variation.title})`,
      optionTitles,
      price: price.toFixed(2),
    };
  });
}
