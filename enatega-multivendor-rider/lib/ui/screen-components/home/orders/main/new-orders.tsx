/* eslint-disable @typescript-eslint/no-require-imports */
import { NetworkStatus } from "@apollo/client";
import { ListRenderItem } from "@shopify/flash-list";
import { useCallback, useContext, useMemo } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";

// Context
import UserContext from "@/lib/context/global/user.context";
// UI
import Order from "@/lib/ui/useable-components/order";
// Constants
import { NO_ORDER_PROMPT } from "@/lib/utils/constants";
// Interface
import { IOrderTabsComponentProps } from "@/lib/utils/interfaces";
import { IOrder } from "@/lib/utils/interfaces/order.interface";
// Type
import { ORDER_TYPE } from "@/lib/utils/types";
// Icon
import { useApptheme } from "@/lib/context/global/theme.context";
import { WalletIcon } from "@/lib/ui/useable-components/svg";
import { FlashList } from "@shopify/flash-list";
import { useTranslation } from "react-i18next";
import { useRiderMode } from "@/lib/context/global/rider-mode.context";
import { isNewOrderForMode } from "@/lib/utils/order-state";
import LocationShareCard from "@/lib/ui/screen-components/home/location-share-card";
import { useEffect, useState } from "react";

type BrowserNotificationPermission = NotificationPermission | "unsupported";

// Approximate rendered height (px) of an Order card (incl. "Assign me" button),
// used by FlashList for layout estimation
const ORDER_CARD_ESTIMATED_HEIGHT = 580;

export default function HomeNewOrdersMain(props: IOrderTabsComponentProps) {
  // Props
  const { route } = props;

  // Hooks
  const { appTheme } = useApptheme();
  const { t } = useTranslation();
  const { mode } = useRiderMode();
  const {
    errorAssigned,
    assignedOrders,
    dataProfile,
    refetchAssigned,
    networkStatusAssigned,
  } = useContext(UserContext);
  const [notificationPermission, setNotificationPermission] =
    useState<BrowserNotificationPermission>("default");

  useEffect(() => {
    if (Platform.OS !== "web") return;
    setNotificationPermission(
      typeof window !== "undefined" && "Notification" in window
        ? window.Notification.permission
        : "unsupported",
    );
  }, []);

  // Orders are purely derived from assignedOrders — memoize instead of the old
  // useState + useEffect pattern (which double-rendered on every subscription
  // event and went stale when loadingAssigned flipped without a ref change).
  const orders = useMemo<IOrder[]>(() => {
    if (errorAssigned || !assignedOrders) return [];
    if (!dataProfile?.available) return [];
    return (
      assignedOrders.filter((o: IOrder) => isNewOrderForMode(o, mode)) ?? []
    );
  }, [assignedOrders, dataProfile?.available, errorAssigned, mode]);

  const keyExtractor = useCallback((item: IOrder) => item._id, []);

  const enableBrowserNotifications = async () => {
    if (
      Platform.OS !== "web" ||
      typeof window === "undefined" ||
      !("Notification" in window)
    ) {
      setNotificationPermission("unsupported");
      return;
    }

    try {
      const permission = await window.Notification.requestPermission();
      setNotificationPermission(permission);
      if (permission === "granted") {
        new window.Notification(t("Browser notifications enabled"), {
          body: orders.length
            ? t("You have {{count}} available orders.", {
                count: orders.length,
              })
            : t("You will be notified when a new order is available."),
        });
      }
    } catch {
      setNotificationPermission("unsupported");
    }
  };

  const renderItem = useCallback<ListRenderItem<IOrder>>(
    ({ item }) => (
      <Order
        tab={route.key as ORDER_TYPE}
        _id={item._id}
        orderStatus={item.orderStatus}
        assignmentStatus={item.assignmentStatus}
        restaurant={item.restaurant}
        deliveryAddress={item.deliveryAddress}
        paymentMethod={item.paymentMethod}
        orderAmount={item.orderAmount}
        paymentStatus={item.paymentStatus}
        acceptedAt={item.acceptedAt}
        orderId={item.orderId}
        user={item.user}
        eta={item.eta}
      />
    ),
    [route.key],
  );

  const renderListEmptyComponent = useCallback(
    () => (
      <View
        style={{
          minHeight: 220,
          justifyContent: "center",
          alignItems: "center",
        }}
      >
        <WalletIcon height={56} width={56} color={appTheme.fontSecondColor} />
        {errorAssigned ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              void refetchAssigned().catch((error) =>
                console.error("Unable to refresh orders:", error),
              );
            }}
            style={{ alignItems: "center", marginTop: 12 }}
          >
            <Text style={{ color: appTheme.fontMainColor }}>
              {t("Could not load orders. Try again.")}
            </Text>
            <Text style={{ color: appTheme.primary, marginTop: 8 }}>
              {t("Retry")}
            </Text>
          </Pressable>
        ) : !dataProfile?.available ? (
          <Text style={{ color: appTheme.fontSecondColor, marginTop: 12 }}>
            {t("Go available to receive orders")}
          </Text>
        ) : orders?.length === 0 ? (
          <Text
            className="font-[Inter] text-[18px] text-base font-[500]"
            style={{ color: appTheme.fontSecondColor, marginTop: 12 }}
          >
            {t(NO_ORDER_PROMPT[route.key])}
          </Text>
        ) : (
          <Text style={{ color: appTheme.fontSecondColor }}>
            {t("Pull down to refresh")}
          </Text>
        )}
      </View>
    ),
    [
      appTheme.fontMainColor,
      appTheme.fontSecondColor,
      appTheme.primary,
      dataProfile?.available,
      errorAssigned,
      orders?.length,
      refetchAssigned,
      route.key,
      t,
    ],
  );

  // Calculate the marginBottom dynamically
  // const marginBottom = Platform.OS === "ios" ? height * 0.0 : height * 0.01;

  // Render
  return (
    <View
      className="pt-4 flex-1 pb-16"
      style={[style.container, { backgroundColor: appTheme.screenBackground }]}
    >
      <View
        style={{ width: "100%", maxWidth: 720, alignSelf: "center", flex: 1 }}
      >
        {Platform.OS === "web" && notificationPermission !== "granted" && (
          <View
            style={{
              paddingHorizontal: 16,
              paddingTop: 10,
              paddingBottom: 8,
              backgroundColor: appTheme.screenBackground,
            }}
          >
            <View
              style={{
                alignItems: "center",
                backgroundColor: appTheme.cartContainer,
                borderColor: `${appTheme.fontMainColor}1F`,
                borderRadius: 12,
                borderWidth: 1,
                flexDirection: "row",
                justifyContent: "space-between",
                padding: 12,
              }}
            >
              <Text
                style={{
                  color: appTheme.fontMainColor,
                  flex: 1,
                  fontSize: 13,
                }}
              >
                {notificationPermission === "denied"
                  ? t(
                      "Browser notifications blocked. Enable them in site settings.",
                    )
                  : notificationPermission === "unsupported"
                    ? t("Browser notifications are unavailable.")
                    : t("Get notified about available and assigned orders.")}
              </Text>
              {notificationPermission === "default" && (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => void enableBrowserNotifications()}
                  style={{
                    backgroundColor: appTheme.primary,
                    borderRadius: 8,
                    marginLeft: 12,
                    paddingHorizontal: 12,
                    paddingVertical: 9,
                  }}
                >
                  <Text
                    style={{
                      color: appTheme.black,
                      fontSize: 12,
                      fontWeight: "700",
                    }}
                  >
                    {t("Enable notifications")}
                  </Text>
                </Pressable>
              )}
            </View>
          </View>
        )}
        <LocationShareCard />
        <FlashList
          data={orders}
          estimatedItemSize={ORDER_CARD_ESTIMATED_HEIGHT}
          keyExtractor={keyExtractor}
          showsVerticalScrollIndicator={false}
          alwaysBounceVertical
          refreshing={networkStatusAssigned === NetworkStatus.refetch}
          onRefresh={refetchAssigned}
          renderItem={renderItem}
          ListEmptyComponent={renderListEmptyComponent}
        />
      </View>
    </View>
  );
}

const style = StyleSheet.create({
  container: {
    paddingBottom: Platform.OS === "android" ? 50 : 80,
  },
});
