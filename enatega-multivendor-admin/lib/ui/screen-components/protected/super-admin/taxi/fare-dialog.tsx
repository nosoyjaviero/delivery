'use client';

// Core
import { useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';

// Prime React
import { Dropdown } from 'primereact/dropdown';

// Components
import CustomInputSwitch from '@/lib/ui/useable-components/custom-input-switch';
import TaxiFormDialog from './form-dialog';
import {
  TaxiField,
  TaxiNumberInput,
  useTaxiValidationText,
} from './shared';

// Hooks
import useToast from '@/lib/hooks/useToast';
import { useTaxiMutation } from '@/lib/hooks/useTaxiAdmin';

// GraphQL
import { SAVE_TAXI_FARE } from '@/lib/api/graphql';

// Interfaces and utils
import {
  ITaxiFare,
  ITaxiFareForm,
  ITaxiPlace,
} from '@/lib/utils/interfaces/taxi.interface';
import {
  findOverwrittenFares,
  formatCrc,
  TTaxiErrors,
  validateTaxiFare,
} from '@/lib/utils/methods/taxi';

interface ITaxiFareDialogProps {
  visible: boolean;
  fare: ITaxiFare | null;
  fares: ITaxiFare[];
  places: ITaxiPlace[];
  onHide: () => void;
}

const DROPDOWN_CLASS =
  'p-dropdown-no-box-shadow m-0 h-10 w-full border border-gray-300 p-0 align-middle text-sm focus:shadow-none focus:outline-none dark:border-dark-600 dark:bg-dark-950 dark:text-white';

const buildForm = (fare: ITaxiFare | null): ITaxiFareForm => ({
  originId: fare?.originId ?? null,
  destinationId: fare?.destinationId ?? null,
  price: fare?.price ?? null,
  isActive: fare?.isActive ?? true,
  bothDirections: false,
});

export default function TaxiFareDialog({
  visible,
  fare,
  fares,
  places,
  onHide,
}: ITaxiFareDialogProps) {
  // Hooks
  const t = useTranslations('Taxi');
  const validationText = useTaxiValidationText();
  const { showToast } = useToast();
  const { run, loading } = useTaxiMutation<ITaxiFareForm>(
    SAVE_TAXI_FARE,
    'saveTaxiFare',
    t('errors.generic')
  );

  // States
  const [form, setForm] = useState<ITaxiFareForm>(buildForm(fare));
  const [errors, setErrors] = useState<TTaxiErrors<ITaxiFareForm>>({});
  const [submitError, setSubmitError] = useState('');

  useEffect(() => {
    if (visible) {
      setForm(buildForm(fare));
      setErrors({});
      setSubmitError('');
    }
  }, [visible, fare]);

  const isEdit = Boolean(fare);
  const options = useMemo(
    () =>
      places.map((place) => ({
        label: place.isActive
          ? place.name
          : `${place.name} (${t('common.inactive').toLowerCase()})`,
        value: place.id,
      })),
    [places, t]
  );

  const overwritten =
    !isEdit && form.originId && form.destinationId
      ? findOverwrittenFares(
          fares,
          form.originId,
          form.destinationId,
          form.bothDirections
        )
      : [];

  const onSubmit = async () => {
    const nextErrors = validateTaxiFare(form);
    setErrors(nextErrors);
    setSubmitError('');
    if (Object.keys(nextErrors).length > 0) return;

    const result = await run(form);
    if (result.ok) {
      showToast({
        type: 'success',
        title: t('fares.title'),
        message: t(isEdit ? 'fares.updated' : 'fares.created'),
      });
      onHide();
    } else {
      setSubmitError(result.message);
      showToast({
        type: 'error',
        title: t('fares.title'),
        message: result.message,
      });
    }
  };

  const originError = validationText(errors.originId);
  const destinationError = validationText(errors.destinationId);
  const priceError = validationText(errors.price);

  return (
    <TaxiFormDialog
      formId="taxi-fare-form"
      visible={visible}
      title={isEdit ? t('fares.editTitle') : t('fares.addTitle')}
      submitLabel={isEdit ? t('common.update') : t('common.add')}
      loading={loading}
      onHide={onHide}
      onSubmit={onSubmit}
    >
      <TaxiField id="taxi-fare-origin" label={t('fares.origin')} error={originError}>
        <Dropdown
          inputId="taxi-fare-origin"
          value={form.originId}
          options={options}
          optionLabel="label"
          optionValue="value"
          onChange={(event) =>
            setForm((current) => ({ ...current, originId: event.value }))
          }
          placeholder={t('fares.selectPlace')}
          emptyMessage={t('fares.noPlaces')}
          filter
          disabled={isEdit}
          invalid={Boolean(originError)}
          className={DROPDOWN_CLASS}
        />
      </TaxiField>
      <TaxiField
        id="taxi-fare-destination"
        label={t('fares.destination')}
        error={destinationError}
      >
        <Dropdown
          inputId="taxi-fare-destination"
          value={form.destinationId}
          options={options}
          optionLabel="label"
          optionValue="value"
          onChange={(event) =>
            setForm((current) => ({ ...current, destinationId: event.value }))
          }
          placeholder={t('fares.selectPlace')}
          emptyMessage={t('fares.noPlaces')}
          filter
          disabled={isEdit}
          invalid={Boolean(destinationError)}
          className={DROPDOWN_CLASS}
        />
      </TaxiField>
      <TaxiField
        id="taxi-fare-price"
        label={t('fares.price')}
        hint={t('fares.priceHint')}
        error={priceError}
      >
        <TaxiNumberInput
          id="taxi-fare-price"
          value={form.price}
          onChange={(price) => setForm((current) => ({ ...current, price }))}
          prefix="₡ "
          min={1}
          max={99999}
          maxFractionDigits={2}
          invalid={Boolean(priceError)}
        />
      </TaxiField>
      <div>
        <CustomInputSwitch
          className="!ml-0"
          isActive={form.isActive}
          label={t('fares.active')}
          onChange={(event) =>
            setForm((current) => ({ ...current, isActive: event.target.checked }))
          }
        />
      </div>
      <div>
        <label className="flex cursor-pointer items-center gap-2 text-sm dark:text-white">
          <input
            type="checkbox"
            className="h-4 w-4"
            checked={form.bothDirections}
            onChange={(event) =>
              setForm((current) => ({
                ...current,
                bothDirections: event.target.checked,
              }))
            }
          />
          {t('fares.bothDirections')}
        </label>
        <small className="text-gray-500 dark:text-gray-400">
          {t('fares.bothDirectionsHint')}
        </small>
      </div>
      {overwritten.length > 0 && (
        <p
          role="status"
          className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-900/20 dark:text-amber-200"
        >
          {t('fares.overwriteWarning', {
            routes: overwritten
              .map(
                (item) =>
                  `${item.originName} → ${item.destinationName} (${formatCrc(item.price)})`
              )
              .join(', '),
          })}
        </p>
      )}
      {submitError && (
        <p role="alert" className="text-sm text-red-500">
          {submitError}
        </p>
      )}
    </TaxiFormDialog>
  );
}
