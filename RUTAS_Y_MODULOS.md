# Rutas y módulos de Enatega

Inventario de las pantallas expuestas por las opciones web y móviles de
`Iniciar-Enatega.bat`. Los grupos de carpetas de Next.js, como `(localized)` y
`(protected)`, no forman parte de la URL. Los parámetros entre corchetes son
valores dinámicos.

Las tablas incluyen un enlace con la URL completa para abrir cada ruta. Antes
de hacer clic, inicia la aplicación correspondiente desde
`Iniciar-Enatega.bat`.

La cobertura actual del backend Django y las funciones pendientes están
documentadas en [BACKEND_FALTANTES.md](./BACKEND_FALTANTES.md). Los diagramas
paso a paso de secuencia, actividad y proceso están en la carpeta
[diagramas/](./diagramas/README.md).
La evaluación de tipos de negocios para probar en la Zona Sur está en
[NEGOCIOS_MULTIVENDEDOR_ZONA_SUR.md](./NEGOCIOS_MULTIVENDEDOR_ZONA_SUR.md).

## Direcciones locales

| Opción | Aplicación | URL base |
| --- | --- | --- |
| 1 | Web de pedidos multivendedor | [http://localhost:3000](http://localhost:3000/) |
| 2 | Panel multivendedor | [http://localhost:3001](http://localhost:3001/) |
| 3 | Panel monovendedor | [http://localhost:3002](http://localhost:3002/) |
| I | Web de pedidos monovendedor | [http://localhost:3003](http://localhost:3003/) |
| K | Portal de negocios | [http://localhost:3004](http://localhost:3004/) |
| 5 / F | App cliente multivendedor / monovendedor (Expo) | QR Expo; modos forzados por separado |
| 8 / G | App cliente multivendedor / monovendedor (web) | [http://localhost:8083](http://localhost:8083/) / [http://localhost:8086](http://localhost:8086/) |
| B / H | APK cliente multivendedor / monovendedor | `generated-apks/enatega-customer-multivendor.apk` / `generated-apks/enatega-customer-monovendor.apk` |
| API local | Django / GraphQL | [http://127.0.0.1:8000/graphql](http://127.0.0.1:8000/graphql) |

### APIs REST auxiliares

El backend usa `MAPS_MODE=public` por defecto. `mock` queda para pruebas
controladas y no ofrece direcciones ni nombres de calles reales.

| Endpoint | Uso |
| --- | --- |
| `GET /api/maps/config` | Devuelve modo, estilo base y atribución |
| `GET /api/maps/search?q=San%20Jos%C3%A9` | Busca lugares; modo `mock` usa ejemplos de Costa Rica |
| `GET /api/maps/reverse-geocode?latitude=9.93&longitude=-84.08&language=es` | Busca una dirección asociada con el pin |
| `GET /api/maps/route?startLat=9.93&startLon=-84.08&endLat=9.94&endLon=-84.09&vehicleType=bicycle` | Calcula una ruta, distancia, duración y nombres disponibles de vías |
| `GET /api/maps/demo-dispatch` | Simulación ficticia; solo con `DJANGO_DEBUG=true` y `MAPS_MODE=mock` |
| `GET /api/exchange-rate` | Consulta tipo de cambio CRC/USD de Hacienda, tasas compra/venta y fecha |

Las apps móviles deben configurar `EXPO_PUBLIC_MAPS_API_URL`; la web y el
portal/panel deben configurar `NEXT_PUBLIC_MAPS_API_URL` (o
`NEXT_PUBLIC_SERVER_URL`) con la URL base del backend. La dirección que escribió
el cliente y el pin confirmado siguen siendo la referencia, especialmente en
zonas rurales. Las direcciones históricas guardadas como `latitud, longitud` no
se corrigen automáticamente. Los proveedores públicos no tienen SLA; para
producción comercial se necesita un proveedor y capacidad adecuados.

## K. Portal de negocios

El portal independiente permite registrar un negocio monovendedor o
multivendedor, administrar productos y ofertas, revisar pedidos, actualizar su
estado, registrar repartidores y asignar automáticamente el mejor disponible.
Inicia Django con la opción `7`, luego elige `K` y selecciona Local o Internet.
Para un negocio nuevo usa la pantalla **Registrar negocio**; el acceso por
Google requiere un Client ID configurado en Django y en el portal.
La app móvil de negocio ofrece login, pedidos, actualización de estados,
asignación automática, selector de visualización CRC/USD y notificaciones push
de pedidos y operaciones. Productos, ofertas y configuración se administran
desde el portal web.

En modo Internet, comparte la URL HTTPS del portal que imprime el lanzador,
no la URL de la API. El backend debe permitir el origen del portal en
`DJANGO_CORS_ALLOWED_ORIGINS`.
La pantalla móvil de negocio usa `EXPO_PUBLIC_BUSINESS_API_URL`; para abrir el
portal web desde el teléfono, configura también
`EXPO_PUBLIC_BUSINESS_PORTAL_URL`. Las notificaciones push requieren un
dispositivo físico, permisos y `extra.eas.projectId` de Expo.

Las rutas de perfil, pedidos y administración pueden requerir iniciar sesión.
Los enlaces dinámicos usan valores de ejemplo para que puedas abrir la pantalla;
si el módulo requiere un registro existente, sustituye el ID o slug de ejemplo
por el de un registro real. Para entrar en la API local, primero inicia Django
con la opción 7.

La tabla de rutas de la web de pedidos usa el puerto 3000 para multivendedor;
abre las mismas rutas en el puerto 3003 para monovendedor. La variante móvil
monovendedor se fuerza por separado desde el menú y su APK usa el package
`com.enatega.singlevendor`. Para compilarla hace falta registrar ese package en
Firebase y guardar su configuración como
`enatega-multivendor-app/google-services.singlevendor.json`.

## 1. Web de pedidos

Módulos: inicio y descubrimiento, búsqueda y navegación de catálogo, tiendas y
restaurantes, taxi, carrito y pedidos, cuenta de cliente, autenticación, pagos
y contenido informativo.

| Ruta | Abrir en navegador | Pantalla / módulo |
| --- | --- | --- |
| `/` | [http://localhost:3000/](http://localhost:3000/) | Tienda y descubrimiento de comercios (inicio multivendedor) |
| `/welcome` | [http://localhost:3000/welcome](http://localhost:3000/welcome) | Portada informativa de Enatega |
| `/about` | [http://localhost:3000/about](http://localhost:3000/about) | Acerca de Enatega |
| `/browse` | [http://localhost:3000/browse](http://localhost:3000/browse) | Explorar categorías y productos |
| `/category/[slug]` | [http://localhost:3000/category/1](http://localhost:3000/category/1) | Categoría |
| `/deals` | [http://localhost:3000/deals](http://localhost:3000/deals) | Ofertas |
| `/discovery` | [http://localhost:3000/discovery](http://localhost:3000/discovery) | Descubrimiento |
| `/product/[foodId]` | [http://localhost:3000/product/1](http://localhost:3000/product/1) | Detalle de producto |
| `/restaurants` | [http://localhost:3000/restaurants](http://localhost:3000/restaurants) | Restaurantes |
| `/search/[slug]` | [http://localhost:3000/search/pizza](http://localhost:3000/search/pizza) | Resultados de búsqueda |
| `/see-all/[slug]` | [http://localhost:3000/see-all/popular-items](http://localhost:3000/see-all/popular-items) | Listado completo de una sección |
| `/shop-type/[slug]` | [http://localhost:3000/shop-type/restaurant](http://localhost:3000/shop-type/restaurant) | Tipo de tienda |
| `/store` | [http://localhost:3000/store](http://localhost:3000/store) | Tiendas |
| `/restaurant/[slug]/[id]` | [http://localhost:3000/restaurant/demo-restaurant/1](http://localhost:3000/restaurant/demo-restaurant/1) | Detalle de restaurante |
| `/store/[slug]/[id]` | [http://localhost:3000/store/demo-store/1](http://localhost:3000/store/demo-store/1) | Detalle de tienda |
| `/taxi` | [http://localhost:3000/taxi](http://localhost:3000/taxi) | Solicitud, seguimiento e historial de taxi (solo modo multivendedor) |
| `/order/checkout` | [http://localhost:3000/order/checkout](http://localhost:3000/order/checkout) | Checkout |
| `/order/[id]/tracking` | [http://localhost:3000/order/1/tracking](http://localhost:3000/order/1/tracking) | Seguimiento del pedido |
| `/profile` | [http://localhost:3000/profile](http://localhost:3000/profile) | Cuenta |
| `/profile/addresses` | [http://localhost:3000/profile/addresses](http://localhost:3000/profile/addresses) | Direcciones |
| `/profile/customerTicket` | [http://localhost:3000/profile/customerTicket](http://localhost:3000/profile/customerTicket) | Soporte / tickets |
| `/profile/favorites` | [http://localhost:3000/profile/favorites](http://localhost:3000/profile/favorites) | Favoritos |
| `/profile/getHelp` | [http://localhost:3000/profile/getHelp](http://localhost:3000/profile/getHelp) | Ayuda |
| `/profile/membership` | [http://localhost:3000/profile/membership](http://localhost:3000/profile/membership) | Membresía |
| `/profile/order-history` | [http://localhost:3000/profile/order-history](http://localhost:3000/profile/order-history) | Historial de pedidos |
| `/profile/referral` | [http://localhost:3000/profile/referral](http://localhost:3000/profile/referral) | Referidos |
| `/profile/settings` | [http://localhost:3000/profile/settings](http://localhost:3000/profile/settings) | Configuración de cuenta |
| `/profile/vouchers` | [http://localhost:3000/profile/vouchers](http://localhost:3000/profile/vouchers) | Cupones y vouchers |
| `/profile/wallet` | [http://localhost:3000/profile/wallet](http://localhost:3000/profile/wallet) | Billetera |
| `/auth/login` | [http://localhost:3000/auth/login](http://localhost:3000/auth/login) | Iniciar sesión |
| `/auth/forgot-password` | [http://localhost:3000/auth/forgot-password](http://localhost:3000/auth/forgot-password) | Recuperar contraseña |
| `/auth/reset` | [http://localhost:3000/auth/reset](http://localhost:3000/auth/reset) | Restablecer contraseña |
| `/stripe/cancel` | [http://localhost:3000/stripe/cancel](http://localhost:3000/stripe/cancel) | Pago cancelado |
| `/stripe/pending` | [http://localhost:3000/stripe/pending](http://localhost:3000/stripe/pending) | Pago pendiente |
| `/stripe/success` | [http://localhost:3000/stripe/success](http://localhost:3000/stripe/success) | Pago completado |
| `/mapview/[slug]` | [http://localhost:3000/mapview/restaurants](http://localhost:3000/mapview/restaurants) | Mapa de tiendas |
| `/restaurantInfo` | [http://localhost:3000/restaurantInfo](http://localhost:3000/restaurantInfo) | Información del restaurante |
| `/rider` | [http://localhost:3000/rider](http://localhost:3000/rider) | Información para repartidores |
| `/privacy` | [http://localhost:3000/privacy](http://localhost:3000/privacy) | Privacidad |
| `/terms` | [http://localhost:3000/terms](http://localhost:3000/terms) | Términos |
| `/forbidden` | [http://localhost:3000/forbidden](http://localhost:3000/forbidden) | Acceso denegado |
| `/not-found` | [http://localhost:3000/not-found](http://localhost:3000/not-found) | Página no encontrada |

## 2. Panel multivendedor

Módulos: autenticación, administración de plataforma, vendedores, tiendas,
productos, pedidos, taxi, configuración, zonas, despacho, soporte y finanzas.

| Ruta | Abrir en navegador | Pantalla / módulo |
| --- | --- | --- |
| `/` | [http://localhost:3001/](http://localhost:3001/) | Entrada / redirección |
| `/authentication` | [http://localhost:3001/authentication](http://localhost:3001/authentication) | Autenticación |
| `/authentication/login` | [http://localhost:3001/authentication/login](http://localhost:3001/authentication/login) | Iniciar sesión |
| `/authentication/otp` | [http://localhost:3001/authentication/otp](http://localhost:3001/authentication/otp) | Verificación OTP |
| `/authentication/sign-up` | [http://localhost:3001/authentication/sign-up](http://localhost:3001/authentication/sign-up) | Registro |
| `/authentication/verify-email` | [http://localhost:3001/authentication/verify-email](http://localhost:3001/authentication/verify-email) | Verificar correo |
| `/authentication/verify-phone` | [http://localhost:3001/authentication/verify-phone](http://localhost:3001/authentication/verify-phone) | Verificar teléfono |
| `/admin` | [http://localhost:3001/admin](http://localhost:3001/admin) | Área de administración |
| `/admin/vendor` | [http://localhost:3001/admin/vendor](http://localhost:3001/admin/vendor) | Inicio del vendedor |
| `/admin/vendor/dashboard` | [http://localhost:3001/admin/vendor/dashboard](http://localhost:3001/admin/vendor/dashboard) | Resumen del vendedor |
| `/admin/vendor/profile` | [http://localhost:3001/admin/vendor/profile](http://localhost:3001/admin/vendor/profile) | Perfil del vendedor |
| `/admin/vendor/stores` | [http://localhost:3001/admin/vendor/stores](http://localhost:3001/admin/vendor/stores) | Tiendas del vendedor |
| `/admin/store` | [http://localhost:3001/admin/store](http://localhost:3001/admin/store) | Área de tienda |
| `/admin/store/dashboard` | [http://localhost:3001/admin/store/dashboard](http://localhost:3001/admin/store/dashboard) | Resumen de tienda |
| `/admin/store/coupons` | [http://localhost:3001/admin/store/coupons](http://localhost:3001/admin/store/coupons) | Cupones de tienda |
| `/admin/store/orders` | [http://localhost:3001/admin/store/orders](http://localhost:3001/admin/store/orders) | Pedidos de tienda |
| `/admin/store/general` | [http://localhost:3001/admin/store/general](http://localhost:3001/admin/store/general) | Configuración general |
| `/admin/store/general/location` | [http://localhost:3001/admin/store/general/location](http://localhost:3001/admin/store/general/location) | Ubicación |
| `/admin/store/general/payment` | [http://localhost:3001/admin/store/general/payment](http://localhost:3001/admin/store/general/payment) | Pagos |
| `/admin/store/general/timing` | [http://localhost:3001/admin/store/general/timing](http://localhost:3001/admin/store/general/timing) | Horarios |
| `/admin/store/product-management` | [http://localhost:3001/admin/store/product-management](http://localhost:3001/admin/store/product-management) | Gestión de productos |
| `/admin/store/product-management/add-ons` | [http://localhost:3001/admin/store/product-management/add-ons](http://localhost:3001/admin/store/product-management/add-ons) | Complementos |
| `/admin/store/product-management/category` | [http://localhost:3001/admin/store/product-management/category](http://localhost:3001/admin/store/product-management/category) | Categorías |
| `/admin/store/product-management/food` | [http://localhost:3001/admin/store/product-management/food](http://localhost:3001/admin/store/product-management/food) | Productos / comida |
| `/admin/store/product-management/options` | [http://localhost:3001/admin/store/product-management/options](http://localhost:3001/admin/store/product-management/options) | Opciones |
| `/admin/store/profile` | [http://localhost:3001/admin/store/profile](http://localhost:3001/admin/store/profile) | Perfil de tienda |
| `/admin/store/ratings` | [http://localhost:3001/admin/store/ratings](http://localhost:3001/admin/store/ratings) | Calificaciones |
| `/admin/store/wallets/earnings` | [http://localhost:3001/admin/store/wallets/earnings](http://localhost:3001/admin/store/wallets/earnings) | Ganancias |
| `/admin/store/wallets/transaction-history` | [http://localhost:3001/admin/store/wallets/transaction-history](http://localhost:3001/admin/store/wallets/transaction-history) | Historial de transacciones |
| `/admin/store/wallets/withdrawal-request` | [http://localhost:3001/admin/store/wallets/withdrawal-request](http://localhost:3001/admin/store/wallets/withdrawal-request) | Solicitudes de retiro |
| `/home` | [http://localhost:3001/home](http://localhost:3001/home) | Inicio de superadministración |
| `/general` | [http://localhost:3001/general](http://localhost:3001/general) | Administración general |
| `/general/riders` | [http://localhost:3001/general/riders](http://localhost:3001/general/riders) | Repartidores |
| `/general/riders/[id]` | [http://localhost:3001/general/riders/1](http://localhost:3001/general/riders/1) | Detalle de repartidor |
| `/general/staff` | [http://localhost:3001/general/staff](http://localhost:3001/general/staff) | Personal |
| `/general/stores` | [http://localhost:3001/general/stores](http://localhost:3001/general/stores) | Tiendas |
| `/general/taxi` | [http://localhost:3001/general/taxi](http://localhost:3001/general/taxi) | Tarifas, lugares, conductores, tipos de vehículo y solicitudes |
| `/general/users` | [http://localhost:3001/general/users](http://localhost:3001/general/users) | Usuarios |
| `/general/users/user-detail/[id]` | [http://localhost:3001/general/users/user-detail/1](http://localhost:3001/general/users/user-detail/1) | Detalle de usuario |
| `/general/vendors` | [http://localhost:3001/general/vendors](http://localhost:3001/general/vendors) | Vendedores |
| `/management` | [http://localhost:3001/management](http://localhost:3001/management) | Gestión de plataforma |
| `/management/banners` | [http://localhost:3001/management/banners](http://localhost:3001/management/banners) | Banners |
| `/management/commission-rates` | [http://localhost:3001/management/commission-rates](http://localhost:3001/management/commission-rates) | Comisiones |
| `/management/configurations` | [http://localhost:3001/management/configurations](http://localhost:3001/management/configurations) | Configuración |
| `/management/coupons` | [http://localhost:3001/management/coupons](http://localhost:3001/management/coupons) | Cupones |
| `/management/cuisines` | [http://localhost:3001/management/cuisines](http://localhost:3001/management/cuisines) | Tipos de cocina |
| `/management/notifications` | [http://localhost:3001/management/notifications](http://localhost:3001/management/notifications) | Notificaciones |
| `/management/orders` | [http://localhost:3001/management/orders](http://localhost:3001/management/orders) | Pedidos |
| `/management/shop-types` | [http://localhost:3001/management/shop-types](http://localhost:3001/management/shop-types) | Tipos de tienda |
| `/management/tippings` | [http://localhost:3001/management/tippings](http://localhost:3001/management/tippings) | Propinas |
| `/dispatch` | [http://localhost:3001/dispatch](http://localhost:3001/dispatch) | Despacho |
| `/language` | [http://localhost:3001/language](http://localhost:3001/language) | Idiomas |
| `/settings` | [http://localhost:3001/settings](http://localhost:3001/settings) | Ajustes |
| `/zone` | [http://localhost:3001/zone](http://localhost:3001/zone) | Zonas de servicio |
| `/audit-logs` | [http://localhost:3001/audit-logs](http://localhost:3001/audit-logs) | Registro de auditoría |
| `/customerSupport` | [http://localhost:3001/customerSupport](http://localhost:3001/customerSupport) | Soporte al cliente |
| `/wallet/earnings` | [http://localhost:3001/wallet/earnings](http://localhost:3001/wallet/earnings) | Ganancias de plataforma |
| `/wallet/transaction-history` | [http://localhost:3001/wallet/transaction-history](http://localhost:3001/wallet/transaction-history) | Historial financiero |
| `/wallet/withdraw-requests` | [http://localhost:3001/wallet/withdraw-requests](http://localhost:3001/wallet/withdraw-requests) | Retiros |
| `/forbidden` | [http://localhost:3001/forbidden](http://localhost:3001/forbidden) | Acceso denegado |

En `/general/vendors` el superadministrador accede a los formularios de
vendedores y tiendas. La cuenta vendedora administra sus propios negocios en
`/admin/vendor/stores` (**Add Store**); después selecciona una tienda y carga
categorías/productos desde `/admin/store/product-management/*`. El recorrido
detallado y las limitaciones del backend local están en
[RECORRIDO_NEGOCIO_PRODUCTOS.me](./RECORRIDO_NEGOCIO_PRODUCTOS.me).

## 3. Panel monovendedor

Comparte la administración de plataforma, vendedores y tienda del panel
multivendedor. Incluye además módulos específicos para ofertas, créditos,
referidos y suscripciones.

| Ruta | Abrir en navegador | Pantalla / módulo |
| --- | --- | --- |
| `/` | [http://localhost:3002/](http://localhost:3002/) | Entrada / redirección |
| `/authentication` | [http://localhost:3002/authentication](http://localhost:3002/authentication) | Autenticación |
| `/authentication/login` | [http://localhost:3002/authentication/login](http://localhost:3002/authentication/login) | Iniciar sesión |
| `/authentication/otp` | [http://localhost:3002/authentication/otp](http://localhost:3002/authentication/otp) | Verificación OTP |
| `/authentication/sign-up` | [http://localhost:3002/authentication/sign-up](http://localhost:3002/authentication/sign-up) | Registro |
| `/authentication/verify-email` | [http://localhost:3002/authentication/verify-email](http://localhost:3002/authentication/verify-email) | Verificar correo |
| `/authentication/verify-phone` | [http://localhost:3002/authentication/verify-phone](http://localhost:3002/authentication/verify-phone) | Verificar teléfono |
| `/admin` | [http://localhost:3002/admin](http://localhost:3002/admin) | Área de administración |
| `/admin/vendor` | [http://localhost:3002/admin/vendor](http://localhost:3002/admin/vendor) | Inicio del vendedor |
| `/admin/vendor/dashboard` | [http://localhost:3002/admin/vendor/dashboard](http://localhost:3002/admin/vendor/dashboard) | Resumen del vendedor |
| `/admin/vendor/profile` | [http://localhost:3002/admin/vendor/profile](http://localhost:3002/admin/vendor/profile) | Perfil del vendedor |
| `/admin/vendor/stores` | [http://localhost:3002/admin/vendor/stores](http://localhost:3002/admin/vendor/stores) | Tiendas del vendedor |
| `/admin/store` | [http://localhost:3002/admin/store](http://localhost:3002/admin/store) | Área de tienda |
| `/admin/store/dashboard` | [http://localhost:3002/admin/store/dashboard](http://localhost:3002/admin/store/dashboard) | Resumen de tienda |
| `/admin/store/coupons` | [http://localhost:3002/admin/store/coupons](http://localhost:3002/admin/store/coupons) | Cupones de tienda |
| `/admin/store/orders` | [http://localhost:3002/admin/store/orders](http://localhost:3002/admin/store/orders) | Pedidos de tienda |
| `/admin/store/general` | [http://localhost:3002/admin/store/general](http://localhost:3002/admin/store/general) | Configuración general |
| `/admin/store/general/location` | [http://localhost:3002/admin/store/general/location](http://localhost:3002/admin/store/general/location) | Ubicación |
| `/admin/store/general/payment` | [http://localhost:3002/admin/store/general/payment](http://localhost:3002/admin/store/general/payment) | Pagos |
| `/admin/store/general/timing` | [http://localhost:3002/admin/store/general/timing](http://localhost:3002/admin/store/general/timing) | Horarios |
| `/admin/store/product-management` | [http://localhost:3002/admin/store/product-management](http://localhost:3002/admin/store/product-management) | Gestión de productos |
| `/admin/store/product-management/add-ons` | [http://localhost:3002/admin/store/product-management/add-ons](http://localhost:3002/admin/store/product-management/add-ons) | Complementos |
| `/admin/store/product-management/category` | [http://localhost:3002/admin/store/product-management/category](http://localhost:3002/admin/store/product-management/category) | Categorías |
| `/admin/store/product-management/deals` | [http://localhost:3002/admin/store/product-management/deals](http://localhost:3002/admin/store/product-management/deals) | Ofertas |
| `/admin/store/product-management/food` | [http://localhost:3002/admin/store/product-management/food](http://localhost:3002/admin/store/product-management/food) | Productos / comida |
| `/admin/store/product-management/options` | [http://localhost:3002/admin/store/product-management/options](http://localhost:3002/admin/store/product-management/options) | Opciones |
| `/admin/store/profile` | [http://localhost:3002/admin/store/profile](http://localhost:3002/admin/store/profile) | Perfil de tienda |
| `/admin/store/ratings` | [http://localhost:3002/admin/store/ratings](http://localhost:3002/admin/store/ratings) | Calificaciones |
| `/admin/store/wallets/earnings` | [http://localhost:3002/admin/store/wallets/earnings](http://localhost:3002/admin/store/wallets/earnings) | Ganancias |
| `/admin/store/wallets/transaction-history` | [http://localhost:3002/admin/store/wallets/transaction-history](http://localhost:3002/admin/store/wallets/transaction-history) | Historial de transacciones |
| `/admin/store/wallets/withdrawal-request` | [http://localhost:3002/admin/store/wallets/withdrawal-request](http://localhost:3002/admin/store/wallets/withdrawal-request) | Solicitudes de retiro |
| `/home` | [http://localhost:3002/home](http://localhost:3002/home) | Inicio de superadministración |
| `/general` | [http://localhost:3002/general](http://localhost:3002/general) | Administración general |
| `/general/riders` | [http://localhost:3002/general/riders](http://localhost:3002/general/riders) | Repartidores |
| `/general/riders/[id]` | [http://localhost:3002/general/riders/1](http://localhost:3002/general/riders/1) | Detalle de repartidor |
| `/general/staff` | [http://localhost:3002/general/staff](http://localhost:3002/general/staff) | Personal |
| `/general/stores` | [http://localhost:3002/general/stores](http://localhost:3002/general/stores) | Tiendas |
| `/general/users` | [http://localhost:3002/general/users](http://localhost:3002/general/users) | Usuarios |
| `/general/users/user-detail/[id]` | [http://localhost:3002/general/users/user-detail/1](http://localhost:3002/general/users/user-detail/1) | Detalle de usuario |
| `/general/vendors` | [http://localhost:3002/general/vendors](http://localhost:3002/general/vendors) | Vendedores |
| `/management` | [http://localhost:3002/management](http://localhost:3002/management) | Gestión de plataforma |
| `/management/banners` | [http://localhost:3002/management/banners](http://localhost:3002/management/banners) | Banners |
| `/management/commission-rates` | [http://localhost:3002/management/commission-rates](http://localhost:3002/management/commission-rates) | Comisiones |
| `/management/configurations` | [http://localhost:3002/management/configurations](http://localhost:3002/management/configurations) | Configuración |
| `/management/coupons` | [http://localhost:3002/management/coupons](http://localhost:3002/management/coupons) | Cupones |
| `/management/cuisines` | [http://localhost:3002/management/cuisines](http://localhost:3002/management/cuisines) | Tipos de cocina |
| `/management/notifications` | [http://localhost:3002/management/notifications](http://localhost:3002/management/notifications) | Notificaciones |
| `/management/orders` | [http://localhost:3002/management/orders](http://localhost:3002/management/orders) | Pedidos |
| `/management/shop-types` | [http://localhost:3002/management/shop-types](http://localhost:3002/management/shop-types) | Tipos de tienda |
| `/management/tippings` | [http://localhost:3002/management/tippings](http://localhost:3002/management/tippings) | Propinas |
| `/management/user-credits` | [http://localhost:3002/management/user-credits](http://localhost:3002/management/user-credits) | Créditos de usuario |
| `/dispatch` | [http://localhost:3002/dispatch](http://localhost:3002/dispatch) | Despacho |
| `/language` | [http://localhost:3002/language](http://localhost:3002/language) | Idiomas |
| `/settings` | [http://localhost:3002/settings](http://localhost:3002/settings) | Ajustes |
| `/zone` | [http://localhost:3002/zone](http://localhost:3002/zone) | Zonas de servicio |
| `/audit-logs` | [http://localhost:3002/audit-logs](http://localhost:3002/audit-logs) | Registro de auditoría |
| `/customerSupport` | [http://localhost:3002/customerSupport](http://localhost:3002/customerSupport) | Soporte al cliente |
| `/referral-wallet` | [http://localhost:3002/referral-wallet](http://localhost:3002/referral-wallet) | Billetera de referidos |
| `/subscription` | [http://localhost:3002/subscription](http://localhost:3002/subscription) | Suscripciones |
| `/wallet/earnings` | [http://localhost:3002/wallet/earnings](http://localhost:3002/wallet/earnings) | Ganancias de plataforma |
| `/wallet/transaction-history` | [http://localhost:3002/wallet/transaction-history](http://localhost:3002/wallet/transaction-history) | Historial financiero |
| `/wallet/withdraw-requests` | [http://localhost:3002/wallet/withdraw-requests](http://localhost:3002/wallet/withdraw-requests) | Retiros |
| `/forbidden` | [http://localhost:3002/forbidden](http://localhost:3002/forbidden) | Acceso denegado |

El panel monovendedor usa los mismos formularios administrativos de vendedor,
tienda y catálogo, pero el storefront corresponde a un único negocio. El
recorrido de alta y las operaciones todavía ausentes en Django están
documentados en [RECORRIDO_NEGOCIO_PRODUCTOS.me](./RECORRIDO_NEGOCIO_PRODUCTOS.me)
y [BACKEND_FALTANTES.md](./BACKEND_FALTANTES.md).

## API local

El backend expone GraphQL en `/graphql` (también `/graphql/`). Las operaciones
locales de autenticación incluyen `ownerLogin`, `ownerSession`, `login`,
`createUser`, `restaurantLogin`, `riderLogin`, `emailExist` y `phoneExist`.
El catálogo ofrece descubrimiento, categorías monovendedor, configuración
pública, banners y consultas de restaurantes.
El módulo Taxi usa el mismo esquema GraphQL: cotización y búsqueda de taxis,
solicitud, seguimiento e historial de viajes, operaciones del taxista y
administración de tarifas, lugares, vehículos y conductores. El ciclo se
documenta en [09_taxi.md](./diagramas/09_taxi.md); no usa pagos online ni
suscripciones WebSocket.
Consultas principales: `taxiVehicleTypes`, `taxiNearby`, `taxiQuote`,
`taxiPlaces`, `taxiConfiguration`, `taxiTrip`, `myTaxiTrip`, `myTaxiHistory`,
`taxiDriverState`, `taxiAdminOverview` y `taxiAlternatives`. Las mutaciones
incluyen `requestTaxi`, `cancelTaxiTrip`, acciones de conductor y
`saveTaxi*`/`deleteTaxi*` para administración. Las altas de prueba usan
`driverRegistrationTestEnabled`, `submitDriverApplication` y
`reviewDriverApplication`.

Los formularios de los paneles usan mutaciones GraphQL para crear/editar
vendedores, tiendas, categorías y productos, pero esas mutaciones no están
implementadas en el esquema Django local. Para el estado por operación consulta
[BACKEND_FALTANTES.md](./BACKEND_FALTANTES.md). El aviso de Firebase de la web
se refiere a notificaciones push y no configura ni bloquea el catálogo; más
detalles en [FIREBASE_Y_BACKEND.md](./FIREBASE_Y_BACKEND.md).

La app web también expone `GET /api/maps/reverse-geocode`, que valida
coordenadas y reenvía la solicitud al servicio REST configurado para el modo
activo. Requiere `latitude` y `longitude`; acepta `mode` y `language`.
El endpoint `GET /api/exchange-rate` entrega tasas oficiales de compra y venta,
fecha de vigencia y marca si se usó un dato almacenado desactualizado. El portal
web y la pantalla móvil de negocio permiten cambiar la presentación CRC/USD;
los pedidos nuevos se guardan en CRC y conservan la tasa asociada cuando está
disponible. No es una integración de pagos en línea.

La presencia de una pantalla en este inventario indica que existe una ruta
Next.js; no garantiza que todas las operaciones de administración estén
implementadas en el backend local.

### Otros endpoints REST

| Ruta | Uso |
| --- | --- |
| `GET/POST /api/visual-editor` | Leer/guardar colecciones de banners, tipos y categorías |
| `PUT /api/visual-editor/appearance` | Guardar apariencia del editor |
| `GET /api/multivendor/appearance` | Apariencia pública multivendedor |
| `POST /api/visual-editor/upload` | Cargar imágenes para el editor |
| `PUT /api/visual-editor/{kind}/{id}` | Actualizar elementos editables |
| `/api/portal/*` | Autenticación/sesión, productos, ofertas, pedidos, repartidores, ajustes, estado del restaurante y dispositivos push |

## 4. App móvil de cliente

La app cliente usa React Navigation, no URL por archivo. Los nombres de la
primera columna son los identificadores de ruta; las pantallas anidadas en
`Main` aparecen con su navegador padre. `Perfil`, favoritos, direcciones,
pedidos y pagos requieren sesión. La opción 5 inicia solo multivendedor; la
opción F inicia solo monovendedor. Comparten fuente, pero las dos APK usan
identificadores Android diferentes. El cliente móvil no incluye una pantalla
Taxi en este código; la solicitud de taxi está en la ruta web multivendedor
`/taxi`.

### Multivendedor

| Navegador | Ruta/pantalla | Módulo |
| --- | --- | --- |
| Location | `CurrentLocation`, `SelectLocation`, `AddNewAddress` | Permisos y selección de ubicación |
| Location / raíz | `Main` | Entrada a la navegación principal |
| Main (tabs) | `Discovery` | Inicio, banners y descubrimiento |
| Main (tabs) | `Restaurants` | Restaurantes |
| Main (tabs) | `Store` | Tiendas y supermercados |
| Main (tabs) | `Search` | Búsqueda |
| Main (tabs) | `Profile` | Perfil o registro como invitado |
| Raíz | `Menu`, `Collection`, `CategoryPage` | Listados y colecciones |
| Raíz | `Restaurant`, `NewRestaurantDetailDesign` | Detalle de restaurante/tienda |
| Raíz | `ItemDetail` | Detalle de producto |
| Raíz | `Cart`, `Checkout`, `CartAddress`, `Payment`, `Paypal`, `StripeCheckout` | Carrito, dirección y pago |
| Raíz | `MyOrders`, `OrderDetail`, `Reorder`, `RateAndReview`, `Reviews` | Pedidos y reseñas |
| Raíz | `Favourite` | Restaurantes favoritos |
| Raíz | `Profile`, `Account`, `Addresses`, `NewAddress`, `EditAddress`, `SaveAddress`, `Settings` | Cuenta y direcciones |
| Raíz | `Login`, `Register`, `CreateAccount`, `PhoneNumber`, `EditName` | Autenticación y datos de cuenta |
| Raíz | `ForgotPassword`, `SetYourPassword`, `EmailOtp`, `PhoneOtp`, `ForgotPasswordOtp` | Recuperación y verificación |
| Raíz | `Help`, `HelpBrowser`, `CustomerSupport`, `ChatWithRider` | Ayuda, soporte y chat |
| Raíz | `FullMap`, `MapSection`, `SelectLocation`, `AddNewAddress` | Mapas y ubicación |
| Raíz | `About` | Información de la app |

### Monovendedor

En modo monovendedor, el contenedor separado de `src/singlevendor/routes`
presenta estos módulos: `Home`, `Browse`, `Deals`, `ProductsList`,
`ProductDetails`, `Favorite`, `MyFavorites`, `Cart`, `Checkout`,
`ScheduleDeliveryTime`, `PaymentMethod`, `OrderHistory`, `Membership`,
`Vouchers`, `Wallet`, `ReferAFriend`, `Notifications`, `Profile`,
`AccountDetails`, `ChangePassword`, `SecuritySettings`, `EditName`,
`EditPhone`, `AddAddress`, `LanguageSelection` y `FeedBack`. Las pantallas
comunes de acceso, ubicación, detalle de pedido y soporte se comparten con el
modo multivendedor.

## 5. App móvil de repartidor

Usa Expo Router. Los grupos entre paréntesis (`(tabs)`, `(routes)`) y los
archivos `_layout` definen navegación, pero no agregan segmentos de URL.

| Ruta | Pantalla / módulo |
| --- | --- |
| `/` | Entrada |
| `/login` | Inicio de sesión |
| `/registration` | Solicitud de alta de prueba como repartidor o taxista; requiere `DRIVER_REGISTRATION_TEST_MODE=true` y `DJANGO_DEBUG=true` |
| `/location` | Ubicación y permisos |
| `/taxi` | Estado del taxista, preferencias, ofertas y viajes activos |
| `/chat` | Chat |
| `/order-detail` | Detalle y actualización de pedido |
| `/home/orders` | Pedidos asignados/en proceso |
| `/home/orders/processing` | Pedidos en preparación/entrega |
| `/home/orders/delivered` | Historial de entregados |
| `/home/profile` | Perfil del repartidor |
| `/home/bank-management` | Datos bancarios |
| `/home/help` | Ayuda |
| `/home/language` | Idioma |
| `/home/vehicle-type` | Tipo de vehículo |
| `/home/work-schedule` | Horario de trabajo |
| `/earnings` | Resumen de ganancias |
| `/earnings/earnings-detail` | Desglose de ganancias |
| `/earnings/earnings-order-details` | Ganancia por pedido |
| `/wallet` | Billetera |
| `/wallet/success` | Confirmación de operación de billetera |
| `/profile` | Perfil/ajustes en pestaña |
| `+not-found` | Ruta inexistente |

## 6. App móvil de tienda/vendedor

Usa Expo Router. El grupo `(protected)` restringe el flujo en la interfaz; el
backend también debe autorizar cada operación y recurso.

| Ruta | Pantalla / módulo |
| --- | --- |
| `/` | Entrada |
| `/login` | Inicio de sesión |
| `/home/orders` | Pedidos de la tienda |
| `/home/orders/processing` | Pedidos en proceso |
| `/home/orders/delivered` | Pedidos entregados |
| `/business-portal` | Portal móvil de negocio: pedidos, asignación, notificaciones y presentación CRC/USD |
| `/home/profile` | Perfil de tienda |
| `/home/bank-management` | Datos bancarios |
| `/home/help` | Ayuda |
| `/home/language` | Idioma |
| `/home/work-schedule` | Horario de atención |
| `/bank-management` | Gestión bancaria protegida |
| `/earnings` | Resumen de ganancias |
| `/earnings/earnings-detail` | Desglose de ganancias |
| `/earnings/earnings-order-details` | Ganancia por pedido |
| `/wallet` | Billetera |
| `/wallet/success` | Confirmación de operación de billetera |
| `/profile` | Perfil/ajustes en pestaña |
| `+not-found` | Ruta inexistente |

Estas dos apps incluyen rutas anidadas con segmentos repetidos en grupos
`(routes)`; revisar los enlaces generados por Expo Router al validar navegación
real. Una exportación web confirma que el bundle compila, pero no demuestra que
cada flujo funcione contra la API.

La ruta móvil `/business-portal` es un módulo adicional integrado con la API
REST `/api/portal/`; no sustituye el flujo GraphQL de la app tradicional de
tienda. El selector CRC/USD de negocio cambia la presentación, no la moneda de
cobro.
