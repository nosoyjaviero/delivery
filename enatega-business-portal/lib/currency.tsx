"use client";

import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

import { portalApi } from "@/lib/api";

export type DisplayCurrency = "CRC" | "USD";

type CurrencyContextValue = {
  currency: DisplayCurrency;
  rate: number | null;
  rateDate: string | null;
  rateIsStale: boolean;
  rateError: string;
  setCurrency: (currency: DisplayCurrency) => void;
  formatCurrency: (
    value: number | string | null | undefined,
    sourceCurrency?: DisplayCurrency,
    exchangeRateToUsd?: number | string | null,
  ) => string;
};

const CurrencyContext = createContext<CurrencyContextValue | null>(null);
const PREFERENCE_KEY = "enatega_display_currency";

export function CurrencyProvider({ children }: { children: ReactNode }) {
  const [currency, setCurrencyState] = useState<DisplayCurrency>("CRC");
  const [rate, setRate] = useState<number | null>(null);
  const [rateDate, setRateDate] = useState<string | null>(null);
  const [rateIsStale, setRateIsStale] = useState(false);
  const [rateError, setRateError] = useState("");

  useEffect(() => {
    const saved = window.localStorage.getItem(PREFERENCE_KEY);
    if (saved === "CRC" || saved === "USD") setCurrencyState(saved);
    portalApi
      .exchangeRate()
      .then((result) => {
        setRate(Number(result.rate));
        setRateDate(result.effectiveDate);
        setRateIsStale(result.isStale);
        setRateError("");
      })
      .catch(() => {
        setRateError("No se pudo consultar la tasa oficial de Hacienda.");
      });
  }, []);

  const setCurrency = useCallback((value: DisplayCurrency) => {
    setCurrencyState(value);
    window.localStorage.setItem(PREFERENCE_KEY, value);
  }, []);

  const formatCurrency = useCallback(
    (
      value: number | string | null | undefined,
      sourceCurrency: DisplayCurrency = "CRC",
      exchangeRateToUsd?: number | string | null,
    ) => {
      const amount = Number(value);
      if (!Number.isFinite(amount)) return "—";
      if (sourceCurrency === currency) {
        return new Intl.NumberFormat("es-CR", {
          style: "currency",
          currency,
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        }).format(amount);
      }
      const conversionRate = Number(exchangeRateToUsd) || rate;
      if (!conversionRate || conversionRate <= 0) {
        return `${currency} —`;
      }
      const displayAmount =
        sourceCurrency === "CRC"
          ? amount / conversionRate
          : amount * conversionRate;
      return new Intl.NumberFormat("es-CR", {
        style: "currency",
        currency,
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }).format(displayAmount);
    },
    [currency, rate],
  );

  const value = useMemo(
    () => ({
      currency,
      rate,
      rateDate,
      rateIsStale,
      rateError,
      setCurrency,
      formatCurrency,
    }),
    [
      currency,
      formatCurrency,
      rate,
      rateDate,
      rateError,
      rateIsStale,
      setCurrency,
    ],
  );

  return (
    <CurrencyContext.Provider value={value}>{children}</CurrencyContext.Provider>
  );
}

export function useCurrency() {
  const context = useContext(CurrencyContext);
  if (!context) throw new Error("useCurrency requiere CurrencyProvider.");
  return context;
}
