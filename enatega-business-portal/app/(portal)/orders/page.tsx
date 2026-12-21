"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import AvailableRidersMap from "@/components/AvailableRidersMap";
import {
  ApiError,
  AvailableRider,
  DispatchPickupLocation,
  Order,
  portalApi,
} from "@/lib/api";
import { useCurrency } from "@/lib/currency";

const nextStatuses: Record<string, string[]> = {
  PENDING: ["CONFIRMED", "CANCELLED"],
  CONFIRMED: ["PREPARING", "CANCELLED"],
  PREPARING: ["READY_FOR_PICKUP", "CANCELLED"],
  READY_FOR_PICKUP: ["OUT_FOR_DELIVERY", "CANCELLED"],
  OUT_FOR_DELIVERY: ["DELIVERED", "CANCELLED"],
  DELIVERED: [],
  CANCELLED: [],
};

const statusLabels: Record<string, string> = {
  PENDING: "Pendiente",
  CONFIRMED: "Confirmado",
  PREPARING: "En preparación",
  READY_FOR_PICKUP: "Listo para retirar",
  OUT_FOR_DELIVERY: "En camino",
  DELIVERED: "Entregado",
  CANCELLED: "Cancelado",
};

const assignmentLabels: Record<string, string> = {
  NOT_STARTED: "Esperando aceptación del negocio",
  SEARCHING: "Buscando repartidor",
  OFFERED: "Solicitud enviada; esperando respuesta",
  ASSIGNED: "Repartidor confirmó",
  CLOSED: "Despacho cerrado",
};

const vehicleLabels = {
  bicycle: "Bicicleta",
  motorbike: "Moto",
  car: "Carro",
};

const filterOptions = [
  { value: "ALL", label: "Todos" },
  { value: "PENDING", label: "Pendientes" },
  { value: "PREPARING", label: "En cocina" },
  { value: "OUT_FOR_DELIVERY", label: "En camino" },
  { value: "DELIVERED", label: "Entregados" },
];

function displayDate(value: string) {
  const date = new Date(value);
  return Number.isFinite(date.getTime())
    ? date.toLocaleString("es-CR", { dateStyle: "medium", timeStyle: "short" })
    : "Fecha no disponible";
}

function unpack(value: unknown): unknown {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return value;
  }
}

function displayAddress(value: unknown) {
  const address = unpack(value);
  if (typeof address === "string") return address;
  if (!address || typeof address !== "object") return "Dirección no disponible";

  const record = address as Record<string, unknown>;
  for (const key of [
    "deliveryAddress",
    "formattedAddress",
    "address",
    "street",
    "description",
  ]) {
    if (typeof record[key] === "string" && record[key]) {
      return record[key] as string;
    }
  }
  return "Ubicación guardada en el pedido";
}

function displayOrderItems(value: unknown) {
  const items = unpack(value);
  if (!Array.isArray(items)) {
    return typeof items === "string" && items ? [items] : [];
  }

  return items.map((item: unknown) => {
    if (!item || typeof item !== "object") return String(item);
    const record = item as Record<string, unknown>;
    const nestedProduct =
      record.product && typeof record.product === "object"
        ? (record.product as Record<string, unknown>)
        : null;
    const title =
      (typeof record.title === "string" && record.title) ||
      (typeof record.name === "string" && record.name) ||
      (typeof nestedProduct?.title === "string" && nestedProduct.title) ||
      "Artículo";
    const quantity = Number(record.quantity ?? record.qty);
    const variation =
      typeof record.variation === "string"
        ? record.variation
        : record.variation && typeof record.variation === "object"
          ? String((record.variation as Record<string, unknown>).title ?? "")
          : "";
    return `${Number.isFinite(quantity) && quantity > 0 ? `${quantity} × ` : ""}${title}${variation ? ` · ${variation}` : ""}`;
  });
}

function riderName(value: unknown) {
  if (!value || typeof value !== "object") return "";
  const name = (value as Record<string, unknown>).name;
  return typeof name === "string" ? name : "";
}

function statusTone(status: string) {
  if (status === "DELIVERED") return "delivered";
  if (status === "CANCELLED") return "cancelled";
  if (status === "OUT_FOR_DELIVERY") return "on-the-way";
  if (status === "PENDING") return "pending";
  return "processing";
}

function VehicleIcon({ type }: { type: string }) {
  if (type === "bicycle") {
    return (
      <svg aria-label="Bicicleta" className="rider-vehicle-icon" role="img" viewBox="0 0 48 32">
        <circle cx="10" cy="23" r="6" />
        <circle cx="38" cy="23" r="6" />
        <path d="m10 23 8-12 8 12H10l6-9h9l5 9m-17-12h5m8 0h3" />
      </svg>
    );
  }
  if (type === "car") {
    return (
      <svg aria-label="Carro" className="rider-vehicle-icon" role="img" viewBox="0 0 48 32">
        <path d="m7 20 3-8a3 3 0 0 1 3-2h19a4 4 0 0 1 3 2l5 8v7H7z" />
        <path d="m12 12-2 7h27l-4-7zM14 27a3 3 0 1 0 0 1m19-1a3 3 0 1 0 0 1" />
      </svg>
    );
  }
  return (
    <svg aria-label="Moto" className="rider-vehicle-icon" role="img" viewBox="0 0 48 32">
      <circle cx="11" cy="23" r="6" />
      <circle cx="38" cy="23" r="6" />
      <path d="m11 23 8-10h8l6 10h5m-18-10-3-4h-5m14 4 5-4h5m-16 7h9l-3 6H18" />
    </svg>
  );
}

export default function OrdersPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [error, setError] = useState("");
  const [needsPickupLocation, setNeedsPickupLocation] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("ALL");
  const [riderOrderId, setRiderOrderId] = useState<string | null>(null);
  const [availableRiders, setAvailableRiders] = useState<AvailableRider[]>([]);
  const [dispatchPickup, setDispatchPickup] =
    useState<DispatchPickupLocation | null>(null);
  const [showDispatchMap, setShowDispatchMap] = useState(true);
  const [ridersLoading, setRidersLoading] = useState(false);
  const [riderError, setRiderError] = useState("");
  const { formatCurrency } = useCurrency();

  const refresh = useCallback(async (showLoading = true) => {
    if (showLoading) {
      setError("");
      setNeedsPickupLocation(false);
      setLoading(true);
    }
    try {
      setOrders(await portalApi.orders());
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : "No se pudieron cargar los pedidos.",
      );
    } finally {
      if (showLoading) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const interval = window.setInterval(() => {
      void refresh(false);
    }, 5000);
    return () => window.clearInterval(interval);
  }, [refresh]);

  useEffect(() => {
    if (!riderOrderId) return;
    const activeOrderId = riderOrderId;
    let active = true;

    async function refreshAvailableRiders() {
      try {
        const result = await portalApi.availableRiders(activeOrderId);
        if (active) {
          setAvailableRiders(result.riders);
          setDispatchPickup(result.pickupLocation);
          setRiderError("");
        }
      } catch (caught) {
        if (active) {
          setRiderError(
            caught instanceof ApiError
              ? caught.message
              : "No se pudieron consultar los repartidores disponibles.",
          );
        }
      } finally {
        if (active) setRidersLoading(false);
      }
    }

    setAvailableRiders([]);
    setDispatchPickup(null);
    setRiderError("");
    setRidersLoading(true);
    void refreshAvailableRiders();
    const interval = window.setInterval(() => {
      void refreshAvailableRiders();
    }, 10_000);

    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [riderOrderId]);

  const visibleOrders = useMemo(
    () =>
      [...orders]
        .filter((order) => filter === "ALL" || order.status === filter)
        .sort(
          (left, right) =>
            new Date(right.createdAt).getTime() -
            new Date(left.createdAt).getTime(),
        ),
    [filter, orders],
  );

  const pendingCount = orders.filter((order) =>
    ["PENDING", "CONFIRMED", "PREPARING", "READY_FOR_PICKUP"].includes(
      order.status,
    ),
  ).length;
  const onTheWayCount = orders.filter(
    (order) => order.status === "OUT_FOR_DELIVERY",
  ).length;
  const deliveredCount = orders.filter(
    (order) => order.status === "DELIVERED",
  ).length;

  async function runOrderAction(
    action: () => Promise<unknown>,
    message: string,
  ) {
    setBusy(true);
    setError("");
    setNeedsPickupLocation(false);
    try {
      const result = await action();
      await refresh(false);
      if (
        result &&
        typeof result === "object" &&
        "dispatchError" in result &&
        typeof result.dispatchError === "string"
      ) {
        setError(result.dispatchError);
        setNeedsPickupLocation(true);
      }
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : message);
      setNeedsPickupLocation(
        caught instanceof ApiError && caught.code === "PICKUP_LOCATION_REQUIRED",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="orders-page">
      <header className="orders-hero">
        <div>
          <span className="store-kicker">EL SERVICIO NO SE DETIENE</span>
          <h2>Pedidos de tu tienda</h2>
          <p>Revisa cada pedido y acompáñalo hasta la puerta del cliente.</p>
        </div>
        <button
          className="button secondary refresh-orders"
          disabled={loading}
          onClick={() => void refresh()}
        >
          <span aria-hidden="true">↻</span>
          {loading ? "Actualizando…" : "Actualizar"}
        </button>
      </header>

      {error && (
        <div className="error" role="alert">
          {error}{" "}
          {needsPickupLocation && <Link className="error-action" href="/settings#pickup-location">Configurar ubicación de recogida →</Link>}
        </div>
      )}

      <div className="order-overview">
        <article className="order-overview-card">
          <span className="overview-icon warm">◷</span>
          <div>
            <span>Por atender</span>
            <strong>{pendingCount}</strong>
          </div>
        </article>
        <article className="order-overview-card">
          <span className="overview-icon green">↗</span>
          <div>
            <span>En camino</span>
            <strong>{onTheWayCount}</strong>
          </div>
        </article>
        <article className="order-overview-card">
          <span className="overview-icon lilac">✓</span>
          <div>
            <span>Entregados</span>
            <strong>{deliveredCount}</strong>
          </div>
        </article>
      </div>

      <div className="orders-toolbar">
        <div>
          <span className="store-kicker">TU OPERACIÓN</span>
          <h3>Actividad reciente</h3>
        </div>
        <div className="order-filters" aria-label="Filtrar pedidos">
          {filterOptions.map((option) => (
            <button
              aria-pressed={filter === option.value}
              className={`order-filter${filter === option.value ? " active" : ""}`}
              key={option.value}
              onClick={() => setFilter(option.value)}
              type="button"
            >
              {option.label}
              {option.value === "ALL" && (
                <span className="filter-count">{orders.length}</span>
              )}
            </button>
          ))}
        </div>
      </div>

      {loading && !orders.length ? (
        <div className="order-card-list" aria-label="Cargando pedidos">
          {[0, 1, 2].map((item) => (
            <div className="order-skeleton" key={item} />
          ))}
        </div>
      ) : visibleOrders.length ? (
        <div className="order-card-list">
          {visibleOrders.map((order) => {
            const items = displayOrderItems(order.items);
            return (
              <article className="order-card" key={order.id}>
                <div className="order-card-main">
                  <div className="order-card-heading">
                    <div className="order-id-block">
                      <span className="order-icon" aria-hidden="true">
                        #
                      </span>
                      <div>
                        <span className="order-label">PEDIDO</span>
                        <h4 title={order.id}>#{order.id.slice(-8)}</h4>
                      </div>
                    </div>
                    <span
                      className={`order-status ${statusTone(order.status)}`}
                    >
                      <span className="status-dot" />
                      {statusLabels[order.status] ?? order.status}
                    </span>
                  </div>

                  <div className="order-card-customer">
                    <strong>{order.customerName || "Cliente"}</strong>
                    <span>
                      {order.customerEmail || "Sin correo registrado"}
                    </span>
                    {!order.isPickedUp && (
                      <span>
                        {assignmentLabels[order.assignmentStatus] ??
                          order.assignmentStatus}
                        {riderName(order.rider)
                          ? ` · ${riderName(order.rider)}`
                          : ""}
                        {order.assignmentStatus === "OFFERED" &&
                        order.offerExpiresAt
                          ? ` · vence ${new Date(
                              order.offerExpiresAt,
                            ).toLocaleTimeString("es-CR", {
                              hour: "2-digit",
                              minute: "2-digit",
                              second: "2-digit",
                            })}`
                          : ""}
                      </span>
                    )}
                  </div>

                  <div className="order-card-summary">
                    <div>
                      <span>Recibido</span>
                      <strong>{displayDate(order.createdAt)}</strong>
                    </div>
                    <div>
                      <span>Pago</span>
                      <strong>
                        {order.paymentStatus === "PAID"
                          ? "Pagado"
                          : order.paymentStatus === "PENDING"
                            ? "Pendiente"
                            : order.paymentStatus || "—"}
                      </strong>
                    </div>
                    <div>
                      <span>Entrega</span>
                      <strong>
                        {order.isPickedUp ? "Retiro en tienda" : "A domicilio"}
                      </strong>
                    </div>
                    <div className="order-total">
                      <span>Total</span>
                      <strong>
                        {formatCurrency(
                          order.amount,
                          order.currency,
                          order.exchangeRateToUsd,
                        )}
                      </strong>
                    </div>
                  </div>

                  <details className="order-details">
                    <summary>Ver artículos y entrega</summary>
                    <div className="order-details-content">
                      <div>
                        <span className="order-label">ARTÍCULOS</span>
                        {items.length ? (
                          <ul>
                            {items.map((item, index) => (
                              <li key={`${order.id}-item-${index}`}>{item}</li>
                            ))}
                          </ul>
                        ) : (
                          <p>Sin detalle de artículos.</p>
                        )}
                      </div>
                      <div>
                        <span className="order-label">DIRECCIÓN</span>
                        <p>{displayAddress(order.address)}</p>
                      </div>
                      {order.instructions && (
                        <div>
                          <span className="order-label">INSTRUCCIONES</span>
                          <p>{order.instructions}</p>
                        </div>
                      )}
                      <div className="order-payment-breakdown">
                        <span>
                          Método: {order.paymentMethod || "No especificado"}
                        </span>
                        <span>
                          Entrega:{" "}
                          {formatCurrency(
                            order.deliveryCharges,
                            order.currency,
                            order.exchangeRateToUsd,
                          )}
                        </span>
                        {order.requestedVehicle && (
                          <span>
                            Vehículo solicitado: {vehicleLabels[order.requestedVehicle]}
                            {order.riderRate !== null && (
                              <> · Tarifa de reparto: {formatCurrency(
                                order.riderRate,
                                order.currency,
                                order.exchangeRateToUsd,
                              )} (pendiente de liquidación)</>
                            )}
                          </span>
                        )}
                        <span>
                          Propina:{" "}
                          {formatCurrency(
                            order.tipping,
                            order.currency,
                            order.exchangeRateToUsd,
                          )}
                        </span>
                      </div>
                    </div>
                  </details>

                  <div className="order-management">
                    <label className="order-status-control">
                      <span>Cambiar estado</span>
                      <select
                        aria-label={`Estado del pedido ${order.id}`}
                        disabled={busy}
                        onChange={(event) =>
                          void runOrderAction(
                            () =>
                              portalApi.updateOrder(
                                order.id,
                                event.target.value,
                              ),
                            "No se pudo actualizar el pedido.",
                          )
                        }
                        value={order.status}
                      >
                        {[
                          order.status,
                          ...(nextStatuses[order.status] ?? []),
                        ].map((status) => (
                          <option key={status} value={status}>
                            {statusLabels[status] ?? status}
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="order-actions">
                      {order.source === "single" &&
                        ["PENDING", "CONFIRMED", "PREPARING"].includes(order.status) && (
                        <button
                          className="button"
                          disabled={busy}
                          onClick={() =>
                            void runOrderAction(
                              () => portalApi.updateOrder(
                                order.id,
                                order.status === "PENDING"
                                  ? "CONFIRMED"
                                  : order.status === "PREPARING"
                                    ? "READY_FOR_PICKUP"
                                    : "PREPARING",
                              ),
                              "No se pudo actualizar el pedido.",
                            )
                          }
                        >
                          {order.status === "PENDING"
                            ? "Aceptar pedido"
                            : order.status === "PREPARING"
                              ? "Marcar listo"
                              : "Empezar a preparar"}
                        </button>
                      )}
                      <button
                        className="button secondary"
                        disabled={
                          busy ||
                          !["CONFIRMED", "PREPARING", "READY_FOR_PICKUP"].includes(
                            order.status,
                          ) ||
                          order.isPickedUp
                        }
                        onClick={() => {
                          setRiderOrderId((current) =>
                            current === order.id ? null : order.id,
                          );
                        }}
                      >
                        {riderOrderId === order.id
                            ? "Ocultar repartidores"
                            : "Solicitar repartidor"}
                      </button>
                      {order.paymentStatus === "PENDING" && (
                        <button
                          className="button"
                          disabled={busy}
                          onClick={() =>
                            void runOrderAction(
                              () =>
                                portalApi.updatePaymentStatus(order.id, "PAID"),
                              "No se pudo actualizar el pago.",
                            )
                          }
                        >
                          Marcar pagado
                        </button>
                      )}
                    </div>
                  </div>
                  {riderOrderId === order.id && (
                    <section
                      aria-label="Repartidores disponibles"
                      className="available-riders"
                    >
                      <div className="available-riders-heading">
                        <div>
                          <h5>Repartidores disponibles</h5>
                          <p>
                            La solicitud se envía al repartidor seleccionado; tiene
                            30 segundos para aceptar o rechazar.
                          </p>
                        </div>
                        <div className="rider-tools">
                          <span className="live-indicator">
                            <span />
                            En vivo
                          </span>
                          {dispatchPickup && (
                            <button
                              className="button secondary rider-map-toggle"
                              onClick={() =>
                                setShowDispatchMap((visible) => !visible)
                              }
                              type="button"
                            >
                              {showDispatchMap ? "Ocultar mapa" : "Mostrar mapa"}
                            </button>
                          )}
                        </div>
                      </div>
                      {riderError ? (
                        <p className="riders-message error">{riderError}</p>
                      ) : (
                        <>
                          {dispatchPickup && showDispatchMap && (
                            <AvailableRidersMap
                              pickupLocation={dispatchPickup}
                              riders={availableRiders}
                            />
                          )}
                          {availableRiders.length ? (
                            <ul className="available-rider-list">
                              {availableRiders.map((rider) => (
                                <li className="available-rider" key={rider.id}>
                                  <span className={`rider-vehicle ${rider.vehicleType}`}>
                                    <VehicleIcon type={rider.vehicleType} />
                                  </span>
                                  <div className="available-rider-info">
                                    <strong>{rider.name}</strong>
                                    <span>
                                      {vehicleLabels[rider.vehicleType as keyof typeof vehicleLabels] ??
                                        rider.vehicleType}
                                      {" · "}
                                      {rider.distanceKm.toFixed(1)} km · ~
                                      {Math.max(1, Math.round(rider.etaMinutes))} min
                                    </span>
                                  </div>
                                  <button
                                    className="button"
                                    disabled={busy}
                                    onClick={() => {
                                      setRiderOrderId(null);
                                      void runOrderAction(
                                        () => portalApi.assignRider(order.id, rider.id),
                                        "No se pudo enviar la solicitud al repartidor.",
                                      );
                                    }}
                                    type="button"
                                  >
                                    Enviar solicitud
                                  </button>
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <p className="riders-message">
                              {ridersLoading
                                ? "Buscando repartidores disponibles…"
                                : "No hay repartidores disponibles cerca. Deben marcarse como disponibles y compartir su ubicación desde la app."}
                            </p>
                          )}
                        </>
                      )}
                    </section>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="catalog-empty card">
          <span aria-hidden="true">⌑</span>
          <h3>
            {orders.length
              ? "No hay pedidos en este filtro"
              : "Tu tienda está lista"}
          </h3>
          <p>
            {orders.length
              ? "Elige otro estado para ver más pedidos."
              : "Cuando llegue el primer pedido, podrás gestionarlo desde aquí."}
          </p>
        </div>
      )}
    </section>
  );
}
