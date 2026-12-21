import { Ionicons } from "@expo/vector-icons";
import { ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";

import { useApptheme } from "@/lib/context/global/theme.context";
import { useTaxiDriver } from "@/lib/context/global/taxi-driver.context";
import CustomDrawerHeader from "@/lib/ui/screen-components/home/drawer/drawer-header";
import LocationShareCard from "@/lib/ui/screen-components/home/location-share-card";
import LogoutButton from "@/lib/ui/screen-components/home/logout-button";
import TaxiDriverPanel from "@/lib/ui/screen-components/home/taxi";
import RegistrationLink from "@/lib/ui/screen-components/home/registration-link";

export default function TaxiTab() {
  const { appTheme } = useApptheme();
  const { t } = useTranslation();
  const { top } = useSafeAreaInsets();
  const { isTaxiDriver, loading } = useTaxiDriver();

  if (isTaxiDriver) {
    return (
      <View style={{ flex: 1, paddingTop: top, backgroundColor: appTheme.screenBackground }}>
        <TaxiDriverPanel />
      </View>
    );
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: appTheme.screenBackground }}
      contentContainerStyle={{ paddingTop: top, paddingBottom: 110 }}
    >
      <CustomDrawerHeader />
      <View
        style={{
          alignItems: "center",
          backgroundColor: appTheme.cartContainer,
          borderRadius: 16,
          gap: 8,
          margin: 16,
          padding: 24,
        }}
      >
        <Ionicons name="car-sport" size={44} color={appTheme.primary} />
        <Text
          style={{ color: appTheme.fontMainColor, fontSize: 18, fontWeight: "700", textAlign: "center" }}
        >
          {loading ? t("Loading...") : t("This account is not a taxi driver")}
        </Text>
        {!loading ? (
          <Text style={{ color: appTheme.fontSecondColor, fontSize: 14, textAlign: "center" }}>
            {t("Apply for taxi access from this account")}
          </Text>
        ) : null}
      </View>
      <RegistrationLink />
      <LocationShareCard />
      <LogoutButton />
    </ScrollView>
  );
}
