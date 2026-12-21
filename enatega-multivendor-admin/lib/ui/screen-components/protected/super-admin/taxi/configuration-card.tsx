'use client';

// Core
import { FormEvent, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';

// Components
import CustomButton from '@/lib/ui/useable-components/button';
import {
  TaxiField,
  TaxiNumberInput,
  useTaxiValidationText,
} from './shared';

// Hooks
import useToast from '@/lib/hooks/useToast';
import { useTaxiMutation } from '@/lib/hooks/useTaxiAdmin';

// GraphQL
import { SAVE_TAXI_CONFIGURATION } from '@/lib/api/graphql';

// Interfaces and utils
import {
  ITaxiConfiguration,
  TTaxiConfigurationForm,
} from '@/lib/utils/interfaces/taxi.interface';
import {
  toTaxiConfigurationInput,
  TTaxiErrors,
  validateTaxiConfiguration,
} from '@/lib/utils/methods/taxi';

interface IFieldConfig {
  name: keyof TTaxiConfigurationForm;
  prefix?: string;
  suffix?: string;
  min: number;
  max: number;
  maxFractionDigits?: number;
}

const FIELDS: IFieldConfig[] = [
  { name: 'baseFare', prefix: '₡ ', min: 1, max: 99999 },
  { name: 'baseRadiusKm', suffix: ' km', min: 0.5, max: 999.99, maxFractionDigits: 2 },
  { name: 'farFare', prefix: '₡ ', min: 1, max: 99999 },
  { name: 'maxTripKm', suffix: ' km', min: 1, max: 999.99, maxFractionDigits: 2 },
  { name: 'maxPassengers', min: 1, max: 12 },
  { name: 'searchRadiusKm', suffix: ' km', min: 1, max: 999.99, maxFractionDigits: 2 },
  { name: 'offerTimeoutSeconds', suffix: ' s', min: 10, max: 120 },
  { name: 'locationMaxAgeMinutes', suffix: ' min', min: 1, max: 120 },
];

export default function TaxiConfigurationCard({
  configuration,
}: {
  configuration: ITaxiConfiguration;
}) {
  // Hooks
  const t = useTranslations('Taxi');
  const validationText = useTaxiValidationText();
  const { showToast } = useToast();
  const { run, loading } = useTaxiMutation<{ input: ITaxiConfiguration }>(
    SAVE_TAXI_CONFIGURATION,
    'saveTaxiConfiguration',
    t('errors.generic')
  );

  // States
  const [form, setForm] = useState<TTaxiConfigurationForm>(configuration);
  const [errors, setErrors] = useState<TTaxiErrors<ITaxiConfiguration>>({});

  useEffect(() => {
    setForm(configuration);
    setErrors({});
  }, [configuration]);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const nextErrors = validateTaxiConfiguration(form);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    const result = await run({ input: toTaxiConfigurationInput(form) });
    showToast(
      result.ok
        ? {
            type: 'success',
            title: t('config.title'),
            message: t('config.saved'),
          }
        : { type: 'error', title: t('config.title'), message: result.message }
    );
  };

  return (
    <section
      aria-labelledby="taxi-config-title"
      className="rounded-xl border border-gray-200 p-4 dark:border-dark-600"
    >
      <h2 id="taxi-config-title" className="text-lg font-semibold dark:text-white">
        {t('config.title')}
      </h2>
      <p className="mb-4 text-sm text-gray-500 dark:text-gray-400">
        {t('config.description')}
      </p>
      <form onSubmit={onSubmit} noValidate>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {FIELDS.map((field) => {
            const id = `taxi-config-${field.name}`;
            const error = validationText(errors[field.name]);
            return (
              <TaxiField
                key={field.name}
                id={id}
                label={t(`config.fields.${field.name}.label`)}
                hint={t(`config.fields.${field.name}.hint`, {
                  min: field.min,
                  max: field.max,
                })}
                error={error}
              >
                <TaxiNumberInput
                  id={id}
                  value={form[field.name]}
                  onChange={(value) =>
                    setForm((current) => ({ ...current, [field.name]: value }))
                  }
                  prefix={field.prefix}
                  suffix={field.suffix}
                  min={field.min}
                  max={field.max}
                  maxFractionDigits={field.maxFractionDigits}
                  invalid={Boolean(error)}
                />
              </TaxiField>
            );
          })}
        </div>
        <div className="mt-4 flex justify-end">
          <CustomButton
            className="h-10 w-fit border border-gray-300 bg-black px-8 text-white dark:border-dark-600"
            label={t('config.save')}
            type="submit"
            loading={loading}
          />
        </div>
      </form>
    </section>
  );
}
