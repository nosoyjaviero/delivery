# Enatega Rider App

## Requirements

- Node `v20.16.0`
- npm
- Xcode for iOS or Android Studio for Android

## Development

```bash
nvm use
npm install
npm run ios
```

Or:

```bash
npm run android
```

### Physical Android device

The rider app is not compatible with Expo Go. Install the Enatega development APK, then start Metro from this folder:

```bash
npm start -- --dev-client --lan
```

Open the QR code with the installed Enatega app, or enter the `exp://` URL printed by Expo in its development launcher. The phone and computer must be on the same network. If the LAN connection is blocked, try `npx expo start --dev-client --tunnel`.

## Important

- This is not an Expo Go project
- It uses native modules including `expo-dev-client` and MapLibre
- Run it with a custom dev build on a simulator or emulator

## Production

This app does not currently expose dedicated `build:production` npm scripts.
Use EAS directly:

```bash
nvm use
npm install
eas build --profile production -p all
```

Platform-specific builds:

```bash
eas build --profile production -p ios
eas build --profile production -p android
```

## Endpoint setup

For manual testing, copy `enatega-multivendor-rider/.env.example` to `.env` in
this app folder and replace the example host with the current backend URL:

```dotenv
EXPO_PUBLIC_GRAPHQL_URL=https://<host-del-backend>.trycloudflare.com/graphql
EXPO_PUBLIC_WS_GRAPHQL_URL=wss://<host-del-backend>.trycloudflare.com/graphql
EXPO_PUBLIC_SINGLE_VENDOR_GRAPHQL_URL=https://<host-del-backend>.trycloudflare.com/graphql
EXPO_PUBLIC_SINGLE_VENDOR_WS_GRAPHQL_URL=wss://<host-del-backend>.trycloudflare.com/graphql
EXPO_PUBLIC_MAPS_API_URL=https://<host-del-backend>.trycloudflare.com
```

`GRAPHQL_URL` uses `https://`, WebSocket uses `wss://`, and the maps URL is the
base host without `/graphql`. The multivendor URLs otherwise default to
Enatega's hosted API, not your PC. Restart Expo after editing `.env`. When
using Internet mode in `Iniciar-Enatega.bat`, it prints these values and injects
them automatically for that run; you do not need to edit `.env`.

### Prueba remota temporal desde Android y navegador

Se necesitan dos tipos de túnel: Expo publica el paquete de desarrollo de la
app; Cloudflare Tunnel da al teléfono acceso HTTPS al backend que sigue
ejecutándose en tu PC.

Para una prueba móvil remota, ejecuta `Iniciar-Enatega.bat` y elige `J`, o
selecciona la opción `6` y el modo Internet. El lanzador instala Cloudflare si
hace falta, configura las URLs solo para esa sesión y abre Django y Expo Rider
en ventanas separadas. No modifica los archivos `.env`. Espera a que ambas
ventanas estén listas, escanea el QR con el development build de Rider y deja
abierta la ventana del lanzador. Al terminar, presiona Enter en el lanzador
para cerrar el túnel Cloudflare y detén Django y Expo con Ctrl+C en sus
ventanas. Si el puerto 8000 ya está ocupado, detén primero ese backend.

Para conservar pruebas locales, elige el modo Local en la opción `6`; el modo
Internet usa Expo Tunnel y una URL temporal de Cloudflare. Consulta la
[guía de acceso local y desde Internet](../GUIA_ACCESO_LOCAL_Y_DESDE_INTERNET.md)
para los demás módulos y para publicar apps web.

Para Rider en navegador, elige la opción `9` y selecciona Internet. El lanzador
publica el servidor web y la API; los comandos manuales de abajo son solo una
alternativa.

Para la configuración manual:

1. Inicia el backend con la opción `7` del lanzador y espera a que responda en
   `http://127.0.0.1:8000`.
2. En otra ventana de PowerShell, ejecuta:

   ```powershell
   cloudflared tunnel --url http://127.0.0.1:8000
   ```

   Copia el host `https://....trycloudflare.com` que imprime. En
   `enatega-multivendor-rider/.env`, reemplaza el host de ejemplo por ese host
   en las cinco URLs del backend; usa `wss://` para las dos URLs WebSocket.
   Añade solo el nombre de host, sin `https://`, a `DJANGO_ALLOWED_HOSTS` en
   `backend/.env`, conservando `localhost,127.0.0.1`.
   Antes de compartirlo, desactiva el modo de depuración del backend:

   ```dotenv
   DJANGO_DEBUG=false
   DJANGO_SECRET_KEY=<una-clave-aleatoria-larga>
   DJANGO_ALLOWED_HOSTS=localhost,127.0.0.1,<host-del-backend>
   ```

   Genera la clave en PowerShell con
   `python -c "import secrets; print(secrets.token_urlsafe(50))"`. Si vas a
   usar el rider en navegador con `DJANGO_DEBUG=false`, agrega el origen HTTPS
   del túnel del rider a `DJANGO_CORS_ALLOWED_ORIGINS`. Si la base de datos
   todavía no tiene datos demo, cárgalos antes de cambiar `DJANGO_DEBUG=false`;
   los comandos de prueba no se ejecutan con la depuración desactivada. No
   publiques el puerto de PostgreSQL.
3. En el teléfono, instala el **development build** de Enatega Rider. Inicia
   la opción `6` del lanzador; ahora usa Expo Tunnel. Escanea el QR con ese
   development build. No hace falta publicar las apps de cliente, tienda ni
   los paneles.
4. Para probar también el rider en navegador, inicia la opción `9` del
   lanzador. En otra ventana ejecuta:

   ```powershell
   cloudflared tunnel --url http://127.0.0.1:8084
   ```

   Comparte únicamente la URL que imprime este segundo túnel. Es distinta de
   la URL del backend.

Los enlaces `trycloudflare.com` son temporales y cambian al reiniciar el
túnel; actualiza `.env` y reinicia Expo cuando cambien. Mantén abiertas las
ventanas de Django, Expo y los túneles mientras haces la prueba. No compartas
el enlace del backend con personas no autorizadas, no expongas PostgreSQL ni
los paneles administrativos y usa solo datos de prueba. Detén los túneles con
`Ctrl+C` cuando termines.

El túnel solo proporciona conectividad: el backend local aún no implementa
todas las operaciones del rider ni procesa las suscripciones GraphQL en tiempo
real. Esas funciones requieren completar el backend.

## Maps setup

- Android Firebase config is read from `google-services.json`

```bash
EXPO_PUBLIC_MAPS_API_URL=
```

Copy `.env.example` to `.env` and set the base URL of the Django backend
providing `/api/maps/route`. For an Android emulator, use
`http://10.0.2.2:8000`; for a physical device, use the computer's LAN IP or an
HTTPS tunnel. No Google Maps key is required.

## Notes

- Expo SDK: `53`
- If sourcemap upload is needed, provide `SENTRY_AUTH_TOKEN` through CI or local environment variables
