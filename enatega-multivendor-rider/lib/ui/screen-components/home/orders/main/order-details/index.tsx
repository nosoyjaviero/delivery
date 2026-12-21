/* eslint-disable @typescript-eslint/no-require-imports */
import BottomSheet, {
  BottomSheetScrollView,
  BottomSheetView,
} from "@gorhom/bottom-sheet";
import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";

import {
  Alert,
  Animated,
  Dimensions,
  Image,
  Linking,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import MapView, {
  MAP_STYLE_DARK,
  MAP_STYLE_LIGHT,
  MapViewDirections,
  Marker,
} from "@/lib/ui/useable-components/rider-map";
import type {
  LatLng,
  MapViewRef,
  RouteInstruction,
} from "@/lib/ui/useable-components/rider-map";
import RouteGuidanceCard from "@/lib/ui/useable-components/route-guidance-card";

// Methods
import { linkToMapsApp } from "@/lib/utils/methods";

// Icons
import Icons from "@expo/vector-icons/MaterialIcons";

// Screen Components
import ItemDetails from "@/lib/ui/screen-components/home/orders/main/item-details";

// Hooks
import useDetails from "@/lib/hooks/useDetail";
import useOrderDetail from "@/lib/hooks/useOrderDetails";

// Context
import { ConfigurationContext } from "@/lib/context/global/configuration.context";

// UI Components
import {
  RIDER_ORDERS,
  SINGLE_VENDOR_RIDER_ORDERS,
} from "@/lib/apollo/queries";
import { useRiderMode } from "@/lib/context/global/rider-mode.context";
import { useApptheme } from "@/lib/context/global/theme.context";
import { useUserContext } from "@/lib/context/global/user.context";
import {
  useChatNotifications,
  useUnreadChat,
} from "@/lib/context/global/chat-notification.context";
import AccordionItem from "@/lib/ui/useable-components/accordian";
import SpinnerComponent from "@/lib/ui/useable-components/spinner";
import { ChatIcon, HomeIcon } from "@/lib/ui/useable-components/svg";
import WelldoneComponent from "@/lib/ui/useable-components/well-done";
import { map_styles } from "@/lib/utils/constants/order-details";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { RIDER_SERVER_MODES } from "@/lib/mode/rider-mode";
import {
  canDeliverOrderForMode,
  canPickupOrderForMode,
  isNewOrderForMode,
} from "@/lib/utils/order-state";
import {
  orderStopsByProximity,
  type PlannedRouteStop,
} from "@/lib/utils/route-planner";

const { height } = Dimensions.get("window");
const MAX_ROUTE_RETRIES = 3;
const RETRY_BASE_DELAY_MS = 500;
const MAP_EDGE_PADDING = { top: 72, right: 48, bottom: 112, left: 48 };

// Helper function to check if coordinates are valid
// Added to prevent array bounds crashes when using invalid coordinates
const isValidCoordinate = (coord?: Partial<LatLng> | null): coord is LatLng => {
  if (!coord) return false;
  return (
    coord.latitude !== undefined &&
    coord.longitude !== undefined &&
    Number.isFinite(coord.latitude) &&
    Number.isFinite(coord.longitude) &&
    Math.abs(coord.latitude) <= 90 &&
    Math.abs(coord.longitude) <= 180 &&
    !(coord.latitude === 0 && coord.longitude === 0)
  );
};

export default function OrderDetailScreen() {
  // Ref
  const bottomSheetRef = useRef<BottomSheet>(null);
  const mapRef = useRef<MapViewRef>(null);
  const router = useRouter();

  // Context
  const configuration = useContext(ConfigurationContext);
  const retryTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const insets = useSafeAreaInsets();

  // Hooks
  const { appTheme, currentTheme } = useApptheme();
  const { t } = useTranslation();
  const { mode } = useRiderMode();
  const riderOrdersQuery =
    mode === RIDER_SERVER_MODES.SINGLE
      ? SINGLE_VENDOR_RIDER_ORDERS
      : RIDER_ORDERS;
  const {
    restaurantAddressPin,
    deliveryAddressPin,
    setDistance,
    setDuration,
    order,
    tab,
    locationPin,
  } = useOrderDetail();
  const { assignedOrders, dataProfile } = useUserContext();
  const { markChatRead } = useChatNotifications();
  const unreadChat = useUnreadChat(order?._id ?? "");
  const {
    mutateAssignOrder,
    mutateRespondRiderOffer,
    mutateOrderStatus,
    loadingAssignOrder,
    loadingRiderOffer,
    loadingOrderStatus,
  } = useDetails(order);

  // States
  const [orderId, setOrderId] = useState("");
  const [retryCount, setRetryCount] = useState(0);
  const [routeError, setRouteError] = useState(false);
  const [routeRoadNames, setRouteRoadNames] = useState<string[]>([]);
  const [routeInstructions, setRouteInstructions] = useState<RouteInstruction[]>([]);
  const retryCountRef = useRef(0);

  const routeStops = useMemo(() => {
    const orders = new Map(
      (assignedOrders ?? []).map((assignedOrder) => [assignedOrder._id, assignedOrder]),
    );
    if (order) orders.set(order._id, order);
    const stops: PlannedRouteStop[] = [];

    orders.forEach((candidate) => {
      if (
        candidate._id !== order?._id &&
        dataProfile?._id &&
        candidate.rider?._id !== dataProfile._id
      ) {
        return;
      }
      const status = candidate.orderStatus ?? "";
      const state = candidate.orderState ?? "";
      if (
        ["DELIVERED", "CANCELLED"].includes(status) ||
        ["DELIVERED", "CANCELLED"].includes(state)
      ) {
        return;
      }
      const isPickedUp =
        candidate.isPickedUp ||
        ["PICKED", "PICKED_UP", "ON_ROUTE"].includes(status) ||
        ["PICKED_UP", "ON_ROUTE"].includes(state);
      if (
        !isPickedUp &&
        !["ACCEPTED", "ASSIGNED"].includes(status) &&
        !["ACCEPTED", "ASSIGNED"].includes(state)
      ) {
        return;
      }
      const coordinates = isPickedUp
        ? candidate.deliveryAddress?.location?.coordinates
        : candidate.restaurant?.location?.coordinates;
      const longitude = Number(coordinates?.[0]);
      const latitude = Number(coordinates?.[1]);
      if (
        !Number.isFinite(latitude) ||
        !Number.isFinite(longitude) ||
        Math.abs(latitude) > 90 ||
        Math.abs(longitude) > 180 ||
        (latitude === 0 && longitude === 0)
      ) {
        return;
      }
      stops.push({
        id: `${candidate._id}:${isPickedUp ? "delivery" : "pickup"}`,
        latitude,
        longitude,
        label: `${isPickedUp ? t("Deliver order") : t("Pickup order")} #${candidate.orderId}`,
      });
    });

    const origin = isValidCoordinate(locationPin?.location)
      ? locationPin.location
      : null;
    return orderStopsByProximity(origin, stops);
  }, [assignedOrders, dataProfile?._id, locationPin?.location, order, t]);

  const nextStop = routeStops[0];
  const nextStopLatitude = nextStop?.latitude;
  const nextStopLongitude = nextStop?.longitude;
  const nextStopLocation = useMemo(() => {
    if (
      typeof nextStopLatitude !== "number" ||
      typeof nextStopLongitude !== "number"
    ) {
      return null;
    }
    return { latitude: nextStopLatitude, longitude: nextStopLongitude };
  }, [nextStopLatitude, nextStopLongitude]);
  const activeRouteCoordinates = useMemo(() => {
    const points: LatLng[] = [];
    if (isValidCoordinate(locationPin?.location)) {
      points.push(locationPin.location);
    }
    if (isValidCoordinate(nextStopLocation)) points.push(nextStopLocation);
    return points;
  }, [locationPin?.location, nextStopLocation]);

  const fitMapToCoordinates = useCallback(
    (coordinates: LatLng[], animated = true) => {
      const validCoordinates = coordinates.filter(isValidCoordinate);
      if (validCoordinates.length < 2) return;
      mapRef.current?.fitToCoordinates(validCoordinates, {
        edgePadding: MAP_EDGE_PADDING,
        animated,
      });
    },
    [],
  );

  // Ref
  const latitude = useRef(
    new Animated.Value(locationPin.location?.latitude ?? 0),
  ).current;
  const longitude = useRef(
    new Animated.Value(locationPin.location?.longitude ?? 0),
  ).current;
  // Last coordinates the marker was moved to, so we only animate on real changes
  const lastMarkerLocation = useRef<LatLng | null>(null);

  // Handler
  const moveMarker = useCallback((newLocation: LatLng) => {
    // Safety check for valid coordinates before starting animation
    // This prevents trying to animate to invalid coordinates which could cause crashes
    if (!isValidCoordinate(newLocation)) {
      console.warn("Attempted to move marker to invalid location", newLocation);
      return;
    }

    // Use a single animation group to prevent potential race conditions
    // This prevents array index issues by ensuring animations stay in sync
    Animated.parallel([
      Animated.timing(latitude, {
        toValue: newLocation.latitude,
        duration: 2000,
        useNativeDriver: false,
      }),
      Animated.timing(longitude, {
        toValue: newLocation.longitude,
        duration: 2000,
        useNativeDriver: false,
      }),
    ]).start();
  }, [latitude, longitude]);

  useEffect(() => {
    return () => {
      if (retryTimeoutRef.current) {
        clearTimeout(retryTimeoutRef.current);
        retryTimeoutRef.current = null;
      }
    };
  }, []);

  const clearRouteRetry = useCallback(() => {
    if (retryTimeoutRef.current) {
      clearTimeout(retryTimeoutRef.current);
      retryTimeoutRef.current = null;
    }
  }, []);

  const resetRouteRetry = useCallback(() => {
    clearRouteRetry();
    retryCountRef.current = 0;
    setRetryCount(0);
  }, [clearRouteRetry]);

  const scheduleRouteRetry = useCallback(() => {
    if (retryCountRef.current >= MAX_ROUTE_RETRIES) {
      return;
    }

    if (retryTimeoutRef.current) {
      return;
    }

    const nextAttempt = retryCountRef.current + 1;
    retryTimeoutRef.current = setTimeout(() => {
      retryTimeoutRef.current = null;
      retryCountRef.current = nextAttempt;
      setRetryCount(nextAttempt);
    }, RETRY_BASE_DELAY_MS * nextAttempt);
  }, []);

  const handleRouteReady = useCallback(
    (result: {
      distance?: number;
      duration?: number;
      coordinates?: LatLng[];
      roadNames?: string[];
      instructions?: RouteInstruction[];
    }) => {
      setRouteError(false);
      setRouteRoadNames(result.roadNames ?? []);
      setRouteInstructions(result.instructions ?? []);
      if (result?.distance) {
        setDistance(result.distance);
        setDuration(result.duration ?? null);
      }

      if (result.coordinates?.length) {
        fitMapToCoordinates(result.coordinates);
      }

      resetRouteRetry();
    },
    [
      fitMapToCoordinates,
      resetRouteRetry,
      setDistance,
      setDuration,
      setRouteError,
    ],
  );

  const handleRouteError = useCallback(
    (label: string) => (error: unknown) => {
      console.warn(`${label} route error:`, error);
      setRouteError(true);
      setRouteRoadNames([]);
      setRouteInstructions([]);

      if (String(error).includes("NOT_FOUND")) {
        scheduleRouteRetry();
        return;
      }

      clearRouteRetry();
    },
    [scheduleRouteRetry, clearRouteRetry],
  );

  const handleDeliveryRouteError = useMemo(
    () => handleRouteError("Delivery"),
    [handleRouteError],
  );

  const openMaps = () => {
    const isDelivery =
      ["PICKED", "DELIVERED"].includes(order?.orderStatus ?? "") ||
      ["PICKED_UP", "ON_ROUTE", "DELIVERED"].includes(
        order?.orderState ?? "",
      );
    const point =
      nextStopLocation ??
      (isDelivery
        ? deliveryAddressPin?.location
        : restaurantAddressPin?.location);
    if (!isValidCoordinate(point)) {
      Alert.alert(
        t("Navigation Error"),
        t(
          isDelivery
            ? "Delivery location is unavailable."
            : "Restaurant location is unavailable.",
        ),
      );
      return;
    }
    const destination = `${point.latitude},${point.longitude}`;
    const mapsUrl =
      Platform.OS === "ios"
        ? `maps://?daddr=${encodeURIComponent(destination)}`
        : `geo:0,0?q=${encodeURIComponent(destination)}`;
    Linking.openURL(mapsUrl).catch(() => {
      Alert.alert(t("Navigation Error"), t("Could not open maps application"));
    });
  };

  // Move the marker only when the rider's coordinates actually change,
  // instead of re-animating on a timer to often-identical positions
  useEffect(() => {
    if (!locationPin?.location || !isValidCoordinate(locationPin.location)) {
      console.warn("Location pin is invalid or missing:", locationPin);
      return;
    }

    const next = {
      latitude: locationPin.location.latitude,
      longitude: locationPin.location.longitude,
    };
    const prev = lastMarkerLocation.current;

    if (!prev) {
      // Initial positioning (without animation)
      latitude.setValue(next.latitude);
      longitude.setValue(next.longitude);
    } else if (
      prev.latitude !== next.latitude ||
      prev.longitude !== next.longitude
    ) {
      moveMarker(next);
    }

    lastMarkerLocation.current = next;
  }, [latitude, locationPin, longitude, moveMarker]);

  useEffect(() => {
    return () => {
      latitude.stopAnimation();
      longitude.stopAnimation();
    };
  }, [latitude, longitude]);

  useEffect(() => {
    fitMapToCoordinates(activeRouteCoordinates);
  }, [activeRouteCoordinates, fitMapToCoordinates]);

  if (!order) return;

  const hasValidRiderLocation = isValidCoordinate(locationPin?.location);
  const hasValidRestaurantLocation = isValidCoordinate(
    restaurantAddressPin?.location,
  );
  const hasValidDeliveryLocation = isValidCoordinate(
    deliveryAddressPin?.location,
  );
  const deliveryLocation = isValidCoordinate(deliveryAddressPin?.location)
    ? deliveryAddressPin.location
    : null;
  const restaurantLocation = isValidCoordinate(restaurantAddressPin?.location)
    ? restaurantAddressPin.location
    : null;
  const initialMapLocation = hasValidRiderLocation
    ? locationPin.location
    : isValidCoordinate(nextStopLocation)
      ? nextStopLocation
      : hasValidRestaurantLocation
        ? restaurantAddressPin.location
        : hasValidDeliveryLocation
          ? deliveryAddressPin.location
          : null;

  return (
    <>
      <GestureHandlerRootView
        className="flex-1"
        style={{ backgroundColor: appTheme.themeBackground, height: "100%" }}
      >
        <View
          style={{
            height: height * 0.5,
            backgroundColor: "transparent",
          }}
        >
          {/* <Button title="Open in Maps" onPress={openMaps} /> */}
          <View
            style={{
              alignItems: "center",
              justifyContent: "center",

              width: 48,
              height: 48,
              borderRadius: 24,
              backgroundColor: appTheme.mapControlBackground,
              borderColor: appTheme.borderLineColor,
              borderWidth: StyleSheet.hairlineWidth,
              position: "absolute",
              top: 16,
              end: 12,
              zIndex: 1,
              elevation: 3,
              shadowColor: appTheme.black,
              shadowOffset: { width: 0, height: 2 },
              shadowOpacity: 0.18,
              shadowRadius: 4,
            }}
          >
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={t("Open in Maps")}
              className="h-12 w-12 items-center justify-center"
              onPress={openMaps}
            >
              <Icons
                name="navigation"
                size={26}
                color={appTheme.fontMainColor}
              />
            </TouchableOpacity>
          </View>
          {initialMapLocation ? (
            <View style={{ flex: 1 }}>
              <MapView
                ref={mapRef}
                style={{
                  width: "100%",
                  height: "100%",
                  backgroundColor: appTheme.themeBackground,
                }}
                mapStyleUrl={
                  currentTheme === "dark" ? MAP_STYLE_DARK : MAP_STYLE_LIGHT
                }
                showsUserLocation
                showsCompass
                zoomEnabled
                rotateEnabled={false}
                mapPadding={{ top: 64, right: 16, bottom: 96, left: 16 }}
                onMapReady={() =>
                  fitMapToCoordinates(activeRouteCoordinates, false)
                }
                initialRegion={{
                  latitude: initialMapLocation.latitude,
                  longitude: initialMapLocation.longitude,
                  latitudeDelta: 0.0922,
                  longitudeDelta: 0.0421,
                }}
              >
                {deliveryLocation && (
                  <Marker
                    coordinate={deliveryLocation}
                    title={deliveryAddressPin.label}
                    onPress={() => {
                      linkToMapsApp(deliveryLocation, deliveryAddressPin.label);
                    }}
                  >
                    <Image
                      source={require("@/lib/assets/home_icon.png")}
                      style={{ height: 35, width: 32 }}
                    />
                  </Marker>
                )}
                {restaurantLocation && (
                  <Marker
                    coordinate={restaurantLocation}
                    title={t("Restaurant")}
                    onPress={() => {
                      linkToMapsApp(
                        restaurantLocation,
                        restaurantAddressPin.label,
                      );
                    }}
                  >
                    <Image
                      source={require("@/lib/assets/rest_icon.png")}
                      style={{ height: 35, width: 32 }}
                    />
                  </Marker>
                )}
                {/* Added multiple validation checks for rider marker to prevent array index errors */}
                {locationPin?.location &&
                  isValidCoordinate(locationPin.location) && (
                    <Marker.Animated
                      coordinate={{ latitude, longitude }}
                      title="Rider"
                      description={t("This is rider's location")}
                      onPress={() => {
                        if (
                          locationPin?.location &&
                          isValidCoordinate(locationPin.location)
                        ) {
                          linkToMapsApp(locationPin.location, locationPin.label);
                        }
                      }}
                    >
                      <Image
                        source={require("@/lib/assets/rider_icon.png")}
                        style={{ height: 35, width: 32 }}
                      />
                    </Marker.Animated>
                  )}

                {isValidCoordinate(locationPin?.location) &&
                  isValidCoordinate(nextStopLocation) && (
                    <MapViewDirections
                      key={`active-route-${nextStop?.id}-${retryCount}`}
                      origin={locationPin.location}
                      destination={nextStopLocation}
                      strokeWidth={5}
                      strokeColor={appTheme.mapRoute}
                      onReady={handleRouteReady}
                      onError={handleDeliveryRouteError}
                    />
                  )}
                {/* <Button title="Open in Maps" onPress={openMaps} /> */}
              </MapView>
              {nextStop && (
                <View
                  pointerEvents="none"
                  style={{
                    position: "absolute",
                    top: 8,
                    left: 12,
                    right: 60,
                  }}
                >
                  <RouteGuidanceCard
                    stops={routeStops}
                    instructions={routeInstructions}
                  />
                </View>
              )}
              {routeRoadNames.length > 0 && (
                <View
                  pointerEvents="none"
                  style={{
                    position: "absolute",
                    top: 156,
                    left: 12,
                    right: 60,
                    borderRadius: 8,
                    padding: 8,
                    backgroundColor: "rgba(255,255,255,0.94)",
                  }}
                >
                  <Text
                    numberOfLines={2}
                    style={{ color: "#18213d", fontSize: 12 }}
                  >
                    Vías: {routeRoadNames.slice(0, 4).join(" · ")}
                  </Text>
                </View>
              )}
              {routeError && (
                <View
                  pointerEvents="none"
                  style={{
                    position: "absolute",
                    bottom: 8,
                    left: 12,
                    right: 12,
                    borderRadius: 8,
                    padding: 8,
                    backgroundColor: "rgba(255,255,255,0.92)",
                  }}
                >
                  <Text
                    style={{
                      color: "#8f2d13",
                      fontSize: 12,
                      textAlign: "center",
                    }}
                  >
                    {t("Route unavailable. Check the backend connection.")}
                  </Text>
                </View>
              )}
            </View>
          ) : (
            <View className="flex-1 justify-center items-center gap-y-3">
              <Text className="text-3xl">{t("Map not loaded.")}</Text>
              <Text
                className="text-lg "
                style={{ color: appTheme.fontSecondColor }}
              >
                {t("Location data is unavailable.")}
              </Text>
            </View>
          )}
        </View>

        <BottomSheet
          ref={bottomSheetRef}
          index={0} // Initially, the sheet starts at 50% height (snap point 0)
          snapPoints={["50%"]} // Snap points: 50%
          backgroundStyle={map_styles.backgroundStyle} // Optional, to style the background
          animateOnMount={true} // Ensure that the initial animation is applied
          handleIndicatorStyle={{
            backgroundColor: "transparent",
          }}
          enableDynamicSizing
          enableOverDrag={false}
          maxDynamicContentSize={height * 0.8} // Set a maximum dynamic content size (optional)
        >
          <BottomSheetView
            className="flex-1  border p-1.5 rounded-lg"
            style={{
              backgroundColor: appTheme.themeBackground,
              borderColor: appTheme.borderLineColor,
            }}
          >
            <BottomSheetScrollView
              className="p-2"
              showsVerticalScrollIndicator={false}
              style={{ backgroundColor: appTheme.themeBackground }}
            >
              {/* Order ID */}
              <View className="flex-row justify-between mb-4">
                <Text
                  className="font-bold "
                  style={{ color: appTheme.fontSecondColor }}
                >
                  {t("Order ID")}
                </Text>
                <Text style={{ color: appTheme.fontMainColor }}>
                  #{order?.orderId ?? "-"}
                </Text>
              </View>

              <View className="flex-1 flex-row justify-start items-center gap-x-4 mb-4">
                <Image
                  source={
                    order?.restaurant?.image
                      ? { uri: order?.restaurant?.image }
                      : require("../../../../../../assets/images/placeholder.jpg")
                  }
                  style={{ width: 32, height: 30, borderRadius: 8 }}
                />

                {order?.restaurant?.name && (
                  <Text
                    className="font-[Inter] text-lg font-bold leading-7 text-left underline-offset-auto decoration-skip-ink "
                    style={{ color: appTheme.fontMainColor }}
                  >
                    {order?.restaurant?.name}
                  </Text>
                )}
              </View>

              {/* Pickup Address */}
              <View className="w-[90%] flex-row items-center gap-x-2 mb-4">
                <View>
                  <HomeIcon
                    width={30}
                    height={30}
                    color={appTheme.fontMainColor}
                  />
                </View>
                <View>
                  <Text
                    className="font-[Inter] text-base font-semibold leading-6 text-left underline-offset-auto decoration-skip-ink "
                    style={{ color: appTheme.fontSecondColor }}
                  >
                    {t("Pickup Address")}
                  </Text>
                  <Text
                    className="font-[Inter] text-base font-bold leading-6 text-left underline-offset-auto decoration-skip-ink "
                    style={{ color: appTheme.fontMainColor }}
                  >
                    {order?.restaurant?.address ?? "-"}
                  </Text>
                </View>
              </View>

              {/* Payment Method */}
              <View className="flex-1 flex-row justify-between items-center mb-4">
                <Text
                  className="font-[Inter] text-[16px] text-base font-[500]"
                  style={{ color: appTheme.fontSecondColor }}
                >
                  {t("Payment Method")}
                </Text>
                <Text
                  className="font-[Inter] text-base font-semibold  text-left underline-offset-auto decoration-skip-ink   mr-2"
                  style={{ color: appTheme.fontMainColor }}
                >
                  {order?.paymentMethod}
                </Text>
              </View>

              {/* Order Amount */}
              <View className="w-[99%] flex-row justify-between">
                <Text
                  className="flex-1 font-[Inter] text-[16px] text-base font-[500] "
                  style={{ color: appTheme.fontSecondColor }}
                >
                  {t("Order Amount")}
                </Text>

                <Text
                  className="flex-1 font-[Inter] font-semibold text-right "
                  style={{ color: appTheme.fontMainColor }}
                >
                  {configuration?.currencySymbol}
                  {order?.orderAmount}
                  {order?.paymentStatus === "PAID"
                    ? t("Paid")
                    : t("(Not paid yet)")}
                </Text>
              </View>

              {/* Divider */}
              <View className="flex-1 h-[1px] mb-4" />

              <AccordionItem title={t("Order Details")}>
                {order && <ItemDetails orderData={order} tab={tab} />}
              </AccordionItem>

              {tab === "processing" && (
                <TouchableOpacity
                  className="h-14 rounded-3xl py-3 w-full mt-4"
                  style={{ backgroundColor: appTheme.themeBackground, borderWidth: 1, borderColor: appTheme.borderLineColor }}
                  onPress={() => {
                    if (order?._id) markChatRead(order._id);
                    router.push({
                      pathname: "/chat",
                      params: {
                        phoneNumber: order?.user?.phone,
                        orderId: order?.orderId,
                        id: order?._id,
                      },
                    })
                  }}
                >
                  <View className="flex-row items-center justify-center gap-x-3">
                    <View>
                      <ChatIcon
                        width={24}
                        height={24}
                        color={appTheme.fontMainColor}
                      />
                      {!!unreadChat?.count && (
                        <View
                          style={{
                            position: "absolute",
                            top: -8,
                            end: -12,
                            minWidth: 18,
                            height: 18,
                            paddingHorizontal: 4,
                            borderRadius: 9,
                            alignItems: "center",
                            justifyContent: "center",
                            backgroundColor: appTheme.orderUncomplete,
                          }}
                        >
                          <Text
                            style={{
                              color: appTheme.white,
                              fontSize: 10,
                              fontWeight: "700",
                            }}
                          >
                            {unreadChat.count > 99 ? "99+" : unreadChat.count}
                          </Text>
                        </View>
                      )}
                    </View>
                    <Text
                      className="text-center text-lg font-medium"
                      style={{ color: appTheme.fontMainColor }}
                    >
                      {t("Chat")}
                    </Text>
                  </View>
                </TouchableOpacity>
              )}

              {/* Pick up Button */}
              {tab === "processing" && canPickupOrderForMode(order, mode) && (
                <TouchableOpacity
                  className="h-14 rounded-3xl py-3 w-full mt-4 mb-10"
                  style={{ backgroundColor: appTheme.primary }}
                  disabled={loadingOrderStatus}
                  onPress={() =>
                    mutateOrderStatus({
                      variables: { id: order?._id, status: "PICKED" },
                    })
                  }
                >
                  {loadingOrderStatus ? (
                    <SpinnerComponent color="white" />
                  ) : (
                    <Text
                      className="text-center  text-lg font-medium"
                      style={{ color: appTheme.black }}
                    >
                      {t("Pick up")}
                    </Text>
                  )}
                </TouchableOpacity>
              )}

              {tab == "processing" && canDeliverOrderForMode(order, mode) && (
                <TouchableOpacity
                  className="h-14 rounded-3xl py-3 w-full mt-4 mb-10"
                  style={{ backgroundColor: appTheme.primary }}
                  disabled={loadingOrderStatus}
                  onPress={() => {
                    const isUnpaid = order?.paymentStatus !== "PAID";
                    const amountNote = isUnpaid
                      ? `\n\n${t("Confirm you have collected")} ${configuration?.currencySymbol ?? ""}${order?.orderAmount}.`
                      : "";
                    Alert.alert(
                      t("Mark as Delivered?"),
                      `${t("This completes the order and cannot be undone.")}${amountNote}`,
                      [
                        { text: t("Cancel"), style: "cancel" },
                        {
                          text: t("Mark as Delivered"),
                          onPress: async () => {
                            await mutateOrderStatus({
                              variables: {
                                id: order?._id,
                                status: "DELIVERED",
                              },
                              onCompleted: () => {
                                setOrderId(order?.orderId);
                              },
                            });
                          },
                        },
                      ],
                    );
                  }}
                >
                  {loadingOrderStatus ? (
                    <SpinnerComponent color="white" />
                  ) : (
                    <Text
                      className="text-center text-lg font-medium"
                      style={{ color: appTheme.black }}
                    >
                      {t("Mark as Delivered")}
                    </Text>
                  )}
                </TouchableOpacity>
              )}

              {tab === "new_orders" && isNewOrderForMode(order, mode) && (
                <View
                  style={{
                    paddingBottom:
                      Platform.OS === "ios"
                        ? insets.bottom
                        : insets.bottom + 10,
                    gap: 12,
                  }}
                >
                  <Text
                    className="text-center"
                    style={{ color: appTheme.fontMainColor }}
                  >
                    {t("Respond within 30 seconds")}
                  </Text>
                  <View style={{ flexDirection: "row", gap: 12 }}>
                    <TouchableOpacity
                      className="flex-1 h-14 rounded-3xl py-3 items-center justify-center"
                      style={{ backgroundColor: appTheme.primary }}
                      disabled={loadingAssignOrder || loadingRiderOffer}
                      onPress={() =>
                        mutateAssignOrder({
                          variables: { id: order?._id },
                          refetchQueries: [{ query: riderOrdersQuery }],
                        })
                      }
                    >
                      {loadingAssignOrder ? (
                        <SpinnerComponent color="white" />
                      ) : (
                        <Text
                          className="text-center text-lg font-medium"
                          style={{ color: appTheme.black }}
                        >
                          {t("Accept")}
                        </Text>
                      )}
                    </TouchableOpacity>
                    <TouchableOpacity
                      className="flex-1 h-14 rounded-3xl py-3 items-center justify-center"
                      style={{
                        borderWidth: 1,
                        borderColor: appTheme.primary,
                      }}
                      disabled={loadingAssignOrder || loadingRiderOffer}
                      onPress={() =>
                        mutateRespondRiderOffer({
                          variables: {
                            orderId: order.orderId,
                            accept: false,
                          },
                        })
                      }
                    >
                      {loadingRiderOffer ? (
                        <SpinnerComponent color={appTheme.primary} />
                      ) : (
                        <Text
                          className="text-center text-lg font-medium"
                          style={{ color: appTheme.primary }}
                        >
                          {t("Reject")}
                        </Text>
                      )}
                    </TouchableOpacity>
                  </View>
                </View>
              )}
            </BottomSheetScrollView>
          </BottomSheetView>
        </BottomSheet>
      </GestureHandlerRootView>
      {
        <WelldoneComponent
          orderId={orderId}
          setOrderId={setOrderId}
          status={order?.orderStatus === "DELIVERED" ? "Delivered" : ""}
        />
      }
    </>
  );
}
