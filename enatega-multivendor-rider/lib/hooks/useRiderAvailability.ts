import { useMutation } from "@apollo/client";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { showMessage } from "react-native-flash-message";

import { UPDATE_AVAILABILITY } from "@/lib/apollo/mutations/rider.mutation";
import { RIDER_PROFILE } from "@/lib/apollo/queries";
import { useLocationContext } from "@/lib/context/global/location.context";
import { useUserContext } from "@/lib/context/global/user.context";

export default function useRiderAvailability() {
  const { t } = useTranslation();
  const { dataProfile, loadingProfile } = useUserContext();
  const { shareLocationNow } = useLocationContext();
  const [busy, setBusy] = useState(false);
  const [toggleAvailability] = useMutation(UPDATE_AVAILABILITY);

  const toggle = async () => {
    if (busy || !dataProfile?._id) return;
    setBusy(true);
    try {
      if (!dataProfile.available) {
        const result = await shareLocationNow();
        if (result !== "shared") {
          showMessage({
            message: t(
              result === "permission"
                ? "Location permission needed"
                : "Location update failed",
            ),
            description: t(
              result === "permission"
                ? "Allow location access in your browser or device settings."
                : "Check your GPS and connection, then try again.",
            ),
            type: "danger",
          });
          return;
        }
      }
      await toggleAvailability({
        variables: { id: dataProfile._id },
        refetchQueries: [
          { query: RIDER_PROFILE, variables: { id: dataProfile._id } },
        ],
        awaitRefetchQueries: true,
      });
    } catch (error) {
      console.error("Unable to update availability:", error);
      showMessage({
        message: t("Unable to update availability"),
        type: "danger",
      });
    } finally {
      setBusy(false);
    }
  };

  return {
    available: dataProfile?.available === true,
    busy: busy || loadingProfile,
    toggle,
  };
}
