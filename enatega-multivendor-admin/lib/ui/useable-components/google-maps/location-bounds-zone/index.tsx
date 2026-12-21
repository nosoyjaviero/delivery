'use client';

// Core imports
import React, { useEffect, useState } from 'react';
import parse from 'autosuggest-highlight/parse';

// Interfaces
import {
  ILocationPoint,
  IZoneCustomGoogleMapsBoundComponentProps,
} from '@/lib/utils/interfaces';

// Utilities
import {
  calculatePolygonCentroid,
  transformPath,
  transformPolygon,
} from '@/lib/utils/methods';

// Third-party libraries
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faChevronDown,
  faMapMarker,
  faTimes,
} from '@fortawesome/free-solid-svg-icons';

// Prime React
import { AutoComplete, AutoCompleteSelectEvent } from 'primereact/autocomplete';
import CustomShape from '../shapes';
import { DEFAULT_CENTER, DEFAULT_POLYGON } from '@/lib/utils/constants';
import { useTranslations } from 'next-intl';
import MapLibreZoneMap from '../../maplibre-zone-map';
import useMapPlaceSearch, {
  MapSearchPlace,
} from '@/lib/hooks/useMapPlaceSearch';

const CustomGoogleMapsLocationZoneBounds: React.FC<
  IZoneCustomGoogleMapsBoundComponentProps
> = ({ _path, onSetZoneCoordinates }) => {
  // Hooks
  const t = useTranslations();

  // States
  const [isMounted, setIsMounted] = useState(false);
  const [deliveryZoneType, setDeliveryZoneType] = useState('polygon');
  const [center, setCenter] = useState(DEFAULT_CENTER);
  const [zoom, setZoom] = useState(14);
  const [path, setPath] = useState<ILocationPoint[]>(DEFAULT_POLYGON);

  // Auto complete
  const [inputValue, setInputValue] = useState<string>('');
  const [selectedPlaceObject, setSelectedPlaceObject] =
    useState<MapSearchPlace | null>(null);
  const [search, setSearch] = useState<string>('');
  const { options, error: searchError } = useMapPlaceSearch(
    search,
    selectedPlaceObject,
  );
  const [lastSelectedLocation, setLastSelectedLocation] = useState<{
    lat: number;
    lng: number;
  } | null>(null);

  // Helper to create a polygon around a point
  const createPolygonAroundPoint = (
    center: { lat: number; lng: number },
    sizeMeters = 100
  ): ILocationPoint[] => {
    const latOffset = sizeMeters * 0.0000089;
    const lngOffset =
      (sizeMeters * 0.0000089) / Math.cos((center.lat * Math.PI) / 180);
    return [
      { lat: center.lat + latOffset, lng: center.lng - lngOffset },
      { lat: center.lat + latOffset, lng: center.lng + lngOffset },
      { lat: center.lat - latOffset, lng: center.lng + lngOffset },
      { lat: center.lat - latOffset, lng: center.lng - lngOffset },
    ];
  };

  // Handlers
  const handleInputChange = (value: string) => {
    setInputValue(value);
  };

  const focusZone = (zonePath: ILocationPoint[]) => {
    if (!zonePath.length) return;
    const newCenter = zonePath.reduce(
      (sum, point) => ({
        lat: sum.lat + point.lat / zonePath.length,
        lng: sum.lng + point.lng / zonePath.length,
      }),
      { lat: 0, lng: 0 },
    );
    setCenter(newCenter);
    setZoom(zonePath.length === 1 ? 17 : 14);
  };

  const onHandlerAutoCompleteSelectionChange = (
    event: AutoCompleteSelectEvent
  ) => {
    const selectedOption = event?.value as MapSearchPlace;
    if (selectedOption) {
      const centerPoint = {
        lat: selectedOption.latitude,
        lng: selectedOption.longitude,
      };
      setCenter(centerPoint);
      setLastSelectedLocation(centerPoint);

      let newPath: ILocationPoint[];
      if (deliveryZoneType === 'polygon') {
        newPath = createPolygonAroundPoint(centerPoint);
        setPath(newPath);
      } else if (deliveryZoneType === 'point') {
        newPath = [centerPoint];
        setPath(newPath);
      } else {
        newPath = [];
      }

      setInputValue(selectedOption.description);
      setTimeout(() => focusZone(newPath), 200);
      setSelectedPlaceObject(selectedOption);
    }
  };

  const onClickMap = (point: ILocationPoint) => {
    setPath(deliveryZoneType === 'point' ? [point] : [...path, point]);
  };

  const onSetCenterAndPolygon = () => {
    if (
      Array.isArray(_path) &&
      _path.length > 0 &&
      Array.isArray(_path[0]) &&
      _path[0].length > 0 &&
      _path[0][0].length > 0
    ) {
      const points = transformPolygon(_path[0]);
      setPath(points);
      if (points.length === 1) {
        setDeliveryZoneType('point');
        setCenter(points[0]);
      } else {
        setCenter(calculatePolygonCentroid(_path[0]));
      }
    }
  };

  // Use Effects
  useEffect(() => {
    if (!isMounted) return;
    onSetZoneCoordinates(transformPath(path ?? []));
  }, [path, isMounted]);

  useEffect(() => {
    onSetCenterAndPolygon();
    setIsMounted(true);
  }, []);

  return (
    <div>
      <div className="relative overflow-hidden">
        <div className="h-[600px] w-full object-cover">
          <div className="absolute left-0 right-0 top-0 z-10">
            <div className={`flex w-full flex-col justify-center gap-y-1 p-2`}>
              <div className="relative">
                <AutoComplete
                  id="google-map"
                  disabled={false}
                  className={`p h-11 w-full border border-gray-300 px-2 text-sm focus:shadow-none focus:outline-none`}
                  value={inputValue}
                  dropdownIcon={
                    <FontAwesomeIcon
                      icon={faChevronDown}
                      style={{ fontSize: '1rem', color: 'gray' }}
                    />
                  }
                  completeMethod={(event) => {
                    setSearch(event.query);
                  }}
                  onChange={(e) => {
                    if (typeof e.value === 'string') handleInputChange(e.value);
                  }}
                  onSelect={onHandlerAutoCompleteSelectionChange}
                  suggestions={options}
                  forceSelection={false}
                  dropdown={true}
                  multiple={false}
                  loadingIcon={null}
                  placeholder={t('Enter your full address')}
                  style={{ width: '100%' }}
                  itemTemplate={(item) => {
                    const matches =
                      item.structured_formatting?.main_text_matched_substrings;
                    let parts = null;
                    if (matches) {
                      parts = parse(
                        item.structured_formatting.main_text,
                        matches.map(
                          (match: { offset: number; length: number }) => [
                            match.offset,
                            match.offset + match.length,
                          ]
                        )
                      );
                    }

                    return (
                      <div className="flex flex-col">
                        <div className="flex items-center">
                          <FontAwesomeIcon
                            icon={faMapMarker}
                            className="mr-2"
                          />
                          {parts &&
                            parts.map((part, index) => (
                              <span
                                key={index}
                                style={{
                                  fontWeight: part.highlight ? 700 : 400,
                                  marginRight: '2px',
                                }}
                              >
                                {part.text}
                              </span>
                            ))}
                        </div>
                        <small>
                          {item.structured_formatting?.secondary_text}
                        </small>
                      </div>
                    );
                  }}
                />
                {searchError && (
                  <p role="status" className="text-sm text-red-600">
                    {searchError}
                  </p>
                )}
                <div className="absolute right-8 top-0 flex h-full items-center pr-2">
                  {inputValue && (
                    <FontAwesomeIcon
                      icon={faTimes}
                      className="mr-2 cursor-pointer text-gray-400"
                      onClick={() => {
                        setInputValue('');
                        setSearch('');
                      }}
                    />
                  )}
                </div>
              </div>
            </div>
          </div>

          <MapLibreZoneMap
            center={center}
            zoom={zoom}
            height="100%"
            path={path}
            zoneType={deliveryZoneType}
            onMapClick={onClickMap}
            onPathChange={setPath}
          />
        </div>
      </div>

      <CustomShape
        selected={deliveryZoneType}
        hidenNames={['radius']}
        onClick={(val: string) => {
          setDeliveryZoneType(val);
          if (lastSelectedLocation) {
            let newPath: ILocationPoint[];
            if (val === 'polygon') {
              newPath = createPolygonAroundPoint(lastSelectedLocation);
              setPath(newPath);
            } else if (val === 'point') {
              newPath = [lastSelectedLocation];
              setPath(newPath);
            }
            setTimeout(
              () =>
                focusZone(
                  val === 'polygon'
                    ? createPolygonAroundPoint(lastSelectedLocation)
                    : [lastSelectedLocation]
                ),
              200
            );
          } else {
            switch (val) {
              case 'polygon':
                setPath(DEFAULT_POLYGON);
                break;
              case 'point':
                setPath([]);
                break;
              default:
                break;
            }
          }
        }}
      />
    </div>
  );
};

export default CustomGoogleMapsLocationZoneBounds;
