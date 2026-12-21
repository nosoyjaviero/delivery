# Opciones 2 y 3: paneles administrativos

Estos módulos son comunes al panel multivendedor y al monovendedor. Las rutas
correspondientes están en las secciones 2 y 3 de
[RUTAS_Y_MODULOS.md](../RUTAS_Y_MODULOS.md). El panel monovendedor comparte los
flujos de administración; sus funciones exclusivas están en
[03_exclusivos_monovendedor.md](./03_exclusivos_monovendedor.md).

El panel superadministrador incluye `/general/taxi`, conectado al esquema
GraphQL para administrar configuración, tarifas, lugares, tramos, taxistas,
tipos de vehículo y solicitudes de alta de prueba. El flujo y sus límites están
en [09_taxi.md](./09_taxi.md); no confundir este módulo con el CRUD general de
pedidos y repartidores, que aún tiene operaciones pendientes.

## 1. Autenticación, sesión y permisos

Rutas: `/authentication/*`, `/admin`.
Estado: login demo de administrador y consulta `ownerSession` implementados;
refresh, logout, permisos por recurso y sesiones administrativas reales faltan.

### Secuencia

```mermaid
sequenceDiagram
    actor Admin
    participant Panel
    participant API as Django GraphQL
    participant DB as PostgreSQL
    Admin->>Panel: Envía email y contraseña
    Panel->>API: ownerLogin
    API->>DB: Busca cuenta ADMIN y verifica hash [ACTUAL]
    DB-->>API: DemoAccount
    API-->>Panel: Token y permissions=[] [PARCIAL]
    Panel->>API: ownerSession con token
    API->>DB: Verifica firma, edad y cuenta activa [ACTUAL]
    Note over Panel,API: RefreshToken, OwnerLogout y RBAC [PENDIENTE]
```

### Actividad

```mermaid
flowchart TD
    A((Inicio)) --> B[Ingresar credenciales]
    B --> C[Validar cuenta y hash]
    C --> D{Cuenta admin activa?}
    D -- No --> E[Rechazar acceso]
    D -- Sí --> F[Emitir token]
    F --> G[Consultar sesión]
    G --> H{Permisos por rol/recurso?}
    H -- No, estado actual --> I[No hay autorización granular]
    H -- Sí, objetivo --> J[Habilitar solo módulos autorizados]
    E --> Z((Fin))
    I --> Z
    J --> Z
```

### Proceso

```mermaid
flowchart LR
    A[Admin se autentica] --> B[Panel manda ownerLogin]
    B --> C[Django verifica demo account]
    C --> D[(PostgreSQL)]
    D --> E[Panel recibe token]
    E -. permisos pendientes .-> F[Middleware/servicio RBAC]
    F -. pendiente .-> G[Autorizar cada acción por rol y tienda]
```

## 2. Inicio y dashboards de plataforma

Rutas: `/home`, `/admin/vendor/dashboard`, `/admin/store/dashboard`.
Estado: consultas `GetDashboard*` del panel no están implementadas; el backend
no produce métricas reales de pedidos, ventas, usuarios ni crecimiento.

### Secuencia

```mermaid
sequenceDiagram
    actor Admin
    participant Panel
    participant API as Django GraphQL
    participant DB as PostgreSQL
    Admin->>Panel: Abre dashboard y rango de fechas
    Panel-->>API: GetDashboardOrdersByType / GetDashboardSalesByType [PENDIENTE]
    API-->>DB: Agregar pedidos, ventas y usuarios [PENDIENTE]
    DB-->>API: Métricas filtradas [PENDIENTE]
    API-->>Panel: Series, tarjetas y desglose [PENDIENTE]
    Panel-->>Admin: Renderizar gráficas
```

### Actividad

```mermaid
flowchart TD
    A((Inicio)) --> B[Seleccionar panel, tienda y periodo]
    B --> C[Validar alcance autorizado]
    C --> D[Consultar órdenes y transacciones]
    D --> E[Agregar métricas por intervalo]
    E --> F{Hay datos?}
    F -- Sí --> G[Devolver tarjetas y series]
    F -- No --> H[Devolver ceros y estado sin datos]
    G --> Z((Fin))
    H --> Z
```

### Proceso

```mermaid
flowchart LR
    A[Admin solicita periodo] --> B[Panel consulta GraphQL]
    B -. pendiente .-> C[Django valida alcance y fechas]
    C -. pendiente .-> D[(Orders y Ledger)]
    D -. pendiente .-> E[Servicio de agregación]
    E --> F[Panel presenta métricas]
```

## 3. Vendedores y tiendas

Rutas: `/general/vendors`, `/general/stores`, `/admin/vendor/stores`,
`/admin/store/profile`. Desde superadministración, `/general/vendors` muestra
los formularios para vendedor y tienda; el vendedor también puede usar
`/admin/vendor/stores` y el botón **Add Store**. El alta de tienda se divide en
detalles, ubicación y horarios.
Estado: las pantallas y mutaciones cliente existen; Django local tiene el
modelo `Restaurant` y login demo de tienda, pero no expone el CRUD de
vendors/restaurants ni la asignación segura de propietario. No afirmar que una
tienda fue creada hasta confirmar que la mutación respondió correctamente.

El recorrido paso a paso para operar desde la interfaz está en
[RECORRIDO_NEGOCIO_PRODUCTOS.me](../RECORRIDO_NEGOCIO_PRODUCTOS.me).

### Secuencia

```mermaid
sequenceDiagram
    actor Admin
    participant Panel
    participant API as Django GraphQL
    participant DB as PostgreSQL
    Admin->>Panel: Crea o edita vendedor/tienda
    Panel-->>API: CreateVendor / CreateRestaurant [PENDIENTE]
    API-->>DB: Validar duplicados y permisos [PENDIENTE]
    DB-->>API: Guardar propietario, tienda y modo [PENDIENTE]
    API-->>Panel: Entidad creada y permisos [PENDIENTE]
    Panel-->>Admin: Mostrar resultado
```

### Actividad

```mermaid
flowchart TD
    A((Inicio)) --> B[Elegir crear, editar o desactivar]
    B --> C[Validar campos e identidad del propietario]
    C --> D{Tiene permiso y datos únicos?}
    D -- No --> E[Devolver errores sin guardar]
    D -- Sí --> F[Guardar vendor y restaurant en transacción]
    F --> G[Registrar cambios de auditoría]
    G --> H[Actualizar listado del panel]
    H --> Z((Fin))
    E --> Z
```

### Proceso

```mermaid
flowchart LR
    A[Admin administra vendedor] --> B[Panel envía formulario]
    B -. CRUD pendiente .-> C[Django autoriza rol]
    C -. pendiente .-> D[(Vendor y Restaurant)]
    D -. pendiente .-> E[Auditoría]
    E --> F[Panel refresca listado]
```

## 4. Usuarios, personal y repartidores

Rutas: `/general/users`, `/general/users/user-detail/[id]`,
`/general/staff`, `/general/riders`, `/general/riders/[id]`.
Estado: hay cuentas demo CUSTOMER/STORE/RIDER/ADMIN; no hay CRUD de usuarios,
staff, perfiles de rider, permisos ni estados administrativos.

### Secuencia

```mermaid
sequenceDiagram
    actor Admin
    participant Panel
    participant API as Django GraphQL
    participant DB as PostgreSQL
    Admin->>Panel: Busca o modifica usuario
    Panel-->>API: UsersPaginated / CreateStaff / CreateRider [PENDIENTE]
    API-->>DB: Filtrar o guardar identidad y estado [PENDIENTE]
    DB-->>API: Cuenta y relaciones [PENDIENTE]
    API-->>Panel: Listado paginado [PENDIENTE]
```

### Actividad

```mermaid
flowchart TD
    A((Inicio)) --> B[Buscar, invitar o editar usuario]
    B --> C[Validar rol, tienda y datos]
    C --> D{Acción permitida?}
    D -- No --> E[Rechazar y auditar intento]
    D -- Sí --> F[Guardar cuenta y permisos]
    F --> G{Es rider nuevo o actualizado?}
    G -- Sí --> H[Definir disponibilidad y zona]
    G -- No --> I[Actualizar lista]
    H --> I
    I --> Z((Fin))
    E --> Z
```

### Proceso

```mermaid
flowchart LR
    A[Admin selecciona cuenta] --> B[Panel envía filtros/cambios]
    B -. pendiente .-> C[API aplica autorización]
    C -. pendiente .-> D[(Account, Staff, Rider)]
    D -. pendiente .-> E[Registrar permisos y auditoría]
    E --> F[Panel muestra el estado actualizado]
```

## 5. Gestión de productos y categorías

Rutas: `/admin/store/product-management/category` (categorías y
subcategorías), `/food` (productos y variaciones), `/options` y `/add-ons`
(opciones y extras), todas bajo `/admin/store/product-management/`.
Estado: el panel cuenta con formularios y operaciones cliente para crear y
editar categorías/productos; los modelos de categorías, productos,
variaciones y ofertas existen en Django. Sin embargo, las mutaciones
administrativas para crearlos, editarlos o borrarlos no están en el esquema
Django local.

Orden de uso en el panel: crear categoría, crear producto y variaciones, y
asociar opciones/complementos. El inventario de pantallas no equivale a
persistencia: verificar tanto la respuesta de la mutación como la consulta del
catálogo público. Véase
[RECORRIDO_NEGOCIO_PRODUCTOS.me](../RECORRIDO_NEGOCIO_PRODUCTOS.me).

### Secuencia

```mermaid
sequenceDiagram
    actor Tienda
    participant Panel
    participant API as Django GraphQL
    participant DB as PostgreSQL
    Tienda->>Panel: Edita categoría, producto o precio
    Panel-->>API: CreateFood / EditFood / CreateCategory [PENDIENTE]
    API-->>DB: Validar propiedad, variación y disponibilidad [PENDIENTE]
    DB-->>API: Guardar cambios [PENDIENTE]
    API-->>Panel: Entidad y versión de catálogo [PENDIENTE]
    Panel-->>Tienda: Mostrar confirmación
```

### Actividad

```mermaid
flowchart TD
    A((Inicio)) --> B[Elegir categoría/producto]
    B --> C[Validar acceso a la tienda]
    C --> D[Validar precio, variaciones y complementos]
    D --> E{Datos válidos?}
    E -- No --> F[Devolver errores de formulario]
    E -- Sí --> G[Guardar en transacción]
    G --> H[Incrementar catalogVersion e invalidar caché]
    H --> I[Actualizar catálogo público]
    I --> Z((Fin))
    F --> Z
```

### Proceso

```mermaid
flowchart LR
    A[Tienda modifica producto] --> B[Panel envía datos]
    B -. mutaciones pendientes .-> C[Django valida rol y relación]
    C -. pendiente .-> D[(Category, Product, Variation, Addon)]
    D -. pendiente .-> E[Invalidar caché y publicar versión]
    E --> F[Web de pedidos consulta catálogo]
```

## 6. Gestión de pedidos

Rutas: `/management/orders`, `/admin/store/orders`.
Estado: no hay modelo de pedido ni queries/mutations de pedidos en Django.

### Secuencia

```mermaid
sequenceDiagram
    actor Operador
    participant Panel
    participant API as Django GraphQL
    participant DB as PostgreSQL
    Operador->>Panel: Filtra pedidos
    Panel-->>API: allOrdersPaginated / ordersByRestId [PENDIENTE]
    API-->>DB: Buscar por tienda, estado y fecha [PENDIENTE]
    DB-->>API: Pedidos paginados [PENDIENTE]
    Operador->>Panel: Cambia estado
    Panel-->>API: UpdateStatus [PENDIENTE]
    API-->>DB: Validar transición y guardar evento [PENDIENTE]
```

### Actividad

```mermaid
flowchart TD
    A((Inicio)) --> B[Seleccionar tienda, fecha y estado]
    B --> C[Cargar pedidos paginados]
    C --> D{Pedido existe y está en alcance?}
    D -- No --> E[No revelar datos de otra tienda]
    D -- Sí --> F[Elegir transición de estado]
    F --> G{Transición permitida?}
    G -- No --> H[Rechazar y conservar estado]
    G -- Sí --> I[Guardar estado y evento]
    I --> J[Notificar cliente/rider]
    J --> Z((Fin))
    E --> Z
    H --> Z
```

### Proceso

```mermaid
flowchart LR
    A[Cliente crea pedido] -. creación pendiente .-> B[(Order)]
    B -. pendiente .-> C[Panel lista y filtra]
    C --> D[Operador cambia estado]
    D -. pendiente .-> E[API valida transición]
    E -. pendiente .-> B
    B -. evento pendiente .-> F[Cliente y tienda reciben actualización]
```

## 7. Configuración de tienda, horarios y entrega

Rutas: `/admin/store/general`, `/location`, `/payment`, `/timing`.
Estado: `StoreConfiguration` se puede leer; no hay mutaciones de configuración,
horario, ubicación, datos bancarios o entrega.

### Secuencia

```mermaid
sequenceDiagram
    actor Tienda
    participant Panel
    participant API as Django GraphQL
    participant DB as PostgreSQL
    Tienda->>Panel: Cambia horario, ubicación o tarifa
    Panel-->>API: UpdateTimings / UpdateDeliveryOptions [PENDIENTE]
    API-->>DB: Validar permisos y formato [PENDIENTE]
    DB-->>API: Guardar configuración [PENDIENTE]
    API-->>Panel: Configuración actualizada [PENDIENTE]
    Panel-->>Tienda: Refrescar valores
```

### Actividad

```mermaid
flowchart TD
    A((Inicio)) --> B[Editar configuración de tienda]
    B --> C[Validar horario, coordenadas y tarifas]
    C --> D{Datos válidos?}
    D -- No --> E[Señalar campos inválidos]
    D -- Sí --> F[Guardar cambios y autor de edición]
    F --> G[Invalidar configuración en caché]
    G --> H[Web recalcula disponibilidad]
    H --> Z((Fin))
    E --> Z
```

### Proceso

```mermaid
flowchart LR
    A[Tienda edita ajustes] --> B[Panel envía cambios]
    B -. mutación pendiente .-> C[Django autoriza tienda]
    C -. pendiente .-> D[(StoreConfiguration/Restaurant)]
    D -. pendiente .-> E[Publicar cambios de disponibilidad]
    E --> F[Web/cliente lee ajustes]
```

## 8. Zonas de servicio

Rutas: `/zone`, `/admin/store/general/location`.
Estado: el modelo `DeliveryZone` y la consulta `zones` existen; CRUD y validación
geográfica de direcciones aún no existen.

### Secuencia

```mermaid
sequenceDiagram
    actor Admin
    participant Panel
    participant API as Django GraphQL
    participant DB as PostgreSQL
    Admin->>Panel: Consulta zonas
    Panel->>API: zones [ACTUAL]
    API->>DB: Leer DeliveryZone
    DB-->>API: Zonas
    API-->>Panel: Lista de zonas
    Admin->>Panel: Crea/edita zona
    Panel-->>API: CreateZone / EditZone [PENDIENTE]
```

### Actividad

```mermaid
flowchart TD
    A((Inicio)) --> B[Leer zonas existentes]
    B --> C{Solo consulta?}
    C -- Sí --> D[Mostrar zonas]
    C -- No --> E[Validar polígono y límites]
    E --> F{Geometría válida?}
    F -- No --> G[Rechazar zona]
    F -- Sí --> H[Crear/editar/desactivar zona]
    H --> I[Validar dirección contra polígono en checkout]
    D --> Z((Fin))
    G --> Z
    I --> Z
```

### Proceso

```mermaid
flowchart LR
    A[Admin consulta zonas] --> B[Django devuelve DeliveryZone actual]
    C[Admin define polígono] -. CRUD pendiente .-> D[Django valida geometría]
    D -. pendiente .-> E[(Guardar zona versionada)]
    E -. pendiente .-> F[Checkout comprueba cobertura]
```

## 9. Despacho y asignación de repartidores

Rutas: `/dispatch`, `/general/riders`.
Estado: no existe asignación de rider a pedido, disponibilidad operativa ni
servicio de ubicación en vivo.

### Secuencia

```mermaid
sequenceDiagram
    actor Despachador
    participant Panel
    participant API as Django GraphQL
    participant DB as PostgreSQL
    participant Rider as App repartidor
    Despachador->>Panel: Abre cola de pedidos
    Panel-->>API: GetActiveOrders / RidersByZone [PENDIENTE]
    API-->>DB: Consultar pedidos, zona y riders disponibles [PENDIENTE]
    DB-->>API: Candidatos [PENDIENTE]
    Despachador->>Panel: Asigna rider
    Panel-->>API: AssignRider [PENDIENTE]
    API-->>Rider: Enviar asignación y esperar aceptación [PENDIENTE]
```

### Actividad

```mermaid
flowchart TD
    A((Inicio)) --> B[Detectar pedido listo]
    B --> C[Buscar riders activos de la zona]
    C --> D{Hay rider elegible?}
    D -- No --> E[Dejar en cola y alertar despachador]
    D -- Sí --> F[Asignar y enviar oferta]
    F --> G{Rider acepta?}
    G -- No --> C
    G -- Sí --> H[Registrar aceptación y ETA]
    H --> I[Seguir ubicación hasta entrega]
    I --> Z((Fin))
    E --> Z
```

### Proceso

```mermaid
flowchart LR
    A[Pedido listo] --> B[Panel de despacho]
    B -. consulta pendiente .-> C[Django filtra riders y zonas]
    C -. pendiente .-> D[(Assignment y RiderLocation)]
    D -. pendiente .-> E[App rider acepta y actualiza ubicación]
    E -. evento pendiente .-> F[Panel y cliente siguen entrega]
```

## 10. Promociones y configuración de plataforma

Rutas: `/management/banners`, `/coupons`, `/cuisines`, `/shop-types`,
`/tippings`, `/commission-rates`, `/configurations`.
Estado: hay modelos de banners, cuisines, shop types y deals; hay lecturas de
parte del catálogo, pero no CRUD, cupones, tips ni configuración administrativa
persistente mediante GraphQL.

### Secuencia

```mermaid
sequenceDiagram
    actor Admin
    participant Panel
    participant API as Django GraphQL
    participant DB as PostgreSQL
    Admin->>Panel: Crea banner/cupón/tipo o regla
    Panel-->>API: CreateBanner / CreateCoupon / CreateShopType [PENDIENTE]
    API-->>DB: Validar fechas, alcance y reglas [PENDIENTE]
    DB-->>API: Guardar entidad [PENDIENTE]
    API-->>Panel: Entidad publicada [PENDIENTE]
    Panel-->>Admin: Mostrar confirmación
```

### Actividad

```mermaid
flowchart TD
    A((Inicio)) --> B[Elegir tipo de configuración]
    B --> C[Validar rol y datos]
    C --> D{Hay reglas contradictorias?}
    D -- Sí --> E[Rechazar con errores]
    D -- No --> F[Guardar versión]
    F --> G{Es dato público?}
    G -- Sí --> H[Invalidar caché de catálogo]
    G -- No --> I[Aplicar regla a la operación]
    H --> Z((Fin))
    I --> Z
    E --> Z
```

### Proceso

```mermaid
flowchart LR
    A[Admin define promoción/regla] --> B[Panel envía cambios]
    B -. CRUD pendiente .-> C[Django valida y autoriza]
    C -. pendiente .-> D[(Banner, Coupon, ShopType, Config)]
    D -. pendiente .-> E[Publicar en catálogo o checkout]
    E --> F[Cliente ve la regla aplicable]
```

## 11. Soporte y notificaciones

Rutas: `/customerSupport`, `/management/notifications`.
Estado: no hay tickets, mensajes, notificaciones ni envío de email/SMS/push
implementados en el backend local.

### Secuencia

```mermaid
sequenceDiagram
    actor Agente
    participant Panel
    participant API as Django GraphQL
    participant DB as PostgreSQL
    participant Proveedor as Email/SMS/Push
    Agente->>Panel: Responde ticket o envía aviso
    Panel-->>API: UpdateSupportTicketStatus / SendNotificationUser [PENDIENTE]
    API-->>DB: Guardar mensaje, estado y destinatarios [PENDIENTE]
    API-->>Proveedor: Enviar aviso [PENDIENTE]
    Proveedor-->>API: Resultado de entrega [PENDIENTE]
    API-->>Panel: Estado y errores [PENDIENTE]
```

### Actividad

```mermaid
flowchart TD
    A((Inicio)) --> B[Agente selecciona ticket o audiencia]
    B --> C[Validar permiso y destinatarios]
    C --> D{Contenido autorizado?}
    D -- No --> E[Rechazar y registrar intento]
    D -- Sí --> F[Guardar mensaje/notificación]
    F --> G[Encolar entrega]
    G --> H{Proveedor entregó?}
    H -- Sí --> I[Marcar entregado]
    H -- No --> J[Reintentar o marcar fallo]
    I --> Z((Fin))
    J --> Z
    E --> Z
```

### Proceso

```mermaid
flowchart LR
    A[Agente crea respuesta] --> B[Panel manda comando]
    B -. pendiente .-> C[Django valida autorización]
    C -. pendiente .-> D[(Ticket y Notification)]
    D -. pendiente .-> E[Cola y proveedor externo]
    E --> F[Panel muestra entrega]
```

## 12. Finanzas y retiros

Rutas: `/wallet/earnings`, `/wallet/transaction-history`,
`/wallet/withdraw-requests`, `/admin/store/wallets/*`.
Estado: no hay libro contable, saldos, comisiones, retiros ni liquidaciones en
el backend local.

### Secuencia

```mermaid
sequenceDiagram
    actor Tienda
    participant Panel
    participant API as Django GraphQL
    participant DB as PostgreSQL
    Tienda->>Panel: Consulta ganancias o pide retiro
    Panel-->>API: GetEarning / CreateWithdrawRequest [PENDIENTE]
    API-->>DB: Leer movimientos y validar saldo [PENDIENTE]
    DB-->>API: Balance disponible [PENDIENTE]
    API-->>DB: Registrar solicitud de retiro [PENDIENTE]
    API-->>Panel: Saldo y estado [PENDIENTE]
```

### Actividad

```mermaid
flowchart TD
    A((Inicio)) --> B[Calcular ventas menos comisión, reembolsos y ajustes]
    B --> C[Mostrar ledger con periodo]
    C --> D{Solicita retiro?}
    D -- No --> Z((Fin))
    D -- Sí --> E[Validar saldo, identidad y datos de pago]
    E --> F{Saldo suficiente y datos válidos?}
    F -- No --> G[Rechazar solicitud]
    F -- Sí --> H[Crear retiro pendiente de aprobación]
    H --> I[Operador aprueba/rechaza y se registra movimiento]
    G --> Z
    I --> Z
```

### Proceso

```mermaid
flowchart LR
    A[Pedido pagado] -. ledger pendiente .-> B[(Libro contable)]
    B -. pendiente .-> C[Panel consulta liquidación]
    C --> D[Tienda solicita retiro]
    D -. pendiente .-> E[Admin revisa y aprueba]
    E -. pendiente .-> B
    B --> F[Panel presenta saldo auditado]
```

## 13. Auditoría, idioma y ajustes generales

Rutas: `/audit-logs`, `/language`, `/settings`.
Estado: el backend local no tiene modelo/consulta de auditoría ni persistencia
de idiomas; los ajustes de `StoreConfiguration` son de solo lectura.

### Secuencia

```mermaid
sequenceDiagram
    actor Admin
    participant Panel
    participant API as Django GraphQL
    participant DB as PostgreSQL
    Admin->>Panel: Abre auditoría o cambia ajustes
    Panel-->>API: AuditLogs / SAVE_APP_CONFIGURATION [PENDIENTE]
    API-->>DB: Consultar eventos o guardar configuración [PENDIENTE]
    DB-->>API: Resultado [PENDIENTE]
    API-->>Panel: Datos paginados y filtrados [PENDIENTE]
```

### Actividad

```mermaid
flowchart TD
    A((Inicio)) --> B[Elegir auditoría, idioma o ajuste]
    B --> C[Validar permiso y alcance]
    C --> D{Consulta o escritura?}
    D -- Consulta --> E[Filtrar eventos por actor/fecha/entidad]
    D -- Escritura --> F[Validar valor y guardar versión]
    E --> G[Devolver resultado paginado]
    F --> H[Registrar quién cambió qué y cuándo]
    H --> I[Invalidar configuración afectada]
    G --> Z((Fin))
    I --> Z
```

### Proceso

```mermaid
flowchart LR
    A[Admin consulta o cambia ajuste] --> B[Panel llama API]
    B -. pendiente .-> C[Django valida permisos]
    C -. pendiente .-> D[(Configuration y AuditLog)]
    D -. pendiente .-> E[Auditoría inmutable]
    E --> F[Panel confirma o presenta historial]
```
