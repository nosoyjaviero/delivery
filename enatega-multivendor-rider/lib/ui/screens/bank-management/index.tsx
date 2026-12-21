import { useApptheme } from "@/lib/context/global/theme.context";
import { SafeAreaView } from "react-native";
import BankManagementMain from "../../screen-components/home/bank-management/view/main";
import LocalBankDetails from "../../screen-components/home/bank-management/view/main/local-bank-details";
const index = () => {
  // Hooks
  const { appTheme } = useApptheme();
  return (
    <SafeAreaView
      style={{ backgroundColor: appTheme.screenBackground, height: "100%" }}
    >
      {process.env.EXPO_PUBLIC_LOCAL_RIDER_BANK_API === "true" ? <LocalBankDetails /> : <BankManagementMain />}
    </SafeAreaView>
  );
};

export default index;
