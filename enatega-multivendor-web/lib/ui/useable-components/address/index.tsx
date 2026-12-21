/* eslint-disable max-lines */

"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Dialog } from "primereact/dialog";
import { useMutation } from "@apollo/client";
import { AnimatePresence, motion } from "framer-motion";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faArrowCircleLeft,
  faCirclePlus,
  faMapMarker,
  faPlus,
  faSpinner,
} from "@fortawesome/free-solid-svg-icons";
import { AutoComplete, AutoCompleteSelectEvent } from "primereact/autocomplete";
import parse from "autosuggest-highlight/parse";

// SVG
import {
  ApartmentSvg,
  HomeSvg,
  OfficeSvg,
  OtherSvg,
} from "@/lib/utils/assets/svg";

// Components
import CustomButton from "../button";
import CustomLoader from "../custom-progress-indicator";
import CustomDropdownComponent from "../custom-dropdown";

// Context
import { useUserAddress } from "@/lib/context/address/address.context";
import { useLocationContext } from "@/lib/context/Location/Location.context";

// Hook
import useUser from "@/lib/hooks/useUser";
import useLocation from "@/lib/hooks/useLocation";
import useGeocoding from "@/lib/hooks/useGeocoding";
import useToast from "@/lib/hooks/useToast";
import useSetUserCurrentLocation from "@/lib/hooks/useSetUserCurrentLocation";

// Interface
import {
  IDropdownSelectItem,
  IPlaceSelectedOption,
  IUserAddress,
  IUserAddressComponentProps,
} from "@/lib/utils/interfaces";

// API
import {
  CREATE_ADDRESS,
  EDIT_ADDRESS,
  SELECT_ADDRESS,
} from "@/lib/api/graphql";
import { onUseLocalStorage } from "@/lib/utils/methods/local-storage";
import { USER_CURRENT_LOCATION_LS_KEY } from "@/lib/utils/constants";
import AppartmentSvg from "@/lib/utils/assets/svg/apartment";
import { useTranslations } from "next-intl";
import MapLibreLocationPicker from "../maplibre-location-picker";
import {
  getAddressDisplayName,
  isCoordinateAddress,
} from "@/lib/utils/address-display";

const variants = {
  enter: (direction: number) => ({
    x: direction > 0 ? 300 : -300,
    opacity: 0,
  }),
  center: {
    x: 0,
    opacity: 1,
  },
  exit: (direction: number) => ({
    x: direction < 0 ? 300 : -300,
    opacity: 0,
  }),
};

type MapPlace = IPlaceSelectedOption & {
  latitude: number;
  longitude: number;
};

const getMapsApiBaseUrl = () =>
  (
    process.env.NEXT_PUBLIC_MAPS_API_URL ??
    process.env.NEXT_PUBLIC_SERVER_URL ??
    ""
  )
    .replace(/\/graphql\/?$/, "")
    .replace(/\/+$/, "");

export default function UserAddressComponent(
  props: IUserAddressComponentProps
) {
  // Props
  const { visible, onHide, onConfirm, editAddress, confirmYourAddress } = props;

  // States
  const [modifiyingId, setModifyingId] = useState("");
  const [[index, direction], setIndex] = useState<[number, number]>([0, 0]);
  const [selectedCity, setSelectedCity] = useState<IDropdownSelectItem | null>(
    null
  );
  const [newDraggedCenter, setNewDraggedCenter] = useState<{ lat: number; lng: number } | null>(null);
  const lookupVersion = useRef(0);
  const [selectedLocationType, setSelectedLocationType] =
    useState<string>("House");
  const [search, setSearch] = useState<string>("");
  const [inputValue, setInputValue] = useState<string>("");
  const [isDragged, setIsDragged] = useState(false);
  const [options, setOptions] = useState<MapPlace[]>([]);
  const [selectedPlaceObject, setSelectedPlaceObject] =
    useState<MapPlace | null>(null);
  const [searchError, setSearchError] = useState("");
  const [requestingLocation, setRequestingLocation] = useState(false);
  const [resolvedSavedAddresses, setResolvedSavedAddresses] = useState<
    Record<string, string>
  >({});

  // Hook
  const { profile, loadingProfile, fetchProfile } = useUser();
  const { getCurrentLocation } = useLocation();
  const { getAddress } = useGeocoding();
  const { userAddress, setUserAddress } = useUserAddress();
  const { isLocationFetching, onSetUserLocation } = useSetUserCurrentLocation();
  const { showToast } = useToast();

  // Context
  const { cities } = useLocationContext();

  // API
  const [changeUserSelectedAddress, { loading }] = useMutation(SELECT_ADDRESS);
  const [mutate, { loading: modifyingAddressLoading }] = useMutation(
    editAddress?._id ? EDIT_ADDRESS : CREATE_ADDRESS,
    {
      onCompleted,
      onError,
    }
  );

  // Locatl Storage Constaints
  const hasCurrentLocation = !!onUseLocalStorage(
    "get",
    USER_CURRENT_LOCATION_LS_KEY
  );

  // Memo
  const cities_dropdown = useMemo(() => {
    return cities?.map((city) => {
      return {
        _id: city.id,
        label: city.name,
        code: `{"coords":[${city.longitude || 0}, ${city.latitude || 0}]}`,
      };
    });
  }, [cities]);

  // Handlers
  const onHandleEditAddressInit = () => {
    if (!editAddress) return;

    setSelectedLocationType(editAddress?.label || "");
    setInputValue(getAddressDisplayName(editAddress));
    const coordinates = editAddress.location?.coordinates;
    if (coordinates) setNewDraggedCenter({ lat: Number(coordinates[1]), lng: Number(coordinates[0]) });
    if (isCoordinateAddress(editAddress.deliveryAddress) && coordinates) {
      const version = ++lookupVersion.current;
      void getAddress(Number(coordinates[1]), Number(coordinates[0]))
        .then(({ formattedAddress }) => {
          if (version === lookupVersion.current) setInputValue(formattedAddress);
        })
        .catch((error: unknown) => {
          if (version !== lookupVersion.current) return;
          showToast({
            type: "info",
            title: "Address lookup",
            message:
              error instanceof Error
                ? error.message
                : "Unable to resolve this saved location.",
          });
        });
    }
    setSelectedCity(
      cities_dropdown?.find((city) => city.label === editAddress?.details) ||
        null
    );
    paginate(1);
  };

  const onHandleSelectAddress = async (address: IUserAddress) => {
    let resolvedAddress = resolvedSavedAddresses[address._id];
    if (isCoordinateAddress(address.deliveryAddress) && !resolvedAddress) {
      const coordinates = address.location?.coordinates;
      if (coordinates) {
        try {
          const result = await getAddress(
            Number(coordinates[1]),
            Number(coordinates[0]),
          );
          resolvedAddress = result.formattedAddress;
          setResolvedSavedAddresses((current) => ({
            ...current,
            [address._id]: result.formattedAddress,
          }));
        } catch (error) {
          showToast({
            type: "info",
            title: "Address lookup",
            message:
              error instanceof Error
                ? error.message
                : "Unable to resolve this saved location.",
          });
        }
      }
    }

    const deliveryAddress = getAddressDisplayName(address, resolvedAddress);
    setModifyingId(address._id);
    try {
      const result = await changeUserSelectedAddress({ variables: { id: address._id } });
      if (!result.data?.selectAddress) throw new Error("Address selection was not confirmed.");
      setUserAddress({ ...address, deliveryAddress });
      onUseLocalStorage("delete", USER_CURRENT_LOCATION_LS_KEY);
      onConfirm?.();
      setIndex([0, 0]);
      onHide();
      await fetchProfile({ fetchPolicy: "network-only" });
    } catch (error) {
      showToast({
        type: "error",
        title: t("Address"),
        message: error instanceof Error ? error.message : t("Address_updated_failed_message"),
      });
    } finally {
      setModifyingId("");
    }
  };

  const paginate = (newDirection: number) => {
    const total = COMPONENTS_LIST.length;

    // Calculate the new index and wrap around using modulo
    let newIndex = index + newDirection;

    if (newIndex < 0) {
      newIndex = total - 1; // go to last item if negative overflow
    } else if (newIndex >= total) {
      newIndex = 0; // go to first item if positive overflow
    }

    setIndex([newIndex, newDirection]);
  };

  const handleInputChange = (value: string) => {
    lookupVersion.current += 1;
    setInputValue(value);
  };

  const onHandlerAutoCompleteSelectionChange = (
    event: AutoCompleteSelectEvent
  ) => {
    const selectedOption = event?.value as MapPlace;
    if (selectedOption) {
      lookupVersion.current += 1;
      setNewDraggedCenter({ lat: selectedOption.latitude, lng: selectedOption.longitude });
      setIsDragged(true);
      setInputValue(selectedOption.description);
      setSelectedPlaceObject(selectedOption);
    }
  };

  const onMapLocationChange = async (location: { lat: number; lng: number }) => {
    if (location.lat === 0 && location.lng === 0) return;
    setNewDraggedCenter(location);
    setIsDragged(true);
    setInputValue("");
    const version = ++lookupVersion.current;
    try {
      const { formattedAddress } = await getAddress(location.lat, location.lng);
      if (version !== lookupVersion.current) return;
      if (!formattedAddress) throw new Error(t("failed_to_fetch_Address"));
      setInputValue(formattedAddress);
    } catch (error) {
      if (version !== lookupVersion.current) return;
      showToast({
        type: "error",
        title: "Address lookup",
        message:
          error instanceof Error
            ? error.message
            : t("failed_to_fetch_Address"),
      });
    }
  };

  const t = useTranslations();

  const LOCATIONT_TYPE = [
    {
      name: "House",
      translatedName: t("loctype1"),
      icon: (color?: string, darkColor?: string) => (
        <HomeSvg
          darkColor={darkColor || "#ffffff"}
          color={color || "#0F172A"}
        />
      ),
    },
    {
      name: "Office",
      translatedName: t("loctype2"),
      icon: (color?: string, darkColor?: string) => (
        <OfficeSvg
          darkColor={darkColor || "#ffffff"}
          color={color || "#0F172A"}
        />
      ),
    },
    {
      name: "Apartment",
      translatedName: t("loctype3"),
      icon: (color?: string, darkColor?: string) => (
        <ApartmentSvg
          darkColor={darkColor || "#ffffff"}
          color={color || "#0F172A"}
        />
      ),
    },
    {
      name: "Other",
      translatedName: t("loctype4"),
      icon: (color?: string, darkColor?: string) => (
        <OtherSvg
          darkColor={darkColor || "#ffffff"}
          color={color || "#0F172A"}
        />
      ),
    },
  ];

  // Define constants
  const ADDRESS_TYPES = {
    OFFICE: "Office",
    HOUSE: "House",
    APARTMENT: "Apartment",
    OTHER: "Other",
  } as const;

  const onHandleCreateAddress = () => {
    const addressCoordinates = newDraggedCenter
      ? [newDraggedCenter.lng, newDraggedCenter.lat]
      : undefined;
    if (!addressCoordinates || !inputValue.trim()) {
      showToast({
        type: "warn",
        title: t("Address"),
        message: t("Select_your_address_prompt"),
      });
      return;
    }
    const addressInput = {
      ...(editAddress?._id ? { _id: editAddress?._id } : {}),
      longitude: `${addressCoordinates?.[0] ?? ""}`,
      latitude: `${addressCoordinates?.[1] ?? ""}`,
      deliveryAddress: inputValue.trim(),
      details: selectedCity?.label,
      label: selectedLocationType,
    };

    if (editAddress?._id) {
      addressInput["_id"] = editAddress?._id;
    }
    mutate({ variables: { addressInput } });
  };

  // API Handlers
  function onCompleted(result: {
    createAddress?: { savedAddress?: IUserAddress };
    editAddress?: { savedAddress?: IUserAddress };
  }) {
    const saved = (result.createAddress || result.editAddress)?.savedAddress;
    if (!saved?._id) {
      showToast({ type: "error", title: t("Address"), message: t("Address_updated_failed_message") });
      return;
    }
    void onHandleSelectAddress(saved);
  }

  function onError() {
    showToast({
      title: t("Address_updated_success"),
      type: "error",
      message: t("Address_updated_failed_message"),
    });
  }

  /*
  ################
  Templates
  ################
  */
  const CHOOSE_ADDRESS = (
    <div className="w-full space-y-4 flex flex-col items-center">
      {/* Header */}
      <div className="w-full">
        {confirmYourAddress ? (
          <span className="font-inter font-bold text-[25px] tracking-normal">
            {t("confirm") + " " + t("Address")}
          </span>
        ) : (
          <span className="font-inter font-bold text-[25px] tracking-normal">
            {t("where_to_address_label")}
          </span>
        )}
      </div>

      <button
        className="w-[90%] h-fit bg-primary-color mb-2 text-gray-900 py-2 space-x-2 rtl:space-x-reverse  rounded-full text-base lg:text-[14px]"
        onClick={() => {
          setRequestingLocation(true);
          getCurrentLocation(async (error, location) => {
            const selected = await onSetUserLocation(error, location);
            setRequestingLocation(false);
            if (selected) {
              onConfirm?.();
              onHide();
            }
          });
        }}
        disabled={requestingLocation}
      >
        <FontAwesomeIcon
          icon={isLocationFetching || requestingLocation ? faSpinner : faCirclePlus}
          spin={isLocationFetching || requestingLocation}
        />
        <span>{t("LoginForSavedAddresses.currentlocation")}</span>
      </button>

      <div className="w-full flex flex-col items-center">
        {loadingProfile ? (
          <div className="w-full flex items-center justify-center m-4">
            <CustomLoader />
          </div>
        ) : (
          profile?.addresses.map((address, index) => (
            <div
              key={index}
              className="w-full mb-4 flex items-center justify-between"
            >
              <div className="w-full flex items-center gap-x-2">
                <div className="p-2 bg-gray-50 dark:bg-gray-900 rounded-full">
                  {address?.label === ADDRESS_TYPES.OFFICE && (
                    <OfficeSvg
                      height={18}
                      darkColor={
                        address.selected && !hasCurrentLocation
                          ? "#75D04B"
                          : "#ffffff"
                      }
                      color={
                        address.selected && !hasCurrentLocation
                          ? "#75D04B"
                          : undefined
                      }
                    />
                  )}
                  {address?.label === ADDRESS_TYPES.HOUSE && (
                    <HomeSvg
                      height={18}
                      darkColor={
                        address.selected && !hasCurrentLocation
                          ? "#75D04B"
                          : "#ffffff"
                      }
                      color={
                        address.selected && !hasCurrentLocation
                          ? "#75D04B"
                          : undefined
                      }
                    />
                  )}
                  {address?.label === ADDRESS_TYPES.APARTMENT && (
                    <AppartmentSvg
                      height={18}
                      darkColor={
                        address.selected && !hasCurrentLocation
                          ? "#75D04B"
                          : "#ffffff"
                      }
                      color={
                        address.selected && !hasCurrentLocation
                          ? "#75D04B"
                          : undefined
                      }
                    />
                  )}
                  {address?.label === ADDRESS_TYPES.OTHER && (
                    <OtherSvg
                      height={18}
                      darkColor={
                        address.selected && !hasCurrentLocation
                          ? "#75D04B"
                          : "#ffffff"
                      }
                      color={
                        address.selected && !hasCurrentLocation
                          ? "#75D04B"
                          : undefined
                      }
                    />
                  )}
                </div>
                <div className="w-full flex flex-col gap-y-[2px]">
                  <span
                    className={`font-inter font-medium text-sm leading-5 tracking-normal ${address.selected && !hasCurrentLocation ? "text-secondary-color" : "text-gray-500"}`}
                  >
                    {address.label}
                  </span>
                  <span
                    className={`font-inter font-normal text-xs leading-4 tracking-normal ${address.selected && !hasCurrentLocation ? "text-secondary-color" : "text-gray-400"}`}
                  >
                    {getAddressDisplayName(
                      address,
                      resolvedSavedAddresses[address._id],
                    )}
                  </span>
                </div>
              </div>
              {(!address.selected || hasCurrentLocation) && (
                <div>
                  <CustomButton
                    label={t("choose_Address_label")}
                    rounded
                    loading={modifiyingId === address._id && loading}
                    className="border p-2 pl-4 pr-4 border-gray-300 text-secondary-color font-medium"
                    onClick={() => onHandleSelectAddress(address)}
                  />
                </div>
              )}
            </div>
          ))
        )}

        <button
          className="w-[90%] h-fit bg-primary-color text-gray-900 py-2 rounded-full text-base lg:text-[14px]"
          onClick={() => paginate(1)}
        >
          <FontAwesomeIcon icon={faPlus} />{" "}
          <span> {t("add_new_address_button")}</span>
        </button>
        <button
          className={` ${confirmYourAddress ? "block" : "hidden"} w-[90%] h-fit bg-primary-color text-gray-900 py-2 rounded-full text-base lg:text-[14px] mt-4`}
          disabled={requestingLocation || isLocationFetching}
          onClick={() => {
            onConfirm?.();
            onHide();
          }}
        >
          <span> {t("confirm")}</span>
        </button>
      </div>
    </div>
  );

  const ADD_ADDRESS = (
    <div className="w-full space-y-2">
      {/* Header */}
      <div className="w-full">
        <span className="font-inter font-semibold text-[18px] tracking-normal">
          {t("Add_new_address")}
        </span>
      </div>
      <MapLibreLocationPicker
        center={newDraggedCenter ?? { lat: 9.7489, lng: -83.7534 }}
        emitInitialLocation={false}
        onLocationChange={onMapLocationChange}
      />

      <div className="w-full flex flex-col items-center gap-y-2">
        <div className="w-full space-y-2">
          <CustomDropdownComponent
            name="City"
            placeholder={t("select_city_placeholder")}
            selectedItem={selectedCity}
            setSelectedItem={async (key: string, item: IDropdownSelectItem) => {
              setSelectedCity(item);
              try {
                const { coords } = JSON.parse(item.code || "");
                await onMapLocationChange({ lat: coords[1], lng: coords[0] });
              } catch (error) {
                showToast({
                  type: "error",
                  title: "Address lookup",
                  message:
                    error instanceof Error
                      ? error.message
                      : t("failed_to_fetch_Address"),
                });
              }
            }}
            options={cities_dropdown}
          />

          <AutoComplete
            id="map-search"
            className={`mr-4 h-11 w-full border border-gray-300 px-2 text-sm focus:shadow-none focus:outline-none`}
            value={inputValue}
            completeMethod={(event) => {
              setSearch(event.query);
            }}
            onChange={(e) => {
              if (typeof e.value === "string") handleInputChange(e.value);
            }}
            onSelect={onHandlerAutoCompleteSelectionChange}
            suggestions={options}
            forceSelection={false}
            dropdown={false}
            multiple={false}
            loadingIcon={undefined}
            placeholder={t("enter_full_Address_placeholder")}
            style={{ width: "100%" }}
            itemTemplate={(item) => {
              const matches =
                item.structured_formatting?.main_text_matched_substrings;
              let parts: { text: string; highlight: boolean }[] | null = null;
              if (matches) {
                parts = parse(
                  item.structured_formatting.main_text,
                  matches.map((match: { offset: number; length: number }) => [
                    match.offset,
                    match.offset + match.length,
                  ])
                );
              }

              return (
                <div className="flex flex-col">
                  <div className="flex items-center">
                    <FontAwesomeIcon icon={faMapMarker} className="mr-2" />
                    {parts &&
                      parts?.map((part, index) => (
                        <span className="dark:text-white" key={index}>
                          {part.text}
                        </span>
                      ))}
                  </div>
                  <small>{item.structured_formatting?.secondary_text}</small>
                </div>
              );
            }}
          />
          {searchError && (
            <p role="status" className="text-sm text-red-600">
              {searchError}
            </p>
          )}
        </div>

        <div className="w-full">
          <div className="w-full">
            <span className="font-inter font-semibold text-[12px] tracking-normal dark:text-gray-300">
              {t("Location_Type")}
            </span>
          </div>
          <div className="w-full grid grid-cols-2 gap-4">
            {LOCATIONT_TYPE.map((item) => (
              <div
                key={item.name}
                className="p-2 cursor-pointer flex items-center gap-x-2 shadow rounded dark:bg-gray-800"
                onClick={() => setSelectedLocationType(item.name)}
              >
                <div>
                  {item.icon(
                    selectedLocationType === item.name ? "#75D04B" : undefined,
                    selectedLocationType === item.name ? "#75D04B" : undefined
                  )}
                </div>
                <div className="flex flex-col gap-y-[2px]">
                  <span
                    className={`font-inter font-medium text-sm leading-5 tracking-normal ${selectedLocationType === item.name ? "text-secondary-color" : "text-gray-500 dark:text-gray-300"}`}
                  >
                    {item.translatedName}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="w-full flex justify-between gap-x-2">
          <button
            className="w-full h-fit bg-transparent text-gray-900 dark:text-white py-2 border border-black dark:border-gray-600 rounded-full text-base lg:text-[14px]"
            onClick={() => {
              lookupVersion.current += 1;
              setSelectedLocationType("House");
              setIndex([0, 0]);
              setInputValue("");
              setSelectedCity(null);
              setIsDragged(false);
              onHide();
            }}
          >
            <span>{t("cancel_address")}</span>
          </button>
          <button
            disabled={(!isDragged && !selectedCity) || modifyingAddressLoading || loading}
            className={`w-full h-fit  ${!isDragged && !selectedCity ? "bg-primary-light dark:bg-gray-700" : "bg-primary-color"} text-gray-900 py-2 rounded-full text-base lg:text-[14px]`}
            onClick={() => onHandleCreateAddress()}
          >
            {modifyingAddressLoading ? (
              <FontAwesomeIcon
                icon={faSpinner}
                spin={modifyingAddressLoading}
              />
            ) : (
              <span>{t("Save_address")}</span>
            )}
          </button>
        </div>
      </div>
    </div>
  );

  const EDIT_ADDRESS_UI = (
    <div className="w-full space-y-2">
      {/* Header */}
      <div className="w-full">
        <span className="font-inter font-semibold text-[18px] tracking-normal">
          {t("Add_new_address")}
        </span>
      </div>
      <MapLibreLocationPicker
        center={newDraggedCenter ?? { lat: 9.7489, lng: -83.7534 }}
        height="400px"
        emitInitialLocation={false}
        onLocationChange={onMapLocationChange}
      />

      <div className="w-full flex flex-col items-center gap-y-2">
        <div className="w-full space-y-2">
          <CustomDropdownComponent
            name={t("City_label")}
            placeholder={t("select_city_placeholder")}
            selectedItem={selectedCity}
            setSelectedItem={async (key: string, item: IDropdownSelectItem) => {
              setSelectedCity(item);
              try {
                const { coords } = JSON.parse(item.code || "");
                await onMapLocationChange({ lat: coords[1], lng: coords[0] });
              } catch (error) {
                showToast({
                  type: "error",
                  title: "Address lookup",
                  message:
                    error instanceof Error
                      ? error.message
                      : t("failed_to_fetch_Address"),
                });
              }
            }}
            options={cities_dropdown}
          />

          <AutoComplete
            id="map-search"
            disabled={false}
            className={`mr-4 h-11 w-full border border-gray-300 dark:text-white px-2 text-sm focus:shadow-none focus:outline-none`}
            value={inputValue}
            completeMethod={(event) => {
              setSearch(event.query);
            }}
            onChange={(e) => {
              if (typeof e.value === "string") handleInputChange(e.value);
            }}
            onSelect={onHandlerAutoCompleteSelectionChange}
            suggestions={options}
            forceSelection={false}
            dropdown={false}
            multiple={false}
            loadingIcon={undefined}
            placeholder={t("enter_full_Address_placeholder")}
            style={{ width: "100%" }}
            itemTemplate={(item) => {
              const matches =
                item.structured_formatting?.main_text_matched_substrings;
              let parts: { text: string; highlight: boolean }[] | null = null;
              if (matches) {
                parts = parse(
                  item.structured_formatting.main_text,
                  matches.map((match: { offset: number; length: number }) => [
                    match.offset,
                    match.offset + match.length,
                  ])
                );
              }

              return (
                <div className="flex flex-col">
                  <div className="flex items-center dark:text-white">
                    <FontAwesomeIcon icon={faMapMarker} className="mr-2 " />
                    {parts &&
                      parts?.map((part, index) => (
                        <span
                          className="dark:text-white"
                          key={index}
                          style={{
                            fontWeight: part.highlight ? 700 : 400,
                            marginRight: "2px",
                          }}
                        >
                          {part.text}
                        </span>
                      ))}
                  </div>
                  <small className="dark:text-white">
                    {item.structured_formatting?.secondary_text}
                  </small>
                </div>
              );
            }}
          />
        </div>

        <div className="w-full">
          <div className="w-full">
            <span className="font-inter font-semibold text-[12px] tracking-normal">
              {t("Location_Type")}
            </span>
          </div>
          <div className="w-full grid grid-cols-2 gap-4">
            {LOCATIONT_TYPE.map((item) => (
              <div
                key={item.name}
                className="p-2 cursor-pointer flex items-center gap-x-2 shadow rounded dark:bg-gray-800"
                onClick={() => setSelectedLocationType(item.name)}
              >
                <div>
                  {item.icon(
                    selectedLocationType === item.name ? "#75D04B" : undefined,
                    selectedLocationType === item.name ? "#75D04B" : undefined
                  )}
                </div>
                <div className="flex flex-col gap-y-[2px]">
                  <span
                    className={`font-inter font-medium text-sm leading-5 tracking-normal ${selectedLocationType === item.name ? "text-secondary-color" : "text-gray-500 dark:text-gray-300"}`}
                  >
                    {item.translatedName}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="w-full flex justify-between gap-x-2">
          <button
            className="w-full  h-fit bg-transparent text-gray-900 dark:text-white py-2 border border-black dark:border-gray-600 rounded-full text-base lg:text-[14px]"
            onClick={() => {
              lookupVersion.current += 1;
              setSelectedLocationType("House");
              setIndex([0, 0]);
              setInputValue("");
              setSelectedCity(null);
              setIsDragged(false);
              onHide();
            }}
          >
            <span>{t("cancel_address")}</span>
          </button>
          <button
            disabled={modifyingAddressLoading || loading}
            className="w-full h-fit bg-primary-color text-gray-900 py-2 rounded-full text-base lg:text-[14px]"
            onClick={() => onHandleCreateAddress()}
          >
            {modifyingAddressLoading ? (
              <FontAwesomeIcon
                icon={faSpinner}
                spin={modifyingAddressLoading}
              />
            ) : (
              <span>{t("Save_address")}</span>
            )}
          </button>
        </div>
      </div>
    </div>
  );

  const COMPONENTS_LIST = [
    CHOOSE_ADDRESS,
    editAddress ? EDIT_ADDRESS_UI : ADD_ADDRESS,
  ];

  // Effects
  useEffect(() => {
    if (!visible || !profile?.addresses?.length) return;

    let active = true;
    const resolveSavedAddresses = async () => {
      let hasLookupError = false;
      for (const address of profile.addresses) {
        if (!isCoordinateAddress(address.deliveryAddress)) continue;
        const coordinates = address.location?.coordinates;
        if (!coordinates) continue;

        try {
          const result = await getAddress(
            Number(coordinates[1]),
            Number(coordinates[0]),
          );
          if (active && result.formattedAddress) {
            setResolvedSavedAddresses((current) => ({
              ...current,
              [address._id]: result.formattedAddress,
            }));
          }
        } catch {
          hasLookupError = true;
          if (active) {
            setResolvedSavedAddresses((current) => ({
              ...current,
              [address._id]: getAddressDisplayName(address),
            }));
          }
        }
      }

      if (active && hasLookupError) {
        showToast({
          type: "info",
          title: "Address lookup",
          message:
            "Some saved locations could not be resolved; their saved labels are shown instead.",
        });
      }
    };

    void resolveSavedAddresses();
    return () => {
      active = false;
    };
  }, [getAddress, profile?.addresses, showToast, visible]);

  useEffect(() => {
    const query = search.trim();
    if (!visible || query.length < 3) {
      setOptions(selectedPlaceObject ? [selectedPlaceObject] : []);
      setSearchError("");
      return;
    }

    const baseUrl = getMapsApiBaseUrl();
    if (!baseUrl) {
      setOptions([]);
      setSearchError("Map search is not configured for this web app.");
      return;
    }

    const controller = new AbortController();
    const timeoutId = window.setTimeout(async () => {
      try {
        const response = await window.fetch(
          `${baseUrl}/api/maps/search?q=${encodeURIComponent(query)}`,
          { signal: controller.signal }
        );
        const payload = await response.json();
        if (!response.ok || !Array.isArray(payload?.results)) {
          throw new Error(payload?.error || "Place search failed.");
        }

        const results: MapPlace[] = payload.results
          .filter(
            (place: { label?: unknown; latitude?: unknown; longitude?: unknown }) =>
              typeof place.label === "string" &&
              Number.isFinite(place.latitude) &&
              Number.isFinite(place.longitude)
          )
          .map(
            (place: {
              label: string;
              latitude: number;
              longitude: number;
            }) => ({
              place_id: `${place.latitude},${place.longitude}`,
              description: place.label,
              latitude: place.latitude,
              longitude: place.longitude,
              matched_substrings: [],
              structured_formatting: {
                main_text: place.label,
                main_text_matched_substrings: [],
                secondary_text: "",
              },
              terms: [],
              types: [],
              reference: `${place.latitude},${place.longitude}`,
            })
          );
        setOptions(
          selectedPlaceObject
            ? [selectedPlaceObject, ...results]
            : results
        );
        setSearchError("");
      } catch (error) {
        if (controller.signal.aborted) return;
        console.error("Map place search failed:", error);
        setOptions([]);
        setSearchError("Unable to search places. Check the map service.");
      }
    }, 350);

    return () => {
      window.clearTimeout(timeoutId);
      controller.abort();
    };
  }, [search, selectedPlaceObject, visible]);

  useEffect(() => {
    onHandleEditAddressInit();
  }, [editAddress]);

  useEffect(() => {
    if (!visible) {
      lookupVersion.current += 1;
      return;
    }
    if (!editAddress) {
      const coordinates = userAddress?.location?.coordinates;
      const valid = coordinates && Number.isFinite(coordinates[0]) && Number.isFinite(coordinates[1]) &&
        (coordinates[0] !== 0 || coordinates[1] !== 0);
      setNewDraggedCenter(valid ? { lat: coordinates[1], lng: coordinates[0] } : null);
      setInputValue(valid ? userAddress?.deliveryAddress || "" : "");
      setIsDragged(!!valid);
    }
  }, [visible, editAddress]);

  return (
    <Dialog
      visible={visible}
      onHide={() => {
        lookupVersion.current += 1;
        setIndex([0, 0]);
        onHide();
      }}
      className={`w-[90%] lg:w-1/3 bg-white m-4  `}
      headerClassName="dark:bg-gray-900 dark:text-white"
      contentClassName="dark:bg-gray-900 dark:text-white"
      header={
        index !== 0 ? (
          <div
            className="flex items-center gap-2 cursor-pointer"
            onClick={() => paginate(-1)}
          >
            <FontAwesomeIcon
              icon={faArrowCircleLeft}
              className="dark:text-white"
            />
          </div>
        ) : null
      }
      headerStyle={{ paddingTop: "10px", paddingBottom: "0px" }}
    >
      <AnimatePresence initial={false} custom={direction}>
        <motion.div
          key={index}
          custom={direction}
          variants={variants}
          initial="enter"
          animate="center"
          exit="exit"
          transition={{ duration: 0.2 }}
          className="w-full relative flex justify-between px-4 dark:bg-gray-900 dark:text-white" // changed from absolute to relative
        >
          {COMPONENTS_LIST[index]}
        </motion.div>
      </AnimatePresence>
    </Dialog>
  );
}
