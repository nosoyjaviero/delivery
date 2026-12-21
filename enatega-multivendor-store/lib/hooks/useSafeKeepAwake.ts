import { useEffect, useId } from "react";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";

function logKeepAwakeFailure(message: string, error: unknown) {
  // eslint-disable-next-line no-console
  console.warn(message, error);
}

export default function useSafeKeepAwake() {
  const tag = useId();

  useEffect(() => {
    let isMounted = true;
    let isActive = false;

    void activateKeepAwakeAsync(tag)
      .then(() => {
        if (!isMounted) {
          return deactivateKeepAwake(tag).catch((error: unknown) => {
            logKeepAwakeFailure(
              "Could not release the screen wake lock.",
              error,
            );
          });
        }
        isActive = true;
      })
      .catch((error: unknown) => {
        logKeepAwakeFailure(
          "Could not keep the screen awake; the app remains usable.",
          error,
        );
      });

    return () => {
      isMounted = false;
      if (isActive) {
        void deactivateKeepAwake(tag).catch((error: unknown) => {
          logKeepAwakeFailure("Could not release the screen wake lock.", error);
        });
      }
    };
  }, [tag]);
}
