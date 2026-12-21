'use client';

// Core
import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';

// Prime React
import { InputText } from 'primereact/inputtext';
import { Password } from 'primereact/password';

// Components
import CustomInputSwitch from '@/lib/ui/useable-components/custom-input-switch';
import TaxiFormDialog from './form-dialog';
import {
  describedBy,
  TAXI_INPUT_CLASS,
  TaxiField,
  TaxiNumberInput,
  useTaxiValidationText,
} from './shared';

// Hooks
import useToast from '@/lib/hooks/useToast';
import { useTaxiMutation } from '@/lib/hooks/useTaxiAdmin';

// GraphQL
import { SAVE_TAXI_DRIVER } from '@/lib/api/graphql';

// Interfaces and utils
import {
  ITaxiDriver,
  ITaxiDriverForm,
} from '@/lib/utils/interfaces/taxi.interface';
import {
  TTaxiErrors,
  validateTaxiDriver,
} from '@/lib/utils/methods/taxi';

interface ITaxiDriverDialogProps {
  visible: boolean;
  driver: ITaxiDriver | null;
  onHide: () => void;
  onCreated: (email: string) => void;
}

const DEFAULT_SEATS = 4;

const buildForm = (driver: ITaxiDriver | null): ITaxiDriverForm => ({
  id: driver?.id ?? null,
  name: driver?.name ?? '',
  identifier: driver?.identifier ?? '',
  password: '',
  phone: driver?.phone ?? '',
  vehiclePlate: driver?.vehiclePlate ?? '',
  vehicleDescription: driver?.vehicleDescription ?? '',
  seatsTotal: driver?.seatsTotal ?? DEFAULT_SEATS,
  isActive: driver?.isActive ?? true,
});

export default function TaxiDriverDialog({
  visible,
  driver,
  onHide,
  onCreated,
}: ITaxiDriverDialogProps) {
  // Hooks
  const t = useTranslations('Taxi');
  const validationText = useTaxiValidationText();
  const { showToast } = useToast();
  const { run, loading } = useTaxiMutation<{
    id: string | null;
    input: Omit<ITaxiDriverForm, 'id' | 'password'> & { password?: string };
  }>(SAVE_TAXI_DRIVER, 'saveTaxiDriver', t('errors.generic'));

  // States
  const [form, setForm] = useState<ITaxiDriverForm>(buildForm(driver));
  const [errors, setErrors] = useState<TTaxiErrors<ITaxiDriverForm>>({});
  const [submitError, setSubmitError] = useState('');

  useEffect(() => {
    if (visible) {
      setForm(buildForm(driver));
      setErrors({});
      setSubmitError('');
    }
  }, [visible, driver]);

  const isEdit = Boolean(form.id);

  const setField = <K extends keyof ITaxiDriverForm>(
    field: K,
    value: ITaxiDriverForm[K]
  ) => setForm((current) => ({ ...current, [field]: value }));

  const onSubmit = async () => {
    const nextErrors = validateTaxiDriver(form);
    setErrors(nextErrors);
    setSubmitError('');
    if (Object.keys(nextErrors).length > 0) return;

    const { id, password, ...profile } = form;
    const result = await run({
      id,
      input: {
        ...profile,
        name: profile.name.trim(),
        identifier: profile.identifier.trim().toLowerCase(),
        phone: profile.phone.trim(),
        vehiclePlate: profile.vehiclePlate.trim(),
        vehicleDescription: profile.vehicleDescription.trim(),
        ...(password ? { password } : {}),
      },
    });
    if (result.ok) {
      showToast({
        type: 'success',
        title: t('drivers.title'),
        message: t(isEdit ? 'drivers.updated' : 'drivers.created'),
      });
      if (!isEdit) onCreated(form.identifier.trim().toLowerCase());
      onHide();
    } else {
      setSubmitError(result.message);
      showToast({
        type: 'error',
        title: t('drivers.title'),
        message: result.message,
      });
    }
  };

  const nameError = validationText(errors.name);
  const emailError = validationText(errors.identifier);
  const passwordError = validationText(errors.password);
  const seatsError = validationText(errors.seatsTotal);
  const passwordHint = isEdit
    ? t('drivers.passwordEditHint')
    : t('drivers.passwordHint');

  return (
    <TaxiFormDialog
      formId="taxi-driver-form"
      visible={visible}
      title={isEdit ? t('drivers.editTitle') : t('drivers.addTitle')}
      submitLabel={isEdit ? t('common.update') : t('common.add')}
      loading={loading}
      width="40rem"
      onHide={onHide}
      onSubmit={onSubmit}
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <TaxiField id="taxi-driver-name" label={t('drivers.name')} error={nameError}>
          <InputText
            id="taxi-driver-name"
            value={form.name}
            maxLength={120}
            onChange={(event) => setField('name', event.target.value)}
            invalid={Boolean(nameError)}
            aria-describedby={describedBy('taxi-driver-name', undefined, nameError)}
            className={TAXI_INPUT_CLASS}
          />
        </TaxiField>
        <TaxiField id="taxi-driver-phone" label={t('drivers.phone')}>
          <InputText
            id="taxi-driver-phone"
            type="tel"
            value={form.phone}
            maxLength={32}
            onChange={(event) => setField('phone', event.target.value)}
            className={TAXI_INPUT_CLASS}
          />
        </TaxiField>
        <TaxiField
          id="taxi-driver-email"
          label={t('drivers.email')}
          error={emailError}
        >
          <InputText
            id="taxi-driver-email"
            type="email"
            autoComplete="off"
            value={form.identifier}
            onChange={(event) => setField('identifier', event.target.value)}
            invalid={Boolean(emailError)}
            aria-describedby={describedBy('taxi-driver-email', undefined, emailError)}
            className={TAXI_INPUT_CLASS}
          />
        </TaxiField>
        <TaxiField
          id="taxi-driver-password"
          label={isEdit ? t('drivers.newPassword') : t('drivers.password')}
          hint={passwordHint}
          error={passwordError}
        >
          <Password
            inputId="taxi-driver-password"
            value={form.password}
            onChange={(event) => setField('password', event.target.value)}
            feedback={false}
            toggleMask
            autoComplete="new-password"
            invalid={Boolean(passwordError)}
            aria-describedby={describedBy(
              'taxi-driver-password',
              passwordHint,
              passwordError
            )}
            className="w-full"
            inputClassName={TAXI_INPUT_CLASS}
          />
        </TaxiField>
        <TaxiField id="taxi-driver-plate" label={t('drivers.plate')}>
          <InputText
            id="taxi-driver-plate"
            value={form.vehiclePlate}
            maxLength={16}
            onChange={(event) => setField('vehiclePlate', event.target.value)}
            className={`${TAXI_INPUT_CLASS} uppercase`}
          />
        </TaxiField>
        <TaxiField
          id="taxi-driver-seats"
          label={t('drivers.seats')}
          hint={t('drivers.seatsHint')}
          error={seatsError}
        >
          <TaxiNumberInput
            id="taxi-driver-seats"
            value={form.seatsTotal}
            onChange={(seats) => setField('seatsTotal', seats)}
            min={1}
            max={12}
            invalid={Boolean(seatsError)}
          />
        </TaxiField>
      </div>
      <TaxiField id="taxi-driver-vehicle" label={t('drivers.vehicle')}>
        <InputText
          id="taxi-driver-vehicle"
          value={form.vehicleDescription}
          maxLength={80}
          placeholder={t('drivers.vehiclePlaceholder')}
          onChange={(event) => setField('vehicleDescription', event.target.value)}
          className={TAXI_INPUT_CLASS}
        />
      </TaxiField>
      <div>
        <CustomInputSwitch
          className="!ml-0"
          isActive={form.isActive}
          label={t('drivers.active')}
          onChange={(event) => setField('isActive', event.target.checked)}
        />
      </div>
      {!isEdit && (
        <p className="rounded-lg bg-blue-50 p-3 text-sm text-blue-900 dark:bg-blue-900/20 dark:text-blue-200">
          {t('drivers.loginHint')}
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
