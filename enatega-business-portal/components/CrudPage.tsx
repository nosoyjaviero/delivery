"use client";

import { useEffect, useRef, useState } from "react";
import { ApiError } from "@/lib/api";
import { useCurrency } from "@/lib/currency";

export type CrudField = {
  name: string;
  label: string;
  type?: "text" | "number" | "select";
  options?: string[];
  createOnly?: boolean;
  updateOnly?: boolean;
  form?: boolean;
  required?: boolean;
};

type Item = { id: string };

type Props<T extends Item> = {
  title: string;
  fields: CrudField[];
  load: () => Promise<T[]>;
  create: (input: Record<string, string>) => Promise<unknown>;
  update: (id: string, input: Record<string, string>) => Promise<unknown>;
  remove?: (id: string) => Promise<unknown>;
  prepare?: (input: Record<string, string>) => Record<string, string>;
  cardView?: boolean;
};

export default function CrudPage<T extends Item>({
  title,
  fields,
  load,
  create,
  update,
  remove,
  prepare,
  cardView = false,
}: Props<T>) {
  const formFields = fields.filter((field) => field.form !== false);
  const { formatCurrency } = useCurrency();
  const empty = Object.fromEntries(
    formFields.map((field) => [field.name, field.options?.[0] ?? ""]),
  );
  const [items, setItems] = useState<T[]>([]);
  const [form, setForm] = useState<Record<string, string>>(empty);
  const [editing, setEditing] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);

  async function refresh() {
    setError("");
    try {
      setItems(await load());
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : "No se pudieron cargar los datos.",
      );
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (cardView && formOpen && dialog && !dialog.open) dialog.showModal();
  }, [cardView, formOpen]);

  function closeForm() {
    setFormOpen(false);
    setEditing(null);
    setForm(empty);
    setError("");
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const input = prepare ? prepare(form) : form;
      if (editing) await update(editing, input);
      else await create(input);
      setForm(empty);
      setEditing(null);
      setFormOpen(false);
      await refresh();
    } catch (caught) {
      setError(
        caught instanceof ApiError ? caught.message : "No se pudo guardar.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function deleteItem(id: string) {
    setBusy(true);
    setError("");
    try {
      await remove?.(id);
      await refresh();
    } catch (caught) {
      setError(
        caught instanceof ApiError ? caught.message : "No se pudo eliminar.",
      );
    } finally {
      setBusy(false);
    }
  }

  function edit(item: T) {
    setError("");
    setEditing(item.id);
    setForm(
      Object.fromEntries(
        formFields.map((field) => [
          field.name,
          String(
            (item as unknown as Record<string, unknown>)[field.name] ?? "",
          ),
        ]),
      ),
    );
    if (cardView) setFormOpen(true);
  }

  const visibleFormFields = formFields.filter((field) =>
    editing ? !field.createOnly : !field.updateOnly,
  );

  function displayValue(item: T, field: CrudField) {
    const record = item as Record<string, unknown>;
    const value = record[field.name];
    if (
      field.name === "price" ||
      field.name === "deliveryRate" ||
      field.name === "minimumOrder" ||
      (field.name === "discountValue" && record.discountType === "FIXED")
    ) {
      return formatCurrency(
        typeof value === "string" || typeof value === "number"
          ? value
          : undefined,
      );
    }
    return String(value ?? "");
  }

  const formContent = (
    <form className={cardView ? "offer-modal-form" : "card inline-form"} onSubmit={submit}>
      {visibleFormFields.map((field, index) => (
        <label key={field.name}>
          {field.label}
          {field.type === "select" ? (
            <select
              value={form[field.name]}
              onChange={(e) =>
                setForm({ ...form, [field.name]: e.target.value })
              }
            >
              {field.options?.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          ) : (
            <input
              autoFocus={cardView && index === 0}
              step={field.type === "number" ? "any" : undefined}
              type={field.type ?? "text"}
              value={form[field.name]}
              onChange={(e) =>
                setForm({ ...form, [field.name]: e.target.value })
              }
              required={field.required !== false}
            />
          )}
        </label>
      ))}
      {cardView && error && <p className="error offer-form-error" role="alert">{error}</p>}
      <div className={cardView ? "offer-modal-actions" : "actions"}>
        {(editing || cardView) && (
          <button type="button" className="button secondary" disabled={busy} onClick={closeForm}>
            Cancelar
          </button>
        )}
        <button className="button" disabled={busy}>
          {busy ? "Guardando…" : editing ? "Guardar cambios" : "Agregar"}
        </button>
      </div>
    </form>
  );

  return (
    <section className={cardView ? "offer-page" : undefined}>
      {cardView ? (
        <header className="offer-hero">
          <div>
            <span className="store-kicker">UNA RAZÓN PARA VOLVER</span>
            <h2>Promociones de tu tienda</h2>
            <p>
              Crea ofertas especiales y dale a tus clientes algo que celebrar.
            </p>
          </div>
          <div className="offer-hero-actions">
            <span className="offer-hero-mark" aria-hidden="true">%</span>
            <button className="button" type="button" onClick={() => {
              setEditing(null);
              setForm(empty);
              setError("");
              setFormOpen(true);
            }}>Añadir oferta</button>
          </div>
        </header>
      ) : (
        <h2>{title}</h2>
      )}
      {error && (!cardView || !formOpen) && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {cardView ? formOpen && (
        <dialog
          aria-labelledby="offer-modal-title"
          className="offer-modal"
          onCancel={(event) => {
            event.preventDefault();
            if (!busy) closeForm();
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault();
              if (!busy) closeForm();
            }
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
          {formContent}
        </dialog>
      ) : formContent}
      {cardView ? (
        items.length ? (
          <div className="record-grid">
            {items.map((item) => {
              const titleField = fields.find((field) => field.name === "title");
              const active =
                (item as Record<string, unknown>).isActive !== false;
              return (
                <article
                  className="record-card offer-record-card"
                  key={item.id}
                >
                  <div className="record-card-top">
                    <span className="record-card-icon" aria-hidden="true">
                      %
                    </span>
                    <span
                      className={`status ${active ? "status-live" : "status-muted"}`}
                    >
                      {active ? "Activa" : "Pausada"}
                    </span>
                  </div>
                  <h3>
                    {titleField
                      ? displayValue(item, titleField)
                      : `Registro ${item.id}`}
                  </h3>
                  <dl className="record-card-fields">
                    {fields
                      .filter(
                        (field) =>
                          field.name !== "title" && field.name !== "isActive",
                      )
                      .map((field) => (
                        <div key={field.name}>
                          <dt>{field.label}</dt>
                          <dd>{displayValue(item, field) || "—"}</dd>
                        </div>
                      ))}
                  </dl>
                  <div className="actions record-card-actions">
                    <button
                      className="button secondary"
                      disabled={busy}
                      onClick={() => edit(item)}
                    >
                      Editar oferta
                    </button>
                    {remove && (
                      <button
                        className="button danger"
                        disabled={busy}
                        onClick={() => void deleteItem(item.id)}
                      >
                        Eliminar
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="catalog-empty card">
            <span aria-hidden="true">%</span>
            <h3>Aún no hay ofertas</h3>
            <p>Crea una promoción para darle un motivo extra a tus clientes.</p>
          </div>
        )
      ) : (
        <div className="card table-wrap">
          <table>
            <thead>
              <tr>
                {fields.map((field) => (
                  <th key={field.name}>{field.label}</th>
                ))}
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  {fields.map((field) => (
                    <td key={field.name}>{displayValue(item, field)}</td>
                  ))}
                  <td>
                    <div className="actions">
                      <button
                        className="button secondary"
                        disabled={busy}
                        onClick={() => edit(item)}
                      >
                        Editar
                      </button>
                      {remove && (
                        <button
                          className="button danger"
                          disabled={busy}
                          onClick={() => void deleteItem(item.id)}
                        >
                          Eliminar
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {!items.length && (
                <tr>
                  <td colSpan={fields.length + 1} className="muted">
                    No hay registros.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
