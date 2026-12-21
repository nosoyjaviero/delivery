'use client';

import { gql, useMutation, useQuery } from '@apollo/client';
import { Form, Formik } from 'formik';
import { useLocale } from 'next-intl';
import ConfigCard from '../../view/card';
import useToast from '@/lib/hooks/useToast';

const RIDER_RATES = gql`
  query RiderRates {
    riderRates { bicycle motorbike car }
  }
`;

const SAVE_RIDER_RATES = gql`
  mutation SaveRiderRates($bicycle: Decimal!, $motorbike: Decimal!, $car: Decimal!) {
    saveRiderRates(bicycle: $bicycle, motorbike: $motorbike, car: $car) {
      bicycle motorbike car
    }
  }
`;

type Rates = { bicycle: string; motorbike: string; car: string };

export default function RiderRatesForm() {
  const es = useLocale().startsWith('es');
  const { showToast } = useToast();
  const { data, loading, error, refetch } = useQuery<{ riderRates: Rates }>(
    RIDER_RATES,
    { fetchPolicy: 'network-only' }
  );
  const [save, { loading: saving }] = useMutation<{ saveRiderRates: Rates }>(
    SAVE_RIDER_RATES,
    {
      update(cache, { data: result }) {
        if (result?.saveRiderRates) {
          cache.writeQuery({
            query: RIDER_RATES,
            data: { riderRates: result.saveRiderRates },
          });
        }
      },
    }
  );

  if (loading) {
    return <p className="text-center">{es ? 'Cargando tarifas de repartidores…' : 'Loading rider rates…'}</p>;
  }
  if (error || !data?.riderRates) {
    return (
      <div role="alert" className="text-center text-red-600">
        <p>{es ? 'No se pudieron cargar las tarifas de repartidores.' : 'Could not load rider rates.'}</p>
        <button type="button" className="underline" onClick={() => void refetch()}>
          {es ? 'Reintentar' : 'Retry'}
        </button>
      </div>
    );
  }

  return (
    <Formik<Rates>
      initialValues={data.riderRates}
      enableReinitialize
      onSubmit={async (values) => {
        try {
          await save({
            variables: {
              bicycle: values.bicycle,
              motorbike: values.motorbike,
              car: values.car,
            },
          });
          showToast({
            type: 'success',
            title: es ? 'Tarifas guardadas' : 'Rates saved',
            message: es ? 'Las tarifas quedaron registradas.' : 'The rates were saved.',
            duration: 3000,
          });
        } catch (saveError) {
          showToast({
            type: 'error',
            title: es ? 'No se pudieron guardar' : 'Could not save rates',
            message: saveError instanceof Error ? saveError.message : (es ? 'Inténtalo de nuevo.' : 'Please try again.'),
            duration: 3000,
          });
        }
      }}
    >
      {({ values, handleChange }) => (
        <Form>
          <ConfigCard cardTitle={es ? 'Tarifas de repartidores (CRC)' : 'Rider rates (CRC)'} buttonLoading={saving}>
            <p className="mb-4 text-sm">
              {es
                ? 'Estas tarifas se aplican a pedidos nuevos con vehículo seleccionado. La búsqueda automática y los pagos a repartidores aún no están disponibles.'
                : 'These rates apply to new orders with a selected vehicle. Automatic dispatch and rider payments are not yet available.'}
            </p>
            <div className="grid gap-3">
              {([
                ['bicycle', es ? 'Bicicleta' : 'Bicycle'],
                ['motorbike', es ? 'Motocicleta' : 'Motorbike'],
                ['car', es ? 'Carro' : 'Car'],
              ] as const).map(([name, label]) => (
                <label key={name} className="flex flex-col gap-1">
                  {label}
                  <input
                    className="rounded border p-2 text-black"
                    name={name}
                    type="text"
                    inputMode="decimal"
                    pattern="[0-9]{1,8}([.][0-9]{1,2})?"
                    title={es ? 'Usa hasta 8 dígitos y 2 decimales, separados por punto.' : 'Use up to 8 digits and 2 decimal places, separated by a period.'}
                    value={values[name]}
                    onChange={handleChange}
                    required
                    disabled={saving}
                  />
                </label>
              ))}
            </div>
          </ConfigCard>
        </Form>
      )}
    </Formik>
  );
}
