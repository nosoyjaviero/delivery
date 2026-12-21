/* eslint-disable @typescript-eslint/no-require-imports */
import {
  useCallback,
  useContext,
  useEffect,
  useRef,
  createContext,
} from "react";
import { Platform } from "react-native";
import { useTranslation } from "react-i18next";
import { useAudioPlayer, AudioSource } from "expo-audio";
// Interface
import {
  ISoundContext,
  ISoundContextProviderProps,
} from "@/lib/utils/interfaces";
// Context/Hooks
import { useUserContext } from "./user.context";
import { IOrder } from "@/lib/utils/interfaces/order.interface";
import { useRiderMode } from "@/lib/context/global/rider-mode.context";
import { isNewOrderForMode } from "@/lib/utils/order-state";

const SoundContext = createContext<ISoundContext>({} as ISoundContext);

export const SoundProvider = ({ children }: ISoundContextProviderProps) => {
  const isPlayingRef = useRef(false);
  const isMountedRef = useRef(true);

  // Context/Hooks
  const { assignedOrders, dataProfile } = useUserContext();
  const { mode } = useRiderMode();
  const { t } = useTranslation();
  const previousOrderStatesRef = useRef<
    Map<string, { available: boolean; riderId: string | null }> | null
  >(null);

  // Create audio player
  const player = useAudioPlayer(require("@/lib/assets/sound/beep3.mp3") as AudioSource);

  // Handlers
  const playSound = useCallback(() => {
    if (!isMountedRef.current || isPlayingRef.current) return;

    try {
      player.loop = true;
      player.play();
      isPlayingRef.current = true;
    } catch (err) {
      isPlayingRef.current = false;
      console.log("Error playing sound:", err);
    }
  }, [player]);

  const stopSound = useCallback(() => {
    if (!isMountedRef.current || !isPlayingRef.current) return;

    isPlayingRef.current = false;
    try {
      player.pause();
    } catch (err) {
      if (!String(err).includes("already released")) {
        console.log("Error stopping sound:", err);
      }
    }
  }, [player]);

  // Audio player event listeners
  useEffect(() => {
    const playingSubscription = player.addListener('playingChange', (isPlaying) => {
      isPlayingRef.current = isPlaying;
    });

    return () => {
      playingSubscription?.remove();
    };
  }, [player]);

  // Use Effect
  useEffect(() => {
    if (assignedOrders) {
      // Only beep for orders that are actually available for THIS rider to
      // grab (accepted by the restaurant, unassigned, not yet picked up) —
      // matching the "New Orders" tab filter (new-orders.tsx). Without the
      // `!o.rider` check, any order already assigned to a rider (this one or
      // another) and simply not yet picked up kept the beep looping even
      // though there was nothing left to accept.
      const new_order = assignedOrders?.find(
        (o: IOrder) =>
          o.orderStatus === "ACCEPTED" && !o?.rider && !o?.isPickedUp,
      );

      const shouldPlaySound = !!new_order;

      if (shouldPlaySound) {
        playSound();
      } else {
        stopSound();
      }
    } else {
      stopSound();
    }
  }, [assignedOrders, playSound, stopSound]);

  useEffect(() => {
    if (!assignedOrders) return;

    const currentStates = new Map(
      assignedOrders.map((order: IOrder) => [
        order._id,
        {
          available:
            dataProfile?.available === true &&
            isNewOrderForMode(order, mode),
          riderId: order.rider?._id ?? null,
        },
      ]),
    );
    const previousStates = previousOrderStatesRef.current;
    const availableNotifications: IOrder[] = [];
    const assignedNotifications: IOrder[] = [];

    if (previousStates) {
      for (const order of assignedOrders) {
        const previous = previousStates.get(order._id);
        const current = currentStates.get(order._id);
        if (current?.available && !previous?.available) {
          availableNotifications.push(order);
        }
        if (
          dataProfile?._id &&
          current?.riderId === dataProfile._id &&
          previous?.riderId !== dataProfile._id
        ) {
          assignedNotifications.push(order);
        }
      }
    }

    previousOrderStatesRef.current = currentStates;

    if (
      Platform.OS !== "web" ||
      typeof window === "undefined" ||
      !("Notification" in window) ||
      window.Notification.permission !== "granted"
    ) {
      return;
    }

    const notify = (title: string, body: string, tag: string) => {
      const notification = new window.Notification(title, { body, tag });
      notification.onclick = () => {
        window.focus();
        notification.close();
      };
    };

    availableNotifications.forEach((order) => {
      notify(
        t("New order available"),
        t("Order {{orderId}} is ready for pickup at {{restaurantName}}.", {
          orderId: order.orderId,
          restaurantName: order.restaurant?.name ?? t("the restaurant"),
        }),
        `available-order-${order._id}`,
      );
    });

    assignedNotifications.forEach((order) => {
      notify(
        t("A delivery was assigned to you"),
        t("You were selected for order {{orderId}}.", {
          orderId: order.orderId,
        }),
        `assigned-order-${order._id}`,
      );
    });
  }, [assignedOrders, dataProfile?._id, dataProfile?.available, mode, t]);

  // Cleanup on unmount
  useEffect(() => {
    isMountedRef.current = true;

    return () => {
      isMountedRef.current = false;
      isPlayingRef.current = false;
      try {
        player.pause();
      } catch {
        // expo-audio may release its shared object before React cleanup runs.
      }
    };
  }, [player]);

  return (
    <SoundContext.Provider value={{ playSound, stopSound }}>
      {children}
    </SoundContext.Provider>
  );
};

export const SoundContextConsumer = SoundContext.Consumer;
export const useSoundContext = () => useContext(SoundContext);
export default SoundContext;
