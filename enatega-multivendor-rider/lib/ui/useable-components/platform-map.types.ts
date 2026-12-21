import type { Animated } from "react-native";

export interface LatLng {
  latitude: number;
  longitude: number;
}

export type MapStyleElement = Record<string, unknown>;

export interface AnimatedLatLng {
  latitude: number | Animated.Value;
  longitude: number | Animated.Value;
}

export interface MapViewRef {
  fitToCoordinates(
    coordinates: LatLng[],
    options?: {
      edgePadding?: {
        top: number;
        right: number;
        bottom: number;
        left: number;
      };
      animated?: boolean;
    },
  ): void;
}

export interface RouteInstruction {
  type: string;
  modifier: string;
  name: string;
  distanceMeters: number;
  durationSeconds: number;
}
