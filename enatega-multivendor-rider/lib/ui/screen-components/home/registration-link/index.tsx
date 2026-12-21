import { useRouter, type Href } from "expo-router";
import { Pressable, Text } from "react-native";
import { useTranslation } from "react-i18next";
import { useApptheme } from "@/lib/context/global/theme.context";
import { useRiderMode } from "@/lib/context/global/rider-mode.context";
import { RIDER_SERVER_MODES } from "@/lib/mode/rider-mode";

export default function RegistrationLink() {
  const { t } = useTranslation();
  const router = useRouter();
  const { appTheme } = useApptheme();
  const { mode } = useRiderMode();
  if (mode !== RIDER_SERVER_MODES.MULTI) return null;
  return (
    <Pressable accessibilityRole="button" onPress={() => router.push("/registration" as Href)} style={{ margin: 16, padding: 14, borderRadius: 12, borderWidth: 1, borderColor: appTheme.primary, alignItems: "center" }}>
      <Text style={{ color: appTheme.primary, fontWeight: "700" }}>{t("Register as driver or courier")}</Text>
    </Pressable>
  );
}
