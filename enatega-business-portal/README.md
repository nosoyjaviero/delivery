# Enatega Business Portal

Portal web independiente para negocios, construido con Next.js App Router y TypeScript e integrado con la API Django local del repositorio.

## Requisitos

- Node.js 20 o superior
- npm 10 o superior
- Una API compatible con el contrato descrito abajo

## Inicio

```powershell
cd enatega-business-portal
npm ci
Copy-Item .env.example .env.local
npm run dev
```

El portal abre en `http://localhost:3004`, para evitar conflictos con las otras
webs. Para usar otro puerto, ejecuta por ejemplo `npm run dev -- --port 3010`.

## Variables de entorno

- `NEXT_PUBLIC_API_URL`: URL base del backend, sin `/graphql`; por ejemplo `http://127.0.0.1:8000`.
- `NEXT_PUBLIC_GOOGLE_CLIENT_ID`: ID de cliente OAuth de tipo Web de Google. Debe ser el mismo valor configurado como `GOOGLE_CLIENT_ID` en `backend/.env`.

Para habilitar el acceso con Google, autoriza `http://localhost:3004` como origen
JavaScript en Google Cloud Console, copia el mismo Client ID en
`enatega-business-portal/.env.local` y `backend/.env`, y reinicia ambos
servidores. Para producción, autoriza también el dominio real del portal. El
correo verificado de Google debe coincidir con una cuenta de negocio activa ya
registrada; este acceso no registra negocios nuevos.

El token Bearer se guarda en `localStorage` bajo `enatega_business_token`.
El portal consulta `GET /api/exchange-rate` para mostrar el tipo de cambio del
Ministerio de Hacienda. Los precios de catálogo y nuevos pedidos se guardan en
CRC; cambiar la moneda del portal solo cambia la presentación a CRC/USD. Los
pedidos históricos conservan su importe y moneda originales.

## Contrato de API esperado

La integración está concentrada en `lib/api.ts`:

- `POST /api/portal/auth/login` — `{identifier,password}`
- `POST /api/portal/auth/register` — `{name,businessName,identifier,password,mode}`
- `POST /api/portal/auth/google` — `{idToken}`
- `GET /api/portal/session`
- `GET/POST /api/portal/products`
- `PUT/DELETE /api/portal/products/{id}`
- `GET/POST /api/portal/offers`
- `PUT/DELETE /api/portal/offers/{id}`
- `GET /api/portal/orders`
- `PATCH /api/portal/orders/{id}` — `{status}`
- `GET /api/portal/orders/{id}/available-riders`
- `POST /api/portal/orders/{id}/assign-rider` — `{riderId}`
- `POST /api/portal/orders/{id}/assign-best-rider`
- `GET/POST /api/portal/riders`; `PUT /api/portal/riders/{id}`
- `GET/PUT /api/portal/settings`

Los métodos de autenticación devuelven
`{token,user:{name,role,businessName}}`. Las colecciones regresan dentro de
`products`, `offers`, `orders` o `riders`; los errores se muestran en la
interfaz. El portal no simula respuestas ni oculta fallos.

### Respuestas y campos asumidos por el front-end

- Autenticación (`login`, `register`, `google`): `{token: string, user: {name: string, role: string, businessName: string}}`.
- Sesión: `{user: {name, role, businessName}}`.
- Productos (`products`): `{id,title,description,image,categoryId,categoryName,isActive,isOutOfStock,price,variations}`.
- Ofertas (`offers`): `{id,title,productId,productName,variationId,variationName,section,discountType,discountValue,isActive,startsAt,endsAt,status}`. `status` es `live`, `scheduled`, `expired` o `paused`. `startsAt`/`endsAt` son ISO 8601 o `null`.
- Pedidos (`orders`): `{id,source,status,customerName,customerEmail,amount,deliveryCharges,tipping,taxationAmount,isPickedUp,paymentMethod,address,items,instructions,createdAt,rider}`.
- Repartidores disponibles (`available-riders`): `{riders:[{id,name,vehicleType,latitude,longitude,distanceKm,etaMinutes,matchesRequestedVehicle,...}],pickupLocation:{latitude,longitude}}`. La pantalla vuelve a consultar esta lista cada 10 segundos y muestra sus ubicaciones en el mapa; solo incluye repartidores activos, disponibles y ubicados a 15 km o menos. La asignación manual vuelve a validar disponibilidad y vehículo solicitado.
- Repartidores (`riders`): `{id,name,identifier,phone,vehicleType,isAvailable,latitude,longitude}` (el backend aún puede incluir `zoneId`/`zoneName`; el portal los ignora).
- Configuración: `{settings:{businessName,mode,deliveryRate,pickupLocation,...}}`. `pickupLocation` es `null` o `{address,latitude,longitude}`. El portal ya no edita zonas ni el JSON `deliverySettings`.

Los cuerpos enviados son:

- Producto POST: `{title,categoryName,price,description?,image?,variationName?}`.
- Producto PUT `/products/{id}`: `{title,description,image,isActive,isOutOfStock,price}`.
- Oferta POST `/offers`: `{title,variationId,section,discountType,discountValue,isActive,startsAt?,endsAt?}`. Una fecha sin zona horaria se interpreta como hora de Costa Rica; el fin debe ser posterior al inicio y futuro. La oferta solo se aplica a precios y pedidos entre ambas fechas y mientras `isActive` sea verdadero.
- Oferta PUT `/offers/{id}`: mismos campos.
- Repartidor POST: `{name,identifier,password,phone,vehicleType,isAvailable,latitude?,longitude?}`.
- Repartidor PUT `/riders/{id}`: campos compatibles admitidos por el backend (`name`, `identifier`, `phone`, `vehicleType`, `isAvailable`, `latitude?`, `longitude?`).
- Configuración PUT `/settings`: `{businessName,deliveryRate,pickupLocation?,...}`.

Los valores numéricos se envían como números, los booleanos como booleanos, y
`mode` en registro es exactamente `SINGLE` o `MULTI`. El modo no se puede
cambiar después del registro.

En **Configuración > Ubicación de recogida**, permite el acceso a la ubicación,
busca el negocio o marca el punto en el mapa. Confirma la dirección y pulsa
**Guardar ubicación**; el portal verifica que se haya guardado. La detección
automática solo se solicita cuando aún no hay ubicación guardada; para cambiarla,
usa **Usar mi ubicación actual**. Requiere HTTPS o localhost y permiso del
navegador. La búsqueda y el mapa requieren Internet; también se pueden
introducir coordenadas manualmente. El punto se guarda por negocio y se muestra
al repartidor en los pedidos asignados.

Para asignación automática, guarda la ubicación de recogida y registra la
ubicación actual de cada repartidor. El pedido se asigna al repartidor disponible
más cercano a la ubicación de recogida (hasta 15 km); no se usan zonas de
entrega. Sin ubicación de recogida guardada, la asignación se rechaza con
`PICKUP_LOCATION_REQUIRED`.
En **Pedidos**, **Asignar repartidor** abre la lista en vivo con iconos de
bicicleta, moto y carro. Los vehículos incompatibles con la solicitud del cliente
se muestran, pero no se pueden asignar a ese pedido.
La app de repartidor publica su ubicación al ponerse **Disponible** (pide permiso
del dispositivo si falta) y la renueva cada minuto mientras esté disponible y la
app esté abierta; durante una entrega usa seguimiento continuo. También puedes
fijar latitud y longitud de un repartidor a mano en **Repartidores** para pruebas.
El backend local consulta pedidos asignados periódicamente; sus operaciones de
cambio de estado desde la app de repartidor aún requieren integración.

Los errores HTTP se muestran desde `error.message`, `message` o `error.code`;
si no hay detalle, se muestra el código HTTP. Una respuesta `401` en
`/api/portal/session` elimina el token local y devuelve al usuario al login.

## CORS para despliegues en internet

Cuando el portal y el backend están en distintos orígenes, el backend Django debe permitir el origen exacto del portal. Para despliegues en internet, configura `DJANGO_CORS_ALLOWED_ORIGINS` con el origen del portal, por ejemplo:

```text
DJANGO_CORS_ALLOWED_ORIGINS=https://portal.example.com
```

Incluye el esquema y evita una ruta final. El lanzador agrega automáticamente
el origen de Cloudflare durante una prueba temporal; para un dominio propio,
actualiza `backend/.env` y reinicia Django.

## Validación

```powershell
npm run typecheck
npm run build
```
