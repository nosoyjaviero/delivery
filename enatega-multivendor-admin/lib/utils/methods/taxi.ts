import {
  ITaxiConfiguration,
  ITaxiDriverForm,
  ITaxiFare,
  ITaxiFareForm,
  ITaxiPlaceForm,
  TTaxiConfigurationForm,
} from '../interfaces/taxi.interface';

// Error keys are resolved by the UI under `Taxi.errors.*`.
export interface ITaxiValidationError {
  key: 'required' | 'range' | 'integer' | 'email' | 'passwordMin' | 'sameRoute';
  values?: Record<string, number>;
}

export const TAXI_MAX_AMOUNT = 99999;
export const TAXI_MAX_DISTANCE_KM = 999.99;
export const TAXI_MIN_PASSWORD_LENGTH = 8;

type TNumeric = number | null | undefined;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const isNumber = (value: TNumeric): value is number =>
  typeof value === 'number' && Number.isFinite(value);

const checkNumber = (
  value: TNumeric,
  min: number,
  max: number,
  integer = false
): ITaxiValidationError | undefined => {
  if (!isNumber(value)) return { key: 'required' };
  if (integer && !Number.isInteger(value)) return { key: 'integer' };
  if (value < min || value > max) return { key: 'range', values: { min, max } };
  return undefined;
};

export type TTaxiErrors<T> = Partial<Record<keyof T, ITaxiValidationError>>;

const collect = <T>(
  entries: [keyof T, ITaxiValidationError | undefined][]
): TTaxiErrors<T> => {
  const errors: TTaxiErrors<T> = {};
  entries.forEach(([field, error]) => {
    if (error) errors[field] = error;
  });
  return errors;
};

// Only call after `validateTaxiConfiguration` reports no errors.
export const toTaxiConfigurationInput = (
  form: TTaxiConfigurationForm
): ITaxiConfiguration => ({
  baseFare: Number(form.baseFare),
  baseRadiusKm: Number(form.baseRadiusKm),
  farFare: Number(form.farFare),
  maxTripKm: Number(form.maxTripKm),
  maxPassengers: Number(form.maxPassengers),
  searchRadiusKm: Number(form.searchRadiusKm),
  offerTimeoutSeconds: Number(form.offerTimeoutSeconds),
  locationMaxAgeMinutes: Number(form.locationMaxAgeMinutes),
});

export const validateTaxiConfiguration = (
  form: TTaxiConfigurationForm
): TTaxiErrors<ITaxiConfiguration> =>
  collect<ITaxiConfiguration>([
    ['baseFare', checkNumber(form.baseFare, 1, TAXI_MAX_AMOUNT)],
    ['baseRadiusKm', checkNumber(form.baseRadiusKm, 0.5, TAXI_MAX_DISTANCE_KM)],
    ['farFare', checkNumber(form.farFare, 1, TAXI_MAX_AMOUNT)],
    ['maxTripKm', checkNumber(form.maxTripKm, 1, TAXI_MAX_DISTANCE_KM)],
    ['maxPassengers', checkNumber(form.maxPassengers, 1, 12, true)],
    ['searchRadiusKm', checkNumber(form.searchRadiusKm, 1, TAXI_MAX_DISTANCE_KM)],
    [
      'offerTimeoutSeconds',
      checkNumber(form.offerTimeoutSeconds, 10, 120, true),
    ],
    [
      'locationMaxAgeMinutes',
      checkNumber(form.locationMaxAgeMinutes, 1, 120, true),
    ],
  ]);

export const validateTaxiPlace = (
  form: ITaxiPlaceForm
): TTaxiErrors<ITaxiPlaceForm> =>
  collect<ITaxiPlaceForm>([
    ['name', form.name.trim() ? undefined : { key: 'required' }],
    ['latitude', checkNumber(form.latitude, -90, 90)],
    ['longitude', checkNumber(form.longitude, -180, 180)],
    ['radiusKm', checkNumber(form.radiusKm, 0.1, TAXI_MAX_AMOUNT)],
  ]);

export const validateTaxiFare = (
  form: ITaxiFareForm
): TTaxiErrors<ITaxiFareForm> =>
  collect<ITaxiFareForm>([
    ['originId', form.originId ? undefined : { key: 'required' }],
    [
      'destinationId',
      !form.destinationId
        ? { key: 'required' }
        : form.destinationId === form.originId
          ? { key: 'sameRoute' }
          : undefined,
    ],
    ['price', checkNumber(form.price, 1, TAXI_MAX_AMOUNT)],
  ]);

export const validateTaxiDriver = (
  form: ITaxiDriverForm
): TTaxiErrors<ITaxiDriverForm> => {
  const isEdit = Boolean(form.id);
  let passwordError: ITaxiValidationError | undefined;
  if (!form.password) {
    passwordError = isEdit ? undefined : { key: 'required' };
  } else if (form.password.length < TAXI_MIN_PASSWORD_LENGTH) {
    passwordError = {
      key: 'passwordMin',
      values: { min: TAXI_MIN_PASSWORD_LENGTH },
    };
  }

  return collect<ITaxiDriverForm>([
    ['name', form.name.trim() ? undefined : { key: 'required' }],
    [
      'identifier',
      !form.identifier.trim()
        ? { key: 'required' }
        : EMAIL_PATTERN.test(form.identifier.trim())
          ? undefined
          : { key: 'email' },
    ],
    ['password', passwordError],
    ['seatsTotal', checkNumber(form.seatsTotal, 1, 12, true)],
  ]);
};

// Money in colones: "₡1.500", with decimal comma only when needed.
export const formatCrc = (amount: number): string => {
  if (!Number.isFinite(amount)) return '₡0';
  const rounded = Math.round(Math.abs(amount) * 100) / 100;
  const [integerPart, decimalPart] = rounded.toFixed(2).split('.');
  const grouped = integerPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const decimals = decimalPart === '00' ? '' : `,${decimalPart}`;
  return `${amount < 0 ? '-' : ''}₡${grouped}${decimals}`;
};

// Fares that saving this route would overwrite: saveTaxiFare upserts by (origin, destination).
export const findOverwrittenFares = (
  fares: ITaxiFare[],
  originId: string,
  destinationId: string,
  bothDirections: boolean
): ITaxiFare[] =>
  fares.filter(
    (fare) =>
      (fare.originId === originId && fare.destinationId === destinationId) ||
      (bothDirections &&
        fare.originId === destinationId &&
        fare.destinationId === originId)
  );

export const sortTaxiFares = (fares: ITaxiFare[]): ITaxiFare[] =>
  [...fares].sort(
    (a, b) =>
      a.originName.localeCompare(b.originName, 'es') ||
      a.destinationName.localeCompare(b.destinationName, 'es')
  );

export interface ITaxiMapPoint {
  lat: number;
  lng: number;
}

// Polygon approximating a circle, used to draw a place radius on the map.
export const buildCirclePath = (
  center: ITaxiMapPoint,
  radiusKm: number,
  steps = 60
): ITaxiMapPoint[] => {
  const angularDistance = (radiusKm * 1000) / 6_371_008.8;
  const latitude = (center.lat * Math.PI) / 180;
  const longitude = (center.lng * Math.PI) / 180;
  const path: ITaxiMapPoint[] = [];

  for (let step = 0; step < steps; step += 1) {
    const angle = (step / steps) * 2 * Math.PI;
    const pointLatitude = Math.asin(
      Math.sin(latitude) * Math.cos(angularDistance) +
        Math.cos(latitude) * Math.sin(angularDistance) * Math.cos(angle)
    );
    const pointLongitude =
      longitude +
      Math.atan2(
        Math.sin(angle) * Math.sin(angularDistance) * Math.cos(latitude),
        Math.cos(angularDistance) - Math.sin(latitude) * Math.sin(pointLatitude)
      );
    path.push({
      lat: (pointLatitude * 180) / Math.PI,
      lng: (pointLongitude * 180) / Math.PI,
    });
  }
  return path;
};

export const buildMapLink = (latitude: number, longitude: number): string =>
  `https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=16/${latitude}/${longitude}`;

// Zoom level that keeps a circle of the given radius comfortably in view.
export const zoomForRadiusKm = (radiusKm: number): number => {
  const safeRadius = Number.isFinite(radiusKm) && radiusKm > 0 ? radiusKm : 1;
  return Math.min(16, Math.max(8, Math.round(15 - Math.log2(safeRadius / 0.7))));
};
