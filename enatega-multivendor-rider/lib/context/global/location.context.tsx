import {
  ApolloClient,
  NormalizedCacheObject,
  useApolloClient,
} from "@apollo/client";
import * as Location from "expo-location";
import { AppState, Platform } from "react-native";
import React, {
  useCallback,
  useState,
  useEffect,
  useContext,
  useRef,
  useMemo,
} from "react";

import {
  UPDATE_LOCATION,
  UPDATE_LOCATION_MULTI_VENDOR,
} from "@/lib/apollo/mutations/rider.mutation";
import getEnvVars from "@/environment";
import { getSecureItem } from "@/lib/services/secure-storage";
import PublicAccessTokenService from "@/lib/services/public-access-token.service";
import {
  startBackgroundLocation,
  stopBackgroundLocation,
} from "@/lib/services/background-location";
import { AuthContext } from "@/lib/context/global/auth.context";
import { useUserContext } from "@/lib/context/global/user.context";
import { useTaxiDriver } from "@/lib/context/global/taxi-driver.context";
import { IOrder } from "@/lib/utils/interfaces/order.interface";
import { useRiderMode } from "@/lib/context/global/rider-mode.context";
import { RIDER_SERVER_MODES } from "@/lib/mode/rider-mode";

import {
  ICoodinates,
  ILocationContextProps,
  ILocationProviderProps,
} from "@/lib/utils/interfaces";

const LocationContext = React.createContext<ILocationContextProps>(
  {} as ILocationContextProps,
);

// A high-accuracy GPS watcher only runs during active deliveries or taxi trips. An idle rider
// who is available publishes a single balanced fix every minute while the app is
// in the foreground, which is enough for dispatchers to find them.
const ACTIVE_TRACKING_OPTIONS: Location.LocationOptions = {
  accuracy: Location.Accuracy.High,
  distanceInterval: 25,
  timeInterval: 10000,
};
const IDLE_PUBLISH_INTERVAL_MS = 60000;

type LastLocationFix = ICoodinates & { recordedAt: number };

const distanceMeters = (from: ICoodinates, to: ICoodinates) => {
  const fromLatitude = Number(from.latitude);
  const fromLongitude = Number(from.longitude);
  const toLatitude = Number(to.latitude);
  const toLongitude = Number(to.longitude);
  const radians = (value: number) => (value * Math.PI) / 180;
  const latitudeDelta = radians(toLatitude - fromLatitude);
  const longitudeDelta = radians(toLongitude - fromLongitude);
  const a =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(radians(fromLatitude)) *
      Math.cos(radians(toLatitude)) *
      Math.sin(longitudeDelta / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

export const LocationProvider = ({ children }: ILocationProviderProps) => {
  const locationListener = useRef<Location.LocationSubscription | undefined>(
    undefined,
  );
  const previousLocationRef = useRef<LastLocationFix | null>(null);
  const [locationPermission, setLocationPermission] = useState(false);
  const [backgroundLocationPermission, setBackgroundLocationPermission] =
    useState(false);
  const [
    isBackgroundLocationDisclosureVisible,
    setBackgroundDisclosureVisible,
  ] = useState(false);
  const [dismissedDeliveryKey, setDismissedDeliveryKey] = useState<
    string | null
  >(null);
  const [location, setLocation] = useState<ICoodinates>({} as ICoodinates);
  const [locationSharedAt, setLocationSharedAt] = useState<number | null>(null);
  const [appState, setAppState] = useState(AppState.currentState);
  const client = useApolloClient();
  const { token } = useContext(AuthContext);
  const { tokenKey, mode } = useRiderMode();
  const isMultiVendor = mode === RIDER_SERVER_MODES.MULTI;
  const { assignedOrders, dataProfile } = useUserContext();
  const { state: taxiState } = useTaxiDriver();

  // Rider is "actively delivering" when they own an order that's on the way.
  const activeDeliveryIds = useMemo(
    () =>
      (assignedOrders ?? [])
        .filter(
          (o: IOrder) =>
            (["ASSIGNED", "PICKED"].includes(o.orderStatus) ||
              ["PICKED_UP", "ON_ROUTE"].includes(o.orderState ?? "")) &&
            o.rider?._id === dataProfile?._id,
        )
        .map((order: IOrder) => order._id)
        .sort(),
    [assignedOrders, dataProfile?._id],
  );
  const activeDeliveryKey = activeDeliveryIds.join("|");
  const isActivelyDelivering = activeDeliveryIds.length > 0;
  const isTaxiTripActive = (taxiState?.activeTrips ?? []).some((trip) =>
    ["ACCEPTED", "PICKED_UP"].includes(trip.status),
  );
  const shouldWatchLocation =
    isActivelyDelivering || (isTaxiTripActive && appState === "active");

  const refreshBackgroundLocationPermission = useCallback(async () => {
    if (Platform.OS === "web") {
      setBackgroundLocationPermission(false);
      setBackgroundDisclosureVisible(false);
      return false;
    }

    const { status } = await Location.getBackgroundPermissionsAsync();
    const granted = status === "granted";
    setBackgroundLocationPermission(granted);
    if (granted) {
      setBackgroundDisclosureVisible(false);
      setDismissedDeliveryKey(null);
    } else if (
      isActivelyDelivering &&
      dismissedDeliveryKey !== activeDeliveryKey
    ) {
      setBackgroundDisclosureVisible(true);
    }
    return granted;
  }, [activeDeliveryKey, dismissedDeliveryKey, isActivelyDelivering]);

  const requestBackgroundLocationPermission = useCallback(async () => {
    if (Platform.OS === "web") return false;

    const foreground = await Location.getForegroundPermissionsAsync();
    if (foreground.status !== "granted") {
      setLocationPermission(false);
      setBackgroundDisclosureVisible(false);
      setDismissedDeliveryKey(activeDeliveryKey);
      return false;
    }

    const { status } = await Location.requestBackgroundPermissionsAsync();
    const granted = status === "granted";
    setBackgroundLocationPermission(granted);
    setBackgroundDisclosureVisible(false);
    if (!granted) {
      setDismissedDeliveryKey(activeDeliveryKey);
    }
    return granted;
  }, [activeDeliveryKey]);

  const dismissBackgroundLocationDisclosure = useCallback(() => {
    setDismissedDeliveryKey(activeDeliveryKey);
    setBackgroundDisclosureVisible(false);
  }, [activeDeliveryKey]);

  const getLocationPermission = async () => {
    try {
      const { status } = await Location.getForegroundPermissionsAsync();
      // Bail out before getCurrentPositionAsync when permission isn't granted —
      // calling it without permission throws on iOS (the error was swallowed and
      // the location was never set). The LocationPermissionComp modal handles the
      // actual request; this only reads the current status.
      if (status !== "granted") {
        setLocationPermission(false);
        return;
      }
      setLocationPermission(true);

      const currentLocation = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      if (currentLocation) {
        setLocation({
          latitude: currentLocation.coords.latitude.toString(),
          longitude: currentLocation.coords.longitude.toString(),
        });
      }
    } catch (error) {
      if (__DEV__) {
        console.log("Error getting location: ", error);
      }
    }
  };

  const sendLocation = useCallback(
    async (
      coordinates: ICoodinates,
      details: {
        accuracy?: number | null;
        heading?: number | null;
        speed?: number | null;
        timestamp: number;
      },
    ) => {
      const storedToken = await getSecureItem(tokenKey);
      if (!storedToken) return false;

      await client.mutate({
        mutation: isMultiVendor ? UPDATE_LOCATION_MULTI_VENDOR : UPDATE_LOCATION,
        variables: {
          ...coordinates,
          accuracy: details.accuracy,
          heading: details.heading,
          speed: details.speed,
          deviceTimestamp: new Date(details.timestamp).toISOString(),
        },
      });
      return true;
    },
    [client, isMultiVendor, tokenKey],
  );

  const publishCurrentPosition = useCallback(async () => {
    const position = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
    });
    const coordinates = {
      latitude: position.coords.latitude.toString(),
      longitude: position.coords.longitude.toString(),
    };
    setLocation(coordinates);
    const sent = await sendLocation(coordinates, {
      accuracy: position.coords.accuracy,
      heading: position.coords.heading,
      speed: position.coords.speed,
      timestamp: position.timestamp,
    });
    if (!sent) throw new Error("No active rider session");
    setLocationSharedAt(Date.now());
  }, [sendLocation]);

  // Asks for permission when needed, then publishes the rider's position once.
  // Used before going available so dispatchers can always find the rider.
  const shareLocationNow = useCallback(async (): Promise<"shared" | "permission" | "unavailable"> => {
    try {
      let permission = await Location.getForegroundPermissionsAsync();
      if (permission.status !== "granted" && permission.canAskAgain) {
        permission = await Location.requestForegroundPermissionsAsync();
      }
      const granted = permission.status === "granted";
      setLocationPermission(granted);
      if (!granted) return "permission";

      await publishCurrentPosition();
      return "shared";
    } catch (error) {
      console.error("Error sharing location:", error);
      return "unavailable";
    }
  }, [publishCurrentPosition]);

  const trackRiderLocation = useCallback(
    async (options: Location.LocationOptions, isCancelled: () => boolean) => {
      try {
        if (!locationPermission) return;

        const handlePosition = async (nextLocation: Location.LocationObject) => {
          if (
            isCancelled() ||
            (!isActivelyDelivering && AppState.currentState !== "active")
          ) return;
          const nextCoordinates = {
            latitude: nextLocation.coords.latitude.toString(),
            longitude: nextLocation.coords.longitude.toString(),
          };

          setLocation(nextCoordinates);

          if ((nextLocation.coords.accuracy ?? Infinity) > 50) {
            return;
          }

          const previous = previousLocationRef.current;
          if (
            previous &&
            (nextLocation.timestamp - previous.recordedAt < 8000 ||
              distanceMeters(previous, nextCoordinates) < 20)
          )
            return;

          try {
            const sent = await sendLocation(nextCoordinates, {
              accuracy: nextLocation.coords.accuracy,
              heading: nextLocation.coords.heading,
              speed: nextLocation.coords.speed,
              timestamp: nextLocation.timestamp,
            });
            if (!sent) throw new Error("No active rider session");
            previousLocationRef.current = {
              ...nextCoordinates,
              recordedAt: nextLocation.timestamp,
            };
          } catch (mutationError) {
            console.log("Error updating location: ", mutationError);
          }
        };
        let listener: Location.LocationSubscription;
        if (Platform.OS === "web") {
          if (typeof navigator === "undefined" || !navigator.geolocation) {
            throw new Error("Geolocation is not available in this browser");
          }
          // Expo's web subscription cleanup is incompatible with its event emitter.
          const geolocation = navigator.geolocation;
          const watchId = geolocation.watchPosition(
            handlePosition,
            (error) => console.error("Error watching location:", error.message),
            { enableHighAccuracy: true },
          );
          listener = { remove: () => geolocation.clearWatch(watchId) };
        } else {
          listener = await Location.watchPositionAsync(options, handlePosition);
        }

        // The effect may have been torn down while watchPositionAsync was
        // awaiting; if so, remove the listener now to avoid leaking a watcher.
        if (isCancelled()) {
          listener.remove();
          return;
        }

        locationListener.current = listener;
      } catch (error) {
        console.log("Error getting location: ", error);
        setLocationPermission(false);
      }
    },
    [isActivelyDelivering, locationPermission, sendLocation],
  );
  // Use Effect
  useEffect(() => {
    getLocationPermission();
  }, []);

  const isRiderAvailable = dataProfile?.available === true;
  useEffect(() => {
    if (
      !locationPermission ||
      !token ||
      (!isRiderAvailable && !isTaxiTripActive)
    ) {
      return;
    }

    let cancelled = false;
    const publish = () => {
      if (cancelled || AppState.currentState !== "active") return;
      publishCurrentPosition().catch((error) => {
        if (__DEV__) {
          console.log("Error publishing idle location: ", error);
        }
      });
    };
    publish();
    const timer = setInterval(publish, IDLE_PUBLISH_INTERVAL_MS);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [
    isRiderAvailable,
    isTaxiTripActive,
    locationPermission,
    publishCurrentPosition,
    token,
  ]);

  useEffect(() => {
    if (Platform.OS === "web") {
      setBackgroundLocationPermission(false);
      setBackgroundDisclosureVisible(false);
      return undefined;
    }

    if (!locationPermission || !token || !isActivelyDelivering) {
      setBackgroundDisclosureVisible(false);
      if (!isActivelyDelivering) {
        setDismissedDeliveryKey(null);
      }
      return;
    }

    let cancelled = false;
    void Location.getBackgroundPermissionsAsync().then(({ status }) => {
      if (cancelled) return;
      const granted = status === "granted";
      setBackgroundLocationPermission(granted);
      setBackgroundDisclosureVisible(
        !granted && dismissedDeliveryKey !== activeDeliveryKey,
      );
    });

    return () => {
      cancelled = true;
    };
  }, [
    activeDeliveryKey,
    dismissedDeliveryKey,
    isActivelyDelivering,
    locationPermission,
    token,
  ]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (nextState) => {
      setAppState(nextState);
      if (nextState === "active" && isActivelyDelivering) {
        void refreshBackgroundLocationPermission();
      }
    });
    return () => subscription.remove();
  }, [isActivelyDelivering, refreshBackgroundLocationPermission]);

  useEffect(() => {
    if (!locationPermission || !token || !shouldWatchLocation) return;
    let cancelled = false;
    void trackRiderLocation(ACTIVE_TRACKING_OPTIONS, () => cancelled);
    return () => {
      cancelled = true;
      if (locationListener.current) {
        locationListener.current.remove();
        locationListener.current = undefined;
      }
    };
  }, [locationPermission, token, shouldWatchLocation, trackRiderLocation]);

  useEffect(() => {
    // Background consent covers deliveries, not taxi-only trips.
    if (!locationPermission || !token || !isActivelyDelivering) {
      void stopBackgroundLocation();
      return;
    }
    if (Platform.OS !== "web" && isActivelyDelivering && backgroundLocationPermission) {
      const environment = getEnvVars(mode);
      void PublicAccessTokenService.getToken(
        client as ApolloClient<NormalizedCacheObject>,
      )
        .then((publicToken) =>
          startBackgroundLocation({
            graphqlUrl: environment.GRAPHQL_URL,
            tokenKey,
            publicToken,
            nonce: PublicAccessTokenService.getNonce(),
          }),
        )
        .catch((error) => {
          if (__DEV__)
            console.log("Unable to start background tracking", error);
        });
    } else {
      void stopBackgroundLocation();
    }

    return () => {
      void stopBackgroundLocation();
    };
  }, [
    client,
    backgroundLocationPermission,
    isActivelyDelivering,
    locationPermission,
    mode,
    token,
    tokenKey,
  ]);

  // Memoize the provider value so permission checks don't recreate the context
  // object unless a value exposed to consumers actually changes.
  const values = useMemo(
    () => ({
      locationPermission,
      setLocationPermission,
      location,
      isBackgroundLocationDisclosureVisible,
      requestBackgroundLocationPermission,
      dismissBackgroundLocationDisclosure,
      shareLocationNow,
      locationSharedAt,
    }),
    [
      dismissBackgroundLocationDisclosure,
      isBackgroundLocationDisclosureVisible,
      locationPermission,
      location,
      locationSharedAt,
      requestBackgroundLocationPermission,
      shareLocationNow,
    ],
  );

  return (
    <LocationContext.Provider value={values}>
      {children}
    </LocationContext.Provider>
  );
};

export const LocationConsumer = LocationContext.Consumer;
export const useLocationContext = () => useContext(LocationContext);
export default LocationContext;
