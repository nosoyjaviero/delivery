# MapLibre, geocodificación y rutas

Este diagrama describe el servicio de mapas de Django y su integración con las
apps, la web y los paneles mediante MapLibre. El modo predeterminado es
`public`; `mock` queda para pruebas. Los proveedores públicos tienen límites,
cobertura incompleta y disponibilidad variable.

## Secuencia de búsqueda y rutas

```mermaid
sequenceDiagram
    actor Usuario
    participant App as Web / app móvil
    participant Tiles as OpenFreeMap (teselas)
    participant API as Django /api/maps
    participant Cache as Caché Django
    participant Geo as Nominatim
    participant Route as OSRM público

    App->>Tiles: Carga el estilo MapLibre y teselas del área visible
    Note over App,Tiles: La carga de teselas va directa al proveedor
    App->>API: GET /config
    API-->>App: modo, URL del estilo y atribución
    Usuario->>App: Busca una dirección o confirma el pin
    App->>API: GET /search?q=...
    alt MAPS_MODE=mock
        API-->>App: Lugares de ejemplo disponibles en modo mock
    else MAPS_MODE=public
        API->>Cache: Busca resultado cacheado
        alt resultado no cacheado
            API->>Geo: Nominatim (límite de una consulta por segundo)
            Geo-->>API: Resultados geográficos
            API->>Cache: Guarda respuesta temporalmente
        end
        API-->>App: Resultados normalizados
    end
    App->>API: GET /route?startLat=...&vehicleType=...
    alt MAPS_MODE=mock
        API-->>App: Ruta y ETA ficticias
    else MAPS_MODE=public
        API->>Cache: Busca ruta cacheada
        alt ruta no cacheada
            API->>Route: OSRM para bicicleta o vehículo
            Route-->>API: Ruta, distancia y duración
            API->>Cache: Guarda ruta temporalmente
        end
        API-->>App: Coordenadas GeoJSON, distancia, duración, roadNames e instrucciones de maniobra
    end
    opt El usuario necesita la dirección legible del pin
        App->>API: GET /reverse-geocode?latitude=...&longitude=...
        API->>Geo: Nominatim reverse (si MAPS_MODE=public)
        Geo-->>API: Dirección normalizada o sin resultado
        API-->>App: formattedAddress/city o ZERO_RESULTS
    end
    App-->>Usuario: Muestra dirección escrita, pin y vías disponibles
    Note over App,Usuario: La dirección del cliente y sus señas son la referencia rural
```

## Simulación de repartidores

```mermaid
flowchart TD
    A[Desarrollo con MAPS_MODE=mock] --> B[GET /api/maps/demo-dispatch]
    B --> C{DJANGO_DEBUG habilitado?}
    C -- No --> D[404: endpoint no disponible]
    C -- Sí --> E[Filtrar disponibilidad y zona]
    E --> F[Aceptar bicicleta, moto y carro]
    F --> G[Buscar primero dentro de 5 km]
    G --> H{Hay candidatos?}
    H -- No --> I[Ampliar búsqueda hasta 15 km]
    H -- Sí --> J[Ordenar por ETA y distancia]
    I --> J
    J --> K[Devolver candidatos ficticios]
    K --> L[No guarda pedido ni asignación]
```

## Estado y límites

- **Implementado y probado:** configuración, búsqueda, geocodificación
  inversa, rutas, nombres de vías e instrucciones de maniobra cuando OSRM las
  devuelve, validación de coordenadas/vehículo, caché y ranking de candidatos
  de prueba. El modo `mock` no simula giros.
- **Integrado:** los mapas cliente, repartidor y web presentan el texto de
  dirección guardado; las vistas web y de repartidor muestran nombres de vías
  disponibles. La app del repartidor muestra el siguiente giro y ordena las
  paradas activas por cercanía; el mapa de taxi del cliente dibuja el recorrido.
  MapLibre también se usa en selección de dirección, checkout, seguimiento y
  configuración administrativa de ubicación/zonas.
- **Pendiente:** ETA viva, actualización continua de ubicación, selección
  dinámica del mejor repartidor por ruta real y despacho persistente asociado a
  la simulación.
- `MAPS_MODE=public` usa Nominatim y routing.openstreetmap.de; `mock` no debe
  utilizarse para una ubicación comercial real. Las teselas se piden
  directamente a OpenFreeMap. Los servicios públicos no ofrecen SLA.
- Las direcciones históricas guardadas como un par `latitud, longitud` no se
  corrigen automáticamente. Confirma la dirección escrita, señas y pin con el
  cliente antes de despachar; en zonas rurales el camino calculado puede no
  terminar en la entrada exacta.
