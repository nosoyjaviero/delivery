'use client';

import { NextIntlClientProvider } from 'next-intl';
import React from 'react';

type IntlMessages = {
  [key: string]: string | IntlMessages;
};

interface AdminIntlProviderProps {
  children: React.ReactNode;
  locale: string;
  messages: IntlMessages;
}

export default function AdminIntlProvider({
  children,
  locale,
  messages,
}: AdminIntlProviderProps) {
  // Normaliza las llaves quitando puntos para evitar INVALID_KEY
  const sanitizedMessages = React.useMemo(() => {
    const sanitize = (entries: IntlMessages): IntlMessages =>
      Object.fromEntries(
        Object.entries(entries).map(([key, value]) => [
          key.replace(/\./g, '_'),
          typeof value === 'string' ? value : sanitize(value),
        ])
      );

    return sanitize(messages);
  }, [messages]);

  return (
    <NextIntlClientProvider
      locale={locale}
      messages={sanitizedMessages}
      onError={(error) => {
        // Evita que errores de traducción faltante rompan la UI
        if (error.code === 'MISSING_MESSAGE') return;
        console.warn(error);
      }}
      getMessageFallback={({ key }) => key.replace(/_/g, '.')}
    >
      {children}
    </NextIntlClientProvider>
  );
}
