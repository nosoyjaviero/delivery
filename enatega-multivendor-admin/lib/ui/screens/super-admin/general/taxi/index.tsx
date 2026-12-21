'use client';

// Core
import { useTranslations } from 'next-intl';

// Prime React
import { TabPanel, TabView } from 'primereact/tabview';

// Components
import ApiErrorAlert from '@/lib/ui/useable-components/api-error-alert';
import HeaderText from '@/lib/ui/useable-components/header-text';
import TaxiDriversTab from '@/lib/ui/screen-components/protected/super-admin/taxi/drivers-tab';
import TaxiFaresTab from '@/lib/ui/screen-components/protected/super-admin/taxi/fares-tab';
import TaxiPlacesTab from '@/lib/ui/screen-components/protected/super-admin/taxi/places-tab';
import TaxiVehicleTypesTab from '@/lib/ui/screen-components/protected/super-admin/taxi/vehicle-types-tab';
import DriverApplicationsTab from '@/lib/ui/screen-components/protected/super-admin/taxi/applications-tab';

// Hooks
import { useTaxiAdminOverview } from '@/lib/hooks/useTaxiAdmin';

export default function TaxiScreen() {
  // Hooks
  const t = useTranslations('Taxi');
  const { overview, loading, error, refetch } = useTaxiAdminOverview();

  return (
    <div className="flex h-screen flex-col overflow-hidden p-3">
      <div className="w-full flex-shrink-0">
        <HeaderText text={t('title')} />
        <p className="mb-3 text-sm text-gray-500 dark:text-gray-400">
          {t('subtitle')}
        </p>
      </div>
      <div className="flex-grow overflow-y-auto">
        {error && !overview && (
          <ApiErrorAlert
            error={error.graphQLErrors[0]?.message ?? error.message}
            title={t('errors.load')}
            refetch={refetch}
          />
        )}
        {!overview && loading && (
          <p role="status" className="p-4 text-gray-500 dark:text-gray-400">
            {t('common.loading')}
          </p>
        )}
        {overview && (
          <TabView
            panelContainerClassName="px-0 pb-8 dark:bg-transparent"
            className="taxi-admin-tabs dark:text-white"
          >
            <TabPanel header={t('tabs.fares')}>
              <TaxiFaresTab overview={overview} />
            </TabPanel>
            <TabPanel header={t('tabs.places')}>
              <TaxiPlacesTab overview={overview} />
            </TabPanel>
            <TabPanel header={t('tabs.drivers')}>
              <TaxiDriversTab overview={overview} />
            </TabPanel>
            <TabPanel header={t('vehicleTypes.title')}>
              <TaxiVehicleTypesTab overview={overview} />
            </TabPanel>
            <TabPanel header={t('applications.title')}>
              <DriverApplicationsTab />
            </TabPanel>
          </TabView>
        )}
      </div>
    </div>
  );
}
