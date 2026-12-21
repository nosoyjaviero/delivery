import { useState } from "react";

// Hooks
import useGeocoding from "./useGeocoding";
import useToast from "./useToast";

// Context
import { useUserAddress } from "../context/address/address.context";

// Types
import { ILocation } from "../utils/interfaces";
import { onUseLocalStorage } from "../utils/methods/local-storage";
import { USER_CURRENT_LOCATION_LS_KEY } from "../utils/constants";

export default function useSetUserCurrentLocation() {
  // States
  const [isLocationFetching, setIsLocationFetching] = useState(false);

  const { showToast } = useToast();
  const { getAddress } = useGeocoding();
  const { setUserAddress } = useUserAddress();

  const onSetUserLocation = async (
    error: string | null,
    currentLocation?: ILocation
  ): Promise<boolean> => {
    try {
      setIsLocationFetching(true);
      if (error) {
        setIsLocationFetching(false);
        showToast({
          type: "info",
          title: "Ensure Current location for delivery",
          message: error,
        });
        return false;
      }
      if (!currentLocation) {
        setIsLocationFetching(false);
        showToast({
          type: "info",
          title: "Ensure Current location for delivery",
          message: "Current location is unavailable.",
        });
        return false;
      }

      const { formattedAddress } = currentLocation.deliveryAddress
        ? { formattedAddress: currentLocation.deliveryAddress }
        : await getAddress(
            currentLocation.latitude,
            currentLocation.longitude,
          );
      if (!formattedAddress) {
        throw new Error("No address found for these coordinates.");
      }

      setIsLocationFetching(false);
      const address = {
        label: "Home",
        location: {
          coordinates: [
            currentLocation.longitude,
            currentLocation.latitude,
          ] as [number, number],
        },
        _id: "",
        deliveryAddress: formattedAddress,
      };
      onUseLocalStorage(
        "save",
        USER_CURRENT_LOCATION_LS_KEY,
        JSON.stringify(address),
      );
      setUserAddress(address);
      return true;
    } catch (fetchError) {
      setIsLocationFetching(false);
      showToast({
        type: "error",
        title: "Current location",
        message:
          fetchError instanceof Error
            ? fetchError.message
            : "Unable to resolve the current address.",
      });
      return false;
    }
  };

  return { onSetUserLocation, isLocationFetching };
}
