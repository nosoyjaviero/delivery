import { gql } from '@apollo/client';

export const TAXI_ADMIN_OVERVIEW_FIELDS = gql`
  fragment TaxiAdminOverviewFields on TaxiAdminOverviewType {
    configuration {
      baseFare
      baseRadiusKm
      baseCenterLatitude
      baseCenterLongitude
      farFare
      maxTripKm
      maxPassengers
      searchRadiusKm
      offerTimeoutSeconds
      locationMaxAgeMinutes
    }
    places {
      id
      name
      latitude
      longitude
      radiusKm
      isActive
    }
    fares {
      id
      originId
      originName
      destinationId
      destinationName
      price
      isActive
    }
    roadSegments {
      id
      name
      path { lat lng }
      corridor { lat lng }
      forwardPrice
      reversePrice
      isActive
    }
    drivers {
      id
      name
      identifier
      phone
      isActive
      available
      vehiclePlate
      vehicleDescription
      seatsTotal
      seatsFree
      latitude
      longitude
    }
    vehicleTypes { id name isActive }
  }
`;

export const GET_TAXI_ADMIN_OVERVIEW = gql`
  ${TAXI_ADMIN_OVERVIEW_FIELDS}
  query TaxiAdminOverview {
    taxiAdminOverview {
      ...TaxiAdminOverviewFields
    }
  }
`;
