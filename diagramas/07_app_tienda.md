# App móvil de tienda/vendedor

Las rutas de Expo Router están en [RUTAS_Y_MODULOS.md](../RUTAS_Y_MODULOS.md).
La app tradicional incluye login, pedidos, perfil, horario, ayuda, idioma, datos
bancarios, ganancias y billetera. Sus pantallas de tienda y operaciones
tradicionales GraphQL aún no están conectadas al CRUD REST independiente. La
ruta `/business-portal` ofrece el flujo móvil REST operativo para pedidos,
asignación, push y presentación CRC/USD. El grupo `(protected)` protege la
navegación del cliente, pero no sustituye los permisos del servidor.

## Portal móvil de negocio (REST)

Esta ruta de la app usa `EXPO_PUBLIC_BUSINESS_API_URL` y el login REST del
portal. Permite consultar pedidos, avanzar estados permitidos, asignar al
repartidor mejor clasificado por disponibilidad/zona/tipo de vehículo y ETA
aproximada por distancia/velocidad (no por ruta vial), y mostrar importes en
CRC o USD. La orden conserva sus importes base y la moneda guardada; cambiar la
visualización no cobra ni modifica el pedido.

```mermaid
sequenceDiagram
    actor Negocio
    participant App as /business-portal en app de tienda
    participant API as Django REST /api/portal
    participant DB as PostgreSQL
    participant Expo as Expo Push
    Negocio->>App: Inicia sesión con credenciales del portal
    App->>API: POST /api/portal/auth/login
    API->>DB: Validar cuenta de negocio
    DB-->>API: Sesión y negocio
    App->>API: GET /api/portal/orders con Bearer
    API->>DB: Consultar pedidos autorizados del negocio
    DB-->>API: Pedidos autorizados
    API-->>App: Lista de pedidos
    Negocio->>App: Solicita asignación automática
    App->>API: POST /api/portal/orders/{id}/assign-best-rider
    API->>DB: Filtrar candidatos y persistir la asignación
    DB-->>API: Pedido asignado
    API-->>App: Pedido y repartidor
    Negocio->>App: Actualiza estado permitido
    App->>API: PATCH /api/portal/orders/{id}
    API->>DB: Validar transición y guardar estado
    DB-->>API: Estado confirmado
    API-->>App: Pedido actualizado
    Note over App: Expo Notifications obtiene ExpoPushToken con permisos del usuario
    App->>API: POST /api/portal/notifications/devices
    API->>Expo: Enviar eventos después del commit
    Expo-->>App: Nuevo pedido o actualización operativa
```

```mermaid
flowchart TD
    A((Inicio)) --> B[Login REST del negocio]
    B --> C{Credenciales y cuenta válidas?}
    C -- No --> D[Mostrar error]
    C -- Sí --> E[Consultar pedidos del negocio]
    E --> F{Hay pedido elegible?}
    F -- No --> G[Actualizar o esperar nuevo pedido]
    F -- Sí --> H[Asignar automáticamente mejor candidato disponible]
    H --> I[Avanzar estado permitido]
    I --> J[Persistir operación]
    J --> K[Enviar push Expo después del commit]
    K --> L[Mostrar pedido y estado]
    D --> Z((Fin))
    G --> Z
    L --> Z
```

El envío Expo es directo y no tiene cola durable ni garantía de entrega.
Ubicación continua, ETA por carretera en vivo y reintentos de push siguen
pendientes.

## Flujo de pedidos

```mermaid
sequenceDiagram
    actor Tienda
    participant App as App tienda
    participant API as Django GraphQL
    participant DB as PostgreSQL
    Tienda->>App: Inicia sesión
    App->>API: restaurantLogin [ACTUAL]
    API->>DB: Validar cuenta demo activa
    DB-->>API: Cuenta y tienda
    API-->>App: Token
    App->>API: Solicitar pedidos de su tienda [PENDIENTE]
    API->>DB: Filtrar pedidos por tienda y permiso [PENDIENTE]
    DB-->>API: Pedidos visibles [PENDIENTE]
    API-->>App: Lista de pedidos [PENDIENTE]
    Tienda->>App: Acepta/prepara/rechaza pedido
    App->>API: Cambiar estado [PENDIENTE]
    API->>DB: Validar transición y guardar evento [PENDIENTE]
    API-->>App: Estado confirmado [PENDIENTE]
```

```mermaid
flowchart TD
    A((Inicio)) --> B[Login de tienda]
    B --> C[Validar sesión en servidor]
    C --> D{Cuenta activa y rol tienda?}
    D -- No --> E[Denegar acceso]
    D -- Sí --> F[Filtrar pedidos por tiendas autorizadas]
    F --> G[Mostrar nuevos, en proceso y entregados]
    G --> H[Editar estado o disponibilidad]
    H --> I{El servidor autoriza y valida?}
    I -- No --> J[Mostrar error sin alterar el estado]
    I -- Sí --> K[Persistir operación y notificar interesados]
    E --> Z((Fin))
    J --> Z
    K --> Z
```

## Módulos tradicionales de tienda (GraphQL)

Productos, categorías, horarios, perfil, pedidos, ganancias, retiros y datos
bancarios de las pantallas tradicionales requieren integrar sus operaciones
GraphQL y autorización por tienda. El CRUD de productos/ofertas, pedidos y
despacho disponible en el portal independiente no convierte esas pantallas
GraphQL tradicionales en operativas. No debe confiarse en que ocultar una ruta
en la app proteja esos datos.
