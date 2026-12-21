import { Ionicons } from "@expo/vector-icons";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  Text,
  Vibration,
  View,
} from "react-native";
import { useTranslation } from "react-i18next";

import { useApptheme } from "@/lib/context/global/theme.context";
import { useSoundContext } from "@/lib/context/global/sound.context";
import { useTaxiDriver } from "@/lib/context/global/taxi-driver.context";
import {
  formatColones,
  formatCountdown,
  formatDistanceKm,
  getFirstName,
  getSecondsRemaining,
  resolveOfferDeadline,
} from "@/lib/utils/taxi";
import TaxiRouteStops from "./route-stops";

const ALERT_SOUND_MS = 8000;
const VIBRATION_PATTERN = [0, 500, 250, 500, 250, 500];

const Badge = ({
  label,
  background,
  color,
  icon,
}: {
  label: string;
  background: string;
  color: string;
  icon: keyof typeof Ionicons.glyphMap;
}) => (
  <View
    style={{
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      backgroundColor: background,
      borderRadius: 999,
      paddingHorizontal: 10,
      paddingVertical: 4,
    }}
  >
    <Ionicons name={icon} size={14} color={color} />
    <Text style={{ color, fontSize: 12, fontWeight: "700" }}>{label}</Text>
  </View>
);

const TaxiOfferModal = () => {
  const { appTheme } = useApptheme();
  const { t } = useTranslation();
  const { playSound, stopSound } = useSoundContext();
  const { state, busyKey, respondOffer, refresh } = useTaxiDriver();
  const offer = state?.offer ?? null;
  const offerTripId = offer?.tripId ?? null;
  const offerExpiresAt = offer?.expiresAt;
  const offerSecondsLeft = offer?.secondsLeft;

  const [deadlineInfo, setDeadlineInfo] = useState<{
    tripId: string;
    deadline: number;
  } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const alertedTripRef = useRef<string | null>(null);
  const expiredTripRef = useRef<string | null>(null);
  const deadline =
    deadlineInfo && deadlineInfo.tripId === offerTripId
      ? deadlineInfo.deadline
      : null;

  // Re-anchor the countdown every time the poll brings fresh server data.
  useEffect(() => {
    if (!offerTripId) {
      setDeadlineInfo(null);
      return;
    }
    const received = Date.now();
    setDeadlineInfo({
      tripId: offerTripId,
      deadline: resolveOfferDeadline(offerExpiresAt, offerSecondsLeft, received),
    });
    setNow(received);
  }, [offerTripId, offerExpiresAt, offerSecondsLeft]);

  useEffect(() => {
    if (!offerTripId) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [offerTripId]);

  // Alert the driver once per new offer.
  useEffect(() => {
    if (!offerTripId) {
      if (alertedTripRef.current !== null) {
        alertedTripRef.current = null;
        Vibration.cancel();
        stopSound?.();
      }
      return undefined;
    }
    if (alertedTripRef.current === offerTripId) return undefined;

    alertedTripRef.current = offerTripId;
    playSound?.();
    Vibration.vibrate(VIBRATION_PATTERN);
    const timer = setTimeout(() => stopSound?.(), ALERT_SOUND_MS);
    return () => clearTimeout(timer);
  }, [offerTripId, playSound, stopSound]);

  useEffect(
    () => () => {
      Vibration.cancel();
    },
    [],
  );

  const remaining =
    deadline === null
      ? Math.max(0, Math.floor(offerSecondsLeft ?? 0))
      : getSecondsRemaining(deadline, now);
  const isOpen = Boolean(offer) && remaining > 0;

  useEffect(() => {
    if (!offerTripId || remaining > 0 || deadline === null) return;
    if (expiredTripRef.current === offerTripId) return;
    expiredTripRef.current = offerTripId;
    void refresh();
  }, [deadline, offerTripId, refresh, remaining]);

  const handleRespond = useCallback(
    (accept: boolean) => {
      if (!offerTripId) return;
      stopSound?.();
      Vibration.cancel();
      void respondOffer(offerTripId, accept);
    },
    [offerTripId, respondOffer, stopSound],
  );

  const trip = offer?.trip;
  const busy = busyKey === "accept" || busyKey === "reject";
  const passengers = trip?.passengers ?? 1;
  const passengersLabel = `${passengers} ${
    passengers === 1 ? t("passenger") : t("passengers")
  }`;
  const customer = getFirstName(trip?.customerName);
  const pickup =
    trip?.pickupAddress || trip?.originPlace || t("Customer location");
  const pickupDetail =
    trip?.pickupAddress && trip.originPlace ? trip.originPlace : null;
  const destination =
    trip?.destinationPlace || trip?.dropoffAddress || t("Destination not specified");
  const destinationDetail =
    trip?.destinationPlace && trip.dropoffAddress ? trip.dropoffAddress : null;
  const distance = formatDistanceKm(offer?.distanceKm);
  const urgent = remaining <= 10;

  return (
    <Modal
      visible={isOpen}
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={() => undefined}
    >
      <View
        style={{
          flex: 1,
          justifyContent: "flex-end",
          backgroundColor: "rgba(0,0,0,0.6)",
        }}
      >
        {trip ? (
          <View
            style={{
              maxHeight: "92%",
              backgroundColor: appTheme.screenBackground,
              borderTopLeftRadius: 24,
              borderTopRightRadius: 24,
              padding: 20,
              paddingBottom: 28,
            }}
          >
            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{ gap: 14 }}
            >
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                }}
              >
                <View style={{ flex: 1, paddingRight: 12 }}>
                  <Text
                    style={{
                      color: appTheme.fontMainColor,
                      fontSize: 22,
                      fontWeight: "800",
                    }}
                  >
                    {t("New trip request")}
                  </Text>
                  {customer ? (
                    <Text style={{ color: appTheme.fontSecondColor, fontSize: 15 }}>
                      {`${t("Customer")}: ${customer}`}
                    </Text>
                  ) : null}
                </View>
                <View
                  accessibilityLabel={t("Time left to accept")}
                  style={{
                    minWidth: 72,
                    alignItems: "center",
                    borderRadius: 16,
                    paddingVertical: 8,
                    paddingHorizontal: 10,
                    backgroundColor: urgent ? "#DC2626" : appTheme.primary,
                  }}
                >
                  <Text
                    style={{
                      color: urgent ? "#FFFFFF" : appTheme.black,
                      fontSize: 26,
                      fontWeight: "800",
                    }}
                  >
                    {formatCountdown(remaining)}
                  </Text>
                </View>
              </View>

              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                <Badge
                  label={trip.rideMode === "PRIVATE" ? t("Private trip") : t("Shared trip")}
                  background={appTheme.cartContainer}
                  color={appTheme.fontMainColor}
                  icon="car"
                />
                {trip.wheelchairAccessible ? (
                  <Badge label={t("Wheelchair accessible")} background={appTheme.cartContainer} color={appTheme.fontMainColor} icon="accessibility" />
                ) : null}
                <Badge
                  label={t("No extra commission")}
                  background="#DCFCE7"
                  color="#166534"
                  icon="checkmark-circle"
                />
                {trip.isEstimated ? (
                  <Badge
                    label={t("Estimated fare")}
                    background="#FEF3C7"
                    color="#92400E"
                    icon="warning"
                  />
                ) : null}
                {distance ? (
                  <Badge
                    label={`${distance} ${t("from you")}`}
                    background={appTheme.cartContainer}
                    color={appTheme.fontMainColor}
                    icon="navigate"
                  />
                ) : null}
              </View>

              <View
                style={{
                  backgroundColor: appTheme.cartContainer,
                  borderRadius: 16,
                  padding: 16,
                }}
              >
                <TaxiRouteStops
                  pickup={pickup}
                  pickupDetail={pickupDetail}
                  destination={destination}
                  destinationDetail={destinationDetail}
                />
              </View>

              <View
                style={{
                  backgroundColor: appTheme.cartContainer,
                  borderRadius: 16,
                  padding: 16,
                  gap: 4,
                }}
              >
                <Text style={{ color: appTheme.fontSecondColor, fontSize: 13 }}>
                  {`${formatColones(trip.farePerPassenger)} × ${passengersLabel}`}
                </Text>
                <Text
                  style={{
                    color: appTheme.fontMainColor,
                    fontSize: 32,
                    fontWeight: "800",
                  }}
                >
                  {formatColones(trip.totalFare)}
                </Text>
                <Text style={{ color: appTheme.fontSecondColor, fontSize: 13 }}>
                  {t("Payment in cash")}
                </Text>
              </View>

              {trip.notes ? (
                <Text style={{ color: appTheme.fontSecondColor, fontSize: 14 }}>
                  {`${t("Notes")}: ${trip.notes}`}
                </Text>
              ) : null}

              <View style={{ flexDirection: "row", gap: 12, marginTop: 4 }}>
                <Pressable
                  accessibilityRole="button"
                  disabled={busy}
                  onPress={() => handleRespond(false)}
                  style={({ pressed }) => ({
                    flex: 1,
                    height: 60,
                    borderRadius: 16,
                    borderWidth: 2,
                    borderColor: "#DC2626",
                    alignItems: "center",
                    justifyContent: "center",
                    opacity: busy ? 0.5 : pressed ? 0.8 : 1,
                  })}
                >
                  {busyKey === "reject" ? (
                    <ActivityIndicator color="#DC2626" />
                  ) : (
                    <Text
                      style={{ color: "#DC2626", fontSize: 18, fontWeight: "800" }}
                    >
                      {t("Reject")}
                    </Text>
                  )}
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  disabled={busy}
                  onPress={() => handleRespond(true)}
                  style={({ pressed }) => ({
                    flex: 1.4,
                    height: 60,
                    borderRadius: 16,
                    backgroundColor: "#16A34A",
                    alignItems: "center",
                    justifyContent: "center",
                    opacity: busy ? 0.6 : pressed ? 0.85 : 1,
                  })}
                >
                  {busyKey === "accept" ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text
                      style={{ color: "#FFFFFF", fontSize: 20, fontWeight: "800" }}
                    >
                      {t("Accept")}
                    </Text>
                  )}
                </Pressable>
              </View>
            </ScrollView>
          </View>
        ) : null}
      </View>
    </Modal>
  );
};

export default memo(TaxiOfferModal);
