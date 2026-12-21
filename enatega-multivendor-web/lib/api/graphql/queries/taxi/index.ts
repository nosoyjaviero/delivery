import { gql } from "@apollo/client";

export const TAXI_TRIP_FIELDS = gql`
  fragment TaxiTripFields on TaxiTripType {
    id
    status
    passengers
    vehicleTypeId
    wheelchairAccessible
    rideMode
    pickupLatitude
    pickupLongitude
    pickupAddress
    dropoffLatitude
    dropoffLongitude
    dropoffAddress
    originPlace
    destinationPlace
    distanceKm
    farePerPassenger
    totalFare
    fareSource
    isEstimated
    paymentMethod
    commission
    currency
    notes
    createdAt
    acceptedAt
    arrivedAt
    cancellationRequestedBy
    cancellationReason
    pickedUpAt
    finishedAt
    pickupPin
    offerExpiresAt
    driver {
      name
      phone
      vehiclePlate
      vehicleDescription
      latitude
      longitude
      locationUpdatedAt
    }
  }
`;

export const TAXI_VEHICLE_TYPES = gql`
  query TaxiVehicleTypes {
    taxiVehicleTypes { id name }
  }
`;

export const TAXI_ALTERNATIVES = gql`
  query TaxiAlternatives($id: ID!) {
    taxiAlternatives(id: $id) { vehicleTypeId vehicleTypeName rideMode }
  }
`;

export const TAXI_NEARBY = gql`
  query TaxiNearby($latitude: Float!, $longitude: Float!, $radiusKm: Float,
    $passengers: Int, $vehicleTypeId: ID, $wheelchairAccessible: Boolean, $rideMode: String) {
    taxiNearby(
      latitude: $latitude
      longitude: $longitude
      radiusKm: $radiusKm
      passengers: $passengers
      vehicleTypeId: $vehicleTypeId
      wheelchairAccessible: $wheelchairAccessible
      rideMode: $rideMode
    ) {
      id
      latitude
      longitude
      seatsFree
      vehicleDescription
      distanceKm
    }
  }
`;

export const TAXI_QUOTE = gql`
  query TaxiQuote(
    $pickupLatitude: Float!
    $pickupLongitude: Float!
    $dropoffLatitude: Float!
    $dropoffLongitude: Float!
    $passengers: Int
  ) {
    taxiQuote(
      pickupLatitude: $pickupLatitude
      pickupLongitude: $pickupLongitude
      dropoffLatitude: $dropoffLatitude
      dropoffLongitude: $dropoffLongitude
      passengers: $passengers
    ) {
      farePerPassenger
      totalFare
      passengers
      source
      isEstimated
      originPlace
      destinationPlace
      distanceKm
      currency
      commission
    }
  }
`;

export const TAXI_PLACES = gql`
  query TaxiPlaces {
    taxiPlaces {
      id
      name
      latitude
      longitude
      radiusKm
      isActive
    }
  }
`;

export const TAXI_CONFIGURATION = gql`
  query TaxiConfiguration {
    taxiConfiguration {
      baseFare
      baseRadiusKm
      farFare
      maxTripKm
      maxPassengers
      searchRadiusKm
      offerTimeoutSeconds
      locationMaxAgeMinutes
      currency
    }
  }
`;

export const TAXI_TRIP = gql`
  ${TAXI_TRIP_FIELDS}
  query TaxiTrip($id: ID!) {
    taxiTrip(id: $id) {
      ...TaxiTripFields
    }
  }
`;

export const MY_TAXI_TRIP = gql`
  ${TAXI_TRIP_FIELDS}
  query MyTaxiTrip {
    myTaxiTrip {
      ...TaxiTripFields
    }
  }
`;

export const MY_TAXI_HISTORY = gql`
  ${TAXI_TRIP_FIELDS}
  query MyTaxiHistory {
    myTaxiHistory { ...TaxiTripFields }
  }
`;
