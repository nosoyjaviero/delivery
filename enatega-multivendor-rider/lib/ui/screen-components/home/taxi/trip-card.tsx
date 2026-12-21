import { Ionicons } from "@expo/vector-icons";
import { memo, useState } from "react";
import { ActivityIndicator, Pressable, Text, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";

import { useApptheme } from "@/lib/context/global/theme.context";
import {
  ITaxiActiveTrip,
  TaxiTripAction,
} from "@/lib/utils/interfaces/taxi.interface";
import { formatColones, getFirstName, getTripActions } from "@/lib/utils/taxi";
import TaxiRouteStops from "./route-stops";

interface ITaxiTripCardProps {
  trip: ITaxiActiveTrip;
  busyKey: string | null;
  onAction: (trip: ITaxiActiveTrip, action: TaxiTripAction, value?: string) => void;
  onCall: (phone: string) => void;
}

const ACTION_STYLE: Record<
  TaxiTripAction,
  { icon: keyof typeof Ionicons.glyphMap; kind: "primary" | "secondary" | "danger" }
> = {
  markPickedUp: { icon: "person-add", kind: "primary" },
  markArrived: { icon: "location", kind: "secondary" },
  acceptCancellation: { icon: "checkmark", kind: "danger" },
  rejectCancellation: { icon: "close", kind: "secondary" },
  navigatePickup: { icon: "navigate", kind: "secondary" },
  release: { icon: "close-circle", kind: "danger" },
  navigateDestination: { icon: "navigate", kind: "secondary" },
  complete: { icon: "checkmark-done", kind: "primary" },
};

const busyKeyFor = (action: TaxiTripAction, tripId: string) => {
  switch (action) {
    case "markPickedUp":
      return `pickup:${tripId}`;
    case "markArrived":
      return `arrived:${tripId}`;
    case "acceptCancellation":
    case "rejectCancellation":
      return `cancel-response:${tripId}`;
    case "complete":
      return `complete:${tripId}`;
    case "release":
      return `release:${tripId}`;
    default:
      return null;
  }
};

const TaxiTripCard = ({ trip, busyKey, onAction, onCall }: ITaxiTripCardProps) => {
  const { appTheme } = useApptheme();
  const { t } = useTranslation();
  const [pin, setPin] = useState("");
  const [reason, setReason] = useState("");
  const [showReason, setShowReason] = useState(false);

  const labels: Record<TaxiTripAction, string> = {
    markPickedUp: t("I picked up the passenger"),
    markArrived: t("I arrived"),
    acceptCancellation: t("Accept cancellation"),
    rejectCancellation: t("Keep trip"),
    navigatePickup: t("Navigate to pickup"),
    release: t("Cancel trip"),
    navigateDestination: t("Navigate to destination"),
    complete: t("Finish trip"),
  };

  const isPickedUp = trip.status === "PICKED_UP";
  const customer = getFirstName(trip.customerName) || t("Customer");
  const pickup = trip.pickupAddress || t("Customer location");
  const destination =
    trip.destinationPlace || trip.dropoffAddress || t("Destination not specified");
  const destinationDetail =
    trip.destinationPlace && trip.dropoffAddress ? trip.dropoffAddress : null;
  const passengersLabel = `${trip.passengers} ${
    trip.passengers === 1 ? t("passenger") : t("passengers")
  }`;
  const anyBusy = busyKey !== null;

  return (
    <View
      style={{
        backgroundColor: appTheme.cartContainer,
        borderRadius: 16,
        padding: 16,
        gap: 12,
        borderWidth: 1,
        borderColor: isPickedUp ? "#16A34A" : appTheme.borderLineColor,
      }}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <View style={{ flex: 1, paddingRight: 8 }}>
          <Text
            style={{
              color: appTheme.fontMainColor,
              fontSize: 18,
              fontWeight: "700",
            }}
          >
            {customer}
          </Text>
          <Text style={{ color: appTheme.fontSecondColor, fontSize: 13 }}>
            {passengersLabel}
          </Text>
        </View>
        <View
          style={{
            borderRadius: 999,
            paddingHorizontal: 10,
            paddingVertical: 4,
            backgroundColor: isPickedUp ? "#DCFCE7" : "#DBEAFE",
          }}
        >
          <Text
            style={{
              fontSize: 12,
              fontWeight: "700",
              color: isPickedUp ? "#166534" : "#1E40AF",
            }}
          >
            {isPickedUp ? t("On board") : trip.arrivedAt ? t("Arrived at pickup") : t("Going to pickup")}
          </Text>
        </View>
        {trip.customerPhone ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("Call customer")}
            onPress={() => onCall(trip.customerPhone as string)}
            style={{
              marginLeft: 10,
              width: 44,
              height: 44,
              borderRadius: 22,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: "#16A34A",
            }}
          >
            <Ionicons name="call" size={22} color="#FFFFFF" />
          </Pressable>
        ) : null}
      </View>

      <TaxiRouteStops
        pickup={pickup}
        destination={destination}
        destinationDetail={destinationDetail}
      />

      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <View>
          <Text style={{ color: appTheme.fontSecondColor, fontSize: 12 }}>
            {t("Total to collect")}
          </Text>
          <Text
            style={{
              color: appTheme.fontMainColor,
              fontSize: 22,
              fontWeight: "800",
            }}
          >
            {formatColones(trip.totalFare)}
          </Text>
        </View>
        <View style={{ alignItems: "flex-end", gap: 4 }}>
          <Text style={{ color: appTheme.fontMainColor, fontSize: 13, fontWeight: "600" }}>
            {trip.paymentMethod === "CASH" ? t("Cash") : String(trip.paymentMethod)}
          </Text>
          {trip.isEstimated ? (
            <Text style={{ color: "#B45309", fontSize: 12, fontWeight: "600" }}>
              {t("Estimated fare")}
            </Text>
          ) : null}
        </View>
      </View>

      {trip.notes ? (
        <Text style={{ color: appTheme.fontSecondColor, fontSize: 13 }}>
          {`${t("Notes")}: ${trip.notes}`}
        </Text>
      ) : null}
      {!isPickedUp && (
        <TextInput
          accessibilityLabel={t("Passenger PIN")}
          placeholder={t("Passenger PIN")}
          placeholderTextColor={appTheme.fontSecondColor}
          value={pin}
          onChangeText={(value) => setPin(value.replace(/[^0-9]/g, "").slice(0, 6))}
          keyboardType="number-pad"
          maxLength={6}
          style={{ color: appTheme.fontMainColor, borderColor: appTheme.borderLineColor, borderWidth: 1, borderRadius: 10, padding: 12 }}
        />
      )}
      {showReason && (
        <TextInput
          accessibilityLabel={t("Cancellation reason")}
          placeholder={t("Cancellation reason")}
          placeholderTextColor={appTheme.fontSecondColor}
          value={reason}
          onChangeText={setReason}
          maxLength={255}
          style={{ color: appTheme.fontMainColor, borderColor: appTheme.borderLineColor, borderWidth: 1, borderRadius: 10, padding: 12 }}
        />
      )}

      {trip.cancellationRequestedBy && (
        <Text accessibilityRole="alert" style={{ color: appTheme.fontMainColor }}>
          {trip.cancellationRequestedBy === "CUSTOMER" ? t("Customer requested cancellation") : t("Waiting for customer cancellation approval")}
        </Text>
      )}
      <View style={{ gap: 8 }}>
        {[
          ...(trip.status === "ACCEPTED" && !trip.arrivedAt ? ["markArrived" as const] : []),
          ...getTripActions(trip.status).filter((action) => action !== "release" || !trip.cancellationRequestedBy),
          ...(trip.cancellationRequestedBy === "CUSTOMER" ? ["acceptCancellation" as const, "rejectCancellation" as const] : []),
        ].map((action) => {
          const { icon, kind } = ACTION_STYLE[action];
          const key = busyKeyFor(action, trip.id);
          const isThisBusy = key !== null && busyKey === key;
          const background =
            kind === "primary"
              ? "#16A34A"
              : kind === "secondary"
                ? appTheme.primary
                : "transparent";
          const color =
            kind === "primary"
              ? "#FFFFFF"
              : kind === "secondary"
                ? appTheme.black
                : "#DC2626";
          return (
            <Pressable
              key={action}
              accessibilityRole="button"
              disabled={anyBusy || (action === "markPickedUp" && pin.length !== 6) ||
                (action === "release" && showReason && !reason.trim())}
              onPress={() => {
                if (action === "release" && !showReason) {
                  setShowReason(true);
                  return;
                }
                onAction(trip, action, action === "markPickedUp" ? pin : reason.trim());
              }}
              style={({ pressed }) => ({
                height: 52,
                borderRadius: 14,
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "center",
                gap: 8,
                backgroundColor: background,
                borderWidth: kind === "danger" ? 2 : 0,
                borderColor: "#DC2626",
                opacity: anyBusy && !isThisBusy ? 0.5 : pressed ? 0.85 : 1,
              })}
            >
              {isThisBusy ? (
                <ActivityIndicator color={color} />
              ) : (
                <>
                  <Ionicons name={icon} size={20} color={color} />
                  <Text style={{ color, fontSize: 16, fontWeight: "700" }}>
                    {action === "release" && showReason ? t("Confirm cancellation") : labels[action]}
                  </Text>
                </>
              )}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
};

export default memo(TaxiTripCard);
