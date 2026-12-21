'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { SAVE_TAXI_VEHICLE_TYPE } from '@/lib/api/graphql/mutations/taxi';
import { useTaxiMutation } from '@/lib/hooks/useTaxiAdmin';
import { ITaxiAdminOverview } from '@/lib/utils/interfaces/taxi.interface';

export default function TaxiVehicleTypesTab({ overview }: { overview: ITaxiAdminOverview }) {
  const t = useTranslations('Taxi.vehicleTypes');
  const [id, setId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [isActive, setActive] = useState(true);
  const [error, setError] = useState('');
  const { run, loading } = useTaxiMutation<{ id: string | null; name: string; isActive: boolean }>(
    SAVE_TAXI_VEHICLE_TYPE, 'saveTaxiVehicleType', t('error')
  );
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    const result = await run({ id, name: name.trim(), isActive });
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setId(null);
    setName('');
    setActive(true);
  };
  return (
    <section className="space-y-4">
      <h2 className="text-lg font-semibold dark:text-white">{t('title')}</h2>
      <p className="text-sm text-gray-600 dark:text-gray-300">{t('hint')}</p>
      <form onSubmit={submit} className="flex flex-wrap items-end gap-3">
        <label className="text-sm dark:text-white">{t('name')}
          <input required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} className="ml-2 rounded border p-2 text-black" />
        </label>
        <label className="text-sm dark:text-white">
          <input type="checkbox" checked={isActive} onChange={(e) => setActive(e.target.checked)} /> {t('active')}
        </label>
        <button disabled={loading || !name.trim()} className="rounded bg-black p-2 text-white disabled:opacity-50">{id ? t('update') : t('add')}</button>
        {id && <button type="button" onClick={() => { setId(null); setName(''); setActive(true); }} className="rounded border p-2 dark:text-white">{t('cancel')}</button>}
      </form>
      {error && <p role="alert" className="text-red-600">{error}</p>}
      <ul className="space-y-2">
        {overview.vehicleTypes.map((type) => (
          <li key={type.id} className="flex items-center justify-between rounded border p-3 dark:text-white">
            <span>{type.name} · {type.isActive ? t('active') : t('inactive')}</span>
            <button type="button" className="underline" onClick={() => { setId(type.id); setName(type.name); setActive(type.isActive); setError(''); }}>{t('edit')}</button>
          </li>
        ))}
      </ul>
    </section>
  );
}
