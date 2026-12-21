import type { LatLng } from "@/lib/ui/useable-components/rider-map";

export interface PlannedRouteStop {
  id: string;
  latitude: number;
  longitude: number;
  label: string;
}

const distanceKm = (from: LatLng, to: PlannedRouteStop) => {
  const radians = (value: number) => (value * Math.PI) / 180;
  const latitudeDelta = radians(to.latitude - from.latitude);
  const longitudeDelta = radians(to.longitude - from.longitude);
  const a =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(radians(from.latitude)) *
      Math.cos(radians(to.latitude)) *
      Math.sin(longitudeDelta / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

export function orderStopsByProximity(
  origin: LatLng | null,
  stops: PlannedRouteStop[],
): PlannedRouteStop[] {
  if (!origin) return [...stops];
  const remaining = [...stops];
  const ordered: PlannedRouteStop[] = [];
  let current = origin;

  while (remaining.length > 0) {
    let nearestIndex = 0;
    let nearestDistance = Number.POSITIVE_INFINITY;
    remaining.forEach((stop, index) => {
      const distance = distanceKm(current, stop);
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearestIndex = index;
      }
    });
    const [nearest] = remaining.splice(nearestIndex, 1);
    ordered.push(nearest);
    current = { latitude: nearest.latitude, longitude: nearest.longitude };
  }

  return ordered;
}
