"use client";

import { useEffect, useState } from "react";
import { searchPlaces, type IMapSearchResult } from "@/lib/api/maps";
import { useDebouncedValue } from "./useTimers";

const MIN_QUERY_LENGTH = 3;

export type TaxiPlaceSearchStatus = "idle" | "loading" | "error" | "done";

export default function useTaxiPlaceSearch(query: string) {
  const debouncedQuery = useDebouncedValue(query.trim(), 350);
  const [results, setResults] = useState<IMapSearchResult[]>([]);
  const [status, setStatus] = useState<TaxiPlaceSearchStatus>("idle");

  useEffect(() => {
    if (debouncedQuery.length < MIN_QUERY_LENGTH) {
      setResults([]);
      setStatus("idle");
      return undefined;
    }

    const controller = new AbortController();
    setStatus("loading");
    searchPlaces(debouncedQuery, controller.signal)
      .then((found) => {
        setResults(found);
        setStatus("done");
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setResults([]);
        setStatus("error");
      });

    return () => controller.abort();
  }, [debouncedQuery]);

  const clear = () => {
    setResults([]);
    setStatus("idle");
  };

  return { results, status, clear };
}
