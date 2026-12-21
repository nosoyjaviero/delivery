import { gql, useMutation, useQuery } from "@apollo/client";
import * as ImagePicker from "expo-image-picker";
import { useRouter } from "expo-router";
import { useContext, useState } from "react";
import { ScrollView, Switch, Text, TextInput, Pressable, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";

import { AuthContext } from "@/lib/context/global/auth.context";
import { useApptheme } from "@/lib/context/global/theme.context";
import { useRiderMode } from "@/lib/context/global/rider-mode.context";
import { RIDER_SERVER_MODES } from "@/lib/mode/rider-mode";
import { TAXI_VEHICLE_TYPES } from "@/lib/apollo/queries/taxi.query";
import { getTaxiErrorInfo } from "@/lib/utils/taxi";

const REGISTRATION_ENABLED = gql`query DriverRegistrationEnabled { driverRegistrationTestEnabled }`;
const SUBMIT = gql`
  mutation SubmitDriverApplication($input: DriverApplicationInput!) {
    submitDriverApplication(input: $input) { id status }
  }
`;
type Service = "DELIVERY" | "TAXI";
type Vehicle = "bicycle" | "motorbike" | "car";
type DocumentKind = "identityDocument" | "licenseDocument" | "vehicleDocument";

export default function RegistrationScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { token } = useContext(AuthContext);
  const { mode } = useRiderMode();
  const { appTheme, currentTheme } = useApptheme();
  const { data: enabled, error: enabledError, loading: checking, refetch } = useQuery<{ driverRegistrationTestEnabled: boolean }>(REGISTRATION_ENABLED, { fetchPolicy: "network-only", skip: mode !== RIDER_SERVER_MODES.MULTI });
  const { data: types, error: typesError, refetch: refetchTypes } = useQuery<{ taxiVehicleTypes: { id: string; name: string }[] }>(TAXI_VEHICLE_TYPES, { skip: mode !== RIDER_SERVER_MODES.MULTI });
  const [send, { loading }] = useMutation(SUBMIT);
  const [service, setService] = useState<Service>("DELIVERY");
  const [vehicle, setVehicle] = useState<Vehicle>("motorbike");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [plate, setPlate] = useState("");
  const [description, setDescription] = useState("");
  const [typeId, setTypeId] = useState("");
  const [seats, setSeats] = useState("4");
  const [accessible, setAccessible] = useState(false);
  const [shared, setShared] = useState(true);
  const [privateRide, setPrivateRide] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [documents, setDocuments] = useState<Partial<Record<DocumentKind, string>>>({});
  const [message, setMessage] = useState("");
  const [submitted, setSubmitted] = useState(false);

  const inputStyle = { color: appTheme.fontMainColor, borderColor: appTheme.borderLineColor, borderWidth: 1, borderRadius: 12, padding: 12 };
  const errorColor = currentTheme === "dark" ? "#fca5a5" : "#b91c1c";
  const retryTypes = () => {
    void refetchTypes().catch(() => console.warn("Taxi vehicle types check failed"));
  };
  const retryAvailability = () => {
    void refetch().catch(() => console.warn("Registration availability check failed"));
    retryTypes();
  };
  const pick = async (kind: DocumentKind) => {
    setMessage("");
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], base64: true, quality: 0.4 });
      if (result.canceled) return;
      const image = result.assets[0]?.base64;
      if (!image || image.length > Math.floor(256 * 1024 * 4 / 3) + 8) {
        setMessage(t("Choose a JPG or PNG smaller than 256 KB"));
        return;
      }
      setDocuments((current) => ({ ...current, [kind]: image }));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : t("Could not select document"));
    }
  };
  const submit = async () => {
    setMessage("");
    if (!documents.identityDocument || !documents.licenseDocument || !documents.vehicleDocument || !confirmed) {
      setMessage(t("Attach all three test images and confirm they are fictional"));
      return;
    }
    if (service === "TAXI" && (!typeId || !/^(?:[1-9]|1[0-2])$/.test(seats))) {
      setMessage(t("Select a car type and 1 to 12 seats"));
      return;
    }
    try {
      await send({ variables: { input: {
        service, ...(!token ? { name, email, phone, password } : {}),
        vehicleType: vehicle, vehiclePlate: plate, vehicleDescription: description,
        ...(service === "TAXI" ? {
          taxiVehicleTypeId: typeId, seatsTotal: Number(seats),
          wheelchairAccessible: accessible, offersShared: shared, offersPrivate: privateRide,
        } : {}),
        ...documents, syntheticDataConfirmed: confirmed,
      } } });
      setDocuments({});
      setPassword("");
      setSubmitted(true);
    } catch (error) {
      setMessage(getTaxiErrorInfo(error).message || t("Could not send application"));
    }
  };
  const choice = (label: string, selected: boolean, action: () => void) => (
    <Pressable key={label} accessibilityRole="radio" accessibilityState={{ checked: selected }} onPress={action} style={{ borderWidth: 1, borderColor: appTheme.primary, borderRadius: 10, padding: 10, backgroundColor: selected ? appTheme.primary : "transparent" }}>
      <Text style={{ color: selected ? appTheme.black : appTheme.fontMainColor }}>{label}</Text>
    </Pressable>
  );
  const textField = (label: string, value: string, onChangeText: (value: string) => void, options?: { secureTextEntry?: boolean; keyboardType?: "email-address" | "phone-pad" | "numeric" }) => (
    <View style={{ gap: 5 }}>
      <Text style={{ color: appTheme.fontMainColor, fontWeight: "600" }}>{label}</Text>
      <TextInput accessibilityLabel={label} style={inputStyle} value={value} onChangeText={onChangeText} autoCapitalize={options?.keyboardType === "email-address" ? "none" : "sentences"} {...options} />
    </View>
  );
  const toggle = (label: string, value: boolean, onValueChange: (value: boolean) => void) => (
    <View key={label} style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
      <Text style={{ color: appTheme.fontMainColor, flex: 1 }}>{label}</Text>
      <Switch accessibilityLabel={label} value={value} onValueChange={onValueChange} />
    </View>
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: appTheme.screenBackground }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 16, paddingBottom: 60 }}>
        <Pressable onPress={() => router.back()} accessibilityRole="button"><Text style={{ color: appTheme.primary }}>‹ {t("Back")}</Text></Pressable>
        <Text style={{ fontSize: 24, fontWeight: "800", color: appTheme.fontMainColor }}>{t("Driver application")}</Text>
        {mode !== RIDER_SERVER_MODES.MULTI ? <Text style={{ color: appTheme.fontMainColor }}>{t("Registration is for multivendor mode")}</Text> : null}
        {checking ? <Text style={{ color: appTheme.fontMainColor }}>{t("Loading...")}</Text> : null}
        {enabledError ? (
          <View style={{ gap: 10, alignItems: "flex-start" }}>
            <Text accessibilityRole="alert" style={{ color: errorColor }}>{t("Could not check registration availability")}</Text>
            <Pressable accessibilityRole="button" onPress={retryAvailability} style={{ borderColor: appTheme.primary, borderWidth: 1, borderRadius: 10, padding: 10 }}>
              <Text style={{ color: appTheme.fontMainColor }}>{t("Retry registration check")}</Text>
            </Pressable>
          </View>
        ) : null}
        {mode === RIDER_SERVER_MODES.MULTI && !checking && !enabledError && !enabled?.driverRegistrationTestEnabled ? <Text style={{ color: appTheme.fontMainColor }}>{t("Test registration disabled")}</Text> : null}
        {submitted ? (
          <View style={{ gap: 16, alignItems: "flex-start" }}>
            <Text accessibilityRole="alert" style={{ color: appTheme.fontMainColor, fontWeight: "700" }}>{t("Application sent for review")}</Text>
            <Pressable accessibilityRole="button" onPress={() => router.replace("/login")} style={{ backgroundColor: appTheme.primary, borderRadius: 12, padding: 14, alignItems: "center" }}>
              <Text style={{ color: appTheme.black, fontWeight: "700" }}>{t("Login")}</Text>
            </Pressable>
          </View>
        ) : !checking && !enabledError && enabled?.driverRegistrationTestEnabled && mode === RIDER_SERVER_MODES.MULTI ? (
          <View style={{ gap: 14 }}>
            <Text style={{ color: appTheme.fontMainColor, fontWeight: "700" }}>{t("What do you want to do?")}</Text>
            <View style={{ flexDirection: "row", gap: 8 }}>
              {choice(t("Deliver orders"), service === "DELIVERY", () => { setService("DELIVERY"); setVehicle("motorbike"); })}
              {choice(t("Drive a taxi"), service === "TAXI", () => { setService("TAXI"); setVehicle("car"); })}
            </View>
            {token ? <Text style={{ color: appTheme.fontSecondColor }}>{t("Application linked to current account")}</Text> : (
              <>
                {textField(t("Full name"), name, setName)}
                {textField(t("Email"), email, setEmail, { keyboardType: "email-address" })}
                {textField(t("Phone"), phone, setPhone, { keyboardType: "phone-pad" })}
                {textField(t("Password"), password, setPassword, { secureTextEntry: true })}
              </>
            )}
            {service === "DELIVERY" ? <>
              <Text style={{ color: appTheme.fontMainColor }}>{t("Delivery vehicle")}</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {choice(t("Bicycle"), vehicle === "bicycle", () => setVehicle("bicycle"))}
                {choice(t("Motorbike"), vehicle === "motorbike", () => setVehicle("motorbike"))}
                {choice(t("Car"), vehicle === "car", () => setVehicle("car"))}
              </View>
            </> : <>
              <Text style={{ color: appTheme.fontMainColor }}>{t("Choose your vehicle type")}</Text>
              {typesError ? (
                <View style={{ gap: 10, alignItems: "flex-start" }}>
                  <Text accessibilityRole="alert" style={{ color: errorColor }}>{t("Could not load vehicle types")}</Text>
                  <Pressable accessibilityRole="button" onPress={retryTypes} style={{ borderColor: appTheme.primary, borderWidth: 1, borderRadius: 10, padding: 10 }}>
                    <Text style={{ color: appTheme.fontMainColor }}>{t("Retry registration check")}</Text>
                  </Pressable>
                </View>
              ) : null}
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {types?.taxiVehicleTypes.map((type) => choice(type.name, type.id === typeId, () => setTypeId(type.id)))}
              </View>
              {textField(t("Passenger seats"), seats, setSeats, { keyboardType: "numeric" })}
              {toggle(t("Wheelchair accessible"), accessible, setAccessible)}
              {toggle(t("Shared trip"), shared, setShared)}
              {toggle(t("Private trip"), privateRide, setPrivateRide)}
            </>}
            {textField(t("Vehicle plate"), plate, setPlate)}
            {textField(t("Vehicle description"), description, setDescription)}
            <Text style={{ color: appTheme.fontMainColor, fontWeight: "700" }}>{t("Fictional documents")}</Text>
            {([
              ["identityDocument", t("Test identity image")],
              ["licenseDocument", t("Test license image")],
              ["vehicleDocument", t("Test vehicle image")],
            ] as const).map(([kind, label]) => (
              <Pressable key={kind} onPress={() => void pick(kind)} style={{ borderColor: appTheme.borderLineColor, borderWidth: 1, borderRadius: 10, padding: 12 }}>
                <Text style={{ color: appTheme.fontMainColor }}>{documents[kind] ? "✓ " : "+ "}{label}</Text>
              </Pressable>
            ))}
            {toggle(t("I confirm all data and images are fictional"), confirmed, setConfirmed)}
            {message ? <Text accessibilityRole="alert" style={{ color: errorColor }}>{message}</Text> : null}
            <Pressable disabled={loading} onPress={() => void submit()} style={{ backgroundColor: appTheme.primary, opacity: loading ? 0.5 : 1, borderRadius: 12, padding: 14, alignItems: "center" }}>
              <Text style={{ color: appTheme.black, fontWeight: "700" }}>{loading ? t("Sending...") : t("Send application")}</Text>
            </Pressable>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
