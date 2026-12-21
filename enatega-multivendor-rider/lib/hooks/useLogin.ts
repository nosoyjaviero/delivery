// React Native Async Storage

import { Href, router } from "expo-router";

// Contexts
import { AuthContext } from "../context/global/auth.context";

// GraphQL
import { RIDER_LOGIN } from "../api/graphql/mutation/login";

// Components
import { FlashMessageComponent } from "../ui/useable-components";

// Interfaces
import { IRiderLoginResponse } from "../utils/interfaces/auth.interface";

// Constants
import { ROUTES } from "../utils/constants";

// Hooks
import { ApolloError, useMutation } from "@apollo/client";
import { useContext, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { setSecureItem } from "../services/secure-storage";
import { useUserContext } from "../context/global/user.context";
import { getNotificationToken } from "../utils/methods/permission";
import { useRiderMode } from "../context/global/rider-mode.context";

const useLogin = () => {
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const loginInProgress = useRef(false);

  // Hooks
  const { t } = useTranslation();

  // Context
  const { setTokenAsync } = useContext(AuthContext);
  const { setUserId } = useUserContext();
  const { riderIdKey } = useRiderMode();

  // API
  const [login] = useMutation(RIDER_LOGIN);

  // Handlers
  // For login mutation
  async function onLoginCompleted({
    riderLogin,
  }: {
    riderLogin: IRiderLoginResponse;
  }) {
    if (riderLogin?.token && riderLogin.userId) {
      // Persist the rider id first and the token last so the token remains the
      // commit marker for a complete session. Keep setUserId until after the
      // Apollo cache clear so profile/order queries cannot start too early.
      setUserId("");
      await setSecureItem(riderIdKey, riderLogin.userId);
      await setTokenAsync(riderLogin.token);
      setUserId(riderLogin.userId);
      router.replace(ROUTES.home as Href);
    } else {
      throw new Error("Incomplete rider login response");
    }
  }
  function onError(err: ApolloError) {
    const error = err as ApolloError;
    // Show a uniform credential error instead of the backend's message so the UI
    // can't distinguish "user not found" from "wrong password" (enumeration).
    const missingProfile = error?.graphQLErrors?.some(
      (item) => item.extensions?.code === "RIDER_PROFILE_MISSING",
    );
    const message = missingProfile
      ? t("Your rider profile is not configured. Contact the administrator.")
      : error?.graphQLErrors?.length
        ? t("Invalid username or password")
      : error?.networkError
        ? t("Unable to connect. Please try again.")
        : t("Something went wrong");
    FlashMessageComponent({ message });
  }

  const onLogin = async (username: string, password: string) => {
    if (loginInProgress.current) return;
    loginInProgress.current = true;
    try {
      setIsLoading(true);

      const notificationToken = await getNotificationToken();
      const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

      const { data } = await login({
        context: { headers: { "x-skip-user-auth": "true" } },
        variables: {
          username: username.toLowerCase(),
          password,
          notificationToken,
          timeZone,
        },
      });
      await onLoginCompleted(data ?? {});
    } catch (error) {
      if (error instanceof ApolloError) {
        onError(error);
      } else {
        console.error("Rider login failed:", error);
        FlashMessageComponent({ message: t("Something went wrong") });
      }
    } finally {
      loginInProgress.current = false;
      setIsLoading(false);
    }
  };

  return {
    onLogin,
    isLogging: isLoading,
  };
};
export default useLogin;
