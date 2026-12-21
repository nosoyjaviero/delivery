"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ApiError, Offer, OfferInput, Product, portalApi } from "@/lib/api";
import { useCurrency } from "@/lib/currency";

const sections = [
  { value: "NEW_OFFERS", label: "Novedades", hint: "Se muestra como oferta nueva" },
  { value: "WEEKLY", label: "Oferta de la semana", hint: "Destacada durante la semana" },
  { value: "LIMITED_TIME", label: "Tiempo limitado", hint: "Para promociones urgentes" },
] as const;

const statusLabels: Record<Offer["status"], string> = {
  live: "Activa",
  scheduled: "Programada",
  expired: "Finalizada",
  paused: "Pausada",
};

const filters = [
  { value: "all", label: "Todas" },
  { value: "live", label: "Activas" },
  { value: "scheduled", label: "Programadas" },
  { value: "ended", label: "Pausadas y finalizadas" },
] as const;

type Form = {
  productId: string;
  variationId: string;
  title: string;
  section: string;
  discountType: "PERCENTAGE" | "FIXED";
  discountValue: string;
  scheduled: boolean;
  startsAt: string;
  endsAt: string;
  isActive: boolean;
};

const emptyForm: Form = {
  productId: "",
  variationId: "",
  title: "",
  section: "NEW_OFFERS",
  discountType: "PERCENTAGE",
  discountValue: "10",
  scheduled: false,
  startsAt: "",
  endsAt: "",
  isActive: true,
};

// Costa Rica no usa horario de verano: UTC-6 todo el año.
const CR_OFFSET_MS = 6 * 60 * 60 * 1000;

function toInput(iso: string | null | undefined) {
  if (!iso) return "";
  return new Date(new Date(iso).getTime() - CR_OFFSET_MS).toISOString().slice(0, 16);
}

function fromInput(value: string) {
  return value ? new Date(`${value}:00-06:00`).toISOString() : null;
}

function addDays(input: string, days: number) {
  const base = new Date(`${input}:00-06:00`).getTime();
  return toInput(new Date(base + days * 24 * 60 * 60 * 1000).toISOString());
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleString("es-CR", {
    timeZone: "America/Costa_Rica",
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function scheduleText(startsAt: string | null, endsAt: string | null) {
  if (startsAt && endsAt) return `Del ${formatDate(startsAt)} al ${formatDate(endsAt)}`;
  if (startsAt) return `Desde el ${formatDate(startsAt)}`;
  if (endsAt) return `Hasta el ${formatDate(endsAt)}`;
  return "Sin fechas: siempre que esté activa";
}

function discountedPrice(price: number, type: string, value: number) {
  if (!Number.isFinite(price) || !Number.isFinite(value)) return price;
  const discounted = type === "PERCENTAGE" ? price * (1 - value / 100) : price - value;
  return Math.max(0, discounted);
}

export default function OffersPage() {
  const { formatCurrency } = useCurrency();
  const [offers, setOffers] = useState<Offer[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<(typeof filters)[number]["value"]>("all");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Offer | null>(null);
  const [form, setForm] = useState<Form>(emptyForm);
  const [search, setSearch] = useState("");
  const dialogRef = useRef<HTMLDialogElement>(null);

  async function refresh() {
    setError("");
    try {
      const [loadedOffers, loadedProducts] = await Promise.all([
        portalApi.offers(),
        portalApi.products(),
      ]);
      setOffers(loadedOffers);
      setProducts(loadedProducts);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "No se pudieron cargar las ofertas.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (formOpen && dialog && !dialog.open) dialog.showModal();
  }, [formOpen]);

  const offeredVariations = useMemo(
    () => new Set(offers.map((offer) => String(offer.variationId))),
    [offers],
  );

  const availableProducts = useMemo(() => {
    const query = search.trim().toLowerCase();
    return products
      .filter((product) => product.isActive)
      .map((product) => ({
        product,
        free: product.variations.filter(
          (variation) => variation.isActive && !offeredVariations.has(String(variation.id)),
        ),
      }))
      .filter(({ product }) => !query || product.title.toLowerCase().includes(query));
  }, [offeredVariations, products, search]);

  const selectedProduct = products.find((product) => String(product.id) === form.productId);
  const variationChoices = editing
    ? selectedProduct?.variations.filter((variation) => String(variation.id) === form.variationId) ?? []
    : availableProducts.find(({ product }) => String(product.id) === form.productId)?.free ?? [];
  const selectedVariation = selectedProduct?.variations.find(
    (variation) => String(variation.id) === form.variationId,
  );
  const basePrice = Number(selectedVariation?.price);
  const discountValue = Number(form.discountValue);
  const newPrice =
    selectedVariation && discountValue > 0
      ? discountedPrice(basePrice, form.discountType, discountValue)
      : null;

  const visibleOffers = offers.filter((offer) => {
    if (filter === "all") return true;
    if (filter === "ended") return offer.status === "paused" || offer.status === "expired";
    return offer.status === filter;
  });
  const counts = {
    all: offers.length,
    live: offers.filter((offer) => offer.status === "live").length,
    scheduled: offers.filter((offer) => offer.status === "scheduled").length,
    ended: offers.filter((offer) => offer.status === "paused" || offer.status === "expired").length,
  };

  function openCreate() {
    setEditing(null);
    setForm(emptyForm);
    setSearch("");
    setFormError("");
    setFormOpen(true);
  }

  function openEdit(offer: Offer) {
    setEditing(offer);
    setForm({
      productId: String(offer.productId),
      variationId: String(offer.variationId),
      title: offer.title,
      section: offer.section,
      discountType: offer.discountType === "FIXED" ? "FIXED" : "PERCENTAGE",
      discountValue: String(Number(offer.discountValue)),
      scheduled: Boolean(offer.startsAt || offer.endsAt),
      startsAt: toInput(offer.startsAt),
      endsAt: toInput(offer.endsAt),
      isActive: offer.isActive,
    });
    setFormError("");
    setFormOpen(true);
  }

  function closeForm() {
    dialogRef.current?.close();
    setFormOpen(false);
    setEditing(null);
    setFormError("");
  }

  function selectProduct(product: Product, free: Product["variations"]) {
    setForm({
      ...form,
      productId: String(product.id),
      variationId: free.length === 1 ? String(free[0].id) : "",
    });
  }

  function setSchedule(scheduled: boolean) {
    setForm({
      ...form,
      scheduled,
      startsAt: scheduled && !form.startsAt ? toInput(new Date().toISOString()) : form.startsAt,
    });
  }

  function setDuration(days: number) {
    const start = form.startsAt || toInput(new Date().toISOString());
    setForm({ ...form, scheduled: true, startsAt: start, endsAt: addDays(start, days) });
  }

  function validate(): string {
    if (!form.variationId) return "Selecciona el producto de la oferta.";
    if (!(discountValue > 0)) return "El descuento debe ser mayor que cero.";
    if (form.discountType === "PERCENTAGE" && discountValue > 100) {
      return "El descuento porcentual no puede superar el 100%.";
    }
    if (form.discountType === "FIXED" && selectedVariation && discountValue >= basePrice) {
      return "El descuento fijo debe ser menor que el precio del producto.";
    }
    if (form.scheduled) {
      if (!form.startsAt && !form.endsAt) return "Indica cuándo empieza o termina la oferta.";
      if (form.startsAt && form.endsAt && form.endsAt <= form.startsAt) {
        return "La fecha de fin debe ser posterior a la de inicio.";
      }
      if (form.endsAt && new Date(`${form.endsAt}:00-06:00`).getTime() <= Date.now()) {
        return "La fecha de fin ya pasó. Elige una fecha futura.";
      }
    }
    return "";
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const problem = validate();
    if (problem) {
      setFormError(problem);
      return;
    }
    setBusy(true);
    setFormError("");
    const input: OfferInput = {
      title: form.title.trim(),
      variationId: form.variationId,
      section: form.section,
      discountType: form.discountType,
      discountValue,
      isActive: form.isActive,
      startsAt: form.scheduled ? fromInput(form.startsAt) : null,
      endsAt: form.scheduled ? fromInput(form.endsAt) : null,
    };
    try {
      if (editing) await portalApi.updateOffer(editing.id, input);
      else await portalApi.createOffer(input);
      closeForm();
      await refresh();
    } catch (caught) {
      setFormError(caught instanceof ApiError ? caught.message : "No se pudo guardar la oferta.");
    } finally {
      setBusy(false);
    }
  }

  async function runAction(action: () => Promise<unknown>, message: string) {
    setBusy(true);
    setError("");
    try {
      await action();
      await refresh();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="offer-page">
      <header className="offer-hero">
        <div>
          <span className="store-kicker">UNA RAZÓN PARA VOLVER</span>
          <h2>Promociones de tu tienda</h2>
          <p>Elige un producto, define el descuento y programa cuándo aparece.</p>
        </div>
        <div className="offer-hero-actions">
          <span className="offer-hero-mark" aria-hidden="true">%</span>
          <button className="button" type="button" onClick={openCreate}>Añadir oferta</button>
        </div>
      </header>

      {error && <p className="error" role="alert">{error}</p>}

      <div className="offer-filters" role="tablist" aria-label="Filtrar ofertas">
        {filters.map((item) => (
          <button
            key={item.value}
            type="button"
            role="tab"
            aria-selected={filter === item.value}
            className={`offer-filter${filter === item.value ? " active" : ""}`}
            onClick={() => setFilter(item.value)}
          >
            {item.label} <span>{counts[item.value]}</span>
          </button>
        ))}
      </div>

      {loading ? (
        <p className="muted">Cargando ofertas…</p>
      ) : visibleOffers.length ? (
        <div className="record-grid">
          {visibleOffers.map((offer) => {
            const product = products.find((item) => String(item.id) === String(offer.productId));
            const variation = product?.variations.find(
              (item) => String(item.id) === String(offer.variationId),
            );
            const price = Number(variation?.price);
            return (
              <article className="record-card offer-record-card" key={offer.id}>
                <div className="record-card-top">
                  <span className="record-card-icon" aria-hidden="true">%</span>
                  <span className={`status status-${offer.status}`}>{statusLabels[offer.status]}</span>
                </div>
                <h3>{offer.title || offer.productName}</h3>
                <dl className="record-card-fields">
                  <div>
                    <dt>Producto</dt>
                    <dd>
                      {offer.productName}
                      {offer.variationName && offer.variationName !== "Regular" ? ` · ${offer.variationName}` : ""}
                    </dd>
                  </div>
                  <div>
                    <dt>Descuento</dt>
                    <dd>
                      {offer.discountType === "FIXED"
                        ? `${formatCurrency(offer.discountValue)} de descuento`
                        : `${Number(offer.discountValue)}% de descuento`}
                    </dd>
                  </div>
                  {variation && (
                    <div>
                      <dt>Precio</dt>
                      <dd>
                        <s className="muted">{formatCurrency(price)}</s>{" "}
                        {formatCurrency(discountedPrice(price, offer.discountType, Number(offer.discountValue)))}
                      </dd>
                    </div>
                  )}
                  <div>
                    <dt>Sección</dt>
                    <dd>{sections.find((item) => item.value === offer.section)?.label ?? offer.section}</dd>
                  </div>
                  <div>
                    <dt>Vigencia</dt>
                    <dd>{scheduleText(offer.startsAt, offer.endsAt)}</dd>
                  </div>
                </dl>
                <div className="actions record-card-actions">
                  <button className="button secondary" disabled={busy} onClick={() => openEdit(offer)}>Editar</button>
                  {offer.status !== "expired" && (
                    <button
                      className="button secondary"
                      disabled={busy}
                      onClick={() => void runAction(
                        () => portalApi.updateOffer(offer.id, { isActive: !offer.isActive }),
                        "No se pudo cambiar el estado de la oferta.",
                      )}
                    >
                      {offer.isActive ? "Pausar" : "Activar"}
                    </button>
                  )}
                  <button
                    className="button danger"
                    disabled={busy}
                    onClick={() => {
                      if (window.confirm("¿Eliminar esta oferta?")) {
                        void runAction(() => portalApi.deleteOffer(offer.id), "No se pudo eliminar la oferta.");
                      }
                    }}
                  >
                    Eliminar
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="catalog-empty card">
          <span aria-hidden="true">%</span>
          <h3>{offers.length ? "No hay ofertas en esta vista" : "Aún no hay ofertas"}</h3>
          <p>Crea una promoción para darle un motivo extra a tus clientes.</p>
        </div>
      )}

      {formOpen && (
        <dialog
          aria-labelledby="offer-modal-title"
          className="offer-modal offer-modal-wide"
          onCancel={(event) => {
            event.preventDefault();
            if (!busy) closeForm();
          }}
          ref={dialogRef}
        >
          <div className="offer-modal-heading">
            <div>
              <span className="store-kicker">PROMOCIONES DE TU TIENDA</span>
              <h3 id="offer-modal-title">{editing ? "Editar oferta" : "Nueva oferta"}</h3>
            </div>
            <button aria-label="Cerrar formulario" className="icon-button" disabled={busy} onClick={closeForm} type="button">×</button>
          </div>
          <form className="offer-form" onSubmit={submit}>
            <fieldset className="offer-step">
              <legend>1. Producto</legend>
              {editing ? (
                <p className="offer-selected">
                  <strong>{editing.productName}</strong>
                  {editing.variationName && editing.variationName !== "Regular" ? ` · ${editing.variationName}` : ""}
                  <span className="muted"> · No se puede cambiar el producto de una oferta existente.</span>
                </p>
              ) : (
                <>
                  <input
                    aria-label="Buscar producto"
                    placeholder="Buscar producto…"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                  <div className="offer-product-list" role="radiogroup" aria-label="Productos">
                    {availableProducts.map(({ product, free }) => {
                      const disabled = free.length === 0;
                      const selected = form.productId === String(product.id);
                      return (
                        <button
                          key={product.id}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          disabled={disabled}
                          className={`offer-product${selected ? " selected" : ""}`}
                          onClick={() => selectProduct(product, free)}
                        >
                          {product.image ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={product.image} alt="" />
                          ) : (
                            <span className="offer-product-placeholder" aria-hidden="true">🍽</span>
                          )}
                          <span>
                            <strong>{product.title}</strong>
                            <small>{disabled ? "Ya tiene oferta" : formatCurrency(product.price)}</small>
                          </span>
                        </button>
                      );
                    })}
                    {!availableProducts.length && <p className="muted">No hay productos activos que coincidan.</p>}
                  </div>
                </>
              )}
              {!editing && variationChoices.length > 1 && (
                <label>Variación
                  <select value={form.variationId} onChange={(e) => setForm({ ...form, variationId: e.target.value })}>
                    <option value="">Selecciona una variación</option>
                    {variationChoices.map((variation) => (
                      <option key={variation.id} value={variation.id}>
                        {variation.title} · {formatCurrency(variation.price)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </fieldset>

            <fieldset className="offer-step">
              <legend>2. Descuento</legend>
              <div className="offer-segmented" role="radiogroup" aria-label="Tipo de descuento">
                {([["PERCENTAGE", "Porcentaje (%)"], ["FIXED", "Monto fijo (₡)"]] as const).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={form.discountType === value}
                    className={form.discountType === value ? "active" : ""}
                    onClick={() => setForm({ ...form, discountType: value })}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <label>{form.discountType === "PERCENTAGE" ? "Porcentaje de descuento" : "Monto a descontar (CRC)"}
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={form.discountValue}
                  onChange={(e) => setForm({ ...form, discountValue: e.target.value })}
                  required
                />
              </label>
              {selectedVariation && newPrice !== null && (
                <p className="offer-preview">
                  Precio para tus clientes: <s>{formatCurrency(basePrice)}</s> <strong>{formatCurrency(newPrice)}</strong>
                </p>
              )}
              <label>Nombre de la promoción (opcional)
                <input
                  maxLength={120}
                  placeholder="Ej. Combo de verano"
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                />
              </label>
              <div className="offer-sections" role="radiogroup" aria-label="Dónde se muestra">
                {sections.map((section) => (
                  <button
                    key={section.value}
                    type="button"
                    role="radio"
                    aria-checked={form.section === section.value}
                    className={`offer-chip${form.section === section.value ? " selected" : ""}`}
                    onClick={() => setForm({ ...form, section: section.value })}
                  >
                    <strong>{section.label}</strong>
                    <small>{section.hint}</small>
                  </button>
                ))}
              </div>
            </fieldset>

            <fieldset className="offer-step">
              <legend>3. ¿Cuándo aparece?</legend>
              <div className="offer-segmented" role="radiogroup" aria-label="Programación">
                <button type="button" role="radio" aria-checked={!form.scheduled} className={!form.scheduled ? "active" : ""} onClick={() => setSchedule(false)}>
                  Siempre que esté activa
                </button>
                <button type="button" role="radio" aria-checked={form.scheduled} className={form.scheduled ? "active" : ""} onClick={() => setSchedule(true)}>
                  Programar fechas
                </button>
              </div>
              {form.scheduled && (
                <>
                  <div className="offer-dates">
                    <label>Empieza
                      <input type="datetime-local" value={form.startsAt} onChange={(e) => setForm({ ...form, startsAt: e.target.value })} />
                    </label>
                    <label>Termina
                      <input type="datetime-local" value={form.endsAt} onChange={(e) => setForm({ ...form, endsAt: e.target.value })} />
                    </label>
                  </div>
                  <div className="offer-durations" aria-label="Duración rápida">
                    <span className="muted">Duración rápida:</span>
                    {[1, 3, 7, 30].map((days) => (
                      <button key={days} type="button" className="offer-chip small" onClick={() => setDuration(days)}>
                        {days === 1 ? "1 día" : `${days} días`}
                      </button>
                    ))}
                  </div>
                  <p className="muted offer-note">
                    {scheduleText(fromInput(form.startsAt), fromInput(form.endsAt))} · hora de Costa Rica
                  </p>
                </>
              )}
              <label className="offer-check">
                <input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} />
                Oferta habilitada (si la desmarcas queda pausada aunque llegue su fecha)
              </label>
            </fieldset>

            {formError && <p className="error offer-form-error" role="alert">{formError}</p>}
            <div className="offer-modal-actions">
              <button type="button" className="button secondary" disabled={busy} onClick={closeForm}>Cancelar</button>
              <button className="button" disabled={busy}>
                {busy ? "Guardando…" : editing ? "Guardar cambios" : "Crear oferta"}
              </button>
            </div>
          </form>
        </dialog>
      )}
    </section>
  );
}
