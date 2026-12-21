# Auditoría de lo que falta en el backend

Actualizado el 19 de diciembre de 2026 contra el código de `backend/` y los
flujos web y del portal de `Iniciar-Enatega.bat`.

## Resumen

El backend Django actual es un MVP con autenticación local, direcciones y
favoritos de cliente, checkout COD persistente monovendedor/multivendedor y un
portal independiente de negocios con API REST para productos, ofertas, pedidos
y repartidores. Además, incluye un módulo persistente de taxi con cotización,
despacho secuencial a conductores, ciclo de viaje y configuración desde el
panel administrativo. También expone tipo de cambio de Hacienda, conversión
inicial del catálogo a CRC, rutas/geocodificación y notificaciones push
operativas para la app móvil de negocio. **No es todavía el backend completo de Enatega**:
pagos en línea, cupones, complementos, suscripciones en vivo, seguimiento y ETA
de pedidos de reparto integrados entre todos los clientes, y gran parte de los
formularios del panel administrativo aún requieren integración.

Los flujos paso a paso por módulo, incluyendo los que aún no tienen API, están
en [diagramas/](./diagramas/README.md), incluido el módulo Taxi en
[09_taxi.md](./diagramas/09_taxi.md).

El recorrido desde el formulario del panel hasta categorías y productos está
en [RECORRIDO_NEGOCIO_PRODUCTOS.me](./RECORRIDO_NEGOCIO_PRODUCTOS.me).

La API local está en `/graphql` y `/graphql/`. Las funciones del portal están en
`/api/portal/`; mapas en `/api/maps/`; tipo de cambio en `/api/exchange-rate`.
El editor visual tiene endpoints `/api/visual-editor/`. Aún no hay servidor
GraphQL de suscripciones ni webhook de pagos; los viajes de taxi requieren
efectivo y rechazan pagos online.

El portal se inicia desde la opción `K` de `Iniciar-Enatega.bat`:
`http://localhost:3004` en local, o mediante el enlace temporal de Cloudflare.
Permite registrar negocios con email/contraseña y, si se configura OAuth,
iniciar sesión con Google en una cuenta existente.

La app móvil de negocio comparte el login/órdenes del portal REST y ofrece
actualización de estado, asignación automática, alertas push y presentación de
montos CRC/USD. No equivale al flujo completo de las apps tradicionales de
tienda/repartidor ni a pagos en línea.

### Avance de implementación: direcciones y favoritos de cliente

Se añadió el modelo persistente `CustomerAddress` y las mutaciones
`createAddress`, `editAddress`, `deleteAddress` y `selectAddress`. El perfil y
las respuestas de login ahora incluyen las direcciones guardadas. La API valida
coordenadas geográficas, UUID, longitudes de campos, sesión de cliente y
propiedad; al crear selecciona la primera dirección, mantiene una selección por
cliente y al borrar la seleccionada elige otra existente.

La tabla de direcciones persiste etiqueta, texto, señas y coordenadas; no se
reemplaza una dirección escrita por el resultado del geocodificador. Los
pedidos históricos cuya dirección sea solo un par de coordenadas deben
confirmarse con el cliente antes de despacharlos.

## Lo que sí está implementado

### Autenticación local

Se persisten cuentas de demostración en `DemoAccount`; las contraseñas se
guardan con hash. Hay login de cliente, tienda, repartidor y administrador
demo, registro de cliente con email/contraseña, consulta de existencia de email
y teléfono, y lectura de la sesión de cliente y administrador.

Google Login verifica un ID token si se configura `GOOGLE_CLIENT_ID`. El login
de clientes puede crear cuentas; el portal acepta Google solo para una cuenta
de negocio ya registrada. Sin ese Client ID no está habilitado. Los códigos de
email/SMS no se envían ni se verifican; Apple Login tampoco está implementado.
El refresh token se incluye en la respuesta de login, pero no existe una
mutación para renovarlo ni cerrar sesión. El campo `permissions` de la sesión
está vacío. Las consultas
administrativas `users`, `user` y `usersPaginated` ahora requieren token válido
con rol `ADMIN`; anónimos y clientes se rechazan. Las demás operaciones
administrativas aún requieren autorización explícita.

### Lectura de configuración y catálogo

Estas son **todas las consultas raíz** definidas actualmente por el esquema
Django:

`ownerSession`, `profile`, `userFavourite`, `singleVendorDiscovery`,
`getCategoryItemsSingleVendor`, `publicConfiguration`, `configuration`,
`banners`, `attachedCuisines`, `nearByRestaurantsCuisines`,
`nearByRestaurantsPreview`, `mostOrderedRestaurantsPreview`,
`topRatedVendorsPreview`, `recentOrderRestaurantsPreview`,
`fetchAllShopTypes` y `zones`.

Hay modelos y datos demo para configuración, restaurantes, categorías,
productos, variaciones, ofertas, banners, cocinas, tipos de tienda y zonas. El
portal ofrece REST CRUD de productos, una variación/precio principal y ofertas,
con aislamiento por negocio.
`profile` y el payload de login devuelven las direcciones persistidas del
cliente. El modelo local persiste favoritos de restaurantes y `addFavourite`
los alterna para la cuenta autenticada; `userFavourite` devuelve el catálogo
activo favorito. La consulta `recentOrderRestaurantsPreview` existe, pero
siempre devuelve una lista vacía.
El catálogo no tiene mutaciones GraphQL de administración; las operaciones
CRUD recién descritas están disponibles solo mediante la API REST del portal.

### Moneda CRC/USD y tipo de cambio

La configuración local usa CRC como moneda base. `GET /api/exchange-rate`
consulta la API oficial de Hacienda, guarda tasas de compra/venta y fecha en
`ExchangeRate`, y expone la tasa de venta para el equivalente USD. La respuesta
se sirve desde caché hasta 12 horas; si Hacienda no responde, se entrega la
última tasa almacenada marcada como desactualizada, o `503` si no existe ninguna.
El comando `convert_prices_to_crc` convierte una sola vez el catálogo,
descuentos fijos y tarifas de USD a CRC, sin convertir dos veces una base ya
marcada CRC.

Los pedidos COD nuevos se almacenan en CRC y guardan la tasa disponible al
crearlos; los pedidos históricos conservan moneda e importes originales. El
portal web y la pantalla móvil de negocio permiten mostrar CRC o USD, usando la
tasa fijada en el pedido cuando existe. Las apps regulares de cliente,
repartidor y los paneles administrativos todavía no ofrecen ese selector de
presentación. Esto no procesa ni liquida pagos en CRC.

### Push de eventos para negocios

La app móvil de negocio registra y elimina su token Expo en
`/api/portal/notifications/devices`. El backend entrega avisos al confirmarse
transacciones para nuevos pedidos, cambios de estado/pago, asignación de
repartidor y cambios de productos/ofertas. Los eventos se despachan después del
commit; la entrega usa Expo Push directamente y registra fallos, pero todavía
no hay cola durable, reintentos, recibos de entrega ni push general a clientes.

### Mutaciones actuales

Las mutaciones raíz actuales incluyen `ownerLogin`, `login`, `createUser`,
`restaurantLogin`, `riderLogin`, `emailExist`, `phoneExist`, `metricsGeneral`,
`createAddress`, `editAddress`, `deleteAddress`, `selectAddress`,
`userCartData`, `updateUserCartCount`, `clearCart`,
`toggleFavoriteFoodSingleVendor` y `placeOrder`. Esta última conserva el
checkout monovendedor y crea pedidos multivendedor COD cuando recibe un
restaurante e items.

El esquema no define ninguna suscripción. Por lo tanto, cualquier operación del
frontend que solicite otra consulta, mutación o suscripción raíz no está
implementada en esta API, aunque su pantalla y su documento GraphQL existan.

### Selección de repartidor y despacho

El ranking existente se reutiliza en el despacho persistente del portal. Filtra
repartidores activos, disponibles y de la zona correcta; acepta bicicleta,
moto o carro; ordena por ETA/distancia en el radio inicial de 5 km y luego
amplía hasta 15 km. El portal guarda la asignación y reserva al repartidor,
permite actualizar los estados válidos y libera al repartidor al finalizar o
cancelar. La ubicación se captura desde el portal; aún no existe actualización
en vivo ni ETA por ruta real.

### Mapas, direcciones y rutas (parcial)

El backend expone `GET /api/maps/config`, `GET /api/maps/search?q=...`,
`GET /api/maps/reverse-geocode`, `GET /api/maps/route?...` y
`GET /api/maps/demo-dispatch`. `MAPS_MODE=public` es el predeterminado: usa
Nominatim para geocodificar y routing.openstreetmap.de para calcular rutas y
nombres de vías cuando están disponibles. `MAPS_MODE=mock` es para pruebas y no
entrega direcciones ni nombres reales de calles. El endpoint de despacho solo
responde en desarrollo con modo `mock`; no crea pedidos ni asigna repartidores.
La API valida coordenadas y vehículo y cachea las respuestas de proveedores
públicos.

La app cliente, repartidor y web muestran la dirección escrita del cliente en
el mapa; web y móvil muestran nombres de vías cuando la ruta los devuelve. Se
rechazan ubicaciones sustitutas `0,0` y el centro incorrecto de Catar. Los mapas
administrativos de ubicación/zonas también usan MapLibre. Los clientes móviles
requieren `EXPO_PUBLIC_MAPS_API_URL`; la web usa `NEXT_PUBLIC_MAPS_API_URL` o
`NEXT_PUBLIC_SERVER_URL`. Dirección escrita y pin confirmado son la referencia
en zonas rurales; los pedidos antiguos con texto `latitud, longitud` no se
reparan automáticamente. Los servicios públicos no tienen SLA; las teselas se
solicitan directamente al proveedor. La simulación no persiste despacho.

### Taxi: viajes, tarifas y conductores

El módulo `backend/taxi/` forma parte del esquema GraphQL de Django y persiste
configuración, lugares, tarifas por dirección, tramos dibujados, tipos de
vehículo, perfiles de taxista, solicitudes y viajes. `taxiQuote` calcula la
tarifa en el servidor; `requestTaxi` vuelve a calcularla antes de crear el
viaje. La tarifa usa, en este orden, un tramo configurado que cubra ambos
puntos, una tarifa entre lugares activos, el monto base si corresponde al radio
base o una tarifa larga marcada como estimada. Los tramos y sus corredores se
dibujan manualmente en el panel; no son rutas viales calculadas por un proveedor
ni una ETA por carretera.

El despacho busca taxistas activos/disponibles con ubicación reciente, asientos
suficientes y preferencias compatibles de vehículo, accesibilidad y viaje
compartido/privado. La app rider reutiliza `updateRiderLocation` y publica GPS
durante un viaje activo en primer plano; el cliente y el taxista consultan el
estado mediante polling GraphQL, sin suscripciones WebSocket ni seguimiento
garantizado en segundo plano. El despacho envía ofertas secuenciales por
cercanía con vencimiento y permite rechazar o expirar para ofrecer al siguiente.
Los estados de viaje persisten; el conductor puede aceptar, marcar llegada,
confirmar recogida con PIN y finalizar. La recogida reserva asientos y la
finalización/cancelación los libera. El pago es en efectivo, sin liquidación
electrónica ni confirmación de cobro.

El panel administrativo expone `/general/taxi` para configuración, centro de
tarifa base, lugares, tarifas, tramos, taxistas y tipos de vehículo. Las
solicitudes se revisan con `driverApplications` y `reviewDriverApplication`.
El registro `submitDriverApplication` está deliberadamente limitado a pruebas:
requiere `DRIVER_REGISTRATION_TEST_MODE=true`, `DJANGO_DEBUG=true` y documentos
ficticios JPG/PNG; no es un onboarding de producción ni debe recibir documentos
reales.

## Trabajo pendiente

| Prioridad | Área | Qué falta en Django | Operaciones que ya pide el frontend |
| --- | --- | --- | --- |
| P0 | Detalle y búsqueda del catálogo | Consultar restaurante y producto por ID/slug; buscar productos en todos los modos; categorías/subcategorías generales; similares, relacionados y populares. | `RestaurantByIdAndSlug`, `GetFoodDetails`, `SearchSingleVendorFoods`, `GetSimilarFoods`, `RelatedItems`, `PopularItems`, `subCategories`. |
| P0 | Direcciones y perfil | **Direcciones persistentes y CRUD/select implementados. Favoritos de restaurantes implementados en el backend local.** Falta actualizar perfil y preferencias y completar el perfil monovendedor. | `UpdateUser`, `SingleVendorProfile`; favoritos de productos monovendedor. |
| P0 | Carrito y cálculo | **Operaciones básicas de carrito/sincronización de cantidades disponibles parcialmente.** Falta el carrito completo por usuario con opciones, validación integral de stock/precios y cálculo autoritativo de subtotal, impuestos, entrega, propina, descuentos y mínimo de compra. | `GetUserCart`, `UserCartData`, `ClearCart`, `UpdateUserCartCount`, `CalculateCheckout`, `Coupon`. |
| P0 | Checkout y pedidos | **Checkout COD monovendedor y multivendedor, persistencia de pedidos/items, historial, detalle y seguimiento implementados.** El portal móvil recibe push de pedidos y eventos; falta cancelación/autoservicio para el cliente, notificaciones generales y pagos en línea. | `PlaceOrder`, `SingleVendorPlaceOrder`, `GetUsersActiveOrders`, `GetUsersPastOrders`, `SingleVendorOrderDetailsPage`, `SingleVendorOrderTracking`; no hay `AbortOrder`. |
| P0 | Pagos | Integración real con Tilopay, Stripe y PayPal; crear y confirmar pagos; verificar firmas de webhook; registrar reembolsos y estados sin confiar en el importe enviado por el cliente. | Checkout, `SingleVendorPaymentSuccess` y flujos de pago de la web. |
| P0 | Moneda CRC/USD | **CRC base, endpoint de Hacienda con caché/fallback, tasa por pedido y comando de conversión única implementados.** El portal web y móvil de negocio permiten alternar la presentación CRC/USD. Faltan selector en las otras apps/paneles, cotizaciones completas en USD y pagos en línea; no se confirma un cobro por cambiar la presentación. | `GET /api/exchange-rate`, configuración del portal, checkout y futuros pagos. |
| P1 | Administración de tiendas | El portal registra negocios y cada cuenta administra su perfil/tienda; faltan CRUD de personal, gestión central de todos los vendedores/tiendas y permisos completos del panel administrativo. | `CreateVendor`, `EditVendor`, `DeleteVendor`, `CreateRestaurant`, `EditRestaurant`, `CreateStaff`, `GetVendor`, `RestaurantByOwner`, `UsersPaginated`, `StaffsPaginated`. |
| P1 | Administración de catálogo | El portal implementa CRUD de productos, una variación/precio principal y ofertas de producto para el negocio autenticado. Faltan subcategorías, opciones, complementos, múltiples variaciones desde la interfaz y las mutaciones administrativas generales. | `CreateFood`, `EditFood`, `DeleteFood`, `CreateCategory`, `EditCategory`, `DeleteCategory`, `CreateOptions`, `CreateAddons`, `CreatePriceForProduct`, `UpdateFoodOutOfStock`. |
| P1 | Operación de pedidos y repartidores | El portal persiste perfiles de repartidores y asignaciones; la app rider puede publicar su GPS durante una entrega activa. Falta integrar estado/ubicación de forma consistente entre clientes, ETA por ruta, aceptación/rechazo desde la app y panel administrativo global. | `GetActiveOrders`, `allOrdersPaginated`, `ordersByRestId`, `UpdateStatus`, `AssignRider`, `OrderFilterOptions`, `RidersByZone`. |
| P1 | Mapas y geocodificación | **Config, búsqueda, geocodificación inversa, rutas y nombres de vías disponibles; dirección escrita y pin visible en mapas.** No hay geocodificación perfecta en zonas rurales, ruta/ETA viva ni asignación basada en carretera para todos los flujos. El mock es solo de pruebas; la simulación no persiste despacho. Para producción se requiere proveedor con SLA y CORS de los orígenes reales. | Mapas de ubicación, dirección, zonas, despacho y seguimiento en web y apps. |
| P1 | Actualizaciones en vivo | WebSockets y autenticación de suscripciones para pedidos, despacho, ubicación del repartidor y mensajes. El endpoint actual usa `GraphQLView` HTTP y no implementa ninguna suscripción. | `SubscriptionOrder`, `SubscriptionDispatcher`, `SubscriptionOrderTracking`, `RiderUpdated`, `SubscriptionRiderLocation`. |
| P1 | Taxi: producción y operación en vivo | **Viajes y despacho persistentes, tarifas administrables y estados de conductor implementados.** La app rider publica GPS durante un viaje activo en primer plano; cliente y taxista refrescan por polling, sin WebSockets ni seguimiento garantizado en segundo plano. Falta cobro electrónico y liquidación. Las tarifas por tramos usan geometría dibujada manualmente y los conductores se ordenan por distancia directa, no por ETA/ruta vial. El registro de conductores es solo de prueba. | `taxiQuote`, `requestTaxi`, `taxiTrip`, `taxiDriverState`, `saveTaxiConfiguration`, `saveTaxiRoadSegment`, `submitDriverApplication`, `reviewDriverApplication`. |
| P1 | Cupones y promociones | El portal permite CRUD de ofertas/descuentos de producto. Faltan cupones y sus reglas de elegibilidad/uso, además del CRUD de banners. | `CreateCoupon`, `editCoupon`, `DeleteCoupon`, `createRestaurantCoupon`, `CreateFoodDeal`, `UpdateFoodDeal`, `CreateBanner`, `editBanner`, `DeleteBanner`. |
| P1 | Zonas y configuración | El portal configura la zona del negocio, tarifas, mínimo de compra, tiempo estimado y disponibilidad. Falta CRUD global de zonas, horarios y configuración avanzada del panel. | `CreateZone`, `EditZone`, `DeleteZone`, `UpdateTimings`, `updateDeliveryBoundsAndLocation`, `UpdateDeliveryOptions`, `SAVE_APP_CONFIGURATION`, `SAVE_CURRENCY_CONFIGURATION`. |
| P2 | Finanzas | Cálculo y liquidación de comisiones; libro contable; billeteras; historial y solicitudes de retiro con aprobación y trazabilidad. | `GetEarning`, `TransactionHistory`, `WithdrawRequests`, `CreateWithdrawRequest`, `UpdateWithdrawRequest`, `UpdateCommission`. |
| P2 | Opiniones y soporte | Guardar reseñas/calificaciones; tickets y mensajes persistentes; permisos por cliente/tienda/administrador; chat en tiempo real. | `GetReviewsByRestaurant`, `ReviewOrder`, `CreateSupportTicket`, `GetSingleSupportTicket`, `GetTicketMessages`, `CreateMessage`, `SendChatMessage`. |
| P2 | Funciones adicionales | **Push Expo de eventos para negocios implementado de forma básica** (nuevo pedido, estado/pago, asignación, producto/oferta), sin cola durable ni garantías de entrega. Push general a clientes, email/SMS, referidos, créditos, membresías/suscripciones, propinas, auditoría y reportes/dashboards reales siguen pendientes. | `SendNotificationUser`, `GetMyReferralCode`, `GetAllUserCredits`, `GiveUserCredits`, `GetAllSubscriptionPlans`, `CreateSubscription`, `CreateTipping`, `AuditLogs`, consultas `GetDashboard*`. |
| P2 | Archivos e imágenes | El editor visual ya cuenta con carga de imágenes autenticada, validación de formato/tamaño y almacenamiento. Falta integrar cargas seguras al CRUD general del catálogo y a los formularios tradicionales. | `UploadImageToS3` y formularios de carga del panel. |

Las operaciones citadas son nombres encontrados en las consultas/mutaciones de
los clientes. Que el cliente tenga una operación no implica que Django la
exponga. Los ejemplos no reemplazan el inventario completo del frontend.

### Alcance de moneda y cobro CRC

La conversión de catálogo se ejecuta en el servidor con la tasa **venta** de
Hacienda; la tasa y fecha quedan asociadas al pedido nuevo cuando hay una tasa
almacenada. La selección CRC/USD en el portal web y móvil solo cambia cómo se
presentan los importes. La moneda base de los pedidos nuevos es CRC; pedidos
históricos conservan su moneda original. Antes de aceptar pagos electrónicos
hay que elegir un proveedor que permita cobrar y liquidar CRC, verificar sus
webhooks y calcular de nuevo el importe en servidor. No aceptar montos
convertidos enviados por el navegador como fuente de verdad.

## Datos que hay que modelar para completar el flujo

Además de ampliar los modelos de catálogo existentes, falta completar la
persistencia y reglas de carritos, pagos, cupones/usos, reseñas, ubicación
continua de repartidores, personal/permisos, tickets/mensajes y movimientos
financieros. El portal ya persiste algunas asignaciones de reparto; taxi ya
persiste viajes, ofertas y preferencias de conductores. Las direcciones de
clientes también tienen persistencia; referidos, créditos y suscripciones se
pueden añadir después del flujo principal.

Los importes, descuentos, comisiones, permisos y cambios de estado deben
validarse en el servidor. No se debe aceptar como fuente de verdad el precio,
el rol, el estado del pedido ni el total calculado por el navegador.

## Requisitos para producción

- Sustituir cuentas y permisos demo por autenticación y autorización completas
  por rol, tienda y recurso; completar renovación/revocación de sesión y
  recuperación de contraseña.
- Integrar proveedores reales de email, SMS/OTP, pagos, almacenamiento de
  imágenes y notificaciones. Google necesita credenciales configuradas;
  mantener Apple Login como pendiente hasta integrarlo.
- Implementar suscripciones con WebSockets si se mantienen los clientes
  actuales, o cambiar los clientes a un mecanismo HTTP compatible.
- Añadir límites de solicitudes, auditoría útil, registros/monitorización,
  secretos de producción, copias de seguridad y pruebas de autorización y
  concurrencia.
- Completar pruebas de integración para cada flujo antes de habilitarlo en las
  pantallas.

## Orden recomendado de implementación

1. Completar detalles/búsqueda del catálogo, carrito y validación de precios,
   impuestos, entrega, inventario y cupones.
2. Terminar permisos por recurso, autenticación de producción y CRUD de
   administración en los paneles tradicionales.
3. Integrar pagos y completar cancelación, historial/seguimiento con eventos
   vivos y ubicación continua.
4. Completar notificaciones confiables para clientes y negocios; después
   finanzas, soporte y fidelización.
5. Endurecer configuración de producción y completar pruebas de integración.

## Alcance de esta auditoría

Esta lista describe diferencias entre el esquema Django actual y las
operaciones que aparecen en los clientes de las opciones 1, 2 y 3. No declara
que cada módulo del frontend esté completo ni que todas sus pantallas ya puedan
funcionar. Las apps móviles comparten parte de estas carencias, especialmente
pedidos, perfil, pagos y suscripciones en tiempo real.
