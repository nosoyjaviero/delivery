# Servicios transversales del backend

Estos flujos son necesarios para varios módulos de las opciones 1, 2 y 3.
Algunos ya están integrados parcialmente; los límites y pendientes se indican
en cada sección.

## 1. Autorización y protección de datos

Estado: los tokens firmados y la consulta de sesión demo funcionan. Faltan
permisos por acción, tienda y recurso; renovación/revocación; aislamiento
consistente entre clientes, vendedores y administradores.

### Secuencia

```mermaid
sequenceDiagram
    actor Usuario
    participant Cliente as Web/panel/app
    participant API as Django GraphQL
    participant Auth as Servicio de autorización
    participant DB as PostgreSQL
    Usuario->>Cliente: Solicita una acción
    Cliente->>API: Token, acción e ID de recurso
    API->>Auth: Validar token y permiso [PARCIAL]
    Auth->>DB: Leer rol, tienda y alcance [PENDIENTE]
    DB-->>Auth: Permisos [PENDIENTE]
    Auth-->>API: Permitir o denegar [PENDIENTE]
    API-->>Cliente: Resultado sin exponer datos ajenos
```

### Actividad

```mermaid
flowchart TD
    A((Inicio)) --> B[Recibir token y acción]
    B --> C[Validar firma, expiración y cuenta]
    C --> D{Cuenta activa?}
    D -- No --> E[401 no autenticado]
    D -- Sí --> F[Resolver rol, tienda y recurso]
    F --> G{Tiene permiso explícito?}
    G -- No --> H[403 y registrar evento]
    G -- Sí --> I[Ejecutar operación]
    I --> J[Registrar acción sensible]
    E --> Z((Fin))
    H --> Z
    J --> Z
```

### Proceso

```mermaid
flowchart LR
    A[Solicitud autenticada] --> B[Middleware extrae principal]
    B --> C[Política valida rol y ámbito]
    C --> D{Autorizado?}
    D -- No --> E[Denegar y auditar]
    D -- Sí --> F[Ejecutar resolver]
    F --> G[Filtrar queryset por ámbito]
    G --> H[Responder datos mínimos]
```

## 2. Email, SMS, OTP y notificaciones push

Estado: el envío/verificación de OTP y los avisos generales por email/SMS/push
siguen pendientes. Como excepción, el portal móvil de negocios ya registra
tokens Expo y recibe push de pedidos y operaciones; el alcance está descrito
en la sección 8.

### Secuencia

```mermaid
sequenceDiagram
    actor Usuario
    participant Web as Web/app
    participant API as Django GraphQL
    participant DB as PostgreSQL
    participant Proveedor as Email/SMS/FCM
    Usuario->>Web: Solicita código o aviso
    Web->>API: SendOtpToEmail / SendOtpToPhoneNumber [PENDIENTE]
    API->>DB: Crear código de un solo uso y vencimiento [PENDIENTE]
    API->>Proveedor: Enviar mensaje [PENDIENTE]
    Proveedor-->>API: Aceptado/fallido [PENDIENTE]
    Usuario->>Web: Introduce código
    Web->>API: VerifyOtp [PENDIENTE]
    API->>DB: Comparar hash, vencimiento e intentos [PENDIENTE]
```

### Actividad

```mermaid
flowchart TD
    A((Inicio)) --> B[Usuario solicita envío]
    B --> C[Limitar frecuencia y validar destino]
    C --> D[Generar código aleatorio y guardar hash]
    D --> E[Enviar por proveedor]
    E --> F{Entrega aceptada?}
    F -- No --> G[Registrar fallo y permitir reintento limitado]
    F -- Sí --> H[Usuario entrega código]
    H --> I{Código vigente, correcto y no usado?}
    I -- No --> J[Incrementar intentos y rechazar]
    I -- Sí --> K[Marcar verificado y consumir código]
    G --> Z((Fin))
    J --> Z
    K --> Z
```

### Proceso

```mermaid
flowchart LR
    A[Web solicita notificación] --> B[Django valida identidad/destino]
    B -. integración pendiente .-> C[Cola de mensajes]
    C -. pendiente .-> D[Proveedor externo]
    D --> E[Resultado de entrega]
    E -. pendiente .-> F[(Notification/OTP y auditoría)]
    F --> G[Web consulta estado]
```

## 3. Carga y entrega de imágenes

Estado: catálogo guarda URLs de imagen. No existe el resolver `UploadImageToS3`,
almacenamiento configurado ni endpoint de carga en Django.

### Secuencia

```mermaid
sequenceDiagram
    actor Admin
    participant Panel
    participant API as Django GraphQL
    participant Storage as S3/almacenamiento
    participant DB as PostgreSQL
    Admin->>Panel: Selecciona imagen
    Panel->>API: UploadImageToS3 [PENDIENTE]
    API->>API: Validar tipo, tamaño, usuario y tienda [PENDIENTE]
    API->>Storage: Subir archivo con clave no predecible [PENDIENTE]
    Storage-->>API: URL/clave [PENDIENTE]
    API->>DB: Guardar referencia en producto/tienda [PENDIENTE]
    API-->>Panel: URL segura [PENDIENTE]
```

### Actividad

```mermaid
flowchart TD
    A((Inicio)) --> B[Seleccionar archivo]
    B --> C[Validar extensión, MIME y tamaño]
    C --> D{Archivo válido y usuario autorizado?}
    D -- No --> E[Rechazar sin almacenar]
    D -- Sí --> F[Subir a almacenamiento privado/público controlado]
    F --> G[Guardar referencia y entidad]
    G --> H{Guardado de entidad tuvo éxito?}
    H -- Sí --> I[Devolver URL]
    H -- No --> J[Eliminar archivo huérfano]
    E --> Z((Fin))
    I --> Z
    J --> Z
```

### Proceso

```mermaid
flowchart LR
    A[Admin carga archivo] --> B[Panel solicita carga]
    B -. endpoint pendiente .-> C[Django valida]
    C -. pendiente .-> D[Storage]
    D -. pendiente .-> E[(Guardar referencia, no binario, en DB)]
    E --> F[Catálogo entrega URL al cliente]
```

## 4. Eventos en tiempo real

Estado: los clientes definen suscripciones de GraphQL para pedido, despacho,
rider, tracking y chat. Django local solo registra `GraphQLView` HTTP; no hay
consumidor WebSocket ni publicación de eventos.

### Secuencia

```mermaid
sequenceDiagram
    actor Cliente
    participant Web
    participant WS as Gateway WebSocket
    participant API as Django
    participant DB as PostgreSQL
    Cliente->>Web: Abre seguimiento
    Web->>WS: Subscribe OrderTracking [PENDIENTE]
    WS->>API: Validar token y autorización [PENDIENTE]
    API->>DB: Cargar estado inicial [PENDIENTE]
    API-->>WS: Estado actual [PENDIENTE]
    API-->>WS: Publicar evento al cambiar pedido [PENDIENTE]
    WS-->>Web: Estado/ubicación actualizados [PENDIENTE]
```

### Actividad

```mermaid
flowchart TD
    A((Inicio)) --> B[Cliente abre canal]
    B --> C[Autenticar y autorizar suscripción]
    C --> D{Puede ver este pedido?}
    D -- No --> E[Cerrar canal]
    D -- Sí --> F[Enviar estado inicial]
    F --> G[Escuchar eventos de pedido/rider]
    G --> H{Hay evento nuevo?}
    H -- No --> G
    H -- Sí --> I[Filtrar por suscriptor y enviar actualización]
    I --> J{Canal sigue activo?}
    J -- Sí --> G
    J -- No --> Z((Fin))
    E --> Z
```

### Proceso

```mermaid
flowchart LR
    A[Pedido cambia] --> B[Servicio publica evento]
    B -. infraestructura pendiente .-> C[Canal de eventos]
    C -. pendiente .-> D[Gateway WebSocket]
    D --> E[Panel/cliente/rider autorizado]
    F[GraphQLView HTTP actual] -. no entrega suscripciones .-> D
```

## 5. Seguridad, auditoría y operación

Estado: la configuración protege la clave secreta cuando `DEBUG=false` y
restringe CORS en producción; hacen falta controles operativos y auditoría de
acciones de negocio antes de desplegar.

### Secuencia

```mermaid
sequenceDiagram
    actor Operador
    participant App as Web/API
    participant Seguridad as Validación y límites
    participant Log as Auditoría/monitorización
    participant DB as PostgreSQL
    Operador->>App: Ejecuta operación sensible
    App->>Seguridad: Validar token, permiso, límites e input
    Seguridad-->>Log: Registrar actor, acción y correlación [PENDIENTE]
    Seguridad->>DB: Operación en transacción
    DB-->>Seguridad: Éxito o error
    Seguridad-->>Log: Resultado y duración [PENDIENTE]
    Seguridad-->>App: Respuesta sin datos sensibles
```

### Actividad

```mermaid
flowchart TD
    A((Inicio)) --> B[Recibir solicitud]
    B --> C[Validar host, origen, token e input]
    C --> D{Pasa controles?}
    D -- No --> E[Denegar, limitar y registrar evento]
    D -- Sí --> F[Ejecutar transacción]
    F --> G{Operación sensible?}
    G -- Sí --> H[Guardar audit log inmutable]
    G -- No --> I[Registrar métricas técnicas]
    H --> J[Responder sin secretos]
    I --> J
    E --> Z((Fin))
    J --> Z
```

### Proceso

```mermaid
flowchart LR
    A[Cliente/operador] --> B[API recibe solicitud]
    B --> C[Controles de seguridad]
    C --> D{Autorizada y válida?}
    D -- No --> E[Denegar y medir]
    D -- Sí --> F[Servicio de dominio]
    F --> G[(PostgreSQL con transacción)]
    F --> H[Logs, auditoría y métricas]
    G --> I[Respuesta controlada]
    H --> I
```

## 6. Mapas, geocodificación y rutas

Estado: **integrado parcialmente**. Django expone configuración, búsqueda,
geocodificación inversa y rutas. `MAPS_MODE=public` es el predeterminado;
`mock` queda para pruebas. Web y apps muestran la dirección escrita del cliente
y nombres de vías cuando el proveedor los devuelve. No hay SLA, cobertura
garantizada en zonas rurales, ETA dinámica ni actualización continua del rider.

```mermaid
sequenceDiagram
    actor Usuario
    participant App as Web/app
    participant Mapa as MapLibre
    participant API as Django /api/maps
    participant Geo as Nominatim
    participant Ruta as OSRM público
    Usuario->>App: Escribe dirección y confirma el pin
    App->>Mapa: Mostrar ubicación sin sustituir el texto del usuario
    alt Geocodificación inversa
        App->>API: GET /reverse-geocode?latitude=...&longitude=...
        API->>Geo: Resolver dirección, si MAPS_MODE=public
        Geo-->>API: Dirección normalizada o sin resultado
        API-->>App: Dirección legible o ZERO_RESULTS
    else Cálculo de ruta
        App->>API: GET /route?startLat=...&endLat=...
        API->>Ruta: Calcular geometría y nombres de vías
        Ruta-->>API: Ruta, distancia, duración y nombres disponibles
        API-->>App: Datos de ruta validados y cacheados
    end
    App-->>Usuario: Mostrar dirección, pin y vías disponibles
    Note over App,API: En zonas rurales se confirma con señas locales y el cliente
```

Direcciones históricas que contienen solo `latitud, longitud` no se
sobrescriben automáticamente. Se deben confirmar con el cliente antes de
despachar. Los servicios públicos y las teselas de OpenFreeMap/OpenStreetMap
requieren conexión y no ofrecen SLA comercial.

## 7. Tipo de cambio y presentación CRC/USD

Estado: `GET /api/exchange-rate` consulta la API oficial de Hacienda y guarda
tasas de compra/venta, fecha y momento de consulta. La respuesta usa la tasa de
venta para el equivalente USD; cachea hasta 12 horas y marca como desactualizada
la última tasa disponible si la consulta falla. Los pedidos nuevos se almacenan
en CRC y guardan la tasa disponible; los anteriores conservan moneda e importes.
El portal web y la app móvil de negocio permiten cambiar la presentación CRC/USD,
no hacer un cobro electrónico.

```mermaid
sequenceDiagram
    actor Negocio
    participant Portal as Portal web/app móvil
    participant API as Django /api/exchange-rate
    participant Cache as ExchangeRate en PostgreSQL
    participant Hacienda as API Hacienda
    Negocio->>Portal: Elige mostrar CRC o USD
    Portal->>API: GET /api/exchange-rate
    API->>Cache: Buscar tasa vigente
    alt tasa almacenada menor de 12 h
        Cache-->>API: compra, venta, fecha
    else requiere actualizar
        API->>Hacienda: GET indicadores/tc/dolar
        Hacienda-->>API: compra, venta y fecha
        API->>Cache: Guardar respuesta válida
    end
    alt Hacienda no responde y hay tasa previa
        API-->>Portal: Tasa previa con isStale=true
    else no existe tasa válida
        API-->>Portal: 503 EXCHANGE_RATE_UNAVAILABLE
    else tasa disponible
        API-->>Portal: CRC/USD, rateType=venta y fecha
    end
    Portal-->>Negocio: Presenta equivalencia; no modifica el pedido
```

```mermaid
flowchart TD
    A((Inicio)) --> B[Portal pide GET /api/exchange-rate]
    B --> C{Hay tasa en caché menor de 12 h?}
    C -- Sí --> D[Usar tasa guardada]
    C -- No --> E[Consultar Hacienda]
    E --> F{Respuesta válida?}
    F -- Sí --> G[Guardar compra, venta y fecha]
    F -- No --> H{Existe una tasa anterior?}
    H -- Sí --> I[Servir anterior con isStale=true]
    H -- No --> J[503: tasa no disponible]
    D --> K[Convertir solo para presentación]
    G --> K
    I --> K
    K --> L[Conservar CRC y snapshot del pedido]
    J --> Z((Fin))
    L --> Z
```

La conversión inicial de precios USD→CRC se ejecuta por separado con
`manage.py convert_prices_to_crc`; el comando evita convertir una base ya
marcada CRC. La tasa de Hacienda no sustituye un proveedor de pagos habilitado
para CRC.

## 8. Notificaciones push de eventos para negocios

Estado: la app móvil del negocio solicita permisos Expo, registra su token en
`POST /api/portal/notifications/devices` y lo elimina al cerrar sesión. Django
envía después del commit eventos de nuevo pedido, estado/pago, asignación de
repartidor y cambios de productos/ofertas. Los avisos generales a clientes,
email/SMS, cola durable y reintentos siguen pendientes.

```mermaid
sequenceDiagram
    actor Negocio
    participant App as App móvil de negocio
    participant API as Django REST /api/portal
    participant DB as PostgreSQL
    participant Expo as Expo Push Service
    Negocio->>App: Inicia sesión en dispositivo físico
    App->>Expo: Solicitar token de notificaciones
    Expo-->>App: ExpoPushToken
    App->>API: POST /notifications/devices con Bearer y plataforma
    API->>DB: Validar cuenta STORE y persistir token
    API-->>App: Token registrado
    API->>DB: Confirmar pedido/cambio operativo dentro de transacción
    DB-->>API: Commit
    API->>Expo: Enviar título, mensaje y evento
    Expo-->>App: Push de pedido, estado, pago o catálogo
    App-->>Negocio: Actualizar lista de pedidos al recibir/tocar el aviso
```

```mermaid
flowchart TD
    A((Inicio)) --> B[App pide permiso y registra ExpoPushToken]
    B --> C{Token válido y cuenta de negocio?}
    C -- No --> D[Mostrar error; no registrar dispositivo]
    C -- Sí --> E[Guardar token asociado al negocio]
    E --> F[Negocio ejecuta una operación]
    F --> G[Commit de la transacción]
    G --> H{Hay dispositivos activos?}
    H -- No --> I[Terminar sin envío]
    H -- Sí --> J[Enviar evento a Expo después del commit]
    J --> K{Expo acepta el envío?}
    K -- Sí --> L[App recibe y recarga pedidos]
    K -- No --> M[Registrar fallo; no hay reintento durable]
    D --> Z((Fin))
    I --> Z
    L --> Z
    M --> Z
```
