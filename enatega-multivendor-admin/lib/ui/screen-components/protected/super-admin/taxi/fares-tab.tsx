'use client';

// Core
import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';

// Components
import CustomButton from '@/lib/ui/useable-components/button';
import CustomDialog from '@/lib/ui/useable-components/delete-dialog';
import Table from '@/lib/ui/useable-components/table';
import TaxiConfigurationCard from './configuration-card';
import TaxiFareDialog from './fare-dialog';
import TaxiRoadMapCard from './road-map-card';
import { TaxiRowActions, TaxiStatusTag, withRowId } from './shared';

// Hooks
import useToast from '@/lib/hooks/useToast';
import { useTaxiMutation } from '@/lib/hooks/useTaxiAdmin';

// GraphQL
import { DELETE_TAXI_FARE } from '@/lib/api/graphql';

// Interfaces and utils
import {
  ITaxiAdminOverview,
  ITaxiFare,
} from '@/lib/utils/interfaces/taxi.interface';
import { formatCrc, sortTaxiFares } from '@/lib/utils/methods/taxi';

export default function TaxiFaresTab({
  overview,
}: {
  overview: ITaxiAdminOverview;
}) {
  // Hooks
  const t = useTranslations('Taxi');
  const { showToast } = useToast();
  const { run: deleteFare, loading: deleting } = useTaxiMutation<{
    id: string;
  }>(DELETE_TAXI_FARE, 'deleteTaxiFare', t('errors.generic'));

  // States
  const [dialogVisible, setDialogVisible] = useState(false);
  const [editingFare, setEditingFare] = useState<ITaxiFare | null>(null);
  const [fareToDelete, setFareToDelete] = useState<ITaxiFare | null>(null);

  const { configuration, places, fares } = overview;
  const rows = useMemo(() => withRowId(sortTaxiFares(fares)), [fares]);

  const openDialog = (fare: ITaxiFare | null) => {
    setEditingFare(fare);
    setDialogVisible(true);
  };

  const onConfirmDelete = async () => {
    if (!fareToDelete) return;
    const result = await deleteFare({ id: fareToDelete.id });
    showToast(
      result.ok
        ? {
            type: 'success',
            title: t('fares.title'),
            message: t('fares.deleted'),
          }
        : { type: 'error', title: t('fares.title'), message: result.message }
    );
    if (result.ok) setFareToDelete(null);
  };

  const columns = [
    {
      headerName: t('fares.route'),
      propertyName: 'originName',
      body: (fare: ITaxiFare) => (
        <span className="font-medium">
          {fare.originName} <span aria-hidden="true">→</span>
          <span className="sr-only">{t('fares.to')}</span> {fare.destinationName}
        </span>
      ),
    },
    {
      headerName: t('fares.priceColumn'),
      propertyName: 'price',
      body: (fare: ITaxiFare) => formatCrc(fare.price),
    },
    {
      headerName: t('common.active'),
      propertyName: 'isActive',
      body: (fare: ITaxiFare) => (
        <TaxiStatusTag
          active={fare.isActive}
          activeLabel={t('common.active')}
          inactiveLabel={t('common.inactive')}
        />
      ),
    },
    {
      headerName: t('common.actions'),
      propertyName: 'actions',
      body: (fare: ITaxiFare) => (
        <TaxiRowActions
          editLabel={t('common.edit')}
          deleteLabel={t('common.delete')}
          onEdit={() => openDialog(fare)}
          onDelete={() => setFareToDelete(fare)}
        />
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <TaxiConfigurationCard configuration={configuration} />
      <TaxiRoadMapCard overview={overview} />

      <section
        aria-labelledby="taxi-pricing-title"
        className="rounded-xl border border-gray-200 bg-gray-50 p-4 text-sm dark:border-dark-600 dark:bg-dark-900 dark:text-white"
      >
        <h2 id="taxi-pricing-title" className="mb-2 text-lg font-semibold">
          {t('pricing.title')}
        </h2>
        <ol className="list-decimal space-y-1 pl-5">
          <li>{t('pricing.route')}</li>
          <li>
            {t('pricing.base', {
              fare: formatCrc(configuration.baseFare),
              radius: configuration.baseRadiusKm,
            })}
          </li>
          <li>
            {t('pricing.far', {
              fare: formatCrc(configuration.farFare),
              maxKm: configuration.maxTripKm,
            })}
          </li>
        </ol>
        <p className="mt-2 text-gray-600 dark:text-gray-300">
          {t('pricing.total')}
        </p>
      </section>

      <section aria-labelledby="taxi-fares-title">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2
              id="taxi-fares-title"
              className="text-lg font-semibold dark:text-white"
            >
              {t('fares.title')}
            </h2>
            <p className="text-sm text-gray-500 dark:text-gray-400">
              {t('fares.description')}
            </p>
          </div>
          <CustomButton
            type="button"
            icon="pi pi-plus"
            label={t('fares.add')}
            onClick={() => openDialog(null)}
            disabled={places.length < 2}
            className="h-10 rounded border border-gray-300 bg-black px-4 text-white dark:border-dark-600"
          />
        </div>
        {places.length < 2 && (
          <p role="status" className="mb-3 text-sm text-amber-700 dark:text-amber-300">
            {t('fares.needPlaces')}
          </p>
        )}
        <Table
          data={rows}
          columns={columns}
          rowsPerPage={10}
          minWidth="36rem"
        />
      </section>

      <TaxiFareDialog
        visible={dialogVisible}
        fare={editingFare}
        fares={fares}
        places={places}
        onHide={() => setDialogVisible(false)}
      />
      <CustomDialog
        visible={Boolean(fareToDelete)}
        loading={deleting}
        message={
          fareToDelete
            ? t('fares.deleteConfirm', {
                origin: fareToDelete.originName,
                destination: fareToDelete.destinationName,
              })
            : undefined
        }
        buttonConfig={{
          primaryButtonProp: { label: t('common.delete') },
          secondaryButtonProp: { label: t('common.cancel') },
        }}
        onHide={() => setFareToDelete(null)}
        onConfirm={onConfirmDelete}
      />
    </div>
  );
}
