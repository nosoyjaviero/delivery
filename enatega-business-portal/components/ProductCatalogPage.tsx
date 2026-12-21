"use client";

import Image from "next/image";
import { FormEvent, useEffect, useMemo, useState } from "react";
import { ApiError, portalApi, Product } from "@/lib/api";
import { useCurrency } from "@/lib/currency";

type ProductDraft = {
  title: string;
  categoryName: string;
  price: string;
  description: string;
  image: string;
  variationName: string;
  isActive: string;
  isOutOfStock: string;
};

const emptyDraft: ProductDraft = {
  title: "",
  categoryName: "",
  price: "",
  description: "",
  image: "",
  variationName: "",
  isActive: "true",
  isOutOfStock: "false",
};

function ProductArtwork({ product }: { product: Product }) {
  const [failed, setFailed] = useState(false);

  if (!product.image || failed) {
    return (
      <div
        className="product-artwork-fallback"
        aria-label="Sin foto de producto"
      >
        <span aria-hidden="true">✦</span>
        <small>{product.categoryName || "Del menú"}</small>
      </div>
    );
  }

  return (
    <Image
      alt={product.title}
      className="product-artwork"
      height={420}
      onError={() => setFailed(true)}
      src={product.image}
      unoptimized
      width={640}
    />
  );
}

export default function ProductCatalogPage() {
  const { formatCurrency } = useCurrency();
  const [products, setProducts] = useState<Product[]>([]);
  const [draft, setDraft] = useState<ProductDraft>(emptyDraft);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const [formOpen, setFormOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function refresh() {
    setError("");
    setLoading(true);
    try {
      setProducts(await portalApi.products());
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : "No se pudo cargar el catálogo.",
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  const categories = useMemo(
    () =>
      [
        ...new Set(
          products.map((product) => product.categoryName).filter(Boolean),
        ),
      ].sort((left, right) => left.localeCompare(right, "es")),
    [products],
  );

  const visibleProducts = useMemo(() => {
    const query = search.trim().toLocaleLowerCase("es");
    return products.filter((product) => {
      const matchesCategory =
        category === "all" || product.categoryName === category;
      const searchable = [
        product.title,
        product.categoryName,
        product.description,
      ]
        .join(" ")
        .toLocaleLowerCase("es");
      return matchesCategory && (!query || searchable.includes(query));
    });
  }, [category, products, search]);

  const availableCount = products.filter(
    (product) => product.isActive && !product.isOutOfStock,
  ).length;
  const outOfStockCount = products.filter(
    (product) => product.isOutOfStock,
  ).length;

  function startCreate() {
    setEditingId(null);
    setDraft(emptyDraft);
    setFormOpen(true);
  }

  function startEdit(product: Product) {
    setEditingId(product.id);
    setDraft({
      ...emptyDraft,
      title: product.title,
      categoryName: product.categoryName,
      price: product.price,
      description: product.description ?? "",
      image: product.image ?? "",
      isActive: String(product.isActive),
      isOutOfStock: String(product.isOutOfStock),
    });
    setFormOpen(true);
  }

  function closeForm() {
    setFormOpen(false);
    setEditingId(null);
    setDraft(emptyDraft);
  }

  async function saveProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");

    try {
      if (editingId) {
        await portalApi.updateProduct(editingId, {
          title: draft.title.trim(),
          description: draft.description.trim(),
          image: draft.image.trim(),
          isActive: draft.isActive === "true",
          isOutOfStock: draft.isOutOfStock === "true",
          price: Number(draft.price),
        });
      } else {
        await portalApi.createProduct({
          title: draft.title.trim(),
          categoryName: draft.categoryName.trim(),
          price: Number(draft.price),
          description: draft.description.trim(),
          image: draft.image.trim(),
          variationName: draft.variationName.trim() || undefined,
        });
      }

      closeForm();
      await refresh();
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : "No se pudo guardar el producto.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function deleteProduct(product: Product) {
    if (
      !window.confirm(
        `¿Eliminar “${product.title}” del catálogo? Esta acción no se puede deshacer.`,
      )
    ) {
      return;
    }

    setBusy(true);
    setError("");
    try {
      await portalApi.deleteProduct(product.id);
      await refresh();
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : "No se pudo eliminar el producto.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function toggleProduct(product: Product) {
    setBusy(true);
    setError("");
    try {
      const updated = await portalApi.updateProduct(product.id, {
        isActive: !product.isActive,
      });
      setProducts((current) =>
        current.map((item) => item.id === updated.id ? updated : item),
      );
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : "No se pudo actualizar la visibilidad del producto.",
      );
    } finally {
      setBusy(false);
    }
  }

  function updateDraft(name: keyof ProductDraft, value: string) {
    setDraft((current) => ({ ...current, [name]: value }));
  }

  return (
    <section className="store-page">
      <header className="store-hero">
        <div className="store-hero-copy">
          <span className="store-kicker">EL SABOR DE TU NEGOCIO</span>
          <h2>Tu tienda, tu menú.</h2>
          <p>Organiza tus productos y deja que cada foto abra el apetito.</p>
        </div>
        <div className="store-hero-art" aria-hidden="true">
          <span className="hero-orbit hero-orbit-one" />
          <span className="hero-orbit hero-orbit-two" />
          <span className="hero-spark">✦</span>
          <span className="hero-bowl">◒</span>
        </div>
        <button className="button store-add-button" onClick={startCreate}>
          <span aria-hidden="true">＋</span> Añadir producto
        </button>
      </header>

      <div className="catalog-stats" aria-label="Resumen del catálogo">
        <article className="catalog-stat">
          <span className="catalog-stat-icon">▦</span>
          <div>
            <span>Productos en tu menú</span>
            <strong>{products.length}</strong>
          </div>
        </article>
        <article className="catalog-stat">
          <span className="catalog-stat-icon mint">✓</span>
          <div>
            <span>Listos para vender</span>
            <strong>{availableCount}</strong>
          </div>
        </article>
        <article className="catalog-stat">
          <span className="catalog-stat-icon peach">!</span>
          <div>
            <span>Agotados</span>
            <strong>{outOfStockCount}</strong>
          </div>
        </article>
        <article className="catalog-stat">
          <span className="catalog-stat-icon lilac">✦</span>
          <div>
            <span>Categorías</span>
            <strong>{categories.length}</strong>
          </div>
        </article>
      </div>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      {formOpen && (
        <form className="product-editor card" onSubmit={saveProduct}>
          <div className="product-editor-heading">
            <div>
              <span className="store-kicker">
                {editingId ? "ACTUALIZA TU MENÚ" : "NUEVA CREACIÓN"}
              </span>
              <h3>{editingId ? "Editar producto" : "Agregar a la tienda"}</h3>
            </div>
            <button
              aria-label="Cerrar formulario"
              className="icon-button"
              onClick={closeForm}
              type="button"
            >
              ×
            </button>
          </div>

          <div className="product-editor-grid">
            <label>
              Nombre del producto
              <input
                autoFocus
                maxLength={120}
                onChange={(event) => updateDraft("title", event.target.value)}
                placeholder="Ej. Falafel Tmeer especial"
                required
                value={draft.title}
              />
            </label>
            {!editingId && (
              <label>
                Categoría
                <input
                  maxLength={80}
                  onChange={(event) =>
                    updateDraft("categoryName", event.target.value)
                  }
                  placeholder="Ej. Hamburguesas"
                  required
                  value={draft.categoryName}
                />
              </label>
            )}
            <label>
              Precio
              <input
                min="0"
                onChange={(event) => updateDraft("price", event.target.value)}
                placeholder="0.00"
                required
                step="0.01"
                type="number"
                value={draft.price}
              />
            </label>
            {!editingId && (
              <label>
                Nombre de presentación{" "}
                <span className="optional-label">opcional</span>
                <input
                  maxLength={80}
                  onChange={(event) =>
                    updateDraft("variationName", event.target.value)
                  }
                  placeholder="Ej. Porción individual"
                  value={draft.variationName}
                />
              </label>
            )}
            <label className="product-editor-wide">
              Descripción
              <textarea
                maxLength={500}
                onChange={(event) =>
                  updateDraft("description", event.target.value)
                }
                placeholder="Cuenta qué hace especial este producto…"
                rows={3}
                value={draft.description}
              />
            </label>
            <label className="product-editor-wide">
              Foto del producto · URL
              <input
                onChange={(event) => updateDraft("image", event.target.value)}
                placeholder="https://..."
                type="url"
                value={draft.image}
              />
            </label>
            {editingId && (
              <>
                <label>
                  Visibilidad
                  <select
                    onChange={(event) =>
                      updateDraft("isActive", event.target.value)
                    }
                    value={draft.isActive}
                  >
                    <option value="true">Visible en la tienda</option>
                    <option value="false">Oculto</option>
                  </select>
                </label>
                <label>
                  Inventario
                  <select
                    onChange={(event) =>
                      updateDraft("isOutOfStock", event.target.value)
                    }
                    value={draft.isOutOfStock}
                  >
                    <option value="false">Disponible</option>
                    <option value="true">Agotado</option>
                  </select>
                </label>
              </>
            )}
          </div>

          <div className="product-editor-actions">
            <button
              className="button secondary"
              onClick={closeForm}
              type="button"
            >
              Cancelar
            </button>
            <button className="button" disabled={busy} type="submit">
              {busy
                ? "Guardando…"
                : editingId
                  ? "Guardar cambios"
                  : "Publicar producto"}
            </button>
          </div>
        </form>
      )}

      <div className="catalog-toolbar">
        <div>
          <span className="store-kicker">HECHO PARA ANTOJARSE</span>
          <h3>Tu menú</h3>
          <p>
            {visibleProducts.length}{" "}
            {visibleProducts.length === 1 ? "producto" : "productos"}
            {search || category !== "all" ? " encontrados" : ""}
          </p>
        </div>
        <div className="catalog-filters">
          <label className="catalog-search">
            <span aria-hidden="true">⌕</span>
            <input
              aria-label="Buscar productos"
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar en tu menú"
              type="search"
              value={search}
            />
          </label>
          <label className="catalog-category">
            <span className="sr-only">Filtrar por categoría</span>
            <select
              onChange={(event) => setCategory(event.target.value)}
              value={category}
            >
              <option value="all">Todas las categorías</option>
              {categories.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {loading ? (
        <div className="product-grid" aria-label="Cargando productos">
          {[0, 1, 2, 3].map((item) => (
            <div className="product-skeleton" key={item} />
          ))}
        </div>
      ) : visibleProducts.length ? (
        <div className="product-grid">
          {visibleProducts.map((product) => (
            <article className="product-card" key={product.id}>
              <div className="product-photo-wrap">
                <ProductArtwork key={product.image} product={product} />
                <span
                  className={`product-state ${
                    !product.isActive
                      ? "hidden-product"
                      : product.isOutOfStock
                        ? "out-of-stock"
                        : "available"
                  }`}
                >
                  {!product.isActive
                    ? "Oculto"
                    : product.isOutOfStock
                      ? "Agotado"
                      : "Disponible"}
                </span>
                <span className="product-category">
                  {product.categoryName || "Sin categoría"}
                </span>
              </div>
              <div className="product-card-body">
                <div className="product-card-title-row">
                  <h4>{product.title}</h4>
                  <strong className="product-price">
                    {formatCurrency(product.price)}
                  </strong>
                </div>
                <p className="product-description">
                  {product.description || "Un favorito de la casa."}
                </p>
                <div className="product-card-meta">
                  <span>
                    {product.variations?.length ?? 0}{" "}
                    {(product.variations?.length ?? 0) === 1
                      ? "presentación"
                      : "presentaciones"}
                  </span>
                  {product.variations?.length > 0 && (
                    <details className="variation-details">
                      <summary>Ver opciones</summary>
                      <ul>
                        {product.variations.map((variation) => (
                          <li key={variation.id}>
                            <span>{variation.title}</span>
                            <strong>{formatCurrency(variation.price)}</strong>
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                </div>
                <div className="product-card-actions">
                  <button
                    className="button secondary"
                    disabled={busy}
                    onClick={() => startEdit(product)}
                    type="button"
                  >
                    Editar producto
                  </button>
                  <button
                    aria-label={`Eliminar ${product.title}`}
                    className="icon-button delete-icon-button"
                    disabled={busy}
                    onClick={() => void deleteProduct(product)}
                    type="button"
                  >
                    ×
                  </button>
                </div>
                <div className="product-visibility">
                  <span>{product.isActive ? "Producto activo" : "Producto inactivo"}</span>
                  <button
                    aria-checked={product.isActive}
                    aria-label={`Visibilidad de ${product.title}`}
                    className="visibility-switch"
                    disabled={busy || formOpen}
                    onClick={() => void toggleProduct(product)}
                    role="switch"
                    type="button"
                  >
                    <span />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="catalog-empty card">
          <span aria-hidden="true">✦</span>
          <h3>
            {products.length
              ? "No encontramos ese antojo"
              : "Tu tienda empieza aquí"}
          </h3>
          <p>
            {products.length
              ? "Prueba con otro nombre o categoría."
              : "Agrega tu primer producto y empieza a armar un menú irresistible."}
          </p>
          {!products.length && (
            <button className="button" onClick={startCreate} type="button">
              Añadir primer producto
            </button>
          )}
        </div>
      )}
    </section>
  );
}
