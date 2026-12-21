'use client';

import { useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { AutoComplete, AutoCompleteSelectEvent } from 'primereact/autocomplete';
import { InputText } from 'primereact/inputtext';

import { DELETE_TAXI_ROAD_SEGMENT, SAVE_TAXI_BASE_CENTER, SAVE_TAXI_ROAD_SEGMENT } from '@/lib/api/graphql';
import useMapPlaceSearch, { MapSearchPlace } from '@/lib/hooks/useMapPlaceSearch';
import { useTaxiMutation } from '@/lib/hooks/useTaxiAdmin';
import useToast from '@/lib/hooks/useToast';
import CustomDialog from '@/lib/ui/useable-components/delete-dialog';
import MapLibreZoneMap from '@/lib/ui/useable-components/maplibre-zone-map';
import { ITaxiAdminOverview, ITaxiMapPoint, ITaxiRoadSegment } from '@/lib/utils/interfaces/taxi.interface';
import { buildCirclePath, formatCrc, zoomForRadiusKm } from '@/lib/utils/methods/taxi';
import { TAXI_INPUT_CLASS, TaxiField, TaxiNumberInput } from './shared';

type DrawMode = 'center' | 'road' | 'corridor';
type SegmentForm = Omit<ITaxiRoadSegment, 'id'> & { id: string | null };
const DEFAULT_CENTER = { lat: 8.6393, lng: -83.1656 };
const emptySegment = (): SegmentForm => ({
  id: null, name: '', path: [], corridor: [],
  forwardPrice: null, reversePrice: null, isActive: true,
});
const buttonClass = 'rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium dark:border-dark-600 dark:text-white disabled:opacity-50';
const pointAtPrecision = (point: ITaxiMapPoint) => ({
  lat: Math.round(point.lat * 1e6) / 1e6,
  lng: Math.round(point.lng * 1e6) / 1e6,
});

export default function TaxiRoadMapCard({ overview }: { overview: ITaxiAdminOverview }) {
  const t = useTranslations('Taxi.map');
  const { showToast } = useToast();
  const { configuration, roadSegments } = overview;
  const { run: saveCenter, loading: savingCenter } = useTaxiMutation<{
    latitude: number | null; longitude: number | null;
  }>(SAVE_TAXI_BASE_CENTER, 'saveTaxiBaseCenter', t('error'));
  const { run: saveSegment, loading: savingSegment } = useTaxiMutation<SegmentForm>(
    SAVE_TAXI_ROAD_SEGMENT, 'saveTaxiRoadSegment', t('error')
  );
  const { run: deleteSegment, loading: deleting } = useTaxiMutation<{ id: string }>(
    DELETE_TAXI_ROAD_SEGMENT, 'deleteTaxiRoadSegment', t('error')
  );
  const [center, setCenter] = useState<ITaxiMapPoint | null>(null);
  const [viewCenter, setViewCenter] = useState(DEFAULT_CENTER);
  const [mode, setMode] = useState<DrawMode>('center');
  const [form, setForm] = useState<SegmentForm>(emptySegment);
  const [error, setError] = useState('');
  const [toDelete, setToDelete] = useState<ITaxiRoadSegment | null>(null);
  const [searchText, setSearchText] = useState('');
  const [query, setQuery] = useState('');
  const [selectedPlace, setSelectedPlace] = useState<MapSearchPlace | null>(null);
  const { options, error: searchError } = useMapPlaceSearch(query, selectedPlace);

  useEffect(() => {
    const lat = configuration.baseCenterLatitude;
    const lng = configuration.baseCenterLongitude;
    const value = typeof lat === 'number' && typeof lng === 'number' ? { lat, lng } : null;
    setCenter(value);
    if (value) setViewCenter(value);
  }, [configuration.baseCenterLatitude, configuration.baseCenterLongitude]);

  const circle = useMemo(
    () => center ? buildCirclePath(center, configuration.baseRadiusKm) : [],
    [center, configuration.baseRadiusKm]
  );
  const updateMap = (rawPoint: ITaxiMapPoint) => {
    const point = pointAtPrecision(rawPoint);
    setError('');
    if (mode === 'center') setCenter(point);
    else if (mode === 'road') setForm((current) => ({ ...current, path: [...current.path, point] }));
    else setForm((current) => ({ ...current, corridor: [...current.corridor, point] }));
  };
  const selectSearchPlace = (event: AutoCompleteSelectEvent) => {
    const place = event.value as MapSearchPlace;
    setSelectedPlace(place);
    setSearchText(place.description);
    setViewCenter({ lat: place.latitude, lng: place.longitude });
  };
  const saveBaseCenter = async () => {
    if (!center) { setError(t('pickCenter')); return; }
    const result = await saveCenter({ latitude: center.lat, longitude: center.lng });
    if (!result.ok) setError(result.message);
    else { setError(''); showToast({ type: 'success', title: t('title'), message: t('centerSaved') }); }
  };
  const save = async () => {
    if (!form.name.trim() || form.path.length < 2 || form.corridor.length < 3 ||
        (form.forwardPrice === null && form.reversePrice === null)) {
      setError(t('required'));
      return;
    }
    const result = await saveSegment({
      id: form.id, name: form.name.trim(),
      path: form.path.map(pointAtPrecision), corridor: form.corridor.map(pointAtPrecision),
      forwardPrice: form.forwardPrice, reversePrice: form.reversePrice, isActive: form.isActive,
    });
    if (!result.ok) { setError(result.message); return; }
    setError('');
    setForm(emptySegment());
    setMode('road');
    showToast({ type: 'success', title: t('title'), message: t('segmentSaved') });
  };
  const edit = (segment: ITaxiRoadSegment) => {
    setForm({ ...segment, path: [...segment.path], corridor: [...segment.corridor] });
    if (segment.path[0]) setViewCenter(segment.path[0]);
    setMode('road');
    setError('');
  };
  const remove = async () => {
    if (!toDelete) return;
    const result = await deleteSegment({ id: toDelete.id });
    if (!result.ok) { setError(result.message); return; }
    if (form.id === toDelete.id) setForm(emptySegment());
    setToDelete(null);
    setError('');
    showToast({ type: 'success', title: t('title'), message: t('segmentDeleted') });
  };

  return (
    <section aria-labelledby="taxi-map-title" className="space-y-4 rounded-xl border border-gray-200 p-4 dark:border-dark-600">
      <h2 id="taxi-map-title" className="text-lg font-semibold dark:text-white">{t('title')}</h2>
      <p className="text-sm text-gray-600 dark:text-gray-300">{t('description')}</p>
      <TaxiField id="taxi-map-search" label={t('search')} hint={searchError || t('searchHint')}>
        <AutoComplete
          inputId="taxi-map-search" value={searchText} suggestions={options}
          completeMethod={(event) => setQuery(event.query)}
          onChange={(event) => { if (typeof event.value === 'string') setSearchText(event.value); }}
          onSelect={selectSearchPlace} field="description" forceSelection={false}
          className="w-full" inputClassName={TAXI_INPUT_CLASS}
        />
      </TaxiField>
      <div role="group" aria-label={t('drawMode')} className="flex flex-wrap gap-2">
        {(['center', 'road', 'corridor'] as const).map((item) => (
          <button key={item} type="button" aria-pressed={mode === item} onClick={() => setMode(item)}
            className={`${buttonClass} ${mode === item ? '!border-blue-600 bg-blue-100 dark:bg-blue-900' : ''}`}>
            {t(item)}
          </button>
        ))}
      </div>
      <p className="text-sm text-gray-600 dark:text-gray-300">{t(`${mode}Hint`)}</p>
      <MapLibreZoneMap
        center={viewCenter} zoom={zoomForRadiusKm(configuration.baseRadiusKm)} height="420px"
        zones={circle.length ? [circle] : []} path={form.corridor} linePath={form.path}
        marker={mode === 'center' ? center : null}
        onMapClick={updateMap}
        onMarkerChange={mode === 'center' ? (point) => setCenter(pointAtPrecision(point)) : undefined}
        onPathChange={mode === 'corridor' ? (path) => setForm((current) => ({ ...current, corridor: path.map(pointAtPrecision) })) : undefined}
        onLinePathChange={mode === 'road' ? (path) => setForm((current) => ({ ...current, path: path.map(pointAtPrecision) })) : undefined}
      />
      {mode === 'center' ? (
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className={buttonClass} onClick={() => void saveBaseCenter()} disabled={savingCenter}>
            {t('saveCenter')}
          </button>
          <span className="text-sm text-gray-600 dark:text-gray-300">
            {center ? `${center.lat.toFixed(6)}, ${center.lng.toFixed(6)}` : t('centerNotSet')}
          </span>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button type="button" className={buttonClass} onClick={() => setForm((current) =>
            mode === 'road' ? { ...current, path: current.path.slice(0, -1) } : { ...current, corridor: current.corridor.slice(0, -1) })}>
            {t('undoPoint')}
          </button>
          <button type="button" className={buttonClass} onClick={() => setForm((current) =>
            mode === 'road' ? { ...current, path: [] } : { ...current, corridor: [] })}>
            {t('clearDrawing')}
          </button>
        </div>
      )}
      <div className="space-y-3 border-t border-gray-200 pt-4 dark:border-dark-600">
        <h3 className="font-semibold dark:text-white">{form.id ? t('editSegment') : t('newSegment')}</h3>
        <TaxiField id="taxi-road-name" label={t('name')}>
          <InputText id="taxi-road-name" value={form.name} maxLength={120} className={TAXI_INPUT_CLASS}
            onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} />
        </TaxiField>
        <div className="grid gap-3 sm:grid-cols-2">
          <TaxiField id="taxi-road-forward" label={t('forward')} hint={t('priceHint')}>
            <TaxiNumberInput id="taxi-road-forward" value={form.forwardPrice} min={1} max={99999} prefix="₡ " maxFractionDigits={2}
              onChange={(forwardPrice) => setForm((current) => ({ ...current, forwardPrice }))} />
          </TaxiField>
          <TaxiField id="taxi-road-reverse" label={t('reverse')} hint={t('priceHint')}>
            <TaxiNumberInput id="taxi-road-reverse" value={form.reversePrice} min={1} max={99999} prefix="₡ " maxFractionDigits={2}
              onChange={(reversePrice) => setForm((current) => ({ ...current, reversePrice }))} />
          </TaxiField>
        </div>
        <label className="flex items-center gap-2 text-sm dark:text-white">
          <input type="checkbox" checked={form.isActive} onChange={(event) => setForm((current) => ({ ...current, isActive: event.target.checked }))} />
          {t('active')}
        </label>
        {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="button" className={buttonClass} onClick={() => void save()} disabled={savingSegment}>{t('saveSegment')}</button>
          <button type="button" className={buttonClass} onClick={() => { setForm(emptySegment()); setError(''); setMode('road'); }}>{t('new')}</button>
        </div>
      </div>
      <div className="space-y-2 border-t border-gray-200 pt-4 dark:border-dark-600">
        <h3 className="font-semibold dark:text-white">{t('segments')}</h3>
        {!roadSegments.length && <p className="text-sm dark:text-white">{t('empty')}</p>}
        {roadSegments.map((segment) => (
          <div key={segment.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-gray-200 p-3 dark:border-dark-600 dark:text-white">
            <div>
              <strong>{segment.name}</strong>{!segment.isActive && ` (${t('inactive')})`}
              <p className="text-sm">{t('prices', {
                forward: segment.forwardPrice === null ? '—' : formatCrc(segment.forwardPrice),
                reverse: segment.reversePrice === null ? '—' : formatCrc(segment.reversePrice),
              })}</p>
            </div>
            <div className="flex gap-2">
              <button type="button" className={buttonClass} onClick={() => edit(segment)}>{t('edit')}</button>
              <button type="button" className={buttonClass} onClick={() => setToDelete(segment)}>{t('delete')}</button>
            </div>
          </div>
        ))}
      </div>
      <CustomDialog visible={Boolean(toDelete)} loading={deleting}
        message={toDelete ? t('deleteConfirm', { name: toDelete.name }) : undefined}
        buttonConfig={{ primaryButtonProp: { label: t('delete') }, secondaryButtonProp: { label: t('cancel') } }}
        onHide={() => setToDelete(null)} onConfirm={() => void remove()} />
    </section>
  );
}
