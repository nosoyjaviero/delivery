import { Alert, Platform } from "react-native";

type ConfirmOptions = {
  title: string;
  message?: string;
  confirmText: string;
  cancelText: string;
  destructive?: boolean;
};

// Alert.alert is a no-op on react-native-web, so confirmations fall back to
// the browser dialog there; otherwise buttons relying on it silently do nothing.
export const confirmAction = ({
  title,
  message,
  confirmText,
  cancelText,
  destructive = false,
}: ConfirmOptions): Promise<boolean> =>
  new Promise((resolve) => {
    if (Platform.OS === "web") {
      const text = [title, message].filter(Boolean).join("\n\n");
      resolve(typeof window !== "undefined" && window.confirm(text));
      return;
    }

    Alert.alert(
      title,
      message,
      [
        { text: cancelText, style: "cancel", onPress: () => resolve(false) },
        {
          text: confirmText,
          style: destructive ? "destructive" : "default",
          onPress: () => resolve(true),
        },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
