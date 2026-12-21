import { getUserLocale } from '@/lib/utils/methods/locale';
import { getRequestConfig } from 'next-intl/server';
import englishMessages from '../locales/en.json';
import spanishMessages from '../locales/es.json';

export default getRequestConfig(async () => {
  const locale = await getUserLocale();

  const messages = (await import(`../locales/${locale}.json`)).default;
  return {
    locale,
    messages: {
      ...messages,
      // The taxi screens are written in Spanish only.
      Taxi: messages.Taxi ?? spanishMessages.Taxi,
      VisualEditor: messages.VisualEditor ?? englishMessages.VisualEditor,
      BannerNoAction: messages.BannerNoAction ?? englishMessages.BannerNoAction,
      BannerDestinationHint: messages.BannerDestinationHint ?? englishMessages.BannerDestinationHint,
      UserActiveStatus: messages.UserActiveStatus ?? englishMessages.UserActiveStatus,
      UserInactiveStatus: messages.UserInactiveStatus ?? englishMessages.UserInactiveStatus,
    },
  };
});
