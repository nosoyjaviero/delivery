"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { FiArrowRight } from "react-icons/fi";

export default function TaxiHomeCard() {
  const t = useTranslations("Taxi");

  return (
    <Link
      href="/taxi"
      className="group my-6 flex items-center gap-4 rounded-xl border border-dispatch-line bg-dispatch-surface px-5 py-4 shadow-sm transition-colors hover:border-primary-color hover:bg-primary-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-color dark:border-gray-700 dark:bg-gray-900 dark:hover:bg-gray-800"
    >
      <span
        aria-hidden
        className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-yellow-300 text-3xl"
      >
        🚕
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-lg font-bold text-dispatch-ink dark:text-white">
          {t("home_card_title")}
        </span>
        <span className="block text-sm text-dispatch-muted dark:text-gray-400">
          {t("home_card_text")}
        </span>
      </span>
      <span className="hidden shrink-0 items-center gap-2 rounded-xl bg-primary-color px-4 py-2 text-sm font-semibold text-dispatch-ink transition-colors group-hover:bg-primary-hover sm:flex">
        {t("home_card_cta")}
        <FiArrowRight aria-hidden />
      </span>
    </Link>
  );
}
