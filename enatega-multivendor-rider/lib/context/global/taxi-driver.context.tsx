import { useApolloClient, useQuery } from "@apollo/client";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AppState } from "react-native";
import { showMessage } from "react-native-flash-message";
import { useTranslation } from "react-i18next";

import {
  TAXI_COMPLETE_TRIP,
  TAXI_MARK_PICKED_UP,
  TAXI_MARK_ARRIVED,
  TAXI_RESPOND_CANCELLATION,
  TAXI_RELEASE_TRIP,
  TAXI_RESPOND_OFFER,
  TAXI_SET_SEATS,
} from "@/lib/apollo/mutations/taxi.mutation";
import { TAXI_DRIVER_STATE } from "@/lib/apollo/queries/taxi.query";
import { AuthContext } from "@/lib/context/global/auth.context";
import {
  ITaxiDriverContextProps,
  ITaxiDriverState,
  ITaxiDriverStateData,
} from "@/lib/utils/interfaces/taxi.interface";
import {
  getTaxiErrorInfo,
  TAXI_POLL_INTERVAL_MS,
  TAXI_REFRESH_ERROR_CODES,
} from "@/lib/utils/taxi";
import type { DocumentNode } from "graphql";

const TAXI_RETRY_INTERVAL_MS = 30000;

const noop = async () => false;

const TaxiDriverContext = createContext<ITaxiDriverContextProps>({
  isTaxiDriver: false,
  state: null,
  loading: false,
  refreshing: false,
  busyKey: null,
  refresh: async () => undefined,
  respondOffer: noop,
  markPickedUp: noop,
  markArrived: noop,
  respondCancellation: noop,
  completeTrip: noop,
  releaseTrip: noop,
  setSeats: noop,
});

export const TaxiDriverProvider = ({ children }: { children: ReactNode }) => {
  const { t } = useTranslation();
  const client = useApolloClient();
  const { token, isAuthReady } = useContext(AuthContext);
  const [appActive, setAppActive] = useState(AppState.currentState === "active");
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const lastStateRef = useRef<ITaxiDriverState | null>(null);
  const busyRef = useRef(false);

  const { data, loading, error, refetch, startPolling, stopPolling } =
    useQuery<ITaxiDriverStateData>(
    TAXI_DRIVER_STATE,
    {
      fetchPolicy: "cache-and-network",
      skip: !isAuthReady || !token,
    },
  );

  if (data?.taxiDriverState) {
    lastStateRef.current = data.taxiDriverState;
  } else if (!token) {
    lastStateRef.current = null;
  }

  // A failed/FORBIDDEN query leaves the last good state (or null) in place so
  // delivery riders and transient network errors never break the home screen.
  const state = data?.taxiDriverState ?? lastStateRef.current;
  const isTaxiDriver = state?.isTaxiDriver === true;
  const retryDetection = !state && Boolean(error?.networkError);

  const pollInterval = !appActive
    ? 0
    : isTaxiDriver
      ? TAXI_POLL_INTERVAL_MS
      : retryDetection
        ? TAXI_RETRY_INTERVAL_MS
        : 0;

  useEffect(() => {
    if (pollInterval > 0) {
      startPolling(pollInterval);
      return stopPolling;
    }
    stopPolling();
    return undefined;
  }, [pollInterval, startPolling, stopPolling]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (next) => {
      setAppActive(next === "active");
    });
    return () => subscription.remove();
  }, []);

  const wasActiveRef = useRef(appActive);
  useEffect(() => {
    if (appActive && !wasActiveRef.current && isTaxiDriver) {
      void refetch().catch(() => undefined);
    }
    wasActiveRef.current = appActive;
  }, [appActive, isTaxiDriver, refetch]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await refetch();
    } catch {
      // The next poll retries; the panel keeps showing the last known state.
    } finally {
      setRefreshing(false);
    }
  }, [refetch]);

  const runMutation = useCallback(
    async (
      key: string,
      mutation: DocumentNode,
      field: string,
      variables: Record<string, unknown>,
    ) => {
      if (busyRef.current) return false;
      busyRef.current = true;
      setBusyKey(key);
      try {
        await client.mutate<Record<string, ITaxiDriverState>>({
          mutation,
          variables,
          update: (cache, { data: result }) => {
            const payload = result?.[field];
            if (payload) {
              cache.writeQuery<ITaxiDriverStateData>({
                query: TAXI_DRIVER_STATE,
                data: { taxiDriverState: payload },
              });
            }
          },
        });
        return true;
      } catch (mutationError) {
        const { code, message } = getTaxiErrorInfo(mutationError);
        showMessage({
          message: message ?? t("Unable to complete the action, please try again"),
          type: "danger",
          duration: 4000,
        });
        if (code && TAXI_REFRESH_ERROR_CODES.includes(code)) {
          await refetch().catch(() => undefined);
        }
        return false;
      } finally {
        busyRef.current = false;
        setBusyKey(null);
      }
    },
    [client, refetch, t],
  );

  const respondOffer = useCallback(
    (tripId: string, accept: boolean) =>
      runMutation(accept ? "accept" : "reject", TAXI_RESPOND_OFFER, "taxiRespondOffer", {
        tripId,
        accept,
      }),
    [runMutation],
  );
  const markPickedUp = useCallback(
    (tripId: string, pin: string) =>
      runMutation(`pickup:${tripId}`, TAXI_MARK_PICKED_UP, "taxiMarkPickedUp", { tripId, pin }),
    [runMutation],
  );
  const markArrived = useCallback(
    (tripId: string) =>
      runMutation(`arrived:${tripId}`, TAXI_MARK_ARRIVED, "taxiMarkArrived", { tripId }),
    [runMutation],
  );
  const respondCancellation = useCallback(
    (tripId: string, accept: boolean) =>
      runMutation(`cancel-response:${tripId}`, TAXI_RESPOND_CANCELLATION, "driverRespondTaxiCancellation", { tripId, accept }),
    [runMutation],
  );
  const completeTrip = useCallback(
    (tripId: string) =>
      runMutation(`complete:${tripId}`, TAXI_COMPLETE_TRIP, "taxiCompleteTrip", { tripId }),
    [runMutation],
  );
  const releaseTrip = useCallback(
    (tripId: string, reason: string) =>
      runMutation(`release:${tripId}`, TAXI_RELEASE_TRIP, "taxiReleaseTrip", { tripId, reason }),
    [runMutation],
  );
  const setSeats = useCallback(
    (seatsFree: number) =>
      runMutation("seats", TAXI_SET_SEATS, "taxiSetSeats", { seatsFree }),
    [runMutation],
  );

  const value = useMemo<ITaxiDriverContextProps>(
    () => ({
      isTaxiDriver,
      state: isTaxiDriver ? state : null,
      loading: loading && !state,
      refreshing,
      busyKey,
      refresh,
      respondOffer,
      markPickedUp,
      markArrived,
      respondCancellation,
      completeTrip,
      releaseTrip,
      setSeats,
    }),
    [
      isTaxiDriver,
      state,
      loading,
      refreshing,
      busyKey,
      refresh,
      respondOffer,
      markPickedUp,
      markArrived,
      respondCancellation,
      completeTrip,
      releaseTrip,
      setSeats,
    ],
  );

  return (
    <TaxiDriverContext.Provider value={value}>
      {children}
    </TaxiDriverContext.Provider>
  );
};

export const useTaxiDriver = () => useContext(TaxiDriverContext);
export default TaxiDriverContext;
