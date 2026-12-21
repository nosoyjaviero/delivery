import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildCirclePath,
  findOverwrittenFares,
  formatCrc,
  sortTaxiFares,
  validateTaxiConfiguration,
  validateTaxiDriver,
  validateTaxiFare,
  validateTaxiPlace,
} from './taxi';
import {
  ITaxiDriverForm,
  ITaxiFare,
  TTaxiConfigurationForm,
} from '../interfaces/taxi.interface';

const configuration: TTaxiConfigurationForm = {
  baseFare: 1000,
  baseRadiusKm: 5,
  farFare: 1500,
  maxTripKm: 40,
  maxPassengers: 4,
  searchRadiusKm: 8,
  offerTimeoutSeconds: 30,
  locationMaxAgeMinutes: 10,
};

const driver: ITaxiDriverForm = {
  id: null,
  name: 'Carlos',
  identifier: 'carlos@example.com',
  password: 'secreto123',
  phone: '',
  vehiclePlate: '',
  vehicleDescription: '',
  seatsTotal: 4,
  isActive: true,
};

const fare = (
  id: string,
  originId: string,
  originName: string,
  destinationId: string,
  destinationName: string
): ITaxiFare => ({
  id,
  originId,
  originName,
  destinationId,
  destinationName,
  price: 1500,
  isActive: true,
});

test('formats colones with thousands separators and optional decimals', () => {
  assert.equal(formatCrc(1000), '₡1.000');
  assert.equal(formatCrc(1234567.5), '₡1.234.567,50');
  assert.equal(formatCrc(0), '₡0');
});

test('configuration validation reports out-of-range and empty values', () => {
  assert.deepEqual(validateTaxiConfiguration(configuration), {});
  const errors = validateTaxiConfiguration({
    ...configuration,
    offerTimeoutSeconds: 5,
    baseFare: null,
    maxPassengers: 2.5,
  });
  assert.equal(errors.offerTimeoutSeconds?.key, 'range');
  assert.equal(errors.baseFare?.key, 'required');
  assert.equal(errors.maxPassengers?.key, 'integer');
  const distanceErrors = validateTaxiConfiguration({
    ...configuration,
    baseRadiusKm: 1000,
    maxTripKm: 1000,
    searchRadiusKm: 1000,
  });
  assert.equal(distanceErrors.baseRadiusKm?.key, 'range');
  assert.equal(distanceErrors.maxTripKm?.key, 'range');
  assert.equal(distanceErrors.searchRadiusKm?.key, 'range');
});

test('place validation requires a name and a valid map point', () => {
  const errors = validateTaxiPlace({
    id: null,
    name: '  ',
    latitude: 91,
    longitude: -83.1,
    radiusKm: 0,
    isActive: true,
  });
  assert.equal(errors.name?.key, 'required');
  assert.equal(errors.latitude?.key, 'range');
  assert.equal(errors.longitude, undefined);
  assert.equal(errors.radiusKm?.key, 'range');
});

test('fare validation rejects identical origin and destination', () => {
  const errors = validateTaxiFare({
    originId: '1',
    destinationId: '1',
    price: 1500,
    isActive: true,
    bothDirections: false,
  });
  assert.equal(errors.destinationId?.key, 'sameRoute');
});

test('driver password is required on create but optional on edit', () => {
  assert.equal(
    validateTaxiDriver({ ...driver, password: '' }).password?.key,
    'required'
  );
  assert.equal(
    validateTaxiDriver({ ...driver, password: '1234567' }).password?.key,
    'passwordMin'
  );
  assert.deepEqual(validateTaxiDriver({ ...driver, id: '7', password: '' }), {});
  assert.equal(
    validateTaxiDriver({ ...driver, id: '7', password: 'corta' }).password?.key,
    'passwordMin'
  );
  assert.equal(
    validateTaxiDriver({ ...driver, identifier: 'no-es-correo', seatsTotal: 13 })
      .identifier?.key,
    'email'
  );
});

test('finds the fares a save would overwrite, including the return route', () => {
  const fares = [
    fare('1', 'a', 'Centro', 'b', 'Urena'),
    fare('2', 'b', 'Urena', 'a', 'Centro'),
    fare('3', 'a', 'Centro', 'c', 'La Mona'),
  ];
  assert.deepEqual(
    findOverwrittenFares(fares, 'a', 'b', false).map((item) => item.id),
    ['1']
  );
  assert.deepEqual(
    findOverwrittenFares(fares, 'a', 'b', true).map((item) => item.id),
    ['1', '2']
  );
  assert.deepEqual(findOverwrittenFares(fares, 'c', 'a', false), []);
});

test('sorts fares by origin then destination without mutating the input', () => {
  const fares = [
    fare('1', 'b', 'Río Claro', 'a', 'Centro'),
    fare('2', 'a', 'Centro', 'c', 'La Mona'),
    fare('3', 'a', 'Centro', 'b', 'Río Claro'),
  ];
  assert.deepEqual(
    sortTaxiFares(fares).map((item) => item.id),
    ['2', '3', '1']
  );
  assert.equal(fares[0].id, '1');
});

test('circle path stays at the requested distance from the center', () => {
  const center = { lat: 8.64, lng: -83.16 };
  const path = buildCirclePath(center, 5);
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
  path.forEach((point) => {
    const dLat = toRadians(point.lat - center.lat);
    const dLng = toRadians(point.lng - center.lng);
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRadians(center.lat)) *
        Math.cos(toRadians(point.lat)) *
        Math.sin(dLng / 2) ** 2;
    const km = 2 * 6371.0088 * Math.asin(Math.sqrt(a));
    assert.ok(Math.abs(km - 5) < 0.01);
  });
});
