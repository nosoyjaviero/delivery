"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ApiError, clearToken, getToken, portalApi, PortalUser } from "@/lib/api";
import { useCurrency } from "@/lib/currency";

const links = [
  { href: "/dashboard", label: "Resumen", icon: "dashboard" },
  { href: "/products", label: "Productos", icon: "products" },
  { href: "/offers", label: "Ofertas", icon: "offers" },
  { href: "/orders", label: "Pedidos", icon: "orders" },
  { href: "/riders", label: "Repartidores", icon: "riders" },
  { href: "/settings", label: "Configuración", icon: "settings" },
] as const;

function NavigationIcon({ name }: { name: (typeof links)[number]["icon"] }) {
  const paths = {
    dashboard: (
      <>
        <rect x="3.5" y="3.5" width="7" height="7" rx="1.5" />
        <rect x="13.5" y="3.5" width="7" height="4" rx="1.5" />
        <rect x="13.5" y="10.5" width="7" height="10" rx="1.5" />
        <rect x="3.5" y="13.5" width="7" height="7" rx="1.5" />
      </>
    ),
    products: (
      <>
        <path d="m12 3 8.5 4.5v9L12 21l-8.5-4.5v-9L12 3Z" />
        <path d="m3.8 7.7 8.2 4.4 8.2-4.4M12 12v9" />
      </>
    ),
    offers: (
      <>
        <path d="m4 4 16 16M8 5a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm12 14a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z" />
        <path d="M5 19 19 5" />
      </>
    ),
    orders: (
      <>
        <path d="M7 3.5h8l4 4V20a1 1 0 0 1-1 1H7a2 2 0 0 1-2-2V5.5a2 2 0 0 1 2-2Z" />
        <path d="M15 3.5V8h4M8 12h8M8 16h8" />
      </>
    ),
    riders: (
      <>
        <circle cx="8" cy="17" r="3" />
        <circle cx="18" cy="17" r="3" />
        <path d="M5 17H3V8h10l4 5h4a2 2 0 0 1 2 2v2h-2M11 17h4M8 8l2 5h7" />
      </>
    ),
    settings: (
      <>
        <circle cx="12" cy="12" r="3" />
        <path d="m19.4 15 .1.1 1.3 1-1.4 2.4-1.6-.6a8 8 0 0 1-1.6.9l-.3 1.7h-2.8l-.3-1.7a8 8 0 0 1-1.6-.9l-1.6.6-1.4-2.4 1.3-1a7 7 0 0 1 0-1.9l-1.3-1 1.4-2.4 1.6.6a8 8 0 0 1 1.6-.9l.3-1.7h2.8l.3 1.7a8 8 0 0 1 1.6.9l1.6-.6 1.4 2.4-1.3 1a7 7 0 0 1 0 1.9Z" />
      </>
    ),
  };

  return (
    <svg
      aria-hidden="true"
      className="nav-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {paths[name]}
    </svg>
  );
}

export default function PortalShell({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState<PortalUser | null>(null);
  const [error, setError] = useState("");
  const { currency, rate, rateDate, rateIsStale, rateError, setCurrency } =
    useCurrency();

  useEffect(() => {
    if (!getToken()) {
      router.replace("/login");
      return;
    }

    portalApi
      .session()
      .then((session) => setUser(session.user))
      .catch((caught) => {
        setError(
          caught instanceof ApiError
            ? caught.message
            : "No se pudo validar la sesión.",
        );
        if (caught instanceof ApiError && caught.status === 401) {
          clearToken();
          router.replace("/login");
        }
      });
  }, [router]);

  function logout() {
    clearToken();
    router.replace("/login");
  }

  if (!user && !error) {
    return (
      <main className="auth-shell">
        <div className="session-loading" role="status">
          <span className="loading-spinner" />
          <p>Preparando tu espacio de trabajo…</p>
        </div>
      </main>
    );
  }

  return (
    <div className="portal">
      <aside className="sidebar">
        <Link className="brand" href="/dashboard">
          <span className="brand-mark">E</span>
          <span>
            <strong>ENATEGA</strong>
            <small>PORTAL DE NEGOCIO</small>
          </span>
        </Link>

        <p className="nav-caption">GESTIÓN</p>
        <nav className="nav" aria-label="Navegación principal">
          {links.map(({ href, label, icon }) => (
            <Link
              key={href}
              href={href}
              className={`nav-link${pathname === href ? " active" : ""}`}
              aria-current={pathname === href ? "page" : undefined}
            >
              <NavigationIcon name={icon} />
              <span>{label}</span>
              {pathname === href && <span className="nav-indicator" />}
            </Link>
          ))}
        </nav>

        <div className="sidebar-footer">
          <span className="sidebar-footer-mark">?</span>
          <div>
            <strong>¿Necesitas ayuda?</strong>
            <span>Tu negocio, bajo control.</span>
          </div>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <div className="topbar-title">
            <p className="eyebrow">ESPACIO DE TRABAJO</p>
            <h1>{user?.businessName || "Mi negocio"}</h1>
            <span className="muted">{user?.name || "Administrador"}</span>
          </div>
          <div className="topbar-actions">
            <div className="rate-note" role={rateError ? "alert" : undefined}>
              <span className="rate-dot" />
              <span>
                {rateError ||
                  (rate
                    ? `Tipo de cambio · ₡${rate.toFixed(2)} por USD${rateIsStale ? " · desactualizado" : ""}`
                    : "Consultando tipo de cambio…")}
              </span>
              {rate && rateDate && <time dateTime={rateDate}>{rateDate}</time>}
            </div>
            <label className="currency-control">
              <span>Moneda</span>
              <select
                value={currency}
                onChange={(event) => {
                  const selected = event.target.value;
                  if (selected === "CRC" || selected === "USD") {
                    setCurrency(selected);
                  }
                }}
              >
                <option value="CRC">CRC ₡</option>
                <option value="USD">USD $</option>
              </select>
            </label>
            <div className="account-chip" title={user?.name}>
              <span className="account-avatar">
                {(user?.name || "N").slice(0, 1).toUpperCase()}
              </span>
              <span className="account-name">{user?.name || "Negocio"}</span>
            </div>
            <button className="button logout-button" onClick={logout}>
              Cerrar sesión
            </button>
          </div>
        </header>

        <div className="page-content">
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          {children}
        </div>
      </main>
    </div>
  );
}
