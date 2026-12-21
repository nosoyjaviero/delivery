import { gql, useMutation, useQuery } from "@apollo/client";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, Text, TextInput, View } from "react-native";
import { showMessage } from "react-native-flash-message";

import { useApptheme } from "@/lib/context/global/theme.context";
import { CustomContinueButton } from "@/lib/ui/useable-components";

const BANK_DETAILS = gql`
  query RiderBankDetails {
    riderBankDetails { bankName accountName accountNumber accountCode }
  }
`;

const SAVE_BANK_DETAILS = gql`
  mutation SaveRiderBankDetails($input: RiderBankDetailsInput!) {
    saveRiderBankDetails(input: $input) {
      bankName accountName accountNumber accountCode
    }
  }
`;

interface BankDetails {
  bankName: string;
  accountName: string;
  accountNumber: string;
  accountCode: string;
}

const EMPTY: BankDetails = {
  bankName: "",
  accountName: "",
  accountNumber: "",
  accountCode: "",
};

export default function LocalBankDetails() {
  const { t } = useTranslation();
  const { appTheme } = useApptheme();
  const [form, setForm] = useState<BankDetails>(EMPTY);
  const { data, loading, error, refetch } = useQuery<{ riderBankDetails: BankDetails | null }>(
    BANK_DETAILS,
    { fetchPolicy: "no-cache" },
  );
  const [save, { loading: saving }] = useMutation(SAVE_BANK_DETAILS, { fetchPolicy: "no-cache" });

  useEffect(() => {
    if (data?.riderBankDetails) {
      const { bankName, accountName, accountNumber, accountCode } = data.riderBankDetails;
      setForm({ bankName, accountName, accountNumber, accountCode });
    }
  }, [data]);

  const submit = async () => {
    if (Object.values(form).some((value) => !value.trim())) {
      showMessage({ message: t("All bank fields are required"), type: "danger" });
      return;
    }
    try {
      await save({ variables: { input: form } });
      showMessage({ message: t("Bank Details Updated"), type: "success" });
    } catch (reason) {
      showMessage({
        message: reason instanceof Error ? reason.message : t("Failed to update bank details"),
        type: "danger",
      });
    }
  };

  const fields: { key: keyof BankDetails; label: string }[] = [
    { key: "bankName", label: t("Bank Name") },
    { key: "accountName", label: t("Account holder name") },
    { key: "accountCode", label: "IBAN / Swift / BSB" },
    { key: "accountNumber", label: t("Account Number") },
  ];

  if (loading) return <Text style={{ color: appTheme.fontMainColor }}>{t("Please wait")}</Text>;
  if (error) {
    return (
      <View style={{ padding: 16, gap: 12 }}>
        <Text accessibilityRole="alert" style={{ color: appTheme.fontMainColor }}>{error.message}</Text>
        <CustomContinueButton title={t("Retry")} onPress={() => void refetch()} />
      </View>
    );
  }
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }}>
      {fields.map(({ key, label }) => (
        <View key={key} style={{ gap: 6 }}>
          <Text style={{ color: appTheme.fontMainColor }}>{label}</Text>
          <TextInput
            accessibilityLabel={label}
            autoCapitalize={key === "accountCode" ? "characters" : "none"}
            maxLength={120}
            value={form[key]}
            onChangeText={(value) => setForm((current) => ({ ...current, [key]: value }))}
            style={{ color: appTheme.fontMainColor, borderColor: appTheme.borderLineColor, borderWidth: 1, borderRadius: 8, padding: 12 }}
          />
        </View>
      ))}
      <CustomContinueButton title={saving ? t("Please wait") : t("Confirm")} onPress={() => { if (!saving) void submit(); }} />
    </ScrollView>
  );
}
