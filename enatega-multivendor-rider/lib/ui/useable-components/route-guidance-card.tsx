import { Ionicons } from "@expo/vector-icons";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";

import { useApptheme } from "@/lib/context/global/theme.context";
import type { RouteInstruction } from "./platform-map.types";
import type { PlannedRouteStop } from "@/lib/utils/route-planner";

const getInstructionLabel = (
  instruction: RouteInstruction | undefined,
  t: (key: string) => string,
) => {
  if (!instruction) return t("Follow the route to your next stop");
  if (instruction.type === "arrive") return t("Arrive at destination");
  if (instruction.type === "roundabout" || instruction.type === "rotary") {
    return t("Enter the roundabout");
  }
  if (instruction.type === "depart") return t("Start toward your next stop");

  const labels: Record<string, string> = {
    "sharp left": "Turn sharply left",
    "slight left": "Turn slightly left",
    left: "Turn left",
    straight: "Continue straight",
    uturn: "Make a U-turn",
    right: "Turn right",
    "slight right": "Turn slightly right",
    "sharp right": "Turn sharply right",
  };
  return t(labels[instruction.modifier] ?? "Continue on the route");
};

const formatDistance = (meters: number) =>
  meters >= 1000
    ? `${(meters / 1000).toFixed(1)} km`
    : `${Math.max(1, Math.round(meters))} m`;

interface RouteGuidanceCardProps {
  stops: PlannedRouteStop[];
  instructions: RouteInstruction[];
}

export default function RouteGuidanceCard({
  stops,
  instructions,
}: RouteGuidanceCardProps) {
  const { appTheme } = useApptheme();
  const { t } = useTranslation();
  const nextInstruction = instructions[0];
  const nextStop = stops[0];

  if (!nextStop) return null;

  return (
    <View
      accessibilityLiveRegion="polite"
      style={{
        backgroundColor: appTheme.cartContainer,
        borderColor: appTheme.borderLineColor,
        borderRadius: 16,
        borderWidth: 1,
        elevation: 5,
        gap: 8,
        padding: 14,
        shadowColor: "#000",
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.18,
        shadowRadius: 7,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <View
          style={{
            alignItems: "center",
            backgroundColor: appTheme.primary,
            borderRadius: 12,
            height: 44,
            justifyContent: "center",
            width: 44,
          }}
        >
          <Ionicons name="navigate" size={24} color={appTheme.black} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ color: appTheme.fontSecondColor, fontSize: 12 }}>
            {t("Next turn")}
          </Text>
          <Text
            numberOfLines={2}
            style={{
              color: appTheme.fontMainColor,
              fontSize: 17,
              fontWeight: "800",
            }}
          >
            {getInstructionLabel(nextInstruction, t)}
          </Text>
          {nextInstruction?.name ? (
            <Text
              numberOfLines={1}
              style={{ color: appTheme.fontSecondColor, fontSize: 13 }}
            >
              {nextInstruction.name}
            </Text>
          ) : null}
        </View>
        {nextInstruction ? (
          <Text style={{ color: appTheme.fontMainColor, fontWeight: "700" }}>
            {formatDistance(nextInstruction.distanceMeters)}
          </Text>
        ) : null}
      </View>
      <View
        style={{
          borderTopColor: appTheme.borderLineColor,
          borderTopWidth: 1,
          paddingTop: 8,
        }}
      >
        <Text style={{ color: appTheme.fontSecondColor, fontSize: 12 }}>
          {t("Next stop")}
        </Text>
        <Text
          numberOfLines={2}
          style={{ color: appTheme.fontMainColor, fontWeight: "700" }}
        >
          {nextStop.label}
        </Text>
      </View>
      {stops.length > 1 ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {stops.slice(1, 4).map((stop, index) => (
            <Text
              key={stop.id}
              style={{
                backgroundColor: appTheme.screenBackground,
                borderRadius: 999,
                color: appTheme.fontSecondColor,
                fontSize: 11,
                overflow: "hidden",
                paddingHorizontal: 9,
                paddingVertical: 5,
              }}
            >
              {`${index + 2}. ${stop.label}`}
            </Text>
          ))}
        </View>
      ) : null}
    </View>
  );
}
