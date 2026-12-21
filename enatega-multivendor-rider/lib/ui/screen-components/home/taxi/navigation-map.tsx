import { useCallback, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";

import { useApptheme } from "@/lib/context/global/theme.context";
import MapView, {
  MAP_STYLE_DARK,
  MAP_STYLE_LIGHT,
  MapViewDirections,
  Marker,
} from "@/lib/ui/useable-components/rider-map";
import type {
  LatLng,
  MapViewRef,
  RouteInstruction,
} from "@/lib/ui/useable-components/rider-map";
import RouteGuidanceCard from "@/lib/ui/useable-components/route-guidance-card";
import {
  orderStopsByProximity,
  type PlannedRouteStop,
} from "@/lib/utils/route-planner";
import type { ITaxiActiveTrip } from "@/lib/utils/interfaces/taxi.interface";

const isValidCoordinate = (latitude: number, longitude: number) =>
  Number.isFinite(latitude) &&
  Number.isFinite(longitude) &&
  Math.abs(latitude) <= 90 &&
  Math.abs(longitude) <= 180 &&
  !(latitude === 0 && longitude === 0);

interface TaxiNavigationMapProps {
  currentLocation: LatLng | null;
  trips: ITaxiActiveTrip[];
}

export default function TaxiNavigationMap({
  currentLocation,
  trips,
}: TaxiNavigationMapProps) {
  const { appTheme, currentTheme } = useApptheme();
  const { t } = useTranslation();
  const mapRef = useRef<MapViewRef>(null);
  const [instructions, setInstructions] = useState<RouteInstruction[]>([]);
  const [routeError, setRouteError] = useState(false);

  const stops = useMemo(() => {
    const activeStops: PlannedRouteStop[] = trips.flatMap((trip) => {
      if (!["ACCEPTED", "PICKED_UP"].includes(trip.status)) return [];
      const isPickedUp = trip.status === "PICKED_UP";
      const latitude = isPickedUp ? trip.dropoffLatitude : trip.pickupLatitude;
      const longitude = isPickedUp
        ? trip.dropoffLongitude
        : trip.pickupLongitude;
      if (!isValidCoordinate(latitude, longitude)) return [];
      return [
        {
          id: `${trip.id}:${isPickedUp ? "destination" : "pickup"}`,
          latitude,
          longitude,
          label: `${t(isPickedUp ? "Destination" : "Pickup")}: ${trip.customerName || t("Customer")}`,
        },
      ];
    });
    return orderStopsByProximity(currentLocation, activeStops);
  }, [currentLocation, trips, t]);

  const nextStop = stops[0];
  const destination: LatLng | null = nextStop
    ? { latitude: nextStop.latitude, longitude: nextStop.longitude }
    : null;
  const onRouteReady = useCallback(
    (result: { coordinates: LatLng[]; instructions: RouteInstruction[] }) => {
      setRouteError(false);
      setInstructions(result.instructions);
      if (result.coordinates.length > 1) {
        mapRef.current?.fitToCoordinates(result.coordinates, {
          edgePadding: { top: 150, right: 40, bottom: 32, left: 40 },
        });
      }
    },
    [],
  );
  const onRouteError = useCallback((error: Error) => {
    console.warn("Taxi route guidance failed:", error);
    setInstructions([]);
    setRouteError(true);
  }, []);

  if (!nextStop || !destination) return null;

  const mapCenter = currentLocation ?? destination;

  return (
    <View
      style={{
        backgroundColor: appTheme.cartContainer,
        borderColor: appTheme.borderLineColor,
        borderRadius: 18,
        borderWidth: 1,
        gap: 10,
        overflow: "hidden",
        padding: 10,
      }}
    >
      <View style={{ height: 300, overflow: "hidden", borderRadius: 14 }}>
        <MapView
          ref={mapRef}
          style={{ flex: 1 }}
          mapStyleUrl={
            currentTheme === "dark" ? MAP_STYLE_DARK : MAP_STYLE_LIGHT
          }
          showsCompass
          zoomEnabled
          rotateEnabled
          initialRegion={{
            latitude: mapCenter.latitude,
            longitude: mapCenter.longitude,
            latitudeDelta: 0.025,
            longitudeDelta: 0.025,
          }}
        >
          <Marker coordinate={destination} title={nextStop.label} />
          {currentLocation && (
            <>
              <Marker coordinate={currentLocation} title={t("Your location")} />
              <MapViewDirections
                origin={currentLocation}
                destination={destination}
                vehicleType="car"
                strokeColor={appTheme.mapRoute}
                strokeWidth={6}
                onReady={onRouteReady}
                onError={onRouteError}
              />
            </>
          )}
        </MapView>
        <View
          pointerEvents="none"
          style={{ left: 8, position: "absolute", right: 8, top: 8 }}
        >
          <RouteGuidanceCard stops={stops} instructions={instructions} />
        </View>
      </View>
      {routeError ? (
        <Text
          accessibilityRole="alert"
          style={{ color: "#b91c1c", fontSize: 12, paddingHorizontal: 4 }}
        >
          {t("Route unavailable. Check the backend connection.")}
        </Text>
      ) : null}
    </View>
  );
}
