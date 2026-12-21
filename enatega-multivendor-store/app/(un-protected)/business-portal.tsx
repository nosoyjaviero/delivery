import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import * as SecureStore from "expo-secure-store";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type Currency = "CRC" | "USD";
type BusinessUser = { name: string; businessName: string };
type BusinessOrder = {
  id: string;
  status: string;
  paymentStatus: string;
  currency: Currency;
  exchangeRateToUsd: string | null;
  amount: string;
  deliveryCharges: string;
  tipping: string;
  taxationAmount: string;
  customerName: string;
  customerEmail: string;
  createdAt: string;
  rider: { name: string; phone: string } | null;
};
type ExchangeRate = { rate: string; effectiveDate: string; isStale: boolean };

class ApiRequestError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

const DEFAULT_API_URL =
  Platform.OS === "android" ? "http://10.0.2.2:8000" : "http://127.0.0.1:8000";
const API_URL = (
  process.env.EXPO_PUBLIC_BUSINESS_API_URL ?? DEFAULT_API_URL
).replace(/\/$/, "");
const PORTAL_URL = process.env.EXPO_PUBLIC_BUSINESS_PORTAL_URL;
const TOKEN_KEY = "enatega_business_token";
const PUSH_TOKEN_KEY = "enatega_business_push_token";
const CURRENCY_KEY = "enatega_display_currency";
const nextStatuses: Record<string, string[]> = {
  PENDING: ["CONFIRMED", "CANCELLED"],
  CONFIRMED: ["PREPARING", "CANCELLED"],
  PREPARING: ["READY_FOR_PICKUP", "CANCELLED"],
  READY_FOR_PICKUP: ["OUT_FOR_DELIVERY", "CANCELLED"],
  OUT_FOR_DELIVERY: ["DELIVERED", "CANCELLED"],
  DELIVERED: [],
  CANCELLED: [],
};

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

async function apiRequest<T>(
  path: string,
  token?: string,
  options: RequestInit = {},
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body) headers.set("Content-Type", "application/json");
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const response = await fetch(`${API_URL}${path}`, { ...options, headers });
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const data = payload as { error?: { message?: string }; message?: string } | null;
    throw new ApiRequestError(
      data?.error?.message ?? data?.message ?? `Error del servidor (${response.status}).`,
      response.status,
    );
  }
  return payload as T;
}

function money(
  amount: string | number,
  currency: Currency,
  target: Currency,
  rate: number | null,
  orderRate?: string | null,
) {
  const numericAmount = Number(amount);
  if (!Number.isFinite(numericAmount)) return "—";
  if (currency === target) {
    return new Intl.NumberFormat("es-CR", {
      style: "currency",
      currency: target,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(numericAmount);
  }
  const conversionRate = Number(orderRate) || rate;
  if (!conversionRate || conversionRate <= 0) return `${target} —`;
  const converted =
    currency === "CRC"
      ? numericAmount / conversionRate
      : numericAmount * conversionRate;
  return new Intl.NumberFormat("es-CR", {
    style: "currency",
    currency: target,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(converted);
}

export default function BusinessPortalMobileScreen() {
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [token, setToken] = useState("");
  const [user, setUser] = useState<BusinessUser | null>(null);
  const [orders, setOrders] = useState<BusinessOrder[]>([]);
  const [rate, setRate] = useState<ExchangeRate | null>(null);
  const [rateError, setRateError] = useState("");
  const [currency, setCurrency] = useState<Currency>("CRC");
  const [expoPushToken, setExpoPushToken] = useState("");
  const [error, setError] = useState("");
  const [pushMessage, setPushMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const registeredToken = useRef("");

  const refreshOrders = useCallback(async () => {
    if (!token) return;
    try {
      const response = await apiRequest<{ orders: BusinessOrder[] }>(
        "/api/portal/orders",
        token,
      );
      setOrders(response.orders);
      setError("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "No se pudieron cargar los pedidos.");
    }
  }, [token]);

  const registerPush = useCallback(async (businessToken: string) => {
    if (!Device.isDevice) {
      setPushMessage("Las notificaciones push requieren un teléfono físico.");
      return;
    }
    let permission = await Notifications.getPermissionsAsync();
    if (permission.status !== "granted") {
      permission = await Notifications.requestPermissionsAsync();
    }
    if (permission.status !== "granted") {
      setPushMessage("Activa las notificaciones en los ajustes del teléfono.");
      return;
    }
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("default", {
        name: "Pedidos y operaciones",
        importance: Notifications.AndroidImportance.MAX,
        sound: "default",
      });
    }
    const projectId = Constants.expoConfig?.extra?.eas?.projectId;
    if (!projectId) {
      throw new Error("Falta configurar el projectId de Expo para notificaciones.");
    }
    const pushToken = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
    await apiRequest(
      "/api/portal/notifications/devices",
      businessToken,
      {
        method: "POST",
        body: JSON.stringify({
          expoPushToken: pushToken,
          platform: Platform.OS,
        }),
      },
    );
    setExpoPushToken(pushToken);
    await SecureStore.setItemAsync(PUSH_TOKEN_KEY, pushToken);
    registeredToken.current = businessToken;
    setPushMessage("Notificaciones de pedidos y eventos activadas.");
  }, []);

  useEffect(() => {
    let active = true;
    void SecureStore.getItemAsync(CURRENCY_KEY).then((saved) => {
      if (active && (saved === "CRC" || saved === "USD")) setCurrency(saved);
    });
    void SecureStore.getItemAsync(PUSH_TOKEN_KEY).then((saved) => {
      if (active && saved) setExpoPushToken(saved);
    });
    void apiRequest<ExchangeRate>("/api/exchange-rate")
      .then((result) => {
        if (active) setRate(result);
      })
      .catch(() => {
        if (active) setRateError("La tasa de Hacienda no está disponible; los montos en CRC siguen disponibles.");
      });
    void SecureStore.getItemAsync(TOKEN_KEY).then(async (savedToken) => {
      if (!active || !savedToken) return;
      try {
        const session = await apiRequest<{ user: BusinessUser }>(
          "/api/portal/session",
          savedToken,
        );
        if (!active) return;
        setToken(savedToken);
        setUser(session.user);
      } catch (caught) {
        if (caught instanceof ApiRequestError && caught.status === 401) {
          await SecureStore.deleteItemAsync(TOKEN_KEY);
          if (active) setError("La sesión expiró. Inicia sesión de nuevo.");
          return;
        }
        if (active) {
          setError(
            caught instanceof Error
              ? `No se pudo verificar la sesión guardada: ${caught.message}`
              : "No se pudo verificar la sesión guardada.",
          );
        }
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!token) return;
    void refreshOrders();
    if (registeredToken.current !== token) {
      void registerPush(token).catch((caught) => {
        setPushMessage(
          caught instanceof Error
            ? `No se pudieron activar las notificaciones: ${caught.message}`
            : "No se pudieron activar las notificaciones.",
        );
      });
    }
  }, [registerPush, refreshOrders, token]);

  useEffect(() => {
    const received = Notifications.addNotificationReceivedListener(() => {
      void refreshOrders();
    });
    const tapped = Notifications.addNotificationResponseReceivedListener(() => {
      void refreshOrders();
    });
    return () => {
      received.remove();
      tapped.remove();
    };
  }, [refreshOrders]);

  async function login() {
    setBusy(true);
    setError("");
    try {
      const result = await apiRequest<{ token: string; user: BusinessUser }>(
        "/api/portal/auth/login",
        undefined,
        {
          method: "POST",
          body: JSON.stringify({ identifier, password }),
        },
      );
      await SecureStore.setItemAsync(TOKEN_KEY, result.token);
      setToken(result.token);
      setUser(result.user);
      setPassword("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "No se pudo iniciar sesión.");
    } finally {
      setBusy(false);
    }
  }

  async function updateOrder(id: string, status: string) {
    setBusy(true);
    setError("");
    try {
      await apiRequest(`/api/portal/orders/${encodeURIComponent(id)}`, token, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      await refreshOrders();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "No se pudo actualizar el pedido.");
    } finally {
      setBusy(false);
    }
  }

  async function assignRider(id: string) {
    setBusy(true);
    setError("");
    try {
      await apiRequest(
        `/api/portal/orders/${encodeURIComponent(id)}/assign-best-rider`,
        token,
        { method: "POST", body: "{}" },
      );
      await refreshOrders();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "No se pudo asignar un repartidor.");
    } finally {
      setBusy(false);
    }
  }

  async function markPaymentReceived(id: string) {
    setBusy(true);
    setError("");
    try {
      await apiRequest(`/api/portal/orders/${encodeURIComponent(id)}`, token, {
        method: "PATCH",
        body: JSON.stringify({ paymentStatus: "PAID" }),
      });
      await refreshOrders();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "No se pudo registrar el pago.");
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    if (expoPushToken) {
      try {
        await apiRequest("/api/portal/notifications/devices", token, {
          method: "DELETE",
          body: JSON.stringify({ expoPushToken }),
        });
      } catch (caught) {
        setError(
          caught instanceof Error
            ? `No se pudo desactivar el dispositivo: ${caught.message}`
            : "No se pudo desactivar el dispositivo.",
        );
      }
    }
    registeredToken.current = "";
    await SecureStore.deleteItemAsync(TOKEN_KEY);
    await SecureStore.deleteItemAsync(PUSH_TOKEN_KEY);
    setToken("");
    setUser(null);
    setOrders([]);
    setExpoPushToken("");
    registeredToken.current = "";
  }

  async function selectCurrency(selected: Currency) {
    setCurrency(selected);
    await SecureStore.setItemAsync(CURRENCY_KEY, selected);
  }

  async function openWebPortal() {
    if (!PORTAL_URL) {
      Alert.alert(
        "Portal web no configurado",
        "Define EXPO_PUBLIC_BUSINESS_PORTAL_URL con la dirección pública o local accesible desde este teléfono.",
      );
      return;
    }
    await Linking.openURL(PORTAL_URL);
  }

  const loadOrders = async () => {
    setRefreshing(true);
    await refreshOrders();
    setRefreshing(false);
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          token ? (
            <RefreshControl refreshing={refreshing} onRefresh={loadOrders} />
          ) : undefined
        }
      >
        <Text style={styles.title}>Enatega · Negocios</Text>
        <Text style={styles.subtitle}>
          Pedidos, asignación de repartidores y alertas operativas
        </Text>

        {!token ? (
          <View style={styles.card}>
            <Text style={styles.heading}>Iniciar sesión</Text>
            <TextInput
              style={styles.input}
              autoCapitalize="none"
              keyboardType="email-address"
              placeholder="Correo"
              value={identifier}
              onChangeText={setIdentifier}
            />
            <TextInput
              style={styles.input}
              placeholder="Contraseña"
              secureTextEntry
              value={password}
              onChangeText={setPassword}
            />
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <Pressable
              style={[styles.button, busy && styles.disabled]}
              disabled={busy || !identifier || !password}
              onPress={() => void login()}
            >
              {busy ? <ActivityIndicator color="white" /> : <Text style={styles.buttonText}>Ingresar</Text>}
            </Pressable>
            <Pressable style={styles.secondaryButton} onPress={() => void openWebPortal()}>
              <Text style={styles.secondaryText}>Abrir portal web (incluye Google Login)</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <View style={styles.card}>
              <View style={styles.row}>
                <View style={styles.flex}>
                  <Text style={styles.heading}>{user?.businessName ?? "Mi negocio"}</Text>
                  <Text style={styles.subtitle}>{user?.name}</Text>
                </View>
                <Pressable style={styles.secondaryButton} onPress={() => void logout()}>
                  <Text style={styles.secondaryText}>Salir</Text>
                </Pressable>
              </View>
              <Text style={styles.note}>
                {pushMessage ||
                  (expoPushToken
                    ? "Notificaciones activas."
                    : "Configurando notificaciones…")}
              </Text>
              <View style={styles.row}>
                <Text style={styles.label}>Mostrar montos</Text>
                <View style={styles.row}>
                  {(["CRC", "USD"] as const).map((option) => (
                    <Pressable
                      key={option}
                      style={[
                        styles.currencyButton,
                        currency === option && styles.currencySelected,
                      ]}
                      onPress={() => void selectCurrency(option)}
                    >
                      <Text
                        style={[
                          styles.currencyText,
                          currency === option && styles.currencySelectedText,
                        ]}
                      >
                        {option}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>
              {rate ? (
                <Text style={styles.note}>
                  1 USD = ₡{Number(rate.rate).toFixed(2)} · Hacienda {rate.effectiveDate}
                  {rate.isStale ? " · tasa desactualizada" : ""}
                </Text>
              ) : null}
              {rateError ? <Text style={styles.error}>{rateError}</Text> : null}
              <Pressable style={styles.secondaryButton} onPress={() => void openWebPortal()}>
                <Text style={styles.secondaryText}>Productos, ofertas y configuración web</Text>
              </Pressable>
            </View>
            {error ? <Text style={styles.error}>{error}</Text> : null}
            {orders.map((order) => (
              <View key={order.id} style={styles.card}>
                <View style={styles.row}>
                  <Text style={styles.heading}>{order.id}</Text>
                  <Text style={styles.status}>{order.status}</Text>
                </View>
                <Text style={styles.body}>
                  {order.customerName} · {order.customerEmail}
                </Text>
                <Text style={styles.amount}>
                  {money(order.amount, order.currency, currency, rate ? Number(rate.rate) : null, order.exchangeRateToUsd)}
                </Text>
                <Text style={styles.body}>
                  Entrega: {money(order.deliveryCharges, order.currency, currency, rate ? Number(rate.rate) : null, order.exchangeRateToUsd)}
                  {" · "}Propina: {money(order.tipping, order.currency, currency, rate ? Number(rate.rate) : null, order.exchangeRateToUsd)}
                </Text>
                <Text style={styles.body}>
                  Pago: {order.paymentStatus} · Repartidor: {order.rider?.name ?? "Sin asignar"}
                </Text>
                <View style={styles.actions}>
                  {(nextStatuses[order.status] ?? []).map((status) => (
                    <Pressable
                      key={status}
                      style={styles.secondaryButton}
                      disabled={busy}
                      onPress={() => void updateOrder(order.id, status)}
                    >
                      <Text style={styles.secondaryText}>{status}</Text>
                    </Pressable>
                  ))}
                  {order.status !== "DELIVERED" && order.status !== "CANCELLED" ? (
                    <Pressable
                      style={styles.secondaryButton}
                      disabled={busy}
                      onPress={() => void assignRider(order.id)}
                    >
                      <Text style={styles.secondaryText}>Asignar mejor repartidor</Text>
                    </Pressable>
                  ) : null}
                  {order.paymentStatus === "PENDING" ? (
                    <Pressable
                      style={styles.secondaryButton}
                      disabled={busy}
                      onPress={() => void markPaymentReceived(order.id)}
                    >
                      <Text style={styles.secondaryText}>Marcar pago recibido</Text>
                    </Pressable>
                  ) : null}
                </View>
              </View>
            ))}
            {!orders.length ? (
              <View style={styles.card}>
                <Text style={styles.body}>No hay pedidos todavía.</Text>
              </View>
            ) : null}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#f4f6fb" },
  content: { padding: 18, gap: 12 },
  title: { color: "#18213d", fontSize: 24, fontWeight: "700" },
  subtitle: { color: "#667085", fontSize: 14, marginTop: 4 },
  card: {
    backgroundColor: "#fff",
    borderColor: "#dde2ef",
    borderRadius: 14,
    borderWidth: 1,
    gap: 12,
    padding: 16,
  },
  heading: { color: "#18213d", fontSize: 17, fontWeight: "700" },
  input: {
    borderColor: "#bdc5d8",
    borderRadius: 8,
    borderWidth: 1,
    color: "#17203b",
    minHeight: 46,
    paddingHorizontal: 12,
  },
  button: {
    alignItems: "center",
    backgroundColor: "#4659d6",
    borderRadius: 8,
    justifyContent: "center",
    minHeight: 46,
    paddingHorizontal: 12,
  },
  buttonText: { color: "white", fontWeight: "700" },
  secondaryButton: {
    alignItems: "center",
    backgroundColor: "#e9edff",
    borderRadius: 8,
    justifyContent: "center",
    minHeight: 38,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  secondaryText: { color: "#3446bd", fontSize: 13, fontWeight: "600" },
  disabled: { opacity: 0.6 },
  error: { color: "#9b1c1c", fontSize: 14 },
  note: { color: "#667085", fontSize: 12 },
  body: { color: "#344054", fontSize: 14 },
  amount: { color: "#18213d", fontSize: 20, fontWeight: "700" },
  label: { color: "#344054", fontSize: 14, fontWeight: "600" },
  row: {
    alignItems: "center",
    flexDirection: "row",
    gap: 8,
    justifyContent: "space-between",
  },
  flex: { flex: 1 },
  status: {
    backgroundColor: "#e9edff",
    borderRadius: 99,
    color: "#3446bd",
    fontSize: 12,
    fontWeight: "700",
    overflow: "hidden",
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  currencyButton: {
    borderColor: "#bdc5d8",
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  currencySelected: { backgroundColor: "#4659d6", borderColor: "#4659d6" },
  currencyText: { color: "#344054", fontWeight: "600" },
  currencySelectedText: { color: "white" },
});
