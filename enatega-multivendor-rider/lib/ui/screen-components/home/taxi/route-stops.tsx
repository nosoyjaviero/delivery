import { Ionicons } from "@expo/vector-icons";
import { memo } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";

import { useApptheme } from "@/lib/context/global/theme.context";

interface IRouteStopsProps {
  pickup: string;
  destination: string;
  destinationDetail?: string | null;
  pickupDetail?: string | null;
}

const Stop = ({
  icon,
  color,
  label,
  value,
  detail,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
  label: string;
  value: string;
  detail?: string | null;
}) => {
  const { appTheme } = useApptheme();
  return (
    <View style={{ flexDirection: "row", gap: 10, alignItems: "flex-start" }}>
      <Ionicons name={icon} size={22} color={color} style={{ marginTop: 2 }} />
      <View style={{ flex: 1 }}>
        <Text style={{ color: appTheme.fontSecondColor, fontSize: 12 }}>
          {label}
        </Text>
        <Text
          style={{
            color: appTheme.fontMainColor,
            fontSize: 16,
            fontWeight: "600",
          }}
        >
          {value}
        </Text>
        {detail ? (
          <Text style={{ color: appTheme.fontSecondColor, fontSize: 13 }}>
            {detail}
          </Text>
        ) : null}
      </View>
    </View>
  );
};

const TaxiRouteStops = ({
  pickup,
  destination,
  pickupDetail,
  destinationDetail,
}: IRouteStopsProps) => {
  const { t } = useTranslation();
  return (
    <View style={{ gap: 12 }}>
      <Stop
        icon="location"
        color="#16A34A"
        label={t("Pickup")}
        value={pickup}
        detail={pickupDetail}
      />
      <Stop
        icon="flag"
        color="#DC2626"
        label={t("Destination")}
        value={destination}
        detail={destinationDetail}
      />
    </View>
  );
};

export default memo(TaxiRouteStops);
