import { Ionicons } from "@expo/vector-icons";
import { memo } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";

import { useApptheme } from "@/lib/context/global/theme.context";

interface ISeatsControlProps {
  seatsFree: number;
  seatsTotal: number;
  busy: boolean;
  maxFree: number;
  onChange: (seatsFree: number) => void;
}

const RoundButton = ({
  icon,
  disabled,
  onPress,
  label,
}: {
  icon: "add" | "remove";
  disabled: boolean;
  onPress: () => void;
  label: string;
}) => {
  const { appTheme } = useApptheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        width: 64,
        height: 64,
        borderRadius: 32,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: appTheme.primary,
        opacity: disabled ? 0.35 : pressed ? 0.8 : 1,
      })}
    >
      <Ionicons name={icon} size={34} color={appTheme.black} />
    </Pressable>
  );
};

const TaxiSeatsControl = ({
  seatsFree,
  seatsTotal,
  busy,
  maxFree,
  onChange,
}: ISeatsControlProps) => {
  const { appTheme } = useApptheme();
  const { t } = useTranslation();
  const isFull = seatsFree <= 0;

  return (
    <View
      style={{
        backgroundColor: appTheme.cartContainer,
        borderRadius: 16,
        padding: 16,
        gap: 12,
      }}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <Text
          style={{
            color: appTheme.fontMainColor,
            fontSize: 16,
            fontWeight: "700",
          }}
        >
          {`${t("Free seats")}: ${seatsFree} ${t("of")} ${seatsTotal}`}
        </Text>
        {isFull ? (
          <View
            style={{
              backgroundColor: "#DC2626",
              borderRadius: 999,
              paddingHorizontal: 10,
              paddingVertical: 4,
            }}
          >
            <Text style={{ color: "#FFFFFF", fontSize: 12, fontWeight: "700" }}>
              {t("Taxi full")}
            </Text>
          </View>
        ) : null}
      </View>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-around",
        }}
      >
        <RoundButton
          icon="remove"
          label={t("Fewer free seats")}
          disabled={busy || seatsFree <= 0}
          onPress={() => onChange(seatsFree - 1)}
        />
        <View style={{ minWidth: 64, alignItems: "center" }}>
          {busy ? (
            <ActivityIndicator color={appTheme.primary} />
          ) : (
            <Text
              style={{
                color: appTheme.fontMainColor,
                fontSize: 48,
                fontWeight: "800",
              }}
            >
              {seatsFree}
            </Text>
          )}
        </View>
        <RoundButton
          icon="add"
          label={t("More free seats")}
          disabled={busy || seatsFree >= maxFree}
          onPress={() => onChange(seatsFree + 1)}
        />
      </View>
      <Text style={{ color: appTheme.fontSecondColor, fontSize: 12 }}>
        {t("Adjust when people board or leave on the street")}
      </Text>
    </View>
  );
};

export default memo(TaxiSeatsControl);
