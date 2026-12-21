import { Ionicons } from "@expo/vector-icons";
import { useContext } from "react";
import { Pressable, Text } from "react-native";
import { useTranslation } from "react-i18next";

import { AuthContext } from "@/lib/context/global/auth.context";
import { useApptheme } from "@/lib/context/global/theme.context";
import { confirmAction } from "@/lib/utils/confirm";

export default function LogoutButton() {
  const { appTheme } = useApptheme();
  const { t } = useTranslation();
  const { logout } = useContext(AuthContext);

  const onPress = async () => {
    const confirmed = await confirmAction({
      title: t("Logout"),
      message: t("Are you sure you want to logout?"),
      confirmText: t("Logout"),
      cancelText: t("Cancel"),
      destructive: true,
    });
    if (confirmed) await logout();
  };

  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => void onPress()}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        marginHorizontal: 16,
        marginVertical: 12,
        paddingVertical: 12,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: "#DC2626",
        opacity: pressed ? 0.8 : 1,
      })}
    >
      <Ionicons name="log-out-outline" size={20} color="#DC2626" />
      <Text style={{ color: "#DC2626", fontWeight: "700", fontSize: 14 }}>
        {t("Logout")}
      </Text>
    </Pressable>
  );
}
