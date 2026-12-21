import React, { useContext, useEffect, useMemo, useRef, useState } from 'react'
import { View, StyleSheet, Image, Text } from 'react-native'
import { useTranslation } from 'react-i18next'
import MapView, { Marker, Polyline, PROVIDER_DEFAULT } from 'react-native-maps'
import ThemeContext from '../../../../ui/ThemeContext/ThemeContext'
import { theme } from '../../../../utils/themeColors'
import { scale } from '../../../../utils/scaling'
import { mapStyle } from '../../../../utils/mapStyle'
import darkMapStyle from '../../../../utils/DarkMapStyles'
import { decodePolyline, trimPolylineToRider } from '../../../../utils/polyline'

const MAPS_API_BASE_URL = (
  process.env.EXPO_PUBLIC_MAPS_API_URL ??
  process.env.EXPO_PUBLIC_SERVER_URL ??
  process.env.EXPO_PUBLIC_SINGLE_VENDOR_REST_URL ??
  ''
)
  .replace(/\/graphql\/?$/, '')
  .replace(/\/+$/, '')

const DeliveryMap = ({ riderLocation, customerLocation, restaurantLocation, customerAddress, encodedPolyline, showRoute = true, isPickUpOrder = false }) => {
  const themeContext = useContext(ThemeContext)
  const { t } = useTranslation()
  const currentTheme = theme[themeContext.ThemeValue]
  const isDarkTheme = themeContext.ThemeValue === 'Dark'
  const mapRef = useRef(null)
  const [routeRoadNames, setRouteRoadNames] = useState([])

  const toValidPoint = (point) => {
    const latitude = Number(point?.latitude)
    const longitude = Number(point?.longitude)
    if (
      point?.latitude === null ||
      point?.latitude === undefined ||
      point?.latitude === '' ||
      point?.longitude === null ||
      point?.longitude === undefined ||
      point?.longitude === '' ||
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      Math.abs(latitude) > 90 ||
      Math.abs(longitude) > 180 ||
      (latitude === 0 && longitude === 0)
    ) {
      return null
    }
    return { latitude, longitude }
  }

  const validCustomerLocation = useMemo(
    () => toValidPoint(customerLocation),
    [customerLocation?.latitude, customerLocation?.longitude]
  )
  const validRiderLocation = useMemo(
    () => toValidPoint(riderLocation),
    [riderLocation?.latitude, riderLocation?.longitude]
  )
  const validRestaurantLocation = useMemo(
    () => toValidPoint(restaurantLocation),
    [restaurantLocation?.latitude, restaurantLocation?.longitude]
  )
  const initialPoint = validCustomerLocation || validRiderLocation || validRestaurantLocation
  const initialRegion = initialPoint && {
    latitude: initialPoint.latitude,
    longitude: initialPoint.longitude,
    latitudeDelta: 0.02,
    longitudeDelta: 0.02
  }

  const markerCoordinate = validRiderLocation
  const routeCoordinates = useMemo(() => trimPolylineToRider(decodePolyline(encodedPolyline), markerCoordinate), [encodedPolyline, markerCoordinate?.latitude, markerCoordinate?.longitude])
  const displayedRouteCoordinates = routeCoordinates.length > 1 ? routeCoordinates : [markerCoordinate, validCustomerLocation].filter(Boolean)

  useEffect(() => {
    const routeOrigin = validRiderLocation || validRestaurantLocation
    if (!MAPS_API_BASE_URL || !validCustomerLocation || !routeOrigin || isPickUpOrder) {
      setRouteRoadNames(current => current.length > 0 ? [] : current)
      return undefined
    }

    const controller = new AbortController()
    const query = new URLSearchParams({
      startLat: String(routeOrigin.latitude),
      startLon: String(routeOrigin.longitude),
      endLat: String(validCustomerLocation.latitude),
      endLon: String(validCustomerLocation.longitude),
      vehicleType: 'motorbike'
    })
    fetch(`${MAPS_API_BASE_URL}/api/maps/route?${query}`, { signal: controller.signal })
      .then(async response => {
        const payload = await response.json()
        if (!response.ok) {
          throw new Error(payload?.error || 'Route service request failed.')
        }
        return payload
      })
      .then(payload => {
        setRouteRoadNames(
          Array.isArray(payload?.roadNames)
            ? payload.roadNames.filter(name => typeof name === 'string' && name.trim())
            : []
        )
      })
      .catch(error => {
        if (!controller.signal.aborted) {
          console.error('Could not load route road names:', error)
          setRouteRoadNames([])
        }
      })

    return () => controller.abort()
  }, [isPickUpOrder, validCustomerLocation, validRestaurantLocation, validRiderLocation])

  useEffect(() => {
    if (displayedRouteCoordinates.length > 1) {
      mapRef.current?.fitToCoordinates(displayedRouteCoordinates, {
        edgePadding: { top: 50, right: 50, bottom: 50, left: 50 },
        animated: true
      })
    }
  }, [routeCoordinates, markerCoordinate?.latitude, markerCoordinate?.longitude, validCustomerLocation?.latitude, validCustomerLocation?.longitude])

  if (!initialRegion) {
    return (
      <View style={[styles().container, styles().noLocation]}>
        <Text>{t('Location unavailable')}</Text>
      </View>
    )
  }

  return (
    <View style={styles().container}>
      <MapView ref={mapRef} style={styles().map} provider={PROVIDER_DEFAULT} initialRegion={initialRegion} customMapStyle={isDarkTheme ? darkMapStyle : mapStyle} userInterfaceStyle={isDarkTheme ? 'dark' : 'light'} zoomEnabled={true} scrollEnabled={true} rotateEnabled={false} legalLabelInsets={{ bottom: -100, right: -100 }}>
        {/* Customer Marker */}
        {validCustomerLocation && (
          <Marker coordinate={validCustomerLocation} title={customerAddress || t('Delivery location')} description={customerAddress || undefined}>
            <View style={styles().customerMarker}>
              <Image source={require('../../../../singlevendor/assets/images/location-icon.png')} style={styles().customerIcon} resizeMode='contain' />
              <View style={styles(currentTheme).customerMarkerCircleWrapper}>
                <View style={styles(currentTheme).customerMarkerArea} />
                <View style={styles(currentTheme).customerMarkerCircle} />
              </View>
            </View>
          </Marker>
        )}

        {/* Rider Marker */}
        {markerCoordinate && (
          <Marker coordinate={markerCoordinate}>
            <View style={styles().riderMarker}>
              <Image source={isPickUpOrder ? require('../../../../assets/images/location.png') : require('../../../assets/images/rider-icon.png')} style={styles().riderIcon} resizeMode='contain' />
            </View>
          </Marker>
        )}

        {/* Route */}
        {showRoute && displayedRouteCoordinates.length > 1 && <Polyline coordinates={displayedRouteCoordinates} strokeWidth={4} strokeColor={currentTheme.singleVendorBrandForeground || '#397A20'} />}
      </MapView>
      {routeRoadNames.length > 0 && (
        <View pointerEvents='none' style={styles().roadNames}>
          <Text numberOfLines={2} style={styles().roadNamesText}>
            Vías: {routeRoadNames.slice(0, 4).join(' · ')}
          </Text>
        </View>
      )}
    </View>
  )
}

const styles = (props = null) =>
  StyleSheet.create({
    container: {
      flex: 1,
      borderRadius: scale(12),
      overflow: 'hidden'
    },
    map: {
      flex: 1,
      minHeight: scale(180)
    },
    noLocation: {
      minHeight: scale(180),
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: '#f2f2f2'
    },
    roadNames: {
      position: 'absolute',
      top: scale(8),
      left: scale(8),
      right: scale(8),
      borderRadius: scale(8),
      padding: scale(8),
      backgroundColor: 'rgba(255,255,255,0.94)'
    },
    roadNamesText: {
      color: '#18213d',
      fontSize: scale(12)
    },
    customerMarker: {
      alignItems: 'center',
      justifyContent: 'center'
    },
    customerIcon: {
      width: scale(42),
      height: scale(42),
      zIndex: 2
    },
    customerMarkerCircleWrapper: {
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: scale(-10)
    },
    customerMarkerCircle: {
      width: scale(18),
      height: scale(18),
      borderRadius: 50,
      backgroundColor: props?.singleVendorBrandForeground || '#397A20',
      borderWidth: 2,
      borderColor: '#fff',
      position: 'absolute',
      zIndex: 1,
      bottom: scale(-16)
    },
    customerMarkerArea: {
      width: scale(56),
      height: scale(56),
      borderRadius: scale(28),
      backgroundColor: props?.singleVendorBrandSubtle || '#F3FFEE',
      position: 'absolute',
      top: scale(-20)
    },
    riderMarker: {
      alignItems: 'center',
      justifyContent: 'center'
    },
    riderIcon: {
      width: scale(32),
      height: scale(32)
    }
  })

export default DeliveryMap
