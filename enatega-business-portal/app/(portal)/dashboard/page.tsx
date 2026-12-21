"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ApiError, Order, portalApi, Product, Rider } from "@/lib/api";
import { useCurrency } from "@/lib/currency";

type DashboardData = {
  orders: Order[];
  products: Product[];
  riders: Rider[];
};

function isToday(value: string) {
  const date = new Date(value);
  const today = new Date();
  return (
    Number.isFinite(date.getTime()) &&
    date.getFullYear() === today.getFullYear() &&
    date.getMonth() === today.getMonth() &&
    date.getDate() === today.getDate()
  );
}

function formatOrderDate(value: string) {
  const date = new Date(value);
  return Number.isFinite(date.getTime())
    ? date.toLocaleString("es-CR", {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "—";
}

const statusLabels: Record<string, string> = {
  PENDING: "Pendiente",
  CONFIRMED: "Confirmado",
  PREPARING: "En preparación",
  READY_FOR_PICKUP: "Listo para retirar",
  OUT_FOR_DELIVERY: "En camino",
  DELIVERED: "Entregado",
  CANCELLED: "Cancelado",
};

export default function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const { formatCurrency } = useCurrency();

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [orders, products, riders] = await Promise.all([
        portalApi.orders(),
        portalApi.products(),
        portalApi.riders(),
      ]);
      setData({ orders, products, riders });
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : "No se pudo cargar el resumen del negocio.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const recentOrders = useMemo(
    () =>
      [...(data?.orders ?? [])]
        .sort(
          (left, right) =>
            new Date(right.createdAt).getTime() -
            new Date(left.createdAt).getTime(),
        )
        .slice(0, 5),
    [data?.orders],
  );

  const pendingOrders =
    data?.orders.filter((order) =>
      ["PENDING", "CONFIRMED", "PREPARING", "READY_FOR_PICKUP"].includes(
        order.status,
      ),
    ).length ?? 0;
  const todayOrders = data?.orders.filter((order) => isToday(order.createdAt)).length ?? 0;
  const activeProducts =
    data?.products.filter((product) => product.isActive && !product.isOutOfStock)
      .length ?? 0;
  const availableRiders =
    data?.riders.filter((rider) => rider.isAvailable).length ?? 0;

  const metrics = [
    {
      label: "Pedidos por atender",
      value: pendingOrders,
      note: "Pedidos que siguen en proceso",
      tone: "amber",
    },
    {
      label: "Pedidos de hoy",
      value: todayOrders,
      note: "Actividad de este día",
      tone: "blue",
    },
    {
      label: "Productos disponibles",
      value: activeProducts,
      note: "Activos y con existencias",
      tone: "",
    },
    {
      label: "Repartidores disponibles",
      value: availableRiders,
      note: "Listos para recibir pedidos",
      tone: "rose",
    },
  ];

  return (
    <section>
      <header className="page-heading">
        <div>
          <p className="eyebrow">VISTA GENERAL</p>
          <h2>Resumen de operación</h2>
          <p>Un vistazo rápido a la actividad y el estado de tu negocio.</p>
        </div>
        <button
          className="button secondary"
          onClick={() => void refresh()}
          disabled={loading}
        >
          {loading ? "Actualizando…" : "Actualizar datos"}
        </button>
      </header>

      {error && <p className="error" role="alert">{error}</p>}

      <div className="dashboard-grid" aria-live="polite">
        {loading && !data
          ? metrics.map((metric) => (
              <div
                key={metric.label}
                className="skeleton"
                aria-label={`Cargando ${metric.label.toLowerCase()}`}
              />
            ))
          : metrics.map((metric) => (
              <article
                key={metric.label}
                className={`card metric-card ${metric.tone}`}
              >
                <span className="metric-label">{metric.label}</span>
                <p className="metric-value">{metric.value}</p>
                <span className="metric-footnote">{metric.note}</span>
              </article>
            ))}
      </div>

      <div className="dashboard-lower">
        <section className="card">
          <div className="panel-heading">
            <div>
              <h3>Pedidos recientes</h3>
              <p>Los últimos pedidos recibidos por tu negocio.</p>
            </div>
            <Link className="text-link" href="/orders">
              Ver todos
            </Link>
          </div>
          {loading && !data ? (
            <div className="empty-state">Cargando pedidos…</div>
          ) : recentOrders.length ? (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Pedido</th>
                    <th>Cliente</th>
                    <th>Fecha</th>
                    <th>Total</th>
                    <th>Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {recentOrders.map((order) => (
                    <tr key={order.id}>
                      <td title={order.id}>#{order.id.slice(-7)}</td>
                      <td>{order.customerName || "Cliente"}</td>
                      <td>{formatOrderDate(order.createdAt)}</td>
                      <td>
                        {formatCurrency(
                          order.amount,
                          order.currency,
                          order.exchangeRateToUsd,
                        )}
                      </td>
                      <td>
                        <span className="status">
                          {statusLabels[order.status] ?? order.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="empty-state">
              Aún no hay pedidos. Cuando recibas uno, aparecerá aquí.
            </div>
          )}
        </section>

        <section className="card">
          <div className="panel-heading">
            <div>
              <h3>Accesos rápidos</h3>
              <p>Continúa con las tareas habituales.</p>
            </div>
          </div>
          <div className="quick-actions">
            <Link className="quick-action" href="/products">
              <span className="quick-action-icon">+</span>
              <span>
                <strong>Administrar productos</strong>
                <small>Actualiza tu catálogo y disponibilidad</small>
              </span>
            </Link>
            <Link className="quick-action" href="/orders">
              <span className="quick-action-icon">↗</span>
              <span>
                <strong>Revisar pedidos</strong>
                <small>Gestiona estados y repartidores</small>
              </span>
            </Link>
            <Link className="quick-action" href="/settings">
              <span className="quick-action-icon">⚙</span>
              <span>
                <strong>Configurar entregas</strong>
                <small>Ajusta ubicación, tarifa y condiciones</small>
              </span>
            </Link>
          </div>
        </section>
      </div>
    </section>
  );
}
