'use client';

// Core
import { useCallback } from 'react';
import {
  ApolloError,
  DocumentNode,
  OperationVariables,
  useMutation,
  useQuery,
} from '@apollo/client';

// GraphQL
import { GET_TAXI_ADMIN_OVERVIEW } from '@/lib/api/graphql';

// Interfaces
import {
  ITaxiAdminOverview,
  ITaxiAdminOverviewData,
} from '@/lib/utils/interfaces/taxi.interface';

export type TTaxiMutationResult =
  | { ok: true }
  | { ok: false; message: string };

export const getTaxiErrorMessage = (error: unknown, fallback: string) => {
  if (error instanceof ApolloError) {
    return (
      error.graphQLErrors[0]?.message ?? error.networkError?.message ?? fallback
    );
  }
  return error instanceof Error && error.message ? error.message : fallback;
};

export const useTaxiAdminOverview = () => {
  const { data, loading, error, refetch } = useQuery<ITaxiAdminOverviewData>(
    GET_TAXI_ADMIN_OVERVIEW,
    { fetchPolicy: 'cache-and-network' }
  );

  return {
    overview: data?.taxiAdminOverview ?? null,
    loading,
    error,
    refetch: useCallback(async () => {
      await refetch();
    }, [refetch]),
  };
};

// Each taxi admin mutation answers with the full overview, which replaces the cached query result.
export const useTaxiMutation = <TVariables extends OperationVariables>(
  document: DocumentNode,
  field: string,
  fallbackMessage: string
) => {
  const [mutate, { loading }] = useMutation<
    Record<string, ITaxiAdminOverview>,
    TVariables
  >(document);

  const run = useCallback(
    async (variables: TVariables): Promise<TTaxiMutationResult> => {
      try {
        await mutate({
          variables,
          update: (cache, { data }) => {
            const overview = data?.[field];
            if (overview) {
              cache.writeQuery<ITaxiAdminOverviewData>({
                query: GET_TAXI_ADMIN_OVERVIEW,
                data: { taxiAdminOverview: overview },
              });
            }
          },
        });
        return { ok: true };
      } catch (error) {
        return {
          ok: false,
          message: getTaxiErrorMessage(error, fallbackMessage),
        };
      }
    },
    [mutate, field, fallbackMessage]
  );

  return { run, loading };
};
