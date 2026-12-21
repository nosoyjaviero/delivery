import { useContext, useEffect, useLayoutEffect, useState } from "react";

import { Ionicons } from "@expo/vector-icons";

import { useNavigation } from "@react-navigation/native";

import { useLocalSearchParams, useRouter } from "expo-router";
import { useLocationContext } from "../context/global/location.context";
import { useApptheme } from "../context/global/theme.context";
import UserContext from "../context/global/user.context";

const getMapPoint = (
  latitudeValue?: string | number | null,
  longitudeValue?: string | number | null,
) => {
  if (
    latitudeValue === null ||
    latitudeValue === undefined ||
    latitudeValue === "" ||
    longitudeValue === null ||
    longitudeValue === undefined ||
    longitudeValue === ""
  ) {
    return null;
  }
  const latitude = Number(latitudeValue);
  const longitude = Number(longitudeValue);
  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    Math.abs(latitude) > 90 ||
    Math.abs(longitude) > 180 ||
    (latitude === 0 && longitude === 0)
  ) {
    return null;
  }
  return { latitude, longitude };
};

const useOrderDetail = () => {
  // Hooks
  const { appTheme } = useApptheme();
  const navigation = useNavigation();
  const router = useRouter();
  const params = useLocalSearchParams<{ itemId?: string; tab?: string }>();
  const [tab] = useState(params?.tab);
  const [orderID] = useState(params?.itemId);
  const { assignedOrders, loadingAssigned } = useContext(UserContext);
  // Resolve the order from the cached assignedOrders by id (only itemId + tab
  // are passed as route params). Seed the initial value synchronously so the
  // screen renders with data on first paint when the cache is already warm.
  const [order, setOrder] = useState(() =>
    assignedOrders?.find((o) => o._id === params?.itemId),
  );
  const { location } = useLocationContext();

  const [distance, setDistance] = useState<number | null>(null);
  const [duration, setDuration] = useState<number | null>(null);

  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: null,
      headerTitle: null,
      headerLeft: () => (
        <Ionicons
          onPress={() => router.replace("/(tabs)/home/orders")}
          name="chevron-back"
          size={24}
          color={appTheme.fontMainColor}
        />
      ),
    });
  }, [navigation, router, appTheme]);

  useEffect(() => {
    if (!loadingAssigned) {
      setOrder(assignedOrders?.find((o) => o._id === orderID));
    }
  }, [loadingAssigned, assignedOrders]);
  const deliveryAddressPin = {
    label:
      order?.deliveryAddress?.deliveryAddress?.trim() || "Customer address",
    location: getMapPoint(
      order?.deliveryAddress?.location?.coordinates?.[1],
      order?.deliveryAddress?.location?.coordinates?.[0],
    ),
  };
  const restaurantAddressPin = {
    label:
      order?.restaurant?.address?.trim() ||
      order?.restaurant?.name ||
      "Restaurant",
    location: getMapPoint(
      order?.restaurant?.location?.coordinates?.[1],
      order?.restaurant?.location?.coordinates?.[0],
    ),
  };
  const locationPin = {
    label: "Current Location",
    location: getMapPoint(location?.latitude, location?.longitude),
  };

  return {
    locationPin,
    restaurantAddressPin,
    deliveryAddressPin,
    distance,
    setDistance,
    duration,
    setDuration,
    loadingAssigned,
    navigation,
    orderID,
    order,
    tab,
  };
};

export default useOrderDetail;
