"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useApolloClient, useQuery } from "@apollo/client";
import { useTranslations } from "next-intl";
import { MY_TAXI_HISTORY, MY_TAXI_TRIP } from "@/lib/api/graphql/queries/taxi";
import { useAuth } from "@/lib/context/auth/auth.context";
import { useUserAddress } from "@/lib/context/address/address.context";
import useTaxiAddressPoint from "@/lib/hooks/taxi/useTaxiAddressPoint";
import { useMyTaxiTrip } from "@/lib/hooks/taxi/useTaxiData";
import useTaxiGeolocation from "@/lib/hooks/taxi/useTaxiGeolocation";
import TaxiDestinationStep from "@/lib/ui/screen-components/protected/taxi/TaxiDestinationStep";
import TaxiMapStep from "@/lib/ui/screen-components/protected/taxi/TaxiMapStep";
import TaxiTripStep from "@/lib/ui/screen-components/protected/taxi/TaxiTripStep";
import {
  TAXI_DEFAULT_CENTER,
  formatColones,
  type TaxiLatLng,
  type TaxiTrip,
} from "@/lib/utils/taxi";

type TaxiStep = "map" | "destination" | "trip" | "history";

const DISMISSED_TRIP_KEY = "taxi:dismissed-trip";

const readDismissedTrip = () => {
  try {
    return window.sessionStorage.getItem(DISMISSED_TRIP_KEY);
  } catch {
    return null;
  }
};

const writeDismissedTrip = (tripId: string | null) => {
  try {
    if (tripId) window.sessionStorage.setItem(DISMISSED_TRIP_KEY, tripId);
    else window.sessionStorage.removeItem(DISMISSED_TRIP_KEY);
  } catch {
    // Storage can be unavailable (private mode); the trip just reappears on reload.
  }
};

export default function TaxiScreen() {
  const client = useApolloClient();
  const t = useTranslations("Taxi");
  const { authToken, setIsAuthModalVisible } = useAuth();
  const { userAddress } = useUserAddress();
  const geolocation = useTaxiGeolocation();
  const [step, setStep] = useState<TaxiStep>("map");
  const [activeTrip, setActiveTrip] = useState<TaxiTrip | null>(null);
  const [pickup, setPickup] = useTaxiAddressPoint();
  const [dropoff, setDropoff] = useTaxiAddressPoint();
  const [passengers, setPassengers] = useState(1);
  const [vehicleTypeId, setVehicleTypeId] = useState("");
  const [wheelchairAccessible, setWheelchairAccessible] = useState(false);
  const [rideMode, setRideMode] = useState<"SHARED" | "PRIVATE">("SHARED");
  const [wantsRequest, setWantsRequest] = useState(false);
  const hasResumed = useRef(false);
  const { trip: resumableTrip, loading: isResuming } = useMyTaxiTrip(
    Boolean(authToken),
  );
  const history = useQuery<{ myTaxiHistory: TaxiTrip[] }>(MY_TAXI_HISTORY, {
    skip: !authToken || step !== "history",
    fetchPolicy: "network-only",
  });

  const [savedLng, savedLat] = userAddress?.location?.coordinates ?? [];
  const mapCenter = useMemo<TaxiLatLng>(() => {
    if (geolocation.position) return geolocation.position;
    const lat = Number(savedLat);
    const lng = Number(savedLng);
    if (
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      (lat !== 0 || lng !== 0)
    ) {
      return { lat, lng };
    }
    return TAXI_DEFAULT_CENTER;
  }, [geolocation.position, savedLat, savedLng]);

  const showTrip = useCallback((trip: TaxiTrip) => {
    setActiveTrip(trip);
    setStep("trip");
  }, []);

  useEffect(() => {
    if (!authToken || isResuming || hasResumed.current) return;
    hasResumed.current = true;
    if (resumableTrip && resumableTrip.id !== readDismissedTrip()) {
      showTrip(resumableTrip);
    }
  }, [authToken, isResuming, resumableTrip, showTrip]);

  const goToDestination = useCallback(() => {
    if (!pickup) setPickup(geolocation.position ?? mapCenter);
    setStep("destination");
  }, [pickup, setPickup, geolocation.position, mapCenter]);

  useEffect(() => {
    if (authToken && wantsRequest) {
      setWantsRequest(false);
      goToDestination();
    }
  }, [authToken, wantsRequest, goToDestination]);

  const requestLogin = useCallback(() => {
    setWantsRequest(true);
    setIsAuthModalVisible(true);
  }, [setIsAuthModalVisible]);

  const handleRequest = () => {
    if (!authToken) {
      requestLogin();
      return;
    }
    goToDestination();
  };

  const handleRequested = (trip: TaxiTrip) => {
    writeDismissedTrip(null);
    showTrip(trip);
  };

  const handleTripInProgress = async () => {
    try {
      const { data } = await client.query<{ myTaxiTrip: TaxiTrip | null }>({
        query: MY_TAXI_TRIP,
        fetchPolicy: "network-only",
      });
      if (data.myTaxiTrip) showTrip(data.myTaxiTrip);
    } catch {
      // The step keeps its own error state; the user can retry from there.
    }
  };

  const handleNewTrip = () => {
    if (activeTrip) writeDismissedTrip(activeTrip.id);
    setActiveTrip(null);
    setDropoff(null);
    setPassengers(1);
    setVehicleTypeId("");
    setWheelchairAccessible(false);
    setRideMode("SHARED");
    setStep("map");
  };

  const handleRetry = (trip: TaxiTrip) => {
    writeDismissedTrip(trip.id);
    setPickup(
      { lat: trip.pickupLatitude, lng: trip.pickupLongitude },
      trip.pickupAddress,
    );
    setDropoff(
      { lat: trip.dropoffLatitude, lng: trip.dropoffLongitude },
      trip.dropoffAddress,
    );
    setPassengers(trip.passengers);
    setVehicleTypeId(trip.vehicleTypeId ?? "");
    setWheelchairAccessible(trip.wheelchairAccessible);
    setRideMode(trip.rideMode);
    setActiveTrip(null);
    setStep("destination");
  };

  const handleAlternative = (trip: TaxiTrip, typeId: string | null, mode: "SHARED" | "PRIVATE") => {
    handleRetry(trip);
    setVehicleTypeId(typeId ?? "");
    setRideMode(mode);
  };

  if (step === "trip" && activeTrip) {
    return (
      <TaxiTripStep
        key={activeTrip.id}
        tripId={activeTrip.id}
        seed={activeTrip}
        onNewTrip={handleNewTrip}
        onRetry={handleRetry}
        onAlternative={handleAlternative}
      />
    );
  }

  if (step === "destination" && pickup) {
    return (
      <TaxiDestinationStep
        pickup={pickup}
        dropoff={dropoff}
        passengers={passengers}
        vehicleTypeId={vehicleTypeId}
        wheelchairAccessible={wheelchairAccessible}
        rideMode={rideMode}
        onVehicleTypeChange={setVehicleTypeId}
        onWheelchairChange={setWheelchairAccessible}
        onRideModeChange={setRideMode}
        userPosition={geolocation.position}
        onPickupChange={setPickup}
        onDropoffChange={setDropoff}
        onPassengersChange={setPassengers}
        onBack={() => setStep("map")}
        onRequested={handleRequested}
        onTripInProgress={() => void handleTripInProgress()}
        onAuthRequired={requestLogin}
      />
    );
  }

  if (step === "history") {
    return (
      <section className="mx-auto max-w-xl space-y-4 p-4">
        <button type="button" onClick={() => setStep("map")} className="underline">{t("history_back")}</button>
        <h1 className="text-xl font-bold">{t("history_title")}</h1>
        {history.loading && <p role="status">{t("history_loading")}</p>}
        {history.error && <p role="alert">{t("history_error")}</p>}
        {history.data?.myTaxiHistory.length === 0 && <p>{t("history_empty")}</p>}
        {history.data?.myTaxiHistory.map((trip) => (
          <button key={trip.id} type="button" onClick={() => showTrip(trip)}
            className="block w-full rounded-xl border p-4 text-left">
            <strong>{formatColones(trip.totalFare, trip.currency)}</strong>{" · "}
            {trip.finishedAt ? new Date(trip.finishedAt).toLocaleString() : ""}
            <span className="block">{trip.pickupAddress || trip.originPlace || `${trip.pickupLatitude}, ${trip.pickupLongitude}`} → {trip.dropoffAddress || trip.destinationPlace || `${trip.dropoffLatitude}, ${trip.dropoffLongitude}`}</span>
          </button>
        ))}
      </section>
    );
  }

  return (
    <TaxiMapStep
      center={mapCenter}
      user={geolocation.position}
      locationStatus={geolocation.status}
      onRetryLocation={geolocation.locate}
      onRequest={handleRequest}
      onHistory={authToken ? () => setStep("history") : undefined}
    />
  );
}
