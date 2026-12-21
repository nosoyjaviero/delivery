import { gql } from "@apollo/client";

export const TAXI_DRIVER_FIELDS = gql`
  fragment TaxiDriverFields on TaxiDriverStateType {
    isTaxiDriver
    available
    seatsTotal
    seatsFree
    vehiclePlate
    vehicleDescription
    vehicleTypeId
    wheelchairAccessible
    offersShared
    offersPrivate
    latitude
    longitude
    taxiEarnings
    offer {
      tripId
      expiresAt
      secondsLeft
      distanceKm
      trip {
        id
        passengers
        rideMode
        wheelchairAccessible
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
        isEstimated
        paymentMethod
        notes
        customerName
      }
    }
    activeTrips {
      id
      status
      passengers
      seatsReserved
      arrivedAt
      cancellationRequestedBy
      cancellationReason
      pickupLatitude
      pickupLongitude
      pickupAddress
      dropoffLatitude
      dropoffLongitude
      dropoffAddress
      destinationPlace
      totalFare
      isEstimated
      paymentMethod
      notes
      customerName
      customerPhone
    }
    completedTrips {
      id status passengers pickupLatitude pickupLongitude pickupAddress
      dropoffLatitude dropoffLongitude dropoffAddress destinationPlace
      totalFare paymentMethod isEstimated notes customerName customerPhone
      seatsReserved pickedUpAt finishedAt
    }
  }
`;

export const TAXI_DRIVER_STATE = gql`
  ${TAXI_DRIVER_FIELDS}
  query TaxiDriverState {
    taxiDriverState {
      ...TaxiDriverFields
    }
  }
`;

export const TAXI_VEHICLE_TYPES = gql`
  query TaxiVehicleTypes { taxiVehicleTypes { id name } }
`;
