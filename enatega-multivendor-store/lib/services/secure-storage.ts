import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import { STORE_ID } from "@/lib/utils/constants";

const WEB_STORAGE_PREFIX = "@enatega/store/session/";

interface StorageEvent {
  key: string;
  value: string | null;
}

type StorageListener = (data: StorageEvent) => void;

class SimpleEventEmitter {
  private listeners: Record<string, StorageListener[]> = {};

  emit(event: string, data: StorageEvent) {
    this.listeners[event]?.forEach((listener) => listener(data));
  }

  addListener(event: string, listener: StorageListener) {
    if (!this.listeners[event]) {
      this.listeners[event] = [];
    }
    this.listeners[event].push(listener);

    return {
      removeListener: () => {
        const index = this.listeners[event].indexOf(listener);
        if (index > -1) {
          this.listeners[event].splice(index, 1);
        }
      },
    };
  }
}

export const storageEmitter = new SimpleEventEmitter();

// Browser credentials are tab-scoped; native platforms continue using SecureStore.
const getWebStorage = () =>
  typeof window === "undefined" ? null : window.sessionStorage;

export const getSecureItem = async (key: string): Promise<string | null> => {
  if (Platform.OS === "web") {
    return getWebStorage()?.getItem(`${WEB_STORAGE_PREFIX}${key}`) ?? null;
  }
  return SecureStore.getItemAsync(key);
};

export const setSecureItem = async (
  key: string,
  value: string,
): Promise<void> => {
  if (Platform.OS === "web") {
    const storage = getWebStorage();
    if (!storage) {
      throw new Error("Browser session storage is unavailable.");
    }
    storage.setItem(`${WEB_STORAGE_PREFIX}${key}`, value);
    return;
  }
  await SecureStore.setItemAsync(key, value);
};

export const deleteSecureItem = async (key: string): Promise<void> => {
  if (Platform.OS === "web") {
    getWebStorage()?.removeItem(`${WEB_STORAGE_PREFIX}${key}`);
    return;
  }
  await SecureStore.deleteItemAsync(key);
};

export const setItem = async (key: string, value: string) => {
  await setSecureItem(key, value);
  storageEmitter.emit(key, { key, value });
};

export const removeItem = async (key: string) => {
  await deleteSecureItem(key);
  storageEmitter.emit(key, { key, value: null });
};

export const getStoreId = async (storeIdKey: string = STORE_ID) => {
  const secureStoreId = await getSecureItem(storeIdKey);
  if (secureStoreId) return secureStoreId;

  if (storeIdKey !== STORE_ID) return null;

  const legacyStoreId = await AsyncStorage.getItem(STORE_ID);
  if (!legacyStoreId) return null;

  await setItem(STORE_ID, legacyStoreId);
  await AsyncStorage.removeItem(STORE_ID);
  return legacyStoreId;
};
