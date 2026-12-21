import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";

import { useApptheme } from "@/lib/context/global/theme.context";
import { useUserContext } from "@/lib/context/global/user.context";
import SpinnerComponent from "@/lib/ui/useable-components/spinner";
import CustomSwitch from "@/lib/ui/useable-components/switch-button";
import { isBoolean } from "lodash";
import useRiderAvailability from "@/lib/hooks/useRiderAvailability";

const CustomDrawerHeader = () => {
  // Hook
  const { appTheme } = useApptheme();
  const { t } = useTranslation();
  const { dataProfile } = useUserContext();
  const { available, busy, toggle } = useRiderAvailability();

  return (
    <View
      className="w-full flex-row items-center justify-between p-3 pt-6 top-0 bottom-4"
      style={{ backgroundColor: appTheme.primary }}
    >
      <View className="flex-row flex-1 items-center gap-3 pr-3">
        <View
          className="w-[32px] h-[32px] rounded-full items-center justify-center overflow-hidden"
          style={{ backgroundColor: appTheme.white }}
        >
          <Text
            className="text-[16px] font-semibold"
            style={{
              color: appTheme.primary,
            }}
          >
            {dataProfile?.name
              ?.split(" ")[0]
              ?.substring(0, 1)
              ?.toUpperCase()
              ?.concat(
                "",
                dataProfile?.name?.split(" ")[1]?.length
                  ? (dataProfile?.name
                      ?.split(" ")[1]
                      ?.substring(0, 1)
                      ?.toUpperCase() ?? "")
                  : ""
              ) ?? "JS"}
          </Text>
        </View>
        <View className="flex-1 justify-center">
          <Text
            className="font-semibold text-[16px]"
            style={{
              color: appTheme.black,
            }}
            numberOfLines={1}
            ellipsizeMode="tail"
          >
            {dataProfile?.name ?? t("rider name")}
          </Text>
          <Text
            className="font-medium"
            style={{
              color: appTheme.secondaryTextColor,
            }}
            numberOfLines={2}
            ellipsizeMode="tail"
          >
            {dataProfile?._id.substring(0, 9).toUpperCase() ?? "rider id"}
          </Text>
        </View>
      </View>

      <View className="items-end justify-center gap-2">
        <Text
          className="text-md"
          style={{ color: appTheme.secondaryTextColor }}
        >
          {t("Availability")}
        </Text>
        {busy ? (
          <SpinnerComponent color={appTheme.secondaryTextColor} />
        ) : (
          <CustomSwitch
            value={available}
            isDisabled={busy || !dataProfile}
            onToggle={() => void toggle()}
          />
        )}

        <Text
          className="text-xs font-medium"
          style={{ color: appTheme.secondaryTextColor }}
        >
          {isBoolean(dataProfile?.available)
            ? dataProfile?.available
              ? t("Available")
              : t("Not Available")
            : ""}
        </Text>
      </View>
    </View>
  );
};

export default CustomDrawerHeader;
