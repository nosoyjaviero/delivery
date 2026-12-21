'use client';

import { IntlErrorCode, NextIntlClientProvider } from 'next-intl';
import React from 'react';

export default function AdminIntlProvider({
  locale,
  messages,
  children,
}: {
  locale: string;
  messages: Record<string, any>;
  children: React.ReactNode;
}) {
  return (
    <NextIntlClientProvider
      locale={locale}
      messages={messages}
      onError={(error) => {
        if (
          error.code === IntlErrorCode.INVALID_KEY ||
          error.code === IntlErrorCode.MISSING_MESSAGE
        ) {
          return;
        }
        console.error(error);
      }}
    >
      {children}
    </NextIntlClientProvider>
  );
}
