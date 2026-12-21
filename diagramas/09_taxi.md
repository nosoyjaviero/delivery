# Módulo Taxi

Taxi es un flujo independiente del pedido de comida. La web multivendedor
solicita y sigue viajes; la app de repartidor ofrece el panel de taxista; el
panel administrativo configura tarifas, lugares, vehículos y conductores. El
esquema Django persiste viajes y ofertas. El cobro es en efectivo; el estado se
actualiza por polling GraphQL, no por WebSocket.

## 1. Solicitud y seguimiento del cliente

Ruta web: `/taxi` (solo modo multivendedor). El cliente puede elegir recogida,
destino, pasajeros, tipo de vehículo, accesibilidad y viaje compartido o
privado. El viaje requiere una cuenta autenticada.

### Secuencia

```mermaid
sequenceDiagram
    actor Cliente
    participant Web as Web multivendedor /taxi
    participant API as Django GraphQL
    participant DB as PostgreSQL
    participant Taxi as Taxista elegible
    Cliente->>Web: Define recogida, destino y preferencias
    Web->>API: taxiQuote
    API->>DB: Calcular distancia y tarifa con configuración activa
    DB-->>API: Tramos, lugares, tarifas y límites
    API-->>Web: Total, fuente de tarifa y si es estimada
    Cliente->>Web: Confirma viaje en efectivo
    Web->>API: requestTaxi
    API->>DB: Revalidar tarifa, guardar viaje y crear oferta
    Taxi->>API: taxiDriverState por polling
    API-->>Taxi: Oferta vigente
    Taxi->>API: taxiRespondOffer(accept)
    API->>DB: Aceptar/rechazar, reservar asientos y persistir estado
    Web->>API: taxiTrip por polling
    API-->>Web: Estado, PIN, conductor y ubicación disponible
    Web-->>Cliente: Mostrar seguimiento; permitir cancelar o ver historial
```

### Actividad

```mermaid
flowchart TD
    A((Inicio)) --> B[Elegir recogida, destino y preferencias]
    B --> C{Sesión iniciada?}
    C -- No --> D[Solicitar inicio de sesión]
    C -- Sí --> E[Consultar taxiQuote]
    E --> F{Tarifa y viaje válidos?}
    F -- No --> G[Mostrar error; no crear viaje]
    F -- Sí --> H[Confirmar viaje en efectivo]
    H --> I[Servidor recalcula tarifa y guarda viaje]
    I --> J{Hay taxista compatible?}
    J -- No --> K[Marcar sin conductores y ofrecer alternativas]
    J -- Sí --> L[Enviar oferta al candidato más cercano]
    L --> M{Acepta antes del vencimiento?}
    M -- No --> L
    M -- Sí --> N[Mostrar estado y seguir por polling]
    N --> O{Viaje activo?}
    O -- Sí --> N
    O -- No --> P[Mostrar cierre o historial]
    D --> Z((Fin))
    G --> Z
    K --> Z
    P --> Z
```

### Proceso

```mermaid
flowchart LR
    A[Cliente define puntos y preferencias] --> B[Web consulta taxiQuote]
    B --> C[Django valida puntos y calcula tarifa]
    C --> D[(Tarifas y configuración persistidas)]
    A --> E[Cliente confirma en efectivo]
    E --> F[Django vuelve a cotizar y crea TaxiTrip]
    F --> G[Clasifica taxis disponibles y crea TaxiOffer]
    G --> H[Conductor responde desde la app]
    H --> I[(Guardar estado y asientos reservados)]
    I --> J[Web consulta taxiTrip periódicamente]
```

## 2. Operación del taxista

En la app rider, `/taxi` muestra estado, asientos, preferencias y viajes de taxi.
Si una cuenta tiene perfil de taxista, `/home/orders` también abre su panel
operativo en lugar de la lista de pedidos de reparto. El panel no convierte a
todos los repartidores en taxistas: requiere un perfil Taxi aprobado o creado
por administración.

### Secuencia

```mermaid
sequenceDiagram
    actor Conductor as Taxista
    participant App as App rider
    participant API as Django GraphQL
    participant DB as PostgreSQL
    Conductor->>App: Activa disponibilidad y comparte ubicación
    App->>API: taxiDriverState por polling
    API->>DB: Leer perfil, ubicación reciente, asientos y oferta
    DB-->>API: Estado del taxista y viaje/oferta
    API-->>App: Oferta o viajes activos
    Conductor->>App: Acepta o rechaza oferta
    App->>API: taxiRespondOffer
    API->>DB: Reservar asientos y asignar, o buscar siguiente taxista
    Conductor->>App: Marca llegada y confirma recogida con PIN
    App->>API: taxiMarkArrived / taxiMarkPickedUp
    API->>DB: Validar conductor, PIN y transición de estado
    Conductor->>App: Finaliza viaje
    App->>API: taxiCompleteTrip
    API->>DB: Cerrar viaje y liberar asientos
```

### Actividad

```mermaid
flowchart TD
    A((Inicio)) --> B[Consultar estado y disponibilidad]
    B --> C{Hay oferta vigente?}
    C -- No --> D[Esperar siguiente consulta]
    D --> B
    C -- Sí --> E{Aceptar oferta?}
    E -- No --> F[Rechazar; ofrecer al siguiente candidato]
    F --> B
    E -- Sí --> G[Reservar asientos y asignar viaje]
    G --> H[Marcar llegada]
    H --> I[Validar PIN al recoger al pasajero]
    I --> J{PIN válido?}
    J -- No --> K[Rechazar; aplicar límite de intentos]
    K --> I
    J -- Sí --> L[Iniciar viaje]
    L --> M[Finalizar y liberar asientos]
    M --> Z((Fin))
```

### Proceso y límites

- Solo se ofrecen viajes a taxistas activos y disponibles, con ubicación
  suficientemente reciente, asientos libres y preferencias compatibles.
- El orden usa distancia geográfica directa desde el perfil del conductor, no
  distancia/ETA de carretera.
- Durante un viaje activo la app rider publica GPS en primer plano mediante la
  mutación general `updateRiderLocation`; estado y ubicación se consultan por
  polling. No hay WebSockets ni seguimiento de taxi garantizado en segundo plano.
- El PIN se valida en servidor; tras cinco intentos fallidos queda bloqueado
  temporalmente.
- El efectivo lo cobra el taxista. La pantalla de ganancias suma viajes
  completados, pero no es una billetera ni una liquidación.

## 3. Tarifas y administración

Ruta: `/general/taxi` en el panel superadministrador. El módulo permite
configurar tarifa base y radio, centro, tarifa larga, distancia máxima,
capacidad, búsqueda y vencimiento de ofertas; también gestiona lugares, tarifas
dirigidas, tramos, taxistas y tipos de vehículo.

### Secuencia de cotización

```mermaid
sequenceDiagram
    actor Admin
    participant Panel
    participant API as Django GraphQL
    participant DB as PostgreSQL
    Admin->>Panel: Configura zonas, tarifas o tramo
    Panel->>API: saveTaxiConfiguration / saveTaxiBaseCenter
    Panel->>API: saveTaxiPlace / saveTaxiFare / saveTaxiRoadSegment
    API->>API: Validar datos y geometría del tramo
    API->>DB: Persistir configuración administrativa
    DB-->>API: Configuración actualizada
    API-->>Panel: taxiAdminOverview
    Cliente->>API: taxiQuote(recogida, destino, pasajeros)
    API->>DB: Aplicar tarifa de tramo, lugar, base o viaje largo
    API-->>Cliente: Monto por pasajero, total y fuente
```

### Reglas

1. Si ambos puntos están dentro de un corredor de tramo configurado, la tarifa
   depende del sentido del recorrido dibujado.
2. Si no aplica un tramo, se usa la tarifa activa entre lugares reconocidos.
3. Si no hay tarifa de ruta, se aplica la tarifa base cuando corresponda al
   radio base.
4. Fuera del radio base se aplica la tarifa larga y se identifica como estimada.

Los tramos son geometrías dibujadas a mano; no se ajustan automáticamente a
calles. Si hay tramos superpuestos, no se puede inferir un sentido o falta la
tarifa de ese sentido, se devuelve un error y no se crea el viaje. No debe
presentarse la tarifa estimada como precio calculado por un proveedor de rutas.

## 4. Solicitudes de alta de conductor

La app rider expone `/registration` únicamente para pruebas controladas. La
persona adjunta documentos ficticios y confirma que no son reales. El panel
admin revisa las solicitudes desde la pestaña correspondiente de `/general/taxi`.
El registro se bloquea salvo que `DRIVER_REGISTRATION_TEST_MODE=true` y
`DJANGO_DEBUG=true`; no es un proceso listo para producción.

```mermaid
flowchart LR
    A[App envía solicitud y tres documentos ficticios] --> B{Modo de prueba activo?}
    B -- No --> C[Rechazar solicitud]
    B -- Sí --> D[Validar cuenta, servicio, vehículo e imágenes]
    D --> E[(Guardar solicitud y documentos con retención)]
    E --> F[Admin revisa y aprueba/rechaza]
    F --> G{Aprobada?}
    G -- Sí --> H[Crear/habilitar perfil de reparto o Taxi]
    G -- No --> I[Marcar rechazada]
```

No usar documentos reales: la carga se guarda en la base de datos de pruebas y
la política actual no equivale a un proceso legal de verificación.
