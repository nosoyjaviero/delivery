"use client";

import { useEffect, useRef, useState } from "react";
import PickupMap, { PickupPoint } from "@/components/PickupMap";
import {
  ApiError,
  OpeningTime,
  PickupLocation,
  SettingsResponse,
  SettingsUpdate,
  portalApi,
} from "@/lib/api";

const days = [
  ["MON", "Monday", "Lunes"],
  ["TUE", "Tuesday", "Martes"],
  ["WED", "Wednesday", "Miércoles"],
  ["THU", "Thursday", "Jueves"],
  ["FRI", "Friday", "Viernes"],
  ["SAT", "Saturday", "Sábado"],
  ["SUN", "Sunday", "Domingo"],
] as const;

type Schedule = Array<{ day: string; slots: Array<{ start: string; end: string }> }>;

function readSchedule(value: OpeningTime[] | undefined): Schedule {
  const schedule: Schedule = days.map(([day]) => ({ day, slots: [] }));
  const seen = new Set<string>();
  for (const entry of value ?? []) {
    const match = days.find(([code, full]) =>
      [code.toLowerCase(), full.toLowerCase()].includes(entry.day?.trim().toLowerCase()),
    );
    if (!match || seen.has(match[0]) || !Array.isArray(entry.times)) {
      throw new Error("El horario guardado tiene días inválidos o repetidos.");
    }
    seen.add(match[0]);
    const target = schedule.find((item) => item.day === match[0])!;
    target.slots = entry.times.map((slot) => {
      const readTime = (time: string[]) => {
        if (!Array.isArray(time) || time.length !== 2 ||
            !time.every((part) => typeof part === "string" && /^\d{1,2}$/.test(part)) ||
            Number(time[0]) > 23 || Number(time[1]) > 59) {
          throw new Error("El horario guardado contiene una hora inválida.");
        }
        return `${time[0].padStart(2, "0")}:${time[1].padStart(2, "0")}`;
      };
      return { start: readTime(slot.startTime), end: readTime(slot.endTime) };
    });
  }
  return schedule;
}

const empty: SettingsResponse = {
  settings: {
    businessName: "",
    mode: "SINGLE",
    deliveryZoneId: null,
    deliveryZoneName: "",
    deliverySettings: {},
    deliveryRate: "0",
    pickupLocation: null,
  },
  zones: [],
};

export default function SettingsPage() {
  const [data, setData] = useState(empty);
  const [deliveryRateText, setDeliveryRateText] = useState("0");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [schedule, setSchedule] = useState<Schedule | null>(null);
  const [scheduleError, setScheduleError] = useState("");
  const [saved, setSaved] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const [pickupAddress, setPickupAddress] = useState("");
  const [pickupLatitude, setPickupLatitude] = useState("");
  const [pickupLongitude, setPickupLongitude] = useState("");
  const [pickupChanged, setPickupChanged] = useState(false);
  const [placeQuery, setPlaceQuery] = useState("");
  const [places, setPlaces] = useState<Array<{ label: string; latitude: number; longitude: number }>>([]);
  const [searchingPlaces, setSearchingPlaces] = useState(false);
  const [placeError, setPlaceError] = useState("");
  const [pickupError, setPickupError] = useState("");
  const [pickupMessage, setPickupMessage] = useState("");
  const [savingPickup, setSavingPickup] = useState(false);
  const [locating, setLocating] = useState(false);
  const locationRequest = useRef(0);
  const pickupRevision = useRef(0);
  const autoLocationStarted = useRef(false);
  const mounted = useRef(false);

  const latitude = Number(pickupLatitude);
  const longitude = Number(pickupLongitude);
  const pickupPoint: PickupPoint | null =
    pickupLatitude.trim() && pickupLongitude.trim() &&
    Number.isFinite(latitude) && Number.isFinite(longitude) &&
    Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180 &&
    (latitude !== 0 || longitude !== 0)
      ? { latitude, longitude }
      : null;

  function setPickupPoint(point: PickupPoint) {
    pickupRevision.current += 1;
    setPickupLatitude(String(Number(point.latitude.toFixed(6))));
    setPickupLongitude(String(Number(point.longitude.toFixed(6))));
    setPickupChanged(true);
    setSaved(false);
    setPickupMessage("");
  }

  function locatePickup() {
    const requestId = ++locationRequest.current;
    const revision = pickupRevision.current;
    setPickupError("");
    setPickupMessage("");
    if (!window.isSecureContext || !navigator.geolocation) {
      setPickupError("La ubicación requiere HTTPS o localhost y un navegador compatible.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (!mounted.current || requestId !== locationRequest.current) return;
        setLocating(false);
        if (revision !== pickupRevision.current) return;
        const point = { latitude: coords.latitude, longitude: coords.longitude };
        if (!Number.isFinite(point.latitude) || !Number.isFinite(point.longitude) ||
            Math.abs(point.latitude) > 90 || Math.abs(point.longitude) > 180 ||
            (point.latitude === 0 && point.longitude === 0)) {
          setPickupError("El dispositivo no devolvió una ubicación válida.");
          return;
        }
        setPickupPoint(point);
        setPickupMessage("Ubicación detectada. Confirma la dirección y guarda la ubicación.");
      },
      (error) => {
        if (!mounted.current || requestId !== locationRequest.current) return;
        setLocating(false);
        if (revision !== pickupRevision.current) return;
        setPickupError(error.code === 1
          ? "Permite el acceso a la ubicación en el navegador para usarla."
          : error.code === 3
            ? "No se pudo obtener la ubicación a tiempo. Inténtalo de nuevo o selecciona el mapa."
            : "No se pudo obtener la ubicación. Inténtalo de nuevo o selecciona el mapa.");
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  }

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      locationRequest.current += 1;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    portalApi.settings()
      .then((response) => {
        if (cancelled) return;
        setData(response);
        setDeliveryRateText(String(response.settings.deliveryRate ?? "0"));
        setPickupAddress(response.settings.pickupLocation?.address ?? "");
        setPickupLatitude(response.settings.pickupLocation ? String(response.settings.pickupLocation.latitude) : "");
        setPickupLongitude(response.settings.pickupLocation ? String(response.settings.pickupLocation.longitude) : "");
        if (response.settings.mode === "MULTI" && response.settings.hasRestaurant) {
          try {
            setSchedule(readSchedule(response.settings.openingTimes));
          } catch (caught) {
            setScheduleError(caught instanceof Error ? caught.message : "No se pudo leer el horario.");
          }
        }
        setLoaded(true);
        if (!response.settings.pickupLocation && !autoLocationStarted.current) {
          autoLocationStarted.current = true;
          locatePickup();
        }
      })
      .catch((caught) => {
        if (!cancelled) setError(caught instanceof ApiError ? caught.message : "No se pudo cargar la configuración.");
      });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (loaded && window.location.hash === "#pickup-location") {
      document.getElementById("pickup-location")?.scrollIntoView({ block: "center" });
    }
  }, [loaded]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    locationRequest.current += 1;
    setLocating(false);
    setBusy(true);
    setError("");
    setSaved(false);
    try {
      if (data.settings.mode === "MULTI" && !schedule) {
        throw new Error("Corrige el horario guardado antes de guardar la configuración.");
      }
      const update: SettingsUpdate = {
        businessName: data.settings.businessName,
        deliveryRate: deliveryRateText,
      };
      if (pickupChanged) {
        if (!pickupPoint || !pickupAddress.trim()) {
          throw new Error("Indica la dirección y selecciona una ubicación de recogida válida.");
        }
        update.pickupLocation = { address: pickupAddress.trim(), ...pickupPoint };
      }
      if (data.settings.mode === "MULTI") {
        update.minimumOrder = data.settings.minimumOrder;
        update.deliveryTime = data.settings.deliveryTime;
        update.freeDelivery = data.settings.freeDelivery;
        update.openingTimes = schedule!.map(({ day, slots }) => ({
          day,
          times: slots.map(({ start, end }) => ({
            startTime: start.split(":"),
            endTime: end.split(":"),
          })),
        }));
      }
      const response = await portalApi.updateSettings(update);
      if (update.pickupLocation) {
        const confirmed = await portalApi.settings();
        assertPickupSaved(confirmed.settings.pickupLocation, update.pickupLocation);
        response.settings = confirmed.settings;
      }
      setData({ settings: response.settings, zones: data.zones });
      setDeliveryRateText(String(response.settings.deliveryRate ?? "0"));
      setPickupAddress(response.settings.pickupLocation?.address ?? "");
      setPickupLatitude(response.settings.pickupLocation ? String(response.settings.pickupLocation.latitude) : "");
      setPickupLongitude(response.settings.pickupLocation ? String(response.settings.pickupLocation.longitude) : "");
      setPickupChanged(false);
      setSaved(true);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "No se pudo guardar la configuración.");
    } finally {
      setBusy(false);
    }
  }

  function assertPickupSaved(actual: PickupLocation | null | undefined, expected: PickupLocation) {
    if (!actual || actual.address !== expected.address ||
        Math.abs(actual.latitude - expected.latitude) > 0.0000001 ||
        Math.abs(actual.longitude - expected.longitude) > 0.0000001 ||
        !Number.isFinite(actual.latitude) || !Number.isFinite(actual.longitude)) {
      throw new Error("No se pudo confirmar la ubicación guardada. Comprueba la conexión y reinicia el backend.");
    }
  }

  async function savePickup() {
    setPickupError("");
    setPickupMessage("");
    if (!pickupPoint || !pickupAddress.trim()) {
      setPickupError("Indica la dirección y selecciona una ubicación válida antes de guardar.");
      return;
    }
    const pickup = { address: pickupAddress.trim(), ...pickupPoint };
    locationRequest.current += 1;
    setLocating(false);
    setSavingPickup(true);
    try {
      await portalApi.updatePickupLocation(pickup);
      const confirmed = await portalApi.settings();
      assertPickupSaved(confirmed.settings.pickupLocation, pickup);
      setData((current) => ({ ...current, settings: {
        ...current.settings,
        pickupLocation: confirmed.settings.pickupLocation,
      } }));
      setPickupAddress(pickup.address);
      setPickupChanged(false);
      setPickupMessage("Ubicación guardada y verificada.");
    } catch (caught) {
      setPickupError(caught instanceof Error ? caught.message : "No se pudo guardar la ubicación.");
    } finally {
      setSavingPickup(false);
    }
  }

  async function searchPlaces() {
    if (placeQuery.trim().length < 3) {
      setPlaceError("Escribe al menos tres caracteres para buscar.");
      return;
    }
    setSearchingPlaces(true);
    setPlaceError("");
    setPlaces([]);
    try {
      const response = await portalApi.searchPlaces(placeQuery.trim());
      setPlaces(response.results);
      if (!response.results.length) setPlaceError("No se encontraron lugares. Puedes seleccionar el mapa o escribir las coordenadas.");
    } catch (caught) {
      setPlaceError(caught instanceof Error ? caught.message : "No se pudo buscar la dirección.");
    } finally {
      setSearchingPlaces(false);
    }
  }

  function updateSlot(day: string, index: number, field: "start" | "end", value: string) {
    setSchedule((current) => current?.map((item) => item.day === day
      ? { ...item, slots: item.slots.map((slot, i) => i === index ? { ...slot, [field]: value } : slot) }
      : item) ?? null);
    setSaved(false);
  }

  async function changeStatus(action: "open" | "close" | "schedule") {
    setBusy(true);
    setError("");
    setStatusMessage("");
    try {
      const { settings } = await portalApi.setRestaurantStatus(action);
      setData((current) => ({ ...current, settings: {
        ...current.settings,
        isAvailable: settings.isAvailable,
        isActive: settings.isActive,
        isOpen: settings.isOpen,
        openingOverride: settings.openingOverride,
        openingOverrideUntil: settings.openingOverrideUntil,
      } }));
      setStatusMessage("Estado actualizado.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "No se pudo actualizar el estado.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      <h2>Configuración del negocio</h2>
      <p className="muted">Los importes se guardan en colones (CRC). El selector superior cambia solo la moneda mostrada; no modifica los pedidos ni sus precios.</p>
      {error && <p className="error" role="alert">{error}</p>}
      {saved && <p role="status">Configuración guardada.</p>}
      {!loaded && !error && <p>Cargando configuración…</p>}
      {loaded && data.settings.mode === "MULTI" && data.settings.hasRestaurant && (
        <div className="card">
          <h3>Estado del restaurante</h3>
          <p>Estado al consultar: <strong>{data.settings.isOpen ? "Abierto" : "Cerrado"}</strong></p>
          <p className="muted">
            {data.settings.openingOverride == null || (data.settings.openingOverrideUntil && Date.parse(data.settings.openingOverrideUntil) <= Date.now())
              ? "Siguiendo el horario."
              : data.settings.openingOverrideUntil
                ? `Cambio manual hasta ${new Date(data.settings.openingOverrideUntil).toLocaleString("es-CR", { timeZone: "America/Costa_Rica", dateStyle: "medium", timeStyle: "short" })} (hora de Costa Rica).`
                : "Cambio manual sin vencimiento; usa Seguir horario para terminarlo."}
          </p>
          {statusMessage && <p role="status">{statusMessage}</p>}
          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
            <button type="button" className="button" disabled={busy || data.settings.isActive === false} onClick={() => void changeStatus("open")}>Abrir ahora</button>
            <button type="button" className="button" disabled={busy} onClick={() => void changeStatus("close")}>Cerrar ahora</button>
            <button type="button" className="button" disabled={busy} onClick={() => void changeStatus("schedule")}>Seguir horario</button>
          </div>
          <p className="muted">El cambio manual dura hasta el próximo cambio del horario. No modifica los pedidos existentes.</p>
        </div>
      )}
      {loaded &&
      <form className="card form" onSubmit={submit} onChange={() => setSaved(false)}>
        <label>Nombre del negocio
          <input value={data.settings.businessName} onChange={(e) => setData({ ...data, settings: { ...data.settings, businessName: e.target.value } })} required />
        </label>
        <label>Modo
          <input value={data.settings.mode} readOnly />
        </label>
        <fieldset id="pickup-location" disabled={busy || savingPickup}>
          <legend>Ubicación de recogida</legend>
          <p className="muted">Busca tu negocio o selecciona su ubicación en el mapa. El repartidor usará este punto para llegar a recoger el pedido.</p>
          <button type="button" className="button" disabled={locating} onClick={locatePickup}>
            {locating ? "Detectando ubicación…" : "Usar mi ubicación actual"}
          </button>
          {pickupError && <p className="error" role="alert">{pickupError}</p>}
          {pickupMessage && <p role="status">{pickupMessage}</p>}
          <label>Buscar lugar
            <input value={placeQuery} onChange={(e) => setPlaceQuery(e.target.value)} placeholder="Nombre o dirección del negocio" />
          </label>
          <button type="button" className="button" disabled={searchingPlaces} onClick={() => void searchPlaces()}>
            {searchingPlaces ? "Buscando…" : "Buscar dirección"}
          </button>
          {placeError && <p className="error" role="status">{placeError}</p>}
          {places.length > 0 && (
            <ul>
              {places.map((place, index) => (
                <li key={`${place.latitude}-${place.longitude}-${index}`}>
                  <button type="button" onClick={() => {
                    setPickupAddress(place.label);
                    setPickupPoint(place);
                    setPlaces([]);
                  }}>{place.label}</button>
                </li>
              ))}
            </ul>
          )}
          <PickupMap point={pickupPoint} onChange={(point) => {
            if (!busy && !savingPickup) setPickupPoint(point);
          }} />
          <label>Dirección para el repartidor
            <input maxLength={255} value={pickupAddress} onChange={(e) => {
              pickupRevision.current += 1;
              setPickupAddress(e.target.value);
              setPickupChanged(true);
              setPickupMessage("");
            }} placeholder="Dirección y señas del punto de recogida" />
          </label>
          <label>Latitud
            <input type="number" step="any" min="-90" max="90" value={pickupLatitude} onChange={(e) => {
              pickupRevision.current += 1;
              setPickupLatitude(e.target.value);
              setPickupChanged(true);
              setPickupMessage("");
            }} />
          </label>
          <label>Longitud
            <input type="number" step="any" min="-180" max="180" value={pickupLongitude} onChange={(e) => {
              pickupRevision.current += 1;
              setPickupLongitude(e.target.value);
              setPickupChanged(true);
              setPickupMessage("");
            }} />
          </label>
          {!pickupPoint && <p className="muted">Todavía no hay una ubicación de recogida seleccionada.</p>}
          <button type="button" className="button" onClick={() => void savePickup()}>
            {savingPickup ? "Guardando ubicación…" : "Guardar ubicación"}
          </button>
        </fieldset>
        <label>Tarifa de entrega (CRC)
          <input type="number" min="0" step="0.01" value={deliveryRateText} onChange={(e) => setDeliveryRateText(e.target.value)} required />
        </label>
        {data.settings.mode === "MULTI" && (
          <>
            {!data.settings.hasRestaurant && <p className="error" role="alert">Este negocio no tiene un restaurante asociado. Solicita ayuda al administrador.</p>}
            <label>Pedido mínimo (CRC)
              <input type="number" min="0" step="0.01" value={data.settings.minimumOrder ?? ""} onChange={(e) => setData({ ...data, settings: { ...data.settings, minimumOrder: e.target.value } })} />
            </label>
            <label>Tiempo de entrega (minutos)
              <input type="number" min="5" max="240" value={data.settings.deliveryTime ?? 30} onChange={(e) => setData({ ...data, settings: { ...data.settings, deliveryTime: Number(e.target.value) } })} />
            </label>
            <label>Entrega gratis
              <select value={String(data.settings.freeDelivery ?? false)} onChange={(e) => setData({ ...data, settings: { ...data.settings, freeDelivery: e.target.value === "true" } })}>
                <option value="false">No</option>
                <option value="true">Sí</option>
              </select>
            </label>
            {data.settings.isActive === false && <p className="error" role="alert">Este restaurante está desactivado por la administración. Contacta al administrador para activarlo.</p>}
            <fieldset>
              <legend>Horario de atención</legend>
              <p className="muted">Hora de Costa Rica. Un día sin intervalos no inicia atención. Si el cierre es anterior a la apertura, termina al día siguiente. La apertura y el cierre deben ser diferentes. Cambiar el horario cancela el estado manual.</p>
              {scheduleError && <p className="error" role="alert">{scheduleError} El horario no se modificará; solicita ayuda al administrador.</p>}
              {schedule?.map(({ day, slots }) => (
                <div key={day} style={{ marginBottom: "1rem" }}>
                  <strong>{days.find(([code]) => code === day)?.[2]}</strong>
                  {slots.length === 0 && <span className="muted"> · Cerrado</span>}
                  {slots.map((slot, index) => (
                    <div key={index} style={{ display: "flex", flexWrap: "wrap", alignItems: "end", gap: "0.5rem", marginTop: "0.5rem" }}>
                      <label>Apertura
                        <input type="time" required value={slot.start} onChange={(e) => updateSlot(day, index, "start", e.target.value)} />
                      </label>
                      <label>Cierre
                        <input type="time" required value={slot.end} onChange={(e) => updateSlot(day, index, "end", e.target.value)} />
                      </label>
                      <button type="button" className="button" onClick={() => {
                        setSchedule((current) => current?.map((item) => item.day === day ? { ...item, slots: item.slots.filter((_, i) => i !== index) } : item) ?? null);
                        setSaved(false);
                      }}>Quitar</button>
                    </div>
                  ))}
                  <button type="button" className="button" style={{ marginTop: "0.5rem" }} onClick={() => {
                    setSchedule((current) => current?.map((item) => item.day === day ? { ...item, slots: [...item.slots, { start: "09:00", end: "21:00" }] } : item) ?? null);
                    setSaved(false);
                  }}>Añadir horario</button>
                </div>
              ))}
            </fieldset>
          </>
        )}
        <button className="button" disabled={busy || savingPickup || (data.settings.mode === "MULTI" && !schedule)}>Guardar configuración</button>
      </form>}
    </section>
  );
}
