'use client';

// Core
import { ReactNode } from 'react';
import { useTranslations } from 'next-intl';

// Prime React
import { Button } from 'primereact/button';
import { InputNumber } from 'primereact/inputnumber';

// Interfaces
import { ITaxiValidationError } from '@/lib/utils/methods/taxi';

export const TAXI_INPUT_CLASS =
  'h-10 w-full rounded-lg border border-gray-300 px-2 text-sm focus:shadow-none focus:outline-none dark:border-dark-600 dark:bg-dark-950 dark:text-white';

export const useTaxiValidationText = () => {
  const t = useTranslations('Taxi');
  return (error?: ITaxiValidationError) =>
    error ? t(`errors.${error.key}`, error.values) : undefined;
};

export const withRowId = <T extends { id: string }>(rows: T[]) =>
  rows.map((row) => ({ ...row, _id: row.id }));

interface ITaxiFieldProps {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  children: ReactNode;
}

export function TaxiField({ id, label, hint, error, children }: ITaxiFieldProps) {
  return (
    <div className="flex w-full flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium dark:text-white">
        {label}
      </label>
      {children}
      {error ? (
        <small id={`${id}-error`} role="alert" className="text-red-500">
          {error}
        </small>
      ) : (
        hint && (
          <small
            id={`${id}-hint`}
            className="text-gray-500 dark:text-gray-400"
          >
            {hint}
          </small>
        )
      )}
    </div>
  );
}

export const describedBy = (id: string, hint?: string, error?: string) =>
  error ? `${id}-error` : hint ? `${id}-hint` : undefined;

interface ITaxiNumberInputProps {
  id: string;
  value: number | null;
  onChange: (value: number | null) => void;
  invalid?: boolean;
  disabled?: boolean;
  prefix?: string;
  suffix?: string;
  min?: number;
  max?: number;
  maxFractionDigits?: number;
}

export function TaxiNumberInput({
  id,
  value,
  onChange,
  invalid,
  disabled,
  prefix,
  suffix,
  min,
  max,
  maxFractionDigits = 0,
}: ITaxiNumberInputProps) {
  return (
    <InputNumber
      inputId={id}
      value={value}
      onValueChange={(event) => onChange(event.value ?? null)}
      mode="decimal"
      useGrouping={false}
      minFractionDigits={0}
      maxFractionDigits={maxFractionDigits}
      prefix={prefix}
      suffix={suffix}
      min={min}
      max={max}
      invalid={invalid}
      disabled={disabled}
      className="w-full"
      inputClassName={`${TAXI_INPUT_CLASS} ${invalid ? '!border-red-500' : ''}`}
    />
  );
}

export function TaxiStatusTag({
  active,
  activeLabel,
  inactiveLabel,
}: {
  active: boolean;
  activeLabel: string;
  inactiveLabel: string;
}) {
  return (
    <span
      className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${
        active
          ? 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300'
          : 'bg-gray-200 text-gray-700 dark:bg-gray-700 dark:text-gray-200'
      }`}
    >
      {active ? activeLabel : inactiveLabel}
    </span>
  );
}

interface ITaxiRowActionsProps {
  editLabel: string;
  deleteLabel?: string;
  onEdit: () => void;
  onDelete?: () => void;
}

export function TaxiRowActions({
  editLabel,
  deleteLabel,
  onEdit,
  onDelete,
}: ITaxiRowActionsProps) {
  return (
    <div className="flex gap-1">
      <Button
        type="button"
        icon="pi pi-pencil"
        rounded
        text
        severity="secondary"
        aria-label={editLabel}
        tooltip={editLabel}
        tooltipOptions={{ position: 'top' }}
        onClick={onEdit}
      />
      {onDelete && deleteLabel && (
        <Button
          type="button"
          icon="pi pi-trash"
          rounded
          text
          severity="danger"
          aria-label={deleteLabel}
          tooltip={deleteLabel}
          tooltipOptions={{ position: 'top' }}
          onClick={onDelete}
        />
      )}
    </div>
  );
}
