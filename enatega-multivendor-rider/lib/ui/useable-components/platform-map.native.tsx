import React, { useEffect, useImperativeHandle, useRef, useState } from "react";
import { StyleSheet, Text, View, type ViewProps } from "react-native";
import {
  Camera,
  LineLayer,
  MapView as NativeMapLibre,
  PointAnnotation,
  ShapeSource,
  UserLocation,
} from "@maplibre/maplibre-react-native";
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

let mapElementSequence = 0;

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

const regionZoom = (region?: MapViewProps["initialRegion"]) => {
  const delta = Math.max(
    region?.latitudeDelta ?? 0.1,
    region?.longitudeDelta ?? 0.1,
  );
  return Math.max(2, Math.min(19, Math.log2(360 / delta)));
};

const toLineFeature = (coordinates: number[][]) => ({
  type: "Feature" as const,
  properties: {},
  geometry: { type: "LineString" as const, coordinates },
});

interface MapRegion {
  latitude: number;
  longitude: number;
  latitudeDelta: number;
  longitudeDelta: number;
}

interface MapViewProps extends ViewProps {
  children?: React.ReactNode;
  customMapStyle?: MapStyleElement[];
  initialRegion?: MapRegion;
  region?: MapRegion;
  mapPadding?: { top: number; right: number; bottom: number; left: number };
  mapStyleUrl?: string;
  onMapReady?: () => void;
  showsUserLocation?: boolean;
  showsCompass?: boolean;
  zoomEnabled?: boolean;
  scrollEnabled?: boolean;
  rotateEnabled?: boolean;
}

const MarkerComponent = ({
  coordinate,
  title,
  description,
  children,
  onPress,
}: {
  coordinate: AnimatedLatLng;
  title?: string;
  description?: string;
  children?: React.ReactNode;
  onPress?: () => void;
}) => {
  const id = useRef(`rider-marker-${++mapElementSequence}`).current;
  const [position, setPosition] = useState(() => getCoordinate(coordinate));

  useEffect(() => {
    const latitude = coordinate.latitude as unknown as {
      addListener?: (listener: (state: { value: number }) => void) => string;
      removeListener?: (id: string) => void;
    };
    const longitude = coordinate.longitude as unknown as {
      addListener?: (listener: (state: { value: number }) => void) => string;
      removeListener?: (id: string) => void;
    };
    const updatePosition = () => setPosition(getCoordinate(coordinate));
    const latitudeListener = latitude.addListener?.(updatePosition);
    const longitudeListener = longitude.addListener?.(updatePosition);
    updatePosition();
    return () => {
      if (latitudeListener) latitude.removeListener?.(latitudeListener);
      if (longitudeListener) longitude.removeListener?.(longitudeListener);
    };
  }, [coordinate]);

  if (!position) return null;

  return (
    <PointAnnotation
      id={id}
      coordinate={position}
      title={title}
      snippet={description}
      anchor={{ x: 0.5, y: 1 }}
      onSelected={onPress}
    >
      {React.isValidElement(children) ? (
        children
      ) : (
        <View style={styles.defaultMarker} />
      )}
    </PointAnnotation>
  );
};

const Marker = Object.assign(MarkerComponent, { Animated: MarkerComponent });

interface RoutePoint {
  latitude: number;
  longitude: number;
}

interface MapViewDirectionsProps {
  origin?: RoutePoint;
  destination?: RoutePoint;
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

const MapViewDirections = ({
  origin,
  destination,
  vehicleType = "motorbike",
  strokeColor = "#2563eb",
  strokeWidth = 4,
  onReady,
  onError,
}: MapViewDirectionsProps) => {
  const [coordinates, setCoordinates] = useState<number[][] | null>(null);
  const id = useRef(`rider-route-${++mapElementSequence}`).current;
  const startLatitude = origin?.latitude;
  const startLongitude = origin?.longitude;
  const endLatitude = destination?.latitude;
  const endLongitude = destination?.longitude;

  useEffect(() => {
    setCoordinates(null);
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
        const routeCoordinates = payload?.coordinates;
        const distanceMeters = Number(payload?.distanceMeters);
        const durationSeconds = Number(payload?.durationSeconds);
        if (
          !Array.isArray(routeCoordinates) ||
          routeCoordinates.length < 2 ||
          !Number.isFinite(distanceMeters) ||
          distanceMeters < 0 ||
          !Number.isFinite(durationSeconds) ||
          durationSeconds < 0 ||
          !routeCoordinates.every(
            (point) =>
              Array.isArray(point) &&
              point.length >= 2 &&
              Number.isFinite(point[0]) &&
              Number.isFinite(point[1]),
          )
        ) {
          throw new Error("The route service returned invalid coordinates.");
        }

        setCoordinates(routeCoordinates);
        onReady?.({
          distance: distanceMeters / 1000,
          duration: durationSeconds / 60,
          coordinates: routeCoordinates.map(([longitude, latitude]) => ({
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
        setCoordinates(null);
        onError?.(
          error instanceof Error ? error : new Error("Route request failed."),
        );
      });

    return () => controller.abort();
  }, [
    startLatitude,
    startLongitude,
    endLatitude,
    endLongitude,
    vehicleType,
    onReady,
    onError,
  ]);

  if (!coordinates) return null;

  return (
    <ShapeSource id={`${id}-source`} shape={toLineFeature(coordinates)}>
      <LineLayer
        id={`${id}-line`}
        style={{
          lineColor: strokeColor,
          lineWidth: strokeWidth,
          lineCap: "round",
          lineJoin: "round",
        }}
      />
    </ShapeSource>
  );
};

const PlatformMapView = React.forwardRef<MapViewRef, MapViewProps>(
  (props, ref) => {
    const camera = useRef<React.ElementRef<typeof Camera>>(null);
    const region = props.region ?? props.initialRegion;
    const center = region
      ? [region.longitude, region.latitude]
      : [-84.0907, 9.9281];
    const padding = props.mapPadding
      ? [
          props.mapPadding.top,
          props.mapPadding.right,
          props.mapPadding.bottom,
          props.mapPadding.left,
        ]
      : 0;

    useImperativeHandle(ref, () => ({
      fitToCoordinates: (coordinates, options) => {
        const points = coordinates.flatMap((coordinate) => {
          const point = getCoordinate(coordinate);
          return point ? [point] : [];
        });
        if (points.length < 2) return;
        const longitudes = points.map((point) => point[0]);
        const latitudes = points.map((point) => point[1]);
        camera.current?.fitBounds(
          [Math.max(...longitudes), Math.max(...latitudes)],
          [Math.min(...longitudes), Math.min(...latitudes)],
          options?.edgePadding
            ? [
                options.edgePadding.top,
                options.edgePadding.right,
                options.edgePadding.bottom,
                options.edgePadding.left,
              ]
            : padding,
          options?.animated === false ? 0 : 500,
        );
      },
    }));

    return (
      <View style={props.style}>
        <NativeMapLibre
          style={StyleSheet.absoluteFill}
          mapStyle={props.mapStyleUrl ?? MAP_STYLE_LIGHT}
          compassEnabled={props.showsCompass ?? true}
          zoomEnabled={props.zoomEnabled}
          scrollEnabled={props.scrollEnabled}
          rotateEnabled={props.rotateEnabled}
          pitchEnabled={false}
          attributionEnabled
          logoEnabled={false}
          contentInset={padding}
          onDidFinishLoadingMap={props.onMapReady}
        >
          <Camera
            ref={camera}
            defaultSettings={{
              centerCoordinate: center,
              zoomLevel: regionZoom(region),
            }}
          />
          {props.showsUserLocation && <UserLocation visible />}
          {props.children}
        </NativeMapLibre>
        <View pointerEvents="none" style={styles.attribution}>
          <Text style={styles.attributionText}>
            © OpenStreetMap contributors · © OpenMapTiles
          </Text>
        </View>
      </View>
    );
  },
);

PlatformMapView.displayName = "PlatformMapView";

export { MapViewDirections, Marker };
export default PlatformMapView;

const styles = StyleSheet.create({
  attribution: {
    backgroundColor: "rgba(255,255,255,0.82)",
    borderRadius: 3,
    bottom: 3,
    paddingHorizontal: 4,
    position: "absolute",
    right: 3,
  },
  attributionText: {
    color: "#222",
    fontSize: 9,
  },
  defaultMarker: {
    backgroundColor: "#f97316",
    borderColor: "#fff",
    borderRadius: 10,
    borderWidth: 3,
    height: 20,
    width: 20,
  },
});
