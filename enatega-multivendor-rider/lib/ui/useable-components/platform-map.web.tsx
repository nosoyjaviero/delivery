import React, {
  createContext,
  useContext,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import type { ViewStyle } from "react-native";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type {
  AnimatedLatLng,
  LatLng,
  MapStyleElement,
  MapViewRef,
  RouteInstruction,
} from "./platform-map.types";
import { parseRouteInstructions } from "./route-instructions";

export type { LatLng, MapStyleElement, MapViewRef };

export const MAP_STYLE_LIGHT = "https://tiles.openfreemap.org/styles/liberty";
export const MAP_STYLE_DARK = "https://tiles.openfreemap.org/styles/dark";
export const PROVIDER_DEFAULT = "maplibre";

const MAPS_API_BASE_URL = process.env.EXPO_PUBLIC_MAPS_API_URL?.replace(
  /\/+$/,
  "",
);

const toCssDimension = (
  value: ViewStyle["height"],
  fallback: number | string,
) =>
  typeof value === "number" || typeof value === "string" ? value : fallback;

let mapElementSequence = 0;
const MapContext = createContext<{
  map: maplibregl.Map | null;
  ready: boolean;
} | null>(null);

const getCoordinate = (coordinate?: AnimatedLatLng | null) => {
  if (!coordinate) return null;
  const getValue = (value: AnimatedLatLng["latitude"]) => {
    if (typeof value === "number") return value;
    if ("__getValue" in value && typeof value.__getValue === "function") {
      return (value.__getValue as () => number)();
    }
    return undefined;
  };
  const latitude = getValue(coordinate.latitude);
  const longitude = getValue(coordinate.longitude);
  return Number.isFinite(latitude) && Number.isFinite(longitude)
    ? ([longitude, latitude] as [number, number])
    : null;
};

interface MapViewProps {
  children?: React.ReactNode;
  style?: ViewStyle;
  customMapStyle?: MapStyleElement[];
  initialRegion?: {
    latitude: number;
    longitude: number;
    latitudeDelta: number;
    longitudeDelta: number;
  };
  region?: {
    latitude: number;
    longitude: number;
    latitudeDelta: number;
    longitudeDelta: number;
  };
  mapPadding?: { top: number; right: number; bottom: number; left: number };
  mapStyleUrl?: string;
  onMapReady?: () => void;
  onPress?: (event: {
    nativeEvent: { coordinate: { latitude: number; longitude: number } };
  }) => void;
  onRegionChangeComplete?: (region: {
    latitude: number;
    longitude: number;
    latitudeDelta: number;
    longitudeDelta: number;
  }) => void;
  showsCompass?: boolean;
  zoomEnabled?: boolean;
  scrollEnabled?: boolean;
  rotateEnabled?: boolean;
}

const MapView = React.forwardRef<MapViewRef, MapViewProps>((props, ref) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [map, setMap] = useState<maplibregl.Map | null>(null);
  const [ready, setReady] = useState(false);
  const [mapError, setMapError] = useState(false);
  const initialOptions = useRef({
    region: props.region ?? props.initialRegion,
    mapStyleUrl: props.mapStyleUrl,
    scrollEnabled: props.scrollEnabled,
    zoomEnabled: props.zoomEnabled,
    rotateEnabled: props.rotateEnabled,
    showsCompass: props.showsCompass,
  });
  const propsRef = useRef(props);
  propsRef.current = props;
  const mapStyleUrl = props.mapStyleUrl;
  const regionLatitude = props.region?.latitude;
  const regionLongitude = props.region?.longitude;

  useImperativeHandle(ref, () => ({
    fitToCoordinates: (coordinates, options) => {
      const points = coordinates.flatMap((coordinate) => {
        const point = getCoordinate(coordinate);
        return point ? [point] : [];
      });
      if (points.length < 2 || !mapRef.current) return;
      const bounds = new maplibregl.LngLatBounds();
      points.forEach((point) => bounds.extend(point));
      mapRef.current.fitBounds(bounds, {
        padding: options?.edgePadding ?? props.mapPadding ?? 48,
        duration: options?.animated === false ? 0 : 500,
      });
    },
  }));

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return undefined;
    const options = initialOptions.current;
    const initialRegion = options.region;
    const instance = new maplibregl.Map({
      container: containerRef.current,
      style: options.mapStyleUrl || MAP_STYLE_LIGHT,
      center: initialRegion
        ? [initialRegion.longitude, initialRegion.latitude]
        : [-84.0907, 9.9281],
      zoom: initialRegion?.latitudeDelta
        ? Math.max(
            2,
            Math.min(19, Math.log2(360 / initialRegion.latitudeDelta)),
          )
        : 13,
      attributionControl: false,
      dragPan: options.scrollEnabled ?? true,
      scrollZoom: options.zoomEnabled ?? true,
      dragRotate: options.rotateEnabled ?? false,
    });
    mapRef.current = instance;
    setMap(instance);
    if (options.showsCompass !== false) {
      instance.addControl(new maplibregl.NavigationControl(), "top-right");
    }
    instance.addControl(
      new maplibregl.AttributionControl({
        compact: true,
        customAttribution: "© OpenStreetMap contributors · © OpenMapTiles",
      }),
      "bottom-right",
    );
    instance.on("load", () => {
      setReady(true);
      propsRef.current.onMapReady?.();
    });
    instance.on("error", () => setMapError(true));
    instance.on("click", (event) => {
      propsRef.current.onPress?.({
        nativeEvent: {
          coordinate: {
            latitude: event.lngLat.lat,
            longitude: event.lngLat.lng,
          },
        },
      });
    });
    instance.on("moveend", () => {
      const center = instance.getCenter();
      const bounds = instance.getBounds();
      propsRef.current.onRegionChangeComplete?.({
        latitude: center.lat,
        longitude: center.lng,
        latitudeDelta: Math.abs(bounds.getNorth() - bounds.getSouth()),
        longitudeDelta: Math.abs(bounds.getEast() - bounds.getWest()),
      });
    });

    return () => {
      instance.remove();
      mapRef.current = null;
      setMap(null);
      setReady(false);
    };
  }, []);

  useEffect(() => {
    if (ready && mapStyleUrl && mapRef.current) {
      mapRef.current.setStyle(mapStyleUrl);
    }
  }, [ready, mapStyleUrl]);

  useEffect(() => {
    if (
      ready &&
      typeof regionLatitude === "number" &&
      typeof regionLongitude === "number"
    ) {
      mapRef.current?.setCenter([regionLongitude, regionLatitude]);
    }
  }, [ready, regionLatitude, regionLongitude]);

  return (
    <div
      style={{
        height: toCssDimension(props.style?.height, 360),
        overflow: "hidden",
        position: "relative",
        width: toCssDimension(props.style?.width, "100%"),
      }}
    >
      <div
        ref={containerRef}
        style={{ bottom: 0, left: 0, position: "absolute", right: 0, top: 0 }}
      />
      {mapError && (
        <div
          style={{
            background: "rgba(255,255,255,.92)",
            borderRadius: 8,
            bottom: 12,
            color: "#8f2d13",
            fontSize: 12,
            left: 12,
            padding: 8,
            position: "absolute",
            right: 12,
            textAlign: "center",
          }}
        >
          No se pudo cargar el mapa. Verifica tu conexión a internet.
        </div>
      )}
      <MapContext.Provider value={{ map, ready }}>
        {props.children}
      </MapContext.Provider>
    </div>
  );
});

MapView.displayName = "PlatformMapView";
export default MapView;

interface MarkerProps {
  coordinate: AnimatedLatLng;
  title?: string;
  description?: string;
  children?: React.ReactNode;
  onPress?: () => void;
}

const MarkerComponent = ({
  coordinate,
  title,
  description,
  onPress,
}: MarkerProps) => {
  const context = useContext(MapContext);
  const position = getCoordinate(coordinate);
  const longitude = position?.[0];
  const latitude = position?.[1];
  const id = useRef(`rider-marker-${++mapElementSequence}`).current;

  useEffect(() => {
    if (
      !context?.ready ||
      !context.map ||
      typeof longitude !== "number" ||
      typeof latitude !== "number"
    ) {
      return undefined;
    }
    const element = document.createElement("div");
    element.textContent = title?.trim()?.[0]?.toUpperCase() || "•";
    element.title = title || description || "Delivery location";
    Object.assign(element.style, {
      alignItems: "center",
      background: "#f4511e",
      border: "3px solid #fff",
      borderRadius: "50% 50% 50% 0",
      boxShadow: "0 2px 8px rgba(0,0,0,.35)",
      color: "#fff",
      display: "flex",
      fontFamily: "sans-serif",
      fontSize: "13px",
      fontWeight: "700",
      height: "32px",
      justifyContent: "center",
      transform: "rotate(-45deg)",
      width: "32px",
    });
    const label = document.createElement("span");
    label.textContent = element.textContent;
    Object.assign(label.style, { transform: "rotate(45deg)" });
    element.replaceChildren(label);
    element.addEventListener("click", (event) => {
      event.stopPropagation();
      onPress?.();
    });
    const marker = new maplibregl.Marker({ element, anchor: "bottom" })
      .setLngLat([longitude, latitude])
      .addTo(context.map);
    return () => {
      marker.remove();
    };
  }, [
    context?.map,
    context?.ready,
    id,
    longitude,
    latitude,
    title,
    description,
    onPress,
  ]);

  return null;
};

export const Marker = Object.assign(MarkerComponent, {
  Animated: MarkerComponent,
});

interface MapViewDirectionsProps {
  origin?: LatLng;
  destination?: LatLng;
  vehicleType?: "bicycle" | "motorbike" | "car";
  strokeColor?: string;
  strokeWidth?: number;
  onReady?: (result: {
    distance: number;
    duration: number;
    coordinates: LatLng[];
    roadNames: string[];
    instructions: RouteInstruction[];
  }) => void;
  onError?: (error: Error) => void;
}

export const MapViewDirections = ({
  origin,
  destination,
  vehicleType = "motorbike",
  strokeColor = "#2563eb",
  strokeWidth = 4,
  onReady,
  onError,
}: MapViewDirectionsProps) => {
  const context = useContext(MapContext);
  const startLatitude = origin?.latitude;
  const startLongitude = origin?.longitude;
  const endLatitude = destination?.latitude;
  const endLongitude = destination?.longitude;
  const id = useRef(`rider-route-${++mapElementSequence}`).current;

  useEffect(() => {
    if (!context?.map || !context.ready) return undefined;
    if (
      !Number.isFinite(startLatitude) ||
      !Number.isFinite(startLongitude) ||
      !Number.isFinite(endLatitude) ||
      !Number.isFinite(endLongitude)
    ) {
      return undefined;
    }
    if (!MAPS_API_BASE_URL) {
      onError?.(
        new Error(
          "Set EXPO_PUBLIC_MAPS_API_URL to the Django backend URL to load routes.",
        ),
      );
      return undefined;
    }

    const controller = new AbortController();
    const query = new URLSearchParams({
      startLat: String(startLatitude),
      startLon: String(startLongitude),
      endLat: String(endLatitude),
      endLon: String(endLongitude),
      vehicleType,
    });
    fetch(`${MAPS_API_BASE_URL}/api/maps/route?${query}`, {
      signal: controller.signal,
    })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) {
          throw new Error(payload?.error || "Route service request failed.");
        }
        return payload;
      })
      .then((payload) => {
        const coordinates = payload?.coordinates;
        const distanceMeters = Number(payload?.distanceMeters);
        const durationSeconds = Number(payload?.durationSeconds);
        if (
          !Array.isArray(coordinates) ||
          coordinates.length < 2 ||
          !Number.isFinite(distanceMeters) ||
          distanceMeters < 0 ||
          !Number.isFinite(durationSeconds) ||
          durationSeconds < 0 ||
          !coordinates.every(
            (point) =>
              Array.isArray(point) &&
              point.length >= 2 &&
              Number.isFinite(point[0]) &&
              Number.isFinite(point[1]),
          )
        ) {
          throw new Error("The route service returned invalid coordinates.");
        }

        const sourceId = `${id}-source`;
        const layerId = `${id}-line`;
        context.map?.addSource(sourceId, {
          type: "geojson",
          data: {
            type: "Feature",
            properties: {},
            geometry: { type: "LineString", coordinates },
          },
        });
        context.map?.addLayer({
          id: layerId,
          type: "line",
          source: sourceId,
          layout: {
            "line-cap": "round",
            "line-join": "round",
          },
          paint: {
            "line-color": strokeColor,
            "line-width": strokeWidth,
          },
        });
        onReady?.({
          distance: distanceMeters / 1000,
          duration: durationSeconds / 60,
          coordinates: coordinates.map(([longitude, latitude]) => ({
            latitude,
            longitude,
          })),
          roadNames: Array.isArray(payload?.roadNames)
            ? payload.roadNames.filter(
                (name: unknown): name is string =>
                  typeof name === "string" && name.trim().length > 0,
              )
            : [],
          instructions: parseRouteInstructions(payload?.instructions),
        });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        onError?.(
          error instanceof Error ? error : new Error("Route request failed."),
        );
      });

    return () => {
      controller.abort();
      if (context.map?.getLayer(`${id}-line`)) {
        context.map.removeLayer(`${id}-line`);
      }
      if (context.map?.getSource(`${id}-source`)) {
        context.map.removeSource(`${id}-source`);
      }
    };
  }, [
    context?.map,
    context?.ready,
    startLatitude,
    startLongitude,
    endLatitude,
    endLongitude,
    vehicleType,
    strokeColor,
    strokeWidth,
    id,
    onReady,
    onError,
  ]);

  return null;
};
