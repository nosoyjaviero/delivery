"use client";

import { useQuery } from "@apollo/client";
import { useTranslations } from "next-intl";

import { GET_USERS_ACTIVE_ORDERS } from "@/lib/api/graphql/queries/orders";
import { useAuth } from "@/lib/context/auth/auth.context";
import { ActiveOrderCard } from "@/lib/ui/single-vendor/ActiveOrderCard";
import type { IOrder } from "@/lib/utils/interfaces/orders.interface";

export default function MultiVendorActiveOrderCard() {
  const t = useTranslations();
  const { authToken } = useAuth();
  const { data, loading, error, refetch } = useQuery<{
    getUsersActiveOrders: IOrder[];
  }>(GET_USERS_ACTIVE_ORDERS, {
    variables: { page: 1, limit: 1 },
    skip: !authToken,
    fetchPolicy: "cache-and-network",
    pollInterval: 15000,
  });

  if (!authToken) return null;
  if (loading && !data) {
    return (
      <div
        className="skeleton-surface skeleton-ring my-6 h-28 animate-pulse rounded-xl border"
        aria-label={t("loading_orders")}
      />
    );
  }
  if (error && !data) {
    return (
      <div className="my-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-5 py-4 dark:border-red-900 dark:bg-red-950/20">
        <p role="alert" className="text-sm text-red-600 dark:text-red-300">
          {t("something_went_wrong_please_try_again")}
        </p>
        {process.env.NODE_ENV === "development" && (
          <details className="w-full text-xs text-red-700 dark:text-red-300">
            <summary className="cursor-pointer">
              {t("technical_error_detail")}
            </summary>
            <pre className="mt-2 whitespace-pre-wrap break-words">
              {error.message}
            </pre>
          </details>
        )}
        <button
          type="button"
          onClick={() => void refetch()}
          className="rounded-lg border border-red-300 px-4 py-2 text-sm font-medium text-red-600 dark:border-red-800 dark:text-red-300"
        >
          {t("try_again_button")}
        </button>
      </div>
    );
  }

  return <ActiveOrderCard order={data?.getUsersActiveOrders?.[0]} />;
}
