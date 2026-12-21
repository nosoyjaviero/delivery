import React, { useEffect, useRef, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'

const LIGHT_STYLE = 'https://tiles.openfreemap.org/styles/liberty'

const getCoordinate = (value) => {
  const latitude = Number(value?.latitude ?? value?.lat)
  const longitude = Number(value?.longitude ?? value?.lng)
  return Number.isFinite(latitude) && Number.isFinite(longitude)
    ? [longitude, latitude]
    : null
}

const circleCoordinates = (center, radius) => {
  const points = []
  const earthRadius = 6371008.8
  const angularDistance = radius / earthRadius
  const latitude = (center[1] * Math.PI) / 180
  const longitude = (center[0] * Math.PI) / 180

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

const clearOverlays = (map) => {
  map.__enategaMarkers?.forEach((marker) => marker.remove())
  map.__enategaLayers?.forEach((id) => {
    if (map.getLayer(id)) map.removeLayer(id)
  })
  map.__enategaSources?.forEach((id) => {
    if (map.getSource(id)) map.removeSource(id)
  })
  map.__enategaMarkers = []
  map.__enategaLayers = []
  map.__enategaSources = []
}

const addOverlays = (map, children) => {
  clearOverlays(map)
  let markerIndex = 0
  let shapeIndex = 0

  React.Children.forEach(children, (child) => {
    if (!React.isValidElement(child)) return

    const { type, props } = child
    const coordinate = getCoordinate(props.coordinate)

    if (type === Marker && coordinate) {
      const element = document.createElement('div')
      element.className = 'enatega-map-marker'
      element.textContent = props.title?.trim()?.[0]?.toUpperCase() || '•'
      element.title = props.title || props.description || 'Ubicación'
      Object.assign(element.style, {
        alignItems: 'center',
        background: '#f4511e',
        border: '3px solid #fff',
        borderRadius: '50% 50% 50% 0',
        boxShadow: '0 2px 8px rgba(0,0,0,.35)',
        color: '#fff',
        display: 'flex',
        fontFamily: 'sans-serif',
        fontSize: '13px',
        fontWeight: '700',
        height: '32px',
        justifyContent: 'center',
        transform: 'rotate(-45deg)',
        width: '32px'
      })
      element.style.setProperty('--marker-counter-rotation', 'rotate(45deg)')
      element.addEventListener('click', (event) => {
        event.stopPropagation()
        props.onPress?.()
      })
      const label = document.createElement('span')
      label.textContent = element.textContent
      Object.assign(label.style, { transform: 'rotate(45deg)' })
      element.replaceChildren(label)
      map.__enategaMarkers.push(
        new maplibregl.Marker({ element, anchor: 'bottom' })
          .setLngLat(coordinate)
          .addTo(map)
      )
      markerIndex += 1
      return
    }

    let geometry
    let paint
    if (type === Polyline && Array.isArray(props.coordinates)) {
      const coordinates = props.coordinates.map(getCoordinate).filter(Boolean)
      if (coordinates.length < 2) return
      geometry = { type: 'LineString', coordinates }
      paint = {
        lineColor: props.strokeColor || '#f4511e',
        lineWidth: props.strokeWidth || 4,
        lineOpacity: props.strokeOpacity ?? 1
      }
    } else if (type === Polygon && Array.isArray(props.coordinates)) {
      const coordinates = props.coordinates.map(getCoordinate).filter(Boolean)
      if (coordinates.length < 3) return
      geometry = {
        type: 'Polygon',
        coordinates: [[...coordinates, coordinates[0]]]
      }
      paint = {
        fillColor: props.fillColor || '#f4511e',
        fillOpacity: props.fillOpacity ?? 0.25,
        lineColor: props.strokeColor || '#f4511e',
        lineWidth: props.strokeWidth || 2
      }
    } else if (type === Circle && coordinate && Number(props.radius) > 0) {
      geometry = {
        type: 'Polygon',
        coordinates: [circleCoordinates(coordinate, Number(props.radius))]
      }
      paint = {
        fillColor: props.fillColor || '#f4511e',
        fillOpacity: props.fillOpacity ?? 0.2,
        lineColor: props.strokeColor || '#f4511e',
        lineWidth: props.strokeWidth || 2
      }
    } else {
      return
    }

    const sourceId = `enatega-shape-${shapeIndex}`
    const layerId = `${sourceId}-layer`
    map.addSource(sourceId, {
      type: 'geojson',
      data: { type: 'Feature', properties: {}, geometry }
    })
    map.__enategaSources.push(sourceId)
    if (geometry.type === 'LineString') {
      map.addLayer({
        id: layerId,
        type: 'line',
        source: sourceId,
        paint: {
          'line-color': paint.lineColor,
          'line-width': paint.lineWidth,
          'line-opacity': paint.lineOpacity
        }
      })
    } else {
      map.addLayer({
        id: layerId,
        type: 'fill',
        source: sourceId,
        paint: {
          'fill-color': paint.fillColor,
          'fill-opacity': paint.fillOpacity,
          'fill-outline-color': paint.lineColor
        }
      })
    }
    map.__enategaLayers.push(layerId)
    shapeIndex += 1
  })

  return markerIndex
}

function MapView(props) {
  const containerRef = useRef(null)
  const mapRef = useRef(null)
  const [mapLoaded, setMapLoaded] = useState(false)
  const [mapError, setMapError] = useState(false)
  const initialCoordinate =
    getCoordinate(props.region) || getCoordinate(props.initialRegion)

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return undefined

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: props.mapStyleUrl || LIGHT_STYLE,
      center: initialCoordinate || [-84.0907, 9.9281],
      zoom: props.region?.latitudeDelta
        ? Math.max(2, Math.log2(360 / props.region.latitudeDelta))
        : 13,
      attributionControl: false
    })
    mapRef.current = map
    map.addControl(new maplibregl.NavigationControl(), 'top-right')
    map.addControl(
      new maplibregl.AttributionControl({
        compact: true,
        customAttribution: '© OpenStreetMap contributors · © OpenMapTiles'
      }),
      'bottom-right'
    )
    map.on('load', () => {
      setMapLoaded(true)
      props.onMapReady?.()
    })
    map.on('error', () => setMapError(true))
    map.on('click', (event) => {
      props.onPress?.({
        nativeEvent: {
          coordinate: {
            latitude: event.lngLat.lat,
            longitude: event.lngLat.lng
          }
        }
      })
    })
    map.on('moveend', () => {
      const center = map.getCenter()
      const bounds = map.getBounds()
      props.onRegionChangeComplete?.({
        latitude: center.lat,
        longitude: center.lng,
        latitudeDelta: Math.abs(bounds.getNorth() - bounds.getSouth()),
        longitudeDelta: Math.abs(bounds.getEast() - bounds.getWest())
      })
    })

    return () => {
      clearOverlays(map)
      map.remove()
      mapRef.current = null
    }
  }, [])

  useEffect(() => {
    if (!mapLoaded || !mapRef.current) return
    addOverlays(mapRef.current, props.children)
  }, [mapLoaded, props.children])

  useEffect(() => {
    if (!mapLoaded || !mapRef.current) return
    const coordinate = getCoordinate(props.region)
    if (coordinate) mapRef.current.setCenter(coordinate)
  }, [mapLoaded, props.region?.latitude, props.region?.longitude])

  return (
    <View style={[styles.container, props.style]}>
      <View ref={containerRef} style={styles.map} />
      {mapError && (
        <View style={styles.error}>
          <Text style={styles.errorText}>
            No se pudo cargar el mapa. Verifica tu conexión a internet.
          </Text>
        </View>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    overflow: 'hidden',
    position: 'relative'
  },
  map: {
    bottom: 0,
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0
  },
  error: {
    backgroundColor: 'rgba(255,255,255,.92)',
    borderRadius: 8,
    bottom: 12,
    left: 12,
    padding: 8,
    position: 'absolute',
    right: 12
  },
  errorText: {
    color: '#8f2d13',
    fontSize: 12,
    textAlign: 'center'
  }
})

export const Marker = () => null
export const Polyline = () => null
export const Polygon = () => null
export const Circle = () => null
export const PROVIDER_GOOGLE = 'google'
export const PROVIDER_DEFAULT = 'default'

Marker.Animated = Marker
MapView.Marker = Marker
MapView.Polyline = Polyline
MapView.Polygon = Polygon
MapView.Circle = Circle

export default MapView
