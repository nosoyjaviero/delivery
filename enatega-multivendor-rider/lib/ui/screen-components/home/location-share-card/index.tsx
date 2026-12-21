import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";

import { useLocationContext } from "@/lib/context/global/location.context";
import { useApptheme } from "@/lib/context/global/theme.context";
import { useUserContext } from "@/lib/context/global/user.context";
import useRiderAvailability from "@/lib/hooks/useRiderAvailability";

const formatTime = (timestamp: number) =>
  new Date(timestamp).toLocaleTimeString("es-CR", {
    hour: "2-digit",
    minute: "2-digit",
  });

export default function LocationShareCard() {
  const { appTheme } = useApptheme();
  const { t } = useTranslation();
  const { dataProfile } = useUserContext();
  const { location, locationSharedAt, shareLocationNow } = useLocationContext();
  const { available, busy: availabilityBusy, toggle } = useRiderAvailability();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<"permission" | "unavailable" | null>(
    null,
  );

  const profileLocation = dataProfile?.location?.coordinates;
  const latitude =
    (locationSharedAt ? location?.latitude : null) ??
    (profileLocation ? String(profileLocation[1]) : "");
  const longitude =
    (locationSharedAt ? location?.longitude : null) ??
    (profileLocation ? String(profileLocation[0]) : "");
  const hasLocation = Boolean(latitude && longitude);

  const update = async () => {
    setBusy(true);
    setFailure(null);
    try {
      const result = await shareLocationNow();
      if (result !== "shared") setFailure(result);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View
      style={{
        backgroundColor: appTheme.cartContainer,
        borderRadius: 16,
        padding: 16,
        gap: 12,
        marginHorizontal: 16,
        marginVertical: 8,
      }}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
        }}
      >
        <View style={{ flex: 1 }}>
          <Text
            style={{
              color: appTheme.fontMainColor,
              fontSize: 18,
              fontWeight: "700",
            }}
          >
            {t(available ? "Available" : "Not Available")}
          </Text>
          <Text
            style={{
              color: appTheme.fontSecondColor,
              fontSize: 13,
              marginTop: 4,
            }}
          >
            {t(
              available
                ? "You can receive orders"
                : "Go available to receive orders",
            )}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          disabled={availabilityBusy || !dataProfile}
          onPress={() => void toggle()}
          style={{
            backgroundColor: available
              ? appTheme.themeBackground
              : appTheme.primary,
            borderRadius: 10,
            paddingHorizontal: 14,
            paddingVertical: 10,
            opacity: availabilityBusy ? 0.6 : 1,
          }}
        >
          <Text
            style={{
              color: available ? appTheme.fontMainColor : appTheme.black,
              fontWeight: "700",
            }}
          >
            {t(available ? "Go offline" : "Go available")}
          </Text>
        </Pressable>
      </View>

      <View
        style={{
          borderTopWidth: 1,
          borderTopColor: appTheme.borderLineColor,
          paddingTop: 12,
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
        }}
      >
        <Ionicons name="location-outline" size={20} color={appTheme.primary} />
        <Text
          style={{ color: appTheme.fontSecondColor, fontSize: 13, flex: 1 }}
        >
          {`${t("My location")} · `}
          {hasLocation
            ? locationSharedAt
              ? `${t("Updated")} ${formatTime(locationSharedAt)}`
              : t("Last saved location")
            : t("Your location has not been shared yet")}
        </Text>
      </View>

      {failure ? (
        <Text
          accessibilityRole="alert"
          style={{ color: "#FB7185", fontSize: 13 }}
        >
          {t(
            failure === "permission"
              ? "Allow location access in your browser or device settings."
              : "Check your GPS and connection, then try again.",
          )}
        </Text>
      ) : null}

      <Pressable
        accessibilityRole="button"
        disabled={busy}
        onPress={() => void update()}
        style={({ pressed }) => ({
          borderColor: appTheme.borderLineColor,
          borderWidth: 1,
          borderRadius: 10,
          paddingVertical: 10,
          alignItems: "center",
          opacity: busy ? 0.6 : pressed ? 0.85 : 1,
        })}
      >
        {busy ? (
          <ActivityIndicator color={appTheme.fontMainColor} />
        ) : (
          <Text
            style={{
              color: appTheme.fontMainColor,
              fontWeight: "700",
              fontSize: 14,
            }}
          >
            {t("Update my location")}
          </Text>
        )}
      </Pressable>
    </View>
  );
}
