# Enatega Customer App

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

The customer app is not compatible with Expo Go. Install the Enatega development APK, then start Metro from this folder:

```bash
npm start -- --dev-client --lan
```

Open the QR code with the installed Enatega app, or enter the `exp://` URL printed by Expo in its development launcher. The phone and computer must be on the same network. If the LAN connection is blocked, try `npx expo start --dev-client --tunnel`.

## Important

- This is not an Expo Go project
- It uses native modules including `expo-dev-client` and MapLibre
- Run it with a custom dev build on a simulator or emulator

## Maps

The app uses MapLibre with OpenFreeMap/OpenStreetMap styles and does not need a
Google Maps key. Copy `.env.example` to `.env` and set
`EXPO_PUBLIC_MAPS_API_URL` to the base URL of the Django backend. For an Android
emulator, use `http://10.0.2.2:8000`; for a physical device, use the computer's
LAN IP or an HTTPS tunnel. Rebuild the custom development app after changing
native dependencies.

## Production

Use the existing EAS build scripts:

```bash
nvm use
npm install
npm run build:production
```

Platform-specific builds:

```bash
npm run build:production:ios
npm run build:production:android
```

## Endpoint setup

The app currently uses the committed environment config in `environment.config.js`.
That file still controls whether local development targets the hosted API or a local backend.

## Notes

- Expo SDK: `53`
- If sourcemap upload is needed in CI, provide Sentry credentials through environment variables instead of committing tokens
