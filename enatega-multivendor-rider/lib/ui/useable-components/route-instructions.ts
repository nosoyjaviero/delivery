import type { RouteInstruction } from "./platform-map.types";

export function parseRouteInstructions(value: unknown): RouteInstruction[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (item): item is RouteInstruction =>
      item !== null &&
      typeof item === "object" &&
      typeof item.type === "string" &&
      typeof item.modifier === "string" &&
      typeof item.name === "string" &&
      Number.isFinite(item.distanceMeters) &&
      item.distanceMeters >= 0 &&
      Number.isFinite(item.durationSeconds) &&
      item.durationSeconds >= 0,
  );
}
