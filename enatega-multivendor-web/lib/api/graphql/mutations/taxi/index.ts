import { gql } from "@apollo/client";
import { TAXI_TRIP_FIELDS } from "../../queries/taxi";

export const REQUEST_TAXI = gql`
  ${TAXI_TRIP_FIELDS}
  mutation RequestTaxi(
    $pickupLatitude: Float!
    $pickupLongitude: Float!
    $pickupAddress: String
    $dropoffLatitude: Float!
    $dropoffLongitude: Float!
    $dropoffAddress: String
    $passengers: Int
    $paymentMethod: String
    $notes: String
    $vehicleTypeId: ID
    $wheelchairAccessible: Boolean
    $rideMode: String
  ) {
    requestTaxi(
      pickupLatitude: $pickupLatitude
      pickupLongitude: $pickupLongitude
      pickupAddress: $pickupAddress
      dropoffLatitude: $dropoffLatitude
      dropoffLongitude: $dropoffLongitude
      dropoffAddress: $dropoffAddress
      passengers: $passengers
      paymentMethod: $paymentMethod
      notes: $notes
      vehicleTypeId: $vehicleTypeId
      wheelchairAccessible: $wheelchairAccessible
      rideMode: $rideMode
    ) {
      ...TaxiTripFields
    }
  }
`;

export const CANCEL_TAXI_TRIP = gql`
  ${TAXI_TRIP_FIELDS}
  mutation CancelTaxiTrip($id: ID!) {
    cancelTaxiTrip(id: $id) {
      ...TaxiTripFields
    }
  }
`;

export const RESPOND_TAXI_CANCELLATION = gql`
  ${TAXI_TRIP_FIELDS}
  mutation CustomerRespondTaxiCancellation($id: ID!, $accept: Boolean!) {
    customerRespondTaxiCancellation(id: $id, accept: $accept) { ...TaxiTripFields }
  }
`;
