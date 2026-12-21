export type TaxiTripStatus =
  | "SEARCHING"
  | "ACCEPTED"
  | "PICKED_UP"
  | "COMPLETED"
  | "CANCELLED"
  | "NO_DRIVERS";

export type TaxiFareSource = "ROUTE" | "BASE" | "FAR";

export interface TaxiLatLng {
  lat: number;
  lng: number;
}

export interface TaxiNearbyDriver {
  id: string;
  latitude: number;
  longitude: number;
  seatsFree: number;
  vehicleDescription: string | null;
  distanceKm: number | null;
}

export interface TaxiQuote {
  farePerPassenger: number;
  totalFare: number;
  passengers: number;
  source: TaxiFareSource;
  isEstimated: boolean;
  originPlace: string | null;
  destinationPlace: string | null;
  distanceKm: number | null;
  currency: string;
  commission: number;
}

export interface TaxiPlace {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  radiusKm: number;
  isActive: boolean;
}

export interface TaxiConfiguration {
  baseFare: number;
  baseRadiusKm: number;
  farFare: number;
  maxTripKm: number;
  maxPassengers: number;
  searchRadiusKm: number;
  offerTimeoutSeconds: number;
  locationMaxAgeMinutes: number;
  currency: string;
}

export interface TaxiTripDriver {
  name: string | null;
  phone: string | null;
  vehiclePlate: string | null;
  vehicleDescription: string | null;
  latitude: number | null;
  longitude: number | null;
  locationUpdatedAt: string | null;
}

export interface TaxiTrip {
  id: string;
  status: TaxiTripStatus;
  passengers: number;
  vehicleTypeId: string | null;
  wheelchairAccessible: boolean;
  rideMode: "SHARED" | "PRIVATE";
  pickupLatitude: number;
  pickupLongitude: number;
  pickupAddress: string | null;
  dropoffLatitude: number;
  dropoffLongitude: number;
  dropoffAddress: string | null;
  originPlace: string | null;
  destinationPlace: string | null;
  distanceKm: number | null;
  farePerPassenger: number;
  totalFare: number;
  fareSource: TaxiFareSource | null;
  isEstimated: boolean;
  paymentMethod: string;
  commission: number;
  currency: string;
  notes: string | null;
  createdAt: string | null;
  acceptedAt: string | null;
  arrivedAt?: string | null;
  cancellationRequestedBy?: "CUSTOMER" | "DRIVER" | null;
  cancellationReason?: string | null;
  pickedUpAt?: string | null;
  finishedAt?: string | null;
  pickupPin?: string | null;
  offerExpiresAt: string | null;
  driver: TaxiTripDriver | null;
}

export interface TaxiPlaceSearchResult {
  label: string;
  latitude: number;
  longitude: number;
}
