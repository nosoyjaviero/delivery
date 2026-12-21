# Enatega Admin Dashboard

## Requirements

- Node `v20.16.0`
- npm `>=10`

## Development

```bash
nvm use
npm install
cp .env.example .env.local
npm run dev
```

The app runs on `http://localhost:3000`.
Node debugging is optional; set `NODE_OPTIONS=--inspect=9230` before starting
the app when needed. Use a distinct port for each running admin.

## Production

```bash
nvm use
npm install
cp .env.example .env.local
npm run build
npm run start
```

The production server also uses port `3000` unless `PORT` is overridden.

## Backend selection

This module supports two setup styles:

- Local backend: keep `.env.local` pointed at `http://localhost:8001/`
- Hosted backend: replace the values in `.env.local` with a hosted `https://` API URL and matching `wss://` websocket URL

## Admin application link

Set `NEXT_PUBLIC_SINGLE_VENDOR_ADMIN_URL` in `.env.local` to the deployed Single-vendor Admin URL. The header link defaults to `https://enatega-singlevendor-admin.netlify.app/` when the variable is not configured.

## Maps

- Admin maps use MapLibre and do not require a Google Maps key.
- Set `NEXT_PUBLIC_MAPS_API_URL` to the backend base URL for place search.
- The backend provides place search at `/api/maps/search`.
- Google OAuth client IDs still come from backend configuration.

## Multivendor visual editor

Open `/visual-editor` using an administrator account, or select **Open visual
editor** in the administrator sidebar or on the Shop Type page. The existing dashboard remains available. The editor uses the
local backend's `/api/visual-editor` endpoints and `NEXT_PUBLIC_SERVER_URL`;
see the backend README for migrations and image storage.
Use **Brand and footer** in the editor to configure the multivendor name, logo,
and optional custom footer sections. Changes are saved when you click Save;
the preview is illustrative.
The existing banner form also uploads PNG, JPEG and WebP images through this
local endpoint (up to 5 MB). For a hosted backend with its own S3 upload
mutation, set `NEXT_PUBLIC_BANNER_UPLOAD_MODE=remote` before building.

## Notes

- The committed `.env.example` is set up for the local API in this repo
- Use `wss://` when the API is served over `https://`
