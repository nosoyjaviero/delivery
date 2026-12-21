'use client';

import { gql, useLazyQuery, useMutation, useQuery } from '@apollo/client';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { getTaxiErrorMessage } from '@/lib/hooks/useTaxiAdmin';

const APPLICATIONS = gql`
  query DriverApplications {
    driverApplications { id name identifier service status createdAt }
  }
`;
const APPLICATION = gql`
  query DriverApplication($id: UUID!) {
    driverApplication(id: $id) {
      id name identifier phone service status vehicleType vehiclePlate vehicleDescription
      taxiVehicleType wheelchairAccessible offersShared offersPrivate seatsTotal
      documentsDeletedAt documents { kind mimeType data }
    }
  }
`;
const REVIEW = gql`
  mutation ReviewDriverApplication($id: UUID!, $approve: Boolean!) {
    reviewDriverApplication(id: $id, approve: $approve) { id status }
  }
`;

interface ApplicationSummary {
  id: string;
  name: string;
  identifier: string;
  service: 'TAXI' | 'DELIVERY';
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  createdAt: string;
}
interface Application extends Omit<ApplicationSummary, 'createdAt'> {
  phone: string;
  vehicleType: string;
  vehiclePlate: string;
  vehicleDescription: string;
  taxiVehicleType: string | null;
  wheelchairAccessible: boolean;
  offersShared: boolean;
  offersPrivate: boolean;
  seatsTotal: number;
  documentsDeletedAt: string | null;
  documents: { kind: string; mimeType: string; data: string }[];
}

export default function DriverApplicationsTab() {
  const t = useTranslations('Taxi.applications');
  const { data, error, loading, refetch } = useQuery<{ driverApplications: ApplicationSummary[] }>(
    APPLICATIONS, { fetchPolicy: 'no-cache' }
  );
  const [getApplication, detail] = useLazyQuery<{ driverApplication: Application }>(APPLICATION, { fetchPolicy: 'no-cache' });
  const [review, { loading: saving }] = useMutation(REVIEW, { fetchPolicy: 'no-cache' });
  const [selectedId, setSelectedId] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [actionError, setActionError] = useState('');
  const application = detail.data?.driverApplication?.id === selectedId ? detail.data.driverApplication : null;

  const select = (id: string) => {
    setSelectedId(id);
    setConfirmed(false);
    setActionError('');
    void getApplication({ variables: { id } });
  };
  const decide = async (approve: boolean) => {
    if (!selectedId || (approve && !confirmed)) return;
    if (!window.confirm(approve ? t('confirmApprove') : t('confirmReject'))) return;
    setActionError('');
    try {
      await review({ variables: { id: selectedId, approve } });
      setSelectedId('');
      setConfirmed(false);
      await refetch();
    } catch (reason) {
      setActionError(getTaxiErrorMessage(reason, t('reviewError')));
    }
  };

  return (
    <section className="space-y-4">
      <h2 className="text-lg font-semibold dark:text-white">{t('title')}</h2>
      <p className="rounded bg-amber-50 p-3 text-sm text-amber-900">{t('testWarning')}</p>
      {loading && <p role="status">{t('loading')}</p>}
      {error && <p role="alert" className="text-red-600">{t('loadError')}: {error.message}</p>}
      {!loading && !error && !data?.driverApplications.length && <p className="dark:text-white">{t('empty')}</p>}
      <div className="grid gap-4 lg:grid-cols-2">
        <ul className="space-y-2">
          {data?.driverApplications.map((item) => (
            <li key={item.id}>
              <button type="button" onClick={() => select(item.id)} className="w-full rounded border p-3 text-left dark:text-white">
                <strong>{item.name}</strong> · {item.service === 'TAXI' ? t('taxi') : t('delivery')} · {t(item.status.toLowerCase() as 'pending' | 'approved' | 'rejected')}
                <span className="block text-sm">{item.identifier}</span>
              </button>
            </li>
          ))}
        </ul>
        {selectedId && <div className="space-y-3 rounded border p-4 dark:text-white">
          {detail.loading && <p role="status">{t('loading')}</p>}
          {detail.error && <p role="alert" className="text-red-600">{t('loadError')}: {detail.error.message}</p>}
          {application && <>
            <h3 className="font-bold">{application.name} · {application.identifier}</h3>
            <p>{t('phone')}: {application.phone}</p>
            <p>{t('vehicle')}: {application.vehicleType} · {application.vehiclePlate} · {application.vehicleDescription}</p>
            {application.service === 'TAXI' && <p>
              {application.taxiVehicleType} · {application.seatsTotal} {t('seats')} · {application.wheelchairAccessible ? t('accessible') : t('notAccessible')} · {[application.offersShared && t('shared'), application.offersPrivate && t('private')].filter(Boolean).join(', ')}
            </p>}
            <h4 className="font-semibold">{t('documents')}</h4>
            {!application.documents.length && <p>{t('documentsUnavailable')}</p>}
            {application.documents.map((document) => (
              <div key={document.kind} className="space-y-1">
                <p>{document.kind === 'IDENTITY' ? t('identity') : document.kind === 'LICENSE' ? t('license') : t('vehicleDocument')}</p>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img alt={document.kind} src={`data:${document.mimeType};base64,${document.data}`} className="max-h-64 max-w-full rounded border object-contain" />
              </div>
            ))}
            {application.status === 'PENDING' && <>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
                {t('reviewed')}
              </label>
              <div className="flex gap-2">
                <button type="button" disabled={saving || !confirmed || application.documents.length !== 3} onClick={() => void decide(true)} className="rounded bg-green-700 p-2 text-white disabled:opacity-50">{t('approve')}</button>
                <button type="button" disabled={saving} onClick={() => void decide(false)} className="rounded bg-red-700 p-2 text-white disabled:opacity-50">{t('reject')}</button>
              </div>
            </>}
          </>}
          {actionError && <p role="alert" className="text-red-600">{actionError}</p>}
        </div>}
      </div>
    </section>
  );
}
