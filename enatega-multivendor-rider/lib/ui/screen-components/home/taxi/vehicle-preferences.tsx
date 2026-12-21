import { gql, useMutation, useQuery } from "@apollo/client";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, Switch, Text, View } from "react-native";
import { useTranslation } from "react-i18next";

import { TAXI_DRIVER_FIELDS, TAXI_DRIVER_STATE, TAXI_VEHICLE_TYPES } from "@/lib/apollo/queries/taxi.query";
import { useApptheme } from "@/lib/context/global/theme.context";
import { ITaxiDriverState } from "@/lib/utils/interfaces/taxi.interface";
import { getTaxiErrorInfo } from "@/lib/utils/taxi";

const UPDATE_PREFERENCES = gql`
  ${TAXI_DRIVER_FIELDS}
  mutation TaxiUpdatePreferences($vehicleTypeId: ID!, $wheelchairAccessible: Boolean!, $offersShared: Boolean!, $offersPrivate: Boolean!) {
    taxiUpdatePreferences(vehicleTypeId: $vehicleTypeId, wheelchairAccessible: $wheelchairAccessible, offersShared: $offersShared, offersPrivate: $offersPrivate) {
      ...TaxiDriverFields
    }
  }
`;

export default function VehiclePreferences({ driver }: { driver: ITaxiDriverState }) {
  const { appTheme } = useApptheme();
  const { t } = useTranslation();
  const [typeId, setTypeId] = useState(driver.vehicleTypeId ?? "");
  const [accessible, setAccessible] = useState(driver.wheelchairAccessible);
  const [shared, setShared] = useState(driver.offersShared);
  const [privateRide, setPrivateRide] = useState(driver.offersPrivate);
  const [message, setMessage] = useState("");
  const { data, error, loading } = useQuery<{ taxiVehicleTypes: { id: string; name: string }[] }>(TAXI_VEHICLE_TYPES);
  const [update, { loading: saving }] = useMutation<{ taxiUpdatePreferences: ITaxiDriverState }>(UPDATE_PREFERENCES);

  useEffect(() => {
    setTypeId(driver.vehicleTypeId ?? "");
    setAccessible(driver.wheelchairAccessible);
    setShared(driver.offersShared);
    setPrivateRide(driver.offersPrivate);
  }, [driver.vehicleTypeId, driver.wheelchairAccessible, driver.offersShared, driver.offersPrivate]);

  const save = async () => {
    setMessage("");
    try {
      await update({
        variables: { vehicleTypeId: typeId, wheelchairAccessible: accessible, offersShared: shared, offersPrivate: privateRide },
        update(cache, result) {
          if (result.data?.taxiUpdatePreferences) {
            cache.writeQuery({ query: TAXI_DRIVER_STATE, data: { taxiDriverState: result.data.taxiUpdatePreferences } });
          }
        },
      });
      setMessage(t("Vehicle preferences saved"));
    } catch (err) {
      setMessage(getTaxiErrorInfo(err).message || t("Could not save vehicle preferences"));
    }
  };

  return (
    <View style={{ backgroundColor: appTheme.cartContainer, borderRadius: 16, padding: 16, gap: 12 }}>
      <Text style={{ color: appTheme.fontMainColor, fontSize: 18, fontWeight: "700" }}>{t("My vehicle")}</Text>
      <Text style={{ color: appTheme.fontSecondColor }}>{t("Choose your vehicle type")}</Text>
      {loading ? <ActivityIndicator /> : null}
      {error ? <Text accessibilityRole="alert" style={{ color: "#b91c1c" }}>{t("Could not load vehicle types")}</Text> : null}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {data?.taxiVehicleTypes.map((type) => (
          <Pressable key={type.id} accessibilityRole="radio" accessibilityState={{ checked: type.id === typeId }} onPress={() => setTypeId(type.id)} style={{ borderWidth: 1, borderColor: appTheme.primary, borderRadius: 12, padding: 10, backgroundColor: type.id === typeId ? appTheme.primary : "transparent" }}>
            <Text style={{ color: type.id === typeId ? appTheme.black : appTheme.fontMainColor }}>{type.name}</Text>
          </Pressable>
        ))}
      </View>
      {([
        [t("Wheelchair accessible"), accessible, setAccessible],
        [t("Shared trip"), shared, setShared],
        [t("Private trip"), privateRide, setPrivateRide],
      ] as const).map(([label, checked, onChange]) => (
        <View key={label} style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <Text style={{ color: appTheme.fontMainColor, flex: 1 }}>{label}</Text>
          <Switch accessibilityLabel={label} value={checked} onValueChange={onChange} />
        </View>
      ))}
      {message ? <Text accessibilityRole="alert" style={{ color: appTheme.fontMainColor }}>{message}</Text> : null}
      <Pressable accessibilityRole="button" disabled={!typeId || saving} onPress={() => void save()} style={{ backgroundColor: appTheme.primary, opacity: !typeId || saving ? 0.5 : 1, borderRadius: 12, padding: 12, alignItems: "center" }}>
        <Text style={{ color: appTheme.black, fontWeight: "700" }}>{saving ? t("Saving...") : t("Save vehicle")}</Text>
      </Pressable>
    </View>
  );
}
