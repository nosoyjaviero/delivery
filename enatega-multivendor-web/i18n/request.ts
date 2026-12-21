import { getUserLocale } from "@/lib/utils/methods/";
import { getRequestConfig } from "next-intl/server";

export default getRequestConfig(async () => {
  const locale = await getUserLocale();
  const messages = (await import(`../locales/${locale}.json`)).default;

  // Locales without these newer messages fall back to Spanish.
  const { Taxi: spanishTaxi, OrderPreparation: spanishPreparation } =
    (await import("../locales/es.json")).default;

  return {
    locale,
    messages: {
      ...messages,
      Taxi: { ...spanishTaxi, ...messages.Taxi },
      OrderPreparation: { ...spanishPreparation, ...messages.OrderPreparation },
    },
  };
});
