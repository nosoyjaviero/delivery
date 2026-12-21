# Enatega Store App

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

The store app is not compatible with Expo Go. Install the Enatega development APK, then start Metro from this folder. Tunnel mode avoids common Android LAN and firewall connection problems:

```bash
npm start -- --dev-client --tunnel --clear --port 8082
```

Open the QR code with the installed Enatega app, or enter the URL printed by Expo in its development launcher. Keep the Metro terminal open while using the app. Tunnel mode requires internet access on both the phone and computer.

To use the local network instead:

```bash
npm start -- --dev-client --lan --clear
```

For LAN mode, put the phone and computer on the same network and allow Node.js through the Windows firewall. If the app reports `LoadBundleFromServerRequestError`, verify the Metro URL is still active and reachable from the phone.

## Important

- This is not an Expo Go project
- It uses `expo-dev-client`, so use a custom dev build on a simulator or emulator
- Keep-awake is best-effort on order screens. If the native module is unavailable, the app logs a warning and continues normally.
- After changing native dependencies or upgrading the Expo SDK, rebuild and reinstall the development APK before connecting to Metro.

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

The business portal screen uses these Expo public environment variables, loaded
from an `.env` file in this app directory:

- `EXPO_PUBLIC_BUSINESS_API_URL`: Django backend origin, without a trailing slash.
- `EXPO_PUBLIC_BUSINESS_PORTAL_URL`: optional web portal URL; Google sign-in is
  available in the web portal.

Start from `.env.example` and copy it to `.env`. For a physical phone, replace
the sample LAN address with the computer's actual LAN IP, keep both devices on
the same network, and allow inbound connections to the backend port in Windows
Firewall. Do not use `localhost` or `127.0.0.1` from a physical phone: those
addresses refer to the phone itself. Android emulators default to
`http://10.0.2.2:8000`; iOS simulators default to `http://127.0.0.1:8000`.

The backend and portal must be running and reachable at those URLs. For internet
testing, use HTTPS URLs that are publicly reachable and configure Django CORS
for the exact portal origin. Never expose a development backend with debug mode
or permissive CORS.

The business app displays CRC or USD using the current Hacienda sell rate. The
stored business order remains in CRC; historical orders keep their stored
currency and captured exchange rate. Push notifications require a physical
device, notification permission, and the Expo project ID configured in
`app.json`.

## Notes

- Expo SDK: `54`
- If you need Sentry sourcemap uploads in EAS, set `SENTRY_AUTH_TOKEN` as an EAS secret or environment variable, not in `eas.json`
