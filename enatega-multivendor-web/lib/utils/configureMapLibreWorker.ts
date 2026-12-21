import { setWorkerUrl } from "maplibre-gl";

export function configureMapLibreWorker() {
  if (typeof window !== "undefined") {
    setWorkerUrl(new URL("/api/maplibre-worker", window.location.origin).href);
  }
}
