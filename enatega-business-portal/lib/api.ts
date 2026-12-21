export type PortalUser = {
  name: string;
  role: string;
  businessName: string;
};

export type AuthResult = {
  token: string;
  user: PortalUser;
};

export type Product = {
  id: string;
  title: string;
  description: string;
  image: string;
  categoryId: string;
  categoryName: string;
  isActive: boolean;
  isOutOfStock: boolean;
  price: string;
  variations: Array<{
    id: number;
    title: string;
    price: string;
    isActive: boolean;
    isOutOfStock: boolean;
  }>;
};

export type ProductCreate = {
  title: string;
  categoryName: string;
  price: number;
  description?: string;
  image?: string;
  variationName?: string;
};

export type ProductUpdate = Partial<{
  title: string;
  description: string;
  image: string;
  isActive: boolean;
  isOutOfStock: boolean;
  price: number;
}>;

export type OfferStatus = "live" | "scheduled" | "expired" | "paused";

export type Offer = {
  id: string;
  title: string;
  productId: string;
  productName: string;
  variationId: string;
  variationName: string;
  section: string;
  discountType: string;
  discountValue: number;
  isActive: boolean;
  startsAt: string | null;
  endsAt: string | null;
  status: OfferStatus;
};

export type OfferInput = {
  title: string;
  variationId: string;
  section: string;
  discountType: string;
  discountValue: number;
  isActive: boolean;
  startsAt?: string | null;
  endsAt?: string | null;
};

export type Order = {
  id: string;
  source: string;
  status: string;
  assignmentStatus: string;
  offerExpiresAt: string | null;
  dispatchError?: string;
  paymentStatus: string;
  currency: "CRC" | "USD";
  exchangeRateToUsd: string | null;
  customerName: string;
  customerEmail: string;
  amount: string;
  deliveryCharges: string;
  requestedVehicle: "bicycle" | "motorbike" | "car" | null;
  riderRate: string | null;
  tipping: string;
  taxationAmount: string;
  isPickedUp: boolean;
  paymentMethod: string;
  address: unknown;
  items: unknown;
  instructions: string;
  createdAt: string;
  rider: unknown;
};

export type Rider = {
  id: string;
  name: string;
  identifier: string;
  phone: string;
  zoneId: string;
  zoneName: string;
  vehicleType: string;
  isAvailable: boolean;
  latitude: number;
  longitude: number;
};

export type AvailableRider = Pick<Rider, "id" | "name" | "vehicleType"> & {
  latitude: number;
  longitude: number;
  distanceKm: number;
  etaMinutes: number;
  matchesRequestedVehicle: boolean;
};

export type DispatchPickupLocation = {
  latitude: number;
  longitude: number;
};

export type RiderCreate = {
  name: string;
  identifier: string;
  password: string;
  phone: string;
  vehicleType: string;
  isAvailable: boolean;
  latitude?: number;
  longitude?: number;
};

export type RiderUpdate = {
  name: string;
  identifier: string;
  phone: string;
  vehicleType: string;
  isAvailable: boolean;
  latitude?: number;
  longitude?: number;
};

export type OpeningTime = {
  day: string;
  times: Array<{ startTime: string[]; endTime: string[] }>;
};

export type PickupLocation = {
  address: string;
  latitude: number;
  longitude: number;
};

export type SettingsDetails = {
  businessName: string;
  mode: "SINGLE" | "MULTI";
  deliveryZoneId: number | null;
  deliveryZoneName: string;
  deliverySettings: unknown;
  deliveryRate?: string;
  minimumOrder?: string;
  deliveryTime?: number;
  freeDelivery?: boolean;
  isAvailable?: boolean;
  isActive?: boolean;
  hasRestaurant?: boolean;
  pickupLocation: PickupLocation | null;
  openingTimes?: OpeningTime[];
  openingOverride?: boolean | null;
  openingOverrideUntil?: string | null;
  isOpen?: boolean;
  currency?: string;
  currencySymbol?: string;
  [key: string]: unknown;
};

export type SettingsResponse = {
  settings: SettingsDetails;
  zones: Array<{ id: number; title: string }>;
};

export type SettingsUpdate = {
  businessName: string;
  deliveryRate?: string | number;
  minimumOrder?: string | number;
  deliveryTime?: number;
  freeDelivery?: boolean;
  isAvailable?: boolean;
  openingTimes?: OpeningTime[];
  pickupLocation?: PickupLocation;
};

export type SettingsUpdateResponse = {
  settings: SettingsDetails;
};

export type ExchangeRate = {
  baseCurrency: "CRC";
  quoteCurrency: "USD";
  buyRate: string;
  sellRate: string;
  rate: string;
  rateType: "venta";
  effectiveDate: string;
  fetchedAt: string;
  source: string;
  isStale: boolean;
};

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

const TOKEN_KEY = "enatega_business_token";

function apiUrl(path: string) {
  const base = (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/$/, "");
  return `${base}${path}`;
}

export function getToken() {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(TOKEN_KEY);
}

export function saveToken(token: string) {
  window.localStorage.setItem(TOKEN_KEY, token);
}

export function clearToken() {
  window.localStorage.removeItem(TOKEN_KEY);
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers = new Headers(options.headers);
  if (options.body) headers.set("Content-Type", "application/json");
  if (token) headers.set("Authorization", `Bearer ${token}`);

  let response: Response;
  try {
    response = await fetch(apiUrl(path), { ...options, headers });
  } catch {
    throw new ApiError("No se pudo conectar con el servidor.", 0);
  }

  const text = await response.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }

  if (!response.ok) {
    const error = data as {
      message?: string;
      error?: string | { message?: string; code?: string };
    };
    const detail =
      typeof error?.error === "string"
        ? error.error
        : error?.error?.message ??
          error?.message ??
          (typeof error?.error === "object" ? error.error.code : undefined);
    throw new ApiError(
      detail ?? `Error del servidor (${response.status}).`,
      response.status,
      typeof error?.error === "object" ? error.error?.code : undefined,
    );
  }

  return data as T;
}

export const portalApi = {
  searchPlaces(query: string) {
    return request<{ results: Array<{ label: string; latitude: number; longitude: number }> }>(
      `/api/maps/search?q=${encodeURIComponent(query)}`,
    );
  },
  login(identifier: string, password: string) {
    return request<AuthResult>("/api/portal/auth/login", {
      method: "POST",
      body: JSON.stringify({ identifier, password }),
    });
  },
  register(
    name: string,
    businessName: string,
    identifier: string,
    password: string,
    mode: "SINGLE" | "MULTI",
  ) {
    return request<AuthResult>("/api/portal/auth/register", {
      method: "POST",
      body: JSON.stringify({ name, businessName, identifier, password, mode }),
    });
  },
  google(idToken: string) {
    return request<AuthResult>("/api/portal/auth/google", {
      method: "POST",
      body: JSON.stringify({ idToken }),
    });
  },
  session() {
    return request<{ user: PortalUser }>("/api/portal/session");
  },
  products() {
    return request<{ products: Product[] }>("/api/portal/products").then(
      (result) => result.products,
    );
  },
  createProduct(input: ProductCreate) {
    return request<{ product: Product }>("/api/portal/products", {
      method: "POST",
      body: JSON.stringify(input),
    }).then((result) => result.product);
  },
  updateProduct(id: string, input: ProductUpdate) {
    return request<{ product: Product }>(`/api/portal/products/${id}`, {
      method: "PUT",
      body: JSON.stringify(input),
    }).then((result) => result.product);
  },
  deleteProduct(id: string) {
    return request<void>(`/api/portal/products/${id}`, {
      method: "DELETE",
    });
  },
  offers() {
    return request<{ offers: Offer[] }>("/api/portal/offers").then(
      (result) => result.offers,
    );
  },
  createOffer(input: OfferInput) {
    return request<{ offer: Offer }>("/api/portal/offers", {
      method: "POST",
      body: JSON.stringify(input),
    }).then((result) => result.offer);
  },
  updateOffer(id: string, input: Partial<OfferInput>) {
    return request<{ offer: Offer }>(`/api/portal/offers/${id}`, {
      method: "PUT",
      body: JSON.stringify(input),
    }).then((result) => result.offer);
  },
  deleteOffer(id: string) {
    return request<void>(`/api/portal/offers/${id}`, {
      method: "DELETE",
    });
  },
  orders() {
    return request<{ orders: Order[] }>("/api/portal/orders").then(
      (result) => result.orders,
    );
  },
  updateOrder(id: string, status: string) {
    return request<{ order: Order; dispatchError?: string }>(
      `/api/portal/orders/${id}`,
      {
      method: "PATCH",
      body: JSON.stringify({ status }),
      },
    ).then((result) => ({
      ...result.order,
      dispatchError: result.dispatchError,
    }));
  },
  updatePaymentStatus(id: string, paymentStatus: "PAID" | "FAILED") {
    return request<{ order: Order }>(`/api/portal/orders/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ paymentStatus }),
    }).then((result) => result.order);
  },
  assignBestRider(id: string) {
    return request<{ order: Order; assignedRider: Rider }>(
      `/api/portal/orders/${id}/assign-best-rider`,
      {
      method: "POST",
      },
    ).then((result) => result.order);
  },
  availableRiders(id: string) {
    return request<{
      riders: AvailableRider[];
      pickupLocation: DispatchPickupLocation;
    }>(
      `/api/portal/orders/${id}/available-riders`,
    );
  },
  assignRider(orderId: string, riderId: string) {
    return request<{ order: Order; assignedRider: Rider }>(
      `/api/portal/orders/${orderId}/assign-rider`,
      {
        method: "POST",
        body: JSON.stringify({ riderId }),
      },
    ).then((result) => result.order);
  },
  riders() {
    return request<{ riders: Rider[] }>("/api/portal/riders").then(
      (result) => result.riders,
    );
  },
  createRider(input: RiderCreate) {
    return request<{ rider: Rider }>("/api/portal/riders", {
      method: "POST",
      body: JSON.stringify(input),
    }).then((result) => result.rider);
  },
  updateRider(id: string, input: RiderUpdate) {
    return request<{ rider: Rider }>(`/api/portal/riders/${id}`, {
      method: "PUT",
      body: JSON.stringify(input),
    }).then((result) => result.rider);
  },
  settings() {
    return request<SettingsResponse>("/api/portal/settings");
  },
  updateSettings(input: SettingsUpdate) {
    return request<SettingsUpdateResponse>("/api/portal/settings", {
      method: "PUT",
      body: JSON.stringify(input),
    });
  },
  updatePickupLocation(pickupLocation: PickupLocation) {
    return request<SettingsUpdateResponse>("/api/portal/settings", {
      method: "PUT",
      body: JSON.stringify({ pickupLocation }),
    });
  },
  setRestaurantStatus(action: "open" | "close" | "schedule") {
    return request<SettingsUpdateResponse>("/api/portal/restaurant-status", {
      method: "POST",
      body: JSON.stringify({ action }),
    });
  },
  exchangeRate() {
    return request<ExchangeRate>("/api/exchange-rate");
  },
};
