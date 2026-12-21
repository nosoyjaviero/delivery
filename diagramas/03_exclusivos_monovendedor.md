# Opción 3: módulos exclusivos del panel monovendedor

El panel monovendedor comparte los flujos administrativos de
[02_paneles_administracion.md](./02_paneles_administracion.md). Este documento
cubre los módulos adicionales de `/management/user-credits`,
`/admin/store/product-management/deals`, `/referral-wallet` y `/subscription`.
El alta del negocio y el catálogo usan las pantallas compartidas de vendedor,
tienda, categorías y productos; consulta
[RECORRIDO_NEGOCIO_PRODUCTOS.me](../RECORRIDO_NEGOCIO_PRODUCTOS.me). El modo
monovendedor presenta una única tienda, pero Django local tampoco implementa
las mutaciones de administración que guardan ese negocio y su catálogo.

## 1. Ofertas y precios de productos

Estado: Django tiene modelos `ProductDeal` y `ProductVariation`, y sirve ofertas
en la consulta de descubrimiento. Crear, editar, activar y eliminar ofertas
desde el panel aún no está implementado.

### Secuencia

```mermaid
sequenceDiagram
    actor Admin
    participant Panel
    participant API as Django GraphQL
    participant DB as PostgreSQL
    Admin->>Panel: Crea o edita una oferta
    Panel-->>API: CreateFoodDeal / UpdateFoodDeal [PENDIENTE]
    API-->>DB: Validar producto, variación, periodo y descuento [PENDIENTE]
    DB-->>API: Guardar ProductDeal [PENDIENTE]
    API-->>Panel: Oferta actualizada [PENDIENTE]
    Panel->>API: singleVendorDiscovery
    API->>DB: Leer ofertas activas [ACTUAL]
    API-->>Panel: Ofertas públicas
```

### Actividad

```mermaid
flowchart TD
    A((Inicio)) --> B[Seleccionar producto y variación]
    B --> C[Definir tipo, valor y sección de oferta]
    C --> D{Descuento y vigencia válidos?}
    D -- No --> E[Rechazar campos inválidos]
    D -- Sí --> F[Guardar/actualizar ProductDeal]
    F --> G[Invalidar caché y aumentar catalogVersion]
    G --> H[Publicar oferta en sección correspondiente]
    H --> Z((Fin))
    E --> Z
```

### Proceso

```mermaid
flowchart LR
    A[Admin configura oferta] --> B[Panel valida campos básicos]
    B -. mutación pendiente .-> C[Django valida acceso y reglas]
    C -. pendiente .-> D[(ProductDeal y ProductVariation)]
    D --> E[Descubrimiento lee solo ofertas activas]
    E --> F[Cliente ve precio vigente]
```

## 2. Créditos de usuarios

Rutas: `/management/user-credits`.
Estado: no existen modelo de crédito, movimientos, saldo ni mutaciones locales.

### Secuencia

```mermaid
sequenceDiagram
    actor Admin
    participant Panel
    participant API as Django GraphQL
    participant DB as PostgreSQL
    Admin->>Panel: Busca usuario y asigna crédito
    Panel-->>API: GetAllCreditsRecords / GiveUserCredits [PENDIENTE]
    API-->>DB: Validar cuenta, monto y motivo [PENDIENTE]
    DB-->>DB: Registrar movimiento inmutable [PENDIENTE]
    DB-->>API: Saldo nuevo [PENDIENTE]
    API-->>Panel: Confirmación y referencia [PENDIENTE]
```

### Actividad

```mermaid
flowchart TD
    A((Inicio)) --> B[Buscar usuario]
    B --> C[Elegir crédito/débito y escribir motivo]
    C --> D[Validar permiso y monto]
    D --> E{Autorizado?}
    E -- No --> F[Rechazar y auditar intento]
    E -- Sí --> G[Crear movimiento con clave idempotente]
    G --> H[Actualizar saldo en transacción]
    H --> I[Notificar usuario]
    I --> Z((Fin))
    F --> Z
```

### Proceso

```mermaid
flowchart LR
    A[Admin inicia ajuste] --> B[Panel manda usuario/monto/motivo]
    B -. pendiente .-> C[Django valida rol y límites]
    C -. pendiente .-> D[(CreditAccount y CreditLedger)]
    D -. pendiente .-> E[Notificación]
    E --> F[Panel y usuario ven el saldo]
```

## 3. Billetera de referidos

Rutas: `/referral-wallet`, `/profile/referral`.
Estado: no se emiten códigos, no se atribuyen referidos y no existe libro de
recompensas en Django.

### Secuencia

```mermaid
sequenceDiagram
    actor Cliente
    participant Web
    participant API as Django GraphQL
    participant DB as PostgreSQL
    participant Nuevo as Nuevo cliente
    Cliente->>Web: Solicita código de referido
    Web-->>API: GetMyReferralCode [PENDIENTE]
    API-->>DB: Crear/leer ReferralCode [PENDIENTE]
    DB-->>API: Código único [PENDIENTE]
    Cliente->>Nuevo: Comparte código
    Nuevo->>Web: Registra cuenta usando código
    Web-->>API: createUser + referralCode [PENDIENTE]
    API-->>DB: Registrar atribución y recompensa elegible [PENDIENTE]
```

### Actividad

```mermaid
flowchart TD
    A((Inicio)) --> B[Generar o consultar código único]
    B --> C[Compartir código]
    C --> D[Alta de nuevo cliente]
    D --> E{Cumple regla anti-abuso y primera compra?}
    E -- No --> F[Guardar atribución sin pagar recompensa]
    E -- Sí --> G[Registrar recompensa para ambas cuentas]
    G --> H[Actualizar ledger sin duplicar transacción]
    F --> Z((Fin))
    H --> Z
```

### Proceso

```mermaid
flowchart LR
    A[Cliente invita] --> B[Web presenta código]
    B -. generación pendiente .-> C[(ReferralCode)]
    D[Nuevo cliente registra código] --> E[Django verifica elegibilidad]
    E -. pendiente .-> F[(Referral y RewardLedger)]
    F -. pendiente .-> G[Wallet refleja recompensa]
```

## 4. Planes y suscripciones

Rutas: `/subscription`, `/profile/membership`.
Estado: el frontend solicita planes y operaciones de suscripción; Django no
tiene modelos, catálogo de planes, cobros recurrentes ni cancelaciones.

### Secuencia

```mermaid
sequenceDiagram
    actor Cliente
    participant Web
    participant API as Django GraphQL
    participant Pago as Stripe/PayPal
    participant DB as PostgreSQL
    Cliente->>Web: Consulta planes
    Web-->>API: GetAllSubscriptionPlans [PENDIENTE]
    API-->>DB: Leer Plan activo [PENDIENTE]
    DB-->>API: Planes [PENDIENTE]
    Cliente->>Web: Elige plan
    Web-->>API: CreateSubscription [PENDIENTE]
    API-->>Pago: Crear suscripción/checkout [PENDIENTE]
    Pago-->>API: Webhook firmado [PENDIENTE]
    API-->>DB: Activar Subscription tras confirmar pago [PENDIENTE]
```

### Actividad

```mermaid
flowchart TD
    A((Inicio)) --> B[Mostrar planes vigentes]
    B --> C[Cliente selecciona plan]
    C --> D[Validar elegibilidad y moneda]
    D --> E[Crear sesión con proveedor]
    E --> F{Pago confirmado por webhook?}
    F -- No --> G[Dejar pendiente o marcar fallo]
    F -- Sí --> H[Activar periodo y guardar referencia]
    H --> I[Renovar según ciclo]
    I --> J{Cancelación o fallo de cobro?}
    J -- No --> I
    J -- Sí --> K[Aplicar regla y notificar]
    G --> Z((Fin))
    K --> Z
```

### Proceso

```mermaid
flowchart LR
    A[Cliente elige plan] --> B[Web solicita alta]
    B -. pendiente .-> C[Django valida cuenta y plan]
    C -. pendiente .-> D[Proveedor recurrente]
    D -. webhook pendiente .-> E[(Subscription y PaymentLedger)]
    E --> F[Web muestra estado]
    G[Cliente cancela] -. operación pendiente .-> C
```
