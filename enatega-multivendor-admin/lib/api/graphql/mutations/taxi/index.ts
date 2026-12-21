import { gql } from '@apollo/client';
import { TAXI_ADMIN_OVERVIEW_FIELDS } from '../../queries/taxi';

// Every taxi admin mutation returns the full overview.
export const SAVE_TAXI_CONFIGURATION = gql`
  ${TAXI_ADMIN_OVERVIEW_FIELDS}
  mutation SaveTaxiConfiguration($input: TaxiConfigurationInput!) {
    saveTaxiConfiguration(input: $input) {
      ...TaxiAdminOverviewFields
    }
  }
`;

export const SAVE_TAXI_BASE_CENTER = gql`
  ${TAXI_ADMIN_OVERVIEW_FIELDS}
  mutation SaveTaxiBaseCenter($latitude: Float, $longitude: Float) {
    saveTaxiBaseCenter(latitude: $latitude, longitude: $longitude) {
      ...TaxiAdminOverviewFields
    }
  }
`;

export const SAVE_TAXI_ROAD_SEGMENT = gql`
  ${TAXI_ADMIN_OVERVIEW_FIELDS}
  mutation SaveTaxiRoadSegment(
    $id: ID, $name: String!, $path: [TaxiMapPointInput!]!,
    $corridor: [TaxiMapPointInput!]!, $forwardPrice: Float,
    $reversePrice: Float, $isActive: Boolean!
  ) {
    saveTaxiRoadSegment(
      id: $id, name: $name, path: $path, corridor: $corridor,
      forwardPrice: $forwardPrice, reversePrice: $reversePrice, isActive: $isActive
    ) { ...TaxiAdminOverviewFields }
  }
`;

export const DELETE_TAXI_ROAD_SEGMENT = gql`
  ${TAXI_ADMIN_OVERVIEW_FIELDS}
  mutation DeleteTaxiRoadSegment($id: ID!) {
    deleteTaxiRoadSegment(id: $id) { ...TaxiAdminOverviewFields }
  }
`;

export const SAVE_TAXI_PLACE = gql`
  ${TAXI_ADMIN_OVERVIEW_FIELDS}
  mutation SaveTaxiPlace(
    $id: ID
    $name: String!
    $latitude: Float!
    $longitude: Float!
    $radiusKm: Float!
    $isActive: Boolean
  ) {
    saveTaxiPlace(
      id: $id
      name: $name
      latitude: $latitude
      longitude: $longitude
      radiusKm: $radiusKm
      isActive: $isActive
    ) {
      ...TaxiAdminOverviewFields
    }
  }
`;

export const DELETE_TAXI_PLACE = gql`
  ${TAXI_ADMIN_OVERVIEW_FIELDS}
  mutation DeleteTaxiPlace($id: ID!) {
    deleteTaxiPlace(id: $id) {
      ...TaxiAdminOverviewFields
    }
  }
`;

export const SAVE_TAXI_FARE = gql`
  ${TAXI_ADMIN_OVERVIEW_FIELDS}
  mutation SaveTaxiFare(
    $originId: ID!
    $destinationId: ID!
    $price: Float!
    $isActive: Boolean
    $bothDirections: Boolean
  ) {
    saveTaxiFare(
      originId: $originId
      destinationId: $destinationId
      price: $price
      isActive: $isActive
      bothDirections: $bothDirections
    ) {
      ...TaxiAdminOverviewFields
    }
  }
`;

export const DELETE_TAXI_FARE = gql`
  ${TAXI_ADMIN_OVERVIEW_FIELDS}
  mutation DeleteTaxiFare($id: ID!) {
    deleteTaxiFare(id: $id) {
      ...TaxiAdminOverviewFields
    }
  }
`;

export const SAVE_TAXI_DRIVER = gql`
  ${TAXI_ADMIN_OVERVIEW_FIELDS}
  mutation SaveTaxiDriver($id: ID, $input: TaxiDriverInput!) {
    saveTaxiDriver(id: $id, input: $input) {
      ...TaxiAdminOverviewFields
    }
  }
`;

export const SAVE_TAXI_VEHICLE_TYPE = gql`
  ${TAXI_ADMIN_OVERVIEW_FIELDS}
  mutation SaveTaxiVehicleType($id: ID, $name: String!, $isActive: Boolean!) {
    saveTaxiVehicleType(id: $id, name: $name, isActive: $isActive) {
      ...TaxiAdminOverviewFields
    }
  }
`;
