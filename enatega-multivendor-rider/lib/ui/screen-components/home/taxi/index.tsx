import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useRef } from "react";
import {
  Alert,
  Linking,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from "react-native";
import { useTranslation } from "react-i18next";

import { useLocationContext } from "@/lib/context/global/location.context";
import { useApptheme } from "@/lib/context/global/theme.context";
import { useTaxiDriver } from "@/lib/context/global/taxi-driver.context";
import { useUserContext } from "@/lib/context/global/user.context";
import CustomDrawerHeader from "@/lib/ui/screen-components/home/drawer/drawer-header";
import {
  ITaxiActiveTrip,
  TaxiTripAction,
} from "@/lib/utils/interfaces/taxi.interface";
import { linkToMapsApp } from "@/lib/utils/methods";
import { confirmAction } from "@/lib/utils/confirm";
import LocationShareCard from "@/lib/ui/screen-components/home/location-share-card";
import LogoutButton from "@/lib/ui/screen-components/home/logout-button";
import TaxiNavigationMap from "./navigation-map";
import { clampSeats, formatColones } from "@/lib/utils/taxi";
import TaxiSeatsControl from "./seats-control";
import TaxiTripCard from "./trip-card";
import VehiclePreferences from "./vehicle-preferences";

const isValidCoordinate = (latitude: number, longitude: number) =>
  Number.isFinite(latitude) &&
  Number.isFinite(longitude) &&
  !(latitude === 0 && longitude === 0);

export default function TaxiDriverPanel() {
  const { appTheme } = useApptheme();
  const { t } = useTranslation();
  const { dataProfile } = useUserContext();
  const { location, locationPermission } = useLocationContext();
  const {
    state,
    loading,
    refreshing,
    busyKey,
    refresh,
    setSeats,
    markPickedUp,
    markArrived,
    respondCancellation,
    completeTrip,
    releaseTrip,
  } = useTaxiDriver();

  const available = dataProfile?.available ?? state?.available ?? false;
  const sharingLocation = available && locationPermission;
  const seatsTotal = state?.seatsTotal ?? 0;
  const seatsFree = clampSeats(state?.seatsFree ?? 0, seatsTotal);
  const trips = state?.activeTrips ?? [];
  const maxFree = Math.max(
    0,
    seatsTotal - trips.reduce((sum, trip) => sum + trip.seatsReserved, 0),
  );
  const latitude = Number(location.latitude);
  const longitude = Number(location.longitude);
  const currentLocation = isValidCoordinate(latitude, longitude)
    ? { latitude, longitude }
    : null;

  // The availability switch updates the rider profile; sync the taxi state right away.
  const previousAvailableRef = useRef(available);
  useEffect(() => {
    if (previousAvailableRef.current !== available) {
      previousAvailableRef.current = available;
      void refresh();
    }
  }, [available, refresh]);

  const handleSeatsChange = useCallback(
    (next: number) => {
      void setSeats(clampSeats(next, seatsTotal));
    },
    [seatsTotal, setSeats],
  );

  const handleCall = useCallback(
    (phone: string) => {
      Linking.openURL(`tel:${phone.replace(/[^\d+]/g, "")}`).catch(() => {
        Alert.alert(t("Error"), t("Calling is not supported on this device"));
      });
    },
    [t],
  );

  const handleAction = useCallback(
    (trip: ITaxiActiveTrip, action: TaxiTripAction, value?: string) => {
      switch (action) {
        case "markPickedUp":
          if (value) void markPickedUp(trip.id, value);
          return;
        case "markArrived":
          void markArrived(trip.id);
          return;
        case "acceptCancellation":
        case "rejectCancellation":
          void respondCancellation(trip.id, action === "acceptCancellation");
          return;
        case "navigatePickup":
        case "navigateDestination": {
          const toPickup = action === "navigatePickup";
          const latitude = Number(
            toPickup ? trip.pickupLatitude : trip.dropoffLatitude,
          );
          const longitude = Number(
            toPickup ? trip.pickupLongitude : trip.dropoffLongitude,
          );
          if (!isValidCoordinate(latitude, longitude)) {
            Alert.alert(
              t("Navigation Error"),
              t("Could not open maps application"),
            );
            return;
          }
          linkToMapsApp(
            { latitude, longitude },
            toPickup
              ? trip.pickupAddress || t("Pickup")
              : trip.destinationPlace ||
                  trip.dropoffAddress ||
                  t("Destination"),
          );
          return;
        }
        case "release":
          void confirmAction({
            title: t("Cancel trip"),
            message:
              trip.status === "ACCEPTED"
                ? t("The trip will go back to searching for another taxi")
                : t("Customer must approve cancellation"),
            confirmText: t("Confirm cancellation"),
            cancelText: t("Cancel"),
            destructive: true,
          }).then((confirmed) => {
            if (confirmed && value) void releaseTrip(trip.id, value);
          });
          return;
        case "complete":
          void confirmAction({
            title: t("Finish trip"),
            message: `${t("Collect in cash")}: ${formatColones(trip.totalFare)}`,
            confirmText: t("Finish trip"),
            cancelText: t("Cancel"),
          }).then((confirmed) => {
            if (confirmed) void completeTrip(trip.id);
          });
          return;
      }
    },
    [
      completeTrip,
      markArrived,
      markPickedUp,
      releaseTrip,
      respondCancellation,
      t,
    ],
  );

  const isFull = seatsTotal > 0 && seatsFree === 0;
  const statusColor = sharingLocation
    ? "#16A34A"
    : available
      ? "#B45309"
      : "#6B7280";
  const statusTitle = !available
    ? t("Not available")
    : sharingLocation
      ? t("Available")
      : t("Location not shared");
  const statusHint = !available
    ? t("Turn on your availability from the switch above to receive trips")
    : sharingLocation
      ? t("Sharing location")
      : t("Allow location access so customers can find you");

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: appTheme.screenBackground }}
      contentContainerStyle={{ paddingBottom: 110 }}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={refresh}
          tintColor={appTheme.primary}
        />
      }
    >
      <CustomDrawerHeader />
      <View style={{ padding: 16, gap: 14 }}>
        <View
          style={{
            backgroundColor: appTheme.cartContainer,
            borderRadius: 16,
            padding: 16,
            gap: 6,
            borderLeftWidth: 6,
            borderLeftColor: statusColor,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Ionicons
              name={sharingLocation ? "radio" : "radio-outline"}
              size={24}
              color={statusColor}
            />
            <Text
              style={{ color: statusColor, fontSize: 24, fontWeight: "800" }}
            >
              {statusTitle}
            </Text>
          </View>
          <Text style={{ color: appTheme.fontSecondColor, fontSize: 14 }}>
            {statusHint}
          </Text>
          {state?.vehiclePlate || state?.vehicleDescription ? (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                marginTop: 6,
              }}
            >
              <Ionicons name="car" size={20} color={appTheme.fontMainColor} />
              <Text
                style={{
                  color: appTheme.fontMainColor,
                  fontSize: 15,
                  fontWeight: "600",
                  flexShrink: 1,
                }}
              >
                {[state.vehiclePlate, state.vehicleDescription]
                  .filter(Boolean)
                  .join(" · ")}
              </Text>
            </View>
          ) : null}
        </View>

        {seatsTotal > 0 ? (
          <TaxiSeatsControl
            seatsFree={seatsFree}
            seatsTotal={seatsTotal}
            busy={busyKey === "seats"}
            maxFree={maxFree}
            onChange={handleSeatsChange}
          />
        ) : null}

        <LocationShareCard />
        {state ? <VehiclePreferences driver={state} /> : null}

        <Text
          style={{
            color: appTheme.fontMainColor,
            fontSize: 18,
            fontWeight: "700",
            marginTop: 4,
          }}
        >
          {t("Active trips")}
        </Text>

        {trips.length > 0 ? (
          <TaxiNavigationMap currentLocation={currentLocation} trips={trips} />
        ) : null}

        {trips.length === 0 ? (
          <View
            style={{
              alignItems: "center",
              backgroundColor: appTheme.cartContainer,
              borderRadius: 16,
              padding: 24,
              gap: 8,
            }}
          >
            <Ionicons
              name={isFull ? "people" : "car-outline"}
              size={40}
              color={appTheme.fontSecondColor}
            />
            <Text
              style={{
                color: appTheme.fontSecondColor,
                fontSize: 15,
                textAlign: "center",
              }}
            >
              {loading
                ? t("Loading...")
                : isFull
                  ? t(
                      "Taxi full, you won't receive requests until you free a seat",
                    )
                  : available
                    ? t("Waiting for trip requests")
                    : t("You are not receiving requests")}
            </Text>
          </View>
        ) : (
          trips.map((trip) => (
            <TaxiTripCard
              key={trip.id}
              trip={trip}
              busyKey={busyKey}
              onAction={handleAction}
              onCall={handleCall}
            />
          ))
        )}
        {state && (
          <View
            style={{
              backgroundColor: appTheme.cartContainer,
              borderRadius: 16,
              padding: 16,
              gap: 10,
            }}
          >
            <Text
              style={{
                color: appTheme.fontMainColor,
                fontSize: 18,
                fontWeight: "700",
              }}
            >
              {t("Taxi earnings")}: {formatColones(state.taxiEarnings)}
            </Text>
            <Text style={{ color: appTheme.fontSecondColor }}>
              {t("Completed cash trips, not a wallet balance")}
            </Text>
            <Text style={{ color: appTheme.fontMainColor, fontWeight: "700" }}>
              {t("Recent taxi trips")}
            </Text>
            {(state.completedTrips ?? []).map((trip) => {
              const start = trip.pickedUpAt ? Date.parse(trip.pickedUpAt) : NaN;
              const end = trip.finishedAt ? Date.parse(trip.finishedAt) : NaN;
              const minutes =
                Number.isFinite(start) && Number.isFinite(end) && end >= start
                  ? Math.max(1, Math.ceil((end - start) / 60000))
                  : null;
              return (
                <View
                  key={trip.id}
                  style={{
                    borderTopWidth: 1,
                    borderColor: appTheme.borderLineColor,
                    paddingTop: 10,
                    gap: 3,
                  }}
                >
                  <Text
                    style={{ color: appTheme.fontMainColor, fontWeight: "700" }}
                  >
                    {formatColones(trip.totalFare)} ·{" "}
                    {trip.finishedAt
                      ? new Date(trip.finishedAt).toLocaleString()
                      : ""}
                  </Text>
                  <Text style={{ color: appTheme.fontSecondColor }}>
                    {t("Pickup")}:{" "}
                    {trip.pickupAddress ||
                      `${trip.pickupLatitude}, ${trip.pickupLongitude}`}
                  </Text>
                  <Text style={{ color: appTheme.fontSecondColor }}>
                    {t("Destination")}:{" "}
                    {trip.dropoffAddress ||
                      trip.destinationPlace ||
                      `${trip.dropoffLatitude}, ${trip.dropoffLongitude}`}
                  </Text>
                  {minutes !== null && (
                    <Text style={{ color: appTheme.fontSecondColor }}>
                      {t("Duration")}: {minutes} min
                    </Text>
                  )}
                </View>
              );
            })}
          </View>
        )}
      </View>
      <LogoutButton />
    </ScrollView>
  );
}
