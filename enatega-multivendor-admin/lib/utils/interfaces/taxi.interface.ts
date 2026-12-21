export interface ITaxiConfiguration {
  baseFare: number;
  baseRadiusKm: number;
  baseCenterLatitude?: number | null;
  baseCenterLongitude?: number | null;
  farFare: number;
  maxTripKm: number;
  maxPassengers: number;
  searchRadiusKm: number;
  offerTimeoutSeconds: number;
  locationMaxAgeMinutes: number;
}

export interface ITaxiPlace {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  radiusKm: number;
  isActive: boolean;
}

export interface ITaxiFare {
  id: string;
  originId: string;
  originName: string;
  destinationId: string;
  destinationName: string;
  price: number;
  isActive: boolean;
}

export interface ITaxiMapPoint {
  lat: number;
  lng: number;
}

export interface ITaxiRoadSegment {
  id: string;
  name: string;
  path: ITaxiMapPoint[];
  corridor: ITaxiMapPoint[];
  forwardPrice: number | null;
  reversePrice: number | null;
  isActive: boolean;
}

export interface ITaxiDriver {
  id: string;
  name: string;
  identifier: string;
  phone: string | null;
  isActive: boolean;
  available: boolean;
  vehiclePlate: string | null;
  vehicleDescription: string | null;
  seatsTotal: number;
  seatsFree: number;
  latitude: number | null;
  longitude: number | null;
}

export interface ITaxiAdminOverview {
  configuration: ITaxiConfiguration;
  places: ITaxiPlace[];
  fares: ITaxiFare[];
  roadSegments: ITaxiRoadSegment[];
  drivers: ITaxiDriver[];
  vehicleTypes: { id: string; name: string; isActive: boolean }[];
}

export interface ITaxiAdminOverviewData {
  taxiAdminOverview: ITaxiAdminOverview;
}

// Form values hold `null` while a numeric input is empty.
export type TTaxiConfigurationForm = {
  [K in keyof Omit<ITaxiConfiguration, 'baseCenterLatitude' | 'baseCenterLongitude'>]: number | null;
};

export interface ITaxiPlaceForm {
  id: string | null;
  name: string;
  latitude: number | null;
  longitude: number | null;
  radiusKm: number | null;
  isActive: boolean;
}

export interface ITaxiFareForm {
  originId: string | null;
  destinationId: string | null;
  price: number | null;
  isActive: boolean;
  bothDirections: boolean;
}

export interface ITaxiDriverForm {
  id: string | null;
  name: string;
  identifier: string;
  password: string;
  phone: string;
  vehiclePlate: string;
  vehicleDescription: string;
  seatsTotal: number | null;
  isActive: boolean;
}
