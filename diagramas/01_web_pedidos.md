# Opción 1: web de pedidos

## 1. Inicio y descubrimiento

Rutas: `/`, `/browse`, `/discovery`, `/deals`, `/store`, `/restaurants`.
Estado: lectura de catálogo **parcial**; ofertas y descubrimiento monovendedor
se consultan, pero los datos reales dependen de la carga del catálogo.
El menú inicia el mismo frontend en procesos separados: opción 1 en puerto 3000
con modo multivendedor y opción I en puerto 3003 con modo monovendedor.
La ruta Taxi `/taxi` está disponible solo en modo multivendedor y es un flujo
separado del checkout de comida; su cotización, solicitud y seguimiento están
en [09_taxi.md](./09_taxi.md).

### Secuencia

```mermaid
sequenceDiagram
    actor Cliente
    participant Web
    participant API as Django GraphQL
    participant DB as PostgreSQL
    Cliente->>Web: Abre inicio o descubrimiento
    Web->>API: singleVendorDiscovery / nearByRestaurantsPreview
    API->>DB: Lee configuración, banners, categorías y tiendas
    DB-->>API: Datos disponibles
    API-->>Web: Catálogo y configuración [PARCIAL]
    Web-->>Cliente: Renderiza secciones o estado vacío
```

### Actividad

```mermaid
flowchart TD
    A((Inicio)) --> B[Web solicita configuración y catálogo]
    B --> C{Modo monovendedor?}
    C -- Sí --> D[Consultar singleVendorDiscovery]
    C -- No --> E[Consultar vistas previas de tiendas]
    D --> F{Hay datos activos?}
    E --> F
    F -- Sí --> G[Mostrar banners, categorías y tiendas]
    F -- No --> H[Mostrar estado vacío]
    G --> Z((Fin))
    H --> Z
```

### Proceso

```mermaid
flowchart LR
    subgraph Persona
        A[Explora inicio]
    end
    subgraph Aplicación
        B[Solicita datos por modo]
        C[Presenta secciones]
    end
    subgraph Backend_actual
        D[Resuelve lecturas de catálogo]
        E[(Lee PostgreSQL)]
    end
    A --> B --> D --> E
    E --> D --> C
```

## 2. Búsqueda y navegación del catálogo

Rutas: `/category/[slug]`, `/search/[slug]`, `/see-all/[slug]`,
`/shop-type/[slug]`, `/mapview/[slug]`.
Estado: `getCategoryItemsSingleVendor` permite búsqueda paginada dentro de una
categoría monovendedor; búsqueda global, subcategorías y filtros completos
están **pendientes**.

### Secuencia

```mermaid
sequenceDiagram
    actor Cliente
    participant Web
    participant API as Django GraphQL
    participant DB as PostgreSQL
    Cliente->>Web: Escribe búsqueda o elige categoría
    Web->>API: getCategoryItemsSingleVendor(categoryId, search, skip, limit)
    API->>DB: Filtra productos activos de esa categoría
    DB-->>API: Página y total
    API-->>Web: Resultados monovendedor [PARCIAL]
    Web-->>Cliente: Muestra productos
    Note over Web,API: Búsqueda global y filtros multivendedor [PENDIENTE]
```

### Actividad

```mermaid
flowchart TD
    A((Inicio)) --> B[Cliente ingresa texto o selecciona categoría]
    B --> C{Hay categoryId?}
    C -- Sí --> D[Consultar productos paginados de esa categoría]
    C -- No --> E[Requiere búsqueda global pendiente]
    D --> F{La respuesta es válida?}
    F -- Sí --> G[Mostrar resultados y paginación]
    F -- No --> H[Mostrar error y permitir reintento]
    E --> I[Hoy no existe resolver global en Django]
    G --> Z((Fin))
    H --> Z
    I --> Z
```

### Proceso

```mermaid
flowchart LR
    A[Cliente define texto y filtros] --> B[Web construye consulta]
    B --> C{Consulta por categoría?}
    C -- Sí --> D[Django consulta PostgreSQL]
    D --> E[Web muestra resultados paginados]
    C -- No --> F[Implementar búsqueda global, filtros e índices]
    F -. pendiente .-> D
```

## 3. Tiendas, restaurantes y detalle de producto

Rutas: `/restaurant/[slug]/[id]`, `/store/[slug]/[id]`,
`/product/[foodId]`, `/restaurantInfo`.
Estado: el backend da vistas previas de restaurantes; detalle completo de tienda,
restaurante y producto está **pendiente**.

### Secuencia

```mermaid
sequenceDiagram
    actor Cliente
    participant Web
    participant API as Django GraphQL
    participant DB as PostgreSQL
    Cliente->>Web: Selecciona tienda o producto
    Web->>API: RestaurantByIdAndSlug / GetFoodDetails
    Note over API: Resolver de detalle [PENDIENTE]
    API-->>Web: Actualmente no hay respuesta de detalle compatible
    Web-->>Cliente: Mostrar error/estado vacío; no continuar al carrito
    Note over API,DB: Faltan disponibilidad, menú completo, horarios y datos de entrega
```

### Actividad

```mermaid
flowchart TD
    A((Inicio)) --> B[Cliente abre una tarjeta]
    B --> C[Web solicita detalle por ID y slug]
    C --> D{Existe resolver de detalle?}
    D -- No, estado actual --> E[La pantalla no puede cargar el detalle]
    D -- Sí, objetivo --> F[Validar tienda activa y pertenencia del producto]
    F --> G[Leer producto, variaciones, complementos y horario]
    G --> H{Está disponible?}
    H -- Sí --> I[Mostrar detalle y opciones]
    H -- No --> J[Informar que no está disponible]
    I --> Z((Fin))
    J --> Z
    J --> Z
    E --> Z
```

### Proceso

```mermaid
flowchart LR
    A[Web solicita detalle] --> B[API valida ID, slug y modo]
    B -. pendiente .-> C[(Leer entidad y relaciones)]
    C -. pendiente .-> D[Devolver detalle completo]
    D --> E[Web habilita opciones de compra]
    F[Hoy solo existen consultas de vista previa] -. parcial .-> B
```

## 4. Carrito y checkout

Rutas: `/order/checkout`.
Estado: el backend tiene operaciones básicas de carrito y checkout COD
persistente monovendedor/multivendedor. El carrito completo con opciones,
validación integral de inventario/precios y pagos en línea siguen **pendientes**.

### Secuencia

```mermaid
sequenceDiagram
    actor Cliente
    participant Web
    participant API as Django GraphQL
    participant DB as PostgreSQL
    Cliente->>Web: Agrega productos al carrito
    Web->>API: userCartData / updateUserCartCount [PARCIAL]
    API->>DB: Guardar carrito básico del cliente
    Cliente->>Web: Confirma dirección y pedido contra entrega
    Web->>API: placeOrder [ACTUAL]
    API->>DB: Validar líneas y persistir pedido COD e items
    DB-->>API: Pedido y snapshot de moneda/tasa disponible
    API-->>Web: Confirmación de pedido
    Web-->>Cliente: Mostrar "Order placed" y referencia
    Note over Web,API: Pagos online, carrito completo y cotización integral [PENDIENTE]
```

### Actividad

```mermaid
flowchart TD
    A((Inicio)) --> B[Agregar producto y cantidad]
    B --> C[Actualizar carrito básico]
    C --> D[Cliente confirma dirección y COD]
    D --> E[Backend valida y crea pedido persistente]
    E --> F{Pedido aceptado?}
    F -- No --> G[Mostrar error; no confirmar]
    F -- Sí --> H[Guardar pedido en CRC y mostrar referencia]
    H --> I[Negocio recibe pedido en portal REST]
    I --> J[Asignar repartidor desde portal]
    J --> K[Preparar y actualizar estado]
    G --> Z((Fin))
    K --> Z
```

### Proceso

```mermaid
flowchart LR
    subgraph Cliente
        A[Selecciona productos y dirección]
        H[Confirma total]
    end
    subgraph Web
        B[Envía cambios del carrito]
        G[Muestra desglose]
    end
    subgraph Backend_actual
        C[Procesa carrito básico y checkout COD]
        D[(Persistir pedido e items)]
        E[Guardar moneda CRC y tasa disponible]
    end
    subgraph Pendiente
        F[Carrito completo, reglas de precio y pagos online]
    end
    A --> B --> C --> D --> E --> G --> H
    F -. requiere implementación .-> C
```

## 5. Cuenta de cliente, perfil y direcciones

Rutas: `/profile`, `/profile/settings`, `/profile/addresses`.
Estado: `profile` devuelve datos básicos y direcciones guardadas. Crear, editar,
eliminar y seleccionar direcciones están implementados; favoritos de
restaurantes también persisten. Actualización general del perfil y preferencias
siguen pendientes.

### Secuencia

```mermaid
sequenceDiagram
    actor Cliente
    participant Web
    participant API as Django GraphQL
    participant DB as PostgreSQL
    Cliente->>Web: Abre perfil con token
    Web->>API: profile
    API->>DB: Buscar DemoAccount [ACTUAL]
    DB-->>API: Nombre, email y teléfono
    API-->>Web: Perfil con direcciones y favoritos [PARCIAL]
    Cliente->>Web: Crea, edita, selecciona o elimina dirección
    Web->>API: createAddress / editAddress / selectAddress / deleteAddress [ACTUAL]
    API->>DB: Validar y persistir dirección del cliente
    DB-->>API: Direcciones y selección actualizadas
    API-->>Web: Perfil actualizado
```

### Actividad

```mermaid
flowchart TD
    A((Inicio)) --> B[Enviar token de sesión]
    B --> C{Token válido y cuenta activa?}
    C -- No --> D[Solicitar inicio de sesión]
    C -- Sí --> E[Leer perfil actual]
    E --> F{Operación solo lectura?}
    F -- Sí --> G[Mostrar perfil, direcciones y favoritos]
    F -- No --> H{Edita una dirección?}
    H -- Sí --> I[Validar propiedad y guardar por CRUD de direcciones]
    H -- No --> J[Edición general del perfil pendiente]
    D --> Z((Fin))
    G --> Z
    I --> Z
    J --> Z
```

### Proceso

```mermaid
flowchart LR
    A[Cliente consulta o edita datos] --> B[Web manda token y cambios]
    B --> C[Django verifica cuenta]
    C --> D[(Leer cuenta)]
    D --> E[Responder perfil básico]
    B --> F[Validar y persistir direcciones/favoritos]
    F --> D
    B -. perfil y preferencias pendientes .-> G[Completar CRUD de perfil]
```

## 6. Autenticación y registro

Rutas: `/auth/login`, `/auth/forgot-password`, `/auth/reset`.
Estado: email/contraseña y registro demo están implementados. Google requiere
`GOOGLE_CLIENT_ID`; OTP, recuperación de contraseña, Apple y revocación de
sesión están **pendientes**.

### Secuencia

```mermaid
sequenceDiagram
    actor Cliente
    participant Web
    participant API as Django GraphQL
    participant DB as PostgreSQL
    participant Google
    Cliente->>Web: Ingresa email y contraseña
    Web->>API: login
    API->>DB: Verificar hash y estado [ACTUAL]
    DB-->>API: Cuenta cliente
    API-->>Web: Token firmado y perfil [ACTUAL]
    opt Google con Client ID configurado
        Web->>Google: Obtener ID token
        Google-->>Web: ID token
        Web->>API: login(type=google, idToken)
        API->>Google: Verificar firma, audiencia y vigencia [ACTUAL]
        API->>DB: Crear o actualizar DemoAccount
    end
    Note over Web,API: OTP, Apple, refresh y logout [PENDIENTE]
```

### Actividad

```mermaid
flowchart TD
    A((Inicio)) --> B[Elegir email/contraseña o Google]
    B --> C{Email/contraseña?}
    C -- Sí --> D[Validar formato y contraseña]
    D --> E[Buscar cuenta activa y verificar hash]
    C -- No, Google --> F{Client ID configurado?}
    F -- No --> G[Devolver SOCIAL_LOGIN_NOT_CONFIGURED]
    F -- Sí --> H[Verificar ID token con Google]
    E --> I{Autenticación correcta?}
    H --> I
    I -- No --> J[Devolver error seguro]
    I -- Sí --> K[Emitir token y abrir sesión]
    K --> Z((Fin))
    G --> Z
    J --> Z
```

### Proceso

```mermaid
flowchart LR
    A[Cliente entrega credenciales] --> B[Web envía GraphQL]
    B --> C[Django valida entrada]
    C --> D[(DemoAccount y hash)]
    D --> E[Emitir token firmado]
    E --> F[Web guarda sesión]
    G[OTP y recuperación de contraseña] -. pendiente .-> C
    H[Revocar/renovar sesión] -. pendiente .-> C
```

## 7. Pagos

Rutas: `/stripe/success`, `/stripe/cancel`, `/stripe/pending`.
Estado: pagos electrónicos y webhooks siguen pendientes. El checkout sí permite
crear pedidos COD persistentes; no procesa un cobro electrónico.

### Secuencia

```mermaid
sequenceDiagram
    actor Cliente
    participant Web
    participant API as Django GraphQL
    participant PSP as Stripe/PayPal
    participant DB as PostgreSQL
    Cliente->>Web: Confirma pedido
    alt Pago contra entrega (COD)
        Web->>API: placeOrder [ACTUAL]
        API->>DB: Guardar pedido con pago contra entrega
        API-->>Web: Pedido creado
    else Pago electrónico
        Web->>API: Solicitar intento de pago [PENDIENTE]
        API->>PSP: Crear intento con importe validado [PENDIENTE]
        PSP-->>API: Resultado
        PSP->>API: Webhook firmado [PENDIENTE]
        API->>DB: Verificar evento y registrar pago [PENDIENTE]
        API-->>Web: Estado verificado [PENDIENTE]
    end
```

### Actividad

```mermaid
flowchart TD
    A((Inicio)) --> B[Cliente confirma pedido]
    B --> C{Método contra entrega?}
    C -- Sí --> D[Guardar pedido COD en CRC]
    D --> E[Devolver confirmación]
    C -- No --> F[Flujo de pago electrónico pendiente]
    F --> Z((Fin))
    E --> Z
```

### Proceso

```mermaid
flowchart LR
    A[Cliente confirma pedido] --> B{COD?}
    B -- Sí --> C[placeOrder persiste pedido e items]
    C --> D[Web muestra confirmación]
    B -- No --> E[Flujo de pago online y webhook pendientes]
```

## 8. Historial, pedidos y seguimiento

Rutas: `/profile/order-history`, `/order/[id]/tracking`.
Estado: historial, detalle y seguimiento de pedidos COD persistentes están
implementados en GraphQL. La ubicación del repartidor y las actualizaciones en
vivo siguen pendientes; la operación diaria del negocio/repartidor se gestiona
en el portal REST, no en los paneles tradicionales.

### Secuencia

```mermaid
sequenceDiagram
    actor Cliente
    participant Web
    participant API as Django GraphQL
    participant DB as PostgreSQL
    participant Repartidor
    Cliente->>Web: Abre historial o seguimiento
    Web->>API: GetUsersActiveOrders / GetUsersPastOrders / detalle [ACTUAL]
    API->>DB: Leer pedidos propios y estados persistidos
    DB-->>API: Pedidos del cliente
    API-->>Web: Historial/detalle/seguimiento [ACTUAL]
    Repartidor-->>API: Ubicación en vivo [PENDIENTE]
    API-->>Web: Suscripción de tracking [PENDIENTE]
```

### Actividad

```mermaid
flowchart TD
    A((Inicio)) --> B[Cliente solicita historial o pedido]
    B --> C[Validar token y propiedad del pedido]
    C --> D{Pertenece al cliente?}
    D -- No --> E[Responder no autorizado/no encontrado]
    D -- Sí --> F[Leer estado, líneas e importes]
    F --> G{Está en curso?}
    G -- Sí --> H[Mostrar último estado persistido]
    G -- No --> I[Mostrar estado final e historial]
    H --> Z((Fin))
    I --> Z
    E --> Z
```

### Proceso

```mermaid
flowchart LR
    A[Cliente consulta pedido] --> B[Web solicita por token e ID]
    B --> C[Django autoriza propietario]
    C --> D[(Leer pedido COD e items persistidos)]
    D --> E[Web presenta historial y estado]
    F[Repartidor reporta eventos] -. pendiente .-> D
    D -. evento en vivo pendiente .-> E
```

## 9. Ayuda, reseñas y chat

Rutas: `/profile/customerTicket`, `/profile/getHelp`.
Estado: tickets, mensajes, chat y reseñas no tienen persistencia ni API local.

### Secuencia

```mermaid
sequenceDiagram
    actor Cliente
    participant Web
    participant API as Django GraphQL
    participant DB as PostgreSQL
    participant Soporte
    Cliente->>Web: Crea ticket, mensaje o reseña
    Web-->>API: CreateSupportTicket / ReviewOrder [PENDIENTE]
    API-->>DB: Guardar ticket o reseña [PENDIENTE]
    Soporte->>API: Responder o cambiar estado [PENDIENTE]
    API-->>DB: Guardar mensaje y estado [PENDIENTE]
    API-->>Web: Suscripción o consulta de mensajes [PENDIENTE]
    Web-->>Cliente: Mostrar conversación y resolución
```

### Actividad

```mermaid
flowchart TD
    A((Inicio)) --> B[Cliente elige ayuda o califica pedido]
    B --> C[Validar sesión y relación con pedido]
    C --> D{Solicitud válida?}
    D -- No --> E[Mostrar error]
    D -- Sí --> F[Guardar ticket/reseña]
    F --> G[Asignar cola de soporte]
    G --> H[Agente responde y actualiza estado]
    H --> I[Notificar al cliente]
    I --> Z((Fin))
    E --> Z
```

### Proceso

```mermaid
flowchart LR
    A[Cliente envía solicitud] --> B[Web manda GraphQL]
    B -. pendiente .-> C[Django valida permisos]
    C -. pendiente .-> D[(Ticket, Message o Review)]
    D -. pendiente .-> E[Agente atiende]
    E -. pendiente .-> F[Notificar y cerrar]
    F --> G[Cliente ve respuesta]
```

## 10. Vouchers, favoritos, wallet y membresía

Rutas: `/profile/favorites`, `/profile/vouchers`, `/profile/wallet`,
`/profile/membership`, `/profile/referral`.
Estado: no hay persistencia ni operaciones locales para estos módulos.

### Secuencia

```mermaid
sequenceDiagram
    actor Cliente
    participant Web
    participant API as Django GraphQL
    participant DB as PostgreSQL
    Cliente->>Web: Guarda favorito, canjea cupón o consulta saldo
    Web-->>API: ToggleFavorite / SingleVendorVouchers / GetAllUserCredits [PENDIENTE]
    API-->>DB: Validar reglas y registrar movimiento [PENDIENTE]
    DB-->>API: Saldo/beneficio actualizado [PENDIENTE]
    API-->>Web: Resultado persistido [PENDIENTE]
```

### Actividad

```mermaid
flowchart TD
    A((Inicio)) --> B[Cliente solicita beneficio]
    B --> C[Validar identidad, vigencia y límites]
    C --> D{Beneficio válido?}
    D -- No --> E[Informar motivo y no modificar saldo]
    D -- Sí --> F[Registrar movimiento con referencia única]
    F --> G[Actualizar wallet/favorito/membresía]
    G --> H[Devolver estado y saldo]
    H --> Z((Fin))
    E --> Z
```

### Proceso

```mermaid
flowchart LR
    A[Cliente utiliza beneficio] --> B[Web solicita operación]
    B -. pendiente .-> C[Django valida reglas]
    C -. pendiente .-> D[(Wallet, Voucher, Favorite o Subscription)]
    D -. pendiente .-> E[Registrar auditoría]
    E --> F[Web muestra estado actualizado]
```

## 11. Contenido informativo

Rutas: `/privacy`, `/terms`, `/rider`, `/forbidden`, `/not-found`.
Estado: términos y privacidad pueden leerse de configuración pública; el resto
es contenido de presentación/ruteo. No son un flujo de pedido.

### Secuencia

```mermaid
sequenceDiagram
    actor Visitante
    participant Web
    participant API as Django GraphQL
    Visitante->>Web: Abre términos o privacidad
    Web->>API: configuration / publicConfiguration [ACTUAL]
    API-->>Web: termsAndConditions y privacyPolicy
    Web-->>Visitante: Renderiza contenido
```

### Actividad

```mermaid
flowchart TD
    A((Inicio)) --> B[Visitante abre página informativa]
    B --> C{Contenido en configuración?}
    C -- Sí --> D[Mostrar contenido]
    C -- No --> E[Mostrar contenido estático o aviso]
    D --> Z((Fin))
    E --> Z
```

### Proceso

```mermaid
flowchart LR
    A[Administrador define texto] -. edición desde panel pendiente .-> B[(StoreConfiguration)]
    B --> C[Web obtiene configuración pública]
    C --> D[Visitante lee términos y privacidad]
```
