'use client';

// Core
import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';

// Components
import CustomButton from '@/lib/ui/useable-components/button';
import CustomDialog from '@/lib/ui/useable-components/delete-dialog';
import Table from '@/lib/ui/useable-components/table';
import TaxiPlaceDialog from './place-dialog';
import { TaxiRowActions, TaxiStatusTag, withRowId } from './shared';

// Hooks
import useToast from '@/lib/hooks/useToast';
import { useTaxiMutation } from '@/lib/hooks/useTaxiAdmin';

// GraphQL
import { DELETE_TAXI_PLACE } from '@/lib/api/graphql';

// Interfaces
import {
  ITaxiAdminOverview,
  ITaxiPlace,
} from '@/lib/utils/interfaces/taxi.interface';

export default function TaxiPlacesTab({
  overview,
}: {
  overview: ITaxiAdminOverview;
}) {
  // Hooks
  const t = useTranslations('Taxi');
  const { showToast } = useToast();
  const { run: deletePlace, loading: deleting } = useTaxiMutation<{
    id: string;
  }>(DELETE_TAXI_PLACE, 'deleteTaxiPlace', t('errors.generic'));

  // States
  const [dialogVisible, setDialogVisible] = useState(false);
  const [editingPlace, setEditingPlace] = useState<ITaxiPlace | null>(null);
  const [placeToDelete, setPlaceToDelete] = useState<ITaxiPlace | null>(null);

  const { places, fares } = overview;
  const rows = useMemo(() => withRowId(places), [places]);
  const affectedFares = placeToDelete
    ? fares.filter(
        (fare) =>
          fare.originId === placeToDelete.id ||
          fare.destinationId === placeToDelete.id
      ).length
    : 0;

  const openDialog = (place: ITaxiPlace | null) => {
    setEditingPlace(place);
    setDialogVisible(true);
  };

  const onConfirmDelete = async () => {
    if (!placeToDelete) return;
    const result = await deletePlace({ id: placeToDelete.id });
    showToast(
      result.ok
        ? {
            type: 'success',
            title: t('places.title'),
            message: t('places.deleted'),
          }
        : { type: 'error', title: t('places.title'), message: result.message }
    );
    if (result.ok) setPlaceToDelete(null);
  };

  const columns = [
    { headerName: t('places.name'), propertyName: 'name' },
    {
      headerName: t('places.radius'),
      propertyName: 'radiusKm',
      body: (place: ITaxiPlace) => `${place.radiusKm} km`,
    },
    {
      headerName: t('common.active'),
      propertyName: 'isActive',
      body: (place: ITaxiPlace) => (
        <TaxiStatusTag
          active={place.isActive}
          activeLabel={t('common.active')}
          inactiveLabel={t('common.inactive')}
        />
      ),
    },
    {
      headerName: t('common.actions'),
      propertyName: 'actions',
      body: (place: ITaxiPlace) => (
        <TaxiRowActions
          editLabel={t('common.edit')}
          deleteLabel={t('common.delete')}
          onEdit={() => openDialog(place)}
          onDelete={() => setPlaceToDelete(place)}
        />
      ),
    },
  ];

  return (
    <section aria-labelledby="taxi-places-title">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2
            id="taxi-places-title"
            className="text-lg font-semibold dark:text-white"
          >
            {t('places.title')}
          </h2>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {t('places.description')}
          </p>
        </div>
        <CustomButton
          type="button"
          icon="pi pi-plus"
          label={t('places.add')}
          onClick={() => openDialog(null)}
          className="h-10 rounded border border-gray-300 bg-black px-4 text-white dark:border-dark-600"
        />
      </div>
      <Table data={rows} columns={columns} rowsPerPage={10} minWidth="32rem" />

      <TaxiPlaceDialog
        visible={dialogVisible}
        place={editingPlace}
        places={places}
        onHide={() => setDialogVisible(false)}
      />
      <CustomDialog
        visible={Boolean(placeToDelete)}
        loading={deleting}
        message={
          placeToDelete
            ? t('places.deleteConfirm', {
                name: placeToDelete.name,
                count: affectedFares,
              })
            : undefined
        }
        buttonConfig={{
          primaryButtonProp: { label: t('common.delete') },
          secondaryButtonProp: { label: t('common.cancel') },
        }}
        onHide={() => setPlaceToDelete(null)}
        onConfirm={onConfirmDelete}
      />
    </section>
  );
}
