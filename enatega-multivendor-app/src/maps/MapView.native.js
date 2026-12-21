import React, { forwardRef, useImperativeHandle, useRef } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import {
  Camera,
  FillLayer,
  LineLayer,
  MapView as NativeMapLibre,
  PointAnnotation,
  ShapeSource,
  UserLocation
} from '@maplibre/maplibre-react-native'

export const MAP_STYLE_LIGHT = 'https://tiles.openfreemap.org/styles/liberty'
export const MAP_STYLE_DARK = 'https://tiles.openfreemap.org/styles/dark'
export const PROVIDER_DEFAULT = 'maplibre'
export const PROVIDER_GOOGLE = 'maplibre'

let shapeSequence = 0

const getCoordinate = coordinate => {
  if (!coordinate) return null
  const getValue = value =>
    typeof value === 'number' ? value : value?.__getValue?.()
  const latitude = getValue(coordinate.latitude)
  const longitude = getValue(coordinate.longitude)
  return Number.isFinite(latitude) && Number.isFinite(longitude)
    ? [longitude, latitude]
    : null
}

const regionZoom = region => {
  const delta = Math.max(region?.latitudeDelta ?? 0.1, region?.longitudeDelta ?? 0.1)
  return Math.max(2, Math.min(19, Math.log2(360 / delta)))
}

const toGeoJson = (type, coordinates) => ({
  type: 'Feature',
  properties: {},
  geometry: { type, coordinates }
})

const Marker = ({ coordinate, title, description, children, onPress, anchor }) => {
  const id = useRef(`delivery-marker-${++shapeSequence}`).current
  const position = getCoordinate(coordinate)
  if (!position) return null

  return (
    <PointAnnotation
      id={id}
      coordinate={position}
      title={title}
      snippet={description}
      anchor={anchor ?? { x: 0.5, y: 1 }}
      onSelected={onPress}
    >
      {children ?? <View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: '#f97316', borderWidth: 3, borderColor: '#fff' }} />}
    </PointAnnotation>
  )
}

Marker.Animated = Marker

const Polyline = ({ coordinates = [], strokeColor = '#2563eb', strokeWidth = 4 }) => {
  const points = coordinates.map(getCoordinate).filter(Boolean)
  const id = useRef(`delivery-line-${++shapeSequence}`).current
  if (points.length < 2) return null

  return (
    <ShapeSource id={`${id}-source`} shape={toGeoJson('LineString', points)}>
      <LineLayer
        id={`${id}-layer`}
        style={{
          lineColor: strokeColor,
          lineWidth: strokeWidth,
          lineCap: 'round',
          lineJoin: 'round'
        }}
      />
    </ShapeSource>
  )
}

const Polygon = ({ coordinates = [], strokeColor = '#2563eb', fillColor = 'rgba(37,99,235,0.2)', strokeWidth = 2 }) => {
  const ring = coordinates.map(getCoordinate).filter(Boolean)
  const id = useRef(`delivery-polygon-${++shapeSequence}`).current
  if (ring.length < 3) return null
  if (ring[0][0] !== ring[ring.length - 1][0] || ring[0][1] !== ring[ring.length - 1][1]) {
    ring.push(ring[0])
  }

  return (
    <ShapeSource id={`${id}-source`} shape={toGeoJson('Polygon', [ring])}>
      <FillLayer id={`${id}-fill`} style={{ fillColor }} />
      <LineLayer
        id={`${id}-outline`}
        style={{
          lineColor: strokeColor,
          lineWidth: strokeWidth,
          lineCap: 'round',
          lineJoin: 'round'
        }}
      />
    </ShapeSource>
  )
}

const circleCoordinates = (center, radius) => {
  const earthRadius = 6371008.8
  const angularDistance = radius / earthRadius
  const latitude = (center[1] * Math.PI) / 180
  const longitude = (center[0] * Math.PI) / 180
  const points = []

  for (let bearing = 0; bearing <= 360; bearing += 10) {
    const bearingRadians = (bearing * Math.PI) / 180
    const pointLatitude = Math.asin(
      Math.sin(latitude) * Math.cos(angularDistance) +
        Math.cos(latitude) * Math.sin(angularDistance) * Math.cos(bearingRadians)
    )
    const pointLongitude =
      longitude +
      Math.atan2(
        Math.sin(bearingRadians) *
          Math.sin(angularDistance) *
          Math.cos(latitude),
        Math.cos(angularDistance) - Math.sin(latitude) * Math.sin(pointLatitude)
      )
    points.push([
      (pointLongitude * 180) / Math.PI,
      (pointLatitude * 180) / Math.PI
    ])
  }

  return points
}

const Circle = ({ center, radius = 100, fillColor = 'rgba(37,99,235,0.15)', strokeColor = '#2563eb', strokeWidth = 2 }) => {
  const position = getCoordinate(center)
  const id = useRef(`delivery-circle-${++shapeSequence}`).current
  if (!position) return null

  return (
    <ShapeSource
      id={`${id}-source`}
      shape={toGeoJson('Polygon', [circleCoordinates(position, radius)])}
    >
      <FillLayer id={`${id}-fill`} style={{ fillColor }} />
      <LineLayer
        id={`${id}-outline`}
        style={{ lineColor: strokeColor, lineWidth: strokeWidth }}
      />
    </ShapeSource>
  )
}

const MapView = forwardRef((props, ref) => {
  const camera = useRef(null)
  const region = props.region ?? props.initialRegion
  const center = region ? [region.longitude, region.latitude] : [-84.0907, 9.9281]
  const initialZoom = regionZoom(region)
  const padding = props.mapPadding
    ? [props.mapPadding.top, props.mapPadding.right, props.mapPadding.bottom, props.mapPadding.left]
    : 0

  useImperativeHandle(ref, () => ({
    fitToCoordinates: (coordinates, options = {}) => {
      const points = coordinates.map(getCoordinate).filter(Boolean)
      if (points.length < 2) return
      const longitudes = points.map(point => point[0])
      const latitudes = points.map(point => point[1])
      camera.current?.fitBounds(
        [Math.max(...longitudes), Math.max(...latitudes)],
        [Math.min(...longitudes), Math.min(...latitudes)],
        options.edgePadding
          ? [options.edgePadding.top, options.edgePadding.right, options.edgePadding.bottom, options.edgePadding.left]
          : padding,
        options.animated === false ? 0 : 500
      )
    },
    animateToRegion: (nextRegion, duration = 500) => {
      camera.current?.setCamera({
        centerCoordinate: [nextRegion.longitude, nextRegion.latitude],
        zoomLevel: regionZoom(nextRegion),
        animationDuration: duration,
        animationMode: 'easeTo'
      })
    },
    animateCamera: (nextCamera, duration = 500) => {
      const target = nextCamera?.center ?? nextCamera?.centerCoordinate
      const position = getCoordinate(target)
      if (!position) return
      camera.current?.setCamera({
        centerCoordinate: position,
        zoomLevel: nextCamera.zoom ?? nextCamera.zoomLevel,
        animationDuration: duration,
        animationMode: 'easeTo'
      })
    }
  }))

  const handleRegionDidChange = feature => {
    if (!props.onRegionChangeComplete) return
    const [longitude, latitude] = feature.geometry.coordinates
    const bounds = feature.properties.visibleBounds
    const northEast = bounds?.[0]
    const southWest = bounds?.[1]
    props.onRegionChangeComplete({
      latitude,
      longitude,
      latitudeDelta: northEast && southWest ? Math.abs(northEast[1] - southWest[1]) : 0,
      longitudeDelta: northEast && southWest ? Math.abs(northEast[0] - southWest[0]) : 0
    })
  }

  return (
    <View style={props.style}>
      <NativeMapLibre
        style={StyleSheet.absoluteFill}
        mapStyle={props.mapStyleUrl ?? MAP_STYLE_LIGHT}
        compassEnabled={props.showsCompass ?? true}
        zoomEnabled={props.zoomEnabled}
        scrollEnabled={props.scrollEnabled}
        rotateEnabled={props.rotateEnabled}
        pitchEnabled={false}
        attributionEnabled
        logoEnabled={false}
        contentInset={padding}
        onDidFinishLoadingMap={props.onMapReady}
        onRegionDidChange={handleRegionDidChange}
        onPress={feature => {
          const [longitude, latitude] = feature.geometry.coordinates
          props.onPress?.({
            nativeEvent: { coordinate: { latitude, longitude } }
          })
        }}
      >
        <Camera
          ref={camera}
          defaultSettings={{
            centerCoordinate: center,
            zoomLevel: initialZoom,
            padding: {
              paddingTop: props.mapPadding?.top ?? 0,
              paddingRight: props.mapPadding?.right ?? 0,
              paddingBottom: props.mapPadding?.bottom ?? 0,
              paddingLeft: props.mapPadding?.left ?? 0
            }
          }}
        />
        {props.showsUserLocation && <UserLocation visible />}
        {props.children}
      </NativeMapLibre>
      <View pointerEvents="none" style={styles.attribution}>
        <Text style={styles.attributionText}>
          © OpenStreetMap contributors · © OpenMapTiles
        </Text>
      </View>
    </View>
  )
})

MapView.displayName = 'MapView'

export { Marker, Polyline, Polygon, Circle }
export default MapView

MapView.Marker = Marker
MapView.Polyline = Polyline
MapView.Polygon = Polygon
MapView.Circle = Circle

const styles = StyleSheet.create({
  attribution: {
    backgroundColor: 'rgba(255,255,255,0.82)',
    borderRadius: 3,
    bottom: 3,
    paddingHorizontal: 4,
    position: 'absolute',
    right: 3
  },
  attributionText: {
    color: '#222',
    fontSize: 9
  }
})
