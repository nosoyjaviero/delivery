'use client';

// Core
import { useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';

// Prime React
import { AutoComplete, AutoCompleteSelectEvent } from 'primereact/autocomplete';
import { InputText } from 'primereact/inputtext';

// Components
import CustomInputSwitch from '@/lib/ui/useable-components/custom-input-switch';
import MapLibreZoneMap from '@/lib/ui/useable-components/maplibre-zone-map';
import TaxiFormDialog from './form-dialog';
import {
  describedBy,
  TAXI_INPUT_CLASS,
  TaxiField,
  TaxiNumberInput,
  useTaxiValidationText,
} from './shared';

// Hooks
import useMapPlaceSearch, {
  MapSearchPlace,
} from '@/lib/hooks/useMapPlaceSearch';
import useToast from '@/lib/hooks/useToast';
import { useTaxiMutation } from '@/lib/hooks/useTaxiAdmin';

// GraphQL
import { SAVE_TAXI_PLACE } from '@/lib/api/graphql';

// Interfaces and utils
import {
  ITaxiPlace,
  ITaxiPlaceForm,
} from '@/lib/utils/interfaces/taxi.interface';
import {
  buildCirclePath,
  TTaxiErrors,
  validateTaxiPlace,
  zoomForRadiusKm,
} from '@/lib/utils/methods/taxi';

interface ITaxiPlaceDialogProps {
  visible: boolean;
  place: ITaxiPlace | null;
  places: ITaxiPlace[];
  onHide: () => void;
}

// Golfito, Puntarenas.
const DEFAULT_CENTER = { lat: 8.6393, lng: -83.1656 };
const DEFAULT_RADIUS_KM = 1;

const roundCoordinate = (value: number) => Math.round(value * 1e6) / 1e6;

const buildForm = (place: ITaxiPlace | null): ITaxiPlaceForm => ({
  id: place?.id ?? null,
  name: place?.name ?? '',
  latitude: place?.latitude ?? null,
  longitude: place?.longitude ?? null,
  radiusKm: place?.radiusKm ?? DEFAULT_RADIUS_KM,
  isActive: place?.isActive ?? true,
});

export default function TaxiPlaceDialog({
  visible,
  place,
  places,
  onHide,
}: ITaxiPlaceDialogProps) {
  // Hooks
  const t = useTranslations('Taxi');
  const validationText = useTaxiValidationText();
  const { showToast } = useToast();
  const { run, loading } = useTaxiMutation<{
    id: string | null;
    name: string;
    latitude: number | null;
    longitude: number | null;
    radiusKm: number | null;
    isActive: boolean;
  }>(SAVE_TAXI_PLACE, 'saveTaxiPlace', t('errors.generic'));

  // States
  const [form, setForm] = useState<ITaxiPlaceForm>(buildForm(place));
  const [errors, setErrors] = useState<TTaxiErrors<ITaxiPlaceForm>>({});
  const [submitError, setSubmitError] = useState('');
  const [viewCenter, setViewCenter] = useState(DEFAULT_CENTER);

  // Search
  const [searchText, setSearchText] = useState('');
  const [query, setQuery] = useState('');
  const [selectedSearchPlace, setSelectedSearchPlace] =
    useState<MapSearchPlace | null>(null);
  const { options, error: searchError } = useMapPlaceSearch(
    query,
    selectedSearchPlace
  );

  useEffect(() => {
    if (!visible) return;
    const initial = buildForm(place);
    setForm(initial);
    setErrors({});
    setSubmitError('');
    setSearchText('');
    setQuery('');
    setSelectedSearchPlace(null);
    setViewCenter(
      initial.latitude !== null && initial.longitude !== null
        ? { lat: initial.latitude, lng: initial.longitude }
        : DEFAULT_CENTER
    );
  }, [visible, place]);

  const hasPoint =
    typeof form.latitude === 'number' && typeof form.longitude === 'number';
  const point = useMemo(
    () =>
      hasPoint
        ? { lat: Number(form.latitude), lng: Number(form.longitude) }
        : null,
    [hasPoint, form.latitude, form.longitude]
  );
  const radiusKm = form.radiusKm && form.radiusKm > 0 ? form.radiusKm : 0;
  const circle = useMemo(
    () => (point && radiusKm ? buildCirclePath(point, radiusKm) : []),
    [point, radiusKm]
  );
  const otherCircles = useMemo(
    () =>
      places
        .filter((item) => item.id !== form.id)
        .map((item) =>
          buildCirclePath({ lat: item.latitude, lng: item.longitude }, item.radiusKm)
        ),
    [places, form.id]
  );
  const zoom = zoomForRadiusKm(radiusKm || DEFAULT_RADIUS_KM);

  const setPoint = (next: { lat: number; lng: number }, recenter: boolean) => {
    setForm((current) => ({
      ...current,
      latitude: roundCoordinate(next.lat),
      longitude: roundCoordinate(next.lng),
    }));
    if (recenter) setViewCenter(next);
  };

  const onSelectSearchPlace = (event: AutoCompleteSelectEvent) => {
    const selected = event.value as MapSearchPlace;
    if (!selected) return;
    setSelectedSearchPlace(selected);
    setSearchText(selected.description);
    setPoint({ lat: selected.latitude, lng: selected.longitude }, true);
  };

  const onSubmit = async () => {
    const nextErrors = validateTaxiPlace(form);
    setErrors(nextErrors);
    setSubmitError('');
    if (Object.keys(nextErrors).length > 0) return;

    const result = await run({
      id: form.id,
      name: form.name.trim(),
      latitude: form.latitude,
      longitude: form.longitude,
      radiusKm: form.radiusKm,
      isActive: form.isActive,
    });
    if (result.ok) {
      showToast({
        type: 'success',
        title: t('places.title'),
        message: t(form.id ? 'places.updated' : 'places.created'),
      });
      onHide();
    } else {
      setSubmitError(result.message);
      showToast({
        type: 'error',
        title: t('places.title'),
        message: result.message,
      });
    }
  };

  const nameError = validationText(errors.name);
  const latitudeError = validationText(errors.latitude);
  const longitudeError = validationText(errors.longitude);
  const radiusError = validationText(errors.radiusKm);

  return (
    <TaxiFormDialog
      formId="taxi-place-form"
      visible={visible}
      title={form.id ? t('places.editTitle') : t('places.addTitle')}
      submitLabel={form.id ? t('common.update') : t('common.add')}
      loading={loading}
      width="44rem"
      onHide={onHide}
      onSubmit={onSubmit}
    >
      <TaxiField id="taxi-place-name" label={t('places.name')} error={nameError}>
        <InputText
          id="taxi-place-name"
          value={form.name}
          maxLength={120}
          onChange={(event) =>
            setForm((current) => ({ ...current, name: event.target.value }))
          }
          invalid={Boolean(nameError)}
          aria-invalid={Boolean(nameError)}
          aria-describedby={describedBy('taxi-place-name', undefined, nameError)}
          className={TAXI_INPUT_CLASS}
        />
      </TaxiField>

      <TaxiField
        id="taxi-place-search"
        label={t('places.search')}
        hint={searchError || t('places.searchHint')}
      >
        <AutoComplete
          inputId="taxi-place-search"
          value={searchText}
          suggestions={options}
          completeMethod={(event) => setQuery(event.query)}
          onChange={(event) => {
            if (typeof event.value === 'string') setSearchText(event.value);
          }}
          onSelect={onSelectSearchPlace}
          field="description"
          forceSelection={false}
          placeholder={t('places.searchPlaceholder')}
          emptyMessage={t('places.noResults')}
          className="w-full"
          inputClassName={TAXI_INPUT_CLASS}
          itemTemplate={(item: MapSearchPlace) => (
            <span className="text-sm">{item.description}</span>
          )}
        />
      </TaxiField>

      <div>
        <MapLibreZoneMap
          center={viewCenter}
          zoom={zoom}
          height="320px"
          path={circle}
          zones={otherCircles}
          marker={point}
          onMapClick={(next) => setPoint(next, false)}
          onMarkerChange={(next) => setPoint(next, false)}
        />
        <small className="text-gray-500 dark:text-gray-400">
          {t('places.mapHint')}
        </small>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <TaxiField
          id="taxi-place-latitude"
          label={t('places.latitude')}
          error={latitudeError}
        >
          <TaxiNumberInput
            id="taxi-place-latitude"
            value={form.latitude}
            onChange={(latitude) => {
              setForm((current) => ({ ...current, latitude }));
              if (typeof latitude === 'number' && typeof form.longitude === 'number') {
                setViewCenter({ lat: latitude, lng: form.longitude });
              }
            }}
            min={-90}
            max={90}
            maxFractionDigits={6}
            invalid={Boolean(latitudeError)}
          />
        </TaxiField>
        <TaxiField
          id="taxi-place-longitude"
          label={t('places.longitude')}
          error={longitudeError}
        >
          <TaxiNumberInput
            id="taxi-place-longitude"
            value={form.longitude}
            onChange={(longitude) => {
              setForm((current) => ({ ...current, longitude }));
              if (typeof longitude === 'number' && typeof form.latitude === 'number') {
                setViewCenter({ lat: form.latitude, lng: longitude });
              }
            }}
            min={-180}
            max={180}
            maxFractionDigits={6}
            invalid={Boolean(longitudeError)}
          />
        </TaxiField>
        <TaxiField
          id="taxi-place-radius"
          label={t('places.radius')}
          hint={t('places.radiusHint')}
          error={radiusError}
        >
          <TaxiNumberInput
            id="taxi-place-radius"
            value={form.radiusKm}
            onChange={(next) =>
              setForm((current) => ({ ...current, radiusKm: next }))
            }
            suffix=" km"
            min={0.1}
            max={99999}
            maxFractionDigits={2}
            invalid={Boolean(radiusError)}
          />
        </TaxiField>
      </div>

      <div>
        <CustomInputSwitch
          className="!ml-0"
          isActive={form.isActive}
          label={t('places.active')}
          onChange={(event) =>
            setForm((current) => ({ ...current, isActive: event.target.checked }))
          }
        />
      </div>
      {submitError && (
        <p role="alert" className="text-sm text-red-500">
          {submitError}
        </p>
      )}
    </TaxiFormDialog>
  );
}
