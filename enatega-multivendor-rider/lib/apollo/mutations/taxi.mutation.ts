import { gql } from "@apollo/client";
import { TAXI_DRIVER_FIELDS } from "@/lib/apollo/queries/taxi.query";

export const TAXI_RESPOND_OFFER = gql`
  ${TAXI_DRIVER_FIELDS}
  mutation TaxiRespondOffer($tripId: ID!, $accept: Boolean!) {
    taxiRespondOffer(tripId: $tripId, accept: $accept) {
      ...TaxiDriverFields
    }
  }
`;

export const TAXI_MARK_PICKED_UP = gql`
  ${TAXI_DRIVER_FIELDS}
  mutation TaxiMarkPickedUp($tripId: ID!, $pin: String!) {
    taxiMarkPickedUp(tripId: $tripId, pin: $pin) {
      ...TaxiDriverFields
    }
  }
`;

export const TAXI_MARK_ARRIVED = gql`
  ${TAXI_DRIVER_FIELDS}
  mutation TaxiMarkArrived($tripId: ID!) {
    taxiMarkArrived(tripId: $tripId) { ...TaxiDriverFields }
  }
`;

export const TAXI_RESPOND_CANCELLATION = gql`
  ${TAXI_DRIVER_FIELDS}
  mutation DriverRespondTaxiCancellation($tripId: ID!, $accept: Boolean!) {
    driverRespondTaxiCancellation(tripId: $tripId, accept: $accept) { ...TaxiDriverFields }
  }
`;

export const TAXI_COMPLETE_TRIP = gql`
  ${TAXI_DRIVER_FIELDS}
  mutation TaxiCompleteTrip($tripId: ID!) {
    taxiCompleteTrip(tripId: $tripId) {
      ...TaxiDriverFields
    }
  }
`;

export const TAXI_RELEASE_TRIP = gql`
  ${TAXI_DRIVER_FIELDS}
  mutation TaxiReleaseTrip($tripId: ID!, $reason: String!) {
    taxiReleaseTrip(tripId: $tripId, reason: $reason) {
      ...TaxiDriverFields
    }
  }
`;

export const TAXI_SET_SEATS = gql`
  ${TAXI_DRIVER_FIELDS}
  mutation TaxiSetSeats($seatsFree: Int!) {
    taxiSetSeats(seatsFree: $seatsFree) {
      ...TaxiDriverFields
    }
  }
`;
