export type TaxiTripStatus =
  | "SEARCHING"
  | "ACCEPTED"
  | "PICKED_UP"
  | "COMPLETED"
  | "CANCELLED"
  | "NO_DRIVERS";

export type TaxiPaymentMethod = "CASH" | "ONLINE";

export interface ITaxiOfferTrip {
  id: string;
  passengers: number;
  rideMode: "SHARED" | "PRIVATE";
  wheelchairAccessible: boolean;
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
  isEstimated: boolean;
  paymentMethod: TaxiPaymentMethod | string;
  notes: string | null;
  customerName: string | null;
}

export interface ITaxiOffer {
  tripId: string;
  expiresAt: string;
  secondsLeft: number;
  distanceKm: number | null;
  trip: ITaxiOfferTrip;
}

export interface ITaxiActiveTrip {
  id: string;
  status: TaxiTripStatus;
  passengers: number;
  seatsReserved: number;
  arrivedAt: string | null;
  cancellationRequestedBy: "CUSTOMER" | "DRIVER" | null;
  cancellationReason: string | null;
  pickupLatitude: number;
  pickupLongitude: number;
  pickupAddress: string | null;
  dropoffLatitude: number;
  dropoffLongitude: number;
  dropoffAddress: string | null;
  destinationPlace: string | null;
  totalFare: number;
  isEstimated: boolean;
  paymentMethod: TaxiPaymentMethod | string;
  notes: string | null;
  customerName: string | null;
  customerPhone: string | null;
  pickedUpAt?: string | null;
  finishedAt?: string | null;
}

export interface ITaxiDriverState {
  isTaxiDriver: boolean;
  available: boolean | null;
  seatsTotal: number | null;
  seatsFree: number | null;
  vehiclePlate: string | null;
  vehicleDescription: string | null;
  vehicleTypeId: string | null;
  wheelchairAccessible: boolean;
  offersShared: boolean;
  offersPrivate: boolean;
  latitude: number | null;
  longitude: number | null;
  offer: ITaxiOffer | null;
  activeTrips: ITaxiActiveTrip[] | null;
  completedTrips: ITaxiActiveTrip[] | null;
  taxiEarnings: number | null;
}

export interface ITaxiDriverStateData {
  taxiDriverState: ITaxiDriverState;
}

export type TaxiTripAction =
  | "markPickedUp"
  | "markArrived"
  | "acceptCancellation"
  | "rejectCancellation"
  | "navigatePickup"
  | "release"
  | "navigateDestination"
  | "complete";

export interface ITaxiDriverContextProps {
  isTaxiDriver: boolean;
  state: ITaxiDriverState | null;
  loading: boolean;
  refreshing: boolean;
  busyKey: string | null;
  refresh: () => Promise<void>;
  respondOffer: (tripId: string, accept: boolean) => Promise<boolean>;
  markPickedUp: (tripId: string, pin: string) => Promise<boolean>;
  markArrived: (tripId: string) => Promise<boolean>;
  respondCancellation: (tripId: string, accept: boolean) => Promise<boolean>;
  completeTrip: (tripId: string) => Promise<boolean>;
  releaseTrip: (tripId: string, reason: string) => Promise<boolean>;
  setSeats: (seatsFree: number) => Promise<boolean>;
}
