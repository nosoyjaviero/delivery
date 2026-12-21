"use client";

import { useId, useState } from "react";
import { useTranslations } from "next-intl";
import { FiSearch } from "react-icons/fi";
import useTaxiPlaceSearch from "@/lib/hooks/taxi/useTaxiPlaceSearch";
import type { IMapSearchResult } from "@/lib/api/maps";
import { inputClass, mutedTextClass } from "./styles";

interface TaxiPlaceSearchProps {
  onSelect: (result: IMapSearchResult) => void;
}

export default function TaxiPlaceSearch({ onSelect }: TaxiPlaceSearchProps) {
  const t = useTranslations("Taxi");
  const listId = useId();
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(-1);
  const [isOpen, setIsOpen] = useState(false);
  const { results, status, clear } = useTaxiPlaceSearch(query);

  const select = (result: IMapSearchResult) => {
    setQuery(result.label);
    setIsOpen(false);
    setActiveIndex(-1);
    clear();
    onSelect(result);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      setIsOpen(false);
      return;
    }
    if (!results.length) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setIsOpen(true);
      setActiveIndex((index) => (index + 1) % results.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((index) => (index <= 0 ? results.length - 1 : index - 1));
    } else if (event.key === "Enter" && isOpen) {
      event.preventDefault();
      select(results[activeIndex >= 0 ? activeIndex : 0]);
    }
  };

  const showList = isOpen && query.trim().length >= 3 && status !== "idle";

  return (
    <div className="relative">
      <label htmlFor={`${listId}-input`} className="sr-only">
        {t("search_label")}
      </label>
      <FiSearch
        aria-hidden
        className={`pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 ${mutedTextClass}`}
      />
      <input
        id={`${listId}-input`}
        type="search"
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={
          activeIndex >= 0 ? `${listId}-option-${activeIndex}` : undefined
        }
        autoComplete="off"
        value={query}
        placeholder={t("search_placeholder")}
        className={`${inputClass} pl-9`}
        onChange={(event) => {
          setQuery(event.target.value);
          setIsOpen(true);
          setActiveIndex(-1);
        }}
        onFocus={() => setIsOpen(true)}
        onKeyDown={handleKeyDown}
      />
      {showList && (
        <ul
          id={listId}
          role="listbox"
          aria-label={t("search_label")}
          className="absolute z-20 mt-1 max-h-60 w-full overflow-y-auto rounded-xl border border-dispatch-line bg-dispatch-surface py-1 shadow-dispatch-float dark:border-gray-700 dark:bg-gray-900"
        >
          {status === "loading" && (
            <li className={`px-3 py-2 text-sm ${mutedTextClass}`}>
              {t("search_loading")}
            </li>
          )}
          {status === "error" && (
            <li role="alert" className="px-3 py-2 text-sm text-red-600">
              {t("search_error")}
            </li>
          )}
          {status === "done" && results.length === 0 && (
            <li className={`px-3 py-2 text-sm ${mutedTextClass}`}>
              {t("search_empty")}
            </li>
          )}
          {results.map((result, index) => (
            <li
              key={`${result.label}-${result.latitude}-${result.longitude}`}
              id={`${listId}-option-${index}`}
              role="option"
              aria-selected={index === activeIndex}
              className={`cursor-pointer px-3 py-2 text-sm text-dispatch-ink dark:text-white ${index === activeIndex ? "bg-primary-light dark:bg-gray-800" : "hover:bg-dispatch-map dark:hover:bg-gray-800"}`}
              onMouseDown={(event) => {
                event.preventDefault();
                select(result);
              }}
            >
              {result.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
