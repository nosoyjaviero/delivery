# App móvil de cliente

Incluye modo multivendedor y monovendedor. Las pantallas y nombres de
navegación están inventariados en [RUTAS_Y_MODULOS.md](../RUTAS_Y_MODULOS.md).
El menú inicia cada modo por separado y ofrece APKs con identificadores Android
distintos; el APK monovendedor requiere su propio archivo de configuración
Firebase.
El backend Django implementa autenticación demo, catálogo parcial, direcciones
y favoritos de restaurantes, además de pedidos COD persistentes. Pagos en línea
y seguimiento en vivo siguen pendientes. El portal móvil de negocio procesa
pedidos desde otro flujo REST.

## Descubrimiento, direcciones, favoritos y compra

```mermaid
sequenceDiagram
    actor Cliente
    participant App as App cliente
    participant API as Django GraphQL
    participant DB as PostgreSQL
    Cliente->>App: Selecciona ubicación y explora
    App->>API: configuración y consultas de catálogo
    API->>DB: Leer tiendas, categorías y productos disponibles
    DB-->>API: Catálogo
    API-->>App: Resultados parciales [PARCIAL]
    Cliente->>App: Crea o selecciona dirección de entrega
    App->>API: createAddress / selectAddress [ACTUAL]
    API->>DB: Validar y guardar dirección del cliente
    DB-->>API: Dirección seleccionada y señas
    Cliente->>App: Agrega/quita una tienda favorita
    App->>API: addFavourite(id) [ACTUAL]
    API->>DB: Actualizar favoritos de la cuenta autenticada
    DB-->>API: Favoritos persistidos
    API-->>App: Perfil y favoritos
    Cliente->>App: Confirma pedido contra entrega
    App->>API: placeOrder [ACTUAL]
    API->>DB: Guardar pedido COD e items
    DB-->>API: Pedido persistido en CRC
    API-->>App: Confirmación e historial
    Note over App,API: Pago online y tracking en vivo [PENDIENTE]
```

```mermaid
flowchart TD
    A((Inicio)) --> B[Seleccionar dirección escrita y confirmar pin]
    B --> C[Consultar y mostrar catálogo]
    C --> D{Inició sesión?}
    D -- No --> E[Solicitar acceso para guardar favorito]
    D -- Sí --> F[Alternar favorito en API]
    E --> G[Cliente inicia sesión]
    G --> F
    F --> H{API acepta y persiste?}
    H -- No --> I[Mostrar error; conservar estado anterior]
    H -- Sí --> J[Actualizar perfil y lista de favoritos]
    J --> K[Guardar dirección con señas y coordenadas]
    K --> L[Crear pedido COD con placeOrder]
    L --> M{Pedido creado?}
    M -- Sí --> N[Mostrar confirmación y permitir ver historial]
    M -- No --> O[Mostrar error sin confirmar]
    N --> P[Negocio continúa en portal REST]
    O --> Z((Fin))
    I --> Z((Fin))
    P --> Z
```

El pedido queda persistido, pero eso no habilita pagos electrónicos ni
actualización de ubicación del repartidor en vivo. En zonas rurales se conserva
la dirección escrita y las señas del cliente junto con el pin.

## Interfaz web

La app móvil y el sitio de pedidos son clientes diferentes. Para mantener la
misma experiencia deben compartir tokens de diseño, tipografía, colores,
estados de carga/error, tema claro/oscuro y reglas de navegación responsiva; el
sitio actual necesita una adaptación visual explícita, no solo el mismo API.
Los paneles administrativos conservan sus flujos, pero pueden compartir la
identidad visual.
