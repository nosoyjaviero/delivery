'use client';

// Core
import { FormEvent, ReactNode } from 'react';
import { useTranslations } from 'next-intl';

// Prime React
import { Button } from 'primereact/button';
import { Dialog } from 'primereact/dialog';

// Components
import CustomButton from '@/lib/ui/useable-components/button';

interface ITaxiFormDialogProps {
  formId: string;
  visible: boolean;
  title: string;
  submitLabel: string;
  loading: boolean;
  width?: string;
  onHide: () => void;
  onSubmit: () => void;
  children: ReactNode;
}

export default function TaxiFormDialog({
  formId,
  visible,
  title,
  submitLabel,
  loading,
  width = '32rem',
  onHide,
  onSubmit,
  children,
}: ITaxiFormDialogProps) {
  const t = useTranslations('Taxi');

  const footer = (
    <div className="flex justify-end gap-2 dark:bg-dark-950">
      <CustomButton
        type="button"
        label={t('common.cancel')}
        onClick={onHide}
        className="h-9 rounded border border-gray-300 bg-transparent px-5 text-black dark:border-dark-600 dark:text-white"
      />
      <Button
        type="submit"
        form={formId}
        label={submitLabel}
        loading={loading}
        className="h-9 rounded border border-gray-300 bg-black px-5 text-white dark:border-dark-600"
      />
    </div>
  );

  return (
    <Dialog
      className="border dark:border-dark-600 dark:bg-dark-950 dark:text-white"
      headerClassName="dark:bg-dark-950 dark:text-white"
      contentClassName="dark:bg-dark-950 dark:text-white"
      visible={visible}
      header={title}
      style={{ width }}
      breakpoints={{ '960px': '85vw', '641px': '95vw' }}
      modal
      draggable={false}
      footer={footer}
      onHide={onHide}
    >
      <form
        id={formId}
        noValidate
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          onSubmit();
        }}
        className="flex flex-col gap-4"
      >
        {children}
      </form>
    </Dialog>
  );
}
