'use client';

// Core
import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';

// Components
import CustomButton from '@/lib/ui/useable-components/button';
import Table from '@/lib/ui/useable-components/table';
import TaxiDriverDialog from './driver-dialog';
import { TaxiRowActions, TaxiStatusTag, withRowId } from './shared';

// Interfaces and utils
import {
  ITaxiAdminOverview,
  ITaxiDriver,
} from '@/lib/utils/interfaces/taxi.interface';
import { buildMapLink } from '@/lib/utils/methods/taxi';

export default function TaxiDriversTab({
  overview,
}: {
  overview: ITaxiAdminOverview;
}) {
  // Hooks
  const t = useTranslations('Taxi');

  // States
  const [dialogVisible, setDialogVisible] = useState(false);
  const [editingDriver, setEditingDriver] = useState<ITaxiDriver | null>(null);
  const [createdEmail, setCreatedEmail] = useState('');

  const rows = useMemo(() => withRowId(overview.drivers), [overview.drivers]);

  const openDialog = (driver: ITaxiDriver | null) => {
    setEditingDriver(driver);
    setDialogVisible(true);
  };

  const columns = [
    { headerName: t('drivers.name'), propertyName: 'name' },
    { headerName: t('drivers.email'), propertyName: 'identifier' },
    {
      headerName: t('drivers.phone'),
      propertyName: 'phone',
      body: (driver: ITaxiDriver) => driver.phone || '—',
    },
    {
      headerName: t('drivers.plate'),
      propertyName: 'vehiclePlate',
      body: (driver: ITaxiDriver) => driver.vehiclePlate || '—',
    },
    {
      headerName: t('drivers.vehicle'),
      propertyName: 'vehicleDescription',
      body: (driver: ITaxiDriver) => driver.vehicleDescription || '—',
    },
    {
      headerName: t('drivers.seats'),
      propertyName: 'seatsTotal',
      body: (driver: ITaxiDriver) =>
        t('drivers.seatsFree', {
          free: driver.seatsFree,
          total: driver.seatsTotal,
        }),
    },
    {
      headerName: t('drivers.available'),
      propertyName: 'available',
      body: (driver: ITaxiDriver) => (
        <TaxiStatusTag
          active={driver.available}
          activeLabel={t('drivers.availableYes')}
          inactiveLabel={t('drivers.availableNo')}
        />
      ),
    },
    {
      headerName: t('common.active'),
      propertyName: 'isActive',
      body: (driver: ITaxiDriver) => (
        <TaxiStatusTag
          active={driver.isActive}
          activeLabel={t('common.active')}
          inactiveLabel={t('common.inactive')}
        />
      ),
    },
    {
      headerName: t('drivers.location'),
      propertyName: 'latitude',
      body: (driver: ITaxiDriver) =>
        driver.latitude !== null && driver.longitude !== null ? (
          <a
            href={buildMapLink(driver.latitude, driver.longitude)}
            target="_blank"
            rel="noopener noreferrer"
            className="text-blue-600 underline dark:text-blue-400"
          >
            {t('drivers.viewOnMap')}
          </a>
        ) : (
          <span className="text-gray-500">{t('drivers.noLocation')}</span>
        ),
    },
    {
      headerName: t('common.actions'),
      propertyName: 'actions',
      body: (driver: ITaxiDriver) => (
        <TaxiRowActions
          editLabel={t('common.edit')}
          onEdit={() => openDialog(driver)}
        />
      ),
    },
  ];

  return (
    <section aria-labelledby="taxi-drivers-title">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2
            id="taxi-drivers-title"
            className="text-lg font-semibold dark:text-white"
          >
            {t('drivers.title')}
          </h2>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {t('drivers.description')}
          </p>
        </div>
        <CustomButton
          type="button"
          icon="pi pi-plus"
          label={t('drivers.add')}
          onClick={() => openDialog(null)}
          className="h-10 rounded border border-gray-300 bg-black px-4 text-white dark:border-dark-600"
        />
      </div>

      {createdEmail && (
        <div
          role="status"
          className="mb-3 flex items-start justify-between gap-3 rounded-lg bg-green-50 p-3 text-sm text-green-900 dark:bg-green-900/20 dark:text-green-200"
        >
          <span>{t('drivers.createdHint', { email: createdEmail })}</span>
          <button
            type="button"
            aria-label={t('common.close')}
            className="pi pi-times"
            onClick={() => setCreatedEmail('')}
          />
        </div>
      )}

      <Table data={rows} columns={columns} rowsPerPage={10} minWidth="70rem" />

      <TaxiDriverDialog
        visible={dialogVisible}
        driver={editingDriver}
        onHide={() => setDialogVisible(false)}
        onCreated={setCreatedEmail}
      />
    </section>
  );
}
